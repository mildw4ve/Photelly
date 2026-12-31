import { promises as fs } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type {
  AddResult,
  FavoriteChange,
  FolderNode,
  LibrarySettings,
  LibraryState,
  MediaItem,
  MediaKind,
  PersistedLibrary,
  RemoveResult,
  ScanProgress,
  SourceRoot,
} from '../shared/types';
import {
  SKIP_DIRECTORIES,
  clamp,
  directoryStats,
  extOf,
  folderDisplayName,
  isPathInside,
  isSupportedMedia,
  makeId,
  mapLimit,
  naturalCompare,
  normalizePath,
  pathExists,
  pathKey,
} from './util';

interface SourceRecord {
  id: string;
  path: string;
  name: string;
  addedAt: number;
}

interface WalkedFile {
  path: string;
  ext: string;
  kind: MediaKind;
}

interface LibraryCallbacks {
  onState: (state: LibraryState) => void;
  onProgress: (progress: ScanProgress | null) => void;
  onCacheBytes: (bytes: number) => void;
}

const METADATA_CONCURRENCY = 6;
const PROGRESS_INTERVAL_MS = 100;

function emptyPersisted(): PersistedLibrary {
  return {
    version: 1,
    folders: [],
    items: [],
    favoriteIds: [],
    settings: { includeVideos: true },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function sanitizePersisted(raw: unknown): PersistedLibrary {
  const base = emptyPersisted();
  if (!isRecord(raw)) return base;

  const folders: SourceRecord[] = [];
  if (Array.isArray(raw.folders)) {
    const seen = new Set<string>();
    for (const entry of raw.folders) {
      if (!isRecord(entry) || typeof entry.path !== 'string') continue;
      const normalized = normalizePath(entry.path);
      const key = pathKey(normalized);
      if (seen.has(key)) continue;
      seen.add(key);
      folders.push({
        id: typeof entry.id === 'string' ? entry.id : makeId(normalized),
        path: normalized,
        name: typeof entry.name === 'string' && entry.name ? entry.name : folderDisplayName(normalized),
        addedAt: typeof entry.addedAt === 'number' ? entry.addedAt : Date.now(),
      });
    }
  }

  const items: MediaItem[] = [];
  if (Array.isArray(raw.items)) {
    const seen = new Set<string>();
    for (const entry of raw.items) {
      if (!isRecord(entry) || typeof entry.path !== 'string') continue;
      if (entry.kind !== 'image' && entry.kind !== 'video') continue;
      const key = pathKey(entry.path);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        id: typeof entry.id === 'string' ? entry.id : makeId(entry.path),
        path: entry.path,
        rootId: typeof entry.rootId === 'string' ? entry.rootId : '',
        folderPath: typeof entry.folderPath === 'string' ? entry.folderPath : path.dirname(entry.path),
        name: typeof entry.name === 'string' ? entry.name : path.basename(entry.path),
        ext: typeof entry.ext === 'string' ? entry.ext : extOf(entry.path),
        kind: entry.kind,
        size: typeof entry.size === 'number' ? entry.size : 0,
        mtimeMs: typeof entry.mtimeMs === 'number' ? entry.mtimeMs : 0,
        width: typeof entry.width === 'number' && entry.width > 0 ? entry.width : 4,
        height: typeof entry.height === 'number' && entry.height > 0 ? entry.height : 3,
        addedAt: typeof entry.addedAt === 'number' ? entry.addedAt : Date.now(),
      });
    }
  }

  const favoriteIds = Array.isArray(raw.favoriteIds)
    ? raw.favoriteIds.filter((id): id is string => typeof id === 'string')
    : [];

  const settings: LibrarySettings = {
    includeVideos: !(isRecord(raw.settings) && raw.settings.includeVideos === false),
  };

  return { version: 1, folders, items, favoriteIds, settings };
}

async function walkMediaFiles(rootPath: string, includeVideos: boolean, onDir?: (dir: string) => void): Promise<WalkedFile[]> {
  const files: WalkedFile[] = [];
  const stack: string[] = [rootPath];

  while (stack.length > 0) {
    const dir = stack.pop()!;
    onDir?.(dir);
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (SKIP_DIRECTORIES.has(entry.name.toLowerCase())) continue;
        stack.push(path.join(dir, entry.name));
      } else if (entry.isFile()) {
        const kind = isSupportedMedia(entry.name, includeVideos);
        if (kind) {
          files.push({ path: path.join(dir, entry.name), ext: extOf(entry.name), kind });
        }
      }
    }
  }
  return files;
}

interface RawDimensions {
  width: number;
  height: number;
}

async function imageDimensions(filePath: string): Promise<RawDimensions> {
  try {
    const meta = await sharp(filePath, { failOn: 'none', animated: false }).metadata();
    let width = meta.width ?? 0;
    let height = meta.height ?? 0;
    if (meta.orientation && meta.orientation >= 5 && meta.orientation <= 8) {
      [width, height] = [height, width];
    }
    if (width > 0 && height > 0) {
      return { width: clamp(Math.round(width), 1, 100_000), height: clamp(Math.round(height), 1, 100_000) };
    }
  } catch {
    // Fall through to a safe placeholder aspect.
  }
  return { width: 4, height: 3 };
}

function buildFolderTree(rootPath: string, rootName: string, itemsUnderRoot: MediaItem[]): FolderNode {
  const root: FolderNode = {
    path: rootPath,
    name: rootName,
    directCount: 0,
    totalCount: 0,
    children: [],
  };
  const nodes = new Map<string, FolderNode>([[pathKey(rootPath), root]]);
  const rootK = pathKey(rootPath);

  for (const item of itemsUnderRoot) {
    const dirKey = pathKey(item.folderPath);
    if (dirKey === rootK) {
      root.directCount += 1;
      continue;
    }
    const rel = path.relative(rootPath, item.folderPath);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) continue;
    let current = root;
    let currentPath = rootPath;
    for (const segment of rel.split(path.sep).filter(Boolean)) {
      currentPath = path.join(currentPath, segment);
      const key = pathKey(currentPath);
      let child = nodes.get(key);
      if (!child) {
        child = {
          path: currentPath,
          name: segment,
          directCount: 0,
          totalCount: 0,
          children: [],
        };
        nodes.set(key, child);
        current.children.push(child);
      }
      current = child;
    }
    current.directCount += 1;
  }

  const finish = (node: FolderNode): number => {
    node.children.sort((a, b) => naturalCompare(a.name, b.name));
    let total = node.directCount;
    for (const child of node.children) total += finish(child);
    node.totalCount = total;
    return total;
  };
  finish(root);
  return root;
}

export class LibraryService {
  private persisted: PersistedLibrary = emptyPersisted();
  private items = new Map<string, MediaItem>();
  private itemByKey = new Map<string, MediaItem>();
  private favorites = new Set<string>();
  private settings: LibrarySettings = { includeVideos: true };
  private roots: SourceRoot[] = [];
  private scanning: ScanProgress | null = null;
  private cacheBytes = 0;
  private queue: Promise<void> = Promise.resolve();
  private saveTimer: NodeJS.Timeout | null = null;
  private initialized = false;

  constructor(
    private readonly dataDir: string,
    private readonly callbacks: LibraryCallbacks,
  ) {}

  get libraryFile(): string {
    return path.join(this.dataDir, 'library.json');
  }

  async init(): Promise<void> {
    await fs.mkdir(this.dataDir, { recursive: true });
    try {
      const text = await fs.readFile(this.libraryFile, 'utf8');
      this.persisted = sanitizePersisted(JSON.parse(text));
    } catch {
      this.persisted = emptyPersisted();
    }
    this.settings = { ...this.persisted.settings };
    this.favorites = new Set(this.persisted.favoriteIds);
    this.applyItems(this.persisted.items);
    await this.rebuildDerived(false);
    await this.refreshCacheBytes(false);
    this.initialized = true;
    this.callbacks.onState(this.getState());
  }

  private applyItems(items: MediaItem[]): void {
    this.items = new Map();
    this.itemByKey = new Map();
    for (const item of items) {
      this.items.set(item.id, item);
      this.itemByKey.set(pathKey(item.path), item);
    }
  }

  private folders(): SourceRecord[] {
    return this.persisted.folders;
  }

  private assignRootId(filePath: string, folders: SourceRecord[]): string {
    let best: SourceRecord | null = null;
    for (const folder of folders) {
      if (isPathInside(filePath, folder.path)) {
        if (!best || folder.path.length > best.path.length) best = folder;
      }
    }
    return best?.id ?? '';
  }

  /** Rebuilds roots and item source assignments from the current folders + items. */
  private async rebuildDerived(publish: boolean): Promise<void> {
    const folders = this.folders();
    const allItems = [...this.items.values()];
    for (const item of allItems) {
      const rootId = this.assignRootId(item.path, folders);
      if (rootId !== item.rootId) item.rootId = rootId;
    }

    const roots: SourceRoot[] = [];
    for (const folder of folders) {
      const under = allItems.filter((item) => isPathInside(item.path, folder.path));
      const tree = buildFolderTree(folder.path, folder.name, under);
      roots.push({
        id: folder.id,
        path: folder.path,
        name: folder.name,
        addedAt: folder.addedAt,
        itemCount: under.length,
        bytes: under.reduce((sum, item) => sum + item.size, 0),
        tree,
        missing: !(await pathExists(folder.path)),
      });
    }
    this.roots = roots;

    // Favorites only make sense for items that are currently indexed.
    for (const id of [...this.favorites]) {
      if (!this.items.has(id)) this.favorites.delete(id);
    }
    this.persisted.favoriteIds = [...this.favorites];

    if (publish) this.publish();
  }

  getState(): LibraryState {
    return {
      items: [...this.items.values()],
      roots: this.roots,
      favoriteIds: [...this.favorites],
      settings: { ...this.settings },
      scanning: this.scanning,
      cacheBytes: this.cacheBytes,
      dataDir: this.dataDir,
    };
  }

  getItem(id: string): MediaItem | undefined {
    return this.items.get(id);
  }

  private publish(): void {
    this.callbacks.onState(this.getState());
  }

  private emitProgress(progress: ScanProgress | null): void {
    this.scanning = progress;
    this.callbacks.onProgress(progress ? { ...progress } : null);
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.catch(() => undefined).then(task);
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async persistNow(): Promise<void> {
    this.persisted.folders = this.folders();
    this.persisted.items = [...this.items.values()];
    this.persisted.favoriteIds = [...this.favorites];
    this.persisted.settings = { ...this.settings };
    const temp = `${this.libraryFile}.tmp`;
    await fs.mkdir(this.dataDir, { recursive: true });
    await fs.writeFile(temp, JSON.stringify(this.persisted), 'utf8');
    await fs.rename(temp, this.libraryFile);
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.persistNow().catch((error) => console.error('[Photelly] Failed to save library:', error));
    }, 250);
  }

  async flush(): Promise<void> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.initialized) {
      try {
        await this.queue.catch(() => undefined);
        await this.persistNow();
      } catch (error) {
        console.error('[Photelly] Failed to flush library:', error);
      }
    }
  }

  async refreshCacheBytes(publish = true): Promise<void> {
    const thumbs = await directoryStats(path.join(this.dataDir, 'thumb-cache'));
    const previews = await directoryStats(path.join(this.dataDir, 'previews'));
    this.cacheBytes = thumbs.bytes + previews.bytes;
    if (publish) this.publish();
  }

  /** Called when a thumbnail or preview is written to disk; broadcasts a tiny cache-size update. */
  addCacheBytes(deltaBytes: number): void {
    if (!Number.isFinite(deltaBytes) || deltaBytes === 0) return;
    this.cacheBytes = Math.max(0, this.cacheBytes + deltaBytes);
    this.callbacks.onCacheBytes(this.cacheBytes);
  }

  private async resolveFolderInputs(inputs: string[]): Promise<{ added: SourceRecord[]; skipped: string[] }> {
    const existing = new Set(this.folders().map((folder) => pathKey(folder.path)));
    const added: SourceRecord[] = [];
    const skipped: string[] = [];
    const seen = new Set<string>();

    for (const raw of Array.isArray(inputs) ? inputs : []) {
      if (typeof raw !== 'string' || !raw.trim()) continue;
      let folderPath = normalizePath(raw);
      let key = pathKey(folderPath);
      if (seen.has(key)) continue;
      seen.add(key);

      let isDir = false;
      let isFile = false;
      try {
        const resolved = await fs.stat(folderPath);
        isDir = resolved.isDirectory();
        isFile = resolved.isFile();
      } catch {
        skipped.push(raw);
        continue;
      }
      if (isFile) {
        folderPath = path.dirname(folderPath);
        key = pathKey(folderPath);
        // Dropping a single photo whose folder is already covered should not add a redundant source.
        if (this.folders().some((folder) => isPathInside(folderPath, folder.path))) {
          skipped.push(folderPath);
          continue;
        }
      } else if (!isDir) {
        skipped.push(raw);
        continue;
      }

      if (existing.has(key)) {
        skipped.push(folderPath);
        continue;
      }
      existing.add(key);
      added.push({
        id: makeId(folderPath),
        path: folderPath,
        name: folderDisplayName(folderPath),
        addedAt: Date.now(),
      });
    }
    return { added, skipped };
  }

  async addPaths(inputs: string[]): Promise<AddResult> {
    const { added, skipped } = await this.resolveFolderInputs(inputs);
    if (added.length === 0) {
      return { state: this.getState(), added: 0, skipped };
    }
    this.persisted.folders = [...this.folders(), ...added];
    return this.enqueue(async () => {
      const state = await this.runScan();
      return { state, added: added.length, skipped };
    });
  }

  rescan(): Promise<LibraryState> {
    return this.enqueue(() => this.runScan());
  }

  coversPath(targetPath: string): boolean {
    return this.folders().some((folder) => isPathInside(targetPath, folder.path));
  }

  removeFolder(folderId: string): Promise<RemoveResult> {
    return this.enqueue(async () => {
      const folder = this.folders().find((entry) => entry.id === folderId);
      if (!folder) throw new Error('Folder is not part of the library.');
      const remaining = this.folders().filter((entry) => entry.id !== folderId);
      this.persisted.folders = remaining;

      const kept: MediaItem[] = [];
      for (const item of this.items.values()) {
        const wasInside = isPathInside(item.path, folder.path);
        const stillCovered = remaining.some((entry) => isPathInside(item.path, entry.path));
        if (!wasInside || stillCovered) kept.push(item);
      }
      this.applyItems(kept);
      await this.rebuildDerived(false);
      await this.persistNow();
      this.publish();
      return { state: this.getState(), removedName: folder.name };
    });
  }

  setFavorite(id: string, value: boolean): FavoriteChange {
    if (!this.items.has(id)) throw new Error('Photo is no longer in the library.');
    const next = Boolean(value);
    if (next) this.favorites.add(id);
    else this.favorites.delete(id);
    this.persisted.favoriteIds = [...this.favorites];
    this.scheduleSave();
    return { id, value: next };
  }

  setIncludeVideos(value: boolean): Promise<LibraryState> {
    this.settings = { ...this.settings, includeVideos: Boolean(value) };
    this.persisted.settings = { ...this.settings };
    return this.enqueue(async () => {
      const state = await this.runScan();
      return state;
    });
  }

  private async runScan(): Promise<LibraryState> {
    const startedAt = Date.now();
    const folders = [...this.folders()];
    const progress: ScanProgress = {
      phase: 'walking',
      done: 0,
      total: 0,
      currentFolder: folders[0]?.name ?? '',
      startedAt,
    };
    this.emitProgress({ ...progress });

    try {
      const missingRoots = new Set<string>();
      const seen = new Set<string>();
      const walked: WalkedFile[] = [];
      let lastWalkEmit = 0;

      for (let i = 0; i < folders.length; i++) {
        const folder = folders[i];
        progress.currentFolder = folder.name;
        progress.done = i;
        progress.total = folders.length;
        this.emitProgress({ ...progress });

        if (!(await pathExists(folder.path))) {
          missingRoots.add(folder.id);
          continue;
        }
        const files = await walkMediaFiles(folder.path, this.settings.includeVideos, (dir) => {
          const timestamp = Date.now();
          // Walking large trees can touch thousands of directories per second; throttle IPC updates.
          if (timestamp - lastWalkEmit < PROGRESS_INTERVAL_MS) return;
          lastWalkEmit = timestamp;
          progress.currentFolder = path.basename(dir) || folder.name;
          this.emitProgress({ ...progress });
        });
        for (const file of files) {
          const key = pathKey(file.path);
          if (seen.has(key)) continue;
          seen.add(key);
          walked.push(file);
        }
      }

      const total = walked.length;
      progress.phase = 'reading';
      progress.done = 0;
      progress.total = total;
      this.emitProgress({ ...progress });

      const previousByKey = this.itemByKey;
      const now = Date.now();
      let done = 0;
      let lastEmit = 0;
      const scannedItems: MediaItem[] = new Array(total);

      await mapLimit(walked, METADATA_CONCURRENCY, async (file, index) => {
        const reportProgress = (currentFolder: string) => {
          done += 1;
          const timestamp = Date.now();
          if (timestamp - lastEmit >= PROGRESS_INTERVAL_MS || done === total) {
            lastEmit = timestamp;
            progress.done = done;
            progress.total = total;
            progress.currentFolder = currentFolder;
            this.emitProgress({ ...progress });
          }
        };

        let stat;
        try {
          stat = await fs.stat(file.path);
        } catch {
          reportProgress(path.dirname(file.path));
          return;
        }
        if (!stat.isFile()) {
          reportProgress(path.dirname(file.path));
          return;
        }

        const key = pathKey(file.path);
        const previous = previousByKey.get(key);
        const mtimeMs = Math.round(stat.mtimeMs);
        let item: MediaItem;

        if (
          previous &&
          previous.mtimeMs === mtimeMs &&
          previous.size === stat.size &&
          previous.kind === file.kind &&
          previous.name === path.basename(file.path)
        ) {
          item = previous;
        } else {
          const dims =
            file.kind === 'image' ? await imageDimensions(file.path) : { width: 16, height: 9 };
          item = {
            id: previous?.id ?? makeId(file.path),
            path: file.path,
            rootId: this.assignRootId(file.path, folders),
            folderPath: path.dirname(file.path),
            name: path.basename(file.path),
            ext: file.ext,
            kind: file.kind,
            size: stat.size,
            mtimeMs,
            width: dims.width,
            height: dims.height,
            addedAt: previous?.addedAt ?? now,
          };
        }
        scannedItems[index] = item;
        reportProgress(item.folderPath);
      });

      const fresh = scannedItems.filter((item): item is MediaItem => Boolean(item));
      this.applyItems(fresh);
      this.scanning = null;
      await this.rebuildDerived(false);
      for (const root of this.roots) {
        if (missingRoots.has(root.id)) root.missing = true;
      }
      await this.refreshCacheBytes(false);
      await this.persistNow();
      this.callbacks.onProgress(null);
      this.publish();
      return this.getState();
    } catch (error) {
      this.scanning = null;
      this.callbacks.onProgress(null);
      throw error;
    }
  }
}

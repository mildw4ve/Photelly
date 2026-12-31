import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import {
  BrowserWindow,
  Menu,
  app,
  dialog,
  ipcMain,
  nativeTheme,
  protocol,
  session,
  shell,
} from 'electron';
import type {
  AddResult,
  AppTheme,
  CacheInfo,
  CopyResult,
  DestinationDialogOptions,
  FavoriteChange,
  FileOpResult,
  LibraryState,
  MediaItem,
  RemoveResult,
} from '../shared/types';
import { copyPathsToClipboard, copyPngToClipboard } from './clipboard';
import { LibraryService } from './library';
import { MediaService } from './media';
import { pathKey } from './util';

const APP_NAME = 'Photelly';
const TITLE_BAR_HEIGHT = 44;
const WINDOW_THEMES = {
  dark: { background: '#1b1d20', overlay: '#18191c', symbol: '#e8eaed' },
  light: { background: '#f4f5f7', overlay: '#f7f8fa', symbol: '#1f2328' },
} as const;

// Isolated data directory when provided (used by tests and portable setups).
if (process.env.PHOTELLY_USER_DATA) {
  app.setPath('userData', path.resolve(process.env.PHOTELLY_USER_DATA));
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'pt-thumb',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
  },
  {
    scheme: 'pt-media',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
  },
]);

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let library: LibraryService | null = null;
let media: MediaService | null = null;
let dataDir = '';
let isFlushingBeforeQuit = false;
let currentTheme: AppTheme = 'system';

const devServerUrl = process.env.VITE_DEV_SERVER_URL ?? '';

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  }
}

function handleState(state: LibraryState): void {
  media?.setItems(state.items);
  broadcast('library-updated', state);
}

function handleProgress(progress: LibraryState['scanning']): void {
  broadcast('scan-progress', progress);
}

function effectiveTheme(theme: AppTheme = currentTheme): 'dark' | 'light' {
  if (theme === 'dark' || theme === 'light') return theme;
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
}

function updateNativeChrome(): void {
  const palette = WINDOW_THEMES[effectiveTheme(currentTheme)];
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.setBackgroundColor(palette.background);
  mainWindow.setTitleBarOverlay({
    color: palette.overlay,
    symbolColor: palette.symbol,
    height: TITLE_BAR_HEIGHT,
  });
}

function applyWindowTheme(theme: AppTheme): void {
  currentTheme = theme;
  nativeTheme.themeSource = theme;
  if (dataDir) {
    fs.mkdir(dataDir, { recursive: true })
      .then(() => fs.writeFile(path.join(dataDir, 'theme.json'), JSON.stringify({ theme }), 'utf8'))
      .catch(() => undefined);
  }
  updateNativeChrome();
  broadcast('system-theme-changed', effectiveTheme(theme));
}

function registerIpc(): void {
  ipcMain.on('app:get-system-theme', (event) => {
    event.returnValue = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
  });

  ipcMain.handle('app:set-theme', (_event, value: unknown): void => {
    const theme: AppTheme = value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
    applyWindowTheme(theme);
  });

  ipcMain.handle('library:get-state', (): LibraryState => {
    if (!library) throw new Error('Library is not ready yet.');
    return library.getState();
  });

  ipcMain.handle('library:pick-folders', async (): Promise<AddResult | null> => {
    if (!library) throw new Error('Library is not ready yet.');
    const parent = BrowserWindow.getFocusedWindow() ?? mainWindow ?? undefined;
    const result = await dialog.showOpenDialog(parent!, {
      title: 'Add folders to your library',
      buttonLabel: 'Add folders',
      properties: ['openDirectory', 'multiSelections'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return library.addPaths(result.filePaths);
  });

  ipcMain.handle('library:add-paths', async (_event, paths: unknown): Promise<AddResult> => {
    if (!library) throw new Error('Library is not ready yet.');
    if (!Array.isArray(paths) || paths.some((entry) => typeof entry !== 'string')) {
      throw new Error('Invalid folder list.');
    }
    return library.addPaths(paths as string[]);
  });

  ipcMain.handle('library:remove-folder', async (_event, folderId: unknown): Promise<RemoveResult> => {
    if (!library) throw new Error('Library is not ready yet.');
    if (typeof folderId !== 'string') throw new Error('Invalid folder id.');
    return library.removeFolder(folderId);
  });

  ipcMain.handle('library:rescan', async (): Promise<LibraryState> => {
    if (!library) throw new Error('Library is not ready yet.');
    return library.rescan();
  });

  ipcMain.handle('library:set-favorite', async (_event, id: unknown, value: unknown): Promise<FavoriteChange> => {
    if (!library) throw new Error('Library is not ready yet.');
    if (typeof id !== 'string') throw new Error('Invalid photo id.');
    const change = library.setFavorite(id, Boolean(value));
    broadcast('favorite-changed', change);
    return change;
  });

  ipcMain.handle('library:set-include-videos', async (_event, value: unknown): Promise<LibraryState> => {
    if (!library) throw new Error('Library is not ready yet.');
    return library.setIncludeVideos(Boolean(value));
  });

  ipcMain.handle('cache:info', async (): Promise<CacheInfo> => {
    if (!media) throw new Error('Media service is not ready yet.');
    return media.cacheInfo();
  });

  ipcMain.handle('cache:clear', async (): Promise<CacheInfo> => {
    if (!media || !library) throw new Error('Media service is not ready yet.');
    const before = await media.cacheInfo();
    await media.clearCache();
    // Drop Chromium's HTTP cache too so cleared thumbnails are regenerated on the next request.
    await session.defaultSession.clearCache().catch(() => undefined);
    await library.refreshCacheBytes(true);
    return before;
  });

  ipcMain.handle('shell:open-default', async (_event, id: unknown): Promise<void> => {
    if (!library) throw new Error('Library is not ready yet.');
    if (typeof id !== 'string') throw new Error('Invalid photo id.');
    const item = library.getItem(id);
    if (!item) throw new Error('This file is no longer in the library.');
    const message = await shell.openPath(item.path);
    if (message) throw new Error(message);
  });

  ipcMain.handle('shell:show-in-folder', async (_event, id: unknown): Promise<void> => {
    if (!library) throw new Error('Library is not ready yet.');
    if (typeof id !== 'string') throw new Error('Invalid photo id.');
    const item = library.getItem(id);
    if (!item) throw new Error('This file is no longer in the library.');
    shell.showItemInFolder(item.path);
  });

  ipcMain.handle('shell:open-data-dir', async (): Promise<void> => {
    await shell.openPath(dataDir);
  });

  const resolveItems = (ids: unknown): MediaItem[] => {
    if (!library) throw new Error('Library is not ready yet.');
    if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) {
      throw new Error('Invalid selection.');
    }
    if (ids.length > 5000) throw new Error('Too many items selected at once.');
    const unique = [...new Set(ids as string[])];
    const resolved: MediaItem[] = [];
    for (const id of unique) {
      const item = library.getItem(id);
      if (item) resolved.push(item);
    }
    if (resolved.length === 0) throw new Error('The selected items are no longer in the library.');
    return resolved;
  };

  ipcMain.handle('clipboard:copy-files', async (_event, ids: unknown): Promise<CopyResult> => {
    const items = resolveItems(ids);
    await copyPathsToClipboard(items.map((item) => item.path));
    return { count: items.length, mode: 'files' };
  });

  ipcMain.handle('clipboard:copy-images', async (_event, ids: unknown): Promise<CopyResult> => {
    if (!media) throw new Error('Media service is not ready yet.');
    const items = resolveItems(ids);
    const images = items.filter((item) => item.kind === 'image');
    if (images.length === 0) throw new Error('No images are selected.');
    const preview = await media.clipboardPng(images[0]);
    if (images.length === 1) {
      await copyPngToClipboard(preview);
      return { count: 1, imageCount: 1, mode: 'image' };
    }
    // Multiple images: Explorer receives every image file, image editors receive the first bitmap.
    await copyPathsToClipboard(
      images.map((item) => item.path),
      preview,
    );
    return { count: images.length, imageCount: images.length, mode: 'images' };
  });

  const pickDestination = async (options: DestinationDialogOptions | undefined): Promise<string | null> => {
    const parent = BrowserWindow.getFocusedWindow() ?? mainWindow ?? undefined;
    const result = await dialog.showOpenDialog(parent!, {
      title: typeof options?.title === 'string' && options.title ? options.title : 'Choose folder',
      buttonLabel: typeof options?.buttonLabel === 'string' && options.buttonLabel ? options.buttonLabel : 'Select folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return path.resolve(result.filePaths[0]);
  };

  const uniqueDestination = async (dir: string, name: string): Promise<string> => {
    const ext = path.extname(name);
    const base = ext ? name.slice(0, -ext.length) : name;
    let candidate = path.join(dir, name);
    for (let index = 2; index < 10_000; index += 1) {
      try {
        await fs.access(candidate);
      } catch {
        return candidate;
      }
      candidate = path.join(dir, `${base} (${index})${ext}`);
    }
    throw new Error('Unable to choose a free file name.');
  };

  const errorTextOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

  ipcMain.handle('files:delete', async (_event, ids: unknown): Promise<FileOpResult> => {
    if (!library) throw new Error('Library is not ready yet.');
    const items = resolveItems(ids);
    let count = 0;
    let firstError = '';
    for (const item of items) {
      try {
        await shell.trashItem(item.path);
        count += 1;
      } catch (error) {
        firstError ||= errorTextOf(error);
      }
    }
    const state = await library.rescan();
    if (count === 0) throw new Error(firstError || 'Unable to delete the selected files.');
    if (firstError) throw new Error(`${count} completed, then: ${firstError}`);
    return { state, count };
  });

  ipcMain.handle(
    'files:move',
    async (_event, ids: unknown, options: DestinationDialogOptions | undefined): Promise<FileOpResult | null> => {
      if (!library) throw new Error('Library is not ready yet.');
      const items = resolveItems(ids);
      const destination = await pickDestination(options);
      if (!destination) return null;
      let count = 0;
      let firstError = '';
      for (const item of items) {
        try {
          const source = path.resolve(item.path);
          if (pathKey(path.dirname(source)) === pathKey(destination)) continue;
          const target = await uniqueDestination(destination, path.basename(source));
          try {
            await fs.rename(source, target);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error;
            const stat = await fs.stat(source);
            await fs.copyFile(source, target);
            await fs.utimes(target, stat.atime, stat.mtime).catch(() => undefined);
            await fs.unlink(source);
          }
          count += 1;
        } catch (error) {
          firstError ||= errorTextOf(error);
        }
      }
      const state = await library.rescan();
      if (count === 0) {
        if (firstError) throw new Error(firstError);
        return { state, count: 0 };
      }
      if (firstError) throw new Error(`${count} completed, then: ${firstError}`);
      return { state, count };
    },
  );

  ipcMain.handle(
    'files:copy-to',
    async (_event, ids: unknown, options: DestinationDialogOptions | undefined): Promise<FileOpResult | null> => {
      if (!library) throw new Error('Library is not ready yet.');
      const items = resolveItems(ids);
      const destination = await pickDestination(options);
      if (!destination) return null;
      let count = 0;
      let firstError = '';
      for (const item of items) {
        try {
          const source = path.resolve(item.path);
          const target = await uniqueDestination(destination, path.basename(source));
          const stat = await fs.stat(source);
          await fs.copyFile(source, target);
          await fs.utimes(target, stat.atime, stat.mtime).catch(() => undefined);
          count += 1;
        } catch (error) {
          firstError ||= errorTextOf(error);
        }
      }
      const state = library.coversPath(destination) ? await library.rescan() : library.getState();
      if (count === 0 && firstError) throw new Error(firstError);
      if (firstError) throw new Error(`${count} completed, then: ${firstError}`);
      return { state, count };
    },
  );
}

interface StoredWindowState {
  width: number;
  height: number;
  maximized?: boolean;
}

async function loadWindowState(): Promise<StoredWindowState> {
  const fallback: StoredWindowState = { width: 1440, height: 900 };
  try {
    const raw = JSON.parse(await fs.readFile(path.join(dataDir, 'window-state.json'), 'utf8'));
    const width = Number(raw?.width);
    const height = Number(raw?.height);
    return {
      width: Number.isFinite(width) ? Math.min(3840, Math.max(1024, Math.round(width))) : fallback.width,
      height: Number.isFinite(height) ? Math.min(2400, Math.max(680, Math.round(height))) : fallback.height,
      maximized: Boolean(raw?.maximized),
    };
  } catch {
    return fallback;
  }
}

function saveWindowState(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const maximized = mainWindow.isMaximized();
  const bounds = maximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
  const payload: StoredWindowState = { width: bounds.width, height: bounds.height, maximized };
  fs.mkdir(dataDir, { recursive: true })
    .then(() => fs.writeFile(path.join(dataDir, 'window-state.json'), JSON.stringify(payload), 'utf8'))
    .catch(() => undefined);
}

async function createWindow(): Promise<void> {
  const stored = await loadWindowState();
  const iconPath = path.join(app.getAppPath(), 'build', 'icon.png');
  const palette = WINDOW_THEMES[effectiveTheme(currentTheme)];

  const win = new BrowserWindow({
    width: stored.width,
    height: stored.height,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    title: 'Photelly',
    backgroundColor: palette.background,
    icon: existsSync(iconPath) ? iconPath : undefined,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: palette.overlay,
      symbolColor: palette.symbol,
      height: TITLE_BAR_HEIGHT,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      backgroundThrottling: false,
      webviewTag: false,
    },
  });
  mainWindow = win;

  if (stored.maximized) win.maximize();

  win.once('ready-to-show', () => {
    win.show();
  });

  const allowedOrigin = devServerUrl ? new URL(devServerUrl).origin : null;
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    const allowed = allowedOrigin ? url.startsWith(allowedOrigin) : url.startsWith('file://');
    if (!allowed) event.preventDefault();
  });
  win.webContents.on('will-attach-webview', (event) => event.preventDefault());

  let saveTimer: NodeJS.Timeout | null = null;
  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveWindowState, 400);
  };
  win.on('resize', scheduleSave);
  win.on('move', scheduleSave);
  win.on('close', saveWindowState);
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  if (devServerUrl) {
    await win.loadURL(devServerUrl);
  } else {
    await win.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));
  }
}

async function bootstrap(): Promise<void> {
  Menu.setApplicationMenu(null);
  dataDir = app.getPath('userData');
  await fs.mkdir(dataDir, { recursive: true });
  try {
    const storedTheme = JSON.parse(await fs.readFile(path.join(dataDir, 'theme.json'), 'utf8')) as { theme?: unknown };
    currentTheme =
      storedTheme?.theme === 'light' || storedTheme?.theme === 'dark' || storedTheme?.theme === 'system'
        ? storedTheme.theme
        : 'system';
  } catch {
    currentTheme = 'system';
  }
  nativeTheme.themeSource = currentTheme;
  nativeTheme.on('updated', () => {
    updateNativeChrome();
    broadcast('system-theme-changed', effectiveTheme());
  });

  media = new MediaService(dataDir);
  library = new LibraryService(dataDir, {
    onState: handleState,
    onProgress: handleProgress,
    onCacheBytes: (bytes) => broadcast('cache-bytes', bytes),
  });
  media.setOnCacheWritten((deltaBytes) => library?.addCacheBytes(deltaBytes));
  await library.init();

  const idFromRequest = (request: Request): string => {
    try {
      return new URL(request.url).hostname;
    } catch {
      return '';
    }
  };

  protocol.handle('pt-thumb', (request) => {
    if (!media) return Promise.resolve(new Response('Unavailable', { status: 503 }));
    let requestedEdge: string | null = null;
    try {
      requestedEdge = new URL(request.url).searchParams.get('s');
    } catch {
      // Ignore malformed URLs; the media service falls back to the full thumbnail size.
    }
    return media.handleThumbnail(idFromRequest(request), requestedEdge);
  });
  protocol.handle('pt-media', (request) => {
    if (!media) return Promise.resolve(new Response('Unavailable', { status: 503 }));
    return media.handleMedia(request, idFromRequest(request));
  });

  registerIpc();

  const sessionDefault = session.defaultSession;
  sessionDefault.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  sessionDefault.setPermissionCheckHandler(() => false);

  const seeded = (process.env.PHOTELLY_SEED_FOLDERS ?? '')
    .split(path.delimiter)
    .map((entry) => entry.trim())
    .filter(Boolean);

  if (seeded.length > 0 && library.getState().roots.length === 0) {
    // Used by automated checks and demos: finish the initial index before showing the window.
    await library.addPaths(seeded).catch((error) => console.error('[Photelly] Seed scan failed:', error));
  }

  await createWindow();

  if (seeded.length === 0) {
    // Rescan in the background; cached photos are already visible.
    void library.rescan().catch((error) => console.error('[Photelly] Initial rescan failed:', error));
  }
}

if (gotLock) {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(bootstrap).catch((error) => {
    console.error('[Photelly] Fatal startup error:', error);
    app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow().catch((error) => console.error('[Photelly] Failed to recreate window:', error));
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', (event) => {
    if (!library || isFlushingBeforeQuit) return;
    event.preventDefault();
    isFlushingBeforeQuit = true;
    void library
      .flush()
      .catch(() => undefined)
      .finally(() => app.quit());
  });
}

app.on('web-contents-created', (_event, contents) => {
  contents.on('will-navigate', (event, url) => {
    const allowed = devServerUrl ? url.startsWith(new URL(devServerUrl).origin) : url.startsWith('file://');
    if (!allowed) event.preventDefault();
  });
});

export { APP_NAME };

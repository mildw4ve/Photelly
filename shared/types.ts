export type MediaKind = 'image' | 'video';

export interface MediaItem {
  id: string;
  path: string;
  rootId: string;
  folderPath: string;
  name: string;
  ext: string;
  kind: MediaKind;
  size: number;
  mtimeMs: number;
  width: number;
  height: number;
  addedAt: number;
}

export interface FolderNode {
  path: string;
  name: string;
  directCount: number;
  totalCount: number;
  children: FolderNode[];
}

export interface SourceRoot {
  id: string;
  path: string;
  name: string;
  addedAt: number;
  itemCount: number;
  bytes: number;
  tree: FolderNode;
  missing?: boolean;
}

export interface LibrarySettings {
  includeVideos: boolean;
}

export interface ScanProgress {
  phase: 'walking' | 'reading' | 'saving';
  done: number;
  total: number;
  currentFolder: string;
  startedAt: number;
}

export interface LibraryState {
  items: MediaItem[];
  roots: SourceRoot[];
  favoriteIds: string[];
  settings: LibrarySettings;
  scanning: ScanProgress | null;
  cacheBytes: number;
  dataDir: string;
}

export interface FavoriteChange {
  id: string;
  value: boolean;
}

export interface AddResult {
  state: LibraryState;
  added: number;
  skipped: string[];
}

export interface CacheInfo {
  bytes: number;
  files: number;
}

export interface CopyResult {
  /** Number of clipboard entries written (files for file copies, image files for image copies). */
  count: number;
  imageCount?: number;
  /** image = single bitmap; images = image files plus a first-image bitmap preview. */
  mode?: 'files' | 'image' | 'images';
}

export interface RemoveResult {
  state: LibraryState;
  removedName: string;
}

export interface DestinationDialogOptions {
  title: string;
  buttonLabel: string;
}

export interface FileOpResult {
  state: LibraryState;
  count: number;
}

export type AppTheme = 'system' | 'dark' | 'light';

export interface PhotoApi {
  setTheme(theme: AppTheme): Promise<void>;
  getSystemTheme(): 'dark' | 'light';
  onSystemThemeChanged(cb: (theme: 'dark' | 'light') => void): () => void;
  getState(): Promise<LibraryState>;
  pickFolders(): Promise<AddResult | null>;
  addFolderPaths(paths: string[]): Promise<AddResult>;
  removeFolder(folderId: string): Promise<RemoveResult>;
  rescan(): Promise<LibraryState>;
  setFavorite(id: string, value: boolean): Promise<FavoriteChange>;
  setIncludeVideos(value: boolean): Promise<LibraryState>;
  clearThumbnailCache(): Promise<CacheInfo>;
  getCacheInfo(): Promise<CacheInfo>;
  openInDefaultApp(id: string): Promise<void>;
  showInFolder(id: string): Promise<void>;
  openDataDir(): Promise<void>;
  copyFiles(ids: string[]): Promise<CopyResult>;
  copyImages(ids: string[]): Promise<CopyResult>;
  deleteItems(ids: string[]): Promise<FileOpResult>;
  moveItems(ids: string[], options: DestinationDialogOptions): Promise<FileOpResult | null>;
  copyItemsTo(ids: string[], options: DestinationDialogOptions): Promise<FileOpResult | null>;
  getPathForFile(file: File): string;
  onLibraryUpdated(cb: (state: LibraryState) => void): () => void;
  onScanProgress(cb: (progress: ScanProgress | null) => void): () => void;
  onFavoriteChanged(cb: (change: FavoriteChange) => void): () => void;
  onCacheBytes(cb: (bytes: number) => void): () => void;
}

export interface PersistedLibrary {
  version: 1;
  folders: Array<{ id: string; path: string; name: string; addedAt: number }>;
  items: MediaItem[];
  favoriteIds: string[];
  settings: LibrarySettings;
}

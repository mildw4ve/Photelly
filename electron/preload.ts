import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';
import type {
  AddResult,
  AppTheme,
  CacheInfo,
  CopyResult,
  DestinationDialogOptions,
  FavoriteChange,
  FileOpResult,
  LibraryState,
  PhotoApi,
  RemoveResult,
  ScanProgress,
} from '../shared/types';

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const api: PhotoApi = {
  setTheme: (theme: AppTheme) => ipcRenderer.invoke('app:set-theme', theme) as Promise<void>,
  getSystemTheme: () => ipcRenderer.sendSync('app:get-system-theme') as 'dark' | 'light',
  onSystemThemeChanged: (callback) => subscribe<'dark' | 'light'>('system-theme-changed', callback),
  getState: () => ipcRenderer.invoke('library:get-state') as Promise<LibraryState>,
  pickFolders: () => ipcRenderer.invoke('library:pick-folders') as Promise<AddResult | null>,
  addFolderPaths: (paths: string[]) => ipcRenderer.invoke('library:add-paths', paths) as Promise<AddResult>,
  removeFolder: (folderId: string) => ipcRenderer.invoke('library:remove-folder', folderId) as Promise<RemoveResult>,
  rescan: () => ipcRenderer.invoke('library:rescan') as Promise<LibraryState>,
  setFavorite: (id: string, value: boolean) =>
    ipcRenderer.invoke('library:set-favorite', id, value) as Promise<FavoriteChange>,
  setIncludeVideos: (value: boolean) =>
    ipcRenderer.invoke('library:set-include-videos', value) as Promise<LibraryState>,
  clearThumbnailCache: () => ipcRenderer.invoke('cache:clear') as Promise<CacheInfo>,
  getCacheInfo: () => ipcRenderer.invoke('cache:info') as Promise<CacheInfo>,
  openInDefaultApp: (id: string) => ipcRenderer.invoke('shell:open-default', id) as Promise<void>,
  showInFolder: (id: string) => ipcRenderer.invoke('shell:show-in-folder', id) as Promise<void>,
  openDataDir: () => ipcRenderer.invoke('shell:open-data-dir') as Promise<void>,
  copyFiles: (ids: string[]) => ipcRenderer.invoke('clipboard:copy-files', ids) as Promise<CopyResult>,
  copyImages: (ids: string[]) => ipcRenderer.invoke('clipboard:copy-images', ids) as Promise<CopyResult>,
  deleteItems: (ids: string[]) => ipcRenderer.invoke('files:delete', ids) as Promise<FileOpResult>,
  moveItems: (ids: string[], options: DestinationDialogOptions) =>
    ipcRenderer.invoke('files:move', ids, options) as Promise<FileOpResult | null>,
  copyItemsTo: (ids: string[], options: DestinationDialogOptions) =>
    ipcRenderer.invoke('files:copy-to', ids, options) as Promise<FileOpResult | null>,
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  onLibraryUpdated: (callback) => subscribe<LibraryState>('library-updated', callback),
  onScanProgress: (callback) => subscribe<ScanProgress | null>('scan-progress', callback),
  onFavoriteChanged: (callback) => subscribe<FavoriteChange>('favorite-changed', callback),
  onCacheBytes: (callback) => subscribe<number>('cache-bytes', callback),
};

contextBridge.exposeInMainWorld('photelly', api);

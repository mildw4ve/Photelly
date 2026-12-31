import { FolderPlus, Loader2, PanelLeftOpen, RotateCcw, SearchX } from 'lucide-react';
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { LibraryState, MediaItem, ScanProgress, SourceRoot } from '../shared/types';
import { AboutModal } from './components/AboutModal';
import { BrandLogo } from './components/Brand';
import { ConfirmDelete } from './components/ConfirmDelete';
import { ContextMenu, type ContextMenuRequest } from './components/ContextMenu';
import { EmptyState, Onboarding } from './components/EmptyState';
import { Gallery } from './components/Gallery';
import { GalleryHeader } from './components/GalleryHeader';
import { PhotoViewer } from './components/PhotoViewer';
import { PropertiesModal } from './components/PropertiesModal';
import { SettingsModal } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import { TitleBar } from './components/TitleBar';
import { Toasts, type ToastItem, type ToastKind } from './components/Toasts';
import { rootColor } from './lib/colors';
import { clampDensity, DEFAULT_DENSITY } from './lib/density';
import {
  DEFAULT_FILTERS,
  SORT_OPTIONS,
  applyFilters,
  buildSearchIndex,
  isInsideFolder,
  matchesView,
  pathKey,
  type FilterState,
  type SortKey,
  type View,
} from './lib/filter';
import { formatBytes, formatNumber } from './lib/format';
import { LANGUAGES, useI18n, type Language, type Theme, type ThemePreference } from './lib/i18n';
import { addRangeSelection, pruneSelection, toggleSelection } from './lib/selection';

interface UiPrefs {
  density: number;
  /** null = automatic width that follows the window size; a number is a user-resized width. */
  sidebarWidth: number | null;
  sidebarCollapsed: boolean;
  sort: SortKey;
  expanded: string[];
  wheelScaleEnabled: boolean;
  theme: ThemePreference;
  language: Language;
}

const UI_PREFS_KEY = 'photelly.ui.v1';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function autoSidebarWidth(viewportWidth: number): number {
  return Math.round(clamp(viewportWidth * 0.205, 276, 356));
}

function loadUiPrefs(): UiPrefs {
  const fallback: UiPrefs = {
    density: DEFAULT_DENSITY,
    sidebarWidth: null,
    sidebarCollapsed: false,
    sort: 'newest',
    expanded: [],
    wheelScaleEnabled: true,
    theme: 'system',
    language: 'en',
  };
  try {
    const raw = localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<UiPrefs>;
    const storedWidth = Number(parsed.sidebarWidth);
    return {
      density: clampDensity(Number(parsed.density)),
      sidebarWidth: Number.isFinite(storedWidth) && storedWidth > 0 ? clamp(Math.round(storedWidth), 252, 420) : null,
      sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
      sort: SORT_OPTIONS.some((option) => option.key === parsed.sort) ? (parsed.sort as SortKey) : 'newest',
      expanded: Array.isArray(parsed.expanded) ? parsed.expanded.filter((key) => typeof key === 'string') : [],
      wheelScaleEnabled: parsed.wheelScaleEnabled !== false,
      theme: parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system' ? parsed.theme : 'system',
      language: LANGUAGES.some((entry) => entry.code === parsed.language) ? (parsed.language as Language) : 'en',
    };
  } catch {
    return fallback;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '';
}

function folderLeafName(folderPath: string): string {
  const parts = folderPath.replace(/[\\/]+$/, '').split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? folderPath;
}

function relativeSegments(rootPath: string, targetPath: string): string[] {
  const cleanRoot = rootPath.replace(/\//g, '\\').replace(/\\+$/, '');
  const cleanTarget = targetPath.replace(/\//g, '\\').replace(/\\+$/, '');
  if (!cleanTarget.toLowerCase().startsWith(cleanRoot.toLowerCase())) return [];
  const rest = cleanTarget.slice(cleanRoot.length).replace(/^\\+/, '');
  return rest ? rest.split('\\').filter(Boolean) : [];
}

interface ViewerSession {
  ids: string[];
  index: number;
  slideshow: boolean;
  key: number;
}

function readSystemTheme(): Theme {
  try {
    const fromNative = window.photelly?.getSystemTheme?.();
    if (fromNative === 'dark' || fromNative === 'light') return fromNative;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'dark';
  }
}

export default function App() {
  const { t, tc, language, locale, setLanguage } = useI18n();
  const [prefs, setPrefs] = useState<UiPrefs>(loadUiPrefs);
  const [systemTheme, setSystemTheme] = useState<Theme>(readSystemTheme);
  const resolvedTheme: Theme = prefs.theme === 'system' ? systemTheme : prefs.theme;
  const [windowWidth, setWindowWidth] = useState(() => (typeof window === 'undefined' ? 1440 : window.innerWidth));
  const sidebarWidth = prefs.sidebarWidth ?? autoSidebarWidth(windowWidth);
  const effectiveSidebarWidthRef = useRef(sidebarWidth);
  effectiveSidebarWidthRef.current = sidebarWidth;

  const [library, setLibrary] = useState<LibraryState | null>(null);
  const [scanning, setScanning] = useState<ScanProgress | null>(null);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set());
  const favoritesRef = useRef(favorites);

  const [view, setView] = useState<View>({ type: 'all' });
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [viewer, setViewer] = useState<ViewerSession | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;
  const selectionAnchorRef = useRef<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuRequest | null>(null);
  const [propertiesIds, setPropertiesIds] = useState<string[] | null>(null);
  const [deleteRequest, setDeleteRequest] = useState<{ ids: string[] } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const dragDepthRef = useRef(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastIdRef = useRef(0);
  const toastTimersRef = useRef<Map<number, number>>(new Map());

  const searchRef = useRef<HTMLInputElement>(null);
  const knownRootsRef = useRef<Set<string>>(new Set());

  const commitFavorites = useCallback((next: Set<string>) => {
    favoritesRef.current = next;
    setFavorites(next);
  }, []);

  // UI preferences persistence.
  useEffect(() => {
    try {
      localStorage.setItem(UI_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Best-effort preference persistence.
    }
  }, [prefs]);

  // Track viewport width so the automatic sidebar width follows window resizes.
  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Track the OS appearance so the default "System" theme follows Windows live.
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const updateFromMedia = () => setSystemTheme(media.matches ? 'dark' : 'light');
    updateFromMedia();
    media.addEventListener('change', updateFromMedia);
    const offNative = window.photelly?.onSystemThemeChanged?.((next) => setSystemTheme(next));
    return () => {
      media.removeEventListener('change', updateFromMedia);
      offNative?.();
    };
  }, []);

  // Apply the effective theme to the document; the preference itself drives native chrome.
  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
  }, [resolvedTheme]);

  useEffect(() => {
    window.photelly?.setTheme?.(prefs.theme).catch(() => undefined);
  }, [prefs.theme]);

  // Apply the persisted UI language to the translation store and document language.
  useEffect(() => {
    setLanguage(prefs.language);
  }, [prefs.language, setLanguage]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  // Subscribe to the main process before asking for the initial snapshot.
  useEffect(() => {
    const api = window.photelly;
    if (!api) {
      setFatalError('desktop-bridge');
      return;
    }
    let alive = true;
    let libraryEventSeen = false;

    const applyState = (state: LibraryState) => {
      setLibrary(state);
      commitFavorites(new Set(state.favoriteIds));
      setScanning(state.scanning);
      setView((previous) => {
        if (previous.type !== 'folder') return previous;
        const stillCovered = state.roots.some((root) => isInsideFolder(previous.path, root.path));
        return stillCovered ? previous : { type: 'all' };
      });
    };

    const offLibrary = api.onLibraryUpdated((state) => {
      if (!alive) return;
      libraryEventSeen = true;
      applyState(state);
    });
    const offProgress = api.onScanProgress((progress) => {
      if (!alive) return;
      setScanning(progress);
    });
    const offFavorite = api.onFavoriteChanged(({ id, value }) => {
      if (!alive) return;
      const next = new Set(favoritesRef.current);
      if (value) next.add(id);
      else next.delete(id);
      commitFavorites(next);
    });
    const offCacheBytes = api.onCacheBytes((bytes) => {
      if (!alive) return;
      setLibrary((previous) => (previous && previous.cacheBytes !== bytes ? { ...previous, cacheBytes: bytes } : previous));
    });

    api
      .getState()
      .then((state) => {
        if (!alive || libraryEventSeen) return;
        applyState(state);
      })
      .catch((error) => {
        if (alive) setFatalError(errorMessage(error));
      });

    return () => {
      alive = false;
      offLibrary();
      offProgress();
      offFavorite();
      offCacheBytes();
    };
  }, [commitFavorites]);

  // Automatically expand newly added root folders, while preserving manual collapse state.
  const roots = library?.roots;
  useEffect(() => {
    if (!roots) return;
    const fresh: string[] = [];
    for (const root of roots) {
      const key = pathKey(root.path);
      if (!knownRootsRef.current.has(key)) {
        knownRootsRef.current.add(key);
        fresh.push(key);
      }
    }
    if (fresh.length === 0) return;
    setPrefs((previous) => {
      const next = new Set(previous.expanded);
      let changed = false;
      for (const key of fresh) {
        if (!next.has(key)) {
          next.add(key);
          changed = true;
        }
      }
      return changed ? { ...previous, expanded: [...next] } : previous;
    });
  }, [roots]);

  // Clean up toast timers on unmount.
  useEffect(
    () => () => {
      for (const timer of toastTimersRef.current.values()) window.clearTimeout(timer);
      toastTimersRef.current.clear();
    },
    [],
  );

  const dismissToast = useCallback((id: number) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((previous) => previous.filter((toast) => toast.id !== id));
  }, []);

  const pushToast = useCallback((kind: ToastKind, message: string) => {
    const id = ++toastIdRef.current;
    setToasts((previous) => [...previous.slice(-3), { id, kind, message }]);
    const timer = window.setTimeout(
      () => {
        toastTimersRef.current.delete(id);
        setToasts((previous) => previous.filter((toast) => toast.id !== id));
      },
      kind === 'error' ? 6500 : 4200,
    );
    toastTimersRef.current.set(id, timer);
  }, []);

  const errorText = useCallback(
    (prefixKey: string, error: unknown) => {
      const message = error instanceof Error && error.message ? error.message : t('Something went wrong.');
      return t(prefixKey, { error: message });
    },
    [t],
  );

  const items = library?.items ?? [];
  const favoriteIds = favorites;
  const expanded = useMemo(() => new Set(prefs.expanded), [prefs.expanded]);

  const itemsById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const deleteItemsList = useMemo(() => {
    if (!deleteRequest) return null;
    const resolved: MediaItem[] = [];
    for (const id of deleteRequest.ids) {
      const item = itemsById.get(id);
      if (item) resolved.push(item);
    }
    return resolved;
  }, [deleteRequest, itemsById]);
  const searchIndex = useMemo(() => buildSearchIndex(items), [items, language]);
  const rootNames = useMemo(() => new Map((library?.roots ?? []).map((root) => [root.id, root.name])), [library?.roots]);

  const scopeItems = useMemo(
    () => items.filter((item) => matchesView(item, view, favoriteIds)),
    [items, view, favoriteIds],
  );

  const filtered = useMemo(
    () =>
      applyFilters(items, {
        view,
        favorites: favoriteIds,
        query: deferredQuery,
        filters,
        sort: prefs.sort,
        searchIndex,
      }),
    [items, view, favoriteIds, deferredQuery, filters, prefs.sort, searchIndex],
  );

  const resetKey = `${view.type}:${view.type === 'folder' ? pathKey(view.path) : ''}|${prefs.sort}|${deferredQuery.trim()}|${filters.kind}|${filters.favoritesOnly ? 1 : 0}`;
  const filteredRef = useRef(filtered);
  filteredRef.current = filtered;
  const filteredIdSet = useMemo(() => new Set(filtered.map((item) => item.id)), [filtered]);
  const selectedItemsOrdered = useMemo(() => filtered.filter((item) => selectedIds.has(item.id)), [filtered, selectedIds]);
  const selectedCount = selectedItemsOrdered.length;
  const selectedImageCount = useMemo(
    () => selectedItemsOrdered.reduce((count, item) => count + (item.kind === 'image' ? 1 : 0), 0),
    [selectedItemsOrdered],
  );

  // Changing view, search, filters or sort clears the selection and any open context menu.
  useEffect(() => {
    selectionAnchorRef.current = null;
    setSelectedIds((previous) => (previous.size === 0 ? previous : new Set()));
    setContextMenu((previous) => (previous ? null : previous));
  }, [resetKey]);

  // Keep the selection in sync when items disappear (for example after un-favoriting or a rescan).
  useEffect(() => {
    setSelectedIds((previous) => {
      if (previous.size === 0) return previous;
      const pruned = pruneSelection(previous, filteredIdSet);
      return pruned ?? previous;
    });
  }, [filteredIdSet]);

  // Opening a modal or the viewer dismisses any grid context menu that was left open.
  useEffect(() => {
    if (viewer || settingsOpen || aboutOpen) setContextMenu((previous) => (previous ? null : previous));
  }, [viewer, settingsOpen, aboutOpen]);

  const rootForView = useMemo(() => {
    if (view.type !== 'folder') return undefined;
    let best: SourceRoot | undefined;
    for (const root of roots ?? []) {
      if (isInsideFolder(view.path, root.path)) {
        if (!best || root.path.length > best.path.length) best = root;
      }
    }
    return best;
  }, [roots, view]);

  const breadcrumb = useMemo(() => {
    if (view.type !== 'folder' || !rootForView) return '';
    return [rootForView.name, ...relativeSegments(rootForView.path, view.path)].join(' › ');
  }, [view, rootForView]);

  const isFiltering = deferredQuery.trim().length > 0 || filters.kind !== 'all' || filters.favoritesOnly;
  const hasSearchOrFilters = query.trim().length > 0 || filters.kind !== 'all' || filters.favoritesOnly;

  const photoCount = (list: MediaItem[]) => list.reduce((count, item) => count + (item.kind === 'image' ? 1 : 0), 0);
  const videoCount = (list: MediaItem[]) => list.length - photoCount(list);

  const scopePhotos = photoCount(scopeItems);
  const scopeVideos = videoCount(scopeItems);
  const resultPhotos = photoCount(filtered);
  const resultVideos = videoCount(filtered);

  let title = t('All Photos');
  let pageIcon: 'all' | 'favorites' | 'folder' = 'all';
  if (view.type === 'favorites') {
    title = t('Favorites');
    pageIcon = 'favorites';
  } else if (view.type === 'folder') {
    title = folderLeafName(view.path) || rootForView?.name || view.path;
    pageIcon = 'folder';
  }
  const iconColor = rootForView ? rootColor(rootForView.id).color : undefined;

  const countsText = isFiltering
    ? `${tc('result', filtered.length)} · ${tc('photo', resultPhotos)}, ${tc('video', resultVideos)}`
    : `${tc('photo', scopePhotos)}, ${tc('video', scopeVideos)}`;
  const subtitle = view.type === 'folder' && breadcrumb ? `${countsText} · ${t('in {path}', { path: breadcrumb })}` : countsText;

  const showOnboarding = Boolean(library) && (library?.roots.length ?? 0) === 0 && view.type === 'all';

  const selectView = useCallback((next: View) => {
    setView(next);
  }, []);

  const toggleExpanded = useCallback((key: string) => {
    setPrefs((previous) => {
      const next = new Set(previous.expanded);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return { ...previous, expanded: [...next] };
    });
  }, []);

  const setSort = useCallback((sort: SortKey) => {
    setPrefs((previous) => ({ ...previous, sort }));
  }, []);

  const setDensity = useCallback((value: number) => {
    setPrefs((previous) => ({ ...previous, density: clampDensity(value) }));
  }, []);

  const handleThemeChange = useCallback((theme: ThemePreference) => {
    setPrefs((previous) => ({ ...previous, theme }));
  }, []);

  const handleLanguageChange = useCallback((next: Language) => {
    setPrefs((previous) => ({ ...previous, language: next }));
  }, []);

  const handleWheelScale = useCallback((deltaY: number) => {
    const step = clamp(deltaY, -120, 120);
    setPrefs((previous) => ({ ...previous, density: clampDensity(previous.density * Math.exp(-step * 0.0016)) }));
  }, []);

  const handleToggleWheelScale = useCallback(
    (value: boolean) => {
      setPrefs((previous) => ({ ...previous, wheelScaleEnabled: value }));
      pushToast('info', value ? t('Ctrl + wheel now resizes the gallery grid.') : t('Ctrl + wheel grid scaling is off.'));
    },
    [pushToast, t],
  );

  const commitSelected = useCallback((next: Set<string>) => {
    selectedIdsRef.current = next;
    setSelectedIds(next);
  }, []);

  const clearSelection = useCallback(() => {
    selectionAnchorRef.current = null;
    setContextMenu((previous) => (previous ? null : previous));
    setSelectedIds((previous) => (previous.size === 0 ? previous : new Set()));
  }, []);

  const handleSelectClick = useCallback(
    (id: string, range: boolean) => {
      const orderedIds = filteredRef.current.map((item) => item.id);
      const current = selectedIdsRef.current;
      const next = range
        ? addRangeSelection(current, orderedIds, selectionAnchorRef.current, id)
        : toggleSelection(current, id);
      selectionAnchorRef.current = id;
      commitSelected(next);
    },
    [commitSelected],
  );

  const closeContextMenu = useCallback(() => setContextMenu(null), []);

  const handleCardContextMenu = useCallback(
    (id: string, x: number, y: number) => {
      const current = selectedIdsRef.current;
      let ids: string[];
      if (current.has(id)) {
        ids = filteredRef.current.filter((item) => current.has(item.id)).map((item) => item.id);
        if (ids.length === 0) ids = [id];
      } else {
        ids = [id];
        selectionAnchorRef.current = id;
        commitSelected(new Set(ids));
      }
      setContextMenu({ x, y, ids, source: 'grid' });
    },
    [commitSelected],
  );

  const handleViewerContextMenu = useCallback((id: string, x: number, y: number) => {
    setContextMenu({ x, y, ids: [id], source: 'viewer' });
  }, []);

  const handleCopyFiles = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      try {
        const result = await window.photelly.copyFiles(ids);
        pushToast('success', t('Copied {files} to the clipboard.', { files: tc('file', result.count) }));
      } catch (error) {
        pushToast('error', errorText("Couldn't copy files: {error}", error));
      }
    },
    [pushToast, t, tc, errorText],
  );

  const handleCopyImages = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      try {
        const result = await window.photelly.copyImages(ids);
        const imageCount = result.imageCount ?? result.count;
        const message =
          result.mode === 'images'
            ? t('Copied {images} — paste in File Explorer for all files, or into an image app for the first image.', {
                images: tc('image', imageCount),
              })
            : imageCount === 1
              ? t('Copied image to the clipboard.')
              : t('Copied {images} to the clipboard.', { images: tc('image', imageCount) });
        pushToast('success', message);
      } catch (error) {
        pushToast('error', errorText("Couldn't copy images: {error}", error));
      }
    },
    [pushToast, t, tc, errorText],
  );

  const copyFilesFromMenu = useCallback(
    (ids: string[]) => {
      void handleCopyFiles(ids);
    },
    [handleCopyFiles],
  );

  const copyImagesFromMenu = useCallback(
    (ids: string[]) => {
      void handleCopyImages(ids);
    },
    [handleCopyImages],
  );

  const handleCopySelectedFiles = useCallback(() => {
    const ids = filteredRef.current.filter((item) => selectedIdsRef.current.has(item.id)).map((item) => item.id);
    void handleCopyFiles(ids);
  }, [handleCopyFiles]);

  const handleCopySelectedImages = useCallback(() => {
    const ids = filteredRef.current
      .filter((item) => selectedIdsRef.current.has(item.id) && item.kind === 'image')
      .map((item) => item.id);
    void handleCopyImages(ids);
  }, [handleCopyImages]);

  const handleOpenDefault = useCallback(
    (id: string) => {
      window.photelly.openInDefaultApp(id).catch((error) => pushToast('error', errorMessage(error)));
    },
    [pushToast],
  );

  const handleShowInFolder = useCallback(
    (id: string) => {
      window.photelly.showInFolder(id).catch((error) => pushToast('error', errorMessage(error)));
    },
    [pushToast],
  );

  const requestDelete = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setPropertiesIds(null);
    setDeleteRequest({ ids });
  }, []);

  const requestDeleteOne = useCallback(
    (id: string) => {
      requestDelete([id]);
    },
    [requestDelete],
  );

  const cancelDelete = useCallback(() => {
    if (!deleteBusy) setDeleteRequest(null);
  }, [deleteBusy]);

  const confirmDelete = useCallback(async () => {
    if (!deleteRequest || deleteBusy) return;
    setDeleteBusy(true);
    try {
      const result = await window.photelly.deleteItems(deleteRequest.ids);
      pushToast('success', t('Moved {files} to the Recycle Bin.', { files: tc('file', result.count) }));
      setDeleteRequest(null);
    } catch (error) {
      setDeleteRequest(null);
      pushToast('error', errorText("Couldn't delete files: {error}", error));
    } finally {
      setDeleteBusy(false);
    }
  }, [deleteRequest, deleteBusy, pushToast, t, tc, errorText]);

  const handleMoveTo = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      try {
        const result = await window.photelly.moveItems(ids, {
          title: t('Move to folder'),
          buttonLabel: t('Move here'),
        });
        if (!result || result.count === 0) return;
        pushToast('success', t('Moved {files}.', { files: tc('file', result.count) }));
      } catch (error) {
        pushToast('error', errorText("Couldn't move files: {error}", error));
      }
    },
    [pushToast, t, tc, errorText],
  );

  const handleCopyTo = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      try {
        const result = await window.photelly.copyItemsTo(ids, {
          title: t('Copy to folder'),
          buttonLabel: t('Copy here'),
        });
        if (!result || result.count === 0) return;
        pushToast('success', t('Copied {files} to the folder.', { files: tc('file', result.count) }));
      } catch (error) {
        pushToast('error', errorText("Couldn't copy files to the folder: {error}", error));
      }
    },
    [pushToast, t, tc, errorText],
  );

  const handleProperties = useCallback((ids: string[]) => {
    if (ids.length > 0) setPropertiesIds(ids);
  }, []);

  const closeProperties = useCallback(() => setPropertiesIds(null), []);

  const collapseSidebar = useCallback(() => {
    setPrefs((previous) => ({ ...previous, sidebarCollapsed: true }));
  }, []);

  const expandSidebar = useCallback(() => {
    setPrefs((previous) => ({ ...previous, sidebarCollapsed: false }));
  }, []);

  const handleResizeStart = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = effectiveSidebarWidthRef.current;
    document.body.classList.add('is-resizing');

    const handleMove = (moveEvent: PointerEvent) => {
      const next = Math.round(clamp(startWidth + (moveEvent.clientX - startX), 252, 420));
      setPrefs((previous) => (previous.sidebarWidth === next ? previous : { ...previous, sidebarWidth: next }));
    };
    const handleUp = () => {
      document.body.classList.remove('is-resizing');
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  }, []);

  const reportAddResult = useCallback(
    (added: number, skipped: string[], state: LibraryState) => {
      if (added > 0) {
        const extra =
          skipped.length > 0 ? ` ${t('{paths} already in your library.', { paths: tc('path', skipped.length) })}` : '';
        pushToast(
          'success',
          `${t('Added {folders}.', { folders: tc('folder', added) })}${extra} ${t('Library now has {items}.', {
            items: tc('item', state.items.length),
          })}`,
        );
      } else if (skipped.length > 0) {
        pushToast('info', t('That folder is already in your library.'));
      }
    },
    [pushToast, t, tc],
  );

  const handleAddFolders = useCallback(async () => {
    const api = window.photelly;
    if (!api || addingRef.current) return;
    addingRef.current = true;
    setAdding(true);
    try {
      const result = await api.pickFolders();
      if (result) reportAddResult(result.added, result.skipped, result.state);
    } catch (error) {
      pushToast('error', errorText("Couldn't add folders: {error}", error));
    } finally {
      addingRef.current = false;
      setAdding(false);
    }
  }, [pushToast, reportAddResult, errorText]);

  const addDroppedPaths = useCallback(
    async (paths: string[]) => {
      const api = window.photelly;
      if (!api || paths.length === 0 || addingRef.current) return;
      addingRef.current = true;
      setAdding(true);
      try {
        const result = await api.addFolderPaths(paths);
        reportAddResult(result.added, result.skipped, result.state);
      } catch (error) {
        pushToast('error', errorText("Couldn't add the dropped items: {error}", error));
      } finally {
        addingRef.current = false;
        setAdding(false);
      }
    },
    [pushToast, reportAddResult, errorText],
  );

  const handleRemoveFolder = useCallback(
    async (folderId: string) => {
      try {
        const result = await window.photelly.removeFolder(folderId);
        pushToast('info', t('Removed “{name}” from Photelly. Files on disk were not changed.', { name: result.removedName }));
      } catch (error) {
        pushToast('error', errorText("Couldn't remove folder: {error}", error));
      }
    },
    [pushToast, t, errorText],
  );

  const handleRescan = useCallback(async () => {
    try {
      await window.photelly.rescan();
      pushToast('success', t('Library is up to date.'));
    } catch (error) {
      pushToast('error', errorText('Rescan failed: {error}', error));
    }
  }, [pushToast, t, errorText]);

  const handleToggleVideos = useCallback(
    async (value: boolean) => {
      try {
        await window.photelly.setIncludeVideos(value);
        pushToast(
          'info',
          value
            ? t('Videos are now included in your library.')
            : t('Videos are hidden from your library. Files on disk were not changed.'),
        );
      } catch (error) {
        pushToast('error', errorText("Couldn't update preferences: {error}", error));
      }
    },
    [pushToast, t, errorText],
  );

  const handleClearCache = useCallback(async () => {
    try {
      const cleared = await window.photelly.clearThumbnailCache();
      pushToast(
        'success',
        cleared.bytes > 0
          ? t('Cleared {size} of cached thumbnails.', { size: formatBytes(cleared.bytes) })
          : t('Thumbnail cache was already empty.'),
      );
    } catch (error) {
      pushToast('error', errorText("Couldn't clear the cache: {error}", error));
    }
  }, [pushToast, t, errorText]);

  const handleOpenDataDir = useCallback(() => {
    window.photelly
      .openDataDir()
      .catch((error) => pushToast('error', errorText("Couldn't open the data folder: {error}", error)));
  }, [pushToast, errorText]);

  const handleToggleFavorite = useCallback(
    (id: string, value: boolean) => {
      const api = window.photelly;
      const wasFavorite = favoritesRef.current.has(id);
      const nextValue = Boolean(value);
      if (wasFavorite === nextValue) return;

      const applyLocal = (on: boolean) => {
        const next = new Set(favoritesRef.current);
        if (on) next.add(id);
        else next.delete(id);
        commitFavorites(next);
      };

      applyLocal(nextValue);
      api.setFavorite(id, nextValue).catch((error) => {
        applyLocal(wasFavorite);
        pushToast('error', errorText("Couldn't update favorites: {error}", error));
      });
    },
    [commitFavorites, pushToast, errorText],
  );

  const clearSearchAndFilters = useCallback(() => {
    setQuery('');
    setFilters(DEFAULT_FILTERS);
  }, []);

  const openViewer = useCallback(
    (id: string) => {
      const index = filtered.findIndex((item) => item.id === id);
      if (index < 0) return;
      setViewer({ ids: filtered.map((item) => item.id), index, slideshow: false, key: Date.now() });
    },
    [filtered],
  );

  const startSlideshow = useCallback(() => {
    const ids = filtered.filter((item) => item.kind === 'image').map((item) => item.id);
    if (ids.length === 0) {
      pushToast('info', t('There are no photos in this view to play in a slideshow.'));
      return;
    }
    setViewer({ ids, index: 0, slideshow: true, key: Date.now() });
  }, [filtered, pushToast]);

  const closeViewer = useCallback(() => setViewer(null), []);

  const viewerItems = useMemo(() => {
    if (!viewer) return [];
    const list: MediaItem[] = [];
    for (const id of viewer.ids) {
      const item = itemsById.get(id);
      if (item) list.push(item);
    }
    return list;
  }, [viewer, itemsById]);

  // If a rescan or folder removal empties the viewer's snapshot, close the viewer cleanly.
  useEffect(() => {
    if (viewer && viewerItems.length === 0) setViewer(null);
  }, [viewer, viewerItems.length]);

  // Never let Chromium zoom the whole interface with Ctrl + wheel; the gallery and viewer
  // handle that gesture themselves.
  useEffect(() => {
    const preventBrowserZoom = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) event.preventDefault();
    };
    window.addEventListener('wheel', preventBrowserZoom, { passive: false });
    return () => window.removeEventListener('wheel', preventBrowserZoom);
  }, []);

  // Global app shortcuts: search, settings, select all, copy selection, clear selection.
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = Boolean(
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable),
      );
      const modifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (modifier && key === 'f') {
        if (viewer || settingsOpen || aboutOpen) return;
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
        return;
      }
      if (modifier && key === ',') {
        if (viewer) return;
        event.preventDefault();
        setSettingsOpen(true);
        return;
      }

      if (viewer || settingsOpen || aboutOpen || propertiesIds || deleteRequest) return;

      if (event.key === 'Delete' && !typing && selectedIdsRef.current.size > 0) {
        event.preventDefault();
        const ids = filteredRef.current
          .filter((item) => selectedIdsRef.current.has(item.id))
          .map((item) => item.id);
        if (ids.length > 0) requestDelete(ids);
        return;
      }

      if (modifier && key === 'a' && !typing) {
        event.preventDefault();
        const ordered = filteredRef.current;
        selectionAnchorRef.current = ordered[0]?.id ?? null;
        commitSelected(new Set(ordered.map((item) => item.id)));
        setContextMenu((previous) => (previous ? null : previous));
        return;
      }

      if (modifier && key === 'c' && !typing) {
        if (selectedIdsRef.current.size === 0) return;
        event.preventDefault();
        const ids = filteredRef.current
          .filter((item) => selectedIdsRef.current.has(item.id))
          .map((item) => item.id);
        void handleCopyFiles(ids);
        return;
      }

      if (event.key === 'Escape' && !typing && selectedIdsRef.current.size > 0) {
        event.preventDefault();
        clearSelection();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [
    viewer,
    settingsOpen,
    aboutOpen,
    propertiesIds,
    deleteRequest,
    commitSelected,
    clearSelection,
    handleCopyFiles,
    requestDelete,
  ]);

  // Drag and drop folders/files from Explorer.
  const dragHasFiles = (event: ReactDragEvent<HTMLDivElement>) => Array.from(event.dataTransfer.types).includes('Files');

  const handleDragEnter = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!dragHasFiles(event)) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragActive(true);
  };
  const handleDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!dragHasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };
  const handleDragLeave = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!dragHasFiles(event)) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragActive(false);
  };
  const handleDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!dragHasFiles(event)) return;
    event.preventDefault();
    dragDepthRef.current = 0;
    setDragActive(false);
    const paths = Array.from(event.dataTransfer.files)
      .map((file) => {
        try {
          return window.photelly.getPathForFile(file);
        } catch {
          return '';
        }
      })
      .filter(Boolean);
    if (paths.length === 0) {
      pushToast('error', t('Could not read the dropped items. Try adding the folder with Import instead.'));
      return;
    }
    void addDroppedPaths(paths);
  };

  if (fatalError) {
    return (
      <div className="boot-screen">
        <BrandLogo size={54} />
        <h1>{t("Photelly couldn't start")}</h1>
        <p>
          {fatalError === 'desktop-bridge'
            ? t('The desktop bridge is unavailable. Open Photelly through Electron.')
            : fatalError}
        </p>
        <button type="button" className="primary-btn" onClick={() => window.location.reload()}>
          <RotateCcw size={17} />
          {t('Try again')}
        </button>
      </div>
    );
  }

  if (!library) {
    return (
      <div className="boot-screen">
        <BrandLogo size={54} />
        <h1>Photelly</h1>
        <p className="boot-loading">
          <Loader2 size={17} className="spin" aria-hidden="true" />
          {t('Opening your local library…')}
        </p>
      </div>
    );
  }

  const viewRootMissing = Boolean(view.type === 'folder' && rootForView?.missing);
  const noSearchResults = filtered.length === 0 && hasSearchOrFilters;
  const rootCount = library.roots.length;

  const renderContent = () => {
    if (showOnboarding) {
      return <Onboarding onAddFolders={() => void handleAddFolders()} adding={adding} />;
    }

    if (filtered.length > 0) {
      return (
        <Gallery
          items={filtered}
          sort={prefs.sort}
          density={prefs.density}
          favorites={favorites}
          selectedIds={selectedIds}
          selectionActive={selectedCount > 0}
          wheelScaleEnabled={prefs.wheelScaleEnabled}
          resetKey={resetKey}
          onOpen={openViewer}
          onToggleFavorite={handleToggleFavorite}
          onSelectClick={handleSelectClick}
          onCardContextMenu={handleCardContextMenu}
          onWheelScale={handleWheelScale}
          onClearSelection={clearSelection}
        />
      );
    }

    if (noSearchResults) {
      const trimmedQuery = query.trim();
      return (
        <EmptyState
          icon="search"
          title={trimmedQuery ? t('No results for “{query}”', { query: trimmedQuery }) : t('Nothing matches these filters')}
          description={t(
            'Try a different file name, folder, or month. Search looks at names, folder paths, formats, and month names within the current view.',
          )}
          actions={
            <>
              {trimmedQuery && (
                <button type="button" className="primary-btn" onClick={() => setQuery('')}>
                  <SearchX size={17} />
                  {t('Clear search')}
                </button>
              )}
              {(filters.kind !== 'all' || filters.favoritesOnly) && (
                <button
                  type="button"
                  className={trimmedQuery ? 'ghost-btn light' : 'primary-btn'}
                  onClick={() => setFilters(DEFAULT_FILTERS)}
                >
                  <RotateCcw size={16} />
                  {t('Reset filters')}
                </button>
              )}
            </>
          }
        />
      );
    }

    if (view.type === 'favorites') {
      return (
        <EmptyState
          icon="favorites"
          title={t('No favorites yet')}
          description={t(
            'Hover any photo and select the heart to keep it here. While viewing a photo, press F to toggle its favorite status.',
          )}
          actions={
            <button type="button" className="primary-btn" onClick={() => setView({ type: 'all' })}>
              {t('Browse all photos')}
            </button>
          }
        />
      );
    }

    if (view.type === 'folder') {
      if (viewRootMissing) {
        return (
          <EmptyState
            icon="missing"
            title={t('“{name}” is unavailable', { name: title })}
            description={t(
              'This folder may have been moved, renamed, or disconnected. Your other folders are unaffected. Reconnect the drive, or remove this source from your library.',
            )}
            actions={
              <button type="button" className="primary-btn" onClick={() => setSettingsOpen(true)}>
                {t('Manage folders')}
              </button>
            }
          />
        );
      }
      return (
        <EmptyState
          icon="folder"
          title={t('No photos in “{name}” yet', { name: title })}
          description={t(
            "This folder and its subfolders don't contain supported photos or videos yet. Add media to it and rescan, or pick another folder from the sidebar.",
          )}
          actions={
            <>
              <button type="button" className="primary-btn" onClick={() => void handleAddFolders()}>
                <FolderPlus size={17} />
                {t('Add another folder')}
              </button>
              <button type="button" className="ghost-btn light" onClick={() => void handleRescan()} disabled={Boolean(scanning)}>
                <RotateCcw size={16} className={scanning ? 'spin' : ''} />
                {t('Rescan library')}
              </button>
            </>
          }
        />
      );
    }

    // Gallery view with folders present but no indexed media yet.
    return (
      <EmptyState
        icon={rootCount === 0 ? 'folder' : 'search'}
        title={rootCount === 0 ? t('Your library is empty') : t('Nothing to show yet')}
        description={
          rootCount === 0
            ? t('Add a folder from your PC to get started. Photelly indexes it in place.')
            : t(
                "The folders you added don't contain supported photos or videos yet. Add media to them and rescan, or add another folder.",
              )
        }
        actions={
          <>
            <button type="button" className="primary-btn" onClick={() => void handleAddFolders()}>
              <FolderPlus size={17} />
              {t('Add folders')}
            </button>
            {rootCount > 0 && (
              <button type="button" className="ghost-btn light" onClick={() => void handleRescan()} disabled={Boolean(scanning)}>
                <RotateCcw size={16} className={scanning ? 'spin' : ''} />
                {t('Rescan library')}
              </button>
            )}
          </>
        }
      />
    );
  };

  return (
    <div
      className="app"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <TitleBar
        query={query}
        onQueryChange={setQuery}
        searchRef={searchRef}
        onImport={() => void handleAddFolders()}
        importing={adding}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <div className="app-body">
        {!prefs.sidebarCollapsed && (
          <Sidebar
            roots={library.roots}
            itemCount={library.items.length}
            favoriteCount={favorites.size}
            view={view}
            expanded={expanded}
            onToggleExpanded={toggleExpanded}
            onSelectView={selectView}
            scanning={scanning}
            width={sidebarWidth}
            onResizeStart={handleResizeStart}
            onCollapseSidebar={collapseSidebar}
            onAddFolders={() => void handleAddFolders()}
            adding={adding}
          />
        )}

        <main
          className={`main-pane ${prefs.sidebarCollapsed ? 'sidebar-collapsed' : ''} ${showOnboarding ? 'onboarding-mode' : ''}`}
          style={{ '--sidebar-width': `${sidebarWidth}px` } as CSSProperties}
        >
          {prefs.sidebarCollapsed && (
            <button
              type="button"
              className="sidebar-reveal"
              onClick={expandSidebar}
              aria-label={t('Show sidebar')}
              title={t('Show sidebar')}
            >
              <PanelLeftOpen size={19} />
            </button>
          )}

          {!showOnboarding && (
            <GalleryHeader
              title={title}
              icon={pageIcon}
              iconColor={iconColor}
              subtitle={subtitle}
              sort={prefs.sort}
              filters={filters}
              density={prefs.density}
              imageCount={filtered.filter((item) => item.kind === 'image').length}
              hasSearchOrFilters={hasSearchOrFilters}
              wheelScaleEnabled={prefs.wheelScaleEnabled}
              selectedCount={selectedCount}
              selectedImageCount={selectedImageCount}
              onSortChange={setSort}
              onFiltersChange={setFilters}
              onDensityChange={setDensity}
              onStartSlideshow={startSlideshow}
              onRescan={() => void handleRescan()}
              onManageFolders={() => setSettingsOpen(true)}
              onOpenAbout={() => setAboutOpen(true)}
              onClearSearchAndFilters={clearSearchAndFilters}
              onCopySelectedFiles={handleCopySelectedFiles}
              onCopySelectedImages={handleCopySelectedImages}
              onClearSelection={clearSelection}
            />
          )}

          <div className="main-content">{renderContent()}</div>
        </main>
      </div>

      {dragActive && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-card">
            <span className="drop-icon">
              <FolderPlus size={34} />
            </span>
            <strong>{t('Drop folders to add them to Photelly')}</strong>
            <span>{t('They are indexed where they are — nothing is moved or copied.')}</span>
          </div>
        </div>
      )}

      {settingsOpen && (
        <SettingsModal
          open={settingsOpen}
          roots={library.roots}
          settings={library.settings}
          cacheBytes={library.cacheBytes}
          dataDir={library.dataDir}
          scanning={scanning}
          adding={adding}
          wheelScaleEnabled={prefs.wheelScaleEnabled}
          theme={prefs.theme}
          language={prefs.language}
          onClose={() => setSettingsOpen(false)}
          onAddFolders={handleAddFolders}
          onRemoveFolder={handleRemoveFolder}
          onRescan={handleRescan}
          onToggleVideos={handleToggleVideos}
          onToggleWheelScale={handleToggleWheelScale}
          onThemeChange={handleThemeChange}
          onLanguageChange={handleLanguageChange}
          onClearCache={handleClearCache}
          onOpenDataDir={handleOpenDataDir}
        />
      )}

      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />

      {viewer && viewerItems.length > 0 && (
        <PhotoViewer
          key={viewer.key}
          items={viewerItems}
          initialIndex={viewer.index}
          initialSlideshow={viewer.slideshow}
          favorites={favorites}
          rootNames={rootNames}
          api={window.photelly}
          menuOpen={Boolean(contextMenu) || Boolean(propertiesIds) || Boolean(deleteRequest)}
          onToggleFavorite={handleToggleFavorite}
          onRequestDelete={requestDeleteOne}
          onItemContextMenu={handleViewerContextMenu}
          onClose={closeViewer}
          onToast={pushToast}
        />
      )}

      <ContextMenu
        menu={contextMenu}
        itemsById={itemsById}
        onClose={closeContextMenu}
        onCopyImages={copyImagesFromMenu}
        onCopyFiles={copyFilesFromMenu}
        onCopyTo={(ids) => void handleCopyTo(ids)}
        onMoveTo={(ids) => void handleMoveTo(ids)}
        onProperties={handleProperties}
        onDelete={requestDelete}
        onOpenItem={openViewer}
        onOpenDefault={handleOpenDefault}
        onShowInFolder={handleShowInFolder}
      />

      <PropertiesModal
        ids={propertiesIds}
        itemsById={itemsById}
        rootNames={rootNames}
        favorites={favorites}
        onClose={closeProperties}
      />

      <ConfirmDelete
        items={deleteRequest ? deleteItemsList : null}
        busy={deleteBusy}
        onCancel={cancelDelete}
        onConfirm={() => void confirmDelete()}
      />

      <Toasts toasts={toasts} onDismiss={dismissToast} aboveFilmstrip={Boolean(viewer && viewerItems.length > 0)} />
    </div>
  );
}

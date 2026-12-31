# Photelly — Detailed Build Plan

## 1. Goal

Build a fast Windows desktop gallery inspired by the classic Microsoft Photos app, using folders on the local PC.

The app aggregates photos and videos from folders the user explicitly selects. Files stay where they are; the app only indexes them and writes thumbnails/caches to its own application-data directory.

### Success criteria

| Area | Requirement |
| --- | --- |
| Similar UI | Dark and light Fluent-style shells, custom title bar, centered gallery search, left navigation with folder tree, date-grouped justified grid, hover/favorite controls, photo viewer |
| Languages | 15 interface languages with live switching, localized dates/month search, plural rules and number formatting; preference persisted locally |
| High performance | Instant cached startup, incremental rescans, on-demand thumbnails, virtualized grid, responsive search/sort for thousands of items |
| Folder aggregation | Add one or many folders; recursively index supported media; deduplicate overlapping sources; remove sources without touching disk files |
| Subfolder exploration | Expandable tree in the sidebar; every folder with media can be selected as a view filter; nested folders remain easy to reach |
| Local library | Folder sources managed in Settings, Library tree in the sidebar, and offline operation |
| Reliability | Files never deleted or modified; graceful handling of permission errors, corrupt images, unsupported video codecs, empty folders, and missing folders |
| Verification | Type checks, unit tests for pure logic, real Electron end-to-end checks with seeded fixture folders, visual screenshot review, production build |

### Explicit non-goals (v1)

- Online sync, accounts, sharing, AI tagging, face recognition.
- Destructive editing (crop, filters, permanent delete) or writing metadata back into photo files. File delete/move/copy actions are explicit context-menu operations; delete moves to the Recycle Bin after confirmation.
- Full EXIF editor or RAW camera decoding beyond what Sharp/Chromium support.
- Mobile or macOS packaging.

## 2. Stack choice

**Electron + React 19 + TypeScript + Vite + Sharp + lucide-react**

- **Electron** provides native Windows folder picker, access to the filesystem, custom protocol handling, native window controls overlay, shell integration ("Show in Explorer", "Open with default app"), and native video thumbnails.
- **React + TypeScript** keeps the interactive UI declarative and type-safe.
- **Vite** provides a fast renderer dev/build pipeline.
- **Sharp** reads image headers cheaply (dimensions/orientation) and creates fast WebP thumbnails; it runs natively in Electron's main process.
- **lucide-react** supplies crisp outline icons close to Fluent icons.
- **Custom CSS** (tokens + component classes) gives pixel-level control over the dark and light Windows Photos-style look without a heavy UI library. A small external-store hook (`src/lib/i18n.ts`) and generated catalogues (`src/lib/translations.ts`) provide localization without adding an i18n runtime dependency.

No database server or native SQLite compilation is required; a compact JSON index is enough for tens of thousands of items and avoids ABI/build fragility.

## 3. Architecture

```text
┌──────────────────────────── Renderer (React) ────────────────────────────┐
│ TitleBar · Sidebar/Tree · GalleryHeader · Virtualized Justified Gallery  │
│ PhotoViewer · SettingsModal · Popovers · Toasts                          │
└───────────────────────────────▲──────────────────────────────────────────┘
             contextBridge API   │  type-safe IPC (preload.ts)
┌───────────────────────────────┴──────────────────────────────────────────┐
│ Electron Main Process                                                    │
│  library service: folders, incremental scan, tree builder, JSON store    │
│  media service: thumbnails (Sharp/nativeImage), preview conversion        │
│  protocols: pt-thumb://<id>, pt-media://<id>                              │
│  window + dialogs + shell integration                                     │
└──────────────────────────────────────────────────────────────────────────┘
                  │ reads only                         │ writes only
             user media folders               %APPDATA%/Photelly/{library.json, thumb-cache, previews}
```

### Process boundaries

- Renderer has **no Node integration**. `contextIsolation: true`, `sandbox: true` for preload where possible, and a minimal allow-listed `window.photelly` bridge.
- Media elements request `pt-thumb://<id>` and `pt-media://<id>`. IDs are resolved in main against the indexed library, so arbitrary filesystem paths cannot be fetched through the protocol.
- Protocols support byte ranges so videos can seek; non-browser image formats (TIFF/HEIC/HEIF) are converted on demand to a cached JPEG preview.
- External navigation and new windows are denied. Permission requests are denied.

## 4. Data model

```ts
type MediaKind = 'image' | 'video';

interface MediaItem {
  id: string;            // sha1(normalized absolute path), stable across rescans
  path: string;          // absolute path
  rootId: string;        // most specific selected source folder
  folderPath: string;    // containing directory
  name: string;
  ext: string;           // lowercase, with dot
  kind: MediaKind;
  size: number;
  mtimeMs: number;
  width: number;
  height: number;
  addedAt: number;
}

interface FolderNode {
  path: string;
  name: string;
  directCount: number;
  totalCount: number;
  children: FolderNode[];
}

interface SourceRoot {
  id: string;
  path: string;
  name: string;
  addedAt: number;
  itemCount: number;
  bytes: number;
  tree: FolderNode;
}

interface LibrarySettings {
  includeVideos: boolean;
}

interface LibraryState {
  items: MediaItem[];
  roots: SourceRoot[];
  favoriteIds: string[];
  settings: LibrarySettings;
  scanning: ScanProgress | null;
  cacheBytes: number;
}
```

Derived UI state (never persisted): current view, expanded tree nodes, search query, sort, filters, grid density, viewer index, popovers, settings modal.

### Storage

- `userData/library.json`: `{ version, folders, items, favoriteIds, settings }`. Atomic write via temp file + rename; debounced for favorite toggles.
- `userData/thumb-cache/<id>-<mtime>.webp|jpg`: cached thumbnails.
- `userData/previews/<id>-<mtime>.jpg`: cached viewable previews for non-Chromium image formats.
- Cached item reuse rule: same normalized path, same `mtimeMs`, same `size` → skip filesystem metadata/image reads.

## 5. Scanning and indexing pipeline

1. **Acquire roots**: add folders via native picker, drag-and-drop, or settings. A dropped file resolves to its parent folder. Duplicate paths and roots nested inside another root are allowed; items are deduplicated by normalized path.
2. **Walk** each root recursively with `readdir(..., { withFileTypes: true })`:
   - Skip symlinks/junctions (avoid cycles), inaccessible directories, and known noise folders (`.git`, `node_modules`, `$RECYCLE.BIN`, `System Volume Information`, `#recycle`, `@eaDir`).
   - Collect files matching supported image/video extensions. If `includeVideos` is off, skip video files.
3. **Process files** with bounded concurrency:
   - `stat` for size/mtime; reuse cached metadata when unchanged.
   - Images: `sharp(path).metadata()` for dimensions, swapping for EXIF orientation 5–8. Fallback aspect 4:3 if metadata fails.
   - Videos: 16:9 placeholder aspect; thumbnail resolved lazily.
   - Assign `rootId` to the most specific matching selected folder (longest path prefix).
4. **Build folder trees** only from media items, so empty directories do not clutter the sidebar. Each node tracks direct and recursive counts; children sorted naturally.
5. **Publish** `library-updated` and persist. Scanning progress events are throttled so the UI shows current folder, processed/total, and an indeterminate bar without re-render storms.
6. **Remove source**: drop items whose path is under a removed root that is not still covered by another selected root; rebuild trees; never call filesystem delete.
7. **Rescan**: triggered manually from settings or after adding folders. Missing folders report an error state on their root but other roots continue.

Supported extensions (v1): `jpg jpeg png webp gif bmp tif tiff heic heif avif` images; `mp4 m4v mov webm mkv avi wmv` videos.

## 6. Thumbnails and media delivery

### Thumbnail pipeline

- `pt-thumb://<id>?v=<mtime>&s=<edge>` triggers `ensureThumbnail(item)`; requests are deduplicated through an in-flight map and queued with concurrency 4. The optional `s` parameter selects a cached size variant from `320 / 480 / 720` px (default 720); gallery cards request the smallest bucket that covers their layout box at the current DPR, keeping decode/raster/GPU memory low at compact densities while preserving sharpness at large sizes and high-DPI displays.
- Images: Sharp auto-rotate, resize inside the bucket edge (no enlargement), encode WebP quality ~80, effort 3.
- Videos: `nativeImage.createThumbnailFromPath` (Windows thumbnail provider) → JPEG; if unavailable, a deterministic poster is rendered at the requested bucket size. The renderer also shows an elegant fallback tile on errors.
- Cache filename includes mtime, size bucket and source size, so edited files automatically get a fresh thumbnail and size variants never collide.
- `<img decoding="async">` plus gallery virtualization means only visible items request protocol/decode work. The mounted window uses a density-aware overscan (`clamp(rowHeight × 1.45, 220, 420)` px), updates React state only when the row range changes (native passive scroll listener + rAF), and isolates each card with `contain: layout paint style`.
- While scrolling, hover-only captions/shadows/selection chrome are removed from paint and card transitions are disabled; pointer interaction resumes 140 ms after scrolling stops to avoid hover flicker and style-recalc churn.
- Renderer shows a flat neutral placeholder rectangle while each thumbnail loads (`#2e3238` in dark mode, `#e2e5ea` in light mode) — no per-photo gradient and no shimmer animation — plus a clear fallback on error.

### Full-resolution media

- Browser-native image formats stream directly from disk with correct MIME and cache headers.
- TIFF/HEIC/HEIF are converted with Sharp to a preview JPEG (max 4096 px, quality 90), cached, and served.
- Videos stream with HTTP `Range` support for seeking. Codecs Chromium cannot decode show an error card with "Open in default app" and "Show in File Explorer".
- Originals are never modified.

## 7. UI specification

### Design tokens

- Dark (default) tokens on `:root`: title bar `#17191c`, sidebar `#1f2124`, main `#212327`, elevated surfaces `#282b30`/`#2e3238`, selected `#2c323a`; text `#f1f3f5` / `#a7aeb7` / `#7f8791`; accent `#5fa8ff`.
- Light tokens on `html[data-theme='light']`: title bar `#f7f8fa`, sidebar `#f3f4f6`, main `#fbfbfc`, cards `#e9ecf0`, flat thumbnail placeholder `#e2e5ea`; text `#1c2024` / `#59616b` / `#7c858f`; accent `#2f78e0` / `#2563eb`.
- The theme preference is stored in `localStorage` (`photelly.ui.v1`) under `theme: 'system' | 'dark' | 'light'` and defaults to `'system'`. `document.documentElement.dataset.theme` holds the resolved `dark`/`light` value that drives CSS. The renderer sends the preference to Electron via `window.photelly.setTheme()` (`app:set-theme` IPC); the main process sets `nativeTheme.themeSource`, persists it in `theme.json`, updates `BrowserWindow` background and `titleBarOverlay` colors, and broadcasts the resolved `system-theme-changed` value when Windows appearance changes. In System mode the UI follows that broadcast (with an early `app:get-system-theme` sync read to avoid a first-paint flash). The viewer has its own light-theme surface overrides.
- Radius: 4 px for inputs/cards, 8 px for tiles/modals, 999 px for pills.
- Type: "Segoe UI Variable Text/Display", Segoe UI, system-ui; 14 px base, 26–28 px view title.
- Gaps: 12 px gallery gap, 40 px gallery horizontal padding (responsive down to 24 px).
- Motion: 150–220 ms ease; respects `prefers-reduced-motion`.
- Internationalization: interface languages are English, Polski, Deutsch, Italiano, Español, Français, Português, Русский, Українська, Čeština, Slovenčina, 中文 (简体), 日本語, हिन्दी and 한국어 (`language` in `photelly.ui.v1`). `t()` translates UI keys, `tc()` selects plural forms via `Intl.PluralRules`, and `format.ts` uses `Intl.DateTimeFormat` / `Intl.NumberFormat` with the active locale. Polish copy is hand-maintained in `src/lib/i18n.ts`; the other catalogues are generated into `src/lib/translations.ts` by `scripts/translate-languages.mjs`.

### Title bar (48 px, draggable)

- Left: starry comet brand tile + "Photelly".
- Center: 540 px rounded search field, magnifier icon, localized "Search in Gallery", clear button, `Ctrl+F` shortcut.
- Right: Import button (folder-plus icon), Settings gear, then native Windows caption buttons via `titleBarOverlay` with reserved 140 px space.

### Sidebar (resizable 252–400 px, default ~clamp(268px, 21vw, 328px))

- Hamburger toggle (collapses sidebar, persisted) at top.
- Navigation rows (44 px, icon + label, selected row with left 3 px accent bar and elevated rounded background):
  - Gallery (with total item count alignment/pill)
  - Favorites (with count)
- Divider.
- **Library** section header (blue folder icon, source count, collapse chevron, quick add "+"). Contains each selected folder as a tree:
  - Row indentation 18 px per depth; folder icon color derived from root; chevron only when children exist; count aligned right.
  - Selecting any node filters the gallery to that folder and everything beneath it. Selected ancestors get subtle highlight while the active node gets the accent bar.
  - Expand/collapse state persisted; root expanded by default, deeper levels collapsed.
- The old This PC / Local library block (All Photos shortcut and Photos/Videos status) and the bottom library status card were removed; folder sources, video preference, cache info and "Manage folders" live in Settings (also reachable from the header More menu).
- During a scan, a pinned progress card appears at the bottom with percent/folder detail; otherwise the Library tree scrolls in the full sidebar.
- Scrollable middle region with thin overlay scrollbars.

### Main view

- **View header** (fixed above the scrolling gallery):
  - Icon tile + title (All Photos / Favorites / folder name), subtitle counts ("7,135 photos · 152 videos") and a subtle source breadcrumb for folder views.
  - Right action cluster: Slideshow, Sort (popover), Filter (popover, active dot), Grid density (popover slider), More (popover).
  - Search active state shows "Results for …" and a clear action.
- **Gallery**:
  - Virtualized scroll container with absolute-positioned visible rows and overscan.
  - Groups by month for date sorts with labels like "December 2026"; name/size sorts use a single ungrouped list.
  - True justified rows: accumulate aspect ratios until row width is filled, then set a common height; last row of a group is capped so a single portrait is not blown up huge.
  - Row height follows density setting: Compact 154 px, Comfortable 206 px, Large 330 px; the slider and `Ctrl + wheel` allow 140–400 px, enough to show only two rows on a typical window.
  - Card aspect is capped at 3:2 (1.5:1), so panoramas are cropped to a calmer, less-wide thumbnail instead of spanning very wide rows.
  - Cards: 3:2-capped, rounded corners, cover-fit thumbnail over a flat solid placeholder, selection checkbox top-left, favorite heart top-right (visible when favorited or hovered), video play glyph, hover caption with filename + localized date + dimensions, keyboard focus ring, click opens viewer (Ctrl/Shift click selects). Source badges are intentionally not shown on cards.
- **Popovers**:
  - Sort: Newest first, Oldest first, Name A–Z, Name Z–A, Largest first.
  - Filter: All / Photos / Videos segmented options; "Favorites only" toggle; Reset.
  - Density: continuous 140–400 px slider / Compact–Comfortable–Large preset buttons with live preview (max row height allows a 2-row view).
  - More: Rescan library, Manage folders, Clear filters (if active), About.
- **Empty states**:
  - First run: branded illustration, "Your photos, all in one place", short welcome text, primary "Add folders" button.
  - No search/filter results: contextual message + clear action.
  - Empty folder: explains no supported media was found there.
- **Drag & drop overlay** when dragging folders over the window.
- **Toasts** bottom-right for add/remove/rescan/cache results.

### Photo viewer

- Full-window overlay below the 48 px title-bar drag region (native caption buttons remain accessible).
- Top bar: Back, filename + "Photo 3 of 132 · date", actions: Favorite, Info, Zoom out / percentage / Zoom in, Slideshow play-pause, Open in default app.
- Stage: fitted image (`object-fit: contain`), double-click toggles fit/2×, Ctrl+wheel/＋/－ zoom, drag to pan when zoomed, smooth transitions, preloading of adjacent full images.
- Video stage: native `<video controls>` with range streaming; graceful unsupported-codec fallback.
- Bottom filmstrip: horizontally scrollable mini thumbs (±25 window around current index), active accent ring, auto-scrolls to active item.
- Info panel (toggle `I`): name, date modified, dimensions, file size, format, folder path, source; buttons "Show in File Explorer", "Open in default app".
- Keyboard: `←/→` navigate, `Esc` close, `F` favorite, `I` info, `Space` slideshow toggle (for images), `+/-/0` zoom, `Home/End`, `Delete` requests confirmed Recycle Bin deletion of the current item.
- Slideshow: 4 s per image, wraps, chrome remains available.

### Settings / manage folders modal

- Centered sheet with backdrop blur, `Esc` to close, focus trap basics.
- **Appearance & language** section: System (default — follows Windows) / Dark / Light theme segmented control and a 15-language selector; both apply immediately and persist.
- Folder sources list: root icon, name, shortened path, recursive item count (localized plural), indexed size, missing-folder warning, remove button (copy explicitly states disk files are untouched).
- "Add folder" primary action; "Rescan library" secondary.
- Preferences: include videos toggle, Ctrl + wheel scaling toggle, thumbnail cache usage + "Clear cache", app data location, version/about blurb (localized "Photo gallery for Windows").

## 8. State and interaction flow

```text
Mount ─► subscribe(scan-progress, library-updated, favorite-changed)
      ─► getState() ─► hydrate
      ─► if no folders → onboarding; else incremental rescan already running

Select folder ─► view={type:'folder', path} ─► filter items by path prefix
Search        ─► deferred lowercase token match (name, folder, date, ext) within current view
Sort/Filter   ─► memoized filtered list ─► memoized group/row layout
Resize        ─► ResizeObserver ─► recompute justified rows (O(n))
Scroll        ─► rAF-throttled scrollTop ─► render rows intersecting viewport ± overscan
Open viewer   ─► snapshot of visible item IDs + index; viewer subscribes to items map for updates
Favorite      ─► optimistic local toggle ─► IPC ─► main persists + broadcasts
Folder edits  ─► main scan/rebuild ─► library-updated ─► reconcile current view if removed
```

Favorites toggles only broadcast `{id, value}` to avoid resending a multi-megabyte library payload. Full library events fire only after scans or folder changes.

## 9. Layout algorithm

- Aspect ratio `a = clamp(width / height, 0.42, 1.5)` (3:2 max) to stop panoramic images from becoming overly wide cards.
- For each group: iterate items, accumulating `sumAspect` until `(availableWidth - gap·(n-1)) / sumAspect <= targetHeight`; then the row height is that value, and each width is `aᵢ · height`. Rounding remainder goes to the last item so rows end flush.
- Last row in each group: `height = min(targetHeight · 1.35, availableWidth / sumAspect)` and capped minimum 96 px; left-aligned when narrower than full width.
- Header rows are 46 px; group top/bottom spacing ~14/6 px.
- Output is a flat array of `{ type:'header' | 'row', top, height, ... }` plus `totalHeight`; binary search by viewport gives visible slices.

## 10. Security and privacy

- No analytics, telemetry, CDN fonts, or remote images.
- `nodeIntegration: false`, `contextIsolation: true`, strict preload bridge.
- Custom protocols only serve indexed IDs; range parser validates bounds.
- `will-navigate` and `setWindowOpenHandler` deny unexpected navigation; permission handler denies requests.
- CSP in production HTML (`default-src 'self'; img-src 'self' pt-thumb: pt-media: data: blob:; media-src 'self' pt-media: blob:; style-src 'self' 'unsafe-inline'`) — dev server permits Vite HMR websocket.
- Removing a folder only edits `library.json` without touching disk. File mutations are allow-listed IPC operations (`files:delete`, `files:move`, `files:copy-to`): delete uses the OS Recycle Bin/Trash only after in-app confirmation; move/copy use a native folder picker with collision-safe names.

## 11. Project layout

```text
photelly/
├─ PLAN.md
├─ README.md
├─ package.json
├─ vite.config.mts
├─ tsconfig.json / tsconfig.electron.json
├─ index.html
├─ shared/types.ts
├─ electron/
│  ├─ main.ts        window, protocols, IPC, lifecycle
│  ├─ preload.ts     contextBridge API
│  ├─ library.ts     scan, cache, trees, persistence
│  ├─ thumbs.ts      thumbnail/preview generation + serving
│  └─ util.ts        path normalization, concurrency, MIME
├─ src/
│  ├─ main.tsx, App.tsx, styles.css
│  ├─ lib/           format, filtering, layout, hooks
│  └─ components/    TitleBar, Sidebar, GalleryHeader, Gallery, PhotoViewer,
│                    SettingsModal, Popovers, Toasts, Icons
├─ scripts/          icon + fixture/screenshot helpers
├─ tests/            unit tests (vitest)
└─ build/            icon assets
```

## 12. Performance targets and tactics

| Target | Tactic |
| --- | --- |
| Cached startup shows library immediately | Load `library.json` before window; background rescan |
| Rescan skips unchanged files | mtime+size cache reuse |
| 10,000-item search/sort stays interactive | Precomputed lowercase haystack, deferred query, memoized filtering, O(n) layout |
| Large library scroll stays smooth | Virtualized rows, only ~10–20 rows in DOM |
| Thumbnail grid loads progressively | Lazy loading + on-demand queue (4 concurrent) + webp cache |
| Favorites feel instant | Optimistic UI + tiny IPC broadcast |
| Resize/rebuild bounded | ResizeObserver debounced via rAF |

Memory guardrails: compact item objects, no base64 media in state, no full-size data URLs, no per-item DOM outside visible rows/viewer filmstrip window.

## 13. Edge cases

- Folder with zero media → stays in tree, empty-state when selected.
- Deleted/moved folder → marked missing in settings; scan continues for other roots; selecting shows empty state.
- Overlapping/nested roots → files shown once; assignment to most specific root.
- Same filename in different folders → unique IDs by full path.
- File changed on disk → mtime changes, metadata and thumb URL refresh.
- Corrupt image → metadata fallback, thumbnail error tile, viewer fallback.
- Unsupported video codec → viewer fallback with open externally.
- Long folder names/deep nesting → ellipsis with title tooltip, indentation cap with connector line, tree scroll.
- Search with no matches, videos-only filter when none exist, favorites view after unfavoriting → clear contextual states.
- Removing active folder → return to All Photos.
- Permission-denied subfolder → skipped silently, scan continues.

## 14. Testing and verification plan

### Automated logic tests (Vitest)
- Justified layout: full row flush width, aspect widths proportional, last-row cap, density changes, grouping, zero/one item cases.
- Filter/search/sort: token matching, view scoping (favorites/folder prefix), type filters, sort orders, date group keys.
- Formatting: bytes, counts, dates, duration.
- Tree/count helper invariants (pure functions where testable).

### Integration / E2E (Playwright driving real Electron)
1. Launch app with isolated `userData` and seeded fixture tree (`Pictures`, `Vacation/Canada`, `Vacation/Italy`, etc.) with varied aspect ratios/dates.
2. Confirm initial state renders expected counts, group headers, justified rows, and thumbnails load (`naturalWidth > 0`).
3. Select each root and nested subfolder; confirm heading, counts, filtered cards.
4. Expand/collapse tree; reload and confirm persistence.
5. Favorites: toggle from grid, verify sidebar count and Favorites view; reload confirms persistence.
6. Search, sort, filter by type, density slider; verify results.
7. Open viewer; verify full-res load, navigate next/prev, zoom, info panel, favorite, slideshow toggle, Esc close.
8. Settings: remove folder (confirm files still exist on disk), add folder, rescan, clear cache.
9. Capture screenshots at 1440×900 and 1920×1080 for visual review against the reference; iterate spacing/contrast.

### Build verification
- `npm run typecheck`
- `npm test`
- `npm run build`
- `npm run package` (Windows portable/NSIS) — if signing/tool downloads fail in this environment, document exact failure and still deliver verified `npm start` development build plus `dist/` production renderer.

## 15. Milestones

1. **Scaffold** — package.json, TS/Vite/Electron configs, shared types, window shell.
2. **Backend core** — library store, scanner, tree builder, protocols, thumbnails, IPC bridge.
3. **Shell UI** — title bar, sidebar, responsive layout, tokens, empty onboarding.
4. **Gallery** — filtering/sorting, justified virtualized layout, cards, popovers, search.
5. **Viewer** — image stage, navigation, zoom/pan, filmstrip, info, slideshow, video fallback.
6. **Library management** — settings modal, add/remove/rescan, drag-drop, toasts, local card.
7. **Tests + fixtures** — unit tests, Electron E2E, screenshots; fix visual/behavior issues.
8. **Packaging + docs** — icons, installer/portable build, README, final verification report.

## 16. Deliverables

- Working source project with `npm install`, `npm run dev`, `npm start`, and build/package scripts.
- Windows package in `release/` (if toolchain allows) or verified local production build.
- `PLAN.md`, `README.md`, tests, and verification screenshots.

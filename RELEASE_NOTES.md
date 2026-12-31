<p align="center">
  <img src="https://raw.githubusercontent.com/mildw4ve/photelly/main/docs/screenshots/app-icon.png" width="96" alt="Photelly app icon">
</p>

<p align="center">
  <strong>A fast, elegant photo gallery for Windows — inspired by the old Microsoft Photos app.</strong>
</p>

Photelly gathers photos and videos from folders you choose into one clean gallery — now with **System, dark and light themes** (System is the default and follows your Windows appearance) and **15 interface languages**. It is built for large collections: instant cached thumbnails, a folder tree in the sidebar, favorites, multi-select copy, a full-screen viewer, slideshows, and video playback.

![Photelly gallery](https://raw.githubusercontent.com/mildw4ve/photelly/main/docs/screenshots/gallery-1440.png)

| Light theme | Appearance & language settings (Polish) |
| --- | --- |
| ![Photelly light theme](https://raw.githubusercontent.com/mildw4ve/photelly/main/docs/screenshots/gallery-light.png) | ![Photelly settings in Polish](https://raw.githubusercontent.com/mildw4ve/photelly/main/docs/screenshots/settings-light-pl.png) |

## What's new in 1.2.0

- **Right-click file actions:** the selection menu is now organized into open/navigation, copy/move, and properties/delete groups with **Copy to…**, **Move to…**, **Properties** and **Delete**.
- **Delete hotkey with confirmation:** press `Del` in the grid or viewer to open a confirmation dialog; confirmed deletes move files to the Recycle Bin (recoverable), then refresh the library.
- **Copy to / Move to:** native folder picker, safe automatic renaming on name collisions, cross-drive move fallback, and automatic library refresh.
- **Properties dialog:** shows name, type, dimensions, size, modified/added dates, location, source and favorite state; multi-selection shows count, total size and file list.
- **Slideshow fix:** cached/preloaded images no longer leave the slideshow stuck on the loading spinner.
- **Library header:** clicking Library shows all photos; only the arrow collapses/expands the tree.
- Includes all 1.1.0 features: System/Light/Dark themes, 15 languages, smoother compact scrolling, 3:2 cards, 400 px grid scale, simplified sidebar, flat placeholders, MIT license and social preview.

## Downloads

| Asset | Size | Notes |
| --- | --- | --- |
| [`Photelly-Portable-1.2.0-x64.7z`](https://github.com/mildw4ve/photelly/releases/download/v1.2.0/Photelly-Portable-1.2.0-x64.7z) | ~95 MB | Extract once with 7-Zip or Windows 11, then run `Photelly.exe` |
| [`Photelly-Setup-1.2.0.exe`](https://github.com/mildw4ve/photelly/releases/download/v1.2.0/Photelly-Setup-1.2.0.exe) | ~115 MB | Installer with Start Menu shortcut |
| [`SHA256SUMS.txt`](https://github.com/mildw4ve/photelly/releases/download/v1.2.0/SHA256SUMS.txt) | — | SHA-256 checksums for both binaries |

The download size is mostly the bundled Electron/Chromium runtime (~240 MB executable before compression). All 15 interface languages are bundled in the app itself, so no extra language packs are needed.

## Highlights

- Folder library: add any number of folders; files are indexed in place and overlapping sources are deduplicated.
- Subfolder browsing: expandable tree in the sidebar with counts and breadcrumb context.
- Fast, fluid gallery: date-grouped justified grid, rounded cards, smooth high-speed scrolling, virtualized rows, and flat neutral loading placeholders (no gradient or shimmer).
- **Smoother compact scrolling**: adaptive 320/480/720px thumbnail variants, a tighter density-aware virtualized window, CSS containment, and suppressed hover transitions/chrome during scrolling keep small-scale grids fluid with many images on screen.
- **Simplified sidebar**: the Folders section is now **Library**; the old This PC / Local library block and bottom status card are gone (manage folders, videos preference and cache in Settings).
- **Calmer card shapes & larger scale**: thumbnails are capped at 3:2 (no more very wide panorama cards), and the density range now goes up to 400 px (Large preset 330 px) so a two-row view is possible.
- **System, Light & dark themes**: System is the default and follows your Windows appearance setting (including live changes); Dark and Light can be pinned in Settings → Appearance & language. The native title bar and window controls follow the theme and the choice is remembered.
- **15 interface languages**: English, Polski, Deutsch, Italiano, Español, Français, Português, Русский, Українська, Čeština, Slovenčina, 中文 (简体), 日本語, हिन्दी and 한국어. Changes apply instantly, including localized dates, month search, number formatting and plural rules.
- `Ctrl + wheel` grid scaling with a live scale HUD and a Settings toggle.
- Favorites, search, five sort orders, photo/video filters, and semantic month search.
- Full-screen viewer: zoom/pan, filmstrip, info panel, slideshow, keyboard shortcuts, and right-click copy.
- Multi-select and clipboard: `Ctrl + click`, `Shift + click`, checkboxes, `Ctrl + A`; right-click to copy images or real files.
- Video playback for MP4, WebM, MOV, and more, with a fallback to the default player for unsupported codecs.
- Night-sky comet icon rebuilt as an optimized vector asset.

## Requirements

- Windows 10/11 (x64)
- The installer is unsigned, so Windows SmartScreen may show an “unrecognized app” warning on first launch.

## Verification

- 49 unit tests passed (including i18n catalogues, plural rules, localized date formatting, 3:2 aspect cap and the 400 px density ceiling).
- 84 end-to-end Electron checks passed with zero renderer console/page errors, covering all 15 languages, System theme following the OS, light/dark theme switching, reload persistence, Library selection/chevron behavior, cached slideshow loading, 3:2 cards, two-row max scale, context-menu ordering, Properties, Copy to, Move to and confirmed Recycle Bin deletion.
- Packaged build smoke test passed.
- 20,000-item layout/search benchmark completed well inside interactive budgets.

## Notes

- Removing a folder in Settings only removes it from Photelly; files on disk are never deleted or changed.
- Copying multiple images places all selected image files on the clipboard plus the first image as a bitmap preview (Windows holds one bitmap per copy).
- Application data (index, favorites, thumbnail cache) is stored in `%APPDATA%\Photelly`.
- License: MIT — see [LICENSE](https://github.com/mildw4ve/photelly/blob/main/LICENSE); a copy is bundled as `LICENSE.txt` with the app.
- Photelly is an independent project inspired by the old Microsoft Photos app. Not affiliated with or endorsed by Microsoft.

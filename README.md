<p align="center">
  <img src="docs/screenshots/app-icon.png" width="104" alt="Photelly app icon">
</p>

<h1 align="center">Photelly</h1>

<p align="center">
  <strong>A fast, elegant photo gallery for Windows — inspired by the old Microsoft Photos app.</strong>
</p>

<p align="center">
  Windows 10/11 &nbsp;·&nbsp; Dark &amp; Light themes &nbsp;·&nbsp; 15 languages &nbsp;·&nbsp; Photos &nbsp;·&nbsp; Videos &nbsp;·&nbsp; Favorites
</p>

![Photelly gallery](docs/screenshots/gallery-1440.png)

## What is Photelly?

Photelly brings back the simple joy of the classic Microsoft Photos app. Pick folders from anywhere on your PC and Photelly gathers them into one clean gallery — in dark or light mode, and in 15 interface languages — while every photo stays exactly where it is.

It is made for real photo collections: instant thumbnails, an easy folder tree in the sidebar, favorites, multi-select copy, full-screen viewing, slideshows, and video playback. Files are indexed in place and never modified.

## Features

- **Folder library** — add any number of folders; Photelly indexes them in place and never duplicates overlapping files.
- **Library tree in the sidebar** — Gallery, Favorites and an expandable Library folder tree with counts; folder management lives in Settings.
- **Fast, fluid gallery** — date-grouped justified grid, virtualized rows, rounded cards capped at a calm 3:2 aspect, smooth high-speed scrolling, adaptive thumbnail sizes, and flat neutral placeholders while thumbnails load. Compact grids stay fluid even with many cards on screen.
- **Light & dark themes** — choose System (the default, which follows your Windows appearance setting), Dark or Light in Settings; the native title bar and window controls follow the selected theme, and the choice is remembered.
- **15 interface languages** — English, Polski, Deutsch, Italiano, Español, Français, Português, Русский, Українська, Čeština, Slovenčina, 中文 (简体), 日本語, हिन्दी and 한국어. Switching applies immediately, including dates, month search, plural forms and number formatting.
- **Ctrl + wheel scaling** — resize the gallery on the fly from 140 to 400 px rows (Large preset 330 px) with a live scale badge; go up to 400 px for a two-row view. Can be turned off in Settings.
- **Favorites** — heart photos from the grid or viewer and keep them in their own view.
- **Full-screen viewer** — zoom and pan, filmstrip, info panel, slideshow, and keyboard shortcuts.
- **Multi-select & clipboard** — `Ctrl + click` or `Shift + click` to select; right-click to copy images or real files for File Explorer.
- **File management** — right-click a selection for **Copy to…**, **Move to…**, **Properties** and **Delete**. Pressing `Del` (in the grid or viewer) asks for confirmation before moving files to the Recycle Bin; moves/copies handle name collisions safely.
- **Search, sort, filter** — search names, folders, and months; sort five ways; filter photos, videos, or favorites.
- **Video playback** — play MP4, WebM, MOV, and more, with a fallback to your default player for unsupported codecs.

## Screenshots

| Viewer with info panel | Multi-select & right-click copy |
| --- | --- |
| ![Viewer](docs/screenshots/viewer-info.png) | ![Multi-select](docs/screenshots/multi-select.png) |

| Folder tree & subfolders | First-run experience |
| --- | --- |
| ![Folder tree](docs/screenshots/subfolders.png) | ![Onboarding](docs/screenshots/onboarding.png) |

| Light theme | Appearance & language settings (Polish) |
| --- | --- |
| ![Light theme gallery](docs/screenshots/gallery-light.png) | ![Light settings in Polish](docs/screenshots/settings-light-pl.png) |

The Settings dialog in dark mode, with the same theme and language controls:

![Settings](docs/screenshots/settings.png)

## Download

Grab the latest release from [GitHub Releases](https://github.com/mildw4ve/photelly/releases/latest):

- **Portable:** [Photelly-Portable-1.2.0-x64.7z](https://github.com/mildw4ve/photelly/releases/download/v1.2.0/Photelly-Portable-1.2.0-x64.7z) — extract once with 7-Zip or Windows 11, then run `Photelly.exe`.
- **Installer:** [Photelly-Setup-1.2.0.exe](https://github.com/mildw4ve/photelly/releases/download/v1.2.0/Photelly-Setup-1.2.0.exe) — installs Photelly with a Start Menu shortcut.
- **Checksums:** [SHA256SUMS.txt](https://github.com/mildw4ve/photelly/releases/download/v1.2.0/SHA256SUMS.txt)

> **Portable tip:** extract the archive first — don't run the app from inside it. It starts in under a second once extracted. The download is around 95–115 MB because it bundles the Electron/Chromium runtime, so no extra WebView install is needed.

## Run from source

Requires Windows 10/11 and Node.js 20+.

```powershell
npm install
npm run dev        # start the app with hot reload
```

Production build and packaging:

```powershell
npm run build      # type-check, compile, and bundle
npm start          # run the production build
npm run package    # create installer + portable .7z in release/
npm test           # 49 unit tests
npm run test:e2e   # 84 end-to-end checks in the real Electron app
```

## Good to know

- **Supported photos:** JPG, PNG, WebP, GIF, BMP, TIFF, HEIC/HEIF, AVIF.
- **Supported videos:** MP4, M4V, MOV, WebM, MKV, AVI, WMV. Unsupported codecs fall back to “Open in default app”.
- **Safe by default:** removing a folder from Settings only removes it from Photelly — files on disk are never deleted or changed.
- **Copying multiple images:** all selected image files go to the clipboard, plus the first image as a bitmap preview (Windows holds one bitmap per copy).
- **Your data:** library index, favorites, and thumbnail cache live in `%APPDATA%\Photelly`; use **Settings → App data** to open the folder.
- **Themes & language:** choose **Settings → Appearance & language** to switch between System (default — follows Windows), Dark and Light, or pick any of the 15 languages; both preferences are saved locally.

## Under the hood

Built with **Electron**, **React**, **TypeScript**, **Vite**, and **Sharp**. Architecture and design notes are in [PLAN.md](PLAN.md); the latest E2E report is in [docs/verification/e2e-results.json](docs/verification/e2e-results.json).

The interface uses a small typed translation store (`src/lib/i18n.ts`) with hand-maintained Polish copy and generated catalogues in `src/lib/translations.ts`; `node scripts/translate-languages.mjs` refreshes the generated languages. Theme tokens live in `src/styles.css` (`:root` for dark, `html[data-theme='light']` for light); the default `system` preference follows Electron's `nativeTheme` and is mirrored to the title bar through `app:set-theme`.

The GitHub social preview artwork is stored at [docs/social-preview.jpg](docs/social-preview.jpg) (1280×640 JPEG). Example screenshots can use 28 CC0 landscape photos from Wikimedia Commons: run `node scripts/fetch-example-photos.mjs` to download them into the gitignored `tests/.tmp/example-photos` folder (the photos themselves are not committed; `scripts/make-fixtures.mjs` falls back to generated artwork when they are absent).

## License

Photelly is released under the [MIT License](LICENSE). The packaged app also includes a copy as `LICENSE.txt` in its resources folder.

---

<p align="center"><sub>Photelly is an independent project inspired by the old Microsoft Photos app. Not affiliated with or endorsed by Microsoft.</sub></p>

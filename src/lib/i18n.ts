import { useCallback, useSyncExternalStore } from 'react';
import { GENERATED_PLURALS, GENERATED_TRANSLATIONS } from './translations';

export type Language =
  | 'en'
  | 'pl'
  | 'de'
  | 'it'
  | 'es'
  | 'fr'
  | 'pt'
  | 'ru'
  | 'uk'
  | 'cs'
  | 'sk'
  | 'zh'
  | 'ja'
  | 'hi'
  | 'ko';
export type Theme = 'dark' | 'light';
export type ThemePreference = Theme | 'system';

const LOCALES: Record<Language, string> = {
  en: 'en-US',
  pl: 'pl-PL',
  de: 'de-DE',
  it: 'it-IT',
  es: 'es-ES',
  fr: 'fr-FR',
  pt: 'pt-BR',
  ru: 'ru-RU',
  uk: 'uk-UA',
  cs: 'cs-CZ',
  sk: 'sk-SK',
  zh: 'zh-CN',
  ja: 'ja-JP',
  hi: 'hi-IN',
  ko: 'ko-KR',
};

export const LANGUAGES: Array<{ code: Language; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'pl', label: 'Polski' },
  { code: 'de', label: 'Deutsch' },
  { code: 'it', label: 'Italiano' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
  { code: 'pt', label: 'Português' },
  { code: 'ru', label: 'Русский' },
  { code: 'uk', label: 'Українська' },
  { code: 'cs', label: 'Čeština' },
  { code: 'sk', label: 'Slovenčina' },
  { code: 'zh', label: '中文 (简体)' },
  { code: 'ja', label: '日本語' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'ko', label: '한국어' },
];

type PluralForms = { one?: string; few?: string; many?: string; other: string };
type PluralKey =
  | 'photo'
  | 'video'
  | 'folder'
  | 'item'
  | 'file'
  | 'image'
  | 'result'
  | 'path'
  | 'copyFiles'
  | 'copyImages';

const PLURALS: Partial<Record<Language, Record<PluralKey, PluralForms>>> = {
  en: {
    photo: { one: '{count} photo', other: '{count} photos' },
    video: { one: '{count} video', other: '{count} videos' },
    folder: { one: '{count} folder', other: '{count} folders' },
    item: { one: '{count} item', other: '{count} items' },
    file: { one: '{count} file', other: '{count} files' },
    image: { one: '{count} image', other: '{count} images' },
    result: { one: '{count} result', other: '{count} results' },
    path: { one: '{count} path', other: '{count} paths' },
    copyFiles: { one: 'Copy file', other: 'Copy {count} files' },
    copyImages: { one: 'Copy image', other: 'Copy {count} images' },
  },
  pl: {
    photo: { one: '{count} zdjęcie', few: '{count} zdjęcia', many: '{count} zdjęć', other: '{count} zdjęcia' },
    video: { one: '{count} film', few: '{count} filmy', many: '{count} filmów', other: '{count} filmy' },
    folder: { one: '{count} folder', few: '{count} foldery', many: '{count} folderów', other: '{count} foldery' },
    item: { one: '{count} element', few: '{count} elementy', many: '{count} elementów', other: '{count} elementy' },
    file: { one: '{count} plik', few: '{count} pliki', many: '{count} plików', other: '{count} pliki' },
    image: { one: '{count} obraz', few: '{count} obrazy', many: '{count} obrazów', other: '{count} obrazy' },
    result: { one: '{count} wynik', few: '{count} wyniki', many: '{count} wyników', other: '{count} wyniki' },
    path: { one: '{count} ścieżka', few: '{count} ścieżki', many: '{count} ścieżek', other: '{count} ścieżki' },
    copyFiles: { one: 'Kopiuj plik', few: 'Kopiuj {count} pliki', many: 'Kopiuj {count} plików', other: 'Kopiuj {count} pliki' },
    copyImages: { one: 'Kopiuj obraz', few: 'Kopiuj {count} obrazy', many: 'Kopiuj {count} obrazów', other: 'Kopiuj {count} obrazy' },
  },
};

/** Polish UI catalogue. Keys are the English source strings used by `t()` / `tc()`. */
const PL: Record<string, string> = {
  // Title bar
  'Search in Gallery': 'Szukaj w galerii',
  'Clear search': 'Wyczyść wyszukiwanie',
  'Import': 'Importuj',
  'Settings and folders': 'Ustawienia i foldery',
  'Settings': 'Ustawienia',

  // Sidebar
  'Resize sidebar': 'Zmień szerokość panelu bocznego',
  'Library navigation': 'Nawigacja biblioteki',
  'Collapse sidebar': 'Zwiń panel boczny',
  'Show sidebar': 'Pokaż panel boczny',
  'Views': 'Widoki',
  'Gallery': 'Galeria',
  'Favorites': 'Ulubione',
  'Folders': 'Foldery',
  'Library': 'Biblioteka',
  'This PC': 'Ten komputer',
  'Local library': 'Lokalna biblioteka',
  'Photos & videos': 'Zdjęcia i filmy',
  'Photos only': 'Tylko zdjęcia',
  'Change': 'Zmień',
  'No folders yet.': 'Brak folderów.',
  'Add your first folder': 'Dodaj pierwszy folder',
  'Add folders': 'Dodaj foldery',
  'Adding folders…': 'Dodawanie folderów…',
  'Add folder': 'Dodaj folder',
  'Add another folder': 'Dodaj kolejny folder',
  'Collapse {name}': 'Zwiń {name}',
  'Expand {name}': 'Rozwiń {name}',
  'Collapse': 'Zwiń',
  'Expand': 'Rozwiń',
  'Show all photos in your local library': 'Pokaż wszystkie zdjęcia w lokalnej bibliotece',
  'Show all photos in your library': 'Pokaż wszystkie zdjęcia w bibliotece',
  'Library preferences': 'Preferencje biblioteki',
  'Finding media': 'Wyszukiwanie multimediów',
  'Looking through your folders…': 'Przeglądanie folderów…',
  '{folder} · folder {current} of {total}': '{folder} · folder {current} z {total}',
  'Indexing library': 'Indeksowanie biblioteki',
  '{done} of {total} items': '{done} z {total} elementów',
  'No media found yet': 'Nie znaleziono jeszcze multimediów',
  'Finishing up': 'Kończenie',
  'Saving your library…': 'Zapisywanie biblioteki…',
  'You can keep browsing while this runs.': 'Możesz przeglądać dalej, gdy trwa skanowanie.',
  '{size} thumbnail cache': 'Pamięć podręczna miniatur: {size}',
  'On this PC': 'Na tym komputerze',
  'Manage folders': 'Zarządzaj folderami',
  'Folder sources': 'Źródła folderów',
  'Folder tree': 'Drzewo folderów',

  // Views & header
  'All Photos': 'Wszystkie zdjęcia',
  'in {path}': 'w {path}',
  'Sort by': 'Sortuj według',
  'Newest first': 'Najnowsze',
  'Oldest first': 'Najstarsze',
  'Name (A–Z)': 'Nazwa (A–Z)',
  'Name (Z–A)': 'Nazwa (Z–A)',
  'Largest first': 'Największe',
  'Sort photos': 'Sortuj zdjęcia',
  'Sort: {label}': 'Sortowanie: {label}',
  'Play slideshow': 'Odtwórz pokaz slajdów',
  'No photos to play': 'Brak zdjęć do odtworzenia',
  'Filter photos': 'Filtruj zdjęcia',
  'Media type': 'Typ multimediów',
  'All': 'Wszystkie',
  'Photos': 'Zdjęcia',
  'Videos': 'Filmy',
  'Favorites only': 'Tylko ulubione',
  'Show only photos you have hearted': 'Pokaż tylko zdjęcia oznaczone sercem',
  'Reset filters': 'Resetuj filtry',
  'Grid size': 'Rozmiar siatki',
  'Change grid size': 'Zmień rozmiar siatki',
  'Smaller': 'Mniejsze',
  'Larger': 'Większe',
  '{value} px rows': 'Wiersze: {value} px',
  'Compact': 'Kompaktowa',
  'Comfortable': 'Wygodna',
  'Large': 'Duża',
  'Hold Ctrl and scroll in the gallery to resize.': 'Przytrzymaj Ctrl i przewiń galerię, aby zmienić rozmiar.',
  'Rescan library': 'Skanuj bibliotekę ponownie',
  'Clear search & filters': 'Wyczyść wyszukiwanie i filtry',
  'About Photelly': 'O Photelly',
  'More options': 'Więcej opcji',
  'Clear selection': 'Wyczyść zaznaczenie',
  'Clear selection (Esc)': 'Wyczyść zaznaczenie (Esc)',
  'Copy selected files to the clipboard (Ctrl+C)': 'Kopiuj zaznaczone pliki do schowka (Ctrl+C)',
  'No images selected': 'Nie zaznaczono obrazów',
  'Copy selected images to the clipboard': 'Kopiuj zaznaczone obrazy do schowka',
  'Copy images': 'Kopiuj obrazy',
  '{count} selected': 'Zaznaczono: {count}',
  '{count} items selected': 'Zaznaczono: {count}',

  // Cards
  'Open {name}': 'Otwórz {name}',
  'Open {name}, video': 'Otwórz {name}, film',
  'Select {name}': 'Zaznacz {name}',
  'Deselect {name}': 'Odznacz {name}',
  'Select (Ctrl+click)': 'Zaznacz (Ctrl+kliknięcie)',
  'Deselect (Ctrl+click)': 'Odznacz (Ctrl+kliknięcie)',
  'Select (Ctrl+click or Shift+click for a range)': 'Zaznacz (Ctrl+kliknięcie lub Shift+kliknięcie dla zakresu)',
  'Add {name} to favorites': 'Dodaj {name} do ulubionych',
  'Remove {name} from favorites': 'Usuń {name} z ulubionych',
  'Add to favorites': 'Dodaj do ulubionych',
  'Remove from favorites': 'Usuń z ulubionych',

  // Context menu
  'Item actions': 'Działania na elemencie',
  'Open': 'Otwórz',
  'Show in File Explorer': 'Pokaż w Eksploratorze plików',
  'Open in default app': 'Otwórz w domyślnej aplikacji',
  'Copy to…': 'Kopiuj do…',
  'Move to…': 'Przenieś do…',
  'Properties': 'Właściwości',
  'Delete': 'Usuń',
  'Move to folder': 'Przenieś do folderu',
  'Move here': 'Przenieś tutaj',
  'Copy to folder': 'Kopiuj do folderu',
  'Copy here': 'Kopiuj tutaj',
  'Cancel': 'Anuluj',
  'Delete {files}?': 'Usunąć {files}?',
  'This file will be moved to the Recycle Bin. You can restore it from there.':
    'Ten plik zostanie przeniesiony do Kosza. Możesz go stamtąd przywrócić.',
  'These files will be moved to the Recycle Bin. You can restore them from there.':
    'Te pliki zostaną przeniesione do Kosza. Możesz je stamtąd przywrócić.',
  'Deleting…': 'Usuwanie…',

  // Properties
  'Close properties': 'Zamknij właściwości',
  'Name': 'Nazwa',
  'Type': 'Typ',
  'Size': 'Rozmiar',
  'Total size': 'Łączny rozmiar',
  'Date added': 'Data dodania',
  'Location': 'Lokalizacja',
  'Selected items': 'Zaznaczone elementy',

  // Viewer
  'Close viewer': 'Zamknij przeglądarkę',
  'Back (Esc)': 'Wstecz (Esc)',
  '{current} of {total} · {date}': '{current} z {total} · {date}',
  'Remove from favorites (F)': 'Usuń z ulubionych (F)',
  'Add to favorites (F)': 'Dodaj do ulubionych (F)',
  'Photo information': 'Informacje o zdjęciu',
  'Info (I)': 'Informacje (I)',
  'Zoom out': 'Pomniejsz',
  'Zoom in': 'Powiększ',
  'Reset zoom (0)': 'Resetuj powiększenie (0)',
  'Zoom': 'Powiększenie',
  'Slideshow': 'Pokaz slajdów',
  'Pause': 'Wstrzymaj',
  'Slideshow (Space)': 'Pokaz slajdów (Spacja)',
  'Previous item': 'Poprzedni element',
  'Previous (←)': 'Poprzedni (←)',
  'Next item': 'Następny element',
  'Next (→)': 'Następny (→)',
  'Info': 'Informacje',
  'Close info panel': 'Zamknij panel informacji',
  'Photo': 'Zdjęcie',
  'Video': 'Film',
  'Date modified': 'Data modyfikacji',
  'Dimensions': 'Wymiary',
  'File size': 'Rozmiar pliku',
  'Format': 'Format',
  'Folder': 'Folder',
  'Source': 'Źródło',
  'Favorite': 'Ulubione',
  'Yes': 'Tak',
  'No': 'Nie',
  '{size} ({count} bytes)': '{size} ({count} bajtów)',
  'JPEG image': 'Obraz JPEG',
  'PNG image': 'Obraz PNG',
  'WebP image': 'Obraz WebP',
  'GIF image': 'Obraz GIF',
  'Bitmap image': 'Obraz BMP',
  'TIFF image': 'Obraz TIFF',
  'HEIC image': 'Obraz HEIC',
  'HEIF image': 'Obraz HEIF',
  'AVIF image': 'Obraz AVIF',
  'MP4 video': 'Film MP4',
  'M4V video': 'Film M4V',
  'QuickTime video': 'Film QuickTime',
  'WebM video': 'Film WebM',
  'Matroska video': 'Film Matroska',
  'AVI video': 'Film AVI',
  'Windows Media video': 'Film Windows Media',
  '{ext} file': 'Plik {ext}',
  "This image can't be previewed": 'Nie można wyświetlić tego obrazu',
  "This video can't be played here": 'Nie można odtworzyć tego filmu',
  'The file may be damaged or use a codec that is not available on this PC. You can still open it with another app.':
    'Plik może być uszkodzony lub używać kodeka niedostępnego na tym komputerze. Nadal możesz otworzyć go w innej aplikacji.',
  'This video may use a codec that Windows Photos-style playback does not support (for example HEVC or some MOV files). Open it with your default player instead.':
    'Ten film może używać kodeka nieobsługiwanego tutaj (np. HEVC lub niektóre pliki MOV). Otwórz go w domyślnym odtwarzaczu.',
  'View {name}': 'Wyświetl {name}',
  'Viewing {name}': 'Wyświetlanie {name}',
  'Filmstrip': 'Pasek miniatur',

  // Toasts & errors
  'Dismiss notification': 'Zamknij powiadomienie',
  "Couldn't add folders: {error}": 'Nie udało się dodać folderów: {error}',
  "Couldn't add the dropped items: {error}": 'Nie udało się dodać upuszczonych elementów: {error}',
  'Added {folders}.': 'Dodano: {folders}.',
  '{paths} already in your library.': '{paths} jest już w bibliotece.',
  'Library now has {items}.': 'Biblioteka ma teraz {items}.',
  'That folder is already in your library.': 'Ten folder jest już w bibliotece.',
  'Removed “{name}” from Photelly. Files on disk were not changed.': 'Usunięto „{name}” z Photelly. Pliki na dysku nie zostały zmienione.',
  "Couldn't remove folder: {error}": 'Nie udało się usunąć folderu: {error}',
  'Library is up to date.': 'Biblioteka jest aktualna.',
  'Rescan failed: {error}': 'Ponowne skanowanie nie powiodło się: {error}',
  'Videos are now included in your library.': 'Filmy są teraz uwzględniane w bibliotece.',
  'Videos are hidden from your library. Files on disk were not changed.': 'Filmy są ukryte w bibliotece. Pliki na dysku nie zostały zmienione.',
  "Couldn't update preferences: {error}": 'Nie udało się zaktualizować ustawień: {error}',
  'Cleared {size} of cached thumbnails.': 'Wyczyszczono miniatury z pamięci podręcznej: {size}.',
  'Thumbnail cache was already empty.': 'Pamięć podręczna miniatur była już pusta.',
  "Couldn't clear the cache: {error}": 'Nie udało się wyczyścić pamięci podręcznej: {error}',
  "Couldn't open the data folder: {error}": 'Nie udało się otworzyć folderu danych: {error}',
  'Moved {files} to the Recycle Bin.': 'Przeniesiono do Kosza: {files}.',
  'Moved {files}.': 'Przeniesiono: {files}.',
  'Copied {files} to the folder.': 'Skopiowano do folderu: {files}.',
  "Couldn't delete files: {error}": 'Nie udało się usunąć plików: {error}',
  "Couldn't move files: {error}": 'Nie udało się przenieść plików: {error}',
  "Couldn't copy files to the folder: {error}": 'Nie udało się skopiować plików do folderu: {error}',
  "Couldn't update favorites: {error}": 'Nie udało się zaktualizować ulubionych: {error}',
  'Copied {files} to the clipboard.': 'Skopiowano do schowka: {files}.',
  "Couldn't copy files: {error}": 'Nie udało się skopiować plików: {error}',
  'Copied {images} — paste in File Explorer for all files, or into an image app for the first image.':
    'Skopiowano ({images}) — wklej w Eksploratorze, aby uzyskać wszystkie pliki, lub w aplikacji graficznej, aby wkleić pierwszy obraz.',
  'Copied image to the clipboard.': 'Skopiowano obraz do schowka.',
  'Copied {images} to the clipboard.': 'Skopiowano do schowka: {images}.',
  "Couldn't copy images: {error}": 'Nie udało się skopiować obrazów: {error}',
  'Ctrl + wheel now resizes the gallery grid.': 'Ctrl + kółko myszy zmienia teraz rozmiar siatki galerii.',
  'Ctrl + wheel grid scaling is off.': 'Zmiana rozmiaru siatki kółkiem z Ctrl jest wyłączona.',
  'There are no photos in this view to play in a slideshow.': 'W tym widoku nie ma zdjęć do pokazu slajdów.',
  'Could not read the dropped items. Try adding the folder with Import instead.': 'Nie można odczytać upuszczonych elementów. Spróbuj dodać folder przyciskiem Importuj.',
  'Drop folders to add them to Photelly': 'Upuść foldery, aby dodać je do Photelly',
  'They are indexed where they are — nothing is moved or copied.': 'Są indeksowane na miejscu — nic nie jest przenoszone ani kopiowane.',
  'Something went wrong.': 'Coś poszło nie tak.',

  // Empty states & onboarding
  'Stored on this PC': 'Przechowywane na tym komputerze',
  'Your photos, all in one place': 'Twoje zdjęcia w jednym miejscu',
  'Add folders from your PC to build your gallery. Your files stay exactly where they are — Photelly indexes them in place.':
    'Dodaj foldery z komputera, aby zbudować galerię. Pliki pozostają na swoim miejscu — Photelly indeksuje je na miejscu.',
  'Files stay on your disk': 'Pliki zostają na dysku',
  'Instant thumbnails': 'Natychmiastowe miniatury',
  'Generated on demand': 'Generowane na żądanie',
  'Subfolder browsing': 'Przeglądanie podfolderów',
  'Every folder in the sidebar': 'Każdy folder w panelu bocznym',
  'Works with JPG, PNG, WebP, GIF, BMP, TIFF, HEIC, AVIF, MP4, MOV, WebM and more.':
    'Obsługuje JPG, PNG, WebP, GIF, BMP, TIFF, HEIC, AVIF, MP4, MOV, WebM i inne.',
  'No results for “{query}”': 'Brak wyników dla „{query}”',
  'Nothing matches these filters': 'Nic nie pasuje do tych filtrów',
  'Try a different file name, folder, or month. Search looks at names, folder paths, formats, and month names within the current view.':
    'Spróbuj innej nazwy pliku, folderu lub miesiąca. Wyszukiwanie obejmuje nazwy, ścieżki folderów, formaty i nazwy miesięcy w bieżącym widoku.',
  'No favorites yet': 'Brak ulubionych',
  'Hover any photo and select the heart to keep it here. While viewing a photo, press F to toggle its favorite status.':
    'Najedź na zdjęcie i wybierz serce, aby je tutaj zachować. W przeglądarce naciśnij F, aby przełączyć ulubione.',
  'Browse all photos': 'Przeglądaj wszystkie zdjęcia',
  '“{name}” is unavailable': '„{name}” jest niedostępny',
  'This folder may have been moved, renamed, or disconnected. Your other folders are unaffected. Reconnect the drive, or remove this source from your library.':
    'Ten folder mógł zostać przeniesiony, zmieniony lub odłączony. Inne foldery nie są zagrożone. Podłącz ponownie dysk lub usuń to źródło z biblioteki.',
  'No photos in “{name}” yet': 'Brak zdjęć w folderze „{name}”',
  "This folder and its subfolders don't contain supported photos or videos yet. Add media to it and rescan, or pick another folder from the sidebar.":
    'Ten folder i jego podfoldery nie zawierają jeszcze obsługiwanych zdjęć ani filmów. Dodaj multimedia i skanuj ponownie lub wybierz inny folder z panelu bocznego.',
  'Your library is empty': 'Twoja biblioteka jest pusta',
  'Nothing to show yet': 'Nic jeszcze nie wyświetlono',
  'Add a folder from your PC to get started. Photelly indexes it in place.':
    'Dodaj folder z komputera, aby rozpocząć. Photelly indeksuje go na miejscu.',
  "The folders you added don't contain supported photos or videos yet. Add media to them and rescan, or add another folder.":
    'Dodane foldery nie zawierają jeszcze obsługiwanych zdjęć ani filmów. Dodaj multimedia i skanuj ponownie lub dodaj kolejny folder.',

  // Boot
  "Photelly couldn't start": 'Nie można uruchomić Photelly',
  'Try again': 'Spróbuj ponownie',
  'The desktop bridge is unavailable. Open Photelly through Electron.': 'Pomost aplikacji desktopowej jest niedostępny. Otwórz Photelly przez Electron.',
  'Opening your local library…': 'Otwieranie lokalnej biblioteki…',

  // Settings
  'Manage folder sources, scanning and local cache.': 'Zarządzaj źródłami folderów, skanowaniem i lokalną pamięcią podręczną.',
  'Close settings': 'Zamknij ustawienia',
  'No folders added yet': 'Nie dodano jeszcze folderów',
  '{folders} · {items} · {size}': '{folders} · {items} · {size}',
  'Add folders to start your gallery': 'Dodaj foldery, aby rozpocząć galerię',
  'Pick any folder on this PC or a connected drive. Photelly indexes it in place.':
    'Wybierz dowolny folder na tym komputerze lub podłączonym dysku. Photelly indeksuje go na miejscu.',
  'Folder unavailable': 'Folder niedostępny',
  'reconnect the drive or remove this source': 'podłącz ponownie dysk lub usuń to źródło',
  'Remove {name} from library': 'Usuń {name} z biblioteki',
  'Remove from library (files on disk are kept)': 'Usuń z biblioteki (pliki na dysku zostaną zachowane)',
  'Photos are indexed where they live. Removing a folder only takes it out of Photelly — files on disk are never deleted or changed.':
    'Zdjęcia są indeksowane na miejscu. Usunięcie folderu zabiera go tylko z Photelly — pliki na dysku nigdy nie są usuwane ani zmieniane.',
  'Library & storage': 'Biblioteka i pamięć',
  'Scanning, file types and the local thumbnail cache.': 'Skanowanie, typy plików i lokalna pamięć podręczna miniatur.',
  'A scan is already running…': 'Skanowanie już trwa…',
  'Find new or changed files. Unchanged photos are skipped, so rescans are fast.':
    'Znajdź nowe lub zmienione pliki. Niezmienione zdjęcia są pomijane, więc ponowne skanowanie jest szybkie.',
  'Rescan now': 'Skanuj teraz',
  'Scanning…': 'Skanowanie…',
  'Include videos': 'Uwzględniaj filmy',
  'Show MP4, MOV, WebM, MKV, AVI and WMV files alongside photos. Changing this rescans the library.':
    'Pokazuj pliki MP4, MOV, WebM, MKV, AVI i WMV obok zdjęć. Zmiana powoduje ponowne przeskanowanie biblioteki.',
  'Ctrl + wheel scales grid': 'Ctrl + kółko zmienia rozmiar siatki',
  'Hold Ctrl and scroll over the gallery to resize thumbnails smoothly. The viewer keeps its own zoom.':
    'Przytrzymaj Ctrl i przewiń galerię, aby płynnie zmienić rozmiar miniatur. Przeglądarka ma własne powiększanie.',
  'Thumbnail cache': 'Pamięć podręczna miniatur',
  '{size} of generated thumbnails and previews on this PC. Safe to clear at any time.':
    'Wygenerowane miniatury i podglądy na tym komputerze: {size}. Można je bezpiecznie wyczyścić w dowolnej chwili.',
  'No cached thumbnails yet. They are generated on demand as you browse.':
    'Brak zapisanych miniatur. Są generowane na żądanie podczas przeglądania.',
  'Clear cache': 'Wyczyść pamięć',
  'App data': 'Dane aplikacji',
  'Open folder': 'Otwórz folder',
  'Appearance': 'Wygląd',
  'Appearance & language': 'Wygląd i język',
  'Theme': 'Motyw',
  'System': 'System',
  'Dark': 'Ciemny',
  'Light': 'Jasny',
  'Choose a theme, or follow your Windows appearance setting.': 'Wybierz motyw lub podążaj za ustawieniem wyglądu Windows.',
  'Language': 'Język',
  'Interface language. Changes apply immediately.': 'Język interfejsu. Zmiany działają natychmiast.',
  'Photo gallery for Windows': 'Galeria zdjęć dla Windows',
  'Settings sections': 'Sekcje ustawień',

  // About
  'Close about dialog': 'Zamknij okno informacji',
  'A fast home for the photos already on your PC. Add folders, browse every subfolder from the sidebar, and enjoy instant thumbnails in a clean gallery inspired by the classic Microsoft Photos app.':
    'Szybkie miejsce na zdjęcia, które już masz na komputerze. Dodawaj foldery, przeglądaj podfoldery z panelu bocznego i ciesz się natychmiastowymi miniaturami w przejrzystej galerii inspirowanej klasyczną aplikacją Microsoft Photos.',
  'Keyboard shortcuts': 'Skróty klawiszowe',
  'Focus search': 'Ustaw fokus w wyszukiwaniu',
  'Select multiple items in the gallery': 'Zaznacz wiele elementów w galerii',
  'Select a range of items': 'Zaznacz zakres elementów',
  'Select all / copy selected files': 'Zaznacz wszystko / kopiuj zaznaczone pliki',
  'Resize gallery thumbnails (viewer zoom always uses the wheel)': 'Zmień rozmiar miniatur galerii (przeglądarka zawsze powiększa kółkiem)',
  'Copy images or files from a card or the viewer': 'Kopiuj obrazy lub pliki z karty albo przeglądarki',
  'Previous / next in viewer': 'Poprzedni / następny w przeglądarce',
  'Toggle favorite in viewer': 'Przełącz ulubione w przeglądarce',
  'Toggle info panel': 'Przełącz panel informacji',
  'Pause or play slideshow': 'Wstrzymaj lub odtwórz pokaz slajdów',
  'Zoom in, out, reset': 'Powiększ, pomniejsz, resetuj',
  'Close viewer, menu, dialog or clear selection': 'Zamknij przeglądarkę, menu, okno lub wyczyść zaznaczenie',
  'Ctrl + click': 'Ctrl + kliknięcie',
  'Shift + click': 'Shift + kliknięcie',
  'Ctrl + wheel': 'Ctrl + kółko',
  'Right-click': 'Kliknięcie prawym przyciskiem',
  'Space': 'Spacja',
  'Your photos stay in their folders.': 'Twoje zdjęcia pozostają w swoich folderach.',
  'Done': 'Gotowe',
};

let currentLanguage: Language = 'en';

function readStoredLanguage(): Language {
  try {
    if (typeof localStorage === 'undefined') return 'en';
    const parsed = JSON.parse(localStorage.getItem('photelly.ui.v1') ?? 'null') as { language?: unknown } | null;
    return LANGUAGES.some((entry) => entry.code === parsed?.language) ? (parsed?.language as Language) : 'en';
  } catch {
    return 'en';
  }
}
currentLanguage = readStoredLanguage();

const languageListeners = new Set<() => void>();

export function getLanguage(): Language {
  return currentLanguage;
}

export function localeFor(language: Language = currentLanguage): string {
  return LOCALES[language] ?? 'en-US';
}

export function setLanguage(language: Language): void {
  if (!LANGUAGES.some((entry) => entry.code === language)) return;
  if (currentLanguage === language) return;
  currentLanguage = language;
  for (const listener of languageListeners) listener();
}

function subscribeLanguage(listener: () => void): () => void {
  languageListeners.add(listener);
  return () => languageListeners.delete(listener);
}

function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
  );
}

export function translate(language: Language, key: string, vars?: Record<string, string | number>): string {
  let template = key;
  if (language === 'pl') template = PL[key] ?? key;
  else if (language !== 'en') template = GENERATED_TRANSLATIONS[language]?.[key] ?? key;
  return interpolate(template, vars);
}

export function translateCurrent(key: string, vars?: Record<string, string | number>): string {
  return translate(currentLanguage, key, vars);
}

const numberFormatters = new Map<string, Intl.NumberFormat>();
const pluralRules = new Map<string, Intl.PluralRules>();

export function formatCount(language: Language, count: number): string {
  const locale = localeFor(language);
  let formatter = numberFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale);
    numberFormatters.set(locale, formatter);
  }
  return formatter.format(count);
}

export function pluralizeKey(
  language: Language,
  key: PluralKey,
  count: number,
  vars?: Record<string, string | number>,
): string {
  const fallback = PLURALS.en![key];
  const forms = PLURALS[language]?.[key] ?? GENERATED_PLURALS[language]?.[key] ?? fallback;
  const locale = localeFor(language);
  let rules = pluralRules.get(locale);
  if (!rules) {
    rules = new Intl.PluralRules(locale);
    pluralRules.set(locale, rules);
  }
  const category = rules.select(count) as keyof PluralForms;
  const template = forms[category] ?? forms.other ?? fallback.other;
  return interpolate(template, { count: formatCount(language, count), ...vars });
}

export function useI18n() {
  const language = useSyncExternalStore(subscribeLanguage, getLanguage, () => 'en' as Language);
  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => translate(language, key, vars),
    [language],
  );
  const tc = useCallback(
    (key: PluralKey, count: number, vars?: Record<string, string | number>) => pluralizeKey(language, key, count, vars),
    [language],
  );
  return { language, locale: LOCALES[language], t, tc, setLanguage };
}

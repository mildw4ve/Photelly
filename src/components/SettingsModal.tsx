import {
  AlertTriangle,
  Film,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  Languages,
  Loader2,
  Monitor,
  Moon,
  Mouse,
  RefreshCw,
  ScanSearch,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { LibrarySettings, ScanProgress, SourceRoot } from '../../shared/types';
import { rootColor } from '../lib/colors';
import { formatBytes, formatDisplayPath } from '../lib/format';
import { LANGUAGES, useI18n, type Language, type ThemePreference } from '../lib/i18n';
import { BrandLogo } from './Brand';

interface SettingsModalProps {
  open: boolean;
  roots: SourceRoot[];
  settings: LibrarySettings;
  cacheBytes: number;
  dataDir: string;
  scanning: ScanProgress | null;
  adding: boolean;
  wheelScaleEnabled: boolean;
  theme: ThemePreference;
  language: Language;
  onClose: () => void;
  onAddFolders: () => Promise<void>;
  onRemoveFolder: (folderId: string) => Promise<void>;
  onRescan: () => Promise<void>;
  onToggleVideos: (value: boolean) => Promise<void>;
  onToggleWheelScale: (value: boolean) => void;
  onThemeChange: (theme: ThemePreference) => void;
  onLanguageChange: (language: Language) => void;
  onClearCache: () => Promise<void>;
  onOpenDataDir: () => void;
}

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function SettingsModal({
  open,
  roots,
  settings,
  cacheBytes,
  dataDir,
  scanning,
  adding,
  wheelScaleEnabled,
  theme,
  language,
  onClose,
  onAddFolders,
  onRemoveFolder,
  onRescan,
  onToggleVideos,
  onToggleWheelScale,
  onThemeChange,
  onLanguageChange,
  onClearCache,
  onOpenDataDir,
}: SettingsModalProps) {
  const { t, tc } = useI18n();
  const [busy, setBusy] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const busyRef = useRef<string | null>(null);
  busyRef.current = busy;

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => closeRef.current?.focus(), 30);

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (!busyRef.current) onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (element) => element.offsetParent !== null,
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKey, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKey, true);
      previouslyFocused?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  const run = async (key: string, task: () => Promise<void>) => {
    if (busyRef.current) return;
    setBusy(key);
    try {
      await task();
    } finally {
      setBusy(null);
    }
  };

  const totalItems = roots.reduce((sum, root) => sum + root.itemCount, 0);
  const totalBytes = roots.reduce((sum, root) => sum + root.bytes, 0);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busyRef.current) onClose();
      }}
    >
      <div
        className="modal settings-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        ref={dialogRef}
        tabIndex={-1}
        data-testid="settings-modal"
      >
        <header className="modal-head">
          <span className="modal-head-icon">
            <Settings size={20} />
          </span>
          <div className="modal-head-titles">
            <h2 id="settings-title">{t('Settings')}</h2>
            <p>{t('Manage folder sources, scanning and local cache.')}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="icon-btn modal-close"
            onClick={onClose}
            disabled={Boolean(busy)}
            aria-label={t('Close settings')}
          >
            <X size={19} />
          </button>
        </header>

        <div className="modal-body">
          <section className="settings-section" aria-labelledby="settings-appearance-title">
            <div className="settings-section-head">
              <div className="settings-section-titles">
                <h3 id="settings-appearance-title">{t('Appearance & language')}</h3>
              </div>
            </div>
            <div className="pref-list">
              <div className="pref-row">
                <span className="pref-icon">
                  {theme === 'system' ? <Monitor size={18} /> : theme === 'light' ? <Sun size={18} /> : <Moon size={18} />}
                </span>
                <div className="pref-copy">
                  <strong>{t('Theme')}</strong>
                  <span>{t('Choose a theme, or follow your Windows appearance setting.')}</span>
                </div>
                <div className="segmented theme-segment" role="group" aria-label={t('Theme')}>
                  <button
                    type="button"
                    className={`segment ${theme === 'system' ? 'active' : ''}`}
                    aria-pressed={theme === 'system'}
                    onClick={() => onThemeChange('system')}
                  >
                    <Monitor size={14} aria-hidden="true" />
                    {t('System')}
                  </button>
                  <button
                    type="button"
                    className={`segment ${theme === 'dark' ? 'active' : ''}`}
                    aria-pressed={theme === 'dark'}
                    onClick={() => onThemeChange('dark')}
                  >
                    <Moon size={14} aria-hidden="true" />
                    {t('Dark')}
                  </button>
                  <button
                    type="button"
                    className={`segment ${theme === 'light' ? 'active' : ''}`}
                    aria-pressed={theme === 'light'}
                    onClick={() => onThemeChange('light')}
                  >
                    <Sun size={14} aria-hidden="true" />
                    {t('Light')}
                  </button>
                </div>
              </div>
              <div className="pref-row">
                <span className="pref-icon">
                  <Languages size={18} />
                </span>
                <div className="pref-copy">
                  <strong>{t('Language')}</strong>
                  <span>{t('Interface language. Changes apply immediately.')}</span>
                </div>
                <select
                  className="language-select"
                  aria-label={t('Language')}
                  value={language}
                  onChange={(event) => onLanguageChange(event.target.value as Language)}
                >
                  {LANGUAGES.map((entry) => (
                    <option key={entry.code} value={entry.code}>
                      {entry.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="settings-section" aria-labelledby="settings-folders-title">
            <div className="settings-section-head">
              <div className="settings-section-titles">
                <h3 id="settings-folders-title">{t('Folder sources')}</h3>
                <p>
                  {roots.length === 0
                    ? t('No folders added yet')
                    : t('{folders} · {items} · {size}', {
                        folders: tc('folder', roots.length),
                        items: tc('item', totalItems),
                        size: formatBytes(totalBytes),
                      })}
                </p>
              </div>
              <button
                type="button"
                className="primary-btn compact"
                onClick={() => void run('add', onAddFolders)}
                disabled={Boolean(busy) || adding}
              >
                {busy === 'add' || adding ? <Loader2 size={16} className="spin" /> : <FolderPlus size={16} />}
                <span>{t('Add folder')}</span>
              </button>
            </div>

            {roots.length === 0 ? (
              <div className="settings-empty">
                <span className="settings-empty-icon">
                  <FolderPlus size={22} />
                </span>
                <div>
                  <strong>{t('Add folders to start your gallery')}</strong>
                  <p>{t('Pick any folder on this PC or a connected drive. Photelly indexes it in place.')}</p>
                </div>
              </div>
            ) : (
              <ul className="root-list">
                {roots.map((root) => {
                  const tone = rootColor(root.id);
                  const removing = busy === `remove:${root.id}`;
                  return (
                    <li key={root.id} className={`root-item ${root.missing ? 'missing' : ''}`}>
                      <span className="root-icon" style={{ color: tone.color, background: tone.soft }}>
                        <Folder size={19} />
                      </span>
                      <div className="root-copy">
                        <div className="root-name-row">
                          <strong>{root.name}</strong>
                          {root.missing && (
                            <span className="missing-badge">
                              <AlertTriangle size={12} />
                              {t('Folder unavailable')}
                            </span>
                          )}
                        </div>
                        <span className="root-path" title={root.path}>
                          {formatDisplayPath(root.path, 46)}
                        </span>
                        <span className="root-meta">
                          {tc('item', root.itemCount)} · {formatBytes(root.bytes)}
                          {root.missing ? ` · ${t('reconnect the drive or remove this source')}` : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="icon-btn danger-hover root-remove"
                        disabled={Boolean(busy)}
                        onClick={() => void run(`remove:${root.id}`, () => onRemoveFolder(root.id))}
                        aria-label={t('Remove {name} from library', { name: root.name })}
                        title={t('Remove from library (files on disk are kept)')}
                      >
                        {removing ? <Loader2 size={17} className="spin" /> : <Trash2 size={17} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="settings-note">
              <ShieldCheck size={17} aria-hidden="true" />
              <p>
                {t(
                  'Photos are indexed where they live. Removing a folder only takes it out of Photelly — files on disk are never deleted or changed.',
                )}
              </p>
            </div>
          </section>

          <section className="settings-section" aria-labelledby="settings-library-title">
            <div className="settings-section-head">
              <div className="settings-section-titles">
                <h3 id="settings-library-title">{t('Library & storage')}</h3>
                <p>{t('Scanning, file types and the local thumbnail cache.')}</p>
              </div>
            </div>

            <div className="pref-list">
              <div className="pref-row">
                <span className="pref-icon">
                  <ScanSearch size={18} />
                </span>
                <div className="pref-copy">
                  <strong>{t('Rescan library')}</strong>
                  <span>
                    {scanning
                      ? t('A scan is already running…')
                      : t('Find new or changed files. Unchanged photos are skipped, so rescans are fast.')}
                  </span>
                </div>
                <button
                  type="button"
                  className="ghost-btn"
                  disabled={Boolean(busy) || Boolean(scanning) || roots.length === 0}
                  onClick={() => void run('rescan', onRescan)}
                >
                  {busy === 'rescan' || scanning ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
                  <span>{scanning ? t('Scanning…') : t('Rescan now')}</span>
                </button>
              </div>

              <div className="pref-row">
                <span className="pref-icon">{settings.includeVideos ? <Film size={18} /> : <ImageIcon size={18} />}</span>
                <div className="pref-copy">
                  <strong>{t('Include videos')}</strong>
                  <span>{t('Show MP4, MOV, WebM, MKV, AVI and WMV files alongside photos. Changing this rescans the library.')}</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.includeVideos}
                  aria-label={t('Include videos')}
                  className={`switch ${settings.includeVideos ? 'on' : ''}`}
                  disabled={busy === 'videos'}
                  onClick={() => void run('videos', () => onToggleVideos(!settings.includeVideos))}
                >
                  <span />
                </button>
              </div>

              <div className="pref-row">
                <span className="pref-icon">
                  <Mouse size={18} />
                </span>
                <div className="pref-copy">
                  <strong>{t('Ctrl + wheel scales grid')}</strong>
                  <span>{t('Hold Ctrl and scroll over the gallery to resize thumbnails smoothly. The viewer keeps its own zoom.')}</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={wheelScaleEnabled}
                  aria-label={t('Ctrl + wheel scales grid')}
                  className={`switch ${wheelScaleEnabled ? 'on' : ''}`}
                  onClick={() => onToggleWheelScale(!wheelScaleEnabled)}
                >
                  <span />
                </button>
              </div>

              <div className="pref-row">
                <span className="pref-icon">
                  <HardDrive size={18} />
                </span>
                <div className="pref-copy">
                  <strong>{t('Thumbnail cache')}</strong>
                  <span>
                    {cacheBytes > 0
                      ? t('{size} of generated thumbnails and previews on this PC. Safe to clear at any time.', {
                          size: formatBytes(cacheBytes),
                        })
                      : t('No cached thumbnails yet. They are generated on demand as you browse.')}
                  </span>
                </div>
                <button
                  type="button"
                  className="ghost-btn"
                  disabled={Boolean(busy) || cacheBytes === 0}
                  onClick={() => void run('cache', onClearCache)}
                >
                  {busy === 'cache' ? <Loader2 size={15} className="spin" /> : null}
                  <span>{t('Clear cache')}</span>
                </button>
              </div>

              <div className="pref-row">
                <span className="pref-icon">
                  <FolderOpen size={18} />
                </span>
                <div className="pref-copy">
                  <strong>{t('App data')}</strong>
                  <span className="data-path" title={dataDir}>
                    {formatDisplayPath(dataDir, 44)}
                  </span>
                </div>
                <button type="button" className="ghost-btn" onClick={onOpenDataDir}>
                  <span>{t('Open folder')}</span>
                </button>
              </div>
            </div>
          </section>
        </div>

        <footer className="modal-foot">
          <BrandLogo size={22} />
          <span>Photelly 1.0.0 · {t('Photo gallery for Windows')}</span>
        </footer>
      </div>
    </div>
  );
}

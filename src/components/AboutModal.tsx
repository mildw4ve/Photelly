import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useI18n } from '../lib/i18n';
import { BrandLogo } from './Brand';

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<[string, string]> = [
  ['Ctrl + F', 'Focus search'],
  ['Ctrl + click', 'Select multiple items in the gallery'],
  ['Shift + click', 'Select a range of items'],
  ['Ctrl + A / C', 'Select all / copy selected files'],
  ['Ctrl + wheel', 'Resize gallery thumbnails (viewer zoom always uses the wheel)'],
  ['Right-click', 'Copy images or files from a card or the viewer'],
  ['← / →', 'Previous / next in viewer'],
  ['F', 'Toggle favorite in viewer'],
  ['I', 'Toggle info panel'],
  ['Space', 'Pause or play slideshow'],
  ['+ / − / 0', 'Zoom in, out, reset'],
  ['Esc', 'Close viewer, menu, dialog or clear selection'],
];

export function AboutModal({ open, onClose }: AboutModalProps) {
  const { t } = useI18n();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => closeRef.current?.focus(), 30);
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKey, true);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal about-modal" role="dialog" aria-modal="true" aria-labelledby="about-title" data-testid="about-modal">
        <button
          ref={closeRef}
          type="button"
          className="icon-btn modal-close about-close"
          onClick={onClose}
          aria-label={t('Close about dialog')}
        >
          <X size={19} />
        </button>

        <div className="about-hero">
          <BrandLogo size={58} />
          <div>
            <h2 id="about-title">Photelly</h2>
            <p className="about-version">Photelly 1.1.0 · {t('Photo gallery for Windows')}</p>
          </div>
        </div>
        <p className="about-blurb">
          {t(
            'A fast home for the photos already on your PC. Add folders, browse every subfolder from the sidebar, and enjoy instant thumbnails in a clean gallery inspired by the classic Microsoft Photos app.',
          )}
        </p>

        <div className="about-shortcuts">
          <h3>{t('Keyboard shortcuts')}</h3>
          <dl>
            {SHORTCUTS.map(([keys, action]) => (
              <div key={keys}>
                <dt>
                  <kbd>{t(keys)}</kbd>
                </dt>
                <dd>{t(action)}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="about-foot">
          <span>{t('Your photos stay in their folders.')}</span>
          <button type="button" className="primary-btn compact" onClick={onClose}>
            {t('Done')}
          </button>
        </div>
      </div>
    </div>
  );
}

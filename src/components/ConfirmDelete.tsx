import { Loader2, Trash2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { MediaItem } from '../../shared/types';
import { useI18n } from '../lib/i18n';

interface ConfirmDeleteProps {
  items: MediaItem[] | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDelete({ items, busy, onCancel, onConfirm }: ConfirmDeleteProps) {
  const { t, tc } = useI18n();
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!items || items.length === 0) return;
    const timer = window.setTimeout(() => cancelRef.current?.focus(), 30);
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKey, true);
    };
  }, [items, busy, onCancel]);

  if (!items || items.length === 0) return null;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <div
        className="modal confirm-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-confirm-title"
        data-testid="delete-confirm"
      >
        <div className="confirm-head">
          <span className="confirm-icon" aria-hidden="true">
            <Trash2 size={20} />
          </span>
          <div className="confirm-titles">
            <h2 id="delete-confirm-title">{t('Delete {files}?', { files: tc('file', items.length) })}</h2>
            <p>
              {items.length === 1
                ? t('This file will be moved to the Recycle Bin. You can restore it from there.')
                : t('These files will be moved to the Recycle Bin. You can restore them from there.')}
            </p>
          </div>
        </div>

        <ul className="confirm-file-list">
          {items.slice(0, 6).map((item) => (
            <li key={item.id} title={item.path}>
              {item.name}
            </li>
          ))}
          {items.length > 6 && <li className="confirm-more">+{items.length - 6}</li>}
        </ul>

        <div className="confirm-actions">
          <button ref={cancelRef} type="button" className="ghost-btn" onClick={onCancel} disabled={busy}>
            {t('Cancel')}
          </button>
          <button type="button" className="danger-btn" onClick={onConfirm} disabled={busy}>
            {busy ? <Loader2 size={15} className="spin" aria-hidden="true" /> : <Trash2 size={15} aria-hidden="true" />}
            <span>{busy ? t('Deleting…') : t('Delete')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

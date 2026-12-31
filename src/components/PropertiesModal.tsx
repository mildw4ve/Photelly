import { Info, X } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import type { MediaItem } from '../../shared/types';
import { formatBytes, formatDateTime, formatDisplayPath, formatNumber } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { mediaFormatLabel } from '../lib/mediaLabel';

interface PropertiesModalProps {
  ids: string[] | null;
  itemsById: ReadonlyMap<string, MediaItem>;
  rootNames: ReadonlyMap<string, string>;
  favorites: ReadonlySet<string>;
  onClose: () => void;
}

export function PropertiesModal({ ids, itemsById, rootNames, favorites, onClose }: PropertiesModalProps) {
  const { t } = useI18n();
  const closeRef = useRef<HTMLButtonElement>(null);

  const items = useMemo(() => {
    if (!ids) return [];
    const resolved: MediaItem[] = [];
    for (const id of ids) {
      const item = itemsById.get(id);
      if (item) resolved.push(item);
    }
    return resolved;
  }, [ids, itemsById]);

  useEffect(() => {
    if (!ids) return;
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
  }, [ids, onClose]);

  if (!ids || items.length === 0) return null;

  const single = items.length === 1 ? items[0] : null;
  const totalBytes = items.reduce((sum, item) => sum + item.size, 0);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal properties-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="properties-title"
        data-testid="properties-modal"
      >
        <header className="modal-head">
          <span className="modal-head-icon">
            <Info size={20} />
          </span>
          <div className="modal-head-titles">
            <h2 id="properties-title">{t('Properties')}</h2>
            <p>{single ? single.name : t('{count} selected', { count: formatNumber(items.length) })}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="icon-btn modal-close"
            onClick={onClose}
            aria-label={t('Close properties')}
          >
            <X size={19} />
          </button>
        </header>

        <div className="modal-body properties-body">
          {single ? (
            <>
              <div className="info-file-card">
                <span className="info-file-icon">
                  <Info size={22} />
                </span>
                <div className="info-file-titles">
                  <strong title={single.path}>{single.name}</strong>
                  <span>
                    {mediaFormatLabel(single.ext, t)} · {single.kind === 'image' ? t('Photo') : t('Video')}
                  </span>
                </div>
              </div>
              <dl className="info-list properties-list">
                <div>
                  <dt>{t('Name')}</dt>
                  <dd>{single.name}</dd>
                </div>
                <div>
                  <dt>{t('Type')}</dt>
                  <dd>
                    {mediaFormatLabel(single.ext, t)} · {single.kind === 'image' ? t('Photo') : t('Video')}
                  </dd>
                </div>
                <div>
                  <dt>{t('Dimensions')}</dt>
                  <dd>
                    {single.width} × {single.height} px
                  </dd>
                </div>
                <div>
                  <dt>{t('Size')}</dt>
                  <dd>{t('{size} ({count} bytes)', { size: formatBytes(single.size), count: formatNumber(single.size) })}</dd>
                </div>
                <div>
                  <dt>{t('Date modified')}</dt>
                  <dd>{formatDateTime(single.mtimeMs)}</dd>
                </div>
                <div>
                  <dt>{t('Date added')}</dt>
                  <dd>{formatDateTime(single.addedAt)}</dd>
                </div>
                <div>
                  <dt>{t('Location')}</dt>
                  <dd className="info-path" title={single.folderPath}>
                    {formatDisplayPath(single.folderPath, 46)}
                  </dd>
                </div>
                <div>
                  <dt>{t('Source')}</dt>
                  <dd>{rootNames.get(single.rootId) ?? t('Local library')}</dd>
                </div>
                <div>
                  <dt>{t('Favorite')}</dt>
                  <dd>{favorites.has(single.id) ? t('Yes') : t('No')}</dd>
                </div>
              </dl>
            </>
          ) : (
            <>
              <dl className="info-list properties-list properties-summary">
                <div>
                  <dt>{t('Selected items')}</dt>
                  <dd>{t('{count} selected', { count: formatNumber(items.length) })}</dd>
                </div>
                <div>
                  <dt>{t('Total size')}</dt>
                  <dd>{formatBytes(totalBytes)}</dd>
                </div>
              </dl>
              <ul className="properties-file-list">
                {items.map((item) => (
                  <li key={item.id}>
                    <span className="properties-file-name" title={item.path}>
                      {item.name}
                    </span>
                    <span className="properties-file-size">{formatBytes(item.size)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <footer className="modal-foot properties-foot">
          <span />
          <button type="button" className="primary-btn compact" onClick={onClose}>
            {t('Done')}
          </button>
        </footer>
      </div>
    </div>
  );
}

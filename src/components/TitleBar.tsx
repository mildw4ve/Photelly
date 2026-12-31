import { Loader2, FolderPlus, Search, Settings, X } from 'lucide-react';
import type { RefObject } from 'react';
import { useI18n } from '../lib/i18n';
import { BrandLogo } from './Brand';

interface TitleBarProps {
  query: string;
  onQueryChange: (value: string) => void;
  searchRef: RefObject<HTMLInputElement | null>;
  onImport: () => void;
  importing: boolean;
  onOpenSettings: () => void;
}

export function TitleBar({ query, onQueryChange, searchRef, onImport, importing, onOpenSettings }: TitleBarProps) {
  const { t } = useI18n();
  return (
    <header className="titlebar">
      <div className="titlebar-brand">
        <BrandLogo size={28} />
        <span className="titlebar-title">Photelly</span>
      </div>

      <div className="titlebar-search-wrap no-drag">
        <div className={`titlebar-search ${query ? 'has-query' : ''}`}>
          <Search size={18} className="titlebar-search-icon" aria-hidden="true" />
          <input
            ref={searchRef}
            type="text"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                onQueryChange('');
                event.currentTarget.blur();
              }
            }}
            placeholder={t('Search in Gallery')}
            aria-label={t('Search in Gallery')}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
          />
          {query && (
            <button
              type="button"
              className="search-clear"
              onClick={() => {
                onQueryChange('');
                searchRef.current?.focus();
              }}
              aria-label={t('Clear search')}
              title={t('Clear search')}
            >
              <X size={15} />
            </button>
          )}
        </div>
      </div>

      <div className="titlebar-actions no-drag">
        <button type="button" className="import-btn" onClick={onImport} disabled={importing}>
          {importing ? <Loader2 size={17} className="spin" aria-hidden="true" /> : <FolderPlus size={18} aria-hidden="true" />}
          <span>{t('Import')}</span>
        </button>
        <button
          type="button"
          className="icon-btn titlebar-settings"
          onClick={onOpenSettings}
          aria-label={t('Settings and folders')}
          title={t('Settings')}
        >
          <Settings size={19} />
        </button>
      </div>
    </header>
  );
}

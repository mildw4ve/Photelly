import {
  ArrowUpDown,
  Check,
  ChevronDown,
  Copy,
  Film,
  Folder,
  FolderCog,
  Heart,
  Image as ImageIcon,
  Images,
  Info,
  LayoutGrid,
  ListFilter,
  MoreHorizontal,
  Mouse,
  Play,
  RefreshCw,
  RotateCcw,
  ImageOff,
  SquareCheckBig,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  DENSITY_PRESETS,
  MAX_DENSITY,
  MIN_DENSITY,
  densityLabel,
  densityPresetKey,
} from '../lib/density';
import {
  DEFAULT_FILTERS,
  SORT_OPTIONS,
  countFiltersActive,
  type FilterState,
  type SortKey,
} from '../lib/filter';
import { formatNumber } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { BrandLogo } from './Brand';
import { Menu } from './Menu';

type HeaderMenu = 'sort' | 'filter' | 'density' | 'more' | null;

interface GalleryHeaderProps {
  title: string;
  icon: 'all' | 'favorites' | 'folder';
  iconColor?: string;
  subtitle: string;
  sort: SortKey;
  filters: FilterState;
  density: number;
  imageCount: number;
  hasSearchOrFilters: boolean;
  wheelScaleEnabled: boolean;
  selectedCount: number;
  selectedImageCount: number;
  onSortChange: (sort: SortKey) => void;
  onFiltersChange: (filters: FilterState) => void;
  onDensityChange: (value: number) => void;
  onStartSlideshow: () => void;
  onRescan: () => void;
  onManageFolders: () => void;
  onOpenAbout: () => void;
  onClearSearchAndFilters: () => void;
  onCopySelectedFiles: () => void;
  onCopySelectedImages: () => void;
  onClearSelection: () => void;
}

export function GalleryHeader({
  title,
  icon,
  iconColor,
  subtitle,
  sort,
  filters,
  density,
  imageCount,
  hasSearchOrFilters,
  wheelScaleEnabled,
  selectedCount,
  selectedImageCount,
  onSortChange,
  onFiltersChange,
  onDensityChange,
  onStartSlideshow,
  onRescan,
  onManageFolders,
  onOpenAbout,
  onClearSearchAndFilters,
  onCopySelectedFiles,
  onCopySelectedImages,
  onClearSelection,
}: GalleryHeaderProps) {
  const { t, tc } = useI18n();
  const [menu, setMenu] = useState<HeaderMenu>(null);
  const activeFilterCount = countFiltersActive(filters);
  const presetKey = densityPresetKey(density);
  const setOpen = (key: Exclude<HeaderMenu, null>) => (open: boolean) => setMenu(open ? key : null);

  return (
    <header className="gallery-header">
      <div className="page-heading">
        <div className="page-icon">
          {icon === 'all' ? (
            <BrandLogo size={34} />
          ) : (
            <span className="page-icon-glyph" style={iconColor ? { color: iconColor } : undefined}>
              {icon === 'favorites' ? <Heart size={20} /> : <Folder size={21} />}
            </span>
          )}
        </div>
        <div className="page-heading-text">
          <h1>{title}</h1>
          <p className="page-subtitle" title={subtitle}>
            {subtitle}
          </p>
        </div>
      </div>

      <div
        className={`header-actions ${selectedCount > 0 ? 'selection-actions' : ''}`}
        data-testid={selectedCount > 0 ? 'selection-actions' : undefined}
      >
        {selectedCount > 0 ? (
          <>
            <span className="selection-count">
              <SquareCheckBig size={17} aria-hidden="true" />
              <span>{t('{count} selected', { count: formatNumber(selectedCount) })}</span>
            </span>
            <button
              type="button"
              className="ghost-btn selection-btn"
              onClick={onCopySelectedFiles}
              title={t('Copy selected files to the clipboard (Ctrl+C)')}
            >
              <Copy size={15} aria-hidden="true" />
              <span>{tc('copyFiles', selectedCount)}</span>
            </button>
            <button
              type="button"
              className="primary-btn compact selection-btn"
              onClick={onCopySelectedImages}
              disabled={selectedImageCount === 0}
              title={selectedImageCount === 0 ? t('No images selected') : t('Copy selected images to the clipboard')}
            >
              <Images size={16} aria-hidden="true" />
              <span>{selectedImageCount === 0 ? t('Copy images') : tc('copyImages', selectedImageCount)}</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onClearSelection}
              aria-label={t('Clear selection')}
              title={t('Clear selection (Esc)')}
            >
              <X size={18} />
            </button>
          </>
        ) : (
          <>
        <button
          type="button"
          className="icon-btn"
          onClick={onStartSlideshow}
          disabled={imageCount === 0}
          aria-label={t('Play slideshow')}
          title={imageCount === 0 ? t('No photos to play') : t('Play slideshow')}
        >
          <Play size={18} />
        </button>

        <Menu
          open={menu === 'sort'}
          onOpenChange={setOpen('sort')}
          width={228}
          trigger={
            <button
              type="button"
              className={`action-btn ${sort !== 'newest' ? 'has-value' : ''}`}
              onClick={() => setMenu((current) => (current === 'sort' ? null : 'sort'))}
              aria-haspopup="menu"
              aria-expanded={menu === 'sort'}
              aria-label={t('Sort: {label}', {
                label: t(SORT_OPTIONS.find((option) => option.key === sort)?.label ?? 'Newest first'),
              })}
              title={t('Sort photos')}
            >
              <ArrowUpDown size={18} />
              <ChevronDown size={13} />
            </button>
          }
        >
          <div className="popover-title">{t('Sort by')}</div>
          <div className="popover-panel">
            {SORT_OPTIONS.map((option) => (
              <button
                key={option.key}
                type="button"
                role="menuitemradio"
                aria-checked={sort === option.key}
                className={`menu-item ${sort === option.key ? 'selected' : ''}`}
                onClick={() => {
                  onSortChange(option.key);
                  setMenu(null);
                }}
              >
                <span>{t(option.label)}</span>
                {sort === option.key && <Check size={15} />}
              </button>
            ))}
          </div>
        </Menu>

        <Menu
          open={menu === 'filter'}
          onOpenChange={setOpen('filter')}
          width={292}
          trigger={
            <button
              type="button"
              className={`action-btn ${activeFilterCount > 0 ? 'has-value filter-active' : ''}`}
              onClick={() => setMenu((current) => (current === 'filter' ? null : 'filter'))}
              aria-haspopup="menu"
              aria-expanded={menu === 'filter'}
              aria-label={t('Filter photos')}
              title={t('Filter photos')}
            >
              <ListFilter size={18} />
              <ChevronDown size={13} />
            </button>
          }
        >
          <div className="popover-title">{t('Media type')}</div>
          <div className="popover-panel">
            <div className="segmented" role="group" aria-label={t('Media type')}>
              {(
                [
                  { key: 'all', label: 'All', Icon: LayoutGrid },
                  { key: 'image', label: 'Photos', Icon: ImageIcon },
                  { key: 'video', label: 'Videos', Icon: Film },
                ] as const
              ).map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  className={`segment ${filters.kind === key ? 'active' : ''}`}
                  aria-pressed={filters.kind === key}
                  onClick={() => onFiltersChange({ ...filters, kind: key })}
                >
                  <Icon size={14} />
                  {t(label)}
                </button>
              ))}
            </div>
            <div className="popover-divider" />
            <div className="switch-row">
              <div className="switch-copy">
                <span className="switch-label">{t('Favorites only')}</span>
                <span className="switch-hint">{t('Show only photos you have hearted')}</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={filters.favoritesOnly}
                aria-label={t('Favorites only')}
                className={`switch ${filters.favoritesOnly ? 'on' : ''}`}
                onClick={() => onFiltersChange({ ...filters, favoritesOnly: !filters.favoritesOnly })}
              >
                <span />
              </button>
            </div>
            <div className="popover-divider" />
            <button
              type="button"
              className="menu-item"
              disabled={activeFilterCount === 0}
              onClick={() => onFiltersChange(DEFAULT_FILTERS)}
            >
              <RotateCcw size={15} />
              <span>{t('Reset filters')}</span>
            </button>
          </div>
        </Menu>

        <Menu
          open={menu === 'density'}
          onOpenChange={setOpen('density')}
          width={286}
          trigger={
            <button
              type="button"
              className="action-btn"
              onClick={() => setMenu((current) => (current === 'density' ? null : 'density'))}
              aria-haspopup="menu"
              aria-expanded={menu === 'density'}
              aria-label={`${t('Grid size')}: ${densityLabel(density)}`}
              title={t('Change grid size')}
            >
              <LayoutGrid size={18} />
              <ChevronDown size={13} />
            </button>
          }
        >
          <div className="popover-title">{t('Grid size')}</div>
          <div className="popover-panel density-panel">
            <div className="density-presets" role="group" aria-label={t('Grid size')}>
              {DENSITY_PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  className={`density-preset ${presetKey === preset.key ? 'active' : ''}`}
                  aria-pressed={presetKey === preset.key}
                  onClick={() => onDensityChange(preset.value)}
                >
                  <span className={`density-glyph density-${preset.key}`} aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>{t(preset.label)}</span>
                </button>
              ))}
            </div>
            <div className="density-slider-row">
              <span>{t('Smaller')}</span>
              <input
                type="range"
                min={MIN_DENSITY}
                max={MAX_DENSITY}
                step={2}
                value={density}
                aria-label={t('Grid size')}
                onChange={(event) => onDensityChange(Number(event.target.value))}
              />
              <span>{t('Larger')}</span>
            </div>
            <div className="density-readout">
              <span>{densityLabel(density)}</span>
              <span>{t('{value} px rows', { value: density })}</span>
            </div>
            {wheelScaleEnabled && (
              <div className="density-tip">
                <Mouse size={13} aria-hidden="true" />
                <span>{t('Hold Ctrl and scroll in the gallery to resize.')}</span>
              </div>
            )}
          </div>
        </Menu>

        <Menu
          open={menu === 'more'}
          onOpenChange={setOpen('more')}
          width={232}
          trigger={
            <button
              type="button"
              className="icon-btn"
              onClick={() => setMenu((current) => (current === 'more' ? null : 'more'))}
              aria-haspopup="menu"
              aria-expanded={menu === 'more'}
              aria-label={t('More options')}
              title={t('More options')}
            >
              <MoreHorizontal size={19} />
            </button>
          }
        >
          <div className="popover-panel">
            <button
              type="button"
              className="menu-item"
              onClick={() => {
                setMenu(null);
                onRescan();
              }}
            >
              <RefreshCw size={15} />
              <span>{t('Rescan library')}</span>
            </button>
            <button
              type="button"
              className="menu-item"
              onClick={() => {
                setMenu(null);
                onManageFolders();
              }}
            >
              <FolderCog size={15} />
              <span>{t('Manage folders')}</span>
            </button>
            <button
              type="button"
              className="menu-item"
              disabled={!hasSearchOrFilters}
              onClick={() => {
                setMenu(null);
                onClearSearchAndFilters();
              }}
            >
              <ImageOff size={15} />
              <span>{t('Clear search & filters')}</span>
            </button>
            <div className="popover-divider" />
            <button
              type="button"
              className="menu-item"
              onClick={() => {
                setMenu(null);
                onOpenAbout();
              }}
            >
              <Info size={15} />
              <span>{t('About Photelly')}</span>
            </button>
          </div>
        </Menu>
          </>
        )}
      </div>
    </header>
  );
}

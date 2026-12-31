import {
  ChevronRight,
  Folder,
  FolderPlus,
  Heart,
  Images,
  Loader2,
  Menu as MenuIcon,
  Plus,
} from 'lucide-react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { memo, useState } from 'react';
import type { FolderNode, ScanProgress, SourceRoot } from '../../shared/types';
import { rootColor } from '../lib/colors';
import { isInsideFolder, pathKey, type View } from '../lib/filter';
import { formatNumber } from '../lib/format';
import { useI18n } from '../lib/i18n';

interface SidebarProps {
  roots: SourceRoot[];
  itemCount: number;
  favoriteCount: number;
  view: View;
  expanded: ReadonlySet<string>;
  onToggleExpanded: (key: string) => void;
  onSelectView: (view: View) => void;
  scanning: ScanProgress | null;
  width: number;
  onResizeStart: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onCollapseSidebar: () => void;
  onAddFolders: () => void;
  adding: boolean;
}

function readBool(key: string, fallback: boolean): boolean {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value !== '0';
  } catch {
    return fallback;
  }
}

function writeBool(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // Preferences are best-effort.
  }
}

function scanHeadline(
  scanning: ScanProgress,
  t: ReturnType<typeof useI18n>['t'],
): { title: string; detail: string; percent: number | null } {
  if (scanning.phase === 'walking') {
    return {
      title: t('Finding media'),
      detail:
        scanning.total > 1
          ? t('{folder} · folder {current} of {total}', {
              folder: scanning.currentFolder,
              current: Math.min(scanning.done + 1, scanning.total),
              total: scanning.total,
            })
          : t('Looking through your folders…'),
      percent: null,
    };
  }
  if (scanning.phase === 'saving') {
    return { title: t('Finishing up'), detail: t('Saving your library…'), percent: 100 };
  }
  const percent = scanning.total > 0 ? Math.round((scanning.done / scanning.total) * 100) : 0;
  return {
    title: t('Indexing library'),
    detail:
      scanning.total > 0
        ? t('{done} of {total} items', { done: formatNumber(scanning.done), total: formatNumber(scanning.total) })
        : t('No media found yet'),
    percent,
  };
}

interface TreeItemProps {
  node: FolderNode;
  color: string;
  depth: number;
  view: View;
  expanded: ReadonlySet<string>;
  onToggleExpanded: (key: string) => void;
  onSelectView: (view: View) => void;
}

const TreeItem = memo(function TreeItem({
  node,
  color,
  depth,
  view,
  expanded,
  onToggleExpanded,
  onSelectView,
}: TreeItemProps) {
  const { t } = useI18n();
  const key = pathKey(node.path);
  const hasChildren = node.children.length > 0;
  const isExpanded = expanded.has(key);
  const selected = view.type === 'folder' && pathKey(view.path) === key;
  const trail = !selected && view.type === 'folder' && isInsideFolder(view.path, node.path);
  const dimmed = node.totalCount === 0 && !hasChildren;

  return (
    <div role="treeitem" aria-selected={selected} aria-expanded={hasChildren ? isExpanded : undefined}>
      <div
        className={`tree-row ${selected ? 'active' : ''} ${trail ? 'trail' : ''}`}
        style={{ '--depth': Math.min(depth, 6) } as CSSProperties}
      >
        <button
          type="button"
          className="tree-main"
          onClick={() => onSelectView({ type: 'folder', path: node.path })}
          title={node.path}
        >
          <Folder
            size={17}
            className="tree-icon"
            style={{ color: selected || trail ? color : undefined }}
            aria-hidden="true"
          />
          <span className={`tree-label ${dimmed ? 'dim' : ''}`}>{node.name}</span>
          {node.totalCount > 0 && <span className="tree-count">{formatNumber(node.totalCount)}</span>}
        </button>
        {hasChildren && (
          <button
            type="button"
            className={`tree-chevron ${isExpanded ? 'open' : ''}`}
            onClick={() => onToggleExpanded(key)}
            aria-label={isExpanded ? t('Collapse {name}', { name: node.name }) : t('Expand {name}', { name: node.name })}
            title={isExpanded ? t('Collapse') : t('Expand')}
          >
            <ChevronRight size={14} />
          </button>
        )}
      </div>
      {hasChildren && isExpanded && (
        <div role="group">
          {node.children.map((child) => (
            <TreeItem
              key={child.path}
              node={child}
              color={color}
              depth={depth + 1}
              view={view}
              expanded={expanded}
              onToggleExpanded={onToggleExpanded}
              onSelectView={onSelectView}
            />
          ))}
        </div>
      )}
    </div>
  );
});

export function Sidebar({
  roots,
  itemCount,
  favoriteCount,
  view,
  expanded,
  onToggleExpanded,
  onSelectView,
  scanning,
  width,
  onResizeStart,
  onCollapseSidebar,
  onAddFolders,
  adding,
}: SidebarProps) {
  const { t } = useI18n();
  const [foldersOpen, setFoldersOpen] = useState(() => readBool('photelly.foldersOpen', true));

  const toggleFolders = () => {
    setFoldersOpen((value) => {
      writeBool('photelly.foldersOpen', !value);
      return !value;
    });
  };

  const scanInfo = scanning ? scanHeadline(scanning, t) : null;

  return (
    <aside className="sidebar" style={{ width }} aria-label={t('Library navigation')}>
      <div className="sidebar-top">
        <button
          type="button"
          className="hamburger-btn"
          onClick={onCollapseSidebar}
          aria-label={t('Collapse sidebar')}
          title={t('Collapse sidebar')}
        >
          <MenuIcon size={19} />
        </button>
      </div>

      <div className="sidebar-scroll">
        <nav className="side-nav" aria-label={t('Views')}>
          <button
            type="button"
            className={`nav-row ${view.type === 'all' ? 'active' : ''}`}
            onClick={() => onSelectView({ type: 'all' })}
            aria-current={view.type === 'all' ? 'page' : undefined}
          >
            <Images size={19} aria-hidden="true" />
            <span className="nav-label">{t('Gallery')}</span>
            <span className="nav-count">{formatNumber(itemCount)}</span>
          </button>
          <button
            type="button"
            className={`nav-row ${view.type === 'favorites' ? 'active' : ''}`}
            onClick={() => onSelectView({ type: 'favorites' })}
            aria-current={view.type === 'favorites' ? 'page' : undefined}
          >
            <Heart size={19} aria-hidden="true" />
            <span className="nav-label">{t('Favorites')}</span>
            {favoriteCount > 0 && <span className="nav-count">{formatNumber(favoriteCount)}</span>}
          </button>
        </nav>

        <div className="side-divider" />

        <section className="side-section" aria-label={t('Library')}>
          <div className="side-section-head">
            <button
              type="button"
              className="side-section-toggle"
              onClick={() => onSelectView({ type: 'all' })}
              aria-current={view.type === 'all' ? 'page' : undefined}
              title={t('Show all photos in your library')}
            >
              <Folder size={19} className="section-icon accent" aria-hidden="true" />
              <span className="section-label">{t('Library')}</span>
              {roots.length > 0 && <span className="section-count">{roots.length}</span>}
            </button>
            <button
              type="button"
              className={`section-chevron-btn ${foldersOpen ? 'open' : ''}`}
              onClick={toggleFolders}
              aria-expanded={foldersOpen}
              aria-label={foldersOpen ? t('Collapse') : t('Expand')}
              title={foldersOpen ? t('Collapse') : t('Expand')}
            >
              <ChevronRight size={15} className={`section-chevron ${foldersOpen ? 'open' : ''}`} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="side-add-btn"
              onClick={onAddFolders}
              disabled={adding}
              aria-label={t('Add folders')}
              title={t('Add folders')}
            >
              {adding ? <Loader2 size={16} className="spin" /> : <Plus size={17} />}
            </button>
          </div>

          {foldersOpen && (
            <div className="folder-tree" role="tree" aria-label={t('Folder sources')}>
              {roots.length === 0 ? (
                <div className="side-empty">
                  <p>{t('No folders yet.')}</p>
                  <button type="button" className="link-btn" onClick={onAddFolders} disabled={adding}>
                    <FolderPlus size={14} aria-hidden="true" />
                    {t('Add your first folder')}
                  </button>
                </div>
              ) : (
                roots.map((root) => (
                  <TreeItem
                    key={root.id}
                    node={root.tree}
                    color={rootColor(root.id).color}
                    depth={0}
                    view={view}
                    expanded={expanded}
                    onToggleExpanded={onToggleExpanded}
                    onSelectView={onSelectView}
                  />
                ))
              )}
            </div>
          )}
        </section>

      </div>

      {scanning && scanInfo && (
        <div className="sidebar-footer">
          <div className="library-card scanning-card" aria-live="polite">
            <div className="library-card-head">
              <span className="library-card-icon scanning">
                <Loader2 size={16} className="spin" aria-hidden="true" />
              </span>
              <div className="library-card-titles">
                <span className="library-card-title">{scanInfo.title}</span>
                <span className="library-card-sub">{scanInfo.detail}</span>
              </div>
            </div>
            <div
              className={`scan-bar ${scanInfo.percent === null ? 'indeterminate' : ''}`}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={scanInfo.percent ?? undefined}
            >
              <span style={scanInfo.percent === null ? undefined : { width: `${scanInfo.percent}%` }} />
            </div>
            <div className="scan-caption">{t('You can keep browsing while this runs.')}</div>
          </div>
        </div>
      )}

      <div
        className="sidebar-resizer"
        onPointerDown={onResizeStart}
        role="separator"
        aria-orientation="vertical"
        aria-label={t('Resize sidebar')}
      />
    </aside>
  );
}

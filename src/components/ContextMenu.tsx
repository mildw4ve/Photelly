import {
  Copy,
  ExternalLink,
  FolderInput,
  FolderOpen,
  FolderOutput,
  Image as ImageIcon,
  Info,
  Maximize2,
  Trash2,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MediaItem } from '../../shared/types';
import { formatNumber } from '../lib/format';
import { useI18n } from '../lib/i18n';

export interface ContextMenuRequest {
  x: number;
  y: number;
  ids: string[];
  source: 'grid' | 'viewer';
}

interface ContextMenuProps {
  menu: ContextMenuRequest | null;
  itemsById: ReadonlyMap<string, MediaItem>;
  onClose: () => void;
  onCopyImages: (ids: string[]) => void;
  onCopyFiles: (ids: string[]) => void;
  onCopyTo: (ids: string[]) => void;
  onMoveTo: (ids: string[]) => void;
  onProperties: (ids: string[]) => void;
  onDelete: (ids: string[]) => void;
  onOpenItem: (id: string) => void;
  onOpenDefault: (id: string) => void;
  onShowInFolder: (id: string) => void;
}

/**
 * Custom right-click menu for gallery cards and the photo viewer.
 * Copy image(s) copies bitmaps; Copy file(s) places real files on the Windows clipboard.
 */
export function ContextMenu({
  menu,
  itemsById,
  onClose,
  onCopyImages,
  onCopyFiles,
  onCopyTo,
  onMoveTo,
  onProperties,
  onDelete,
  onOpenItem,
  onOpenDefault,
  onShowInFolder,
}: ContextMenuProps) {
  const { t, tc } = useI18n();
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  const selected = useMemo(() => {
    if (!menu) return [];
    const resolved: MediaItem[] = [];
    for (const id of menu.ids) {
      const item = itemsById.get(id);
      if (item) resolved.push(item);
    }
    return resolved;
  }, [menu, itemsById]);

  const imageIds = useMemo(
    () => selected.filter((item) => item.kind === 'image').map((item) => item.id),
    [selected],
  );

  // Keep the menu inside the viewport, even when opened near the bottom or right edge.
  useLayoutEffect(() => {
    if (!menu) {
      setPosition(null);
      return;
    }
    const element = menuRef.current;
    const rect = element?.getBoundingClientRect();
    const width = rect?.width || 236;
    const height = rect?.height || 380;
    const left = Math.max(8, Math.min(menu.x, window.innerWidth - width - 8));
    const top = Math.max(8, Math.min(menu.y, window.innerHeight - height - 8));
    setPosition((previous) => (previous && previous.left === left && previous.top === top ? previous : { left, top }));
  }, [menu, selected.length]);

  // Close when the selection disappears (for example after a library change).
  useEffect(() => {
    if (menu && selected.length === 0) onClose();
  }, [menu, selected.length, onClose]);

  // Dismiss on outside pointerdown; handle Escape and arrow-key navigation before other listeners
  // (so Escape closes the menu without also closing the viewer behind it).
  useEffect(() => {
    if (!menu) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      const buttons = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? [])];
      if (buttons.length === 0) return;
      event.preventDefault();
      event.stopPropagation();
      const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
      let next = 0;
      if (event.key === 'End') next = buttons.length - 1;
      else if (event.key === 'ArrowDown') next = (current + 1 + buttons.length) % buttons.length;
      else if (event.key === 'ArrowUp') next = (current - 1 + buttons.length) % buttons.length;
      buttons[next]?.focus({ preventScroll: true });
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    const focusTimer = window.setTimeout(() => {
      menuRef.current?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus({ preventScroll: true });
    }, 0);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [menu, onClose]);

  if (!menu || selected.length === 0) return null;

  const single = selected.length === 1 ? selected[0] : null;
  const run = (action: () => void) => {
    onClose();
    action();
  };
  const heading = single ? single.name : t('{count} items selected', { count: formatNumber(selected.length) });

  return (
    <div
      ref={menuRef}
      className="context-menu"
      role="menu"
      aria-label={t('Item actions')}
      data-testid="context-menu"
      tabIndex={-1}
      style={{
        left: position?.left ?? menu.x,
        top: position?.top ?? menu.y,
        visibility: position ? 'visible' : 'hidden',
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="context-menu-heading" title={heading}>
        {heading}
      </div>

      {single && (
        <>
          {menu.source === 'grid' && (
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => run(() => onOpenItem(single.id))}
              data-action="open"
            >
              <Maximize2 size={15} aria-hidden="true" />
              <span>{t('Open')}</span>
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => run(() => onOpenDefault(single.id))}
            data-action="open-default"
          >
            <ExternalLink size={15} aria-hidden="true" />
            <span>{t('Open in default app')}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => run(() => onShowInFolder(single.id))}
            data-action="show-in-folder"
          >
            <FolderOpen size={15} aria-hidden="true" />
            <span>{t('Show in File Explorer')}</span>
          </button>
          <div className="context-menu-divider" role="separator" />
        </>
      )}

      {imageIds.length > 0 && (
        <button
          type="button"
          role="menuitem"
          className="menu-item"
          onClick={() => run(() => onCopyImages(imageIds))}
          data-action="copy-images"
        >
          <ImageIcon size={15} aria-hidden="true" />
          <span>{tc('copyImages', imageIds.length)}</span>
        </button>
      )}

      <button
        type="button"
        role="menuitem"
        className="menu-item"
        onClick={() => run(() => onCopyFiles(selected.map((item) => item.id)))}
        data-action="copy-files"
      >
        <Copy size={15} aria-hidden="true" />
        <span>{tc('copyFiles', selected.length)}</span>
      </button>

      <button
        type="button"
        role="menuitem"
        className="menu-item"
        onClick={() => run(() => onCopyTo(selected.map((item) => item.id)))}
        data-action="copy-to"
      >
        <FolderOutput size={15} aria-hidden="true" />
        <span>{t('Copy to…')}</span>
      </button>

      <button
        type="button"
        role="menuitem"
        className="menu-item"
        onClick={() => run(() => onMoveTo(selected.map((item) => item.id)))}
        data-action="move-to"
      >
        <FolderInput size={15} aria-hidden="true" />
        <span>{t('Move to…')}</span>
      </button>

      <div className="context-menu-divider" role="separator" />

      <button
        type="button"
        role="menuitem"
        className="menu-item"
        onClick={() => run(() => onProperties(selected.map((item) => item.id)))}
        data-action="properties"
      >
        <Info size={15} aria-hidden="true" />
        <span>{t('Properties')}</span>
      </button>

      <button
        type="button"
        role="menuitem"
        className="menu-item danger"
        onClick={() => run(() => onDelete(selected.map((item) => item.id)))}
        data-action="delete"
      >
        <Trash2 size={15} aria-hidden="true" />
        <span>{t('Delete')}</span>
        <kbd className="menu-shortcut" data-key="Del" aria-hidden="true" />
      </button>
    </div>
  );
}

import type { MediaItem } from '../../shared/types';
import { groupItems, type ItemGroup, type SortKey } from './filter';

export const GALLERY_GAP = 12;
export const GROUP_HEADER_HEIGHT = 50;
export const GROUP_SPACING = 16;
export const GALLERY_BOTTOM_SPACE = 44;
export const MIN_ASPECT = 0.42;
/** Cards never get wider than 3:2, so very wide panoramas are cropped to a calmer shape. */
export const MAX_ASPECT = 1.5;

export interface LayoutItem {
  item: MediaItem;
  x: number;
  width: number;
  height: number;
}

export interface HeaderNode {
  kind: 'header';
  key: string;
  top: number;
  height: number;
  label: string;
  count: number;
}

export interface RowNode {
  kind: 'row';
  key: string;
  top: number;
  height: number;
  items: LayoutItem[];
}

export type LayoutNode = HeaderNode | RowNode;

export interface GalleryLayout {
  nodes: LayoutNode[];
  totalHeight: number;
  width: number;
  targetRowHeight: number;
}

export interface BuildLayoutOptions {
  width: number;
  targetRowHeight: number;
  sort: SortKey;
  gap?: number;
}

export function aspectOf(item: Pick<MediaItem, 'width' | 'height'>): number {
  const width = item.width > 0 ? item.width : 4;
  const height = item.height > 0 ? item.height : 3;
  return Math.min(MAX_ASPECT, Math.max(MIN_ASPECT, width / height));
}

interface PendingRow {
  items: MediaItem[];
  aspects: number[];
  sumAspect: number;
}

/**
 * Gallery geometry is snapped to whole CSS pixels. Fractional card positions cause hairline
 * seams and shimmering edges while the virtualized grid scrolls, so every row, card and offset
 * is laid out on an integer pixel grid.
 */
function px(value: number): number {
  return Math.round(value);
}

function layoutGroup(
  group: ItemGroup,
  groupIndex: number,
  startTop: number,
  availableWidth: number,
  targetHeight: number,
  gap: number,
): { nodes: LayoutNode[]; nextTop: number } {
  const nodes: LayoutNode[] = [];
  let top = startTop;

  if (groupIndex > 0) top += GROUP_SPACING;
  if (group.label) {
    nodes.push({
      kind: 'header',
      key: `h:${group.key}`,
      top,
      height: GROUP_HEADER_HEIGHT,
      label: group.label,
      count: group.items.length,
    });
    top += GROUP_HEADER_HEIGHT;
  }

  let rowIndex = 0;
  let pending: PendingRow = { items: [], aspects: [], sumAspect: 0 };

  const pushFullRow = (row: PendingRow) => {
    const count = row.items.length;
    const usable = Math.max(60, availableWidth - gap * (count - 1));
    const idealHeight = usable / row.sumAspect;
    const rowHeight = Math.max(40, px(idealHeight));
    const items: LayoutItem[] = [];
    let used = 0;
    for (let i = 0; i < count; i++) {
      let width: number;
      if (i === count - 1) {
        // The last card absorbs rounding drift so the row ends exactly on the right edge.
        width = Math.max(1, usable - used);
      } else {
        const remainingCards = count - 1 - i;
        const maxWidth = Math.max(1, usable - used - remainingCards);
        width = Math.min(maxWidth, Math.max(1, px(row.aspects[i] * idealHeight)));
      }
      const x = used + i * gap;
      items.push({ item: row.items[i], x, width, height: rowHeight });
      used += width;
    }
    nodes.push({ kind: 'row', key: `r:${group.key}:${rowIndex++}`, top, height: rowHeight, items });
    top += rowHeight + gap;
  };

  for (const item of group.items) {
    const aspect = aspectOf(item);
    pending.items.push(item);
    pending.aspects.push(aspect);
    pending.sumAspect += aspect;

    const count = pending.items.length;
    const usable = availableWidth - gap * (count - 1);
    const projectedHeight = usable / pending.sumAspect;
    if (projectedHeight <= targetHeight) {
      pushFullRow(pending);
      pending = { items: [], aspects: [], sumAspect: 0 };
    }
  }

  if (pending.items.length > 0) {
    const count = pending.items.length;
    const usable = Math.max(60, availableWidth - gap * (count - 1));
    const justified = usable / pending.sumAspect;
    // Last rows are capped by 1.35× the target height so they do not tower over full rows.
    const height = Math.max(88, px(Math.min(targetHeight * 1.35, justified)));
    const items: LayoutItem[] = [];
    let x = 0;
    for (let i = 0; i < count; i++) {
      const raw = px(pending.aspects[i] * height);
      const width = Math.min(raw, Math.max(0, availableWidth - x));
      items.push({ item: pending.items[i], x, width, height });
      x += width + gap;
    }
    nodes.push({
      kind: 'row',
      key: `r:${group.key}:${rowIndex++}`,
      top,
      height,
      items,
    });
    top += height + gap;
  }

  return { nodes, nextTop: top };
}

export function buildGalleryLayout(items: MediaItem[], options: BuildLayoutOptions): GalleryLayout {
  const width = Math.max(0, Math.floor(options.width));
  const targetRowHeight = Math.max(96, Math.min(420, options.targetRowHeight));
  const gap = options.gap ?? GALLERY_GAP;
  if (width < 120 || items.length === 0) {
    return { nodes: [], totalHeight: 0, width, targetRowHeight };
  }

  const groups = groupItems(items, options.sort);
  const nodes: LayoutNode[] = [];
  let top = 0;
  for (let i = 0; i < groups.length; i++) {
    const result = layoutGroup(groups[i], i, top, width, targetRowHeight, gap);
    nodes.push(...result.nodes);
    top = result.nextTop;
  }

  const lastNode = nodes[nodes.length - 1];
  const contentBottom = lastNode ? lastNode.top + lastNode.height : 0;
  const totalHeight = Math.max(0, contentBottom + GALLERY_BOTTOM_SPACE);
  return { nodes, totalHeight, width, targetRowHeight };
}

/** Binary search for the first node that intersects the vertical window [start, end]. */
export function visibleNodeRange(
  nodes: LayoutNode[],
  scrollTop: number,
  viewportHeight: number,
  overscan = 420,
): { start: number; end: number } {
  if (nodes.length === 0) return { start: 0, end: 0 };
  const startPx = Math.max(0, scrollTop - overscan);
  const endPx = scrollTop + Math.max(0, viewportHeight) + overscan;

  let lo = 0;
  let hi = nodes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const node = nodes[mid];
    if (node.top + node.height < startPx) lo = mid + 1;
    else hi = mid;
  }
  const start = lo;

  lo = start;
  hi = nodes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (nodes[mid].top <= endPx) lo = mid + 1;
    else hi = mid;
  }
  return { start, end: lo };
}

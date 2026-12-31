import type { MediaItem } from '../../shared/types';
import { formatMonthYear, monthKey } from './format';
import { translateCurrent } from './i18n';

export type View = { type: 'all' } | { type: 'favorites' } | { type: 'folder'; path: string };

export type SortKey = 'newest' | 'oldest' | 'name-asc' | 'name-desc' | 'largest';

export interface FilterState {
  kind: 'all' | 'image' | 'video';
  favoritesOnly: boolean;
}

export const DEFAULT_FILTERS: FilterState = { kind: 'all', favoritesOnly: false };

export const SORT_OPTIONS: Array<{ key: SortKey; label: string }> = [
  { key: 'newest', label: 'Newest first' },
  { key: 'oldest', label: 'Oldest first' },
  { key: 'name-asc', label: 'Name (A–Z)' },
  { key: 'name-desc', label: 'Name (Z–A)' },
  { key: 'largest', label: 'Largest first' },
];

export function isDateSort(sort: SortKey): boolean {
  return sort === 'newest' || sort === 'oldest';
}

export function pathKey(input: string): string {
  // Folder filters are computed on the renderer; Windows paths are case-insensitive.
  return input.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
}

export function isInsideFolder(filePath: string, folderPath: string): boolean {
  const file = pathKey(filePath);
  const folder = pathKey(folderPath);
  if (file === folder) return true;
  return file.startsWith(`${folder}\\`);
}

export function matchesView(item: MediaItem, view: View, favorites: ReadonlySet<string>): boolean {
  if (view.type === 'all') return true;
  if (view.type === 'favorites') return favorites.has(item.id);
  return isInsideFolder(item.path, view.path);
}

export interface SearchIndexEntry {
  id: string;
  haystack: string;
}

/**
 * Precomputed lowercase search text per item. Building this once per library change keeps
 * keystroke-time filtering cheap even for very large libraries.
 */
export function buildSearchIndex(items: MediaItem[]): Map<string, string> {
  const index = new Map<string, string>();
  for (const item of items) {
    const month = formatMonthYear(item.mtimeMs).toLowerCase();
    const key = monthKey(item.mtimeMs);
    const kind = item.kind === 'video' ? translateCurrent('Video') : translateCurrent('Photo');
    index.set(
      item.id,
      `${item.name} ${item.folderPath} ${item.ext} ${month} ${key} ${kind} ${item.kind}`.toLowerCase(),
    );
  }
  return index;
}

export function tokenizeQuery(query: string): string[] {
  return query.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

export function applyFilters(
  items: MediaItem[],
  options: {
    view: View;
    favorites: ReadonlySet<string>;
    query: string;
    filters: FilterState;
    sort: SortKey;
    searchIndex: ReadonlyMap<string, string>;
  },
): MediaItem[] {
  const { view, favorites, filters, sort, searchIndex } = options;
  const tokens = tokenizeQuery(options.query);
  const result: MediaItem[] = [];

  for (const item of items) {
    if (!matchesView(item, view, favorites)) continue;
    if (filters.kind !== 'all' && item.kind !== filters.kind) continue;
    if (filters.favoritesOnly && !favorites.has(item.id)) continue;
    if (tokens.length > 0) {
      const haystack = searchIndex.get(item.id) ?? `${item.name} ${item.folderPath}`.toLowerCase();
      let allMatch = true;
      for (const token of tokens) {
        if (!haystack.includes(token)) {
          allMatch = false;
          break;
        }
      }
      if (!allMatch) continue;
    }
    result.push(item);
  }

  result.sort((a, b) => compareItems(a, b, sort));
  return result;
}

export function compareItems(a: MediaItem, b: MediaItem, sort: SortKey): number {
  switch (sort) {
    case 'newest':
      return b.mtimeMs - a.mtimeMs || a.name.localeCompare(b.name);
    case 'oldest':
      return a.mtimeMs - b.mtimeMs || a.name.localeCompare(b.name);
    case 'name-asc':
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }) || b.mtimeMs - a.mtimeMs;
    case 'name-desc':
      return b.name.localeCompare(a.name, undefined, { sensitivity: 'base', numeric: true }) || b.mtimeMs - a.mtimeMs;
    case 'largest':
      return b.size - a.size || b.mtimeMs - a.mtimeMs;
  }
}

export interface ItemGroup {
  key: string;
  label: string | null;
  items: MediaItem[];
}

/** date sorts group by month; other sorts produce one ungrouped list. */
export function groupItems(items: MediaItem[], sort: SortKey): ItemGroup[] {
  if (!isDateSort(sort)) {
    return items.length > 0 ? [{ key: 'all', label: null, items }] : [];
  }
  const groups: ItemGroup[] = [];
  let current: ItemGroup | null = null;
  for (const item of items) {
    const key = monthKey(item.mtimeMs);
    if (!current || current.key !== key) {
      current = { key, label: formatMonthYear(item.mtimeMs), items: [] };
      groups.push(current);
    }
    current.items.push(item);
  }
  return groups;
}

export function countFiltersActive(filters: FilterState): number {
  return (filters.kind !== 'all' ? 1 : 0) + (filters.favoritesOnly ? 1 : 0);
}

export function describeSort(sort: SortKey): string {
  return SORT_OPTIONS.find((option) => option.key === sort)?.label ?? 'Newest first';
}

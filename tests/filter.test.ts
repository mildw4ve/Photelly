import { describe, expect, it } from 'vitest';
import type { MediaItem } from '../shared/types';
import {
  DEFAULT_FILTERS,
  applyFilters,
  buildSearchIndex,
  compareItems,
  countFiltersActive,
  groupItems,
  isInsideFolder,
  matchesView,
  pathKey,
  tokenizeQuery,
  type SortKey,
} from '../src/lib/filter';

function item(overrides: Partial<MediaItem> & { id: string }): MediaItem {
  return {
    path: `C:\\Library\\Pictures\\${overrides.id}.jpg`,
    rootId: 'root-pictures',
    folderPath: 'C:\\Library\\Pictures',
    name: `${overrides.id}.jpg`,
    ext: '.jpg',
    kind: 'image',
    size: 1_000,
    mtimeMs: new Date('2026-12-10T12:00:00').getTime(),
    width: 1600,
    height: 1000,
    addedAt: 1,
    ...overrides,
  };
}

const items: MediaItem[] = [
  item({
    id: 'alpha',
    path: 'C:\\Library\\Vacation photos\\Canada\\Lake Louise.jpg',
    folderPath: 'C:\\Library\\Vacation photos\\Canada',
    name: 'Lake Louise.jpg',
    size: 5_000,
    mtimeMs: new Date('2026-10-14T10:00:00').getTime(),
  }),
  item({
    id: 'beta',
    path: 'C:\\Library\\Vacation photos\\Italy\\Trastevere.jpg',
    folderPath: 'C:\\Library\\Vacation photos\\Italy',
    name: 'Trastevere.jpg',
    size: 3_000,
    mtimeMs: new Date('2026-09-21T10:00:00').getTime(),
    rootId: 'root-vacation',
  }),
  item({
    id: 'gamma',
    path: 'C:\\Library\\Family photos\\clips\\party.mp4',
    folderPath: 'C:\\Library\\Family photos\\clips',
    name: 'party.mp4',
    ext: '.mp4',
    kind: 'video',
    size: 9_000,
    mtimeMs: new Date('2026-12-04T19:00:00').getTime(),
    rootId: 'root-family',
  }),
  item({
    id: 'delta',
    path: 'C:\\Library\\Pictures\\alpha.jpg',
    folderPath: 'C:\\Library\\Pictures',
    name: 'alpha.jpg',
    size: 1_000,
    mtimeMs: new Date('2026-12-20T10:00:00').getTime(),
  }),
];

const favorites = new Set(['alpha', 'gamma']);
const searchIndex = buildSearchIndex(items);

function select(overrides: Partial<Parameters<typeof applyFilters>[1]> = {}): string[] {
  return applyFilters(items, {
    view: { type: 'all' },
    favorites,
    query: '',
    filters: DEFAULT_FILTERS,
    sort: 'newest',
    searchIndex,
    ...overrides,
  }).map((entry) => entry.id);
}

describe('path filters', () => {
  it('normalizes slashes, trailing separators and case', () => {
    expect(pathKey('C:/Library/Vacation photos/')).toBe('c:\\library\\vacation photos');
  });

  it('matches a folder and all of its descendants but not sibling prefix names', () => {
    expect(isInsideFolder('C:\\Library\\Vacation photos\\Canada\\a.jpg', 'C:\\Library\\Vacation photos')).toBe(true);
    expect(isInsideFolder('C:\\Library\\Vacation photos\\a.jpg', 'c:/library/vacation photos/')).toBe(true);
    expect(isInsideFolder('C:\\Library\\Vacation photos 2\\a.jpg', 'C:\\Library\\Vacation photos')).toBe(false);
    expect(isInsideFolder('C:\\Library\\Vacation photos\\a.jpg', 'C:\\Library')).toBe(true);
  });

  it('scopes views to all, favorites, or a folder subtree', () => {
    expect(matchesView(items[0], { type: 'all' }, favorites)).toBe(true);
    expect(matchesView(items[0], { type: 'favorites' }, favorites)).toBe(true);
    expect(matchesView(items[1], { type: 'favorites' }, favorites)).toBe(false);
    expect(matchesView(items[1], { type: 'folder', path: 'C:\\Library\\Vacation photos' }, favorites)).toBe(true);
    expect(matchesView(items[3], { type: 'folder', path: 'C:\\Library\\Vacation photos' }, favorites)).toBe(false);
  });
});

describe('applyFilters', () => {
  it('sorts newest first by default', () => {
    expect(select()).toEqual(['delta', 'gamma', 'alpha', 'beta']);
  });

  it('sorts oldest first, by name both ways, and largest first', () => {
    expect(select({ sort: 'oldest' })).toEqual(['beta', 'alpha', 'gamma', 'delta']);
    expect(select({ sort: 'name-asc' })).toEqual(['delta', 'alpha', 'gamma', 'beta']);
    expect(select({ sort: 'name-desc' })).toEqual(['beta', 'gamma', 'alpha', 'delta']);
    expect(select({ sort: 'largest' })).toEqual(['gamma', 'alpha', 'beta', 'delta']);
  });

  it('filters by folder subtree within a selected root', () => {
    expect(select({ view: { type: 'folder', path: 'C:\\Library\\Vacation photos\\Canada' } })).toEqual(['alpha']);
    expect(select({ view: { type: 'folder', path: 'C:\\Library\\Vacation photos' } })).toEqual(['alpha', 'beta']);
    expect(select({ view: { type: 'favorites' } })).toEqual(['gamma', 'alpha']);
  });

  it('filters by media kind', () => {
    expect(select({ filters: { kind: 'video', favoritesOnly: false } })).toEqual(['gamma']);
    expect(select({ filters: { kind: 'image', favoritesOnly: false } })).toEqual(['delta', 'alpha', 'beta']);
  });

  it('combines favorites-only with other filters', () => {
    expect(select({ filters: { kind: 'all', favoritesOnly: true } })).toEqual(['gamma', 'alpha']);
    expect(
      select({
        view: { type: 'folder', path: 'C:\\Library\\Vacation photos' },
        filters: { kind: 'all', favoritesOnly: true },
      }),
    ).toEqual(['alpha']);
  });

  it('matches search tokens across file name, folder path, month name and kind', () => {
    expect(select({ query: 'louise' })).toEqual(['alpha']);
    expect(select({ query: 'canada lake' })).toEqual(['alpha']);
    expect(select({ query: 'vacation' })).toEqual(['alpha', 'beta']);
    expect(select({ query: 'december' })).toEqual(['delta', 'gamma']);
    expect(select({ query: 'video' })).toEqual(['gamma']);
    expect(select({ query: 'C:\\Library\\Pictures' })).toEqual(['delta']);
    expect(select({ query: 'october alps' })).toEqual([]);
  });

  it('scopes search to the active view', () => {
    expect(select({ view: { type: 'folder', path: 'C:\\Library\\Family photos' }, query: 'alpha' })).toEqual([]);
    expect(select({ view: { type: 'favorites' }, query: 'trastevere' })).toEqual([]);
    expect(select({ view: { type: 'favorites' }, query: 'canada' })).toEqual(['alpha']);
  });

  it('treats empty whitespace queries as no query', () => {
    expect(select({ query: '   ' })).toEqual(['delta', 'gamma', 'alpha', 'beta']);
    expect(tokenizeQuery('  lake   CANADA ')).toEqual(['lake', 'canada']);
  });
});

describe('grouping and helpers', () => {
  it('groups date sorts by month in sorted order and leaves other sorts ungrouped', () => {
    const groups = groupItems(
      applyFilters(items, {
        view: { type: 'all' },
        favorites,
        query: '',
        filters: DEFAULT_FILTERS,
        sort: 'newest',
        searchIndex,
      }),
      'newest',
    );
    expect(groups.map((group) => [group.key, group.label, group.items.map((entry) => entry.id)])).toEqual([
      ['2026-12', 'December 2026', ['delta', 'gamma']],
      ['2026-10', 'October 2026', ['alpha']],
      ['2026-09', 'September 2026', ['beta']],
    ]);

    const ungrouped = groupItems(items, 'largest');
    expect(ungrouped).toHaveLength(1);
    expect(ungrouped[0].label).toBeNull();
    expect(groupItems([], 'newest')).toEqual([]);
  });

  it('counts active filters', () => {
    expect(countFiltersActive(DEFAULT_FILTERS)).toBe(0);
    expect(countFiltersActive({ kind: 'video', favoritesOnly: true })).toBe(2);
  });

  it('compares timestamps and breaks ties deterministically', () => {
    const a = item({ id: 'a', name: 'a.jpg', mtimeMs: 100, size: 5 });
    const b = item({ id: 'b', name: 'b.jpg', mtimeMs: 100, size: 5 });
    for (const sort of ['newest', 'oldest', 'name-asc', 'name-desc', 'largest'] as SortKey[]) {
      expect(compareItems(a, a, sort)).toBe(0);
      const forward = Math.sign(compareItems(a, b, sort));
      const backward = Math.sign(compareItems(b, a, sort));
      expect(forward).toBe(-backward || 0);
    }
  });
});

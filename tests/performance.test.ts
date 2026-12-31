import { describe, expect, it } from 'vitest';
import type { MediaItem } from '../shared/types';
import { applyFilters, buildSearchIndex, DEFAULT_FILTERS } from '../src/lib/filter';
import { buildGalleryLayout, visibleNodeRange } from '../src/lib/layout';

function makeLibrary(count: number): MediaItem[] {
  const items: MediaItem[] = [];
  const dims = [
    [1800, 1200],
    [1200, 1800],
    [1920, 1080],
    [1400, 1400],
    [2400, 900],
    [1000, 1500],
  ];
  const folders = ['Canada', 'Italy', 'Sweden', 'Iceland', 'Norway', 'Japan', 'Portugal', 'Chile'];
  for (let i = 0; i < count; i++) {
    const [width, height] = dims[i % dims.length];
    const folder = folders[i % folders.length];
    const month = i % 24;
    const mtimeMs = new Date(2026 - Math.floor(month / 12), 11 - (month % 12), 1 + (i % 27), i % 24).getTime();
    const suffix = i % 5 === 0 ? ' beach' : '';
    items.push({
      id: `bench-${i.toString(36)}`,
      path: `C:\\Library\\Vacation photos\\${folder}\\trip-${String(i).padStart(6, '0')}${suffix}.jpg`,
      rootId: 'root-vacation',
      folderPath: `C:\\Library\\Vacation photos\\${folder}`,
      name: `trip-${String(i).padStart(6, '0')}${suffix}.jpg`,
      ext: '.jpg',
      kind: i % 11 === 0 ? 'video' : 'image',
      size: 400_000 + ((i * 7919) % 6_000_000),
      mtimeMs,
      width,
      height,
      addedAt: 1,
    });
  }
  return items;
}

describe('20,000-item library performance budget', () => {
  it('indexes, searches, sorts, lays out and slices visible rows within interactive budgets', () => {
    const items = makeLibrary(20_000);

    const t0 = performance.now();
    const searchIndex = buildSearchIndex(items);
    const t1 = performance.now();

    const filtered = applyFilters(items, {
      view: { type: 'all' },
      favorites: new Set<string>(),
      query: 'beach canada',
      filters: DEFAULT_FILTERS,
      sort: 'newest',
      searchIndex,
    });
    const t2 = performance.now();

    const layout = buildGalleryLayout(filtered, { width: 1400, targetRowHeight: 206, sort: 'newest' });
    const t3 = performance.now();

    const range = visibleNodeRange(layout.nodes, 1800, 900, 480);
    const t4 = performance.now();

    const indexMs = t1 - t0;
    const filterMs = t2 - t1;
    const layoutMs = t3 - t2;
    const sliceMs = t4 - t3;
    console.log(
      `[perf] 20k items · index ${indexMs.toFixed(1)}ms · filter+sort ${filterMs.toFixed(1)}ms · layout ${layoutMs.toFixed(1)}ms · visible slice ${sliceMs.toFixed(2)}ms`,
    );

    expect(searchIndex.size).toBe(20_000);
    expect(filtered.length).toBeGreaterThan(150);
    expect(layout.nodes.length).toBeGreaterThan(5);
    expect(range.end).toBeGreaterThan(range.start);

    // Generous CI-safe ceilings; typical results are well below these.
    expect(indexMs).toBeLessThan(800);
    expect(filterMs).toBeLessThan(800);
    expect(layoutMs).toBeLessThan(1200);
    expect(sliceMs).toBeLessThan(50);
  });

  it('lays out a full sorted 20,000-item library in one pass', () => {
    const items = makeLibrary(20_000);
    const searchIndex = buildSearchIndex(items);
    // buildGalleryLayout expects the sorted output of applyFilters (date groups rely on contiguous months).
    const sorted = applyFilters(items, {
      view: { type: 'all' },
      favorites: new Set<string>(),
      query: '',
      filters: DEFAULT_FILTERS,
      sort: 'newest',
      searchIndex,
    });
    const t0 = performance.now();
    const layout = buildGalleryLayout(sorted, { width: 1400, targetRowHeight: 206, sort: 'newest' });
    const elapsed = performance.now() - t0;
    const headers = layout.nodes.filter((node) => node.kind === 'header').length;
    const rows = layout.nodes.length - headers;
    console.log(
      `[perf] 20k items · full justified layout ${elapsed.toFixed(1)}ms · ${rows} rows + ${headers} month headers · ${Math.round(layout.totalHeight)}px tall`,
    );
    expect(headers).toBe(24);
    expect(rows).toBeGreaterThan(3_000);
    expect(layout.totalHeight).toBeGreaterThan(500_000);
    expect(elapsed).toBeLessThan(1500);
  });
});

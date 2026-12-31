import { describe, expect, it } from 'vitest';
import type { MediaItem } from '../shared/types';
import { buildGalleryLayout, visibleNodeRange, type RowNode } from '../src/lib/layout';

function makeItem(overrides: Partial<MediaItem> & { id: string }): MediaItem {
  return {
    path: `C:\\Photos\\${overrides.id}.jpg`,
    rootId: 'root-1',
    folderPath: 'C:\\Photos',
    name: `${overrides.id}.jpg`,
    ext: '.jpg',
    kind: 'image',
    size: 1_000_000,
    mtimeMs: new Date('2026-12-15T12:00:00').getTime(),
    width: 1600,
    height: 1000,
    addedAt: 1,
    ...overrides,
  };
}

describe('buildGalleryLayout', () => {
  it('returns an empty layout for zero items or zero width', () => {
    const opts = { width: 1000, targetRowHeight: 200, sort: 'newest' as const };
    expect(buildGalleryLayout([], opts).nodes).toHaveLength(0);
    expect(buildGalleryLayout([makeItem({ id: 'a' })], { ...opts, width: 0 }).totalHeight).toBe(0);
  });

  it('justifies full rows to the available width with the configured gap', () => {
    const items = Array.from({ length: 8 }, (_, index) =>
      makeItem({
        id: `p${index}`,
        width: index % 2 === 0 ? 1600 : 1000,
        height: index % 2 === 0 ? 1000 : 1500,
      }),
    );
    const layout = buildGalleryLayout(items, { width: 1000, targetRowHeight: 200, sort: 'newest' });
    const rows = layout.nodes.filter((node): node is RowNode => node.kind === 'row');
    expect(rows.length).toBeGreaterThanOrEqual(2);

    // Every row except the last in its group should fill the full width exactly.
    for (let i = 0; i < rows.length - 1; i++) {
      const row = rows[i];
      const last = row.items[row.items.length - 1];
      expect(last.x + last.width).toBeCloseTo(1000, 1);
      for (const item of row.items) expect(item.height).toBeCloseTo(row.height, 0);
    }
  });

  it('widths stay proportional to aspect ratios on full rows', () => {
    const items = [
      makeItem({ id: 'wide', width: 1500, height: 1000 }),
      makeItem({ id: 'square', width: 1000, height: 1000 }),
      makeItem({ id: 'tall', width: 1000, height: 1500 }),
      makeItem({ id: 'wide2', width: 1350, height: 1000 }),
    ];
    const layout = buildGalleryLayout(items, { width: 700, targetRowHeight: 200, sort: 'newest' });
    const firstRow = layout.nodes.find((node): node is RowNode => node.kind === 'row')!;
    expect(firstRow.items.length).toBeGreaterThanOrEqual(2);
    for (const entry of firstRow.items) {
      expect(entry.width / entry.height).toBeCloseTo(entry.item.width / entry.item.height, 1);
    }
  });

  it('caps the last row so a single portrait is not blown up', () => {
    const portrait = makeItem({ id: 'portrait', width: 1000, height: 1500 });
    const layout = buildGalleryLayout([portrait], { width: 1200, targetRowHeight: 200, sort: 'name-asc' });
    const row = layout.nodes[0] as RowNode;
    expect(row.height).toBeLessThanOrEqual(200 * 1.35 + 0.5);
    expect(row.items[0].width).toBeLessThan(200);
    expect(row.items[0].x).toBe(0);
  });

  it('caps wide panoramas at a 3:2 card shape', () => {
    const wide = makeItem({ id: 'wide', width: 2400, height: 800 }); // aspect clamped to 1.5
    const layout = buildGalleryLayout([wide], { width: 600, targetRowHeight: 220, sort: 'newest' });
    const row = layout.nodes.find((node): node is RowNode => node.kind === 'row')!;
    expect(row.items[0].width / row.items[0].height).toBeCloseTo(1.5, 1);
    expect(row.height).toBeLessThanOrEqual(220 * 1.35 + 0.5);
    expect(row.items[0].width).toBeLessThan(600);
  });

  it('allows large row heights up to the new density ceiling', () => {
    const items = Array.from({ length: 6 }, (_, index) =>
      makeItem({ id: `large-${index}`, width: 1500, height: 1000, mtimeMs: new Date(2026, 11, 10 + index).getTime() }),
    );
    const layout = buildGalleryLayout(items, { width: 1212, targetRowHeight: 400, sort: 'name-asc' });
    const row = layout.nodes.find((node): node is RowNode => node.kind === 'row')!;
    expect(row.height).toBe(400);
  });

  it('groups date sorts by month with headers and orders groups newest first', () => {
    const dec = makeItem({ id: 'dec', mtimeMs: new Date('2026-12-20T10:00:00').getTime() });
    const nov = makeItem({ id: 'nov', mtimeMs: new Date('2026-11-02T10:00:00').getTime() });
    const dec2 = makeItem({ id: 'dec2', mtimeMs: new Date('2026-12-01T10:00:00').getTime() });
    // Layout expects items already sorted, as provided by applyFilters.
    const layout = buildGalleryLayout([dec, dec2, nov], { width: 900, targetRowHeight: 220, sort: 'newest' });
    const headers = layout.nodes.filter((node) => node.kind === 'header');
    expect(headers.map((header) => (header.kind === 'header' ? header.label : ''))).toEqual(['December 2026', 'November 2026']);
  });

  it('does not add date headers for name or size sorts', () => {
    const items = [
      makeItem({ id: 'a', mtimeMs: new Date('2026-11-02T10:00:00').getTime() }),
      makeItem({ id: 'b', mtimeMs: new Date('2026-12-20T10:00:00').getTime() }),
    ];
    const layout = buildGalleryLayout(items, { width: 900, targetRowHeight: 220, sort: 'name-asc' });
    expect(layout.nodes.some((node) => node.kind === 'header')).toBe(false);
    const row = layout.nodes.find((node): node is RowNode => node.kind === 'row')!;
    expect(row.items.map((entry) => entry.item.id)).toEqual(['a', 'b']);
  });

  it('places rows without vertical overlap and reports a total height covering the last row', () => {
    const items = Array.from({ length: 30 }, (_, index) =>
      makeItem({
        id: `i${index}`,
        width: 1200 + (index % 5) * 300,
        height: 900 + (index % 3) * 400,
        mtimeMs: new Date(2026, 11 - (index % 3), 1 + (index % 20)).getTime(),
      }),
    );
    const layout = buildGalleryLayout(items, { width: 1100, targetRowHeight: 206, sort: 'newest' });
    let previousBottom = -1;
    for (const node of layout.nodes) {
      expect(node.top).toBeGreaterThanOrEqual(previousBottom);
      previousBottom = node.top + node.height;
    }
    expect(layout.totalHeight).toBeGreaterThan(previousBottom);
    const allRowItems = layout.nodes.filter((node): node is RowNode => node.kind === 'row').flatMap((row) => row.items);
    expect(allRowItems).toHaveLength(30);
  });

  it('snaps every row, card position, width and height to whole pixels for jitter-free scrolling', () => {
    const items = Array.from({ length: 24 }, (_, index) =>
      makeItem({
        id: `pix${index}`,
        width: 1000 + ((index * 317) % 1400),
        height: 900 + ((index * 211) % 1100),
      }),
    );
    const layout = buildGalleryLayout(items, { width: 1073, targetRowHeight: 207, sort: 'newest' });
    for (const node of layout.nodes) {
      expect(Number.isInteger(node.top)).toBe(true);
      expect(Number.isInteger(node.height)).toBe(true);
      if (node.kind === 'row') {
        for (const entry of node.items) {
          expect(Number.isInteger(entry.x)).toBe(true);
          expect(Number.isInteger(entry.width)).toBe(true);
          expect(Number.isInteger(entry.height)).toBe(true);
        }
      }
    }
    expect(Number.isInteger(layout.totalHeight)).toBe(true);
  });

  it('changes row heights when density changes', () => {
    const items = Array.from({ length: 10 }, (_, index) =>
      makeItem({ id: `d${index}`, width: 1600, height: 1100 }),
    );
    const compact = buildGalleryLayout(items, { width: 1000, targetRowHeight: 150, sort: 'newest' });
    const large = buildGalleryLayout(items, { width: 1000, targetRowHeight: 280, sort: 'newest' });
    const compactRow = compact.nodes.find((node): node is RowNode => node.kind === 'row')!;
    const largeRow = large.nodes.find((node): node is RowNode => node.kind === 'row')!;
    expect(largeRow.height).toBeGreaterThan(compactRow.height);
    // Larger thumbnails fit fewer photos per row, so the same items produce more rows.
    expect(compact.nodes.filter((node) => node.kind === 'row').length).toBeLessThanOrEqual(
      large.nodes.filter((node) => node.kind === 'row').length,
    );
  });
});

describe('visibleNodeRange', () => {
  it('returns the slice intersecting the viewport with overscan', () => {
    const items = Array.from({ length: 40 }, (_, index) => makeItem({ id: `v${index}` }));
    const layout = buildGalleryLayout(items, { width: 1000, targetRowHeight: 200, sort: 'newest' });
    expect(visibleNodeRange([], 0, 500)).toEqual({ start: 0, end: 0 });

    const first = visibleNodeRange(layout.nodes, 0, 500, 0);
    expect(first.start).toBe(0);
    expect(first.end).toBeLessThan(layout.nodes.length);

    const middleTop = layout.nodes[Math.floor(layout.nodes.length / 2)].top;
    const middle = visibleNodeRange(layout.nodes, middleTop, 500, 0);
    expect(middle.start).toBeGreaterThan(0);
    expect(middle.start).toBeLessThanOrEqual(Math.floor(layout.nodes.length / 2));

    const bottom = visibleNodeRange(layout.nodes, layout.totalHeight, 500, 0);
    expect(bottom.end).toBe(layout.nodes.length);
  });

  it('handles an overscan window larger than the content', () => {
    const items = [makeItem({ id: 'only' })];
    const layout = buildGalleryLayout(items, { width: 800, targetRowHeight: 200, sort: 'newest' });
    expect(visibleNodeRange(layout.nodes, 0, 600, 2000)).toEqual({ start: 0, end: layout.nodes.length });
  });
});

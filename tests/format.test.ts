import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  formatDateTime,
  formatDisplayPath,
  formatLongDate,
  formatMonthYear,
  formatNumber,
  formatShortDate,
  monthKey,
  pluralize,
} from '../src/lib/format';
import { clampDensity, densityLabel, densityPresetKey } from '../src/lib/density';
import { aspectOf } from '../src/lib/layout';
import { clamp, isSupportedMedia, naturalCompare, pathKey } from '../electron/util';

describe('format helpers', () => {
  it('formats numbers and plurals', () => {
    expect(formatNumber(7135)).toBe('7,135');
    expect(pluralize(0, 'photo')).toBe('0 photos');
    expect(pluralize(1, 'photo')).toBe('1 photo');
    expect(pluralize(2, 'folder')).toBe('2 folders');
    expect(pluralize(2, 'match', 'matches')).toBe('2 matches');
  });

  it('formats byte sizes with sensible precision', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(10 * 1024 * 1024)).toBe('10 MB');
    expect(formatBytes(2.25 * 1024 ** 3)).toBe('2.25 GB');
    expect(formatBytes(120 * 1024 ** 3)).toBe('120 GB');
    expect(formatBytes(1024 ** 4)).toBe('1 TB');
  });

  it('formats month, short and long dates from local time', () => {
    const stamp = new Date(2026, 11, 30, 14, 5).getTime(); // Dec 30, 2026 2:05 PM local
    expect(formatMonthYear(stamp)).toBe('December 2026');
    expect(formatShortDate(stamp)).toBe('Dec 30, 2026');
    expect(formatLongDate(stamp)).toBe('December 30, 2026');
    expect(formatDateTime(stamp)).toBe('December 30, 2026 at 2:05 PM');
    expect(monthKey(stamp)).toBe('2026-12');
    expect(monthKey(new Date(2026, 0, 9).getTime())).toBe('2026-01');
  });

  it('shortens long paths while keeping the trailing folders', () => {
    const short = 'C:\\Photos\\Trip';
    expect(formatDisplayPath(short)).toBe(short);
    const long = 'C:\\Users\\someone\\Pictures\\Family photos\\Vacation photos\\Canada\\2026';
    const shortened = formatDisplayPath(long, 32);
    expect(shortened.length).toBeLessThanOrEqual(36);
    expect(shortened).toContain('Canada\\2026');
    expect(shortened.startsWith('C:')).toBe(true);
  });
});

describe('density helpers', () => {
  it('clamps values to the allowed row height range', () => {
    expect(clampDensity(undefined as unknown as number)).toBe(206);
    expect(clampDensity(20)).toBe(140);
    expect(clampDensity(999)).toBe(400);
    expect(clampDensity(205.6)).toBe(206);
    expect(clampDensity(360)).toBe(360);
  });

  it('maps row heights to labels and preset keys', () => {
    expect(densityPresetKey(150)).toBe('compact');
    expect(densityPresetKey(206)).toBe('comfortable');
    expect(densityPresetKey(280)).toBe('large');
    expect(densityPresetKey(400)).toBe('large');
    expect(densityLabel(280)).toBe('Large');
    expect(densityLabel(400)).toBe('Large');
  });
});

describe('shared layout and scanner utility rules', () => {
  it('clamps image aspect ratios so extreme panoramas do not wreck rows', () => {
    expect(aspectOf({ width: 1200, height: 1000 })).toBeCloseTo(1.2);
    expect(aspectOf({ width: 1600, height: 1000 })).toBe(1.5);
    expect(aspectOf({ width: 10000, height: 1000 })).toBe(1.5);
    expect(aspectOf({ width: 300, height: 3000 })).toBe(0.42);
    expect(aspectOf({ width: 0, height: 0 })).toBeCloseTo(4 / 3);
  });

  it('recognizes supported image and video extensions case-insensitively', () => {
    expect(isSupportedMedia('Photo.JPG', false)).toBe('image');
    expect(isSupportedMedia('scan.TIFF', true)).toBe('image');
    expect(isSupportedMedia('clip.MP4', true)).toBe('video');
    expect(isSupportedMedia('clip.MP4', false)).toBeNull();
    expect(isSupportedMedia('notes.txt', true)).toBeNull();
    expect(isSupportedMedia('vector.svg', true)).toBeNull();
  });

  it('produces case-insensitive path keys and natural ordering', () => {
    expect(pathKey('C:/Users/Test/')).toBe(pathKey('c:\\users\\test'));
    expect(['img10', 'img2', 'img1'].sort(naturalCompare)).toEqual(['img1', 'img2', 'img10']);
    expect(clamp(5, 1, 3)).toBe(3);
  });
});

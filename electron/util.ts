import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export const IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.bmp',
  '.tif',
  '.tiff',
  '.heic',
  '.heif',
  '.avif',
]);

export const VIDEO_EXTENSIONS = new Set(['.mp4', '.m4v', '.mov', '.webm', '.mkv', '.avi', '.wmv']);

/** Formats Chromium can render directly in an <img>. Others are converted to JPEG previews. */
export const BROWSER_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif']);

export const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.wmv': 'video/x-ms-wmv',
};

export const SKIP_DIRECTORIES = new Set([
  '.git',
  'node_modules',
  '$recycle.bin',
  'system volume information',
  '#recycle',
  '@eadir',
  '.thumbnails',
  '.trash',
  '.trashes',
  'lost+found',
]);

const IS_WINDOWS = process.platform === 'win32';

export function normalizePath(input: string): string {
  return path.resolve(input);
}

/** Case-insensitive key on Windows; preserves real casing elsewhere. */
export function pathKey(input: string): string {
  const resolved = path.resolve(input);
  return IS_WINDOWS ? resolved.toLowerCase() : resolved;
}

export function makeId(input: string): string {
  return createHash('sha1').update(pathKey(input)).digest('hex').slice(0, 24);
}

export function isPathInside(child: string, parent: string): boolean {
  const c = pathKey(child);
  const p = pathKey(parent);
  if (c === p) return true;
  const prefix = p.endsWith(path.sep) ? p : p + path.sep;
  return c.startsWith(prefix);
}

export function rootKey(p: string): string {
  return pathKey(p);
}

export function folderDisplayName(folderPath: string): string {
  const base = path.basename(folderPath);
  if (base) return base;
  const parsed = path.parse(folderPath);
  return parsed.root || folderPath;
}

export function extOf(fileName: string): string {
  return path.extname(fileName).toLowerCase();
}

export function isSupportedMedia(fileName: string, includeVideos: boolean): 'image' | 'video' | null {
  const ext = extOf(fileName);
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (includeVideos && VIDEO_EXTENSIONS.has(ext)) return 'video';
  return null;
}

export function mimeForExt(ext: string): string {
  return MIME_BY_EXT[ext.toLowerCase()] ?? 'application/octet-stream';
}

export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, async () => {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

export async function directoryStats(dir: string): Promise<{ bytes: number; files: number }> {
  let bytes = 0;
  let files = 0;
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop()!;
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        try {
          const stat = await fs.stat(full);
          bytes += stat.size;
          files += 1;
        } catch {
          // File disappeared while measuring; ignore.
        }
      }
    }
  }
  return { bytes, files };
}

export async function pathExists(target: string): Promise<boolean> {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

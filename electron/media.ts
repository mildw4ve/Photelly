import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { nativeImage } from 'electron';
import sharp from 'sharp';
import type { MediaItem } from '../shared/types';
import { BROWSER_IMAGE_EXTENSIONS, directoryStats, mimeForExt } from './util';

const THUMB_CONCURRENCY = 4;
const THUMB_MAX_EDGE = 720;
const THUMB_BUCKETS = [320, 480, 720] as const;
const PREVIEW_MAX_EDGE = 4096;
const THUMB_CACHE_CONTROL = 'public, max-age=31536000, immutable';
const MEDIA_CACHE_CONTROL = 'private, max-age=3600';

function notFound(): Response {
  return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
}

function cacheKey(item: MediaItem): string {
  return `${item.id}-${Math.round(item.mtimeMs)}-${item.size}`;
}

/** Snap a requested thumbnail edge to one of the cached size variants. */
function thumbBucket(value: unknown): number {
  const edge = Number(value);
  if (!Number.isFinite(edge) || edge <= 0) return THUMB_MAX_EDGE;
  for (const bucket of THUMB_BUCKETS) {
    if (edge <= bucket) return bucket;
  }
  return THUMB_MAX_EDGE;
}

function hslHex(h: number, s: number, l: number): string {
  const saturation = s / 100;
  const lightness = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = saturation * Math.min(lightness, 1 - lightness);
  const f = (n: number) => lightness - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const hex = (value: number) => Math.round(value * 255).toString(16).padStart(2, '0');
  return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`;
}

export class MediaService {
  private items = new Map<string, MediaItem>();
  private inflight = new Map<string, Promise<string | null>>();
  private active = 0;
  private waiters: Array<() => void> = [];
  private cacheWrittenListener: ((deltaBytes: number) => void) | null = null;

  constructor(private readonly dataDir: string) {}

  setOnCacheWritten(listener: (deltaBytes: number) => void): void {
    this.cacheWrittenListener = listener;
  }

  private get thumbsDir(): string {
    return path.join(this.dataDir, 'thumb-cache');
  }

  private get previewsDir(): string {
    return path.join(this.dataDir, 'previews');
  }

  setItems(items: MediaItem[]): void {
    this.items = new Map(items.map((item) => [item.id, item]));
  }

  getItem(id: string): MediaItem | undefined {
    return this.items.get(id);
  }

  private async acquire(): Promise<void> {
    if (this.active < THUMB_CONCURRENCY) {
      this.active += 1;
      return;
    }
    await new Promise<void>((resolve) => this.waiters.push(resolve));
  }

  private release(): void {
    const next = this.waiters.shift();
    if (next) next();
    else this.active = Math.max(0, this.active - 1);
  }

  private ensureFile(target: string, generate: () => Promise<void>): Promise<string | null> {
    const existing = this.inflight.get(target);
    if (existing) return existing;

    const job = (async (): Promise<string | null> => {
      try {
        await fs.access(target);
        return target;
      } catch {
        // Not cached yet.
      }
      await this.acquire();
      try {
        try {
          await fs.access(target);
          return target;
        } catch {
          // Generate below.
        }
        await fs.mkdir(path.dirname(target), { recursive: true });
        await generate();
        const written = await fs.stat(target).catch(() => null);
        if (written?.isFile()) this.cacheWrittenListener?.(written.size);
        return target;
      } catch {
        await fs.rm(target, { force: true }).catch(() => undefined);
        return null;
      } finally {
        this.release();
      }
    })();

    this.inflight.set(target, job);
    void job.finally(() => {
      this.inflight.delete(target);
    });
    return job;
  }

  private async generateThumb(item: MediaItem, target: string, maxEdge: number): Promise<void> {
    if (item.kind === 'image') {
      try {
        await sharp(item.path, { failOn: 'none', animated: false })
          .rotate()
          .resize({ width: maxEdge, height: maxEdge, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 80, effort: 3 })
          .toFile(target);
        return;
      } catch {
        // Fall back to the Windows thumbnail provider (helps with HEIC when a codec is installed).
      }
      const native = await nativeImage.createThumbnailFromPath(item.path, {
        width: maxEdge,
        height: maxEdge,
      });
      if (native.isEmpty()) throw new Error('Unable to decode image');
      await sharp(native.toPNG())
        .webp({ quality: 80, effort: 3 })
        .toFile(target);
      return;
    }

    try {
      const native = await nativeImage.createThumbnailFromPath(item.path, {
        width: maxEdge,
        height: maxEdge,
      });
      if (!native.isEmpty()) {
        await fs.writeFile(target, native.toJPEG(80));
        return;
      }
    } catch {
      // Windows has no thumbnail provider for this container (common for WebM/MKV); draw a poster instead.
    }
    await this.generateVideoPoster(item, target, maxEdge);
  }

  /** Deterministic gradient poster so every video gets a clean card even without a codec thumbnail. */
  private async generateVideoPoster(item: MediaItem, target: string, maxEdge: number): Promise<void> {
    let hash = 0;
    for (let i = 0; i < item.id.length; i++) hash = (hash * 31 + item.id.charCodeAt(i)) >>> 0;
    const hue = hash % 360;
    const hue2 = (hue + 58) % 360;
    const cx = 200 + (hash % 320);
    const cy = 120 + ((hash >> 4) % 160);
    const c0 = hslHex(hue, 46, 24);
    const c1 = hslHex((hue + 28) % 360, 48, 17);
    const c2 = hslHex(hue2, 42, 11);
    const glow = hslHex(hue2, 85, 68);
    const ring = hslHex(hue2, 76, 76);
    const dark = hslHex(hue, 38, 9);
    const grid = hslHex(hue2, 70, 82);
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="720" height="405" viewBox="0 0 720 405">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="720" y2="405" gradientUnits="userSpaceOnUse">
            <stop offset="0" stop-color="${c0}"/>
            <stop offset="0.55" stop-color="${c1}"/>
            <stop offset="1" stop-color="${c2}"/>
          </linearGradient>
          <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stop-color="${glow}" stop-opacity="0.65"/>
            <stop offset="1" stop-color="${glow}" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="720" height="405" fill="url(#bg)"/>
        <circle cx="${cx}" cy="${cy}" r="188" fill="url(#glow)"/>
        <circle cx="${cx}" cy="${cy}" r="96" fill="none" stroke="${ring}" stroke-opacity="0.32" stroke-width="2"/>
        <circle cx="${cx}" cy="${cy}" r="142" fill="none" stroke="${ring}" stroke-opacity="0.18" stroke-width="2"/>
        <path d="M0 330 C 120 270, 240 360, 380 304 S 600 250, 720 300 L720 405 L0 405 Z" fill="${dark}" fill-opacity="0.72"/>
        <g stroke="${grid}" stroke-opacity="0.09" stroke-width="1">
          <path d="M0 56 H720 M0 112 H720 M0 168 H720 M0 224 H720 M0 280 H720 M0 336 H720"/>
          <path d="M90 0 V405 M180 0 V405 M270 0 V405 M360 0 V405 M450 0 V405 M540 0 V405 M630 0 V405"/>
        </g>
      </svg>`;
    await sharp(Buffer.from(svg))
      .resize({ width: maxEdge, height: maxEdge, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toFile(target);
  }

  async handleThumbnail(id: string, requestedEdge?: unknown): Promise<Response> {
    const item = this.items.get(id);
    if (!item) return notFound();
    const edge = thumbBucket(requestedEdge);
    const ext = item.kind === 'video' ? '.jpg' : '.webp';
    const suffix = edge === THUMB_MAX_EDGE ? '' : `-${edge}`;
    const target = path.join(this.thumbsDir, `${cacheKey(item)}${suffix}${ext}`);
    const file = await this.ensureFile(target, () => this.generateThumb(item, target, edge));
    if (!file) return notFound();
    return this.serveFile(null, file, ext === '.jpg' ? 'image/jpeg' : 'image/webp', THUMB_CACHE_CONTROL);
  }

  private async generatePreview(item: MediaItem, target: string): Promise<void> {
    try {
      await sharp(item.path, { failOn: 'none', animated: false })
        .rotate()
        .resize({ width: PREVIEW_MAX_EDGE, height: PREVIEW_MAX_EDGE, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 90, chromaSubsampling: '4:4:4' })
        .toFile(target);
      return;
    } catch {
      // Fall back to a native thumbnail.
    }
    const native = await nativeImage.createThumbnailFromPath(item.path, {
      width: PREVIEW_MAX_EDGE,
      height: PREVIEW_MAX_EDGE,
    });
    if (native.isEmpty()) throw new Error('Unable to convert preview');
    await fs.writeFile(target, native.toJPEG(90));
  }

  async handleMedia(request: Request, id: string): Promise<Response> {
    const item = this.items.get(id);
    if (!item) return notFound();

    if (item.kind === 'image' && !BROWSER_IMAGE_EXTENSIONS.has(item.ext)) {
      const target = path.join(this.previewsDir, `${cacheKey(item)}.jpg`);
      const file = await this.ensureFile(target, () => this.generatePreview(item, target));
      if (!file) return notFound();
      return this.serveFile(request, file, 'image/jpeg', MEDIA_CACHE_CONTROL);
    }

    const mime = mimeForExt(item.ext);
    return this.serveFile(request, item.path, mime, MEDIA_CACHE_CONTROL);
  }

  private async serveFile(
    request: Request | null,
    filePath: string,
    mime: string,
    cacheControl: string,
  ): Promise<Response> {
    let stat;
    try {
      stat = await fs.stat(filePath);
    } catch {
      return notFound();
    }
    if (!stat.isFile()) return notFound();

    const size = stat.size;
    const baseHeaders: Record<string, string> = {
      'Content-Type': mime,
      'Accept-Ranges': 'bytes',
      'Cache-Control': cacheControl,
      'Access-Control-Allow-Origin': '*',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    };
    const method = request?.method?.toUpperCase() ?? 'GET';
    if (method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: { ...baseHeaders, 'Access-Control-Allow-Headers': 'Range' },
      });
    }

    const rangeHeader = request?.headers.get('range') ?? null;
    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
      if (!match || size === 0) return this.rangeNotSatisfiable(size, baseHeaders);
      const [, rawStart, rawEnd] = match;
      if (!rawStart && !rawEnd) return this.rangeNotSatisfiable(size, baseHeaders);

      let start: number;
      let end: number;
      if (!rawStart) {
        const suffixLength = Number(rawEnd);
        if (!Number.isFinite(suffixLength) || suffixLength <= 0) {
          return this.rangeNotSatisfiable(size, baseHeaders);
        }
        start = Math.max(0, size - suffixLength);
        end = size - 1;
      } else {
        start = Number(rawStart);
        end = rawEnd ? Number(rawEnd) : size - 1;
        if (!Number.isFinite(start) || !Number.isFinite(end)) {
          return this.rangeNotSatisfiable(size, baseHeaders);
        }
        end = Math.min(end, size - 1);
      }
      if (start < 0 || start >= size || end < start) {
        return this.rangeNotSatisfiable(size, baseHeaders);
      }
      const length = end - start + 1;
      const headers: Record<string, string> = {
        ...baseHeaders,
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Content-Length': String(length),
      };
      if (method === 'HEAD') return new Response(null, { status: 206, headers });
      const stream = createReadStream(filePath, { start, end });
      return new Response(Readable.toWeb(stream) as unknown as BodyInit, { status: 206, headers });
    }

    const headers: Record<string, string> = { ...baseHeaders, 'Content-Length': String(size) };
    if (method === 'HEAD' || size === 0) return new Response(null, { status: 200, headers });
    const stream = createReadStream(filePath);
    return new Response(Readable.toWeb(stream) as unknown as BodyInit, { status: 200, headers });
  }

  private rangeNotSatisfiable(size: number, baseHeaders: Record<string, string>): Response {
    return new Response('Range not satisfiable', {
      status: 416,
      headers: { ...baseHeaders, 'Content-Range': `bytes */${size}`, 'Content-Type': 'text/plain' },
    });
  }

  /** Renders an image as PNG bytes for the clipboard (handles TIFF/HEIC via Sharp or native fallback). */
  async clipboardPng(item: MediaItem): Promise<Buffer> {
    if (item.kind !== 'image') throw new Error('Only images can be copied as images.');
    try {
      return await sharp(item.path, { failOn: 'none', animated: false })
        .rotate()
        .png({ compressionLevel: 4 })
        .toBuffer();
    } catch {
      const native = nativeImage.createFromPath(item.path);
      if (native.isEmpty()) throw new Error('This image could not be decoded for the clipboard.');
      return native.toPNG();
    }
  }

  async cacheInfo(): Promise<{ bytes: number; files: number }> {
    const [thumbs, previews] = await Promise.all([
      directoryStats(this.thumbsDir),
      directoryStats(this.previewsDir),
    ]);
    return { bytes: thumbs.bytes + previews.bytes, files: thumbs.files + previews.files };
  }

  async clearCache(): Promise<void> {
    // Avoid racing an in-flight write: wait for active jobs to drain.
    while (this.inflight.size > 0) {
      await Promise.allSettled([...this.inflight.values()]);
    }
    await fs.rm(this.thumbsDir, { recursive: true, force: true });
    await fs.rm(this.previewsDir, { recursive: true, force: true });
    await fs.mkdir(this.thumbsDir, { recursive: true });
    await fs.mkdir(this.previewsDir, { recursive: true });
  }
}

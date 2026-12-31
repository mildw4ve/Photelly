import type { useI18n } from './i18n';

export const FORMAT_LABELS: Record<string, string> = {
  '.jpg': 'JPEG image',
  '.jpeg': 'JPEG image',
  '.png': 'PNG image',
  '.webp': 'WebP image',
  '.gif': 'GIF image',
  '.bmp': 'Bitmap image',
  '.tif': 'TIFF image',
  '.tiff': 'TIFF image',
  '.heic': 'HEIC image',
  '.heif': 'HEIF image',
  '.avif': 'AVIF image',
  '.mp4': 'MP4 video',
  '.m4v': 'M4V video',
  '.mov': 'QuickTime video',
  '.webm': 'WebM video',
  '.mkv': 'Matroska video',
  '.avi': 'AVI video',
  '.wmv': 'Windows Media video',
};

export function mediaFormatLabel(ext: string, t: ReturnType<typeof useI18n>['t']): string {
  return t(FORMAT_LABELS[ext] ?? '{ext} file', { ext: ext.replace('.', '').toUpperCase() });
}

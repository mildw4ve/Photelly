import { getLanguage, localeFor } from './i18n';

const numberFormatters = new Map<string, Intl.NumberFormat>();
const dateFormatters = new Map<string, Intl.DateTimeFormat>();

function numberFormatter(options?: Intl.NumberFormatOptions): Intl.NumberFormat {
  const locale = localeFor(getLanguage());
  const key = `${locale}:${options ? JSON.stringify(options) : ''}`;
  let formatter = numberFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, options);
    numberFormatters.set(key, formatter);
  }
  return formatter;
}

function dateFormatter(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const locale = localeFor(getLanguage());
  const key = `${locale}:${JSON.stringify(options)}`;
  let formatter = dateFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    dateFormatters.set(key, formatter);
  }
  return formatter;
}

export function formatNumber(value: number): string {
  return numberFormatter().format(Number.isFinite(value) ? value : 0);
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${formatNumber(count)} ${count === 1 ? singular : plural}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  if (unit === 0) return `${formatNumber(Math.round(value))} B`;
  const rounded = numberFormatter({ maximumFractionDigits: 2 }).format(value);
  return `${rounded} ${units[unit]}`;
}

export function formatMonthYear(mtimeMs: number): string {
  return dateFormatter({ month: 'long', year: 'numeric' }).format(new Date(mtimeMs));
}

export function formatShortDate(mtimeMs: number): string {
  return dateFormatter({ month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(mtimeMs));
}

export function formatLongDate(mtimeMs: number): string {
  return dateFormatter({ month: 'long', day: 'numeric', year: 'numeric' }).format(new Date(mtimeMs));
}

export function formatDateTime(mtimeMs: number): string {
  return dateFormatter({
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(mtimeMs));
}

export function monthKey(mtimeMs: number): string {
  const date = new Date(mtimeMs);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function formatDisplayPath(folderPath: string, maxLength = 44): string {
  if (folderPath.length <= maxLength) return folderPath;
  const parts = folderPath.split(/[\\/]/).filter(Boolean);
  if (parts.length <= 2) return `…${folderPath.slice(-(maxLength - 1))}`;
  const tail: string[] = [];
  let length = 0;
  for (let i = parts.length - 1; i >= 1; i--) {
    const part = parts[i];
    if (length + part.length + 1 > maxLength - 8 && tail.length > 0) break;
    tail.unshift(part);
    length += part.length + 1;
  }
  const prefix = /^[A-Za-z]:/.test(folderPath) ? `${folderPath.slice(0, 2)}` : '';
  return `${prefix}…\\${tail.join('\\')}`;
}

export function formatSearchDate(mtimeMs: number): string {
  return formatMonthYear(mtimeMs);
}

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

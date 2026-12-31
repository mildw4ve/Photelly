const ROOT_PALETTE = [
  { color: '#5aa7ff', soft: 'rgba(90, 167, 255, 0.20)' },
  { color: '#57c7a3', soft: 'rgba(87, 199, 163, 0.20)' },
  { color: '#f2a65a', soft: 'rgba(242, 166, 90, 0.20)' },
  { color: '#c58cff', soft: 'rgba(197, 140, 255, 0.20)' },
  { color: '#f07c8e', soft: 'rgba(240, 124, 142, 0.20)' },
  { color: '#e6c85c', soft: 'rgba(230, 200, 92, 0.20)' },
];

export function rootColor(rootId: string): { color: string; soft: string } {
  let hash = 0;
  for (let i = 0; i < rootId.length; i++) {
    hash = (hash * 31 + rootId.charCodeAt(i)) >>> 0;
  }
  return ROOT_PALETTE[hash % ROOT_PALETTE.length];
}

export function initialsFor(name: string): string {
  const parts = name
    .replace(/\.[^.]+$/, '')
    .split(/[\s_\-.]+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

import { existsSync, readFileSync } from 'node:fs';
import { mkdir, rm, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'tests', 'fixtures');
const libraryDir = path.join(outDir, 'library');

// Optional local CC0 landscape photos (gitignored, downloaded by fetch-example-photos.mjs).
// When absent, the script falls back to the generated SVG artwork below so tests always run.
const photosDir = process.env.PHOTELLY_EXAMPLE_PHOTOS_DIR ?? path.join(root, 'tests', '.tmp', 'example-photos');
const photosManifestPath = path.join(photosDir, 'manifest.json');
let exampleSlots = {};
try {
  const parsed = JSON.parse(readFileSync(photosManifestPath, 'utf8'));
  exampleSlots = parsed?.slots ?? {};
} catch {
  exampleSlots = {};
}
function examplePhotoPath(key) {
  const file = exampleSlots[key];
  if (!file) return null;
  const resolved = path.resolve(photosDir, file);
  return existsSync(resolved) ? resolved : null;
}

await rm(outDir, { recursive: true, force: true });
await mkdir(libraryDir, { recursive: true });

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PALETTES = {
  dunes: { sky: ['#1c3266', '#c95f74', '#ffc784'], sun: '#fff1c7', layers: ['#c86d58', '#9e4c58', '#623551', '#2c1d3b'] },
  alps: { sky: ['#3569c4', '#86bdf1', '#e8f4ff'], sun: '#fff8e4', layers: ['#8fb3d4', '#5e88b1', '#356186', '#1d3d5b'] },
  lake: { sky: ['#27276b', '#cf6189', '#ffbd78'], sun: '#ffe9b3', layers: ['#7d5492', '#4c3673', '#27204c', '#11132b'] },
  forest: { sky: ['#cfe2ca', '#9dc39a', '#edf3dc'], sun: '#fffbe8', layers: ['#8db28b', '#618f71', '#3c6c56', '#1d4238'] },
  forestWarm: { sky: ['#f6c48c', '#e58a6b', '#f8e0b8'], sun: '#fff4d6', layers: ['#cf8a5e', '#a45f4f', '#6f4146', '#342633'] },
  coast: { sky: ['#2c5eb4', '#f3967b', '#ffe3aa'], sun: '#fff3cc', layers: ['#e07c7a', '#834b87', '#30376b', '#141c3f'] },
  city: { sky: ['#0d1534', '#343273', '#e28378'], sun: '#ffe4b0', layers: ['#222c4f', '#18203c', '#0e142a', '#070a17'] },
  cityWarm: { sky: ['#3d2b63', '#d0647a', '#ffc27c'], sun: '#ffe9bc', layers: ['#4a315d', '#332447', '#201733', '#100b1d'] },
  cityCool: { sky: ['#0f2f4d', '#3e7b9c', '#f7b27f'], sun: '#ffe9c2', layers: ['#1c3e55', '#142e43', '#0c1e30', '#06121f'] },
};

const ABSTRACT_PALETTES = [
  ['#111827', '#1f3a8a', '#4f8cff', '#8be9ff', '#f5b0ff'],
  ['#1d1327', '#5b2a86', '#c05299', '#ff8a8a', '#ffd6a5'],
  ['#0e2222', '#155e63', '#2ec4b6', '#9ef0d8', '#f4f1bb'],
  ['#2a1b1b', '#7a3e3e', '#e07a5f', '#f2cc8f', '#f4f1de'],
  ['#11161f', '#2b3a55', '#6c8bc9', '#f2a6a6', '#f7e0b5'],
  ['#14213d', '#26547c', '#5bc0be', '#fcd581', '#ff8c61'],
];

function smoothPath(points, closeBottom, height) {
  let d = `M ${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[i + 1];
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    d += ` Q ${x1.toFixed(1)} ${y1.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
  if (closeBottom) d += ` L ${last[0].toFixed(1)} ${height} L ${points[0][0].toFixed(1)} ${height} Z`;
  return d;
}

function landscape(rand, w, h, palette, style) {
  const horizon = style === 'lake' ? 0.6 : 0.56;
  const sunX = w * (0.24 + rand() * 0.52);
  const sunY = h * (0.2 + rand() * 0.16);
  const sunR = Math.min(w, h) * (style === 'lake' ? 0.075 : 0.085);
  const layers = [];
  for (let l = 0; l < 4; l++) {
    const points = [];
    const steps = 7 + Math.floor(rand() * 3);
    const base = h * (horizon + l * 0.095);
    const amp = h * (0.085 - l * 0.012);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const jag = Math.abs(Math.sin((t + l * 0.2) * Math.PI * (1.2 + rand() * 0.6)));
      const y = base - amp * (0.35 + rand() * 0.65) * (0.55 + jag * 0.7);
      points.push([t * w + (rand() - 0.5) * w * 0.04, y]);
    }
    layers.push(points);
  }
  let out = '';

  // Sky
  out += `<rect width="${w}" height="${h}" fill="url(#sky)"/>`;
  // Soft clouds
  for (let i = 0; i < 5; i++) {
    const cx = rand() * w;
    const cy = h * (0.1 + rand() * 0.22);
    const cw = w * (0.16 + rand() * 0.18);
    const ch = h * (0.018 + rand() * 0.02);
    out += `<ellipse cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" rx="${cw.toFixed(0)}" ry="${ch.toFixed(0)}" fill="#ffffff" opacity="${(0.08 + rand() * 0.12).toFixed(2)}"/>`;
  }
  // Sun glow + disc
  out += `<circle cx="${sunX.toFixed(0)}" cy="${sunY.toFixed(0)}" r="${(sunR * 4.2).toFixed(0)}" fill="url(#sunGlow)"/>`;
  out += `<circle cx="${sunX.toFixed(0)}" cy="${sunY.toFixed(0)}" r="${sunR.toFixed(0)}" fill="${palette.sun}"/>`;

  if (style === 'lake') {
    // Mountains above the horizon, then water below.
    out += `<path d="${smoothPath(layers[0], true, h * horizon + 2)}" fill="${palette.layers[0]}" opacity="0.95"/>`;
    out += `<path d="${smoothPath(layers[1], true, h * horizon + 2)}" fill="${palette.layers[1]}"/>`;
    out += `<rect x="0" y="${h * horizon}" width="${w}" height="${h * (1 - horizon)}" fill="url(#water)"/>`;
    out += `<ellipse cx="${sunX.toFixed(0)}" cy="${(h * horizon + (h - h * horizon) * 0.34).toFixed(0)}" rx="${(sunR * 1.15).toFixed(0)}" ry="${(sunR * 2.8).toFixed(0)}" fill="${palette.sun}" opacity="0.26" filter="url(#blur)"/>`;
    // Reflection ripples
    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      const y = h * horizon + (h - h * horizon) * (0.08 + t * 0.8);
      const rw = sunR * (1.5 + rand() * 2.2) * (1 - t * 0.35);
      const rx = sunX + (rand() - 0.5) * sunR * 1.4;
      out += `<rect x="${(rx - rw / 2).toFixed(0)}" y="${y.toFixed(0)}" width="${rw.toFixed(0)}" height="${(2 + rand() * 3).toFixed(1)}" rx="2" fill="${palette.sun}" opacity="${(0.42 - t * 0.25).toFixed(2)}"/>`;
    }
    for (let i = 0; i < 14; i++) {
      const y = h * horizon + (h - h * horizon) * rand() * 0.9;
      const x = rand() * w;
      const len = w * (0.04 + rand() * 0.12);
      out += `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${len.toFixed(0)}" height="2" rx="1" fill="#ffffff" opacity="${(0.06 + rand() * 0.08).toFixed(2)}"/>`;
    }
    // Foreground silhouettes left and right
    out += `<path d="M 0 ${h} L 0 ${(h * 0.76).toFixed(0)} Q ${(w * 0.08).toFixed(0)} ${(h * 0.72).toFixed(0)} ${(w * 0.19).toFixed(0)} ${(h * 0.86).toFixed(0)} T ${(w * 0.34).toFixed(0)} ${h} Z" fill="${palette.layers[3]}"/>`;
    out += `<path d="M ${w} ${h} L ${w} ${(h * 0.82).toFixed(0)} Q ${(w * 0.9).toFixed(0)} ${(h * 0.77).toFixed(0)} ${(w * 0.8).toFixed(0)} ${(h * 0.9).toFixed(0)} T ${(w * 0.67).toFixed(0)} ${h} Z" fill="${palette.layers[2]}" opacity="0.92"/>`;
    return out;
  }

  for (let l = 0; l < 4; l++) {
    out += `<path d="${smoothPath(layers[l], true, h)}" fill="${palette.layers[l]}"/>`;
    if (l === 0) {
      // Snowcaps on the farthest ridge.
      for (let i = 2; i < layers[0].length - 2; i += 2) {
        const [x, y] = layers[0][i];
        const span = w * (0.025 + rand() * 0.02);
        out += `<path d="M ${(x - span).toFixed(0)} ${(y + span * 0.55).toFixed(0)} L ${x.toFixed(0)} ${(y - span * 0.15).toFixed(0)} L ${(x + span).toFixed(0)} ${(y + span * 0.6).toFixed(0)} Z" fill="#ffffff" opacity="0.68"/>`;
      }
    }
  }

  if (style === 'forest') {
    // Foreground pines
    for (let i = 0; i < 24; i++) {
      const x = w * (rand() * 1.04 - 0.02);
      const treeH = h * (0.1 + rand() * 0.2);
      const treeW = treeH * (0.28 + rand() * 0.12);
      const baseY = h + 2;
      const topY = baseY - treeH;
      out += `<path d="M ${x.toFixed(0)} ${topY.toFixed(0)} L ${(x + treeW / 2).toFixed(0)} ${(baseY - treeH * 0.35).toFixed(0)} L ${(x + treeW * 0.28).toFixed(0)} ${(baseY - treeH * 0.35).toFixed(0)} L ${(x + treeW * 0.64).toFixed(0)} ${(baseY - treeH * 0.08).toFixed(0)} L ${(x + treeW * 0.38).toFixed(0)} ${(baseY - treeH * 0.08).toFixed(0)} L ${(x + treeW * 0.82).toFixed(0)} ${baseY.toFixed(0)} L ${(x - treeW * 0.82).toFixed(0)} ${baseY.toFixed(0)} L ${(x - treeW * 0.38).toFixed(0)} ${(baseY - treeH * 0.08).toFixed(0)} L ${(x - treeW * 0.64).toFixed(0)} ${(baseY - treeH * 0.08).toFixed(0)} L ${(x - treeW * 0.28).toFixed(0)} ${(baseY - treeH * 0.35).toFixed(0)} L ${(x - treeW / 2).toFixed(0)} ${(baseY - treeH * 0.35).toFixed(0)} Z" fill="#132f2b" opacity="${(0.55 + rand() * 0.35).toFixed(2)}"/>`;
    }
  }

  if (style === 'coast') {
    // Foreground cliff
    out += `<path d="M 0 ${h} L 0 ${(h * 0.82).toFixed(0)} Q ${(w * 0.16).toFixed(0)} ${(h * 0.76).toFixed(0)} ${(w * 0.3).toFixed(0)} ${(h * 0.9).toFixed(0)} T ${(w * 0.48).toFixed(0)} ${h} Z" fill="#1a1e38" opacity="0.95"/>`;
  }

  // Warm haze near the sun
  out += `<circle cx="${sunX.toFixed(0)}" cy="${sunY.toFixed(0)}" r="${(sunR * 3).toFixed(0)}" fill="${palette.sun}" opacity="0.08"/>`;
  return out;
}

function city(rand, w, h, palette) {
  const lights = [];
  const buildings = [];
  const horizonY = h * 0.8;
  let x = -w * 0.02;
  while (x < w) {
    const bw = w * (0.035 + rand() * 0.055);
    const bh = h * (0.16 + rand() * 0.42);
    const top = horizonY - bh;
    const shade = palette.layers[Math.floor(rand() * palette.layers.length)];
    buildings.push({ x, w: bw, top, bh, shade });
    // windows
    const cols = Math.max(2, Math.floor(bw / (w * 0.012)));
    const rows = Math.max(3, Math.floor(bh / (h * 0.028)));
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        if (rand() > 0.58) {
          const wx = x + bw * 0.16 + (bw * 0.68 * c) / Math.max(1, cols - 1);
          const wy = top + bh * 0.08 + (bh * 0.8 * r) / Math.max(1, rows - 1);
          lights.push(
            `<rect x="${wx.toFixed(0)}" y="${wy.toFixed(0)}" width="${(bw * 0.07).toFixed(1)}" height="${(bh * 0.018).toFixed(1)}" fill="${rand() > 0.25 ? '#ffd98a' : '#9fe8ff'}" opacity="${(0.5 + rand() * 0.45).toFixed(2)}"/>`,
          );
        }
      }
    }
    x += bw + w * (0.004 + rand() * 0.012);
  }

  let out = `<rect width="${w}" height="${h}" fill="url(#sky)"/>`;
  for (let i = 0; i < 70; i++) {
    out += `<circle cx="${(rand() * w).toFixed(0)}" cy="${(rand() * h * 0.5).toFixed(0)}" r="${(0.8 + rand() * 1.6).toFixed(1)}" fill="#ffffff" opacity="${(0.25 + rand() * 0.55).toFixed(2)}"/>`;
  }
  const mx = w * (0.2 + rand() * 0.6);
  const my = h * (0.16 + rand() * 0.15);
  out += `<circle cx="${mx.toFixed(0)}" cy="${my.toFixed(0)}" r="${(Math.min(w, h) * 0.16).toFixed(0)}" fill="url(#sunGlow)"/>`;
  out += `<circle cx="${mx.toFixed(0)}" cy="${my.toFixed(0)}" r="${(Math.min(w, h) * 0.042).toFixed(0)}" fill="${palette.sun}" opacity="0.92"/>`;

  for (const b of buildings.sort((a, b) => b.bh - a.bh)) {
    out += `<rect x="${b.x.toFixed(1)}" y="${b.top.toFixed(1)}" width="${b.w.toFixed(1)}" height="${(b.bh + (h - horizonY)).toFixed(1)}" fill="${b.shade}"/>`;
    out += `<rect x="${b.x.toFixed(1)}" y="${b.top.toFixed(1)}" width="${(b.w * 0.16).toFixed(1)}" height="${(b.bh + (h - horizonY)).toFixed(1)}" fill="#ffffff" opacity="0.045"/>`;
  }
  out += lights.join('');
  // Water / street reflection band
  out += `<rect x="0" y="${horizonY}" width="${w}" height="${h - horizonY}" fill="url(#water)"/>`;
  for (let i = 0; i < 26; i++) {
    const y = horizonY + (h - horizonY) * rand();
    const rw = w * (0.04 + rand() * 0.16);
    const rx = rand() * w;
    out += `<rect x="${rx.toFixed(0)}" y="${y.toFixed(0)}" width="${rw.toFixed(0)}" height="2" rx="1" fill="#ffd68a" opacity="${(0.07 + rand() * 0.16).toFixed(2)}"/>`;
  }
  return out;
}

function abstract(rand, w, h, palette) {
  const [bg, c1, c2, c3, c4] = palette;
  const colors = [c1, c2, c3, c4];
  let out = `<rect width="${w}" height="${h}" fill="${bg}"/>`;
  out += `<circle cx="${(w * (0.1 + rand() * 0.3)).toFixed(0)}" cy="${(h * (0.2 + rand() * 0.3)).toFixed(0)}" r="${(Math.max(w, h) * 0.42).toFixed(0)}" fill="${c1}" opacity="0.55" filter="url(#blurBig)"/>`;
  out += `<circle cx="${(w * (0.65 + rand() * 0.25)).toFixed(0)}" cy="${(h * (0.6 + rand() * 0.3)).toFixed(0)}" r="${(Math.max(w, h) * 0.4).toFixed(0)}" fill="${c2}" opacity="0.55" filter="url(#blurBig)"/>`;
  for (let i = 0; i < 9; i++) {
    const color = colors[Math.floor(rand() * colors.length)];
    const cx = rand() * w;
    const cy = rand() * h;
    const size = Math.min(w, h) * (0.1 + rand() * 0.3);
    const opacity = (0.25 + rand() * 0.45).toFixed(2);
    const kind = Math.floor(rand() * 3);
    if (kind === 0) {
      out += `<circle cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" r="${(size / 2).toFixed(0)}" fill="none" stroke="${color}" stroke-width="${(size * 0.07).toFixed(0)}" opacity="${opacity}"/>`;
    } else if (kind === 1) {
      out += `<rect x="${(cx - size / 2).toFixed(0)}" y="${(cy - size / 2).toFixed(0)}" width="${size.toFixed(0)}" height="${(size * (0.6 + rand() * 0.8)).toFixed(0)}" rx="${(size * 0.2).toFixed(0)}" fill="${color}" opacity="${opacity}" transform="rotate(${(rand() * 50 - 25).toFixed(1)} ${cx.toFixed(0)} ${cy.toFixed(0)})"/>`;
    } else {
      out += `<circle cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" r="${(size * 0.32).toFixed(0)}" fill="${color}" opacity="${opacity}"/>`;
    }
  }
  // Fine diagonal lines for texture
  for (let i = 0; i < 7; i++) {
    const y = h * (0.12 + i * 0.12);
    out += `<path d="M 0 ${y.toFixed(0)} C ${(w * 0.3).toFixed(0)} ${(y - h * 0.1).toFixed(0)}, ${(w * 0.65).toFixed(0)} ${(y + h * 0.12).toFixed(0)}, ${w} ${(y - h * 0.04).toFixed(0)}" fill="none" stroke="#ffffff" stroke-width="${Math.max(1, h * 0.0025).toFixed(1)}" opacity="0.12"/>`;
  }
  return out;
}

function makeSvg({ w, h, seed, style, paletteName, abstractIndex = 0 }) {
  const rand = mulberry32(seed);
  const palette = PALETTES[paletteName] ?? PALETTES.alps;
  const [c0, c1, c2] = palette.sky;
  const body =
    style === 'city'
      ? city(rand, w, h, palette)
      : style === 'abstract'
        ? abstract(rand, w, h, ABSTRACT_PALETTES[abstractIndex % ABSTRACT_PALETTES.length])
        : landscape(rand, w, h, palette, style);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${c0}"/>
      <stop offset="0.58" stop-color="${c1}"/>
      <stop offset="1" stop-color="${c2}"/>
    </linearGradient>
    <linearGradient id="water" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${palette.layers[0]}" stop-opacity="0.95"/>
      <stop offset="0.45" stop-color="${palette.layers[1]}" stop-opacity="0.95"/>
      <stop offset="1" stop-color="${palette.layers[3]}"/>
    </linearGradient>
    <radialGradient id="sunGlow">
      <stop offset="0" stop-color="${palette.sun}" stop-opacity="0.55"/>
      <stop offset="0.4" stop-color="${palette.sun}" stop-opacity="0.18"/>
      <stop offset="1" stop-color="${palette.sun}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="vignette" cx="0.5" cy="0.48" r="0.75">
      <stop offset="0.55" stop-color="#000000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.34"/>
    </radialGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="${Math.max(2, w * 0.004).toFixed(1)}"/></filter>
    <filter id="blurBig" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${(Math.min(w, h) * 0.09).toFixed(0)}"/></filter>
  </defs>
  ${body}
  <rect width="${w}" height="${h}" fill="url(#vignette)"/>
</svg>`;
}

const specs = [
  // Pictures (root)
  { root: 'Pictures', rel: 'golden-hour.jpg', w: 1600, h: 1067, style: 'dunes', palette: 'dunes', date: '2026-12-28T17:42:00', seed: 101 },
  { root: 'Pictures', rel: 'city-dusk.jpg', w: 1920, h: 1080, style: 'city', palette: 'city', date: '2026-12-22T19:15:00', seed: 102 },
  { root: 'Pictures', rel: 'desk-setup.png', w: 1600, h: 1000, style: 'abstract', abstractIndex: 4, date: '2026-11-18T09:20:00', seed: 103 },
  { root: 'Pictures', rel: 'Camera/2026-12/mountain-morning.jpg', w: 1800, h: 1200, style: 'alps', palette: 'alps', date: '2026-12-29T07:38:00', seed: 104 },
  { root: 'Pictures', rel: 'Camera/2026-12/forest-mist.jpg', w: 1200, h: 1500, style: 'forest', palette: 'forest', date: '2026-12-18T08:12:00', seed: 105 },
  { root: 'Pictures', rel: 'Camera/2026-12/snow-line.tif', w: 1500, h: 1000, style: 'alps', palette: 'alps', date: '2026-12-09T11:05:00', seed: 106 },
  { root: 'Pictures', rel: 'Screenshots/wallpaper-bloom.png', w: 1440, h: 2560, style: 'abstract', abstractIndex: 1, date: '2026-12-12T22:30:00', seed: 107 },
  { root: 'Pictures', rel: 'Screenshots/ui-concept.webp', w: 1600, h: 1000, style: 'abstract', abstractIndex: 0, date: '2026-11-29T14:44:00', seed: 108 },
  { root: 'Pictures', rel: 'Screenshots/chart-colors.webp', w: 1200, h: 1200, style: 'abstract', abstractIndex: 2, date: '2026-11-06T10:11:00', seed: 109 },
  { root: 'Pictures', rel: 'Camera/2026-11/quiet-lake.jpg', w: 1600, h: 1200, style: 'lake', palette: 'lake', date: '2026-11-21T18:04:00', seed: 110 },
  { root: 'Pictures', rel: 'Camera/2026-11/autumn-road.jpg', w: 1920, h: 1080, style: 'forest', palette: 'forestWarm', date: '2026-11-09T16:20:00', seed: 111 },

  // Vacation photos (root + Canada / Italy / Sweden)
  { root: 'Vacation photos', rel: 'road-trip.jpg', w: 2400, h: 900, style: 'dunes', palette: 'dunes', date: '2026-10-17T15:30:00', seed: 201 },
  { root: 'Vacation photos', rel: 'map-and-coffee.jpg', w: 1400, h: 1050, style: 'abstract', abstractIndex: 3, date: '2026-10-16T09:05:00', seed: 202 },
  { root: 'Vacation photos', rel: 'Canada/lake-louise.jpg', w: 1800, h: 1200, style: 'alps', palette: 'lake', date: '2026-10-14T10:22:00', seed: 203 },
  { root: 'Vacation photos', rel: 'Canada/pine-trail.jpg', w: 1100, h: 1500, style: 'forest', palette: 'forest', date: '2026-10-13T12:45:00', seed: 204 },
  { root: 'Vacation photos', rel: 'Canada/harbor-night.jpg', w: 1920, h: 1080, style: 'city', palette: 'cityCool', date: '2026-10-12T20:10:00', seed: 205 },
  { root: 'Vacation photos', rel: 'Italy/amalfi-coast.jpg', w: 1800, h: 1200, style: 'coast', palette: 'coast', date: '2026-09-22T17:50:00', seed: 206 },
  { root: 'Vacation photos', rel: 'Italy/trastevere.jpg', w: 1600, h: 1067, style: 'city', palette: 'cityWarm', date: '2026-09-21T19:30:00', seed: 207 },
  { root: 'Vacation photos', rel: 'Italy/gelato-stop.jpg', w: 1200, h: 1500, style: 'abstract', abstractIndex: 3, date: '2026-09-20T15:12:00', seed: 208 },
  { root: 'Vacation photos', rel: 'Italy/tuscany-hills.jpg', w: 1920, h: 1080, style: 'forest', palette: 'dunes', date: '2026-09-19T08:40:00', seed: 209 },
  { root: 'Vacation photos', rel: 'Sweden/archipelago.jpg', w: 1600, h: 1067, style: 'lake', palette: 'coast', date: '2026-08-28T18:25:00', seed: 210 },
  { root: 'Vacation photos', rel: 'Sweden/stockholm-old-town.jpg', w: 1920, h: 1080, style: 'city', palette: 'cityCool', date: '2026-08-27T16:10:00', seed: 211 },
  { root: 'Vacation photos', rel: 'Sweden/northern-pines.jpg', w: 1000, h: 1500, style: 'forest', palette: 'forest', date: '2026-08-26T09:35:00', seed: 212 },

  // Family photos (root + Birthdays/Maya 7th)
  { root: 'Family photos', rel: 'backyard-summer.jpg', w: 1600, h: 1200, style: 'forest', palette: 'forest', date: '2026-12-05T13:30:00', seed: 301 },
  { root: 'Family photos', rel: 'birthday-cake.jpg', w: 1400, h: 1400, style: 'abstract', abstractIndex: 1, date: '2026-12-04T18:00:00', seed: 302 },
  { root: 'Family photos', rel: 'kitchen-dance.jpg', w: 1920, h: 1080, style: 'abstract', abstractIndex: 5, date: '2026-11-15T19:20:00', seed: 303 },
  { root: 'Family photos', rel: 'sunday-pancakes.jpg', w: 1600, h: 1067, style: 'dunes', palette: 'dunes', date: '2026-11-14T09:10:00', seed: 304 },
  { root: 'Family photos', rel: 'Birthdays/Maya 7th/candles.jpg', w: 1100, h: 1500, style: 'abstract', abstractIndex: 5, date: '2026-12-04T18:22:00', seed: 305 },
  { root: 'Family photos', rel: 'Birthdays/Maya 7th/party-lights.jpg', w: 1920, h: 1080, style: 'city', palette: 'cityWarm', date: '2026-12-04T19:48:00', seed: 306 },
  { root: 'Family photos', rel: 'Birthdays/Maya 7th/wish.jpg', w: 1400, h: 1050, style: 'coast', palette: 'lake', date: '2026-12-04T18:35:00', seed: 307 },
];

const manifest = [];
let realPhotoCount = 0;

for (const spec of specs) {
  const outPath = path.join(libraryDir, spec.root, spec.rel);
  await mkdir(path.dirname(outPath), { recursive: true });
  const ext = path.extname(spec.rel).toLowerCase();
  const realPhoto = examplePhotoPath(`${spec.root}/${spec.rel}`);
  let pipeline;
  if (realPhoto) {
    realPhotoCount += 1;
    pipeline = sharp(realPhoto, { failOn: 'none' })
      .rotate()
      .resize({ width: spec.w, height: spec.h, fit: 'cover', position: 'attention' });
  } else {
    pipeline = sharp(Buffer.from(makeSvg(spec)));
  }
  if (ext === '.png') pipeline = pipeline.png({ compressionLevel: 8 });
  else if (ext === '.webp') pipeline = pipeline.webp({ quality: 86 });
  else if (ext === '.tif') pipeline = pipeline.tiff({ quality: 86 });
  else pipeline = pipeline.jpeg({ quality: 86, mozjpeg: true });
  await pipeline.toFile(outPath);
  const when = new Date(spec.date);
  await utimes(outPath, when, when);
  manifest.push({ root: spec.root, rel: spec.rel, width: spec.w, height: spec.h, date: spec.date, style: spec.style });
}

// Empty folders and noise that must be ignored by the scanner.
await mkdir(path.join(libraryDir, 'Vacation photos', 'Empty folder'), { recursive: true });
await mkdir(path.join(libraryDir, 'Pictures', '.git'), { recursive: true });
await writeFile(path.join(libraryDir, 'Pictures', '.git', 'ignored.jpg'), 'not a real image');
await writeFile(path.join(libraryDir, 'Pictures', 'notes.txt'), 'Photelly ignores non-media files.');

// An unselected folder for testing adding later.
const tripsDir = path.join(outDir, 'extra', 'Trips', 'Iceland');
await mkdir(tripsDir, { recursive: true });
const extraSpec = { w: 1800, h: 1200, style: 'lake', palette: 'lake', date: '2026-07-14T22:10:00', seed: 901 };
const extraPath = path.join(tripsDir, 'reykjavik-glow.jpg');
const extraRealPhoto = examplePhotoPath('extra/Trips/Iceland/reykjavik-glow.jpg');
const extraPipeline = extraRealPhoto
  ? sharp(extraRealPhoto, { failOn: 'none' }).rotate().resize({ width: extraSpec.w, height: extraSpec.h, fit: 'cover', position: 'attention' })
  : sharp(Buffer.from(makeSvg(extraSpec)));
if (extraRealPhoto) realPhotoCount += 1;
await extraPipeline.jpeg({ quality: 86, mozjpeg: true }).toFile(extraPath);
const extraDate = new Date(extraSpec.date);
await utimes(extraPath, extraDate, extraDate);

const roots = [...new Set(specs.map((spec) => spec.root))];
await writeFile(
  path.join(outDir, 'manifest.json'),
  JSON.stringify({ roots, libraryDir, extraFolder: path.join(outDir, 'extra', 'Trips'), files: manifest }, null, 2),
  'utf8',
);

console.log(
  `Generated ${manifest.length} fixture photos in ${libraryDir}` +
    (realPhotoCount > 0 ? ` (${realPhotoCount} from local CC0 example photos)` : ' (generated artwork)'),
);

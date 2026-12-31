// Downloads the 28 CC0 landscape photos used only for local screenshots/fixtures.
// The photos are written to the gitignored tests/.tmp/example-photos folder and are never
// committed; make-fixtures.mjs falls back to generated artwork when they are absent.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'tests', '.tmp', 'example-photos');

const PHOTOS = {
  1: 'File:A lake covered by fog (Unsplash).jpg',
  2: 'File:Alpine landscape (Unsplash).jpg',
  3: 'File:Austrian mountains over a lake (Unsplash).jpg',
  6: 'File:Autumn waterfalls near mountains (Unsplash).jpg',
  7: 'File:Aerial view of a New Zealand coast.jpg',
  8: 'File:Amalfi Coast, Amalfi, Italy (Unsplash QVU 5fjXWe0).jpg',
  9: 'File:Autumn forest near a mountain (Unsplash).jpg',
  10: 'File:Ancient Lakes from above (Unsplash).jpg',
  11: 'File:Aletsch Glacier, Bettmeralp, Switzerland (Unsplash).jpg',
  12: 'File:Aoraki Sunrise (Unsplash).jpg',
  13: 'File:Banff Mountains (Unsplash).jpg',
  14: 'File:Besseggen mountain ridge reflecting in a lake (Unsplash).jpg',
  15: 'File:Big Almaty Lake, Almaty, Kazakhstan (Unsplash).jpg',
  16: 'File:At the lakeside in the mountains (Unsplash).jpg',
  17: 'File:Beautiful mountain reflection (Unsplash).jpg',
  18: 'File:Beautiful mountainous scenery (Unsplash).jpg',
  19: 'File:Bear Lake Trailhead, Estes Park, United States (Unsplash).jpg',
  20: "File:Bird's-eye view of snowy mountains (Unsplash).jpg",
  21: 'File:Dawn-landscape-mountains-nature-3 (24243399521).jpg',
  24: 'File:Snow Capped Mountains Under Blue Sky And White Clouds-115045.jpg',
  25: 'File:Ancient Bristlecone Pine Forest, United States (Unsplash).jpg',
  26: 'File:Mountains-fog-green-beauty (23958764519).jpg',
  27: 'File:Landscape-nature-sky-desert (24244426371).jpg',
  28: 'File:Autumn carpathians (Unsplash).jpg',
  29: 'File:Azure lake in the tall mountains (Unsplash).jpg',
  30: 'File:Autumn woods across the lake (Unsplash).jpg',
  31: 'File:Banff landscape.jpeg',
  32: 'File:Autumn forest on a slope (Unsplash).jpg',
};

const SLOTS = {
  'Pictures/golden-hour.jpg': 12,
  'Pictures/city-dusk.jpg': 7,
  'Pictures/desk-setup.png': 27,
  'Pictures/Camera/2026-12/mountain-morning.jpg': 3,
  'Pictures/Camera/2026-12/forest-mist.jpg': 26,
  'Pictures/Camera/2026-12/snow-line.tif': 24,
  'Pictures/Screenshots/wallpaper-bloom.png': 17,
  'Pictures/Screenshots/ui-concept.webp': 32,
  'Pictures/Screenshots/chart-colors.webp': 30,
  'Pictures/Camera/2026-11/quiet-lake.jpg': 1,
  'Pictures/Camera/2026-11/autumn-road.jpg': 28,
  'Vacation photos/road-trip.jpg': 15,
  'Vacation photos/map-and-coffee.jpg': 21,
  'Vacation photos/Canada/lake-louise.jpg': 31,
  'Vacation photos/Canada/pine-trail.jpg': 9,
  'Vacation photos/Canada/harbor-night.jpg': 18,
  'Vacation photos/Italy/amalfi-coast.jpg': 8,
  'Vacation photos/Italy/trastevere.jpg': 14,
  'Vacation photos/Italy/gelato-stop.jpg': 10,
  'Vacation photos/Italy/tuscany-hills.jpg': 2,
  'Vacation photos/Sweden/archipelago.jpg': 16,
  'Vacation photos/Sweden/stockholm-old-town.jpg': 20,
  'Vacation photos/Sweden/northern-pines.jpg': 6,
  'Family photos/backyard-summer.jpg': 19,
  'Family photos/birthday-cake.jpg': 13,
  'Family photos/kitchen-dance.jpg': 11,
  'Family photos/sunday-pancakes.jpg': 25,
  'Family photos/Birthdays/Maya 7th/candles.jpg': 1,
  'Family photos/Birthdays/Maya 7th/party-lights.jpg': 12,
  'Family photos/Birthdays/Maya 7th/wish.jpg': 29,
  'extra/Trips/Iceland/reykjavik-glow.jpg': 31,
};

const ids = Object.keys(PHOTOS);
const titles = Object.values(PHOTOS);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const apiUrl =
  'https://commons.wikimedia.org/w/api.php?action=query&titles=' +
  encodeURIComponent(titles.join('|')) +
  '&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=1600&format=json&origin=*';

let data;
for (let attempt = 0; attempt < 5; attempt += 1) {
  await sleep(1500);
  const response = await fetch(apiUrl, {
    headers: { 'User-Agent': 'PhotellyGalleryAssets/1.0 (https://github.com/mildw4ve/photelly)' },
  });
  try {
    data = await response.json();
    if (data?.query) break;
  } catch {
    // Retry when the Commons search API is briefly busy.
  }
}
if (!data?.query) throw new Error('Could not fetch Wikimedia Commons metadata');

const pages = Object.values(data.query.pages);
const files = {};
await mkdir(outDir, { recursive: true });
for (const id of ids) {
  const title = PHOTOS[id];
  const page = pages.find((entry) => entry.title === title);
  const info = page?.imageinfo?.[0];
  const license = (info?.extmetadata?.LicenseShortName?.value ?? '').trim();
  if (!info || license !== 'CC0') {
    throw new Error(`Photo ${id} is not CC0 or missing: ${title} (${license || 'none'})`);
  }
  const response = await fetch(info.thumburl, {
    headers: { 'User-Agent': 'PhotellyGalleryAssets/1.0 (https://github.com/mildw4ve/photelly)' },
  });
  if (!response.ok) throw new Error(`Download failed for ${title}: ${response.status}`);
  const filename = `photo-${id}.jpg`;
  await writeFile(path.join(outDir, filename), Buffer.from(await response.arrayBuffer()));
  files[id] = filename;
  console.log(`${filename}  ${license}  ${title}`);
  await sleep(250);
}

const manifest = {};
for (const [slot, id] of Object.entries(SLOTS)) manifest[slot] = files[String(id)];
await writeFile(
  path.join(outDir, 'manifest.json'),
  JSON.stringify({ note: 'CC0 example photos for screenshots only; not committed to git.', slots: manifest }, null, 2),
  'utf8',
);
console.log(`Saved ${ids.length} CC0 example photos to ${path.relative(root, outDir)}`);

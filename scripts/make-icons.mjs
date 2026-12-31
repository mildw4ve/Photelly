import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';

/**
 * Renders the vector brand mark (build/icon-source.svg) into the Windows app icon, ICO and
 * small PNG preview. Keeping the source as a vector makes every size crisp and keeps the
 * packaged app tiny (a few KB instead of a multi-megabyte bitmap).
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const buildDir = path.join(root, 'build');
await mkdir(buildDir, { recursive: true });

const svgBuffer = await readFile(path.join(buildDir, 'icon-source.svg'));
const png512 = await sharp(svgBuffer).resize(512, 512).png().toBuffer();
await writeFile(path.join(buildDir, 'icon.png'), png512);

const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const buffers = [];
for (const size of sizes) {
  buffers.push(await sharp(svgBuffer).resize(size, size).png().toBuffer());
}
const ico = await pngToIco(buffers);
await writeFile(path.join(buildDir, 'icon.ico'), ico);

await writeFile(path.join(buildDir, 'icon-256.png'), await sharp(svgBuffer).resize(256, 256).png().toBuffer());
// Mirror for the README / docs.
await mkdir(path.join(root, 'docs', 'screenshots'), { recursive: true });
await writeFile(path.join(root, 'docs', 'screenshots', 'app-icon.png'), await sharp(svgBuffer).resize(256, 256).png().toBuffer());
console.log('Wrote build/icon.ico, build/icon.png, build/icon-256.png and docs/screenshots/app-icon.png');

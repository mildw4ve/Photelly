import assert from 'node:assert/strict';
import { access, mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';

/**
 * Smoke-tests the unpacked Windows build in release/win-unpacked.
 * Run `npm run package:dir` (or `npm run package`) and `node scripts/make-fixtures.mjs` first.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exePath = path.join(root, 'release', 'win-unpacked', 'Photelly.exe');
const manifestPath = path.join(root, 'tests', 'fixtures', 'manifest.json');
const artifacts = path.join(root, 'tests', 'artifacts');
const userData = path.join(root, 'tests', '.tmp', 'packaged-smoke');
const screenshotPath = path.join(artifacts, '10-packaged-gallery.png');

try {
  await access(exePath);
} catch {
  console.error('Packaged app not found. Run "npm run package:dir" first.');
  process.exit(1);
}
try {
  await access(manifestPath);
} catch {
  console.error('Fixtures not found. Run "npm run fixtures" first.');
  process.exit(1);
}

const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const seed = manifest.roots.map((name) => path.join(manifest.libraryDir, name)).join(path.delimiter);
await mkdir(artifacts, { recursive: true });
await rm(userData, { recursive: true, force: true });

const env = { ...process.env, PHOTELLY_USER_DATA: userData, PHOTELLY_SEED_FOLDERS: seed };
delete env.VITE_DEV_SERVER_URL;

const app = await electron.launch({
  executablePath: exePath,
  args: [],
  cwd: path.dirname(exePath),
  env,
  timeout: 60000,
});

const problems = [];
try {
  const page = await app.firstWindow();
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console.error: ${message.text()}`);
  });
  await page.waitForLoadState('domcontentloaded');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForSelector('.photo-card', { timeout: 30000 });
  await page.waitForFunction(
    () => {
      const images = [...document.querySelectorAll('.photo-card .thumb-img')];
      return images.length >= 10 && images.filter((img) => img.classList.contains('loaded') && img.naturalWidth > 0).length >= 10;
    },
    undefined,
    { timeout: 30000 },
  );
  const state = await page.evaluate(() => window.photelly.getState());
  assert.equal(state.items.length, 30);
  assert.equal(state.roots.length, 3);
  assert.ok(state.cacheBytes > 0, 'Sharp thumbnails should be generated inside the packaged app');

  const title = await page.locator('.page-heading h1').textContent();
  const subtitle = await page.locator('.page-subtitle').textContent();
  assert.equal(title, 'All Photos');
  assert.ok(subtitle.includes('30 photos, 0 videos'));

  // Verify sharp rendered actual thumbnails and the media protocol can open a full-size photo.
  const firstHit = page.locator('.photo-card .photo-card-hit').first();
  await firstHit.click();
  await page.waitForSelector('.viewer-image.loaded', { timeout: 20000 });
  const natural = await page.locator('.viewer-image').evaluate((img) => img.naturalWidth);
  assert.ok(natural > 500, 'packaged media protocol should deliver the original image');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="photo-viewer"]', { state: 'detached' });
  await page.waitForTimeout(500);
  await page.screenshot({ path: screenshotPath });

  assert.deepEqual(problems, [], `packaged renderer errors:\n${problems.join('\n')}`);
  console.log(`Packaged smoke test passed: ${state.items.length} items, ${state.roots.length} roots, ${Math.round(state.cacheBytes / 1024)} KB thumbnails, ${natural}px viewer image.`);
  console.log(`Screenshot: tests/artifacts/10-packaged-gallery.png`);
} finally {
  await app.close();
}

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import electronPath from 'electron';
import { _electron as electron } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(await readFile(path.join(root, 'tests', 'fixtures', 'manifest.json'), 'utf8'));
const artifacts = path.join(root, 'tests', 'artifacts');
const tmp = path.join(root, 'tests', '.tmp');
const userDataA = path.join(tmp, 'e2e-userdata-a');
const userDataB = path.join(tmp, 'e2e-userdata-b');
const seedRoots = manifest.roots.map((name) => path.join(manifest.libraryDir, name));
const seedEnv = seedRoots.join(path.delimiter);
const emptyFolder = path.join(manifest.libraryDir, 'Vacation photos', 'Empty folder');
const clipsDir = path.join(root, 'tests', 'fixtures', 'extra', 'Clips');

await mkdir(artifacts, { recursive: true });
await mkdir(tmp, { recursive: true });
await rm(userDataA, { recursive: true, force: true });
await rm(userDataB, { recursive: true, force: true });
await rm(clipsDir, { recursive: true, force: true });

const results = [];
let stepNo = 0;
function pass(label, detail = '') {
  stepNo += 1;
  results.push({ label, detail });
  console.log(`  ok ${String(stepNo).padStart(2, '0')} ${label}${detail ? ` — ${detail}` : ''}`);
}
function section(title) {
  console.log(`\n${title}`);
}

async function launch({ userData, seed }) {
  const env = { ...process.env, PHOTELLY_USER_DATA: userData };
  delete env.VITE_DEV_SERVER_URL;
  if (seed) env.PHOTELLY_SEED_FOLDERS = seed;
  else delete env.PHOTELLY_SEED_FOLDERS;
  const app = await electron.launch({
    executablePath: electronPath,
    args: ['.'],
    cwd: root,
    env,
    timeout: 60000,
  });
  const page = await app.firstWindow();
  const problems = [];
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console.error: ${message.text()}`);
  });
  await page.waitForLoadState('domcontentloaded');
  await page.setViewportSize({ width: 1440, height: 900 });
  return { app, page, problems };
}

async function getState(page) {
  return page.evaluate(() => window.photelly.getState());
}

async function waitForNativeTheme(app, expected, timeout = 8000) {
  const deadline = Date.now() + timeout;
  let last = '';
  while (Date.now() < deadline) {
    last = await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource);
    if (last === expected) return last;
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error(`Expected nativeTheme.themeSource "${expected}", got "${last}"`);
}

/** Waits until the renderer's data-theme matches the OS appearance resolved by Electron. */
async function waitForSystemResolved(page, app, timeout = 8000) {
  const deadline = Date.now() + timeout;
  let expected = '';
  let actual = '';
  while (Date.now() < deadline) {
    expected = await app.evaluate(({ nativeTheme }) => (nativeTheme.shouldUseDarkColors ? 'dark' : 'light'));
    actual = await page.evaluate(() => document.documentElement.dataset.theme ?? '');
    if (expected === actual) return actual;
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error(`Expected data-theme "${expected}" from system appearance, got "${actual}"`);
}

async function waitForState(page, predicate, timeout = 30000) {
  // Polling the bridge directly avoids eval inside the page (the production CSP forbids unsafe-eval).
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    last = await getState(page);
    if (predicate(last)) return last;
    await page.waitForTimeout(90);
  }
  throw new Error(`Timed out waiting for library state: ${predicate}`);
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function treeRow(page, label) {
  return page
    .locator('.folder-tree .tree-row')
    .filter({ has: page.locator('.tree-label', { hasText: new RegExp(`^${escapeRegex(label)}$`) }) });
}

function navRow(page, label) {
  return page
    .locator('.side-nav .nav-row')
    .filter({ has: page.locator('.nav-label', { hasText: new RegExp(`^${escapeRegex(label)}$`) }) });
}

async function expectHeading(page, title, subtitlePart) {
  try {
    await page.waitForFunction(
      ({ expectedTitle, expectedPart }) => {
        const heading = document.querySelector('.page-heading h1')?.textContent;
        const subtitle = document.querySelector('.page-subtitle')?.textContent ?? '';
        return heading === expectedTitle && (!expectedPart || subtitle.includes(expectedPart));
      },
      { expectedTitle: title, expectedPart: subtitlePart ?? '' },
      { timeout: 10000 },
    );
  } catch {
    const actualTitle = await page.locator('.page-heading h1').textContent().catch(() => '(missing)');
    const actualSubtitle = await page.locator('.page-subtitle').textContent().catch(() => '(missing)');
    throw new Error(
      `Expected heading "${title}" with subtitle containing "${subtitlePart ?? ''}", got "${actualTitle}" / "${actualSubtitle}"`,
    );
  }
}

async function waitForVisibleImages(page, minimum = 1) {
  await page.waitForFunction(
    (min) => {
      const images = [...document.querySelectorAll('.photo-card .thumb-img')];
      const loaded = images.filter((image) => image.complete && image.naturalWidth > 0);
      return loaded.length >= min;
    },
    minimum,
    { timeout: 30000 },
  );
}

async function waitForAllVisibleImages(page) {
  await page.waitForFunction(
    () => {
      const images = [...document.querySelectorAll('.photo-card .thumb-img')];
      return images.length > 0 && images.every((image) => image.classList.contains('loaded') && image.complete && image.naturalWidth > 0);
    },
    undefined,
    { timeout: 30000 },
  );
}

async function toastText(page, expectedSubstring) {
  await page.waitForFunction(
    (needle) => [...document.querySelectorAll('.toast-message')].some((el) => (el.textContent ?? '').includes(needle)),
    expectedSubstring,
    { timeout: 15000 },
  );
  const texts = await page.locator('.toast-message').allTextContents();
  return (texts.find((text) => text.includes(expectedSubstring)) ?? texts[texts.length - 1] ?? '').trim();
}

async function screenshot(page, name) {
  const target = path.join(artifacts, name);
  await page.screenshot({ path: target });
  console.log(`     screenshot -> tests/artifacts/${name}`);
}

const execFileAsync = promisify(execFile);

/** Reads the real Windows clipboard: file drop list entries + whether a bitmap is present. */
async function clipboardState() {
  const script = [
    'Add-Type -AssemblyName System.Windows.Forms',
    '$list = [System.Windows.Forms.Clipboard]::GetFileDropList()',
    'foreach ($entry in $list) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$entry)) }',
    "'IMG=' + [System.Windows.Forms.Clipboard]::ContainsImage()",
  ].join('; ');
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-STA', '-Command', script],
    { windowsHide: true, timeout: 15000 },
  );
  const lines = `${stdout}`
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return {
    image: lines.includes('IMG=True'),
    files: lines
      .filter((line) => !line.startsWith('IMG='))
      .map((line) => Buffer.from(line, 'base64').toString('utf8')),
  };
}

async function toastIds(page) {
  return page.locator('.toast').evaluateAll((els) => els.map((el) => el.getAttribute('data-toast-id')));
}

/** Waits for a newly created toast (by id) containing the expected text. */
async function waitForNewToast(page, existingIds, expected, timeout = 20000) {
  await page.waitForFunction(
    ({ expectedText, beforeIds }) =>
      [...document.querySelectorAll('.toast')].some((el) => {
        const id = el.getAttribute('data-toast-id');
        return !beforeIds.includes(id) && (el.textContent ?? '').includes(expectedText);
      }),
    { expectedText: expected, beforeIds: existingIds },
    { timeout },
  );
  const texts = await page.locator('.toast .toast-message').allTextContents();
  return (texts.find((text) => text.includes(expected)) ?? '').trim();
}

/** Clicks something and waits for a newly created toast containing the expected text. */
async function clickAndWaitToast(page, locator, expected, timeout = 20000) {
  const before = await toastIds(page);
  await locator.click();
  return waitForNewToast(page, before, expected, timeout);
}

function sortedCopy(list) {
  return [...list].sort((a, b) => a.localeCompare(b));
}

function selectionActions(page) {
  return page.locator('[data-testid="selection-actions"]');
}

// ===========================================================================
// Profile A — seeded library, full feature pass
// ===========================================================================
section('Profile A — gallery, folders, favorites, search, sort, filters, viewer, settings');

const runA = await launch({ userData: userDataA, seed: seedEnv });
let { app, page, problems } = runA;

try {
  await page.waitForSelector('.photo-card', { timeout: 30000 });
  await waitForVisibleImages(page, 12);
  await waitForState(page, (s) => s.roots.length === 3 && !s.scanning);
  const initial = await getState(page);
  assert.equal(initial.items.length, 30);
  assert.equal(initial.roots.map((r) => r.name).join(','), 'Pictures,Vacation photos,Family photos');
  assert.equal(initial.items.filter((i) => i.kind === 'image').length, 30);
  // 3 roots + their first-level children: Camera, Screenshots, Canada, Italy, Sweden, Birthdays.
  assert.equal(await page.locator('.folder-tree .tree-row').count(), 9);
  pass('seeded library indexed', '30 photos · 3 roots · 9 visible tree rows');

  assert.equal((await page.locator('.side-section .section-label').first().textContent())?.trim(), 'Library');
  assert.equal(await page.locator('.side-section').count(), 1, 'only the Library section remains in the sidebar');
  assert.equal(await page.locator('.side-section[aria-label="This PC"], .side-status-row, .library-manage-btn, .library-card:not(.scanning-card)').count(), 0);
  pass('sidebar shows Library tree without Local library section', 'Folders → Library; This PC / Local library block removed');

  // Clicking "Library" selects All Photos; only the right-hand arrow toggles the tree.
  await treeRow(page, 'Pictures').locator('.tree-main').click();
  await expectHeading(page, 'Pictures', '11 photos, 0 videos');
  assert.equal(await page.locator('.folder-tree').count(), 1);
  await page.locator('.side-section-toggle').click();
  await expectHeading(page, 'All Photos', '30 photos, 0 videos');
  assert.equal(await page.locator('.folder-tree').count(), 1, 'clicking Library must not collapse the tree');
  assert.equal(await page.locator('.section-chevron-btn').getAttribute('aria-expanded'), 'true');
  await page.locator('.section-chevron-btn').click();
  await page.waitForSelector('.folder-tree', { state: 'detached' });
  assert.equal(await page.locator('.section-chevron-btn').getAttribute('aria-expanded'), 'false');
  await page.locator('.section-chevron-btn').click();
  await page.waitForSelector('.folder-tree');
  assert.equal(await page.locator('.section-chevron-btn').getAttribute('aria-expanded'), 'true');
  await page.locator('.side-section-toggle').click();
  await expectHeading(page, 'All Photos', '30 photos, 0 videos');
  pass('Library header selects all photos; only its arrow collapses/expands', 'tree stays open on label click; chevron toggles');

  const initialTheme = await page.evaluate(() => {
    const prefs = JSON.parse(localStorage.getItem('photelly.ui.v1') ?? '{}');
    return { pref: prefs.theme, data: document.documentElement.dataset.theme };
  });
  const osTheme = await app.evaluate(({ nativeTheme }) => (nativeTheme.shouldUseDarkColors ? 'dark' : 'light'));
  assert.equal(initialTheme.pref, 'system', 'fresh profile should default to System theme');
  assert.equal(initialTheme.data, osTheme, 'System theme should resolve to the OS appearance');
  assert.equal(await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource), 'system');
  pass('default theme follows system setting', `preference=system · OS ${osTheme} · data-theme=${initialTheme.data}`);

  await expectHeading(page, 'All Photos', '30 photos, 0 videos');
  assert.equal(await page.locator('.page-heading .brand-logo').count(), 1);
  const domCards = await page.locator('.photo-card').count();
  assert.ok(domCards >= 12 && domCards < 30, `expected virtualized subset, got ${domCards}`);
  const headingText = await page.locator('.group-heading').first().textContent();
  assert.equal(headingText, 'December 2026');
  pass('gallery justified + virtualized', `${domCards} cards in DOM; first group "${headingText}"`);

  const firstRow = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.photo-card')].slice(0, 4).map((el) => el.getBoundingClientRect());
    return cards.map((r) => ({ top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right), height: Math.round(r.height) }));
  });
  assert.ok(firstRow[0].top === firstRow[1].top && firstRow[1].top === firstRow[2].top, 'first row cards share a top edge');
  assert.ok(Math.abs(firstRow[0].height - firstRow[1].height) <= 1, 'first row shares a height');
  assert.ok(firstRow[0].left < firstRow[1].left && firstRow[1].left < firstRow[2].left);
  pass('justified row geometry', `row top ${firstRow[0].top}px, height ${firstRow[0].height}px`);
  await waitForAllVisibleImages(page);
  await page.waitForTimeout(450);
  await screenshot(page, '01-gallery-1440.png');

  // -------------------------------------------------------------------------
  // Clean cards, integer geometry, scroll cache (anti-flicker)
  // -------------------------------------------------------------------------
  assert.equal(await page.locator('.source-badge').count(), 0, 'folder badges over thumbnails are removed');
  assert.equal(await page.locator('.photo-card-hit .source-badge').count(), 0);
  const cardGeometry = await page.evaluate(() =>
    [...document.querySelectorAll('.photo-card')].slice(0, 10).map((el) => {
      const rect = el.getBoundingClientRect();
      return { left: rect.left, top: rect.top, width: rect.width, height: rect.height, ratio: rect.width / rect.height };
    }),
  );
  assert.ok(cardGeometry.length >= 8);
  assert.ok(
    cardGeometry.every(
      (g) => Number.isInteger(g.left) && Number.isInteger(g.top) && Number.isInteger(g.width) && Number.isInteger(g.height),
    ),
    `card rects should be whole pixels, got ${JSON.stringify(cardGeometry.slice(0, 2))}`,
  );
  assert.ok(
    cardGeometry.every((g) => g.ratio <= 1.51),
    `cards should be at most 3:2, got ${Math.max(...cardGeometry.map((g) => g.ratio)).toFixed(2)}`,
  );
  pass('folder badges removed + whole-pixel card geometry (max 3:2)', 'no source badges; integer pixels; widest card ≤ 1.5:1');

  const gallery = page.locator('[data-testid="gallery-scroll"]');
  const galleryHeight = await gallery.evaluate((el) => el.scrollHeight);
  await page.evaluate(() => {
    const scroller = document.querySelector('[data-testid="gallery-scroll"]');
    scroller.scrollTop = scroller.scrollHeight;
    scroller.dispatchEvent(new Event('scroll'));
  });
  await page.waitForTimeout(500);
  await waitForAllVisibleImages(page);
  await page.evaluate(() => {
    const scroller = document.querySelector('[data-testid="gallery-scroll"]');
    scroller.scrollTop = Math.round(scroller.scrollHeight * 0.45);
    scroller.dispatchEvent(new Event('scroll'));
  });
  await page.waitForTimeout(500);
  await waitForAllVisibleImages(page);
  const remountState = await page.evaluate(async () => {
    const scroller = document.querySelector('[data-testid="gallery-scroll"]');
    scroller.scrollTop = 0;
    scroller.dispatchEvent(new Event('scroll'));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const images = [...document.querySelectorAll('.photo-card .thumb-img')];
    return {
      count: images.length,
      withoutLoadedClass: images.filter((img) => !img.classList.contains('loaded')).length,
      notOpaque: images.filter((img) => getComputedStyle(img).opacity !== '1').length,
      skeletons: document.querySelectorAll('.photo-card .thumb-skeleton').length,
      transforms: images.filter((img) => getComputedStyle(img).transform !== 'none').length,
    };
  });
  assert.ok(remountState.count >= 8);
  assert.equal(remountState.withoutLoadedClass, 0, 'remounted rows must start with loaded thumbnails');
  assert.equal(remountState.notOpaque, 0, 'remounted thumbnails must be fully opaque immediately');
  assert.equal(remountState.skeletons, 0, 'no shimmering skeleton should flash on previously loaded rows');
  assert.equal(remountState.transforms, 0, 'thumbnails should not animate transforms while scrolling');
  pass(
    'virtualized rows remount from the thumbnail cache without placeholder flicker',
    `scrolled ${Math.round(galleryHeight)}px gallery down and back; ${remountState.count} cards instantly loaded`,
  );
  await page.waitForTimeout(250);

  // -------------------------------------------------------------------------
  // Ctrl + wheel gallery scaling (and its Settings option)
  // -------------------------------------------------------------------------
  const galleryBox = await gallery.boundingBox();
  assert.ok(galleryBox, 'gallery should be visible');
  const pointerX = galleryBox.x + galleryBox.width / 2;
  const pointerY = galleryBox.y + Math.min(220, galleryBox.height / 2);
  const densityStart = Number(await gallery.getAttribute('data-density'));
  const heightStart = await page.locator('.photo-card').first().evaluate((el) => el.getBoundingClientRect().height);
  await page.mouse.move(pointerX, pointerY);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -300);
  await page.keyboard.up('Control');
  await page.waitForFunction(
    (before) => Number(document.querySelector('[data-testid="gallery-scroll"]')?.getAttribute('data-density')) > before + 10,
    densityStart,
  );
  const densityUp = Number(await gallery.getAttribute('data-density'));
  const heightUp = await page.locator('.photo-card').first().evaluate((el) => el.getBoundingClientRect().height);
  assert.ok(heightUp > heightStart + 10, `row height should grow with Ctrl + wheel up (${heightStart} → ${heightUp})`);
  assert.equal(await gallery.evaluate((el) => el.scrollTop), 0, 'Ctrl + wheel should not scroll the gallery');
  await page.waitForSelector('.scale-hud.visible');
  const hudText = ((await page.locator('.scale-hud.visible').textContent()) ?? '').replace(/\s+/g, ' ').trim();
  assert.ok(hudText.includes(`${densityUp} px`), `HUD should show the new scale, got "${hudText}"`);
  pass('Ctrl + wheel up scales the gallery grid larger', `${densityStart}px → ${densityUp}px; HUD "${hudText}"`);

  await page.mouse.move(pointerX, pointerY);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, 300);
  await page.keyboard.up('Control');
  await page.waitForFunction(
    (before) => Number(document.querySelector('[data-testid="gallery-scroll"]')?.getAttribute('data-density')) < before - 10,
    densityUp,
  );
  const densityDown = Number(await gallery.getAttribute('data-density'));
  pass('Ctrl + wheel down scales the gallery grid smaller', `${densityUp}px → ${densityDown}px`);

  // Reset to the default density through the grid-size popover.
  await page.getByRole('button', { name: /^Grid size:/ }).click();
  await page.locator('.popover .density-preset').filter({ hasText: 'Comfortable' }).click();
  await page.waitForFunction(
    (before) => Number(document.querySelector('[data-testid="gallery-scroll"]')?.getAttribute('data-density')) === before,
    densityStart,
  );
  await page.keyboard.press('Escape');
  await page.waitForSelector('.popover', { state: 'detached' });

  // Turn the Ctrl + wheel option off in Settings.
  await page.getByRole('button', { name: 'Settings and folders' }).click();
  await page.waitForSelector('[data-testid="settings-modal"]');
  const wheelRow = page.locator('.pref-row').filter({ hasText: 'Ctrl + wheel scales grid' });
  const wheelSwitch = wheelRow.locator('.switch');
  assert.equal(await wheelSwitch.getAttribute('aria-checked'), 'true');
  await clickAndWaitToast(page, wheelSwitch, 'grid scaling is off');
  assert.equal(await wheelSwitch.getAttribute('aria-checked'), 'false');
  await page.locator('.settings-modal .modal-close').click();
  await page.waitForSelector('[data-testid="settings-modal"]', { state: 'detached' });
  await page.waitForTimeout(200);
  const densityBeforeOff = Number(await gallery.getAttribute('data-density'));
  await page.mouse.move(pointerX, pointerY);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -300);
  await page.keyboard.up('Control');
  await page.waitForTimeout(500);
  assert.equal(Number(await gallery.getAttribute('data-density')), densityBeforeOff, 'density must stay fixed while option is off');
  assert.equal(await page.locator('.scale-hud.visible').count(), 0);
  pass('Ctrl + wheel option can be disabled in Settings', 'density unchanged, no scale HUD');

  await page.getByRole('button', { name: 'Settings and folders' }).click();
  await page.waitForSelector('[data-testid="settings-modal"]');
  await clickAndWaitToast(
    page,
    page.locator('.pref-row').filter({ hasText: 'Ctrl + wheel scales grid' }).locator('.switch'),
    'now resizes the gallery grid',
  );
  assert.equal(
    await page.locator('.pref-row').filter({ hasText: 'Ctrl + wheel scales grid' }).locator('.switch').getAttribute('aria-checked'),
    'true',
  );
  await page.locator('.settings-modal .modal-close').click();
  await page.waitForSelector('[data-testid="settings-modal"]', { state: 'detached' });
  await page.waitForTimeout(200);
  pass('Ctrl + wheel option re-enabled from Settings', 'saved in UI preferences');

  // -------------------------------------------------------------------------
  // Multi-select (Ctrl + click, Shift + click), context menu, clipboard
  // -------------------------------------------------------------------------
  const cardHits = page.locator('.photo-card .photo-card-hit');
  for (let i = 0; i < 3; i++) await cardHits.nth(i).click({ modifiers: ['Control'] });
  assert.equal(await page.locator('[data-testid="photo-viewer"]').count(), 0, 'Ctrl + click should not open the viewer');
  assert.equal(await page.locator('.photo-card.selected').count(), 3);
  assert.equal(
    await page.locator('.photo-card.selection-active').count(),
    await page.locator('.photo-card').count(),
    'every card shows its selection circle while a selection exists',
  );
  const actionsText3 = ((await selectionActions(page).textContent()) ?? '').replace(/\s+/g, ' ').trim();
  assert.ok(actionsText3.includes('3 selected') && actionsText3.includes('Copy 3 files') && actionsText3.includes('Copy 3 images'));
  pass('Ctrl + click selects multiple cards without opening the viewer', actionsText3);

  await cardHits.nth(4).click({ modifiers: ['Shift'] });
  await page.waitForFunction(() => document.querySelectorAll('.photo-card.selected').length === 5);
  assert.ok(((await selectionActions(page).textContent()) ?? '').includes('5 selected'));
  await cardHits.nth(4).click({ modifiers: ['Control'] });
  await cardHits.nth(3).click({ modifiers: ['Control'] });
  await page.waitForFunction(() => document.querySelectorAll('.photo-card.selected').length === 3);
  pass('Shift + click extends selection as a range; Ctrl + click toggles items off', '3 → 5 → 3 selected');

  const selectedNames = await page
    .locator('.photo-card.selected .photo-card-hit')
    .evaluateAll((els) => els.map((el) => (el.getAttribute('aria-label') ?? '').replace(/^Open /, '').replace(/, video$/, '')));
  assert.equal(selectedNames.length, 3);
  const stateForPaths = await getState(page);
  const expectedPaths = selectedNames.map((name) => stateForPaths.items.find((item) => item.name === name)?.path);
  assert.ok(expectedPaths.every(Boolean), 'selected fixtures should resolve to paths');

  // Context menu on a member of a multi-selection.
  await page.locator('.photo-card.selected').nth(1).click({ button: 'right' });
  await page.waitForSelector('[data-testid="context-menu"]');
  const menu = page.locator('[data-testid="context-menu"]');
  assert.equal(await menu.locator('.context-menu-heading').textContent(), '3 items selected');
  assert.deepEqual(await menu.locator('.menu-item').allTextContents(), [
    'Copy 3 images',
    'Copy 3 files',
    'Copy to…',
    'Move to…',
    'Properties',
    'Delete',
  ]);
  // Dismiss earlier informational toasts programmatically (no outside pointerdown, so the menu stays open).
  await page.evaluate(() => {
    for (const button of document.querySelectorAll('.toast-close')) button.click();
  });
  await page.waitForFunction(() => document.querySelectorAll('.toast').length === 0);
  await page.waitForTimeout(250);
  await screenshot(page, '10-multi-select-menu.png');

  const imagesToast = await clickAndWaitToast(page, menu.locator('[data-action="copy-images"]'), 'Copied 3 images');
  const clipImages = await clipboardState();
  assert.equal(clipImages.image, true, 'multi-image copy should also provide a bitmap preview');
  assert.deepEqual(sortedCopy(clipImages.files), sortedCopy(expectedPaths), 'clipboard should contain all 3 image files');
  pass('right-click → Copy 3 images (multi-select)', `${imagesToast} · file list + bitmap verified on Windows clipboard`);

  await page.locator('.photo-card.selected').nth(1).click({ button: 'right' });
  await page.waitForSelector('[data-testid="context-menu"]');
  const filesToast = await clickAndWaitToast(page, page.locator('[data-testid="context-menu"] [data-action="copy-files"]'), 'Copied 3 files');
  const clipFiles = await clipboardState();
  assert.deepEqual(sortedCopy(clipFiles.files), sortedCopy(expectedPaths));
  assert.equal(clipFiles.image, false, 'Copy files should not leave a bitmap on the clipboard');
  pass('right-click → Copy 3 files (multi-select)', filesToast);

  const toolbarToast = await clickAndWaitToast(
    page,
    selectionActions(page).getByRole('button', { name: 'Copy 3 files' }),
    'Copied 3 files',
  );
  assert.deepEqual(sortedCopy((await clipboardState()).files), sortedCopy(expectedPaths));
  pass('selection toolbar Copy files uses the same clipboard pipeline', toolbarToast);

  const toastIdsBeforeCtrlC = await toastIds(page);
  await page.keyboard.press('Control+c');
  await waitForNewToast(page, toastIdsBeforeCtrlC, 'Copied 3 files');
  assert.deepEqual(sortedCopy((await clipboardState()).files), sortedCopy(expectedPaths));
  pass('Ctrl + C copies the current selection', '3 files on clipboard');

  // Right-clicking a card outside the selection narrows the selection to that card.
  await cardHits.nth(3).click({ button: 'right' });
  await page.waitForSelector('[data-testid="context-menu"]');
  await page.waitForFunction(() => document.querySelectorAll('.photo-card.selected').length === 1);
  const singleName = (await page.locator('.photo-card.selected .photo-card-hit').getAttribute('aria-label'))?.replace(/^Open /, '');
  assert.equal(singleName, 'forest-mist.jpg');
  assert.equal(await menu.locator('.context-menu-heading').textContent(), 'forest-mist.jpg');
  assert.deepEqual(
    await menu.locator('.menu-item').allTextContents(),
    [
      'Open',
      'Open in default app',
      'Show in File Explorer',
      'Copy image',
      'Copy file',
      'Copy to…',
      'Move to…',
      'Properties',
      'Delete',
    ],
  );
  pass('right-clicking an unselected card narrows selection to that card', 'forest-mist.jpg context menu');

  const oneImageToast = await clickAndWaitToast(page, menu.locator('[data-action="copy-images"]'), 'Copied image to the clipboard.');
  const clipOneImage = await clipboardState();
  assert.equal(clipOneImage.image, true);
  assert.equal(clipOneImage.files.length, 0, 'single Copy image should be a bitmap, not a file list');
  pass('single-card Copy image writes a bitmap to the clipboard', oneImageToast);

  const singlePath = stateForPaths.items.find((item) => item.name === 'forest-mist.jpg')?.path;
  assert.ok(singlePath);
  await page.locator('.photo-card.selected').click({ button: 'right' });
  await page.waitForSelector('[data-testid="context-menu"]');
  const oneFileToast = await clickAndWaitToast(
    page,
    page.locator('[data-testid="context-menu"] [data-action="copy-files"]'),
    'Copied 1 file to the clipboard.',
  );
  const clipOneFile = await clipboardState();
  assert.deepEqual(clipOneFile.files, [singlePath]);
  assert.equal(clipOneFile.image, false);
  pass('single-card Copy file writes the real file to the clipboard', oneFileToast);

  // Clear selection with Escape, then select everything with Ctrl+A.
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelectorAll('.photo-card.selected').length === 0);
  assert.equal(await selectionActions(page).count(), 0);
  assert.equal(await page.locator('.select-check.selected').count(), 0);
  pass('Escape clears the multi-selection', 'selection toolbar dismissed');

  await page.keyboard.press('Control+a');
  await page.waitForFunction(() => (document.querySelector('[data-testid="selection-actions"]')?.textContent ?? '').includes('30 selected'));
  const selectAllText = ((await selectionActions(page).textContent()) ?? '').replace(/\s+/g, ' ').trim();
  assert.ok(selectAllText.includes('Copy 30 files') && selectAllText.includes('Copy 30 images'));
  assert.equal(
    await page.locator('.photo-card.selected').count(),
    await page.locator('.photo-card').count(),
    'all mounted cards are selected when everything is selected',
  );
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelectorAll('.photo-card.selected').length === 0);
  pass('Ctrl + A selects all 30 items; Escape clears', selectAllText);
  await page.waitForTimeout(500);

  // Sidebar folder tree + subfolder navigation.
  await treeRow(page, 'Vacation photos').locator('.tree-main').click();
  await expectHeading(page, 'Vacation photos', '12 photos, 0 videos');
  await treeRow(page, 'Canada').locator('.tree-main').click();
  await expectHeading(page, 'Canada', '3 photos, 0 videos · in Vacation photos › Canada');
  assert.ok((await treeRow(page, 'Canada').getAttribute('class'))?.includes('active'));
  assert.ok((await treeRow(page, 'Vacation photos').getAttribute('class'))?.includes('trail'));
  pass('subfolder selection filters gallery', 'Vacation photos › Canada — 3 photos');

  await treeRow(page, 'Pictures').locator('.tree-main').click();
  await expectHeading(page, 'Pictures', '11 photos, 0 videos');
  await treeRow(page, 'Camera').locator('.tree-chevron').click();
  await page.waitForSelector('.folder-tree .tree-label:text-is("2026-12")');
  await treeRow(page, '2026-12').locator('.tree-main').click();
  await expectHeading(page, '2026-12', '3 photos, 0 videos · in Pictures › Camera › 2026-12');
  await waitForAllVisibleImages(page);
  pass('deep subfolder expands and filters', 'Pictures › Camera › 2026-12 — 3 photos');
  await page.waitForTimeout(450);
  await screenshot(page, '02-subfolder-deep.png');

  await treeRow(page, 'Birthdays').locator('.tree-chevron').click();
  await treeRow(page, 'Maya 7th').locator('.tree-main').click();
  await expectHeading(page, 'Maya 7th', '3 photos, 0 videos · in Family photos › Birthdays › Maya 7th');
  pass('three-level folder path works', 'Family photos › Birthdays › Maya 7th');

  // Favorites from the grid.
  await navRow(page, 'Gallery').click();
  await expectHeading(page, 'All Photos', '30 photos, 0 videos');
  await waitForVisibleImages(page, 10);
  const firstCard = page.locator('.photo-card').first();
  const firstName = (await firstCard.locator('.photo-card-hit').getAttribute('aria-label')).replace(/^Open /, '');
  await firstCard.hover();
  await firstCard.locator('.fav-btn').click();
  await page.waitForSelector('.fav-btn.active');
  await waitForState(page, (s) => s.favoriteIds.length === 1);
  assert.equal((await navRow(page, 'Favorites').textContent())?.includes('1'), true);
  await navRow(page, 'Favorites').click();
  await expectHeading(page, 'Favorites', '1 photo, 0 videos');
  await page.waitForFunction(() => document.querySelectorAll('.photo-card').length === 1);
  pass('favorite toggled from grid + Favorites view', firstName);

  // Search.
  await navRow(page, 'Gallery').click();
  const search = page.locator('.titlebar-search input');
  await search.fill('canada');
  await expectHeading(page, 'All Photos', '3 results · 3 photos, 0 videos');
  await page.waitForFunction(() => document.querySelectorAll('.photo-card').length === 3);
  pass('search scopes to folder paths', 'canada → 3 results');
  await search.fill('lake');
  await page.waitForFunction(() => {
    const sub = document.querySelector('.page-subtitle')?.textContent ?? '';
    return sub.startsWith('2 results');
  });
  assert.equal(await page.locator('.photo-card').count(), 2);
  pass('search matches file names', 'lake → 2 results');
  await search.fill('zzzz-nothing');
  await page.waitForSelector('[data-testid="empty-state"]');
  assert.ok((await page.locator('[data-testid="empty-state"] h2').textContent())?.includes('No results for “zzzz-nothing”'));
  await page.locator('[data-testid="empty-state"]').getByRole('button', { name: 'Clear search' }).click();
  await expectHeading(page, 'All Photos', '30 photos, 0 videos');
  await search.fill('canada');
  await search.press('Escape');
  await expectHeading(page, 'All Photos', '30 photos, 0 videos');
  pass('empty search state + clear + Escape', 'restored 30 photos');

  // Sort.
  const sortButton = page.getByRole('button', { name: /^Sort:/ });
  await sortButton.click();
  await page.getByRole('menuitemradio', { name: 'Name (A–Z)' }).click();
  await page.waitForFunction(() => !document.querySelector('.group-heading'));
  await waitForVisibleImages(page, 5);
  const firstNameAsc = await page.locator('.photo-card .photo-card-hit').first().getAttribute('aria-label');
  assert.equal(firstNameAsc, 'Open amalfi-coast.jpg');
  pass('sort Name A–Z removes date groups', 'first card amalfi-coast.jpg');

  const allState = await getState(page);
  const largest = [...allState.items].sort((a, b) => b.size - a.size)[0];
  await page.getByRole('button', { name: /^Sort:/ }).click();
  await page.getByRole('menuitemradio', { name: 'Largest first' }).click();
  await page.waitForFunction(
    (expected) => document.querySelector('.photo-card .photo-card-hit')?.getAttribute('aria-label') === `Open ${expected}`,
    largest.name,
  );
  pass('sort Largest first', `first card ${largest.name} (${largest.size} bytes)`);

  await page.getByRole('button', { name: /^Sort:/ }).click();
  await page.getByRole('menuitemradio', { name: 'Newest first' }).click();
  await page.waitForSelector('.group-heading');
  pass('sort back to Newest first', 'date group restored');

  // Filters.
  await page.getByRole('button', { name: /^Filter photos/ }).click();
  await page.locator('.popover .segment').filter({ hasText: 'Videos' }).click();
  await page.waitForSelector('[data-testid="empty-state"]');
  assert.equal(await page.locator('[data-testid="empty-state"] h2').textContent(), 'Nothing matches these filters');
  await page.locator('.popover .menu-item').filter({ hasText: 'Reset filters' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.photo-card').length > 5);
  // The filter popover stays open after Reset, so the favorites-only switch is immediately available.
  await page.locator('.popover .switch').click();
  await page.waitForFunction(() => document.querySelectorAll('.photo-card').length === 1);
  assert.ok((await page.locator('.page-subtitle').textContent())?.startsWith('1 result · 1 photo'));
  pass('media type + favorites-only filters', 'Videos → empty state; Favorites only → 1 item');
  await page.locator('.popover .menu-item').filter({ hasText: 'Reset filters' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.photo-card').length > 5);
  await page.keyboard.press('Escape');
  pass('filter reset restores library', '30 photos');

  // More menu: rescan + About dialog.
  await page.getByRole('button', { name: 'More options' }).click();
  await page.locator('.popover .menu-item').filter({ hasText: 'Rescan library' }).click();
  const rescanToast = await toastText(page, 'Library is up to date.');
  await waitForState(page, (s) => !s.scanning && s.roots.length === 3);
  pass('rescan from More menu', rescanToast);
  await page.getByRole('button', { name: 'More options' }).click();
  await page.locator('.popover .menu-item').filter({ hasText: 'About Photelly' }).click();
  await page.waitForSelector('[data-testid="about-modal"]');
  assert.equal(await page.locator('.about-shortcuts dl > div').count(), 12);
  assert.ok((await page.locator('[data-testid="about-modal"]').textContent())?.includes('inspired by the classic Microsoft Photos app'));
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="about-modal"]', { state: 'detached' });
  pass('About dialog opens from More and closes with Escape', '12 shortcuts listed');

  // Density.
  const heightBefore = await page.locator('.photo-card').first().evaluate((el) => el.getBoundingClientRect().height);
  await page.getByRole('button', { name: /^Grid size:/ }).click();
  const largePreset = page.locator('.popover .density-preset').filter({ hasText: 'Large' });
  await largePreset.click();
  await page.waitForFunction(
    (before) => (document.querySelector('.photo-card')?.getBoundingClientRect().height ?? 0) > before + 20,
    heightBefore,
  );
  const heightLarge = await page.locator('.photo-card').first().evaluate((el) => el.getBoundingClientRect().height);
  const slider = page.locator('.popover .density-slider-row input[type="range"]');
  assert.equal(await slider.getAttribute('max'), '400', 'density slider should allow up to 400px rows');
  await slider.evaluate((el) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, '400');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForFunction(() => document.querySelector('[data-testid="gallery-scroll"]')?.getAttribute('data-density') === '400');
  const maxDensityState = await page.evaluate(() => {
    const scroller = document.querySelector('[data-testid="gallery-scroll"]');
    const view = scroller.getBoundingClientRect();
    const tops = [...new Set([...document.querySelectorAll('.photo-card')].map((el) => Math.round(el.getBoundingClientRect().top)))].sort((a, b) => a - b);
    const visible = tops.filter((top) => top < view.bottom && top + 120 > view.top);
    return { rows: visible.length, max: Number(scroller.getAttribute('data-density')) };
  });
  assert.equal(maxDensityState.max, 400);
  assert.ok(maxDensityState.rows <= 2, `at max density only 2 rows should be visible, got ${maxDensityState.rows}`);
  pass('larger maximum grid scale fits only 2 rows on screen', `density 400px → ${maxDensityState.rows} visible rows`);
  await page.locator('.popover .density-preset').filter({ hasText: 'Compact' }).click();
  await page.waitForFunction(
    (large) => (document.querySelector('.photo-card')?.getBoundingClientRect().height ?? 0) < large - 20,
    heightLarge,
  );
  const heightCompact = await page.locator('.photo-card').first().evaluate((el) => el.getBoundingClientRect().height);
  await page.locator('.popover .density-preset').filter({ hasText: 'Comfortable' }).click();
  await page.keyboard.press('Escape');
  pass('grid density presets resize rows', `comfortable ${Math.round(heightBefore)}px → large ${Math.round(heightLarge)}px → compact ${Math.round(heightCompact)}px`);

  // Virtualized scrolling.
  const beforeCards = await page.locator('.photo-card').count();
  const scrollInfo = await page.evaluate(async () => {
    const scroller = document.querySelector('.gallery-scroll');
    const max = scroller.scrollHeight - scroller.clientHeight;
    scroller.scrollTop = 700;
    scroller.dispatchEvent(new Event('scroll'));
    await new Promise((resolve) => setTimeout(resolve, 120));
    return { max, scrollHeight: scroller.scrollHeight, scrollTop: scroller.scrollTop, dom: document.querySelectorAll('.photo-card').length };
  });
  assert.ok(scrollInfo.max > 200, 'gallery should be scrollable');
  assert.ok(scrollInfo.dom < 30, 'only a virtualized subset of cards should exist');
  pass('virtualized scrolling keeps DOM small', `scrollHeight ${scrollInfo.scrollHeight}px · ${scrollInfo.dom} cards in DOM after scroll (was ${beforeCards})`);

  // Reset to top and open viewer.
  await page.evaluate(() => {
    const scroller = document.querySelector('.gallery-scroll');
    scroller.scrollTop = 0;
    scroller.dispatchEvent(new Event('scroll'));
  });
  await page.waitForTimeout(150);
  const firstHit = page.locator('.photo-card .photo-card-hit').first();
  const viewerStartName = (await firstHit.getAttribute('aria-label')).replace(/^Open /, '');
  await firstHit.click();
  await page.waitForSelector('[data-testid="photo-viewer"]');
  await page.waitForSelector('.viewer-image.loaded', { timeout: 20000 });
  assert.equal(await page.locator('.viewer-filename').textContent(), viewerStartName);
  const viewerWidth = await page.locator('.viewer-image').evaluate((img) => ({ natural: img.naturalWidth, shown: img.getBoundingClientRect().width }));
  assert.ok(viewerWidth.natural > 500 && viewerWidth.shown > 100, 'full-size image should load');
  pass('viewer opens full-resolution image', `${viewerStartName} (${viewerWidth.natural}px source)`);

  await page.keyboard.press('ArrowRight');
  await page.waitForFunction((previous) => document.querySelector('.viewer-filename')?.textContent !== previous, viewerStartName);
  const viewerSecondName = await page.locator('.viewer-filename').textContent();
  await page.waitForSelector('.viewer-image.loaded', { timeout: 10000 });
  assert.equal(await page.locator('.viewer-loading').count(), 0, 'next image should finish loading');
  await page.keyboard.press('f');
  await page.waitForSelector('.viewer-icon-btn.active-fav');
  await waitForState(page, (s) => s.favoriteIds.length === 2);
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction((expected) => document.querySelector('.viewer-filename')?.textContent === expected, viewerStartName);
  pass('viewer arrow navigation', `${viewerStartName} → ${viewerSecondName} → back`);
  pass('keyboard F favorites current photo', `${viewerSecondName} added; favorites count = 2`);

  await page.keyboard.press('+');
  await page.keyboard.press('+');
  const zoomedLabel = await page.locator('.zoom-readout').textContent();
  assert.notEqual(zoomedLabel, '100%');
  await page.keyboard.press('0');
  assert.equal(await page.locator('.zoom-readout').textContent(), '100%');
  await page.locator('[data-testid="viewer-stage"]').dblclick({ position: { x: 30, y: 30 } });
  await page.waitForFunction(() => document.querySelector('.zoom-readout')?.textContent === '200%');
  await page.keyboard.press('0');
  pass('viewer zoom controls', `+ + → ${zoomedLabel} → 0 reset → double-click 200% → reset`);

  await page.keyboard.press('i');
  await page.waitForSelector('[data-testid="viewer-info"]');
  const infoLabels = await page.locator('.viewer-info .info-list dt').allTextContents();
  assert.ok(infoLabels.includes('Dimensions') && infoLabels.includes('File size') && infoLabels.includes('Folder'));
  const activeFilm = await page.locator('.film-item.active').count();
  assert.equal(activeFilm, 1);
  pass('info panel + filmstrip', infoLabels.length + ' metadata rows');

  // Open a nicer photo for the screenshot and slideshow check.
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="photo-viewer"]', { state: 'detached' });
  const goldenHit = page.locator('.photo-card .photo-card-hit[aria-label="Open golden-hour.jpg"]');
  await goldenHit.scrollIntoViewIfNeeded();
  await waitForVisibleImages(page, 3);
  await goldenHit.click();
  await page.waitForSelector('.viewer-image.loaded', { timeout: 20000 });
  assert.equal(await page.locator('.viewer-filename').textContent(), 'golden-hour.jpg');
  assert.equal(await page.locator('.viewer-icon-btn.active-fav').count(), 1, 'golden-hour.jpg should already be favorited');
  if (!(await page.locator('[data-testid="viewer-info"]').count())) await page.keyboard.press('i');
  await page.waitForSelector('[data-testid="viewer-info"]');
  await page.waitForTimeout(500);
  await screenshot(page, '03-viewer-info.png');
  pass('viewer screenshot captured', 'golden-hour.jpg with info panel');

  // Right-click menu inside the viewer.
  const viewerStage = page.locator('[data-testid="viewer-stage"]');
  await viewerStage.click({ button: 'right', position: { x: 180, y: 140 } });
  await page.waitForSelector('[data-testid="context-menu"]');
  const viewerMenu = page.locator('[data-testid="context-menu"]');
  assert.equal(await viewerMenu.locator('.context-menu-heading').textContent(), 'golden-hour.jpg');
  assert.deepEqual(
    await viewerMenu.locator('.menu-item').allTextContents(),
    [
      'Open in default app',
      'Show in File Explorer',
      'Copy image',
      'Copy file',
      'Copy to…',
      'Move to…',
      'Properties',
      'Delete',
    ],
  );
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="context-menu"]', { state: 'detached' });
  assert.equal(await page.locator('[data-testid="photo-viewer"]').count(), 1, 'Escape should close the menu, not the viewer');

  await viewerStage.click({ button: 'right', position: { x: 180, y: 140 } });
  await page.waitForSelector('[data-testid="context-menu"]');
  const viewerCopyToast = await clickAndWaitToast(
    page,
    page.locator('[data-testid="context-menu"] [data-action="copy-images"]'),
    'Copied image to the clipboard.',
  );
  const viewerClip = await clipboardState();
  assert.equal(viewerClip.image, true);
  assert.equal(viewerClip.files.length, 0);
  pass('viewer right-click menu copies the image; Escape closes only the menu', viewerCopyToast);
  await page.waitForTimeout(300);

  // Slideshow using Space (viewer must own keyboard focus).
  await page.locator('[data-testid="photo-viewer"]').focus();
  const slideshowStart = await page.locator('.viewer-filename').textContent();
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('.viewer-pill-btn')?.textContent?.includes('Pause'));
  await page.waitForFunction((previous) => document.querySelector('.viewer-filename')?.textContent !== previous, slideshowStart, { timeout: 9000 });
  const slideshowNext = await page.locator('.viewer-filename').textContent();
  await page.waitForSelector('.viewer-image.loaded', { timeout: 10000 });
  assert.equal(await page.locator('.viewer-loading').count(), 0, 'slideshow next image must not stay loading');
  await page.locator('[data-testid="photo-viewer"]').focus();
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('.viewer-pill-btn')?.textContent?.includes('Slideshow'));
  pass('slideshow auto-advances and pauses', `${slideshowStart} → ${slideshowNext} after 4s`);
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="photo-viewer"]', { state: 'detached' });
  pass('Escape closes viewer', '');

  // TIFF preview conversion path.
  await search.fill('snow-line');
  await page.waitForFunction(() => document.querySelectorAll('.photo-card').length === 1);
  await page.locator('.photo-card .photo-card-hit').first().click();
  await page.waitForSelector('.viewer-image.loaded', { timeout: 20000 });
  const tiffInfo = await page.locator('.viewer-image').evaluate((img) => ({ natural: img.naturalWidth, shown: img.getBoundingClientRect().width }));
  assert.ok(tiffInfo.natural > 500 && tiffInfo.shown > 100, 'TIFF should be converted and displayed');
  pass('TIFF preview conversion in viewer', `natural width ${tiffInfo.natural}px`);
  await page.keyboard.press('Escape');
  await search.fill('');
  await expectHeading(page, 'All Photos', '30 photos, 0 videos');

  // 1920×1080 reference-size screenshot.
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(900);
  await waitForAllVisibleImages(page);
  await page.waitForTimeout(500);
  const imgStats = await page.evaluate(() => {
    const images = [...document.querySelectorAll('.photo-card .thumb-img')];
    return { total: images.length, loadedClass: images.filter((image) => image.classList.contains('loaded')).length };
  });
  assert.equal(imgStats.loadedClass, imgStats.total, 'cached thumbnails must not stay hidden after resize');
  const sidebarAt1920 = await page.locator('.sidebar').evaluate((el) => Math.round(el.getBoundingClientRect().width));
  assert.ok(sidebarAt1920 >= 330, `sidebar should grow automatically at 1920px, got ${sidebarAt1920}`);
  await screenshot(page, '04-gallery-1920.png');
  pass('1920×1080 gallery screenshot', `auto sidebar width ${sidebarAt1920}px`);

  // Compact desktop check (minimum window size): no clipping or overlap between title, actions, and edges.
  await page.setViewportSize({ width: 1024, height: 720 });
  await page.waitForTimeout(700);
  await waitForAllVisibleImages(page);
  const compact = await page.evaluate(() => {
    const actions = document.querySelector('.header-actions')?.getBoundingClientRect();
    const heading = document.querySelector('.page-heading')?.getBoundingClientRect();
    const sidebar = document.querySelector('.sidebar')?.getBoundingClientRect();
    const search = document.querySelector('.titlebar-search-wrap')?.getBoundingClientRect();
    const importButton = document.querySelector('.import-btn')?.getBoundingClientRect();
    return {
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
      actionsRight: actions ? Math.round(actions.right) : -1,
      headingRight: heading ? Math.round(heading.right) : -1,
      actionsLeft: actions ? Math.round(actions.left) : -1,
      sidebarWidth: sidebar ? Math.round(sidebar.width) : -1,
      searchRight: search ? Math.round(search.right) : -1,
      importLeft: importButton ? Math.round(importButton.left) : -1,
    };
  });
  assert.ok(compact.overflowX <= 0, `no horizontal overflow at 1024px, got ${compact.overflowX}`);
  assert.ok(compact.actionsRight <= 1024, 'header actions stay inside the window');
  assert.ok(compact.headingRight <= compact.actionsLeft + 1, 'title area does not overlap header actions');
  assert.equal(compact.sidebarWidth, 276, 'auto sidebar should clamp to 276px at 1024px');
  assert.ok(compact.searchRight < compact.importLeft, 'search field does not overlap Import at 1024px');
  await page.waitForTimeout(350);
  await screenshot(page, '09-gallery-1024.png');
  pass('1024×720 compact layout has no clipping or overlap', `sidebar ${compact.sidebarWidth}px, actions end at ${compact.actionsRight}px`);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(500);

  // Settings modal.
  await page.getByRole('button', { name: 'Settings and folders' }).click();
  await page.waitForSelector('[data-testid="settings-modal"]');
  assert.equal(await page.locator('.settings-modal .root-item').count(), 3);
  await page.waitForTimeout(350);
  await screenshot(page, '05-settings.png');
  pass('settings modal lists folder sources', '3 roots, preferences, cache info');

  // Appearance & language controls.
  const languageSelect = page.locator('.settings-modal .language-select');
  const languageOptions = await languageSelect.locator('option').allTextContents();
  assert.equal(languageOptions.length, 15, '15 interface languages');
  for (const label of [
    'English', 'Polski', 'Deutsch', 'Italiano', 'Español', 'Français', 'Português',
    'Русский', 'Українська', 'Čeština', 'Slovenčina', '中文 (简体)', '日本語', 'हिन्दी', '한국어',
  ]) {
    assert.ok(languageOptions.includes(label), `missing language option: ${label}`);
  }
  pass('language selector offers 15 languages', languageOptions.join(', '));

  const languageTitles = [
    ['en', 'en-US', 'Settings'],
    ['pl', 'pl-PL', 'Ustawienia'],
    ['de', 'de-DE', 'Einstellungen'],
    ['it', 'it-IT', 'Impostazioni'],
    ['es', 'es-ES', 'Configuración'],
    ['fr', 'fr-FR', 'Paramètres'],
    ['pt', 'pt-BR', 'Configurações'],
    ['ru', 'ru-RU', 'Настройки'],
    ['uk', 'uk-UA', 'Налаштування'],
    ['cs', 'cs-CZ', 'Nastavení'],
    ['sk', 'sk-SK', 'Nastavenia'],
    ['zh', 'zh-CN', '设置'],
    ['ja', 'ja-JP', '設定'],
    ['hi', 'hi-IN', 'सेटिंग्स'],
    ['ko', 'ko-KR', '설정'],
  ];
  for (const [code, locale, expectedTitle] of languageTitles) {
    await languageSelect.selectOption(code);
    await page.waitForFunction(
      ({ title, lang }) => document.querySelector('#settings-title')?.textContent === title && document.documentElement.lang === lang,
      { title: expectedTitle, lang: locale },
    );
  }
  pass('all 15 languages translate the UI live', 'settings title + document language checked for every locale');

  // Leave Polish active for the light-theme screenshots.
  await languageSelect.selectOption('pl');
  await page.waitForFunction(() => document.querySelector('#settings-title')?.textContent === 'Ustawienia');
  const settingsTextPl = await page.locator('.settings-modal').innerText();
  assert.ok(settingsTextPl.includes('Wygląd i język'), 'appearance section should be localized');
  assert.ok(
    settingsTextPl.includes('System') && settingsTextPl.includes('Jasny') && settingsTextPl.includes('Ciemny'),
    'System / Light / Dark theme buttons should be present and localized',
  );
  assert.equal(await page.locator('.theme-segment .segment').count(), 3, 'theme selector offers System, Dark and Light');
  assert.ok(/\d+ (foldery|elementy)/.test(settingsTextPl), 'Polish plural forms should be used');

  await page.locator('.theme-segment .segment').filter({ hasText: 'Jasny' }).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  await waitForNativeTheme(app, 'light');
  await page.waitForTimeout(200);
  await screenshot(page, '11-settings-light-pl.png');
  pass('Polish localization and light theme apply live in Settings', 'theme, language and plurals switched without reload');

  await page.locator('.settings-modal .modal-close').click();
  await page.waitForSelector('[data-testid="settings-modal"]', { state: 'detached' });
  await expectHeading(page, 'Wszystkie zdjęcia', 'zdjęć');
  await waitForVisibleImages(page, 8);
  await page.waitForTimeout(250);
  const lightStyles = await page.evaluate(() => {
    const placeholder = document.querySelector('.photo-card .thumb-placeholder');
    const placeholderStyle = placeholder ? getComputedStyle(placeholder) : null;
    return {
      body: getComputedStyle(document.body).backgroundColor,
      sidebar: getComputedStyle(document.querySelector('.sidebar')).backgroundColor,
      card: getComputedStyle(document.querySelector('.photo-card')).backgroundColor,
      placeholder: placeholderStyle?.backgroundColor ?? null,
      placeholderImage: placeholderStyle?.backgroundImage ?? null,
      placeholderAnimation: placeholderStyle?.animationName ?? null,
    };
  });
  assert.equal(lightStyles.sidebar, 'rgb(243, 244, 246)');
  assert.equal(lightStyles.placeholder, 'rgb(226, 229, 234)');
  assert.equal(lightStyles.placeholderImage, 'none');
  assert.equal(lightStyles.placeholderAnimation, 'none');
  await screenshot(page, '12-gallery-light-pl.png');
  pass('light theme styles shell, sidebar and gallery cards', `sidebar ${lightStyles.sidebar}, card ${lightStyles.card}`);
  pass('loading thumbnails use a flat neutral placeholder in light mode', `${lightStyles.placeholder}, no gradient or animation`);

  // Return to English + English gallery for a light-theme reference screenshot, then restore dark mode.
  await page.locator('.titlebar-settings').click();
  await page.waitForSelector('[data-testid="settings-modal"]');
  await page.locator('.settings-modal .language-select').selectOption('en');
  await page.waitForFunction(() => document.querySelector('#settings-title')?.textContent === 'Settings');
  await page.locator('.settings-modal .modal-close').click();
  await page.waitForSelector('[data-testid="settings-modal"]', { state: 'detached' });
  await expectHeading(page, 'All Photos', '30 photos, 0 videos');
  await page.waitForTimeout(200);
  await screenshot(page, '12-gallery-light.png');

  await page.locator('.titlebar-settings').click();
  await page.waitForSelector('[data-testid="settings-modal"]');
  await page.locator('.theme-segment .segment').filter({ hasText: 'Dark' }).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await waitForNativeTheme(app, 'dark');
  await page.waitForTimeout(200);
  await screenshot(page, '05-settings-dark.png');
  const darkPlaceholder = await page.evaluate(() => {
    const placeholder = document.querySelector('.photo-card .thumb-placeholder');
    const style = placeholder ? getComputedStyle(placeholder) : null;
    return { color: style?.backgroundColor ?? null, image: style?.backgroundImage ?? null, animation: style?.animationName ?? null };
  });
  assert.equal(darkPlaceholder.color, 'rgb(46, 50, 56)');
  assert.equal(darkPlaceholder.image, 'none');
  assert.equal(darkPlaceholder.animation, 'none');
  pass('dark theme restored with flat placeholder', `${darkPlaceholder.color}, no gradient or animation`);

  // System option follows the OS appearance again and stays selected for the rest of the run.
  await page.locator('.theme-segment .segment').filter({ hasText: 'System' }).click();
  await waitForNativeTheme(app, 'system');
  const systemResolved = await waitForSystemResolved(page, app);
  pass('System theme follows OS appearance when selected', `OS runtime resolved to ${systemResolved}`);
  await page.waitForTimeout(150);

  const familyName = 'Family photos';
  const familyRow = page.locator('.settings-modal .root-item').filter({ hasText: familyName });
  await familyRow.locator('.root-remove').click();
  const removeToast = await toastText(page, 'Removed');
  assert.ok(removeToast.includes('Removed “Family photos”') && removeToast.includes('not changed'));
  await page.waitForFunction(() => document.querySelectorAll('.settings-modal .root-item').length === 2);
  await waitForState(page, (s) => s.roots.length === 2 && !s.scanning && s.items.length === 23);
  await access(path.join(manifest.libraryDir, 'Family photos', 'birthday-cake.jpg'));
  pass('remove folder keeps disk files', removeToast);

  // Toggle videos preference through the UI (rescan round-trip).
  const videoSwitch = page.locator('.pref-row').filter({ hasText: 'Include videos' }).locator('.switch');
  await videoSwitch.click();
  await waitForState(page, (s) => s.settings.includeVideos === false && !s.scanning && s.roots.length === 2);
  assert.equal(await videoSwitch.getAttribute('aria-checked'), 'false');
  await videoSwitch.click();
  await waitForState(page, (s) => s.settings.includeVideos === true && !s.scanning && s.items.length === 23);
  pass('include-videos toggle rescans cleanly', 'off → on, still 23 items');

  // Explicit Rescan now button.
  await page.locator('.pref-row').filter({ hasText: 'Rescan library' }).getByRole('button', { name: 'Rescan now' }).click();
  await toastText(page, 'Library is up to date.');
  await waitForState(page, (s) => !s.scanning && s.items.length === 23);
  pass('Rescan now button completes incremental scan', 'still 23 items');

  // Clear cache.
  const cacheBefore = (await getState(page)).cacheBytes;
  assert.ok(cacheBefore > 50_000, `expected thumbnail cache, got ${cacheBefore}`);
  await page.locator('.pref-row').filter({ hasText: 'Thumbnail cache' }).getByRole('button', { name: 'Clear cache' }).click();
  const cacheToast = await toastText(page, 'Cleared ');
  assert.ok(cacheToast.startsWith('Cleared '), `unexpected toast: ${cacheToast}`);
  await waitForState(page, (s) => s.cacheBytes === 0);
  await page.waitForFunction(() => {
    const button = [...document.querySelectorAll('.pref-row')]
      .find((row) => row.textContent?.includes('Thumbnail cache'))
      ?.querySelector('button');
    return Boolean(button?.disabled);
  });
  pass('clear thumbnail cache', `${Math.round(cacheBefore / 1024)} KB freed; Clear cache disabled`);

  // Add the unselected "Trips" folder through the bridge API (same path as drag & drop / picker).
  const addResult = await page.evaluate(
    (folderPath) => window.photelly.addFolderPaths([folderPath, folderPath]),
    manifest.extraFolder,
  );
  assert.equal(addResult.added, 1);
  await waitForState(page, (s) => s.roots.length === 3 && !s.scanning && s.items.length === 24);
  assert.equal(await page.locator('.settings-modal .root-item').count(), 3);
  pass('add folder via paths API deduplicates input', 'Trips added → 24 items');

  await page.locator('.settings-modal .modal-close').click();
  await page.waitForSelector('[data-testid="settings-modal"]', { state: 'detached' });
  await expectHeading(page, 'All Photos', '24 photos, 0 videos');
  await waitForVisibleImages(page, 8);
  assert.ok((await treeRow(page, 'Trips').count()) === 1);
  assert.ok((await treeRow(page, 'Family photos').count()) === 0);
  pass('main view reconciles after removals/additions', 'Trips visible, Family photos gone, 24 photos');

  // Scroll to the newly added Trips photo (never rendered before), which must fetch and regenerate a thumbnail.
  await page.evaluate(() => {
    const scroller = document.querySelector('.gallery-scroll');
    scroller.scrollTop = scroller.scrollHeight;
    scroller.dispatchEvent(new Event('scroll'));
  });
  await page.waitForSelector('.photo-card .photo-card-hit[aria-label="Open reykjavik-glow.jpg"]', { timeout: 10000 });
  await page.waitForFunction(
    () => {
      const image = document.querySelector('.photo-card .photo-card-hit[aria-label="Open reykjavik-glow.jpg"] .thumb-img');
      return Boolean(image && image.complete && image.naturalWidth > 0 && image.classList.contains('loaded'));
    },
    undefined,
    { timeout: 15000 },
  );
  await waitForState(page, (s) => s.cacheBytes > 0, 15000);
  const regenerated = (await getState(page)).cacheBytes;
  pass('thumbnails regenerate on demand after cache clear', `new row loaded; ${Math.round(regenerated / 1024)} KB rebuilt`);

  assert.deepEqual(problems, [], `renderer reported errors:\n${problems.join('\n')}`);
  pass('no renderer console errors or page errors', '');
} finally {
  await app.close();
}

// ===========================================================================
// Profile A reload — persistence check
// ===========================================================================
section('Profile A reload — persistence of favorites, folders, tree state and cache');

({ app, page, problems } = await launch({ userData: userDataA }));
try {
  await page.waitForSelector('.photo-card', { timeout: 30000 });
  await waitForState(page, (s) => !s.scanning && s.roots.length === 3, 30000);
  const persisted = await getState(page);
  assert.deepEqual(persisted.roots.map((r) => r.name).sort(), ['Pictures', 'Trips', 'Vacation photos']);
  assert.equal(persisted.items.length, 24);
  assert.equal(persisted.favoriteIds.length, 2);
  await expectHeading(page, 'All Photos', '24 photos, 0 videos');
  assert.equal(await treeRow(page, '2026-12').count(), 1, 'expanded Camera folder should persist');
  assert.ok((await treeRow(page, 'Camera').locator('.tree-chevron').getAttribute('class'))?.includes('open'), 'Camera expansion persists');
  await navRow(page, 'Favorites').click();
  await expectHeading(page, 'Favorites', '2 photos, 0 videos');
  await page.waitForFunction(() => document.querySelectorAll('.photo-card').length === 2);
  await waitForAllVisibleImages(page);
  const favoriteNames = await page.locator('.photo-card .photo-card-hit').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
  pass('favorites persisted across restart', `${favoriteNames.join(', ')}`);
  pass('folders, tree expansion and sort prefs persisted', '2 roots kept, Trips added, Camera expanded');
  await page.waitForTimeout(500);
  await screenshot(page, '06-favorites.png');

  // Sidebar collapse/reveal + resize.
  await page.locator('.hamburger-btn').click();
  await page.waitForSelector('.sidebar', { state: 'detached' });
  assert.equal(await page.locator('.sidebar-reveal').count(), 1);
  await page.locator('.sidebar-reveal').click();
  await page.waitForSelector('.sidebar');
  const widthBefore = await page.locator('.sidebar').evaluate((el) => Math.round(el.getBoundingClientRect().width));
  const handle = page.locator('.sidebar-resizer');
  const box = await handle.boundingBox();
  assert.ok(box, 'resizer handle should be visible');
  await page.mouse.move(box.x + 3, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 43, box.y + 200, { steps: 5 });
  await page.mouse.up();
  await page.waitForFunction(
    (before) => Math.round(document.querySelector('.sidebar')?.getBoundingClientRect().width ?? 0) >= before + 25,
    widthBefore,
  );
  const widthAfter = await page.locator('.sidebar').evaluate((el) => Math.round(el.getBoundingClientRect().width));
  pass('sidebar collapses, reveals and resizes', `${widthBefore}px → ${widthAfter}px`);

  // Theme + language preferences persist across a renderer reload.
  await page.locator('.titlebar-settings').click();
  await page.waitForSelector('[data-testid="settings-modal"]');
  await page.locator('.settings-modal .language-select').selectOption('pl');
  await page.locator('.theme-segment .segment').filter({ hasText: 'Jasny' }).click();
  await page.waitForFunction(() => document.querySelector('#settings-title')?.textContent === 'Ustawienia');
  await page.locator('.settings-modal .modal-close').click();
  await page.waitForSelector('[data-testid="settings-modal"]', { state: 'detached' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await expectHeading(page, 'Wszystkie zdjęcia', 'zdjęcia');
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light' && document.documentElement.lang === 'pl-PL');
  const storedPrefs = await page.evaluate(() => JSON.parse(localStorage.getItem('photelly.ui.v1') ?? '{}'));
  assert.equal(storedPrefs.theme, 'light');
  assert.equal(storedPrefs.language, 'pl');
  pass('theme and language persist across reload', `theme=${storedPrefs.theme}, language=${storedPrefs.language}`);

  // Restore defaults for the remaining English-language checks.
  await page.locator('.titlebar-settings').click();
  await page.waitForSelector('[data-testid="settings-modal"]');
  await page.locator('.settings-modal .language-select').selectOption('en');
  await page.waitForFunction(() => document.querySelector('#settings-title')?.textContent === 'Settings');
  await page.locator('.theme-segment .segment').filter({ hasText: 'System' }).click();
  await waitForNativeTheme(app, 'system');
  await waitForSystemResolved(page, app);
  await page.locator('.settings-modal .modal-close').click();
  await page.waitForSelector('[data-testid="settings-modal"]', { state: 'detached' });
  await expectHeading(page, 'All Photos');

  assert.deepEqual(problems, [], `renderer reported errors:\n${problems.join('\n')}`);
} finally {
  await app.close();
}

// ===========================================================================
// Profile B — fresh onboarding, empty folder, real video clip, then add folders
// ===========================================================================
section('Profile B — onboarding, empty folder, video playback, adding library folders');

({ app, page, problems } = await launch({ userData: userDataB }));
try {
  await page.waitForSelector('[data-testid="onboarding"]', { timeout: 20000 });
  await waitForState(page, (s) => s.roots.length === 0 && !s.scanning);
  assert.equal(await page.locator('.photo-card').count(), 0);
  assert.ok((await page.locator('[data-testid="onboarding"] h2').textContent())?.includes('Your photos, all in one place'));
  assert.equal(await page.locator('.page-heading').count(), 0, 'header is hidden during onboarding');
  assert.ok((await page.locator('.side-empty').textContent())?.includes('No folders yet'));
  await page.waitForTimeout(300);
  await screenshot(page, '07-onboarding.png');
  pass('fresh profile shows onboarding', 'no folders, clean first-run screen');

  // Add a folder with no media → stays in tree and shows an empty state when selected.
  const emptyResult = await page.evaluate((folderPath) => window.photelly.addFolderPaths([folderPath]), emptyFolder);
  assert.equal(emptyResult.added, 1);
  await waitForState(page, (s) => s.roots.length === 1 && !s.scanning);
  await page.waitForSelector('.side-empty', { state: 'detached' });
  assert.equal(await treeRow(page, 'Empty folder').count(), 1);
  await treeRow(page, 'Empty folder').locator('.tree-main').click();
  await expectHeading(page, 'Empty folder', '0 photos, 0 videos · in Empty folder');
  await page.waitForSelector('[data-testid="empty-state"]');
  assert.ok((await page.locator('[data-testid="empty-state"] h2').textContent())?.includes('No photos in “Empty folder” yet'));
  pass('empty folder remains selectable with helpful state', '');

  // Create a real WebM clip with the Chromium encoder built into the app.
  const clipBase64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 540;
    const ctx = canvas.getContext('2d');
    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 1_500_000 });
    const chunks = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.start();
    for (let i = 0; i < 48; i++) {
      const t = i / 47;
      const gradient = ctx.createLinearGradient(0, 0, 960, 540);
      gradient.addColorStop(0, `hsl(${205 + t * 30} 70% ${22 + t * 14}%)`);
      gradient.addColorStop(1, `hsl(${168 + t * 40} 55% ${34 + t * 18}%)`);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 960, 540);
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.beginPath();
      ctx.arc(270 + t * 420, 230 + Math.sin(t * Math.PI) * 60, 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(14,24,38,0.55)';
      ctx.beginPath();
      ctx.moveTo(0, 540);
      ctx.lineTo(0, 390 - t * 30);
      ctx.quadraticCurveTo(280, 300, 480, 410);
      ctx.quadraticCurveTo(720, 320, 960, 380 - t * 10);
      ctx.lineTo(960, 540);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = '600 34px "Segoe UI", sans-serif';
      ctx.fillText('Photelly · sample clip', 42, 68);
      await new Promise((resolve) => setTimeout(resolve, 34));
    }
    recorder.stop();
    await new Promise((resolve) => {
      recorder.onstop = resolve;
    });
    const buffer = await new Blob(chunks, { type: 'video/webm' }).arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  });
  await mkdir(clipsDir, { recursive: true });
  await writeFile(path.join(clipsDir, 'sample-clip.webm'), Buffer.from(clipBase64, 'base64'));
  pass('generated a real WebM clip with Chromium encoder', `${Math.round((clipBase64.length * 3) / 4 / 1024)} KB`);

  const clipAdd = await page.evaluate((folderPath) => window.photelly.addFolderPaths([folderPath]), clipsDir);
  assert.equal(clipAdd.added, 1);
  await waitForState(page, (s) => s.roots.length === 2 && !s.scanning && s.items.length === 1 && s.items[0].kind === 'video');

  await navRow(page, 'Gallery').click();
  await expectHeading(page, 'All Photos', '0 photos, 1 video');
  await page.waitForSelector('.photo-card .video-play');
  await page.locator('.photo-card .photo-card-hit').first().click();
  await page.waitForSelector('.viewer-video', { timeout: 15000 });
  await page.waitForFunction(
    () => {
      const video = document.querySelector('.viewer-video');
      return video && video.readyState >= 1 && video.videoWidth > 0;
    },
    undefined,
    { timeout: 15000 },
  );
  const videoInfo = await page.locator('.viewer-video').evaluate((video) => ({
    width: video.videoWidth,
    height: video.videoHeight,
    duration: Number.isFinite(video.duration) ? Math.round(video.duration * 10) / 10 : null,
    ready: video.readyState,
  }));
  assert.equal(videoInfo.width, 960);
  assert.equal(videoInfo.height, 540);
  await page.evaluate(async () => {
    const video = document.querySelector('.viewer-video');
    if (video && video.paused) await video.play().catch(() => undefined);
  });
  await page.waitForFunction(() => (document.querySelector('.viewer-video')?.currentTime ?? 0) > 0.15, undefined, { timeout: 8000 });
  await page.locator('[data-testid="photo-viewer"]').focus();
  await page.waitForTimeout(250);
  await screenshot(page, '08-video-viewer.png');
  pass('video card + in-app playback', `WebM ${videoInfo.width}×${videoInfo.height}, ${videoInfo.duration}s, currentTime advancing`);
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="photo-viewer"]', { state: 'detached' });

  // Context menu on a video: Copy file only (no Copy image).
  const videoHit = page.locator('.photo-card .photo-card-hit').first();
  assert.ok((await videoHit.getAttribute('aria-label'))?.includes('sample-clip.webm'));
  await videoHit.click({ button: 'right' });
  await page.waitForSelector('[data-testid="context-menu"]');
  const videoMenu = page.locator('[data-testid="context-menu"]');
  assert.equal(await videoMenu.locator('[data-action="copy-images"]').count(), 0, 'videos have no Copy image action');
  assert.equal(await videoMenu.locator('[data-action="copy-files"]').count(), 1);
  assert.equal(await videoMenu.locator('.context-menu-heading').textContent(), 'sample-clip.webm');
  const videoClipPath = path.join(clipsDir, 'sample-clip.webm');
  const videoToast = await clickAndWaitToast(page, videoMenu.locator('[data-action="copy-files"]'), 'Copied 1 file to the clipboard.');
  const videoClip = await clipboardState();
  assert.deepEqual(videoClip.files, [videoClipPath]);
  assert.equal(videoClip.image, false);
  pass('video card context menu copies the file and hides Copy image', videoToast);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelectorAll('.photo-card.selected').length === 0);

  // Add the main photo folders on top of the existing library.
  const mainAdd = await page.evaluate((folders) => window.photelly.addFolderPaths(folders), seedRoots);
  assert.equal(mainAdd.added, 3);
  await waitForState(page, (s) => s.roots.length === 5 && !s.scanning && s.items.length === 31);
  await page.waitForSelector('.photo-card');
  await waitForVisibleImages(page, 10);
  await expectHeading(page, 'All Photos', '30 photos, 1 video');
  assert.equal(await treeRow(page, 'Vacation photos').count(), 1);
  assert.equal(await treeRow(page, 'Clips').count(), 1);
  pass('library aggregates additional folders with media in place', '31 items incl. 1 video across 5 roots');

  // Mixed library: selecting everything gives 31 files but only 30 images.
  await page.locator('[data-testid="gallery-scroll"]').click({ position: { x: 12, y: 12 } });
  await page.keyboard.press('Control+a');
  await page.waitForFunction(() => (document.querySelector('[data-testid="selection-actions"]')?.textContent ?? '').includes('31 selected'));
  const mixedText = ((await selectionActions(page).textContent()) ?? '').replace(/\s+/g, ' ').trim();
  assert.ok(mixedText.includes('Copy 31 files') && mixedText.includes('Copy 30 images'), `unexpected mixed selection actions: ${mixedText}`);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelectorAll('.photo-card.selected').length === 0);
  pass('mixed photo + video select-all distinguishes files from images', mixedText);

  await page.getByRole('button', { name: /^Filter photos/ }).click();
  await page.locator('.popover .segment').filter({ hasText: 'Videos' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.photo-card').length === 1);
  assert.ok((await page.locator('.page-subtitle').textContent())?.startsWith('1 result · 0 photos, 1 video'));
  await page.keyboard.press('Escape');
  pass('video filter returns the clip', '');

  // File operations from the context menu: Properties, Copy to, Move to, Delete + Del confirm.
  await page.getByRole('button', { name: /^Filter photos/ }).click();
  await page.locator('.popover .segment').filter({ hasText: 'All' }).click();
  await page.keyboard.press('Escape');
  await waitForState(page, (s) => s.items.length === 31 && !s.scanning);
  const opsSearch = page.locator('.titlebar-search input');
  const copyDest = path.join(tmp, 'fileops-copy');
  const moveDest = path.join(tmp, 'fileops-move');
  await rm(copyDest, { recursive: true, force: true });
  await rm(moveDest, { recursive: true, force: true });
  await mkdir(copyDest, { recursive: true });
  await mkdir(moveDest, { recursive: true });

  const waitForSingleCard = async (needle) => {
    await opsSearch.fill(needle);
    await page.waitForFunction(
      (text) => {
        const hits = [...document.querySelectorAll('.photo-card .photo-card-hit')];
        return hits.length === 1 && (hits[0].getAttribute('aria-label') ?? '').includes(text);
      },
      needle,
    );
  };
  const openCardMenu = async () => {
    await page.locator('.photo-card .photo-card-hit').first().click({ button: 'right' });
    await page.waitForSelector('[data-testid="context-menu"]');
    return page.locator('[data-testid="context-menu"]');
  };

  await waitForSingleCard('quiet-lake');
  let opsMenu = await openCardMenu();
  assert.deepEqual(
    await opsMenu.locator('.menu-item').evaluateAll((els) => els.map((el) => el.getAttribute('data-action'))),
    ['open', 'open-default', 'show-in-folder', 'copy-images', 'copy-files', 'copy-to', 'move-to', 'properties', 'delete'],
  );
  await opsMenu.locator('[data-action="properties"]').click();
  await page.waitForSelector('[data-testid="properties-modal"]');
  const propertiesText = await page.locator('[data-testid="properties-modal"]').innerText();
  assert.ok(propertiesText.includes('quiet-lake.jpg'));
  assert.ok(propertiesText.includes('1600 × 1200'));
  assert.ok(propertiesText.includes('Location') && propertiesText.includes('Date added') && propertiesText.includes('Total size') === false);
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="properties-modal"]', { state: 'detached' });
  pass('context menu is logically ordered; Properties shows file details', 'single-card actions + in-app properties dialog');

  await openCardMenu();
  await app.evaluate(({ dialog }, target) => {
    globalThis.__photellyOriginalOpenDialog = dialog.showOpenDialog;
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [target] });
  }, copyDest);
  await page.locator('[data-testid="context-menu"] [data-action="copy-to"]').click();
  const copyToToast = await toastText(page, 'Copied 1 file to the folder.');
  await access(path.join(copyDest, 'quiet-lake.jpg'));
  assert.equal((await getState(page)).items.length, 31, 'copying outside the library must not change the index');
  pass('Copy to copies the file into the chosen folder', copyToToast);

  await waitForSingleCard('autumn-road');
  const autumnPath = path.join(manifest.libraryDir, 'Pictures', 'Camera', '2026-11', 'autumn-road.jpg');
  await access(autumnPath);
  await openCardMenu();
  await app.evaluate(({ dialog }, target) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [target] });
  }, moveDest);
  await page.locator('[data-testid="context-menu"] [data-action="move-to"]').click();
  const moveToToast = await toastText(page, 'Moved 1 file.');
  await access(path.join(moveDest, 'autumn-road.jpg'));
  await assert.rejects(access(autumnPath));
  await waitForState(page, (s) => s.items.length === 30 && !s.scanning);
  await app.evaluate(({ dialog }) => {
    if (globalThis.__photellyOriginalOpenDialog) dialog.showOpenDialog = globalThis.__photellyOriginalOpenDialog;
  });
  pass('Move to moves the file and updates the library', moveToToast);

  await waitForSingleCard('forest-mist');
  const forestPath = path.join(manifest.libraryDir, 'Pictures', 'Camera', '2026-12', 'forest-mist.jpg');
  await access(forestPath);
  await page.locator('.photo-card .photo-card-hit').first().click({ modifiers: ['Control'] });
  await page.waitForFunction(() => document.querySelectorAll('.photo-card.selected').length === 1);
  await page.keyboard.press('Delete');
  await page.waitForSelector('[data-testid="delete-confirm"]');
  const confirmText = await page.locator('[data-testid="delete-confirm"]').innerText();
  assert.ok(confirmText.includes('Delete 1 file?') && confirmText.includes('forest-mist.jpg'));
  await page.locator('.confirm-actions .ghost-btn').click();
  await page.waitForSelector('[data-testid="delete-confirm"]', { state: 'detached' });
  await access(forestPath);
  await page.keyboard.press('Delete');
  await page.waitForSelector('[data-testid="delete-confirm"]');
  await page.locator('.confirm-actions .danger-btn').click();
  const deleteToast = await toastText(page, 'Moved 1 file to the Recycle Bin.');
  await waitForState(page, (s) => s.items.length === 29 && !s.scanning);
  await assert.rejects(access(forestPath));
  await opsSearch.fill('');
  pass('Del key + Delete menu require confirmation and move to Recycle Bin', deleteToast);

  assert.deepEqual(problems, [], `renderer reported errors:\n${problems.join('\n')}`);
} finally {
  await app.close();
}

console.log(`\nAll ${results.length} end-to-end checks passed.`);
await writeFile(path.join(artifacts, 'e2e-results.json'), JSON.stringify({ passedAt: new Date().toISOString(), checks: results }, null, 2), 'utf8');

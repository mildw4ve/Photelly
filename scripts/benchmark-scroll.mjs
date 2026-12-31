/**
 * High-speed scrolling benchmark.
 * Builds a 348-image synthetic library across 12 months, pre-warms thumbnails, then flings the
 * full gallery in 1.4 s (~19k px/s peak) and 0.7 s (~39k px/s peak) while recording rAF intervals,
 * long tasks and main-thread JS/layout/style time. Run with `npm run benchmark:scroll`.
 * Optional env flags: TRACE=1 (Chrome timeline summary), PROFILE=1 (CPU self-time profile).
 * For comparable numbers keep the app window in the foreground (the script calls bringToFront).
 */
import { access, copyFile, mkdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';
import { _electron as electron } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(await readFile(path.join(root, 'tests', 'fixtures', 'manifest.json'), 'utf8'));
const stressDir = path.join(root, 'tests', '.tmp', 'stress-library');
const userData = path.join(root, 'tests', '.tmp', 'perf-userdata');
const artifacts = path.join(root, 'tests', 'artifacts');
await mkdir(artifacts, { recursive: true });

// Build 336-image stress library once (copy fixtures across 12 months).
try {
  await access(path.join(stressDir, '.ready'));
} catch {
  await rm(stressDir, { recursive: true, force: true });
  await mkdir(stressDir, { recursive: true });
  const sources = manifest.files.filter((f) => /\.(jpe?g|png|webp)$/i.test(f.rel));
  let count = 0;
  for (let month = 0; month < 12; month++) {
    for (let i = 0; i < sources.length; i++) {
      const spec = sources[i];
      const ext = path.extname(spec.rel);
      const target = path.join(stressDir, `s-${String(month).padStart(2, '0')}-${String(i).padStart(2, '0')}-${path.basename(spec.rel)}`);
      await copyFile(path.join(manifest.libraryDir, spec.root, spec.rel), target);
      const when = new Date(2026, 11 - month, 1 + ((i * 3 + month) % 27), 8 + (i % 10));
      await utimes(target, when, when);
      count++;
    }
  }
  console.log(`stress library: ${count} images`);
  await writeFile(path.join(stressDir, '.ready'), 'ok');
}

const env = { ...process.env, PHOTELLY_USER_DATA: userData, PHOTELLY_SEED_FOLDERS: stressDir };
delete env.VITE_DEV_SERVER_URL;

const app = await electron.launch({ executablePath: electronPath, args: ['.'], cwd: root, env, timeout: 60000 });
const page = await app.firstWindow();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('[console.error]', m.text()); });
await page.waitForLoadState('domcontentloaded');
await page.setViewportSize({ width: 1440, height: 900 });
await page.waitForSelector('.photo-card', { timeout: 60000 });

// Wait for the scan of the stress library.
const deadline = Date.now() + 60000;
let state;
while (Date.now() < deadline) {
  state = await page.evaluate(() => window.photelly.getState());
  if (!state.scanning && state.items.length >= 300) break;
  await page.waitForTimeout(150);
}
console.log(`library: ${state.items.length} items, scanning=${state.scanning}`);

// Prewarm thumbnails row by row so we measure scrolling, not first-time thumbnail generation.
const prewarm = await page.evaluate(async () => {
  const el = document.querySelector('[data-testid="gallery-scroll"]');
  const maxScroll = el.scrollHeight - el.clientHeight;
  let steps = 0;
  for (let y = 0; y <= maxScroll; y += Math.max(360, Math.floor(el.clientHeight * 0.75))) {
    el.scrollTop = y;
    el.dispatchEvent(new Event('scroll'));
    steps++;
    for (let i = 0; i < 100; i++) {
      await new Promise((r) => setTimeout(r, 90));
      const imgs = [...document.querySelectorAll('.photo-card .thumb-img')];
      if (imgs.length > 0 && imgs.every((img) => img.complete && img.naturalWidth > 0)) break;
    }
  }
  el.scrollTop = maxScroll;
  el.dispatchEvent(new Event('scroll'));
  await new Promise((r) => setTimeout(r, 500));
  const imgs = [...document.querySelectorAll('.photo-card .thumb-img')];
  if (!imgs.every((img) => img.complete && img.naturalWidth > 0)) {
    await new Promise((r) => setTimeout(r, 1000));
  }
  el.scrollTop = 0;
  el.dispatchEvent(new Event('scroll'));
  await new Promise((r) => setTimeout(r, 400));
  return { steps, scrollHeight: el.scrollHeight };
});
console.log('prewarm:', JSON.stringify(prewarm));

async function measure(label, durationMs) {
  const metrics = await page.evaluate(async (duration) => {
    const el = document.querySelector('[data-testid="gallery-scroll"]');
    const maxScroll = el.scrollHeight - el.clientHeight;
    const frames = [];
    const longTasks = [];
    let observer;
    try {
      observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) longTasks.push(entry.duration);
      });
      observer.observe({ entryTypes: ['longtask'] });
    } catch {}
    el.scrollTop = 0;
    el.dispatchEvent(new Event('scroll'));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((resolve) => {
      let start = null;
      let last = null;
      function frame(now) {
        if (start === null) { start = now; last = now; requestAnimationFrame(frame); return; }
        frames.push(now - last);
        last = now;
        const t = Math.min(1, (now - start) / duration);
        const progress = t * t * (3 - 2 * t);
        el.scrollTop = Math.round(progress * maxScroll);
        if (t < 1) requestAnimationFrame(frame);
        else resolve();
      }
      requestAnimationFrame(frame);
    });
    await new Promise((r) => setTimeout(r, 250));
    if (observer) observer.disconnect();
    const sorted = [...frames].sort((a, b) => a - b);
    const avg = frames.reduce((a, b) => a + b, 0) / Math.max(1, frames.length);
    const pick = (q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
    return {
      frames: frames.length,
      avgMs: +avg.toFixed(2),
      fps: +(1000 / avg).toFixed(1),
      p50: +pick(0.5).toFixed(2),
      p90: +pick(0.9).toFixed(2),
      p95: +pick(0.95).toFixed(2),
      p99: +pick(0.99).toFixed(2),
      maxMs: +sorted[sorted.length - 1].toFixed(2),
      over20ms: frames.filter((f) => f > 20).length,
      over33ms: frames.filter((f) => f > 33).length,
      longTasks: longTasks.length,
      longTaskTotalMs: +longTasks.reduce((a, b) => a + b, 0).toFixed(1),
      longTaskMaxMs: +Math.max(0, ...longTasks).toFixed(1),
      peakPxPerSec: Math.round((1.5 * maxScroll) / (duration / 1000)),
    };
  }, durationMs);
  console.log(`${label}:`, JSON.stringify(metrics));
  return metrics;
}

const client = await page.context().newCDPSession(page);
await client.send('Performance.enable');

async function perfSnapshot() {
  const { metrics } = await client.send('Performance.getMetrics');
  const map = Object.fromEntries(metrics.map((m) => [m.name, m.value]));
  return {
    task: map.TaskDuration ?? 0,
    script: map.ScriptDuration ?? 0,
    layout: map.LayoutDuration ?? 0,
    style: map.RecalcStyleDuration ?? 0,
    layoutCount: map.LayoutCount ?? 0,
    nodeCount: map.Nodes ?? 0,
  };
}

async function measured(label, duration) {
  const before = await perfSnapshot();
  const m = await measure(label, duration);
  const after = await perfSnapshot();
  m.main = {
    taskMs: +((after.task - before.task) * 1000).toFixed(0),
    scriptMs: +((after.script - before.script) * 1000).toFixed(0),
    layoutMs: +((after.layout - before.layout) * 1000).toFixed(0),
    styleMs: +((after.style - before.style) * 1000).toFixed(0),
    layoutCount: after.layoutCount - before.layoutCount,
  };
  console.log(`   main-thread: ${JSON.stringify(m.main)}`);
  return m;
}

const traced = process.env.TRACE === '1';
if (traced) {
  const traceEvents = [];
  client.on('Tracing.dataCollected', ({ value }) => traceEvents.push(...value));
  const traceDone = new Promise((resolve) => client.once('Tracing.tracingComplete', resolve));
  await client.send('Tracing.start', {
    categories: 'devtools.timeline,disabled-by-default-devtools.timeline,blink.user_timing,cc,v8.execute',
    transferMode: 'ReportEvents',
  });
  await measured('traced fling 1.4s', 1400);
  await client.send('Tracing.end');
  await traceDone;
  const totals = new Map();
  for (const e of traceEvents) {
    if (e.ph === 'X' && typeof e.dur === 'number' && e.dur > 1000) {
      totals.set(e.name, (totals.get(e.name) ?? 0) + e.dur / 1000);
    }
  }
  const top = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20);
  console.log('top trace events (ms):', JSON.stringify(top.map(([n, ms]) => [n, +ms.toFixed(1)])));
}

if (process.env.PROFILE === '1') {
  await client.send('Profiler.enable');
  await client.send('Profiler.setSamplingInterval', { interval: 200 });
  await client.send('Profiler.start');
  await measured('profiled fling 1.4s', 1400);
  const { profile } = await client.send('Profiler.stop');
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
  const selfTime = new Map();
  const deltas = profile.timeDeltas || [];
  const samples = profile.samples || [];
  for (let i = 0; i < samples.length; i++) {
    const node = nodes.get(samples[i]);
    const frame = node?.callFrame;
    const key = `${frame?.functionName || '(anonymous)'} @ ${(frame?.url || '').split('/').pop()}:${frame?.lineNumber ?? 0}`;
    selfTime.set(key, (selfTime.get(key) ?? 0) + (deltas[i] ?? 0));
  }
  const topCpu = [...selfTime.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20);
  console.log('cpu profile self ms:', JSON.stringify(topCpu.map(([k, us]) => [k, +(us / 1000).toFixed(1)])));
}

await page.bringToFront();
const runs = [];
for (let i = 0; i < 4; i++) {
  await page.waitForTimeout(350);
  runs.push(await measured(`fling 1.4s #${i + 1}`, 1400));
}
const fastRuns = [];
for (let i = 0; i < 3; i++) {
  await page.waitForTimeout(350);
  fastRuns.push(await measured(`fast fling 0.7s #${i + 1}`, 700));
}
for (const [tag, list] of [['1.4s flings', runs], ['0.7s flings', fastRuns]]) {
  const avg = (key) => +(list.reduce((sum, item) => sum + item[key], 0) / list.length).toFixed(2);
  const avgMain = (key) => +(list.reduce((sum, item) => sum + item.main[key], 0) / list.length).toFixed(1);
  console.log(
    `${tag} average: fps=${avg('fps')} avgMs=${avg('avgMs')} p95=${avg('p95')} max=${avg('maxMs')} over20=${avg('over20ms')} main[task=${avgMain('taskMs')} script=${avgMain('scriptMs')} layout=${avgMain('layoutMs')} style=${avgMain('styleMs')}]`,
  );
}

await app.close();

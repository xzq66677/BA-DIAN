import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const baseUrl = process.env.MAP_HARNESS_URL ?? 'http://127.0.0.1:5173/map-harness.html';
const outDir = resolve('artifacts/map-glb');
const allowFallback = process.argv.includes('--allow-fallback');
await mkdir(outDir, { recursive: true });
const browser = await chromium.launch(process.argv.includes('--software')
  ? { headless: true, args: ['--use-angle=swiftshader', '--enable-webgl'] }
  : { channel: 'chromium' });
const results = [];

async function capture(name, viewport, query, mobile = false) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(`${baseUrl}?${query}`, { waitUntil: 'networkidle' });
  await page.waitForFunction((requireGlb) => {
    const diagnostics = window.__mapHarness?.diagnostics();
    if (!diagnostics?.ready) return false;
    return !requireGlb || (
      diagnostics.asset.state === 'ready'
      && diagnostics.batchedGroups === 7
      && diagnostics.triangles > 0
    );
  }, !allowFallback, { timeout: 60000 });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const metrics = await page.evaluate(() => window.__mapHarness.diagnostics());
  const expectedRooms = Number(new URLSearchParams(query).get('rooms'));
  if (metrics.rooms !== expectedRooms) throw new Error(`${name}: expected ${expectedRooms} rooms, received ${metrics.rooms}`);
  if (metrics.bridges !== expectedRooms) throw new Error(`${name}: expected ${expectedRooms} bridges, received ${metrics.bridges}`);
  const frameSamples = await page.evaluate(() => new Promise(resolve => {
    const samples = [];
    let previous = performance.now();
    const sample = (time) => {
      samples.push(Math.max(0, time - previous));
      previous = time;
      if (samples.length < 12) requestAnimationFrame(sample);
      else resolve(samples);
    };
    requestAnimationFrame(sample);
  }));
  const medianFrameMs = [...frameSamples].sort((a, b) => a - b)[Math.floor(frameSamples.length / 2)];
  await page.screenshot({ path: resolve(outDir, `${name}.png`), fullPage: false });
  results.push({ name, viewport, query, metrics, medianFrameMs, errors });
  if (!allowFallback && metrics.asset.state !== 'ready') throw new Error(`${name}: map GLB did not load (${metrics.asset.state})`);
  if (errors.length) throw new Error(`${name}: browser errors: ${errors.join(' | ')}`);
  await context.close();
}

try {
  await capture('desktop-1-room', { width: 1440, height: 900 }, 'rooms=1&view=overview');
  await capture('desktop-overview', { width: 1440, height: 900 }, 'rooms=6&view=overview');
  await capture('desktop-room', { width: 1440, height: 900 }, 'rooms=6&view=room');
  await capture('desktop-core', { width: 1440, height: 900 }, 'rooms=6&view=core');
  await capture('mobile-overview', { width: 390, height: 844 }, 'rooms=6&view=overview', true);
  await capture('desktop-10-rooms', { width: 1440, height: 900 }, 'rooms=10&view=overview');
  await capture('mobile-10-rooms', { width: 390, height: 844 }, 'rooms=10&view=overview', true);
  await capture('desktop-20-rooms', { width: 1440, height: 900 }, 'rooms=20&view=overview');
  await writeFile(resolve(outDir, 'browser-metrics.json'), `${JSON.stringify(results, null, 2)}\n`);
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
}

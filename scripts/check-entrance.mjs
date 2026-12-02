import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push('PAGE ' + String(e) + '\n' + (e.stack || '')));
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
page.on('response', (r) => { if (r.status() === 404) console.log('404', r.url()); });
await page.goto('http://127.0.0.1:5199/entrance/prototypes/v5-entrance.html', { waitUntil: 'networkidle' });
await page.waitForTimeout(4000);
console.log('EARLY ERRORS', errors.slice(0, 20));
console.log('FLOW', await page.evaluate(() => ({ flow: !!window.__flow, ba: !!window.BA, phase: window.__flow?.phase?.(), body: document.body.innerText.slice(0, 200) })));
await page.screenshot({ path: '/tmp/entrance-debug.png' });
await page.evaluate(() => window.__flow.skip());
await page.waitForTimeout(1000);
await page.evaluate(() => window.__flow.create());
await page.waitForTimeout(900);
await page.evaluate(() => window.__flow.ready());
await page.waitForTimeout(900);
await page.evaluate(() => window.__flow.toSelect());
await page.waitForTimeout(2200);
const state = await page.evaluate(() => window.__flow.state());
console.log('STATE', JSON.stringify({ phase: state.phase, sel: state.sel, selCount: state.selCount, chp: state.selPanel.chp, name: state.selPanel.name, title: state.selPanel.title }, null, 2));
const tabs = await page.locator('.tab').count();
const visualIds = await page.evaluate(() => Object.fromEntries(
  ['mabaoguo', 'hero-today', 'dapihuai', 'bee-hero', 'mcree', 'luge']
    .map((id) => [id, window.BA.loadedCollaborationVisualId?.(id)]),
));
console.log('TABS', tabs);
console.log('GLB', visualIds);
const selected = {};
for (const [i, id] of [[4, 'mabaoguo'], [7, 'hero-today'], [9, 'dapihuai'], [11, 'bee-hero'], [12, 'mcree'], [13, 'luge']]) {
  await page.evaluate((n) => window.__flow.select(n), i);
  await page.waitForTimeout(700);
  const s = await page.evaluate(() => window.__flow.state());
  selected[id] = s.sel;
  console.log('SELECT', id, JSON.stringify({ sel: s.sel, name: s.selPanel.name, chp: s.selPanel.chp }));
  await page.screenshot({ path: `/tmp/entrance-${id}.png` });
}
console.log('ERRORS', errors.slice(0, 10));
const ok = state.selCount === 14
  && tabs === 14
  && visualIds.mabaoguo === 'mabaoguo-glb-v2'
  && visualIds['hero-today'] === 'hero-today-glb-v2'
  && visualIds.dapihuai === 'dapihuai-glb-v2'
  && visualIds['bee-hero'] === 'bee-hero-glb-v2'
  && visualIds.mcree === 'mcree-glb-v2'
  && visualIds.luge === 'luge-glb-v2'
  && selected.mabaoguo === 'mabaoguo'
  && selected['hero-today'] === 'hero-today'
  && selected.dapihuai === 'dapihuai'
  && selected['bee-hero'] === 'bee-hero'
  && selected.mcree === 'mcree'
  && selected.luge === 'luge'
  && errors.length === 0;
console.log(ok ? 'RESULT PASS' : 'RESULT FAIL');
await browser.close();
if (!ok) process.exitCode = 1;

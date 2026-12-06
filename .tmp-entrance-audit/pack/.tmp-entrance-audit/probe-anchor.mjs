import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(process.env.V8_URL, { waitUntil: 'networkidle' });
await page.waitForTimeout(7000);
const r = await page.evaluate(async () => {
  const V = window.__v8;
  const raf = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
  const a = V.anchor();
  const fov = 31, tanV = Math.tan(fov * Math.PI / 360);
  const Dh = a.h / (2 * tanV * 0.68);
  const P = [a.x + 0.16, 1.06, a.z + Dh];
  const T = [a.x, a.h / 2, a.z];
  V.camSet(P, T, fov); await raf();
  return { a, Dh, P, T, box: V.box(), view: V.view() };
});
console.log(JSON.stringify(r, null, 1));
await browser.close();

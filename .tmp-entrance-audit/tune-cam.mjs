import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const out = path.resolve('.tmp-entrance-audit/v8');
fs.mkdirSync(out, { recursive: true });
const URL = process.env.V8_URL || 'http://localhost:5173/entrance/prototypes/v8-entrance.html';

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(URL, { waitUntil: 'networkidle' });

async function place(cfg) {
  return await page.evaluate(async (cfg) => {
    const V = window.__v8;
    const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const a = V.anchor();
    const tanV = Math.tan((cfg.fov * Math.PI) / 360);
    const tgtH = cfg.hFrac * window.innerHeight;
    const tgt = { x: cfg.cx * window.innerWidth, y: (cfg.bottom - cfg.hFrac / 2) * window.innerHeight };
    let Dh = (a.h / (2 * tanV * cfg.hFrac)) * cfg.distK;
    const n = Math.hypot(cfg.dir[0], cfg.dir[1]);
    const ux = cfg.dir[0] / n, uz = cfg.dir[1] / n;
    let T = [a.x, a.mid, a.z];
    let P = [a.x + ux * Dh, cfg.camY, a.z + uz * Dh];
    const cen = (b) => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];

    for (let outer = 0; outer < 4; outer++) {
      for (let inner = 0; inner < 4; inner++) {
        V.camSet(P, T, cfg.fov); await raf();
        const c1 = cen(V.box());
        V.camSet(P, [T[0] + 0.2, T[1], T[2]], cfg.fov); await raf();
        const c2 = cen(V.box());
        V.camSet(P, [T[0], T[1] + 0.2, T[2]], cfg.fov); await raf();
        const c3 = cen(V.box());
        const a11 = (c2[0] - c1[0]) / 0.2, a12 = (c3[0] - c1[0]) / 0.2;
        const a21 = (c2[1] - c1[1]) / 0.2, a22 = (c3[1] - c1[1]) / 0.2;
        const det = a11 * a22 - a12 * a21 || 1e-6;
        const rx = tgt.x - c1[0], ry = tgt.y - c1[1];
        T = [T[0] + (rx * a22 - a12 * ry) / det, T[1] + (a11 * ry - rx * a21) / det, T[2]];
        if (Math.abs(rx) < 3 && Math.abs(ry) < 3) break;
      }
      V.camSet(P, T, cfg.fov); await raf();
      const b = V.box();
      const k = tgtH / b.h;
      if (Math.abs(k - 1) < 0.012) break;
      const cur = Math.hypot(P[0] - a.x, P[2] - a.z);
      Dh = cur * Math.pow(k, 0.92);
      P = [a.x + ux * Dh, cfg.camY, a.z + uz * Dh];
      T = [a.x, a.mid, a.z];
    }
    V.camSet(P, T, cfg.fov); await raf();
    const b = V.box();
    return {
      pos: P.map((n2) => +n2.toFixed(2)), look: T.map((n2) => +n2.toFixed(2)), fov: cfg.fov,
      box: b, hFrac: +(b.h / b.H).toFixed(3), feet: +(b.y1 / b.H).toFixed(3),
      cx: +(((b.x0 + b.x1) / 2) / b.W).toFixed(3),
    };
  }, cfg);
}

await page.waitForTimeout(7000);
let r = await place({ fov: 31, hFrac: 0.68, bottom: 0.9, cx: 0.455, dir: [0.16, 1], camY: 1.06, distK: 1 });
await page.waitForTimeout(400);
console.log('menu', JSON.stringify(r));
await page.screenshot({ path: path.join(out, 'tune-menu.png') });

await page.evaluate(() => document.getElementById('createBtn').click());
await page.waitForTimeout(2800);
r = await place({ fov: 31, hFrac: 0.8, bottom: 0.92, cx: 0.53, dir: [0.1, 1], camY: 1.15, distK: 1 });
await page.waitForTimeout(400);
console.log('select', JSON.stringify(r));
await page.screenshot({ path: path.join(out, 'tune-select.png') });

await browser.close();
console.log('done');

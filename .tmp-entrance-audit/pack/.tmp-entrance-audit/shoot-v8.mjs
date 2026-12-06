import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const out = path.resolve('.tmp-entrance-audit/v8');
fs.mkdirSync(out, { recursive: true });
const URL = process.env.V8_URL || 'http://localhost:5173/entrance/prototypes/v8-entrance.html';

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.on('console', (m) => { if (m.type() === 'error') console.log('[err]', m.text()); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(URL, { waitUntil: 'networkidle' });
await page.waitForTimeout(2200);
await page.screenshot({ path: path.join(out, '01-intro.png'), timeout: 150000 });
await page.waitForTimeout(4200);
await page.screenshot({ path: path.join(out, '02-menu.png'), timeout: 150000 });
console.log('phase', await page.evaluate(() => window.__v8?.phase()));

// 选角
await page.evaluate(() => document.getElementById('createBtn').click());
await page.waitForTimeout(2200);
await page.screenshot({ path: path.join(out, '03-select.png'), timeout: 150000 });
console.log('phase2', await page.evaluate(() => window.__v8?.phase()));

// 换角色
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.rp')].find((x) => x.textContent.includes('五条悟'));
  b?.click();
});
await page.waitForTimeout(1800);
await page.screenshot({ path: path.join(out, '04-select-gojo.png'), timeout: 150000 });

// 玩法
await page.evaluate(() => document.getElementById('backMenu').click());
await page.waitForTimeout(1600);
await page.evaluate(() => document.getElementById('howBtn').click());
await page.waitForTimeout(900);
await page.screenshot({ path: path.join(out, '05-how.png'), timeout: 150000 });

// 移动端（先关掉桌面页，避免两个 WebGL 上下文在软件渲染下互相拖死）
await page.close();
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await mobile.goto(URL, { waitUntil: 'networkidle' });
await mobile.waitForTimeout(2200);
await mobile.screenshot({ path: path.join(out, '06-mobile-intro.png'), timeout: 150000 });
await mobile.waitForTimeout(4200);
await mobile.screenshot({ path: path.join(out, '07-mobile-menu.png'), timeout: 150000 });
await mobile.evaluate(() => document.getElementById('createBtn').click());
await mobile.waitForTimeout(2200);
await mobile.screenshot({ path: path.join(out, '08-mobile-select.png'), timeout: 150000 });

await browser.close();
console.log('done');


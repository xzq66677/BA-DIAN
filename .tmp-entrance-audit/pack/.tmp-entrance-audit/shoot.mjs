import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const out = path.resolve('.tmp-entrance-audit/shots');
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.on('console', (m) => { if (m.type() === 'error') console.log('[console.error]', m.text()); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
await page.screenshot({ path: path.join(out, '01-intro-2s.png') });
await page.waitForTimeout(3500);
await page.screenshot({ path: path.join(out, '02-intro-6s.png') });

const frame = page.frames().find((f) => f.url().includes('v5-entrance'));
if (frame) {
  console.log('iframe found', frame.url());
  await frame.evaluate(() => {
    const b = document.getElementById('skipIntro');
    if (b) b.click();
  }).catch((e) => console.log('skip err', e.message));
}
await page.waitForTimeout(3200);
await page.screenshot({ path: path.join(out, '03-menu.png') });

// 进入房间设置
await frame?.evaluate(() => document.getElementById('createBtn')?.click()).catch(() => {});
await page.waitForTimeout(900);
await page.screenshot({ path: path.join(out, '04-create-dialog.png') });

// 返回选角，进入选角界面看下
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.entrance-settings-actions button')].find((b) => b.textContent.includes('返回选角'));
  btn?.click();
}).catch(() => {});
await page.waitForTimeout(600);
await frame?.evaluate(() => {
  document.getElementById('createBtn')?.click();
  setTimeout(() => document.getElementById('toSelectBtn')?.click(), 900);
}).catch(() => {});
await page.waitForTimeout(2600);
await page.screenshot({ path: path.join(out, '05-select.png') });

// 移动端
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await mobile.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await mobile.waitForTimeout(6000);
await mobile.screenshot({ path: path.join(out, '06-mobile-intro.png') });
const mf = mobile.frames().find((f) => f.url().includes('v5-entrance'));
await mf?.evaluate(() => document.getElementById('skipIntro')?.click()).catch(() => {});
await mobile.waitForTimeout(3200);
await mobile.screenshot({ path: path.join(out, '07-mobile-menu.png') });

await browser.close();
console.log('done');

import { chromium } from 'playwright';

const target = process.argv[2] || 'bee-hero';
const index = { mabaoguo: 4, 'hero-today': 7, dapihuai: 9, 'bee-hero': 11, mcree: 12, luge: 13 }[target];
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push('PAGE ' + String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
page.on('response', (r) => { if (r.status() >= 400) console.log('HTTP', r.status(), r.url()); });
await page.goto('http://127.0.0.1:5199/', { waitUntil: 'domcontentloaded' });
const frame = page.frameLocator('.entrance-frame');
await frame.locator('#skipIntro').waitFor({ state: 'visible', timeout: 15000 });
await frame.locator('#skipIntro').click();
await page.waitForTimeout(800);
await frame.locator('#createBtn').click();
await page.waitForTimeout(600);
await frame.locator('#toSelectBtn').click();
await page.waitForTimeout(900);
await frame.locator('#selTabRow .tab').nth(index).click();
await page.waitForTimeout(400);
const sel = await page.evaluate(() => document.querySelector('.entrance-frame').contentWindow.__flow.state().sel);
console.log('SELECTED', sel);
await frame.locator('#confirmBtn').click();
await page.locator('.entrance-settings').waitFor({ state: 'visible', timeout: 10000 });
const selects = page.locator('.entrance-settings select');
console.log('SELECTS', await selects.count());
await selects.nth(1).selectOption('1');
await page.getByRole('button', { name: '创建房间', exact: true }).click();
await page.locator('.tcg-lobby').waitFor({ state: 'visible', timeout: 15000 });
console.log('LOBBY', await page.locator('.seat-slot').count(), 'seats');
await page.getByRole('button', { name: /开始对局/ }).click();
await page.locator('.b3-host').waitFor({ state: 'visible', timeout: 30000 });
await page.waitForTimeout(5000);
console.log('3D', await page.evaluate(() => ({
  failed: document.querySelector('.b3-host')?.getAttribute('data-failed'),
  canvases: document.querySelectorAll('.b3-host canvas').length,
  text: document.body.innerText.slice(0, 300),
})));
await page.screenshot({ path: `/tmp/battle-${target}.png` });
console.log('ERRORS', errors.slice(0, 10));
await browser.close();

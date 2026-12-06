import { chromium } from 'playwright';

const URL = 'http://localhost:5174/';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
await p.goto(URL, { waitUntil: 'networkidle' });
await p.waitForTimeout(9000);
await p.screenshot({ path: '.tmp-entrance-audit/v8/app-01-menu.png' });

const frame = p.frameLocator('iframe.entrance-frame');
await frame.locator('#createBtn').click();
await p.waitForTimeout(2200);
await p.screenshot({ path: '.tmp-entrance-audit/v8/app-02-select.png' });

await frame.locator('#confirmBtn').click();
await p.waitForTimeout(900);
await p.screenshot({ path: '.tmp-entrance-audit/v8/app-03-settings.png' });

// 关掉设置框，回选角，再测「加入房间」
await p.locator('.entrance-settings-actions button').first().click();
await p.waitForTimeout(600);
await frame.locator('#backMenu').click();
await p.waitForTimeout(1800);
await frame.locator('#joinBtn').click();
await p.waitForTimeout(1600);
await frame.locator('#confirmBtn').click();
await p.waitForTimeout(900);
await p.screenshot({ path: '.tmp-entrance-audit/v8/app-04-join.png' });

console.log('ok');
await b.close();

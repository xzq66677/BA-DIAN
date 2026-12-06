import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1440, height: 810 } });
await p.goto('http://localhost:5174/?entrance=v5', { waitUntil: 'networkidle' });
await p.waitForTimeout(3000);
console.log('v5 frame:', (await p.evaluate(() => document.querySelector('iframe.entrance-frame')?.getAttribute('src'))));
await p.screenshot({ path: '.tmp-entrance-audit/v8/app-v5.png' });
await b.close();

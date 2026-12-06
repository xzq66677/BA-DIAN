import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto('http://localhost:5174/entrance/prototypes/v8-entrance.html', { waitUntil: 'networkidle' });
await p.waitForTimeout(9000);
await p.evaluate(() => { window.__testYaw && window.__testYaw(2.85); });
await b.close();

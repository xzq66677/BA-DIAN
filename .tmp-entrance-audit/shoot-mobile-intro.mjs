import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const p = await ctx.newPage();
await p.goto('http://localhost:5174/', { waitUntil: 'networkidle' });
await p.waitForTimeout(3200);
await p.screenshot({ path: '.tmp-entrance-audit/v8/m-app-00-intro.png' });
await b.close();

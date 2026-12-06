import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto('http://localhost:5174/entrance/prototypes/v8-entrance.html', { waitUntil: 'domcontentloaded' });
for (const t of [2600, 4200]) {
  await p.waitForTimeout(t === 2600 ? 2600 : 1600);
  await p.screenshot({ path: `.tmp-entrance-audit/v8/card-${t}.png` });
}
await b.close();

import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await p.goto('http://localhost:5174/entrance/prototypes/v8-entrance.html', { waitUntil: 'networkidle' });
await p.waitForTimeout(9000);
const info = await p.evaluate(() => {
  const m = document.querySelector('.menu');
  const cs = getComputedStyle(m, '::before');
  return { h: cs.height, b: cs.bottom, bg: cs.backgroundImage.slice(0,80), z: cs.zIndex, pos: cs.position, op: getComputedStyle(m).opacity };
});
console.log(info);
await b.close();

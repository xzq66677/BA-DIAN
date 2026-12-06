import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1400, height: 800 } });
p.on('pageerror', e => console.log('[pageerror]', e.message));
await p.goto('http://localhost:5174/', { waitUntil: 'networkidle' });
await p.waitForTimeout(8000);
const info = await p.evaluate(() => {
  const f = document.querySelector('iframe.entrance-frame');
  const w = f && f.contentWindow;
  if (!w) return { no: 'win' };
  return {
    flow: !!w.__flow,
    createOnclick: typeof w.document.getElementById('createBtn').onclick,
    confirmOnclick: typeof w.document.getElementById('confirmBtn').onclick,
    joinOnclick: typeof w.document.getElementById('joinBtn').onclick,
  };
});
console.log(info);
await b.close();

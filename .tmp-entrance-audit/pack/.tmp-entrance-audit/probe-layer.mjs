import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto('http://localhost:5174/entrance/prototypes/v8-entrance.html', { waitUntil: 'networkidle' });
await p.waitForTimeout(7000);
const r = await p.evaluate(() => {
  const out = [];
  for (const [x,y] of [[300,500],[470,500],[600,500],[300,420],[300,810]]) {
    const els = document.elementsFromPoint(x,y).slice(0,4).map(e => {
      const c = getComputedStyle(e);
      return e.tagName+'.'+e.className+' bg='+c.backgroundImage.slice(0,60)+'/'+c.backgroundColor;
    });
    out.push([x,y,els]);
  }
  return out;
});
console.log(JSON.stringify(r,null,1));
await b.close();

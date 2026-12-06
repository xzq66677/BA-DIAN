import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto('http://localhost:5174/entrance/prototypes/v8-entrance.html', { waitUntil: 'networkidle' });
await p.waitForTimeout(8000);
const r = await p.evaluate(() => {
  const { scene, camera, THREE } = window.__v8;
  const rc = new THREE.Raycaster();
  const out = [];
  for (const [x,y] of [[1240,300],[1780,430],[1780,560],[1500,250],[1250,250]]) {
    const nd = new THREE.Vector2((x/1920)*2-1, -(y/1080)*2+1);
    rc.setFromCamera(nd, camera);
    const hit = rc.intersectObjects(scene.children, true).slice(0,2).map(h => ({
      d: +h.distance.toFixed(2),
      geo: h.object.geometry?.type,
      pos: h.object.getWorldPosition(new THREE.Vector3()).toArray().map(v=>+v.toFixed(2)),
      size: h.object.geometry?.parameters ? JSON.stringify(h.object.geometry.parameters).slice(0,90) : ''
    }));
    out.push([x,y,hit]);
  }
  return out;
});
console.log(JSON.stringify(r,null,1));
await b.close();

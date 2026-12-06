import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto('http://localhost:5174/entrance/prototypes/v8-entrance.html', { waitUntil: 'networkidle' });
await p.waitForTimeout(8000);
const r = await p.evaluate(() => {
  const { scene, camera, THREE } = window.__v8;
  const rc = new THREE.Raycaster();
  rc.setFromCamera(new THREE.Vector2((1800/1920)*2-1, -(500/1080)*2+1), camera);
  const hits = rc.intersectObjects(scene.children, true).filter(h => !h.object.isSprite && !h.object.isPoints).slice(0,3);
  return hits.map(h => ({
    d: +h.distance.toFixed(2), type: h.object.type,
    gp: h.object.geometry?.parameters ? JSON.stringify(h.object.geometry.parameters).slice(0,120) : '',
    wp: h.object.getWorldPosition(new THREE.Vector3()).toArray().map(v=>+v.toFixed(2)),
    parent: h.object.parent?.type + '/' + (h.object.parent?.position ? h.object.parent.position.toArray().map(v=>+v.toFixed(1)).join(',') : '')
  }));
});
console.log(JSON.stringify(r,null,1));
await b.close();

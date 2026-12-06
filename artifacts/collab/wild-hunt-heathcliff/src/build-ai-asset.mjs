import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const assetDir = path.resolve(here, '..');
const evidenceDir = path.join(assetDir, 'evidence');
await mkdir(evidenceDir, { recursive: true });

const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => pageErrors.push(e.message));
page.on('requestfailed', (r) => failedRequests.push(`${r.url()} ${r.failure()?.errorText ?? ''}`));

try {
  await page.goto('http://127.0.0.1:5211/ai-index.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__aiWildHuntReady === true, null, { timeout: 120000 });

  const validation = await page.evaluate(() => window.__aiWildHunt.validate());
  await writeFile(path.join(evidenceDir, 'validation-ai.json'), `${JSON.stringify(validation, null, 2)}\n`);

  const exported = await page.evaluate(() => window.__aiWildHunt.exportGlb());
  const shotNames = ['idle', 'mount', 'mountedAttack', 'dismount', 'attackSwing', 'dead'];
  const shots = await page.evaluate((names) => {
    const w = window.__aiWildHunt;
    const out = {};
    const camBase = w.camera.position.clone();
    const targetBase = w.controls.target.clone();
    for (const name of names) {
      const c = w.asset.clips.find((x) => x.name === name);
      const t = name === 'mountedAttack' ? c.duration * 0.62 : c.duration * 0.92;
      w.seek(name, t);
      // Follow the charge displacement so the subject stays in frame.
      const follow = name === 'mountedAttack' ? w.asset.chargeOffset.position.z : 0;
      w.camera.position.copy(camBase).addScaledVector(new (w.camera.position.constructor)(0, 0, 1), follow);
      w.controls.target.copy(targetBase).addScaledVector(new (w.camera.position.constructor)(0, 0, 1), follow);
      w.controls.update();
      w.renderer.render(w.scene, w.camera);
      out[name] = w.renderer.domElement.toDataURL('image/png');
    }
    w.camera.position.copy(camBase);
    w.controls.target.copy(targetBase);
    w.controls.update();
    w.seek('idle', 0);
    return out;
  }, shotNames);
  for (const [name, dataUrl] of Object.entries(shots)) {
    await writeFile(path.join(evidenceDir, `ai-preview-${name}.png`), Buffer.from(dataUrl.split(',')[1], 'base64'));
  }

  const glbPath = path.join(assetDir, exported.file);
  const glbBuffer = await import('node:fs/promises').then((fs) => fs.readFile(glbPath));
  const sha256 = createHash('sha256').update(glbBuffer).digest('hex');
  const report = {
    exported, sha256,
    validationErrors: validation.errors,
    shots: Object.keys(shots),
    consoleErrors, pageErrors, failedRequests,
  };
  await writeFile(path.join(evidenceDir, 'build-ai-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  if (validation.errors.length || consoleErrors.length || pageErrors.length || failedRequests.length) process.exitCode = 1;
} finally {
  await browser.close();
}

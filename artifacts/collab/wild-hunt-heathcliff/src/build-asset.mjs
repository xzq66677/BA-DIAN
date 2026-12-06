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
page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
page.on('pageerror', (error) => pageErrors.push(error.message));
page.on('requestfailed', (request) => failedRequests.push(`${request.url()} ${request.failure()?.errorText ?? ''}`));

try {
  await page.goto('http://127.0.0.1:5211/', { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.__wildHuntReady === true, null, { timeout: 60000 });

  const validation = await page.evaluate(() => window.__wildHunt.validate());
  await writeFile(path.join(evidenceDir, 'validation.json'), `${JSON.stringify(validation, null, 2)}\n`);

  const exported = await page.evaluate(() => window.__wildHunt.exportGlb());
  const shots = await page.evaluate(() => window.__wildHunt.captureEvidence());

  const glbPath = path.join(assetDir, exported.file);
  const glbBuffer = await import('node:fs/promises').then((fs) => fs.readFile(glbPath));
  const sha256 = createHash('sha256').update(glbBuffer).digest('hex');

  const report = {
    exported,
    sha256,
    validationErrors: validation.errors,
    shots: Object.keys(shots),
    consoleErrors,
    pageErrors,
    failedRequests,
  };
  await writeFile(path.join(evidenceDir, 'build-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  if (validation.errors.length || consoleErrors.length || pageErrors.length || failedRequests.length) process.exitCode = 1;
} finally {
  await browser.close();
}

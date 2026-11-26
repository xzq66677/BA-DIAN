// 视觉验收取证：首页 / 角色 harness / 真实 3D 对局，多视口截图 + 控制台错误。
// 用法：node scripts/visual-audit.mjs <输出目录> [baseUrl]
import { chromium } from 'playwright';
import fs from 'node:fs';

const OUT = process.argv[2] || 'artifacts/visual';
const BASE = process.argv[3] || 'http://127.0.0.1:5173';
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const errors = [];
function watch(page, tag) {
  page.on('pageerror', (e) => errors.push(`${tag}:pageerror:${e}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag}:console:${m.text()}`); });
}
async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log('shot', name);
}

const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
watch(desktop, 'desktop');
await desktop.goto(BASE, { waitUntil: 'load' });
await desktop.waitForSelector('.tcg-lobby', { timeout: 20000 });
await desktop.waitForTimeout(600);
await shot(desktop, 'home-desktop');
await desktop.screenshot({ path: `${OUT}/home-desktop-full.png`, fullPage: true });

// 大厅实时预览：切换角色 + 姿态
await desktop.locator('.char-chip', { hasText: '卖大伊万的小女孩' }).click();
await desktop.waitForTimeout(800);
await shot(desktop, 'lobby-preview-ivan');
await desktop.locator('.char-chip', { hasText: '五条悟' }).click();
await desktop.locator('.pose-chip', { hasText: '出手' }).click();
await desktop.waitForTimeout(800);
await shot(desktop, 'lobby-preview-gojo-attack');
await desktop.locator('.pose-chip', { hasText: '待机' }).click();
await desktop.waitForTimeout(300);

const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
watch(mobile, 'mobile');
await mobile.goto(BASE, { waitUntil: 'load' });
await mobile.waitForSelector('.tcg-lobby', { timeout: 20000 });
await mobile.waitForTimeout(600);
await shot(mobile, 'home-mobile');
await mobile.screenshot({ path: `${OUT}/home-mobile-full.png`, fullPage: true });
await mobile.close();

const harness = await browser.newPage({ viewport: { width: 1440, height: 900 } });
watch(harness, 'harness');
await harness.goto(`${BASE}/char-harness.html`, { waitUntil: 'load' });
await harness.waitForTimeout(400);
await shot(harness, 'char-lineup');
for (const [char, pose, extra] of [
  ['gojo', 'reset', ''], ['gojo', 'attack', ''], ['laodaye', 'reset', ''],
  ['bagun', 'reset', '&stick=1'], ['chuixiao', 'cast', ''], ['ivan-girl', 'reset', ''],
  ['ivan-girl', 'attack', ''], ['hero-today', 'cast', ''], ['dajianke', 'cast', ''],
]) {
  await harness.goto(`${BASE}/char-harness.html?char=${char}&pose=${pose}&view=three${extra}`, { waitUntil: 'load' });
  await harness.waitForTimeout(250);
  await shot(harness, `char-${char}-${pose}`);
}
await harness.close();

// 真实对局：创建单人 +AI 房间，进入 3D 战场
await desktop.locator('input[placeholder="输入昵称"]').fill('视觉验收');
await desktop.locator('.char-chip', { hasText: '五条悟' }).click();
await desktop.locator('label.field', { hasText: 'AI 数量' }).locator('select').selectOption('2');
await desktop.getByRole('button', { name: /单人开局|创建房间/ }).first().click();
await desktop.waitForSelector('.battlefield', { timeout: 20000 });
await desktop.waitForTimeout(2500);
const has3d = await desktop.locator('.b3-canvas').count();
console.log('3d canvas count', has3d);
await shot(desktop, 'game-desktop');
const sample = () => desktop.evaluate(() => ({
  viewport: { width: innerWidth, height: innerHeight },
  dpr: devicePixelRatio,
  stats: window.__b3scene?.debugStats() ?? null,
  init: window.__b3log?.entries().find((e) => e.ev === 'scene-init')?.info ?? null,
}));
const diagnostics = { desktop: await sample() };

// 真实出拳后进入行动阶段，作为 active-play 证据
const throwBtn = desktop.getByRole('button', { name: /开始出拳/ }).first();
if (await throwBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
  await throwBtn.click();
  await desktop.locator('.throw-card').first().click();
  await desktop.waitForSelector('[data-testid="global-announce"]', { state: 'visible', timeout: 10000 });
  await shot(desktop, 'game-active-announce');
  await desktop.getByRole('button', { name: /📣 播报/ }).click();
  await desktop.waitForSelector('[data-testid="announce-drawer"]');
  await shot(desktop, 'game-announce-drawer');
  diagnostics.announcements = await desktop.locator('[data-testid="announce-line"]').evaluateAll(lines => lines.map(line => line.textContent));
  await desktop.getByRole('button', { name: '收起' }).click();
  await desktop.waitForTimeout(300);
  await shot(desktop, 'game-active');
  diagnostics.active = await sample();
}

await desktop.setViewportSize({ width: 390, height: 844 });
await desktop.waitForTimeout(1200);
await shot(desktop, 'game-mobile');
await desktop.getByRole('button', { name: /📣 播报/ }).click();
await desktop.waitForSelector('[data-testid="announce-drawer"]');
await shot(desktop, 'game-mobile-announce');
diagnostics.announcementDrawerTop = await desktop.locator('[data-testid="announce-drawer"]').evaluate(el => ({ top: el.getBoundingClientRect().top, headerHeight: document.querySelector('.tcg-header')?.getBoundingClientRect().height }));
await desktop.getByRole('button', { name: '收起' }).click();
diagnostics.mobile = await sample();
await desktop.setViewportSize({ width: 1440, height: 900 });
await desktop.waitForTimeout(800);

fs.writeFileSync(`${OUT}/diagnostics.json`, JSON.stringify(diagnostics, null, 2));
fs.writeFileSync(`${OUT}/errors.json`, JSON.stringify({ has3d, errors }, null, 2));
console.log('errors', errors.length);
if (errors.length) console.log(errors.slice(0, 20).join('\n'));
await browser.close();
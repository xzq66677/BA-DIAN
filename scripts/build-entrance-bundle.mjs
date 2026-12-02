/**
 * 重建电影感入口的 Three.js 角色 bundle。
 *
 * 入口原型是独立 HTML，不经过 Vite；这里把当前角色工厂（含 GLB 加载器）打成
 * `window.BA` 供 `v5-entrance.html` 使用。GLB 文件不内联，入口在运行时通过
 * `setCollaborationAssetUrl` 指向 `client/public/entrance/assets/models/`。
 *
 * 用法：node scripts/build-entrance-bundle.mjs
 */
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
await build({
  entryPoints: [path.join(ROOT, 'client/src/battle3d/render-entry.ts')],
  outfile: path.join(ROOT, 'client/public/entrance/prototypes/menu-bundle.js'),
  bundle: true,
  format: 'iife',
  globalName: 'BA',
  platform: 'browser',
  target: 'es2020',
  charset: 'utf8',
  logLevel: 'warning',
  logOverride: { 'empty-import-meta': 'silent' },
  legalComments: 'eof',
});
console.log('built client/public/entrance/prototypes/menu-bundle.js');

import { fileURLToPath } from 'node:url';
import { buildCharacterGlb, decorateMcree } from '../../_shared/build-character-glb.mjs';

// 麦克雷：红披风 + 宽檐帽 + 左轮；9 段通用动作 + 装弹/翻滚/治疗弹/午时已到 4 段专属动作。
await buildCharacterGlb({
  id: 'mcree',
  rootName: 'McreeRoot',
  colors: { main: 0x9c3b2a, accent: 0xd8b04a, skin: 0xe8c49a, dark: 0x2e2822 },
  decorate: decorateMcree,
  clips: [
    { name: 'idle', duration: 2.64, progress: false },
    { name: 'walk', duration: 1, progress: false },
    { name: 'attack', duration: 0.9 },
    { name: 'cast', duration: 1.2, progress: false },
    { name: 'flinch', duration: 0.64 },
    { name: 'dead', duration: 1.25 },
    { name: 'revive', duration: 0.9 },
    { name: 'victory', duration: 2.2, progress: false },
    { name: 'reload', duration: 0.9 },
    { name: 'roll', duration: 0.9 },
    { name: 'heal', duration: 0.9 },
    { name: 'highNoon', duration: 1.5 },
    { name: 'crouch', duration: 0.7 },
  ],
  out: fileURLToPath(new URL('../model/mcree.glb', import.meta.url)),
});

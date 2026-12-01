import { fileURLToPath } from 'node:url';
import { buildCharacterGlb, decorateBee } from '../../_shared/build-character-glb.mjs';

// 蜜蜂侠：黄黑配色 + 蜂翼/触角/尾刺；9 段动作覆盖待机、行走、突刺、施法、受击、死亡、复活、胜利、蹲伏。
await buildCharacterGlb({
  id: 'bee-hero',
  rootName: 'BeeHeroRoot',
  colors: { main: 0xd8a61f, accent: 0x2a2620, skin: 0xe8c49a, dark: 0x2e2822 },
  decorate: decorateBee,
  clips: [
    { name: 'idle', duration: 2.64, progress: false },
    { name: 'walk', duration: 1, progress: false },
    { name: 'attack', duration: 0.85 },
    { name: 'cast', duration: 1.2, progress: false },
    { name: 'flinch', duration: 0.64 },
    { name: 'dead', duration: 1.25 },
    { name: 'revive', duration: 0.9 },
    { name: 'victory', duration: 2.2, progress: false },
    { name: 'crouch', duration: 0.7 },
  ],
  out: fileURLToPath(new URL('../model/bee-hero.glb', import.meta.url)),
});

import { fileURLToPath } from 'node:url';
import { buildCharacterGlb, decoratePriest } from '../../_shared/build-character-glb.mjs';

const out = fileURLToPath(new URL('../model/priest.glb', import.meta.url));
await buildCharacterGlb({
  id: 'priest',
  rootName: 'PriestRoot',
  colors: { main: 0x151515, accent: 0xe6bea0, skin: 0xe6bea0, dark: 0x0f0f0f },
  decorate: decoratePriest,
  out,
  clips: [
    { name: 'idle', duration: 2.64, progress: false },
    { name: 'walk', duration: 1, progress: false },
    { name: 'attack', duration: 0.9 },
    { name: 'cast', duration: 1.2, progress: false },
    { name: 'flinch', duration: 0.64 },
    { name: 'dead', duration: 1.25 },
    { name: 'revive', duration: 0.9 },
    { name: 'victory', duration: 2.2, progress: false },
    { name: 'crouch', duration: 0.7 },
  ],
});

import { bakeKitCharacter } from '../../_shared/bake-kit-character.mjs';
import { createMabaoguoRig } from '../../../../client/src/battle3d/characters/mabaoguo.ts';

const out = new URL('../model/mabaoguo.glb', import.meta.url);
await bakeKitCharacter({
  id: 'mabaoguo',
  rootName: 'MabaoguoRoot',
  createRig: (scale) => createMabaoguoRig(scale),
  out,
  label: '马保国',
});

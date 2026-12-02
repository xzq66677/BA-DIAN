import { bakeKitCharacter } from '../../_shared/bake-kit-character.mjs';
import { createMabaoguoRig } from './rig.mjs';

const out = new URL('../model/mabaoguo.glb', import.meta.url);
await bakeKitCharacter({
  id: 'mabaoguo',
  rootName: 'MabaoguoRoot',
  createRig: (scale) => createMabaoguoRig(scale),
  out,
  label: '马保国 · 太极宗师重制',
  hairStyle: false,
});

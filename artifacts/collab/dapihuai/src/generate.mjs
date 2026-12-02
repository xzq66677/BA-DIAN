import { bakeKitCharacter } from '../../_shared/bake-kit-character.mjs';
import { createDapihuaiRig } from './rig.mjs';

const out = new URL('../model/dapihuai.glb', import.meta.url);
await bakeKitCharacter({
  id: 'dapihuai',
  rootName: 'DapihuaiRoot',
  createRig: (scale) => createDapihuaiRig(scale),
  out,
  label: '大屁孩 · 爆裂幼崽重制',
  hairStyle: false,
});

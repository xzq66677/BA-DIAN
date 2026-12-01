import { bakeKitCharacter } from '../../_shared/bake-kit-character.mjs';
import { createDapihuaiRig } from '../../../../client/src/battle3d/characters/dapihuai.ts';

const out = new URL('../model/dapihuai.glb', import.meta.url);
await bakeKitCharacter({
  id: 'dapihuai',
  rootName: 'DapihuaiRoot',
  createRig: (scale) => createDapihuaiRig(scale),
  out,
  label: '大屁孩',
});

import { bakeKitCharacter } from '../../_shared/bake-kit-character.mjs';
import { createHeroTodayRig } from '../../../../client/src/battle3d/characters/hero-today.ts';

const out = new URL('../model/hero-today.glb', import.meta.url);
await bakeKitCharacter({
  id: 'hero-today',
  rootName: 'HeroTodayRoot',
  createRig: (scale) => createHeroTodayRig(scale),
  out,
  label: '今日勇者',
});

import { bakeKitCharacter } from '../../_shared/bake-kit-character.mjs';
import { createHeroTodayRig } from './rig.mjs';

const out = new URL('../model/hero-today.glb', import.meta.url);
await bakeKitCharacter({
  id: 'hero-today',
  rootName: 'HeroTodayRoot',
  createRig: (scale) => createHeroTodayRig(scale),
  out,
  label: '今日勇者 · 骰运游侠重制',
  hairStyle: false,
});

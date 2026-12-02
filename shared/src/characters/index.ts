/** 角色定义按文件维护。注册顺序用于目录展示和随机选角。 */

import type { CharDef } from '../chardef.js';
import { slotHeroChar } from './slot-hero.js';
import { defaultChar } from './default.js';
import { bagun } from './bagun.js';
import { chuixiao } from './chuixiao.js';
import { gojo } from './gojo.js';
import { laodaye } from './laodaye.js';
import { mabaoguo } from './mabaoguo.js';
import { wuliuqi } from './wuliuqi.js';
import { xiaonuhai } from './ivan-girl.js';
import { jinriyongzhe } from './hero-today.js';
import { dajianke } from './dajianke.js';
import { dapihuai } from './dapihuai.js';
import { hunchbackArcher } from './hunchback-archer.js';
import { ghost } from './ghost.js';
import { wildHunt } from './wild-hunt.js';
import { waterSnake } from './water-snake.js';
import { beeHero } from './bee-hero.js';
import { mcree } from './mcree.js';
import { lugeChar } from './luge.js';

export const CHARACTERS: Record<string, CharDef> = {
  default: defaultChar,
  bagun,
  chuixiao,
  gojo,
  laodaye,
  mabaoguo,
  wuliuqi,
  'ivan-girl': xiaonuhai,
  'hero-today': jinriyongzhe,
  dajianke,
  dapihuai,
  'hunchback-archer': hunchbackArcher,
  ghost,
  'wild-hunt': wildHunt,
  'water-snake': waterSnake,
  'bee-hero': beeHero,
  mcree,
  [slotHeroChar.id]: slotHeroChar,
  [lugeChar.id]: lugeChar,
};

export const CHARACTER_LIST: CharDef[] = Object.values(CHARACTERS);

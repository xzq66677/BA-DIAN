import { characterAi } from './ai-strategies.js';
import type { CharDef } from '../chardef.js';

/** 2. 吹箫哥：仅能远程攻击，默认免瞄准，无法近战 */
export const chuixiao: CharDef = {
  id: 'chuixiao',
  aiStrategy: characterAi.chuixiao,
  name: '吹箫哥',
  desc: '血量3攻击1。仅能远程攻击（异房间），可直接选择目标远程攻击，无需瞄准；无法近战。',
  attackDesc: '仅能远程攻击异房间目标（伤害1），无需瞄准；无法近战',
  hp: 3,
  attack: 1,
  attackType: 'ranged',
  rangedCapable: true,
};

import { characterAi } from './ai-strategies.js';
import type { CharDef } from '../chardef.js';

/** 3. 五条悟：近战1伤；远程需瞄准2伤；领域展开后远程免瞄准、平局回合获得行动资格（平局仍是平局）；领域全场唯一，后展开覆盖 */
export const gojo: CharDef = {
  id: 'gojo',
  aiStrategy: characterAi.gojo,
  name: '五条悟',
  desc: '血量3、2条命（首次致死消耗一条命满血复活）。近战1伤；远程2伤需瞄准。领域展开（无量空处）后：远程免瞄准；判定平局（同拳或三拳循环）时五条悟可在平局回合行动（平局结果不变）。领域全场唯一，后展开覆盖先展开，被覆盖后可再次展开。',
  hp: 3,
  lives: 2,
  attack: 1,
  meleeDamage: 1,
  rangedDamage: 2,
  attackType: 'both',
  rangedCapable: true,
  rangedNeedsAim: true,
  aimExemptWhenDomain: true,
  domainActsOnTie: true,
  init: () => ({ domain: false }),
  actions: [
    {
      name: 'domain',
      label: '领域展开',
      desc: '展开领域·无量空处（持续生效，全场唯一）：远程攻击免瞄准；判定平局（含三种不同出拳的三拳循环）时五条悟获得该平局回合的行动资格，但平局仍然是平局（不改变胜负）。他人的领域会覆盖本领域；被覆盖后可再次展开夺回（后展开者生效）。',
      targetHint: 'none',
      validate: (ctx) => ctx.game.charState(ctx.actor).domain ? '领域已展开' : null,
      revealOnUse: '领域展开',
      execute: (ctx) => {
        ctx.game.openDomain(ctx.actor);
        ctx.game.log('trigger', `✨ ${ctx.game.getPlayer(ctx.actor).name} 展开领域！远程免瞄准，平局回合可行动（领域持续保留，直至被覆盖）`, { pid: ctx.actor, domain: true }, true);
      },
    },
  ],
};

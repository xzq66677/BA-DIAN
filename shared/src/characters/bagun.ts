import { characterAi } from './ai-strategies.js';
import type { CharDef } from '../chardef.js';

/** 1. 拔棍：需先拔棍才能造成伤害；无视躲避（含隐身、躲藏）直伤 */
export const bagun: CharDef = {
  id: 'bagun',
  aiStrategy: characterAi.firstInRoom,
  aiPriorityAction: characterAi.drawStick,
  name: '拔棍',
  desc: '血量3攻击1。需先「拔棍」才能造成伤害；拔棍状态下攻击无视躲避（含隐身、躲藏）。',
  hp: 3,
  attack: 1,
  attackType: 'melee',
  ignoreHide: true,
  init: () => ({ stickDrawn: false }),
  attackUnavailableReason: (ctx) => {
    if (!ctx.game.charState(ctx.actor).stickDrawn) return '未拔棍，无法造成伤害（先使用「拔棍」行动）';
    return null;
  },
  actions: [
    {
      name: 'toggleStick',
      label: '拔棍/收棍',
      desc: '切换拔棍状态。未拔棍时攻击无法造成伤害。',
      targetHint: 'none',
      execute: (ctx) => {
        const st = ctx.game.charState(ctx.actor);
        st.stickDrawn = !st.stickDrawn;
        ctx.game.log('state', `${ctx.game.getPlayer(ctx.actor).name} ${st.stickDrawn ? '拔出了棍子' : '收回了棍子'}`);
      },
    },
  ],
};

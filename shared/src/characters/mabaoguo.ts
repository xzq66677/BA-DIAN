import { characterAi } from './ai-strategies.js';
import type { CharDef } from '../chardef.js';
import { mentalKill } from '../mental.js';
import { fmtNum } from '../types.js';

/** 4. 马保国：混元形意太极（受伤判定反弹）、闪电五连鞭、不讲武德 */
export const mabaoguo: CharDef = {
  id: 'mabaoguo',
  aiStrategy: characterAi.mabaoguo,
  name: '马保国',
  desc: '血量4攻击1。混元形意太极：除大伊万爆、肉山坐外，受到伤害时与来源各出一拳判定，赢则原伤反弹（可选）。闪电五连鞭：对同房间敌人累计进行5局有效判定（平局不计局数并重判），按胜次造成其**当前血量** 20/40/60/80/100% 的伤害（单次总量）。不讲武德：被击杀后与击杀者进行5局判定，赢3局则以精神攻击带走对面（同时死亡）。',
  hp: 4,
  attack: 1,
  attackType: 'melee',
  init: () => ({ taijiAuto: true }),
  damageHookStage: 'defense',
  onBeforeDamage: (ctx) => {
    const { game, req, owner } = ctx;
    const self = owner;
    if (req.target !== self) return; // 仅对指向自己的伤害进行太极判定
    const st = game.charState(self);
    if (st.taijiAuto === false) return; // 可选：选择不触发
    if (req.noReflect || req.reflected || req.judgeResolved) return; // 大伊万爆/肉山坐/已反弹/已判定过的伤害不再判定
    if (!req.source || req.source === self) return;
    if (!game.players[req.source] || !game.players[req.source].alive) return;

    const source = req.source;
    // 精神攻击（秒杀）反弹 = 反杀：来源改为马保国、保留秒杀/无视命数语义，
    // 结算时按对方当前血量计伤害（不能用马保国的血量当伤害值）。
    const mental = req.dtype === 'mental' || req.instakill === true;
    const reflect = () => {
      req.target = source;
      req.reflected = true;
      req.transferred = false;
      if (mental) {
        req.source = self;
        req.instakill = true;
        req.ignoreLives = true;
        game.log('trigger', `⚡ 太极判定成功！精神攻击被反弹 → 反杀 ${game.players[source].name}（无视命数）`, undefined, true);
      } else {
        game.log('trigger', `⚡ 太极判定成功！原伤 ${fmtNum(req.amount)} 反弹给 ${game.players[source].name}`, undefined, true);
      }
    };
    const settle = (wins: number) => {
      if (wins > 0) {
        reflect();
      } else {
        game.log('trigger', `⚡ 太极判定未成功，${game.players[self].name} 正常承受${req.instakill ? '（秒杀）' : ` ${fmtNum(req.amount)}`} 伤害`, undefined, true);
      }
      game.applyDamage(req);
    };

    if (game.rules.skillJudgeMode === 'serverRoll') {
      game.log('trigger', `⚡ 马保国混元形意太极：${game.players[source].name} 的伤害需进行判定`, undefined, true);
      if (game.rollJudge(self, source, '太极判定') === 'win') reflect();
      return;
    }

    // player 模式：挂起伤害，等双方各出一拳后结算（补结算时不再进入本钩子）
    req.judgeResolved = true;
    game.log('trigger', `⚡ 马保国混元形意太极：${game.players[source].name} 的伤害进入判定（双方出拳）`, undefined, true);
    return { deferTo: {
      kind: 'taiji', owner: self, opponent: source, rounds: 1, label: '太极判定',
      resolve: settle,
    } };
  },
  onDeath: (ctx) => {
    const { game, player, killer, cause } = ctx;
    if (!killer || !game.players[killer] || !game.players[killer].alive) return;
    if (cause === 'bujiangwude') return; // 不讲武德造成的死亡不再触发
    const victim = player;
    const settle = (wins: number) => {
      if (wins >= 3) {
        const kp = game.players[killer];
        if (!kp || !kp.alive) return;
        // 精神攻击（独立词条）：无视躲藏/命数；noReflect —— 不可被太极反弹
        mentalKill(game, {
          target: killer, source: victim, tag: 'bujiangwude', noReflect: true,
          note: `⚡ 不讲武德成功（${wins}/5局）！精神攻击带走 ${kp.name}（无视躲藏/命数，不可反弹）`,
        });
      } else {
        game.log('trigger', `⚡ 不讲武德失败（${wins}/5局），${game.players[killer].name} 存活`, undefined, true);
      }
    };
    game.log('trigger', `⚡ 不讲武德！${game.players[victim].name} 被击杀，与 ${game.players[killer].name} 进行 5 局判定`, undefined, true);

    if (game.rules.skillJudgeMode === 'serverRoll') {
      let wins = 0;
      for (let i = 1; i <= 5; i++) {
        const r = game.rollJudge(victim, killer, `不讲武德第${i}局`);
        if (r === 'win') wins++;
      }
      settle(wins);
      return;
    }
    game.requestJudge({
      kind: 'bujiangwude', owner: victim, opponent: killer, rounds: 5, label: '不讲武德',
      // 可能带走最后一名幸存者：终局判定须等本判定结算完（引擎按此元数据让路）
      lethalToOpponent: true,
      resolve: (wins) => settle(wins),
    });
  },
  actions: [
    {
      name: 'whip5',
      label: '闪电五连鞭',
      desc: '对同房间一名敌人累计进行5局有效判定（平局不计局数并重判），按胜次造成其「当前血量」20/40/60/80/100% 的伤害（单次总量）。',
      targetHint: 'sameRoomPlayer',
      validate: (ctx) => {
        const t = ctx.params.targetId;
        if (!t || !ctx.game.players[t]) return '目标不存在';
        if (!ctx.game.players[t].alive) return '目标已淘汰';
        if (!ctx.game.isSameRoom(ctx.actor, t)) return '闪电五连鞭需与目标同房间';
        if (t === ctx.actor) return '不能对自己使用';
        return null;
      },
      revealOnUse: '闪电五连鞭',
      execute: (ctx) => {
        const game = ctx.game;
        const actor = ctx.actor;
        const t = ctx.params.targetId!;
        const tp = game.players[t];
        game.log('trigger', `⚡ ${game.players[actor].name} 对 ${tp.name} 发动闪电五连鞭！`, undefined, true);

        const settle = (wins: number) => {
          // 伤害 = 胜次 × 20% × 目标**当前血量**（结算时取当前值），保持单次总量
          const target = game.players[t];
          const dmg = target ? Math.round(wins * 0.2 * target.hp * 10000) / 10000 : 0;
          if (dmg > 0 && target) {
            game.log('damage', `⚡ 五连鞭命中 ${wins}/5，造成 ${fmtNum(dmg)} 伤害（${wins * 20}% 当前血量）`, undefined, true);
            game.applyDamage({ target: t, amount: dmg, source: actor, dtype: 'physical', tag: 'whip' });
          } else {
            game.log('damage', `五连鞭 0/5 命中，未造成伤害`);
          }
        };

        if (game.rules.skillJudgeMode === 'serverRoll') {
          let wins = 0;
          let judged = 0;
          for (let i = 1; judged < 5; i++) {
            const result = game.rollJudge(actor, t, `五连鞭第${i}鞭`);
            if (result === 'tie') {
              game.log('info', '⚡ 五连鞭平局，不计局数，本局重判');
              continue;
            }
            judged++;
            if (result === 'win') wins++;
          }
          settle(wins);
          return;
        }
        game.requestJudge({
          kind: 'whip5', owner: actor, opponent: t, rounds: 5, label: '闪电五连鞭',
          rerollTie: true, // 平局不计局数并重判
          resolve: (wins) => settle(wins),
        });
      },
    },
  ],
};

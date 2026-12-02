import { registerActionPresentation } from './action-presentation.js';

export const characterActionPresentations = [
  { action: 'possess', fx: 'ghostAttach', clip: 'attach', durationMs: 750 },
  { action: 'possessStrike', fx: 'ghostDrain', clip: 'drain', durationMs: 1350 },
  { action: 'possessControl', fx: 'ghostControl', clip: 'drain', durationMs: 1150 },
  { action: 'ghostSiphon', fx: 'ghostSiphon', clip: 'drain', durationMs: 1050 },
  { action: 'mount', fx: 'wildMount', clip: 'mount', durationMs: 1200 },
  { action: 'buildTower', fx: 'waterTower', clip: 'cast', durationMs: 1250 },
  { action: 'inhale', fx: 'waterInhale', clip: 'inhale', durationMs: 1400 },
  { action: 'blow', fx: 'waterExhale', clip: 'exhale', durationMs: 1280 },
  // 麦克雷：弹巢/翻滚/治疗弹/午时已到
  { action: 'reload', fx: 'mcreeReload', clip: 'reload', durationMs: 900 },
  { action: 'roll', fx: 'mcreeRoll', clip: 'roll', durationMs: 900 },
  { action: 'healBullet', fx: 'mcreeHeal', clip: 'heal', durationMs: 900 },
  { action: 'highNoon', fx: 'mcreeHighNoon', clip: 'highNoon', durationMs: 1500 },
  // 小撸哥：主动分裂 / 分身集火
  { action: 'splitBody', fx: 'lugeSplit', clip: 'split', durationMs: 900 },
  { action: 'swarmStrike', fx: 'lugeSwarm', clip: 'attack', durationMs: 1000 },
] as const;

for (const { action, fx, durationMs } of characterActionPresentations) {
  registerActionPresentation(action, { fx, mode: 'automatic', durationMs, major: false });
}

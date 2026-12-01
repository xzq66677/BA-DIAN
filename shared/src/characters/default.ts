import type { CharDef } from '../chardef.js';

/** 默认角色：无业游民（无被动，未选上角色者默认此角色）。血量2——速查表原稿+用户卡面确认 */
export const defaultChar: CharDef = {
  id: 'default',
  name: '无业游民',
  desc: '无被动（原稿：未选上角色者默认此角色）。血量2，攻击1（原稿攻击栏「-」，按默认1处理）。',
  hp: 2,
};

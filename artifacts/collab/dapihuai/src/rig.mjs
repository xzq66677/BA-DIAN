import * as THREE from 'three';
import { buildFrame, makePoses, solidMaterial, clamp, ease } from '../../../../client/src/battle3d/characters/kit.ts';
import { Part, makeShape, makeCurveShape, fingers, shoe } from '../../_shared/forge.mjs';

/** 大屁孩 · 爆裂幼崽（GLB 重制版）
 *  超大脑袋 + 红卫衣 + 牛仔背带裤 + 厚底球鞋 + 小火箭背包。
 *  重新塑形幼儿比例、衣服层次、五官和背包；不复用 dapihuai.ts 的截面拼块。
 */
const C = {
  hoodie: 0xc0443b, hoodieDark: 0x96332c, hoodieLight: 0xd35a4d,
  denim: 0x405a75, denimDark: 0x2c4055, denimLight: 0x567492,
  cream: 0xe9ddc4, skin: 0xf1c4a4, skinShade: 0xd79b7d, blush: 0xe89a80,
  hair: 0x241f1c, hairLight: 0x3a3029, hairShade: 0x140f0c, ink: 0x2a211c, band: 0xd8b89b,
  shoe: 0xe3ddd1, shoeAccent: 0xc0443b, sole: 0x6b6259, metal: 0xc6a15f,
};

export function createDapihuaiRig(scale) {
  const root = new THREE.Group(); root.name = 'dapihuai';
  const solid = solidMaterial(); const mats = [solid];
  const frame = buildFrame(root, { hipY: .42, thighLen: .22, shinLen: .20, shoulderX: .18, shoulderY: .30, upperLen: .16, headY: .40 });

  // ── 身体：大廓形卫衣 + 牛仔背带裤胸兜 ───────────────────
  const body = new Part();
  body.lathe(C.hoodieDark, [[.10, -.17], [.18, -.15], [.195, -.04], [.19, .09], [.184, .16], [.175, .22], [.158, .275], [.145, .31], [.108, .330], [.075, .34]], { scale: [1, 1, .78], seg: 28 });
  body.lathe(C.hoodie, [[.105, -.15], [.185, -.13], [.20, -.02], [.195, .10], [.188, .17], [.18, .23], [.161, .275], [.145, .31], [.108, .333], [.075, .35]], { scale: [1, 1, .80], seg: 28 });
  // 袋鼠兜
  body.cloth(C.hoodieDark, makeCurveShape(
    [[-.105, .06], [.105, .06], [.12, -.07], [.04, -.11], [-.04, -.11], [-.12, -.07]],
    [[-.095, .05], [.095, .05], [.105, -.065], [0.03, -.095], [-.03, -.095], [-.105, -.065]],
  ), .018, { pos: [0, 0, .145], center: false, bevel: .004 });
  body.tube(C.hoodieLight, [[-.115, .06, .155], [.115, .06, .155]], .006, { radialSegments: 5 });
  // 帽子堆在颈后：两团布褶 + 后颈软垫，不再绕成一整圈
  body.ellipsoid(C.hoodieDark, .135, .052, .075, { pos: [0, .275, -.115], seg: 22, rings: 12 });
  // 抽绳 + 绳头
  for (const s of [-1, 1]) {
    body.cylinder(C.cream, .014, .014, .026, { pos: [s * .105, .06, .155], seg: 8 });
  }
  // 背带裤胸兜 / 两条肩带
  body.cloth(C.denim, makeShape([[-.12, .10], [.12, .10], [.115, -.11], [0, -.15], [-.115, -.11]]), .018, { pos: [0, 0, .13], center: false, bevel: .004 });
  body.tube(C.denim, [[-.140, .060, .140], [-.176, .160, .062], [-.186, .245, -.020]], .021, { radialSegments: 6 });
  body.tube(C.denim, [[.140, .060, .140], [.176, .160, .062], [.186, .245, -.020]], .021, { radialSegments: 6 });
  for (const s of [-1, 1]) {
    body.box(C.metal, .04, .035, .025, { pos: [s * .105, .215, .145], rot: [0, 0, 0], round: .008, roundSeg: 2 });
    body.box(C.ink, .018, .014, .01, { pos: [s * .105, .215, .16], round: .003, roundSeg: 1 });
  }
  body.sphere(C.metal, { r: .018, pos: [0, .06, .16], seg: 12, rings: 8 });
  // 肩窝：躯干留出袖口，手臂旋转时不露缝
    // 膝盖补丁在腿上做，背后小火箭背包
  const pack = new Part();
  pack.box(C.denimDark, .23, .27, .13, { pos: [0, .10, -.22], round: .045, roundSeg: 4 });
  pack.box(C.denim, .20, .20, .02, { pos: [0, .15, -.29], round: .025, roundSeg: 3 });
  pack.box(C.cream, .07, .025, .012, { pos: [0, .23, -.30], round: .008, roundSeg: 1 });
  pack.torus(C.denimLight, .075, .012, { pos: [0, .04, -.30], rot: [Math.PI / 2, 0, 0], seg: 20 });
  pack.cylinder(C.shoeAccent, .045, .045, .015, { pos: [0, .04, -.305], rot: [Math.PI / 2, 0, 0], seg: 16 });
  pack.cone(C.metal, .018, .04, { pos: [0, .04, -.315], rot: [Math.PI / 2, 0, 0], seg: 10 });
  // 小火箭挂件
  pack.cylinder(C.cream, .026, .032, .11, { pos: [.15, -.01, -.28], rot: [0, 0, .25], seg: 12 });
  pack.cone(C.shoeAccent, .026, .06, { pos: [.165, .055, -.28], rot: [0, 0, .25], seg: 12 });
  for (const s of [-1, 1]) pack.box(C.shoeAccent, .018, .06, .012, { pos: [.15 + s * .025, -.06, -.28], rot: [0, 0, .25], round: .003, roundSeg: 1 });
  // 背包肩带 + 顶部提手 + 拉链，避免从侧面看像一块悬空的蓝盒子
  for (const s of [-1, 1]) {
    pack.tube(C.denimDark, [[s * .095, .225, -.225], [s * .150, .300, -.090], [s * .145, .350, .055]], .014, { radialSegments: 6 });
    pack.box(C.denimLight, .018, .014, .008, { pos: [s * .148, .330, .070], round: .004, roundSeg: 1 });
  }
  pack.tube(C.denimDark, [[-.055, .245, -.225], [0, .275, -.235], [.055, .245, -.225]], .018, { radialSegments: 6 });
  pack.tube(C.denimLight, [[-.09, .10, -.290], [-.09, -.02, -.292]], .005, { radialSegments: 4 });
  pack.box(C.metal, .014, .022, .010, { pos: [-.09, .035, -.298], round: .004, roundSeg: 1 });
  pack.mesh(frame.body, solid, 'DapihuaiBackpack');

  body.mesh(frame.body, solid, 'DapihuaiBody');

  // ── 双腿：短牛仔腿 + 大球鞋 ──────────────────────────────
  for (const side of [-1, 1]) {
    const leg = side < 0 ? frame.legL : frame.legR;
    const thigh = new Part();
    thigh.limb(C.denim, { length: frame.thighLen + .018, rTop: .083, rMid: .080, rBottom: .069, seg: 24 });
    thigh.box(C.denimDark, .098, .040, .072, { pos: [0, -.185, .032], rot: [.06, 0, 0], round: .014, roundSeg: 3 });
    if (side > 0) {
      thigh.box(C.band, .068, .050, .016, { pos: [.022, -.118, .078], rot: [0, 0, .26], round: .007, roundSeg: 2 });
      thigh.box(C.cream, .072, .008, .010, { pos: [.022, -.092, .082], rot: [0, 0, .26], round: .003, roundSeg: 1 });
    }
    thigh.mesh(leg.thigh, solid, `DapihuaiThigh${side}`);
    const shin = new Part();
    shin.limb(C.denimDark, { length: frame.shinLen - .004, rTop: .060, rMid: .056, rBottom: .047, seg: 22 });
    const sole = frame.hipY - frame.thighLen;
    shoe(shin, C.shoe, C.sole, { pos: [0, -sole + .055, .035], w: .142, h: .095, d: .250, style: 'sneaker' });
    // 鞋面红色装饰 + 魔术贴 + 鞋头防撞
    shin.box(C.shoeAccent, .122, .022, .075, { pos: [0, -sole + .107, .085], rot: [.06, 0, 0], round: .008, roundSeg: 2 });
    shin.box(C.ink, .072, .016, .030, { pos: [0, -sole + .087, .150], round: .005, roundSeg: 1 });
    shin.box(C.shoeAccent, .105, .018, .024, { pos: [0, -sole + .145, .075], rot: [.18, 0, 0], round: .006, roundSeg: 1 });
    shin.mesh(leg.knee, solid, `DapihuaiShin${side}`);
  }

  // ── 双臂：宽松卫衣袖 + 小拳头 ────────────────────────────
  for (const side of [-1, 1]) {
    const arm = side < 0 ? frame.armL : frame.armR;
    const upper = new Part();
    upper.limb(C.hoodie, { length: frame.upperLen + .016, rTop: .067, rMid: .074, rBottom: .064, seg: 24 });
    upper.mesh(arm.upper, solid, `DapihuaiUpper${side}`);
    const fore = new Part();
    fore.limb(C.hoodieLight, { length: .112, rTop: .062, rMid: .058, rBottom: .053, pos: [0, 0, .006], seg: 22 });
    fore.torus(C.hoodie, .060, .007, { pos: [0, .003, .005], rot: [Math.PI / 2, 0, 0], seg: 20 });
    fore.lathe(C.hoodieDark, [[.049, -.126], [.057, -.120], [.057, -.111], [.050, -.105]], { pos: [0, 0, .006], seg: 22 });
    fingers(fore, C.skin, [0, -.148, .016], side, .90, { fist: false });
    fore.mesh(arm.elbow, solid, `DapihuaiFore${side}`);
  }

  // 短脖子：被卫衣领口围着，避免头直接压在身体上
  const neck = new Part();
  neck.cylinder(C.skinShade, .078, .088, .105, { pos: [0, .365, -.004], seg: 20 });
  neck.ellipsoid(C.skin, .090, .048, .082, { pos: [0, .412, .002], seg: 20, rings: 12 });
  neck.mesh(frame.body, solid, 'DapihuaiNeck');

  // ── 头：胖小孩 —— 宽腮、小鼻、短黑发，去掉碗盖头和凸口鼻
  const head = new Part();
  head.loft(C.skin, [
    [0, -.185, .030, .080, .066],
    [0, -.160, .022, .116, .098],
    [0, -.125, .015, .154, .132],
    [0, -.075, .009, .176, .150],
    [0, -.018, .004, .185, .158],
    [0, .048, .000, .188, .160],
    [0, .112, -.004, .176, .150],
    [0, .160, -.010, .140, .118],
  ], { sides: 22 });
  for (const s of [-1, 1]) {
    // 耳朵小而贴颅
    head.ellipsoid(C.skin, .016, .028, .014, { pos: [s * .186, .002, -.002], seg: 14, rings: 9 });
    head.ellipsoid(C.skinShade, .007, .013, .006, { pos: [s * .189, .000, .009], seg: 10, rings: 8 });
    // 大眼：白眼球只露一圈，深色虹膜做主体
    head.ellipsoid(C.ivory, .039, .030, .006, { pos: [s * .072, .018, .158], seg: 18, rings: 11 });
    head.ellipsoid(C.ink, .027, .026, .005, { pos: [s * .071, .017, .163], seg: 16, rings: 10 });
    head.sphere(0xffffff, { r: .0064, pos: [s * .060, .028, .166], seg: 10, rings: 8 });
    head.sphere(0xffffff, { r: .0028, pos: [s * .081, .012, .166], seg: 8, rings: 6 });
    head.ellipsoid(C.skin, .037, .008, .008, { pos: [s * .072, .035, .157], seg: 16, rings: 8 });
    // 短眉，眉尾上扬，不压眼
    head.tube(C.hair, [[s * .042, .060, .154], [s * .074, .071, .158], [s * .102, .067, .145]], .0068, { radialSegments: 5 });
    head.ellipsoid(C.blush, .022, .012, .004, { pos: [s * .136, -.040, .130], seg: 14, rings: 8 });
  }
  // 玩具脸：鼻子只留一小块浅色鼻影，不向前凸
  head.ellipsoid(C.skinShade, .011, .007, .0028, { pos: [0, -.026, .160], seg: 10, rings: 6 });
  // 小而弯的笑嘴，不再咧到腮帮
  head.tube(0x8a5a4a, [[-.034, -.060, .156], [-.016, -.069, .164], [0, -.072, .166], [.016, -.069, .164], [.034, -.060, .156]], .0042, { radialSegments: 6 });
  head.tube(0xc98a78, [[-.020, -.077, .158], [0, -.079, .161], [.020, -.077, .158]], .0024, { radialSegments: 4 });
  // 反戴棒球帽：帽檐朝后，前额露出几撮黑发；比齐刘海更符合这个穿卫衣的小孩
  head.ellipsoid(C.hair, .156, .092, .082, { pos: [0, .096, -.104], seg: 24, rings: 16 });
  head.loft(C.denim, [
    [0, .112, -.004, .196, .174],
    [0, .152, -.004, .196, .174],
    [0, .195, -.010, .176, .158],
    [0, .228, -.020, .132, .120],
    [0, .246, -.030, .070, .062],
  ], { sides: 24 });
  head.box(C.denim, .320, .026, .165, { pos: [0, .176, -.205], rot: [.24, 0, 0], round: .012, roundSeg: 2 });
  head.box(C.denimDark, .318, .010, .160, { pos: [0, .160, -.205], rot: [.24, 0, 0], round: .006, roundSeg: 1 });
  // 帽顶接缝 + 帽扣
  for (const a of [-.72, 0, .72]) {
    head.tube(C.denimDark, [[0, .258, -.004], [Math.sin(a) * .105, .232, .078], [Math.sin(a) * .178, .152, .090]], .0045, { radialSegments: 4 });
  }
  head.sphere(C.shoeAccent, { r: .018, pos: [0, .259, -.004], seg: 12, rings: 8 });
  // 帽檐下的黑发：三撮碎发错落露出
  head.tube(C.hair, [[-.080, .126, .160], [-.055, .112, .174], [-.030, .106, .178]], .014, { radialSegments: 5 });
  head.tube(C.hairLight, [[-.010, .130, .166], [.012, .114, .176], [.034, .108, .178]], .013, { radialSegments: 5 });
  head.tube(C.hair, [[.055, .128, .158], [.075, .114, .170], [.095, .106, .170]], .012, { radialSegments: 5 });
  for (const s of [-1, 1]) {
    head.tube(C.hair, [[s * .172, .112, .062], [s * .184, .075, .040], [s * .176, .040, .020]], .012, { radialSegments: 5 });
  }
  // 呆毛从帽扣后侧翘出
  head.tube(C.hair, [[0, .245, -.060], [.020, .285, -.086], [.042, .305, -.124]], .013, { radialSegments: 6 });
  head.mesh(frame.head, solid, 'DapihuaiHead');  head.mesh(frame.head, solid, 'DapihuaiHead');

  function rest() {
    frame.pelvis.position.set(0, frame.hipY, .004); frame.pelvis.rotation.set(0, 0, 0);
    frame.body.rotation.set(.006, .035, -.008);
    frame.head.rotation.set(.025, .07, .018);
    // 短手臂自然垂在身侧，肘部只轻轻弯；不再端成僵尸手
    frame.armL.upper.rotation.set(.12, .08, -.235); frame.armL.elbow.rotation.set(-.52, 0, -.08);
    frame.armR.upper.rotation.set(.10, -.07, .225); frame.armR.elbow.rotation.set(-.55, 0, .07);
    frame.legL.thigh.rotation.set(-.015, .040, -.030); frame.legL.knee.rotation.set(.060, 0, 0);
    frame.legR.thigh.rotation.set(-.020, -.035, .042); frame.legR.knee.rotation.set(.075, 0, 0);
  }
  rest();
  const standingHeight = new THREE.Box3().setFromObject(root, true).max.y;
  root.scale.setScalar(scale);
  const poses = makePoses(frame, rest);

  // 暴走：先缩头蓄力，再整个人扑出去乱抓
  function attackSwing(t) {
    rest();
    t = clamp(t);
    const wind = ease(t / .3) * (1 - ease((t - .3) / .14));
    const lunge = ease((t - .27) / .16) * (1 - ease((t - .6) / .4));
    frame.body.rotation.x += -.22 * wind + .46 * lunge;
    frame.armL.upper.rotation.x += -.32 * wind - 1.28 * lunge;
    frame.armR.upper.rotation.x += -.40 * wind - 1.40 * lunge;
    frame.armL.upper.rotation.z += .10 * lunge;
    frame.armR.upper.rotation.z += -.10 * lunge;
    frame.armL.elbow.rotation.x += -.22 * wind + .78 * lunge;
    frame.armR.elbow.rotation.x += -.24 * wind + .84 * lunge;
    frame.head.rotation.x -= .25 * wind + .1 * lunge;
    frame.pelvis.position.y -= .02 * wind;
    frame.pelvis.position.z += .10 * lunge;
    frame.legR.thigh.rotation.x += .3 * lunge;
    frame.legL.thigh.rotation.x -= .2 * lunge;
  }
  function cheer(t) {
    rest();
    const hop = Math.abs(Math.sin(t * 5));
    frame.pelvis.position.y += hop * .075;
    frame.armL.upper.rotation.set(-2.1 + Math.sin(t * 5) * .2, 0, -.45);
    frame.armR.upper.rotation.set(-2.1 - Math.sin(t * 5) * .2, 0, .45);
    frame.armL.elbow.rotation.x = -.35;
    frame.armR.elbow.rotation.x = -.35;
    frame.head.rotation.x -= .12;
    frame.legL.knee.rotation.x += .45 * hop;
    frame.legR.knee.rotation.x += .45 * (1 - hop);
  }
  function idle(t, phase = 0) {
    poses.idle(t, phase);
    frame.pelvis.position.y += Math.sin(t * 2.1 + phase) * .005;
  }
  return {
    root, materials: () => mats, headHeight: () => standingHeight * root.scale.y,
    setOpacity(o) { for (const m of mats) { m.transparent = o < 1; m.opacity = o; } },
    ...poses, attackSwing, cheer, idle,
  };
}

import * as THREE from 'three';
import {
  Surface, buildFrame, solidMaterial, makePoses,
  standardPieces, bakeLegs, bakeArms, bakeTorso, bakeHead,
} from './kit.js';

/**
 * 小撸哥 · luge-v1（Issue #2）
 * 剪影信号：矮壮、卷起袖子的短打、手里一根包铁木棒——「一窝人拎着棒子围上来」。
 * 分身数量不改变模型（场景只有一具身体），由状态读取器展示「n 个分身」与各自血量。
 */

const shirt = 0xb0662f, shirtDark = 0x8c4a1f;
const pants = 0x4a3524, shoe = 0x2a2018, skin = 0xe6bd9a, hair = 0x241d18;
const wood = 0x8a6238, iron = 0x6c7078;
const leather = 0x3b2618, leatherDark = 0x24170f, cloth = 0xd8c7a3, red = 0x9e2f27, gold = 0xd5a83e;

export function createLugeRig(scale: number) {
  const root = new THREE.Group(); root.name = 'luge';
  const solid = solidMaterial();
  const mats = [solid];

  // 矮壮：髋高 0.5，肩更宽
  const frame = buildFrame(root, { hipY: 0.50, thighLen: 0.25, shinLen: 0.23, shoulderX: 0.245, shoulderY: 0.36, upperLen: 0.19, headY: 0.49 });

  // 卷袖短衫：矮壮梨形身材，肚子比肩宽，剪影一眼区别于普通瘦人形。
  bakeTorso(frame, solid, [
    [0, -.16, .004, .195, .145], [0, -.05, .002, .225, .166], [0, .12, 0, .215, .155],
    [0, .28, 0, .192, .135], [0, .38, 0, .158, .112],
  ], shirt, 14);
  {
    const g = new Surface();
    // 宽腰封 + 三道布带 + 铜扣，给矮壮体型一个明确的腰线。
    g.loft([[0, -.055, .004, .218, .154], [0, .035, .004, .214, .151]], 14, leather);
    g.loft([[0, .045, .004, .213, .150], [0, .06, .004, .208, .146]], 14, leatherDark);
    for (const y of [-.025, .005]) g.stroke([-.19, y, .145], [.19, y, .145], .008, .008, gold, 5);
    // 三个铜钱/分身牌，对应“一窝三连”。
    for (const [x, y] of [[-.105, .005], [0, .012], [.105, .005]]) {
      g.loft([[x, y - .035, .157, .028, .012], [x, y + .035, .157, .028, .012]], 8, gold);
      g.loft([[x, y - .014, .166, .012, .006], [x, y + .014, .166, .012, .006]], 6, leatherDark);
    }
    // 斜襟与衣摆破口
    g.stroke([-.07, .31, .137], [.06, .03, .153], .012, .009, shirtDark, 6);
    g.stroke([-.16, -.13, .11], [-.08, -.19, .12], .018, .003, shirtDark, 5);
    g.stroke([.08, -.14, .12], [.16, -.20, .105], .016, .003, shirtDark, 5);
    g.mesh(frame.body, solid);
  }

  // ── 皮马甲：两条前襟 + 毛领 + 金铆钉，视觉上从短衫里“长”出来 ──
  {
    const g = new Surface();
    for (const s of [-1, 1]) {
      g.stroke([s * .16, .34, .108], [s * .105, .02, .155], .036, .028, leather, 6);
      for (let i = 0; i < 3; i++) g.stroke([s * .153, .27 - i * .075, .14], [s * .153, .27 - i * .075, .148], .012, .012, gold, 5);
    }
    // 毛领：沿肩颈一圈短锥，边缘不规则但整体收在肩线内。
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI * 2 / 12;
      const x = Math.sin(a) * .185, z = Math.cos(a) * .135;
      g.stroke([x, .33, z], [x * 1.18, .40 + (i % 2) * .025, z * 1.18], .035, .008, i % 3 ? leatherDark : 0x6b4a2c, 5);
    }
    g.mesh(frame.body, solid);
  }

  // ── 左肩旧皮护肩：不对称剪影 + 三颗铜钉 ──
  {
    const g = new Surface();
    g.loft([[0, -.035, 0, .082, .076], [0, .035, 0, .095, .086], [0, .085, 0, .055, .05]], 8, leather);
    for (const a of [-.045, 0, .045]) g.stroke([a, .03, .085], [a, .03, .095], .011, .011, gold, 5);
    g.mesh(frame.armL.upper, solid);
  }

  // ── 前臂缠布 + 露指手套；右臂更厚，像常年拎棒子的手 ──
  for (const arm of [frame.armL, frame.armR]) {
    const g = new Surface();
    for (const y of [-.025, -.065, -.105, -.145]) {
      g.loft([[0, y, .012, .052, .054], [0, y + .018, .012, .054, .056]], 8, y === -.105 ? red : cloth);
    }
    g.stroke([0, -.155, .02], [0, -.18, .025], .057, .054, leatherDark, 7);
    g.mesh(arm.elbow, solid);
  }

  bakeLegs(frame, solid, { pieces: standardPieces, limbTint: pants, footTint: shoe });
  bakeArms(frame, solid, { pieces: standardPieces, sleeveTint: shirt, handTint: skin, handR: .058 });

  // 头：方脸、寸头、旧疤、金牙、红头巾——从“普通短打”变成有名字的混混头子。
  frame.head.scale.set(1.07, 1.04, 1.07);
  bakeHead(frame, solid, standardPieces.head, skin, 12, (g) => {
    for (const s of [-1, 1]) {
      g.stroke([s * .05, .02, .152], [s * .085, .016, .143], .010, .007, 0x1c1712); // 眼
      g.stroke([s * .045, .075, .148], [s * .10, .068, .138], .012, .008, hair); // 粗眉
      g.stroke([s * .075, -.005, .148], [s * .09, -.02, .145], .005, .004, 0xb87f62); // 眼尾纹
    }
    // 宽鼻 + 嘴 + 金牙
    g.stroke([0, .015, .16], [0, -.018, .178], .020, .012, 0xd3a37e, 6);
    g.stroke([-.032, -.072, .137], [.032, -.072, .137], .007, .007, 0x6f3a2e);
    g.loft([[.018, -.083, .147, .012, .006], [.018, -.062, .147, .012, .006]], 6, gold);
    // 旧疤从眉骨划到颧骨
    g.stroke([.056, .105, .145], [.092, -.012, .142], .006, .004, 0xc08a72);
    // 红头巾：额前一圈 + 后脑结 + 两条飘带
    g.loft([[0, .085, .004, .166, .145], [0, .115, .002, .168, .147]], 12, red);
    g.loft([[0, .105, -.145, .036, .028], [0, .142, -.158, .028, .022]], 8, red);
    g.stroke([-.03, .13, -.16], [-.08, .02, -.15], .018, .008, red, 5);
    g.stroke([.03, .13, -.16], [.07, .04, -.155], .015, .007, red, 5);
    // 左耳铜环
    g.stroke([-.158, -.01, .02], [-.175, -.045, .018], .012, .008, gold, 5);
  });

  // 包铁木棒（右手）
  {
    const g = new Surface();
    // 加长加粗的包铁木棒：三道铁箍 + 铁钉 + 红布条，远看就有武器轮廓。
    g.stroke([0, -.06, .02], [0, .36, .06], .024, .032, wood, 8);
    for (const y of [.10, .20, .30]) {
      g.loft([[0, y, .045 + y * .05, .036, .036], [0, y + .025, .046 + y * .05, .036, .036]], 8, iron);
      for (const a of [-.7, 0, .7]) {
        g.stroke([Math.sin(a) * .034, y + .012, .046 + y * .05 + Math.cos(a) * .034],
          [Math.sin(a) * .042, y + .012, .048 + y * .05 + Math.cos(a) * .042], .007, .004, iron, 5);
      }
    }
    g.loft([[0, .355, .058, .04, .04], [0, .40, .062, .034, .034]], 8, iron);
    g.stroke([0, -.06, .02], [0, -.16, .04], .018, .010, red, 5);
    g.stroke([-.015, -.10, .025], [-.05, -.18, .05], .010, .004, red, 4);
    g.stroke([.015, -.10, .025], [.05, -.18, .05], .010, .004, red, 4);
    g.stroke([0, -.02, .04], [0, .035, .05], .014, .014, 0x3a2f26, 6); // 缠绳
    g.mesh(frame.armR.elbow, solid);
  }

  // ── 绑腿 / 右膝旧皮垫 / 草鞋头，补足下肢剪影 ──
  for (const [leg, side] of [[frame.legL, -1], [frame.legR, 1]] as const) {
    const g = new Surface();
    for (const y of [-.03, -.075, -.12]) g.loft([[0, y, 0, .062, .068], [0, y + .022, 0, .064, .07]], 8, cloth);
    if (side > 0) g.loft([[0, -.055, .035, .075, .05], [0, .02, .03, .085, .06]], 7, leather);
    g.mesh(leg.knee, solid);
  }

  // rest：微蹲、双手握棒垂下
  function rest() {
    frame.pelvis.position.set(0, frame.hipY, 0); frame.pelvis.rotation.set(0, 0, 0);
    frame.body.rotation.set(.07, .03, .005);
    frame.head.rotation.set(.05, .04, -.01);
    frame.armL.upper.rotation.set(.18, 0, .18); frame.armL.elbow.rotation.set(-.72, 0, .06);
    frame.armR.upper.rotation.set(.14, 0, -.16); frame.armR.elbow.rotation.set(-.66, 0, -.06);
    frame.legL.thigh.rotation.set(-.04, .05, -.05); frame.legL.knee.rotation.set(.12, 0, 0);
    frame.legR.thigh.rotation.set(-.04, -.05, .05); frame.legR.knee.rotation.set(.14, 0, 0);
  }
  rest();
  const standingHeight = new THREE.Box3().setFromObject(root, true).max.y;
  root.scale.setScalar(scale);

  const poses = makePoses(frame, rest, { hunch: .06 });

  /** 分裂：微蹲、双臂向两侧撑开，像一窝人从身体里挤出来。 */
  function split(t: number) {
    rest();
    const k = Math.sin(Math.PI * Math.min(1, t));
    frame.pelvis.position.y -= .07 * k;
    frame.body.rotation.x += .22 * k;
    frame.body.rotation.z += Math.sin(t * Math.PI * 2) * .08 * k;
    frame.armL.upper.rotation.z -= .85 * k;
    frame.armR.upper.rotation.z += .85 * k;
    frame.armL.elbow.rotation.x -= .5 * k;
    frame.armR.elbow.rotation.x -= .5 * k;
    frame.head.rotation.x -= .12 * k;
    frame.legL.thigh.rotation.x -= .18 * k;
    frame.legR.thigh.rotation.x -= .22 * k;
    frame.legL.knee.rotation.x += .25 * k;
    frame.legR.knee.rotation.x += .3 * k;
  }

  return {
    root, materials: () => mats, headHeight: () => standingHeight * root.scale.y,
    setOpacity(o: number) { for (const m of mats) { m.transparent = o < 1; m.opacity = o; } },
    ...poses, split,
  };
}

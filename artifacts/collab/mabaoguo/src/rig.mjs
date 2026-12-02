import * as THREE from 'three';
import { buildFrame, makePoses, solidMaterial, clamp, ease } from '../../../../client/src/battle3d/characters/kit.ts';
import { Part, makeShape, makeCurveShape, fingers, shoe } from '../../_shared/forge.mjs';

/** 马保国 · 太极宗师（GLB 重制版）
 *  朱红长衫 + 象牙白滚边 + 鹤发长须 + 细金丝圆镜 + 背后小太极气环。
 *  不再复用 mabaoguo.ts 的截面拼块；服装、头脸、手杖/气环全部重新塑形。
 */
const C = {
  robe: 0x8f2f2a, robeLight: 0xb54a3e, robeDark: 0x5e211f,
  ivory: 0xefe4cf, ivoryDim: 0xc9b99e, ink: 0x272322, gold: 0xc6a15f,
  skin: 0xd8a98e, skinShade: 0xb87f68, hair: 0xe8e1d6, hairShade: 0xbdb3a4,
  trouser: 0x41352d, shoe: 0x2c2621, sole: 0xd8cbb5,
};

export function createMabaoguoRig(scale) {
  const root = new THREE.Group(); root.name = 'mabaoguo';
  const solid = solidMaterial(); const mats = [solid];
  const frame = buildFrame(root, { hipY: .615, thighLen: .30, shinLen: .28, shoulderX: .225, shoulderY: .40, upperLen: .21, headY: .53 });

  // ── 身体：暗色内袍 + 朱红外袍 + 前后开衩 ─────────────────
  const body = new Part();
  body.lathe(C.robeDark, [[.10, -.42], [.18, -.40], [.215, -.26], [.20, -.06], [.18, .1], [.185, .3], [.16, .41], [.085, .45]], { scale: [1, 1, .73], seg: 28 });
  body.lathe(C.robe, [[.105, -.41], [.195, -.39], [.22, -.25], [.20, -.04], [.18, .14], [.185, .31], [.16, .42], [.08, .45]], { scale: [1, 1, .74], seg: 28 });
  // 两片外摆，正面留出走路开衩
  body.lathe(C.robeLight, [[.22, -.42], [.235, -.27], [.215, -.06], [.19, .03]], { phiStart: .24, phiLength: 2.72, scale: [1, 1, .82], seg: 20 });
  body.lathe(C.robeLight, [[.22, -.42], [.235, -.27], [.215, -.06], [.19, .03]], { phiStart: Math.PI + .18, phiLength: 2.78, scale: [1, 1, .82], seg: 20 });
  // 下摆压边：贴着裙摆的窄织带，不再用悬空圆环
  body.lathe(C.ivoryDim, [[.222, -.416], [.229, -.407], [.228, -.395], [.220, -.386]], { scale: [1, 1, .82], seg: 36 });
  // 正面大襟
  const lapel = makeCurveShape(
    [[-.015, .43], [.08, .40], [.12, -.12], [.09, -.24], [.02, -.22]],
    [[-.015, .43], [-.08, .36], [-.10, -.10], [-.055, -.235], [.015, -.22]],
  );
  body.cloth(C.robeLight, lapel, .018, { pos: [0, 0, .125], center: false, bevel: .006 });
  // 大襟滚边
  body.tube(C.ivory, [[.015, .42, .14], [.085, .34, .145], [.105, .08, .145], [.075, -.18, .14]], .011, { radialSegments: 6 });
  body.tube(C.ivory, [[-.015, .42, .14], [-.06, .33, .14], [-.08, .04, .145], [-.055, -.19, .14]], .009, { radialSegments: 6 });
  // 腰带 + 结 + 双飘带
  body.cylinder(C.ivory, .19, .205, .075, { pos: [0, .015, 0], scale: [1, 1, .76], seg: 28 });
  body.box(C.gold, .055, .045, .035, { pos: [.01, .015, .17], round: .01, roundSeg: 2 });
  body.tube(C.ivory, [[.02, .0, .18], [.12, -.10, .17], [.10, -.38, .14]], .018, { radialSegments: 7 });
  body.tube(C.ivoryDim, [[.03, .0, .17], [-.06, -.14, .16], [-.075, -.36, .12]], .012, { radialSegments: 7 });
  // 立领 + 云肩
  body.torus(C.robeDark, .086, .022, { pos: [0, .405, 0], rot: [Math.PI / 2, 0, 0], scale: [1.10, 1, .95], seg: 24 });
  body.torus(C.ivoryDim, .092, .0075, { pos: [0, .420, 0], rot: [Math.PI / 2, 0, 0], scale: [1.10, 1, .95], seg: 24 });
  for (const s of [-1, 1]) {
    body.ellipsoid(C.robe, .066, .058, .064, { pos: [s * .213, .390, -.002], seg: 18, rings: 12 });
    body.ellipsoid(C.robe, .060, .052, .058, { pos: [s * .198, .360, .010], seg: 18, rings: 12 });
    // 云肩：三片压扁的小云瓣，顺着肩线铺开，不用一个整球
    for (let j = 0; j < 3; j++) {
      body.ellipsoid(j === 1 ? C.robe : C.robeDark, .044 - j * .003, .019, .052 - j * .003, {
        pos: [s * (.185 + j * .036), .382 - j * .010, -.002], rot: [0, 0, s * (-.22 - j * .08)], seg: 16, rings: 10,
      });
    }
    // 对襟盘扣
    for (let i = 0; i < 3; i++) body.sphere(C.ink, { r: .012, pos: [s * .075 + .02, .30 - i * .075, .15], seg: 10, rings: 8 });
  }

  // 长衫侧缝 / 下摆布褶
  for (const [x, z] of [[-.14, .13], [.14, .13], [-.18, .02], [.18, .02], [-.15, -.11], [.15, -.11]]) {
    body.tube(C.robeDark, [[x * .85, .0, z], [x, -.20, z - .01], [x * 1.12, -.40, z - .02]], .006, { radialSegments: 4 });
  }
  body.mesh(frame.body, solid, 'MabaoguoBody');

  // 背心小太极气环：不是原来头顶大圆盘，缩到肩后并加卦爻
  const spin = new THREE.Group(); spin.name = 'spin'; spin.position.set(0, .255, -.150);
  spin.scale.setScalar(1.10);
  const ring = new Part();
  ring.torus(C.ivory, .126, .010, { seg: 36, tubeSeg: 8 });
  ring.torus(C.gold, .099, .0045, { seg: 30, tubeSeg: 6 });
  // 真正的阴阳双片：左右各一半，双面都有鱼眼，不再用整块灰盘
  const halfDisc = (start, end) => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.absarc(0, 0, .082, start, end, false);
    shape.lineTo(0, 0);
    return shape;
  };
  ring.extrude(C.ivory, halfDisc(Math.PI / 2, Math.PI * 1.5), .016, { center: true, bevel: .002, curveSegments: 24 });
  ring.extrude(C.ink, halfDisc(-Math.PI / 2, Math.PI / 2), .016, { center: true, bevel: .002, curveSegments: 24 });
  for (const z of [.012, -.012]) {
    ring.sphere(C.ivory, { r: .014, pos: [-.026, .0, z], scale: [1, 1, .45], seg: 12, rings: 8 });
    ring.sphere(C.ink, { r: .010, pos: [.028, .0, z], scale: [1, 1, .45], seg: 10, rings: 8 });
  }
  ring.mesh(spin, solid, 'MabaoguoTaiji');
  frame.body.add(spin);

  // ── 双腿：宽裤 + 绑腿 + 布鞋 ─────────────────────────────
  for (const side of [-1, 1]) {
    const leg = side < 0 ? frame.legL : frame.legR;
    const thigh = new Part();
    thigh.limb(C.trouser, { length: frame.thighLen + .025, rTop: .092, rMid: .087, rBottom: .073, seg: 24 });
    // 裤腿外侧压线，避免整条腿像一根圆管
    thigh.tube(C.ivoryDim, [[side * .086, -.01, .015], [side * .082, -.14, .025], [side * .070, -.27, .015]], .0045, { radialSegments: 5 });
    thigh.mesh(leg.thigh, solid, `MabaoguoThigh${side}`);
    const shin = new Part();
    shin.limb(C.trouser, { length: frame.shinLen + .012, rTop: .066, rMid: .061, rBottom: .049, seg: 22 });
    for (const y of [-.205, -.245]) shin.torus(C.ivoryDim, .057, .0075, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], seg: 20 });
    const sole = frame.hipY - frame.thighLen;
    shoe(shin, C.shoe, C.sole, { pos: [0, -sole + .040, .02], w: .112, h: .070, d: .230, style: 'cloth' });
    shin.mesh(leg.knee, solid, `MabaoguoShin${side}`);
  }

  // ── 双臂：宽袖、白袖口、握拳 ─────────────────────────────
  for (const side of [-1, 1]) {
    const arm = side < 0 ? frame.armL : frame.armR;
    const upper = new Part();
    upper.limb(C.robe, { length: frame.upperLen + .018, rTop: .072, rMid: .083, rBottom: .074, seg: 24 });
    upper.mesh(arm.upper, solid, `MabaoguoUpper${side}`);
    const fore = new Part();
    fore.limb(C.robeLight, { length: .205, rTop: .076, rMid: .100, rBottom: .116, pos: [0, 0, .010], seg: 26 });
    fore.torus(C.robe, .073, .007, { pos: [0, .004, .008], rot: [Math.PI / 2, 0, 0], seg: 22 });
    fore.lathe(C.ivory, [[.108, -.204], [.119, -.198], [.121, -.188], [.113, -.180]], { pos: [0, 0, .010], seg: 26 });
    fore.cylinder(C.robe, .102, .102, .012, { pos: [0, -.198, .010], rot: [Math.PI / 2, 0, 0], seg: 24 });
    fore.cylinder(C.skin, .046, .042, .026, { pos: [0, -.204, .014], rot: [Math.PI / 2, 0, 0], seg: 16 });
    fingers(fore, C.skin, [0, -.220, .022], side, .95, { fist: false });
    fore.mesh(arm.elbow, solid, `MabaoguoFore${side}`);
  }

  // 颈：被立领半遮，避免头直接悬在袍子上
  const neck = new Part();
  neck.cylinder(C.skinShade, .064, .075, .14, { pos: [0, .475, -.005], seg: 20 });
  neck.ellipsoid(C.skin, .072, .055, .065, { pos: [0, .535, .002], seg: 20, rings: 12 });
  neck.mesh(frame.body, solid, 'MabaoguoNeck');

  // ── 头：长脸、颧骨、长白须、圆丝镜、发髻 ─────────────────
  const head = new Part();
  // 颅骨 + 收窄的下颌 + 下巴，不再用两个球直接叠成“圆头”
  head.ellipsoid(C.skin, .128, .150, .119, { pos: [0, .030, -.004], seg: 32, rings: 22 });
  head.ellipsoid(C.skin, .102, .092, .104, { pos: [0, -.085, .012], seg: 28, rings: 18 });
  head.ellipsoid(C.skinShade, .078, .030, .043, { pos: [0, -.155, .020], seg: 18, rings: 10 });
  for (const s of [-1, 1]) {
    head.ellipsoid(C.skin, .014, .028, .014, { pos: [s * .124, .000, -.004], seg: 14, rings: 9 });
    head.ellipsoid(C.skinShade, .006, .013, .006, { pos: [s * .127, .000, .008], seg: 10, rings: 8 });
    head.ellipsoid(C.skinShade, .031, .010, .016, { pos: [s * .083, -.014, .103], seg: 12, rings: 8 });
    // 颧骨与法令纹，给长脸一点结构
    head.tube(C.skinShade, [[s * .068, -.055, .112], [s * .046, -.078, .126], [s * .020, -.085, .132]], .004, { radialSegments: 4 });
  }
  // 眼白 + 虹膜 + 瞳孔 + 高光 + 上眼睑
  for (const s of [-1, 1]) {
    head.ellipsoid(C.ivory, .025, .012, .010, { pos: [s * .055, .025, .126], seg: 16, rings: 9 });
    head.ellipsoid(0x6b4b35, .0105, .0105, .006, { pos: [s * .053, .024, .134], seg: 12, rings: 8 });
    head.sphere(0x211813, { r: .0062, pos: [s * .052, .023, .139], scale: [1, 1, .55], seg: 10, rings: 8 });
    head.sphere(0xffffff, { r: .0026, pos: [s * .049, .027, .142], seg: 8, rings: 6 });
    head.ellipsoid(C.skin, .028, .008, .013, { pos: [s * .055, .034, .126], seg: 16, rings: 8 });
    head.tube(C.hair, [[s * .020, .056, .126], [s * .058, .073, .130], [s * .099, .066, .116]], .0075, { radialSegments: 5 });
  }
  // 圆丝镜：细框、鼻梁、镜腿
  for (const s of [-1, 1]) head.torus(C.gold, .040, .0036, { pos: [s * .055, .025, .151], seg: 28, tubeSeg: 6 });
  head.tube(C.gold, [[-.014, .026, .152], [0, .030, .155], [.014, .026, .152]], .0032, { radialSegments: 5 });
  for (const s of [-1, 1]) head.tube(C.gold, [[s * .091, .026, .149], [s * .122, .026, .10], [s * .130, .024, .015]], .0034, { radialSegments: 5 });
  // 鼻、鼻孔、口、下唇
  head.ellipsoid(C.skin, .010, .014, .010, { pos: [0, -.010, .132], seg: 16, rings: 10 });
  for (const s of [-1, 1]) head.sphere(C.skinShade, { r: .0035, pos: [s * .011, -.026, .146], scale: [1, .7, .5], seg: 8, rings: 6 });
  head.tube(0x7f5547, [[-.025, -.080, .128], [0, -.086, .134], [.025, -.080, .128]], .0055, { radialSegments: 5 });
  head.tube(0x9b6b56, [[-.024, -.088, .128], [0, -.092, .132], [.024, -.088, .128]], .0035, { radialSegments: 4 });
  // 额纹 + 眼角纹
  for (const y of [.083, .094]) head.tube(C.skinShade, [[-.045, y, .106], [0, y + .004, .116], [.045, y, .106]], .0026, { radialSegments: 4 });
  // 白须：两撇厚八字胡 + 一整块下垂长须，避免细管绕嘴
  for (const s of [-1, 1]) {
    head.ellipsoid(C.hair, .048, .020, .022, { pos: [s * .038, -.060, .126], rot: [.08, 0, -s * .28], seg: 18, rings: 11 });
    head.ellipsoid(C.hairShade, .030, .010, .010, { pos: [s * .040, -.070, .132], rot: [.08, 0, -s * .28], seg: 14, rings: 8 });
  }
  head.ellipsoid(C.hair, .026, .014, .012, { pos: [0, -.096, .123], seg: 14, rings: 9 });
  // 长须：从下巴垂到胸口，一整块放样，前面再压三道须绺
  head.loft(C.hair, [
    [0, -.130, .128, .036, .026],
    [0, -.175, .158, .058, .034],
    [0, -.235, .176, .052, .030],
    [0, -.295, .182, .036, .021],
    [0, -.345, .178, .014, .009],
  ], { sides: 16 });
  // 三道须绺 + 两侧边绺，让整块长须有纵向结构，不像围兜
  for (const x of [-.026, 0, .026]) {
    head.tube(C.hairShade, [[x, -.155, .184], [x * .92, -.235, .208], [x * .78, -.315, .206]], .0042, { radialSegments: 4 });
  }
  for (const s of [-1, 1]) {
    head.tube(C.hairShade, [[s * .044, -.175, .170], [s * .050, -.250, .194], [s * .040, -.315, .192]], .0052, { radialSegments: 5 });
  }

  // 白发：后脑盖 + 鬓角 + 发髻 + 发簪
  head.ellipsoid(C.hair, .142, .092, .120, { pos: [0, .122, -.024], seg: 26, rings: 16 });
  head.ellipsoid(C.hairShade, .150, .075, .055, { pos: [0, .086, -.103], seg: 20, rings: 12 });
  for (const s of [-1, 1]) {
    head.tube(C.hair, [[s * .125, .086, -.002], [s * .142, .012, -.008], [s * .132, -.075, -.012]], .015, { radialSegments: 6 });
    for (let k = 0; k < 2; k++) head.tube(k ? C.hairShade : C.hair, [[s * .055, .128, .085], [s * .095, .155, .055], [s * .120, .130, .015]], .006, { radialSegments: 4 });
  }
  head.cylinder(C.hair, .038, .048, .060, { pos: [0, .222, -.046], seg: 20 });
  head.torus(C.robe, .044, .009, { pos: [0, .198, -.046], rot: [Math.PI / 2, 0, 0], seg: 22 });
  head.ellipsoid(C.hair, .032, .026, .032, { pos: [0, .262, -.046], seg: 16, rings: 10 });
  // 白发：两侧收拢的厚发绺，避免细线像铁丝
  for (const s of [-1, 1]) {
    head.tube(C.hairShade, [
      [s * .085, .185, .020], [s * .115, .145, .045], [s * .120, .090, .040],
    ], .010, { radialSegments: 5 });
    head.tube(C.hair, [
      [s * .060, .195, .060], [s * .090, .155, .080], [s * .100, .110, .075],
    ], .008, { radialSegments: 5 });
  }
  head.cylinder(C.gold, .006, .006, .205, { pos: [0, .232, -.046], rot: [0, 0, Math.PI / 2], seg: 8 });
  head.sphere(C.gold, { r: .009, pos: [-.102, .232, -.046], seg: 10, rings: 8 });
  head.mesh(frame.head, solid, 'MabaoguoHead');

  function rest() {
    frame.pelvis.position.set(.006, frame.hipY, 0); frame.pelvis.rotation.set(0, 0, -.008);
    frame.body.rotation.set(.018, .035, -.012);
    frame.head.rotation.set(.012, .055, .018);
    // 双臂自然垂落，肘部只留一点弧度；不再像木偶一样端在胸前
    frame.armL.upper.rotation.set(.10, .05, -.105); frame.armL.elbow.rotation.set(-.34, 0, -.055);
    frame.armR.upper.rotation.set(.08, -.05, .095); frame.armR.elbow.rotation.set(-.30, 0, .045);
    frame.legL.thigh.rotation.set(-.016, .035, -.028); frame.legL.knee.rotation.set(.045, 0, 0);
    frame.legR.thigh.rotation.set(-.010, -.030, .035); frame.legR.knee.rotation.set(.035, 0, 0);
    spin.rotation.set(.08, 0, .03);
  }
  rest();
  const standingHeight = new THREE.Box3().setFromObject(root, true).max.y;
  root.scale.setScalar(scale);
  const poses = makePoses(frame, rest);

  // 太极推掌：收势蓄力，随后双掌向前推出；不是通用劈砍
  function attackSwing(t) {
    rest();
    t = clamp(t);
    const wind = ease(t / .26) * (1 - ease((t - .26) / .16));
    const push = ease((t - .22) / .26) * (1 - ease((t - .62) / .3));
    frame.pelvis.position.y -= .018 * wind;
    frame.pelvis.position.z += .07 * push;
    frame.body.rotation.y += -.22 * wind + .18 * push;
    frame.body.rotation.x += .05 * wind + .24 * push;
    // 右手单掌推出，左手收在胸前护中；从自然垂臂起势，不靠大臂硬掰
    frame.armR.upper.rotation.set(.08 + .26 * wind - 2.10 * push, -.12, .095 + .26 * push);
    frame.armR.elbow.rotation.x = -.30 - .22 * wind + .92 * push;
    frame.armL.upper.rotation.set(.10 + .22 * wind + .08 * push, .12, -.105 - .12 * push);
    frame.armL.elbow.rotation.x = -.34 - .38 * wind - .20 * push;
    frame.head.rotation.y += .12 * wind - .10 * push;
    frame.head.rotation.x += .04 * push;
    spin.rotation.y = t * 2.4;
  }

  return {
    root, materials: () => mats, headHeight: () => standingHeight * root.scale.y,
    setOpacity(o) { for (const m of mats) { m.transparent = o < 1; m.opacity = o; } },
    ...poses, attackSwing,
  };
}

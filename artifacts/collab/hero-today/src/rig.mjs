import * as THREE from 'three';
import { buildFrame, makePoses, solidMaterial, clamp, ease } from '../../../../client/src/battle3d/characters/kit.ts';
import { Part, makeShape, makeCurveShape, fingers, shoe } from '../../_shared/forge.mjs';

/** 今日勇者 · 骰运游侠（GLB 重制版）
 *  苔绿轻甲 + 不对称护肩 + 破浪披风 + 六面骰冠 + 随身短剑。
 *  重新设计服装层次、头脸和武器；不复用 hero-today.ts 的截面拼块。
 */
const C = {
  green: 0x2f7a4d, greenDark: 0x1f5238, greenLight: 0x4f9562, moss: 0x6e9a62,
  ivory: 0xe7ddc6, ivoryDim: 0xbcb094, leather: 0x6a4a33, leatherDark: 0x473123,
  steel: 0xb9c3c8, steelDark: 0x69777c, gold: 0xd3a84a, ink: 0x26211d,
  skin: 0xe5b596, skinShade: 0xc48e72, hair: 0x4a3526, hairLight: 0x6b4c35, hairShade: 0x2c1f16,
  pants: 0x3b4135, boot: 0x2c3028, sole: 0xd6c9b4,
};

export function createHeroTodayRig(scale) {
  const root = new THREE.Group(); root.name = 'hero-today';
  const solid = solidMaterial(); const mats = [solid];
  const frame = buildFrame(root, { hipY: .60, thighLen: .30, shinLen: .28, shoulderX: .225, shoulderY: .40, upperLen: .21, headY: .53 });

  // ── 身体：轻甲束腰 + 皮胸带 + 前后衣摆 ───────────────────
  const body = new Part();
  body.lathe(C.greenDark, [[.10, -.25], [.175, -.23], [.185, -.10], [.175, .06], [.18, .22], [.17, .34], [.145, .43], [.085, .46]], { scale: [1, 1, .73], seg: 28 });
  body.lathe(C.green, [[.095, -.20], [.17, -.18], [.18, -.04], [.174, .12], [.178, .26], [.16, .38], [.13, .44], [.08, .46]], { scale: [1, 1, .76], seg: 28 });
  // 不对称胸带（左肩 -> 右腰）：压扁的皮带 + 细边线 + 铆钉，不再是一根粗香肠
  const strapPts = [[-.145, .405, .140], [-.055, .315, .166], [.050, .195, .170], [.135, .055, .150], [.158, -.020, .128]];
  body.tube(C.leather, strapPts, .0175, { radialSegments: 8 });
  body.tube(C.ivoryDim, [[-.142, .410, .157], [-.052, .320, .183], [.052, .200, .187], [.138, .060, .166]], .0048, { radialSegments: 5 });
  for (const [x, y, z] of [[-.105, .365, .162], [.020, .240, .180], [.112, .095, .164]]) {
    body.sphere(C.gold, { r: .010, pos: [x, y, z], seg: 10, rings: 8 });
    body.box(C.leatherDark, .032, .024, .012, { pos: [x, y - .020, z - .002], rot: [0, 0, -.35], round: .006, roundSeg: 1 });
  }
  // 胸甲小片
  body.cloth(C.greenLight, makeCurveShape(
    [[-.075, .35], [.04, .34], [.055, .15], [-.04, .12]],
    [[-.075, .35], [-.14, .27], [-.13, .12], [-.04, .12]],
  ), .018, { pos: [0, 0, .145], center: false, bevel: .005 });
  // 腰带和扣
  body.cylinder(C.leatherDark, .19, .205, .07, { pos: [0, -.005, 0], scale: [1, 1, .78], seg: 26 });
  body.box(C.gold, .07, .06, .025, { pos: [0, -.005, .165], round: .012, roundSeg: 2 });
  body.box(C.ink, .03, .025, .012, { pos: [0, -.005, .18], round: .004, roundSeg: 2 });
  // 右侧腰包
  body.box(C.leather, .09, .12, .07, { pos: [.17, -.12, .06], rot: [0, -.25, .08], round: .025, roundSeg: 3 });
  body.box(C.gold, .025, .02, .012, { pos: [.17, -.09, .105], round: .003, roundSeg: 1 });
  // 前后衣摆
  body.cloth(C.green, makeCurveShape(
    [[-.13, .02], [.13, .02], [.16, -.22], [.03, -.30], [-.15, -.22]],
    [[-.13, .02], [-.17, -.16], [-.05, -.25], [.08, -.22]],
  ), .016, { pos: [0, 0, .1], center: false, bevel: .004 });
  body.cloth(C.greenLight, makeCurveShape(
    [[-.14, -.02], [.14, -.02], [.17, -.20], [.10, -.26], [-.10, -.26], [-.17, -.19]],
    [[-.08, -.04], [.06, -.04], [.09, -.19], [-.02, -.22], [-.10, -.18]],
  ), .012, { pos: [0, 0, .145], center: false, bevel: .003 });
  // 象牙白颈巾 / 领口
  body.torus(C.greenDark, .084, .014, { pos: [0, .385, 0], rot: [Math.PI / 2, 0, 0], scale: [1.10, 1, .92], seg: 24 });
  body.tube(C.ivory, [[.085, .395, .145], [.120, .315, .160], [.098, .230, .148]], .016, { radialSegments: 6 });
  body.tube(C.ivoryDim, [[.092, .390, .157], [.128, .312, .172], [.106, .232, .160]], .006, { radialSegments: 5 });
  // 肩窝：留在躯干上，手臂从袖口伸进去，旋转时不露洞
    for (const s of [-1, 1]) body.ellipsoid(C.green, .056, .050, .056, { pos: [s * .205, .397, -.002], seg: 18, rings: 12 });
  // 肩甲（左肩三层片）：压扁成护肩叶片，边缘有细滚边
  for (let i = 0; i < 3; i++) {
    body.ellipsoid(i === 1 ? C.greenLight : C.greenDark, .105 - i * .010, .030, .070 - i * .005, {
      pos: [-.205 - i * .008, .398 - i * .030, -.002], rot: [0, .06, -.18], seg: 20, rings: 12,
    });
  }
  // 右肩皮扣 + 窄肩带
    body.ellipsoid(C.leather, .070, .019, .060, { pos: [.207, .402, -.002], rot: [0, 0, -.16], seg: 20, rings: 12 });
  body.tube(C.leatherDark, [[.148, .412, .030], [.205, .410, .040], [.252, .370, .022]], .009, { radialSegments: 6 });
  body.box(C.gold, .018, .014, .010, { pos: [.204, .414, .052], round: .004, roundSeg: 1 });

  // 破浪披风：双层薄片，底部锯齿
  const capeTop = [[-.17, .40], [.06, .42], [.18, .38]];
  const capeBottom = [[.23, -.36], [.16, -.30], [.11, -.39], [.02, -.31], [-.08, -.40], [-.15, -.30], [-.22, -.37]];
  body.cloth(C.greenDark, makeCurveShape(capeTop, capeBottom), .015, { pos: [0, 0, -.165], center: false, bevel: .004 });
  body.cloth(C.green, makeCurveShape(
    [[-.14, .30], [.04, .32], [.15, .29]],
    [[.18, -.24], [.10, -.18], [.04, -.28], [-.06, -.20], [-.14, -.29]],
  ), .01, { pos: [0, 0, -.19], center: false, bevel: .003 });
  for (const x of [-.16, .04]) body.sphere(C.gold, { r: .022, pos: [x, .40, -.16], seg: 12, rings: 8 });
  // 披风折痕：三条深浅不一的布褶
  for (const [x, tint] of [[-.12, C.greenLight], [0, C.green], [.13, C.greenLight]]) {
    body.tube(tint, [[x * .6, .30, -.195], [x, -.05, -.205], [x * 1.4, -.30, -.19]], .008, { radialSegments: 5 });
  }

  body.mesh(frame.body, solid, 'HeroBody');

  // ── 双腿：束脚裤 + 护膝 + 绑带靴 ─────────────────────────
  for (const side of [-1, 1]) {
    const leg = side < 0 ? frame.legL : frame.legR;
    const thigh = new Part();
    thigh.limb(C.pants, { length: frame.thighLen + .022, rTop: .084, rMid: .081, rBottom: .070, seg: 24 });
    thigh.tube(C.greenDark, [[side * .076, -.02, .020], [side * .070, -.16, .030], [side * .060, -.27, .022]], .004, { radialSegments: 5 });
    thigh.box(C.leather, .108, .050, .075, {
      pos: [0, -.255, .062], rot: [.14, 0, 0], round: .018, roundSeg: 3,
    });
    thigh.tube(C.gold, [[-.048, -.242, .104], [0, -.250, .108], [.048, -.242, .104]], .0045, { radialSegments: 5 });
    thigh.mesh(leg.thigh, solid, `HeroThigh${side}`);
    const shin = new Part();
    shin.limb(C.pants, { length: frame.shinLen + .010, rTop: .062, rMid: .058, rBottom: .047, seg: 22 });
    shin.ellipsoid(C.greenDark, .058, .052, .046, { pos: [0, -.045, .050], seg: 18, rings: 10 });
    shin.ellipsoid(C.ivoryDim, .050, .009, .040, { pos: [0, -.082, .055], seg: 16, rings: 8 });
    const sole = frame.hipY - frame.thighLen;
    shoe(shin, C.boot, C.sole, { pos: [0, -sole + .048, .018], w: .118, h: .085, d: .250, style: 'boot' });
    for (const y of [-.105, -.140]) shin.torus(C.leatherDark, .047, .006, { pos: [0, y, .010], rot: [Math.PI / 2, 0, 0], seg: 18 });
    shin.mesh(leg.knee, solid, `HeroShin${side}`);
  }

  // ── 双臂：护腕 + 手 ─────────────────────────────────────
  for (const side of [-1, 1]) {
    const arm = side < 0 ? frame.armL : frame.armR;
    const upper = new Part();
    upper.limb(C.green, { length: frame.upperLen + .018, rTop: .058, rMid: .066, rBottom: .058, seg: 24 });
    upper.torus(C.ivoryDim, .062, .0065, { pos: [0, -.010, 0], rot: [Math.PI / 2, 0, 0], seg: 22 });
    upper.tube(C.ivoryDim, [[side * .030, -.030, .054], [side * .045, -.120, .050], [side * .035, -.200, .042]], .0035, { radialSegments: 4 });
    upper.mesh(arm.upper, solid, `HeroUpper${side}`);
    const fore = new Part();
    fore.limb(C.greenLight, { length: .148, rTop: .055, rMid: .050, rBottom: .043, pos: [0, 0, .008], seg: 22 });
    fore.torus(C.greenDark, .055, .006, { pos: [0, .004, .006], rot: [Math.PI / 2, 0, 0], seg: 20 });
    // 皮护腕：包裹前臂，而不是整段换色
    fore.limb(C.leather, { length: .110, rTop: .062, rMid: .058, rBottom: .052, pos: [0, -.060, .010], seg: 22 });
    for (const y of [-.070, -.125]) fore.torus(C.leatherDark, .057, .005, { pos: [0, y, .010], rot: [Math.PI / 2, 0, 0], seg: 18 });
    fore.box(C.gold, .020, .018, .010, { pos: [side * .046, -.098, .052], round: .004, roundSeg: 2 });
    fingers(fore, C.skin, [0, -.208, .020], side, .88, { fist: side > 0 });
    fore.mesh(arm.elbow, solid, `HeroFore${side}`);
  }

  // 短剑：握在右手，随肘关节挥动；剑柄有缠绳、剑格、收尖与血槽
  const weapon = new THREE.Group(); weapon.name = 'HeroBlade';
  const blade = new Part();
  blade.cylinder(C.leatherDark, .017, .019, .075, { pos: [0, .018, 0], seg: 16 });
  for (const y of [.040, .018, -.005]) blade.torus(C.leather, .018, .0035, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], seg: 12 });
  blade.ellipsoid(C.gold, .023, .020, .021, { pos: [0, .064, 0], seg: 16, rings: 10 });
  blade.box(C.gold, .095, .018, .030, { pos: [0, -.024, 0], round: .007, roundSeg: 2 });
  for (const s of [-1, 1]) blade.cone(C.gold, .018, .038, { pos: [s * .056, -.024, 0], rot: [0, 0, s * -Math.PI / 2], seg: 10 });
  const bladeShape = makeShape([
    [0, -.040], [.020, -.065], [.024, -.100], [.021, -.300], [.016, -.360], [0, -.405],
    [-.016, -.360], [-.021, -.300], [-.024, -.100], [-.020, -.065],
  ]);
  blade.cloth(C.steel, bladeShape, .014, { pos: [0, 0, 0], center: false, bevel: .003 });
  blade.tube(C.steelDark, [[0, -.075, .010], [0, -.350, .010]], .0030, { radialSegments: 4 });
  blade.tube(C.steel, [[0, -.045, .008], [0, -.060, .008]], .009, { radialSegments: 4 });
  blade.mesh(weapon, solid, 'HeroBladeMesh');
  weapon.position.set(0, -.202, .020);
  weapon.rotation.set(.12, 0, -.04);
  frame.armR.elbow.add(weapon);

  // 腰侧剑鞘（不随手臂）
  const sheath = new Part();
  sheath.box(C.leatherDark, .03, .38, .045, { pos: [-.17, -.08, .01], rot: [0, 0, .28], round: .01, roundSeg: 2 });
  sheath.box(C.gold, .045, .035, .05, { pos: [-.215, .08, .01], rot: [0, 0, .28], round: .008, roundSeg: 2 });
  sheath.mesh(frame.body, solid, 'HeroSheath');

  // 颈：露出一点皮肤，避免头直接嵌在护肩上
  const neck = new Part();
  neck.cylinder(C.skinShade, .058, .067, .12, { pos: [0, .475, -.006], seg: 20 });
  neck.ellipsoid(C.skin, .067, .045, .060, { pos: [0, .530, .002], seg: 18, rings: 12 });
  neck.mesh(frame.body, solid, 'HeroNeck');

  // ── 头：少年游侠 —— 截面放样出连续下颌/颧骨，五官只做小体量
  const head = new Part();
  head.loft(C.skin, [
    [0, -.155, .028, .060, .052],
    [0, -.132, .020, .082, .074],
    [0, -.098, .012, .100, .092],
    [0, -.055, .007, .112, .104],
    [0, -.008, .004, .121, .111],
    [0, .045, .001, .126, .115],
    [0, .095, -.002, .124, .112],
    [0, .135, -.007, .112, .101],
    [0, .165, -.014, .086, .077],
  ], { sides: 20 });
  for (const s of [-1, 1]) {
    head.ellipsoid(C.skin, .013, .026, .014, { pos: [s * .121, .000, -.002], seg: 14, rings: 9 });
    head.ellipsoid(C.skinShade, .0055, .012, .0055, { pos: [s * .124, .000, .008], seg: 10, rings: 8 });
    // 眼白只露一圈，深色虹膜占主体；避免两颗凸出的白球
    head.ellipsoid(C.ivory, .034, .024, .006, { pos: [s * .050, .018, .110], seg: 18, rings: 11 });
    head.ellipsoid(0x5c4632, .021, .020, .005, { pos: [s * .049, .017, .114], seg: 16, rings: 10 });
    head.sphere(0x1d1511, { r: .0092, pos: [s * .048, .016, .117], scale: [1, 1, .55], seg: 10, rings: 8 });
    head.sphere(0xffffff, { r: .0034, pos: [s * .044, .023, .119], seg: 8, rings: 6 });
    head.ellipsoid(C.skin, .035, .008, .008, { pos: [s * .050, .034, .110], seg: 16, rings: 8 });
    head.tube(C.skinShade, [[s * .026, -.002, .116], [s * .050, -.004, .120], [s * .076, .000, .113]], .0018, { radialSegments: 4 });
    // 短立眉
    head.tube(0x3a281c, [[s * .020, .050, .114], [s * .050, .061, .118], [s * .080, .054, .108]], .0085, { radialSegments: 5 });
  }
  // 玩具脸：不做出凸起的鼻梁/鼻头，只留一个极浅的鼻影，避免猴相
  head.ellipsoid(C.skinShade, .010, .006, .0025, { pos: [0, -.020, .113], seg: 10, rings: 6 });
  head.tube(0xb07a66, [[-.032, -.062, .106], [0, -.069, .113], [.033, -.062, .106]], .0034, { radialSegments: 5 });
  head.tube(0xb9826c, [[-.021, -.074, .106], [0, -.078, .109], [.022, -.074, .106]], .0022, { radialSegments: 4 });

  // 头发：短棕发；顶盖用放样而不是一个光滑球，边缘会有一点硬切线
  head.loft(C.hair, [
    [0, .070, -.018, .130, .106],
    [0, .112, -.020, .132, .108],
    [0, .150, -.024, .120, .098],
    [0, .180, -.030, .092, .076],
    [0, .196, -.038, .050, .040],
  ], { sides: 18 });
  head.ellipsoid(C.hair, .134, .078, .074, { pos: [0, .058, -.088], seg: 22, rings: 14 });
  // 头发：参考少年武士的 undercut —— 两侧收短、头顶一束棕发 + 小发髻
  head.ellipsoid(C.hair, .128, .050, .104, { pos: [0, .155, -.010], seg: 28, rings: 18 });
  head.ellipsoid(C.hair, .132, .072, .076, { pos: [0, .106, -.082], seg: 24, rings: 16 });
  head.ellipsoid(C.hairLight, .124, .040, .040, { pos: [0, .150, -.098], seg: 20, rings: 12 });
  // 头顶发束：从额角往发髻收，压出一点向前冲的走势
  for (const [i, pts] of [
    [[.085, .168, .060], [.050, .190, .040], [.012, .202, -.010]],
    [[-.020, .178, .075], [-.045, .195, .040], [-.060, .198, -.005]],
    [[.030, .180, .055], [.010, .205, .020], [-.010, .210, -.030]],
  ].entries()) {
    head.tube(i === 1 ? C.hairLight : C.hair, pts, i === 2 ? .016 : .019, { radialSegments: 5 });
  }
  // 两侧短发包：把太阳穴上方填满，避免 undercut 看起来像剃光
  for (const s of [-1, 1]) {
    head.ellipsoid(C.hair, .026, .045, .048, { pos: [s * .107, .112, -.020], rot: [0, 0, -s * .12], seg: 18, rings: 12 });
    head.ellipsoid(C.hairLight, .026, .030, .040, { pos: [s * .108, .135, -.040], seg: 16, rings: 10 });
  }
  // 两侧短鬓角，贴住太阳穴，不盖额头
  for (const s of [-1, 1]) {
    head.tube(C.hair, [[s * .118, .120, .028], [s * .126, .082, .012], [s * .120, .045, .000]], .012, { radialSegments: 5 });
    head.tube(C.hairShade, [[s * .110, .118, .042], [s * .120, .080, .026], [s * .116, .048, .014]], .0045, { radialSegments: 4 });
  }
  // 后脑小发髻 + 皮绳
  head.sphere(C.hair, { r: .032, pos: [0, .198, -.078], scale: [1, .82, .90], seg: 18, rings: 12 });
  head.torus(C.leatherDark, .026, .005, { pos: [0, .176, -.078], rot: [.35, 0, 0], seg: 16, tubeSeg: 5 });
  head.tube(C.hairShade, [[0, .185, -.050], [0, .195, -.035], [0, .200, -.020]], .007, { radialSegments: 4 });
  head.mesh(frame.head, solid, 'HeroHead');

  // 骰运挂饰移到腰间：一颗小骰子挂在左腰，不再顶在头上
  const spin = new THREE.Group(); spin.name = 'spin'; spin.position.set(-.178, -.080, .112);
  const dice = new Part();
  dice.tube(C.leatherDark, [[0, .020, 0], [0, .080, 0]], .0038, { radialSegments: 4 });
  dice.torus(C.leatherDark, .009, .003, { pos: [0, .020, 0], rot: [Math.PI / 2, 0, 0], seg: 12, tubeSeg: 5 });
  dice.box(C.ivory, .034, .034, .034, { pos: [0, 0, 0], round: .006, roundSeg: 2 });
  dice.sphere(C.ink, { r: .0034, pos: [0, 0, .018], seg: 8, rings: 6 });
  for (const [x, y] of [[-.008, -.008], [.008, .008]]) dice.sphere(C.ink, { r: .0032, pos: [x, y, .018], seg: 8, rings: 6 });
  dice.sphere(C.ink, { r: .0032, pos: [-.018, 0, 0], seg: 8, rings: 6 });
  dice.sphere(C.ink, { r: .0032, pos: [0, .018, 0], seg: 8, rings: 6 });
  dice.mesh(spin, solid, 'HeroDiceCharm');
  frame.body.add(spin);

  function rest() {
    frame.pelvis.position.set(-.004, frame.hipY, 0); frame.pelvis.rotation.set(0, 0, .008);
    frame.body.rotation.set(.010, .055, .012);
    frame.head.rotation.set(-.020, .045, -.010);
    // 自然垂臂，右手握剑略向外；左肩松，肘部不端平
    frame.armL.upper.rotation.set(.05, .03, .125); frame.armL.elbow.rotation.set(-.28, 0, .045);
    frame.armR.upper.rotation.set(.02, -.02, -.095); frame.armR.elbow.rotation.set(-.22, 0, -.035);
    frame.legL.thigh.rotation.set(-.012, .030, -.030); frame.legL.knee.rotation.set(.040, 0, 0);
    frame.legR.thigh.rotation.set(-.025, -.020, .040); frame.legR.knee.rotation.set(.055, 0, 0);
    spin.rotation.set(0, 0, 0); spin.scale.setScalar(1);
  }
  rest();
  const standingHeight = new THREE.Box3().setFromObject(root, true).max.y;
  root.scale.setScalar(scale);
  const poses = makePoses(frame, rest);

  // 剑击：先收剑蓄势，再斜斩
  function attackSwing(t) {
    rest();
    t = clamp(t);
    const wind = ease(t / .3) * (1 - ease((t - .3) / .15));
    const slash = ease((t - .31) / .15) * (1 - ease((t - .62) / .38));
    frame.body.rotation.y += -.3 * wind + .55 * slash;
    frame.body.rotation.x += -.06 * wind + .12 * slash;
    frame.armR.upper.rotation.set(.02 + .55 * wind - 2.02 * slash, -.05, -.095 - .20 * wind + .56 * slash);
    frame.armR.elbow.rotation.x = -.22 - .58 * wind + .48 * slash;
    frame.armL.upper.rotation.z += .1 * wind;
    frame.head.rotation.y += .15 * wind - .3 * slash;
    frame.pelvis.position.z += .06 * slash;
    spin.rotation.y = t * 3.2;
    spin.scale.setScalar(1 + .1 * slash);
  }
  function cast(t) {
    rest();
    const wave = Math.sin(t * 2.5);
    frame.head.rotation.x -= .3;
    frame.armR.upper.rotation.set(-.5, -.1, .2);
    frame.armR.elbow.rotation.x = -.9;
    spin.scale.setScalar(1.1 + Math.max(0, wave) * .14);
    spin.rotation.y = t * 3.2;
  }
  function idle(t, phase = 0) {
    poses.idle(t, phase);
    spin.rotation.y = t * 1.2 + phase;
    spin.scale.setScalar(.97 + Math.sin(t * 1.8 + phase) * .035);
  }
  return {
    root, materials: () => mats, headHeight: () => standingHeight * root.scale.y,
    setOpacity(o) { for (const m of mats) { m.transparent = o < 1; m.opacity = o; } },
    ...poses, attackSwing, cast, idle,
  };
}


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
  skin: 0xe5b596, skinShade: 0xc48e72, hair: 0x2b211b, hairLight: 0x493a2c,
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

  // ── 头：少年脸、发带、乱发 ───────────────────────────────
  const head = new Part();
  // 颅骨 + 下颌 + 下巴，脸型比圆球更收
  head.ellipsoid(C.skin, .124, .148, .116, { pos: [0, .025, -.002], seg: 30, rings: 22 });
  head.ellipsoid(C.skin, .098, .092, .100, { pos: [0, -.085, .014], seg: 26, rings: 18 });
  head.ellipsoid(C.skin, .070, .030, .040, { pos: [0, -.150, .026], seg: 18, rings: 10 });
  for (const s of [-1, 1]) {
    head.ellipsoid(C.skin, .018, .034, .018, { pos: [s * .122, .000, -.004], seg: 14, rings: 9 });
    head.ellipsoid(C.skinShade, .008, .016, .007, { pos: [s * .126, .000, .009], seg: 10, rings: 8 });
    // 眼白、棕色虹膜、瞳孔、高光、上眼睑
    head.ellipsoid(C.ivory, .026, .019, .011, { pos: [s * .050, .026, .118], seg: 16, rings: 9 });
    head.ellipsoid(0x5c4632, .0105, .0105, .006, { pos: [s * .049, .025, .127], seg: 12, rings: 8 });
    head.sphere(0x1d1511, { r: .0062, pos: [s * .048, .024, .132], scale: [1, 1, .55], seg: 10, rings: 8 });
    head.sphere(0xffffff, { r: .0026, pos: [s * .045, .028, .135], seg: 8, rings: 6 });
    head.ellipsoid(C.skin, .027, .006, .012, { pos: [s * .050, .040, .118], seg: 16, rings: 8 });
    head.tube(C.hair, [[s * .018, .060, .116], [s * .054, .074, .118], [s * .092, .064, .103]], .0072, { radialSegments: 5 });
    
  }
  head.ellipsoid(C.skin, .018, .024, .028, { pos: [0, -.004, .130], seg: 18, rings: 11 });
  for (const s of [-1, 1]) head.sphere(C.skinShade, { r: .005, pos: [s * .014, -.018, .155], scale: [1, .7, .5], seg: 8, rings: 6 });
  // 微笑 + 下唇
  head.tube(0x8b5e4b, [[-.030, -.075, .118], [0, -.083, .125], [.031, -.073, .118]], .0048, { radialSegments: 5 });
  head.tube(0xa7745f, [[-.024, -.084, .118], [0, -.088, .122], [.025, -.082, .118]], .0028, { radialSegments: 4 });
  // 发带 + 金扣
  head.torus(C.ivory, .132, .015, { pos: [0, .086, .0], rot: [Math.PI / 2, 0, 0], scale: [1.04, 1, .94], seg: 30, arc: Math.PI * 1.78 });
  head.box(C.gold, .026, .022, .014, { pos: [0, .086, .132], round: .006, roundSeg: 2 });
  // 乱发：底盖 + 后脑 + 鬓角
  head.ellipsoid(C.hair, .137, .078, .118, { pos: [0, .155, -.020], seg: 26, rings: 16 });
  head.ellipsoid(C.hair, .146, .094, .086, { pos: [0, .060, -.092], seg: 24, rings: 16 });
  head.ellipsoid(C.hairLight, .142, .060, .046, { pos: [0, .134, -.102], seg: 20, rings: 12 });
  for (const s of [-1, 1]) {
    head.tube(C.hair, [[s * .122, .055, -.008], [s * .143, -.005, -.010], [s * .130, -.082, -.010]], .014, { radialSegments: 6 });
    head.tube(C.hairShade, [[s * .100, .120, .020], [s * .124, .083, .020], [s * .130, .040, .006]], .0055, { radialSegments: 4 });
  }
  // 七束长短不一的刘海，避免五根同样的粗管
  const bangs = [
    [-.108, .104, .040, .010], [-.073, .116, .048, .012], [-.038, .124, .038, .010],
    [0, .130, .052, .011], [.038, .122, .036, .0095], [.073, .112, .046, .011], [.108, .102, .034, .009],
  ];
  for (const [x, y, len, r] of bangs) {
    head.tube(C.hair, [[x, .150, .108], [x * 1.16, y, .150], [x * 1.24, y - len, .160]], r, { radialSegments: 5 });
  }
  // 后脑小发束
  head.tube(C.hair, [[0, .145, -.100], [.012, .195, -.140], [.025, .220, -.185]], .030, { radialSegments: 7 });
  head.tube(C.hairShade, [[-.015, .135, -.105], [-.005, .175, -.145], [.005, .192, -.175]], .012, { radialSegments: 5 });
  head.mesh(frame.head, solid, 'HeroHead');

  // 头顶六面骰 + 三枚小骰（同一 spin 组，场景自转）
  const spin = new THREE.Group(); spin.name = 'spin'; spin.position.set(0, .04, 0);
  const dice = new Part();
  dice.box(C.ivory, .16, .16, .16, { pos: [0, .08, 0], round: .018, roundSeg: 3 });
  const pip = (x, y, z, n = 1) => {
    for (let i = 0; i < n; i++) {
      const ox = n === 1 ? 0 : (i % 2 ? .028 : -.028);
      dice.sphere(PIP, { r: .012, pos: [x + ox, y, z], seg: 10, rings: 8 });
    }
  };
  // 六个面：前 4、后 3、上 1、下 6、左 2、右 5
  pip(-.028, .08, .081, 2); pip(.028, .08, .081, 2);
  for (const [x, y] of [[-.026, .06], [.026, .06], [-.026, .10], [.026, .10]]) pip(x, y, -.081, 1);
  pip(0, .161, 0, 1);
  for (const [x, y] of [[-.03, .055], [0, .055], [.03, .055], [-.03, .08], [0, .08], [.03, .08]]) pip(x, -.001, 0, 1);
  pip(-.081, .055, 0, 1); pip(-.081, .105, 0, 1);
  for (const [x, y] of [[-.027, .06], [.027, .06], [-.027, .10], [.027, .10], [0, .08]]) pip(x, y, 0, 1);
  dice.mesh(spin, solid, 'HeroDice');
  for (const [x, y, z, r] of [[.17, .0, .0, .036], [-.15, .015, -.07, .03], [.01, .03, -.14, .026]]) {
    const mini = new Part();
    mini.box(C.ivory, r * 2, r * 2, r * 2, { pos: [x, .05 + y, z], round: .008, roundSeg: 2 });
    mini.box(C.ink, r * .3, r * .3, .006, { pos: [x, .05 + y, z + r], round: .002, roundSeg: 1 });
    mini.mesh(spin, solid, 'HeroMiniDice');
  }
  frame.headTop.add(spin);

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

const PIP = 0x2a2620;

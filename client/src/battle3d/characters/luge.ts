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

export function createLugeRig(scale: number) {
  const root = new THREE.Group(); root.name = 'luge';
  const solid = solidMaterial();
  const mats = [solid];

  // 矮壮：髋高 0.5，肩更宽
  const frame = buildFrame(root, { hipY: 0.50, thighLen: 0.25, shinLen: 0.23, shoulderX: 0.245, shoulderY: 0.36, upperLen: 0.19, headY: 0.49 });

  // 卷袖短衫（下摆斜切）
  bakeTorso(frame, solid, [
    [0, -.13, .004, .17, .12], [0, .03, .002, .182, .126], [0, .19, 0, .19, .128], [0, .35, 0, .176, .12],
  ], shirt, 12);
  {
    const g = new Surface();
    g.loft([[0, -.04, .004, .172, .124], [0, .02, .004, .176, .126]], 12, shirtDark); // 腰带
    g.stroke([-.05, .33, .118], [.05, .07, .122], .008, .007, shirtDark); // 衣襟
    g.mesh(frame.body, solid);
  }

  bakeLegs(frame, solid, { pieces: standardPieces, limbTint: pants, footTint: shoe });
  bakeArms(frame, solid, { pieces: standardPieces, sleeveTint: shirt, handTint: skin, handR: .058 });

  // 头：寸头 + 一道旧疤
  bakeHead(frame, solid, standardPieces.head, skin, 12, (g) => {
    for (const s of [-1, 1]) {
      g.stroke([s * .05, .02, .149], [s * .085, .016, .140], .008, .006, 0x241d18); // 眼
      g.stroke([s * .05, .072, .145], [s * .096, .07, .136], .008, .006, hair); // 眉
    }
    g.stroke([-.028, -.072, .132], [.028, -.072, .132], .006, .006, 0x8f6a54); // 嘴
    g.stroke([.056, .098, .142], [.088, .01, .138], .005, .004, 0xc08a72); // 疤
    // 寸头由发型增强层（HAIR_STYLES.luge = short + hairline）补齐，避免重复发量
  });

  // 包铁木棒（右手）
  {
    const g = new Surface();
    g.stroke([0, -.03, .02], [0, .30, .05], .020, .026, wood, 7);
    g.loft([[0, .29, .05, .029, .029], [0, .335, .054, .032, .032]], 7, iron);
    g.stroke([0, .02, .03], [0, .06, .04], .012, .012, 0x3a2f26, 5); // 缠绳
    g.mesh(frame.armR.elbow, solid);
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

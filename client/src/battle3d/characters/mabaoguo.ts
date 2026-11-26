import * as THREE from 'three';
import {
  Surface, buildFrame, solidMaterial, makePoses,
  standardPieces, bakeLegs, bakeArms, bakeTorso, bakeHead, drawFace, tint,
} from './kit.js';

/**
 * 马保国 · mabaoguo-v1
 * 剪影信号：朱红对襟褂 + 背部小型太极铜牌 + 白发圆髻。
 * attackSwing 通用劈砍；闪电五连鞭/太极判定走 cast/受击既有演出。
 */

const robe = 0x8f2f2a, robeDark = 0x6e2420, trim = 0xefe6d8;
const pants = 0x4a3a30, shoe = 0x332820, skin = 0xdfb19a, hair = 0xdcd8ce;
const taijiLight = 0xefe6d8;

export function createMabaoguoRig(scale: number) {
  const root = new THREE.Group(); root.name = 'mabaoguo';
  const solid = solidMaterial();
  const mats = [solid];

  const frame = buildFrame(root, { hipY: 0.615 });

  // 对襟褂（宽松、下摆盖臀）
  bakeTorso(frame, solid, [
    [0, -.17, .008, .18, .128], [0, .02, .005, .178, .124], [0, .2, .005, .175, .122], [0, .37, 0, .163, .115],
  ], robe, 12);
  {
    const g = new Surface();
    g.stroke([-.05, .36, .118], [-.028, .08, .126], .01, .008, trim); // 对襟滚边
    g.stroke([.05, .36, .118], [.028, .08, .126], .01, .008, trim);
    g.loft([[0, -.2, .008, .185, .133], [0, -.16, .008, .19, .136]], 12, robeDark); // 下摆
    g.loft([[0, -.06, .008, .168, .12], [0, .0, .008, .17, .122]], 12, trim); // 腰带
    g.loft([[0, .355, .006, .083, .073], [0, .405, .004, .076, .068], [0, .44, .002, .07, .062]], 18, robeDark); // 立领
    g.stroke([-.075, .405, .055], [.075, .405, .055], .008, .008, trim, 6);
    for (let i = 0; i < 4; i++) {
      const y = .3 - i * .075;
      g.stroke([-.018, y, .128], [.045, y + .008, .13], .006, .006, trim, 6);
      g.stroke([.045, y + .008, .13], [.055, y - .004, .128], .005, .005, robeDark, 5);
    }
    g.stroke([-.12, .28, .094], [-.095, .04, .116], .004, .003, tint(robe, .78), 5);
    g.stroke([.12, .28, .094], [.095, .04, .116], .004, .003, tint(robe, .78), 5);
    g.mesh(frame.body, solid);
  }

  bakeLegs(frame, solid, {
    pieces: {
      ...standardPieces,
      thigh: [[0, .01, 0, .086, .092], [0, -.28, 0, .07, .076]],
      shin: [[0, 0, 0, .063, .069], [0, -.27, 0, .05, .055]],
    },
    limbTint: pants, footTint: shoe,
  });
  bakeArms(frame, solid, {
    pieces: {
      ...standardPieces,
      upperArm: [[0, -.02, 0, .06, .066], [0, -.19, 0, .054, .058]],
      forearm: [[0, 0, .01, .056, .06], [0, -.18, .02, .044, .049]],
    },
    sleeveTint: robe, handTint: skin, handR: .05,
  });

  // 头：白发圆髻 + 圆眼镜式眼圈
  bakeHead(frame, solid, standardPieces.head, skin, 14, (g) => {
    drawFace(g, { skin, hair, eye: 0x27221d, glasses: 0x6b6259, mouth: 0x9c8c7a, age: .8 });
    g.loft([[0, .1, -.005, .155, .145], [0, .125, -.008, .148, .14]], 18, hair); // 白发顶
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      if (Math.cos(a) > .58) continue;
      g.stroke(
        [Math.sin(a) * .105, .127, Math.cos(a) * .097 - .006],
        [Math.sin(a) * .145, .065, Math.cos(a) * .133 - .006],
        .0045, .0028, tint(hair, i % 2 ? .94 : 1.03), 5,
      );
    }
    g.loft([
      [0, .14, -.018, .044, .044],
      [0, .178, -.02, .055, .052],
      [0, .215, -.018, .039, .04],
      [0, .23, -.015, .012, .016],
    ], 16, hair);
    g.loft([[0, .15, -.018, .047, .047], [0, .158, -.018, .048, .048]], 16, 0x8e7755);
    g.stroke([-.145, .08, .03], [-.155, -.04, .05], .016, .01, hair, 6); // 白鬓
    g.stroke([.145, .08, .03], [.155, -.04, .05], .016, .01, hair, 6);
  });

  // 背部小铜牌：技能识别保留在背后，不再用巨型圆盘遮挡头部。
  const sigil = new THREE.Group(); sigil.name = 'back-sigil';
  sigil.position.set(0, .24, -.148);
  {
    const g = new Surface();
    g.loft([[0, -.012, 0, .088, .088], [0, .012, 0, .092, .092]], 24, 0x9b7847);
    g.loft([[0, .014, 0, .071, .071], [0, .018, 0, .068, .068]], 24, 0x302b25);
    g.stroke([0, .02, .052], [0, .02, .004], .026, .018, taijiLight, 12);
    g.stroke([0, .02, .049], [-.018, .02, .018], .009, .009, taijiLight, 8);
    g.stroke([-.018, .02, .018], [.018, .02, -.018], .009, .009, taijiLight, 8);
    g.stroke([.018, .02, -.018], [0, .02, -.052], .009, .009, taijiLight, 8);
    g.mesh(sigil, solid);
  }
  frame.body.add(sigil);

  // rest：浑圆桩（双臂微抱圆，太极起手式）
  function rest() {
    frame.pelvis.position.set(0, frame.hipY, 0); frame.pelvis.rotation.set(0, 0, 0);
    frame.body.rotation.set(.04, 0, 0);
    frame.head.rotation.set(.03, .04, 0);
    frame.armL.upper.rotation.set(.25, .12, -.2); frame.armL.elbow.rotation.set(-1.15, 0, -.1);
    frame.armR.upper.rotation.set(.25, -.12, .2); frame.armR.elbow.rotation.set(-1.15, 0, .1);
    frame.legL.thigh.rotation.set(-.02, .06, -.05); frame.legL.knee.rotation.set(.1, 0, 0);
    frame.legR.thigh.rotation.set(-.02, -.06, .06); frame.legR.knee.rotation.set(.1, 0, 0);
  }
  rest();
  const standingHeight = new THREE.Box3().setFromObject(root, true).max.y;
  root.scale.setScalar(scale);

  const poses = makePoses(frame, rest);

  return {
    root, materials: () => mats, headHeight: () => standingHeight * root.scale.y,
    setOpacity(o: number) { for (const m of mats) { m.transparent = o < 1; m.opacity = o; } },
    ...poses,
  };
}

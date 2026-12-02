import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { Humanoid, buildProp } from '../../../client/src/battle3d/rig.ts';

// GLTFExporter 在 Node 下需要 FileReader 完成 Blob 组装；本资产不含贴图。
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};

const FPS = 30;
const BODY_NODES = ['Hips', 'Torso', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR'];

function std(color, roughness = 0.62, metalness = 0.06, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function mesh(parent, name, geometry, material, position = [0, 0, 0], rotation = [0, 0, 0]) {
  const object = new THREE.Mesh(geometry, material);
  object.name = name;
  object.position.set(...position);
  object.rotation.set(...rotation);
  parent.add(object);
  return object;
}

/** 蜜蜂侠外观：黄黑条纹、背部半透明蜂翼、触角、右手尾刺。 */
export function decorateBee(h) {
  const black = std(0x2a2620, 0.55, 0.05);
  const gold = std(0xf0c040, 0.35, 0.35);
  // 蜜蜂侠：金色头壳 + 黑色头带，眼睛在黑色面部上更清晰。
  const head = h.root.getObjectByName('Head');
  const headShell = head?.children.find(child =>
    child instanceof THREE.Mesh && child.geometry instanceof THREE.SphereGeometry && child.geometry.parameters.radius === 0.22);
  if (headShell instanceof THREE.Mesh) {
    headShell.material = gold;
    h.mats.push(gold);
  }
  if (head) {
    mesh(head, 'BeeHeadBand', new THREE.CylinderGeometry(0.224, 0.224, 0.045, 16, 1, true), black,
      [0, 0.075, 0]);
  }
  for (const y of [0.14, 0.3, 0.42]) {
    const band = mesh(h.torso, `BeeStripe${y}`, new THREE.CylinderGeometry(0.218, 0.218, 0.045, 12, 1, true), black, [0, y, 0]);
    band.rotation.y = Math.PI / 12;
  }
  const wingMat = std(0xf2f6ff, 0.25, 0.1, {
    transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false,
  });
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.name = side < 0 ? 'WingL' : 'WingR';
    pivot.position.set(side * 0.14, 0.2, -0.02);
    h.back.add(pivot);
    // 双叶蜂翼：上大下小，向上外侧展开，正面也能读到半透明轮廓。
    const upper = mesh(pivot, `BeeWingUpper${side < 0 ? 'L' : 'R'}`,
      new THREE.SphereGeometry(1, 12, 8), wingMat,
      [side * 0.22, 0.1, -0.02], [-1.05, side * 0.15, side * 0.55]);
    upper.scale.set(0.27, 0.014, 0.15);
    const lower = mesh(pivot, `BeeWingLower${side < 0 ? 'L' : 'R'}`,
      new THREE.SphereGeometry(1, 10, 7), wingMat,
      [side * 0.14, 0.02, -0.01], [-0.95, side * 0.1, side * 0.45]);
    lower.scale.set(0.17, 0.012, 0.1);
    wings.push(pivot);
  }
  for (const side of [-1, 1]) {
    const antenna = mesh(h.headTop, `BeeAntenna${side < 0 ? 'L' : 'R'}`,
      new THREE.CylinderGeometry(0.008, 0.012, 0.2, 5), black,
      [side * 0.09, 0.12, 0.03], [0.25, 0, side * -0.32]);
    mesh(antenna, `BeeAntennaTip${side < 0 ? 'L' : 'R'}`,
      new THREE.SphereGeometry(0.025, 6, 6), gold, [0, 0.11, 0]);
  }
  const spike = mesh(h.handR, 'BeeStinger', new THREE.ConeGeometry(0.045, 0.32, 8), gold,
    [0, 0, 0.14], [Math.PI / 2, 0, 0]);
  spike.scale.set(1, 1, 0.9);
  return wings;
}

/** 麦克雷体型重塑：宽肩窄腰、瘦长四肢的西部牛仔剪影，避免圆润/梨形。 */
function roundMcreeBody(h) {
  for (const child of h.torso.children) {
    if (!(child instanceof THREE.Mesh) || !(child.geometry instanceof THREE.BoxGeometry)) continue;
    const p = child.geometry.parameters;
    if (p.width === 0.42 && p.height === 0.5) {
      // 胸廓：上宽下窄的倒三角，前后压薄；不再用接近桶形的圆截面。
      const g = new THREE.CylinderGeometry(0.195, 0.145, 0.52, 14, 1, false);
      g.scale(1, 1, 0.64);
      child.geometry = g;
      child.name = 'McreeChestRound';
    } else if (p.width === 0.4 && p.height === 0.09) {
      // 腰带收进胸廓下缘，形成窄腰；旧版腰带比胸还宽，是“胖”的主要来源。
      const g = new THREE.CylinderGeometry(0.17, 0.175, 0.085, 14, 1, false);
      g.scale(1, 1, 0.7);
      child.geometry = g;
      child.name = 'McreeBeltRound';
    } else if (p.width === 0.16 && p.height === 0.14) {
      const g = new THREE.CapsuleGeometry(0.082, 0.12, 4, 9);
      g.scale(1.0, 1.0, 0.82);
      child.geometry = g;
      child.position.y = 0.44;
      child.material = h.mats[3];
      child.name = child.position.x < 0 ? 'McreeShoulderRoundL' : 'McreeShoulderRoundR';
      // 左肩由机械护甲替代；右肩保留深色皮袖，避免两侧红色圆球。
      child.visible = false;
    }
  }
  // 长腿是牛仔剪影的关键：腿加长、变细，髋距收窄。
  for (const limb of [h.legL, h.legR]) {
    const g = new THREE.CylinderGeometry(0.074, 0.064, 0.56, 12);
    g.translate(0, -0.28, 0);
    limb.mesh.geometry = g;
    limb.pivot.position.x = limb === h.legL ? -0.105 : 0.105;
  }
  // 手臂收细并略微内收，避免和 serape 一起形成横向体积。
  for (const arm of [h.armL, h.armR]) {
    const g = new THREE.CylinderGeometry(0.052, 0.047, 0.48, 12);
    g.translate(0, -0.24, 0);
    arm.mesh.geometry = g;
  }
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.082, 0.12, 10), h.mats[2]);
  neck.name = 'McreeNeck';
  neck.position.y = 0.51;
  h.torso.add(neck);
  // Humanoid 的默认“帽兜/发块”是方盒；牛仔帽下会露出黄色方顶，直接隐藏。
  const head = h.root.getObjectByName('Head');
  if (head) {
    head.scale.set(0.86, 1.0, 0.86);
    for (const child of head.children) {
      if (child instanceof THREE.Mesh && child.geometry instanceof THREE.BoxGeometry
        && child.geometry.parameters.width === 0.34 && child.geometry.parameters.height === 0.12) {
        child.visible = false;
      }
    }
  }
  // 左肩机械护甲：只留一侧，形成不对称剪影；右肩让 serape 自然垂落。
  for (const [name, x, rz] of [['ArmL', -0.252, 0.08], ['ArmR', 0.252, -0.08]]) {
    const arm = h.root.getObjectByName(name);
    if (arm) {
      arm.position.x = x;
      arm.rotation.z = rz;
    }
  }
  const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.103, 10, 8), h.mats[3]);
  pauldron.name = 'McreeLeftPauldron';
  pauldron.position.set(-0.218, 0.44, 0);
  pauldron.scale.set(1.05, 0.58, 0.88);
  h.torso.add(pauldron);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.01, 6, 16), h.mats[1]);
  rim.name = 'McreeLeftPauldronRim';
  rim.position.set(-0.218, 0.44, 0);
  rim.rotation.x = Math.PI / 2;
  rim.scale.set(1.05, 0.58, 1);
  h.torso.add(rim);
}

/** 麦克雷外观：西部牛仔——宽檐帽、serape 披风、子弹带、枪套、皮靴马刺、机械左臂、雪茄、左轮。 */
export function decorateMcree(h) {
  roundMcreeBody(h);
  const leather = std(0x4a2e1c, 0.84, 0.03);
  const leatherDark = std(0x2f1d13, 0.9, 0.02);
  const red = std(0x8f2f27, 0.72, 0.04, { side: THREE.DoubleSide });
  const redDark = std(0x5e1d1a, 0.8, 0.03);
  const gold = std(0xd8b04a, 0.34, 0.55);
  const brass = std(0xb58a3a, 0.4, 0.5);
  const silver = std(0x9aa2a8, 0.28, 0.7);
  const iron = std(0x4d5258, 0.42, 0.75);
  const black = std(0x1c1814, 0.9, 0.02);
  const beard = std(0x2b211a, 0.95, 0);
  const ember = new THREE.MeshStandardMaterial({ color: 0xff7a1f, emissive: 0xff4a00, emissiveIntensity: 1.4, roughness: 0.4 });

  // ── 帽子：宽檐、卷边、帽冠折痕、银扣 ──
  const hat = new THREE.Group();
  hat.name = 'CowboyHat';
  hat.position.y = -0.015;
  hat.rotation.x = -0.24;
  h.headTop.add(hat);
  mesh(hat, 'CowboyHatBrim', new THREE.CylinderGeometry(0.365, 0.345, 0.035, 20), leather, [0, 0, 0]);
  const brimEdge = mesh(hat, 'CowboyHatBrimEdge', new THREE.TorusGeometry(0.35, 0.014, 6, 24), leatherDark, [0, 0.008, 0]);
  brimEdge.rotation.x = Math.PI / 2;
  for (const side of [-1, 1]) {
    mesh(hat, `CowboyHatCurl${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.15, 0.025, 0.1), leather,
      [side * 0.22, 0.02, 0], [0, 0, side * 0.22]);
  }
  mesh(hat, 'CowboyHatCrown', new THREE.CylinderGeometry(0.145, 0.195, 0.22, 12), leather, [0, 0.125, 0]);
  mesh(hat, 'CowboyHatCrease', new THREE.BoxGeometry(0.022, 0.018, 0.19), leatherDark, [0, 0.238, 0]);
  mesh(hat, 'CowboyHatBand', new THREE.CylinderGeometry(0.162, 0.162, 0.045, 12, 1, true), gold, [0, 0.055, 0]);
  mesh(hat, 'CowboyHatConcho', new THREE.CylinderGeometry(0.03, 0.03, 0.014, 8), silver,
    [0, 0.062, 0.158], [Math.PI / 2, 0, 0]);

  // ── 领巾：红布 + 结 + 两条下垂布尾 ──
  mesh(h.torso, 'McreeBandana', new THREE.CylinderGeometry(0.13, 0.17, 0.1, 8, 1, true), redDark, [0, 0.43, 0.01]);
  mesh(h.torso, 'McreeBandanaKnot', new THREE.SphereGeometry(0.055, 6, 6), redDark, [0, 0.37, 0.14]);
  mesh(h.torso, 'McreeBandanaTailL', new THREE.BoxGeometry(0.07, 0.16, 0.018), red, [-0.045, 0.28, 0.155], [0, 0, -0.28]);
  mesh(h.torso, 'McreeBandanaTailR', new THREE.BoxGeometry(0.06, 0.13, 0.018), red, [0.04, 0.3, 0.15], [0, 0, 0.22]);

  // ── serape 披风：四角下垂 + 金色/黑色织带，避免圆筒裙感 ──
  const poncho = mesh(h.torso, 'McreePoncho', new THREE.CylinderGeometry(0.205, 0.255, 0.27, 8, 1, true), red,
    [0, 0.315, 0], [0, Math.PI / 8, 0]);
  poncho.scale.z = 0.76;
  for (const [y, color, height, name] of [
    [0.20, black, 0.04, 'McreeSerapeStripeBlack'],
    [0.24, gold, 0.028, 'McreeSerapeStripeGold'],
    [0.435, gold, 0.022, 'McreeSerapeCollarTrim'],
  ]) {
    const radius = y === 0.20 ? 0.252 : y === 0.24 ? 0.242 : 0.207;
    const band = mesh(h.torso, name, new THREE.CylinderGeometry(radius, radius, height, 8, 1, true), color,
      [0, y, 0], [0, Math.PI / 8, 0]);
    band.scale.z = 0.76;
  }
  // 外套后摆：两片长下摆 + 金边，站立时有牛仔风衣轮廓
  for (const side of [-1, 1]) {
    mesh(h.torso, `McreeCoatTail${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.145, 0.5, 0.035), leatherDark,
      [side * 0.145, -0.11, -0.15], [0.04, side * 0.06, side * 0.035]);
    mesh(h.torso, `McreeCoatTailTrim${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.145, 0.035, 0.04), brass,
      [side * 0.145, -0.35, -0.145]);
  }
  // 外套领口
  mesh(h.torso, 'McreeCoatCollar', new THREE.BoxGeometry(0.30, 0.1, 0.08), leather, [0, 0.47, -0.06], [-0.18, 0, 0]);

  // ── 内搭马甲 / 衬衫 / 扣子 ──
  for (const side of [-1, 1]) {
    mesh(h.torso, `McreeVest${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.11, 0.32, 0.028), leather,
      [side * 0.1, 0.29, 0.152], [0, 0, side * 0.07]);
    for (let i = 0; i < 3; i++) {
      mesh(h.torso, `McreeVestStud${side < 0 ? 'L' : 'R'}${i}`, new THREE.SphereGeometry(0.014, 5, 5), gold,
        [side * 0.1, 0.17 + i * 0.085, 0.172]);
    }
  }

  // ── 枪带 / 弹链 / 银扣 ──
  mesh(h.torso, 'McreeGunBelt', new THREE.CylinderGeometry(0.228, 0.232, 0.095, 12, 1, true), leather, [0, 0.02, 0]);
  mesh(h.torso, 'McreeBuckle', new THREE.BoxGeometry(0.105, 0.085, 0.026), gold, [0, 0.02, 0.17]);
  mesh(h.torso, 'McreeBuckleInset', new THREE.BoxGeometry(0.055, 0.045, 0.02), leatherDark, [0, 0.02, 0.184]);
  for (let i = 0; i < 7; i++) {
    const x = -0.15 + i * 0.05;
    mesh(h.torso, `McreeBulletLoop${i}`, new THREE.BoxGeometry(0.038, 0.055, 0.025), leatherDark, [x, 0.015, 0.17]);
    mesh(h.torso, `McreeBullet${i}`, new THREE.CylinderGeometry(0.012, 0.012, 0.045, 6), brass, [x, 0.02, 0.19]);
  }
  // 斜挎弹链：从右肩到左腰，带 6 发子弹
  mesh(h.torso, 'McreeBandolier', new THREE.BoxGeometry(0.075, 0.5, 0.035), leatherDark, [0.01, 0.33, 0.245], [0, 0, 0.62]);
  for (let i = 0; i < 6; i++) {
    mesh(h.torso, `McreeBandolierBullet${i}`, new THREE.CylinderGeometry(0.013, 0.013, 0.04, 6), brass,
      [-0.073 + i * 0.039, 0.16 + i * 0.062, 0.268], [Math.PI / 2, 0, 0]);
  }

  // ── 右髋枪套 + 备用左轮握把 ──
  mesh(h.torso, 'McreeHolster', new THREE.BoxGeometry(0.095, 0.19, 0.075), leather, [0.245, -0.03, 0.035], [0, 0, -0.12]);
  mesh(h.torso, 'McreeHolsterFlap', new THREE.BoxGeometry(0.105, 0.07, 0.08), leatherDark, [0.245, 0.045, 0.04], [0, 0, -0.12]);
  mesh(h.torso, 'McreeHolsterStud', new THREE.SphereGeometry(0.024, 6, 6), gold, [0.245, 0.02, 0.082]);
  mesh(h.torso, 'McreeHolsterGrip', new THREE.BoxGeometry(0.035, 0.1, 0.035), std(0x5a3a24, 0.75, 0.02),
    [0.245, 0.11, 0.035], [0, 0, 0.28]);

  // ── 机械左臂：金属套筒 + 金色环 + 红色能量核 ──
  mesh(h.armL.pivot, 'McreeBionicSleeve', new THREE.CylinderGeometry(0.078, 0.07, 0.23, 8), iron, [0, -0.31, 0]);
  for (const y of [-0.22, -0.4]) {
    mesh(h.armL.pivot, `McreeBionicRing${y}`, new THREE.CylinderGeometry(0.082, 0.082, 0.025, 8), gold, [0, y, 0]);
  }
  mesh(h.armL.pivot, 'McreeBionicCore', new THREE.BoxGeometry(0.05, 0.06, 0.02), ember, [0, -0.31, 0.075]);
  // 手套 + 袖口
  for (const side of [-1, 1]) {
    const arm = side < 0 ? h.armL : h.armR;
    mesh(arm.pivot, `McreeGlove${side < 0 ? 'L' : 'R'}`, new THREE.SphereGeometry(0.082, 8, 8), leatherDark, [0, -0.48, 0.01]);
    mesh(arm.pivot, `McreeGloveCuff${side < 0 ? 'L' : 'R'}`, new THREE.CylinderGeometry(0.09, 0.09, 0.06, 8), gold, [0, -0.415, 0]);
  }

  // ── 皮靴 / 马刺 / 护腿 ──
  for (const side of [-1, 1]) {
    const leg = side < 0 ? h.legL : h.legR;
    mesh(leg.pivot, `McreeBootShaft${side < 0 ? 'L' : 'R'}`, new THREE.CylinderGeometry(0.078, 0.088, 0.25, 8), leather, [0, -0.37, 0]);
    mesh(leg.pivot, `McreeBootHeel${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.11, 0.055, 0.1), leatherDark, [0, -0.5, -0.045]);
    mesh(leg.pivot, `McreeChap${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.07, 0.3, 0.15), leatherDark,
      [side * 0.08, -0.25, 0]);
    const spur = mesh(leg.pivot, `McreeSpur${side < 0 ? 'L' : 'R'}`, new THREE.TorusGeometry(0.055, 0.009, 5, 12), silver,
      [0, -0.46, -0.1]);
    spur.rotation.x = Math.PI / 2;
    mesh(leg.pivot, `McreeSpurRowel${side < 0 ? 'L' : 'R'}`, new THREE.CylinderGeometry(0.026, 0.026, 0.012, 8), gold,
      [0, -0.46, -0.155], [Math.PI / 2, 0, 0]);
  }

  // ── 面部：络腮胡 / 胡须 / 鼻子 / 雪茄 / 鬓角 ──
  const head = h.root.getObjectByName('Head');
  if (head) {
    const beardMesh = mesh(head, 'McreeBeard', new THREE.SphereGeometry(0.125, 9, 7), beard, [0, -0.105, 0.195]);
    beardMesh.scale.set(1.05, 0.56, 0.42);
    const mustache = mesh(head, 'McreeMustache', new THREE.SphereGeometry(0.07, 8, 5), beard, [0, -0.028, 0.228]);
    mustache.scale.set(1.35, 0.28, 0.5);
    mesh(head, 'McreeNose', new THREE.SphereGeometry(0.035, 6, 5), std(0xd9a27e, 0.75, 0), [0, 0.0, 0.215]);
    for (const side of [-1, 1]) {
      const sideburn = mesh(head, `McreeSideburn${side < 0 ? 'L' : 'R'}`, new THREE.SphereGeometry(0.045, 6, 5), beard,
        [side * 0.19, -0.015, 0.13]);
      sideburn.scale.set(0.75, 1.35, 0.8);
    }
    mesh(head, 'McreeCigar', new THREE.CylinderGeometry(0.012, 0.014, 0.17, 5), std(0x6b3b1f, 0.85, 0),
      [0.12, -0.065, 0.23], [Math.PI / 2, 0, 0.15]);
    mesh(head, 'McreeCigarEmber', new THREE.SphereGeometry(0.018, 6, 6), ember, [0.12, -0.065, 0.318]);
    for (const side of [-1, 1]) {
      mesh(head, `McreeBrow${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.065, 0.018, 0.02), beard,
        [side * 0.075, 0.075, 0.205], [0, 0, side * -0.12]);
    }
  }

  // ── 右手左轮（更清晰的枪管 / 转轮 / 木柄 / 准星） ──
  const revolver = new THREE.Group();
  revolver.name = 'McreeRevolver';
  mesh(revolver, 'McreeRevolverBarrel', new THREE.CylinderGeometry(0.038, 0.038, 0.4, 10), silver, [0, 0.035, 0.2], [Math.PI / 2, 0, 0]);
  mesh(revolver, 'McreeRevolverUnderlug', new THREE.BoxGeometry(0.055, 0.04, 0.24), iron, [0, -0.005, 0.15]);
  mesh(revolver, 'McreeRevolverCylinder', new THREE.CylinderGeometry(0.068, 0.068, 0.11, 10), brass, [0, 0.025, 0.0], [Math.PI / 2, 0, 0]);
  mesh(revolver, 'McreeRevolverFrame', new THREE.BoxGeometry(0.06, 0.085, 0.18), iron, [0, 0.02, -0.01]);
  mesh(revolver, 'McreeRevolverGrip', new THREE.BoxGeometry(0.07, 0.22, 0.075), std(0x5a3a24, 0.72, 0.02),
    [0, -0.12, -0.07], [-0.3, 0, 0]);
  mesh(revolver, 'McreeRevolverHammer', new THREE.BoxGeometry(0.035, 0.055, 0.05), silver, [0, 0.075, -0.09], [0.35, 0, 0]);
  mesh(revolver, 'McreeRevolverSight', new THREE.BoxGeometry(0.012, 0.035, 0.02), gold, [0, 0.075, 0.36]);
  mesh(revolver, 'McreeRevolverLanyard', new THREE.TorusGeometry(0.035, 0.006, 5, 10), brass, [0, -0.22, -0.09]);
  h.handR.add(revolver);

  return [];
}

/** 神父头骨：八边截面叠出的低模长脸，前脸是平切面，避免圆球/土豆头。 */
function priestHeadGeometry() {
  const rings = [
    [0.195, 0.060, 0.050],
    [0.188, 0.125, 0.112],
    [0.164, 0.162, 0.140],
    [0.120, 0.179, 0.150],
    [0.070, 0.183, 0.152],
    [0.020, 0.181, 0.150],
    [-0.035, 0.173, 0.145],
    [-0.085, 0.156, 0.133],
    [-0.130, 0.129, 0.115],
    [-0.168, 0.094, 0.091],
    [-0.190, 0.050, 0.058],
  ];
  // 前后是平切面，左右保留两个斜切面：正面像一张有颧骨和下颌的脸，而不是圆球。
  const section = [
    [-0.55, 1], [0.55, 1], [1, 0.55], [1, -0.55],
    [0.55, -1], [-0.55, -1], [-1, -0.55], [-1, 0.55],
  ];
  const positions = [];
  const indices = [];
  for (const [y, rx, rz] of rings) {
    for (const [ux, uz] of section) positions.push(ux * rx, y, uz * rz);
  }
  const n = section.length;
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < n; j++) {
      const a = i * n + j;
      const b = i * n + (j + 1) % n;
      const c = (i + 1) * n + j;
      const d = (i + 1) * n + (j + 1) % n;
      indices.push(a, c, b, b, c, d);
    }
  }
  const top = positions.length / 3;
  positions.push(0, rings[0][0], 0);
  for (let j = 0; j < n; j++) indices.push(top, (j + 1) % n, j);
  const bottomRing = (rings.length - 1) * n;
  const bottom = positions.length / 3;
  positions.push(0, rings[rings.length - 1][0], 0);
  for (let j = 0; j < n; j++) indices.push(bottom, bottomRing + j, bottomRing + (j + 1) % n);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** 神父体型：瘦高、窄腰、长腿，脸与肩线都要更硬朗，不要圆头圆肩。 */
function priestBody(h) {
  for (const child of h.torso.children) {
    if (!(child instanceof THREE.Mesh) || !(child.geometry instanceof THREE.BoxGeometry)) continue;
    const p = child.geometry.parameters;
    if (p.width === 0.42 && p.height === 0.5) {
      const g = new THREE.CylinderGeometry(0.185, 0.142, 0.52, 10, 1, false);
      g.scale(1, 1, 0.62);
      child.geometry = g;
      child.name = 'PriestChest';
    } else if (p.width === 0.4 && p.height === 0.09) {
      const g = new THREE.CylinderGeometry(0.15, 0.16, 0.075, 10, 1, false);
      g.scale(1, 1, 0.68);
      child.geometry = g;
      child.material = h.mats[0];
      child.name = 'PriestWaist';
    } else if (p.width === 0.16 && p.height === 0.14) {
      child.visible = false;
    }
  }
  for (const limb of [h.legL, h.legR]) {
    const g = new THREE.CylinderGeometry(0.068, 0.058, 0.56, 8);
    g.translate(0, -0.28, 0);
    limb.mesh.geometry = g;
    limb.pivot.position.x = limb === h.legL ? -0.102 : 0.102;
  }
  for (const arm of [h.armL, h.armR]) {
    const g = new THREE.CylinderGeometry(0.047, 0.042, 0.48, 8);
    g.translate(0, -0.24, 0);
    arm.mesh.geometry = g;
  }
  const head = h.root.getObjectByName('Head');
  if (head) {
    for (const child of head.children) {
      if (child instanceof THREE.Mesh && child.geometry instanceof THREE.SphereGeometry
        && Math.abs(child.geometry.parameters.radius - 0.22) < 1e-6) {
        // 用 Lathe 做成长脸、窄下巴、颧骨微撑的骨相，保留低模切面但不做圆球。
        const g = priestHeadGeometry();
        const headSkin = std(0xd0a084, 0.84, 0, { flatShading: false, side: THREE.DoubleSide });
        h.mats.push(headSkin);
        child.geometry.dispose();
        child.geometry = g;
        child.material = headSkin;
        child.name = 'PriestHeadShell';
      } else if (child instanceof THREE.Mesh && child.geometry instanceof THREE.SphereGeometry
        && Math.abs(child.geometry.parameters.radius - 0.032) < 1e-6) {
        // 窄眼、薄眼：去掉默认的圆豆眼。
        child.scale.set(1.08, 0.55, 0.48);
        child.position.y = 0.035;
        child.position.z = 0.156;
        child.name = child.position.x < 0 ? 'PriestEyeL' : 'PriestEyeR';
      } else if (child instanceof THREE.Mesh && child.geometry instanceof THREE.BoxGeometry
        && child.geometry.parameters.width === 0.34 && child.geometry.parameters.height === 0.12) {
        child.visible = false;
      }
    }
  }
  // 脖颈做成八边形，并把头抬高到胸廓之上，避免白领盖住下巴。
  const headGroup = h.root.getObjectByName('Head');
  if (headGroup) headGroup.position.y = 0.70;
  mesh(h.torso, 'PriestNeck', new THREE.CylinderGeometry(0.070, 0.090, 0.10, 8), h.mats[2], [0, 0.460, 0]);
}
/** 神父外观：黑手党教父气质的牧师——黑长袍、宽檐礼帽、白领、金十字、红玫瑰、圣经与雪茄。 */
export function decoratePriest(h) {
  priestBody(h);
  const cassock = std(0x141414, 0.82, 0.03, { flatShading: true });
  const cassockSoft = std(0x242124, 0.78, 0.03, { flatShading: true });
  const burgundy = std(0x5a1f27, 0.68, 0.04);
  const burgundyDark = std(0x35131a, 0.8, 0.02);
  const white = std(0xe8e2d6, 0.48, 0.02);
  const gold = std(0xd8b04a, 0.3, 0.7);
  const goldBright = std(0xf2d37a, 0.22, 0.8);
  const silver = std(0x9aa2a8, 0.28, 0.7);
  const skin = h.mats[2];
  const skinShade = std(0xa77258, 0.86, 0);
  const hairGray = std(0x6b6259, 0.86, 0);
  const ember = new THREE.MeshStandardMaterial({ color: 0xff7a1f, emissive: 0xff4a00, emissiveIntensity: 1.2, roughness: 0.4 });
  const rose = std(0x8f1f2a, 0.58, 0.02, { flatShading: true });
  const roseDeep = std(0x58101a, 0.72, 0.01, { flatShading: true });
  const leaf = std(0x2f5a3a, 0.72, 0);

  // ── 及踝黑长袍：窄摆、八片裁片、前襟叠门与酒红滚边 ──
  const skirt = mesh(h.torso, 'PriestCassockSkirt', new THREE.CylinderGeometry(0.19, 0.238, 0.55, 8, 1, true), cassock,
    [0, -0.18, 0]);
  skirt.scale.z = 0.78;
  for (const side of [-1, 1]) {
    const panel = mesh(h.torso, `PriestCassockPanel${side < 0 ? 'L' : 'R'}`,
      new THREE.BoxGeometry(0.105, 0.47, 0.016), cassockSoft,
      [side * 0.05, -0.19, 0.145], [0.02, 0, side * 0.035]);
    panel.name = `PriestCassockPanel${side < 0 ? 'L' : 'R'}`;
    // 叠门内侧一道很细的酒红滚边，让黑裙有剪裁线而不是一整块圆筒。
    mesh(h.torso, `PriestCassockEdge${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.012, 0.46, 0.018), burgundy,
      [side * 0.006, -0.19, 0.154], [0.02, 0, side * 0.035]);
  }
  for (const side of [-1, 1]) {
    const tail = mesh(h.torso, `PriestCoatTail${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.12, 0.58, 0.032), burgundyDark,
      [side * 0.095, -0.2, -0.145], [0.035, 0, side * 0.02]);
    const trim = mesh(h.torso, `PriestCoatTailTrim${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.12, 0.025, 0.038), burgundy,
      [side * 0.095, -0.49, -0.14]);
    tail.scale.z = 0.9;
    trim.scale.z = 0.9;
  }
  mesh(h.torso, 'PriestCassockHem', new THREE.CylinderGeometry(0.239, 0.239, 0.026, 8, 1, true), burgundy,
    [0, -0.455, 0]).scale.z = 0.78;
  // 腰间绳带：教父式长袍的收腰点。
  const cincture = mesh(h.torso, 'PriestCincture', new THREE.TorusGeometry(0.158, 0.012, 4, 12), burgundy,
    [0, 0.035, 0], [Math.PI / 2, 0, 0]);
  cincture.scale.z = 0.74;
  mesh(h.torso, 'PriestCinctureKnot', new THREE.BoxGeometry(0.042, 0.058, 0.026), burgundyDark, [0.0, 0.02, 0.15]);
  for (const side of [-1, 1]) {
    mesh(h.torso, `PriestCinctureTail${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.016, 0.13, 0.015), burgundyDark,
      [side * 0.025, -0.055, 0.15], [0, 0, side * 0.22]);
  }

  for (const side of [-1, 1]) {
    mesh(h.torso, `PriestPocketFlap${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.065, 0.022, 0.016), burgundyDark,
      [side * 0.115, -0.02, 0.145], [0.02, 0, side * 0.05]);
  }

  // ── 肩线：六边形垫肩 + 薄肩章，取代原先两个圆球 ──
  const shoulderCape = mesh(h.torso, 'PriestShoulderCape', new THREE.CylinderGeometry(0.20, 0.248, 0.13, 8, 1, true), cassockSoft,
    [0, 0.40, 0]);
  shoulderCape.scale.z = 0.8;
  for (const side of [-1, 1]) {
    const pad = mesh(h.torso, `PriestShoulderPad${side < 0 ? 'L' : 'R'}`,
      new THREE.CylinderGeometry(0.064, 0.096, 0.075, 6), cassock,
      [side * 0.21, 0.435, 0], [0, 0, side * 0.08]);
    pad.scale.z = 1.35;
    mesh(h.torso, `PriestEpaulette${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.115, 0.018, 0.11), burgundy,
      [side * 0.21, 0.474, 0], [0, 0, side * 0.08]);
  }

  // ── 黑马甲 + 小面积白衬衫 / 黑翻领：白领只留在领口，不做整块白围兜 ──
  mesh(h.torso, 'PriestVestFront', new THREE.BoxGeometry(0.17, 0.28, 0.02), std(0x101010, 0.86, 0.02), [0, 0.285, 0.141]);
  mesh(h.torso, 'PriestShirtFront', new THREE.BoxGeometry(0.085, 0.13, 0.018), white, [0, 0.385, 0.15]);
  for (const y of [0.30, 0.24, 0.18]) {
    mesh(h.torso, `PriestVestButton${y}`, new THREE.SphereGeometry(0.008, 5, 4), gold, [0.055, y, 0.157]);
  }
  for (const side of [-1, 1]) {
    mesh(h.torso, `PriestLapel${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.05, 0.30, 0.022), cassockSoft,
      [side * 0.071, 0.29, 0.152], [0, 0, side * 0.14]);
    mesh(h.torso, `PriestLapelEdge${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.012, 0.30, 0.024), burgundy,
      [side * 0.047, 0.29, 0.158], [0, 0, side * 0.14]);
  }
  mesh(h.torso, 'PriestCollarBlack', new THREE.CylinderGeometry(0.15, 0.16, 0.075, 8, 1, true), cassock,
    [0, 0.475, 0]);
  mesh(h.torso, 'PriestCollarBand', new THREE.CylinderGeometry(0.142, 0.15, 0.07, 8, 1, true), white,
    [0, 0.482, 0]);
  mesh(h.torso, 'PriestCollar', new THREE.BoxGeometry(0.072, 0.11, 0.024), white, [0, 0.455, 0.153]);
  for (const side of [-1, 1]) {
    mesh(h.torso, `PriestCollarTab${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.052, 0.074, 0.02), white,
      [side * 0.025, 0.448, 0.16], [0, 0, side * 0.24]);
  }
  mesh(h.torso, 'PriestCollarStud', new THREE.SphereGeometry(0.009, 5, 4), gold, [0, 0.412, 0.168]);

  // ── 金十字：双层压边 + 红宝石，比一块平板更精细 ──
  mesh(h.torso, 'PriestCrossVertical', new THREE.BoxGeometry(0.046, 0.205, 0.026), gold, [0, 0.30, 0.202]);
  mesh(h.torso, 'PriestCrossHorizontal', new THREE.BoxGeometry(0.13, 0.042, 0.026), gold, [0, 0.337, 0.202]);
  mesh(h.torso, 'PriestCrossInsetV', new THREE.BoxGeometry(0.018, 0.16, 0.028), goldBright, [0, 0.30, 0.206]);
  mesh(h.torso, 'PriestCrossInsetH', new THREE.BoxGeometry(0.095, 0.016, 0.028), goldBright, [0, 0.337, 0.206]);
  mesh(h.torso, 'PriestCrossRuby', new THREE.DodecahedronGeometry(0.016, 0), burgundy, [0, 0.337, 0.218]);
  // 怀表链与胸前怀表。
  for (const [x, y] of [[0.045, 0.445], [0.07, 0.405], [0.095, 0.365]]) {
    mesh(h.torso, `PriestChainLink${y}`, new THREE.TorusGeometry(0.012, 0.0035, 5, 8), gold,
      [x, y, 0.185], [Math.PI / 2, 0, 0]);
  }
  const watch = mesh(h.torso, 'PriestPocketWatch', new THREE.CylinderGeometry(0.036, 0.036, 0.014, 10), gold,
    [0.11, 0.315, 0.18], [Math.PI / 2, 0, 0]);
  mesh(watch, 'PriestPocketWatchFace', new THREE.CylinderGeometry(0.028, 0.028, 0.004, 10), std(0xf1e7ca, 0.5, 0),
    [0, 0, 0.009], [Math.PI / 2, 0, 0]);
  mesh(watch, 'PriestPocketWatchHand', new THREE.BoxGeometry(0.003, 0.02, 0.002), std(0x2a2118, 0.8, 0),
    [0, 0.006, 0.013]);

  // ── 左胸红玫瑰：两层角面花瓣 + 花萼 + 叶 ──
  const roseGroup = new THREE.Group();
  roseGroup.name = 'PriestRose';
  roseGroup.position.set(-0.16, 0.36, 0.205);
  h.torso.add(roseGroup);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI * 2 / 6;
    const petal = mesh(roseGroup, `PriestRosePetal${i}`, new THREE.SphereGeometry(0.034, 5, 3), rose,
      [Math.cos(a) * 0.028, Math.sin(a) * 0.018, 0.008], [0, 0, a]);
    petal.scale.set(1.2, 0.66, 0.5);
  }
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI * 2 / 4 + 0.4;
    const petal = mesh(roseGroup, `PriestRoseInner${i}`, new THREE.SphereGeometry(0.024, 4, 3), roseDeep,
      [Math.cos(a) * 0.014, Math.sin(a) * 0.010, 0.026], [0, 0, a]);
    petal.scale.set(1.0, 0.62, 0.52);
  }
  mesh(roseGroup, 'PriestRoseHeart', new THREE.DodecahedronGeometry(0.016, 0), burgundyDark, [0, 0, 0.042]);
  mesh(roseGroup, 'PriestRoseLeaf', new THREE.ConeGeometry(0.028, 0.085, 4), leaf, [0.06, -0.05, 0.004], [0, 0.5, -1.0]);
  mesh(roseGroup, 'PriestRoseStem', new THREE.CylinderGeometry(0.005, 0.005, 0.08, 5), leaf, [0.038, -0.035, 0], [0.45, 0, -0.55]);

  // ── 宽檐 fedora：十二边帽檐、十边帽冠、帽带与帽针 ──
  const hat = new THREE.Group();
  hat.name = 'PriestFedora';
  hat.position.y = -0.055;
  hat.rotation.x = -0.06;
  h.headTop.add(hat);
  const brim = mesh(hat, 'PriestFedoraBrim', new THREE.CylinderGeometry(0.315, 0.30, 0.026, 12), cassock, [0, 0, 0]);
  brim.scale.z = 0.9;
  mesh(hat, 'PriestFedoraBrimEdge', new THREE.CylinderGeometry(0.316, 0.301, 0.008, 12, 1, true), burgundy, [0, -0.013, 0]).scale.z = 0.9;
  mesh(hat, 'PriestFedoraCrown', new THREE.CylinderGeometry(0.108, 0.172, 0.20, 10), cassock, [0, 0.115, 0]);
  for (const side of [-1, 1]) {
    mesh(hat, `PriestFedoraPinch${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.032, 0.095, 0.02), cassockSoft,
      [side * 0.075, 0.185, 0], [0, 0, side * 0.18]);
  }
  mesh(hat, 'PriestFedoraCrease', new THREE.BoxGeometry(0.018, 0.018, 0.17), cassockSoft, [0, 0.222, 0]);
  mesh(hat, 'PriestFedoraBand', new THREE.CylinderGeometry(0.158, 0.162, 0.045, 10, 1, true), burgundy, [0, 0.045, 0]);
  mesh(hat, 'PriestFedoraBuckle', new THREE.BoxGeometry(0.05, 0.045, 0.018), gold, [0, 0.045, 0.158]);
  mesh(hat, 'PriestHatPin', new THREE.BoxGeometry(0.055, 0.009, 0.009), goldBright, [0.18, 0.055, 0.09], [0, 0, -0.15]);

  // ── 脸：骨相长脸、窄下颌、鹰钩鼻、深眼窝、灰须与雪茄 ──
  const head = h.root.getObjectByName('Head');
  if (head) {
    for (const side of [-1, 1]) {
      mesh(head, `PriestBrow${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.050, 0.010, 0.014), hairGray,
        [side * 0.068, 0.060, 0.153], [0, 0, side * 0.08]);
      // 眉间川字纹，替代原先整块发亮的眼周护目镜。
      mesh(head, `PriestFurrow${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.007, 0.030, 0.008), skinShade,
        [side * 0.016, 0.092, 0.148], [0, 0, side * 0.18]);
      mesh(head, `PriestNasolabial${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.010, 0.070, 0.010), skinShade,
        [side * 0.052, -0.075, 0.142], [0, 0, side * 0.20]);
    }
    for (const side of [-1, 1]) {
      mesh(head, `PriestEyeGlint${side < 0 ? 'L' : 'R'}`, new THREE.SphereGeometry(0.0055, 5, 4),
        std(0xeadbc6, 0.35, 0), [side * 0.070, 0.048, 0.158]);
    }
    mesh(head, 'PriestNoseBridge', new THREE.BoxGeometry(0.022, 0.078, 0.022), skinShade, [0, 0.010, 0.150], [0.10, 0, 0]);
    const noseTip = mesh(head, 'PriestNose', new THREE.ConeGeometry(0.029, 0.070, 4), skinShade,
      [0, -0.014, 0.160], [Math.PI / 2, 0, 0]);
    noseTip.rotation.z = Math.PI / 4;
    for (const side of [-1, 1]) {
      mesh(head, `PriestNostril${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.011, 0.007, 0.008), std(0x5f4134, 0.9, 0),
        [side * 0.017, -0.036, 0.166]);
    }
    mesh(head, 'PriestLipLine', new THREE.BoxGeometry(0.048, 0.007, 0.010), std(0x6b4338, 0.85, 0), [0, -0.076, 0.147]);
    mesh(head, 'PriestLowerLip', new THREE.BoxGeometry(0.036, 0.011, 0.012), skinShade, [0, -0.088, 0.145]);
    for (const side of [-1, 1]) {
      mesh(head, `PriestMustache${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.048, 0.012, 0.014), hairGray,
        [side * 0.023, -0.038, 0.152], [0, 0, side * 0.16]);
    }
    const goatee = mesh(head, 'PriestGoatee', new THREE.ConeGeometry(0.028, 0.075, 5), hairGray,
      [0, -0.145, 0.110], [0.12, 0, 0]);
    goatee.rotation.z = Math.PI;
    mesh(head, 'PriestGoateeTip', new THREE.ConeGeometry(0.015, 0.038, 5), std(0x3e3934, 0.88, 0),
      [0, -0.185, 0.103], [0.12, 0, 0]).rotation.z = Math.PI;
    mesh(head, 'PriestCheekScar', new THREE.BoxGeometry(0.008, 0.068, 0.007), std(0xb77a6a, 0.9, 0),
      [0.113, -0.050, 0.138], [0, 0, 0.18]);
    // 雪茄：细支、深褐、灰色烟灰，保留教父道具但不遮住嘴部。
    mesh(head, 'PriestCigar', new THREE.CylinderGeometry(0.008, 0.010, 0.14, 5), std(0x4b2a18, 0.9, 0),
      [0.064, -0.054, 0.152], [Math.PI / 2, 0, 0.12]);
    mesh(head, 'PriestCigarAsh', new THREE.CylinderGeometry(0.011, 0.011, 0.016, 5), std(0x8d8b82, 0.95, 0),
      [0.064, -0.054, 0.212], [Math.PI / 2, 0, 0.12]);
    mesh(head, 'PriestCigarEmber', new THREE.SphereGeometry(0.011, 5, 4), ember, [0.064, -0.054, 0.223]);
  }

  // ── 左手黑皮圣经：书脊、书页、金扣与酒红书签带 ──
  const bible = new THREE.Group();
  bible.name = 'PriestBible';
  h.armL.pivot.add(bible);
  bible.position.set(0, -0.53, 0.07);
  bible.rotation.set(0.08, -0.12, 0.12);
  mesh(bible, 'PriestBibleCover', new THREE.BoxGeometry(0.13, 0.18, 0.045), std(0x1f1a17, 0.82, 0.02));
  mesh(bible, 'PriestBiblePages', new THREE.BoxGeometry(0.105, 0.155, 0.032), std(0xe1d7c5, 0.7, 0), [0.012, 0, 0.028]);
  for (const y of [-0.06, -0.02, 0.02, 0.06]) {
    mesh(bible, `PriestBiblePageLine${y}`, new THREE.BoxGeometry(0.008, 0.006, 0.034), std(0xb8ab92, 0.9, 0),
      [0.062, y, 0.029]);
  }
  mesh(bible, 'PriestBibleSpine', new THREE.BoxGeometry(0.014, 0.18, 0.05), burgundyDark, [-0.064, 0, 0]);
  mesh(bible, 'PriestBibleClasp', new THREE.BoxGeometry(0.016, 0.16, 0.012), gold, [0.062, 0, 0.05]);
  mesh(bible, 'PriestBibleRibbon', new THREE.BoxGeometry(0.018, 0.195, 0.008), burgundy, [0.022, -0.02, 0.052]);
  mesh(bible, 'PriestBibleCrossV', new THREE.BoxGeometry(0.018, 0.09, 0.012), gold, [-0.012, 0.01, 0.05]);
  mesh(bible, 'PriestBibleCrossH', new THREE.BoxGeometry(0.055, 0.018, 0.012), gold, [-0.012, 0.025, 0.05]);

  // ── 右手金图章戒指 + 袖口 ──
  for (const arm of [h.armL, h.armR]) {
    mesh(arm.pivot, 'PriestCuff', new THREE.CylinderGeometry(0.052, 0.057, 0.03, 8), cassock, [0, -0.435, 0]);
    mesh(arm.pivot, 'PriestCuffButton', new THREE.SphereGeometry(0.008, 5, 4), gold, [0, -0.432, 0.055]);
  }
  const ring = mesh(h.handR, 'PriestSignetRing', new THREE.TorusGeometry(0.022, 0.006, 5, 10), gold, [0.02, -0.02, 0.02], [Math.PI / 2, 0, 0]);
  mesh(h.handR, 'PriestSignetFace', new THREE.BoxGeometry(0.028, 0.012, 0.022), goldBright, [0.02, -0.02, 0.038]);

  // ── 右手银头手杖：多面银球、金属箍、六边杖身 ──
  const cane = new THREE.Group();
  cane.name = 'PriestCane';
  h.handR.add(cane);
  cane.position.set(0.055, -0.02, 0.045);
  mesh(cane, 'PriestCaneShaft', new THREE.CylinderGeometry(0.011, 0.015, 0.46, 6), std(0x1b1713, 0.78, 0.05), [0, -0.23, 0]);
  mesh(cane, 'PriestCaneCollar', new THREE.CylinderGeometry(0.017, 0.017, 0.022, 6), gold, [0, -0.035, 0]);
  mesh(cane, 'PriestCaneFerrule', new THREE.CylinderGeometry(0.018, 0.014, 0.045, 6), silver, [0, -0.46, 0]);
  mesh(cane, 'PriestCaneKnob', new THREE.DodecahedronGeometry(0.034, 0), silver, [0, 0.012, 0]);
  mesh(cane, 'PriestCaneKnobInset', new THREE.DodecahedronGeometry(0.019, 0), gold, [0, 0.012, 0.022]);

  // 让所有装饰件都能被场景淡入淡出（GLB 运行时按材质统一处理）。
  h.mats.push(cassock, cassockSoft, burgundy, burgundyDark, white, gold, goldBright, silver, skinShade, hairGray, ember, rose, roseDeep, leaf);
  return [];
}
function applyPose(h, id, clip, t) {
  if (clip === 'idle') return h.idle(t);
  if (clip === 'walk') return h.walk(t);
  if (clip === 'attack') return id === 'bee-hero' ? h.attackSting(t) : h.attackShoot(t);
  if (clip === 'cast') return h.cast(t);
  if (clip === 'flinch') return h.flinch(t);
  if (clip === 'dead') return h.dead(t);
  if (clip === 'revive') return h.reviveRise(t);
  if (clip === 'victory') return h.cheer(t);
  if (clip === 'reload') return h.reload(t);
  if (clip === 'roll') return h.roll(t);
  if (clip === 'heal') return h.healBullet(t);
  if (clip === 'highNoon') return h.highNoon(t);
  if (clip === 'crouch') return h.crouch(t);
  return h.idle(t);
}

function wingFlap(clip, t, progress) {
  if (clip === 'attack') return Math.sin(progress * Math.PI * 10) * 0.5;
  if (clip === 'cast') return Math.sin(t * 8) * 0.36;
  if (clip === 'idle') return Math.sin(t * 7) * 0.12;
  if (clip === 'walk') return Math.sin(t * 9) * 0.18;
  return 0;
}

function bakeClip(h, id, clip, duration, progress, wings) {
  const frames = Math.max(2, Math.round(duration * FPS));
  const times = [];
  const values = new Map([...BODY_NODES, ...(wings.length ? ['WingL', 'WingR'] : [])]
    .map(name => [name, { position: [], quaternion: [] }]));
  const previous = new Map();
  for (let frame = 0; frame <= frames; frame++) {
    const ratio = frame / frames;
    const t = progress ? ratio : ratio * duration;
    h.resetPose();
    applyPose(h, id, clip, t);
    if (wings.length) {
      const flap = wingFlap(clip, t, ratio);
      for (const wing of wings) {
        const sign = wing.name === 'WingL' ? 1 : -1;
        wing.rotation.y = sign * (0.18 + flap);
        wing.rotation.z = sign * -0.12;
      }
    }
    times.push(ratio * duration);
    for (const [name, tracks] of values) {
      const node = h.root.getObjectByName(name);
      if (!node) continue;
      tracks.position.push(node.position.x, node.position.y, node.position.z);
      const q = node.quaternion.clone();
      const last = previous.get(name);
      if (last && last.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      previous.set(name, q);
      tracks.quaternion.push(q.x, q.y, q.z, q.w);
    }
  }
  const tracks = [];
  for (const [name, data] of values) {
    tracks.push(new THREE.VectorKeyframeTrack(`${name}.position`, times, data.position));
    tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, data.quaternion));
  }
  return new THREE.AnimationClip(clip, duration, tracks).optimize();
}

/** 生成一个角色的 GLB：程序化人形 + 外观件 + 烘焙动作。 */
export async function buildCharacterGlb({ id, rootName, colors, decorate, clips, out }) {
  const h = new Humanoid(colors);
  h.root.name = rootName;
  const wings = decorate ? decorate(h) : [];
  const baked = clips.map(({ name, duration, progress = true }) =>
    bakeClip(h, id, name, duration, progress, wings));
  // 静态场景保持与 idle 第 0 帧一致的站姿，运行时 mixer 接管后从 rest 过渡。
  h.resetPose();
  const data = await new GLTFExporter().parseAsync(h.root, {
    binary: true, animations: baked, trs: true,
  });
  const bytes = Buffer.from(data);
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, bytes);
  console.log(`${id}.glb · ${bytes.byteLength} bytes · ${baked.length} clips`);
  return { bytes: bytes.byteLength, clips: baked.map(c => ({ name: c.name, duration: c.duration })) };
}

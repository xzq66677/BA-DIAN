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

/** 神父体型：瘦高、窄腰、长腿，黑长袍下的压迫感。 */
function priestBody(h) {
  for (const child of h.torso.children) {
    if (!(child instanceof THREE.Mesh) || !(child.geometry instanceof THREE.BoxGeometry)) continue;
    const p = child.geometry.parameters;
    if (p.width === 0.42 && p.height === 0.5) {
      const g = new THREE.CylinderGeometry(0.19, 0.155, 0.52, 14, 1, false);
      g.scale(1, 1, 0.64);
      child.geometry = g;
      child.name = 'PriestChest';
    } else if (p.width === 0.4 && p.height === 0.09) {
      const g = new THREE.CylinderGeometry(0.16, 0.17, 0.08, 14, 1, false);
      g.scale(1, 1, 0.7);
      child.geometry = g;
      child.material = h.mats[0];
      child.name = 'PriestWaist';
    } else if (p.width === 0.16 && p.height === 0.14) {
      child.visible = false;
    }
  }
  for (const limb of [h.legL, h.legR]) {
    const g = new THREE.CylinderGeometry(0.075, 0.065, 0.56, 12);
    g.translate(0, -0.28, 0);
    limb.mesh.geometry = g;
    limb.pivot.position.x = limb === h.legL ? -0.105 : 0.105;
  }
  for (const arm of [h.armL, h.armR]) {
    const g = new THREE.CylinderGeometry(0.052, 0.047, 0.48, 12);
    g.translate(0, -0.24, 0);
    arm.mesh.geometry = g;
  }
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
}

/** 神父外观：黑手党教父气质的牧师——黑长袍、宽檐礼帽、白领、金十字、红玫瑰、圣经与雪茄。 */
export function decoratePriest(h) {
  priestBody(h);
  const cassock = std(0x151515, 0.8, 0.03);
  const cassockSoft = std(0x242124, 0.76, 0.03);
  const burgundy = std(0x5a1f27, 0.68, 0.04);
  const burgundyDark = std(0x3d151b, 0.78, 0.02);
  const white = std(0xe8e2d6, 0.5, 0.02);
  const gold = std(0xd8b04a, 0.32, 0.65);
  const silver = std(0x9aa2a8, 0.28, 0.7);
  const skin = h.mats[2];
  const hairGray = std(0x7a746c, 0.82, 0);
  const ember = new THREE.MeshStandardMaterial({ color: 0xff7a1f, emissive: 0xff4a00, emissiveIntensity: 1.2, roughness: 0.4 });
  const rose = std(0x8f1f2a, 0.6, 0.02);

  // ── 及踝黑长袍：前开衩、酒红滚边、背后双燕尾 ──
  const skirt = mesh(h.torso, 'PriestCassockSkirt', new THREE.CylinderGeometry(0.205, 0.285, 0.54, 10, 1, true), cassock,
    [0, -0.18, 0]);
  skirt.scale.z = 0.82;
  for (const side of [-1, 1]) {
    const tail = mesh(h.torso, `PriestCoatTail${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.15, 0.58, 0.035), burgundyDark,
      [side * 0.105, -0.2, -0.145], [0.035, 0, side * 0.02]);
    const trim = mesh(h.torso, `PriestCoatTailTrim${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.15, 0.028, 0.04), burgundy,
      [side * 0.105, -0.49, -0.14]);
    tail.scale.z = 0.9;
    trim.scale.z = 0.9;
  }
  mesh(h.torso, 'PriestCassockHem', new THREE.CylinderGeometry(0.286, 0.286, 0.028, 10, 1, true), burgundy,
    [0, -0.455, 0]).scale.z = 0.82;
  // 前襟：一条窄酒红滚边，避免整块黑裙没有层次。
  mesh(h.torso, 'PriestCassockFrontTrim', new THREE.BoxGeometry(0.018, 0.47, 0.018), burgundy,
    [0, -0.18, 0.235], [0.02, 0, 0]);
  // 肩部短披肩：教父式黑大衣的肩线。
  const shoulderCape = mesh(h.torso, 'PriestShoulderCape', new THREE.CylinderGeometry(0.20, 0.265, 0.14, 10, 1, true), cassockSoft,
    [0, 0.395, 0]);
  shoulderCape.scale.z = 0.8;
  for (const side of [-1, 1]) {
    mesh(h.torso, `PriestShoulderPad${side < 0 ? 'L' : 'R'}`, new THREE.SphereGeometry(0.10, 9, 7), cassock,
      [side * 0.215, 0.435, 0], [0, 0, side * 0.08]).scale.set(1.08, 0.58, 0.86);
  }
  // 白衬衫与教父式翻领：在白领下方留出 V 形层次。
  mesh(h.torso, 'PriestShirtFront', new THREE.BoxGeometry(0.11, 0.28, 0.018), white, [0, 0.28, 0.145]);
  for (const side of [-1, 1]) {
    mesh(h.torso, `PriestLapel${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.045, 0.34, 0.024), cassockSoft,
      [side * 0.075, 0.28, 0.158], [0, 0, side * 0.16]);
  }

  // ── 白领 + 金十字 + 怀表链 ──
  mesh(h.torso, 'PriestCollarBand', new THREE.CylinderGeometry(0.148, 0.158, 0.085, 10, 1, true), white,
    [0, 0.475, 0]);
  mesh(h.torso, 'PriestCollar', new THREE.BoxGeometry(0.075, 0.12, 0.024), white,
    [0, 0.455, 0.155]);
  for (const y of [0.54, 0.50, 0.46]) {
    mesh(h.torso, `PriestChainLink${y}`, new THREE.TorusGeometry(0.012, 0.0035, 5, 8), gold,
      [0, y, 0.19], [Math.PI / 2, 0, 0]);
  }
  mesh(h.torso, 'PriestCrossVertical', new THREE.BoxGeometry(0.04, 0.19, 0.024), gold, [0, 0.30, 0.205]);
  mesh(h.torso, 'PriestCrossHorizontal', new THREE.BoxGeometry(0.115, 0.038, 0.024), gold, [0, 0.335, 0.205]);
  mesh(h.torso, 'PriestCrossGlow', new THREE.BoxGeometry(0.016, 0.13, 0.026), std(0xf4db8a, 0.2, 0.8),
    [0, 0.30, 0.22]);

  // ── 左胸红玫瑰：五瓣 + 深色花心 + 绿叶 ──
  const roseGroup = new THREE.Group();
  roseGroup.name = 'PriestRose';
  roseGroup.position.set(-0.17, 0.37, 0.245);
  h.torso.add(roseGroup);
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 2 / 5;
    const petal = mesh(roseGroup, `PriestRosePetal${i}`, new THREE.SphereGeometry(0.038, 7, 5), rose,
      [Math.cos(a) * 0.025, Math.sin(a) * 0.018, 0.015]);
    petal.scale.set(1.15, 0.72, 0.5);
  }
  mesh(roseGroup, 'PriestRoseHeart', new THREE.SphereGeometry(0.018, 6, 5), burgundyDark, [0, 0, 0.03]);
  mesh(roseGroup, 'PriestRoseLeaf', new THREE.BoxGeometry(0.055, 0.012, 0.018), std(0x2f5a3a, 0.72, 0), [0.052, -0.045, 0.005], [0, -0.35, -0.25]);

  // ── 宽檐礼帽：教父式 fedora，酒红帽带 + 银扣 ──
  const hat = new THREE.Group();
  hat.name = 'PriestFedora';
  hat.position.y = -0.005;
  hat.rotation.x = -0.08;
  h.headTop.add(hat);
  mesh(hat, 'PriestFedoraBrim', new THREE.CylinderGeometry(0.335, 0.32, 0.03, 20), cassock, [0, 0, 0]).scale.z = 0.94;
  mesh(hat, 'PriestFedoraCrown', new THREE.CylinderGeometry(0.135, 0.185, 0.23, 14), cassock, [0, 0.125, 0]);
  mesh(hat, 'PriestFedoraCrease', new THREE.BoxGeometry(0.018, 0.018, 0.19), cassockSoft, [0, 0.238, 0]);
  mesh(hat, 'PriestFedoraBand', new THREE.CylinderGeometry(0.155, 0.155, 0.045, 14, 1, true), burgundy, [0, 0.045, 0]);
  mesh(hat, 'PriestFedoraBuckle', new THREE.BoxGeometry(0.05, 0.045, 0.018), gold, [0, 0.045, 0.158]);

  // ── 脸：灰白鬓角/八字胡/短须，保留“老教父”的年龄感 ──
  const head = h.root.getObjectByName('Head');
  if (head) {
    for (const side of [-1, 1]) {
      mesh(head, `PriestBrow${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.06, 0.014, 0.018), hairGray,
        [side * 0.07, 0.075, 0.205], [0, 0, side * -0.1]);
    }
    const mustache = mesh(head, 'PriestMustache', new THREE.BoxGeometry(0.10, 0.016, 0.02), hairGray, [0, -0.035, 0.215]);
    mustache.rotation.z = 0.02;
    for (const side of [-1, 1]) {
      mesh(head, `PriestCheek${side < 0 ? 'L' : 'R'}`, new THREE.SphereGeometry(0.045, 6, 5), std(0xc99c82, 0.8, 0),
        [side * 0.11, -0.04, 0.145]).scale.set(0.7, 1.0, 0.35);
      mesh(head, `PriestEyeSocket${side < 0 ? 'L' : 'R'}`, new THREE.SphereGeometry(0.045, 7, 5), std(0x7d5d4e, 0.9, 0),
        [side * 0.075, 0.035, 0.165]).scale.set(0.9, 0.68, 0.3);
      mesh(head, `PriestTemple${side < 0 ? 'L' : 'R'}`, new THREE.SphereGeometry(0.035, 6, 5), hairGray,
        [side * 0.165, -0.005, 0.13]).scale.set(0.55, 1.1, 0.45);
    }
    // 法令纹：让脸从圆润少年感变成有年岁的教父。
    for (const side of [-1, 1]) {
      mesh(head, `PriestNasolabial${side < 0 ? 'L' : 'R'}`, new THREE.BoxGeometry(0.012, 0.075, 0.012), std(0xb48670, 0.8, 0),
        [side * 0.052, -0.085, 0.205], [0, 0, side * 0.18]);
    }
    mesh(head, 'PriestGoatee', new THREE.SphereGeometry(0.035, 7, 5), hairGray, [0, -0.145, 0.185]).scale.set(0.9, 0.75, 0.45);
    mesh(head, 'PriestCheekScar', new THREE.BoxGeometry(0.012, 0.075, 0.01), std(0xb77a6a, 0.85, 0),
      [0.125, -0.06, 0.19], [0, 0, 0.18]);
    mesh(head, 'PriestNose', new THREE.SphereGeometry(0.028, 6, 5), std(0xd9a27e, 0.72, 0), [0, 0.0, 0.215]);
    // 细雪茄：教父式道具，不抢白领的牧师识别。
    mesh(head, 'PriestCigar', new THREE.CylinderGeometry(0.009, 0.011, 0.15, 5), std(0x4b2a18, 0.9, 0),
      [0.07, -0.07, 0.22], [Math.PI / 2, 0, 0.12]);
    mesh(head, 'PriestCigarEmber', new THREE.SphereGeometry(0.013, 5, 5), ember, [0.07, -0.07, 0.295]);
  }

  // ── 左手黑皮圣经 + 金十字；右手金戒指 ──
  const bible = new THREE.Group();
  bible.name = 'PriestBible';
  h.armL.pivot.add(bible);
  bible.position.set(0, -0.53, 0.07);
  bible.rotation.set(0.08, -0.12, 0.12);
  mesh(bible, 'PriestBibleCover', new THREE.BoxGeometry(0.13, 0.18, 0.045), std(0x1f1a17, 0.78, 0.02));
  mesh(bible, 'PriestBiblePages', new THREE.BoxGeometry(0.105, 0.155, 0.032), std(0xe1d7c5, 0.7, 0), [0.012, 0, 0.028]);
  mesh(bible, 'PriestBibleCrossV', new THREE.BoxGeometry(0.018, 0.09, 0.012), gold, [-0.015, 0.01, 0.05]);
  mesh(bible, 'PriestBibleCrossH', new THREE.BoxGeometry(0.055, 0.018, 0.012), gold, [-0.015, 0.025, 0.05]);
  const ring = mesh(h.handR, 'PriestSignetRing', new THREE.TorusGeometry(0.022, 0.006, 5, 10), gold, [0.02, -0.02, 0.02], [Math.PI / 2, 0, 0]);

  // ── 右手银头手杖：教父式压迫感，同时给待机/行走一个抓握点 ──
  const cane = new THREE.Group();
  cane.name = 'PriestCane';
  h.handR.add(cane);
  cane.position.set(0.055, -0.02, 0.045);
  mesh(cane, 'PriestCaneShaft', new THREE.CylinderGeometry(0.012, 0.016, 0.46, 7), std(0x1b1713, 0.75, 0.05), [0, -0.23, 0]);
  mesh(cane, 'PriestCaneFerrule', new THREE.CylinderGeometry(0.018, 0.018, 0.04, 7), silver, [0, -0.46, 0]);
  mesh(cane, 'PriestCaneKnob', new THREE.SphereGeometry(0.032, 8, 6), silver, [0, 0.01, 0]);
  mesh(cane, 'PriestCaneBand', new THREE.CylinderGeometry(0.018, 0.018, 0.018, 7), gold, [0, -0.03, 0]);

  // 让所有装饰件都能被场景淡入淡出（GLB 运行时按材质统一处理）。
  h.mats.push(cassock, cassockSoft, burgundy, burgundyDark, white, gold, silver, hairGray, ember, rose);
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

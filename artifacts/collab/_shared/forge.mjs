/**
 * 角色 GLB 造型锻造台（三只重制角色专用）
 *
 * 这里不是 kit.ts 的“截面 loft 拼块”路线：所有零件先用 Three 的实体几何
 * （球/胶囊/圆角盒/旋转体/管/挤出布片）独立建模，再按关节合并为单网格。
 * 输出仍是顶点色 + 标准材质，GLB 烘焙与运行时合同不变。
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const v3 = (p = [0, 0, 0]) => new THREE.Vector3(p[0], p[1], p[2]);
const euler = (r = [0, 0, 0]) => new THREE.Euler(r[0], r[1], r[2]);
const color = (hex) => new THREE.Color(hex);

export class Part {
  constructor() { this.geos = []; }

  add(geo, tint, o = {}) {
    let g = geo.clone();
    g.deleteAttribute('uv');
    g.deleteAttribute('uv1');
    g.deleteAttribute('tangent');
    g.deleteAttribute('skinIndex');
    g.deleteAttribute('skinWeight');
    if (!g.attributes.normal) g.computeVertexNormals();
    if (g.index) g = g.toNonIndexed();
    const count = g.attributes.position.count;
    const c = color(tint);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const m = new THREE.Matrix4().compose(
      v3(o.pos), new THREE.Quaternion().setFromEuler(euler(o.rot)),
      v3(o.scale ?? [1, 1, 1]),
    );
    g.applyMatrix4(m);
    this.geos.push(g);
    return this;
  }

  get empty() { return this.geos.length === 0; }

  mesh(parent, material, name = 'forgeMesh') {
    if (!this.geos.length) return undefined;
    const merged = mergeGeometries(this.geos, false);
    if (!merged) throw new Error('forge merge failed');
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  // ── 基础实体 ──────────────────────────────────────────────
  sphere(tint, o = {}) {
    return this.add(new THREE.SphereGeometry(1, o.seg ?? 24, o.rings ?? 16), tint, {
      ...o, scale: [o.rx ?? o.r ?? 1, o.ry ?? o.r ?? 1, o.rz ?? o.r ?? 1],
    });
  }

  ellipsoid(tint, rx, ry, rz, o = {}) {
    return this.add(new THREE.SphereGeometry(1, o.seg ?? 24, o.rings ?? 16), tint, { ...o, scale: [rx, ry, rz] });
  }

  capsule(tint, radius, length, o = {}) {
    return this.add(new THREE.CapsuleGeometry(radius, length, o.capSeg ?? 8, o.seg ?? 18), tint, o);
  }

  cylinder(tint, rTop, rBottom, height, o = {}) {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, height, o.seg ?? 24, o.heightSeg ?? 1, o.open ?? false), tint, o);
  }

  cone(tint, radius, height, o = {}) {
    return this.add(new THREE.ConeGeometry(radius, height, o.seg ?? 24, o.heightSeg ?? 1, o.open ?? false), tint, o);
  }

  torus(tint, radius, tube, o = {}) {
    return this.add(new THREE.TorusGeometry(radius, tube, o.tubeSeg ?? 10, o.seg ?? 28, o.arc ?? Math.PI * 2), tint, o);
  }

  box(tint, w, h, d, o = {}) {
    const round = o.round ?? 0;
    const geo = round > 0 ? new RoundedBoxGeometry(w, h, d, o.roundSeg ?? 3, round) : new THREE.BoxGeometry(w, h, d);
    return this.add(geo, tint, o);
  }

  lathe(tint, points, o = {}) {
    const pts = points.map(([x, y]) => new THREE.Vector2(x, y));
    return this.add(new THREE.LatheGeometry(pts, o.seg ?? 28, o.phiStart ?? 0, o.phiLength ?? Math.PI * 2), tint, o);
  }

  /** 截面放样：每行 [cx, cy, cz, rx, rz]，自下而上；比球体叠罗汉更容易做出
   *  连续的下颌—颧骨—颅顶轮廓，平面着色后是低多边形的硬朗切面。 */
  loft(tint, sections, o = {}) {
    const sides = o.sides ?? 16, phase = o.phase ?? Math.PI / sides;
    const rows = sections.map(([x, y, z, rx, rz], row) => Array.from({ length: sides }, (_, i) => {
      const a = i * Math.PI * 2 / sides + phase;
      const p = [x + rx * Math.sin(a), y, z + rz * Math.cos(a)];
      o.shape?.(p, a, row);
      return p;
    }));
    const pos = [];
    const tri = (a, b, c) => pos.push(...a, ...b, ...c);
    for (let k = 1; k < rows.length; k++) for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides, lo = rows[k - 1], hi = rows[k];
      tri(lo[i], lo[j], hi[i]); tri(lo[j], hi[j], hi[i]);
    }
    for (const k of [0, rows.length - 1]) {
      const [x, y, z] = sections[k];
      for (let i = 0; i < sides; i++) {
        const a = rows[k][i], b = rows[k][(i + 1) % sides];
        tri([x, y, z], k ? a : b, k ? b : a);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return this.add(geo, tint, o);
  }

  /** 关节过渡用的软体积：从 y=0 的关节中心向 -Y 延伸，两端收圆。
   *  用旋转体而不是胶囊，能做出上臂/前臂、大腿/小腿的自然粗细变化。 */
  limb(tint, o = {}) {
    const length = o.length ?? .2, rTop = o.rTop ?? .06, rMid = o.rMid ?? rTop * .92;
    const rBottom = o.rBottom ?? rTop * .76, seg = o.seg ?? 24;
    const pts = [
      [0, .026], [rTop * .22, .025], [rTop * .45, .022], [rTop * .66, .016],
      [rTop * .84, .008], [rTop * .95, -.004], [rTop, -.018],
      [rTop * .985, -.14 * length], [rMid, -.44 * length], [rMid * .986, -.72 * length],
      [rBottom, -length + .018], [rBottom * .94, -length + .006],
      [rBottom * .78, -length - .004], [rBottom * .55, -length - .012],
      [rBottom * .30, -length - .017], [0, -length - .020],
    ];
    // 先把旋转体接缝焊掉再算法线，避免袖管上出现一圈圈木偶式的横向折痕
    let geo = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
    geo.deleteAttribute('normal');
    geo.deleteAttribute('uv');
    geo = mergeVertices(geo, 1e-5);
    geo.computeVertexNormals();
    return this.add(geo, tint, { pos: o.pos, rot: o.rot, scale: o.scale });
  }

  /** 关节球：略大于两侧截面，藏在袖/裤里吃掉折角。 */
  joint(tint, r, o = {}) {
    return this.ellipsoid(tint, o.rx ?? r, o.ry ?? r * (o.flat ?? .9), o.rz ?? r, {
      pos: o.pos, rot: o.rot, seg: o.seg ?? 20, rings: o.rings ?? 14,
    });
  }

  tube(tint, points, radius, o = {}) {
    const curve = new THREE.CatmullRomCurve3(points.map(v3), false, o.curveType ?? 'catmullrom', o.tension ?? 0.45);
    const geo = new THREE.TubeGeometry(curve, o.tubularSegments ?? 28, radius, o.radialSegments ?? 8, o.closed ?? false);
    return this.add(geo, tint, o);
  }

  extrude(tint, shape, depth, o = {}) {
    const bevel = o.bevel ?? 0.004;
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel,
      bevelSegments: o.bevelSegments ?? 2, steps: 1, curveSegments: o.curveSegments ?? 16,
    });
    if (o.center === false) geo.translate(0, 0, -depth / 2);
    else geo.center();
    return this.add(geo, tint, o);
  }

  /** 平面形状 -> 双层薄布片；shape 为 THREE.Shape，厚度沿 Z。 */
  cloth(tint, shape, thickness = 0.012, o = {}) {
    return this.extrude(tint, shape, thickness, { ...o, bevel: o.bevel ?? 0.003 });
  }

  /** 半圆/扇形薄片（帽檐、披风领、兜帽）。 */
  disc(tint, radius, o = {}) {
    return this.cylinder(tint, radius, radius, o.thickness ?? 0.012, { ...o, rot: o.rot ?? [Math.PI / 2, 0, 0] });
  }
}

export function makeShape(points) {
  const s = new THREE.Shape();
  points.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y));
  s.closePath();
  return s;
}

export function makeCurveShape(top, bottom) {
  const s = new THREE.Shape();
  s.moveTo(top[0][0], top[0][1]);
  for (let i = 1; i < top.length; i++) s.lineTo(top[i][0], top[i][1]);
  for (let i = bottom.length - 1; i >= 0; i--) s.lineTo(bottom[i][0], bottom[i][1]);
  s.closePath();
  return s;
}

/** 带掌心的手：手腕在 handPos，四指/拇指略微弯曲；fist=true 时收成握拳。
 *  比原来的三根小胶囊更容易读出“手”，也避免木偶式尖爪。 */
export function fingers(part, tint, handPos, side = 1, size = 1, o = {}) {
  const [x, y, z] = handPos;
  const fist = o.fist ?? false;
  const s = size;
  // 掌心：横向略宽、前后略薄
  part.ellipsoid(tint, .041 * s, .048 * s, .028 * s, { pos: [x, y - .006 * s, z], seg: 18, rings: 12 });
  // 拇指：从掌侧向前下方收
  part.capsule(tint, .012 * s, .034 * s, {
    pos: [x - side * .035 * s, y - .022 * s, z + .010 * s],
    rot: [.28, 0, side * .62], seg: 10, capSeg: 4,
  });
  // 四指：握拳时向前卷，张开时略弯
  for (let i = 0; i < 4; i++) {
    const spread = (i - 1.5) * .017 * s;
    const len = (fist ? .026 : .048) * s;
    part.capsule(tint, .0105 * s, len, {
      pos: [x + spread, y - (fist ? .043 : .060) * s, z + .006 * s],
      rot: [fist ? 1.12 : .18, 0, (i - 1.5) * .04],
      seg: 9, capSeg: 3,
    });
  }
}

/** 鞋：软鞋面 + 独立鞋底 + 鞋头包边；不同 style 给出布鞋/靴子/厚底球鞋的轮廓。 */
export function shoe(part, tint, soleTint, o = {}) {
  const { pos, rot = [0, 0, 0], w = .13, h = .085, d = .23, style = 'boot' } = o;
  const x = pos[0], y = pos[1], z = pos[2];
  const soleH = style === 'sneaker' ? .045 : style === 'cloth' ? .026 : .032;
  const upperH = style === 'sneaker' ? h * .92 : h;
  // 鞋面：前半部略低，脚背有弧度
  part.box(tint, w, upperH * .72, d * .74, {
    pos: [x, y + upperH * .30, z + d * .10], rot, round: .030, roundSeg: 3,
  });
  part.ellipsoid(tint, w * .48, upperH * .36, d * .30, {
    pos: [x, y + upperH * .24, z + d * .34], rot, seg: 18, rings: 12,
  });
  // 后跟包片
  part.box(tint, w * .94, upperH * .62, d * .18, {
    pos: [x, y + upperH * .35, z - d * .28], rot, round: .024, roundSeg: 2,
  });
  // 鞋底：前掌略宽，后跟独立
  part.box(soleTint, w * 1.08, soleH, d * 1.06, {
    pos: [x, y - h * .30, z + d * .06], rot, round: soleH * .45, roundSeg: 2,
  });
  part.box(soleTint, w * 1.00, soleH * .82, d * .28, {
    pos: [x, y - h * .28, z - d * .36], rot, round: soleH * .40, roundSeg: 2,
  });
  // 鞋头包边 / 鞋带
  part.box(soleTint, w * .88, .022, .055, {
    pos: [x, y + upperH * .18, z + d * .40], rot, round: .010, roundSeg: 2,
  });
  for (let i = 0; i < 3; i++) {
    part.box(soleTint, w * .36, .008, .014, {
      pos: [x, y + upperH * .50, z + d * (.12 + i * .10)], rot, round: .004, roundSeg: 1,
    });
  }
}

/** 在局部坐标系里把多个零件组合到一个关节。 */
export function attach(part, parent, material, name) {
  return part.mesh(parent, material, name);
}

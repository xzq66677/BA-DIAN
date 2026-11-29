// Deterministic floating-ruins GLB kit: node scripts/build-map-glb.mjs

import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(SCRIPT_DIR, '..');
const GLB_PATH = resolve(REPO, 'client/public/assets/maps/floating-ruins.glb');
const MANIFEST_PATH = resolve(REPO, 'artifacts/map-glb/manifest.json');
const VALIDATION_PATH = resolve(REPO, 'artifacts/map-glb/validation.json');

const ROLES = ['Stone', 'DarkStone', 'Bronze', 'Crystal', 'Cloth', 'Inlay', 'Ground'];
const ROOM_NAMES = ['room-0', 'room-1', 'room-2', 'room-3', 'room-4', 'room-5'];
const MODULE_NAMES = [...ROOM_NAMES, 'bridge', 'core-static', 'background'];
const EXPORT_POSITION_SCALE = 1000;
const TAU = Math.PI * 2;
const Y_UP = new THREE.Vector3(0, 1, 0);
// Node exposes Blob but not FileReader; GLTFExporter uses FileReader to assemble
// the final binary container. This tiny local adapter keeps the build Node-only.
class NodeFileReader {
  constructor() {
    this.result = null;
    this.onloadend = null;
    this.onerror = null;
  }

  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((result) => {
      this.result = result;
      this.onloadend?.();
    }).catch((error) => {
      this.error = error;
      this.onerror?.(error);
    });
  }
}
if (!globalThis.FileReader) globalThis.FileReader = NodeFileReader;

const AUTHOR = {
  roomRadius: 2.7,
  roomFloorTop: 1.22,
  openRadius: 2.03,
  bridgeWidth: 1.23,
  bridgeDeckTop: 0.635,
  bridgeCanonicalLength: 3.2,
  coreWrapperY: 0.46,
  coreDeckTop: 0.335,
  coreWorldDeckTop: 0.795,
  coreRadius: 2.65,
  backgroundIslandCount: 8,
};

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function range(random, min, max) {
  return min + (max - min) * random();
}

function vec(x, y, z) {
  return new THREE.Vector3(x, y, z);
}

function matrixFor(position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
  const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation));
  return new THREE.Matrix4().compose(vec(...position), quaternion, vec(...scale));
}

function bake(geometry, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
  geometry.applyMatrix4(matrixFor(position, rotation, scale));
  return geometry;
}

function polygonArea(points) {
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    area += current.x * next.z - next.x * current.z;
  }
  return area * 0.5;
}

function centroid(points) {
  const result = { x: 0, z: 0 };
  for (const point of points) {
    result.x += point.x / points.length;
    result.z += point.z / points.length;
  }
  return result;
}

function scalePolygon(points, factor) {
  const center = centroid(points);
  return points.map((point) => ({
    x: center.x + (point.x - center.x) * factor,
    z: center.z + (point.z - center.z) * factor,
  }));
}

function regularPolygon(radius, sides, rotation = 0) {
  return Array.from({ length: sides }, (_, index) => {
    const angle = rotation + (index / sides) * TAU;
    return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
  });
}

function chamferedRect(width, depth, chamfer) {
  const halfWidth = width / 2;
  const halfDepth = depth / 2;
  const cut = Math.min(chamfer, halfWidth * 0.45, halfDepth * 0.45);
  return [
    { x: -halfWidth + cut, z: -halfDepth },
    { x: halfWidth - cut, z: -halfDepth },
    { x: halfWidth, z: -halfDepth + cut },
    { x: halfWidth, z: halfDepth - cut },
    { x: halfWidth - cut, z: halfDepth },
    { x: -halfWidth + cut, z: halfDepth },
    { x: -halfWidth, z: halfDepth - cut },
    { x: -halfWidth, z: -halfDepth + cut },
  ];
}

function flatGeometry(vertices, faces) {
  const positions = [];
  const indices = [];
  for (const face of faces) {
    const base = positions.length / 3;
    for (const index of face) positions.push(...vertices[index]);
    if (face.length === 3) indices.push(base, base + 1, base + 2);
    else if (face.length === 4) indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else throw new Error('Only triangles and quads are supported by flatGeometry.');
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return mergeVertices(geometry, 1e-5);
}

function polygonTriangles(points, upward) {
  const contour = points.map((point) => new THREE.Vector2(point.x, point.z));
  return THREE.ShapeUtils.triangulateShape(contour, []).map((triangle) => {
    const [a, b, c] = triangle;
    const area = (points[b].x - points[a].x) * (points[c].z - points[a].z)
      - (points[c].x - points[a].x) * (points[b].z - points[a].z);
    const shouldSwap = upward ? area < 0 : area > 0;
    return shouldSwap ? [a, c, b] : [a, b, c];
  });
}

function loftPrism(rings, { top = true, bottom = true } = {}) {
  const sides = rings[0].points.length;
  const vertices = [];
  const faces = [];
  for (const ring of rings) {
    if (ring.points.length !== sides) throw new Error('loftPrism rings must have matching vertex counts.');
    for (const point of ring.points) vertices.push([point.x, ring.y, point.z]);
  }
  for (let ringIndex = 0; ringIndex < rings.length - 1; ringIndex += 1) {
    const lower = ringIndex * sides;
    const upper = (ringIndex + 1) * sides;
    for (let index = 0; index < sides; index += 1) {
      const next = (index + 1) % sides;
      faces.push(
        [lower + index, upper + next, lower + next],
        [lower + index, upper + index, upper + next],
      );
    }
  }
  if (bottom) faces.push(...polygonTriangles(rings[0].points, false));
  if (top) {
    const last = rings.length - 1;
    faces.push(...polygonTriangles(rings[last].points, true).map((face) => face.map((index) => index + last * sides)));
  }
  return flatGeometry(vertices, faces);
}

function prism(points, bottom, top) {
  return loftPrism([{ y: bottom, points }, { y: top, points }]);
}

function beveledPrism(points, bottom, top, bevel = 0.02) {
  const safeBevel = Math.min(bevel, (top - bottom) * 0.3);
  return loftPrism([
    { y: bottom, points: scalePolygon(points, 0.955) },
    { y: bottom + safeBevel, points },
    { y: top - safeBevel, points },
    { y: top, points: scalePolygon(points, 0.955) },
  ]);
}

function box(width, height, depth, bevel = 0) {
  const points = bevel
    ? chamferedRect(width, depth, bevel)
    : [
      { x: -width / 2, z: -depth / 2 },
      { x: width / 2, z: -depth / 2 },
      { x: width / 2, z: depth / 2 },
      { x: -width / 2, z: depth / 2 },
    ];
  return bevel ? beveledPrism(points, -height / 2, height / 2, bevel) : prism(points, -height / 2, height / 2);
}

function cylinder(radiusTop, radiusBottom, height, sides = 8) {
  return new THREE.CylinderGeometry(radiusTop, radiusBottom, height, sides, 1, false);
}

function cone(radius, height, sides = 6) {
  return new THREE.ConeGeometry(radius, height, sides, 1, false);
}

function torus(radius, tube, radialSegments = 5, tubularSegments = 12, arc = TAU) {
  return new THREE.TorusGeometry(radius, tube, radialSegments, tubularSegments, arc);
}

function ringPrism(outerRadius, innerRadius, bottom, top, segments = 12, startAngle = 0, arc = TAU) {
  const vertices = [];
  const faces = [];
  const full = Math.abs(arc - TAU) < 1e-6;
  const count = full ? segments : segments + 1;
  for (let level = 0; level < 2; level += 1) {
    const y = level === 0 ? bottom : top;
    for (const radius of [outerRadius, innerRadius]) {
      for (let index = 0; index < count; index += 1) {
        const angle = startAngle + (index / segments) * arc;
        vertices.push([Math.cos(angle) * radius, y, Math.sin(angle) * radius]);
      }
    }
  }
  const outerLower = 0;
  const innerLower = count;
  const outerUpper = count * 2;
  const innerUpper = count * 3;
  const span = full ? segments : segments;
  for (let index = 0; index < span; index += 1) {
    const next = (index + 1) % count;
    faces.push(
      [outerUpper + index, outerUpper + next, innerUpper + next],
      [outerUpper + index, innerUpper + next, innerUpper + index],
      [outerLower + index, innerLower + next, outerLower + next],
      [outerLower + index, innerLower + index, innerLower + next],
      [outerLower + index, outerUpper + next, outerLower + next],
      [outerLower + index, outerUpper + index, outerUpper + next],
      [innerLower + index, innerLower + next, innerUpper + next],
      [innerLower + index, innerUpper + next, innerUpper + index],
    );
  }
  if (!full) {
    faces.push(
      [outerLower, outerUpper, innerUpper],
      [outerLower, innerUpper, innerLower],
      [outerLower + segments, innerLower + segments, innerUpper + segments],
      [outerLower + segments, innerUpper + segments, outerUpper + segments],
    );
  }
  return flatGeometry(vertices, faces);
}

function archBlock(centerX, springY, centerZ, outerRadius, innerRadius, startAngle, endAngle, depth) {
  const shape = new THREE.Shape();
  shape.moveTo(centerX + Math.cos(startAngle) * outerRadius, springY + Math.sin(startAngle) * outerRadius);
  shape.absarc(centerX, springY, outerRadius, startAngle, endAngle, false);
  shape.lineTo(centerX + Math.cos(endAngle) * innerRadius, springY + Math.sin(endAngle) * innerRadius);
  shape.absarc(centerX, springY, innerRadius, endAngle, startAngle, true);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    steps: 1,
    curveSegments: 1,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 1,
  });
  geometry.translate(0, 0, centerZ - depth / 2);
  return geometry;
}

function beamBetween(start, end, width, depth = width) {
  const direction = end.clone().sub(start);
  const length = direction.length();
  const quaternion = new THREE.Quaternion().setFromUnitVectors(Y_UP, direction.normalize());
  const matrix = new THREE.Matrix4().compose(
    start.clone().add(end).multiplyScalar(0.5),
    quaternion,
    vec(1, length, 1),
  );
  return box(width, 1, depth).applyMatrix4(matrix);
}

function rodBetween(start, end, radius, sides = 6) {
  const direction = end.clone().sub(start);
  const length = direction.length();
  const quaternion = new THREE.Quaternion().setFromUnitVectors(Y_UP, direction.normalize());
  const matrix = new THREE.Matrix4().compose(
    start.clone().add(end).multiplyScalar(0.5),
    quaternion,
    vec(1, length, 1),
  );
  return cylinder(radius, radius, 1, sides).applyMatrix4(matrix);
}

function flatStrip(start, end, width, y, height) {
  const direction = end.clone().sub(start);
  const length = Math.hypot(direction.x, direction.z);
  const geometry = new THREE.BoxGeometry(width, height, length);
  geometry.rotateY(Math.atan2(direction.x, direction.z));
  geometry.translate((start.x + end.x) / 2, y, (start.z + end.z) / 2);
  return geometry;
}

function crystal(radius, height, sides = 5) {
  const rings = [
    { y: -height / 2, points: regularPolygon(0.015, sides, 0.1) },
    { y: -height * 0.16, points: regularPolygon(radius, sides, 0.1) },
    { y: height * 0.16, points: regularPolygon(radius * 0.68, sides, 0.1) },
    { y: height / 2, points: regularPolygon(0.015, sides, 0.1) },
  ];
  return loftPrism(rings);
}

function rockIsland({ top, radius, depth, segments = 12, seed = 1, jagged = 0.16 }) {
  const random = seededRandom(seed);
  const ringCount = 6;
  const radii = [1, 0.9, 0.7, 0.47, 0.24, 0.055];
  const heights = [0, 0.17, 0.43, 0.68, 0.88, 1];
  const phase = range(random, 0, TAU);
  const vertices = [];
  const faces = [];
  for (let ring = 0; ring < ringCount; ring += 1) {
    for (let index = 0; index < segments; index += 1) {
      const angle = (index / segments) * TAU + phase + range(random, -jagged * 0.25, jagged * 0.25);
      const radial = radius * radii[ring] * range(random, 1 - jagged, 1 + jagged);
      vertices.push([
        Math.cos(angle) * radial,
        top - depth * heights[ring] + range(random, -0.045, 0.045) * (ring === 0 ? 0.25 : 1),
        Math.sin(angle) * radial,
      ]);
    }
  }
  for (let ring = 0; ring < ringCount - 1; ring += 1) {
    for (let index = 0; index < segments; index += 1) {
      const next = (index + 1) % segments;
      const lower = ring * segments;
      const upper = (ring + 1) * segments;
      faces.push(
        [lower + index, upper + next, lower + next],
        [lower + index, upper + index, upper + next],
      );
    }
  }
  vertices.push([0, top - depth, 0]);
  const bottomCenter = vertices.length - 1;
  const bottomRing = (ringCount - 1) * segments;
  for (let index = 0; index < segments; index += 1) {
    faces.push([bottomRing + index, bottomRing + ((index + 1) % segments), bottomCenter]);
  }
  const geometry = flatGeometry(vertices, faces);
  const colors = [];
  const position = geometry.getAttribute('position');
  for (let index = 0; index < position.count; index += 1) {
    const normalized = THREE.MathUtils.clamp((top - position.getY(index)) / depth, 0, 1);
    const shade = range(random, 0.82, 1.12) * (1 - normalized * 0.18);
    colors.push(0.43 * shade, 0.47 * shade, 0.46 * shade);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

function clothPanel(width, height, seed = 1) {
  const random = seededRandom(seed);
  const columns = 3;
  const rows = 5;
  const vertices = [];
  const faces = [];
  for (let row = 0; row <= rows; row += 1) {
    const vertical = row / rows;
    for (let column = 0; column <= columns; column += 1) {
      const horizontal = column / columns;
      const tear = row === rows ? range(random, -0.11, 0.04) : 0;
      const taper = 1 - vertical * 0.12;
      vertices.push([
        (horizontal - 0.5) * width * taper,
        -vertical * height + tear,
        Math.sin(horizontal * Math.PI) * 0.035 + Math.sin(vertical * Math.PI * 2) * 0.018,
      ]);
    }
  }
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const current = row * (columns + 1) + column;
      faces.push(
        [current, current + columns + 1, current + 1],
        [current + 1, current + columns + 1, current + columns + 2],
      );
    }
  }
  return flatGeometry(vertices, faces);
}

function paint(geometry, color) {
  const value = color instanceof THREE.Color ? color : new THREE.Color(color);
  const count = geometry.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let index = 0; index < count; index += 1) {
    colors[index * 3] = value.r;
    colors[index * 3 + 1] = value.g;
    colors[index * 3 + 2] = value.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function normalizeGeometry(geometry, role, color) {
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  const normal = geometry.getAttribute('normal');
  const value = new THREE.Vector3();
  for (let index = 0; index < normal.count; index += 1) {
    value.fromBufferAttribute(normal, index);
    if (value.lengthSq() < 1e-10) value.set(0, 1, 0);
    else value.normalize();
    normal.setXYZ(index, value.x, value.y, value.z);
  }
  normal.needsUpdate = true;
  if (!geometry.index) {
    geometry.setIndex(Array.from({ length: geometry.getAttribute('position').count }, (_, index) => index));
  }
  for (const name of Object.keys(geometry.attributes)) {
    if (name !== 'position' && name !== 'normal' && !(role === 'Stone' && name === 'color')) {
      geometry.deleteAttribute(name);
    }
  }
  if (role === 'Stone' && !geometry.getAttribute('color')) paint(geometry, color ?? '#8d9692');
  if (role !== 'Stone') geometry.deleteAttribute('color');
  return geometry;
}

function quantizeSceneForExport(scene) {
  scene.updateMatrixWorld(true);
  scene.traverse((object) => {
    if (!object.isMesh) return;
    const geometry = object.geometry.clone();
    const position = geometry.getAttribute('position');
    const positions = new Int16Array(position.count * 3);
    for (let index = 0; index < position.count; index += 1) {
      for (let axis = 0; axis < 3; axis += 1) {
        const value = Math.round(position.array[index * 3 + axis] * EXPORT_POSITION_SCALE);
        if (value < -32768 || value > 32767) throw new Error('Geometry exceeds the quantized position range.');
        positions[index * 3 + axis] = value;
      }
    }
    geometry.setAttribute('position', new THREE.Int16BufferAttribute(positions, 3));

    const normal = geometry.getAttribute('normal');
    const normals = new Int16Array(normal.count * 3);
    for (let index = 0; index < normal.count; index += 1) {
      normals[index * 3] = Math.round(THREE.MathUtils.clamp(normal.getX(index), -1, 1) * 32767);
      normals[index * 3 + 1] = Math.round(THREE.MathUtils.clamp(normal.getY(index), -1, 1) * 32767);
      normals[index * 3 + 2] = Math.round(THREE.MathUtils.clamp(normal.getZ(index), -1, 1) * 32767);
    }
    geometry.setAttribute('normal', new THREE.Int16BufferAttribute(normals, 3, true));

    const color = geometry.getAttribute('color');
    if (color) {
      const colors = new Uint8Array(color.count * 3);
      for (let index = 0; index < color.count; index += 1) {
        colors[index * 3] = Math.round(THREE.MathUtils.clamp(color.getX(index), 0, 1) * 255);
        colors[index * 3 + 1] = Math.round(THREE.MathUtils.clamp(color.getY(index), 0, 1) * 255);
        colors[index * 3 + 2] = Math.round(THREE.MathUtils.clamp(color.getZ(index), 0, 1) * 255);
      }
      geometry.setAttribute('color', new THREE.Uint8BufferAttribute(colors, 3, true));
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    object.geometry = geometry;
    object.scale.multiplyScalar(1 / EXPORT_POSITION_SCALE);
  });
}

function addGeometry(bucket, role, geometry, color) {
  if (!bucket.has(role)) bucket.set(role, []);
  bucket.get(role).push(normalizeGeometry(geometry, role, color));
}

function mergeBuckets(bucket) {
  const merged = new Map();
  for (const role of ROLES) {
    const geometries = bucket.get(role);
    if (!geometries?.length) continue;
    const geometry = mergeGeometries(geometries, false);
    if (!geometry) throw new Error(`Failed to merge ${role} geometry.`);
    geometry.name = `${role}-merged`;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    merged.set(role, geometry);
    for (const source of geometries) source.dispose();
  }
  return merged;
}

function makeMaterials() {
  return {
    Stone: new THREE.MeshStandardMaterial({
      name: 'Stone', color: '#ffffff', vertexColors: true, roughness: 0.94, metalness: 0.015,
    }),
    DarkStone: new THREE.MeshStandardMaterial({
      name: 'DarkStone', color: '#343e40', roughness: 0.94, metalness: 0.04, flatShading: true,
    }),
    Bronze: new THREE.MeshStandardMaterial({
      name: 'Bronze', color: '#a66a3f', roughness: 0.36, metalness: 0.76, flatShading: true,
    }),
    Crystal: new THREE.MeshStandardMaterial({
      name: 'Crystal', color: '#63c9c2', emissive: '#123b39', emissiveIntensity: 0.32,
      roughness: 0.24, metalness: 0.12, flatShading: true,
    }),
    Cloth: new THREE.MeshStandardMaterial({
      name: 'Cloth', color: '#654954', roughness: 1, metalness: 0, side: THREE.DoubleSide, flatShading: true,
    }),
    Inlay: new THREE.MeshBasicMaterial({
      name: 'Inlay', color: '#78ddd0', toneMapped: false, side: THREE.DoubleSide,
    }),
    Ground: new THREE.MeshStandardMaterial({
      name: 'Ground', color: '#252e31', roughness: 0.98, metalness: 0, flatShading: true,
    }),
  };
}

function triangleCount(geometry) {
  return Math.floor((geometry.index?.count ?? geometry.getAttribute('position').count) / 3);
}

function geometryBounds(geometries) {
  const box = new THREE.Box3();
  for (const geometry of geometries) {
    geometry.computeBoundingBox();
    box.union(geometry.boundingBox);
  }
  return box.isEmpty() ? null : {
    min: box.min.toArray().map((value) => Number(value.toFixed(5))),
    max: box.max.toArray().map((value) => Number(value.toFixed(5))),
  };
}

function minObstacleRadius(geometries, floorTop) {
  let minimum = Infinity;
  const point = new THREE.Vector3();
  for (const geometry of geometries) {
    const positions = geometry.getAttribute('position');
    for (let index = 0; index < positions.count; index += 1) {
      point.fromBufferAttribute(positions, index);
      if (point.y <= floorTop + 0.035) continue;
      minimum = Math.min(minimum, Math.hypot(point.x, point.z));
    }
  }
  return Number.isFinite(minimum) ? Number(minimum.toFixed(5)) : null;
}

function maxGeometryY(geometries) {
  let maximum = -Infinity;
  const point = new THREE.Vector3();
  for (const geometry of geometries) {
    const positions = geometry.getAttribute('position');
    for (let index = 0; index < positions.count; index += 1) {
      point.fromBufferAttribute(positions, index);
      maximum = Math.max(maximum, point.y);
    }
  }
  return maximum;
}

function addBanner(bucket, x, topY, z, rotation, width, height, seed) {
  addGeometry(bucket, 'Cloth', bake(clothPanel(width, height, seed), [x, topY, z], [0, rotation, 0]));
  const rod = cylinder(0.024, 0.024, width + 0.14, 6);
  rod.rotateZ(Math.PI / 2);
  addGeometry(bucket, 'Bronze', bake(rod, [x, topY + 0.015, z], [0, rotation, 0]));
  const finial = cone(0.055, 0.13, 5);
  addGeometry(bucket, 'Bronze', bake(finial, [x + Math.cos(rotation) * (width / 2 + 0.07), topY + 0.015, z - Math.sin(rotation) * (width / 2 + 0.07)]));
}

function addRoomPost(bucket, x, z, height, seed) {
  const random = seededRandom(seed);
  const lean = range(random, -0.025, 0.025);
  addGeometry(bucket, 'Stone', bake(box(0.34, 0.1, 0.34, 0.025), [x, 1.27, z], [0, range(random, 0, TAU), lean]));
  addGeometry(bucket, 'Stone', bake(box(0.19, height - 0.16, 0.19), [x, 1.22 + 0.1 + (height - 0.16) / 2, z], [lean, 0, -lean]));
  addGeometry(bucket, 'DarkStone', bake(cone(0.17, 0.13, 4), [x, 1.22 + height - 0.035, z], [0, Math.PI / 4, lean]));
  addGeometry(bucket, 'Bronze', bake(box(0.215, 0.055, 0.215), [x, 1.22 + height * 0.58, z], [lean, 0, -lean]));
  addGeometry(bucket, 'Bronze', bake(cylinder(0.036, 0.036, 0.035, 6), [x, 1.22 + height + 0.035, z]));
}

const ROOM_PROFILES = [
  { name: 'tide-worn-court', sx: 1, sz: 1.01, lobes: 3, phase: 0.2, wear: 0.025, floor: '#8b9690', accent: '#6d938a' },
  { name: 'moss-sanctum', sx: 1.12, sz: 0.88, lobes: 2, phase: 1.1, wear: 0.045, floor: '#89947c', accent: '#5f7955' },
  { name: 'sunken-archive', sx: 0.92, sz: 1.08, lobes: 4, phase: 2.4, wear: 0.035, floor: '#99978b', accent: '#9b8264' },
  { name: 'wind-terrace', sx: 1.08, sz: 0.96, lobes: 3, phase: 3.1, wear: 0.055, floor: '#87979b', accent: '#5f8995' },
  { name: 'crystal-garden', sx: 1.02, sz: 1.02, lobes: 5, phase: 4.2, wear: 0.055, floor: '#858f94', accent: '#619b99' },
  { name: 'astral-cloister', sx: 0.92, sz: 1.08, lobes: 2, phase: 5.3, wear: 0.05, floor: '#91899c', accent: '#7b6f9c' },
];

function organicOutline(profile, radius = AUTHOR.roomRadius, segments = 40) {
  return Array.from({ length: segments }, (_, index) => {
    const angle = (index / segments) * TAU;
    const wear = 1 + Math.sin(angle * 7 + profile.phase) * profile.wear
      + Math.cos(angle * 11 - profile.phase) * profile.wear * 0.35;
    const lobe = 1 + Math.sin(angle * profile.lobes + profile.phase) * profile.wear * 0.7;
    return {
      x: Math.cos(angle) * radius * profile.sx * wear * lobe,
      z: Math.sin(angle) * radius * profile.sz * wear * lobe,
    };
  });
}

function weatherFloor(geometry, color, seed) {
  const random = seededRandom(seed);
  const position = geometry.getAttribute('position');
  const colors = [];
  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index);
    const z = position.getZ(index);
    const mottling = Math.sin(x * 2.3 + z * 1.7) * 0.025 + Math.cos(z * 3.1 - x) * 0.018 + range(random, -0.018, 0.018);
    const shade = new THREE.Color(color).offsetHSL(0, -0.02, mottling);
    colors.push(shade.r, shade.g, shade.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

function addWindingInlay(bucket, points, width = 0.014) {
  const curve = new THREE.CatmullRomCurve3(points.map(point => vec(point[0], point[1], point[2])));
  addGeometry(bucket, 'Inlay', new THREE.TubeGeometry(curve, 20, width, 4, false));
}

function buildRoomBase(index) {
  const profile = ROOM_PROFILES[index];
  const bucket = new Map();
  const random = seededRandom(61006 + index * 101);
  const contour = organicOutline(profile);
  const floor = loftPrism([
    { y: 1.045, points: scalePolygon(contour, 0.965) },
    { y: 1.13, points: scalePolygon(contour, 1.005) },
    { y: AUTHOR.roomFloorTop, points: contour },
  ]);
  weatherFloor(floor, profile.floor, 61100 + index);
  addGeometry(bucket, 'Stone', floor);
  addGeometry(bucket, 'DarkStone', loftPrism([
    { y: 1.02, points: scalePolygon(contour, 0.99) },
    { y: 1.12, points: scalePolygon(contour, 1.012) },
  ]));

  addGeometry(bucket, 'DarkStone', rockIsland({
    top: 1.045, radius: 2.5 + (index % 3) * 0.09, depth: 3.15 + (index % 4) * 0.28,
    segments: 14 + (index % 3) * 2, seed: 61007 + index, jagged: 0.24,
  }));
  for (let shard = 0; shard < 3 + (index % 2); shard += 1) {
    const angle = shard * 1.7 + index * 0.8;
    addGeometry(bucket, 'DarkStone', bake(crystal(range(random, 0.13, 0.23), range(random, 0.7, 1.3), 6), [
      Math.cos(angle) * range(random, 1.3, 1.9), range(random, -0.9, -0.25), Math.sin(angle) * range(random, 1.3, 1.9),
    ], [range(random, -0.3, 0.3), angle, range(random, -0.3, 0.3)]));
  }

  const patchCount = 5 + index % 3;
  for (let patch = 0; patch < patchCount; patch += 1) {
    const angle = (patch / patchCount) * TAU + index * 0.7;
    const radius = range(random, 1.3, 2.18);
    const geometry = cylinder(range(random, 0.12, 0.32), range(random, 0.14, 0.34), 0.008, 12);
    geometry.scale(1, 1, range(random, 0.55, 0.9));
    paint(geometry, patch % 2 ? profile.accent : profile.floor);
    addGeometry(bucket, 'Stone', bake(geometry, [Math.cos(angle) * radius, AUTHOR.roomFloorTop + 0.002, Math.sin(angle) * radius], [0, angle, 0]));
  }
  for (let pebble = 0; pebble < 7; pebble += 1) {
    const angle = range(random, 0, TAU);
    const radius = range(random, 2.2, 2.42);
    addGeometry(bucket, 'Stone', bake(box(range(random, 0.07, 0.16), range(random, 0.04, 0.09), range(random, 0.08, 0.18), 0.025), [
      Math.cos(angle) * radius, AUTHOR.roomFloorTop + 0.035, Math.sin(angle) * radius,
    ], [range(random, -0.15, 0.15), angle, 0]));
  }

  if (index === 0) {
    for (let arc = 0; arc < 3; arc += 1) {
      const geometry = torus(0.72 + arc * 0.34, 0.013, 4, 24, Math.PI * range(random, 0.42, 0.78));
      geometry.rotateX(-Math.PI / 2);
      geometry.rotateY(arc * 1.7);
      addGeometry(bucket, 'Inlay', geometry.translate(-0.1, AUTHOR.roomFloorTop + 0.009, -0.15));
    }
  } else if (index === 2) {
    addWindingInlay(bucket, [[-1.65, 1.229, -1.2], [-0.8, 1.229, -0.65], [-0.2, 1.229, -1.15], [0.8, 1.229, -0.8], [1.6, 1.229, -1.4]], 0.012);
    for (let fragment = 0; fragment < 3; fragment += 1) {
      const angle = fragment * 1.9 + index;
      addGeometry(bucket, 'Bronze', bake(torus(0.16, 0.018, 4, 12, Math.PI), [Math.cos(angle) * 1.8, 1.232, Math.sin(angle) * 1.8], [-Math.PI / 2, 0, angle]));
    }
  } else if (index === 3) {
    addWindingInlay(bucket, [[-1.8, 1.229, 0.8], [-0.9, 1.229, 0.2], [0.1, 1.229, 0.65], [1.1, 1.229, -0.1], [1.8, 1.229, -0.75]], 0.01);
  } else if (index === 5) {
    const geometry = torus(1.22, 0.011, 4, 28, Math.PI * 1.15);
    geometry.rotateX(-Math.PI / 2);
    geometry.rotateY(2.4);
    addGeometry(bucket, 'Inlay', geometry.translate(0, 1.229, -0.15));
  }

  const postCount = [4, 6, 3, 5, 4, 7][index];
  for (let post = 0; post < postCount; post += 1) {
    const angle = 0.25 + (post / postCount) * Math.PI * 1.55 + range(random, -0.12, 0.12);
    const radius = range(random, 2.34, 2.5);
    addRoomPost(bucket, Math.cos(angle) * radius, Math.sin(angle) * radius, range(random, 0.35, 0.78), 62000 + index * 20 + post);
  }

  for (let step = 0; step < 2; step += 1) {
    const geometry = cylinder(0.92 + step * 0.12, 0.98 + step * 0.12, 0.16, 20);
    geometry.scale(1, 1, 0.42);
    addGeometry(bucket, 'Stone', bake(geometry, [0, 0.98 + step * 0.12, 2.88 + step * 0.22], [0, 0.03, 0]), '#7e8985');
  }

  if (index === 1 || index === 3) addBanner(bucket, index === 1 ? -1.9 : 1.95, 1.88, -1.55, index === 1 ? 0.2 : -0.18, 0.34, 0.7, 63000 + index);
  if (index === 0 || index === 5) {
    const side = index === 0 ? -1 : 1;
    addGeometry(bucket, 'Stone', bake(box(0.42, 0.64, 0.2, 0.04), [side * 2.03, 1.53, -1.34], [0.05, side * 0.2, side * 0.08]), '#828d88');
    addGeometry(bucket, 'Bronze', bake(box(0.3, 0.045, 0.23, 0.01), [side * 2.03, 1.75, -1.34], [0.05, side * 0.2, side * 0.08]));
  }

  return {
    bucket,
    floorTiles: [floor],
    contract: {
      floorTop: AUTHOR.roomFloorTop,
      platformRadius: AUTHOR.roomRadius,
      outlineSegments: contour.length,
      silhouette: profile.name,
      openRadius: AUTHOR.openRadius,
      forward: '+Z',
      entrance: '+Z',
      undersideY: -2.55,
      baseRoles: ['Stone', 'DarkStone', 'Bronze', 'Inlay', 'Cloth'],
    },
  };
}

function buildSanctumLandmark() {
  const bucket = new Map();
  const random = seededRandom(64001);
  const centerZ = -2.3;
  for (const side of [-1, 1]) {
    addGeometry(bucket, 'Stone', bake(beveledPrism(chamferedRect(0.42, 0.34, 0.045), 1.22, 1.42, 0.025), [side * 1.12, 0, centerZ]));
    const post = bake(box(0.34, 0.9, 0.32, 0.035), [side * 1.12, 1.67, centerZ], [0, 0, side * 0.025]);
    addGeometry(bucket, 'Stone', post);
    addGeometry(bucket, 'Bronze', bake(box(0.39, 0.075, 0.37, 0.012), [side * 1.12, 1.48, centerZ], [0, 0, side * 0.025]));
    addGeometry(bucket, 'Bronze', bake(box(0.39, 0.065, 0.37, 0.012), [side * 1.12, 2.02, centerZ], [0, 0, side * 0.025]));
  }
  addGeometry(bucket, 'Stone', bake(beveledPrism(chamferedRect(0.42, 0.34, 0.045), 0, 0.2, 0.025), [-1.12, 1.32, centerZ]));
  addGeometry(bucket, 'Stone', bake(beveledPrism(chamferedRect(0.42, 0.34, 0.045), 0, 0.2, 0.025), [1.12, 1.32, centerZ]));
  const blocks = 9;
  for (let index = 0; index < blocks; index += 1) {
    if (index === 2 || index === 7) continue;
    const start = (index / blocks) * Math.PI + 0.018;
    const end = ((index + 1) / blocks) * Math.PI - 0.018;
    addGeometry(bucket, 'Stone', archBlock(0, 1.28, centerZ, 1.28, 0.91, start, end, 0.3), index % 2 ? '#929a93' : '#7f8985');
    if (index === 1 || index === 4 || index === 6) {
      addGeometry(bucket, 'Bronze', archBlock(0, 1.28, centerZ + 0.158, 1.3, 1.265, start + 0.02, end - 0.02, 0.025));
    }
  }
  for (let index = 0; index < 5; index += 1) {
    addGeometry(bucket, 'Stone', bake(box(range(random, 0.16, 0.3), range(random, 0.12, 0.23), range(random, 0.18, 0.32), 0.018), [
      range(random, -1.55, 1.55), 1.3, range(random, -2.55, -2.17),
    ], [range(random, -0.2, 0.2), range(random, 0, TAU), range(random, -0.18, 0.18)]));
  }
  return { bucket, name: 'broken-sanctum-arch' };
}

function buildReliquaryLandmark() {
  const bucket = new Map();
  const random = seededRandom(64002);
  for (const side of [-1, 1]) {
    addGeometry(bucket, 'Stone', bake(beveledPrism(chamferedRect(0.4, 0.36, 0.04), 1.22, 1.38, 0.024), [side * 1.15, 0, -2.36]));
    addGeometry(bucket, 'Stone', bake(box(0.25, 0.92, 0.26, 0.025), [side * 1.15, 1.76, -2.36], [0, 0, side * 0.018]));
    addGeometry(bucket, 'Bronze', bake(box(0.31, 0.07, 0.32, 0.01), [side * 1.15, 2.19, -2.36]));
  }
  addGeometry(bucket, 'Stone', bake(beveledPrism(chamferedRect(2.62, 0.34, 0.055), 0, 0.24, 0.03), [0, 2.25, -2.36], [0, 0, -0.025]));
  addGeometry(bucket, 'Stone', bake(box(1.58, 0.16, 0.355, 0.018), [0.18, 2.28, -2.345], [0, 0, -0.025]));

  addGeometry(bucket, 'Stone', bake(beveledPrism(chamferedRect(0.58, 0.46, 0.055), 0, 0.62, 0.035), [0, 1.53, -2.49], [0.02, 0, -0.035]));
  addGeometry(bucket, 'Bronze', bake(box(0.065, 0.66, 0.49, 0.008), [-0.2, 1.53, -2.49], [0.02, 0, -0.035]));
  addGeometry(bucket, 'Bronze', bake(box(0.065, 0.66, 0.49, 0.008), [0.2, 1.53, -2.49], [0.02, 0, -0.035]));
  addGeometry(bucket, 'Bronze', ringPrism(0.39, 0.35, 1.25, 1.3, 8).translate(0, 0, -2.49));
  addGeometry(bucket, 'Bronze', bake(ringPrism(0.39, 0.35, 0, 0.045, 8), [0, 1.82, -2.49]));

  for (const side of [-1, 1]) {
    for (let link = 0; link < 4; link += 1) {
      const y = 2.14 - link * 0.062;
      const chain = torus(0.047, 0.011, 4, 8);
      chain.rotateY(link % 2 ? Math.PI / 2 : 0);
      addGeometry(bucket, 'Bronze', chain.translate(side * 0.23, y, -2.49));
    }
    for (const zSide of [-1, 1]) {
      addGeometry(bucket, 'Bronze', rodBetween(vec(side * 0.34, 1.27, -2.49 + zSide * 0.24), vec(side * 0.34, 1.84, -2.49 + zSide * 0.24), 0.022, 5));
    }
  }
  for (let index = 0; index < 3; index += 1) {
    addGeometry(bucket, 'Stone', bake(box(0.22 + index * 0.025, 0.18, 0.25, 0.018), [
      range(random, -1.6, -1.25), 1.31, range(random, -2.5, -2.25),
    ], [range(random, -0.15, 0.15), range(random, 0, TAU), range(random, -0.2, 0.2)]));
  }
  return { bucket, name: 'suspended-reliquary' };
}

function buildObservatoryLandmark() {
  const bucket = new Map();
  const random = seededRandom(64003);
  const x = -1.7;
  const z = -1.92;
  addGeometry(bucket, 'Stone', bake(beveledPrism(regularPolygon(0.4, 6, Math.PI / 6), 1.22, 1.4, 0.025), [x, 0, z]));
  addGeometry(bucket, 'Stone', bake(beveledPrism(chamferedRect(0.4, 0.35, 0.04), 0, 0.95, 0.025), [x - 0.18, 1.72, z - 0.08], [0.04, 0.1, -0.09]));
  addGeometry(bucket, 'Stone', bake(beveledPrism(chamferedRect(0.31, 0.29, 0.035), 0, 0.57, 0.022), [x + 0.25, 1.51, z - 0.12], [-0.03, -0.2, 0.12]));
  addGeometry(bucket, 'Bronze', bake(torus(0.43, 0.052, 5, 14, Math.PI * 1.62), [x + 0.02, 2.02, z + 0.02], [0.08, -0.12, 0.38]));
  addGeometry(bucket, 'Bronze', bake(torus(0.32, 0.026, 4, 12, Math.PI * 1.35), [x + 0.02, 2.02, z + 0.035], [-0.18, 0.24, -0.48]));
  addGeometry(bucket, 'Bronze', rodBetween(vec(x - 0.38, 1.78, z + 0.06), vec(x + 0.36, 2.28, z + 0.06), 0.026, 5));
  addGeometry(bucket, 'Bronze', bake(cone(0.085, 0.19, 5), [x + 0.38, 2.3, z + 0.06], [0, 0, -0.75]));
  addGeometry(bucket, 'Bronze', bake(box(0.23, 0.12, 0.2, 0.015), [x, 1.47, z], [0, 0.2, 0]));
  for (let index = 0; index < 4; index += 1) {
    addGeometry(bucket, 'Stone', bake(box(range(random, 0.12, 0.22), 0.11, range(random, 0.14, 0.24), 0.014), [
      x + range(random, -0.48, 0.48), 1.285, z + range(random, -0.35, 0.32),
    ], [range(random, -0.2, 0.2), range(random, 0, TAU), range(random, -0.2, 0.2)]));
  }
  return { bucket, name: 'fractured-observatory' };
}

function buildGardenLandmark() {
  const bucket = new Map();
  const random = seededRandom(64004);
  const x = -1.25;
  const z = -2.65;
  addGeometry(bucket, 'Stone', bake(cylinder(0.68, 0.78, 0.22, 24), [x, 1.33, z]), '#7f8d78');
  addGeometry(bucket, 'Inlay', bake(cylinder(0.5, 0.5, 0.012, 24), [x, 1.446, z]));
  addGeometry(bucket, 'Stone', bake(torus(0.65, 0.09, 6, 28, Math.PI * 1.45), [x, 1.46, z], [-Math.PI / 2, 0, 0.5]), '#929d88');
  addGeometry(bucket, 'Stone', bake(cylinder(0.12, 0.19, 1.05, 9), [x, 1.95, z], [0.04, 0, -0.08]));
  addGeometry(bucket, 'Stone', bake(cone(0.68, 0.72, 9), [x - 0.08, 2.55, z], [0.05, 0.3, -0.12]), '#657b5d');
  for (let index = 0; index < 5; index += 1) {
    const angle = Math.PI * (1.08 + index * 0.2);
    addGeometry(bucket, 'Stone', bake(box(0.15, range(random, 0.16, 0.34), 0.18, 0.025), [
      Math.cos(angle) * range(random, 2.18, 2.38), 1.35, Math.sin(angle) * range(random, 2.18, 2.38),
    ], [range(random, -0.2, 0.2), angle, range(random, -0.2, 0.2)]));
  }
  return { bucket, name: 'drowned-moss-garden' };
}

function buildTideLandmark() {
  const bucket = new Map();
  const x = -1.45;
  const z = -2.45;
  addGeometry(bucket, 'Stone', bake(cylinder(0.65, 0.76, 0.24, 20), [x, 1.34, z]));
  addGeometry(bucket, 'Bronze', bake(torus(1.02, 0.07, 6, 28, Math.PI * 1.55), [x, 2.12, z], [0, 0.18, 0.2]));
  addGeometry(bucket, 'Bronze', bake(torus(0.72, 0.035, 5, 24, Math.PI * 1.35), [x, 2.12, z + 0.03], [0, -0.2, -0.15]));
  for (let spoke = 0; spoke < 6; spoke += 1) {
    const angle = spoke * TAU / 6 + 0.15;
    addGeometry(bucket, 'Bronze', rodBetween(vec(x, 2.12, z), vec(x + Math.cos(angle) * 0.94, 2.12 + Math.sin(angle) * 0.94, z), 0.025, 5));
  }
  addGeometry(bucket, 'Stone', bake(box(0.25, 1.3, 0.25, 0.03), [x, 1.87, z], [0.03, 0, -0.05]));
  addGeometry(bucket, 'Stone', bake(cylinder(0.3, 0.36, 0.18, 12), [-1.85, 1.32, -2.2]));
  for (let index = 0; index < 3; index += 1) {
    const angle = Math.PI * (1.15 + index * 0.25);
    addGeometry(bucket, 'Stone', bake(box(0.2, 0.14, 0.24, 0.025), [Math.cos(angle) * 2.3, 1.3, Math.sin(angle) * 2.3], [0, angle, 0]));
  }
  return { bucket, name: 'broken-tide-wheel' };
}

function buildCrystalLandmark() {
  const bucket = new Map();
  const random = seededRandom(64006);
  const x = -1.6;
  const z = -2.45;
  addGeometry(bucket, 'DarkStone', bake(cylinder(0.58, 0.82, 0.25, 18), [x, 1.34, z]));
  for (let index = 0; index < 7; index += 1) {
    const angle = index * 2.4;
    const radius = index === 0 ? 0 : range(random, 0.2, 0.55);
    addGeometry(bucket, 'Crystal', bake(crystal(range(random, 0.1, 0.18), range(random, 0.65, 1.45), 6), [
      x + Math.cos(angle) * radius, 1.55 + range(random, 0.15, 0.55), z + Math.sin(angle) * radius,
    ], [range(random, -0.3, 0.3), angle, range(random, -0.35, 0.35)]));
  }
  for (let index = 0; index < 3; index += 1) {
    const angle = Math.PI * (1.1 + index * 0.27);
    addGeometry(bucket, 'Stone', bake(box(0.22, 0.16, 0.25, 0.03), [Math.cos(angle) * 2.3, 1.31, Math.sin(angle) * 2.3], [0, angle, 0]));
  }
  return { bucket, name: 'whispering-crystal-bed' };
}

function buildBridge() {
  const bucket = new Map();
  const random = seededRandom(65001);
  const deckSlabs = [];
  const slabCount = 5;
  const slabLength = 0.592;
  for (let index = 0; index < slabCount; index += 1) {
    const z = (index - (slabCount - 1) / 2) * 0.628;
    const slab = beveledPrism(chamferedRect(AUTHOR.bridgeWidth, slabLength, 0.065), 0.535, AUTHOR.bridgeDeckTop, 0.025);
    paint(slab, index % 2 ? '#8c9691' : '#7e8985');
    slab.translate(0, 0, z);
    addGeometry(bucket, 'Stone', slab);
    deckSlabs.push(slab);
    addGeometry(bucket, 'DarkStone', box(1.08, 0.13, slabLength - 0.04, 0.025).translate(0, 0.49, z));
    addGeometry(bucket, 'Inlay', bake(torus(0.11, 0.009, 4, 12, Math.PI), [0, 0.637, z], [-Math.PI / 2, 0, index % 2 ? Math.PI : 0]));
  }
  for (const side of [-1, 1]) {
    addGeometry(bucket, 'Bronze', flatStrip(vec(side * 0.54, 0.629, -1.5), vec(side * 0.54, 0.629, 1.5), 0.05, 0.632, 0.006));
    for (let index = 0; index < 4; index += 1) {
      if ((side === 1 && index === 1) || (side === -1 && index === 2)) continue;
      const z = -1.26 + index * 0.84;
      const height = range(random, 0.31, 0.43);
      addGeometry(bucket, 'Stone', bake(box(0.15, height, 0.15, 0.018), [side * 0.605, 0.635 + height / 2, z], [0, 0, side * range(random, -0.035, 0.035)]));
      addGeometry(bucket, 'Bronze', cylinder(0.052, 0.052, 0.055, 6).translate(side * 0.605, 0.635 + height - 0.02, z));
    }
    const railSegments = [[-1.26, -0.42], [0.42, 1.26]];
    for (const [start, end] of railSegments) {
      addGeometry(bucket, 'Bronze', rodBetween(vec(side * 0.605, 0.98, start), vec(side * 0.605, 0.98, end), 0.027, 6));
      addGeometry(bucket, 'Bronze', rodBetween(vec(side * 0.605, 0.83, start), vec(side * 0.605, 0.83, end), 0.018, 5));
    }
    for (let index = 0; index < 3; index += 1) {
      const z = -1.05 + index * 1.02;
      addGeometry(bucket, 'Bronze', beamBetween(vec(side * 0.46, 0.2, z - 0.36), vec(side * 0.46, 0.55, z + 0.28), 0.07, 0.085));
      addGeometry(bucket, 'DarkStone', beamBetween(vec(-0.48, 0.28, z), vec(0.48, 0.5, z + 0.22), 0.08, 0.09));
    }
  }
  return {
    bucket,
    deckSlabs,
    contract: {
      forward: '+Z', deckWidth: AUTHOR.bridgeWidth, deckTop: AUTHOR.bridgeDeckTop,
      canonicalLength: AUTHOR.bridgeCanonicalLength, runtimeScaleAxis: 'Z', pivot: [0, 0, 0],
    },
  };
}

function buildCore() {
  const bucket = new Map();
  const random = seededRandom(66001);
  const deckTiles = [];
  const deck = organicOutline({ sx: 1, sz: 0.98, lobes: 5, phase: 0.7, wear: 0.035 }, AUTHOR.coreRadius, 48);
  addGeometry(bucket, 'DarkStone', beveledPrism(scalePolygon(deck, 0.992), 0.08, 0.294, 0.025));
  const deckFloor = loftPrism([
    { y: -0.12, points: scalePolygon(deck, 0.95) },
    { y: -0.02, points: scalePolygon(deck, 1.02) },
    { y: AUTHOR.coreDeckTop, points: deck },
  ]);
  weatherFloor(deckFloor, '#87928e', 66010);
  addGeometry(bucket, 'Stone', deckFloor);
  deckTiles.push(deckFloor);
  addGeometry(bucket, 'Bronze', ringPrism(2.27, 2.21, 0.302, 0.334, 32, Math.PI / 12));
  addGeometry(bucket, 'Bronze', ringPrism(0.54, 0.49, 0.302, 0.334, 24));
  addGeometry(bucket, 'Inlay', ringPrism(1.62, 1.59, 0.303, 0.334, 40, Math.PI / 12));
  for (let index = 0; index < 5; index += 1) {
    const geometry = torus(0.18 + index * 0.06, 0.008, 4, 16, Math.PI * 1.3);
    geometry.rotateX(-Math.PI / 2);
    geometry.rotateY(index * 1.3);
    addGeometry(bucket, 'Inlay', geometry.translate(0, 0.337, 0));
  }

  addGeometry(bucket, 'DarkStone', rockIsland({ top: 0.02, radius: 2.5, depth: 2.82, segments: 12, seed: 66002 }));
  addGeometry(bucket, 'Ground', rockIsland({ top: -1.48, radius: 1.16, depth: 1.42, segments: 9, seed: 66003, jagged: 0.22 }));
  for (let index = 0; index < 10; index += 1) {
    const angle = (index / 10) * TAU + 0.12;
    const radius = range(random, 0.72, 1.72);
    const height = range(random, 0.62, 1.32);
    addGeometry(bucket, 'Crystal', bake(crystal(range(random, 0.13, 0.24), height, 5), [
      Math.cos(angle) * radius, range(random, -1.8, -0.92), Math.sin(angle) * radius,
    ], [range(random, -0.5, 0.5), angle, range(random, -0.45, 0.45)]));
  }
  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * TAU + 0.2;
    addGeometry(bucket, 'Bronze', beamBetween(
      vec(Math.cos(angle) * 0.5, -0.22, Math.sin(angle) * 0.5),
      vec(Math.cos(angle) * 2.18, 0.16, Math.sin(angle) * 2.18),
      0.075, 0.095,
    ));
  }

  const columnAngles = [2.55, 2.95, 3.35, 3.75, 4.15];
  columnAngles.forEach((angle, index) => {
    const radius = 2.18;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const height = [0.68, 1.08, 0.46, 0.84, 0.58][index];
    addGeometry(bucket, 'Stone', beveledPrism(chamferedRect(0.36, 0.36, 0.04), 0.335, 0.45, 0.02).translate(x, 0, z));
    addGeometry(bucket, 'Stone', bake(box(0.24, height, 0.24, 0.025), [x, 0.45 + height / 2, z], [range(random, -0.035, 0.035), 0, range(random, -0.04, 0.04)]));
    addGeometry(bucket, 'Bronze', bake(box(0.29, 0.06, 0.29, 0.01), [x, 0.53, z]));
    if (index !== 2) addGeometry(bucket, 'Stone', bake(box(0.31, 0.12, 0.31, 0.018), [x, 0.45 + height, z], [0.03, angle, 0.02]));
  });
  for (let index = 0; index < 4; index += 1) {
    if (index === 1) continue;
    const start = Math.PI * (0.56 + index * 0.115);
    const end = start + Math.PI * 0.1;
    addGeometry(bucket, 'Stone', archBlock(0, 1.35, -1.72, 1.52, 1.25, start, end, 0.28));
  }
  return {
    bucket,
    deckTiles,
    contract: {
      deckTop: AUTHOR.coreDeckTop, wrapperY: AUTHOR.coreWrapperY, worldDeckTop: AUTHOR.coreWorldDeckTop,
      deckRadius: AUTHOR.coreRadius, deckSides: 48, forward: '+Z', animatedRelicIncluded: false,
    },
  };
}

function addDistantArch(bucket, random, variant) {
  const centerZ = -0.62;
  const radius = 0.58 + variant * 0.025;
  for (const side of [-1, 1]) {
    if (variant === 2 && side === 1) continue;
    const height = range(random, 0.52, 0.82);
    addGeometry(bucket, 'Stone', bake(box(0.17, height, 0.18, 0.018), [side * radius, height / 2, centerZ]));
    addGeometry(bucket, 'Bronze', bake(box(0.21, 0.045, 0.22, 0.008), [side * radius, height * 0.7, centerZ]));
  }
  const blocks = 5;
  for (let index = 0; index < blocks; index += 1) {
    if ((variant + index) % 4 === 0) continue;
    const start = (index / blocks) * Math.PI + 0.025;
    const end = ((index + 1) / blocks) * Math.PI - 0.025;
    addGeometry(bucket, 'Stone', archBlock(0, 0.64, centerZ, radius + 0.17, radius - 0.03, start, end, 0.17));
  }
}

function buildBackground() {
  const bucket = new Map();
  const random = seededRandom(67001);
  const specs = [
    { angle: 0.18, radius: 16.2, top: -1.8, scale: 0.9, islandRadius: 1.75, depth: 2.8, arch: true },
    { angle: 0.93, radius: 18.1, top: -2.6, scale: 1.25, islandRadius: 1.9, depth: 2.9, arch: false },
    { angle: 1.71, radius: 20.4, top: -1.4, scale: 0.7, islandRadius: 1.55, depth: 2.25, arch: true },
    { angle: 2.48, radius: 22.3, top: -3.0, scale: 1.4, islandRadius: 2.05, depth: 2.05, arch: true },
    { angle: 3.22, radius: 17.4, top: -2.2, scale: 0.85, islandRadius: 1.65, depth: 3.1, arch: false },
    { angle: 3.98, radius: 21.2, top: -3.4, scale: 1.1, islandRadius: 1.8, depth: 2.25, arch: true },
    { angle: 4.74, radius: 23.4, top: -1.6, scale: 0.65, islandRadius: 1.45, depth: 3.7, arch: false },
    { angle: 5.48, radius: 19.2, top: -2.8, scale: 1.0, islandRadius: 1.7, depth: 3.0, arch: true },
  ];

  specs.forEach((spec, islandIndex) => {
    const x = Math.sin(spec.angle) * spec.radius;
    const z = Math.cos(spec.angle) * spec.radius;
    const transform = matrixFor([x, spec.top, z], [0, spec.angle + islandIndex * 0.37, 0], [spec.scale, spec.scale, spec.scale]);
    const apply = (geometry) => geometry.applyMatrix4(transform);
    const localDepth = spec.depth / spec.scale;
    const platform = organicOutline({ sx: 1, sz: 0.9 + (islandIndex % 3) * 0.06, lobes: 3 + islandIndex % 3, phase: islandIndex * 0.9, wear: 0.06 }, spec.islandRadius, 28);
    addGeometry(bucket, 'Ground', apply(rockIsland({
      top: -0.12, radius: spec.islandRadius * 1.03, depth: localDepth, segments: 14, seed: 67100 + islandIndex, jagged: 0.24,
    })));
    const distantFloor = loftPrism([
      { y: -0.18, points: scalePolygon(platform, 0.98) },
      { y: 0, points: platform },
    ]);
    weatherFloor(distantFloor, islandIndex % 2 ? '#818b87' : '#949c95', 67200 + islandIndex);
    addGeometry(bucket, 'Stone', apply(distantFloor));
    for (let fragment = 0; fragment < 2; fragment += 1) {
      const rim = torus(spec.islandRadius * (0.72 + fragment * 0.12), 0.028, 4, 18, Math.PI * 0.7);
      rim.rotateX(-Math.PI / 2);
      rim.rotateY(islandIndex + fragment * 2.2);
      addGeometry(bucket, 'Bronze', apply(rim.translate(0, -0.02, 0)));
    }
    if (spec.arch) {
      const archBucket = new Map();
      addDistantArch(archBucket, random, islandIndex % 3);
      for (const [role, geometries] of archBucket) {
        for (const geometry of geometries) addGeometry(bucket, role, apply(geometry));
      }
    } else {
      for (let column = 0; column < 3; column += 1) {
        const height = range(random, 0.42, 1.0);
        const columnX = -0.6 + column * 0.55;
        const columnZ = -0.45 + range(random, -0.15, 0.2);
        addGeometry(bucket, 'Stone', apply(box(0.2, height, 0.2, 0.02).translate(columnX, height / 2, columnZ)));
        addGeometry(bucket, 'Bronze', apply(box(0.24, 0.05, 0.24, 0.008).translate(columnX, height * 0.72, columnZ)));
      }
    }
    if (islandIndex % 2 === 0) {
      addGeometry(bucket, 'Cloth', apply(clothPanel(0.25, 0.58, 68000 + islandIndex).translate(0.82, 0.68, -0.25)));
      addGeometry(bucket, 'Bronze', apply(rodBetween(vec(0.67, 0.7, -0.25), vec(0.97, 0.7, -0.25), 0.018, 5)));
    }
    if (islandIndex % 3 === 0) {
      addGeometry(bucket, 'Inlay', apply(ringPrism(0.38, 0.34, 0.001, 0.018, 9)));
    }
    if (islandIndex % 2 === 1) {
      for (let shard = 0; shard < 3; shard += 1) {
        const angle = shard * 2.1 + islandIndex;
        addGeometry(bucket, 'Crystal', apply(bake(crystal(0.1, 0.55 + shard * 0.12, 5), [
          Math.cos(angle) * 0.72, -0.62, Math.sin(angle) * 0.72,
        ], [0.18, angle, -0.2])));
      }
    }
    for (let rubble = 0; rubble < 3; rubble += 1) {
      addGeometry(bucket, 'DarkStone', apply(bake(box(range(random, 0.12, 0.24), 0.12, range(random, 0.14, 0.26), 0.014), [
        range(random, -1.0, 1.0), 0.08, range(random, -0.85, 0.75),
      ], [range(random, -0.2, 0.2), range(random, 0, TAU), range(random, -0.15, 0.15)])));
    }
  });

  return {
    bucket,
    specs: specs.map((spec) => ({
      center: [
        Number((Math.sin(spec.angle) * spec.radius).toFixed(5)),
        spec.top,
        Number((Math.cos(spec.angle) * spec.radius).toFixed(5)),
      ],
      centerRadius: spec.radius,
      topY: spec.top,
      scale: spec.scale,
      depth: spec.depth,
    })),
    contract: {
      islandCount: AUTHOR.backgroundIslandCount,
      centerRadiusRange: [15, 25],
      worldYRange: [-6, 0],
      origin: [0, 0, 0],
    },
  };
}

function createScene() {
  const materials = makeMaterials();
  const scene = new THREE.Scene();
  scene.name = 'floating-ruins-kit';
  scene.userData = {
    format: 'floating-ruins-static-kit',
    schemaVersion: 1,
    materialRoles: ROLES,
    externalDependencies: false,
  };
  const authored = { modules: {}, roomFloorTilesMaxY: null, bridgeDeckMaxY: null, coreDeckMaxY: null, roomObstacleClearance: {} };

  const addModule = (name, geometrySource, contract) => {
    const parts = geometrySource instanceof Map ? [{ geometries: geometrySource, part: 'module' }] : geometrySource;
    const root = new THREE.Group();
    root.name = name;
    root.userData = { module: name, contract };
    const authoredGeometries = [];
    for (const { geometries, part } of parts) {
      for (const role of ROLES) {
        const geometry = geometries.get(role);
        if (!geometry) continue;
        const mesh = new THREE.Mesh(geometry, materials[role]);
        mesh.name = `${name}-${part}-${role}`;
        mesh.userData = { module: name, part, role };
        root.add(mesh);
        authoredGeometries.push(geometry);
      }
    }
    scene.add(root);
    authored.modules[name] = { geometries: authoredGeometries, contract };
    return root;
  };

  const landmarks = [
    buildSanctumLandmark(), buildReliquaryLandmark(), buildObservatoryLandmark(),
    buildGardenLandmark(), buildTideLandmark(), buildCrystalLandmark(),
  ];
  ROOM_NAMES.forEach((name, index) => {
    const base = buildRoomBase(index);
    const baseGeometries = mergeBuckets(base.bucket);
    const landmarkGeometries = mergeBuckets(landmarks[index].bucket);
    const allGeometries = [...baseGeometries.values(), ...landmarkGeometries.values()];
    const contract = {
      ...base.contract,
      variant: landmarks[index].name,
      landmark: landmarks[index].name,
      sharedBaseMeshCount: 0,
    };
    addModule(name, [
      { geometries: baseGeometries, part: 'base' },
      { geometries: landmarkGeometries, part: 'landmark' },
    ], contract);
    authored.roomObstacleClearance[name] = minObstacleRadius(allGeometries, AUTHOR.roomFloorTop);
    authored.roomFloorTilesMaxY = Math.max(authored.roomFloorTilesMaxY ?? -Infinity, maxGeometryY(base.floorTiles));
  });

  const bridge = buildBridge();
  addModule('bridge', mergeBuckets(bridge.bucket), bridge.contract);
  authored.bridgeDeckMaxY = maxGeometryY(bridge.deckSlabs);

  const core = buildCore();
  addModule('core-static', mergeBuckets(core.bucket), core.contract);
  authored.coreDeckMaxY = maxGeometryY(core.deckTiles);

  const background = buildBackground();
  addModule('background', mergeBuckets(background.bucket), background.contract);
  authored.modules.background.contract.islands = background.specs;

  return { scene, authored };
}

function parseGlb(buffer) {
  if (buffer.length < 12) throw new Error('GLB is shorter than its 12-byte header.');
  const magic = buffer.readUInt32LE(0);
  const version = buffer.readUInt32LE(4);
  const declaredLength = buffer.readUInt32LE(8);
  if (magic !== 0x46546c67) throw new Error(`Invalid GLB magic 0x${magic.toString(16)}.`);
  if (version !== 2) throw new Error(`Expected GLB version 2, received ${version}.`);
  if (declaredLength !== buffer.length) throw new Error(`Header length ${declaredLength} does not match file bytes ${buffer.length}.`);
  const chunks = [];
  let offset = 12;
  while (offset < buffer.length) {
    if (offset + 8 > buffer.length) throw new Error('Truncated GLB chunk header.');
    const length = buffer.readUInt32LE(offset);
    const type = buffer.readUInt32LE(offset + 4);
    const dataOffset = offset + 8;
    if (dataOffset + length > buffer.length) throw new Error('GLB chunk exceeds declared file length.');
    if (length % 4 !== 0) throw new Error(`GLB chunk ${type} is not 4-byte aligned.`);
    chunks.push({ type, length, dataOffset });
    offset = dataOffset + length;
  }
  if (offset !== buffer.length) throw new Error('GLB chunk lengths do not consume the file exactly.');
  if (chunks.length !== 2 || chunks[0].type !== 0x4e4f534a || chunks[1].type !== 0x004e4942) {
    throw new Error('Expected exactly one JSON chunk followed by one BIN chunk.');
  }
  const jsonChunk = chunks[0];
  const binChunk = chunks[1];
  const json = JSON.parse(buffer.subarray(jsonChunk.dataOffset, jsonChunk.dataOffset + jsonChunk.length).toString('utf8'));
  const bin = buffer.subarray(binChunk.dataOffset, binChunk.dataOffset + binChunk.length);
  return { json, bin, chunks };
}

function componentCount(type) {
  return ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 })[type];
}

function nodeLocalMatrix(node) {
  if (node.matrix) return new THREE.Matrix4().fromArray(node.matrix);
  const position = node.translation ?? [0, 0, 0];
  const rotation = node.rotation ?? [0, 0, 0, 1];
  const scale = node.scale ?? [1, 1, 1];
  return new THREE.Matrix4().compose(
    vec(...position),
    new THREE.Quaternion(...rotation),
    vec(...scale),
  );
}

function isIdentityMatrix(matrix) {
  const elements = matrix.elements;
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  return elements.every((value, index) => Math.abs(value - identity[index]) < 1e-7);
}

function meshTriangleCount(mesh, accessorCounts) {
  let triangles = 0;
  for (const primitive of mesh.primitives) {
    const mode = primitive.mode ?? 4;
    if (mode !== 4) throw new Error(`Unsupported primitive mode ${mode}; expected TRIANGLES.`);
    const accessorIndex = primitive.indices ?? primitive.attributes.POSITION;
    triangles += Math.floor((accessorCounts.get(accessorIndex) ?? 0) / 3);
  }
  return triangles;
}

function collectStats(glb, bytes, sha256) {
  const { json, bin, chunks } = glb;
  const accessorCounts = new Map((json.accessors ?? []).map((accessor, index) => [index, accessor.count]));
  const nodes = json.nodes ?? [];
  const meshes = json.meshes ?? [];
  const materials = json.materials ?? [];
  const scenes = json.scenes ?? [];
  const defaultScene = scenes[json.scene ?? 0];
  const roots = (defaultScene?.nodes ?? []).map((index) => nodes[index]);
  const rootNames = roots.map((node) => node.name);
  const moduleStats = {};
  for (const rootIndex of defaultScene?.nodes ?? []) {
    const root = nodes[rootIndex];
    const bounds = new THREE.Box3();
    let meshNodes = 0;
    let triangles = 0;
    let vertices = 0;
    const roles = new Set();
    const parts = new Set();
    const meshIndices = new Set();
    const baseMeshIndices = new Set();
    const landmarkMeshIndices = new Set();
    const visit = (index, parent) => {
      const node = nodes[index];
      const matrix = parent.clone().multiply(nodeLocalMatrix(node));
      if (node.mesh !== undefined) {
        meshNodes += 1;
        meshIndices.add(node.mesh);
        const role = node.extras?.role ?? null;
        const part = node.extras?.part ?? null;
        if (role) roles.add(role);
        if (part) parts.add(part);
        if (part === 'base') baseMeshIndices.add(node.mesh);
        if (part === 'landmark') landmarkMeshIndices.add(node.mesh);
        const mesh = meshes[node.mesh];
        triangles += meshTriangleCount(mesh, accessorCounts);
        for (const primitive of mesh.primitives) {
          const positionAccessor = json.accessors[primitive.attributes.POSITION];
          vertices += positionAccessor.count;
          const min = positionAccessor.min;
          const max = positionAccessor.max;
          if (min && max) {
            for (let corner = 0; corner < 8; corner += 1) {
              const point = vec(
                corner & 1 ? max[0] : min[0],
                corner & 2 ? max[1] : min[1],
                corner & 4 ? max[2] : min[2],
              ).applyMatrix4(matrix);
              bounds.expandByPoint(point);
            }
          }
        }
      }
      for (const child of node.children ?? []) visit(child, matrix);
    };
    visit(rootIndex, new THREE.Matrix4());
    moduleStats[root.name] = {
      rootNodeIndex: rootIndex,
      rootOrigin: isIdentityMatrix(nodeLocalMatrix(root)),
      nodes: (() => {
        let count = 0;
        const countNodes = (index) => {
          count += 1;
          for (const child of nodes[index].children ?? []) countNodes(child);
        };
        countNodes(rootIndex);
        return count;
      })(),
      meshNodes,
      uniqueMeshDefinitions: meshIndices.size,
      meshIndices: [...meshIndices].sort((a, b) => a - b),
      baseMeshIndices: [...baseMeshIndices].sort((a, b) => a - b),
      landmarkMeshIndices: [...landmarkMeshIndices].sort((a, b) => a - b),
      roles: [...roles].sort(),
      parts: [...parts].sort(),
      triangles,
      vertices,
      bounds: bounds.isEmpty() ? null : {
        min: bounds.min.toArray().map((value) => Number(value.toFixed(5))),
        max: bounds.max.toArray().map((value) => Number(value.toFixed(5))),
      },
    };
  }

  const materialStats = materials.map((material) => ({
    name: material.name,
    kind: material.extensions?.KHR_materials_unlit ? 'Basic' : 'Standard',
    pbrMetallicRoughness: material.pbrMetallicRoughness ?? null,
  }));
  const uniqueTriangleDefinitions = meshes.reduce((sum, mesh) => sum + meshTriangleCount(mesh, accessorCounts), 0);
  const totalTriangles = Object.values(moduleStats).reduce((sum, module) => sum + module.triangles, 0);
  const totalMeshNodes = Object.values(moduleStats).reduce((sum, module) => sum + module.meshNodes, 0);
  const stats = {
    file: 'client/public/assets/maps/floating-ruins.glb',
    bytes,
    sha256,
    glb: {
      magic: 'glTF',
      version: json.asset?.version ?? null,
      generator: json.asset?.generator ?? null,
      chunks: chunks.map((chunk) => ({
        type: chunk.type === 0x4e4f534a ? 'JSON' : 'BIN',
        bytes: chunk.length,
      })),
      binaryChunkBytes: bin.length,
    },
    counts: {
      scenes: scenes.length,
      nodes: nodes.length,
      moduleRoots: roots.length,
      meshDefinitions: meshes.length,
      meshNodes: totalMeshNodes,
      uniqueGeometryTriangles: uniqueTriangleDefinitions,
      instantiatedTriangles: totalTriangles,
      materials: materials.length,
      buffers: (json.buffers ?? []).length,
      bufferViews: (json.bufferViews ?? []).length,
      accessors: (json.accessors ?? []).length,
      images: (json.images ?? []).length,
      textures: (json.textures ?? []).length,
      samplers: (json.samplers ?? []).length,
      animations: (json.animations ?? []).length,
      skins: (json.skins ?? []).length,
      cameras: (json.cameras ?? []).length,
    },
    materialRoles: materialStats.map((material) => material.name).sort(),
    materials: materialStats,
    modules: moduleStats,
    topLevelNodeNames: rootNames,
  };
  return stats;
}

function collectTextureKeys(value, path = '', result = []) {
  if (!value || typeof value !== 'object') return result;
  for (const [key, child] of Object.entries(value)) {
    const nextPath = path ? `${path}.${key}` : key;
    if (/texture/i.test(key) && child !== null && child !== undefined) result.push(nextPath);
    collectTextureKeys(child, nextPath, result);
  }
  return result;
}

function collectUris(value, path = '', result = []) {
  if (!value || typeof value !== 'object') return result;
  for (const [key, child] of Object.entries(value)) {
    const nextPath = path ? `${path}.${key}` : key;
    if (key === 'uri' && typeof child === 'string' && !child.startsWith('data:')) result.push({ path: nextPath, uri: child });
    collectUris(child, nextPath, result);
  }
  return result;
}

function validate(glb, stats, authored) {
  const { json, bin } = glb;
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok: Boolean(ok), detail });

  add('glb-header', stats.glb.magic === 'glTF' && ['2', '2.0'].includes(stats.glb.version) && stats.glb.chunks.length === 2, 'magic=glTF, version=2, JSON+BIN chunks consume the exact declared byte length');
  add('required-top-level-nodes', MODULE_NAMES.every((name) => stats.topLevelNodeNames.includes(name)) && stats.topLevelNodeNames.length === MODULE_NAMES.length, stats.topLevelNodeNames.join(', '));
  add('identity-module-pivots', MODULE_NAMES.every((name) => stats.modules[name]?.rootOrigin), 'all nine module roots have identity local transforms');
  add('seven-shared-material-roles', stats.counts.materials === 7 && ROLES.every((role) => stats.materialRoles.includes(role)), stats.materialRoles.join(', '));
  add('standard-basic-materials', stats.materials.every((material) => material.kind === 'Standard' || (material.name === 'Inlay' && material.kind === 'Basic')), stats.materials.map((material) => `${material.name}:${material.kind}`).join(', '));
  add('zero-images-textures-samplers', stats.counts.images === 0 && stats.counts.textures === 0 && stats.counts.samplers === 0, `images=${stats.counts.images}, textures=${stats.counts.textures}, samplers=${stats.counts.samplers}`);
  add('no-material-texture-references', collectTextureKeys(json.materials).length === 0, collectTextureKeys(json.materials).join(', ') || 'none');
  add('zero-animations-skins-cameras', stats.counts.animations === 0 && stats.counts.skins === 0 && stats.counts.cameras === 0, `animations=${stats.counts.animations}, skins=${stats.counts.skins}, cameras=${stats.counts.cameras}`);
  const primitives = (json.meshes ?? []).flatMap((mesh) => mesh.primitives);
  const quantizedPositions = primitives.every((primitive) => json.accessors[primitive.attributes.POSITION]?.componentType === 5122);
  const quantizedNormals = primitives.every((primitive) => {
    const accessor = json.accessors[primitive.attributes.NORMAL];
    return accessor?.componentType === 5122 && accessor.normalized === true;
  });
  const quantizedColors = primitives.every((primitive) => {
    const index = primitive.attributes.COLOR_0;
    if (index === undefined) return true;
    const accessor = json.accessors[index];
    return accessor?.componentType === 5121 && accessor.normalized === true;
  });
  add('quantized-geometry', json.extensionsRequired?.includes('KHR_mesh_quantization')
    && quantizedPositions && quantizedNormals && quantizedColors,
  `positions=${primitives.length}, normals=${primitives.length}, colors=${primitives.filter((primitive) => primitive.attributes.COLOR_0 !== undefined).length}`);
  const uris = collectUris(json);
  add('no-external-uris', uris.length === 0, uris.map((entry) => entry.path).join(', ') || 'none');
  add('single-binary-buffer', stats.counts.buffers === 1 && stats.glb.binaryChunkBytes > 0 && (json.buffers?.[0]?.byteLength ?? 0) <= bin.length, `buffers=${stats.counts.buffers}, bufferViews=${stats.counts.bufferViews}, accessors=${stats.counts.accessors}, BIN=${bin.length} bytes`);

  const accessorProblems = [];
  (json.accessors ?? []).forEach((accessor, index) => {
    const components = componentCount(accessor.type);
    if (!components) accessorProblems.push(`accessor ${index}: unknown type ${accessor.type}`);
    for (const key of ['min', 'max']) {
      if (accessor[key] === undefined) continue;
      if (!Array.isArray(accessor[key]) || accessor[key].length !== components || accessor[key].some((value) => !Number.isFinite(value))) {
        accessorProblems.push(`accessor ${index}: invalid ${key}`);
      }
    }
    if (accessor.type === 'VEC3' && accessor.componentType !== 5126 && (!accessor.min || !accessor.max)) {
      accessorProblems.push(`accessor ${index}: quantized VEC3 lacks min/max`);
    }
  });
  add('finite-accessor-min-max', accessorProblems.length === 0, accessorProblems.join('; ') || `${stats.counts.accessors} accessors checked`);

  const bufferViewProblems = [];
  (json.bufferViews ?? []).forEach((view, index) => {
    const end = (view.byteOffset ?? 0) + view.byteLength;
    if (view.buffer !== 0 || end > bin.length) bufferViewProblems.push(`bufferView ${index} exceeds BIN`);
  });
  add('buffer-view-ranges', bufferViewProblems.length === 0, bufferViewProblems.join('; ') || `${stats.counts.bufferViews} buffer views fit the BIN chunk`);

  const roomBaseSets = ROOM_NAMES.map((name) => JSON.stringify(stats.modules[name].baseMeshIndices));
  add('room-variants-have-independent-bases', new Set(roomBaseSets).size === 6 && ROOM_NAMES.every((name) => stats.modules[name].baseMeshIndices.length >= 3), ROOM_NAMES.map((name) => `${name}:${stats.modules[name].baseMeshIndices.join(',')}`).join(' | '));
  add('room-variants-have-distinct-landmarks', new Set(ROOM_NAMES.map((name) => JSON.stringify(stats.modules[name].landmarkMeshIndices))).size === 6, ROOM_NAMES.map((name) => `${name}:${stats.modules[name].landmarkMeshIndices.join(',')}`).join(' | '));
  add('room-floor-height', Math.abs(authored.roomFloorTilesMaxY - AUTHOR.roomFloorTop) < 1e-5, `tile top=${authored.roomFloorTilesMaxY}`);
  add('room-open-spawn-radius', ROOM_NAMES.every((name) => authored.roomObstacleClearance[name] > AUTHOR.openRadius), ROOM_NAMES.map((name) => `${name} obstacle min radius=${authored.roomObstacleClearance[name]}`).join('; '));
  add('bridge-deck-contract', Math.abs(authored.bridgeDeckMaxY - AUTHOR.bridgeDeckTop) < 1e-5, `width=${AUTHOR.bridgeWidth}, deck top=${authored.bridgeDeckMaxY}, canonical length=${AUTHOR.bridgeCanonicalLength}`);
  add('core-deck-contract', Math.abs(authored.coreDeckMaxY - AUTHOR.coreDeckTop) < 1e-5 && Math.abs(AUTHOR.coreWrapperY + AUTHOR.coreDeckTop - AUTHOR.coreWorldDeckTop) < 1e-6, `local=${authored.coreDeckMaxY}, wrapper=${AUTHOR.coreWrapperY}, world=${AUTHOR.coreWorldDeckTop}`);
  add('core-has-no-relic', !Object.keys(stats.modules).some((name) => /relic/i.test(name)) && !json.nodes.some((node) => /relic/i.test(node.name ?? '')), 'no module or node is named as a relic');
  const backgroundBounds = stats.modules.background.bounds;
  add('background-island-count', authored.modules.background.contract.islands.length === 8, `${authored.modules.background.contract.islands.length} islands`);
  add('background-center-radii', authored.modules.background.contract.islands.every((island) => island.centerRadius >= 15 && island.centerRadius <= 25), authored.modules.background.contract.islands.map((island) => island.centerRadius).join(', '));
  add('background-world-height', backgroundBounds.min[1] >= -6 && backgroundBounds.max[1] <= 0, `Y=[${backgroundBounds.min[1]}, ${backgroundBounds.max[1]}]`);

  const targets = [
    { name: 'file-bytes', target: 1500000, actual: stats.bytes, comparator: '<=', ok: stats.bytes <= 1500000 },
    ...ROOM_NAMES.map((name) => ({ name: `${name}-triangles`, target: 4500, actual: stats.modules[name].triangles, comparator: '<=', ok: stats.modules[name].triangles <= 4500 })),
    { name: 'core-triangles', target: 9000, actual: stats.modules['core-static'].triangles, comparator: '<=', ok: stats.modules['core-static'].triangles <= 9000 },
    { name: 'background-triangles', target: 10000, actual: stats.modules.background.triangles, comparator: '<=', ok: stats.modules.background.triangles <= 10000 },
    { name: 'whole-kit-triangles', target: 45000, actual: stats.counts.instantiatedTriangles, comparator: '<=', ok: stats.counts.instantiatedTriangles <= 45000 },
    { name: 'material-count', target: 7, actual: stats.counts.materials, comparator: '<=', ok: stats.counts.materials <= 7 },
    ...ROOM_NAMES.map((name) => ({ name: `${name}-mesh-nodes`, target: 7, actual: stats.modules[name].meshNodes, comparator: '<=', ok: stats.modules[name].meshNodes <= 7, ideal: true })),
    { name: 'core-mesh-nodes', target: 12, actual: stats.modules['core-static'].meshNodes, comparator: '<=', ok: stats.modules['core-static'].meshNodes <= 12, ideal: true },
    { name: 'background-mesh-nodes', target: 12, actual: stats.modules.background.meshNodes, comparator: '<=', ok: stats.modules.background.meshNodes <= 12, ideal: true },
  ];
  const errors = checks.filter((check) => !check.ok).map((check) => `${check.name}: ${check.detail}`);
  const targetErrors = targets.filter((target) => !target.ok && !target.ideal).map((target) => `${target.name}: ${target.actual} ${target.comparator} ${target.target}`);
  const warnings = targets.filter((target) => !target.ok && target.ideal).map((target) => `${target.name}: ${target.actual} ${target.comparator} ${target.target}`);
  errors.push(...targetErrors);
  return { checks, targets, errors, warnings, ok: errors.length === 0 };
}

function stableJson(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

async function main() {
  await mkdir(dirname(GLB_PATH), { recursive: true });
  await mkdir(dirname(MANIFEST_PATH), { recursive: true });
  const { scene, authored } = createScene();
  quantizeSceneForExport(scene);
  const exporter = new GLTFExporter();
  const output = await exporter.parseAsync(scene, {
    binary: true,
    trs: true,
    onlyVisible: true,
    animations: [],
    maxTextureSize: 1,
    includeCustomExtensions: false,
  });
  if (!(output instanceof ArrayBuffer)) throw new Error('GLTFExporter did not return binary GLB data.');
  const glbBuffer = Buffer.from(output);
  await writeFile(GLB_PATH, glbBuffer);
  const sha256 = createHash('sha256').update(glbBuffer).digest('hex');
  const glb = parseGlb(glbBuffer);
  const stats = collectStats(glb, glbBuffer.length, sha256);
  const validation = validate(glb, stats, authored);

  const manifest = {
    schemaVersion: 1,
    asset: 'floating-ruins-static-kit',
    generator: {
      script: 'scripts/build-map-glb.mjs',
      threeRevision: THREE.REVISION,
      exporter: 'GLTFExporter',
      geometryMerge: 'BufferGeometryUtils.mergeGeometries',
      geometryEncoding: 'KHR_mesh_quantization: Int16 positions at 1/1000 unit, Int16 normals, Uint8 vertex colors',
      deterministic: true,
      seedStrategy: 'fixed per-module unsigned seeds; no Date, UUID, network, or texture input',
    },
    contract: AUTHOR,
    stats,
    sharedResources: {
      materialRoles: ROLES,
      roomBaseMeshIndices: stats.modules['room-0'].baseMeshIndices,
      roomVariants: ROOM_NAMES.map((name) => ({
        name,
        baseMeshIndices: stats.modules[name].baseMeshIndices,
        landmarkMeshIndices: stats.modules[name].landmarkMeshIndices,
      })),
    },
    authoredValidation: {
      roomFloorTilesMaxY: authored.roomFloorTilesMaxY,
      bridgeDeckMaxY: authored.bridgeDeckMaxY,
      coreDeckMaxY: authored.coreDeckMaxY,
      roomObstacleClearance: authored.roomObstacleClearance,
      backgroundIslands: authored.modules.background.contract.islands,
    },
  };
  const validationFile = {
    schemaVersion: 1,
    ok: validation.ok,
    asset: 'client/public/assets/maps/floating-ruins.glb',
    sha256,
    stats,
    checks: validation.checks,
    targets: validation.targets,
    errors: validation.errors,
    warnings: validation.warnings,
  };
  await writeFile(MANIFEST_PATH, stableJson(manifest));
  await writeFile(VALIDATION_PATH, stableJson(validationFile));

  console.log(JSON.stringify({
    ok: validation.ok,
    glb: GLB_PATH,
    manifest: MANIFEST_PATH,
    validation: VALIDATION_PATH,
    bytes: stats.bytes,
    sha256,
    triangles: stats.modules,
    counts: stats.counts,
    errors: validation.errors,
    warnings: validation.warnings,
  }, null, 2));
  if (!validation.ok) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

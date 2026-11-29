import { mkdir, writeFile } from 'node:fs/promises';
import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) { this.result = await blob.arrayBuffer(); this.onloadend?.(); }
};

const kit = new T.Group();
kit.name = 'TidalHarborKit';
const mat = (name, color, roughness = 0.8, metalness = 0.05, emissive = 0x000000, intensity = 0) =>
  new T.MeshStandardMaterial({ name, color, roughness, metalness, emissive, emissiveIntensity: intensity });
const stone = mat('Salt stained limestone', 0x9aa7a5, 0.9);
const stoneLight = mat('Pale cut stone', 0xbcc4ba, 0.86);
const stoneDark = mat('Wet basalt', 0x3d555b, 0.92);
const iron = mat('Verdigris iron', 0x28434a, 0.58, 0.42);
const brass = mat('Aged brass', 0xb68b48, 0.42, 0.62);
const wood = mat('Tarred harbor timber', 0x665346, 0.88);
const woodLight = mat('Weathered deck boards', 0x90775b, 0.9);
const woodDark = mat('Deep plank seams', 0x362f2b, 0.96);
const rope = mat('Hemp rope', 0xa18b62, 0.98);
const red = mat('Signal red enamel', 0xa84b42, 0.62, 0.12);
const glass = mat('Warm lantern glass', 0xffd58a, 0.2, 0.05, 0xff9d3c, 1.25);
const cyan = mat('Tide crystal', 0x70e5df, 0.24, 0.2, 0x2cbcb5, 1.1);
const foam = mat('Sea foam', 0x9bc6c6, 0.7);
const leaf = mat('Dried kelp', 0x536b4d, 0.95);
const fish = mat('Silver fish', 0x9badb1, 0.42, 0.45);

function mesh(parent, name, geometry, material, xyz = [0, 0, 0], rot = [0, 0, 0]) {
  const object = new T.Mesh(geometry, material);
  object.name = name;
  object.position.set(...xyz);
  object.rotation.set(...rot);
  parent.add(object);
  return object;
}
function box(parent, name, material, size, xyz, radius = 0.02, rot) {
  return mesh(parent, name, new RoundedBoxGeometry(...size, 1, radius), material, xyz, rot);
}
function cylinder(parent, name, material, top, bottom, height, segments, xyz, rot) {
  return mesh(parent, name, new T.CylinderGeometry(top, bottom, height, segments), material, xyz, rot);
}
function ring(parent, name, material, radius, tube, xyz, rot = [Math.PI / 2, 0, 0], arc = Math.PI * 2) {
  return mesh(parent, name, new T.TorusGeometry(radius, tube, 6, 28, arc), material, xyz, rot);
}
function ropeCoil(parent, xyz, radius = 0.2) {
  for (let index = 0; index < 3; index++) {
    ring(parent, 'Coiled mooring rope', rope, radius + index * 0.035, 0.018,
      [xyz[0], xyz[1] + index * 0.025, xyz[2]]);
  }
}
function netRack(parent, xyz, rotation = 0) {
  const rack = new T.Group();
  rack.position.set(...xyz);
  rack.rotation.y = rotation;
  parent.add(rack);
  for (const x of [-0.36, 0.36]) box(rack, 'Net rack upright', woodDark, [0.055, 0.82, 0.055], [x, 0.41, 0], 0.008);
  box(rack, 'Net rack crossbar', woodDark, [0.8, 0.055, 0.055], [0, 0.8, 0], 0.008);
  for (let index = 0; index < 7; index++) {
    box(rack, 'Fishing net cord', rope, [0.012, 0.68, 0.012],
      [-0.3 + index * 0.1, 0.43, 0], 0.002, [0, 0, (index % 2 ? 1 : -1) * 0.08]);
  }
  for (let index = 0; index < 5; index++) {
    box(rack, 'Fishing net mesh', rope, [0.66, 0.012, 0.012], [0, 0.15 + index * 0.13, 0], 0.002);
  }
  return rack;
}
function crate(parent, xyz, scale = 1, rotation = 0) {
  const group = new T.Group();
  group.position.set(...xyz);
  group.rotation.y = rotation;
  group.scale.setScalar(scale);
  parent.add(group);
  box(group, 'Crate body', woodLight, [0.64, 0.58, 0.64], [0, 0.29, 0], 0.025);
  for (const z of [-0.29, 0.29]) {
    for (const x of [-0.25, 0.25]) box(group, 'Crate corner brace', woodDark, [0.07, 0.6, 0.07], [x, 0.29, z], 0.01);
    box(group, 'Crate cross rail', wood, [0.68, 0.07, 0.05], [0, 0.12, z], 0.008);
    box(group, 'Crate cross rail', wood, [0.68, 0.07, 0.05], [0, 0.46, z], 0.008);
  }
  return group;
}
function bollard(parent, xyz, rotation = 0) {
  const group = new T.Group();
  group.position.set(...xyz);
  group.rotation.y = rotation;
  parent.add(group);
  cylinder(group, 'Mooring foot', stoneDark, 0.18, 0.21, 0.1, 10, [0, 0.05, 0]);
  cylinder(group, 'Mooring post', iron, 0.09, 0.12, 0.43, 10, [0, 0.27, 0]);
  cylinder(group, 'Mooring cap', brass, 0.14, 0.14, 0.07, 10, [0, 0.5, 0]);
  ring(group, 'Mooring ring', brass, 0.14, 0.022, [0, 0.35, 0]);
  return group;
}
function lamp(parent, xyz, height = 1.1) {
  cylinder(parent, 'Harbor lamp post', iron, 0.025, 0.045, height, 8, [xyz[0], xyz[1] + height / 2, xyz[2]]);
  box(parent, 'Harbor lamp housing', iron, [0.2, 0.24, 0.2], [xyz[0], xyz[1] + height, xyz[2]], 0.025);
  box(parent, 'Harbor lamp glass', glass, [0.13, 0.15, 0.13], [xyz[0], xyz[1] + height, xyz[2] + 0.01], 0.012);
  mesh(parent, 'Harbor lamp cap', new T.ConeGeometry(0.17, 0.12, 4), iron,
    [xyz[0], xyz[1] + height + 0.17, xyz[2]], [0, Math.PI / 4, 0]);
}

const lighthouse = new T.Group();
lighthouse.name = 'LighthouseRoot';
kit.add(lighthouse);
cylinder(lighthouse, 'Foundation course', stoneDark, 0.94, 1.02, 0.3, 16, [0, 0.15, 0]);
cylinder(lighthouse, 'Tower shaft', stone, 0.48, 0.72, 3.2, 16, [0, 1.75, 0]);
for (const [y, radius] of [[0.38, 0.75], [1.15, 0.66], [2.15, 0.59], [3.18, 0.52]]) {
  cylinder(lighthouse, 'Stone string course', stoneLight, radius, radius + 0.025, 0.1, 16, [0, y, 0]);
}
for (let i = 0; i < 16; i++) {
  const angle = i * Math.PI / 8;
  const radius = 0.7 - (i % 4) * 0.008;
  box(lighthouse, 'Quoined corner', i % 2 ? stoneLight : stoneDark, [0.11, 0.19, 0.08],
    [Math.sin(angle) * radius, 0.58 + (i % 3) * 0.88, Math.cos(angle) * radius], 0.012, [0, angle, 0]);
}
for (const [y, angle] of [[1.55, 0], [2.55, Math.PI]]) {
  const x = Math.sin(angle) * 0.62, z = Math.cos(angle) * 0.62;
  box(lighthouse, 'Arched window surround', stoneLight, [0.25, 0.46, 0.09], [x, y, z], 0.06, [0, angle, 0]);
  box(lighthouse, 'Arched window', iron, [0.15, 0.32, 0.1], [x, y, z + Math.cos(angle) * 0.02], 0.05, [0, angle, 0]);
}
const clock = new T.Group();
clock.name = 'ClockFace';
clock.position.set(0, 2.52, 0.565);
lighthouse.add(clock);
cylinder(clock, 'Clock bezel', brass, 0.33, 0.33, 0.07, 32, [0, 0, 0], [Math.PI / 2, 0, 0]);
cylinder(clock, 'Clock dial', stoneLight, 0.285, 0.285, 0.075, 32, [0, 0, 0.015], [Math.PI / 2, 0, 0]);
for (let i = 0; i < 12; i++) {
  const angle = i * Math.PI / 6;
  box(clock, 'Clock hour mark', iron, [0.018, 0.055, 0.012],
    [Math.sin(angle) * 0.235, Math.cos(angle) * 0.235, 0.06], 0.003, [0, 0, -angle]);
}
const handPivot = new T.Group();
handPivot.name = 'tidal-dynamic-clock';
clock.add(handPivot);
box(handPivot, 'Clock hand', iron, [0.025, 0.23, 0.025], [0, 0.09, 0.075], 0.006);
cylinder(handPivot, 'Clock pin', brass, 0.035, 0.035, 0.03, 12, [0, 0, 0.08], [Math.PI / 2, 0, 0]);
cylinder(lighthouse, 'Gallery underside', stoneDark, 0.82, 0.62, 0.18, 16, [0, 3.42, 0]);
cylinder(lighthouse, 'Gallery deck', iron, 0.86, 0.86, 0.12, 16, [0, 3.55, 0]);
for (let i = 0; i < 16; i++) {
  const angle = i * Math.PI / 8;
  cylinder(lighthouse, 'Gallery baluster', iron, 0.016, 0.016, 0.36, 6,
    [Math.sin(angle) * 0.81, 3.77, Math.cos(angle) * 0.81]);
}
ring(lighthouse, 'Gallery handrail', brass, 0.81, 0.025, [0, 3.96, 0]);
for (let i = 0; i < 8; i++) {
  const angle = i * Math.PI / 4;
  cylinder(lighthouse, 'Lantern mullion', iron, 0.025, 0.025, 0.7, 6,
    [Math.sin(angle) * 0.48, 3.98, Math.cos(angle) * 0.48]);
}
const beacon = cylinder(lighthouse, 'tidal-dynamic-beacon', glass, 0.46, 0.46, 0.64, 16, [0, 3.98, 0]);
beacon.name = 'tidal-dynamic-beacon';
cylinder(lighthouse, 'Lantern cornice', iron, 0.6, 0.6, 0.12, 16, [0, 4.35, 0]);
mesh(lighthouse, 'Lantern roof', new T.ConeGeometry(0.76, 0.58, 16), iron, [0, 4.69, 0]);
for (let i = 0; i < 8; i++) {
  const angle = i * Math.PI / 4;
  box(lighthouse, 'Roof rib', brass, [0.035, 0.6, 0.035],
    [Math.sin(angle) * 0.36, 4.68, Math.cos(angle) * 0.36], 0.008, [Math.cos(angle) * 0.6, 0, -Math.sin(angle) * 0.6]);
}
cylinder(lighthouse, 'Roof finial', brass, 0.025, 0.06, 0.34, 8, [0, 5.08, 0]);
mesh(lighthouse, 'Weather vane', new T.OctahedronGeometry(0.1), brass, [0, 5.28, 0]);
box(lighthouse, 'Entrance lintel', stoneLight, [0.5, 0.13, 0.2], [0, 0.95, 0.7], 0.025);
box(lighthouse, 'Entrance door', woodDark, [0.34, 0.72, 0.12], [0, 0.55, 0.71], 0.04);
ring(lighthouse, 'Door pull', brass, 0.045, 0.009, [0.1, 0.55, 0.79], [0, 0, 0]);
crate(lighthouse, [-0.92, 0, 0.4], 0.55, 0.3);
bollard(lighthouse, [0.88, 0, 0.48], -0.4);
for (let i = 0; i < 12; i++) {
  const angle = i * Math.PI / 6;
  box(lighthouse, 'Foundation ashlar', i % 2 ? stoneLight : stone, [0.24, 0.16, 0.13],
    [Math.sin(angle) * 0.92, 0.34, Math.cos(angle) * 0.92], 0.025, [0, angle, 0]);
}
for (const side of [-1, 1]) {
  cylinder(lighthouse, 'Lantern stay anchor', brass, 0.045, 0.045, 0.16, 8,
    [side * 0.63, 3.56, 0]);
  cylinder(lighthouse, 'Lantern guy stay', iron, 0.009, 0.009, 1.08, 5,
    [side * 0.34, 4.02, 0], [0, 0, side * 0.48]);
}
box(lighthouse, 'Tide signal plate', brass, [0.34, 0.22, 0.045], [-0.5, 1.12, 0.46], 0.025, [0, -0.65, 0]);
box(lighthouse, 'Tide signal enamel', cyan, [0.23, 0.055, 0.05], [-0.5, 1.12, 0.49], 0.012, [0, -0.65, 0]);

const dock = new T.Group();
dock.name = 'DockRoot';
kit.add(dock);
cylinder(dock, 'tidal-dock-deck', wood, 2.3, 2.38, 0.18, 32, [0, 0, 0]);
cylinder(dock, 'Dock stone footing', stoneDark, 2.12, 2.28, 0.42, 32, [0, -0.28, 0]);
for (let i = 0; i < 16; i++) {
  const angle = i * Math.PI / 8;
  box(dock, 'Footing facing stone', i % 3 ? stone : stoneLight, [0.3, 0.2, 0.14],
    [Math.sin(angle) * 2.13, -0.27, Math.cos(angle) * 2.13], 0.035, [0, angle, 0]);
}
for (let i = -7; i <= 7; i++) {
  const z = i * 0.285;
  const half = Math.sqrt(Math.max(0, 2.27 ** 2 - z ** 2));
  box(dock, 'Deck board seam', woodDark, [half * 2, 0.014, 0.025], [0, 0.097, z], 0.004);
  if (i % 2 === 0) {
    box(dock, 'Weathered board highlight', woodLight, [half * 1.86, 0.008, 0.055], [0, 0.098, z + 0.11], 0.003);
    for (const x of [-half + 0.08, half - 0.08]) cylinder(dock, 'Deck nail', iron, 0.014, 0.014, 0.012, 6, [x, 0.11, z]);
  }
}
ring(dock, 'Dock edge binding', iron, 2.28, 0.045, [0, 0.02, 0]);
for (let i = 0; i < 10; i++) {
  const angle = i * Math.PI / 5 + 0.15;
  cylinder(dock, 'Support pile', woodDark, 0.1, 0.14, 1.4, 8,
    [Math.sin(angle) * 2.25, -0.58, Math.cos(angle) * 2.25], [Math.sin(angle) * 0.06, 0, -Math.cos(angle) * 0.06]);
  ring(dock, 'Pile rope', rope, 0.12, 0.018, [Math.sin(angle) * 2.25, -0.12, Math.cos(angle) * 2.25]);
}
crate(dock, [-1.25, 0.1, -1.3], 0.75, 0.2);
crate(dock, [-0.66, 0.1, -1.52], 0.5, -0.18);
crate(dock, [1.35, 0.1, -1.22], 0.58, 0.5);
bollard(dock, [-1.65, 0.1, 0.82], -0.4);
bollard(dock, [1.62, 0.1, 0.86], 0.4);
bollard(dock, [0.1, 0.1, -1.95], Math.PI);
lamp(dock, [1.78, 0.1, -0.35], 1.15);
const barrel = new T.Group();
barrel.position.set(-1.75, 0.1, -0.25);
dock.add(barrel);
cylinder(barrel, 'Pickling barrel', woodLight, 0.22, 0.22, 0.5, 12, [0, 0.25, 0]);
for (const y of [0.08, 0.42]) ring(barrel, 'Barrel hoop', iron, 0.222, 0.018, [0, y, 0]);
for (let i = 0; i < 3; i++) {
  mesh(dock, 'Dried fish', new T.ConeGeometry(0.055, 0.28, 6), fish,
    [0.65 + i * 0.11, 0.13, -1.55], [Math.PI / 2, 0, 0.3]);
}
for (let i = 0; i < 4; i++) {
  box(dock, 'Kelp bundle', leaf, [0.22, 0.035, 0.12], [1.6, 0.13, 0.1 + i * 0.08], 0.015, [0, i * 0.5, 0]);
}
ropeCoil(dock, [-1.1, 0.12, 1.45], 0.18);
ropeCoil(dock, [1.12, 0.12, 1.5], 0.14);
netRack(dock, [1.18, 0.1, -1.5], -0.18);
box(dock, 'Dock registration plaque', brass, [0.46, 0.2, 0.05], [0, 0.27, 2.17], 0.025);
box(dock, 'Dock registration mark', cyan, [0.29, 0.055, 0.055], [0, 0.27, 2.205], 0.012);
for (const angle of [0.35, 1.25, 2.15, 3.6, 4.55, 5.55]) {
  const x = Math.sin(angle) * 2.26, z = Math.cos(angle) * 2.26;
  cylinder(dock, 'Edge fender post', woodDark, 0.07, 0.09, 0.34, 8, [x, 0.17, z]);
  box(dock, 'Quay fender', rope, [0.18, 0.24, 0.1], [x, 0.08, z + 0.05], 0.035, [0, angle, 0]);
}

const bridge = new T.Group();
bridge.name = 'BridgeRoot';
kit.add(bridge);
box(bridge, 'tidal-bridge-deck', wood, [1.35, 0.2, 1], [0, 0, 0], 0.025);
for (let i = 0; i < 10; i++) box(bridge, 'Bridge plank seam', woodDark, [1.24, 0.014, 0.012], [0, 0.108, -0.45 + i * 0.1], 0.002);
for (const x of [-0.62, 0.62]) {
  box(bridge, 'Bridge stringer', iron, [0.08, 0.16, 1], [x, -0.08, 0], 0.015);
  box(bridge, 'Bridge handrail', brass, [0.05, 0.05, 1], [x, 0.42, 0], 0.015);
  box(bridge, 'Bridge lower rail', iron, [0.04, 0.04, 1], [x, 0.2, 0], 0.01);
  for (const z of [-0.46, 0, 0.46]) box(bridge, 'Bridge baluster', iron, [0.045, 0.42, 0.045], [x, 0.22, z], 0.008);
}
for (let index = 0; index < 6; index++) {
  const x = index % 2 ? 0.57 : -0.57;
  const z = -0.4 + Math.floor(index / 2) * 0.4;
  cylinder(bridge, 'Rail bolt', brass, 0.025, 0.025, 0.018, 6, [x, 0.45, z]);
}
box(bridge, 'Bridge tide marker', brass, [0.22, 0.025, 0.18], [0, 0.12, 0], 0.012);
box(bridge, 'Bridge tide inlay', cyan, [0.11, 0.028, 0.07], [0, 0.13, 0], 0.008);
const barrier = new T.Group();
barrier.name = 'tidal-bridge-barrier';
bridge.add(barrier);
box(barrier, 'Barrier warning stripe', red, [1.42, 0.16, 0.09], [0, 0.43, 0], 0.015);
for (const x of [-0.58, 0.58]) box(barrier, 'Barrier post', iron, [0.1, 0.58, 0.1], [x, 0.2, 0], 0.015);
barrier.visible = false;

const vent = new T.Group();
vent.name = 'VentRoot';
kit.add(vent);
cylinder(vent, 'Vent well', stoneDark, 0.35, 0.42, 0.16, 12, [0, 0.08, 0]);
ring(vent, 'Vent rim', brass, 0.34, 0.04, [0, 0.18, 0]);
for (let i = -2; i <= 2; i++) box(vent, 'Vent grate', iron, [0.5 - Math.abs(i) * 0.06, 0.035, 0.045], [0, 0.19, i * 0.1], 0.008);
cylinder(vent, 'Vent chimney', iron, 0.09, 0.14, 0.38, 10, [0, 0.25, 0]);
ring(vent, 'Vent chimney lip', brass, 0.11, 0.025, [0, 0.45, 0]);

const supply = new T.Group();
supply.name = 'SupplyRoot';
kit.add(supply);
crate(supply, [0, 0, 0], 0.85, 0.1);
box(supply, 'Supply seal', cyan, [0.16, 0.16, 0.02], [0, 0.26, 0.286], 0.015);
ring(supply, 'Supply halo', brass, 0.55, 0.025, [0, 0.04, 0]);

const rock = new T.Group();
rock.name = 'RockRoot';
kit.add(rock);
const rockGeometry = new T.IcosahedronGeometry(1, 1);
const rockPosition = rockGeometry.getAttribute('position');
for (let index = 0; index < rockPosition.count; index++) {
  const x = rockPosition.getX(index), y = rockPosition.getY(index), z = rockPosition.getZ(index);
  const variation = 0.86 + (Math.sin(x * 7.3 + y * 4.1) + Math.cos(z * 8.7 - y * 3.2)) * 0.075;
  rockPosition.setXYZ(index, x * variation, y * variation, z * variation);
}
rockGeometry.computeVertexNormals();
const rockMesh = mesh(rock, 'Sea stack', rockGeometry, stoneDark);
rockMesh.scale.set(1, 1.35, 0.9);
for (let i = 0; i < 3; i++) mesh(rock, 'Sea stack shard', new T.IcosahedronGeometry(0.25 + i * 0.05, 0), stoneDark,
  [Math.sin(i * 2) * 0.8, -0.35, Math.cos(i * 2) * 0.7]);

const core = new T.Group();
core.name = 'CoreRoot';
kit.add(core);
mesh(core, 'Tide crystal', new T.OctahedronGeometry(0.3), cyan);
ring(core, 'Crystal orbit', brass, 0.45, 0.022, [0, 0, 0], [0.6, 0.2, 0]);
ring(core, 'Crystal orbit', brass, 0.38, 0.016, [0, 0, 0], [-0.5, 0.8, 0]);

kit.traverse(node => {
  if (!(node instanceof T.Mesh) || !(node.material instanceof T.MeshStandardMaterial)) return;
  if (node.material.emissive.getHex() !== 0 || node.geometry.getAttribute('color')) return;
  const position = node.geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const amount = [wood, woodLight, woodDark].includes(node.material) ? 0.13 : 0.1;
  for (let index = 0; index < position.count; index++) {
    const grain = Math.sin(position.getX(index) * 17.1 + position.getY(index) * 9.7 + position.getZ(index) * 13.3);
    const shade = 1 + grain * amount;
    colors[index * 3] = shade;
    colors[index * 3 + 1] = shade;
    colors[index * 3 + 2] = shade;
  }
  node.geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
  node.material.vertexColors = true;
});

const EXPORT_POSITION_SCALE = 1000;

function quantizeSceneForExport(scene) {
  scene.updateMatrixWorld(true);
  scene.traverse(object => {
    if (!object.isMesh) return;
    const geometry = object.geometry.clone();
    const position = geometry.getAttribute('position');
    const positions = new Int16Array(position.count * 3);
    for (let index = 0; index < position.count; index++) {
      for (let axis = 0; axis < 3; axis++) {
        const value = Math.round(position.array[index * 3 + axis] * EXPORT_POSITION_SCALE);
        if (value < -32768 || value > 32767) throw new Error('Geometry exceeds quantized position range.');
        positions[index * 3 + axis] = value;
      }
    }
    geometry.setAttribute('position', new T.Int16BufferAttribute(positions, 3));
    const normal = geometry.getAttribute('normal');
    const normals = new Int16Array(normal.count * 3);
    for (let index = 0; index < normal.count; index++) {
      normals[index * 3] = Math.round(T.MathUtils.clamp(normal.getX(index), -1, 1) * 32767);
      normals[index * 3 + 1] = Math.round(T.MathUtils.clamp(normal.getY(index), -1, 1) * 32767);
      normals[index * 3 + 2] = Math.round(T.MathUtils.clamp(normal.getZ(index), -1, 1) * 32767);
    }
    geometry.setAttribute('normal', new T.Int16BufferAttribute(normals, 3, true));
    const color = geometry.getAttribute('color');
    if (color) {
      const colors = new Uint8Array(color.count * 3);
      for (let index = 0; index < color.count; index++) {
        colors[index * 3] = Math.round(T.MathUtils.clamp(color.getX(index), 0, 1) * 255);
        colors[index * 3 + 1] = Math.round(T.MathUtils.clamp(color.getY(index), 0, 1) * 255);
        colors[index * 3 + 2] = Math.round(T.MathUtils.clamp(color.getZ(index), 0, 1) * 255);
      }
      geometry.setAttribute('color', new T.Uint8BufferAttribute(colors, 3, true));
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    object.geometry = geometry;
    object.scale.multiplyScalar(1 / EXPORT_POSITION_SCALE);
  });
}

let triangles = 0;
kit.traverse(node => { if (node.isMesh) triangles += (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3; });
if (triangles > 40000) throw new Error(`Triangle budget exceeded: ${triangles}`);
quantizeSceneForExport(kit);
const exporter = new GLTFExporter();
const glb = await exporter.parseAsync(kit, { binary: true, onlyVisible: false });
const out = new URL('../client/public/assets/maps/tidal-harbor.glb', import.meta.url);
await mkdir(new URL('.', out), { recursive: true });
await writeFile(out, Buffer.from(glb));
console.log(JSON.stringify({ output: out.pathname, triangles, nodes: kit.children.length, bytes: glb.byteLength }, null, 2));

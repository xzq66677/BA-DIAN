import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

interface GltfNode { name?: string; mesh?: number; children?: number[] }
interface GltfPrimitive { indices?: number; attributes: Record<string, number>; mode?: number }
interface GltfMesh { primitives: GltfPrimitive[] }
interface GltfDocument {
  asset: { version: string };
  nodes: GltfNode[];
  meshes: GltfMesh[];
  materials: { name: string }[];
  accessors: { count: number; componentType: number; normalized?: boolean; min?: number[]; max?: number[] }[];
  buffers: { uri?: string }[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number }[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  images?: unknown[];
  animations?: unknown[];
  skins?: unknown[];
}

function readGlb() {
  const file = resolve(process.cwd(), 'client/public/assets/maps/floating-ruins.glb');
  const buffer = readFileSync(file);
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  expect(view.getUint32(0, true)).toBe(0x46546c67);
  expect(view.getUint32(4, true)).toBe(2);
  expect(view.getUint32(8, true)).toBe(buffer.byteLength);
  let offset = 12;
  let json: GltfDocument | undefined;
  const chunks: { type: number; length: number }[] = [];
  while (offset < buffer.byteLength) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    chunks.push({ type, length });
    if (type === 0x4e4f534a) {
      json = JSON.parse(buffer.subarray(offset + 8, offset + 8 + length).toString('utf8').trim()) as GltfDocument;
    }
    offset += 8 + length;
  }
  expect(offset).toBe(buffer.byteLength);
  expect(json).toBeDefined();
  expect(chunks.filter(chunk => chunk.type === 0x004e4942)).toHaveLength(1);
  return { buffer, json: json! };
}

function moduleStats(json: GltfDocument, rootIndex: number) {
  const meshes = new Set<number>();
  const visit = (index: number): void => {
    const node = json.nodes[index];
    if (node.mesh !== undefined) meshes.add(node.mesh);
    node.children?.forEach(visit);
  };
  visit(rootIndex);
  let triangles = 0;
  for (const meshIndex of meshes) {
    for (const primitive of json.meshes[meshIndex].primitives) {
      if ((primitive.mode ?? 4) !== 4) continue;
      const accessor = primitive.indices ?? primitive.attributes.POSITION;
      triangles += json.accessors[accessor].count / 3;
    }
  }
  return { meshes: meshes.size, triangles };
}

describe('floating ruins static GLB', () => {
  it('is a self-contained static binary asset', () => {
    const { buffer, json } = readGlb();
    expect(buffer.byteLength).toBeLessThan(1_500_000);
    expect(json.asset.version).toBe('2.0');
    expect(json.extensionsUsed).toContain('KHR_mesh_quantization');
    expect(json.extensionsRequired).toContain('KHR_mesh_quantization');
    expect(json.images ?? []).toHaveLength(0);
    expect(json.animations ?? []).toHaveLength(0);
    expect(json.skins ?? []).toHaveLength(0);
    expect(json.buffers).toHaveLength(1);
    expect(json.buffers[0].uri).toBeUndefined();
    expect(json.bufferViews.every(view => view.buffer === 0)).toBe(true);
    expect(json.bufferViews.every(view => view.byteOffset === undefined || view.byteOffset >= 0)).toBe(true);
  });

  it('contains all runtime modules with the shared seven-material kit', () => {
    const { json } = readGlb();
    for (const name of ['room-0', 'room-1', 'room-2', 'room-3', 'room-4', 'room-5', 'bridge', 'core-static', 'background']) {
      expect(json.nodes.some(node => node.name === name), name).toBe(true);
    }
    expect(json.materials.map(material => material.name).sort()).toEqual([
      'Bronze', 'Cloth', 'Crystal', 'DarkStone', 'Ground', 'Inlay', 'Stone',
    ]);
    expect(json.materials).toHaveLength(7);
  });

  it('authors six independent room bases and landmarks', () => {
    const { json } = readGlb();
    const meshesByRoom = new Map<string, Set<number>>();
    for (let room = 0; room < 6; room += 1) {
      const root = json.nodes.find(node => node.name === `room-${room}`)!;
      const meshes = new Set<number>();
      const visit = (index: number) => {
        const node = json.nodes[index];
        if (node.mesh !== undefined) meshes.add(node.mesh);
        node.children?.forEach(visit);
      };
      visit(json.nodes.indexOf(root));
      meshesByRoom.set(`room-${room}`, meshes);
    }
    const allMeshes = [...meshesByRoom.values()].flatMap(meshes => [...meshes]);
    expect(new Set(allMeshes).size).toBe(allMeshes.length);
  });

  it('quantizes positions, normals, and vertex colors without changing topology', () => {
    const { json } = readGlb();
    const attributes = json.meshes.flatMap(mesh => mesh.primitives.flatMap(primitive => [
      { name: 'POSITION', index: primitive.attributes.POSITION },
      { name: 'NORMAL', index: primitive.attributes.NORMAL },
      { name: 'COLOR_0', index: primitive.attributes.COLOR_0 },
    ])).filter(attribute => attribute.index !== undefined);
    for (const attribute of attributes) {
      const accessor = json.accessors[attribute.index];
      if (attribute.name === 'POSITION') expect(accessor.componentType).toBe(5122);
      if (attribute.name === 'NORMAL') {
        expect(accessor.componentType).toBe(5122);
        expect(accessor.normalized).toBe(true);
      }
      if (attribute.name === 'COLOR_0') {
        expect(accessor.componentType).toBe(5121);
        expect(accessor.normalized).toBe(true);
      }
    }
    const roots = new Map(json.nodes.map((node, index) => [node.name, index] as const));
    const total = ['room-0', 'room-1', 'room-2', 'room-3', 'room-4', 'room-5', 'bridge', 'core-static', 'background']
      .reduce((sum, name) => sum + moduleStats(json, roots.get(name)!).triangles, 0);
    expect(total).toBe(36_295);
  });

  it('keeps geometry within the browser budget and accessors finite', () => {
    const { json } = readGlb();
    const roots = new Map(json.nodes.map((node, index) => [node.name, index] as const));
    let total = 0;
    for (const name of ['room-0', 'room-1', 'room-2', 'room-3', 'room-4', 'room-5', 'bridge', 'core-static', 'background']) {
      const stats = moduleStats(json, roots.get(name)!);
      total += stats.triangles;
      if (name.startsWith('room-')) {
        expect(stats.triangles, name).toBeLessThanOrEqual(5000);
        expect(stats.meshes, name).toBeLessThanOrEqual(10);
      }
    }
    expect(total).toBeLessThanOrEqual(50_000);
    for (const accessor of json.accessors) {
      expect(accessor.count).toBeGreaterThan(0);
      for (const value of [...(accessor.min ?? []), ...(accessor.max ?? [])]) expect(Number.isFinite(value)).toBe(true);
    }
  });
});

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const RUINS_MAP_ASSET_URL = new URL('assets/maps/floating-ruins.glb',
  typeof document === 'undefined' ? 'http://localhost/' : document.baseURI).href;
export const RUINS_MAP_MODULES = ['room-0', 'room-1', 'room-2', 'room-3', 'room-4', 'room-5', 'bridge', 'core-static', 'background'] as const;
export const RUINS_MAP_BRIDGE_LENGTH = 3.2;

export type RuinsMapModule = typeof RUINS_MAP_MODULES[number];
export type RuinsRoomModule = 'room-0' | 'room-1' | 'room-2' | 'room-3' | 'room-4' | 'room-5';
export interface RuinsMapPlacement {
  module: RuinsMapModule;
  position: [number, number, number];
  rotationY?: number;
  scale?: [number, number, number];
  roomId?: string;
}

export type RuinsMapAssetState = 'loading' | 'ready' | 'fallback';

export class RuinsMapAssets {
  state: RuinsMapAssetState = 'loading';
  private source: THREE.Group | null = null;
  private templates = new Map<string, THREE.Object3D>();
  private loading: Promise<void> | null = null;
  private disposed = false;
  private readonly loader = new GLTFLoader();

  load(): Promise<void> {
    if (this.state === 'ready') return Promise.resolve();
    if (this.loading) return this.loading;
    this.loading = this.loader.loadAsync(RUINS_MAP_ASSET_URL).then(gltf => {
      this.source = gltf.scene;
      if (this.disposed) {
        this.releaseSource();
        return;
      }
      const missing = RUINS_MAP_MODULES.filter(name => !gltf.scene.getObjectByName(name));
      if (missing.length) throw new Error(`Floating ruins GLB is missing modules: ${missing.join(', ')}`);
      if (gltf.animations.length || gltf.scene.getObjectByProperty('isSkinnedMesh', true)) {
        throw new Error('Floating ruins GLB must contain static meshes only');
      }
      this.source.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return;
        node.castShadow = false;
        node.receiveShadow = true;
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        for (const material of materials) {
          if (material instanceof THREE.MeshStandardMaterial) material.envMapIntensity = 0.55;
        }
      });
      for (const name of RUINS_MAP_MODULES) this.templates.set(name, gltf.scene.getObjectByName(name)!);
      this.state = 'ready';
    }).catch(error => {
      this.state = 'fallback';
      this.releaseSource();
      throw error;
    });
    return this.loading;
  }

  roomModule(roomId: string): RuinsRoomModule {
    const fixed = /^R([1-6])$/.exec(roomId);
    const index = fixed ? Number(fixed[1]) - 1 : Math.abs(this.hashRoom(roomId)) % 6;
    return `room-${index}` as RuinsRoomModule;
  }

  private hashRoom(roomId: string): number {
    let hash = 0;
    for (let i = 0; i < roomId.length; i++) hash = (hash * 31 + roomId.charCodeAt(i)) | 0;
    return hash;
  }

  createRoom(roomId: string): THREE.Group | null {
    return this.cloneModule(this.roomModule(roomId));
  }

  createBatchedMap(placements: readonly RuinsMapPlacement[]): THREE.Group | null {
    if (this.state !== 'ready' || this.disposed || !this.source) return null;
    this.source.updateMatrixWorld(true);
    const materialGroups = new Map<THREE.Material, {
      geometries: Set<THREE.BufferGeometry>;
      instances: number;
    }>();
    const matrices = new Map<RuinsMapModule, { matrix: THREE.Matrix4; roomId?: string }[]>();
    const quaternion = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    let instanceCount = 0;
    for (const placement of placements) {
      const template = this.templates.get(placement.module);
      if (!template) continue;
      quaternion.setFromAxisAngle(up, placement.rotationY ?? 0);
      const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3(...placement.position),
        quaternion,
        new THREE.Vector3(...(placement.scale ?? [1, 1, 1])),
      );
      const list = matrices.get(placement.module) ?? [];
      list.push({ matrix, roomId: placement.roomId });
      matrices.set(placement.module, list);
      template.traverse(node => {
        if (!(node instanceof THREE.Mesh) || Array.isArray(node.material)) return;
        const group = materialGroups.get(node.material) ?? {
          geometries: new Set<THREE.BufferGeometry>(),
          instances: 0,
        };
        group.geometries.add(node.geometry);
        group.instances++;
        materialGroups.set(node.material, group);
        instanceCount++;
      });
    }
    const root = new THREE.Group();
    root.name = 'floating-ruins-batched-static';
    root.userData.sharedMapAsset = true;
    root.userData.instanceCount = instanceCount;
    try {
      for (const [material, group] of materialGroups) {
        let vertexCount = 0;
        let indexCount = 0;
        for (const geometry of group.geometries) {
          const count = geometry.getAttribute('position')?.count ?? 0;
          vertexCount += count;
          indexCount += geometry.index?.count ?? count;
        }
        const batch = new THREE.BatchedMesh(group.instances, vertexCount, indexCount, material);
        batch.name = `static-${material.name}`;
        batch.castShadow = false;
        batch.receiveShadow = true;
        batch.perObjectFrustumCulled = false;
        batch.sortObjects = false;
        const geometryIds = new Map<THREE.BufferGeometry, number>();
        const instanceRooms: (string | undefined)[] = [];
        for (const geometry of group.geometries) geometryIds.set(geometry, batch.addGeometry(geometry));
        for (const [module, moduleMatrices] of matrices) {
          const template = this.templates.get(module)!;
          template.traverse(node => {
            if (!(node instanceof THREE.Mesh) || node.material !== material) return;
            const geometryId = geometryIds.get(node.geometry)!;
            for (const placement of moduleMatrices) {
              const instanceId = batch.addInstance(geometryId);
              batch.setMatrixAt(instanceId, placement.matrix.clone().multiply(node.matrixWorld));
              instanceRooms.push(placement.roomId);
            }
          });
        }
        batch.userData.instanceRooms = instanceRooms;
        batch.computeBoundingBox();
        batch.computeBoundingSphere();
        root.add(batch);
      }
      return root;
    } catch (error) {
      root.traverse(node => {
        if (node instanceof THREE.BatchedMesh) node.dispose();
      });
      throw error;
    }
  }

  createBridge(): THREE.Group | null {
    return this.cloneModule('bridge');
  }

  createCore(): THREE.Group | null {
    return this.cloneModule('core-static');
  }

  createBackground(): THREE.Group | null {
    return this.cloneModule('background');
  }

  diagnostics() {
    let meshes = 0;
    let triangles = 0;
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.source?.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      meshes++;
      geometries.add(node.geometry);
      const list = Array.isArray(node.material) ? node.material : [node.material];
      list.forEach(material => materials.add(material));
      const position = node.geometry.getAttribute('position');
      triangles += (node.geometry.index?.count ?? position?.count ?? 0) / 3;
    });
    return { state: this.state, meshes, triangles, geometries: geometries.size, materials: materials.size, textures: 0 };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.releaseSource();
    this.templates.clear();
  }

  private cloneModule(name: string): THREE.Group | null {
    const template = this.templates.get(name);
    if (!template || this.disposed) return null;
    const clone = template.clone(true);
    clone.userData.sharedMapAsset = true;
    return clone as THREE.Group;
  }

  private releaseSource(): void {
    if (!this.source) return;
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    this.source.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      if (node instanceof THREE.InstancedMesh) node.dispose();
      geometries.add(node.geometry);
      const list = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of list) {
        materials.add(material);
        for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
      }
    });
    geometries.forEach(geometry => geometry.dispose());
    textures.forEach(texture => texture.dispose());
    materials.forEach(material => material.dispose());
    this.source = null;
  }
}

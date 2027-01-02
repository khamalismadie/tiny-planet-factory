import {
  BatchedMesh3D,
  Material3D,
  Matrix4,
  Quaternion,
  RenderPassBit,
  Vector3,
  View3D,
} from '@pixi/3d';
import { OBJECT_DEFS, OBJECT_ORDER } from '../content/objects';
import { isOccludedByHorizon, smoothLodScale, type Vec3 } from '../sim/civ/lod';
import { DEFAULT_TERRAIN_CONFIG, type Environment, type ObjectType, type PlacedObject, type TerrainConfig } from '../sim/types';
import { ASSET_GEOMETRY, type AssetGeometry, type PropResolver } from './assetGeometry';
import { terrainRadius } from './terrain';

const CAPACITY = 96;
const POP_DURATION = 0.32;

function easeOutElastic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  if (x === 0 || x === 1) return x;
  const c4 = (2 * Math.PI) / 3;
  return Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * c4) + 1;
}

interface Batch {
  batch: BatchedMesh3D;
  offset: number;
  ids: (string | null)[];
  ages: Float32Array;
  sizes: Float32Array;
  positions: Float32Array;
  rotations: Float32Array;
}

export class PropRenderer {
  private readonly batches = new Map<ObjectType, Batch>();
  private readonly sharedBatch: BatchedMesh3D;
  private assets: Record<ObjectType, AssetGeometry>;
  private readonly capacity: number;
  private readonly up = new Vector3(0, 1, 0);
  private readonly q = new Quaternion();
  private readonly spin = new Quaternion();
  private readonly matrix = new Matrix4();
  private readonly normal = new Vector3();
  private readonly swayQ = new Quaternion();
  private readonly position = new Vector3();
  private readonly scale = new Vector3();
  private readonly ageById = new Map<string, number>();
  private seed: number;
  private terrain: TerrainConfig = { ...DEFAULT_TERRAIN_CONFIG };
  private time = 0;
  private camDir: Vec3 = [0, 0.38, 0.92];
  private camDist = 4.7;
  private camDirty = true;
  private craterOffsetFn: (nx: number, ny: number, nz: number) => number = () => 0;

  constructor(
    view: View3D,
    seed: number,
    capacity = CAPACITY,
    terrain: TerrainConfig = DEFAULT_TERRAIN_CONFIG,
    resolver: PropResolver = (type) => ASSET_GEOMETRY[type],
  ) {
    this.seed = seed;
    this.terrain = { ...terrain };
    this.capacity = capacity;
    this.assets = Object.fromEntries(
      OBJECT_ORDER.map((type) => [type, resolver(type)]),
    ) as Record<ObjectType, AssetGeometry>;
    // All prop geometries share one opaque material, so one BatchedMesh3D
    // submits every placed and procedural prop type together.
    const sharedMaterial = new Material3D({
      baseColor: 0xffffff,
      vertexColors: true,
      roughness: 0.9,
      flatShading: true,
    });
    const batch = new BatchedMesh3D({ size: this.capacity * OBJECT_ORDER.length });
    this.sharedBatch = batch;
    view.root.addChild(batch);
    OBJECT_ORDER.forEach((type, typeIndex) => {
      const offset = typeIndex * this.capacity;
      const asset = this.assets[type];
      const ages = new Float32Array(this.capacity).fill(POP_DURATION);
      for (let slot = 0; slot < this.capacity; slot++) {
        const index = offset + slot;
        batch.setGeometryAt(index, asset.geometry);
        batch.setMaterialAt(index, sharedMaterial);
        batch.setPassesAt(index, RenderPassBit.OPAQUE);
        batch.setVisibleAt(index, false);
      }
      this.batches.set(type, {
        batch,
        offset,
        ids: new Array(this.capacity).fill(null),
        ages,
        sizes: new Float32Array(this.capacity),
        positions: new Float32Array(this.capacity * 3),
        rotations: new Float32Array(this.capacity * 4),
      });
    });
  }

  setSeed(seed: number, terrain: TerrainConfig = this.terrain): void {
    this.seed = seed;
    this.terrain = { ...terrain };
    this.ageById.clear();
  }

  setCraterOffset(fn: (nx: number, ny: number, nz: number) => number): void {
    this.craterOffsetFn = fn;
  }

  setCameraState(camDir: Vec3, camDist: number): void {
    const moved =
      Math.abs(camDist - this.camDist) > 1e-4 ||
      Math.abs(camDir[0] - this.camDir[0]) > 1e-4 ||
      Math.abs(camDir[1] - this.camDir[1]) > 1e-4 ||
      Math.abs(camDir[2] - this.camDir[2]) > 1e-4;
    if (moved) {
      this.camDir = camDir;
      this.camDist = camDist;
      this.camDirty = true;
    }
  }

  setAssets(resolver: PropResolver): void {
    this.assets = Object.fromEntries(
      OBJECT_ORDER.map((type) => [type, resolver(type)]),
    ) as Record<ObjectType, AssetGeometry>;
    for (const type of OBJECT_ORDER) {
      const entry = this.batches.get(type)!;
      const asset = this.assets[type];
      for (let slot = 0; slot < this.capacity; slot++) {
        entry.batch.setGeometryAt(entry.offset + slot, asset.geometry);
      }
    }
  }

  sync(objects: PlacedObject[], env: Environment, animateNew = true): void {
    const byType = new Map<ObjectType, PlacedObject[]>();
    for (const type of OBJECT_ORDER) byType.set(type, []);
    for (const object of objects) byType.get(object.type)?.push(object);

    const aliveIds = new Set<string>();
    const vegetationScale = 0.55 + Math.max(0, Math.min(1, (env.oxygen - 8) / 70)) * 0.75;
    this.sharedBatch.visible = objects.length > 0;

    for (const type of OBJECT_ORDER) {
      const entry = this.batches.get(type)!;
      const list = byType.get(type)!;
      const asset = this.assets[type];
      for (let slot = 0; slot < this.capacity; slot++) {
        const object = list[slot];
        if (!object) {
          entry.ids[slot] = null;
          entry.batch.setVisibleAt(entry.offset + slot, false);
          continue;
        }
        aliveIds.add(object.id);
        let age = this.ageById.get(object.id);
        if (age === undefined) {
          age = animateNew ? 0 : POP_DURATION;
          this.ageById.set(object.id, age);
        }
        entry.ids[slot] = object.id;
        entry.ages[slot] = age;
        const [x, y, z] = object.dir;
        const length = Math.hypot(x, y, z) || 1;
        this.normal.set(x / length, y / length, z / length);
        const radius = terrainRadius(this.normal.x, this.normal.y, this.normal.z, this.seed, this.terrain)
          + this.craterOffsetFn(this.normal.x, this.normal.y, this.normal.z);
        const def = OBJECT_DEFS[type];
        const growth = type === 'tree' || type === 'bush' || type === 'flower' || type === 'grass' ? vegetationScale : 1;
        const size = def.scale * object.scale * growth;
        const contact = radius + size * asset.baseLift;
        const p = slot * 3;
        entry.positions[p] = this.normal.x * contact;
        entry.positions[p + 1] = this.normal.y * contact;
        entry.positions[p + 2] = this.normal.z * contact;
        this.q.setFromUnitVectors(this.up, this.normal);
        this.spin.setFromAxisAngle(this.up, object.rotation);
        this.q.multiply(this.spin);
        const r = slot * 4;
        entry.rotations[r] = this.q.x;
        entry.rotations[r + 1] = this.q.y;
        entry.rotations[r + 2] = this.q.z;
        entry.rotations[r + 3] = this.q.w;
        entry.sizes[slot] = size;
        this.writeSlot(type, entry, slot);
      }
    }
    for (const id of this.ageById.keys()) {
      if (!aliveIds.has(id)) this.ageById.delete(id);
    }
  }

  update(deltaSeconds: number): void {
    this.time += deltaSeconds;
    const camMoved = this.camDirty;
    this.camDirty = false;
    for (const [type, entry] of this.batches.entries()) {
      const sways = type === 'tree' || type === 'bush' || type === 'flower' || type === 'grass';
      for (let slot = 0; slot < this.capacity; slot++) {
        const id = entry.ids[slot];
        if (!id) continue;
        const popping = entry.ages[slot] < POP_DURATION;
        if (popping) {
          entry.ages[slot] = Math.min(POP_DURATION, entry.ages[slot] + deltaSeconds);
          this.ageById.set(id, entry.ages[slot]);
        }
        if (popping || sways || camMoved) this.writeSlot(type, entry, slot);
      }
    }
  }

  private writeSlot(type: ObjectType, entry: Batch, slot: number): void {
    const p = slot * 3;
    const px = entry.positions[p];
    const py = entry.positions[p + 1];
    const pz = entry.positions[p + 2];
    const plen = Math.hypot(px, py, pz) || 1;
    const nx = px / plen;
    const ny = py / plen;
    const nz = pz / plen;
    // Horizon Culling + Smooth Distance Scale Ramp (tanpa pop-in)
    if (isOccludedByHorizon(this.camDir, this.camDist, [nx, ny, nz], 1.08, 0.14)) {
      entry.batch.setVisibleAt(entry.offset + slot, false);
      return;
    }
    const isTiny = type === 'flower' || type === 'grass' || type === 'bush';
    const lodFactor = isTiny ? smoothLodScale(this.camDist, 6.4, 9.2) : smoothLodScale(this.camDist, 7.6, 10.6);
    if (lodFactor <= 0.04) {
      entry.batch.setVisibleAt(entry.offset + slot, false);
      return;
    }

    const t = Math.min(1, Math.max(0, entry.ages[slot] / POP_DURATION));
    const pop = 0.35 + 0.65 * easeOutElastic(t);
    const r = slot * 4;
    this.q.set(entry.rotations[r], entry.rotations[r + 1], entry.rotations[r + 2], entry.rotations[r + 3]);
    if (type === 'tree' || type === 'bush' || type === 'flower' || type === 'grass') {
      const amp = type === 'flower' ? 0.055 : type === 'tree' ? 0.032 : 0.04;
      const sway = Math.sin(this.time * 1.9 + slot * 1.37) * amp;
      this.swayQ.setFromEuler({ x: sway * 0.45, y: 0, z: sway });
      this.q.multiply(this.swayQ);
    }
    this.matrix.makeRotationFromQuaternion(this.q);
    const size = entry.sizes[slot] * pop * lodFactor;
    this.scale.set(size, size, size);
    this.matrix.scale(this.scale);
    this.position.set(px, py, pz);
    this.matrix.setPosition(this.position);
    entry.batch.setMatrixAt(entry.offset + slot, this.matrix);
    entry.batch.setVisibleAt(entry.offset + slot, true);
  }
}

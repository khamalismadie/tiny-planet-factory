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
import { DEFAULT_TERRAIN_CONFIG, type Environment, type ObjectType, type PlacedObject, type TerrainConfig } from '../sim/types';
import { ASSET_GEOMETRY, type AssetGeometry, type PropResolver } from './assetGeometry';
import { terrainRadius } from './terrain';

const CAPACITY = 96;
const POP_DURATION = 0.32;

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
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
    // All prop geometries share one material and opaque pass, so one batch
    // lets the renderer submit every prop type together instead of 13 draws.
    const material = new Material3D({
      baseColor: 0xffffff,
      vertexColors: true,
      roughness: 0.9,
      flatShading: true,
    });
    const batch = new BatchedMesh3D({ size: this.capacity * OBJECT_ORDER.length });
    view.root.addChild(batch);
    OBJECT_ORDER.forEach((type, typeIndex) => {
      const offset = typeIndex * this.capacity;
      const asset = this.assets[type];
      const ages = new Float32Array(this.capacity).fill(POP_DURATION);
      for (let slot = 0; slot < this.capacity; slot++) {
        const index = offset + slot;
        batch.setGeometryAt(index, asset.geometry);
        batch.setMaterialAt(index, material);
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
        const radius = terrainRadius(this.normal.x, this.normal.y, this.normal.z, this.seed, this.terrain);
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
        if (popping || sways) this.writeSlot(type, entry, slot);
      }
    }
  }

  private writeSlot(type: ObjectType, entry: Batch, slot: number): void {
    const t = Math.min(1, Math.max(0, entry.ages[slot] / POP_DURATION));
    const pop = 0.45 + 0.55 * easeOutBack(t);
    const r = slot * 4;
    this.q.set(entry.rotations[r], entry.rotations[r + 1], entry.rotations[r + 2], entry.rotations[r + 3]);
    if (type === 'tree' || type === 'bush' || type === 'flower' || type === 'grass') {
      const amp = type === 'flower' ? 0.055 : type === 'tree' ? 0.032 : 0.04;
      const sway = Math.sin(this.time * 1.9 + slot * 1.37) * amp;
      this.swayQ.setFromEuler({ x: sway * 0.45, y: 0, z: sway });
      this.q.multiply(this.swayQ);
    }
    this.matrix.makeRotationFromQuaternion(this.q);
    const size = entry.sizes[slot] * pop;
    this.scale.set(size, size, size);
    this.matrix.scale(this.scale);
    const p = slot * 3;
    this.position.set(entry.positions[p], entry.positions[p + 1], entry.positions[p + 2]);
    this.matrix.setPosition(this.position);
    entry.batch.setMatrixAt(entry.offset + slot, this.matrix);
    entry.batch.setVisibleAt(entry.offset + slot, true);
  }
}

import {
  BatchedMesh3D,
  Material3D,
  Matrix4,
  Quaternion,
  RenderPassBit,
  TorusGeometry,
  Vector3,
  View3D,
} from '@pixi/3d';
import { OBJECT_DEFS } from '../content/objects';
import type { ObjectType, TerrainConfig } from '../sim/types';
import { terrainRadius } from './terrain';

type ObjectCategory = (typeof OBJECT_DEFS)[ObjectType]['category'];

const CAPACITY = 6;
const HOVER_SLOT = CAPACITY;
const DURATION = 0.65;

const CATEGORY_COLORS: Record<ObjectCategory, number> = {
  terrain: 0xf0b85e,
  geography: 0xc9a07a,
  water: 0x59c3f0,
  vegetation: 0x6fd39b,
  wildlife: 0xff8a7a,
};

interface Pulse {
  active: boolean;
  age: number;
  normal: [number, number, number];
  contact: number;
}

/** Brief accent ring at the exact surface point the player tapped, plus a live hover ring. */
export class PlacementFx {
  private readonly batch: BatchedMesh3D;
  private readonly materials: Record<ObjectCategory, Material3D>;
  private readonly pulses: Pulse[] = [];
  private readonly up = new Vector3(0, 1, 0);
  private readonly q = new Quaternion();
  private readonly matrix = new Matrix4();
  private readonly normal = new Vector3();
  private readonly position = new Vector3();
  private readonly scale = new Vector3();
  private cursor = 0;
  private hoverActive = false;
  private hoverNormal: [number, number, number] = [0, 1, 0];
  private hoverContact = 1;
  private hoverTime = 0;

  constructor(view: View3D) {
    const geometry = new TorusGeometry({ radius: 0.085, tube: 0.008, radialSegments: 4, tubularSegments: 16 });
    this.materials = {
      terrain: new Material3D({ baseColor: CATEGORY_COLORS.terrain, roughness: 0.5, flatShading: true }),
      geography: new Material3D({ baseColor: CATEGORY_COLORS.geography, roughness: 0.55, flatShading: true }),
      water: new Material3D({ baseColor: CATEGORY_COLORS.water, roughness: 0.45, flatShading: true }),
      vegetation: new Material3D({ baseColor: CATEGORY_COLORS.vegetation, roughness: 0.5, flatShading: true }),
      wildlife: new Material3D({ baseColor: CATEGORY_COLORS.wildlife, roughness: 0.5, flatShading: true }),
    };
    this.batch = new BatchedMesh3D({ size: CAPACITY + 1 });
    this.batch.visible = false;
    for (let slot = 0; slot <= CAPACITY; slot++) {
      this.batch.setGeometryAt(slot, geometry);
      this.batch.setMaterialAt(slot, this.materials.vegetation);
      this.batch.setPassesAt(slot, RenderPassBit.OPAQUE);
      this.batch.setVisibleAt(slot, false);
      if (slot < CAPACITY) {
        this.pulses.push({ active: false, age: DURATION, normal: [0, 1, 0], contact: 1 });
      }
    }
    view.root.addChild(this.batch);
  }

  setHover(
    dir: [number, number, number] | null,
    terrain: TerrainConfig,
    seed: number,
    type?: ObjectType | null,
  ): void {
    if (!dir || !type) {
      if (this.hoverActive) {
        this.hoverActive = false;
        this.batch.setVisibleAt(HOVER_SLOT, false);
      }
      return;
    }
    const length = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const x = dir[0] / length;
    const y = dir[1] / length;
    const z = dir[2] / length;
    this.hoverActive = true;
    this.batch.visible = true;
    this.hoverNormal = [x, y, z];
    this.hoverContact = terrainRadius(x, y, z, seed, terrain) + 0.015;
    this.batch.setMaterialAt(HOVER_SLOT, this.materials[OBJECT_DEFS[type].category]);
    this.writeHover();
  }

  trigger(dir: [number, number, number], terrain: TerrainConfig, seed: number, type?: ObjectType): void {
    const length = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const x = dir[0] / length;
    const y = dir[1] / length;
    const z = dir[2] / length;
    const slot = this.cursor;
    const pulse = this.pulses[slot];
    pulse.active = true;
    this.batch.visible = true;
    pulse.age = 0;
    pulse.normal = [x, y, z];
    pulse.contact = terrainRadius(x, y, z, seed, terrain) + 0.014;
    const category: ObjectCategory = type ? OBJECT_DEFS[type].category : 'vegetation';
    this.batch.setMaterialAt(slot, this.materials[category]);
    this.cursor = (slot + 1) % CAPACITY;
    this.writeSlot(slot, pulse);
  }

  reset(): void {
    for (let slot = 0; slot < CAPACITY; slot++) {
      this.pulses[slot].active = false;
      this.pulses[slot].age = DURATION;
      this.batch.setVisibleAt(slot, false);
    }
    this.hoverActive = false;
    this.batch.setVisibleAt(HOVER_SLOT, false);
    this.cursor = 0;
    this.batch.visible = false;
  }

  snapshot(): Array<{ active: boolean; age: number; progress: number }> {
    return this.pulses.map((pulse) => ({
      active: pulse.active,
      age: Number(pulse.age.toFixed(3)),
      progress: Number(Math.min(1, pulse.age / DURATION).toFixed(3)),
    }));
  }

  update(deltaSeconds: number): void {
    for (let slot = 0; slot < CAPACITY; slot++) {
      const pulse = this.pulses[slot];
      if (!pulse.active) continue;
      pulse.age += deltaSeconds;
      if (pulse.age >= DURATION) {
        pulse.active = false;
        this.batch.setVisibleAt(slot, false);
        continue;
      }
      this.writeSlot(slot, pulse);
    }
    if (this.hoverActive) {
      this.hoverTime += deltaSeconds;
      this.writeHover();
    }
    let hasActivePulse = false;
    for (let slot = 0; slot < CAPACITY; slot++) {
      if (this.pulses[slot].active) {
        hasActivePulse = true;
        break;
      }
    }
    this.batch.visible = this.hoverActive || hasActivePulse;
  }

  private writeHover(): void {
    const breathe = 0.72 + Math.sin(this.hoverTime * 4.5) * 0.08;
    this.normal.set(...this.hoverNormal);
    this.position.set(this.normal.x * this.hoverContact, this.normal.y * this.hoverContact, this.normal.z * this.hoverContact);
    this.q.setFromUnitVectors(this.up, this.normal);
    this.matrix.makeRotationFromQuaternion(this.q);
    this.scale.set(breathe, breathe, breathe);
    this.matrix.scale(this.scale);
    this.matrix.setPosition(this.position);
    this.batch.setMatrixAt(HOVER_SLOT, this.matrix);
    this.batch.setVisibleAt(HOVER_SLOT, true);
  }

  private writeSlot(slot: number, pulse: Pulse): void {
    const progress = Math.min(1, Math.max(0, pulse.age / DURATION));
    const grow = 0.55 + Math.sin(progress * Math.PI) * 0.85;
    this.normal.set(...pulse.normal);
    this.position.set(this.normal.x * pulse.contact, this.normal.y * pulse.contact, this.normal.z * pulse.contact);
    this.q.setFromUnitVectors(this.up, this.normal);
    this.matrix.makeRotationFromQuaternion(this.q);
    this.scale.set(grow, grow, grow);
    this.matrix.scale(this.scale);
    this.matrix.setPosition(this.position);
    this.batch.setMatrixAt(slot, this.matrix);
    this.batch.setVisibleAt(slot, true);
  }
}

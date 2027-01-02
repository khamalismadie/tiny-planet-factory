import {
  BatchedMesh3D,
  Geometry3D,
  Material3D,
  Matrix4,
  Quaternion,
  RenderPassBit,
  TorusGeometry,
  Vector3,
  View3D,
  getAttributeData,
  srgbToLinear,
} from '@pixi/3d';
import { getAdaptiveMicroScale } from '../sim/civ/grid';
import { isOccludedByHorizon, smoothLodScale, type Vec3 } from '../sim/civ/lod';
import type { CivState } from '../sim/civ/types';
import type { TerrainConfig as WorldTerrainConfig } from '../sim/types';
import { createBuildingGeometries, createCitizenGeometry, createThreatGeometry } from './civGeometry';
import { terrainRadius } from './terrain';

const ELASTIC_DURATION = 0.35;
function easeOutElastic(x: number): number {
  const c4 = (2 * Math.PI) / 3;
  return x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * c4) + 1;
}

const MAX_BUILDINGS = 64;
const MAX_CITIZENS = 80;
const MAX_THREATS = 4;
const MAX_ZONES = 8;

function colorizedZoneRing(outerHex: number, innerHex: number): Geometry3D {
  const specs = [
    { radius: 1.0, tube: 0.024, hex: outerHex },
    { radius: 0.9, tube: 0.014, hex: innerHex },
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  for (const s of specs) {
    const base = new TorusGeometry({ radius: s.radius, tube: s.tube, radialSegments: 6, tubularSegments: 28 });
    const pos = getAttributeData(base, 'aPosition', 3);
    const count = pos.length / 3;
    const r = srgbToLinear(((s.hex >> 16) & 255) / 255);
    const g = srgbToLinear(((s.hex >> 8) & 255) / 255);
    const b = srgbToLinear((s.hex & 255) / 255);
    for (let i = 0; i < count; i++) {
      positions.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      normals.push(0, 1, 0);
      uvs.push(0, 0);
      colors.push(r, g, b, 1);
    }
    const idx = base.indices ? Array.from(base.indices) : Array.from({ length: count }, (_, i) => i);
    for (const k of idx) indices.push(vOffset + k);
    vOffset += count;
  }

  return new Geometry3D({
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    colors: new Float32Array(colors),
    indices: new Uint32Array(indices),
    quantizeNormals: false,
  });
}

function stableYawFromId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (((h >>> 0) % 1000) / 1000) * Math.PI * 2;
}

/**
 * Renders the entire Stone-to-Medieval settlement (buildings, autonomous houses,
 * Warga citizens, threats, and Holy/Preserve zone halos) in just 3 BatchedMesh3D
 * draw calls with zero textures.
 */
export class CivRenderer {
  private readonly buildingsBatch: BatchedMesh3D;
  private readonly citizensBatch: BatchedMesh3D;
  private readonly zonesBatch: BatchedMesh3D;
  private readonly buildingGeos: Record<string, Geometry3D>;
  private readonly citizenGeos: Record<string, Geometry3D>;
  private readonly threatGeos: Record<string, Geometry3D>;
  private readonly holyGeo: Geometry3D;
  private readonly preserveGeo: Geometry3D;
  private readonly up = new Vector3(0, 1, 0);
  private readonly q = new Quaternion();
  private readonly qYaw = new Quaternion();
  private readonly m = new Matrix4();
  private readonly n = new Vector3();
  private readonly pos = new Vector3();
  private readonly scl = new Vector3();
  private time = 0;
  private citizenAnchors: Array<{ dir: [number, number, number]; radius: number; role: string; sick: boolean; phase: number; yaw: number }> = [];
  private threatAnchors: Array<{ dir: [number, number, number]; radius: number; kind: 'fire' | 'beast' | 'rebel' }> = [];
  private zoneAnchors: Array<{ dir: [number, number, number]; radius: number; groundR: number; phase: number }> = [];
  private readonly buildingAges = new Map<string, number>();
  private microScale = 1.0;
  private camDir: Vec3 = [0, 0.38, 0.92];
  private camDist = 4.7;
  private craterOffsetFn: (nx: number, ny: number, nz: number) => number = () => 0;
  private terrain: WorldTerrainConfig | null = null;

  constructor(view: View3D) {
    const sharedMat = new Material3D({
      baseColor: 0xffffff,
      vertexColors: true,
      roughness: 0.84,
      flatShading: true,
    });
    const zoneMat = new Material3D({
      baseColor: 0xffffff,
      vertexColors: true,
      roughness: 0.38,
      flatShading: true,
    });

    this.buildingGeos = createBuildingGeometries();
    // Consolidate healthy citizens into 1 sculpted villager silhouette (1 draw call for up to 80 warga)
    // and keep 1 distinct crimson silhouette for sick/rebel citizens so total draws stay well <= 20.
    this.citizenGeos = {
      default: createCitizenGeometry(0x4ba0d6, 'builder'),
      rebel: createCitizenGeometry(0xd84c4c, 'rebel'),
    };
    this.threatGeos = {
      fire: createThreatGeometry('fire'),
      beast: createThreatGeometry('beast'),
      rebel: createThreatGeometry('rebel'),
    };
    // Double-ring beveled halos so zone boundaries read crisply from orbit and close-up.
    this.holyGeo = colorizedZoneRing(0xffcf54, 0xfff0a8);
    this.preserveGeo = colorizedZoneRing(0x4fd1a5, 0xa8f4d4);

    this.buildingsBatch = new BatchedMesh3D({ size: MAX_BUILDINGS });
    for (let i = 0; i < MAX_BUILDINGS; i++) {
      this.buildingsBatch.setGeometryAt(i, this.buildingGeos.hut);
      this.buildingsBatch.setMaterialAt(i, sharedMat);
      this.buildingsBatch.setPassesAt(i, RenderPassBit.OPAQUE);
      this.buildingsBatch.setVisibleAt(i, false);
    }

    this.citizensBatch = new BatchedMesh3D({ size: MAX_CITIZENS + MAX_THREATS });
    for (let i = 0; i < MAX_CITIZENS + MAX_THREATS; i++) {
      this.citizensBatch.setGeometryAt(i, this.citizenGeos.default);
      this.citizensBatch.setMaterialAt(i, sharedMat);
      this.citizensBatch.setPassesAt(i, RenderPassBit.OPAQUE);
      this.citizensBatch.setVisibleAt(i, false);
    }

    this.zonesBatch = new BatchedMesh3D({ size: MAX_ZONES });
    for (let i = 0; i < MAX_ZONES; i++) {
      this.zonesBatch.setGeometryAt(i, this.holyGeo);
      this.zonesBatch.setMaterialAt(i, zoneMat);
      this.zonesBatch.setPassesAt(i, RenderPassBit.OPAQUE);
      this.zonesBatch.setVisibleAt(i, false);
    }

    view.root.addChild(this.buildingsBatch, this.citizensBatch, this.zonesBatch);
  }

  setCraterOffset(fn: (nx: number, ny: number, nz: number) => number): void {
    this.craterOffsetFn = fn;
  }

  setCameraState(camDir: Vec3, camDist: number): void {
    this.camDir = camDir;
    this.camDist = camDist;
    this.microScale = getAdaptiveMicroScale(camDist, 1.0);
  }

  private sampleGround(dir: [number, number, number], terrain: WorldTerrainConfig, seed: number): number {
    const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const nx = dir[0] / len;
    const ny = dir[1] / len;
    const nz = dir[2] / len;
    return terrainRadius(nx, ny, nz, seed, terrain) + this.craterOffsetFn(nx, ny, nz);
  }

  sync(civ: CivState, terrain: WorldTerrainConfig, seed: number): void {
    this.terrain = terrain;

    // 1. Buildings (1 batched draw call) + bersihkan cache buildingAges yang sudah dihapus
    const aliveIds = new Set<string>();
    for (let i = 0; i < MAX_BUILDINGS; i++) {
      const b = civ.buildings[i];
      if (!b) {
        this.buildingsBatch.setVisibleAt(i, false);
        continue;
      }
      aliveIds.add(b.id);
      const geo = this.buildingGeos[b.type] ?? this.buildingGeos.hut;
      this.buildingsBatch.setGeometryAt(i, geo);
      const scaleBase =
        b.type === 'town_hall' ? 0.105
          : b.type === 'temple' ? 0.095
            : b.type === 'reservoir' ? 0.088
              : b.type === 'guard_tower' ? 0.082
                : b.type === 'cemetery' || b.type === 'warehouse' || b.type === 'brickworks' || b.type === 'sawmill' ? 0.078
                  : 0.074;
      const age = this.buildingAges.get(b.id) ?? 0;
      if (!this.buildingAges.has(b.id)) this.buildingAges.set(b.id, 0);
      const pop = b.progress >= 1 ? 1 : 0.78 + 0.22 * easeOutElastic(Math.min(1, age / ELASTIC_DURATION));
      // Smooth foundation-first rise: width settles quickly while height rises naturally.
      const footprint = (0.72 + Math.min(1, b.progress * 1.6) * 0.28) * pop;
      const buildY = (0.36 + b.progress * 0.64) * pop;
      const yaw = stableYawFromId(b.id);
      const gr = this.sampleGround(b.dir, terrain, seed);
      this.placeOnSphere(b.dir, gr - 0.002, scaleBase * footprint, scaleBase * buildY, scaleBase * footprint, yaw);
      this.buildingsBatch.setMatrixAt(i, this.m);
      this.buildingsBatch.setVisibleAt(i, true);
    }
    for (const id of this.buildingAges.keys()) {
      if (!aliveIds.has(id)) this.buildingAges.delete(id);
    }

    // 2. Citizens + Threats (1 batched draw call) — ground radius di-cache per sync!
    this.citizenAnchors = [];
    for (let i = 0; i < MAX_CITIZENS; i++) {
      const c = civ.citizens[i];
      if (!c) {
        this.citizensBatch.setVisibleAt(i, false);
        continue;
      }
      const geo = c.sick || c.role === 'rebel' ? this.citizenGeos.rebel : this.citizenGeos.default;
      this.citizensBatch.setGeometryAt(i, geo);
      const yaw = stableYawFromId(c.id);
      const gr = this.sampleGround(c.dir, terrain, seed);
      this.citizenAnchors.push({ dir: c.dir, radius: gr, role: c.role, sick: c.sick, phase: i * 1.13, yaw });
      this.citizensBatch.setVisibleAt(i, true);
    }

    this.threatAnchors = [];
    for (let i = 0; i < MAX_THREATS; i++) {
      const slot = MAX_CITIZENS + i;
      const t = civ.threats[i];
      if (!t) {
        this.citizensBatch.setVisibleAt(slot, false);
        continue;
      }
      this.citizensBatch.setGeometryAt(slot, this.threatGeos[t.kind]);
      const gr = this.sampleGround(t.dir, terrain, seed);
      this.threatAnchors.push({ dir: t.dir, radius: gr, kind: t.kind });
      this.citizensBatch.setVisibleAt(slot, true);
    }

    // 3. Holy/Preserve Zone Double-Ring Halos (1 batched draw call)
    this.zoneAnchors = [];
    for (let i = 0; i < MAX_ZONES; i++) {
      const z = civ.zones[i];
      if (!z) {
        this.zonesBatch.setVisibleAt(i, false);
        continue;
      }
      this.zonesBatch.setGeometryAt(i, z.kind === 'holy' ? this.holyGeo : this.preserveGeo);
      const gr = this.sampleGround(z.dir, terrain, seed);
      this.zoneAnchors.push({ dir: z.dir, radius: z.radius, groundR: gr, phase: i * 1.5 });
      this.placeOnSphere(z.dir, gr + 0.026, z.radius, z.radius, z.radius, 0);
      this.zonesBatch.setMatrixAt(i, this.m);
      this.zonesBatch.setVisibleAt(i, true);
    }
  }

  setCameraDistance(distance: number): void {
    // Dynamic Semantic Zoom Scaling hanya berlaku pada agen mikro bergerak (Warga)
    this.microScale = getAdaptiveMicroScale(distance, 1.0);
  }

  update(deltaSeconds: number): void {
    if (!this.terrain) return;
    this.time += deltaSeconds;
    for (const [id, age] of this.buildingAges.entries()) {
      if (age < ELASTIC_DURATION) this.buildingAges.set(id, Math.min(ELASTIC_DURATION, age + deltaSeconds));
    }
    const citLod = smoothLodScale(this.camDist, 6.2, 8.8);
    const citS = 0.036 * this.microScale * citLod;
    for (let i = 0; i < this.citizenAnchors.length; i++) {
      const c = this.citizenAnchors[i];
      if (citLod <= 0.05 || isOccludedByHorizon(this.camDir, this.camDist, c.dir, 1.08, 0.12)) {
        this.citizensBatch.setVisibleAt(i, false);
        continue;
      }
      const bob = Math.abs(Math.sin(this.time * 4.4 + c.phase)) * 0.009;
      const sway = Math.sin(this.time * 2.2 + c.phase) * 0.22;
      this.placeOnSphere(c.dir, c.radius + 0.002 + bob, citS, citS, citS, c.yaw + sway);
      this.citizensBatch.setMatrixAt(i, this.m);
      this.citizensBatch.setVisibleAt(i, true);
    }
    for (let i = 0; i < this.threatAnchors.length; i++) {
      const t = this.threatAnchors[i];
      const slot = MAX_CITIZENS + i;
      if (isOccludedByHorizon(this.camDir, this.camDist, t.dir, 1.08, 0.14)) {
        this.citizensBatch.setVisibleAt(slot, false);
        continue;
      }
      const speed = t.kind === 'fire' ? 8.5 : 5.2;
      const pulse = 1 + Math.sin(this.time * speed + i) * 0.12;
      const stretchY = t.kind === 'fire' ? 1 + Math.cos(this.time * 11 + i) * 0.16 : 1;
      const yaw = t.kind === 'fire' ? this.time * 0.9 + i : this.time * 0.6 + i * 2;
      this.placeOnSphere(t.dir, t.radius + 0.006, 0.074 * pulse, 0.082 * pulse * stretchY, 0.074 * pulse, yaw);
      this.citizensBatch.setMatrixAt(slot, this.m);
      this.citizensBatch.setVisibleAt(slot, true);
    }
    for (let i = 0; i < this.zoneAnchors.length; i++) {
      const z = this.zoneAnchors[i];
      const breathe = 1 + Math.sin(this.time * 1.9 + z.phase) * 0.025;
      const r = z.radius * breathe;
      this.placeOnSphere(z.dir, z.groundR + 0.026, r, r, r, this.time * 0.12);
      this.zonesBatch.setMatrixAt(i, this.m);
    }
  }

  private placeOnSphere(
    dir: [number, number, number],
    radius: number,
    sx: number,
    sy: number,
    sz: number,
    yaw = 0,
  ): void {
    const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const nx = dir[0] / len;
    const ny = dir[1] / len;
    const nz = dir[2] / len;
    this.n.set(nx, ny, nz);
    this.pos.set(nx * radius, ny * radius, nz * radius);
    this.q.setFromUnitVectors(this.up, this.n);
    if (yaw !== 0) {
      this.qYaw.setFromAxisAngle(this.up, yaw);
      this.q.multiply(this.qYaw);
    }
    this.m.makeRotationFromQuaternion(this.q);
    this.scl.set(sx, sy, sz);
    this.m.scale(this.scl);
    this.m.setPosition(this.pos);
  }
}

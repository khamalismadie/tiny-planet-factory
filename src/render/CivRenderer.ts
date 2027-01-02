import {
  BatchedMesh3D,
  Material3D,
  Matrix4,
  Quaternion,
  RenderPassBit,
  TorusGeometry,
  Vector3,
  View3D,
  getAttributeData,
  Geometry3D,
  srgbToLinear,
} from '@pixi/3d';
import type { CivState } from '../sim/civ/types';
import type { TerrainConfig as WorldTerrainConfig } from '../sim/types';
import { createBuildingGeometries, createCitizenGeometry, createThreatGeometry } from './civGeometry';
import { terrainRadius } from './terrain';

const MAX_BUILDINGS = 64;
const MAX_CITIZENS = 80;
const MAX_THREATS = 4;
const MAX_ZONES = 8;

function colorizedTorus(radius: number, tube: number, hex: number): Geometry3D {
  const base = new TorusGeometry({ radius, tube, radialSegments: 4, tubularSegments: 24 });
  const pos = getAttributeData(base, 'aPosition', 3);
  const count = pos.length / 3;
  const r = srgbToLinear(((hex >> 16) & 255) / 255);
  const g = srgbToLinear(((hex >> 8) & 255) / 255);
  const b = srgbToLinear((hex & 255) / 255);
  const colors = new Float32Array(count * 4);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    normals[i * 3 + 1] = 1;
    colors[i * 4] = r;
    colors[i * 4 + 1] = g;
    colors[i * 4 + 2] = b;
    colors[i * 4 + 3] = 1;
  }
  return new Geometry3D({
    positions: new Float32Array(pos),
    normals,
    uvs,
    colors,
    indices: base.indices ? new Uint32Array(base.indices) : undefined,
    quantizeNormals: false,
  });
}

/**
 * Renders the entire Stone-to-Medieval settlement (buildings, autonomous houses,
 * Warga citizens, threats, and Holy/Preserve zone rings) in just 3 BatchedMesh3D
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
  private readonly m = new Matrix4();
  private readonly n = new Vector3();
  private readonly pos = new Vector3();
  private readonly scl = new Vector3();
  private time = 0;
  private citizenAnchors: Array<{ dir: [number, number, number]; role: string; sick: boolean; phase: number; active: boolean }> = [];
  private threatAnchors: Array<{ dir: [number, number, number]; kind: 'fire' | 'beast' | 'rebel'; active: boolean }> = [];
  private terrain: WorldTerrainConfig | null = null;
  private seed = 0;

  constructor(view: View3D) {
    const sharedMat = new Material3D({
      baseColor: 0xffffff,
      vertexColors: true,
      roughness: 0.86,
      flatShading: true,
    });
    const zoneMat = new Material3D({
      baseColor: 0xffffff,
      vertexColors: true,
      roughness: 0.45,
      flatShading: true,
    });

    this.buildingGeos = createBuildingGeometries();
    this.citizenGeos = {
      default: createCitizenGeometry(0x52a6d8),
      builder: createCitizenGeometry(0xd69644),
      water: createCitizenGeometry(0x3ba8dc),
      gatherer: createCitizenGeometry(0x5eb062),
      farmer: createCitizenGeometry(0x88b84e),
      priest: createCitizenGeometry(0xf4c652),
      medic: createCitizenGeometry(0x4fd1a5),
      courier: createCitizenGeometry(0xe08e54),
      guard: createCitizenGeometry(0x6c7c92),
      rebel: createCitizenGeometry(0xd84c4c),
    };
    this.threatGeos = {
      fire: createThreatGeometry('fire'),
      beast: createThreatGeometry('beast'),
      rebel: createThreatGeometry('rebel'),
    };
    this.holyGeo = colorizedTorus(1, 0.025, 0xffcf54);
    this.preserveGeo = colorizedTorus(1, 0.025, 0x4fd1a5);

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

  sync(civ: CivState, terrain: WorldTerrainConfig, seed: number): void {
    this.terrain = terrain;
    this.seed = seed;

    // 1. Buildings (1 batched draw call)
    for (let i = 0; i < MAX_BUILDINGS; i++) {
      const b = civ.buildings[i];
      if (!b) {
        this.buildingsBatch.setVisibleAt(i, false);
        continue;
      }
      const geo = this.buildingGeos[b.type] ?? this.buildingGeos.hut;
      this.buildingsBatch.setGeometryAt(i, geo);
      const scaleBase = b.type === 'town_hall' ? 0.098 : b.type === 'temple' ? 0.088 : b.type === 'reservoir' ? 0.082 : 0.068;
      const buildY = 0.28 + b.progress * 0.72;
      this.placeOnSphere(b.dir, terrain, seed, 0.002, scaleBase, scaleBase * buildY, scaleBase);
      this.buildingsBatch.setMatrixAt(i, this.m);
      this.buildingsBatch.setVisibleAt(i, true);
    }

    // 2. Citizens + Threats (1 batched draw call)
    this.citizenAnchors = [];
    for (let i = 0; i < MAX_CITIZENS; i++) {
      const c = civ.citizens[i];
      if (!c) {
        this.citizensBatch.setVisibleAt(i, false);
        continue;
      }
      const geo = c.sick ? this.citizenGeos.rebel : (this.citizenGeos[c.role] ?? this.citizenGeos.default);
      this.citizensBatch.setGeometryAt(i, geo);
      this.citizenAnchors.push({ dir: c.dir, role: c.role, sick: c.sick, phase: i * 1.13, active: true });
      this.placeOnSphere(c.dir, terrain, seed, 0.004, 0.036, 0.036, 0.036);
      this.citizensBatch.setMatrixAt(i, this.m);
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
      this.threatAnchors.push({ dir: t.dir, kind: t.kind, active: true });
      this.placeOnSphere(t.dir, terrain, seed, 0.012, 0.068, 0.075, 0.068);
      this.citizensBatch.setMatrixAt(slot, this.m);
      this.citizensBatch.setVisibleAt(slot, true);
    }

    // 3. Holy/Preserve Zones (1 batched draw call)
    for (let i = 0; i < MAX_ZONES; i++) {
      const z = civ.zones[i];
      if (!z) {
        this.zonesBatch.setVisibleAt(i, false);
        continue;
      }
      this.zonesBatch.setGeometryAt(i, z.kind === 'holy' ? this.holyGeo : this.preserveGeo);
      const r = z.radius;
      this.placeOnSphere(z.dir, terrain, seed, 0.02, r, r, r);
      this.zonesBatch.setMatrixAt(i, this.m);
      this.zonesBatch.setVisibleAt(i, true);
    }
  }

  update(deltaSeconds: number): void {
    if (!this.terrain) return;
    this.time += deltaSeconds;
    for (let i = 0; i < this.citizenAnchors.length; i++) {
      const c = this.citizenAnchors[i];
      const bob = Math.abs(Math.sin(this.time * 4.2 + c.phase)) * 0.008;
      this.placeOnSphere(c.dir, this.terrain, this.seed, 0.004 + bob, 0.036, 0.036, 0.036);
      this.citizensBatch.setMatrixAt(i, this.m);
    }
    for (let i = 0; i < this.threatAnchors.length; i++) {
      const t = this.threatAnchors[i];
      const pulse = 1 + Math.sin(this.time * 6.5 + i) * 0.14;
      this.placeOnSphere(t.dir, this.terrain, this.seed, 0.012, 0.068 * pulse, 0.078 * pulse, 0.068 * pulse);
      this.citizensBatch.setMatrixAt(MAX_CITIZENS + i, this.m);
    }
  }

  private placeOnSphere(
    dir: [number, number, number],
    terrain: WorldTerrainConfig,
    seed: number,
    lift: number,
    sx: number,
    sy: number,
    sz: number,
  ): void {
    const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const nx = dir[0] / len;
    const ny = dir[1] / len;
    const nz = dir[2] / len;
    const radius = terrainRadius(nx, ny, nz, seed, terrain) + lift;
    this.n.set(nx, ny, nz);
    this.pos.set(nx * radius, ny * radius, nz * radius);
    this.q.setFromUnitVectors(this.up, this.n);
    this.m.makeRotationFromQuaternion(this.q);
    this.scl.set(sx, sy, sz);
    this.m.scale(this.scl);
    this.m.setPosition(this.pos);
  }
}

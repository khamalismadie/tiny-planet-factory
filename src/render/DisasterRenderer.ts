import {
  BatchedMesh3D,
  CylinderGeometry,
  FlatMaterial,
  Geometry3D,
  IcosahedronGeometry,
  Matrix4,
  Quaternion,
  RenderPassBit,
  Vector3,
  View3D,
  getAttributeData,
  srgbToLinear,
} from '@pixi/3d';
import { METEOR_WARNING_SECONDS, sphericalBasis, type DisasterState } from '../sim/civ/disasters';
import type { TerrainConfig } from '../sim/types';
import { terrainRadius } from './terrain';

const MAX_FLAMES = 48;
const MAX_SMOKE = 48;
const MAX_STORM_CLOUDS = 4;
const MAX_STORM_DROPS = 96;
const MAX_LIGHTNING = 4;
const MAX_METEORS = 3;
const MAX_RINGS = 8; // target peringatan + shockwave + cincin tsunami
const TOTAL_SLOTS = MAX_FLAMES + MAX_SMOKE + MAX_STORM_CLOUDS + MAX_STORM_DROPS + MAX_LIGHTNING + MAX_METEORS + MAX_RINGS;

const OFF_FLAME = 0;
const OFF_SMOKE = OFF_FLAME + MAX_FLAMES;
const OFF_STORM_CLOUD = OFF_SMOKE + MAX_SMOKE;
const OFF_STORM_DROP = OFF_STORM_CLOUD + MAX_STORM_CLOUDS;
const OFF_LIGHTNING = OFF_STORM_DROP + MAX_STORM_DROPS;
const OFF_METEOR = OFF_LIGHTNING + MAX_LIGHTNING;
const OFF_RING = OFF_METEOR + MAX_METEORS;

function lin(hex: number): [number, number, number] {
  return [
    srgbToLinear(((hex >> 16) & 255) / 255),
    srgbToLinear(((hex >> 8) & 255) / 255),
    srgbToLinear((hex & 255) / 255),
  ];
}

/**
 * Mengubah geometri @pixi/3d menjadi unshared flat-shaded vertex-colored Geometry3D
 * sehingga semua objek bencana padat berbagi tepat 1 material (1 draw call!).
 */
function colorizeFlatGeometry(base: Geometry3D, topHex: number, bottomHex: number): Geometry3D {
  const srcPos = getAttributeData(base, 'aPosition', 3);
  const srcIdx = base.indices
    ? new Uint32Array(base.indices)
    : Uint32Array.from({ length: srcPos.length / 3 }, (_, i) => i);
  const faces = srcIdx.length / 3;
  const totalVerts = faces * 3;
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const col = new Float32Array(totalVerts * 4);
  const idx = new Uint32Array(totalVerts);
  const top = lin(topHex);
  const low = lin(bottomHex);

  let out = 0;
  for (let f = 0; f < faces; f++) {
    const pts: Array<[number, number, number]> = [];
    for (let k = 0; k < 3; k++) {
      const i = srcIdx[f * 3 + k] * 3;
      pts.push([srcPos[i], srcPos[i + 1], srcPos[i + 2]]);
    }
    const ux = pts[1][0] - pts[0][0], uy = pts[1][1] - pts[0][1], uz = pts[1][2] - pts[0][2];
    const vx = pts[2][0] - pts[0][0], vy = pts[2][1] - pts[0][1], vz = pts[2][2] - pts[0][2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    // Directional fake shading so faceted low-poly volumes pop crisply even on FlatMaterial.
    const t = Math.max(0, Math.min(1, 0.5 + ny * 0.38 + nx * 0.16));
    const cr = low[0] + (top[0] - low[0]) * t;
    const cg = low[1] + (top[1] - low[1]) * t;
    const cb = low[2] + (top[2] - low[2]) * t;
    for (const p of pts) {
      pos[out * 3] = p[0];
      pos[out * 3 + 1] = p[1];
      pos[out * 3 + 2] = p[2];
      norm[out * 3] = nx;
      norm[out * 3 + 1] = ny;
      norm[out * 3 + 2] = nz;
      col[out * 4] = cr;
      col[out * 4 + 1] = cg;
      col[out * 4 + 2] = cb;
      col[out * 4 + 3] = 1;
      idx[out] = out;
      out++;
    }
  }
  return new Geometry3D({ positions: pos, normals: norm, uvs: uv, colors: col, indices: idx });
}

/** Lidah api low-poly bergaya cel-shaded 3-band (#fff3a1, #ff7b00, #d92626). */
function buildFlameGeometry(): Geometry3D {
  const seg = 6;
  const rBase = 0.024;
  const rMid = 0.018;
  const hMid = 0.028;
  const hTip = 0.072;
  const core = lin(0xfff3a1);
  const mid = lin(0xff7b00);
  const tip = lin(0xd92626);

  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    color: [number, number, number],
  ) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    const base = pos.length / 3;
    for (const p of [a, b, c]) {
      pos.push(p[0], p[1], p[2]);
      norm.push(nx, ny, nz);
      uv.push(0, 0);
      col.push(color[0], color[1], color[2], 1);
    }
    idx.push(base, base + 1, base + 2);
  };

  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2;
    const a1 = ((i + 1) / seg) * Math.PI * 2;
    const p0: [number, number, number] = [Math.cos(a0) * rBase, 0, Math.sin(a0) * rBase];
    const p1: [number, number, number] = [Math.cos(a1) * rBase, 0, Math.sin(a1) * rBase];
    const m0: [number, number, number] = [Math.cos(a0) * rMid, hMid, Math.sin(a0) * rMid];
    const m1: [number, number, number] = [Math.cos(a1) * rMid, hMid, Math.sin(a1) * rMid];
    const t: [number, number, number] = [0, hTip, 0];
    pushTri(p0, p1, m1, core);
    pushTri(p0, m1, m0, mid);
    pushTri(m0, m1, t, tip);
  }
  return new Geometry3D({
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uv),
    colors: new Float32Array(col),
    indices: new Uint32Array(idx),
  });
}

/** Cincin tipis pipih vertex-colored sejajar bidang tangen (berbagi 1 material transparan). */
function buildRingGeometry(hex: number, inner = 0.72, outer = 1.0, segs = 24): Geometry3D {
  const c = lin(hex);
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const p = [
      [Math.cos(a0) * inner, 0.022, Math.sin(a0) * inner],
      [Math.cos(a0) * outer, 0.022, Math.sin(a0) * outer],
      [Math.cos(a1) * outer, 0.022, Math.sin(a1) * outer],
      [Math.cos(a1) * inner, 0.022, Math.sin(a1) * inner],
    ];
    const base = pos.length / 3;
    for (const v of p) {
      pos.push(v[0], v[1], v[2]);
      norm.push(0, 1, 0);
      uv.push(0, 0);
      col.push(c[0], c[1], c[2], 1);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return new Geometry3D({
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uv),
    colors: new Float32Array(col),
    indices: new Uint32Array(idx),
  });
}

/**
 * Renderer VFX Bencana Sferis Terpadu (Api, Asap, Hujan Badai, Kilat, Meteor, Shockwave & Tsunami).
 * Menggunakan 1 BatchedMesh3D dengan tepat 2 material vertex-colored (1 opaque + 1 transparent),
 * sehingga total biaya semua bencana aktif sekaligus hanya +2 draw call (0 saat tenang!).
 */
export class DisasterRenderer {
  private readonly batch: BatchedMesh3D;
  private readonly flameGeom = buildFlameGeometry();
  private readonly smokeGeom = colorizeFlatGeometry(new IcosahedronGeometry({ radius: 0.023, detail: 0 }), 0x626b7a, 0x2d323b);
  private readonly stormCloudGeom = colorizeFlatGeometry(new IcosahedronGeometry({ radius: 0.088, detail: 1 }), 0x566176, 0x272d3a);
  private readonly rainGeom = colorizeFlatGeometry(
    new CylinderGeometry({ radiusTop: 0.0022, radiusBottom: 0.0016, height: 0.052, radialSegments: 4 }),
    0xb3ecff,
    0x59b8ff,
  );
  private readonly lightningGeom = colorizeFlatGeometry(
    new CylinderGeometry({ radiusTop: 0.0044, radiusBottom: 0.0026, height: 0.145, radialSegments: 4 }),
    0xffffff,
    0x9edbff,
  );
  // Meteor rock: charcoal crust top, glowing molten core underneath!
  private readonly meteorGeom = colorizeFlatGeometry(new IcosahedronGeometry({ radius: 0.05, detail: 0 }), 0x483838, 0xff7b1f);
  private readonly warnRingGeom = buildRingGeometry(0xff3838, 0.68, 1.0, 24);
  private readonly shockRingGeom = buildRingGeometry(0xffe985, 0.72, 1.0, 24);
  private readonly tsunamiRingGeom = buildRingGeometry(0x63e6ff, 0.78, 1.0, 28);

  private readonly opaqueMat = new FlatMaterial({ baseColor: 0xffffff, vertexColors: true, fog: false });
  private readonly transparentMat = new FlatMaterial({ baseColor: 0xffffff, vertexColors: true, alphaMode: 'blend', alpha: 0.78, fog: false });

  private readonly up = new Vector3(0, 1, 0);
  private readonly q = new Quaternion();
  private readonly dirVec = new Vector3();
  private readonly posVec = new Vector3();
  private readonly scaleVec = new Vector3();
  private readonly matrix = new Matrix4();

  private state: DisasterState | null = null;
  private terrain: TerrainConfig | null = null;
  private seed = 1;
  private time = 0;
  private dropsPerStorm = 24;

  constructor(view: View3D) {
    this.batch = new BatchedMesh3D({ size: TOTAL_SLOTS });
    view.root.addChild(this.batch);
    for (let i = 0; i < TOTAL_SLOTS; i++) {
      this.batch.setGeometryAt(i, this.smokeGeom);
      this.batch.setMaterialAt(i, this.opaqueMat);
      this.batch.setPassesAt(i, RenderPassBit.OPAQUE);
      this.batch.setVisibleAt(i, false);
    }
  }

  setQuality(dropsPerStorm: number): void {
    this.dropsPerStorm = Math.max(8, Math.min(24, dropsPerStorm));
  }

  sync(disasters: DisasterState | undefined, terrain: TerrainConfig, seed: number): void {
    this.state = disasters ?? null;
    this.terrain = terrain;
    this.seed = seed;
  }

  private surfaceR(dir: [number, number, number]): number {
    if (!this.terrain) return 1.0;
    return Math.max(terrainRadius(dir[0], dir[1], dir[2], this.seed, this.terrain), this.terrain.seaLevel - 0.005);
  }

  private placeSlot(
    slot: number,
    geom: Geometry3D,
    transparent: boolean,
    px: number,
    py: number,
    pz: number,
    nx: number,
    ny: number,
    nz: number,
    sx: number,
    sy: number,
    sz: number,
  ): void {
    this.dirVec.set(nx, ny, nz).normalize();
    this.posVec.set(px, py, pz);
    this.scaleVec.set(sx, sy, sz);
    this.q.setFromUnitVectors(this.up, this.dirVec);
    this.matrix.makeRotationFromQuaternion(this.q).scale(this.scaleVec).setPosition(this.posVec);
    this.batch.setGeometryAt(slot, geom);
    this.batch.setMaterialAt(slot, transparent ? this.transparentMat : this.opaqueMat);
    this.batch.setPassesAt(slot, transparent ? RenderPassBit.TRANSPARENT : RenderPassBit.OPAQUE);
    this.batch.setMatrixAt(slot, this.matrix);
    this.batch.setVisibleAt(slot, true);
  }

  update(deltaSeconds: number): void {
    this.time += deltaSeconds;
    const ds = this.state;
    if (!ds || (ds.fires.length === 0 && ds.storms.length === 0 && ds.meteors.length === 0 && ds.tsunamis.length === 0)) {
      for (let i = 0; i < TOTAL_SLOTS; i++) {
        if (this.batch.getVisibleAt(i)) this.batch.setVisibleAt(i, false);
      }
      return;
    }

    // 1. Lidah Api & Asap Membubung (orientasi mengikuti U + W)
    const fires = ds.fires;
    for (let i = 0; i < MAX_FLAMES; i++) {
      const f = fires[i];
      if (!f || f.intensity <= 0.02) {
        this.batch.setVisibleAt(OFF_FLAME + i, false);
        this.batch.setVisibleAt(OFF_SMOKE + i, false);
        continue;
      }
      const r = this.surfaceR(f.dir);
      const basis = sphericalBasis(f.dir, [0, 0, 0], 9.81, 0.25);
      const pulse = 0.8 + 0.35 * Math.sin(this.time * 12 + f.cellId * 1.7);
      const sc = (0.55 + f.intensity * 0.9) * pulse;
      this.placeSlot(
        OFF_FLAME + i, this.flameGeom, false,
        f.dir[0] * r, f.dir[1] * r, f.dir[2] * r,
        basis.up[0] + basis.wind[0] * 0.55,
        basis.up[1] + basis.wind[1] * 0.55,
        basis.up[2] + basis.wind[2] * 0.55,
        sc, sc * 1.15, sc,
      );
      const phase = (this.time * 0.55 + f.cellId * 0.31) % 1;
      const smokeR = r + 0.055 + phase * 0.14;
      const smokeS = phase < 0.7 ? 0.55 + phase * 0.85 : Math.max(0.05, (1 - phase) / 0.3);
      this.placeSlot(
        OFF_SMOKE + i, this.smokeGeom, false,
        f.dir[0] * smokeR + basis.wind[0] * phase * 0.08,
        f.dir[1] * smokeR + basis.wind[1] * phase * 0.08,
        f.dir[2] * smokeR + basis.wind[2] * phase * 0.08,
        basis.up[0], basis.up[1], basis.up[2],
        smokeS, smokeS, smokeS,
      );
    }

    // 2. Awan Badai Lokal, Tetesan Hujan Terarah (-U + W), & Kilat
    let dropCursor = 0;
    for (let i = 0; i < MAX_STORM_CLOUDS; i++) {
      const s = ds.storms[i];
      if (!s) {
        this.batch.setVisibleAt(OFF_STORM_CLOUD + i, false);
        this.batch.setVisibleAt(OFF_LIGHTNING + i, false);
        continue;
      }
      const rCloud = Math.max(1.13, this.surfaceR(s.dir) + 0.12);
      const basis = sphericalBasis(s.dir, [0, 0, 0], 9.81, 0.2);
      const wobble = 1 + Math.sin(this.time * 3.1 + i) * 0.06;
      this.placeSlot(
        OFF_STORM_CLOUD + i, this.stormCloudGeom, false,
        s.dir[0] * rCloud, s.dir[1] * rCloud, s.dir[2] * rCloud,
        basis.up[0], basis.up[1], basis.up[2],
        1.55 * wobble, 0.58, 1.35 * wobble,
      );
      if (s.lightningFlash > 0.25) {
        const boltR = (this.surfaceR(s.dir) + rCloud) * 0.5;
        this.placeSlot(
          OFF_LIGHTNING + i, this.lightningGeom, false,
          s.dir[0] * boltR, s.dir[1] * boltR, s.dir[2] * boltR,
          basis.up[0] + Math.sin(this.time * 40) * 0.15, basis.up[1], basis.up[2],
          1.2, 1.0, 1.2,
        );
      } else {
        this.batch.setVisibleAt(OFF_LIGHTNING + i, false);
      }

      const helper: [number, number, number] = Math.abs(s.dir[1]) < 0.85 ? [0, 1, 0] : [1, 0, 0];
      const tx = helper[1] * s.dir[2] - helper[2] * s.dir[1];
      const ty = helper[2] * s.dir[0] - helper[0] * s.dir[2];
      const tz = helper[0] * s.dir[1] - helper[1] * s.dir[0];
      const tLen = Math.hypot(tx, ty, tz) || 1;
      const ux = tx / tLen, uy = ty / tLen, uz = tz / tLen;
      const vx = s.dir[1] * uz - s.dir[2] * uy;
      const vy = s.dir[2] * ux - s.dir[0] * uz;
      const vz = s.dir[0] * uy - s.dir[1] * ux;

      for (let d = 0; d < this.dropsPerStorm && dropCursor < MAX_STORM_DROPS; d++) {
        const prog = (this.time * 2.8 + d * 0.19 + i * 0.37) % 1;
        const ang = d * 2.39996;
        const spread = 0.08 * Math.sqrt((d + 1) / this.dropsPerStorm);
        const dx = s.dir[0] + (ux * Math.cos(ang) + vx * Math.sin(ang)) * spread;
        const dy = s.dir[1] + (uy * Math.cos(ang) + vy * Math.sin(ang)) * spread;
        const dz = s.dir[2] + (uz * Math.cos(ang) + vz * Math.sin(ang)) * spread;
        const dLen = Math.hypot(dx, dy, dz) || 1;
        const nx = dx / dLen, ny = dy / dLen, nz = dz / dLen;
        const rGround = this.surfaceR([nx, ny, nz]);
        const rDrop = rCloud - 0.02 - prog * (rCloud - rGround);
        this.placeSlot(
          OFF_STORM_DROP + dropCursor, this.rainGeom, false,
          nx * rDrop, ny * rDrop, nz * rDrop,
          nx + basis.wind[0] * 0.25, ny + basis.wind[1] * 0.25, nz + basis.wind[2] * 0.25,
          1, 1, 1,
        );
        dropCursor++;
      }
    }
    for (let i = dropCursor; i < MAX_STORM_DROPS; i++) {
      this.batch.setVisibleAt(OFF_STORM_DROP + i, false);
    }

    // 3. Meteor 3-Tahap + Shockwave + Cincin Tsunami
    let ringCursor = 0;
    for (let i = 0; i < MAX_METEORS; i++) {
      const m = ds.meteors[i];
      if (!m) {
        this.batch.setVisibleAt(OFF_METEOR + i, false);
        continue;
      }
      const rGround = this.surfaceR(m.targetDir);
      if (m.stage === 'warning') {
        const frac = Math.max(0, Math.min(1, m.timeLeft / METEOR_WARNING_SECONDS));
        const rMeteor = rGround + frac * 1.35;
        this.placeSlot(
          OFF_METEOR + i, this.meteorGeom, false,
          m.targetDir[0] * rMeteor, m.targetDir[1] * rMeteor, m.targetDir[2] * rMeteor,
          m.targetDir[0], m.targetDir[1], m.targetDir[2],
          1.05 + (1 - frac) * 0.3, 1.2, 1.05 + (1 - frac) * 0.3,
        );
        if (ringCursor < MAX_RINGS) {
          const pulse = 0.11 + Math.sin(this.time * 16) * 0.025;
          this.placeSlot(
            OFF_RING + ringCursor, this.warnRingGeom, true,
            m.targetDir[0] * (rGround + 0.032), m.targetDir[1] * (rGround + 0.032), m.targetDir[2] * (rGround + 0.032),
            m.targetDir[0], m.targetDir[1], m.targetDir[2],
            pulse, 1, pulse,
          );
          ringCursor++;
        }
      } else {
        this.batch.setVisibleAt(OFF_METEOR + i, false);
        if (ringCursor < MAX_RINGS && m.impactAge < 0.45) {
          const t = m.impactAge / 0.45;
          const ringScale = 0.06 + t * 0.34;
          this.placeSlot(
            OFF_RING + ringCursor, this.shockRingGeom, true,
            m.targetDir[0] * (rGround + 0.036), m.targetDir[1] * (rGround + 0.036), m.targetDir[2] * (rGround + 0.036),
            m.targetDir[0], m.targetDir[1], m.targetDir[2],
            ringScale, 1, ringScale,
          );
          ringCursor++;
        }
      }
    }

    // Gelombang Tsunami (maks 3 cincin geodesik melebar)
    for (const wave of ds.tsunamis) {
      if (ringCursor >= MAX_RINGS) break;
      const theta = Math.min(Math.PI * 0.48, wave.speed * wave.age);
      const ringRadius = Math.sin(theta) * 1.035;
      const planeDist = Math.cos(theta) * 1.035;
      this.placeSlot(
        OFF_RING + ringCursor, this.tsunamiRingGeom, true,
        wave.epicenter[0] * planeDist, wave.epicenter[1] * planeDist, wave.epicenter[2] * planeDist,
        wave.epicenter[0], wave.epicenter[1], wave.epicenter[2],
        Math.max(0.08, ringRadius), 1, Math.max(0.08, ringRadius),
      );
      ringCursor++;
    }

    for (let i = ringCursor; i < MAX_RINGS; i++) {
      this.batch.setVisibleAt(OFF_RING + i, false);
    }
  }
}

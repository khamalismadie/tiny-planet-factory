import {
  Geometry3D,
  getAttributeData,
  IcosahedronGeometry,
  Material3D,
  Mesh3D,
  srgbToLinear,
} from '@pixi/3d';
import { DEFAULT_TERRAIN_CONFIG, type Environment, type TerrainConfig } from '../sim/types';
import { mexicanHatCraterDelta } from '../sim/civ/disasters';
import { terrainRadius } from './terrain';

export interface BiomePalette {
  background: number;
  primary: number;
  secondary: number;
  accent: number;
  water: number;
}

interface SurfacePalette {
  barren: number;
  dry: number;
  ocean: number;
  shore: number;
  grass: number;
  lush: number;
  rock: number;
  snow: number;
}

// Curated flat-shaded diorama palettes matching the 9-planet reference sheet.
const SURFACE_PALETTES: Record<string, SurfacePalette> = {
  terra: {
    barren: 0x9b6d48,
    dry: 0xb7885a,
    ocean: 0x45b4ea,
    shore: 0xcfe8f0,
    grass: 0x7ac14e,
    lush: 0x459c43,
    rock: 0x877666,
    snow: 0xf4f9ff,
  },
  dune: {
    barren: 0xdba95c,
    dry: 0xf0cc7a,
    ocean: 0x3db6be,
    shore: 0xf2e2b2,
    grass: 0xe4ba66,
    lush: 0xc99648,
    rock: 0xbd6e44,
    snow: 0xf7ecd2,
  },
  glaciere: {
    barren: 0x9fd2ec,
    dry: 0xcbe8f8,
    ocean: 0x3b8ec4,
    shore: 0xdff5ff,
    grass: 0xb8e0f2,
    lush: 0x7bbad8,
    rock: 0x628ea8,
    snow: 0xf7fbff,
  },
  inferna: {
    barren: 0x463d42,
    dry: 0x614e4a,
    ocean: 0xff6e24,
    shore: 0xffbc3b,
    grass: 0x804238,
    lush: 0xc44828,
    rock: 0x2f2b30,
    snow: 0xffa64d,
  },
  aquaria: {
    barren: 0xd9bf84,
    dry: 0xebd89e,
    ocean: 0x1e86c4,
    shore: 0x7ce6ea,
    grass: 0x72c254,
    lush: 0x3e9e4c,
    rock: 0x7b9198,
    snow: 0xeafbff,
  },
  sakura: {
    barren: 0xcfa482,
    dry: 0xe0c0a0,
    ocean: 0x5abce0,
    shore: 0xd4f0f8,
    grass: 0x8ac264,
    lush: 0x63a14e,
    rock: 0x9c929c,
    snow: 0xffd2e4,
  },
  mycelia: {
    barren: 0x3b2f58,
    dry: 0x524075,
    ocean: 0x3cc8d6,
    shore: 0x8cf0ee,
    grass: 0x56428c,
    lush: 0x7b56b8,
    rock: 0x2d2644,
    snow: 0xdcf4ff,
  },
  aurelia: {
    barren: 0xb88446,
    dry: 0xe2c272,
    ocean: 0x5ea2ad,
    shore: 0xe4d4a8,
    grass: 0xd4aa54,
    lush: 0xb28b3e,
    rock: 0x8f6b4e,
    snow: 0xf7edd6,
  },
  cosmos: {
    barren: 0x6b5e54,
    dry: 0x8e7d6c,
    ocean: 0x465294,
    shore: 0x9e9cf0,
    grass: 0x7e6ea8,
    lush: 0x5e5488,
    rock: 0x4f4648,
    snow: 0xe6dff8,
  },
};

function mixHex(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return (r << 16) | (g << 8) | bl;
}

function deriveSurfacePalette(planetId: string, biome?: BiomePalette): SurfacePalette {
  const curated = SURFACE_PALETTES[planetId];
  if (curated) return curated;
  if (!biome) return SURFACE_PALETTES.terra;
  const liftedBg = mixHex(biome.background, 0xffffff, 0.24);
  return {
    barren: mixHex(liftedBg, biome.accent, 0.42),
    dry: mixHex(biome.accent, biome.secondary, 0.3),
    ocean: biome.water,
    shore: mixHex(biome.water, 0xf2fbff, 0.55),
    grass: mixHex(biome.secondary, biome.primary, 0.48),
    lush: mixHex(biome.primary, 0x162418, 0.08),
    rock: mixHex(liftedBg, 0x7d7a7e, 0.56),
    snow: mixHex(biome.secondary, 0xf7fbff, 0.78),
  };
}

function linear(hex: number): [number, number, number] {
  return [
    srgbToLinear(((hex >> 16) & 255) / 255),
    srgbToLinear(((hex >> 8) & 255) / 255),
    srgbToLinear((hex & 255) / 255),
  ];
}

function hash01(a: number, b: number): number {
  let h = Math.imul(a + 1, 374761393) ^ Math.imul(b + 1, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const INITIAL_ENV: Environment = {
  temperature: 18,
  water: 22,
  humidity: 25,
  oxygen: 10,
  fertility: 20,
  biodiversity: 5,
  energy: 50,
  stability: 38,
};

/**
 * Unshared-face low-poly planet sphere: each triangle owns its own vertices,
 * flat geometric normal, height classification, and subtle facet tone jitter
 * so the globe reads crisp and sculpted with zero textures and zero extra draw calls.
 */
export class PlanetMesh {
  readonly mesh: Mesh3D;
  private readonly geometry: Geometry3D;
  private readonly sourcePositions: Float32Array;
  private readonly sourceIndices: Uint32Array;
  private readonly faceCount: number;
  private readonly positions: Float32Array;
  private readonly normals: Float32Array;
  private readonly uvs: Float32Array;
  private readonly colors: Float32Array;
  private readonly indices: Uint32Array;
  private readonly faceHeights: Float32Array;
  private readonly faceUp: Float32Array;
  private readonly faceJitter: Float32Array;
  private readonly faceIsLandSlope: Float32Array;
  private env: Environment = { ...INITIAL_ENV };
  private terrain: TerrainConfig = { ...DEFAULT_TERRAIN_CONFIG };
  private planetId = 'terra';
  private surfacePalette: SurfacePalette = SURFACE_PALETTES.terra;
  private seasonFrozen = false;
  private craters: Array<{ dir: [number, number, number]; depth: number; radius: number; sigma: number }> = [];

  constructor(
    seed: number,
    detail = 4,
    terrain: TerrainConfig = DEFAULT_TERRAIN_CONFIG,
    planetId = 'terra',
    biome?: BiomePalette,
  ) {
    this.terrain = { ...terrain };
    this.planetId = planetId;
    this.surfacePalette = deriveSurfacePalette(planetId, biome);
    const base = new IcosahedronGeometry({ radius: 1, detail });
    this.sourcePositions = getAttributeData(base, 'aPosition', 3);
    this.sourceIndices = base.indices
      ? new Uint32Array(base.indices)
      : Uint32Array.from({ length: this.sourcePositions.length / 3 }, (_, i) => i);
    this.faceCount = this.sourceIndices.length / 3;
    const vertexCount = this.faceCount * 3;

    this.positions = new Float32Array(vertexCount * 3);
    this.normals = new Float32Array(vertexCount * 3);
    this.uvs = new Float32Array(vertexCount * 2);
    this.colors = new Float32Array(vertexCount * 4);
    this.indices = new Uint32Array(vertexCount);
    for (let i = 0; i < vertexCount; i++) this.indices[i] = i;

    this.faceHeights = new Float32Array(this.faceCount);
    this.faceUp = new Float32Array(this.faceCount);
    this.faceJitter = new Float32Array(this.faceCount);
    this.faceIsLandSlope = new Float32Array(this.faceCount);

    for (let f = 0; f < this.faceCount; f++) {
      this.faceJitter[f] = 0.91 + hash01(f, 31) * 0.18;
    }

    this.geometry = new Geometry3D({
      positions: this.positions,
      normals: this.normals,
      uvs: this.uvs,
      colors: this.colors,
      indices: this.indices,
      dynamic: true,
      quantizeNormals: false,
    });
    this.mesh = new Mesh3D({
      geometry: this.geometry,
      material: new Material3D({ baseColor: 0xffffff, vertexColors: true, roughness: 0.92, flatShading: true }),
      eventMode: 'static',
      hitVolume: 'geometry',
      castShadow: false,
    });

    this.rebuild(seed);
    this.update(this.env);
  }

  reseed(
    seed: number,
    terrain: TerrainConfig = this.terrain,
    planetId = this.planetId,
    biome?: BiomePalette,
  ): void {
    this.terrain = { ...terrain };
    this.planetId = planetId;
    this.surfacePalette = deriveSurfacePalette(planetId, biome);
    this.rebuild(seed);
    this.update(this.env);
  }

  setSeasonFrozen(frozen: boolean): void {
    if (this.seasonFrozen === frozen) return;
    this.seasonFrozen = frozen;
    this.update(this.env);
  }

  craterOffset(nx: number, ny: number, nz: number): number {
    if (this.craters.length === 0) return 0;
    let total = 0;
    for (const c of this.craters) {
      const dot = Math.max(-1, Math.min(1, nx * c.dir[0] + ny * c.dir[1] + nz * c.dir[2]));
      total += mexicanHatCraterDelta(Math.acos(dot), c.depth, c.radius, c.sigma);
    }
    return total;
  }

  /**
   * Deformasi kawah permanen (Mexican Hat) langsung pada BufferAttribute posisi planet.
   * Memanggil buffer.update() hanya 1× per tumbukan (0 draw call tambahan).
   */
  applyCrater(dir: [number, number, number], depth = 0.068, craterRadius = 0.22, sigma = 0.14): void {
    const lenD = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const dx = dir[0] / lenD;
    const dy = dir[1] / lenD;
    const dz = dir[2] / lenD;
    this.craters.push({ dir: [dx, dy, dz], depth, radius: craterRadius, sigma });
    let touched = false;
    const scorch = linear(0x4f3e36);
    let minX = this.geometry.bounds3D.min.x;
    let minY = this.geometry.bounds3D.min.y;
    let minZ = this.geometry.bounds3D.min.z;
    let maxX = this.geometry.bounds3D.max.x;
    let maxY = this.geometry.bounds3D.max.y;
    let maxZ = this.geometry.bounds3D.max.z;

    for (let f = 0; f < this.faceCount; f++) {
      const fBase = f * 3;
      let faceTouched = false;
      for (let k = 0; k < 3; k++) {
        const o = (fBase + k) * 3;
        const px = this.positions[o];
        const py = this.positions[o + 1];
        const pz = this.positions[o + 2];
        const r = Math.hypot(px, py, pz) || 1;
        const nx = px / r;
        const ny = py / r;
        const nz = pz / r;
        const dot = Math.max(-1, Math.min(1, nx * dx + ny * dy + nz * dz));
        const arcDist = Math.acos(dot);
        const delta = mexicanHatCraterDelta(arcDist, depth, craterRadius, sigma);
        if (Math.abs(delta) > 0.0005) {
          const newR = Math.max(0.72, r + delta);
          const wx = nx * newR;
          const wy = ny * newR;
          const wz = nz * newR;
          this.positions[o] = wx;
          this.positions[o + 1] = wy;
          this.positions[o + 2] = wz;
          minX = Math.min(minX, wx); minY = Math.min(minY, wy); minZ = Math.min(minZ, wz);
          maxX = Math.max(maxX, wx); maxY = Math.max(maxY, wy); maxZ = Math.max(maxZ, wz);
          faceTouched = true;
          touched = true;
        }
      }
      if (faceTouched) {
        const o0 = fBase * 3;
        const o1 = (fBase + 1) * 3;
        const o2 = (fBase + 2) * 3;
        const ux = this.positions[o1] - this.positions[o0];
        const uy = this.positions[o1 + 1] - this.positions[o0 + 1];
        const uz = this.positions[o1 + 2] - this.positions[o0 + 2];
        const vx = this.positions[o2] - this.positions[o0];
        const vy = this.positions[o2 + 1] - this.positions[o0 + 1];
        const vz = this.positions[o2 + 2] - this.positions[o0 + 2];
        let fnx = uy * vz - uz * vy;
        let fny = uz * vx - ux * vz;
        let fnz = ux * vy - uy * vx;
        const nLen = Math.hypot(fnx, fny, fnz) || 1;
        fnx /= nLen; fny /= nLen; fnz /= nLen;
        const mx = (this.positions[o0] + this.positions[o1] + this.positions[o2]) / 3;
        const my = (this.positions[o0 + 1] + this.positions[o1 + 1] + this.positions[o2 + 1]) / 3;
        const mz = (this.positions[o0 + 2] + this.positions[o1 + 2] + this.positions[o2 + 2]) / 3;
        if (fnx * mx + fny * my + fnz * mz < 0) {
          fnx = -fnx; fny = -fny; fnz = -fnz;
        }
        for (let k = 0; k < 3; k++) {
          const o = (fBase + k) * 3;
          this.normals[o] = fnx;
          this.normals[o + 1] = fny;
          this.normals[o + 2] = fnz;
          const co = (fBase + k) * 4;
          this.colors[co] = this.colors[co] * 0.52 + scorch[0] * 0.48;
          this.colors[co + 1] = this.colors[co + 1] * 0.52 + scorch[1] * 0.48;
          this.colors[co + 2] = this.colors[co + 2] * 0.52 + scorch[2] * 0.48;
        }
      }
    }

    if (touched) {
      this.geometry.bounds3D.set({ x: minX, y: minY, z: minZ }, { x: maxX, y: maxY, z: maxZ });
      this.geometry.boundsSphere.setFromBox(this.geometry.bounds3D);
      this.geometry.attributes.aPosition.buffer.update();
      this.geometry.attributes.aNormal.buffer.update();
      this.geometry.attributes.aColor.buffer.update();
    }
  }

  private rebuild(seed: number): void {
    this.craters = [];
    const vertCount = this.sourcePositions.length / 3;
    const displaced = new Float32Array(this.sourcePositions.length);
    const heights = new Float32Array(vertCount);
    const baseline = this.terrain.seaLevel - this.terrain.amplitude * 0.9;
    const span = Math.max(0.02, this.terrain.amplitude * 2 + this.terrain.ridge * 0.08);

    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;

    for (let i = 0; i < vertCount; i++) {
      const o = i * 3;
      const sx = this.sourcePositions[o];
      const sy = this.sourcePositions[o + 1];
      const sz = this.sourcePositions[o + 2];
      const len = Math.hypot(sx, sy, sz) || 1;
      const nx = sx / len;
      const ny = sy / len;
      const nz = sz / len;
      const radius = terrainRadius(nx, ny, nz, seed, this.terrain);
      const px = nx * radius;
      const py = ny * radius;
      const pz = nz * radius;
      displaced[o] = px;
      displaced[o + 1] = py;
      displaced[o + 2] = pz;
      heights[i] = (radius - baseline) / span;
      minX = Math.min(minX, px);
      minY = Math.min(minY, py);
      minZ = Math.min(minZ, pz);
      maxX = Math.max(maxX, px);
      maxY = Math.max(maxY, py);
      maxZ = Math.max(maxZ, pz);
    }

    this.geometry.bounds3D.set({ x: minX, y: minY, z: minZ }, { x: maxX, y: maxY, z: maxZ });
    this.geometry.boundsSphere.setFromBox(this.geometry.bounds3D);

    for (let f = 0; f < this.faceCount; f++) {
      const aIdx = this.sourceIndices[f * 3];
      const bIdx = this.sourceIndices[f * 3 + 1];
      const cIdx = this.sourceIndices[f * 3 + 2];
      const ia = aIdx * 3;
      const ib = bIdx * 3;
      const ic = cIdx * 3;
      const ax = displaced[ia];
      const ay = displaced[ia + 1];
      const az = displaced[ia + 2];
      const bx = displaced[ib];
      const by = displaced[ib + 1];
      const bz = displaced[ib + 2];
      const cx = displaced[ic];
      const cy = displaced[ic + 1];
      const cz = displaced[ic + 2];

      const ux = bx - ax;
      const uy = by - ay;
      const uz = bz - az;
      const vx = cx - ax;
      const vy = cy - ay;
      const vz = cz - az;
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;

      // Ensure face normal points outward from planet center.
      const mx = (ax + bx + cx) / 3;
      const my = (ay + by + cy) / 3;
      const mz = (az + bz + cz) / 3;
      if (nx * mx + ny * my + nz * mz < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }

      const mLen = Math.hypot(mx, my, mz) || 1;
      const radialDot = Math.max(0, Math.min(1, (nx * mx + ny * my + nz * mz) / mLen));

      this.faceHeights[f] = (heights[aIdx] + heights[bIdx] + heights[cIdx]) / 3;
      this.faceUp[f] = ny;
      this.faceIsLandSlope[f] = 1 - radialDot;

      const corners = [
        [ax, ay, az],
        [bx, by, bz],
        [cx, cy, cz],
      ];
      for (let k = 0; k < 3; k++) {
        const o = (f * 3 + k) * 3;
        this.positions[o] = corners[k][0];
        this.positions[o + 1] = corners[k][1];
        this.positions[o + 2] = corners[k][2];
        this.normals[o] = nx;
        this.normals[o + 1] = ny;
        this.normals[o + 2] = nz;
      }
    }

    this.geometry.attributes.aPosition.buffer.update();
    this.geometry.attributes.aNormal.buffer.update();
  }

  update(env: Environment): void {
    this.env = { ...env };
    const green = Math.max(0, Math.min(1, (env.oxygen - 10) / 55));
    const wet = Math.max(0, Math.min(1, (env.water - 20) / 45));
    const cold = Math.max(0, Math.min(1, (18 - env.temperature) / 25));
    const palette = this.surfacePalette;
    const barren = linear(palette.barren);
    const dry = linear(palette.dry);
    const ocean = linear(palette.ocean);
    const shore = linear(palette.shore);
    const grass = linear(palette.grass);
    const lush = linear(palette.lush);
    const rock = linear(palette.rock);
    const snow = linear(palette.snow);
    const isVolcanic = this.planetId === 'inferna';
    const isOceanWorld = this.planetId === 'aquaria';

    for (let f = 0; f < this.faceCount; f++) {
      const h = this.faceHeights[f];
      const slope = this.faceIsLandSlope[f];
      const lowland = isOceanWorld ? h < 0.72 : h < 0.44;
      const waterLevel = isVolcanic ? 0.22 : isOceanWorld ? 0.56 + (1 - wet) * 0.06 : 0.22 + (1 - wet) * 0.1;
      const isWater = lowland && (isVolcanic ? h < waterLevel : wet > 0.2 && h < waterLevel);
      const isShore = !isWater && !isVolcanic && (wet > 0.28 && h < waterLevel + (isOceanWorld ? 0.07 : 0.055));

      let from: [number, number, number];
      let to: [number, number, number];
      let mix: number;

      if (isWater) {
        const depth = Math.max(0, Math.min(1, (waterLevel - h) / 0.16));
        if (this.seasonFrozen && !isVolcanic) {
          from = snow;
          to = shore;
          mix = 0.55 + depth * 0.25;
        } else {
          from = shore;
          to = ocean;
          mix = 0.55 + depth * 0.45;
        }
      } else if (isShore) {
        from = this.seasonFrozen && !isVolcanic ? snow : dry;
        to = shore;
        mix = this.seasonFrozen && !isVolcanic ? 0.5 : 0.35;
      } else if (h > 0.76 || (h > 0.56 && slope > 0.24)) {
        from = rock;
        to = cold > 0.35 || this.planetId === 'glaciere' ? snow : rock;
        mix = this.planetId === 'glaciere' ? Math.max(0.68, cold) : cold > 0.35 ? cold : 0;
      } else {
        // Warm cocoa/biome crust with crisp green/lush meadow patches where thriving.
        const starterLift = this.planetId === 'terra' ? 0.58 : 0;
        const patchBoost = green * 1.1 + starterLift + (h > 0.4 && h < 0.68 ? 0.14 : -0.14);
        const lushMask = Math.max(0, Math.min(1, patchBoost));
        if (lushMask < 0.38) {
          from = barren;
          to = dry;
          mix = lushMask / 0.38;
        } else {
          from = dry;
          to = lushMask > 0.72 ? lush : grass;
          mix = (lushMask - 0.38) / 0.62;
        }
      }

      // Cool/warm subtle facet contrast keeps every flat triangle distinct.
      const upward = Math.max(0, this.faceUp[f]);
      const jitter = isWater ? 0.96 + (this.faceJitter[f] - 0.91) * 0.45 : this.faceJitter[f];
      const shade = Math.max(0.76, Math.min(1.16, (0.88 + upward * 0.14) * jitter));
      const r = (from[0] + (to[0] - from[0]) * mix) * shade;
      const g = (from[1] + (to[1] - from[1]) * mix) * shade;
      const b = (from[2] + (to[2] - from[2]) * mix) * shade;

      for (let k = 0; k < 3; k++) {
        const offset = (f * 3 + k) * 4;
        this.colors[offset] = r;
        this.colors[offset + 1] = g;
        this.colors[offset + 2] = b;
        this.colors[offset + 3] = 1;
      }
    }
    this.geometry.attributes.aColor.buffer.update();
  }
}

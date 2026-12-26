import { DEFAULT_TERRAIN_CONFIG, type TerrainConfig } from '../sim/types';

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const smoothstep = (value: number): number => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Planet configs author terrain in game units (seaLevel 4..26, amplitude 14..36),
 * while the camera, props and weather FX are built for a radius of ~1. Convert
 * once at the render boundary so the simulation data and DNA stay untouched.
 */
export function normalizeTerrainForRender(config: TerrainConfig = DEFAULT_TERRAIN_CONFIG): TerrainConfig {
  const amplitude = Number.isFinite(config.amplitude) ? config.amplitude : DEFAULT_TERRAIN_CONFIG.amplitude;
  const frequency = Number.isFinite(config.frequency) ? config.frequency : DEFAULT_TERRAIN_CONFIG.frequency;
  const ridge = Number.isFinite(config.ridge) ? config.ridge : DEFAULT_TERRAIN_CONFIG.ridge;
  const seaLevel = Number.isFinite(config.seaLevel) ? config.seaLevel : DEFAULT_TERRAIN_CONFIG.seaLevel;

  // Already in render units: legacy saves, defaults, or a repeated normalization.
  if (seaLevel < 2 || amplitude < 1) {
    const renderAmplitude = clamp(amplitude, 0.012, 0.06);
    return {
      amplitude: renderAmplitude,
      frequency: clamp(frequency, 0.6, 2.4),
      ridge: clamp(ridge, 0, renderAmplitude * 0.6),
      seaLevel: clamp(seaLevel, 0.92, 1.08),
    };
  }

  const amplitudeRatio = clamp((amplitude - 14) / 22, 0, 1);
  const seaRatio = clamp((seaLevel - 4) / 22, 0, 1);
  const renderAmplitude = 0.018 + amplitudeRatio * 0.034;
  return {
    amplitude: renderAmplitude,
    frequency: clamp(frequency * 24, 0.9, 2.0),
    ridge: clamp(ridge, 0, 1) * renderAmplitude * 0.6,
    seaLevel: 0.94 + seaRatio * 0.12,
  };
}

function hashLattice(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x ^ seed, 0x27d4eb2d);
  h = Math.imul(h ^ Math.imul(y, 0x165667b1), 0x85ebca6b);
  h = Math.imul(h ^ Math.imul(z, 0x9e3779b1), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 0xffffffff * 2 - 1;
}

/** Seam-free 3D value noise sampled on the unit sphere. */
function valueNoise3(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);
  const fz = smoothstep(z - iz);
  const c000 = hashLattice(ix, iy, iz, seed);
  const c100 = hashLattice(ix + 1, iy, iz, seed);
  const c010 = hashLattice(ix, iy + 1, iz, seed);
  const c110 = hashLattice(ix + 1, iy + 1, iz, seed);
  const c001 = hashLattice(ix, iy, iz + 1, seed);
  const c101 = hashLattice(ix + 1, iy, iz + 1, seed);
  const c011 = hashLattice(ix, iy + 1, iz + 1, seed);
  const c111 = hashLattice(ix + 1, iy + 1, iz + 1, seed);
  const x00 = c000 + (c100 - c000) * fx;
  const x10 = c010 + (c110 - c010) * fx;
  const x01 = c001 + (c101 - c001) * fx;
  const x11 = c011 + (c111 - c011) * fx;
  const y0 = x00 + (x10 - x00) * fy;
  const y1 = x01 + (x11 - x01) * fy;
  return y0 + (y1 - y0) * fz;
}

function fractalTerrain(nx: number, ny: number, nz: number, frequency: number, seed: number): number {
  const x = nx * frequency;
  const y = ny * frequency;
  const z = nz * frequency;
  const broad = valueNoise3(x * 0.72, y * 0.72, z * 0.72, seed ^ 0x2c1b3c6d);
  const mid = valueNoise3(x * 1.65 + 13.1, y * 1.65 - 7.7, z * 1.65 + 3.4, seed ^ 0x297a2d39);
  const detail = valueNoise3(x * 3.7 - 5.2, y * 3.7 + 9.3, z * 3.7 - 11.8, seed ^ 0x1b873593);
  return broad * 0.58 + mid * 0.29 + detail * 0.13;
}

/**
 * Seeded miniature-world terrain:
 * - broad continental masses create large readable landforms,
 * - mid/detail noise breaks up overly smooth surfaces,
 * - ridged noise creates mountain chains rather than isolated noisy bumps.
 *
 * The function is direction-based (not UV-based), so there are no longitude seams.
 */
export function terrainRadius(
  nx: number,
  ny: number,
  nz: number,
  seed: number,
  config: TerrainConfig = DEFAULT_TERRAIN_CONFIG,
): number {
  const frequency = clamp(config.frequency, 0.6, 2.4);
  // Low-frequency domain warp breaks up concentric/noisy-looking landmasses.
  const warpX = valueNoise3(nx * frequency * 0.7 + 31, ny * frequency * 0.7 - 17, nz * frequency * 0.7 + 9, seed ^ 0x4cf5ad43);
  const warpY = valueNoise3(nx * frequency * 0.7 - 11, ny * frequency * 0.7 + 29, nz * frequency * 0.7 - 5, seed ^ 0x239b961b);
  const warpZ = valueNoise3(nx * frequency * 0.7 + 7, ny * frequency * 0.7 + 13, nz * frequency * 0.7 - 37, seed ^ 0xab0e9789);
  const x = nx + warpX * 0.12;
  const y = ny + warpY * 0.12;
  const z = nz + warpZ * 0.12;
  const continent = fractalTerrain(x, y, z, frequency * 1.05, seed);
  const detail = fractalTerrain(x, y, z, frequency * 2.1, seed ^ 0x68bc21eb);

  // Two overlapping ridged fields create connected ranges with varied crests.
  const ridgeA = valueNoise3(x * frequency * 2.8 + 19, y * frequency * 2.8 - 23, z * frequency * 2.8 + 5, seed ^ 0x02e5be93);
  const ridgeB = valueNoise3(x * frequency * 4.1 - 41, y * frequency * 4.1 + 7, z * frequency * 4.1 + 29, seed ^ 0x7f4a7c15);
  const ridgeShape = Math.pow(1 - Math.abs(ridgeA), 2.15) * 0.72 + Math.pow(1 - Math.abs(ridgeB), 2.6) * 0.28;
  const mountainMask = smoothstep((continent + 0.08) * 1.8);

  // Narrow low-frequency channels cut through highlands, suggesting valleys
  // without adding separate meshes or breaking the shared surface sampler.
  const valleyField = valueNoise3(x * frequency * 1.35 + 53, y * frequency * 1.35 - 31, z * frequency * 1.35 + 17, seed ^ 0x165667b1);
  const valleyMask = (1 - smoothstep(Math.abs(valleyField) / 0.2)) * mountainMask;
  const mountainRelief = (ridgeShape - 0.34) * config.ridge * 0.92 * mountainMask;
  const valleyCarve = valleyMask * config.ridge * 0.16;
  const landform = continent * 0.66 + detail * 0.16 + mountainRelief - valleyCarve;
  const bounded = clamp(landform, -0.95, 0.95);
  return config.seaLevel + bounded * config.amplitude;
}

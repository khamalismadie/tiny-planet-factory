import type { Environment, PlacedObject, TerrainConfig } from '../sim/types';
import { terrainRadius } from './terrain';

type Direction = [number, number, number];

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = clamp((value - edge0) / Math.max(0.0001, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

function hash(value: number): number {
  let x = value | 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
}

function hashText(value: string): number {
  let result = 2166136261;
  for (let i = 0; i < value.length; i++) {
    result = Math.imul(result ^ value.charCodeAt(i), 16777619);
  }
  return result >>> 0;
}

function random01(seed: number, index: number, salt: number): number {
  return hash(seed ^ Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) / 0xffffffff;
}

function normalize(v: Direction): Direction {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

function sampleSlope(dir: Direction, seed: number, terrain: TerrainConfig): number {
  const helper: Direction = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const tangent = normalize([
    helper[1] * dir[2] - helper[2] * dir[1],
    helper[2] * dir[0] - helper[0] * dir[2],
    helper[0] * dir[1] - helper[1] * dir[0],
  ]);
  const offset = 0.012;
  const a = normalize([dir[0] + tangent[0] * offset, dir[1] + tangent[1] * offset, dir[2] + tangent[2] * offset]);
  const b = normalize([dir[0] - tangent[0] * offset, dir[1] - tangent[1] * offset, dir[2] - tangent[2] * offset]);
  const ra = terrainRadius(a[0], a[1], a[2], seed, terrain);
  const rb = terrainRadius(b[0], b[1], b[2], seed, terrain);
  return clamp(Math.abs(ra - rb) / (offset * 2), 0, 1);
}

function clusterCenters(seed: number, count = 9, salt = 31): Direction[] {
  const golden = Math.PI * (3 - Math.sqrt(5));
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - 2 * (i + 0.5) / 9;
    const radius = Math.sqrt(1 - y * y);
    const angle = golden * i + random01(seed, i, salt) * 1.4;
    return [Math.cos(angle) * radius, y, Math.sin(angle) * radius] as Direction;
  });
}

/** Reduces tall-canopy density on exposed slopes and high ridgelines. */
export function mountainCanopyFactor(elevation: number, slope: number): number {
  const highlandExposure = smoothstep(0.48, 0.72, elevation);
  const ridgeExposure = smoothstep(0.2, 0.46, slope);
  return clamp(1 - highlandExposure * 0.55 - ridgeExposure * 0.35, 0.1, 1);
}

function nearestCluster(dir: Direction, centers: Direction[]): number {
  let nearest = -1;
  for (const center of centers) {
    const dot = clamp(dir[0] * center[0] + dir[1] * center[1] + dir[2] * center[2], -1, 1);
    nearest = Math.max(nearest, dot);
  }
  return nearest;
}

/**
 * Creates render-only vegetation. It deliberately does not mutate PlanetState,
 * so decorative flora never affects saves, DNA, missions, or simulation counts.
 * Candidate sampling and clustering are deterministic for a seed/planet pair.
 */
export function generateProceduralVegetation(
  seed: number,
  planetId: string,
  env: Environment,
  terrain: TerrainConfig,
  densityScale = 1,
): PlacedObject[] {
  const scaleD = clamp(densityScale, 0.25, 1);
  const worldSeed = seed ^ hashText(planetId);
  const centers = clusterCenters(worldSeed);
  // Sparse deterministic openings keep forest patches from reading as a solid carpet.
  const clearings = clusterCenters(worldSeed ^ 0x5f356495, 4, 47);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const result: PlacedObject[] = [];
  const counts = { tree: 0, bush: 0, grass: 0, flower: 0 };
  const baseLimits = planetId === 'dune' || planetId === 'inferna'
    ? { tree: 4, bush: 16, grass: 12, flower: 3 }
    : planetId === 'glaciere'
      ? { tree: 12, bush: 8, grass: 16, flower: 4 }
      : planetId === 'aquaria' || planetId === 'mycelia'
        ? { tree: 16, bush: 18, grass: 22, flower: 10 }
        : { tree: 18, bush: 14, grass: 20, flower: 8 };
  const limits = {
    tree: Math.max(1, Math.round(baseLimits.tree * scaleD)),
    bush: Math.max(1, Math.round(baseLimits.bush * scaleD)),
    grass: Math.max(1, Math.round(baseLimits.grass * scaleD)),
    flower: Math.max(0, Math.round(baseLimits.flower * scaleD)),
  };

  const humidity = clamp(env.humidity / 100, 0, 1);
  const fertility = clamp(env.fertility / 100, 0, 1);
  const temperature = env.temperature;
  const climateWetness = clamp(humidity * 0.65 + env.water / 100 * 0.35, 0, 1);
  const candidateCount = Math.round(360 * Math.max(0.45, scaleD));

  for (let i = 0; i < candidateCount; i++) {
    const y = 1 - 2 * (i + 0.5) / candidateCount;
    const radial = Math.sqrt(Math.max(0, 1 - y * y));
    const angle = golden * i + (seed % 997) * 0.001 + (hashText(planetId) % 997) * 0.0007;
    const dir = [Math.cos(angle) * radial, y, Math.sin(angle) * radial] as Direction;
    const cluster = nearestCluster(dir, centers);
    if (cluster < 0.72) continue;
    const clearing = nearestCluster(dir, clearings);
    if (clearing > 0.965) continue;

    const radius = terrainRadius(dir[0], dir[1], dir[2], seed, terrain);
    const elevation = clamp((radius - (terrain.seaLevel - terrain.amplitude * 0.25)) / Math.max(0.001, terrain.amplitude * 1.5), 0, 1);
    const slope = sampleSlope(dir, seed, terrain);
    const latitudeCold = Math.abs(y) * 11;
    const localTemperature = temperature - latitudeCold - Math.max(0, elevation - 0.55) * 12;
    // Low terrain is more likely to retain water; exposed highlands dry out faster.
    // This is a render-time proxy until explicit rivers/coastline masks exist.
    const lowlandWetness = 1 - clamp(elevation / 0.42, 0, 1);
    const moisture = clamp(climateWetness * 0.72 + lowlandWetness * 0.28 + (0.48 - elevation) * 0.12, 0, 1);
    const roll = random01(worldSeed, i, 7);
    const density = clamp((cluster - 0.72) / 0.28, 0, 1);
    // A steeper density curve creates readable groves with softer outer edges.
    const patchDensity = density * density * (3 - 2 * density);
    if (roll > 0.12 + patchDensity * 0.82) continue;

    let type: keyof typeof counts | null = null;
    // Trees prefer sheltered foothills and moist low/mid elevations; exposed ridges
    // transition toward grasses and low shrubs instead of carrying a uniform canopy.
    // Gradually thin the canopy before the hard upper-elevation limit so the
    // treeline reads as a transition rather than a sudden vegetation cutoff.
    const alpineExposure = smoothstep(0.62, 0.86, elevation);
    const treeLineDensity = (1 - smoothstep(0.62, 0.72, elevation)) * mountainCanopyFactor(elevation, slope);
    const treeSuitable = slope < 0.46 && elevation > 0.12 && elevation < 0.72
      && localTemperature > -8 && localTemperature < 34 && moisture > 0.32;
    const dryBiome = planetId === 'dune' || planetId === 'inferna' || moisture < 0.24;
    if (!dryBiome && treeSuitable && counts.tree < limits.tree && roll < 0.43 * treeLineDensity) {
      type = 'tree';
    } else if (slope < 0.72 && elevation < 0.78 && counts.bush < limits.bush
      && (dryBiome || moisture > 0.18)
      && roll < (0.68 - alpineExposure * 0.18) * (0.72 + mountainCanopyFactor(elevation, slope) * 0.28)) {
      type = 'bush';
    } else if (slope < (elevation > 0.62 ? 0.58 : 0.48) && counts.grass < limits.grass
      && (moisture > 0.12 || dryBiome) && roll < 0.91 + alpineExposure * 0.06) {
      type = 'grass';
    } else if (slope < 0.35 && counts.flower < limits.flower && fertility > 0.25
      && moisture > 0.3 && localTemperature > 2 && roll > 0.72) {
      type = 'flower';
    }
    if (!type) continue;

    const index = counts[type]++;
    const scaleJitter = random01(worldSeed, i, 13);
    const treeLineFactor = type === 'tree' ? 1 - Math.max(0, elevation - 0.48) * 0.55 : 1;
    const scale = (type === 'tree' ? 0.78 + scaleJitter * 0.46 : 0.82 + scaleJitter * 0.34) * treeLineFactor;
    result.push({
      id: `flora-${seed >>> 0}-${planetId}-${type}-${index}`,
      type,
      dir,
      scale,
      rotation: random01(worldSeed, i, 19) * Math.PI * 2,
    });
  }

  return result;
}

import { hashString, mulberry32 } from '../rng';
import type { BuildingType } from './types';

export type CellBiome = 'OCEAN' | 'PLAINS' | 'FOREST' | 'DESERT' | 'ICE' | 'VOLCANIC';

export interface CellNode {
  id: number;
  position: [number, number, number];
  normal: [number, number, number];
  neighbors: number[];
  biome: CellBiome;
  elevation: number; // -1.0 (laut dalam) .. +1.0 (puncak gunung)
  moisture: number; // 0.0 .. 1.0
  temperature: number; // °C (-50 .. +100)
  buildingId: string | null;
  buildingType: BuildingType | null;
  pollutionLocal: number;
  hasCrater: boolean;
  prosperity: number; // 0.0 .. 100.0
}

export interface BuildingSynergyRule {
  type: BuildingType;
  baseOutput: number;
  biomeBonus: Partial<Record<CellBiome, number>>;
  synergyMap: Partial<Record<CellBiome | BuildingType, number>>;
  label: string;
}

export interface SubAssetCandidate {
  type: 'TREE' | 'ROCK' | 'BUSH' | 'HOUSE';
  radius: number;
  baseScale: number;
}

export interface SubAssetPlaced {
  type: SubAssetCandidate['type'];
  localOffset: [number, number];
  footprintRadius: number;
  scale: number;
}

/**
 * Rasio skala diorama artistik (anchor = radius planet R = 1.0 pada ruang render).
 * Mematuhi hukum rasio emas manusia : pintu/rumah : pohon ≈ 1 : 2.2 : 3.2
 * serta ketinggian gunung < 0.85 × lapisan awan.
 */
export const ASSET_SCALE_RATIO = {
  cloudLayerOffset: 0.08,
  atmosphereGlowOffset: 0.14,
  mountain: 0.07,
  hill: 0.038,
  boulder: 0.018,
  monument: 0.065,
  factory: 0.05,
  house: 0.028,
  ancientTree: 0.052,
  standardTree: 0.038,
  bush: 0.013,
  largeFauna: 0.016,
  citizen: 0.012,
  smallFauna: 0.007,
} as const;

export const TILE_OCCUPANCY_BUDGET = 0.75;

/**
 * Dynamic Semantic Zoom Scaling: memperbesar agen mikro secara halus saat kamera menjauh
 * (1.0x dekat .. 1.85x jauh) agar warga & satwa selalu terbaca dari orbit penuh.
 */
export function getAdaptiveMicroScale(cameraDistance: number, planetRadius = 1): number {
  const minZoom = planetRadius * 1.4;
  const maxZoom = planetRadius * 3.8;
  const t = Math.max(0, Math.min(1, (cameraDistance - minZoom) / Math.max(0.001, maxZoom - minZoom)));
  return 1.0 + (1.85 - 1.0) * t;
}

export const BUILDING_SYNERGY_RULES: Record<BuildingType, BuildingSynergyRule> = {
  town_hall: {
    type: 'town_hall',
    baseOutput: 1,
    biomeBonus: { PLAINS: 0.15, FOREST: 0.1 },
    synergyMap: { FOREST: 0.08, well: 0.12, temple: 0.1 },
    label: 'Dataran +15% · Dekat Hutan/Sumur',
  },
  hut: {
    type: 'hut',
    baseOutput: 1,
    biomeBonus: { PLAINS: 0.12, FOREST: 0.1 },
    synergyMap: { FOREST: 0.16, well: 0.12, sawmill: -0.22, brickworks: -0.28 },
    label: 'Hutan +16% · Jauhkan dari Pabrik',
  },
  house: {
    type: 'house',
    baseOutput: 1,
    biomeBonus: { PLAINS: 0.15 },
    synergyMap: { FOREST: 0.2, temple: 0.12, sawmill: -0.28, brickworks: -0.32 },
    label: 'Hutan +20% · Kuil +12% · Polusi −32%',
  },
  well: {
    type: 'well',
    baseOutput: 1,
    biomeBonus: { PLAINS: 0.1, FOREST: 0.1, DESERT: -0.2 },
    synergyMap: { OCEAN: 0.15, FOREST: 0.08, brickworks: -0.15 },
    label: 'Pesisir +15% · Hutan +8%',
  },
  pump: {
    type: 'pump',
    baseOutput: 1,
    biomeBonus: { OCEAN: 0.35, PLAINS: 0.1, DESERT: -0.35, ICE: -0.3 },
    synergyMap: { OCEAN: 0.2, reservoir: 0.15 },
    label: 'Laut +35% · Dekat Waduk +15%',
  },
  reservoir: {
    type: 'reservoir',
    baseOutput: 1,
    biomeBonus: { PLAINS: 0.1, OCEAN: 0.15 },
    synergyMap: { pump: 0.18, well: 0.12 },
    label: 'Dekat Pompa +18% · Sumur +12%',
  },
  fishing_hut: {
    type: 'fishing_hut',
    baseOutput: 1,
    biomeBonus: { OCEAN: 0.4, DESERT: -0.4 },
    synergyMap: { OCEAN: 0.18, brickworks: -0.15 },
    label: 'Laut +40% · Pesisir +18%',
  },
  hunting_lodge: {
    type: 'hunting_lodge',
    baseOutput: 1,
    biomeBonus: { FOREST: 0.3, PLAINS: 0.12 },
    synergyMap: { FOREST: 0.16, sawmill: -0.18 },
    label: 'Hutan +30% · Jauhkan dari Gergaji',
  },
  forester: {
    type: 'forester',
    baseOutput: 1,
    biomeBonus: { FOREST: 0.3, PLAINS: 0.15, DESERT: -0.3 },
    synergyMap: { FOREST: 0.12, well: 0.08, brickworks: -0.2 },
    label: 'Hutan +30% · Penyerap CO₂ utama',
  },
  herb_hut: {
    type: 'herb_hut',
    baseOutput: 1,
    biomeBonus: { FOREST: 0.25, PLAINS: 0.1 },
    synergyMap: { FOREST: 0.15, cemetery: -0.12, brickworks: -0.22 },
    label: 'Hutan +25% · Jauhkan dari Asap',
  },
  cemetery: {
    type: 'cemetery',
    baseOutput: 1,
    biomeBonus: { PLAINS: 0.1 },
    synergyMap: { herb_hut: -0.1, temple: 0.12, hut: -0.08 },
    label: 'Dekat Kuil +12% · Jauhkan dari Gubuk',
  },
  temple: {
    type: 'temple',
    baseOutput: 1,
    biomeBonus: { PLAINS: 0.12, FOREST: 0.1 },
    synergyMap: { FOREST: 0.1, town_hall: 0.15, brickworks: -0.2 },
    label: 'Dekat Balai Awal +15% · Hutan +10%',
  },
  warehouse: {
    type: 'warehouse',
    baseOutput: 1,
    biomeBonus: { PLAINS: 0.15 },
    synergyMap: { courier_post: 0.2, sawmill: 0.1, brickworks: 0.1 },
    label: 'Dekat Pos Kurir +20% · Industri +10%',
  },
  courier_post: {
    type: 'courier_post',
    baseOutput: 1,
    biomeBonus: { PLAINS: 0.2 },
    synergyMap: { warehouse: 0.22, sawmill: 0.12, brickworks: 0.12 },
    label: 'Dataran +20% · Gudang +22%',
  },
  sawmill: {
    type: 'sawmill',
    baseOutput: 1,
    biomeBonus: { FOREST: 0.25, DESERT: -0.2 },
    synergyMap: { FOREST: 0.18, warehouse: 0.12, courier_post: 0.12 },
    label: 'Hutan +25% · Kurir +12% · Emisi sedang',
  },
  brickworks: {
    type: 'brickworks',
    baseOutput: 1,
    biomeBonus: { DESERT: 0.25, VOLCANIC: 0.35, PLAINS: 0.1 },
    synergyMap: { warehouse: 0.15, courier_post: 0.15 },
    label: 'Vulkanik/Gurun +35% · Tepi Kawah +15%',
  },
  guard_tower: {
    type: 'guard_tower',
    baseOutput: 1,
    biomeBonus: { PLAINS: 0.1, DESERT: 0.1 },
    synergyMap: { town_hall: 0.12, warehouse: 0.1 },
    label: 'Bonus elevasi tinggi · Tepi Kawah +15%',
  },
};

function normVec(v: [number, number, number]): [number, number, number] {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function hashVec(nx: number, ny: number, nz: number, seed: number): number {
  const s = seed * 0.13;
  return (
    (Math.sin(nx * 2.9 + s) * Math.cos(ny * 2.4 - s * 0.7) +
      Math.sin(ny * 4.7 + nz * 2.1 + s * 0.5) +
      Math.cos(nz * 5.3 - nx * 1.9 - s * 0.4)) /
    3
  );
}

function biomeFor(planetId: string, elevation: number, moisture: number, absLat: number): CellBiome {
  if (planetId === 'inferna' && elevation > 0.25) return 'VOLCANIC';
  if (planetId === 'glaciere' && (absLat > 0.25 || elevation > 0.35)) return 'ICE';
  if (planetId === 'dune' && elevation > -0.15) return moisture > 0.58 ? 'PLAINS' : 'DESERT';
  if (planetId === 'aquaria' && elevation < 0.25) return 'OCEAN';
  if (elevation < -0.05) return 'OCEAN';
  if (absLat > 0.78 || elevation > 0.72) return 'ICE';
  if (moisture < 0.3) return 'DESERT';
  if (moisture > 0.56) return 'FOREST';
  return 'PLAINS';
}

/**
 * Membangun Dual-Mesh Icosphere deterministik.
 * Subdivisi S = 2 menghasilkan tepat 162 sel (12 Pentagon + 150 Hexagon).
 */
export function buildIcosphereGrid(seed: number, planetId = 'terra', subdivisions = 2): CellNode[] {
  const phi = (1 + Math.sqrt(5)) / 2;
  const vertices: [number, number, number][] = [
    [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
    [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
    [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
  ].map((v) => normVec(v as [number, number, number]));

  let faces: Array<[number, number, number]> = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];

  const midpointCache = new Map<string, number>();
  const getMid = (a: number, b: number): number => {
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    const cached = midpointCache.get(key);
    if (cached !== undefined) return cached;
    const va = vertices[a];
    const vb = vertices[b];
    const mid = normVec([(va[0] + vb[0]) * 0.5, (va[1] + vb[1]) * 0.5, (va[2] + vb[2]) * 0.5]);
    const idx = vertices.length;
    vertices.push(mid);
    midpointCache.set(key, idx);
    return idx;
  };

  for (let s = 0; s < subdivisions; s++) {
    midpointCache.clear();
    const nextFaces: Array<[number, number, number]> = [];
    for (const [a, b, c] of faces) {
      const ab = getMid(a, b);
      const bc = getMid(b, c);
      const ca = getMid(c, a);
      nextFaces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = nextFaces;
  }

  // Bangun graf ketetanggaan (5 untuk pentagon, 6 untuk hexagon).
  const neighborSets: Set<number>[] = vertices.map(() => new Set<number>());
  for (const [a, b, c] of faces) {
    neighborSets[a].add(b); neighborSets[a].add(c);
    neighborSets[b].add(a); neighborSets[b].add(c);
    neighborSets[c].add(a); neighborSets[c].add(b);
  }

  const worldSeed = (seed ^ hashString(`${planetId}:hex-grid`)) >>> 0;
  const baseTemp = planetId === 'inferna' ? 42 : planetId === 'glaciere' ? -12 : planetId === 'dune' ? 29 : 17;

  return vertices.map((pos, id) => {
    const absLat = Math.abs(pos[1]);
    const elevation = Math.max(-1, Math.min(1, hashVec(pos[0], pos[1], pos[2], worldSeed) * 0.92));
    const moisture = Math.max(0, Math.min(1, 0.52 + hashVec(pos[2], pos[0], pos[1], worldSeed + 91) * 0.45));
    const temperature = Math.round((baseTemp - absLat * 24 - Math.max(0, elevation) * 10) * 10) / 10;
    const biome = biomeFor(planetId, elevation, moisture, absLat);
    return {
      id,
      position: pos,
      normal: pos,
      neighbors: Array.from(neighborSets[id]).sort((a, b) => a - b),
      biome,
      elevation,
      moisture,
      temperature,
      buildingId: null,
      buildingType: null,
      pollutionLocal: 0,
      hasCrater: false,
      prosperity: biome === 'OCEAN' ? 0 : 40,
    };
  });
}

export function buildCellMap(grid: CellNode[]): Map<number, CellNode> {
  const map = new Map<number, CellNode>();
  for (const cell of grid) map.set(cell.id, cell);
  return map;
}

export function nearestCellId(grid: CellNode[], dir: [number, number, number]): number {
  const target = normVec(dir);
  let bestId = 0;
  let bestDot = -Infinity;
  for (const cell of grid) {
    const dot = cell.normal[0] * target[0] + cell.normal[1] * target[1] + cell.normal[2] * target[2];
    if (dot > bestDot) {
      bestDot = dot;
      bestId = cell.id;
    }
  }
  return bestId;
}

/**
 * Evaluasi efisiensi bangunan berbasis bioma sel, tetangga (adjacency synergy),
 * elevasi tinggi (menara/observatorium), dan bonus "Tepi Kawah" (+15%).
 */
export function calculateCellEfficiency(
  cell: CellNode,
  rule: BuildingSynergyRule,
  allCells: Map<number, CellNode>,
): number {
  let multiplier = 1.0;

  const biomeMod = rule.biomeBonus[cell.biome];
  if (biomeMod) multiplier += biomeMod;

  if (cell.hasCrater && (rule.type === 'brickworks' || rule.type === 'sawmill' || rule.type === 'guard_tower')) {
    multiplier += 0.15;
  }

  if (rule.type === 'guard_tower' && cell.elevation > 0.25) {
    multiplier += cell.elevation * 0.2;
  }

  for (const neighborId of cell.neighbors) {
    const neighbor = allCells.get(neighborId);
    if (!neighbor) continue;
    const neighborBiomeMod = rule.synergyMap[neighbor.biome];
    if (neighborBiomeMod) multiplier += neighborBiomeMod * 0.5;
    if (neighbor.buildingType) {
      const neighborBldMod = rule.synergyMap[neighbor.buildingType];
      if (neighborBldMod) multiplier += neighborBldMod;
    }
    if (neighbor.hasCrater && (rule.type === 'brickworks' || rule.type === 'sawmill')) {
      multiplier += 0.05;
    }
  }

  return Math.max(0.1, Math.min(3.0, Number(multiplier.toFixed(3))));
}

/**
 * Poisson-Disc Sub-Cell Placement anti-tabrakan dalam satu sel (maks 75% luas tapak).
 */
export function populateCellAssets(
  cellRadius: number,
  candidates: SubAssetCandidate[],
  seed = 1,
): SubAssetPlaced[] {
  const rand = mulberry32(seed >>> 0);
  const placed: SubAssetPlaced[] = [];
  const maxAttempts = 25;
  const maxArea = Math.PI * cellRadius * cellRadius * TILE_OCCUPANCY_BUDGET;
  let usedArea = 0;

  for (const item of candidates) {
    const variance = 0.85 + rand() * 0.3;
    const finalRadius = item.radius * variance;
    const itemArea = Math.PI * finalRadius * finalRadius;
    if (usedArea + itemArea > maxArea) continue;

    const maxDist = Math.max(0.01, cellRadius * TILE_OCCUPANCY_BUDGET - finalRadius);
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const angle = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * maxDist;
      const cx = Math.cos(angle) * dist;
      const cy = Math.sin(angle) * dist;

      let overlapping = false;
      for (const existing of placed) {
        const minDist = existing.footprintRadius + finalRadius + cellRadius * 0.04;
        if (Math.hypot(cx - existing.localOffset[0], cy - existing.localOffset[1]) < minDist) {
          overlapping = true;
          break;
        }
      }

      if (!overlapping) {
        placed.push({
          type: item.type,
          localOffset: [cx, cy],
          footprintRadius: finalRadius,
          scale: item.baseScale * variance,
        });
        usedArea += itemArea;
        break;
      }
    }
  }

  return placed;
}

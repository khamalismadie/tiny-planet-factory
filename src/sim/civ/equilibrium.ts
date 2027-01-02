import type { PlanetState } from '../types';
import { nearestCellId, type CellNode } from './grid';

export interface EquilibriumState {
  co2Ppm: number; // 0..150 ppm (ideal 0..30)
  globalTempC: number; // °C (ideal 12..22)
  seaLevel: number; // elevasi batas laut (-0.35 .. +0.35)
  baseSeaLevel: number;
  albedoIce: number; // 0..1
  ecosystemStability: number; // 0..1
  floodedCells: number;
  craterCells: number;
  lastEmissionDelta: number;
}

const CO2_REF = 28;
const GREENHOUSE_ALPHA = 11.5;
const ALBEDO_BETA = 9.0;
const TEMP_INERTIA = 0.02;
const SEA_LEVEL_GAMMA = 0.018;

const BUILDING_EMISSIONS: Record<string, number> = {
  brickworks: 1.9,
  sawmill: 0.9,
  warehouse: 0.15,
  courier_post: 0.1,
  town_hall: 0.15,
  hut: 0.05,
  house: 0.08,
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function createEquilibriumState(planetId = 'terra'): EquilibriumState {
  const baseTemp =
    planetId === 'inferna' ? 30 :
    planetId === 'glaciere' ? -4 :
    planetId === 'dune' ? 24 : 16.5;
  const baseSeaLevel = planetId === 'aquaria' ? 0.12 : -0.05;
  const albedoIce = planetId === 'glaciere' ? 0.72 : planetId === 'inferna' ? 0.08 : 0.24;
  return {
    co2Ppm: planetId === 'inferna' ? 34 : 14,
    globalTempC: baseTemp,
    seaLevel: baseSeaLevel,
    baseSeaLevel,
    albedoIce,
    ecosystemStability: 0.78,
    floodedCells: 0,
    craterCells: 0,
    lastEmissionDelta: 0,
  };
}

export function normalizeEquilibriumState(raw: unknown, planetId = 'terra'): EquilibriumState {
  const base = createEquilibriumState(planetId);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const r = raw as Partial<EquilibriumState>;
  const num = (v: unknown, f: number) => (typeof v === 'number' && Number.isFinite(v) ? v : f);
  return {
    co2Ppm: clamp(num(r.co2Ppm, base.co2Ppm), 0, 150),
    globalTempC: clamp(num(r.globalTempC, base.globalTempC), -25, 55),
    seaLevel: clamp(num(r.seaLevel, base.seaLevel), -0.45, 0.5),
    baseSeaLevel: clamp(num(r.baseSeaLevel, base.baseSeaLevel), -0.45, 0.25),
    albedoIce: clamp(num(r.albedoIce, base.albedoIce), 0, 1),
    ecosystemStability: clamp(num(r.ecosystemStability, base.ecosystemStability), 0, 1),
    floodedCells: Math.max(0, Math.floor(num(r.floodedCells, 0))),
    craterCells: Math.max(0, Math.floor(num(r.craterCells, 0))),
    lastEmissionDelta: num(r.lastEmissionDelta, 0),
  };
}

export function recordCraterOnGrid(planet: PlanetState, grid: CellNode[], cellId: number): CellNode | null {
  const cell = grid[cellId];
  if (!cell) return null;
  cell.hasCrater = true;
  cell.elevation = clamp(cell.elevation - 0.15, -1, 1);
  if (!planet.civ.craterCellIds) planet.civ.craterCellIds = [];
  if (!planet.civ.craterCellIds.includes(cellId)) {
    planet.civ.craterCellIds.push(cellId);
  }
  if (planet.civ.equilibrium) {
    planet.civ.equilibrium.craterCells = planet.civ.craterCellIds.length;
  }
  return cell;
}

/**
 * Mengembalikan sel yang ditempati bangunan aktif & menandai kawah tersimpan.
 */
export function syncBuildingsToGrid(planet: PlanetState, grid: CellNode[]): void {
  const craterSet = new Set(planet.civ.craterCellIds ?? []);
  const floodSet = new Set(planet.civ.floodedCellIds ?? []);
  for (const cell of grid) {
    cell.buildingId = null;
    cell.buildingType = null;
    if (craterSet.has(cell.id) && !cell.hasCrater) {
      cell.hasCrater = true;
      cell.elevation = clamp(cell.elevation - 0.15, -1, 1);
    }
    if (floodSet.has(cell.id)) {
      cell.biome = 'OCEAN';
    }
  }
  for (const b of planet.civ.buildings) {
    const cid = nearestCellId(grid, b.dir);
    const cell = grid[cid];
    if (cell) {
      cell.buildingId = b.id;
      cell.buildingType = b.type;
    }
  }
}

/**
 * Dynamic Equilibrium Engine (1 tick simulasi):
 * 1) ΔCO₂ = emisi bangunan - serapan hutan*kesehatan - ocean sink
 * 2) T_target = T_base + α·ln(1 + CO₂/CO₂_ref) - β·Albedo_ice; inersia k = 0.02
 * 3) SeaLevel = base + γ·max(0, T_global - 22)
 */
export function stepEquilibrium(planet: PlanetState, grid: CellNode[]): string[] {
  const civ = planet.civ;
  const eq = civ.equilibrium ?? createEquilibriumState(planet.planetId);
  const messages: string[] = [];

  const artifacts = new Set(civ.meta?.selectedArtifacts ?? []);
  const photoBoost = artifacts.has('photosynthesis_overdrive') ? 1.35 : 1.0;
  const geoStabilizer = artifacts.has('geothermal_core');

  let emissions = 0;
  for (const b of civ.buildings) {
    if (b.progress < 1 || b.paused) continue;
    emissions += BUILDING_EMISSIONS[b.type] ?? 0;
  }

  const foresterCount = civ.buildings.filter((b) => b.type === 'forester' && b.progress >= 1 && !b.paused).length;
  const treeObjects = planet.objects.filter((o) => o.type === 'tree').length;
  const forestHealth = clamp(civ.forestStock / 100, 0.2, 1);
  const forestAbsorb = (foresterCount * 0.85 + Math.min(20, treeObjects) * 0.12 + 0.55) * forestHealth * photoBoost;
  const oceanSink = 0.35 + (planet.environment.water / 100) * 0.45;
  const naturalOutgas = planet.planetId === 'inferna' ? 1.35 : 0.72;

  const deltaCo2 = emissions + naturalOutgas - forestAbsorb - oceanSink;
  eq.lastEmissionDelta = Number(deltaCo2.toFixed(2));
  eq.co2Ppm = clamp(eq.co2Ppm + deltaCo2, 0, 150);

  // Albedo es menyesuaikan secara bertahap terhadap suhu global.
  const targetAlbedo = eq.globalTempC < 4 ? 0.72 : eq.globalTempC > 26 ? 0.08 : clamp(0.28 - (eq.globalTempC - 14) * 0.014, 0.08, 0.72);
  eq.albedoIce = clamp(eq.albedoIce + (targetAlbedo - eq.albedoIce) * 0.03, 0, 1);

  const baseTemp =
    planet.planetId === 'inferna' ? 24 :
    planet.planetId === 'glaciere' ? 2 :
    planet.planetId === 'dune' ? 20 : 14.5;
  const targetTemp = baseTemp + GREENHOUSE_ALPHA * Math.log(1 + Math.max(0, eq.co2Ppm) / CO2_REF) - ALBEDO_BETA * eq.albedoIce;
  const inertia = geoStabilizer ? TEMP_INERTIA * 0.45 : TEMP_INERTIA;
  eq.globalTempC = Number(clamp(eq.globalTempC + (targetTemp - eq.globalTempC) * inertia, -25, 55).toFixed(2));

  // Kenaikan permukaan air laut dinamis.
  eq.seaLevel = Number((eq.baseSeaLevel + SEA_LEVEL_GAMMA * Math.max(0, eq.globalTempC - 22)).toFixed(3));
  if (!civ.floodedCellIds) civ.floodedCellIds = [];
  const floodedSet = new Set(civ.floodedCellIds);
  let newlyFlooded = 0;

  for (const cell of grid) {
    if (cell.elevation < eq.seaLevel && cell.biome !== 'OCEAN') {
      cell.biome = 'OCEAN';
      if (!floodedSet.has(cell.id)) {
        floodedSet.add(cell.id);
        civ.floodedCellIds.push(cell.id);
        newlyFlooded++;
        if (cell.buildingId) {
          const b = civ.buildings.find((entry) => entry.id === cell.buildingId);
          if (b && b.type !== 'fishing_hut' && b.type !== 'pump') {
            b.hp = Math.max(15, b.hp - 12);
          }
        }
      }
    }
    cell.pollutionLocal = clamp(eq.co2Ppm / 100 + (cell.buildingType === 'brickworks' ? 0.3 : 0), 0, 1);
  }
  eq.floodedCells = civ.floodedCellIds.length;
  eq.craterCells = (civ.craterCellIds ?? []).length;

  if (newlyFlooded > 0) {
    messages.push(`Permukaan laut naik! ${newlyFlooded} sel pesisir terendam akibat suhu ${eq.globalTempC.toFixed(1)}°C.`);
  }

  // Stabilitas ekosistem terpadu (0..1)
  const tempPenalty = eq.globalTempC < 12 ? (12 - eq.globalTempC) * 0.02 : eq.globalTempC > 22 ? (eq.globalTempC - 22) * 0.025 : 0;
  const co2Penalty = eq.co2Ppm > 30 ? (eq.co2Ppm - 30) * 0.008 : 0;
  const o2Penalty = planet.environment.oxygen < 18 ? (18 - planet.environment.oxygen) * 0.018 : planet.environment.oxygen > 35 ? (planet.environment.oxygen - 35) * 0.01 : 0;
  const envBase = (planet.environment.stability ?? 65) / 100;
  eq.ecosystemStability = Number(clamp(envBase * 0.55 + (1 - tempPenalty - co2Penalty - o2Penalty) * 0.45, 0, 1).toFixed(3));

  civ.equilibrium = eq;
  return messages;
}

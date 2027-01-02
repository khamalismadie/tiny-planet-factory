import {
  BUILDING_DEFS,
  POWER_DEFS,
  SEASON_DURATION_TICKS,
  SEASON_LABELS,
  TECH_DEFS,
  ZONE_DEFS,
} from '../../content/civilization';
import { hashString, mulberry32 } from '../rng';
import type { PlanetState } from '../types';
import { stepDirector, createDirectorState, normalizeDirectorState } from './director';
import { createDisasterState, normalizeDisasterState, spawnStorm, stepDisasterTick } from './disasters';
import { createEquilibriumState, normalizeEquilibriumState, stepEquilibrium, syncBuildingsToGrid } from './equilibrium';
import { buildCellMap, buildIcosphereGrid, BUILDING_SYNERGY_RULES, calculateCellEfficiency, nearestCellId, type CellNode } from './grid';
import { createMetaState, normalizeMetaState, stepMetaProgression } from './meta';
import type {
  Building,
  BuildingType,
  Citizen,
  CivState,
  HolyZone,
  PowerId,
  SeasonId,
  TechId,
  ZoneKind,
} from './types';

const GRID_TEMPLATE_CACHE = new Map<string, CellNode[]>();
const PLANET_GRIDS = new WeakMap<PlanetState, CellNode[]>();

function cloneGrid(src: CellNode[]): CellNode[] {
  return src.map((c) => ({
    ...c,
    position: [c.position[0], c.position[1], c.position[2]],
    normal: [c.normal[0], c.normal[1], c.normal[2]],
    neighbors: [...c.neighbors],
  }));
}

function getTemplateGrid(seed: number, planetId: string): CellNode[] {
  const key = `${seed >>> 0}:${planetId}`;
  let grid = GRID_TEMPLATE_CACHE.get(key);
  if (!grid) {
    if (GRID_TEMPLATE_CACHE.size > 12) GRID_TEMPLATE_CACHE.clear();
    grid = buildIcosphereGrid(seed, planetId, 2);
    GRID_TEMPLATE_CACHE.set(key, grid);
  }
  return grid;
}

export function getPlanetGrid(seed: number, planetId: string, planet?: PlanetState): CellNode[] {
  if (planet) {
    let owned = PLANET_GRIDS.get(planet);
    if (!owned) {
      owned = cloneGrid(getTemplateGrid(seed, planetId));
      PLANET_GRIDS.set(planet, owned);
    }
    return owned;
  }
  return cloneGrid(getTemplateGrid(seed, planetId));
}

/** Memajukan agen di permukaan bola dengan spherical tangent-plane steering agar tidak terjadi drift. */
function stepSphericalSteering(
  pos: [number, number, number],
  vel: [number, number, number] | undefined,
  theta: number,
): { dir: [number, number, number]; vel: [number, number, number] } {
  const p = normDir(pos);
  let v = vel ? [vel[0], vel[1], vel[2]] as [number, number, number] : null;
  if (!v || Math.hypot(v[0], v[1], v[2]) < 1e-4) {
    const helper: [number, number, number] = Math.abs(p[1]) < 0.85 ? [0, 1, 0] : [1, 0, 0];
    v = normDir([
      helper[1] * p[2] - helper[2] * p[1],
      helper[2] * p[0] - helper[0] * p[2],
      helper[0] * p[1] - helper[1] * p[0],
    ]);
  } else {
    // Proyeksikan ke bidang tangen tegak lurus terhadap p
    const dot = p[0] * v[0] + p[1] * v[1] + p[2] * v[2];
    v = normDir([v[0] - p[0] * dot, v[1] - p[1] * dot, v[2] - p[2] * dot]);
  }
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const pNew = normDir([
    p[0] * c + v[0] * s,
    p[1] * c + v[1] * s,
    p[2] * c + v[2] * s,
  ]);
  const vNew = normDir([
    -p[0] * s + v[0] * c,
    -p[1] * s + v[1] * c,
    -p[2] * s + v[2] * c,
  ]);
  return { dir: pNew, vel: vNew };
}

const SEASONS: SeasonId[] = ['spring', 'summer', 'autumn', 'winter'];
const MAX_CITIZENS = 80;
const MAX_BUILDINGS = 64;
const MAX_ZONES = 8;

function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, value));
}

function normDir(dir: [number, number, number]): [number, number, number] {
  const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  return [dir[0] / len, dir[1] / len, dir[2] / len];
}

export function angularDistance(a: [number, number, number], b: [number, number, number]): number {
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  return Math.acos(dot);
}

function tangentOffset(base: [number, number, number], angle: number, dist: number): [number, number, number] {
  const helper: [number, number, number] = Math.abs(base[1]) < 0.85 ? [0, 1, 0] : [1, 0, 0];
  const txRaw: [number, number, number] = [
    helper[1] * base[2] - helper[2] * base[1],
    helper[2] * base[0] - helper[0] * base[2],
    helper[0] * base[1] - helper[1] * base[0],
  ];
  const tx = normDir(txRaw);
  const ty: [number, number, number] = [
    base[1] * tx[2] - base[2] * tx[1],
    base[2] * tx[0] - base[0] * tx[2],
    base[0] * tx[1] - base[1] * tx[0],
  ];
  const ca = Math.cos(angle) * dist;
  const sa = Math.sin(angle) * dist;
  return normDir([
    base[0] + tx[0] * ca + ty[0] * sa,
    base[1] + tx[1] * ca + ty[1] * sa,
    base[2] + tx[2] * ca + ty[2] * sa,
  ]);
}

export function createCivState(seed: number, planetId = 'terra'): CivState {
  const rand = mulberry32((seed ^ hashString(`${planetId}:civ-init`)) >>> 0);
  const anchorAngle = rand() * Math.PI * 2;
  const anchor: [number, number, number] = normDir([
    Math.cos(anchorAngle) * 0.65,
    0.58 + (rand() - 0.5) * 0.25,
    Math.sin(anchorAngle) * 0.65,
  ]);
  const wellDir = tangentOffset(anchor, 0.8, 0.19);
  const hall: Building = {
    id: 'bld-1',
    type: 'town_hall',
    dir: anchor,
    progress: 1,
    priority: 1,
    paused: false,
    workers: 1,
    hp: 100,
    outputBuffer: 0,
    level: 1,
    autonomous: false,
  };
  const well: Building = {
    id: 'bld-2',
    type: 'well',
    dir: wellDir,
    progress: 1,
    priority: 2,
    paused: false,
    workers: 1,
    hp: 100,
    outputBuffer: 0,
    level: 1,
    autonomous: false,
  };
  const citizens: Citizen[] = [];
  for (let i = 0; i < 5; i++) {
    citizens.push({
      id: `cit-${i + 1}`,
      dir: tangentOffset(anchor, (i / 5) * Math.PI * 2, 0.1 + rand() * 0.06),
      role: i === 0 ? 'water' : i === 1 ? 'builder' : i === 2 ? 'gatherer' : 'idle',
      homeId: hall.id,
      workId: i === 0 ? well.id : hall.id,
      stamina: 85 + Math.round(rand() * 12),
      hunger: 15,
      thirst: 12,
      health: 92 + Math.round(rand() * 8),
      belief: 62 + Math.round(rand() * 15),
      age: 18 + Math.floor(rand() * 12),
      sick: false,
    });
  }
  const initialSeason: SeasonId = planetId === 'glaciere' ? 'winter' : 'spring';
  return {
    era: 'stone',
    season: initialSeason,
    seasonTick: 0,
    lakeFrozen: initialSeason === 'winter',
    resources: {
      wood: 48,
      stone: 36,
      food: 42,
      waterStored: 46,
      herbs: 10,
      planks: 0,
      bricks: 0,
    },
    waterCapacity: (BUILDING_DEFS.town_hall.waterCapBonus ?? 45) + (BUILDING_DEFS.well.waterCapBonus ?? 20),
    creatorPoints: 40,
    cpRate: 1.4,
    faith: 62,
    fear: 6,
    unrest: 0,
    plagueLevel: 0,
    corpsesPending: 0,
    forestStock: 78,
    wildlifeStock: 74,
    avgCommute: 0.14,
    avgStamina: 88,
    courierRatioOk: true,
    deathsTotal: 0,
    birthsTotal: 0,
    researched: [],
    citizens,
    buildings: [hall, well],
    zones: [],
    threats: [],
    nextCitizenId: 6,
    nextBuildingId: 3,
    nextZoneId: 1,
    nextThreatId: 1,
    lastPowerNote: null,
    lastNotice: null,
    equilibrium: createEquilibriumState(planetId),
    director: createDirectorState(),
    meta: createMetaState(),
    disasters: createDisasterState(),
    craterCellIds: [],
    floodedCellIds: [],
  };
}

export function normalizeCivState(raw: unknown, seed: number, planetId: string): CivState {
  const base = createCivState(seed, planetId);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const r = raw as Partial<CivState>;
  const res = (r.resources && typeof r.resources === 'object' ? r.resources : {}) as Partial<CivState['resources']>;
  const num = (v: unknown, f: number) => (typeof v === 'number' && Number.isFinite(v) ? v : f);
  const season = SEASONS.includes(r.season as SeasonId) ? (r.season as SeasonId) : base.season;
  const buildings = Array.isArray(r.buildings) && r.buildings.length > 0
    ? r.buildings.filter((b): b is Building => !!b && typeof b === 'object' && typeof b.type === 'string' && b.type in BUILDING_DEFS).map((b, i) => ({
        id: typeof b.id === 'string' && b.id ? b.id : `bld-m-${i + 1}`,
        type: b.type,
        dir: normDir(Array.isArray(b.dir) && b.dir.length === 3 ? [num(b.dir[0], 0), num(b.dir[1], 1), num(b.dir[2], 0)] : base.buildings[0].dir),
        progress: clamp(num(b.progress, 1), 0, 1),
        priority: Math.max(1, Math.floor(num(b.priority, i + 1))),
        paused: Boolean(b.paused),
        workers: Math.max(0, Math.floor(num(b.workers, 0))),
        hp: clamp(num(b.hp, 100), 1, 100),
        outputBuffer: Math.max(0, num(b.outputBuffer, 0)),
        level: Math.max(1, Math.floor(num(b.level, 1))),
        autonomous: Boolean(b.autonomous),
      }))
    : base.buildings;
  const citizens = Array.isArray(r.citizens) && r.citizens.length > 0
    ? r.citizens.slice(0, MAX_CITIZENS).filter((c): c is Citizen => !!c && typeof c === 'object').map((c, i) => ({
        id: typeof c.id === 'string' && c.id ? c.id : `cit-m-${i + 1}`,
        dir: normDir(Array.isArray(c.dir) && c.dir.length === 3 ? [num(c.dir[0], 0), num(c.dir[1], 1), num(c.dir[2], 0)] : base.buildings[0].dir),
        role: c.role ?? 'idle',
        homeId: typeof c.homeId === 'string' ? c.homeId : null,
        workId: typeof c.workId === 'string' ? c.workId : null,
        stamina: clamp(num(c.stamina, 80)),
        hunger: clamp(num(c.hunger, 15)),
        thirst: clamp(num(c.thirst, 12)),
        health: clamp(num(c.health, 90)),
        belief: clamp(num(c.belief, 60)),
        age: Math.max(0, num(c.age, 20)),
        sick: Boolean(c.sick),
      }))
    : base.citizens;
  const zones = Array.isArray(r.zones)
    ? r.zones.slice(0, MAX_ZONES).filter((z): z is HolyZone => !!z && typeof z === 'object' && (z.kind === 'holy' || z.kind === 'preserve')).map((z, i) => ({
        id: typeof z.id === 'string' && z.id ? z.id : `zone-m-${i + 1}`,
        kind: z.kind,
        dir: normDir(Array.isArray(z.dir) && z.dir.length === 3 ? [num(z.dir[0], 0), num(z.dir[1], 1), num(z.dir[2], 0)] : base.buildings[0].dir),
        radius: clamp(num(z.radius, ZONE_DEFS[z.kind].radius), 0.14, 0.45),
      }))
    : [];
  const threats = Array.isArray(r.threats)
    ? r.threats.filter((t): t is CivState['threats'][number] => !!t && typeof t === 'object' && (t.kind === 'fire' || t.kind === 'beast' || t.kind === 'rebel'))
    : [];
  const researched = Array.isArray(r.researched)
    ? r.researched.filter((t): t is TechId => typeof t === 'string' && t in TECH_DEFS)
    : [];
  return {
    era: r.era === 'medieval' ? 'medieval' : 'stone',
    season,
    seasonTick: Math.max(0, Math.floor(num(r.seasonTick, 0))),
    lakeFrozen: Boolean(r.lakeFrozen),
    resources: {
      wood: Math.max(0, num(res.wood, base.resources.wood)),
      stone: Math.max(0, num(res.stone, base.resources.stone)),
      food: Math.max(0, num(res.food, base.resources.food)),
      waterStored: Math.max(0, num(res.waterStored, base.resources.waterStored)),
      herbs: Math.max(0, num(res.herbs, base.resources.herbs)),
      planks: Math.max(0, num(res.planks, 0)),
      bricks: Math.max(0, num(res.bricks, 0)),
    },
    waterCapacity: Math.max(40, num(r.waterCapacity, base.waterCapacity)),
    creatorPoints: clamp(num(r.creatorPoints, base.creatorPoints), 0, 200),
    cpRate: Math.max(0, num(r.cpRate, base.cpRate)),
    faith: clamp(num(r.faith, base.faith)),
    fear: clamp(num(r.fear, base.fear)),
    unrest: clamp(num(r.unrest, 0)),
    plagueLevel: clamp(num(r.plagueLevel, 0)),
    corpsesPending: Math.max(0, num(r.corpsesPending, 0)),
    forestStock: clamp(num(r.forestStock, base.forestStock)),
    wildlifeStock: clamp(num(r.wildlifeStock, base.wildlifeStock)),
    avgCommute: clamp(num(r.avgCommute, base.avgCommute), 0, 2),
    avgStamina: clamp(num(r.avgStamina, base.avgStamina)),
    courierRatioOk: typeof r.courierRatioOk === 'boolean' ? r.courierRatioOk : true,
    deathsTotal: Math.max(0, Math.floor(num(r.deathsTotal, 0))),
    birthsTotal: Math.max(0, Math.floor(num(r.birthsTotal, 0))),
    researched,
    citizens,
    buildings,
    zones,
    threats,
    nextCitizenId: Math.max(citizens.length + 1, Math.floor(num(r.nextCitizenId, base.nextCitizenId))),
    nextBuildingId: Math.max(buildings.length + 1, Math.floor(num(r.nextBuildingId, base.nextBuildingId))),
    nextZoneId: Math.max(zones.length + 1, Math.floor(num(r.nextZoneId, base.nextZoneId))),
    nextThreatId: Math.max(threats.length + 1, Math.floor(num(r.nextThreatId, base.nextThreatId))),
    lastPowerNote: typeof r.lastPowerNote === 'string' ? r.lastPowerNote : null,
    lastNotice: typeof r.lastNotice === 'string' ? r.lastNotice : null,
    equilibrium: normalizeEquilibriumState(r.equilibrium, planetId),
    director: normalizeDirectorState(r.director),
    meta: normalizeMetaState(r.meta),
    disasters: normalizeDisasterState(r.disasters),
    craterCellIds: Array.isArray(r.craterCellIds) ? r.craterCellIds.filter((id): id is number => typeof id === 'number' && Number.isInteger(id)) : [],
    floodedCellIds: Array.isArray(r.floodedCellIds) ? r.floodedCellIds.filter((id): id is number => typeof id === 'number' && Number.isInteger(id)) : [],
  };
}

export function canAffordBuilding(civ: CivState, type: BuildingType): { ok: boolean; reason?: string } {
  const def = BUILDING_DEFS[type];
  if (!def.buildableByPlayer) return { ok: false, reason: 'Bangunan ini dibangun otomatis oleh warga.' };
  if (def.techRequired && !civ.researched.includes(def.techRequired)) {
    return { ok: false, reason: `Butuh riset: ${TECH_DEFS[def.techRequired].label}.` };
  }
  const c = def.cost;
  if ((c.wood ?? 0) > civ.resources.wood) return { ok: false, reason: `Kayu kurang (butuh ${c.wood}).` };
  if ((c.stone ?? 0) > civ.resources.stone) return { ok: false, reason: `Batu kurang (butuh ${c.stone}).` };
  if ((c.planks ?? 0) > civ.resources.planks) return { ok: false, reason: `Papan kurang (butuh ${c.planks}).` };
  if ((c.bricks ?? 0) > civ.resources.bricks) return { ok: false, reason: `Bata kurang (butuh ${c.bricks}).` };
  if (civ.buildings.length >= MAX_BUILDINGS) return { ok: false, reason: 'Batas bangunan planet tercapai.' };
  return { ok: true };
}

export function queueBuilding(
  planet: PlanetState,
  type: BuildingType,
  dir: [number, number, number],
): { ok: boolean; message: string; building?: Building } {
  const civ = planet.civ;
  const check = canAffordBuilding(civ, type);
  if (!check.ok) return { ok: false, message: check.reason ?? 'Tidak dapat membangun.' };
  const def = BUILDING_DEFS[type];
  let placed = normDir(dir);
  for (const b of civ.buildings) {
    const minAngle = def.spacingRadius + BUILDING_DEFS[b.type].spacingRadius;
    if (angularDistance(placed, b.dir) < minAngle) {
      placed = tangentOffset(b.dir, (civ.nextBuildingId * 2.39996) % (Math.PI * 2), minAngle * 1.15);
    }
  }
  civ.resources.wood -= def.cost.wood ?? 0;
  civ.resources.stone -= def.cost.stone ?? 0;
  civ.resources.planks -= def.cost.planks ?? 0;
  civ.resources.bricks -= def.cost.bricks ?? 0;
  const maxPriority = civ.buildings.reduce((m, b) => Math.max(m, b.priority), 0);
  const building: Building = {
    id: `bld-${civ.nextBuildingId++}`,
    type,
    dir: placed,
    progress: 0.05,
    priority: maxPriority + 1,
    paused: false,
    workers: 0,
    hp: 100,
    outputBuffer: 0,
    level: 1,
    autonomous: false,
  };
  civ.buildings.push(building);
  planet.updatedAt = Date.now();
  return { ok: true, message: `${def.label} masuk Antrean Prioritas (#${building.priority}).`, building };
}

export function moveBuildingPriority(planet: PlanetState, id: string, delta: -1 | 1): boolean {
  const queue = planet.civ.buildings
    .filter((b) => b.progress < 1)
    .sort((a, b) => a.priority - b.priority);
  const idx = queue.findIndex((b) => b.id === id);
  if (idx < 0) return false;
  const swapIdx = idx + delta;
  if (swapIdx < 0 || swapIdx >= queue.length) return false;
  const tmp = queue[idx].priority;
  queue[idx].priority = queue[swapIdx].priority;
  queue[swapIdx].priority = tmp;
  planet.updatedAt = Date.now();
  return true;
}

export function toggleBuildingPause(planet: PlanetState, id: string): boolean {
  const b = planet.civ.buildings.find((entry) => entry.id === id);
  if (!b) return false;
  b.paused = !b.paused;
  planet.updatedAt = Date.now();
  return true;
}

export function cancelBuilding(planet: PlanetState, id: string): boolean {
  const civ = planet.civ;
  const idx = civ.buildings.findIndex((entry) => entry.id === id && entry.type !== 'town_hall');
  if (idx < 0) return false;
  const [removed] = civ.buildings.splice(idx, 1);
  if (removed.progress < 1) {
    const cost = BUILDING_DEFS[removed.type].cost;
    civ.resources.wood += Math.floor((cost.wood ?? 0) * 0.7);
    civ.resources.stone += Math.floor((cost.stone ?? 0) * 0.7);
    civ.resources.planks += Math.floor((cost.planks ?? 0) * 0.7);
    civ.resources.bricks += Math.floor((cost.bricks ?? 0) * 0.7);
  }
  for (const c of civ.citizens) {
    if (c.homeId === removed.id) c.homeId = civ.buildings.find((b) => b.type === 'town_hall')?.id ?? null;
    if (c.workId === removed.id) c.workId = null;
  }
  planet.updatedAt = Date.now();
  return true;
}

export function placeZone(
  planet: PlanetState,
  kind: ZoneKind,
  dir: [number, number, number],
): { ok: boolean; message: string; zone?: HolyZone } {
  const civ = planet.civ;
  const placed = normDir(dir);
  // Mengetuk dekat zona yang sama menghapusnya agar pemain mudah menata ulang.
  const existingIdx = civ.zones.findIndex((z) => z.kind === kind && angularDistance(z.dir, placed) < z.radius * 0.65);
  if (existingIdx >= 0) {
    civ.zones.splice(existingIdx, 1);
    return { ok: true, message: `${ZONE_DEFS[kind].label} dihapus.` };
  }
  if (civ.zones.length >= MAX_ZONES) {
    civ.zones.shift();
  }
  const zone: HolyZone = {
    id: `zone-${civ.nextZoneId++}`,
    kind,
    dir: placed,
    radius: ZONE_DEFS[kind].radius,
  };
  civ.zones.push(zone);
  planet.updatedAt = Date.now();
  return { ok: true, message: `${ZONE_DEFS[kind].label} ditetapkan. Warga akan menyesuaikan permukiman.`, zone };
}

export function researchTech(planet: PlanetState, techId: TechId): { ok: boolean; message: string } {
  const civ = planet.civ;
  if (civ.researched.includes(techId)) return { ok: false, message: 'Riset ini sudah selesai.' };
  const def = TECH_DEFS[techId];
  if (civ.resources.wood < def.costWood || civ.resources.stone < def.costStone || civ.resources.food < def.costFood) {
    return {
      ok: false,
      message: `Sumber daya kurang (butuh ${def.costWood} kayu, ${def.costStone} batu, ${def.costFood} pangan).`,
    };
  }
  civ.resources.wood -= def.costWood;
  civ.resources.stone -= def.costStone;
  civ.resources.food -= def.costFood;
  civ.researched.push(techId);
  if (def.era === 'medieval' && civ.era === 'stone') {
    civ.era = 'medieval';
    planet.updatedAt = Date.now();
    return { ok: true, message: `Riset ${def.label} selesai! Peradaban memasuki Zaman Pertengahan.` };
  }
  planet.updatedAt = Date.now();
  return { ok: true, message: `Riset ${def.label} selesai!` };
}

export function castPower(
  planet: PlanetState,
  powerId: PowerId,
  dir: [number, number, number],
): { ok: boolean; message: string; kind: 'benevolent' | 'wrath' } {
  const civ = planet.civ;
  const def = POWER_DEFS[powerId];
  if (civ.creatorPoints < def.cost) {
    return { ok: false, message: `Poin Cipta kurang (butuh ${def.cost}).`, kind: def.kind };
  }
  const target = normDir(dir);
  civ.creatorPoints = Math.max(0, civ.creatorPoints - def.cost);

  switch (powerId) {
    case 'rejuvenate': {
      civ.forestStock = clamp(civ.forestStock + 26);
      civ.wildlifeStock = clamp(civ.wildlifeStock + 22);
      civ.resources.herbs = Math.min(200, civ.resources.herbs + 8);
      civ.faith = clamp(civ.faith + 5);
      civ.fear = clamp(civ.fear - 3);
      planet.environment.fertility = clamp(planet.environment.fertility + 6);
      planet.environment.oxygen = clamp(planet.environment.oxygen + 3);
      civ.lastPowerNote = 'Pulihkan Alam menumbuhkan kembali hutan dan satwa.';
      return { ok: true, message: civ.lastPowerNote, kind: 'benevolent' };
    }
    case 'rain': {
      civ.resources.waterStored = Math.min(civ.waterCapacity, civ.resources.waterStored + 28);
      const extinguished = civ.threats.filter((t) => t.kind === 'fire').length;
      civ.threats = civ.threats.filter((t) => t.kind !== 'fire');
      const rainGrid = getPlanetGrid(planet.seed, planet.planetId, planet);
      const rainCell = nearestCellId(rainGrid, target);
      spawnStorm(planet, rainGrid, rainCell, 6, true);
      if (civ.disasters) {
        // Padamkan api seketika di bawah badai pemain (-0.45) & tetangga (50%).
        const centerNode = rainGrid[rainCell];
        civ.disasters.fires = civ.disasters.fires.filter((f) => {
          if (f.cellId === rainCell) f.intensity = Math.max(0, f.intensity - 0.55);
          else if (centerNode?.neighbors.includes(f.cellId)) f.intensity = Math.max(0, f.intensity - 0.28);
          return f.intensity > 0.05;
        });
      }
      planet.weather = { type: 'rain', intensity: 0.78, remainingTicks: 6 };
      planet.environment.water = clamp(planet.environment.water + 8);
      civ.faith = clamp(civ.faith + 4);
      civ.lastPowerNote = extinguished > 0
        ? `Turunkan Hujan memadamkan ${extinguished} kebakaran dan mengisi waduk (+28 air).`
        : 'Turunkan Hujan menurunkan awan badai lokal, mengisi waduk (+28 air), dan melembapkan tanah.';
      return { ok: true, message: civ.lastPowerNote, kind: 'benevolent' };
    }
    case 'telekinesis': {
      const next = civ.buildings
        .filter((b) => b.progress < 1 && !b.paused)
        .sort((a, b) => a.priority - b.priority)[0];
      let delivered = 0;
      for (const b of civ.buildings) {
        if (b.outputBuffer > 0) {
          if (b.type === 'sawmill') civ.resources.planks += b.outputBuffer;
          if (b.type === 'brickworks') civ.resources.bricks += b.outputBuffer;
          delivered += b.outputBuffer;
          b.outputBuffer = 0;
        }
      }
      if (next) next.progress = Math.min(1, next.progress + 0.55);
      civ.faith = clamp(civ.faith + 3);
      civ.lastPowerNote = next
        ? `Pindah Cepat memajukan ${BUILDING_DEFS[next.type].label}${delivered > 0 ? ` & mengantar ${Math.round(delivered)} bahan.` : '.'}`
        : `Pindah Cepat mengantar ${Math.round(delivered)} bahan olahan langsung ke gudang.`;
      return { ok: true, message: civ.lastPowerNote, kind: 'benevolent' };
    }
    case 'lightning': {
      const nearby = civ.threats.findIndex((t) => (t.kind === 'beast' || t.kind === 'rebel') && angularDistance(t.dir, target) < 0.75);
      if (nearby >= 0) {
        civ.threats.splice(nearby, 1);
      } else if (civ.threats.length > 0) {
        const idx = civ.threats.findIndex((t) => t.kind === 'beast' || t.kind === 'rebel');
        if (idx >= 0) civ.threats.splice(idx, 1);
      }
      civ.fear = clamp(civ.fear + 12);
      civ.faith = clamp(civ.faith - 4);
      civ.lastPowerNote = 'Petir menyambar ancaman! Waspadai kenaikan rasa Takut warga.';
      return { ok: true, message: civ.lastPowerNote, kind: 'wrath' };
    }
    case 'sacrifice': {
      if (civ.citizens.length <= 2) {
        return { ok: false, message: 'Minimal harus tersisa 2 warga untuk Korban Jiwa.', kind: 'wrath' };
      }
      const victimIdx = civ.citizens.findIndex((c) => c.sick) >= 0
        ? civ.citizens.findIndex((c) => c.sick)
        : civ.citizens.reduce((oldest, c, i, arr) => (c.age > arr[oldest].age ? i : oldest), 0);
      civ.citizens.splice(victimIdx, 1);
      civ.creatorPoints = Math.min(200, civ.creatorPoints + 26);
      civ.fear = clamp(civ.fear + 18);
      civ.faith = clamp(civ.faith - 8);
      civ.lastPowerNote = 'Korban Jiwa memberi +26 Poin Cipta, namun menaikkan Takut & risiko Pembangkang.';
      return { ok: true, message: civ.lastPowerNote, kind: 'wrath' };
    }
  }
}

export function simulateCivTick(planet: PlanetState): string[] {
  const civ = planet.civ;
  const messages: string[] = [];
  const rand = mulberry32((planet.seed ^ Math.imul(planet.tick + 17, 2246822519)) >>> 0);

  // 1. Siklus musim & termodinamika air (danau membeku di Musim Dingin)
  civ.seasonTick += 1;
  if (civ.seasonTick >= SEASON_DURATION_TICKS) {
    civ.seasonTick = 0;
    const nextIdx = (SEASONS.indexOf(civ.season) + 1) % SEASONS.length;
    civ.season = SEASONS[nextIdx];
    messages.push(`Musim berganti ke ${SEASON_LABELS[civ.season]}.`);
  }
  const freezeBySeason = civ.season === 'winter';
  const freezeByClimate = planet.environment.temperature <= 4 || planet.planetId === 'glaciere';
  const wasFrozen = civ.lakeFrozen;
  civ.lakeFrozen = freezeBySeason || freezeByClimate;
  if (civ.lakeFrozen && !wasFrozen) {
    messages.push('Danau membeku! Pompa Air terhenti, andalkan Sumur & Waduk.');
  }

  // Sinkronkan 162-sel Hex-Pentagon Icosphere & efisiensi sinergi (adjacency)
  const grid = getPlanetGrid(planet.seed, planet.planetId, planet);
  syncBuildingsToGrid(planet, grid);
  const cellMap = buildCellMap(grid);

  // Hitung bangunan aktif (selesai & tidak dijeda)
  const done = civ.buildings.filter((b) => b.progress >= 1);
  const count = (type: BuildingType) => done.filter((b) => b.type === type && !b.paused).length;
  const effAvg = (type: BuildingType): number => {
    const list = done.filter((b) => b.type === type && !b.paused);
    if (list.length === 0) return 1;
    let sum = 0;
    for (const b of list) {
      const cell = cellMap.get(nearestCellId(grid, b.dir));
      sum += cell ? calculateCellEfficiency(cell, BUILDING_SYNERGY_RULES[type], cellMap) : 1;
    }
    return sum / list.length;
  };
  const hall = done.find((b) => b.type === 'town_hall') ?? civ.buildings[0];

  // 2. Kapasitas air & hunian
  let waterCap = 20;
  let housingCap = 2;
  for (const b of done) {
    const def = BUILDING_DEFS[b.type];
    waterCap += def.waterCapBonus ?? 0;
    housingCap += def.housing ?? 0;
  }
  civ.waterCapacity = waterCap;

  // 3. Keseimbangan hutan & satwa lokal (closed-loop)
  const foresterCount = count('forester');
  const extractors = count('fishing_hut') + count('hunting_lodge');
  const forestryBonus = civ.researched.includes('forestry') ? 1.25 : 1;
  const forestDelta = foresterCount * 2.8 * forestryBonus - extractors * 0.45 - 0.15;
  civ.forestStock = clamp(civ.forestStock + forestDelta + (planet.objects.filter((o) => o.type === 'tree').length > 4 ? 0.5 : 0));
  const wildlifeDelta = (civ.forestStock > 45 ? 1.2 : -0.6) - extractors * 1.45;
  civ.wildlifeStock = clamp(civ.wildlifeStock + wildlifeDelta);

  // 4. Stamina komuter berdasarkan jarak rata-rata rumah-kerja-air
  const waterSources = done.filter((b) => b.type === 'well' || b.type === 'reservoir' || (b.type === 'pump' && !civ.lakeFrozen));
  const holyZones = civ.zones.filter((z) => z.kind === 'holy');
  let commuteSum = 0;
  let staminaSum = 0;
  for (const c of civ.citizens) {
    const home = done.find((b) => b.id === c.homeId) ?? hall;
    const work = done.find((b) => b.id === c.workId) ?? hall;
    const dWork = home && work ? angularDistance(home.dir, work.dir) : 0.12;
    const dWater = waterSources.length
      ? waterSources.reduce((m, w) => Math.min(m, angularDistance(home?.dir ?? c.dir, w.dir)), Infinity)
      : 0.65;
    const inHoly = holyZones.some((z) => angularDistance(home?.dir ?? c.dir, z.dir) <= z.radius);
    const commute = (dWork + dWater * 0.5) * (inHoly ? 0.72 : 1);
    commuteSum += commute;
    const targetStamina = clamp(96 - Math.max(0, commute - 0.35) * 68 - (c.sick ? 24 : 0));
    c.stamina = clamp(c.stamina + (targetStamina - c.stamina) * 0.2);
    staminaSum += c.stamina;
  }
  civ.avgCommute = civ.citizens.length ? commuteSum / civ.citizens.length : 0;
  civ.avgStamina = civ.citizens.length ? staminaSum / civ.citizens.length : 100;
  const prodFactor = clamp(0.45 + (civ.avgStamina / 100) * 0.7, 0.45, 1.2);

  // 5. Antrean Prioritas Konstruksi (hanya bangunan paling prioritas yang dikerjakan)
  const queue = civ.buildings
    .filter((b) => b.progress < 1 && !b.paused)
    .sort((a, b) => a.priority - b.priority);
  const activeBuilders = Math.max(1, Math.min(3, Math.floor(civ.citizens.length / 3) + 1));
  if (queue.length > 0) {
    const target = queue[0];
    const step = (0.14 + activeBuilders * 0.08) * prodFactor;
    target.progress = Math.min(1, target.progress + step);
    target.workers = activeBuilders;
    if (target.progress >= 1) {
      messages.push(`${BUILDING_DEFS[target.type].label} selesai dibangun!`);
    }
  }

  // 6. Produksi sumber daya & logistik kurir
  const pop = civ.citizens.length;
  const wellCount = count('well');
  const pumpCount = count('pump');
  const fishCount = count('fishing_hut');
  const huntCount = count('hunting_lodge');
  const herbCount = count('herb_hut');
  const cemeteryCount = count('cemetery');
  const templeCount = count('temple');
  const sawmillCount = count('sawmill');
  const brickCount = count('brickworks');
  const courierCount = count('courier_post');
  const warehouseCount = count('warehouse');
  const guardCount = count('guard_tower');

  const waterEff = (wellCount * 3.6 * effAvg('well') + (civ.lakeFrozen ? 0 : pumpCount * 6.5 * effAvg('pump')));
  const waterIn = waterEff * prodFactor;
  const waterOut = pop * 0.34 * (civ.season === 'summer' ? 1.15 : 1);
  civ.resources.waterStored = clamp(civ.resources.waterStored + waterIn - waterOut, 0, civ.waterCapacity);

  const wildlifeFactor = clamp(civ.wildlifeStock / 40, 0.2, 1.1);
  const foodIn = (fishCount * 3.8 * effAvg('fishing_hut') + huntCount * 3.4 * effAvg('hunting_lodge')) * wildlifeFactor * prodFactor + 1.6;
  const foodOut = pop * 0.42 * (civ.season === 'winter' ? 1.18 : 1);
  civ.resources.food = Math.max(0, Math.min(400, civ.resources.food + foodIn - foodOut));

  const forestFactor = clamp(civ.forestStock / 35, 0.25, 1.15);
  civ.resources.wood = Math.max(0, Math.min(400, civ.resources.wood + (1.2 + foresterCount * 2.6 * effAvg('forester') * forestFactor) * prodFactor));
  civ.resources.stone = Math.max(0, Math.min(400, civ.resources.stone + (0.9 + (civ.era === 'medieval' ? 0.6 : 0)) * prodFactor));
  civ.resources.herbs = Math.max(0, Math.min(200, civ.resources.herbs + herbCount * 1.4 * effAvg('herb_hut')));

  // Rantai bahan olahan (Penggergajian & Pabrik Bata) + buffer Pos Kurir
  const refinedProducers = sawmillCount + brickCount;
  const courierCap = courierCount * 2 + (warehouseCount > 0 ? 1 : 0);
  civ.courierRatioOk = refinedProducers === 0 || courierCap >= refinedProducers;

  for (const b of done) {
    if (b.paused) continue;
    if (b.type === 'sawmill' && civ.resources.wood >= 2) {
      if (b.outputBuffer < 14) {
        civ.resources.wood -= 1.2;
        b.outputBuffer += 1.4 * prodFactor;
      }
    }
    if (b.type === 'brickworks' && civ.resources.stone >= 2) {
      if (b.outputBuffer < 14) {
        civ.resources.stone -= 1.2;
        b.outputBuffer += 1.3 * prodFactor;
      }
    }
    if (b.outputBuffer > 0 && (courierCount > 0 || warehouseCount > 0 || b.outputBuffer >= 4)) {
      const rate = civ.courierRatioOk ? 3.5 : 0.7;
      const move = Math.min(b.outputBuffer, rate);
      b.outputBuffer -= move;
      if (b.type === 'sawmill') civ.resources.planks += move;
      if (b.type === 'brickworks') civ.resources.bricks += move;
    }
  }

  // 7. Miasma, Wabah & Pemakaman
  if (civ.corpsesPending > 0) {
    const burial = cemeteryCount > 0 ? cemeteryCount * 1.6 : 0.2;
    civ.corpsesPending = Math.max(0, civ.corpsesPending - burial);
  }
  const miasmaRisk = civ.corpsesPending * 1.5 + (pop > 22 && herbCount === 0 ? 1.1 : 0);
  const medicineRelief = herbCount * 2.4 + (civ.resources.herbs > 2 ? 0.9 : 0);
  civ.plagueLevel = clamp(civ.plagueLevel + miasmaRisk - medicineRelief - 0.8);

  // 8. Iman, Takut, Poin Cipta & Risiko Pembangkang
  const beliefTarget = clamp(52 + templeCount * 14 - civ.fear * 0.55 - (civ.resources.waterStored < 4 ? 12 : 0));
  civ.faith = clamp(civ.faith + (beliefTarget - civ.faith) * 0.14);
  civ.fear = clamp(civ.fear - (0.35 + templeCount * 0.45));
  civ.cpRate = Number((0.6 + (pop * civ.faith) / 260 + templeCount * 1.15).toFixed(2));
  civ.creatorPoints = clamp(civ.creatorPoints + civ.cpRate * 0.6, 0, 200);
  civ.unrest = clamp(Math.max(0, civ.fear - 24) * 1.4 + (civ.resources.food < 2 ? 12 : 0) - guardCount * 6 - templeCount * 3);

  // 9. Siklus hidup Warga & perumahan otonom
  const starving = civ.resources.food <= 0.5;
  const thirsty = civ.resources.waterStored <= 0.5;
  const survivors: Citizen[] = [];
  for (const c of civ.citizens) {
    c.age += 0.1;
    c.hunger = clamp(c.hunger + (starving ? 10 : -4));
    c.thirst = clamp(c.thirst + (thirsty ? 12 : -5));
    c.sick = civ.plagueLevel > 28 && rand() < civ.plagueLevel / 260;
    if (starving || thirsty) c.health -= 6;
    else if (c.sick) c.health -= 2;
    else c.health = clamp(c.health + 2.5);
    if (c.health <= 0 || c.age > 95) {
      civ.deathsTotal += 1;
      civ.corpsesPending += 1;
      if (c.health <= 0) messages.push('Seorang Warga meninggal — pastikan Air, Pangan, dan Pemakaman cukup.');
      continue;
    }
    survivors.push(c);
  }
  if (survivors.length < 2 && civ.citizens.length >= 2) {
    // Penjaga agar permainan tetap dapat dipulihkan jika krisis ekstrem terjadi.
    for (const candidate of civ.citizens) {
      if (survivors.length >= 2) break;
      if (survivors.includes(candidate)) continue;
      candidate.health = 45;
      candidate.age = 24;
      survivors.push(candidate);
    }
  }
  civ.citizens = survivors;

  // Pertumbuhan Warga saat pangan & air cukup
  if (
    civ.citizens.length < MAX_CITIZENS &&
    civ.citizens.length < housingCap + 3 &&
    civ.resources.food > 14 &&
    civ.resources.waterStored > 10 &&
    rand() < 0.28
  ) {
    const home = done.find((b) => b.type === 'hut' || b.type === 'house') ?? hall;
    civ.citizens.push({
      id: `cit-${civ.nextCitizenId++}`,
      dir: tangentOffset(home?.dir ?? [0, 1, 0], rand() * Math.PI * 2, 0.08 + rand() * 0.08),
      role: 'idle',
      homeId: home?.id ?? null,
      workId: done[Math.floor(rand() * done.length)]?.id ?? null,
      stamina: 90,
      hunger: 10,
      thirst: 10,
      health: 95,
      belief: civ.faith,
      age: 16,
      sick: false,
    });
    civ.birthsTotal += 1;
  }

  // Perumahan otonom: warga membangun Gubuk/Rumah sendiri di dalam Tanah Suci jika padat
  const pendingHousing = civ.buildings.filter((b) => (b.type === 'hut' || b.type === 'house') && b.progress < 1).length;
  if (civ.citizens.length >= housingCap - 1 && pendingHousing === 0 && civ.buildings.length < MAX_BUILDINGS) {
    const wantHouse = civ.era === 'medieval' && civ.resources.planks >= 4 && civ.resources.bricks >= 4;
    const targetType: BuildingType = wantHouse ? 'house' : 'hut';
    const cost = BUILDING_DEFS[targetType].cost;
    if (civ.resources.wood >= (cost.wood ?? 0)) {
      civ.resources.wood -= cost.wood ?? 0;
      if (wantHouse) {
        civ.resources.planks -= cost.planks ?? 0;
        civ.resources.bricks -= cost.bricks ?? 0;
      }
      const center = holyZones[0]?.dir ?? hall?.dir ?? [0, 1, 0];
      let homeDir = tangentOffset(center, rand() * Math.PI * 2, 0.14 + rand() * 0.14);
      const preserve = civ.zones.filter((z) => z.kind === 'preserve');
      if (preserve.some((z) => angularDistance(homeDir, z.dir) < z.radius)) {
        homeDir = tangentOffset(center, rand() * Math.PI * 2, 0.11);
      }
      const maxPrio = civ.buildings.reduce((m, b) => Math.max(m, b.priority), 0);
      civ.buildings.push({
        id: `bld-${civ.nextBuildingId++}`,
        type: targetType,
        dir: homeDir,
        progress: 0.2,
        priority: maxPrio + 1,
        paused: false,
        workers: 1,
        hp: 100,
        outputBuffer: 0,
        level: wantHouse ? 2 : 1,
        autonomous: true,
      });
      messages.push(`Warga mulai membangun ${BUILDING_DEFS[targetType].label} mandiri.`);
    }
  }

  // Perbarui posisi & peran Warga (bergerak mulus mengelilingi rumah/kerja)
  const roles = ['gatherer', 'water', 'builder', 'farmer', 'priest', 'medic', 'courier', 'guard'] as const;
  civ.citizens.forEach((c, idx) => {
    if (civ.unrest > 55 && idx === civ.citizens.length - 1) c.role = 'rebel';
    else if (c.role === 'rebel' && civ.unrest < 35) c.role = 'idle';
    else if (c.role === 'idle' || rand() < 0.08) {
      c.role = roles[idx % (civ.era === 'medieval' ? roles.length : 5)];
    }
    const anchor = done.find((b) => b.id === (idx % 2 === 0 ? c.workId : c.homeId)) ?? hall;
    if (anchor) {
      const dist = angularDistance(c.dir, anchor.dir);
      if (dist > 0.22) {
        // Kembalikan perlahan ke sekitar jangkar rumah/kerja memakai interpolasi tangen
        const step = stepSphericalSteering(c.dir, c.vel, 0.045);
        c.dir = normDir([
          c.dir[0] * 0.8 + anchor.dir[0] * 0.2,
          c.dir[1] * 0.8 + anchor.dir[1] * 0.2,
          c.dir[2] * 0.8 + anchor.dir[2] * 0.2,
        ]);
        c.vel = step.vel;
      } else {
        const steered = stepSphericalSteering(c.dir, c.vel, 0.042 + (idx % 3) * 0.008);
        c.dir = steered.dir;
        c.vel = steered.vel;
      }
    }
  });

  // 10. Ancaman ringan (Api / Satwa Buas / Pembangkang)
  if (civ.threats.length < 3 && planet.tick > 6) {
    if (civ.season === 'summer' && planet.environment.temperature > 28 && rand() < 0.045) {
      const victim = done[Math.floor(rand() * done.length)] ?? hall;
      civ.threats.push({ id: `thr-${civ.nextThreatId++}`, kind: 'fire', dir: victim.dir, intensity: 40, age: 0 });
      messages.push('Kebakaran kecil muncul! Gunakan kuasa Turunkan Hujan.');
    } else if (civ.unrest > 45 && rand() < 0.08) {
      civ.threats.push({ id: `thr-${civ.nextThreatId++}`, kind: 'rebel', dir: tangentOffset(hall.dir, rand() * 6.28, 0.25), intensity: 45, age: 0 });
      messages.push('Kelompok Pembangkang muncul akibat rasa Takut tinggi!');
    } else if (guardCount === 0 && civ.wildlifeStock > 55 && rand() < 0.03) {
      civ.threats.push({ id: `thr-${civ.nextThreatId++}`, kind: 'beast', dir: tangentOffset(hall.dir, rand() * 6.28, 0.28), intensity: 35, age: 0 });
      messages.push('Satwa buas mendekati permukiman! Bangun Menara Jaga atau sambar Petir.');
    }
  }
  civ.threats = civ.threats.filter((t) => {
    t.age += 1;
    if (t.kind === 'beast' || t.kind === 'rebel') {
      if (guardCount > 0) t.intensity -= guardCount * 16;
      else t.intensity -= 3;
    } else if (t.kind === 'fire') {
      t.intensity -= planet.weather.type === 'rain' ? 40 : 4;
      civ.resources.wood = Math.max(0, civ.resources.wood - 0.6);
    }
    return t.intensity > 0 && t.age < 18;
  });

  // Naik otomatis ke Zaman Pertengahan jika fondasi kuat
  if (
    civ.era === 'stone' &&
    civ.citizens.length >= 12 &&
    civ.researched.includes('waterworks') &&
    civ.researched.includes('forestry')
  ) {
    civ.era = 'medieval';
    messages.push('Peradaban berkembang ke Zaman Pertengahan!');
  }

  // 11. Dynamic Equilibrium (CO₂, inersia suhu, permukaan laut dinamis)
  const eqMsgs = stepEquilibrium(planet, grid);
  messages.push(...eqMsgs);

  // 12. Director AI (pacing ketegangan & bencana kontekstual)
  const dirMsgs = stepDirector(planet, grid, rand);
  messages.push(...dirMsgs);

  // 12b. Cellular Fire Spread, Badai Hujan Lokal & Pemadaman
  const disMsgs = stepDisasterTick(planet, grid, rand, 1.0);
  messages.push(...disMsgs);

  // 13. Meta-Progression (Skor Harmoni & Ekstraksi Benih)
  const metaMsgs = stepMetaProgression(planet);
  messages.push(...metaMsgs);

  // Sinkronkan populasi ekosistem ringan agar tampilan lama tetap hidup
  planet.ecosystem.population = Math.max(planet.ecosystem.population, civ.citizens.length);
  return messages;
}

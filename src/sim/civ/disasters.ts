import type { PlanetState } from '../types';
import { recordCraterOnGrid } from './equilibrium';
import type { CellNode } from './grid';

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface SphericalBasis {
  up: [number, number, number];
  gravity: [number, number, number];
  wind: [number, number, number];
}

export interface FireCellState {
  cellId: number;
  dir: [number, number, number];
  intensity: number; // 0..1
  fuelRemaining: number; // 0..100
  scorched: boolean;
}

export interface StormState {
  id: string;
  cellId: number;
  dir: [number, number, number];
  ticksLeft: number;
  lightningCooldown: number;
  lightningFlash: number; // 0..1 (visual pulse)
  playerCast: boolean;
}

export interface MeteorEvent {
  id: string;
  cellId: number;
  targetDir: [number, number, number];
  stage: 'warning' | 'impact' | 'done';
  timeLeft: number; // hitungan mundur fase warning (3.0 detik)
  impactAge: number; // usia sejak tumbukan (detik)
  isOcean: boolean;
}

export interface TsunamiWave {
  id: string;
  epicenter: [number, number, number];
  age: number; // detik
  speed: number; // radian per detik
  amplitude: number; // offset radius air
  maxAge: number;
}

export interface DisasterState {
  fires: FireCellState[];
  storms: StormState[];
  meteors: MeteorEvent[];
  tsunamis: TsunamiWave[];
  scorchedCellIds: number[];
  nextId: number;
  impactSeq: number; // meningkat tiap tumbukan meteor baru (untuk hit-stop & shake)
  lastImpactDir: [number, number, number] | null;
  lastImpactCellId: number | null;
}

export const MAX_ACTIVE_FIRES = 48;
export const MAX_ACTIVE_STORMS = 4;
export const MAX_ACTIVE_METEORS = 3;
export const MAX_ACTIVE_TSUNAMIS = 3;
export const METEOR_WARNING_SECONDS = 3.0;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function norm3(v: [number, number, number]): [number, number, number] {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function dot3(a: [number, number, number], b: [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function sub3(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

/**
 * Basis fisika partikel sferis (gravitasi menuju pusat bola & angin tangen sejajar khatulistiwa).
 */
export function sphericalBasis(
  pos: [number, number, number],
  center: [number, number, number] = [0, 0, 0],
  gravityMag = 9.81,
  windSpeed = 0.35,
): SphericalBasis {
  const up = norm3(sub3(pos, center));
  const gravity: [number, number, number] = [-up[0] * gravityMag, -up[1] * gravityMag, -up[2] * gravityMag];
  // Cross product Y_axis (0,1,0) × up = (up.z, 0, -up.x)
  const wx = up[2];
  const wy = 0;
  const wz = -up[0];
  const wLen = Math.hypot(wx, wy, wz);
  const windDir: [number, number, number] = wLen > 1e-4 ? [wx / wLen, wy / wLen, wz / wLen] : [1, 0, 0];
  return {
    up,
    gravity,
    wind: [windDir[0] * windSpeed, windDir[1] * windSpeed, windDir[2] * windSpeed],
  };
}

/**
 * Kurva deformasi kawah permanen (Mexican Hat):
 * cekung di pusat tumbukan, sedikit terangkat di bibir kawah.
 */
export function mexicanHatCraterDelta(
  arcDist: number,
  depth = 0.068,
  craterRadius = 0.2,
  sigma = 0.145,
): number {
  if (arcDist > craterRadius * 2.35) return 0;
  const d2 = arcDist * arcDist;
  const r2 = Math.max(1e-5, craterRadius * craterRadius);
  const s2 = Math.max(1e-5, 2 * sigma * sigma);
  return -depth * (1 - d2 / r2) * Math.exp(-d2 / s2);
}

/**
 * Offset tinggi gelombang tsunami berbasis sudut busur geodesik dari episentrum.
 */
export function tsunamiWaveHeight(
  vertexDir: [number, number, number],
  wave: TsunamiWave,
): number {
  const theta = Math.acos(clamp(dot3(norm3(vertexDir), norm3(wave.epicenter)), -1, 1));
  const waveTheta = wave.speed * wave.age;
  const diff = theta - waveTheta;
  const width = 0.14;
  if (Math.abs(diff) > width * 2.5) return 0;
  const envelope = Math.exp(-(diff * diff) / (width * width));
  const damping = Math.exp(-wave.age * 0.32);
  return wave.amplitude * envelope * damping * Math.cos(diff * 18);
}

export function createDisasterState(): DisasterState {
  return {
    fires: [],
    storms: [],
    meteors: [],
    tsunamis: [],
    scorchedCellIds: [],
    nextId: 1,
    impactSeq: 0,
    lastImpactDir: null,
    lastImpactCellId: null,
  };
}

export function normalizeDisasterState(raw: unknown): DisasterState {
  const base = createDisasterState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const r = raw as Partial<DisasterState>;
  const num = (v: unknown, f: number) => (typeof v === 'number' && Number.isFinite(v) ? v : f);
  const vec = (v: unknown): [number, number, number] =>
    Array.isArray(v) && v.length === 3 ? norm3([num(v[0], 0), num(v[1], 1), num(v[2], 0)]) : [0, 1, 0];

  const fires: FireCellState[] = Array.isArray(r.fires)
    ? r.fires.slice(0, MAX_ACTIVE_FIRES).filter((f): f is FireCellState => !!f && typeof f === 'object').map((f) => ({
        cellId: Math.max(0, Math.floor(num(f.cellId, 0))),
        dir: vec(f.dir),
        intensity: clamp(num(f.intensity, 0.35), 0, 1),
        fuelRemaining: clamp(num(f.fuelRemaining, 60), 0, 100),
        scorched: Boolean(f.scorched),
      }))
    : [];
  const storms: StormState[] = Array.isArray(r.storms)
    ? r.storms.slice(0, MAX_ACTIVE_STORMS).filter((s): s is StormState => !!s && typeof s === 'object').map((s, i) => ({
        id: typeof s.id === 'string' && s.id ? s.id : `stm-${i + 1}`,
        cellId: Math.max(0, Math.floor(num(s.cellId, 0))),
        dir: vec(s.dir),
        ticksLeft: Math.max(1, Math.floor(num(s.ticksLeft, 4))),
        lightningCooldown: Math.max(0, num(s.lightningCooldown, 3)),
        lightningFlash: clamp(num(s.lightningFlash, 0), 0, 1),
        playerCast: Boolean(s.playerCast),
      }))
    : [];
  const meteors: MeteorEvent[] = Array.isArray(r.meteors)
    ? r.meteors.slice(0, MAX_ACTIVE_METEORS).filter((m): m is MeteorEvent => !!m && typeof m === 'object').map((m, i) => ({
        id: typeof m.id === 'string' && m.id ? m.id : `mtr-${i + 1}`,
        cellId: Math.max(0, Math.floor(num(m.cellId, 0))),
        targetDir: vec(m.targetDir),
        stage: m.stage === 'impact' || m.stage === 'done' ? m.stage : 'warning',
        timeLeft: Math.max(0, num(m.timeLeft, 0)),
        impactAge: Math.max(0, num(m.impactAge, 0)),
        isOcean: Boolean(m.isOcean),
      }))
    : [];
  const tsunamis: TsunamiWave[] = Array.isArray(r.tsunamis)
    ? r.tsunamis.slice(0, MAX_ACTIVE_TSUNAMIS).filter((w): w is TsunamiWave => !!w && typeof w === 'object').map((w, i) => ({
        id: typeof w.id === 'string' && w.id ? w.id : `tsu-${i + 1}`,
        epicenter: vec(w.epicenter),
        age: Math.max(0, num(w.age, 0)),
        speed: Math.max(0.1, num(w.speed, 0.55)),
        amplitude: clamp(num(w.amplitude, 0.032), 0.005, 0.08),
        maxAge: Math.max(1, num(w.maxAge, 6.5)),
      }))
    : [];

  return {
    fires,
    storms,
    meteors,
    tsunamis,
    scorchedCellIds: Array.isArray(r.scorchedCellIds)
      ? r.scorchedCellIds.filter((id): id is number => typeof id === 'number' && Number.isInteger(id))
      : [],
    nextId: Math.max(1, Math.floor(num(r.nextId, 1))),
    impactSeq: Math.max(0, Math.floor(num(r.impactSeq, 0))),
    lastImpactDir: Array.isArray(r.lastImpactDir) ? vec(r.lastImpactDir) : null,
    lastImpactCellId: typeof r.lastImpactCellId === 'number' ? r.lastImpactCellId : null,
  };
}

function getDisasters(planet: PlanetState): DisasterState {
  if (!planet.civ.disasters) {
    planet.civ.disasters = createDisasterState();
  }
  return planet.civ.disasters;
}

export function igniteCell(
  planet: PlanetState,
  grid: CellNode[],
  cellId: number,
  intensity = 0.45,
): FireCellState | null {
  const ds = getDisasters(planet);
  const cell = grid[cellId];
  if (!cell || cell.biome === 'OCEAN' || cell.biome === 'ICE') return null;
  const existing = ds.fires.find((f) => f.cellId === cellId);
  if (existing) {
    existing.intensity = Math.max(existing.intensity, clamp(intensity, 0.1, 1));
    return existing;
  }
  if (ds.fires.length >= MAX_ACTIVE_FIRES) return null;
  const baseFuel = cell.biome === 'FOREST' ? 90 : cell.buildingId ? 75 : cell.biome === 'PLAINS' ? 55 : 28;
  const entry: FireCellState = {
    cellId,
    dir: cell.normal,
    intensity: clamp(intensity, 0.15, 1),
    fuelRemaining: baseFuel,
    scorched: false,
  };
  ds.fires.push(entry);
  return entry;
}

export function spawnStorm(
  planet: PlanetState,
  grid: CellNode[],
  cellId: number,
  ticks = 6,
  playerCast = false,
): StormState | null {
  const ds = getDisasters(planet);
  const cell = grid[cellId];
  if (!cell) return null;
  const existing = ds.storms.find((s) => s.cellId === cellId);
  if (existing) {
    existing.ticksLeft = Math.max(existing.ticksLeft, ticks);
    existing.playerCast = existing.playerCast || playerCast;
    return existing;
  }
  if (ds.storms.length >= MAX_ACTIVE_STORMS) ds.storms.shift();
  const storm: StormState = {
    id: `stm-${ds.nextId++}`,
    cellId,
    dir: cell.normal,
    ticksLeft: ticks,
    lightningCooldown: 3,
    lightningFlash: 0,
    playerCast,
  };
  ds.storms.push(storm);
  return storm;
}

export function spawnTsunami(
  planet: PlanetState,
  epicenter: [number, number, number],
  amplitude = 0.032,
): TsunamiWave {
  const ds = getDisasters(planet);
  if (ds.tsunamis.length >= MAX_ACTIVE_TSUNAMIS) ds.tsunamis.shift();
  const wave: TsunamiWave = {
    id: `tsu-${ds.nextId++}`,
    epicenter: norm3(epicenter),
    age: 0,
    speed: 0.55,
    amplitude,
    maxAge: 6.5,
  };
  ds.tsunamis.push(wave);
  return wave;
}

export function launchMeteor(
  planet: PlanetState,
  grid: CellNode[],
  cellId: number,
  warningSeconds = METEOR_WARNING_SECONDS,
): MeteorEvent | null {
  const ds = getDisasters(planet);
  const cell = grid[cellId];
  if (!cell) return null;
  if (ds.meteors.length >= MAX_ACTIVE_METEORS) ds.meteors.shift();
  const ev: MeteorEvent = {
    id: `mtr-${ds.nextId++}`,
    cellId,
    targetDir: cell.normal,
    stage: 'warning',
    timeLeft: Math.max(0.1, warningSeconds),
    impactAge: 0,
    isOcean: cell.biome === 'OCEAN',
  };
  ds.meteors.push(ev);
  return ev;
}

/**
 * Cellular Automata kebakaran & interaksi badai hujan pada graf sel Icosphere (dt dalam detik).
 */
export function stepDisasterTick(
  planet: PlanetState,
  grid: CellNode[],
  rand: () => number,
  dt = 1.0,
): string[] {
  const ds = getDisasters(planet);
  const messages: string[] = [];
  const oxygenFactor = clamp(planet.environment.oxygen / 21, 0.5, 2.0);
  const scorchedSet = new Set(ds.scorchedCellIds);

  // 1. Badai Hujan Lokal: padamkan api & tambah kelembapan (Gurun -> Dataran).
  const remainingStorms: StormState[] = [];
  for (const storm of ds.storms) {
    const cell = grid[storm.cellId];
    if (cell) {
      cell.moisture = clamp(cell.moisture + 0.15 * dt, 0, 1);
      if (cell.biome === 'DESERT' && cell.moisture >= 0.58) {
        cell.biome = 'PLAINS';
        messages.push('Hujan berkepanjangan menyuburkan gurun menjadi dataran hijau!');
      }
      // Padamkan api di bawah awan (-0.45) & 50% pada sel tetangga.
      for (const f of ds.fires) {
        if (f.cellId === cell.id) {
          f.intensity = Math.max(0, f.intensity - 0.45 * dt);
        } else if (cell.neighbors.includes(f.cellId)) {
          f.intensity = Math.max(0, f.intensity - 0.225 * dt);
        }
      }
    }
    storm.lightningCooldown -= dt;
    if (storm.lightningCooldown <= 0) {
      storm.lightningFlash = 1;
      storm.lightningCooldown = 3 + rand() * 3;
    } else {
      storm.lightningFlash = Math.max(0, storm.lightningFlash - 0.45);
    }
    storm.ticksLeft -= dt;
    if (storm.ticksLeft > 0) remainingStorms.push(storm);
  }
  ds.storms = remainingStorms;

  // 2. Penyebaran Api (Cellular Automata berbasis arah angin & O₂).
  const newlyIgnited: number[] = [];
  const activeFires: FireCellState[] = [];
  for (const fire of ds.fires) {
    if (fire.intensity <= 0.01) continue;
    const cell = grid[fire.cellId];
    if (!cell || cell.biome === 'OCEAN' || cell.biome === 'ICE') continue;

    const burnRate = 5.0 * fire.intensity * oxygenFactor * dt;
    fire.fuelRemaining -= burnRate;
    cell.pollutionLocal = clamp(cell.pollutionLocal + 0.2 * dt, 0, 1);
    if (planet.civ.equilibrium) {
      planet.civ.equilibrium.co2Ppm = clamp(planet.civ.equilibrium.co2Ppm + 0.12 * fire.intensity * dt, 0, 150);
    }

    if (fire.fuelRemaining <= 0) {
      fire.scorched = true;
      scorchedSet.add(cell.id);
      cell.pollutionLocal = clamp(cell.pollutionLocal + 0.15, 0, 1);
      if (cell.buildingId) {
        const idx = planet.civ.buildings.findIndex((b) => b.id === cell.buildingId && b.type !== 'town_hall');
        if (idx >= 0) {
          planet.civ.buildings.splice(idx, 1);
          messages.push('Sebuah bangunan musnah dilalap api!');
        }
        cell.buildingId = null;
        cell.buildingType = null;
      }
      continue;
    }

    const basis = sphericalBasis(cell.normal, [0, 0, 0], 9.81, 1);
    for (const neighborId of cell.neighbors) {
      const neighbor = grid[neighborId];
      if (!neighbor || neighbor.biome === 'OCEAN' || neighbor.biome === 'ICE' || scorchedSet.has(neighborId)) continue;
      if (ds.fires.some((f) => f.cellId === neighborId) || newlyIgnited.includes(neighborId)) continue;
      const toNeighbor = norm3(sub3(neighbor.position, cell.position));
      const windAlign = Math.max(0, dot3(toNeighbor, basis.wind));
      const spreadChance = (0.04 + windAlign * 0.12 - neighbor.moisture * 0.08) * oxygenFactor * dt;
      if (rand() < spreadChance) {
        newlyIgnited.push(neighborId);
      }
    }
    activeFires.push(fire);
  }
  ds.fires = activeFires;
  for (const cid of newlyIgnited) {
    igniteCell(planet, grid, cid, 0.35);
  }
  ds.scorchedCellIds = Array.from(scorchedSet).slice(-48);

  // Sinkronkan ancaman 'fire' lama agar Penasihat tetap peka.
  const hasFireThreat = planet.civ.threats.some((t) => t.kind === 'fire');
  if (ds.fires.length > 0 && !hasFireThreat && planet.civ.threats.length < 3) {
    const f0 = ds.fires[0];
    planet.civ.threats.push({
      id: `thr-${planet.civ.nextThreatId++}`,
      kind: 'fire',
      dir: f0.dir,
      intensity: Math.round(f0.intensity * 100),
      age: 0,
    });
  } else if (ds.fires.length === 0 && hasFireThreat && planet.weather.type === 'rain') {
    planet.civ.threats = planet.civ.threats.filter((t) => t.kind !== 'fire');
  }

  return messages;
}

/**
 * Pembaruan frame-halus untuk Lintasan Meteor 3-Tahap & Gelombang Tsunami.
 * Dipanggil tiap frame render (dt dalam detik) tanpa bergantung pada tick 1s.
 */
export function advanceDisasterMotion(
  planet: PlanetState,
  grid: CellNode[],
  dtSeconds: number,
  rand: () => number = () => 0.37,
): { impactedMeteor: MeteorEvent | null } {
  const ds = getDisasters(planet);
  const dt = Math.max(0, Math.min(0.1, dtSeconds));
  let impactedMeteor: MeteorEvent | null = null;

  // Perbarui lintasan meteor 3-tahap
  const nextMeteors: MeteorEvent[] = [];
  for (const m of ds.meteors) {
    if (m.stage === 'warning') {
      m.timeLeft = Math.max(0, m.timeLeft - dt);
      if (m.timeLeft <= 0) {
        m.stage = 'impact';
        m.impactAge = 0;
        ds.impactSeq += 1;
        ds.lastImpactDir = m.targetDir;
        ds.lastImpactCellId = m.cellId;
        const cell = grid[m.cellId];
        if (cell) {
          if (cell.biome === 'OCEAN') {
            spawnTsunami(planet, cell.normal, 0.036);
          } else {
            recordCraterOnGrid(planet, grid, cell.id);
            igniteCell(planet, grid, cell.id, 0.85);
            // Picu api pada 2 sel tetangga acak
            const candidates = cell.neighbors.filter((id) => {
              const n = grid[id];
              return n && n.biome !== 'OCEAN' && n.biome !== 'ICE';
            });
            for (let k = 0; k < Math.min(2, candidates.length); k++) {
              const idx = Math.floor(rand() * candidates.length);
              const cid = candidates.splice(idx, 1)[0];
              igniteCell(planet, grid, cid, 0.5);
            }
          }
        }
        impactedMeteor = m;
      }
      nextMeteors.push(m);
    } else if (m.stage === 'impact') {
      m.impactAge += dt;
      if (m.impactAge < 0.75) nextMeteors.push(m);
    }
  }
  ds.meteors = nextMeteors;

  // Perbarui kilat badai
  for (const s of ds.storms) {
    if (s.lightningFlash > 0) {
      s.lightningFlash = Math.max(0, s.lightningFlash - dt * 6.5);
    }
  }

  // Perbarui gelombang tsunami (maks 3 aktif)
  ds.tsunamis = ds.tsunamis.filter((w) => {
    w.age += dt;
    return w.age < w.maxAge;
  });

  return { impactedMeteor };
}

import type { PlanetState } from '../types';
import { igniteCell, launchMeteor, spawnStorm } from './disasters';
import { nearestCellId, type CellNode } from './grid';

export type PacingState = 'CALM_GROWTH' | 'BUILD_UP' | 'CRISIS_EVENT' | 'RECOVERY';
export type DirectorCrisis = 'acid_rain' | 'wildfire' | 'meteor_shower' | 'solar_flare';

export interface DirectorState {
  state: PacingState;
  tensionScore: number; // 0..1
  timeSinceLastEvent: number; // dalam satuan tick
  activeCrisis: DirectorCrisis | null;
  crisisTicksLeft: number;
  warning: string | null;
  recoveriesCompleted: number;
  lastCraterCellId: number | null;
}

export function createDirectorState(): DirectorState {
  return {
    state: 'CALM_GROWTH',
    tensionScore: 0.12,
    timeSinceLastEvent: 0,
    activeCrisis: null,
    crisisTicksLeft: 0,
    warning: null,
    recoveriesCompleted: 0,
    lastCraterCellId: null,
  };
}

export function normalizeDirectorState(raw: unknown): DirectorState {
  const base = createDirectorState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const r = raw as Partial<DirectorState>;
  const states: PacingState[] = ['CALM_GROWTH', 'BUILD_UP', 'CRISIS_EVENT', 'RECOVERY'];
  const crises: DirectorCrisis[] = ['acid_rain', 'wildfire', 'meteor_shower', 'solar_flare'];
  const num = (v: unknown, f: number) => (typeof v === 'number' && Number.isFinite(v) ? v : f);
  return {
    state: states.includes(r.state as PacingState) ? (r.state as PacingState) : base.state,
    tensionScore: Math.max(0, Math.min(1, num(r.tensionScore, base.tensionScore))),
    timeSinceLastEvent: Math.max(0, num(r.timeSinceLastEvent, 0)),
    activeCrisis: crises.includes(r.activeCrisis as DirectorCrisis) ? (r.activeCrisis as DirectorCrisis) : null,
    crisisTicksLeft: Math.max(0, Math.floor(num(r.crisisTicksLeft, 0))),
    warning: typeof r.warning === 'string' ? r.warning : null,
    recoveriesCompleted: Math.max(0, Math.floor(num(r.recoveriesCompleted, 0))),
    lastCraterCellId: typeof r.lastCraterCellId === 'number' ? r.lastCraterCellId : null,
  };
}

function chooseContextualCrisis(planet: PlanetState): DirectorCrisis {
  const co2 = planet.civ.equilibrium?.co2Ppm ?? 14;
  if (co2 > 60) return 'acid_rain';
  if (planet.environment.oxygen > 32 && planet.civ.forestStock > 55) return 'wildfire';
  if ((planet.civ.equilibrium?.ecosystemStability ?? 0.7) > 0.75) return 'meteor_shower';
  return 'solar_flare';
}

/**
 * Director AI (Pacing State Machine): mengatur ritme ketegangan secara adil
 * berdasarkan penyebab nyata (polusi -> hujan asam, O₂ tinggi -> kebakaran, tenang -> meteor).
 */
export function stepDirector(planet: PlanetState, grid: CellNode[], rand: () => number): string[] {
  const civ = planet.civ;
  const dir = civ.director ?? createDirectorState();
  const messages: string[] = [];
  const hasShield = (civ.meta?.selectedArtifacts ?? []).includes('orbital_shield');

  dir.timeSinceLastEvent += 1;
  const stability = civ.equilibrium?.ecosystemStability ?? 0.75;
  const ecoStress = 1 - stability;
  dir.tensionScore = Number(Math.max(0, Math.min(1, ecoStress * 0.65 + (dir.state === 'CRISIS_EVENT' ? 0.35 : dir.state === 'BUILD_UP' ? 0.18 : 0))).toFixed(2));

  if (dir.state === 'CALM_GROWTH') {
    const triggerAt = hasShield ? 78 : 54;
    if (dir.timeSinceLastEvent >= triggerAt && (stability > 0.72 || ecoStress > 0.48)) {
      dir.state = 'BUILD_UP';
      dir.warning = (civ.equilibrium?.co2Ppm ?? 0) > 55
        ? 'Awan asam menebal — kurangi emisi atau bangun Rimbawan!'
        : planet.environment.oxygen > 32
          ? 'Udara kaya oksigen — siapkan Turunkan Hujan untuk cegah kebakaran!'
          : 'Bayangan asteroid terlihat di orbit — bersiaplah.';
      messages.push(dir.warning);
    }
  } else if (dir.state === 'BUILD_UP') {
    const buildUpDone = hasShield ? 90 : 66;
    if (dir.timeSinceLastEvent >= buildUpDone) {
      const crisis = chooseContextualCrisis(planet);
      dir.state = 'CRISIS_EVENT';
      dir.activeCrisis = crisis;
      dir.crisisTicksLeft = hasShield ? 6 : 10;
      dir.warning = null;

      if (crisis === 'acid_rain') {
        civ.forestStock = Math.max(0, civ.forestStock - (hasShield ? 4 : 8));
        const stormCell = grid[Math.floor(rand() * grid.length)];
        if (stormCell) spawnStorm(planet, grid, stormCell.id, hasShield ? 5 : 8, false);
        messages.push('Hujan Asam melanda! Emisi CO₂ tinggi mengikis hutan.');
      } else if (crisis === 'wildfire') {
        const victim = civ.buildings[Math.floor(rand() * civ.buildings.length)] ?? civ.buildings[0];
        if (victim) {
          const cid = nearestCellId(grid, victim.dir);
          igniteCell(planet, grid, cid, 0.7);
          if (civ.threats.length < 3) {
            civ.threats.push({ id: `thr-${civ.nextThreatId++}`, kind: 'fire', dir: victim.dir, intensity: 48, age: 0 });
          }
        }
        messages.push('Kebakaran hutan pecah akibat kadar O₂ berlebih! Gunakan Turunkan Hujan.');
      } else if (crisis === 'meteor_shower') {
        const nonOcean = grid.filter((c) => !c.hasCrater && !c.buildingId);
        const target = nonOcean.length > 0 ? nonOcean[Math.floor(rand() * nonOcean.length)] : grid[Math.floor(rand() * grid.length)];
        if (target) {
          launchMeteor(planet, grid, target.id, 3.0);
          dir.lastCraterCellId = target.id;
        }
        messages.push('Peringatan Meteor! Lintasan masuk terdeteksi (3 detik menuju tumbukan).');
      } else {
        civ.fear = Math.min(100, civ.fear + (hasShield ? 4 : 9));
        messages.push('Suar Surya menghantam atmosfer! Iman warga diuji.');
      }
    }
  } else if (dir.state === 'CRISIS_EVENT') {
    dir.crisisTicksLeft = Math.max(0, dir.crisisTicksLeft - 1);
    if (dir.activeCrisis === 'acid_rain') {
      civ.forestStock = Math.max(0, civ.forestStock - (hasShield ? 0.5 : 1.1));
    }
    const resolvedEarly = dir.activeCrisis === 'wildfire' && !civ.threats.some((t) => t.kind === 'fire');
    if (dir.crisisTicksLeft <= 0 || resolvedEarly) {
      dir.activeCrisis = null;
      dir.state = 'RECOVERY';
      dir.timeSinceLastEvent = 0;
      dir.recoveriesCompleted += 1;
      civ.creatorPoints = Math.min(200, civ.creatorPoints + 12);
      civ.resources.wood = Math.min(400, civ.resources.wood + 10);
      civ.resources.food = Math.min(400, civ.resources.food + 6);
      messages.push('Krisis teratasi! Bonus pemulihan: +12 Poin Cipta, +10 Kayu, +6 Pangan.');
    }
  } else if (dir.state === 'RECOVERY') {
    if (dir.timeSinceLastEvent >= 40) {
      dir.state = 'CALM_GROWTH';
      dir.warning = null;
    }
  }

  civ.director = dir;
  return messages;
}

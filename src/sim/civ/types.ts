import type { DirectorState } from './director';
import type { DisasterState } from './disasters';
import type { EquilibriumState } from './equilibrium';
import type { MetaProgressState } from './meta';

export type CivEra = 'stone' | 'medieval';

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

export type CitizenRole =
  | 'idle'
  | 'builder'
  | 'gatherer'
  | 'water'
  | 'farmer'
  | 'priest'
  | 'medic'
  | 'guard'
  | 'courier'
  | 'rebel';

export type BuildingType =
  | 'town_hall'
  | 'hut'
  | 'house'
  | 'well'
  | 'pump'
  | 'reservoir'
  | 'fishing_hut'
  | 'hunting_lodge'
  | 'forester'
  | 'herb_hut'
  | 'cemetery'
  | 'temple'
  | 'warehouse'
  | 'courier_post'
  | 'sawmill'
  | 'brickworks'
  | 'guard_tower';

export type PowerId = 'rejuvenate' | 'rain' | 'telekinesis' | 'sacrifice' | 'lightning';

export type ZoneKind = 'holy' | 'preserve';

export type TechId = 'waterworks' | 'forestry' | 'medicine' | 'masonry' | 'logistics' | 'defense';

export type ThreatKind = 'fire' | 'beast' | 'rebel';

export interface ResourceStock {
  wood: number;
  stone: number;
  food: number;
  waterStored: number;
  herbs: number;
  planks: number;
  bricks: number;
}

export interface Citizen {
  id: string;
  dir: [number, number, number];
  role: CitizenRole;
  homeId: string | null;
  workId: string | null;
  stamina: number;
  hunger: number;
  thirst: number;
  health: number;
  belief: number;
  age: number;
  sick: boolean;
  vel?: [number, number, number]; // vektor tangen untuk spherical steering
}

export interface Building {
  id: string;
  type: BuildingType;
  dir: [number, number, number];
  progress: number; // 0..1 (1 = selesai)
  priority: number; // lebih kecil = dikerjakan lebih dulu
  paused: boolean;
  workers: number;
  hp: number;
  outputBuffer: number; // menumpuk jika kurang Pos Kurir
  level: number;
  autonomous: boolean; // true untuk hut/house yang dibangun warga sendiri
}

export interface HolyZone {
  id: string;
  kind: ZoneKind;
  dir: [number, number, number];
  radius: number; // radian pada bola satuan
}

export interface CivThreat {
  id: string;
  kind: ThreatKind;
  dir: [number, number, number];
  intensity: number; // 0..100
  age: number;
}

export interface CivState {
  era: CivEra;
  season: SeasonId;
  seasonTick: number;
  lakeFrozen: boolean;
  resources: ResourceStock;
  waterCapacity: number;
  creatorPoints: number;
  cpRate: number;
  faith: number;
  fear: number;
  unrest: number;
  plagueLevel: number;
  corpsesPending: number;
  forestStock: number;
  wildlifeStock: number;
  avgCommute: number;
  avgStamina: number;
  courierRatioOk: boolean;
  deathsTotal: number;
  birthsTotal: number;
  researched: TechId[];
  citizens: Citizen[];
  buildings: Building[];
  zones: HolyZone[];
  threats: CivThreat[];
  nextCitizenId: number;
  nextBuildingId: number;
  nextZoneId: number;
  nextThreatId: number;
  lastPowerNote: string | null;
  lastNotice: string | null;
  equilibrium?: EquilibriumState;
  director?: DirectorState;
  meta?: MetaProgressState;
  disasters?: DisasterState;
  craterCellIds?: number[];
  floodedCellIds?: number[];
}

export interface AdvisorReport {
  severity: 'ok' | 'warn' | 'critical';
  code: string;
  headline: string;
  telemetry: {
    era: string;
    citizens: number;
    crises: string;
    biome: string;
  };
  diagnosis: string;
  triage: string[];
  structural: string[];
  nextEra: string;
  quickAction?: {
    label: string;
    kind: 'select-building' | 'select-power' | 'select-zone' | 'open-queue' | 'research';
    target: string;
  };
}

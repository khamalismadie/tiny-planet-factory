import type { PlanetState } from '../types';

export type ArtifactId = 'photosynthesis_overdrive' | 'geothermal_core' | 'orbital_shield';

export interface ArtifactCard {
  id: ArtifactId;
  title: string;
  effectLabel: string;
  description: string;
}

export const ARTIFACT_CARDS: ArtifactCard[] = [
  {
    id: 'photosynthesis_overdrive',
    title: 'Fotosintesis Turbo',
    effectLabel: '+35% Serapan CO₂',
    description: 'Rimbawan dan hutan menyerap karbon jauh lebih cepat untuk menahan efek rumah kaca.',
  },
  {
    id: 'geothermal_core',
    title: 'Inti Panas Bumi',
    effectLabel: 'Inersia Suhu ×0.45',
    description: 'Menstabilkan suhu global planet sehingga lonjakan panas atau beku terjadi jauh lebih lambat.',
  },
  {
    id: 'orbital_shield',
    title: 'Perisai Orbit',
    effectLabel: 'Redam Krisis 40%',
    description: 'Memperlambat kemunculan bencana Sutradara dan memangkas dampak hujan asam maupun meteor.',
  },
];

export interface MetaProgressState {
  harmonyScore: number; // 0..100
  harmonyStreak: number; // tick berturut-turut stabilitas >= 85%
  harmonyTarget: number; // target streak untuk ekstraksi benih
  seedReady: boolean;
  seedsExtracted: number;
  selectedArtifacts: ArtifactId[];
}

export function createMetaState(): MetaProgressState {
  return {
    harmonyScore: 60,
    harmonyStreak: 0,
    harmonyTarget: 60,
    seedReady: false,
    seedsExtracted: 0,
    selectedArtifacts: [],
  };
}

export function normalizeMetaState(raw: unknown): MetaProgressState {
  const base = createMetaState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const r = raw as Partial<MetaProgressState>;
  const validIds: ArtifactId[] = ['photosynthesis_overdrive', 'geothermal_core', 'orbital_shield'];
  const num = (v: unknown, f: number) => (typeof v === 'number' && Number.isFinite(v) ? v : f);
  return {
    harmonyScore: Math.max(0, Math.min(100, num(r.harmonyScore, base.harmonyScore))),
    harmonyStreak: Math.max(0, Math.floor(num(r.harmonyStreak, 0))),
    harmonyTarget: Math.max(20, Math.floor(num(r.harmonyTarget, base.harmonyTarget))),
    seedReady: Boolean(r.seedReady),
    seedsExtracted: Math.max(0, Math.floor(num(r.seedsExtracted, 0))),
    selectedArtifacts: Array.isArray(r.selectedArtifacts)
      ? r.selectedArtifacts.filter((id): id is ArtifactId => validIds.includes(id as ArtifactId))
      : [],
  };
}

export function stepMetaProgression(planet: PlanetState): string[] {
  const civ = planet.civ;
  const meta = civ.meta ?? createMetaState();
  const stability = civ.equilibrium?.ecosystemStability ?? 0.7;
  const popScore = Math.min(1, civ.citizens.length / 12);
  meta.harmonyScore = Math.round(stability * 75 + popScore * 25);

  const messages: string[] = [];
  if (stability >= 0.85 && civ.citizens.length >= 6) {
    meta.harmonyStreak = Math.min(meta.harmonyTarget, meta.harmonyStreak + 1);
    if (meta.harmonyStreak >= meta.harmonyTarget && !meta.seedReady) {
      meta.seedReady = true;
      messages.push('Planet mencapai Harmoni! Ekstraksi Benih siap — pilih 1 Kartu Mutasi.');
    }
  } else {
    meta.harmonyStreak = Math.max(0, meta.harmonyStreak - 1);
  }
  civ.meta = meta;
  return messages;
}

export function selectArtifactCard(planet: PlanetState, cardId: ArtifactId): { ok: boolean; message: string } {
  const civ = planet.civ;
  const meta = civ.meta ?? createMetaState();
  const card = ARTIFACT_CARDS.find((c) => c.id === cardId);
  if (!card) return { ok: false, message: 'Kartu artefak tidak dikenal.' };
  if (meta.selectedArtifacts.includes(cardId)) {
    return { ok: false, message: `${card.title} sudah aktif.` };
  }
  meta.selectedArtifacts.push(cardId);
  meta.seedsExtracted += 1;
  meta.seedReady = false;
  meta.harmonyStreak = 0;
  civ.meta = meta;
  planet.updatedAt = Date.now();
  return { ok: true, message: `Artefak aktif: ${card.title} (${card.effectLabel}).` };
}

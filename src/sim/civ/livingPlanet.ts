import type { PlanetState } from '../types';

export interface EvolutionEvent {
  myr: number;
  kind: 'geology' | 'climate' | 'evolution' | 'disaster' | 'civilization';
  text: string;
}

export interface LivingPlanetSummary {
  personality: string;
  geologicalAgeMyr: number;
  tectonicLevel: 'Tenang' | 'Aktif' | 'Gejolak';
  tectonicScore: number;
  climateLabel: string;
  oceanLabel: string;
  atmosphereLabel: string;
  evolutionStage: string;
  adaptationNote: string;
  survivalScore: number;
  events: EvolutionEvent[];
}

/**
 * Mengubah metrik mentah simulasi menjadi identitas Planet Hidup, garis waktu evolusi,
 * dan label bahasa awam (zero AI eksternal, deterministik murni).
 */
export function buildLivingPlanetSummary(planet: PlanetState): LivingPlanetSummary {
  const e = planet.environment;
  const civ = planet.civ;
  const eq = civ.equilibrium;
  const myr = Math.max(0.1, Number((planet.tick * 0.45).toFixed(1)));

  const co2 = eq?.co2Ppm ?? 280;
  const temp = eq?.globalTempC ?? e.temperature;
  const craters = eq?.craterCells ?? civ.craterCellIds?.length ?? 0;
  const flooded = eq?.floodedCells ?? 0;
  const hasVolcano = planet.planetId === 'inferna' || planet.eco.volcano.heat > 25;

  // Identitas / kepribadian planet
  const personality = hasVolcano
    ? 'Dunia Vulkanik Muda'
    : planet.planetId === 'glaciere' || temp < 4
      ? 'Dunia Es Abadi'
      : e.oxygen >= 48 && e.water >= 40
        ? 'Dunia Taman Hidup'
        : temp > 34 && e.water < 35
          ? 'Dunia Gurun Panas'
          : craters >= 2
            ? 'Dunia Bekas Tumbukan'
            : 'Dunia Muda Berkembang';

  // Indeks tektonik & geologi (fitur #21)
  const tectonicScore = Math.min(
    100,
    Math.round((hasVolcano ? 68 : 22) + craters * 11 + Math.abs(e.temperature - 18) * 0.6),
  );
  const tectonicLevel: LivingPlanetSummary['tectonicLevel'] =
    tectonicScore >= 65 ? 'Gejolak' : tectonicScore >= 38 ? 'Aktif' : 'Tenang';

  // Label iklim, laut, dan atmosfer ramah pemain
  const climateLabel = temp < 4 ? 'Dingin Beku' : temp < 12 ? 'Sejuk' : temp <= 27 ? 'Seimbang' : temp <= 35 ? 'Hangat' : 'Panas Ekstrem';
  const oceanLabel = civ.lakeFrozen ? 'Membeku' : flooded >= 4 ? 'Pasang Tinggi' : e.water < 20 ? 'Menyusut' : 'Normal';
  const atmosphereLabel = co2 > 620 ? 'Berat (Emisi Tinggi)' : co2 > 430 ? 'Menghangat' : e.oxygen >= 42 ? 'Segar & Kaya O₂' : 'Tipis';

  // Evolusi & Seleksi Alam (fitur #81, #85, #101)
  const speciesCount = planet.fauna?.discovered.length ?? 0;
  const citizens = civ.citizens.length;
  const evolutionStage =
    citizens >= 16 && civ.era === 'medieval'
      ? 'Peradaban Menengah'
      : citizens >= 8
        ? 'Komunitas Berkembang'
        : speciesCount >= 3 || planet.ecosystem.wildlife >= 25
          ? 'Fauna Beragam'
          : planet.ecosystem.vegetation >= 22
            ? 'Kolonisasi Flora'
            : 'Kehidupan Awal';

  const adaptationNote =
    temp > 30
      ? 'Spesies beradaptasi tahan panas & hemat air.'
      : temp < 8
        ? 'Spesies mengembangkan lapisan penahan dingin.'
        : e.oxygen >= 45
          ? 'Oksigen tinggi memicu pertumbuhan satwa lebih sehat.'
          : 'Kehidupan beradaptasi perlahan menjaga kestabilan awal.';

  // Skor Ketahanan Planet (fitur #189)
  const stability = eq?.ecosystemStability ?? e.stability;
  const harmony = civ.meta?.harmonyScore ?? Math.round(stability);
  const survivalScore = Math.max(0, Math.min(100, Math.round(stability * 0.5 + harmony * 0.3 + Math.min(100, civ.citizens.length * 4) * 0.2)));

  // Garis Waktu / Sejarah Planet ringkas (fitur #101, #140, #194)
  const events: EvolutionEvent[] = [
    { myr: 0, kind: 'geology', text: `Planet terbentuk (${personality}).` },
  ];
  if (planet.ecosystem.vegetation >= 18) {
    events.push({ myr: Math.max(0.5, Number((myr * 0.28).toFixed(1))), kind: 'evolution', text: 'Tumbuhan pertama meluas di daratan.' });
  }
  if (speciesCount > 0) {
    events.push({ myr: Math.max(1.0, Number((myr * 0.45).toFixed(1))), kind: 'evolution', text: `${speciesCount} spesies beradaptasi di ekosistem.` });
  }
  if (craters > 0) {
    events.push({ myr: Math.max(1.2, Number((myr * 0.68).toFixed(1))), kind: 'disaster', text: `${craters} kawah meteor tercatat di permukaan.` });
  }
  if (flooded > 0) {
    events.push({ myr: Math.max(1.5, Number((myr * 0.78).toFixed(1))), kind: 'climate', text: `${flooded} wilayah pesisir tergenang kenaikan laut.` });
  }
  if (civ.era === 'medieval') {
    events.push({ myr: Math.max(2.0, Number((myr * 0.92).toFixed(1))), kind: 'civilization', text: 'Warga memasuki Zaman Pertengahan.' });
  } else {
    events.push({ myr, kind: 'civilization', text: `${citizens} Warga membangun permukiman awal.` });
  }

  return {
    personality,
    geologicalAgeMyr: myr,
    tectonicLevel,
    tectonicScore,
    climateLabel,
    oceanLabel,
    atmosphereLabel,
    evolutionStage,
    adaptationNote,
    survivalScore,
    events: events.slice(-5),
  };
}

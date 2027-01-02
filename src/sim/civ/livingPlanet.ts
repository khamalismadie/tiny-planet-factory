import type { PlanetState } from '../types';

export interface EvolutionEvent {
  myr: number;
  kind: 'geology' | 'climate' | 'evolution' | 'disaster' | 'civilization';
  text: string;
}

export interface EvolutionBranch {
  node: string;
  parent: string;
  trait: string;
}

export interface PlanetaryPhysicsProfile {
  radiusKm: number;
  gravityMs2: number;
  coreState: 'Inti Panas Aktif' | 'Inti Stabil' | 'Inti Mendingin';
  magneticFieldPct: number;
  magneticShielding: 'Kuat' | 'Sedang' | 'Lemah';
  pressureAtm: number;
  escapeRisk: 'Rendah' | 'Sedang' | 'Tinggi';
  gases: { n2Pct: number; o2Pct: number; co2Pct: number };
  skyTone: string;
  auroraPct: number;
  salinityPpt: number;
  oceanPh: number;
  dissolvedO2Pct: number;
  biodiversityScore: number;
  evolutionTree: EvolutionBranch[];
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
  physics: PlanetaryPhysicsProfile;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function seededUnit(seed: number, salt: number): number {
  let h = (Math.imul(seed ^ 0x9e3779b1, 0x85ebca6b) ^ Math.imul(salt + 17, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Mengubah metrik mentah simulasi menjadi identitas Planet Hidup, profil fisika/atmosfer/laut,
 * pohon evolusi, dan garis waktu sejarah (zero AI eksternal, deterministik murni).
 */
export function buildLivingPlanetSummary(planet: PlanetState): LivingPlanetSummary {
  const e = planet.environment;
  const civ = planet.civ;
  const eq = civ.equilibrium;
  const myr = Math.max(0.1, Number((planet.tick * 0.45).toFixed(1)));

  const co2 = eq?.co2Ppm ?? 14;
  const temp = eq?.globalTempC ?? e.temperature;
  const craters = eq?.craterCells ?? civ.craterCellIds?.length ?? 0;
  const flooded = eq?.floodedCells ?? 0;
  const hasVolcano = planet.planetId === 'inferna' || planet.eco.volcano.heat > 25;

  // Identitas / kepribadian planet (#2)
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

  // Indeks tektonik & geologi (#21, #37)
  const tectonicScore = Math.min(
    100,
    Math.round((hasVolcano ? 68 : 22) + craters * 11 + Math.abs(e.temperature - 18) * 0.6),
  );
  const tectonicLevel: LivingPlanetSummary['tectonicLevel'] =
    tectonicScore >= 65 ? 'Gejolak' : tectonicScore >= 38 ? 'Aktif' : 'Tenang';

  // Label iklim, laut, dan atmosfer ramah pemain
  const climateLabel = temp < 4 ? 'Dingin Beku' : temp < 12 ? 'Sejuk' : temp <= 27 ? 'Seimbang' : temp <= 35 ? 'Hangat' : 'Panas Ekstrem';
  const oceanLabel = civ.lakeFrozen ? 'Membeku' : flooded >= 4 ? 'Pasang Tinggi' : e.water < 20 ? 'Menyusut' : 'Normal';
  const atmosphereLabel = co2 > 45 ? 'Berat (Emisi Tinggi)' : co2 > 28 ? 'Menghangat' : e.oxygen >= 42 ? 'Segar & Kaya O₂' : 'Tipis';

  // Fisika planet, inti, dan magnetosfer (#3, #4, #36, #45)
  const sizeBase =
    planet.planetId === 'aquaria' ? 6720
      : planet.planetId === 'glaciere' ? 5650
        : planet.planetId === 'inferna' ? 6100
          : planet.planetId === 'dune' ? 5920
            : 6371;
  const radiusKm = Math.round(sizeBase * (0.9 + seededUnit(planet.seed, 1) * 0.2));
  const densityRatio = hasVolcano ? 1.06 : planet.planetId === 'glaciere' ? 0.89 : 1.0;
  const gravityMs2 = Number(((radiusKm / 6371) * densityRatio * 9.81).toFixed(2));
  const coreState: PlanetaryPhysicsProfile['coreState'] =
    tectonicScore >= 60 ? 'Inti Panas Aktif' : tectonicScore >= 30 ? 'Inti Stabil' : 'Inti Mendingin';
  const ageCooling = clamp(1 - myr * 0.004, 0.45, 1.0);
  const magneticFieldPct = Math.round(clamp((42 + tectonicScore * 0.55) * ageCooling, 18, 98));
  const magneticShielding: PlanetaryPhysicsProfile['magneticShielding'] =
    magneticFieldPct >= 65 ? 'Kuat' : magneticFieldPct >= 40 ? 'Sedang' : 'Lemah';

  // Mixer gas atmosfer, tekanan, risiko escape, warna langit & aurora (#41, #42, #44, #53, #58)
  const o2Pct = Number(clamp(4 + e.oxygen * 0.28, 1, 34).toFixed(1));
  const co2Pct = Number(clamp(0.04 + co2 * 0.09, 0.04, 14).toFixed(2));
  const n2Pct = Number(clamp(100 - o2Pct - co2Pct, 40, 96).toFixed(1));
  const pressureAtm = Number(clamp((0.45 + (e.oxygen + e.humidity) * 0.006 + co2 * 0.008) * (gravityMs2 / 9.81), 0.22, 2.8).toFixed(2));
  const escapeRisk: PlanetaryPhysicsProfile['escapeRisk'] =
    magneticFieldPct < 38 || (gravityMs2 < 7.8 && temp > 28) ? 'Tinggi' : magneticFieldPct < 58 ? 'Sedang' : 'Rendah';
  const skyTone =
    hasVolcano && co2 > 30 ? 'Jingga Vulkanik'
      : co2 > 42 ? 'Kuning Kabut'
        : planet.planetId === 'glaciere' || temp < 4 ? 'Biru Pucat Es'
          : e.oxygen >= 38 ? 'Biru Cerah'
            : 'Biru Tipis';
  const auroraPct = Math.round(clamp(magneticFieldPct * (temp < 10 ? 0.9 : 0.55), 10, 96));

  // Kimia laut (#67)
  const salinityPpt = Number(clamp(28 + (temp - 15) * 0.25 + (1 - e.water / 100) * 6, 18, 48).toFixed(1));
  const oceanPh = Number(clamp(8.2 - Math.max(0, co2 - 14) * 0.018, 6.4, 8.5).toFixed(2));
  const dissolvedO2Pct = Math.round(clamp(e.oxygen * 0.85 + Math.max(0, 22 - temp) * 0.9, 15, 100));

  // Evolusi, Biodiversitas & Pohon Evolusi (#81, #85, #100, #101)
  const speciesList = planet.fauna?.discovered ?? [];
  const speciesCount = speciesList.length;
  const citizens = civ.citizens.length;
  const biodiversityScore = Math.round(
    clamp(e.biodiversity * 0.45 + speciesCount * 8 + planet.ecosystem.vegetation * 0.25, 0, 100),
  );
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

  const evolutionTree: EvolutionBranch[] = [
    { node: 'Mikroba Awal', parent: 'Inti Laut', trait: 'Metabolisme dasar' },
  ];
  const hasFlora = planet.ecosystem.vegetation >= 15 || e.oxygen >= 12;
  if (hasFlora) {
    evolutionTree.push({ node: 'Flora Darat', parent: 'Mikroba Awal', trait: 'Fotosintesis & penghasil O₂' });
  }
  const floraParent = hasFlora ? 'Flora Darat' : 'Mikroba Awal';
  const traitTag = temp > 30 ? 'Tahan panas' : temp < 8 ? 'Bulu tebal' : e.oxygen >= 45 ? 'Energi tinggi' : 'Adaptif';
  for (const sp of speciesList.slice(0, 3)) {
    evolutionTree.push({ node: sp, parent: floraParent, trait: traitTag });
  }
  if (citizens > 0) {
    evolutionTree.push({
      node: civ.era === 'medieval' ? 'Warga Pertengahan' : 'Warga Batu',
      parent: speciesList[0] ?? floraParent,
      trait: 'Alat & permukiman',
    });
  }

  // Skor Ketahanan Planet (#189)
  const stability = eq?.ecosystemStability ?? e.stability;
  const harmony = civ.meta?.harmonyScore ?? Math.round(stability);
  const survivalScore = Math.max(0, Math.min(100, Math.round(stability * 0.5 + harmony * 0.3 + Math.min(100, citizens * 4) * 0.2)));

  // Garis Waktu / Sejarah Planet ringkas (#101, #140, #194)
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
    physics: {
      radiusKm,
      gravityMs2,
      coreState,
      magneticFieldPct,
      magneticShielding,
      pressureAtm,
      escapeRisk,
      gases: { n2Pct, o2Pct, co2Pct },
      skyTone,
      auroraPct,
      salinityPpt,
      oceanPh,
      dissolvedO2Pct,
      biodiversityScore,
      evolutionTree,
    },
  };
}

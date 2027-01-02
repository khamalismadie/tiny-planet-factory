import type { BuildingType, CivEra, PowerId, SeasonId, TechId, ZoneKind } from '../sim/civ/types';

export interface BuildingDef {
  type: BuildingType;
  label: string;
  shortDesc: string;
  era: CivEra;
  techRequired?: TechId;
  cost: { wood?: number; stone?: number; planks?: number; bricks?: number };
  workSlots: number;
  housing?: number;
  waterCapBonus?: number;
  buildableByPlayer: boolean;
  spacingRadius: number;
  color: number;
  accentColor: number;
  roofColor: number;
}

export const BUILDING_DEFS: Record<BuildingType, BuildingDef> = {
  town_hall: {
    type: 'town_hall',
    label: 'Balai Awal',
    shortDesc: 'Pusat peradaban & tempat simpan dasar.',
    era: 'stone',
    cost: {},
    workSlots: 1,
    housing: 4,
    waterCapBonus: 45,
    buildableByPlayer: false,
    spacingRadius: 0.11,
    color: 0xd8c39d,
    accentColor: 0xe6b450,
    roofColor: 0xb85f3c,
  },
  hut: {
    type: 'hut',
    label: 'Gubuk Warga',
    shortDesc: 'Dibangun otomatis oleh warga dekat kerja.',
    era: 'stone',
    cost: { wood: 8 },
    workSlots: 0,
    housing: 3,
    buildableByPlayer: false,
    spacingRadius: 0.065,
    color: 0xc29e74,
    accentColor: 0x8d6741,
    roofColor: 0xdcb466,
  },
  house: {
    type: 'house',
    label: 'Rumah Bata',
    shortDesc: 'Hunian tingkat lanjut otomatis warga.',
    era: 'medieval',
    cost: { wood: 6, planks: 4, bricks: 4 },
    workSlots: 0,
    housing: 6,
    buildableByPlayer: false,
    spacingRadius: 0.07,
    color: 0xe8dcc4,
    accentColor: 0x7b6a58,
    roofColor: 0xc45c3c,
  },
  well: {
    type: 'well',
    label: 'Sumur',
    shortDesc: 'Air tanah stabil; kebal beku musim dingin.',
    era: 'stone',
    cost: { stone: 8, wood: 4 },
    workSlots: 1,
    waterCapBonus: 20,
    buildableByPlayer: true,
    spacingRadius: 0.065,
    color: 0x9aa3ab,
    accentColor: 0x4ca9d8,
    roofColor: 0x9b6b42,
  },
  pump: {
    type: 'pump',
    label: 'Pompa Air',
    shortDesc: 'Debit air besar; berhenti saat danau beku.',
    era: 'stone',
    techRequired: 'waterworks',
    cost: { wood: 10, stone: 8 },
    workSlots: 2,
    waterCapBonus: 15,
    buildableByPlayer: true,
    spacingRadius: 0.075,
    color: 0x6f96aa,
    accentColor: 0x45b8e8,
    roofColor: 0x4f687a,
  },
  reservoir: {
    type: 'reservoir',
    label: 'Waduk',
    shortDesc: 'Penyangga +90 air untuk bertahan musim dingin.',
    era: 'stone',
    techRequired: 'waterworks',
    cost: { stone: 14, wood: 6 },
    workSlots: 0,
    waterCapBonus: 90,
    buildableByPlayer: true,
    spacingRadius: 0.09,
    color: 0x8ea4b2,
    accentColor: 0x3ba8dc,
    roofColor: 0x62b8e2,
  },
  fishing_hut: {
    type: 'fishing_hut',
    label: 'Pondok Ikan',
    shortDesc: 'Pangan cepat; berlebih menguras satwa air.',
    era: 'stone',
    cost: { wood: 10 },
    workSlots: 2,
    buildableByPlayer: true,
    spacingRadius: 0.075,
    color: 0xb08b5c,
    accentColor: 0x52b6dc,
    roofColor: 0x8c6844,
  },
  hunting_lodge: {
    type: 'hunting_lodge',
    label: 'Pondok Buru',
    shortDesc: 'Hasil pangan & kulit; kuras satwa jika rapat.',
    era: 'stone',
    cost: { wood: 10, stone: 4 },
    workSlots: 2,
    buildableByPlayer: true,
    spacingRadius: 0.075,
    color: 0x9b744a,
    accentColor: 0xc26e44,
    roofColor: 0x6d5036,
  },
  forester: {
    type: 'forester',
    label: 'Pondok Rimba',
    shortDesc: 'Memulihkan hutan & memasok kayu berkelanjutan.',
    era: 'stone',
    cost: { wood: 8 },
    workSlots: 2,
    buildableByPlayer: true,
    spacingRadius: 0.075,
    color: 0x7b9a58,
    accentColor: 0x4b9244,
    roofColor: 0x5b7c3e,
  },
  herb_hut: {
    type: 'herb_hut',
    label: 'Pondok Obat',
    shortDesc: 'Meracik obat & menekan penularan wabah.',
    era: 'stone',
    techRequired: 'medicine',
    cost: { wood: 10, stone: 4 },
    workSlots: 1,
    buildableByPlayer: true,
    spacingRadius: 0.07,
    color: 0xd8d0be,
    accentColor: 0x44b888,
    roofColor: 0x5b9668,
  },
  cemetery: {
    type: 'cemetery',
    label: 'Pemakaman',
    shortDesc: 'Mengubur jenazah; cegah wabah miasma.',
    era: 'stone',
    cost: { stone: 10, wood: 4 },
    workSlots: 1,
    buildableByPlayer: true,
    spacingRadius: 0.08,
    color: 0x7a8086,
    accentColor: 0x56645e,
    roofColor: 0x525a62,
  },
  temple: {
    type: 'temple',
    label: 'Kuil',
    shortDesc: 'Menaikkan Iman & laju Poin Cipta.',
    era: 'stone',
    cost: { stone: 12, wood: 8 },
    workSlots: 2,
    buildableByPlayer: true,
    spacingRadius: 0.095,
    color: 0xeee2c6,
    accentColor: 0xf4c24e,
    roofColor: 0xc2923c,
  },
  warehouse: {
    type: 'warehouse',
    label: 'Gudang',
    shortDesc: 'Menyimpan bahan lokal & kurangi jalan warga.',
    era: 'medieval',
    techRequired: 'logistics',
    cost: { wood: 12, stone: 8 },
    workSlots: 1,
    buildableByPlayer: true,
    spacingRadius: 0.085,
    color: 0xb68d5d,
    accentColor: 0x7d6044,
    roofColor: 0x8e5638,
  },
  courier_post: {
    type: 'courier_post',
    label: 'Pos Kurir',
    shortDesc: 'Angkut output Papan/Bata ke proyek bangun.',
    era: 'medieval',
    techRequired: 'logistics',
    cost: { wood: 10, stone: 6 },
    workSlots: 2,
    buildableByPlayer: true,
    spacingRadius: 0.07,
    color: 0xd0a86e,
    accentColor: 0x4b94c4,
    roofColor: 0x3b6c94,
  },
  sawmill: {
    type: 'sawmill',
    label: 'Penggergajian',
    shortDesc: 'Mengolah Kayu menjadi Papan (butuh Kurir).',
    era: 'medieval',
    techRequired: 'forestry',
    cost: { wood: 12, stone: 6 },
    workSlots: 2,
    buildableByPlayer: true,
    spacingRadius: 0.085,
    color: 0xb88652,
    accentColor: 0x8f5b34,
    roofColor: 0x7a5030,
  },
  brickworks: {
    type: 'brickworks',
    label: 'Pabrik Bata',
    shortDesc: 'Mengolah Batu menjadi Bata (butuh Kurir).',
    era: 'medieval',
    techRequired: 'masonry',
    cost: { stone: 14, wood: 8 },
    workSlots: 2,
    buildableByPlayer: true,
    spacingRadius: 0.085,
    color: 0xb06a52,
    accentColor: 0xe68a44,
    roofColor: 0x8a4636,
  },
  guard_tower: {
    type: 'guard_tower',
    label: 'Menara Jaga',
    shortDesc: 'Lindungi warga dari satwa buas & pembangkang.',
    era: 'medieval',
    techRequired: 'defense',
    cost: { stone: 12, wood: 8 },
    workSlots: 2,
    buildableByPlayer: true,
    spacingRadius: 0.07,
    color: 0x8d9298,
    accentColor: 0x566070,
    roofColor: 0xb8483c,
  },
};

export const BUILDABLE_ORDER: BuildingType[] = [
  'well',
  'forester',
  'fishing_hut',
  'hunting_lodge',
  'cemetery',
  'temple',
  'pump',
  'reservoir',
  'herb_hut',
  'warehouse',
  'courier_post',
  'sawmill',
  'brickworks',
  'guard_tower',
];

export interface PowerDef {
  id: PowerId;
  label: string;
  kind: 'benevolent' | 'wrath';
  cost: number;
  shortDesc: string;
  color: number;
}

export const POWER_DEFS: Record<PowerId, PowerDef> = {
  rejuvenate: {
    id: 'rejuvenate',
    label: 'Pulihkan Alam',
    kind: 'benevolent',
    cost: 16,
    shortDesc: 'Pulihkan hutan, satwa, dan tanah di sekitar titik.',
    color: 0x4fd18a,
  },
  rain: {
    id: 'rain',
    label: 'Turunkan Hujan',
    kind: 'benevolent',
    cost: 12,
    shortDesc: 'Padamkan api & isi waduk (+28 air).',
    color: 0x4fb4ee,
  },
  telekinesis: {
    id: 'telekinesis',
    label: 'Pindah Cepat',
    kind: 'benevolent',
    cost: 10,
    shortDesc: 'Percepat konstruksi prioritas & kosongkan buffer kurir.',
    color: 0xe6be54,
  },
  sacrifice: {
    id: 'sacrifice',
    label: 'Korban Jiwa',
    kind: 'wrath',
    cost: 0,
    shortDesc: 'Tukar 1 warga sakit/tua jadi +26 Poin Cipta (+Takut).',
    color: 0xd96452,
  },
  lightning: {
    id: 'lightning',
    label: 'Petir',
    kind: 'wrath',
    cost: 14,
    shortDesc: 'Sambar ancaman satwa buas/pembangkang (+Takut).',
    color: 0xffb347,
  },
};

export const POWER_ORDER: PowerId[] = ['rejuvenate', 'rain', 'telekinesis', 'lightning', 'sacrifice'];

export interface ZoneDef {
  kind: ZoneKind;
  label: string;
  radius: number;
  shortDesc: string;
  color: number;
}

export const ZONE_DEFS: Record<ZoneKind, ZoneDef> = {
  holy: {
    kind: 'holy',
    label: 'Tanah Suci',
    radius: 0.28,
    shortDesc: 'Memadatkan rumah warga & jaga jarak komuter pendek.',
    color: 0xffcf54,
  },
  preserve: {
    kind: 'preserve',
    label: 'Koridor Hutan',
    radius: 0.24,
    shortDesc: 'Lindungi pohon/satwa dari perluasan rumah liar.',
    color: 0x4fd1a5,
  },
};

export const ZONE_ORDER: ZoneKind[] = ['holy', 'preserve'];

export interface TechDef {
  id: TechId;
  label: string;
  era: CivEra;
  costFood: number;
  costStone: number;
  costWood: number;
  shortDesc: string;
}

export const TECH_DEFS: Record<TechId, TechDef> = {
  waterworks: {
    id: 'waterworks',
    label: 'Saluran Air',
    era: 'stone',
    costWood: 16,
    costStone: 14,
    costFood: 10,
    shortDesc: 'Membuka Pompa Air & Waduk penyangga musim dingin.',
  },
  forestry: {
    id: 'forestry',
    label: 'Tata Rimba',
    era: 'stone',
    costWood: 18,
    costStone: 8,
    costFood: 10,
    shortDesc: 'Membuka Penggergajian (Papan) & bonus +25% regenerasi hutan.',
  },
  medicine: {
    id: 'medicine',
    label: 'Ilmu Obat',
    era: 'stone',
    costWood: 14,
    costStone: 8,
    costFood: 16,
    shortDesc: 'Membuka Pondok Obat untuk menekan wabah miasma.',
  },
  masonry: {
    id: 'masonry',
    label: 'Seni Batu',
    era: 'medieval',
    costWood: 14,
    costStone: 24,
    costFood: 12,
    shortDesc: 'Membuka Pabrik Bata & naik ke Zaman Pertengahan.',
  },
  logistics: {
    id: 'logistics',
    label: 'Pos Kurir',
    era: 'medieval',
    costWood: 20,
    costStone: 16,
    costFood: 14,
    shortDesc: 'Membuka Gudang & Pos Kurir pengurai macet material.',
  },
  defense: {
    id: 'defense',
    label: 'Benteng Jaga',
    era: 'medieval',
    costWood: 18,
    costStone: 22,
    costFood: 12,
    shortDesc: 'Membuka Menara Jaga melawan satwa buas & pembangkang.',
  },
};

export const TECH_ORDER: TechId[] = ['waterworks', 'forestry', 'medicine', 'masonry', 'logistics', 'defense'];

export const SEASON_LABELS: Record<SeasonId, string> = {
  spring: 'Semi',
  summer: 'Panas',
  autumn: 'Gugur',
  winter: 'Dingin',
};

export const ERA_LABELS: Record<CivEra, string> = {
  stone: 'Zaman Batu',
  medieval: 'Zaman Pertengahan',
};

export const SEASON_DURATION_TICKS = 18;

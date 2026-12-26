import { generateProceduralVegetation, mountainCanopyFactor } from '../src/render/vegetationDistribution';
import { normalizeTerrainForRender } from '../src/render/terrain';
import type { Environment } from '../src/sim/types';

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(`FAIL: ${message}`);
}

const env: Environment = {
  temperature: 22, water: 58, humidity: 62, oxygen: 45,
  fertility: 68, biodiversity: 40, energy: 55, stability: 72,
};
const terrain = normalizeTerrainForRender({ amplitude: 24, frequency: 0.08, ridge: 0.6, seaLevel: 14 });
const shelteredCanopy = mountainCanopyFactor(0.3, 0.08);
const exposedRidgeCanopy = mountainCanopyFactor(0.7, 0.42);
assert(shelteredCanopy > exposedRidgeCanopy, 'lereng tinggi dan punggung gunung harus mengurangi kepadatan kanopi');
assert(shelteredCanopy <= 1 && exposedRidgeCanopy >= 0.1, 'faktor perlindungan siluet harus tetap bounded');
const a = generateProceduralVegetation(1337, 'terra', env, terrain);
const b = generateProceduralVegetation(1337, 'terra', env, terrain);
assert(JSON.stringify(a) === JSON.stringify(b), 'vegetation harus deterministik');
assert(a.length > 0 && a.length <= 60, 'jumlah flora harus bounded dan non-empty');
assert(a.every((item) => ['tree', 'bush', 'grass', 'flower'].includes(item.type)), 'hanya flora dekoratif yang boleh dibuat');
assert(new Set(a.map((item) => item.id)).size === a.length, 'ID flora harus unik');
assert(a.every((item) => Math.abs(Math.hypot(...item.dir) - 1) < 1e-6), 'arah flora harus unit vector');
const trees = a.filter((item) => item.type === 'tree');
assert(trees.length > 0, 'temperate fertile planet harus memiliki grove pohon');
assert(trees.every((item) => item.scale >= 0.78 && item.scale <= 1.24), 'variasi ukuran pohon harus tetap dalam batas aman');
assert(new Set(trees.map((item) => item.scale)).size > 1, 'ukuran pohon dalam grove harus bervariasi');
const dry = generateProceduralVegetation(1337, 'dune', { ...env, humidity: 12, water: 8 }, terrain);
assert(dry.filter((item) => item.type === 'tree').length <= 4, 'planet kering harus membatasi pohon');
const differentPlanet = generateProceduralVegetation(1337, 'sakura', env, terrain);
assert(JSON.stringify(a) !== JSON.stringify(differentPlanet), 'planet berbeda harus menghasilkan distribusi berbeda');
const differentSeed = generateProceduralVegetation(1338, 'terra', env, terrain);
assert(JSON.stringify(a) !== JSON.stringify(differentSeed), 'seed berbeda harus menghasilkan distribusi berbeda');
const ruggedTerrain = normalizeTerrainForRender({ amplitude: 34, frequency: 0.12, ridge: 0.9, seaLevel: 20 });
const differentTerrain = generateProceduralVegetation(1337, 'terra', env, ruggedTerrain);
assert(JSON.stringify(a) !== JSON.stringify(differentTerrain), 'konfigurasi terrain berbeda harus memengaruhi distribusi flora');
const frozen = generateProceduralVegetation(1337, 'glaciere', { ...env, temperature: -28, humidity: 35, water: 30 }, terrain);
assert(frozen.every((item) => item.type !== 'tree'), 'iklim ekstrem beku tidak boleh menumbuhkan pohon');
const coldClimate = generateProceduralVegetation(1337, 'terra', { ...env, temperature: -28 }, terrain);
assert(coldClimate.filter((item) => item.type === 'tree').length < a.filter((item) => item.type === 'tree').length,
  'penurunan suhu harus mengurangi populasi pohon');
const barren = generateProceduralVegetation(1337, 'terra', { ...env, humidity: 0, water: 0, fertility: 0 }, terrain);
assert(barren.filter((item) => item.type === 'flower').length === 0, 'tanah tanpa kesuburan tidak boleh menumbuhkan bunga');
console.log(JSON.stringify({ count: a.length, types: Object.fromEntries(['tree', 'bush', 'grass', 'flower'].map((type) => [type, a.filter((item) => item.type === type).length])), dryCount: dry.length }));
console.log('PASS: vegetation distribution');

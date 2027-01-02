import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlanet } from '../src/sim/engine';
import { buildLivingPlanetSummary } from '../src/sim/civ/livingPlanet';
import {
  chunkSeedHash,
  cubeFaceToDir,
  cubeToSpherePoint,
  isOccludedByHorizon,
  smoothLodScale,
  SphericalQuadtreeLOD,
  streamingTierForDistance,
  terrainSkirtDepth,
} from '../src/sim/civ/lod';

test('cubeToSpherePoint projects onto unit sphere with consistent magnitude', () => {
  const samples = [
    cubeToSpherePoint(1, 0, 0),
    cubeToSpherePoint(1, 1, 1),
    cubeToSpherePoint(-1, 0.5, -0.3),
    cubeToSpherePoint(0.25, -1, 0.75),
  ];
  for (const [x, y, z] of samples) {
    assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-6);
  }
});

test('cubeFaceToDir covers all 6 cube faces with unit normals', () => {
  for (let f = 0; f < 6; f++) {
    const dir = cubeFaceToDir(f as 0 | 1 | 2 | 3 | 4 | 5, 0, 0);
    assert.ok(Math.abs(Math.hypot(dir[0], dir[1], dir[2]) - 1) < 1e-6);
  }
  const px = cubeFaceToDir(0, 0, 0);
  const nx = cubeFaceToDir(1, 0, 0);
  assert.ok(px[0] > 0.99 && nx[0] < -0.99);
});

test('isOccludedByHorizon keeps front facing visible and culls back hemisphere', () => {
  const camDir: [number, number, number] = [0, 0, 1];
  assert.equal(isOccludedByHorizon(camDir, 4.5, [0, 0, 1], 1.08, 0.08), false);
  assert.equal(isOccludedByHorizon(camDir, 4.5, [0, 0, -1], 1.08, 0.08), true);
  // Very close camera skips aggressive occlusion
  assert.equal(isOccludedByHorizon(camDir, 1.08, [0, 0, -1], 1.08, 0.08), false);
});

test('smoothLodScale fades monotonically from 1 (near) to 0 (far)', () => {
  assert.equal(smoothLodScale(4.0, 6.0, 9.0), 1);
  assert.equal(smoothLodScale(10.0, 6.0, 9.0), 0);
  const mid1 = smoothLodScale(7.0, 6.0, 9.0);
  const mid2 = smoothLodScale(8.0, 6.0, 9.0);
  assert.ok(mid1 < 1 && mid1 > mid2 && mid2 > 0);
});

test('terrainSkirtDepth equals 2% of chunkSize and streaming tiers order correctly', () => {
  assert.ok(Math.abs(terrainSkirtDepth(2.0) - 0.04) < 1e-9);
  assert.equal(streamingTierForDistance(2.0, 1), 'micro');
  assert.equal(streamingTierForDistance(3.0, 1), 'city');
  assert.equal(streamingTierForDistance(4.2, 1), 'macro');
  assert.equal(streamingTierForDistance(6.0, 1), 'orbit');
});

test('chunkSeedHash is deterministic across calls and sensitive to coordinates', () => {
  const a = chunkSeedHash(42, 0, 2, 1, 3);
  const b = chunkSeedHash(42, 0, 2, 1, 3);
  const c = chunkSeedHash(42, 0, 2, 2, 3);
  const d = chunkSeedHash(99, 0, 2, 1, 3);
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.notEqual(a, d);
});

test('SphericalQuadtreeLOD pools nodes without leaks across zoom-in and zoom-out', () => {
  const lod = new SphericalQuadtreeLOD(42);
  const initialFree = lod.snapshot().pooledFree;
  assert.equal(initialFree, 114); // 120 capacity - 6 roots

  // Zoom in close to +Z face to trigger subdivision
  const near = lod.update([0, 0, 1.8], 3, 1.08);
  assert.ok(near.visibleLeaves > 6);
  assert.ok(near.pooledFree < initialFree);
  assert.ok(near.culledNodes >= 1);

  // Pull far away and look from opposite side to trigger full merge
  const far = lod.update([0, 0, -10], 3, 1.08);
  assert.equal(far.tier, 'orbit');
  assert.equal(far.pooledFree, initialFree);
  assert.equal(far.maxActiveLod, 0);

  // Reset restores exact deterministic seed state
  lod.reset(42);
  assert.equal(lod.snapshot().pooledFree, initialFree);
});

test('buildLivingPlanetSummary returns bounded scores, physics profile, and readable Indonesian labels', () => {
  const planet = createPlanet(42, 'Terra', 'terra');
  const summary = buildLivingPlanetSummary(planet);
  assert.ok(summary.personality.length > 0);
  assert.ok(summary.tectonicScore >= 0 && summary.tectonicScore <= 100);
  assert.ok(summary.survivalScore >= 0 && summary.survivalScore <= 100);
  assert.ok(summary.events.length >= 1 && summary.events.length <= 5);
  assert.equal(typeof summary.climateLabel, 'string');
  assert.equal(typeof summary.oceanLabel, 'string');
  assert.equal(typeof summary.atmosphereLabel, 'string');
  assert.equal(typeof summary.evolutionStage, 'string');

  const p = summary.physics;
  assert.ok(p.gravityMs2 > 4 && p.gravityMs2 < 20);
  assert.ok(p.magneticFieldPct >= 0 && p.magneticFieldPct <= 100);
  assert.ok(p.pressureAtm > 0);
  const gasSum = p.gases.n2Pct + p.gases.o2Pct + p.gases.co2Pct;
  assert.ok(Math.abs(gasSum - 100) < 0.5, `gasSum=${gasSum}`);
  assert.ok(p.oceanPh >= 6 && p.oceanPh <= 9);
  assert.ok(p.biodiversityScore >= 0 && p.biodiversityScore <= 100);
  assert.ok(p.evolutionTree.length >= 1);

  const inferna = buildLivingPlanetSummary(createPlanet(7, 'Inferna', 'inferna'));
  assert.equal(inferna.personality, 'Dunia Vulkanik Muda');
  assert.ok(inferna.physics.gravityMs2 > 0);
});

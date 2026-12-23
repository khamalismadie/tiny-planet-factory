# Terrain Foundation — Tiny Planet Factory

## Goal

Move the planet surface from broad sinusoidal displacement toward a seeded, continuous miniature-world landscape. This is the first rendering milestone for the immersive-world direction.

## Current implementation

- The base surface remains an icosphere so existing spherical placement and hit testing continue to work.
- Terrain is sampled from normalized 3D directions, not UV coordinates. This avoids a longitude seam.
- A deterministic lattice hash feeds smooth 3D value noise.
- Three scales of noise form broad continental masses, medium landform variation, and small surface breakup.
- A ridge field is gated by a continental/mountain mask to produce connected highland character rather than uniform bumps.
- Terrain radius remains bounded around the configured sea-level radius and is normalized at the render boundary. Simulation terrain values and saved planet DNA are unchanged.
- Vertex color bands distinguish deep/shallow water, coast, lowland, vegetated land, upland rock, and cold alpine/snow regions.

## Rendering constraints

- No new mesh, material, draw call, texture, or render pass is introduced by this milestone.
- Existing PlanetMesh geometry buffers are updated in place.
- Existing prop placement continues to query terrainRadius() so props and wildlife use the same surface function.
- Quality tiers still control icosphere detail. Do not raise global detail until device captures show sufficient GPU headroom.

## Determinism and validation

scripts/terrain-render-check.ts verifies:
1. Terrain config normalization is idempotent.
2. Radius values remain finite and inside the camera-safe envelope across all planet configs and representative seeds.
3. Distinct seeds produce distinct terrain signatures.
4. Nearby direction samples produce continuous radius changes.

Run:

    npm run test:terrain
    npm run build

## Known limitations / next steps

This milestone improves the shape field and elevation color bands; it does not yet create separate ocean/lake meshes, true river networks, erosion simulation, or biome-aware vegetation clusters. Those are separate follow-up milestones and must share the same terrain sampling API.

Next:
- M1.2: screenshot review across all nine worlds and quality tiers.
- M1.3: coastline readability and waterline calibration.
- M2: terrain-aware mountain ranges, cliffs, and valleys.
- M3: biome composition and clustered vegetation.

# Terrain Foundation — Tiny Planet Factory

## Goal

Move the planet surface from broad sinusoidal displacement toward a seeded, continuous miniature-world landscape. This is the first rendering milestone for the immersive-world direction.

## Current implementation

- The base surface remains an icosphere so existing spherical placement and hit testing continue to work.
- Terrain is sampled from normalized 3D directions, not UV coordinates. This avoids a longitude seam.
- A deterministic lattice hash feeds smooth 3D value noise.
- Three scales of noise form broad continental masses, medium landform variation, and small surface breakup.
- Low-frequency domain warp breaks up overly regular landmass contours.
- Two overlapping ridged fields are gated by a continental/mountain mask to form connected mountain ranges.
- Narrow valley channels carve through selected highland regions while using the same direction-based sampler as the rest of the terrain.
- Vertex slope tint is derived from the dot product between the terrain normal and local radial direction; it must not use world-up, which creates an artificial latitude gradient.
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
5. Every representative seed has a minimum relief range so a world cannot silently collapse into a nearly flat sphere.

Run:

    npm run test:terrain
    npm run build

## Known limitations / next steps

This milestone improves the continuous surface shape and elevation color bands. The asset catalog separately contains 20 deterministic mountain prop silhouettes; these are landmark assets, not a substitute for continuous mountain ranges in the terrain mesh. This milestone does not yet create separate ocean/lake meshes, true river networks, erosion simulation, or biome-aware vegetation clusters. Those are separate follow-up milestones and must share the same terrain sampling API.

Next:
- M1.2: screenshot review across all nine worlds and quality tiers.
- M1.3: coastline readability and waterline calibration.
- M2.1: tune mountain prominence and valley readability from nine-planet screenshots.
- M2.2: add terrain-aware cliff/rock transitions and mountain foothills.
- M3: biome composition and clustered vegetation.

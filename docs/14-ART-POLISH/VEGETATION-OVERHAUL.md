# Phase 1 — Vegetation Overhaul

Status: **In progress — vegetation asset family and first render-only ecological distribution pass implemented; visual QA pending**

## Objective

Make vegetation read as distinct plant species instead of stacked geometric primitives. Prioritize silhouette, branching/frond structure, canopy grouping, and grounded composition. Keep the existing faceted miniature-diorama identity.

## Implementation record — 2026-12-22

The first tree pass is implemented in `src/render/assetGeometry.ts`:

- Oak: broad irregular crown clusters with visible trunk and lateral branches.
- Pine: central leader with four staggered conifer whorls and a restrained lower branch pair.
- Sakura: open branch structure with separate blossom clusters.
- `OBJECT_DEFS.tree.spacingRadius` increased from 0.014 to 0.035 because the measured new tree footprint is 0.0332; this prevents tree canopies from overlapping under the old spacing radius.

The change preserves the existing tree height target and 120–220 triangle budget. The deterministic CI suite (including `test:scale`) passes on the current branch. The strict `test:qa-load` hardware-performance gate is not part of GitHub-hosted CI; it remains required on representative hardware.


## Implementation record — 2026-12-23

A first procedural distribution pass is implemented in `src/render/vegetationDistribution.ts` and integrated through `GameScene.syncObjects`:

- Uses the same seeded terrain radius sampler as the planet renderer.
- Samples local slope from nearby directions and estimates elevation, latitude-adjusted temperature, and moisture.
- Places trees, bushes, grass, and flowers in deterministic clusters with planet-specific density caps.
- Applies climate suitability gates; dry planets sharply limit tree count, while colder and wetter worlds use different family limits.
- Decorative flora is renderer-only: it does not mutate `PlanetState`, saves, DNA, missions, or simulation ecology.
- Player-placed objects are passed to the renderer before decorative flora, preserving priority inside fixed-capacity batches.
- Distribution is cached by seed, planet, and coarse climate bands to avoid rebuilding every simulation tick.
- Added `test:vegetation` and included it in `test` / `test:ci`.

Validation is pending for the latest commits. This is a first-pass ecological placement model, not a scientific climate simulation. Water proximity is approximated through lowland moisture; true hydrology, coastlines, river networks, and explicit biome masks remain follow-up work.

A follow-up refinement now increases the lowland moisture contribution while reducing it across exposed highlands, tightens the upper tree-line suitability gate, and prevents grass placement on slopes where the moisture proxy indicates effectively barren ground. Regression checks cover frozen-world tree exclusion, temperature-driven tree reduction, and flower exclusion on infertile terrain.

The forest-composition pass now shapes the existing deterministic clusters into stronger groves with softer outer edges, reserves small deterministic clearing pockets, and favours sheltered foothills / moist low-to-mid elevations for trees. Exposed ridges transition toward lower vegetation. Tree scale varies per placement within a bounded range and tapers slightly near the upper tree line. This remains discrete instanced vegetation, not continuous canopy geometry or a hydrology simulation. The existing per-type batch capacities and player-object priority remain unchanged.


A treeline-to-alpine-meadow refinement now applies a smooth density falloff before the upper tree-line cutoff, reduces shrub likelihood in exposed highlands, and allows grass tufts on slightly steeper highland surfaces. These thresholds are renderer heuristics over the normalized terrain-elevation proxy; they are not calibrated real-world altitude bands. Capture review is still required to confirm that peaks remain visually unobstructed.


The mountain-silhouette protection pass now attenuates tall tree and shrub placement using a bounded canopy factor derived from normalized elevation and local slope. Sheltered lower terrain retains stronger canopy density, while exposed ridgelines are kept visually clearer; low grass remains available as a softer highland transition. This is a render-time composition heuristic, not a change to terrain geometry or simulated ecology. Automated monotonic/bounds checks were added; capture-based visual confirmation remains pending.

## Scope

Production builders in `src/render/assetGeometry.ts`:
- `tree`: Oak, Pine, Sakura.
- `bush`: Fern, Lavender, Cactus.
- `grass`: Meadow, Golden, Reed.
- `flower`: Sunflower, Tulip, Lotus.

Related integration:
- `PropRenderer` — batch consumption, deterministic placement, vegetation growth scaling.\n- `vegetationDistribution.ts` — render-only climate/elevation-aware clustered flora.
- `scripts/art-scale-check.ts` — height, footprint, triangles, facets, spacing, and variant determinism.
- `src/render/GalleryPreview.ts` — inspect isolated assets where supported.
- `docs/05-ENGINEERING-BLUEPRINT/ART-DIRECTION.md` and `ASSET-CATALOG.md` — existing contracts.

Do not modify simulation growth rules, environmental effects, save/DNA, or ecology in this phase. Render-only decorative flora may be composed into the existing batched renderer without becoming simulation objects. A footprint-driven `OBJECT_DEFS.tree.spacingRadius` adjustment is allowed only when the scale audit proves the new canopy exceeds the prior placement radius.

## Shared construction principles

1. Build a recognizable structural skeleton first.
2. Add 3–7 purposeful secondary masses or leaf clusters, only where the silhouette benefits.
3. Use controlled asymmetry from deterministic constants/hash values.
4. Keep a visible base/trunk/stem connection; do not let foliage appear disconnected.
5. Use facet color variation to show light and depth, not random noise.
6. Keep the existing asset height and footprint targets.
7. Keep geometry within existing triangle ranges.
8. Do not add wind sway in this phase; animation is a later phase requiring a measured batching-compatible design.

## Asset briefs and tasks

### VEG-01 — Oak

**Target read:** broadleaf tree with a visible trunk, branching structure, and irregular rounded crown.

- Replace a purely stacked three-lobed crown read with several overlapping but non-identical canopy clusters.
- Make the trunk taper subtly from base to crown.
- Add at least two visible branch directions connecting trunk to crown.
- Offset crown clusters horizontally and vertically; avoid a symmetric tiered wedding-cake silhouette.
- Keep dark foliage toward inner/underside regions and lighter facets on outward/upward faces.
- Preserve the Oak identity at gameplay zoom; do not make every leaf cluster individually tiny.

Acceptance:
- [ ] Crown is asymmetric but balanced from front/side/3-4.
- [ ] Trunk is visibly connected to crown.
- [ ] Canopy reads as broadleaf rather than three stacked spheres.
- [ ] Height/footprint/triangle gates pass unchanged.

### VEG-02 — Pine

**Target read:** conifer with a clear central leader and layered branch whorls.

- Keep a readable vertical leader/top.
- Make branch tiers vary in radius and vertical spacing.
- Use slightly irregular tier rotation and silhouette.
- Add a darker inner mass and lighter outer branch facets.
- Avoid a perfect stack of identical cones; each tier should feel like a branch whorl.
- Keep lower branches broad enough to establish conifer identity without hiding the trunk base.

Acceptance:
- [ ] Recognizable conifer silhouette from side and 3/4.
- [ ] Tier widths and spacing are not mechanically identical.
- [ ] Top is distinct and not blunt unless the variant brief calls for it.
- [ ] Existing geometry and scale gates pass.

### VEG-03 — Sakura

**Target read:** graceful branching tree with distinct blossom clusters.

- Expose more of the branching structure than Oak.
- Group blossom masses at branch ends rather than forming a continuous pink blob.
- Use a restrained three-value blossom palette from dark inner mass to light outer petals.
- Keep a readable trunk and branch silhouette against the crown.
- Avoid individual micro-petals that disappear at mobile scale.

Acceptance:
- [ ] Branches visibly support blossom clusters.
- [ ] Crown has gaps and varied cluster size.
- [ ] Pink mass remains legible at gameplay distance.
- [ ] Existing geometry and scale gates pass.

### VEG-04 — Fern

**Target read:** low radial plant with recognizable fronds.

- Use a central base with several elongated leaf/frond forms.
- Fronds should spread outward and upward with varied lengths and tilt.
- Build each frond from a central rib plus a small number of broad leaflets only if the triangle budget allows.
- Avoid a three-sphere bush silhouette.
- Keep the footprint compact enough for existing spacing.

Acceptance:
- [ ] Radial frond silhouette is visible at gameplay zoom.
- [ ] Fronds have directional structure rather than round blobs.
- [ ] Base contact is stable.
- [ ] Existing geometry and scale gates pass.

### VEG-05 — Lavender

**Target read:** clustered flowering stems with vertical purple flower spikes.

- Use multiple slender stems rising from one grounded base.
- Add narrow, elongated flower clusters/spikes rather than a spherical crown.
- Vary stem height and lean deterministically.
- Use dark stem/leaf values and restrained purple/lilac flower accents.
- Preserve enough mass to remain readable at small size.

Acceptance:
- [ ] Vertical flower-spike silhouette reads as lavender.
- [ ] Multiple stems are visibly distinct.
- [ ] Purple is an accent, not a single solid blob.
- [ ] Existing geometry and scale gates pass.

### VEG-06 — Cactus

**Target read:** upright succulent with a clear main body and side arms/pads.

- Use a tapered central body.
- Add one or two asymmetrical arms/pads with visible attachment.
- Use a restrained rib/facet pattern to imply succulent structure.
- Do not add individual spine geometry if it breaks the triangle budget or becomes pixel noise; use facet/color accents first.
- Keep the base broad enough to ground the silhouette.

Acceptance:
- [ ] Main body and arm silhouette are distinct.
- [ ] Arms connect visibly to central body.
- [ ] Spine/rib cues remain subtle at gameplay scale.
- [ ] Existing geometry and scale gates pass.

### VEG-07 — Meadow grass

**Target read:** compact tuft with multiple blades.

- Build blades with different lean directions and heights.
- Use tapered blade geometry rather than three identical upright triangles.
- Add slight color variation between inner and outer blades.
- Preserve a clear base and low profile.

Acceptance:
- [ ] Reads as a tuft, not a generic spike.
- [ ] Blade directions differ visibly.
- [ ] Still readable at mobile gameplay zoom.
- [ ] Existing 24–80 triangle budget passes.

### VEG-08 — Golden grass

**Target read:** dry grass tuft, distinct from Meadow by both form and palette.

- Use a more open, wind-swept silhouette than Meadow.
- Add drooping/leaning blades with varied length.
- Use straw/gold mid-tones and limited pale tips.
- Do not rely only on changing Meadow's color.

Acceptance:
- [ ] Shape differs from Meadow in front and side view.
- [ ] Dry-grass palette remains natural and not neon.
- [ ] Existing 24–80 triangle budget passes.

### VEG-09 — Reed

**Target read:** wetland plant with tall, narrow stalks and readable seed heads.

- Use several vertical stalks with slight lean and varied height.
- Add compact seed-head shapes at the top.
- Keep stalks separated enough to read at 390px.
- Use green stalks and darker seed heads with restrained highlights.

Acceptance:
- [ ] Tall vertical silhouette differs clearly from grass.
- [ ] Seed heads remain visible without becoming oversized.
- [ ] Existing 24–80 triangle budget passes.

### VEG-10/11/12 — Flowers (Sunflower, Tulip, Lotus)

These are included in the vegetation family but are **P2 after trees, bushes, and grass** unless Phase 0 finds a blocking issue.

- Sunflower: distinct central disk, broad petals, stem/leaf support.
- Tulip: cup-shaped head, tapered stem, long leaves.
- Lotus: layered radial petals, low aquatic posture, readable center.

Do not solve all three with the same sphere + petal-ring template. Each needs a distinct silhouette.

## Implementation sequence

1. Inspect exact current builder functions and record baseline metrics.
2. Implement one asset at a time; start with Oak as the construction pattern.
3. Capture Oak before/after at identical angles and gameplay zoom.
4. Run `npm run test:scale` after each asset.
5. Implement Pine and Sakura; review all three tree silhouettes together.
6. Implement Fern, Lavender, Cactus; compare as a family.
7. Implement Meadow, Golden, Reed; compare as a family.
8. Implement flowers only after tree/bush/grass gates are stable.
9. Run complete `npm test` and capture final evidence.

## Required code discipline

- Keep asset geometry builders in `src/render/assetGeometry.ts`; do not duplicate geometry generation in renderers.
- Use existing `mergeParts`, `linearColor`, palette, geometry cache, and resolver contracts.
- Reuse primitives/helpers where appropriate, but introduce a helper only when it improves readability or removes duplication.
- Use fixed deterministic geometry parameters or the existing deterministic hash helper; no `Math.random()`.
- Preserve local `minY = 0`, `baseLift`, and existing world-scale contracts.
- Preserve one active geometry per object type and existing batch count.
- No texture, extra material, per-object mesh, or wind animation.

## Rollback rule

If a new shape fails small-screen readability, scale/spacing, or performance gates, revert that asset builder independently. Do not compensate by changing global scale, object spacing, or renderer lift.

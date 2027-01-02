# Art Polish Implementation Roadmap

## Status

- Phase 0 — Visual baseline and audit: **historical overview/gallery evidence exists; current-main refresh and human scorecard pending**
- Phase 1 — Vegetation overhaul: **tree builders implemented; bush/grass/flower work next**
- Later phases — geology, wildlife, terrain/water, lighting, animation: **not authorized by this document**

## Phase 0 — Baseline

### Tasks

| ID | Task | Output | Gate |
|---|---|---|---|
| P0-01 | Record commit, app version, browser, viewport, quality | Audit metadata | Reproducible setup |
| P0-02 | Run existing build and tests | Baseline QA log | All current gates reported |
| P0-03 | Capture existing deterministic composition | Baseline screenshot + metrics | Same seed reproducible |
| P0-04 | Capture nine planet overviews | Planet contact sheet | All planet IDs represented |
| P0-05 | Inspect all 51 selectable slots from current source | Asset evidence + inventory | Every variant has status |
| P0-06 | Inspect vegetation at 390px and close-up | Vegetation scorecard | 12 variants reviewed |
| P0-07 | Rank visual issues | Issue log | P0/P1 items evidence-backed |
| P0-08 | Approve Phase 1 scope | Audit sign-off | No speculative defect in scope |

### Current tooling status

- [x] Added deterministic nine-planet overview capture and isolated gallery tooling; catalog must match current source labels.
- [x] Historical evidence: 18 planet overview images, 51 individual variant images, and 12 mobile vegetation close-ups in [Art Baseline run #33](https://github.com/khamalismadie/tiny-planet-factory/actions/runs/51125664927). This is not current-main evidence and must not be treated as a fresh baseline.
- [x] Deterministic CI suite, geometry scale gate, 100 KiB app chunk budget, and whitespace check pass.
- [x] Logged four evidence-backed vegetation issues and rebuilt all 12 vegetation variants.
- [x] Isolated gallery review found and fixed the Sunflower/Tulip palette-label mismatch.
- [ ] Refresh the current-main gallery after reconciling its catalog against `src/render/assetGeometry.ts`, then complete front/side/3-4 scorecards.
- [ ] Complete manual front/side/3-4 review and scorecard.
- [ ] Run strict `test:qa-load` on representative local or physical hardware; GitHub software rendering is not p95 sign-off.

### Baseline commands

```bash
npm ci
npm run build
npm test
npm run preview -- --host 127.0.0.1
npm run capture:visual -- /tmp/tpf-baseline-1337.png 1337
```

Record actual output; do not copy historical performance figures from README as if they were measured in this run.

## Phase 1 — Vegetation

### Work packages

| ID | Asset family | Included assets | Dependency | Exit gate |
|---|---|---|---|---|
| P1-01 | Trees | Oak, Pine, Sakura | Phase 0 | Three distinct tree silhouettes |
| P1-02 | Bushes | Fern, Lavender, Cactus | Phase 0 | Three species-specific structures |
| P1-03 | Grass | Meadow, Golden, Reed | Phase 0 | Distinct tuft / dry / wetland reads |
| P1-04 | Flowers | Sunflower, Tulip, Lotus | P1-01–03 stable | Three distinct flower forms |
| P1-05 | Integration | All vegetation variants | P1-01–04 | No placement, scale, or rendering regression |

### Recommended implementation order

1. Oak establishes organic canopy construction.
2. Pine proves that the shared style can support a strongly different plant structure.
3. Sakura establishes branch-supported blossom clusters.
4. Fern, Lavender, Cactus use different structural vocabularies.
5. Meadow, Golden, Reed solve low-profile plant readability.
6. Review flower palette-to-label mapping and polish silhouettes.
7. Review the complete vegetation family in every planet where the resolver selects the variant.

## Validation gates

Run after every asset builder change:
```bash
npm run test:scale
```

Run before merging the phase:
```bash
npm run build
npm test
npm run capture:visual -- /tmp/tpf-vegetation-after-1337.png 1337
```

The existing `capture:visual` command currently captures one fixed composition. Use it for the supported composition only; attach isolated-asset/gallery evidence separately.

## Acceptance criteria

### Visual
- [ ] All 12 vegetation variants are reviewed at front, side, and 3/4 angles.
- [ ] Tree, bush, grass, and flower families have distinct shape languages.
- [ ] Assets are recognizable at gameplay camera distance and 390px viewport.
- [ ] No obvious repeated primitive-stack appearance remains in the audited assets.
- [ ] Same-seed before/after screenshots show the intended improvement.
- [ ] Planet art direction and palette remain coherent.

### Technical
- [ ] `npm run build` passes.
- [ ] `npm test` passes.
- [ ] `npm run test:scale` passes with current height, footprint, triangle, facet, spacing, and determinism gates.
- [ ] `minY = 0` and ground contact remain correct.
- [ ] No new texture, material, draw call, or per-instance mesh.
- [ ] No simulation, DNA, persistence, or gameplay changes.
- [ ] No runtime nondeterminism.
- [ ] Desktop and mobile captures have no new clipping, z-fighting, or visibility regressions.

### Performance
- Record draw calls, triangles, p50/p95 frame time, and scene object counts before/after.
- Do not claim performance is unchanged without a comparable measurement.
- Keep the existing QA budgets authoritative: load test p95 target ≤33 ms and draw-call thresholds enforced by the current tests.
- Headless Chromium results are not Android-device evidence.

## Pull request structure

Prefer small PRs or commits grouped by asset family:
- PR/commit A: tree silhouette overhaul.
- PR/commit B: bush overhaul.
- PR/commit C: grass overhaul.
- PR/commit D: flower polish + integration.

Each change should include:
1. short visual intent;
2. asset variants changed;
3. before/after evidence;
4. art-scale test result;
5. full QA result at integration;
6. performance comparison.

## Explicitly deferred

- Geological assets.
- Wildlife anatomy/animation.
- Terrain and water redesign.
- Lighting/post-processing migration.
- Per-instance wind sway.
- GLB/GLTF import.
- Texture maps and PBR material overhaul.
- New simulation types or biome features.

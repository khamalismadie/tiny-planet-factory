# Phase 0 — Visual Baseline & Audit

Status: **Nine-planet overview captured; 66-slot multi-angle gallery is running in independent batches; human scorecard pending**

## Objective

Create a reproducible visual record of the current renderer and every production asset family. The goal is to identify which assets actually look primitive, repetitive, poorly grounded, or visually weak before changing geometry.

The audit must distinguish:
- **Observed issue** — visible in a captured frame and linked to evidence.
- **Code risk** — a concern inferred from implementation, not yet visually confirmed.
- **Enhancement idea** — an optional art direction proposal, not a defect.

Do not label a visual defect as confirmed until a screenshot or live inspection supports it.

## Baseline environment

Record for every capture:
- Git commit SHA and app version.
- Browser + version, OS, GPU/device if known.
- Viewport and device scale factor.
- Planet ID, seed, quality tier, and debug flags.
- Camera orientation/distance if controllable.
- Object list, placement directions, and simulation tick.
- Capture command and output path.
- Any WebGL context loss or rendering warning.

Use the same environment and inputs for before/after comparisons. Do not compare different seeds or different quality tiers.

## Existing capture tool

The repository already has `scripts/capture-visual.mjs` and `npm run capture:visual`.

Example:
```bash
npm ci
npm run build
npm run preview -- --host 127.0.0.1
# In another terminal:
npm run capture:visual -- /tmp/tpf-baseline-terra-1337.png 1337
```

The script currently:
- opens Chromium at 1280×800, DPR 1;
- uses `?debug=1&quality=medium`;
- resets seed 1337 by default;
- places a fixed composition of ocean, trees, bushes, grass, flowers, rocks, lake, hill, mountain, deer, fox, and bird;
- captures one screenshot and prints scene metrics.

Important limitation: this is a useful smoke composition, **not** a complete asset gallery, not a nine-planet capture suite, and not a substitute for real-device review. Do not interpret one screenshot as coverage of all 51 selectable variants.

## Automated baseline and isolated asset gallery

The Phase 0 branch provides two commands:

```bash
npm run capture:art-baseline -- qa-evidence/visual-polish/baseline 1337
npm run capture:asset-gallery -- qa-evidence/visual-polish/asset-gallery
```

Both run against the local Vite preview at `http://127.0.0.1:4173/` by default; set `URL` to override it. GitHub Actions now separates the nine-planet baseline from three independent gallery batches (landforms, vegetation, fauna), each with its own artifact. This prevents a single long-running batch from blocking delivery of unrelated evidence.

The overview runner captures nine planets at 1280×800 DPR 1 and 390×844 DPR 2, with a fixed seed and a deterministic composition of 13 object types. It writes 18 PNGs and a manifest containing browser version, active variant labels, renderer metrics, camera diagnostics, placement counts, and page errors.

The isolated gallery runner captures all **66 selectable slots** (56 prop + 10 species) as individual screenshots from front, three-quarter, and side angles (198 views), plus 12 mobile vegetation close-ups and two scale lineups. The runner supports `landforms`, `vegetation`, and `fauna` batches as well as `all`. It searches deterministic planet/seed combinations to expose each slot. Preview scaling and camera framing are debug-only presentation aids; they do not alter production asset dimensions or gameplay. The manifest records the selected planet, seed, variant index, label, angle, and image path.

Current coverage limitation: automated capture coverage does not equal visual sign-off. Inspect the generated angles and mobile close-ups, fill the scorecard, and verify that each manifest entry maps to a real, readable screenshot. The gallery is visual evidence, not an automatic quality score.

## Capture matrix

### A. Planet overview

Capture each planet at the same viewport and a consistent camera framing:

| Planet | Required seed | Views |
|---|---:|---|
| Terra | 1337 | hero 3/4 view, front, rear |
| Dune | 1337 | hero 3/4 view, front |
| Glaciera | 1337 | hero 3/4 view, front |
| Inferna | 1337 | hero 3/4 view, front |
| Aquaria | 1337 | hero 3/4 view, front |
| Mycelia | 1337 | hero 3/4 view, front |
| Sakura | 1337 | hero 3/4 view, front |
| Aurelia | 1337 | hero 3/4 view, front |
| Cosmos | 1337 | hero 3/4 view, front |

If the current capture API cannot set a view or planet deterministically, document the manual steps; do not silently change the capture script without a separate implementation task.

### B. Asset gallery

Run `npm run capture:asset-gallery -- qa-evidence/visual-polish/asset-gallery` against the local preview. The runner searches deterministic planet/seed combinations to expose every selectable slot, then captures one isolated asset at a time against the planet background, with:
- one isolated desktop angle per variant;
- 12 additional mobile close-ups for vegetation;
- contact plane visible;
- manual front/side/3-4 review remains a human audit task;
- asset type, variant label, seed, and planet recorded.

Coverage required:
- 13 prop types: grass, sand, rock, hill, mountain, ocean, lake, tree, bush, flower, deer, fox, bird.
- Five wildlife guilds: deer, fox, bird, fish, insect.
- All 51 selectable variants, not just builder index zero.

If the current gallery does not expose all variants or angles, record that as an audit-tooling gap. Phase 0 may add a small debug-only capture harness in a later approved task; do not add production UI solely for screenshots.

### C. Density / readability

Capture at:
- 1280×800 desktop, medium quality;
- 390×844 mobile emulation, medium quality;
- 360×640 compact viewport;
- high quality for close-up detail inspection;
- low quality to confirm important silhouettes remain legible.

Use sparse, medium, and near-capacity scenes. Existing maximum placed-object capacity is 96; do not exceed it.

## Audit rubric

Score each dimension 1–5. A score is a review aid, not a claim of objective realism.

| Dimension | 1 | 3 | 5 |
|---|---|---|---|
| Silhouette | Generic/unclear | Recognizable | Distinct and convincing at thumbnail size |
| Construction | Obvious stacked primitives | Cohesive form | Natural structure with purposeful transitions |
| Material | Flat/unified | Some facet/color variation | Material reads clearly without texture dependency |
| Scale | Feels inconsistent | Mostly coherent | Fits hierarchy and neighboring assets |
| Grounding | Floats/clips | Minor visual issue | Clear, stable contact |
| Biome fit | Generic | Appropriate palette | Strong identity without breaking shared art style |
| Small-screen read | Lost at 390px | Recognizable | Clear at gameplay camera distance |

For each issue include:
- asset type and variant;
- severity: P0 blocking / P1 high / P2 medium / P3 polish;
- observed symptom;
- screenshot path;
- likely code location;
- proposed fix;
- expected visual gain;
- expected performance cost;
- confidence: observed / inferred / speculative.

## Issue log template

```md
### [ID] [Asset / Variant] — [Short issue]
- Status: observed | inferred | speculative
- Severity: P0 | P1 | P2 | P3
- Evidence: qa-evidence/visual-polish/baseline/<file>.png
- View: front | side | 3/4 | gameplay
- Symptom:
- Why it matters:
- Suspected source:
- Proposed fix:
- Performance risk:
- Acceptance check:
```

## Output / evidence structure

```text
qa-evidence/
└── visual-polish/
    ├── baseline/
    │   ├── planet-overview/
    │   ├── asset-gallery/
    │   ├── mobile/
    │   └── metrics/
    ├── phase-01-vegetation/
    └── final/
```

Do not commit generated screenshots unless they are intentionally curated review artifacts. Keep raw capture output outside the source tree or attach it to the relevant PR/issue.

## Phase 0 exit criteria

- [x] All nine planet overview captures exist.
- [x] All 66 selectable variants have an inventory row; screenshot generation and visual scoring remain pending until all batch artifacts are available.
- [ ] Front/side/3-4 evidence exists and is inspected for every selectable variant.
- [ ] Desktop and mobile readability are reviewed.
- [ ] Each P0/P1 issue has evidence and a concrete proposed fix.
- [x] Deterministic build and CI test results are recorded.
- [ ] Strict performance gate is recorded on representative hardware.
- [ ] No visual defect is described as confirmed without evidence.
- [ ] Phase 1 scope is limited to evidence-backed vegetation improvements.


## Latest baseline evidence — 2026-12-23

Artifact: [nine-planet baseline from capture run #122](https://github.com/khamalismadie/tiny-planet-factory/actions/runs/51274115850). The artifact contains 18 PNGs (nine desktop at 1280×800 DPR 1 and nine mobile at 390×844 DPR 2) plus a manifest. The manifest reports 13 requested and 13 placed objects per planet, no page errors in captured views, and no WebGL context-loss flags. These are capture-smoke results, not proof of visual quality or real-device performance.

The headless Chromium snapshot reports a medium quality tier and approximately 20–30 FPS with p95 frame timings around 50–67 ms across the nine sampled planets. Treat these values only as a repeatable CI baseline: they are not representative-device measurements and must not be used as the final performance gate. Desktop and mobile overview images are useful for layout inspection, but their composition is too zoomed out to score individual prop geometry; use the isolated gallery for that review.

At the time of this update, the baseline job in run #122 has completed and uploaded its artifact. The landforms, vegetation, and fauna gallery jobs are still executing their capture step; no gallery artifact has yet been confirmed. Do not mark multi-angle visual review complete until all three manifests and artifacts have been inspected.

## Evidence-backed issue log

Evidence: [isolated gallery and overview artifact — run #33](https://github.com/khamalismadie/tiny-planet-factory/actions/runs/51125664927). Compare with the earlier pre-overhaul gallery in [run #22](https://github.com/khamalismadie/tiny-planet-factory/actions/runs/51118104239).

| ID | Asset family | Observed issue | Priority | Status |
|---|---|---|---|---|
| ART-VEG-01 | Trees | Earlier Oak/Pine/Sakura builders shared the same stacked conical crown language; they lacked clearly different species silhouettes. | P1 | Rebuilt; isolated capture confirms distinct oak canopy and pine whorls; multi-angle review pending |
| ART-VEG-02 | Bushes | Earlier variants shared a three-sphere cluster. | P1 | Rebuilt; isolated capture shows fern fronds and lavender spikes; cactus still needs multi-angle review |
| ART-VEG-03 | Grass | Earlier variants used near-identical three-blade tufts. | P1 | Rebuilt with meadow tuft, swept dry blades, and reed stalks; gameplay-distance review pending |
| ART-VEG-04 | Flowers | Sunflower/Tulip/Lotus share a small five-petal radial flower form; signature silhouettes are not distinct. | P1 | Open |


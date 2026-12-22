# Phase 0 — Visual Baseline & Audit

Status: **Automated overview captures available; human visual audit and isolated gallery pending**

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

## Automated planet overview capture\n\nThe Phase 0 branch adds `npm run capture:art-baseline` (`scripts/capture-art-baseline.mjs`). Start the Vite preview, then run:\n\n```bash\nnpm run build\nnpm run preview -- --host 127.0.0.1\n# In another terminal\nnpm run capture:art-baseline -- qa-evidence/visual-polish/baseline 1337\n```\n\nSet `URL` when the preview is not at `http://127.0.0.1:4173/`. The runner captures all nine supported planets at 1280×800 DPR 1 and 390×844 DPR 2, with `debug=1`, `menu=0`, `quality=medium`, and a fixed seed. It writes PNGs plus `manifest-seed-<seed>.json`, including browser version, active variant labels, renderer metrics, camera diagnostics, and page errors. It creates a new output directory but does not delete or overwrite prior evidence; use a fresh directory for each run.\n\nThis automates **planet overviews only**. It does not generate isolated front/side/3-4 asset views or prove that all 49 variants were visually inspected. The manifest records the active variant per planet; compare it against `ASSET-INVENTORY.md` and manually complete the isolated asset gallery.\n\n## Capture matrix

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
- front, side, and 3/4 view;
- same apparent asset height in frame;
- contact plane visible;
- asset type, variant label, seed, and planet recorded.

Coverage required:
- 13 prop types: grass, sand, rock, hill, mountain, ocean, lake, tree, bush, flower, deer, fox, bird.
- Five wildlife guilds: deer, fox, bird, fish, insect.
- All 49 selectable variants, not just builder index zero.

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

- [ ] All nine planet overview captures exist or have a documented tooling limitation.
- [ ] All 51 selectable variants have an inventory row and visual status.
- [ ] At least front/side/3-4 evidence exists for each vegetation variant.
- [ ] Desktop and mobile readability are reviewed.
- [ ] Each P0/P1 issue has evidence and a concrete proposed fix.
- [ ] Baseline build and test results are recorded.
- [ ] No visual defect is described as confirmed without evidence.
- [ ] Phase 1 scope is limited to evidence-backed vegetation improvements.

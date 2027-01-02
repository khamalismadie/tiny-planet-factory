# Art Polish Program

Status: **Phase 0 capture tooling complete; Phase 1 tree overhaul in progress**
Target branch: `docs/asset-polish-audit-refresh`
Baseline target: repository `main` at `fdebbb6d6775346d7423696d05d4b2d2c36d0fd3` (v0.21.0, 2027-01-02); fresh captures pending

## Goal

Raise Tiny Planet Factory from clean low-poly toy planets to a **premium naturalistic stylized diorama**. The planet remains readable as a miniature world; assets gain more believable silhouettes, construction, material variation, and grounding without moving to photorealism.

This program starts with evidence collection and vegetation. It does not authorize a renderer migration, GLB pipeline, new simulation object types, save/DNA changes, or broad post-processing work.

## Current technical constraints

- PixiJS 8.23.0 + `@pixi/3d` 0.1.0.
- Procedural geometry is the production asset source: `src/render/assetGeometry.ts`.
- `PropRenderer` and `WildlifeRenderer` consume merged geometry through batched meshes.
- Vertex colors, facet tint, baked contact shading, and rough materials are already part of the art direction.
- Asset variants are selected deterministically from `seed + planetId`.
- Current source catalog (v0.21.0): 41 selectable prop slots + 10 selectable species slots = 51 slots. `ASSET_BUILDERS` contains 41 prop variant entries and `SPECIES_BUILDERS` contains 10 species variant entries; deer, fox, and bird share their underlying builder functions between prop and species paths. Source labels in `src/render/assetGeometry.ts` are authoritative.
- Existing art-scale gate checks dimensions, triangle budgets, facet diversity, zero textures, spacing, hierarchy, weather ratios, and deterministic selection.
- The visual tooling includes `capture:art-baseline` for nine-planet desktop/mobile overviews and `capture:asset-gallery` for isolated selectable variants. Both require fresh execution and human inspection; the presence of scripts is not evidence that current-main captures have been completed.

## Program documents

| Document | Purpose |
|---|---|
| [VISUAL-AUDIT.md](./VISUAL-AUDIT.md) | Capture protocol, scoring rubric, issue log, evidence rules |
| [ASSET-INVENTORY.md](./ASSET-INVENTORY.md) | Asset-by-asset audit matrix and status template |
| [ASSET-QUALITY-STANDARDS.md](./ASSET-QUALITY-STANDARDS.md) | Shape, material, scale, contact, readability, performance standards |
| [VEGETATION-OVERHAUL.md](./VEGETATION-OVERHAUL.md) | Implementation-ready Phase 1 tasks for trees, bushes, grass, flowers |
| [IMPLEMENTATION-ROADMAP.md](./IMPLEMENTATION-ROADMAP.md) | Sequencing, dependencies, acceptance gates, and definition of done |

## Non-goals

- Do not make the game photorealistic or abandon the toy-planet identity.
- Do not import paid marketplace assets or copy third-party models/textures.
- Do not introduce textures, extra materials, or new render passes as a default solution.
- Do not increase draw calls or triangle budgets without measured evidence and an explicit review.
- Do not change simulation rules, ecology, object definitions, persistence, DNA encoding, or gameplay balance as part of asset-only work.
- Do not claim visual improvement based only on source-code changes; every visual change needs same-seed before/after evidence.

## How to start

1. Run the deterministic CI suite and record the strict performance gate separately on representative hardware.
2. Capture the baseline described in [VISUAL-AUDIT.md](./VISUAL-AUDIT.md).
3. Complete the asset inventory and rank issues by visual impact.
4. Implement Phase 1 in small asset-family changes.
5. Capture the exact same seeds, planets, viewports, quality tier, and object placements.
6. Keep each change reversible and update the evidence log.

Phase 0 is a blocking dependency for Phase 1. Do not redesign every asset before the baseline is complete.

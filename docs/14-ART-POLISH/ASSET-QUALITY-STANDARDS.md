# Asset Quality Standards — Naturalistic Stylized Diorama

## 1. Art direction

**Premium naturalistic stylized diorama.** Assets should feel intentionally designed and biologically/geologically plausible while preserving the existing toy-planet scale, clear faceted surfaces, and friendly color language.

The target is not photorealism. A believable asset is one whose silhouette, construction, proportions, material cues, and contact make sense at the game's camera distance.

## 2. Shape language

- Preserve clear primary silhouette; avoid noisy micro-geometry.
- Use primary, secondary, and tertiary forms: mass first, structural forms second, small accents last.
- Avoid identical repeated spheres/cones that read as primitives glued together.
- Asymmetry should be controlled and seeded; do not add arbitrary noise that damages species identity.
- Distinguish variants by construction and silhouette, not palette alone.
- Avoid thin geometry that disappears or flickers at mobile gameplay distance.
- Maintain consistent faceted style across vegetation, geology, and wildlife.

## 3. Material and color

- Continue using linearized vertex colors and merged geometry as the default.
- Keep natural materials matte; existing roughness targets remain authoritative.
- Use value variation to communicate form: underside/darker occlusion, mid-tone body, restrained light-facing accents.
- Do not paint every face with random high-contrast colors.
- Biome palettes may shift hue/value, but object identity must remain readable.
- No texture map or extra material is introduced in Phase 1.

## 4. Scale and contact

- Planet base radius remains approximately 1.
- Existing world-height targets, object scales, spacing radii, and `minY = 0` contract remain authoritative unless a separate measured change is approved.
- Every asset must touch the local ground plane after renderer lift; no visible floating, sinking, or detached shadow patch.
- Preserve hierarchy constraints in `scripts/art-scale-check.ts`.
- Check apparent proportions at both isolated-asset scale and normal gameplay zoom.

## 5. Geometry and performance

Current geometry is merged per asset type and consumed through `BatchedMesh3D`. Every new part must preserve that path.

Phase 1 default budgets are the current budgets in `scripts/art-scale-check.ts`, not new larger targets:
- grass: 24–80 triangles;
- tree: 120–220;
- bush: 180–280;
- flower: 150–240.

These are current gate ranges. Do not exceed them to solve a shape problem. If the baseline proves a budget change is necessary, submit a separate proposal with:
1. before/after screenshots;
2. triangle and vertex counts per variant;
3. measured draw calls and frame time;
4. mobile readability evidence;
5. rationale for the smallest sufficient increase.

Additional rules:
- No per-instance material or mesh.
- No new draw call for static geometry.
- No runtime `Math.random()`; use deterministic construction.
- Avoid allocations in hot update loops.
- Reuse existing geometry merge, color conversion, cache, and resolver paths.
- Keep all variants deterministic across identical `seed + planetId`.
- Ensure every builder returns valid finite positions/normals/indices.

## 6. Readability and composition

- Primary shape must be recognizable at 390px viewport.
- At normal gameplay camera distance, the asset should not collapse into a noisy blob.
- Detail should reward zoom but not be required to identify the asset.
- Neighboring objects should not visually merge into one mass due to over-wide canopies or foliage.
- Color should separate tree trunk/canopy, flower/petal/stem, and plant/ground.
- Avoid excessive saturation, neon accents, or black outlines.

## 7. Variant differentiation

Each variant must have a short art brief with:
- signature silhouette;
- primary structural difference;
- palette range;
- expected biome affinity;
- detail that must remain visible at gameplay scale.

Variant selection must remain deterministic. A variant should not become a simple color swap of another variant.

## 8. Definition of done per asset

- [ ] Front, side, and 3/4 silhouette reviewed.
- [ ] Recognizable at gameplay zoom and 390px viewport.
- [ ] Primary/secondary forms read as one coherent asset.
- [ ] Material cues are visible through vertex color/facets only.
- [ ] Ground contact is correct (`minY = 0` and renderer lift contract).
- [ ] Height and footprint remain within existing constraints.
- [ ] Existing triangle budget passes.
- [ ] No additional texture/material/draw call.
- [ ] Variant remains deterministic.
- [ ] Same-seed before/after evidence attached.
- [ ] Full test suite passes.

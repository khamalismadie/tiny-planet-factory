# Asset Inventory — Visual Polish

Status: **Audit worksheet — scores intentionally blank until visual review**

This inventory tracks the 66 selectable variant slots exposed by `scripts/capture-asset-gallery.mjs` and the asset catalog. It is not a claim that every asset has already been visually inspected.

## Variant inventory

| Type | Variants | Count | Main review focus | Audit status |
|---|---|---:|---|---|
| grass | Meadow, Golden, Reed | 3 | Blade silhouette, clumping, scale | Pending |
| sand | Dune, Coastal, Volcanic | 3 | Surface profile, color separation | Pending |
| rock | Granite, Sandstone, Obsidian | 3 | Facet shape, stratification, silhouette | Pending |
| hill | Forest, Rocky, Mossy | 3 | Terrain massing, slope transitions | Pending |
| mountain | Alpine, Stratovolcano, Shield, Cinder Cone, Lava Dome, Caldera Rim, Folded Ridge, Fault Block, Mesa, Horn Peak, Arete Ridge, Twin Peaks, Triple Summit, Pinnacle, Basalt Spires, Glacier Crown, Eroded Massif, Layered Butte, Crater Peak, Crystal Spire | 20 | Peak profile, geological structure, silhouette, material read | Pending visual audit |
| ocean | Tropical, Storm, Frozen | 3 | Shoreline read, surface identity | Pending |
| lake | Clear, Reef, Crystal | 3 | Water identity, color depth, edge | Pending |
| tree | Oak, Pine, Sakura | 3 | Trunk/branch/canopy structure | Builder updated; visual review pending |
| bush | Fern, Lavender, Cactus | 3 | Species-specific silhouette | Pending |
| flower | Sunflower, Tulip, Lotus | 3 | Petal form, stem, readability | Pending |
| deer | Kijang, Antelope, Rusa | 3 | Anatomy, legs, neck, head | Pending |
| fox | Rubah, Arctic, Fennec | 3 | Muzzle, ears, tail proportions | Pending |
| bird | Burung, Parrot, Swallow | 3 | Wing, beak, tail silhouette | Pending |
| fish | Reef, Koi | 2 | Body, fin, tail silhouette | Pending |
| insect | Beetle, Butterfly | 2 | Segments, antennae, wing read | Pending |
| **Total** | | **66 selectable slots (56 prop + 10 species)** | **18 catalog groups** | **Pending visual audit** |

## Phase 1 vegetation audit rows

| ID | Type | Variant | Required checks | Priority | Status |
|---|---|---|---|---|---|
| VEG-01 | tree | Oak | trunk taper, branch hierarchy, canopy clusters, contact | P1 | Implemented; review pending |
| VEG-02 | tree | Pine | tier rhythm, branch silhouette, top profile | P1 | Implemented; review pending |
| VEG-03 | tree | Sakura | branching, blossom clusters, crown color balance | P1 | Implemented; review pending |
| VEG-04 | bush | Fern | frond/radial leaf read, base mass | P1 | Pending |
| VEG-05 | bush | Lavender | stem grouping, flower spikes, vertical rhythm | P1 | Pending |
| VEG-06 | bush | Cactus | pad/arm structure, spine readability, base contact | P1 | Pending |
| VEG-07 | grass | Meadow | blade direction, clump variation, density | P1 | Pending |
| VEG-08 | grass | Golden | dry blade palette, silhouette separation | P1 | Pending |
| VEG-09 | grass | Reed | vertical stalk rhythm, head shape, wetland read | P1 | Pending |
| VEG-10 | flower | Sunflower | disk/petal distinction, stem and leaf support | P2 | Pending |
| VEG-11 | flower | Tulip | cup silhouette, stem, leaf shape | P2 | Pending |
| VEG-12 | flower | Lotus | layered petals, aquatic identity, small-size read | P2 | Pending |

## Scorecard (fill during Phase 0)

Use 1–5 as defined in `VISUAL-AUDIT.md`.

| Asset ID | Silhouette | Construction | Material | Scale | Grounding | Biome fit | Small-screen | Evidence |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| VEG-01 | — | — | — | — | — | — | — | — |
| VEG-02 | — | — | — | — | — | — | — | — |
| VEG-03 | — | — | — | — | — | — | — | — |
| VEG-04 | — | — | — | — | — | — | — | — |
| VEG-05 | — | — | — | — | — | — | — | — |
| VEG-06 | — | — | — | — | — | — | — | — |
| VEG-07 | — | — | — | — | — | — | — | — |
| VEG-08 | — | — | — | — | — | — | — | — |
| VEG-09 | — | — | — | — | — | — | — | — |
| VEG-10 | — | — | — | — | — | — | — | — |
| VEG-11 | — | — | — | — | — | — | — | — |
| VEG-12 | — | — | — | — | — | — | — | — |

## Source of truth

- Variant labels and counts: `docs/05-ENGINEERING-BLUEPRINT/ASSET-CATALOG.md`.
- Geometry builders and palette: `src/render/assetGeometry.ts`.
- World scaling: `src/content/objects.ts`, `src/content/species.ts`.
- Batch placement and ground contact: `src/render/PropRenderer.ts`, `src/render/WildlifeRenderer.ts`.
- Geometry budgets: `scripts/art-scale-check.ts`.

If the code catalog and this worksheet disagree, code plus the current asset catalog are authoritative; update this document before implementation.

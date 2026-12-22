import { OBJECT_DEFS, OBJECT_ORDER } from '../content/objects';
import { SPECIES_SCALE } from '../render/assetGeometry';
import type { ObjectType, PlanetState, SpeciesId } from '../sim/types';

const ORIGINAL_PROP_SCALES = Object.fromEntries(
  OBJECT_ORDER.map((type) => [type, OBJECT_DEFS[type].scale]),
) as Record<ObjectType, number>;
const ORIGINAL_SPECIES_SCALES = { ...SPECIES_SCALE };

export function createDebugAssetPreviewHooks(options: {
  getState: () => PlanetState;
  refreshScene: () => void;
  orbit: unknown;
}) {
  const orbit = options.orbit as { minDistance: number };
  return {
    setPropPreviewScale(type: ObjectType, scale: number | null) {
      OBJECT_DEFS[type].scale = scale === null
        ? ORIGINAL_PROP_SCALES[type]
        : Math.max(0.01, Math.min(1, scale));
      options.refreshScene();
    },
    previewSpecies(id: SpeciesId, scale: number | null) {
      SPECIES_SCALE[id] = scale === null
        ? ORIGINAL_SPECIES_SCALES[id]
        : Math.max(0.01, Math.min(1, scale));
      options.getState().fauna.agents = [{
        id: 'qa-asset-preview',
        species: id,
        dir: [0, 0.38, 0.92],
        energy: 100,
        age: 0,
        cooldown: 0,
        generation: 1,
      }];
      options.refreshScene();
    },
    setCameraMinDistance(distance: number) {
      orbit.minDistance = Math.max(1.45, Math.min(9, distance));
    },
  };
}

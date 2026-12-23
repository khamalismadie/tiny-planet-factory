import { OBJECT_DEFS, OBJECT_ORDER } from '../content/objects';
import { SPECIES_SCALE, propVariantIndex, speciesVariantIndex } from '../render/assetGeometry';
import { supportedPlanetIds } from '../sim/eco/guilds';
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
  const orbit = options.orbit as {
    minDistance: number;
    azimuthAngle: number;
    polarAngle: number;
    distance: number;
    rotate(azimuth: number, polar: number): void;
    zoom(factor: number): void;
  };
  return {
    findVariantSeed(family: 'prop' | 'species', type: ObjectType | SpeciesId, targetIndex: number) {
      for (const planet of supportedPlanetIds()) {
        for (let seed = 1; seed <= 96; seed++) {
          const index = family === 'prop'
            ? propVariantIndex(type as ObjectType, seed, planet)
            : speciesVariantIndex(type as SpeciesId, seed, planet);
          if (index === targetIndex) return { planet, seed };
        }
      }
      return null;
    },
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
        dir: [0, 0.75, 0.66],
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
    setCameraAngles(azimuth: number, polar = 1.15, distance = 3.1) {
      const targetPolar = Math.max(0.05, Math.min(Math.PI - 0.05, polar));
      const targetDistance = Math.max(orbit.minDistance, Math.min(9, distance));
      orbit.rotate(azimuth - orbit.azimuthAngle, targetPolar - orbit.polarAngle);
      orbit.zoom(orbit.distance / targetDistance);
    },
  };
}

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
    previewProp(type: ObjectType, dir: [number, number, number], scale: number | null) {
      OBJECT_DEFS[type].scale = scale === null
        ? ORIGINAL_PROP_SCALES[type]
        : Math.max(0.01, Math.min(1, scale));
      const length = Math.hypot(dir[0], dir[1], dir[2]) || 1;
      const state = options.getState();
      state.objects = state.objects.filter((object) => object.id !== 'qa-asset-preview');
      state.fauna.agents = state.fauna.agents.filter((agent) => agent.id !== 'qa-asset-preview');
      state.objects.push({
        id: 'qa-asset-preview',
        type,
        dir: [dir[0] / length, dir[1] / length, dir[2] / length],
        scale: 1,
        rotation: 0,
      });
      options.refreshScene();
    },
    previewPropLineup(types: ObjectType[]) {
      const state = options.getState();
      for (const type of OBJECT_ORDER) OBJECT_DEFS[type].scale = ORIGINAL_PROP_SCALES[type];
      state.objects = state.objects.filter((object) => !object.id.startsWith('qa-scale-') && object.id !== 'qa-asset-preview');
      state.fauna.agents = state.fauna.agents.filter((agent) => agent.id !== 'qa-asset-preview');
      const count = Math.max(1, types.length);
      types.forEach((type, index) => {
        const x = count === 1 ? 0 : -0.48 + (0.96 * index) / (count - 1);
        const y = 0.72;
        const z = Math.sqrt(Math.max(0.01, 1 - x * x - y * y));
        const length = Math.hypot(x, y, z);
        state.objects.push({
          id: 'qa-scale-' + type,
          type,
          dir: [x / length, y / length, z / length],
          scale: 1,
          rotation: 0,
        });
      });
      options.refreshScene();
    },
    setPropPreviewScale(type: ObjectType, scale: number | null) {
      OBJECT_DEFS[type].scale = scale === null
        ? ORIGINAL_PROP_SCALES[type]
        : Math.max(0.01, Math.min(1, scale));
      options.refreshScene();
    },
    previewSpecies(id: SpeciesId, scale: number | null, dir: [number, number, number] = [0, 0.75, 0.66]) {
      SPECIES_SCALE[id] = scale === null
        ? ORIGINAL_SPECIES_SCALES[id]
        : Math.max(0.01, Math.min(1, scale));
      const state = options.getState();
      state.objects = state.objects.filter((object) => object.id !== 'qa-asset-preview');
      state.fauna.agents = [{
        id: 'qa-asset-preview',
        species: id,
        dir: (() => {
          const length = Math.hypot(dir[0], dir[1], dir[2]) || 1;
          return [dir[0] / length, dir[1] / length, dir[2] / length] as [number, number, number];
        })(),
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
      // OrbitControl exposes read-only angle/distance getters. Drive it through
      // its public gesture API, then let the capture harness wait for convergence.
      // OrbitCamera.rotate() subtracts both deltas from its spherical angles.
      // Pass current - target so the resulting camera angles move toward the target.
      orbit.rotate(orbit.azimuthAngle - azimuth, orbit.polarAngle - targetPolar);
      // OrbitCamera.zoom() interprets values above 1 as zoom-in factors.
      // Use current / target so a smaller target distance moves the camera closer.
      orbit.zoom(Math.max(0.001, orbit.distance) / targetDistance);
    },
  };
}

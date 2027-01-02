import { OBJECT_DEFS, OBJECT_ORDER } from '../content/objects';
import { ASSET_GEOMETRY, SPECIES_GEOMETRY, SPECIES_SCALE, propVariantIndex, speciesVariantIndex } from '../render/assetGeometry';
import { supportedPlanetIds } from '../sim/eco/guilds';
import { terrainRadius } from '../render/terrain';
import type { ObjectType, PlanetState, SpeciesId } from '../sim/types';

const ORIGINAL_PROP_SCALES = Object.fromEntries(
  OBJECT_ORDER.map((type) => [type, OBJECT_DEFS[type].scale]),
) as Record<ObjectType, number>;
const ORIGINAL_SPECIES_SCALES = { ...SPECIES_SCALE };

export function createDebugAssetPreviewHooks(options: {
  getState: () => PlanetState;
  refreshScene: (includeProceduralFlora?: boolean) => void;
  setPreviewMountainVariant: (index: number | null) => void;
  orbit: unknown;
  camera: {
    position: { set(x: number, y: number, z: number): void };
    lookAt(target: { x: number; y: number; z: number }): void;
  };
}) {
  const orbit = options.orbit as {
    minDistance: number;
    azimuthAngle: number;
    polarAngle: number;
    distance: number;
    target: { x: number; y: number; z: number };
    rotate(azimuth: number, polar: number): void;
    zoom(factor: number): void;
    update(): void;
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
    previewProp(type: ObjectType, dir: [number, number, number], scale: number | null, mountainVariantIndex: number | null = null) {
      options.setPreviewMountainVariant(type === 'mountain' ? mountainVariantIndex : null);
      OBJECT_DEFS[type].scale = scale === null
        ? ORIGINAL_PROP_SCALES[type]
        : Math.max(0.01, Math.min(1, scale));
      const length = Math.hypot(dir[0], dir[1], dir[2]) || 1;
      const state = options.getState();
      // A gallery frame must contain only the selected asset. Keeping seeded
      // world props/fauna in the scene makes neighboring objects look like
      // parts of the preview and invalidates silhouette review.
      state.objects = [];
      state.fauna.agents = [];
      state.objects.push({
        id: 'qa-asset-preview',
        type,
        dir: [dir[0] / length, dir[1] / length, dir[2] / length],
        scale: 1,
        rotation: 0,
      });
      options.refreshScene(false);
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
      options.refreshScene(false);
    },
    setPropPreviewScale(type: ObjectType, scale: number | null) {
      OBJECT_DEFS[type].scale = scale === null
        ? ORIGINAL_PROP_SCALES[type]
        : Math.max(0.01, Math.min(1, scale));
      options.refreshScene(false);
    },
    previewSpecies(id: SpeciesId, scale: number | null, dir: [number, number, number] = [0, 0.75, 0.66]) {
      options.setPreviewMountainVariant(null);
      SPECIES_SCALE[id] = scale === null
        ? ORIGINAL_SPECIES_SCALES[id]
        : Math.max(0.01, Math.min(1, scale));
      const state = options.getState();
      // Match prop previews: remove all seeded world objects before adding
      // the single species under review.
      state.objects = [];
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
      options.refreshScene(false);
    },
    focusPreview(dir: [number, number, number], focusOffset = 0) {
      const length = Math.hypot(dir[0], dir[1], dir[2]) || 1;
      const normal = [dir[0] / length, dir[1] / length, dir[2] / length] as [number, number, number];
      const state = options.getState();
      const radius = terrainRadius(normal[0], normal[1], normal[2], state.seed, state.terrainConfig);
      const object = state.objects.find((entry) => entry.id === 'qa-asset-preview');
      const agent = state.fauna.agents.find((entry) => entry.id === 'qa-asset-preview');
      if (!object && !agent) throw new Error('Asset preview object or species is missing');

      let contact: number;
      if (agent) {
        const size = SPECIES_SCALE[agent.species] * (0.9 + agent.energy / 500);
        const hover = agent.species === 'bird' ? 0.07 : agent.species === 'fish' ? 0.02 : 0;
        contact = radius + SPECIES_GEOMETRY[agent.species].baseLift * size + hover;
      } else {
        const type = object!.type;
        const growth = type === 'tree' || type === 'bush' || type === 'flower' || type === 'grass'
          ? 0.55 + Math.max(0, Math.min(1, (state.environment.oxygen - 8) / 70)) * 0.75
          : 1;
        const baseLift = type === 'mountain' ? ASSET_GEOMETRY.mountain.baseLift : ASSET_GEOMETRY[type].baseLift;
        contact = radius + OBJECT_DEFS[type].scale * object!.scale * growth * baseLift;
      }
      // Aim at the visual center, not the ground contact point.
      // The offset follows the surface normal (the asset's local up axis).
      const targetRadius = contact + Math.max(0, focusOffset);
      orbit.target.x = normal[0] * targetRadius;
      orbit.target.y = normal[1] * targetRadius;
      orbit.target.z = normal[2] * targetRadius;
    },
    resetCameraTarget() {
      orbit.target.x = 0;
      orbit.target.y = 0;
      orbit.target.z = 0;
    },
    setCameraMinDistance(distance: number) {
      orbit.minDistance = Math.max(0.15, Math.min(9, distance));
    },
    setCameraAngles(azimuth: number, polar = 1.15, distance = 3.1) {
      const targetPolar = Math.max(0.05, Math.min(Math.PI - 0.05, polar));
      const targetDistance = Math.max(orbit.minDistance, Math.min(9, distance));
      // Set the camera pose and target together. OrbitCamera adopts this pose
      // on update; this avoids damping-dependent, incremental rotate/zoom calls
      // that can leave deterministic screenshot captures at an intermediate angle.
      const sinPolar = Math.sin(targetPolar);
      options.camera.position.set(
        orbit.target.x + sinPolar * Math.sin(azimuth) * targetDistance,
        orbit.target.y + Math.cos(targetPolar) * targetDistance,
        orbit.target.z + sinPolar * Math.cos(azimuth) * targetDistance,
      );
      options.camera.lookAt(orbit.target);
      orbit.update();
    },
  };
}

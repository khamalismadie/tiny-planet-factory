import { AmbientLight, DirectionalLight, View3D } from '@pixi/3d';
import { OrbitCamera } from '@pixi/3d/extras';
import type { QualitySettings } from '../app/quality';
import { DEFAULT_TERRAIN_CONFIG, type Environment, type ObjectType, type PlacedObject, type SpeciesId, type TerrainConfig, type WeatherType, type WildlifeAgent } from '../sim/types';
import type { CivState } from '../sim/civ/types';
import { AsteroidBelt } from './AsteroidBelt';
import { CivRenderer } from './CivRenderer';
import { createAssetResolvers, type AssetGeometry, type AssetResolvers } from './assetGeometry';
import { PlanetMesh, type BiomePalette } from './PlanetMesh';
import { PlacementFx } from './PlacementFx';
import { PropRenderer } from './PropRenderer';
import { normalizeTerrainForRender } from './terrain';
import { WeatherFx } from './WeatherFx';
import { WildlifeRenderer } from './WildlifeRenderer';

function mixLight(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * k);
  const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * k);
  const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * k);
  return (r << 16) | (g << 8) | bl;
}

export class GameScene {
  readonly view: View3D;
  readonly orbit: OrbitCamera;
  readonly planet: PlanetMesh;
  readonly quality: QualitySettings;
  private readonly props: PropRenderer;
  private readonly wildlife: WildlifeRenderer;
  private resolvers: AssetResolvers;
  private readonly weatherFx: WeatherFx;
  private readonly placementFx: PlacementFx;
  private readonly asteroids: AsteroidBelt;
  private readonly civRenderer: CivRenderer;
  private seed: number;
  private planetId: string;
  private biomePalette?: BiomePalette;
  private terrainConfig: TerrainConfig = { ...DEFAULT_TERRAIN_CONFIG };
  private readonly sun: DirectionalLight;
  private readonly rim: DirectionalLight;
  private readonly ambient: AmbientLight;

  constructor(
    seed: number,
    settings: QualitySettings,
    terrain: TerrainConfig = DEFAULT_TERRAIN_CONFIG,
    planetId = 'terra',
    palette?: BiomePalette,
  ) {
    const renderTerrain = normalizeTerrainForRender(terrain);
    this.quality = settings;
    this.seed = seed;
    this.planetId = planetId;
    this.biomePalette = palette;
    this.terrainConfig = renderTerrain;
    this.resolvers = createAssetResolvers(seed, planetId);
    this.view = new View3D({
      autoResize: true,
      toneMapping: 'aces',
      environment: { skyColor: 0xcbe4ff, groundColor: 0x5c4836, intensity: 0.85 },
    });
    this.view.camera.fov = 45;
    this.view.camera.near = 0.1;
    this.view.camera.far = 100;
    this.view.camera.position.set(0, 1.8, 4.4);
    this.view.camera.lookAt({ x: 0, y: 0, z: 0 });

    this.orbit = new OrbitCamera({
      view: this.view,
      target: { x: 0, y: 0, z: 0 },
      enableDamping: true,
      enablePan: false,
      minDistance: 2.2,
      maxDistance: 9,
      minPolarAngle: 0.05,
      maxPolarAngle: Math.PI - 0.05,
      touches: { one: 'rotate', two: 'zoom-rotate' },
      autoUpdate: false,
    });

    this.sun = new DirectionalLight({ color: 0xfff0d2, intensity: 2.85 });
    this.sun.position.set(4.2, 6.2, 4.8);
    this.sun.lookAt({ x: 0, y: 0, z: 0 });
    // Cool counter-light carves crisp low-poly silhouette against the starry nebula backdrop.
    this.rim = new DirectionalLight({ color: 0x8dd2ff, intensity: 1.15 });
    this.rim.position.set(-5.2, 2.2, -4.2);
    this.rim.lookAt({ x: 0, y: 0, z: 0 });
    this.ambient = new AmbientLight({ color: 0x6c88b8, intensity: 0.38 });
    this.view.root.addChild(this.sun, this.rim, this.ambient);

    this.planet = new PlanetMesh(seed, settings.planetDetail, renderTerrain, planetId, palette);
    this.props = new PropRenderer(this.view, seed, settings.propCapacity, renderTerrain, this.resolvers.props);
    this.wildlife = new WildlifeRenderer(this.view, settings.wildlifeCapacity, this.resolvers.species);
    this.weatherFx = new WeatherFx(this.view, seed, settings.maxClouds, settings.maxDrops, renderTerrain);
    this.weatherFx.setBiomeTint(planetId);
    this.asteroids = new AsteroidBelt(this.view);
    this.asteroids.setBiomeTint(planetId);
    this.civRenderer = new CivRenderer(this.view);
    this.placementFx = new PlacementFx(this.view);
    this.view.root.addChild(this.planet.mesh);
    this.applyBiomeLighting('sunny');
  }

  reseed(
    seed: number,
    terrain: TerrainConfig = DEFAULT_TERRAIN_CONFIG,
    planetId = this.planetId,
    palette?: BiomePalette,
  ): void {
    const renderTerrain = normalizeTerrainForRender(terrain);
    this.seed = seed;
    this.planetId = planetId;
    this.biomePalette = palette;
    this.terrainConfig = renderTerrain;
    this.resolvers = createAssetResolvers(seed, planetId);
    this.planet.reseed(seed, renderTerrain, planetId, palette);
    this.props.setSeed(seed, renderTerrain);
    this.props.setAssets(this.resolvers.props);
    this.wildlife.setAssets(this.resolvers.species);
    this.weatherFx.setTerrain(seed, renderTerrain);
    this.weatherFx.setBiomeTint(planetId);
    this.asteroids.setBiomeTint(planetId);
    this.placementFx.reset();
    this.applyBiomeLighting('sunny');
  }

  private applyBiomeLighting(weather: WeatherType): void {
    const baseRim = this.biomePalette ? mixLight(this.biomePalette.secondary, 0x92d4ff, 0.5) : 0x8dd2ff;
    const baseAmbient = this.biomePalette ? mixLight(this.biomePalette.primary, 0x6c88b8, 0.65) : 0x6c88b8;
    const baseSun = this.biomePalette ? mixLight(this.biomePalette.accent, 0xfff3d8, 0.78) : 0xfff0d2;
    this.sun.color = weather === 'storm' ? mixLight(baseSun, 0x94acc9, 0.55) : weather === 'snow' ? mixLight(baseSun, 0xe8f5ff, 0.55) : baseSun;
    this.rim.color = baseRim;
    this.ambient.color = weather === 'storm' ? mixLight(baseAmbient, 0x485e82, 0.5) : baseAmbient;
    this.sun.intensity = weather === 'storm' ? 1.6 : weather === 'snow' ? 2.15 : weather === 'rain' ? 2.35 : 2.85;
    this.rim.intensity = weather === 'storm' ? 1.25 : 1.15;
  }

  propAsset(type: ObjectType): AssetGeometry {
    return this.resolvers.props(type);
  }

  speciesAsset(id: SpeciesId): AssetGeometry {
    return this.resolvers.species(id);
  }

  variantIndices(): AssetResolvers['indices'] {
    return this.resolvers.indices;
  }

  variantLabels(): AssetResolvers['labels'] {
    return this.resolvers.labels;
  }

  setQuality(settings: QualitySettings): void {
    this.weatherFx.setBudget(settings.maxClouds, settings.maxDrops);
    this.wildlife.setBudget(settings.wildlifeCapacity);
  }

  setEnvironment(env: Environment): void {
    this.planet.update(env);
  }

  syncObjects(objects: PlacedObject[], env: Environment, animateNew = true): void {
    this.props.sync(objects, env, animateNew);
  }

  flashPlacement(dir: [number, number, number], type?: ObjectType): void {
    this.placementFx.trigger(dir, this.terrainConfig, this.seed, type);
  }

  setHoverPreview(dir: [number, number, number] | null, type?: ObjectType | null): void {
    this.placementFx.setHover(dir, this.terrainConfig, this.seed, type);
  }

  resetCamera(): void {
    this.view.camera.position.set(0, 1.8, 4.4);
    this.view.camera.lookAt({ x: 0, y: 0, z: 0 });
    this.orbit.update();
  }

  placementState(): Array<{ active: boolean; age: number; progress: number }> {
    return this.placementFx.snapshot();
  }

  syncWildlife(agents: WildlifeAgent[]): void {
    this.wildlife.sync(agents, this.terrainConfig, this.seed);
  }

  syncCiv(civ: CivState): void {
    this.civRenderer.sync(civ, this.terrainConfig, this.seed);
    this.planet.setSeasonFrozen(civ.lakeFrozen);
  }

  setWeather(type: WeatherType, intensity: number): void {
    this.weatherFx.setWeather(type, intensity);
    this.applyBiomeLighting(type);
  }

  update(deltaSeconds: number): void {
    this.weatherFx.update(deltaSeconds);
    this.asteroids.update(deltaSeconds);
    this.props.update(deltaSeconds);
    this.wildlife.update(deltaSeconds);
    this.civRenderer.update(deltaSeconds);
    this.placementFx.update(deltaSeconds);
  }

  updateCamera(): void {
    this.orbit.update();
  }
}

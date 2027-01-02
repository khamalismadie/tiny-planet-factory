import { AmbientLight, DirectionalLight, View3D } from '@pixi/3d';
import { OrbitCamera } from '@pixi/3d/extras';
import type { QualitySettings } from '../app/quality';
import { DEFAULT_TERRAIN_CONFIG, type Environment, type ObjectType, type PlacedObject, type SpeciesId, type TerrainConfig, type WeatherType, type WildlifeAgent } from '../sim/types';
import type { CivState } from '../sim/civ/types';
import { SphericalQuadtreeLOD, type LodSnapshot, type Vec3 } from '../sim/civ/lod';
import { AsteroidBelt } from './AsteroidBelt';
import { AtmosphereHalo } from './AtmosphereHalo';
import { CivRenderer } from './CivRenderer';
import { DisasterRenderer } from './DisasterRenderer';
import { createAssetResolvers, type AssetGeometry, type AssetResolvers } from './assetGeometry';
import { PlanetMesh, type BiomePalette } from './PlanetMesh';
import { PlacementFx } from './PlacementFx';
import { PropRenderer } from './PropRenderer';
import { normalizeTerrainForRender } from './terrain';
import { generateProceduralVegetation } from './vegetationDistribution';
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
  private readonly atmosphere: AtmosphereHalo;
  private readonly disasters: DisasterRenderer;
  private shakeTimer = 0;
  private shakeDuration = 0.12;
  private shakeAmp = 0.02;
  private lastShakeX = 0;
  private lastShakeY = 0;
  private hitStopTimer = 0;
  private readonly lod: SphericalQuadtreeLOD;
  private lastLod: LodSnapshot;
  private floraDensity = 1;
  private seed: number;
  private planetId: string;
  private biomePalette?: BiomePalette;
  private terrainConfig: TerrainConfig = { ...DEFAULT_TERRAIN_CONFIG };
  private readonly sun: DirectionalLight;
  private readonly rim: DirectionalLight;
  private readonly ambient: AmbientLight;
  private floraCacheKey = '';
  private proceduralFlora: PlacedObject[] = [];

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

    this.sun = new DirectionalLight({ color: 0xfff2d8, intensity: 3.05 });
    this.sun.position.set(4.2, 6.2, 4.8);
    this.sun.lookAt({ x: 0, y: 0, z: 0 });
    // Cool counter-light carves crisp low-poly silhouette against the starry nebula backdrop.
    this.rim = new DirectionalLight({ color: 0x8dd2ff, intensity: 1.25 });
    this.rim.position.set(-5.2, 2.2, -4.2);
    this.rim.lookAt({ x: 0, y: 0, z: 0 });
    this.ambient = new AmbientLight({ color: 0x6c88b8, intensity: 0.38 });
    this.view.root.addChild(this.sun, this.rim, this.ambient);

    this.planet = new PlanetMesh(seed, settings.planetDetail, renderTerrain, planetId, palette);
    const craterFn = (nx: number, ny: number, nz: number) => this.planet.craterOffset(nx, ny, nz);
    this.props = new PropRenderer(this.view, seed, settings.propCapacity, renderTerrain, this.resolvers.props);
    this.props.setCraterOffset(craterFn);
    this.wildlife = new WildlifeRenderer(this.view, settings.wildlifeCapacity, this.resolvers.species);
    this.weatherFx = new WeatherFx(this.view, seed, settings.maxClouds, settings.maxDrops, renderTerrain);
    this.weatherFx.setBiomeTint(planetId);
    this.asteroids = new AsteroidBelt(this.view);
    this.asteroids.setBiomeTint(planetId);
    this.civRenderer = new CivRenderer(this.view);
    this.civRenderer.setCraterOffset(craterFn);
    this.atmosphere = new AtmosphereHalo(this.view, 1.11);
    this.disasters = new DisasterRenderer(this.view);
    this.placementFx = new PlacementFx(this.view);
    this.lod = new SphericalQuadtreeLOD(seed);
    this.lastLod = this.lod.snapshot();
    this.applyQualityBudgets(settings);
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
    this.floraCacheKey = '';
    this.proceduralFlora = [];
    this.lod.reset(seed);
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

  setPreviewMountainVariant(_index: number | null): void {
    // Reserved for debug asset gallery preview compatibility.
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

  private applyQualityBudgets(settings: QualitySettings): void {
    this.floraDensity = settings.tier === 'low' ? 0.42 : settings.tier === 'medium' ? 0.72 : 1.0;
    this.weatherFx.setBudget(settings.maxClouds, settings.maxDrops);
    this.wildlife.setBudget(settings.wildlifeCapacity);
    this.asteroids.setMaxVisible(settings.tier === 'low' ? 4 : settings.tier === 'medium' ? 7 : 10);
    this.disasters.setQuality(settings.tier === 'low' ? 10 : settings.tier === 'medium' ? 16 : 24);
    // The subtle transparent halo costs one standalone draw call; omit it on low tier.
    this.atmosphere.setEnabled(settings.tier === 'high');
  }

  setQuality(settings: QualitySettings): void {
    this.applyQualityBudgets(settings);
    this.floraCacheKey = '';
  }

  setEnvironment(env: Environment): void {
    this.planet.update(env);
  }

  syncObjects(objects: PlacedObject[], env: Environment, animateNew = true, includeProceduralFlora = true): void {
    // Player-authored objects come first so fixed-size batches never hide them.
    // Procedural flora is render-only and never mutates saves or simulation state.
    if (includeProceduralFlora) {
      const climateKey = [env.temperature, env.water, env.humidity, env.fertility]
        .map((value) => Math.round(value / 5))
        .join(':');
      const terrainKey = [this.terrainConfig.amplitude, this.terrainConfig.frequency, this.terrainConfig.ridge, this.terrainConfig.seaLevel]
        .map((value) => value.toFixed(4))
        .join(':');
      const cacheKey = `${this.seed}:${this.planetId}:${terrainKey}:${climateKey}:${this.floraDensity}`;
      if (cacheKey !== this.floraCacheKey) {
        this.proceduralFlora = generateProceduralVegetation(this.seed, this.planetId, env, this.terrainConfig, this.floraDensity);
        this.floraCacheKey = cacheKey;
      }
      this.props.sync([...objects, ...this.proceduralFlora], env, animateNew);
    } else {
      this.props.sync(objects, env, animateNew);
    }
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
    this.atmosphere.sync(civ.equilibrium);
    this.disasters.sync(civ.disasters, this.terrainConfig, this.seed);
  }

  applyCrater(dir: [number, number, number]): void {
    this.planet.applyCrater(dir);
  }

  replayCraters(dirs: Array<[number, number, number]>): void {
    for (const d of dirs) this.planet.applyCrater(d);
  }

  get isHitStopped(): boolean {
    return this.hitStopTimer > 0;
  }

  lodSnapshot(): LodSnapshot {
    return this.lastLod;
  }

  triggerHitStop(seconds = 0.06): void {
    this.hitStopTimer = Math.max(this.hitStopTimer, seconds);
  }

  triggerShake(amplitude = 0.02, duration = 0.12): void {
    this.shakeAmp = amplitude;
    this.shakeDuration = Math.max(0.05, duration);
    this.shakeTimer = Math.max(this.shakeTimer, this.shakeDuration);
  }

  setWeather(type: WeatherType, intensity: number): void {
    this.weatherFx.setWeather(type, intensity);
    this.applyBiomeLighting(type);
  }

  update(deltaSeconds: number): void {
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - deltaSeconds);
      return;
    }
    this.weatherFx.update(deltaSeconds);
    this.asteroids.update(deltaSeconds);
    this.props.update(deltaSeconds);
    this.wildlife.update(deltaSeconds);
    this.civRenderer.update(deltaSeconds);
    this.atmosphere.update(deltaSeconds);
    this.disasters.update(deltaSeconds);
    this.placementFx.update(deltaSeconds);
    if (this.lastShakeX !== 0 || this.lastShakeY !== 0) {
      this.view.camera.position.set(
        this.view.camera.position.x - this.lastShakeX,
        this.view.camera.position.y - this.lastShakeY,
        this.view.camera.position.z,
      );
      this.lastShakeX = 0;
      this.lastShakeY = 0;
    }
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - deltaSeconds);
      const decay = Math.exp(-((this.shakeDuration - this.shakeTimer) / this.shakeDuration) * 3.5);
      const sx = Math.sin(this.shakeTimer * 180) * this.shakeAmp * decay;
      const sy = Math.cos(this.shakeTimer * 210) * this.shakeAmp * decay;
      this.view.camera.position.set(
        this.view.camera.position.x + sx,
        this.view.camera.position.y + sy,
        this.view.camera.position.z,
      );
      this.lastShakeX = sx;
      this.lastShakeY = sy;
    }
  }

  updateCamera(): void {
    this.orbit.update();
    const cx = this.view.camera.position.x;
    const cy = this.view.camera.position.y;
    const cz = this.view.camera.position.z;
    const dist = Math.hypot(cx, cy, cz) || 1;
    const camDir: Vec3 = [cx / dist, cy / dist, cz / dist];
    const maxLod = this.quality.tier === 'low' ? 3 : this.quality.tier === 'medium' ? 4 : 5;
    this.lastLod = this.lod.update([cx, cy, cz], maxLod, 1.08);
    this.props.setCameraState(camDir, dist);
    this.civRenderer.setCameraState(camDir, dist);
    this.wildlife.setCameraState(camDir, dist);
  }
}

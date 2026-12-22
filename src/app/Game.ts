import { Application, UPDATE_PRIORITY } from 'pixi.js';
import { advancedSnapshot } from '../sim/advanced';
import { ensureEventState } from '../content/missions';
import { OBJECT_DEFS, OBJECT_ORDER, UNLOCK_LEVEL } from '../content/objects';
import { SPECIES_DEFS, SPECIES_ORDER } from '../content/species';
import { WEATHER_DEFS } from '../content/weather';
import { restorationMilestones } from '../sim/insights';
import { missionView } from '../sim/campaign';
import { CAMPAIGN, campaignMissionForLevel, MISSION_TYPE_LABELS } from '../sim/campaignRules';
import { scoreHabitat } from '../sim/eco/habitat';
import { ecosystemConfigFor, ecosystemConfigOf, foodWebLinks, guildStatus, isSupportedPlanet, supportedPlanetIds } from '../sim/eco/guilds';
import { habitatContextFor } from '../sim/eco/manager';
import { placeObject, createPlanet, planetNameFromSeed, simulateTick, STAGE_NAMES, TICK_MS } from '../sim/engine';
import { decodePlanetDna, encodePlanetDna, type PlanetDnaCodes } from '../sim/dna';
import { migratePlanet } from '../sim/migrate';
import { ERAS, eraForLevel, MAX_LEVEL } from '../sim/progression';
import type { ObjectType, PlanetState, SpeciesId } from '../sim/types';
import { ASSET_GEOMETRY, PROP_VARIANT_LABELS, SPECIES_GEOMETRY, SPECIES_SCALE, SPECIES_VARIANT_LABELS, propVariantIndex, speciesVariantIndex } from '../render/assetGeometry';
import { detectQuality, QUALITY, type QualitySettings, type QualityTier } from './quality';
import { PerfMonitor } from './PerfMonitor';
import { QaProbe, type QaReport } from './QaProbe';
import { Hud } from '../ui/Hud';
import { MainMenu, type MainMenuInfo, type PlanetChoice } from '../ui/MainMenu';
import { Tutorial, type TutorialSignals } from '../ui/tutorial';
import { SurfaceInput } from '../input/SurfaceInput';
import { SaveStore } from '../persistence/SaveStore';
import { GameScene } from '../render/Scene';
import { registerPwa } from '../pwa/register';
import { Telemetry } from '../telemetry';

const colorHex = (value: number): string => `#${value.toString(16).padStart(6, '0')}`;
const ORIGINAL_PROP_SCALES = Object.fromEntries(
  OBJECT_ORDER.map((type) => [type, OBJECT_DEFS[type].scale]),
) as Record<ObjectType, number>;
const ORIGINAL_SPECIES_SCALES = { ...SPECIES_SCALE };

export class Game {
  private readonly app: Application;
  private readonly store = new SaveStore();
  private readonly telemetry = new Telemetry();
  private readonly tutorial = new Tutorial();
  private scene!: GameScene;
  private hud!: Hud;
  private menu!: MainMenu;
  private menuOpen = false;
  private menuWasPaused = false;
  private hadSave = false;
  private state!: PlanetState;
  private settings!: QualitySettings;
  private perf!: PerfMonitor;
  private selected: ObjectType | null = 'grass';
  private paused = false;
  private accumulator = 0;
  private saveHandle = 0;
  private drawCalls = 0;
  private lastDraws = 0;
  private envHistory: Array<{ tick: number; fertility: number; water: number; biodiversity: number; health: number }> = [];
  private ecoSnapshot: { tick: number; stage: number; level: number; fertility: number; water: number; biodiversity: number; health: number; objects: number; species: number } | null = null;
  private readonly journalKey = 'tpf.journal.v1';
  private journal: Array<{ tick: number; text: string }> = [];
  private achievedMilestones = new Set<string>();
  private frameCount = 0;
  private perfTimer = 0;
  private perfOverlay: HTMLElement | null = null;
  private contextLost = false;
  private gl: WebGL2RenderingContext | null = null;
  private contextExt: { loseContext(): void; restoreContext(): void } | null = null;
  private readonly bootStart: number;
  private bootMs = 0;
  private qa: QaProbe | null = null;
  private qaReport: QaReport | null = null;
  private qaPanel: HTMLElement | null = null;
  private campaignPanel: HTMLElement | null = null;
  private previewBackup: PlanetState | null = null;
  private sessionEnded = false;
  private walkEnabled = false;
  private readonly walkKeys = new Set<string>();
  private walkLook = { yaw: 0, pitch: 0.2, dist: 4, x: 0, y: 0 };
  private walkPointerHandler: ((event: Event) => void) | null = null;
  private gallerySelection: string | null = null;
  private galleryPreviewToken = 0;

  private constructor(app: Application, bootStart: number) {
    this.app = app;
    this.bootStart = bootStart;
  }

  static async create(container: HTMLElement, bootStart = performance.now()): Promise<Game> {
    const app = new Application();
    await app.init({
      resizeTo: window,
      backgroundColor: 0x0d1117,
      antialias: QUALITY[detectQuality()].tier !== 'low',
    });
    container.appendChild(app.canvas);

    const game = new Game(app, bootStart);
    await game.bootstrap();
    return game;
  }

  private async bootstrap(): Promise<void> {
    this.loadJournal();
    const saved = await this.store.load();
    const params = new URLSearchParams(location.search);
    const requestedSeed = Number(params.get('seed'));
    const seed = params.has('seed') && Number.isFinite(requestedSeed)
      ? requestedSeed >>> 0
      : Math.floor(Math.random() * 0xffffffff);
    const requestedPlanet = params.get('planet');
    const planetId = isSupportedPlanet(requestedPlanet) ? requestedPlanet : 'terra';
    const usableSave = saved && (!requestedPlanet || saved.planetId === planetId) ? saved : null;
    this.hadSave = !!usableSave;
    this.state = usableSave ?? createPlanet(seed, planetNameFromSeed(seed), planetId);
    this.state.events = ensureEventState(this.state.events);
    this.achievedMilestones = new Set(restorationMilestones(this.state).filter((m) => m.achieved).map((m) => m.id));
    if (params.has('qa')) {
      const qaObjects = Number(params.get('qaObjects') ?? 0);
      if (Number.isFinite(qaObjects) && qaObjects > 0) {
        this.populateQaObjects(Math.min(96, Math.floor(qaObjects)));
      }
    }
    this.settings = QUALITY[detectQuality()];
    this.perf = new PerfMonitor(this.settings.tier);
    this.perfOverlay = document.getElementById('perf');
    if (params.has('perf') || import.meta.env.DEV) {
      this.perfOverlay?.classList.add('show');
    }
    if (params.has('qa')) {
      const seconds = Number(params.get('qaSeconds') ?? 45);
      const duration = Math.max(1, Math.min(180, Number.isFinite(seconds) ? seconds : 45));
      this.qa = new QaProbe(duration * 1000, () => this.qaContext());
      this.qaPanel = document.getElementById('qa');
      this.qaPanel?.classList.add('show');
      document.getElementById('qa-copy')?.addEventListener('click', () => {
        void this.copyQaReport().then((copied) => {
          const status = document.getElementById('qa-status');
          if (status) status.textContent = copied ? 'Hasil QA tersalin ke clipboard.' : 'Salin gagal; pilih teks secara manual.';
        });
      });
      document.getElementById('qa-close')?.addEventListener('click', () => this.qaPanel?.classList.remove('show'));
    }
    document.getElementById('walk-mode-btn')?.addEventListener('click', () => this.toggleWalkMode());
    document.getElementById('gallery-btn')?.addEventListener('click', () => this.toggleGallery());
    document.getElementById('gallery-close')?.addEventListener('click', () => document.getElementById('gallery-modal')?.classList.add('hidden'));
    document.getElementById('guide-btn')?.addEventListener('click', () => document.getElementById('menu-guide')?.click());
    const skipMenu = params.has('debug') || params.has('qa') || params.has('campaign') || params.has('planet') || params.get('menu') === '0';
    const tutorialParam = params.get('tutorial');
    if (tutorialParam === '1') this.tutorial.reset();
    else if (tutorialParam === '0' || skipMenu) this.tutorial.disable();
    else if (!this.tutorial.isCompleted && (!this.hadSave || this.tutorial.isStarted)) this.tutorial.start();
    this.buildScene();
    this.buildHud();
    this.buildMenu();
    this.setupCampaignPanel(params.has('campaign'));
    this.setupEcopediaPanel();
    this.buildInput();
    this.instrument();
    this.bindLifecycle();

    if (!this.store.persistent) this.hud.notify('Penyimpanan tidak tersedia; progres hanya di memori.', true);
    this.hud.notify('Pilih objek, lalu ketuk permukaan planet untuk meletakkannya.');

    registerPwa((message) => this.hud.notify(message, true));

    if (skipMenu) this.menu.hide();
    else this.openMenu();
  }

  private buildScene(): void {
    this.scene = new GameScene(this.state.seed, this.settings, this.state.terrainConfig, this.state.planetId);
    this.app.stage.addChild(this.scene.view);
    this.scene.setEnvironment(this.state.environment);
    this.scene.syncObjects(this.state.objects, this.state.environment, false);
    this.scene.setWeather(this.state.weather.type, this.state.weather.intensity);
    this.app.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.contextLost = true;
      this.telemetry.record('context_loss', { tick: this.state?.tick ?? 0 });
    });
    this.app.canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.hud?.notify('Konteks grafis pulih.');
    });
  }

  private rebuildScene(): void {
    // Reuse the renderer and GPU buffers: recreating View3D during a context
    // loss can invalidate shader resources on constrained devices.
    this.scene.reseed(this.state.seed, this.state.terrainConfig, this.state.planetId);
    this.refreshScene();
  }

  private refreshScene(): void {
    this.scene.setEnvironment(this.state.environment);
    this.scene.syncObjects(this.state.objects, this.state.environment, false);
    this.scene.syncWildlife(this.state.fauna?.agents ?? []);
    this.scene.setWeather(this.state.weather.type, this.state.weather.intensity);
  }

  private populateQaObjects(count: number): void {
    const angle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      const y = 1 - 2 * (i + 0.5) / count;
      const radius = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = angle * i;
      placeObject(this.state, OBJECT_ORDER[i % OBJECT_ORDER.length], [
        Math.cos(theta) * radius,
        y,
        Math.sin(theta) * radius,
      ]);
    }
  }

  private buildHud(): void {
    this.hud = new Hud({
      onSelect: (type) => this.select(type),
      onPause: (paused) => {
        this.paused = paused;
        this.hud.notify(paused ? 'Simulasi dijeda.' : 'Simulasi dilanjutkan.');
      },
      onMenu: () => this.openMenu(),
      onCopyDna: () => this.dnaCodes(),
      onDnaOpened: () => {
        const tip = this.tutorial.markTip('dna');
        if (tip) this.hud.notify(tip);
      },
      onLoadDna: (code) => this.loadDna(code),
      onPreviewDna: (code) => this.previewDna(code),
      onCloseDna: () => this.restorePreview(),
      onDuplicateDna: () => this.duplicatePlanet(),
      onRemixDna: () => this.remixPlanet(),
      onNewPlanet: () => this.newPlanet(),
      onTelemetryChange: (enabled) => this.telemetry.setOptIn(enabled),
      onTelemetryExport: () => this.telemetry.exportJson(),
      onTelemetryClear: () => this.telemetry.clear(),
    });
    this.hud.setTelemetryEnabled(this.telemetry.optedIn);
    this.syncHud();
  }

  private buildMenu(): void {
    this.menu = new MainMenu({
      onContinue: () => {
        if (!this.hadSave) this.newPlanet();
        this.closeMenu();
      },
      onNew: () => {
        this.newPlanet();
        this.closeMenu();
      },
      onDna: () => {
        this.closeMenu();
        this.hud.openDna();
      },
      onPlanet: (planetId) => {
        if (planetId === this.state.planetId) return;
        this.switchPlanet(planetId);
        this.menu?.update(this.menuInfo());
      },
      onQuality: (tier) => this.setQuality(tier),
      onReplayTutorial: () => this.replayTutorial(),
      onClose: () => this.closeMenu(),
      onEcopedia: () => this.openEcopedia(),
    });
  }

  private menuPlanets(): PlanetChoice[] {
    return supportedPlanetIds().map((id) => {
      const config = ecosystemConfigFor(id)!;
      return {
        id,
        name: config.name,
        subtitle: config.subtitle,
        colors: {
          primary: colorHex(config.palette.primary),
          water: colorHex(config.palette.water),
          accent: colorHex(config.palette.accent),
        },
        active: id === this.state.planetId,
      };
    });
  }

  private menuInfo(): MainMenuInfo {
    return {
      hasSave: this.hadSave,
      planetName: this.state.name,
      planetId: this.state.planetId,
      planets: this.menuPlanets(),
      stageLabel: `Tahap ${this.state.stage} — ${STAGE_NAMES[this.state.stage]}`,
      objects: this.state.objects.length,
      tick: this.state.tick,
      quality: this.settings.tier,
    };
  }

  private openMenu(): void {
    if (this.menuOpen) return;
    this.menuWasPaused = this.paused;
    this.menuOpen = true;
    this.menu.show(this.menuInfo());
    this.telemetry.record('menu_open', { tick: this.state.tick });
  }

  private closeMenu(): void {
    if (!this.menuOpen) return;
    this.menuOpen = false;
    this.menu.hide();
    this.paused = this.menuWasPaused;
  }

  private loadJournal(): void {
    try {
      const raw = localStorage.getItem(this.journalKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return;
      this.journal = parsed
        .filter((entry): entry is { tick: number; text: string } =>
          !!entry && typeof entry === 'object' && typeof (entry as any).tick === 'number' && typeof (entry as any).text === 'string')
        .slice(-50);
    } catch {
      this.journal = [];
    }
  }

  private logJournal(text: string): void {
    const entry = { tick: this.state.tick, text };
    const last = this.journal[this.journal.length - 1];
    if (last && last.text === text) return;
    this.journal.push(entry);
    if (this.journal.length > 50) this.journal.shift();
    try { localStorage.setItem(this.journalKey, JSON.stringify(this.journal)); } catch { /* ignore */ }
  }

  private recordEnvHistory(): void {
    const s = this.state;
    const last = this.envHistory[this.envHistory.length - 1];
    if (last && s.tick - last.tick < 5) return;
    this.envHistory.push({
      tick: s.tick,
      fertility: s.environment.fertility,
      water: s.environment.water,
      biodiversity: s.environment.biodiversity,
      health: s.ecosystem.health,
    });
    if (this.envHistory.length > 24) this.envHistory.shift();
  }

  private async openEcopedia(): Promise<void> {
    const content = document.getElementById('ecopedia-content');
    if (content) {
      const { renderEcopediaHtml } = await import('../ui/ecopediaView');
      content.innerHTML = renderEcopediaHtml(this.state, this.ecoSnapshot, this.envHistory, this.journal, {
        online: navigator.onLine,
        swController: !!navigator.serviceWorker?.controller,
        persistentSave: this.store.persistent,
      });
    }
    this.menu?.openEcopedia();
  }

  private setupCampaignPanel(open: boolean): void {
    this.campaignPanel = document.getElementById('campaign-modal');
    document.getElementById('campaign-close')?.addEventListener('click', () => this.campaignPanel?.classList.add('hidden'));
    this.campaignPanel?.addEventListener('click', (event) => {
      if (event.target === this.campaignPanel) this.campaignPanel?.classList.add('hidden');
    });
    if (open) void this.openCampaignPanel();
  }

  private setupEcopediaPanel(): void {
    document.getElementById('ecopedia-snapshot')?.addEventListener('click', () => {
      const s = this.state;
      this.ecoSnapshot = {
        tick: s.tick,
        stage: s.stage,
        level: s.progression.level,
        fertility: s.environment.fertility,
        water: s.environment.water,
        biodiversity: s.environment.biodiversity,
        health: s.ecosystem.health,
        objects: s.objects.length,
        species: s.fauna?.discovered.length ?? 0,
      };
      this.hud.notify('Snapshot ekologi disimpan.');
      this.openEcopedia();
    });
    document.getElementById('ecopedia-clear-snapshot')?.addEventListener('click', () => {
      this.ecoSnapshot = null;
      this.hud.notify('Snapshot ekologi dihapus.');
      this.openEcopedia();
    });
    document.getElementById('ecopedia-journal-export')?.addEventListener('click', async () => {
      const payload = {
        app: 'Tiny Planet Factory',
        exportedAt: new Date().toISOString(),
        planetId: this.state.planetId,
        tick: this.state.tick,
        journal: this.journal,
      };
      try {
        await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
        this.hud.notify('Jurnal ekologi disalin.');
      } catch {
        this.hud.notify('Gagal menyalin jurnal.', true);
      }
    });
  }

  private async openCampaignPanel(): Promise<void> {
    const list = document.getElementById('campaign-list');
    if (!list) return;
    const { campaignCopy } = await import('../content/campaignCopy');
    const level = this.state.progression.level;
    list.innerHTML = ERAS.map((era) => {
      const rows = CAMPAIGN.filter((mission) => mission.level >= era.start && mission.level <= era.end)
        .map((mission) => {
          const copy = campaignCopy(mission.level);
          const status = mission.locked
            ? 'locked'
            : mission.level < level || (mission.level === level && this.state.mission.status === 'complete')
              ? 'done'
              : mission.level === level
                ? 'current'
                : '';
          const mark = status === 'done' ? '✓ ' : mission.locked ? '🔒 ' : '';
          return `<div class="campaign-row ${status}"><span class="lv">${mission.level}</span><span class="title">${mark}${mission.title}</span><span class="goal">${copy.target}</span></div>`;
        })
        .join('');
      return `<div class="campaign-era">Era ${era.index + 1} — ${era.name} · Lv ${era.start}–${era.end}</div>${rows}`;
    }).join('');
    this.campaignPanel?.classList.remove('hidden');
  }

  private buildInput(): void {
    new SurfaceInput(this.scene.view, this.scene.planet.mesh, {
      getSelectedType: () => this.selected,
      onPlace: (type, dir) => this.place(type, dir),
      onInspect: (dir) => {
        const count = this.state.objects.filter((object) =>
          Math.hypot(object.dir[0] - dir[0], object.dir[1] - dir[1], object.dir[2] - dir[2]) < 0.2,
        ).length;
        this.hud.notify(
          `Suhu ${this.state.environment.temperature.toFixed(1)}° · Air ${Math.round(this.state.environment.water)} · Objek di area: ${count}`,
        );
      },
    });
  }

  private toggleGallery(): void {
    const modal = document.getElementById('gallery-modal');
    const list = document.getElementById('gallery-list');
    const btn = document.getElementById('gallery-btn');
    if (modal?.classList.toggle('hidden')) {
      btn?.classList.remove('active');
      return;
    }
    btn?.classList.add('active');
    if (list) this.renderGallery(list);
  }

  private renderGallery(list: HTMLElement): void {
    const items = [
      ...SPECIES_ORDER.map((id) => ({ key: `species:${id}`, label: SPECIES_DEFS[id].label })),
      ...OBJECT_ORDER.map((type) => ({ key: `object:${type}`, label: OBJECT_DEFS[type].label })),
    ];
    list.innerHTML = items
      .map((item) => `<button type="button" class="gallery-item" data-gallery-item="${item.key}">${item.label}</button>`)
      .join('');
    list.querySelectorAll<HTMLButtonElement>('[data-gallery-item]').forEach((button) => {
      button.addEventListener('click', () => this.selectGalleryItem(button.dataset.galleryItem ?? '', list));
    });
    const initial = items.some((item) => item.key === this.gallerySelection) ? this.gallerySelection! : items[0].key;
    this.selectGalleryItem(initial, list);
  }

  private async selectGalleryItem(key: string, list: HTMLElement): Promise<void> {
    const [kind, id] = key.split(':');
    let asset;
    let label = '';
    let variant = '';
    if (kind === 'species' && SPECIES_ORDER.includes(id as SpeciesId)) {
      const species = id as SpeciesId;
      asset = SPECIES_GEOMETRY[species];
      label = SPECIES_DEFS[species].label;
      variant = SPECIES_VARIANT_LABELS[species][0];
    } else if (kind === 'object' && OBJECT_ORDER.includes(id as ObjectType)) {
      const type = id as ObjectType;
      asset = ASSET_GEOMETRY[type];
      label = OBJECT_DEFS[type].label;
      variant = PROP_VARIANT_LABELS[type][0];
    }
    if (!asset) return;

    this.gallerySelection = key;
    list.querySelectorAll<HTMLButtonElement>('[data-gallery-item]').forEach((button) => {
      button.classList.toggle('active', button.dataset.galleryItem === key);
    });
    const stage = document.getElementById('gallery-preview-image');
    const name = document.getElementById('gallery-preview-name');
    if (name) name.textContent = label;
    const tag = document.getElementById('gallery-preview-variant');
    if (tag) tag.textContent = variant;
    const token = ++this.galleryPreviewToken;
    const { galleryPreviewSvg } = await import('../render/GalleryPreview');
    if (token !== this.galleryPreviewToken) return;
    if (stage) stage.innerHTML = galleryPreviewSvg(asset);
  }

  private toggleWalkMode(): void {
    this.walkEnabled = !this.walkEnabled;
    const button = document.getElementById('walk-mode-btn');
    button?.classList.toggle('active', this.walkEnabled);
    const orbit = this.scene.orbit;
    if (this.walkEnabled) {
      window.addEventListener('keydown', this.walkKeydown);
      window.addEventListener('keyup', this.walkKeyup);
      const canvas = document.querySelector('#app canvas') as HTMLElement | null;
      const rect = canvas?.getBoundingClientRect();
      const camera = this.scene.view.camera;
      const ox = camera.position.x - orbit.target.x;
      const oy = camera.position.y - orbit.target.y;
      const oz = camera.position.z - orbit.target.z;
      const len = Math.max(Math.hypot(ox, oy, oz), 0.01);
      this.walkLook = {
        yaw: Math.atan2(ox, -oz),
        pitch: Math.max(-1.2, Math.min(1.2, Math.asin(oy / len))),
        dist: Math.max(1.15, Math.min(6, len)),
        x: rect ? rect.left + rect.width / 2 : 0,
        y: rect ? rect.top + rect.height / 2 : 0,
      };
      this.walkPointerHandler = (event) => {
        const mouse = event as PointerEvent;
        const dx = mouse.clientX - this.walkLook.x;
        const dy = mouse.clientY - this.walkLook.y;
        this.walkLook.x = mouse.clientX;
        this.walkLook.y = mouse.clientY;
        this.walkLook.yaw -= dx * 0.004;
        this.walkLook.pitch = Math.max(-1.2, Math.min(1.2, this.walkLook.pitch - dy * 0.004));
      };
      canvas?.addEventListener('pointermove', this.walkPointerHandler as unknown as EventListener);
      orbit.enabled = false;
      orbit.enableDamping = false;
      orbit.minDistance = 1.15;
      orbit.maxDistance = 6;
      this.hud.notify('FPS: planet diam, kamera mengitari. Mouse/Arrow putar, W/S zoom, Space/Shift naik-turun. Klik lagi keluar.', true);
    } else {
      window.removeEventListener('keydown', this.walkKeydown);
      window.removeEventListener('keyup', this.walkKeyup);
      const canvas = document.querySelector('#app canvas');
      if (this.walkPointerHandler) canvas?.removeEventListener('pointermove', this.walkPointerHandler);
      this.walkPointerHandler = null;
      this.walkLook = { yaw: 0, pitch: 0.2, dist: 4, x: 0, y: 0 };
      this.walkKeys.clear();
      orbit.enabled = true;
      orbit.enableDamping = true;
      orbit.minDistance = 2.2;
      orbit.maxDistance = 9;
      this.hud.notify('Jalan dimatikan.', true);
    }
  }

  private walkKeydown = (event: KeyboardEvent): void => {
    if (!this.walkEnabled) return;
    const key = event.code;
    this.walkKeys.add(key);
    event.preventDefault();
  };

  private walkKeyup = (event: KeyboardEvent): void => {
    if (!this.walkEnabled) return;
    this.walkKeys.delete(event.code);
    event.preventDefault();
  };

  private walkUpdate(deltaSeconds: number): void {
    if (!this.walkEnabled) return;
    const camera = this.scene.view.camera;
    const target = this.scene.orbit.target;
    const look = this.walkLook;
    const turn = 1.1 * deltaSeconds;
    const rise = 0.9 * deltaSeconds;
    const zoom = 2.4 * deltaSeconds;
    for (const key of this.walkKeys) {
      if (key === 'ArrowLeft' || key === 'KeyA') look.yaw -= turn;
      if (key === 'ArrowRight' || key === 'KeyD') look.yaw += turn;
      if (key === 'ArrowUp' || key === 'Space') look.pitch = Math.min(1.2, look.pitch + rise);
      if (key === 'ArrowDown' || key === 'ShiftLeft') look.pitch = Math.max(-1.2, look.pitch - rise);
      if (key === 'KeyW') look.dist = Math.max(1.15, look.dist - zoom);
      if (key === 'KeyS') look.dist = Math.min(6, look.dist + zoom);
    }
    const cp = Math.cos(look.pitch);
    camera.position.set(
      target.x + Math.sin(look.yaw) * cp * look.dist,
      target.y + Math.sin(look.pitch) * look.dist,
      target.z - Math.cos(look.yaw) * cp * look.dist,
    );
    camera.lookAt(target);
  }

  private instrument(): void {
    this.gl = (this.app.renderer as unknown as { gl?: WebGL2RenderingContext }).gl ?? null;
    const gl = this.gl;
    if (gl) {
      this.contextExt = gl.getExtension('WEBGL_lose_context') as typeof this.contextExt;
      for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'] as const) {
        const original = gl[name].bind(gl);
        (gl as unknown as Record<string, unknown>)[name] = (...args: unknown[]) => {
          this.drawCalls++;
          return (original as (...a: unknown[]) => unknown)(...args);
        };
      }
    }
    this.app.ticker.add((ticker) => {
      this.scene.updateCamera();
      this.walkUpdate(ticker.deltaMS / 1000);
      this.scene.update(ticker.deltaMS / 1000);
      if (!this.paused && !this.menuOpen) {
        this.accumulator += ticker.deltaMS;
        let guard = 0;
        while (this.accumulator >= TICK_MS && guard++ < 5) {
          this.accumulator -= TICK_MS;
          this.tickOnce();
        }
      }
      if (!this.bootMs) {
        this.bootMs = performance.now() - this.bootStart;
        const bootData = {
          bootMs: Math.round(this.bootMs),
          quality: this.settings.tier,
          dpr: window.devicePixelRatio,
          viewport: `${window.innerWidth}x${window.innerHeight}`,
        };
        this.telemetry.record('boot', bootData);
        this.telemetry.record('session_start', bootData);
        this.telemetry.record('objective_shown', this.telemetryContext());
      }
      this.perf.add(ticker.deltaMS);
      this.qa?.add(ticker.deltaMS);
      const qaReport = this.qa?.tick(performance.now());
      if (qaReport) this.finishQa(qaReport);
      this.frameCount++;
      if (this.frameCount % 120 === 0 && this.perf.evaluate()) {
        const from = this.settings.tier;
        this.settings = QUALITY[this.perf.tier];
        this.scene.setQuality(this.settings);
        this.telemetry.record('quality_downgrade', { from, to: this.settings.tier, p95ms: Number(this.perf.snapshot().p95ms.toFixed(1)) });
      }
      this.perfTimer += ticker.deltaMS;
      if (this.perfTimer >= 500 && this.perfOverlay?.classList.contains('show')) {
        this.perfTimer = 0;
        const snap = this.perf.snapshot();
        this.perfOverlay.textContent =
          `FPS ${snap.fps.toFixed(0)} · p50 ${snap.p50ms.toFixed(1)}ms · p95 ${snap.p95ms.toFixed(1)}ms\n` +
          `Quality ${this.settings.label}${snap.adaptive ? ' (auto)' : ''} · draws ${this.lastDraws}`;
      }
      this.lastDraws = this.drawCalls;
      this.drawCalls = 0;
    }, undefined, UPDATE_PRIORITY.HIGH);

    const debug = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');
    if (debug) {
      (window as unknown as Record<string, unknown>).__game = {
        state: () => this.state,
        campaign: () => {
          const view = missionView(this.state);
          return {
            level: this.state.progression.level,
            maxLevel: MAX_LEVEL,
            xp: this.state.progression.xp,
            era: eraForLevel(this.state.progression.level).name,
            mission: view,
            missionId: campaignMissionForLevel(this.state.progression.level).id,
            typeLabel: MISSION_TYPE_LABELS[view.type],
            total: CAMPAIGN.length,
            eras: ERAS.length,
            lockedFrom: CAMPAIGN.find((mission) => mission.locked)?.level ?? null,
            systems: advancedSnapshot(this.state),
          };
        },
        tutorial: () => ({ ...this.tutorial.view, completed: this.tutorial.isCompleted }),
        variants: () => ({ indices: this.scene.variantIndices(), labels: this.scene.variantLabels() }),
        findVariantSeed: (family: 'prop' | 'species', type: ObjectType | SpeciesId, targetIndex: number) => {
          for (const planetId of supportedPlanetIds()) {
            for (let seed = 1; seed <= 96; seed++) {
              const index = family === 'prop'
                ? propVariantIndex(type as ObjectType, seed, planetId)
                : speciesVariantIndex(type as SpeciesId, seed, planetId);
              if (index === targetIndex) return { planet: planetId, seed };
            }
          }
          return null;
        },
        eco: () => this.state.eco,
        cryo: () => this.state.eco.cryo,
        volcano: () => this.state.eco.volcano,
        ocean: () => this.state.eco.ocean,
        fungal: () => this.state.eco.fungal,
        sky: () => this.state.eco.sky,
        forest: () => this.state.eco.forest,
        foodWeb: () => ({
          guilds: SPECIES_ORDER.map((species) => ({
            species,
            agents: this.state.fauna?.agents.filter((agent) => agent.species === species).length ?? 0,
            status: guildStatus(this.state, species),
          })),
          links: foodWebLinks(this.state),
        }),
        ecoScore: (id: string) => {
          const config = ecosystemConfigOf(this.state);
          const definition = config?.species.find((entry) => entry.id === id);
          return config && definition ? scoreHabitat(definition, habitatContextFor(this.state, config)) : null;
        },
        setPropPreviewScale: (type: ObjectType, scale: number | null) => {
          OBJECT_DEFS[type].scale = scale === null
            ? ORIGINAL_PROP_SCALES[type]
            : Math.max(0.01, Math.min(1, scale));
          this.refreshScene();
        },
        previewSpecies: (id: SpeciesId, scale: number | null) => {
          SPECIES_SCALE[id] = scale === null
            ? ORIGINAL_SPECIES_SCALES[id]
            : Math.max(0.01, Math.min(1, scale));
          this.state.fauna.agents = [{
            id: 'qa-asset-preview',
            species: id,
            dir: [0, 0.38, 0.92],
            energy: 100,
            age: 0,
            cooldown: 0,
            generation: 1,
          }];
          this.refreshScene();
        },
        setCameraMinDistance: (distance: number) => {
          const orbit = this.scene.orbit as unknown as { minDistance: number; distance: number };
          orbit.minDistance = Math.max(1.45, Math.min(9, distance));
        },
        metrics: () => this.metrics(),
        qaReport: () => this.qaReport ?? this.qa?.report() ?? null,
        telemetry: () => this.telemetry.exportJson(),
        camera: () => ({
          azimuth: this.scene.orbit.azimuthAngle,
          polar: this.scene.orbit.polarAngle,
          distance: this.scene.orbit.distance,
          walk: this.walkEnabled,
          yaw: this.walkLook.yaw,
          pitch: this.walkLook.pitch,
          dist: this.walkLook.dist,
        }),
        orbitDebug: () => {
          const orbit = this.scene.orbit as unknown as { _gesture?: string; _pointers?: unknown[] };
          return { gesture: orbit._gesture, pointers: orbit._pointers?.length ?? 0 };
        },
        gl: () => this.gl,
        loseContext: () => this.contextExt?.loseContext(),
        restoreContext: () => this.contextExt?.restoreContext(),
        setQuality: (tier: QualityTier) => this.setQuality(tier),
        menuOpen: () => this.menuOpen,
        openMenu: () => this.openMenu(),
        closeMenu: () => this.closeMenu(),
        tick: (count = 1) => {
          this.perf.disableAdaptive();
          for (let i = 0; i < count; i++) this.tickOnce();
        },
        place: (type: ObjectType, dir: [number, number, number]) => {
          this.perf.disableAdaptive();
          this.place(type, dir);
        },
        placement: () => this.scene.placementState(),
        select: (type: ObjectType) => this.select(type),
        reset: (seed: number) => {
          this.state = createPlanet(seed >>> 0, planetNameFromSeed(seed >>> 0), this.state.planetId);
          this.selected = 'grass';
          this.rebuildScene();
          this.syncHud();
          this.queueSave();
        },
        setPlanet: (planetId: string, seed?: number) => this.switchPlanet(planetId, seed),
        dna: () => this.dnaCodes(),
        previewDna: (code: string) => this.previewDna(code),
        commitDna: (code: string) => this.loadDna(code),
        restoreDna: () => this.restorePreview(),
        wildlife: () => ({
          agents: this.state.fauna?.agents.length ?? 0,
          discovered: [...(this.state.fauna?.discovered ?? [])],
          extinct: [...(this.state.fauna?.extinct ?? [])],
          bySpecies: Object.fromEntries(
            SPECIES_ORDER.map((species) => [
              species,
              (this.state.fauna?.agents ?? []).filter((agent) => agent.species === species).length,
            ]),
          ),
        }),
      };
    }
  }

  private syncHud(): void {
    document.body.dataset.planet = this.state.planetId;
    const tip = this.tutorial.update(this.tutorialSignals());
    this.hud.setTutorialView(this.tutorial.view);
    this.hud.update(this.state, this.selected);
    if (tip) this.hud.notify(tip);
  }

  private tutorialSignals(): TutorialSignals {
    return {
      objects: this.state.objects.length,
      tick: this.state.tick,
      missionStatus: this.state.mission.status,
      level: this.state.progression.level,
      weather: this.state.weather.type,
      faunaAgents: this.state.fauna?.agents.length ?? 0,
    };
  }

  private replayTutorial(): void {
    this.tutorial.reset();
    this.closeMenu();
    this.syncHud();
    this.hud.notify('Panduan dimulai lagi.');
  }

  private select(type: ObjectType): void {
    if (!this.state.progression.unlockedObjects.includes(type)) {
      this.hud.notify(`${OBJECT_DEFS[type].label} terbuka di level ${UNLOCK_LEVEL[type]}.`, true);
      return;
    }
    this.selected = type;
    this.syncHud();
    this.hud.notify(`${this.hud.describeObject(type)}. Ketuk planet untuk menanam.`);
  }

  private place(type: ObjectType, dir: [number, number, number]): void {
    const object = placeObject(this.state, type, dir);
    if (!object) {
      this.hud.notify('Objek ini belum terbuka.', true);
      return;
    }
    this.scene.syncObjects(this.state.objects, this.state.environment);
    this.scene.flashPlacement(dir);
    this.syncHud();
    this.hud.notify(this.hud.describeObject(type));
    this.telemetry.record('placement', { type, total: this.state.objects.length, tick: this.state.tick });
    this.queueSave();
  }

  private tickOnce(): void {
    const missionBefore = this.state.mission.status;
    const completedBefore = new Set(
      Object.entries(this.state.events ?? {})
        .filter(([, progress]) => progress.status === 'complete')
        .map(([id]) => id),
    );
    const discoveredBefore = new Set(this.state.fauna?.discovered ?? []);
    const extinctBefore = new Set(this.state.fauna?.extinct ?? []);
    const stageBefore = this.state.stage;
    const levelBefore = this.state.progression.level;
    const seasonBefore = this.currentSeasonId();
    const result = simulateTick(this.state);
    this.recordEnvHistory();
    this.refreshScene();
    this.syncHud();
    if (this.state.warning) this.hud.notify(this.state.warning, true);
    else if (result.events.length) this.hud.notify(result.events[result.events.length - 1]);
    if (missionBefore === 'active' && this.state.mission.status === 'complete') {
      this.telemetry.record('mission_complete', this.telemetryContext());
      this.logJournal(`Misi selesai: ${this.state.mission.id}`);
    }
    if (this.state.stage !== stageBefore) {
      this.telemetry.record('stage_reached', this.telemetryContext({ from: stageBefore, to: this.state.stage }));
      this.telemetry.record('objective_shown', this.telemetryContext());
      this.logJournal(`Tahap naik ke ${this.state.stage}.`);
    }
    if (this.state.progression.level !== levelBefore) {
      this.telemetry.record('level_reached', this.telemetryContext({ from: levelBefore, to: this.state.progression.level }));
      this.logJournal(`Naik ke level ${this.state.progression.level}.`);
    }
    const seasonAfter = this.currentSeasonId();
    if (seasonAfter !== seasonBefore) {
      this.telemetry.record('season_change', this.telemetryContext({ from: seasonBefore, to: seasonAfter }));
    }
    for (const [id, progress] of Object.entries(this.state.events ?? {})) {
      if (progress.status === 'complete' && !completedBefore.has(id)) {
        this.telemetry.record('event_complete', { id, tick: this.state.tick });
        this.logJournal(`Event selesai: ${id}.`);
      }
    }
    for (const id of this.state.fauna?.discovered ?? []) {
      if (!discoveredBefore.has(id)) {
        this.telemetry.record('species_discovered', { id, tick: this.state.tick });
        this.logJournal(`Spesies ditemukan: ${id}.`);
      }
    }
    for (const id of this.state.fauna?.extinct ?? []) {
      if (!extinctBefore.has(id)) this.telemetry.record('species_extinct', { id, tick: this.state.tick });
    }
    for (const milestone of restorationMilestones(this.state)) {
      if (milestone.achieved && !this.achievedMilestones.has(milestone.id)) {
        this.achievedMilestones.add(milestone.id);
        this.logJournal(`Milestone: ${milestone.label}.`);
      }
    }
    this.queueSave();
  }

  private queueSave(): void {
    this.hadSave = true;
    window.clearTimeout(this.saveHandle);
    this.saveHandle = window.setTimeout(() => void this.store.save(this.state), 400);
  }

  private telemetryContext(extra: Record<string, string | number | boolean | null> = {}) {
    return {
      tick: this.state.tick,
      planetId: this.state.planetId,
      stage: this.state.stage,
      level: this.state.progression.level,
      seed: this.state.seed,
      elapsedMs: Math.round(performance.now() - this.bootStart),
      ...extra,
    };
  }

  private currentSeasonId(): string {
    const eco = this.state.eco;
    for (const id of [
      eco.cryo.seasonId,
      eco.volcano.seasonId,
      eco.ocean.seasonId,
      eco.fungal.seasonId,
      eco.sky.seasonId,
      eco.forest.seasonId,
    ]) {
      if (id && id !== 'none') return id;
    }
    return 'none';
  }

  private bindLifecycle(): void {
    const end = () => {
      if (this.sessionEnded) return;
      this.sessionEnded = true;
      this.telemetry.record('session_end', this.telemetryContext());
      void this.store.save(this.state);
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') end();
    });
    window.addEventListener('pagehide', end);
  }

  private dnaCodes(): PlanetDnaCodes {
    return encodePlanetDna(this.state);
  }

  private decodeDnaCode(code: string): PlanetState | null {
    const planet = decodePlanetDna(code);
    return planet ? migratePlanet(planet) : null;
  }

  private commitState(planet: PlanetState, message: string): void {
    this.previewBackup = null;
    this.state = planet;
    this.selected = 'grass';
    this.rebuildScene();
    this.syncHud();
    this.hud.setPreviewing(false);
    this.queueSave();
    this.hud.notify(message);
  }

  private loadDna(code: string): void {
    const planet = this.decodeDnaCode(code);
    if (!planet) {
      this.hud.notify('Kode DNA tidak valid atau checksum tidak cocok.', true);
      return;
    }
    this.telemetry.record('dna_import', { objects: planet.objects.length, tick: planet.tick });
    this.commitState(planet, `Planet DNA dimuat: ${planet.name}`);
  }

  private previewDna(code: string): void {
    const planet = this.decodeDnaCode(code);
    if (!planet) {
      this.hud.notify('Kode DNA tidak valid atau checksum tidak cocok.', true);
      return;
    }
    if (!this.previewBackup) {
      this.previewBackup = migratePlanet(JSON.parse(JSON.stringify(this.state)) as unknown);
    }
    this.state = planet;
    this.selected = 'grass';
    this.rebuildScene();
    this.syncHud();
    this.hud.setPreviewing(true);
    this.telemetry.record('dna_preview', { objects: planet.objects.length });
    this.hud.notify('Pratinjau aktif. Tutup panel untuk kembali ke planet asli.');
  }

  private restorePreview(): void {
    if (!this.previewBackup) return;
    this.state = this.previewBackup;
    this.previewBackup = null;
    this.rebuildScene();
    this.syncHud();
    this.hud.setPreviewing(false);
    this.hud.notify('Pratinjau ditutup; planet asli dikembalikan.');
  }

  private duplicatePlanet(): void {
    const planet = this.decodeDnaCode(this.dnaCodes().full);
    if (!planet) return;
    this.telemetry.record('dna_duplicate', { objects: planet.objects.length });
    this.commitState(planet, 'Planet berhasil diduplikat.');
  }

  private remixPlanet(): void {
    const planet = this.decodeDnaCode(this.dnaCodes().full);
    if (!planet) return;
    const seed = (planet.seed ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    planet.seed = seed;
    planet.name = `${planet.name} Remix`;
    planet.eventLog = createPlanet(seed, planet.name).eventLog;
    planet.revision = 0;
    this.telemetry.record('dna_remix', { objects: planet.objects.length });
    this.commitState(planet, 'Remix dibuat dengan bentuk permukaan baru.');
  }

  private switchPlanet(planetId: string, seed = Math.floor(Math.random() * 0xffffffff)): void {
    if (!isSupportedPlanet(planetId)) return;
    const from = this.state.planetId;
    this.state = createPlanet(seed >>> 0, planetNameFromSeed(seed >>> 0), planetId);
    this.selected = 'grass';
    this.rebuildScene();
    this.syncHud();
    this.telemetry.record('planet_switch', this.telemetryContext({ from }));
    this.queueSave();
    this.hud.notify(`Planet ${planetId} siap dibangun.`);
  }

  private setQuality(tier: QualityTier): void {
    this.perf.disableAdaptive();
    this.perf.setTier(tier);
    this.settings = QUALITY[tier];
    this.scene.setQuality(this.settings);
    this.menu?.setQuality(tier);
    this.telemetry.record('quality_change', { tier });
    this.hud?.notify(`Kualitas grafis: ${QUALITY[tier].label}.`);
  }

  private newPlanet(): void {
    const seed = Math.floor(Math.random() * 0xffffffff);
    this.state = createPlanet(seed, planetNameFromSeed(seed), this.state.planetId);
    this.selected = 'grass';
    this.rebuildScene();
    this.syncHud();
    this.queueSave();
    this.hud.notify('Planet baru siap dibangun.');
  }

  private qaContext() {
    return {
      bootMs: this.bootMs,
      qualityTier: this.settings.tier,
      downgrades: this.perf.downgradeCount,
      drawCalls: this.lastDraws,
      objects: this.state.objects.length,
      contextLost: this.contextLost || (this.gl?.isContextLost() ?? false),
      stage: this.state.stage,
      missionStatus: this.state.mission.status,
      completedEvents: Object.values(this.state.events ?? {}).filter((event) => event.status === 'complete').length,
      wildlifeAgents: this.state.fauna?.agents.length ?? 0,
      discoveredSpecies: this.state.fauna?.discovered.length ?? 0,
      extinctSpecies: this.state.fauna?.extinct.length ?? 0,
      save: {
        tick: this.state.tick,
        objects: this.state.objects.length,
        level: this.state.progression.level,
        persistent: this.store.persistent,
      },
      network: {
        online: navigator.onLine,
        visibility: document.visibilityState,
      },
      orientation: {
        type: screen.orientation?.type ?? 'unknown',
        angle: screen.orientation?.angle ?? 0,
      },
      layout: this.qaLayout(),
      scriptSrc: document.querySelector<HTMLScriptElement>('script[type="module"]')?.src ?? null,
      sw: {
        controller: !!navigator.serviceWorker?.controller,
        scriptUrl: navigator.serviceWorker?.controller?.scriptURL ?? null,
      },
    };
  }

  private qaLayout() {
    const rect = (element: HTMLElement | null) => {
      if (!element) return null;
      const r = element.getBoundingClientRect();
      return {
        x: Math.round(r.x),
        y: Math.round(r.y),
        w: Math.round(r.width),
        h: Math.round(r.height),
        right: Math.round(r.right),
        bottom: Math.round(r.bottom),
      };
    };
    const topbar = document.getElementById('topbar');
    const build = document.getElementById('build-panel');
    const objective = rect(document.getElementById('objective-strip'));
    const inventory = rect(document.getElementById('inventory'));
    const centerElement = document.elementsFromPoint(window.innerWidth / 2, window.innerHeight / 2)
      .find((element) => !element.closest('#qa, .modal, #main-menu'))
      ?.tagName ?? null;
    return {
      topbarBottom: topbar ? Math.round(topbar.getBoundingClientRect().bottom) : null,
      buildTop: build ? Math.round(build.getBoundingClientRect().top) : null,
      objective,
      inventory,
      centerElement,
      planetCenterVisible: centerElement === 'CANVAS',
      objectiveOverlapsInventory: objective && inventory ? objective.bottom > inventory.y + 1 : null,
      topbarOverlapsBuild: topbar && build
        ? topbar.getBoundingClientRect().bottom > build.getBoundingClientRect().top + 1
        : null,
    };
  }

  private finishQa(report: QaReport): void {
    this.qaReport = report;
    this.telemetry.record('qa_report', {
      p50ms: report.p50ms,
      p95ms: report.p95ms,
      fps: report.fps,
      bootMs: report.bootMs,
      tier: report.quality.tier,
      frames: report.frames,
    });
    const output = document.getElementById('qa-output') as HTMLTextAreaElement | null;
    if (output) output.value = JSON.stringify(report, null, 2);
    const status = document.getElementById('qa-status');
    if (status) status.textContent = 'Pengukuran selesai. Menyalin hasil ke clipboard...';
    void this.copyQaReport().then((copied) => {
      if (status) {
        status.textContent = copied
          ? 'Selesai & tersalin. Hasil siap dibagikan.'
          : 'Selesai. Ketuk “Salin hasil QA” untuk menyalin.';
      }
    });
  }

  private async copyQaReport(): Promise<boolean> {
    if (!this.qaReport) return false;
    const text = JSON.stringify(this.qaReport, null, 2);
    const area = document.getElementById('qa-output') as HTMLTextAreaElement | null;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Fall through to textarea selection, which works on non-secure origins.
      }
    }
    if (!area) return false;
    area.value = text;
    area.focus();
    area.select();
    area.setSelectionRange(0, area.value.length);
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    }
  }

  private metrics() {
    const perf = this.perf.snapshot();
    return {
      ...perf,
      bootMs: Math.round(this.bootMs),
      drawCalls: this.lastDraws,
      objects: this.state.objects.length,
      tick: this.state.tick,
      weather: WEATHER_DEFS[this.state.weather.type].label,
      contextLost: this.contextLost || (this.gl?.isContextLost() ?? false),
      contextEventLost: this.contextLost,
      glContextLost: this.gl?.isContextLost() ?? false,
      downgrades: this.perf.downgradeCount,
      orbit: {
        azimuth: this.scene.orbit.azimuthAngle,
        polar: this.scene.orbit.polarAngle,
        distance: this.scene.orbit.distance,
      },
    };
  }
}

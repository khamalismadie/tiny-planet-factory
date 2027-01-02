import { Application, UPDATE_PRIORITY } from 'pixi.js';
import { mountLanguagePicker } from '../i18n';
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
import { placeObject, createPlanet, planetNameFromSeed, simulateTick, STAGE_NAMES, TICK_MS, undoLastObject } from '../sim/engine';
import { decodePlanetDna, encodePlanetDna, type PlanetDnaCodes } from '../sim/dna';
import { migratePlanet } from '../sim/migrate';
import { ERAS, eraForLevel, MAX_LEVEL } from '../sim/progression';
import type { ObjectType, PlanetState, SpeciesId } from '../sim/types';
import { type AssetGeometry } from '../render/assetGeometry';
import { detectQuality, QUALITY, type QualitySettings, type QualityTier } from './quality';
import { PerfMonitor } from './PerfMonitor';
import { QaProbe, type QaReport } from './QaProbe';
import { Hud } from '../ui/Hud';
import { CivPanel, type ActiveTool } from '../ui/CivPanel';
import { buildAdvisorReport } from '../sim/civ/advisor';
import { advanceDisasterMotion, igniteCell, launchMeteor, spawnStorm, spawnTsunami } from '../sim/civ/disasters';
import { buildLivingPlanetSummary } from '../sim/civ/livingPlanet';
import { cancelBuilding, castPower, getPlanetGrid, moveBuildingPriority, placeZone, queueBuilding, researchTech, toggleBuildingPause } from '../sim/civ/engine';
import { selectArtifactCard, type ArtifactId } from '../sim/civ/meta';
import { BUILDING_DEFS, POWER_DEFS, ZONE_DEFS } from '../content/civilization';
import type { BuildingType, PowerId, TechId, ZoneKind } from '../sim/civ/types';
import { OBJECT_ICONS, SPECIES_ICONS } from '../ui/icons';
import { MainMenu, type MainMenuInfo, type PlanetChoice } from '../ui/MainMenu';
import { Tutorial, type TutorialSignals } from '../ui/tutorial';
import { SurfaceInput } from '../input/SurfaceInput';
import { SaveStore } from '../persistence/SaveStore';
import { GameScene } from '../render/Scene';
import { registerPwa } from '../pwa/register';
import { Telemetry } from '../telemetry';

const colorHex = (value: number): string => `#${value.toString(16).padStart(6, '0')}`;

export class Game {
  private readonly app: Application;
  private readonly store = new SaveStore();
  private readonly telemetry = new Telemetry();
  private readonly tutorial = new Tutorial();
  private scene!: GameScene;
  private hud!: Hud;
  private civPanel!: CivPanel;
  private menu!: MainMenu;
  private menuOpen = false;
  private menuWasPaused = false;
  private hadSave = false;
  private state!: PlanetState;
  private settings!: QualitySettings;
  private perf!: PerfMonitor;
  private selected: ObjectType | null = 'grass';
  private paused = false;
  private simSpeed: 1 | 2 | 4 = 1;
  private sfxMuted = false;
  private accumulator = 0;
  private saveHandle = 0;
  private drawCalls = 0;
  private lastDraws = 0;
  private drawCallKinds: Record<string, number> = {};
  private lastDrawCallKinds: Record<string, number> = {};
  private readonly drawProgramIds = new WeakMap<WebGLProgram, number>();
  private readonly drawVertexArrayIds = new WeakMap<WebGLVertexArrayObject, number>();
  private nextDrawProgramId = 1;
  private nextDrawVertexArrayId = 1;
  private drawCallsByProgram: Record<string, number> = {};
  private drawCallsByVertexArray: Record<string, number> = {};
  private drawCallSignatures: Record<string, number> = {};
  private lastDrawCallSignatures: Record<string, number> = {};
  private lastDrawCallsByProgram: Record<string, number> = {};
  private lastDrawCallsByVertexArray: Record<string, number> = {};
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
  private walkLook = { yaw: 0, pitch: 0.2, dist: 4, x: 0, y: 0, dragging: false };
  private walkPointerDownHandler: ((event: Event) => void) | null = null;
  private walkPointerHandler: ((event: Event) => void) | null = null;
  private walkPointerUpHandler: (() => void) | null = null;
  private gallerySelection: string | null = null;
  private galleryPreviewToken = 0;
  private galleryAsset: AssetGeometry | null = null;
  private galleryAngle = { yaw: -0.58, pitch: 0.42 };
  private galleryDragBound = false;

  private constructor(app: Application, bootStart: number) {
    this.app = app;
    this.bootStart = bootStart;
  }

  static async create(container: HTMLElement, bootStart = performance.now()): Promise<Game> {
    const app = new Application();
    await app.init({
      resizeTo: window,
      backgroundAlpha: 0,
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
    const closeGallery = (): void => {
      document.getElementById('gallery-modal')?.classList.add('hidden');
      document.getElementById('gallery-btn')?.classList.remove('active');
    };
    document.getElementById('gallery-close')?.addEventListener('click', closeGallery);
    document.getElementById('gallery-modal')?.addEventListener('click', (event) => {
      if (event.target === event.currentTarget) closeGallery();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        const galleryModal = document.getElementById('gallery-modal');
        if (galleryModal && !galleryModal.classList.contains('hidden')) closeGallery();
        else if (this.campaignPanel && !this.campaignPanel.classList.contains('hidden')) this.campaignPanel.classList.add('hidden');
        else if (this.walkEnabled) this.toggleWalkMode(false);
        return;
      }
      this.handleShortcut(event);
    });
    document.getElementById('guide-btn')?.addEventListener('click', () => document.getElementById('menu-guide')?.click());
    const skipMenu = params.has('debug') || params.has('qa') || params.has('campaign') || params.has('planet') || params.get('menu') === '0';
    const tutorialParam = params.get('tutorial');
    if (tutorialParam === '1') this.tutorial.reset();
    else if (tutorialParam === '0' || skipMenu) this.tutorial.disable();
    else if (!this.tutorial.isCompleted && (!this.hadSave || this.tutorial.isStarted)) this.tutorial.start();
    this.buildScene();
    this.buildHud();
    this.buildMenu();
    mountLanguagePicker();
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

  private replayPersistedCraters(): void {
    const ids = this.state.civ.craterCellIds ?? [];
    if (ids.length === 0) return;
    const grid = getPlanetGrid(this.state.seed, this.state.planetId, this.state);
    const dirs = ids
      .map((id) => grid[id]?.normal)
      .filter((d): d is [number, number, number] => Array.isArray(d));
    if (dirs.length > 0) this.scene.replayCraters(dirs);
  }

  private buildScene(): void {
    const palette = ecosystemConfigFor(this.state.planetId)?.palette;
    this.scene = new GameScene(this.state.seed, this.settings, this.state.terrainConfig, this.state.planetId, palette);
    this.app.stage.addChild(this.scene.view);
    this.replayPersistedCraters();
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
    const palette = ecosystemConfigFor(this.state.planetId)?.palette;
    this.scene.reseed(this.state.seed, this.state.terrainConfig, this.state.planetId, palette);
    this.replayPersistedCraters();
    this.refreshScene();
  }

  private refreshScene(includeProceduralFlora = true): void {
    this.scene.setEnvironment(this.state.environment);
    this.scene.syncObjects(this.state.objects, this.state.environment, false, includeProceduralFlora);
    this.scene.syncWildlife(this.state.fauna?.agents ?? []);
    this.scene.syncCiv(this.state.civ);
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
      onUndo: () => this.undo(),
      onSpeedCycle: () => this.cycleSpeed(),
      onToggleMute: () => void this.toggleMute(),
    });
    this.hud.setTelemetryEnabled(this.telemetry.optedIn);
    this.hud.setSpeed(this.simSpeed);
    try {
      this.sfxMuted = localStorage.getItem('tpf.sfx.muted') === '1';
    } catch {
      this.sfxMuted = false;
    }
    this.hud.setMuted(this.sfxMuted);
    this.civPanel = new CivPanel({
      onToolSelect: (tool) => this.selectCivTool(tool),
      onMovePriority: (id, delta) => {
        if (moveBuildingPriority(this.state, id, delta)) {
          this.syncHud();
          this.sfx('click');
          this.queueSave();
        }
      },
      onTogglePause: (id) => {
        if (toggleBuildingPause(this.state, id)) {
          this.syncHud();
          this.sfx('click');
          this.queueSave();
        }
      },
      onCancelBuilding: (id) => {
        if (cancelBuilding(this.state, id)) {
          this.scene.syncCiv(this.state.civ);
          this.syncHud();
          this.sfx('undo');
          this.hud.notify('Proyek dihapus; 70% bahan dikembalikan.');
          this.queueSave();
        }
      },
      onResearch: (techId: TechId) => {
        const res = researchTech(this.state, techId);
        this.syncHud();
        this.sfx(res.ok ? 'celebrate' : 'click');
        this.hud.notify(res.message, res.ok ? 'celebrate' : true);
        if (res.ok) this.queueSave();
      },
      onQuickAction: (kind, target) => {
        if (kind === 'select-building') this.selectCivTool({ kind: 'building', type: target as BuildingType });
        else if (kind === 'select-power') this.selectCivTool({ kind: 'power', id: target as PowerId });
        else if (kind === 'select-zone') this.selectCivTool({ kind: 'zone', zone: target as ZoneKind });
        else if (kind === 'open-queue') this.civPanel.setRightTab('queue');
      },
      onSelectArtifact: (id: ArtifactId) => {
        const res = selectArtifactCard(this.state, id);
        this.hud.notify(res.message, res.ok ? 'celebrate' : true);
        this.sfx(res.ok ? 'celebrate' : 'click');
        this.syncHud();
        if (res.ok) this.queueSave();
      },
    });
    this.scene.syncCiv(this.state.civ);
    this.syncHud();
  }

  private selectCivTool(tool: ActiveTool): void {
    this.civPanel.setActiveTool(tool);
    this.sfx('click');
    if (tool.kind === 'building') this.hud.notify(`${BUILDING_DEFS[tool.type].label}: ketuk permukaan planet untuk membangun.`);
    else if (tool.kind === 'power') this.hud.notify(`${POWER_DEFS[tool.id].label}: ketuk permukaan planet untuk mengaktifkan kuasa.`);
    else if (tool.kind === 'zone') this.hud.notify(`${ZONE_DEFS[tool.zone].label}: ketuk permukaan planet untuk menandai/hapus zona.`);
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
    if (this.walkEnabled) this.toggleWalkMode(false);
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
      onHover: (dir) => this.scene.setHoverPreview(this.menuOpen ? null : dir, this.selected),
      onInspect: (dir) => this.inspectAt(dir),
    });
  }

  private inspectAt(dir: [number, number, number]): void {
    let bestObj: { type: ObjectType; dist: number } | null = null;
    let localCount = 0;
    for (const object of this.state.objects) {
      const dist = Math.hypot(object.dir[0] - dir[0], object.dir[1] - dir[1], object.dir[2] - dir[2]);
      if (dist < 0.22) localCount++;
      if (!bestObj || dist < bestObj.dist) bestObj = { type: object.type, dist };
    }
    let bestAgent: { species: SpeciesId; energy: number; dist: number } | null = null;
    for (const agent of this.state.fauna?.agents ?? []) {
      const dist = Math.hypot(agent.dir[0] - dir[0], agent.dir[1] - dir[1], agent.dir[2] - dir[2]);
      if (!bestAgent || dist < bestAgent.dist) bestAgent = { species: agent.species, energy: agent.energy, dist };
    }
    const labels = this.scene.variantLabels();
    if (bestAgent && bestAgent.dist < 0.16 && (!bestObj || bestAgent.dist < bestObj.dist)) {
      const name = SPECIES_DEFS[bestAgent.species].label;
      const variant = labels.species[bestAgent.species];
      const tag = variant && variant !== name ? ` (${variant})` : '';
      this.hud.notify(`Satwa: ${name}${tag} · energi ${Math.round(bestAgent.energy)}% · area: ${localCount} objek`);
    } else if (bestObj && bestObj.dist < 0.18) {
      const name = OBJECT_DEFS[bestObj.type].label;
      const variant = labels.props[bestObj.type];
      const tag = variant && variant !== name ? ` (${variant})` : '';
      this.hud.notify(`${name}${tag} · area: ${localCount} objek · Suhu ${this.state.environment.temperature.toFixed(1)}°`);
    } else {
      this.hud.notify(
        `Suhu ${this.state.environment.temperature.toFixed(1)}° · Air ${Math.round(this.state.environment.water)} · Objek di area: ${localCount}`,
      );
    }
    this.sfx('click');
  }

  private sfx(kind: 'terrain' | 'geography' | 'water' | 'vegetation' | 'wildlife' | 'undo' | 'click' | 'celebrate'): void {
    if (this.sfxMuted) return;
    void import('../audio/sfx').then((mod) => mod.playSfx(kind));
  }

  private toggleMute(): void {
    this.sfxMuted = !this.sfxMuted;
    this.hud.setMuted(this.sfxMuted);
    this.hud.notify(this.sfxMuted ? 'Suara dimatikan.' : 'Suara diaktifkan.');
    void import('../audio/sfx').then(({ setSfxMuted, playSfx }) => {
      setSfxMuted(this.sfxMuted);
      if (!this.sfxMuted) playSfx('click');
    });
  }

  private cycleSpeed(): void {
    this.simSpeed = this.simSpeed === 1 ? 2 : this.simSpeed === 2 ? 4 : 1;
    this.hud.setSpeed(this.simSpeed);
    this.sfx('click');
    this.hud.notify(`Kecepatan simulasi: ${this.simSpeed}×`);
  }

  private undo(): void {
    const removed = undoLastObject(this.state);
    if (!removed) {
      this.hud.notify('Belum ada objek untuk dibatalkan.', true);
      return;
    }
    this.scene.syncObjects(this.state.objects, this.state.environment, false);
    this.syncHud();
    this.sfx('undo');
    this.hud.notify(`Dibatalkan: ${OBJECT_DEFS[removed.type].label}.`);
    this.queueSave();
  }

  private handleShortcut(event: KeyboardEvent): void {
    if (this.menuOpen || this.walkEnabled) return;
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
    const modalOpen = Array.from(document.querySelectorAll<HTMLElement>('.modal')).some((el) => !el.classList.contains('hidden'));
    if (modalOpen) return;

    if (event.code === 'Space') {
      event.preventDefault();
      this.paused = !this.paused;
      this.hud.setPaused(this.paused);
      this.sfx('click');
      this.hud.notify(this.paused ? 'Simulasi dijeda.' : 'Simulasi dilanjutkan.');
      return;
    }
    if (event.code === 'KeyZ' && !event.altKey) {
      event.preventDefault();
      this.undo();
      return;
    }
    if (event.code === 'KeyR' && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      this.scene.resetCamera();
      this.sfx('click');
      this.hud.notify('Kamera kembali ke sudut awal.');
      return;
    }
    if (event.key >= '1' && event.key <= '9' && !event.ctrlKey && !event.metaKey) {
      const idx = Number(event.key) - 1;
      const type = OBJECT_ORDER[idx];
      if (type) this.select(type);
    }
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
      ...SPECIES_ORDER.map((id) => ({
        key: `species:${id}`,
        label: SPECIES_DEFS[id].label,
        kind: 'Satwa',
        icon: SPECIES_ICONS[id],
      })),
      ...OBJECT_ORDER.map((type) => ({
        key: `object:${type}`,
        label: OBJECT_DEFS[type].label,
        kind: 'Objek',
        icon: OBJECT_ICONS[type],
      })),
    ];
    list.innerHTML = items
      .map((item) => `<button type="button" class="gallery-item" data-gallery-item="${item.key}"><span class="gallery-item-head">${item.icon}<span class="name">${item.label}</span></span><span class="gallery-kind">${item.kind}</span></button>`)
      .join('');
    list.querySelectorAll<HTMLButtonElement>('[data-gallery-item]').forEach((button) => {
      button.addEventListener('click', () => this.selectGalleryItem(button.dataset.galleryItem ?? '', list));
    });
    const initial = items.some((item) => item.key === this.gallerySelection) ? this.gallerySelection! : items[0].key;
    this.selectGalleryItem(initial, list);
  }

  private bindGalleryDrag(stage: HTMLElement): void {
    if (this.galleryDragBound) return;
    this.galleryDragBound = true;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const render = async (): Promise<void> => {
      if (!this.galleryAsset) return;
      const asset = this.galleryAsset;
      const token = ++this.galleryPreviewToken;
      const { galleryPreviewSvg } = await import('../render/GalleryPreview');
      if (token !== this.galleryPreviewToken) return;
      stage.innerHTML = galleryPreviewSvg(asset, this.galleryAngle);
    };
    stage.addEventListener('pointerdown', (event) => {
      dragging = true;
      lastX = event.clientX;
      lastY = event.clientY;
      stage.setPointerCapture?.(event.pointerId);
    });
    stage.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      this.galleryAngle.yaw += dx * 0.014;
      this.galleryAngle.pitch = Math.max(-1.05, Math.min(1.05, this.galleryAngle.pitch + dy * 0.01));
      void render();
    });
    const end = (): void => {
      dragging = false;
    };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
  }

  private async selectGalleryItem(key: string, list: HTMLElement): Promise<void> {
    const [kind, id] = key.split(':');
    const labels = this.scene.variantLabels();
    let asset: AssetGeometry | undefined;
    let label = '';
    let variant = '';
    if (kind === 'species' && SPECIES_ORDER.includes(id as SpeciesId)) {
      const species = id as SpeciesId;
      asset = this.scene.speciesAsset(species);
      label = SPECIES_DEFS[species].label;
      variant = labels.species[species];
    } else if (kind === 'object' && OBJECT_ORDER.includes(id as ObjectType)) {
      const type = id as ObjectType;
      asset = this.scene.propAsset(type);
      label = OBJECT_DEFS[type].label;
      variant = labels.props[type];
    }
    if (!asset) return;

    this.gallerySelection = key;
    this.galleryAsset = asset;
    this.galleryAngle = { yaw: -0.58, pitch: 0.42 };
    list.querySelectorAll<HTMLButtonElement>('[data-gallery-item]').forEach((button) => {
      button.classList.toggle('active', button.dataset.galleryItem === key);
    });
    const stage = document.getElementById('gallery-preview-image');
    const name = document.getElementById('gallery-preview-name');
    if (name) name.textContent = label;
    const tag = document.getElementById('gallery-preview-variant');
    if (tag) tag.textContent = variant;
    if (stage) this.bindGalleryDrag(stage);
    const token = ++this.galleryPreviewToken;
    const { galleryPreviewSvg } = await import('../render/GalleryPreview');
    if (token !== this.galleryPreviewToken) return;
    if (stage) stage.innerHTML = galleryPreviewSvg(asset, this.galleryAngle);
  }

  private toggleWalkMode(force?: boolean): void {
    const next = force !== undefined ? force : !this.walkEnabled;
    if (next === this.walkEnabled) return;
    this.walkEnabled = next;
    const button = document.getElementById('walk-mode-btn');
    button?.classList.toggle('active', this.walkEnabled);
    button?.setAttribute('aria-pressed', String(this.walkEnabled));
    const orbit = this.scene.orbit;
    const canvas = document.querySelector('#app canvas') as HTMLElement | null;
    if (this.walkEnabled) {
      window.addEventListener('keydown', this.walkKeydown);
      window.addEventListener('keyup', this.walkKeyup);
      const camera = this.scene.view.camera;
      const ox = camera.position.x - orbit.target.x;
      const oy = camera.position.y - orbit.target.y;
      const oz = camera.position.z - orbit.target.z;
      const len = Math.max(Math.hypot(ox, oy, oz), 0.01);
      this.walkLook = {
        yaw: Math.atan2(ox, -oz),
        pitch: Math.max(-1.2, Math.min(1.2, Math.asin(oy / len))),
        dist: Math.max(1.15, Math.min(6, len)),
        x: 0,
        y: 0,
        dragging: false,
      };
      this.walkPointerDownHandler = (event) => {
        const mouse = event as PointerEvent;
        this.walkLook.dragging = true;
        this.walkLook.x = mouse.clientX;
        this.walkLook.y = mouse.clientY;
      };
      this.walkPointerHandler = (event) => {
        if (!this.walkLook.dragging) return;
        const mouse = event as PointerEvent;
        const dx = mouse.clientX - this.walkLook.x;
        const dy = mouse.clientY - this.walkLook.y;
        this.walkLook.x = mouse.clientX;
        this.walkLook.y = mouse.clientY;
        this.walkLook.yaw -= dx * 0.005;
        this.walkLook.pitch = Math.max(-1.2, Math.min(1.2, this.walkLook.pitch - dy * 0.005));
      };
      this.walkPointerUpHandler = () => {
        this.walkLook.dragging = false;
      };
      canvas?.addEventListener('pointerdown', this.walkPointerDownHandler as unknown as EventListener);
      canvas?.addEventListener('pointermove', this.walkPointerHandler as unknown as EventListener);
      window.addEventListener('pointerup', this.walkPointerUpHandler);
      window.addEventListener('pointercancel', this.walkPointerUpHandler);
      orbit.enabled = false;
      orbit.enableDamping = false;
      orbit.minDistance = 1.15;
      orbit.maxDistance = 6;
      this.hud.notify('Modus FPS aktif: geser untuk memutar, W/S zoom, A/D/Arrow putar, Space/Shift naik-turun, Esc keluar.', true);
    } else {
      window.removeEventListener('keydown', this.walkKeydown);
      window.removeEventListener('keyup', this.walkKeyup);
      if (this.walkPointerDownHandler) canvas?.removeEventListener('pointerdown', this.walkPointerDownHandler as unknown as EventListener);
      if (this.walkPointerHandler) canvas?.removeEventListener('pointermove', this.walkPointerHandler as unknown as EventListener);
      if (this.walkPointerUpHandler) {
        window.removeEventListener('pointerup', this.walkPointerUpHandler);
        window.removeEventListener('pointercancel', this.walkPointerUpHandler);
      }
      this.walkPointerDownHandler = null;
      this.walkPointerHandler = null;
      this.walkPointerUpHandler = null;
      this.walkLook = { yaw: 0, pitch: 0.2, dist: 4, x: 0, y: 0, dragging: false };
      this.walkKeys.clear();
      orbit.enabled = true;
      orbit.enableDamping = true;
      orbit.minDistance = 2.2;
      orbit.maxDistance = 9;
      this.hud.notify('Modus FPS dimatikan.', true);
    }
  }

  private isWalkControlKey(code: string): boolean {
    return (
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'KeyA' ||
      code === 'KeyD' ||
      code === 'KeyW' ||
      code === 'KeyS' ||
      code === 'Space' ||
      code === 'ShiftLeft'
    );
  }

  private walkKeydown = (event: KeyboardEvent): void => {
    if (!this.walkEnabled) return;
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
    if (!this.isWalkControlKey(event.code)) return;
    this.walkKeys.add(event.code);
    event.preventDefault();
  };

  private walkKeyup = (event: KeyboardEvent): void => {
    if (!this.walkEnabled) return;
    if (!this.walkKeys.has(event.code)) return;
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
          this.drawCallKinds[name] = (this.drawCallKinds[name] ?? 0) + 1;
          const program = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null;
          if (program) {
            let id = this.drawProgramIds.get(program);
            if (!id) {
              id = this.nextDrawProgramId++;
              this.drawProgramIds.set(program, id);
            }
            const key = `program-${id}`;
            this.drawCallsByProgram[key] = (this.drawCallsByProgram[key] ?? 0) + 1;
          }
          const vertexArray = gl.getParameter(gl.VERTEX_ARRAY_BINDING) as WebGLVertexArrayObject | null;
          let vertexArrayId = 0;
          if (vertexArray) {
            let id = this.drawVertexArrayIds.get(vertexArray);
            if (!id) {
              id = this.nextDrawVertexArrayId++;
              this.drawVertexArrayIds.set(vertexArray, id);
            }
            vertexArrayId = id;
            const key = `vao-${id}`;
            this.drawCallsByVertexArray[key] = (this.drawCallsByVertexArray[key] ?? 0) + 1;
          }
          const signature = `${name}|${args.map((value) => (typeof value === 'number' ? value : String(value))).join(',')}|vao-${vertexArrayId}`;
          this.drawCallSignatures[signature] = (this.drawCallSignatures[signature] ?? 0) + 1;
          return (original as (...a: unknown[]) => unknown)(...args);
        };
      }
    }
    this.app.ticker.add((ticker) => {
      const frameWorkStartedAt = performance.now();
      this.scene.updateCamera();
      this.walkUpdate(ticker.deltaMS / 1000);
      this.scene.update(ticker.deltaMS / 1000);
      if (!this.paused && !this.menuOpen && !this.scene.isHitStopped) {
        const motionGrid = getPlanetGrid(this.state.seed, this.state.planetId, this.state);
        const { impactedMeteor } = advanceDisasterMotion(this.state, motionGrid, ticker.deltaMS / 1000);
        if (impactedMeteor) {
          if (impactedMeteor.isOcean) {
            this.scene.triggerShake(0.05, 0.32);
            this.hud.notify('Meteor menghantam laut! Gelombang tsunami menyapu pesisir.', true);
          } else {
            this.scene.applyCrater(impactedMeteor.targetDir);
            this.scene.triggerHitStop(0.06);
            this.scene.triggerShake(0.08, 0.4);
            this.hud.notify('Tumbukan meteor membentuk kawah permanen & memicu api!', true);
          }
          this.scene.syncCiv(this.state.civ);
          this.syncHud();
          this.sfx('undo');
          this.queueSave();
        }
        this.accumulator += ticker.deltaMS * this.simSpeed;
        let guard = 0;
        while (this.accumulator >= TICK_MS && guard++ < 8) {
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
      // Measure application update work separately from the runner's RAF cadence.
      this.qa?.add(ticker.deltaMS, performance.now() - frameWorkStartedAt);
      const qaReport = this.qa?.tick(performance.now());
      if (qaReport) this.finishQa(qaReport);
      this.frameCount++;
      if (this.frameCount % 120 === 0 && this.perf.evaluate()) {
        const from = this.settings.tier;
        this.settings = QUALITY[this.perf.tier];
        this.scene.setQuality(this.settings);
        this.scene.syncObjects(this.state.objects, this.state.environment, false);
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
      this.lastDrawCallKinds = { ...this.drawCallKinds };
      this.lastDrawCallsByProgram = { ...this.drawCallsByProgram };
      this.lastDrawCallsByVertexArray = { ...this.drawCallsByVertexArray };
      this.lastDrawCallSignatures = { ...this.drawCallSignatures };
      this.drawCalls = 0;
      this.drawCallKinds = {};
      this.drawCallsByProgram = {};
      this.drawCallsByVertexArray = {};
      this.drawCallSignatures = {};
    }, undefined, UPDATE_PRIORITY.HIGH);

    const debug = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');
    if (debug) {
      const debugApi: Record<string, unknown> = {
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
        metrics: () => this.metrics(),
        drawBreakdown: () => ({
          total: this.lastDraws,
          byWebGLCall: { ...this.lastDrawCallKinds },
          byProgram: { ...this.lastDrawCallsByProgram },
          byVertexArray: { ...this.lastDrawCallsByVertexArray },
          bySignature: { ...this.lastDrawCallSignatures },
        }),
        qaReport: () => this.qaReport ?? this.qa?.report() ?? null,
        lod: () => this.scene.lodSnapshot(),
        livingPlanet: () => buildLivingPlanetSummary(this.state),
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
        civ: () => this.state.civ,
        equilibrium: () => this.state.civ.equilibrium,
        director: () => this.state.civ.director,
        meta: () => this.state.civ.meta,
        grid: () => getPlanetGrid(this.state.seed, this.state.planetId, this.state),
        disasters: () => this.state.civ.disasters,
        triggerMeteor: (cellId = 20, warningSeconds = 3.0) => {
          const g = getPlanetGrid(this.state.seed, this.state.planetId, this.state);
          const ev = launchMeteor(this.state, g, Math.max(0, Math.min(g.length - 1, cellId)), warningSeconds);
          this.scene.syncCiv(this.state.civ);
          this.syncHud();
          return ev;
        },
        triggerFire: (cellId = 12) => {
          const g = getPlanetGrid(this.state.seed, this.state.planetId, this.state);
          const f = igniteCell(this.state, g, Math.max(0, Math.min(g.length - 1, cellId)), 0.78);
          this.scene.syncCiv(this.state.civ);
          this.syncHud();
          return f;
        },
        triggerStorm: (cellId = 12) => {
          const g = getPlanetGrid(this.state.seed, this.state.planetId, this.state);
          const s = spawnStorm(this.state, g, Math.max(0, Math.min(g.length - 1, cellId)), 8, true);
          this.scene.syncCiv(this.state.civ);
          this.syncHud();
          return s;
        },
        triggerTsunami: (dir: [number, number, number] = [0, 0.5, 0.86]) => {
          const w = spawnTsunami(this.state, dir, 0.036);
          this.scene.syncCiv(this.state.civ);
          this.syncHud();
          return w;
        },
        advisor: () => buildAdvisorReport(this.state),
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
      (window as unknown as Record<string, unknown>).__game = debugApi;
      void import('./debugAssetPreview').then(({ createDebugAssetPreviewHooks }) => {
        Object.assign(debugApi, createDebugAssetPreviewHooks({
          getState: () => this.state,
          // Asset gallery previews exclude render-only procedural flora.
          refreshScene: () => this.refreshScene(false),
          setPreviewMountainVariant: (index: number | null) => this.scene.setPreviewMountainVariant(index),
          orbit: this.scene.orbit,
          camera: this.scene.view.camera,
        }));
      });
    }
  }

  private syncHud(): void {
    document.body.dataset.planet = this.state.planetId;
    const tip = this.tutorial.update(this.tutorialSignals());
    this.hud.setTutorialView(this.tutorial.view);
    this.hud.update(this.state, this.selected);
    this.civPanel?.update(this.state);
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
    this.civPanel?.setActiveTool({ kind: 'eco' });
    this.syncHud();
    this.sfx('click');
    this.hud.notify(`${this.hud.describeObject(type)}. Ketuk planet untuk menanam.`);
  }

  private place(type: ObjectType, dir: [number, number, number]): void {
    const tool = this.civPanel?.getActiveTool() ?? { kind: 'eco' };
    if (tool.kind === 'building') {
      const res = queueBuilding(this.state, tool.type, dir);
      this.hud.notify(res.message, !res.ok);
      if (res.ok) {
        const heavy = tool.type === 'brickworks' || tool.type === 'sawmill' || tool.type === 'warehouse' || tool.type === 'temple' || tool.type === 'town_hall' || tool.type === 'guard_tower';
        if (heavy) this.scene.triggerShake(0.02, 0.12);
        this.scene.syncCiv(this.state.civ);
        this.scene.flashPlacement(dir, 'rock');
        this.sfx('geography');
        this.queueSave();
      }
      this.syncHud();
      return;
    }
    if (tool.kind === 'power') {
      const res = castPower(this.state, tool.id, dir);
      this.hud.notify(res.message, res.ok ? (res.kind === 'benevolent' ? 'celebrate' : true) : true);
      if (res.ok) {
        this.refreshScene();
        this.scene.flashPlacement(dir, res.kind === 'benevolent' ? 'lake' : 'fox');
        this.sfx(res.kind === 'benevolent' ? 'celebrate' : 'undo');
        this.queueSave();
      }
      this.syncHud();
      return;
    }
    if (tool.kind === 'zone') {
      const res = placeZone(this.state, tool.zone, dir);
      this.hud.notify(res.message);
      this.scene.syncCiv(this.state.civ);
      this.scene.flashPlacement(dir, tool.zone === 'holy' ? 'sand' : 'grass');
      this.sfx('click');
      this.syncHud();
      this.queueSave();
      return;
    }

    const object = placeObject(this.state, type, dir);
    if (!object) {
      this.hud.notify('Objek ini belum terbuka.', true);
      return;
    }
    this.scene.syncObjects(this.state.objects, this.state.environment);
    this.scene.flashPlacement(dir, type);
    this.syncHud();
    this.sfx(OBJECT_DEFS[type].category);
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
      this.hud.pulseLevel();
      this.hud.notify(`Misi selesai! Hadiah XP diperoleh.`, 'celebrate');
      this.sfx('celebrate');
    }
    if (this.state.stage !== stageBefore) {
      this.telemetry.record('stage_reached', this.telemetryContext({ from: stageBefore, to: this.state.stage }));
      this.telemetry.record('objective_shown', this.telemetryContext());
      this.logJournal(`Tahap naik ke ${this.state.stage}.`);
      this.hud.pulseLevel();
      this.hud.notify(`Tahap baru: ${STAGE_NAMES[this.state.stage]}!`, 'celebrate');
      this.sfx('celebrate');
    }
    if (this.state.progression.level !== levelBefore) {
      this.telemetry.record('level_reached', this.telemetryContext({ from: levelBefore, to: this.state.progression.level }));
      this.logJournal(`Naik ke level ${this.state.progression.level}.`);
      this.hud.pulseLevel();
      this.hud.notify(`Naik ke Level ${this.state.progression.level}!`, 'celebrate');
      this.sfx('celebrate');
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
    if (this.walkEnabled) this.toggleWalkMode(false);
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

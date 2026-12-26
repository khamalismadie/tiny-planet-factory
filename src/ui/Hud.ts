import { EVENT_DEFS } from '../content/missions';
import { CATEGORY_LABELS, OBJECT_DEFS, OBJECT_ORDER, UNLOCK_LEVEL } from '../content/objects';
import { SPECIES_DEFS, SPECIES_ORDER } from '../content/species';
import { WEATHER_DEFS } from '../content/weather';
import { missionView } from '../sim/campaign';
import { MISSION_TYPE_LABELS } from '../sim/campaignRules';
import { STAGE_NAMES } from '../sim/engine';
import { scoreHabitat } from '../sim/eco/habitat';
import { ecosystemConfigOf, guildStatus } from '../sim/eco/guilds';
import { habitatContextFor } from '../sim/eco/manager';
import { eraForLevel } from '../sim/progression';
import type { EnvKey, ObjectType, PlanetState } from '../sim/types';
import type { TutorialView } from './tutorial';
import { t } from '../i18n';

export interface HudCallbacks {
  onSelect: (type: ObjectType) => void;
  onPause: (paused: boolean) => void;
  onMenu: () => void;
  onCopyDna: () => { short: string; full: string };
  onDnaOpened: () => void;
  onLoadDna: (code: string) => void;
  onPreviewDna: (code: string) => void;
  onCloseDna: () => void;
  onDuplicateDna: () => void;
  onRemixDna: () => void;
  onNewPlanet: () => void;
  onTelemetryChange: (enabled: boolean) => void;
  onTelemetryExport: () => string;
  onTelemetryClear: () => void;
}

const ENV_LABELS: Record<EnvKey, string> = {
  temperature: t('temperature'),
  water: t('water'),
  humidity: t('humidity'),
  oxygen: t('oxygen'),
  fertility: t('fertility'),
  biodiversity: t('biodiversity'),
  energy: t('energy'),
  stability: t('stability'),
};

const ENV_KEYS = Object.keys(ENV_LABELS) as EnvKey[];
const CATEGORIES = Object.keys(CATEGORY_LABELS) as Array<keyof typeof CATEGORY_LABELS>;

const STAGE_GOALS = [
  '',
  'Pasang objek pertama untuk memulai transformasi.',
  'Pasang total 3 objek permukaan atau air.',
  'Tumbuhkan vegetasi ≥25 dan oksigen ≥25.',
  'Capai O₂ ≥45, air ≥35, biodiversity ≥30.',
  'Stabilitas ≥68, biodiversity ≥45, O₂ ≥55.',
  'Pertahankan semua metrik ideal + stabilitas ≥82.',
];

export class Hud {
  private readonly callbacks: HudCallbacks;
  private readonly categoryRoot = document.getElementById('categories')!;
  private readonly objectList = document.getElementById('object-list')!;
  private readonly statsRoot = document.getElementById('stats')!;
  private readonly ecosystem = document.getElementById('ecosystem')!;
  private readonly ecoDetail = document.getElementById('eco-detail')!;
  private readonly ecoVisible = new URLSearchParams(location.search).has('eco');
  private readonly weatherRoot = document.getElementById('weather')!;
  private readonly eventsRoot = document.getElementById('events')!;
  private readonly mission = document.getElementById('mission')!;
  private readonly objectiveStrip = document.getElementById('objective-strip')!;
  private readonly objectInfo = document.getElementById('object-info');
  private readonly nameLabel = document.getElementById('planet-name')!;
  private readonly stageLabel = document.getElementById('stage-label')!;
  private readonly levelLabel = document.getElementById('level-label')!;
  private readonly pauseButton = document.getElementById('pause-btn') as HTMLButtonElement;
  private readonly toast = document.getElementById('toast')!;
  private readonly modal = document.getElementById('dna-modal')!;
  private readonly dnaInput = document.getElementById('dna-input') as HTMLInputElement;
  private readonly dnaFull = document.getElementById('dna-full') as HTMLTextAreaElement;
  private readonly dnaStatus = document.getElementById('dna-status')!;
  private readonly telemetryModal = document.getElementById('telemetry-modal')!;
  private readonly telemetryCheckbox = document.getElementById('telemetry-optin') as HTMLInputElement;
  private tutorialView: TutorialView | null = null;
  private tutorialFocus: HTMLElement | null = null;
  private toastTimer = 0;
  private lastPlanet: PlanetState | null = null;
  private lastSelected: ObjectType | null = null;
  private paused = false;

  constructor(callbacks: HudCallbacks) {
    this.callbacks = callbacks;
    this.ecoDetail.classList.toggle('hidden', !this.ecoVisible);
    this.buildBuildPanel();
    this.buildStats();
    this.bindTopBar();
    window.addEventListener('tpf:localechange', () => {
      this.categoryRoot.replaceChildren();
      this.objectList.replaceChildren();
      this.statsRoot.replaceChildren();
      this.buildBuildPanel();
      this.buildStats();
      this.bindStaticLabels();
      if (this.lastPlanet) this.update(this.lastPlanet, this.lastSelected);
    });
    this.bindStaticLabels();
  }

  private bindStaticLabels(): void {
    const heading = document.querySelector<HTMLElement>('#build-panel h2');
    if (heading) heading.textContent = t('categories');
    const statsHeading = document.querySelector<HTMLElement>('#stats-panel h2');
    if (statsHeading) statsHeading.textContent = t('ecosystem');
    const pause = this.pauseButton;
    if (pause) pause.textContent = this.paused ? t('resume') : t('pause');
  }

  private buildBuildPanel(): void {
    for (const category of CATEGORIES) {
      const section = document.createElement('div');
      section.className = 'category';
      const title = document.createElement('span');
      title.textContent = t(category);
      section.appendChild(title);
      const items = document.createElement('div');
      items.className = 'items';
      for (const type of OBJECT_ORDER.filter((candidate) => OBJECT_DEFS[candidate].category === category)) {
        const button = document.createElement('button');
        button.dataset.type = type;
        button.textContent = t(type);
        button.addEventListener('click', () => this.callbacks.onSelect(type));
        items.appendChild(button);
      }
      section.appendChild(items);
      this.categoryRoot.appendChild(section);
    }
    for (const type of OBJECT_ORDER) {
      const button = document.createElement('button');
      button.dataset.object = type;
      button.textContent = t(type);
      button.addEventListener('click', () => this.callbacks.onSelect(type));
      this.objectList.appendChild(button);
    }
  }

  private buildStats(): void {
    for (const key of ENV_KEYS) {
      const row = document.createElement('div');
      row.className = 'stat';
      row.innerHTML = `<div class="row"><span>${t(key)}</span><span data-value="${key}">0</span></div><div class="bar"><i data-bar="${key}"></i></div>`;
      this.statsRoot.appendChild(row);
    }
  }

  private bindTopBar(): void {
    this.pauseButton.addEventListener('click', () => {
      this.paused = !this.paused;
      this.callbacks.onPause(this.paused);
      this.pauseButton.textContent = this.paused ? t('resume') : t('pause');
    });
    document.getElementById('menu-btn')!.addEventListener('click', () => this.callbacks.onMenu());
    document.getElementById('dna-btn')!.addEventListener('click', () => this.openDna());
    document.getElementById('dna-close')!.addEventListener('click', () => {
      this.callbacks.onCloseDna();
      this.modal.classList.add('hidden');
    });
    const copy = async (text: string, label: string): Promise<void> => {
      try {
        await navigator.clipboard.writeText(text);
        this.notify(`${label} disalin.`);
      } catch {
        this.notify('Gagal menyalin; pilih teks secara manual.', true);
      }
    };
    document.getElementById('dna-copy')!.addEventListener('click', () => void copy(this.dnaInput.value, 'Kode pendek'));
    document.getElementById('dna-copy-full')!.addEventListener('click', () => void copy(this.dnaFull.value, 'Kode lengkap'));
    document.getElementById('dna-share')!.addEventListener('click', async () => {
      const share = (navigator as Navigator & {
        share?: (data: { title: string; text: string }) => Promise<void>;
      }).share;
      if (share) {
        try {
          await share.call(navigator, { title: 'Planet DNA', text: this.dnaInput.value });
          return;
        } catch {
          // User cancelled or the browser denied sharing; fall back to clipboard.
        }
      }
      await copy(this.dnaInput.value, 'Kode DNA');
    });
    const inputCode = (): string => this.dnaInput.value.trim() || this.dnaFull.value.trim();
    document.getElementById('dna-load')!.addEventListener('click', () => {
      this.callbacks.onLoadDna(inputCode());
      this.modal.classList.add('hidden');
    });
    document.getElementById('dna-preview')!.addEventListener('click', () => {
      this.callbacks.onPreviewDna(inputCode());
      this.setPreviewing(true);
    });
    document.getElementById('dna-duplicate')!.addEventListener('click', () => {
      this.callbacks.onDuplicateDna();
      this.modal.classList.add('hidden');
    });
    document.getElementById('dna-remix')!.addEventListener('click', () => {
      this.callbacks.onRemixDna();
      this.modal.classList.add('hidden');
    });
    document.getElementById('new-btn')!.addEventListener('click', () => this.callbacks.onNewPlanet());

    document.getElementById('telemetry-btn')!.addEventListener('click', () => {
      this.telemetryModal.classList.remove('hidden');
    });
    this.telemetryCheckbox.addEventListener('change', () => {
      this.callbacks.onTelemetryChange(this.telemetryCheckbox.checked);
      this.notify(this.telemetryCheckbox.checked ? 'Telemetri diaktifkan.' : 'Telemetri dimatikan.');
    });
    document.getElementById('telemetry-export')!.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(this.callbacks.onTelemetryExport());
        this.notify('Data telemetri disalin.');
      } catch {
        this.notify('Gagal menyalin; periksa izin clipboard.', true);
      }
    });
    document.getElementById('telemetry-clear')!.addEventListener('click', () => {
      this.callbacks.onTelemetryClear();
      this.notify('Data telemetri dihapus.');
    });
    document.getElementById('telemetry-close')!.addEventListener('click', () => this.telemetryModal.classList.add('hidden'));
  }

  openDna(): void {
    this.callbacks.onDnaOpened();
    const codes = this.callbacks.onCopyDna();
    this.dnaInput.value = codes.short;
    this.dnaFull.value = codes.full;
    this.setPreviewing(false);
    this.modal.classList.remove('hidden');
    this.dnaInput.focus();
    this.dnaInput.select();
  }

  setTelemetryEnabled(enabled: boolean): void {
    this.telemetryCheckbox.checked = enabled;
  }

  setPreviewing(active: boolean): void {
    this.dnaStatus.textContent = active
      ? 'Pratinjau aktif — planet asli belum berubah. Tutup panel untuk kembali.'
      : '';
    this.dnaStatus.classList.toggle('hidden', !active);
  }

  setTutorialView(view: TutorialView): void {
    this.tutorialView = view;
  }

  update(planet: PlanetState, selected: ObjectType | null): void {
    this.lastPlanet = planet;
    this.lastSelected = selected;
    this.nameLabel.textContent = planet.name;
    this.stageLabel.textContent = `${t('stage')} ${planet.stage} — ${STAGE_NAMES[planet.stage]}`;
    const level = planet.progression.level;
    const compact = typeof window !== 'undefined' && window.matchMedia('(max-width: 480px)').matches;
    this.levelLabel.textContent = compact
      ? `Lv${level}/100`
      : `${t('level')} ${level}/100 · ${Math.floor(planet.progression.xp)} XP`;

    for (const key of ENV_KEYS) {
      const value = planet.environment[key];
      const display = key === 'temperature' ? `${value.toFixed(1)}°` : Math.round(value).toString();
      (this.statsRoot.querySelector(`[data-value="${key}"]`) as HTMLElement).textContent = display;
      (this.statsRoot.querySelector(`[data-bar="${key}"]`) as HTMLElement).style.width = `${Math.max(0, Math.min(100, value))}%`;
    }

    const eco = planet.ecosystem;
    const fauna = planet.fauna;
    const extinctLabels = (fauna?.extinct ?? []).map((id) => SPECIES_DEFS[id].label).join(', ');
    this.ecosystem.innerHTML =
      `<strong>${t('ecosystem')}</strong><br>` +
      `${t('vegetation')} ${Math.round(eco.vegetation)} · ${t('wildlife')} ${Math.round(eco.wildlife)}<br>` +
      `${t('population')} ${eco.population} · ${t('health')} ${eco.health}<br>` +
      `${t('fauna')} ${fauna?.agents.length ?? 0} ${t('agents')} · ${fauna?.discovered.length ?? 0} ${t('speciesFound')}` +
      (extinctLabels ? `<br>${t('extinct')}: ${extinctLabels}` : '');
    this.renderEcoDetail(planet);

    const weather = WEATHER_DEFS[planet.weather.type];
    this.weatherRoot.innerHTML =
      `<strong>${t('weather')}: ${t(weather.type)}</strong><br>` +
      `${t('intensity')} ${Math.round(planet.weather.intensity * 100)}% · ${planet.weather.remainingTicks} ${t('ticksRemaining')}`;

    if (!planet.events) planet.events = {};
    this.eventsRoot.innerHTML =
      `<strong>${t('optionalEvents')}</strong>` +
      EVENT_DEFS.map((event) => {
        const progress = planet.events[event.id] ?? { status: 'active', progress: 0 };
        const done = progress.status === 'complete';
        return `<div class="event${done ? ' done' : ''}" data-event="${event.id}">${done ? '✓' : '○'} ${event.title} <span>${event.progressLabel(progress.progress, event.target)}</span></div>`;
      }).join('');

    const view = missionView(planet);
    const era = eraForLevel(level);
    const percent = Math.round(view.progress * 100);
    const missionDone = view.status === 'complete';
    const systemLine = view.system ? `<br>Sistem ${view.system}: ${view.systemScore}/100` : '';
    this.mission.innerHTML = missionDone
      ? `<strong>${t('completed')}</strong><br>${view.title} ✓<br>${MISSION_TYPE_LABELS[view.type]} · +${view.rewardXp} XP`
      : view.locked
        ? `<strong>${t('mission')}: ${view.title}</strong><br>${t('locked')} — this era's mechanic is not available yet.`
        : `<strong>${t('mission')}: ${view.title}</strong><br>${MISSION_TYPE_LABELS[view.type]} · progress ${percent}%${systemLine}<br>Hold ${view.holdTicks}/3 ticks · +${view.rewardXp} XP`;

    const stage = Math.max(1, Math.min(6, planet.stage));
    const missionLine = missionDone
      ? `${t('mission')} ${view.title} ✓`
      : view.locked
        ? `${t('mission')} ${view.title} ${t('locked').toLowerCase()}`
        : `${t('mission')} ${view.title} · ${percent}% · ${view.holdTicks}/3`;
    this.objectiveStrip.innerHTML =
      `<span class="objective-stage">${era.name} · Lv ${level}/100</span>` +
      `<span class="objective-goal">${STAGE_GOALS[stage]}</span>` +
      `<span class="objective-mission${missionDone ? ' done' : ''}">${missionLine}</span>`;

    for (const button of this.categoryRoot.querySelectorAll<HTMLButtonElement>('[data-type]')) {
      const type = button.dataset.type as ObjectType;
      const locked = !planet.progression.unlockedObjects.includes(type);
      button.disabled = locked;
      button.title = locked ? `${t('unlockedAt')} ${UNLOCK_LEVEL[type]}` : this.describeObject(type);
      button.classList.toggle('active', !locked && selected === type);
    }
    for (const button of this.objectList.querySelectorAll<HTMLButtonElement>('[data-object]')) {
      const type = button.dataset.object as ObjectType;
      const locked = !planet.progression.unlockedObjects.includes(type);
      button.disabled = locked;
      button.title = locked ? `Terbuka di level ${UNLOCK_LEVEL[type]}` : this.describeObject(type);
      button.classList.toggle('active', !locked && selected === type);
    }
    if (this.objectInfo) {
      this.objectInfo.textContent = selected ? this.describeObject(selected) : '';
      this.objectInfo.style.display = selected ? 'block' : 'none';
    }
    this.applyTutorial();
  }

  private applyTutorial(): void {
    if (this.tutorialFocus) {
      this.tutorialFocus.classList.remove('tutorial-focus');
      this.tutorialFocus = null;
    }
    if (!this.tutorialView?.active) return;
    const stage = this.objectiveStrip.querySelector<HTMLElement>('.objective-stage');
    const goal = this.objectiveStrip.querySelector<HTMLElement>('.objective-goal');
    if (stage) stage.textContent = this.tutorialView.label;
    if (goal) goal.textContent = this.tutorialView.instruction;
    const target = this.tutorialView.focus === 'tree'
      ? this.objectList.querySelector<HTMLElement>('[data-object="tree"]')
      : this.tutorialView.focus === 'objective'
        ? this.objectiveStrip
        : null;
    if (target) {
      target.classList.add('tutorial-focus');
      this.tutorialFocus = target;
    }
  }

  describeObject(type: ObjectType): string {
    const def = OBJECT_DEFS[type];
    const parts = Object.entries(def.effects)
      .filter(([, value]) => typeof value === 'number' && Math.abs(value) > 0.0001)
      .map(([key, value]) => {
        const label = t(key);
        const sign = (value as number) > 0 ? '+' : '';
        return `${label} ${sign}${(value as number).toFixed(2)}`;
      });
    const eco = def.ecoEffects
      ? Object.entries(def.ecoEffects)
          .filter(([, value]) => typeof value === 'number' && Math.abs(value) > 0.0001)
          .map(([key, value]) => {
            const label = key === 'vegetation' ? 'Vegetasi' : key === 'wildlife' ? 'Satwa' : key === 'population' ? 'Populasi' : key;
            const sign = (value as number) > 0 ? '+' : '';
            return `${label} ${sign}${(value as number).toFixed(2)}`;
          })
      : [];
    const effectText = [...parts, ...eco].join(' · ');
    return effectText ? `${t(type)} · ${t('effectsPerTick')}: ${effectText}` : t(type);
  }

  private renderEcoDetail(planet: PlanetState): void {
    if (!this.ecoVisible) return;
    const config = ecosystemConfigOf(planet);
    if (!config) {
      this.ecoDetail.innerHTML = '<strong>Ekologi</strong><br>Belum tersedia untuk planet ini.';
      return;
    }
    const context = habitatContextFor(planet, config);
    const metrics = planet.eco.metrics;
    const rows = config.species.map((definition) => {
      const population = planet.eco.populations[definition.id];
      const score = scoreHabitat(definition, context);
      if (!population) return '';
      const percent = Math.max(0, Math.min(100, (population.estimate / Math.max(1, population.capacity)) * 100));
      const trend = population.trend > 0.05 ? '▲' : population.trend < -0.05 ? '▼' : '•';
      const limit = score?.limitingFactor ?? '-';
      return (
        `<div class="eco-name"><span>${definition.name}</span><span>${Math.round(population.estimate)}/${Math.round(population.capacity)} ${trend}</span></div>` +
        `<div class="eco-bar"><i style="width:${percent.toFixed(0)}%"></i></div>` +
        `<div class="eco-limit">batas: ${limit}</div>`
      );
    }).join('');
    const guildRows = SPECIES_ORDER.map((species) => {
      const status = guildStatus(planet, species);
      const agents = planet.fauna?.agents.filter((agent) => agent.species === species).length ?? 0;
      return (
        `<div class="eco-name"><span>${SPECIES_DEFS[species].label} (agen)</span><span>${agents} agen</span></div>` +
        `<div class="eco-limit">pop ${Math.round(status?.estimate ?? 0)} · pangan ${Math.round((status?.foodFactor ?? 0) * 100)}%</div>`
      );
    }).join('');
    this.ecoDetail.innerHTML =
      `<strong>Ekologi ${config.name}</strong><br>` +
      (planet.eco.cryo.seasonId !== 'none'
        ? `Musim ${planet.eco.cryo.seasonName} · es ${planet.eco.cryo.iceCoverage.toFixed(0)}% · salju ${planet.eco.cryo.snowCover.toFixed(0)}% · stres ${planet.eco.cryo.thawStress.toFixed(0)}%<br>`
        : '') +
      (planet.eco.volcano.seasonId !== 'none'
        ? `Musim ${planet.eco.volcano.seasonName} · panas ${planet.eco.volcano.heat.toFixed(0)}% · lava ${planet.eco.volcano.lavaFlow.toFixed(0)}% · abu ${planet.eco.volcano.ash.toFixed(0)}% · stres ${planet.eco.volcano.eruptionStress.toFixed(0)}%<br>`
        : '') +
      (planet.eco.ocean.seasonId !== 'none'
        ? `Musim ${planet.eco.ocean.seasonName} · arus ${planet.eco.ocean.current.toFixed(0)}% · karang ${planet.eco.ocean.reefHealth.toFixed(0)}% · plankton ${planet.eco.ocean.plankton.toFixed(0)}% · pemutihan ${planet.eco.ocean.bleaching.toFixed(0)}%<br>`
        : '') +
      (planet.eco.fungal.seasonId !== 'none'
        ? `Musim ${planet.eco.fungal.seasonName} · jaringan ${planet.eco.fungal.network.toFixed(0)}% · spora ${planet.eco.fungal.spores.toFixed(0)}% · cahaya ${planet.eco.fungal.glow.toFixed(0)}% · stres ${planet.eco.fungal.networkStress.toFixed(0)}%<br>`
        : '') +
      (planet.eco.sky.seasonId !== 'none'
        ? planet.planetId === 'cosmos'
          ? `Fase ${planet.eco.sky.seasonName} · kisi ${planet.eco.sky.connectivity.toFixed(0)}% · radiasi ${planet.eco.sky.wind.toFixed(0)}% · cahaya ${planet.eco.sky.blossom.toFixed(0)}% · gravitasi ${planet.eco.sky.uplift.toFixed(0)}%<br>`
          : `Musim ${planet.eco.sky.seasonName} · konektivitas ${planet.eco.sky.connectivity.toFixed(0)}% · angin ${planet.eco.sky.wind.toFixed(0)}% · mekar ${planet.eco.sky.blossom.toFixed(0)}% · stres ${planet.eco.sky.isolationStress.toFixed(0)}%<br>`
        : '') +
      (planet.eco.forest.seasonId !== 'none'
        ? `Musim ${planet.eco.forest.seasonName} · serasah ${planet.eco.forest.leafLitter.toFixed(0)}% · simpanan ${planet.eco.forest.storage.toFixed(0)}% · hibernasi ${planet.eco.forest.hibernation.toFixed(0)}% · embun ${planet.eco.forest.frostStress.toFixed(0)}%<br>`
        : '') +
      `Spesies ${metrics.speciesCount} · Populasi ${metrics.totalPopulation}<br>` +
      `Habitat ${Math.round(metrics.habitatHealth)} · Pangan ${Math.round(metrics.foodAvailability)} · Detritus ${planet.eco.detritus.toFixed(1)}<br>` +
      `<div class="eco-list">${rows}</div>` +
      '<div class="eco-title">Rantai makanan &amp; agen</div>' +
      `<div class="eco-list">${guildRows}</div>`;
  }

  notify(message: string, warn = false): void {
    window.clearTimeout(this.toastTimer);
    this.toast.textContent = message;
    this.toast.classList.toggle('warn', warn);
    this.toast.classList.add('show');
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('show'), 3200);
  }
}

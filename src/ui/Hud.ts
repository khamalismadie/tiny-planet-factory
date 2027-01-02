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
import { CATEGORY_ICONS, ENV_ICONS, OBJECT_ICONS, UI_ICONS, weatherEmojiIcon } from './icons';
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
  onUndo: () => void;
  onSpeedCycle: () => void;
  onToggleMute: () => void;
}

const ENV_LABELS: Record<EnvKey, string> = {
  temperature: 'Suhu',
  water: 'Air',
  humidity: 'Kelembapan',
  oxygen: 'Oksigen',
  fertility: 'Kesuburan',
  biodiversity: 'Biodiversitas',
  energy: 'Energi',
  stability: 'Stabilitas',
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
  private readonly statsPanel = document.getElementById('stats-panel')!;
  private readonly statsToggle = document.getElementById('status-toggle-btn') as HTMLButtonElement | null;
  private readonly objectiveStrip = document.getElementById('objective-strip')!;
  private readonly objectInfo = document.getElementById('object-info');
  private readonly nameLabel = document.getElementById('planet-name')!;
  private readonly stageLabel = document.getElementById('stage-label')!;
  private readonly levelLabel = document.getElementById('level-label')!;
  private readonly pauseButton = document.getElementById('pause-btn') as HTMLButtonElement;
  private readonly speedButton = document.getElementById('speed-btn') as HTMLButtonElement | null;
  private readonly soundButton = document.getElementById('sound-btn') as HTMLButtonElement | null;
  private readonly undoButton = document.getElementById('undo-btn') as HTMLButtonElement | null;
  private readonly objectCountLabel = document.getElementById('object-count');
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
  private isPaused = false;
  private lastPlanet: PlanetState | null = null;
  private lastSelected: ObjectType | null = null;

  constructor(callbacks: HudCallbacks) {
    this.callbacks = callbacks;
    this.ecoDetail.classList.toggle('hidden', !this.ecoVisible);
    this.buildBuildPanel();
    this.buildStats();
    this.bindTopBar();
    window.addEventListener('tpf:localechange', () => this.applyLocale());
  }

  private applyLocale(): void {
    for (const section of this.categoryRoot.querySelectorAll<HTMLElement>('.category')) {
      const cat = section.dataset.category as keyof typeof CATEGORY_LABELS | undefined;
      const label = section.querySelector<HTMLElement>('.category-title > span');
      if (cat && label) label.textContent = t(cat);
    }
    for (const button of this.categoryRoot.querySelectorAll<HTMLButtonElement>('[data-type]')) {
      const type = button.dataset.type as ObjectType;
      const label = button.querySelector<HTMLElement>('.tool-label');
      if (label) label.textContent = t(type);
    }
    for (const button of this.objectList.querySelectorAll<HTMLButtonElement>('[data-object]')) {
      const type = button.dataset.object as ObjectType;
      const label = button.querySelector<HTMLElement>('.tool-label');
      if (label) label.textContent = t(type);
    }
    for (const key of ENV_KEYS) {
      const label = this.statsRoot.querySelector<HTMLElement>(`[data-stat="${key}"] .stat-label > span`);
      if (label) label.textContent = t(key);
    }
    this.setPaused(this.isPaused);
    if (this.statsToggle) {
      const open = this.statsPanel.classList.contains('mobile-open');
      this.statsToggle.textContent = t(open ? 'closeStatus' : 'status');
    }
    if (this.lastPlanet) this.update(this.lastPlanet, this.lastSelected);
  }

  private buildBuildPanel(): void {
    for (const category of CATEGORIES) {
      const section = document.createElement('div');
      section.className = 'category';
      section.dataset.category = category;
      const title = document.createElement('span');
      title.className = 'category-title';
      title.innerHTML = `${CATEGORY_ICONS[category]}<span>${CATEGORY_LABELS[category]}</span>`;
      section.appendChild(title);
      const items = document.createElement('div');
      items.className = 'items';
      for (const type of OBJECT_ORDER.filter((candidate) => OBJECT_DEFS[candidate].category === category)) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tool-btn';
        button.dataset.type = type;
        button.innerHTML = `${OBJECT_ICONS[type]}<span class="tool-label">${OBJECT_DEFS[type].label}</span>`;
        button.addEventListener('click', () => this.callbacks.onSelect(type));
        items.appendChild(button);
      }
      section.appendChild(items);
      this.categoryRoot.appendChild(section);
    }
    for (const type of OBJECT_ORDER) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'inv-btn';
      button.dataset.object = type;
      button.innerHTML = `${OBJECT_ICONS[type]}<span class="tool-label">${OBJECT_DEFS[type].label}</span>`;
      button.addEventListener('click', () => this.callbacks.onSelect(type));
      this.objectList.appendChild(button);
    }
  }

  private buildStats(): void {
    for (const key of ENV_KEYS) {
      const row = document.createElement('div');
      row.className = 'stat';
      row.dataset.stat = key;
      row.innerHTML = `<div class="row"><span class="stat-label">${ENV_ICONS[key]}<span>${ENV_LABELS[key]}</span></span><span class="stat-val" data-value="${key}">0</span></div><div class="bar"><i data-bar="${key}"></i></div>`;
      this.statsRoot.appendChild(row);
    }
  }

  private bindTopBar(): void {
    this.pauseButton.setAttribute('aria-pressed', 'false');
    this.pauseButton.addEventListener('click', () => {
      const paused = !this.isPaused;
      this.callbacks.onPause(paused);
      this.setPaused(paused);
    });
    this.speedButton?.addEventListener('click', () => this.callbacks.onSpeedCycle());
    this.soundButton?.addEventListener('click', () => this.callbacks.onToggleMute());
    if (this.undoButton) {
      this.undoButton.innerHTML = `${UI_ICONS.undo}<span>Undo</span>`;
      this.undoButton.addEventListener('click', () => this.callbacks.onUndo());
    }
    this.setMuted(false);
    const closeDna = (): void => {
      if (this.modal.classList.contains('hidden')) return;
      this.callbacks.onCloseDna();
      this.modal.classList.add('hidden');
    };
    const closeTelemetry = (): void => {
      this.telemetryModal.classList.add('hidden');
    };
    this.statsToggle?.addEventListener('click', () => {
      const open = !this.statsPanel.classList.contains('mobile-open');
      this.statsPanel.classList.toggle('mobile-open', open);
      this.statsToggle?.setAttribute('aria-expanded', String(open));
      this.statsToggle!.textContent = t(open ? 'closeStatus' : 'status');
    });
    document.getElementById('menu-btn')!.addEventListener('click', () => this.callbacks.onMenu());
    document.getElementById('dna-btn')!.addEventListener('click', () => this.openDna());
    document.getElementById('dna-close')!.addEventListener('click', closeDna);
    this.modal.addEventListener('click', (event) => {
      if (event.target === this.modal) closeDna();
    });
    this.telemetryModal.addEventListener('click', (event) => {
      if (event.target === this.telemetryModal) closeTelemetry();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (!this.modal.classList.contains('hidden')) closeDna();
      else if (!this.telemetryModal.classList.contains('hidden')) closeTelemetry();
      else if (this.statsPanel.classList.contains('mobile-open')) this.statsToggle?.click();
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
    document.getElementById('telemetry-close')!.addEventListener('click', closeTelemetry);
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

  setPaused(paused: boolean): void {
    this.isPaused = paused;
    this.pauseButton.textContent = paused ? t('resume') : t('pause');
    this.pauseButton.setAttribute('aria-pressed', String(paused));
    this.pauseButton.classList.toggle('active', paused);
  }

  setSpeed(speed: 1 | 2 | 4): void {
    if (!this.speedButton) return;
    this.speedButton.textContent = `${speed}×`;
    this.speedButton.classList.toggle('active', speed > 1);
    this.speedButton.setAttribute('aria-label', `Kecepatan simulasi ${speed}x`);
  }

  setMuted(muted: boolean): void {
    if (!this.soundButton) return;
    this.soundButton.innerHTML = muted ? UI_ICONS.soundOff : UI_ICONS.soundOn;
    this.soundButton.classList.toggle('muted', muted);
    this.soundButton.setAttribute('aria-pressed', String(muted));
    this.soundButton.setAttribute('aria-label', muted ? 'Nyalakan suara' : 'Bisukan suara');
    this.soundButton.title = muted ? 'Nyalakan suara' : 'Bisukan suara';
  }

  pulseLevel(): void {
    this.levelLabel.classList.remove('level-pulse');
    void this.levelLabel.offsetWidth;
    this.levelLabel.classList.add('level-pulse');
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
      : `Level ${level}/100 · ${Math.floor(planet.progression.xp)} XP`;

    for (const key of ENV_KEYS) {
      const value = planet.environment[key];
      const display = key === 'temperature' ? `${value.toFixed(1)}°` : Math.round(value).toString();
      const row = this.statsRoot.querySelector<HTMLElement>(`[data-stat="${key}"]`);
      if (row) {
        const status = key === 'temperature'
          ? (value < 5 || value > 42 ? 'low' : value >= 14 && value <= 28 ? 'good' : 'normal')
          : (value < 25 ? 'low' : value >= 65 ? 'good' : 'normal');
        row.dataset.status = status;
      }
      (this.statsRoot.querySelector(`[data-value="${key}"]`) as HTMLElement).textContent = display;
      const barWidth = key === 'temperature'
        ? Math.max(0, Math.min(100, ((value + 20) / 80) * 100))
        : Math.max(0, Math.min(100, value));
      (this.statsRoot.querySelector(`[data-bar="${key}"]`) as HTMLElement).style.width = `${barWidth}%`;
    }

    const eco = planet.ecosystem;
    const fauna = planet.fauna;
    const extinctLabels = (fauna?.extinct ?? []).map((id) => SPECIES_DEFS[id].label).join(', ');
    this.ecosystem.innerHTML =
      `<strong class="section-head">${UI_ICONS.leaf}<span>${t('ecosystem')}</span></strong>` +
      `<div class="eco-grid">` +
      `<div class="eco-cell"><span>${t('vegetation')}</span><b>${Math.round(eco.vegetation)}</b></div>` +
      `<div class="eco-cell"><span>${t('wildlife')}</span><b>${Math.round(eco.wildlife)}</b></div>` +
      `<div class="eco-cell"><span>${t('population')}</span><b>${eco.population}</b></div>` +
      `<div class="eco-cell"><span>${t('health')}</span><b>${eco.health}</b></div>` +
      `</div>` +
      `<div class="eco-meta">${t('fauna')} ${fauna?.agents.length ?? 0} ${t('agents')} · ${fauna?.discovered.length ?? 0} ${t('speciesFound')}</div>` +
      (extinctLabels ? `<div class="eco-extinct">${t('extinct')}: ${extinctLabels}</div>` : '');
    this.renderEcoDetail(planet);

    const weather = WEATHER_DEFS[planet.weather.type];
    this.weatherRoot.innerHTML =
      `<strong class="section-head">${weatherEmojiIcon(planet.weather.type)}<span>${t('weather')}: ${t(weather.type)}</span></strong>` +
      `<div class="weather-meta">${t('intensity')} ${Math.round(planet.weather.intensity * 100)}% · ${planet.weather.remainingTicks} ${t('ticksRemaining')}</div>`;

    if (!planet.events) planet.events = {};
    this.eventsRoot.innerHTML =
      `<strong class="section-head">${UI_ICONS.flag}<span>${t('optionalEvents')}</span></strong>` +
      EVENT_DEFS.map((event) => {
        const progress = planet.events[event.id] ?? { status: 'active', progress: 0 };
        const done = progress.status === 'complete';
        return `<div class="event${done ? ' done' : ''}" data-event="${event.id}"><span class="event-mark">${done ? '✓' : '○'}</span><span class="event-body"><b>${event.title}</b> <span>${event.progressLabel(progress.progress, event.target)}</span></span></div>`;
      }).join('');

    const view = missionView(planet);
    const era = eraForLevel(level);
    const percent = Math.round(view.progress * 100);
    const missionDone = view.status === 'complete';
    const systemLine = view.system ? `<div class="mission-meta">Sistem ${view.system}: ${view.systemScore}/100</div>` : '';
    this.mission.innerHTML = missionDone
      ? `<strong class="section-head done">${UI_ICONS.target}<span>Misi selesai</span></strong><div class="mission-title">${view.title} ✓</div><div class="mission-meta">${MISSION_TYPE_LABELS[view.type]} · +${view.rewardXp} XP</div>`
      : view.locked
        ? `<strong class="section-head">${UI_ICONS.lock}<span>Misi: ${view.title}</span></strong><div class="mission-meta">Terkunci — mekanik era ini belum tersedia.</div>`
        : `<strong class="section-head">${UI_ICONS.target}<span>Misi: ${view.title}</span></strong><div class="mission-meta">${MISSION_TYPE_LABELS[view.type]} · progres ${percent}%</div>${systemLine}<div class="mission-bar"><i style="width:${Math.max(0, Math.min(100, percent))}%"></i></div><div class="mission-meta">Tahan ${view.holdTicks}/3 tick · +${view.rewardXp} XP</div>`;

    const stage = Math.max(1, Math.min(6, planet.stage));
    const missionLine = missionDone
      ? `Misi ${view.title} selesai ✓`
      : view.locked
        ? `Misi ${view.title} terkunci`
        : `Misi ${view.title} · ${percent}% · ${view.holdTicks}/3`;
    this.objectiveStrip.innerHTML =
      `<span class="objective-stage">${era.name} · Lv ${level}/100</span>` +
      `<span class="objective-goal">${STAGE_GOALS[stage]}</span>` +
      `<span class="objective-mission${missionDone ? ' done' : ''}">${missionLine}</span>`;

    for (const button of this.categoryRoot.querySelectorAll<HTMLButtonElement>('[data-type]')) {
      const type = button.dataset.type as ObjectType;
      const locked = !planet.progression.unlockedObjects.includes(type);
      const isSelected = !locked && selected === type;
      button.disabled = locked;
      button.title = locked ? `${t('unlockedAt')} ${UNLOCK_LEVEL[type]}` : this.describeObject(type);
      button.classList.toggle('active', isSelected);
      button.setAttribute('aria-pressed', String(isSelected));
    }
    for (const button of this.objectList.querySelectorAll<HTMLButtonElement>('[data-object]')) {
      const type = button.dataset.object as ObjectType;
      const locked = !planet.progression.unlockedObjects.includes(type);
      const isSelected = !locked && selected === type;
      button.disabled = locked;
      button.title = locked ? `${t('unlockedAt')} ${UNLOCK_LEVEL[type]}` : this.describeObject(type);
      button.classList.toggle('active', isSelected);
      button.setAttribute('aria-pressed', String(isSelected));
    }
    if (this.objectInfo) {
      if (selected) {
        this.objectInfo.innerHTML = this.renderObjectInfoChips(selected);
        this.objectInfo.style.display = 'flex';
      } else {
        this.objectInfo.innerHTML = '';
        this.objectInfo.style.display = 'none';
      }
    }
    if (this.undoButton) {
      this.undoButton.disabled = planet.objects.length === 0;
      this.undoButton.title = planet.objects.length > 0 ? 'Batalkan objek terakhir (Z)' : 'Belum ada objek';
    }
    if (this.objectCountLabel) {
      this.objectCountLabel.textContent = `${planet.objects.length} objek`;
    }
    this.applyTutorial();
  }

  private renderObjectInfoChips(type: ObjectType): string {
    const def = OBJECT_DEFS[type];
    const chips: string[] = [];
    for (const [key, value] of Object.entries(def.effects)) {
      if (typeof value !== 'number' || Math.abs(value) <= 0.0001) continue;
      const label = ENV_LABELS[key as EnvKey] ?? key;
      const sign = value > 0 ? '+' : '';
      chips.push(`<span class="effect-chip ${value > 0 ? 'pos' : 'neg'}">${label} ${sign}${value.toFixed(2)}</span>`);
    }
    if (def.ecoEffects) {
      for (const [key, value] of Object.entries(def.ecoEffects)) {
        if (typeof value !== 'number' || Math.abs(value) <= 0.0001) continue;
        const label = key === 'vegetation' ? 'Vegetasi' : key === 'wildlife' ? 'Satwa' : key === 'population' ? 'Populasi' : key;
        const sign = value > 0 ? '+' : '';
        chips.push(`<span class="effect-chip ${value > 0 ? 'pos' : 'neg'}">${label} ${sign}${value.toFixed(2)}</span>`);
      }
    }
    return `<strong class="object-info-name">${def.label}</strong>${chips.join('')}`;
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
        const label = ENV_LABELS[key as EnvKey] ?? key;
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
    return effectText ? `${def.label} · efek/tick: ${effectText}` : def.label;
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

  notify(message: string, tone: boolean | 'celebrate' = false): void {
    window.clearTimeout(this.toastTimer);
    this.toast.textContent = message;
    this.toast.classList.toggle('warn', tone === true);
    this.toast.classList.toggle('celebrate', tone === 'celebrate');
    this.toast.classList.add('show');
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('show'), tone === 'celebrate' ? 3800 : 3200);
  }
}

import {
  BUILDABLE_ORDER,
  BUILDING_DEFS,
  ERA_LABELS,
  POWER_DEFS,
  POWER_ORDER,
  SEASON_DURATION_TICKS,
  SEASON_LABELS,
  TECH_DEFS,
  TECH_ORDER,
  ZONE_DEFS,
  ZONE_ORDER,
} from '../content/civilization';
import { buildAdvisorReport } from '../sim/civ/advisor';
import { canAffordBuilding } from '../sim/civ/engine';
import { BUILDING_SYNERGY_RULES } from '../sim/civ/grid';
import { buildLivingPlanetSummary } from '../sim/civ/livingPlanet';
import { ARTIFACT_CARDS, type ArtifactId } from '../sim/civ/meta';
import type { BuildingType, PowerId, TechId, ZoneKind } from '../sim/civ/types';
import type { PlanetState } from '../sim/types';
import { BUILDING_ICONS, POWER_ICONS, ZONE_ICONS } from './civIcons';

export type LeftTab = 'eco' | 'building' | 'power' | 'zone';
export type RightTab = 'civ' | 'queue' | 'advisor' | 'eco';

export type ActiveTool =
  | { kind: 'eco' }
  | { kind: 'building'; type: BuildingType }
  | { kind: 'power'; id: PowerId }
  | { kind: 'zone'; zone: ZoneKind };

export interface CivPanelCallbacks {
  onToolSelect: (tool: ActiveTool) => void;
  onMovePriority: (id: string, delta: -1 | 1) => void;
  onTogglePause: (id: string) => void;
  onCancelBuilding: (id: string) => void;
  onResearch: (techId: TechId) => void;
  onQuickAction: (kind: string, target: string) => void;
  onSelectArtifact: (id: ArtifactId) => void;
}

const PHASE_LABELS: Record<string, string> = {
  CALM_GROWTH: 'Tenang',
  BUILD_UP: 'Siaga',
  CRISIS_EVENT: 'Krisis',
  RECOVERY: 'Pulih',
};

function formatCost(cost: { wood?: number; stone?: number; planks?: number; bricks?: number }): string {
  const parts: string[] = [];
  if (cost.wood) parts.push(`${cost.wood} Kayu`);
  if (cost.stone) parts.push(`${cost.stone} Batu`);
  if (cost.planks) parts.push(`${cost.planks} Papan`);
  if (cost.bricks) parts.push(`${cost.bricks} Bata`);
  return parts.length ? parts.join(' · ') : 'Gratis';
}

export class CivPanel {
  private readonly callbacks: CivPanelCallbacks;
  private leftTab: LeftTab = 'eco';
  private rightTab: RightTab = 'civ';
  private activeTool: ActiveTool = { kind: 'eco' };
  private lastPlanet: PlanetState | null = null;
  private advDetailsOpen = false;

  private readonly topMeta = document.getElementById('civ-meta');
  private readonly leftTabsRoot = document.getElementById('build-tabs');
  private readonly rightTabsRoot = document.getElementById('stats-tabs');
  private readonly ecoCategories = document.getElementById('categories');
  private readonly civBuildings = document.getElementById('civ-buildings');
  private readonly civPowers = document.getElementById('civ-powers');
  private readonly civZones = document.getElementById('civ-zones');
  private readonly civOverview = document.getElementById('civ-overview');
  private readonly civQueue = document.getElementById('civ-queue');
  private readonly civAdvisor = document.getElementById('civ-advisor');
  private readonly ecoStatsWrap = document.getElementById('eco-stats-wrap');

  constructor(callbacks: CivPanelCallbacks) {
    this.callbacks = callbacks;
    this.bindTabs();
    this.bindDelegation();
    this.applyTabVisibility();
  }

  private bindTabs(): void {
    this.leftTabsRoot?.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-left-tab]');
      if (btn?.dataset.leftTab) this.setLeftTab(btn.dataset.leftTab as LeftTab);
    });
    this.rightTabsRoot?.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-right-tab]');
      if (btn?.dataset.rightTab) this.setRightTab(btn.dataset.rightTab as RightTab);
    });
  }

  private bindDelegation(): void {
    this.civBuildings?.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-bld]');
      if (btn?.dataset.bld) this.callbacks.onToolSelect({ kind: 'building', type: btn.dataset.bld as BuildingType });
    });
    this.civPowers?.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-power]');
      if (btn?.dataset.power) this.callbacks.onToolSelect({ kind: 'power', id: btn.dataset.power as PowerId });
    });
    this.civZones?.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-zone]');
      if (btn?.dataset.zone) this.callbacks.onToolSelect({ kind: 'zone', zone: btn.dataset.zone as ZoneKind });
    });
    this.civQueue?.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('button');
      if (!el || el.disabled) return;
      const d = el.dataset;
      if (d.qUp) this.callbacks.onMovePriority(d.qUp, -1);
      else if (d.qDown) this.callbacks.onMovePriority(d.qDown, 1);
      else if (d.qPause) this.callbacks.onTogglePause(d.qPause);
      else if (d.qDel) this.callbacks.onCancelBuilding(d.qDel);
      else if (d.tech) this.callbacks.onResearch(d.tech as TechId);
    });
    this.civAdvisor?.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('button');
      if (!el || el.disabled) return;
      if (el.dataset.advKind) {
        this.callbacks.onQuickAction(el.dataset.advKind, el.dataset.advTarget ?? '');
      } else if (el.dataset.artifact) {
        this.callbacks.onSelectArtifact(el.dataset.artifact as ArtifactId);
      }
    });
  }

  setLeftTab(tab: LeftTab): void {
    this.leftTab = tab;
    if (tab === 'eco') this.activeTool = { kind: 'eco' };
    this.applyTabVisibility();
    if (this.lastPlanet) this.renderLeftActive(this.lastPlanet);
  }

  setRightTab(tab: RightTab): void {
    this.rightTab = tab;
    this.applyTabVisibility();
    if (this.lastPlanet) this.renderRightActive(this.lastPlanet);
  }

  setActiveTool(tool: ActiveTool): void {
    this.activeTool = tool;
    this.leftTab = tool.kind;
    this.applyTabVisibility();
    if (this.lastPlanet) this.renderLeftActive(this.lastPlanet);
  }

  getActiveTool(): ActiveTool {
    return this.activeTool;
  }

  private applyTabVisibility(): void {
    this.leftTabsRoot?.querySelectorAll<HTMLButtonElement>('[data-left-tab]').forEach((btn) => {
      const active = btn.dataset.leftTab === this.leftTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    this.rightTabsRoot?.querySelectorAll<HTMLButtonElement>('[data-right-tab]').forEach((btn) => {
      const active = btn.dataset.rightTab === this.rightTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    this.ecoCategories?.classList.toggle('hidden', this.leftTab !== 'eco');
    this.civBuildings?.classList.toggle('hidden', this.leftTab !== 'building');
    this.civPowers?.classList.toggle('hidden', this.leftTab !== 'power');
    this.civZones?.classList.toggle('hidden', this.leftTab !== 'zone');

    this.civOverview?.classList.toggle('hidden', this.rightTab !== 'civ');
    this.civQueue?.classList.toggle('hidden', this.rightTab !== 'queue');
    this.civAdvisor?.classList.toggle('hidden', this.rightTab !== 'advisor');
    this.ecoStatsWrap?.classList.toggle('hidden', this.rightTab !== 'eco');
  }

  update(planet: PlanetState): void {
    this.lastPlanet = planet;
    const civ = planet.civ;
    const seasonLeft = SEASON_DURATION_TICKS - civ.seasonTick;
    if (this.topMeta) {
      const freezeNote = civ.lakeFrozen ? ' · Beku' : '';
      this.topMeta.textContent = `${ERA_LABELS[civ.era]} · ${SEASON_LABELS[civ.season]}${freezeNote} (${seasonLeft}) · ${Math.floor(civ.creatorPoints)} PC · ${civ.citizens.length} Warga`;
    }
    this.renderLeftActive(planet);
    this.renderRightActive(planet);
  }

  private renderLeftActive(planet: PlanetState): void {
    if (this.leftTab === 'building') this.renderBuildings(planet);
    else if (this.leftTab === 'power') this.renderPowers(planet);
    else if (this.leftTab === 'zone') this.renderZones(planet);
  }

  private renderRightActive(planet: PlanetState): void {
    if (this.rightTab === 'civ') this.renderOverview(planet);
    else if (this.rightTab === 'queue') this.renderQueueAndTech(planet);
    else if (this.rightTab === 'advisor') this.renderAdvisor(planet);
  }

  private renderBuildings(planet: PlanetState): void {
    if (!this.civBuildings) return;
    const civ = planet.civ;
    this.civBuildings.innerHTML = BUILDABLE_ORDER.map((type) => {
      const def = BUILDING_DEFS[type];
      const check = canAffordBuilding(civ, type);
      const selected = this.activeTool.kind === 'building' && this.activeTool.type === type;
      const status = def.techRequired && !civ.researched.includes(def.techRequired)
        ? `Riset: ${TECH_DEFS[def.techRequired].label}`
        : formatCost(def.cost);
      const synergy = BUILDING_SYNERGY_RULES[type]?.label;
      return `<button type="button" class="civ-card-btn${selected ? ' active' : ''}" data-bld="${type}" ${!check.ok ? 'data-locked="1"' : ''} title="${def.shortDesc}">
        <span class="civ-card-head">${BUILDING_ICONS[type]}<span class="civ-card-title">${def.label}</span></span>
        <span class="civ-card-meta">${status}</span>
        ${synergy ? `<span class="civ-synergy">${synergy}</span>` : ''}
        <span class="civ-card-desc">${def.shortDesc}</span>
      </button>`;
    }).join('');
  }

  private renderPowers(planet: PlanetState): void {
    if (!this.civPowers) return;
    const civ = planet.civ;
    const head = `<div class="civ-subnote">Saldo: <strong>${Math.floor(civ.creatorPoints)}</strong> Poin Cipta · +${civ.cpRate.toFixed(1)}/tick</div>`;
    this.civPowers.innerHTML = head + POWER_ORDER.map((id) => {
      const def = POWER_DEFS[id];
      const selected = this.activeTool.kind === 'power' && this.activeTool.id === id;
      const affordable = civ.creatorPoints >= def.cost;
      const modeLabel = def.kind === 'benevolent' ? 'Rahmat' : 'Murka';
      return `<button type="button" class="civ-card-btn${selected ? ' active' : ''}" data-power="${id}" ${!affordable ? 'data-locked="1"' : ''}>
        <span class="civ-card-head">${POWER_ICONS[id]}<span class="civ-card-title">${def.label}</span></span>
        <span class="civ-card-meta">${modeLabel} · ${def.cost === 0 ? 'Tanpa biaya' : `${def.cost} PC`}</span>
        <span class="civ-card-desc">${def.shortDesc}</span>
      </button>`;
    }).join('');
  }

  private renderZones(planet: PlanetState): void {
    if (!this.civZones) return;
    const count = (k: ZoneKind) => planet.civ.zones.filter((z) => z.kind === k).length;
    this.civZones.innerHTML = `<div class="civ-subnote">Ketuk bola untuk menetapkan atau menghapus zona. Rumah Warga otomatis memadat di dalam Tanah Suci.</div>` +
      ZONE_ORDER.map((kind) => {
        const def = ZONE_DEFS[kind];
        const selected = this.activeTool.kind === 'zone' && this.activeTool.zone === kind;
        return `<button type="button" class="civ-card-btn${selected ? ' active' : ''}" data-zone="${kind}">
          <span class="civ-card-head">${ZONE_ICONS[kind]}<span class="civ-card-title">${def.label}</span></span>
          <span class="civ-card-meta">Aktif: ${count(kind)}</span>
          <span class="civ-card-desc">${def.shortDesc}</span>
        </button>`;
      }).join('');
  }

  private renderOverview(planet: PlanetState): void {
    if (!this.civOverview) return;
    const prevDetails = this.civOverview.querySelector<HTMLDetailsElement>('.adv-details');
    if (prevDetails) this.advDetailsOpen = prevDetails.open;

    const civ = planet.civ;
    const r = civ.resources;
    const eq = civ.equilibrium;
    const dir = civ.director;
    const meta = civ.meta;
    const ds = civ.disasters;
    const lp = buildLivingPlanetSummary(planet);
    const activeThreat = civ.threats.length;
    const waterPct = Math.round((r.waterStored / Math.max(1, civ.waterCapacity)) * 100);
    const disasterLine = ds && (ds.fires.length || ds.storms.length || ds.meteors.length || ds.tsunamis.length)
      ? `<div class="eco-extinct">Api ${ds.fires.length} · Badai ${ds.storms.length} · Meteor ${ds.meteors.length} · Tsunami ${ds.tsunamis.length}</div>`
      : '';
    const tempTip = eq ? `Suhu global ${eq.globalTempC.toFixed(1)}°C` : `Suhu ${Math.round(planet.environment.temperature)}°C`;
    const atmTip = eq ? `CO₂ ${Math.round(eq.co2Ppm)} ppm (${eq.lastEmissionDelta >= 0 ? '+' : ''}${eq.lastEmissionDelta}/tick)` : `Oksigen ${Math.round(planet.environment.oxygen)}%`;
    const oceanTip = eq ? `Kenaikan laut ${eq.seaLevel.toFixed(2)} · Terendam ${eq.floodedCells} sel` : 'Kondisi perairan utama planet';
    const eventsHtml = lp.events
      .map((ev) => `<div class="lp-event"><span class="lp-time">${ev.myr.toFixed(1)} jt th</span><span>${ev.text}</span></div>`)
      .join('');

    this.civOverview.innerHTML = `
      <div class="civ-kv-grid">
        <div class="eco-cell"><span>Era</span><b>${civ.era === 'medieval' ? 'Pertengahan' : 'Batu'}</b></div>
        <div class="eco-cell"><span>Warga</span><b>${civ.citizens.length}</b></div>
        <div class="eco-cell"><span>Poin Cipta</span><b>${Math.floor(civ.creatorPoints)}</b></div>
        <div class="eco-cell"><span>Musim</span><b>${SEASON_LABELS[civ.season]}</b></div>
      </div>
      <div class="civ-note ${civ.lakeFrozen ? 'warn' : ''}">${civ.lakeFrozen ? 'Danau Beku — Pompa Mati' : 'Air Cair — Normal'} · Sisa ${SEASON_DURATION_TICKS - civ.seasonTick} tick</div>
      <div class="civ-section-label">Sumber Daya</div>
      <div class="civ-res-list">
        <div class="civ-res-row"><span>Air Waduk</span><b>${Math.round(r.waterStored)}/${civ.waterCapacity}</b></div>
        <div class="bar"><i style="width:${waterPct}%;background:var(--stat-water)"></i></div>
        <div class="civ-res-row"><span>Pangan · Kayu · Batu</span><b>${Math.round(r.food)} · ${Math.round(r.wood)} · ${Math.round(r.stone)}</b></div>
        <div class="civ-res-row"><span>Obat · Papan / Bata</span><b>${Math.round(r.herbs)} · ${Math.round(r.planks)}/${Math.round(r.bricks)}</b></div>
      </div>
      <div class="civ-section-label">Kondisi Planet Hidup</div>
      <div class="civ-res-list">
        <div class="civ-res-row tip-row" title="Identitas dunia yang berkembang dari suhu, laut, dan aktivitas geologi."><span>Kepribadian</span><b>${lp.personality}</b></div>
        <div class="civ-res-row tip-row" title="${tempTip}"><span>Iklim</span><b>${lp.climateLabel}</b></div>
        <div class="civ-res-row tip-row" title="${oceanTip}"><span>Laut</span><b>${lp.oceanLabel}</b></div>
        <div class="civ-res-row tip-row" title="${atmTip}"><span>Atmosfer</span><b>${lp.atmosphereLabel}</b></div>
        <div class="civ-res-row tip-row" title="${lp.adaptationNote}"><span>Evolusi</span><b>${lp.evolutionStage}</b></div>
        <div class="civ-res-row tip-row" title="Skor aktivitas geologi & tumbukan: ${lp.tectonicScore}/100"><span>Tektonik</span><b>${lp.tectonicLevel}</b></div>
        <div class="civ-res-row tip-row" title="Gabungan stabilitas ekosistem, Skor Harmoni, dan pertumbuhan Warga."><span>Skor Ketahanan</span><b>${lp.survivalScore}/100</b></div>
        ${activeThreat > 0 ? `<div class="eco-extinct">Ancaman aktif: ${activeThreat}</div>` : ''}
        ${disasterLine}
      </div>
      <details class="adv-details"${this.advDetailsOpen ? ' open' : ''}>
        <summary>Detail Lanjutan (Iklim, Evolusi & Geologi)</summary>
        <div class="civ-res-list">
          <div class="civ-res-row"><span>Usia Geologi</span><b>${lp.geologicalAgeMyr.toFixed(1)} jt th</b></div>
          <div class="civ-res-row"><span>Iman / Takut</span><b>${Math.round(civ.faith)}% / ${Math.round(civ.fear)}%</b></div>
          <div class="civ-res-row"><span>Stamina · Kurir</span><b>${Math.round(civ.avgStamina)}% · ${civ.courierRatioOk ? 'Lancar' : 'Macet'}</b></div>
          <div class="civ-res-row"><span>Hutan / Satwa / Wabah</span><b>${Math.round(civ.forestStock)}% / ${Math.round(civ.wildlifeStock)}% / ${Math.round(civ.plagueLevel)}%</b></div>
          ${eq ? `<div class="civ-res-row"><span>CO₂ (Δ/tick)</span><b>${Math.round(eq.co2Ppm)} ppm (${eq.lastEmissionDelta >= 0 ? '+' : ''}${eq.lastEmissionDelta})</b></div>
          <div class="civ-res-row"><span>Suhu Global</span><b>${eq.globalTempC.toFixed(1)}°C</b></div>
          <div class="civ-res-row"><span>Air Laut / Terendam</span><b>${eq.seaLevel.toFixed(2)} / ${eq.floodedCells} sel</b></div>
          <div class="civ-res-row"><span>Kawah Meteor</span><b>${eq.craterCells} sel</b></div>` : ''}
          ${dir ? `<div class="civ-res-row"><span>Fase Sutradara</span><b>${PHASE_LABELS[dir.state] ?? dir.state}</b></div>` : ''}
          ${meta ? `<div class="civ-res-row"><span>Skor Harmoni</span><b>${meta.harmonyScore}/100${meta.seedReady ? ' (Benih Siap)' : ''}</b></div>` : ''}
        </div>
        <div class="civ-section-label">Fisika, Atmosfer & Laut</div>
        <div class="civ-res-list">
          <div class="civ-res-row"><span>Gravitasi · Inti</span><b>${lp.physics.gravityMs2} m/s² · ${lp.physics.coreState.replace('Inti ', '')}</b></div>
          <div class="civ-res-row"><span>Magnet · Kebocoran</span><b>${lp.physics.magneticShielding} (${lp.physics.magneticFieldPct}%) · ${lp.physics.escapeRisk}</b></div>
          <div class="civ-res-row"><span>Tekanan · Langit</span><b>${lp.physics.pressureAtm} atm · ${lp.physics.skyTone}</b></div>
          <div class="civ-res-row"><span>Gas N₂ / O₂ / CO₂</span><b>${lp.physics.gases.n2Pct}% / ${lp.physics.gases.o2Pct}% / ${lp.physics.gases.co2Pct}%</b></div>
          <div class="civ-res-row"><span>Laut pH · Salinitas</span><b>${lp.physics.oceanPh} · ${lp.physics.salinityPpt}‰</b></div>
          <div class="civ-res-row"><span>Aurora · O₂ Laut</span><b>${lp.physics.auroraPct}% · ${lp.physics.dissolvedO2Pct}%</b></div>
        </div>
        <div class="civ-section-label">Pohon Evolusi (${lp.physics.biodiversityScore}/100)</div>
        <div class="civ-res-list">${lp.physics.evolutionTree.map((b) => `<div class="lp-event"><span class="lp-time">${b.node}</span><span>← ${b.parent} · ${b.trait}</span></div>`).join('')}</div>
        <div class="civ-section-label">Sejarah Planet</div>
        <div class="civ-res-list">${eventsHtml}</div>
      </details>
    `;
  }

  private renderQueueAndTech(planet: PlanetState): void {
    if (!this.civQueue) return;
    const civ = planet.civ;
    const pending = civ.buildings.filter((b) => b.progress < 1).sort((a, b) => a.priority - b.priority);
    const queueHtml = pending.length === 0
      ? '<div class="civ-subnote">Tidak ada proyek konstruksi aktif. Pilih tab Bangunan untuk membangun.</div>'
      : pending.map((b, idx) => {
          const def = BUILDING_DEFS[b.type];
          const pct = Math.round(b.progress * 100);
          return `<div class="civ-queue-row">
            <div class="civ-queue-head"><strong>#${idx + 1} ${def.label}${b.autonomous ? ' (Otomatis)' : ''}</strong><span>${b.paused ? 'Dijeda' : `${pct}%`}</span></div>
            <div class="bar"><i style="width:${pct}%"></i></div>
            <div class="civ-queue-actions">
              <button type="button" data-q-up="${b.id}" ${idx === 0 ? 'disabled' : ''}>Naik</button>
              <button type="button" data-q-down="${b.id}" ${idx === pending.length - 1 ? 'disabled' : ''}>Turun</button>
              <button type="button" data-q-pause="${b.id}">${b.paused ? 'Lanjut' : 'Jeda'}</button>
              <button type="button" data-q-del="${b.id}">Hapus</button>
            </div>
          </div>`;
        }).join('');
    const techHtml = TECH_ORDER.map((id) => {
      const def = TECH_DEFS[id];
      const done = civ.researched.includes(id);
      const canPay = civ.resources.wood >= def.costWood && civ.resources.stone >= def.costStone && civ.resources.food >= def.costFood;
      return `<div class="civ-tech-row">
        <div>
          <strong>${def.label}${done ? ' · Selesai' : ''}</strong>
          <div class="civ-card-desc">${def.shortDesc}</div>
          ${!done ? `<div class="civ-card-meta">${def.costWood} Kayu · ${def.costStone} Batu · ${def.costFood} Pangan</div>` : ''}
        </div>
        ${!done ? `<button type="button" data-tech="${id}" ${!canPay ? 'disabled' : ''}>Riset</button>` : ''}
      </div>`;
    }).join('');
    this.civQueue.innerHTML = `<div class="civ-section-label">Antrean Prioritas</div>${queueHtml}<div class="civ-section-label">Riset Peradaban</div>${techHtml}`;
  }

  private renderAdvisor(planet: PlanetState): void {
    if (!this.civAdvisor) return;
    const report = buildAdvisorReport(planet);
    const sevLabel = report.severity === 'critical' ? 'Kritis' : report.severity === 'warn' ? 'Waspada' : 'Stabil';
    const meta = planet.civ.meta;
    const activeIds = new Set(meta?.selectedArtifacts ?? []);
    const artifactHtml = ARTIFACT_CARDS.map((card) => {
      const active = activeIds.has(card.id);
      return `<button type="button" class="civ-artifact-card${active ? ' active' : ''}" data-artifact="${card.id}" ${active ? 'disabled' : ''}>
        <span class="civ-artifact-head"><strong>${card.title}</strong><span>${active ? 'Aktif' : card.effectLabel}</span></span>
        <span class="civ-card-desc">${card.description}</span>
      </button>`;
    }).join('');
    this.civAdvisor.innerHTML = `
      <div class="adv-head adv-${report.severity}"><strong>${report.headline}</strong><span>${sevLabel}</span></div>
      <div class="adv-telemetry">${report.telemetry.era} · ${report.telemetry.citizens} Warga · ${report.telemetry.biome}<br/>Krisis: ${report.telemetry.crises}</div>
      <div class="civ-section-label">1. Diagnosa Sistem</div>
      <p class="adv-text">${report.diagnosis}</p>
      <div class="civ-section-label">2. Tindakan Darurat (0–5 Menit)</div>
      <ul class="adv-list">${report.triage.map((t) => `<li>${t}</li>`).join('')}</ul>
      <div class="civ-section-label">3. Perbaikan Struktur Permanen</div>
      <ul class="adv-list">${report.structural.map((t) => `<li>${t}</li>`).join('')}</ul>
      <div class="civ-section-label">4. Peringatan Era Berikutnya</div>
      <p class="adv-text">${report.nextEra}</p>
      ${report.quickAction ? `<button type="button" class="adv-cta" data-adv-kind="${report.quickAction.kind}" data-adv-target="${report.quickAction.target}">${report.quickAction.label}</button>` : ''}
      <div class="civ-section-label">Kartu Mutasi & Artefak${meta?.seedReady ? ' · Benih Siap!' : ''}</div>
      <div class="civ-artifact-list">${artifactHtml}</div>
    `;
  }
}

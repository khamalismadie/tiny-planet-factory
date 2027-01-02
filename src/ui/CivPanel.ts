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
import type { BuildingType, PowerId, TechId, ZoneKind } from '../sim/civ/types';
import type { PlanetState } from '../sim/types';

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
}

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
    this.applyTabVisibility();
  }

  private bindTabs(): void {
    this.leftTabsRoot?.querySelectorAll<HTMLButtonElement>('[data-left-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.leftTab as LeftTab;
        this.setLeftTab(next);
      });
    });
    this.rightTabsRoot?.querySelectorAll<HTMLButtonElement>('[data-right-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.rightTab as RightTab;
        this.setRightTab(next);
      });
    });
  }

  setLeftTab(tab: LeftTab): void {
    this.leftTab = tab;
    if (tab === 'eco') this.activeTool = { kind: 'eco' };
    this.applyTabVisibility();
  }

  setRightTab(tab: RightTab): void {
    this.rightTab = tab;
    this.applyTabVisibility();
  }

  setActiveTool(tool: ActiveTool): void {
    this.activeTool = tool;
    if (tool.kind === 'building') this.leftTab = 'building';
    else if (tool.kind === 'power') this.leftTab = 'power';
    else if (tool.kind === 'zone') this.leftTab = 'zone';
    else this.leftTab = 'eco';
    this.applyTabVisibility();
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
    const civ = planet.civ;
    const seasonLeft = SEASON_DURATION_TICKS - civ.seasonTick;
    if (this.topMeta) {
      const freezeNote = civ.lakeFrozen ? ' · Beku' : '';
      this.topMeta.textContent = `${ERA_LABELS[civ.era]} · ${SEASON_LABELS[civ.season]}${freezeNote} (${seasonLeft}) · ${Math.floor(civ.creatorPoints)} Poin Cipta · ${civ.citizens.length} Warga`;
    }
    this.renderBuildings(planet);
    this.renderPowers(planet);
    this.renderZones(planet);
    this.renderOverview(planet);
    this.renderQueueAndTech(planet);
    this.renderAdvisor(planet);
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
      return `<button type="button" class="civ-card-btn${selected ? ' active' : ''}" data-bld="${type}" ${!check.ok ? 'data-locked="1"' : ''} title="${def.shortDesc}">
        <span class="civ-card-title">${def.label}</span>
        <span class="civ-card-meta">${status}</span>
        <span class="civ-card-desc">${def.shortDesc}</span>
      </button>`;
    }).join('');
    this.civBuildings.querySelectorAll<HTMLButtonElement>('[data-bld]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.bld as BuildingType;
        this.callbacks.onToolSelect({ kind: 'building', type });
      });
    });
  }

  private renderPowers(planet: PlanetState): void {
    if (!this.civPowers) return;
    const civ = planet.civ;
    const head = `<div class="civ-subnote">Saldo: <strong>${Math.floor(civ.creatorPoints)}</strong> Poin Cipta · +${civ.cpRate.toFixed(1)}/tick</div>`;
    const body = POWER_ORDER.map((id) => {
      const def = POWER_DEFS[id];
      const selected = this.activeTool.kind === 'power' && this.activeTool.id === id;
      const affordable = civ.creatorPoints >= def.cost;
      const modeLabel = def.kind === 'benevolent' ? 'Rahmat' : 'Murka';
      return `<button type="button" class="civ-card-btn${selected ? ' active' : ''}" data-power="${id}" ${!affordable ? 'data-locked="1"' : ''}>
        <span class="civ-card-title">${def.label}</span>
        <span class="civ-card-meta">${modeLabel} · ${def.cost === 0 ? 'Tanpa biaya' : `${def.cost} PC`}</span>
        <span class="civ-card-desc">${def.shortDesc}</span>
      </button>`;
    }).join('');
    this.civPowers.innerHTML = head + body;
    this.civPowers.querySelectorAll<HTMLButtonElement>('[data-power]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.power as PowerId;
        this.callbacks.onToolSelect({ kind: 'power', id });
      });
    });
  }

  private renderZones(planet: PlanetState): void {
    if (!this.civZones) return;
    const count = (k: ZoneKind) => planet.civ.zones.filter((z) => z.kind === k).length;
    this.civZones.innerHTML = `<div class="civ-subnote">Ketuk bola untuk menetapkan atau menghapus zona. Rumah Warga otomatis memadat di dalam Tanah Suci.</div>` +
      ZONE_ORDER.map((kind) => {
        const def = ZONE_DEFS[kind];
        const selected = this.activeTool.kind === 'zone' && this.activeTool.zone === kind;
        return `<button type="button" class="civ-card-btn${selected ? ' active' : ''}" data-zone="${kind}">
          <span class="civ-card-title">${def.label}</span>
          <span class="civ-card-meta">Aktif: ${count(kind)}</span>
          <span class="civ-card-desc">${def.shortDesc}</span>
        </button>`;
      }).join('');
    this.civZones.querySelectorAll<HTMLButtonElement>('[data-zone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const zone = btn.dataset.zone as ZoneKind;
        this.callbacks.onToolSelect({ kind: 'zone', zone });
      });
    });
  }

  private renderOverview(planet: PlanetState): void {
    if (!this.civOverview) return;
    const civ = planet.civ;
    const r = civ.resources;
    const activeThreat = civ.threats.length;
    const waterPct = Math.round((r.waterStored / Math.max(1, civ.waterCapacity)) * 100);
    const freezeText = civ.lakeFrozen ? 'Danau Beku — Pompa Mati' : 'Air Cair — Normal';
    this.civOverview.innerHTML = `
      <div class="civ-kv-grid">
        <div class="eco-cell"><span>Era</span><b>${civ.era === 'medieval' ? 'Pertengahan' : 'Batu'}</b></div>
        <div class="eco-cell"><span>Warga</span><b>${civ.citizens.length}</b></div>
        <div class="eco-cell"><span>Poin Cipta</span><b>${Math.floor(civ.creatorPoints)}</b></div>
        <div class="eco-cell"><span>Musim</span><b>${SEASON_LABELS[civ.season]}</b></div>
      </div>
      <div class="civ-note ${civ.lakeFrozen ? 'warn' : ''}">${freezeText} · Sisa ${SEASON_DURATION_TICKS - civ.seasonTick} tick</div>
      <div class="civ-section-label">Sumber Daya</div>
      <div class="civ-res-list">
        <div class="civ-res-row"><span>Air Waduk</span><b>${Math.round(r.waterStored)}/${civ.waterCapacity}</b></div>
        <div class="bar"><i style="width:${waterPct}%;background:var(--stat-water)"></i></div>
        <div class="civ-res-row"><span>Pangan</span><b>${Math.round(r.food)}</b></div>
        <div class="civ-res-row"><span>Kayu</span><b>${Math.round(r.wood)}</b></div>
        <div class="civ-res-row"><span>Batu</span><b>${Math.round(r.stone)}</b></div>
        <div class="civ-res-row"><span>Obat</span><b>${Math.round(r.herbs)}</b></div>
        <div class="civ-res-row"><span>Papan / Bata</span><b>${Math.round(r.planks)} / ${Math.round(r.bricks)}</b></div>
      </div>
      <div class="civ-section-label">Kondisi Warga & Alam</div>
      <div class="civ-res-list">
        <div class="civ-res-row"><span>Iman / Takut</span><b>${Math.round(civ.faith)}% / ${Math.round(civ.fear)}%</b></div>
        <div class="civ-res-row"><span>Stamina Komuter</span><b>${Math.round(civ.avgStamina)}%</b></div>
        <div class="civ-res-row"><span>Stok Hutan / Satwa</span><b>${Math.round(civ.forestStock)}% / ${Math.round(civ.wildlifeStock)}%</b></div>
        <div class="civ-res-row"><span>Wabah Miasma</span><b>${Math.round(civ.plagueLevel)}%</b></div>
        <div class="civ-res-row"><span>Logistik Kurir</span><b>${civ.courierRatioOk ? 'Lancar' : 'Macet'}</b></div>
        ${activeThreat > 0 ? `<div class="eco-extinct">Ancaman aktif: ${activeThreat}</div>` : ''}
      </div>
    `;
  }

  private renderQueueAndTech(planet: PlanetState): void {
    if (!this.civQueue) return;
    const civ = planet.civ;
    const pending = civ.buildings
      .filter((b) => b.progress < 1)
      .sort((a, b) => a.priority - b.priority);

    const queueHtml = pending.length === 0
      ? '<div class="civ-subnote">Tidak ada proyek konstruksi aktif. Pilih tab Bangunan untuk membangun.</div>'
      : pending.map((b, idx) => {
          const def = BUILDING_DEFS[b.type];
          const pct = Math.round(b.progress * 100);
          return `<div class="civ-queue-row">
            <div class="civ-queue-head">
              <strong>#${idx + 1} ${def.label}${b.autonomous ? ' (Otomatis)' : ''}</strong>
              <span>${b.paused ? 'Dijeda' : `${pct}%`}</span>
            </div>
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

    this.civQueue.innerHTML = `
      <div class="civ-section-label">Antrean Prioritas</div>
      ${queueHtml}
      <div class="civ-section-label">Riset Peradaban</div>
      ${techHtml}
    `;

    this.civQueue.querySelectorAll<HTMLButtonElement>('[data-q-up]').forEach((b) =>
      b.addEventListener('click', () => this.callbacks.onMovePriority(b.dataset.qUp!, -1)),
    );
    this.civQueue.querySelectorAll<HTMLButtonElement>('[data-q-down]').forEach((b) =>
      b.addEventListener('click', () => this.callbacks.onMovePriority(b.dataset.qDown!, 1)),
    );
    this.civQueue.querySelectorAll<HTMLButtonElement>('[data-q-pause]').forEach((b) =>
      b.addEventListener('click', () => this.callbacks.onTogglePause(b.dataset.qPause!)),
    );
    this.civQueue.querySelectorAll<HTMLButtonElement>('[data-q-del]').forEach((b) =>
      b.addEventListener('click', () => this.callbacks.onCancelBuilding(b.dataset.qDel!)),
    );
    this.civQueue.querySelectorAll<HTMLButtonElement>('[data-tech]').forEach((b) =>
      b.addEventListener('click', () => this.callbacks.onResearch(b.dataset.tech as TechId)),
    );
  }

  private renderAdvisor(planet: PlanetState): void {
    if (!this.civAdvisor) return;
    const report = buildAdvisorReport(planet);
    const sevLabel = report.severity === 'critical' ? 'Kritis' : report.severity === 'warn' ? 'Waspada' : 'Stabil';
    this.civAdvisor.innerHTML = `
      <div class="adv-head adv-${report.severity}">
        <strong>${report.headline}</strong>
        <span>${sevLabel}</span>
      </div>
      <div class="adv-telemetry">
        ${report.telemetry.era} · ${report.telemetry.citizens} Warga · ${report.telemetry.biome}<br/>
        Krisis: ${report.telemetry.crises}
      </div>
      <div class="civ-section-label">1. Diagnosa Sistem</div>
      <p class="adv-text">${report.diagnosis}</p>
      <div class="civ-section-label">2. Tindakan Darurat (0–5 Menit)</div>
      <ul class="adv-list">${report.triage.map((t) => `<li>${t}</li>`).join('')}</ul>
      <div class="civ-section-label">3. Perbaikan Struktur Permanen</div>
      <ul class="adv-list">${report.structural.map((t) => `<li>${t}</li>`).join('')}</ul>
      <div class="civ-section-label">4. Peringatan Era Berikutnya</div>
      <p class="adv-text">${report.nextEra}</p>
      ${report.quickAction ? `<button type="button" class="adv-cta" data-adv-kind="${report.quickAction.kind}" data-adv-target="${report.quickAction.target}">${report.quickAction.label}</button>` : ''}
    `;
    const cta = this.civAdvisor.querySelector<HTMLButtonElement>('[data-adv-kind]');
    cta?.addEventListener('click', () => {
      this.callbacks.onQuickAction(cta.dataset.advKind ?? '', cta.dataset.advTarget ?? '');
    });
  }
}

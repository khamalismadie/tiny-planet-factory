import {
  BatchedMesh3D,
  Material3D,
  Matrix4,
  Quaternion,
  RenderPassBit,
  Vector3,
  View3D,
} from '@pixi/3d';
import { SPECIES_ORDER } from '../content/species';
import type { SpeciesId, TerrainConfig, WildlifeAgent } from '../sim/types';
import { SPECIES_GEOMETRY, SPECIES_SCALE, type AssetGeometry, type SpeciesResolver } from './assetGeometry';
import { terrainRadius } from './terrain';

const PER_SPECIES_CAPACITY = 14;
const HOVER: Partial<Record<SpeciesId, number>> = { bird: 0.072, insect: 0.032 };
const LERP_WINDOW = 1.95;

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

interface AgentVisual {
  id: string;
  species: SpeciesId;
  prevDir: [number, number, number];
  targetDir: [number, number, number];
  heading: number;
  size: number;
  phase: number;
  elapsed: number;
}

interface Batch {
  batch: BatchedMesh3D;
  offset: number;
  slots: Array<AgentVisual | null>;
}

export class WildlifeRenderer {
  private readonly batches = new Map<SpeciesId, Batch>();
  private assets: Record<SpeciesId, AssetGeometry>;
  private readonly up = new Vector3(0, 1, 0);
  private readonly q = new Quaternion();
  private readonly yawQ = new Quaternion();
  private readonly matrix = new Matrix4();
  private readonly normal = new Vector3();
  private readonly tangent = new Vector3();
  private readonly position = new Vector3();
  private readonly scale = new Vector3();
  private readonly memory = new Map<string, AgentVisual>();
  private terrain: TerrainConfig | null = null;
  private seed = 0;
  private time = 0;
  private budget: number;

  constructor(
    view: View3D,
    capacity: number,
    resolver: SpeciesResolver = (id) => SPECIES_GEOMETRY[id],
  ) {
    this.budget = capacity;
    this.assets = Object.fromEntries(
      SPECIES_ORDER.map((id) => [id, resolver(id)]),
    ) as Record<SpeciesId, AssetGeometry>;
    // Species use distinct geometries but the same opaque material. A shared
    // BatchedMesh3D submits all living species in one instanced draw.
    const material = new Material3D({
      baseColor: 0xffffff,
      vertexColors: true,
      roughness: 0.85,
      flatShading: true,
    });
    const batch = new BatchedMesh3D({ size: PER_SPECIES_CAPACITY * SPECIES_ORDER.length });
    view.root.addChild(batch);
    SPECIES_ORDER.forEach((species, speciesIndex) => {
      const offset = speciesIndex * PER_SPECIES_CAPACITY;
      const asset = this.assets[species];
      for (let slot = 0; slot < PER_SPECIES_CAPACITY; slot++) {
        const index = offset + slot;
        batch.setGeometryAt(index, asset.geometry);
        batch.setMaterialAt(index, material);
        batch.setPassesAt(index, RenderPassBit.OPAQUE);
        batch.setVisibleAt(index, false);
      }
      this.batches.set(species, {
        batch,
        offset,
        slots: new Array<AgentVisual | null>(PER_SPECIES_CAPACITY).fill(null),
      });
    });
  }

  setBudget(capacity: number): void {
    this.budget = capacity;
  }

  setAssets(resolver: SpeciesResolver): void {
    this.assets = Object.fromEntries(
      SPECIES_ORDER.map((id) => [id, resolver(id)]),
    ) as Record<SpeciesId, AssetGeometry>;
    for (const species of SPECIES_ORDER) {
      const entry = this.batches.get(species)!;
      const asset = this.assets[species];
      for (let slot = 0; slot < PER_SPECIES_CAPACITY; slot++) {
        entry.batch.setGeometryAt(entry.offset + slot, asset.geometry);
      }
    }
  }

  sync(agents: WildlifeAgent[], terrain: TerrainConfig, seed: number): void {
    this.terrain = terrain;
    this.seed = seed;
    const bySpecies = new Map<SpeciesId, WildlifeAgent[]>();
    for (const species of SPECIES_ORDER) bySpecies.set(species, []);
    for (const agent of agents) {
      if (bySpecies.has(agent.species)) bySpecies.get(agent.species)!.push(agent);
    }

    // Round-robin allocation ensures every living species stays visible under low/medium budgets.
    const selected = new Map<SpeciesId, WildlifeAgent[]>();
    for (const species of SPECIES_ORDER) selected.set(species, []);
    let rendered = 0;
    let round = 0;
    let added = true;
    while (rendered < this.budget && added) {
      added = false;
      for (const species of SPECIES_ORDER) {
        if (rendered >= this.budget) break;
        const list = bySpecies.get(species)!;
        if (round < list.length && selected.get(species)!.length < PER_SPECIES_CAPACITY) {
          selected.get(species)!.push(list[round]);
          rendered++;
          added = true;
        }
      }
      round++;
    }

    const aliveIds = new Set<string>();
    const sharedBatch = this.batches.get(SPECIES_ORDER[0])!.batch;
    sharedBatch.visible = rendered > 0;
    for (const species of SPECIES_ORDER) {
      const entry = this.batches.get(species)!;
      const list = selected.get(species)!;
      // Empty species batches have no instances to draw; skip their render submission.
      for (let slot = 0; slot < PER_SPECIES_CAPACITY; slot++) {
        const agent = list[slot];
        if (!agent) {
          entry.slots[slot] = null;
          entry.batch.setVisibleAt(entry.offset + slot, false);
          continue;
        }
        aliveIds.add(agent.id);
        const len = Math.hypot(...agent.dir) || 1;
        const nx = agent.dir[0] / len;
        const ny = agent.dir[1] / len;
        const nz = agent.dir[2] / len;
        const size = SPECIES_SCALE[species] * (0.9 + agent.energy / 500);
        let vis = this.memory.get(agent.id);
        if (!vis) {
          const seedHash = hashId(agent.id);
          vis = {
            id: agent.id,
            species,
            prevDir: [nx, ny, nz],
            targetDir: [nx, ny, nz],
            heading: (seedHash * 0.001) % (Math.PI * 2),
            size,
            phase: (seedHash * 0.001618) % (Math.PI * 2),
            elapsed: LERP_WINDOW,
          };
          this.memory.set(agent.id, vis);
        } else {
          const ddx = nx - vis.targetDir[0];
          const ddy = ny - vis.targetDir[1];
          const ddz = nz - vis.targetDir[2];
          if (Math.hypot(ddx, ddy, ddz) > 0.002) {
            const curX = vis.prevDir[0] + (vis.targetDir[0] - vis.prevDir[0]) * Math.min(1, vis.elapsed / LERP_WINDOW);
            const curY = vis.prevDir[1] + (vis.targetDir[1] - vis.prevDir[1]) * Math.min(1, vis.elapsed / LERP_WINDOW);
            const curZ = vis.prevDir[2] + (vis.targetDir[2] - vis.prevDir[2]) * Math.min(1, vis.elapsed / LERP_WINDOW);
            const cl = Math.hypot(curX, curY, curZ) || 1;
            vis.prevDir = [curX / cl, curY / cl, curZ / cl];
            vis.targetDir = [nx, ny, nz];
            vis.elapsed = 0;
            // Estimate local heading on the sphere tangent plane from movement delta.
            this.normal.set(vis.prevDir[0], vis.prevDir[1], vis.prevDir[2]);
            this.q.setFromUnitVectors(this.normal, this.up);
            this.tangent.set(nx - vis.prevDir[0], ny - vis.prevDir[1], nz - vis.prevDir[2]).applyQuaternion(this.q);
            if (Math.hypot(this.tangent.x, this.tangent.z) > 1e-4) {
              vis.heading = Math.atan2(this.tangent.x, this.tangent.z);
            }
          }
          vis.size = size;
        }
        entry.slots[slot] = vis;
        this.writeVisual(entry.batch, slot, vis);
      }
    }
    for (const id of this.memory.keys()) {
      if (!aliveIds.has(id)) this.memory.delete(id);
    }
  }

  update(deltaSeconds: number): void {
    if (!this.terrain) return;
    this.time += deltaSeconds;
    for (const species of SPECIES_ORDER) {
      const entry = this.batches.get(species)!;
      for (let slot = 0; slot < PER_SPECIES_CAPACITY; slot++) {
        const vis = entry.slots[slot];
        if (!vis) continue;
        vis.elapsed = Math.min(LERP_WINDOW, vis.elapsed + deltaSeconds);
        this.writeVisual(entry.batch, slot, vis);
      }
    }
  }

  private writeVisual(batch: BatchedMesh3D, slot: number, vis: AgentVisual): void {
    const terrain = this.terrain!;
    const t = Math.min(1, vis.elapsed / LERP_WINDOW);
    const ix = vis.prevDir[0] + (vis.targetDir[0] - vis.prevDir[0]) * t;
    const iy = vis.prevDir[1] + (vis.targetDir[1] - vis.prevDir[1]) * t;
    const iz = vis.prevDir[2] + (vis.targetDir[2] - vis.prevDir[2]) * t;
    const il = Math.hypot(ix, iy, iz) || 1;
    this.normal.set(ix / il, iy / il, iz / il);

    const ground = terrainRadius(this.normal.x, this.normal.y, this.normal.z, this.seed, terrain);
    const asset = this.assets[vis.species];
    const isFlying = vis.species === 'bird' || vis.species === 'insect';
    const bobRate = vis.species === 'bird' ? 5.2 : vis.species === 'insect' ? 8.5 : vis.species === 'fish' ? 3.2 : 4.2;
    const bobAmp = isFlying ? 0.011 : vis.species === 'fish' ? 0.004 : 0.0035;
    const bob = Math.sin(this.time * bobRate + vis.phase) * bobAmp;
    const baseRadius = vis.species === 'fish' ? Math.max(ground - 0.004, terrain.seaLevel - 0.008) : ground;
    const contact = baseRadius + asset.baseLift * vis.size + (HOVER[vis.species] ?? 0) + bob;

    this.position.set(this.normal.x * contact, this.normal.y * contact, this.normal.z * contact);
    this.q.setFromUnitVectors(this.up, this.normal);
    this.yawQ.setFromEuler({ x: 0, y: vis.heading, z: 0 });
    this.q.multiply(this.yawQ);
    this.matrix.makeRotationFromQuaternion(this.q);

    // Subtle squash/flap scale modulation keeps silhouettes lively at zero extra draw calls.
    const pulse = isFlying ? 1 + Math.sin(this.time * (bobRate * 1.4) + vis.phase) * 0.06 : 1;
    this.scale.set(vis.size * pulse, vis.size * (2 - pulse) * 0.5 + vis.size * 0.5, vis.size);
    this.matrix.scale(this.scale);
    this.matrix.setPosition(this.position);
    const entry = this.batches.get(vis.species)!;
    batch.setMatrixAt(entry.offset + slot, this.matrix);
    batch.setVisibleAt(entry.offset + slot, true);
  }
}

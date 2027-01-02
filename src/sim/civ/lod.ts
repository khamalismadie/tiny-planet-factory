export type Vec3 = [number, number, number];

export type CubeFace = 0 | 1 | 2 | 3 | 4 | 5; // +X, -X, +Y, -Y, +Z, -Z

export type StreamingTier = 'orbit' | 'macro' | 'city' | 'micro';

export interface QuadtreeNode {
  active: boolean;
  face: CubeFace;
  level: number;
  ix: number;
  iy: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  center: Vec3;
  chunkSize: number;
  isLeaf: boolean;
  children: [number, number, number, number] | null; // indices into pool
  skirtDepth: number;
  seedHash: number;
}

export interface LodSnapshot {
  visibleLeaves: number;
  culledNodes: number;
  pooledFree: number;
  maxActiveLod: number;
  tier: StreamingTier;
  cameraDist: number;
  horizonCos: number;
}

const POOL_CAPACITY = 120;
const SPLIT_FACTOR = 2.2;
const DEFAULT_MARGIN = 0.08;

export function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Skala LOD mulus berbasis jarak (1.0 saat dekat → 0.0 melewati fadeEnd) untuk
 * menghilangkan efek pop-in saat kamera zoom-in / zoom-out.
 */
export function smoothLodScale(dist: number, fadeStart: number, fadeEnd: number): number {
  return 1 - smoothstep(fadeStart, fadeEnd, dist);
}

/** Kedalaman rok (Terrain Skirt) penutup celah T-junction antar-LOD. */
export function terrainSkirtDepth(chunkSize: number): number {
  return chunkSize * 0.02;
}

/** Pemetaan titik kubus [-1,1]^3 ke permukaan bola satuan yang seragam (tanpa tumpukan kutub). */
export function cubeToSpherePoint(x: number, y: number, z: number): Vec3 {
  const x2 = x * x;
  const y2 = y * y;
  const z2 = z * z;
  const sx = x * Math.sqrt(Math.max(0, 1 - y2 * 0.5 - z2 * 0.5 + (y2 * z2) / 3));
  const sy = y * Math.sqrt(Math.max(0, 1 - z2 * 0.5 - x2 * 0.5 + (z2 * x2) / 3));
  const sz = z * Math.sqrt(Math.max(0, 1 - x2 * 0.5 - y2 * 0.5 + (x2 * y2) / 3));
  const len = Math.hypot(sx, sy, sz) || 1;
  return [sx / len, sy / len, sz / len];
}

/** Memetakan koordinat wajah kubus (face 0..5, u/v dalam [-1,1]) ke normal bola satuan. */
export function cubeFaceToDir(face: CubeFace, u: number, v: number): Vec3 {
  switch (face) {
    case 0: return cubeToSpherePoint(1, v, -u);  // +X
    case 1: return cubeToSpherePoint(-1, v, u);  // -X
    case 2: return cubeToSpherePoint(u, 1, -v);  // +Y
    case 3: return cubeToSpherePoint(u, -1, v);  // -Y
    case 4: return cubeToSpherePoint(u, v, 1);   // +Z
    case 5: return cubeToSpherePoint(-u, v, -1); // -Z
  }
}

/**
 * Hash deterministik untuk koordinat chunk + seed dunia agar posisi pohon/batu
 * selalu 100% identik ketika pemain zoom-out lalu zoom-in kembali ke titik sama.
 */
export function chunkSeedHash(worldSeed: number, face: CubeFace, level: number, ix: number, iy: number): number {
  let h = (worldSeed ^ Math.imul(face + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ Math.imul(level + 7, 0x85ebca6b), 0xc2b2ae35) >>> 0;
  h = Math.imul(h ^ Math.imul(ix + 31, 0x27d4eb2d), 0x165667b1) >>> 0;
  h = Math.imul(h ^ Math.imul(iy + 97, 0x45d9f3b), 0x2c1b3c6d) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Horizon Culling sferis: mengembalikan true jika target tersembunyi di balik
 * lengkungan bola planet dari sudut pandang kamera.
 */
export function isOccludedByHorizon(
  camDir: Vec3,
  camDist: number,
  targetDir: Vec3,
  planetMaxRadius = 1.08,
  margin = DEFAULT_MARGIN,
): boolean {
  if (camDist <= planetMaxRadius * 1.01) return false;
  const horizonCos = Math.min(1, planetMaxRadius / camDist);
  const dot = camDir[0] * targetDir[0] + camDir[1] * targetDir[1] + camDir[2] * targetDir[2];
  return dot < horizonCos - margin;
}

/** Memetakan level LOD tertinggi chunk terlihat ke tier streaming aset. */
export function streamingTierForDistance(camDist: number, planetRadius = 1): StreamingTier {
  const alt = camDist - planetRadius;
  if (alt > 4.2 * planetRadius) return 'orbit';
  if (alt > 2.6 * planetRadius) return 'macro';
  if (alt > 1.45 * planetRadius) return 'city';
  return 'micro';
}

/**
 * Cube-Sphere Quadtree LOD dengan Object Pool tetap (120 slot) — Zero GC allocation
 * saat kamera menukik/menjauh atau mengorbit cepat mengelilingi bola planet.
 */
export class SphericalQuadtreeLOD {
  readonly pool: QuadtreeNode[];
  readonly freeStack: number[];
  readonly roots: number[] = [];
  readonly visibleIndices: number[] = [];
  private worldSeed: number;
  private culledCount = 0;
  private maxActiveLod = 0;
  private lastDist = 4.4;
  private lastHorizonCos = 0.25;

  constructor(worldSeed = 1, capacity = POOL_CAPACITY) {
    this.worldSeed = worldSeed >>> 0;
    this.pool = Array.from({ length: capacity }, () => ({
      active: false,
      face: 0,
      level: 0,
      ix: 0,
      iy: 0,
      u0: -1,
      v0: -1,
      u1: 1,
      v1: 1,
      center: [0, 0, 1],
      chunkSize: Math.PI * 0.5,
      isLeaf: true,
      children: null,
      skirtDepth: terrainSkirtDepth(Math.PI * 0.5),
      seedHash: 0,
    }));
    this.freeStack = Array.from({ length: capacity }, (_, i) => capacity - 1 - i);
    this.reset(worldSeed);
  }

  reset(worldSeed = this.worldSeed): void {
    this.worldSeed = worldSeed >>> 0;
    this.freeStack.length = 0;
    for (let i = this.pool.length - 1; i >= 0; i--) {
      const n = this.pool[i];
      n.active = false;
      n.isLeaf = true;
      n.children = null;
      this.freeStack.push(i);
    }
    this.roots.length = 0;
    this.visibleIndices.length = 0;
    for (let f = 0; f < 6; f++) {
      const idx = this.alloc(f as CubeFace, 0, 0, 0, -1, -1, 1, 1);
      if (idx >= 0) this.roots.push(idx);
    }
  }

  private alloc(
    face: CubeFace,
    level: number,
    ix: number,
    iy: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
  ): number {
    const idx = this.freeStack.pop();
    if (idx === undefined) return -1;
    const node = this.pool[idx];
    const cu = (u0 + u1) * 0.5;
    const cv = (v0 + v1) * 0.5;
    const chunkSize = (Math.PI * 0.5) / (1 << level);
    node.active = true;
    node.face = face;
    node.level = level;
    node.ix = ix;
    node.iy = iy;
    node.u0 = u0;
    node.v0 = v0;
    node.u1 = u1;
    node.v1 = v1;
    node.center = cubeFaceToDir(face, cu, cv);
    node.chunkSize = chunkSize;
    node.isLeaf = true;
    node.children = null;
    node.skirtDepth = terrainSkirtDepth(chunkSize);
    node.seedHash = chunkSeedHash(this.worldSeed, face, level, ix, iy);
    return idx;
  }

  private mergeNode(idx: number): void {
    const node = this.pool[idx];
    if (node.isLeaf || !node.children) return;
    for (const cIdx of node.children) {
      this.mergeNode(cIdx);
      const child = this.pool[cIdx];
      child.active = false;
      child.isLeaf = true;
      child.children = null;
      this.freeStack.push(cIdx);
    }
    node.children = null;
    node.isLeaf = true;
  }

  private subdivideNode(idx: number): boolean {
    const node = this.pool[idx];
    if (!node.isLeaf || this.freeStack.length < 4) return false;
    const mu = (node.u0 + node.u1) * 0.5;
    const mv = (node.v0 + node.v1) * 0.5;
    const nl = node.level + 1;
    const bx = node.ix * 2;
    const by = node.iy * 2;
    const c0 = this.alloc(node.face, nl, bx, by, node.u0, node.v0, mu, mv);
    const c1 = this.alloc(node.face, nl, bx + 1, by, mu, node.v0, node.u1, mv);
    const c2 = this.alloc(node.face, nl, bx, by + 1, node.u0, mv, mu, node.v1);
    const c3 = this.alloc(node.face, nl, bx + 1, by + 1, mu, mv, node.u1, node.v1);
    node.children = [c0, c1, c2, c3];
    node.isLeaf = false;
    return true;
  }

  /**
   * Memperbarui seluruh hierarki Quadtree dari posisi kamera dunia (planet di origin, R=1).
   * Tanpa alokasi objek di hot path.
   */
  update(camPos: Vec3, maxLod = 4, planetMaxRadius = 1.08): LodSnapshot {
    const dist = Math.hypot(camPos[0], camPos[1], camPos[2]) || 1;
    const camDir: Vec3 = [camPos[0] / dist, camPos[1] / dist, camPos[2] / dist];
    this.lastDist = dist;
    this.lastHorizonCos = Math.min(1, planetMaxRadius / Math.max(planetMaxRadius, dist));
    this.visibleIndices.length = 0;
    this.culledCount = 0;
    this.maxActiveLod = 0;

    for (const rIdx of this.roots) {
      this.visit(rIdx, camPos, camDir, dist, maxLod, planetMaxRadius);
    }

    return this.snapshot();
  }

  private visit(
    idx: number,
    camPos: Vec3,
    camDir: Vec3,
    camDist: number,
    maxLod: number,
    planetMaxRadius: number,
  ): void {
    const node = this.pool[idx];
    // Horizon Culling dengan margin sudut agar gunung tinggi di tepi tidak terpotong mendadak
    const angMargin = DEFAULT_MARGIN + node.chunkSize * 0.45;
    if (isOccludedByHorizon(camDir, camDist, node.center, planetMaxRadius, angMargin)) {
      this.mergeNode(idx);
      this.culledCount++;
      return;
    }
    const dx = camPos[0] - node.center[0];
    const dy = camPos[1] - node.center[1];
    const dz = camPos[2] - node.center[2];
    const dToCam = Math.hypot(dx, dy, dz);
    const splitThreshold = node.chunkSize * SPLIT_FACTOR;

    if (dToCam < splitThreshold && node.level < maxLod) {
      if (node.isLeaf) this.subdivideNode(idx);
      if (!node.isLeaf && node.children) {
        for (const cIdx of node.children) {
          this.visit(cIdx, camPos, camDir, camDist, maxLod, planetMaxRadius);
        }
        return;
      }
    } else if (!node.isLeaf) {
      this.mergeNode(idx);
    }

    this.visibleIndices.push(idx);
    if (node.level > this.maxActiveLod) this.maxActiveLod = node.level;
  }

  snapshot(): LodSnapshot {
    return {
      visibleLeaves: this.visibleIndices.length,
      culledNodes: this.culledCount,
      pooledFree: this.freeStack.length,
      maxActiveLod: this.maxActiveLod,
      tier: streamingTierForDistance(this.lastDist, 1),
      cameraDist: Number(this.lastDist.toFixed(2)),
      horizonCos: Number(this.lastHorizonCos.toFixed(3)),
    };
  }
}

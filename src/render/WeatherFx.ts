import {
  BatchedMesh3D,
  CylinderGeometry,
  Geometry3D,
  IcosahedronGeometry,
  Material3D,
  Matrix4,
  Quaternion,
  RenderPassBit,
  SphereGeometry,
  Vector3,
  View3D,
  getAttributeData,
  srgbToLinear,
} from '@pixi/3d';
import { DEFAULT_TERRAIN_CONFIG, type TerrainConfig, type WeatherType } from '../sim/types';
import { terrainRadius } from './terrain';

const DEFAULT_CLOUDS = 14;
const DEFAULT_DROPS = 80;

// Render-space proportions. The planet radius is ~1 and a tree is ~0.045,
// so clouds stay just above the surface and precipitation stays below tree height.
export const WEATHER_VISUAL = {
  cloudRadius: 0.046,
  cloudOrbit: 1.09,
  cloudOrbitStep: 0.026,
  cloudLift: 0.2,
  cloudStormScale: 1.32,
  rainRadius: 0.0012,
  rainLength: 0.032,
  snowRadius: 0.0032,
  dropAltitude: 0.14,
} as const;

function buildCloudGeometry(radius: number): Geometry3D {
  const puffs: Array<{ x: number; y: number; z: number; rx: number; ry: number; rz: number }> = [
    { x: 0, y: 0.16, z: 0, rx: 0.62, ry: 0.72, rz: 0.56 },
    { x: -0.58, y: -0.02, z: 0.04, rx: 0.5, ry: 0.52, rz: 0.48 },
    { x: 0.56, y: -0.04, z: -0.02, rx: 0.52, ry: 0.5, rz: 0.48 },
    { x: -0.24, y: -0.06, z: -0.28, rx: 0.44, ry: 0.42, rz: 0.44 },
    { x: 0.26, y: -0.05, z: 0.28, rx: 0.46, ry: 0.44, rz: 0.44 },
  ];
  const base = new IcosahedronGeometry({ radius, detail: 1 });
  const srcPos = getAttributeData(base, 'aPosition', 3);
  const srcIdx = base.indices
    ? new Uint32Array(base.indices)
    : Uint32Array.from({ length: srcPos.length / 3 }, (_, i) => i);
  const facesPerPuff = srcIdx.length / 3;
  const totalVerts = puffs.length * facesPerPuff * 3;
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 4);
  const indices = new Uint32Array(totalVerts);

  const topR = srgbToLinear(1);
  const topG = srgbToLinear(1);
  const topB = srgbToLinear(1);
  const lowR = srgbToLinear(0.8);
  const lowG = srgbToLinear(0.87);
  const lowB = srgbToLinear(0.96);

  let out = 0;
  for (const puff of puffs) {
    for (let f = 0; f < facesPerPuff; f++) {
      const pts: Array<[number, number, number]> = [];
      for (let k = 0; k < 3; k++) {
        const i = srcIdx[f * 3 + k] * 3;
        pts.push([
          srcPos[i] * puff.rx + puff.x * radius,
          srcPos[i + 1] * puff.ry + puff.y * radius,
          srcPos[i + 2] * puff.rz + puff.z * radius,
        ]);
      }
      const ux = pts[1][0] - pts[0][0];
      const uy = pts[1][1] - pts[0][1];
      const uz = pts[1][2] - pts[0][2];
      const vx = pts[2][0] - pts[0][0];
      const vy = pts[2][1] - pts[0][1];
      const vz = pts[2][2] - pts[0][2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const shadeT = Math.max(0, Math.min(1, 0.55 + ny * 0.5));
      const cr = lowR + (topR - lowR) * shadeT;
      const cg = lowG + (topG - lowG) * shadeT;
      const cb = lowB + (topB - lowB) * shadeT;
      for (const pt of pts) {
        positions[out * 3] = pt[0];
        positions[out * 3 + 1] = pt[1];
        positions[out * 3 + 2] = pt[2];
        normals[out * 3] = nx;
        normals[out * 3 + 1] = ny;
        normals[out * 3 + 2] = nz;
        colors[out * 4] = cr;
        colors[out * 4 + 1] = cg;
        colors[out * 4 + 2] = cb;
        colors[out * 4 + 3] = 1;
        indices[out] = out;
        out++;
      }
    }
  }
  return new Geometry3D({ positions, normals, uvs, colors, indices });
}

export class WeatherFx {
  private readonly clouds: BatchedMesh3D;
  private readonly drops: BatchedMesh3D;
  private readonly cloudGeometry = buildCloudGeometry(WEATHER_VISUAL.cloudRadius);
  private readonly cloudLight = new Material3D({ baseColor: 0xffffff, vertexColors: true, roughness: 0.96, flatShading: true });
  private readonly cloudDark = new Material3D({ baseColor: 0x7a86a8, vertexColors: true, roughness: 0.96, flatShading: true });
  private readonly rainMaterial = new Material3D({ baseColor: 0x7fd8ff, roughness: 0.4 });
  private readonly snowMaterial = new Material3D({ baseColor: 0xffffff, roughness: 1 });
  private readonly rainGeometry = new CylinderGeometry({
    radiusTop: WEATHER_VISUAL.rainRadius,
    radiusBottom: WEATHER_VISUAL.rainRadius,
    height: WEATHER_VISUAL.rainLength,
    radialSegments: 4,
  });
  private readonly snowGeometry = new SphereGeometry({
    radius: WEATHER_VISUAL.snowRadius,
    widthSegments: 4,
    heightSegments: 3,
  });
  private readonly up = new Vector3(0, 1, 0);
  private readonly q = new Quaternion();
  private readonly slantQ = new Quaternion();
  private readonly dirVec = new Vector3();
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly scale = new Vector3();
  private readonly phases: Float32Array;
  private readonly dropDirections: Float32Array;
  private readonly dropGroundRadii: Float32Array;
  private readonly maxCloudCapacity: number;
  private readonly maxDropCapacity: number;
  private cloudCount: number;
  private dropCount: number;
  private seed: number;
  private terrain: TerrainConfig;
  private type: WeatherType = 'sunny';
  private intensity = 0.6;
  private time = 0;
  private needsReset = true;

  constructor(
    view: View3D,
    seed: number,
    maxClouds = DEFAULT_CLOUDS,
    maxDrops = DEFAULT_DROPS,
    terrain: TerrainConfig = DEFAULT_TERRAIN_CONFIG,
  ) {
    this.seed = seed;
    this.terrain = { ...terrain };
    this.maxCloudCapacity = Math.max(1, maxClouds);
    this.maxDropCapacity = Math.max(1, maxDrops);
    this.cloudCount = this.maxCloudCapacity;
    this.dropCount = this.maxDropCapacity;
    this.phases = new Float32Array(this.maxDropCapacity);
    this.dropDirections = new Float32Array(this.maxDropCapacity * 3);
    this.dropGroundRadii = new Float32Array(this.maxDropCapacity);
    this.clouds = new BatchedMesh3D({ size: this.maxCloudCapacity });
    this.drops = new BatchedMesh3D({ size: this.maxDropCapacity });
    view.root.addChild(this.clouds, this.drops);

    for (let i = 0; i < this.maxCloudCapacity; i++) {
      this.clouds.setGeometryAt(i, this.cloudGeometry);
      this.clouds.setMaterialAt(i, this.cloudLight);
      this.clouds.setPassesAt(i, RenderPassBit.OPAQUE);
    }

    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < this.maxDropCapacity; i++) {
      this.phases[i] = ((i * 2654435761 + seed) >>> 0) / 4294967296;
      const y = 1 - (2 * (i + 0.5)) / this.maxDropCapacity;
      const ring = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      this.dropDirections[i * 3] = Math.cos(theta) * ring;
      this.dropDirections[i * 3 + 1] = y;
      this.dropDirections[i * 3 + 2] = Math.sin(theta) * ring;
      this.drops.setGeometryAt(i, this.rainGeometry);
      this.drops.setMaterialAt(i, this.rainMaterial);
      this.drops.setPassesAt(i, RenderPassBit.OPAQUE);
      this.drops.setVisibleAt(i, false);
    }
    this.recomputeDropRadii();
  }

  private recomputeDropRadii(): void {
    for (let i = 0; i < this.maxDropCapacity; i++) {
      const o = i * 3;
      const r = terrainRadius(
        this.dropDirections[o],
        this.dropDirections[o + 1],
        this.dropDirections[o + 2],
        this.seed,
        this.terrain,
      );
      this.dropGroundRadii[i] = Math.max(r, this.terrain.seaLevel - 0.01);
    }
  }

  setTerrain(seed: number, terrain: TerrainConfig): void {
    this.seed = seed;
    this.terrain = { ...terrain };
    this.recomputeDropRadii();
    this.needsReset = true;
  }

  setBiomeTint(planetId: string): void {
    const tint =
      planetId === 'sakura'
        ? { rain: 0xf6c2dc, snow: 0xffe4ef, cloudLight: 0xfff5f9, cloudDark: 0x907b96 }
        : planetId === 'inferna'
          ? { rain: 0xffa458, snow: 0xd8a890, cloudLight: 0xccb8b0, cloudDark: 0x5c4240 }
          : planetId === 'mycelia'
            ? { rain: 0xa4f0d8, snow: 0xd7f2b0, cloudLight: 0xe6e0fa, cloudDark: 0x62587e }
            : planetId === 'cosmos'
              ? { rain: 0x9ca4ff, snow: 0xf2e8a8, cloudLight: 0xdad8ff, cloudDark: 0x4b4675 }
              : planetId === 'dune'
                ? { rain: 0x7fc8e0, snow: 0xf8e7c4, cloudLight: 0xfff5e4, cloudDark: 0x9c8668 }
                : planetId === 'aurelia'
                  ? { rain: 0x9cd0e8, snow: 0xfff0cc, cloudLight: 0xfff1dc, cloudDark: 0x866c62 }
                  : planetId === 'glaciere'
                    ? { rain: 0xa8e0ff, snow: 0xf4fbff, cloudLight: 0xf0f8ff, cloudDark: 0x6c88a8 }
                    : planetId === 'aquaria'
                      ? { rain: 0x6ee4ff, snow: 0xe8f9ff, cloudLight: 0xf0fbff, cloudDark: 0x527d99 }
                      : { rain: 0x7fd8ff, snow: 0xffffff, cloudLight: 0xffffff, cloudDark: 0x7a86a8 };
    this.rainMaterial.baseColor = tint.rain;
    this.snowMaterial.baseColor = tint.snow;
    this.cloudLight.baseColor = tint.cloudLight;
    this.cloudDark.baseColor = tint.cloudDark;
  }

  setBudget(maxClouds: number, maxDrops: number): void {
    this.cloudCount = Math.max(1, Math.min(this.maxCloudCapacity, maxClouds));
    this.dropCount = Math.max(1, Math.min(this.maxDropCapacity, maxDrops));
    this.needsReset = true;
  }

  setWeather(type: WeatherType, intensity: number): void {
    if (this.type === type && this.intensity === intensity && !this.needsReset) return;
    this.type = type;
    this.intensity = intensity;
    this.needsReset = true;
    const material = type === 'storm' ? this.cloudDark : this.cloudLight;
    for (let i = 0; i < this.maxCloudCapacity; i++) this.clouds.setMaterialAt(i, material);
  }

  update(deltaSeconds: number): void {
    this.time += deltaSeconds;

    const storm = this.type === 'storm';
    const snow = this.type === 'snow';
    const cloudFraction = storm ? 1 : this.type === 'sunny' ? 0.45 : snow ? 0.75 : 0.85;
    const visibleClouds = Math.max(1, Math.round(this.cloudCount * cloudFraction));
    const cloudScale = storm ? WEATHER_VISUAL.cloudStormScale : this.type === 'sunny' ? 0.86 : 1.04;
    const baseOrbit = Math.max(WEATHER_VISUAL.cloudOrbit, this.terrain.seaLevel + 0.14);

    for (let i = 0; i < this.cloudCount; i++) {
      if (i >= visibleClouds) {
        this.clouds.setVisibleAt(i, false);
        continue;
      }
      const speed = storm ? 0.08 : 0.042 + (i % 3) * 0.008;
      const phase = (i / visibleClouds) * Math.PI * 2 + this.time * speed;
      // Spread clouds across tropical, temperate, and near-polar latitudes.
      const lat = Math.sin(i * 2.3999) * 0.62;
      const ring = Math.sqrt(Math.max(0.25, 1 - lat * lat));
      const orbit = baseOrbit + (i % 3) * WEATHER_VISUAL.cloudOrbitStep - (storm ? 0.02 : 0);
      this.dirVec.set(Math.cos(phase) * ring, lat, Math.sin(phase) * ring).normalize();
      this.position.set(this.dirVec.x * orbit, this.dirVec.y * orbit, this.dirVec.z * orbit);
      const puffStretch = 1.18 + (i % 3) * 0.16;
      this.scale.set(cloudScale * puffStretch, 0.62 * cloudScale, 1.05 * cloudScale);
      this.q.setFromUnitVectors(this.up, this.dirVec);
      this.matrix.makeRotationFromQuaternion(this.q).scale(this.scale).setPosition(this.position);
      this.clouds.setMatrixAt(i, this.matrix);
      this.clouds.setVisibleAt(i, true);
    }
    for (let i = this.cloudCount; i < this.clouds.size; i++) this.clouds.setVisibleAt(i, false);

    const active = this.type === 'rain' || snow || storm;
    const geometry = snow ? this.snowGeometry : this.rainGeometry;
    const material = snow ? this.snowMaterial : this.rainMaterial;
    const density = storm ? 0.75 + this.intensity * 0.25 : 0.38 + this.intensity * (snow ? 0.42 : 0.55);
    const count = active ? Math.round(this.dropCount * density) : 0;
    const speed = storm ? 3.2 : snow ? 0.75 : 2.2;
    const slant = storm ? -0.22 : snow ? -0.06 : -0.09;
    const lengthScale = snow ? 1 : storm ? 1.2 : 0.88 + this.intensity * 0.28;
    this.slantQ.setFromEuler({ x: 0, y: 0, z: slant });

    for (let i = 0; i < this.dropCount; i++) {
      if (i >= count) {
        this.drops.setVisibleAt(i, false);
        continue;
      }
      const progress = (this.phases[i] + this.time * speed) % 1;
      const surface = this.dropGroundRadii[i];
      const radius = surface + WEATHER_VISUAL.dropAltitude * (1 - progress);
      const dir = i * 3;
      const dx = this.dropDirections[dir];
      const dy = this.dropDirections[dir + 1];
      const dz = this.dropDirections[dir + 2];
      this.dirVec.set(dx, dy, dz);
      this.position.set(dx * radius, dy * radius, dz * radius);
      this.q.setFromUnitVectors(this.up, this.dirVec);
      if (!snow) this.q.multiply(this.slantQ);
      this.scale.set(1, lengthScale, 1);
      this.matrix.makeRotationFromQuaternion(this.q).scale(this.scale).setPosition(this.position);
      if (this.needsReset || !this.drops.getVisibleAt(i)) {
        this.drops.setGeometryAt(i, geometry);
        this.drops.setMaterialAt(i, material);
        this.drops.setPassesAt(i, RenderPassBit.OPAQUE);
      }
      this.drops.setMatrixAt(i, this.matrix);
      this.drops.setVisibleAt(i, true);
    }
    for (let i = this.dropCount; i < this.drops.size; i++) this.drops.setVisibleAt(i, false);
    this.needsReset = false;
  }
}

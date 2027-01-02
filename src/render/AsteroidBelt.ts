import {
  BatchedMesh3D,
  Geometry3D,
  IcosahedronGeometry,
  Material3D,
  Matrix4,
  Quaternion,
  RenderPassBit,
  Vector3,
  View3D,
  getAttributeData,
  srgbToLinear,
} from '@pixi/3d';

interface RockSpec {
  orbit: number;
  lat: number;
  angle: number;
  speed: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  spinX: number;
  spinY: number;
  phase: number;
}

const ASTEROID_SPECS: RockSpec[] = [
  { orbit: 1.72, lat: 0.42, angle: 0.55, speed: 0.016, scaleX: 0.056, scaleY: 0.044, scaleZ: 0.048, spinX: 0.14, spinY: 0.19, phase: 0.4 },
  { orbit: 1.98, lat: -0.36, angle: 2.42, speed: 0.012, scaleX: 0.068, scaleY: 0.052, scaleZ: 0.056, spinX: -0.11, spinY: 0.15, phase: 1.7 },
  { orbit: 1.62, lat: -0.52, angle: 4.18, speed: 0.018, scaleX: 0.036, scaleY: 0.028, scaleZ: 0.032, spinX: 0.22, spinY: -0.17, phase: 2.9 },
  { orbit: 2.12, lat: 0.18, angle: 5.15, speed: 0.01, scaleX: 0.048, scaleY: 0.038, scaleZ: 0.042, spinX: 0.09, spinY: -0.13, phase: 3.6 },
  { orbit: 1.85, lat: 0.61, angle: 3.25, speed: 0.014, scaleX: 0.03, scaleY: 0.024, scaleZ: 0.028, spinX: -0.18, spinY: 0.21, phase: 4.3 },
  { orbit: 2.26, lat: -0.12, angle: 1.28, speed: 0.009, scaleX: 0.034, scaleY: 0.026, scaleZ: 0.03, spinX: 0.15, spinY: 0.12, phase: 5.1 },
  { orbit: 1.78, lat: 0.08, angle: 3.85, speed: 0.013, scaleX: 0.022, scaleY: 0.018, scaleZ: 0.02, spinX: -0.24, spinY: -0.14, phase: 0.9 },
  { orbit: 2.04, lat: 0.48, angle: 4.82, speed: 0.011, scaleX: 0.026, scaleY: 0.02, scaleZ: 0.024, spinX: 0.17, spinY: 0.22, phase: 2.1 },
  { orbit: 1.9, lat: -0.64, angle: 0.92, speed: 0.015, scaleX: 0.028, scaleY: 0.022, scaleZ: 0.026, spinX: -0.12, spinY: -0.2, phase: 3.3 },
  { orbit: 2.18, lat: -0.24, angle: 5.88, speed: 0.01, scaleX: 0.04, scaleY: 0.03, scaleZ: 0.036, spinX: 0.13, spinY: -0.16, phase: 5.8 },
];

function hash01(a: number, b: number): number {
  let h = Math.imul(a + 1, 374761393) ^ Math.imul(b + 1, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function linear(hex: number): [number, number, number] {
  return [
    srgbToLinear(((hex >> 16) & 255) / 255),
    srgbToLinear(((hex >> 8) & 255) / 255),
    srgbToLinear((hex & 255) / 255),
  ];
}

function buildAsteroidGeometry(): Geometry3D {
  const base = new IcosahedronGeometry({ radius: 1, detail: 1 });
  const srcPos = getAttributeData(base, 'aPosition', 3);
  const srcIdx = base.indices
    ? new Uint32Array(base.indices)
    : Uint32Array.from({ length: srcPos.length / 3 }, (_, i) => i);

  // Jitter shared vertices first so adjacent triangles stay welded without cracks.
  const displaced = new Float32Array(srcPos.length);
  for (let i = 0; i < srcPos.length; i += 3) {
    const x = srcPos[i];
    const y = srcPos[i + 1];
    const z = srcPos[i + 2];
    const key = Math.round(x * 100) * 73856093 ^ Math.round(y * 100) * 19349663 ^ Math.round(z * 100) * 83492791;
    const jitter = 0.78 + hash01(key, 7) * 0.36;
    // Slight crater-like flattening on one hemisphere.
    const crater = Math.max(0, 1 - Math.hypot(x - 0.35, y - 0.4, z - 0.65) * 1.45);
    const r = jitter * (1 - crater * 0.22);
    displaced[i] = x * r;
    displaced[i + 1] = y * r;
    displaced[i + 2] = z * r;
  }

  const faceCount = srcIdx.length / 3;
  const vertexCount = faceCount * 3;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const colors = new Float32Array(vertexCount * 4);
  const indices = new Uint32Array(vertexCount);

  const warmRock = linear(0x8e8378);
  const coolRock = linear(0x565c6c);

  for (let f = 0; f < faceCount; f++) {
    const ia = srcIdx[f * 3] * 3;
    const ib = srcIdx[f * 3 + 1] * 3;
    const ic = srcIdx[f * 3 + 2] * 3;
    const ax = displaced[ia];
    const ay = displaced[ia + 1];
    const az = displaced[ia + 2];
    const bx = displaced[ib];
    const by = displaced[ib + 1];
    const bz = displaced[ib + 2];
    const cx = displaced[ic];
    const cy = displaced[ic + 1];
    const cz = displaced[ic + 2];

    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    const up = Math.max(-1, Math.min(1, ny));
    const mix = Math.max(0, Math.min(1, 0.5 + up * 0.45));
    const facet = 0.86 + hash01(f, 19) * 0.24;
    const cr = (coolRock[0] + (warmRock[0] - coolRock[0]) * mix) * facet;
    const cg = (coolRock[1] + (warmRock[1] - coolRock[1]) * mix) * facet;
    const cb = (coolRock[2] + (warmRock[2] - coolRock[2]) * mix) * facet;

    const corners = [
      [ax, ay, az],
      [bx, by, bz],
      [cx, cy, cz],
    ];
    for (let k = 0; k < 3; k++) {
      const o = f * 3 + k;
      positions[o * 3] = corners[k][0];
      positions[o * 3 + 1] = corners[k][1];
      positions[o * 3 + 2] = corners[k][2];
      normals[o * 3] = nx;
      normals[o * 3 + 1] = ny;
      normals[o * 3 + 2] = nz;
      colors[o * 4] = cr;
      colors[o * 4 + 1] = cg;
      colors[o * 4 + 2] = cb;
      colors[o * 4 + 3] = 1;
      indices[o] = o;
    }
  }

  return new Geometry3D({ positions, normals, uvs, colors, indices });
}

export class AsteroidBelt {
  private readonly batch: BatchedMesh3D;
  private readonly material = new Material3D({
    baseColor: 0xffffff,
    vertexColors: true,
    roughness: 0.94,
    flatShading: true,
  });
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly scale = new Vector3();
  private readonly rotation = new Quaternion();
  private time = 0;
  private activeCount = ASTEROID_SPECS.length;

  constructor(view: View3D) {
    const geometry = buildAsteroidGeometry();
    this.batch = new BatchedMesh3D({ size: ASTEROID_SPECS.length });
    for (let i = 0; i < ASTEROID_SPECS.length; i++) {
      this.batch.setGeometryAt(i, geometry);
      this.batch.setMaterialAt(i, this.material);
      this.batch.setPassesAt(i, RenderPassBit.OPAQUE);
      this.batch.setVisibleAt(i, true);
    }
    view.root.addChild(this.batch);
    this.update(0);
  }

  setBiomeTint(planetId: string): void {
    this.material.baseColor =
      planetId === 'inferna'
        ? 0xd6b09e
        : planetId === 'glaciere'
          ? 0xd8ecfa
          : planetId === 'sakura'
            ? 0xf0dce8
            : planetId === 'cosmos'
              ? 0xc8c0f0
              : planetId === 'dune'
                ? 0xead4b2
                : planetId === 'mycelia'
                  ? 0xcfc4e8
                  : 0xffffff;
  }

  setMaxVisible(count: number): void {
    this.activeCount = Math.max(0, Math.min(ASTEROID_SPECS.length, count));
    for (let i = 0; i < ASTEROID_SPECS.length; i++) {
      this.batch.setVisibleAt(i, i < this.activeCount);
    }
  }

  update(deltaSeconds: number): void {
    this.time += deltaSeconds;
    for (let i = 0; i < this.activeCount; i++) {
      const rock = ASTEROID_SPECS[i];
      const theta = rock.angle + this.time * rock.speed;
      const ring = Math.sqrt(Math.max(0.1, 1 - rock.lat * rock.lat));
      const bob = Math.sin(this.time * 0.45 + rock.phase) * 0.035;
      this.position.set(
        Math.cos(theta) * ring * rock.orbit,
        rock.lat * rock.orbit + bob,
        Math.sin(theta) * ring * rock.orbit,
      );
      this.rotation.setFromEuler({
        x: rock.phase + this.time * rock.spinX,
        y: rock.phase * 0.7 + this.time * rock.spinY,
        z: 0,
      });
      this.scale.set(rock.scaleX, rock.scaleY, rock.scaleZ);
      this.matrix.makeRotationFromQuaternion(this.rotation).scale(this.scale).setPosition(this.position);
      this.batch.setMatrixAt(i, this.matrix);
    }
  }
}

import {
  ConeGeometry,
  CylinderGeometry,
  Geometry3D,
  getAttributeData,
  srgbToLinear,
} from '@pixi/3d';
import { BUILDING_DEFS } from '../content/civilization';
import type { BuildingType } from '../sim/civ/types';

class BoxGeometry extends Geometry3D {
  constructor({ width = 1, height = 1, depth = 1 }: { width?: number; height?: number; depth?: number } = {}) {
    const hw = width * 0.5;
    const hh = height * 0.5;
    const hd = depth * 0.5;
    const positions = new Float32Array([
      -hw, -hh,  hd,  hw, -hh,  hd,  hw,  hh,  hd, -hw,  hh,  hd,
       hw, -hh, -hd, -hw, -hh, -hd, -hw,  hh, -hd,  hw,  hh, -hd,
      -hw,  hh,  hd,  hw,  hh,  hd,  hw,  hh, -hd, -hw,  hh, -hd,
      -hw, -hh, -hd,  hw, -hh, -hd,  hw, -hh,  hd, -hw, -hh,  hd,
       hw, -hh,  hd,  hw, -hh, -hd,  hw,  hh, -hd,  hw,  hh,  hd,
      -hw, -hh, -hd, -hw, -hh,  hd, -hw,  hh,  hd, -hw,  hh, -hd,
    ]);
    const indices = new Uint32Array([
      0, 1, 2, 0, 2, 3,
      4, 5, 6, 4, 6, 7,
      8, 9, 10, 8, 10, 11,
      12, 13, 14, 12, 14, 15,
      16, 17, 18, 16, 18, 19,
      20, 21, 22, 20, 22, 23,
    ]);
    super({ positions, indices });
  }
}

interface Part {
  geometry: Geometry3D;
  color: number;
  tx?: number;
  ty?: number;
  tz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

function mergeParts(parts: Part[]): Geometry3D {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (const part of parts) {
    const pos = getAttributeData(part.geometry, 'aPosition', 3);
    const srcIdx = part.geometry.indices
      ? Array.from(part.geometry.indices)
      : Array.from({ length: pos.length / 3 }, (_, i) => i);
    const tx = part.tx ?? 0;
    const ty = part.ty ?? 0;
    const tz = part.tz ?? 0;
    const sx = part.sx ?? 1;
    const sy = part.sy ?? 1;
    const sz = part.sz ?? 1;
    const rBase = srgbToLinear(((part.color >> 16) & 255) / 255);
    const gBase = srgbToLinear(((part.color >> 8) & 255) / 255);
    const bBase = srgbToLinear((part.color & 255) / 255);

    for (let i = 0; i < srcIdx.length; i += 3) {
      const ia = srcIdx[i] * 3;
      const ib = srcIdx[i + 1] * 3;
      const ic = srcIdx[i + 2] * 3;
      const ax = pos[ia] * sx + tx;
      const ay = pos[ia + 1] * sy + ty;
      const az = pos[ia + 2] * sz + tz;
      const bx = pos[ib] * sx + tx;
      const by = pos[ib + 1] * sy + ty;
      const bz = pos[ib + 2] * sz + tz;
      const cx = pos[ic] * sx + tx;
      const cy = pos[ic + 1] * sy + ty;
      const cz = pos[ic + 2] * sz + tz;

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

      const shade = Math.max(0.76, Math.min(1.14, 0.88 + ny * 0.16));
      const baseIndex = positions.length / 3;
      for (const [px, py, pz] of [[ax, ay, az], [bx, by, bz], [cx, cy, cz]]) {
        positions.push(px, py, pz);
        normals.push(nx, ny, nz);
        uvs.push(0, 0);
        colors.push(rBase * shade, gBase * shade, bBase * shade, 1);
      }
      indices.push(baseIndex, baseIndex + 1, baseIndex + 2);
    }
  }

  return new Geometry3D({
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    colors: new Float32Array(colors),
    indices: new Uint32Array(indices),
    quantizeNormals: false,
  });
}

function buildBuildingGeometry(type: BuildingType): Geometry3D {
  const def = BUILDING_DEFS[type];
  const base = def.color;
  const accent = def.accentColor;
  const roof = def.roofColor;
  const stonePad = new CylinderGeometry({ radiusTop: 0.62, radiusBottom: 0.72, height: 0.12, radialSegments: 7 });

  switch (type) {
    case 'town_hall':
      return mergeParts([
        { geometry: new CylinderGeometry({ radiusTop: 0.95, radiusBottom: 1.08, height: 0.16, radialSegments: 8 }), color: 0x8e867c, ty: 0.08 },
        { geometry: new BoxGeometry({ width: 1.25, height: 0.68, depth: 0.95 }), color: base, ty: 0.48 },
        { geometry: new BoxGeometry({ width: 0.46, height: 0.95, depth: 0.46 }), color: base, ty: 0.62, tx: -0.35 },
        { geometry: new ConeGeometry({ radius: 0.98, height: 0.56, radialSegments: 4 }), color: roof, ty: 1.06, tx: 0.08 },
        { geometry: new ConeGeometry({ radius: 0.36, height: 0.42, radialSegments: 4 }), color: accent, ty: 1.28, tx: -0.35 },
      ]);
    case 'well':
      return mergeParts([
        { geometry: new CylinderGeometry({ radiusTop: 0.42, radiusBottom: 0.46, height: 0.42, radialSegments: 8 }), color: base, ty: 0.21 },
        { geometry: new CylinderGeometry({ radiusTop: 0.3, radiusBottom: 0.3, height: 0.08, radialSegments: 8 }), color: accent, ty: 0.4 },
        { geometry: new BoxGeometry({ width: 0.08, height: 0.55, depth: 0.08 }), color: roof, ty: 0.62, tx: -0.34 },
        { geometry: new BoxGeometry({ width: 0.08, height: 0.55, depth: 0.08 }), color: roof, ty: 0.62, tx: 0.34 },
        { geometry: new ConeGeometry({ radius: 0.58, height: 0.32, radialSegments: 4 }), color: roof, ty: 0.98 },
      ]);
    case 'reservoir':
      return mergeParts([
        { geometry: new CylinderGeometry({ radiusTop: 0.88, radiusBottom: 0.98, height: 0.38, radialSegments: 10 }), color: base, ty: 0.19 },
        { geometry: new CylinderGeometry({ radiusTop: 0.72, radiusBottom: 0.72, height: 0.08, radialSegments: 10 }), color: accent, ty: 0.37 },
        { geometry: new BoxGeometry({ width: 0.24, height: 0.55, depth: 0.24 }), color: base, ty: 0.28, tx: 0.68 },
      ]);
    case 'pump':
      return mergeParts([
        { geometry: stonePad, color: 0x7c868e, ty: 0.06 },
        { geometry: new BoxGeometry({ width: 0.76, height: 0.58, depth: 0.62 }), color: base, ty: 0.36 },
        { geometry: new CylinderGeometry({ radiusTop: 0.16, radiusBottom: 0.16, height: 0.68, radialSegments: 6 }), color: accent, ty: 0.68, tx: 0.24 },
        { geometry: new ConeGeometry({ radius: 0.62, height: 0.28, radialSegments: 4 }), color: roof, ty: 0.78 },
      ]);
    case 'temple':
      return mergeParts([
        { geometry: new CylinderGeometry({ radiusTop: 0.86, radiusBottom: 0.98, height: 0.2, radialSegments: 8 }), color: 0xc8bfa8, ty: 0.1 },
        { geometry: new CylinderGeometry({ radiusTop: 0.58, radiusBottom: 0.68, height: 0.66, radialSegments: 8 }), color: base, ty: 0.52 },
        { geometry: new ConeGeometry({ radius: 0.68, height: 0.68, radialSegments: 8 }), color: roof, ty: 1.15 },
        { geometry: new CylinderGeometry({ radiusTop: 0.06, radiusBottom: 0.12, height: 0.32, radialSegments: 6 }), color: accent, ty: 1.56 },
      ]);
    case 'guard_tower':
      return mergeParts([
        { geometry: new CylinderGeometry({ radiusTop: 0.36, radiusBottom: 0.48, height: 1.05, radialSegments: 6 }), color: base, ty: 0.52 },
        { geometry: new BoxGeometry({ width: 0.78, height: 0.22, depth: 0.78 }), color: accent, ty: 1.08 },
        { geometry: new ConeGeometry({ radius: 0.56, height: 0.48, radialSegments: 6 }), color: roof, ty: 1.4 },
      ]);
    case 'cemetery':
      return mergeParts([
        { geometry: new BoxGeometry({ width: 1.05, height: 0.1, depth: 0.82 }), color: accent, ty: 0.05 },
        { geometry: new BoxGeometry({ width: 0.16, height: 0.34, depth: 0.08 }), color: base, ty: 0.24, tx: -0.26, tz: -0.1 },
        { geometry: new BoxGeometry({ width: 0.16, height: 0.28, depth: 0.08 }), color: base, ty: 0.21, tx: 0.18, tz: 0.12 },
        { geometry: new BoxGeometry({ width: 0.14, height: 0.38, depth: 0.08 }), color: roof, ty: 0.26, tx: 0.02, tz: -0.18 },
      ]);
    case 'forester':
      return mergeParts([
        { geometry: stonePad, color: 0x6c8848, ty: 0.06 },
        { geometry: new BoxGeometry({ width: 0.62, height: 0.46, depth: 0.56 }), color: base, ty: 0.32 },
        { geometry: new ConeGeometry({ radius: 0.56, height: 0.4, radialSegments: 4 }), color: roof, ty: 0.72 },
        { geometry: new ConeGeometry({ radius: 0.28, height: 0.68, radialSegments: 6 }), color: accent, ty: 0.52, tx: 0.52, tz: 0.18 },
      ]);
    case 'brickworks':
    case 'sawmill':
    case 'warehouse':
      return mergeParts([
        { geometry: new BoxGeometry({ width: 1.0, height: 0.1, depth: 0.82 }), color: 0x7e766e, ty: 0.05 },
        { geometry: new BoxGeometry({ width: 0.88, height: 0.54, depth: 0.66 }), color: base, ty: 0.36 },
        { geometry: new ConeGeometry({ radius: 0.68, height: 0.36, radialSegments: 4 }), color: roof, ty: 0.8 },
        { geometry: new CylinderGeometry({ radiusTop: 0.12, radiusBottom: 0.16, height: 0.76, radialSegments: 6 }), color: accent, ty: 0.68, tx: 0.3, tz: -0.14 },
      ]);
    case 'house':
      return mergeParts([
        { geometry: new BoxGeometry({ width: 0.74, height: 0.56, depth: 0.68 }), color: base, ty: 0.28 },
        { geometry: new ConeGeometry({ radius: 0.62, height: 0.42, radialSegments: 4 }), color: roof, ty: 0.76 },
        { geometry: new BoxGeometry({ width: 0.14, height: 0.3, depth: 0.14 }), color: accent, ty: 0.72, tx: 0.2, tz: -0.16 },
      ]);
    default: // hut, fishing_hut, hunting_lodge, herb_hut, courier_post
      return mergeParts([
        { geometry: new CylinderGeometry({ radiusTop: 0.48, radiusBottom: 0.54, height: 0.44, radialSegments: 6 }), color: base, ty: 0.22 },
        { geometry: new ConeGeometry({ radius: 0.6, height: 0.44, radialSegments: 6 }), color: roof, ty: 0.64 },
        { geometry: new BoxGeometry({ width: 0.18, height: 0.28, depth: 0.12 }), color: accent, ty: 0.18, tz: 0.46 },
      ]);
  }
}

export function createBuildingGeometries(): Record<BuildingType, Geometry3D> {
  const keys = Object.keys(BUILDING_DEFS) as BuildingType[];
  return Object.fromEntries(keys.map((k) => [k, buildBuildingGeometry(k)])) as Record<BuildingType, Geometry3D>;
}

export function createCitizenGeometry(roleColor = 0xe8b664): Geometry3D {
  return mergeParts([
    { geometry: new CylinderGeometry({ radiusTop: 0.22, radiusBottom: 0.28, height: 0.58, radialSegments: 6 }), color: roleColor, ty: 0.29 },
    { geometry: new CylinderGeometry({ radiusTop: 0.19, radiusBottom: 0.19, height: 0.28, radialSegments: 6 }), color: 0xf4cfb0, ty: 0.72 },
    { geometry: new ConeGeometry({ radius: 0.22, height: 0.18, radialSegments: 6 }), color: 0x4e3c30, ty: 0.94 },
  ]);
}

export function createThreatGeometry(kind: 'fire' | 'beast' | 'rebel'): Geometry3D {
  if (kind === 'fire') {
    return mergeParts([
      { geometry: new ConeGeometry({ radius: 0.42, height: 0.95, radialSegments: 5 }), color: 0xff6e24, ty: 0.48 },
      { geometry: new ConeGeometry({ radius: 0.24, height: 0.68, radialSegments: 5 }), color: 0xffd24a, ty: 0.42 },
    ]);
  }
  const color = kind === 'rebel' ? 0xc83e3c : 0x5c3e32;
  return mergeParts([
    { geometry: new BoxGeometry({ width: 0.52, height: 0.42, depth: 0.64 }), color, ty: 0.26 },
    { geometry: new ConeGeometry({ radius: 0.26, height: 0.36, radialSegments: 5 }), color: 0xff7b64, ty: 0.64 },
  ]);
}

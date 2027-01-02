import {
  ConeGeometry,
  CylinderGeometry,
  Geometry3D,
  IcosahedronGeometry,
  getAttributeData,
  srgbToLinear,
} from '@pixi/3d';
import { BUILDING_DEFS } from '../content/civilization';
import type { BuildingType, CitizenRole } from '../sim/civ/types';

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

/** Pitched triangular-prism gable roof running along X axis with crisp overhanging eaves. */
function makeGableRoof(width: number, height: number, depth: number): Geometry3D {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const positions = new Float32Array([
    // Left slope
    -hw, 0,  hd,   hw, 0,  hd,   hw, height, 0,  -hw, height, 0,
    // Right slope
     hw, 0, -hd,  -hw, 0, -hd,  -hw, height, 0,   hw, height, 0,
    // Front gable (+X)
     hw, 0,  hd,   hw, 0, -hd,   hw, height, 0,
    // Back gable (-X)
    -hw, 0, -hd,  -hw, 0,  hd,  -hw, height, 0,
    // Underside
    -hw, 0, -hd,   hw, 0, -hd,   hw, 0,  hd,     -hw, 0,  hd,
  ]);
  const indices = new Uint32Array([
    0, 1, 2, 0, 2, 3,
    4, 5, 6, 4, 6, 7,
    8, 9, 10,
    11, 12, 13,
    14, 15, 16, 14, 16, 17,
  ]);
  return new Geometry3D({ positions, indices });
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
  rx?: number;
  ry?: number;
  rz?: number;
  shadeBias?: number;
}

const P = {
  stoneDark: 0x6c665f,
  stone: 0x948c82,
  stoneLight: 0xc2b9ac,
  timberDark: 0x5c3e26,
  timber: 0x865b36,
  timberLight: 0xb68656,
  plaster: 0xf2e8d4,
  plasterWarm: 0xe6d4b2,
  tileRed: 0xc25438,
  tileDark: 0x8e3b28,
  thatch: 0xddb25c,
  thatchLight: 0xf0cc7a,
  slate: 0x4b627a,
  slateLight: 0x6c86a0,
  moss: 0x589444,
  mossDark: 0x3b6e32,
  leafBright: 0x76c252,
  water: 0x3cb4e6,
  waterDeep: 0x2482b8,
  foam: 0xdff6ff,
  gold: 0xf4c44a,
  goldBright: 0xffe280,
  ember: 0xff6e24,
  windowGlow: 0xffdc78,
  doorDark: 0x3f2d22,
  iron: 0x4e5662,
  bannerBlue: 0x3a82c4,
  bannerRed: 0xc8483c,
  bannerGreen: 0x44aa78,
  herbWhite: 0xe6f0e4,
  soil: 0x6b4f38,
  skin: 0xf4cfb0,
  hair: 0x503a2c,
};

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
    const cxR = Math.cos(part.rx ?? 0);
    const sxR = Math.sin(part.rx ?? 0);
    const cyR = Math.cos(part.ry ?? 0);
    const syR = Math.sin(part.ry ?? 0);
    const czR = Math.cos(part.rz ?? 0);
    const szR = Math.sin(part.rz ?? 0);

    const xform = (px: number, py: number, pz: number): [number, number, number] => {
      let x = px * sx;
      let y = py * sy;
      let z = pz * sz;
      if (part.rx) {
        const ny = y * cxR - z * sxR;
        const nz = y * sxR + z * cxR;
        y = ny;
        z = nz;
      }
      if (part.rz) {
        const nx = x * czR - y * szR;
        const ny = x * szR + y * czR;
        x = nx;
        y = ny;
      }
      if (part.ry) {
        const nx = x * cyR + z * syR;
        const nz = -x * syR + z * cyR;
        x = nx;
        z = nz;
      }
      return [x + tx, y + ty, z + tz];
    };

    const rBase = srgbToLinear(((part.color >> 16) & 255) / 255);
    const gBase = srgbToLinear(((part.color >> 8) & 255) / 255);
    const bBase = srgbToLinear((part.color & 255) / 255);
    const bias = part.shadeBias ?? 1;

    for (let i = 0; i < srcIdx.length; i += 3) {
      const ia = srcIdx[i] * 3;
      const ib = srcIdx[i + 1] * 3;
      const ic = srcIdx[i + 2] * 3;
      const [ax, ay, az] = xform(pos[ia], pos[ia + 1], pos[ia + 2]);
      const [bx, by, bz] = xform(pos[ib], pos[ib + 1], pos[ib + 2]);
      const [cx, cy, cz] = xform(pos[ic], pos[ic + 1], pos[ic + 2]);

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

      // Subtle diorama AO + directional facet warmth
      const avgY = (ay + by + cy) / 3;
      const ao = Math.min(1.06, 0.86 + Math.max(0, avgY) * 0.14);
      const sunDot = nx * 0.45 + ny * 0.72 + nz * 0.35;
      const shade = Math.max(0.68, Math.min(1.2, (0.9 + sunDot * 0.18) * ao * bias));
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

// Shared reusable primitive templates (immutable during mergeParts)
const roundPlinth = (rTop: number, rBot: number, h = 0.12, seg = 8) =>
  new CylinderGeometry({ radiusTop: rTop, radiusBottom: rBot, height: h, radialSegments: seg });
const box = (w: number, h: number, d: number) => new BoxGeometry({ width: w, height: h, depth: d });
const cone = (r: number, h: number, seg = 6) => new ConeGeometry({ radius: r, height: h, radialSegments: seg });
const ball = (r: number, detail = 0) => new IcosahedronGeometry({ radius: r, detail });

function buildBuildingGeometry(type: BuildingType): Geometry3D {
  const def = BUILDING_DEFS[type];
  const base = def.color;
  const accent = def.accentColor;
  const roof = def.roofColor;

  switch (type) {
    case 'town_hall':
      return mergeParts([
        // Stepped stone foundation terrace
        { geometry: roundPlinth(1.06, 1.18, 0.14, 8), color: P.stoneDark, ty: 0.05 },
        { geometry: roundPlinth(0.92, 0.98, 0.09, 8), color: P.stoneLight, ty: 0.16 },
        // Main stucco keep hall
        { geometry: box(1.22, 0.56, 0.86), color: P.plaster, ty: 0.48, tx: 0.06 },
        // Timber corner beams
        { geometry: box(0.08, 0.58, 0.9), color: P.timberDark, ty: 0.48, tx: -0.52 },
        { geometry: box(0.08, 0.58, 0.9), color: P.timberDark, ty: 0.48, tx: 0.64 },
        // Arched entrance porch & warm door
        { geometry: box(0.32, 0.34, 0.22), color: P.doorDark, ty: 0.36, tx: 0.22, tz: 0.4 },
        { geometry: makeGableRoof(0.46, 0.18, 0.36), color: P.tileDark, ty: 0.54, tx: 0.22, tz: 0.42, ry: Math.PI / 2 },
        // Glowing side windows
        { geometry: box(0.14, 0.16, 0.04), color: P.windowGlow, ty: 0.52, tx: 0.48, tz: 0.44, shadeBias: 1.18 },
        { geometry: box(0.14, 0.16, 0.04), color: P.windowGlow, ty: 0.52, tx: -0.1, tz: 0.44, shadeBias: 1.18 },
        // Pitched terracotta hall roof + ridge beam
        { geometry: makeGableRoof(1.42, 0.52, 1.12), color: P.tileRed, ty: 0.75, tx: 0.06 },
        { geometry: box(1.48, 0.07, 0.1), color: P.gold, ty: 1.26, tx: 0.06 },
        // Clock/bell tower rising from west corner
        { geometry: box(0.46, 0.92, 0.46), color: P.plasterWarm, ty: 0.68, tx: -0.38, tz: -0.14 },
        { geometry: box(0.52, 0.1, 0.52), color: P.stone, ty: 1.14, tx: -0.38, tz: -0.14 },
        { geometry: cone(0.38, 0.5, 4), color: P.slate, ty: 1.44, tx: -0.38, tz: -0.14, ry: Math.PI / 4 },
        // Sunlit gold spire + banner pennant
        { geometry: roundPlinth(0.03, 0.04, 0.34, 5), color: P.gold, ty: 1.78, tx: -0.38, tz: -0.14 },
        { geometry: box(0.24, 0.12, 0.03), color: P.bannerRed, ty: 1.88, tx: -0.26, tz: -0.14 },
        // Golden clock face
        { geometry: roundPlinth(0.12, 0.12, 0.04, 8), color: P.goldBright, ty: 0.98, tx: -0.38, tz: 0.1, rx: Math.PI / 2, shadeBias: 1.15 },
      ]);

    case 'hut':
      return mergeParts([
        // Warm earth mound pad
        { geometry: roundPlinth(0.68, 0.78, 0.09, 8), color: P.soil, ty: 0.04 },
        // Circular log wall
        { geometry: roundPlinth(0.46, 0.5, 0.4, 8), color: P.timberLight, ty: 0.26 },
        // Timber doorway frame & dark interior
        { geometry: box(0.2, 0.28, 0.14), color: P.doorDark, ty: 0.22, tz: 0.43 },
        { geometry: box(0.28, 0.05, 0.18), color: P.timberDark, ty: 0.36, tz: 0.44 },
        // Layered overhanging thatched roof + woven peak cap
        { geometry: cone(0.68, 0.42, 8), color: P.thatch, ty: 0.62 },
        { geometry: cone(0.42, 0.26, 8), color: P.thatchLight, ty: 0.78 },
        { geometry: ball(0.09, 0), color: P.timberDark, ty: 0.91 },
        // Tiny doorstep stone
        { geometry: box(0.22, 0.05, 0.14), color: P.stoneLight, ty: 0.09, tz: 0.56 },
      ]);

    case 'house':
      return mergeParts([
        // Dressed stone plinth
        { geometry: box(0.92, 0.12, 0.84), color: P.stone, ty: 0.06 },
        // Half-timbered cottage walls
        { geometry: box(0.8, 0.48, 0.7), color: P.plaster, ty: 0.36 },
        { geometry: box(0.84, 0.06, 0.74), color: P.timberDark, ty: 0.34 },
        { geometry: box(0.06, 0.48, 0.74), color: P.timberDark, ty: 0.36, tx: -0.37 },
        { geometry: box(0.06, 0.48, 0.74), color: P.timberDark, ty: 0.36, tx: 0.37 },
        // Door & glowing window
        { geometry: box(0.18, 0.28, 0.06), color: P.doorDark, ty: 0.26, tx: -0.14, tz: 0.35 },
        { geometry: box(0.16, 0.15, 0.05), color: P.windowGlow, ty: 0.4, tx: 0.18, tz: 0.36, shadeBias: 1.15 },
        // Flower box under window
        { geometry: box(0.22, 0.06, 0.1), color: P.moss, ty: 0.3, tx: 0.18, tz: 0.4 },
        // Pitched terracotta tile roof
        { geometry: makeGableRoof(0.96, 0.42, 0.92), color: P.tileRed, ty: 0.59 },
        { geometry: box(1.0, 0.06, 0.08), color: P.tileDark, ty: 1.0 },
        // Brick chimney
        { geometry: box(0.17, 0.4, 0.17), color: P.stoneDark, ty: 0.86, tx: 0.22, tz: -0.18 },
        { geometry: box(0.22, 0.06, 0.22), color: P.stoneLight, ty: 1.06, tx: 0.22, tz: -0.18 },
      ]);

    case 'well':
      return mergeParts([
        // Cobblestone pad
        { geometry: roundPlinth(0.68, 0.78, 0.08, 8), color: P.stoneLight, ty: 0.04 },
        // Cylindrical masonry well wall + beveled lip
        { geometry: roundPlinth(0.4, 0.44, 0.38, 8), color: P.stone, ty: 0.26 },
        { geometry: roundPlinth(0.45, 0.42, 0.08, 8), color: P.stoneLight, ty: 0.46 },
        // Shimmering turquoise water core
        { geometry: roundPlinth(0.32, 0.32, 0.05, 8), color: P.water, ty: 0.45, shadeBias: 1.15 },
        // Twin wooden winch posts + crossbeam
        { geometry: box(0.08, 0.56, 0.08), color: P.timberDark, ty: 0.66, tx: -0.34 },
        { geometry: box(0.08, 0.56, 0.08), color: P.timberDark, ty: 0.66, tx: 0.34 },
        { geometry: roundPlinth(0.035, 0.035, 0.7, 6), color: P.timberLight, ty: 0.74, rz: Math.PI / 2 },
        // Wooden bucket beside rim
        { geometry: roundPlinth(0.08, 0.065, 0.14, 6), color: P.timber, ty: 0.14, tx: 0.48, tz: 0.22 },
        // Pitched shingle gable roof
        { geometry: makeGableRoof(0.92, 0.32, 0.78), color: roof, ty: 0.9 },
        { geometry: box(0.96, 0.05, 0.08), color: P.timberDark, ty: 1.22 },
      ]);

    case 'pump':
      return mergeParts([
        // Stepped concrete/stone deck
        { geometry: box(1.12, 0.12, 0.88), color: P.stoneDark, ty: 0.06 },
        // Pump house chamber
        { geometry: box(0.7, 0.54, 0.58), color: base, ty: 0.38, tx: -0.1 },
        // Sloped metal roof
        { geometry: makeGableRoof(0.84, 0.24, 0.72), color: P.slate, ty: 0.65, tx: -0.1 },
        // Pressure boiler cylinder + brass dome
        { geometry: roundPlinth(0.18, 0.18, 0.72, 8), color: P.iron, ty: 0.5, tx: 0.34 },
        { geometry: ball(0.18, 0), color: P.gold, ty: 0.88, tx: 0.34 },
        // Angled blue intake pipe & spout
        { geometry: roundPlinth(0.07, 0.07, 0.52, 6), color: P.waterDeep, ty: 0.44, tx: 0.52, rz: -0.75 },
        // Water catch trough
        { geometry: box(0.36, 0.16, 0.52), color: P.stoneLight, ty: 0.18, tx: 0.36, tz: 0.26 },
        { geometry: box(0.28, 0.05, 0.44), color: P.water, ty: 0.25, tx: 0.36, tz: 0.26, shadeBias: 1.15 },
      ]);

    case 'reservoir':
      return mergeParts([
        // Broad octagonal basin walls
        { geometry: roundPlinth(1.06, 1.14, 0.14, 8), color: P.stoneDark, ty: 0.06 },
        { geometry: roundPlinth(0.96, 1.0, 0.34, 8), color: P.stone, ty: 0.26 },
        // Beveled rim collar
        { geometry: roundPlinth(1.0, 0.96, 0.07, 8), color: P.stoneLight, ty: 0.44 },
        // Sparkling water surface + inner brighter glint
        { geometry: roundPlinth(0.82, 0.82, 0.08, 8), color: P.waterDeep, ty: 0.41, shadeBias: 1.08 },
        { geometry: roundPlinth(0.56, 0.56, 0.09, 8), color: P.water, ty: 0.42, shadeBias: 1.18 },
        // Four corner stone buttress pillars
        { geometry: box(0.2, 0.52, 0.2), color: P.stoneLight, ty: 0.3, tx: 0.72, tz: 0.72 },
        { geometry: box(0.2, 0.52, 0.2), color: P.stoneLight, ty: 0.3, tx: -0.72, tz: 0.72 },
        { geometry: box(0.2, 0.52, 0.2), color: P.stoneLight, ty: 0.3, tx: 0.72, tz: -0.72 },
        { geometry: box(0.2, 0.52, 0.2), color: P.stoneLight, ty: 0.3, tx: -0.72, tz: -0.72 },
        // Wooden inspection boardwalk bridge
        { geometry: box(0.86, 0.06, 0.22), color: P.timberLight, ty: 0.5, tx: 0.18, tz: 0.1 },
      ]);

    case 'fishing_hut':
      return mergeParts([
        // Timber stilt deck + protruding jetty pier
        { geometry: box(0.88, 0.08, 0.74), color: P.timber, ty: 0.18 },
        { geometry: box(0.28, 0.07, 0.72), color: P.timberLight, ty: 0.17, tx: 0.52, tz: 0.18, ry: 0.35 },
        // Corner stilts into shallow water rim
        { geometry: roundPlinth(0.05, 0.05, 0.24, 5), color: P.timberDark, ty: 0.1, tx: -0.34, tz: 0.28 },
        { geometry: roundPlinth(0.05, 0.05, 0.24, 5), color: P.timberDark, ty: 0.1, tx: 0.34, tz: 0.28 },
        { geometry: roundPlinth(0.05, 0.05, 0.24, 5), color: P.timberDark, ty: 0.1, tx: 0.72, tz: 0.34 },
        // Turquoise shallow water puddle under pier
        { geometry: roundPlinth(0.5, 0.5, 0.04, 8), color: P.water, ty: 0.02, tx: 0.44, tz: 0.22, shadeBias: 1.12 },
        // Cozy timber cabin
        { geometry: box(0.62, 0.44, 0.56), color: P.timberLight, ty: 0.44, tx: -0.06 },
        { geometry: box(0.16, 0.26, 0.06), color: P.doorDark, ty: 0.35, tx: 0.22, tz: 0.06, ry: Math.PI / 2 },
        // Sloped ocean-blue tarp roof
        { geometry: makeGableRoof(0.82, 0.34, 0.74), color: P.bannerBlue, ty: 0.66, tx: -0.06 },
        // Angled fishing pole
        { geometry: roundPlinth(0.018, 0.03, 0.85, 4), color: P.timberDark, ty: 0.52, tx: 0.72, tz: 0.14, rz: -0.95 },
        // Fish barrel on deck
        { geometry: roundPlinth(0.11, 0.09, 0.18, 6), color: P.foam, ty: 0.3, tx: 0.32, tz: -0.2 },
      ]);

    case 'hunting_lodge':
      return mergeParts([
        // Earth & stone base
        { geometry: roundPlinth(0.78, 0.88, 0.1, 7), color: P.soil, ty: 0.05 },
        // Sturdy log cabin body
        { geometry: box(0.76, 0.46, 0.64), color: P.timber, ty: 0.32 },
        // Front porch beam overhang
        { geometry: box(0.24, 0.06, 0.64), color: P.timberDark, ty: 0.48, tx: 0.44 },
        { geometry: roundPlinth(0.04, 0.04, 0.44, 5), color: P.timberDark, ty: 0.27, tx: 0.5, tz: 0.26 },
        { geometry: roundPlinth(0.04, 0.04, 0.44, 5), color: P.timberDark, ty: 0.27, tx: 0.5, tz: -0.26 },
        // Steep A-frame hunting roof
        { geometry: makeGableRoof(1.06, 0.56, 0.88), color: P.timberDark, ty: 0.54, tx: 0.04 },
        // Warm door + side antler/trophy banner
        { geometry: box(0.06, 0.28, 0.2), color: P.doorDark, ty: 0.24, tx: 0.38 },
        { geometry: ball(0.09, 0), color: P.tileRed, ty: 0.82, tx: 0.54 },
        // Stacked firewood logs on side
        { geometry: roundPlinth(0.07, 0.07, 0.32, 6), color: P.timberLight, ty: 0.16, tx: -0.1, tz: 0.42, rz: Math.PI / 2 },
        { geometry: roundPlinth(0.07, 0.07, 0.32, 6), color: P.timberLight, ty: 0.16, tx: -0.1, tz: 0.54, rz: Math.PI / 2 },
        { geometry: roundPlinth(0.07, 0.07, 0.3, 6), color: P.timber, ty: 0.28, tx: -0.1, tz: 0.48, rz: Math.PI / 2 },
      ]);

    case 'forester':
      return mergeParts([
        // Lush mossy meadow mound
        { geometry: roundPlinth(0.86, 0.96, 0.1, 8), color: P.moss, ty: 0.05 },
        // Stone-footed timber cottage
        { geometry: box(0.62, 0.12, 0.56), color: P.stone, ty: 0.14, tx: -0.18 },
        { geometry: box(0.56, 0.38, 0.5), color: P.plasterWarm, ty: 0.38, tx: -0.18 },
        { geometry: makeGableRoof(0.74, 0.38, 0.68), color: P.mossDark, ty: 0.57, tx: -0.18 },
        { geometry: box(0.14, 0.24, 0.06), color: P.doorDark, ty: 0.28, tx: -0.18, tz: 0.25 },
        // Twin tiered low-poly pine saplings beside hut
        { geometry: roundPlinth(0.05, 0.07, 0.24, 5), color: P.timberDark, ty: 0.18, tx: 0.42, tz: 0.14 },
        { geometry: cone(0.28, 0.42, 6), color: P.mossDark, ty: 0.44, tx: 0.42, tz: 0.14 },
        { geometry: cone(0.2, 0.36, 6), color: P.leafBright, ty: 0.68, tx: 0.42, tz: 0.14 },
        { geometry: roundPlinth(0.04, 0.05, 0.18, 5), color: P.timberDark, ty: 0.14, tx: 0.28, tz: -0.34 },
        { geometry: cone(0.2, 0.34, 6), color: P.moss, ty: 0.36, tx: 0.28, tz: -0.34 },
      ]);

    case 'herb_hut':
      return mergeParts([
        // Bright stone & soil base
        { geometry: roundPlinth(0.84, 0.94, 0.09, 8), color: P.stoneLight, ty: 0.04 },
        // Whitewashed circular apothecary cottage
        { geometry: roundPlinth(0.42, 0.46, 0.46, 8), color: P.herbWhite, ty: 0.3 },
        // Curved sage-green conical roof + chimney
        { geometry: cone(0.56, 0.46, 8), color: P.bannerGreen, ty: 0.72 },
        { geometry: ball(0.09, 0), color: P.goldBright, ty: 0.96 },
        { geometry: box(0.12, 0.28, 0.12), color: P.stone, ty: 0.74, tx: -0.22, tz: -0.18 },
        // Raised timber garden planter bed filled with herbs & blossoms
        { geometry: box(0.44, 0.14, 0.34), color: P.timber, ty: 0.14, tx: 0.44, tz: 0.22 },
        { geometry: ball(0.11, 0), color: P.leafBright, ty: 0.24, tx: 0.36, tz: 0.2 },
        { geometry: ball(0.1, 0), color: P.moss, ty: 0.23, tx: 0.52, tz: 0.26 },
        { geometry: ball(0.055, 0), color: P.goldBright, ty: 0.32, tx: 0.44, tz: 0.22, shadeBias: 1.2 },
      ]);

    case 'cemetery':
      return mergeParts([
        // Stepped slate memorial yard
        { geometry: box(1.16, 0.1, 0.94), color: P.mossDark, ty: 0.05 },
        { geometry: box(1.06, 0.05, 0.84), color: P.soil, ty: 0.11 },
        // Low corner stone gate pillars + archway lintel
        { geometry: box(0.14, 0.42, 0.14), color: P.stoneLight, ty: 0.26, tx: -0.34, tz: 0.38 },
        { geometry: box(0.14, 0.42, 0.14), color: P.stoneLight, ty: 0.26, tx: 0.34, tz: 0.38 },
        { geometry: box(0.84, 0.08, 0.12), color: P.stoneDark, ty: 0.48, tz: 0.38 },
        // Carved headstones (rounded/cross/obelisk silhouette)
        { geometry: box(0.16, 0.32, 0.07), color: P.stoneLight, ty: 0.26, tx: -0.3, tz: -0.1 },
        { geometry: box(0.15, 0.24, 0.07), color: P.stone, ty: 0.22, tx: 0.0, tz: 0.06 },
        { geometry: box(0.16, 0.44, 0.1), color: P.stoneDark, ty: 0.32, tx: 0.28, tz: -0.18 },
        // Cross arm on center grave
        { geometry: box(0.22, 0.06, 0.06), color: P.stoneLight, ty: 0.42, tx: 0.28, tz: -0.18 },
        // Small solemn cypress tree
        { geometry: cone(0.15, 0.56, 6), color: P.mossDark, ty: 0.38, tx: -0.44, tz: -0.28 },
      ]);

    case 'temple':
      return mergeParts([
        // Two-tiered marble ziggurat terrace
        { geometry: roundPlinth(1.02, 1.12, 0.14, 8), color: P.stoneLight, ty: 0.07 },
        { geometry: roundPlinth(0.82, 0.88, 0.12, 8), color: P.plaster, ty: 0.2 },
        // Pillared circular sanctuary drum
        { geometry: roundPlinth(0.56, 0.62, 0.56, 8), color: P.plasterWarm, ty: 0.52 },
        // Four sunlit marble columns
        { geometry: roundPlinth(0.08, 0.09, 0.56, 6), color: P.plaster, ty: 0.52, tx: 0.56 },
        { geometry: roundPlinth(0.08, 0.09, 0.56, 6), color: P.plaster, ty: 0.52, tx: -0.56 },
        { geometry: roundPlinth(0.08, 0.09, 0.56, 6), color: P.plaster, ty: 0.52, tz: 0.56 },
        { geometry: roundPlinth(0.08, 0.09, 0.56, 6), color: P.plaster, ty: 0.52, tz: -0.56 },
        // Golden cornice ring & stepped dome roof
        { geometry: roundPlinth(0.68, 0.62, 0.1, 8), color: P.gold, ty: 0.82 },
        { geometry: cone(0.64, 0.52, 8), color: P.gold, ty: 1.12 },
        { geometry: cone(0.32, 0.34, 8), color: P.goldBright, ty: 1.44, shadeBias: 1.15 },
        // Sacred sunburst finial orb
        { geometry: ball(0.11, 0), color: P.goldBright, ty: 1.66, shadeBias: 1.25 },
        // Twin glowing corner braziers
        { geometry: roundPlinth(0.1, 0.08, 0.22, 6), color: P.stoneDark, ty: 0.24, tx: 0.66, tz: 0.58 },
        { geometry: cone(0.09, 0.18, 5), color: P.ember, ty: 0.42, tx: 0.66, tz: 0.58, shadeBias: 1.3 },
        { geometry: roundPlinth(0.1, 0.08, 0.22, 6), color: P.stoneDark, ty: 0.24, tx: -0.66, tz: 0.58 },
        { geometry: cone(0.09, 0.18, 5), color: P.ember, ty: 0.42, tx: -0.66, tz: 0.58, shadeBias: 1.3 },
      ]);

    case 'warehouse':
      return mergeParts([
        // Wide loading platform
        { geometry: box(1.22, 0.12, 0.96), color: P.stone, ty: 0.06 },
        // Double-bay timber depot hall
        { geometry: box(0.92, 0.52, 0.68), color: P.timber, ty: 0.38, tx: -0.08 },
        { geometry: box(0.28, 0.32, 0.06), color: P.doorDark, ty: 0.28, tx: 0.12, tz: 0.35 },
        // Broad pitched gable roof
        { geometry: makeGableRoof(1.12, 0.38, 0.9), color: P.tileDark, ty: 0.64, tx: -0.08 },
        // Stacked wooden supply crates & barrel on loading dock
        { geometry: box(0.22, 0.2, 0.22), color: P.timberLight, ty: 0.22, tx: 0.44, tz: 0.18 },
        { geometry: box(0.18, 0.16, 0.18), color: P.plasterWarm, ty: 0.4, tx: 0.42, tz: 0.18 },
        { geometry: roundPlinth(0.1, 0.09, 0.22, 6), color: P.timberDark, ty: 0.22, tx: 0.42, tz: -0.22 },
      ]);

    case 'courier_post':
      return mergeParts([
        // Waystation stone curb pad
        { geometry: box(1.04, 0.1, 0.8), color: P.stoneLight, ty: 0.05 },
        // Open-beam timber dispatch hall
        { geometry: box(0.7, 0.44, 0.56), color: P.plasterWarm, ty: 0.32, tx: -0.08 },
        { geometry: makeGableRoof(0.88, 0.32, 0.76), color: P.bannerBlue, ty: 0.54, tx: -0.08 },
        // Dispatch parcel crate
        { geometry: box(0.22, 0.18, 0.2), color: P.timberLight, ty: 0.19, tx: 0.36, tz: 0.16 },
        // Tall blue courier pennant mast
        { geometry: roundPlinth(0.03, 0.04, 0.98, 5), color: P.timberDark, ty: 0.58, tx: 0.38, tz: -0.22 },
        { geometry: box(0.32, 0.18, 0.03), color: P.bannerBlue, ty: 0.94, tx: 0.54, tz: -0.22 },
      ]);

    case 'sawmill':
      return mergeParts([
        // Heavy stone work plinth
        { geometry: box(1.18, 0.12, 0.9), color: P.stoneDark, ty: 0.06 },
        // Open-sided timber mill shed
        { geometry: box(0.82, 0.48, 0.62), color: P.timber, ty: 0.36, tx: -0.1 },
        { geometry: makeGableRoof(1.04, 0.34, 0.82), color: P.timberDark, ty: 0.6, tx: -0.1 },
        // Side circular pale iron saw blade disc
        { geometry: roundPlinth(0.28, 0.28, 0.05, 10), color: P.stoneLight, ty: 0.36, tx: 0.34, tz: 0.02, rx: Math.PI / 2, shadeBias: 1.18 },
        // Incoming logs & neat outgoing plank stack
        { geometry: roundPlinth(0.08, 0.08, 0.42, 6), color: P.timberDark, ty: 0.18, tx: 0.42, tz: 0.3, rz: Math.PI / 2 },
        { geometry: box(0.34, 0.08, 0.18), color: P.thatchLight, ty: 0.16, tx: 0.4, tz: -0.28 },
        { geometry: box(0.34, 0.08, 0.18), color: P.timberLight, ty: 0.24, tx: 0.4, tz: -0.28 },
      ]);

    case 'brickworks':
      return mergeParts([
        // Scorched stone kiln platform
        { geometry: box(1.18, 0.12, 0.92), color: P.stoneDark, ty: 0.06 },
        // Vaulted terracotta beehive kiln dome
        { geometry: roundPlinth(0.42, 0.54, 0.44, 8), color: P.tileRed, ty: 0.34, tx: -0.14 },
        { geometry: ball(0.38, 0), color: P.tileDark, ty: 0.58, tx: -0.14 },
        // Glowing ember kiln doorway core
        { geometry: box(0.22, 0.22, 0.1), color: P.ember, ty: 0.24, tx: -0.14, tz: 0.46, shadeBias: 1.35 },
        // Tall tapered brick chimney with smoke collar
        { geometry: roundPlinth(0.12, 0.18, 0.96, 6), color: P.tileDark, ty: 0.62, tx: 0.36, tz: -0.14 },
        { geometry: roundPlinth(0.16, 0.14, 0.08, 6), color: P.iron, ty: 1.1, tx: 0.36, tz: -0.14 },
        // Stacked red brick pallet
        { geometry: box(0.3, 0.16, 0.22), color: P.tileRed, ty: 0.2, tx: 0.34, tz: 0.24 },
      ]);

    case 'guard_tower':
      return mergeParts([
        // Battered fortress stone base
        { geometry: roundPlinth(0.54, 0.66, 0.24, 6), color: P.stoneDark, ty: 0.12 },
        // Tapered hexagonal tower shaft
        { geometry: roundPlinth(0.36, 0.46, 0.92, 6), color: P.stone, ty: 0.68 },
        // Arrow slit accents
        { geometry: box(0.06, 0.22, 0.06), color: P.doorDark, ty: 0.72, tz: 0.38 },
        // Overhanging machicolation gallery + battlements
        { geometry: roundPlinth(0.5, 0.44, 0.16, 6), color: P.timberDark, ty: 1.14 },
        { geometry: box(0.18, 0.18, 0.18), color: P.stoneLight, ty: 1.28, tx: 0.34, tz: 0.2 },
        { geometry: box(0.18, 0.18, 0.18), color: P.stoneLight, ty: 1.28, tx: -0.34, tz: 0.2 },
        { geometry: box(0.18, 0.18, 0.18), color: P.stoneLight, ty: 1.28, tx: 0, tz: -0.38 },
        // Tall pointed slate-blue turret roof + banner pennant
        { geometry: cone(0.54, 0.54, 6), color: P.slate, ty: 1.54 },
        { geometry: roundPlinth(0.025, 0.035, 0.36, 5), color: P.iron, ty: 1.88 },
        { geometry: box(0.28, 0.14, 0.03), color: accent, ty: 1.98, tx: 0.14 },
      ]);

    default:
      return mergeParts([
        { geometry: roundPlinth(0.62, 0.7, 0.1, 7), color: P.stoneLight, ty: 0.05 },
        { geometry: box(0.62, 0.44, 0.56), color: base, ty: 0.32 },
        { geometry: makeGableRoof(0.8, 0.36, 0.72), color: roof, ty: 0.54 },
      ]);
  }
}

export function createBuildingGeometries(): Record<BuildingType, Geometry3D> {
  const keys = Object.keys(BUILDING_DEFS) as BuildingType[];
  return Object.fromEntries(keys.map((k) => [k, buildBuildingGeometry(k)])) as Record<BuildingType, Geometry3D>;
}

export function createCitizenGeometry(roleColor = 0xe8b664, role: CitizenRole | 'default' = 'default'): Geometry3D {
  const parts: Part[] = [
    // Subtle dark contact boot disc
    { geometry: roundPlinth(0.22, 0.24, 0.08, 6), color: P.timberDark, ty: 0.04 },
    // Flared villager tunic robe
    { geometry: roundPlinth(0.17, 0.29, 0.5, 6), color: roleColor, ty: 0.3 },
    // Shoulder collar / scarf accent
    { geometry: roundPlinth(0.24, 0.19, 0.12, 6), color: P.plasterWarm, ty: 0.54 },
    // Rounded low-poly head
    { geometry: ball(0.21, 0), color: P.skin, ty: 0.76, shadeBias: 1.06 },
  ];

  // Expressive role-specific headgear & tiny held tool silhouette
  if (role === 'priest') {
    parts.push({ geometry: cone(0.2, 0.28, 6), color: P.gold, ty: 1.04, shadeBias: 1.15 });
  } else if (role === 'guard') {
    parts.push({ geometry: cone(0.22, 0.2, 6), color: P.slateLight, ty: 0.96 });
    parts.push({ geometry: box(0.06, 0.16, 0.22), color: P.bannerRed, ty: 1.08 });
  } else if (role === 'medic') {
    parts.push({ geometry: roundPlinth(0.2, 0.22, 0.14, 6), color: P.herbWhite, ty: 0.94 });
  } else if (role === 'builder') {
    parts.push({ geometry: roundPlinth(0.26, 0.28, 0.09, 6), color: P.thatch, ty: 0.92 });
  } else if (role === 'rebel') {
    parts.push({ geometry: roundPlinth(0.22, 0.22, 0.1, 6), color: P.bannerRed, ty: 0.88 });
  } else {
    parts.push({ geometry: cone(0.21, 0.17, 6), color: P.hair, ty: 0.96 });
  }

  return mergeParts(parts);
}

export function createThreatGeometry(kind: 'fire' | 'beast' | 'rebel'): Geometry3D {
  if (kind === 'fire') {
    return mergeParts([
      { geometry: roundPlinth(0.46, 0.54, 0.1, 6), color: P.stoneDark, ty: 0.05 },
      { geometry: cone(0.44, 0.98, 5), color: 0xe84c22, ty: 0.52, shadeBias: 1.25 },
      { geometry: cone(0.26, 0.72, 5), color: 0xff8a24, ty: 0.48, tx: 0.22, tz: 0.1, rz: -0.25, shadeBias: 1.3 },
      { geometry: cone(0.24, 0.64, 5), color: 0xff8a24, ty: 0.44, tx: -0.2, tz: -0.08, rz: 0.28, shadeBias: 1.3 },
      { geometry: cone(0.22, 0.72, 5), color: 0xffe258, ty: 0.46, shadeBias: 1.4 },
    ]);
  }
  if (kind === 'beast') {
    // Stylized crouching low-poly wolf/beast
    return mergeParts([
      { geometry: box(0.44, 0.34, 0.72), color: 0x5c3e32, ty: 0.38 },
      { geometry: box(0.32, 0.28, 0.36), color: 0x4d3428, ty: 0.5, tz: 0.42 },
      // Snout & glowing eyes
      { geometry: box(0.18, 0.14, 0.22), color: 0x3b2820, ty: 0.44, tz: 0.64 },
      { geometry: ball(0.05, 0), color: 0xff6e40, ty: 0.56, tx: 0.1, tz: 0.58, shadeBias: 1.4 },
      { geometry: ball(0.05, 0), color: 0xff6e40, ty: 0.56, tx: -0.1, tz: 0.58, shadeBias: 1.4 },
      // Twin pointed ears
      { geometry: cone(0.08, 0.2, 4), color: 0x3b2820, ty: 0.69, tx: 0.12, tz: 0.34 },
      { geometry: cone(0.08, 0.2, 4), color: 0x3b2820, ty: 0.69, tx: -0.12, tz: 0.34 },
      // Bushy angled tail
      { geometry: cone(0.1, 0.38, 5), color: 0x6e4b3c, ty: 0.46, tz: -0.44, rx: -0.85 },
      // Four stubby legs
      { geometry: box(0.12, 0.28, 0.12), color: 0x3b2820, ty: 0.14, tx: 0.16, tz: 0.24 },
      { geometry: box(0.12, 0.28, 0.12), color: 0x3b2820, ty: 0.14, tx: -0.16, tz: 0.24 },
      { geometry: box(0.12, 0.28, 0.12), color: 0x3b2820, ty: 0.14, tx: 0.16, tz: -0.24 },
      { geometry: box(0.12, 0.28, 0.12), color: 0x3b2820, ty: 0.14, tx: -0.16, tz: -0.24 },
    ]);
  }
  // Raider / Rebel with dark shield & raised banner spear
  return mergeParts([
    { geometry: roundPlinth(0.24, 0.28, 0.09, 6), color: P.iron, ty: 0.05 },
    { geometry: roundPlinth(0.22, 0.34, 0.54, 6), color: P.bannerRed, ty: 0.36 },
    { geometry: ball(0.2, 0), color: P.skin, ty: 0.74 },
    { geometry: cone(0.24, 0.28, 5), color: P.iron, ty: 0.96 },
    // Dark round shield + spear banner
    { geometry: box(0.08, 0.44, 0.38), color: P.stoneDark, ty: 0.42, tx: -0.32, tz: 0.08 },
    { geometry: roundPlinth(0.03, 0.03, 1.05, 5), color: P.timberDark, ty: 0.62, tx: 0.32 },
    { geometry: box(0.26, 0.16, 0.03), color: P.ember, ty: 1.02, tx: 0.44, shadeBias: 1.2 },
  ]);
}

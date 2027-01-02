import { FlatMaterial, Mesh3D, SphereGeometry, View3D } from '@pixi/3d';
import type { EquilibriumState } from '../sim/civ/equilibrium';

function lerpColor(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return (r << 16) | (g << 8) | bl;
}

const COLOR_HEALTHY = 0x6ecbff;
const COLOR_SMOG = 0xd49a4c;
const COLOR_HEAT = 0xff6b54;
const COLOR_ICE = 0x9cecff;

/**
 * Cangkang atmosfer transparan tipis (1 draw call, tanpa tekstur).
 * Warnanya berubah dinamis mengikuti keseimbangan iklim (CO₂ & suhu global).
 */
export class AtmosphereHalo {
  private readonly mesh: Mesh3D;
  private readonly material: FlatMaterial;
  private targetColor = COLOR_HEALTHY;
  private currentColor = COLOR_HEALTHY;
  private targetAlpha = 0.085;
  private currentAlpha = 0.085;
  private time = 0;

  constructor(view: View3D, radius = 1.11) {
    const geometry = new SphereGeometry({ radius, widthSegments: 24, heightSegments: 16 });
    this.material = new FlatMaterial({
      baseColor: COLOR_HEALTHY,
      alphaMode: 'blend',
      alpha: 0.085,
      fog: false,
    });
    this.mesh = new Mesh3D({
      geometry,
      material: this.material,
    });
    // Jangan ganggu raycast/klik permukaan planet
    view.root.addChild(this.mesh);
  }

  setEnabled(enabled: boolean): void {
    this.mesh.visible = enabled;
  }

  sync(eq?: EquilibriumState): void {
    if (!eq) {
      this.targetColor = COLOR_HEALTHY;
      this.targetAlpha = 0.08;
      return;
    }
    const smogFactor = Math.max(0, Math.min(1, (eq.co2Ppm - 28) / 55));
    const heatFactor = Math.max(0, Math.min(1, (eq.globalTempC - 23) / 14));
    const iceFactor = Math.max(0, Math.min(1, (6 - eq.globalTempC) / 14));

    let col = COLOR_HEALTHY;
    if (iceFactor > 0) col = lerpColor(col, COLOR_ICE, iceFactor);
    if (smogFactor > 0) col = lerpColor(col, COLOR_SMOG, smogFactor * 0.85);
    if (heatFactor > 0) col = lerpColor(col, COLOR_HEAT, heatFactor * 0.8);

    this.targetColor = col;
    this.targetAlpha = 0.075 + Math.max(smogFactor, heatFactor, iceFactor * 0.5) * 0.07;
  }

  update(deltaSeconds: number): void {
    this.time += deltaSeconds;
    const step = Math.min(1, deltaSeconds * 2.5);
    if (this.currentColor !== this.targetColor) {
      this.currentColor = lerpColor(this.currentColor, this.targetColor, step);
      this.material.baseColor = this.currentColor;
    }
    const breathe = Math.sin(this.time * 1.1) * 0.008;
    this.currentAlpha += (this.targetAlpha - this.currentAlpha) * step;
    this.material.alpha = Math.max(0.04, Math.min(0.22, this.currentAlpha + breathe));
  }
}

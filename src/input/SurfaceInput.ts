import type { Mesh3D, View3D } from '@pixi/3d';
import type { ObjectType } from '../sim/types';

export interface SurfaceInputCallbacks {
  getSelectedType: () => ObjectType | null;
  onPlace: (type: ObjectType, dir: [number, number, number]) => void;
  onInspect: (dir: [number, number, number]) => void;
  onHover?: (dir: [number, number, number] | null) => void;
}

export class SurfaceInput {
  private readonly view: View3D;
  private readonly planet: Mesh3D;
  private readonly callbacks: SurfaceInputCallbacks;
  private down: { x: number; y: number; threshold: number } | null = null;
  private longPressTimer = 0;
  private longPressed = false;
  private lastHoverAt = 0;

  constructor(view: View3D, planet: Mesh3D, callbacks: SurfaceInputCallbacks) {
    this.view = view;
    this.planet = planet;
    this.callbacks = callbacks;

    view.on('pointerdown', (event) => {
      const threshold = event.pointerType === 'touch' ? 12 : 8;
      this.down = { x: event.global.x, y: event.global.y, threshold };
      this.longPressed = false;
      this.callbacks.onHover?.(null);
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = window.setTimeout(() => {
        const dir = this.hit(event.global.x, event.global.y);
        if (dir) {
          this.longPressed = true;
          this.callbacks.onInspect(dir);
        }
      }, 550);
    });

    const cancelLongPress = () => window.clearTimeout(this.longPressTimer);

    view.on('globalpointermove', (event) => {
      if (this.down) {
        if (Math.hypot(event.global.x - this.down.x, event.global.y - this.down.y) > this.down.threshold) {
          cancelLongPress();
        }
        return;
      }
      if (!this.callbacks.onHover || event.pointerType === 'touch') return;
      const now = performance.now();
      if (now - this.lastHoverAt < 34) return;
      this.lastHoverAt = now;
      this.callbacks.onHover(this.hit(event.global.x, event.global.y));
    });

    view.on('pointerleave', () => {
      this.callbacks.onHover?.(null);
    });

    view.on('pointerup', (event) => {
      cancelLongPress();
      if (!this.down) return;
      const { x, y, threshold } = this.down;
      const moved = Math.hypot(event.global.x - x, event.global.y - y);
      this.down = null;
      const wasLongPress = this.longPressed;
      this.longPressed = false;
      if (moved > threshold || wasLongPress) return;
      const dir = this.hit(event.global.x, event.global.y);
      if (!dir) return;
      const type = this.callbacks.getSelectedType();
      if (type) this.callbacks.onPlace(type, dir);
      else this.callbacks.onInspect(dir);
    });

    view.on('pointerupoutside', cancelLongPress);
  }

  private hit(x: number, y: number): [number, number, number] | null {
    const hit = this.view.raycast({ x, y });
    if (!hit || hit.target !== this.planet) return null;
    const length = Math.hypot(hit.point.x, hit.point.y, hit.point.z) || 1;
    return [hit.point.x / length, hit.point.y / length, hit.point.z / length];
  }
}

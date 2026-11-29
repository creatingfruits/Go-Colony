import type { Camera } from '../render/camera';
import type { Rect } from '../sim/game';

export interface InputHooks {
  /** Há uma ferramenta de área ativa? Então 1 dedo desenha o retângulo. */
  toolActive(): boolean;
  onDrag(rect: Rect | null): void;
  onRect(rect: Rect): void;
  onTap(tx: number, ty: number): void;
}

/**
 * Sem ferramenta: 1 dedo arrasta a câmera. Com ferramenta: 1 dedo desenha a área
 * e 2 dedos movem/dão zoom. Roda do mouse dá zoom (para testes no desktop).
 */
export function attachInput(canvas: HTMLCanvasElement, camera: Camera, hooks: InputHooks): void {
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchDist = 0;
  let dragStart: { x: number; y: number } | null = null;
  let tap: { x: number; y: number; moved: boolean } | null = null;

  const dist = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const mid = () => {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      if (hooks.toolActive()) {
        dragStart = camera.tileAt(e.clientX, e.clientY);
        hooks.onDrag({ x0: dragStart.x, y0: dragStart.y, x1: dragStart.x, y1: dragStart.y });
      } else {
        tap = { x: e.clientX, y: e.clientY, moved: false };
      }
    } else if (pointers.size === 2) {
      dragStart = null;
      tap = null;
      hooks.onDrag(null);
      pinchDist = dist();
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (pointers.size === 1) {
      if (dragStart) {
        const t = camera.tileAt(e.clientX, e.clientY);
        hooks.onDrag({ x0: dragStart.x, y0: dragStart.y, x1: t.x, y1: t.y });
      } else {
        camera.x -= (e.clientX - p.x) / camera.zoom;
        camera.y -= (e.clientY - p.y) / camera.zoom;
        camera.limit();
        if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) tap.moved = true;
      }
      p.x = e.clientX;
      p.y = e.clientY;
    } else if (pointers.size === 2) {
      const before = mid();
      p.x = e.clientX;
      p.y = e.clientY;
      const after = mid();
      const d = dist();
      if (pinchDist > 0) camera.zoomAt(after.x, after.y, camera.zoom * (d / pinchDist));
      camera.x -= (after.x - before.x) / camera.zoom;
      camera.y -= (after.y - before.y) / camera.zoom;
      camera.limit();
      pinchDist = d;
    }
  });

  const end = (e: PointerEvent, cancelled: boolean) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (pointers.size === 1 && !cancelled) {
      if (dragStart) {
        const t = camera.tileAt(e.clientX, e.clientY);
        hooks.onRect({ x0: dragStart.x, y0: dragStart.y, x1: t.x, y1: t.y });
        hooks.onDrag(null);
      } else if (tap && !tap.moved) {
        const t = camera.tileAt(e.clientX, e.clientY);
        hooks.onTap(t.x, t.y);
      }
    }
    if (pointers.size === 1) hooks.onDrag(null);
    pointers.delete(e.pointerId);
    pinchDist = 0;
    dragStart = null;
    tap = null;
  };
  canvas.addEventListener('pointerup', (e) => end(e, false));
  canvas.addEventListener('pointercancel', (e) => end(e, true));

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      camera.zoomAt(e.clientX, e.clientY, camera.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
    },
    { passive: false },
  );
}

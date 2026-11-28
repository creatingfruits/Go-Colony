import type { Camera } from '../render/camera';

/** Pan com 1 dedo, pinch-zoom com 2 dedos e roda do mouse (para testes no desktop). */
export function attachInput(canvas: HTMLCanvasElement, camera: Camera): void {
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchDist = 0;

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
    if (pointers.size === 2) pinchDist = dist();
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (pointers.size === 1) {
      camera.x -= dx / camera.zoom;
      camera.y -= dy / camera.zoom;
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
      pinchDist = d;
    }
  });

  const end = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    pinchDist = 0;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      camera.zoomAt(e.clientX, e.clientY, camera.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
    },
    { passive: false },
  );
}

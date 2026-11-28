import { TILE } from './art/sprites';
import { Camera } from './render/camera';
import { Renderer } from './render/renderer';
import { Game, TICKS_PER_SECOND } from './sim/game';
import { clearSave, loadSave, writeSave } from './storage';
import { Hud } from './ui/hud';
import { attachInput } from './ui/input';
import { applyTool, ui } from './ui/state';

async function boot(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const debug = params.has('debug');
  const seedParam = Number(params.get('seed')) || 0;
  const forceNew = params.has('new') || seedParam > 0;
  const snap = forceNew ? null : await loadSave();
  if (forceNew) {
    params.delete('new');
    params.delete('seed');
    const q = params.toString();
    history.replaceState(null, '', location.pathname + (q ? `?${q}` : ''));
  }
  const seed = seedParam || snap?.seed || Math.floor(Math.random() * 1e9);
  const game = new Game(seed, snap ?? undefined);

  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const camera = new Camera(game.world.width * TILE, game.world.height * TILE);
  const renderer = new Renderer(canvas, game, camera);
  renderer.overlay.showFps = debug;

  const save = async () => {
    if (game.gameOver) await clearSave();
    else await writeSave(game.snapshot());
  };
  const hud = new Hud(
    game,
    camera,
    {
      save,
      newGame: () => {
        void clearSave().then(() => {
          location.href = location.pathname + '?new=1';
        });
      },
    },
    () => ({ w: renderer.viewW, h: renderer.viewH }),
  );

  attachInput(canvas, camera, {
    toolActive: () => ui.tool !== null && ui.tool.kind !== 'rally',
    onDrag: (r) => {
      ui.drag = r;
    },
    onRect: (r) => hud.toast(applyTool(game, ui.tool!, r)),
    onTap: (tx, ty) => {
      if (ui.tool?.kind === 'rally') hud.toast(applyTool(game, ui.tool, { x0: tx, y0: ty, x1: tx, y1: ty }));
      else hud.tap(tx, ty);
    },
  });
  const first = game.colonists[0];
  if (first) camera.centerOn(first.x, first.y, renderer.viewW, renderer.viewH);

  window.addEventListener('resize', () => renderer.resize());
  window.addEventListener('orientationchange', () => renderer.resize());
  setInterval(() => void save(), 20000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void save();
  });

  if (!snap) {
    hud.openHelp();
  }

  let last = performance.now();
  let acc = 0;
  const frame = (now: number): void => {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    if (game.speed > 0) {
      acc += dt * TICKS_PER_SECOND * game.speed;
      let n = 0;
      while (acc >= 1 && n < 30) {
        game.step();
        acc -= 1;
        n++;
      }
      if (acc >= 1) acc = 0;
    }
    renderer.overlay.rect = ui.drag;
    renderer.overlay.selected = ui.selected;
    hud.update(now);
    renderer.draw(acc);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  if (debug) {
    (window as unknown as Record<string, unknown>).__colony = {
      game,
      camera,
      ui,
      hud,
      advance(ticks: number) {
        for (let i = 0; i < ticks; i++) game.step();
      },
    };
  }

  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

void boot();

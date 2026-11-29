import { playFx, setAudioState, unlockSound } from './ui/audio';
import { settings } from './ui/settings';
import { startVillageSiege } from './sim/siege';
import { TILE } from './art/sprites';
import { seasonOf } from './sim/common';
import * as art from './art/sprites';
import * as magic from './sim/magic';
import { SURFACE_W } from './sim/world';

import { ITEMS, STRUCTS } from './data/defs';
import { Camera } from './render/camera';
import { Renderer } from './render/renderer';
import { Game, ticksPerSecond } from './sim/game';
import { clearSave, loadSave, writeSave } from './storage';
import { Hud } from './ui/hud';
import { attachInput } from './ui/input';
import { applyTool, ui } from './ui/state';

const FLASH: Record<string, string> = {
  chop: '#ff6a6a',
  mine: '#ffe060',
  fish: '#6ebeff',
  cancel: '#ffffff',
  build: '#9ec8ff',
  'zone-stock': '#ff9a3c',
  'zone-farm': '#7dd87d',
  'zone-erase': '#ffffff',
};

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
  const camera = new Camera(game.world.width, game.world.height, SURFACE_W);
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
      ping: (tx, ty, color) => renderer.effects.ping(tx, ty, color),
      newGame: () => {
        void clearSave().then(() => {
          location.href = location.pathname + '?new=1';
        });
      },
    },
    () => ({ w: renderer.viewW, h: renderer.viewH }),
  );

  attachInput(canvas, camera, {
    toolActive: () => ui.tool !== null && ui.tool.kind !== 'rally' && ui.tool.kind !== 'patrol',
    onDrag: (r) => {
      ui.drag = r;
    },
    onRect: (r) => {
      const tool = ui.tool!;
      hud.toast(applyTool(game, tool, r));
      renderer.effects.flashRect(r, FLASH[tool.kind === 'zone' ? `zone-${tool.what}` : tool.kind] ?? '#ffffff');
    },
    onTap: (tx, ty) => {
      if (ui.tool?.kind === 'rally' || ui.tool?.kind === 'patrol') {
        hud.toast(applyTool(game, ui.tool, { x0: tx, y0: ty, x1: tx, y1: ty }));
        renderer.effects.ping(tx, ty, ui.tool.kind === 'rally' ? '#ff4fa8' : '#4fd0ff');
      } else hud.tap(tx, ty);
    },
  });
  const first = game.colonists[0];
  if (first) camera.centerOn(first.x, first.y, renderer.viewW, renderer.viewH);

  document.addEventListener('pointerdown', () => unlockSound(), { once: true });
  // Mantém a tela acesa enquanto joga (celulares apagam a tela e o jogo parece travar).
  let wake: { release(): Promise<void> } | null = null;
  const keepAwake = async (): Promise<void> => {
    try {
      const nav = navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } };
      if (!document.hidden && nav.wakeLock && !wake) {
        wake = await nav.wakeLock.request('screen');
        (wake as unknown as EventTarget).addEventListener('release', () => (wake = null));
      }
    } catch {
      wake = null;
    }
  };
  document.addEventListener('pointerdown', () => void keepAwake(), { once: true });
  document.addEventListener('visibilitychange', () => void keepAwake());
  // Atalhos (desktop): espaço pausa, 1/2/3 escolhem a velocidade (1x, 2x, 4x).
  window.addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
    if (e.key === 'Escape') {
      if (hud.escape()) e.preventDefault();
    } else if (e.code === 'Space') {
      game.speed = game.speed === 0 ? 1 : 0;
      e.preventDefault();
    } else if (e.key >= '1' && e.key <= '3') game.speed = Number(e.key);
    else if (e.key === 'r' || e.key === 'R') hud.rotateTool();
    else if (e.key === 'v' || e.key === 'V') hud.openVillages();
    else if (e.key === 'l' || e.key === 'L') hud.openLetters();
  });
  window.addEventListener('resize', () => renderer.resize());
  window.addEventListener('orientationchange', () => renderer.resize());
  // Autosave com intervalo configurável (0 = só ao sair/ocultar a aba).
  let lastSave = performance.now();
  setInterval(() => {
    const sec = settings.autosave;
    if (sec > 0 && performance.now() - lastSave >= sec * 1000) {
      lastSave = performance.now();
      void save();
    }
  }, 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void save();
  });

  if (!snap) {
    hud.openHelp();
  }

  let last = performance.now();
  let acc = 0;
  let lastAudio = 0;
  const audioTick = (now: number): void => {
    // Efeitos sonoros a partir dos eventos da simulação (antes do renderer limpar a fila).
    const cx = (camera.x + renderer.viewW / camera.zoom / 2) / TILE;
    const cy = (camera.y + renderer.viewH / camera.zoom / 2) / TILE;
    game.viewer = camera.layer === 'cave' ? null : { x: cx, y: cy };
    playFx(game.fx, { x: cx, y: cy, cave: camera.layer === 'cave' });
    if (now - lastAudio < 500) return;
    lastAudio = now;
    setAudioState({
      raid: game.raid?.phase === 'active' || (!!game.raid?.village && game.raid.phase === 'warning'),
      cave: camera.layer === 'cave',
      night: game.isNightNow(),
      season: seasonOf(game.tick),
      weather: game.weather,
    });
  };
  const frame = (now: number): void => {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    if (game.speed > 0 && !(settings.pauseOnModal && hud.modalOpen())) {
      acc += dt * ticksPerSecond(game.speed);
      let n = 0;
      while (acc >= 1 && n < 30) {
        game.step();
        acc -= 1;
        n++;
      }
      if (acc >= 1) acc = 0;
    }
    renderer.overlay.rect = ui.drag;
    renderer.overlay.sel = ui.sel;
    renderer.overlay.tool = ui.tool?.kind ?? null;
    renderer.overlay.build = ui.tool?.kind === 'build' ? { kind: ui.tool.struct, rot: ui.tool.rot ?? 0 } : null;
    hud.update(now);
    audioTick(now);
    renderer.draw(acc, dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  if (debug) {
    (window as unknown as Record<string, unknown>).__art = art;
    (window as unknown as Record<string, unknown>).__magic = magic;
    (window as unknown as Record<string, unknown>).__items = ITEMS;
    (window as unknown as Record<string, unknown>).__structs = STRUCTS;
    (window as unknown as Record<string, unknown>).__colony = {
      game,
      camera,
      ui,
      hud,
      siege(id: number) {
        const v = game.villages[id - 1];
        if (v) startVillageSiege(game, v, 1);
      },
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

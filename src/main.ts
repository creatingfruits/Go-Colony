import { TILE } from './art/sprites';
import { Camera } from './render/camera';
import { Renderer } from './render/renderer';
import { Game, TICKS_PER_SECOND } from './sim/game';
import { attachInput } from './ui/input';
import { setupHud } from './ui/hud';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 920;
const debug = params.has('debug');

const game = new Game(seed);
const canvas = document.getElementById('game') as HTMLCanvasElement;
const camera = new Camera(game.world.width * TILE, game.world.height * TILE);
const renderer = new Renderer(canvas, game, camera);
renderer.showFps = debug;
const hud = setupHud(game);
attachInput(canvas, camera);

const first = game.colonists[0];
camera.centerOn(first.x, first.y, renderer.viewW, renderer.viewH);

window.addEventListener('resize', () => renderer.resize());
window.addEventListener('orientationchange', () => renderer.resize());

let last = performance.now();
let acc = 0;
function frame(now: number): void {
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
  hud.update();
  renderer.draw(acc);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

if (debug) {
  (window as unknown as Record<string, unknown>).__colony = {
    game,
    camera,
    advance(ticks: number) {
      for (let i = 0; i < ticks; i++) game.step();
    },
  };
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

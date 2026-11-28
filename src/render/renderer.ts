import { buildTerrain, colonistSprite, TILE, treeSprite } from '../art/sprites';
import { MOVE_TICKS, type Game } from '../sim/game';
import type { Camera } from './camera';

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private terrain: HTMLCanvasElement;
  private dpr = 1;
  viewW = 0;
  viewH = 0;
  showFps = false;
  private fps = 0;
  private frames = 0;
  private fpsT = performance.now();

  constructor(
    private canvas: HTMLCanvasElement,
    private game: Game,
    private camera: Camera,
  ) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.terrain = buildTerrain(game.world);
    this.resize();
  }

  resize(): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
    this.camera.clamp(this.viewW, this.viewH);
  }

  /** alpha: fração do tick atual (0..1) para suavizar o movimento. */
  draw(alpha: number): void {
    const { ctx, camera, game, dpr } = this;
    this.camera.clamp(this.viewW, this.viewH);
    const scale = camera.zoom * dpr;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#1c1a1f';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(scale, 0, 0, scale, -camera.x * scale, -camera.y * scale);
    ctx.drawImage(this.terrain, 0, 0);

    const world = game.world;
    const x0 = Math.max(0, Math.floor(camera.x / TILE) - 1);
    const y0 = Math.max(0, Math.floor(camera.y / TILE) - 1);
    const x1 = Math.min(world.width - 1, Math.ceil((camera.x + this.viewW / camera.zoom) / TILE));
    const y1 = Math.min(world.height - 1, Math.ceil((camera.y + this.viewH / camera.zoom) / TILE) + 1);

    const tree = treeSprite();
    const labels: Array<[string, number, number]> = [];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (world.trees[world.index(x, y)]) ctx.drawImage(tree, x * TILE, y * TILE - 8);
      }
      for (const c of game.colonists) {
        if (c.y !== y) continue;
        const t = c.t < 1 && game.speed > 0 ? Math.min(1, c.t + alpha / MOVE_TICKS) : c.t;
        const px = (c.fx + (c.x - c.fx) * t) * TILE;
        const py = (c.fy + (c.y - c.fy) * t) * TILE;
        ctx.drawImage(colonistSprite(c.hair, c.cloth), px, py);
        labels.push([c.name, px + TILE / 2, py]);
      }
    }

    // Texto em espaço de tela, para ficar nítido em qualquer zoom.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = `bold ${Math.round(11 * dpr)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3 * dpr;
    ctx.strokeStyle = '#1c1a1f';
    ctx.fillStyle = '#7dff9a';
    for (const [name, wx, wy] of labels) {
      const sx = (wx - camera.x) * scale;
      const sy = (wy - camera.y) * scale - 3 * dpr;
      ctx.strokeText(name, sx, sy);
      ctx.fillText(name, sx, sy);
    }

    this.frames++;
    const now = performance.now();
    if (now - this.fpsT >= 500) {
      this.fps = Math.round((this.frames * 1000) / (now - this.fpsT));
      this.frames = 0;
      this.fpsT = now;
    }
    if (this.showFps) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff';
      ctx.fillText(`${this.fps} fps`, 8 * dpr, 70 * dpr);
    }
  }
}

import { CROPS, type ItemType } from '../data/defs';
import {
  colonistSprite,
  cropSprite,
  enemySprite,
  itemSprite,
  structSprite,
  Terrain,
  TILE,
  treeSprite,
} from '../art/sprites';
import { MOVE_TICKS, seasonOf, type Game, type Rect } from '../sim/game';
import type { Camera } from './camera';

export interface Overlay {
  /** Retângulo sendo arrastado com uma ferramenta. */
  rect: Rect | null;
  selected: number | null;
  showFps: boolean;
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private terrain: Terrain;
  private dpr = 1;
  viewW = 0;
  viewH = 0;
  overlay: Overlay = { rect: null, selected: null, showFps: false };
  private fps = 0;
  private frames = 0;
  private fpsT = performance.now();

  constructor(
    private canvas: HTMLCanvasElement,
    private game: Game,
    private camera: Camera,
  ) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.terrain = new Terrain(game.world);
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
    const world = game.world;
    for (const i of game.changed) this.terrain.redraw(i % world.width, Math.floor(i / world.width));
    game.changed.length = 0;
    camera.clamp(this.viewW, this.viewH);
    const scale = camera.zoom * dpr;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#1c1a1f';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(scale, 0, 0, scale, -camera.x * scale, -camera.y * scale);
    ctx.drawImage(this.terrain.canvas, 0, 0);

    const x0 = Math.max(0, Math.floor(camera.x / TILE) - 1);
    const y0 = Math.max(0, Math.floor(camera.y / TILE) - 1);
    const x1 = Math.min(world.width - 1, Math.ceil((camera.x + this.viewW / camera.zoom) / TILE));
    const y1 = Math.min(world.height - 1, Math.ceil((camera.y + this.viewH / camera.zoom) / TILE) + 1);

    // Camada 1: zonas, plantações, estruturas, itens.
    const counts: Array<[string, number, number]> = [];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = world.index(x, y);
        const z = world.zone[i];
        if (z === 1) {
          ctx.fillStyle = 'rgba(255,150,60,0.22)';
          ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
        } else if (z === 2) {
          ctx.fillStyle = 'rgba(70,40,20,0.35)';
          ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
          ctx.fillStyle = 'rgba(40,20,10,0.35)';
          for (let ry = 3; ry < TILE; ry += 5) ctx.fillRect(x * TILE, y * TILE + ry, TILE, 1);
          const cr = world.crop[i];
          if (cr > 0) {
            const frac = world.growth[i] / CROPS[cr].grow;
            ctx.drawImage(cropSprite(cr, Math.min(3, Math.floor(frac * 3.999))), x * TILE, y * TILE);
          }
        }
        const s = world.structure[i];
        if (s) ctx.drawImage(structSprite(s), x * TILE, y * TILE);
        const bp = game.blueprints.get(i);
        if (bp) {
          ctx.globalAlpha = 0.5;
          ctx.drawImage(structSprite(bp.kind), x * TILE, y * TILE);
          ctx.globalAlpha = 1;
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 1 / camera.zoom;
          ctx.strokeRect(x * TILE + 0.5, y * TILE + 0.5, TILE - 1, TILE - 1);
        }
        const it = game.items.get(i);
        if (it) {
          ctx.drawImage(itemSprite(it.type), x * TILE, y * TILE);
          if (it.count > 1) counts.push([String(it.count), x * TILE + TILE - 1, y * TILE + TILE - 1]);
        }
        const d = world.designation[i];
        if (d) {
          ctx.strokeStyle = d === 1 ? '#ff5050' : '#ffe060';
          ctx.lineWidth = 1.5 / camera.zoom;
          ctx.strokeRect(x * TILE + 1, y * TILE + 1, TILE - 2, TILE - 2);
        }
      }
    }

    // Camada 2: árvores e criaturas ordenadas por linha.
    const tree = treeSprite();
    const labels: Array<[string, number, number]> = [];
    const bars: Array<[number, number, number]> = [];
    const zzz: Array<[number, number]> = [];
    const carried: Array<[ItemType, number, number]> = [];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (world.trees[world.index(x, y)]) ctx.drawImage(tree, x * TILE, y * TILE - 8);
      }
      for (const e of game.enemies) {
        if (e.y !== y) continue;
        const t = e.t < 1 && game.speed > 0 ? Math.min(1, e.t + alpha / (MOVE_TICKS + 1)) : e.t;
        const px = (e.fx + (e.x - e.fx) * t) * TILE;
        const py = (e.fy + (e.y - e.fy) * t) * TILE;
        ctx.drawImage(enemySprite(), px, py);
        bars.push([px, py, e.hp / 25]);
      }
      for (const c of game.colonists) {
        if (c.y !== y) continue;
        const t = c.t < 1 && game.speed > 0 ? Math.min(1, c.t + alpha / MOVE_TICKS) : c.t;
        const px = (c.fx + (c.x - c.fx) * t) * TILE;
        const py = (c.fy + (c.y - c.fy) * t) * TILE;
        ctx.drawImage(colonistSprite(c.hair, c.cloth), px, py);
        labels.push([c.name, px + TILE / 2, py]);
        if (c.hp < 100) bars.push([px, py, c.hp / 100]);
        if (c.sleeping) zzz.push([px + TILE, py]);
        if (c.carrying) carried.push([c.carrying.type, px + 4, py - 6]);
        if (this.overlay.selected === c.id) {
          ctx.strokeStyle = '#7dff9a';
          ctx.lineWidth = 1.5 / camera.zoom;
          ctx.strokeRect(px + 1, py + 1, TILE - 2, TILE - 2);
        }
      }
    }
    for (const [type, px, py] of carried) ctx.drawImage(itemSprite(type), 0, 0, TILE, TILE, px, py, 8, 8);

    // Ponto de encontro do esquadrão e retângulo da ferramenta.
    const rally = game.squad.rally;
    if (rally) {
      ctx.strokeStyle = game.squad.drafted ? '#ff4fa8' : 'rgba(255,79,168,0.5)';
      ctx.lineWidth = 2 / camera.zoom;
      ctx.strokeRect(rally.x * TILE + 1, rally.y * TILE + 1, TILE - 2, TILE - 2);
    }
    const r = this.overlay.rect;
    if (r) {
      const rx = Math.min(r.x0, r.x1);
      const ry = Math.min(r.y0, r.y1);
      const rw = Math.abs(r.x1 - r.x0) + 1;
      const rh = Math.abs(r.y1 - r.y0) + 1;
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fillRect(rx * TILE, ry * TILE, rw * TILE, rh * TILE);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2 / camera.zoom;
      ctx.strokeRect(rx * TILE, ry * TILE, rw * TILE, rh * TILE);
    }

    // Tom da estação.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const season = seasonOf(game.tick);
    const tint = ['', '', 'rgba(255,140,40,0.07)', 'rgba(190,215,255,0.16)'][season];
    if (tint) {
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }

    // Textos e barras em espaço de tela, nítidos em qualquer zoom.
    const sx = (wx: number) => (wx - camera.x) * scale;
    const sy = (wy: number) => (wy - camera.y) * scale;
    ctx.font = `bold ${Math.round(10 * dpr)}px system-ui, sans-serif`;
    ctx.textAlign = 'right';
    ctx.lineWidth = 3 * dpr;
    ctx.strokeStyle = '#1c1a1f';
    ctx.fillStyle = '#fff';
    for (const [text, wx, wy] of counts) {
      ctx.strokeText(text, sx(wx), sy(wy));
      ctx.fillText(text, sx(wx), sy(wy));
    }
    for (const [, px, py] of zzz.map((z) => ['', z[0], z[1]] as const)) {
      ctx.fillStyle = '#9ad0ff';
      ctx.textAlign = 'left';
      ctx.fillText('z', sx(px), sy(py));
    }
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.round(11 * dpr)}px system-ui, sans-serif`;
    ctx.fillStyle = '#7dff9a';
    for (const [name, wx, wy] of labels) {
      const lx = sx(wx);
      const ly = sy(wy) - 3 * dpr;
      ctx.strokeText(name, lx, ly);
      ctx.fillText(name, lx, ly);
    }
    for (const [px, py, frac] of bars) {
      const bw = TILE * scale;
      const bx = sx(px);
      const by = sy(py) - 1 * dpr;
      ctx.fillStyle = '#400';
      ctx.fillRect(bx, by, bw, 3 * dpr);
      ctx.fillStyle = frac > 0.4 ? '#4c4' : '#e44';
      ctx.fillRect(bx, by, bw * Math.max(0, frac), 3 * dpr);
    }

    this.frames++;
    const now = performance.now();
    if (now - this.fpsT >= 500) {
      this.fps = Math.round((this.frames * 1000) / (now - this.fpsT));
      this.frames = 0;
      this.fpsT = now;
    }
    if (this.overlay.showFps) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff';
      ctx.fillText(`${this.fps} fps`, 8 * dpr, 70 * dpr);
    }
  }
}

import { PAL } from '../art/palette';
import {
  colonistSprite,
  cropSprite,
  crackSprite,
  enemySprite,
  floorSprite,
  flashSprite,
  handSprite,
  itemSprite,
  structSprite,
  Terrain,
  TILE,
  treeSprite,
  type Look,
} from '../art/sprites';
import { CROPS, ITEMS, STRUCTS, type ItemType } from '../data/defs';
import { ENEMY_TYPES } from '../sim/combat';
import {
  CHOP_WORK,
  MINE_WORK,
  MOVE_TICKS,
  hourOf,
  seasonOf,
  type Colonist,
  type Game,
  type Rect,
  type TaskKind,
} from '../sim/game';
import type { Camera } from './camera';
import { Effects } from './effects';

export type Selection = { type: 'colonist'; id: number } | { type: 'enemy'; id: number } | { type: 'tile'; idx: number };

export interface Overlay {
  /** Retângulo sendo arrastado com uma ferramenta. */
  rect: Rect | null;
  sel: Selection | null;
  showFps: boolean;
}

/** Ferramenta na mão enquanto trabalha: slot do equipamento e ícone padrão sem ferramenta. */
const HAND_FOR: Partial<Record<TaskKind, { slot: 'axe' | 'pickaxe' | 'hammer' | 'hoe' | 'rod' | null; icon: string }>> = {
  chop: { slot: 'axe', icon: 'axe' },
  mine: { slot: 'pickaxe', icon: 'pickaxe' },
  build: { slot: 'hammer', icon: 'hammer' },
  sow: { slot: 'hoe', icon: 'hoe' },
  harvest: { slot: 'hoe', icon: 'hoe' },
  fish: { slot: 'rod', icon: 'rod' },
  craft: { slot: null, icon: 'hammer' },
};

const hash = (x: number, y: number): number => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Escuridão e tom quente conforme a hora do dia. */
function lighting(hour: number): { dark: number; warm: number } {
  if (hour >= 21 || hour < 5) return { dark: 0.58, warm: 0 };
  if (hour >= 18 && hour < 21) {
    const k = (hour - 18) / 3;
    return { dark: 0.58 * k * k, warm: 0.16 * Math.sin(Math.min(1, k * 1.3) * Math.PI * 0.85) };
  }
  if (hour >= 5 && hour < 7.5) {
    const k = (hour - 5) / 2.5;
    return { dark: 0.58 * (1 - k) * (1 - k), warm: 0.14 * Math.sin(k * Math.PI) };
  }
  return { dark: 0, warm: 0 };
}

export class Renderer {
  readonly effects = new Effects();
  overlay: Overlay = { rect: null, sel: null, showFps: false };
  viewW = 0;
  viewH = 0;
  private ctx: CanvasRenderingContext2D;
  private terrain: Terrain;
  private light = document.createElement('canvas');
  private lightCtx = this.light.getContext('2d')!;
  private dpr = 1;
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
    this.canvas.width = this.light.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = this.light.height = Math.round(this.viewH * this.dpr);
    this.camera.clamp(this.viewW, this.viewH);
  }

  /** alpha: fração do tick atual (0..1); dt: segundos reais desde o último frame. */
  draw(alpha: number, dt: number): void {
    const { ctx, camera, game, dpr } = this;
    const world = game.world;
    const T = performance.now() / 1000;

    for (const i of game.changed) this.terrain.redrawArea(i % world.width, Math.floor(i / world.width));
    game.changed.length = 0;
    this.effects.consume(game.fx);
    game.fx.length = 0;
    this.effects.update(dt);

    camera.clamp(this.viewW, this.viewH);
    const scale = camera.zoom * dpr;
    const sx = (wx: number) => (wx - camera.x) * scale;
    const sy = (wy: number) => (wy - camera.y) * scale;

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
    const lw = 1 / camera.zoom;

    // Árvores/pedras sendo trabalhadas agora.
    const active = new Set<number>();
    for (const c of game.colonists) {
      const t = c.task;
      if (t && t.stage === 'work' && (t.kind === 'chop' || t.kind === 'mine')) active.add(world.index(t.tx, t.ty));
    }
    const lights: Array<[number, number, number, number]> = []; // x, y (px), raio (px), força
    const counts: Array<[string, number, number]> = [];
    const notes: Array<[string, number, number]> = [];
    const progress: Array<[number, number, number]> = [];

    // Camada 1: terreno vivo, zonas, plantações, estruturas, itens, marcações.
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = world.index(x, y);
        const tile = world.tiles[i];
        const wx = x * TILE;
        const wy = y * TILE;

        if (tile === 3) {
          const h = hash(x, y);
          const a = Math.sin(T * 2 + h * 6.28);
          if (a > 0.55) {
            ctx.fillStyle = `rgba(255,255,255,${(a - 0.55) * 1.3})`;
            ctx.fillRect(wx + 2 + Math.floor(h * 10), wy + 3 + Math.floor(hash(y, x) * 10), 2, 1);
          }
        } else if (tile === 2 && world.ore[i]) {
          const a = Math.sin(T * 3 + hash(x, y) * 6.28);
          if (a > 0.7) {
            ctx.fillStyle = world.ore[i] === 2 ? `rgba(200,200,220,${(a - 0.7) * 2})` : `rgba(255,230,160,${(a - 0.7) * 3})`;
            ctx.fillRect(wx + 3 + Math.floor(hash(x, y) * 9), wy + 3 + Math.floor(hash(y, x) * 9), 1, 1);
          }
        }

        const fl = world.floor[i];
        if (fl) ctx.drawImage(floorSprite(fl), wx, wy);

        const z = world.zone[i];
        if (z) {
          ctx.fillStyle = z === 1 ? 'rgba(255,150,60,0.2)' : 'rgba(70,40,20,0.35)';
          ctx.fillRect(wx, wy, TILE, TILE);
          if (z === 2) {
            ctx.fillStyle = 'rgba(40,20,10,0.35)';
            for (let ry = 3; ry < TILE; ry += 5) ctx.fillRect(wx, wy + ry, TILE, 1);
            const cr = world.crop[i];
            if (cr > 0) {
              const frac = world.growth[i] / CROPS[cr].grow;
              ctx.drawImage(cropSprite(cr, Math.min(3, Math.floor(frac * 3.999))), wx, wy);
              if (frac >= 1) {
                const a = 0.5 + 0.5 * Math.sin(T * 4 + x);
                ctx.fillStyle = `rgba(255,240,150,${a * 0.5})`;
                ctx.fillRect(wx + 7, wy + 2, 2, 2);
              }
            }
          }
          ctx.strokeStyle = z === 1 ? 'rgba(255,170,80,0.85)' : 'rgba(120,200,110,0.8)';
          ctx.lineWidth = lw * 1.2;
          ctx.beginPath();
          if (world.zone[world.index(x, Math.max(0, y - 1))] !== z || y === 0) (ctx.moveTo(wx, wy + 0.3), ctx.lineTo(wx + TILE, wy + 0.3));
          if (y === world.height - 1 || world.zone[world.index(x, Math.min(world.height - 1, y + 1))] !== z) (ctx.moveTo(wx, wy + TILE - 0.3), ctx.lineTo(wx + TILE, wy + TILE - 0.3));
          if (x === 0 || world.zone[world.index(x - 1, y)] !== z) (ctx.moveTo(wx + 0.3, wy), ctx.lineTo(wx + 0.3, wy + TILE));
          if (x === world.width - 1 || world.zone[world.index(x + 1, y)] !== z) (ctx.moveTo(wx + TILE - 0.3, wy), ctx.lineTo(wx + TILE - 0.3, wy + TILE));
          ctx.stroke();
        }

        const s = world.structure[i];
        if (s) {
          const def = STRUCTS[s];
          ctx.drawImage(structSprite(s), wx, wy);
          const hp = game.structHp.get(i);
          if (hp !== undefined && hp < def.hp * 0.7) {
            ctx.drawImage(crackSprite(hp < def.hp * 0.35 ? 3 : 2), wx, wy);
          }
          if (def.light) {
            const flick = 1 + 0.08 * Math.sin(T * 9 + i);
            lights.push([wx + 8, wy + 8, def.light * TILE * flick, def.station ? 0.9 : 0.8]);
            if (def.warm || def.key === 'torch' || def.key === 'furnace' || def.key === 'smithy') {
              const f = 0.5 + 0.5 * Math.sin(T * 11 + i);
              ctx.fillStyle = `rgba(255,${180 + f * 60},60,${0.45 + f * 0.4})`;
              ctx.fillRect(wx + (def.key === 'torch' ? 7 : 6), wy + (def.key === 'torch' ? 3 : 9), def.key === 'torch' ? 2 : 4, def.key === 'torch' ? 2 : 3);
              if (Math.random() < 0.04) this.effects.consume([{ k: 'hit', x: x + 0.5, y: y + 0.4, mat: 'smelt' }]);
            }
          }
        }

        const bp = game.blueprints.get(i);
        if (bp) this.drawBlueprint(bp, x, y, T, notes, lw);

        const it = game.items.get(i);
        if (it) {
          ctx.fillStyle = 'rgba(0,0,0,0.2)';
          ctx.beginPath();
          ctx.ellipse(wx + 8, wy + 13, 5, 2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.drawImage(itemSprite(it.type), wx, wy);
          if (it.count > 1) counts.push([String(it.count), wx + TILE - 1, wy + TILE - 1]);
        }

        const d = world.designation[i];
        if (d) {
          const pulse = 0.55 + 0.45 * Math.sin(T * 5 + x + y);
          ctx.strokeStyle = d === 1 ? `rgba(255,90,90,${pulse})` : d === 3 ? `rgba(110,190,255,${pulse})` : `rgba(255,224,96,${pulse})`;
          ctx.lineWidth = lw * 1.6;
          const L = 4;
          ctx.beginPath();
          for (const [cx, cy, dx, dy] of [
            [wx + 1, wy + 1, 1, 1],
            [wx + TILE - 1, wy + 1, -1, 1],
            [wx + 1, wy + TILE - 1, 1, -1],
            [wx + TILE - 1, wy + TILE - 1, -1, -1],
          ] as const) {
            ctx.moveTo(cx + dx * L, cy);
            ctx.lineTo(cx, cy);
            ctx.lineTo(cx, cy + dy * L);
          }
          ctx.stroke();
          const total = d === 1 ? CHOP_WORK : MINE_WORK;
          if (d === 3) continue;
          const done = game.workDone.get(i) ?? 0;
          if (done > 0) {
            const f = Math.min(1, done / total);
            if (d === 2) ctx.drawImage(crackSprite(f < 0.33 ? 1 : f < 0.66 ? 2 : 3), wx, wy);
            progress.push([wx + 2, wy + (d === 1 ? -11 : 1), f]);
          }
        }
      }
    }

    // Camada 2: árvores e criaturas ordenadas por linha.
    const tree = treeSprite();
    const labels: Array<[string, number, number]> = [];
    const hpBars: Array<[number, number, number]> = [];
    const bubbles: Array<[string, number, number]> = [];
    const zzz: Array<[number, number]> = [];
    const carried: Array<[ItemType, number, number]> = [];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = world.index(x, y);
        if (!world.trees[i]) continue;
        const wx = x * TILE;
        const wy = y * TILE - 8;
        const working = active.has(i);
        const f = Math.min(1, (game.workDone.get(i) ?? 0) / CHOP_WORK);
        const shake = working ? Math.sin(T * 46) * (0.5 + f) : 0;
        const sway = Math.sin(T * 1.4 + x * 0.7 + y * 0.3) * 0.5 + shake;
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath();
        ctx.ellipse(wx + 8 + shake, wy + 22, 7, 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.drawImage(tree, 0, 12, TILE, 12, wx + shake, wy + 12, TILE, 12);
        ctx.drawImage(tree, 0, 0, TILE, 12, wx + sway, wy, TILE, 12);
        if (f > 0.15) {
          ctx.fillStyle = PAL.woodLight;
          ctx.fillRect(wx + 7 + shake, wy + 20, 2, 1);
        }
        if (f > 0.45) {
          ctx.fillStyle = PAL.outline;
          ctx.fillRect(wx + 7 + shake, wy + 19, 1, 2);
        }
        if (f > 0.75) {
          ctx.fillStyle = PAL.woodLight;
          ctx.fillRect(wx + 8 + shake, wy + 21, 1, 1);
        }
      }
      for (const e of game.enemies) {
        if (e.y !== y) continue;
        const t = e.t < 1 && game.speed > 0 ? Math.min(1, e.t + alpha / ENEMY_TYPES[e.kind].move) : e.t;
        const ex = (e.fx + (e.x - e.fx) * t) * TILE;
        const ey = (e.fy + (e.y - e.fy) * t) * TILE;
        const frame = e.t < 1 ? ((e.x + e.y) & 1 ? (t < 0.5 ? 1 : 2) : t < 0.5 ? 2 : 1) : 0;
        let spr = enemySprite(e.kind, frame);
        if (game.tick - e.flash < 6) spr = flashSprite(spr);
        this.drawBody(spr, ex, ey - (e.t < 1 ? Math.abs(Math.sin(t * Math.PI)) : 0), e.facing, false, e.kind === 'brute' ? 1.18 : 1);
        hpBars.push([ex, ey, e.hp / e.maxHp]);
        if (e.kind === 'archer' && e.cd > 0) {
          ctx.drawImage(handSprite('bow', PAL.woodLight), ex + (e.facing > 0 ? 9 : -2), ey + 4);
        }
        if (this.overlay.sel?.type === 'enemy' && this.overlay.sel.id === e.id) this.ring(ex + 8, ey + 14, '#ff5a5a', T);
      }
      for (const c of game.colonists) {
        if (c.y !== y) continue;
        this.drawColonist(c, alpha, T, labels, hpBars, bubbles, zzz, carried, lights);
      }
    }
    for (const [type, cx, cy] of carried) ctx.drawImage(itemSprite(type), 0, 0, TILE, TILE, cx, cy, 8, 8);

    for (const [bx, by, f] of progress) this.bar(bx, by, TILE - 4, f, '#ffd23f');
    this.effects.drawWorld(ctx, camera.zoom);

    // Seleção, caminho do colono selecionado, ponto do esquadrão e retângulo da ferramenta.
    this.drawSelection(T, lw);
    const rally = game.squad.rally;
    if (rally) {
      ctx.strokeStyle = game.squad.drafted ? '#ff4fa8' : 'rgba(255,79,168,0.5)';
      ctx.lineWidth = 2 * lw;
      ctx.strokeRect(rally.x * TILE + 1, rally.y * TILE + 1, TILE - 2, TILE - 2);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fillRect(rally.x * TILE + 7, rally.y * TILE + 2, 1, 8);
      ctx.fillRect(rally.x * TILE + 8, rally.y * TILE + 2, 5, 3);
    }
    const r = this.overlay.rect;
    if (r) {
      const rx = Math.min(r.x0, r.x1);
      const ry = Math.min(r.y0, r.y1);
      const rw = Math.abs(r.x1 - r.x0) + 1;
      const rh = Math.abs(r.y1 - r.y0) + 1;
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(rx * TILE, ry * TILE, rw * TILE, rh * TILE);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2 * lw;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(rx * TILE, ry * TILE, rw * TILE, rh * TILE);
      ctx.setLineDash([]);
      notes.push([`${rw}×${rh}`, (rx + rw / 2) * TILE, ry * TILE - 2]);
    }

    // ----- espaço de tela
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.drawLighting(hourOf(game.tick), lights, scale, camera, T);
    const tint = ['', '', 'rgba(255,140,40,0.07)', 'rgba(190,215,255,0.16)'][seasonOf(game.tick)];
    if (tint) {
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }

    ctx.font = `bold ${Math.round(10 * dpr)}px system-ui, sans-serif`;
    ctx.textAlign = 'right';
    ctx.lineWidth = 3 * dpr;
    ctx.strokeStyle = '#1c1a1f';
    ctx.fillStyle = '#fff';
    for (const [text, wx, wy] of counts) {
      ctx.strokeText(text, sx(wx), sy(wy));
      ctx.fillText(text, sx(wx), sy(wy));
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9a8';
    for (const [text, wx, wy] of notes) {
      ctx.strokeText(text, sx(wx), sy(wy));
      ctx.fillText(text, sx(wx), sy(wy));
    }
    for (const [, zx, zy] of zzz.map((z) => ['', z[0], z[1]] as const)) {
      const k = (T * 1.5 + zx) % 1;
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = '#9ad0ff';
      ctx.font = `bold ${Math.round((8 + k * 5) * dpr)}px system-ui, sans-serif`;
      ctx.fillText('z', sx(zx) + k * 6 * dpr, sy(zy) - k * 12 * dpr);
    }
    ctx.globalAlpha = 1;
    ctx.font = `bold ${Math.round(11 * dpr)}px system-ui, sans-serif`;
    ctx.fillStyle = '#7dff9a';
    for (const [name, wx, wy] of labels) {
      ctx.strokeText(name, sx(wx), sy(wy) - 3 * dpr);
      ctx.fillText(name, sx(wx), sy(wy) - 3 * dpr);
    }
    for (const [hx, hy, frac] of hpBars) {
      const bw = TILE * scale;
      const by = sy(hy) - 1 * dpr;
      ctx.fillStyle = '#400';
      ctx.fillRect(sx(hx), by, bw, 3 * dpr);
      ctx.fillStyle = frac > 0.4 ? '#4c4' : '#e44';
      ctx.fillRect(sx(hx), by, bw * Math.max(0, frac), 3 * dpr);
    }
    for (const [emoji, wx, wy] of bubbles) this.drawBubble(emoji, sx(wx), sy(wy) - 15 * dpr);
    this.effects.drawFloaters(ctx, (wx, wy) => [sx(wx), sy(wy)], dpr);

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

  // ------------------------------------------------------------ auxiliares

  private bar(x: number, y: number, w: number, frac: number, color: string): void {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(x - 0.5, y - 0.5, w + 1, 3);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), 2);
  }

  private ring(x: number, y: number, color: string, T: number): void {
    const { ctx } = this;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5 / this.camera.zoom;
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(T * 6);
    ctx.beginPath();
    ctx.ellipse(x, y, 8, 3.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private drawBlueprint(
    bp: { kind: number; work: number; total: number; need: Partial<Record<ItemType, number>>; have: Partial<Record<ItemType, number>> },
    x: number,
    y: number,
    T: number,
    notes: Array<[string, number, number]>,
    lw: number,
  ): void {
    const { ctx } = this;
    const wx = x * TILE;
    const wy = y * TILE;
    const isFloor = bp.kind >= 100;
    const spr = isFloor ? floorSprite(bp.kind - 100) : structSprite(bp.kind);
    const types = Object.keys(bp.need) as ItemType[];
    const ready = types.every((t) => (bp.have[t] ?? 0) >= (bp.need[t] ?? 0));
    const needTotal = types.reduce((s, t) => s + (bp.need[t] ?? 0), 0);
    const haveTotal = types.reduce((s, t) => s + Math.min(bp.have[t] ?? 0, bp.need[t] ?? 0), 0);
    ctx.globalAlpha = 0.35;
    ctx.drawImage(spr, wx, wy);
    ctx.globalAlpha = 1;
    if (ready) {
      const p = Math.max(0, Math.min(1, 1 - bp.work / bp.total));
      const h = Math.floor(TILE * p);
      if (h > 0) ctx.drawImage(spr, 0, TILE - h, TILE, h, wx, wy + TILE - h, TILE, h);
      this.bar(wx + 2, wy - 3, TILE - 4, p, '#7dff9a');
    } else {
      this.bar(wx + 2, wy - 3, TILE - 4, haveTotal / needTotal, '#6fb7ff');
      notes.push([`${haveTotal}/${needTotal}`, wx + 8, wy - 5]);
    }
    // Andaime tracejado pulsante.
    ctx.strokeStyle = ready ? '#ffe27a' : '#9ec8ff';
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(T * 4 + x);
    ctx.lineWidth = lw * 1.4;
    ctx.setLineDash([3, 2]);
    ctx.strokeRect(wx + 0.5, wy + 0.5, TILE - 1, TILE - 1);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    if (!ready) {
      const t0 = types.find((t) => (bp.have[t] ?? 0) < (bp.need[t] ?? 0));
      if (t0) {
        ctx.globalAlpha = 0.9;
        ctx.drawImage(itemSprite(t0), 0, 0, TILE, TILE, wx + 4, wy + 4, 8, 8);
        ctx.globalAlpha = 1;
      }
    }
  }

  /** Corpo (colonista ou invasor) com sombra, espelhado conforme a direção. */
  private drawBody(spr: HTMLCanvasElement, px: number, py: number, facing: 1 | -1, lying: boolean, scale = 1): void {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(px + 8, py + 14.5, lying ? 7 : 5, 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    if (lying) {
      ctx.translate(px + 8, py + 14);
      ctx.rotate(-Math.PI / 2);
      ctx.drawImage(spr, -8, -14);
    } else {
      ctx.translate(px + 8, py + 16);
      if (facing < 0) ctx.scale(-1, 1);
      ctx.scale(scale, scale);
      ctx.drawImage(spr, -8, -16);
    }
    ctx.restore();
  }

  private drawColonist(
    c: Colonist,
    alpha: number,
    T: number,
    labels: Array<[string, number, number]>,
    hpBars: Array<[number, number, number]>,
    bubbles: Array<[string, number, number]>,
    zzz: Array<[number, number]>,
    carried: Array<[ItemType, number, number]>,
    lights: Array<[number, number, number, number]>,
  ): void {
    const { ctx, game } = this;
    const t = c.t < 1 && game.speed > 0 ? Math.min(1, c.t + (alpha * c.stepSpeed) / MOVE_TICKS) : c.t;
    const px = (c.fx + (c.x - c.fx) * t) * TILE;
    let py = (c.fy + (c.y - c.fy) * t) * TILE;
    const moving = c.t < 1;
    const task = c.task;
    const handDef = task && task.stage === 'work' ? HAND_FOR[task.kind] : undefined;
    const working = !!handDef;
    if (moving) py -= Math.abs(Math.sin(t * Math.PI)) * 1.2;
    else if (working) py += Math.sin(T * 14 + c.id) * 0.35;
    const frame = moving ? ((c.x + c.y) & 1 ? (t < 0.5 ? 1 : 2) : t < 0.5 ? 2 : 1) : 0;
    let spr = colonistSprite(this.lookOf(c), frame);
    if (game.tick - c.flash < 6) spr = flashSprite(spr);

    this.drawBody(spr, px, py, c.facing, c.sleeping);

    // Ferramenta ou arma na mão: balança durante o trabalho e o combate.
    let handIcon: string | null = null;
    let handColor: string = PAL.stoneLight;
    if (c.fighting && !moving) {
      const wp = c.equip.weapon;
      handIcon = wp ? ITEMS[wp.type].icon : 'club';
      handColor = wp ? (ITEMS[wp.type].color ?? PAL.stoneLight) : PAL.skin;
    } else if (handDef) {
      const g = handDef.slot ? c.equip[handDef.slot] : undefined;
      handIcon = g ? ITEMS[g.type].icon : handDef.icon;
      handColor = g ? (ITEMS[g.type].color ?? PAL.stoneLight) : PAL.woodLight;
    }
    if (handIcon && !c.sleeping) {
      const swing = Math.sin(T * 12 + c.id * 1.3);
      ctx.save();
      ctx.translate(px + 8, py);
      if (c.facing < 0) ctx.scale(-1, 1);
      ctx.translate(6, 9);
      ctx.rotate(0.35 + swing * (handIcon === 'bow' || handIcon === 'rod' ? 0.25 : 0.9));
      ctx.drawImage(handSprite(handIcon, handColor), -4, -7);
      ctx.restore();
    }

    if (c.carrying) carried.push([c.carrying.type, px + 4, py - 5]);
    labels.push([c.name, px + TILE / 2, py]);
    if (c.hp < 100) hpBars.push([px, py, c.hp / 100]);
    if (c.sleeping) zzz.push([px + TILE, py]);
    if (c.bubble && c.bubble.until > game.tick) bubbles.push([c.bubble.text, px + TILE / 2, py]);
    if (this.overlay.sel?.type === 'colonist' && this.overlay.sel.id === c.id) this.ring(px + 8, py + 14, '#7dff9a', T);
    lights.push([px + 8, py + 8, 2.6 * TILE, 0.5]);
  }

  /** Aparência: armadura, elmo, escudo e roupa aparecem no sprite. */
  private lookOf(c: Colonist): Look {
    const look: Look = { hair: c.hair, cloth: c.cloth };
    const body = c.equip.body;
    const cl = c.equip.clothes;
    if (body) look.torso = ITEMS[body.type].color;
    else if (cl) look.torso = cl.type === 'tunic' ? undefined : ITEMS[cl.type].color;
    else look.bare = true;
    if (c.equip.head) look.helmet = ITEMS[c.equip.head.type].color;
    if (c.equip.shield) look.shield = ITEMS[c.equip.shield.type].color;
    return look;
  }

  private drawSelection(T: number, lw: number): void {
    const { ctx, game } = this;
    const sel = this.overlay.sel;
    if (!sel) return;
    const pulse = 0.6 + 0.4 * Math.sin(T * 6);
    if (sel.type === 'tile') {
      const w = game.world;
      const x = (sel.idx % w.width) * TILE;
      const y = Math.floor(sel.idx / w.width) * TILE;
      ctx.strokeStyle = `rgba(255,255,255,${pulse})`;
      ctx.lineWidth = 2 * lw;
      ctx.strokeRect(x - 0.5, y - 0.5, TILE + 1, TILE + 1);
    } else if (sel.type === 'colonist') {
      const c = game.colonists.find((k) => k.id === sel.id);
      if (!c) return;
      const w = game.world;
      ctx.strokeStyle = 'rgba(125,255,154,0.8)';
      ctx.lineWidth = 1.2 * lw;
      ctx.setLineDash([3, 3]);
      ctx.lineDashOffset = -T * 8;
      ctx.beginPath();
      ctx.moveTo(c.x * TILE + 8, c.y * TILE + 8);
      for (const i of c.path) ctx.lineTo((i % w.width) * TILE + 8, Math.floor(i / w.width) * TILE + 8);
      ctx.stroke();
      ctx.setLineDash([]);
      if (c.task && c.task.kind !== 'sleep' && c.task.kind !== 'guard' && c.task.kind !== 'wander') {
        const tx = c.task.tx * TILE;
        const ty = c.task.ty * TILE;
        ctx.strokeStyle = `rgba(255,226,122,${pulse})`;
        ctx.lineWidth = 1.6 * lw;
        ctx.strokeRect(tx + 1, ty + 1, TILE - 2, TILE - 2);
      }
    }
  }

  private drawBubble(text: string, x: number, y: number): void {
    const { ctx, dpr } = this;
    ctx.font = `${Math.round(13 * dpr)}px system-ui, "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    ctx.textAlign = 'center';
    const w = Math.max(22 * dpr, ctx.measureText(text).width + 10 * dpr);
    const h = 20 * dpr;
    const bx = x - w / 2;
    const by = y - h;
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.strokeStyle = 'rgba(30,25,40,0.9)';
    ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath();
    ctx.roundRect(bx, by, w, h, 8 * dpr);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 3 * dpr, by + h);
    ctx.lineTo(x, by + h + 4 * dpr);
    ctx.lineTo(x + 3 * dpr, by + h);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();
    ctx.fillStyle = '#000';
    ctx.fillText(text, x, by + h - 5 * dpr);
  }

  /** Escuridão da noite com buracos de luz (fornalhas, colonos) e brilho quente. */
  private drawLighting(
    hour: number,
    lights: Array<[number, number, number, number]>,
    scale: number,
    camera: Camera,
    T: number,
  ): void {
    const { ctx, lightCtx: lc } = this;
    const { dark, warm } = lighting(hour);
    if (warm > 0.01) {
      ctx.fillStyle = `rgba(255,140,50,${warm})`;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
    if (dark <= 0.02) return;
    lc.globalCompositeOperation = 'source-over';
    lc.clearRect(0, 0, this.light.width, this.light.height);
    lc.fillStyle = `rgba(8,14,48,${dark})`;
    lc.fillRect(0, 0, this.light.width, this.light.height);
    lc.globalCompositeOperation = 'destination-out';
    for (const [wx, wy, r, strength] of lights) {
      const x = (wx - camera.x) * scale;
      const y = (wy - camera.y) * scale;
      const rad = r * scale;
      if (x < -rad || y < -rad || x > this.light.width + rad || y > this.light.height + rad) continue;
      const g = lc.createRadialGradient(x, y, rad * 0.1, x, y, rad);
      g.addColorStop(0, `rgba(0,0,0,${strength})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lc.fillStyle = g;
      lc.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    ctx.drawImage(this.light, 0, 0);
    // Brilho quente ao redor das fornalhas.
    ctx.globalCompositeOperation = 'lighter';
    for (const [wx, wy, r, strength] of lights) {
      if (strength < 0.8) continue;
      const x = (wx - camera.x) * scale;
      const y = (wy - camera.y) * scale;
      const rad = r * scale * 0.55;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      const f = 0.85 + 0.15 * Math.sin(T * 10);
      g.addColorStop(0, `rgba(255,150,60,${0.28 * f * (dark / 0.58)})`);
      g.addColorStop(1, 'rgba(255,150,60,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}

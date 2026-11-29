import { PAL } from '../art/palette';
import { settings } from '../ui/settings';
import { TILE, blit, treeSprites, TREE_BASE_X, TREE_BASE_Y } from '../art/sprites';
import { ELEMENT_INFO } from '../data/spells';
import type { FxEvent, Rect } from '../sim/game';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
  grav: number;
}
interface Floater {
  x: number;
  y: number;
  text: string;
  color: string;
  t: number;
  big: boolean;
}
interface TreeFall {
  x: number;
  y: number;
  dir: number;
  t: number;
  variant: number;
}
interface Ring {
  x: number;
  y: number;
  t: number;
  color: string;
  size: number;
}
interface Shot {
  x: number;
  y: number;
  tx: number;
  ty: number;
  t: number;
}
interface Bolt {
  x: number;
  y: number;
  tx: number;
  ty: number;
  t: number;
  color: string;
}
interface Flash {
  rect: Rect;
  t: number;
  color: string;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

const MAX_PARTICLES = 500;

/** Efeitos puramente visuais (não afetam a simulação). Tempo em segundos reais. */
export class Effects {
  private particles: Particle[] = [];
  private floaters: Floater[] = [];
  private falls: TreeFall[] = [];
  private rings: Ring[] = [];
  private flashes: Flash[] = [];
  private shots: Shot[] = [];
  private bolts: Bolt[] = [];

  private spawn(
    x: number,
    y: number,
    n: number,
    colors: readonly string[],
    opts: { speed?: number; up?: number; grav?: number; life?: number; size?: number } = {},
  ): void {
    const { speed = 40, up = 40, grav = 140, life = 0.6, size = 1.5 } = opts;
    n = settings.effects === 'full' ? n : Math.max(1, Math.ceil(n * (settings.effects === 'reduced' ? 0.5 : 0.2)));
    for (let i = 0; i < n && this.particles.length < MAX_PARTICLES; i++) {
      this.particles.push({
        x,
        y,
        vx: rnd(-speed, speed),
        vy: -rnd(up * 0.3, up),
        life: 0,
        max: life * rnd(0.7, 1.2),
        color: pick(colors),
        size: size * rnd(0.8, 1.3),
        grav,
      });
    }
  }

  /** Converte eventos da simulação em efeitos. */
  consume(events: FxEvent[]): void {
    for (const e of events) {
      const x = e.x * TILE;
      const y = e.y * TILE;
      switch (e.k) {
        case 'hit':
          if (e.mat === 'wood') {
            this.spawn(x, y, 3, [PAL.woodLight, PAL.wood, PAL.pineLight], { speed: 30, up: 45 });
          } else if (e.mat === 'stone') {
            this.spawn(x, y, 4, [PAL.stoneLight, PAL.stone, '#ffffff'], { speed: 35, up: 50, life: 0.5 });
          } else if (e.mat === 'plant') {
            this.spawn(x, y, 2, [PAL.pineLight, PAL.pine], { speed: 20, up: 30 });
          } else if (e.mat === 'water') {
            this.spawn(x, y, 4, ['#d8f0ff', '#93b6cf', '#ffffff'], { speed: 25, up: 55, life: 0.6 });
          } else if (e.mat === 'build') {
            this.spawn(x, y, 3, [PAL.fireLight, '#ffffff', PAL.woodLight], { speed: 35, up: 45, life: 0.4 });
          } else {
            this.spawn(x, y, 2, [PAL.fire, PAL.fireLight], { speed: 20, up: 50, grav: -20 });
          }
          break;
        case 'break':
          if (e.mat === 'wood') {
            this.falls.push({ x, y, dir: e.dir, t: 0, variant: e.variant ?? 1 });
            this.spawn(x, y - 10, 14, [PAL.pineLight, PAL.pine, PAL.pineDark], { speed: 55, up: 55, life: 1.0 });
            this.spawn(x, y, 8, [PAL.woodLight, PAL.wood], { speed: 40, up: 40 });
          } else {
            this.spawn(x, y, 16, [PAL.stoneLight, PAL.stone, PAL.stoneDark], { speed: 55, up: 70, life: 0.8, size: 2 });
            this.spawn(x, y, 6, ['#b9b3a6', '#8d877b'], { speed: 20, up: 20, grav: -10, life: 1.0, size: 3 });
          }
          break;
        case 'shot':
          this.shots.push({ x, y, tx: e.tx * TILE, ty: e.ty * TILE, t: 0 });
          break;
        case 'spell': {
          const color = ELEMENT_INFO[e.el as keyof typeof ELEMENT_INFO]?.color ?? '#c0a0ff';
          const palette = [color, '#ffffff', color];
          if (e.kind === 'bolt') {
            this.bolts.push({ x, y, tx: e.tx * TILE, ty: e.ty * TILE, t: 0, color });
            this.spawn(x, y, 4, palette, { speed: 25, up: 25, grav: 0, life: 0.4, size: 1.6 });
          } else if (e.kind === 'aoe') {
            this.rings.push({ x, y, t: 0, color, size: (e.r ?? 2) * TILE * 0.9 });
            this.spawn(x, y, 18, palette, { speed: (e.r ?? 2) * 22, up: 30, grav: 20, life: 0.7, size: 2 });
          } else if (e.kind === 'heal') {
            this.spawn(x, y + 4, 9, ['#7dff9a', '#ffffff', color], { speed: 14, up: 60, grav: -40, life: 0.9, size: 1.6 });
            this.rings.push({ x, y, t: 0, color: '#7dff9a', size: 10 });
          } else if (e.kind === 'buff') {
            this.spawn(x, y, 8, ['#ffe27a', '#ffffff', color], { speed: 16, up: 50, grav: -30, life: 0.8, size: 1.5 });
          } else if (e.kind === 'summon' || e.kind === 'raise') {
            this.rings.push({ x, y, t: 0, color, size: 18 });
            this.rings.push({ x, y, t: 0.15, color: '#ffffff', size: 12 });
            this.spawn(x, y + 4, 16, [color, '#ffffff', '#6a3a9a'], { speed: 30, up: 70, grav: -20, life: 0.9, size: 2 });
          } else {
            // metamorfose: nuvem de fumaça
            this.spawn(x, y, 20, ['#d8e0d0', '#9ac89a', '#ffffff'], { speed: 35, up: 40, grav: -10, life: 0.8, size: 3 });
          }
          break;
        }
        case 'crash':
          this.spawn(x, y, 18, [PAL.stoneLight, PAL.woodLight, PAL.wood, PAL.stoneDark], { speed: 60, up: 70, life: 0.9, size: 2 });
          this.spawn(x, y, 6, ['#b9b3a6', '#8d877b'], { speed: 20, up: 20, grav: -10, life: 1.0, size: 3 });
          break;
        case 'gain':
          this.floaters.push({ x, y: y - 6, text: e.text, color: e.color, t: 0, big: false });
          break;
        case 'deliver':
          this.rings.push({ x, y, t: 0, color: '#ffffff', size: 10 });
          this.spawn(x, y, 5, ['#ffffff', PAL.fireLight], { speed: 25, up: 40, life: 0.5 });
          break;
        case 'built':
          this.rings.push({ x, y, t: 0, color: PAL.fireLight, size: 20 });
          this.spawn(x, y, 14, [PAL.fireLight, '#ffffff', PAL.ingot], { speed: 50, up: 60, life: 0.8 });
          this.floaters.push({ x, y: y - 8, text: 'Pronto!', color: '#9cff9c', t: 0, big: true });
          break;
        case 'damage':
          this.floaters.push({ x, y: y - 6, text: `-${e.amount}`, color: e.foe ? '#ffffff' : '#ff6a6a', t: 0, big: true });
          this.spawn(x, y + 6, 5, ['#c0282d', '#8b1a1f', '#e04048'], { speed: 40, up: 40, life: 0.5 });
          break;
        case 'death':
          this.spawn(x, y + 6, 12, e.foe ? ['#6a1a1a', '#b03030', '#444'] : ['#bbb', '#888', '#ddd'], {
            speed: 45,
            up: 50,
            life: 0.9,
          });
          this.floaters.push({ x, y: y - 8, text: e.foe ? 'Derrotado' : 'Caiu...', color: e.foe ? '#ffd27a' : '#ff9a9a', t: 0, big: true });
          break;
      }
    }
  }

  ping(tx: number, ty: number, color = '#ffffff'): void {
    this.rings.push({ x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE, t: 0, color, size: 14 });
  }

  flashRect(rect: Rect, color: string): void {
    this.flashes.push({ rect, t: 0, color });
  }

  update(dt: number): void {
    for (const p of this.particles) {
      p.life += dt;
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.life < p.max);
    for (const f of this.floaters) f.t += dt;
    this.floaters = this.floaters.filter((f) => f.t < 1.4);
    for (const f of this.falls) f.t += dt;
    this.falls = this.falls.filter((f) => f.t < 1.4);
    for (const r of this.rings) r.t += dt;
    this.rings = this.rings.filter((r) => r.t < 0.6);
    for (const b of this.bolts) b.t += dt;
    this.bolts = this.bolts.filter((b) => b.t < 0.22);
    for (const sh of this.shots) sh.t += dt;
    this.shots = this.shots.filter((sh) => sh.t < 0.18);
    for (const f of this.flashes) f.t += dt;
    this.flashes = this.flashes.filter((f) => f.t < 0.5);
  }

  /** Desenha em coordenadas de mundo (pixels do mapa). */
  drawWorld(ctx: CanvasRenderingContext2D, zoom: number): void {
    for (const f of this.flashes) {
      const a = 1 - f.t / 0.5;
      const r = f.rect;
      const x = Math.min(r.x0, r.x1) * TILE;
      const y = Math.min(r.y0, r.y1) * TILE;
      ctx.globalAlpha = a * 0.35;
      ctx.fillStyle = f.color;
      ctx.fillRect(x, y, (Math.abs(r.x1 - r.x0) + 1) * TILE, (Math.abs(r.y1 - r.y0) + 1) * TILE);
      ctx.globalAlpha = a;
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 2 / zoom;
      ctx.strokeRect(x, y, (Math.abs(r.x1 - r.x0) + 1) * TILE, (Math.abs(r.y1 - r.y0) + 1) * TILE);
    }
    ctx.globalAlpha = 1;
    for (const f of this.falls) {
      const k = Math.min(1, f.t / 0.7);
      const angle = f.dir * (Math.PI / 2) * k * k;
      const tree = treeSprites(f.variant);
      ctx.save();
      ctx.globalAlpha = f.t < 0.9 ? 1 : Math.max(0, 1 - (f.t - 0.9) / 0.5);
      ctx.translate(f.x, f.y - 1.5);
      ctx.rotate(angle);
      blit(ctx, tree.trunk, -TREE_BASE_X, -TREE_BASE_Y);
      blit(ctx, tree.canopy, -TREE_BASE_X, -TREE_BASE_Y);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    for (const r of this.rings) {
      const k = r.t / 0.6;
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 1.5 / zoom;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.size * k + 2, (r.size * k + 2) * 0.6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const b of this.bolts) {
      const k = b.t / 0.22;
      const x = b.x + (b.tx - b.x) * k;
      const y = b.y + (b.ty - b.y) * k;
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(x, y, 1.7, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 1.6 / zoom;
      ctx.beginPath();
      ctx.moveTo(x - (b.tx - b.x) * 0.22, y - (b.ty - b.y) * 0.22);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    for (const sh of this.shots) {
      const k = sh.t / 0.18;
      const x = sh.x + (sh.tx - sh.x) * k;
      const y = sh.y + (sh.ty - sh.y) * k;
      ctx.strokeStyle = '#f0e0b0';
      ctx.lineWidth = 1.2 / zoom;
      ctx.beginPath();
      ctx.moveTo(x - (sh.tx - sh.x) * 0.12, y - (sh.ty - sh.y) * 0.12);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  /** Textos flutuantes em espaço de tela. */
  drawFloaters(
    ctx: CanvasRenderingContext2D,
    toScreen: (wx: number, wy: number) => [number, number],
    dpr: number,
  ): void {
    ctx.textAlign = 'center';
    ctx.lineWidth = 3 * dpr;
    ctx.strokeStyle = '#1c1a1f';
    for (const f of this.floaters) {
      const [sx, sy] = toScreen(f.x, f.y);
      const rise = f.t * 22 * dpr;
      ctx.globalAlpha = f.t < 1 ? 1 : Math.max(0, 1 - (f.t - 1) / 0.4);
      ctx.font = `bold ${Math.round((f.big ? 14 : 11) * dpr)}px system-ui, sans-serif`;
      ctx.strokeText(f.text, sx, sy - rise);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, sx, sy - rise);
    }
    ctx.globalAlpha = 1;
  }
}

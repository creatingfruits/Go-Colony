import { SURFACE_W, Tile, type World } from '../sim/world';
import { OUT, TILE, hash2, lgrad, lin, makeCanvas, poly, shade, type Ctx } from './kit';

/** Terreno desenhado em blocos de 16×16 tiles com 2 pixels por unidade; os blocos são criados sob demanda. */
const CH = 16;
const PX = 2;
const MAX_CHUNKS = 48;

function vnoise(x: number, y: number, k = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi, k);
  const b = hash2(xi + 1, yi, k);
  const c = hash2(xi, yi + 1, k);
  const d = hash2(xi + 1, yi + 1, k);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

const GRASS = '#5b9a3a';
const DIRT = '#b47a46';
const SAND = '#dcc487';
const STONE = '#8d919b';
const WATER = ['#6aaed0', '#4f93bd', '#3d7aa8'];
const SHALLOW = '#80c8d6';
const CAVE_FLOOR = '#4a443f';
const CAVE_WALL = '#3a3640';

const baseColor = (t: number, cave: boolean): string => {
  if (t === Tile.Cave) return CAVE_FLOOR;
  if (t === Tile.Stone) return cave ? CAVE_WALL : STONE;
  if (t === Tile.Dirt) return DIRT;
  if (t === Tile.Sand) return SAND;
  if (t === Tile.Shallow) return SHALLOW;
  if (t === Tile.Water) return WATER[1];
  return GRASS;
};

const isWater = (t: number) => t === Tile.Water;
const isLand = (t: number) => t === Tile.Grass || t === Tile.Dirt || t === Tile.Sand;

/** Faixa em gradiente numa borda do tile (dir: 0 N, 1 S, 2 O, 3 L). */
function edgeBand(ctx: Ctx, dir: number, width: number, color: string, alpha: number): void {
  let g: CanvasGradient;
  if (dir === 0) g = ctx.createLinearGradient(0, 0, 0, width);
  else if (dir === 1) g = ctx.createLinearGradient(0, 16, 0, 16 - width);
  else if (dir === 2) g = ctx.createLinearGradient(0, 0, width, 0);
  else g = ctx.createLinearGradient(16, 0, 16 - width, 0);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  if (dir === 0) ctx.fillRect(0, 0, 16, width);
  else if (dir === 1) ctx.fillRect(0, 16 - width, 16, width);
  else if (dir === 2) ctx.fillRect(0, 0, width, 16);
  else ctx.fillRect(16 - width, 0, width, 16);
  ctx.globalAlpha = 1;
}

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
];

export class Terrain {
  private chunks = new Map<number, HTMLCanvasElement>();
  private cw: number;
  private ch: number;

  constructor(private world: World) {
    this.cw = Math.ceil(world.width / CH);
    this.ch = Math.ceil(world.height / CH);
  }

  /** Invalida o tile e os vizinhos (as bordas dependem deles). */
  markDirty(x: number, y: number): void {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (this.world.inBounds(nx, ny)) this.chunks.delete(Math.floor(ny / CH) * this.cw + Math.floor(nx / CH));
      }
    }
  }

  private chunk(cx: number, cy: number): HTMLCanvasElement {
    const key = cy * this.cw + cx;
    let c = this.chunks.get(key);
    if (c) {
      // Mantém os usados recentemente no fim do mapa (LRU).
      this.chunks.delete(key);
      this.chunks.set(key, c);
      return c;
    }
    c = makeCanvas(CH * TILE * PX, CH * TILE * PX);
    const ctx = c.getContext('2d')!;
    ctx.scale(PX, PX);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (let ly = 0; ly < CH; ly++) {
      for (let lx = 0; lx < CH; lx++) {
        const x = cx * CH + lx;
        const y = cy * CH + ly;
        if (!this.world.inBounds(x, y)) continue;
        ctx.save();
        ctx.translate(lx * TILE, ly * TILE);
        ctx.beginPath();
        ctx.rect(0, 0, TILE, TILE);
        ctx.clip();
        this.drawTile(ctx, x, y);
        ctx.restore();
      }
    }
    this.chunks.set(key, c);
    if (this.chunks.size > MAX_CHUNKS) this.chunks.delete(this.chunks.keys().next().value as number);
    return c;
  }

  /** Desenha os blocos que cobrem os tiles x0..x1, y0..y1 (inclusive). */
  draw(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, scale: number, ox: number, oy: number): void {
    const size = CH * TILE;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // Cada bloco cai em pixels inteiros do dispositivo e os vizinhos dividem a mesma borda: sem emendas.
    const px = (n: number) => Math.round(n * size * scale);
    for (let cy = Math.max(0, Math.floor(y0 / CH)); cy <= Math.min(this.ch - 1, Math.floor(y1 / CH)); cy++) {
      for (let cx = Math.max(0, Math.floor(x0 / CH)); cx <= Math.min(this.cw - 1, Math.floor(x1 / CH)); cx++) {
        const dx = px(cx) - ox;
        const dy = px(cy) - oy;
        ctx.drawImage(this.chunk(cx, cy), dx, dy, px(cx + 1) - px(cx), px(cy + 1) - px(cy));
      }
    }
    ctx.restore();
  }

  private typeAt(x: number, y: number, fallback: number): number {
    const w = this.world;
    return w.inBounds(x, y) ? w.tiles[w.index(x, y)] : fallback;
  }

  /** Distância (1..3) até o tile de água mais próximo que não seja água funda. */
  private waterDepth(x: number, y: number): number {
    for (let r = 1; r <= 2; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) if (!isWater(this.typeAt(x + dx, y + dy, Tile.Water))) return r;
      }
    }
    return 3;
  }

  private drawTile(ctx: Ctx, x: number, y: number): void {
    const w = this.world;
    const i = w.index(x, y);
    const t = w.tiles[i];
    const cave = x >= SURFACE_W;
    const h = hash2(x, y, 11);
    const patch = vnoise(x / 5, y / 5, 3);

    // ---- cor de base com variação suave
    let base = baseColor(t, cave);
    if (t === Tile.Grass) base = shade(base, 0.9 + patch * 0.24 + (h - 0.5) * 0.05);
    else if (t === Tile.Dirt) base = shade(base, 0.9 + patch * 0.22 + (h - 0.5) * 0.06);
    else if (t === Tile.Sand) base = shade(base, 0.94 + patch * 0.12 + (h - 0.5) * 0.04);
    else if (t === Tile.Water) base = WATER[Math.min(2, this.waterDepth(x, y) - 1)];
    else if (t === Tile.Cave) base = shade(base, 0.85 + patch * 0.3 + (h - 0.5) * 0.08);
    else if (t === Tile.Stone) base = shade(base, 0.88 + patch * 0.24 + (h - 0.5) * 0.08);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, TILE, TILE);

    switch (t) {
      case Tile.Grass:
        this.grass(ctx, x, y, h);
        break;
      case Tile.Dirt:
        this.dirt(ctx, x, y, h);
        break;
      case Tile.Sand:
        this.sand(ctx, x, y, h);
        break;
      case Tile.Water:
        this.water(ctx, x, y);
        break;
      case Tile.Shallow:
        this.shallow(ctx, x, y, h);
        break;
      case Tile.Cave:
        this.caveFloor(ctx, x, y, h);
        break;
      default:
        this.rock(ctx, x, y, h, cave, w.ore[i]);
    }

    // ---- transições com os vizinhos
    for (let d = 0; d < 4; d++) {
      const n = this.typeAt(x + DIRS[d][0], y + DIRS[d][1], t);
      if (n === t) continue;
      const nb = baseColor(n, cave);
      if (isLand(t) && isLand(n)) {
        edgeBand(ctx, d, 5.5, shade(nb, 0.95), 0.6);
      } else if (isLand(t) && (isWater(n) || n === Tile.Shallow)) {
        edgeBand(ctx, d, isWater(n) ? 4.2 : 3, '#b8a070', isWater(n) ? 0.5 : 0.28);
      } else if (isWater(t) && n !== Tile.Water) {
        this.foam(ctx, d, x, y);
      } else if (t === Tile.Shallow && isLand(n)) {
        edgeBand(ctx, d, 3.4, SAND, 0.55);
      } else if (t === Tile.Shallow && isWater(n)) {
        edgeBand(ctx, d, 4, WATER[1], 0.55);
      } else if (t !== Tile.Stone && n === Tile.Stone) {
        // Sombra projetada pela montanha (mais forte quando ela está ao norte).
        edgeBand(ctx, d, d === 0 ? 6 : 3.4, '#000000', d === 0 ? 0.34 : 0.2);
      } else if (t === Tile.Cave && n === Tile.Stone) {
        edgeBand(ctx, d, 5, '#000000', 0.38);
      }
    }
    if (t === Tile.Stone) this.rim(ctx, x, y, cave);
  }

  private grass(ctx: Ctx, x: number, y: number, h: number): void {
    // manchas claras e escuras
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = h > 0.5 ? '#9ad060' : '#2f6a28';
    ctx.beginPath();
    ctx.ellipse(3 + hash2(x, y, 1) * 10, 3 + hash2(x, y, 2) * 10, 4 + hash2(x, y, 3) * 3, 3, hash2(x, y, 4) * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    // folhas de grama
    for (let k = 0; k < 7; k++) {
      const bx = 1 + hash2(x, y, 20 + k) * 14;
      const by = 3 + hash2(x, y, 40 + k) * 12;
      const lean = (hash2(x, y, 60 + k) - 0.5) * 2;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(bx + lean * 0.4, by - 1.4, bx + lean, by - 2.6);
      ctx.strokeStyle = k % 3 === 0 ? '#3f7d2c' : k % 3 === 1 ? '#7ab84a' : '#8acc58';
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }
    const r = hash2(x, y, 7);
    const ox = 3 + hash2(x, y, 8) * 10;
    const oy = 4 + hash2(x, y, 9) * 9;
    if (r < 0.07) {
      const c = ['#e56b9a', '#f2d54a', '#f4f1e6', '#6aa2e8', '#c08ae8'][Math.floor(hash2(x, y, 3) * 5)];
      lin(ctx, ox, oy, ox, oy + 2.2, '#3f7d2c', 0.45);
      for (let k = 0; k < 5; k++) {
        ctx.beginPath();
        ctx.arc(ox + Math.cos(k * 1.256) * 0.95, oy + Math.sin(k * 1.256) * 0.95, 0.65, 0, Math.PI * 2);
        ctx.fillStyle = c;
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(ox, oy, 0.5, 0, Math.PI * 2);
      ctx.fillStyle = '#f2d54a';
      ctx.fill();
    } else if (r < 0.13) {
      for (const [dx, dy] of [[0, 0], [1.3, 0.4], [0.5, -1.1]]) {
        ctx.beginPath();
        ctx.arc(ox + dx, oy + dy, 0.85, 0, Math.PI * 2);
        ctx.fillStyle = '#4a9a38';
        ctx.fill();
      }
    } else if (r < 0.15) {
      lin(ctx, ox, oy, ox, oy + 1.6, '#e8e0cc', 0.7);
      ctx.beginPath();
      ctx.ellipse(ox, oy, 1.4, 0.9, 0, Math.PI, Math.PI * 2);
      ctx.fillStyle = '#c04a3a';
      ctx.fill();
    } else if (r < 0.19) {
      poly(ctx, [ox, oy + 1, ox + 0.6, oy - 0.6, ox + 2, oy - 0.4, ox + 2.4, oy + 0.9], '#9a9ea6', 0.35, true);
    }
  }

  private dirt(ctx: Ctx, x: number, y: number, h: number): void {
    for (let k = 0; k < 8; k++) {
      const px = hash2(x, y, 20 + k) * 15 + 0.5;
      const py = hash2(x, y, 40 + k) * 15 + 0.5;
      ctx.fillStyle = k % 2 ? 'rgba(90,50,20,0.35)' : 'rgba(240,190,130,0.35)';
      ctx.fillRect(px, py, 0.9 + hash2(x, y, 70 + k), 0.7);
    }
    if (h < 0.14) {
      const ox = 2 + hash2(x, y, 8) * 11;
      const oy = 3 + hash2(x, y, 9) * 10;
      poly(ctx, [ox, oy + 1, ox + 0.5, oy - 0.5, ox + 1.8, oy - 0.3, ox + 2.2, oy + 0.9], '#8a8e96', 0.3, true);
    } else if (h > 0.9) {
      const ox = 2 + hash2(x, y, 8) * 8;
      lin(ctx, ox, 5, ox + 3, 7, 'rgba(70,40,18,0.5)', 0.4);
      lin(ctx, ox + 3, 7, ox + 2, 10, 'rgba(70,40,18,0.5)', 0.4);
    }
  }

  private sand(ctx: Ctx, x: number, y: number, h: number): void {
    for (let k = 0; k < 3; k++) {
      const sy = 3 + k * 4.5 + hash2(x, y, k) * 2;
      ctx.beginPath();
      ctx.moveTo(1, sy);
      ctx.bezierCurveTo(5, sy - 1.4, 10, sy + 1.4, 15, sy - 0.2);
      ctx.strokeStyle = 'rgba(150,115,60,0.22)';
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }
    for (let k = 0; k < 5; k++) {
      ctx.fillStyle = k % 2 ? 'rgba(255,240,200,0.5)' : 'rgba(150,115,60,0.35)';
      ctx.fillRect(hash2(x, y, 20 + k) * 15, hash2(x, y, 40 + k) * 15, 0.8, 0.6);
    }
    if (h < 0.05) {
      const ox = 4 + hash2(x, y, 8) * 8;
      ctx.beginPath();
      ctx.arc(ox, 8, 1.2, Math.PI, Math.PI * 2);
      ctx.fillStyle = '#f0d8d0';
      ctx.fill();
      lin(ctx, ox - 1, 8, ox + 1, 8, '#c8a898', 0.4);
    }
  }

  private water(ctx: Ctx, x: number, y: number): void {
    for (let k = 0; k < 3; k++) {
      const yy = 2 + k * 5 + hash2(x, y, k) * 3;
      const xx = hash2(x, y, 10 + k) * 6;
      ctx.beginPath();
      ctx.moveTo(xx, yy);
      ctx.quadraticCurveTo(xx + 2.5, yy - 1, xx + 5, yy);
      ctx.strokeStyle = 'rgba(255,255,255,0.13)';
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }
  }

  private shallow(ctx: Ctx, x: number, y: number, h: number): void {
    for (let k = 0; k < 6; k++) {
      ctx.fillStyle = k % 2 ? 'rgba(235,215,160,0.5)' : 'rgba(255,255,255,0.18)';
      ctx.fillRect(hash2(x, y, 20 + k) * 15, hash2(x, y, 40 + k) * 15, 1.2, 0.8);
    }
    if (h < 0.1) {
      const ox = 3 + hash2(x, y, 8) * 9;
      lin(ctx, ox, 14, ox, 9, '#3f8a54', 0.5);
      lin(ctx, ox + 1.2, 14, ox + 1.4, 10, '#4a9a5a', 0.5);
    }
  }

  private foam(ctx: Ctx, dir: number, x: number, y: number): void {
    ctx.save();
    if (dir === 1) {
      ctx.translate(0, 16);
      ctx.scale(1, -1);
    } else if (dir === 2) {
      ctx.rotate(-Math.PI / 2);
      ctx.translate(-16, 0);
    } else if (dir === 3) {
      ctx.rotate(Math.PI / 2);
      ctx.translate(0, -16);
    }
    ctx.beginPath();
    ctx.moveTo(0, 1);
    for (let k = 0; k <= 8; k++) ctx.lineTo(k * 2, 1.2 + Math.sin(k * 1.3 + hash2(x, y, dir) * 6) * 0.8);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(0, 0, 16, 2.4);
    ctx.restore();
  }

  private caveFloor(ctx: Ctx, x: number, y: number, h: number): void {
    for (let k = 0; k < 7; k++) {
      ctx.fillStyle = k % 2 ? 'rgba(0,0,0,0.25)' : 'rgba(255,240,220,0.08)';
      ctx.fillRect(hash2(x, y, 20 + k) * 15, hash2(x, y, 40 + k) * 15, 1 + hash2(x, y, 70 + k) * 1.4, 0.8);
    }
    if (h < 0.1) {
      const ox = 3 + hash2(x, y, 8) * 9;
      const oy = 4 + hash2(x, y, 9) * 8;
      poly(ctx, [ox, oy + 1.4, ox + 0.6, oy - 0.8, ox + 2.2, oy - 0.4, ox + 2.8, oy + 1.2], '#6a6670', 0.35, true);
    } else if (h > 0.96) {
      // cogumelo luminoso
      const ox = 4 + hash2(x, y, 8) * 8;
      lin(ctx, ox, 11, ox, 8.4, '#c8d8e8', 0.7);
      ctx.beginPath();
      ctx.ellipse(ox, 8.2, 2, 1.3, 0, Math.PI, Math.PI * 2);
      ctx.fillStyle = '#5ad8c8';
      ctx.fill();
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.arc(ox, 8.6, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = '#5ad8c8';
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (h > 0.9) {
      lin(ctx, 3, 12, 6, 10.6, '#d8d0c0', 0.6);
      lin(ctx, 6, 10.6, 9, 12.2, '#d8d0c0', 0.6);
    }
  }

  /** Rocha de montanha (superfície ou subsolo) com minério embutido. */
  private rock(ctx: Ctx, x: number, y: number, h: number, cave: boolean, ore: number): void {
    // facetas
    for (let k = 0; k < 4; k++) {
      const px = hash2(x, y, 20 + k) * 12;
      const py = hash2(x, y, 40 + k) * 12;
      const s = 3 + hash2(x, y, 60 + k) * 4;
      poly(ctx, [px, py + s, px + s * 0.4, py, px + s, py + s * 0.3, px + s * 0.8, py + s], k % 2 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.12)', 0, false);
    }
    lin(ctx, 2 + h * 8, 3, 6 + h * 6, 9, 'rgba(0,0,0,0.25)', 0.4);
    if (!cave && h > 0.8) {
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.ellipse(4 + h * 8, 12, 3, 1.4, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#5a8a3a';
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (ore === 1) {
      for (let k = 0; k < 5; k++) {
        const ox = 2.5 + hash2(x, y, 90 + k) * 11;
        const oy = 2.5 + hash2(x, y, 100 + k) * 11;
        poly(ctx, [ox, oy - 1.2, ox + 1.3, oy, ox, oy + 1.2, ox - 1.3, oy], k % 2 ? '#e0803a' : '#c8662a', 0.35, true);
        ctx.fillStyle = 'rgba(255,230,180,0.7)';
        ctx.fillRect(ox - 0.3, oy - 0.7, 0.6, 0.5);
      }
    } else if (ore === 2) {
      for (let k = 0; k < 5; k++) {
        const ox = 2.5 + hash2(x, y, 90 + k) * 11;
        const oy = 2.5 + hash2(x, y, 100 + k) * 11;
        poly(ctx, [ox - 1.4, oy + 0.6, ox - 0.6, oy - 1.2, ox + 1.2, oy - 0.8, ox + 1.5, oy + 0.9], '#26222c', 0.3, true);
        ctx.fillStyle = 'rgba(200,200,230,0.55)';
        ctx.fillRect(ox - 0.6, oy - 0.8, 0.8, 0.5);
      }
    } else if (ore === 3) {
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.arc(8, 8, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#6fd0ff';
      ctx.fill();
      ctx.globalAlpha = 1;
      for (const [ox, oy, hh] of [[5, 11, 6], [8.4, 12, 8], [11.4, 11.4, 5.4]]) {
        poly(ctx, [ox, oy - hh, ox + 1.5, oy - hh * 0.7, ox + 1.5, oy, ox - 1.5, oy, ox - 1.5, oy - hh * 0.7], '#58c8f0', 0.45, true);
        poly(ctx, [ox, oy - hh, ox + 1.5, oy - hh * 0.7, ox, oy - hh * 0.5], '#b8ecff', 0, false);
      }
    }
  }

  /** Relevo da montanha: luz no alto/esquerda, sombra e paredão embaixo/direita. */
  private rim(ctx: Ctx, x: number, y: number, cave: boolean): void {
    const open = DIRS.map(([dx, dy]) => this.typeAt(x + dx, y + dy, Tile.Stone) !== Tile.Stone);
    if (open[0]) lin(ctx, 0.3, 0.7, 15.7, 0.7, 'rgba(255,255,255,0.4)', 1.1);
    if (open[2]) lin(ctx, 0.7, 0.3, 0.7, 15.7, 'rgba(255,255,255,0.22)', 0.8);
    if (open[3]) lin(ctx, 15.3, 0.3, 15.3, 15.7, 'rgba(0,0,0,0.35)', 0.9);
    if (open[1]) {
      // paredão (face frontal) escuro
      ctx.fillStyle = lgrad(ctx, 0, 10, 0, 16, 'rgba(0,0,0,0)', cave ? 'rgba(0,0,0,0.65)' : 'rgba(30,25,40,0.6)');
      ctx.fillRect(0, 10, 16, 6);
      lin(ctx, 0.3, 15.4, 15.7, 15.4, OUT, 0.9);
      for (let k = 0; k < 3; k++) lin(ctx, 2 + k * 5 + hash2(x, y, k) * 2, 11.4, 2.6 + k * 5, 15, 'rgba(0,0,0,0.3)', 0.4);
    }
    if (open[0]) lin(ctx, 0.3, 0.3, 15.7, 0.3, OUT, 0.7);
  }
}

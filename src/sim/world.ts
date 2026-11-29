import { BLOCKS, GATES, STRUCTS } from '../data/structs';
import { mulberry32, type Rng } from './rng';

export const Tile = { Grass: 0, Dirt: 1, Stone: 2, Water: 3, Sand: 4, Shallow: 5, Cave: 6 } as const;
export type TileType = (typeof Tile)[keyof typeof Tile];

/** Superfície (esquerda) e subsolo (faixa à direita) dividem o mesmo grid. */
export const SURFACE_W = 384;
export const SURFACE_H = 320;
export const CAVE_W = 128;
export const WORLD_W = SURFACE_W + CAVE_W;
export const WORLD_H = SURFACE_H;
export const CENTER_X = 192;
export const CENTER_Y = 160;

export class World {
  readonly tiles: Uint8Array;
  /** 0 = nada; 1 = pinheiro, 2 = carvalho, 3 = bétula. */
  readonly trees: Uint8Array;
  /** 1 = minério de ferro, 2 = carvão, 3 = cristal. */
  readonly ore: Uint8Array;
  /** Id da estrutura (data/structs). */
  readonly structure: Uint8Array;
  /** Id do piso (data/structs FLOORS). */
  readonly floor: Uint8Array;
  /** Ordem do jogador: 0 nada, 1 cortar, 2 minerar, 3 pescar. */
  readonly designation: Uint8Array;
  /** Zona: 0 nenhuma, 1 estoque, 2 plantio (fazenda ou floresta). */
  readonly zone: Uint8Array;
  /** Cultura desejada em tiles de plantio (índice de CROPS). */
  readonly zoneCrop: Uint8Array;
  /** Cultura plantada (índice de CROPS, 0 = vazio). */
  readonly crop: Uint8Array;
  readonly growth: Uint16Array;
  /** Estruturas de vários tiles: guarda (índice do tile de referência + 1) em cada tile ocupado; 0 = estrutura de um tile. */
  readonly anchor: Int32Array;
  /** Orientação (0 normal, 1 girada 90°) das estruturas de vários tiles, em cada tile ocupado. */
  readonly rot: Uint8Array;
  /** Ligações entre tiles distantes (entrada da mina ↔ escadas do subsolo). */
  readonly portals = new Map<number, number>();

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.tiles = new Uint8Array(width * height);
    this.trees = new Uint8Array(width * height);
    this.ore = new Uint8Array(width * height);
    this.structure = new Uint8Array(width * height);
    this.floor = new Uint8Array(width * height);
    this.designation = new Uint8Array(width * height);
    this.zone = new Uint8Array(width * height);
    this.zoneCrop = new Uint8Array(width * height);
    this.crop = new Uint8Array(width * height);
    this.growth = new Uint16Array(width * height);
    this.anchor = new Int32Array(width * height);
    this.rot = new Uint8Array(width * height);
  }

  index(x: number, y: number): number {
    return y * this.width + x;
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  /** Tile de referência da estrutura que ocupa este tile (ele mesmo, se for de um tile só). */
  anchorOf(i: number): number {
    const a = this.anchor[i];
    return a ? a - 1 : i;
  }

  /** Todos os tiles da estrutura em `i` (vazio se não houver). */
  footprint(i: number): number[] {
    const s = this.structure[i];
    if (!s) return [];
    const a = this.anchorOf(i);
    if (this.anchor[i] === 0) return [i];
    const [sw, sh] = STRUCTS[s]?.size ?? [1, 1];
    const [w, h] = this.rot[a] ? [sh, sw] : [sw, sh];
    const out: number[] = [];
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) out.push(a + dy * this.width + dx);
    return out;
  }

  /** Este x está no subsolo? */
  inCave(x: number): boolean {
    return x >= SURFACE_W;
  }

  /** Como isWalkable, mas atravessa portas e portões (só colonos passam; invasores precisam quebrá-los). */
  canPass(x: number, y: number): boolean {
    if (!this.inBounds(x, y)) return false;
    const i = this.index(x, y);
    const t = this.tiles[i];
    const s = this.structure[i];
    return t !== Tile.Water && t !== Tile.Stone && this.trees[i] === 0 && (BLOCKS[s] === 0 || GATES[s] === 1);
  }

  isWalkable(x: number, y: number): boolean {
    if (!this.inBounds(x, y)) return false;
    const i = this.index(x, y);
    const t = this.tiles[i];
    return t !== Tile.Water && t !== Tile.Stone && this.trees[i] === 0 && BLOCKS[this.structure[i]] === 0;
  }
}

// ------------------------------------------------------------------ ruído

/** Ruído de valor suave com a grade sorteada pelo rng. */
function createNoise(rng: Rng, size = 64): (x: number, y: number) => number {
  const grid = new Float32Array(size * size);
  for (let i = 0; i < grid.length; i++) grid[i] = rng();
  const at = (x: number, y: number) => grid[(y & (size - 1)) * size + (x & (size - 1))];
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = smooth(x - x0);
    const fy = smooth(y - y0);
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
    return a + (b - a) * fy;
  };
}

type Noise = (x: number, y: number) => number;

function fbm(noise: Noise, x: number, y: number): number {
  return noise(x, y) * 0.5 + noise(x * 2, y * 2) * 0.28 + noise(x * 4, y * 4) * 0.15 + noise(x * 8, y * 8) * 0.07;
}

const NEIGH4: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

// ------------------------------------------------------------------ superfície

function generateSurface(world: World, rng: Rng): void {
  const W = SURFACE_W;
  const H = SURFACE_H;
  const elevN = createNoise(rng);
  const warpA = createNoise(rng);
  const warpB = createNoise(rng);
  const moistN = createNoise(rng);
  const ridgeN = createNoise(rng);
  const riverN = createNoise(rng);
  const forestN = createNoise(rng);
  const kindN = createNoise(rng);
  const t = world.tiles;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = world.index(x, y);
      // Deformação do domínio deixa as formas orgânicas (costas, vales, montanhas).
      const wx = x + (fbm(warpA, x / 30, y / 30) - 0.5) * 30;
      const wy = y + (fbm(warpB, x / 30, y / 30) - 0.5) * 30;
      let elev = fbm(elevN, wx / 44, wy / 44);
      const edge = Math.min(x, y, W - 1 - x, H - 1 - y);
      elev -= Math.max(0, (14 - edge) / 14) * 0.24;
      const moist = fbm(moistN, wx / 30, wy / 30);
      const ridge = 1 - Math.abs(fbm(ridgeN, wx / 38, wy / 38) * 2 - 1);
      const river = Math.abs(fbm(riverN, wx / 60, wy / 60) - 0.5);

      let tile: TileType;
      if (elev < 0.31) tile = Tile.Water;
      else if (elev < 0.34) tile = Tile.Shallow;
      else if (river < 0.008) tile = Tile.Water;
      else if (river < 0.019) tile = Tile.Shallow;
      else if (ridge > 0.9 && elev > 0.52) tile = Tile.Stone;
      else if (elev > 0.67) tile = Tile.Stone;
      else tile = moist > 0.42 ? Tile.Grass : Tile.Dirt;
      t[i] = tile;
    }
  }

  // Praias: terra colada na água vira areia.
  const sand: number[] = [];
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = world.index(x, y);
      if (t[i] !== Tile.Grass && t[i] !== Tile.Dirt) continue;
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const n = t[world.index(x + dx, y + dy)];
          if (n === Tile.Water || n === Tile.Shallow) {
            near = true;
            break;
          }
        }
      }
      if (near && rng() < 0.92) sand.push(i);
    }
  }
  for (const i of sand) t[i] = Tile.Sand;

  // Árvores: florestas em manchas, clareiras e árvores soltas; espécie depende do clima.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = world.index(x, y);
      if (t[i] !== Tile.Grass && t[i] !== Tile.Dirt) continue;
      const wx = x + (fbm(warpA, x / 30, y / 30) - 0.5) * 30;
      const wy = y + (fbm(warpB, x / 30, y / 30) - 0.5) * 30;
      const moist = fbm(moistN, wx / 30, wy / 30);
      const f = fbm(forestN, wx / 14, wy / 14);
      const thr = t[i] === Tile.Grass ? 0.57 - Math.max(0, moist - 0.5) * 0.4 : 0.68;
      if ((f > thr && rng() < 0.58) || rng() < 0.0035) {
        const k = fbm(kindN, wx / 9, wy / 9);
        world.trees[i] = moist < 0.42 || k < 0.38 ? 1 : k < 0.7 ? 2 : 3;
      }
    }
  }

  // Veias de minério dentro das montanhas (serpenteiam em vez de manchas redondas).
  const stoneAt = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && t[world.index(x, y)] === Tile.Stone;
  const interior = (x: number, y: number, r: number): boolean => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (!stoneAt(x + dx, y + dy)) return false;
    return true;
  };
  const vein = (kind: number, len: number, deep: number): boolean => {
    for (let tries = 0; tries < 80; tries++) {
      let x = Math.floor(rng() * W);
      let y = Math.floor(rng() * H);
      if (!interior(x, y, deep)) continue;
      for (let s = 0; s < len; s++) {
        if (stoneAt(x, y)) world.ore[world.index(x, y)] = kind;
        const [dx, dy] = NEIGH4[Math.floor(rng() * 4)];
        x += dx;
        y += dy;
      }
      return true;
    }
    return false;
  };
  // A quantidade de veios acompanha a área do mapa (30 de ferro e 22 de carvão num mapa de 192×160).
  const area = (W * H) / (192 * 160);
  for (let k = 0; k < Math.round(30 * area); k++) vein(1, 7 + Math.floor(rng() * 8), 1);
  for (let k = 0; k < Math.round(22 * area); k++) vein(2, 6 + Math.floor(rng() * 7), 1);

  // Caminhos garantidos saindo do centro (vaus em rios, passagens em montanhas):
  // o jogador nunca começa isolado por água ou pedra.
  for (let k = 0; k < 8; k++) {
    const ang = (k / 8) * Math.PI * 2 + rng() * 0.6;
    const tx = CENTER_X + Math.cos(ang) * (48 + rng() * 20);
    const ty = CENTER_Y + Math.sin(ang) * (40 + rng() * 14);
    let x = CENTER_X;
    let y = CENTER_Y;
    for (let s = 0; s < 260 && Math.abs(x - tx) + Math.abs(y - ty) > 2; s++) {
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 1 || yy < 1 || xx >= W - 1 || yy >= H - 1) continue;
          const i = world.index(xx, yy);
          if (t[i] === Tile.Water) t[i] = Tile.Shallow;
          else if (t[i] === Tile.Stone) {
            t[i] = Tile.Dirt;
            world.ore[i] = 0;
          }
        }
      }
      // Anda em direção ao alvo, com um pouco de meandro.
      if (rng() < 0.25) x += rng() < 0.5 ? 1 : -1;
      else if (Math.abs(x - tx) > Math.abs(y - ty)) x += x < tx ? 1 : -1;
      else y += y < ty ? 1 : -1;
    }
  }

  // Área inicial sempre livre no centro do mapa.
  for (let dy = -11; dy <= 11; dy++) {
    for (let dx = -11; dx <= 11; dx++) {
      if (dx * dx + dy * dy > 121) continue;
      const i = world.index(CENTER_X + dx, CENTER_Y + dy);
      if (t[i] === Tile.Water || t[i] === Tile.Stone || t[i] === Tile.Shallow || t[i] === Tile.Sand) t[i] = Tile.Grass;
      world.trees[i] = 0;
      world.ore[i] = 0;
    }
  }
}

// ------------------------------------------------------------------ subsolo

/** Posição da escada (e sala de chegada) do subsolo. */
export const STAIRS_X = SURFACE_W + 8;
export const STAIRS_Y = 8;

function generateCaves(world: World, rng: Rng): void {
  const X0 = SURFACE_W;
  const W = WORLD_W - SURFACE_W;
  const H = WORLD_H;
  let floor = new Uint8Array(W * H);
  const at = (a: Uint8Array, x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : a[y * W + x]);

  for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) floor[y * W + x] = rng() < 0.47 ? 1 : 0;
  for (let it = 0; it < 5; it++) {
    const next = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let walls = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!at(floor, x + dx, y + dy)) walls++;
        next[y * W + x] = walls >= 5 ? 0 : 1;
      }
    }
    floor = next;
  }
  // Túneis largos ligam as cavernas.
  for (let k = 0; k < 44; k++) {
    let x = 6 + Math.floor(rng() * (W - 12));
    let y = 6 + Math.floor(rng() * (H - 12));
    for (let s = 0; s < 120; s++) {
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) if (x + dx > 2 && y + dy > 2 && x + dx < W - 3 && y + dy < H - 3) floor[(y + dy) * W + x + dx] = 1;
      const [dx, dy] = NEIGH4[Math.floor(rng() * 4)];
      x = Math.max(4, Math.min(W - 5, x + dx));
      y = Math.max(4, Math.min(H - 5, y + dy));
    }
  }
  // Sala de chegada com a escada.
  const sx = STAIRS_X - X0;
  const sy = STAIRS_Y;
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) floor[(sy + dy) * W + sx + dx] = 1;
  // Artéria principal: um túnel sinuoso da sala de chegada até o fundo do subsolo.
  let tx = sx;
  let ty = sy;
  for (let s = 0; s < 900 && ty < H - 8; s++) {
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) floor[(ty + dy) * W + tx + dx] = 1;
    const r = rng();
    if (r < 0.45) ty++;
    else if (r < 0.62) ty = Math.max(4, ty - 1);
    else tx += r < 0.81 ? 1 : -1;
    tx = Math.max(4, Math.min(W - 6, tx));
    ty = Math.min(H - 6, ty);
  }

  // Mantém apenas a caverna conectada à escada.
  const label = new Int32Array(W * H).fill(-1);
  const stack: number[] = [sy * W + sx];
  label[sy * W + sx] = 0;
  while (stack.length) {
    const cur = stack.pop()!;
    const cx = cur % W;
    const cy = Math.floor(cur / W);
    for (const [dx, dy] of NEIGH4) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (floor[ni] && label[ni] < 0) {
        label[ni] = 0;
        stack.push(ni);
      }
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = world.index(X0 + x, y);
      world.tiles[i] = label[y * W + x] >= 0 ? Tile.Cave : Tile.Stone;
    }
  }

  // Minérios e cristais embutidos nas paredes perto das cavernas.
  const wallNearFloor: number[] = [];
  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      const i = world.index(X0 + x, y);
      if (world.tiles[i] !== Tile.Stone) continue;
      if (NEIGH4.some(([dx, dy]) => world.tiles[world.index(X0 + x + dx, y + dy)] === Tile.Cave)) wallNearFloor.push(i);
    }
  }
  const walk = (kind: number, len: number) => {
    if (!wallNearFloor.length) return;
    let i = wallNearFloor[Math.floor(rng() * wallNearFloor.length)];
    for (let s = 0; s < len; s++) {
      if (world.tiles[i] === Tile.Stone) world.ore[i] = kind;
      const [dx, dy] = NEIGH4[Math.floor(rng() * 4)];
      const x = (i % world.width) + dx;
      const y = Math.floor(i / world.width) + dy;
      if (x < X0 || y < 0 || x >= WORLD_W || y >= H) break;
      i = world.index(x, y);
    }
  };
  for (let k = 0; k < 56; k++) walk(1, 4 + Math.floor(rng() * 6));
  for (let k = 0; k < 40; k++) walk(2, 4 + Math.floor(rng() * 5));
  for (let k = 0; k < 22; k++) walk(3, 2 + Math.floor(rng() * 3));
}

export function generateWorld(seed: number): World {
  const rng = mulberry32(seed);
  const world = new World(WORLD_W, WORLD_H);
  generateSurface(world, rng);
  generateCaves(world, rng);
  return world;
}

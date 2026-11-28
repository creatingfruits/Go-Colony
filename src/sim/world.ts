import { BLOCKS } from '../data/structs';
import { mulberry32, type Rng } from './rng';

export const Tile = { Grass: 0, Dirt: 1, Stone: 2, Water: 3 } as const;
export type TileType = (typeof Tile)[keyof typeof Tile];

export class World {
  readonly tiles: Uint8Array;
  readonly trees: Uint8Array;
  /** 1 = pedra com minério de ferro, 2 = pedra com carvão. */
  readonly ore: Uint8Array;
  /** Id da estrutura (data/structs). */
  readonly structure: Uint8Array;
  /** Id do piso (data/structs FLOORS). */
  readonly floor: Uint8Array;
  /** Ordem do jogador: 0 nada, 1 cortar, 2 minerar, 3 pescar. */
  readonly designation: Uint8Array;
  /** Zona: 0 nenhuma, 1 estoque, 2 fazenda. */
  readonly zone: Uint8Array;
  /** Cultura desejada em tiles de fazenda (índice de CROPS). */
  readonly zoneCrop: Uint8Array;
  /** Cultura plantada (índice de CROPS, 0 = vazio). */
  readonly crop: Uint8Array;
  readonly growth: Uint16Array;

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
  }

  index(x: number, y: number): number {
    return y * this.width + x;
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  isWalkable(x: number, y: number): boolean {
    if (!this.inBounds(x, y)) return false;
    const i = this.index(x, y);
    const t = this.tiles[i];
    return t !== Tile.Water && t !== Tile.Stone && this.trees[i] === 0 && BLOCKS[this.structure[i]] === 0;
  }
}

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

function fbm(noise: (x: number, y: number) => number, x: number, y: number): number {
  return noise(x, y) * 0.55 + noise(x * 2, y * 2) * 0.3 + noise(x * 4, y * 4) * 0.15;
}

export function generateWorld(seed: number, width = 128, height = 128): World {
  const rng = mulberry32(seed);
  const world = new World(width, height);
  const elevation = createNoise(rng);
  const moisture = createNoise(rng);
  const forest = createNoise(rng);
  const oreNoise = createNoise(rng);
  const coalNoise = createNoise(rng);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = world.index(x, y);
      const e = fbm(elevation, x / 22, y / 22);
      const m = fbm(moisture, x / 18, y / 18);
      let tile: TileType;
      if (e < 0.34) tile = Tile.Water;
      else if (e > 0.68) tile = Tile.Stone;
      else tile = m > 0.48 ? Tile.Grass : Tile.Dirt;
      world.tiles[i] = tile;
      if (tile === Tile.Stone) {
        if (fbm(oreNoise, x / 5, y / 5) > 0.55 && rng() < 0.6) world.ore[i] = 1;
        else if (fbm(coalNoise, x / 5, y / 5) > 0.57 && rng() < 0.6) world.ore[i] = 2;
      }
      if ((tile === Tile.Grass || tile === Tile.Dirt) && fbm(forest, x / 9, y / 9) > 0.52 && rng() < 0.45) {
        world.trees[i] = 1;
      }
    }
  }

  // Área inicial sempre livre no centro do mapa.
  const cx = width >> 1;
  const cy = height >> 1;
  for (let dy = -6; dy <= 6; dy++) {
    for (let dx = -6; dx <= 6; dx++) {
      if (dx * dx + dy * dy > 36) continue;
      const i = world.index(cx + dx, cy + dy);
      if (world.tiles[i] === Tile.Water || world.tiles[i] === Tile.Stone) world.tiles[i] = Tile.Grass;
      world.trees[i] = 0;
      world.ore[i] = 0;
    }
  }
  return world;
}

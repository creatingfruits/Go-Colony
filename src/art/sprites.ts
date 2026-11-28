import { Tile } from '../sim/world';
import type { World } from '../sim/world';
import { mulberry32 } from '../sim/rng';
import { CLOTH, HAIR, PAL } from './palette';

export const TILE = 16;

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// K contorno, H cabelo, S pele, C roupa, P calça
const COLONIST_ROWS = [
  '.....KKKKK......',
  '....KHHHHHK.....',
  '....KHHHHHK.....',
  '....KSSSSSK.....',
  '....KSSSSSK.....',
  '.....KKKKK......',
  '....KCCCCCK.....',
  '...KCCCCCCCK....',
  '...KSCCCCCSK....',
  '...KSCCCCCSK....',
  '....KCCCCCK.....',
  '....KPPPPPK.....',
  '....KPP.PPK.....',
  '....KPP.PPK.....',
  '....KKK.KKK.....',
  '................',
];

const colonistCache = new Map<string, HTMLCanvasElement>();

export function colonistSprite(hair: number, cloth: number): HTMLCanvasElement {
  const key = `${hair}:${cloth}`;
  const cached = colonistCache.get(key);
  if (cached) return cached;
  const colors: Record<string, string> = {
    K: PAL.outline,
    H: HAIR[hair % HAIR.length],
    S: PAL.skin,
    C: CLOTH[cloth % CLOTH.length],
    P: PAL.pants,
  };
  const c = makeCanvas(TILE, TILE);
  const ctx = c.getContext('2d')!;
  COLONIST_ROWS.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = colors[row[x]];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  });
  colonistCache.set(key, c);
  return c;
}

let treeCanvas: HTMLCanvasElement | null = null;

/** Pinheiro 16x24, desenhado proceduralmente. */
export function treeSprite(): HTMLCanvasElement {
  if (treeCanvas) return treeCanvas;
  const c = makeCanvas(TILE, 24);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = PAL.outline;
  ctx.fillRect(6, 18, 4, 6);
  ctx.fillStyle = PAL.trunk;
  ctx.fillRect(7, 18, 2, 5);
  const layers = [
    { top: 1, h: 8, w: 4 },
    { top: 6, h: 8, w: 6 },
    { top: 11, h: 8, w: 7 },
  ];
  for (const { top, h, w } of layers) {
    for (let r = 0; r < h; r++) {
      const hw = Math.ceil(((r + 1) / h) * w);
      ctx.fillStyle = PAL.outline;
      ctx.fillRect(8 - hw - 1, top + r, hw * 2 + 2, 1);
    }
    ctx.fillRect(8 - w - 1, top + h, w * 2 + 2, 1);
    for (let r = 0; r < h; r++) {
      const hw = Math.ceil(((r + 1) / h) * w);
      ctx.fillStyle = PAL.pineDark;
      ctx.fillRect(8 - hw, top + r, hw * 2, 1);
      ctx.fillStyle = PAL.pine;
      ctx.fillRect(8 - hw, top + r, Math.max(1, hw), 1);
      ctx.fillStyle = PAL.pineLight;
      ctx.fillRect(8 - hw, top + r, Math.max(1, hw >> 1), 1);
    }
  }
  treeCanvas = c;
  return c;
}

const TILE_COLORS: Record<number, [string, string, string]> = {
  [Tile.Grass]: [PAL.grassDark, PAL.grass, PAL.grassLight],
  [Tile.Dirt]: [PAL.dirtDark, PAL.dirt, PAL.dirtLight],
  [Tile.Stone]: [PAL.stoneDark, PAL.stone, PAL.stoneLight],
  [Tile.Water]: [PAL.waterDark, PAL.water, PAL.waterLight],
};

/** 4 variações por tipo de tile, com ruído determinístico. */
function buildTileVariants(): HTMLCanvasElement[][] {
  return [Tile.Grass, Tile.Dirt, Tile.Stone, Tile.Water].map((type) => {
    const [dark, base, light] = TILE_COLORS[type];
    return [0, 1, 2, 3].map((v) => {
      const rng = mulberry32(type * 31 + v + 1);
      const c = makeCanvas(TILE, TILE);
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, TILE, TILE);
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = rng() < 0.5 ? dark : light;
        ctx.fillRect(Math.floor(rng() * TILE), Math.floor(rng() * TILE), 1, 1);
      }
      return c;
    });
  });
}

/** Pré-renderiza o terreno inteiro em um único canvas. */
export function buildTerrain(world: World): HTMLCanvasElement {
  const variants = buildTileVariants();
  const c = makeCanvas(world.width * TILE, world.height * TILE);
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < world.height; y++) {
    for (let x = 0; x < world.width; x++) {
      const t = world.tiles[world.index(x, y)];
      const v = ((x * 73856093) ^ (y * 19349663)) & 3;
      ctx.drawImage(variants[t][v], x * TILE, y * TILE);
    }
  }
  return c;
}

import type { ItemType } from '../data/defs';
import { mulberry32 } from '../sim/rng';
import { Tile } from '../sim/world';
import type { World } from '../sim/world';
import { CLOTH, HAIR, PAL } from './palette';

export const TILE = 16;

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

type Ctx = CanvasRenderingContext2D;
const px = (ctx: Ctx, color: string, x: number, y: number, w = 1, h = 1) => {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
};

function sprite(draw: (ctx: Ctx) => void, w = TILE, h = TILE): HTMLCanvasElement {
  const c = makeCanvas(w, h);
  draw(c.getContext('2d')!);
  return c;
}

// K contorno, H cabelo, S pele, C roupa, P calça
const BODY_ROWS = [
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

function bodySprite(colors: Record<string, string>): HTMLCanvasElement {
  return sprite((ctx) => {
    BODY_ROWS.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const color = colors[row[x]];
        if (color) px(ctx, color, x, y);
      }
    });
  });
}

const colonistCache = new Map<string, HTMLCanvasElement>();

export function colonistSprite(hair: number, cloth: number): HTMLCanvasElement {
  const key = `${hair}:${cloth}`;
  let c = colonistCache.get(key);
  if (!c) {
    c = bodySprite({
      K: PAL.outline,
      H: HAIR[hair % HAIR.length],
      S: PAL.skin,
      C: CLOTH[cloth % CLOTH.length],
      P: PAL.pants,
    });
    colonistCache.set(key, c);
  }
  return c;
}

let enemyCanvas: HTMLCanvasElement | null = null;
export function enemySprite(): HTMLCanvasElement {
  enemyCanvas ??= bodySprite({
    K: PAL.outline,
    H: PAL.enemyDark,
    S: PAL.enemySkin,
    C: PAL.enemy,
    P: PAL.enemyDark,
  });
  return enemyCanvas;
}

let treeCanvas: HTMLCanvasElement | null = null;

/** Pinheiro 16x24, desenhado proceduralmente. */
export function treeSprite(): HTMLCanvasElement {
  treeCanvas ??= sprite((ctx) => {
    px(ctx, PAL.outline, 6, 18, 4, 6);
    px(ctx, PAL.trunk, 7, 18, 2, 5);
    const layers = [
      { top: 1, h: 8, w: 4 },
      { top: 6, h: 8, w: 6 },
      { top: 11, h: 8, w: 7 },
    ];
    for (const { top, h, w } of layers) {
      for (let r = 0; r < h; r++) {
        const hw = Math.ceil(((r + 1) / h) * w);
        px(ctx, PAL.outline, 8 - hw - 1, top + r, hw * 2 + 2, 1);
      }
      px(ctx, PAL.outline, 8 - w - 1, top + h, w * 2 + 2, 1);
      for (let r = 0; r < h; r++) {
        const hw = Math.ceil(((r + 1) / h) * w);
        px(ctx, PAL.pineDark, 8 - hw, top + r, hw * 2, 1);
        px(ctx, PAL.pine, 8 - hw, top + r, Math.max(1, hw), 1);
        px(ctx, PAL.pineLight, 8 - hw, top + r, Math.max(1, hw >> 1), 1);
      }
    }
  }, TILE, 24);
  return treeCanvas;
}

// ---------------------------------------------------------------- itens

const itemCache = new Map<ItemType, HTMLCanvasElement>();

const ITEM_DRAW: Record<ItemType, (ctx: Ctx) => void> = {
  wood: (ctx) => {
    for (const y of [3, 8]) {
      px(ctx, PAL.outline, 2, y - 1, 12, 6);
      px(ctx, PAL.woodDark, 3, y, 10, 4);
      px(ctx, PAL.wood, 3, y, 10, 3);
      px(ctx, PAL.woodLight, 3, y, 10, 1);
      px(ctx, PAL.woodLight, 2, y, 2, 4);
    }
  },
  stone: (ctx) => {
    px(ctx, PAL.outline, 3, 5, 10, 8);
    px(ctx, PAL.stone, 4, 6, 8, 6);
    px(ctx, PAL.stoneLight, 4, 6, 4, 2);
    px(ctx, PAL.stoneDark, 8, 10, 4, 2);
  },
  ore: (ctx) => {
    ITEM_DRAW.stone(ctx);
    px(ctx, PAL.ore, 6, 8, 2, 2);
    px(ctx, PAL.ore, 9, 7, 1, 1);
    px(ctx, PAL.ore, 8, 10, 2, 1);
  },
  ingot: (ctx) => {
    px(ctx, PAL.outline, 2, 6, 12, 7);
    px(ctx, PAL.ingotDark, 3, 7, 10, 5);
    px(ctx, PAL.ingot, 3, 7, 10, 3);
    px(ctx, '#ffffff', 4, 7, 6, 1);
  },
  carrot: (ctx) => {
    px(ctx, PAL.pineLight, 6, 2, 1, 3);
    px(ctx, PAL.pine, 8, 1, 1, 4);
    px(ctx, PAL.pineLight, 10, 2, 1, 3);
    px(ctx, PAL.carrot, 5, 5, 6, 2);
    px(ctx, PAL.carrot, 6, 7, 4, 3);
    px(ctx, PAL.carrot, 7, 10, 2, 2);
    px(ctx, PAL.outline, 7, 12, 1, 1);
  },
  potato: (ctx) => {
    px(ctx, PAL.outline, 3, 5, 10, 8);
    px(ctx, PAL.potato, 4, 6, 8, 6);
    px(ctx, PAL.dirtLight, 5, 7, 3, 1);
    px(ctx, PAL.dirtDark, 8, 10, 3, 1);
  },
  wheat: (ctx) => {
    for (const x of [4, 8, 12]) {
      px(ctx, PAL.wheat, x, 5, 1, 9);
      px(ctx, PAL.wheat, x - 1, 2, 3, 4);
      px(ctx, PAL.woodLight, x, 3, 1, 2);
    }
  },
};

export function itemSprite(type: ItemType): HTMLCanvasElement {
  let c = itemCache.get(type);
  if (!c) {
    c = sprite(ITEM_DRAW[type]);
    itemCache.set(type, c);
  }
  return c;
}

// ---------------------------------------------------------------- construções

const structCache = new Map<number, HTMLCanvasElement>();

const STRUCT_DRAW: Record<number, (ctx: Ctx) => void> = {
  1: (ctx) => {
    px(ctx, PAL.outline, 0, 0, 16, 16);
    px(ctx, PAL.stone, 1, 1, 14, 14);
    px(ctx, PAL.stoneLight, 1, 1, 14, 1);
    px(ctx, PAL.stoneDark, 1, 5, 14, 1);
    px(ctx, PAL.stoneDark, 1, 10, 14, 1);
    px(ctx, PAL.stoneDark, 5, 1, 1, 4);
    px(ctx, PAL.stoneDark, 10, 6, 1, 4);
    px(ctx, PAL.stoneDark, 5, 11, 1, 4);
  },
  2: (ctx) => {
    px(ctx, PAL.outline, 1, 2, 14, 13);
    px(ctx, PAL.wood, 2, 3, 12, 11);
    px(ctx, PAL.bed, 2, 7, 12, 7);
    px(ctx, PAL.pillow, 3, 4, 5, 3);
    px(ctx, PAL.woodDark, 2, 13, 12, 1);
  },
  3: (ctx) => {
    px(ctx, PAL.outline, 1, 1, 14, 14);
    px(ctx, PAL.stone, 2, 2, 12, 12);
    px(ctx, PAL.stoneLight, 2, 2, 12, 1);
    px(ctx, PAL.outline, 4, 6, 8, 8);
    px(ctx, PAL.fire, 5, 9, 6, 4);
    px(ctx, PAL.fireLight, 7, 10, 2, 3);
  },
};

export function structSprite(kind: number): HTMLCanvasElement {
  let c = structCache.get(kind);
  if (!c) {
    c = sprite(STRUCT_DRAW[kind]);
    structCache.set(kind, c);
  }
  return c;
}

// ---------------------------------------------------------------- plantas

const cropCache = new Map<string, HTMLCanvasElement>();

/** stage 0..3 (3 = madura). */
export function cropSprite(crop: number, stage: number): HTMLCanvasElement {
  const key = `${crop}:${stage}`;
  let c = cropCache.get(key);
  if (!c) {
    const ripe = [PAL.carrot, PAL.potato, PAL.wheat][crop - 1];
    c = sprite((ctx) => {
      for (const [x, y] of [[3, 3], [10, 4], [6, 9], [12, 11], [2, 12]]) {
        if (stage === 0) {
          px(ctx, PAL.pineLight, x, y + 3, 1, 2);
        } else if (stage === 1) {
          px(ctx, PAL.pine, x, y + 1, 1, 4);
          px(ctx, PAL.pineLight, x - 1, y + 1, 3, 1);
        } else if (stage === 2) {
          px(ctx, PAL.pine, x, y - 1, 1, 6);
          px(ctx, PAL.pineLight, x - 1, y, 3, 2);
          px(ctx, PAL.pineDark, x - 2, y + 2, 5, 1);
        } else {
          px(ctx, PAL.pine, x, y, 1, 5);
          px(ctx, PAL.pineLight, x - 1, y + 1, 3, 1);
          px(ctx, ripe, x - 1, y - 2, 3, 3);
        }
      }
    });
    cropCache.set(key, c);
  }
  return c;
}

// ---------------------------------------------------------------- terreno

const TILE_COLORS: Record<number, [string, string, string]> = {
  [Tile.Grass]: [PAL.grassDark, PAL.grass, PAL.grassLight],
  [Tile.Dirt]: [PAL.dirtDark, PAL.dirt, PAL.dirtLight],
  [Tile.Stone]: [PAL.stoneDark, PAL.stone, PAL.stoneLight],
  [Tile.Water]: [PAL.waterDark, PAL.water, PAL.waterLight],
};
const ORE_VARIANT = 4;

/** 4 variações por tipo de tile (+ pedra com minério), com ruído determinístico. */
function buildTileVariants(): HTMLCanvasElement[][] {
  return [Tile.Grass, Tile.Dirt, Tile.Stone, Tile.Water, ORE_VARIANT].map((type) => {
    const [dark, base, light] = TILE_COLORS[type === ORE_VARIANT ? Tile.Stone : type];
    return [0, 1, 2, 3].map((v) => {
      const rng = mulberry32(type * 31 + v + 1);
      return sprite((ctx) => {
        px(ctx, base, 0, 0, TILE, TILE);
        for (let i = 0; i < 16; i++) {
          px(ctx, rng() < 0.5 ? dark : light, Math.floor(rng() * TILE), Math.floor(rng() * TILE));
        }
        if (type === ORE_VARIANT) {
          for (let i = 0; i < 5; i++) px(ctx, PAL.ore, 2 + Math.floor(rng() * 11), 2 + Math.floor(rng() * 11), 2, 2);
        }
        if (type === Tile.Stone || type === ORE_VARIANT) {
          px(ctx, light, 0, 0, TILE, 1);
          px(ctx, dark, 0, TILE - 1, TILE, 1);
        }
      });
    });
  });
}

/** Terreno inteiro pré-renderizado; tiles minerados são redesenhados sob demanda. */
export class Terrain {
  readonly canvas: HTMLCanvasElement;
  private ctx: Ctx;
  private variants = buildTileVariants();

  constructor(private world: World) {
    this.canvas = makeCanvas(world.width * TILE, world.height * TILE);
    this.ctx = this.canvas.getContext('2d')!;
    for (let y = 0; y < world.height; y++) for (let x = 0; x < world.width; x++) this.redraw(x, y);
  }

  redraw(x: number, y: number): void {
    const i = this.world.index(x, y);
    const t = this.world.tiles[i];
    const kind = t === Tile.Stone && this.world.ore[i] ? ORE_VARIANT : t;
    const v = ((x * 73856093) ^ (y * 19349663)) & 3;
    this.ctx.drawImage(this.variants[kind][v], x * TILE, y * TILE);
  }
}

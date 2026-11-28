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

// ---------------------------------------------------------------- personagens

// K contorno, H cabelo, S pele, C roupa, P calça
const UPPER_BODY = [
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
];

const LEGS: string[][] = [
  ['....KPPPPPK.....', '....KPP.PPK.....', '....KPP.PPK.....', '....KKK.KKK.....', '................'],
  ['....KPPPPPK.....', '...KPPK.KPPK....', '..KPPK...KPK....', '..KKK.....KKK...', '................'],
  ['....KPPPPPK.....', '....KPPK.KPPK...', '....KPK...KPPK..', '...KKK.....KKK..', '................'],
];

function bodySprite(colors: Record<string, string>, frame: number): HTMLCanvasElement {
  return sprite((ctx) => {
    [...UPPER_BODY, ...LEGS[frame]].forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const color = colors[row[x]];
        if (color) px(ctx, color, x, y);
      }
    });
  });
}

const colonistCache = new Map<string, HTMLCanvasElement>();

/** frame: 0 parado, 1 e 2 passos. */
export function colonistSprite(hair: number, cloth: number, frame = 0): HTMLCanvasElement {
  const key = `${hair}:${cloth}:${frame}`;
  let c = colonistCache.get(key);
  if (!c) {
    c = bodySprite(
      {
        K: PAL.outline,
        H: HAIR[hair % HAIR.length],
        S: PAL.skin,
        C: CLOTH[cloth % CLOTH.length],
        P: PAL.pants,
      },
      frame,
    );
    colonistCache.set(key, c);
  }
  return c;
}

const enemyCache: HTMLCanvasElement[] = [];
export function enemySprite(frame = 0): HTMLCanvasElement {
  enemyCache[frame] ??= bodySprite(
    { K: PAL.outline, H: PAL.enemyDark, S: PAL.enemySkin, C: PAL.enemy, P: PAL.enemyDark },
    frame,
  );
  return enemyCache[frame];
}

const flashCache = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
/** Versão do sprite pintada de branco-avermelhado (flash de dano). */
export function flashSprite(src: HTMLCanvasElement): HTMLCanvasElement {
  let f = flashCache.get(src);
  if (!f) {
    f = makeCanvas(src.width, src.height);
    const ctx = f.getContext('2d')!;
    ctx.drawImage(src, 0, 0);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(255,70,70,0.75)';
    ctx.fillRect(0, 0, f.width, f.height);
    flashCache.set(src, f);
  }
  return f;
}

export type ToolName = 'axe' | 'pickaxe' | 'hammer' | 'hoe' | 'sword';
const toolCache = new Map<ToolName, HTMLCanvasElement>();

/** Ferramentas 8x8 apontando para cima; o pivô (mão) fica em (4, 7). */
export function toolSprite(name: ToolName): HTMLCanvasElement {
  let c = toolCache.get(name);
  if (!c) {
    c = sprite((ctx) => {
      switch (name) {
        case 'axe':
          px(ctx, PAL.woodDark, 4, 2, 1, 6);
          px(ctx, PAL.outline, 1, 0, 4, 4);
          px(ctx, PAL.stoneLight, 1, 1, 3, 2);
          px(ctx, PAL.stone, 2, 3, 2, 1);
          break;
        case 'pickaxe':
          px(ctx, PAL.woodDark, 4, 1, 1, 7);
          px(ctx, PAL.outline, 0, 0, 8, 3);
          px(ctx, PAL.stoneLight, 1, 1, 6, 1);
          px(ctx, PAL.stoneDark, 0, 2, 1, 1);
          px(ctx, PAL.stoneDark, 7, 2, 1, 1);
          break;
        case 'hammer':
          px(ctx, PAL.woodDark, 4, 3, 1, 5);
          px(ctx, PAL.outline, 1, 0, 6, 4);
          px(ctx, PAL.stone, 2, 1, 4, 2);
          px(ctx, PAL.stoneLight, 2, 1, 4, 1);
          break;
        case 'hoe':
          px(ctx, PAL.woodDark, 4, 1, 1, 7);
          px(ctx, PAL.stone, 4, 0, 3, 1);
          px(ctx, PAL.stoneDark, 6, 1, 1, 2);
          break;
        case 'sword':
          px(ctx, PAL.outline, 3, 0, 3, 6);
          px(ctx, PAL.ingot, 4, 0, 1, 5);
          px(ctx, PAL.woodLight, 2, 5, 5, 1);
          px(ctx, PAL.woodDark, 4, 6, 1, 2);
          break;
      }
    }, 8, 8);
    toolCache.set(name, c);
  }
  return c;
}

// ---------------------------------------------------------------- árvore

let treeCanvas: HTMLCanvasElement | null = null;

/** Pinheiro 16x24, desenhado proceduralmente. */
export function treeSprite(): HTMLCanvasElement {
  treeCanvas ??= sprite(
    (ctx) => {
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
    },
    TILE,
    24,
  );
  return treeCanvas;
}

// ---------------------------------------------------------------- rachaduras

const crackCache = new Map<number, HTMLCanvasElement>();

function line(ctx: Ctx, x0: number, y0: number, x1: number, y1: number): void {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  for (;;) {
    px(ctx, '#1a1218', x0, y0);
    px(ctx, 'rgba(255,255,255,0.18)', x0 + 1, y0);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
}

/** Rachaduras progressivas para pedra sendo minerada (estágio 1..3). */
export function crackSprite(stage: number): HTMLCanvasElement {
  let c = crackCache.get(stage);
  if (!c) {
    c = sprite((ctx) => {
      const segs: Array<[number, number, number, number]> = [
        [8, 3, 6, 8],
        [6, 8, 9, 12],
        [6, 8, 2, 10],
        [9, 12, 13, 13],
        [8, 3, 12, 1],
        [10, 7, 14, 6],
        [5, 5, 1, 3],
        [9, 12, 8, 15],
      ];
      const count = stage === 1 ? 2 : stage === 2 ? 5 : segs.length;
      for (const s of segs.slice(0, count)) line(ctx, ...s);
    });
    crackCache.set(stage, c);
  }
  return c;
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
        if (type === Tile.Stone || type === ORE_VARIANT) {
          for (let i = 0; i < 3; i++) {
            const x = 1 + Math.floor(rng() * 12);
            const y = 1 + Math.floor(rng() * 12);
            px(ctx, dark, x, y, 3, 1);
            px(ctx, light, x, y + 1, 2, 1);
          }
        }
        if (type === ORE_VARIANT) {
          for (let i = 0; i < 5; i++) px(ctx, PAL.ore, 2 + Math.floor(rng() * 11), 2 + Math.floor(rng() * 11), 2, 2);
        }
        if (type === Tile.Water) {
          for (let i = 0; i < 3; i++) px(ctx, light, Math.floor(rng() * 12), Math.floor(rng() * 16), 3, 1);
        }
      });
    });
  });
}

const hash = (x: number, y: number, k = 0): number => {
  let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

type Dir = 0 | 1 | 2 | 3; // N S W E
const DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
];

/** Terreno inteiro pré-renderizado com transições suaves e decoração. */
export class Terrain {
  readonly canvas: HTMLCanvasElement;
  private ctx: Ctx;
  private variants = buildTileVariants();

  constructor(private world: World) {
    this.canvas = makeCanvas(world.width * TILE, world.height * TILE);
    this.ctx = this.canvas.getContext('2d')!;
    for (let y = 0; y < world.height; y++) for (let x = 0; x < world.width; x++) this.redraw(x, y);
  }

  private typeAt(x: number, y: number, fallback: number): number {
    const w = this.world;
    return w.inBounds(x, y) ? w.tiles[w.index(x, y)] : fallback;
  }

  /** Redesenha o tile e seus vizinhos (as bordas dependem deles). */
  redrawArea(x: number, y: number): void {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (this.world.inBounds(x + dx, y + dy)) this.redraw(x + dx, y + dy);
      }
    }
  }

  redraw(x: number, y: number): void {
    const { ctx, world } = this;
    const i = world.index(x, y);
    const t = world.tiles[i];
    const kind = t === Tile.Stone && world.ore[i] ? ORE_VARIANT : t;
    const v = ((x * 73856093) ^ (y * 19349663)) & 3;
    ctx.drawImage(this.variants[kind][v], x * TILE, y * TILE);
    ctx.save();
    ctx.translate(x * TILE, y * TILE);
    for (let d = 0; d < 4; d++) {
      const n = this.typeAt(x + DIRS[d][0], y + DIRS[d][1], t);
      if (n !== t) this.edge(ctx, x, y, d as Dir, t, n);
    }
    this.decorate(ctx, x, y, t);
    ctx.restore();
  }

  private strip(ctx: Ctx, dir: Dir, color: string, base: number, jitter: number, rng: () => number, alpha = 1): void {
    ctx.globalAlpha = alpha;
    for (let k = 0; k < TILE; k++) {
      const th = base + (rng() < jitter ? 1 : 0);
      if (dir === 0) px(ctx, color, k, 0, 1, th);
      else if (dir === 1) px(ctx, color, k, TILE - th, 1, th);
      else if (dir === 2) px(ctx, color, 0, k, th, 1);
      else px(ctx, color, TILE - th, k, th, 1);
    }
    ctx.globalAlpha = 1;
  }

  private edge(ctx: Ctx, x: number, y: number, dir: Dir, t: number, n: number): void {
    const rng = mulberry32(Math.floor(hash(x, y, dir + 1) * 1e9));
    const land = (k: number) => k === Tile.Grass || k === Tile.Dirt;
    if (t === Tile.Water) {
      // Espuma na beira da água.
      this.strip(ctx, dir, PAL.waterLight, 2, 0.5, rng);
      this.strip(ctx, dir, PAL.foam, 1, 0.35, rng);
    } else if (land(t) && n === Tile.Water) {
      this.strip(ctx, dir, PAL.sand, 2, 0.5, rng);
      this.strip(ctx, dir, PAL.sandDark, 1, 0.2, rng, 0.6);
    } else if (t === Tile.Dirt && n === Tile.Grass) {
      // A grama invade a terra.
      const colors = [PAL.grassDark, PAL.grass, PAL.grassLight];
      for (let k = 0; k < TILE; k++) {
        const th = 1 + Math.floor(rng() * 3);
        const c = colors[Math.floor(rng() * 3)];
        if (dir === 0) px(ctx, c, k, 0, 1, th);
        else if (dir === 1) px(ctx, c, k, TILE - th, 1, th);
        else if (dir === 2) px(ctx, c, 0, k, th, 1);
        else px(ctx, c, TILE - th, k, th, 1);
      }
    } else if (t === Tile.Stone) {
      // Contorno da montanha.
      this.strip(ctx, dir, PAL.outline, 1, 0, rng, 0.85);
    } else if (land(t) && n === Tile.Stone) {
      // Sombra projetada pela montanha.
      this.strip(ctx, dir, '#000000', dir === 0 ? 4 : 2, 0.4, rng, 0.2);
    }
  }

  private decorate(ctx: Ctx, x: number, y: number, t: number): void {
    const r = hash(x, y, 7);
    const ox = 2 + Math.floor(hash(x, y, 8) * 11);
    const oy = 2 + Math.floor(hash(x, y, 9) * 11);
    if (t === Tile.Grass) {
      if (r < 0.06) {
        const c = [PAL.flowerPink, PAL.flowerYellow, PAL.flowerWhite, PAL.flowerBlue][Math.floor(hash(x, y, 3) * 4)];
        px(ctx, PAL.grassDark, ox, oy + 1, 1, 2);
        px(ctx, c, ox, oy, 1, 1);
        px(ctx, c, ox - 1, oy, 1, 1);
        px(ctx, c, ox + 1, oy, 1, 1);
        px(ctx, PAL.flowerYellow, ox, oy, 1, 1);
      } else if (r < 0.18) {
        px(ctx, PAL.grassDark, ox, oy, 1, 3);
        px(ctx, PAL.grassLight, ox + 1, oy + 1, 1, 2);
        px(ctx, PAL.grassDark, ox - 1, oy + 1, 1, 2);
      } else if (r < 0.2) {
        px(ctx, PAL.outline, ox, oy, 3, 2);
        px(ctx, PAL.stone, ox, oy, 2, 1);
      }
    } else if (t === Tile.Dirt && r < 0.1) {
      px(ctx, PAL.dirtDark, ox, oy, 2, 1);
      px(ctx, PAL.dirtLight, ox, oy - 1, 1, 1);
    }
  }
}

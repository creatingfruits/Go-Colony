import { CROPS, FLOORS, ITEMS, STRUCTS, type ItemType } from '../data/defs';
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

// K contorno, H cabelo, S pele, C roupa, P calça, M elmo, D escudo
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

function bodySprite(colors: Record<string, string>, frame: number, helmet?: string, shield?: string): HTMLCanvasElement {
  return sprite((ctx) => {
    [...UPPER_BODY, ...LEGS[frame]].forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const color = colors[row[x]];
        if (color) px(ctx, color, x, y);
      }
    });
    if (helmet) {
      px(ctx, PAL.outline, 3, 0, 7, 1);
      px(ctx, helmet, 4, 1, 5, 2);
      px(ctx, shade(helmet, 1.3), 4, 1, 5, 1);
      px(ctx, PAL.outline, 3, 1, 1, 3);
      px(ctx, PAL.outline, 9, 1, 1, 3);
      px(ctx, shade(helmet, 0.8), 4, 3, 5, 1);
    }
    if (shield) {
      px(ctx, PAL.outline, 1, 6, 4, 6);
      px(ctx, shield, 2, 7, 2, 4);
      px(ctx, shade(shield, 1.3), 2, 7, 1, 4);
    }
  });
}

/** Clareia/escurece uma cor hex (#rrggbb). */
export function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => ch(v).toString(16).padStart(2, '0')).join('')}`;
}

const colonistCache = new Map<string, HTMLCanvasElement>();

export interface Look {
  hair: number;
  cloth: number;
  /** Cor da camisa/armadura no tronco (undefined = camisa padrão da paleta). */
  torso?: string;
  helmet?: string;
  shield?: string;
  /** Sem roupa: tronco com cor de pele. */
  bare?: boolean;
}

/** frame: 0 parado, 1 e 2 passos. */
export function colonistSprite(look: Look, frame = 0): HTMLCanvasElement {
  const key = `${look.hair}:${look.cloth}:${frame}:${look.torso ?? ''}:${look.helmet ?? ''}:${look.shield ?? ''}:${look.bare ? 1 : 0}`;
  let c = colonistCache.get(key);
  if (!c) {
    c = bodySprite(
      {
        K: PAL.outline,
        H: HAIR[look.hair % HAIR.length],
        S: PAL.skin,
        C: look.bare ? PAL.skin : (look.torso ?? CLOTH[look.cloth % CLOTH.length]),
        P: PAL.pants,
      },
      frame,
      look.helmet,
      look.shield,
    );
    colonistCache.set(key, c);
  }
  return c;
}

const enemyCache = new Map<string, HTMLCanvasElement>();
const ENEMY_COLORS: Record<string, { c: string; h: string }> = {
  raider: { c: '#b03030', h: '#5a1a1a' },
  archer: { c: '#5a7a2a', h: '#3a4a1a' },
  brute: { c: '#6a3a8a', h: '#2a1a3a' },
};
export function enemySprite(kind: string, frame = 0): HTMLCanvasElement {
  const key = `${kind}:${frame}`;
  let c = enemyCache.get(key);
  if (!c) {
    const col = ENEMY_COLORS[kind] ?? ENEMY_COLORS.raider;
    c = bodySprite({ K: PAL.outline, H: col.h, S: PAL.enemySkin, C: col.c, P: col.h }, frame, kind === 'brute' ? '#6b7480' : undefined);
    enemyCache.set(key, c);
  }
  return c;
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

/** Ferramentas e armas 8x8 apontando para cima; o pivô (mão) fica em (4, 7). `c` é a cor do metal/tier. */
const HAND: Record<string, (ctx: Ctx, c: string) => void> = {
  axe: (ctx, c) => {
    px(ctx, PAL.woodDark, 4, 2, 1, 6);
    px(ctx, PAL.outline, 1, 0, 4, 4);
    px(ctx, c, 1, 1, 3, 2);
    px(ctx, shade(c, 0.7), 2, 3, 2, 1);
  },
  pickaxe: (ctx, c) => {
    px(ctx, PAL.woodDark, 4, 1, 1, 7);
    px(ctx, PAL.outline, 0, 0, 8, 3);
    px(ctx, c, 1, 1, 6, 1);
    px(ctx, shade(c, 0.7), 0, 2, 1, 1);
    px(ctx, shade(c, 0.7), 7, 2, 1, 1);
  },
  hammer: (ctx, c) => {
    px(ctx, PAL.woodDark, 4, 3, 1, 5);
    px(ctx, PAL.outline, 1, 0, 6, 4);
    px(ctx, c, 2, 1, 4, 2);
    px(ctx, shade(c, 1.3), 2, 1, 4, 1);
  },
  hoe: (ctx, c) => {
    px(ctx, PAL.woodDark, 4, 1, 1, 7);
    px(ctx, c, 4, 0, 3, 1);
    px(ctx, shade(c, 0.7), 6, 1, 1, 2);
  },
  rod: (ctx, c) => {
    px(ctx, c === '#c9a35a' ? c : PAL.woodLight, 4, 0, 1, 8);
    px(ctx, '#e8e8e8', 5, 0, 1, 4);
    px(ctx, PAL.fire, 5, 4, 1, 1);
  },
  sword: (ctx, c) => {
    px(ctx, PAL.outline, 3, 0, 3, 6);
    px(ctx, c, 4, 0, 1, 5);
    px(ctx, shade(c, 1.3), 4, 0, 1, 2);
    px(ctx, PAL.woodLight, 2, 5, 5, 1);
    px(ctx, PAL.woodDark, 4, 6, 1, 2);
  },
  knife: (ctx, c) => {
    px(ctx, PAL.outline, 3, 3, 3, 3);
    px(ctx, c, 4, 3, 1, 3);
    px(ctx, PAL.woodDark, 4, 6, 1, 2);
  },
  spear: (ctx, c) => {
    px(ctx, PAL.woodLight, 4, 2, 1, 6);
    px(ctx, PAL.outline, 3, 0, 3, 3);
    px(ctx, c, 4, 0, 1, 3);
  },
  club: (ctx, c) => {
    px(ctx, PAL.woodDark, 4, 4, 1, 4);
    px(ctx, PAL.outline, 2, 0, 5, 5);
    px(ctx, c, 3, 1, 3, 3);
  },
  bow: (ctx, c) => {
    for (const [x, y] of [[3, 0], [2, 1], [2, 2], [2, 3], [2, 4], [2, 5], [2, 6], [3, 7]]) px(ctx, c, x, y);
    px(ctx, '#e8e8e8', 4, 1, 1, 6);
  },
};

const handCache = new Map<string, HTMLCanvasElement>();
export function handSprite(icon: string, color: string): HTMLCanvasElement {
  const key = `${icon}:${color}`;
  let c = handCache.get(key);
  if (!c) {
    const draw = HAND[icon] ?? HAND.club;
    c = sprite((ctx) => draw(ctx, color), 8, 8);
    handCache.set(key, c);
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

const disc = (ctx: Ctx, color: string, cx: number, cy: number, r: number) => {
  for (let y = -r; y <= r; y++) {
    const w = Math.floor(Math.sqrt(r * r - y * y + r * 0.6));
    px(ctx, color, cx - w, cy + y, w * 2 + 1, 1);
  }
};
const ring = (ctx: Ctx, color: string, cx: number, cy: number, r: number, fill: string) => {
  disc(ctx, color, cx, cy, r + 1);
  disc(ctx, fill, cx, cy, r);
};

type IconFn = (ctx: Ctx, c: string) => void;
const O = PAL.outline;

/** Ícones 16x16 de itens; `c` é a cor do material/tier definida em data/items. */
const ICONS: Record<string, IconFn> = {
  log: (ctx) => {
    for (const y of [3, 8]) {
      px(ctx, O, 2, y - 1, 12, 6);
      px(ctx, PAL.woodDark, 3, y, 10, 4);
      px(ctx, PAL.wood, 3, y, 10, 3);
      px(ctx, PAL.woodLight, 3, y, 10, 1);
      px(ctx, PAL.woodLight, 2, y, 2, 4);
    }
  },
  rock: (ctx) => {
    px(ctx, O, 3, 5, 10, 8);
    px(ctx, PAL.stone, 4, 6, 8, 6);
    px(ctx, PAL.stoneLight, 4, 6, 4, 2);
    px(ctx, PAL.stoneDark, 8, 10, 4, 2);
  },
  ore: (ctx) => {
    ICONS.rock(ctx, '');
    px(ctx, PAL.ore, 6, 8, 2, 2);
    px(ctx, PAL.ore, 9, 7, 1, 1);
    px(ctx, PAL.ore, 8, 10, 2, 1);
  },
  coal: (ctx) => {
    px(ctx, O, 3, 6, 10, 7);
    px(ctx, '#2e2a32', 4, 7, 8, 5);
    px(ctx, '#555060', 5, 7, 3, 2);
    px(ctx, '#555060', 9, 10, 2, 1);
  },
  charcoal: (ctx) => {
    px(ctx, O, 2, 7, 5, 5);
    px(ctx, '#3a3238', 3, 8, 3, 3);
    px(ctx, O, 8, 5, 5, 6);
    px(ctx, '#443a40', 9, 6, 3, 4);
    px(ctx, PAL.fire, 10, 7, 1, 1);
  },
  hide: (ctx) => {
    px(ctx, O, 2, 3, 12, 10);
    px(ctx, '#9a6a3c', 3, 4, 10, 8);
    px(ctx, '#b88050', 3, 4, 10, 2);
    px(ctx, '#7a4e28', 5, 8, 3, 2);
    px(ctx, O, 1, 5, 2, 2);
    px(ctx, O, 13, 9, 2, 2);
  },
  leather: (ctx) => {
    px(ctx, O, 2, 4, 12, 8);
    px(ctx, '#8a5a2c', 3, 5, 10, 6);
    px(ctx, '#a8743c', 3, 5, 10, 2);
    px(ctx, '#6a4220', 3, 10, 10, 1);
  },
  plank: (ctx) => {
    for (const y of [3, 6, 9]) {
      px(ctx, O, 2, y, 12, 4);
      px(ctx, PAL.woodLight, 3, y + 1, 10, 2);
      px(ctx, PAL.wood, 3, y + 2, 10, 1);
    }
  },
  brick: (ctx) => {
    for (const [x, y] of [[2, 4], [8, 4], [5, 8]]) {
      px(ctx, O, x, y, 7, 5);
      px(ctx, '#c8603e', x + 1, y + 1, 5, 3);
      px(ctx, '#e0805a', x + 1, y + 1, 5, 1);
    }
  },
  ingot: (ctx, c) => {
    px(ctx, O, 2, 6, 12, 7);
    px(ctx, shade(c, 0.7), 3, 7, 10, 5);
    px(ctx, c, 3, 7, 10, 3);
    px(ctx, '#ffffff', 4, 7, 6, 1);
  },
  flour: (ctx) => {
    px(ctx, O, 4, 3, 8, 10);
    px(ctx, '#e8e2d0', 5, 4, 6, 8);
    px(ctx, '#c8c0a8', 5, 10, 6, 2);
    px(ctx, O, 5, 3, 6, 1);
    px(ctx, '#a89a70', 6, 6, 4, 2);
  },
  cloth: (ctx) => {
    px(ctx, O, 2, 4, 12, 8);
    px(ctx, '#d8d0b8', 3, 5, 10, 6);
    px(ctx, '#ffffff', 3, 5, 10, 1);
    px(ctx, '#b0a888', 3, 9, 10, 1);
  },
  cord: (ctx) => {
    ring(ctx, O, 8, 8, 4, '#c8a868');
    disc(ctx, O, 8, 8, 2);
    px(ctx, '#a88848', 6, 7, 1, 3);
  },
  cotton: (ctx) => {
    px(ctx, PAL.pine, 8, 8, 1, 6);
    for (const [x, y] of [[5, 5], [8, 3], [11, 5], [8, 6]]) disc(ctx, '#f4f1e6', x, y, 2);
  },
  flax: (ctx) => {
    px(ctx, PAL.pine, 8, 5, 1, 9);
    px(ctx, PAL.pineLight, 6, 8, 2, 1);
    px(ctx, PAL.pineLight, 9, 10, 2, 1);
    for (const [x, y] of [[6, 3], [10, 3], [8, 2]]) px(ctx, '#6a8ee8', x, y, 2, 2);
  },
  herb: (ctx) => {
    px(ctx, PAL.pineDark, 8, 6, 1, 8);
    for (const [x, y, w] of [[4, 4, 4], [8, 3, 4], [5, 8, 3], [9, 9, 3]]) px(ctx, PAL.pineLight, x, y, w, 2);
    px(ctx, '#7ad88a', 6, 5, 2, 1);
  },
  bean: (ctx) => {
    for (const [x, y] of [[4, 6], [8, 4], [8, 9], [5, 10]]) {
      px(ctx, O, x - 1, y - 1, 5, 4);
      px(ctx, '#5a3a22', x, y, 3, 2);
    }
  },
  fish: (ctx) => {
    px(ctx, O, 2, 5, 9, 7);
    px(ctx, '#6a8aa8', 3, 6, 7, 5);
    px(ctx, '#a8c4d8', 3, 6, 7, 2);
    px(ctx, O, 11, 4, 3, 9);
    px(ctx, '#6a8aa8', 11, 5, 2, 7);
    px(ctx, '#ffffff', 4, 7, 1, 1);
  },
  grillfish: (ctx) => {
    px(ctx, O, 2, 5, 9, 7);
    px(ctx, '#b8803c', 3, 6, 7, 5);
    px(ctx, '#d8a050', 3, 6, 7, 2);
    px(ctx, '#7a4e22', 5, 6, 1, 5);
    px(ctx, '#7a4e22', 8, 6, 1, 5);
    px(ctx, O, 11, 4, 3, 9);
    px(ctx, '#b8803c', 11, 5, 2, 7);
  },
  carrot: (ctx) => {
    px(ctx, PAL.pineLight, 6, 2, 1, 3);
    px(ctx, PAL.pine, 8, 1, 1, 4);
    px(ctx, PAL.pineLight, 10, 2, 1, 3);
    px(ctx, PAL.carrot, 5, 5, 6, 2);
    px(ctx, PAL.carrot, 6, 7, 4, 3);
    px(ctx, PAL.carrot, 7, 10, 2, 2);
    px(ctx, O, 7, 12, 1, 1);
  },
  potato: (ctx) => {
    px(ctx, O, 3, 5, 10, 8);
    px(ctx, PAL.potato, 4, 6, 8, 6);
    px(ctx, PAL.dirtLight, 5, 7, 3, 1);
    px(ctx, PAL.dirtDark, 8, 10, 3, 1);
  },
  roast: (ctx) => {
    px(ctx, O, 3, 5, 10, 8);
    px(ctx, '#c88a3c', 4, 6, 8, 6);
    px(ctx, '#e8b060', 5, 7, 4, 2);
    px(ctx, '#7a4a22', 8, 10, 3, 1);
    px(ctx, '#ffffff', 11, 2, 1, 2);
    px(ctx, '#ffffff', 9, 1, 1, 2);
  },
  wheat: (ctx) => {
    for (const x of [4, 8, 12]) {
      px(ctx, PAL.wheat, x, 5, 1, 9);
      px(ctx, PAL.wheat, x - 1, 2, 3, 4);
      px(ctx, PAL.woodLight, x, 3, 1, 2);
    }
  },
  corn: (ctx) => {
    px(ctx, PAL.pineLight, 4, 4, 2, 9);
    px(ctx, PAL.pine, 10, 4, 2, 9);
    px(ctx, O, 5, 2, 6, 11);
    px(ctx, '#f0d24a', 6, 3, 4, 9);
    px(ctx, '#d8b030', 7, 4, 1, 7);
    px(ctx, '#fff0a0', 6, 3, 1, 3);
  },
  roastcorn: (ctx) => {
    px(ctx, O, 5, 2, 6, 11);
    px(ctx, '#d89a30', 6, 3, 4, 9);
    px(ctx, '#a86a20', 7, 4, 1, 7);
    px(ctx, '#e8c060', 6, 3, 1, 3);
  },
  tomato: (ctx) => {
    ring(ctx, O, 8, 9, 4, '#d8402e');
    px(ctx, '#ff7a5e', 6, 7, 2, 2);
    px(ctx, PAL.pine, 6, 4, 5, 1);
    px(ctx, PAL.pineLight, 8, 3, 1, 2);
  },
  pumpkin: (ctx) => {
    px(ctx, O, 2, 6, 12, 8);
    px(ctx, '#e8902a', 3, 7, 10, 6);
    px(ctx, '#f0b050', 4, 7, 3, 3);
    px(ctx, '#b86a1a', 7, 7, 1, 6);
    px(ctx, '#b86a1a', 10, 7, 1, 6);
    px(ctx, PAL.pine, 7, 4, 2, 3);
  },
  bread: (ctx) => {
    px(ctx, O, 2, 6, 12, 7);
    px(ctx, '#c88a3c', 3, 7, 10, 5);
    px(ctx, '#e8b868', 3, 7, 10, 2);
    px(ctx, '#8a5a22', 5, 8, 1, 3);
    px(ctx, '#8a5a22', 8, 8, 1, 3);
    px(ctx, '#8a5a22', 11, 8, 1, 3);
  },
  stew: (ctx) => {
    px(ctx, O, 2, 7, 12, 6);
    px(ctx, '#6a6a72', 3, 8, 10, 4);
    px(ctx, '#a85a2a', 3, 6, 10, 3);
    px(ctx, '#d88a4a', 4, 6, 3, 1);
    px(ctx, '#7a9a3a', 8, 7, 2, 1);
    px(ctx, '#ffffff', 5, 3, 1, 2);
    px(ctx, '#ffffff', 9, 2, 1, 3);
  },
  soup: (ctx) => {
    px(ctx, O, 2, 7, 12, 6);
    px(ctx, '#7a7a82', 3, 8, 10, 4);
    px(ctx, '#e8902a', 3, 6, 10, 3);
    px(ctx, '#f8c060', 4, 6, 4, 1);
    px(ctx, '#ffffff', 6, 3, 1, 2);
    px(ctx, '#ffffff', 10, 2, 1, 3);
  },
  pie: (ctx) => {
    disc(ctx, O, 8, 9, 6);
    disc(ctx, '#d8a050', 8, 9, 5);
    disc(ctx, '#e8902a', 8, 8, 3);
    px(ctx, '#f8c878', 6, 7, 2, 1);
    px(ctx, '#a87030', 5, 11, 6, 1);
  },
  coffee: (ctx) => {
    px(ctx, O, 3, 6, 8, 7);
    px(ctx, '#e8e0d0', 4, 7, 6, 5);
    px(ctx, '#4a2a18', 4, 7, 6, 2);
    px(ctx, O, 11, 7, 3, 4);
    px(ctx, '#e8e0d0', 12, 8, 1, 2);
    px(ctx, '#ffffff', 5, 3, 1, 2);
    px(ctx, '#ffffff', 8, 2, 1, 3);
  },
  beer: (ctx) => {
    px(ctx, O, 3, 4, 8, 10);
    px(ctx, '#e8b030', 4, 6, 6, 7);
    px(ctx, '#f8d060', 4, 6, 2, 7);
    px(ctx, '#ffffff', 4, 4, 6, 2);
    px(ctx, O, 11, 6, 3, 5);
    px(ctx, '#c8c0b0', 12, 7, 1, 3);
  },
  bandage: (ctx) => {
    ring(ctx, O, 8, 8, 5, '#f0ece0');
    disc(ctx, O, 8, 8, 2);
    px(ctx, '#d8402e', 7, 5, 2, 6);
    px(ctx, '#d8402e', 5, 7, 6, 2);
  },
  medicine: (ctx) => {
    px(ctx, O, 5, 6, 6, 8);
    px(ctx, '#58c878', 6, 8, 4, 5);
    px(ctx, '#a8f0b8', 6, 8, 1, 5);
    px(ctx, O, 6, 3, 4, 3);
    px(ctx, '#c8a060', 7, 4, 2, 2);
  },
  arrow: (ctx) => {
    for (let i = 0; i < 4; i++) {
      px(ctx, PAL.woodLight, 3 + i * 2, 11 - i * 2, 2, 2);
    }
    px(ctx, '#d0d4d8', 11, 3, 3, 3);
    px(ctx, PAL.outline, 10, 2, 1, 1);
    px(ctx, '#e04040', 2, 12, 2, 2);
  },
  cap: (ctx, c) => {
    px(ctx, O, 3, 5, 10, 7);
    px(ctx, c, 4, 6, 8, 5);
    px(ctx, shade(c, 1.3), 4, 6, 8, 1);
    px(ctx, shade(c, 0.7), 4, 10, 8, 1);
  },
  helmet: (ctx, c) => {
    px(ctx, O, 3, 3, 10, 10);
    px(ctx, c, 4, 4, 8, 8);
    px(ctx, shade(c, 1.35), 4, 4, 8, 2);
    px(ctx, O, 6, 8, 4, 2);
    px(ctx, shade(c, 0.7), 4, 11, 8, 1);
    px(ctx, shade(c, 1.35), 7, 2, 2, 2);
  },
  armor: (ctx, c) => {
    px(ctx, O, 2, 3, 12, 11);
    px(ctx, c, 3, 4, 10, 9);
    px(ctx, O, 6, 3, 4, 2);
    px(ctx, shade(c, 1.35), 3, 4, 3, 4);
    px(ctx, shade(c, 0.7), 3, 11, 10, 2);
    px(ctx, shade(c, 0.8), 7, 6, 2, 6);
  },
  shield: (ctx, c) => {
    px(ctx, O, 3, 2, 10, 11);
    px(ctx, O, 5, 13, 6, 2);
    px(ctx, c, 4, 3, 8, 9);
    px(ctx, c, 6, 12, 4, 2);
    px(ctx, shade(c, 1.3), 4, 3, 3, 8);
    px(ctx, shade(c, 0.7), 7, 3, 1, 10);
    px(ctx, PAL.fireLight, 7, 6, 2, 2);
  },
  tunic: (ctx, c) => {
    px(ctx, O, 2, 3, 12, 11);
    px(ctx, c, 3, 4, 10, 9);
    px(ctx, O, 6, 3, 4, 2);
    px(ctx, shade(c, 1.2), 3, 4, 10, 1);
    px(ctx, shade(c, 0.75), 3, 12, 10, 1);
  },
  coat: (ctx, c) => {
    px(ctx, O, 2, 3, 12, 12);
    px(ctx, c, 3, 4, 10, 10);
    px(ctx, O, 7, 4, 2, 10);
    px(ctx, shade(c, 1.3), 3, 4, 4, 3);
    px(ctx, '#e8e0c8', 3, 3, 10, 2);
    px(ctx, PAL.fireLight, 8, 7, 1, 1);
    px(ctx, PAL.fireLight, 8, 10, 1, 1);
  },
  fine: (ctx, c) => {
    ICONS.tunic(ctx, c);
    px(ctx, PAL.fireLight, 3, 8, 10, 1);
    px(ctx, '#ffffff', 5, 5, 1, 1);
    px(ctx, '#ffffff', 10, 10, 1, 1);
  },
  hat: (ctx, c) => {
    px(ctx, O, 3, 8, 10, 5);
    px(ctx, c, 4, 9, 8, 3);
    px(ctx, O, 5, 3, 6, 6);
    px(ctx, c, 6, 4, 4, 5);
    px(ctx, '#ffffff', 7, 2, 2, 2);
  },
};
for (const k of ['axe', 'pickaxe', 'hammer', 'hoe', 'rod', 'sword', 'knife', 'spear', 'club', 'bow']) {
  ICONS[k] = (ctx, c) => {
    ctx.save();
    ctx.scale(2, 2);
    HAND[k](ctx, c);
    ctx.restore();
  };
}

const itemCache = new Map<string, HTMLCanvasElement>();

export function itemSprite(type: ItemType): HTMLCanvasElement {
  let c = itemCache.get(type);
  if (!c) {
    const def = ITEMS[type];
    const draw = ICONS[def?.icon ?? 'rock'] ?? ICONS.rock;
    c = sprite((ctx) => draw(ctx, def?.color ?? PAL.stone));
    itemCache.set(type, c);
  }
  return c;
}

// ---------------------------------------------------------------- construções

const structCache = new Map<number, HTMLCanvasElement>();
const WALL_ROWS: Record<string, (ctx: Ctx, c1: string, c2: string) => void> = {
  wall_wood: (ctx, c1, c2) => {
    px(ctx, O, 0, 0, 16, 16);
    px(ctx, c1, 1, 1, 14, 14);
    for (const y of [5, 9, 13]) px(ctx, c2, 1, y, 14, 1);
    px(ctx, shade(c1, 1.25), 1, 1, 14, 1);
    px(ctx, c2, 4, 2, 1, 3);
    px(ctx, c2, 10, 6, 1, 3);
    px(ctx, c2, 6, 10, 1, 3);
  },
  wall_stone: (ctx, c1, c2) => {
    px(ctx, O, 0, 0, 16, 16);
    px(ctx, c1, 1, 1, 14, 14);
    px(ctx, shade(c1, 1.25), 1, 1, 14, 1);
    px(ctx, c2, 1, 5, 14, 1);
    px(ctx, c2, 1, 10, 14, 1);
    px(ctx, c2, 5, 1, 1, 4);
    px(ctx, c2, 10, 6, 1, 4);
    px(ctx, c2, 5, 11, 1, 4);
  },
  wall_brick: (ctx, c1, c2) => {
    px(ctx, O, 0, 0, 16, 16);
    px(ctx, c1, 1, 1, 14, 14);
    px(ctx, shade(c1, 1.2), 1, 1, 14, 1);
    for (const y of [4, 8, 12]) px(ctx, c2, 1, y, 14, 1);
    px(ctx, c2, 8, 1, 1, 3);
    px(ctx, c2, 4, 5, 1, 3);
    px(ctx, c2, 12, 5, 1, 3);
    px(ctx, c2, 8, 9, 1, 3);
    px(ctx, c2, 4, 13, 1, 2);
  },
  wall_iron: (ctx, c1, c2) => {
    px(ctx, O, 0, 0, 16, 16);
    px(ctx, c1, 1, 1, 14, 14);
    px(ctx, shade(c1, 1.2), 1, 1, 14, 2);
    px(ctx, c2, 1, 13, 14, 2);
    for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12]]) px(ctx, c2, x, y, 1, 1);
    px(ctx, c2, 7, 1, 2, 14);
  },
};

const STRUCT_DRAW: Record<string, (ctx: Ctx, c1: string, c2: string) => void> = {
  ...WALL_ROWS,
  fence: (ctx, c1, c2) => {
    px(ctx, O, 2, 3, 3, 11);
    px(ctx, c1, 3, 4, 1, 9);
    px(ctx, O, 11, 3, 3, 11);
    px(ctx, c1, 12, 4, 1, 9);
    for (const y of [5, 9]) {
      px(ctx, O, 1, y, 14, 3);
      px(ctx, c1, 1, y + 1, 14, 1);
    }
    px(ctx, c2, 1, 7, 14, 1);
  },
  window: (ctx, c1, c2) => {
    WALL_ROWS.wall_brick(ctx, c1, shade(c1, 0.7));
    px(ctx, O, 3, 3, 10, 10);
    px(ctx, c2, 4, 4, 8, 8);
    px(ctx, '#d8f0ff', 4, 4, 3, 3);
    px(ctx, O, 7, 4, 1, 8);
    px(ctx, O, 4, 7, 8, 1);
  },
  door_wood: (ctx, c1, c2) => {
    px(ctx, O, 2, 0, 12, 16);
    px(ctx, c1, 3, 1, 10, 15);
    px(ctx, c2, 3, 1, 10, 1);
    px(ctx, c2, 8, 1, 1, 15);
    px(ctx, PAL.fireLight, 10, 8, 2, 2);
    px(ctx, shade(c1, 1.25), 3, 2, 2, 13);
  },
  door_iron: (ctx, c1, c2) => {
    px(ctx, O, 2, 0, 12, 16);
    px(ctx, c1, 3, 1, 10, 15);
    px(ctx, shade(c1, 1.25), 3, 1, 10, 2);
    px(ctx, c2, 3, 6, 10, 1);
    px(ctx, c2, 3, 11, 10, 1);
    px(ctx, PAL.fireLight, 10, 8, 2, 2);
    for (const [x, y] of [[4, 3], [11, 3], [4, 13], [11, 13]]) px(ctx, c2, x, y, 1, 1);
  },
  bed_hay: (ctx, c1, c2) => {
    px(ctx, O, 1, 3, 14, 11);
    px(ctx, c1, 2, 4, 12, 9);
    for (const [x, y] of [[3, 5], [7, 6], [10, 5], [4, 9], [9, 10], [12, 8]]) px(ctx, c2, x, y, 2, 1);
    px(ctx, '#f0e0a0', 2, 4, 12, 1);
    px(ctx, PAL.pillow, 3, 5, 4, 2);
  },
  bed_wood: (ctx, c1, c2) => {
    px(ctx, O, 1, 2, 14, 13);
    px(ctx, c2, 2, 3, 12, 11);
    px(ctx, c1, 2, 7, 12, 7);
    px(ctx, shade(c1, 1.25), 2, 7, 12, 1);
    px(ctx, PAL.pillow, 3, 4, 5, 3);
    px(ctx, shade(c2, 0.7), 2, 13, 12, 1);
  },
  bed_comfy: (ctx, c1, c2) => {
    px(ctx, O, 1, 2, 14, 13);
    px(ctx, c2, 2, 3, 12, 11);
    px(ctx, c1, 2, 7, 12, 7);
    px(ctx, shade(c1, 1.3), 2, 7, 12, 1);
    px(ctx, PAL.fireLight, 2, 10, 12, 1);
    px(ctx, PAL.pillow, 3, 4, 4, 3);
    px(ctx, PAL.pillow, 8, 4, 4, 3);
    px(ctx, shade(c2, 0.7), 2, 13, 12, 1);
  },
  table: (ctx, c1, c2) => {
    px(ctx, O, 1, 3, 14, 11);
    px(ctx, c1, 2, 4, 12, 6);
    px(ctx, shade(c1, 1.25), 2, 4, 12, 1);
    px(ctx, c2, 2, 10, 12, 3);
    px(ctx, c2, 3, 10, 2, 4);
    px(ctx, c2, 11, 10, 2, 4);
  },
  chair: (ctx, c1, c2) => {
    px(ctx, O, 4, 2, 8, 12);
    px(ctx, c2, 5, 3, 6, 3);
    px(ctx, c1, 5, 7, 6, 3);
    px(ctx, c2, 5, 11, 1, 3);
    px(ctx, c2, 10, 11, 1, 3);
  },
  chest: (ctx, c1, c2) => {
    px(ctx, O, 1, 4, 14, 11);
    px(ctx, c1, 2, 5, 12, 9);
    px(ctx, shade(c1, 1.3), 2, 5, 12, 3);
    px(ctx, O, 2, 8, 12, 1);
    px(ctx, c2, 7, 7, 2, 3);
    px(ctx, shade(c1, 0.7), 2, 12, 12, 2);
  },
  torch: (ctx, c1, c2) => {
    px(ctx, O, 6, 6, 4, 9);
    px(ctx, c1, 7, 7, 2, 7);
    px(ctx, O, 5, 2, 6, 5);
    px(ctx, c2, 6, 3, 4, 3);
    px(ctx, PAL.fireLight, 7, 4, 2, 2);
  },
  statue: (ctx, c1, c2) => {
    px(ctx, O, 3, 12, 10, 3);
    px(ctx, c2, 4, 12, 8, 2);
    px(ctx, O, 5, 2, 6, 11);
    px(ctx, c1, 6, 3, 4, 3);
    px(ctx, c1, 5, 6, 6, 6);
    px(ctx, shade(c1, 1.3), 6, 3, 2, 8);
    px(ctx, c2, 9, 7, 1, 4);
  },
  flowerpot: (ctx, c1, c2) => {
    px(ctx, O, 4, 9, 8, 6);
    px(ctx, c1, 5, 10, 6, 4);
    px(ctx, PAL.pine, 8, 5, 1, 5);
    px(ctx, PAL.pineLight, 6, 6, 2, 1);
    px(ctx, c2, 5, 3, 2, 2);
    px(ctx, c2, 9, 4, 2, 2);
    px(ctx, PAL.flowerYellow, 8, 2, 2, 2);
  },
  rug: (ctx, c1, c2) => {
    px(ctx, O, 1, 3, 14, 11);
    px(ctx, c1, 2, 4, 12, 9);
    px(ctx, c2, 3, 5, 10, 1);
    px(ctx, c2, 3, 11, 10, 1);
    px(ctx, c2, 6, 7, 4, 3);
    px(ctx, shade(c1, 1.3), 7, 8, 2, 1);
  },
};

const EMBLEMS: Record<string, (ctx: Ctx) => void> = {
  fire: (ctx) => {
    px(ctx, O, 5, 4, 6, 8);
    px(ctx, PAL.fire, 6, 6, 4, 5);
    px(ctx, PAL.fireLight, 7, 8, 2, 3);
    px(ctx, PAL.fire, 7, 4, 2, 3);
  },
  tools: (ctx) => {
    px(ctx, '#d8d8d8', 4, 5, 8, 1);
    px(ctx, O, 4, 4, 1, 3);
    px(ctx, '#d8d8d8', 11, 4, 1, 3);
    px(ctx, PAL.woodLight, 6, 6, 1, 4);
  },
  saw: (ctx) => {
    px(ctx, '#d8dce0', 3, 5, 10, 2);
    for (let x = 3; x < 13; x += 2) px(ctx, '#d8dce0', x, 7, 1, 1);
    px(ctx, PAL.woodLight, 11, 4, 2, 3);
  },
  anvil: (ctx) => {
    px(ctx, O, 3, 4, 10, 4);
    px(ctx, '#8a8f98', 4, 5, 8, 2);
    px(ctx, O, 6, 8, 4, 3);
    px(ctx, '#6b7078', 6, 8, 4, 3);
    px(ctx, '#ffd070', 12, 3, 1, 1);
  },
  pot: (ctx) => {
    px(ctx, O, 4, 5, 8, 6);
    px(ctx, '#4a4a52', 5, 6, 6, 4);
    px(ctx, '#d8402e', 5, 5, 6, 1);
    px(ctx, '#ffffff', 6, 2, 1, 2);
    px(ctx, '#ffffff', 9, 3, 1, 2);
  },
  mill: (ctx) => {
    px(ctx, O, 6, 4, 4, 4);
    px(ctx, '#f4f1e6', 7, 5, 2, 2);
    px(ctx, '#f4f1e6', 3, 5, 3, 1);
    px(ctx, '#f4f1e6', 10, 7, 3, 1);
    px(ctx, '#f4f1e6', 7, 2, 1, 3);
    px(ctx, '#f4f1e6', 8, 8, 1, 3);
  },
  loom: (ctx) => {
    px(ctx, O, 3, 4, 10, 7);
    for (let x = 4; x < 12; x += 2) px(ctx, '#6a8ee8', x, 5, 1, 5);
    px(ctx, '#f4f1e6', 4, 7, 8, 1);
  },
  hide: (ctx) => {
    px(ctx, O, 4, 4, 8, 7);
    px(ctx, '#c89a5a', 5, 5, 6, 5);
    px(ctx, '#8a5a2c', 6, 7, 3, 1);
  },
  brick: (ctx) => {
    px(ctx, O, 3, 4, 10, 7);
    px(ctx, '#c8603e', 4, 5, 4, 2);
    px(ctx, '#c8603e', 9, 5, 3, 2);
    px(ctx, '#c8603e', 6, 8, 5, 2);
  },
  beer: (ctx) => {
    px(ctx, O, 5, 3, 6, 8);
    px(ctx, '#e8b030', 6, 5, 4, 5);
    px(ctx, '#ffffff', 6, 3, 4, 2);
  },
  cross: (ctx) => {
    px(ctx, '#d8402e', 7, 3, 2, 8);
    px(ctx, '#d8402e', 4, 6, 8, 2);
  },
};

export function structSprite(kind: number): HTMLCanvasElement {
  let c = structCache.get(kind);
  if (!c) {
    const def = STRUCTS[kind];
    const draw = STRUCT_DRAW[def.key];
    c = sprite((ctx) => {
      if (draw) {
        draw(ctx, def.c1, def.c2);
        return;
      }
      // Bancadas: caixa com tampo e o emblema da função.
      px(ctx, O, 1, 2, 14, 13);
      px(ctx, def.c1, 2, 3, 12, 11);
      px(ctx, shade(def.c1, 1.3), 2, 3, 12, 2);
      px(ctx, shade(def.c1, 0.7), 2, 12, 12, 2);
      px(ctx, def.c2, 2, 5, 12, 1);
      EMBLEMS[def.emblem ?? 'tools']?.(ctx);
    });
    structCache.set(kind, c);
  }
  return c;
}

const floorCache = new Map<number, HTMLCanvasElement>();
export function floorSprite(id: number): HTMLCanvasElement {
  let c = floorCache.get(id);
  if (!c) {
    const def = FLOORS[id];
    c = sprite((ctx) => {
      px(ctx, def.c1, 0, 0, 16, 16);
      if (def.key === 'floor_wood') {
        for (const y of [3, 7, 11, 15]) px(ctx, def.c2, 0, y, 16, 1);
        for (const [x, y] of [[4, 0], [11, 4], [6, 8], [13, 12]]) px(ctx, def.c2, x, y, 1, 3);
        px(ctx, shade(def.c1, 1.2), 0, 0, 16, 1);
      } else if (def.key === 'floor_stone') {
        px(ctx, def.c2, 0, 7, 16, 1);
        px(ctx, def.c2, 7, 0, 1, 7);
        px(ctx, def.c2, 3, 8, 1, 8);
        px(ctx, def.c2, 12, 8, 1, 8);
        px(ctx, shade(def.c1, 1.2), 0, 0, 16, 1);
      } else {
        for (const y of [3, 7, 11, 15]) px(ctx, def.c2, 0, y, 16, 1);
        for (const [x, y] of [[4, 0], [12, 0], [8, 4], [0, 4], [4, 8], [12, 8], [8, 12], [0, 12]]) px(ctx, def.c2, x, y, 1, 3);
      }
      px(ctx, 'rgba(0,0,0,0.12)', 0, 15, 16, 1);
    });
    floorCache.set(id, c);
  }
  return c;
}

// ---------------------------------------------------------------- plantas

const cropCache = new Map<string, HTMLCanvasElement>();

/** stage 0..3 (3 = madura). A forma e a cor madura vêm de data/crops. */
export function cropSprite(crop: number, stage: number): HTMLCanvasElement {
  const key = `${crop}:${stage}`;
  let c = cropCache.get(key);
  if (!c) {
    const def = CROPS[crop];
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
          if (def.shape === 'stalk') {
            px(ctx, def.color, x - 1, y - 3, 3, 4);
            px(ctx, shade(def.color, 1.3), x, y - 3, 1, 3);
          } else if (def.shape === 'puff') {
            disc(ctx, def.color, x, y - 1, 1);
            px(ctx, '#ffffff', x - 1, y - 2, 1, 1);
          } else if (def.shape === 'flower') {
            px(ctx, def.color, x - 1, y - 2, 3, 2);
            px(ctx, shade(def.color, 1.3), x, y - 3, 1, 1);
          } else if (def.shape === 'round') {
            px(ctx, def.color, x - 1, y + 2, 4, 3);
            px(ctx, shade(def.color, 1.25), x - 1, y + 2, 2, 1);
          } else if (def.shape === 'bush') {
            px(ctx, def.color, x - 1, y - 1, 2, 2);
            px(ctx, def.color, x + 1, y + 1, 2, 2);
          } else {
            px(ctx, def.color, x - 1, y - 1, 3, 2);
          }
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
const COAL_VARIANT = 5;

/** 4 variações por tipo de tile (+ pedra com minério), com ruído determinístico. */
function buildTileVariants(): HTMLCanvasElement[][] {
  return [Tile.Grass, Tile.Dirt, Tile.Stone, Tile.Water, ORE_VARIANT, COAL_VARIANT].map((type) => {
    const [dark, base, light] = TILE_COLORS[type === ORE_VARIANT || type === COAL_VARIANT ? Tile.Stone : type];
    return [0, 1, 2, 3].map((v) => {
      const rng = mulberry32(type * 31 + v + 1);
      return sprite((ctx) => {
        px(ctx, base, 0, 0, TILE, TILE);
        for (let i = 0; i < 16; i++) {
          px(ctx, rng() < 0.5 ? dark : light, Math.floor(rng() * TILE), Math.floor(rng() * TILE));
        }
        if (type === Tile.Stone || type === ORE_VARIANT || type === COAL_VARIANT) {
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
        if (type === COAL_VARIANT) {
          for (let i = 0; i < 6; i++) px(ctx, '#1e1a22', 2 + Math.floor(rng() * 11), 2 + Math.floor(rng() * 11), 2, 2);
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
    const ore = world.ore[i];
    const kind = t === Tile.Stone && ore ? (ore === 2 ? COAL_VARIANT : ORE_VARIANT) : t;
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

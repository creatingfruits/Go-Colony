import { CULTURES, CULTURE_LIST, type Culture, type Stance } from '../data/villages';
import { ITEMS, STRUCTS, FLOORS } from '../data/defs';
import { sizeRot } from '../data/structs';
import { CROPS } from '../data/crops';
import { DAY_TICKS } from './common';
import type { Game } from './game';
import { Random } from './rng';
import { findPath, pathPolicy } from './pathfinding';
import { CENTER_X, CENTER_Y, SURFACE_H, SURFACE_W, Tile } from './world';

/**
 * Aldeias: povoados com construções reais no mapa que se desenvolvem sozinhos (em ritmo parecido
 * com o do jogador), produzem e consomem recursos, se equipam e se relacionam entre si e com a colônia.
 */

export interface Village {
  id: number;
  name: string;
  culture: Culture;
  /** Centro (praça). */
  x: number;
  y: number;
  /** Passos de construção da cultura e quantos já foram feitos. */
  steps: string[];
  /** Quantos passos fazem a aldeia "completa"; os seguintes são expansões. */
  baseSteps: number;
  built: number;
  progress: number;
  /** Origem (canto superior esquerdo) de cada passo que usa terreno próprio, por índice do passo. */
  slots: Array<[number, number] | null>;
  pop: number;
  guards: number;
  /** Equipamento dos guardas: 0 nada, 1 couro, 2 ferro, 3 aço. */
  tier: number;
  stock: Record<string, number>;
  prosperity: number;
  /** Moedas da aldeia. */
  gold: number;
  /** Era: depois de construir tudo, a aldeia continua amadurecendo (mais produção, população e equipamento). */
  era: number;
  eraProgress: number;
  /** Fim da visita da última caravana (preços melhores enquanto dura). */
  caravanUntil: number;
  /** Relação com o jogador (−100..100). */
  relation: number;
  /** Em guerra declarada com a colônia. */
  war: boolean;
  allied: boolean;
  discovered: boolean;
  /** Último contato (tick). */
  contact: number;
  /** Relação com cada aldeia (índice = id) e guerras ativas entre aldeias. */
  rel: number[];
  wars: number[];
  fields: number[];
  towers: number[];
  /** Tiles logo fora de cada portão da muralha (ligam a vila ao mundo). */
  gates: number[];
  /** Pontos onde os aldeões vão (tile, tipo: house, field, plaza, market, tower, work:<chave>, barracks...). */
  points: Array<[number, string]>;
  houses: number;
  market: number;
  nextEcon: number;
  /** Controle de eventos (ticks da última carta, presente, caravana, batedor). */
  lastLetter: number;
  lastGift: number;
  lastCaravan: number;
  lastScout: number;
  /** Último cerco/ataque contra a colônia. */
  lastRaid: number;
  /** Festa na aldeia até este tick (-1 = sem festa) e quando foi a última. */
  festivalUntil: number;
  lastFestival: number;
  /** Total negociado com a colônia (em moedas). */
  trade: number;
}

export const MAX_VILLAGES = 10;
const CELL_W = 9;
const CELL_H = 8;
const RING_X = 24;
const RING_Y = 22;
const ECON_TICKS = 600;
/** Área reservada da aldeia (retângulo ao redor do centro): o jogador não constrói nem planta ali. */
export const LAND_X = 42;
export const LAND_Y = 39;

/** Este tile é terreno de alguma aldeia (ou a faixa de proteção em volta dela)? */
export function inVillageLand(g: Game, x: number, y: number): boolean {
  for (const v of g.villages) if (Math.abs(x - v.x) <= LAND_X && Math.abs(y - v.y) <= LAND_Y) return true;
  return false;
}

export const stanceOf = (v: Village): Stance => (v.war || v.relation <= -25 ? 'hostile' : v.relation >= 25 ? 'friendly' : 'neutral');

/** Força militar da aldeia (guardas × equipamento × disciplina da cultura). */
export const villageStrength = (v: Village): number => Math.round(v.guards * (1 + v.tier * 0.55) * CULTURES[v.culture].martial * 10) / 10;

export const villageLevel = (v: Village): number => Math.min(5, Math.floor(v.built / 5));

export const STRUCT_ID: Record<string, number> = {};
for (const s of Object.values(STRUCTS)) STRUCT_ID[s.key] = s.id;
export const FLOOR_ID: Record<string, number> = {};
for (const f of Object.values(FLOORS)) FLOOR_ID[f.key] = f.id;

// ------------------------------------------------------------------ construção no mapa

class Builder {
  /** Tiles alterados neste passo (índice, dono anterior): permite desfazer uma expansão inalcançável. */
  touched: Array<[number, number]> = [];

  constructor(
    private g: Game,
    private v: Village,
  ) {}

  private mark(i: number): void {
    this.touched.push([i, this.g.villageAt[i]]);
  }

  /** Desfaz o que o passo construiu (estruturas, pisos, plantações e a marca de dono). */
  undo(): void {
    const w = this.g.world;
    for (const [i, owner] of this.touched) {
      w.structure[i] = 0;
      w.anchor[i] = 0;
      w.rot[i] = 0;
      w.floor[i] = 0;
      w.crop[i] = 0;
      w.growth[i] = 0;
      this.g.villageAt[i] = owner;
      this.g.changed.push(i);
    }
    this.touched = [];
  }

  private ok(x: number, y: number): boolean {
    return x >= 2 && y >= 2 && x < SURFACE_W - 2 && y < SURFACE_H - 2;
  }

  /** Prepara o terreno: limpa árvores, aterra água/pedra e marca o tile como da aldeia. */
  area(x0: number, y0: number, w: number, h: number): void {
    const world = this.g.world;
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        if (!this.ok(x, y)) continue;
        const i = world.index(x, y);
        if (this.g.villageAt[i] !== 0 && this.g.villageAt[i] !== this.v.id) continue;
        world.trees[i] = 0;
        world.ore[i] = 0;
        world.designation[i] = 0;
        world.zone[i] = 0;
        const t = world.tiles[i];
        if (t === Tile.Water || t === Tile.Shallow || t === Tile.Stone || t === Tile.Sand) {
          world.tiles[i] = Tile.Grass;
          this.g.changed.push(i);
        }
        this.mark(i);
        this.g.villageAt[i] = this.v.id;
      }
    }
  }

  floor(key: string, x: number, y: number): void {
    if (!this.ok(x, y)) return;
    const id = FLOOR_ID[key];
    if (!id) return;
    const i = this.g.world.index(x, y);
    this.mark(i);
    this.g.world.floor[i] = id;
    this.g.changed.push(i);
  }

  /** Coloca uma estrutura (de vários tiles, se for o caso). Devolve o tile de referência ou -1. */
  struct(key: string, x: number, y: number, rot = 0): number {
    const id = STRUCT_ID[key];
    if (!id) return -1;
    const world = this.g.world;
    const [w, h] = sizeRot(id, rot);
    const tiles: number[] = [];
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        if (!this.ok(x + dx, y + dy)) return -1;
        const i = world.index(x + dx, y + dy);
        if (world.structure[i] !== 0) return -1;
        tiles.push(i);
      }
    }
    const ref = tiles[0];
    for (const i of tiles) {
      this.mark(i);
      world.structure[i] = id;
      world.anchor[i] = tiles.length > 1 ? ref + 1 : 0;
      world.rot[i] = tiles.length > 1 && rot ? 1 : 0;
      world.trees[i] = 0;
      this.g.villageAt[i] = this.v.id;
    }
    return ref;
  }

  /** Paredes ao redor de um retângulo, com porta e janelas. */
  hut(x: number, y: number, w: number, h: number, wall: string, doorX: number): void {
    for (let dx = 0; dx < w; dx++) {
      this.struct(wall, x + dx, y);
      if (dx === doorX) this.struct('door_wood', x + dx, y + h - 1);
      else this.struct(wall, x + dx, y + h - 1);
    }
    for (let dy = 1; dy < h - 1; dy++) {
      this.struct(wall, x, y + dy);
      this.struct(dy === 2 && w > 4 ? 'window' : wall, x + w - 1, y + dy);
    }
  }
}

interface PrefabCtx {
  b: Builder;
  g: Game;
  v: Village;
  ox: number;
  oy: number;
  arg: string;
}

type Prefab = { w: number; h: number; build: (c: PrefabCtx) => void };

const idx = (g: Game, x: number, y: number): number => g.world.index(x, y);
const point = (g: Game, v: Village, x: number, y: number, kind: string): void => {
  if (x >= 2 && y >= 2 && x < SURFACE_W - 2 && y < SURFACE_H - 2) v.points.push([g.world.index(x, y), kind]);
};

const PREFABS: Record<string, Prefab> = {
  plaza: {
    w: 5,
    h: 5,
    build: ({ b, g, v, ox, oy }) => {
      b.area(ox, oy, 5, 5);
      for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) b.floor('floor_stone', ox + x, oy + y);
      b.struct('fountain', ox + 1, oy + 1);
      for (const [x, y] of [[0, 0], [4, 0]]) b.struct('banner', ox + x, oy + y);
      for (const [x, y] of [[0, 4], [4, 4]]) b.struct('lamp_post', ox + x, oy + y);
      for (const [x, y] of [[3, 1], [3, 3], [1, 3]]) b.struct('flowerpot', ox + x, oy + y);
      point(g, v, ox + 2, oy + 3, 'plaza');
      point(g, v, ox + 3, oy + 2, 'plaza');
    },
  },
  house: {
    w: 6,
    h: 5,
    build: ({ b, g, v, ox, oy }) => {
      const c = CULTURES[v.culture];
      b.area(ox, oy, 6, 5);
      for (let y = 1; y < 4; y++) for (let x = 1; x < 5; x++) b.floor('floor_wood', ox + x, oy + y);
      b.hut(ox, oy, 6, 5, c.houseWall, 2);
      b.struct(c.bed, ox + 1, oy + 1);
      if (v.houses >= 1) b.struct(c.bed, ox + 4, oy + 1);
      b.struct('chest', ox + 3, oy + 1);
      b.struct('table', ox + 3, oy + 3);
      v.houses++;
      point(g, v, ox + 2, oy + 5, 'house');
      point(g, v, ox + 2, oy + 2, 'indoor');
    },
  },
  field: {
    w: 7,
    h: 5,
    build: ({ b, g, v, ox, oy }) => {
      const c = CULTURES[v.culture];
      b.area(ox, oy, 7, 5);
      for (let x = 0; x < 7; x++) {
        if (x !== 3) b.struct('fence', ox + x, oy + 4);
        b.struct('fence', ox + x, oy);
      }
      for (let y = 1; y < 4; y++) {
        for (let x = 1; x < 6; x++) {
          const i = idx(g, ox + x, oy + y);
          g.world.crop[i] = c.crop;
          g.world.growth[i] = Math.floor(g.vrng.next() * CROPS[c.crop].grow * 0.9);
          v.fields.push(i);
        }
      }
      point(g, v, ox + 3, oy + 2, 'field');
      point(g, v, ox + 2, oy + 1, 'field');
      point(g, v, ox + 4, oy + 3, 'field');
    },
  },
  storehouse: {
    w: 5,
    h: 4,
    build: ({ b, g, ox, oy, v }) => {
      b.area(ox, oy, 5, 4);
      for (let y = 1; y < 3; y++) for (let x = 1; x < 4; x++) b.floor('floor_stone', ox + x, oy + y);
      b.hut(ox, oy, 5, 4, CULTURES[v.culture].houseWall, 2);
      b.struct('chest', ox + 1, oy + 1);
      b.struct('chest', ox + 3, oy + 1);
      b.struct('chest', ox + 3, oy + 2);
      point(g, v, ox + 2, oy + 4, 'store');
    },
  },
  market: {
    w: 8,
    h: 4,
    build: ({ b, g, v, ox, oy }) => {
      b.area(ox, oy, 8, 4);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) b.floor('floor_stone', ox + x, oy + y);
      for (const x of [0, 3, 6]) {
        b.struct('table', ox + x, oy + 1);
        b.struct('chest', ox + x, oy + 2);
      }
      for (const x of [0, 3, 7]) b.struct('banner', ox + x, oy);
      b.struct('rug', ox + 4, oy + 3);
      if (v.market < 0) v.market = idx(g, ox + 4, oy + 3);
      point(g, v, ox + 2, oy + 3, 'market');
      point(g, v, ox + 5, oy + 3, 'market');
    },
  },
  tower: {
    w: 3,
    h: 3,
    build: ({ b, g, v, ox, oy }) => {
      b.area(ox, oy, 3, 3);
      const t = b.struct('tower', ox + 1, oy + 1);
      if (t >= 0) v.towers.push(t);
      b.struct('torch', ox, oy);
      b.struct('torch', ox + 2, oy + 2);
      point(g, v, ox + 1, oy + 2, 'tower');
    },
  },
  barracks: {
    w: 8,
    h: 5,
    build: ({ b, g, ox, oy, v }) => {
      b.area(ox, oy, 8, 5);
      for (let y = 1; y < 4; y++) for (let x = 1; x < 7; x++) b.floor('floor_wood', ox + x, oy + y);
      b.hut(ox, oy, 8, 5, CULTURES[v.culture].houseWall, 3);
      for (const x of [1, 2, 5, 6]) b.struct('bed_wood', ox + x, oy + 1);
      b.struct('table', ox + 3, oy + 3);
      b.struct('chest', ox + 3, oy + 1);
      b.struct('banner', ox + 4, oy + 1);
      point(g, v, ox + 3, oy + 5, 'barracks');
    },
  },
  yard: {
    w: 6,
    h: 5,
    build: ({ b, g, v, ox, oy }) => {
      b.area(ox, oy, 6, 5);
      point(g, v, ox + 2, oy + 2, 'yard');
      point(g, v, ox + 4, oy + 2, 'yard');
      for (const x of [1, 3, 5]) {
        b.struct('scarecrow', ox + x, oy + 1);
        b.struct('spikes', ox + x, oy + 3);
      }
      b.struct('banner', ox + 2, oy + 4);
    },
  },
  library: {
    w: 7,
    h: 5,
    build: ({ b, g, ox, oy, v }) => {
      b.area(ox, oy, 7, 5);
      for (let y = 1; y < 4; y++) for (let x = 1; x < 6; x++) b.floor('floor_stone', ox + x, oy + y);
      b.hut(ox, oy, 7, 5, CULTURES[v.culture].houseWall, 3);
      point(g, v, ox + 3, oy + 5, 'library');
      b.struct('bookshelf', ox + 1, oy + 1);
      b.struct('bookshelf', ox + 4, oy + 1);
      b.struct('arcane_table', ox + 2, oy + 3);
      b.struct('crystal_statue', ox + 5, oy + 3);
      b.struct('lantern', ox + 3, oy + 1);
    },
  },
  camp: {
    w: 6,
    h: 5,
    build: ({ b, g, v, ox, oy }) => {
      b.area(ox, oy, 6, 5);
      point(g, v, ox + 1, oy + 3, 'camp');
      point(g, v, ox + 3, oy + 1, 'camp');
      b.struct('campfire', ox + 2, oy + 2);
      b.struct('bed_hay', ox, oy + 1);
      b.struct('bed_hay', ox + 4, oy + 1);
      b.struct('bed_hay', ox + 5, oy + 3);
      b.struct('rug', ox + 3, oy + 3);
      for (const x of [0, 1, 4, 5]) b.struct('fence', ox + x, oy);
    },
  },
  workshop: {
    w: 7,
    h: 5,
    build: ({ b, g, ox, oy, v, arg }) => {
      b.area(ox, oy, 7, 5);
      const open = arg === 'campfire';
      for (let y = 1; y < 4; y++) for (let x = 1; x < 6; x++) b.floor('floor_stone', ox + x, oy + y);
      if (!open) b.hut(ox, oy, 7, 5, CULTURES[v.culture].houseWall, 3);
      const big = arg === 'mill';
      b.struct(arg, ox + 2, oy + (big ? 1 : 2));
      b.struct('chest', ox + 5, oy + 1);
      if (!open) b.struct('torch', ox + 1, oy + 1);
      point(g, v, ox + 3, oy + (open ? 4 : 5), `work:${arg}`);
    },
  },
};

/** Muralha de um lado da aldeia, com portão no meio. */
function wallSide(b: Builder, g: Game, v: Village, side: string): void {
  const c = CULTURES[v.culture];
  const wall = c.wall;
  const world = g.world;
  const put = (x: number, y: number, gate: boolean): void => {
    if (x < 2 || y < 2 || x >= SURFACE_W - 2 || y >= SURFACE_H - 2) return;
    const i = world.index(x, y);
    const t = world.tiles[i];
    if (t === Tile.Water || t === Tile.Stone || t === Tile.Shallow) return; // barreira natural
    world.trees[i] = 0;
    if (g.villageAt[i] !== 0 && g.villageAt[i] !== v.id) return;
    g.villageAt[i] = v.id;
    b.struct(gate ? (wall === 'battlement' || wall === 'wall_stone' ? 'gate_iron' : 'gate_wood') : wall, x, y);
    if (gate) {
      // Passagem livre dos dois lados do portão e rua até a praça.
      const dx = side === 'w' ? -1 : side === 'e' ? 1 : 0;
      const dy = side === 'n' ? -1 : side === 's' ? 1 : 0;
      carve(g, x + dx, y + dy, x + dx * 5, y + dy * 5);
      v.gates.push(world.index(x + dx * 5, y + dy * 5));
      carve(g, x - dx, y - dy, x - dx * 3, y - dy * 3);
      connect(g, v, world.index(x - dx, y - dy), 1e9);
      for (let k = 0; k < 4; k++) {
        const o = world.index(x + dx * (k + 1), y + dy * (k + 1));
        if (world.structure[o] === 0 && world.floor[o] === 0) {
          world.floor[o] = FLOOR_ID.floor_stone;
          g.changed.push(o);
        }
      }
    }
  };
  if (side === 'n' || side === 's') {
    const y = v.y + (side === 'n' ? -RING_Y : RING_Y);
    for (let x = v.x - RING_X; x <= v.x + RING_X; x++) put(x, y, x === v.x);
  } else {
    const x = v.x + (side === 'w' ? -RING_X : RING_X);
    for (let y = v.y - RING_Y; y <= v.y + RING_Y; y++) put(x, y, y === v.y);
  }
}


// ------------------------------------------------------------------ terreno, ruas e acesso

/** Nivela o terreno da aldeia: montanhas viram terra e lagos viram grama dentro e ao redor da muralha. */
function flattenSite(g: Game, v: Village): void {
  const w = g.world;
  const rx = RING_X + 3;
  const ry = RING_Y + 3;
  for (let dy = -ry; dy <= ry; dy++) {
    for (let dx = -rx; dx <= rx; dx++) {
      if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) > 1) continue;
      const x = v.x + dx;
      const y = v.y + dy;
      if (x < 2 || y < 2 || x >= SURFACE_W - 2 || y >= SURFACE_H - 2) continue;
      const i = w.index(x, y);
      const t = w.tiles[i];
      if (t === Tile.Stone) {
        w.tiles[i] = Tile.Dirt;
        w.ore[i] = 0;
        g.changed.push(i);
      } else if (t === Tile.Water || t === Tile.Shallow) {
        w.tiles[i] = Tile.Grass;
        g.changed.push(i);
      }
    }
  }
}

/** Abre caminho (aterra pedra/água, tira árvores) em linha reta de um ponto ao outro, em L. */
function carve(g: Game, ax: number, ay: number, bx: number, by: number): void {
  const w = g.world;
  const clear = (x: number, y: number): void => {
    if (!w.inBounds(x, y)) return;
    const i = w.index(x, y);
    w.trees[i] = 0;
    const t = w.tiles[i];
    if (t === Tile.Stone || t === Tile.Water || t === Tile.Shallow) {
      w.tiles[i] = t === Tile.Stone ? Tile.Dirt : Tile.Grass;
      w.ore[i] = 0;
      g.changed.push(i);
    }
  };
  for (let x = Math.min(ax, bx); x <= Math.max(ax, bx); x++) clear(x, ay);
  for (let y = Math.min(ay, by); y <= Math.max(ay, by); y++) clear(bx, y);
}

const plazaPoint = (v: Village): number | undefined => v.points.find(([, k]) => k === 'plaza')?.[0];

/** Pavimenta o caminho de um ponto da aldeia até a praça (evitando o terreno dos prédios que ainda vão ser feitos). */
function connect(g: Game, v: Village, tile: number, upto: number): void {
  const plaza = plazaPoint(v);
  if (plaza === undefined || plaza === tile) return;
  const w = g.world;
  const boxes: Array<[number, number, number, number]> = [];
  for (let k = upto + 1; k < v.steps.length; k++) {
    const slot = v.slots[k];
    const pf = PREFABS[v.steps[k].split(':')[0]];
    if (!slot || !pf) continue;
    boxes.push([slot[0] + Math.floor((CELL_W - pf.w) / 2), slot[1] + Math.floor((CELL_H - pf.h) / 2), pf.w, pf.h]);
  }
  const cost = (x: number, y: number): number => {
    for (const [bx, by, bw, bh] of boxes) if (x >= bx - 1 && x <= bx + bw && y >= by - 1 && y <= by + bh) return 14;
    return w.floor[w.index(x, y)] ? 0.6 : 1;
  };
  const sx = tile % w.width;
  const sy = Math.floor(tile / w.width);
  const tx = plaza % w.width;
  const ty = Math.floor(plaza / w.width);
  pathPolicy.allowCave = false;
  let path = findPath(w, sx, sy, tx, ty, 5000, { cost });
  if (!path) {
    // Preso por pedra, água ou árvores: abre uma passagem e tenta de novo.
    carve(g, sx, sy, tx, ty);
    path = findPath(w, sx, sy, tx, ty, 5000, { cost });
  }
  if (!path) {
    // Fora da muralha: abre caminho até o portão mais próximo.
    const gate = [...v.gates].sort((a, b) => Math.hypot((a % w.width) - sx, Math.floor(a / w.width) - sy) - Math.hypot((b % w.width) - sx, Math.floor(b / w.width) - sy))[0];
    if (gate !== undefined) {
      carve(g, sx, sy, gate % w.width, Math.floor(gate / w.width));
      path = findPath(w, sx, sy, tx, ty, 6000, { cost });
    }
  }
  if (!path) return;
  const floor = FLOOR_ID[v.culture === 'trade' || v.culture === 'arcane' ? 'floor_brick' : 'floor_stone'];
  for (const n of [tile, ...path]) {
    if (g.world.structure[n] !== 0 || g.world.floor[n] !== 0) continue;
    if (g.villageAt[n] !== 0 && g.villageAt[n] !== v.id) continue;
    g.world.floor[n] = floor;
    g.villageAt[n] = v.id;
    g.changed.push(n);
  }
}

/** A aldeia é toda alcançável a partir da praça? Devolve os pontos que ficaram isolados (para testes e correções). */
export function unreachablePoints(g: Game, v: Village): number[] {
  const plaza = plazaPoint(v);
  if (plaza === undefined) return [];
  const w = g.world;
  const out: number[] = [];
  pathPolicy.allowCave = false;
  for (const [t] of v.points) {
    if (t === plaza) continue;
    if (!findPath(w, plaza % w.width, Math.floor(plaza / w.width), t % w.width, Math.floor(t / w.width), 14000)) out.push(t);
  }
  return out;
}

/** Constrói o passo `i` da aldeia. */
function buildStep(g: Game, v: Village, i: number): void {
  const [kind, arg = ''] = v.steps[i].split(':');
  const b = new Builder(g, v);
  if (kind === 'wall') {
    wallSide(b, g, v, arg);
    return;
  }
  const prefab = PREFABS[kind];
  const slot = v.slots[i];
  if (!prefab || !slot) return;
  // Expansões só em terreno bom (sem aterrar lagos nem montanhas); senão o passo é pulado.
  if (i >= v.baseSteps && landScore(g, slot[0] + 4, slot[1] + 4, 4) < 0.7) return;
  // Centraliza a construção dentro da célula.
  const ox = slot[0] + Math.floor((CELL_W - prefab.w) / 2);
  const oy = slot[1] + Math.floor((CELL_H - prefab.h) / 2);
  const first = v.points.length;
  const saved = { houses: v.houses, fields: v.fields.length, towers: v.towers.length, market: v.market };
  prefab.build({ b, g, v, ox, oy, arg });
  // Rua da entrada do prédio até a praça (e terreno limpo, se algo bloquear).
  for (const [tile, k] of v.points.slice(first)) if (kind !== 'plaza' && k !== 'indoor') connect(g, v, tile, i);
  // Expansões fora da muralha só ficam se os moradores conseguirem chegar lá (nada de prédio inacessível).
  if (i >= v.baseSteps) {
    const plaza = plazaPoint(v);
    const w = g.world;
    pathPolicy.allowCave = false;
    const blocked = plaza !== undefined && v.points.slice(first).some(([t, k]) => k !== 'indoor' && !findPath(w, plaza % w.width, Math.floor(plaza / w.width), t % w.width, Math.floor(t / w.width), 9000));
    if (blocked) {
      b.undo();
      v.points.length = first;
      v.houses = saved.houses;
      v.fields.length = saved.fields;
      v.towers.length = saved.towers;
      v.market = saved.market;
    }
  }
}

// ------------------------------------------------------------------ geração

const landScore = (g: Game, x: number, y: number, r: number): number => {
  const w = g.world;
  let ok = 0;
  let n = 0;
  for (let dy = -r; dy <= r; dy += 2) {
    for (let dx = -r; dx <= r; dx += 2) {
      n++;
      if (!w.inBounds(x + dx, y + dy)) continue;
      const t = w.tiles[w.index(x + dx, y + dy)];
      if (t === Tile.Grass || t === Tile.Dirt) ok++;
    }
  }
  return ok / n;
};

/** Células do anel externo (fora da muralha), onde a aldeia se expande com o tempo. */
function outerCellOrigins(): Array<[number, number]> {
  const cells: Array<{ cx: number; cy: number; d: number }> = [];
  for (let cy = -4; cy <= 4; cy++) for (let cx = -4; cx <= 4; cx++) if (Math.max(Math.abs(cx), Math.abs(cy)) === 4) cells.push({ cx, cy, d: cx * cx * 0.7 + cy * cy });
  cells.sort((a, b) => a.d - b.d);
  return cells.map((c) => [c.cx * CELL_W - 4, c.cy * CELL_H - 3] as [number, number]);
}

/** Passos de expansão (depois de terminar a vila): subúrbios com casas, campos e prédios da cultura. */
function expansionSteps(culture: Culture): string[] {
  const common = ['house', 'field', 'house', 'storehouse', 'tower', 'house', 'field', 'house'];
  const extra: Record<Culture, string[]> = {
    military: ['barracks', 'yard', 'tower', 'barracks'],
    trade: ['market', 'storehouse', 'market', 'house'],
    farming: ['field', 'field', 'workshop:mill', 'house'],
    arcane: ['library', 'library', 'workshop:arcane_table', 'house'],
    mining: ['workshop:smithy', 'workshop:furnace', 'storehouse', 'house'],
    hunters: ['camp', 'camp', 'workshop:tannery', 'camp'],
  };
  return [...common, ...extra[culture]];
}

function cellOrigins(): Array<[number, number]> {
  const cells: Array<{ cx: number; cy: number; d: number }> = [];
  for (let cy = -2; cy <= 2; cy++) for (let cx = -2; cx <= 2; cx++) if (cx !== 0 || cy !== 0) cells.push({ cx, cy, d: cx * cx * 0.7 + cy * cy });
  cells.sort((a, b) => a.d - b.d);
  return cells.map((c) => [c.cx * CELL_W - 4, c.cy * CELL_H - 3] as [number, number]);
}

/** Cria as aldeias ao redor do mapa (posições, culturas, relações) e já constrói o começo de cada uma. */
export function createVillages(g: Game, count = MAX_VILLAGES): void {
  const rng = g.vrng;
  const placed: Village[] = [];
  const nameUsed = new Set<string>();
  const cultures: Culture[] = [...CULTURE_LIST];
  for (let i = cultures.length; i < count; i++) cultures.push(CULTURE_LIST[rng.int(CULTURE_LIST.length)]);
  // embaralha mantendo todas as culturas na frente
  for (let i = cultures.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [cultures[i], cultures[j]] = [cultures[j], cultures[i]];
  }
  for (let k = 0; k < count; k++) {
    let best: { x: number; y: number; score: number } | null = null;
    for (let tries = 0; tries < 160; tries++) {
      const ang = (k / count) * Math.PI * 2 + (rng.next() - 0.5) * 0.7;
      const rr = 72 + rng.next() * 85;
      const x = Math.round(CENTER_X + Math.cos(ang) * rr * 1.25);
      const y = Math.round(CENTER_Y + Math.sin(ang) * rr);
      if (x < RING_X + 4 || y < RING_Y + 4 || x >= SURFACE_W - RING_X - 4 || y >= SURFACE_H - RING_Y - 4) continue;
      if (placed.some((p) => Math.hypot(p.x - x, p.y - y) < 62)) continue;
      const score = landScore(g, x, y, 16) - Math.hypot(x - CENTER_X, y - CENTER_Y) * 0.0005;
      if (!best || score > best.score) best = { x, y, score };
      if (score > 0.9) break;
    }
    if (!best || best.score < 0.55) continue;
    const culture = cultures[k];
    const def = CULTURES[culture];
    const free = def.names.filter((n) => !nameUsed.has(n));
    const name = free[rng.int(free.length)] ?? `${def.name} ${k + 1}`;
    nameUsed.add(name);
    const v: Village = {
      id: placed.length + 1,
      name,
      culture,
      x: best.x,
      y: best.y,
      steps: [...def.build],
      baseSteps: def.build.length,
      built: 0,
      progress: 0,
      slots: [],
      pop: 6,
      guards: 2,
      tier: 0,
      stock: {},
      prosperity: 1,
      gold: 60 + rng.int(80),
      era: 0,
      eraProgress: 0,
      caravanUntil: -1,
      relation: Math.round(def.startRelation[0] + rng.next() * (def.startRelation[1] - def.startRelation[0])),
      war: false,
      allied: false,
      discovered: false,
      contact: -99999,
      rel: [],
      wars: [],
      fields: [],
      towers: [],
      gates: [],
      points: [],
      houses: 0,
      market: -1,
      nextEcon: 0,
      lastLetter: -99999,
      lastGift: -99999,
      lastCaravan: -99999,
      lastScout: -99999,
      lastRaid: -99999,
      festivalUntil: -1,
      lastFestival: -99999,
      trade: 0,
    };
    // Reserva um terreno por passo (as muralhas não usam).
    const cells = cellOrigins();
    const outer = outerCellOrigins();
    v.baseSteps = v.steps.length;
    v.steps.push(...expansionSteps(culture));
    let c = 0;
    let oc = 0;
    v.slots = v.steps.map((s, i) => {
      const kind = s.split(':')[0];
      if (kind === 'wall') return null;
      if (kind === 'plaza') return [v.x - 4, v.y - 3] as [number, number];
      const o = i < v.baseSteps ? cells[c++ % cells.length] : outer[oc++ % outer.length];
      return [v.x + o[0], v.y + o[1]] as [number, number];
    });
    for (const [item, perDay] of Object.entries(def.production)) v.stock[item] = Math.round(perDay * (1 + rng.next() * 2));
    v.stock.potato = (v.stock.potato ?? 0) + 20;
    v.stock.bread = (v.stock.bread ?? 0) + 6;
    placed.push(v);
    g.villages.push(v);
    clearTrees(g, v);
    flattenSite(g, v);
    // Já começa com algumas construções (como uma aldeia que existe há alguns dias).
    const start = 4 + rng.int(7);
    for (let s = 0; s < start && s < v.steps.length; s++) {
      buildStep(g, v, s);
      v.built++;
    }
    v.pop = 6 + Math.round(v.built * 1.1) + rng.int(3);
    refreshCounts(v);
  }
  // Relações entre aldeias: afinidade das culturas + sorte; guerras para as mais hostis.
  const n = g.villages.length;
  for (const a of g.villages) a.rel = new Array(n + 1).fill(0);
  for (const a of g.villages) {
    for (const b of g.villages) {
      if (b.id <= a.id) continue;
      const base = (CULTURES[a.culture].affinity[b.culture] ?? 0) + (CULTURES[b.culture].affinity[a.culture] ?? 0);
      const r = Math.max(-90, Math.min(90, Math.round(base + (rng.next() - 0.5) * 70 - (CULTURES[a.culture].aggression + CULTURES[b.culture].aggression) * 18)));
      a.rel[b.id] = r;
      b.rel[a.id] = r;
      if (r <= -48 && rng.next() < 0.5) {
        a.wars.push(b.id);
        b.wars.push(a.id);
      }
    }
  }
}

/** Tira as árvores do terreno da aldeia (elipse do tamanho da muralha), deixando a mata só de fora. */
function clearTrees(g: Game, v: Village): void {
  const w = g.world;
  for (let dy = -RING_Y; dy <= RING_Y; dy++) {
    for (let dx = -RING_X; dx <= RING_X; dx++) {
      if ((dx * dx) / (RING_X * RING_X) + (dy * dy) / (RING_Y * RING_Y) > 1) continue;
      const x = v.x + dx;
      const y = v.y + dy;
      if (x < 2 || y < 2 || x >= SURFACE_W - 2 || y >= SURFACE_H - 2) continue;
      const i = w.index(x, y);
      w.trees[i] = 0;
      w.ore[i] = 0;
    }
  }
}

/** Recalcula contagens derivadas (guardas, limites). */
export function refreshCounts(v: Village): void {
  const def = CULTURES[v.culture];
  const barracks = v.steps.slice(0, v.built).filter((s) => s === 'barracks' || s === 'camp' || s === 'yard').length;
  v.guards = Math.max(2, Math.round(v.pop * def.guardRatio * (1 + barracks * 0.06)));
}

// ------------------------------------------------------------------ desenvolvimento

const FOOD_ITEMS = Object.keys(ITEMS).filter((k) => ITEMS[k].food && !ITEMS[k].mood).sort((a, b) => (ITEMS[a].food ?? 0) - (ITEMS[b].food ?? 0));

const stepCost = (built: number): number => 2200 + 160 * built;

/** Quantos tiers de equipamento o nível permite. */
const maxTier = (v: Village): number => {
  const lvl = villageLevel(v);
  const bonus = v.culture === 'military' || v.culture === 'mining' ? 1 : 0;
  return Math.min(3, (lvl >= 5 ? 2 : lvl >= 4 ? 1 : lvl >= 2 ? 1 : 0) + (lvl >= 3 ? bonus : 0) + (v.era >= 2 ? 1 : 0));
};

export function economyTick(g: Game, v: Village): void {
  const def = CULTURES[v.culture];
  const frac = ECON_TICKS / DAY_TICKS;
  const lvl = villageLevel(v);
  // Produção
  for (const [item, perDay] of Object.entries(def.production)) {
    if (item === 'steel' && lvl < 3) continue;
    const add = perDay * 0.6 * frac * (v.pop / 12) * (1 + lvl * 0.15 + v.era * 0.1) * v.prosperity;
    v.stock[item] = Math.min(400, (v.stock[item] ?? 0) + add);
  }
  // Campos colhidos entregam comida
  let fieldFood = 0;
  const w = g.world;
  for (const i of v.fields) {
    const cr = w.crop[i];
    if (cr === 0 && g.vrng.next() < 0.5) {
      // Sem ninguém para plantar (aldeia longe de nós): a lavoura é replantada sozinha.
      w.crop[i] = def.crop;
      w.growth[i] = 0;
    } else if (cr > 0) {
      w.growth[i] = Math.min(CROPS[cr].grow, w.growth[i] + Math.round((ECON_TICKS * 10) / 3));
      if (w.growth[i] >= CROPS[cr].grow) {
        fieldFood += CROPS[cr].yield;
        v.stock[CROPS[cr].item] = Math.min(400, (v.stock[CROPS[cr].item] ?? 0) + CROPS[cr].yield);
        w.growth[i] = 0;
      }
    }
  }
  // A mata em volta se renova: a aldeia planta árvores novas fora da muralha (os lenhadores não esgotam a floresta).
  for (let k = 0; k < 3; k++) {
    const x = v.x + Math.round((g.vrng.next() - 0.5) * 2 * (LAND_X - 2));
    const y = v.y + Math.round((g.vrng.next() - 0.5) * 2 * (LAND_Y - 2));
    if (Math.abs(x - v.x) < RING_X + 2 && Math.abs(y - v.y) < RING_Y + 2) continue;
    if (x < 3 || y < 3 || x >= SURFACE_W - 3 || y >= SURFACE_H - 3) continue;
    const i = w.index(x, y);
    const t = w.tiles[i];
    if ((t === Tile.Grass || t === Tile.Dirt) && !w.trees[i] && !w.structure[i] && g.villageAt[i] === 0 && !w.zone[i]) w.trees[i] = 1 + ((i * 7) % 3);
  }
  // Subsistência: hortas, coleta e caça mantêm o povo (agrícolas têm excedente; mineradoras e militares dependem mais de comércio).
  const SELF: Record<Culture, number> = { military: 0.85, trade: 0.9, farming: 1.7, arcane: 0.95, mining: 0.85, hunters: 1.05 };
  const staple = v.culture === 'hunters' ? 'meat' : 'potato';
  v.stock[staple] = Math.min(400, (v.stock[staple] ?? 0) + (v.pop * 0.9 * frac * SELF[v.culture] * v.prosperity) / Math.max(0.4, (ITEMS[staple].food ?? 20) / 25));
  // Consumo de comida (come primeiro o que vale menos)
  let need = v.pop * 0.9 * frac;
  for (const t of FOOD_ITEMS) {
    if (need <= 0) break;
    const have = v.stock[t] ?? 0;
    if (have <= 0) continue;
    const eat = Math.min(have, need / Math.max(0.4, (ITEMS[t].food ?? 20) / 25));
    v.stock[t] = have - eat;
    need -= eat * Math.max(0.4, (ITEMS[t].food ?? 20) / 25);
  }
  const hungry = need > 0.25;
  v.prosperity = Math.max(0.55, Math.min(1.4, v.prosperity + (hungry ? -0.04 : 0.012)));
  // População
  const cap = 6 + v.houses * 4 + v.era * 3 + v.steps.slice(0, v.built).filter((s) => s === 'camp').length * 3;
  if (hungry && g.vrng.next() < 0.3) v.pop = Math.max(4, v.pop - 1);
  else if (!hungry && v.pop < cap && g.vrng.next() < 0.35) v.pop++;
  // Equipamento: sobe de nível com os insumos do estoque ou, se faltarem, comprando com moedas.
  const next = v.tier + 1;
  if (next <= maxTier(v)) {
    const per = [0, 1.2, 1.6, 1.6][next];
    const item = ['', 'leather', 'ingot', 'steel'][next];
    const cost = Math.ceil(v.guards * per);
    const goldCost = v.guards * [0, 8, 14, 24][next];
    if ((v.stock[item] ?? 0) >= cost) {
      v.stock[item] -= cost;
      v.tier = next;
    } else if (v.gold >= goldCost) {
      v.gold -= goldCost;
      v.tier = next;
    }
  }
  // Consumo interno: tudo que a aldeia guarda vai sendo usado, vendido ou estragando (evita estoques infinitos).
  for (const k of Object.keys(v.stock)) v.stock[k] *= 0.97;
  // Depois de construir tudo, a aldeia amadurece por eras.
  if (v.built >= v.steps.length && v.era < 6) {
    v.eraProgress += ECON_TICKS * def.growth * v.prosperity;
    if (v.eraProgress >= DAY_TICKS * 4) {
      v.eraProgress = 0;
      v.era++;
      if (v.discovered) g.log(`${def.icon} ${v.name} prosperou: agora é uma aldeia de ${['', 'segunda', 'terceira', 'quarta', 'quinta', 'sexta', 'sétima'][v.era]} era.`, 'info');
    }
  }
  v.gold = Math.max(0, v.gold + Math.round(v.pop * 0.12 * v.prosperity * (1 + lvl * 0.1) - v.guards * 0.2));
  // Recursos nunca ficam negativos
  for (const k of Object.keys(v.stock)) if (v.stock[k] < 0.001) v.stock[k] = 0;
  refreshCounts(v);
  void fieldFood;
}

/** Chamada a cada tick: desenvolve as aldeias em ritmo parecido com o do jogador. */
export function updateVillages(g: Game): void {
  if (g.tick % 20 !== 0) return;
  for (const v of g.villages) {
    const def = CULTURES[v.culture];
    if (g.tick >= v.nextEcon) {
      v.nextEcon = g.tick + ECON_TICKS + (v.id * 17) % 60;
      economyTick(g, v);
    }
    if (v.built < v.steps.length) {
      v.progress += 20 * def.growth * v.prosperity * (v.war ? 0.6 : 1);
      const need = stepCost(v.built);
      if (v.progress >= need) {
        v.progress -= need;
        buildStep(g, v, v.built);
        v.built++;
        refreshCounts(v);
      }
    }
  }
}

/** Aldeia mais próxima do ponto (ou null). */
export function villageNear(g: Game, x: number, y: number, r: number): Village | null {
  let best: Village | null = null;
  let bd = r;
  for (const v of g.villages) {
    const d = Math.hypot(v.x - x, v.y - y);
    if (d <= bd) {
      bd = d;
      best = v;
    }
  }
  return best;
}

export const newVillageRng = (seed: number): Random => new Random(seed ^ 0x51ed270b);

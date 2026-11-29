import { DAY_TICKS, manhattan } from './common';
import { damageColonist } from './combat';
import type { Game } from './game';
import type { Animal, AnimalKind, Rect } from './types';
import { CENTER_X, CENTER_Y, SURFACE_H, SURFACE_W, Tile } from './world';

export interface AnimalType {
  name: string;
  hp: number;
  /** Ticks por tile ao fugir (e +3 ao passear). */
  move: number;
  /** Distância em que percebe um colono. */
  flee: number;
  color: string;
}

export const ANIMAL_TYPES: Record<AnimalKind, AnimalType> = {
  rabbit: { name: 'Coelho', hp: 6, move: 3, flee: 5, color: '#c8b8a0' },
  deer: { name: 'Cervo', hp: 22, move: 3, flee: 7, color: '#a8743c' },
  boar: { name: 'Javali', hp: 34, move: 4, flee: 6, color: '#6a5040' },
};

/** Quantidade máxima de animais selvagens na superfície. */
export const WILDLIFE_CAP = 90;

const STEPS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const roamable = (g: Game, x: number, y: number): boolean => {
  const w = g.world;
  if (x < 1 || y < 1 || x >= SURFACE_W - 1 || y >= SURFACE_H - 1 || !w.isWalkable(x, y)) return false;
  if (g.villageAt[w.index(x, y)] !== 0) return false; // os bichos não entram nas aldeias
  const t = w.tiles[w.index(x, y)];
  return t === Tile.Grass || t === Tile.Dirt || t === Tile.Sand;
};

export function spawnAnimal(g: Game, kind: AnimalKind, x: number, y: number): Animal {
  const t = ANIMAL_TYPES[kind];
  const a: Animal = {
    id: g.nextId++,
    kind,
    x,
    y,
    fx: x,
    fy: y,
    t: 1,
    facing: g.rng.int(2) ? 1 : -1,
    hp: t.hp,
    maxHp: t.hp,
    cd: 0,
    flash: -999,
    marked: false,
    panic: 0,
    rest: 0,
    home: g.world.index(x, y),
  };
  g.animals.push(a);
  return a;
}

/** Bandos de animais espalhados pelo mapa, longe do ponto de partida. */
export function populateWildlife(g: Game): void {
  const kinds: Array<[AnimalKind, number, number]> = [
    ['rabbit', 26, 3],
    ['deer', 12, 3],
    ['boar', 9, 2],
  ];
  for (const [kind, herds, size] of kinds) {
    for (let h = 0; h < herds; h++) spawnHerd(g, kind, size, 20);
  }
}

/** Cria um bando em um ponto livre a pelo menos `minDist` dos colonos. Devolve quantos nasceram. */
export function spawnHerd(g: Game, kind: AnimalKind, size: number, minDist: number): number {
  for (let tries = 0; tries < 80; tries++) {
    const x = 6 + g.rng.int(SURFACE_W - 12);
    const y = 6 + g.rng.int(SURFACE_H - 12);
    if (!roamable(g, x, y)) continue;
    if (Math.abs(x - CENTER_X) + Math.abs(y - CENTER_Y) < minDist) continue;
    if (g.colonists.some((c) => manhattan(c.x, c.y, x, y) < minDist)) continue;
    let n = 0;
    for (let k = 0; k < size; k++) {
      const hx = x + g.rng.int(5) - 2;
      const hy = y + g.rng.int(5) - 2;
      if (roamable(g, hx, hy) && !g.animals.some((o) => o.x === hx && o.y === hy)) {
        spawnAnimal(g, kind, hx, hy);
        n++;
      }
    }
    if (n > 0) return n;
  }
  return 0;
}

/** A cada dia, a natureza repõe os bandos que foram caçados. */
export function respawnWildlife(g: Game): void {
  if (g.animals.length >= WILDLIFE_CAP) return;
  const roll = g.rng.int(10);
  const kind: AnimalKind = roll < 5 ? 'rabbit' : roll < 8 ? 'deer' : 'boar';
  spawnHerd(g, kind, kind === 'boar' ? 1 + g.rng.int(2) : 2 + g.rng.int(2), 24);
}

/** Marca (ou desmarca) para caça os animais dentro do retângulo. Devolve quantos mudaram. */
export function designateHunt(g: Game, rect: Rect, mark: boolean): number {
  const x0 = Math.min(rect.x0, rect.x1);
  const x1 = Math.max(rect.x0, rect.x1);
  const y0 = Math.min(rect.y0, rect.y1);
  const y1 = Math.max(rect.y0, rect.y1);
  let n = 0;
  for (const a of g.animals) {
    if (a.x < x0 || a.x > x1 || a.y < y0 || a.y > y1 || a.marked === mark) continue;
    a.marked = mark;
    n++;
  }
  return n;
}

export function killAnimal(g: Game, a: Animal): void {
  g.emit({ k: 'death', x: a.x + 0.5, y: a.y, foe: true });
  g.animals = g.animals.filter((k) => k !== a);
  if (a.kind === 'rabbit') {
    g.produce('meat', 2, a.x, a.y);
    if (g.rng.next() < 0.4) g.placeItem('hide', 1, a.x, a.y);
  } else if (a.kind === 'deer') {
    g.produce('meat', 5, a.x, a.y);
    g.placeItem('hide', 2, a.x, a.y);
  } else {
    g.produce('meat', 4, a.x, a.y);
    g.placeItem('hide', 1 + g.rng.int(2), a.x, a.y);
  }
}

export function updateAnimal(g: Game, a: Animal): void {
  const T = ANIMAL_TYPES[a.kind];
  if (a.cd > 0) a.cd--;
  if (a.rest > 0) a.rest--;
  const slow = a.panic > 0 ? 0 : 3;
  if (a.t < 1) {
    a.t = Math.min(1, a.t + 1 / (T.move + slow));
    return;
  }
  let near = null as null | (typeof g.colonists)[number];
  let bd = 99;
  for (const c of g.colonists) {
    if (c.x >= SURFACE_W) continue;
    const d = manhattan(a.x, a.y, c.x, c.y);
    if (d < bd) {
      bd = d;
      near = c;
    }
  }
  const hurt = a.hp < a.maxHp;
  const step = (nx: number, ny: number): boolean => {
    if (!roamable(g, nx, ny) || g.animals.some((o) => o !== a && o.x === nx && o.y === ny)) return false;
    if (g.colonists.some((c) => c.x === nx && c.y === ny)) return false;
    if (nx !== a.x) a.facing = nx > a.x ? 1 : -1;
    a.fx = a.x;
    a.fy = a.y;
    a.x = nx;
    a.y = ny;
    a.t = 0;
    return true;
  };

  // Javali ferido revida.
  if (a.kind === 'boar' && hurt && near && bd <= 9) {
    if (near.x !== a.x) a.facing = near.x > a.x ? 1 : -1;
    if (bd === 1) {
      if (a.cd <= 0) {
        damageColonist(g, near, 4 + g.rng.int(3));
        a.cd = 14;
      }
      return;
    }
    const best = STEPS.map(([dx, dy]) => [a.x + dx, a.y + dy] as const).sort((p, q) => manhattan(p[0], p[1], near.x, near.y) - manhattan(q[0], q[1], near.x, near.y));
    for (const [nx, ny] of best) if (step(nx, ny)) return;
    return;
  }

  // Animais marcados ou feridos fogem de quem se aproxima, mas se cansam.
  if (near && (a.marked || hurt) && bd <= T.flee && a.rest <= 0) {
    if (a.panic <= 0) a.panic = 6 + g.rng.int(5);
    const best = STEPS.map(([dx, dy]) => [a.x + dx, a.y + dy] as const).sort((p, q) => manhattan(q[0], q[1], near.x, near.y) - manhattan(p[0], p[1], near.x, near.y));
    for (const [nx, ny] of best) {
      if (step(nx, ny)) {
        a.panic--;
        if (a.panic <= 0) a.rest = 40; // exausto: para e vira alvo fácil
        return;
      }
    }
    a.rest = 20; // encurralado
    return;
  }
  if (a.panic > 0 && !near) a.panic = 0;

  // Passeio calmo perto de casa.
  if (g.tick % 22 === a.id % 22 && g.rng.int(100) < 70) {
    const [dx, dy] = STEPS[g.rng.int(4)];
    const hx = a.home % g.world.width;
    const hy = Math.floor(a.home / g.world.width);
    if (manhattan(a.x + dx, a.y + dy, hx, hy) <= 12) step(a.x + dx, a.y + dy);
  }
}

export const WILDLIFE_RESPAWN_TICKS = DAY_TICKS;

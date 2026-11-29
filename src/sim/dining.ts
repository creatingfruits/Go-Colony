import { CHAIR_ID } from '../data/structs';
import { DAY_TICKS, manhattan } from './common';
import type { Game } from './game';
import { Tile } from './world';
import type { Colonist } from './types';

/**
 * Onde comer: os colonos preferem sentar numa cadeira junto de uma mesa (de preferência com
 * gente por perto) ou comer no próprio quarto; sem nada disso, ao menos perto de outras pessoas.
 */

export type DiningKind = 'table' | 'room' | 'company';
export interface DiningSpot {
  tile: number;
  kind: DiningKind;
}

/** Colonos acordados e livres de combate perto de (x, y), sem contar `self`. */
export function peopleNear(g: Game, self: Colonist, x: number, y: number, r: number): number {
  let n = 0;
  for (const k of g.colonists) {
    if (k === self || k.sleeping || k.fighting) continue;
    if (g.world.inCave(k.x) !== g.world.inCave(x)) continue;
    if (manhattan(k.x, k.y, x, y) <= r) n++;
  }
  return n;
}

function tableTiles(g: Game): Set<number> {
  const out = new Set<number>();
  for (const t of g.cache.table) for (const f of g.footprintAt(t).length ? g.footprintAt(t) : [t]) out.add(f);
  return out;
}

const nearTable = (g: Game, tables: Set<number>, tile: number, r: number): boolean => {
  const w = g.world;
  const x = tile % w.width;
  const y = Math.floor(tile / w.width);
  for (const t of tables) if (manhattan(x, y, t % w.width, Math.floor(t / w.width)) <= r) return true;
  return false;
};

const free = (g: Game, c: Colonist, i: number): boolean => {
  const w = g.world;
  if (g.claims.has(`seat:${i}`) || g.inForeignRoom(c, i) || g.isUnreachable('seat', i)) return false;
  if (w.tiles[i] === Tile.Water || w.trees[i]) return false;
  return w.isWalkable(i % w.width, Math.floor(i / w.width));
};

/** Melhor lugar para comer (ou null: come onde a comida está). `maxDist` limita a caminhada. */
export function findDiningSpot(g: Game, c: Colonist, maxDist: number): DiningSpot | null {
  const w = g.world;
  const tables = tableTiles(g);
  let best: { tile: number; kind: DiningKind; score: number } | null = null;
  const consider = (tile: number, kind: DiningKind, base: number): void => {
    const x = tile % w.width;
    const y = Math.floor(tile / w.width);
    const d = manhattan(c.x, c.y, x, y);
    if (d > maxDist || w.inCave(x) !== w.inCave(c.x)) return;
    const people = peopleNear(g, c, x, y, 5);
    const score = base + Math.min(24, people * 8) - d * 0.8 + (g.roomOwner[tile] === c.id ? 12 : 0);
    if (!best || score > best.score) best = { tile, kind, score };
  };
  // Cadeiras: junto de mesa valem muito; soltas, pouco.
  for (const i of g.cache.chair) {
    if (!free(g, c, i)) continue;
    consider(i, 'table', nearTable(g, tables, i, 2) ? 60 : 24);
  }
  // Em pé/encostado na mesa (quando falta cadeira).
  for (const t of tables) {
    const x = t % w.width;
    const y = Math.floor(t / w.width);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!w.inBounds(x + dx, y + dy)) continue;
      const n = w.index(x + dx, y + dy);
      if (!w.structure[n] && free(g, c, n)) consider(n, 'table', 36);
    }
  }
  // O próprio quarto: ao lado da cama.
  if (c.bed >= 0 && g.roomOwner[c.bed] === c.id) {
    const x = c.bed % w.width;
    const y = Math.floor(c.bed / w.width);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!w.inBounds(x + dx, y + dy)) continue;
      const n = w.index(x + dx, y + dy);
      if (g.roomOwner[n] === c.id && !w.structure[n] && free(g, c, n)) consider(n, 'room', 46);
    }
  }
  // Sem móveis: junto de alguém.
  if (!best) {
    for (const k of g.colonists) {
      if (k === c || k.sleeping || k.fighting || manhattan(k.x, k.y, c.x, c.y) > maxDist) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!w.inBounds(k.x + dx, k.y + dy)) continue;
        const n = w.index(k.x + dx, k.y + dy);
        if (!w.structure[n] && free(g, c, n)) consider(n, 'company', 20);
      }
    }
  }
  return best ? { tile: (best as { tile: number }).tile, kind: (best as { kind: DiningKind }).kind } : null;
}

export interface MealContext {
  buff: { label: string; mood: number } | null;
  social: boolean;
}

/** Como foi a refeição, pelo lugar onde o colono está agora. */
export function mealContext(g: Game, c: Colonist): MealContext {
  const w = g.world;
  const here = w.index(c.x, c.y);
  const tables = tableTiles(g);
  const seated = w.structure[here] === CHAIR_ID && nearTable(g, tables, here, 2);
  const atTable = nearTable(g, tables, here, 1);
  const company = peopleNear(g, c, c.x, c.y, 4) > 0;
  if (seated) return { buff: { label: 'Comeu sentado à mesa', mood: 7 }, social: company };
  if (g.roomOwner[here] === c.id) return { buff: { label: 'Comeu no próprio quarto', mood: 5 }, social: false };
  if (atTable) return { buff: { label: 'Comeu à mesa', mood: 4 }, social: company };
  if (company) return { buff: { label: 'Comeu em companhia', mood: 3 }, social: true };
  // Existe mesa na colônia mas o colono comeu em pé e sozinho: leve desconforto.
  if (tables.size > 0 || g.cache.chair.length > 0) return { buff: { label: 'Comeu em pé, sozinho', mood: -3 }, social: false };
  return { buff: null, social: false };
}

export const MEAL_BUFF_TICKS = DAY_TICKS / 2;

import { ITEMS, STRUCTS } from '../data/defs';
import { BREAKABLE } from '../data/structs';
import { DAY_TICKS, manhattan, skillLevel } from './common';
import { armorReduction, weaponOf, wear } from './gear';
import type { Game } from './game';
import { efficiency } from './needs';
import { findPath } from './pathfinding';
import type { Colonist, Enemy, EnemyKind } from './types';
import { Tile } from './world';

export interface EnemyType {
  name: string;
  hp: number;
  dmg: [number, number];
  cd: number;
  range: number;
  /** Ticks por tile (maior = mais lento). */
  move: number;
  color: string;
}

export const ENEMY_TYPES: Record<EnemyKind, EnemyType> = {
  raider: { name: 'Saqueador', hp: 25, dmg: [4, 6], cd: 10, range: 1, move: 5, color: '#b03030' },
  archer: { name: 'Arqueiro', hp: 18, dmg: [3, 5], cd: 14, range: 6, move: 5, color: '#5a7a2a' },
  brute: { name: 'Bruto', hp: 55, dmg: [8, 11], cd: 14, range: 1, move: 7, color: '#6a3a8a' },
};

export function spawnEnemy(g: Game, x: number, y: number, kind: EnemyKind = 'raider'): Enemy {
  const t = ENEMY_TYPES[kind];
  const e: Enemy = {
    id: g.nextId++,
    kind,
    x,
    y,
    fx: x,
    fy: y,
    t: 1,
    facing: -1,
    hp: t.hp,
    maxHp: t.hp,
    path: [],
    cd: 0,
    repath: 0,
    flash: -999,
    stuck: 0,
  };
  g.enemies.push(e);
  return e;
}

/** Invasores chegam pelas bordas; a composição cresce com o tempo e o nível. */
export function spawnRaid(g: Game): void {
  const w = g.world;
  const days = g.tick / DAY_TICKS;
  const n = 2 + g.mission.level + Math.floor(days / 6);
  const side = g.rng.int(4);
  let spawned = 0;
  const counts: Record<string, number> = {};
  for (let tries = 0; tries < 300 && spawned < n; tries++) {
    const p = g.rng.int(w.width - 8) + 4;
    const x = side === 0 ? 1 : side === 1 ? w.width - 2 : p;
    const y = side === 2 ? 1 : side === 3 ? w.height - 2 : p;
    if (!w.isWalkable(x, y) || g.enemies.some((e) => e.x === x && e.y === y)) continue;
    const roll = g.rng.next();
    const kind: EnemyKind = roll < 0.15 && days > 6 ? 'brute' : roll < 0.4 && days > 3 ? 'archer' : 'raider';
    spawnEnemy(g, x, y, kind);
    counts[kind] = (counts[kind] ?? 0) + 1;
    spawned++;
  }
  if (spawned > 0) {
    const parts = Object.entries(counts).map(([k, v]) => `${v} ${ENEMY_TYPES[k as EnemyKind].name.toLowerCase()}(s)`);
    g.log(`Ataque! ${parts.join(', ')} se aproximam.`, 'bad');
  }
}

export function nearestEnemy(g: Game, x: number, y: number, max: number): { enemy: Enemy; dist: number } | null {
  let best: Enemy | null = null;
  let bestD = max;
  for (const e of g.enemies) {
    const d = manhattan(x, y, e.x, e.y);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best ? { enemy: best, dist: bestD } : null;
}

/** Aplica dano a um colono, reduzido pela armadura (que também se desgasta). */
export function damageColonist(g: Game, c: Colonist, raw: number): void {
  const dmg = Math.max(1, Math.round(raw * (1 - armorReduction(c))));
  c.hp -= dmg;
  c.flash = g.tick;
  g.emit({ k: 'damage', x: c.x + 0.5, y: c.y, amount: dmg, foe: false });
  for (const slot of ['body', 'head', 'shield'] as const) if (c.equip[slot] && g.rng.int(2) === 0) wear(g, c, slot, 1);
}

export function damageStruct(g: Game, idx: number, dmg: number): void {
  const w = g.world;
  const kind = w.structure[idx];
  if (!kind) return;
  const hp = (g.structHp.get(idx) ?? STRUCTS[kind].hp) - dmg;
  if (hp <= 0) {
    w.structure[idx] = 0;
    g.structHp.delete(idx);
    g.bills.delete(idx);
    g.emit({ k: 'crash', x: (idx % w.width) + 0.5, y: Math.floor(idx / w.width) + 0.5 });
    g.log(`${STRUCTS[kind].name} foi destruída!`, 'bad');
    g.refreshCache();
  } else {
    g.structHp.set(idx, hp);
  }
}

export function killEnemy(g: Game, e: Enemy): void {
  g.emit({ k: 'death', x: e.x + 0.5, y: e.y, foe: true });
  g.enemies = g.enemies.filter((k) => k !== e);
  g.stats.kills++;
  // Espólios: outra forma de obter couro, ferro e armas.
  const roll = g.rng.next();
  if (roll < 0.55) g.placeItem('hide', 1 + g.rng.int(2), e.x, e.y);
  if (roll > 0.8) g.placeItem('ingot', 1, e.x, e.y);
  if (g.rng.next() < 0.18) g.placeItem(e.kind === 'archer' ? 'bow' : e.kind === 'brute' ? 'club' : 'knife', 1, e.x, e.y, Math.floor((ITEMS.club.dur ?? 80) * 0.5));
  if (e.kind === 'archer' && g.rng.next() < 0.5) g.placeItem('arrow', 3 + g.rng.int(5), e.x, e.y);
  if (g.enemies.length === 0) g.log('O ataque foi repelido!', 'good');
}

/** Colono ataca (corpo a corpo ou à distância) ou se aproxima do invasor. */
export function colonistAttack(g: Game, c: Colonist, e: Enemy, dist: number): void {
  const wp = weaponOf(c);
  let range = wp.range;
  let dmg = wp.dmg;
  if (wp.needsAmmo && g.countItem('arrow') <= 0) {
    range = 1;
    dmg = 2;
  }
  if (e.x !== c.x) c.facing = e.x > c.x ? 1 : -1;
  if (dist <= range) {
    c.path = [];
    if (c.cd <= 0) {
      const ranged = range > 1 && wp.needsAmmo;
      if (ranged) g.consume('arrow', 1);
      const lvl = skillLevel(c.skills.combat);
      const total = Math.max(1, Math.round((dmg + g.rng.int(3)) * (1 + lvl * 0.05) * efficiency(c).mult));
      e.hp -= total;
      e.flash = g.tick;
      c.cd = wp.cd;
      g.emit({ k: 'damage', x: e.x + 0.5, y: e.y, amount: total, foe: true });
      if (ranged) g.emit({ k: 'shot', x: c.x + 0.5, y: c.y + 0.4, tx: e.x + 0.5, ty: e.y + 0.4 });
      wear(g, c, 'weapon', 1);
      g.addXp(c, 'combat', 3);
      if (e.hp <= 0) killEnemy(g, e);
    }
    return;
  }
  if (c.path.length === 0 || g.tick % 6 === 0) c.path = findPath(g.world, c.x, c.y, e.x, e.y, 2500) ?? [];
  if (c.path.length > 1 && !g.moveTo(c, c.path.shift()!)) c.path = [];
}

export function updateEnemy(g: Game, e: Enemy): void {
  const T = ENEMY_TYPES[e.kind];
  const w = g.world;
  if (e.cd > 0) e.cd--;
  if (e.t < 1) {
    e.t = Math.min(1, e.t + 1 / T.move);
    return;
  }
  let target: Colonist | null = null;
  let bestD = Infinity;
  for (const c of g.colonists) {
    const d = manhattan(e.x, e.y, c.x, c.y);
    if (d < bestD) {
      bestD = d;
      target = c;
    }
  }
  if (!target) return;
  if (target.x !== e.x) e.facing = target.x > e.x ? 1 : -1;
  const roll = () => T.dmg[0] + g.rng.int(T.dmg[1] - T.dmg[0] + 1);

  if (T.range > 1 && bestD <= T.range) {
    // Arqueiros param a distância e atiram.
    if (e.cd <= 0) {
      damageColonist(g, target, roll());
      e.cd = T.cd;
      g.emit({ k: 'shot', x: e.x + 0.5, y: e.y + 0.4, tx: target.x + 0.5, ty: target.y + 0.4 });
    }
    return;
  }
  if (bestD === 1) {
    if (e.cd <= 0) {
      damageColonist(g, target, roll());
      e.cd = T.cd;
    }
    return;
  }

  e.repath--;
  if (e.path.length === 0 || e.repath <= 0) {
    // Invasores atravessam paredes e portas (destruindo-as), mas preferem caminhos livres.
    const breakable = (x: number, y: number): boolean => {
      if (!w.inBounds(x, y)) return false;
      const i = w.index(x, y);
      return w.tiles[i] !== Tile.Water && w.tiles[i] !== Tile.Stone && !w.trees[i] && BREAKABLE[w.structure[i]] === 1;
    };
    e.path =
      findPath(w, e.x, e.y, target.x, target.y, 3500, {
        passable: (x, y) => w.isWalkable(x, y) || breakable(x, y),
        cost: (x, y) => (w.isWalkable(x, y) ? 1 : 9),
      }) ?? [];
    e.repath = 15;
    e.stuck = e.path.length === 0 ? e.stuck + 1 : 0;
    if (e.stuck > 40) {
      // Sem caminho até os colonos há muito tempo: o invasor desiste e vai embora.
      g.enemies = g.enemies.filter((k) => k !== e);
      if (g.enemies.length === 0) g.log('Os invasores restantes desistiram do ataque.', 'good');
      return;
    }
  }
  if (e.path.length > 1) {
    const next = e.path[0];
    const nx = next % w.width;
    const ny = Math.floor(next / w.width);
    if (w.isWalkable(nx, ny)) {
      e.path.shift();
      e.fx = e.x;
      e.fy = e.y;
      e.x = nx;
      e.y = ny;
      e.t = 0;
    } else if (w.structure[next] && BREAKABLE[w.structure[next]]) {
      // Há uma parede no caminho: ataca-a.
      if (e.cd <= 0) {
        damageStruct(g, next, roll() * 2);
        e.cd = T.cd;
      }
    } else {
      e.path = [];
    }
  }
}

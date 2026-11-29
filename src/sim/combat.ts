import { ITEMS, STRUCTS } from '../data/defs';
import { BREAKABLE, SPIKES_ID, TOWER_ID } from '../data/structs';
import { traitOf } from '../data/traits';
import { manhattan, skillLevel } from './common';
import { armorReduction, weaponOf, wear } from './gear';
import type { Game } from './game';
import { efficiency } from './needs';
import { findPath } from './pathfinding';
import { killAnimal } from './wildlife';
import { hasStatus, hurtEnemy, revertForm, tickStatus } from './magic';
import type { Animal, Colonist, Enemy, EnemyKind } from './types';
import { SURFACE_H, SURFACE_W, Tile } from './world';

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
  raider: { name: 'Saqueador', hp: 32, dmg: [5, 8], cd: 10, range: 1, move: 7, color: '#b03030' },
  archer: { name: 'Arqueiro', hp: 24, dmg: [4, 6], cd: 14, range: 6, move: 7, color: '#5a7a2a' },
  brute: { name: 'Bruto', hp: 75, dmg: [10, 14], cd: 14, range: 1, move: 9, color: '#6a3a8a' },
  // Criaturas do subsolo
  spider: { name: 'Aranha das cavernas', hp: 20, dmg: [3, 5], cd: 8, range: 1, move: 3, color: '#3a2a4a' },
  bat: { name: 'Morcego', hp: 10, dmg: [2, 3], cd: 6, range: 1, move: 2, color: '#4a3a5a' },
  goblin: { name: 'Goblin', hp: 32, dmg: [5, 8], cd: 10, range: 1, move: 5, color: '#4a7a3a' },
  golem: { name: 'Golem de pedra', hp: 120, dmg: [12, 16], cd: 16, range: 1, move: 9, color: '#8a8f98' },
};

const CAVE_KINDS: ReadonlyArray<EnemyKind> = ['spider', 'bat', 'goblin', 'golem'];

/** Quanto os invasores ficam mais fortes (vida e dano) conforme a colônia envelhece. */
export function raidScale(g: Game): number {
  return 1 + Math.min(1.1, (g.tick / 2400) * 0.03);
}

export function spawnEnemy(g: Game, x: number, y: number, kind: EnemyKind = 'raider', scale = 1): Enemy {
  const t = ENEMY_TYPES[kind];
  const hp = Math.round(t.hp * scale);
  const e: Enemy = {
    id: g.nextId++,
    kind,
    x,
    y,
    fx: x,
    fy: y,
    t: 1,
    facing: -1,
    hp,
    maxHp: hp,
    path: [],
    cd: 0,
    repath: 0,
    flash: -999,
    stuck: 0,
    cave: CAVE_KINDS.includes(kind) && g.world.inCave(x),
    home: g.world.index(x, y),
    status: [],
    ...(scale > 1 ? { pow: 1 + (scale - 1) * 0.6 } : {}),
  };
  g.enemies.push(e);
  return e;
}

/** Invasores chegam pelas bordas; a composição cresce com o tempo e o nível. */
/** Quantos invasores a próxima investida traz. */
export function raidSize(g: Game): number {
  // Cresce com o tempo, com o nível da missão e com o tamanho da colônia.
  return 3 + g.mission.level + Math.floor(g.tick / 12000) + Math.floor(g.colonists.length / 4);
}

export const SIDE_NAME = ['oeste', 'leste', 'norte', 'sul'] as const;

/** De onde as invasões vêm: ~100 tiles da colônia (ou a borda, se mais perto), no lado indicado. */
export function raidAnchor(g: Game, side: 0 | 1 | 2 | 3, dist = 100): { x: number; y: number } {
  const cx = Math.round(g.colony.x);
  const cy = Math.round(g.colony.y);
  const dx = side === 0 ? -1 : side === 1 ? 1 : 0;
  const dy = side === 2 ? -1 : side === 3 ? 1 : 0;
  return { x: Math.max(3, Math.min(SURFACE_W - 4, cx + dx * dist)), y: Math.max(3, Math.min(SURFACE_H - 4, cy + dy * dist)) };
}

export function spawnRaid(g: Game, side: 0 | 1 | 2 | 3 = g.rng.int(4) as 0 | 1 | 2 | 3, n: number = raidSize(g)): number {
  const w = g.world;
  const days = g.tick / 2400;
  const scale = raidScale(g);
  let spawned = 0;
  const anchor = raidAnchor(g, side);
  const counts: Record<string, number> = {};
  for (let tries = 0; tries < 300 && spawned < n; tries++) {
    const lat = g.rng.int(61) - 30;
    const back = g.rng.int(9) - 4;
    const x = Math.max(2, Math.min(SURFACE_W - 3, anchor.x + (side < 2 ? back : lat)));
    const y = Math.max(2, Math.min(SURFACE_H - 3, anchor.y + (side < 2 ? lat : back)));
    if (!w.isWalkable(x, y) || g.villageAt[w.index(x, y)] !== 0 || g.enemies.some((e) => e.x === x && e.y === y)) continue;
    const roll = g.rng.next();
    const kind: EnemyKind = roll < 0.2 && days > 5 ? 'brute' : roll < 0.45 && days > 2 ? 'archer' : 'raider';
    spawnEnemy(g, x, y, kind, scale);
    counts[kind] = (counts[kind] ?? 0) + 1;
    spawned++;
  }
  if (spawned > 0) {
    const parts = Object.entries(counts).map(([k, v]) => `${v} ${ENEMY_TYPES[k as EnemyKind].name.toLowerCase()}(s)`);
    g.log(`INVASÃO pelo ${SIDE_NAME[side]}! ${parts.join(', ')} se aproximam.`, 'bad');
  }
  return spawned;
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
  const dmg = Math.max(1, Math.round(raw * (1 - armorReduction(c)) * (hasStatus(c, 'ward') ? 0.6 : 1) * (traitOf(c.id) === 'tough' ? 0.85 : 1)));
  if (c.form) {
    // Metamorfo: a criatura leva o golpe; quando cai, o mago volta inteiro.
    c.form.hp -= dmg;
    c.flash = g.tick;
    g.emit({ k: 'damage', x: c.x + 0.5, y: c.y, amount: dmg, foe: false });
    if (c.form.hp <= 0) revertForm(g, c, 'A forma de criatura foi destruída.');
    return;
  }
  c.hp -= dmg;
  c.flash = g.tick;
  g.emit({ k: 'damage', x: c.x + 0.5, y: c.y, amount: dmg, foe: false });
  for (const slot of ['body', 'head', 'shield'] as const) if (c.equip[slot] && g.rng.int(2) === 0) wear(g, c, slot, 1);
}

export function damageStruct(g: Game, idx: number, dmg: number): void {
  const w = g.world;
  idx = w.anchorOf(idx);
  const kind = w.structure[idx];
  if (!kind) return;
  const hp = (g.structHp.get(idx) ?? STRUCTS[kind].hp) - dmg;
  if (hp <= 0) {
    for (const t of w.footprint(idx)) {
      w.structure[t] = 0;
      w.anchor[t] = 0;
      w.rot[t] = 0;
    }
    w.structure[idx] = 0;
    g.structHp.delete(idx);
    g.bills.delete(idx);
    g.spillChest(idx);
    if (kind === TOWER_ID) g.evictTower(idx);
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
  if (e.village) {
    const loot = 2 + g.rng.int(5);
    g.gold += loot;
    g.emit({ k: 'gain', x: e.x + 0.5, y: e.y - 0.4, text: `+${loot} 🪙`, color: '#ffd23f' });
  }
  for (const f of g.formations) if (f.target === e.id) f.kills++;
  g.corpses.push({ x: e.x, y: e.y, kind: e.kind, tick: g.tick });
  if (g.corpses.length > 14) g.corpses.shift();
  // Espólios: outra forma de obter couro, ferro, armas, seda e gemas.
  const roll = g.rng.next();
  if (e.kind === 'spider') {
    if (roll < 0.8) g.placeItem('silk', 1 + g.rng.int(3), e.x, e.y);
  } else if (e.kind === 'bat') {
    if (roll < 0.4) g.placeItem('hide', 1, e.x, e.y);
  } else if (e.kind === 'goblin') {
    if (roll < 0.35) g.placeItem('gem', 1, e.x, e.y);
    if (roll > 0.55) g.placeItem('ingot', 1 + g.rng.int(2), e.x, e.y);
    if (g.rng.next() < 0.2) g.placeItem('knife', 1, e.x, e.y, 120);
  } else if (e.kind === 'golem') {
    g.placeItem('gem', 2 + g.rng.int(3), e.x, e.y);
    g.placeItem('ingot', 3, e.x, e.y);
    g.placeItem('stone', 8, e.x, e.y);
  } else {
    if (roll < 0.55) g.placeItem('hide', 1 + g.rng.int(2), e.x, e.y);
    if (roll > 0.8) g.placeItem('ingot', 1, e.x, e.y);
    if (g.rng.next() < 0.18) g.placeItem(e.kind === 'archer' ? 'bow' : e.kind === 'brute' ? 'club' : 'knife', 1, e.x, e.y, Math.floor((ITEMS.club.dur ?? 80) * 0.5));
    if (e.kind === 'archer' && g.rng.next() < 0.5) g.placeItem('arrow', 3 + g.rng.int(5), e.x, e.y);
  }
  if (!e.cave && !e.poi && !g.enemies.some((k) => !k.cave && !k.poi)) g.log('O ataque foi repelido!', 'good');
}

/** Colono ataca (corpo a corpo ou à distância) ou se aproxima do invasor. */
export interface AttackOpts {
  /** Não persegue (atirador em torre). */
  stationary?: boolean;
  rangeBonus?: number;
  dmgMult?: number;
}

export function colonistAttack(g: Game, c: Colonist, e: Enemy | Animal, dist: number, opts: AttackOpts = {}): void {
  const wp = weaponOf(c);
  let range = wp.range;
  let dmg = wp.dmg;
  if (wp.needsAmmo && g.countItem('arrow') <= 0) {
    range = 1;
    dmg = 2;
  }
  if (opts.stationary) {
    // Do alto da torre: arco ganha alcance; quem não tem arma de longe atira pedras.
    if (range === 1) {
      range = 5;
      dmg = 3;
    } else range += opts.rangeBonus ?? 0;
  }
  if (e.x !== c.x) c.facing = e.x > c.x ? 1 : -1;
  if (dist <= range) {
    c.path = [];
    if (c.cd <= 0) {
      const ranged = range > 1 && wp.needsAmmo && wp.range > 1;
      if (ranged) g.consume('arrow', 1);
      const lvl = skillLevel(c.skills.combat);
      const total = Math.max(1, Math.round((dmg + g.rng.int(3)) * (1 + lvl * 0.05) * efficiency(c).mult * (opts.dmgMult ?? 1) * (hasStatus(c, 'bless') ? 1.25 : 1)));
      e.hp -= total;
      e.flash = g.tick;
      c.cd = wp.cd;
      g.emit({ k: 'damage', x: e.x + 0.5, y: e.y, amount: total, foe: true });
      if (ranged) g.emit({ k: 'shot', x: c.x + 0.5, y: c.y + 0.4, tx: e.x + 0.5, ty: e.y + 0.4 });
      if (!c.form) wear(g, c, 'weapon', 1);
      g.addXp(c, 'combat', 3);
      if (e.hp <= 0) {
        if ('marked' in e) killAnimal(g, e);
        else killEnemy(g, e);
      }
    }
    return;
  }
  if (opts.stationary) return;
  if (c.path.length === 0 || g.tick % 6 === 0) c.path = findPath(g.world, c.x, c.y, e.x, e.y, 2500) ?? [];
  if (c.path.length > 1 && !g.moveTo(c, c.path.shift()!)) c.path = [];
}

/** Espinhos machucam quem pisa e vão se gastando. */
function triggerTrap(g: Game, e: Enemy): void {
  const i = g.world.index(e.x, e.y);
  if (g.world.structure[i] !== SPIKES_ID) return;
  e.hp -= 8;
  e.flash = g.tick;
  g.emit({ k: 'damage', x: e.x + 0.5, y: e.y, amount: 8, foe: true });
  damageStruct(g, i, 7);
  if (e.hp <= 0) killEnemy(g, e);
}

/** Ataca um aliado invocado colado no inimigo. Devolve true se atacou. */
function hitMinion(g: Game, e: Enemy, T: EnemyType, roll: () => number, prefer: boolean): boolean {
  const m = g.minions.find((k) => Math.abs(k.x - e.x) + Math.abs(k.y - e.y) <= 1);
  if (!m || e.cd > 0 || (!prefer && g.rng.int(100) >= 40)) return false;
  const dmg = roll();
  m.hp -= dmg;
  m.flash = g.tick;
  e.cd = T.cd;
  g.emit({ k: 'damage', x: m.x + 0.5, y: m.y, amount: dmg, foe: false });
  return true;
}

/** Foge de quem está mais perto (medo). */
function fearStep(g: Game, e: Enemy): void {
  const w = g.world;
  let from: { x: number; y: number } | null = null;
  let bd = Infinity;
  for (const c of g.colonists) {
    const d = manhattan(e.x, e.y, c.x, c.y);
    if (d < bd) {
      bd = d;
      from = c;
    }
  }
  if (!from) return;
  let best: [number, number] | null = null;
  let far = bd;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = e.x + dx;
    const y = e.y + dy;
    const d = manhattan(x, y, from.x, from.y);
    if (w.isWalkable(x, y) && (!e.cave || w.inCave(x)) && d > far && !g.enemies.some((k) => k !== e && k.x === x && k.y === y)) {
      far = d;
      best = [x, y];
    }
  }
  if (best) {
    e.facing = best[0] > e.x ? 1 : -1;
    e.fx = e.x;
    e.fy = e.y;
    e.x = best[0];
    e.y = best[1];
    e.t = 0;
  }
  e.path = [];
}

export function updateEnemy(g: Game, e: Enemy): void {
  const T = ENEMY_TYPES[e.kind];
  const w = g.world;
  tickStatus(g, e, (kind, power) => {
    if (kind === 'burn') hurtEnemy(g, e, power);
  });
  if (!g.enemies.includes(e)) return;
  if (hasStatus(e, 'frozen')) return;
  if (e.cd > 0) e.cd--;
  if (e.t < 1) {
    e.t = Math.min(1, e.t + 1 / (T.move * (hasStatus(e, 'slow') ? 2 : 1)));
    return;
  }
  // Cerco: o exército espera em formação até a hora do ataque.
  if (e.hold) {
    if (g.tick < e.hold.until) {
      if (e.x !== e.hold.x || e.y !== e.hold.y) {
        const p = findPath(w, e.x, e.y, e.hold.x, e.hold.y, 600);
        const n = p?.[0];
        if (n !== undefined) {
          e.fx = e.x;
          e.fy = e.y;
          e.x = n % w.width;
          e.y = Math.floor(n / w.width);
          e.t = 0;
        }
      }
      return;
    }
    e.hold = undefined;
  }
  if (hasStatus(e, 'fear')) {
    fearStep(g, e);
    return;
  }
  if (e.cave) {
    updateMonster(g, e, T);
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
  const roll = () => Math.max(1, Math.round((T.dmg[0] + g.rng.int(T.dmg[1] - T.dmg[0] + 1)) * (hasStatus(e, 'weak') ? 0.6 : 1) * (e.pow ?? 1)));

  if (T.range > 1 && bestD <= T.range) {
    // Arqueiros param a distância e atiram.
    if (e.cd <= 0) {
      // Quem está no alto de uma torre leva metade do dano das flechas.
      damageColonist(g, target, target.inTower >= 0 ? Math.ceil(roll() / 2) : roll());
      e.cd = T.cd;
      g.emit({ k: 'shot', x: e.x + 0.5, y: e.y + 0.4, tx: target.x + 0.5, ty: target.y + 0.4 });
    }
    return;
  }
  if (bestD === 1) {
    if (e.cd <= 0) {
      // Corpo a corpo não alcança o atirador na torre: ataca a própria torre.
      if (target.inTower >= 0) damageStruct(g, target.inTower, roll() * 2);
      else damageColonist(g, target, roll());
      e.cd = T.cd;
    }
    return;
  }

  if (hitMinion(g, e, T, roll, bestD > 1)) return;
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
  if (e.path.length > 1 && !hasStatus(e, 'root')) {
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
      triggerTrap(g, e);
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

/**
 * Criaturas do subsolo: ficam perto de casa e só atacam quem se aproxima (alcance de
 * "faro" maior para morcegos). Morcegos voam de forma errática.
 */
function updateMonster(g: Game, e: Enemy, T: EnemyType): void {
  const w = g.world;
  const aggro = e.kind === 'bat' ? 12 : e.kind === 'golem' ? 7 : 9;
  let target: Colonist | null = null;
  let bestD = aggro + 1;
  for (const c of g.colonists) {
    if (!w.inCave(c.x)) continue;
    const d = manhattan(e.x, e.y, c.x, c.y);
    if (d < bestD) {
      bestD = d;
      target = c;
    }
  }
  const cavePassable = (x: number, y: number) => w.inCave(x) && w.isWalkable(x, y);
  const step = (nx: number, ny: number): boolean => {
    if (!cavePassable(nx, ny) || hasStatus(e, 'root') || g.enemies.some((k) => k !== e && k.x === nx && k.y === ny)) return false;
    if (nx !== e.x) e.facing = nx > e.x ? 1 : -1;
    e.fx = e.x;
    e.fy = e.y;
    e.x = nx;
    e.y = ny;
    e.t = 0;
    return true;
  };
  const roll = () => Math.max(1, Math.round((T.dmg[0] + g.rng.int(T.dmg[1] - T.dmg[0] + 1)) * (hasStatus(e, 'weak') ? 0.6 : 1)));

  if (!target) {
    // Sem ninguém por perto: passeia perto de casa.
    if (g.tick % 18 === e.id % 18) {
      const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][g.rng.int(4)];
      const hx = e.home % w.width;
      const hy = Math.floor(e.home / w.width);
      if (manhattan(e.x + dx, e.y + dy, hx, hy) <= 8) step(e.x + dx, e.y + dy);
    }
    return;
  }
  if (hitMinion(g, e, T, roll, bestD > 1)) return;
  if (target.x !== e.x) e.facing = target.x > e.x ? 1 : -1;
  if (bestD === 1) {
    if (e.cd <= 0) {
      damageColonist(g, target, roll());
      e.cd = T.cd;
    }
    return;
  }
  if (e.kind === 'bat' && g.rng.next() < 0.35) {
    const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][g.rng.int(4)];
    step(e.x + dx, e.y + dy);
    return;
  }
  e.repath--;
  if (e.path.length === 0 || e.repath <= 0) {
    e.path = findPath(w, e.x, e.y, target.x, target.y, 2500, { passable: cavePassable }) ?? [];
    e.repath = 10;
  }
  if (e.path.length > 1) {
    const next = e.path[0];
    if (step(next % w.width, Math.floor(next / w.width))) e.path.shift();
    else e.path = [];
  }
}

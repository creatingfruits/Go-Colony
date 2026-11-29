import { CROPS } from '../data/crops';
import { isGear, stackMax } from '../data/defs';
import { CHOP_WORK, manhattan } from './common';
import type { Game } from './game';
import { findPath, pathPolicy } from './pathfinding';
import type { Minion, MinionJob } from './types';

/**
 * Criaturas invocadas ajudam na base enquanto durarem: levam itens soltos ao estoque,
 * entregam material às obras, colhem plantações maduras e cortam árvores marcadas.
 * São um pouco mais lentas que um colono e largam tudo se o combate começar.
 */

/** Quanto cada criatura leva de uma vez. */
const CARRY: Record<Minion['kind'], number> = { skeleton: 8, wolf: 5, wisp: 4, golem: 20 };
/** Ticks de trabalho manual (colheita/corte) já com a lentidão da criatura. */
const SLOW = 1.5;

const sameLayer = (g: Game, a: number, b: number): boolean => g.world.inCave(a) === g.world.inCave(b);

/** Libera as marcas de reserva e devolve o que a criatura carrega (usado ao sumir). */
export function dismissMinionWork(g: Game, m: Minion): void {
  if (m.job) for (const k of m.job.claims) g.claims.delete(k);
  if (m.job?.kind === 'supply' && m.carry) {
    const bp = g.blueprints.get(m.job.dest);
    if (bp) bp.incoming[m.carry.type] = Math.max(0, (bp.incoming[m.carry.type] ?? 0) - m.carry.count);
  }
  if (m.carry) {
    g.placeItem(m.carry.type, m.carry.count, m.x, m.y, m.carry.dur);
    m.carry = undefined;
  }
  m.job = undefined;
}

/** Algum perigo ou ordem que exige que a criatura fique com o dono? */
export function minionShouldFollow(g: Game, ownerFighting: boolean): boolean {
  return ownerFighting || g.squad.drafted || g.raid?.phase === 'active';
}

function pathTo(g: Game, m: Minion, tile: number, adjacent: boolean): number[] | null {
  const w = g.world;
  const tx = tile % w.width;
  const ty = Math.floor(tile / w.width);
  if (!adjacent) return findPath(w, m.x, m.y, tx, ty, 1500);
  let best: number[] | null = null;
  for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (!w.isWalkable(tx + dx, ty + dy)) continue;
    if (m.x === tx + dx && m.y === ty + dy) return [];
    const p = findPath(w, m.x, m.y, tx + dx, ty + dy, 1500);
    if (p && (!best || p.length < best.length)) best = p;
  }
  return best;
}

function destSpace(g: Game, dest: number, type: string): number {
  if (g.isChest(dest)) return g.chestSpace(dest, type as never);
  const it = g.items.get(dest);
  const max = stackMax(type as never);
  if (!it) return max;
  return it.type === type && !isGear(type as never) ? max - it.count : 0;
}

function begin(g: Game, m: Minion, job: MinionJob): void {
  for (const k of job.claims) g.claims.set(k, -m.id);
  m.job = job;
  void g;
}

function findHaul(g: Game, m: Minion): boolean {
  const w = g.world;
  const near: Array<[number, number]> = [];
  for (const [i, it] of g.items) {
    if (it.count <= 0 || w.zone[i] === 1 || g.roomOwner[i] >= 0 || g.claims.has(`item:${i}`) || g.isUnreachable('haul', i)) continue;
    if (!sameLayer(g, it.x, m.x)) continue;
    const d = manhattan(m.x, m.y, it.x, it.y);
    if (d <= 40) near.push([d, i]);
  }
  near.sort((a, b) => a[0] - b[0]);
  for (const [, i] of near.slice(0, 3)) {
    const it = g.items.get(i)!;
    const dest = g.findStockDest(it.type, it.x, it.y);
    if (dest < 0 || g.claims.has(`dest:${dest}`)) continue;
    const path = pathTo(g, m, i, false);
    if (!path) {
      g.markUnreachable('haul', i);
      continue;
    }
    begin(g, m, { kind: 'haul', phase: 0, target: i, dest, type: it.type, work: 0, path, claims: g.isChest(dest) ? [`item:${i}`] : [`item:${i}`, `dest:${dest}`] });
    return true;
  }
  return false;
}

function findSupply(g: Game, m: Minion): boolean {
  const w = g.world;
  for (const [bpIdx, b] of g.blueprints) {
    if (!sameLayer(g, bpIdx % w.width, m.x) || g.isUnreachable('supply', bpIdx)) continue;
    for (const type of Object.keys(b.need)) {
      if ((b.need[type] ?? 0) - (b.have[type] ?? 0) - (b.incoming[type] ?? 0) <= 0) continue;
      let best = -1;
      let bd = Infinity;
      for (const [i, it] of g.shared()) {
        if (it.type !== type || g.claims.has(`item:${i}`) || !sameLayer(g, it.x, m.x)) continue;
        const d = manhattan(m.x, m.y, it.x, it.y);
        if (d < bd && d <= 40) {
          bd = d;
          best = i;
        }
      }
      if (best < 0) continue;
      const path = pathTo(g, m, best, false);
      if (!path) continue;
      begin(g, m, { kind: 'supply', phase: 0, target: best, dest: bpIdx, type: type as never, work: 0, path, claims: [`item:${best}`] });
      return true;
    }
  }
  return false;
}

function findTile(g: Game, m: Minion, kind: 'harvest' | 'chop'): boolean {
  const list = kind === 'harvest' ? g.cache.harvest : g.cache.chop;
  const w = g.world;
  let best = -1;
  let bd = 30;
  for (const i of list) {
    if (g.claims.has(`${kind}:${i}`) || g.isUnreachable(kind, i) || !sameLayer(g, i % w.width, m.x)) continue;
    const d = manhattan(m.x, m.y, i % w.width, Math.floor(i / w.width));
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  if (best < 0) return false;
  const path = pathTo(g, m, best, true);
  if (!path) {
    g.markUnreachable(kind, best);
    return false;
  }
  begin(g, m, { kind, phase: 0, target: best, dest: best, work: Math.round((kind === 'chop' ? CHOP_WORK : 15) * SLOW), path, claims: [`${kind}:${best}`] });
  return true;
}

function finish(g: Game, m: Minion): void {
  if (m.job) for (const k of m.job.claims) g.claims.delete(k);
  m.job = undefined;
}

function abort(g: Game, m: Minion): void {
  dismissMinionWork(g, m);
}

/**
 * Um passo do serviço da criatura (chamado quando ela está livre). Devolve true se ela fez
 * algo neste tick (andou, trabalhou); false se não há o que fazer.
 */
export function minionWorkStep(g: Game, m: Minion, step: (tile: number) => boolean): boolean {
  const w = g.world;
  pathPolicy.allowCave = w.inCave(m.x);
  if (!m.job) {
    if (g.tick % 8 !== m.id % 8) return false;
    return findSupply(g, m) || findHaul(g, m) || findTile(g, m, 'harvest') || findTile(g, m, 'chop');
  }
  const job = m.job;
  // Seguir pelo caminho até o destino atual.
  if (job.path.length > 0) {
    const next = job.path[0];
    if (step(next)) job.path.shift();
    else if (g.tick % 5 === 0) {
      // Bloqueado: tenta de novo mais tarde; desiste se ficar preso.
      const tgt = job.phase === 0 ? job.target : job.dest;
      const p = pathTo(g, m, tgt, job.kind === 'harvest' || job.kind === 'chop' || (job.kind === 'supply' && job.phase === 1));
      if (p) job.path = p;
      else abort(g, m);
    }
    return true;
  }
  const idx = (x: number, y: number): number => w.index(x, y);
  switch (job.kind) {
    case 'haul': {
      if (job.phase === 0) {
        const it = g.itemAt(job.target, job.type);
        if (!it) return abort(g, m), true;
        const space = destSpace(g, job.dest, it.type);
        if (space <= 0) return abort(g, m), true;
        const got = g.gather(job.target, it.type, Math.max(1, Math.min(space, CARRY[m.kind], stackMax(it.type))));
        if (!got) return abort(g, m), true;
        m.carry = { type: it.type, count: got.count, ...(got.dur !== undefined ? { dur: got.dur } : {}) };
        const path = pathTo(g, m, job.dest, false);
        if (!path) {
          g.markUnreachable('dest', job.dest);
          return abort(g, m), true;
        }
        job.claims = job.claims.filter((k) => !k.startsWith('item:'));
        g.claims.delete(`item:${job.target}`);
        job.phase = 1;
        job.path = path;
        return true;
      }
      if (m.carry) {
        const here = idx(m.x, m.y);
        let left = m.carry.count;
        if (g.isChest(here)) left = g.chestAdd(here, m.carry.type, left, m.carry.dur);
        if (left > 0) g.placeItem(m.carry.type, left, m.x, m.y, m.carry.dur);
        m.carry = undefined;
      }
      return finish(g, m), true;
    }
    case 'supply': {
      const bp = g.blueprints.get(job.dest);
      if (job.phase === 0) {
        const it = g.itemAt(job.target, job.type);
        const type = job.type;
        if (!it || !bp || !type || it.type !== type) return abort(g, m), true;
        const deficit = (bp.need[type] ?? 0) - (bp.have[type] ?? 0) - (bp.incoming[type] ?? 0);
        const n = Math.min(CARRY[m.kind], deficit);
        if (n <= 0) return abort(g, m), true;
        const path = pathTo(g, m, job.dest, true);
        if (!path) {
          g.markUnreachable('supply', job.dest);
          return abort(g, m), true;
        }
        const took = g.gather(job.target, type, n);
        if (!took) return abort(g, m), true;
        m.carry = { type, count: took.count };
        bp.incoming[type] = (bp.incoming[type] ?? 0) + took.count;
        g.claims.delete(`item:${job.target}`);
        job.claims = [];
        job.phase = 1;
        job.path = path;
        return true;
      }
      const carry = m.carry;
      if (carry && bp) {
        bp.have[carry.type] = (bp.have[carry.type] ?? 0) + carry.count;
        bp.incoming[carry.type] = Math.max(0, (bp.incoming[carry.type] ?? 0) - carry.count);
        m.carry = undefined;
        g.emit({ k: 'deliver', x: (job.dest % w.width) + 0.5, y: Math.floor(job.dest / w.width) + 0.5 });
      } else if (carry) {
        g.placeItem(carry.type, carry.count, m.x, m.y, carry.dur);
        m.carry = undefined;
      }
      return finish(g, m), true;
    }
    case 'harvest':
    case 'chop': {
      const i = job.target;
      const ok = job.kind === 'harvest' ? w.crop[i] > 0 : w.trees[i] > 0;
      if (!ok || (job.kind === 'chop' && !w.designation[i])) return abort(g, m), true;
      job.phase = 1;
      if (--job.work > 0) {
        if (g.tick % 6 === 0) g.emit({ k: 'hit', x: (i % w.width) + 0.5, y: Math.floor(i / w.width) + 0.5, mat: job.kind === 'chop' ? 'wood' : 'plant' });
        return true;
      }
      const x = i % w.width;
      const y = Math.floor(i / w.width);
      if (job.kind === 'harvest') {
        const def = CROPS[w.crop[i]];
        w.crop[i] = 0;
        w.growth[i] = 0;
        g.produce(def.item, def.yield, x, y);
      } else {
        const variant = w.trees[i];
        w.trees[i] = 0;
        w.designation[i] = 0;
        g.workDone.delete(i);
        g.emit({ k: 'break', x: x + 0.5, y: y + 1, mat: 'wood', dir: m.facing, variant });
        g.produce('wood', 4, x, y);
      }
      return finish(g, m), true;
    }
  }
  return false;
}

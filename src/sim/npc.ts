import { CULTURES } from '../data/villages';
import type { Game } from './game';
import { findPath, pathPolicy } from './pathfinding';
import type { Village } from './village';
import { manhattan } from './common';

/**
 * Habitantes das aldeias e visitantes enviados por elas. São leves: só se movem quando há
 * alguém por perto (colono ou câmera), e não entram no save (são recriados ao ativar a aldeia).
 */

export type NpcKind = 'villager' | 'guard' | 'merchant' | 'scout' | 'envoy' | 'soldier';

export interface Npc {
  id: number;
  village: number;
  kind: NpcKind;
  /** Função visual (chapéu/avental): mesma lista dos colonos. */
  role: string;
  x: number;
  y: number;
  fx: number;
  fy: number;
  t: number;
  facing: 1 | -1;
  /** Ticks por tile. */
  move: number;
  path: number[];
  wait: number;
  act: string | null;
  /** Missão de visitante (carta, comércio, observação...). */
  mission?: { type: 'letter' | 'trade' | 'scout' | 'gift' | 'visit' | 'leave'; until: number; tx: number; ty: number; payload?: string };
  hp: number;
  maxHp: number;
  pendingRole?: string;
  pendingAct?: string | null;
}

const ACT_BY_POINT: Record<string, [string, string | null]> = {
  field: ['farmer', 'bend'],
  'work:smithy': ['smith', 'stoke'],
  'work:furnace': ['smith', 'stoke'],
  'work:workbench': ['crafter', 'saw'],
  'work:sawmill': ['builder', 'saw'],
  'work:masonry': ['builder', 'saw'],
  'work:kitchen': ['cook', 'stir'],
  'work:brewery': ['cook', 'stir'],
  'work:campfire': ['cook', 'stir'],
  'work:loom': ['crafter', 'weave'],
  'work:tannery': ['crafter', 'scrape'],
  'work:mill': ['farmer', 'crank'],
  'work:arcane_table': ['mage', 'meditate'],
  'work:medbench': ['crafter', 'stir'],
  library: ['mage', 'meditate'],
  market: ['hauler', 'talk'],
  plaza: ['hauler', 'talk'],
  house: ['hauler', null],
  store: ['hauler', 'carry'],
};

const walkable = (g: Game, tile: number): boolean => {
  const w = g.world;
  return w.isWalkable(tile % w.width, Math.floor(tile / w.width));
};

let npcSeq = 1;

export function spawnNpc(g: Game, v: Village, kind: NpcKind, x: number, y: number, role?: string): Npc {
  const n: Npc = {
    id: npcSeq++,
    village: v.id,
    kind,
    role: role ?? (kind === 'guard' ? (CULTURES[v.culture].guardRole === 'mage' ? 'mage' : 'soldier') : 'hauler'),
    x,
    y,
    fx: x,
    fy: y,
    t: 1,
    facing: g.vrng.next() < 0.5 ? 1 : -1,
    move: kind === 'guard' || kind === 'soldier' ? 5 : kind === 'scout' ? 3 : 6,
    path: [],
    wait: g.vrng.int(60),
    act: null,
    hp: kind === 'soldier' || kind === 'guard' ? 40 : 20,
    maxHp: kind === 'soldier' || kind === 'guard' ? 40 : 20,
  };
  g.npcs.push(n);
  return n;
}

/** Habitantes e guardas que a aldeia deve mostrar, conforme a população e os guardas atuais. */
const targetFolk = (v: Village): number => Math.max(3, Math.min(16, Math.round(v.pop * 0.5)));
const targetGuards = (v: Village): number => Math.max(2, Math.min(10, v.guards));

/** Cria (e depois completa) os habitantes e guardas de uma aldeia ativa: a população visível acompanha o crescimento. */
function populate(g: Game, v: Village): void {
  g.npcsOf.add(v.id);
  const points = v.points.filter(([t]) => walkable(g, t));
  if (points.length === 0) return;
  const w = g.world;
  let folk = 0;
  let guards = 0;
  for (const n of g.npcs) {
    if (n.village !== v.id || n.mission) continue;
    if (n.kind === 'guard') guards++;
    else if (n.kind === 'villager') folk++;
  }
  const place = (kind: NpcKind, pool: Array<[number, string]>): void => {
    const [tile] = pool[g.vrng.int(pool.length)];
    const x = tile % w.width;
    const y = Math.floor(tile / w.width);
    spawnNpc(g, v, kind, x, y);
  };
  const posts = points.filter(([, k]) => k === 'tower' || k === 'barracks' || k === 'yard' || k === 'plaza');
  // No máximo 3 por vez: a vila "enche" aos poucos depois de crescer sem ninguém olhando.
  for (let i = 0, add = Math.min(3, targetFolk(v) - folk); i < add; i++) place('villager', points);
  for (let i = 0, add = Math.min(2, targetGuards(v) - guards); i < add; i++) place('guard', posts.length ? posts : points);
}

/** Aldeias com alguém por perto (colono ou câmera) ficam ativas e têm habitantes se movendo. */
function refreshActive(g: Game): void {
  g.activeVillages.clear();
  for (const v of g.villages) {
    let near = g.viewer ? Math.hypot(g.viewer.x - v.x, g.viewer.y - v.y) < 62 : false;
    if (!near) for (const c of g.colonists) if (Math.hypot(c.x - v.x, c.y - v.y) < 62) near = true;
    if (near) {
      g.activeVillages.add(v.id);
      populate(g, v);
    }
  }
}

function chooseGoal(g: Game, n: Npc, v: Village): void {
  const pool = v.points.filter(([t, k]) => {
    if (!walkable(g, t)) return false;
    if (n.kind === 'guard') return k === 'tower' || k === 'barracks' || k === 'yard' || k === 'plaza' || k === 'market';
    return k !== 'tower' && k !== 'barracks' && k !== 'yard';
  });
  if (pool.length === 0) {
    n.wait = 80;
    return;
  }
  const [tile, kind] = pool[g.vrng.int(pool.length)];
  const tx = tile % g.world.width;
  const ty = Math.floor(tile / g.world.width);
  if (manhattan(n.x, n.y, tx, ty) > 60) {
    n.wait = 80;
    return;
  }
  pathPolicy.allowCave = false;
  const path = findPath(g.world, n.x, n.y, tx, ty, 700);
  if (!path) {
    n.wait = 60;
    return;
  }
  n.path = path;
  const [role, act] = ACT_BY_POINT[kind] ?? ['hauler', null];
  n.pendingRole = role;
  n.pendingAct = act;
  n.act = null;
}

/** Anda um passo pelo caminho: 'moving' enquanto anda, 'arrived' sem caminho restante, 'blocked' se algo impede. */
export function moveAlong(g: Game, n: Npc): 'moving' | 'arrived' | 'blocked' {
  if (n.t < 1) {
    n.t = Math.min(1, n.t + 1 / n.move);
    return 'moving';
  }
  if (n.path.length === 0) return 'arrived';
  const next = n.path[0];
  const x = next % g.world.width;
  const y = Math.floor(next / g.world.width);
  if (manhattan(x, y, n.x, n.y) !== 1 || !g.world.canPass(x, y)) return 'blocked';
  n.path.shift();
  if (x !== n.x) n.facing = x > n.x ? 1 : -1;
  n.fx = n.x;
  n.fy = n.y;
  n.x = x;
  n.y = y;
  n.t = 0;
  return 'moving';
}

/** Passo de um NPC: anda pelo caminho, para e "trabalha" no destino, escolhe outro. */
export function stepNpc(g: Game, n: Npc, v: Village | undefined): void {
  if (n.t < 1) {
    n.t = Math.min(1, n.t + 1 / n.move);
    return;
  }
  if (n.path.length > 0) {
    const next = n.path[0];
    const x = next % g.world.width;
    const y = Math.floor(next / g.world.width);
    if (manhattan(x, y, n.x, n.y) !== 1 || !g.world.canPass(x, y) || g.npcs.some((o) => o !== n && o.x === x && o.y === y && o.t >= 1 && o.path.length === 0)) {
      // Bloqueado (outro parado no caminho): espera um pouco e escolhe outro destino.
      n.path = [];
      n.wait = 10 + g.vrng.int(20);
      return;
    }
    n.path.shift();
    if (x !== n.x) n.facing = x > n.x ? 1 : -1;
    n.fx = n.x;
    n.fy = n.y;
    n.x = x;
    n.y = y;
    n.t = 0;
    if (n.path.length === 0) {
      // Chegou: trabalha um tempo.
      if (n.pendingRole && n.kind === 'villager') n.role = n.pendingRole;
      n.act = n.pendingAct ?? null;
      n.wait = (n.kind === 'guard' ? 160 : 90) + g.vrng.int(220);
    }
    return;
  }
  if (n.wait > 0) {
    n.wait--;
    return;
  }
  n.act = null;
  if (v) chooseGoal(g, n, v);
  else n.wait = 100;
}

/** Atualiza todos os NPCs das aldeias ativas e dos visitantes. */
export function updateNpcs(g: Game): void {
  if (g.tick % 40 === 0) refreshActive(g);
  if (g.npcs.length === 0) return;
  for (const n of g.npcs) {
    if (n.mission) continue; // visitantes são tratados por quem os enviou
    if (!g.activeVillages.has(n.village)) continue;
    stepNpc(g, n, g.villages[n.village - 1]);
  }
}

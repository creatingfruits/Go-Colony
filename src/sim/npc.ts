import { CULTURES, type Culture } from '../data/villages';
import { CROPS } from '../data/crops';
import { Tile } from './world';
import type { Game } from './game';
import { findPath, pathPolicy } from './pathfinding';
import type { Village } from './village';
import { hourOf, manhattan } from './common';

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
  mission?: { type: 'letter' | 'trade' | 'scout' | 'gift' | 'visit' | 'leave' | 'travel'; until: number; tx: number; ty: number; payload?: string };
  hp: number;
  maxHp: number;
  pendingRole?: string;
  pendingAct?: string | null;
  /** Ofício do aldeão: define o que faz durante o dia. */
  job?: string;
  /** Plano atual (o que vai fazer quando chegar). */
  plan?: { kind: 'chop' | 'mine' | 'field' | 'work' | 'sleep' | 'social' | 'drop' | 'patrol'; tile: number; target?: number };
  /** Item levado nos braços (madeira, pedra, colheita). */
  carry?: string | null;
  /** Rótulo mostrado sobre visitantes (ex.: "🎵 Bardo"). */
  tag?: string;
  /** Dormindo (deitado). */
  lying?: boolean;
  /** Tile de casa (onde dorme). */
  home?: number;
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
    const n = spawnNpc(g, v, kind, x, y);
    if (kind === 'villager') {
      n.job = pickJob(g, v);
      n.role = ROLE_OF_JOB[n.job] ?? 'hauler';
    }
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

// ------------------------------------------------------------------ rotina do dia

const JOBS: Record<Culture, Array<[string, number]>> = {
  farming: [['farmer', 5], ['woodcutter', 1.5], ['cook', 1], ['hauler', 1], ['crafter', 1]],
  trade: [['hauler', 2], ['crafter', 2], ['cook', 1], ['woodcutter', 1], ['farmer', 0.6]],
  military: [['smith', 2], ['builder', 1.2], ['woodcutter', 1], ['hauler', 1], ['farmer', 0.6]],
  arcane: [['crafter', 2], ['farmer', 1.2], ['hauler', 1], ['woodcutter', 0.6], ['cook', 0.6]],
  mining: [['miner', 3], ['smith', 2], ['builder', 1], ['hauler', 1], ['woodcutter', 0.6]],
  hunters: [['woodcutter', 2], ['crafter', 2], ['cook', 1], ['hauler', 1], ['farmer', 0.6]],
};

/** Oficinas em que cada ofício trabalha. */
const WORKSHOPS: Record<string, string[]> = {
  smith: ['work:smithy', 'work:furnace'],
  cook: ['work:kitchen', 'work:brewery', 'work:campfire', 'work:mill'],
  crafter: ['work:loom', 'work:tannery', 'work:workbench', 'work:arcane_table', 'work:medbench', 'library'],
  builder: ['work:sawmill', 'work:masonry', 'work:workbench'],
};

const ROLE_OF_JOB: Record<string, string> = { farmer: 'farmer', woodcutter: 'woodcutter', miner: 'miner', smith: 'smith', cook: 'cook', crafter: 'crafter', builder: 'builder', hauler: 'hauler' };

function pickJob(g: Game, v: Village): string {
  const list = JOBS[v.culture];
  let r = g.vrng.next() * list.reduce((a, [, w]) => a + w, 0);
  for (const [j, w] of list) {
    r -= w;
    if (r <= 0) return j;
  }
  return 'hauler';
}

const tileXY = (g: Game, t: number): [number, number] => [t % g.world.width, Math.floor(t / g.world.width)];

/** Árvores (ou pedras) perto da aldeia, guardadas por um tempo (varrer o mapa a cada decisão seria caro). */
function nearby(g: Game, v: Village, kind: 'tree' | 'stone'): number[] {
  const key = v.id * 2 + (kind === 'tree' ? 0 : 1);
  const c = g.treeCache.get(key);
  if (c && g.tick - c.at < 1500) return c.list;
  const w = g.world;
  const list: number[] = [];
  for (let y = v.y - 30; y <= v.y + 28; y++) {
    for (let x = v.x - 36; x <= v.x + 36; x++) {
      if (x < 2 || y < 2 || x >= w.width - 2 || y >= w.height - 2) continue;
      const i = w.index(x, y);
      if (g.villageAt[i] !== 0) continue;
      if (kind === 'tree' ? w.trees[i] !== 0 : w.tiles[i] === Tile.Stone && w.trees[i] === 0) list.push(i);
    }
  }
  g.treeCache.set(key, { at: g.tick, list });
  return list;
}

/** Um tile caminhável encostado no alvo (árvore/pedra), do lado de dentro/mais perto. */
function standNextTo(g: Game, n: Npc, target: number): number | null {
  const [tx, ty] = tileXY(g, target);
  let best: number | null = null;
  let bd = Infinity;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = tx + dx;
    const y = ty + dy;
    if (!g.world.canPass(x, y) || g.villageAt[g.world.index(x, y)] !== 0) continue;
    const d = manhattan(x, y, n.x, n.y);
    if (d < bd) {
      bd = d;
      best = g.world.index(x, y);
    }
  }
  return best;
}

function goTo(g: Game, n: Npc, tile: number, maxNodes = 900): boolean {
  const [tx, ty] = tileXY(g, tile);
  if (n.x === tx && n.y === ty) {
    n.path = [];
    return true;
  }
  pathPolicy.allowCave = false;
  const path = findPath(g.world, n.x, n.y, tx, ty, maxNodes);
  if (!path) return false;
  n.path = path;
  return true;
}

const pointsOf = (g: Game, v: Village, kinds: string[]): number[] => v.points.filter(([t, k]) => kinds.includes(k) && walkable(g, t)).map(([t]) => t);
const pick = <T,>(g: Game, list: T[]): T => list[g.vrng.int(list.length)];

/** Decide o que o aldeão faz agora, conforme a hora do dia e o ofício. Devolve o plano (ou null). */
function planNext(g: Game, n: Npc, v: Village): boolean {
  const h = hourOf(g.tick);
  const night = h >= 22.5 || h < 5.5;
  const evening = h >= 18 && h < 22.5;
  const morning = h >= 5.5 && h < 7;
  const festival = v.festivalUntil > g.tick;
  const set = (plan: NonNullable<Npc['plan']>, ok: boolean): boolean => {
    if (!ok) return false;
    n.plan = plan;
    return true;
  };

  // Guardas: patrulham o dia todo (à noite com um passo mais lento).
  if (n.kind === 'guard') {
    const posts = pointsOf(g, v, ['tower', 'barracks', 'yard', 'plaza', 'market']);
    if (posts.length === 0) return false;
    const t = pick(g, posts);
    return set({ kind: 'patrol', tile: t }, goTo(g, n, t));
  }

  // Noite: dorme em casa.
  if (night && !festival) {
    const houses = pointsOf(g, v, ['indoor']);
    if (houses.length > 0) {
      n.home ??= pick(g, houses);
      return set({ kind: 'sleep', tile: n.home }, goTo(g, n, n.home, 1400));
    }
  }
  // Manhã, noite ou festa: reúne-se na praça ou no mercado.
  if (festival || morning || (evening && g.vrng.next() < 0.7)) {
    const spots = pointsOf(g, v, festival ? ['plaza', 'market'] : ['plaza', 'market', 'camp']);
    if (spots.length > 0) {
      const t = pick(g, spots);
      return set({ kind: 'social', tile: t }, goTo(g, n, t, 1400));
    }
  }
  if (evening) {
    const houses = pointsOf(g, v, ['house']);
    if (houses.length > 0) {
      const t = pick(g, houses);
      return set({ kind: 'social', tile: t }, goTo(g, n, t));
    }
  }

  // Dia de trabalho, por ofício.
  const job = n.job ?? 'hauler';
  if (job === 'woodcutter' && (v.stock.wood ?? 0) < 160) {
    const trees = nearby(g, v, 'tree');
    for (let k = 0; k < 4 && trees.length > 0; k++) {
      const tree = pick(g, trees);
      if (g.world.trees[tree] === 0) continue;
      const stand = standNextTo(g, n, tree);
      if (stand !== null && goTo(g, n, stand, 1500)) return set({ kind: 'chop', tile: stand, target: tree }, true);
    }
  }
  if (job === 'miner') {
    const stones = nearby(g, v, 'stone');
    for (let k = 0; k < 4 && stones.length > 0; k++) {
      const st = pick(g, stones);
      if (g.world.tiles[st] !== Tile.Stone) continue;
      const stand = standNextTo(g, n, st);
      if (stand !== null && goTo(g, n, stand, 1500)) return set({ kind: 'mine', tile: stand, target: st }, true);
    }
  }
  if (job === 'farmer' && v.fields.length > 0) {
    const f = pick(g, v.fields);
    const spots = pointsOf(g, v, ['field']);
    // vai até o campo (ponto de acesso) e trabalha numa plantação
    const t = spots.length > 0 ? spots.sort((a, b) => manhattan(...tileXY(g, a), ...tileXY(g, f)) - manhattan(...tileXY(g, b), ...tileXY(g, f)))[0] : f;
    return set({ kind: 'field', tile: t, target: f }, goTo(g, n, t, 1200));
  }
  const shops = WORKSHOPS[job];
  if (shops) {
    const spots = pointsOf(g, v, shops);
    if (spots.length > 0) {
      const t = pick(g, spots);
      return set({ kind: 'work', tile: t }, goTo(g, n, t, 1200));
    }
  }
  // Carregador (ou sem oficina ainda): leva mercadorias do depósito ao mercado.
  const stores = pointsOf(g, v, ['store']);
  if (stores.length > 0 && g.vrng.next() < 0.6) {
    const t = pick(g, stores);
    n.carry = pick(g, ['bread', 'potato', 'cloth', 'plank', 'stone']);
    return set({ kind: 'drop', tile: t }, goTo(g, n, t, 1200));
  }
  const spots = pointsOf(g, v, ['market', 'plaza', 'house']);
  if (spots.length === 0) return false;
  const t = pick(g, spots);
  return set({ kind: 'social', tile: t }, goTo(g, n, t));
}

/** Chegou ao destino do plano: começa a trabalhar. */
function arrive(g: Game, n: Npc, v: Village): void {
  const p = n.plan;
  if (!p) {
    n.wait = 40;
    return;
  }
  const point = v.points.find(([t]) => t === p.tile)?.[1] ?? '';
  switch (p.kind) {
    case 'chop':
      n.act = 'chop';
      n.wait = 110;
      break;
    case 'mine':
      n.act = 'mine';
      n.wait = 140;
      break;
    case 'field':
      n.role = 'farmer';
      n.act = 'bend';
      n.wait = 90;
      break;
    case 'work': {
      const [role, act] = ACT_BY_POINT[point] ?? ['crafter', null];
      n.role = role;
      n.act = act;
      n.wait = 260 + g.vrng.int(300);
      break;
    }
    case 'sleep':
      n.lying = true;
      n.act = null;
      n.wait = 500;
      break;
    case 'social':
      n.act = 'talk';
      n.wait = 200 + g.vrng.int(260);
      break;
    case 'drop':
      n.act = 'carry';
      n.wait = 50;
      break;
    case 'patrol':
      n.act = null;
      n.wait = (hourOf(g.tick) >= 22 || hourOf(g.tick) < 5 ? 200 : 140) + g.vrng.int(220);
      break;
  }
}

/** Terminou de trabalhar: aplica o resultado no mundo (árvore cai, lavoura muda, estoque cresce). */
function finish(g: Game, n: Npc, v: Village): void {
  const p = n.plan;
  n.plan = undefined;
  n.act = null;
  n.lying = false;
  if (!p) return;
  const w = g.world;
  switch (p.kind) {
    case 'chop': {
      const t = p.target!;
      if (w.trees[t] !== 0) {
        const variant = w.trees[t];
        w.trees[t] = 0;
        g.changed.push(t);
        const [x, y] = tileXY(g, t);
        g.emit({ k: 'break', x: x + 0.5, y: y + 1, mat: 'wood', dir: n.facing, variant });
        n.carry = 'wood';
      }
      returnGoods(g, n, v);
      break;
    }
    case 'mine': {
      const t = p.target!;
      if (w.tiles[t] === Tile.Stone) {
        w.tiles[t] = Tile.Dirt;
        w.ore[t] = 0;
        g.changed.push(t);
        const [x, y] = tileXY(g, t);
        g.emit({ k: 'break', x: x + 0.5, y: y + 0.5, mat: 'stone', dir: n.facing });
        n.carry = 'stone';
      }
      returnGoods(g, n, v);
      break;
    }
    case 'field': {
      const t = p.target!;
      const cr = w.crop[t];
      const crop = CULTURES[v.culture].crop;
      if (cr > 0 && w.growth[t] >= CROPS[cr].grow * 0.9) {
        // colheita: a plantação some e o aldeão leva o produto
        v.stock[CROPS[cr].item] = Math.min(400, (v.stock[CROPS[cr].item] ?? 0) + CROPS[cr].yield);
        w.crop[t] = 0;
        w.growth[t] = 0;
        n.carry = CROPS[cr].item;
        const [x, y] = tileXY(g, t);
        g.emit({ k: 'gain', x: x + 0.5, y: y - 0.2, text: `+${CROPS[cr].yield}`, color: '#bde87a' });
        returnGoods(g, n, v);
      } else if (cr === 0) {
        w.crop[t] = crop; // planta
        w.growth[t] = 0;
      }
      break;
    }
    case 'drop':
      if (n.carry === 'wood') v.stock.wood = Math.min(400, (v.stock.wood ?? 0) + 4);
      else if (n.carry === 'stone') v.stock.stone = Math.min(400, (v.stock.stone ?? 0) + 3);
      n.carry = null;
      break;
    default:
      break;
  }
}

/** Volta ao depósito (ou à praça) com o que colheu, deixa lá e soma ao estoque. */
function returnGoods(g: Game, n: Npc, v: Village): void {
  const spots = pointsOf(g, v, ['store', 'plaza', 'market']);
  if (spots.length === 0 || !n.carry) return;
  const t = pick(g, spots);
  if (goTo(g, n, t, 1500)) n.plan = { kind: 'drop', tile: t };
}

/** Passo de um NPC: anda pelo caminho, trabalha no destino e escolhe a próxima tarefa. */
export function stepNpc(g: Game, n: Npc, v: Village | undefined): void {
  if (n.t < 1) {
    n.t = Math.min(1, n.t + 1 / n.move);
    return;
  }
  if (!v) return;
  if (n.path.length > 0) {
    const next = n.path[0];
    const x = next % g.world.width;
    const y = Math.floor(next / g.world.width);
    if (manhattan(x, y, n.x, n.y) !== 1 || !g.world.canPass(x, y)) {
      // Caminho mudou (árvore nova, obra...): desiste desta tarefa e escolhe outra.
      n.path = [];
      n.plan = undefined;
      n.wait = 10 + g.vrng.int(20);
      return;
    }
    n.path.shift();
    n.lying = false;
    if (x !== n.x) n.facing = x > n.x ? 1 : -1;
    n.fx = n.x;
    n.fy = n.y;
    n.x = x;
    n.y = y;
    n.t = 0;
    if (n.path.length === 0) arrive(g, n, v);
    return;
  }
  if (n.wait > 0) {
    n.wait--;
    if (n.wait === 0) finishAndContinue(g, n, v);
    return;
  }
  finishAndContinue(g, n, v);
}

function finishAndContinue(g: Game, n: Npc, v: Village): void {
  if (n.plan) {
    // Dormindo: só acorda de manhã (senão continua deitado).
    if (n.plan.kind === 'sleep') {
      const h = hourOf(g.tick);
      if (h >= 22.5 || h < 5.5) {
        n.wait = 400;
        return;
      }
    }
    finish(g, n, v); // aplica o resultado do trabalho (pode gerar um plano de entrega)
    if (n.plan) {
      if (n.path.length === 0) arrive(g, n, v);
      return;
    }
  }
  n.act = null;
  if (!planNext(g, n, v)) n.wait = 80 + g.vrng.int(80);
  else if (n.path.length === 0) arrive(g, n, v); // já estava no destino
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

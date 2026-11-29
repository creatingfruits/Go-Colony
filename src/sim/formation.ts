import { manhattan } from './common';
import { colonistAttack, nearestEnemy } from './combat';
import type { Game } from './game';
import { armorReduction, weaponOf } from './gear';
import { mageCombat } from './magic';
import { findPath } from './pathfinding';
import type { Colonist, Enemy } from './types';
import { STAIRS_X, STAIRS_Y, SURFACE_W } from './world';

/**
 * Formações: soldados andam e lutam em grupo. Quem tem corpo a corpo e mais força vai na frente;
 * arqueiros e magos ficam atrás, os mais fracos por último. Todos focam o mesmo inimigo.
 * Serve para expedições à mina e para defender a colônia.
 */
export type FormationKind = 'expedition' | 'defense';
export type FormationState = 'gathering' | 'descending' | 'exploring' | 'fighting' | 'returning' | 'holding';

export interface Formation {
  id: number;
  kind: FormationKind;
  members: number[];
  anchor: { x: number; y: number };
  /** Direção da marcha (vetor unitário aproximado). */
  dir: { x: number; y: number };
  state: FormationState;
  goal: { x: number; y: number } | null;
  /** Inimigo focado por todos. */
  target: number;
  path: number[];
  /** Blocos 8×8 do subsolo já visitados (expedição). */
  explored: number[];
  loot: Record<string, number>;
  kills: number;
  started: number;
  /** Posição de cada membro, de frente para trás. */
  order: number[];
  slots: Map<number, [number, number]>;
  calm: number;
}

/** Classe na formação: 0 linha de frente (corpo a corpo), 1 meio (suporte/curandeiros), 2 retaguarda (à distância). */
export function rowClass(c: Colonist): 0 | 1 | 2 {
  const wp = weaponOf(c);
  if (c.form) return 0;
  if (c.magic && c.magic.archetype !== 'shapeshifter') return c.magic.role === 'support' ? 1 : 2;
  return wp.range > 2 ? 2 : 0;
}

/** Força do soldado: vida, proteção e poder da arma (ou da forma, se metamorfoseado). */
export function power(c: Colonist): number {
  const wp = weaponOf(c);
  const hp = c.form ? c.form.hp : c.hp;
  const dps = (wp.dmg * 10) / Math.max(4, wp.cd);
  const magic = c.magic ? 4 + c.magic.level * 1.5 : 0;
  return hp * (1 + armorReduction(c) * 1.5) * (1 + (dps + magic) / 12);
}

/** Ordem de frente para trás: frente (mais fortes primeiro), depois meio, depois retaguarda. */
export function rankMembers(members: Colonist[]): Colonist[] {
  return [...members].sort((a, b) => rowClass(a) - rowClass(b) || power(b) - power(a));
}

const forwardOf = (d: { x: number; y: number }): { x: number; y: number } =>
  Math.abs(d.x) >= Math.abs(d.y) ? { x: Math.sign(d.x) || 1, y: 0 } : { x: 0, y: Math.sign(d.y) || 1 };

/** Posições dos membros em volta da âncora: linhas largas na superfície e em fila estreita nas cavernas. */
export function computeSlots(g: Game, f: Formation, ordered: Colonist[]): Map<number, [number, number]> {
  const w = g.world;
  const fw = forwardOf(f.dir);
  const right = { x: -fw.y, y: fw.x };
  const width = w.inCave(f.anchor.x) ? 2 : 3;
  const taken = new Set<number>();
  const out = new Map<number, [number, number]>();
  ordered.forEach((c, k) => {
    const row = Math.floor(k / width);
    const inRow = Math.min(width, ordered.length - row * width);
    const col = (k % width) - (inRow - 1) / 2;
    const tx = Math.round(f.anchor.x - fw.x * row * 1.5 + right.x * col * 1.6);
    const ty = Math.round(f.anchor.y - fw.y * row * 1.5 + right.y * col * 1.6);
    let best: [number, number] | null = null;
    for (let r = 0; r <= 3 && !best; r++) {
      for (let dy = -r; dy <= r && !best; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = tx + dx;
          const y = ty + dy;
          if (!w.canPass(x, y) || w.inCave(x) !== w.inCave(f.anchor.x) || taken.has(w.index(x, y))) continue;
          best = [x, y];
          break;
        }
      }
    }
    const slot = best ?? [f.anchor.x, f.anchor.y];
    taken.add(w.index(slot[0], slot[1]));
    out.set(c.id, slot);
  });
  return out;
}

export function membersOf(g: Game, f: Formation): Colonist[] {
  return f.members.map((id) => g.colonists.find((c) => c.id === id)).filter((c): c is Colonist => !!c);
}

/** Ponto na superfície junto à entrada da mina (onde a expedição se reúne e volta). */
export function mineStaging(g: Game): { x: number; y: number } | null {
  const w = g.world;
  for (const a of w.portals.keys()) {
    const x = a % w.width;
    if (x >= SURFACE_W) continue;
    const y = Math.floor(a / w.width);
    for (const [dx, dy] of [[0, 2], [2, 0], [-2, 0], [0, -2], [1, 2], [-1, 2], [0, 3]]) if (w.canPass(x + dx, y + dy)) return { x: x + dx, y: y + dy };
  }
  return null;
}

/** Ponto de chegada no subsolo, perto da escada. */
export function caveLanding(g: Game): { x: number; y: number } {
  const w = g.world;
  for (const [dx, dy] of [[0, 3], [2, 3], [-2, 3], [0, 2], [3, 0], [-3, 0]]) if (w.canPass(STAIRS_X + dx, STAIRS_Y + dy)) return { x: STAIRS_X + dx, y: STAIRS_Y + dy };
  return { x: STAIRS_X, y: STAIRS_Y + 1 };
}

export function createFormation(g: Game, kind: FormationKind, members: Colonist[]): Formation {
  const cx = Math.round(members.reduce((s, c) => s + c.x, 0) / Math.max(1, members.length));
  const cy = Math.round(members.reduce((s, c) => s + c.y, 0) / Math.max(1, members.length));
  const f: Formation = {
    id: g.nextId++,
    kind,
    members: members.map((c) => c.id),
    anchor: { x: cx, y: cy },
    dir: { x: 1, y: 0 },
    state: kind === 'expedition' ? 'gathering' : 'holding',
    goal: null,
    target: -1,
    path: [],
    explored: [],
    loot: {},
    kills: 0,
    started: g.tick,
    order: [],
    slots: new Map(),
    calm: 0,
  };
  g.formations.push(f);
  for (const c of members) {
    c.formation = f.id;
    if (c.task) g.abortTask(c);
    c.cmds = [];
    c.path = [];
  }
  return f;
}

export function disbandFormation(g: Game, f: Formation): void {
  for (const c of membersOf(g, f)) {
    c.formation = -1;
    c.fighting = false;
    c.idle = 5;
  }
  g.formations = g.formations.filter((k) => k !== f);
}

/** Move a âncora um tile em direção ao objetivo (espera os retardatários). */
function stepAnchor(g: Game, f: Formation, goal: { x: number; y: number }, members: Colonist[], wait = true): void {
  if (g.tick % 5 !== 0) return;
  if (manhattan(f.anchor.x, f.anchor.y, goal.x, goal.y) <= 1) return;
  if (wait) {
    const slow = Math.max(0, ...members.map((c) => { const s = f.slots.get(c.id); return s ? manhattan(c.x, c.y, s[0], s[1]) : 0; }));
    if (slow > 5) return; // o grupo espera quem ficou para trás
  }
  if (f.path.length === 0 || g.tick % 30 === 0) {
    const p = findPath(g.world, f.anchor.x, f.anchor.y, goal.x, goal.y, 5000);
    f.path = p ?? [];
  }
  const next = f.path.shift();
  if (next === undefined) return;
  const w = g.world;
  const nx = next % w.width;
  const ny = Math.floor(next / w.width);
  if (Math.abs(nx - f.anchor.x) + Math.abs(ny - f.anchor.y) > 1) return; // atravessar portal é feito pelo estado
  if (nx !== f.anchor.x || ny !== f.anchor.y) f.dir = { x: nx - f.anchor.x, y: ny - f.anchor.y };
  f.anchor = { x: nx, y: ny };
}

function pickWaypoint(g: Game, f: Formation): { x: number; y: number } | null {
  const w = g.world;
  const seen = new Set(f.explored);
  let best: { x: number; y: number } | null = null;
  let bd = Infinity;
  for (let by = 0; by < w.height; by += 8) {
    for (let bx = SURFACE_W; bx < w.width; bx += 8) {
      const key = Math.floor(bx / 8) + Math.floor(by / 8) * 1000;
      if (seen.has(key)) continue;
      // Primeiro tile de caverna do bloco.
      let spot: { x: number; y: number } | null = null;
      for (let dy = 0; dy < 8 && !spot; dy += 2) for (let dx = 0; dx < 8; dx += 2) if (bx + dx < w.width && by + dy < w.height && w.canPass(bx + dx, by + dy)) {
        spot = { x: bx + dx, y: by + dy };
        break;
      }
      if (!spot) continue;
      const d = manhattan(f.anchor.x, f.anchor.y, spot.x, spot.y) + (g.rng.int(8) - 4);
      if (d < bd) {
        bd = d;
        best = spot;
      }
    }
  }
  return best;
}

/** Escolhe o inimigo a focar: o mais perto da âncora (ou o mais ferido entre os perto). */
function chooseTarget(g: Game, f: Formation, range: number, cave: boolean): Enemy | null {
  let best: Enemy | null = null;
  let bd = range + 1;
  for (const e of g.enemies) {
    if (!!e.cave !== cave) continue;
    const d = manhattan(f.anchor.x, f.anchor.y, e.x, e.y) + e.hp / e.maxHp;
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  return best;
}

export function finishExpedition(g: Game, f: Formation): void {
  const w = g.world;
  const spot = mineStaging(g) ?? { x: f.anchor.x, y: f.anchor.y };
  let n = 0;
  for (const t of Object.keys(f.loot)) {
    g.placeItem(t, f.loot[t], spot.x, spot.y);
    n += f.loot[t];
  }
  const items = Object.entries(f.loot).map(([t, c]) => `${c}× ${t}`).join(', ');
  g.log(`A expedição voltou da mina: ${f.kills} criatura(s) abatida(s)${n ? `, trouxe ${items}` : ''}.`, 'good');
  void w;
  disbandFormation(g, f);
}

/** Atualiza a formação uma vez por tick: membros, âncora, estado, foco e posições. */
export function updateFormation(g: Game, f: Formation): void {
  const w = g.world;
  let members = membersOf(g, f).filter((c) => c.hp > 0 && c.inTower < 0);
  f.members = members.map((c) => c.id);
  if (members.length === 0) {
    disbandFormation(g, f);
    return;
  }
  const cave = w.inCave(f.anchor.x);

  if (f.kind === 'expedition') {
    const avgHp = members.reduce((s, c) => s + (c.form ? 100 : c.hp), 0) / members.length;
    const hungry = members.some((c) => c.hunger < 18);
    if (f.state !== 'returning' && (avgHp < 45 || hungry || g.raid?.phase === 'active' || g.tick - f.started > 9000 || f.explored.length >= 7 || g.mineAccess === 'closed')) {
      f.state = 'returning';
      f.goal = null;
      f.path = [];
      g.log('A expedição está voltando da mina.', 'info');
    }
  }

  // loot do subsolo (expedição): pega o que estiver por perto
  if (f.kind === 'expedition' && cave) {
    for (const c of members) {
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const i = w.inBounds(c.x + dx, c.y + dy) ? w.index(c.x + dx, c.y + dy) : -1;
          const it = i >= 0 ? g.items.get(i) : undefined;
          if (!it || !w.inCave(it.x)) continue;
          g.items.delete(i);
          f.loot[it.type] = (f.loot[it.type] ?? 0) + it.count;
        }
      }
    }
  }

  const enemyCave = f.kind === 'expedition' ? cave : false;
  const range = f.kind === 'expedition' ? 11 : g.squad.stance === 'charge' ? 45 : g.squad.stance === 'hold' ? 8 : 18;
  const foe = f.state === 'returning' && f.kind === 'expedition' ? chooseTarget(g, f, 6, enemyCave) : chooseTarget(g, f, range, enemyCave);
  if (foe) {
    f.target = foe.id;
    f.calm = 0;
    if (f.kind === 'expedition' && f.state === 'exploring') f.state = 'fighting';
    if (Math.abs(foe.x - f.anchor.x) + Math.abs(foe.y - f.anchor.y) > 0) f.dir = { x: foe.x - f.anchor.x, y: foe.y - f.anchor.y };
  } else {
    f.target = -1;
    f.calm++;
    if (f.state === 'fighting' && f.calm > 12) f.state = 'exploring';
  }

  if (f.kind === 'defense') {
    // Âncora: ponto de encontro (ou centro da colônia). Em combate avança conforme a postura.
    const home = g.squad.rally ?? { x: g.colony.x, y: g.colony.y };
    let goal = home;
    if (foe) {
      const reach = g.squad.stance === 'hold' ? 0 : g.squad.stance === 'defend' ? 9 : 40;
      const d = Math.hypot(foe.x - home.x, foe.y - home.y);
      const k = d === 0 ? 0 : Math.min(1, reach / d);
      goal = { x: Math.round(home.x + (foe.x - home.x) * k), y: Math.round(home.y + (foe.y - home.y) * k) };
      if (reach === 0) goal = home;
    }
    f.state = foe ? 'fighting' : 'holding';
    stepAnchor(g, f, goal, members, false);
  } else {
    stepExpedition(g, f, members);
    members = members.filter((c) => c.hp > 0);
  }

  const ordered = rankMembers(members);
  f.order = ordered.map((c) => c.id);
  if (g.tick % 4 === 0 || f.slots.size !== ordered.length) f.slots = computeSlots(g, f, ordered);
}

function stepExpedition(g: Game, f: Formation, members: Colonist[]): void {
  const w = g.world;
  const staging = mineStaging(g);
  const landing = caveLanding(g);
  const near = (p: { x: number; y: number }, r: number): boolean => members.every((c) => manhattan(c.x, c.y, p.x, p.y) <= r);
  switch (f.state) {
    case 'gathering': {
      if (!staging) {
        finishExpedition(g, f);
        return;
      }
      f.anchor = { ...staging };
      f.dir = { x: 0, y: -1 };
      if (near(staging, 5) || g.tick - f.started > 600) {
        f.state = 'descending';
        f.anchor = { ...landing };
        f.dir = { x: 0, y: 1 };
        f.started = g.tick;
        g.log('A expedição desceu à mina em formação.', 'info');
      }
      break;
    }
    case 'descending': {
      if (members.every((c) => w.inCave(c.x) && manhattan(c.x, c.y, landing.x, landing.y) <= 6) || g.tick - f.started > 400) {
        f.state = 'exploring';
        f.goal = null;
      }
      break;
    }
    case 'exploring': {
      if (!f.goal || manhattan(f.anchor.x, f.anchor.y, f.goal.x, f.goal.y) <= 3) {
        if (f.goal) f.explored.push(Math.floor(f.goal.x / 8) + Math.floor(f.goal.y / 8) * 1000);
        f.goal = pickWaypoint(g, f);
        f.path = [];
        if (!f.goal) f.state = 'returning';
      }
      if (f.goal) {
        // Nenhum caminho até o objetivo: marca o bloco como explorado e segue.
        stepAnchor(g, f, f.goal, members);
        if (g.tick % 30 === 1 && f.path.length === 0 && manhattan(f.anchor.x, f.anchor.y, f.goal.x, f.goal.y) > 3) {
          f.explored.push(Math.floor(f.goal.x / 8) + Math.floor(f.goal.y / 8) * 1000);
          f.goal = null;
        }
      }
      break;
    }
    case 'fighting':
      break; // a âncora fica parada; a linha de frente age
    case 'returning': {
      if (w.inCave(f.anchor.x)) {
        stepAnchor(g, f, landing, members, false);
        if (manhattan(f.anchor.x, f.anchor.y, landing.x, landing.y) <= 2 || g.tick - f.started > 12000) {
          f.anchor = staging ? { ...staging } : f.anchor;
          f.dir = { x: 0, y: 1 };
          f.started = g.tick - 1000; // evita estourar o tempo logo na superfície
        }
      } else if (!staging || near(staging, 6) || g.tick - f.started > 2000) {
        finishExpedition(g, f);
      }
      break;
    }
  }
}

/** Ação de um membro: ocupa seu lugar, avança (linha de frente) ou atira de trás, focando o alvo comum. */
export function memberStep(g: Game, c: Colonist, f: Formation): void {
  const slot = f.slots.get(c.id) ?? [f.anchor.x, f.anchor.y];
  const foe = f.target >= 0 ? g.enemies.find((e) => e.id === f.target) : undefined;
  c.fighting = false;
  const w = g.world;
  const goTo = (x: number, y: number): void => {
    if (c.x === x && c.y === y) return;
    if (c.path.length === 0 || g.tick % 8 === c.id % 8) c.path = findPath(w, c.x, c.y, x, y, 5000) ?? [];
    if (c.path.length > 0) {
      const next = c.path.shift()!;
      if (!g.moveTo(c, next)) c.path = [];
    }
  };
  if (foe && !(f.kind === 'expedition' && (f.state === 'gathering' || f.state === 'descending'))) {
    const dist = manhattan(c.x, c.y, foe.x, foe.y);
    const cls = rowClass(c);
    if (cls === 0) {
      // Linha de frente: avança até o inimigo, mas não se afasta demais do grupo.
      const leash = g.squad.stance === 'charge' && f.kind === 'defense' ? 40 : 7;
      if (manhattan(c.x, c.y, f.anchor.x, f.anchor.y) > leash) goTo(slot[0], slot[1]);
      else {
        c.fighting = true;
        colonistAttack(g, c, foe, dist);
      }
      return;
    }
    // Retaguarda: mantém distância; se o inimigo chegar perto, recua para trás da linha.
    if (dist <= 2) {
      const fw = forwardOf(f.dir);
      const bx = c.x - fw.x * 2;
      const by = c.y - fw.y * 2;
      if (w.canPass(bx, by)) goTo(bx, by);
      else goTo(slot[0], slot[1]);
      return;
    }
    if (c.magic && !c.form) {
      // Magos lançam suas magias do alto da retaguarda; sem mana, atacam com o cajado à distância curta.
      const r = mageCombat(g, c);
      if (r === 'none' && dist <= 5) colonistAttack(g, c, foe, dist, { stationary: true });
      c.fighting = true;
    } else {
      c.fighting = true;
      colonistAttack(g, c, foe, dist, { stationary: true });
    }
    if (dist > 9) goTo(slot[0], slot[1]);
    return;
  }
  goTo(slot[0], slot[1]);
}

export { nearestEnemy };

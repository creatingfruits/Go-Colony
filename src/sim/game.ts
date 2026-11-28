import {
  COLONIST_NAMES,
  CROPS,
  ITEM_INFO,
  ITEM_ORDER,
  ROLES,
  ROLE_PRIORITY,
  ROLE_SKILL,
  SKILLS,
  SKILL_NAME,
  STACK_MAX,
  STRUCTS,
  TASK_SKILL,
  type ItemType,
  type Role,
  type Skill,
  type WorkKind,
} from '../data/defs';
import { findPath } from './pathfinding';
import { Random } from './rng';
import { generateWorld, Tile, World } from './world';

export const TICKS_PER_SECOND = 10;
export const MOVE_TICKS = 4;
export const TICKS_PER_MONTH = 1200;
export const DAY_TICKS = 600;
export const START_YEAR = 920;
export const MAX_COLONISTS = 12;
export const CHOP_WORK = 40;
export const MINE_WORK = 60;

export type TaskKind = WorkKind | 'eat' | 'sleep' | 'guard' | 'wander' | 'chat' | 'chatwait' | 'flee';

export interface Task {
  kind: TaskKind;
  /** Tile alvo. */
  tx: number;
  ty: number;
  /** Tile onde o colono fica para executar a tarefa. */
  sx: number;
  sy: number;
  stage: 'move' | 'work';
  work: number;
  total: number;
  /** Haul/supply: 0 = indo buscar, 1 = indo entregar. */
  phase: number;
  /** Haul: tile de destino. Supply: tile da obra. Sleep: tile da cama (-1 = chão). */
  dest: number;
  /** Supply: tipo de material. */
  itemType: ItemType | null;
  /** Chat/chatwait: id do parceiro. */
  aux: number;
  claims: string[];
  version: number;
}

export interface Item {
  type: ItemType;
  x: number;
  y: number;
  count: number;
}

export interface Blueprint {
  kind: number;
  /** Trabalho de construção restante. */
  work: number;
  total: number;
  need: Partial<Record<ItemType, number>>;
  have: Partial<Record<ItemType, number>>;
  /** Materiais já nas mãos de colonos a caminho. */
  incoming: Partial<Record<ItemType, number>>;
}

export interface Colonist {
  id: number;
  name: string;
  role: Role;
  x: number;
  y: number;
  fx: number;
  fy: number;
  t: number;
  /** 1 = olhando para a direita, -1 = esquerda. */
  facing: 1 | -1;
  path: number[];
  hunger: number;
  energy: number;
  hp: number;
  mood: number;
  squad: boolean;
  task: Task | null;
  carrying: { type: ItemType; count: number } | null;
  skills: Record<Skill, number>;
  bubble: { text: string; until: number } | null;
  cd: number;
  idle: number;
  sleeping: boolean;
  fighting: boolean;
  flash: number;
  lastChat: number;
  social: number;
  groundSleep: number;
  bedBonus: number;
  hair: number;
  cloth: number;
}

export interface Enemy {
  id: number;
  x: number;
  y: number;
  fx: number;
  fy: number;
  t: number;
  facing: 1 | -1;
  hp: number;
  path: number[];
  cd: number;
  repath: number;
  flash: number;
  /** Quantas tentativas seguidas de caminho falharam. */
  stuck: number;
}

export interface GameEvent {
  tick: number;
  text: string;
  kind: 'info' | 'good' | 'bad';
}

/** Eventos visuais emitidos pela simulação e consumidos pelo renderer. */
export type FxEvent =
  | { k: 'hit'; x: number; y: number; mat: 'wood' | 'stone' | 'plant' | 'build' | 'smelt' }
  | { k: 'break'; x: number; y: number; mat: 'wood' | 'stone'; dir: number }
  | { k: 'gain'; x: number; y: number; text: string; color: string }
  | { k: 'deliver'; x: number; y: number }
  | { k: 'built'; x: number; y: number }
  | { k: 'damage'; x: number; y: number; amount: number; foe: boolean }
  | { k: 'death'; x: number; y: number; foe: boolean };

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Stats {
  kills: number;
  deaths: number;
  history: { mood: number[]; pop: number[]; wealth: number[] };
}

export interface Snapshot {
  v: 2;
  seed: number;
  tick: number;
  speed: number;
  rng: number;
  world: {
    tiles: Uint8Array;
    trees: Uint8Array;
    ore: Uint8Array;
    structure: Uint8Array;
    designation: Uint8Array;
    zone: Uint8Array;
    zoneCrop: Uint8Array;
    crop: Uint8Array;
    growth: Uint16Array;
  };
  items: Item[];
  blueprints: Array<[number, Blueprint]>;
  workDone: Array<[number, number]>;
  colonists: Colonist[];
  enemies: Enemy[];
  events: GameEvent[];
  stats: Stats;
  squad: { drafted: boolean; rally: { x: number; y: number } | null; version: number };
  mission: { level: number; target: number };
  nextRaid: number;
  nextArrival: number;
  nextId: number;
  gameOver: boolean;
}

export const monthOf = (tick: number): number => Math.floor(tick / TICKS_PER_MONTH) % 12;
export const seasonOf = (tick: number): number => Math.floor(monthOf(tick) / 3);
/** Época de plantio: primavera e verão. */
export const isPlantingSeason = (tick: number): boolean => seasonOf(tick) <= 1;
/** Hora do dia (0..24). O jogo começa às 06:00. */
export const hourOf = (tick: number): number => (6 + ((tick % DAY_TICKS) / DAY_TICKS) * 24) % 24;
export const isNight = (tick: number): boolean => {
  const h = hourOf(tick);
  return h >= 21 || h < 5;
};
export const skillLevel = (xp: number): number => Math.min(10, Math.floor(xp / 60));

export function formatDate(tick: number): string {
  const year = START_YEAR + Math.floor(tick / (TICKS_PER_MONTH * 12));
  return `${String(monthOf(tick) + 1).padStart(2, '0')}/${year}`;
}

export function formatClock(tick: number): string {
  const h = hourOf(tick);
  return `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
}

const manhattan = (ax: number, ay: number, bx: number, by: number) => Math.abs(ax - bx) + Math.abs(ay - by);

const TASK_WORK: Record<string, number> = { chop: CHOP_WORK, mine: MINE_WORK, sow: 15, harvest: 15, smelt: 80, eat: 8, haul: 2 };

const EMOTE: Partial<Record<TaskKind, { text: string; always: boolean }>> = {
  chop: { text: '🪓', always: false },
  mine: { text: '⛏️', always: false },
  build: { text: '🔨', always: false },
  supply: { text: '📦', always: false },
  haul: { text: '📦', always: false },
  sow: { text: '🌱', always: false },
  harvest: { text: '🧺', always: false },
  smelt: { text: '🔥', always: false },
  eat: { text: '🍎', always: true },
  sleep: { text: '💤', always: true },
  guard: { text: '🛡️', always: true },
  flee: { text: '😱', always: true },
  chat: { text: '💬', always: true },
};

const bpReady = (b: Blueprint): boolean =>
  (Object.keys(b.need) as ItemType[]).every((t) => (b.have[t] ?? 0) >= (b.need[t] ?? 0));

export class Game {
  world: World;
  colonists: Colonist[] = [];
  enemies: Enemy[] = [];
  /** Uma pilha por tile (chave = índice do tile). */
  items = new Map<number, Item>();
  blueprints = new Map<number, Blueprint>();
  /** Trabalho já feito em árvores/pedras (persiste se o colono for interrompido). */
  workDone = new Map<number, number>();
  /** Tiles de terreno alterados (o renderer redesenha). */
  changed: number[] = [];
  /** Efeitos visuais pendentes (o renderer esvazia). */
  fx: FxEvent[] = [];
  events: GameEvent[] = [];
  stats: Stats = { kills: 0, deaths: 0, history: { mood: [], pop: [], wealth: [] } };
  squad: { drafted: boolean; rally: { x: number; y: number } | null; version: number } = {
    drafted: false,
    rally: null,
    version: 0,
  };
  mission = { level: 0, target: 20 };
  rng: Random;
  tick = 0;
  /** 0 = pausado, 1..3 = velocidade. */
  speed = 1;
  nextRaid = 8000;
  nextArrival = 2400;
  nextId = 0;
  gameOver = false;

  private lastStockHint = -99999;
  private lastMaterialHint = -99999;
  private claims = new Map<string, number>();
  private unreachable = new Map<string, number>();
  private cache = {
    chop: [] as number[],
    mine: [] as number[],
    sow: [] as number[],
    harvest: [] as number[],
    stock: [] as number[],
    furnace: [] as number[],
    bed: [] as number[],
  };

  constructor(
    readonly seed: number,
    snapshot?: Snapshot,
  ) {
    this.rng = new Random(seed ^ 0x9e3779b9);
    if (snapshot) {
      this.world = new World(128, 128);
      this.restore(snapshot);
    } else {
      this.world = generateWorld(seed);
      this.spawnColonists(5);
      this.spawnStartItems();
      this.log('Colônia foi fundada!', 'good');
      this.log('Início da época de plantio!', 'info');
    }
    this.refreshCache();
  }

  // ---------------------------------------------------------------- criação

  private spawnColonists(count: number): void {
    for (let i = 0; i < count; i++) this.spawnColonist();
  }

  private spawnColonist(): Colonist | null {
    const cx = this.world.width >> 1;
    const cy = this.world.height >> 1;
    let x = -1;
    let y = -1;
    for (let tries = 0; tries < 80; tries++) {
      const tx = cx + this.rng.int(9) - 4;
      const ty = cy + this.rng.int(9) - 4;
      if (this.world.isWalkable(tx, ty) && !this.colonists.some((c) => c.x === tx && c.y === ty)) {
        x = tx;
        y = ty;
        break;
      }
    }
    if (x < 0) return null;
    const id = this.nextId++;
    const role = ROLES[id % ROLES.length];
    const skills = {} as Record<Skill, number>;
    for (const s of SKILLS) skills[s] = this.rng.int(90);
    skills[ROLE_SKILL[role]] = 180 + this.rng.int(120);
    const c: Colonist = {
      id,
      name: COLONIST_NAMES[id % COLONIST_NAMES.length],
      role,
      x,
      y,
      fx: x,
      fy: y,
      t: 1,
      facing: this.rng.int(2) === 0 ? 1 : -1,
      path: [],
      hunger: 75 + this.rng.int(25),
      energy: 70 + this.rng.int(30),
      hp: 100,
      mood: 70,
      squad: false,
      task: null,
      carrying: null,
      skills,
      bubble: null,
      cd: 0,
      idle: this.rng.int(20),
      sleeping: false,
      fighting: false,
      flash: -999,
      lastChat: -9999,
      social: 0,
      groundSleep: 0,
      bedBonus: 0,
      hair: id % 5,
      cloth: (id * 2) % 5,
    };
    this.colonists.push(c);
    return c;
  }

  private spawnStartItems(): void {
    const cx = this.world.width >> 1;
    const cy = this.world.height >> 1;
    this.placeItem('wood', 30, cx + 5, cy + 2);
    this.placeItem('stone', 20, cx + 5, cy - 2);
    this.placeItem('potato', 16, cx - 5, cy + 2);
  }

  log(text: string, kind: GameEvent['kind'] = 'info'): void {
    this.events.push({ tick: this.tick, text, kind });
    if (this.events.length > 100) this.events.shift();
  }

  private emit(e: FxEvent): void {
    this.fx.push(e);
    if (this.fx.length > 400) this.fx.shift();
  }

  private say(c: Colonist, text: string, ticks = 40): void {
    c.bubble = { text, until: this.tick + ticks };
  }

  // ---------------------------------------------------------------- itens

  /** Coloca itens no tile (ou no mais próximo livre / com pilha do mesmo tipo). */
  placeItem(type: ItemType, count: number, x: number, y: number): void {
    const w = this.world;
    let remaining = count;
    for (let r = 0; r <= 10 && remaining > 0; r++) {
      for (let dy = -r; dy <= r && remaining > 0; dy++) {
        for (let dx = -r; dx <= r && remaining > 0; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (!w.isWalkable(nx, ny)) continue;
          const i = w.index(nx, ny);
          if (w.crop[i] > 0 || this.blueprints.has(i)) continue;
          const it = this.items.get(i);
          if (!it) {
            const n = Math.min(remaining, STACK_MAX);
            this.items.set(i, { type, x: nx, y: ny, count: n });
            remaining -= n;
          } else if (it.type === type && it.count < STACK_MAX) {
            const n = Math.min(remaining, STACK_MAX - it.count);
            it.count += n;
            remaining -= n;
          }
        }
      }
    }
  }

  /** Produz itens com um aviso flutuante (+N Nome). */
  private produce(type: ItemType, count: number, x: number, y: number): void {
    this.placeItem(type, count, x, y);
    this.emit({ k: 'gain', x: x + 0.5, y, text: `+${count} ${ITEM_INFO[type].name}`, color: '#fff3a0' });
  }

  countItem(type: ItemType): number {
    let n = 0;
    for (const it of this.items.values()) if (it.type === type) n += it.count;
    return n;
  }

  countAll(): Record<ItemType, number> {
    const out = {} as Record<ItemType, number>;
    for (const t of ITEM_ORDER) out[t] = 0;
    for (const it of this.items.values()) out[it.type] += it.count;
    return out;
  }

  /** Remove `n` itens do tipo (de qualquer pilha). Retorna false sem alterar nada se faltar. */
  consume(type: ItemType, n: number): boolean {
    if (this.countItem(type) < n) return false;
    let left = n;
    for (const [i, it] of [...this.items]) {
      if (it.type !== type) continue;
      const take = Math.min(left, it.count);
      it.count -= take;
      left -= take;
      if (it.count <= 0) this.items.delete(i);
      if (left <= 0) break;
    }
    return true;
  }

  wealth(): number {
    let sum = 0;
    for (const it of this.items.values()) sum += ITEM_INFO[it.type].value * it.count;
    const s = this.world.structure;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === 1) sum += 5;
      else if (s[i] === 2) sum += 20;
      else if (s[i] === 3) sum += 30;
    }
    return sum;
  }

  bedCount(): number {
    return this.cache.bed.length;
  }

  /** Quem reservou esse recurso (ou undefined). */
  claimedBy(key: string): number | undefined {
    return this.claims.get(key);
  }

  // ---------------------------------------------------------------- ordens do jogador

  private normalize(r: Rect): Rect {
    const w = this.world;
    return {
      x0: Math.max(0, Math.min(r.x0, r.x1)),
      y0: Math.max(0, Math.min(r.y0, r.y1)),
      x1: Math.min(w.width - 1, Math.max(r.x0, r.x1)),
      y1: Math.min(w.height - 1, Math.max(r.y0, r.y1)),
    };
  }

  /** Marca (ou cancela) ordens de cortar/minerar. Retorna quantos tiles foram afetados. */
  designate(what: 'chop' | 'mine' | 'cancel', rect: Rect): number {
    const r = this.normalize(rect);
    const w = this.world;
    let n = 0;
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        const i = w.index(x, y);
        if (what === 'chop' && w.trees[i]) {
          w.designation[i] = 1;
          n++;
        } else if (what === 'mine' && w.tiles[i] === Tile.Stone) {
          w.designation[i] = 2;
          n++;
        } else if (what === 'cancel') {
          if (w.designation[i]) n++;
          w.designation[i] = 0;
          if (this.blueprints.has(i)) {
            this.cancelBlueprint(i);
            n++;
          }
        }
      }
    }
    this.refreshCache();
    return n;
  }

  /** Cancela a ordem de cortar/minerar de um tile. */
  cancelDesignation(i: number): void {
    this.world.designation[i] = 0;
    this.refreshCache();
  }

  /** Cancela uma obra e devolve os materiais já entregues. */
  cancelBlueprint(i: number): void {
    const bp = this.blueprints.get(i);
    if (!bp) return;
    this.blueprints.delete(i);
    const w = this.world;
    for (const t of Object.keys(bp.have) as ItemType[]) {
      const n = bp.have[t] ?? 0;
      if (n > 0) this.placeItem(t, n, i % w.width, Math.floor(i / w.width));
    }
  }

  /** Demole uma estrutura e devolve os materiais. */
  demolish(i: number): boolean {
    const w = this.world;
    const kind = w.structure[i];
    if (!kind) return false;
    w.structure[i] = 0;
    const cost = STRUCTS[kind].cost;
    for (const t of Object.keys(cost) as ItemType[]) this.placeItem(t, cost[t]!, i % w.width, Math.floor(i / w.width));
    this.refreshCache();
    return true;
  }

  /** Interrompe o que um colono está fazendo (e cancela a ordem de cortar/minerar, se for o caso). */
  cancelColonistTask(id: number): void {
    const c = this.colonists.find((k) => k.id === id);
    if (!c?.task) return;
    const t = c.task;
    if (t.kind === 'chop' || t.kind === 'mine') this.world.designation[this.world.index(t.tx, t.ty)] = 0;
    this.abortTask(c);
    c.idle = 40;
    this.refreshCache();
  }

  paintZone(what: 'stock' | 'farm' | 'erase', crop: number, rect: Rect): number {
    const r = this.normalize(rect);
    const w = this.world;
    let n = 0;
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        const i = w.index(x, y);
        const t = w.tiles[i];
        if (what === 'erase') {
          if (w.zone[i]) n++;
          w.zone[i] = 0;
          w.zoneCrop[i] = 0;
          w.crop[i] = 0;
          w.growth[i] = 0;
          continue;
        }
        if (t === Tile.Water || t === Tile.Stone || w.trees[i] || w.structure[i]) continue;
        if (what === 'stock') {
          w.zone[i] = 1;
          w.zoneCrop[i] = 0;
          w.crop[i] = 0;
          w.growth[i] = 0;
          n++;
        } else {
          if (this.blueprints.has(i)) continue;
          if (w.zone[i] !== 2 || w.zoneCrop[i] !== crop) {
            w.crop[i] = 0;
            w.growth[i] = 0;
          }
          w.zone[i] = 2;
          w.zoneCrop[i] = crop;
          n++;
        }
      }
    }
    this.refreshCache();
    return n;
  }

  private outstanding(type: ItemType): number {
    let n = 0;
    for (const b of this.blueprints.values()) n += Math.max(0, (b.need[type] ?? 0) - (b.have[type] ?? 0));
    return n;
  }

  /**
   * Cria projetos de construção. Os materiais não são gastos na hora: colonos
   * precisam levá-los até a obra. Só aceita se houver material livre suficiente.
   */
  placeBlueprint(kind: number, rect: Rect): { placed: number; lacking: boolean } {
    const r = this.normalize(rect);
    const w = this.world;
    const cost = STRUCTS[kind].cost;
    const types = Object.keys(cost) as ItemType[];
    let placed = 0;
    let lacking = false;
    for (let y = r.y0; y <= r.y1 && !lacking; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        const i = w.index(x, y);
        if (!w.isWalkable(x, y) || w.structure[i] || w.crop[i] || w.zone[i] === 2) continue;
        if (this.blueprints.has(i) || this.items.has(i)) continue;
        if (types.some((t) => this.countItem(t) - this.outstanding(t) < cost[t]!)) {
          lacking = true;
          break;
        }
        this.blueprints.set(i, {
          kind,
          work: STRUCTS[kind].work,
          total: STRUCTS[kind].work,
          need: { ...cost },
          have: {},
          incoming: {},
        });
        placed++;
      }
    }
    return { placed, lacking };
  }

  toggleSquadMember(id: number): void {
    const c = this.colonists.find((k) => k.id === id);
    if (c) c.squad = !c.squad;
  }

  setDrafted(on: boolean): void {
    if (this.squad.drafted === on) return;
    this.squad.drafted = on;
    this.squad.version++;
    this.log(on ? 'Esquadrão Alfa convocado.' : 'Esquadrão Alfa dispensado.', 'info');
  }

  setRally(x: number, y: number): void {
    this.squad.rally = { x, y };
    this.squad.version++;
  }

  spawnEnemy(x: number, y: number): Enemy {
    const e: Enemy = {
      id: this.nextId++,
      x,
      y,
      fx: x,
      fy: y,
      t: 1,
      facing: -1,
      hp: 25,
      path: [],
      cd: 0,
      repath: 0,
      flash: -999,
      stuck: 0,
    };
    this.enemies.push(e);
    return e;
  }

  // ---------------------------------------------------------------- loop

  step(): void {
    if (this.gameOver) return;
    this.tick++;
    if (this.tick % 10 === 0) this.refreshCache(true);
    for (const c of [...this.colonists]) this.updateColonist(c);
    for (const e of [...this.enemies]) this.updateEnemy(e);
    if (this.tick % TICKS_PER_MONTH === 0) this.monthly();
    if (this.tick % 20 === 0) this.checkMission();
    if (this.tick >= this.nextRaid) {
      this.spawnRaid();
      this.nextRaid = this.tick + 9000 + this.rng.int(6000);
    }
    if (this.tick >= this.nextArrival) {
      this.nextArrival = this.tick + 2400;
      this.tryArrival();
    }
  }

  private monthly(): void {
    const n = this.colonists.length;
    const mood = n ? this.colonists.reduce((s, c) => s + c.mood, 0) / n : 0;
    const h = this.stats.history;
    h.mood.push(Math.round(mood));
    h.pop.push(n);
    h.wealth.push(this.wealth());
    for (const k of ['mood', 'pop', 'wealth'] as const) if (h[k].length > 60) h[k].shift();
    const m = monthOf(this.tick);
    if (m === 0) this.log('Início da época de plantio!', 'info');
    else if (m === 6) this.log('O outono chegou. Colha antes do inverno.', 'info');
    else if (m === 9) this.log('O inverno chegou. As plantações pararam de crescer.', 'bad');
  }

  private checkMission(): void {
    if (this.countItem('ingot') < this.mission.target) return;
    this.consume('ingot', this.mission.target);
    this.mission.level++;
    this.log(`Missão cumprida! ${this.mission.target} lingotes entregues.`, 'good');
    this.mission.target = 20 + 10 * this.mission.level;
  }

  private tryArrival(): void {
    if (this.colonists.length >= MAX_COLONISTS || this.colonists.length >= this.bedCount()) return;
    const c = this.spawnColonist();
    if (c) this.log(`${c.name} se juntou à colônia!`, 'good');
  }

  private spawnRaid(): void {
    const w = this.world;
    const n = 2 + this.mission.level + Math.floor(this.tick / 24000);
    const side = this.rng.int(4);
    let spawned = 0;
    for (let tries = 0; tries < 300 && spawned < n; tries++) {
      const p = this.rng.int(w.width - 8) + 4;
      const x = side === 0 ? 1 : side === 1 ? w.width - 2 : p;
      const y = side === 2 ? 1 : side === 3 ? w.height - 2 : p;
      if (w.isWalkable(x, y) && !this.enemies.some((e) => e.x === x && e.y === y)) {
        this.spawnEnemy(x, y);
        spawned++;
      }
    }
    if (spawned > 0) this.log(`Ataque! ${spawned} invasores se aproximam.`, 'bad');
  }

  // ---------------------------------------------------------------- cache

  private refreshCache(grow = false): void {
    const w = this.world;
    const c = this.cache;
    c.chop.length = c.mine.length = c.sow.length = c.harvest.length = 0;
    c.stock.length = c.furnace.length = c.bed.length = 0;
    const planting = isPlantingSeason(this.tick);
    const growing = seasonOf(this.tick) <= 2;
    for (let i = 0; i < w.zone.length; i++) {
      const d = w.designation[i];
      if (d === 1) c.chop.push(i);
      else if (d === 2) c.mine.push(i);
      const z = w.zone[i];
      if (z === 1) c.stock.push(i);
      else if (z === 2) {
        const cr = w.crop[i];
        if (cr === 0) {
          if (planting && w.zoneCrop[i] > 0) c.sow.push(i);
        } else {
          const need = CROPS[cr].grow;
          if (grow && growing && w.growth[i] < need) w.growth[i] = Math.min(need, w.growth[i] + 10);
          if (w.growth[i] >= need) c.harvest.push(i);
        }
      }
      const s = w.structure[i];
      if (s === 3) c.furnace.push(i);
      else if (s === 2) c.bed.push(i);
    }
  }

  // ---------------------------------------------------------------- colonos

  private rate(c: Colonist, kind: TaskKind): number {
    const skill = TASK_SKILL[kind];
    return 1 + (skill ? skillLevel(c.skills[skill]) * 0.1 : 0);
  }

  private addXp(c: Colonist, kind: TaskKind, amount: number): void {
    const skill = TASK_SKILL[kind];
    if (!skill) return;
    const before = skillLevel(c.skills[skill]);
    c.skills[skill] += amount;
    const after = skillLevel(c.skills[skill]);
    if (after > before) {
      this.say(c, '⭐', 60);
      this.log(`${c.name} subiu para o nível ${after} em ${SKILL_NAME[skill]}.`, 'good');
    }
  }

  private updateColonist(c: Colonist): void {
    const sleeping = c.task?.kind === 'sleep' && c.task.stage === 'work';
    c.sleeping = sleeping;
    c.hunger = Math.max(0, c.hunger - (sleeping ? 0.01 : 0.02));
    if (!sleeping) c.energy = Math.max(0, c.energy - 0.025);
    if (c.hunger <= 0) c.hp -= 0.05;
    else if (c.hp < 100 && c.hunger > 30) c.hp = Math.min(100, c.hp + 0.01);
    if (c.groundSleep > 0) c.groundSleep--;
    if (c.bedBonus > 0) c.bedBonus--;
    if (c.social > 0) c.social--;
    let target = 75;
    if (c.hunger < 30) target -= 25;
    else if (c.hunger < 55) target -= 10;
    if (c.energy < 25) target -= 15;
    if (c.groundSleep > 0) target -= 10;
    if (c.bedBonus > 0) target += 10;
    if (c.social > 0) target += 8;
    c.mood += (target - c.mood) * 0.005;

    if (c.hp <= 0) {
      this.killColonist(c, c.hunger <= 0 ? 'de fome' : 'em combate');
      return;
    }
    if (c.cd > 0) c.cd--;
    if (c.t < 1) {
      c.t = Math.min(1, c.t + 1 / MOVE_TICKS);
      return;
    }

    c.fighting = false;
    const foe = this.nearestEnemy(c.x, c.y);
    if (foe) {
      if (this.wantsFight(c, foe.dist)) {
        if (c.task) this.abortTask(c);
        c.fighting = true;
        if (c.cd === 0 && foe.dist > 1 && !c.bubble) this.say(c, '⚔️', 30);
        this.fight(c, foe.enemy, foe.dist);
        return;
      }
      if (c.hp < 50 && foe.dist <= 6 && c.task?.kind !== 'flee') {
        this.abortTask(c);
        this.startFlee(c, foe.enemy);
      }
    }

    if (!c.task) {
      this.decide(c);
      if (!c.task) return;
    }
    this.runTask(c, c.task);
  }

  private killColonist(c: Colonist, cause: string): void {
    this.undoSupply(c);
    if (c.task) this.releaseClaims(c.task);
    if (c.carrying) this.placeItem(c.carrying.type, c.carrying.count, c.x, c.y);
    this.emit({ k: 'death', x: c.x + 0.5, y: c.y, foe: false });
    this.colonists = this.colonists.filter((k) => k !== c);
    this.stats.deaths++;
    this.log(`${c.name} morreu ${cause}.`, 'bad');
    if (this.colonists.length === 0) {
      this.gameOver = true;
      this.log('Todos os colonos morreram. Fim de jogo.', 'bad');
    }
  }

  private releaseClaims(t: Task): void {
    for (const k of t.claims) this.claims.delete(k);
  }

  /** Devolve à obra a contagem de material que o colono ia entregar. */
  private undoSupply(c: Colonist): void {
    const t = c.task;
    if (!t || t.kind !== 'supply' || t.phase !== 1 || !c.carrying) return;
    const bp = this.blueprints.get(t.dest);
    if (bp) bp.incoming[c.carrying.type] = Math.max(0, (bp.incoming[c.carrying.type] ?? 0) - c.carrying.count);
  }

  private abortTask(c: Colonist): void {
    this.undoSupply(c);
    if (c.task) this.releaseClaims(c.task);
    c.task = null;
    c.path = [];
  }

  private finishTask(c: Colonist): void {
    if (c.task) this.releaseClaims(c.task);
    c.task = null;
    c.path = [];
  }

  private markUnreachable(kind: string, i: number): void {
    this.unreachable.set(`${kind}:${i}`, this.tick + 600);
  }

  private isUnreachable(kind: string, i: number): boolean {
    const key = `${kind}:${i}`;
    const until = this.unreachable.get(key);
    if (until === undefined) return false;
    if (until <= this.tick) {
      this.unreachable.delete(key);
      return false;
    }
    return true;
  }

  private moveTo(c: Colonist, next: number): boolean {
    const w = this.world;
    const nx = next % w.width;
    const ny = Math.floor(next / w.width);
    if (!w.isWalkable(nx, ny)) return false;
    if (nx !== c.x) c.facing = nx > c.x ? 1 : -1;
    c.fx = c.x;
    c.fy = c.y;
    c.x = nx;
    c.y = ny;
    c.t = 0;
    return true;
  }

  private begin(
    c: Colonist,
    kind: TaskKind,
    t: { tx: number; ty: number; sx: number; sy: number },
    path: number[],
    work: number,
    claims: string[] = [],
    extra: Partial<Task> = {},
  ): true {
    for (const k of claims) this.claims.set(k, c.id);
    c.task = {
      kind,
      tx: t.tx,
      ty: t.ty,
      sx: t.sx,
      sy: t.sy,
      stage: 'move',
      work,
      total: work,
      phase: 0,
      dest: -1,
      itemType: null,
      aux: -1,
      claims,
      version: this.squad.version,
      ...extra,
    };
    c.path = path;
    const em = EMOTE[kind];
    if (em && (em.always || this.rng.int(100) < 30)) this.say(c, em.text);
    return true;
  }

  /** Caminho até o tile alvo (ou até um vizinho, se `adjacent`). */
  private reach(c: Colonist, i: number, adjacent: boolean): { sx: number; sy: number; path: number[] } | null {
    const w = this.world;
    const tx = i % w.width;
    const ty = Math.floor(i / w.width);
    if (!adjacent) {
      const path = findPath(w, c.x, c.y, tx, ty);
      return path ? { sx: tx, sy: ty, path } : null;
    }
    if (manhattan(c.x, c.y, tx, ty) === 1 && w.isWalkable(c.x, c.y)) return { sx: c.x, sy: c.y, path: [] };
    const neigh = [
      [tx + 1, ty],
      [tx - 1, ty],
      [tx, ty + 1],
      [tx, ty - 1],
    ]
      .filter(([x, y]) => w.isWalkable(x, y))
      .sort((a, b) => manhattan(c.x, c.y, a[0], a[1]) - manhattan(c.x, c.y, b[0], b[1]));
    for (const [x, y] of neigh.slice(0, 2)) {
      const path = findPath(w, c.x, c.y, x, y);
      if (path) return { sx: x, sy: y, path };
    }
    return null;
  }

  /** Até 3 candidatos mais próximos, ignorando reservados e inalcançáveis. */
  private nearest(c: Colonist, kind: string, list: number[]): number[] {
    const w = this.world;
    const scored: Array<[number, number]> = [];
    for (const i of list) {
      if (this.claims.has(`${kind}:${i}`) || this.isUnreachable(kind, i)) continue;
      scored.push([manhattan(c.x, c.y, i % w.width, Math.floor(i / w.width)), i]);
    }
    scored.sort((a, b) => a[0] - b[0]);
    return scored.slice(0, 3).map((s) => s[1]);
  }

  private decide(c: Colonist): void {
    c.path = [];
    if (c.hunger < 35 && this.tryEat(c)) return;
    if (c.energy < 20 && this.trySleep(c)) return;
    if (this.squad.drafted && c.squad && this.tryGuard(c)) return;
    if (c.hunger < 55 && this.tryEat(c)) return;
    if (c.energy < 35 && this.trySleep(c)) return;
    if (isNight(this.tick) && c.energy < 80 && this.trySleep(c)) return;
    if (c.carrying && this.tryDeliver(c)) return;
    if (c.idle > 0) {
      c.idle--;
      return;
    }
    for (const kind of ROLE_PRIORITY[c.role]) if (this.tryWork(c, kind)) return;
    if (this.rng.int(100) < 40 && this.tryChat(c)) return;
    if (!this.tryWander(c)) c.idle = 10;
  }

  private tryEat(c: Colonist): boolean {
    const w = this.world;
    const scored: Array<[number, number]> = [];
    for (const [i, it] of this.items) {
      if (ITEM_INFO[it.type].food <= 0 || this.claims.has(`item:${i}`) || this.isUnreachable('eat', i)) continue;
      scored.push([manhattan(c.x, c.y, it.x, it.y), i]);
    }
    scored.sort((a, b) => a[0] - b[0]);
    for (const [, i] of scored.slice(0, 3)) {
      const path = findPath(w, c.x, c.y, i % w.width, Math.floor(i / w.width));
      if (!path) {
        this.markUnreachable('eat', i);
        continue;
      }
      const tx = i % w.width;
      const ty = Math.floor(i / w.width);
      return this.begin(c, 'eat', { tx, ty, sx: tx, sy: ty }, path, TASK_WORK.eat, [`item:${i}`]);
    }
    if (c.hunger < 35 && !c.bubble && this.rng.int(100) < 3) this.say(c, '😫', 50);
    return false;
  }

  private trySleep(c: Colonist): boolean {
    const w = this.world;
    for (const i of this.nearest(c, 'bed', this.cache.bed)) {
      const tx = i % w.width;
      const ty = Math.floor(i / w.width);
      const path = findPath(w, c.x, c.y, tx, ty);
      if (!path) {
        this.markUnreachable('bed', i);
        continue;
      }
      return this.begin(c, 'sleep', { tx, ty, sx: tx, sy: ty }, path, Infinity, [`bed:${i}`], { dest: i });
    }
    return this.begin(c, 'sleep', { tx: c.x, ty: c.y, sx: c.x, sy: c.y }, [], Infinity, [], { dest: -1 });
  }

  private tryGuard(c: Colonist): boolean {
    const w = this.world;
    const rally = this.squad.rally;
    let sx = c.x;
    let sy = c.y;
    let path: number[] = [];
    if (rally) {
      const idx = this.colonists.filter((k) => k.squad).indexOf(c);
      const tx = rally.x + (idx % 3) - 1;
      const ty = rally.y + (Math.floor(idx / 3) % 3) - 1;
      const target = w.isWalkable(tx, ty) ? [tx, ty] : [rally.x, rally.y];
      const p = findPath(w, c.x, c.y, target[0], target[1]);
      if (p) {
        sx = target[0];
        sy = target[1];
        path = p;
      }
    }
    return this.begin(c, 'guard', { tx: sx, ty: sy, sx, sy }, path, Infinity);
  }

  private tryDeliver(c: Colonist): boolean {
    const carry = c.carrying!;
    const dest = this.findStockTile(carry.type, c.x, c.y);
    if (dest >= 0) {
      const w = this.world;
      const dx = dest % w.width;
      const dy = Math.floor(dest / w.width);
      const path = findPath(w, c.x, c.y, dx, dy);
      if (path) {
        return this.begin(c, 'haul', { tx: dx, ty: dy, sx: dx, sy: dy }, path, TASK_WORK.haul, [`dest:${dest}`], {
          phase: 1,
          dest,
        });
      }
      this.markUnreachable('dest', dest);
    }
    this.placeItem(carry.type, carry.count, c.x, c.y);
    c.carrying = null;
    return false;
  }

  private findStockTile(type: ItemType, fx: number, fy: number): number {
    const w = this.world;
    let best = -1;
    let bestD = Infinity;
    for (const i of this.cache.stock) {
      if (this.claims.has(`dest:${i}`) || this.isUnreachable('dest', i)) continue;
      const x = i % w.width;
      const y = Math.floor(i / w.width);
      if (!w.isWalkable(x, y)) continue;
      const it = this.items.get(i);
      if (it && (it.type !== type || it.count >= STACK_MAX)) continue;
      const d = manhattan(fx, fy, x, y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  private tryWander(c: Colonist): boolean {
    const w = this.world;
    const tx = c.x + this.rng.int(21) - 10;
    const ty = c.y + this.rng.int(21) - 10;
    const path = findPath(w, c.x, c.y, tx, ty, 1500);
    if (!path || path.length === 0) return false;
    if (!c.bubble && this.rng.int(100) < 10) this.say(c, c.mood > 70 ? '😊' : c.mood < 45 ? '😞' : '🙂', 50);
    return this.begin(c, 'wander', { tx, ty, sx: tx, sy: ty }, path, 1);
  }

  /** Dois colonos ociosos conversam: o iniciador vai até o parceiro, que espera parado. */
  private tryChat(c: Colonist): boolean {
    if (this.tick - c.lastChat < 900) return false;
    let partner: Colonist | null = null;
    let bestD = 15;
    for (const p of this.colonists) {
      if (p === c || p.t < 1 || p.fighting || this.tick - p.lastChat < 400) continue;
      if (p.task && p.task.kind !== 'wander') continue;
      if (this.squad.drafted && p.squad) continue;
      const d = manhattan(c.x, c.y, p.x, p.y);
      if (d < bestD) {
        bestD = d;
        partner = p;
      }
    }
    if (!partner) return false;
    const r = this.reach(c, this.world.index(partner.x, partner.y), true);
    if (!r) return false;
    this.abortTask(partner);
    this.begin(partner, 'chatwait', { tx: partner.x, ty: partner.y, sx: partner.x, sy: partner.y }, [], 200, [], {
      aux: c.id,
    });
    partner.task!.stage = 'work';
    return this.begin(c, 'chat', { tx: partner.x, ty: partner.y, sx: r.sx, sy: r.sy }, r.path, 60, [], {
      aux: partner.id,
    });
  }

  private startFlee(c: Colonist, e: Enemy): void {
    const w = this.world;
    let best: { x: number; y: number; d: number } | null = null;
    for (let k = 0; k < 8; k++) {
      const x = c.x + this.rng.int(21) - 10;
      const y = c.y + this.rng.int(21) - 10;
      if (!w.isWalkable(x, y)) continue;
      const d = manhattan(x, y, e.x, e.y);
      if (!best || d > best.d) best = { x, y, d };
    }
    if (!best) return;
    const path = findPath(w, c.x, c.y, best.x, best.y, 2000);
    if (path && path.length > 0) this.begin(c, 'flee', { tx: best.x, ty: best.y, sx: best.x, sy: best.y }, path, 1);
  }

  private tryWork(c: Colonist, kind: WorkKind): boolean {
    const w = this.world;
    switch (kind) {
      case 'chop':
        return this.tryTile(c, 'chop', this.cache.chop, true);
      case 'mine':
        return this.tryTile(c, 'mine', this.cache.mine, true);
      case 'sow':
        return this.tryTile(c, 'sow', this.cache.sow, false);
      case 'harvest':
        return this.tryTile(c, 'harvest', this.cache.harvest, false);
      case 'build': {
        const ready: number[] = [];
        for (const [i, b] of this.blueprints) if (bpReady(b)) ready.push(i);
        return this.tryTile(c, 'build', ready, true);
      }
      case 'supply':
        return this.trySupply(c);
      case 'smelt':
        if (this.countItem('ore') < 2 || this.countItem('wood') < 1) return false;
        return this.tryTile(c, 'smelt', this.cache.furnace, true);
      case 'haul': {
        const scored: Array<[number, number]> = [];
        for (const [i, it] of this.items) {
          if (w.zone[i] === 1 || this.claims.has(`item:${i}`) || this.isUnreachable('haul', i)) continue;
          scored.push([manhattan(c.x, c.y, it.x, it.y), i]);
        }
        scored.sort((a, b) => a[0] - b[0]);
        for (const [, i] of scored.slice(0, 3)) {
          const it = this.items.get(i)!;
          const dest = this.findStockTile(it.type, it.x, it.y);
          if (dest < 0) {
            if (this.tick - this.lastStockHint > 3600) {
              this.lastStockHint = this.tick;
              this.log('Há itens soltos e a zona de estoque está cheia ou não existe. Crie ou aumente uma zona.', 'info');
            }
            continue;
          }
          const path = findPath(w, c.x, c.y, it.x, it.y);
          if (!path) {
            this.markUnreachable('haul', i);
            continue;
          }
          return this.begin(
            c,
            'haul',
            { tx: it.x, ty: it.y, sx: it.x, sy: it.y },
            path,
            TASK_WORK.haul,
            [`item:${i}`, `dest:${dest}`],
            { phase: 0, dest },
          );
        }
        return false;
      }
    }
  }

  /** Leva material do chão até uma obra que ainda precisa dele. */
  private trySupply(c: Colonist): boolean {
    const w = this.world;
    const cands: Array<{ bp: number; type: ItemType; d: number }> = [];
    for (const [i, b] of this.blueprints) {
      for (const t of Object.keys(b.need) as ItemType[]) {
        const deficit = (b.need[t] ?? 0) - (b.have[t] ?? 0) - (b.incoming[t] ?? 0);
        if (deficit > 0) cands.push({ bp: i, type: t, d: manhattan(c.x, c.y, i % w.width, Math.floor(i / w.width)) });
      }
    }
    cands.sort((a, b) => a.d - b.d);
    for (const cand of cands.slice(0, 3)) {
      if (this.isUnreachable('supply', cand.bp)) continue;
      let best = -1;
      let bd = Infinity;
      for (const [i, it] of this.items) {
        if (it.type !== cand.type || this.claims.has(`item:${i}`)) continue;
        const d = manhattan(c.x, c.y, it.x, it.y);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      if (best < 0) {
        if (this.tick - this.lastMaterialHint > 3600) {
          this.lastMaterialHint = this.tick;
          this.log(`Faltam ${ITEM_INFO[cand.type].name.toLowerCase()} para terminar as obras.`, 'info');
        }
        continue;
      }
      const it = this.items.get(best)!;
      const path = findPath(w, c.x, c.y, it.x, it.y);
      if (!path) {
        this.markUnreachable('supply', cand.bp);
        continue;
      }
      return this.begin(c, 'supply', { tx: it.x, ty: it.y, sx: it.x, sy: it.y }, path, TASK_WORK.haul, [`item:${best}`], {
        phase: 0,
        dest: cand.bp,
        itemType: cand.type,
      });
    }
    return false;
  }

  private tryTile(c: Colonist, kind: WorkKind, list: number[], adjacent: boolean): boolean {
    const w = this.world;
    for (const i of this.nearest(c, kind, list)) {
      const r = this.reach(c, i, adjacent);
      if (!r) {
        this.markUnreachable(kind, i);
        continue;
      }
      return this.begin(
        c,
        kind,
        { tx: i % w.width, ty: Math.floor(i / w.width), sx: r.sx, sy: r.sy },
        r.path,
        TASK_WORK[kind] ?? 1,
        [`${kind}:${i}`],
      );
    }
    return false;
  }

  private runTask(c: Colonist, task: Task): void {
    if (task.kind === 'guard' && (!this.squad.drafted || !c.squad || task.version !== this.squad.version)) {
      this.abortTask(c);
      return;
    }
    if (task.stage === 'move') {
      if (c.path.length > 0) {
        if (!this.moveTo(c, c.path.shift()!)) this.abortTask(c);
        return;
      }
      if (c.x !== task.sx || c.y !== task.sy) {
        this.abortTask(c);
        return;
      }
      this.arrive(c, task);
      return;
    }

    const w = this.world;
    const i = w.index(task.tx, task.ty);
    const showHit = this.tick % 6 === c.id % 6;
    switch (task.kind) {
      case 'sleep':
        c.energy = Math.min(100, c.energy + (task.dest >= 0 ? 0.15 : 0.07));
        if (c.energy >= 95 || (!isNight(this.tick) && c.energy >= 75)) {
          if (task.dest >= 0) c.bedBonus = 6000;
          else c.groundSleep = 6000;
          this.finishTask(c);
        }
        return;
      case 'chatwait': {
        task.work -= 1;
        const p = this.colonists.find((k) => k.id === task.aux);
        const arrived = p?.task?.kind === 'chat' && p.task.stage === 'work';
        if (!p || (!arrived && task.work < 100) || task.work <= 0) this.finishTask(c);
        return;
      }
      case 'chat':
        task.work -= 1;
        if (task.work % 20 === 0) {
          const p = this.colonists.find((k) => k.id === task.aux);
          this.say(task.work % 40 === 0 ? c : (p ?? c), task.work % 40 === 0 ? '💬' : '😄', 25);
        }
        if (task.work <= 0) this.complete(c, task);
        return;
      case 'build': {
        const bp = this.blueprints.get(i);
        if (!bp) {
          this.finishTask(c);
          return;
        }
        bp.work -= this.rate(c, 'build');
        if (showHit) this.emit({ k: 'hit', x: task.tx + 0.5, y: task.ty + 0.5, mat: 'build' });
        if (bp.work <= 0) this.complete(c, task);
        return;
      }
      default:
        break;
    }

    task.work -= this.rate(c, task.kind);
    if (task.kind === 'chop' || task.kind === 'mine') this.workDone.set(i, task.total - task.work);
    if (showHit) {
      const mat =
        task.kind === 'chop' ? 'wood' : task.kind === 'mine' ? 'stone' : task.kind === 'smelt' ? 'smelt' : 'plant';
      if (task.kind !== 'eat' && task.kind !== 'haul' && task.kind !== 'supply' && task.kind !== 'guard') {
        this.emit({ k: 'hit', x: task.tx + 0.5, y: task.ty + 0.5, mat });
      }
    }
    if (task.work <= 0) this.complete(c, task);
  }

  /** Chegou ao tile da tarefa: valida e começa a trabalhar. */
  private arrive(c: Colonist, task: Task): void {
    const w = this.world;
    const i = w.index(task.tx, task.ty);
    if (task.tx !== c.x) c.facing = task.tx > c.x ? 1 : -1;
    switch (task.kind) {
      case 'chop':
        if (!w.trees[i] || w.designation[i] !== 1) return this.abortTask(c);
        task.work = Math.max(1, task.total - (this.workDone.get(i) ?? 0));
        break;
      case 'mine':
        if (w.tiles[i] !== Tile.Stone || w.designation[i] !== 2) return this.abortTask(c);
        task.work = Math.max(1, task.total - (this.workDone.get(i) ?? 0));
        break;
      case 'sow':
        if (w.zone[i] !== 2 || w.crop[i] !== 0 || !isPlantingSeason(this.tick)) return this.abortTask(c);
        break;
      case 'harvest':
        if (w.crop[i] === 0 || w.growth[i] < CROPS[w.crop[i]].grow) return this.abortTask(c);
        break;
      case 'build': {
        const bp = this.blueprints.get(i);
        if (!bp || !bpReady(bp)) return this.abortTask(c);
        break;
      }
      case 'smelt':
        if (w.structure[i] !== 3 || !this.consume('ore', 2)) return this.abortTask(c);
        if (!this.consume('wood', 1)) {
          this.placeItem('ore', 2, task.sx, task.sy);
          return this.abortTask(c);
        }
        break;
      case 'eat':
        if (!this.items.get(i) || ITEM_INFO[this.items.get(i)!.type].food <= 0) return this.abortTask(c);
        break;
      case 'haul':
        if (task.phase === 0) return this.pickUp(c, task, i);
        return this.drop(c, task);
      case 'supply':
        if (task.phase === 0) return this.pickUpSupply(c, task, i);
        return this.deliverSupply(c, task);
      case 'chat': {
        const p = this.colonists.find((k) => k.id === task.aux);
        if (!p || p.task?.kind !== 'chatwait') return this.abortTask(c);
        c.facing = p.x >= c.x ? 1 : -1;
        p.facing = c.x >= p.x ? 1 : -1;
        break;
      }
      case 'wander':
        this.finishTask(c);
        c.idle = 5 + this.rng.int(20);
        return;
      case 'flee':
        this.finishTask(c);
        c.idle = 20;
        return;
      case 'guard':
      case 'sleep':
      case 'chatwait':
        break;
    }
    task.stage = 'work';
  }

  private pickUp(c: Colonist, task: Task, i: number): void {
    const it = this.items.get(i);
    const w = this.world;
    const dest = this.items.get(task.dest);
    const space = dest ? (dest.type === it?.type ? STACK_MAX - dest.count : 0) : STACK_MAX;
    if (!it || space <= 0 || !w.isWalkable(task.dest % w.width, Math.floor(task.dest / w.width))) {
      this.abortTask(c);
      return;
    }
    const n = Math.min(it.count, space);
    it.count -= n;
    if (it.count <= 0) this.items.delete(i);
    c.carrying = { type: it.type, count: n };
    const dx = task.dest % w.width;
    const dy = Math.floor(task.dest / w.width);
    const path = findPath(w, c.x, c.y, dx, dy);
    if (!path) {
      this.markUnreachable('dest', task.dest);
      this.abortTask(c);
      return;
    }
    task.phase = 1;
    task.tx = task.sx = dx;
    task.ty = task.sy = dy;
    c.path = path;
    task.stage = 'move';
  }

  private drop(c: Colonist, task: Task): void {
    if (c.carrying) {
      this.placeItem(c.carrying.type, c.carrying.count, task.sx, task.sy);
      c.carrying = null;
    }
    this.addXp(c, 'haul', 6);
    this.finishTask(c);
  }

  private pickUpSupply(c: Colonist, task: Task, i: number): void {
    const it = this.items.get(i);
    const bp = this.blueprints.get(task.dest);
    const type = task.itemType;
    if (!it || !bp || !type || it.type !== type) return this.abortTask(c);
    const deficit = (bp.need[type] ?? 0) - (bp.have[type] ?? 0) - (bp.incoming[type] ?? 0);
    const n = Math.min(it.count, deficit);
    if (n <= 0) return this.abortTask(c);
    const r = this.reach(c, task.dest, true);
    if (!r) {
      this.markUnreachable('supply', task.dest);
      return this.abortTask(c);
    }
    it.count -= n;
    if (it.count <= 0) this.items.delete(i);
    c.carrying = { type, count: n };
    bp.incoming[type] = (bp.incoming[type] ?? 0) + n;
    const w = this.world;
    task.phase = 1;
    task.tx = task.dest % w.width;
    task.ty = Math.floor(task.dest / w.width);
    task.sx = r.sx;
    task.sy = r.sy;
    c.path = r.path;
    task.stage = 'move';
  }

  private deliverSupply(c: Colonist, task: Task): void {
    const bp = this.blueprints.get(task.dest);
    const carry = c.carrying;
    if (carry && bp) {
      bp.have[carry.type] = (bp.have[carry.type] ?? 0) + carry.count;
      bp.incoming[carry.type] = Math.max(0, (bp.incoming[carry.type] ?? 0) - carry.count);
      c.carrying = null;
      this.emit({ k: 'deliver', x: task.tx + 0.5, y: task.ty + 0.5 });
      this.addXp(c, 'supply', 8);
    } else if (carry) {
      // A obra foi cancelada no caminho: larga o material aqui mesmo.
      this.placeItem(carry.type, carry.count, c.x, c.y);
      c.carrying = null;
    }
    this.finishTask(c);
  }

  private complete(c: Colonist, task: Task): void {
    const w = this.world;
    const i = w.index(task.tx, task.ty);
    switch (task.kind) {
      case 'chop':
        if (w.trees[i]) {
          w.trees[i] = 0;
          w.designation[i] = 0;
          this.workDone.delete(i);
          this.emit({ k: 'break', x: task.tx + 0.5, y: task.ty + 1, mat: 'wood', dir: c.facing });
          this.produce('wood', 5, task.tx, task.ty);
        }
        break;
      case 'mine':
        if (w.tiles[i] === Tile.Stone) {
          w.tiles[i] = Tile.Dirt;
          w.designation[i] = 0;
          this.workDone.delete(i);
          this.changed.push(i);
          this.emit({ k: 'break', x: task.tx + 0.5, y: task.ty + 0.5, mat: 'stone', dir: c.facing });
          this.produce('stone', 3, task.tx, task.ty);
          if (w.ore[i]) {
            w.ore[i] = 0;
            this.produce('ore', 2, task.tx, task.ty);
          }
        }
        break;
      case 'sow':
        if (w.zone[i] === 2 && w.crop[i] === 0) {
          w.crop[i] = w.zoneCrop[i];
          w.growth[i] = 0;
        }
        break;
      case 'harvest':
        if (w.crop[i] > 0) {
          const def = CROPS[w.crop[i]];
          w.crop[i] = 0;
          w.growth[i] = 0;
          this.produce(def.item, def.yield, task.tx, task.ty);
        }
        break;
      case 'build': {
        const bp = this.blueprints.get(i);
        if (bp) {
          w.structure[i] = bp.kind;
          this.blueprints.delete(i);
          this.emit({ k: 'built', x: task.tx + 0.5, y: task.ty + 0.5 });
          this.say(c, '👍', 40);
        }
        break;
      }
      case 'smelt':
        this.produce('ingot', 1, task.sx, task.sy);
        break;
      case 'eat': {
        const it = this.items.get(i);
        if (it) {
          c.hunger = Math.min(100, c.hunger + ITEM_INFO[it.type].food);
          it.count--;
          if (it.count <= 0) this.items.delete(i);
        }
        break;
      }
      case 'chat': {
        const p = this.colonists.find((k) => k.id === task.aux);
        for (const k of p ? [c, p] : [c]) {
          k.social = 3000;
          k.lastChat = this.tick;
          this.say(k, '❤️', 50);
        }
        if (p?.task?.kind === 'chatwait') this.finishTask(p);
        break;
      }
      default:
        break;
    }
    this.addXp(c, task.kind, 15);
    this.finishTask(c);
    this.refreshCache();
  }

  // ---------------------------------------------------------------- combate

  private nearestEnemy(x: number, y: number): { enemy: Enemy; dist: number } | null {
    let best: Enemy | null = null;
    let bestD = 14;
    for (const e of this.enemies) {
      const d = manhattan(x, y, e.x, e.y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best ? { enemy: best, dist: bestD } : null;
  }

  private wantsFight(c: Colonist, dist: number): boolean {
    if (c.hp < 25) return false;
    return (this.squad.drafted && c.squad && dist <= 12) || (dist <= 3 && c.hp >= 50);
  }

  private fight(c: Colonist, e: Enemy, dist: number): void {
    if (e.x !== c.x) c.facing = e.x > c.x ? 1 : -1;
    if (dist === 1) {
      c.path = [];
      if (c.cd <= 0) {
        const dmg = (c.squad ? 9 : 5) + this.rng.int(3);
        e.hp -= dmg;
        e.flash = this.tick;
        c.cd = 8;
        this.emit({ k: 'damage', x: e.x + 0.5, y: e.y, amount: dmg, foe: true });
        if (e.hp <= 0) this.killEnemy(e);
      }
      return;
    }
    if (c.path.length === 0 || this.tick % 6 === 0) {
      c.path = findPath(this.world, c.x, c.y, e.x, e.y, 2500) ?? [];
    }
    if (c.path.length > 1) {
      if (!this.moveTo(c, c.path.shift()!)) c.path = [];
    }
  }

  private killEnemy(e: Enemy): void {
    this.emit({ k: 'death', x: e.x + 0.5, y: e.y, foe: true });
    this.enemies = this.enemies.filter((k) => k !== e);
    this.stats.kills++;
    if (this.enemies.length === 0) this.log('O ataque foi repelido!', 'good');
  }

  private updateEnemy(e: Enemy): void {
    if (e.cd > 0) e.cd--;
    if (e.t < 1) {
      e.t = Math.min(1, e.t + 1 / (MOVE_TICKS + 1));
      return;
    }
    let target: Colonist | null = null;
    let bestD = Infinity;
    for (const c of this.colonists) {
      const d = manhattan(e.x, e.y, c.x, c.y);
      if (d < bestD) {
        bestD = d;
        target = c;
      }
    }
    if (!target) return;
    if (target.x !== e.x) e.facing = target.x > e.x ? 1 : -1;
    if (bestD === 1) {
      if (e.cd <= 0) {
        const dmg = 4 + this.rng.int(3);
        target.hp -= dmg;
        target.flash = this.tick;
        e.cd = 10;
        this.emit({ k: 'damage', x: target.x + 0.5, y: target.y, amount: dmg, foe: false });
      }
      return;
    }
    e.repath--;
    if (e.path.length === 0 || e.repath <= 0) {
      e.path = findPath(this.world, e.x, e.y, target.x, target.y, 3000) ?? [];
      e.repath = 15;
      e.stuck = e.path.length === 0 ? e.stuck + 1 : 0;
      if (e.stuck > 40) {
        // Sem caminho até os colonos há muito tempo: o invasor desiste e vai embora.
        this.enemies = this.enemies.filter((k) => k !== e);
        if (this.enemies.length === 0) this.log('Os invasores restantes desistiram do ataque.', 'good');
        return;
      }
    }
    if (e.path.length > 1) {
      const next = e.path.shift()!;
      const w = this.world;
      const nx = next % w.width;
      const ny = Math.floor(next / w.width);
      if (w.isWalkable(nx, ny)) {
        e.fx = e.x;
        e.fy = e.y;
        e.x = nx;
        e.y = ny;
        e.t = 0;
      } else {
        e.path = [];
      }
    }
  }

  // ---------------------------------------------------------------- save / load

  snapshot(): Snapshot {
    const w = this.world;
    return {
      v: 2,
      seed: this.seed,
      tick: this.tick,
      speed: this.speed,
      rng: this.rng.state,
      world: {
        tiles: w.tiles.slice(),
        trees: w.trees.slice(),
        ore: w.ore.slice(),
        structure: w.structure.slice(),
        designation: w.designation.slice(),
        zone: w.zone.slice(),
        zoneCrop: w.zoneCrop.slice(),
        crop: w.crop.slice(),
        growth: w.growth.slice(),
      },
      items: [...this.items.values()].map((it) => ({ ...it })),
      blueprints: [...this.blueprints].map(([i, b]) => [
        i,
        // Quem carregava material perde a entrega ao salvar: zera o "a caminho".
        { ...b, need: { ...b.need }, have: { ...b.have }, incoming: {} },
      ]),
      workDone: [...this.workDone],
      colonists: this.colonists.map((c) => ({
        ...c,
        carrying: c.carrying ? { ...c.carrying } : null,
        skills: { ...c.skills },
        bubble: null,
        task: null,
        path: [],
        t: 1,
        fx: c.x,
        fy: c.y,
      })),
      enemies: this.enemies.map((e) => ({ ...e, path: [], t: 1, fx: e.x, fy: e.y })),
      events: this.events.map((e) => ({ ...e })),
      stats: JSON.parse(JSON.stringify(this.stats)) as Stats,
      squad: { ...this.squad, rally: this.squad.rally ? { ...this.squad.rally } : null },
      mission: { ...this.mission },
      nextRaid: this.nextRaid,
      nextArrival: this.nextArrival,
      nextId: this.nextId,
      gameOver: this.gameOver,
    };
  }

  private restore(s: Snapshot): void {
    const w = this.world;
    w.tiles.set(s.world.tiles);
    w.trees.set(s.world.trees);
    w.ore.set(s.world.ore);
    w.structure.set(s.world.structure);
    w.designation.set(s.world.designation);
    w.zone.set(s.world.zone);
    w.zoneCrop.set(s.world.zoneCrop);
    w.crop.set(s.world.crop);
    w.growth.set(s.world.growth);
    this.tick = s.tick;
    this.speed = s.speed;
    this.rng = new Random(s.rng);
    this.items = new Map(s.items.map((it) => [w.index(it.x, it.y), { ...it }]));
    this.blueprints = new Map(
      s.blueprints.map(([i, b]) => [i, { ...b, need: { ...b.need }, have: { ...b.have }, incoming: {} }]),
    );
    this.workDone = new Map(s.workDone);
    this.colonists = s.colonists.map((c) => ({ ...c, skills: { ...c.skills } }));
    this.enemies = s.enemies.map((e) => ({ ...e }));
    this.events = s.events.map((e) => ({ ...e }));
    this.stats = JSON.parse(JSON.stringify(s.stats)) as Stats;
    this.squad = { ...s.squad };
    this.mission = { ...s.mission };
    this.nextRaid = s.nextRaid;
    this.nextArrival = s.nextArrival;
    this.nextId = s.nextId;
    this.gameOver = s.gameOver;
  }
}

export function taskLabel(c: Colonist): string {
  if (c.fighting) return 'Lutando';
  if (!c.task) return c.carrying ? 'Carregando' : 'Ocioso';
  const names: Record<TaskKind, string> = {
    chop: 'Cortando árvore',
    mine: 'Minerando',
    sow: 'Plantando',
    harvest: 'Colhendo',
    build: 'Construindo',
    supply: 'Levando material para a obra',
    smelt: 'Fundindo minério',
    haul: 'Carregando',
    eat: 'Comendo',
    sleep: 'Dormindo',
    guard: 'De guarda',
    wander: 'Passeando',
    chat: 'Conversando',
    chatwait: 'Conversando',
    flee: 'Fugindo!',
  };
  return names[c.task.kind];
}

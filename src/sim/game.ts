import {
  COLONIST_NAMES,
  CROPS,
  FLOORS,
  FLOOR_BASE,
  ITEMS,
  ITEM_ORDER,
  RECIPE_BY_ID,
  ROLES,
  ROLE_NAME,
  ROLE_SKILL,
  SKILLS,
  SKILL_NAME,
  STATION_WORK,
  STRUCTS,
  WORK_SKILL,
  WORK_TYPES,
  buildable,
  isGear,
  rolePreset,
  stackMax,
  type GearSlot,
  type ItemType,
  type Role,
  type Skill,
  type WorkType,
} from '../data/defs';
import { MINE_ENTRANCE, STAIRS, TABLE_ID, BLOCKS } from '../data/structs';
import { traitRate } from './traits';
import { updateNpcs, type Npc } from './npc';
import { createPois, updatePois, type Poi } from './poi';
import type { LedgerEntry } from './diplomacy';
import { updateEvents, type Letter } from './events';
import { startVillageSiege, villageRaidStep } from './siege';
import { createVillages, inVillageLand, newVillageRng, updateVillages, type Village } from './village';
import { findDiningSpot, mealContext, MEAL_BUFF_TICKS, type DiningSpot } from './dining';
import { FOREST_CROP } from '../data/crops';
import {
  DAY_TICKS,
  FISH_WORK,
  hourOf,
  CHOP_WORK,
  MINE_WORK,
  MOVE_TICKS,
  TICKS_PER_MONTH,
  isNight,
  isPlantingSeason,
  manhattan,
  seasonOf,
  skillLevel,
} from './common';
import { issueCommand, runCommand } from './commands';
import { SIDE_NAME, colonistAttack, killEnemy, nearestEnemy, raidSize, spawnEnemy as spawnEnemyImpl, spawnRaid, updateEnemy } from './combat';
import { arriveCraft, completeCraft, tryCraft } from './craft';
import { canUseBag, carryBonus, equipGear, findBetterGear, slotOf, toolPower, wear, weaponOf } from './gear';
import { efficiency, moodFactors, walkSpeed } from './needs';
import { findPath, pathPolicy } from './pathfinding';
import { formSpeed, hasStatus, makeMage, mageStep, refreshSpells, updateMagicState, updateMinion } from './magic';
import { BALLISTA_ID, CHAIR_ID, POST_ID, TOWER_ID, sizeRot } from '../data/structs';
import { FORMS } from '../data/spells';
import { type Formation, createFormation, disbandFormation, finishExpedition, memberStep, updateFormation, membersOf } from './formation';
import { designateHunt, populateWildlife, respawnWildlife, spawnHerd, updateAnimal } from './wildlife';
import { BOARD_ID, GATES, SCARECROW_ID } from '../data/structs';
import { CHEST_ID, CHEST_SLOTS, CHEST_STOCK_RADIUS, presetAccepts } from './storage';
import { Random } from './rng';
import type {
  Minion,
  MineAccess,
  Offer,
  AlertMsg,
  Animal,
  RaidAlert,
  Bill,
  Blueprint,
  Colonist,
  Command,
  Enemy,
  EnemyKind,
  FxEvent,
  GameEvent,
  Item,
  Rect,
  Snapshot,
  GameOptions,
  Squad,
  Stance,
  Stats,
  Task,
  TaskKind,
  Weather,
} from './types';
import { DEFAULT_OPTIONS } from './types';
import { CENTER_X, CENTER_Y, STAIRS_X, STAIRS_Y, SURFACE_H as SURFACE_H_, SURFACE_W, WORLD_H, WORLD_W, generateWorld, Tile, World } from './world';

export * from './common';
export type {
  Bill,
  Blueprint,
  Colonist,
  Command,
  Enemy,
  EnemyKind,
  FxEvent,
  GameEvent,
  Item,
  Rect,
  Snapshot,
  Stats,
  Task,
  TaskKind,
} from './types';

const TASK_WORK: Record<string, number> = { chop: CHOP_WORK, mine: MINE_WORK, fish: FISH_WORK, sow: 15, harvest: 15, eat: 8, haul: 2 };

/** Segundos de aviso antes de uma invasão (em ticks). */
const RAID_WARNING_TICKS = 3600;
/** Unidade do intervalo entre invasões (mantém o ritmo em tempo real, independente do tamanho do dia). */
const RAID_BASE = 2400;
/** Multiplicador do intervalo entre invasões. */
const RAID_GAP: Record<GameOptions['raids'], number> = { off: 1, rare: 1.7, normal: 1, often: 0.6 };

const clampNum = (v: unknown, lo: number, hi: number, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

/** Aceita opções de saves antigos ou editados à mão. */
export function sanitizeOptions(o: Partial<GameOptions> | undefined): GameOptions {
  const d = DEFAULT_OPTIONS;
  return {
    raids: o?.raids === 'off' || o?.raids === 'rare' || o?.raids === 'often' ? o.raids : 'normal',
    needs: clampNum(o?.needs, 0.25, 2, d.needs),
    crops: clampNum(o?.crops, 0.5, 3, d.crops),
    maxColonists: Math.round(clampNum(o?.maxColonists, 4, 30, d.maxColonists)),
    autoDraft: o?.autoDraft ?? d.autoDraft,
    autoAccept: o?.autoAccept ?? d.autoAccept,
    pauseOnRaid: o?.pauseOnRaid ?? d.pauseOnRaid,
    villages: o?.villages === 'peaceful' || o?.villages === 'hostile' ? o.villages : 'normal',
  };
}
/** Trabalhar sentado numa cadeira junto à bancada acelera a produção. */
export const SEAT_BONUS = 1.3;

const EMOTE: Partial<Record<TaskKind, { text: string; always: boolean }>> = {
  chop: { text: '🪓', always: false },
  mine: { text: '⛏️', always: false },
  fish: { text: '🎣', always: false },
  build: { text: '🔨', always: false },
  supply: { text: '📦', always: false },
  haul: { text: '📦', always: false },
  sow: { text: '🌱', always: false },
  harvest: { text: '🧺', always: false },
  craft: { text: '🛠️', always: false },
  eat: { text: '😋', always: true },
  sleep: { text: '💤', always: true },
  guard: { text: '🛡️', always: true },
  flee: { text: '😱', always: true },
  chat: { text: '💬', always: true },
  equip: { text: '🛡️', always: false },
};

/** Ferramenta usada por cada tarefa. */
const TOOL_FOR_TASK: Partial<Record<TaskKind, GearSlot>> = {
  chop: 'axe',
  mine: 'pickaxe',
  sow: 'hoe',
  harvest: 'hoe',
  build: 'hammer',
  fish: 'rod',
};

const bpReady = (b: Blueprint): boolean =>
  (Object.keys(b.need) as ItemType[]).every((t) => (b.have[t] ?? 0) >= (b.need[t] ?? 0));

export class Game {
  world: World;
  colonists: Colonist[] = [];
  enemies: Enemy[] = [];
  animals: Animal[] = [];
  weather: Weather = 'clear';
  weatherUntil = 0;
  nextEvent = DAY_TICKS * 3;
  turretCd = new Map<number, number>();
  formations: Formation[] = [];
  /** Aliados invocados e restos de inimigos (matéria-prima do necromante). */
  minions: Minion[] = [];
  corpses: Array<{ x: number; y: number; kind: string; tick: number }> = [];
  /** Quem pode entrar na mina. Depois de construída, o jogador escolhe. */
  mineAccess: MineAccess = 'closed';
  /** A mina acabou de abrir: a interface pergunta o que fazer. */
  minePrompt = false;
  /** Território da colônia: centro e raio, calculados onde há mais construção. */
  colony = { x: CENTER_X, y: CENTER_Y, r: 14 };
  /** Tile → obra que o cobre (inclui os tiles extras de obras grandes). */
  bpCover = new Map<number, number>();
  lastAmmoHint = -99999;
  /** Uma pilha por tile (chave = índice do tile). */
  items = new Map<number, Item>();
  blueprints = new Map<number, Blueprint>();
  /** Produções (bills) por bancada. */
  bills = new Map<number, Bill[]>();
  /** Vida atual de estruturas danificadas (as intactas não aparecem aqui). */
  structHp = new Map<number, number>();
  /** Trabalho já feito em árvores/pedras (persiste se o colono for interrompido). */
  workDone = new Map<number, number>();
  /** Tiles de terreno alterados (o renderer redesenha). */
  changed: number[] = [];
  /** Efeitos visuais pendentes (o renderer esvazia). */
  fx: FxEvent[] = [];
  events: GameEvent[] = [];
  stats: Stats = { kills: 0, deaths: 0, history: { mood: [], pop: [], wealth: [] } };
  squad: Squad = {
    drafted: false,
    rally: null,
    version: 0,
    stance: 'defend',
    patrol: [],
    patrolOn: true,
  };
  mission = { level: 0, target: 10 };
  rng: Random;
  tick = 0;
  /** 0 = pausado, 1..3 = velocidade. */
  speed = 1;
  nextRaid = RAID_BASE * 9;
  raid: RaidAlert | null = null;
  autoDrafted = false;
  options: GameOptions = { ...DEFAULT_OPTIONS };
  lastAlert: AlertMsg = { tick: -9999, kind: 'info', text: '' };
  offers: Offer[] = [];
  recruitQueue: Array<{ at: number; role: Role }> = [];
  recruitCd = 0;
  nextId = 0;
  nextBill = 1;
  gameOver = false;
  /** A mina foi construída: o subsolo está acessível. */
  mineBuilt = false;
  /** Dono de cada cama (índice do tile → id do colono). */
  bedOwner = new Map<number, number>();
  /** Dono do quarto de cada tile (-1 = sem dono), recalculado junto com o cache. */
  roomOwner = new Int16Array(WORLD_W * WORLD_H).fill(-1);
  /** Aldeia dona de cada tile (0 = ninguém/colônia). Construções de aldeias ficam fora das listas da colônia. */
  villageAt = new Uint8Array(WORLD_W * WORLD_H);
  /** Aldeias vizinhas (autônomas) e o gerador aleatório próprio delas. */
  villages: Village[] = [];
  vrng: Random = newVillageRng(0);
  /** Habitantes e visitantes das aldeias (transitórios, não vão para o save). */
  /** Moedas da colônia e o livro-caixa (últimas transações). */
  gold = 100;
  ledger: LedgerEntry[] = [];
  /** Cartas de aldeias e represálias agendadas. */
  letters: Letter[] = [];
  grudges: Array<{ village: number; at: number; power: number }> = [];
  /** Lugares para descobrir espalhados pelo mapa. */
  pois: Poi[] = [];
  /** Cartas de primeiro contato a enviar (depois de descobrir a aldeia). */
  pendingGreetings: Array<{ village: number; at: number }> = [];
  npcs: Npc[] = [];
  npcsOf = new Set<number>();
  /** Árvores e pedras perto de cada aldeia (cache temporário para os aldeões). */
  treeCache = new Map<number, { at: number; list: number[] }>();
  /** Quando cada colono pode conversar de novo com aldeões (transitório). */
  talkAt = new Map<number, number>();
  activeVillages = new Set<number>();
  /** Ponto que o jogador está vendo (tiles); as aldeias perto dele ficam ativas. */
  viewer: { x: number; y: number } | null = null;

  // ---- estado interno (público para os módulos de sim/*)
  lastStockHint = -99999;
  lastMaterialHint = -99999;
  claims = new Map<string, number>();
  unreachable = new Map<string, number>();
  cache = {
    chop: [] as number[],
    mine: [] as number[],
    fish: [] as number[],
    sow: [] as number[],
    harvest: [] as number[],
    stock: [] as number[],
    station: [] as number[],
    bed: [] as number[],
    decor: [] as number[],
    table: [] as number[],
    chair: [] as number[],
    chest: [] as number[],
    scare: [] as number[],
    board: [] as number[],
    /** Torres, postos, portões e balistas (pontos de patrulha e defesa). */
    defense: [] as number[],
    /** Baús que fazem parte de um estoque (fora de quartos). */
    store: [] as number[],
    /** Baú pessoal de cada colono (id → tile), nos quartos. */
    own: new Map<number, number>(),
  };
  /** Conteúdo dos baús (tile → pilhas) e o filtro de categoria de cada um. */
  chests = new Map<number, Item[]>();
  chestPreset = new Map<number, number>();

  constructor(
    readonly seed: number,
    snapshot?: Snapshot,
  ) {
    this.rng = new Random(seed ^ 0x9e3779b9);
    this.vrng = newVillageRng(seed);
    if (snapshot) {
      this.world = new World(WORLD_W, WORLD_H);
      this.restore(snapshot);
    } else {
      this.world = generateWorld(seed);
      this.world.structure[this.world.index(STAIRS_X, STAIRS_Y)] = STAIRS;
      this.populateCaves();
      this.spawnColonists(5);
      this.spawnStartItems();
      populateWildlife(this);
      createVillages(this);
      createPois(this);
      this.log('Colônia foi fundada!', 'good');
      this.log('Início da época de plantio!', 'info');
    }
    this.refreshCache();
  }

  // ---------------------------------------------------------------- criação

  private spawnColonists(count: number): void {
    for (let i = 0; i < count; i++) this.spawnColonist();
  }

  spawnColonist(role?: Role, opts: { x?: number; y?: number; name?: string } = {}): Colonist | null {
    const cx = opts.x ?? CENTER_X;
    const cy = opts.y ?? CENTER_Y;
    const spread = opts.x === undefined ? 9 : 5;
    let x = -1;
    let y = -1;
    for (let tries = 0; tries < 80; tries++) {
      const tx = cx + this.rng.int(spread) - (spread >> 1);
      const ty = cy + this.rng.int(spread) - (spread >> 1);
      if (this.world.isWalkable(tx, ty) && !this.colonists.some((c) => c.x === tx && c.y === ty)) {
        x = tx;
        y = ty;
        break;
      }
    }
    if (x < 0) return null;
    const id = this.nextId++;
    const r = role ?? ROLES[id % ROLES.length];
    const skills = {} as Record<Skill, number>;
    for (const s of SKILLS) skills[s] = this.rng.int(90);
    skills[ROLE_SKILL[r]] = 180 + this.rng.int(120);
    const c: Colonist = {
      id,
      name: opts.name ?? COLONIST_NAMES[id % COLONIST_NAMES.length],
      role: r,
      x,
      y,
      fx: x,
      fy: y,
      t: 1,
      stepSpeed: 1,
      facing: this.rng.int(2) === 0 ? 1 : -1,
      path: [],
      hunger: 75 + this.rng.int(25),
      energy: 70 + this.rng.int(30),
      hp: 100,
      mood: 70,
      bed: -1,
      squad: r === 'soldier',
      task: null,
      carrying: null,
      equip: { clothes: { type: 'tunic', dur: ITEMS.tunic.dur! } },
      skills,
      work: rolePreset(r),
      focus: null,
      cmds: [],
      bubble: null,
      buffs: [],
      moodReasons: [],
      ambience: 0,
      cd: 0,
      idle: this.rng.int(20),
      sleeping: false,
      fighting: false,
      flash: -999,
      lastChat: -9999,
      equipCheck: this.tick + this.rng.int(100),
      bodyPref: 'auto',
      stashAt: this.tick + 200 + this.rng.int(200),
      post: -1,
      autoPost: false,
      inTower: -1,
      formation: -1,
      magic: null,
      form: null,
      status: [],
      patrolIdx: this.colonists.length,
      social: 0,
      groundSleep: 0,
      bedBonus: 0,
      hair: id % 5,
      cloth: (id * 2) % 5,
    };
    if (r === 'mage') makeMage(this, c);
    this.colonists.push(c);
    return c;
  }

  private spawnStartItems(): void {
    const cx = CENTER_X;
    const cy = CENTER_Y;
    this.placeItem('wood', 40, cx + 5, cy + 2);
    this.placeItem('stone', 25, cx + 5, cy - 2);
    this.placeItem('potato', 16, cx - 5, cy + 2);
    this.placeItem('carrot', 8, cx - 5, cy - 2);
    this.placeItem('coffee', 4, cx - 3, cy + 5);
    for (const t of ['stone_axe', 'stone_pickaxe', 'wood_hoe', 'wood_hammer', 'wood_rod', 'knife']) {
      this.placeItem(t, 1, cx, cy + 6);
    }
  }

  log(text: string, kind: GameEvent['kind'] = 'info'): void {
    this.events.push({ tick: this.tick, text, kind });
    if (this.events.length > 100) this.events.shift();
  }

  emit(e: FxEvent): void {
    this.fx.push(e);
    if (this.fx.length > 400) this.fx.shift();
  }

  say(c: Colonist, text: string, ticks = 40): void {
    c.bubble = { text, until: this.tick + ticks };
  }

  // ---------------------------------------------------------------- itens

  /** Coloca itens no tile (ou no mais próximo livre / com pilha do mesmo tipo). */
  placeItem(type: ItemType, count: number, x: number, y: number, dur?: number): void {
    const w = this.world;
    const gear = isGear(type);
    const max = stackMax(type);
    let remaining = count;
    for (let r = 0; r <= 10 && remaining > 0; r++) {
      for (let dy = -r; dy <= r && remaining > 0; dy++) {
        for (let dx = -r; dx <= r && remaining > 0; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (!w.isWalkable(nx, ny)) continue;
          const i = w.index(nx, ny);
          if (w.crop[i] > 0 || this.bpCover.has(i) || w.structure[i] === CHEST_ID) continue;
          const it = this.items.get(i);
          if (!it) {
            const n = Math.min(remaining, max);
            this.items.set(i, { type, x: nx, y: ny, count: n, ...(gear ? { dur: dur ?? ITEMS[type].dur } : {}) });
            remaining -= n;
          } else if (!gear && it.type === type && it.count < max) {
            const n = Math.min(remaining, max - it.count);
            it.count += n;
            remaining -= n;
          }
        }
      }
    }
  }

  /** Produz itens com um aviso flutuante (+N Nome). */
  produce(type: ItemType, count: number, x: number, y: number): void {
    this.placeItem(type, count, x, y);
    this.emit({ k: 'gain', x: x + 0.5, y, text: `+${count} ${ITEMS[type].name}`, color: '#fff3a0' });
  }

  /** Itens do subsolo só contam para a colônia depois que a mina é aberta. */
  private counts(it: Item): boolean {
    return this.mineBuilt || !this.world.inCave(it.x);
  }

  /** Pilhas disponíveis para a colônia: chão + baús que não são pessoais. */
  *shared(): Generator<[number, Item]> {
    for (const e of this.items) yield e;
    for (const [i, list] of this.chests) if (this.roomOwner[i] < 0) for (const it of list) yield [i, it];
  }

  /** Todas as pilhas (chão e baús, inclusive pessoais), cada uma com o tile onde está. */
  *stacks(): Generator<[number, Item]> {
    for (const e of this.items) yield e;
    for (const [i, list] of this.chests) for (const it of list) yield [i, it];
  }

  countItem(type: ItemType): number {
    let n = 0;
    for (const [, it] of this.shared()) if (it.type === type && this.counts(it)) n += it.count;
    return n;
  }

  countAll(): Record<ItemType, number> {
    const out: Record<ItemType, number> = {};
    for (const t of ITEM_ORDER) out[t] = 0;
    for (const [, it] of this.shared()) if (this.counts(it)) out[it.type] = (out[it.type] ?? 0) + it.count;
    return out;
  }

  // ---- baús

  isChest(i: number): boolean {
    return this.world.structure[i] === CHEST_ID;
  }

  /** Pilha de `type` (ou a primeira) no tile: chão ou baú. */
  itemAt(i: number, type?: ItemType | null): Item | undefined {
    const list = this.chests.get(i);
    if (list) return type ? list.find((s) => s.type === type) : list[0];
    const it = this.items.get(i);
    return it && (!type || it.type === type) ? it : undefined;
  }

  /** Quantos itens do tipo ainda cabem no baú. */
  chestSpace(i: number, type: ItemType): number {
    if (!this.isChest(i) || !presetAccepts(this.chestPreset.get(i) ?? 0, type)) return 0;
    const list = this.chests.get(i) ?? [];
    const max = stackMax(type);
    let space = (CHEST_SLOTS - list.length) * max;
    if (!isGear(type)) for (const s of list) if (s.type === type) space += max - s.count;
    return space;
  }

  /** Guarda no baú; devolve o que não coube. */
  chestAdd(i: number, type: ItemType, count: number, dur?: number): number {
    if (!this.isChest(i) || !presetAccepts(this.chestPreset.get(i) ?? 0, type)) return count;
    let list = this.chests.get(i);
    if (!list) this.chests.set(i, (list = []));
    const max = stackMax(type);
    const x = i % this.world.width;
    const y = Math.floor(i / this.world.width);
    let left = count;
    if (!isGear(type)) {
      for (const s of list) {
        if (s.type !== type || s.count >= max) continue;
        const n = Math.min(left, max - s.count);
        s.count += n;
        left -= n;
      }
    }
    while (left > 0 && list.length < CHEST_SLOTS) {
      const n = Math.min(left, max);
      list.push({ type, x, y, count: n, ...(isGear(type) ? { dur: dur ?? ITEMS[type].dur } : {}) });
      left -= n;
    }
    return left;
  }

  /** Remove até `n` do tile (chão ou baú). Devolve o que saiu. */
  takeAt(i: number, type: ItemType, n: number): { count: number; dur?: number } | null {
    const list = this.chests.get(i);
    if (list) {
      const k = list.findIndex((s) => s.type === type);
      if (k < 0) return null;
      const s = list[k];
      const count = Math.min(n, s.count);
      s.count -= count;
      const dur = s.dur;
      if (s.count <= 0) list.splice(k, 1);
      if (list.length === 0) this.chests.delete(i);
      return { count, ...(dur !== undefined ? { dur } : {}) };
    }
    const it = this.items.get(i);
    if (!it || it.type !== type) return null;
    const count = Math.min(n, it.count);
    it.count -= count;
    if (it.count <= 0) this.items.delete(i);
    return { count, ...(it.dur !== undefined ? { dur: it.dur } : {}) };
  }

  /** Junta pilhas parciais e ordena o baú por categoria e nome. */
  sortChest(i: number): void {
    const list = this.chests.get(i);
    if (!list || list.length < 2) return;
    const merged: Item[] = [];
    for (const it of list) {
      const same = isGear(it.type) ? undefined : merged.find((m) => m.type === it.type && m.count < stackMax(it.type));
      if (!same) {
        merged.push({ ...it });
        continue;
      }
      const room = stackMax(it.type) - same.count;
      const move = Math.min(room, it.count);
      same.count += move;
      if (it.count > move) merged.push({ ...it, count: it.count - move });
    }
    const order = ['food', 'drink', 'medical', 'resource', 'material', 'ammo', 'tool', 'weapon', 'armor', 'clothes'];
    merged.sort((a, b) => order.indexOf(ITEMS[a.type].cat) - order.indexOf(ITEMS[b.type].cat) || ITEMS[a.type].name.localeCompare(ITEMS[b.type].name) || b.count - a.count);
    this.chests.set(i, merged);
  }

  /** Resumo do armazenamento: baús de estoque (pilhas usadas/total) e tiles de zona livres. */
  storageSummary(): { chests: number; used: number; capacity: number; zoneTiles: number; zoneFree: number; loose: number } {
    let used = 0;
    for (const i of this.cache.store) used += this.chests.get(i)?.length ?? 0;
    let zoneFree = 0;
    const w = this.world;
    for (const i of this.cache.stock) if (w.structure[i] !== CHEST_ID && !this.items.has(i)) zoneFree++;
    let loose = 0;
    for (const [i] of this.items) if (w.zone[i] !== 1) loose++;
    return { chests: this.cache.store.length, used, capacity: this.cache.store.length * CHEST_SLOTS, zoneTiles: this.cache.stock.length, zoneFree, loose };
  }

  /** Esvazia o baú no chão (ao ser demolido ou destruído). */
  spillChest(i: number): void {
    const list = this.chests.get(i);
    this.chests.delete(i);
    this.chestPreset.delete(i);
    if (!list) return;
    const w = this.world;
    for (const s of list) this.placeItem(s.type, s.count, i % w.width, Math.floor(i / w.width), s.dur);
  }

  /** O baú está num quarto de colono? Devolve o dono, ou -1. */
  chestOwner(i: number): number {
    return this.roomOwner[i];
  }

  /** Melhor baú de estoque com espaço para o item, perto de (fx, fy). */
  findStoreChest(type: ItemType, fx: number, fy: number, maxDist = 40): number {
    const w = this.world;
    let best = -1;
    let bestD = maxDist;
    for (const i of this.cache.store) {
      if (this.isUnreachable('dest', i) || this.chestSpace(i, type) <= 0) continue;
      const d = manhattan(fx, fy, i % w.width, Math.floor(i / w.width));
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  /** Remove `n` itens do tipo (de qualquer pilha). Retorna false sem alterar nada se faltar. */
  consume(type: ItemType, n: number): boolean {
    if (this.countItem(type) < n) return false;
    let left = n;
    for (const [i, it] of [...this.shared()]) {
      if (it.type !== type || !this.counts(it)) continue;
      const got = this.takeAt(i, type, left);
      left -= got?.count ?? 0;
      if (left <= 0) break;
    }
    return true;
  }

  wealth(): number {
    let sum = 0;
    for (const [, it] of this.stacks()) if (this.counts(it)) sum += (ITEMS[it.type]?.value ?? 0) * it.count;
    const s = this.world.structure;
    for (let i = 0; i < s.length; i++) {
      if (!s[i] || this.villageAt[i] !== 0) continue; // riqueza da colônia: sem as aldeias
      const mats = Object.values(STRUCTS[s[i]].cost).reduce<number>((a, b) => a + (b ?? 0), 0);
      sum += 4 + mats * 2;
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

  private hasWalkableNeighbor(x: number, y: number): boolean {
    const w = this.world;
    return w.isWalkable(x + 1, y) || w.isWalkable(x - 1, y) || w.isWalkable(x, y + 1) || w.isWalkable(x, y - 1);
  }

  /** Marca (ou cancela) ordens de cortar/minerar/pescar. Retorna quantos tiles foram afetados. */
  designate(what: 'chop' | 'mine' | 'fish' | 'cancel', rect: Rect): number {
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
        } else if (what === 'fish' && (w.tiles[i] === Tile.Water || w.tiles[i] === Tile.Shallow) && this.hasWalkableNeighbor(x, y)) {
          w.designation[i] = 3;
          n++;
        } else if (what === 'cancel') {
          if (w.designation[i]) n++;
          w.designation[i] = 0;
          const ba = this.bpAnchor(i);
          if (ba >= 0) {
            this.cancelBlueprint(ba);
            n++;
          }
        }
      }
    }
    this.refreshCache();
    return n;
  }

  /** Cancela a ordem de cortar/minerar/pescar de um tile. */
  cancelDesignation(i: number): void {
    this.world.designation[i] = 0;
    this.refreshCache();
  }

  /** Cancela uma obra e devolve os materiais já entregues. */
  cancelBlueprint(i: number): void {
    i = this.bpAnchor(i) >= 0 ? this.bpAnchor(i) : i;
    const bp = this.blueprints.get(i);
    if (!bp) return;
    for (const t of this.footprintAt(i)) this.bpCover.delete(t);
    this.blueprints.delete(i);
    const w = this.world;
    for (const t of Object.keys(bp.have)) {
      const n = bp.have[t] ?? 0;
      if (n > 0) this.placeItem(t, n, i % w.width, Math.floor(i / w.width));
    }
  }

  /** Demole uma estrutura e devolve os materiais. */
  demolish(i: number): boolean {
    const w = this.world;
    i = w.anchorOf(i);
    const kind = w.structure[i];
    if (!kind || kind === MINE_ENTRANCE || kind === STAIRS) return false;
    if (this.villageAt[i] !== 0) return false; // construções de aldeias não se demolem
    for (const t of w.footprint(i)) {
      w.structure[t] = 0;
      w.anchor[t] = 0;
      w.rot[t] = 0;
    }
    w.structure[i] = 0;
    this.structHp.delete(i);
    this.bills.delete(i);
    this.bedOwner.delete(i);
    this.spillChest(i);
    if (kind === TOWER_ID) this.evictTower(i);
    const cost = STRUCTS[kind].cost;
    for (const t of Object.keys(cost)) this.placeItem(t, cost[t]!, i % w.width, Math.floor(i / w.width));
    this.refreshCache();
    return true;
  }

  /** Demole todas as estruturas e pisos do retângulo (devolve o material). Devolve quantas peças. */
  demolishRect(rect: Rect): number {
    const r = this.normalize(rect);
    const w = this.world;
    let n = 0;
    const done = new Set<number>();
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        const i = w.index(x, y);
        if (this.villageAt[i] !== 0) continue; // nada de aldeias se demole
        if (w.structure[i]) {
          const a = w.anchorOf(i);
          if (done.has(a)) continue;
          done.add(a);
          if (this.demolish(a)) n++;
        } else if (w.floor[i] && this.removeFloor(i)) n++;
      }
    }
    return n;
  }

  removeFloor(i: number): boolean {
    const w = this.world;
    if (this.villageAt[i] !== 0) return false;
    const f = w.floor[i];
    if (!f) return false;
    w.floor[i] = 0;
    for (const t of Object.keys(FLOORS[f].cost)) this.placeItem(t, FLOORS[f].cost[t]!, i % w.width, Math.floor(i / w.width));
    return true;
  }

  /** Interrompe o que um colono está fazendo (e cancela a ordem de cortar/minerar/pescar, se for o caso). */
  cancelColonistTask(id: number): void {
    const c = this.colonists.find((k) => k.id === id);
    if (!c) return;
    c.cmds = [];
    if (!c.task) return;
    const t = c.task;
    if (t.kind === 'chop' || t.kind === 'mine' || t.kind === 'fish') this.world.designation[this.world.index(t.tx, t.ty)] = 0;
    this.abortTask(c);
    c.idle = 40;
    this.refreshCache();
  }

  paintZone(what: 'stock' | 'farm' | 'forest' | 'erase', crop: number, rect: Rect): number {
    const r = this.normalize(rect);
    const w = this.world;
    let n = 0;
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        const i = w.index(x, y);
        if (this.villageAt[i] !== 0 || this.inVillageLand(x, y)) continue; // zonas não valem em terreno de aldeia
        const t = w.tiles[i];
        if (what === 'erase') {
          if (w.zone[i]) n++;
          w.zone[i] = 0;
          w.zoneCrop[i] = 0;
          w.crop[i] = 0;
          w.growth[i] = 0;
          continue;
        }
        // Estoque pode ser pintado por cima de baús: eles se vinculam à zona sozinhos.
        const chestHere = what === 'stock' && w.structure[i] === CHEST_ID && this.roomOwner[i] < 0;
        if (t === Tile.Water || t === Tile.Shallow || t === Tile.Stone || w.trees[i] || (w.structure[i] && !chestHere)) continue;
        if (what !== 'stock' && (t === Tile.Sand || t === Tile.Cave)) continue; // só solo fértil
        if (what === 'forest') crop = FOREST_CROP;
        if (what === 'stock') {
          w.zone[i] = 1;
          w.zoneCrop[i] = crop; // filtro de categoria do estoque (0 = tudo)
          if (chestHere) this.chestPreset.set(i, crop); // o baú segue o filtro da zona
          w.crop[i] = 0;
          w.growth[i] = 0;
          n++;
        } else {
          if (this.bpCover.has(i)) continue;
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
   * Cria projetos de construção (estruturas ou pisos). Os materiais não são gastos
   * na hora: colonos precisam levá-los até a obra. Só aceita com material livre.
   */
  /**
   * Tiles que a peça ocuparia com o canto superior esquerdo em (x, y) e a orientação `rot`,
   * ou null se algum não servir (água, parede, obra, plantação...). Itens soltos não impedem.
   */
  placementTiles(kind: number, x: number, y: number, rot = 0): number[] | null {
    const w = this.world;
    const isFloor = kind >= FLOOR_BASE;
    const [sw, sh] = sizeRot(kind, rot);
    const tiles: number[] = [];
    for (let dy = 0; dy < sh; dy++) {
      for (let dx = 0; dx < sw; dx++) {
        const tx = x + dx;
        const ty = y + dy;
        if (!w.inBounds(tx, ty) || w.inCave(tx) !== w.inCave(x)) return null;
        const i = w.index(tx, ty);
        if (this.bpCover.has(i) || this.villageAt[i] !== 0 || this.inVillageLand(tx, ty)) return null; // terreno de aldeia é de outro povo
        if (isFloor) {
          const t = w.tiles[i];
          if (t === Tile.Water || t === Tile.Shallow || t === Tile.Stone || w.trees[i] || w.floor[i] === kind - FLOOR_BASE) return null;
        } else if (!w.isWalkable(tx, ty) || w.tiles[i] === Tile.Shallow || w.structure[i] || w.crop[i] || w.zone[i] === 2) {
          return null;
        }
        tiles.push(i);
      }
    }
    return tiles;
  }

  placeBlueprint(kind: number, rect: Rect, rot = 0): { placed: number; lacking: boolean; reason?: string } {
    const r = this.normalize(rect);
    const w = this.world;
    const def = buildable(kind);
    const [sw, sh] = sizeRot(kind, rot);
    const types = Object.keys(def.cost);
    let placed = 0;
    let lacking = false;
    let reason: string | undefined;
    // Móveis grandes: uma peça a cada (largura × altura) tiles do retângulo, ancorada no canto superior esquerdo.
    for (let y = r.y0; y <= r.y1 && !lacking; y += sh) {
      for (let x = r.x0; x <= r.x1; x += sw) {
        const tiles = this.placementTiles(kind, x, y, rot);
        if (!tiles) {
          if (this.inVillageLand(x, y)) reason = 'Terreno de uma aldeia: não se constrói por perto';
          continue;
        }
        const i = w.index(x, y);
        if (kind === MINE_ENTRANCE) {
          if (this.mineBuilt || [...this.blueprints.values()].some((b) => b.kind === MINE_ENTRANCE)) {
            reason = 'Já existe uma mina';
            continue;
          }
          const nearStone = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(
            ([dx, dy]) => w.inBounds(x + dx, y + dy) && w.tiles[w.index(x + dx, y + dy)] === Tile.Stone && !w.inCave(x + dx),
          );
          if (w.inCave(x) || !nearStone) {
            reason = 'Construa a entrada colada em uma montanha';
            continue;
          }
        }
        if (types.some((t) => this.countItem(t) - this.outstanding(t) < def.cost[t]!)) {
          lacking = true;
          break;
        }
        this.blueprints.set(i, {
          kind,
          work: def.work,
          total: def.work,
          need: { ...def.cost },
          have: {},
          incoming: {},
          ...(rot ? { rot } : {}),
        });
        for (const t of tiles) this.bpCover.set(t, i);
        placed++;
        if (kind === MINE_ENTRANCE) break;
      }
      if (kind === MINE_ENTRANCE && placed) break;
    }
    return { placed, lacking, ...(placed === 0 && reason ? { reason } : {}) };
  }

  /** Obra que cobre este tile (o próprio ou o tile de referência de uma obra grande), ou -1. */
  bpAnchor(i: number): number {
    return this.bpCover.get(i) ?? -1;
  }

  /** Tiles de uma obra ou estrutura (para vizinhança e desenho). */
  footprintAt(i: number): number[] {
    const bp = this.blueprints.get(i);
    if (bp) {
      const [sw, sh] = sizeRot(bp.kind, bp.rot ?? 0);
      const w = this.world;
      const out: number[] = [];
      for (let dy = 0; dy < sh; dy++) for (let dx = 0; dx < sw; dx++) out.push(i + dy * w.width + dx);
      return out;
    }
    return this.world.footprint(i);
  }

  /** Tira do caminho os itens soltos sobre a obra (vão para o tile livre mais próximo). */
  private clearForBuild(anchor: number): void {
    const w = this.world;
    for (const t of this.footprintAt(anchor)) {
      const it = this.items.get(t);
      if (!it) continue;
      this.items.delete(t);
      this.placeItem(it.type, it.count, t % w.width, Math.floor(t / w.width), it.dur);
    }
  }

  // ---- produções (bills)

  addBill(station: number, recipe: string): Bill | null {
    const rec = RECIPE_BY_ID[recipe];
    if (!rec || this.world.structure[station] !== rec.station || this.villageAt[station] !== 0) return null;
    const bill: Bill = { id: this.nextBill++, recipe, mode: 'count', amount: 5, done: 0, paused: false };
    const list = this.bills.get(station) ?? [];
    list.push(bill);
    this.bills.set(station, list);
    return bill;
  }

  removeBill(station: number, id: number): void {
    const list = this.bills.get(station)?.filter((b) => b.id !== id) ?? [];
    if (list.length) this.bills.set(station, list);
    else this.bills.delete(station);
  }

  updateBill(station: number, id: number, patch: Partial<Pick<Bill, 'mode' | 'amount' | 'paused'>>): void {
    const b = this.bills.get(station)?.find((k) => k.id === id);
    if (!b) return;
    Object.assign(b, patch);
    b.amount = Math.max(1, Math.min(99, b.amount));
    if (patch.mode === 'count' || patch.amount !== undefined) b.done = Math.min(b.done, b.amount);
  }

  // ---- colonos: esquadrão, funções e comandos

  toggleSquadMember(id: number): void {
    const c = this.colonists.find((k) => k.id === id);
    if (c) c.squad = !c.squad;
  }

  setDrafted(on: boolean): void {
    if (this.squad.drafted === on) return;
    this.squad.drafted = on;
    this.squad.version++;
    if (!on) {
      // Postos escolhidos pelo jogo valem só durante o alerta.
      for (const c of this.colonists) if (c.autoPost) c.post = -1;
    }
    this.log(on ? 'Esquadrão Alfa convocado.' : 'Esquadrão Alfa dispensado.', 'info');
  }

  /** Marca o ponto de encontro; tocar no mesmo lugar (ou null) o remove. */
  setRally(x: number | null, y: number | null = null): void {
    const r = this.squad.rally;
    this.squad.rally = x === null || y === null || (r && r.x === x && r.y === y) ? null : { x, y };
    this.squad.version++;
  }

  setStance(s: Stance): void {
    this.squad.stance = s;
    this.squad.version++;
  }

  /** Adiciona um ponto à ronda; tocar num ponto existente o remove. */
  togglePatrolPoint(x: number, y: number): boolean {
    const i = this.squad.patrol.findIndex((p) => p.x === x && p.y === y);
    if (i >= 0) {
      this.squad.patrol.splice(i, 1);
      return false;
    }
    if (!this.world.canPass(x, y)) return false;
    this.squad.patrol.push({ x, y });
    return true;
  }

  /** Atribui (ou libera, com -1) o posto de um colono. */
  assignPost(id: number, post: number): void {
    const c = this.colonists.find((k) => k.id === id);
    if (!c) return;
    if (post >= 0 && this.villageAt[post] !== 0) return; // torres de aldeias não são nossas
    if (c.inTower >= 0 && c.inTower !== post) this.exitTower(c);
    c.post = post;
    c.autoPost = false;
    if (post < 0 && c.task && (c.task.kind === 'garrison' || c.task.kind === 'guard')) this.abortTask(c);
    c.idle = 0;
  }

  // ---- torres, postos e defesas

  /** Pontos de patrulha: os marcados, ou torres/postos/portões, ou um círculo em volta da colônia. */
  patrolPoints(): Array<{ x: number; y: number }> {
    if (this.squad.patrol.length > 0) return this.squad.patrol;
    const w = this.world;
    const pts = this.cache.defense.map((i) => ({ x: i % w.width, y: Math.floor(i / w.width) })).filter((p) => w.canPass(p.x, p.y));
    if (pts.length > 0) return pts;
    const out: Array<{ x: number; y: number }> = [];
    const ring = Math.round(this.colony.r * 0.85);
    for (const [dx, dy] of [[ring, 0], [0, ring], [-ring, 0], [0, -ring]]) {
      for (let k = 0; k < 6; k++) {
        const x = this.colony.x + dx - Math.sign(dx) * k;
        const y = this.colony.y + dy - Math.sign(dy) * k;
        if (w.canPass(x, y)) {
          out.push({ x, y });
          break;
        }
      }
    }
    return out;
  }

  isTower(i: number): boolean {
    return this.world.structure[i] === TOWER_ID;
  }

  /** O colono ocupa o alto da torre: fora do alcance do corpo a corpo. */
  enterTower(c: Colonist, i: number): void {
    const w = this.world;
    c.inTower = i;
    c.x = c.fx = i % w.width;
    c.y = c.fy = Math.floor(i / w.width);
    c.t = 1;
    c.path = [];
    this.claims.set(`tower:${i}`, c.id);
    this.say(c, '🏹', 50);
  }

  exitTower(c: Colonist): void {
    const i = c.inTower;
    if (i < 0) return;
    const w = this.world;
    const x = i % w.width;
    const y = Math.floor(i / w.width);
    for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      if (w.canPass(x + dx, y + dy) && !this.colonists.some((k) => k !== c && k.x === x + dx && k.y === y + dy)) {
        c.x = c.fx = x + dx;
        c.y = c.fy = y + dy;
        break;
      }
    }
    c.inTower = -1;
    c.t = 1;
    c.idle = 10;
    if (this.claims.get(`tower:${i}`) === c.id) this.claims.delete(`tower:${i}`);
  }

  /** Torre destruída ou demolida: quem estava nela cai. */
  evictTower(i: number): void {
    for (const c of this.colonists) {
      if (c.inTower === i) {
        this.exitTower(c);
        c.hp = Math.max(1, c.hp - 12);
        c.flash = this.tick;
        if (c.post === i) c.post = -1;
      }
    }
  }

  /** Torre livre e alcançável mais próxima. */
  private freeTower(c: Colonist): number {
    const w = this.world;
    let best = -1;
    let bd = 40;
    for (const i of this.cache.defense) {
      if (w.structure[i] !== TOWER_ID || this.claims.has(`tower:${i}`) || this.isUnreachable('tower', i)) continue;
      if (this.colonists.some((k) => k !== c && k.post === i)) continue;
      const d = manhattan(c.x, c.y, i % w.width, Math.floor(i / w.width));
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }

  /** Vai até a torre e sobe nela. */
  private startGarrison(c: Colonist, i: number): boolean {
    const r = this.reach(c, i, true);
    if (!r) {
      this.markUnreachable('tower', i);
      return false;
    }
    const w = this.world;
    return this.begin(c, 'garrison', { tx: i % w.width, ty: Math.floor(i / w.width), sx: r.sx, sy: r.sy }, r.path, 1, [`tower:${i}`], { dest: i });
  }

  /** Quem está na torre: atira de cima enquanto o posto vale; desce se o posto acaba ou precisa cuidar de si. */
  private towerStep(c: Colonist): void {
    const i = c.inTower;
    const stays = this.isTower(i) && c.post === i && (!c.autoPost || this.squad.drafted) && c.hunger > 18 && c.energy > 12 && c.hp > 30;
    if (!stays) {
      this.exitTower(c);
      return;
    }
    c.fighting = false;
    const foe = nearestEnemy(this, c.x, c.y, 14);
    if (foe) {
      c.fighting = true;
      colonistAttack(this, c, foe.enemy, foe.dist, { stationary: true, rangeBonus: 3, dmgMult: 1.25 });
    }
  }

  /** Balistas atiram sozinhas em invasores ao alcance, gastando flechas do estoque. */
  private updateTurrets(): void {
    const w = this.world;
    for (const i of this.cache.defense) {
      if (w.structure[i] !== BALLISTA_ID) continue;
      const cd = this.turretCd.get(i) ?? 0;
      if (cd > 0) {
        this.turretCd.set(i, cd - 1);
        continue;
      }
      const x = i % w.width;
      const y = Math.floor(i / w.width);
      const foe = nearestEnemy(this, x, y, 10);
      if (!foe) continue;
      if (!this.consume('arrow', 1)) {
        if (this.tick - this.lastAmmoHint > DAY_TICKS) {
          this.lastAmmoHint = this.tick;
          this.log('Uma balista está sem flechas! Produza flechas na bancada de trabalho.', 'bad');
        }
        continue;
      }
      const dmg = 13 + this.rng.int(5);
      foe.enemy.hp -= dmg;
      foe.enemy.flash = this.tick;
      this.turretCd.set(i, 18);
      this.emit({ k: 'shot', x: x + 0.5, y: y + 0.2, tx: foe.enemy.x + 0.5, ty: foe.enemy.y + 0.4 });
      this.emit({ k: 'damage', x: foe.enemy.x + 0.5, y: foe.enemy.y, amount: dmg, foe: true });
      if (foe.enemy.hp <= 0) killEnemy(this, foe.enemy);
    }
  }

  /** Patrulha um ponto da ronda (soldados ociosos). */
  private tryPatrol(c: Colonist): boolean {
    const pts = this.patrolPoints();
    if (pts.length === 0) return false;
    for (let k = 0; k < pts.length; k++) {
      const p = pts[(c.patrolIdx + k) % pts.length];
      if (manhattan(c.x, c.y, p.x, p.y) < 2 && pts.length > 1) continue;
      const path = findPath(this.world, c.x, c.y, p.x, p.y, 4000);
      if (!path) continue;
      c.patrolIdx = (c.patrolIdx + k + 1) % pts.length;
      return this.begin(c, 'patrol', { tx: p.x, ty: p.y, sx: p.x, sy: p.y }, path, 1);
    }
    return false;
  }


  /** Muda a prioridade de um tipo de trabalho de um colono (0 desligado, 1 alta, 3 baixa). */
  setWorkPriority(id: number, type: WorkType, priority: number): void {
    const c = this.colonists.find((k) => k.id === id);
    if (c) c.work[type] = Math.max(0, Math.min(3, priority));
  }

  /** Define a função do colono. `only` desliga todo o resto. */
  setRole(id: number, role: Role, only = false): void {
    const c = this.colonists.find((k) => k.id === id);
    if (!c) return;
    c.role = role;
    c.work = rolePreset(role, only);
    c.focus = null;
    if (role === 'soldier') c.squad = true;
    if (role === 'mage' && !c.magic) makeMage(this, c);
  }

  setFocus(id: number, focus: WorkType | null): void {
    const c = this.colonists.find((k) => k.id === id);
    if (!c) return;
    c.focus = focus;
    if (c.task && c.task.kind !== 'sleep') this.abortTask(c);
  }

  /** Dá uma ordem direta a um colono. */
  command(id: number, cmd: Command, append = false): void {
    const c = this.colonists.find((k) => k.id === id);
    if (c) issueCommand(this, c, cmd, append);
  }

  spawnEnemy(x: number, y: number, kind: EnemyKind = 'raider'): Enemy {
    return spawnEnemyImpl(this, x, y, kind);
  }

  // ---------------------------------------------------------------- loop

  step(): void {
    if (this.gameOver) return;
    this.tick++;
    if (this.tick % 10 === 0) this.refreshCache(true);
    this.updateFormations();
    for (const c of [...this.colonists]) this.updateColonist(c);
    pathPolicy.allowCave = true;
    for (const e of [...this.enemies]) updateEnemy(this, e);
    for (const a of [...this.animals]) updateAnimal(this, a);
    this.updateTurrets();
    for (const m of [...this.minions]) updateMinion(this, m);
    if (this.tick % 60 === 0) this.corpses = this.corpses.filter((k) => this.tick - k.tick < 900);
    if (this.tick >= this.weatherUntil) this.rollWeather();
    if (this.tick >= this.nextEvent) this.randomEvent();
    if (this.tick % DAY_TICKS === 0) respawnWildlife(this);
    if (this.tick % TICKS_PER_MONTH === 0) this.monthly();
    if (this.tick % 20 === 0) this.checkMission();
    if (this.tick % Math.floor(DAY_TICKS * 1.5) === 0) this.respawnMonsters();
    this.updateRaid();
    this.updateVisitors();
    updateVillages(this);
    updateNpcs(this);
    updateEvents(this);
    updatePois(this);
  }

  /**
   * Invasões têm aviso prévio (batedores avistados), ataque anunciado com a direção e fim
   * claro. Soldados são convocados sozinhos durante o ataque.
   */
  private updateRaid(): void {
    if (this.options.raids === 'off' && this.raid?.phase !== 'active') {
      this.raid = null;
      this.nextRaid = Math.max(this.nextRaid, this.tick + RAID_WARNING_TICKS + 600);
      return;
    }
    const surfaceFoes = this.enemies.filter((e) => !e.cave && !e.poi).length;
    // Cercos e represálias de aldeias (têm fluxo próprio: cerco, ultimato, ataque).
    if (!this.raid && this.grudges.length > 0 && this.grudges[0].at <= this.tick) {
      const k = this.grudges.shift()!;
      const v = this.villages[k.village - 1];
      if (v) startVillageSiege(this, v, k.power);
    }
    if (this.raid?.village) {
      villageRaidStep(this, surfaceFoes);
      return;
    }
    if (!this.raid && this.tick >= this.nextRaid - RAID_WARNING_TICKS && this.tick < this.nextRaid) {
      const side = this.rng.int(4) as 0 | 1 | 2 | 3;
      this.raid = { phase: 'warning', side, size: raidSize(this), at: this.nextRaid };
      this.alert('warn', `Batedores avistados no ${SIDE_NAME[side]}! Invasão em ${Math.round(RAID_WARNING_TICKS / 10)} s. Prepare as defesas.`);
      this.log(`⚠️ Batedores avistados no ${SIDE_NAME[side]}! Uma invasão se aproxima.`, 'bad');
    }
    if (this.tick >= this.nextRaid) {
      const side = this.raid?.side ?? (this.rng.int(4) as 0 | 1 | 2 | 3);
      const n = spawnRaid(this, side, this.raid?.size ?? raidSize(this));
      this.nextRaid = this.tick + Math.round((RAID_BASE * 6 + this.rng.int(RAID_BASE * 3)) * RAID_GAP[this.options.raids]);
      if (n > 0) {
        this.raid = { phase: 'active', side, size: n, at: this.tick };
        this.alert('raid', `INVASÃO pelo ${SIDE_NAME[side]}! ${n} inimigos.`);
        this.beginAssault();
      } else this.raid = null;
    } else if (this.raid?.phase === 'active' && surfaceFoes === 0) {
      this.raid = null;
      this.alert('clear', 'Invasão repelida!');
      if (this.autoDrafted) {
        this.autoDrafted = false;
        this.squad.drafted = false;
        this.squad.version++;
      }
    }
  }

  /** Esta posição é terreno de aldeia (ou a faixa de proteção em volta dela)? */
  inVillageLand(x: number, y: number): boolean {
    return inVillageLand(this, x, y);
  }

  /** Agenda uma represália da aldeia (cerco e ataque) daqui a algum tempo. */
  scheduleVillageRaid(v: Village, power: number): void {
    if (this.options.villages === 'peaceful') return;
    if (this.grudges.some((k) => k.village === v.id)) return;
    this.grudges.push({ village: v.id, at: this.tick + Math.round(DAY_TICKS * (0.9 + this.vrng.next() * 0.9)), power });
  }

  /** Convoca os soldados e reduz a velocidade quando um ataque começa. */
  beginAssault(): void {
    if (this.options.pauseOnRaid) this.speed = 0;
    else if (this.speed > 1) this.speed = 1;
    if (this.options.autoDraft && !this.squad.drafted && this.colonists.some((c) => c.squad)) {
      this.squad.drafted = true;
      this.autoDrafted = true;
      this.squad.version++;
      this.log('Os soldados foram convocados automaticamente.', 'info');
    }
  }

  /** Aviso para a interface (faixa, som). */
  alert(kind: AlertMsg['kind'], text: string): void {
    this.lastAlert = { tick: this.tick, kind, text };
  }

  // ---------------------------------------------------------------- mina e formações

  /** O colono pode estar no subsolo? Expedições sempre; os demais conforme a política da mina. */
  canEnterCave(c: Colonist): boolean {
    if (c.formation >= 0) {
      const f = this.formations.find((k) => k.id === c.formation);
      if (f?.kind === 'expedition') return true;
    }
    switch (this.mineAccess) {
      case 'open':
        return true;
      case 'miners':
        return c.role === 'miner' || c.work.mine === 1 || c.squad;
      default:
        return false;
    }
  }

  /** Leva o colono de volta à colônia (usado para tirar quem está onde não deve). */
  sendHome(c: Colonist): boolean {
    const path = findPath(this.world, c.x, c.y, this.colony.x, this.colony.y, 9000);
    if (!path) return false;
    if (c.task) this.abortTask(c);
    c.cmds = [];
    this.begin(c, 'move', { tx: this.colony.x, ty: this.colony.y, sx: this.colony.x, sy: this.colony.y }, path, 1);
    this.say(c, '🏠', 40);
    return true;
  }

  setMineAccess(a: MineAccess): void {
    this.mineAccess = a;
    this.minePrompt = false;
    const text: Record<MineAccess, string> = {
      closed: 'Mina fechada: ninguém desce.',
      military: 'Mina aberta só para expedições militares.',
      miners: 'Mineradores e militares podem descer.',
      open: 'Mina liberada para todos os colonos.',
    };
    this.log(text[a], 'info');
  }

  expedition(): Formation | undefined {
    return this.formations.find((f) => f.kind === 'expedition');
  }

  /** Manda soldados explorar a mina em formação. Devolve o motivo se não for possível. */
  startExpedition(ids?: number[]): string | null {
    if (!this.mineBuilt) return 'A mina ainda não foi construída.';
    if (this.mineAccess === 'closed') return 'A mina está fechada. Libere expedições nas opções da mina.';
    if (this.expedition()) return 'Já há uma expedição na mina.';
    if (this.raid?.phase === 'active') return 'Há uma invasão em andamento.';
    const pool = this.colonists.filter((c) => (ids ? ids.includes(c.id) : c.squad) && c.hp >= 60 && c.inTower < 0 && c.energy > 25 && c.hunger > 35);
    if (pool.length < 2) return 'Recrute pelo menos 2 soldados descansados e alimentados (Militares → Esquadrão).';
    createFormation(this, 'expedition', pool);
    this.log(`Expedição à mina partiu com ${pool.length} soldados.`, 'good');
    return null;
  }

  recallExpedition(): void {
    const f = this.expedition();
    if (!f || f.state === 'returning') return;
    f.state = 'returning';
    f.goal = null;
    f.path = [];
    this.log('A expedição foi chamada de volta.', 'info');
  }

  /** O esquadrão em alerta vira uma formação de defesa; fora do alerta, é desfeita. */
  private syncDefense(): void {
    let f = this.formations.find((k) => k.kind === 'defense');
    const eligible = this.colonists.filter(
      (c) =>
        c.squad &&
        c.inTower < 0 &&
        c.hp > 25 &&
        !this.hasTowerDuty(c) &&
        !(c.post >= 0 && !c.autoPost) &&
        (c.formation < 0 || c.formation === f?.id),
    );
    if (!this.squad.drafted || eligible.length === 0) {
      if (f) disbandFormation(this, f);
      return;
    }
    if (!f) {
      createFormation(this, 'defense', eligible);
      return;
    }
    for (const c of eligible) {
      if (c.formation < 0) {
        c.formation = f.id;
        if (c.task) this.abortTask(c);
        c.path = [];
      }
    }
    f.members = eligible.map((c) => c.id);
  }

  private updateFormations(): void {
    if (this.tick % 10 === 0) this.syncDefense();
    for (const f of [...this.formations]) updateFormation(this, f);
    // Expedição que não consegue mais agir (todos mortos ou fora): garante que acabe.
    void finishExpedition;
    void membersOf;
  }

  /** Sorteia o tempo das próximas horas: chuva ajuda as plantações; neve só no inverno. */
  private rollWeather(): void {
    const season = seasonOf(this.tick);
    const r = this.rng.int(100);
    const was = this.weather;
    if (season === 3) this.weather = r < 45 ? 'snow' : 'clear';
    else this.weather = r < (season === 0 ? 38 : season === 2 ? 30 : 18) ? 'rain' : 'clear';
    this.weatherUntil = this.tick + Math.floor(DAY_TICKS / 3) + this.rng.int(Math.floor(DAY_TICKS / 2));
    if (this.weather !== was && this.tick > 0) {
      if (this.weather === 'rain') this.log('Começou a chover. As plantações crescem mais rápido.', 'info');
      else if (this.weather === 'snow') this.log('Está nevando.', 'info');
      else if (was !== 'clear') this.log('O tempo abriu.', 'info');
    }
  }

  /** Acontecimentos ocasionais: viajantes, meteoros e bandos de animais. */
  private randomEvent(): void {
    this.nextEvent = this.tick + DAY_TICKS * (3 + this.rng.int(4));
    const w = this.world;
    const r = this.rng.int(4);
    if (r === 0) {
      const packs: Array<Partial<Record<ItemType, number>>> = [{ plank: 8 }, { cloth: 6 }, { herb: 6, coffee_bean: 4 }, { ingot: 3 }, { bread: 6, jerky: 6 }];
      const pack = packs[this.rng.int(packs.length)];
      for (let tries = 0; tries < 40; tries++) {
        const x = CENTER_X + this.rng.int(31) - 15;
        const y = CENTER_Y + this.rng.int(31) - 15;
        if (!w.isWalkable(x, y) || w.zone[w.index(x, y)]) continue;
        for (const t of Object.keys(pack)) this.produce(t, pack[t]!, x, y);
        this.log('Um viajante deixou suprimentos perto da colônia.', 'good');
        return;
      }
    } else if (r === 1) {
      for (let tries = 0; tries < 60; tries++) {
        // Meteoros caem a distância razoável da colônia (o mapa é grande) e nunca em terreno de aldeia.
        const x = Math.max(8, Math.min(SURFACE_W - 8, Math.round(this.colony.x) + this.rng.int(161) - 80));
        const y = Math.max(8, Math.min(SURFACE_H_ - 8, Math.round(this.colony.y) + this.rng.int(131) - 65));
        if (!w.isWalkable(x, y) || Math.abs(x - CENTER_X) + Math.abs(y - CENTER_Y) < 18 || this.inVillageLand(x, y)) continue;
        this.produce('ore', 4 + this.rng.int(4), x, y);
        this.placeItem('gem', 1 + this.rng.int(2), x, y);
        this.emit({ k: 'crash', x: x + 0.5, y: y + 0.5 });
        this.log(`Um meteoro caiu em (${x}, ${y})! Há minério e gemas no local.`, 'good');
        return;
      }
    } else if (r === 2) {
      if (spawnHerd(this, 'deer', 3 + this.rng.int(3), 22) > 0) this.log('Um bando de cervos foi avistado ao longe. Marque-os para caça.', 'info');
    } else if (this.colonists.length + this.offers.length < this.options.maxColonists) {
      // Refugiados pedem abrigo: chegam famintos, mas trabalham duro.
      const n = 1 + this.rng.int(2);
      for (let k = 0; k < n; k++) this.makeOffer('refugee');
      this.alert('visitor', n > 1 ? 'Refugiados pedem abrigo à colônia!' : 'Um refugiado pede abrigo à colônia!');
      this.log(`${n} refugiado(s) pedem abrigo. Abra os viajantes (👤) para decidir.`, 'good');
    }
  }

  // ---- caça

  /** Marca animais selvagens para caça (ou cancela). */
  hunt(rect: Rect, mark = true): number {
    return designateHunt(this, rect, mark);
  }

  /** Um colono livre persegue o animal marcado mais próximo. */
  private tryHunt(c: Colonist): boolean {
    if (c.hp < 60) return false;
    let best: Animal | null = null;
    let bd = 70;
    for (const a of this.animals) {
      if (!a.marked || this.claims.has(`hunt:${a.id}`)) continue;
      const d = manhattan(c.x, c.y, a.x, a.y);
      if (d < bd) {
        bd = d;
        best = a;
      }
    }
    if (!best) return false;
    return this.begin(c, 'hunt', { tx: best.x, ty: best.y, sx: best.x, sy: best.y }, [], Infinity, [`hunt:${best.id}`], { aux: best.id });
  }

  private huntStep(c: Colonist, task: Task): void {
    const a = this.animals.find((k) => k.id === task.aux);
    if (!a || !a.marked || c.hp < 40) {
      this.finishTask(c);
      c.idle = 10;
      return;
    }
    const dist = manhattan(c.x, c.y, a.x, a.y);
    c.fighting = true;
    colonistAttack(this, c, a, dist);
  }

  private monthly(): void {
    const n = this.colonists.length;
    const mood = n ? this.colonists.reduce((s, c) => s + c.mood, 0) / n : 0;
    const h = this.stats.history;
    h.mood.push(Math.round(mood));
    h.pop.push(n);
    h.wealth.push(this.wealth());
    for (const k of ['mood', 'pop', 'wealth'] as const) if (h[k].length > 60) h[k].shift();
    const m = Math.floor(this.tick / TICKS_PER_MONTH) % 12;
    if (m === 0) this.log('Início da época de plantio!', 'info');
    else if (m === 6) this.log('O outono chegou. Colha antes do inverno.', 'info');
    else if (m === 9) this.log('O inverno chegou. As plantações pararam de crescer e o frio exige roupas.', 'bad');
  }

  private checkMission(): void {
    if (this.countItem('ingot') < this.mission.target) return;
    this.consume('ingot', this.mission.target);
    this.mission.level++;
    this.log(`Missão cumprida! ${this.mission.target} lingotes entregues.`, 'good');
    this.mission.target = 10 + 10 * this.mission.level;
  }

  // ---------------------------------------------------------------- novos colonos

  /**
   * Atratividade (0–100): o que faz viajantes quererem morar aqui. Camas livres, bom humor,
   * comida, beleza, defesa e o Quadro de recrutamento ajudam.
   */
  attractionFactors(): Array<[string, number]> {
    const n = Math.max(1, this.colonists.length);
    const free = Math.max(0, this.bedCount() - this.colonists.length);
    const mood = this.colonists.reduce((s, c) => s + c.mood, 0) / n;
    const counts = this.countAll();
    let food = 0;
    for (const t of Object.keys(counts)) if (ITEMS[t].food) food += counts[t] ?? 0;
    const beauty = this.cache.decor.reduce((s, i) => s + (STRUCTS[this.world.structure[i]].beauty ?? 0), 0);
    return [
      ['Camas livres', Math.min(30, free * 12)],
      ['Humor da colônia', Math.round(mood / 100 * 25)],
      ['Comida', Math.round(Math.min(1, food / (n * 6)) * 20)],
      ['Beleza', Math.min(15, Math.round(beauty / 4))],
      ['Defesas', Math.min(10, this.cache.defense.length * 2)],
      ['Quadro de recrutamento', this.cache.board.length > 0 ? 20 : 0],
      ['Invasão em andamento', this.raid?.phase === 'active' ? -30 : 0],
    ];
  }

  attraction(): number {
    return Math.max(0, Math.min(100, this.attractionFactors().reduce((s, [, v]) => s + v, 0)));
  }

  private pickRole(): Role {
    // Prefere funções que a colônia ainda não tem.
    const have = new Set(this.colonists.map((c) => c.role));
    const missing = ROLES.filter((r) => !have.has(r));
    const pool = missing.length > 0 && this.rng.int(100) < 65 ? missing : ROLES;
    return pool[this.rng.int(pool.length)];
  }

  makeOffer(kind: Offer['kind'], role: Role = this.pickRole()): Offer {
    const used = new Set([...this.colonists.map((c) => c.name), ...this.offers.map((o) => o.name)]);
    const free = COLONIST_NAMES.filter((n) => !used.has(n));
    const name = free.length > 0 ? free[this.rng.int(free.length)] : COLONIST_NAMES[this.rng.int(COLONIST_NAMES.length)];
    const offer: Offer = { id: this.nextId++, name, role, kind, until: this.tick + DAY_TICKS * 2 };
    this.offers.push(offer);
    return offer;
  }

  /** Aceita o viajante: ele chega pela borda do mapa e caminha até a colônia. */
  acceptOffer(id: number): boolean {
    const offer = this.offers.find((o) => o.id === id);
    if (!offer) return false;
    if (this.colonists.length >= this.options.maxColonists) {
      this.log('A colônia já está lotada (máximo de colonos).', 'info');
      return false;
    }
    const side = this.rng.int(4);
    const w = this.world;
    let at: { x: number; y: number } | null = null;
    for (let k = 0; k < 40 && !at; k++) {
      const p = 6 + this.rng.int(SURFACE_W - 12);
      const x = side === 0 ? 3 : side === 1 ? SURFACE_W - 4 : p;
      const y = side === 2 ? 3 : side === 3 ? SURFACE_H_ - 4 : 6 + this.rng.int(SURFACE_H_ - 12);
      if (w.isWalkable(x, y)) at = { x, y };
    }
    let c = at ? this.spawnColonist(offer.role, { ...at, name: offer.name }) : null;
    let walked = false;
    if (c) {
      const path = findPath(w, c.x, c.y, CENTER_X, CENTER_Y, 12000);
      if (path) {
        this.begin(c, 'move', { tx: CENTER_X, ty: CENTER_Y, sx: CENTER_X, sy: CENTER_Y }, path, 1);
        walked = true;
      } else {
        // Sem caminho livre: aparece junto à colônia.
        this.colonists = this.colonists.filter((k) => k !== c);
        c = null;
      }
    }
    if (!c) c = this.spawnColonist(offer.role, { name: offer.name });
    if (!c) return false;
    this.offers = this.offers.filter((o) => o.id !== id);
    if (offer.village) {
      const home = this.villages[offer.village - 1];
      if (home) home.relation = Math.min(100, home.relation + 3);
    }
    c.buffs.push({ label: 'Acolhido', mood: 8, until: this.tick + DAY_TICKS });
    if (offer.kind === 'refugee') c.hunger = 25;
    this.log(`${c.name} (${ROLE_NAME[c.role].toLowerCase()}) ${walked ? `chegou pelo ${SIDE_NAME[side as 0 | 1 | 2 | 3]} e` : ''} se juntou à colônia!`, 'good');
    return true;
  }

  declineOffer(id: number): void {
    this.offers = this.offers.filter((o) => o.id !== id);
  }

  /**
   * Campanha no Quadro de recrutamento: gasta tábuas e comida para atrair um viajante da
   * função escolhida (chega como oferta em algumas horas).
   */
  static readonly RECRUIT_COST = { plank: 3, food: 8 };

  canRecruit(): string | null {
    if (this.cache.board.length === 0) return 'Construa um Quadro de recrutamento.';
    if (this.colonists.length + this.recruitQueue.length >= this.options.maxColonists) return 'A colônia está lotada.';
    if (this.tick < this.recruitCd) return 'Aguarde: uma campanha por dia.';
    if (this.countItem('plank') < Game.RECRUIT_COST.plank) return `Faltam tábuas (${Game.RECRUIT_COST.plank}).`;
    if (this.foodCount() < Game.RECRUIT_COST.food) return `Falta comida (${Game.RECRUIT_COST.food}).`;
    return null;
  }

  foodCount(): number {
    const counts = this.countAll();
    let food = 0;
    for (const t of Object.keys(counts)) if (ITEMS[t].food) food += counts[t] ?? 0;
    return food;
  }

  recruit(role: Role): string | null {
    const why = this.canRecruit();
    if (why) return why;
    this.consume('plank', Game.RECRUIT_COST.plank);
    // Gasta a comida mais barata primeiro.
    let left = Game.RECRUIT_COST.food;
    const edible = Object.keys(ITEMS).filter((t) => ITEMS[t].food).sort((a, b) => (ITEMS[a].value ?? 0) - (ITEMS[b].value ?? 0));
    for (const t of edible) {
      if (left <= 0) break;
      const have = this.countItem(t);
      const take = Math.min(have, left);
      if (take > 0 && this.consume(t, take)) left -= take;
    }
    this.recruitCd = this.tick + DAY_TICKS;
    this.recruitQueue.push({ at: this.tick + Math.floor(DAY_TICKS / 4), role });
    this.log(`Campanha de recrutamento iniciada: procurando ${ROLE_NAME[role].toLowerCase()}.`, 'info');
    return null;
  }

  /** Viajantes aparecem conforme a atratividade; ofertas vencem; campanhas dão frutos. */
  private updateVisitors(): void {
    if (this.tick % 20 !== 0) return;
    const gone = this.offers.filter((o) => this.tick >= o.until);
    if (gone.length > 0) {
      this.offers = this.offers.filter((o) => this.tick < o.until);
      this.log(`${gone.map((o) => o.name).join(', ')} seguiu viagem sem receber resposta.`, 'info');
    }
    for (const q of [...this.recruitQueue]) {
      if (this.tick < q.at) continue;
      this.recruitQueue = this.recruitQueue.filter((k) => k !== q);
      const o = this.makeOffer('recruit', q.role);
      this.alert('visitor', `${o.name} (${ROLE_NAME[o.role].toLowerCase()}) respondeu ao anúncio!`);
      this.log(`${o.name} respondeu ao anúncio e quer se juntar.`, 'good');
    }
    // Uma vez por dia, a sorte depende da atratividade.
    if (this.tick % DAY_TICKS === Math.floor(DAY_TICKS / 2) && this.colonists.length + this.offers.length < this.options.maxColonists) {
      const chance = Math.max(0.06, Math.min(0.6, (this.attraction() - 20) / 100));
      if (this.rng.next() < chance) {
        const o = this.makeOffer('wanderer');
        // Com cama livre, o viajante já entra direto.
        if (this.options.autoAccept && this.bedCount() > this.colonists.length) this.acceptOffer(o.id);
        else this.alert('visitor', `${o.name} (${ROLE_NAME[o.role].toLowerCase()}) quer se juntar à colônia!`);
      }
    }
  }

  // ---------------------------------------------------------------- cache

  refreshCache(grow = false): void {
    const w = this.world;
    const c = this.cache;
    c.chop.length = c.mine.length = c.fish.length = c.sow.length = c.harvest.length = 0;
    c.stock.length = c.station.length = c.bed.length = c.decor.length = c.table.length = c.chair.length = c.chest.length = c.defense.length = c.board.length = 0;
    const prevScare = c.scare;
    c.scare = [];
    const territory: Array<[number, number, number]> = [];
    const planting = isPlantingSeason(this.tick);
    const growing = seasonOf(this.tick) <= 2;
    const des = w.designation;
    const zone = w.zone;
    const struct = w.structure;
    const floor = w.floor;
    const cropArr = w.crop;
    const width = w.width;
    const surf = SURFACE_W;
    const total = zone.length;
    // A maior parte do mapa está vazia: um teste barato por tile evita todo o resto.
    for (let i = 0; i < total; i++) {
      const d = des[i];
      const z = zone[i];
      const s = struct[i];
      const fl = floor[i];
      if ((d | z | s | fl) === 0) continue;
      if (d === 1) c.chop.push(i);
      else if (d === 2) c.mine.push(i);
      else if (d === 3) c.fish.push(i);
      if (z === 1) c.stock.push(i);
      else if (z === 2) {
        const cr = cropArr[i];
        if (cr === 0) {
          if (planting && w.zoneCrop[i] > 0 && !w.trees[i]) c.sow.push(i);
        } else {
          const need = CROPS[cr].grow;
          if (grow && growing && w.growth[i] < need) {
            let rate = this.weather === 'rain' ? 15 : 10;
            if (prevScare.length > 0) {
              const px = i % width;
              const py = (i - px) / width;
              if (prevScare.some((sc) => manhattan(sc % width, Math.floor(sc / width), px, py) <= 4)) rate += 5;
            }
            w.growth[i] = Math.min(need, w.growth[i] + Math.max(1, Math.round(rate * this.options.crops)));
          }
          if (w.growth[i] >= need) {
            if (cr === FOREST_CROP) {
              // A muda virou árvore: marcada para cortar, e a zona replanta depois.
              w.trees[i] = 1 + ((i * 7 + 3) % 3);
              cropArr[i] = 0;
              w.growth[i] = 0;
              des[i] = 1;
              c.chop.push(i);
            } else {
              c.harvest.push(i);
            }
          }
        }
      }
      if (s === 0 && fl === 0 && z === 0) continue;
      // Construções de aldeias não são da colônia (camas, bancadas e baús delas não entram nas listas).
      if (this.villageAt[i] !== 0) continue;
      const x = i % width;
      if (x < surf) {
        // Peso de cada coisa na definição do território.
        let weight = 0;
        if (s && s !== MINE_ENTRANCE && s !== STAIRS && (w.anchor[i] === 0 || w.anchor[i] - 1 === i)) {
          const def = STRUCTS[s];
          weight = def.comfort || def.station ? 3 : def.cat === 'wall' || def.cat === 'defense' ? 2 : 1;
        } else if (fl || z === 1 || z === 2) weight = 0.5;
        if (weight) territory.push([x, (i - x) / width, weight]);
      }
      if (s && (w.anchor[i] === 0 || w.anchor[i] - 1 === i)) {
        const def = STRUCTS[s];
        if (def.station) c.station.push(i);
        if (def.comfort) c.bed.push(i);
        if (def.beauty) c.decor.push(i);
        if (s === TABLE_ID) c.table.push(i);
        if (s === CHAIR_ID) c.chair.push(i);
        if (s === CHEST_ID) c.chest.push(i);
        if (s === SCARECROW_ID) c.scare.push(i);
        if (s === BOARD_ID) c.board.push(i);
        if (def.cat === 'defense' && (s === TOWER_ID || s === POST_ID || s === BALLISTA_ID || GATES[s] === 1)) c.defense.push(i);
      }
    }
    this.computeRooms();
    this.classifyChests();
    this.computeColony(territory);
  }

  /** Centro = média ponderada das construções; raio cobre 85% do peso (mais uma folga). */
  private computeColony(pts: Array<[number, number, number]>): void {
    let total = 0;
    let sx = 0;
    let sy = 0;
    for (const [x, y, wt] of pts) {
      total += wt;
      sx += x * wt;
      sy += y * wt;
    }
    if (total < 6) {
      this.colony = { x: CENTER_X, y: CENTER_Y, r: 14 };
      return;
    }
    const cx = sx / total;
    const cy = sy / total;
    const byDist = pts.map(([x, y, wt]) => [Math.hypot(x - cx, y - cy), wt] as const).sort((a, b) => a[0] - b[0]);
    let acc = 0;
    let d85 = 0;
    for (const [d, wt] of byDist) {
      acc += wt;
      d85 = d;
      if (acc >= total * 0.85) break;
    }
    this.colony = { x: Math.round(cx), y: Math.round(cy), r: Math.max(12, Math.min(55, Math.round(d85 + 7))) };
  }

  /** Baús em quartos são pessoais; os perto de estoques guardam o que sobra no chão. */
  private classifyChests(): void {
    const w = this.world;
    const c = this.cache;
    c.store.length = 0;
    c.own.clear();
    for (const i of [...this.chests.keys()]) if (w.structure[i] !== CHEST_ID) this.spillChest(i);
    for (const i of c.chest) {
      const owner = this.roomOwner[i];
      if (owner >= 0) {
        if (!c.own.has(owner)) c.own.set(owner, i);
        continue;
      }
      const x = i % w.width;
      const y = Math.floor(i / w.width);
      let near = w.zone[i] === 1; // sobre a zona: vinculado direto
      for (let dy = -CHEST_STOCK_RADIUS; dy <= CHEST_STOCK_RADIUS && !near; dy++) {
        for (let dx = -CHEST_STOCK_RADIUS; dx <= CHEST_STOCK_RADIUS && !near; dx++) {
          if (w.inBounds(x + dx, y + dy) && w.zone[w.index(x + dx, y + dy)] === 1) {
            near = true;
            break;
          }
        }
      }
      if (near) c.store.push(i);
    }
  }

  /**
   * Cada cama com dono que está num cômodo fechado (paredes/portas, até 90 tiles)
   * faz daquele cômodo o quarto privativo do dono.
   */
  private computeRooms(): void {
    const w = this.world;
    this.roomOwner.fill(-1);
    for (const [bed, owner] of this.bedOwner) {
      const def = w.structure[bed] ? STRUCTS[w.structure[bed]] : undefined;
      if (!def?.comfort) continue;
      const seen = new Set<number>([bed]);
      const queue = [bed];
      let open = false;
      while (queue.length && !open) {
        const cur = queue.pop()!;
        const x = cur % w.width;
        const y = Math.floor(cur / w.width);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx;
          const ny = y + dy;
          if (!w.inBounds(nx, ny) || w.inCave(nx) !== w.inCave(x)) {
            open = true;
            break;
          }
          const ni = w.index(nx, ny);
          if (seen.has(ni)) continue;
          const t = w.tiles[ni];
          const st = w.structure[ni];
          // Paredes, portas, água, pedra e árvores fecham o cômodo.
          if (t === Tile.Water || t === Tile.Stone || w.trees[ni] || BLOCKS[st] || st === 7 || st === 8) continue;
          seen.add(ni);
          queue.push(ni);
          if (seen.size > 90) {
            open = true;
            break;
          }
        }
      }
      if (open) continue;
      for (const i of seen) if (this.roomOwner[i] < 0) this.roomOwner[i] = owner;
    }
  }

  /** Este tile é o quarto de outro colono? */
  inForeignRoom(c: Colonist, idx: number): boolean {
    const o = this.roomOwner[idx];
    return o >= 0 && o !== c.id;
  }

  /** Dá a cama a um colono (ou a libera com `null`). */
  assignBed(bedIdx: number, colonistId: number | null): void {
    const w = this.world;
    if (this.villageAt[bedIdx] !== 0) return; // camas de aldeias não são nossas
    if (!w.structure[bedIdx] || !STRUCTS[w.structure[bedIdx]].comfort) return;
    const prevOwner = this.bedOwner.get(bedIdx);
    if (colonistId === null) {
      if (prevOwner !== undefined) {
        const pc = this.colonists.find((k) => k.id === prevOwner);
        if (pc) pc.bed = -1;
        this.bedOwner.delete(bedIdx);
        this.refreshCache();
      }
      return;
    }
    const c = this.colonists.find((k) => k.id === colonistId);
    if (!c || prevOwner === colonistId) return;
    if (c.bed >= 0 && c.bed !== bedIdx) this.bedOwner.delete(c.bed);
    if (prevOwner !== undefined) {
      const pc = this.colonists.find((k) => k.id === prevOwner);
      if (pc) pc.bed = -1;
    }
    this.bedOwner.set(bedIdx, c.id);
    c.bed = bedIdx;
    this.log(`${c.name} agora tem a própria cama.`, 'info');
    this.refreshCache();
  }

  // ---------------------------------------------------------------- colonos

  /** Velocidade de trabalho: habilidade × estado do colono × ferramenta. */
  workRate(c: Colonist, kind: TaskKind, skill: Skill | null): number {
    const lvl = skill ? skillLevel(c.skills[skill]) : 0;
    const seat = kind === 'craft' && this.world.structure[this.world.index(c.x, c.y)] === CHAIR_ID ? SEAT_BONUS : 1;
    return (1 + lvl * 0.1) * efficiency(c).mult * toolPower(c, TOOL_FOR_TASK[kind]) * seat;
  }

  taskSkill(task: Task): Skill | null {
    switch (task.kind) {
      case 'chop':
        return 'wood';
      case 'mine':
        return 'mine';
      case 'fish':
        return 'fish';
      case 'sow':
      case 'harvest':
        return 'farm';
      case 'build':
        return 'build';
      case 'meditate':
        return 'magic';
      case 'supply':
      case 'haul':
        return 'carry';
      case 'craft': {
        const st = this.world.structure[this.world.index(task.tx, task.ty)];
        return WORK_SKILL[STATION_WORK[st] ?? 'craft'];
      }
      default:
        return null;
    }
  }

  addXp(c: Colonist, skill: Skill | null, amount: number): void {
    if (!skill) return;
    const before = skillLevel(c.skills[skill]);
    c.skills[skill] += amount;
    const after = skillLevel(c.skills[skill]);
    if (after > before && skill === 'magic' && c.magic) {
      const fresh = refreshSpells(c);
      if (fresh.length) this.log(`${c.name} aprendeu: ${fresh.join(', ')}!`, 'good');
    }
    if (after > before) {
      this.say(c, '⭐', 60);
      this.log(`${c.name} subiu para o nível ${after} em ${SKILL_NAME[skill]}.`, 'good');
    }
  }

  private updateColonist(c: Colonist): void {
    this.actor = c;
    pathPolicy.allowCave = this.canEnterCave(c);
    const sleeping = c.task?.kind === 'sleep' && c.task.stage === 'work';
    c.sleeping = sleeping;
    c.hunger = Math.max(0, c.hunger - (sleeping ? 0.006 : 0.012) * this.options.needs * traitRate(c.id, 'hunger'));
    // Cada colono se cansa num ritmo um pouco diferente (evita todos dormirem juntos).
    if (!sleeping) c.energy = Math.max(0, c.energy - (0.024 + (c.id % 5) * 0.002) * this.options.needs * traitRate(c.id, 'energy'));
    if (c.hunger <= 0) c.hp -= 0.05;
    else if (c.hp < 100 && c.hunger > 30) c.hp = Math.min(100, c.hp + (sleeping ? 0.03 : 0.012));
    if (c.groundSleep > 0) c.groundSleep--;
    if (c.bedBonus > 0) c.bedBonus--;
    if (c.social > 0) c.social--;
    if (this.tick % 2 === 0) wear(this, c, 'clothes', 1);
    if (this.tick % 60 === c.id % 60) this.updateAmbience(c);
    if (this.tick % 20 === c.id % 20) {
      c.moodReasons = moodFactors(this, c);
      const target = Math.max(0, Math.min(100, c.moodReasons.reduce((s, [, v]) => s + v, 0)));
      c.mood += (target - c.mood) * 0.08;
      c.buffs = c.buffs.filter((b) => b.until > this.tick);
    }

    updateMagicState(this, c);
    if (c.hp <= 0) {
      this.killColonist(c, c.hunger <= 0 ? 'de fome' : 'em combate');
      return;
    }
    if (c.cd > 0) c.cd--;
    if (c.t < 1) {
      c.t = Math.min(1, c.t + c.stepSpeed / MOVE_TICKS);
      return;
    }

    if (c.inTower >= 0) {
      this.towerStep(c);
      return;
    }

    // Sem permissão para estar no subsolo: volta para a superfície.
    if (this.world.inCave(c.x) && c.formation < 0 && !pathPolicy.allowCave && this.tick % 20 === c.id % 20 && c.task?.kind !== 'flee') {
      if (this.sendHome(c)) return;
    }

    // Em formação: anda e luta junto do grupo.
    if (c.formation >= 0) {
      const f = this.formations.find((k) => k.id === c.formation);
      if (f) {
        if (c.task) this.abortTask(c);
        memberStep(this, c, f);
        return;
      }
      c.formation = -1;
    }

    // Energia zerada: o colono desmaia de cansaço onde estiver.
    if (c.energy <= 0 && !sleeping && !nearestEnemy(this, c.x, c.y, 6)) {
      if (c.task) this.abortTask(c);
      c.cmds = [];
      this.startSleep(c, 90);
    }

    c.fighting = false;
    const foe = nearestEnemy(this, c.x, c.y, this.squad.drafted && c.squad && this.squad.stance === 'charge' ? 40 : 14);
    if (foe && c.magic && !c.form && mageStep(this, c, foe)) return;
    if (foe) {
      if (this.wantsFight(c, foe.dist, foe.enemy)) {
        if (c.task) this.abortTask(c);
        c.fighting = true;
        if (c.cd === 0 && foe.dist > 1 && !c.bubble) this.say(c, '⚔️', 30);
        colonistAttack(this, c, foe.enemy, foe.dist);
        return;
      }
      if (c.hp < 50 && foe.dist <= 6 && c.task?.kind !== 'flee' && !this.hasTowerDuty(c)) {
        this.abortTask(c);
        this.startFlee(c, foe.enemy);
      }
    }

    if (c.task && !c.task.manual && this.tick % 20 === c.id % 20 && this.preemptForPriority(c)) {
      // volta para decidir já neste tick
    }
    if (c.task?.kind === 'hunt') {
      this.huntStep(c, c.task);
      return;
    }
    if (!c.task) {
      this.decide(c);
      if (!c.task) return;
      if ((c.task as Task).kind === 'hunt') return; // a caçada é conduzida por huntStep, não pela máquina de tarefas
    }
    this.runTask(c, c.task);
  }

  private updateAmbience(c: Colonist): void {
    const w = this.world;
    let sum = 0;
    for (const i of this.cache.decor) {
      const d = manhattan(c.x, c.y, i % w.width, Math.floor(i / w.width));
      if (d <= 6) sum += STRUCTS[w.structure[i]].beauty ?? 0;
    }
    const f = w.floor[w.index(c.x, c.y)];
    if (f) sum += FLOORS[f].beauty ?? 0;
    const cl = c.equip.clothes ? ITEMS[c.equip.clothes.type].beauty ?? 0 : 0;
    c.ambience = Math.min(10, sum * 0.8 + cl);
  }

  /**
   * Arqueiro com torre à disposição (a sua ou uma livre) vai para o alto dela em vez de brigar
   * a pé: do contrário ele larga a subida a cada inimigo que se aproxima e fica "piscando".
   */
  hasTowerDuty(c: Colonist): boolean {
    if (c.inTower >= 0 || c.hp < 30) return c.inTower >= 0;
    const manual = c.post >= 0 && this.isTower(c.post) && (!c.autoPost || this.squad.drafted);
    if (manual) return true;
    if (!this.squad.drafted || !c.squad || weaponOf(c).range <= 1) return false;
    return this.freeTower(c) >= 0;
  }

  wantsFight(c: Colonist, dist: number, e: Enemy): boolean {
    if (c.hp < 25) return false;
    if (this.hasTowerDuty(c)) return false;
    if (this.squad.drafted && c.squad) {
      const reach = this.squad.stance === 'hold' ? 5 : this.squad.stance === 'charge' ? 40 : 12;
      if (dist <= reach) return true;
    }
    void e;
    return dist <= 3 && c.hp >= 50;
  }

  killColonist(c: Colonist, cause: string): void {
    this.removeColonist(c, `${c.name} morreu ${cause}.`, true);
  }

  /** Tira o colono da colônia (morte, partida para uma aldeia...). */
  removeColonist(c: Colonist, text: string, died = false): void {
    this.undoSupply(c);
    if (c.task) this.releaseClaims(c.task);
    if (c.carrying) this.placeItem(c.carrying.type, c.carrying.count, c.x, c.y, c.carrying.dur);
    for (const g of Object.values(c.equip)) if (g) this.placeItem(g.type, 1, c.x, c.y, g.dur);
    this.emit({ k: 'death', x: c.x + 0.5, y: c.y, foe: false });
    if (c.bed >= 0) this.bedOwner.delete(c.bed);
    this.colonists = this.colonists.filter((k) => k !== c);
    if (died) this.stats.deaths++;
    this.log(text, died ? 'bad' : 'info');
    if (this.colonists.length === 0) {
      this.gameOver = true;
      this.log('Todos os colonos morreram. Fim de jogo.', 'bad');
    }
  }

  releaseClaims(t: Task): void {
    for (const k of t.claims) this.claims.delete(k);
  }

  /** Devolve à obra a contagem de material que o colono ia entregar. */
  private undoSupply(c: Colonist): void {
    const t = c.task;
    if (!t || t.kind !== 'supply' || t.phase !== 1 || !c.carrying) return;
    const bp = this.blueprints.get(t.dest);
    if (bp) bp.incoming[c.carrying.type] = Math.max(0, (bp.incoming[c.carrying.type] ?? 0) - c.carrying.count);
  }

  abortTask(c: Colonist): void {
    this.undoSupply(c);
    if (c.task?.kind === 'eat' && c.task.phase === 1 && c.carrying) {
      this.placeItem(c.carrying.type, c.carrying.count, c.x, c.y, c.carrying.dur);
      c.carrying = null;
    }
    if (c.task) this.releaseClaims(c.task);
    c.task = null;
    c.path = [];
  }

  finishTask(c: Colonist): void {
    if (c.task) this.releaseClaims(c.task);
    c.task = null;
    c.path = [];
  }

  /** Colono que está sendo atualizado: "inalcançável" vale para ele, não para todos (outro pode estar do lado certo). */
  private actor: Colonist | null = null;

  private unreachableKey(kind: string, i: number): string {
    return `${kind}:${i}:${this.actor?.id ?? ''}`;
  }

  markUnreachable(kind: string, i: number): void {
    this.unreachable.set(this.unreachableKey(kind, i), this.tick + 600);
  }

  isUnreachable(kind: string, i: number): boolean {
    const key = this.unreachableKey(kind, i);
    const until = this.unreachable.get(key);
    if (until === undefined) return false;
    if (until <= this.tick) {
      this.unreachable.delete(key);
      return false;
    }
    return true;
  }

  moveTo(c: Colonist, next: number): boolean {
    const w = this.world;
    const nx = next % w.width;
    const ny = Math.floor(next / w.width);
    if (!w.canPass(nx, ny)) return false;
    const teleport = Math.abs(nx - c.x) + Math.abs(ny - c.y) > 1;
    if (nx !== c.x && !teleport) c.facing = nx > c.x ? 1 : -1;
    const f = w.floor[next];
    const terrain = w.tiles[next] === Tile.Shallow ? 0.6 : w.tiles[next] === Tile.Sand ? 0.92 : 1;
    c.stepSpeed = walkSpeed(c, (f ? FLOORS[f].speed ?? 1 : 1) * terrain);
    if (c.form) c.stepSpeed = formSpeed(c);
    if (hasStatus(c, 'haste')) c.stepSpeed = Math.min(2, c.stepSpeed * 1.45);
    c.fx = teleport ? nx : c.x;
    c.fy = teleport ? ny : c.y;
    c.x = nx;
    c.y = ny;
    c.t = 0;
    return true;
  }

  begin(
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
      recipe: null,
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
  reach(c: Colonist, i: number, adjacent: boolean): { sx: number; sy: number; path: number[] } | null {
    const w = this.world;
    const tx = i % w.width;
    const ty = Math.floor(i / w.width);
    if (!adjacent) {
      const path = findPath(w, c.x, c.y, tx, ty);
      return path ? { sx: tx, sy: ty, path } : null;
    }
    // Móveis grandes: qualquer tile vizinho de qualquer parte do móvel serve. Em bancadas,
    // a cadeira à frente é o lugar preferido (o colono senta e trabalha mais rápido).
    const foot = new Set(this.footprintAt(i).length ? this.footprintAt(i) : [i]);
    const station = !!STRUCTS[w.structure[i]]?.station;
    const seen = new Set<number>();
    const neigh: Array<[number, number]> = [];
    for (const t of foot) {
      const fx = t % w.width;
      const fy = Math.floor(t / w.width);
      for (const [x, y] of [[fx + 1, fy], [fx - 1, fy], [fx, fy + 1], [fx, fy - 1]]) {
        if (!w.inBounds(x, y)) continue;
        const n = w.index(x, y);
        if (foot.has(n) || seen.has(n) || !w.isWalkable(x, y)) continue;
        seen.add(n);
        neigh.push([x, y]);
      }
    }
    const score = (x: number, y: number): number => manhattan(c.x, c.y, x, y) - (station && w.structure[w.index(x, y)] === CHAIR_ID ? 8 : 0);
    neigh.sort((a, b) => score(a[0], a[1]) - score(b[0], b[1]));
    if (neigh.length > 0 && neigh[0][0] === c.x && neigh[0][1] === c.y) return { sx: c.x, sy: c.y, path: [] };
    for (const [x, y] of neigh.slice(0, 3)) {
      const path = findPath(w, c.x, c.y, x, y);
      if (path) return { sx: x, sy: y, path };
    }
    return null;
  }

  /** Até 3 candidatos mais próximos, ignorando reservados e inalcançáveis. */
  nearest(c: Colonist, kind: string, list: number[], count = 6): number[] {
    const w = this.world;
    const scored: Array<[number, number]> = [];
    for (const i of list) {
      if (this.claims.has(`${kind}:${i}`) || this.isUnreachable(kind, i) || this.inForeignRoom(c, i)) continue;
      scored.push([manhattan(c.x, c.y, i % w.width, Math.floor(i / w.width)), i]);
    }
    scored.sort((a, b) => a[0] - b[0]);
    return scored.slice(0, count).map((s) => s[1]);
  }

  // ---------------------------------------------------------------- decisão

  /** Tipos de trabalho do colono, do mais ao menos prioritário. */
  workOrder(c: Colonist): WorkType[] {
    if (c.focus) return [c.focus];
    const out: WorkType[] = [];
    for (let p = 1; p <= 3; p++) for (const w of WORK_TYPES) if (c.work[w] === p) out.push(w);
    return out;
  }

  private decide(c: Colonist): void {
    c.path = [];
    if (c.hunger < 20 && this.tryConsume(c, 'hunger')) return;
    if (c.hp < 35 && this.tryConsume(c, 'heal')) return;
    if (c.cmds.length > 0 && runCommand(this, c)) return;
    if (this.squad.drafted && c.squad && this.tryGuard(c)) return;
    if (c.hunger < 50 && this.tryConsume(c, 'hunger')) return;
    if (c.energy < 40 && this.tryConsume(c, 'energy')) return;
    if (c.hp < 60 && this.tryConsume(c, 'heal')) return;
    if (c.mood < 30 && this.tryConsume(c, 'mood')) return;
    if (c.magic && c.magic.mana < c.magic.maxMana * 0.3 && this.tryConsume(c, 'mana')) return;
    if (c.carrying && this.tryDeliver(c)) return;
    // Posto escolhido pelo jogador: o soldado vai e fica lá mesmo sem alerta.
    if (c.post >= 0 && !c.autoPost && c.hp > 40 && this.tryGuard(c)) return;
    if (this.tick >= c.equipCheck) {
      c.equipCheck = this.tick + 150;
      if (this.tryEquip(c)) return;
    }
    if (this.tick >= c.stashAt && this.tryStash(c)) return;
    if (c.idle > 0) {
      c.idle--;
      return;
    }
    for (const wt of this.workOrder(c)) if (this.tryWorkType(c, wt)) return;
    if (c.magic && c.magic.mana < c.magic.maxMana * 0.85 && this.tryMeditate(c)) return;
    if (c.squad && this.squad.patrolOn && !this.squad.drafted && this.tryPatrol(c)) return;
    if (this.rng.int(100) < 40 && this.tryChat(c)) return;
    if (!this.tryWander(c)) c.idle = 10;
  }

  /** Tipo de trabalho a que a tarefa pertence (null = não é trabalho de prioridade). */
  workTypeOf(task: Task): WorkType | null {
    switch (task.kind) {
      case 'chop':
        return 'chop';
      case 'mine':
        return 'mine';
      case 'fish':
      case 'hunt':
        return 'fish';
      case 'sow':
      case 'harvest':
        return 'farm';
      case 'build':
        return 'build';
      case 'haul':
      case 'supply':
        return 'haul';
      default:
        return null;
    }
  }

  /** Há trabalho livre deste tipo para o colono? (verificação barata, sem calcular caminhos) */
  private workAvailable(c: Colonist, wt: WorkType): boolean {
    const free = (kind: string, list: number[]): boolean => list.some((i) => !this.claims.has(`${kind}:${i}`) && !this.isUnreachable(kind, i) && !this.inForeignRoom(c, i));
    switch (wt) {
      case 'chop':
        return free('chop', this.cache.chop);
      case 'mine':
        return free('mine', this.cache.mine);
      case 'fish':
        return free('fish', this.cache.fish) || this.animals.some((a) => a.marked && !this.claims.has(`hunt:${a.id}`));
      case 'farm':
        return free('harvest', this.cache.harvest) || free('sow', this.cache.sow);
      case 'build':
        for (const [i, b] of this.blueprints) if (bpReady(b) && !this.claims.has(`build:${i}`) && !this.isUnreachable('build', i)) return true;
        return false;
      case 'haul':
        for (const [i, it] of this.items) if (this.world.zone[i] !== 1 && !this.claims.has(`item:${i}`) && !this.isUnreachable('haul', i) && it.count > 0) return true;
        return false;
      default:
        return false;
    }
  }

  /**
   * Prioridades valem também para quem já está trabalhando: se um trabalho mais importante
   * (ou o que foi desligado) aparece, o colono larga a tarefa de menor prioridade — menos
   * quando já carrega itens, está construindo/produzindo ou cumpre uma ordem direta.
   */
  private preemptForPriority(c: Colonist): boolean {
    const task = c.task;
    if (!task || c.focus || c.fighting || c.carrying) return false;
    const cur = this.workTypeOf(task);
    if (!cur) return false;
    if ((task.kind === 'haul' || task.kind === 'supply') && task.phase !== 0) return false;
    if (task.stage === 'work' && task.total - task.work > 0 && task.kind !== 'chop' && task.kind !== 'mine') return false;
    const curP = c.work[cur] === 0 ? 4 : c.work[cur];
    for (const wt of this.workOrder(c)) {
      const p = c.work[wt];
      if (p === 0 || p >= curP || wt === cur) continue;
      if (!this.workAvailable(c, wt)) continue;
      this.abortTask(c);
      c.idle = 0;
      return true;
    }
    if (c.work[cur] === 0) {
      this.abortTask(c);
      return true;
    }
    return false;
  }

  tryWorkType(c: Colonist, wt: WorkType): boolean {
    switch (wt) {
      case 'chop':
        return this.tryTile(c, 'chop', this.cache.chop, true);
      case 'mine':
        return this.tryTile(c, 'mine', this.cache.mine, true);
      case 'fish':
        return this.tryTile(c, 'fish', this.cache.fish, true) || this.tryHunt(c);
      case 'farm':
        return this.tryTile(c, 'harvest', this.cache.harvest, false) || this.tryTile(c, 'sow', this.cache.sow, false);
      case 'build': {
        const ready: number[] = [];
        for (const [i, b] of this.blueprints) if (bpReady(b)) ready.push(i);
        return this.tryTile(c, 'build', ready, true);
      }
      case 'haul':
        return this.trySupply(c) || this.tryHaul(c);
      case 'craft':
      case 'smith':
      case 'cook':
        return tryCraft(this, c, wt);
    }
  }

  // ---- consumo (comer, beber, curar)

  /** Escolhe o melhor item para a necessidade. Retorna o índice do tile ou -1. */
  findConsumable(c: Colonist, need: 'hunger' | 'energy' | 'heal' | 'mood' | 'mana'): number {
    return this.findConsumableStack(c, need)?.i ?? -1;
  }

  findConsumableStack(c: Colonist, need: 'hunger' | 'energy' | 'heal' | 'mood' | 'mana'): { i: number; type: ItemType } | null {
    let best: { i: number; type: ItemType } | null = null;
    let bestScore = -Infinity;
    const own = this.cache.own.get(c.id);
    for (const [i, it] of this.stacks()) {
      const d = ITEMS[it.type];
      if (this.claims.has(`item:${i}`) || this.isUnreachable('eat', i) || this.inForeignRoom(c, i)) continue;
      let value = 0;
      if (need === 'hunger') value = d.food ?? 0;
      else if (need === 'energy') value = d.energy ?? 0;
      else if (need === 'heal') value = d.heal ?? 0;
      else if (need === 'mana') value = d.mana ?? 0;
      else value = d.cat === 'drink' ? d.mood ?? 0 : 0;
      if (value <= 0) continue;
      // Comida pronta é preferida; ingredientes crus só quando necessário.
      const raw = need === 'hunger' && d.cat === 'food' && !d.mood ? 15 : 0;
      // A despensa do próprio quarto vem primeiro.
      const score = value * 1.5 - raw - manhattan(c.x, c.y, it.x, it.y) + (i === own ? 25 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = { i, type: it.type };
      }
    }
    return best;
  }

  tryConsume(c: Colonist, need: 'hunger' | 'energy' | 'heal' | 'mood' | 'mana'): boolean {
    const found = this.findConsumableStack(c, need);
    if (!found) {
      if (need === 'hunger' && c.hunger < 35 && !c.bubble && this.rng.int(100) < 3) this.say(c, '😫', 50);
      return false;
    }
    // Refeições: prefere comer sentado à mesa, no próprio quarto ou perto de gente.
    if (need === 'hunger' && (ITEMS[found.type].food ?? 0) >= 10) {
      const spot = findDiningSpot(this, c, c.hunger < 20 ? 10 : 28);
      if (spot && spot.tile !== this.world.index(c.x, c.y) && this.startMeal(c, found.i, found.type, spot)) return true;
    }
    return this.startConsume(c, found.i, found.type);
  }

  /** Pega a comida e leva até o lugar escolhido para comer (duas fases: buscar, sentar e comer). */
  private startMeal(c: Colonist, i: number, type: ItemType, spot: DiningSpot): boolean {
    const w = this.world;
    const it = this.itemAt(i, type);
    if (!it) return false;
    const path = findPath(w, c.x, c.y, it.x, it.y);
    if (!path) {
      this.markUnreachable('eat', i);
      return false;
    }
    return this.begin(c, 'eat', { tx: it.x, ty: it.y, sx: it.x, sy: it.y }, path, TASK_WORK.eat, [`item:${i}`, `seat:${spot.tile}`], {
      itemType: type,
      dest: spot.tile,
      phase: 0,
    });
  }

  /** Chegou à comida: guarda uma porção e segue para o lugar de comer. */
  private takeMeal(c: Colonist, task: Task, i: number): void {
    const w = this.world;
    const it = this.itemAt(i, task.itemType);
    const dx = task.dest % w.width;
    const dy = Math.floor(task.dest / w.width);
    const path = it ? findPath(w, c.x, c.y, dx, dy) : null;
    if (!it || !path) {
      this.markUnreachable('seat', task.dest);
      // Sem caminho até o lugar: come aqui mesmo.
      task.dest = -1;
      if (it) {
        task.stage = 'work';
        return;
      }
      return this.abortTask(c);
    }
    const got = this.gather(i, it.type, 1);
    if (!got) return this.abortTask(c);
    c.carrying = { type: it.type, count: got.count };
    task.phase = 1;
    task.tx = task.sx = dx;
    task.ty = task.sy = dy;
    c.path = path;
    task.stage = 'move';
  }

  /** Come a porção que trouxe, no lugar escolhido. */
  private finishMeal(c: Colonist): void {
    const carry = c.carrying;
    c.carrying = null;
    if (!carry) return;
    this.applyConsumable(c, carry.type);
    this.mealMood(c);
  }

  private applyConsumable(c: Colonist, type: ItemType): void {
    const d = ITEMS[type];
    c.hunger = Math.min(100, c.hunger + (d.food ?? 0));
    c.energy = Math.min(100, c.energy + (d.energy ?? 0));
    c.hp = Math.min(100, c.hp + (d.heal ?? 0));
    if (d.mana && c.magic) c.magic.mana = Math.min(c.magic.maxMana, c.magic.mana + d.mana);
    if (d.mood) c.buffs.push({ label: d.name, mood: d.mood, until: this.tick + (d.moodTicks ?? 1500) });
  }

  /** Humor pelo jeito de comer: sentado à mesa, no quarto, acompanhado ou em pé e sozinho. */
  private mealMood(c: Colonist): void {
    const ctx = mealContext(this, c);
    if (ctx.buff) {
      c.buffs = c.buffs.filter((b) => !b.label.startsWith('Comeu '));
      c.buffs.push({ ...ctx.buff, until: this.tick + MEAL_BUFF_TICKS });
    }
    if (ctx.social) {
      c.social = Math.max(c.social, DAY_TICKS / 6);
      c.lastChat = this.tick;
    }
  }

  startConsume(c: Colonist, i: number, type?: ItemType): boolean {
    const w = this.world;
    const tx = i % w.width;
    const ty = Math.floor(i / w.width);
    const path = findPath(w, c.x, c.y, tx, ty);
    if (!path) {
      this.markUnreachable('eat', i);
      return false;
    }
    return this.begin(c, 'eat', { tx, ty, sx: tx, sy: ty }, path, TASK_WORK.eat, [`item:${i}`], {
      itemType: type ?? this.itemAt(i)?.type ?? null,
    });
  }

  // ---- sono

  /**
   * Vai até a própria cama (ou a mais próxima sem dono) e dorme nela, mesmo exausto;
   * só dorme no chão se não existir cama alcançável. Dormir numa cama faz dela a cama do colono.
   */
  startSleep(c: Colonist, maxDist: number, bedIdx = -1): boolean {
    const w = this.world;
    const free = (i: number): boolean => {
      const owner = this.bedOwner.get(i);
      const claimed = this.claims.get(`bed:${i}`);
      return !!w.structure[i] && (owner === undefined || owner === c.id) && (claimed === undefined || claimed === c.id);
    };
    const candidates: number[] = [];
    if (bedIdx >= 0) candidates.push(bedIdx);
    else {
      if (c.bed >= 0 && free(c.bed)) candidates.push(c.bed);
      const others = this.cache.bed
        .filter((i) => i !== c.bed && free(i) && !this.isUnreachable('bed', i) && !this.inForeignRoom(c, i))
        .sort((a, b) => manhattan(c.x, c.y, a % w.width, Math.floor(a / w.width)) - manhattan(c.x, c.y, b % w.width, Math.floor(b / w.width)));
      candidates.push(...others.slice(0, 4));
    }
    for (const i of candidates) {
      const tx = i % w.width;
      const ty = Math.floor(i / w.width);
      if (manhattan(c.x, c.y, tx, ty) > maxDist && !(w.inCave(tx) !== w.inCave(c.x))) continue;
      const path = findPath(w, c.x, c.y, tx, ty, 9000);
      if (!path) {
        this.markUnreachable('bed', i);
        continue;
      }
      return this.begin(c, 'sleep', { tx, ty, sx: tx, sy: ty }, path, Infinity, [`bed:${i}`], { dest: i });
    }
    return this.begin(c, 'sleep', { tx: c.x, ty: c.y, sx: c.x, sy: c.y }, [], Infinity, [], { dest: -1 });
  }

  // ---- guarda, entrega, equipamento

  private tryGuard(c: Colonist): boolean {
    const w = this.world;
    if (c.post >= 0 && !(w.structure[c.post] === TOWER_ID || w.structure[c.post] === POST_ID)) c.post = -1;
    // Arqueiros ocupam torres livres durante o alerta.
    if (c.post < 0 && weaponOf(c).range > 1) {
      const t = this.freeTower(c);
      if (t >= 0) {
        c.post = t;
        c.autoPost = true;
      }
    }
    if (c.post >= 0) {
      if (w.structure[c.post] === TOWER_ID) {
        if (this.startGarrison(c, c.post)) return true;
        c.post = -1;
      } else {
        // Posto avançado: fica de pé em cima dele.
        const px = c.post % w.width;
        const py = Math.floor(c.post / w.width);
        const p = findPath(w, c.x, c.y, px, py);
        if (p) return this.begin(c, 'guard', { tx: px, ty: py, sx: px, sy: py }, p, Infinity);
      }
    }
    // Sem ponto marcado, o esquadrão se reúne no centro da colônia.
    const rally = this.squad.rally ?? { x: this.colony.x, y: this.colony.y };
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
    const dest = this.findStockDest(carry.type, c.x, c.y);
    if (dest >= 0) {
      const w = this.world;
      const dx = dest % w.width;
      const dy = Math.floor(dest / w.width);
      const path = findPath(w, c.x, c.y, dx, dy);
      if (path) {
        return this.begin(c, 'haul', { tx: dx, ty: dy, sx: dx, sy: dy }, path, TASK_WORK.haul, this.isChest(dest) ? [] : [`dest:${dest}`], {
          phase: 1,
          dest,
        });
      }
      this.markUnreachable('dest', dest);
    }
    this.placeItem(carry.type, carry.count, c.x, c.y, carry.dur);
    c.carrying = null;
    return false;
  }

  findStockTile(type: ItemType, fx: number, fy: number): number {
    const w = this.world;
    const max = stackMax(type);
    let best = -1;
    let bestD = Infinity;
    for (const i of this.cache.stock) {
      if (this.claims.has(`dest:${i}`) || this.isUnreachable('dest', i)) continue;
      const x = i % w.width;
      const y = Math.floor(i / w.width);
      if (!w.isWalkable(x, y)) continue;
      if (!presetAccepts(w.zoneCrop[i], type) || w.structure[i] === CHEST_ID) continue;
      const it = this.items.get(i);
      if (it && (it.type !== type || it.count >= max || isGear(type))) continue;
      const d = manhattan(fx, fy, x, y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  /**
   * Destino para guardar um item: baú de estoque com espaço (de preferência, pois guarda
   * muito mais) ou um tile livre da zona de estoque.
   */
  findStockDest(type: ItemType, fx: number, fy: number): number {
    const tile = this.findStockTile(type, fx, fy);
    const chest = this.findStoreChest(type, fx, fy);
    if (chest < 0) return tile;
    if (tile < 0) return chest;
    const w = this.world;
    const dt = manhattan(fx, fy, tile % w.width, Math.floor(tile / w.width));
    const dc = manhattan(fx, fy, chest % w.width, Math.floor(chest / w.width));
    return dc <= dt + 14 ? chest : tile;
  }

  /** Mago ocioso medita para recuperar mana (e ganha um pouco de experiência). */
  private tryMeditate(c: Colonist): boolean {
    return this.begin(c, 'meditate', { tx: c.x, ty: c.y, sx: c.x, sy: c.y }, [], 160);
  }

  /** Abastece a despensa pessoal: leva comida pronta, café e remédios para o baú do próprio quarto. */
  private tryStash(c: Colonist): boolean {
    c.stashAt = this.tick + 400;
    const own = this.cache.own.get(c.id);
    if (own === undefined || this.isUnreachable('dest', own)) return false;
    const handy = (t: ItemType): boolean => {
      const d = ITEMS[t];
      return !!(d.energy || d.heal || d.cat === 'drink' || (d.food && d.mood));
    };
    let have = 0;
    for (const s of this.chests.get(own) ?? []) if (handy(s.type)) have += s.count;
    if (have >= 6) return false;
    let best: { i: number; type: ItemType; count: number } | null = null;
    let bestD = Infinity;
    for (const [i, it] of this.shared()) {
      if (!handy(it.type) || this.claims.has(`item:${i}`) || this.isUnreachable('haul', i) || !this.counts(it)) continue;
      if (this.chestSpace(own, it.type) <= 0) continue;
      const d = manhattan(c.x, c.y, it.x, it.y);
      if (d < bestD) {
        bestD = d;
        best = { i, type: it.type, count: it.count };
      }
    }
    if (!best) return false;
    return this.startHaul(c, best.i, own, best.type, Math.min(6 - have, best.count, 4));
  }

  private tryEquip(c: Colonist): boolean {
    const g = findBetterGear(this, c);
    return !!g && this.startEquip(c, g.i, g.type);
  }

  startEquip(c: Colonist, i: number, type?: ItemType): boolean {
    const w = this.world;
    const it = this.itemAt(i, type);
    if (!it || !slotOf(it.type)) return false;
    if (ITEMS[it.type].bag && !canUseBag(c, it.type)) {
      this.say(c, '🎒❌', 60);
      return false;
    }
    const path = findPath(w, c.x, c.y, it.x, it.y);
    if (!path) {
      this.markUnreachable('equip', i);
      return false;
    }
    return this.begin(c, 'equip', { tx: it.x, ty: it.y, sx: it.x, sy: it.y }, path, 4, [`item:${i}`], { itemType: it.type });
  }

  /**
   * Passeios ficam dentro do território da colônia: quem está fora volta para casa e quem
   * está dentro escolhe destinos dentro do limite (em vez de vagar pelo mapa).
   */
  private tryWander(c: Colonist): boolean {
    const w = this.world;
    const home = this.colony;
    const inside = (x: number, y: number, slack = 0): boolean => !w.inCave(c.x) === !w.inCave(x) && Math.hypot(x - home.x, y - home.y) <= home.r + slack;
    let tx = c.x;
    let ty = c.y;
    const gather = this.eveningSpot(c);
    if (gather) {
      tx = gather.x;
      ty = gather.y;
    } else if (!w.inCave(c.x) && !inside(c.x, c.y, 3)) {
      // Longe da colônia: volta para um ponto livre perto do centro.
      for (let k = 0; k < 12; k++) {
        const x = Math.round(home.x + (this.rng.next() - 0.5) * home.r);
        const y = Math.round(home.y + (this.rng.next() - 0.5) * home.r);
        if (w.canPass(x, y)) {
          tx = x;
          ty = y;
          break;
        }
      }
    } else {
      for (let k = 0; k < 8; k++) {
        const x = c.x + this.rng.int(17) - 8;
        const y = c.y + this.rng.int(17) - 8;
        if (w.canPass(x, y) && (w.inCave(c.x) || inside(x, y))) {
          tx = x;
          ty = y;
          break;
        }
      }
    }
    const path = findPath(w, c.x, c.y, tx, ty, 6000);
    if (!path || path.length === 0) {
      // Preso (ilha, bolsão cercado): tenta cada vez mais devagar, para não gastar um A* inteiro a cada instante.
      c.wanderFail = Math.min(6, (c.wanderFail ?? 0) + 1);
      c.idle = 20 * 2 ** c.wanderFail;
      // Depois de muitas falhas, longe de casa: acha uma passagem e volta (não fica preso para sempre).
      if (c.wanderFail >= 6 && !w.inCave(c.x) && manhattan(c.x, c.y, home.x, home.y) > 25) {
        for (let k = 0; k < 30; k++) {
          const x = Math.round(home.x) + this.rng.int(9) - 4;
          const y = Math.round(home.y) + this.rng.int(9) - 4;
          if (w.isWalkable(x, y) && !this.colonists.some((o) => o !== c && o.x === x && o.y === y)) {
            this.abortTask(c);
            c.x = c.fx = x;
            c.y = c.fy = y;
            c.t = 1;
            c.wanderFail = 0;
            c.idle = 10;
            this.log(`${c.name} estava preso longe da colônia e achou o caminho de volta.`, 'info');
            break;
          }
        }
      }
      return true;
    }
    c.wanderFail = 0;
    if (!c.bubble && this.rng.int(100) < 10) this.say(c, c.mood > 70 ? '😊' : c.mood < 45 ? '😞' : '🙂', 50);
    return this.begin(c, 'wander', { tx, ty, sx: tx, sy: ty }, path, 1);
  }

  /** À noite, quem está à toa se junta perto de fogueira, mesa ou fonte (a colônia ganha vida e eles conversam). */
  private eveningSpot(c: Colonist): { x: number; y: number } | null {
    const w = this.world;
    const h = hourOf(this.tick);
    if (w.inCave(c.x) || h < 18 || h >= 23 || this.rng.int(100) >= 55) return null;
    const spots: number[] = [...this.cache.table];
    for (const i of this.cache.station) if (w.structure[i] === 40) spots.push(i);
    for (const i of this.cache.decor) if (STRUCTS[w.structure[i]]?.key === 'fountain') spots.push(i);
    if (spots.length === 0) return null;
    const s = spots[this.rng.int(spots.length)];
    const sx = s % w.width;
    const sy = Math.floor(s / w.width);
    for (let k = 0; k < 6; k++) {
      const x = sx + this.rng.int(5) - 2;
      const y = sy + this.rng.int(5) - 2;
      if (w.canPass(x, y) && !w.structure[w.index(x, y)] && !this.inForeignRoom(c, w.index(x, y))) return { x, y };
    }
    return null;
  }

  /** Dois colonos ociosos conversam: o iniciador vai até o parceiro, que espera parado. */
  private tryChat(c: Colonist): boolean {
    if (this.tick - c.lastChat < DAY_TICKS / 3) return false;
    let partner: Colonist | null = null;
    let bestD = 15;
    for (const p of this.colonists) {
      if (p === c || p.t < 1 || p.fighting || this.tick - p.lastChat < DAY_TICKS / 6) continue;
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

  // ---- transporte e obras

  /** Item solto (fora de estoque) mais próximo que tem para onde ir. */
  private tryHaul(c: Colonist): boolean {
    const w = this.world;
    const scored: Array<[number, number]> = [];
    const hasStores = this.cache.store.length > 0;
    for (const [i, it] of this.items) {
      if (this.claims.has(`item:${i}`) || this.isUnreachable('haul', i)) continue;
      // Itens já no estoque só são recolhidos se couberem num baú (arrumação).
      if (w.zone[i] === 1 && !(hasStores && this.findStoreChest(it.type, it.x, it.y, 14) >= 0)) continue;
      scored.push([manhattan(c.x, c.y, it.x, it.y), i]);
    }
    scored.sort((a, b) => a[0] - b[0]);
    for (const [, i] of scored.slice(0, 3)) {
      const it = this.items.get(i)!;
      const dest = w.zone[i] === 1 ? this.findStoreChest(it.type, it.x, it.y, 14) : this.findStockDest(it.type, it.x, it.y);
      if (dest < 0) {
        if (this.tick - this.lastStockHint > DAY_TICKS) {
          this.lastStockHint = this.tick;
          this.log('Há itens soltos e a zona de estoque está cheia ou não existe. Crie ou aumente uma zona.', 'info');
        }
        continue;
      }
      if (this.startHaul(c, i, dest)) return true;
    }
    return false;
  }

  /** Leva o item do tile `i` até o tile `dest`. */
  startHaul(c: Colonist, i: number, dest: number, type?: ItemType, qty = 0): boolean {
    const w = this.world;
    const it = this.itemAt(i, type);
    if (!it || this.claims.has(`item:${i}`)) return false;
    const path = findPath(w, c.x, c.y, it.x, it.y);
    if (!path) {
      this.markUnreachable('haul', i);
      return false;
    }
    return this.begin(c, 'haul', { tx: it.x, ty: it.y, sx: it.x, sy: it.y }, path, TASK_WORK.haul, this.isChest(dest) ? [`item:${i}`] : [`item:${i}`, `dest:${dest}`], {
      phase: 0,
      dest,
      itemType: it.type,
      aux: qty,
    });
  }

  /** Leva material do chão até uma obra que ainda precisa dele. */
  private trySupply(c: Colonist): boolean {
    const w = this.world;
    const cands: Array<{ bp: number; d: number }> = [];
    for (const [i, b] of this.blueprints) {
      if (Object.keys(b.need).some((t) => (b.need[t] ?? 0) - (b.have[t] ?? 0) - (b.incoming[t] ?? 0) > 0)) {
        cands.push({ bp: i, d: manhattan(c.x, c.y, i % w.width, Math.floor(i / w.width)) });
      }
    }
    cands.sort((a, b) => a.d - b.d);
    for (const cand of cands.slice(0, 3)) if (this.startSupply(c, cand.bp)) return true;
    return false;
  }

  /** Busca o material que falta na obra `bp` e começa a entrega. */
  startSupply(c: Colonist, bpIdx: number): boolean {
    const w = this.world;
    const b = this.blueprints.get(bpIdx);
    if (!b || this.isUnreachable('supply', bpIdx)) return false;
    for (const type of Object.keys(b.need)) {
      if ((b.need[type] ?? 0) - (b.have[type] ?? 0) - (b.incoming[type] ?? 0) <= 0) continue;
      let best = -1;
      let bd = Infinity;
      for (const [i, it] of this.shared()) {
        if (it.type !== type || this.claims.has(`item:${i}`)) continue;
        const d = manhattan(c.x, c.y, it.x, it.y);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      if (best < 0) {
        if (this.tick - this.lastMaterialHint > DAY_TICKS) {
          this.lastMaterialHint = this.tick;
          this.log(`Faltam ${ITEMS[type].name.toLowerCase()} para terminar as obras.`, 'info');
        }
        continue;
      }
      const it = this.itemAt(best, type)!;
      const path = findPath(w, c.x, c.y, it.x, it.y);
      if (!path) {
        this.markUnreachable('supply', bpIdx);
        continue;
      }
      return this.begin(c, 'supply', { tx: it.x, ty: it.y, sx: it.x, sy: it.y }, path, TASK_WORK.haul, [`item:${best}`], {
        phase: 0,
        dest: bpIdx,
        itemType: type,
      });
    }
    return false;
  }

  tryTile(c: Colonist, kind: 'chop' | 'mine' | 'fish' | 'sow' | 'harvest' | 'build', list: number[], adjacent: boolean): boolean {
    for (const i of this.nearest(c, kind, list)) if (this.startTile(c, kind, i, adjacent)) return true;
    return false;
  }

  startTile(c: Colonist, kind: 'chop' | 'mine' | 'fish' | 'sow' | 'harvest' | 'build', i: number, adjacent: boolean): boolean {
    const w = this.world;
    const r = this.reach(c, i, adjacent);
    if (!r) {
      this.markUnreachable(kind, i);
      return false;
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

  // ---------------------------------------------------------------- execução

  private runTask(c: Colonist, task: Task): void {
    if (task.kind === 'garrison' && c.autoPost && !this.squad.drafted) {
      this.abortTask(c);
      return;
    }
    const manualPost = c.post >= 0 && !c.autoPost;
    if (task.kind === 'guard' && !manualPost && (!this.squad.drafted || !c.squad || task.version !== this.squad.version)) {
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
      case 'sleep': {
        const bed = task.dest >= 0 ? STRUCTS[w.structure[task.dest]]?.comfort ?? 0.65 : 0.5;
        c.energy = Math.min(100, c.energy + 0.1 * bed);
        // Só acorda quando a energia está cheia.
        if (c.energy >= 100) {
          if (task.dest >= 0) c.bedBonus = DAY_TICKS;
          else c.groundSleep = DAY_TICKS;
          this.say(c, '😊', 40);
          this.finishTask(c);
        }
        return;
      }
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
        bp.work -= this.workRate(c, 'build', 'build');
        if (showHit) {
          this.emit({ k: 'hit', x: task.tx + 0.5, y: task.ty + 0.5, mat: 'build' });
          wear(this, c, 'hammer', 1);
        }
        if (bp.work <= 0) this.complete(c, task);
        return;
      }
      default:
        break;
    }

    task.work -= this.workRate(c, task.kind, this.taskSkill(task));
    if (task.kind === 'chop' || task.kind === 'mine') this.workDone.set(i, task.total - task.work);
    if (showHit) {
      const slot = TOOL_FOR_TASK[task.kind];
      if (slot) wear(this, c, slot, 1);
      const mat =
        task.kind === 'chop'
          ? 'wood'
          : task.kind === 'mine'
            ? 'stone'
            : task.kind === 'fish'
              ? 'water'
              : task.kind === 'craft'
                ? 'smelt'
                : task.kind === 'sow' || task.kind === 'harvest'
                  ? 'plant'
                  : null;
      if (mat) this.emit({ k: 'hit', x: task.tx + 0.5, y: task.ty + 0.5, mat });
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
      case 'fish':
        if (w.tiles[i] !== Tile.Water || w.designation[i] !== 3) return this.abortTask(c);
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
        // Itens soltos sobre a obra são tirados do caminho antes de começar.
        if (this.footprintAt(i).some((t) => this.items.has(t))) {
          this.clearForBuild(i);
          this.emit({ k: 'gain', x: c.x + 0.5, y: c.y - 0.3, text: 'Limpou o local', color: '#cfd6e0' });
        }
        break;
      }
      case 'craft':
        if (!arriveCraft(this, c, task)) return this.abortTask(c);
        break;
      case 'equip':
        return this.doEquip(c, task, i);
      case 'eat': {
        if (task.phase === 1) {
          // Sentou (ou chegou ao lugar): come sem pressa.
          task.work = task.total = 36;
          break;
        }
        const it = this.itemAt(i, task.itemType);
        if (!it) return this.abortTask(c);
        const d = ITEMS[it.type];
        if (!(d.food || d.energy || d.heal || d.mood)) return this.abortTask(c);
        if (task.dest >= 0) return this.takeMeal(c, task, i);
        break;
      }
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
      case 'garrison': {
        const t = task.dest;
        this.finishTask(c);
        if (this.isTower(t) && c.post === t) this.enterTower(c, t);
        return;
      }
      case 'patrol':
        this.finishTask(c);
        c.idle = 40 + this.rng.int(50); // para e vigia antes de seguir
        return;
      case 'wander':
      case 'move':
        this.finishTask(c);
        c.idle = 5 + this.rng.int(20);
        return;
      case 'flee':
        this.finishTask(c);
        c.idle = 20;
        return;
      case 'sleep':
        if (task.dest >= 0) this.assignBed(task.dest, c.id);
        break;
      case 'guard':
      case 'chatwait':
        break;
    }
    task.stage = 'work';
  }

  private doEquip(c: Colonist, task: Task, i: number): void {
    const it = this.itemAt(i, task.itemType);
    if (!it || !slotOf(it.type)) return this.abortTask(c);
    const got = this.takeAt(i, it.type, 1);
    const old = equipGear(c, it.type, got?.dur ?? it.dur ?? ITEMS[it.type].dur ?? 1);
    if (old) {
      // O equipamento antigo vai para o baú do próprio quarto, se houver; senão, para o chão.
      const own = this.cache.own.get(c.id);
      const left = own !== undefined ? this.chestAdd(own, old.type, 1, old.dur) : 1;
      if (left > 0) this.placeItem(old.type, 1, task.sx, task.sy, old.dur);
    }
    this.emit({ k: 'gain', x: c.x + 0.5, y: c.y - 0.3, text: `Equipou ${ITEMS[it.type].name}`, color: '#9cd0ff' });
    this.finishTask(c);
  }

  /** Itens do tipo que o colono consegue levar de uma vez (pilha + bônus da bolsa). */
  carryCap(c: Colonist, type: ItemType): number {
    return isGear(type) ? 1 : stackMax(type) + carryBonus(c);
  }

  /**
   * Recolhe até `want` itens: da pilha do tile e, se ainda couber, de outras pilhas do mesmo
   * tipo no mesmo baú ou nos tiles vizinhos (é para isso que serve a bolsa).
   */
  gather(i: number, type: ItemType, want: number): { count: number; dur?: number } | null {
    const first = this.takeAt(i, type, want);
    if (!first) return null;
    let got = first.count;
    if (isGear(type)) return first;
    if (this.isChest(i)) {
      while (got < want) {
        const more = this.takeAt(i, type, want - got);
        if (!more) break;
        got += more.count;
      }
      return { count: got };
    }
    const w = this.world;
    const x = i % w.width;
    const y = Math.floor(i / w.width);
    for (let r = 1; r <= 2 && got < want; r++) {
      for (let dy = -r; dy <= r && got < want; dy++) {
        for (let dx = -r; dx <= r && got < want; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !w.inBounds(x + dx, y + dy)) continue;
          const j = w.index(x + dx, y + dy);
          if (this.claims.has(`item:${j}`)) continue;
          const more = this.items.get(j);
          if (more && more.type === type) got += this.takeAt(j, type, want - got)?.count ?? 0;
        }
      }
    }
    return { count: got };
  }

  private pickUp(c: Colonist, task: Task, i: number): void {
    const it = this.itemAt(i, task.itemType);
    const w = this.world;
    const toChest = this.isChest(task.dest);
    const dest = toChest ? undefined : this.items.get(task.dest);
    const max = it ? stackMax(it.type) : 1;
    const space = toChest
      ? it
        ? this.chestSpace(task.dest, it.type)
        : 0
      : dest
        ? dest.type === it?.type && !isGear(dest.type)
          ? max - dest.count
          : 0
        : max;
    if (!it || space <= 0 || !w.isWalkable(task.dest % w.width, Math.floor(task.dest / w.width))) {
      this.abortTask(c);
      return;
    }
    const cap = task.aux > 0 ? task.aux : Infinity;
    // Com bolsa, leva mais de uma pilha; para tiles do chão o destino continua limitado a uma pilha.
    const limit = toChest ? this.carryCap(c, it.type) : max;
    const got = this.gather(i, it.type, Math.max(1, Math.min(space, cap, limit)));
    if (!got) return this.abortTask(c);
    if (limit > max && got.count > max && c.equip.body) wear(this, c, 'body', 1);
    c.carrying = { type: it.type, count: got.count, ...(got.dur !== undefined ? { dur: got.dur } : {}) };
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
      const here = this.world.index(task.sx, task.sy);
      let left = c.carrying.count;
      if (this.isChest(here)) left = this.chestAdd(here, c.carrying.type, left, c.carrying.dur);
      if (left > 0) this.placeItem(c.carrying.type, left, task.sx, task.sy, c.carrying.dur);
      c.carrying = null;
    }
    this.addXp(c, 'carry', 6);
    this.finishTask(c);
  }

  private pickUpSupply(c: Colonist, task: Task, i: number): void {
    const it = this.itemAt(i, task.itemType);
    const bp = this.blueprints.get(task.dest);
    const type = task.itemType;
    if (!it || !bp || !type || it.type !== type || this.roomOwner[i] >= 0) return this.abortTask(c);
    const deficit = (bp.need[type] ?? 0) - (bp.have[type] ?? 0) - (bp.incoming[type] ?? 0);
    const n = Math.min(this.carryCap(c, type), deficit);
    if (n <= 0) return this.abortTask(c);
    const r = this.reach(c, task.dest, true);
    if (!r) {
      this.markUnreachable('supply', task.dest);
      return this.abortTask(c);
    }
    const took = this.gather(i, type, n);
    if (!took) return this.abortTask(c);
    const n2 = took.count;
    c.carrying = { type, count: n2 };
    bp.incoming[type] = (bp.incoming[type] ?? 0) + n2;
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
      this.addXp(c, 'carry', 8);
    } else if (carry) {
      // A obra foi cancelada no caminho: larga o material aqui mesmo.
      this.placeItem(carry.type, carry.count, c.x, c.y, carry.dur);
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
          const variant = w.trees[i];
          w.trees[i] = 0;
          w.designation[i] = 0;
          this.workDone.delete(i);
          this.emit({ k: 'break', x: task.tx + 0.5, y: task.ty + 1, mat: 'wood', dir: c.facing, variant });
          this.produce('wood', 4, task.tx, task.ty);
        }
        break;
      case 'mine':
        if (w.tiles[i] === Tile.Stone) {
          const ore = w.ore[i];
          w.tiles[i] = w.inCave(task.tx) ? Tile.Cave : Tile.Dirt;
          w.designation[i] = 0;
          w.ore[i] = 0;
          this.workDone.delete(i);
          this.changed.push(i);
          this.emit({ k: 'break', x: task.tx + 0.5, y: task.ty + 0.5, mat: 'stone', dir: c.facing });
          this.produce('stone', 3, task.tx, task.ty);
          if (ore === 1) this.produce('ore', 2, task.tx, task.ty);
          else if (ore === 2) this.produce('coal', 2, task.tx, task.ty);
          else if (ore === 3) this.produce('gem', 1 + this.rng.int(2), task.tx, task.ty);
        }
        break;
      case 'fish':
        if (w.tiles[i] === Tile.Water) {
          const bonus = this.rng.next() < (toolPower(c, 'rod') - 0.5) * 0.6 ? 1 : 0;
          this.produce('fish', 1 + bonus + (this.rng.int(3) === 0 ? 1 : 0), c.x, c.y);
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
          this.clearForBuild(i);
          const tiles = this.footprintAt(i);
          for (const t of tiles) this.bpCover.delete(t);
          if (bp.kind >= FLOOR_BASE) w.floor[i] = bp.kind - FLOOR_BASE;
          else {
            for (const t of tiles) {
              w.structure[t] = bp.kind;
              w.anchor[t] = tiles.length > 1 ? i + 1 : 0;
              w.rot[t] = tiles.length > 1 && bp.rot ? 1 : 0;
            }
            this.structHp.delete(i);
          }
          this.blueprints.delete(i);
          if (bp.kind === MINE_ENTRANCE) this.openMine(i);
          this.emit({ k: 'built', x: task.tx + 0.5, y: task.ty + 0.5 });
          this.say(c, '👍', 40);
        }
        break;
      }
      case 'craft':
        completeCraft(this, c, task);
        break;
      case 'eat':
        if (task.phase === 1) this.finishMeal(c);
        else this.finishConsume(c, i, task.itemType);
        break;
      case 'chat': {
        const p = this.colonists.find((k) => k.id === task.aux);
        for (const k of p ? [c, p] : [c]) {
          k.social = DAY_TICKS / 3;
          k.lastChat = this.tick;
          this.say(k, '❤️', 50);
        }
        if (p?.task?.kind === 'chatwait') this.finishTask(p);
        break;
      }
      default:
        break;
    }
    if (task.kind !== 'craft') this.addXp(c, this.taskSkill(task), 15);
    this.finishTask(c);
    this.refreshCache();
  }

  private finishConsume(c: Colonist, i: number, type: ItemType | null): void {
    const it = this.itemAt(i, type);
    if (!it) return;
    const d = ITEMS[it.type];
    this.applyConsumable(c, it.type);
    if (d.cat === 'food' && (d.food ?? 0) >= 10) this.mealMood(c);
    this.takeAt(i, it.type, 1);
  }

  // ---------------------------------------------------------------- mina e subsolo

  /** Liga a entrada recém-construída à escada do subsolo. */
  private openMine(entrance: number): void {
    const stairs = this.world.index(STAIRS_X, STAIRS_Y);
    this.world.portals.set(entrance, stairs);
    this.world.portals.set(stairs, entrance);
    this.mineBuilt = true;
    // Ninguém desce sozinho: o jogador decide quem pode entrar (a interface pergunta).
    this.mineAccess = 'closed';
    this.minePrompt = true;
    this.log('A mina foi aberta! Decida quem pode entrar: o subsolo tem cavernas, minérios... e criaturas.', 'good');
  }

  /** Tiles de caverna com pelo menos `minDist` da escada. */
  private caveFloor(minDist: number): number[] {
    const w = this.world;
    const out: number[] = [];
    for (let y = 0; y < w.height; y++) {
      for (let x = SURFACE_W; x < w.width; x++) {
        if (w.tiles[w.index(x, y)] !== Tile.Cave) continue;
        if (manhattan(x, y, STAIRS_X, STAIRS_Y) >= minDist) out.push(w.index(x, y));
      }
    }
    return out;
  }

  private pickCaveMonster(): EnemyKind {
    const r = this.rng.next();
    return r < 0.4 ? 'spider' : r < 0.7 ? 'bat' : 'goblin';
  }

  /** Monstros e tesouros espalhados pelo subsolo (ficam parados até alguém chegar perto). */
  private populateCaves(): void {
    const w = this.world;
    const cells = this.caveFloor(18);
    if (!cells.length) return;
    const pick = (): number => cells[this.rng.int(cells.length)];
    for (let k = 0; k < 18; k++) {
      const i = pick();
      this.spawnEnemy(i % w.width, Math.floor(i / w.width), this.pickCaveMonster());
    }
    // Um golem de pedra no ponto mais fundo.
    let deepest = cells[0];
    for (const i of cells) if (Math.floor(i / w.width) > Math.floor(deepest / w.width)) deepest = i;
    this.spawnEnemy(deepest % w.width, Math.floor(deepest / w.width), 'golem');
    const loot: Array<[ItemType, number]> = [
      ['gem', 3],
      ['ingot', 6],
      ['coal', 8],
      ['iron_armor', 1],
      ['sword', 1],
      ['iron_helmet', 1],
      ['iron_shield', 1],
      ['steel', 2],
      ['bow', 1],
      ['arrow', 14],
      ['iron_pickaxe', 1],
      ['gem', 4],
    ];
    for (const [type, n] of loot) {
      const i = pick();
      this.placeItem(type, n, i % w.width, Math.floor(i / w.width));
    }
  }

  /** Com a mina aberta, novos monstros surgem de tempos em tempos. */
  private respawnMonsters(): void {
    if (!this.mineBuilt) return;
    const w = this.world;
    const monsters = this.enemies.filter((e) => e.cave).length;
    if (monsters >= 10) return;
    const cells = this.caveFloor(24).filter((i) => !this.colonists.some((c) => manhattan(c.x, c.y, i % w.width, Math.floor(i / w.width)) < 14));
    for (let k = 0; k < 3 && cells.length; k++) {
      const i = cells[this.rng.int(cells.length)];
      this.spawnEnemy(i % w.width, Math.floor(i / w.width), this.pickCaveMonster());
    }
    this.log('Ouve-se ruídos vindos do subsolo…', 'info');
  }

  // ---------------------------------------------------------------- save / load

  snapshot(): Snapshot {
    const w = this.world;
    return {
      v: 6,
      seed: this.seed,
      tick: this.tick,
      speed: this.speed,
      rng: this.rng.state,
      world: {
        tiles: w.tiles.slice(),
        trees: w.trees.slice(),
        ore: w.ore.slice(),
        structure: w.structure.slice(),
        floor: w.floor.slice(),
        designation: w.designation.slice(),
        zone: w.zone.slice(),
        zoneCrop: w.zoneCrop.slice(),
        crop: w.crop.slice(),
        growth: w.growth.slice(),
        anchor: w.anchor.slice(),
        rot: w.rot.slice(),
      },
      // O que as criaturas invocadas carregam volta ao chão no save (elas não são salvas).
      items: [...this.items.values()].map((it) => ({ ...it })).concat(
        this.minions.filter((m) => m.carry).map((m) => ({ type: m.carry!.type, x: m.x, y: m.y, count: m.carry!.count, ...(m.carry!.dur !== undefined ? { dur: m.carry!.dur } : {}) }) as Item),
      ),
      blueprints: [...this.blueprints].map(([i, b]) => [
        i,
        // Quem carregava material perde a entrega ao salvar: zera o "a caminho".
        { ...b, need: { ...b.need }, have: { ...b.have }, incoming: {} },
      ]),
      bills: [...this.bills].map(([i, list]) => [i, list.map((b) => ({ ...b }))]),
      structHp: [...this.structHp],
      beds: [...this.bedOwner],
      animals: this.animals.map((a) => ({ ...a, t: 1, fx: a.x, fy: a.y })),
      weather: this.weather,
      raid: this.raid ? { ...this.raid } : null,
      autoDrafted: this.autoDrafted,
      options: { ...this.options },
      villages: structuredClone(this.villages),
      gold: this.gold,
      ledger: structuredClone(this.ledger),
      letters: structuredClone(this.letters),
      grudges: structuredClone(this.grudges),
      pois: structuredClone(this.pois),
      villageAt: this.villageAt.slice(),
      vrng: this.vrng.state,
      chests: [...this.chests].map(([i, list]) => [i, list.map((it) => ({ ...it }))]),
      chestPreset: [...this.chestPreset],
      mineBuilt: this.mineBuilt,
      mineAccess: this.mineAccess,
      workDone: [...this.workDone],
      colonists: this.colonists.map((c) => this.cloneColonist(c, true)),
      enemies: this.enemies.map((e) => ({ ...e, path: [], t: 1, fx: e.x, fy: e.y })),
      events: this.events.map((e) => ({ ...e })),
      stats: JSON.parse(JSON.stringify(this.stats)) as Stats,
      squad: { ...this.squad, rally: this.squad.rally ? { ...this.squad.rally } : null, patrol: this.squad.patrol.map((p) => ({ ...p })) },
      mission: { ...this.mission },
      nextRaid: this.nextRaid,
      offers: this.offers.map((o) => ({ ...o })),
      recruitQueue: this.recruitQueue.map((q) => ({ ...q })),
      recruitCd: this.recruitCd,
      nextId: this.nextId,
      nextBill: this.nextBill,
      gameOver: this.gameOver,
    };
  }

  private cloneColonist(c: Colonist, reset: boolean): Colonist {
    return {
      ...c,
      formation: -1,
      magic: c.magic ? { ...c.magic, spells: [...c.magic.spells], cd: { ...c.magic.cd } } : null,
      form: c.form ? { ...c.form } : null,
      status: (c.status ?? []).map((s) => ({ ...s })),
      carrying: c.carrying ? { ...c.carrying } : null,
      equip: Object.fromEntries(Object.entries(c.equip).map(([k, g]) => [k, g ? { ...g } : g])),
      skills: { ...c.skills, magic: c.skills.magic ?? 0 },
      work: { ...c.work },
      cmds: reset ? [] : c.cmds.map((k) => ({ ...k })),
      buffs: c.buffs.map((b) => ({ ...b })),
      moodReasons: [],
      ...(reset ? { task: null, path: [], t: 1, fx: c.x, fy: c.y, bubble: null } : {}),
    };
  }

  private restore(s: Snapshot): void {
    const w = this.world;
    w.tiles.set(s.world.tiles);
    w.trees.set(s.world.trees);
    w.ore.set(s.world.ore);
    w.structure.set(s.world.structure);
    w.floor.set(s.world.floor);
    w.designation.set(s.world.designation);
    w.zone.set(s.world.zone);
    w.zoneCrop.set(s.world.zoneCrop);
    w.crop.set(s.world.crop);
    w.growth.set(s.world.growth);
    if (s.world.anchor) w.anchor.set(s.world.anchor);
    if (s.world.rot) w.rot.set(s.world.rot);
    this.tick = s.tick;
    this.speed = s.speed;
    this.rng = new Random(s.rng);
    this.items = new Map(s.items.map((it) => [w.index(it.x, it.y), { ...it }]));
    this.blueprints = new Map(
      s.blueprints.map(([i, b]) => [i, { ...b, need: { ...b.need }, have: { ...b.have }, incoming: {} }]),
    );
    this.bpCover.clear();
    for (const i of this.blueprints.keys()) for (const t of this.footprintAt(i)) this.bpCover.set(t, i);
    this.bills = new Map(s.bills.map(([i, list]) => [i, list.map((b) => ({ ...b }))]));
    this.structHp = new Map(s.structHp);
    this.bedOwner = new Map(s.beds);
    this.animals = (s.animals ?? []).map((a) => ({ ...a }));
    this.weather = s.weather ?? 'clear';
    this.raid = s.raid ? { ...s.raid } : null;
    this.autoDrafted = s.autoDrafted ?? false;
    this.options = sanitizeOptions(s.options);
    this.villages = structuredClone(s.villages ?? []);
    // Saves de versões anteriores: completa os campos que as aldeias ganharam depois.
    for (const v of this.villages) {
      v.baseSteps ??= v.steps.length;
      v.era ??= 0;
      v.eraProgress ??= 0;
      v.gold ??= 60;
      v.caravanUntil ??= -1;
      v.lastRaid ??= -99999;
      v.festivalUntil ??= -1;
      v.lastFestival ??= -99999;
      v.gates ??= [];
      v.points ??= [];
      v.wars ??= [];
      v.rel ??= [];
    }
    this.gold = s.gold ?? 100;
    this.ledger = structuredClone(s.ledger ?? []);
    this.letters = structuredClone(s.letters ?? []);
    this.grudges = structuredClone(s.grudges ?? []);
    this.pois = structuredClone(s.pois ?? []);
    if (s.villageAt) this.villageAt.set(s.villageAt);
    this.vrng = new Random(s.vrng ?? 1);
    this.chests = new Map(s.chests.map(([i, list]) => [i, list.map((it) => ({ ...it }))]));
    this.chestPreset = new Map(s.chestPreset);
    this.mineBuilt = s.mineBuilt;
    this.mineAccess = s.mineAccess ?? 'open'; // saves antigos: comportamento anterior
    this.minePrompt = false;
    this.formations = [];
    this.minions = [];
    this.corpses = [];
    if (this.mineBuilt) {
      const entrance = w.structure.indexOf(MINE_ENTRANCE);
      const stairs = w.structure.indexOf(STAIRS);
      if (entrance >= 0 && stairs >= 0) {
        w.portals.set(entrance, stairs);
        w.portals.set(stairs, entrance);
      }
    }
    this.workDone = new Map(s.workDone);
    this.colonists = s.colonists.map((c) => this.cloneColonist(c, false));
    this.enemies = s.enemies.map((e) => ({ ...e, status: (e.status ?? []).map((st) => ({ ...st })) }));
    this.events = s.events.map((e) => ({ ...e }));
    this.stats = JSON.parse(JSON.stringify(s.stats)) as Stats;
    this.squad = { ...this.squad, ...s.squad, patrol: (s.squad.patrol ?? []).map((p) => ({ ...p })) };
    this.mission = { ...s.mission };
    this.nextRaid = s.nextRaid;
    this.offers = (s.offers ?? []).map((o) => ({ ...o }));
    this.recruitQueue = (s.recruitQueue ?? []).map((q) => ({ ...q }));
    this.recruitCd = s.recruitCd ?? 0;
    this.nextId = s.nextId;
    this.nextBill = s.nextBill;
    this.gameOver = s.gameOver;
  }

  /** Início do próximo dia (para a interface). */
  isNightNow(): boolean {
    return isNight(this.tick);
  }
}

export function taskLabel(c: Colonist): string {
  if (c.task?.kind === 'hunt') return 'Caçando';
  if (c.form) return `Em forma de ${FORMS[c.form.kind]?.name.toLowerCase() ?? 'criatura'}`;
  if (c.inTower >= 0) return 'Na torre de vigia';
  if (c.task?.kind === 'guard') return c.post >= 0 ? 'No posto' : 'De guarda';
  if (c.fighting) return 'Lutando';
  if (c.sleeping) return 'Dormindo';
  if (!c.task) return c.carrying ? 'Carregando' : 'Ocioso';
  const names: Record<TaskKind, string> = {
    chop: 'Cortando árvore',
    mine: 'Minerando',
    fish: 'Pescando',
    sow: 'Plantando',
    harvest: 'Colhendo',
    build: 'Construindo',
    supply: 'Levando material para a obra',
    haul: 'Carregando',
    craft: 'Trabalhando na bancada',
    equip: 'Equipando',
    eat: 'Consumindo',
    sleep: c.task.stage === 'work' ? 'Dormindo' : 'Indo dormir',
    guard: 'De guarda',
    wander: 'Passeando',
    move: 'Indo até o local',
    chat: 'Conversando',
    chatwait: 'Conversando',
    flee: 'Fugindo!',
    hunt: 'Caçando',
    garrison: 'Subindo na torre',
    patrol: 'Patrulhando',
    meditate: 'Meditando',
  };
  return names[c.task.kind];
}


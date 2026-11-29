import type { Role, Skill, WorkType } from '../data/defs';
import type { Village } from './village';
import type { LedgerEntry } from './diplomacy';
import type { Letter } from './events';
import type { Poi } from './poi';
import type { GearSlot, ItemType } from '../data/items';

export type TaskKind =
  | 'chop'
  | 'mine'
  | 'fish'
  | 'sow'
  | 'harvest'
  | 'haul'
  | 'supply'
  | 'build'
  | 'craft'
  | 'equip'
  | 'eat'
  | 'sleep'
  | 'guard'
  | 'wander'
  | 'move'
  | 'chat'
  | 'chatwait'
  | 'flee'
  | 'hunt'
  | 'garrison'
  | 'patrol'
  | 'meditate';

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
  /** Supply: tipo de material. Craft: id da receita fica em `recipe`. */
  itemType: ItemType | null;
  recipe: string | null;
  /** Chat/chatwait: id do parceiro. Craft: id da produção (bill). */
  aux: number;
  claims: string[];
  version: number;
  /** Veio de uma ordem direta do jogador: nunca é trocada por prioridade. */
  manual?: boolean;
}

export interface Item {
  type: ItemType;
  x: number;
  y: number;
  count: number;
  /** Durabilidade restante (somente equipamentos). */
  dur?: number;
}

export interface Gear {
  type: ItemType;
  dur: number;
}

export interface Blueprint {
  /** Orientação (1 = girada). */
  rot?: number;
  /** Id da estrutura; ids a partir de FLOOR_BASE são pisos. */
  kind: number;
  /** Trabalho de construção restante. */
  work: number;
  total: number;
  need: Partial<Record<ItemType, number>>;
  have: Partial<Record<ItemType, number>>;
  /** Materiais já nas mãos de colonos a caminho. */
  incoming: Partial<Record<ItemType, number>>;
}

export interface Bill {
  id: number;
  recipe: string;
  /** count: fazer N; until: manter N em estoque; forever: sempre. */
  mode: 'count' | 'until' | 'forever';
  amount: number;
  done: number;
  paused: boolean;
}

/** Ordens diretas do jogador para um colono. */
export type Command =
  | { k: 'move'; x: number; y: number }
  | { k: 'tile'; job: 'chop' | 'mine' | 'fish' | 'sow' | 'harvest' | 'build'; idx: number }
  | { k: 'haul'; idx: number; dest?: number }
  | { k: 'supply'; bp: number }
  | { k: 'craft'; station: number }
  | { k: 'equip'; idx: number }
  | { k: 'use'; idx: number }
  | { k: 'sleep'; idx: number };

/** Postura do esquadrão em alerta: segura o ponto, defende a área ou persegue qualquer invasor. */
export type Stance = 'hold' | 'defend' | 'charge';

import type { Archetype, Element, MinionKind, StatusKind } from '../data/spells';
export type { Archetype, Element, MinionKind, StatusKind };

/** Efeito temporário (gelo, queimadura, bênção...) em colono, inimigo ou aliado. */
export interface Status {
  kind: StatusKind;
  until: number;
  power: number;
}

export interface MageData {
  affinity: Element;
  archetype: Archetype;
  /** Papel em combate: ataque (retaguarda) ou suporte/cura (meio da formação). */
  role: 'attack' | 'support';
  mana: number;
  maxMana: number;
  /** Magias conhecidas (ids de data/spells). */
  spells: string[];
  /** Tick em que cada magia fica pronta de novo. */
  cd: Record<string, number>;
  /** Tick do último lançamento (animação). */
  lastCast: number;
  /** Está meditando para recuperar mana. */
  meditating: boolean;
  level: number;
}

/** Forma assumida por um metamorfo: usa a vida e os golpes da criatura. */
export interface ShapeForm {
  kind: string;
  hp: number;
  maxHp: number;
  until: number;
}

/** Quem pode descer à mina: ninguém, só expedições militares, mineradores (e militares) ou todos. */
export type MineAccess = 'closed' | 'military' | 'miners' | 'open';

export interface Squad {
  /** Alerta: soldados vão ao ponto/postos e lutam. Desligado, eles vivem normalmente. */
  drafted: boolean;
  rally: { x: number; y: number } | null;
  version: number;
  stance: Stance;
  /** Pontos da ronda (vazio = usa torres, postos e portões; sem eles, rodeia a colônia). */
  patrol: Array<{ x: number; y: number }>;
  /** Soldados ociosos patrulham. */
  patrolOn: boolean;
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
  /** Velocidade do passo atual (afeta quanto t avança por tick). */
  stepSpeed: number;
  /** 1 = olhando para a direita, -1 = esquerda. */
  facing: 1 | -1;
  path: number[];
  hunger: number;
  energy: number;
  hp: number;
  mood: number;
  /** Cama própria (índice do tile) ou -1. */
  bed: number;
  squad: boolean;
  task: Task | null;
  carrying: { type: ItemType; count: number; dur?: number } | null;
  equip: Partial<Record<GearSlot, Gear>>;
  skills: Record<Skill, number>;
  /** Prioridade por tipo de trabalho: 0 desligado, 1 alta, 2 média, 3 baixa. */
  work: Record<WorkType, number>;
  /** Se definido, só faz este tipo de trabalho. */
  focus: WorkType | null;
  cmds: Command[];
  bubble: { text: string; until: number } | null;
  buffs: Array<{ label: string; mood: number; until: number }>;
  moodReasons: Array<[string, number]>;
  ambience: number;
  cd: number;
  idle: number;
  sleeping: boolean;
  fighting: boolean;
  flash: number;
  lastChat: number;
  /** Falhas seguidas ao procurar caminho para passear (recuo exponencial). */
  wanderFail?: number;
  equipCheck: number;
  /** Escolha do jogador para o slot do corpo: armadura, bolsa ou automático (soldados armadura, carregadores bolsa). */
  bodyPref: 'auto' | 'bag' | 'armor';
  /** Próxima vez em que pode abastecer o baú do próprio quarto. */
  stashAt: number;
  /** Posto (torre ou posto avançado) atribuído; -1 = nenhum. */
  post: number;
  /** O posto foi escolhido pelo jogo (só vale em alerta), não pelo jogador. */
  autoPost: boolean;
  /** Torre em que está guarnecendo (tile), ou -1. */
  inTower: number;
  /** Formação (esquadrão em marcha ou defesa) a que pertence, ou -1. */
  formation: number;
  /** Dados de mago (null = não é mago). */
  magic: MageData | null;
  /** Forma de criatura (metamorfo) ou null. */
  form: ShapeForm | null;
  status: Status[];
  /** Próximo ponto da ronda. */
  patrolIdx: number;
  social: number;
  groundSleep: number;
  bedBonus: number;
  hair: number;
  cloth: number;
}

/** Estado de uma invasão: aviso prévio (batedores) e ataque em andamento. */
export interface RaidAlert {
  phase: 'warning' | 'active';
  /** Borda de onde vem: 0 oeste, 1 leste, 2 norte, 3 sul. */
  side: 0 | 1 | 2 | 3;
  size: number;
  /** Tick em que o ataque começa (aviso) ou começou (ativo). */
  at: number;
  /** Invasão enviada por uma aldeia (id): cerco no aviso, ataque depois. */
  village?: number;
}

/** Último aviso importante, para o HUD (faixa, som, vinheta). */
export interface AlertMsg {
  tick: number;
  kind: 'warn' | 'raid' | 'clear' | 'info' | 'visitor';
  text: string;
}

/** Viajante que pede para entrar na colônia. */
export interface Offer {
  id: number;
  name: string;
  role: Role;
  until: number;
  kind: 'wanderer' | 'refugee' | 'recruit';
  /** Aldeia de origem (id), se veio de uma. */
  village?: number;
}

/** Criatura aliada invocada (esqueleto, lobo, espírito, golem): luta pelo dono por um tempo. */
export interface Minion {
  id: number;
  kind: MinionKind;
  owner: number;
  element: Element;
  x: number;
  y: number;
  fx: number;
  fy: number;
  t: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  cd: number;
  flash: number;
  until: number;
  status: Status[];
  /** Serviço de base em andamento (carregar, levar material, colher, cortar). */
  job?: MinionJob;
  /** Item nas mãos (devolvido ao chão se a criatura sumir). */
  carry?: { type: ItemType; count: number; dur?: number };
}

export interface MinionJob {
  kind: 'haul' | 'supply' | 'harvest' | 'chop';
  /** Haul/supply: 0 indo buscar, 1 indo entregar. Colheita/corte: 0 indo, 1 trabalhando. */
  phase: 0 | 1;
  /** Tile do item (haul/supply) ou do alvo (colheita/corte). */
  target: number;
  /** Haul: tile de destino. Supply: tile da obra. */
  dest: number;
  type?: ItemType;
  /** Trabalho restante (colheita/corte) em ticks. */
  work: number;
  path: number[];
  claims: string[];
}

export type Weather = 'clear' | 'rain' | 'snow';

export type AnimalKind = 'rabbit' | 'deer' | 'boar';

/** Animal selvagem: pode ser marcado para caça (carne e couro). */
export interface Animal {
  id: number;
  kind: AnimalKind;
  x: number;
  y: number;
  fx: number;
  fy: number;
  t: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  cd: number;
  flash: number;
  marked: boolean;
  /** Passos de fuga que ainda aguenta antes de se cansar. */
  panic: number;
  /** Ticks parado, exausto. */
  rest: number;
  home: number;
}

export type EnemyKind = 'raider' | 'archer' | 'brute' | 'spider' | 'bat' | 'goblin' | 'golem';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  fx: number;
  fy: number;
  t: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  path: number[];
  cd: number;
  repath: number;
  flash: number;
  /** Quantas tentativas seguidas de caminho falharam. */
  stuck: number;
  /** Monstro do subsolo: não sai da caverna e só ataca quem chega perto. */
  cave: boolean;
  /** Tile de origem (monstros voltam para perto dele). */
  home: number;
  status: Status[];
  /** Multiplicador de dano (invasores ficam mais fortes com o tempo). */
  pow?: number;
  /** Soldado de uma aldeia (id). */
  village?: number;
  /** Bandido de um covil (id do ponto de interesse). */
  poi?: number;
  /** Cerco: fica parado neste ponto até o prazo. */
  hold?: { x: number; y: number; until: number };
}

export interface GameEvent {
  tick: number;
  text: string;
  kind: 'info' | 'good' | 'bad';
}

/** Eventos visuais emitidos pela simulação e consumidos pelo renderer. */
export type FxEvent =
  | { k: 'hit'; x: number; y: number; mat: 'wood' | 'stone' | 'plant' | 'build' | 'smelt' | 'water' }
  | { k: 'break'; x: number; y: number; mat: 'wood' | 'stone'; dir: number; variant?: number }
  | { k: 'gain'; x: number; y: number; text: string; color: string }
  | { k: 'deliver'; x: number; y: number }
  | { k: 'built'; x: number; y: number }
  | { k: 'damage'; x: number; y: number; amount: number; foe: boolean }
  | { k: 'death'; x: number; y: number; foe: boolean }
  | { k: 'shot'; x: number; y: number; tx: number; ty: number }
  | { k: 'spell'; x: number; y: number; tx: number; ty: number; el: string; kind: 'bolt' | 'aoe' | 'heal' | 'buff' | 'summon' | 'raise' | 'shift'; r?: number }
  | { k: 'crash'; x: number; y: number };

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

/** Opções de jogabilidade (salvas com o jogo). */
export interface GameOptions {
  /** Frequência das invasões: off = desligadas. */
  raids: 'off' | 'rare' | 'normal' | 'often';
  /** Velocidade com que fome e cansaço aumentam (1 = normal). */
  needs: number;
  /** Velocidade de crescimento das plantações (1 = normal). */
  crops: number;
  /** Limite de colonos (4..30). */
  maxColonists: number;
  /** Convoca os soldados sozinho quando a invasão começa. */
  autoDraft: boolean;
  /** Viajantes entram direto quando há cama livre. */
  autoAccept: boolean;
  /** Pausa o jogo quando a invasão começa (em vez de só voltar para 1x). */
  pauseOnRaid: boolean;
  /** Hostilidade das aldeias: pacíficas (nunca cercam), normais ou belicosas (cercam mais). */
  villages: 'peaceful' | 'normal' | 'hostile';
}

export const DEFAULT_OPTIONS: GameOptions = { raids: 'normal', needs: 1, crops: 1, maxColonists: 12, autoDraft: true, autoAccept: true, pauseOnRaid: false, villages: 'normal' };

export interface Snapshot {
  v: 6;
  seed: number;
  tick: number;
  speed: number;
  rng: number;
  world: {
    tiles: Uint8Array;
    trees: Uint8Array;
    ore: Uint8Array;
    structure: Uint8Array;
    floor: Uint8Array;
    designation: Uint8Array;
    zone: Uint8Array;
    zoneCrop: Uint8Array;
    crop: Uint8Array;
    growth: Uint16Array;
    anchor?: Int32Array;
    rot?: Uint8Array;
  };
  items: Item[];
  blueprints: Array<[number, Blueprint]>;
  bills: Array<[number, Bill[]]>;
  structHp: Array<[number, number]>;
  beds: Array<[number, number]>;
  chests: Array<[number, Item[]]>;
  animals: Animal[];
  weather: Weather;
  raid: RaidAlert | null;
  autoDrafted: boolean;
  options?: GameOptions;
  /** Aldeias vizinhas, o mapa de donos dos tiles e o estado do sorteio delas. */
  villages?: Village[];
  gold?: number;
  ledger?: LedgerEntry[];
  letters?: Letter[];
  grudges?: Array<{ village: number; at: number; power: number }>;
  pois?: Poi[];
  villageAt?: Uint8Array;
  vrng?: number;
  mineAccess?: MineAccess;
  offers: Offer[];
  recruitQueue: Array<{ at: number; role: Role }>;
  recruitCd: number;
  chestPreset: Array<[number, number]>;
  mineBuilt: boolean;
  workDone: Array<[number, number]>;
  colonists: Colonist[];
  enemies: Enemy[];
  events: GameEvent[];
  stats: Stats;
  squad: Squad;
  mission: { level: number; target: number };
  nextRaid: number;
  nextId: number;
  nextBill: number;
  gameOver: boolean;
}

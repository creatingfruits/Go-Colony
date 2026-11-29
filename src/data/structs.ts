import type { ItemType } from './items';

export type StructCat = 'wall' | 'furniture' | 'station' | 'deco' | 'mine' | 'defense';

export interface Buildable {
  id: number;
  key: string;
  name: string;
  cat: StructCat | 'floor';
  cost: Partial<Record<ItemType, number>>;
  work: number;
  /** Bloqueia o movimento. */
  blocks: boolean;
  hp: number;
  /** Raio de luz em tiles (noite). */
  light?: number;
  /** Cama: multiplicador de descanso. */
  comfort?: number;
  beauty?: number;
  /** Bancada: trabalha-se a partir de um tile vizinho. */
  station?: boolean;
  /** Fogueira esquenta quem está perto. */
  warm?: boolean;
  /** Piso: multiplicador de velocidade. */
  speed?: number;
  /** Não aparece nos menus de construção. */
  hidden?: boolean;
  /** Tiles ocupados [largura, altura]; o tile de referência é o canto superior esquerdo. */
  size?: [number, number];
  /** Cores do desenho. */
  c1: string;
  c2: string;
  /** Emblema do desenho. */
  emblem?: string;
}

const b = (def: Omit<Buildable, 'hp' | 'blocks'> & { hp?: number; blocks?: boolean }): Buildable => ({
  hp: 40,
  blocks: true,
  ...def,
});

export const STRUCTS: Record<number, Buildable> = {};
const add = (def: Buildable) => {
  STRUCTS[def.id] = def;
};

// Paredes e aberturas
add(b({ id: 1, key: 'wall_wood', name: 'Parede de madeira', cat: 'wall', cost: { wood: 3 }, work: 20, hp: 40, c1: '#a8743c', c2: '#7a5128' }));
add(b({ id: 2, key: 'wall_stone', name: 'Parede de pedra', cat: 'wall', cost: { stone: 2 }, work: 25, hp: 120, c1: '#8a8f98', c2: '#5b5f66' }));
add(b({ id: 3, key: 'wall_brick', name: 'Parede de tijolo', cat: 'wall', cost: { brick: 2 }, work: 30, hp: 200, c1: '#b8553a', c2: '#7a3322' }));
add(b({ id: 4, key: 'wall_iron', name: 'Parede de ferro', cat: 'wall', cost: { ingot: 2 }, work: 40, hp: 400, c1: '#aab4bf', c2: '#6b7480' }));
add(b({ id: 5, key: 'fence', name: 'Cerca', cat: 'wall', cost: { wood: 1 }, work: 8, hp: 25, c1: '#a8743c', c2: '#7a5128' }));
add(b({ id: 6, key: 'window', name: 'Janela', cat: 'wall', cost: { brick: 1, wood: 1 }, work: 25, hp: 80, beauty: 1, c1: '#b8553a', c2: '#9ad0ff' }));
add(b({ id: 7, key: 'door_wood', name: 'Porta de madeira', cat: 'wall', cost: { wood: 2 }, work: 20, hp: 50, blocks: false, c1: '#8a5a2c', c2: '#5a3a1c' }));
add(b({ id: 8, key: 'door_iron', name: 'Porta de ferro', cat: 'wall', cost: { ingot: 1, wood: 1 }, work: 30, hp: 160, blocks: false, c1: '#aab4bf', c2: '#6b7480' }));

// Móveis e decoração
add(b({ id: 20, key: 'bed_hay', name: 'Cama de palha', cat: 'furniture', cost: { wood: 2 }, work: 15, blocks: false, comfort: 0.65, c1: '#d8c060', c2: '#a89030' }));
add(b({ id: 21, key: 'bed_wood', name: 'Cama de madeira', cat: 'furniture', cost: { wood: 5 }, work: 30, blocks: false, comfort: 1.0, c1: '#9c3f3f', c2: '#a8743c' }));
add(b({ id: 22, key: 'bed_comfy', name: 'Cama confortável', cat: 'furniture', cost: { plank: 3, cloth: 3 }, work: 45, blocks: false, comfort: 1.4, beauty: 1, c1: '#4a6fb0', c2: '#a8743c' }));
add(b({ id: 23, key: 'table', name: 'Mesa', cat: 'furniture', cost: { plank: 4 }, work: 25, hp: 30, beauty: 1, c1: '#a8743c', c2: '#7a5128' }));
add(b({ id: 24, key: 'chair', name: 'Cadeira', cat: 'furniture', cost: { plank: 2 }, work: 15, blocks: false, beauty: 1, c1: '#a8743c', c2: '#7a5128' }));
add(b({ id: 25, key: 'chest', name: 'Baú', cat: 'furniture', cost: { plank: 5 }, work: 30, hp: 40, blocks: false, beauty: 1, c1: '#8a5a2c', c2: '#d8b84a' }));
add(b({ id: 26, key: 'torch', name: 'Tocha', cat: 'deco', cost: { wood: 1, coal: 1 }, work: 8, blocks: false, light: 5, c1: '#a8743c', c2: '#ff9a2e' }));
add(b({ id: 27, key: 'statue', name: 'Estátua', cat: 'deco', cost: { stone: 8 }, work: 60, hp: 100, beauty: 5, c1: '#aab0b8', c2: '#6b7480' }));
add(b({ id: 28, key: 'flowerpot', name: 'Vaso de flores', cat: 'deco', cost: { wood: 1, herb: 1 }, work: 10, blocks: false, beauty: 2, c1: '#b8553a', c2: '#e56b9a' }));
add(b({ id: 29, key: 'rug', name: 'Tapete', cat: 'deco', cost: { cloth: 2 }, work: 12, blocks: false, beauty: 2, c1: '#b04fa8', c2: '#e8c060' }));

add(b({ id: 30, key: 'crystal_statue', name: 'Estátua de cristal', cat: 'deco', cost: { stone: 4, gem: 2 }, work: 70, hp: 100, beauty: 8, light: 3, c1: '#7ad8ff', c2: '#3a8ac8' }));
add(b({ id: 31, key: 'lantern', name: 'Lanterna de cristal', cat: 'deco', cost: { plank: 1, gem: 1 }, work: 20, blocks: false, beauty: 3, light: 7, c1: '#7ad8ff', c2: '#a8743c' }));

add(b({ id: 32, key: 'bookshelf', name: 'Estante de livros', cat: 'furniture', cost: { plank: 6 }, work: 35, hp: 40, beauty: 3, c1: '#8a5a2c', c2: '#c04a4a' }));
add(b({ id: 33, key: 'fountain', name: 'Fonte', cat: 'deco', cost: { stone: 14 }, work: 80, hp: 80, beauty: 7, c1: '#8e939c', c2: '#6fb7ff' }));
add(b({ id: 34, key: 'scarecrow', name: 'Espantalho', cat: 'deco', cost: { wood: 3, cloth: 1 }, work: 14, blocks: false, beauty: 1, c1: '#c8a050', c2: '#c04a4a' }));
add(b({ id: 35, key: 'lamp_post', name: 'Poste de luz', cat: 'deco', cost: { plank: 1, coal: 1, ingot: 1 }, work: 25, blocks: false, beauty: 2, light: 7, c1: '#3a3a44', c2: '#ffd070' }));
add(b({ id: 36, key: 'banner', name: 'Estandarte', cat: 'deco', cost: { cloth: 2, plank: 1 }, work: 15, blocks: false, beauty: 3, c1: '#b03a3a', c2: '#e8c060' }));

// Defesa: inspirada em castelos (muralhas, portões, torres, balistas)
add(b({ id: 70, key: 'palisade', name: 'Paliçada', cat: 'defense', cost: { wood: 2 }, work: 14, hp: 70, c1: '#a8743c', c2: '#7a5128' }));
add(b({ id: 71, key: 'battlement', name: 'Muralha ameada', cat: 'defense', cost: { stone: 4 }, work: 40, hp: 300, c1: '#8e939c', c2: '#5b5f66' }));
add(b({ id: 72, key: 'gate_wood', name: 'Portão de madeira', cat: 'defense', cost: { plank: 4, wood: 2 }, work: 35, hp: 220, c1: '#8a5a2c', c2: '#5a3a1c' }));
add(b({ id: 73, key: 'gate_iron', name: 'Portão de ferro', cat: 'defense', cost: { ingot: 4, plank: 2 }, work: 55, hp: 560, c1: '#aab4bf', c2: '#4a5058' }));
add(b({ id: 74, key: 'tower', name: 'Torre de vigia', cat: 'defense', cost: { stone: 16, plank: 6 }, work: 90, hp: 480, light: 5, c1: '#8e939c', c2: '#a8743c' }));
add(b({ id: 75, key: 'guard_post', name: 'Posto avançado', cat: 'defense', cost: { plank: 6, stone: 4 }, work: 40, blocks: false, hp: 120, light: 6, beauty: 1, c1: '#a8743c', c2: '#c04a4a' }));
add(b({ id: 76, key: 'spikes', name: 'Espinhos', cat: 'defense', cost: { wood: 3, stone: 1 }, work: 12, blocks: false, hp: 70, c1: '#7a5128', c2: '#c8ccd2' }));
add(b({ id: 77, key: 'ballista', name: 'Balista', cat: 'defense', cost: { plank: 8, ingot: 3, cord: 4 }, work: 90, hp: 150, c1: '#a8743c', c2: '#aab4bf' }));

add(b({ id: 78, key: 'recruit_board', name: 'Quadro de recrutamento', cat: 'furniture', cost: { plank: 6, cloth: 2 }, work: 40, hp: 40, blocks: false, beauty: 1, c1: '#8a5a2c', c2: '#e8d8a8' }));

// Mina: a entrada leva ao subsolo; a escada é criada junto com o mapa.
add(b({ id: 60, key: 'mine_entrance', name: 'Entrada da mina', cat: 'mine', cost: { wood: 20, stone: 20 }, work: 140, blocks: false, hp: 300, light: 4, c1: '#5b5f66', c2: '#a8743c' }));
add(b({ id: 61, key: 'stairs', name: 'Escada para a superfície', cat: 'mine', cost: {}, work: 1, blocks: false, hp: 9999, light: 4, hidden: true, c1: '#8a8f98', c2: '#5b5f66' }));

// Bancadas (cada uma permite criar itens relacionados)
const st = (id: number, key: string, name: string, cost: Buildable['cost'], work: number, c1: string, c2: string, emblem: string, extra: Partial<Buildable> = {}) =>
  add(b({ id, key, name, cat: 'station', cost, work, station: true, c1, c2, emblem, hp: 60, ...extra }));
st(40, 'campfire', 'Fogueira', { wood: 5, stone: 2 }, 20, '#8a8f98', '#ff9a2e', 'fire', { light: 4, warm: true, hp: 30 });
st(41, 'workbench', 'Bancada de trabalho', { wood: 8 }, 35, '#a8743c', '#7a5128', 'tools');
st(42, 'sawmill', 'Serraria', { wood: 10, stone: 4 }, 45, '#a8743c', '#aab4bf', 'saw');
st(43, 'furnace', 'Fornalha', { stone: 12 }, 50, '#8a8f98', '#ff9a2e', 'fire', { light: 3 });
st(44, 'smithy', 'Forja', { stone: 8, ingot: 4 }, 60, '#5b5f66', '#aab4bf', 'anvil', { light: 2 });
st(45, 'kitchen', 'Cozinha', { plank: 4, stone: 6 }, 45, '#c8b89a', '#d8402e', 'pot', { light: 2 });
st(46, 'mill', 'Moinho', { wood: 10, stone: 6 }, 45, '#a8743c', '#f4f1e6', 'mill');
st(47, 'loom', 'Tear', { wood: 10 }, 40, '#a8743c', '#6a8ee8', 'loom');
st(48, 'tannery', 'Curtume', { wood: 6, stone: 4 }, 40, '#8a5a2c', '#c89a5a', 'hide');
st(49, 'masonry', 'Bancada de pedreiro', { stone: 10, wood: 4 }, 40, '#8a8f98', '#b8553a', 'brick');
st(50, 'brewery', 'Cervejaria', { plank: 5, stone: 4 }, 50, '#8a5a2c', '#e8b030', 'beer');
st(52, 'arcane_table', 'Mesa arcana', { plank: 6, stone: 4, gem: 2 }, 60, '#5a3a7a', '#b070ff', 'arcane', { light: 3 });
st(51, 'medbench', 'Enfermaria', { plank: 4, wood: 2 }, 40, '#e8e8e8', '#d8402e', 'cross');

export const FLOORS: Record<number, Buildable> = {
  1: b({ id: 1, key: 'floor_wood', name: 'Piso de madeira', cat: 'floor', cost: { plank: 1 }, work: 6, blocks: false, speed: 1.1, beauty: 1, c1: '#b88a4c', c2: '#8a5a2c' }),
  2: b({ id: 2, key: 'floor_stone', name: 'Piso de pedra', cat: 'floor', cost: { stone: 1 }, work: 6, blocks: false, speed: 1.12, c1: '#9a9fa8', c2: '#6b7078' }),
  3: b({ id: 3, key: 'floor_brick', name: 'Piso de tijolo', cat: 'floor', cost: { brick: 1 }, work: 7, blocks: false, speed: 1.15, beauty: 2, c1: '#b8553a', c2: '#8a3a28' }),
};

/** Blueprints de piso usam ids a partir de 100. */
export const FLOOR_BASE = 100;
export const buildable = (kind: number): Buildable => (kind >= FLOOR_BASE ? FLOORS[kind - FLOOR_BASE] : STRUCTS[kind]);

/** Tabela rápida: este id de estrutura bloqueia o movimento? */
export const BLOCKS = new Uint8Array(256);
/** Este id é uma parede/obstáculo que invasores podem destruir? */
export const BREAKABLE = new Uint8Array(256);
for (const s of Object.values(STRUCTS)) {
  BLOCKS[s.id] = s.blocks ? 1 : 0;
  BREAKABLE[s.id] = s.cat === 'wall' || s.cat === 'station' || s.cat === 'furniture' || (s.cat === 'defense' && s.blocks) ? 1 : 0;
}
// Portas e portões: bloqueiam invasores (que precisam quebrá-los), mas colonos passam.
export const GATES = new Uint8Array(256);
for (const id of [7, 8, 72, 73]) {
  GATES[id] = 1;
  BLOCKS[id] = 1;
  BREAKABLE[id] = 1;
}
export const TOWER_ID = 74;
export const BOARD_ID = 78;
export const POST_ID = 75;
export const SPIKES_ID = 76;
export const BALLISTA_ID = 77;

/** Móveis e bancadas ocupam mais de um tile. */
const SIZES: Record<string, [number, number]> = {
  bed_hay: [1, 2],
  bed_wood: [1, 2],
  bed_comfy: [1, 2],
  table: [2, 1],
  bookshelf: [2, 1],
  fountain: [2, 2],
  workbench: [2, 1],
  sawmill: [2, 1],
  smithy: [2, 1],
  kitchen: [2, 1],
  mill: [2, 2],
  loom: [2, 1],
  tannery: [2, 1],
  masonry: [2, 1],
  brewery: [2, 1],
  medbench: [2, 1],
  arcane_table: [2, 1],
};
for (const s of Object.values(STRUCTS)) if (SIZES[s.key]) s.size = SIZES[s.key];
/** Largura e altura (em tiles) de uma estrutura ou piso. */
export const sizeOf = (kind: number): [number, number] => (kind >= FLOOR_BASE ? [1, 1] : STRUCTS[kind]?.size ?? [1, 1]);
/** Tamanho com a orientação: girado (1), largura e altura trocam. */
export const sizeRot = (kind: number, rot: number): [number, number] => {
  const [w, h] = sizeOf(kind);
  return rot ? [h, w] : [w, h];
};
/** Só peças não quadradas têm o que girar. */
export const canRotate = (kind: number): boolean => {
  const [w, h] = sizeOf(kind);
  return w !== h;
};
export const CHAIR_ID = 24;

export const STRUCT_LIST: Buildable[] = Object.values(STRUCTS).filter((s) => !s.hidden);
export const MINE_ENTRANCE = 60;
export const SCARECROW_ID = 34;
export const STAIRS = 61;
export const STATION_IDS: number[] = STRUCT_LIST.filter((s) => s.station).map((s) => s.id);
export const BED_IDS: number[] = STRUCT_LIST.filter((s) => s.comfort).map((s) => s.id);
export const TABLE_ID = 23;

export const CAT_LABEL: Record<string, string> = {
  wall: 'Paredes',
  floor: 'Pisos',
  furniture: 'Móveis',
  deco: 'Decoração',
  station: 'Bancadas',
  mine: 'Mina',
  defense: 'Defesa',
};

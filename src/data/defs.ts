/** Definições do jogo em forma de dados (sem lógica). */

export type ItemType = 'wood' | 'stone' | 'ore' | 'ingot' | 'carrot' | 'potato' | 'wheat';

export const ITEM_ORDER: ItemType[] = ['wood', 'stone', 'ore', 'ingot', 'carrot', 'potato', 'wheat'];

export const ITEM_INFO: Record<ItemType, { name: string; value: number; food: number }> = {
  wood: { name: 'Madeira', value: 1, food: 0 },
  stone: { name: 'Pedra', value: 1, food: 0 },
  ore: { name: 'Minério', value: 3, food: 0 },
  ingot: { name: 'Lingote de ferro', value: 10, food: 0 },
  carrot: { name: 'Cenoura', value: 2, food: 30 },
  potato: { name: 'Batata', value: 2, food: 40 },
  wheat: { name: 'Trigo', value: 2, food: 25 },
};

export const STACK_MAX = 20;

/** Culturas: o índice é o valor guardado nos arrays do mundo (0 = nenhuma). */
export const CROPS: Record<number, { item: ItemType; name: string; grow: number; yield: number }> = {
  1: { item: 'carrot', name: 'Cenoura', grow: 900, yield: 3 },
  2: { item: 'potato', name: 'Batata', grow: 1200, yield: 4 },
  3: { item: 'wheat', name: 'Trigo', grow: 1500, yield: 3 },
};

export const Struct = { None: 0, Wall: 1, Bed: 2, Furnace: 3 } as const;

export const STRUCTS: Record<number, { name: string; cost: Partial<Record<ItemType, number>>; work: number }> = {
  1: { name: 'Parede', cost: { stone: 1 }, work: 20 },
  2: { name: 'Cama', cost: { wood: 4 }, work: 40 },
  3: { name: 'Fornalha', cost: { stone: 8 }, work: 60 },
};

export type Role = 'farmer' | 'woodcutter' | 'miner' | 'builder' | 'hauler';
export const ROLES: Role[] = ['farmer', 'woodcutter', 'miner', 'builder', 'hauler'];
export const ROLE_NAME: Record<Role, string> = {
  farmer: 'Fazendeiro',
  woodcutter: 'Lenhador',
  miner: 'Minerador',
  builder: 'Construtor',
  hauler: 'Carregador',
};

export type WorkKind = 'harvest' | 'sow' | 'haul' | 'build' | 'chop' | 'mine' | 'smelt';

/** Ordem em que cada profissão procura trabalho. */
export const ROLE_PRIORITY: Record<Role, WorkKind[]> = {
  farmer: ['harvest', 'sow', 'haul', 'build', 'chop', 'mine', 'smelt'],
  woodcutter: ['chop', 'haul', 'build', 'harvest', 'sow', 'mine', 'smelt'],
  miner: ['mine', 'haul', 'smelt', 'build', 'chop', 'harvest', 'sow'],
  builder: ['build', 'smelt', 'haul', 'chop', 'mine', 'harvest', 'sow'],
  hauler: ['haul', 'harvest', 'sow', 'build', 'chop', 'mine', 'smelt'],
};

export const SEASONS = ['Primavera', 'Verão', 'Outono', 'Inverno'];
export const STATUS_NAMES = ['Posto Avançado', 'Vilarejo', 'Vila', 'Cidade', 'Metrópole'];
export const COLONIST_NAMES = [
  'Aldric', 'Brenna', 'Cael', 'Dara', 'Edda', 'Fenn', 'Gwen', 'Hob', 'Isolde', 'Joren', 'Kira', 'Lorcan',
];

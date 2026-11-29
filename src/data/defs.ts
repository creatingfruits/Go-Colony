/** Definições do jogo em forma de dados (sem lógica): funções, habilidades, nomes. */

export * from './items';
export * from './crops';
export * from './structs';
export * from './recipes';

export type Skill = 'wood' | 'mine' | 'fish' | 'farm' | 'carry' | 'build' | 'craft' | 'smith' | 'cook' | 'combat' | 'magic';
export const SKILLS: Skill[] = ['wood', 'mine', 'fish', 'farm', 'carry', 'build', 'craft', 'smith', 'cook', 'combat', 'magic'];
export const SKILL_NAME: Record<Skill, string> = {
  wood: 'Lenha',
  mine: 'Mineração',
  fish: 'Pesca',
  farm: 'Cultivo',
  carry: 'Organização',
  build: 'Construção',
  craft: 'Artesanato',
  smith: 'Ferraria',
  cook: 'Culinária',
  combat: 'Combate',
  magic: 'Magia',
};

/** Tipos de trabalho que podem ser ligados/desligados e priorizados por colono. */
export type WorkType = 'chop' | 'mine' | 'fish' | 'farm' | 'haul' | 'build' | 'craft' | 'smith' | 'cook';
export const WORK_TYPES: WorkType[] = ['chop', 'mine', 'fish', 'farm', 'haul', 'build', 'craft', 'smith', 'cook'];
export const WORK_NAME: Record<WorkType, string> = {
  chop: 'Lenhador',
  mine: 'Mineração',
  fish: 'Pesca e caça',
  farm: 'Fazenda',
  haul: 'Transporte',
  build: 'Construção',
  craft: 'Artesanato',
  smith: 'Ferraria',
  cook: 'Cozinha',
};
export const WORK_ICON: Record<WorkType, string> = {
  chop: '🪓',
  mine: '⛏️',
  fish: '🎣',
  farm: '🌾',
  haul: '📦',
  build: '🔨',
  craft: '🧵',
  smith: '⚒️',
  cook: '🍳',
};
export const WORK_SKILL: Record<WorkType, Skill> = {
  chop: 'wood',
  mine: 'mine',
  fish: 'fish',
  farm: 'farm',
  haul: 'carry',
  build: 'build',
  craft: 'craft',
  smith: 'smith',
  cook: 'cook',
};

/** Qual tipo de trabalho usa cada bancada. */
export const STATION_WORK: Record<number, WorkType> = {
  40: 'cook',
  41: 'craft',
  42: 'craft',
  43: 'smith',
  44: 'smith',
  45: 'cook',
  46: 'cook',
  47: 'craft',
  48: 'craft',
  49: 'craft',
  50: 'cook',
  51: 'craft',
  52: 'craft',
};

export type Role =
  | 'farmer'
  | 'woodcutter'
  | 'miner'
  | 'builder'
  | 'hauler'
  | 'crafter'
  | 'cook'
  | 'smith'
  | 'fisher'
  | 'soldier'
  | 'mage';
export const ROLES: Role[] = [
  'farmer',
  'woodcutter',
  'miner',
  'builder',
  'hauler',
  'crafter',
  'cook',
  'smith',
  'fisher',
  'soldier',
  'mage',
];
export const ROLE_NAME: Record<Role, string> = {
  farmer: 'Fazendeiro',
  woodcutter: 'Lenhador',
  miner: 'Minerador',
  builder: 'Construtor',
  hauler: 'Carregador',
  crafter: 'Artesão',
  cook: 'Cozinheiro',
  smith: 'Ferreiro',
  fisher: 'Pescador',
  soldier: 'Soldado',
  mage: 'Mago',
};
export const ROLE_ICON: Record<Role, string> = {
  farmer: '🌾',
  woodcutter: '🪓',
  miner: '⛏️',
  builder: '🔨',
  hauler: '📦',
  crafter: '🧵',
  cook: '🍳',
  smith: '⚒️',
  fisher: '🎣',
  soldier: '⚔️',
  mage: '🔮',
};
export const ROLE_SKILL: Record<Role, Skill> = {
  farmer: 'farm',
  woodcutter: 'wood',
  miner: 'mine',
  builder: 'build',
  hauler: 'carry',
  crafter: 'craft',
  cook: 'cook',
  smith: 'smith',
  fisher: 'fish',
  soldier: 'combat',
  mage: 'magic',
};
/** Tipo de trabalho principal e secundários de cada função. */
const ROLE_FOCUS: Record<Role, { main: WorkType[]; side: WorkType[] }> = {
  farmer: { main: ['farm'], side: ['haul', 'cook'] },
  woodcutter: { main: ['chop'], side: ['haul', 'build'] },
  miner: { main: ['mine'], side: ['haul', 'smith'] },
  builder: { main: ['build'], side: ['haul', 'craft'] },
  hauler: { main: ['haul'], side: ['build', 'farm'] },
  crafter: { main: ['craft'], side: ['haul', 'build'] },
  cook: { main: ['cook'], side: ['farm', 'fish', 'haul'] },
  smith: { main: ['smith'], side: ['mine', 'haul'] },
  fisher: { main: ['fish'], side: ['cook', 'haul'] },
  soldier: { main: [], side: ['haul'] },
  mage: { main: [], side: ['craft', 'haul'] },
};

/** Prioridades por tipo de trabalho (0 desligado, 1 alta, 2 média, 3 baixa). */
export function rolePreset(role: Role, only = false): Record<WorkType, number> {
  const f = ROLE_FOCUS[role];
  const out = {} as Record<WorkType, number>;
  for (const w of WORK_TYPES) out[w] = only ? 0 : 3;
  for (const w of f.side) out[w] = 2;
  for (const w of f.main) out[w] = 1;
  if (only && f.main.length === 0) out.haul = 3;
  return out;
}

export const SEASONS = ['Primavera', 'Verão', 'Outono', 'Inverno'];
export const STATUS_NAMES = ['Posto Avançado', 'Vilarejo', 'Vila', 'Cidade', 'Metrópole'];
export const COLONIST_NAMES = [
  'Aldric', 'Brenna', 'Cael', 'Dara', 'Edda', 'Fenn', 'Gwen', 'Hob', 'Isolde', 'Joren', 'Kira', 'Lorcan',
  'Maren', 'Nolan', 'Orla', 'Perrin', 'Quill', 'Rowan', 'Sela', 'Torvin', 'Ulla', 'Varek', 'Wren', 'Yara',
];

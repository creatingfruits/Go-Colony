/** Itens do jogo, em forma de dados. Equipamentos têm durabilidade e não empilham. */

export type ItemType = string;
export type ItemCat =
  | 'resource'
  | 'material'
  | 'food'
  | 'drink'
  | 'medical'
  | 'ammo'
  | 'tool'
  | 'weapon'
  | 'armor'
  | 'clothes';
export type ToolKind = 'axe' | 'pickaxe' | 'hoe' | 'hammer' | 'rod';
export type GearSlot = ToolKind | 'weapon' | 'body' | 'head' | 'shield' | 'clothes';

export interface ItemDef {
  name: string;
  cat: ItemCat;
  value: number;
  /** Chave do desenho em art/sprites. */
  icon: string;
  /** Cor do material/tier. */
  color?: string;
  stack?: number;
  /** Comida: fome recuperada. */
  food?: number;
  /** Bebida: energia recuperada. */
  energy?: number;
  /** Cura em vida. */
  heal?: number;
  /** Bônus de humor ao consumir (dura `moodTicks`). */
  mood?: number;
  moodTicks?: number;
  /** Mana recuperada ao beber. */
  mana?: number;
  /** Cajado: reforça as magias e a recuperação de mana (0.15 = +15%). */
  focus?: number;
  /** Equipamento. */
  dur?: number;
  slot?: GearSlot;
  /** Ferramenta: multiplicador de velocidade. */
  power?: number;
  /** Arma. */
  dmg?: number;
  cd?: number;
  range?: number;
  ammo?: ItemType;
  /** Bolsa: itens extras carregados de uma vez e nível de Organização (transporte) exigido. Ocupa o lugar da armadura. */
  bag?: { bonus: number; level: number };
  /** Armadura: % de redução de dano; peso reduz a velocidade. */
  def?: number;
  weight?: number;
  /** Roupas: calor contra o frio e beleza. */
  warm?: number;
  beauty?: number;
}

const IRON = '#aab4bf';
const STEEL = '#6fb0e8';
const STONE = '#8a8f98';
const WOOD = '#a8743c';
const LEATHER = '#8a5a2c';

const raw = (name: string, value: number, icon: string, extra: Partial<ItemDef> = {}): ItemDef => ({
  name,
  cat: 'resource',
  value,
  icon,
  ...extra,
});
const mat = (name: string, value: number, icon: string, extra: Partial<ItemDef> = {}): ItemDef => ({
  name,
  cat: 'material',
  value,
  icon,
  ...extra,
});
const food = (name: string, value: number, icon: string, nutrition: number, extra: Partial<ItemDef> = {}): ItemDef => ({
  name,
  cat: 'food',
  value,
  icon,
  food: nutrition,
  ...extra,
});
const tool = (name: string, value: number, icon: string, slot: ToolKind, power: number, dur: number, color: string): ItemDef => ({
  name,
  cat: 'tool',
  value,
  icon,
  slot,
  power,
  dur,
  color,
  stack: 1,
});
const weapon = (
  name: string,
  value: number,
  icon: string,
  dmg: number,
  cd: number,
  dur: number,
  color: string,
  extra: Partial<ItemDef> = {},
): ItemDef => ({ name, cat: 'weapon', value, icon, slot: 'weapon', dmg, cd, dur, color, stack: 1, range: 1, ...extra });
const armor = (
  name: string,
  value: number,
  icon: string,
  slot: 'body' | 'head' | 'shield',
  def: number,
  weight: number,
  dur: number,
  color: string,
  extra: Partial<ItemDef> = {},
): ItemDef => ({ name, cat: 'armor', value, icon, slot, def, weight, dur, color, stack: 1, ...extra });
const clothes = (
  name: string,
  value: number,
  icon: string,
  slot: 'clothes' | 'head',
  warm: number,
  dur: number,
  color: string,
  extra: Partial<ItemDef> = {},
): ItemDef => ({ name, cat: 'clothes', value, icon, slot, warm, dur, color, stack: 1, ...extra });

export const ITEMS: Record<ItemType, ItemDef> = {
  // Recursos
  wood: raw('Madeira', 1, 'log'),
  stone: raw('Pedra', 1, 'rock'),
  ore: raw('Minério de ferro', 3, 'ore'),
  coal: raw('Carvão', 3, 'coal'),
  hide: raw('Couro cru', 4, 'hide'),
  gem: raw('Gema', 30, 'gem'),
  silk: raw('Seda de aranha', 6, 'silk'),
  fish: food('Peixe', 3, 'fish', 20),
  meat: food('Carne crua', 4, 'meat', 18),
  // Colheitas
  carrot: food('Cenoura', 2, 'carrot', 22),
  potato: food('Batata', 2, 'potato', 28),
  wheat: food('Trigo', 2, 'wheat', 12),
  corn: food('Milho', 2, 'corn', 20),
  tomato: food('Tomate', 2, 'tomato', 18),
  pumpkin: food('Abóbora', 3, 'pumpkin', 25),
  berry: food('Frutas silvestres', 2, 'berry', 14),
  onion: food('Cebola', 2, 'onion', 12),
  melon: food('Melão', 3, 'melon', 30),
  coffee_bean: raw('Grão de café', 3, 'bean'),
  cotton: raw('Algodão', 3, 'cotton'),
  flax: raw('Linho', 3, 'flax'),
  herb: raw('Erva medicinal', 3, 'herb'),
  // Materiais
  plank: mat('Tábua', 2, 'plank'),
  brick: mat('Tijolo', 2, 'brick'),
  charcoal: mat('Carvão vegetal', 3, 'charcoal'),
  ingot: mat('Lingote de ferro', 10, 'ingot', { color: IRON }),
  steel: mat('Lingote de aço', 22, 'ingot', { color: STEEL }),
  flour: mat('Farinha', 3, 'flour'),
  cloth: mat('Tecido', 5, 'cloth'),
  cord: mat('Corda', 3, 'cord'),
  leather: mat('Couro', 8, 'leather'),
  // Comidas e bebidas
  roast_potato: food('Batata assada', 5, 'roast', 55, { mood: 3, moodTicks: 2400 }),
  roast_corn: food('Milho assado', 5, 'roastcorn', 45, { mood: 3, moodTicks: 2400 }),
  grilled_fish: food('Peixe assado', 7, 'grillfish', 60, { mood: 4, moodTicks: 2400 }),
  bread: food('Pão', 6, 'bread', 55, { mood: 3, moodTicks: 2400 }),
  stew: food('Ensopado', 10, 'stew', 85, { mood: 8, moodTicks: 3600 }),
  soup: food('Sopa de abóbora', 8, 'soup', 70, { mood: 6, moodTicks: 3000 }),
  pie: food('Torta de abóbora', 12, 'pie', 80, { mood: 12, moodTicks: 4000 }),
  steak: food('Bife assado', 9, 'steak', 65, { mood: 5, moodTicks: 2600 }),
  jerky: food('Charque', 5, 'jerky', 45, { mood: 1, moodTicks: 1500, stack: 40 }),
  kebab: food('Espeto de carne', 11, 'kebab', 80, { mood: 9, moodTicks: 3600 }),
  coffee: {
    name: 'Café',
    cat: 'drink',
    value: 6,
    icon: 'coffee',
    energy: 35,
    food: 2,
    mood: 3,
    moodTicks: 1500,
  },
  mana_potion: { name: 'Poção de mana', cat: 'drink', value: 14, icon: 'manapotion', mana: 45, mood: 2, moodTicks: 600 },
  herbal_tea: {
    name: 'Chá de ervas',
    cat: 'drink',
    value: 7,
    icon: 'tea',
    energy: 15,
    heal: 10,
    mood: 8,
    moodTicks: 2400,
  },
  beer: {
    name: 'Cerveja',
    cat: 'drink',
    value: 8,
    icon: 'beer',
    food: 5,
    mood: 18,
    moodTicks: 3000,
  },
  bandage: { name: 'Ataduras', cat: 'medical', value: 6, icon: 'bandage', heal: 30 },
  medicine: { name: 'Remédio', cat: 'medical', value: 14, icon: 'medicine', heal: 70 },
  arrow: { name: 'Flecha', cat: 'ammo', value: 1, icon: 'arrow', stack: 40 },
  // Ferramentas
  stone_axe: tool('Machado de pedra', 8, 'axe', 'axe', 1.3, 150, STONE),
  iron_axe: tool('Machado de ferro', 30, 'axe', 'axe', 1.7, 400, IRON),
  steel_axe: tool('Machado de aço', 70, 'axe', 'axe', 2.2, 900, STEEL),
  stone_pickaxe: tool('Picareta de pedra', 8, 'pickaxe', 'pickaxe', 1.3, 150, STONE),
  iron_pickaxe: tool('Picareta de ferro', 30, 'pickaxe', 'pickaxe', 1.7, 400, IRON),
  steel_pickaxe: tool('Picareta de aço', 70, 'pickaxe', 'pickaxe', 2.2, 900, STEEL),
  wood_hoe: tool('Enxada de madeira', 5, 'hoe', 'hoe', 1.2, 150, WOOD),
  iron_hoe: tool('Enxada de ferro', 20, 'hoe', 'hoe', 1.6, 400, IRON),
  steel_hoe: tool('Enxada de aço', 50, 'hoe', 'hoe', 2.0, 900, STEEL),
  wood_hammer: tool('Martelo de madeira', 6, 'hammer', 'hammer', 1.2, 150, WOOD),
  iron_hammer: tool('Martelo de ferro', 28, 'hammer', 'hammer', 1.6, 400, IRON),
  wood_rod: tool('Vara de pescar', 5, 'rod', 'rod', 1.0, 120, WOOD),
  fine_rod: tool('Vara de pescar fina', 14, 'rod', 'rod', 1.5, 300, '#c9a35a'),
  // Armas
  club: weapon('Clava', 5, 'club', 6, 9, 80, WOOD),
  knife: weapon('Faca de pedra', 6, 'knife', 5, 6, 100, STONE),
  iron_knife: weapon('Faca de ferro', 18, 'knife', 7, 6, 250, IRON),
  spear: weapon('Lança', 10, 'spear', 8, 10, 120, WOOD, { range: 2 }),
  iron_spear: weapon('Lança de ferro', 30, 'spear', 11, 10, 300, IRON, { range: 2 }),
  sword: weapon('Espada de ferro', 45, 'sword', 12, 9, 350, IRON),
  steel_sword: weapon('Espada de aço', 100, 'sword', 16, 8, 700, STEEL),
  oak_staff: weapon('Cajado de carvalho', 18, 'staff', 3, 10, 220, WOOD, { focus: 0.15 }),
  crystal_staff: weapon('Cajado de cristal', 70, 'staff', 4, 10, 420, '#58c8f0', { focus: 0.3 }),
  arcane_staff: weapon('Cajado arcano', 160, 'staff', 5, 9, 800, '#b070ff', { focus: 0.5 }),
  bow: weapon('Arco', 14, 'bow', 7, 14, 200, WOOD, { range: 7, ammo: 'arrow' }),
  // Armaduras
  leather_cap: armor('Gorro de couro', 10, 'cap', 'head', 4, 0, 150, LEATHER),
  iron_helmet: armor('Elmo de ferro', 40, 'helmet', 'head', 12, 0.03, 400, IRON),
  steel_helmet: armor('Elmo de aço', 90, 'helmet', 'head', 18, 0.03, 800, STEEL),
  leather_armor: armor('Armadura de couro', 30, 'armor', 'body', 14, 0.02, 200, LEATHER),
  iron_armor: armor('Armadura de ferro', 90, 'armor', 'body', 32, 0.08, 500, IRON),
  leather_bag: armor('Bolsa de couro', 14, 'bag', 'body', 0, 0, 260, '#8a5a2c', { bag: { bonus: 20, level: 2 } }),
  backpack: armor('Mochila reforçada', 34, 'backpack', 'body', 0, 0, 420, '#7a5a3c', { bag: { bonus: 45, level: 4 } }),
  explorer_pack: armor('Mochila de explorador', 80, 'backpack', 'body', 0, 0, 700, '#3e6bb0', { bag: { bonus: 80, level: 6 } }),
  steel_armor: armor('Armadura de aço', 200, 'armor', 'body', 46, 0.1, 1000, STEEL),
  wood_shield: armor('Escudo de madeira', 8, 'shield', 'shield', 10, 0.01, 120, WOOD),
  iron_shield: armor('Escudo de ferro', 40, 'shield', 'shield', 18, 0.03, 350, IRON),
  steel_shield: armor('Escudo de aço', 90, 'shield', 'shield', 25, 0.04, 700, STEEL),
  // Roupas
  tunic: clothes('Túnica', 8, 'tunic', 'clothes', 10, 6000, '#c8b89a'),
  coat: clothes('Casaco de couro', 30, 'coat', 'clothes', 28, 8000, LEATHER),
  fine_clothes: clothes('Roupa fina', 40, 'fine', 'clothes', 14, 7000, '#b04fa8', { beauty: 6 }),
  wool_hat: clothes('Gorro de lã', 8, 'hat', 'head', 8, 5000, '#c04a4a'),
};

export const ITEM_ORDER: ItemType[] = Object.keys(ITEMS);

export const CAT_NAME: Record<ItemCat, string> = {
  resource: 'Recursos',
  material: 'Materiais',
  food: 'Comidas',
  drink: 'Bebidas',
  medical: 'Remédios',
  ammo: 'Munição',
  tool: 'Ferramentas',
  weapon: 'Armas',
  armor: 'Armaduras',
  clothes: 'Roupas',
};

export const CAT_ORDER: ItemCat[] = [
  'resource',
  'material',
  'food',
  'drink',
  'medical',
  'tool',
  'weapon',
  'armor',
  'clothes',
  'ammo',
];

export const itemName = (t: ItemType): string => ITEMS[t]?.name ?? t;
/** Equipamentos têm durabilidade própria e ocupam um tile cada. */
export const isGear = (t: ItemType): boolean => (ITEMS[t]?.dur ?? 0) > 0;
export const stackMax = (t: ItemType): number => (isGear(t) ? 1 : (ITEMS[t]?.stack ?? 20));

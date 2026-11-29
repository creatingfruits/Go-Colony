import type { ItemType } from './items';

/** Culturas de aldeia: cada uma constrói, produz, negocia e se comporta de um jeito. */
export type Culture = 'military' | 'trade' | 'farming' | 'arcane' | 'mining' | 'hunters';

export interface CultureDef {
  name: string;
  icon: string;
  /** Cor do estandarte e das marcas no mapa. */
  color: string;
  desc: string;
  /** Peculiaridades (aparecem na ficha da aldeia). */
  perks: string[];
  names: string[];
  /** Passos de construção em ordem: plaza, house, field, storehouse, market, tower, wall:n|s|e|w, barracks, yard, library, camp, workshop:<chave>. */
  build: string[];
  /** Material das muralhas e das casas. */
  wall: string;
  houseWall: string;
  bed: string;
  /** Cultura plantada nos campos (índice de CROPS). */
  crop: number;
  /** Produção por dia com 12 habitantes (nível 0). */
  production: Record<string, number>;
  /** O que a aldeia paga mais caro (e precisa). */
  wants: ItemType[];
  /** Multiplicador do preço que a aldeia cobra ao vender / paga ao comprar (1 = valor do item). */
  sellMult: number;
  buyMult: number;
  /** Proporção de guardas na população. */
  guardRatio: number;
  /** Força de combate por guarda. */
  martial: number;
  /** Tendência a hostilidade (0 a 1). */
  aggression: number;
  /** Tendência a ajudar sem pedir nada (0 a 1). */
  generosity: number;
  /** Velocidade de desenvolvimento (1 = ritmo do jogador). */
  growth: number;
  /** Aparência dos guardas. */
  guardRole: 'soldier' | 'mage' | 'hunter';
  /** Relação inicial com o jogador (faixa). */
  startRelation: [number, number];
  /** Afinidade com cada outra cultura (soma à relação inicial entre aldeias). */
  affinity: Partial<Record<Culture, number>>;
}

export const CULTURES: Record<Culture, CultureDef> = {
  military: {
    name: 'Militar',
    icon: '⚔️',
    color: '#b8322e',
    desc: 'Fortalezas de pedra com torres, quartéis e campos de treino. Orgulhosos e desconfiados.',
    perks: ['Muitos guardas bem armados', 'Vende armas e armaduras', 'Costuma cercar quem consideram fraco', 'Respeita colônias com soldados'],
    names: ['Forte Ferrovia', 'Muralha Rubra', 'Bastião do Corvo', 'Castelo Pedra-Negra', 'Atalaia do Norte', 'Fortaleza Aço-Frio'],
    build: ['plaza', 'tower', 'house', 'barracks', 'wall:n', 'house', 'yard', 'wall:s', 'workshop:smithy', 'tower', 'house', 'wall:e', 'wall:w', 'barracks', 'workshop:furnace', 'house', 'yard', 'tower', 'storehouse', 'workshop:masonry', 'house', 'tower', 'barracks', 'house', 'market', 'tower'],
    wall: 'battlement',
    houseWall: 'wall_stone',
    bed: 'bed_wood',
    crop: 2,
    production: { ingot: 4, sword: 0.8, iron_armor: 0.5, iron_helmet: 0.8, iron_shield: 0.6, arrow: 12, steel: 0.4, coal: 3 },
    wants: ['meat', 'bread', 'leather', 'ore', 'stew'],
    sellMult: 1.25,
    buyMult: 0.85,
    guardRatio: 0.45,
    martial: 1.35,
    aggression: 0.7,
    generosity: 0.15,
    growth: 1.0,
    guardRole: 'soldier',
    startRelation: [-35, -5],
    affinity: { military: -15, mining: 10, hunters: -5, trade: 5 },
  },
  trade: {
    name: 'Mercantil',
    icon: '💰',
    color: '#d8a62a',
    desc: 'Porto de feiras, armazéns e estandartes. Fazem negócio com todos e evitam guerra.',
    perks: ['Melhores preços de compra e venda', 'Envia caravanas com frequência', 'Poucos guardas, mas paga bem por proteção', 'Quase nunca ataca'],
    names: ['Porto Dourado', 'Feira das Três Pontes', 'Mercado do Sol', 'Entreposto Verde', 'Praça Alta', 'Cais da Moeda'],
    build: ['plaza', 'house', 'market', 'house', 'storehouse', 'market', 'house', 'workshop:loom', 'house', 'tower', 'workshop:tannery', 'house', 'wall:n', 'storehouse', 'workshop:brewery', 'house', 'wall:s', 'market', 'house', 'wall:e', 'wall:w', 'house', 'workshop:kitchen', 'tower', 'storehouse', 'house'],
    wall: 'wall_brick',
    houseWall: 'wall_brick',
    bed: 'bed_comfy',
    crop: 3,
    production: { cloth: 6, coffee: 4, beer: 4, leather: 4, cord: 4, flour: 4, tunic: 1.2 },
    wants: ['gem', 'steel', 'ingot', 'silk', 'meat'],
    sellMult: 0.95,
    buyMult: 1.15,
    guardRatio: 0.15,
    martial: 0.8,
    aggression: 0.1,
    generosity: 0.4,
    growth: 1.1,
    guardRole: 'soldier',
    startRelation: [10, 30],
    affinity: { trade: 15, farming: 10, arcane: 5, military: 0 },
  },
  farming: {
    name: 'Agrícola',
    icon: '🌾',
    color: '#6aa83a',
    desc: 'Campos, moinhos e casas simples. Pacíficos e generosos, mas pouco preparados para a guerra.',
    perks: ['Excedente de comida barata', 'Ajuda quem passa fome sem pedir nada', 'Guardas fracos', 'Quase nunca hostil'],
    names: ['Campos Dourados', 'Vila Trigal', 'Colina Fértil', 'Pomar Alegre', 'Moinho Velho', 'Vale das Hortas'],
    build: ['plaza', 'house', 'field', 'house', 'field', 'storehouse', 'house', 'field', 'workshop:mill', 'house', 'market', 'field', 'workshop:kitchen', 'house', 'tower', 'wall:n', 'wall:s', 'house', 'field', 'wall:e', 'wall:w', 'house', 'workshop:loom', 'storehouse', 'house', 'tower'],
    wall: 'palisade',
    houseWall: 'wall_wood',
    bed: 'bed_wood',
    crop: 2,
    production: { potato: 14, wheat: 10, bread: 6, carrot: 8, jerky: 3, flour: 5, onion: 4 },
    wants: ['ingot', 'iron_hoe', 'cloth', 'stone', 'ore'],
    sellMult: 0.8,
    buyMult: 1.0,
    guardRatio: 0.12,
    martial: 0.7,
    aggression: 0.08,
    generosity: 0.7,
    growth: 0.95,
    guardRole: 'soldier',
    startRelation: [15, 35],
    affinity: { farming: 15, trade: 10, hunters: 5, military: -5 },
  },
  arcane: {
    name: 'Arcana',
    icon: '🔮',
    color: '#8a5ad8',
    desc: 'Bibliotecas, mesas arcanas e cristais. Reservados e curiosos, com guardas magos.',
    perks: ['Vende poções, cajados e gemas', 'Guardas são magos (poderosos em grupo)', 'Curiosos: gostam de trocar conhecimento', 'Neutros por natureza'],
    names: ['Torre das Runas', 'Colégio Estrelado', 'Bosque Cristalino', 'Enclave Lunar', 'Sanctum Azul', 'Círculo de Éter'],
    build: ['plaza', 'house', 'library', 'house', 'workshop:arcane_table', 'field', 'house', 'library', 'tower', 'house', 'wall:n', 'workshop:medbench', 'house', 'wall:s', 'library', 'house', 'wall:e', 'wall:w', 'house', 'field', 'workshop:loom', 'tower', 'house', 'storehouse', 'library', 'house'],
    wall: 'wall_brick',
    houseWall: 'wall_brick',
    bed: 'bed_comfy',
    crop: 10,
    production: { herb: 8, mana_potion: 3, gem: 1.5, oak_staff: 0.5, crystal_staff: 0.3, medicine: 2, cloth: 2 },
    wants: ['gem', 'silk', 'ingot', 'coffee', 'cord'],
    sellMult: 1.2,
    buyMult: 0.9,
    guardRatio: 0.25,
    martial: 1.2,
    aggression: 0.3,
    generosity: 0.3,
    growth: 0.9,
    guardRole: 'mage',
    startRelation: [-5, 15],
    affinity: { arcane: 10, hunters: -10, military: -5, trade: 5 },
  },
  mining: {
    name: 'Mineradora',
    icon: '⛏️',
    color: '#7a8a9a',
    desc: 'Forjas, fornalhas e muralhas de pedra. Trabalhadores e teimosos, trocam metal por comida.',
    perks: ['Vende minério, lingotes, pedra e ferramentas', 'Paga bem por comida', 'Guardas resistentes', 'Rancorosos: perdoam devagar'],
    names: ['Pico Ferroso', 'Toca do Anão', 'Forja Funda', 'Veio Prateado', 'Rochedo Negro', 'Pedreira Alta'],
    build: ['plaza', 'house', 'workshop:furnace', 'house', 'storehouse', 'workshop:smithy', 'tower', 'house', 'workshop:masonry', 'wall:n', 'house', 'workshop:workbench', 'house', 'wall:s', 'storehouse', 'tower', 'house', 'wall:e', 'wall:w', 'workshop:sawmill', 'house', 'market', 'house', 'tower', 'house'],
    wall: 'wall_stone',
    houseWall: 'wall_stone',
    bed: 'bed_wood',
    crop: 2,
    production: { ore: 10, ingot: 5, stone: 14, coal: 6, brick: 5, iron_pickaxe: 0.6, iron_axe: 0.6, iron_hammer: 0.4 },
    wants: ['bread', 'stew', 'potato', 'beer', 'cloth', 'coffee'],
    sellMult: 1.0,
    buyMult: 1.1,
    guardRatio: 0.28,
    martial: 1.2,
    aggression: 0.4,
    generosity: 0.2,
    growth: 1.0,
    guardRole: 'soldier',
    startRelation: [-15, 10],
    affinity: { mining: 10, military: 10, farming: 5, hunters: -5 },
  },
  hunters: {
    name: 'Caçadora',
    icon: '🏹',
    color: '#a8743c',
    desc: 'Acampamentos de paliçada e tendas. Caçadores ágeis que mandam batedores e respeitam os fortes.',
    perks: ['Vende couro, carne, arcos e flechas', 'Envia batedores com frequência', 'Guardas atiram de longe', 'Desconfiam de estranhos'],
    names: ['Acampamento do Lobo', 'Clã da Presa', 'Mata Espessa', 'Toca da Raposa', 'Trilha do Cervo', 'Aldeia dos Troncos'],
    build: ['plaza', 'camp', 'house', 'camp', 'field', 'workshop:tannery', 'house', 'tower', 'camp', 'wall:n', 'workshop:loom', 'house', 'wall:s', 'storehouse', 'camp', 'house', 'wall:e', 'wall:w', 'workshop:campfire', 'house', 'tower', 'market', 'house', 'camp'],
    wall: 'palisade',
    houseWall: 'wall_wood',
    bed: 'bed_hay',
    crop: 12,
    production: { meat: 9, hide: 6, leather: 4, bow: 0.8, arrow: 14, jerky: 5, spear: 1, berry: 4 },
    wants: ['ingot', 'cloth', 'bread', 'beer', 'iron_knife'],
    sellMult: 0.9,
    buyMult: 1.0,
    guardRatio: 0.35,
    martial: 1.1,
    aggression: 0.45,
    generosity: 0.25,
    growth: 1.0,
    guardRole: 'hunter',
    startRelation: [-20, 5],
    affinity: { hunters: 10, farming: 5, arcane: -10, military: -5 },
  },
};

export const CULTURE_LIST = Object.keys(CULTURES) as Culture[];

/** Nome da postura da aldeia diante do jogador. */
export type Stance = 'friendly' | 'neutral' | 'hostile';
export const STANCE_NAME: Record<Stance, string> = { friendly: 'Amigável', neutral: 'Neutra', hostile: 'Hostil' };
export const STANCE_ICON: Record<Stance, string> = { friendly: '💚', neutral: '🤝', hostile: '🔥' };

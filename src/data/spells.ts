/** Magia: elementos, magias, formas de metamorfo e criaturas invocadas (somente dados). */
export type Element = 'fire' | 'ice' | 'storm' | 'nature' | 'light' | 'shadow';
export type Archetype = 'none' | 'necromancer' | 'summoner' | 'shapeshifter';
export type School = 'attack' | 'heal' | 'control' | 'support' | 'rare';
export type StatusKind = 'frozen' | 'burn' | 'root' | 'fear' | 'slow' | 'haste' | 'bless' | 'ward' | 'regen' | 'weak';
export type MinionKind = 'skeleton' | 'wolf' | 'wisp' | 'golem';
export type SpellKind = 'bolt' | 'aoe' | 'heal' | 'healAoe' | 'buff' | 'buffAoe' | 'debuff' | 'drain' | 'raise' | 'summon' | 'shift';

export interface Spell {
  id: string;
  name: string;
  school: School;
  /** Elemento da magia ('arcane' = só de linhagens raras). */
  element: Element | 'arcane';
  /** Magia exclusiva de uma linhagem rara. */
  archetype?: Archetype;
  /** Nível de Magia exigido. */
  level: number;
  cost: number;
  /** Recarga em ticks. */
  cd: number;
  range: number;
  kind: SpellKind;
  power: number;
  radius?: number;
  status?: { kind: StatusKind; ticks: number; power: number };
  /** Ataque em cadeia (acerta mais um inimigo perto). */
  chain?: boolean;
  summon?: MinionKind;
  form?: string;
  /** Duração (invocações e formas), em ticks. */
  duration?: number;
  icon: string;
  desc: string;
}

export const ELEMENTS: Element[] = ['fire', 'ice', 'storm', 'nature', 'light', 'shadow'];
export const ELEMENT_INFO: Record<Element, { name: string; icon: string; color: string }> = {
  fire: { name: 'Fogo', icon: '🔥', color: '#ff7a2a' },
  ice: { name: 'Gelo', icon: '❄️', color: '#7ad8ff' },
  storm: { name: 'Tempestade', icon: '⚡', color: '#ffe45a' },
  nature: { name: 'Natureza', icon: '🌿', color: '#6ad87a' },
  light: { name: 'Luz', icon: '✨', color: '#fff4b0' },
  shadow: { name: 'Sombra', icon: '🌑', color: '#a070e0' },
};
export const ARCHETYPE_INFO: Record<Archetype, { name: string; icon: string; desc: string }> = {
  none: { name: 'Mago', icon: '🔮', desc: 'Domina um elemento: ataque, controle e suporte.' },
  necromancer: { name: 'Necromante', icon: '💀', desc: 'Ergue os mortos como esqueletos aliados e drena a vida dos inimigos.' },
  summoner: { name: 'Invocador', icon: '🐺', desc: 'Convoca lobos, espíritos e golens para lutar a seu lado.' },
  shapeshifter: { name: 'Metamorfo', icon: '🦌', desc: 'Assume a forma de animais e monstros, com a vida e os golpes deles.' },
};

export const FORM_ICON: Record<string, string> = { rabbit: '🐇', boar: '🐗', deer: '🦌', spider: '🕷️', goblin: '👺', bat: '🦇', golem: '🗿' };
const FORM_NAME: Record<string, string> = { rabbit: 'Coelho', boar: 'Javali', deer: 'Cervo', spider: 'Aranha', goblin: 'Goblin', bat: 'Morcego', golem: 'Golem' };
const FORM_DESC: Record<string, string> = {
  rabbit: 'Muito veloz, frágil: ótimo para fugir.',
  boar: 'Resistente e de golpes fortes.',
  deer: 'Rápido e razoavelmente forte.',
  spider: 'Ágil, com mordida venenosa.',
  goblin: 'Lutador resistente com bom ataque.',
  bat: 'Rapidíssimo, golpes leves.',
  golem: 'Lento, mas um tanque com golpes devastadores.',
};


const sp = (s: Spell): Spell => s;

export const SPELLS: Spell[] = [
  // Fogo
  sp({ id: 'firebolt', name: 'Dardo de fogo', school: 'attack', element: 'fire', level: 1, cost: 9, cd: 18, range: 8, kind: 'bolt', power: 7, status: { kind: 'burn', ticks: 60, power: 2 }, icon: '🔥', desc: 'Um dardo flamejante que queima o alvo.' }),
  sp({ id: 'fireball', name: 'Bola de fogo', school: 'attack', element: 'fire', level: 4, cost: 23, cd: 50, range: 8, kind: 'aoe', power: 11, radius: 2, status: { kind: 'burn', ticks: 60, power: 2 }, icon: '☄️', desc: 'Explode em área e incendeia os inimigos.' }),
  sp({ id: 'inferno', name: 'Inferno', school: 'attack', element: 'fire', level: 7, cost: 43, cd: 100, range: 8, kind: 'aoe', power: 18, radius: 3, status: { kind: 'burn', ticks: 90, power: 3 }, icon: '🌋', desc: 'Uma muralha de chamas devasta uma grande área.' }),
  // Gelo
  sp({ id: 'frostbolt', name: 'Lança de gelo', school: 'attack', element: 'ice', level: 1, cost: 9, cd: 18, range: 8, kind: 'bolt', power: 7, status: { kind: 'slow', ticks: 80, power: 1 }, icon: '❄️', desc: 'Fere e deixa o alvo lento.' }),
  sp({ id: 'freeze', name: 'Congelar', school: 'control', element: 'ice', level: 3, cost: 18, cd: 75, range: 8, kind: 'debuff', power: 0, status: { kind: 'frozen', ticks: 50, power: 1 }, icon: '🧊', desc: 'Prende o inimigo no gelo: ele não age.' }),
  sp({ id: 'blizzard', name: 'Nevasca', school: 'attack', element: 'ice', level: 6, cost: 37, cd: 112, range: 8, kind: 'aoe', power: 9, radius: 3, status: { kind: 'slow', ticks: 100, power: 1 }, icon: '🌨️', desc: 'Tempestade de gelo que fere e desacelera todos na área.' }),
  // Tempestade
  sp({ id: 'spark', name: 'Faísca', school: 'attack', element: 'storm', level: 1, cost: 7, cd: 12, range: 8, kind: 'bolt', power: 6, chain: true, icon: '⚡', desc: 'Salta para mais um inimigo próximo.' }),
  sp({ id: 'lightning', name: 'Raio', school: 'attack', element: 'storm', level: 4, cost: 20, cd: 45, range: 9, kind: 'bolt', power: 18, icon: '🌩️', desc: 'Descarga poderosa em um alvo.' }),
  sp({ id: 'haste', name: 'Velocidade', school: 'support', element: 'storm', level: 5, cost: 20, cd: 175, range: 8, kind: 'buffAoe', power: 0, radius: 3, status: { kind: 'haste', ticks: 260, power: 1 }, icon: '💨', desc: 'Aliados próximos se movem muito mais rápido.' }),
  sp({ id: 'thunderstorm', name: 'Tempestade elétrica', school: 'attack', element: 'storm', level: 7, cost: 43, cd: 112, range: 9, kind: 'aoe', power: 13, radius: 3, status: { kind: 'frozen', ticks: 15, power: 1 }, icon: '⛈️', desc: 'Raios em área que atordoam por um instante.' }),
  // Natureza
  sp({ id: 'thorn', name: 'Espinhos', school: 'attack', element: 'nature', level: 1, cost: 9, cd: 20, range: 7, kind: 'bolt', power: 5, status: { kind: 'root', ticks: 50, power: 1 }, icon: '🌵', desc: 'Espinhos que ferem e prendem o alvo.' }),
  sp({ id: 'regrowth', name: 'Regeneração', school: 'heal', element: 'nature', level: 2, cost: 14, cd: 62, range: 8, kind: 'buff', power: 0, status: { kind: 'regen', ticks: 160, power: 3 }, icon: '🍃', desc: 'Um aliado recupera vida aos poucos.' }),
  sp({ id: 'entangle', name: 'Raízes', school: 'control', element: 'nature', level: 3, cost: 18, cd: 75, range: 8, kind: 'aoe', power: 0, radius: 2, status: { kind: 'root', ticks: 90, power: 1 }, icon: '🌿', desc: 'Raízes prendem todos os inimigos da área.' }),
  // Luz
  sp({ id: 'smite', name: 'Luz sagrada', school: 'attack', element: 'light', level: 1, cost: 9, cd: 18, range: 8, kind: 'bolt', power: 7, icon: '✨', desc: 'Raio de luz que fere.' }),
  sp({ id: 'heal', name: 'Cura', school: 'heal', element: 'light', level: 1, cost: 11, cd: 25, range: 8, kind: 'heal', power: 28, icon: '💚', desc: 'Cura um aliado ferido.' }),
  sp({ id: 'bless', name: 'Benção', school: 'support', element: 'light', level: 3, cost: 18, cd: 175, range: 8, kind: 'buffAoe', power: 0, radius: 3, status: { kind: 'bless', ticks: 300, power: 1 }, icon: '🙏', desc: 'Aliados próximos causam mais dano.' }),
  sp({ id: 'ward', name: 'Escudo de luz', school: 'support', element: 'light', level: 4, cost: 20, cd: 150, range: 8, kind: 'buffAoe', power: 0, radius: 2, status: { kind: 'ward', ticks: 240, power: 1 }, icon: '🛡️', desc: 'Aliados próximos recebem menos dano.' }),
  sp({ id: 'mend', name: 'Cura em grupo', school: 'heal', element: 'light', level: 5, cost: 29, cd: 88, range: 7, kind: 'healAoe', power: 18, radius: 3, icon: '💖', desc: 'Cura todos os aliados na área.' }),
  // Sombra
  sp({ id: 'shadowbolt', name: 'Dardo sombrio', school: 'attack', element: 'shadow', level: 1, cost: 9, cd: 18, range: 8, kind: 'bolt', power: 7, icon: '🌑', desc: 'Energia sombria que fere.' }),
  sp({ id: 'fear', name: 'Medo', school: 'control', element: 'shadow', level: 3, cost: 18, cd: 75, range: 8, kind: 'aoe', power: 0, radius: 2, status: { kind: 'fear', ticks: 70, power: 1 }, icon: '😱', desc: 'Inimigos da área fogem apavorados.' }),
  sp({ id: 'drain', name: 'Drenar vida', school: 'attack', element: 'shadow', level: 5, cost: 20, cd: 38, range: 7, kind: 'drain', power: 9, icon: '🩸', desc: 'Fere o inimigo e cura o mago.' }),
  sp({ id: 'curse', name: 'Maldição', school: 'control', element: 'shadow', level: 6, cost: 23, cd: 100, range: 8, kind: 'debuff', power: 0, status: { kind: 'weak', ticks: 240, power: 1 }, icon: '☠️', desc: 'O inimigo enfraquece e causa muito menos dano.' }),
  // Necromante
  sp({ id: 'raise', name: 'Reanimar', school: 'rare', element: 'arcane', archetype: 'necromancer', level: 2, cost: 23, cd: 125, range: 9, kind: 'raise', power: 0, summon: 'skeleton', duration: 1400, icon: '💀', desc: 'Ergue um inimigo morto como esqueleto aliado. Luta e, em paz, ajuda na base até sumir.' }),
  sp({ id: 'deathwave', name: 'Onda da morte', school: 'rare', element: 'arcane', archetype: 'necromancer', level: 7, cost: 39, cd: 112, range: 8, kind: 'aoe', power: 14, radius: 3, status: { kind: 'fear', ticks: 60, power: 1 }, icon: '👻', desc: 'Onda de energia da morte: fere e apavora.' }),
  // Invocador
  sp({ id: 'summon_wolf', name: 'Invocar lobo', school: 'rare', element: 'arcane', archetype: 'summoner', level: 2, cost: 21, cd: 150, range: 6, kind: 'summon', power: 0, summon: 'wolf', duration: 1500, icon: '🐺', desc: 'Um lobo espectral luta a seu lado e, em paz, carrega itens até sumir.' }),
  sp({ id: 'summon_wisp', name: 'Invocar espírito', school: 'rare', element: 'arcane', archetype: 'summoner', level: 4, cost: 26, cd: 175, range: 6, kind: 'summon', power: 0, summon: 'wisp', duration: 1500, icon: '🔮', desc: 'Um espírito elemental atira à distância e ajuda a carregar na base.' }),
  sp({ id: 'summon_golem', name: 'Invocar golem', school: 'rare', element: 'arcane', archetype: 'summoner', level: 7, cost: 52, cd: 375, range: 6, kind: 'summon', power: 0, summon: 'golem', duration: 2000, icon: '🗿', desc: 'Um golem enorme protege o grupo e, em paz, carrega muita coisa até sumir.' }),
  // Metamorfo
  ...(['rabbit:1:10', 'boar:2:14', 'deer:3:12', 'spider:4:18', 'goblin:5:20', 'bat:6:16', 'golem:7:30'] as const).map((d) => {
    const [form, level, cost] = d.split(':');
    return sp({ id: `shift_${form}`, name: `Forma: ${FORM_NAME[form]}`, school: 'rare', element: 'arcane', archetype: 'shapeshifter', level: Number(level), cost: Math.round(Number(cost) * 1.3), cd: 420, range: 0, kind: 'shift', power: 0, form, duration: 600, icon: FORM_ICON[form], desc: FORM_DESC[form] });
  }),
];

export const SPELL_BY_ID: Record<string, Spell> = Object.fromEntries(SPELLS.map((s) => [s.id, s]));

/** Magias que o mago conhece neste nível (por elemento e linhagem). */
export function spellsFor(affinity: Element, archetype: Archetype, level: number): string[] {
  return SPELLS.filter((s) => s.level <= level && (s.archetype ? s.archetype === archetype : s.element === affinity)).map((s) => s.id);
}

/** Estatísticas das formas de metamorfo (vida e golpes das criaturas). */
export interface FormDef {
  name: string;
  hp: number;
  dmg: [number, number];
  cd: number;
  /** Ticks por tile (menor = mais rápido). */
  move: number;
  /** Redução de dano (0..1). */
  def: number;
}
export const FORMS: Record<string, FormDef> = {
  rabbit: { name: 'Coelho', hp: 14, dmg: [2, 3], cd: 8, move: 2, def: 0 },
  boar: { name: 'Javali', hp: 52, dmg: [8, 11], cd: 11, move: 4, def: 0.1 },
  deer: { name: 'Cervo', hp: 34, dmg: [5, 7], cd: 10, move: 2, def: 0 },
  spider: { name: 'Aranha das cavernas', hp: 36, dmg: [5, 8], cd: 8, move: 3, def: 0.05 },
  goblin: { name: 'Goblin', hp: 56, dmg: [7, 10], cd: 10, move: 4, def: 0.1 },
  bat: { name: 'Morcego', hp: 28, dmg: [4, 6], cd: 6, move: 2, def: 0 },
  golem: { name: 'Golem de pedra', hp: 190, dmg: [14, 18], cd: 16, move: 7, def: 0.4 },
};
export interface MinionDef {
  name: string;
  hp: number;
  dmg: [number, number];
  cd: number;
  range: number;
  move: number;
}
export const MINIONS: Record<MinionKind, MinionDef> = {
  skeleton: { name: 'Esqueleto', hp: 22, dmg: [4, 6], cd: 10, range: 1, move: 5 },
  wolf: { name: 'Lobo espectral', hp: 26, dmg: [5, 8], cd: 8, range: 1, move: 3 },
  wisp: { name: 'Espírito elemental', hp: 14, dmg: [5, 7], cd: 10, range: 5, move: 4 },
  golem: { name: 'Golem invocado', hp: 95, dmg: [10, 14], cd: 14, range: 1, move: 8 },
};

import { ITEMS, STRUCTS, isGear, stackMax, type ItemType } from '../data/defs';

/** Id da estrutura "baú". */
export const CHEST_ID: number = Object.values(STRUCTS).find((s) => s.key === 'chest')!.id;
/** Pilhas por baú (cada uma até o limite do item; equipamentos ocupam uma pilha cada). */
export const CHEST_SLOTS = 12;
/** Raio (em tiles) em que um baú conta como parte de uma zona de estoque. */
export const CHEST_STOCK_RADIUS = 2;

/** Filtros de categoria de zonas de estoque e baús. O índice é guardado no mapa. */
export const STOCK_PRESETS: ReadonlyArray<{ name: string; icon: string; cats: readonly string[] | null }> = [
  { name: 'Tudo', icon: '📦', cats: null },
  { name: 'Comida', icon: '🍖', cats: ['food', 'drink', 'medical'] },
  { name: 'Materiais', icon: '🪵', cats: ['material', 'resource', 'ammo'] },
  { name: 'Equipamentos', icon: '🛡️', cats: ['armor', 'clothes', 'tool', 'weapon'] },
];

export function presetAccepts(preset: number, type: ItemType): boolean {
  const cats = STOCK_PRESETS[preset]?.cats;
  return !cats || cats.includes(ITEMS[type].cat);
}

export { isGear, stackMax };

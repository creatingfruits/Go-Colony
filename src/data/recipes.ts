import type { ItemType } from './items';

export interface Recipe {
  id: string;
  /** Id da estrutura (bancada) onde é produzida. */
  station: number;
  in: Partial<Record<ItemType, number>>;
  out: Partial<Record<ItemType, number>>;
  /** Trabalho base (ticks a 100% de eficiência). */
  work: number;
}

const CAMPFIRE = 40;
const WORKBENCH = 41;
const SAWMILL = 42;
const FURNACE = 43;
const SMITHY = 44;
const KITCHEN = 45;
const MILL = 46;
const LOOM = 47;
const TANNERY = 48;
const MASONRY = 49;
const BREWERY = 50;
const MEDBENCH = 51;
const ARCANE = 52;

const r = (id: string, station: number, inputs: Recipe['in'], out: Recipe['out'], work: number): Recipe => ({
  id,
  station,
  in: inputs,
  out,
  work,
});

export const RECIPES: Recipe[] = [
  // Fogueira
  r('roast_potato', CAMPFIRE, { potato: 2, wood: 1 }, { roast_potato: 2 }, 50),
  r('roast_corn', CAMPFIRE, { corn: 2, wood: 1 }, { roast_corn: 2 }, 50),
  r('grill_fish', CAMPFIRE, { fish: 2, wood: 1 }, { grilled_fish: 2 }, 50),
  r('steak_camp', CAMPFIRE, { meat: 2, wood: 1 }, { steak: 2 }, 50),
  r('charcoal', CAMPFIRE, { wood: 4 }, { charcoal: 2 }, 90),
  // Cozinha
  r('k_roast_potato', KITCHEN, { potato: 2 }, { roast_potato: 2 }, 35),
  r('k_roast_corn', KITCHEN, { corn: 2 }, { roast_corn: 2 }, 35),
  r('k_grill_fish', KITCHEN, { fish: 2 }, { grilled_fish: 2 }, 35),
  r('bread', KITCHEN, { flour: 2 }, { bread: 2 }, 60),
  r('stew_veg', KITCHEN, { potato: 1, carrot: 1, tomato: 1 }, { stew: 2 }, 80),
  r('stew_fish', KITCHEN, { fish: 1, potato: 1, tomato: 1 }, { stew: 2 }, 80),
  r('soup', KITCHEN, { pumpkin: 2 }, { soup: 2 }, 60),
  r('pie', KITCHEN, { pumpkin: 1, flour: 1 }, { pie: 2 }, 90),
  r('coffee', KITCHEN, { coffee_bean: 2 }, { coffee: 2 }, 45),
  r('k_steak', KITCHEN, { meat: 2 }, { steak: 2 }, 35),
  r('jerky', KITCHEN, { meat: 3 }, { jerky: 4 }, 65),
  r('kebab', KITCHEN, { meat: 1, onion: 1 }, { kebab: 2 }, 60),
  r('stew_meat', KITCHEN, { meat: 1, potato: 1, carrot: 1 }, { stew: 3 }, 85),
  r('tea', KITCHEN, { herb: 2 }, { herbal_tea: 2 }, 45),
  r('fruit_pie', KITCHEN, { berry: 3, flour: 1 }, { pie: 2 }, 80),
  // Moinho
  r('flour_wheat', MILL, { wheat: 2 }, { flour: 2 }, 40),
  r('flour_corn', MILL, { corn: 3 }, { flour: 2 }, 40),
  // Serraria
  r('plank', SAWMILL, { wood: 2 }, { plank: 2 }, 50),
  // Pedreiro
  r('brick', MASONRY, { stone: 3 }, { brick: 3 }, 60),
  // Curtume
  r('leather', TANNERY, { hide: 2 }, { leather: 2 }, 60),
  // Tear
  r('cloth_cotton', LOOM, { cotton: 2 }, { cloth: 2 }, 45),
  r('cloth_flax', LOOM, { flax: 3 }, { cloth: 2 }, 55),
  r('cord_flax', LOOM, { flax: 1 }, { cord: 2 }, 25),
  r('cord_cotton', LOOM, { cotton: 1 }, { cord: 1 }, 25),
  r('cloth_silk', LOOM, { silk: 2 }, { cloth: 3 }, 40),
  r('cord_silk', LOOM, { silk: 1 }, { cord: 3 }, 20),
  r('tunic', LOOM, { cloth: 3 }, { tunic: 1 }, 60),
  r('coat', LOOM, { cloth: 3, leather: 2 }, { coat: 1 }, 90),
  r('wool_hat', LOOM, { cloth: 2 }, { wool_hat: 1 }, 40),
  r('fine_clothes', LOOM, { cloth: 5, cord: 2 }, { fine_clothes: 1 }, 110),
  // Bancada de trabalho
  r('stone_axe', WORKBENCH, { wood: 2, stone: 2 }, { stone_axe: 1 }, 60),
  r('stone_pickaxe', WORKBENCH, { wood: 2, stone: 3 }, { stone_pickaxe: 1 }, 60),
  r('wood_hoe', WORKBENCH, { wood: 3 }, { wood_hoe: 1 }, 45),
  r('wood_hammer', WORKBENCH, { wood: 3, stone: 1 }, { wood_hammer: 1 }, 45),
  r('wood_rod', WORKBENCH, { wood: 3 }, { wood_rod: 1 }, 40),
  r('fine_rod', WORKBENCH, { wood: 2, cord: 2 }, { fine_rod: 1 }, 55),
  r('club', WORKBENCH, { wood: 3 }, { club: 1 }, 35),
  r('knife', WORKBENCH, { stone: 2, wood: 1 }, { knife: 1 }, 40),
  r('spear', WORKBENCH, { wood: 3, stone: 2 }, { spear: 1 }, 55),
  r('bow', WORKBENCH, { wood: 3, cord: 3 }, { bow: 1 }, 100),
  r('arrow', WORKBENCH, { wood: 1, stone: 1 }, { arrow: 3 }, 40),
  r('arrow_plank', WORKBENCH, { plank: 1, stone: 1 }, { arrow: 4 }, 40),
  r('wood_shield', WORKBENCH, { wood: 7 }, { wood_shield: 1 }, 70),
  r('wood_shield_plank', WORKBENCH, { plank: 5 }, { wood_shield: 1 }, 60),
  r('leather_cap', WORKBENCH, { leather: 2, cord: 1 }, { leather_cap: 1 }, 70),
  r('leather_bag', WORKBENCH, { leather: 3, cord: 2 }, { leather_bag: 1 }, 60),
  r('backpack', WORKBENCH, { leather: 6, cord: 4, cloth: 3 }, { backpack: 1 }, 150),
  r('explorer_pack', WORKBENCH, { leather: 8, cord: 5, cloth: 4, ingot: 3 }, { explorer_pack: 1 }, 220),
  r('leather_armor', WORKBENCH, { leather: 5, cord: 3 }, { leather_armor: 1 }, 130),
  // Fornalha
  r('iron_wood', FURNACE, { ore: 2, wood: 3 }, { ingot: 1 }, 90),
  r('iron_coal', FURNACE, { ore: 3, coal: 1 }, { ingot: 2 }, 90),
  r('iron_charcoal', FURNACE, { ore: 3, charcoal: 2 }, { ingot: 2 }, 90),
  r('steel_coal', FURNACE, { ingot: 2, coal: 3 }, { steel: 1 }, 140),
  r('steel_charcoal', FURNACE, { ingot: 2, charcoal: 4 }, { steel: 1 }, 140),
  // Forja
  r('iron_axe', SMITHY, { ingot: 2, wood: 1 }, { iron_axe: 1 }, 108),
  r('iron_pickaxe', SMITHY, { ingot: 2, wood: 1 }, { iron_pickaxe: 1 }, 108),
  r('iron_hoe', SMITHY, { ingot: 1, wood: 1 }, { iron_hoe: 1 }, 81),
  r('iron_hammer', SMITHY, { ingot: 2, wood: 1 }, { iron_hammer: 1 }, 94),
  r('iron_knife', SMITHY, { ingot: 1 }, { iron_knife: 1 }, 68),
  r('iron_spear', SMITHY, { ingot: 2, wood: 2 }, { iron_spear: 1 }, 81),
  r('sword', SMITHY, { ingot: 4, wood: 1 }, { sword: 1 }, 135),
  r('iron_helmet', SMITHY, { ingot: 4 }, { iron_helmet: 1 }, 122),
  r('iron_armor', SMITHY, { ingot: 7 }, { iron_armor: 1 }, 202),
  r('iron_shield', SMITHY, { ingot: 5, wood: 1 }, { iron_shield: 1 }, 135),
  r('steel_axe', SMITHY, { steel: 2, wood: 1 }, { steel_axe: 1 }, 154),
  r('steel_pickaxe', SMITHY, { steel: 2, wood: 1 }, { steel_pickaxe: 1 }, 154),
  r('steel_hoe', SMITHY, { steel: 1, wood: 1 }, { steel_hoe: 1 }, 126),
  r('steel_sword', SMITHY, { steel: 5, wood: 1 }, { steel_sword: 1 }, 196),
  r('steel_helmet', SMITHY, { steel: 4 }, { steel_helmet: 1 }, 168),
  r('steel_armor', SMITHY, { steel: 8, leather: 1 }, { steel_armor: 1 }, 280),
  r('steel_shield', SMITHY, { steel: 6, wood: 1 }, { steel_shield: 1 }, 182),
  // Cervejaria
  r('beer_wheat', BREWERY, { wheat: 3 }, { beer: 2 }, 80),
  r('beer_corn', BREWERY, { corn: 3 }, { beer: 2 }, 80),
  // Mesa arcana
  r('mana_potion', ARCANE, { herb: 3, gem: 1 }, { mana_potion: 1 }, 100),
  r('oak_staff', ARCANE, { wood: 5, cord: 2 }, { oak_staff: 1 }, 100),
  r('crystal_staff', ARCANE, { wood: 3, gem: 3, cord: 2 }, { crystal_staff: 1 }, 170),
  r('arcane_staff', ARCANE, { ingot: 3, gem: 6, cord: 3 }, { arcane_staff: 1 }, 260),
  // Enfermaria
  r('bandage', MEDBENCH, { cloth: 1 }, { bandage: 3 }, 40),
  r('bandage_flax', MEDBENCH, { flax: 2 }, { bandage: 2 }, 40),
  r('medicine', MEDBENCH, { herb: 2 }, { medicine: 1 }, 60),
];

export const RECIPE_BY_ID: Record<string, Recipe> = Object.fromEntries(RECIPES.map((x) => [x.id, x]));
export const recipesFor = (station: number): Recipe[] => RECIPES.filter((x) => x.station === station);

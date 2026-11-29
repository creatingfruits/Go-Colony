import type { ItemType } from './items';

/** Culturas: o índice é o valor guardado nos arrays do mundo (0 = nenhuma). Tempos em ticks. */
export interface CropDef {
  item: ItemType;
  name: string;
  grow: number;
  yield: number;
  /** Cor da planta madura. */
  color: string;
  shape: 'root' | 'stalk' | 'bush' | 'round' | 'puff' | 'flower' | 'sapling';
}

export const CROPS: Record<number, CropDef> = {
  1: { item: 'carrot', name: 'Cenoura', grow: 12600, yield: 2, color: '#e8802a', shape: 'root' },
  2: { item: 'potato', name: 'Batata', grow: 16800, yield: 2, color: '#a8793a', shape: 'root' },
  3: { item: 'wheat', name: 'Trigo', grow: 21000, yield: 2, color: '#d8b84a', shape: 'stalk' },
  4: { item: 'corn', name: 'Milho', grow: 25200, yield: 2, color: '#f0d24a', shape: 'stalk' },
  5: { item: 'tomato', name: 'Tomate', grow: 18900, yield: 2, color: '#d8402e', shape: 'bush' },
  6: { item: 'pumpkin', name: 'Abóbora', grow: 30800, yield: 2, color: '#e8902a', shape: 'round' },
  7: { item: 'coffee_bean', name: 'Café', grow: 21000, yield: 2, color: '#a8302e', shape: 'bush' },
  8: { item: 'cotton', name: 'Algodão', grow: 18000, yield: 2, color: '#f4f1e6', shape: 'puff' },
  9: { item: 'flax', name: 'Linho', grow: 10500, yield: 2, color: '#6a8ee8', shape: 'flower' },
  10: { item: 'herb', name: 'Erva medicinal', grow: 7500, yield: 2, color: '#7ad88a', shape: 'flower' },
  12: { item: 'berry', name: 'Arbusto de frutas', grow: 10500, yield: 2, color: '#b02a4a', shape: 'bush' },
  13: { item: 'onion', name: 'Cebola', grow: 13300, yield: 2, color: '#e0d0a0', shape: 'root' },
  14: { item: 'melon', name: 'Melão', grow: 33600, yield: 2, color: '#6ac060', shape: 'round' },
  /** Muda de árvore: vira árvore (marcada para cortar) ao crescer. */
  11: { item: 'wood', name: 'Árvores', grow: 9000, yield: 0, color: '#2f7d3a', shape: 'sapling' },
};
/** Id usado pela zona de floresta. */
export const FOREST_CROP = 11;
export const CROP_IDS = Object.keys(CROPS).map(Number).filter((k) => k !== FOREST_CROP);

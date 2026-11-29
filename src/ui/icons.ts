import { floorSprite, heldSprite, itemSprite, structSprite } from '../art/sprites';
import type { ItemType } from '../data/defs';

/** Sprites do jogo como imagens para a interface (cache por chave). */
const cache = new Map<string, string>();

function url(key: string, make: () => HTMLCanvasElement): string {
  let u = cache.get(key);
  if (!u) {
    u = make().toDataURL('image/png');
    cache.set(key, u);
  }
  return u;
}

export const itemIcon = (t: ItemType): string => url(`i:${t}`, () => itemSprite(t));
export const structIcon = (id: number): string => url(`s:${id}`, () => structSprite(id));
export const floorIcon = (id: number): string => url(`f:${id}`, () => floorSprite(id));
export const heldIcon = (icon: string, color = '#cfd3d8'): string => url(`h:${icon}:${color}`, () => heldSprite(icon, color));

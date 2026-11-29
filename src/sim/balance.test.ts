import { describe, expect, it } from 'vitest';
import { RECIPE_BY_ID } from '../data/recipes';
import { Game } from './game';
import { raidScale, raidSize } from './combat';
import { armorReduction } from './gear';
import { makeMage } from './magic';

describe('balanceamento (limites de projeto)', () => {
  it('linhagens raras de magia são raras (~9% no total)', () => {
    const g = new Game(11);
    const c = g.colonists[0];
    let rare = 0;
    const N = 3000;
    for (let i = 0; i < N; i++) {
      makeMage(g, c);
      if (c.magic!.archetype !== 'none') rare++;
    }
    expect(rare / N).toBeGreaterThan(0.05);
    expect(rare / N).toBeLessThan(0.13);
  });

  it('invasões começam relevantes e crescem com o tempo, a colônia e ficam mais fortes', () => {
    const g = new Game(3);
    g.tick = 2400 * 9;
    const first = raidSize(g);
    expect(first).toBeGreaterThanOrEqual(5);
    g.tick = 2400 * 30;
    expect(raidSize(g)).toBeGreaterThan(first + 3);
    expect(raidScale(g)).toBeGreaterThan(1.5);
    g.tick = 2400 * 400;
    expect(raidScale(g)).toBeLessThanOrEqual(2.1);
  });

  it('armadura nunca passa de 60% de redução', () => {
    const g = new Game(1);
    const c = g.colonists[0];
    c.equip.body = { type: 'steel_armor', dur: 900 };
    c.equip.head = { type: 'steel_helmet', dur: 900 };
    c.equip.shield = { type: 'steel_shield', dur: 900 };
    expect(armorReduction(c)).toBeLessThanOrEqual(0.6);
    expect(armorReduction(c)).toBeGreaterThan(0.5);
  });

  it('equipamento de ferro e aço custa caro (material e tempo)', () => {
    const ingots = (id: string): number => RECIPE_BY_ID[id].in.ingot ?? 0;
    expect(ingots('iron_armor')).toBeGreaterThanOrEqual(7);
    expect(ingots('sword')).toBeGreaterThanOrEqual(4);
    expect(RECIPE_BY_ID.steel_coal.in.ingot).toBeGreaterThanOrEqual(2);
    expect(RECIPE_BY_ID.steel_armor.work).toBeGreaterThanOrEqual(250);
    expect(RECIPE_BY_ID.arcane_staff.in.gem).toBeGreaterThanOrEqual(6);
  });
});

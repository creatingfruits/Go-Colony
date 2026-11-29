import { describe, expect, it } from 'vitest';
import { TRAITS, traitOf } from '../data/traits';
import { Game } from './game';
import { efficiency, moodFactors } from './needs';
import { traitRate } from './traits';

describe('traços de personalidade', () => {
  it('são fixos por id e bem distribuídos', () => {
    const count = new Map<string, number>();
    for (let id = 1; id <= 400; id++) {
      expect(traitOf(id)).toBe(traitOf(id));
      count.set(traitOf(id), (count.get(traitOf(id)) ?? 0) + 1);
    }
    expect(count.size).toBe(TRAITS.length);
    for (const n of count.values()) expect(n).toBeGreaterThan(15);
  });

  it('comilão sente mais fome e frugal menos; dorminhoco cansa mais', () => {
    const find = (t: string): number => {
      for (let id = 1; id < 500; id++) if (traitOf(id) === t) return id;
      throw new Error(t);
    };
    expect(traitRate(find('glutton'), 'hunger')).toBeGreaterThan(1);
    expect(traitRate(find('frugal'), 'hunger')).toBeLessThan(1);
    expect(traitRate(find('sleepy'), 'energy')).toBeGreaterThan(1);
    expect(traitRate(find('energetic'), 'energy')).toBeLessThan(1);
    expect(traitRate(find('optimist'), 'hunger')).toBe(1);
  });

  it('esforçado rende mais que preguiçoso; otimista tem mais humor que pessimista', () => {
    const g = new Game(920);
    const c = g.colonists[0];
    const orig = c.id;
    const idOf = (t: string): number => {
      for (let id = 1; id < 500; id++) if (traitOf(id) === t) return id;
      throw new Error(t);
    };
    c.id = idOf('diligent');
    const a = efficiency(c).mult;
    c.id = idOf('lazy');
    const b = efficiency(c).mult;
    expect(a).toBeGreaterThan(b);
    const sum = (id: number): number => {
      c.id = id;
      return moodFactors(g, c).reduce((s, [, v]) => s + v, 0);
    };
    expect(sum(idOf('optimist'))).toBeGreaterThan(sum(idOf('pessimist')) + 10);
    c.id = orig;
  });
});

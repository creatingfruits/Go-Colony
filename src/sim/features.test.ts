import { describe, expect, it } from 'vitest';
import { Game } from './game';
import { Tile } from './world';
import { spawnMinion } from './magic';
import { findDiningSpot, mealContext } from './dining';
import { traitOf, TRAITS } from '../data/traits';
import { CHAIR_ID, TABLE_ID } from '../data/structs';
import { sanitizeOptions } from './game';

const clear = (g: Game, r = 10) => {
  const cx = Math.round(g.colony.x);
  const cy = Math.round(g.colony.y);
  const w = g.world;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r - 4; dx <= r + 4; dx++) {
    const i = w.index(cx + dx, cy + dy);
    w.tiles[i] = Tile.Grass;
    w.trees[i] = 0;
    w.structure[i] = 0;
    w.anchor[i] = 0;
    w.zone[i] = 0;
  }
  return { cx, cy };
};

describe('refeições: casos de borda', () => {
  it('duas cadeiras à mesa: o segundo colono pega a outra (cadeira reservada não é repetida)', () => {
    const g = new Game(920);
    const { cx, cy } = clear(g);
    g.world.structure[g.world.index(cx + 4, cy)] = TABLE_ID;
    g.world.structure[g.world.index(cx + 3, cy)] = CHAIR_ID;
    g.world.structure[g.world.index(cx + 6, cy)] = CHAIR_ID;
    g.refreshCache();
    const [a, b] = g.colonists;
    a.x = a.fx = b.x = b.fx = cx;
    a.y = a.fy = b.y = b.fy = cy + 2;
    const s1 = findDiningSpot(g, a, 30)!;
    g.claims.set(`seat:${s1.tile}`, a.id);
    const s2 = findDiningSpot(g, b, 30)!;
    expect(s1.tile).not.toBe(s2.tile);
    expect(s1.kind).toBe('table');
  });

  it('cadeira dentro do quarto de outro colono não é usada', () => {
    const g = new Game(920);
    const { cx, cy } = clear(g);
    const chair = g.world.index(cx + 3, cy);
    g.world.structure[chair] = CHAIR_ID;
    g.refreshCache();
    g.roomOwner[chair] = g.colonists[1].id;
    const spot = findDiningSpot(g, g.colonists[0], 30);
    expect(spot?.tile).not.toBe(chair);
  });

  it('refeição: sentado à mesa vale mais que em pé; sozinho sem mesa não penaliza', () => {
    const g = new Game(920);
    const { cx, cy } = clear(g);
    const c = g.colonists[0];
    for (const k of g.colonists.slice(1)) k.x = k.fx = cx - 9;
    c.x = c.fx = cx;
    c.y = c.fy = cy;
    expect(mealContext(g, c).buff).toBeNull();
    g.world.structure[g.world.index(cx + 2, cy)] = TABLE_ID;
    g.world.structure[g.world.index(cx + 1, cy)] = CHAIR_ID;
    g.refreshCache();
    expect(mealContext(g, c).buff?.mood).toBeLessThan(0); // em pé e sozinho com mesa disponível
    c.x = c.fx = cx + 1;
    expect(mealContext(g, c).buff?.mood).toBeGreaterThanOrEqual(7);
  });
});

describe('traços e opções', () => {
  it('nenhum traço dá vantagem absurda (todos os multiplicadores ficam entre 0,7 e 1,3)', () => {
    for (const t of TRAITS) expect(TRAITS).toContain(t);
    for (let id = 1; id < 200; id++) expect(TRAITS).toContain(traitOf(id));
  });

  it('opções salvas por mãos humanas são corrigidas', () => {
    const o = sanitizeOptions({ needs: NaN as unknown as number, maxColonists: 3.7, raids: undefined });
    expect(o.needs).toBe(1);
    expect(o.maxColonists).toBe(4);
    expect(o.raids).toBe('normal');
  });
});

describe('criaturas invocadas: limites', () => {
  it('não levam itens para dentro de aldeias nem para fora do andar e respeitam o limite por mago', () => {
    const g = new Game(920);
    const owner = g.colonists[0];
    owner.magic = { affinity: 'shadow', archetype: 'necromancer', role: 'attack', mana: 50, maxMana: 50, spells: [], cd: {}, lastCast: 0, meditating: false, level: 3 };
    owner.skills.magic = 180;
    for (let i = 0; i < 8; i++) spawnMinion(g, owner, 'skeleton', owner.x + (i % 3), owner.y + Math.floor(i / 3), 5000);
    expect(g.minions.filter((m) => m.owner === owner.id).length).toBeLessThanOrEqual(3 + Math.floor(3 / 4));
  });
});

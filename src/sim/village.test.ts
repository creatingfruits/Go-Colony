import { describe, expect, it } from 'vitest';
import { CULTURE_LIST } from '../data/villages';
import { Game } from './game';
import { stanceOf, villageLevel, villageStrength } from './village';
import { Tile } from './world';

describe('aldeias', () => {
  const g = new Game(920);

  it('são criadas ao redor do mapa, longe da colônia e com culturas variadas', () => {
    expect(g.villages.length).toBeGreaterThanOrEqual(7);
    const cultures = new Set(g.villages.map((v) => v.culture));
    expect(cultures.size).toBeGreaterThanOrEqual(5);
    for (const v of g.villages) {
      expect(Math.hypot(v.x - g.colony.x, v.y - g.colony.y)).toBeGreaterThan(50);
      expect(g.world.tiles[g.world.index(v.x, v.y)]).not.toBe(Tile.Water);
    }
    for (let i = 0; i < g.villages.length; i++) for (let j = i + 1; j < g.villages.length; j++) expect(Math.hypot(g.villages[i].x - g.villages[j].x, g.villages[i].y - g.villages[j].y)).toBeGreaterThan(55);
  });

  it('têm construções reais no mapa que não entram nas listas da colônia', () => {
    for (const v of g.villages) {
      expect(v.built).toBeGreaterThanOrEqual(4);
      let structs = 0;
      for (let dy = -24; dy <= 24; dy++) for (let dx = -26; dx <= 26; dx++) if (g.world.structure[g.world.index(v.x + dx, v.y + dy)]) structs++;
      expect(structs).toBeGreaterThan(10);
    }
    expect(g.cache.bed).toHaveLength(0);
    expect(g.cache.chest).toHaveLength(0);
    expect(g.cache.station).toHaveLength(0);
  });

  it('cada cultura tem relação inicial coerente e relações entre aldeias simétricas', () => {
    for (const v of g.villages) {
      expect(CULTURE_LIST).toContain(v.culture);
      expect(v.relation).toBeGreaterThanOrEqual(-40);
      expect(v.relation).toBeLessThanOrEqual(40);
      for (const o of g.villages) if (o !== v) expect(v.rel[o.id]).toBe(o.rel[v.id]);
    }
    const fa = g.villages.find((v) => v.culture === 'farming');
    const mi = g.villages.find((v) => v.culture === 'military');
    if (fa && mi) expect(fa.relation).toBeGreaterThan(mi.relation);
  });

  it('desenvolvem sozinhas: constroem, crescem, produzem e se equipam', () => {
    const h = new Game(920);
    h.options.raids = 'off';
    const before = h.villages.map((v) => ({ built: v.built, pop: v.pop, tier: v.tier, stock: Object.values(v.stock).reduce((a, b) => a + b, 0) }));
    for (let i = 0; i < 4800 * 8; i++) h.step();
    let built = 0;
    let stock = 0;
    for (let k = 0; k < h.villages.length; k++) {
      built += h.villages[k].built - before[k].built;
      stock += Object.values(h.villages[k].stock).reduce((a, b) => a + b, 0) - before[k].stock;
      expect(h.villages[k].pop).toBeGreaterThanOrEqual(4);
    }
    expect(built).toBeGreaterThan(h.villages.length * 5); // ~1 passo a cada meio dia
    expect(stock).toBeGreaterThan(0);
    expect(h.villages.some((v) => villageLevel(v) >= 2)).toBe(true);
  }, 120000);

  it('postura e força derivam da relação e dos guardas', () => {
    const v = g.villages[0];
    const saved = v.relation;
    v.relation = 50;
    expect(stanceOf(v)).toBe('friendly');
    v.relation = -50;
    expect(stanceOf(v)).toBe('hostile');
    v.relation = 0;
    expect(stanceOf(v)).toBe('neutral');
    v.war = true;
    expect(stanceOf(v)).toBe('hostile');
    v.war = false;
    v.relation = saved;
    expect(villageStrength(v)).toBeGreaterThan(0);
  });

  it('são salvas e carregadas junto com o jogo', () => {
    const h = new Game(920);
    for (let i = 0; i < 2000; i++) h.step();
    const snap = h.snapshot();
    const k = new Game(920, snap);
    expect(k.villages.map((v) => [v.name, v.built, v.pop])).toEqual(h.villages.map((v) => [v.name, v.built, v.pop]));
    expect(Array.from(k.villageAt)).toEqual(Array.from(h.villageAt));
    for (let i = 0; i < 600; i++) {
      h.step();
      k.step();
    }
    expect(k.villages.map((v) => v.built)).toEqual(h.villages.map((v) => v.built));
  }, 60000);
});

describe('habitantes das aldeias', () => {
  it('aparecem quando há alguém por perto, andam e voltam a parar', () => {
    const g = new Game(920);
    g.options.raids = 'off';
    const v = g.villages[0];
    expect(g.npcs).toHaveLength(0); // longe: ninguém simulado
    g.viewer = { x: v.x, y: v.y };
    for (let i = 0; i < 80; i++) g.step();
    const mine = g.npcs.filter((n) => n.village === v.id);
    expect(mine.length).toBeGreaterThanOrEqual(5);
    expect(mine.some((n) => n.kind === 'guard')).toBe(true);
    const start = mine.map((n) => [n.x, n.y]);
    for (let i = 0; i < 1500; i++) g.step();
    const moved = mine.filter((n, k) => n.x !== start[k][0] || n.y !== start[k][1]).length;
    expect(moved).toBeGreaterThanOrEqual(Math.floor(mine.length / 2));
    for (const n of mine) {
      expect(g.world.canPass(n.x, n.y)).toBe(true);
      expect(Math.hypot(n.x - v.x, n.y - v.y)).toBeLessThan(40);
    }
    // Outras aldeias continuam sem habitantes ativos (economia de processamento).
    expect(g.npcs.filter((n) => n.village !== v.id && g.activeVillages.has(n.village))).toHaveLength(0);
  }, 60000);
});

describe('terreno das aldeias', () => {
  it('o jogador não demole nem constrói sobre construções de aldeias', () => {
    const g = new Game(920);
    const v = g.villages[0];
    let owned = -1;
    for (let i = 0; i < g.world.structure.length && owned < 0; i++) if (g.world.structure[i] && g.villageAt[i] === v.id) owned = i;
    expect(owned).toBeGreaterThan(-1);
    expect(g.demolish(owned)).toBe(false);
    expect(g.world.structure[owned]).not.toBe(0);
    const x = owned % g.world.width;
    const y = Math.floor(owned / g.world.width);
    expect(g.placementTiles(1, x, y)).toBeNull();
  });
});

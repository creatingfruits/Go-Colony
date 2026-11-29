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

import { commandOptions } from './commands';
import { describe as describeSel } from '../ui/inspect';
import { LAND_X, LAND_Y } from './village';
import { CHEST_ID } from './storage';

describe('aldeias: propriedade e interação', () => {
  const find = (g: Game, v: { id: number }, pred: (id: number) => boolean): number => {
    for (let i = 0; i < g.world.structure.length; i++) if (g.world.structure[i] && g.villageAt[i] === v.id && pred(g.world.structure[i])) return i;
    return -1;
  };

  it('não se constrói, planta nem demole perto de aldeias (e a mensagem explica)', () => {
    const g = new Game(920);
    const v = g.villages[0];
    const x = v.x + 34;
    const y = v.y;
    expect(g.inVillageLand(x, y)).toBe(true);
    expect(g.placementTiles(1, x, y)).toBeNull();
    const r = g.placeBlueprint(1, { x0: x, y0: y, x1: x + 2, y1: y + 2 });
    expect(r.placed).toBe(0);
    expect(r.reason).toMatch(/aldeia/);
    expect(g.paintZone('farm', 1, { x0: v.x - 30, y0: v.y - 8, x1: v.x - 20, y1: v.y - 2 })).toBe(0);
    expect(g.paintZone('stock', 0, { x0: v.x + LAND_X - 4, y0: v.y, x1: v.x + LAND_X, y1: v.y + 2 })).toBe(0);
    // longe de aldeias continua livre
    expect(g.inVillageLand(g.colony.x, g.colony.y)).toBe(false);
    expect(g.paintZone('stock', 0, { x0: Math.round(g.colony.x) + 2, y0: Math.round(g.colony.y) - 2, x1: Math.round(g.colony.x) + 5, y1: Math.round(g.colony.y) })).toBeGreaterThan(0);
    // um pouco além da faixa dá para construir (se o terreno permitir)
    let free = 0;
    for (let dy = -10; dy <= 10; dy++) if (g.placementTiles(1, v.x + LAND_X + 2, v.y + dy)) free++;
    for (let dx = -10; dx <= 10; dx++) if (g.placementTiles(1, v.x + dx, v.y + LAND_Y + 2)) free++;
    expect(free).toBeGreaterThan(0);
    // demolir também não
    const wall = find(g, v, () => true);
    expect(g.demolish(wall)).toBe(false);
    expect(g.demolishRect({ x0: v.x - 5, y0: v.y - 5, x1: v.x + 5, y1: v.y + 5 })).toBe(0);
  });

  it('não dá para usar camas, bancadas, torres e baús de aldeias', () => {
    const g = new Game(920);
    const c = g.colonists[0];
    for (const v of g.villages) {
      const bed = find(g, v, (id) => id >= 20 && id <= 22);
      if (bed >= 0) {
        g.assignBed(bed, c.id);
        expect(g.bedOwner.get(bed)).toBeUndefined();
        expect(c.bed).not.toBe(bed);
        expect(commandOptions(g, c, bed)).toHaveLength(0);
      }
      const chest = find(g, v, (id) => id === CHEST_ID);
      if (chest >= 0) {
        expect(g.cache.chest).not.toContain(chest);
        const card = describeSel(g, { type: 'tile', idx: chest });
        expect(card?.actions.some((a) => a.act === 'openChest')).toBe(false);
        expect(card?.lines.some(([k]) => k === 'Pertence a')).toBe(true);
      }
      const station = find(g, v, (id) => id >= 40 && id <= 52);
      if (station >= 0) {
        expect(g.addBill(station, 'plank')).toBeNull();
        expect(commandOptions(g, c, station)).toHaveLength(0);
      }
      const tower = v.towers[0];
      if (tower !== undefined) {
        g.assignPost(c.id, tower);
        expect(c.post).not.toBe(tower);
      }
    }
  });

  it('desenvolvem-se mesmo longe do jogador e, ao chegar perto, a vila mostra o que cresceu', () => {
    const g = new Game(920);
    g.options.raids = 'off';
    // a aldeia mais distante da colônia: garante que ninguém a está simulando
    const v = [...g.villages].sort((a, b) => Math.hypot(b.x - g.colony.x, b.y - g.colony.y) - Math.hypot(a.x - g.colony.x, a.y - g.colony.y))[0];
    for (const c of g.colonists) c.x = c.fx = Math.round(g.colony.x);
    const b0 = v.built;
    const pop0 = v.pop;
    for (let i = 0; i < 4800 * 8; i++) {
      g.step();
      if (i % 100 === 0) for (const c of g.colonists) c.hunger = 100;
    }
    expect(g.npcs.filter((n) => n.village === v.id)).toHaveLength(0); // ninguém simulado: poupa processamento
    expect(v.built).toBeGreaterThan(b0);
    expect(v.pop).toBeGreaterThanOrEqual(pop0);
    g.viewer = { x: v.x, y: v.y };
    for (let i = 0; i < 400; i++) g.step();
    const folk = g.npcs.filter((n) => n.village === v.id && n.kind === 'villager').length;
    expect(folk).toBeGreaterThanOrEqual(Math.min(6, Math.round(v.pop * 0.5)));
  }, 120000);

  it('depois de pronta, a aldeia segue se expandindo em subúrbios fora da muralha', () => {
    const g = new Game(920);
    g.options.raids = 'off';
    const v = g.villages.find((k) => k.culture === 'farming') ?? g.villages[0];
    expect(v.steps.length).toBeGreaterThan(v.baseSteps);
    v.built = v.baseSteps; // como se já tivesse terminado a vila
    v.progress = 0;
    const outside = (x: number, y: number): boolean => Math.abs(x - v.x) > 24 || Math.abs(y - v.y) > 22;
    let beyond = 0;
    for (let i = 0; i < 4800 * 14; i++) {
      g.step();
      if (i % 100 === 0) for (const c of g.colonists) c.hunger = 100;
    }
    for (let y = v.y - LAND_Y; y <= v.y + LAND_Y; y++) for (let x = v.x - LAND_X; x <= v.x + LAND_X; x++) if (g.villageAt[g.world.index(x, y)] === v.id && outside(x, y)) beyond++;
    expect(v.built).toBeGreaterThan(v.baseSteps);
    expect(beyond).toBeGreaterThan(10);
    // tudo continua dentro da faixa protegida
    for (let i = 0; i < g.villageAt.length; i++) if (g.villageAt[i] === v.id) expect(g.inVillageLand(i % g.world.width, Math.floor(i / g.world.width))).toBe(true);
  }, 200000);
});

describe('saves antigos de aldeias', () => {
  it('campos novos são completados ao carregar', () => {
    const g = new Game(920);
    const snap = g.snapshot();
    for (const v of snap.villages!) {
      delete (v as Partial<typeof v>).era;
      delete (v as Partial<typeof v>).baseSteps;
      delete (v as Partial<typeof v>).gold;
      delete (v as Partial<typeof v>).lastRaid;
    }
    const k = new Game(920, snap);
    for (const v of k.villages) {
      expect(v.era).toBe(0);
      expect(v.baseSteps).toBe(v.steps.length);
      expect(v.gold).toBeGreaterThan(0);
    }
    for (let i = 0; i < 400; i++) k.step();
  });
});

import { unreachablePoints } from './village';

describe('geração: tudo na aldeia é alcançável', () => {
  it('todos os pontos de visita (portas, campos, oficinas) são alcançáveis a partir da praça, em várias sementes', () => {
    for (const seed of [920, 7, 31337]) {
      const g = new Game(seed);
      expect(g.villages.length).toBeGreaterThanOrEqual(6);
      for (const v of g.villages) {
        const bad = unreachablePoints(g, v);
        expect(bad, `${seed}:${v.name}`).toHaveLength(0);
        // o terreno do centro é todo caminhável: sem pedra nem água dentro da muralha
        for (let dy = -20; dy <= 20; dy++) for (let dx = -22; dx <= 22; dx++) {
          if ((dx * dx) / (24 * 24) + (dy * dy) / (22 * 22) > 1) continue;
          const i = g.world.index(v.x + dx, v.y + dy);
          if (g.world.structure[i] === 0 && !g.world.trees[i]) expect([2, 3, 5]).not.toContain(g.world.tiles[i]);
        }
      }
    }
  }, 120000);

  it('depois de crescer sozinha por semanas, a aldeia continua toda alcançável e com ruas', () => {
    const g = new Game(920);
    g.options.raids = 'off';
    for (let i = 0; i < 4800 * 20; i++) {
      g.step();
      if (i % 100 === 0) for (const c of g.colonists) c.hunger = 100;
    }
    for (const v of g.villages) {
      expect(unreachablePoints(g, v)).toHaveLength(0);
      let roads = 0;
      for (let dy = -22; dy <= 22; dy++) for (let dx = -24; dx <= 24; dx++) if (g.world.floor[g.world.index(v.x + dx, v.y + dy)] && g.world.structure[g.world.index(v.x + dx, v.y + dy)] === 0) roads++;
      expect(roads).toBeGreaterThan(20);
    }
  }, 300000);
});

describe('vida cotidiana nas aldeias', () => {
  const observe = (culture: string, days: number) => {
    const g = new Game(920);
    g.options.raids = 'off';
    const v = g.villages.find((k) => k.culture === culture)!;
    v.pop = 40;
    for (let i = 0; i < 4800 * 4; i++) g.step(); // algumas construções e plantações
    g.viewer = { x: v.x, y: v.y };
    const acts = new Set<string>();
    const carry = new Set<string>();
    const jobs = new Set<string>();
    let lyingNight = 0;
    let folkNight = 0;
    const cropStates = new Set<number>();
    const trees0 = nearbyTrees(g, v);
    for (let i = 0; i < Math.round(4800 * days); i++) {
      g.step();
      for (const c of g.colonists) c.hunger = 100;
      for (const f of v.fields) cropStates.add(g.world.crop[f] === 0 ? 0 : g.world.growth[f] < 200 ? 1 : 2);
      if (i % 40 === 0) {
        const h = ((g.tick % 4800) / 4800) * 24 + 6;
        for (const n of g.npcs) {
          if (n.village !== v.id || n.kind !== 'villager') continue;
          if (n.act) acts.add(n.act);
          if (n.carry) carry.add(n.carry);
          if (n.job) jobs.add(n.job);
          if (h % 24 >= 0.5 && h % 24 < 4) {
            folkNight++;
            if (n.lying) lyingNight++;
          }
        }
      }
    }
    return { g, v, acts, carry, jobs, lyingNight, folkNight, cropStates, trees0, trees1: nearbyTrees(g, v) };
  };
  const nearbyTrees = (g: Game, v: { x: number; y: number }): number => {
    let n = 0;
    for (let y = v.y - 30; y <= v.y + 28; y++) for (let x = v.x - 36; x <= v.x + 36; x++) if (g.world.trees[g.world.index(x, y)]) n++;
    return n;
  };

  it('aldeia agrícola: plantam, colhem, cortam madeira, cozinham e dormem à noite', () => {
    const r = observe('farming', 1.6);
    expect(r.acts.has('bend')).toBe(true); // lavoura
    expect(r.carry.has('wood') || r.carry.has('potato') || r.carry.has('wheat') || r.carry.size > 0).toBe(true);
    expect(r.jobs.size).toBeGreaterThanOrEqual(3);
    expect(r.folkNight).toBeGreaterThan(0);
    expect(r.lyingNight / r.folkNight).toBeGreaterThan(0.4); // a maioria dorme de madrugada
    expect(r.cropStates.size).toBeGreaterThanOrEqual(2); // a lavoura muda de estado (planta/cresce)
  }, 120000);

  it('lenhadores derrubam árvores de verdade e entregam madeira; a mata é renovada', () => {
    const g = new Game(920);
    g.options.raids = 'off';
    const v = g.villages.find((k) => k.culture === 'hunters') ?? g.villages[0];
    v.pop = 40;
    v.stock.wood = 0;
    g.viewer = { x: v.x, y: v.y };
    let breaks = 0;
    for (let i = 0; i < 4800 * 2; i++) {
      g.step();
      for (const c of g.colonists) c.hunger = 100;
      if (g.fx.length) {
        breaks += g.fx.filter((e) => e.k === 'break' && e.mat === 'wood').length;
        g.fx.length = 0;
      }
    }
    expect(breaks).toBeGreaterThan(0);
    expect(v.stock.wood).toBeGreaterThan(0);
  }, 120000);

  it('mineiros quebram pedra perto da aldeia', () => {
    const g = new Game(920);
    g.options.raids = 'off';
    const v = g.villages.find((k) => k.culture === 'mining') ?? g.villages[0];
    v.pop = 40;
    g.viewer = { x: v.x, y: v.y };
    let breaks = 0;
    for (let i = 0; i < 4800 * 2; i++) {
      g.step();
      for (const c of g.colonists) c.hunger = 100;
      if (g.fx.length) {
        breaks += g.fx.filter((e) => e.k === 'break' && e.mat === 'stone').length;
        g.fx.length = 0;
      }
    }
    expect(breaks).toBeGreaterThan(0);
  }, 120000);

  it('em festa, a aldeia se reúne na praça ao entardecer', () => {
    const g = new Game(920);
    g.options.raids = 'off';
    const v = g.villages[0];
    v.pop = 30;
    g.viewer = { x: v.x, y: v.y };
    // adianta até pouco antes das 18h do dia 3 e força a festa
    for (let i = 0; i < 4800 * 2 + 2300; i++) g.step();
    v.festivalUntil = g.tick + 800;
    for (let i = 0; i < 700; i++) g.step();
    const plaza = v.points.filter(([, k]) => k === 'plaza' || k === 'market').map(([t]) => [t % g.world.width, Math.floor(t / g.world.width)]);
    const folk = g.npcs.filter((n) => n.village === v.id && n.kind === 'villager');
    const near = folk.filter((n) => plaza.some(([x, y]) => Math.hypot(n.x - x, n.y - y) < 8)).length;
    expect(near).toBeGreaterThanOrEqual(Math.ceil(folk.length * 0.5));
  }, 120000);
});

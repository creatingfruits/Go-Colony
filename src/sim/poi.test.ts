import { describe, expect, it, vi } from 'vitest';

vi.mock('../ui/icons', () => ({ itemIcon: () => 'i.png', structIcon: () => 's.png', floorIcon: () => 'f.png', heldIcon: () => 'h.png' }));

import { Game } from './game';
import { commandOptions } from './commands';
import { describe as describeSel } from '../ui/inspect';
import { POI_INFO, updatePois, visitPoi, type PoiKind } from './poi';
import { makeMage } from './magic';

const poiOf = (g: Game, kind: PoiKind) => g.pois.find((p) => p.kind === kind)!;
const standAt = (g: Game, p: { x: number; y: number }, i = 0) => {
  const c = g.colonists[i];
  c.x = c.fx = p.x;
  c.y = c.fy = p.y + 1;
  return c;
};

describe('pontos de interesse: geração', () => {
  it('há lugares de todos os tipos, longe da colônia e das aldeias, em terreno firme', () => {
    for (const seed of [920, 5, 99]) {
      const g = new Game(seed);
      expect(g.pois.length).toBeGreaterThanOrEqual(10);
      const kinds = new Set(g.pois.map((p) => p.kind));
      expect(kinds.size).toBeGreaterThanOrEqual(8);
      for (const p of g.pois) {
        expect(Math.hypot(p.x - g.colony.x, p.y - g.colony.y)).toBeGreaterThan(50);
        expect(g.inVillageLand(p.x, p.y)).toBe(false);
        expect(g.villageAt[g.world.index(p.x, p.y)]).toBe(100 + p.id);
        expect(p.discovered).toBe(false);
        for (const q of g.pois) if (q !== p) expect(Math.hypot(q.x - p.x, q.y - p.y)).toBeGreaterThanOrEqual(36);
      }
      // nada de bandidos soltos antes de alguém chegar perto
      expect(g.enemies.filter((e) => e.poi)).toHaveLength(0);
    }
  });

  it('descobre por colono ou pela câmera; o cartão mostra a história e dá para mandar explorar', () => {
    const g = new Game(920);
    const a = g.pois[0];
    const b = g.pois[1];
    const c = standAt(g, { x: a.x + 8, y: a.y });
    for (let i = 0; i < 40; i++) g.step();
    expect(a.discovered).toBe(true);
    expect(g.events.some((e) => e.text.includes(POI_INFO[a.kind].name))).toBe(true);
    g.viewer = { x: b.x, y: b.y + 5 };
    for (let i = 0; i < 40; i++) g.step();
    expect(b.discovered).toBe(true);
    const tile = g.world.index(a.x, a.y + 1);
    const card = describeSel(g, { type: 'tile', idx: tile });
    expect(card?.title).toBe(POI_INFO[a.kind].name);
    expect(card?.actions.some((x) => x.act === 'send')).toBe(true);
    const opts = commandOptions(g, c, tile);
    expect(opts.some((o) => o.label.startsWith('Explorar'))).toBe(true);
    // lugar ainda não descoberto: nada de segredos
    const hidden = g.pois.find((p) => !p.discovered)!;
    expect(describeSel(g, { type: 'tile', idx: g.world.index(hidden.x, hidden.y + 1) })?.title).toBe('Lugar misterioso');
    expect(commandOptions(g, c, g.world.index(hidden.x, hidden.y + 1))).toHaveLength(0);
  });
});

describe('pontos de interesse: efeitos únicos', () => {
  const setup = (kind: PoiKind) => {
    const g = new Game(920);
    g.options.raids = 'off';
    const p = poiOf(g, kind);
    p.discovered = true;
    return { g, p, c: g.colonists[0] };
  };

  it('santuário abençoa e repõe a mana; é reutilizável depois de um tempo', () => {
    const { g, p, c } = setup('shrine');
    makeMage(g, c, { affinity: 'light', archetype: 'none' });
    c.magic!.mana = 0;
    visitPoi(g, p, c);
    expect(c.buffs.some((b) => b.label.includes('Abençoado'))).toBe(true);
    expect(c.magic!.mana).toBe(c.magic!.maxMana);
    const n = c.buffs.length;
    visitPoi(g, p, c); // ainda descansando
    expect(c.buffs).toHaveLength(n);
    g.tick = p.cooldown + 1;
    visitPoi(g, p, c);
    expect(c.buffs.length).toBe(n + 1);
  });

  it('fonte termal cura e anima', () => {
    const { g, p, c } = setup('spring');
    c.hp = 20;
    c.energy = 10;
    visitPoi(g, p, c);
    expect(c.hp).toBe(100);
    expect(c.energy).toBeGreaterThan(40);
  });

  it('ruínas: saque único (às vezes com emboscada)', () => {
    const { g, p, c } = setup('ruins');
    const gem0 = g.countItem('gem');
    visitPoi(g, p, c);
    expect(g.countItem('gem')).toBeGreaterThan(gem0);
    expect(p.done).toBe(true);
    const ingots = g.countItem('ingot');
    visitPoi(g, p, c);
    expect(g.countItem('ingot')).toBe(ingots);
  });

  it('eremita revela uma aldeia desconhecida na primeira visita', () => {
    const { g, p, c } = setup('hermit');
    const hidden = g.villages.filter((v) => !v.discovered).length;
    visitPoi(g, p, c);
    expect(g.villages.filter((v) => !v.discovered).length).toBe(hidden - 1);
  });

  it('caravana destruída rende moedas; acampamento rende materiais; árvore, ervas', () => {
    const a = setup('caravan');
    const gold = a.g.gold;
    visitPoi(a.g, a.p, a.c);
    expect(a.g.gold).toBeGreaterThan(gold);
    const b = setup('camp');
    const w0 = b.g.countItem('wood');
    visitPoi(b.g, b.p, b.c);
    expect(b.g.countItem('wood')).toBeGreaterThan(w0);
    const t = setup('tree');
    const h0 = t.g.countItem('herb');
    visitPoi(t.g, t.p, t.c);
    expect(t.g.countItem('herb')).toBeGreaterThan(h0);
  });

  it('círculo de pedras recarrega magos; viajante perdido vira uma oferta de colono', () => {
    const s = setup('stones');
    makeMage(s.g, s.c, { affinity: 'fire', archetype: 'none' });
    s.c.magic!.mana = 0;
    const xp = s.c.skills.magic;
    visitPoi(s.g, s.p, s.c);
    expect(s.c.magic!.mana).toBe(s.c.magic!.maxMana);
    expect(s.c.skills.magic).toBeGreaterThan(xp);
    const t = setup('traveler');
    const offers = t.g.offers.length;
    visitPoi(t.g, t.p, t.c);
    expect(t.g.offers.length).toBe(offers + 1);
    expect(t.p.done).toBe(true);
  });

  it('visitas acontecem sozinhas quando um colono chega ao centro', () => {
    const { g, p } = setup('spring');
    const c = standAt(g, p);
    c.hp = 30;
    for (let i = 0; i < 60; i++) {
      g.step();
      c.x = c.fx = p.x;
      c.y = c.fy = p.y + 1;
    }
    expect(c.hp).toBeGreaterThan(90);
    updatePois(g);
  });
});

describe('covil de bandidos', () => {
  it('bandidos aparecem na descoberta, esperam parados, atacam quem chega e deixam saque quando derrotados', () => {
    const g = new Game(920);
    g.options.raids = 'off';
    const p = poiOf(g, 'bandits');
    // descoberta pela câmera (longe): bandidos existem mas seguem parados
    g.viewer = { x: p.x, y: p.y + 12 };
    for (let i = 0; i < 60; i++) g.step();
    const band = g.enemies.filter((e) => e.poi === p.id);
    expect(band.length).toBeGreaterThanOrEqual(5);
    expect(band.every((e) => !!e.hold)).toBe(true);
    // não contam como invasão
    expect(g.raid).toBeNull();
    // um colono se aproxima: eles atacam
    const c = g.colonists[0];
    c.x = c.fx = p.x + 8;
    c.y = c.fy = p.y;
    c.hp = 100;
    g.step();
    g.step();
    for (let i = 0; i < 40; i++) g.step();
    expect(band.some((e) => !e.hold)).toBe(true);
    // derrota todos: saque
    const gold = g.gold;
    for (const e of [...band]) e.hp = 0;
    g.enemies = g.enemies.filter((e) => e.poi !== p.id);
    for (let i = 0; i < 40; i++) g.step();
    expect(p.done).toBe(true);
    expect(g.gold).toBeGreaterThan(gold);
  });

  it('o save mantém lugares descobertos, usados e bandidos', () => {
    const g = new Game(920);
    const p = poiOf(g, 'bandits');
    g.viewer = { x: p.x, y: p.y + 12 };
    for (let i = 0; i < 60; i++) g.step();
    const r = poiOf(g, 'ruins');
    r.discovered = true;
    r.done = true;
    const k = new Game(920, g.snapshot());
    expect(k.pois.map((q) => [q.discovered, q.done])).toEqual(g.pois.map((q) => [q.discovered, q.done]));
    expect(k.enemies.filter((e) => e.poi === p.id).length).toBe(g.enemies.filter((e) => e.poi === p.id).length);
    for (let i = 0; i < 100; i++) k.step();
  });
});

describe('covil revelado por outros meios', () => {
  it('se um covil é revelado (fofoca, contador de histórias), os bandidos existem e o saque não é de graça', () => {
    const g = new Game(920);
    g.options.raids = 'off';
    const p = poiOf(g, 'bandits');
    p.discovered = true; // revelado sem ninguém ter ido lá
    for (let i = 0; i < 40; i++) g.step();
    expect(p.spawned).toBe(true);
    expect(g.enemies.filter((e) => e.poi === p.id).length).toBeGreaterThanOrEqual(5);
    const gold = g.gold;
    const c = g.colonists[0];
    c.x = c.fx = p.x + 9;
    c.y = c.fy = p.y;
    g.step();
    g.step();
    expect(p.done).toBe(false);
    expect(g.gold).toBe(gold);
  });
});

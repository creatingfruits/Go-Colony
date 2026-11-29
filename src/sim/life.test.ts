import { describe, expect, it } from 'vitest';
import { Game } from './game';
import { answerLetter, pendingLetters } from './events';
import { applyVisit, spawnCaravan, spawnWanderer, worldEvent } from './life';
import { spawnNpc } from './npc';
import { stanceOf } from './village';

const fake = (g: Game, id: string) => {
  const v = g.villages[0];
  const n = spawnNpc(g, v, 'envoy', Math.round(g.colony.x), Math.round(g.colony.y));
  n.mission = { type: 'visit', until: g.tick + 999, tx: n.x, ty: n.y, payload: id };
  n.tag = '🎭 Teste';
  return n;
};

describe('visitantes errantes', () => {
  it('cada visitante tem um efeito próprio e útil', () => {
    const g = new Game(920);
    const cs = g.colonists;
    applyVisit(g, fake(g, 'bard'));
    expect(cs.every((c) => c.buffs.some((b) => b.label === 'Canção do bardo'))).toBe(true);
    cs.forEach((c) => (c.hp = 40));
    applyVisit(g, fake(g, 'healer'));
    expect(cs.every((c) => c.hp === 70)).toBe(true);
    applyVisit(g, fake(g, 'pilgrim'));
    expect(cs.every((c) => c.buffs.some((b) => b.label === 'Bênção do peregrino'))).toBe(true);
    const xp = cs.map((c) => Object.values(c.skills).reduce((a, b) => a + b, 0));
    applyVisit(g, fake(g, 'scholar'));
    expect(cs.every((c, i) => Object.values(c.skills).reduce((a, b) => a + b, 0) > xp[i])).toBe(true);
    const hidden = g.pois.filter((p) => !p.discovered).length;
    applyVisit(g, fake(g, 'storyteller'));
    expect(g.pois.filter((p) => !p.discovered).length).toBe(hidden - 1);
  });

  it('o mascate manda uma oferta que dá para comprar (ou dispensar)', () => {
    const g = new Game(920);
    const n = fake(g, 'peddler');
    applyVisit(g, n);
    const deal = pendingLetters(g).find((l) => l.kind === 'deal')!;
    expect(deal).toBeTruthy();
    g.gold = 0;
    expect(answerLetter(g, deal.id, 'buy')).toMatch(/Faltam moedas/);
    g.gold = 500;
    const item = deal.data!.item!;
    const before = g.countItem(item);
    expect(answerLetter(g, deal.id, 'buy')).toMatch(/fechado/);
    expect(g.countItem(item)).toBeGreaterThan(before);
    expect(g.gold).toBe(500 - deal.data!.amount2!);
  });

  it('um visitante vem a pé, é recebido, aplica o efeito e vai embora', () => {
    const g = new Game(920);
    g.options.raids = 'off';
    for (const v of g.villages) v.relation = 20;
    spawnWanderer(g);
    const n = g.npcs.find((k) => k.mission?.type === 'visit');
    expect(n).toBeTruthy();
    expect(n!.tag).toBeTruthy();
    let gone = false;
    for (let i = 0; i < 4000 && !gone; i++) {
      g.step();
      for (const c of g.colonists) c.hunger = 100;
      gone = !g.npcs.includes(n!);
    }
    expect(gone).toBe(true);
    expect(g.events.some((e) => /bardo|curandeiro|peregrino|erudito|contador|mascate/i.test(e.text))).toBe(true);
  }, 60000);
});

describe('caravanas entre aldeias', () => {
  it('viajam de uma aldeia a outra, trocam mercadorias e dinheiro e melhoram a relação', () => {
    const g = new Game(920);
    g.options.raids = 'off';
    for (const v of g.villages) {
      v.discovered = true;
      for (const o of g.villages) if (o !== v) v.rel[o.id] = 30;
      v.wars = [];
    }
    let made = 0;
    for (let k = 0; k < 40 && made === 0; k++) {
      spawnCaravan(g);
      made = g.npcs.filter((n) => n.mission?.type === 'travel').length;
    }
    expect(made).toBeGreaterThanOrEqual(2);
    const total = (): number => g.villages.reduce((a, v) => a + Object.values(v.stock).reduce((s, n) => s + n, 0) + v.gold, 0);
    const before = total();
    let arrived = false;
    for (let i = 0; i < 12000 && !arrived; i++) {
      g.step();
      for (const c of g.colonists) c.hunger = 100;
      arrived = !g.npcs.some((n) => n.mission?.type === 'travel');
    }
    expect(arrived).toBe(true);
    expect(g.events.some((e) => e.text.includes('caravana de'))).toBe(true);
    expect(total()).toBeGreaterThan(before * 0.9); // a troca conserva (quase) tudo; produção e consumo mexem um pouco
  }, 120000);
});

describe('colonos e aldeões', () => {
  it('conversas, presentes, lições e fofocas acontecem quando se cruzam (nas amigáveis); hostis encaram', () => {
    const g = new Game(920);
    g.options.raids = 'off';
    const v = g.villages[0];
    v.relation = 40;
    v.pop = 30;
    g.viewer = { x: v.x, y: v.y };
    for (let i = 0; i < 100; i++) g.step();
    const folk = g.npcs.filter((n) => n.village === v.id && n.kind === 'villager');
    expect(folk.length).toBeGreaterThan(2);
    const c = g.colonists[0];
    let social = 0;
    let seen = 0;
    for (let i = 0; i < 4000; i++) {
      // o colono fica ao lado de um aldeão
      const n = folk[i % folk.length];
      c.x = c.fx = n.x;
      c.y = c.fy = n.y;
      c.hunger = 100;
      c.energy = 100;
      g.step();
      if (c.social > 0) social++;
      seen = g.events.filter((e) => /ganhou .* de um aldeão|aprendeu um truque|sussurrou|contou fofocas/.test(e.text)).length;
    }
    expect(social).toBeGreaterThan(0);
    expect(seen).toBeGreaterThan(0);
    // hostil: os guardas encaram
    const h = new Game(920);
    h.options.raids = 'off';
    const hv = h.villages[0];
    hv.relation = -60;
    h.viewer = { x: hv.x, y: hv.y };
    for (let i = 0; i < 100; i++) h.step();
    const guards = h.npcs.filter((n) => n.village === hv.id && n.kind === 'guard');
    const hc = h.colonists[0];
    let glared = false;
    for (let i = 0; i < 6000 && !glared; i++) {
      const gd = guards[i % guards.length];
      hc.x = hc.fx = gd.x;
      hc.y = hc.fy = gd.y;
      hc.hunger = 100;
      h.step();
      glared = hc.buffs.some((b) => b.label.startsWith('Encarado'));
    }
    expect(glared).toBe(true);
  }, 120000);
});

describe('acontecimentos do mundo', () => {
  it('todos os eventos rodam sem quebrar e deixam rastro no registro', () => {
    for (let s = 0; s < 40; s++) {
      const g = new Game(920 + s);
      g.options.raids = 'off';
      for (const v of g.villages) v.discovered = true;
      const logs = g.events.length;
      for (let k = 0; k < 6; k++) worldEvent(g);
      expect(g.events.length).toBeGreaterThan(logs);
      for (const v of g.villages) {
        expect(v.pop).toBeGreaterThanOrEqual(4);
        expect(Number.isFinite(v.gold)).toBe(true);
        expect(stanceOf(v)).toBeTruthy();
      }
    }
  }, 120000);

  it('ao longo de semanas o mundo produz visitantes, caravanas e notícias sem travar', () => {
    const g = new Game(920);
    g.options.raids = 'off';
    for (const v of g.villages) {
      v.discovered = true;
      v.relation = Math.max(v.relation, 10);
    }
    const kinds = new Set<string>();
    const t0 = performance.now();
    for (let i = 0; i < 4800 * 12; i++) {
      g.step();
      if (i % 100 === 0) for (const c of g.colonists) c.hunger = 100;
      if (i % 50 === 0) for (const n of g.npcs) if (n.mission) kinds.add(n.mission.type);
    }
    expect(kinds.has('visit') || kinds.has('travel')).toBe(true);
    expect((performance.now() - t0) / (4800 * 12)).toBeLessThan(1.5); // ms por tick
    expect(g.events.length).toBeGreaterThan(10);
  }, 300000);
});

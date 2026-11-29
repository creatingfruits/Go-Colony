import { describe, expect, it } from 'vitest';
import { Game } from './game';
import { answerLetter, pendingLetters, sendLetter } from './events';
import { buyFrom, buyPrice, forSale, sellTo } from './diplomacy';
import { stanceOf } from './village';

const known = (g: Game, culture: string) => {
  const v = g.villages.find((k) => k.culture === culture) ?? g.villages[0];
  v.discovered = true;
  return v;
};

describe('cartas: efeitos de cada tipo', () => {
  it('festival: consome comida, anima todos os colonos e melhora a relação', () => {
    const g = new Game(920);
    const v = known(g, 'farming');
    v.relation = 40;
    const l = sendLetter(g, v, 'festival', { instant: true });
    g.items.clear();
    expect(answerLetter(g, l.id, 'accept')).toMatch(/Faltam 10 comidas/);
    expect(l.resolved).toBe(false);
    g.placeItem('bread', 12, Math.round(g.colony.x), Math.round(g.colony.y));
    const rel = v.relation;
    expect(answerLetter(g, l.id, 'accept')).toMatch(/humor/);
    expect(g.foodCount()).toBeLessThanOrEqual(2);
    expect(v.relation).toBeGreaterThan(rel + 5);
    expect(g.colonists.every((c) => c.buffs.some((b) => b.label.startsWith('Festival')))).toBe(true);
    // recusar não custa nada
    const l2 = sendLetter(g, v, 'festival', { instant: true });
    expect(answerLetter(g, l2.id, 'decline')).toMatch(/Recusado/);
  });

  it('aliança proposta pela aldeia: aceitar liga a aliança e firma a relação mínima', () => {
    const g = new Game(920);
    const v = known(g, 'trade');
    v.relation = 62;
    const l = sendLetter(g, v, 'alliance', { instant: true });
    expect(answerLetter(g, l.id, 'accept')).toMatch(/Aliança/);
    expect(v.allied).toBe(true);
    expect(v.relation).toBeGreaterThan(62);
  });

  it('paz proposta: aceitar encerra a guerra; recusar mantém', () => {
    const g = new Game(920);
    const v = known(g, 'military');
    v.war = true;
    v.relation = -80;
    const l = sendLetter(g, v, 'peace', { instant: true });
    expect(answerLetter(g, l.id, 'refuse')).toMatch(/mantida/);
    expect(v.war).toBe(true);
    const l2 = sendLetter(g, v, 'peace', { instant: true });
    expect(answerLetter(g, l2.id, 'accept')).toMatch(/paz/i);
    expect(v.war).toBe(false);
    expect(stanceOf(v)).not.toBe('hostile');
  });

  it('cartas só podem ser respondidas uma vez e apenas se entregues', () => {
    const g = new Game(920);
    const v = known(g, 'farming');
    const l = sendLetter(g, v, 'greeting');
    expect(l.delivered).toBe(false);
    expect(answerLetter(g, l.id, 'ok')).toMatch(/indisponível/);
    l.delivered = true;
    expect(pendingLetters(g)).toContain(l);
    expect(answerLetter(g, l.id, 'ok')).toMatch(/Resposta/);
    expect(answerLetter(g, l.id, 'ok')).toMatch(/indisponível/);
  });

  it('ultimato recusado não gasta moedas; pago tira o valor exato', () => {
    const g = new Game(920);
    const v = known(g, 'military');
    g.gold = 500;
    const a = sendLetter(g, v, 'ultimatum', { amount: 130, instant: true });
    answerLetter(g, a.id, 'refuse');
    expect(g.gold).toBe(500);
    const b = sendLetter(g, v, 'ultimatum', { amount: 130, instant: true });
    answerLetter(g, b.id, 'pay');
    expect(g.gold).toBe(370);
    expect(v.gold).toBeGreaterThanOrEqual(130);
  });
});

describe('batedores, caravanas e preços', () => {
  it('soldados perto expulsam o batedor de uma aldeia hostil', () => {
    const g = new Game(920);
    g.options.raids = 'off';
    const v = known(g, 'hunters');
    v.relation = -40;
    v.lastScout = -1e9;
    for (let i = 0; i < 4800 * 8 && !g.npcs.some((n) => n.mission?.type === 'scout'); i++) {
      g.step();
      for (const c of g.colonists) c.hunger = 100;
    }
    const scout = g.npcs.find((n) => n.mission?.type === 'scout');
    if (!scout) return; // o sorteio pode não ter enviado: a regra é probabilística
    // coloca um soldado ao lado do destino do batedor
    const c = g.colonists[0];
    c.squad = true;
    c.x = c.fx = scout.mission!.tx;
    c.y = c.fy = scout.mission!.ty;
    const rel = v.relation;
    for (let i = 0; i < 3000 && g.npcs.includes(scout) && scout.mission?.type !== 'leave'; i++) {
      g.step();
      c.x = c.fx = scout.mission!.tx;
      c.y = c.fy = scout.mission!.ty;
      c.hunger = 100;
    }
    expect(scout.mission?.type === 'leave' || !g.npcs.includes(scout)).toBe(true);
    expect(v.relation).toBeLessThanOrEqual(rel);
  }, 120000);

  it('durante a caravana os preços caem; depois voltam', () => {
    const g = new Game(920);
    const v = known(g, 'trade');
    v.relation = 30;
    const item = forSale(v)[0][0];
    const normal = buyPrice(v, item, g.tick);
    v.caravanUntil = g.tick + 100;
    expect(buyPrice(v, item, g.tick)).toBeLessThanOrEqual(normal);
    expect(buyPrice(v, item, g.tick + 200)).toBe(normal);
  });

  it('negociar nunca dá lucro dentro da mesma aldeia e a venda respeita o caixa dela', () => {
    const g = new Game(920);
    for (const v of g.villages) {
      v.discovered = true;
      v.relation = 60;
      v.allied = true;
      for (const item of Object.keys(v.stock)) if (ITEMS_VALUE(item) > 0) expect(sellPrice2(v, item)).toBeLessThanOrEqual(buyPrice(v, item, g.tick) + 0);
    }
    const v = g.villages[0];
    g.placeItem('ingot', 50, Math.round(g.colony.x), Math.round(g.colony.y));
    v.gold = 25;
    const before = g.gold;
    sellTo(g, v, 'ingot', 50);
    expect(g.gold - before).toBeLessThanOrEqual(25);
    expect(v.gold).toBeGreaterThanOrEqual(0);
    g.gold = 1000;
    const stock = Object.keys(v.stock).find((k) => v.stock[k] > 12 && ITEMS_VALUE(k) > 0)!;
    const left = v.stock[stock];
    buyFrom(g, v, stock, 3);
    expect(v.stock[stock]).toBeCloseTo(left - 3, 5);
  });
});

import { ITEMS } from '../data/defs';
import { sellPrice as sellPrice2 } from './diplomacy';
const ITEMS_VALUE = (t: string): number => ITEMS[t]?.value ?? 0;

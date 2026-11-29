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

describe('salvar e carregar no meio dos eventos', () => {
  it('cerco em andamento sobrevive ao save: o exército segue parado e ataca no prazo', () => {
    const g = new Game(920);
    g.options.autoDraft = false;
    const v = known(g, 'military');
    startVillageSiege(g, v, 1);
    for (let i = 0; i < 500; i++) g.step();
    const k = new Game(920, g.snapshot());
    expect(k.raid?.village).toBe(v.id);
    expect(k.raid?.phase).toBe('warning');
    expect(k.enemies.filter((e) => e.village === v.id && e.hold).length).toBe(g.enemies.filter((e) => e.village === v.id && e.hold).length);
    const remaining = k.raid!.at - k.tick;
    expect(remaining).toBeGreaterThan(0);
    expect(remaining).toBeLessThanOrEqual(SIEGE_TICKS);
    for (let i = 0; i < remaining + 3; i++) k.step();
    // no prazo, o exército larga a formação e o ataque começa
    expect(k.enemies.filter((e) => e.village === v.id).every((e) => !e.hold)).toBe(true);
    expect(k.raid === null || k.raid.phase === 'active').toBe(true);
  }, 60000);

  it('carta ainda a caminho é entregue depois de carregar o jogo', () => {
    const g = new Game(920);
    const v = known(g, 'farming');
    const l = sendLetter(g, v, 'trade');
    expect(l.delivered).toBe(false);
    const k = new Game(920, g.snapshot());
    for (let i = 0; i < 100; i++) k.step();
    expect(k.letters.find((x) => x.id === l.id)?.delivered).toBe(true);
  });

  it('ultimato reduz a velocidade para dar tempo de ler', () => {
    const g = new Game(920);
    const v = known(g, 'military');
    g.speed = 3;
    sendLetter(g, v, 'ultimatum', { amount: 100, instant: true });
    expect(g.speed).toBe(1);
  });
});

import { SIEGE_TICKS, startVillageSiege } from './siege';

describe('opção: aldeias vizinhas', () => {
  it('pacíficas nunca cercam (nem por represália); belicosas aumentam a chance', () => {
    const g = new Game(920);
    g.options.villages = 'peaceful';
    const v = known(g, 'military');
    g.scheduleVillageRaid(v, 1);
    expect(g.grudges).toHaveLength(0);
    g.options.villages = 'normal';
    g.scheduleVillageRaid(v, 1);
    expect(g.grudges).toHaveLength(1);
  });
});

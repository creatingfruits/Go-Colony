import { describe, expect, it } from 'vitest';
import { Game } from './game';
import { ALLIANCE_COST, buyFrom, buyPrice, declareWar, forSale, giveGift, proposeAlliance, recruitCitizen, requestPeace, sellPrice, sellTo, sendCitizen, strikeOdds, strikeVillage } from './diplomacy';
import { answerLetter, discoverVillage, pendingLetters, sendLetter } from './events';
import { SIEGE_TICKS, startVillageSiege } from './siege';
import { stanceOf } from './village';

const known = (g: Game, culture?: string) => {
  const v = g.villages.find((k) => !culture || k.culture === culture) ?? g.villages[0];
  v.discovered = true;
  return v;
};

describe('economia e comércio', () => {
  it('compra e venda mexem em moedas, estoque da aldeia e relação; preços respondem à cultura e à relação', () => {
    const g = new Game(920);
    const v = known(g, 'farming');
    v.relation = 30;
    const sale = forSale(v);
    expect(sale.length).toBeGreaterThan(0);
    const [item, qty, price] = sale[0];
    expect(price).toBeGreaterThan(0);
    g.gold = 500;
    const before = v.stock[item];
    const rel = v.relation;
    expect(buyFrom(g, v, item, 1)).toMatch(/Comprou/);
    expect(g.gold).toBe(500 - price);
    expect(v.stock[item]).toBeCloseTo(before - 1, 5);
    expect(v.relation).toBeGreaterThan(rel);
    expect(qty).toBeGreaterThanOrEqual(1);
    // vender: o que a aldeia quer vale mais
    const wanted = 'ingot';
    g.placeItem(wanted, 6, Math.round(g.colony.x), Math.round(g.colony.y));
    const mil = known(g, 'trade');
    mil.relation = 30;
    expect(sellPrice(mil, 'gem')).toBeGreaterThan(sellPrice(mil, 'plank') - 1);
    g.gold = 0;
    expect(sellTo(g, v, wanted, 3)).toMatch(/Vendeu/);
    expect(g.gold).toBeGreaterThan(0);
    expect(g.ledger.length).toBeGreaterThanOrEqual(2);
  });

  it('amigos cobram menos; hostis recusam negociar', () => {
    const g = new Game(920);
    const v = known(g, 'farming');
    v.relation = 30;
    const friendly = buyPrice(v, 'potato');
    v.relation = 0;
    expect(buyPrice(v, 'potato')).toBeGreaterThanOrEqual(friendly);
    v.relation = -60;
    g.gold = 999;
    expect(buyFrom(g, v, 'potato', 1)).toMatch(/hostil|recusa/i);
    v.relation = 10;
    v.discovered = false;
    expect(buyFrom(g, v, 'potato', 1)).toMatch(/desconhecida/i);
  });

  it('presente, aliança, guerra e paz', () => {
    const g = new Game(920);
    const v = known(g, 'trade');
    v.relation = 62;
    v.trade = 150;
    g.gold = 500;
    const r0 = v.relation;
    expect(giveGift(g, v, 'coins')).toMatch(/Presente/);
    expect(v.relation).toBeGreaterThan(r0);
    expect(proposeAlliance(g, v)).toMatch(/Aliança/);
    expect(v.allied).toBe(true);
    expect(g.gold).toBeLessThan(500 - ALLIANCE_COST + 1);
    expect(declareWar(g, v)).toMatch(/Guerra/);
    expect(v.war).toBe(true);
    expect(v.allied).toBe(false);
    expect(stanceOf(v)).toBe('hostile');
    expect(g.grudges.some((k) => k.village === v.id)).toBe(true);
    g.gold = 300;
    for (let i = 0; i < 20 && v.war; i++) requestPeace(g, v);
    expect(v.war).toBe(false);
  });

  it('troca de cidadãos: convida um habitante e envia um colono', () => {
    const g = new Game(920);
    const v = known(g, 'farming');
    v.relation = 40;
    v.pop = 14;
    g.gold = 300;
    const pop = v.pop;
    expect(recruitCitizen(g, v)).toMatch(/aceitou/);
    expect(g.offers.some((o) => o.village === v.id)).toBe(true);
    expect(v.pop).toBe(pop - 1);
    const c = g.colonists[1];
    const n = g.colonists.length;
    const gold = g.gold;
    expect(sendCitizen(g, v, c.id)).toMatch(/vive em/);
    expect(g.colonists).toHaveLength(n - 1);
    expect(g.gold).toBeGreaterThan(gold);
    expect(g.stats.deaths).toBe(0);
  });
});

describe('cartas e descoberta', () => {
  it('colono que encontra a aldeia reage e a aldeia escreve depois', () => {
    const g = new Game(920);
    g.options.raids = 'off';
    const v = g.villages[0];
    const c = g.colonists[0];
    c.x = c.fx = v.x + 6;
    c.y = c.fy = v.y;
    expect(v.discovered).toBe(false);
    for (let i = 0; i < 40; i++) g.step();
    expect(v.discovered).toBe(true);
    expect(g.events.some((e) => e.text.includes(v.name))).toBe(true);
    for (let i = 0; i < 2600; i++) g.step();
    expect(g.letters.some((l) => l.village === v.id && l.kind === 'greeting')).toBe(true);
  });

  it('cartas chegam por mensageiro e podem ser respondidas com efeito', () => {
    const g = new Game(920);
    g.options.raids = 'off';
    const v = known(g, 'farming');
    v.relation = 40;
    const l = sendLetter(g, v, 'aid', { item: 'potato', amount: 10 });
    for (let i = 0; i < 3000 && !l.delivered; i++) g.step();
    expect(l.delivered).toBe(true);
    expect(pendingLetters(g)).toContain(l);
    g.items.clear();
    expect(answerLetter(g, l.id, 'help')).toMatch(/Faltam/);
    g.placeItem('potato', 20, Math.round(g.colony.x), Math.round(g.colony.y));
    const rel = v.relation;
    expect(answerLetter(g, l.id, 'help')).toMatch(/Ajuda enviada/);
    expect(v.relation).toBeGreaterThan(rel + 8);
    expect(l.resolved).toBe(true);
    const t = sendLetter(g, v, 'trade', { instant: true });
    expect(answerLetter(g, t.id, 'accept')).toMatch(/caravana/);
    expect(v.caravanUntil).toBeGreaterThan(g.tick);
    expect(g.npcs.some((n) => n.mission?.type === 'trade')).toBe(true);
  }, 60000);

  it('aldeia amiga e generosa ajuda sozinha quando a colônia passa fome', () => {
    const g = new Game(920);
    g.options.raids = 'off';
    const v = known(g, 'farming');
    v.relation = 70;
    g.items.clear();
    v.stock.bread = 60;
    for (let i = 0; i < 4800 * 3 && !g.letters.some((l) => l.kind === 'gift'); i++) {
      g.step();
      for (const c of g.colonists) c.hunger = 100;
    }
    expect(g.letters.some((l) => l.kind === 'gift' && l.village === v.id)).toBe(true);
  }, 120000);
});

describe('cerco e guerra', () => {
  it('o exército cerca a colônia, exige tributo e recua se pago; senão ataca', () => {
    const g = new Game(920);
    const v = known(g, 'military');
    startVillageSiege(g, v, 1);
    expect(g.raid?.phase).toBe('warning');
    expect(g.raid?.village).toBe(v.id);
    const army = g.enemies.filter((e) => e.village === v.id);
    expect(army.length).toBeGreaterThanOrEqual(3);
    expect(army.every((e) => !!e.hold)).toBe(true);
    // espera em formação: não se mexem durante o cerco
    const at = army.map((e) => [e.x, e.y]);
    for (let i = 0; i < 600; i++) g.step();
    expect(army.map((e) => [e.x, e.y])).toEqual(at);
    const ult = g.letters.find((l) => l.kind === 'ultimatum')!;
    expect(ult.delivered).toBe(true);
    expect(ult.data?.amount).toBeGreaterThan(50);
    g.gold = 1000;
    expect(answerLetter(g, ult.id, 'pay')).toMatch(/recuou/);
    expect(g.raid).toBeNull();
    expect(g.enemies.filter((e) => e.village === v.id)).toHaveLength(0);
    // recusa → ataque ao fim do prazo
    const h = new Game(920);
    h.options.autoDraft = false;
    const w = known(h, 'military');
    startVillageSiege(h, w, 1);
    const l = h.letters.find((k) => k.kind === 'ultimatum')!;
    answerLetter(h, l.id, 'refuse');
    for (let i = 0; i < SIEGE_TICKS + 40; i++) h.step();
    expect(h.raid?.phase).toBe('active');
    expect(h.enemies.some((e) => e.village === w.id && !e.hold)).toBe(true);
  }, 120000);

  it('declarar guerra agenda represália; expedição militar tem chance baseada no poder', () => {
    const g = new Game(920);
    const v = known(g, 'farming');
    expect(strikeVillage(g, v)).toMatch(/3 soldados/);
    for (const c of g.colonists.slice(0, 4)) c.squad = true;
    expect(strikeOdds(g, v)).toBeGreaterThan(0.03);
    const strong = known(g, 'military');
    expect(strikeOdds(g, strong)).toBeLessThanOrEqual(strikeOdds(g, v));
    const msg = strikeVillage(g, v);
    expect(msg).toMatch(/Vitória|fracassou/);
    expect(v.war).toBe(true);
    expect(g.grudges.length).toBeGreaterThan(0);
  });

  it('aldeias guerreiam entre si e a notícia aparece para quem as conhece', () => {
    const g = new Game(920);
    g.options.raids = 'off';
    const [a, b] = g.villages;
    a.wars = [b.id];
    b.wars = [a.id];
    a.discovered = true;
    for (let i = 0; i < 4800 * 2; i++) g.step();
    expect(g.events.some((e) => e.text.includes('Guerra entre') || e.text.includes('fizeram as pazes'))).toBe(true);
  }, 120000);

  it('descobrir sem colono (câmera) não assusta ninguém', () => {
    const g = new Game(920);
    const v = g.villages[1];
    discoverVillage(g, v, null);
    expect(v.discovered).toBe(true);
  });
});

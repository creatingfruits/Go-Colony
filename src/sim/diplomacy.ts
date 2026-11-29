import { CULTURES, type Stance } from '../data/villages';
import { ITEMS, ROLE_NAME, type Role } from '../data/defs';
import { DAY_TICKS } from './common';
import type { Game } from './game';
import { armorReduction, weaponOf } from './gear';
import { stanceOf, villageStrength, type Village } from './village';

/**
 * Relações com as aldeias: descoberta, comércio e economia (moedas, preços), presentes, alianças,
 * guerra e paz, troca de cidadãos e expedições militares.
 */

export interface LedgerEntry {
  tick: number;
  text: string;
  amount: number;
}

export const clampRel = (n: number): number => Math.max(-100, Math.min(100, n));

/** Aplica uma mudança de relação (e a registra se for grande). */
export function addRelation(g: Game, v: Village, delta: number, why?: string): void {
  const before = stanceOf(v);
  v.relation = clampRel(v.relation + delta);
  if (v.allied && v.relation < 30) {
    v.allied = false;
    g.log(`${v.name} rompeu a aliança com a colônia.`, 'bad');
  }
  const after = stanceOf(v);
  if (before !== after && v.discovered) {
    const msg: Record<Stance, string> = {
      friendly: `${v.name} agora vê a colônia com amizade.`,
      neutral: `${v.name} esfriou as relações: agora é neutra.`,
      hostile: `${v.name} ficou hostil à colônia!`,
    };
    g.log(`${CULTURES[v.culture].icon} ${msg[after]}${why ? ` (${why})` : ''}`, after === 'hostile' ? 'bad' : 'good');
  }
}

export function ledger(g: Game, text: string, amount: number): void {
  g.ledger.unshift({ tick: g.tick, text, amount });
  if (g.ledger.length > 60) g.ledger.length = 60;
}

/** Entradas e saídas das últimas 24h do jogo. */
export function dayFlow(g: Game): { income: number; spent: number } {
  let income = 0;
  let spent = 0;
  for (const e of g.ledger) {
    if (g.tick - e.tick > DAY_TICKS) break;
    if (e.amount > 0) income += e.amount;
    else spent -= e.amount;
  }
  return { income, spent };
}

// ------------------------------------------------------------------ comércio

/** A aldeia aceita negociar? (null = sim) */
export function tradeBlock(v: Village): string | null {
  if (!v.discovered) return 'Aldeia desconhecida.';
  if (v.war) return 'Estamos em guerra: ninguém negocia.';
  if (stanceOf(v) === 'hostile') return 'A aldeia hostil recusa negociar.';
  return null;
}

/** Quanto a aldeia gosta de negociar (menor = preços melhores para o jogador). */
const tradeMod = (v: Village): number => (v.allied ? 0.8 : v.relation >= 50 ? 0.88 : v.relation >= 25 ? 0.94 : 1.1);

/** Reserva que a aldeia nunca vende (comida para o próprio povo). */
const reserve = (v: Village, item: string): number => (ITEMS[item]?.food && !ITEMS[item].mood ? Math.ceil(v.pop * 1.2) : 0);

/** Preço para COMPRAR da aldeia (por unidade). */
export function buyPrice(v: Village, item: string, now = 0): number {
  const c = CULTURES[v.culture];
  const stock = v.stock[item] ?? 0;
  const scarcity = Math.max(0.8, Math.min(1.5, 1.4 - stock / 70));
  const caravan = v.caravanUntil > now ? 0.9 : 1; // caravana na colônia: preços melhores
  return Math.max(1, Math.ceil(ITEMS[item].value * c.sellMult * tradeMod(v) * scarcity * caravan));
}

/** Preço que a aldeia PAGA por unidade quando o jogador vende. */
export function sellPrice(v: Village, item: string): number {
  const c = CULTURES[v.culture];
  const want = c.wants.includes(item) ? 1.35 : 1;
  const stock = v.stock[item] ?? 0;
  const glut = Math.max(0.7, Math.min(1.15, 1.2 - stock / 120));
  const friend = v.allied ? 1.15 : v.relation >= 50 ? 1.08 : v.relation >= 25 ? 1.04 : 0.95;
  const raw = Math.floor(ITEMS[item].value * c.buyMult * want * glut * friend);
  // Margem da casa: nunca paga mais que 75% do preço pelo qual venderia o mesmo item (sem moedeiro infinito).
  return Math.max(1, Math.min(raw, Math.floor(buyPrice(v, item, Infinity) * 0.75)));
}

/** O que a aldeia vende agora: [item, quantidade, preço]. */
export function forSale(v: Village, now = 0): Array<[string, number, number]> {
  const out: Array<[string, number, number]> = [];
  for (const item of Object.keys(v.stock)) {
    if (!ITEMS[item]) continue;
    const qty = Math.floor(v.stock[item] - reserve(v, item));
    if (qty >= 1) out.push([item, qty, buyPrice(v, item, now)]);
  }
  return out.sort((a, b) => ITEMS[b[0]].value - ITEMS[a[0]].value);
}

/** Onde as compras são entregues (zona de estoque ou centro da colônia). */
function dropPoint(g: Game): { x: number; y: number } {
  const t = g.cache.stock[0];
  if (t !== undefined) return { x: t % g.world.width, y: Math.floor(t / g.world.width) };
  return { x: Math.round(g.colony.x), y: Math.round(g.colony.y) };
}

export function buyFrom(g: Game, v: Village, item: string, qty: number): string {
  const block = tradeBlock(v);
  if (block) return block;
  const avail = Math.floor((v.stock[item] ?? 0) - reserve(v, item));
  const n = Math.min(qty, avail);
  if (n < 1) return 'A aldeia não tem mais disso para vender.';
  const price = buyPrice(v, item, g.tick);
  const cost = price * n;
  if (g.gold < cost) return `Faltam moedas (${cost}).`;
  g.gold -= cost;
  v.gold += cost;
  v.stock[item] -= n;
  v.trade += cost;
  const at = dropPoint(g);
  g.produce(item, n, at.x, at.y);
  ledger(g, `Comprou ${n}× ${ITEMS[item].name} de ${v.name}`, -cost);
  if (v.relation < 65) addRelation(g, v, Math.min(1.2, cost / 60));
  v.contact = g.tick;
  return `Comprou ${n}× ${ITEMS[item].name} por ${cost} 🪙`;
}

export function sellTo(g: Game, v: Village, item: string, qty: number): string {
  const block = tradeBlock(v);
  if (block) return block;
  const have = g.countItem(item);
  const price = sellPrice(v, item);
  const n = Math.min(qty, have, Math.floor(v.gold / price));
  if (have < 1) return 'Você não tem esse item no estoque.';
  if (n < 1) return 'A aldeia não tem moedas para pagar isso agora.';
  if (!g.consume(item, n)) return 'Não foi possível retirar do estoque.';
  const gain = price * n;
  v.gold -= gain;
  g.gold += gain;
  v.stock[item] = Math.min(400, (v.stock[item] ?? 0) + n);
  v.trade += gain;
  ledger(g, `Vendeu ${n}× ${ITEMS[item].name} a ${v.name}`, gain);
  if (v.relation < 65) addRelation(g, v, Math.min(1.4, gain / 60));
  v.contact = g.tick;
  return `Vendeu ${n}× ${ITEMS[item].name} por ${gain} 🪙`;
}

// ------------------------------------------------------------------ diplomacia

/** Presente em moedas ou nos itens que a aldeia mais quer. */
export function giveGift(g: Game, v: Village, kind: 'coins' | 'wanted'): string {
  if (!v.discovered) return 'Aldeia desconhecida.';
  if (v.war) return 'Em guerra, os presentes são recusados.';
  if (g.tick - v.lastGift < DAY_TICKS / 2) return 'Eles ainda estão agradecendo o último presente.';
  if (kind === 'coins') {
    if (g.gold < 30) return 'Faltam moedas (30).';
    g.gold -= 30;
    ledger(g, `Presente a ${v.name}`, -30);
    addRelation(g, v, 5, 'presente');
  } else {
    const want = CULTURES[v.culture].wants.find((t) => g.countItem(t) >= 4);
    if (!want) return 'Você não tem o que eles mais querem (4 unidades).';
    g.consume(want, 4);
    v.stock[want] = (v.stock[want] ?? 0) + 4;
    ledger(g, `Presente a ${v.name}: 4× ${ITEMS[want].name}`, 0);
    addRelation(g, v, 4 + Math.min(6, (ITEMS[want].value * 4) / 20), 'presente querido');
  }
  v.lastGift = g.tick;
  v.contact = g.tick;
  return 'Presente entregue. A aldeia gostou!';
}

/** Pede ajuda a uma aldeia amiga: ela manda suprimentos (custa um pouco de boa vontade). */
export function requestAid(g: Game, v: Village): string {
  if (!v.discovered) return 'Aldeia desconhecida.';
  if (stanceOf(v) !== 'friendly') return 'Só aldeias amigas ajudam.';
  if (g.tick - v.lastGift < DAY_TICKS) return 'Já ajudamos há pouco. Volte amanhã.';
  const items = Object.keys(v.stock)
    .filter((t) => ITEMS[t] && v.stock[t] >= 6 && ITEMS[t].value > 0)
    .sort((a, b) => (ITEMS[b].food ? 1 : 0) - (ITEMS[a].food ? 1 : 0) || (v.stock[b] ?? 0) - (v.stock[a] ?? 0));
  if (items.length === 0) return 'A aldeia não tem o que ofertar agora.';
  const at = dropPoint(g);
  const pick = items.slice(0, 2);
  for (const t of pick) {
    const n = Math.min(8, Math.floor(v.stock[t] / 2));
    v.stock[t] -= n;
    g.produce(t, n, at.x, at.y);
  }
  v.lastGift = g.tick;
  addRelation(g, v, -4);
  ledger(g, `Ajuda de ${v.name}`, 0);
  return `${v.name} enviou ${pick.map((t) => ITEMS[t].name).join(' e ')}.`;
}

export const ALLIANCE_COST = 120;

export function proposeAlliance(g: Game, v: Village): string {
  if (!v.discovered) return 'Aldeia desconhecida.';
  if (v.allied) return 'Já somos aliados.';
  if (v.war) return 'Em guerra não há aliança.';
  if (v.relation < 55) return 'A relação ainda não é forte o bastante (55).';
  if (v.trade < 100) return 'Negocie mais (100 moedas) para ganhar confiança.';
  if (g.gold < ALLIANCE_COST) return `Faltam moedas (${ALLIANCE_COST}).`;
  g.gold -= ALLIANCE_COST;
  ledger(g, `Aliança com ${v.name}`, -ALLIANCE_COST);
  v.allied = true;
  addRelation(g, v, 10);
  g.log(`🤝 Aliança com ${v.name}! Preços melhores, ajuda sem pedir e avisos de perigo.`, 'good');
  return 'Aliança firmada!';
}

export function declareWar(g: Game, v: Village): string {
  if (!v.discovered) return 'Aldeia desconhecida.';
  if (v.war) return 'Já estamos em guerra.';
  v.war = true;
  v.allied = false;
  v.relation = Math.min(v.relation, -75);
  g.log(`⚔️ A colônia declarou guerra a ${v.name}! Esperem represálias.`, 'bad');
  // Quem era amigo da vítima fica contra a colônia.
  for (const o of g.villages) {
    if (o === v) continue;
    const bond = v.rel[o.id] ?? 0;
    if (bond >= 30) addRelation(g, o, -Math.round(bond / 5));
  }
  g.scheduleVillageRaid(v, 0.4);
  return 'Guerra declarada.';
}

export const PEACE_COST = 100;

export function requestPeace(g: Game, v: Village): string {
  if (!v.war) return 'Não há guerra.';
  if (g.gold < PEACE_COST) return `Faltam moedas para o tributo (${PEACE_COST}).`;
  const stubborn = CULTURES[v.culture].aggression + (v.culture === 'mining' ? 0.2 : 0);
  if (g.vrng.next() < stubborn * 0.7 && v.relation < -85) return `${v.name} recusou a paz por enquanto.`;
  g.gold -= PEACE_COST;
  ledger(g, `Tributo de paz a ${v.name}`, -PEACE_COST);
  v.gold += PEACE_COST;
  v.war = false;
  v.relation = Math.max(v.relation, -20);
  g.log(`🕊️ Paz com ${v.name}.`, 'good');
  return 'A paz foi aceita.';
}

// ------------------------------------------------------------------ cidadãos

const PREFERRED_ROLE: Record<string, Role> = { military: 'soldier', trade: 'crafter', farming: 'farmer', arcane: 'mage', mining: 'miner', hunters: 'fisher' };
export const CITIZEN_COST = 70;

/** Convida um habitante da aldeia para a colônia (paga um bônus e a oferta chega como viajante). */
export function recruitCitizen(g: Game, v: Village): string {
  if (!v.discovered) return 'Aldeia desconhecida.';
  if (v.war || stanceOf(v) === 'hostile') return 'Eles não deixariam ninguém partir.';
  if (v.relation < 10) return 'Ainda não confiam o bastante (relação 10).';
  if (v.pop <= 8) return 'A aldeia é pequena demais para ceder gente.';
  if (g.colonists.length + g.offers.length >= g.options.maxColonists) return 'A colônia já está cheia.';
  if (g.gold < CITIZEN_COST) return `Faltam moedas (${CITIZEN_COST}).`;
  g.gold -= CITIZEN_COST;
  v.gold += CITIZEN_COST;
  v.pop--;
  ledger(g, `Cidadão de ${v.name}`, -CITIZEN_COST);
  const role = PREFERRED_ROLE[v.culture] ?? 'hauler';
  const offer = g.makeOffer('wanderer', role);
  offer.village = v.id;
  g.alert('visitor', `${offer.name} (${ROLE_NAME[role].toLowerCase()}) de ${v.name} quer se juntar à colônia!`);
  addRelation(g, v, 2);
  return `${offer.name} aceitou o convite. Veja os viajantes (👤).`;
}

/** Envia um colono para viver na aldeia (ela paga um bônus e a relação melhora). */
export function sendCitizen(g: Game, v: Village, colonistId: number): string {
  if (!v.discovered) return 'Aldeia desconhecida.';
  if (v.war || stanceOf(v) === 'hostile') return 'Eles não aceitariam.';
  const c = g.colonists.find((k) => k.id === colonistId);
  if (!c) return 'Colono não encontrado.';
  if (g.colonists.length <= 3) return 'A colônia precisa de pelo menos 3 colonos.';
  g.removeColonist(c, `${c.name} foi viver em ${v.name}.`);
  v.pop++;
  const pay = 30 + Math.round(c.skills[Object.keys(c.skills)[0] as keyof typeof c.skills] / 20);
  g.gold += pay;
  ledger(g, `${c.name} foi para ${v.name}`, pay);
  addRelation(g, v, 10, 'cidadão enviado');
  return `${c.name} agora vive em ${v.name}. Eles pagaram ${pay} 🪙.`;
}

// ------------------------------------------------------------------ expedição militar

/** Poder de combate da esquadra da colônia (aproximado). */
export function squadPower(g: Game): number {
  let p = 0;
  for (const c of g.colonists) {
    if (!c.squad || c.hp < 40) continue;
    const wp = weaponOf(c);
    const atk = (wp.dmg / Math.max(6, wp.cd)) * 10;
    p += atk * (0.6 + 0.8 * (1 / (1 - armorReduction(c)) - 0.9)) * (c.hp / 100) * (c.magic ? 1.3 : 1);
  }
  return Math.round(p * 10) / 10;
}

export function villagePower(v: Village): number {
  return Math.round(villageStrength(v) * 7 * 10) / 10;
}

/** Chance de vitória de uma expedição contra a aldeia. */
export function strikeOdds(g: Game, v: Village): number {
  const r = squadPower(g) / Math.max(1, villagePower(v));
  return Math.max(0.03, Math.min(0.95, 0.5 + (r - 1) * 0.42));
}

export function strikeVillage(g: Game, v: Village): string {
  if (!v.discovered) return 'Aldeia desconhecida.';
  const squad = g.colonists.filter((c) => c.squad && c.hp >= 40);
  if (squad.length < 3) return 'Uma expedição exige ao menos 3 soldados saudáveis.';
  if (g.raid) return 'Não é hora: a colônia está sob ameaça.';
  const odds = strikeOdds(g, v);
  const win = g.vrng.next() < odds;
  v.war = true;
  v.allied = false;
  v.relation = Math.min(v.relation, -90);
  for (const o of g.villages) {
    if (o === v) continue;
    const bond = v.rel[o.id] ?? 0;
    if (bond >= 30) addRelation(g, o, -Math.round(bond / 6));
  }
  if (win) {
    const loot: string[] = [];
    for (const t of Object.keys(v.stock)) {
      const take = Math.floor(v.stock[t] * 0.35);
      if (take >= 1 && ITEMS[t]) {
        v.stock[t] -= take;
        const at = dropPoint(g);
        g.produce(t, take, at.x, at.y);
        if (loot.length < 3) loot.push(`${take} ${ITEMS[t].name.toLowerCase()}`);
      }
    }
    const coins = Math.floor(v.gold * 0.5);
    v.gold -= coins;
    g.gold += coins;
    ledger(g, `Pilhagem de ${v.name}`, coins);
    v.pop = Math.max(4, v.pop - 2 - g.vrng.int(3));
    v.guards = Math.max(1, v.guards - 2);
    for (const c of squad) c.hp = Math.max(25, c.hp - g.vrng.int(30));
    g.log(`⚔️ Vitória sobre ${v.name}! Pilhagem: ${loot.join(', ') || 'pouco'} e ${coins} 🪙. A aldeia jurou vingança.`, 'good');
    g.scheduleVillageRaid(v, 0.7);
    return 'Vitória! A expedição voltou com a pilhagem.';
  }
  let lost = 0;
  for (const c of squad) {
    c.hp = Math.max(1, c.hp - 25 - g.vrng.int(45));
    if (g.vrng.next() < 0.3 && lost < 2 && c.hp < 30) {
      g.removeColonist(c, `${c.name} morreu na expedição contra ${v.name}.`, true);
      lost++;
    }
  }
  g.log(`💀 A expedição contra ${v.name} fracassou${lost ? ` (${lost} morto(s))` : ''}.`, 'bad');
  g.scheduleVillageRaid(v, 1);
  return 'A expedição fracassou.';
}


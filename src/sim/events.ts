import { CULTURES, STANCE_ICON, STANCE_NAME } from '../data/villages';
import { ITEMS } from '../data/defs';
import { traitOf } from '../data/traits';
import { DAY_TICKS, hourOf, manhattan } from './common';
import { addRelation, ledger, squadPower, villagePower } from './diplomacy';
import type { Game } from './game';
import { moveAlong, spawnNpc, type Npc } from './npc';
import { findPath, pathPolicy } from './pathfinding';
import { standDownSiege } from './siege';
import { applyVisit, arriveCaravan, updateLife } from './life';
import { stanceOf, villageStrength, type Village } from './village';
import type { Colonist } from './types';

/**
 * Interações com as aldeias: descoberta ("sem querer"), cartas e mensageiros, caravanas, batedores,
 * ajuda sem pedir nada, relações que mudam com o tempo e guerras entre aldeias.
 */

export type LetterKind = 'greeting' | 'trade' | 'aid' | 'alliance' | 'festival' | 'ultimatum' | 'warning' | 'gift' | 'peace' | 'thanks' | 'news' | 'deal';

export interface Letter {
  id: number;
  village: number;
  kind: LetterKind;
  /** Quando foi escrita e quando deve ser respondida. */
  tick: number;
  expires: number;
  title: string;
  text: string;
  options: Array<{ id: string; label: string }>;
  data?: { amount?: number; item?: string; item2?: string; amount2?: number };
  /** O mensageiro já chegou (a carta pode ser lida). */
  delivered: boolean;
  resolved: boolean;
  read: boolean;
}

let letterSeq = 1;

const colonyTarget = (g: Game): { x: number; y: number } => ({ x: Math.round(g.colony.x), y: Math.round(g.colony.y) });

function walkableNear(g: Game, x: number, y: number, r = 8): { x: number; y: number } | null {
  const w = g.world;
  for (let k = 0; k < 60; k++) {
    const tx = x + g.vrng.int(r * 2 + 1) - r;
    const ty = y + g.vrng.int(r * 2 + 1) - r;
    if (w.isWalkable(tx, ty)) return { x: tx, y: ty };
  }
  return null;
}

/** Ponto de onde os visitantes de uma aldeia chegam: a ~`dist` tiles da colônia, na direção da aldeia. */
function approachPoint(g: Game, v: Village, dist: number): { x: number; y: number } | null {
  const c = colonyTarget(g);
  const dx = v.x - c.x;
  const dy = v.y - c.y;
  const len = Math.max(1, Math.hypot(dx, dy));
  return walkableNear(g, Math.round(c.x + (dx / len) * dist), Math.round(c.y + (dy / len) * dist), 8);
}

/** Alvo de visitantes: um ponto livre logo na borda do território da colônia, do lado da aldeia. */
function visitTarget(g: Game, v: Village): { x: number; y: number } | null {
  const c = colonyTarget(g);
  const dx = v.x - c.x;
  const dy = v.y - c.y;
  const len = Math.max(1, Math.hypot(dx, dy));
  const r = Math.max(6, Math.min(30, g.colony.r - 2));
  return walkableNear(g, Math.round(c.x + (dx / len) * r), Math.round(c.y + (dy / len) * r), 5);
}

export function spawnVisitor(g: Game, v: Village, kind: 'scout' | 'envoy' | 'merchant', mission: NonNullable<Npc['mission']>, from = 40): Npc | null {
  const start = approachPoint(g, v, from);
  const target = visitTarget(g, v);
  if (!start || !target) return null;
  const n = spawnNpc(g, v, kind, start.x, start.y, kind === 'merchant' ? 'hauler' : 'hauler');
  pathPolicy.allowCave = false;
  const path = findPath(g.world, start.x, start.y, target.x, target.y, 5000);
  if (!path) {
    g.npcs = g.npcs.filter((k) => k !== n);
    return null;
  }
  n.path = path;
  n.mission = { ...mission, tx: target.x, ty: target.y };
  n.move = kind === 'merchant' ? 6 : 4;
  return n;
}

// ------------------------------------------------------------------ cartas

const FLAVOR: Record<string, string> = {
  military: 'Honra e disciplina.',
  trade: 'Que os negócios sejam justos e lucrativos.',
  farming: 'Que a colheita lhes seja farta.',
  arcane: 'Que as estrelas guiem seus passos.',
  mining: 'Pedra firme e metal bom.',
  hunters: 'Que a caça nunca falte.',
};

function build(v: Village, kind: LetterKind, d: Letter['data'] = {}): Pick<Letter, 'title' | 'text' | 'options'> {
  const c = CULTURES[v.culture];
  const sign = `\n\n— ${v.name} (${c.name}). ${FLAVOR[v.culture]}`;
  switch (kind) {
    case 'greeting':
      return stanceOf(v) === 'hostile'
        ? { title: 'Aviso de fronteira', text: `Estrangeiros, vimos seus colonos perto de nossas terras. Não temos amor por intrusos. Mantenham distância.${sign}`, options: [{ id: 'ok', label: 'Entendido' }] }
        : { title: 'Saudações', text: `Soubemos que há uma colônia nova por estas terras. Queremos conhecê-los e, quem sabe, negociar.${sign}`, options: [{ id: 'ok', label: 'Responder cordialmente' }] };
    case 'trade':
      return { title: 'Uma caravana a caminho', text: `Nossos mercadores gostariam de visitar a colônia por um dia, com mercadorias a preços melhores. Aceitam recebê-los?${sign}`, options: [{ id: 'accept', label: 'Receber a caravana' }, { id: 'decline', label: 'Agora não' }] };
    case 'aid':
      return { title: 'Pedido de ajuda', text: `Nosso povo passa necessidade. Poderiam nos enviar ${d.amount} ${ITEMS[d.item!].name.toLowerCase()}? Lembraremos da gentileza.${sign}`, options: [{ id: 'help', label: `Enviar ${d.amount} ${ITEMS[d.item!].name.toLowerCase()}` }, { id: 'refuse', label: 'Recusar' }] };
    case 'alliance':
      return { title: 'Proposta de aliança', text: `Nossa amizade se provou sólida. Propomos uma aliança: preços melhores, ajuda mútua e avisos de perigo.${sign}`, options: [{ id: 'accept', label: 'Aceitar a aliança' }, { id: 'decline', label: 'Recusar com educação' }] };
    case 'festival':
      return { title: 'Convite para o festival', text: `Faremos um grande festival e gostaríamos de ver uma delegação da colônia. Levem comida para a mesa comum!${sign}`, options: [{ id: 'accept', label: 'Enviar delegação (−10 comida)' }, { id: 'decline', label: 'Não poderemos ir' }] };
    case 'ultimatum':
      return { title: 'ULTIMATO', text: `Nosso exército cerca suas terras. Paguem ${d.amount} moedas e recuaremos sem derramar sangue. Caso contrário, atacaremos ao fim do prazo.${sign}`, options: [{ id: 'pay', label: `Pagar ${d.amount} 🪙` }, { id: 'refuse', label: 'Recusar e lutar' }] };
    case 'warning':
      return { title: 'Advertência', text: `Percebemos movimentação estranha perto de nossas fronteiras. Não testem nossa paciência.${sign}`, options: [{ id: 'ok', label: 'Entendido' }] };
    case 'gift':
      return { title: 'Um presente', text: `Soubemos que passam dificuldades. Enviamos ${d.amount} ${ITEMS[d.item!].name.toLowerCase()}${d.item2 ? ` e ${d.amount2} ${ITEMS[d.item2].name.toLowerCase()}` : ''}, sem pedir nada em troca.${sign}`, options: [{ id: 'ok', label: 'Agradecer' }] };
    case 'peace':
      return { title: 'Proposta de paz', text: `A guerra nos desgasta a todos. Aceitamos a paz, sem tributo, se cessarem as hostilidades.${sign}`, options: [{ id: 'accept', label: 'Aceitar a paz' }, { id: 'refuse', label: 'Continuar a guerra' }] };
    case 'deal':
      return { title: 'Pechincha de viajante', text: `Um mascate de passagem oferece ${d.amount}× ${ITEMS[d.item!].name.toLowerCase()} por apenas ${d.amount2} moedas. Só hoje!`, options: [{ id: 'buy', label: `Comprar por ${d.amount2} 🪙` }, { id: 'decline', label: 'Dispensar' }] };
    case 'thanks':
      return { title: 'Agradecimento', text: `Seu comércio trouxe prosperidade à nossa aldeia. Contem conosco.${sign}`, options: [{ id: 'ok', label: 'De nada' }] };
    default:
      return { title: 'Notícias', text: `Fiquem sabendo: ${d.item ?? 'há novidades'}.${sign}`, options: [{ id: 'ok', label: 'Ok' }] };
  }
}

/** Escreve uma carta. Com `instant`, vale na hora; senão um mensageiro vem a pé. */
export function sendLetter(g: Game, v: Village, kind: LetterKind, o: { amount?: number; item?: string; item2?: string; amount2?: number; expires?: number; instant?: boolean } = {}): Letter {
  const data = { amount: o.amount, item: o.item, item2: o.item2, amount2: o.amount2 };
  const b = build(v, kind, data);
  const l: Letter = {
    id: letterSeq++,
    village: v.id,
    kind,
    tick: g.tick,
    expires: o.expires ?? g.tick + DAY_TICKS * 2,
    ...b,
    data,
    delivered: false,
    resolved: false,
    read: false,
  };
  g.letters.push(l);
  v.lastLetter = g.tick;
  const n = o.instant ? null : spawnVisitor(g, v, 'envoy', { type: 'letter', until: g.tick + 1800, tx: 0, ty: 0, payload: String(l.id) });
  if (!n) deliver(g, l);
  return l;
}

function deliver(g: Game, l: Letter): void {
  if (l.delivered) return;
  l.delivered = true;
  const v = g.villages[l.village - 1];
  if (!v) return;
  if (l.kind === 'gift') {
    const at = g.cache.stock[0] !== undefined ? { x: g.cache.stock[0] % g.world.width, y: Math.floor(g.cache.stock[0] / g.world.width) } : colonyTarget(g);
    if (l.data?.item) g.produce(l.data.item, l.data.amount ?? 0, at.x, at.y);
    if (l.data?.item2) g.produce(l.data.item2, l.data.amount2 ?? 0, at.x, at.y);
    ledger(g, `Presente de ${v.name}`, 0);
  }
  g.alert(l.kind === 'ultimatum' ? 'warn' : 'visitor', `✉️ Carta de ${v.name}: ${l.title}`);
  // Ultimato: dá tempo para ler (reduz a velocidade; com "pausar na invasão" ligado, pausa).
  if (l.kind === 'ultimatum') {
    if (g.options.pauseOnRaid) g.speed = 0;
    else if (g.speed > 1) g.speed = 1;
  }
  g.log(`✉️ Carta de ${v.name} (${CULTURES[v.culture].name}): ${l.title}.`, l.kind === 'ultimatum' || l.kind === 'warning' ? 'bad' : 'info');
}

/** Cartas aguardando resposta (entregues e não resolvidas). */
export const pendingLetters = (g: Game): Letter[] => g.letters.filter((l) => l.delivered && !l.resolved);

/** Responde a uma carta. Devolve a mensagem para o jogador. */
export function answerLetter(g: Game, id: number, option: string): string {
  const l = g.letters.find((k) => k.id === id);
  if (!l || l.resolved || !l.delivered) return 'Carta indisponível.';
  const v = g.villages[l.village - 1];
  if (!v) return 'Aldeia desconhecida.';
  const done = (msg: string): string => {
    l.resolved = true;
    l.read = true;
    v.contact = g.tick;
    return msg;
  };
  switch (l.kind) {
    case 'greeting':
    case 'thanks':
    case 'gift':
    case 'news':
      addRelation(g, v, stanceOf(v) === 'hostile' ? 0 : 2);
      return done('Resposta enviada.');
    case 'warning':
      return done('Aviso recebido.');
    case 'deal': {
      if (option !== 'buy') return done('Dispensado.');
      const price = l.data?.amount2 ?? 0;
      const item = l.data?.item ?? 'gem';
      if (g.gold < price) return `Faltam moedas (${price}).`;
      g.gold -= price;
      const at = g.cache.stock[0] !== undefined ? { x: g.cache.stock[0] % g.world.width, y: Math.floor(g.cache.stock[0] / g.world.width) } : colonyTarget(g);
      g.produce(item, l.data?.amount ?? 1, at.x, at.y);
      ledger(g, `Pechincha: ${l.data?.amount}× ${ITEMS[item].name}`, -price);
      return done('Negócio fechado!');
    }
    case 'trade':
      if (option !== 'accept') return done('Recusado.');
      v.caravanUntil = g.tick + DAY_TICKS;
      for (const [k, q] of Object.entries(CULTURES[v.culture].production)) v.stock[k] = Math.min(400, (v.stock[k] ?? 0) + q * 2);
      spawnVisitor(g, v, 'merchant', { type: 'trade', until: v.caravanUntil, tx: 0, ty: 0 }, 34);
      spawnVisitor(g, v, 'merchant', { type: 'trade', until: v.caravanUntil, tx: 0, ty: 0 }, 38);
      g.log(`💰 A caravana de ${v.name} chega: preços melhores por um dia!`, 'good');
      return done('A caravana está a caminho.');
    case 'aid': {
      if (option !== 'help') {
        addRelation(g, v, -3);
        return done('Pedido recusado.');
      }
      const item = l.data?.item ?? 'potato';
      const need = l.data?.amount ?? 10;
      if (g.countItem(item) < need) return `Faltam ${ITEMS[item].name.toLowerCase()} (${need}).`;
      g.consume(item, need);
      v.stock[item] = (v.stock[item] ?? 0) + need;
      v.prosperity = Math.min(1.4, v.prosperity + 0.1);
      addRelation(g, v, 12, 'ajuda humanitária');
      ledger(g, `Ajuda a ${v.name}: ${need}× ${ITEMS[item].name}`, 0);
      return done('Ajuda enviada. A aldeia ficou muito agradecida.');
    }
    case 'alliance':
      if (option !== 'accept') {
        addRelation(g, v, -1);
        return done('Recusado com educação.');
      }
      v.allied = true;
      addRelation(g, v, 8);
      g.log(`🤝 Aliança com ${v.name}!`, 'good');
      return done('Aliança firmada!');
    case 'festival': {
      if (option !== 'accept') return done('Recusado.');
      if (g.foodCount() < 10) return 'Faltam 10 comidas para levar.';
      let left = 10;
      for (const t of Object.keys(ITEMS)) {
        if (left <= 0) break;
        if (!ITEMS[t].food) continue;
        const n = Math.min(left, g.countItem(t));
        if (n > 0 && g.consume(t, n)) left -= n;
      }
      for (const c of g.colonists) c.buffs.push({ label: `Festival de ${v.name}`, mood: 10, until: g.tick + DAY_TICKS });
      addRelation(g, v, 8, 'festival');
      return done('A delegação voltou animada: todos ganharam humor.');
    }
    case 'ultimatum': {
      if (option !== 'pay') {
        return done('Ultimato recusado: preparem-se para a batalha.');
      }
      const amount = l.data?.amount ?? 100;
      if (g.gold < amount) return `Faltam moedas (${amount}).`;
      g.gold -= amount;
      v.gold += amount;
      ledger(g, `Tributo a ${v.name}`, -amount);
      standDownSiege(g, v);
      addRelation(g, v, 12, 'tributo pago');
      v.lastRaid = g.tick;
      return done('Tributo pago: o exército recuou.');
    }
    case 'peace':
      if (option !== 'accept') return done('Guerra mantida.');
      v.war = false;
      v.relation = Math.max(v.relation, -15);
      g.log(`🕊️ Paz com ${v.name}.`, 'good');
      return done('A paz foi aceita.');
  }
  return done('Ok.');
}

// ------------------------------------------------------------------ descoberta

const REACTION: Record<string, string> = {
  curious: '🤩',
  fear: '😨',
  awe: '✨',
  wary: '😠',
  friend: '😄',
};

/** Um colono encontra uma aldeia (sem querer ou de propósito): reage conforme a cultura e o temperamento. */
export function discoverVillage(g: Game, v: Village, finder: Colonist | null): void {
  if (v.discovered) return;
  v.discovered = true;
  v.contact = g.tick;
  const def = CULTURES[v.culture];
  const stance = stanceOf(v);
  const where = `${def.icon} ${v.name} (${def.name}, ${STANCE_NAME[stance].toLowerCase()} ${STANCE_ICON[stance]})`;
  if (!finder) {
    g.alert('visitor', `🏘️ Aldeia avistada: ${v.name}`);
    g.log(`🏘️ Você avistou uma aldeia: ${where}.`, 'good');
  } else {
    const trait = traitOf(finder.id);
    let mood: keyof typeof REACTION = 'curious';
    if (stance === 'hostile' || (v.culture === 'military' && v.relation < 0)) mood = trait === 'tough' ? 'wary' : 'fear';
    else if (v.culture === 'arcane') mood = 'awe';
    else if (trait === 'social') mood = 'friend';
    g.say(finder, REACTION[mood], 120);
    const name = finder.name;
    switch (mood) {
      case 'curious':
        finder.buffs.push({ label: 'Descobriu uma aldeia', mood: 6, until: g.tick + DAY_TICKS / 2 });
        addRelation(g, v, 2);
        g.log(`${name} encontrou sem querer ${where}! Os moradores olham com curiosidade.`, 'good');
        break;
      case 'awe':
        finder.buffs.push({ label: 'Maravilhado com a magia', mood: 8, until: g.tick + DAY_TICKS / 2 });
        addRelation(g, v, 1);
        g.log(`${name} esbarrou em ${where}: luzes e runas por todo lado! Ficou maravilhado.`, 'good');
        break;
      case 'friend':
        finder.buffs.push({ label: 'Fez amigos na aldeia', mood: 8, until: g.tick + DAY_TICKS });
        addRelation(g, v, 5);
        g.log(`${name} puxou conversa com os moradores de ${where} e foi bem recebido.`, 'good');
        break;
      case 'wary':
        addRelation(g, v, -1);
        g.log(`${name} encarou os guardas de ${where} sem recuar. Eles não gostaram.`, 'bad');
        break;
      default:
        finder.buffs.push({ label: 'Assustado com guardas hostis', mood: -6, until: g.tick + DAY_TICKS / 3 });
        addRelation(g, v, -3);
        g.abortTask(finder);
        g.moveTo(finder, g.world.index(Math.round(g.colony.x), Math.round(g.colony.y)));
        g.log(`${name} deu de cara com ${where} e voltou correndo: os guardas pareciam hostis!`, 'bad');
    }
    g.alert('visitor', `🏘️ ${name} encontrou ${v.name}`);
  }
  // Depois de algumas horas, a aldeia escreve (saudação ou aviso).
  g.grudges = g.grudges.filter((k) => k.village !== v.id);
  v.lastLetter = Math.min(v.lastLetter, g.tick - DAY_TICKS);
  g.pendingGreetings.push({ village: v.id, at: g.tick + 500 });
}

// ------------------------------------------------------------------ relações no tempo

const baseline = (v: Village): number => {
  const [a, b] = CULTURES[v.culture].startRelation;
  return (a + b) / 2 + (v.allied ? 55 : 0);
};

function relationTick(g: Game, v: Village): void {
  const def = CULTURES[v.culture];
  // Volta devagar à disposição natural da cultura; contato recente segura a relação.
  const recent = g.tick - v.contact < DAY_TICKS;
  if (!recent) v.relation += (baseline(v) - v.relation) * 0.04;
  // Respeito militar: quem parece fraco desperta apetite; quem parece forte, respeito.
  if (def.aggression >= 0.3 && !v.allied) {
    const ratio = squadPower(g) / Math.max(1, villagePower(v));
    if (ratio < 0.6 && v.relation < 20) v.relation -= 0.9 * def.aggression;
    else if (ratio > 1.3) v.relation += 0.5;
  }
  if (v.war) v.relation = Math.min(v.relation, -40);
  if (v.allied) v.relation = Math.max(v.relation, 45);
  v.relation = Math.max(-100, Math.min(100, v.relation));
  // A guerra declarada amansa com o tempo (ninguém aguenta guerra eterna).
  if (v.war && g.tick - v.lastRaid > DAY_TICKS * 4 && g.vrng.next() < 0.15) sendLetter(g, v, 'peace');
}

/** Cartas espontâneas: cada aldeia escreve de vez em quando, conforme a postura e a cultura. */
function maybeLetter(g: Game, v: Village): void {
  if (!v.discovered || g.tick - v.lastLetter < DAY_TICKS * 1.5) return;
  if (pendingLetters(g).length >= 4 || g.letters.some((l) => l.village === v.id && !l.resolved)) return;
  const def = CULTURES[v.culture];
  const stance = stanceOf(v);
  const foodLow = g.foodCount() < g.colonists.length * 3;
  const w: Array<[LetterKind, number]> = [];
  if (v.war) return;
  if (stance === 'friendly') {
    w.push(['trade', v.culture === 'trade' ? 5 : 2.5]);
    if (def.generosity > 0.3) w.push(['festival', 1.2]);
    if (!v.allied && v.relation >= 60 && v.trade >= 100) w.push(['alliance', 5]);
    if (v.prosperity < 0.9 || v.pop < 8) w.push(['aid', 2]);
    if (v.trade > 200 && g.tick % 3 === 0) w.push(['thanks', 0.5]);
  } else if (stance === 'neutral') {
    w.push(['trade', v.culture === 'trade' ? 3 : 1]);
    if (v.prosperity < 0.85) w.push(['aid', 1]);
    w.push(['greeting', 0.6]);
    if (def.aggression >= 0.4) w.push(['warning', 0.8]);
  } else if (g.tick - v.lastRaid > DAY_TICKS * 2) {
    w.push(['warning', 2]);
  }
  if (w.length === 0) return;
  let r = g.vrng.next() * w.reduce((a, [, k]) => a + k, 0);
  let kind: LetterKind = w[0][0];
  for (const [k, wt] of w) {
    r -= wt;
    if (r <= 0) {
      kind = k;
      break;
    }
  }
  if (kind === 'aid') {
    const item = ['bread', 'potato', 'wheat', 'carrot'].find((t) => g.countItem(t) >= 14) ?? 'potato';
    sendLetter(g, v, 'aid', { item, amount: 12 });
  } else sendLetter(g, v, kind);
  void foodLow;
}

/** Festas: de tempos em tempos, a aldeia inteira se reúne na praça ao entardecer. */
function maybeFestival(g: Game, v: Village): void {
  // Só decide ao entardecer (18h), a cada 5 dias no mínimo.
  if (Math.abs(hourOf(g.tick) - 18) > 0.05 || g.tick - v.lastFestival < DAY_TICKS * 5 || v.festivalUntil > g.tick || v.war || g.vrng.next() > 0.3) return;
  v.lastFestival = g.tick;
  v.festivalUntil = g.tick + Math.round(DAY_TICKS / 6);
  v.prosperity = Math.min(1.4, v.prosperity + 0.05);
  if (v.discovered) g.log(`🎉 ${CULTURES[v.culture].icon} ${v.name} faz uma festa na praça esta noite!`, 'info');
}

/** Aldeia generosa ajuda sozinha uma colônia que passa fome (sem pedir nada em troca). */
function maybeGift(g: Game, v: Village): void {
  if (!v.discovered || stanceOf(v) !== 'friendly' || g.tick - v.lastGift < DAY_TICKS * 1.5) return;
  if (g.foodCount() >= g.colonists.length * 3) return;
  const def = CULTURES[v.culture];
  if (g.vrng.next() > 0.25 + def.generosity * 0.6) return;
  const food = ['bread', 'potato', 'wheat', 'carrot', 'jerky', 'meat'].filter((t) => (v.stock[t] ?? 0) >= 10).sort((a, b) => (v.stock[b] ?? 0) - (v.stock[a] ?? 0));
  if (food.length === 0) return;
  const a = Math.min(14, Math.floor(v.stock[food[0]] / 2));
  v.stock[food[0]] -= a;
  v.lastGift = g.tick;
  const second = food[1] && (v.stock[food[1]] ?? 0) >= 10 ? food[1] : undefined;
  let b = 0;
  if (second) {
    b = Math.min(8, Math.floor(v.stock[second] / 2));
    v.stock[second] -= b;
  }
  addRelation(g, v, 1);
  sendLetter(g, v, 'gift', { item: food[0], amount: a, ...(second ? { item2: second, amount2: b } : {}) });
}

/** Batedores: aldeias reservadas ou belicosas observam a colônia (e podem ser expulsos pelos soldados). */
function maybeScout(g: Game, v: Village): void {
  if (!v.discovered || g.tick - v.lastScout < DAY_TICKS * 2.2) return;
  const def = CULTURES[v.culture];
  const stance = stanceOf(v);
  const likely = (def.aggression >= 0.4 || v.culture === 'hunters') && stance !== 'friendly';
  if (!likely || g.vrng.next() > 0.35) return;
  v.lastScout = g.tick;
  spawnVisitor(g, v, 'scout', { type: 'scout', until: g.tick + 1500, tx: 0, ty: 0 }, 34);
}

/** Guerras entre aldeias: batalhas, notícias, novas guerras e pazes. */
function villageWars(g: Game): void {
  const vs = g.villages;
  for (const a of vs) {
    for (const bId of [...a.wars]) {
      if (bId < a.id) continue;
      const b = vs[bId - 1];
      if (!b) continue;
      const pa = villageStrength(a) * (0.7 + g.vrng.next() * 0.6);
      const pb = villageStrength(b) * (0.7 + g.vrng.next() * 0.6);
      const [win, lose] = pa >= pb ? [a, b] : [b, a];
      lose.guards = Math.max(1, lose.guards - 1);
      lose.pop = Math.max(4, lose.pop - 1);
      win.guards = Math.max(1, win.guards - (g.vrng.next() < 0.4 ? 1 : 0));
      lose.prosperity = Math.max(0.55, lose.prosperity - 0.05);
      if (a.discovered || b.discovered) g.log(`🔥 Guerra entre ${a.name} e ${b.name}: ${win.name} venceu a batalha.`, 'info');
      if (g.vrng.next() < 0.1) {
        a.wars = a.wars.filter((k) => k !== b.id);
        b.wars = b.wars.filter((k) => k !== a.id);
        a.rel[b.id] = b.rel[a.id] = -15;
        if (a.discovered || b.discovered) g.log(`🕊️ ${a.name} e ${b.name} fizeram as pazes.`, 'good');
      }
    }
  }
  for (const a of vs) {
    for (const b of vs) {
      if (b.id <= a.id || a.wars.includes(b.id)) continue;
      if ((a.rel[b.id] ?? 0) <= -55 && g.vrng.next() < 0.05) {
        a.wars.push(b.id);
        b.wars.push(a.id);
        if (a.discovered || b.discovered) g.log(`⚔️ ${a.name} declarou guerra a ${b.name}!`, 'bad');
      }
    }
  }
}

// ------------------------------------------------------------------ missões dos visitantes

function leave(g: Game, n: Npc): void {
  const v = g.villages[n.village - 1];
  const start = v ? approachPoint(g, v, 42) : null;
  if (!start) {
    g.npcs = g.npcs.filter((k) => k !== n);
    return;
  }
  pathPolicy.allowCave = false;
  const path = findPath(g.world, n.x, n.y, start.x, start.y, 5000);
  if (!path) {
    g.npcs = g.npcs.filter((k) => k !== n);
    return;
  }
  n.path = path;
  n.mission = { type: 'leave', until: g.tick + 2400, tx: start.x, ty: start.y };
}

function missionStep(g: Game, n: Npc): void {
  const m = n.mission!;
  const v = g.villages[n.village - 1];
  if (!v) {
    g.npcs = g.npcs.filter((k) => k !== n);
    return;
  }
  const state = n.wait > 0 && m.type !== 'letter' ? 'waiting' : moveAlong(g, n);
  if (g.tick >= m.until + 1200) {
    // Prazo estourou (caminho ruim): entrega o que for preciso e some.
    if (m.type === 'letter') {
      const l = g.letters.find((k) => String(k.id) === m.payload);
      if (l) deliver(g, l);
    }
    g.npcs = g.npcs.filter((k) => k !== n);
    return;
  }
  if (state === 'blocked') {
    n.path = [];
    pathPolicy.allowCave = false;
    const p = findPath(g.world, n.x, n.y, m.tx, m.ty, 4000);
    if (p) n.path = p;
    else if (m.type === 'letter') {
      const l = g.letters.find((k) => String(k.id) === m.payload);
      if (l) deliver(g, l);
      g.npcs = g.npcs.filter((k) => k !== n);
    }
    return;
  }
  if (state === 'moving') return;
  if (state === 'waiting') {
    n.wait--;
    if (n.wait > 0) return;
  }
  // Chegou ao destino (ou terminou de esperar).
  switch (m.type) {
    case 'letter': {
      const l = g.letters.find((k) => String(k.id) === m.payload);
      if (l) deliver(g, l);
      leave(g, n);
      break;
    }
    case 'trade':
      if (g.tick < m.until) {
        n.wait = 60;
        n.act = 'talk';
        if (n.wait === 60) m.until = Math.max(m.until, g.tick);
        // Fica por perto até o fim da caravana.
        if (g.tick >= v.caravanUntil) leave(g, n);
      } else leave(g, n);
      break;
    case 'scout': {
      // Observa; soldados por perto o expulsam.
      const nearGuard = g.colonists.some((c) => c.squad && c.hp >= 40 && manhattan(c.x, c.y, n.x, n.y) <= 10);
      if (nearGuard && stanceOf(v) !== 'friendly') {
        addRelation(g, v, -2);
        g.log(`🛡️ Soldados expulsaram um batedor de ${v.name}. Ele não viu nada.`, 'info');
        leave(g, n);
        break;
      }
      if (n.act !== 'observe') {
        n.act = 'observe';
        n.wait = 500;
        g.log(`👁️ Um batedor de ${v.name} observa a colônia à distância…`, 'info');
        break;
      }
      v.lastScout = g.tick;
      g.log(`${CULTURES[v.culture].icon} O batedor de ${v.name} voltou com informações sobre a colônia.`, 'info');
      leave(g, n);
      break;
    }
    case 'visit':
      if (n.act !== 'talk') {
        n.act = 'talk';
        n.wait = 420;
        applyVisit(g, n);
        break;
      }
      leave(g, n);
      break;
    case 'travel':
      arriveCaravan(g, n);
      g.npcs = g.npcs.filter((k) => k !== n);
      break;
    case 'leave':
      g.npcs = g.npcs.filter((k) => k !== n);
      break;
    default:
      leave(g, n);
  }
}

// ------------------------------------------------------------------ laço principal

export function updateEvents(g: Game): void {
  // Missões dos visitantes (poucos NPCs).
  if (g.npcs.length > 0) for (const n of [...g.npcs]) if (n.mission) missionStep(g, n);

  // Dica única: o mundo tem aldeias para descobrir.
  if (g.tick === DAY_TICKS * 2 && !g.villages.some((v) => v.discovered) && g.villages.length > 0) {
    g.log('🗺️ O mapa é grande e tem aldeias vizinhas. Explore (ou arraste a câmera) para descobri-las e use o menu 🏘️ Aldeias.', 'info');
  }

  if (g.tick % 20 === 0) {
    // Descoberta: colonos perto de uma aldeia (ou a câmera) a revelam.
    for (const v of g.villages) {
      if (v.discovered) continue;
      let finder: Colonist | null = null;
      for (const c of g.colonists) {
        if (Math.hypot(c.x - v.x, c.y - v.y) <= 19) {
          finder = c;
          break;
        }
      }
      if (finder) discoverVillage(g, v, finder);
      else if (g.viewer && Math.hypot(g.viewer.x - v.x, g.viewer.y - v.y) <= 17) discoverVillage(g, v, null);
    }
    // Primeiras cartas depois do encontro.
    if (g.pendingGreetings.length > 0) {
      for (const p of [...g.pendingGreetings]) {
        if (g.tick < p.at) continue;
        g.pendingGreetings = g.pendingGreetings.filter((k) => k !== p);
        const v = g.villages[p.village - 1];
        if (v) sendLetter(g, v, 'greeting');
      }
    }
    // Cartas cujo mensageiro sumiu (ex.: jogo carregado do save) são entregues assim que possível.
    for (const l of g.letters) {
      if (l.delivered || l.resolved) continue;
      if (!g.npcs.some((n) => n.mission?.type === 'letter' && n.mission.payload === String(l.id))) deliver(g, l);
    }
    // Cartas vencidas: ultimato expira (ataque segue), demais se perdem.
    for (const l of g.letters) {
      if (l.delivered && !l.resolved && g.tick >= l.expires && l.kind !== 'ultimatum') {
        l.resolved = true;
        const v = g.villages[l.village - 1];
        if (v && (l.kind === 'aid' || l.kind === 'trade')) addRelation(g, v, -1);
      }
    }
    if (g.letters.length > 40) g.letters = g.letters.filter((l, i) => !l.resolved || i > g.letters.length - 30);
  }

  const quarter = DAY_TICKS / 4;
  if (g.tick % quarter === 0 && g.tick > 0) {
    for (const v of g.villages) {
      relationTick(g, v);
      maybeFestival(g, v);
      maybeLetter(g, v);
      maybeGift(g, v);
      maybeScout(g, v);
      // Aldeias hostis e fortes podem cercar a colônia.
      if (v.discovered && stanceOf(v) === 'hostile' && !g.raid && !g.grudges.some((k) => k.village === v.id) && g.tick > DAY_TICKS * 10 && g.tick - v.lastRaid > DAY_TICKS * 7 && g.options.raids !== 'off' && g.options.villages !== 'peaceful') {
        const ratio = villagePower(v) / Math.max(1, squadPower(g));
        const chance = CULTURES[v.culture].aggression * (v.war ? 0.2 : 0.09) * Math.min(1.5, 0.5 + ratio * 0.5) * (g.options.villages === 'hostile' ? 1.8 : 1);
        if (g.vrng.next() < chance) g.scheduleVillageRaid(v, Math.min(1.1, 0.6 + ratio * 0.25));
      }
    }
  }
  if (g.tick % (DAY_TICKS / 2) === DAY_TICKS / 4 && g.tick > 0) villageWars(g);
  updateLife(g);
}

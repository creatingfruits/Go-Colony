import { CULTURES } from '../data/villages';
import { ITEMS, SKILL_NAME, type Skill } from '../data/defs';
import { DAY_TICKS } from './common';
import { addRelation } from './diplomacy';
import { sendLetter, spawnVisitor } from './events';
import type { Game } from './game';
import { spawnNpc, type Npc } from './npc';
import { findPath, pathPolicy } from './pathfinding';
import { POI_INFO } from './poi';
import { stanceOf, type Village } from './village';
import { spawnHerd } from './wildlife';

/**
 * Vida do mundo: visitantes errantes, caravanas entre aldeias, conversas entre colonos e aldeões
 * e acontecimentos aleatórios, para sempre haver algo novo acontecendo (e a descobrir).
 */

const pick = <T,>(g: Game, list: T[]): T => list[g.vrng.int(list.length)];
const weighted = <T extends { w: number }>(g: Game, list: T[]): T => {
  let r = g.vrng.next() * list.reduce((a, k) => a + k.w, 0);
  for (const k of list) {
    r -= k.w;
    if (r <= 0) return k;
  }
  return list[0];
};

// ------------------------------------------------------------------ visitantes errantes

const WANDERERS = [
  { id: 'bard', tag: '🎵 Bardo', w: 3 },
  { id: 'healer', tag: '🩹 Curandeiro', w: 2 },
  { id: 'pilgrim', tag: '🙏 Peregrino', w: 2 },
  { id: 'scholar', tag: '📚 Erudito', w: 2 },
  { id: 'storyteller', tag: '🗣️ Contador de histórias', w: 2 },
  { id: 'peddler', tag: '🎒 Mascate', w: 2 },
];

export function spawnWanderer(g: Game): void {
  if (g.npcs.some((n) => n.mission?.type === 'visit')) return; // um de cada vez
  const origins = g.villages.filter((v) => stanceOf(v) !== 'hostile');
  if (origins.length === 0) return;
  const v = pick(g, origins);
  const w = weighted(g, WANDERERS);
  const npc = spawnVisitor(g, v, 'envoy', { type: 'visit', until: g.tick + 2400, tx: 0, ty: 0, payload: w.id }, 44);
  if (!npc) return;
  npc.tag = w.tag;
  g.log(`${w.tag.split(' ')[0]} Um ${w.tag.split(' ').slice(1).join(' ').toLowerCase()} (de ${v.name}) se aproxima da colônia.`, 'info');
}

/** O visitante chegou: efeito único conforme quem é. */
export function applyVisit(g: Game, n: Npc): void {
  const id = n.mission?.payload;
  const v = g.villages[n.village - 1];
  const emoji = (n.tag ?? '').split(' ')[0];
  switch (id) {
    case 'bard':
      for (const c of g.colonists) {
        c.buffs.push({ label: 'Canção do bardo', mood: 7, until: g.tick + DAY_TICKS / 2 });
        g.say(c, '🎵', 90);
      }
      g.log(`🎵 O bardo tocou na colônia: todos se animaram!`, 'good');
      break;
    case 'healer':
      for (const c of g.colonists) c.hp = Math.min(100, c.hp + 30);
      g.log(`🩹 O curandeiro cuidou dos feridos da colônia (+30 de vida para todos).`, 'good');
      break;
    case 'pilgrim':
      for (const c of g.colonists) {
        c.buffs.push({ label: 'Bênção do peregrino', mood: 5, until: g.tick + DAY_TICKS });
        if (c.magic) c.magic.mana = c.magic.maxMana;
      }
      g.log(`🙏 O peregrino abençoou a colônia (e restaurou a mana dos magos).`, 'good');
      break;
    case 'scholar': {
      const skills = Object.keys(SKILL_NAME) as Skill[];
      for (const c of g.colonists) g.addXp(c, pick(g, skills), 40);
      g.log(`📚 O erudito ensinou algo a cada colono (+experiência).`, 'good');
      break;
    }
    case 'storyteller': {
      const poi = g.pois.filter((p) => !p.discovered).sort((a, b) => Math.hypot(a.x - g.colony.x, a.y - g.colony.y) - Math.hypot(b.x - g.colony.x, b.y - g.colony.y))[0];
      const hidden = g.villages.filter((k) => !k.discovered)[0];
      if (poi) {
        poi.discovered = true;
        g.log(`🗣️ O contador de histórias falou sobre ${POI_INFO[poi.kind].icon} ${POI_INFO[poi.kind].name}, a ${Math.round(Math.hypot(poi.x - g.colony.x, poi.y - g.colony.y))} tiles. (lugar descoberto)`, 'good');
      } else if (hidden) {
        hidden.discovered = true;
        g.log(`🗣️ O contador de histórias falou sobre ${hidden.name}. (aldeia descoberta)`, 'good');
      } else g.log('🗣️ O contador de histórias recitou lendas antigas junto à fogueira.', 'info');
      for (const c of g.colonists) c.buffs.push({ label: 'Boa história', mood: 4, until: g.tick + DAY_TICKS / 2 });
      break;
    }
    case 'peddler': {
      const stock = [['gem', 1, 30], ['steel', 2, 40], ['mana_potion', 3, 28], ['crystal_staff', 1, 60], ['leather', 6, 36], ['medicine', 3, 36]] as const;
      const [item, amount, price] = pick(g, [...stock]);
      if (v) sendLetter(g, v, 'deal', { item, amount, amount2: price, instant: true, expires: g.tick + DAY_TICKS / 2 });
      g.log(`🎒 O mascate abriu a trouxa: ${amount}× ${ITEMS[item].name} por ${price} 🪙 (veja ✉️).`, 'info');
      break;
    }
  }
  void emoji;
}

// ------------------------------------------------------------------ caravanas entre aldeias

export function spawnCaravan(g: Game): void {
  if (g.npcs.filter((n) => n.mission?.type === 'travel').length >= 6) return;
  const vs = g.villages;
  if (vs.length < 2) return;
  const a = pick(g, vs);
  const options = vs.filter((b) => b !== a && !a.wars.includes(b.id) && (a.rel[b.id] ?? 0) >= -10 && Math.hypot(a.x - b.x, a.y - b.y) >= 60 && Math.hypot(a.x - b.x, a.y - b.y) <= 230);
  if (options.length === 0) return;
  const b = pick(g, options);
  const w = g.world;
  const nearest = (v: Village, to: Village): number | undefined =>
    [...v.gates].sort((p, q) => Math.hypot((p % w.width) - to.x, Math.floor(p / w.width) - to.y) - Math.hypot((q % w.width) - to.x, Math.floor(q / w.width) - to.y))[0];
  const start = nearest(a, b);
  const end = nearest(b, a);
  if (start === undefined || end === undefined) return;
  pathPolicy.allowCave = false;
  const sx = start % w.width;
  const sy = Math.floor(start / w.width);
  const ex = end % w.width;
  const ey = Math.floor(end / w.width);
  const path = findPath(w, sx, sy, ex, ey, 12000); // limite menor: evita um engasgo no quadro em que a caravana sai
  if (!path) return;
  for (let k = 0; k < 2; k++) {
    const n = spawnNpc(g, a, 'merchant', sx, sy, 'hauler');
    n.path = [...path];
    n.move = 6;
    n.tag = `🛒 ${a.name}`;
    n.mission = { type: 'travel', until: g.tick + 12000, tx: ex, ty: ey, payload: String(b.id) };
  }
}

/** A caravana chegou: troca de mercadorias entre as duas aldeias. */
export function arriveCaravan(g: Game, n: Npc): void {
  const a = g.villages[n.village - 1];
  const b = g.villages[Number(n.mission?.payload) - 1];
  if (!a || !b || n.mission?.type !== 'travel') return;
  // só a primeira do par faz a troca (a segunda apenas some)
  if (g.npcs.some((o) => o !== n && o.mission?.type === 'travel' && o.mission.payload === n.mission?.payload && o.village === n.village && o.id < n.id)) return;
  const item = Object.keys(CULTURES[a.culture].production).sort((p, q) => (a.stock[q] ?? 0) - (a.stock[p] ?? 0))[0];
  const qty = Math.min(8, Math.floor((a.stock[item] ?? 0) * 0.25));
  if (qty < 1 || !ITEMS[item]) return;
  const pay = Math.min(b.gold, Math.round(ITEMS[item].value * qty * 0.9));
  a.stock[item] -= qty;
  b.stock[item] = Math.min(400, (b.stock[item] ?? 0) + qty);
  b.gold -= pay;
  a.gold += pay;
  a.rel[b.id] = b.rel[a.id] = Math.min(100, (a.rel[b.id] ?? 0) + 2);
  if (a.discovered || b.discovered) g.log(`🛒 Uma caravana de ${a.name} chegou a ${b.name} com ${qty}× ${ITEMS[item].name.toLowerCase()}.`, 'info');
}

// ------------------------------------------------------------------ colonos e aldeões

const SKILL_OF: Record<string, Skill> = { farming: 'farm', mining: 'mine', military: 'combat', arcane: 'magic', trade: 'craft', hunters: 'fish' };

function interactions(g: Game): void {
  for (const c of g.colonists) {
    if (c.sleeping || c.fighting) continue;
    if ((g.talkAt.get(c.id) ?? 0) > g.tick) continue;
    let best: Npc | null = null;
    let bd = 3.2;
    for (const n of g.npcs) {
      if (n.mission?.type === 'leave') continue;
      const d = Math.hypot(n.x - c.x, n.y - c.y);
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    if (!best) continue;
    const v = g.villages[best.village - 1];
    if (!v) continue;
    g.talkAt.set(c.id, g.tick + 900);
    if (stanceOf(v) === 'hostile') {
      if (best.kind === 'guard' && g.vrng.next() < 0.45) {
        c.buffs.push({ label: 'Encarado por guardas hostis', mood: -3, until: g.tick + DAY_TICKS / 4 });
        g.say(c, '😬', 80);
        v.relation = Math.max(-100, v.relation - 0.3);
      }
      continue;
    }
    if (g.vrng.next() > 0.4) continue;
    const roll = g.vrng.next();
    best.wait = Math.max(best.wait, 120);
    if (!best.mission) {
      best.act = 'talk';
      best.path = [];
      best.plan = undefined;
    }
    if (roll < 0.55) {
      g.say(c, '💬', 80);
      c.social = Math.max(c.social, DAY_TICKS / 4);
      c.lastChat = g.tick;
      v.relation = Math.min(100, v.relation + 0.3);
    } else if (roll < 0.67 && best.kind === 'villager') {
      const item = Object.keys(CULTURES[v.culture].production).filter((t) => ITEMS[t]?.food || t === 'herb' || t === 'wood')[0] ?? 'bread';
      g.produce(item, 2, c.x, c.y);
      g.say(c, '🎁', 80);
      g.log(`🎁 ${c.name} ganhou ${ITEMS[item].name.toLowerCase()} de um aldeão de ${v.name}.`, 'good');
    } else if (roll < 0.8) {
      const skill = SKILL_OF[v.culture] ?? 'craft';
      g.addXp(c, skill, 25);
      g.say(c, '📖', 80);
      g.log(`📖 ${c.name} aprendeu um truque com um aldeão de ${v.name} (${SKILL_NAME[skill]}).`, 'good');
    } else {
      const poi = g.pois.filter((p) => !p.discovered).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
      g.say(c, '👂', 80);
      if (poi) {
        poi.discovered = true;
        g.log(`👂 Um aldeão de ${v.name} sussurrou a ${c.name} sobre ${POI_INFO[poi.kind].icon} ${POI_INFO[poi.kind].name}. (lugar descoberto)`, 'good');
      } else g.log(`👂 Um aldeão de ${v.name} contou fofocas a ${c.name}.`, 'info');
    }
  }
}

// ------------------------------------------------------------------ acontecimentos do mundo

const EVENTS = [
  { id: 'comet', w: 2 },
  { id: 'migration', w: 2 },
  { id: 'storm', w: 1.5 },
  { id: 'epidemic', w: 2 },
  { id: 'fair', w: 2 },
  { id: 'bandits', w: 2 },
  { id: 'bounty', w: 1.5 },
];

export function worldEvent(g: Game): void {
  const e = weighted(g, EVENTS);
  const known = g.villages.filter((v) => v.discovered && stanceOf(v) !== 'hostile');
  switch (e.id) {
    case 'comet':
      for (const c of g.colonists) c.buffs.push({ label: 'Cometa no céu', mood: 5, until: g.tick + DAY_TICKS / 2 });
      g.log('☄️ Um cometa cruza o céu! Os colonos ficam maravilhados.', 'good');
      break;
    case 'migration': {
      const kind = g.vrng.next() < 0.6 ? 'deer' : 'rabbit';
      if (spawnHerd(g, kind, kind === 'deer' ? 8 : 12, 45) > 0) g.log(`🦌 Uma grande migração de ${kind === 'deer' ? 'cervos' : 'coelhos'} passa pela região. Boa hora para caçar!`, 'good');
      break;
    }
    case 'storm':
      g.weather = 'rain';
      g.weatherUntil = g.tick + DAY_TICKS;
      g.log('⛈️ Uma tempestade se aproxima: chuva forte por um dia (as plantações agradecem).', 'info');
      break;
    case 'epidemic': {
      const v = known.length ? pick(g, known) : null;
      if (!v) break;
      v.pop = Math.max(4, v.pop - 4);
      v.prosperity = Math.max(0.55, v.prosperity - 0.15);
      g.log(`🤒 Uma doença se espalha em ${v.name}.`, 'bad');
      if (!g.letters.some((l) => l.village === v.id && !l.resolved)) sendLetter(g, v, 'aid', { item: 'bandage', amount: 6 });
      break;
    }
    case 'fair': {
      const v = known.find((k) => k.culture === 'trade') ?? (known.length ? pick(g, known) : null);
      if (!v) break;
      v.caravanUntil = g.tick + DAY_TICKS;
      for (const [k, q] of Object.entries(CULTURES[v.culture].production)) v.stock[k] = Math.min(400, (v.stock[k] ?? 0) + q * 2);
      g.log(`🎪 Feira em ${v.name}: mercadorias fartas e preços melhores por um dia! (abra Aldeias)`, 'good');
      break;
    }
    case 'bandits': {
      const v = pick(g, g.villages);
      for (const k of Object.keys(v.stock)) v.stock[k] *= 0.7;
      v.pop = Math.max(4, v.pop - 2);
      v.gold = Math.round(v.gold * 0.7);
      if (v.discovered) g.log(`🏴‍☠️ Bandidos saquearam ${v.name}!`, 'bad');
      break;
    }
    case 'bounty': {
      const v = known.find((k) => k.culture === 'farming') ?? (known.length ? pick(g, known) : null);
      if (!v) break;
      const food = ['bread', 'potato', 'carrot'].find((t) => (v.stock[t] ?? 0) >= 8) ?? 'potato';
      const a = Math.min(10, Math.max(4, Math.floor((v.stock[food] ?? 0) / 3)));
      v.stock[food] = Math.max(0, (v.stock[food] ?? 0) - a);
      addRelation(g, v, 1);
      sendLetter(g, v, 'gift', { item: food, amount: a });
      break;
    }
  }
}

/** Laço principal da vida do mundo (decisões em horas fixas do dia). */
export function updateLife(g: Game): void {
  if (g.tick > 0 && g.tick % 60 === 0) interactions(g);
  if (g.tick <= DAY_TICKS) return;
  const t = g.tick % DAY_TICKS;
  if (t === 800 && g.vrng.next() < 0.5) spawnWanderer(g); // ~10h
  if (t === 1200 && g.vrng.next() < 0.5) worldEvent(g); // ~12h
  if ((t === 2000 || t === 3600) && g.vrng.next() < 0.7) spawnCaravan(g); // ~16h e ~22h
}

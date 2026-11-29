import {
  CROPS,
  ITEMS,
  ROLE_ICON,
  ROLE_NAME,
  SKILLS,
  SKILL_NAME,
  STATION_WORK,
  WORK_NAME,
  buildable,
  isGear,
  type ItemType,
} from '../data/defs';
import { ALL_SLOTS, SLOT_NAME, armorReduction } from '../sim/gear';
import type { Selection } from '../render/renderer';
import { ENEMY_TYPES } from '../sim/combat';
import { ANIMAL_TYPES } from '../sim/wildlife';
import { commandOptions } from '../sim/commands';
import { CHOP_WORK, MINE_WORK, skillLevel, taskLabel, type Colonist, type Game } from '../sim/game';
import { carryBonus } from '../sim/gear';
import { ARCHETYPE_INFO, FORMS, SPELL_BY_ID } from '../data/spells';
import { focusOf, mageTitle } from '../sim/magic';
import { efficiency } from '../sim/needs';
import { CHEST_SLOTS, STOCK_PRESETS } from '../sim/storage';
import { SEAT_BONUS } from '../sim/game';
import { CHAIR_ID, BALLISTA_ID, BOARD_ID, GATES, POST_ID, SPIKES_ID, TOWER_ID } from '../data/structs';
import { Tile } from '../sim/world';
import { POI_INFO, poiById } from '../sim/poi';
import { DAY_TICKS } from '../sim/common';
import { CULTURES, STANCE_ICON, STANCE_NAME } from '../data/villages';
import { stanceOf } from '../sim/village';
import { TRAIT_INFO, traitOf } from '../data/traits';

export interface CardAction {
  label: string;
  /** Identificador tratado pelo HUD. */
  act: string;
  danger?: boolean;
}

export interface Card {
  title: string;
  icon: string;
  lines: Array<[string, string]>;
  bars?: Array<{ label: string; value: number; color: string }>;
  actions: CardAction[];
  /** Referência do botão ℹ️ ("item:wood", "struct:41", "floor:1"). */
  info?: string;
}

const manhattan = (ax: number, ay: number, bx: number, by: number) => Math.abs(ax - bx) + Math.abs(ay - by);

/** O que existe sob o toque: colonos e invasores têm prioridade; senão o tile. */
export function inspectAt(game: Game, tx: number, ty: number): Selection | null {
  const w = game.world;
  if (!w.inBounds(tx, ty)) return null;
  let best: Selection | null = null;
  let bestD = 2;
  for (const c of game.colonists) {
    const d = manhattan(c.x, c.y, tx, ty);
    if (d < bestD) {
      bestD = d;
      best = { type: 'colonist', id: c.id };
    }
  }
  for (const e of game.enemies) {
    const d = manhattan(e.x, e.y, tx, ty);
    if (d < bestD) {
      bestD = d;
      best = { type: 'enemy', id: e.id };
    }
  }
  for (const n of game.npcs) {
    if (!game.activeVillages.has(n.village)) continue;
    const d = manhattan(n.x, n.y, tx, ty);
    if (d < bestD) {
      bestD = d;
      best = { type: 'npc', id: n.id };
    }
  }
  for (const a of game.animals) {
    const d = manhattan(a.x, a.y, tx, ty);
    if (d < bestD) {
      bestD = d;
      best = { type: 'animal', id: a.id };
    }
  }
  return best ?? { type: 'tile', idx: w.index(tx, ty) };
}

const face = (mood: number) => (mood >= 65 ? '😀' : mood >= 40 ? '😐' : '🙁');

/** Descrição de um item: o que faz e quanto dura. */
export function itemStats(type: ItemType, dur?: number): Array<[string, string]> {
  const d = ITEMS[type];
  const out: Array<[string, string]> = [];
  if (d.dur) out.push(['Durabilidade', `${Math.max(0, Math.round(dur ?? d.dur))}/${d.dur}`]);
  if (d.cat === 'tool') out.push(['Efeito', `Trabalho ×${d.power} mais rápido`]);
  if (d.cat === 'weapon') {
    out.push(['Dano', `${d.dmg} a cada ${d.cd} ticks`]);
    out.push(['Alcance', `${d.range}${d.ammo ? ` (usa ${ITEMS[d.ammo].name.toLowerCase()})` : ''}`]);
  }
  if (d.bag) {
    out.push(['Capacidade', `+${d.bag.bonus} itens de uma vez`]);
    out.push(['Exige', `Organização nível ${d.bag.level}`]);
    out.push(['Atenção', 'Ocupa o lugar da armadura']);
  } else if (d.cat === 'armor') {
    out.push(['Defesa', `${d.def}% menos dano`]);
    if (d.weight) out.push(['Peso', `${Math.round(d.weight * 100)}% mais lento`]);
  }
  if (d.cat === 'clothes') out.push(['Calor', `${d.warm}${d.beauty ? ` · Beleza +${d.beauty}` : ''}`]);
  if (d.food) out.push(['Nutrição', `+${d.food} de fome`]);
  if (d.energy) out.push(['Energia', `+${d.energy}`]);
  if (d.heal) out.push(['Cura', `+${d.heal} de vida`]);
  if (d.mood) out.push(['Humor', `+${d.mood} por um tempo`]);
  return out;
}

function colonistCard(game: Game, c: Colonist): Card {
  const eff = efficiency(c);
  const lines: Array<[string, string]> = [
    ['Função', `${ROLE_ICON[c.role]} ${ROLE_NAME[c.role]}${c.focus ? ` · foco: ${WORK_NAME[c.focus]}` : ''}`],
    ['Traço', `${TRAIT_INFO[traitOf(c.id)].icon} ${TRAIT_INFO[traitOf(c.id)].name} · ${TRAIT_INFO[traitOf(c.id)].desc}`],
    ['Tarefa', taskLabel(c) + (c.task && c.task.kind !== 'sleep' && c.task.kind !== 'guard' ? ` (${c.task.tx}, ${c.task.ty})` : '')],
    ['Desempenho', `${Math.round(eff.mult * 100)}%${eff.notes.length ? ` (${eff.notes.map(([l]) => l).join(', ')})` : ''}`],
  ];
  if (c.cmds.length) lines.push(['Ordens na fila', String(c.cmds.length)]);
  if (c.carrying) lines.push(['Carregando', `${c.carrying.count}× ${ITEMS[c.carrying.type].name}`]);
  if (c.post >= 0) lines.push(['Posto', `${game.world.structure[c.post] === TOWER_ID ? 'Torre' : 'Posto avançado'} (${c.post % game.world.width}, ${Math.floor(c.post / game.world.width)})${c.autoPost ? ' · só em alerta' : ''}`]);
  if (c.magic) {
    lines.push(['Magia', `${ARCHETYPE_INFO[c.magic.archetype].icon} ${mageTitle(c)} · nível ${c.magic.level}`]);
    lines.push(['Magias', c.magic.spells.map((id) => SPELL_BY_ID[id].name).join(', ') || 'nenhuma ainda']);
    const focus = focusOf(c);
    if (focus > 0) lines.push(['Cajado', `+${Math.round(focus * 100)}% de poder e mana`]);
  }
  if (c.form) lines.push(['Forma', `${FORMS[c.form.kind].name} (${Math.round(c.form.hp)}/${c.form.maxHp})`]);
  if (c.status.length) lines.push(['Efeitos', c.status.map((s) => STATUS_NAME[s.kind]).join(', ')]);
  const bonus = carryBonus(c);
  const bagItem = c.equip.body && ITEMS[c.equip.body.type].bag;
  lines.push(['Carga', bonus > 0 ? `+${bonus} itens (bolsa)` : bagItem ? `bolsa exige Organização ${bagItem.level}` : 'uma pilha']);
  const gear = ALL_SLOTS.filter((s) => c.equip[s]).map((s) => {
    const g = c.equip[s]!;
    return `${SLOT_NAME[s]}: ${ITEMS[g.type].name} (${Math.round((g.dur / (ITEMS[g.type].dur ?? 1)) * 100)}%)`;
  });
  lines.push(['Equipamento', gear.length ? gear.join(' · ') : 'nenhum']);
  const red = armorReduction(c);
  if (red > 0) lines.push(['Proteção', `${Math.round(red * 100)}% menos dano`]);
  const why = c.moodReasons.filter(([l]) => l !== 'Base').map(([l, v]) => `${l} ${v > 0 ? '+' : ''}${v}`);
  if (why.length) lines.push(['Humor', why.join(' · ')]);
  lines.push(['Habilidades', SKILLS.map((s) => `${SKILL_NAME[s]} ${skillLevel(c.skills[s])}`).join(' · ')]);
  return {
    title: c.name,
    icon: face(c.mood),
    lines,
    bars: [
      { label: 'Vida', value: c.hp, color: '#e44' },
      ...(c.magic ? [{ label: 'Mana', value: (c.magic.mana / c.magic.maxMana) * 100, color: '#5a8cff' }] : []),
      { label: 'Fome', value: c.hunger, color: '#e8a030' },
      { label: 'Energia', value: c.energy, color: '#5ac8fa' },
      { label: 'Humor', value: c.mood, color: '#4cd964' },
    ],
    actions: [
      { label: '🎯 Comandar', act: 'command' },
      { label: '⚙️ Funções', act: 'work' },
      ...(c.task && c.task.kind !== 'sleep' ? [{ label: 'Cancelar tarefa', act: 'cancelTask' }] : []),
      { label: c.squad ? 'Sair do esquadrão' : 'Entrar no esquadrão', act: 'toggleSquad' },
      { label: c.bodyPref === 'bag' ? '🎒 Corpo: bolsa' : c.bodyPref === 'armor' ? '🛡️ Corpo: armadura' : '⚙️ Corpo: automático', act: 'bodyPref' },
      ...(c.post >= 0 ? [{ label: '🔓 Liberar posto', act: 'clearPost' }] : []),
      ...(c.magic ? [{ label: '📖 Grimório', act: 'grimoire' }] : []),
      { label: 'Focar câmera', act: 'focus' },
    ],
  };
}

const STATUS_NAME: Record<string, string> = { frozen: 'congelado', burn: 'queimando', root: 'preso', fear: 'apavorado', slow: 'lento', weak: 'enfraquecido', haste: 'veloz', bless: 'abençoado', ward: 'protegido', regen: 'regenerando' };
const TILE_NAME = ['Grama', 'Terra', 'Pedra', 'Água funda', 'Areia', 'Água rasa', 'Chão de caverna'];
const TILE_ICON = ['🌿', '🟫', '🪨', '💧', '🏖️', '💧', '🕳️'];

/** Tocar em qualquer parte de um móvel grande ou de uma obra seleciona a peça inteira (pelo tile de referência). */
export function cardTile(game: Game, idx: number): number {
  const w = game.world;
  if (game.items.has(idx)) return idx;
  const b = game.bpAnchor(idx);
  if (b >= 0) return b;
  return w.structure[idx] ? w.anchorOf(idx) : idx;
}

function tileCard(game: Game, idx: number): Card {
  const w = game.world;
  const x = idx % w.width;
  const y = Math.floor(idx / w.width);
  const lines: Array<[string, string]> = [];
  const actions: CardAction[] = [];
  let title = '';
  let icon = '';
  const owner = (key: string): string | null => {
    const id = game.claimedBy(key);
    const c = id === undefined ? null : game.colonists.find((k) => k.id === id);
    return c ? c.name : null;
  };

  const item = game.items.get(idx);
  const bp = game.blueprints.get(idx);
  let info: string | undefined;
  const struct = w.structure[idx];
  const crop = w.crop[idx];
  const tile = w.tiles[idx];

  // Terreno de aldeia: só dá para olhar. Nada de baús, camas, bancadas ou ordens.
  const vid = game.villageAt[idx];
  if (vid >= 100) {
    const poi = poiById(game, vid);
    if (poi) {
      const info = POI_INFO[poi.kind];
      const lines: Array<[string, string]> = [];
      if (poi.discovered) {
        lines.push(['Lugar', info.intro]);
        if (poi.kind === 'bandits') lines.push(['Situação', poi.done ? 'Destruído' : 'Bandidos armados guardam o local']);
        else if (['ruins', 'camp', 'caravan', 'traveler'].includes(poi.kind)) lines.push(['Situação', poi.done ? 'Já explorado' : 'Inexplorado: pode ter surpresas']);
        else if (game.tick < poi.cooldown) lines.push(['Disponível', `de novo em ${Math.ceil((poi.cooldown - game.tick) / (DAY_TICKS / 24))} h`]);
        else lines.push(['Situação', 'Pronto para ser visitado']);
      } else lines.push(['Lugar', 'Algo estranho... nunca estivemos aqui.']);
      lines.push(['Posição', `${poi.x}, ${poi.y}`]);
      return { title: poi.discovered ? info.name : 'Lugar misterioso', icon: poi.discovered ? info.icon : '❔', lines, actions: poi.discovered ? [{ label: '🎯 Mandar colono explorar…', act: 'send' }] : [] };
    }
  }
  if (vid !== 0) {
    const v = game.villages[vid - 1];
    const def = struct ? buildable(struct) : null;
    const known = !!v?.discovered;
    const lines: Array<[string, string]> = [['Pertence a', known ? `${CULTURES[v.culture].icon} ${v.name}` : 'uma aldeia ainda desconhecida']];
    if (crop > 0) lines.push(['Plantação', CROPS[crop].name]);
    lines.push(['Posição', `${x}, ${y}`], ['Atenção', 'Propriedade de outro povo: não dá para usar, mexer ou ver o que há dentro.']);
    return {
      title: def?.name ?? (crop > 0 ? CROPS[crop].name : 'Terreno da aldeia'),
      icon: known ? CULTURES[v.culture].icon : '🏘️',
      lines,
      actions: known ? [{ label: '🏘️ Ver aldeia', act: 'villageTile' }] : [],
      ...(struct ? { info: `struct:${struct}` } : {}),
    };
  }

  if (item) {
    const itemInfo = ITEMS[item.type];
    info = `item:${item.type}`;
    title = itemInfo.name;
    icon = '📦';
    lines.push(['Quantidade', String(item.count)]);
    lines.push(['Valor', `${itemInfo.value * item.count} (${itemInfo.value} cada)`]);
    lines.push(...itemStats(item.type, item.dur));
    lines.push(['Local', w.zone[idx] === 1 ? 'Em zona de estoque' : 'Solto no chão']);
    const o = owner(`item:${idx}`);
    if (o) lines.push(['Reservado por', o]);
    void isGear;
  }
  if (bp) {
    const def = buildable(bp.kind);
    info ??= bp.kind >= 100 ? `floor:${bp.kind - 100}` : `struct:${bp.kind}`;
    title ||= `${def.name} (obra)`;
    icon ||= '🏗️';
    for (const t of Object.keys(bp.need)) {
      lines.push([`Material: ${ITEMS[t].name}`, `${bp.have[t] ?? 0}/${bp.need[t]}` + ((bp.incoming[t] ?? 0) > 0 ? ` (+${bp.incoming[t]} a caminho)` : '')]);
    }
    lines.push(['Construção', `${Math.round((1 - bp.work / bp.total) * 100)}%`]);
    const o = owner(`build:${idx}`);
    if (o) lines.push(['Construtor', o]);
    actions.push({ label: 'Cancelar construção', act: 'cancelBp', danger: true });
  }
  if (struct) {
    const def = buildable(struct);
    info ??= `struct:${struct}`;
    title ||= def.name;
    icon ||= '🏠';
    const hp = game.structHp.get(idx) ?? def.hp;
    lines.push(['Resistência', `${Math.round(hp)}/${def.hp}`]);
    if (def.comfort) {
      lines.push(['Conforto', `×${def.comfort} de descanso`]);
      lines.push(['Ocupada por', owner(`bed:${idx}`) ?? 'ninguém']);
      const bo = game.bedOwner.get(idx);
      const boc = bo !== undefined ? game.colonists.find((k) => k.id === bo) : undefined;
      lines.push(['Dono', boc ? boc.name : 'livre']);
      if (boc) actions.push({ label: '🔓 Liberar cama', act: 'releaseBed', danger: true });
      else if (game.colonists.length) actions.push({ label: '🛏️ Atribuir a…', act: 'assignBed' });
    }
    if (def.station) {
      const w2 = game.world;
      const foot = new Set(w2.footprint(idx));
      let chair = false;
      for (const t of foot) {
        const fx = t % w2.width;
        const fy = Math.floor(t / w2.width);
        for (const [x, y] of [[fx + 1, fy], [fx - 1, fy], [fx, fy + 1], [fx, fy - 1]]) {
          if (w2.inBounds(x, y) && w2.structure[w2.index(x, y)] === CHAIR_ID && !foot.has(w2.index(x, y))) chair = true;
        }
      }
      lines.push(['Cadeira', chair ? `sim (+${Math.round((SEAT_BONUS - 1) * 100)}% de velocidade)` : `nenhuma: coloque uma na frente (+${Math.round((SEAT_BONUS - 1) * 100)}%)`]);
    }
    if (struct === TOWER_ID || struct === POST_ID) {
      const guard = game.colonists.find((k) => k.post === idx);
      lines.push(['Guarnição', guard ? `${guard.name}${guard.inTower === idx ? ' (no alto)' : ''}` : 'vaga']);
      if (struct === TOWER_ID) lines.push(['Efeito', 'Atirador ganha +3 de alcance e fica fora do corpo a corpo']);
      else lines.push(['Efeito', 'Ponto de ronda e posto de guarda']);
      actions.push({ label: '🛡️ Guarnecer com…', act: 'assignPost' });
      if (guard) actions.push({ label: '🔓 Liberar posto', act: 'freePost' });
    }
    if (struct === BOARD_ID) {
      lines.push(['Efeito', 'Atratividade +20 e campanhas de recrutamento']);
      lines.push(['Campanha', game.canRecruit() ?? 'disponível']);
      actions.push({ label: '📣 Recrutar…', act: 'recruit' });
    }
    if (struct === BALLISTA_ID) {
      lines.push(['Disparo', 'Automático, alcance 10, gasta flechas do estoque']);
      lines.push(['Flechas no estoque', String(game.countItem('arrow'))]);
    }
    if (GATES[struct] === 1) lines.push(['Passagem', 'Colonos passam; invasores precisam quebrar']);
    if (struct === SPIKES_ID) lines.push(['Efeito', 'Fere invasores que pisam (e se desgasta)']);
    if (game.isChest(idx)) {
      const list = game.chests.get(idx) ?? [];
      const owner = game.chestOwner(idx);
      const oc = owner >= 0 ? game.colonists.find((k) => k.id === owner) : undefined;
      lines.push(['Tipo', owner >= 0 ? `Pessoal de ${oc?.name ?? '—'}` : game.cache.store.includes(idx) ? 'Baú de estoque' : 'Avulso (fora de estoque)']);
      lines.push(['Ocupação', `${list.length}/${CHEST_SLOTS} pilhas`]);
      const top = list.slice(0, 3).map((it) => `${it.count}× ${ITEMS[it.type].name}`).join(', ');
      if (top) lines.push(['Contém', top + (list.length > 3 ? '…' : '')]);
      actions.push({ label: '📦 Abrir baú', act: 'openChest' });
    }
    if (def.station) {
      lines.push(['Trabalho', WORK_NAME[STATION_WORK[struct]]]);
      const bills = game.bills.get(idx)?.length ?? 0;
      lines.push(['Produções', bills ? String(bills) : 'nenhuma']);
      const o = owner(`craft:${idx}`);
      if (o) lines.push(['Em uso por', o]);
      actions.push({ label: '🛠️ Produção', act: 'bills' });
    }
    if (def.beauty) lines.push(['Beleza', `+${def.beauty}`]);
    if (def.light) lines.push(['Luz', `raio ${def.light}`]);
    actions.push({ label: 'Demolir (devolve materiais)', act: 'demolish', danger: true });
  }
  const floor = w.floor[idx];
  if (floor) {
    const def = buildable(100 + floor);
    title ||= def.name;
    icon ||= '🟫';
    lines.push(['Piso', `${def.name} · velocidade ×${def.speed}${def.beauty ? ` · beleza +${def.beauty}` : ''}`]);
    actions.push({ label: 'Remover piso', act: 'removeFloor', danger: true });
  }
  if (crop) {
    const def = CROPS[crop];
    const pct = Math.min(100, Math.round((w.growth[idx] / def.grow) * 100));
    title ||= def.name;
    icon ||= '🌱';
    lines.push(['Crescimento', pct >= 100 ? 'Pronta para colher' : `${pct}%`]);
    lines.push(['Rende', `${def.yield}× ${ITEMS[def.item].name}`]);
  }
  if (w.trees[idx]) {
    title ||= 'Pinheiro';
    icon ||= '🌲';
    lines.push(['Rende', '5× Madeira']);
    if (w.designation[idx] === 1) {
      const done = Math.round(((game.workDone.get(idx) ?? 0) / CHOP_WORK) * 100);
      lines.push(['Ordem', done > 0 ? `Cortando (${done}%)` : 'Marcada para cortar']);
      const o = owner(`chop:${idx}`);
      if (o) lines.push(['Lenhador', o]);
      actions.push({ label: 'Cancelar ordem de cortar', act: 'cancelDes' });
    } else {
      actions.push({ label: 'Marcar para cortar', act: 'markChop' });
    }
  }
  if (tile === Tile.Stone) {
    const ore = w.ore[idx];
    title ||= ore === 1 ? 'Rocha com minério de ferro' : ore === 2 ? 'Rocha com carvão' : ore === 3 ? 'Cristal' : 'Rocha';
    icon ||= ore ? '💎' : '🪨';
    lines.push(['Rende', ore === 1 ? '3× Pedra + 2× Minério' : ore === 2 ? '3× Pedra + 2× Carvão' : ore === 3 ? '3× Pedra + gema' : '3× Pedra']);
    if (w.designation[idx] === 2) {
      const done = Math.round(((game.workDone.get(idx) ?? 0) / MINE_WORK) * 100);
      lines.push(['Ordem', done > 0 ? `Minerando (${done}%)` : 'Marcada para minerar']);
      const o = owner(`mine:${idx}`);
      if (o) lines.push(['Minerador', o]);
      actions.push({ label: 'Cancelar ordem de minerar', act: 'cancelDes' });
    } else {
      actions.push({ label: 'Marcar para minerar', act: 'markMine' });
    }
  }
  if (tile === Tile.Water || tile === Tile.Shallow) {
    title ||= tile === Tile.Water ? 'Água funda' : 'Água rasa';
    icon ||= '💧';
    lines.push(['Rende', 'Peixe (com vara pesca mais rápido)']);
    if (w.designation[idx] === 3) {
      lines.push(['Ordem', 'Ponto de pesca']);
      actions.push({ label: 'Cancelar ponto de pesca', act: 'cancelDes' });
    } else {
      actions.push({ label: 'Marcar para pescar', act: 'markFish' });
    }
  }
  if (w.zone[idx]) {
    const z = w.zone[idx] === 1 ? `Zona de estoque (${STOCK_PRESETS[w.zoneCrop[idx]]?.name ?? 'Tudo'})` : `Fazenda: ${CROPS[w.zoneCrop[idx]]?.name ?? '—'}`;
    title ||= z;
    icon ||= w.zone[idx] === 1 ? '📦' : '🌾';
    lines.push(['Zona', z]);
    actions.push({ label: 'Apagar zona neste tile', act: 'eraseZone' });
  }
  if (!title) {
    title = TILE_NAME[tile] ?? 'Terreno';
    icon = TILE_ICON[tile] ?? '🌿';
    lines.push(['Terreno', tile === Tile.Water ? 'Intransitável' : tile === Tile.Shallow ? 'Rasa: lenta, dá para atravessar' : tile === Tile.Cave ? 'Chão da caverna' : game.inVillageLand(x, y) ? 'Terreno de aldeia: não se constrói por perto' : 'Livre para construir']);
  }
  lines.push(['Posição', `${x}, ${y}`]);
  // Qualquer coisa tocada pode virar uma ordem direta para um colono específico.
  const probe = game.colonists[0];
  if (probe && commandOptions(game, probe, idx).length > 0) actions.unshift({ label: '🎯 Mandar colono…', act: 'send' });
  return { title, icon, lines, actions, ...(info ? { info } : {}) };
}

export function describe(game: Game, sel: Selection): Card | null {
  if (sel.type === 'npc') {
    const n = game.npcs.find((k) => k.id === sel.id);
    const v = n && game.villages[n.village - 1];
    if (!n || !v) return null;
    const c = CULTURES[v.culture];
    const st = stanceOf(v);
    const kind = { villager: 'Aldeão', guard: c.guardRole === 'mage' ? 'Guarda mago' : c.guardRole === 'hunter' ? 'Guarda caçador' : 'Guarda', merchant: 'Mercador', scout: 'Batedor', envoy: 'Mensageiro', soldier: 'Soldado' }[n.kind];
    const lines: Array<[string, string]> = [
      ['Aldeia', `${c.icon} ${v.name}`],
      ['Cultura', c.name],
      ['Postura', `${STANCE_ICON[st]} ${STANCE_NAME[st]} (relação ${Math.round(v.relation)})`],
    ];
    if (n.mission) lines.push(['Missão', { letter: 'Entregando uma carta', trade: 'Comerciando', scout: 'Observando a colônia', gift: 'Trazendo um presente', visit: 'Visitando a colônia', leave: 'Voltando para casa', travel: 'Em viagem para outra aldeia' }[n.mission.type]]);
    else if (n.act) lines.push(['Fazendo', { bend: 'Cuidando da lavoura', stoke: 'Trabalhando o metal', saw: 'Serrando', stir: 'Cozinhando', weave: 'Tecendo', scrape: 'Curtindo couro', crank: 'Moendo grãos', meditate: 'Estudando', talk: 'Conversando', carry: 'Carregando', observe: 'Observando' }[n.act] ?? 'Trabalhando']);
    return { title: n.tag ?? kind, icon: c.icon, lines, actions: [{ label: '🏘️ Ver aldeia', act: 'villageOf' }] };
  }
  if (sel.type === 'colonist') {
    const c = game.colonists.find((k) => k.id === sel.id);
    return c ? colonistCard(game, c) : null;
  }
  if (sel.type === 'animal') {
    const a = game.animals.find((k) => k.id === sel.id);
    if (!a) return null;
    const info = ANIMAL_TYPES[a.kind];
    const loot = a.kind === 'rabbit' ? '2× Carne (+ couro às vezes)' : a.kind === 'deer' ? '5× Carne + 2× Couro' : '4× Carne + Couro';
    return {
      title: info.name,
      icon: a.kind === 'rabbit' ? '🐇' : a.kind === 'deer' ? '🦌' : '🐗',
      lines: [
        ['Rende', loot],
        ['Ordem', a.marked ? 'Marcado para caça' : 'Em paz'],
        ...(a.kind === 'boar' ? ([['Aviso', 'Revida quando ferido']] as Array<[string, string]>) : []),
      ],
      bars: [{ label: 'Vida', value: (a.hp / a.maxHp) * 100, color: '#e44' }],
      actions: [{ label: a.marked ? 'Cancelar caça' : '🏹 Marcar para caça', act: a.marked ? 'huntCancel' : 'huntMark' }],
    };
  }
  if (sel.type === 'enemy') {
    const e = game.enemies.find((k) => k.id === sel.id);
    if (!e) return null;
    return {
      title: ENEMY_TYPES[e.kind].name,
      icon: '👹',
      lines: [['Posição', `${e.x}, ${e.y}`]],
      bars: [{ label: 'Vida', value: (e.hp / e.maxHp) * 100, color: '#e44' }],
      actions: [],
    };
  }
  return tileCard(game, cardTile(game, sel.idx));
}

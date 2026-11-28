import { CROPS, ITEM_INFO, ROLE_NAME, SKILLS, SKILL_NAME, STRUCTS } from '../data/defs';
import type { Selection } from '../render/renderer';
import { CHOP_WORK, MINE_WORK, skillLevel, taskLabel, type Colonist, type Game } from '../sim/game';
import { Tile } from '../sim/world';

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
  return best ?? { type: 'tile', idx: w.index(tx, ty) };
}

const face = (mood: number) => (mood >= 65 ? '😀' : mood >= 40 ? '😐' : '🙁');

function colonistCard(game: Game, c: Colonist): Card {
  const lines: Array<[string, string]> = [
    ['Profissão', ROLE_NAME[c.role]],
    ['Tarefa', taskLabel(c) + (c.task && c.task.kind !== 'sleep' && c.task.kind !== 'guard' ? ` (${c.task.tx}, ${c.task.ty})` : '')],
  ];
  if (c.carrying) lines.push(['Carregando', `${c.carrying.count}× ${ITEM_INFO[c.carrying.type].name}`]);
  if (c.task?.kind === 'supply' && c.task.phase === 1) {
    const bp = game.blueprints.get(c.task.dest);
    if (bp) lines.push(['Obra', `${STRUCTS[bp.kind].name} em (${c.task.tx}, ${c.task.ty})`]);
  }
  lines.push(['Habilidades', SKILLS.map((s) => `${SKILL_NAME[s]} ${skillLevel(c.skills[s])}`).join(' · ')]);
  return {
    title: c.name,
    icon: face(c.mood),
    lines,
    bars: [
      { label: 'Vida', value: c.hp, color: '#e44' },
      { label: 'Fome', value: c.hunger, color: '#e8a030' },
      { label: 'Energia', value: c.energy, color: '#5ac8fa' },
      { label: 'Humor', value: c.mood, color: '#4cd964' },
    ],
    actions: [
      ...(c.task && c.task.kind !== 'sleep' ? [{ label: 'Cancelar tarefa', act: 'cancelTask' }] : []),
      { label: c.squad ? 'Sair do esquadrão' : 'Entrar no esquadrão', act: 'toggleSquad' },
      { label: 'Focar câmera', act: 'focus' },
    ],
  };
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
  const struct = w.structure[idx];
  const crop = w.crop[idx];
  const tile = w.tiles[idx];

  if (item) {
    const info = ITEM_INFO[item.type];
    title = info.name;
    icon = '📦';
    lines.push(['Quantidade', String(item.count)]);
    lines.push(['Valor', `${info.value * item.count} (${info.value} cada)`]);
    if (info.food > 0) lines.push(['Nutrição', `+${info.food} de fome por unidade`]);
    lines.push(['Local', w.zone[idx] === 1 ? 'Em zona de estoque' : 'Solto no chão']);
    const o = owner(`item:${idx}`);
    if (o) lines.push(['Reservado por', o]);
  }
  if (bp) {
    const def = STRUCTS[bp.kind];
    title ||= `${def.name} (obra)`;
    icon ||= '🏗️';
    for (const t of Object.keys(bp.need) as Array<keyof typeof ITEM_INFO>) {
      lines.push([`Material: ${ITEM_INFO[t].name}`, `${bp.have[t] ?? 0}/${bp.need[t]}` + ((bp.incoming[t] ?? 0) > 0 ? ` (+${bp.incoming[t]} a caminho)` : '')]);
    }
    lines.push(['Construção', `${Math.round((1 - bp.work / bp.total) * 100)}%`]);
    const o = owner(`build:${idx}`);
    if (o) lines.push(['Construtor', o]);
    actions.push({ label: 'Cancelar construção', act: 'cancelBp', danger: true });
  }
  if (struct) {
    const def = STRUCTS[struct];
    title ||= def.name;
    icon ||= struct === 1 ? '🧱' : struct === 2 ? '🛏️' : '🔥';
    if (struct === 2) lines.push(['Ocupada por', owner(`bed:${idx}`) ?? 'ninguém']);
    if (struct === 3) lines.push(['Receita', '2 minérios + 1 madeira → 1 lingote']);
    if (struct === 3 && owner(`smelt:${idx}`)) lines.push(['Fundindo', owner(`smelt:${idx}`)!]);
    lines.push(['Valor', struct === 1 ? '5' : struct === 2 ? '20' : '30']);
    actions.push({ label: 'Demolir (devolve materiais)', act: 'demolish', danger: true });
  }
  if (crop) {
    const def = CROPS[crop];
    const pct = Math.min(100, Math.round((w.growth[idx] / def.grow) * 100));
    title ||= def.name;
    icon ||= '🌱';
    lines.push(['Crescimento', pct >= 100 ? 'Pronta para colher' : `${pct}%`]);
    lines.push(['Rende', `${def.yield}× ${ITEM_INFO[def.item].name}`]);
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
    title ||= w.ore[idx] ? 'Rocha com minério' : 'Rocha';
    icon ||= w.ore[idx] ? '💎' : '🪨';
    lines.push(['Rende', w.ore[idx] ? '3× Pedra + 2× Minério' : '3× Pedra']);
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
  if (w.zone[idx]) {
    const z = w.zone[idx] === 1 ? 'Zona de estoque' : `Fazenda: ${CROPS[w.zoneCrop[idx]]?.name ?? '—'}`;
    title ||= z;
    icon ||= w.zone[idx] === 1 ? '📦' : '🌾';
    lines.push(['Zona', z]);
    actions.push({ label: 'Apagar zona neste tile', act: 'eraseZone' });
  }
  if (!title) {
    title = ['Grama', 'Terra', 'Pedra', 'Água'][tile];
    icon = ['🌿', '🟫', '🪨', '💧'][tile];
    lines.push(['Terreno', tile === Tile.Water ? 'Intransitável' : 'Livre para construir']);
  }
  lines.push(['Posição', `${x}, ${y}`]);
  return { title, icon, lines, actions };
}

export function describe(game: Game, sel: Selection): Card | null {
  if (sel.type === 'colonist') {
    const c = game.colonists.find((k) => k.id === sel.id);
    return c ? colonistCard(game, c) : null;
  }
  if (sel.type === 'enemy') {
    const e = game.enemies.find((k) => k.id === sel.id);
    if (!e) return null;
    return {
      title: 'Invasor',
      icon: '👹',
      lines: [['Posição', `${e.x}, ${e.y}`]],
      bars: [{ label: 'Vida', value: (e.hp / 25) * 100, color: '#e44' }],
      actions: [],
    };
  }
  return tileCard(game, sel.idx);
}

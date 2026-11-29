import { ARCHETYPE_INFO, ELEMENTS, ELEMENT_INFO, FORMS, MINIONS, SPELL_BY_ID, spellsFor, type Archetype, type Element, type Spell } from '../data/spells';
import { ITEMS } from '../data/defs';
import { MOVE_TICKS, manhattan, skillLevel } from './common';
import { killEnemy } from './combat';
import type { Game } from './game';
import { findPath } from './pathfinding';
import { dismissMinionWork, minionShouldFollow, minionWorkStep } from './minionwork';
import type { Colonist, Enemy, MageData, Minion, Status, StatusKind } from './types';

/**
 * Magia: magos têm afinidade com um elemento (ataque, controle, suporte e cura) e podem ter uma
 * linhagem rara: necromante (ergue mortos), invocador (convoca aliados) ou metamorfo (vira criaturas).
 */

// ------------------------------------------------------------------ efeitos de estado

type Statused = { status: Status[] };

export function hasStatus(t: Statused, k: StatusKind): boolean {
  return t.status.some((s) => s.kind === k);
}

export function addStatus(g: Game, t: Statused, kind: StatusKind, ticks: number, power = 1): void {
  const cur = t.status.find((s) => s.kind === kind);
  if (cur) {
    cur.until = Math.max(cur.until, g.tick + ticks);
    cur.power = Math.max(cur.power, power);
  } else t.status.push({ kind, until: g.tick + ticks, power });
}

/** Remove os vencidos e aplica o efeito periódico (queimadura, regeneração). Devolve false se o alvo morreu. */
export function tickStatus(g: Game, t: Statused, apply: (kind: StatusKind, power: number) => void): void {
  if (t.status.length === 0) return;
  t.status = t.status.filter((s) => s.until > g.tick);
  if (g.tick % 10 !== 0) return;
  for (const s of [...t.status]) if (s.kind === 'burn' || s.kind === 'regen') apply(s.kind, s.power);
}

// ------------------------------------------------------------------ magos

export const magicLevel = (c: Colonist): number => skillLevel(c.skills.magic);

/** Bônus de foco do cajado equipado. */
export function focusOf(c: Colonist): number {
  const w = c.equip.weapon;
  return w ? ITEMS[w.type]?.focus ?? 0 : 0;
}

const maxManaOf = (c: Colonist, archetype: Archetype): number => 16 + magicLevel(c) * 5 + (archetype !== 'none' ? 5 : 0);

/** Transforma o colono num mago (afinidade e linhagem sorteadas, ou forçadas). */
export function makeMage(g: Game, c: Colonist, force: { affinity?: Element; archetype?: Archetype } = {}): void {
  const roll = g.rng.int(100);
  const archetype: Archetype = force.archetype ?? (roll < 3 ? 'necromancer' : roll < 6 ? 'summoner' : roll < 9 ? 'shapeshifter' : 'none');
  const affinity: Element = force.affinity ?? (archetype === 'necromancer' ? 'shadow' : archetype === 'shapeshifter' ? 'nature' : ELEMENTS[g.rng.int(ELEMENTS.length)]);
  c.skills.magic = Math.max(c.skills.magic, 100 + g.rng.int(80)); // começa no nível 2
  const level = magicLevel(c);
  const role: MageData['role'] = (affinity === 'light' || affinity === 'nature') && archetype === 'none' ? 'support' : 'attack';
  c.magic = {
    affinity,
    archetype,
    role,
    mana: 0,
    maxMana: 0,
    spells: [],
    cd: {},
    lastCast: -999,
    meditating: false,
    level,
  };
  c.magic.maxMana = maxManaOf(c, archetype);
  c.magic.mana = c.magic.maxMana;
  c.magic.spells = spellsFor(affinity, archetype, level);
  if (!c.equip.weapon) c.equip.weapon = { type: 'oak_staff', dur: ITEMS.oak_staff?.dur ?? 200 };
}

/** Ao subir de nível, aprende magias novas. Devolve os nomes aprendidos. */
export function refreshSpells(c: Colonist): string[] {
  const m = c.magic;
  if (!m) return [];
  m.level = magicLevel(c);
  m.maxMana = maxManaOf(c, m.archetype);
  const all = spellsFor(m.affinity, m.archetype, m.level);
  const fresh = all.filter((id) => !m.spells.includes(id));
  m.spells = all;
  return fresh.map((id) => SPELL_BY_ID[id].name);
}

export const mageTitle = (c: Colonist): string => {
  const m = c.magic;
  return m ? `${ARCHETYPE_INFO[m.archetype].name} de ${ELEMENT_INFO[m.affinity].name}` : '';
};

/** Força das magias: nível, cajado e bênção. */
export function spellPower(c: Colonist): number {
  return (1 + magicLevel(c) * 0.035 + focusOf(c) * 0.7) * (hasStatus(c, 'bless') ? 1.25 : 1);
}

export function revertForm(g: Game, c: Colonist, why = 'A forma de criatura se desfez.'): void {
  if (!c.form) return;
  const kind = c.form.kind;
  c.form = null;
  c.cd = 20;
  g.emit({ k: 'spell', x: c.x + 0.5, y: c.y + 0.5, tx: c.x + 0.5, ty: c.y + 0.5, el: 'nature', kind: 'shift' });
  g.say(c, '🧙', 50);
  if (why) g.log(`${c.name} voltou à forma humana (${FORMS[kind]?.name ?? kind}).`, 'info');
}

/** Todo tick: recupera mana, esfria magias, aplica efeitos de estado e desfaz formas vencidas. */
export function updateMagicState(g: Game, c: Colonist): void {
  tickStatus(g, c, (kind, power) => {
    if (kind === 'burn') c.hp -= power;
    else c.hp = Math.min(100, c.hp + power);
  });
  const m = c.magic;
  if (!m) return;
  m.meditating = c.task?.kind === 'meditate' && c.task.stage === 'work';
  const regen = (0.035 + magicLevel(c) * 0.003) * (1 + focusOf(c)) * (m.meditating ? 4 : 1) * (c.sleeping ? 2 : 1);
  m.mana = Math.min(m.maxMana, m.mana + regen);
  if (c.form) {
    const calm = !g.enemies.some((e) => e.cave === g.world.inCave(c.x) && manhattan(e.x, e.y, c.x, c.y) <= 14);
    if (g.tick >= c.form.until || c.form.hp <= 0 || (calm && g.tick % 40 === 0 && g.tick - m.lastCast > 120)) revertForm(g, c, c.form.hp <= 0 ? '' : 'A forma de criatura se desfez.');
  }
}

// ------------------------------------------------------------------ lançar magias

function enemiesNear(g: Game, c: Colonist, range: number): Enemy[] {
  const cave = g.world.inCave(c.x);
  return g.enemies.filter((e) => !!e.cave === cave && manhattan(e.x, e.y, c.x, c.y) <= range).sort((a, b) => manhattan(a.x, a.y, c.x, c.y) - manhattan(b.x, b.y, c.x, c.y));
}

/** Dano em um inimigo (com mensagem, morte e butim). */
export function hurtEnemy(g: Game, e: Enemy, dmg: number): void {
  e.hp -= dmg;
  e.flash = g.tick;
  g.emit({ k: 'damage', x: e.x + 0.5, y: e.y, amount: Math.round(dmg), foe: true });
  if (e.hp <= 0 && g.enemies.includes(e)) killEnemy(g, e);
}

function applyEnemyStatus(g: Game, e: Enemy, s: Spell): void {
  if (!s.status) return;
  // Os mais fortes resistem um pouco mais ao controle.
  const resist = e.maxHp >= 100 ? 0.4 : 1;
  addStatus(g, e, s.status.kind, Math.round(s.status.ticks * resist), s.status.power);
  if (s.status.kind === 'fear') e.path = [];
}

const colorOf = (s: Spell, c: Colonist): string => (s.element === 'arcane' ? (c.magic ? c.magic.affinity : 'shadow') : s.element);

function fxSpell(g: Game, kind: 'bolt' | 'aoe' | 'heal' | 'buff' | 'summon' | 'raise' | 'shift', el: string, x: number, y: number, tx: number, ty: number, r?: number): void {
  g.emit({ k: 'spell', x: x + 0.5, y: y + 0.4, tx: tx + 0.5, ty: ty + 0.4, el, kind, ...(r ? { r } : {}) });
}

function alliesNear(g: Game, c: Colonist, range: number): Colonist[] {
  return g.colonists.filter((k) => Math.hypot(k.x - c.x, k.y - c.y) <= range && g.world.inCave(k.x) === g.world.inCave(c.x));
}

/** Executa a magia. `target` é o inimigo ou aliado visado (quando precisa de alvo). */
export function castSpell(g: Game, c: Colonist, s: Spell, target?: Enemy | Colonist | null): boolean {
  const m = c.magic;
  if (!m) return false;
  const mult = spellPower(c);
  const el = colorOf(s, c);
  const roll = (base: number): number => Math.max(1, Math.round((base + g.rng.int(3)) * mult));
  const foe = target && 'maxHp' in target && 'cave' in target ? (target as Enemy) : null;
  switch (s.kind) {
    case 'bolt':
    case 'drain': {
      if (!foe) return false;
      fxSpell(g, 'bolt', el, c.x, c.y, foe.x, foe.y);
      hurtEnemy(g, foe, roll(s.power));
      applyEnemyStatus(g, foe, s);
      if (s.kind === 'drain') {
        c.hp = Math.min(100, c.hp + Math.round(s.power * 0.9 * mult));
        fxSpell(g, 'heal', 'shadow', c.x, c.y, c.x, c.y);
      }
      if (s.chain) {
        const second = enemiesNear(g, { ...c, x: foe.x, y: foe.y } as Colonist, 3).find((e) => e !== foe && g.enemies.includes(e));
        if (second) {
          fxSpell(g, 'bolt', el, foe.x, foe.y, second.x, second.y);
          hurtEnemy(g, second, Math.round(roll(s.power) * 0.7));
        }
      }
      break;
    }
    case 'aoe': {
      const center = foe ?? null;
      if (!center) return false;
      fxSpell(g, 'bolt', el, c.x, c.y, center.x, center.y);
      fxSpell(g, 'aoe', el, center.x, center.y, center.x, center.y, s.radius ?? 2);
      const cave = g.world.inCave(center.x);
      for (const e of [...g.enemies]) {
        if (!!e.cave !== cave || Math.hypot(e.x - center.x, e.y - center.y) > (s.radius ?? 2) + 0.5) continue;
        if (s.power > 0) hurtEnemy(g, e, roll(s.power));
        if (g.enemies.includes(e)) applyEnemyStatus(g, e, s);
      }
      break;
    }
    case 'debuff': {
      if (!foe) return false;
      fxSpell(g, 'bolt', el, c.x, c.y, foe.x, foe.y);
      applyEnemyStatus(g, foe, s);
      break;
    }
    case 'heal': {
      const ally = target && 'hunger' in target ? (target as Colonist) : c;
      const amount = Math.round(s.power * mult);
      ally.hp = Math.min(100, ally.hp + amount);
      fxSpell(g, 'bolt', el, c.x, c.y, ally.x, ally.y);
      fxSpell(g, 'heal', el, ally.x, ally.y, ally.x, ally.y);
      g.emit({ k: 'gain', x: ally.x + 0.5, y: ally.y - 0.2, text: `+${amount}`, color: '#7dff9a' });
      break;
    }
    case 'healAoe': {
      const ally = target && 'hunger' in target ? (target as Colonist) : c;
      const amount = Math.round(s.power * mult);
      fxSpell(g, 'aoe', el, ally.x, ally.y, ally.x, ally.y, s.radius ?? 3);
      for (const k of alliesNear(g, { ...c, x: ally.x, y: ally.y } as Colonist, s.radius ?? 3)) {
        k.hp = Math.min(100, k.hp + amount);
        fxSpell(g, 'heal', el, k.x, k.y, k.x, k.y);
      }
      break;
    }
    case 'buff': {
      const ally = target && 'hunger' in target ? (target as Colonist) : c;
      if (s.status) addStatus(g, ally, s.status.kind, s.status.ticks, s.status.power);
      fxSpell(g, 'bolt', el, c.x, c.y, ally.x, ally.y);
      fxSpell(g, 'buff', el, ally.x, ally.y, ally.x, ally.y);
      break;
    }
    case 'buffAoe': {
      fxSpell(g, 'aoe', el, c.x, c.y, c.x, c.y, s.radius ?? 3);
      for (const k of alliesNear(g, c, s.radius ?? 3)) {
        if (s.status) addStatus(g, k, s.status.kind, s.status.ticks, s.status.power);
        fxSpell(g, 'buff', el, k.x, k.y, k.x, k.y);
      }
      break;
    }
    case 'raise': {
      const cave = g.world.inCave(c.x);
      const corpse = g.corpses.filter((k) => g.world.inCave(k.x) === cave && manhattan(k.x, k.y, c.x, c.y) <= s.range).sort((a, b) => manhattan(a.x, a.y, c.x, c.y) - manhattan(b.x, b.y, c.x, c.y))[0];
      if (!corpse) return false;
      g.corpses = g.corpses.filter((k) => k !== corpse);
      fxSpell(g, 'raise', 'shadow', corpse.x, corpse.y, corpse.x, corpse.y);
      spawnMinion(g, c, 'skeleton', corpse.x, corpse.y, s.duration ?? 600);
      break;
    }
    case 'summon': {
      let spot: [number, number] | null = null;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        if (g.world.canPass(c.x + dx, c.y + dy) && !g.minions.some((k) => k.x === c.x + dx && k.y === c.y + dy)) {
          spot = [c.x + dx, c.y + dy];
          break;
        }
      }
      if (!spot || !s.summon) return false;
      fxSpell(g, 'summon', el, spot[0], spot[1], spot[0], spot[1]);
      spawnMinion(g, c, s.summon, spot[0], spot[1], s.duration ?? 600);
      break;
    }
    case 'shift': {
      if (!s.form || c.form) return false;
      const def = FORMS[s.form];
      const hp = Math.round(def.hp * (1 + magicLevel(c) * 0.07));
      c.form = { kind: s.form, hp, maxHp: hp, until: g.tick + (s.duration ?? 600) };
      if (c.task) g.abortTask(c);
      c.path = [];
      fxSpell(g, 'shift', 'nature', c.x, c.y, c.x, c.y);
      g.emit({ k: 'gain', x: c.x + 0.5, y: c.y - 0.3, text: def.name, color: '#9cff9c' });
      break;
    }
  }
  m.mana -= s.cost;
  m.cd[s.id] = g.tick + s.cd;
  if (s.kind === 'shift') for (const o of Object.keys(m.cd)) if (o.startsWith('shift_')) m.cd[o] = g.tick + s.cd;
  m.lastCast = g.tick;
  c.cd = Math.max(c.cd, 6);
  c.fighting = true;
  g.addXp(c, 'magic', 6 + Math.floor(s.cost / 4));
  return true;
}

export function spawnMinion(g: Game, owner: Colonist, kind: Minion['kind'], x: number, y: number, ticks: number): Minion {
  const def = MINIONS[kind];
  const boost = 1 + magicLevel(owner) * 0.05;
  const hp = Math.round(def.hp * boost);
  const mine = g.minions.filter((k) => k.owner === owner.id);
  if (mine.length >= 3 + Math.floor(magicLevel(owner) / 4)) {
    dismissMinionWork(g, mine[0]);
    g.minions = g.minions.filter((k) => k !== mine[0]); // o mais antigo se vai
  }
  const m: Minion = {
    id: g.nextId++,
    kind,
    owner: owner.id,
    element: owner.magic?.affinity ?? 'shadow',
    x,
    y,
    fx: x,
    fy: y,
    t: 1,
    facing: 1,
    hp,
    maxHp: hp,
    cd: 0,
    flash: -999,
    until: g.tick + ticks,
    status: [],
  };
  g.minions.push(m);
  return m;
}

const pick = (g: Game, c: Colonist, ids: string[]): Spell[] => {
  const m = c.magic!;
  return ids
    .map((id) => SPELL_BY_ID[id])
    .filter((s) => s && m.spells.includes(s.id) && (m.cd[s.id] ?? 0) <= g.tick && m.mana >= s.cost);
};

/**
 * Decide e lança a melhor magia da situação: cura, suporte, linhagem rara, controle e ataque.
 * Devolve 'cast' se lançou, 'retreat' se deve recuar (inimigo colado num mago frágil) ou 'none'.
 */
export function mageCombat(g: Game, c: Colonist, foes?: Enemy[]): 'cast' | 'retreat' | 'none' {
  const m = c.magic;
  if (!m || c.form || c.cd > 0) return 'none';
  const enemies = foes ?? enemiesNear(g, c, 12);
  const known = m.spells.map((id) => SPELL_BY_ID[id]);
  const ready = (s: Spell): boolean => (m.cd[s.id] ?? 0) <= g.tick && m.mana >= s.cost;
  const allies = alliesNear(g, c, 9);

  // 1. Curar quem está ferido.
  const hurt = allies.filter((k) => k.hp < 55).sort((a, b) => a.hp - b.hp);
  if (hurt.length > 0) {
    const group = known.find((s) => s.kind === 'healAoe' && ready(s));
    if (group && hurt.length >= 2) return castSpell(g, c, group, hurt[0]) ? 'cast' : 'none';
    const single = known.find((s) => s.kind === 'heal' && ready(s));
    if (single) return castSpell(g, c, single, hurt[0]) ? 'cast' : 'none';
  }
  const regenSpell = known.find((s) => s.kind === 'buff' && s.status?.kind === 'regen' && ready(s));
  if (regenSpell) {
    const t = allies.find((k) => k.hp < 75 && !hasStatus(k, 'regen'));
    if (t) return castSpell(g, c, regenSpell, t) ? 'cast' : 'none';
  }
  if (enemies.length === 0) return 'none';
  const near = enemies[0];
  const dist = manhattan(c.x, c.y, near.x, near.y);

  // 2. Suporte no começo da luta.
  for (const s of known) {
    if (s.kind !== 'buffAoe' || !ready(s) || !s.status) continue;
    if (allies.length >= 2 && allies.some((k) => !hasStatus(k, s.status!.kind))) return castSpell(g, c, s) ? 'cast' : 'none';
  }

  // 3. Linhagens raras.
  if (m.archetype === 'necromancer') {
    const raise = pick(g, c, ['raise'])[0];
    const mine = g.minions.filter((k) => k.owner === c.id).length;
    if (raise && mine < 3 + Math.floor(magicLevel(c) / 4) && g.corpses.some((k) => manhattan(k.x, k.y, c.x, c.y) <= raise.range)) return castSpell(g, c, raise) ? 'cast' : 'none';
  } else if (m.archetype === 'summoner') {
    const mine = g.minions.filter((k) => k.owner === c.id).length;
    const options = pick(g, c, ['summon_golem', 'summon_wisp', 'summon_wolf']);
    if (options.length && mine < 2 + Math.floor(magicLevel(c) / 4)) {
      const strong = enemies.length >= 3 || near.maxHp >= 50;
      const s = strong ? options[0] : options[options.length - 1];
      return castSpell(g, c, s) ? 'cast' : 'none';
    }
  } else if (m.archetype === 'shapeshifter' && dist <= 10 && c.hp > 45) {
    const forms = pick(g, c, ['shift_golem', 'shift_goblin', 'shift_boar', 'shift_spider', 'shift_deer', 'shift_bat', 'shift_rabbit']);
    if (forms.length) {
      const strong = enemies.length >= 3 || near.maxHp >= 50;
      return castSpell(g, c, strong ? forms[0] : forms[Math.min(forms.length - 1, 1)]) ? 'cast' : 'none';
    }
  }

  // 4. Controle em quem ameaça.
  if (enemies.length >= 2 || near.maxHp >= 40) {
    const target = enemies.find((e) => !hasStatus(e, 'frozen') && !hasStatus(e, 'root') && !hasStatus(e, 'fear') && !hasStatus(e, 'weak')) ?? null;
    if (target) {
      const ctl = known.filter((s) => s.school === 'control' && ready(s) && manhattan(c.x, c.y, target.x, target.y) <= s.range);
      if (ctl.length) return castSpell(g, c, ctl[0], target) ? 'cast' : 'none';
    }
  }

  // 5. Ataque: a melhor magia ao alcance (em área se vários inimigos).
  const attacks = known.filter((s) => (s.kind === 'bolt' || s.kind === 'aoe' || s.kind === 'drain') && s.power > 0 && ready(s) && dist <= s.range);
  if (attacks.length) {
    const many = enemies.length >= 3;
    attacks.sort((a, b) => (many && a.kind === 'aoe' ? 1e3 : 0) + b.power - ((many && b.kind === 'aoe' ? 1e3 : 0) + a.power));
    const best = many ? attacks.find((s) => s.kind === 'aoe') ?? attacks[0] : attacks.sort((a, b) => b.power / b.cost - a.power / a.cost)[0];
    return castSpell(g, c, best, near) ? 'cast' : 'none';
  }
  // Sem mana ou sem magia ao alcance: se o inimigo colar, recua.
  if (dist <= 2 && m.role !== 'support') return 'retreat';
  return 'none';
}

/** Mago foge um passo do inimigo mais próximo (sem se afastar para dentro de paredes). */
export function mageRetreat(g: Game, c: Colonist, foe: Enemy): void {
  const w = g.world;
  let best: [number, number] | null = null;
  let bd = manhattan(c.x, c.y, foe.x, foe.y);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = c.x + dx;
    const y = c.y + dy;
    const d = manhattan(x, y, foe.x, foe.y);
    if (w.canPass(x, y) && d > bd) {
      bd = d;
      best = [x, y];
    }
  }
  if (best) g.moveTo(c, w.index(best[0], best[1]));
}

// ------------------------------------------------------------------ criaturas invocadas

export function updateMinion(g: Game, m: Minion): void {
  const def = MINIONS[m.kind];
  const w = g.world;
  tickStatus(g, m, (kind, power) => {
    if (kind === 'burn') m.hp -= power;
    else m.hp = Math.min(m.maxHp, m.hp + power);
  });
  if (m.cd > 0) m.cd--;
  const owner = g.colonists.find((k) => k.id === m.owner);
  if (g.tick >= m.until || m.hp <= 0 || !owner) {
    g.emit({ k: 'spell', x: m.x + 0.5, y: m.y + 0.5, tx: m.x + 0.5, ty: m.y + 0.5, el: 'shadow', kind: 'shift' });
    dismissMinionWork(g, m);
    g.minions = g.minions.filter((k) => k !== m);
    return;
  }
  if (hasStatus(m, 'frozen')) return;
  if (m.t < 1) {
    m.t = Math.min(1, m.t + 1 / (def.move * (hasStatus(m, 'slow') ? 2 : 1)));
    return;
  }
  // Alvo: inimigo mais perto (na mesma camada que o dono).
  const cave = w.inCave(owner.x);
  let foe: Enemy | null = null;
  let bd = 13;
  for (const e of g.enemies) {
    if (!!e.cave !== cave) continue;
    const d = manhattan(m.x, m.y, e.x, e.y);
    if (d < bd) {
      bd = d;
      foe = e;
    }
  }
  const step = (tx: number, ty: number): void => {
    let best: [number, number] | null = null;
    let d0 = manhattan(m.x, m.y, tx, ty);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = m.x + dx;
      const y = m.y + dy;
      const d = manhattan(x, y, tx, ty);
      if (w.canPass(x, y) && d < d0 && !g.minions.some((k) => k !== m && k.x === x && k.y === y) && !g.enemies.some((e) => e.x === x && e.y === y)) {
        d0 = d;
        best = [x, y];
      }
    }
    if (!best && g.tick % 6 === m.id % 6) {
      const p = findPath(w, m.x, m.y, tx, ty, 800);
      if (p && p.length > 0) {
        const n = p[0];
        best = [n % w.width, Math.floor(n / w.width)];
      }
    }
    if (best) {
      if (best[0] !== m.x) m.facing = best[0] > m.x ? 1 : -1;
      m.fx = m.x;
      m.fy = m.y;
      m.x = best[0];
      m.y = best[1];
      m.t = 0;
    }
  };
  if (foe) {
    if (m.job || m.carry) dismissMinionWork(g, m); // luta: larga o serviço
    if (foe.x !== m.x) m.facing = foe.x > m.x ? 1 : -1;
    if (bd <= def.range) {
      if (m.cd <= 0) {
        const dmg = Math.round((def.dmg[0] + g.rng.int(def.dmg[1] - def.dmg[0] + 1)) * (hasStatus(m, 'bless') ? 1.25 : 1));
        m.cd = def.cd;
        if (def.range > 1) g.emit({ k: 'spell', x: m.x + 0.5, y: m.y + 0.4, tx: foe.x + 0.5, ty: foe.y + 0.4, el: m.element, kind: 'bolt' });
        hurtEnemy(g, foe, dmg);
      }
      return;
    }
    step(foe.x, foe.y);
    return;
  }
  // Sem inimigos: ajuda na base (se o dono não está lutando) ou acompanha o dono.
  const od = manhattan(m.x, m.y, owner.x, owner.y);
  const sameLayer = w.inCave(m.x) === w.inCave(owner.x);
  if (minionShouldFollow(g, !!owner.fighting) || !sameLayer) {
    if (m.job || m.carry) dismissMinionWork(g, m);
  } else if (
    minionWorkStep(g, m, (tile) => {
      const x = tile % w.width;
      const y = Math.floor(tile / w.width);
      if (manhattan(x, y, m.x, m.y) !== 1 || !w.canPass(x, y) || g.minions.some((k) => k !== m && k.x === x && k.y === y) || g.enemies.some((e) => e.x === x && e.y === y)) return false;
      if (x !== m.x) m.facing = x > m.x ? 1 : -1;
      m.fx = m.x;
      m.fy = m.y;
      m.x = x;
      m.y = y;
      m.t = 0;
      return true;
    })
  ) {
    return;
  }
  if (!sameLayer || od > 30) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1]]) {
      if (w.canPass(owner.x + dx, owner.y + dy)) {
        m.x = m.fx = owner.x + dx;
        m.y = m.fy = owner.y + dy;
        break;
      }
    }
  } else if (od > 3 && !m.job) step(owner.x, owner.y);
}

/** Recupera e lança no tick do mago em combate livre (fora de formação). */
export function mageStep(g: Game, c: Colonist, foe: { enemy: Enemy; dist: number }): boolean {
  if (!c.magic || c.form || c.hp < 25) return false;
  const r = mageCombat(g, c);
  if (r === 'cast') {
    if (c.task) g.abortTask(c);
    return true;
  }
  if (r === 'retreat') {
    if (c.task) g.abortTask(c);
    c.fighting = true;
    mageRetreat(g, c, foe.enemy);
    return true;
  }
  return false;
}

/** Colonista sai do combate de magia (útil para o ritmo de movimento da forma). */
export const formSpeed = (c: Colonist): number => (c.form ? Math.max(0.5, Math.min(1.6, MOVE_TICKS / FORMS[c.form.kind].move)) : 1);

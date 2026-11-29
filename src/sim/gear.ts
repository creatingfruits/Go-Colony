import { FORMS } from '../data/spells';
import { ITEMS, isGear, type GearSlot, type ItemType } from '../data/items';
import { manhattan, skillLevel } from './common';
import type { Game } from './game';
import type { Colonist, Gear } from './types';

export const TOOL_SLOTS: GearSlot[] = ['axe', 'pickaxe', 'hoe', 'hammer', 'rod'];
export const ALL_SLOTS: GearSlot[] = [...TOOL_SLOTS, 'weapon', 'body', 'head', 'shield', 'clothes'];
export const SLOT_NAME: Record<GearSlot, string> = {
  axe: 'Machado',
  pickaxe: 'Picareta',
  hoe: 'Enxada',
  hammer: 'Martelo',
  rod: 'Vara',
  weapon: 'Arma',
  body: 'Armadura',
  head: 'Cabeça',
  shield: 'Escudo',
  clothes: 'Roupa',
};

export const slotOf = (type: ItemType): GearSlot | undefined => ITEMS[type]?.slot;

/** O colono tem Organização (transporte) suficiente para esta bolsa? */
export function canUseBag(c: Colonist, type: ItemType): boolean {
  const b = ITEMS[type]?.bag;
  return !!b && skillLevel(c.skills.carry) >= b.level;
}

/** Itens a mais que o colono carrega de uma vez graças à bolsa equipada (0 sem bolsa ou sem nível). */
export function carryBonus(c: Colonist): number {
  const g = c.equip.body;
  if (!g) return 0;
  const b = ITEMS[g.type]?.bag;
  return b && canUseBag(c, g.type) ? b.bonus : 0;
}

/** Quer usar bolsa no lugar da armadura? Soldados preferem armadura; carregadores, bolsa. */
export function wantsBag(c: Colonist): boolean {
  if (c.bodyPref === 'bag') return true;
  if (c.bodyPref === 'armor') return false;
  return !c.squad && (c.work.haul === 1 || c.focus === 'haul');
}

/** Quanto melhor, maior o valor. Usado para decidir se vale trocar o equipamento. */
export function gearScore(type: ItemType): number {
  const d = ITEMS[type];
  if (!d) return 0;
  if (d.cat === 'tool') return (d.power ?? 1) * 100;
  if (d.focus) return d.focus * 400 + (d.dur ?? 0) / 50;
  if (d.cat === 'weapon') return (d.dmg ?? 0) * 10 * (d.range && d.range > 1 ? 1.15 : 1) + (d.dur ?? 0) / 50;
  if (d.bag) return d.bag.bonus;
  if (d.cat === 'armor') return (d.def ?? 0) * 3;
  return (d.warm ?? 0) + (d.beauty ?? 0) * 3;
}

/** Multiplicador de velocidade da ferramenta do tipo (sem ferramenta = 1, pesca sem vara = 0.5). */
export function toolPower(c: Colonist, slot: GearSlot | undefined): number {
  if (!slot) return 1;
  const g = c.equip[slot];
  if (g) return ITEMS[g.type].power ?? 1;
  return slot === 'rod' ? 0.5 : 1;
}

/** Desgasta o equipamento; quando chega a zero ele quebra. */
export function wear(g: Game, c: Colonist, slot: GearSlot, amount = 1): void {
  const gear = c.equip[slot];
  if (!gear) return;
  gear.dur -= amount;
  if (gear.dur <= 0) {
    delete c.equip[slot];
    g.say(c, '💔', 50);
    g.emit({ k: 'gain', x: c.x + 0.5, y: c.y - 0.5, text: `${ITEMS[gear.type].name} quebrou!`, color: '#ff9a9a' });
    g.log(`${c.name} quebrou: ${ITEMS[gear.type].name}.`, 'bad');
  }
}

export interface WeaponStats {
  type: ItemType | null;
  dmg: number;
  cd: number;
  range: number;
  needsAmmo: boolean;
}

export function weaponOf(c: Colonist): WeaponStats {
  if (c.form) {
    // Metamorfo: golpes da criatura.
    const f = FORMS[c.form.kind];
    return { type: null, dmg: Math.round((f.dmg[0] + f.dmg[1]) / 2), cd: f.cd, range: 1, needsAmmo: false };
  }
  const w = c.equip.weapon;
  if (!w) return { type: null, dmg: 3, cd: 8, range: 1, needsAmmo: false };
  const d = ITEMS[w.type];
  return { type: w.type, dmg: d.dmg ?? 3, cd: d.cd ?? 8, range: d.range ?? 1, needsAmmo: !!d.ammo };
}

/** Redução total de dano (0..0.8). */
export function armorReduction(c: Colonist): number {
  if (c.form) return FORMS[c.form.kind].def;
  let def = 0;
  for (const s of ['body', 'head', 'shield'] as GearSlot[]) {
    const gr = c.equip[s];
    if (gr) def += ITEMS[gr.type].def ?? 0;
  }
  return Math.min(0.65, def / 100);
}

export function armorWeight(c: Colonist): number {
  let w = 0;
  for (const s of ['body', 'head', 'shield'] as GearSlot[]) {
    const gr = c.equip[s];
    if (gr) w += ITEMS[gr.type].weight ?? 0;
  }
  return Math.min(0.3, w);
}

export function warmth(c: Colonist): number {
  let w = 0;
  for (const s of ['clothes', 'head', 'body'] as GearSlot[]) {
    const gr = c.equip[s];
    if (gr) w += ITEMS[gr.type].warm ?? (s === 'body' ? 8 : 0);
  }
  return w;
}

/** Equipa o item; devolve o que estava no slot (para ser largado no chão). */
export function equipGear(c: Colonist, type: ItemType, dur: number): Gear | undefined {
  const slot = slotOf(type);
  if (!slot) return undefined;
  const old = c.equip[slot];
  c.equip[slot] = { type, dur };
  return old;
}

/** Procura um equipamento melhor (no chão ou em baús acessíveis). Devolve o tile e o tipo, ou null. */
export function findBetterGear(g: Game, c: Colonist): { i: number; type: ItemType } | null {
  let best: { i: number; type: ItemType } | null = null;
  let bestGain = 0;
  const own = g.cache.own.get(c.id);
  for (const [i, it] of g.stacks()) {
    if (!isGear(it.type) || g.claims.has(`item:${i}`) || g.isUnreachable('equip', i)) continue;
    // Baús de outros quartos são particulares; os de estoque guardam o que sobra e podem ser usados.
    if (g.inForeignRoom(c, i)) continue;
    const slot = slotOf(it.type);
    if (!slot) continue;
    // Cajados são dos magos (e magos só querem cajados na mão).
    const staff = (ITEMS[it.type].focus ?? 0) > 0;
    if (slot === 'weapon' && (staff !== !!c.magic)) continue;
    const cur = c.equip[slot];
    let gain = gearScore(it.type) - (cur ? gearScore(cur.type) : -1);
    if (slot === 'body') {
      // Bolsa e armadura disputam o mesmo lugar: a escolha do colono (ou da função) manda.
      const bag = !!ITEMS[it.type].bag;
      const curBag = !!(cur && ITEMS[cur.type].bag);
      if (bag && (!canUseBag(c, it.type) || !wantsBag(c))) continue;
      if (!bag && wantsBag(c)) continue;
      if (bag && cur && !curBag) gain = 1000;
      else if (!bag && curBag) gain = 1000 + gearScore(it.type);
    }
    if (gain <= 0) continue;
    const d = manhattan(c.x, c.y, it.x, it.y);
    const score = gain - d * 0.5 + (i === own ? 3 : 0);
    if (score > bestGain) {
      bestGain = score;
      best = { i, type: it.type };
    }
  }
  return best;
}

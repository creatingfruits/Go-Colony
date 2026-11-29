import type { Colonist } from './types';
import { armorWeight, warmth } from './gear';
import { isWinter } from './common';
import { traitOf } from '../data/traits';
import type { Game } from './game';

export interface Efficiency {
  mult: number;
  /** [motivo, fator] para a interface. */
  notes: Array<[string, number]>;
}

/** O desempenho do colono depende de energia, fome, humor e vida. */
export function efficiency(c: Colonist): Efficiency {
  const notes: Array<[string, number]> = [];
  const add = (label: string, f: number) => notes.push([label, f]);
  if (c.energy < 10) add('Exausto', 0.5);
  else if (c.energy < 30) add('Cansado', 0.7);
  else if (c.energy < 55) add('Sem muita energia', 0.9);
  if (c.hunger < 10) add('Faminto', 0.6);
  else if (c.hunger < 30) add('Com fome', 0.85);
  if (c.mood < 25) add('Deprimido', 0.75);
  else if (c.mood < 45) add('Triste', 0.9);
  else if (c.mood >= 85) add('Muito feliz', 1.1);
  if (c.hp < 40) add('Muito ferido', 0.7);
  else if (c.hp < 70) add('Ferido', 0.9);
  const trait = traitOf(c.id);
  if (trait === 'diligent') add('Esforçado', 1.1);
  else if (trait === 'lazy') add('Preguiçoso', 0.9);
  let mult = 1;
  for (const [, f] of notes) mult *= f;
  return { mult: Math.max(0.3, Math.min(1.3, mult)), notes };
}

/** Velocidade de caminhada (1 = normal): cansaço, fome, ferimentos e peso da armadura. */
export function walkSpeed(c: Colonist, floorSpeed: number): number {
  const eff = efficiency(c).mult;
  return Math.max(0.35, Math.sqrt(Math.min(1.1, eff)) * floorSpeed * (1 - armorWeight(c)));
}

/** Humor-alvo e a lista de motivos. */
export function moodFactors(g: Game, c: Colonist): Array<[string, number]> {
  const out: Array<[string, number]> = [['Base', 70]];
  if (c.hunger < 30) out.push(['Com muita fome', -25]);
  else if (c.hunger < 55) out.push(['Com fome', -10]);
  if (c.energy < 25) out.push(['Cansaço', -15]);
  if (c.hp < 50) out.push(['Dor', -8]);
  if (c.bed >= 0) out.push(g.roomOwner[c.bed] === c.id ? ['Quarto próprio', 6] : ['Cama própria', 3]);
  else out.push(['Sem cama própria', -3]);
  if (c.groundSleep > 0) out.push(['Dormiu no chão', -10]);
  if (c.bedBonus > 0) out.push(['Dormiu bem', 8]);
  const trait = traitOf(c.id);
  if (c.social > 0) out.push(['Conversou com alguém', trait === 'social' ? 14 : 8]);
  else if (trait === 'social' && g.tick - c.lastChat > 4800) out.push(['Sente falta de conversar', -6]);
  if (trait === 'optimist') out.push(['Otimista', 6]);
  else if (trait === 'pessimist') out.push(['Pessimista', -6]);
  if (c.ambience >= 1) out.push(['Ambiente agradável', Math.round(c.ambience)]);
  const wearing = c.equip.clothes;
  if (!wearing) out.push(['Sem roupa', -12]);
  if (isWinter(g.tick)) {
    const cold = Math.max(0, 28 - warmth(c));
    if (cold > 0) out.push(['Frio', -Math.round(cold * 0.4)]);
  }
  for (const b of c.buffs) if (b.until > g.tick) out.push([b.label, b.mood]);
  return out;
}

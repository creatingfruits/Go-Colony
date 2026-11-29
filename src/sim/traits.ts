import { traitOf } from '../data/traits';

/** Multiplicador da velocidade com que fome/cansaço sobem, conforme o traço. */
export function traitRate(id: number, need: 'hunger' | 'energy'): number {
  const t = traitOf(id);
  if (need === 'hunger') return t === 'glutton' ? 1.3 : t === 'frugal' ? 0.75 : 1;
  return t === 'sleepy' ? 1.25 : t === 'energetic' ? 0.8 : 1;
}

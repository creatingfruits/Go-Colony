/** Traços de personalidade: cada colono tem um, fixo (sorteado pelo id, então saves antigos também têm). */
export type Trait = 'glutton' | 'frugal' | 'sleepy' | 'energetic' | 'optimist' | 'pessimist' | 'diligent' | 'lazy' | 'social' | 'tough';

export interface TraitInfo {
  name: string;
  icon: string;
  desc: string;
}

export const TRAITS: Trait[] = ['glutton', 'frugal', 'sleepy', 'energetic', 'optimist', 'pessimist', 'diligent', 'lazy', 'social', 'tough'];

export const TRAIT_INFO: Record<Trait, TraitInfo> = {
  glutton: { name: 'Comilão', icon: '🍖', desc: 'Sente fome 30% mais rápido.' },
  frugal: { name: 'Frugal', icon: '🥔', desc: 'Sente fome 25% mais devagar.' },
  sleepy: { name: 'Dorminhoco', icon: '😴', desc: 'Cansa 25% mais rápido.' },
  energetic: { name: 'Disposto', icon: '⚡', desc: 'Cansa 20% mais devagar.' },
  optimist: { name: 'Otimista', icon: '😄', desc: 'Humor +6 sempre.' },
  pessimist: { name: 'Pessimista', icon: '😒', desc: 'Humor −6 sempre.' },
  diligent: { name: 'Esforçado', icon: '💪', desc: 'Trabalha 10% mais rápido.' },
  lazy: { name: 'Preguiçoso', icon: '🥱', desc: 'Trabalha 10% mais devagar.' },
  social: { name: 'Sociável', icon: '🗣️', desc: 'Adora conversar (+humor), mas fica triste se passa muito tempo sozinho.' },
  tough: { name: 'Durão', icon: '🛡️', desc: 'Leva 15% menos dano.' },
};

/** Traço do colono, fixo e derivado do id (sem consumir números aleatórios da simulação). */
export const traitOf = (id: number): Trait => TRAITS[((Math.imul(id + 7, 2654435761) >>> 0) >>> 8) % TRAITS.length];

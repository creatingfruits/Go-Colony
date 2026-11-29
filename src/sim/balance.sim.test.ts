/* Simulador de balanceamento: BALANCE=1 npx vitest run src/sim/balance.sim.test.ts */
import { appendFileSync } from 'node:fs';
import { describe, it } from 'vitest';

const OUT = process.env.BALANCE_OUT ?? '/tmp/balance.txt';
const out = (line: string): void => appendFileSync(OUT, line + '\n');
import { Game } from './game';
import { makeMage, refreshSpells } from './magic';
import { spawnRaid, raidSize } from './combat';
import type { Colonist } from './types';
import type { Element } from '../data/spells';
import type { ItemType } from '../data/items';

const ON = !!process.env.BALANCE;

type Tier = 'none' | 'wood' | 'leather' | 'iron' | 'steel';
const KIT: Record<Tier, { weapon?: ItemType; body?: ItemType; head?: ItemType; shield?: ItemType }> = {
  none: {},
  wood: { weapon: 'club', shield: 'wood_shield' },
  leather: { weapon: 'spear', body: 'leather_armor', head: 'leather_cap', shield: 'wood_shield' },
  iron: { weapon: 'sword', body: 'iron_armor', head: 'iron_helmet', shield: 'iron_shield' },
  steel: { weapon: 'steel_sword', body: 'steel_armor', head: 'steel_helmet', shield: 'steel_shield' },
};
const DUR: Partial<Record<ItemType, number>> = {};

function dress(c: Colonist, tier: Tier): void {
  const k = KIT[tier];
  c.equip = {};
  for (const [slot, t] of Object.entries(k)) c.equip[slot as 'weapon'] = { type: t as ItemType, dur: DUR[t as ItemType] ?? 400 };
}

interface Opts {
  tier: Tier;
  soldiers: number;
  mages?: { level: number; affinity: Element; n?: number; archetype?: 'none' | 'necromancer' | 'summoner' | 'shapeshifter' }[];
  size: number;
  day?: number;
}

function battle(seed: number, o: Opts): { won: boolean; deaths: number; ticks: number } {
  const g = new Game(seed);
  while (g.colonists.length < o.soldiers + (o.mages?.reduce((a, m) => a + (m.n ?? 1), 0) ?? 0)) g.spawnColonist();
  g.options.raids = 'off';
  g.enemies = [];
  g.tick = Math.round((o.day ?? 10) * 2400);
  const list = g.colonists.slice();
  const total = list.length;
  let idx = 0;
  for (let i = 0; i < o.soldiers; i++, idx++) {
    const c = list[idx];
    c.squad = true;
    dress(c, o.tier);
  }
  for (const m of o.mages ?? []) {
    for (let k = 0; k < (m.n ?? 1); k++, idx++) {
      const c = list[idx];
      c.role = 'mage';
      c.squad = true;
      c.skills.magic = m.level * 60;
      makeMage(g, c, { affinity: m.affinity, archetype: m.archetype ?? 'none' });
      c.skills.magic = m.level * 60;
      refreshSpells(c);
      c.magic!.mana = c.magic!.maxMana;
      dress(c, 'none');
      c.equip.weapon = { type: 'oak_staff', dur: 220 };
    }
  }
  g.squad.drafted = true;
  g.squad.version++;
  spawnRaid(g, 0, o.size);
  let t = 0;
  for (; t < 9000; t++) {
    g.step();
    if (g.enemies.filter((e) => !e.cave).length === 0) break;
    if (g.colonists.length === 0) break;
  }
  const survivors = g.colonists.length;
  return { won: g.enemies.filter((e) => !e.cave).length === 0 && survivors > 0, deaths: total - survivors, ticks: t };
}

function sweep(label: string, o: Opts, seeds = 14): void {
  let wins = 0;
  let deaths = 0;
  let ticks = 0;
  for (let s = 0; s < seeds; s++) {
    const r = battle(100 + s * 7, o);
    if (r.won) wins++;
    deaths += r.deaths;
    ticks += r.ticks;
  }
  out(`${label.padEnd(46)} vitória ${String(Math.round((wins / seeds) * 100)).padStart(3)}%  mortes/luta ${(deaths / seeds).toFixed(2)}  duração ${Math.round(ticks / seeds)}t`);
}

const SIZES = (process.env.BALANCE_SIZES ?? '4,7,11').split(',').map(Number);
const DAY = Number(process.env.BALANCE_DAY ?? 10);
const SOLD = Number(process.env.BALANCE_SOLDIERS ?? 4);
const SEEDS = Number(process.env.BALANCE_SEEDS ?? 10);

describe.skipIf(!ON)('balanceamento', () => {
  it('invasões vs equipamentos e magos', () => {
    for (const size of SIZES) {
      for (const tier of ['none', 'wood', 'leather', 'iron', 'steel'] as Tier[]) sweep(`${size} inimigos, ${SOLD} soldados ${tier} (dia ${DAY})`, { tier, soldiers: SOLD, size, day: DAY }, SEEDS);
      for (const lv of [2, 5, 8]) sweep(`${size} inim., 1 mago fogo nv${lv} + 3 soldados couro`, { tier: 'leather', soldiers: 3, mages: [{ level: lv, affinity: 'fire' }], size, day: DAY }, SEEDS);
      sweep(`${size} inim., 4 magos fogo nv5 + 0 soldados`, { tier: 'none', soldiers: 0, mages: [{ level: 5, affinity: 'fire', n: 4 }], size, day: DAY }, SEEDS);
      sweep(`${size} inim., 1 invocador nv7 + 3 couro`, { tier: 'leather', soldiers: 3, mages: [{ level: 7, affinity: 'fire', archetype: 'summoner' }], size, day: DAY }, SEEDS);
      sweep(`${size} inim., 1 necromante nv7 + 3 couro`, { tier: 'leather', soldiers: 3, mages: [{ level: 7, affinity: 'fire', archetype: 'necromancer' }], size, day: DAY }, SEEDS);
      out('');
    }
  }, 1800000);
});

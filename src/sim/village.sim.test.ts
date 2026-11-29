/* Simulador das aldeias: VBAL=<modo> npx vitest run src/sim/village.sim.test.ts  (modos: siege, econ, hostility) */
import { appendFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { CULTURE_LIST, CULTURES, type Culture } from '../data/villages';
import { ITEMS } from '../data/defs';
import { Game } from './game';
import { buyPrice, sellPrice, forSale, squadPower, villagePower } from './diplomacy';
import { standDownSiege, startVillageSiege } from './siege';
import { refreshCounts, villageLevel, stanceOf } from './village';
import type { Colonist } from './types';
import type { ItemType } from '../data/items';

const MODE = process.env.VBAL ?? '';
const OUT = process.env.VBAL_OUT ?? '/tmp/vbal.txt';
const out = (l: string): void => appendFileSync(OUT, l + '\n');

type Tier = 'wood' | 'leather' | 'iron' | 'steel';
const KIT: Record<Tier, Record<string, ItemType>> = {
  wood: { weapon: 'club', shield: 'wood_shield' },
  leather: { weapon: 'spear', body: 'leather_armor', head: 'leather_cap', shield: 'wood_shield' },
  iron: { weapon: 'sword', body: 'iron_armor', head: 'iron_helmet', shield: 'iron_shield' },
  steel: { weapon: 'steel_sword', body: 'steel_armor', head: 'steel_helmet', shield: 'steel_shield' },
};
const dress = (c: Colonist, t: Tier): void => {
  c.equip = {};
  for (const [slot, type] of Object.entries(KIT[t])) c.equip[slot as 'weapon'] = { type, dur: 500 };
};

function siegeFight(seed: number, culture: Culture, vTier: number, vPop: number, soldiers: number, kit: Tier): { won: boolean; deaths: number; size: number } {
  const g = new Game(seed);
  g.nextRaid = 1e9;
  g.options.autoDraft = false;
  while (g.colonists.length < soldiers) g.spawnColonist();
  g.colonists.forEach((c, i) => {
    if (i < soldiers) {
      c.squad = true;
      dress(c, kit);
    }
  });
  g.squad.drafted = true;
  g.squad.version++;
  const v = g.villages.find((k) => k.culture === culture) ?? g.villages[0];
  v.culture = culture;
  v.discovered = true;
  v.built = 26;
  v.pop = vPop;
  v.tier = vTier;
  v.era = vTier >= 3 ? 4 : vTier >= 2 ? 2 : 0;
  refreshCounts(v);
  g.tick = 4800 * 30; // pior caso: dia 30, cerco na força total
  startVillageSiege(g, v, 1);
  const size = g.enemies.filter((e) => e.village).length;
  for (const e of g.enemies) if (e.hold) e.hold.until = g.tick;
  const n0 = g.colonists.length;
  for (let t = 0; t < 9000; t++) {
    g.step();
    if (g.enemies.filter((e) => !e.cave && e.village).length === 0 || g.colonists.length === 0) break;
  }
  return { won: g.colonists.length > 0 && g.enemies.filter((e) => e.village).length === 0, deaths: n0 - g.colonists.length, size };
}

describe.skipIf(MODE !== 'siege')('cercos', () => {
  it('exércitos por cultura contra a esquadra', () => {
    for (const culture of CULTURE_LIST) {
      for (const [vt, pop] of [[1, 24], [2, 36], [3, 48]] as const) {
        for (const [n, kit] of [[4, 'leather'], [6, 'iron'], [8, 'steel']] as Array<[number, Tier]>) {
          let wins = 0;
          let deaths = 0;
          let size = 0;
          const S = 5;
          for (let s = 0; s < S; s++) {
            const r = siegeFight(920 + s * 13, culture, vt, pop, n, kit);
            wins += r.won ? 1 : 0;
            deaths += r.deaths;
            size += r.size;
          }
          out(`${culture.padEnd(9)} tier${vt} pop${pop}  ${n} soldados ${kit.padEnd(7)}  exército~${Math.round(size / S)}  vitória ${Math.round((wins / S) * 100)}%  mortes ${(deaths / S).toFixed(1)}`);
        }
      }
      out('');
    }
  }, 3_000_000);
});

describe.skipIf(MODE !== 'econ')('economia', () => {
  it('arbitragem e preços', () => {
    const g = new Game(920);
    for (const v of g.villages) {
      v.discovered = true;
      v.relation = 30;
    }
    // viagem de ida e volta na mesma aldeia: nunca pode dar lucro
    let worstSame = -Infinity;
    for (const v of g.villages) for (const item of Object.keys(ITEMS)) if (ITEMS[item].value > 0) worstSame = Math.max(worstSame, sellPrice(v, item) - buyPrice(v, item));
    out(`arbitragem na mesma aldeia (vender − comprar), pior caso: ${worstSame}`);
    // entre aldeias: compra na mais barata e vende na que mais paga
    const rows: Array<[string, number, string, string]> = [];
    for (const item of Object.keys(ITEMS)) {
      if (!(ITEMS[item].value > 0)) continue;
      let cheap: [number, string] | null = null;
      let rich: [number, string] | null = null;
      for (const v of g.villages) {
        const sale = forSale(v).find((x) => x[0] === item);
        if (sale && (!cheap || sale[2] < cheap[0])) cheap = [sale[2], v.name];
        const sp = sellPrice(v, item);
        if (!rich || sp > rich[0]) rich = [sp, v.name];
      }
      if (cheap && rich) rows.push([item, rich[0] - cheap[0], `${cheap[1]}@${cheap[0]}`, `${rich[1]}@${rich[0]}`]);
    }
    rows.sort((a, b) => b[1] - a[1]);
    out('maiores margens de arbitragem entre aldeias (venda − compra por unidade):');
    for (const r of rows.slice(0, 12)) out(`  ${r[0].padEnd(14)} +${r[1]}  compra ${r[2]}  vende ${r[3]}`);
    out(`margem média positiva: ${(rows.filter((r) => r[1] > 0).reduce((a, r) => a + r[1], 0) / Math.max(1, rows.filter((r) => r[1] > 0).length)).toFixed(1)}`);
    // quanto vale um dia de produção típica da colônia vendida
    const v = g.villages.find((k) => k.culture === 'trade')!;
    const worth = (item: string, perDay: number): string => `${item}:${perDay}/dia=${perDay * sellPrice(v, item)}🪙`;
    out('venda de produção diária típica (aldeia mercantil, relação 30): ' + [worth('wood', 80), worth('stone', 30), worth('potato', 30), worth('bread', 12), worth('ingot', 4), worth('sword', 1)].join(' '));
  });
});

describe.skipIf(MODE !== 'hostility')('hostilidade', () => {
  it('ritmo de ultimatos em 40 dias, com a colônia pagando tributo', () => {
    const g = new Game(920);
    for (const v of g.villages) v.discovered = true;
    const cx = Math.round(g.colony.x);
    const cy = Math.round(g.colony.y);
    g.paintZone('farm', 2, { x0: cx - 10, y0: cy - 3, x1: cx - 3, y1: cy });
    g.options.raids = 'normal';
    g.nextRaid = 1e9;
    g.gold = 100000;
    const seen = new Map<string, number>();
    let last = '';
    for (let d = 1; d <= 40; d++) {
      for (let i = 0; i < 4800; i++) {
        g.step();
        for (const c of g.colonists) if (i % 50 === 0) c.hunger = 100;
        if (g.raid?.village && g.raid.phase === 'warning') {
          const key = `${g.raid.village}:${g.raid.at}`;
          if (key !== last) {
            last = key;
            const v = g.villages[g.raid.village - 1];
            seen.set(v.culture, (seen.get(v.culture) ?? 0) + 1);
            out(`dia ${d}: cerco de ${v.name} (${v.culture}) relação ${Math.round(v.relation)} tier ${v.tier} guardas ${v.guards} exército ${g.enemies.filter((e) => e.village === v.id).length}`);
            standDownSiege(g, v);
            v.relation = Math.min(100, v.relation + 12);
            v.lastRaid = g.tick;
          }
        }
      }
      if (d % 10 === 0) out(`  dia ${d}: relações ${g.villages.map((v) => `${v.culture[0]}${Math.round(v.relation)}${v.war ? 'W' : ''}${v.allied ? 'A' : ''}`).join(' ')}`);
    }
    out('cercos por cultura: ' + JSON.stringify(Object.fromEntries(seen)));
    out('posturas finais: ' + g.villages.map((v) => stanceOf(v)[0]).join(''));
    void CULTURES;
    void villageLevel;
    void squadPower;
    void villagePower;
  }, 600_000);
});

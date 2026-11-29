/* Simulador da economia do dia a dia: ECON=1 npx vitest run src/sim/economy.sim.test.ts */
import { appendFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { Game } from './game';
import { Tile } from './world';
import { DAY_TICKS } from './common';
import { ITEMS } from '../data/defs';

const ON = !!process.env.ECON;
const OUT = process.env.ECON_OUT ?? '/tmp/econ.txt';
const out = (l: string): void => appendFileSync(OUT, l + '\n');
const DAYS = Number(process.env.ECON_DAYS ?? 10);
const FARM = Number(process.env.ECON_FARM ?? 24);
const CROP = Number(process.env.ECON_CROP ?? 2);
const SEED = Number(process.env.ECON_SEED ?? 920);
const RAIDS = process.env.ECON_RAIDS === '1';

function colony(): Game {
  const g = new Game(SEED);
  if (!RAIDS) g.options.raids = 'off';
  const w = g.world;
  const cx = Math.round(g.colony.x);
  const cy = Math.round(g.colony.y);
  for (let dy = -14; dy <= 14; dy++) for (let dx = -18; dx <= 18; dx++) {
    const i = w.index(cx + dx, cy + dy);
    if (w.tiles[i] === Tile.Water) continue;
    w.tiles[i] = Tile.Grass;
    w.structure[i] = 0;
    w.anchor[i] = 0;
  }
  g.paintZone('stock', 0, { x0: cx + 2, y0: cy - 2, x1: cx + 9, y1: cy + 3 });
  if (FARM > 0) {
    const rows = Math.ceil(FARM / 8);
    g.paintZone('farm', CROP, { x0: cx - 10, y0: cy - 3, x1: cx - 3, y1: cy - 3 + rows - 1 });
  }
  g.designate('chop', { x0: cx - 30, y0: cy - 25, x1: cx + 30, y1: cy + 25 });
  g.refreshCache();
  return g;
}

const stockOf = (g: Game, pred: (t: string) => boolean): number => {
  let n = 0;
  for (const it of g.items.values()) if (pred(it.type)) n += it.count;
  for (const list of g.chests.values()) for (const it of list) if (pred(it.type)) n += it.count;
  return n;
};
const isFood = (t: string): boolean => !!ITEMS[t as keyof typeof ITEMS]?.food;

describe.skipIf(!ON)('economia', () => {
  it('colônia ao longo dos dias', () => {
    const g = colony();
    out(`# farm=${FARM} crop=${CROP} seed=${SEED} raids=${RAIDS}`);
    out('dia  pop  fome  humor  energia  comida  madeira  pedra  mortos  dormindo');
    for (let d = 1; d <= DAYS; d++) {
      for (let t = 0; t < DAY_TICKS; t++) g.step();
      if (g.colonists.length === 0) {
        out(`${String(d).padStart(3)}  colônia extinta`);
        break;
      }
      const n = g.colonists.length;
      const avg = (f: (c: (typeof g.colonists)[number]) => number): string => (g.colonists.reduce((a, c) => a + f(c), 0) / n).toFixed(0);
      const asleep = g.colonists.filter((c) => c.sleeping).length;
      out(`${String(d).padStart(3)}  ${String(n).padStart(3)}  ${avg((c) => c.hunger).padStart(4)}  ${avg((c) => c.mood).padStart(5)}  ${avg((c) => c.energy).padStart(7)}  ${String(stockOf(g, isFood)).padStart(6)}  ${String(stockOf(g, (t) => t === 'wood')).padStart(7)}  ${String(stockOf(g, (t) => t === 'stone')).padStart(5)}  ${String(g.stats.deaths).padStart(6)}  ${asleep}/${n}`);
    }
  }, 900000);
});

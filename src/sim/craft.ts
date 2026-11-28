import { ITEMS, RECIPE_BY_ID, STATION_WORK, type Recipe, type WorkType } from '../data/defs';
import { manhattan } from './common';
import type { Game } from './game';
import type { Bill, Colonist, Task } from './types';

/** Há ingredientes suficientes em algum lugar da colônia? */
export function hasIngredients(g: Game, rec: Recipe): boolean {
  return Object.keys(rec.in).every((t) => g.countItem(t) >= (rec.in[t] ?? 0));
}

/** A produção ainda precisa ser feita e dá para executá-la agora? */
export function billWants(g: Game, bill: Bill): boolean {
  const rec = RECIPE_BY_ID[bill.recipe];
  if (!rec || bill.paused) return false;
  if (bill.mode === 'count' && bill.done >= bill.amount) return false;
  if (bill.mode === 'until') {
    const first = Object.keys(rec.out)[0];
    if (g.countItem(first) >= bill.amount) return false;
  }
  return hasIngredients(g, rec);
}

/** Procura uma bancada do tipo de trabalho com uma produção pendente. */
export function tryCraft(g: Game, c: Colonist, wt: WorkType): boolean {
  const w = g.world;
  const stations = g.cache.station
    .filter((i) => STATION_WORK[w.structure[i]] === wt && !g.claims.has(`craft:${i}`) && !g.isUnreachable('craft', i))
    .sort(
      (a, b) =>
        manhattan(c.x, c.y, a % w.width, Math.floor(a / w.width)) -
        manhattan(c.x, c.y, b % w.width, Math.floor(b / w.width)),
    );
  for (const idx of stations.slice(0, 3)) {
    const bill = g.bills.get(idx)?.find((b) => billWants(g, b));
    if (bill && startCraftAt(g, c, idx, bill)) return true;
  }
  return false;
}

export function startCraftAt(g: Game, c: Colonist, idx: number, bill?: Bill): boolean {
  const b = bill ?? g.bills.get(idx)?.find((k) => billWants(g, k));
  if (!b || g.claims.has(`craft:${idx}`)) return false;
  const rec = RECIPE_BY_ID[b.recipe];
  const r = g.reach(c, idx, true);
  if (!r) {
    g.markUnreachable('craft', idx);
    return false;
  }
  const w = g.world;
  return g.begin(c, 'craft', { tx: idx % w.width, ty: Math.floor(idx / w.width), sx: r.sx, sy: r.sy }, r.path, rec.work, [`craft:${idx}`], {
    aux: b.id,
    recipe: b.recipe,
  });
}

/** Ao chegar na bancada: consome os ingredientes (ou desiste se acabaram). */
export function arriveCraft(g: Game, c: Colonist, task: Task): boolean {
  void c;
  const idx = g.world.index(task.tx, task.ty);
  const bill = g.bills.get(idx)?.find((b) => b.id === task.aux);
  const rec = task.recipe ? RECIPE_BY_ID[task.recipe] : undefined;
  if (!bill || !rec || !billWants(g, bill)) return false;
  for (const t of Object.keys(rec.in)) g.consume(t, rec.in[t]!);
  task.work = rec.work;
  task.total = rec.work;
  return true;
}

export function completeCraft(g: Game, c: Colonist, task: Task): void {
  const rec = task.recipe ? RECIPE_BY_ID[task.recipe] : undefined;
  if (!rec) return;
  const idx = g.world.index(task.tx, task.ty);
  for (const t of Object.keys(rec.out)) g.produce(t, rec.out[t]!, task.sx, task.sy);
  const bill = g.bills.get(idx)?.find((b) => b.id === task.aux);
  if (bill) {
    bill.done++;
    if (bill.mode === 'count' && bill.done >= bill.amount) {
      g.removeBill(idx, bill.id);
      g.log(`Produção concluída: ${Object.keys(rec.out).map((t) => ITEMS[t].name).join(', ')}.`, 'good');
    }
  }
  g.addXp(c, g.taskSkill(task), 20);
}

export const recipeTitle = (rec: Recipe): string =>
  Object.keys(rec.out)
    .map((t) => `${rec.out[t]}× ${ITEMS[t].name}`)
    .join(' + ');
export const recipeCost = (rec: Recipe): string =>
  Object.keys(rec.in)
    .map((t) => `${rec.in[t]} ${ITEMS[t].name.toLowerCase()}`)
    .join(', ');

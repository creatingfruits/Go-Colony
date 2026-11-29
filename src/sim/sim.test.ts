import { describe, expect, it } from 'vitest';
import { canRotate } from '../data/structs';
import { ROLES } from '../data/defs';
import { CROPS, ITEMS, RECIPES, STATION_IDS, STATION_WORK, STRUCTS } from '../data/defs';
import { DAY_TICKS, Game, formatDate, hourOf, ticksPerSecond } from './game';
import type { Colonist } from './types';
import { damageColonist, damageStruct, killEnemy } from './combat';
import { commandOptions } from './commands';
import { efficiency, moodFactors } from './needs';
import { findPath, pathPolicy } from './pathfinding';
import { addStatus, spawnMinion, hasStatus, makeMage, mageCombat, refreshSpells, spellPower } from './magic';
import { SPELLS, type Archetype, type Element } from '../data/spells';
import { armorReduction, weaponOf } from './gear';
import { colonistAttack } from './combat';
import { power, rankMembers, rowClass } from './formation';
import { canUseBag, carryBonus, findBetterGear } from './gear';
import { CENTER_X, CENTER_Y, STAIRS_X, STAIRS_Y, SURFACE_H, SURFACE_W, Tile, generateWorld } from './world';

const center = (_g: Game) => ({ cx: CENTER_X, cy: CENTER_Y });

function run(g: Game, ticks: number, each?: () => void, every = 25): void {
  for (let i = 0; i < ticks; i++) {
    g.step();
    if (each && i % every === 0) each();
  }
}

const moodFactorsOf = moodFactors;
const damageColonistProbe = killEnemy;
const S = (key: string): number => Object.values(STRUCTS).find((s) => s.key === key)!.id;
const items = (g: Game, type: string) => [...g.items.values()].filter((i) => i.type === type);

/** Árvore alcançável mais próxima de uma distância mínima do centro. */
function findTree(g: Game, minDist = 7): number {
  const w = g.world;
  const { cx, cy } = center(g);
  for (let r = minDist; r < 25; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (!w.inBounds(x, y) || !w.trees[w.index(x, y)]) continue;
        if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oy]) => findPath(w, cx, cy, x + ox, y + oy) !== null)) {
          return w.index(x, y);
        }
      }
    }
  }
  return -1;
}

describe('dados', () => {
  it('receitas só usam itens e bancadas que existem', () => {
    for (const r of RECIPES) {
      expect(STRUCTS[r.station]?.station, `bancada de ${r.id}`).toBe(true);
      for (const t of [...Object.keys(r.in), ...Object.keys(r.out)]) expect(ITEMS[t], `${r.id}: ${t}`).toBeDefined();
    }
    for (const id of STATION_IDS) expect(STATION_WORK[id], `trabalho da bancada ${id}`).toBeDefined();
  });

  it('há várias formas de obter o mesmo item', () => {
    const makers = (item: string) => RECIPES.filter((r) => item in r.out).length;
    expect(makers('ingot')).toBeGreaterThanOrEqual(3);
    expect(makers('arrow')).toBeGreaterThanOrEqual(2);
    expect(makers('cloth')).toBeGreaterThanOrEqual(2);
    expect(makers('roast_potato')).toBeGreaterThanOrEqual(2);
    expect(makers('beer')).toBeGreaterThanOrEqual(2);
  });

  it('o dia e a noite são longos e o relógio começa de manhã', () => {
    expect(DAY_TICKS).toBeGreaterThanOrEqual(2400);
    expect(hourOf(0)).toBeCloseTo(6, 1);
  });
});

describe('world', () => {
  it('é determinístico para a mesma seed', () => {
    const a = generateWorld(42);
    const b = generateWorld(42);
    expect(Array.from(a.tiles)).toEqual(Array.from(b.tiles));
    expect(Array.from(a.trees)).toEqual(Array.from(b.trees));
    expect(Array.from(a.ore)).toEqual(Array.from(b.ore));
  });

  it('mantém a área inicial caminhável', () => {
    const w = generateWorld(7);
    expect(w.isWalkable(CENTER_X, CENTER_Y)).toBe(true);
  });
});

describe('pathfinding', () => {
  it('encontra um caminho que só passa por tiles caminháveis', () => {
    const w = generateWorld(920);
    const cx = CENTER_X;
    const cy = CENTER_Y;
    const path = findPath(w, cx, cy, cx + 4, cy + 3);
    expect(path).not.toBeNull();
    expect(path![path!.length - 1]).toBe(w.index(cx + 4, cy + 3));
    for (const i of path!) expect(w.isWalkable(i % w.width, Math.floor(i / w.width))).toBe(true);
  });

  it('retorna null para destino bloqueado', () => {
    const w = generateWorld(920);
    w.trees[w.index(10, 10)] = 1;
    expect(findPath(w, CENTER_X, CENTER_Y, 10, 10)).toBeNull();
  });
});

describe('colônia', () => {
  it('é reproduzível com a mesma seed', () => {
    const a = new Game(5);
    const b = new Game(5);
    run(a, 600);
    run(b, 600);
    expect(a.colonists.map((c) => [c.x, c.y])).toEqual(b.colonists.map((c) => [c.x, c.y]));
  });

  it('colonos nunca pisam em tiles bloqueados', () => {
    const g = new Game(920);
    for (let i = 0; i < 1000; i++) {
      g.step();
      for (const c of g.colonists) expect(g.world.isWalkable(c.x, c.y)).toBe(true);
    }
  });

  it('formata a data como mês/ano', () => {
    expect(formatDate(0)).toBe('01/920');
    expect(formatDate(DAY_TICKS * 3 * 12)).toBe('01/921');
  });

  it('empilha itens até 20, espalha o resto e equipamentos não empilham', () => {
    const g = new Game(1);
    const { cx, cy } = center(g);
    g.placeItem('wood', 45, cx, cy - 3);
    expect(g.countItem('wood')).toBe(45 + 40);
    for (const it of g.items.values()) expect(it.count).toBeLessThanOrEqual(it.type === 'arrow' ? 40 : 20);
    g.placeItem('iron_axe', 3, cx, cy - 4);
    const axes = items(g, 'iron_axe');
    expect(axes.length).toBe(3);
    for (const a of axes) expect(a.count).toBe(1);
  });

  it('save/load preserva o estado (bills, equipamentos, funções)', () => {
    const g = new Game(3);
    const { cx, cy } = center(g);
    g.world.structure[g.world.index(cx, cy + 4)] = S('workbench');
    g.refreshCache();
    g.addBill(g.world.index(cx, cy + 4), 'club');
    g.setRole(g.colonists[0].id, 'smith', true);
    run(g, 300);
    const s = g.snapshot();
    const g2 = new Game(3, s);
    expect(g2.tick).toBe(g.tick);
    expect(Array.from(g2.world.tiles)).toEqual(Array.from(g.world.tiles));
    expect(g2.colonists.map((c) => c.name)).toEqual(g.colonists.map((c) => c.name));
    expect(g2.colonists[0].work).toEqual(g.colonists[0].work);
    expect(g2.colonists[0].equip).toEqual(g.colonists[0].equip);
    expect(g2.bills.size).toBe(g.bills.size);
    run(g2, 300);
    for (const c of g2.colonists) expect(g2.world.isWalkable(c.x, c.y)).toBe(true);
  });

  it('simula dois dias inteiros sem quebrar (com ataques)', () => {
    const g = new Game(920);
    run(g, 14400);
    expect(g.tick).toBe(14400);
    for (const c of g.colonists) expect(g.world.isWalkable(c.x, c.y)).toBe(true);
  });
});

describe('trabalho e coordenação', () => {
  it('colonos cortam árvores marcadas e geram madeira', () => {
    const g = new Game(920);
    const w = g.world;
    const tree = findTree(g);
    expect(tree).toBeGreaterThan(-1);
    const before = g.countItem('wood');
    const x = tree % w.width;
    const y = Math.floor(tree / w.width);
    g.designate('chop', { x0: x, y0: y, x1: x, y1: y });
    run(g, 3000);
    expect(w.trees[tree]).toBe(0);
    expect(g.countItem('wood')).toBeGreaterThan(before);
  });

  it('carrega itens soltos para a zona de estoque', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    g.paintZone('stock', 0, { x0: cx - 2, y0: cy - 5, x1: cx + 2, y1: cy - 4 });
    run(g, 3000);
    let inStock = 0;
    for (const [i, it] of g.items) if (g.world.zone[i] === 1) inStock += it.count;
    expect(inStock).toBeGreaterThan(0);
  });

  it('planta, cresce e colhe uma fazenda', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    g.paintZone('farm', 1, { x0: cx - 3, y0: cy - 3, x1: cx, y1: cy - 2 });
    let planted = 0;
    let maxCarrot = 0;
    run(g, 18000, () => {
      let p = 0;
      for (let i = 0; i < g.world.crop.length; i++) if (g.world.crop[i] > 0) p++;
      planted = Math.max(planted, p);
      maxCarrot = Math.max(maxCarrot, g.countItem('carrot'));
    });
    expect(planted).toBeGreaterThan(0);
    expect(maxCarrot).toBeGreaterThan(8);
  });

  it('pesca gera peixe', () => {
    const g = new Game(920);
    const w = g.world;
    let water = -1;
    let bestD = Infinity;
    const { cx, cy } = center(g);
    for (let i = 0; i < w.tiles.length; i++) {
      if (w.tiles[i] !== 3) continue;
      const x = i % w.width;
      const y = Math.floor(i / w.width);
      if (x < 5 || y < 5 || x >= w.width - 5 || y >= w.height - 5 || x >= 384) continue;
      const d = Math.abs(x - cx) + Math.abs(y - cy);
      if (d >= bestD) continue;
      // Água mais próxima da colônia que tem margem alcançável.
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oy]) => w.isWalkable(x + ox, y + oy) && findPath(w, cx, cy, x + ox, y + oy) !== null)) {
        water = i;
        bestD = d;
      }
    }
    expect(water).toBeGreaterThan(-1);
    const x = water % w.width;
    const y = Math.floor(water / w.width);
    expect(g.designate('fish', { x0: x, y0: y, x1: x, y1: y })).toBe(1);
    run(g, 4000);
    expect(g.countItem('fish')).toBeGreaterThan(0);
  });

  it('nunca dois colonos miram o mesmo alvo ao mesmo tempo', () => {
    const g = new Game(920);
    const w = g.world;
    const { cx, cy } = center(g);
    g.paintZone('stock', 0, { x0: cx - 4, y0: cy - 8, x1: cx + 4, y1: cy - 6 });
    g.designate('chop', { x0: cx - 30, y0: cy - 30, x1: cx + 30, y1: cy + 30 });
    g.placeBlueprint(S('wall_stone'), { x0: cx - 3, y0: cy + 5, x1: cx + 3, y1: cy + 5 });
    for (let i = 0; i < 3000; i++) {
      g.step();
      const seen = new Map<string, number>();
      for (const c of g.colonists) {
        const t = c.task;
        if (!t || !['chop', 'mine', 'fish', 'build', 'sow', 'harvest', 'craft'].includes(t.kind)) continue;
        const key = `${t.kind}:${w.index(t.tx, t.ty)}`;
        expect(seen.has(key), `${key} duplicado no tick ${g.tick}`).toBe(false);
        seen.set(key, c.id);
      }
    }
  });

  it('funções: desligar um tipo de trabalho impede que o colono o faça', () => {
    const g = new Game(920);
    const w = g.world;
    const tree = findTree(g);
    const x = tree % w.width;
    const y = Math.floor(tree / w.width);
    for (const c of g.colonists) g.setWorkPriority(c.id, 'chop', 0);
    g.designate('chop', { x0: x, y0: y, x1: x, y1: y });
    run(g, 2500);
    expect(w.trees[tree]).toBeGreaterThan(0);
    g.setWorkPriority(g.colonists[0].id, 'chop', 1);
    run(g, 3000);
    expect(w.trees[tree]).toBe(0);
  });

  it('foco: o colono só faz o tipo de trabalho escolhido', () => {
    const g = new Game(920);
    const w = g.world;
    const tree = findTree(g);
    const x = tree % w.width;
    const y = Math.floor(tree / w.width);
    for (const c of g.colonists) g.setFocus(c.id, 'build');
    g.designate('chop', { x0: x, y0: y, x1: x, y1: y });
    run(g, 2000);
    expect(w.trees[tree]).toBeGreaterThan(0);
  });

  it('aplicar uma função define as prioridades', () => {
    const g = new Game(920);
    const c = g.colonists[0];
    g.setRole(c.id, 'cook', true);
    expect(c.role).toBe('cook');
    expect(c.work.cook).toBe(1);
    expect(c.work.chop).toBe(0);
    g.setRole(c.id, 'cook', false);
    expect(c.work.chop).toBe(3);
  });
});

describe('construção', () => {
  it('constrói só depois que os materiais são levados até a obra', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const stone = g.countItem('stone');
    const r = g.placeBlueprint(S('wall_stone'), { x0: cx - 2, y0: cy + 3, x1: cx + 1, y1: cy + 3 });
    expect(r.placed).toBe(4);
    expect(g.countItem('stone')).toBe(stone);
    run(g, 40);
    for (const bp of g.blueprints.values()) expect(bp.work).toBe(bp.total);
    run(g, 5000);
    expect(g.world.structure[g.world.index(cx - 2, cy + 3)]).toBe(S('wall_stone'));
    expect(g.blueprints.size).toBe(0);
    expect(g.countItem('stone')).toBe(stone - 8);
  });

  it('colonos sem tarefa ajudam levando materiais para a obra', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    g.placeBlueprint(S('bed_wood'), { x0: cx, y0: cy + 4, x1: cx + 1, y1: cy + 4 });
    const helpers = new Set<number>();
    for (let i = 0; i < 3000; i++) {
      g.step();
      for (const c of g.colonists) if (c.task?.kind === 'supply') helpers.add(c.id);
    }
    expect(helpers.size).toBeGreaterThanOrEqual(2);
    expect(g.world.structure[g.world.index(cx, cy + 4)]).toBe(S('bed_wood'));
    expect(g.world.structure[g.world.index(cx + 1, cy + 4)]).toBe(S('bed_wood'));
  });

  it('pisos são construídos como obras e podem ser removidos', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    g.placeItem('stone', 20, cx, cy + 6);
    const r = g.placeBlueprint(100 + 2, { x0: cx - 1, y0: cy + 3, x1: cx, y1: cy + 3 });
    expect(r.placed).toBe(2);
    run(g, 3000);
    const i = g.world.index(cx, cy + 3);
    expect(g.world.floor[i]).toBe(2);
    const stone = g.countItem('stone');
    expect(g.removeFloor(i)).toBe(true);
    expect(g.countItem('stone')).toBe(stone + 1);
  });

  it('cancelar uma obra devolve os materiais já entregues', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const wood = g.countItem('wood');
    const idx = g.world.index(cx, cy + 4);
    g.placeBlueprint(S('bed_wood'), { x0: cx, y0: cy + 4, x1: cx, y1: cy + 4 });
    let delivered = false;
    for (let i = 0; i < 1500 && !delivered; i++) {
      g.step();
      const bp = g.blueprints.get(idx);
      delivered = !!bp && (bp.have.wood ?? 0) > 0;
    }
    expect(delivered).toBe(true);
    g.cancelBlueprint(idx);
    run(g, 300);
    expect(g.blueprints.size).toBe(0);
    expect(g.countItem('wood')).toBe(wood);
  });

  it('demolir uma estrutura devolve o custo', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    g.placeBlueprint(S('wall_stone'), { x0: cx, y0: cy + 4, x1: cx, y1: cy + 4 });
    run(g, 3000);
    const i = g.world.index(cx, cy + 4);
    expect(g.world.structure[i]).toBe(S('wall_stone'));
    const stone = g.countItem('stone');
    expect(g.demolish(i)).toBe(true);
    expect(g.world.structure[i]).toBe(0);
    expect(g.countItem('stone')).toBe(stone + 2);
  });

  it('não constrói sem materiais livres', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const r = g.placeBlueprint(S('furnace'), { x0: cx - 5, y0: cy + 3, x1: cx + 4, y1: cy + 3 });
    expect(r.lacking).toBe(true);
    expect(r.placed).toBe(2);
  });
});

describe('bancadas e receitas', () => {
  it('uma bancada produz o item pedido, com habilidade e ingredientes', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const idx = g.world.index(cx, cy + 4);
    g.world.structure[idx] = S('workbench');
    g.refreshCache();
    expect(g.addBill(idx, 'club')).not.toBeNull();
    expect(g.addBill(idx, 'iron_axe')).toBeNull(); // receita de outra bancada
    const wood = g.countItem('wood');
    run(g, 2500);
    expect(g.bills.get(idx)).toBeUndefined();
    expect(g.countItem('wood')).toBeLessThan(wood);
    const made = items(g, 'club').length + g.colonists.filter((c) => c.equip.weapon?.type === 'club').length;
    expect(made).toBeGreaterThanOrEqual(1);
  });

  it('modo "manter": só produz enquanto o estoque estiver abaixo da meta', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const idx = g.world.index(cx, cy + 4);
    g.world.structure[idx] = S('sawmill');
    g.refreshCache();
    const b = g.addBill(idx, 'plank')!;
    g.updateBill(idx, b.id, { mode: 'until', amount: 6 });
    run(g, 4000);
    expect(g.countItem('plank')).toBeGreaterThanOrEqual(6);
    expect(g.countItem('plank')).toBeLessThanOrEqual(9);
  });

  it('cadeia completa: minera minério, funde e entrega lingotes', () => {
    const g = new Game(920);
    const w = g.world;
    const { cx, cy } = center(g);
    let best: { x: number; y: number; d: number } | null = null;
    for (let i = 0; i < w.ore.length; i++) {
      if (w.ore[i] !== 1) continue;
      const x = i % w.width;
      const y = Math.floor(i / w.width);
      const d = Math.abs(x - cx) + Math.abs(y - cy);
      if (best && d >= best.d) continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oy]) => findPath(w, cx, cy, x + ox, y + oy) !== null)) best = { x, y, d };
    }
    expect(best).not.toBeNull();
    g.paintZone('stock', 0, { x0: cx - 4, y0: cy - 6, x1: cx + 4, y1: cy - 4 });
    const fi = w.index(cx, cy + 3);
    w.structure[fi] = S('furnace');
    g.refreshCache();
    const bill = g.addBill(fi, 'iron_wood')!;
    g.updateBill(fi, bill.id, { mode: 'forever' });
    g.designate('mine', { x0: best!.x - 1, y0: best!.y - 1, x1: best!.x + 1, y1: best!.y + 1 });
    let ingots = 0;
    run(g, 30000, () => {
      ingots = Math.max(ingots, g.countItem('ingot') + g.mission.level * 10);
    });
    expect(ingots).toBeGreaterThan(0);
  }, 40000);
});

describe('estado do colono', () => {
  it('a eficiência cai com cansaço, fome, tristeza e ferimentos', () => {
    const g = new Game(920);
    const c = g.colonists[0];
    c.energy = 100;
    c.hunger = 100;
    c.mood = 70;
    c.hp = 100;
    const base = efficiency(c).mult;
    expect(base).toBe(1);
    c.energy = 5;
    expect(efficiency(c).mult).toBeLessThan(0.6);
    c.hunger = 5;
    expect(efficiency(c).mult).toBeLessThan(0.35);
    c.energy = 100;
    c.hunger = 100;
    c.hp = 30;
    expect(efficiency(c).mult).toBeLessThan(0.75);
    c.hp = 100;
    c.mood = 95;
    expect(efficiency(c).mult).toBeGreaterThan(1);
  });

  it('colono cansado trabalha mais devagar', () => {
    const rate = (energy: number): number => {
      const g = new Game(920);
      const c = g.colonists[0];
      c.energy = energy;
      return g.workRate(c, 'chop', 'wood');
    };
    expect(rate(5)).toBeLessThan(rate(100) * 0.6);
  });

  it('só dorme quando a energia zera e só acorda com a energia cheia', () => {
    const g = new Game(920);
    for (const c of g.colonists) c.energy = 100;
    // Atravessa uma noite inteira: ninguém dorme por vontade própria.
    run(g, 2160, () => {
      for (const c of g.colonists) expect(c.sleeping).toBe(false);
    });
    const c = g.colonists[1];
    c.energy = 0;
    run(g, 40);
    expect(c.sleeping).toBe(true);
    c.energy = 60;
    run(g, 100);
    expect(c.sleeping).toBe(true); // continua dormindo mesmo com energia média
    c.energy = 99.9;
    run(g, 40);
    expect(c.sleeping).toBe(false);
    expect(c.energy).toBeGreaterThan(95);
  });

  it('camas melhores restauram a energia mais rápido', () => {
    const gain = (bed: string): number => {
      const g = new Game(920);
      const { cx, cy } = center(g);
      const idx = g.world.index(cx + 2, cy + 2);
      g.world.structure[idx] = S(bed);
      g.refreshCache();
      const c = g.colonists[0];
      c.x = c.fx = cx + 2;
      c.y = c.fy = cy + 2;
      c.energy = 0;
      run(g, 200);
      return c.energy;
    };
    expect(gain('bed_comfy')).toBeGreaterThan(gain('bed_hay'));
  });

  it('toma café para recuperar energia em vez de dormir', () => {
    const g = new Game(920);
    const c = g.colonists[0];
    for (const k of g.colonists) k.hunger = 100;
    c.energy = 30;
    const coffee = g.countItem('coffee');
    run(g, 300);
    expect(g.countItem('coffee')).toBeLessThan(coffee);
    expect(c.energy).toBeGreaterThan(45);
  });

  it('comida pronta nutre mais e dá bônus de humor', () => {
    const g = new Game(920);
    const c = g.colonists[0];
    c.hunger = 10;
    g.placeItem('stew', 1, c.x + 1, c.y);
    for (const [i, it] of [...g.items]) if (it.type !== 'stew') g.items.delete(i);
    run(g, 200);
    expect(c.hunger).toBeGreaterThan(70);
    expect(c.buffs.some((b) => b.label === 'Ensopado')).toBe(true);
  });

  it('colonos com fome comem', () => {
    const g = new Game(920);
    g.colonists[0].hunger = 20;
    run(g, 400);
    expect(g.colonists[0].hunger).toBeGreaterThan(20);
  });

  it('colonos ociosos conversam e ficam mais felizes', () => {
    const g = new Game(920);
    let chatted = false;
    run(g, DAY_TICKS * 2, () => {
      if (g.colonists.some((c) => c.task?.kind === 'chat')) chatted = true;
    });
    expect(chatted).toBe(true);
    expect(g.colonists.some((c) => c.lastChat > 0)).toBe(true);
  });

  it('colonos ganham experiência e sobem de nível', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const total = () => g.colonists.reduce((s, c) => s + c.skills.build + c.skills.carry, 0);
    const before = total();
    g.placeBlueprint(S('wall_stone'), { x0: cx - 3, y0: cy + 5, x1: cx + 3, y1: cy + 5 });
    run(g, 6000);
    expect(total()).toBeGreaterThan(before + 50);
  });
});

describe('equipamentos', () => {
  it('colonos equipam sozinhos as ferramentas que encontram', () => {
    const g = new Game(920);
    run(g, 1500);
    const slots = new Set<string>();
    for (const c of g.colonists) for (const k of Object.keys(c.equip)) slots.add(k);
    expect(slots.has('axe')).toBe(true);
    expect(slots.has('pickaxe')).toBe(true);
  });

  it('ferramentas aceleram o trabalho e se desgastam até quebrar', () => {
    const g = new Game(920);
    const c = g.colonists[0];
    const bare = g.workRate(c, 'chop', 'wood');
    c.equip.axe = { type: 'steel_axe', dur: 3 };
    expect(g.workRate(c, 'chop', 'wood')).toBeGreaterThan(bare * 2);
    const w = g.world;
    const tree = findTree(g);
    const x = tree % w.width;
    const y = Math.floor(tree / w.width);
    for (const k of g.colonists) k.equipCheck = Infinity;
    g.designate('chop', { x0: x, y0: y, x1: x, y1: y });
    g.command(c.id, { k: 'tile', job: 'chop', idx: tree });
    run(g, 1500);
    expect(c.equip.axe).toBeUndefined();
    expect(g.events.some((e) => e.text.includes('quebrou'))).toBe(true);
  });

  it('armadura reduz o dano recebido e se desgasta', () => {
    const g = new Game(920);
    const c = g.colonists[0];
    c.hp = 100;
    damageColonist(g, c, 10);
    expect(c.hp).toBe(90);
    c.hp = 100;
    c.equip.body = { type: 'iron_armor', dur: 500 };
    c.equip.head = { type: 'iron_helmet', dur: 400 };
    damageColonist(g, c, 10);
    expect(c.hp).toBe(93);
    expect(c.equip.body!.dur + c.equip.head!.dur).toBeLessThan(900);
  });

  it('armas melhores matam mais rápido', () => {
    const time = (weapon?: string): number => {
      const g = new Game(920);
      for (const k of g.colonists) k.equipCheck = Infinity;
      const c = g.colonists[0];
      if (weapon) c.equip.weapon = { type: weapon, dur: 500 };
      const e = g.spawnEnemy(c.x + 1, c.y, 'brute');
      let t = 0;
      while (g.enemies.includes(e) && t < 3000) {
        g.step();
        t++;
      }
      return t;
    };
    expect(time('steel_sword')).toBeLessThan(time());
  });

  it('arco atira de longe e gasta flechas', () => {
    const g = new Game(920);
    for (const k of g.colonists) k.equipCheck = Infinity;
    const c = g.colonists[0];
    c.equip.weapon = { type: 'bow', dur: 200 };
    c.squad = true;
    g.setDrafted(true);
    g.placeItem('arrow', 20, c.x, c.y + 1);
    const before = g.countItem('arrow');
    const e = g.spawnEnemy(c.x + 6, c.y, 'raider');
    let shot = false;
    for (let i = 0; i < 600 && g.enemies.includes(e); i++) {
      g.step();
      if (g.fx.some((f) => f.k === 'shot')) shot = true;
      g.fx.length = 0;
    }
    expect(shot).toBe(true);
    expect(g.countItem('arrow')).toBeLessThan(before);
    expect(g.enemies.includes(e)).toBe(false);
  });

  it('invasores destroem paredes que bloqueiam o caminho', () => {
    const g = new Game(920);
    const w = g.world;
    const { cx, cy } = center(g);
    // Um colono sozinho cercado por duas camadas de parede de madeira.
    g.colonists.length = 1;
    const c = g.colonists[0];
    c.x = c.fx = cx;
    c.y = c.fy = cy;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const r = Math.max(Math.abs(dx), Math.abs(dy));
        const i = w.index(cx + dx, cy + dy);
        if (r === 3 && w.tiles[i] !== 2) {
          w.trees[i] = 0;
          w.structure[i] = S('wall_wood');
        }
      }
    }
    g.refreshCache();
    for (let x = cx + 4; x < cx + 12; x++) if (w.isWalkable(x, cy)) {
      g.spawnEnemy(x, cy, 'raider');
      break;
    }
    const walls = () => w.structure.reduce((n, s) => n + (s === S('wall_wood') ? 1 : 0), 0);
    const before = walls();
    run(g, 2000);
    expect(walls()).toBeLessThan(before);
  });

  it('danos acumulados destroem a estrutura', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const i = g.world.index(cx, cy + 3);
    g.world.structure[i] = S('wall_wood');
    damageStruct(g, i, 30);
    expect(g.world.structure[i]).toBe(S('wall_wood'));
    damageStruct(g, i, 30);
    expect(g.world.structure[i]).toBe(0);
  });

  it('esquadrão convocado derrota um grupo de invasores', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    for (const c of g.colonists) c.squad = true;
    g.setRally(cx, cy);
    g.setDrafted(true);
    let spawned = 0;
    for (let r = 12; r < 30 && spawned < 3; r++) {
      if (g.world.isWalkable(cx + r, cy)) {
        g.spawnEnemy(cx + r, cy);
        spawned++;
      }
    }
    expect(spawned).toBe(3);
    run(g, 3000);
    expect(g.enemies.filter((e) => !e.cave).length).toBe(0);
    expect(g.stats.kills).toBe(3);
    expect(g.colonists.length).toBeGreaterThan(0);
  });

  it('colonos feridos fogem em vez de lutar', () => {
    const g = new Game(920);
    const c = g.colonists[0];
    c.hp = 30;
    g.spawnEnemy(c.x + 4, c.y);
    let fled = false;
    for (let i = 0; i < 60; i++) {
      g.step();
      if (c.task?.kind === 'flee') fled = true;
    }
    expect(fled).toBe(true);
  });

  it('invasores mortos deixam espólios', () => {
    const g = new Game(920);
    const c = g.colonists[0];
    const hide = () => g.countItem('hide') + g.countItem('ingot') + g.countItem('arrow') + items(g, 'knife').length + items(g, 'club').length + items(g, 'bow').length;
    const before = hide();
    for (let k = 0; k < 8; k++) {
      const e = g.spawnEnemy(c.x + 1, c.y);
      e.hp = 1;
      run(g, 40);
    }
    expect(hide()).toBeGreaterThan(before);
  });
});

describe('comandos diretos', () => {
  it('manda o colono guardar um item no estoque', () => {
    const g = new Game(920);
    const w = g.world;
    const { cx, cy } = center(g);
    g.paintZone('stock', 0, { x0: cx - 2, y0: cy - 6, x1: cx + 2, y1: cy - 5 });
    for (const c of g.colonists) g.setFocus(c.id, 'build'); // ninguém faz mais nada sozinho
    const loose = g.placeItem('coal', 3, cx - 6, cy);
    void loose;
    const idx = [...g.items].find(([, it]) => it.type === 'coal' && it.x < SURFACE_W)![0];
    expect(w.zone[idx]).not.toBe(1);
    g.command(g.colonists[0].id, { k: 'haul', idx });
    run(g, 800);
    const where = [...g.items].find(([, it]) => it.type === 'coal' && it.x < SURFACE_W)!;
    expect(w.zone[where[0]]).toBe(1);
  });

  it('manda o colono levar materiais para uma obra específica', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const idx = g.world.index(cx + 1, cy + 5);
    g.placeBlueprint(S('bed_hay'), { x0: cx + 1, y0: cy + 5, x1: cx + 1, y1: cy + 5 });
    for (const c of g.colonists) g.setFocus(c.id, 'chop');
    const worker = g.colonists[2];
    g.setFocus(worker.id, null);
    for (const k of Object.keys(worker.work)) worker.work[k as keyof typeof worker.work] = 0;
    g.command(worker.id, { k: 'supply', bp: idx });
    run(g, 600);
    const bp = g.blueprints.get(idx);
    expect(bp === undefined || (bp.have.wood ?? 0) === 2).toBe(true);
  });

  it('manda o colono cortar uma árvore específica mesmo sem ordem prévia', () => {
    const g = new Game(920);
    const w = g.world;
    const tree = findTree(g);
    for (const c of g.colonists) c.work.chop = 0;
    const c = g.colonists[0];
    g.command(c.id, { k: 'tile', job: 'chop', idx: tree });
    run(g, 2500);
    expect(w.trees[tree]).toBe(0);
  });

  it('manda o colono ir até um ponto', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const c = g.colonists[0];
    let tx = cx + 7;
    while (findPath(g.world, c.x, c.y, tx, cy) === null) tx++;
    g.command(c.id, { k: 'move', x: tx, y: cy });
    let closest = Infinity;
    run(g, 250, () => {
      closest = Math.min(closest, Math.abs(c.x - tx) + Math.abs(c.y - cy));
    }, 5);
    expect(closest).toBeLessThanOrEqual(2);
  });

  it('manda o colono equipar um item específico', () => {
    const g = new Game(920);
    const c = g.colonists[0];
    for (const k of g.colonists) k.equipCheck = Infinity;
    g.placeItem('iron_helmet', 1, c.x + 2, c.y);
    const idx = [...g.items].find(([, it]) => it.type === 'iron_helmet' && it.x < SURFACE_W)![0];
    g.command(c.id, { k: 'equip', idx });
    run(g, 200);
    expect(c.equip.head?.type).toBe('iron_helmet');
  });

  it('cancelar a tarefa também limpa a fila de ordens', () => {
    const g = new Game(920);
    const c = g.colonists[0];
    g.command(c.id, { k: 'move', x: c.x + 3, y: c.y });
    g.command(c.id, { k: 'move', x: c.x + 4, y: c.y }, true);
    g.cancelColonistTask(c.id);
    expect(c.cmds.length).toBe(0);
  });
});

describe('opções de comando por alvo', () => {
  it('oferece ordens coerentes com o que foi tocado', () => {
    const g = new Game(920);
    const w = g.world;
    const { cx, cy } = center(g);
    const c = g.colonists[0];
    const labels = (idx: number) => commandOptions(g, c, idx).map((o) => o.label);

    // Item consumível e item equipável no chão.
    g.placeItem('coffee', 1, cx + 3, cy + 7);
    g.placeItem('iron_helmet', 1, cx + 4, cy + 7);
    g.paintZone('stock', 0, { x0: cx - 2, y0: cy - 6, x1: cx + 2, y1: cy - 5 });
    const coffee = [...g.items].find(([, it]) => it.type === 'coffee' && w.zone[w.index(it.x, it.y)] !== 1)![0];
    const helmet = [...g.items].find(([, it]) => it.type === 'iron_helmet' && it.x < SURFACE_W)![0];
    expect(labels(coffee).some((l) => l.startsWith('Usar'))).toBe(true);
    expect(labels(coffee)).toContain('Guardar no estoque');
    expect(labels(helmet).some((l) => l.startsWith('Equipar'))).toBe(true);

    // Obra que precisa de madeira: o item de madeira oferece "Levar para a obra".
    expect(g.placeBlueprint(S('bed_hay'), { x0: cx + 2, y0: cy - 1, x1: cx + 2, y1: cy - 1 }).placed).toBe(1);
    const wood = [...g.items].find(([, it]) => it.type === 'wood' && it.x < SURFACE_W)![0];
    expect(labels(wood).some((l) => l.startsWith('Levar para a obra'))).toBe(true);
    expect(labels(w.index(cx + 2, cy - 1))).toContain('Levar materiais para a obra');

    // Bancada, cama, árvore, água e chão.
    const bench = w.index(cx - 4, cy + 3);
    w.structure[bench] = S('workbench');
    const bed = w.index(cx - 5, cy + 3);
    w.structure[bed] = S('bed_wood');
    expect(labels(bench)).toContain('Trabalhar nesta bancada');
    expect(labels(bed)).toContain('Dormir aqui');
    expect(labels(findTree(g))).toContain('Cortar esta árvore');
    expect(labels(w.index(cx, cy))).toContain('Ir até aqui');
  });
});

describe('terreno', () => {
  it('gera terrenos variados, com início conectado, em várias seeds', () => {
    for (const seed of [920, 1, 42, 7777, 123456]) {
      const w = generateWorld(seed);
      const count: Record<number, number> = {};
      const trees = new Set<number>();
      let ore1 = 0;
      let ore2 = 0;
      for (let y = 0; y < SURFACE_H; y++) {
        for (let x = 0; x < SURFACE_W; x++) {
          const i = w.index(x, y);
          count[w.tiles[i]] = (count[w.tiles[i]] ?? 0) + 1;
          if (w.trees[i]) trees.add(w.trees[i]);
          if (w.ore[i] === 1) ore1++;
          if (w.ore[i] === 2) ore2++;
        }
      }
      const total = SURFACE_W * SURFACE_H;
      const water = (count[Tile.Water] ?? 0) / total;
      expect(water, `água seed ${seed}`).toBeGreaterThan(0.05);
      expect(water, `água seed ${seed}`).toBeLessThan(0.4);
      expect((count[Tile.Stone] ?? 0) / total, `montanhas seed ${seed}`).toBeGreaterThan(0.04);
      expect(count[Tile.Sand] ?? 0).toBeGreaterThan(300);
      expect(count[Tile.Shallow] ?? 0).toBeGreaterThan(300);
      expect(trees.size, `espécies seed ${seed}`).toBe(3);
      expect(ore1).toBeGreaterThan(40);
      expect(ore2).toBeGreaterThan(25);
      // Quase todo o espaço livre é alcançável a partir do centro (árvores podem ser cortadas).
      const seen = new Uint8Array(w.width * w.height);
      const stack = [w.index(CENTER_X, CENTER_Y)];
      seen[stack[0]] = 1;
      let reach = 0;
      while (stack.length) {
        const cur = stack.pop()!;
        reach++;
        const cx = cur % w.width;
        const cy = Math.floor(cur / w.width);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= SURFACE_W || ny >= SURFACE_H) continue;
          const ni = w.index(nx, ny);
          if (seen[ni] || w.tiles[ni] === Tile.Water || w.tiles[ni] === Tile.Stone) continue;
          seen[ni] = 1;
          stack.push(ni);
        }
      }
      expect(reach, `área alcançável seed ${seed}`).toBeGreaterThan(5000);
    }
  });

  it('o subsolo tem cavernas conectadas à escada, minérios e cristais', () => {
    for (const seed of [920, 42, 99]) {
      const w = generateWorld(seed);
      const seen = new Uint8Array(w.width * w.height);
      const stack = [w.index(STAIRS_X, STAIRS_Y)];
      seen[stack[0]] = 1;
      let floor = 0;
      while (stack.length) {
        const cur = stack.pop()!;
        floor++;
        const cx = cur % w.width;
        const cy = Math.floor(cur / w.width);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ni = w.index(cx + dx, cy + dy);
          if (!w.inBounds(cx + dx, cy + dy) || seen[ni] || w.tiles[ni] !== Tile.Cave) continue;
          seen[ni] = 1;
          stack.push(ni);
        }
      }
      expect(floor, `caverna seed ${seed}`).toBeGreaterThan(1500);
      let crystal = 0;
      let iron = 0;
      for (let y = 0; y < w.height; y++) {
        for (let x = SURFACE_W; x < w.width; x++) {
          const o = w.ore[w.index(x, y)];
          if (o === 3) crystal++;
          if (o === 1) iron++;
        }
      }
      expect(crystal).toBeGreaterThan(5);
      expect(iron).toBeGreaterThan(10);
    }
  });
});

describe('cama própria e quarto', () => {
  const bedAt = (g: Game, x: number, y: number, key = 'bed_wood'): number => {
    const i = g.world.index(x, y);
    g.world.tiles[i] = Tile.Grass; // o terreno aleatório pode ter água ou pedra aqui
    g.world.structure[i] = S(key);
    g.world.trees[i] = 0;
    g.refreshCache();
    return i;
  };
  const exhaust = (g: Game, id: number) => {
    const c = g.colonists.find((k) => k.id === id)!;
    c.energy = 0;
    return c;
  };

  it('mesmo exausto, o colono caminha até a cama (longe) antes de dormir', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const bed = bedAt(g, cx + 9, cy + 1);
    for (const k of g.colonists) k.equipCheck = Infinity;
    const c = exhaust(g, g.colonists[0].id);
    let onBed = false;
    run(g, 1200, () => {
      if (c.sleeping && c.task?.dest === bed && !onBed) {
        onBed = true;
        expect([c.x, c.y]).toEqual([cx + 9, cy + 1]);
      }
      expect(c.groundSleep).toBe(0);
    }, 5);
    expect(onBed).toBe(true);
  });

  it('ao dormir na cama ela passa a ser dele; outros não a usam', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const bed = bedAt(g, cx + 4, cy + 3);
    const other = bedAt(g, cx - 4, cy + 3);
    for (const k of g.colonists) k.equipCheck = Infinity;
    const a = exhaust(g, g.colonists[0].id);
    run(g, 300);
    expect(a.sleeping).toBe(true);
    const mine = a.bed;
    expect([bed, other]).toContain(mine);
    expect(g.bedOwner.get(mine)).toBe(a.id);
    // Um segundo colono exausto não pega a cama ocupada/possuída.
    const b = exhaust(g, g.colonists[1].id);
    run(g, 400);
    expect(b.bed).not.toBe(mine);
    expect(g.bedOwner.get(mine)).toBe(a.id);
    // Ele escolheu a outra cama livre.
    expect(b.bed).toBe(mine === bed ? other : bed);
  });

  it('o dono volta à própria cama nas próximas vezes', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const b1 = bedAt(g, cx + 4, cy + 3);
    const b2 = bedAt(g, cx - 4, cy + 3);
    for (const k of g.colonists) k.equipCheck = Infinity;
    const a = g.colonists[0];
    g.assignBed(b2, a.id);
    expect(a.bed).toBe(b2);
    a.energy = 0;
    run(g, 800);
    expect(a.sleeping || a.energy > 5).toBe(true);
    expect(a.bed).toBe(b2);
    expect(g.bedOwner.get(b1)).toBeUndefined();
  });

  it('atribuir e liberar cama pelo jogador', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const bed = bedAt(g, cx + 3, cy + 6);
    const [a, b] = g.colonists;
    g.assignBed(bed, a.id);
    expect(g.bedOwner.get(bed)).toBe(a.id);
    g.assignBed(bed, b.id);
    expect(a.bed).toBe(-1);
    expect(b.bed).toBe(bed);
    g.assignBed(bed, null);
    expect(g.bedOwner.has(bed)).toBe(false);
    expect(b.bed).toBe(-1);
  });

  it('um cômodo fechado com a cama do colono vira o quarto dele; céu aberto não', () => {
    const g = new Game(920);
    const w = g.world;
    const { cx, cy } = center(g);
    const bx = cx - 12;
    const by = cy + 10;
    // Sala 3x3 cercada por parede de pedra, com porta.
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const i = w.index(bx + dx, by + dy);
        w.tiles[i] = Tile.Grass;
        w.trees[i] = 0;
        w.structure[i] = Math.max(Math.abs(dx), Math.abs(dy)) === 2 ? S('wall_stone') : 0;
      }
    }
    w.structure[w.index(bx, by + 2)] = S('door_wood');
    const bed = bedAt(g, bx, by);
    const [a, other] = g.colonists;
    g.assignBed(bed, a.id);
    expect(g.roomOwner[w.index(bx + 1, by + 1)]).toBe(a.id);
    expect(g.inForeignRoom(other, w.index(bx + 1, by))).toBe(true);
    expect(g.inForeignRoom(a, w.index(bx + 1, by))).toBe(false);
    expect(g.roomOwner[w.index(bx, by + 2)]).toBe(-1); // a porta é pública
    // Cama em campo aberto: sem quarto.
    const open = bedAt(g, cx + 14, cy - 8);
    g.assignBed(open, other.id);
    expect(g.roomOwner[open]).toBe(-1);
  });

  it('colonos não trabalham dentro do quarto de outro', () => {
    const g = new Game(920);
    const w = g.world;
    const { cx, cy } = center(g);
    const bx = cx - 12;
    const by = cy + 10;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const i = w.index(bx + dx, by + dy);
        w.tiles[i] = Tile.Grass;
        w.trees[i] = 0;
        w.structure[i] = Math.max(Math.abs(dx), Math.abs(dy)) === 2 ? S('wall_stone') : 0;
      }
    }
    w.structure[w.index(bx, by + 2)] = S('door_wood');
    const bed = bedAt(g, bx, by);
    g.assignBed(bed, g.colonists[0].id);
    g.placeItem('wood', 2, bx + 1, by);
    const inside = w.index(bx + 1, by);
    for (const c of g.colonists.slice(1)) expect(g.nearest(c, 'chop', [inside])).toEqual([]);
    expect(g.nearest(g.colonists[0], 'chop', [inside])).toEqual([inside]);
  });

  it('cama própria e quarto melhoram o humor', () => {
    const g = new Game(920);
    const w = g.world;
    const { cx, cy } = center(g);
    const bx = cx - 12;
    const by = cy + 10;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const i = w.index(bx + dx, by + dy);
        w.tiles[i] = Tile.Grass;
        w.trees[i] = 0;
        w.structure[i] = Math.max(Math.abs(dx), Math.abs(dy)) === 2 ? S('wall_stone') : 0;
      }
    }
    const bed = bedAt(g, bx, by);
    const [a, b] = g.colonists;
    const reasons = (c: typeof a) => moodFactorsOf(g, c).map(([l]) => l);
    expect(reasons(b)).toContain('Sem cama própria');
    g.assignBed(bed, a.id);
    expect(reasons(a)).toContain('Quarto próprio');
    expect(reasons(a)).not.toContain('Sem cama própria');
  });

  it('o save guarda a cama e o dono', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const bed = bedAt(g, cx + 3, cy + 6);
    g.assignBed(bed, g.colonists[0].id);
    const g2 = new Game(920, g.snapshot());
    expect(g2.bedOwner.get(bed)).toBe(g.colonists[0].id);
    expect(g2.colonists[0].bed).toBe(bed);
  });
});

describe('zona de floresta', () => {
  it('colonos plantam mudas que crescem, viram árvores marcadas e são replantadas', () => {
    const g = new Game(920);
    const w = g.world;
    const { cx, cy } = center(g);
    expect(g.paintZone('forest', 0, { x0: cx - 3, y0: cy - 3, x1: cx, y1: cy - 2 })).toBeGreaterThan(0);
    const zone = (): number[] => {
      const out: number[] = [];
      for (let i = 0; i < w.zone.length; i++) if (w.zone[i] === 2 && w.zoneCrop[i] === 11) out.push(i);
      return out;
    };
    const tiles = zone();
    let saplings = 0;
    let grown = 0;
    let wood = 0;
    run(g, DAY_TICKS * 8, () => {
      saplings = Math.max(saplings, tiles.filter((i) => w.crop[i] === 11).length);
      grown = Math.max(grown, tiles.filter((i) => w.trees[i] > 0).length);
      wood = Math.max(wood, g.countItem('wood'));
    }, 40);
    expect(saplings).toBeGreaterThan(0);
    expect(grown).toBeGreaterThan(0);
    expect(wood).toBeGreaterThan(40); // além da madeira inicial: as árvores plantadas foram cortadas
  }, 60000);

  it('não planta em areia nem água', () => {
    const g = new Game(920);
    const w = g.world;
    const { cx, cy } = center(g);
    const i = w.index(cx + 2, cy + 2);
    w.tiles[i] = Tile.Sand;
    const j = w.index(cx + 3, cy + 2);
    w.tiles[j] = Tile.Shallow;
    g.paintZone('forest', 0, { x0: cx + 2, y0: cy + 2, x1: cx + 3, y1: cy + 2 });
    expect(w.zone[i]).toBe(0);
    expect(w.zone[j]).toBe(0);
    g.paintZone('stock', 0, { x0: cx + 2, y0: cy + 2, x1: cx + 3, y1: cy + 2 });
    expect(w.zone[i]).toBe(1); // estoque pode ficar na areia
  });
});

describe('mina e subsolo', () => {
  /** Tile caminhável colado a uma montanha, alcançável do centro. */
  function mineSpot(g: Game): { x: number; y: number } {
    const w = g.world;
    for (let r = 8; r < 60; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = CENTER_X + dx;
          const y = CENTER_Y + dy;
          if (x < 2 || y < 2 || x >= SURFACE_W - 2 || y >= SURFACE_H - 2) continue;
          const i = w.index(x, y);
          if (w.tiles[i] === Tile.Water || w.tiles[i] === Tile.Stone || w.tiles[i] === Tile.Shallow || w.trees[i]) continue;
          const nearStone = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([ox, oy]) => w.tiles[w.index(x + ox, y + oy)] === Tile.Stone);
          if (nearStone && findPath(w, CENTER_X, CENTER_Y, x, y) !== null) return { x, y };
        }
      }
    }
    throw new Error('sem montanha acessível');
  }

  it('só aceita a entrada da mina colada numa montanha, e apenas uma', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const bad = g.placeBlueprint(S('mine_entrance'), { x0: cx, y0: cy, x1: cx, y1: cy });
    expect(bad.placed).toBe(0);
    expect(bad.reason).toMatch(/montanha/);
    const spot = mineSpot(g);
    const ok = g.placeBlueprint(S('mine_entrance'), { x0: spot.x, y0: spot.y, x1: spot.x, y1: spot.y });
    expect(ok.placed).toBe(1);
    const again = g.placeBlueprint(S('mine_entrance'), { x0: spot.x, y0: spot.y + 1, x1: spot.x, y1: spot.y + 1 });
    expect(again.placed).toBe(0);
  });

  it('o subsolo tem monstros e tesouros, mas só conta para a colônia depois da mina', () => {
    const g = new Game(920);
    expect(g.enemies.filter((e) => e.cave).length).toBeGreaterThanOrEqual(15);
    expect(g.enemies.some((e) => e.kind === 'golem')).toBe(true);
    expect(g.countItem('gem')).toBe(0);
    expect(g.wealth()).toBeLessThan(2000);
    // Antes da mina não há caminho até lá.
    expect(findPath(g.world, CENTER_X, CENTER_Y, STAIRS_X, STAIRS_Y)).toBeNull();
    expect(g.mineBuilt).toBe(false);
  });

  it('construída a mina, colonos descem pela escada e o tesouro passa a contar', () => {
    const g = new Game(920);
    const spot = mineSpot(g);
    g.placeBlueprint(S('mine_entrance'), { x0: spot.x, y0: spot.y, x1: spot.x, y1: spot.y });
    run(g, 6000);
    expect(g.mineBuilt).toBe(true);
    expect(g.world.structure[g.world.index(spot.x, spot.y)]).toBe(S('mine_entrance'));
    const path = findPath(g.world, CENTER_X, CENTER_Y, STAIRS_X + 1, STAIRS_Y);
    expect(path).not.toBeNull();
    // O caminho atravessa o portal: um passo ligando entrada e escada.
    const stairs = g.world.index(STAIRS_X, STAIRS_Y);
    expect(path!).toContain(stairs);
    expect(g.countItem('gem')).toBeGreaterThan(0);
    // E volta.
    expect(findPath(g.world, STAIRS_X + 1, STAIRS_Y, CENTER_X, CENTER_Y)).not.toBeNull();
    // Não dá para demolir a entrada.
    expect(g.demolish(g.world.index(spot.x, spot.y))).toBe(false);
  });

  it('colonos mineram o subsolo e a rocha vira chão de caverna', () => {
    const g = new Game(920);
    const w = g.world;
    const spot = mineSpot(g);
    const entrance = w.index(spot.x, spot.y);
    w.structure[entrance] = S('mine_entrance');
    g.world.portals.set(entrance, w.index(STAIRS_X, STAIRS_Y));
    g.world.portals.set(w.index(STAIRS_X, STAIRS_Y), entrance);
    g.mineBuilt = true;
    g.mineAccess = 'open';
    // Parede de rocha mais próxima da escada, colada num tile de caverna.
    let wall = -1;
    let best = Infinity;
    for (let y = 1; y < w.height - 1; y++) {
      for (let x = SURFACE_W + 1; x < w.width - 1; x++) {
        const i = w.index(x, y);
        if (w.tiles[i] !== Tile.Stone) continue;
        if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oy]) => w.tiles[w.index(x + ox, y + oy)] === Tile.Cave)) continue;
        const d = Math.abs(x - STAIRS_X) + Math.abs(y - STAIRS_Y);
        if (d < best && d > 3) {
          best = d;
          wall = i;
        }
      }
    }
    expect(wall).toBeGreaterThan(-1);
    const c = g.colonists[0];
    for (const k of g.colonists) k.equipCheck = Infinity;
    for (const m of g.enemies) m.hp = 0; // sem monstros por perto neste teste
    g.enemies.length = 0;
    c.x = c.fx = STAIRS_X + 1;
    c.y = c.fy = STAIRS_Y;
    g.command(c.id, { k: 'tile', job: 'mine', idx: wall });
    const stone = g.countItem('stone');
    run(g, 800);
    expect(w.tiles[wall]).toBe(Tile.Cave);
    expect(g.countItem('stone')).toBeGreaterThan(stone);
  });

  it('monstros do subsolo atacam quem chega perto e ficam parados antes disso', () => {
    const g = new Game(920);
    const w = g.world;
    const m = g.enemies.find((e) => e.kind === 'spider' && e.cave)!;
    const home = { x: m.x, y: m.y };
    run(g, 200);
    expect(Math.abs(m.x - home.x) + Math.abs(m.y - home.y)).toBeLessThanOrEqual(8);
    // Um colono aparece ao lado: o monstro ataca.
    const c = g.colonists[0];
    for (const k of g.colonists) k.equipCheck = Infinity;
    const around = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [m.x + dx, m.y + dy]).find(([x, y]) => w.isWalkable(x, y))!;
    c.x = c.fx = around[0];
    c.y = c.fy = around[1];
    c.task = null;
    const hp = c.hp;
    let engaged = false;
    for (let i = 0; i < 150; i++) {
      g.step();
      if (c.hp < hp || !g.enemies.includes(m)) engaged = true;
    }
    expect(engaged).toBe(true);
  });

  it('aranhas dão seda, que vira tecido e corda no tear', () => {
    const makers = (item: string) => RECIPES.filter((r) => item in r.out).length;
    expect(makers('cloth')).toBeGreaterThanOrEqual(3);
    expect(makers('cord')).toBeGreaterThanOrEqual(3);
    const g = new Game(920);
    const spider = g.enemies.find((e) => e.kind === 'spider')!;
    const before = g.items.size;
    g.mineBuilt = true;
    for (let i = 0; i < 30; i++) {
      const e = g.spawnEnemy(spider.x, spider.y, 'spider');
      e.hp = 0;
      damageColonistProbe(g, e);
    }
    expect(g.items.size).toBeGreaterThanOrEqual(before);
    expect(g.countItem('silk')).toBeGreaterThan(0);
  });

  it('o save guarda a mina aberta e o portal funciona ao carregar', () => {
    const g = new Game(920);
    const spot = mineSpot(g);
    g.placeBlueprint(S('mine_entrance'), { x0: spot.x, y0: spot.y, x1: spot.x, y1: spot.y });
    run(g, 6000);
    expect(g.mineBuilt).toBe(true);
    const g2 = new Game(920, g.snapshot());
    expect(g2.mineBuilt).toBe(true);
    expect(findPath(g2.world, CENTER_X, CENTER_Y, STAIRS_X + 1, STAIRS_Y)).not.toBeNull();
    expect(g2.enemies.filter((e) => e.cave).length).toBe(g.enemies.filter((e) => e.cave).length);
  });
});

describe('missão', () => {
  it('cumpre a missão ao reunir lingotes', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    g.placeItem('ingot', g.mission.target, cx, cy + 4);
    run(g, 25);
    expect(g.mission.level).toBe(1);
    expect(g.countItem('ingot')).toBe(0);
  });
});

describe('baús e estoque', () => {
  const CH = (): number => S('chest');
  const grass = (g: Game, x: number, y: number): number => {
    const i = g.world.index(x, y);
    g.world.tiles[i] = Tile.Grass;
    g.world.trees[i] = 0;
    g.world.ore[i] = 0;
    return i;
  };
  const chestAt = (g: Game, x: number, y: number): number => {
    const i = grass(g, x, y);
    g.world.structure[i] = CH();
    g.refreshCache();
    return i;
  };
  const room = (g: Game, bx: number, by: number) => {
    const w = g.world;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const i = grass(g, bx + dx, by + dy);
        w.structure[i] = Math.max(Math.abs(dx), Math.abs(dy)) === 2 ? S('wall_stone') : 0;
      }
    }
    w.structure[w.index(bx, by + 2)] = S('door_wood');
  };

  it('o baú guarda várias pilhas de tipos diferentes, respeita a capacidade e é andável', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const i = chestAt(g, cx + 4, cy + 4);
    expect(g.world.isWalkable(cx + 4, cy + 4)).toBe(true);
    expect(g.chestAdd(i, 'wood', 45)).toBe(0);
    expect(g.chestAdd(i, 'stone', 10)).toBe(0);
    expect(g.chests.get(i)!.length).toBeGreaterThanOrEqual(3); // 45 madeiras ocupam mais de uma pilha
    // Enche o baú: o excesso volta.
    const left = g.chestAdd(i, 'wood', 10_000);
    expect(left).toBeGreaterThan(0);
    expect(g.chests.get(i)!.length).toBeLessThanOrEqual(12);
    expect(g.countItem('stone')).toBeGreaterThanOrEqual(10);
  });

  it('itens soltos perto de uma zona de estoque vão para o baú de estoque', () => {
    const g = new Game(920);
    const w = g.world;
    const { cx, cy } = center(g);
    for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) grass(g, cx + 6 + dx, cy + 6 + dy);
    g.paintZone('stock', 0, { x0: cx + 6, y0: cy + 6, x1: cx + 8, y1: cy + 8 });
    const chest = chestAt(g, cx + 9, cy + 7);
    expect(g.cache.store).toContain(chest);
    for (const k of g.colonists) {
      k.equipCheck = Infinity;
      for (const wt of Object.keys(k.work)) k.work[wt as keyof typeof k.work] = wt === 'haul' ? 1 : 0;
    }
    for (let k = 0; k < 4; k++) g.placeItem('wood', 5, cx + 1, cy + 1 + k);
    run(g, 1500);
    const stored = (g.chests.get(chest) ?? []).reduce((n, s) => n + s.count, 0);
    expect(stored).toBeGreaterThanOrEqual(20);
    expect([...g.items.values()].filter((it) => it.type === 'wood').length).toBe(0);
    void w;
  });

  it('o filtro do baú recusa o que não é da categoria', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const i = chestAt(g, cx + 5, cy + 5);
    g.chestPreset.set(i, 1); // só comida
    expect(g.chestAdd(i, 'wood', 5)).toBe(5);
    expect(g.chestSpace(i, 'wood')).toBe(0);
    expect(g.chestAdd(i, 'fish', 5)).toBe(0);
  });

  it('baú no quarto do colono é pessoal: ele come de lá e os outros não mexem', () => {
    const g = new Game(920);
    const w = g.world;
    const { cx, cy } = center(g);
    const bx = cx - 5;
    const by = cy + 5;
    room(g, bx, by);
    const bed = g.world.index(bx - 1, by - 1);
    w.structure[bed] = S('bed_wood');
    const [a, b] = g.colonists;
    g.assignBed(bed, a.id);
    const chest = chestAt(g, bx + 1, by - 1);
    expect(g.roomOwner[chest]).toBe(a.id);
    expect(g.cache.own.get(a.id)).toBe(chest);
    expect(g.cache.store).not.toContain(chest);
    g.chestAdd(chest, 'bread', 3);
    // O inventário compartilhado não conta o que é pessoal.
    expect(g.countItem('bread')).toBe(0);
    expect(g.findConsumableStack(b, 'hunger')?.i).not.toBe(chest);
    a.hunger = 5;
    expect(g.findConsumableStack(a, 'hunger')?.i).toBe(chest);
  });

  it('o colono abastece a própria despensa com comida pronta do estoque', () => {
    const g = new Game(920);
    const w = g.world;
    const { cx, cy } = center(g);
    const bx = cx - 5;
    const by = cy + 5;
    room(g, bx, by);
    const bed = w.index(bx - 1, by - 1);
    w.structure[bed] = S('bed_wood');
    const a = g.colonists[0];
    g.assignBed(bed, a.id);
    const chest = chestAt(g, bx + 1, by - 1);
    for (const k of g.colonists) {
      k.equipCheck = Infinity;
      k.hunger = 100;
    }
    g.placeItem('bread', 8, cx + 2, cy + 2);
    a.stashAt = 0;
    run(g, 900);
    const have = (g.chests.get(chest) ?? []).filter((s) => s.type === 'bread').reduce((n, s) => n + s.count, 0);
    expect(have).toBeGreaterThan(0);
  });

  it('demolir o baú espalha o conteúdo no chão', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const i = chestAt(g, cx + 6, cy - 6);
    g.chestAdd(i, 'stone', 7);
    expect(g.demolish(i)).toBe(true);
    expect(g.chests.has(i)).toBe(false);
    const stone = [...g.items.values()].filter((it) => it.type === 'stone').reduce((n, it) => n + it.count, 0);
    expect(stone).toBeGreaterThanOrEqual(7);
  });

  it('craft e obras consomem material guardado em baús de estoque', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const i = chestAt(g, cx + 6, cy - 6);
    g.chestAdd(i, 'plank', 12);
    const before = g.countItem('plank');
    expect(before).toBeGreaterThanOrEqual(12);
    expect(g.consume('plank', 5)).toBe(true);
    expect(g.countItem('plank')).toBe(before - 5);
  });

  it('salvar e carregar mantém o conteúdo e o filtro dos baús', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const i = chestAt(g, cx + 6, cy - 6);
    g.chestAdd(i, 'fish', 9);
    g.chestPreset.set(i, 1);
    const snap = g.snapshot();
    const h = new Game(920, snap);
    expect(h.chests.get(i)!.map((s) => [s.type, s.count])).toEqual([['fish', 9]]);
    expect(h.chestPreset.get(i)).toBe(1);
  });
});

describe('vida selvagem, clima e eventos', () => {
  const clearAround = (g: Game, x: number, y: number, r = 6) => {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const i = g.world.index(x + dx, y + dy);
        g.world.tiles[i] = Tile.Grass;
        g.world.trees[i] = 0;
        g.world.ore[i] = 0;
        g.world.structure[i] = 0;
      }
    }
  };

  it('há animais selvagens na superfície, longe do ponto de partida', () => {
    const g = new Game(920);
    expect(g.animals.length).toBeGreaterThan(10);
    for (const a of g.animals) {
      expect(a.x).toBeLessThan(SURFACE_W);
      expect(Math.abs(a.x - CENTER_X) + Math.abs(a.y - CENTER_Y)).toBeGreaterThanOrEqual(18);
    }
    expect(new Set(g.animals.map((a) => a.kind)).size).toBeGreaterThan(1);
  });

  it('animais não marcados ficam em paz; marcados são caçados e rendem carne', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    g.animals.length = 0;
    clearAround(g, cx + 6, cy, 8);
    const rabbit = spawnAnimalAt(g, 'rabbit', cx + 6, cy);
    for (const k of g.colonists) {
      k.equipCheck = Infinity;
      for (const wt of Object.keys(k.work)) k.work[wt as keyof typeof k.work] = wt === 'fish' ? 1 : 0;
    }
    run(g, 300);
    expect(g.animals).toContain(rabbit); // ninguém caça sem ordem
    expect(g.hunt({ x0: cx, y0: cy - 8, x1: cx + 12, y1: cy + 8 })).toBe(1);
    const meatBefore = g.countItem('meat');
    run(g, 2500);
    expect(g.animals).not.toContain(rabbit);
    expect(g.countItem('meat')).toBeGreaterThan(meatBefore);
  });

  it('cancelar a caça desmarca o animal', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    g.animals.length = 0;
    const a = spawnAnimalAt(g, 'deer', cx + 5, cy + 5);
    g.hunt({ x0: cx, y0: cy, x1: cx + 9, y1: cy + 9 });
    expect(a.marked).toBe(true);
    g.hunt({ x0: cx, y0: cy, x1: cx + 9, y1: cy + 9 }, false);
    expect(a.marked).toBe(false);
  });

  it('javali ferido revida; o saudável não ataca', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    g.animals.length = 0;
    clearAround(g, cx + 8, cy, 6);
    const boar = spawnAnimalAt(g, 'boar', cx + 8, cy);
    const c = g.colonists[0];
    c.x = c.fx = cx + 9;
    c.y = c.fy = cy;
    for (const k of g.colonists) if (k !== c) k.x = k.fx = cx - 20;
    updateAnimal(g, boar);
    expect(c.hp).toBe(100);
    boar.hp = 10;
    updateAnimal(g, boar);
    expect(c.hp).toBeLessThan(100);
  });

  it('chuva acelera as plantações e o espantalho também', () => {
    const grow = (weather: 'clear' | 'rain', scarecrow: boolean): number => {
      const g = new Game(920);
      const { cx, cy } = center(g);
      const i = g.world.index(cx + 3, cy + 3);
      g.world.tiles[i] = Tile.Grass;
      g.world.trees[i] = 0;
      g.world.zone[i] = 2;
      g.world.zoneCrop[i] = 1;
      g.world.crop[i] = 1;
      g.world.growth[i] = 0;
      if (scarecrow) {
        const s = g.world.index(cx + 4, cy + 3);
        g.world.tiles[s] = Tile.Grass;
        g.world.trees[s] = 0;
        g.world.structure[s] = S('scarecrow');
      }
      g.refreshCache(); // registra o espantalho
      g.weather = weather;
      g.weatherUntil = Infinity;
      for (let k = 0; k < 20; k++) g.refreshCache(true);
      return g.world.growth[i];
    };
    const base = grow('clear', false);
    expect(grow('rain', false)).toBeGreaterThan(base);
    expect(grow('clear', true)).toBeGreaterThan(base);
  });

  it('o clima muda com o tempo e só neva no inverno', () => {
    const g = new Game(920);
    const seen = new Set<string>();
    for (let t = 0; t < 12 * 3 * DAY_TICKS * 2; t += 800) {
      g.tick = t;
      g.weatherUntil = 0;
      (g as unknown as { rollWeather(): void }).rollWeather();
      seen.add(g.weather);
      if (g.weather === 'snow') expect(Math.floor(t / (3 * DAY_TICKS)) % 12).toBeGreaterThanOrEqual(9);
    }
    expect(seen.has('rain')).toBe(true);
    expect(seen.has('clear')).toBe(true);
  });

  it('eventos aleatórios deixam algo no mundo', () => {
    const g = new Game(920);
    const before = g.items.size + g.animals.length;
    for (let k = 0; k < 6; k++) {
      g.nextEvent = 0;
      (g as unknown as { randomEvent(): void }).randomEvent();
    }
    expect(g.items.size + g.animals.length).toBeGreaterThan(before);
  });

  it('salvar e carregar mantém animais, marcas e clima', () => {
    const g = new Game(920);
    g.weather = 'rain';
    g.animals[0].marked = true;
    const n = g.animals.length;
    const h = new Game(920, g.snapshot());
    expect(h.animals.length).toBe(n);
    expect(h.animals[0].marked).toBe(true);
    expect(h.weather).toBe('rain');
  });

  it('as novas comidas existem e as receitas de carne funcionam', () => {
    for (const t of ['meat', 'steak', 'jerky', 'kebab', 'berry', 'onion', 'melon', 'herbal_tea']) expect(ITEMS[t]).toBeDefined();
    const g = new Game(920);
    expect(g.world.structure.some((id, i) => id === S('bookshelf') && g.villageAt[i] === 0)).toBe(false); // só as aldeias têm estantes
    expect(STRUCTS[S('fountain')].beauty).toBeGreaterThan(5);
  });
});

import { spawnAnimal, updateAnimal } from './wildlife';
function spawnAnimalAt(g: Game, kind: 'rabbit' | 'deer' | 'boar', x: number, y: number) {
  return spawnAnimal(g, kind, x, y);
}

describe('invasões com aviso', () => {
  it('há aviso com direção antes do ataque, depois alerta, convocação automática e fim claro', () => {
    const g = new Game(920);
    g.nextRaid = 1300;
    run(g, 1200 - 800); // dentro da janela de aviso
    expect(g.raid?.phase).toBe('warning');
    expect(g.lastAlert.kind).toBe('warn');
    expect(g.enemies.filter((e) => !e.cave)).toHaveLength(0); // ainda não chegaram
    const side = g.raid!.side;
    g.speed = 3;
    run(g, 1300 - g.tick + 2);
    expect(g.raid?.phase).toBe('active');
    expect(g.raid?.side).toBe(side);
    expect(g.lastAlert.kind).toBe('raid');
    expect(g.speed).toBe(1);
    expect(g.squad.drafted).toBe(true);
    expect(g.autoDrafted).toBe(true);
    // Elimina os invasores: o alerta termina e os soldados voltam à rotina.
    for (const e of [...g.enemies]) if (!e.cave) killEnemy(g, e);
    run(g, 5);
    expect(g.raid).toBeNull();
    expect(g.lastAlert.kind).toBe('clear');
    expect(g.squad.drafted).toBe(false);
  });

  it('o aviso e o ataque sobrevivem ao salvar', () => {
    const g = new Game(920);
    g.raid = { phase: 'warning', side: 2, size: 4, at: 5000 };
    const h = new Game(920, g.snapshot());
    expect(h.raid).toEqual({ phase: 'warning', side: 2, size: 4, at: 5000 });
  });
});

describe('bolsas de carga', () => {
  const setup = () => {
    const g = new Game(920);
    const c = g.colonists[0];
    return { g, c };
  };

  it('a bolsa só vale com o nível de Organização exigido', () => {
    const { c } = setup();
    c.equip.body = { type: 'leather_bag', dur: 200 };
    c.skills.carry = 0;
    expect(carryBonus(c)).toBe(0);
    expect(canUseBag(c, 'leather_bag')).toBe(false);
    c.skills.carry = 60 * 2;
    expect(canUseBag(c, 'leather_bag')).toBe(true);
    expect(carryBonus(c)).toBe(20);
    c.skills.carry = 60 * 4;
    c.equip.body = { type: 'backpack', dur: 200 };
    expect(carryBonus(c)).toBe(45);
    c.equip.body = { type: 'iron_armor', dur: 200 };
    expect(carryBonus(c)).toBe(0);
  });

  it('bolsa e armadura disputam o corpo: carregador pega bolsa, soldado mantém a armadura', () => {
    const { g, c } = setup();
    const { cx, cy } = center(g);
    c.skills.carry = 60 * 5;
    c.squad = false;
    c.work.haul = 1;
    g.items.clear();
    g.placeItem('backpack', 1, cx + 2, cy + 2, 400);
    c.equip.body = { type: 'leather_armor', dur: 200 };
    expect(findBetterGear(g, c)?.type).toBe('backpack');
    // Soldado: não troca a armadura pela bolsa.
    c.squad = true;
    c.work.haul = 3;
    expect(findBetterGear(g, c)).toBeNull();
    // Escolha explícita do jogador vence a função.
    c.bodyPref = 'bag';
    expect(findBetterGear(g, c)?.type).toBe('backpack');
    // Sem nível, nunca equipa.
    c.skills.carry = 0;
    expect(findBetterGear(g, c)).toBeNull();
    expect(g.startEquip(c, [...g.items.keys()][0], 'backpack')).toBe(false);
  });

  it('com bolsa o colono leva várias pilhas de uma vez para o baú', () => {
    const run1 = (bag: boolean): number => {
      const g = new Game(920);
      const w = g.world;
      const { cx, cy } = center(g);
      for (let dy = -1; dy <= 1; dy++) for (let dx = 0; dx <= 12; dx++) {
        const i = w.index(cx + 3 + dx, cy + 8 + dy);
        w.tiles[i] = Tile.Grass;
        w.trees[i] = 0;
        w.ore[i] = 0;
        w.structure[i] = 0;
      }
      const chest = w.index(cx + 14, cy + 8);
      w.structure[chest] = S('chest');
      g.refreshCache();
      g.items.clear();
      g.placeItem('stone', 20, cx + 3, cy + 8);
      g.placeItem('stone', 20, cx + 4, cy + 8);
      g.placeItem('stone', 20, cx + 3, cy + 9);
      const c = g.colonists[0];
      c.x = c.fx = cx + 3;
      c.y = c.fy = cy + 8;
      c.skills.carry = 60 * 6;
      c.equip.body = bag ? { type: 'explorer_pack', dur: 700 } : undefined;
      const src = w.index(cx + 3, cy + 8);
      expect(g.startHaul(c, src, chest)).toBe(true);
      let most = 0;
      for (let t = 0; t < 120 && c.task; t++) {
        g.step();
        most = Math.max(most, c.carrying?.count ?? 0);
      }
      return most;
    };
    expect(run1(false)).toBeLessThanOrEqual(20);
    expect(run1(true)).toBeGreaterThan(20);
  });

  it('as bolsas existem com receita e exigência crescente', () => {
    const levels = ['leather_bag', 'backpack', 'explorer_pack'].map((t) => ITEMS[t].bag!.level);
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
    for (const t of ['leather_bag', 'backpack', 'explorer_pack']) {
      expect(ITEMS[t].slot).toBe('body');
      expect(RECIPES.some((r) => r.out[t])).toBe(true);
    }
  });
});

describe('militares e defesas', () => {
  const flat = (g: Game, x: number, y: number, r: number) => {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const i = g.world.index(x + dx, y + dy);
        g.world.tiles[i] = Tile.Grass;
        g.world.trees[i] = 0;
        g.world.ore[i] = 0;
        g.world.structure[i] = 0;
        g.world.zone[i] = 0;
      }
    }
  };
  const put = (g: Game, x: number, y: number, key: string): number => {
    const i = g.world.index(x, y);
    g.world.tiles[i] = Tile.Grass;
    g.world.trees[i] = 0;
    g.world.structure[i] = S(key);
    return i;
  };

  it('o ponto de encontro pode ser removido (tocando de novo ou limpando)', () => {
    const g = new Game(920);
    g.setRally(100, 90);
    expect(g.squad.rally).toEqual({ x: 100, y: 90 });
    g.setRally(100, 90);
    expect(g.squad.rally).toBeNull();
    g.setRally(101, 91);
    g.setRally(null);
    expect(g.squad.rally).toBeNull();
  });

  it('soldados ociosos patrulham os pontos marcados; em alerta, param a ronda', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    flat(g, cx, cy, 14);
    const s = g.colonists[0];
    for (const k of g.colonists) {
      k.squad = k === s;
      k.equipCheck = Infinity;
      k.stashAt = Infinity;
      for (const wt of Object.keys(k.work)) k.work[wt as keyof typeof k.work] = 0;
    }
    g.togglePatrolPoint(cx - 8, cy - 8);
    g.togglePatrolPoint(cx + 8, cy + 8);
    expect(g.squad.patrol).toHaveLength(2);
    const seen = new Set<string>();
    run(g, 1500, () => {
      for (const p of g.squad.patrol) if (Math.abs(s.x - p.x) <= 1 && Math.abs(s.y - p.y) <= 1) seen.add(`${p.x},${p.y}`);
    }, 5);
    expect(seen.size).toBe(2);
    // Desligar a patrulha deixa o soldado livre.
    g.squad.patrolOn = false;
    s.task = null;
    s.idle = 0;
    run(g, 3);
    expect((s.task as { kind: string } | null)?.kind).not.toBe('patrol');
    // Tocar num ponto o remove.
    g.togglePatrolPoint(cx - 8, cy - 8);
    expect(g.squad.patrol).toHaveLength(1);
  });

  it('postura segurar só luta perto; perseguir enxerga longe', () => {
    const g = new Game(920);
    const s = g.colonists[0];
    s.squad = true;
    s.hp = 100;
    g.squad.drafted = true;
    const foe = { x: 0, y: 0 } as unknown as Parameters<Game['wantsFight']>[2];
    g.setStance('hold');
    expect(g.wantsFight(s, 4, foe)).toBe(true);
    expect(g.wantsFight(s, 10, foe)).toBe(false);
    g.setStance('defend');
    expect(g.wantsFight(s, 10, foe)).toBe(true);
    expect(g.wantsFight(s, 20, foe)).toBe(false);
    g.setStance('charge');
    expect(g.wantsFight(s, 30, foe)).toBe(true);
  });

  it('portões deixam colonos passar mas barram (e sofrem com) invasores; portas também', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    flat(g, cx + 6, cy, 6);
    for (let dy = -6; dy <= 6; dy++) put(g, cx + 6, cy + dy, 'battlement');
    const gate = put(g, cx + 6, cy, 'gate_wood');
    g.refreshCache();
    const w = g.world;
    expect(w.isWalkable(cx + 6, cy)).toBe(false);
    expect(w.canPass(cx + 6, cy)).toBe(true);
    expect(findPath(w, cx + 2, cy, cx + 10, cy)).not.toBeNull();
    // Invasor: tem de quebrar o portão para chegar aos colonos.
    g.enemies.length = 0;
    const foe = g.spawnEnemy(cx + 10, cy, 'raider');
    const c = g.colonists[0];
    c.x = c.fx = cx + 2;
    c.y = c.fy = cy;
    for (const k of g.colonists) if (k !== c) k.x = k.fx = cx - 20;
    run(g, 400);
    // O muro (portão incluído) apanhou: ele não passou livremente.
    expect(g.structHp.size > 0 || foe.x >= cx + 6).toBe(true);
    void gate;
  });

  it('arqueiro em alerta sobe na torre livre, atira com alcance extra e o corpo a corpo ataca a torre', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    flat(g, cx, cy, 12);
    g.enemies.length = 0;
    const tower = put(g, cx + 3, cy, 'tower');
    g.refreshCache();
    const a = g.colonists[0];
    for (const k of g.colonists) {
      k.equipCheck = Infinity;
      k.stashAt = Infinity;
      if (k !== a) {
        k.x = k.fx = cx - 20;
        k.squad = false;
      }
    }
    a.squad = true;
    a.x = a.fx = cx;
    a.y = a.fy = cy + 1;
    a.equip.weapon = { type: 'bow', dur: 200 };
    g.placeItem('arrow', 30, cx - 2, cy);
    g.setDrafted(true);
    run(g, 120);
    expect(a.inTower).toBe(tower);
    expect(a.post).toBe(tower);
    expect([a.x, a.y]).toEqual([cx + 3, cy]);
    // Inimigo a 9 tiles (bow 7 + 3 de altura): é atingido.
    const foe = g.spawnEnemy(cx + 12, cy, 'brute');
    const hp = foe.hp;
    run(g, 60);
    expect(foe.hp).toBeLessThan(hp);
    // Corpo a corpo junto à torre: não fere o atirador, fere a torre.
    const adj = g.spawnEnemy(cx + 4, cy, 'raider');
    const th = g.structHp.get(tower) ?? STRUCTS[S('tower')].hp;
    const ah = a.hp;
    adj.cd = 0;
    run(g, 40);
    expect(g.structHp.get(tower) ?? th).toBeLessThan(th);
    expect(a.hp).toBeGreaterThanOrEqual(ah - 1);
    // Fim do alerta: o arqueiro desce.
    for (const e of [...g.enemies]) killEnemy(g, e);
    g.setDrafted(false);
    run(g, 5);
    expect(a.inTower).toBe(-1);
  });

  it('torre destruída derruba quem estava nela', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    flat(g, cx, cy, 8);
    const tower = put(g, cx + 2, cy, 'tower');
    g.refreshCache();
    const a = g.colonists[0];
    a.post = tower;
    g.enterTower(a, tower);
    damageStruct(g, tower, 9999);
    expect(a.inTower).toBe(-1);
    expect(a.hp).toBeLessThan(100);
    expect(g.world.structure[tower]).toBe(0);
  });

  it('balista dispara sozinha e gasta flechas; sem flechas, avisa', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    flat(g, cx, cy, 14);
    g.enemies.length = 0;
    g.items.clear();
    put(g, cx + 3, cy, 'ballista');
    g.refreshCache();
    for (const k of g.colonists) k.x = k.fx = cx - 25;
    const foe = g.spawnEnemy(cx + 9, cy, 'brute');
    foe.cd = 99;
    // sem flechas
    run(g, 40);
    expect(foe.hp).toBe(foe.maxHp);
    g.placeItem('arrow', 10, cx - 4, cy + 3);
    run(g, 60);
    expect(foe.hp).toBeLessThan(foe.maxHp);
    expect(g.countItem('arrow')).toBeLessThan(10);
  });

  it('espinhos ferem invasores que pisam', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    flat(g, cx, cy, 10);
    g.enemies.length = 0;
    for (const k of g.colonists) k.x = k.fx = cx - 3;
    put(g, cx + 4, cy, 'spikes');
    put(g, cx + 5, cy, 'spikes');
    const foe = g.spawnEnemy(cx + 9, cy, 'raider');
    g.colonists[0].x = g.colonists[0].fx = cx;
    g.colonists[0].y = g.colonists[0].fy = cy;
    for (const k of g.colonists) k.task = null;
    const hp = foe.hp;
    run(g, 120, () => {
      for (const k of g.colonists) {
        k.x = k.fx = cx;
        k.y = k.fy = cy;
        k.hp = 100;
      }
    }, 1);
    expect(foe.hp < hp || !g.enemies.includes(foe)).toBe(true);
  });

  it('posto manual segura o soldado; liberar devolve a rotina', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    flat(g, cx, cy, 10);
    const post = put(g, cx + 5, cy + 2, 'guard_post');
    g.refreshCache();
    const s = g.colonists[0];
    s.squad = true;
    for (const k of g.colonists) {
      k.equipCheck = Infinity;
      k.stashAt = Infinity;
    }
    g.assignPost(s.id, post);
    run(g, 400);
    expect([s.x, s.y]).toEqual([cx + 5, cy + 2]);
    g.assignPost(s.id, -1);
    expect(s.post).toBe(-1);
  });

  it('as estruturas de defesa existem com custo e vida crescentes', () => {
    for (const k of ['palisade', 'battlement', 'gate_wood', 'gate_iron', 'tower', 'guard_post', 'spikes', 'ballista']) expect(STRUCTS[S(k)].cat).toBe('defense');
    expect(STRUCTS[S('battlement')].hp).toBeGreaterThan(STRUCTS[S('palisade')].hp);
    expect(STRUCTS[S('gate_iron')].hp).toBeGreaterThan(STRUCTS[S('gate_wood')].hp);
  });
});

describe('atrair novos colonos', () => {
  const board = (g: Game): void => {
    const { cx, cy } = center(g);
    const i = g.world.index(cx + 3, cy + 3);
    g.world.tiles[i] = Tile.Grass;
    g.world.trees[i] = 0;
    g.world.structure[i] = S('recruit_board');
    g.refreshCache();
  };

  it('a atratividade sobe com camas livres e com o quadro de recrutamento', () => {
    const g = new Game(920);
    const base = g.attraction();
    const { cx, cy } = center(g);
    for (let k = 0; k < 7; k++) {
      const i = g.world.index(cx - 4 + k, cy - 6);
      g.world.tiles[i] = Tile.Grass;
      g.world.trees[i] = 0;
      g.world.structure[i] = S('bed_wood');
    }
    g.refreshCache();
    const withBeds = g.attraction();
    expect(withBeds).toBeGreaterThan(base);
    board(g);
    expect(g.attraction()).toBeGreaterThan(withBeds);
    g.raid = { phase: 'active', side: 0, size: 3, at: 0 };
    expect(g.attraction()).toBeLessThan(withBeds + 20);
  });

  it('aceitar um viajante o faz chegar pela borda e andar até a colônia; recusar o descarta', () => {
    const g = new Game(920);
    const n = g.colonists.length;
    const o = g.makeOffer('wanderer', 'miner');
    const p = g.makeOffer('refugee', 'cook');
    expect(g.offers).toHaveLength(2);
    expect(g.acceptOffer(o.id)).toBe(true);
    expect(g.colonists).toHaveLength(n + 1);
    const c = g.colonists[n];
    expect(c.role).toBe('miner');
    expect(c.name).toBe(o.name);
    expect(c.buffs.some((b) => b.label === 'Acolhido')).toBe(true);
    expect(g.offers).toHaveLength(1);
    g.declineOffer(p.id);
    expect(g.offers).toHaveLength(0);
  });

  it('refugiados chegam com fome', () => {
    const g = new Game(920);
    const o = g.makeOffer('refugee', 'farmer');
    g.acceptOffer(o.id);
    expect(g.colonists[g.colonists.length - 1].hunger).toBeLessThanOrEqual(25);
  });

  it('ofertas sem resposta vencem', () => {
    const g = new Game(920);
    g.makeOffer('wanderer');
    g.tick = DAY_TICKS * 3 - (g.tick % 20);
    g.tick -= g.tick % 20;
    (g as unknown as { updateVisitors(): void }).updateVisitors();
    expect(g.offers).toHaveLength(0);
  });

  it('não passa do limite de colonos', () => {
    const g = new Game(920);
    while (g.colonists.length < 12) g.spawnColonist();
    const o = g.makeOffer('wanderer');
    expect(g.acceptOffer(o.id)).toBe(false);
  });

  it('campanha de recrutamento exige o quadro e os custos, tem espera e gera uma oferta da função', () => {
    const g = new Game(920);
    expect(g.canRecruit()).toMatch(/Quadro/);
    board(g);
    g.items.clear();
    expect(g.canRecruit()).toMatch(/tábuas/);
    const { cx, cy } = center(g);
    g.placeItem('plank', 5, cx, cy);
    expect(g.canRecruit()).toMatch(/comida/);
    g.placeItem('bread', 10, cx + 1, cy);
    expect(g.canRecruit()).toBeNull();
    expect(g.recruit('smith')).toBeNull();
    expect(g.countItem('plank')).toBe(2);
    expect(g.foodCount()).toBe(2);
    expect(g.canRecruit()).toMatch(/Aguarde/);
    expect(g.offers).toHaveLength(0);
    g.tick += DAY_TICKS / 4 + 20;
    g.tick -= g.tick % 20;
    (g as unknown as { updateVisitors(): void }).updateVisitors();
    expect(g.offers).toHaveLength(1);
    expect(g.offers[0].role).toBe('smith');
    expect(g.offers[0].kind).toBe('recruit');
    expect(g.lastAlert.kind).toBe('visitor');
  });

  it('visitantes aparecem sozinhos quando a colônia é atraente e as ofertas são salvas', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    for (let k = 0; k < 6; k++) {
      const i = g.world.index(cx - 4 + k, cy - 7);
      g.world.tiles[i] = Tile.Grass;
      g.world.trees[i] = 0;
      g.world.structure[i] = S('bed_wood');
    }
    board(g);
    let seen = 0;
    for (let day = 1; day <= 12; day++) {
      g.tick = day * DAY_TICKS + DAY_TICKS / 2;
      g.tick -= g.tick % 20;
      const before = g.colonists.length + g.offers.length;
      (g as unknown as { updateVisitors(): void }).updateVisitors();
      if (g.colonists.length + g.offers.length > before) seen++;
      while (g.colonists.length > 5) g.colonists.pop();
    }
    expect(seen).toBeGreaterThan(2);
    g.makeOffer('refugee', 'hauler');
    const h = new Game(920, g.snapshot());
    expect(h.offers.map((o) => o.role)).toContain('hauler');
  });

  it('o evento de refugiados cria ofertas', () => {
    const g = new Game(920);
    let found = false;
    for (let k = 0; k < 30 && !found; k++) {
      g.nextEvent = 0;
      (g as unknown as { randomEvent(): void }).randomEvent();
      found = g.offers.some((o) => o.kind === 'refugee');
    }
    expect(found).toBe(true);
  });
});

describe('prioridade de trabalho', () => {
  const prep = () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    for (let dy = -9; dy <= 9; dy++) for (let dx = -9; dx <= 9; dx++) {
      const i = g.world.index(cx + dx, cy + dy);
      g.world.tiles[i] = Tile.Grass;
      g.world.trees[i] = 0;
      g.world.ore[i] = 0;
      g.world.structure[i] = 0;
    }
    g.items.clear();
    const c = g.colonists[0];
    for (const k of g.colonists) {
      k.equipCheck = Infinity;
      k.stashAt = Infinity;
      if (k !== c) {
        k.x = k.fx = cx - 30;
        for (const wt of Object.keys(k.work)) k.work[wt as keyof typeof k.work] = 0;
      }
    }
    c.x = c.fx = cx;
    c.y = c.fy = cy;
    for (const wt of Object.keys(c.work)) c.work[wt as keyof typeof c.work] = 0;
    const tree = g.world.index(cx + 5, cy);
    g.world.trees[tree] = 1;
    g.world.designation[tree] = 1;
    const rock = g.world.index(cx - 5, cy);
    g.world.tiles[rock] = Tile.Stone;
    g.world.designation[rock] = 2;
    g.refreshCache();
    c.task = null;
    c.idle = 0;
    return { g, c, cx, cy, tree, rock };
  };

  it('escolhe primeiro o trabalho de maior prioridade, mesmo o mais longe', () => {
    const { g, c, rock } = prep();
    c.work.chop = 2;
    c.work.mine = 1; // minerar é prioridade 1, apesar de a árvore estar tão perto quanto a pedra
    run(g, 40);
    expect(c.task?.kind).toBe('mine');
    expect(c.task && g.world.index(c.task.tx, c.task.ty)).toBe(rock);
  });

  it('larga a tarefa de menor prioridade quando surge uma mais importante', () => {
    const { g, c, tree } = prep();
    c.work.mine = 3;
    run(g, 40);
    expect(c.task?.kind).toBe('mine');
    // De repente cortar vira prioridade 1.
    c.work.chop = 1;
    run(g, 45);
    expect(c.task?.kind === 'chop' || g.world.trees[tree] === 0).toBe(true);
  });

  it('desligar um tipo de trabalho interrompe a tarefa em andamento', () => {
    const { g, c } = prep();
    c.work.mine = 1;
    run(g, 40);
    expect(c.task?.kind).toBe('mine');
    c.work.mine = 0;
    run(g, 45);
    expect(c.task?.kind).not.toBe('mine');
  });

  it('ordens diretas do jogador nunca são trocadas por prioridade', () => {
    const { g, c, cx, cy } = prep();
    const rock = g.world.index(cx - 5, cy);
    c.work.mine = 3;
    g.command(c.id, { k: 'tile', job: 'mine', idx: rock });
    run(g, 40);
    expect(c.task?.kind).toBe('mine');
    expect(c.task?.manual).toBe(true);
    c.work.chop = 1;
    run(g, 50);
    expect(c.task?.kind === 'mine' || g.world.designation[rock] === 0).toBe(true);
  });
});

describe('móveis grandes, obras sobre itens e cadeira na bancada', () => {
  const clear = (g: Game, x: number, y: number, r = 6) => {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const i = g.world.index(x + dx, y + dy);
        g.world.tiles[i] = Tile.Grass;
        g.world.trees[i] = 0;
        g.world.ore[i] = 0;
        g.world.structure[i] = 0;
        g.world.anchor[i] = 0;
        g.world.zone[i] = 0;
      }
    }
  };
  const solo = (g: Game, id = 0) => {
    const c = g.colonists[id];
    for (const k of g.colonists) {
      k.equipCheck = Infinity;
      k.stashAt = Infinity;
      if (k !== c) {
        k.x = k.fx = 10;
        for (const wt of Object.keys(k.work)) k.work[wt as keyof typeof k.work] = 0;
      }
    }
    return c;
  };

  it('uma cama ocupa 1×2 e uma mesa 2×1; a obra cobre todos os tiles', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    clear(g, cx, cy);
    const bed = S('bed_wood');
    const r = g.placeBlueprint(bed, { x0: cx + 2, y0: cy + 2, x1: cx + 2, y1: cy + 2 });
    expect(r.placed).toBe(1);
    const a = g.world.index(cx + 2, cy + 2);
    expect(g.footprintAt(a)).toEqual([a, a + g.world.width]);
    expect(g.bpAnchor(a + g.world.width)).toBe(a);
    // Sobrepor a mesma obra não vale; ao lado, sim.
    expect(g.placeBlueprint(bed, { x0: cx + 2, y0: cy + 3, x1: cx + 2, y1: cy + 3 }).placed).toBe(0);
    expect(g.placeBlueprint(S('workbench'), { x0: cx + 4, y0: cy, x1: cx + 4, y1: cy }).placed).toBe(1);
    const t = g.world.index(cx + 4, cy);
    expect(g.footprintAt(t)).toEqual([t, t + 1]);
  });

  it('arrastar um retângulo coloca várias peças em grade e cancelar libera os tiles', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    clear(g, cx, cy);
    const r = g.placeBlueprint(S('bed_hay'), { x0: cx, y0: cy, x1: cx + 3, y1: cy + 3 });
    expect(r.placed).toBe(8); // 4 colunas × 2 camas de altura
    const a = g.world.index(cx, cy);
    g.cancelBlueprint(a + g.world.width); // cancelar por qualquer tile da peça
    expect(g.blueprints.has(a)).toBe(false);
    expect(g.bpAnchor(a)).toBe(-1);
    expect(g.bpAnchor(a + g.world.width)).toBe(-1);
  });

  it('colonos constroem o móvel grande: todos os tiles ficam ocupados e a bancada conta uma vez', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    clear(g, cx, cy);
    g.items.clear();
    g.placeItem('wood', 20, cx - 2, cy);
    const c = solo(g);
    c.x = c.fx = cx;
    c.y = c.fy = cy;
    for (const wt of Object.keys(c.work)) c.work[wt as keyof typeof c.work] = wt === 'build' || wt === 'haul' ? 1 : 0;
    g.items.clear();
    g.placeItem('wood', 20, cx - 2, cy);
    expect(g.placeBlueprint(S('workbench'), { x0: cx + 2, y0: cy, x1: cx + 2, y1: cy }).placed).toBe(1);
    run(g, 900);
    const w = g.world;
    const a = w.index(cx + 2, cy);
    expect(w.structure[a]).toBe(S('workbench'));
    expect(w.structure[a + 1]).toBe(S('workbench'));
    expect(w.anchorOf(a + 1)).toBe(a);
    expect(g.cache.station.filter((i) => i === a || i === a + 1)).toEqual([a]);
    expect(w.isWalkable(cx + 3, cy)).toBe(false); // a segunda metade também bloqueia
  });

  it('demolir qualquer metade remove o móvel inteiro e devolve o custo uma vez', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    clear(g, cx, cy);
    g.items.clear();
    const w = g.world;
    const a = w.index(cx + 1, cy + 1);
    w.structure[a] = S('mill');
    w.structure[a + 1] = S('mill');
    w.structure[a + w.width] = S('mill');
    w.structure[a + w.width + 1] = S('mill');
    for (const t of [a, a + 1, a + w.width, a + w.width + 1]) w.anchor[t] = a + 1;
    g.refreshCache();
    expect(g.cache.station).toContain(a);
    expect(g.demolish(a + w.width + 1)).toBe(true);
    for (const t of [a, a + 1, a + w.width, a + w.width + 1]) {
      expect(w.structure[t]).toBe(0);
      expect(w.anchor[t]).toBe(0);
    }
    const wood = [...g.items.values()].filter((it) => it.type === 'wood').reduce((n, it) => n + it.count, 0);
    expect(wood).toBe(STRUCTS[S('mill')].cost.wood);
  });

  it('estruturas antigas (de um tile) continuam funcionando e salvar mantém os tiles', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    clear(g, cx, cy);
    const w = g.world;
    const old = w.index(cx + 5, cy + 5);
    w.structure[old] = S('table'); // anchor 0: legado de 1×1
    expect(w.footprint(old)).toEqual([old]);
    const multi = w.index(cx - 4, cy);
    for (const t of [multi, multi + 1]) {
      w.structure[t] = S('table');
      w.anchor[t] = multi + 1;
    }
    const h = new Game(920, g.snapshot());
    expect(h.world.footprint(old)).toEqual([old]);
    expect(h.world.footprint(multi + 1)).toEqual([multi, multi + 1]);
  });

  it('itens soltos não impedem a obra: o colono tira da frente e constrói', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    clear(g, cx, cy);
    g.items.clear();
    const c = solo(g);
    c.x = c.fx = cx;
    c.y = c.fy = cy;
    for (const wt of Object.keys(c.work)) c.work[wt as keyof typeof c.work] = wt === 'build' || wt === 'haul' ? 1 : 0;
    const spot = g.world.index(cx + 3, cy);
    g.placeItem('stone', 12, cx + 3, cy);
    g.placeItem('wood', 20, cx - 3, cy);
    expect(g.items.has(spot)).toBe(true);
    const r = g.placeBlueprint(S('wall_wood'), { x0: cx + 3, y0: cy, x1: cx + 3, y1: cy });
    expect(r.placed).toBe(1);
    run(g, 700);
    expect(g.world.structure[spot]).toBe(S('wall_wood'));
    expect(g.items.has(spot)).toBe(false);
    const stone = [...g.items.values()].filter((it) => it.type === 'stone').reduce((n, it) => n + it.count, 0);
    expect(stone).toBe(12); // a pedra não sumiu: foi para o lado
  });

  it('cadeira junto à bancada: o colono senta nela e produz mais rápido', () => {
    const craftTicks = (withChair: boolean): number => {
      const g = new Game(920);
      const { cx, cy } = center(g);
      clear(g, cx, cy);
      g.items.clear();
      const w = g.world;
      const a = w.index(cx + 2, cy);
      for (const t of [a, a + 1]) {
        w.structure[t] = S('workbench');
        w.anchor[t] = a + 1;
      }
      if (withChair) w.structure[w.index(cx + 2, cy + 1)] = S('chair');
      g.refreshCache();
      const c = solo(g);
      c.x = c.fx = cx;
      c.y = c.fy = cy + 3;
      for (const wt of Object.keys(c.work)) c.work[wt as keyof typeof c.work] = wt === 'craft' ? 1 : 0;
      g.placeItem('wood', 40, cx - 2, cy);
      g.bills.set(a, [{ id: 1, recipe: 'club', mode: 'count', amount: 1, done: 0, paused: false }]);
      let t = 0;
      for (; t < 900 && !g.items.size || ![...g.items.values()].some((it) => it.type === 'club'); t++) g.step();
      if (withChair) expect(g.world.structure[w.index(c.x, c.y)]).toBe(S('chair'));
      return t;
    };
    const plain = craftTicks(false);
    const seated = craftTicks(true);
    expect(seated).toBeLessThan(plain);
  });
});

describe('velocidade e ferramentas novas', () => {
  it('1x, 2x e 4x: ritmo-base de 30 ticks por segundo', () => {
    expect(ticksPerSecond(1)).toBe(30);
    expect(ticksPerSecond(2)).toBe(60);
    expect(ticksPerSecond(3)).toBe(120);
    expect(ticksPerSecond(0)).toBe(30); // pausado: estimativas usam 1x
  });

  it('demolir uma área remove estruturas e pisos e devolve o material', () => {
    const g = new Game(920);
    const w = g.world;
    const { cx, cy } = center(g);
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const i = w.index(cx + dx, cy + dy);
      w.tiles[i] = Tile.Grass;
      w.trees[i] = 0;
      w.structure[i] = 0;
      w.anchor[i] = 0;
      w.floor[i] = 0;
    }
    g.items.clear();
    w.structure[w.index(cx, cy)] = S('wall_wood');
    w.structure[w.index(cx + 1, cy)] = S('wall_wood');
    w.floor[w.index(cx + 2, cy)] = 1;
    const a = w.index(cx, cy + 2);
    for (const t of [a, a + 1]) {
      w.structure[t] = S('workbench');
      w.anchor[t] = a + 1;
    }
    expect(g.demolishRect({ x0: cx, y0: cy, x1: cx + 2, y1: cy + 2 })).toBe(4);
    expect(w.structure[w.index(cx, cy)]).toBe(0);
    expect(w.floor[w.index(cx + 2, cy)]).toBe(0);
    expect(w.structure[a]).toBe(0);
    expect(w.structure[a + 1]).toBe(0);
    expect([...g.items.values()].some((it) => it.type === 'wood')).toBe(true);
  });

  it('o aviso de invasão dá bastante tempo e a primeira invasão demora', () => {
    const g = new Game(920);
    expect(g.nextRaid).toBeGreaterThanOrEqual(2400 * 9);
    g.nextRaid = 2400 * 9;
    run(g, 2400 * 9 - 3700); // ainda fora da janela de aviso (3600 ticks)
    expect(g.raid).toBeNull();
    run(g, 200);
    expect(g.raid?.phase).toBe('warning');
    // 3600 ticks de aviso: 2 minutos no 1x (30 ticks/s).
    expect((g.raid!.at - g.tick) / ticksPerSecond(1)).toBeGreaterThan(100);
  });

  it('plantações crescem devagar: uma cenoura leva mais de um dia e rende menos', () => {
    expect(CROPS[1].grow).toBeGreaterThan(2400 * 3);
    for (const k of [1, 2, 3, 4, 5]) expect(CROPS[k].yield).toBeLessThanOrEqual(3);
  });
});

describe('arqueiros nas torres sob ataque', () => {
  it('sobem e ficam na torre mesmo com invasores já perto (sem piscar nem descer para lutar a pé)', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const w = g.world;
    for (let dy = -14; dy <= 14; dy++) for (let dx = -16; dx <= 16; dx++) {
      const i = w.index(cx + dx, cy + dy);
      w.tiles[i] = Tile.Grass;
      w.trees[i] = 0;
      w.structure[i] = 0;
      w.anchor[i] = 0;
    }
    const t1 = w.index(cx + 6, cy - 2);
    const t2 = w.index(cx + 6, cy + 3);
    w.structure[t1] = S('tower');
    w.structure[t2] = S('tower');
    g.refreshCache();
    g.items.clear();
    g.placeItem('arrow', 60, cx - 3, cy);
    const arch = g.colonists.slice(0, 2);
    for (const a of arch) {
      a.squad = true;
      a.equip.weapon = { type: 'bow', dur: 300 };
      a.equipCheck = Infinity;
      a.stashAt = Infinity;
    }
    for (const k of g.colonists.slice(2)) k.x = k.fx = 5;
    g.enemies.length = 0;
    g.setDrafted(true);
    for (let k = 0; k < 4; k++) g.spawnEnemy(cx + 11, cy - 4 + k * 3, 'raider');
    const exits = new Map<number, number>();
    const was = new Map<number, number>();
    run(g, 400, () => {
      for (const a of arch) {
        if (a.inTower < 0 && (was.get(a.id) ?? -1) >= 0) exits.set(a.id, (exits.get(a.id) ?? 0) + 1);
        was.set(a.id, a.inTower);
      }
    }, 1);
    for (const a of arch) {
      expect(a.inTower).toBeGreaterThanOrEqual(0);
      expect(exits.get(a.id) ?? 0).toBe(0);
    }
    expect(g.enemies.filter((e) => !e.cave).length).toBeLessThan(4); // as torres derrubaram invasores
    // Fim do alerta: descem e o posto automático some.
    for (const e of [...g.enemies]) killEnemy(g, e);
    g.setDrafted(false);
    run(g, 5);
    for (const a of arch) {
      expect(a.inTower).toBe(-1);
      expect(a.post).toBe(-1);
    }
  });
});

describe('território da colônia', () => {
  it('o centro acompanha onde há mais construção', () => {
    const g = new Game(920);
    const w = g.world;
    const base = { ...g.colony };
    // Um conjunto de paredes e camas longe do centro do mapa.
    for (let dx = 0; dx < 12; dx++) {
      for (const y of [30, 40]) {
        const i = w.index(40 + dx, y);
        w.tiles[i] = Tile.Grass;
        w.trees[i] = 0;
        w.structure[i] = S('wall_stone');
      }
    }
    for (let k = 0; k < 4; k++) {
      const i = w.index(42 + k * 2, 35);
      w.tiles[i] = Tile.Grass;
      w.trees[i] = 0;
      w.structure[i] = S('bed_wood');
    }
    g.refreshCache();
    const moved = Math.hypot(g.colony.x - base.x, g.colony.y - base.y);
    expect(moved).toBeGreaterThan(20);
    expect(g.colony.r).toBeGreaterThanOrEqual(12);
    // Sem construções, volta ao padrão.
    const h = new Game(920);
    expect(h.colony.r).toBeGreaterThanOrEqual(12);
  });

  it('colonistas ociosos não vagam para longe do território', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    for (let dy = -30; dy <= 30; dy++) for (let dx = -30; dx <= 30; dx++) {
      const i = g.world.index(cx + dx, cy + dy);
      g.world.tiles[i] = Tile.Grass;
      g.world.trees[i] = 0;
      g.world.ore[i] = 0;
    }
    g.refreshCache();
    for (const c of g.colonists) {
      c.equipCheck = Infinity;
      c.stashAt = Infinity;
      c.hunger = 100;
      for (const wt of Object.keys(c.work)) c.work[wt as keyof typeof c.work] = 0;
    }
    let far = 0;
    run(g, 2500, () => {
      for (const c of g.colonists) {
        c.hunger = 100;
        c.energy = 100;
        far = Math.max(far, Math.hypot(c.x - g.colony.x, c.y - g.colony.y));
      }
    }, 10);
    expect(far).toBeLessThanOrEqual(g.colony.r + 6);
  });

  it('colono longe da colônia volta para casa quando ocioso', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    for (let dy = -40; dy <= 40; dy++) for (let dx = -40; dx <= 40; dx++) {
      const i = g.world.index(cx + dx, cy + dy);
      g.world.tiles[i] = Tile.Grass;
      g.world.trees[i] = 0;
      g.world.ore[i] = 0;
    }
    g.refreshCache();
    const c = g.colonists[0];
    for (const k of g.colonists) {
      k.equipCheck = Infinity;
      k.stashAt = Infinity;
      for (const wt of Object.keys(k.work)) k.work[wt as keyof typeof k.work] = 0;
    }
    c.x = c.fx = cx + 35;
    c.y = c.fy = cy;
    run(g, 900, () => {
      c.hunger = 100;
      c.energy = 100;
    }, 10);
    expect(Math.hypot(c.x - g.colony.x, c.y - g.colony.y)).toBeLessThan(g.colony.r + 4);
  });
});

describe('girar construções', () => {
  const flat = (g: Game, x: number, y: number, r = 8) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const i = g.world.index(x + dx, y + dy);
      g.world.tiles[i] = Tile.Grass;
      g.world.trees[i] = 0;
      g.world.ore[i] = 0;
      g.world.structure[i] = 0;
      g.world.anchor[i] = 0;
      g.world.rot[i] = 0;
    }
  };

  it('girada, a peça troca largura e altura (cama 1×2 vira 2×1, bancada 2×1 vira 1×2)', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    flat(g, cx, cy);
    const w = g.world;
    expect(canRotate(S('bed_wood'))).toBe(true);
    expect(canRotate(S('mill'))).toBe(false); // quadrada
    expect(canRotate(S('wall_wood'))).toBe(false);
    expect(g.placeBlueprint(S('bed_wood'), { x0: cx, y0: cy, x1: cx, y1: cy }, 1).placed).toBe(1);
    const a = w.index(cx, cy);
    expect(g.footprintAt(a)).toEqual([a, a + 1]);
    expect(g.placeBlueprint(S('workbench'), { x0: cx + 4, y0: cy, x1: cx + 4, y1: cy }, 1).placed).toBe(1);
    const b = w.index(cx + 4, cy);
    expect(g.footprintAt(b)).toEqual([b, b + w.width]);
  });

  it('a pré-validação aponta peças que não cabem', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    flat(g, cx, cy);
    const w = g.world;
    expect(g.placementTiles(S('bed_wood'), cx, cy, 0)).toHaveLength(2);
    w.structure[w.index(cx, cy + 1)] = S('wall_wood');
    expect(g.placementTiles(S('bed_wood'), cx, cy, 0)).toBeNull(); // parede no segundo tile
    expect(g.placementTiles(S('bed_wood'), cx, cy, 1)).not.toBeNull(); // girada, cabe
  });

  it('colonos constroem a peça girada e a orientação fica registrada e salva', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    flat(g, cx, cy);
    g.items.clear();
    g.placeItem('wood', 30, cx - 3, cy);
    const c = g.colonists[0];
    for (const k of g.colonists) {
      k.equipCheck = Infinity;
      k.stashAt = Infinity;
      if (k !== c) k.x = k.fx = 5;
    }
    for (const wt of Object.keys(c.work)) c.work[wt as keyof typeof c.work] = wt === 'build' || wt === 'haul' ? 1 : 0;
    g.placeBlueprint(S('workbench'), { x0: cx + 3, y0: cy, x1: cx + 3, y1: cy }, 1);
    run(g, 900);
    const w = g.world;
    const a = w.index(cx + 3, cy);
    expect(w.structure[a]).toBe(S('workbench'));
    expect(w.structure[a + w.width]).toBe(S('workbench'));
    expect(w.rot[a]).toBe(1);
    expect(w.footprint(a + w.width)).toEqual([a, a + w.width]);
    const h = new Game(920, g.snapshot());
    expect(h.world.footprint(a)).toEqual([a, a + w.width]);
    // Demolir limpa tudo, inclusive a orientação.
    expect(g.demolish(a + w.width)).toBe(true);
    expect(w.rot[a]).toBe(0);
    expect(w.structure[a + w.width]).toBe(0);
  });
});

describe('acesso à mina, expedições e formações', () => {
  const openMine = (g: Game): void => {
    const w = g.world;
    for (let r = 8; r < 60; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = CENTER_X + dx;
          const y = CENTER_Y + dy;
          if (x < 2 || y < 2 || x >= SURFACE_W - 2 || y >= SURFACE_H - 2) continue;
          const i = w.index(x, y);
          if (w.tiles[i] === Tile.Water || w.tiles[i] === Tile.Stone || w.tiles[i] === Tile.Shallow || w.trees[i]) continue;
          if (findPath(w, CENTER_X, CENTER_Y, x, y) === null) continue;
          w.structure[i] = S('mine_entrance');
          const st = w.index(STAIRS_X, STAIRS_Y);
          w.portals.set(i, st);
          w.portals.set(st, i);
          g.mineBuilt = true;
          return;
        }
      }
    }
    throw new Error('sem lugar para a mina');
  };
  const soldiers = (g: Game, n: number, bow = 0): Colonist[] => {
    const out = g.colonists.slice(0, n);
    out.forEach((c, k) => {
      c.squad = true;
      c.equipCheck = Infinity;
      c.stashAt = Infinity;
      c.hp = 100;
      c.equip.weapon = k < bow ? { type: 'bow', dur: 500 } : { type: 'sword', dur: 500 };
      c.equip.body = { type: 'iron_armor', dur: 500 };
    });
    for (const k of g.colonists.slice(n)) {
      k.squad = false;
      for (const wt of Object.keys(k.work)) k.work[wt as keyof typeof k.work] = 0;
    }
    return out;
  };

  it('depois de construída, a mina começa fechada e a interface é avisada; a escolha vale na hora', () => {
    const g = new Game(920);
    expect(g.mineAccess).toBe('closed');
    const w = g.world;
    const { cx, cy } = center(g);
    void cx;
    void cy;
    openMine(g);
    (g as unknown as { openMine(i: number): void }).openMine(w.structure.indexOf(S('mine_entrance')));
    expect(g.minePrompt).toBe(true);
    expect(g.mineAccess).toBe('closed');
    g.setMineAccess('military');
    expect(g.minePrompt).toBe(false);
    expect(g.mineAccess).toBe('military');
  });

  it('fechada, ninguém desce; quem estava lá embaixo volta sozinho', () => {
    const g = new Game(920);
    openMine(g);
    const c = g.colonists[0];
    for (const k of g.colonists) {
      k.equipCheck = Infinity;
      k.stashAt = Infinity;
      if (k !== c) k.x = k.fx = 5;
    }
    // Sem permissão, o subsolo é inalcançável para o colono.
    pathPolicy.allowCave = g.canEnterCave(c);
    expect(findPath(g.world, c.x, c.y, STAIRS_X, STAIRS_Y + 2)).toBeNull();
    pathPolicy.allowCave = true;
    expect(findPath(g.world, c.x, c.y, STAIRS_X, STAIRS_Y + 2)).not.toBeNull();
    // Colono dentro da caverna com a mina fechada: é mandado para casa.
    c.x = c.fx = STAIRS_X;
    c.y = c.fy = STAIRS_Y + 2;
    run(g, 1500, undefined, 50);
    expect(g.world.inCave(c.x)).toBe(false);
  });

  it('as políticas: fechada, só militares, mineradores, todos', () => {
    const g = new Game(920);
    const miner = g.colonists.find((c) => c.role === 'miner') ?? g.spawnColonist('miner')!;
    const farmer = g.spawnColonist('farmer')!;
    farmer.squad = false;
    miner.squad = false;
    miner.work.mine = 1;
    farmer.work.mine = 3;
    g.mineAccess = 'closed';
    expect(g.canEnterCave(miner)).toBe(false);
    g.mineAccess = 'military';
    expect(g.canEnterCave(miner)).toBe(false);
    g.mineAccess = 'miners';
    expect(g.canEnterCave(miner)).toBe(true);
    expect(g.canEnterCave(farmer)).toBe(false);
    g.mineAccess = 'open';
    expect(g.canEnterCave(farmer)).toBe(true);
  });

  it('expedição: exige mina aberta, soldados prontos e escolhe o que fazer com poucos', () => {
    const g = new Game(920);
    expect(g.startExpedition()).toMatch(/construída/);
    openMine(g);
    expect(g.startExpedition()).toMatch(/fechada/);
    g.setMineAccess('military');
    soldiers(g, 1);
    expect(g.startExpedition()).toMatch(/pelo menos 2/);
    soldiers(g, 3);
    expect(g.startExpedition()).toBeNull();
    expect(g.expedition()?.members).toHaveLength(3);
    expect(g.startExpedition()).toMatch(/Já há/);
  });

  it('a formação põe os fortes de corpo a corpo na frente e os arqueiros atrás, os mais fracos por último', () => {
    const g = new Game(920);
    const s = soldiers(g, 5, 2);
    // s[0], s[1] arqueiros; s[2], s[3], s[4] espadachins
    s[2].hp = 100;
    s[3].hp = 70;
    s[4].hp = 100;
    s[3].equip.body = undefined;
    s[0].hp = 100;
    s[1].hp = 40; // arqueiro fraco
    const order = rankMembers(s).map((c) => c.id);
    const front = order.slice(0, 3);
    const back = order.slice(3);
    expect(front.sort()).toEqual([s[2].id, s[3].id, s[4].id].sort());
    expect(back).toEqual([s[0].id, s[1].id]); // o arqueiro mais forte antes do mais fraco
    expect(rankMembers(s)[0].id).toBe(s[4].id === order[0] ? s[4].id : s[2].id); // o mais forte lidera
    expect(power(s[2])).toBeGreaterThan(power(s[3]));
  });

  it('a expedição se reúne, desce em formação, explora e volta trazendo o que achou', () => {
    const g = new Game(920);
    openMine(g);
    g.setMineAccess('military');
    const sol = soldiers(g, 4, 1);
    for (const e of g.enemies.filter((k) => k.cave)) e.hp = 0, e.maxHp = 1;
    g.enemies = g.enemies.filter((e) => !e.cave);
    expect(g.startExpedition()).toBeNull();
    const f = g.expedition()!;
    const states = new Set<string>();
    let inCave = 0;
    run(g, 4500, () => {
      const cur = g.expedition();
      if (cur) states.add(cur.state);
      inCave = Math.max(inCave, sol.filter((c) => g.world.inCave(c.x)).length);
      for (const c of sol) {
        c.hunger = Math.max(c.hunger, 60);
        c.energy = 100;
      }
    }, 5);
    expect(states.has('descending')).toBe(true);
    expect(states.has('exploring')).toBe(true);
    expect(inCave).toBeGreaterThanOrEqual(3);
    // Coloca loot no caminho e chama de volta: o grupo volta e o loot aparece na superfície.
    if (g.expedition()) {
      g.expedition()!.loot.gem = 3;
      g.recallExpedition();
      run(g, 4000, () => {
        for (const c of sol) c.hunger = 100;
      }, 5);
    }
    expect(g.expedition()).toBeUndefined();
    expect(sol.every((c) => c.formation === -1)).toBe(true);
    expect(sol.every((c) => !g.world.inCave(c.x))).toBe(true);
    expect(g.formations.includes(f)).toBe(false);
  }, 20000);

  it('em alerta, o esquadrão vira formação de defesa: linha de frente ataca, arqueiros ficam atrás e todos focam o mesmo alvo', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const w = g.world;
    for (let dy = -14; dy <= 14; dy++) for (let dx = -20; dx <= 20; dx++) {
      const i = w.index(cx + dx, cy + dy);
      w.tiles[i] = Tile.Grass;
      w.trees[i] = 0;
      w.structure[i] = 0;
      w.anchor[i] = 0;
    }
    const sol = soldiers(g, 5, 2);
    g.enemies.length = 0;
    g.items.clear();
    g.placeItem('arrow', 80, cx - 4, cy);
    g.setStance('defend');
    g.setRally(cx - 2, cy);
    g.setDrafted(true);
    run(g, 40, undefined, 50);
    const f = g.formations.find((k) => k.kind === 'defense');
    expect(f).toBeDefined();
    expect(f!.members).toHaveLength(5);
    const foes = [0, 1, 2].map((k) => g.spawnEnemy(cx + 14, cy - 3 + k * 3, 'raider'));
    let minArcher = 99;
    let minMelee = 99;
    let focus = new Set<number>();
    run(g, 140, () => {
      const alive = g.enemies.filter((e) => !e.cave);
      if (alive.length === 0) return;
      focus.add(f!.target);
      for (const c of sol) {
        const d = Math.min(...alive.map((e) => Math.abs(e.x - c.x) + Math.abs(e.y - c.y)));
        if (c.equip.weapon?.type === 'bow') minArcher = Math.min(minArcher, d);
        else minMelee = Math.min(minMelee, d);
      }
    }, 2);
    expect(foes.some((e) => e.hp < e.maxHp || !g.enemies.includes(e))).toBe(true);
    expect(minMelee).toBeLessThanOrEqual(2); // a linha de frente chegou ao inimigo
    expect(minArcher).toBeGreaterThanOrEqual(minMelee); // arqueiros nunca passam à frente
    focus.delete(-1);
    expect(focus.size).toBeGreaterThanOrEqual(1);
    // Dispensar desfaz a formação.
    g.setDrafted(false);
    run(g, 20);
    expect(g.formations.some((k) => k.kind === 'defense')).toBe(false);
    expect(sol.every((c) => c.formation === -1)).toBe(true);
  }, 20000);
});

describe('magia', () => {
  const mage = (g: Game, force: { affinity?: Element; archetype?: Archetype } = {}, level = 3): Colonist => {
    const c = g.colonists[0];
    c.role = 'mage';
    c.squad = false;
    c.skills.magic = level * 60;
    makeMage(g, c, { archetype: 'none', ...force });
    c.skills.magic = level * 60;
    refreshSpells(c);
    c.magic!.mana = c.magic!.maxMana;
    c.equipCheck = Infinity;
    c.stashAt = Infinity;
    return c;
  };
  const arena = (g: Game) => {
    const { cx, cy } = center(g);
    const w = g.world;
    for (let dy = -12; dy <= 12; dy++) for (let dx = -16; dx <= 16; dx++) {
      const i = w.index(cx + dx, cy + dy);
      w.tiles[i] = Tile.Grass;
      w.trees[i] = 0;
      w.structure[i] = 0;
      w.anchor[i] = 0;
    }
    g.enemies = g.enemies.filter((e) => e.cave);
    for (const k of g.colonists.slice(1)) {
      k.x = k.fx = 5;
      for (const wt of Object.keys(k.work)) k.work[wt as keyof typeof k.work] = 0;
    }
    const c = g.colonists[0];
    c.x = c.fx = cx;
    c.y = c.fy = cy;
    c.hp = 100;
    return { cx, cy, c };
  };

  it('o papel de mago cria afinidade, mana, cajado e magias conforme o nível', () => {
    const g = new Game(920);
    const c = mage(g, { affinity: 'fire' }, 1);
    expect(c.magic!.affinity).toBe('fire');
    expect(c.magic!.spells).toContain('firebolt');
    expect(c.magic!.spells).not.toContain('fireball'); // nível 4
    expect(c.equip.weapon?.type).toBeTruthy();
    expect(c.magic!.maxMana).toBeGreaterThan(20);
    c.skills.magic = 4 * 60;
    expect(refreshSpells(c)).toContain('Bola de fogo');
    expect(c.magic!.spells).toContain('fireball');
    // Outro elemento, outras magias; cura só com Luz.
    const l = mage(new Game(920), { affinity: 'light' }, 5);
    expect(l.magic!.spells).toEqual(expect.arrayContaining(['heal', 'bless', 'ward', 'mend']));
    expect(l.magic!.role).toBe('support');
    expect(mage(new Game(920), { affinity: 'fire' }, 5).magic!.spells).not.toContain('heal');
  });

  it('linhagens raras têm magias exclusivas e afinidade própria', () => {
    const n = mage(new Game(920), { archetype: 'necromancer' }, 7);
    expect(n.magic!.affinity).toBe('shadow');
    expect(n.magic!.spells).toEqual(expect.arrayContaining(['raise', 'deathwave', 'drain']));
    const s = mage(new Game(920), { archetype: 'summoner' }, 7);
    expect(s.magic!.spells).toEqual(expect.arrayContaining(['summon_wolf', 'summon_wisp', 'summon_golem']));
    const f = mage(new Game(920), { archetype: 'shapeshifter' }, 7);
    expect(f.magic!.affinity).toBe('nature');
    expect(f.magic!.spells.filter((id) => id.startsWith('shift_'))).toHaveLength(7);
    for (const sp of SPELLS) if (sp.archetype) expect(['necromancer', 'summoner', 'shapeshifter']).toContain(sp.archetype);
  });

  it('o mago de fogo queima e fere o inimigo, gasta mana e fica em recarga', () => {
    const g = new Game(920);
    const { cx, cy, c } = arena(g);
    const foe = g.spawnEnemy(cx + 6, cy, 'raider');
    foe.cd = 99;
    const mana = c.magic ? 0 : 0;
    void mana;
    const m = mage(g, { affinity: 'fire' }, 1);
    const before = m.magic!.mana;
    const r = mageCombat(g, m);
    expect(r).toBe('cast');
    expect(foe.hp).toBeLessThan(foe.maxHp);
    expect(hasStatus(foe, 'burn')).toBe(true);
    expect(m.magic!.mana).toBeLessThan(before);
    expect(m.magic!.cd.firebolt).toBeGreaterThan(g.tick);
    void c;
  });

  it('a queimadura continua ferindo e depois passa', () => {
    const g = new Game(920);
    const { cx, cy } = arena(g);
    const foe = g.spawnEnemy(cx + 6, cy, 'brute');
    foe.cd = 999;
    foe.t = 0;
    addStatus(g, foe, 'burn', 60, 2);
    const hp = foe.hp;
    run(g, 70);
    expect(foe.hp).toBeLessThan(hp);
    expect(hasStatus(foe, 'burn')).toBe(false);
  });

  it('gelo congela: o inimigo não age; raízes e medo também limitam o inimigo', () => {
    const g = new Game(920);
    const { cx, cy } = arena(g);
    const foe = g.spawnEnemy(cx + 6, cy, 'raider');
    const c = g.colonists[0];
    foe.cd = 0;
    addStatus(g, foe, 'frozen', 30, 1);
    const x = foe.x;
    run(g, 20);
    expect(foe.x).toBe(x);
    expect(foe.cd).toBe(0);
    expect(c.hp).toBe(100);
    // Raiz: não anda, mas ainda ataca de perto.
    const f2 = g.spawnEnemy(cx + 8, cy + 4, 'raider');
    addStatus(g, f2, 'root', 60, 1);
    const p = [f2.x, f2.y];
    run(g, 40);
    expect([f2.x, f2.y]).toEqual(p);
    // Medo: foge dos colonos.
    const f3 = g.spawnEnemy(cx + 3, cy - 5, 'raider');
    c.x = c.fx = cx + 2;
    c.y = c.fy = cy - 5;
    addStatus(g, f3, 'fear', 60, 1);
    const d0 = Math.abs(f3.x - c.x);
    let far = d0;
    const hp0 = c.hp;
    run(g, 20, () => {
      far = Math.max(far, Math.abs(f3.x - c.x) + Math.abs(f3.y - c.y));
    }, 1);
    expect(far).toBeGreaterThan(d0);
    expect(c.hp).toBeGreaterThanOrEqual(hp0); // apavorado, não ataca
  });

  it('magia de luz cura aliado ferido; benção e escudo ajudam o grupo', () => {
    const g = new Game(920);
    const { cx, cy } = arena(g);
    const m = mage(g, { affinity: 'light' }, 5);
    const ally = g.colonists[1];
    ally.x = ally.fx = cx + 1;
    ally.y = ally.fy = cy;
    ally.hp = 30;
    expect(mageCombat(g, m)).toBe('cast');
    expect(ally.hp).toBeGreaterThan(30);
    // Com inimigos por perto, abençoa quem está junto.
    ally.hp = 100;
    const foe = g.spawnEnemy(cx + 8, cy, 'raider');
    foe.cd = 99;
    m.cd = 0;
    expect(mageCombat(g, m)).toBe('cast');
    expect([m, ally].some((k) => hasStatus(k, 'bless') || hasStatus(k, 'ward'))).toBe(true);
  });

  it('bênção aumenta o dano e escudo reduz o que se recebe', () => {
    const g = new Game(920);
    const { cx, cy, c } = arena(g);
    c.equip.body = undefined;
    const base = c.hp;
    damageColonist(g, c, 20);
    const plain = base - c.hp;
    c.hp = base;
    addStatus(g, c, 'ward', 100, 1);
    damageColonist(g, c, 20);
    expect(base - c.hp).toBeLessThan(plain);
    const foe = g.spawnEnemy(cx + 1, cy, 'brute');
    const hp0 = foe.hp;
    c.cd = 0;
    colonistAttack(g, c, foe, 1);
    const normal = hp0 - foe.hp;
    foe.hp = hp0;
    c.cd = 0;
    addStatus(g, c, 'bless', 100, 1);
    colonistAttack(g, c, foe, 1);
    expect(hp0 - foe.hp).toBeGreaterThanOrEqual(normal);
  });

  it('necromante ergue o inimigo morto como esqueleto aliado que luta e some com o tempo', () => {
    const g = new Game(920);
    const { cx, cy } = arena(g);
    const m = mage(g, { archetype: 'necromancer' }, 4);
    const dead = g.spawnEnemy(cx + 4, cy, 'raider');
    killEnemy(g, dead);
    expect(g.corpses.length).toBeGreaterThan(0);
    const foe = g.spawnEnemy(cx + 9, cy, 'raider');
    foe.cd = 999;
    expect(mageCombat(g, m)).toBe('cast');
    expect(g.minions).toHaveLength(1);
    expect(g.minions[0].kind).toBe('skeleton');
    expect(g.corpses.find((k) => k.x === cx + 4)).toBeUndefined(); // o corpo foi usado
    run(g, 200);
    expect(foe.hp < foe.maxHp || !g.enemies.includes(foe)).toBe(true); // esqueleto atacou
    run(g, 1500);
    expect(g.minions).toHaveLength(0);
  });

  it('invocador convoca lobo, espírito e golem conforme o nível e a ameaça', () => {
    const g = new Game(920);
    const { cx, cy } = arena(g);
    const m = mage(g, { archetype: 'summoner', affinity: 'storm' }, 7);
    const foe = g.spawnEnemy(cx + 9, cy, 'brute');
    foe.cd = 999;
    expect(mageCombat(g, m)).toBe('cast');
    expect(g.minions[0].kind).toBe('golem'); // brutamontes pedem o golem
    expect(g.minions[0].hp).toBeGreaterThan(90);
  });

  it('metamorfo vira criatura com os status dela e volta ao fim ou ao cair', () => {
    const g = new Game(920);
    const { cx, cy, c } = arena(g);
    const m = mage(g, { archetype: 'shapeshifter' }, 7);
    const foe = g.spawnEnemy(cx + 6, cy, 'brute');
    foe.cd = 999;
    expect(mageCombat(g, m)).toBe('cast');
    expect(m.form?.kind).toBe('golem');
    expect(weaponOf(m).dmg).toBeGreaterThan(10);
    expect(m.form!.hp).toBeGreaterThan(190);
    expect(armorReduction(m)).toBeCloseTo(0.4);
    // Os golpes recebidos vão para a forma, não para o mago.
    const hp = m.hp;
    damageColonist(g, m, 30);
    expect(m.hp).toBe(hp);
    expect(m.form!.hp).toBeLessThan(m.form!.maxHp);
    // Forma destruída: o mago volta inteiro.
    damageColonist(g, m, 9999);
    expect(m.form).toBeNull();
    expect(m.hp).toBe(hp);
    void c;
    // Duração: acaba sozinha.
    m.magic!.cd = {};
    m.magic!.mana = m.magic!.maxMana;
    m.cd = 0;
    mageCombat(g, m);
    expect(m.form).not.toBeNull();
    m.form!.until = g.tick + 5;
    run(g, 10);
    expect(m.form).toBeNull();
  });

  it('mago em formação fica atrás e lança de longe; a formação o reconhece como retaguarda/meio', () => {
    const g = new Game(920);
    arena(g);
    const m = mage(g, { affinity: 'fire' }, 3);
    const l = mage(new Game(921), { affinity: 'light' }, 3);
    const knight = g.colonists[1];
    knight.equip.weapon = { type: 'sword', dur: 500 };
    expect(rowClass(m)).toBe(2);
    expect(rowClass(knight)).toBe(0);
    expect(rowClass(l)).toBe(1);
    expect(rankMembers([m, knight])[0].id).toBe(knight.id);
  });

  it('meditar recupera mana e dá experiência; poção de mana também; cajado reforça o poder', () => {
    const g = new Game(920);
    const { c: _c } = arena(g);
    void _c;
    const m = mage(g, { affinity: 'ice' }, 3);
    m.magic!.mana = 5;
    m.equip.weapon = { type: 'arcane_staff', dur: 800 };
    expect(spellPower(m)).toBeGreaterThan(1.4);
    g.items.clear();
    const xp = m.skills.magic;
    for (let t = 0; t < 400; t++) {
      g.step();
      m.hunger = 100;
      m.energy = 100;
    }
    expect(m.magic!.mana).toBeGreaterThan(30);
    expect(m.skills.magic).toBeGreaterThan(xp);
    // poção
    m.magic!.mana = 0;
    g.placeItem('mana_potion', 2, m.x + 1, m.y);
    run(g, 200);
    expect(m.magic!.mana).toBeGreaterThan(25);
  });

  it('mages de verdade: aparecem como candidatos, e salvar/carregar mantém magia, forma e efeitos', () => {
    const g = new Game(920);
    const m = mage(g, { archetype: 'shapeshifter' }, 7);
    m.form = { kind: 'boar', hp: 40, maxHp: 52, until: g.tick + 300 };
    addStatus(g, m, 'haste', 100, 1);
    const h = new Game(920, g.snapshot());
    const r = h.colonists[0];
    expect(r.magic?.archetype).toBe('shapeshifter');
    expect(r.magic?.spells.length).toBe(m.magic!.spells.length);
    expect(r.form?.kind).toBe('boar');
    expect(hasStatus(r, 'haste')).toBe(true);
    expect(ROLES).toContain('mage');
  });

  it('a mesa arcana existe, e as receitas de poção e cajados usam itens válidos', () => {
    expect(STRUCTS[S('arcane_table')].station).toBe(true);
    expect(STATION_IDS).toContain(S('arcane_table'));
    for (const id of ['mana_potion', 'oak_staff', 'crystal_staff', 'arcane_staff']) expect(RECIPES.some((r) => r.out[id])).toBe(true);
    expect(ITEMS.arcane_staff.focus!).toBeGreaterThan(ITEMS.crystal_staff.focus!);
    expect(ITEMS.crystal_staff.focus!).toBeGreaterThan(ITEMS.oak_staff.focus!);
  });
});

describe('criaturas invocadas ajudam na base', () => {
  const setup = (kind: 'skeleton' | 'wolf' | 'golem' = 'golem') => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const w = g.world;
    for (let dy = -10; dy <= 10; dy++) for (let dx = -14; dx <= 14; dx++) {
      const i = w.index(cx + dx, cy + dy);
      w.tiles[i] = Tile.Grass;
      w.trees[i] = 0;
      w.structure[i] = 0;
      w.anchor[i] = 0;
      w.crop[i] = 0;
    }
    g.enemies = g.enemies.filter((e) => e.cave);
    g.options.raids = 'off';
    for (const k of g.colonists) {
      k.x = k.fx = cx - 12;
      k.y = k.fy = cy - 9;
      for (const wt of Object.keys(k.work)) k.work[wt as keyof typeof k.work] = 0;
      k.equipCheck = Infinity;
      k.stashAt = Infinity;
    }
    const owner = g.colonists[0];
    const m = spawnMinion(g, owner, kind, cx - 11, cy - 9, 3000);
    return { g, cx, cy, owner, m };
  };

  it('levam itens soltos para a zona de estoque', () => {
    const { g, cx, cy, m } = setup();
    for (let k = 0; k < 4; k++) {
      const i = g.world.index(cx + 8 + (k % 2), cy + 4 + Math.floor(k / 2));
      g.world.zone[i] = 1;
    }
    g.refreshCache();
    g.placeItem('wood', 12, cx - 3, cy);
    run(g, 700);
    const inStock = [...g.items.entries()].filter(([i, it]) => g.world.zone[i] === 1 && it.type === 'wood').reduce((a, [, it]) => a + it.count, 0);
    expect(inStock).toBeGreaterThanOrEqual(12);
    expect(g.minions).toContain(m);
  });

  it('entregam material às obras', () => {
    const { g, cx, cy } = setup('skeleton');
    const bi = g.world.index(cx + 3, cy + 3);
    g.blueprints.set(bi, { kind: S('wall_wood'), work: 100, total: 100, need: { wood: 4 }, have: {}, incoming: {} } as never);
    g.refreshCache();
    g.placeItem('wood', 4, cx - 2, cy);
    run(g, 500);
    const bp = g.blueprints.get(bi);
    expect(!bp || (bp.have.wood ?? 0) >= 1 || (bp.incoming.wood ?? 0) >= 1).toBe(true);
  });

  it('largam tudo no chão e as marcas somem quando a criatura expira', () => {
    const { g, cx, cy, m } = setup();
    g.world.zone[g.world.index(cx + 8, cy + 4)] = 1;
    g.refreshCache();
    const stoneNow = (): number => [...g.items.values()].filter((it) => it.type === 'stone').reduce((a, it) => a + it.count, 0);
    const before = stoneNow();
    g.placeItem('stone', 6, cx - 4, cy);
    run(g, 40, undefined, 5);
    m.until = g.tick + 1;
    run(g, 5);
    expect(g.minions).not.toContain(m);
    expect([...g.claims.keys()].filter((k) => k.startsWith('item:') || k.startsWith('dest:'))).toHaveLength(0);
    expect(stoneNow()).toBe(before + 6);
  });

  it('param de trabalhar e seguem o dono quando há combate', () => {
    const { g, cx, cy, m, owner } = setup();
    g.placeItem('wood', 12, cx - 3, cy);
    g.world.zone[g.world.index(cx + 8, cy + 4)] = 1;
    g.refreshCache();
    run(g, 30);
    g.squad.drafted = true;
    run(g, 10);
    expect(m.job).toBeUndefined();
    expect(m.carry).toBeUndefined();
    void owner;
  });
});

describe('refeições', () => {
  const dining = (withFurniture: boolean) => {
    const g = new Game(920);
    g.options.raids = 'off';
    const { cx, cy } = center(g);
    const w = g.world;
    for (let dy = -8; dy <= 8; dy++) for (let dx = -12; dx <= 12; dx++) {
      const i = w.index(cx + dx, cy + dy);
      w.tiles[i] = Tile.Grass;
      w.trees[i] = 0;
      w.structure[i] = 0;
      w.anchor[i] = 0;
    }
    if (withFurniture) {
      w.structure[w.index(cx + 6, cy)] = S('table');
      w.structure[w.index(cx + 5, cy)] = S('chair');
      w.structure[w.index(cx + 7, cy)] = S('chair');
    }
    g.refreshCache();
    for (const c of g.colonists) {
      c.x = c.fx = cx - 6;
      c.y = c.fy = cy + 4;
      for (const wt of Object.keys(c.work)) c.work[wt as keyof typeof c.work] = 0;
      c.energy = 100;
      c.equipCheck = Infinity;
    }
    g.items.clear();
    g.placeItem('stew', 6, cx - 7, cy + 4);
    return { g, cx, cy };
  };

  it('com fome, o colono leva a comida e come sentado numa cadeira junto da mesa', () => {
    const { g, cx, cy } = dining(true);
    const c = g.colonists[0];
    c.hunger = 30;
    const seats = [g.world.index(cx + 5, cy), g.world.index(cx + 7, cy)];
    let sat = false;
    run(g, 400, () => {
      if (c.task?.kind === 'eat' && c.task.phase === 1 && c.task.stage === 'work' && seats.includes(g.world.index(c.x, c.y))) sat = true;
    }, 2);
    expect(sat).toBe(true);
    expect(c.hunger).toBeGreaterThan(70);
    expect(c.buffs.some((b) => b.label === 'Comeu sentado à mesa')).toBe(true);
  });

  it('sem móveis, come onde a comida está; com mesa na colônia e sozinho, fica "em pé"', () => {
    const { g } = dining(false);
    for (const k of g.colonists.slice(1)) k.x = k.fx = 3;
    const c = g.colonists[0];
    c.hunger = 30;
    run(g, 200);
    expect(c.hunger).toBeGreaterThan(60);
    expect(c.buffs.some((b) => b.label.startsWith('Comeu '))).toBe(false);
    const f = dining(true);
    for (const k of f.g.colonists.slice(1)) k.x = k.fx = 3;
    const d = f.g.colonists[0];
    d.hunger = 30;
    run(f.g, 400);
    expect(d.buffs.some((b) => b.label.startsWith('Comeu '))).toBe(true);
  });

  it('abortar no caminho devolve a comida ao chão', () => {
    const { g } = dining(true);
    const c = g.colonists[0];
    c.hunger = 30;
    run(g, 1);
    let guard = 0;
    while (!(c.task?.kind === 'eat' && c.task.phase === 1) && guard++ < 300) run(g, 1);
    expect(c.carrying).not.toBeNull();
    g.abortTask(c);
    expect(c.carrying).toBeNull();
    expect(g.countItem('stew')).toBe(6);
  });
});

describe('zona de estoque sobre baús', () => {
  const field = () => {
    const g = new Game(920);
    g.options.raids = 'off';
    const { cx, cy } = center(g);
    const w = g.world;
    for (let dy = -8; dy <= 8; dy++) for (let dx = -12; dx <= 12; dx++) {
      const i = w.index(cx + dx, cy + dy);
      w.tiles[i] = Tile.Grass;
      w.trees[i] = 0;
      w.structure[i] = 0;
      w.anchor[i] = 0;
      w.zone[i] = 0;
    }
    return { g, cx, cy };
  };

  it('pintar estoque por cima do baú vincula o baú e passa o filtro da zona', () => {
    const { g, cx, cy } = field();
    const chest = g.world.index(cx + 8, cy);
    g.world.structure[chest] = S('chest');
    g.refreshCache();
    expect(g.cache.store).not.toContain(chest);
    const n = g.paintZone('stock', 1, { x0: cx + 7, y0: cy - 1, x1: cx + 9, y1: cy + 1 });
    expect(n).toBe(9); // inclui o tile do baú
    expect(g.world.zone[chest]).toBe(1);
    expect(g.cache.store).toContain(chest);
    expect(g.chestPreset.get(chest)).toBe(1);
  });

  it('o baú sobre a zona vincula mesmo sem outros tiles livres e recebe itens', () => {
    const { g, cx, cy } = field();
    const chest = g.world.index(cx + 8, cy);
    g.world.structure[chest] = S('chest');
    g.paintZone('stock', 0, { x0: cx + 8, y0: cy, x1: cx + 8, y1: cy });
    expect(g.cache.store).toContain(chest);
    g.items.clear();
    g.placeItem('wood', 10, cx, cy);
    run(g, 800);
    expect((g.chests.get(chest) ?? []).reduce((a, it) => a + (it.type === 'wood' ? it.count : 0), 0)).toBeGreaterThan(0);
  });

  it('não pinta por cima de outras construções nem de baús pessoais', () => {
    const { g, cx, cy } = field();
    const wall = g.world.index(cx + 8, cy);
    g.world.structure[wall] = S('wall_wood');
    g.refreshCache();
    g.paintZone('stock', 0, { x0: cx + 8, y0: cy, x1: cx + 8, y1: cy });
    expect(g.world.zone[wall]).toBe(0);
  });

  it('organizar o baú junta pilhas e ordena', () => {
    const { g, cx, cy } = field();
    const chest = g.world.index(cx + 8, cy);
    g.world.structure[chest] = S('chest');
    g.refreshCache();
    g.chestAdd(chest, 'wood', 5);
    g.chests.get(chest)!.push({ type: 'bread', x: cx + 8, y: cy, count: 3 }, { type: 'wood', x: cx + 8, y: cy, count: 6 });
    g.sortChest(chest);
    const list = g.chests.get(chest)!;
    expect(list).toHaveLength(2);
    expect(list[0].type).toBe('bread');
    expect(list[1].count).toBe(11);
    const sum = g.storageSummary();
    expect(sum.capacity).toBe(sum.chests * 12);
  });
});

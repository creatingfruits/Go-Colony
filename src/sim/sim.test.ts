import { describe, expect, it } from 'vitest';
import { ITEMS, RECIPES, STATION_IDS, STATION_WORK, STRUCTS } from '../data/defs';
import { DAY_TICKS, Game, formatDate, hourOf } from './game';
import { damageColonist, damageStruct } from './combat';
import { commandOptions } from './commands';
import { efficiency } from './needs';
import { findPath } from './pathfinding';
import { generateWorld } from './world';

const center = (g: Game) => ({ cx: g.world.width >> 1, cy: g.world.height >> 1 });

function run(g: Game, ticks: number, each?: () => void, every = 25): void {
  for (let i = 0; i < ticks; i++) {
    g.step();
    if (each && i % every === 0) each();
  }
}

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
    expect(w.isWalkable(w.width >> 1, w.height >> 1)).toBe(true);
  });
});

describe('pathfinding', () => {
  it('encontra um caminho que só passa por tiles caminháveis', () => {
    const w = generateWorld(920);
    const cx = w.width >> 1;
    const cy = w.height >> 1;
    const path = findPath(w, cx, cy, cx + 4, cy + 3);
    expect(path).not.toBeNull();
    expect(path![path!.length - 1]).toBe(w.index(cx + 4, cy + 3));
    for (const i of path!) expect(w.isWalkable(i % w.width, Math.floor(i / w.width))).toBe(true);
  });

  it('retorna null para destino bloqueado', () => {
    const w = generateWorld(920);
    w.trees[w.index(10, 10)] = 1;
    expect(findPath(w, w.width >> 1, w.height >> 1, 10, 10)).toBeNull();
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
    expect(formatDate(2400 * 3 * 12)).toBe('01/921');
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
    run(g, DAY_TICKS * 6);
    expect(g.tick).toBe(DAY_TICKS * 6);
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
    run(g, 12000, () => {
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
    outer: for (let y = 5; y < w.height - 5; y++) {
      for (let x = 5; x < w.width - 5; x++) {
        const i = w.index(x, y);
        if (w.tiles[i] !== 3) continue;
        const { cx, cy } = center(g);
        if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oy]) => w.isWalkable(x + ox, y + oy) && findPath(w, cx, cy, x + ox, y + oy) !== null)) {
          water = i;
          break outer;
        }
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
    expect(w.trees[tree]).toBe(1);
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
    expect(w.trees[tree]).toBe(1);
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
  });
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
    run(g, DAY_TICKS * 0.9, () => {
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
    expect(c.hp).toBe(94);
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
    expect(g.enemies.length).toBe(0);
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
    const idx = [...g.items].find(([, it]) => it.type === 'coal')![0];
    expect(w.zone[idx]).not.toBe(1);
    g.command(g.colonists[0].id, { k: 'haul', idx });
    run(g, 800);
    const where = [...g.items].find(([, it]) => it.type === 'coal')!;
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
    run(g, 70);
    expect(Math.abs(c.x - tx) + Math.abs(c.y - cy)).toBeLessThanOrEqual(2);
  });

  it('manda o colono equipar um item específico', () => {
    const g = new Game(920);
    const c = g.colonists[0];
    for (const k of g.colonists) k.equipCheck = Infinity;
    g.placeItem('iron_helmet', 1, c.x + 2, c.y);
    const idx = [...g.items].find(([, it]) => it.type === 'iron_helmet')![0];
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
    const helmet = [...g.items].find(([, it]) => it.type === 'iron_helmet')![0];
    expect(labels(coffee).some((l) => l.startsWith('Usar'))).toBe(true);
    expect(labels(coffee)).toContain('Guardar no estoque');
    expect(labels(helmet).some((l) => l.startsWith('Equipar'))).toBe(true);

    // Obra que precisa de madeira: o item de madeira oferece "Levar para a obra".
    expect(g.placeBlueprint(S('bed_hay'), { x0: cx + 2, y0: cy - 1, x1: cx + 2, y1: cy - 1 }).placed).toBe(1);
    const wood = [...g.items].find(([, it]) => it.type === 'wood')![0];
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

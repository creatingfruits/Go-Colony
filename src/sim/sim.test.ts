import { describe, expect, it } from 'vitest';
import { Game, formatDate } from './game';
import { findPath } from './pathfinding';
import { generateWorld } from './world';

const center = (g: Game) => ({ cx: g.world.width >> 1, cy: g.world.height >> 1 });

function run(g: Game, ticks: number, each?: () => void): void {
  for (let i = 0; i < ticks; i++) {
    g.step();
    if (each && i % 25 === 0) each();
  }
}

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

describe('game', () => {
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
    expect(formatDate(1200 * 12)).toBe('01/921');
  });

  it('empilha itens até 20 e espalha o resto', () => {
    const g = new Game(1);
    const { cx, cy } = center(g);
    g.placeItem('wood', 45, cx, cy - 3);
    expect(g.countItem('wood')).toBe(45 + 30);
    for (const it of g.items.values()) expect(it.count).toBeLessThanOrEqual(20);
  });

  it('colonos cortam árvores marcadas e geram madeira', () => {
    const g = new Game(920);
    const w = g.world;
    const { cx, cy } = center(g);
    let tree = -1;
    for (let r = 7; r < 25 && tree < 0; r++) {
      for (let dy = -r; dy <= r && tree < 0; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const x = cx + dx;
          const y = cy + dy;
          if (!w.inBounds(x, y) || !w.trees[w.index(x, y)]) continue;
          const open = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oy]) => {
            const p = findPath(w, cx, cy, x + ox, y + oy);
            return p !== null;
          });
          if (open) {
            tree = w.index(x, y);
            break;
          }
        }
      }
    }
    expect(tree).toBeGreaterThan(-1);
    const before = g.countItem('wood');
    g.designate('chop', { x0: tree % w.width, y0: Math.floor(tree / w.width), x1: tree % w.width, y1: Math.floor(tree / w.width) });
    run(g, 2500);
    expect(w.trees[tree]).toBe(0);
    expect(g.countItem('wood')).toBeGreaterThan(before);
  });

  it('carrega itens soltos para a zona de estoque', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    g.paintZone('stock', 0, { x0: cx - 2, y0: cy - 5, x1: cx + 2, y1: cy - 4 });
    run(g, 2500);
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
    run(g, 6000, () => {
      let p = 0;
      for (let i = 0; i < g.world.crop.length; i++) if (g.world.crop[i] > 0) p++;
      planted = Math.max(planted, p);
      maxCarrot = Math.max(maxCarrot, g.countItem('carrot'));
    });
    expect(planted).toBeGreaterThan(0);
    expect(maxCarrot).toBeGreaterThan(0);
  });

  it('constrói só depois que os materiais são levados até a obra', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const stone = g.countItem('stone');
    const r = g.placeBlueprint(1, { x0: cx - 2, y0: cy + 3, x1: cx + 1, y1: cy + 3 });
    expect(r.placed).toBe(4);
    // Nada é gasto na hora: os colonos precisam carregar a pedra.
    expect(g.countItem('stone')).toBe(stone);
    run(g, 40);
    for (const bp of g.blueprints.values()) expect(bp.work).toBe(bp.total);
    run(g, 3000);
    expect(g.world.structure[g.world.index(cx - 2, cy + 3)]).toBe(1);
    expect(g.blueprints.size).toBe(0);
    expect(g.countItem('stone')).toBe(stone - 4);
  });

  it('colonos sem tarefa ajudam levando materiais para a obra', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    g.placeBlueprint(2, { x0: cx, y0: cy + 4, x1: cx + 1, y1: cy + 4 });
    const helpers = new Set<number>();
    for (let i = 0; i < 1500; i++) {
      g.step();
      for (const c of g.colonists) if (c.task?.kind === 'supply') helpers.add(c.id);
    }
    // Mais de um colono (além do construtor) contribuiu com o transporte.
    expect(helpers.size).toBeGreaterThanOrEqual(2);
    expect(g.world.structure[g.world.index(cx, cy + 4)]).toBe(2);
    expect(g.world.structure[g.world.index(cx + 1, cy + 4)]).toBe(2);
  });

  it('cancelar uma obra devolve os materiais já entregues', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const wood = g.countItem('wood');
    g.placeBlueprint(2, { x0: cx, y0: cy + 4, x1: cx, y1: cy + 4 });
    let delivered = false;
    for (let i = 0; i < 600 && !delivered; i++) {
      g.step();
      const bp = g.blueprints.get(g.world.index(cx, cy + 4));
      delivered = !!bp && (bp.have.wood ?? 0) > 0;
    }
    expect(delivered).toBe(true);
    g.cancelBlueprint(g.world.index(cx, cy + 4));
    run(g, 200);
    expect(g.blueprints.size).toBe(0);
    expect(g.countItem('wood')).toBe(wood);
  });

  it('demolir uma estrutura devolve o custo', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    g.placeBlueprint(1, { x0: cx, y0: cy + 4, x1: cx, y1: cy + 4 });
    run(g, 2500);
    const i = g.world.index(cx, cy + 4);
    expect(g.world.structure[i]).toBe(1);
    const stone = g.countItem('stone');
    expect(g.demolish(i)).toBe(true);
    expect(g.world.structure[i]).toBe(0);
    expect(g.countItem('stone')).toBe(stone + 1);
  });

  it('nunca dois colonos miram a mesma árvore ou obra ao mesmo tempo', () => {
    const g = new Game(920);
    const w = g.world;
    const { cx, cy } = center(g);
    // Mais colonos para forçar disputas.
    g.paintZone('stock', 0, { x0: cx - 4, y0: cy - 8, x1: cx + 4, y1: cy - 6 });
    g.designate('chop', { x0: cx - 30, y0: cy - 30, x1: cx + 30, y1: cy + 30 });
    g.placeBlueprint(1, { x0: cx - 3, y0: cy + 5, x1: cx + 3, y1: cy + 5 });
    for (let i = 0; i < 3000; i++) {
      g.step();
      const seen = new Map<string, number>();
      for (const c of g.colonists) {
        const t = c.task;
        if (!t || !['chop', 'mine', 'build', 'sow', 'harvest', 'smelt'].includes(t.kind)) continue;
        const key = `${t.kind}:${w.index(t.tx, t.ty)}`;
        expect(seen.has(key), `${key} duplicado no tick ${g.tick}`).toBe(false);
        seen.set(key, c.id);
      }
    }
  });

  it('colonos ganham experiência e sobem de nível', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    const total = () => g.colonists.reduce((s, c) => s + c.skills.build + c.skills.carry, 0);
    const before = total();
    g.placeBlueprint(1, { x0: cx - 3, y0: cy + 5, x1: cx + 3, y1: cy + 5 });
    run(g, 4000);
    expect(total()).toBeGreaterThan(before + 50);
  });

  it('colonos ociosos conversam e ficam mais felizes', () => {
    const g = new Game(920);
    let chatted = false;
    run(g, 6000, () => {
      if (g.colonists.some((c) => c.task?.kind === 'chat')) chatted = true;
    });
    expect(chatted).toBe(true);
    expect(g.colonists.some((c) => c.lastChat > 0)).toBe(true);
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

  it('colonos dormem à noite', () => {
    const g = new Game(920);
    for (const c of g.colonists) c.energy = 70;
    let slept = false;
    run(g, 700, () => {
      if (g.colonists.some((c) => c.sleeping)) slept = true;
    });
    expect(slept).toBe(true);
  });

  it('emite efeitos visuais ao cortar e a árvore racha aos poucos', () => {
    const g = new Game(920);
    const w = g.world;
    const { cx, cy } = center(g);
    let tree = -1;
    for (let r = 7; r < 25 && tree < 0; r++) {
      for (let dy = -r; dy <= r && tree < 0; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const x = cx + dx;
          const y = cy + dy;
          if (!w.inBounds(x, y) || !w.trees[w.index(x, y)]) continue;
          if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oy]) => findPath(w, cx, cy, x + ox, y + oy) !== null)) {
            tree = w.index(x, y);
            break;
          }
        }
      }
    }
    g.designate('chop', { x0: tree % w.width, y0: Math.floor(tree / w.width), x1: tree % w.width, y1: Math.floor(tree / w.width) });
    const kinds = new Set<string>();
    let maxProgress = 0;
    for (let i = 0; i < 2500 && w.trees[tree]; i++) {
      g.step();
      for (const e of g.fx) kinds.add(e.k);
      g.fx.length = 0;
      maxProgress = Math.max(maxProgress, g.workDone.get(tree) ?? 0);
    }
    expect(maxProgress).toBeGreaterThan(10);
    expect(kinds.has('hit')).toBe(true);
    expect(kinds.has('break')).toBe(true);
    expect(kinds.has('gain')).toBe(true);
  });

  it('colonos com fome comem', () => {
    const g = new Game(920);
    g.colonists[0].hunger = 20;
    run(g, 400);
    expect(g.colonists[0].hunger).toBeGreaterThan(20);
  });

  it('colonos lutam contra invasores próximos', () => {
    const g = new Game(920);
    const c = g.colonists[0];
    g.spawnEnemy(c.x + 1, c.y);
    run(g, 300);
    expect(g.stats.kills).toBeGreaterThanOrEqual(1);
  });

  it('cumpre a missão ao reunir lingotes', () => {
    const g = new Game(920);
    const { cx, cy } = center(g);
    g.placeItem('ingot', 20, cx, cy + 4);
    run(g, 25);
    expect(g.mission.level).toBe(1);
    expect(g.countItem('ingot')).toBe(0);
  });

  it('cadeia completa: minera minério, funde e entrega lingotes', () => {
    const g = new Game(920);
    const w = g.world;
    const { cx, cy } = center(g);
    // Pedra com minério mais próxima que tenha vizinho alcançável.
    let best: { x: number; y: number; d: number } | null = null;
    for (let i = 0; i < w.ore.length; i++) {
      if (!w.ore[i]) continue;
      const x = i % w.width;
      const y = Math.floor(i / w.width);
      const d = Math.abs(x - cx) + Math.abs(y - cy);
      if (best && d >= best.d) continue;
      const reachable = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oy]) => findPath(w, cx, cy, x + ox, y + oy) !== null);
      if (reachable) best = { x, y, d };
    }
    expect(best).not.toBeNull();
    g.paintZone('stock', 0, { x0: cx - 4, y0: cy - 6, x1: cx + 4, y1: cy - 4 });
    expect(g.placeBlueprint(3, { x0: cx, y0: cy + 3, x1: cx, y1: cy + 3 }).placed).toBe(1);
    g.designate('mine', { x0: best!.x - 1, y0: best!.y - 1, x1: best!.x + 1, y1: best!.y + 1 });
    let ingots = 0;
    run(g, 20000, () => {
      ingots = Math.max(ingots, g.countItem('ingot') + g.mission.level * 20);
    });
    expect(w.structure[w.index(cx, cy + 3)]).toBe(3);
    expect(ingots).toBeGreaterThan(0);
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
    run(g, 1500);
    expect(g.enemies.length).toBe(0);
    expect(g.stats.kills).toBe(3);
    expect(g.colonists.length).toBeGreaterThan(0);
  });

  it('save/load preserva o estado', () => {
    const g = new Game(3);
    run(g, 300);
    const s = g.snapshot();
    const g2 = new Game(3, s);
    expect(g2.tick).toBe(g.tick);
    expect(Array.from(g2.world.tiles)).toEqual(Array.from(g.world.tiles));
    expect(g2.colonists.map((c) => c.name)).toEqual(g.colonists.map((c) => c.name));
    expect(g2.countItem('wood')).toBe(g.countItem('wood'));
    run(g2, 300);
    for (const c of g2.colonists) expect(g2.world.isWalkable(c.x, c.y)).toBe(true);
  });

  it('simula um ano inteiro sem quebrar (com ataques)', () => {
    const g = new Game(920);
    run(g, 14400);
    expect(g.tick).toBe(14400);
    for (const c of g.colonists) expect(g.world.isWalkable(c.x, c.y)).toBe(true);
  });
});

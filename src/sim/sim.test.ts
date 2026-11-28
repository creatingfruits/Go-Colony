import { describe, expect, it } from 'vitest';
import { Game, formatDate } from './game';
import { findPath } from './pathfinding';
import { generateWorld } from './world';

describe('world', () => {
  it('é determinístico para a mesma seed', () => {
    const a = generateWorld(42);
    const b = generateWorld(42);
    expect(Array.from(a.tiles)).toEqual(Array.from(b.tiles));
    expect(Array.from(a.trees)).toEqual(Array.from(b.trees));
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
    for (let i = 0; i < 600; i++) {
      a.step();
      b.step();
    }
    expect(a.colonists.map((c) => [c.x, c.y])).toEqual(b.colonists.map((c) => [c.x, c.y]));
  });

  it('colonos se movem e nunca pisam em tiles bloqueados', () => {
    const g = new Game(920);
    const start = g.colonists.map((c) => `${c.x},${c.y}`);
    for (let i = 0; i < 1000; i++) {
      g.step();
      for (const c of g.colonists) expect(g.world.isWalkable(c.x, c.y)).toBe(true);
    }
    expect(g.colonists.map((c) => `${c.x},${c.y}`)).not.toEqual(start);
  });

  it('formata a data como mês/ano', () => {
    expect(formatDate(0)).toBe('01/920');
    expect(formatDate(1200 * 12)).toBe('01/921');
  });
});

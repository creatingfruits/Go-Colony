import { describe, expect, it } from 'vitest';
import { Game, sanitizeOptions } from './game';

describe('opções de jogabilidade', () => {
  it('saneia valores inválidos e saves antigos', () => {
    const o = sanitizeOptions({ raids: 'xx' as never, needs: 99, crops: -1, maxColonists: 1000 });
    expect(o.raids).toBe('normal');
    expect(o.needs).toBe(2);
    expect(o.crops).toBe(0.5);
    expect(o.maxColonists).toBe(30);
    expect(sanitizeOptions(undefined).autoDraft).toBe(true);
  });

  it('persiste no snapshot e carrega saves sem o campo', () => {
    const g = new Game(7);
    g.options.raids = 'off';
    g.options.maxColonists = 20;
    const snap = g.snapshot();
    const g2 = new Game(7, snap);
    expect(g2.options.raids).toBe('off');
    expect(g2.options.maxColonists).toBe(20);
    const old = { ...snap, options: undefined };
    const g3 = new Game(7, old);
    expect(g3.options.raids).toBe('normal');
  });

  it('invasões desligadas não geram ataque nem aviso', () => {
    const g = new Game(3);
    g.options.raids = 'off';
    g.nextRaid = 100;
    for (let i = 0; i < 400; i++) g.step();
    expect(g.raid).toBeNull();
    expect(g.enemies.filter((e) => !e.cave).length).toBe(0);
  });

  it('fome mais lenta com needs menor', () => {
    const a = new Game(5);
    const b = new Game(5);
    b.options.needs = 0.25;
    for (let i = 0; i < 300; i++) {
      a.step();
      b.step();
    }
    expect(b.colonists[0].hunger).toBeGreaterThan(a.colonists[0].hunger);
  });
});

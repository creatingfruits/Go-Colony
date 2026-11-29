import { describe as suite, expect, it } from 'vitest';
import { Game } from '../sim/game';
import { describe } from './inspect';

suite('inspeção', () => {
  it('nenhum tile do mapa gera texto "undefined"', () => {
    const g = new Game(920);
    g.step();
    const seen = new Set<string>();
    for (let i = 0; i < g.world.width * g.world.height; i += 3) {
      const card = describe(g, { type: 'tile', idx: i });
      expect(card).not.toBeNull();
      const text = [card!.title, card!.icon, ...card!.lines.flat(), ...card!.actions.map((a) => a.label)].join('|');
      expect(text).not.toContain('undefined');
      seen.add(card!.title);
    }
    expect(seen.size).toBeGreaterThan(4);
  });
});

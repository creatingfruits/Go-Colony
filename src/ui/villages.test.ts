import { describe, expect, it, vi } from 'vitest';

// Ícones e a imagem do mapa usam canvas (DOM); aqui basta um endereço qualquer.
vi.mock('./icons', () => ({ itemIcon: () => 'i.png', structIcon: () => 's.png', floorIcon: () => 'f.png', heldIcon: () => 'h.png' }));

import { Game } from '../sim/game';
import { sendLetter } from '../sim/events';
import { economyHtml, lettersHtml, sendPickHtml, villageHtml } from './villages';

describe('interface das aldeias', () => {
  it('ficha da aldeia mostra diplomacia, comércio e peculiaridades; desconhecida não revela nada', () => {
    const g = new Game(920);
    const v = g.villages[0];
    expect(villageHtml(g, v.id)).toContain('desconhecida');
    v.discovered = true;
    const html = villageHtml(g, v.id);
    expect(html).toContain(v.name);
    expect(html).toContain('Diplomacia');
    expect(html).toContain('Peculiaridades');
    expect(html).toContain('Comprar');
    expect(html).toContain('Expedição militar');
    expect(sendPickHtml(g, v.id)).toContain(g.colonists[0].name);
  });

  it('cartas e economia', () => {
    const g = new Game(920);
    const v = g.villages[0];
    v.discovered = true;
    sendLetter(g, v, 'ultimatum', { amount: 120, instant: true });
    const html = lettersHtml(g);
    expect(html).toContain('ULTIMATO');
    expect(html).toContain('Pagar 120');
    expect(economyHtml(g)).toContain('Moedas');
  });
});

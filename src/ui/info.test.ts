import { describe, expect, it, vi } from 'vitest';

// Os ícones usam canvas (DOM); nos testes basta um endereço qualquer.
vi.mock('./icons', () => ({ itemIcon: () => 'i.png', structIcon: () => 's.png', floorIcon: () => 'f.png', heldIcon: () => 'h.png' }));
import { ITEMS } from '../data/defs';
import { FLOORS, STRUCTS } from '../data/structs';
import { infoHtml } from './info';

describe('painel ℹ️', () => {
  it('descreve todos os itens (o que faz, como conseguir)', () => {
    for (const t of Object.keys(ITEMS)) {
      const html = infoHtml(`item:${t}`);
      expect(html).toContain(ITEMS[t].name);
      expect(html).toContain('Como conseguir');
    }
  });

  it('descreve todas as construções e bancadas, com receitas', () => {
    for (const s of Object.values(STRUCTS)) expect(infoHtml(`struct:${s.id}`)).toContain(s.name);
    for (const f of Object.values(FLOORS)) expect(infoHtml(`floor:${f.id}`)).toContain(f.name);
    expect(infoHtml('struct:44')).toContain('Receitas');
    expect(infoHtml('struct:44')).toContain('Espada de ferro');
  });

  it('mostra de onde vem e para que serve um recurso', () => {
    const wood = infoHtml('item:wood');
    expect(wood).toContain('Cortar');
    expect(wood).toContain('Para que serve');
    expect(infoHtml('item:potato')).toContain('Fazenda');
  });

  it('referência inválida não quebra', () => {
    expect(infoHtml('nada:1')).toContain('Sem informação');
  });
});

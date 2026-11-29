import { CROPS, buildable } from '../data/defs';
import type { Selection } from '../render/renderer';
import { STOCK_PRESETS } from '../sim/storage';
import { isPlantingSeason, type Game, type Rect } from '../sim/game';

export type { Selection };

export type Tool =
  | { kind: 'chop' | 'mine' | 'fish' | 'hunt' | 'cancel' | 'rally' | 'patrol' | 'demolish' }
  | { kind: 'zone'; what: 'stock' | 'farm' | 'forest' | 'erase'; crop: number }
  | { kind: 'build'; struct: number; rot?: number };

/** Estado de interface compartilhado entre input, HUD e renderer. */
export const ui = {
  tool: null as Tool | null,
  drag: null as Rect | null,
  sel: null as Selection | null,
  /** Colono que receberá a próxima ordem tocada no mapa. */
  commandFor: null as number | null,
};

export function sameTool(a: Tool | null, b: Tool): boolean {
  if (!a || a.kind !== b.kind) return false;
  if (a.kind === 'zone' && b.kind === 'zone') return a.what === b.what && (a.what === 'erase' || a.what === 'forest' || a.crop === b.crop);
  if (a.kind === 'build' && b.kind === 'build') return a.struct === b.struct;
  return true;
}

export function toolLabel(t: Tool): string {
  switch (t.kind) {
    case 'chop':
      return 'Cortar árvores';
    case 'mine':
      return 'Minerar pedra';
    case 'fish':
      return 'Pescar na água';
    case 'hunt':
      return 'Caçar animais';
    case 'demolish':
      return 'Demolir estruturas';
    case 'cancel':
      return 'Cancelar ordens e projetos';
    case 'rally':
      return 'Ponto de encontro';
    case 'patrol':
      return 'Pontos da ronda';
    case 'build':
      return `Construir: ${buildable(t.struct).name}`;
    case 'zone':
      if (t.what === 'stock') return t.crop ? `Estoque: ${STOCK_PRESETS[t.crop]?.name}` : 'Zona de estoque';
      if (t.what === 'forest') return 'Zona de floresta';
      if (t.what === 'farm') return `Fazenda: ${CROPS[t.crop].name}`;
      return 'Apagar zona';
  }
}

/** Aplica a ferramenta ao retângulo e devolve uma mensagem para o jogador. */
export function applyTool(game: Game, tool: Tool, rect: Rect): string {
  switch (tool.kind) {
    case 'chop': {
      const n = game.designate('chop', rect);
      return n ? `${n} árvore(s) marcada(s)` : 'Nenhuma árvore na área';
    }
    case 'mine': {
      const n = game.designate('mine', rect);
      return n ? `${n} bloco(s) de pedra marcado(s)` : 'Nenhuma pedra na área';
    }
    case 'fish': {
      const n = game.designate('fish', rect);
      return n ? `${n} ponto(s) de pesca marcado(s)` : 'Marque água com margem acessível';
    }
    case 'demolish': {
      const n = game.demolishRect(rect);
      return n ? `${n} peça(s) demolida(s). Materiais devolvidos.` : 'Nada para demolir na área';
    }
    case 'hunt': {
      const n = game.hunt(rect, true);
      return n ? `${n} animal(is) marcado(s) para caça` : 'Nenhum animal na área';
    }
    case 'cancel': {
      const n = game.designate('cancel', rect) + game.hunt(rect, false);
      return n ? `${n} ordem(ns) cancelada(s)` : 'Nada para cancelar';
    }
    case 'rally':
      game.setRally(rect.x1, rect.y1);
      if (!game.squad.rally) return 'Ponto de encontro removido';
      return game.squad.drafted ? 'Esquadrão a caminho do ponto' : 'Ponto marcado. Ative o alerta para os soldados irem.';
    case 'patrol': {
      const added = game.togglePatrolPoint(rect.x1, rect.y1);
      return added ? `Ponto ${game.squad.patrol.length} da ronda marcado` : 'Ponto da ronda removido (ou local inválido)';
    }
    case 'build': {
      const r = game.placeBlueprint(tool.struct, rect, tool.rot ?? 0);
      if (r.reason) return r.reason;
      if (r.lacking) return r.placed ? `Faltam materiais (${r.placed} projeto(s) criado(s))` : 'Faltam materiais';
      return r.placed ? `${r.placed} projeto(s) criado(s)` : 'Local inválido';
    }
    case 'zone': {
      const n = game.paintZone(tool.what, tool.crop, rect);
      if (tool.what === 'farm' && n && !isPlantingSeason(game.tick)) {
        return 'Fazenda criada, mas só se planta na primavera e no verão';
      }
      return n ? `${n} tile(s) alterado(s)` : 'Nada alterado';
    }
  }
}

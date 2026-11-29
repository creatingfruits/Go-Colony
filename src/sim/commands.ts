import { CROPS, ITEMS, STRUCTS, buildable, isGear } from '../data/defs';
import { POI_INFO, poiById } from './poi';
import { FLOOR_BASE } from '../data/structs';
import { startCraftAt } from './craft';
import type { Game } from './game';
import type { Colonist, Command } from './types';
import { findPath } from './pathfinding';
import { Tile } from './world';

export interface CommandOption {
  label: string;
  cmd: Command;
}

const hasDeficit = (g: Game, bp: number): boolean => {
  const b = g.blueprints.get(bp);
  return !!b && Object.keys(b.need).some((t) => (b.need[t] ?? 0) - (b.have[t] ?? 0) - (b.incoming[t] ?? 0) > 0);
};

/** O que o jogador pode mandar este colono fazer com o que está no tile `idx`. */
export function commandOptions(g: Game, c: Colonist, idx: number): CommandOption[] {
  void c;
  const w = g.world;
  const x = idx % w.width;
  const y = Math.floor(idx / w.width);
  const out: CommandOption[] = [];
  if (g.villageAt[idx] >= 100) {
    // Pontos de interesse: dá para mandar um colono explorar (efeito acontece ao chegar perto do centro).
    const poi = poiById(g, g.villageAt[idx]);
    if (poi?.discovered) out.push({ label: `Explorar: ${POI_INFO[poi.kind].name}`, cmd: { k: 'move', x: poi.x, y: poi.y + 1 } });
    return out;
  }
  if (g.villageAt[idx] !== 0) return out; // nada de aldeias se comanda (camas, bancadas, baús, lavouras)
  const item = g.items.get(idx);

  if (item) {
    const d = ITEMS[item.type];
    if (d.food || d.energy || d.heal) out.push({ label: `Usar: ${d.name}`, cmd: { k: 'use', idx } });
    if (isGear(item.type)) out.push({ label: `Equipar: ${d.name}`, cmd: { k: 'equip', idx } });
    if (w.zone[idx] !== 1 && g.cache.stock.length > 0) out.push({ label: 'Guardar no estoque', cmd: { k: 'haul', idx } });
    let n = 0;
    for (const [bi, b] of g.blueprints) {
      if (n >= 3) break;
      if ((b.need[item.type] ?? 0) - (b.have[item.type] ?? 0) - (b.incoming[item.type] ?? 0) > 0) {
        const bx = bi % w.width;
        const by = Math.floor(bi / w.width);
        out.push({ label: `Levar para a obra: ${buildable(b.kind).name} (${bx}, ${by})`, cmd: { k: 'supply', bp: bi } });
        n++;
      }
    }
  }

  const bp = g.blueprints.get(idx);
  if (bp) {
    if (Object.keys(bp.need).every((t) => (bp.have[t] ?? 0) >= (bp.need[t] ?? 0))) {
      out.push({ label: 'Construir', cmd: { k: 'tile', job: 'build', idx } });
    }
    if (hasDeficit(g, idx)) out.push({ label: 'Levar materiais para a obra', cmd: { k: 'supply', bp: idx } });
  }

  const s = w.structure[idx];
  if (s && STRUCTS[s].station) out.push({ label: 'Trabalhar nesta bancada', cmd: { k: 'craft', station: idx } });
  if (s && STRUCTS[s].comfort) out.push({ label: 'Dormir aqui', cmd: { k: 'sleep', idx } });

  if (w.trees[idx]) out.push({ label: 'Cortar esta árvore', cmd: { k: 'tile', job: 'chop', idx } });
  if (w.tiles[idx] === Tile.Stone) out.push({ label: 'Minerar esta pedra', cmd: { k: 'tile', job: 'mine', idx } });
  if (w.tiles[idx] === Tile.Water) out.push({ label: 'Pescar aqui', cmd: { k: 'tile', job: 'fish', idx } });
  if (w.crop[idx] > 0 && w.growth[idx] >= CROPS[w.crop[idx]].grow) out.push({ label: 'Colher', cmd: { k: 'tile', job: 'harvest', idx } });
  if (w.zone[idx] === 2 && w.crop[idx] === 0 && w.zoneCrop[idx] > 0) out.push({ label: 'Plantar', cmd: { k: 'tile', job: 'sow', idx } });
  if (w.isWalkable(x, y)) out.push({ label: 'Ir até aqui', cmd: { k: 'move', x, y } });
  return out;
}

/** Dá uma ordem ao colono: substitui a fila atual, ou entra no fim da fila. */
export function issueCommand(g: Game, c: Colonist, cmd: Command, append = false): void {
  if (!append) {
    c.cmds = [cmd];
    if (c.task && c.task.kind !== 'sleep') g.abortTask(c);
  } else {
    c.cmds.push(cmd);
  }
  c.idle = 0;
  g.say(c, '👍', 30);
}

type Start = 'started' | 'done' | 'fail';

function start(g: Game, c: Colonist, cmd: Command): Start {
  const w = g.world;
  const target = 'idx' in cmd ? cmd.idx : 'station' in cmd ? cmd.station : -1;
  if (target >= 0 && g.villageAt[target] !== 0) return 'fail';
  switch (cmd.k) {
    case 'move': {
      if (c.x === cmd.x && c.y === cmd.y) return 'done';
      const path = findPath(w, c.x, c.y, cmd.x, cmd.y);
      if (!path) return 'fail';
      g.begin(c, 'move', { tx: cmd.x, ty: cmd.y, sx: cmd.x, sy: cmd.y }, path, 1);
      return 'started';
    }
    case 'tile': {
      const { job, idx } = cmd;
      const owner = g.claims.get(`${job}:${idx}`);
      if (owner !== undefined && owner !== c.id) return 'fail';
      if (job === 'chop') {
        if (!w.trees[idx]) return 'done';
        w.designation[idx] = 1;
      } else if (job === 'mine') {
        if (w.tiles[idx] !== Tile.Stone) return 'done';
        w.designation[idx] = 2;
      } else if (job === 'fish') {
        if (w.tiles[idx] !== Tile.Water) return 'fail';
        w.designation[idx] = 3;
      } else if (job === 'sow' && (w.zone[idx] !== 2 || w.crop[idx] !== 0)) {
        return 'done';
      } else if (job === 'harvest' && w.crop[idx] === 0) {
        return 'done';
      } else if (job === 'build' && !g.blueprints.has(idx)) {
        return 'done';
      }
      g.refreshCache();
      const adjacent = job === 'chop' || job === 'mine' || job === 'fish' || job === 'build';
      return g.startTile(c, job, idx, adjacent) ? 'started' : 'fail';
    }
    case 'haul': {
      const it = g.items.get(cmd.idx);
      if (!it) return 'done';
      const dest = cmd.dest ?? g.findStockDest(it.type, it.x, it.y);
      if (dest < 0) return 'fail';
      return g.startHaul(c, cmd.idx, dest) ? 'started' : 'fail';
    }
    case 'supply':
      if (!hasDeficit(g, cmd.bp)) return 'done';
      return g.startSupply(c, cmd.bp) ? 'started' : 'fail';
    case 'craft':
      return startCraftAt(g, c, cmd.station) ? 'started' : 'fail';
    case 'equip':
      return g.items.has(cmd.idx) ? (g.startEquip(c, cmd.idx) ? 'started' : 'fail') : 'done';
    case 'use':
      return g.items.has(cmd.idx) ? (g.startConsume(c, cmd.idx) ? 'started' : 'fail') : 'done';
    case 'sleep':
      if (c.energy >= 100) return 'done';
      return g.startSleep(c, 9999, cmd.idx) ? 'started' : 'fail';
  }
}

/** Executa a próxima ordem da fila. Retorna true se uma tarefa foi iniciada. */
export function runCommand(g: Game, c: Colonist): boolean {
  while (c.cmds.length > 0) {
    const cmd = c.cmds[0];
    const r = start(g, c, cmd);
    if (r === 'started') {
      if (c.task) c.task.manual = true;
      // "Levar materiais" continua na fila até a obra receber tudo.
      if (cmd.k !== 'supply') c.cmds.shift();
      return true;
    }
    c.cmds.shift();
    if (r === 'fail') {
      g.say(c, '❓', 50);
      g.log(`${c.name} não conseguiu cumprir a ordem.`, 'info');
    }
  }
  return false;
}

export const isFloorKind = (k: number): boolean => k >= FLOOR_BASE;

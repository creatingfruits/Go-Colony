import { CULTURES, type Culture } from '../data/villages';
import { DAY_TICKS } from './common';
import { raidAnchor, spawnEnemy } from './combat';
import type { Game } from './game';
import { sendLetter } from './events';
import type { EnemyKind } from './types';
import { villageLevel, type Village } from './village';

/** Tempo do cerco antes do ataque (o exército espera em formação e exige um tributo). */
export const SIEGE_TICKS = 3600;

/** Composição dos exércitos de cada cultura: [saqueador, arqueiro, bruto]. */
const MIX: Record<Culture, [number, number, number]> = {
  military: [0.4, 0.2, 0.4],
  trade: [0.6, 0.3, 0.1],
  farming: [0.8, 0.2, 0],
  arcane: [0.35, 0.5, 0.15],
  mining: [0.3, 0.2, 0.5],
  hunters: [0.3, 0.5, 0.2],
};

/** Valor do tributo que a aldeia exige para recolher o exército. */
export const tributeFor = (v: Village, size: number): number => Math.round(40 + size * 9 + v.tier * 20);

/** De que lado da colônia fica a aldeia. */
function sideOf(g: Game, v: Village): 0 | 1 | 2 | 3 {
  const dx = v.x - g.colony.x;
  const dy = v.y - g.colony.y;
  return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 0 : 1) : dy < 0 ? 2 : 3;
}

/** A aldeia cerca a colônia: o exército se posta em arco, fora do território, e envia um ultimato. */
export function startVillageSiege(g: Game, v: Village, power: number): void {
  const def = CULTURES[v.culture];
  // Cercos começam leves e crescem com o tempo (o jogador precisa de uns dias para se preparar).
  const ramp = Math.max(0.5, Math.min(1, 0.55 + (g.tick / DAY_TICKS - 10) / 25));
  const intel = g.tick - v.lastScout < DAY_TICKS * 2 ? 1.12 : 1;
  const n = Math.max(3, Math.min(20, Math.round(v.guards * 0.55 * power * ramp * intel + (v.tier >= 2 ? 1 : 0))));
  const side = sideOf(g, v);
  const anchor = raidAnchor(g, side, Math.round(g.colony.r + 22));
  const scale = 1 + v.tier * 0.22 + villageLevel(v) * 0.04;
  const w = g.world;
  const at = g.tick + SIEGE_TICKS;
  let spawned = 0;
  for (let tries = 0; tries < 400 && spawned < n; tries++) {
    const lat = g.vrng.int(25) - 12;
    const depth = g.vrng.int(7) - 3;
    const x = anchor.x + (side < 2 ? depth : lat);
    const y = anchor.y + (side < 2 ? lat : depth);
    if (!w.isWalkable(x, y) || g.villageAt[w.index(x, y)] !== 0 || g.enemies.some((e) => e.x === x && e.y === y)) continue;
    const r = g.vrng.next();
    const kind: EnemyKind = r < MIX[v.culture][0] ? 'raider' : r < MIX[v.culture][0] + MIX[v.culture][1] ? 'archer' : 'brute';
    const e = spawnEnemy(g, x, y, kind, scale);
    e.village = v.id;
    e.hold = { x, y, until: at };
    spawned++;
  }
  if (spawned === 0) {
    // Terreno ruim: tenta de novo mais tarde.
    g.grudges.push({ village: v.id, at: g.tick + 600, power });
    return;
  }
  g.raid = { phase: 'warning', side, size: spawned, at, village: v.id };
  v.lastRaid = g.tick;
  const dir = ['oeste', 'leste', 'norte', 'sul'][side];
  g.alert('warn', `${def.icon} O exército de ${v.name} cercou a colônia pelo ${dir}! Leia o ultimato.`);
  g.log(`⚔️ O exército de ${v.name} (${spawned} soldados) cercou a colônia pelo ${dir} e exige um tributo.`, 'bad');
  sendLetter(g, v, 'ultimatum', { amount: tributeFor(v, spawned), expires: at, instant: true });
}

/** Recolhe o exército (tributo pago ou paz). */
export function standDownSiege(g: Game, v: Village): void {
  g.enemies = g.enemies.filter((e) => e.village !== v.id || !!e.cave);
  if (g.raid?.village === v.id) g.raid = null;
  g.nextRaid = Math.max(g.nextRaid, g.tick + 3600 + 600);
  g.alert('clear', `${v.name} recolheu o exército.`);
}

/** Passo do ciclo de uma invasão de aldeia: cerco → ataque → fim. */
export function villageRaidStep(g: Game, surfaceFoes: number): void {
  const r = g.raid!;
  const v = g.villages[(r.village ?? 1) - 1];
  if (!v) {
    g.raid = null;
    return;
  }
  if (r.phase === 'warning') {
    if (g.tick < r.at) return;
    // Sem resposta: o exército avança.
    for (const e of g.enemies) if (e.village === v.id) e.hold = undefined;
    g.raid = { phase: 'active', side: r.side, size: r.size, at: g.tick, village: v.id };
    g.alert('raid', `ATAQUE de ${v.name}! ${r.size} soldados avançam.`);
    g.log(`⚔️ ${v.name} atacou a colônia!`, 'bad');
    for (const l of g.letters) if (l.kind === 'ultimatum' && l.village === v.id && !l.resolved) l.resolved = true;
    g.beginAssault();
    return;
  }
  if (r.phase === 'active' && surfaceFoes === 0) {
    g.raid = null;
    g.alert('clear', `Ataque de ${v.name} repelido!`);
    v.guards = Math.max(1, v.guards - Math.round(r.size * 0.5));
    v.pop = Math.max(4, v.pop - Math.round(r.size * 0.2));
    // Quem perde um ataque pensa duas vezes: a relação melhora um pouco com o respeito.
    v.relation = Math.min(100, v.relation + 4);
    g.nextRaid = Math.max(g.nextRaid, g.tick + DAY_TICKS);
    if (g.autoDrafted) {
      g.autoDrafted = false;
      g.squad.drafted = false;
      g.squad.version++;
    }
    if (v.war && g.vrng.next() < 0.5) g.scheduleVillageRaid(v, 0.8);
  }
}

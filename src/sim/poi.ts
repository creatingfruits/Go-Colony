import { DAY_TICKS } from './common';
import { spawnEnemy } from './combat';
import type { Game } from './game';
import { addStatus } from './magic';
import { FLOOR_ID, STRUCT_ID } from './village';
import { SURFACE_H, SURFACE_W, Tile } from './world';
import type { Colonist } from './types';

/**
 * Pontos de interesse: lugares espalhados pelo mapa para descobrir explorando. Cada um tem uma
 * história e um efeito único (bênçãos, saques, emboscadas, pistas, viajantes perdidos, bandidos...).
 */

export type PoiKind = 'shrine' | 'spring' | 'ruins' | 'hermit' | 'camp' | 'caravan' | 'bandits' | 'stones' | 'tree' | 'traveler';

export interface Poi {
  /** 1..N; o dono dos tiles é 100 + id (em `villageAt`). */
  id: number;
  kind: PoiKind;
  x: number;
  y: number;
  discovered: boolean;
  /** Uso único já aproveitado / covil já limpo. */
  done: boolean;
  /** Só pode ser usado de novo depois deste tick (locais reutilizáveis). */
  cooldown: number;
  /** Covil de bandidos: já foi provocado (alguém chegou perto) e se os bandidos já foram criados. */
  provoked?: boolean;
  spawned?: boolean;
}

export const POI_INFO: Record<PoiKind, { name: string; icon: string; intro: string }> = {
  shrine: { name: 'Santuário antigo', icon: '🕯️', intro: 'Um santuário coberto de musgo, com velas que ninguém acendeu.' },
  spring: { name: 'Fonte termal', icon: '♨️', intro: 'Águas quentes brotam da terra, com vapor e flores ao redor.' },
  ruins: { name: 'Ruínas esquecidas', icon: '🏛️', intro: 'Paredes de pedra de um povo antigo. Dizem que guardam tesouros... e perigos.' },
  hermit: { name: 'Cabana do eremita', icon: '🛖', intro: 'Uma cabana simples. Um velho conhece os caminhos de todo o mundo.' },
  camp: { name: 'Acampamento abandonado', icon: '⛺', intro: 'Restos de uma fogueira e camas de palha. Alguém partiu com pressa.' },
  caravan: { name: 'Caravana destruída', icon: '🛒', intro: 'Caixas quebradas e uma carroça tombada: uma emboscada, há muito tempo.' },
  bandits: { name: 'Covil de bandidos', icon: '💀', intro: 'Um acampamento fortificado cheio de homens armados. Cuidado!' },
  stones: { name: 'Círculo de pedras', icon: '🗿', intro: 'Pedras eretas num círculo perfeito. O ar vibra de magia.' },
  tree: { name: 'Árvore ancestral', icon: '🌳', intro: 'Uma árvore imensa, mais velha que qualquer aldeia, cercada de flores.' },
  traveler: { name: 'Viajante perdido', icon: '🧳', intro: 'Alguém acenando ao lado de uma fogueira fraca: parece perdido.' },
};

const KINDS: PoiKind[] = ['shrine', 'spring', 'ruins', 'hermit', 'camp', 'caravan', 'bandits', 'stones', 'tree', 'traveler', 'ruins', 'bandits', 'spring', 'camp'];
export const poiOwner = (id: number): number => 100 + id;
export const poiById = (g: Game, owner: number): Poi | undefined => g.pois[owner - 101];

class Stamp {
  constructor(
    private g: Game,
    private owner: number,
  ) {}

  area(x: number, y: number, w: number, h: number, water = false): void {
    const world = this.g.world;
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const i = world.index(x + dx, y + dy);
        world.trees[i] = 0;
        world.ore[i] = 0;
        const t = world.tiles[i];
        if (!water && (t === Tile.Water || t === Tile.Shallow || t === Tile.Stone || t === Tile.Sand)) {
          world.tiles[i] = Tile.Grass;
          this.g.changed.push(i);
        }
        this.g.villageAt[i] = this.owner;
      }
    }
  }

  struct(key: string, x: number, y: number): void {
    const id = STRUCT_ID[key];
    const world = this.g.world;
    if (!id) return;
    const i = world.index(x, y);
    if (world.structure[i] !== 0) return;
    world.structure[i] = id;
    world.trees[i] = 0;
    this.g.villageAt[i] = this.owner;
  }

  floor(key: string, x: number, y: number): void {
    const id = FLOOR_ID[key];
    if (!id) return;
    const i = this.g.world.index(x, y);
    this.g.world.floor[i] = id;
    this.g.changed.push(i);
  }

  shallow(x: number, y: number): void {
    const i = this.g.world.index(x, y);
    this.g.world.tiles[i] = Tile.Shallow;
    this.g.changed.push(i);
    this.g.villageAt[i] = this.owner;
  }
}

/** Desenha o lugar no mapa (estruturas e terreno) com o centro em (x, y). */
function draw(g: Game, p: Poi): void {
  const st = new Stamp(g, poiOwner(p.id));
  const { x, y } = p;
  st.area(x - 4, y - 4, 9, 9, p.kind === 'spring');
  switch (p.kind) {
    case 'shrine':
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) st.floor('floor_stone', x + dx, y + dy);
      st.struct('statue', x, y);
      st.struct('torch', x - 2, y - 1);
      st.struct('torch', x + 2, y - 1);
      for (const [dx, dy] of [[-2, 2], [2, 2], [-1, 3], [1, 3]]) st.struct('flowerpot', x + dx, y + dy);
      break;
    case 'spring':
      for (let dy = -1; dy <= 1; dy++) for (let dx = -2; dx <= 2; dx++) st.shallow(x + dx, y + dy);
      st.struct('flowerpot', x - 3, y);
      st.struct('flowerpot', x + 3, y);
      st.struct('torch', x - 3, y - 2);
      st.struct('lantern', x + 3, y - 2);
      break;
    case 'ruins':
      for (let dx = -3; dx <= 3; dx++) {
        if (dx !== 0 && dx !== 2) st.struct('wall_stone', x + dx, y - 3);
        if (dx !== -1) st.struct('wall_stone', x + dx, y + 3);
      }
      for (let dy = -2; dy <= 2; dy++) {
        if (dy !== 1) st.struct('wall_stone', x - 3, y + dy);
        if (dy !== -1 && dy !== 0) st.struct('wall_stone', x + 3, y + dy);
      }
      for (const [dx, dy] of [[-1, -1], [1, 0], [0, 1], [-2, 1]]) st.floor('floor_stone', x + dx, y + dy);
      st.struct('crystal_statue', x, y);
      st.struct('chest', x + 1, y - 1);
      break;
    case 'hermit':
      for (let dx = -2; dx <= 2; dx++) {
        st.struct('wall_wood', x + dx, y - 2);
        if (dx === 0) st.struct('door_wood', x, y + 1);
        else st.struct('wall_wood', x + dx, y + 1);
      }
      st.struct('wall_wood', x - 2, y - 1);
      st.struct('wall_wood', x - 2, y);
      st.struct('wall_wood', x + 2, y - 1);
      st.struct('window', x + 2, y);
      for (let dy = -1; dy <= 0; dy++) for (let dx = -1; dx <= 1; dx++) st.floor('floor_wood', x + dx, y + dy);
      st.struct('bed_hay', x - 1, y - 1);
      st.struct('bookshelf', x, y - 1);
      st.struct('campfire', x + 3, y + 2);
      st.struct('flowerpot', x - 3, y + 2);
      break;
    case 'camp':
      st.struct('campfire', x, y);
      st.struct('bed_hay', x - 2, y - 1);
      st.struct('bed_hay', x + 2, y - 1);
      st.struct('chest', x, y - 2);
      for (const [dx, dy] of [[-3, 1], [-2, 2], [2, 2], [3, 1]]) st.struct('fence', x + dx, y + dy);
      break;
    case 'caravan':
      st.struct('table', x - 1, y);
      st.struct('chest', x + 1, y - 1);
      st.struct('chest', x + 2, y + 1);
      st.struct('banner', x - 2, y - 1);
      for (const [dx, dy] of [[-3, 2], [-2, 2], [3, -1], [3, 0]]) st.struct('fence', x + dx, y + dy);
      break;
    case 'bandits':
      st.struct('campfire', x, y);
      for (const dx of [-2, 2]) st.struct('bed_hay', x + dx, y - 1);
      st.struct('bed_hay', x, y + 2);
      st.struct('chest', x - 1, y - 2);
      st.struct('chest', x + 1, y - 2);
      for (let dx = -4; dx <= 4; dx++) {
        if (dx !== 0) st.struct('palisade', x + dx, y - 4);
        if (Math.abs(dx) !== 1) st.struct('palisade', x + dx, y + 4);
      }
      for (let dy = -3; dy <= 3; dy++) {
        st.struct('palisade', x - 4, y + dy);
        if (dy !== 0) st.struct('palisade', x + 4, y + dy);
      }
      st.struct('spikes', x - 1, y + 3);
      st.struct('spikes', x + 1, y + 3);
      st.struct('banner', x + 2, y - 2);
      break;
    case 'stones':
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        st.struct('statue', x + Math.round(Math.cos(a) * 3), y + Math.round(Math.sin(a) * 3));
      }
      st.struct('crystal_statue', x, y);
      break;
    case 'tree': {
      const i = g.world.index(x, y);
      g.world.trees[i] = 2;
      for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, 2], [2, -2]]) st.struct('flowerpot', x + dx, y + dy);
      st.struct('bench' in STRUCT_ID ? 'bench' : 'rug', x - 1, y + 2);
      break;
    }
    case 'traveler':
      st.struct('campfire', x, y);
      st.struct('bed_hay', x - 2, y);
      st.struct('chest', x + 2, y);
      break;
  }
}

/** Bandidos do covil: ficam parados até alguém chegar perto. */
function spawnBandits(g: Game, p: Poi): void {
  const n = 5 + g.vrng.int(4);
  let placed = 0;
  for (let tries = 0; tries < 80 && placed < n; tries++) {
    const x = p.x + g.vrng.int(7) - 3;
    const y = p.y + g.vrng.int(5) - 2;
    if (!g.world.isWalkable(x, y) || g.enemies.some((e) => e.x === x && e.y === y)) continue;
    const kind = g.vrng.next() < 0.3 ? 'archer' : g.vrng.next() < 0.2 ? 'brute' : 'raider';
    const e = spawnEnemy(g, x, y, kind, 1.1);
    e.poi = p.id;
    e.hold = { x, y, until: 1e12 };
    placed++;
  }
}

/** Terreno plano e seco (sem pedra nem água) no quadrado do lugar: não mexe em montanhas nem lagos. */
const landOk = (g: Game, x: number, y: number): boolean => {
  const w = g.world;
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const t = w.tiles[w.index(x + dx, y + dy)];
      if (t === Tile.Stone || t === Tile.Water || t === Tile.Shallow) return false;
    }
  }
  return true;
};

/** Espalha os pontos de interesse pelo mapa (alguns perto da colônia, para sempre haver algo a descobrir). */
export function createPois(g: Game): void {
  const rng = g.vrng;
  const cx = g.colony.x;
  const cy = g.colony.y;
  let id = 1;
  for (const kind of KINDS) {
    for (let tries = 0; tries < 3000; tries++) {
      const near = id <= 6;
      const ang = rng.next() * Math.PI * 2;
      const rr = near ? 60 + rng.next() * 45 : 58 + rng.next() * 140;
      // Depois de muitas falhas, procura em qualquer lugar do mapa.
      const any = tries > 1200;
      const x = any ? 14 + rng.int(SURFACE_W - 28) : Math.round(cx + Math.cos(ang) * rr * 1.2);
      const y = any ? 14 + rng.int(SURFACE_H - 28) : Math.round(cy + Math.sin(ang) * rr);
      if (Math.hypot(x - cx, y - cy) < 55) continue;
      if (x < 14 || y < 14 || x >= SURFACE_W - 14 || y >= SURFACE_H - 14) continue;
      if (g.inVillageLand(x, y) || g.inVillageLand(x - 6, y - 6) || g.inVillageLand(x + 6, y + 6)) continue;
      if (g.pois.some((o) => Math.hypot(o.x - x, o.y - y) < 36)) continue;
      if (!landOk(g, x, y)) continue;
      const p: Poi = { id, kind, x, y, discovered: false, done: false, cooldown: 0 };
      g.pois.push(p);
      draw(g, p);
      id++;
      break;
    }
  }
}

// ------------------------------------------------------------------ visitas

const say = (g: Game, c: Colonist, e: string): void => g.say(c, e, 90);
const item = (g: Game, p: Poi, type: string, n: number): void => g.produce(type, n, p.x, p.y + 1);

/** Um colono explora o lugar: o efeito depende do tipo (uns se repetem, outros só valem uma vez). */
export function visitPoi(g: Game, p: Poi, c: Colonist): void {
  if (p.done && ['ruins', 'camp', 'caravan', 'traveler'].includes(p.kind)) return; // usos únicos
  if (g.tick < p.cooldown) return;
  const name = c.name;
  switch (p.kind) {
    case 'shrine':
      c.buffs.push({ label: 'Abençoado pelo santuário', mood: 10, until: g.tick + DAY_TICKS * 2 });
      g.addXp(c, 'magic', 30);
      if (c.magic) c.magic.mana = c.magic.maxMana; // depois do XP: subir de nível aumenta a mana máxima
      say(g, c, '🙏');
      g.log(`🕯️ ${name} rezou no santuário antigo e sentiu uma paz profunda.`, 'good');
      p.cooldown = g.tick + DAY_TICKS * 3;
      break;
    case 'spring':
      c.hp = 100;
      c.energy = Math.min(100, c.energy + 35);
      c.buffs.push({ label: 'Banho termal', mood: 8, until: g.tick + DAY_TICKS / 2 });
      say(g, c, '😌');
      g.log(`♨️ ${name} tomou um banho na fonte termal: vida e ânimo renovados.`, 'good');
      p.cooldown = g.tick + DAY_TICKS;
      break;
    case 'ruins': {
      p.done = true;
      const ambush = g.vrng.next() < 0.4;
      item(g, p, 'gem', 1 + g.vrng.int(3));
      item(g, p, 'ingot', 2 + g.vrng.int(4));
      if (g.vrng.next() < 0.5) item(g, p, 'mana_potion', 2);
      if (g.vrng.next() < 0.25) item(g, p, 'crystal_staff', 1);
      say(g, c, '🤩');
      g.log(`🏛️ ${name} explorou as ruínas e achou tesouros antigos!${ambush ? ' Mas algo se mexe nas sombras…' : ''}`, 'good');
      if (ambush) {
        const n = 3 + g.vrng.int(2);
        for (let k = 0; k < n; k++) {
          const x = p.x + g.vrng.int(9) - 4;
          const y = p.y + g.vrng.int(9) - 4;
          if (g.world.isWalkable(x, y)) spawnEnemy(g, x, y, 'raider', 0.9);
        }
        g.alert('warn', '⚠️ Emboscada nas ruínas!');
      }
      break;
    }
    case 'hermit': {
      const first = !p.done;
      p.done = true;
      p.cooldown = g.tick + DAY_TICKS * 4;
      const hidden = g.villages.filter((v) => !v.discovered).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
      if (first && hidden) {
        hidden.discovered = true;
        g.log(`🛖 O eremita contou a ${name} sobre ${hidden.name}, a ${Math.round(Math.hypot(hidden.x - g.colony.x, hidden.y - g.colony.y))} tiles da colônia. (aldeia descoberta)`, 'good');
      } else g.log(`🛖 O eremita ofereceu chá de ervas e histórias a ${name}.`, 'info');
      item(g, p, first ? 'herb' : 'herbal_tea', first ? 3 : 1);
      c.buffs.push({ label: 'Conversa com o eremita', mood: 5, until: g.tick + DAY_TICKS / 2 });
      say(g, c, '🧙');
      break;
    }
    case 'camp':
      p.done = true;
      item(g, p, 'wood', 8 + g.vrng.int(8));
      item(g, p, 'cord', 2 + g.vrng.int(3));
      item(g, p, 'bread', 3 + g.vrng.int(4));
      say(g, c, '🔍');
      g.log(`⛺ ${name} vasculhou o acampamento abandonado e levou o que servia.`, 'info');
      break;
    case 'caravan': {
      p.done = true;
      const coins = 40 + g.vrng.int(80);
      g.gold += coins;
      item(g, p, 'cloth', 4);
      item(g, p, 'leather', 3);
      item(g, p, 'coffee', 2);
      say(g, c, '💰');
      g.log(`🛒 ${name} achou ${coins} 🪙 e mercadorias na caravana destruída.`, 'good');
      break;
    }
    case 'bandits':
      // Entrar no covil: se ainda há bandidos, eles atacam (tratado em updateEvents).
      break;
    case 'stones':
      if (c.magic) {
        g.addXp(c, 'magic', 50);
        c.magic.mana = c.magic.maxMana;
        addStatus(g, c, 'bless', 600, 1);
        g.log(`🗿 ${name} sintonizou com as pedras: mana cheia e poder renovado.`, 'good');
      } else {
        c.buffs.push({ label: 'Arrepio mágico', mood: 4, until: g.tick + DAY_TICKS / 2 });
        g.log(`🗿 ${name} sentiu um arrepio ao tocar as pedras antigas.`, 'info');
      }
      say(g, c, '✨');
      p.cooldown = g.tick + DAY_TICKS * 5;
      break;
    case 'tree':
      item(g, p, 'herb', 3 + g.vrng.int(3));
      item(g, p, 'berry', 3 + g.vrng.int(3));
      say(g, c, '🌿');
      g.log(`🌳 ${name} colheu ervas e frutos sob a árvore ancestral.`, 'good');
      p.cooldown = g.tick + DAY_TICKS * 4;
      break;
    case 'traveler': {
      p.done = true;
      const o = g.makeOffer('refugee');
      g.alert('visitor', `🧳 ${name} encontrou ${o.name} perdido e ofereceu abrigo.`);
      g.log(`🧳 ${name} encontrou um viajante perdido: ${o.name} quer se juntar à colônia (veja 👤).`, 'good');
      say(g, c, '🤝');
      break;
    }
  }
}

/** Descoberta e visitas: roda a cada 20 ticks. */
export function updatePois(g: Game): void {
  if (g.tick % 20 !== 0 || g.pois.length === 0) return;
  for (const p of g.pois) {
    // Descoberta: colono por perto (ou a câmera bem perto).
    if (!p.discovered) {
      const finder = g.colonists.find((c) => Math.hypot(c.x - p.x, c.y - p.y) <= 12);
      if (finder || (g.viewer && Math.hypot(g.viewer.x - p.x, g.viewer.y - p.y) <= 13)) {
        p.discovered = true;
        const info = POI_INFO[p.kind];
        g.alert('visitor', `${info.icon} Descoberta: ${info.name}`);
        g.log(`${info.icon} ${finder ? `${finder.name} descobriu` : 'Você avistou'}: ${info.name}. ${info.intro}`, p.kind === 'bandits' ? 'bad' : 'good');
        if (finder) g.say(finder, p.kind === 'bandits' ? '😨' : '🤩', 90);
      }
    }
    if (!p.discovered) continue;
    if (p.kind === 'bandits') {
      if (p.done) continue;
      // Os bandidos só passam a existir depois que o covil é descoberto (por qualquer meio).
      if (!p.spawned) {
        p.spawned = true;
        spawnBandits(g, p);
      }
      const guards = g.enemies.filter((e) => e.poi === p.id);
      // Alguém chegou perto: os bandidos largam a posição e atacam.
      if (g.colonists.some((c) => Math.hypot(c.x - p.x, c.y - p.y) <= 13)) {
        p.provoked = true;
        for (const e of guards) e.hold = undefined;
      }
      if (p.provoked && guards.length === 0) {
        p.done = true;
        const coins = 90 + g.vrng.int(110);
        g.gold += coins;
        item(g, p, 'ingot', 2 + g.vrng.int(3));
        item(g, p, 'sword', 1);
        item(g, p, 'arrow', 12);
        g.log(`💀 O covil de bandidos foi destruído! Saque: ${coins} 🪙, ingotes, uma espada e flechas.`, 'good');
        g.alert('clear', '💀 Covil de bandidos destruído!');
      }
      continue;
    }
    // Visita (qualquer colono a até 2 tiles do centro)
    const visitor = g.colonists.find((c) => Math.hypot(c.x - p.x, c.y - p.y) <= 2.2 && !c.fighting);
    if (visitor) visitPoi(g, p, visitor);
  }
}

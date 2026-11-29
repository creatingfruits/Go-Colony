import {
  TILE,
  TREE_BASE_X,
  TREE_BASE_Y,
  Terrain,
  blit,
  shade,
  colonistLook,
  crackSprite,
  cropSprite,
  drawEnemy,
  drawPerson,
  floorSprite,
  hash2,
  itemSprite,
  structSprite,
  structMetrics,
  treeSprites,
  type EnemyArt,
  drawAnimal,
  type PersonAct,
  type PersonLook,
  type PersonPose,
} from '../art/sprites';
import { settings } from '../ui/settings';
import { CULTURES } from '../data/villages';
import { LAND_X, LAND_Y } from '../sim/village';
import { POI_INFO } from '../sim/poi';
import type { Npc } from '../sim/npc';
import { CROPS, ITEMS, STRUCTS, type ItemType } from '../data/defs';
import { ELEMENT_INFO, MINIONS } from '../data/spells';
import { ENEMY_TYPES } from '../sim/combat';
import { ANIMAL_TYPES } from '../sim/wildlife';
import type { Animal, Minion, Status } from '../sim/types';
import {
  CHOP_WORK,
  MINE_WORK,
  MOVE_TICKS,
  hourOf,
  seasonOf,
  type Colonist,
  type Enemy,
  type Game,
  type Rect,
  type TaskKind,
} from '../sim/game';
import { carryBonus } from '../sim/gear';
import { rowClass } from '../sim/formation';
import { sizeRot } from '../data/structs';
import { CHEST_ID, CHEST_SLOTS } from '../sim/storage';
import { raidAnchor } from '../sim/combat';
import { Tile } from '../sim/world';
import type { Camera } from './camera';
import { Effects } from './effects';

export type Selection =
  | { type: 'colonist'; id: number }
  | { type: 'enemy'; id: number }
  | { type: 'npc'; id: number }
  | { type: 'animal'; id: number }
  | { type: 'tile'; idx: number };

export interface Overlay {
  /** Retângulo sendo arrastado com uma ferramenta. */
  rect: Rect | null;
  sel: Selection | null;
  showFps: boolean;
  /** Ferramenta ativa (destaca a ronda ao editar). */
  tool: string | null;
  /** Estrutura escolhida para construir (pré-visualização ao arrastar). */
  build: { kind: number; rot: number } | null;
}

/** Ferramenta na mão enquanto trabalha: slot do equipamento e ícone padrão sem ferramenta. */
const HAND_FOR: Partial<Record<TaskKind, { slot: 'axe' | 'pickaxe' | 'hammer' | 'hoe' | 'rod' | null; icon: string }>> = {
  chop: { slot: 'axe', icon: 'axe' },
  mine: { slot: 'pickaxe', icon: 'pickaxe' },
  build: { slot: 'hammer', icon: 'hammer' },
  sow: { slot: 'hoe', icon: 'hoe' },
  harvest: { slot: 'hoe', icon: 'hoe' },
  fish: { slot: 'rod', icon: 'rod' },
  craft: { slot: null, icon: 'hammer' },
  hunt: { slot: null, icon: 'knife' },
};

const HEAD_HAT: Record<string, { kind: 'leathercap' | 'wool'; color: string }> = {
  leather_cap: { kind: 'leathercap', color: '#8a5a2c' },
  wool_hat: { kind: 'wool', color: '#c04a4a' },
};

/** Animação do colono em cada tipo de bancada (as demais usam o martelo). */
const STATION_ACT: Record<string, PersonAct> = {
  campfire: 'stir',
  kitchen: 'stir',
  brewery: 'stir',
  sawmill: 'saw',
  furnace: 'stoke',
  mill: 'crank',
  loom: 'weave',
  medbench: 'weave',
  tannery: 'scrape',
};

const STATUS_EMOJI: Record<string, string> = { frozen: '🧊', burn: '🔥', root: '🌿', fear: '😱', slow: '🐌', weak: '☠️', haste: '💨', bless: '🙏', ward: '🛡️', regen: '🍃' };
const statusEmoji = (list: Status[]): string => [...new Set(list.map((s) => STATUS_EMOJI[s.kind]))].slice(0, 3).join('');

/** Escuridão e tom quente conforme a hora do dia. */
function lighting(hour: number): { dark: number; warm: number } {
  if (hour >= 21 || hour < 5) return { dark: 0.58, warm: 0 };
  if (hour >= 18 && hour < 21) {
    const k = (hour - 18) / 3;
    return { dark: 0.58 * k * k, warm: 0.16 * Math.sin(Math.min(1, k * 1.3) * Math.PI * 0.85) };
  }
  if (hour >= 5 && hour < 7.5) {
    const k = (hour - 5) / 2.5;
    return { dark: 0.58 * (1 - k) * (1 - k), warm: 0.14 * Math.sin(k * Math.PI) };
  }
  return { dark: 0, warm: 0 };
}

type Light = [number, number, number, number];

export class Renderer {
  readonly effects = new Effects();
  overlay: Overlay = { rect: null, sel: null, showFps: false, tool: null, build: null };
  viewW = 0;
  viewH = 0;
  private ctx: CanvasRenderingContext2D;
  private terrain: Terrain;
  private light = document.createElement('canvas');
  private lightCtx = this.light.getContext('2d')!;
  private dpr = 1;
  /** Densidade de pixels do dispositivo e fator de resolução adaptativo (0.5–1). */
  private nativeDpr = 1;
  private res = 1;
  private slowT = 0;
  private fastT = 0;
  private frameEma = 1 / 60;
  private sinceChange = 0;
  private failedAt = 9;
  private fps = 0;
  private frames = 0;
  private fpsT = performance.now();

  constructor(
    private canvas: HTMLCanvasElement,
    private game: Game,
    private camera: Camera,
  ) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.terrain = new Terrain(game.world);
    this.resize();
  }

  resize(): void {
    this.nativeDpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = Math.max(0.75, this.nativeDpr * this.res);
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
    this.light.width = Math.ceil(this.canvas.width / 3);
    this.light.height = Math.ceil(this.canvas.height / 3);
    this.camera.setView(this.viewW, this.viewH);
  }

  /**
   * Reduz a resolução interna quando os quadros demoram (o gargalo no celular é o preenchimento
   * de pixels) e sobe de volta quando há folga. O jogo continua nítido o bastante e fluido.
   */
  private adapt(dt: number): void {
    if (settings.quality !== 'auto') {
      // Qualidade fixa escolhida nas configurações.
      const t = settings.quality === 'high' ? 1 : settings.quality === 'medium' ? 0.75 : 0.5;
      if (this.res !== t) this.setRes(t);
      return;
    }
    this.frameEma += (Math.min(dt, 0.1) - this.frameEma) * 0.1;
    this.sinceChange += dt;
    if (this.frameEma > 0.026) {
      this.slowT += dt;
      this.fastT = 0;
    } else if (this.frameEma < 0.0175) {
      this.fastT += dt;
      this.slowT = 0;
    } else {
      this.slowT = this.fastT = 0;
    }
    // Histerese: depois de qualquer mudança, espera bastante; ao subir, exige folga longa e
    // nunca volta a um nível que acabou de falhar (evita a imagem "respirando").
    if (this.slowT > 1.2 && this.res > 0.5 && this.sinceChange > 2) {
      this.failedAt = this.res;
      this.setRes(Math.max(0.5, this.res - 0.125));
    } else if (this.fastT > 12 && this.res < 1 && this.sinceChange > 12 && this.res + 0.125 < this.failedAt - 1e-6) {
      this.setRes(Math.min(1, this.res + 0.125));
    }
  }

  private setRes(r: number): void {
    this.res = r;
    this.slowT = this.fastT = 0;
    this.sinceChange = 0;
    this.resize();
  }

  /** Aparência: armadura, elmo, escudo e roupa aparecem no corpo. */
  private lookOf(c: Colonist): PersonLook {
    const eq = c.equip;
    const look = colonistLook(c.id, c.role, {
      armor: eq.body && !ITEMS[eq.body.type].bag ? ITEMS[eq.body.type].color : undefined,
      bag: eq.body && ITEMS[eq.body.type].bag && carryBonus(c) > 0 ? ITEMS[eq.body.type].color : undefined,
      helmet: eq.head && !HEAD_HAT[eq.head.type] ? ITEMS[eq.head.type].color : undefined,
      shield: eq.shield ? ITEMS[eq.shield.type].color : undefined,
      clothes: eq.clothes && eq.clothes.type !== 'tunic' ? ITEMS[eq.clothes.type].color : null,
      clothesBare: !eq.clothes,
    });
    if (eq.head && HEAD_HAT[eq.head.type]) look.hat = HEAD_HAT[eq.head.type];
    if (c.magic) {
      // Mago: manto e chapéu na cor do elemento.
      const col = ELEMENT_INFO[c.magic.affinity].color;
      look.shirt = shade(col, 0.72);
      look.bare = false;
      look.apron = null;
      if (!eq.head) look.hat = { kind: 'wizard', color: shade(col, 0.85) };
    }
    return look;
  }

  /** alpha: fração do tick atual (0..1); dt: segundos reais desde o último frame. */
  draw(alpha: number, dt: number): void {
    const { ctx, camera, game, dpr } = this;
    const world = game.world;
    const T = performance.now() / 1000;
    this.adapt(dt);

    for (const i of game.changed) this.terrain.markDirty(i % world.width, Math.floor(i / world.width));
    game.changed.length = 0;
    this.effects.consume(game.fx);
    game.fx.length = 0;
    this.effects.update(dt);

    if (!game.mineBuilt) camera.setLayer('surface');
    camera.clamp(this.viewW, this.viewH);
    const reg = camera.region();
    const cave = camera.layer === 'cave';
    const scale = camera.zoom * dpr;
    // A origem do mundo cai sempre num pixel inteiro do dispositivo: sem tremedeira nem emendas ao arrastar.
    const ox = Math.round(camera.x * scale);
    const oy = Math.round(camera.y * scale);
    const sx = (wx: number) => wx * scale - ox;
    const sy = (wy: number) => wy * scale - oy;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#14121a';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.setTransform(scale, 0, 0, scale, -ox, -oy);

    const x0 = Math.max(reg.x0, Math.floor(camera.x / TILE) - 2);
    const y0 = Math.max(0, Math.floor(camera.y / TILE) - 2);
    const x1 = Math.min(reg.x1 - 1, Math.ceil((camera.x + this.viewW / camera.zoom) / TILE));
    const y1 = Math.min(world.height - 1, Math.ceil((camera.y + this.viewH / camera.zoom) / TILE) + 2);
    this.terrain.draw(ctx, x0, y0, x1, y1, scale, ox, oy);
    const lw = 1 / camera.zoom;

    // Árvores/pedras sendo trabalhadas agora.
    const active = new Set<number>();
    const byId = new Map<number, Colonist>();
    for (const c of game.colonists) {
      byId.set(c.id, c);
      const t = c.task;
      if (t && t.stage === 'work' && (t.kind === 'chop' || t.kind === 'mine')) active.add(world.index(t.tx, t.ty));
    }
    // Quarto destacado: do colono selecionado ou do dono da cama selecionada.
    let roomOwner = -1;
    const sel = this.overlay.sel;
    if (sel?.type === 'colonist') roomOwner = sel.id;
    else if (sel?.type === 'tile') roomOwner = game.bedOwner.get(sel.idx) ?? -1;
    const roomColor = roomOwner >= 0 && byId.get(roomOwner) ? this.lookOf(byId.get(roomOwner)!).shirt : '#ffffff';

    const lights: Light[] = [];
    const counts: Array<[string, number, number]> = [];
    const notes: Array<[string, number, number]> = [];
    const progress: Array<[number, number, number]> = [];

    // Camada 1: água viva, pisos, zonas, plantações, estruturas, itens, marcações.
    const structs: number[] = [];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = world.index(x, y);
        const tile = world.tiles[i];
        const wx = x * TILE;
        const wy = y * TILE;

        if (tile === Tile.Water || tile === Tile.Shallow) this.waves(x, y, T, tile === Tile.Water);
        else if (tile === Tile.Stone && world.ore[i]) {
          const o = world.ore[i];
          const a = Math.sin(T * 3 + hash2(x, y) * 6.28);
          if (a > 0.6) {
            ctx.fillStyle = o === 3 ? `rgba(200,240,255,${(a - 0.6) * 2.2})` : o === 2 ? `rgba(200,200,230,${(a - 0.6) * 1.6})` : `rgba(255,230,160,${(a - 0.6) * 2.2})`;
            ctx.beginPath();
            ctx.arc(wx + 3 + hash2(x, y, 5) * 10, wy + 3 + hash2(x, y, 6) * 8, 0.7, 0, Math.PI * 2);
            ctx.fill();
          }
          if (o === 3) lights.push([wx + 8, wy + 8, 3.4 * TILE, 0.75]);
        }

        const fl = world.floor[i];
        if (fl) blit(ctx, floorSprite(fl), wx, wy);

        if (roomOwner >= 0 && game.roomOwner[i] === roomOwner) {
          ctx.globalAlpha = 0.2;
          ctx.fillStyle = roomColor;
          ctx.fillRect(wx, wy, TILE, TILE);
          ctx.globalAlpha = 1;
        }

        const z = world.zone[i];
        if (z) this.drawZone(x, y, z, world.zoneCrop[i], lw);
        const cr = world.crop[i];
        if (cr > 0) {
          const frac = world.growth[i] / CROPS[cr].grow;
          blit(ctx, cropSprite(cr, Math.min(3, Math.floor(frac * 3.999))), wx, wy);
          if (frac >= 1 && cr !== 11) {
            const a = 0.5 + 0.5 * Math.sin(T * 4 + x);
            ctx.fillStyle = `rgba(255,240,150,${a * 0.6})`;
            ctx.beginPath();
            ctx.arc(wx + 8, wy + 3, 1, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        if (world.structure[i] && (world.anchor[i] === 0 || world.anchor[i] - 1 === i)) structs.push(i);

      }
    }

    // Estruturas (inclusive móveis de vários tiles) por cima do chão, na ordem das linhas.
    structs.sort((p, q) => p - q);
    for (const i of structs) {
      const x = i % world.width;
      const y = Math.floor(i / world.width);
      const wx = x * TILE;
      const wy = y * TILE;
      {
        const s = world.structure[i];
        const def = STRUCTS[s];
        const legacy = world.anchor[i] === 0;
        const rot = legacy ? 0 : world.rot[i];
        const m = structMetrics(s, legacy, rot);
        // sombra e sprite
        if (def.blocks) {
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          ctx.fillRect(wx + 1, wy + m.h * TILE - 1, m.w * TILE, 1.4);
        }
        blit(ctx, structSprite(s, legacy, rot), wx, wy - m.top);
        const hp = game.structHp.get(i);
        if (hp !== undefined && hp < def.hp * 0.7) blit(ctx, crackSprite(hp < def.hp * 0.35 ? 3 : 2), wx, wy);
        if (def.light) {
          const flick = 1 + 0.08 * Math.sin(T * 9 + i);
          lights.push([wx + m.w * 8, wy + m.h * 8, def.light * TILE * flick, def.station ? 0.9 : 0.8]);
          if (def.warm || def.key === 'torch' || def.key === 'furnace' || def.key === 'smithy' || def.key === 'campfire') {
            const f = 0.5 + 0.5 * Math.sin(T * 11 + i);
            ctx.fillStyle = `rgba(255,${190 + f * 50},80,${0.2 + f * 0.25})`;
            ctx.beginPath();
            ctx.ellipse(wx + 8, wy + (def.key === 'torch' ? 4 : 11), 2.6, 2, 0, 0, Math.PI * 2);
            ctx.fill();
            if (Math.random() < 0.035) this.effects.consume([{ k: 'hit', x: x + 0.5, y: y + 0.4, mat: 'smelt' }]);
          }
        }
        if (s === CHEST_ID) {
          // Enchimento do baú (barrinha) e, se for pessoal, o dono.
          const n = game.chests.get(i)?.length ?? 0;
          if (n > 0) this.bar(wx + 3, wy + 2.5, TILE - 6, n / CHEST_SLOTS, n >= CHEST_SLOTS ? '#ff6a5a' : '#8fd0ff');
          const co = game.chestOwner(i);
          const cc = co >= 0 ? byId.get(co) : undefined;
          if (cc) {
            ctx.beginPath();
            ctx.arc(wx + 13, wy + 2.4, 1.6, 0, Math.PI * 2);
            ctx.fillStyle = this.lookOf(cc).shirt;
            ctx.fill();
            ctx.lineWidth = 0.6;
            ctx.strokeStyle = '#fff';
            ctx.stroke();
          }
        }
        const owner = def.comfort ? game.bedOwner.get(i) : undefined;
        const oc = owner !== undefined ? byId.get(owner) : undefined;
        if (oc) {
          ctx.beginPath();
          ctx.arc(wx + 13, wy + 3, 1.9, 0, Math.PI * 2);
          ctx.fillStyle = this.lookOf(oc).shirt;
          ctx.fill();
          ctx.lineWidth = 0.7;
          ctx.strokeStyle = '#fff';
          ctx.stroke();
          notes.push([oc.name, wx + 8, wy - 1]);
        }
      }

    }

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = world.index(x, y);
        const wx = x * TILE;
        const wy = y * TILE;
        const bp = game.blueprints.get(i);
        if (bp) this.drawBlueprint(bp, x, y, T, notes, lw);

        const it = game.items.get(i);
        if (it) {
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.beginPath();
          ctx.ellipse(wx + 8, wy + 13.4, 5, 1.8, 0, 0, Math.PI * 2);
          ctx.fill();
          blit(ctx, itemSprite(it.type), wx, wy - 0.6 + Math.sin(T * 2 + i) * 0.12);
          if (it.count > 1) counts.push([String(it.count), wx + TILE - 0.5, wy + TILE - 0.5]);
          if (this.overlay.sel?.type === 'tile' && this.overlay.sel.idx === i && it.dur !== undefined) {
            const max = ITEMS[it.type].dur ?? 1;
            progress.push([wx + 2, wy - 2, it.dur / max]);
          }
        }

        // Baú: quantas pilhas ocupa (vermelho quando cheio).
        const chestList = world.structure[i] ? game.chests.get(i) : undefined;
        if (chestList && chestList.length > 0 && game.cache.store.includes(i)) {
          counts.push([`${chestList.length}/${CHEST_SLOTS}`, wx + TILE - 0.5, wy + TILE - 0.5]);
        }

        const d = world.designation[i];
        if (d) {
          const pulse = 0.55 + 0.45 * Math.sin(T * 5 + x + y);
          ctx.strokeStyle = d === 1 ? `rgba(255,90,90,${pulse})` : d === 3 ? `rgba(110,190,255,${pulse})` : `rgba(255,224,96,${pulse})`;
          ctx.lineWidth = lw * 1.6;
          const L = 4;
          ctx.beginPath();
          for (const [cx, cy, dx, dy] of [
            [wx + 1, wy + 1, 1, 1],
            [wx + TILE - 1, wy + 1, -1, 1],
            [wx + 1, wy + TILE - 1, 1, -1],
            [wx + TILE - 1, wy + TILE - 1, -1, -1],
          ] as const) {
            ctx.moveTo(cx + dx * L, cy);
            ctx.lineTo(cx, cy);
            ctx.lineTo(cx, cy + dy * L);
          }
          ctx.stroke();
          if (d === 3) continue;
          const total = d === 1 ? CHOP_WORK : MINE_WORK;
          const done = game.workDone.get(i) ?? 0;
          if (done > 0) {
            const f = Math.min(1, done / total);
            if (d === 2) blit(ctx, crackSprite(f < 0.33 ? 1 : f < 0.66 ? 2 : 3), wx, wy);
            progress.push([wx + 2, wy + (d === 1 ? -13 : 1), f]);
          }
        }
      }
    }

    // Camada 2: árvores e criaturas ordenadas por linha.
    const labels: Array<[string, number, number]> = [];
    const hpBars: Array<[number, number, number, string?]> = [];
    const statusIcons: Array<[string, number, number]> = [];
    const bubbles: Array<[string, number, number]> = [];
    const zzz: Array<[number, number]> = [];
    const carried: Array<[ItemType, number, number]> = [];
    const visibleNpcs = game.npcs.filter((n) => n.x >= x0 - 1 && n.x <= x1 + 1 && n.y >= y0 - 1 && n.y <= y1 + 1 && game.activeVillages.has(n.village));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = world.index(x, y);
        const v = world.trees[i];
        if (!v) continue;
        this.drawTree(x, y, v, active.has(i), Math.min(1, (game.workDone.get(i) ?? 0) / CHOP_WORK), T);
      }
      for (const a of game.animals) {
        if (a.y === y) this.drawAnimalUnit(a, alpha, T, hpBars);
      }
      for (const e of game.enemies) {
        if (e.y === y) this.drawEnemyUnit(e, alpha, T, hpBars, lights);
        if (e.y === y && e.status.length) statusIcons.push([statusEmoji(e.status), e.x * TILE + 8, e.y * TILE - 12]);
      }
      for (const m of game.minions) {
        if (m.y === y) this.drawMinionUnit(m, alpha, T, hpBars, carried);
      }
      for (const n of visibleNpcs) if (n.y === y) this.drawNpc(n, alpha, T, labels, hpBars);
      for (const c of game.colonists) {
        if (c.y === y) this.drawColonist(c, alpha, T, labels, hpBars, bubbles, zzz, carried, lights);
        if (c.y === y && c.status.length) statusIcons.push([statusEmoji(c.status), c.x * TILE + 8, c.y * TILE - 20]);
      }
    }
    for (const [type, cx, cy] of carried) blit(ctx, itemSprite(type), cx, cy, 8, 8);

    for (const [bx, by, f] of progress) this.bar(bx, by, TILE - 4, f, '#ffd23f');
    this.effects.drawWorld(ctx, camera.zoom);

    this.drawPatrol(T, lw);
    // Terreno de aldeias: ao construir ou marcar zonas, a área proibida fica à mostra.
    if (!cave && (this.overlay.tool === 'build' || this.overlay.tool === 'zone')) {
      for (const v of game.villages) {
        const lx = v.x - LAND_X;
        const ly = v.y - LAND_Y;
        if (lx > x1 || lx + LAND_X * 2 + 1 < x0 || ly > y1 || ly + LAND_Y * 2 + 1 < y0) continue;
        const rx = lx * TILE;
        const ry = ly * TILE;
        const rw = (LAND_X * 2 + 1) * TILE;
        const rh = (LAND_Y * 2 + 1) * TILE;
        ctx.fillStyle = 'rgba(210,50,50,0.2)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = 'rgba(255,90,90,0.9)';
        ctx.lineWidth = 2 * lw;
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.setLineDash([]);
        notes.push([v.discovered ? `🚫 Terreno de ${v.name}` : '🚫 Terreno de aldeia', v.x * TILE + 8, (v.y + LAND_Y - 1) * TILE]);
      }
    }
    // Seleção, caminho do colono selecionado, ponto do esquadrão e retângulo da ferramenta.
    this.drawSelection(T, lw);
    const rally = game.squad.rally;
    if (rally) {
      ctx.strokeStyle = game.squad.drafted ? '#ff4fa8' : 'rgba(255,79,168,0.5)';
      ctx.lineWidth = 2 * lw;
      ctx.strokeRect(rally.x * TILE + 1, rally.y * TILE + 1, TILE - 2, TILE - 2);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fillRect(rally.x * TILE + 7, rally.y * TILE + 2, 1, 8);
      ctx.fillRect(rally.x * TILE + 8, rally.y * TILE + 2, 5, 3);
    }
    const r = this.overlay.rect;
    if (r && this.overlay.build) this.drawGhosts(r, lw);
    if (r) {
      const rx = Math.min(r.x0, r.x1);
      const ry = Math.min(r.y0, r.y1);
      const rw = Math.abs(r.x1 - r.x0) + 1;
      const rh = Math.abs(r.y1 - r.y0) + 1;
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(rx * TILE, ry * TILE, rw * TILE, rh * TILE);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2 * lw;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(rx * TILE, ry * TILE, rw * TILE, rh * TILE);
      ctx.setLineDash([]);
      notes.push([`${rw}×${rh}`, (rx + rw / 2) * TILE, ry * TILE - 2]);
    }

    // Nomes das aldeias descobertas.
    for (const v of game.villages) {
      if (!v.discovered || cave) continue;
      if (v.x < x0 - 10 || v.x > x1 + 10 || v.y < y0 - 10 || v.y > y1 + 10) continue;
      notes.push([`${CULTURES[v.culture].icon} ${v.name}`, v.x * TILE + 8, (v.y - 5) * TILE]);
    }

    // Nomes dos lugares descobertos.
    for (const p of game.pois) {
      if (!p.discovered || cave) continue;
      if (p.x < x0 - 6 || p.x > x1 + 6 || p.y < y0 - 6 || p.y > y1 + 6) continue;
      notes.push([`${POI_INFO[p.kind].icon} ${POI_INFO[p.kind].name}`, p.x * TILE + 8, (p.y - 5) * TILE]);
    }

    // ----- espaço de tela
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.drawLighting(hourOf(game.tick), lights, scale, ox, oy, T, cave);
    this.drawWeather(T, cave);
    this.drawThreats(ox, oy, scale, T, cave);
    const tint = ['', '', 'rgba(255,140,40,0.07)', 'rgba(190,215,255,0.16)'][seasonOf(game.tick)];
    if (tint && !cave) {
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }

    ctx.font = `bold ${Math.round(10 * dpr)}px system-ui, sans-serif`;
    ctx.textAlign = 'right';
    ctx.lineWidth = 3 * dpr;
    ctx.strokeStyle = '#1c1a1f';
    ctx.fillStyle = '#fff';
    for (const [text, wx, wy] of counts) {
      ctx.strokeText(text, sx(wx), sy(wy));
      ctx.fillText(text, sx(wx), sy(wy));
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9a8';
    for (const [text, wx, wy] of notes) {
      ctx.strokeText(text, sx(wx), sy(wy));
      ctx.fillText(text, sx(wx), sy(wy));
    }
    for (const [zx, zy] of zzz) {
      const k = (T * 1.5 + zx) % 1;
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = '#9ad0ff';
      ctx.font = `bold ${Math.round((8 + k * 5) * dpr)}px system-ui, sans-serif`;
      ctx.fillText('z', sx(zx) + k * 6 * dpr, sy(zy) - k * 12 * dpr);
    }
    ctx.globalAlpha = 1;
    ctx.font = `bold ${Math.round(11 * dpr)}px system-ui, sans-serif`;
    ctx.fillStyle = '#7dff9a';
    if (settings.showNames) for (const [name, wx, wy] of labels) {
      ctx.strokeText(name, sx(wx), sy(wy) - 2 * dpr);
      ctx.fillText(name, sx(wx), sy(wy) - 2 * dpr);
    }
    if (settings.showBars) for (const [hx, hy, frac, color] of hpBars) {
      const bw = TILE * scale * 0.8;
      const by = sy(hy);
      ctx.fillStyle = color ? '#112' : '#400';
      ctx.fillRect(sx(hx) - bw / 2, by, bw, 3 * dpr);
      ctx.fillStyle = color ?? (frac > 0.4 ? '#4c4' : '#e44');
      ctx.fillRect(sx(hx) - bw / 2, by, bw * Math.max(0, frac), 3 * dpr);
    }
    if (settings.showBubbles) for (const [emoji, wx, wy] of bubbles) this.drawBubble(emoji, sx(wx), sy(wy) - 15 * dpr);
    ctx.font = `${Math.round(10 * dpr)}px system-ui, "Noto Color Emoji", sans-serif`;
    ctx.textAlign = 'center';
    for (const [icons, wx, wy] of statusIcons) ctx.fillText(icons, sx(wx), sy(wy));
    this.effects.drawFloaters(ctx, (wx, wy) => [sx(wx), sy(wy)], dpr);

    this.frames++;
    const now = performance.now();
    if (now - this.fpsT >= 500) {
      this.fps = Math.round((this.frames * 1000) / (now - this.fpsT));
      this.frames = 0;
      this.fpsT = now;
    }
    if (this.overlay.showFps || settings.showFps) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff';
      ctx.fillText(`${this.fps} fps`, 8 * dpr, 70 * dpr);
    }
  }

  // ------------------------------------------------------------ auxiliares

  private waves(x: number, y: number, T: number, deep: boolean): void {
    const { ctx } = this;
    const wx = x * TILE;
    const wy = y * TILE;
    for (let k = 0; k < 2; k++) {
      const phase = T * 0.9 + hash2(x, y, k) * 6.28;
      const yy = wy + 4 + k * 7 + Math.sin(phase) * 1.2;
      const a = 0.1 + 0.12 * (0.5 + 0.5 * Math.sin(phase * 1.3));
      ctx.beginPath();
      ctx.moveTo(wx + 2, yy);
      ctx.quadraticCurveTo(wx + 5, yy - 1.2, wx + 8, yy);
      ctx.quadraticCurveTo(wx + 11, yy + 1.2, wx + 14, yy);
      ctx.strokeStyle = `rgba(255,255,255,${a})`;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    const s = Math.sin(T * 2.2 + hash2(x, y) * 6.28);
    if (deep && s > 0.9) {
      ctx.fillStyle = `rgba(255,255,255,${(s - 0.9) * 6})`;
      ctx.beginPath();
      ctx.arc(wx + 3 + hash2(x, y, 5) * 10, wy + 3 + hash2(x, y, 6) * 10, 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawZone(x: number, y: number, z: number, crop: number, lw: number): void {
    const { ctx, game } = this;
    const world = game.world;
    const wx = x * TILE;
    const wy = y * TILE;
    const forest = z === 2 && crop === 11;
    ctx.fillStyle = z === 1 ? 'rgba(255,160,70,0.2)' : forest ? 'rgba(60,160,70,0.2)' : 'rgba(90,55,25,0.38)';
    ctx.fillRect(wx, wy, TILE, TILE);
    if (z === 2 && !forest) {
      ctx.fillStyle = 'rgba(50,28,12,0.4)';
      for (let ry = 3; ry < TILE; ry += 5) {
        ctx.fillRect(wx + 0.5, wy + ry, TILE - 1, 1.1);
        ctx.fillStyle = 'rgba(255,220,170,0.1)';
        ctx.fillRect(wx + 0.5, wy + ry - 0.6, TILE - 1, 0.5);
        ctx.fillStyle = 'rgba(50,28,12,0.4)';
      }
    }
    const col = z === 1 ? 'rgba(255,170,80,0.85)' : forest ? 'rgba(110,210,120,0.85)' : 'rgba(150,210,110,0.8)';
    ctx.strokeStyle = col;
    ctx.lineWidth = lw * 1.2;
    ctx.beginPath();
    const same = (nx: number, ny: number) => world.inBounds(nx, ny) && world.zone[world.index(nx, ny)] === z && (z !== 2 || (world.zoneCrop[world.index(nx, ny)] === 11) === forest);
    if (!same(x, y - 1)) (ctx.moveTo(wx, wy + 0.3), ctx.lineTo(wx + TILE, wy + 0.3));
    if (!same(x, y + 1)) (ctx.moveTo(wx, wy + TILE - 0.3), ctx.lineTo(wx + TILE, wy + TILE - 0.3));
    if (!same(x - 1, y)) (ctx.moveTo(wx + 0.3, wy), ctx.lineTo(wx + 0.3, wy + TILE));
    if (!same(x + 1, y)) (ctx.moveTo(wx + TILE - 0.3, wy), ctx.lineTo(wx + TILE - 0.3, wy + TILE));
    ctx.stroke();
  }

  private bar(x: number, y: number, w: number, frac: number, color: string): void {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.beginPath();
    ctx.roundRect(x - 0.5, y - 0.5, w + 1, 3, 1.5);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, Math.max(0.1, w * Math.max(0, Math.min(1, frac))), 2, 1);
    ctx.fill();
  }

  private ring(x: number, y: number, color: string, T: number): void {
    const { ctx } = this;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5 / this.camera.zoom;
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(T * 6);
    ctx.beginPath();
    ctx.ellipse(x, y, 8, 3.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private drawTree(x: number, y: number, variant: number, working: boolean, f: number, T: number): void {
    const { ctx } = this;
    const wx = x * TILE;
    const wy = y * TILE;
    const spr = treeSprites(variant);
    const shake = working ? Math.sin(T * 46) * (0.35 + f * 0.8) : 0;
    const sway = Math.sin(T * 1.4 + x * 0.7 + y * 0.3) * 0.5 + shake * 1.5;
    const ox = wx + 8 - TREE_BASE_X + shake * 0.4;
    const oy = wy + 14.5 - TREE_BASE_Y;
    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    ctx.beginPath();
    ctx.ellipse(wx + 8 + 1.2, wy + 14.6, 7.5, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
    blit(ctx, spr.trunk, ox, oy);
    if (f > 0.12) {
      // entalhe no tronco que cresce com o trabalho
      ctx.beginPath();
      ctx.moveTo(wx + 7.2, wy + 9.4);
      ctx.lineTo(wx + 7.2 + 2 + f * 2, wy + 10.4 + f * 1.4);
      ctx.lineTo(wx + 7.2, wy + 11.4 + f * 2.4);
      ctx.closePath();
      ctx.fillStyle = '#f0d8a8';
      ctx.fill();
      ctx.lineWidth = 0.4;
      ctx.strokeStyle = '#2b2030';
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(ox + TREE_BASE_X, oy + TREE_BASE_Y);
    ctx.transform(1, 0, sway / 26, 1, 0, 0);
    blit(ctx, spr.canopy, -TREE_BASE_X, -TREE_BASE_Y);
    ctx.restore();
  }

  private drawBlueprint(
    bp: { kind: number; rot?: number; work: number; total: number; need: Partial<Record<ItemType, number>>; have: Partial<Record<ItemType, number>> },
    x: number,
    y: number,
    T: number,
    notes: Array<[string, number, number]>,
    lw: number,
  ): void {
    const { ctx } = this;
    const wx = x * TILE;
    const wy = y * TILE;
    const isFloor = bp.kind >= 100;
    const spr = isFloor ? floorSprite(bp.kind - 100) : structSprite(bp.kind, false, bp.rot ?? 0);
    const m = isFloor ? { w: 1, h: 1, top: 0 } : structMetrics(bp.kind, false, bp.rot ?? 0);
    const oy = -m.top;
    const bw = TILE * m.w;
    const bh = TILE * m.h;
    const types = Object.keys(bp.need);
    const ready = types.every((t) => (bp.have[t] ?? 0) >= (bp.need[t] ?? 0));
    const needTotal = types.reduce((s, t) => s + (bp.need[t] ?? 0), 0);
    const haveTotal = types.reduce((s, t) => s + Math.min(bp.have[t] ?? 0, bp.need[t] ?? 0), 0);
    ctx.globalAlpha = ready ? 0.3 : 0.4;
    blit(ctx, spr, wx, wy + oy);
    ctx.globalAlpha = 1;
    if (ready) {
      const p = Math.max(0, Math.min(1, 1 - bp.work / bp.total));
      if (p > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(wx - 1, wy + oy + (bh + m.top) * (1 - p), bw + 2, (bh + m.top) * p + 1);
        ctx.clip();
        blit(ctx, spr, wx, wy + oy);
        ctx.restore();
      }
      this.bar(wx + 2, wy - 3, bw - 4, p, '#7dff9a');
    } else {
      this.bar(wx + 2, wy - 3, bw - 4, haveTotal / needTotal, '#6fb7ff');
      notes.push([`${haveTotal}/${needTotal}`, wx + bw / 2, wy - 5]);
      const t0 = types.find((t) => (bp.have[t] ?? 0) < (bp.need[t] ?? 0));
      if (t0) {
        ctx.globalAlpha = 0.9;
        blit(ctx, itemSprite(t0), wx + bw / 2 - 4, wy + bh / 2 - 4, 8, 8);
        ctx.globalAlpha = 1;
      }
    }
    ctx.strokeStyle = ready ? '#ffe27a' : '#9ec8ff';
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(T * 4 + x);
    ctx.lineWidth = lw * 1.4;
    ctx.setLineDash([3, 2]);
    ctx.strokeRect(wx + 0.5, wy + 0.5, bw - 1, bh - 1);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  private drawColonist(
    c: Colonist,
    alpha: number,
    T: number,
    labels: Array<[string, number, number]>,
    hpBars: Array<[number, number, number, string?]>,
    bubbles: Array<[string, number, number]>,
    zzz: Array<[number, number]>,
    carried: Array<[ItemType, number, number]>,
    lights: Light[],
  ): void {
    const { ctx, game } = this;
    const t = c.t < 1 && game.speed > 0 ? Math.min(1, c.t + (alpha * c.stepSpeed) / MOVE_TICKS) : c.t;
    const teleport = Math.abs(c.fx - c.x) + Math.abs(c.fy - c.y) > 1;
    const px = (teleport ? c.x : c.fx + (c.x - c.fx) * t) * TILE;
    const py = (teleport ? c.y : c.fy + (c.y - c.fy) * t) * TILE;
    const moving = c.t < 1 && !teleport;
    const task = c.task;
    const handDef = task && task.stage === 'work' ? HAND_FOR[task.kind] : undefined;
    const working = !!handDef;
    const feetX = px + 8;
    const inTower = c.inTower >= 0;
    // Guarnecendo a torre: aparece em cima da plataforma.
    let feetY = inTower ? py + 5 : py + 15;
    if (moving) feetY -= Math.abs(Math.sin(t * Math.PI)) * 0.9;

    let held: { icon: string; color: string } | null = null;
    if (c.fighting && !moving) {
      const wp = c.equip.weapon;
      held = wp ? { icon: ITEMS[wp.type].icon, color: ITEMS[wp.type].color ?? '#aab4bf' } : null;
    } else if (handDef) {
      const g = handDef.slot ? c.equip[handDef.slot] : undefined;
      held = g ? { icon: ITEMS[g.type].icon, color: ITEMS[g.type].color ?? '#aab4bf' } : { icon: handDef.icon, color: '#8e939c' };
    } else if (c.equip.weapon) {
      held = { icon: ITEMS[c.equip.weapon.type].icon, color: ITEMS[c.equip.weapon.type].color ?? '#aab4bf' };
    }
    // Atividade específica: mexer panela, serrar, tecer, plantar, comer, conversar, carregar...
    let act: PersonAct | null = null;
    let carrySpr: HTMLCanvasElement | null = null;
    if (task && task.stage === 'work' && !c.fighting && !c.sleeping) {
      if (task.kind === 'craft') act = STATION_ACT[STRUCTS[game.world.structure[game.world.index(task.tx, task.ty)]]?.key ?? ''] ?? null;
      else if (task.kind === 'sow' || task.kind === 'harvest') act = 'bend';
      else if (task.kind === 'eat') {
        act = 'eat';
        if (task.itemType) carrySpr = itemSprite(task.itemType);
      } else if (task.kind === 'chat' || task.kind === 'chatwait') act = 'talk';
    }
    if (c.magic && !c.form && game.tick - c.magic.lastCast < 8) act = 'cast';
    else if (c.magic?.meditating) act = 'meditate';
    if (!act && c.carrying && !working && !c.fighting && !c.sleeping) {
      act = 'carry';
      carrySpr = itemSprite(c.carrying.type);
    }
    // No trabalho, o colono encara o alvo.
    let facing = c.facing;
    if (task && task.stage === 'work' && !moving && task.tx !== c.x) facing = task.tx > c.x ? 1 : -1;
    const pose: PersonPose = {
      facing,
      walk: (c.t + ((c.x + c.y) & 1)) * Math.PI,
      moving,
      swing: 1.35 + Math.sin(T * 12 + c.id * 1.3) * 0.95,
      working: working && !act,
      fighting: c.fighting && !moving,
      lying: c.sleeping,
      t: T + c.id,
      held,
      flash: game.tick - c.flash < 6,
      act,
      carry: carrySpr,
      carryBig: !!c.carrying && c.carrying.count > 10,
    };

    // sombra
    if (c.formation >= 0) {
      // Anel da formação: azul = linha de frente, dourado = meio, verde = retaguarda.
      const cls = rowClass(c);
      ctx.strokeStyle = cls === 0 ? 'rgba(90,160,255,0.9)' : cls === 1 ? 'rgba(255,210,70,0.9)' : 'rgba(110,255,150,0.9)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(feetX, py + 15.4, 7, 2.8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (!inTower) {
      ctx.fillStyle = 'rgba(0,0,0,0.26)';
      ctx.beginPath();
      ctx.ellipse(feetX, py + 15.4, c.sleeping ? 8 : 5.4, 1.9, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(feetX, feetY);
    if (c.form) this.drawForm(c, pose, T);
    else drawPerson(ctx, this.lookOf(c), pose);
    ctx.restore();
    if (c.magic?.meditating) {
      // Aura de meditação pulsando na cor do elemento.
      const col = ELEMENT_INFO[c.magic.affinity].color;
      ctx.globalAlpha = 0.35 + 0.25 * Math.sin(T * 3);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(feetX, feetY - 1, 7 + Math.sin(T * 3), 2.8, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (c.magic && c.magic.mana < c.magic.maxMana - 1) hpBars.push([feetX, feetY - 21 + 4, c.magic.mana / c.magic.maxMana, '#5a8cff']);
    if (c.form) hpBars.push([feetX, feetY - 21 - 3, c.form.hp / c.form.maxHp, '#ffb84a']);

    // Carregando: os braços seguram o item; sem a animação (ex.: lutando), ele flutua acima da cabeça.
    if (c.carrying && act !== 'carry') carried.push([c.carrying.type, feetX - 4, feetY - 25]);
    labels.push([c.name, feetX, feetY - 21]);
    if (c.hp < 100) hpBars.push([feetX, feetY - 21 + 1, c.hp / 100]);
    if (c.sleeping) zzz.push([feetX + 5, feetY - 10]);
    if (c.bubble && c.bubble.until > game.tick) bubbles.push([c.bubble.text, feetX, feetY - 21]);
    if (this.overlay.sel?.type === 'colonist' && this.overlay.sel.id === c.id) this.ring(feetX, feetY, '#7dff9a', T);
    lights.push([feetX, feetY - 6, (game.world.inCave(c.x) ? 4.2 : 2.6) * TILE, game.world.inCave(c.x) ? 0.95 : 0.5]);
  }

  /** Metamorfo: a criatura no lugar do colono. */
  private drawForm(c: Colonist, pose: PersonPose, T: number): void {
    const { ctx } = this;
    const kind = c.form!.kind;
    ctx.save();
    if (kind === 'golem') ctx.scale(1.2, 1.2);
    if (kind === 'rabbit' || kind === 'deer' || kind === 'boar') {
      drawAnimal(ctx, kind, { facing: pose.facing, walk: pose.walk, moving: pose.moving, t: T, flash: pose.flash });
    } else {
      drawEnemy(ctx, kind as EnemyArt, { ...pose, held: null, act: null });
    }
    ctx.restore();
    // brilho verde de transformação
    ctx.globalAlpha = 0.25 + 0.15 * Math.sin(T * 5);
    ctx.fillStyle = '#7dff9a';
    ctx.beginPath();
    ctx.ellipse(0, -8, 7, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /** Aliados invocados: esqueletos, lobos e espíritos espectrais, golens. */
  /** Habitante, guarda ou visitante de uma aldeia: pessoa com as cores da cultura. */
  private drawNpc(n: Npc, alpha: number, T: number, labels: Array<[string, number, number]>, hpBars: Array<[number, number, number, string?]>): void {
    const { ctx, game } = this;
    const v = game.villages[n.village - 1];
    if (!v) return;
    const def = CULTURES[v.culture];
    const t = n.t < 1 && game.speed > 0 ? Math.min(1, n.t + alpha / n.move) : n.t;
    const px = (n.fx + (n.x - n.fx) * t) * TILE;
    const py = (n.fy + (n.y - n.fy) * t) * TILE;
    const moving = n.t < 1;
    const feetX = px + 8;
    const feetY = py + 15 - (moving ? Math.abs(Math.sin(t * Math.PI)) * 0.9 : 0);
    const armed = n.kind === 'guard' || n.kind === 'soldier';
    const metal = ['', '#8a5a2c', '#aab4bf', '#8fb0d8'][v.tier];
    const look = colonistLook(n.id, (n.kind === 'scout' ? 'hauler' : n.role) as Parameters<typeof colonistLook>[1], {
      clothes: def.color,
      clothesBare: false,
      ...(armed && v.tier > 0 ? { armor: metal, helmet: v.tier > 1 ? metal : undefined, shield: v.tier > 1 ? metal : undefined } : {}),
    });
    if (n.kind === 'merchant') look.bag = '#c89a5a';
    const heldIcon = n.act === 'chop' ? { icon: 'axe', color: '#8e939c' } : n.act === 'mine' ? { icon: 'pickaxe', color: '#8e939c' } : armed ? (def.guardRole === 'hunter' ? { icon: 'bow', color: '#a8743c' } : def.guardRole === 'mage' ? { icon: 'staff', color: '#8a5ad8' } : { icon: v.tier >= 2 ? 'sword' : 'spear', color: v.tier >= 2 ? '#aab4bf' : '#a8743c' }) : n.act === 'stoke' ? { icon: 'hammer', color: '#8e939c' } : null;
    const pose: PersonPose = {
      facing: n.facing,
      walk: (n.t + ((n.x + n.y) & 1)) * Math.PI,
      moving,
      swing: 1.2 + Math.sin(T * 9 + n.id) * 0.7,
      working: !moving && !!n.act && n.act !== 'talk' && n.act !== 'meditate' && n.act !== 'carry',
      fighting: false,
      lying: !!n.lying && !moving,
      t: T + n.id,
      held: heldIcon,
      flash: false,
      act: (moving ? null : n.act === 'chop' || n.act === 'mine' || n.act === 'observe' ? null : n.act) as PersonAct | null,
      ...(n.carry ? { carry: itemSprite(n.carry), carryBig: n.carry === 'wood' || n.carry === 'stone' } : {}),
    };
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(feetX, py + 15.4, 5, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(feetX, feetY);
    drawPerson(ctx, look, pose);
    ctx.restore();
    if (n.hp < n.maxHp) hpBars.push([feetX, feetY - 19, n.hp / n.maxHp]);
    if (n.tag) labels.push([n.tag, px + 8, py - 3]);
    else if (n.kind === 'scout' || n.kind === 'envoy' || n.kind === 'merchant') labels.push([`${def.icon} ${v.name}`, px + 8, py - 3]);
    void T;
  }

  private drawMinionUnit(m: Minion, alpha: number, T: number, hpBars: Array<[number, number, number, string?]>, carried: Array<[ItemType, number, number]>): void {
    const { ctx, game } = this;
    const def = MINIONS[m.kind];
    const t = m.t < 1 && game.speed > 0 ? Math.min(1, m.t + alpha / def.move) : m.t;
    const px = (m.fx + (m.x - m.fx) * t) * TILE;
    const py = (m.fy + (m.y - m.fy) * t) * TILE;
    const moving = m.t < 1;
    const feetX = px + 8;
    const feetY = py + 15;
    const col = ELEMENT_INFO[m.element].color;
    const spectral = m.kind === 'wolf' || m.kind === 'wisp';
    if (m.carry) carried.push([m.carry.type, px + 4, py - 3]);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(feetX, feetY + 0.4, 5, 1.7, 0, 0, Math.PI * 2);
    ctx.fill();
    // aura de invocação
    ctx.globalAlpha = 0.35 + 0.2 * Math.sin(T * 4 + m.id);
    ctx.strokeStyle = m.kind === 'skeleton' ? '#a070e0' : col;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(feetX, feetY + 0.2, 7, 2.6, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = spectral ? 0.82 : 1;
    ctx.save();
    ctx.translate(feetX, feetY);
    const pose: PersonPose = { facing: m.facing, walk: (m.t + ((m.x + m.y) & 1)) * Math.PI, moving, swing: 1.4, working: false, fighting: m.cd > def.cd - 4, lying: false, t: T + m.id, held: { icon: 'club', color: col }, flash: game.tick - m.flash < 6 };
    if (m.kind === 'wolf') drawAnimal(ctx, 'wolf', { facing: m.facing, walk: pose.walk, moving, t: T + m.id, flash: pose.flash });
    else {
      if (m.kind === 'golem') ctx.scale(1.15, 1.15);
      drawEnemy(ctx, m.kind as EnemyArt, pose);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    if (m.hp < m.maxHp) hpBars.push([feetX, feetY - (m.kind === 'golem' ? 22 : 15), m.hp / m.maxHp, '#7ad8ff']);
    // tempo restante
    const left = Math.max(0, (m.until - game.tick) / 700);
    if (left < 0.25) {
      ctx.globalAlpha = 0.4 + 0.4 * Math.sin(T * 12);
      ctx.fillStyle = '#fff';
      ctx.fillRect(feetX - 3, feetY - 20, 6, 0.8);
      ctx.globalAlpha = 1;
    }
  }

  private drawAnimalUnit(a: Animal, alpha: number, T: number, hpBars: Array<[number, number, number, string?]>): void {
    const { ctx, game } = this;
    const type = ANIMAL_TYPES[a.kind];
    const ticks = type.move + (a.panic > 0 ? 0 : 3);
    const t = a.t < 1 && game.speed > 0 ? Math.min(1, a.t + alpha / ticks) : a.t;
    const px = (a.fx + (a.x - a.fx) * t) * TILE;
    const py = (a.fy + (a.y - a.fy) * t) * TILE;
    const moving = a.t < 1;
    const feetX = px + 8;
    const feetY = py + 14.6;
    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    ctx.beginPath();
    ctx.ellipse(feetX, feetY + 0.4, a.kind === 'rabbit' ? 3.6 : 5.6, 1.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(feetX, feetY);
    drawAnimal(ctx, a.kind, { facing: a.facing, walk: (a.t + ((a.x + a.y) & 1)) * Math.PI, moving, t: T + a.id, flash: game.tick - a.flash < 6 });
    ctx.restore();
    if (a.marked) {
      // Alvo vermelho pulsante sobre o animal marcado para caça.
      const r = 3.4 + Math.sin(T * 6) * 0.4;
      const cy = feetY - (a.kind === 'rabbit' ? 10 : 21);
      ctx.strokeStyle = '#ff4a4a';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(feetX, cy, r, 0, Math.PI * 2);
      ctx.moveTo(feetX - r - 1.4, cy);
      ctx.lineTo(feetX + r + 1.4, cy);
      ctx.moveTo(feetX, cy - r - 1.4);
      ctx.lineTo(feetX, cy + r + 1.4);
      ctx.stroke();
    }
    if (a.hp < a.maxHp) hpBars.push([feetX, feetY - (a.kind === 'rabbit' ? 9 : 19), a.hp / a.maxHp]);
    if (this.overlay.sel?.type === 'animal' && this.overlay.sel.id === a.id) this.ring(feetX, feetY, '#ffd23f', T);
  }

  /** Setas nas bordas da tela para inimigos fora de vista e para a direção dos batedores. */
  private drawThreats(ox: number, oy: number, scale: number, T: number, cave: boolean): void {
    const { ctx, game, canvas } = this;
    if (cave || !game.raid) return;
    const W = canvas.width;
    const H = canvas.height;
    const m = 30 * this.dpr;
    const pulse = 0.65 + 0.35 * Math.sin(T * 7);
    const points: Array<[number, number, string, number]> = [];
    if (game.raid.phase === 'warning' && !game.raid.village) {
      const s = game.raid.side;
      const a = raidAnchor(game, s);
      const wx = a.x * TILE + 8;
      const wy = a.y * TILE + 8;
      points.push([wx * scale - ox, wy * scale - oy, '#ffb020', 0]);
    } else {
      let shown = 0;
      const foes = game.enemies.filter((e) => !e.cave && !e.poi).sort((a, b) => a.x - b.x);
      for (const e of foes) {
        const px = (e.x * TILE + 8) * scale - ox;
        const py = (e.y * TILE + 8) * scale - oy;
        if (px >= 0 && py >= 0 && px <= W && py <= H) continue;
        if (shown++ >= 6) break;
        points.push([px, py, '#ff3a3a', 1]);
      }
    }
    for (const [px, py, color] of points) {
      const cx = W / 2;
      const cy = H / 2;
      const dx = px - cx;
      const dy = py - cy;
      const k = Math.min((W / 2 - m) / Math.max(1e-3, Math.abs(dx)), (H / 2 - m) / Math.max(1e-3, Math.abs(dy)), 1);
      const ax = cx + dx * k;
      const ay = cy + dy * k;
      const ang = Math.atan2(dy, dx);
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.moveTo(14 * this.dpr, 0);
      ctx.lineTo(-8 * this.dpr, -10 * this.dpr);
      ctx.lineTo(-3 * this.dpr, 0);
      ctx.lineTo(-8 * this.dpr, 10 * this.dpr);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 2 * this.dpr;
      ctx.strokeStyle = '#2b0a0a';
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** Chuva ou neve por cima do mapa (só na superfície). */
  private drawWeather(T: number, cave: boolean): void {
    const { ctx, game, canvas } = this;
    if (cave || game.weather === 'clear' || !settings.showWeather) return;
    const W = canvas.width;
    const H = canvas.height;
    const k = this.dpr;
    if (game.weather === 'rain') {
      ctx.fillStyle = 'rgba(50,70,100,0.14)';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(190,215,255,0.55)';
      ctx.lineWidth = Math.max(1, k * 0.9);
      ctx.beginPath();
      for (let i = 0; i < 110; i++) {
        const sp = 520 + (i % 7) * 40;
        const x = (((i * 137.5) % 1) * 0 + ((i * 97) % W) + T * 60 * k) % W;
        const y = ((i * 211 + T * sp * k) % (H + 40 * k)) - 20 * k;
        ctx.moveTo(x, y);
        ctx.lineTo(x - 3 * k, y + 12 * k);
      }
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(210,225,255,0.1)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      for (let i = 0; i < 90; i++) {
        const x = ((i * 89) % W) + Math.sin(T * 0.8 + i) * 14 * k;
        const y = (i * 173 + T * (40 + (i % 5) * 9) * k) % H;
        ctx.moveTo(x + 1.6 * k, y);
        ctx.arc(x, y, 1.6 * k, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }

  private drawEnemyUnit(e: Enemy, alpha: number, T: number, hpBars: Array<[number, number, number, string?]>, lights: Light[]): void {
    const { ctx, game } = this;
    const type = ENEMY_TYPES[e.kind];
    const t = e.t < 1 && game.speed > 0 ? Math.min(1, e.t + alpha / type.move) : e.t;
    const px = (e.fx + (e.x - e.fx) * t) * TILE;
    const py = (e.fy + (e.y - e.fy) * t) * TILE;
    const moving = e.t < 1;
    const feetX = px + 8;
    const feetY = py + 15 - (moving ? Math.abs(Math.sin(t * Math.PI)) * 0.8 : 0);
    const held =
      e.kind === 'archer' ? { icon: 'bow', color: '#a8743c' } : e.kind === 'brute' || e.kind === 'raider' ? { icon: 'club', color: '#a8743c' } : e.kind === 'goblin' ? { icon: 'knife', color: '#8e939c' } : null;
    const pose: PersonPose = {
      facing: e.facing,
      walk: (e.t + ((e.x + e.y) & 1)) * Math.PI,
      moving,
      swing: 1.4 + Math.sin(T * 14 + e.id) * 0.8,
      working: false,
      fighting: e.cd > 0 && e.kind !== 'archer',
      lying: false,
      t: T + e.id,
      held,
      flash: game.tick - e.flash < 6,
    };
    const big = e.kind === 'golem' ? 1.35 : e.kind === 'brute' ? 1.3 : 1;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(feetX, py + 15.4, 5.4 * big, 1.9 * big, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(feetX, feetY);
    drawEnemy(ctx, e.kind as EnemyArt, pose);
    ctx.restore();
    hpBars.push([feetX, feetY - 19 * big, e.hp / e.maxHp]);
    if (!e.cave && game.raid) {
      // Anel vermelho pulsante: os invasores se destacam no mapa durante o ataque.
      ctx.strokeStyle = `rgba(255,50,50,${0.5 + 0.4 * Math.sin(T * 8)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(feetX, feetY + 0.4, 8 * big, 3.4 * big, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (this.overlay.sel?.type === 'enemy' && this.overlay.sel.id === e.id) this.ring(feetX, feetY, '#ff5a5a', T);
    if (e.cave && e.kind === 'golem') lights.push([feetX, feetY - 12, 3 * TILE, 0.5]);
  }

  /** Pré-visualização das peças que serão colocadas: verde se cabem, vermelho se não. */
  private drawGhosts(r: Rect, lw: number): void {
    const { ctx, game } = this;
    const b = this.overlay.build!;
    const rx = Math.min(r.x0, r.x1);
    const ry = Math.min(r.y0, r.y1);
    const rx1 = Math.max(r.x0, r.x1);
    const ry1 = Math.max(r.y0, r.y1);
    const isFloor = b.kind >= 100;
    const [sw, sh] = isFloor ? [1, 1] : sizeRot(b.kind, b.rot);
    const m = isFloor ? { w: 1, h: 1, top: 0 } : structMetrics(b.kind, false, b.rot);
    let n = 0;
    for (let y = ry; y <= ry1 && n < 80; y += sh) {
      for (let x = rx; x <= rx1 && n < 80; x += sw) {
        n++;
        const ok = game.placementTiles(b.kind, x, y, b.rot) !== null;
        ctx.globalAlpha = ok ? 0.6 : 0.35;
        if (ok) blit(ctx, isFloor ? floorSprite(b.kind - 100) : structSprite(b.kind, false, b.rot), x * TILE, y * TILE - m.top);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = ok ? 'rgba(120,255,150,0.95)' : 'rgba(255,90,90,0.95)';
        ctx.lineWidth = 1.6 * lw;
        ctx.strokeRect(x * TILE + 0.5, y * TILE + 0.5, sw * TILE - 1, sh * TILE - 1);
      }
    }
  }

  /** Rota de ronda: linha tracejada com os pontos numerados. */
  private drawPatrol(T: number, lw: number): void {
    const { ctx, game } = this;
    const pts = game.squad.patrol;
    // Limite do território da colônia (aparece ao marcar ponto ou ronda).
    if (this.overlay.tool === 'patrol' || this.overlay.tool === 'rally') {
      const col = game.colony;
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#ffe27a';
      ctx.lineWidth = 1.4 * lw;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(col.x * TILE + 8, col.y * TILE + 8, col.r * TILE, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    if (pts.length === 0) return;
    const editing = this.overlay.tool === 'patrol';
    ctx.globalAlpha = editing ? 0.95 : 0.4;
    ctx.strokeStyle = '#4fd0ff';
    ctx.lineWidth = 1.4 * lw;
    ctx.setLineDash([4, 3]);
    ctx.lineDashOffset = -T * 6;
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x * TILE + 8, p.y * TILE + 8) : ctx.lineTo(p.x * TILE + 8, p.y * TILE + 8)));
    if (pts.length > 2) ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = 'bold 6px system-ui, sans-serif';
    ctx.textAlign = 'center';
    pts.forEach((p, i) => {
      ctx.beginPath();
      ctx.arc(p.x * TILE + 8, p.y * TILE + 8, 4.4, 0, Math.PI * 2);
      ctx.fillStyle = '#1c3a4a';
      ctx.fill();
      ctx.strokeStyle = '#4fd0ff';
      ctx.lineWidth = 1 * lw + 0.4;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillText(String(i + 1), p.x * TILE + 8, p.y * TILE + 10.2);
    });
    ctx.globalAlpha = 1;
  }

  private drawSelection(T: number, lw: number): void {
    const { ctx, game } = this;
    const sel = this.overlay.sel;
    if (!sel) return;
    const pulse = 0.6 + 0.4 * Math.sin(T * 6);
    if (sel.type === 'tile') {
      const w = game.world;
      const ba = game.bpAnchor(sel.idx);
      let tiles = ba >= 0 ? game.footprintAt(ba) : game.items.has(sel.idx) ? [] : w.footprint(sel.idx);
      if (tiles.length === 0) tiles = [sel.idx];
      const xs = tiles.map((t) => t % w.width);
      const ys = tiles.map((t) => Math.floor(t / w.width));
      const x = Math.min(...xs) * TILE;
      const y = Math.min(...ys) * TILE;
      const bw = (Math.max(...xs) - Math.min(...xs) + 1) * TILE;
      const bh = (Math.max(...ys) - Math.min(...ys) + 1) * TILE;
      ctx.strokeStyle = `rgba(255,255,255,${pulse})`;
      ctx.lineWidth = 2 * lw;
      ctx.strokeRect(x - 0.5, y - 0.5, bw + 1, bh + 1);
    } else if (sel.type === 'colonist') {
      const c = game.colonists.find((k) => k.id === sel.id);
      if (!c) return;
      const w = game.world;
      ctx.strokeStyle = 'rgba(125,255,154,0.8)';
      ctx.lineWidth = 1.2 * lw;
      ctx.setLineDash([3, 3]);
      ctx.lineDashOffset = -T * 8;
      ctx.beginPath();
      ctx.moveTo(c.x * TILE + 8, c.y * TILE + 8);
      let px = c.x;
      for (const i of c.path) {
        const nx = i % w.width;
        // Passagens por portal não viram uma linha atravessando o mapa.
        if (Math.abs(nx - px) > 2) ctx.moveTo(nx * TILE + 8, Math.floor(i / w.width) * TILE + 8);
        else ctx.lineTo(nx * TILE + 8, Math.floor(i / w.width) * TILE + 8);
        px = nx;
      }
      ctx.stroke();
      ctx.setLineDash([]);
      if (c.task && c.task.kind !== 'sleep' && c.task.kind !== 'guard' && c.task.kind !== 'wander') {
        ctx.strokeStyle = `rgba(255,226,122,${pulse})`;
        ctx.lineWidth = 1.6 * lw;
        ctx.strokeRect(c.task.tx * TILE + 1, c.task.ty * TILE + 1, TILE - 2, TILE - 2);
      }
    }
  }

  private drawBubble(text: string, x: number, y: number): void {
    const { ctx, dpr } = this;
    ctx.font = `${Math.round(13 * dpr)}px system-ui, "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    ctx.textAlign = 'center';
    const w = Math.max(22 * dpr, ctx.measureText(text).width + 10 * dpr);
    const h = 20 * dpr;
    const bx = x - w / 2;
    const by = y - h;
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.strokeStyle = 'rgba(30,25,40,0.9)';
    ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath();
    ctx.roundRect(bx, by, w, h, 8 * dpr);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 3 * dpr, by + h);
    ctx.lineTo(x, by + h + 4 * dpr);
    ctx.lineTo(x + 3 * dpr, by + h);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();
    ctx.fillStyle = '#000';
    ctx.fillText(text, x, by + h - 5 * dpr);
  }

  /** Sprites de luz pré-renderizados (um gradiente por quadro seria caro). */
  private static glow(color: string): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(64, 64, 6, 64, 64, 64);
    grad.addColorStop(0, color.replace('A', '1'));
    grad.addColorStop(0.55, color.replace('A', '0.55'));
    grad.addColorStop(1, color.replace('A', '0'));
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    return c;
  }
  private holeSprite = Renderer.glow('rgba(0,0,0,A)');
  private warmSprite = Renderer.glow('rgba(255,150,60,A)');

  /**
   * Escuridão da noite e do subsolo, com buracos de luz (fornalhas, tochas, colonos, cristais)
   * e brilho quente. Roda em resolução reduzida: é só um véu suave.
   */
  private drawLighting(hour: number, lights: Light[], scale: number, ox: number, oy: number, T: number, cave: boolean): void {
    const { ctx, lightCtx: lc } = this;
    const { dark, warm } = lighting(hour);
    if (!cave && warm > 0.01) {
      ctx.fillStyle = `rgba(255,140,50,${warm})`;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
    const veil = cave ? 0.84 : dark;
    if (veil <= 0.02) return;
    const k = this.light.width / this.canvas.width;
    lc.globalCompositeOperation = 'source-over';
    lc.globalAlpha = 1;
    lc.clearRect(0, 0, this.light.width, this.light.height);
    lc.fillStyle = cave ? 'rgba(3,4,12,0.86)' : `rgba(8,14,48,${veil})`;
    lc.fillRect(0, 0, this.light.width, this.light.height);
    lc.globalCompositeOperation = 'destination-out';
    const placed: Array<[number, number, number, number]> = [];
    for (const [wx, wy, r, strength] of lights) {
      const x = wx * scale - ox;
      const y = wy * scale - oy;
      const rad = r * scale;
      if (x < -rad || y < -rad || x > this.canvas.width + rad || y > this.canvas.height + rad) continue;
      lc.globalAlpha = strength;
      lc.drawImage(this.holeSprite, (x - rad) * k, (y - rad) * k, rad * 2 * k, rad * 2 * k);
      if (strength >= 0.8) placed.push([x, y, rad, strength]);
    }
    lc.globalAlpha = 1;
    ctx.drawImage(this.light, 0, 0, this.canvas.width, this.canvas.height);
    // Brilho quente ao redor das fontes de fogo.
    ctx.globalCompositeOperation = 'lighter';
    const f = 0.85 + 0.15 * Math.sin(T * 10);
    ctx.globalAlpha = 0.26 * f * (cave ? 1 : veil / 0.58);
    for (const [x, y, rad] of placed) {
      const r = rad * 0.55;
      ctx.drawImage(this.warmSprite, x - r, y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}

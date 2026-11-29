import { CENTER_X, CENTER_Y, STAIRS_X, STAIRS_Y } from '../sim/world';
import { SIDE_NAME, raidAnchor } from '../sim/combat';
import type { MineAccess, Stance } from '../sim/types';
import { ARCHETYPE_INFO, ELEMENT_INFO, SPELLS } from '../data/spells';
import { mageTitle } from '../sim/magic';
import { membersOf, rowClass } from '../sim/formation';
import { weaponOf } from '../sim/gear';
import { TOWER_ID } from '../data/structs';
import {
  CAT_NAME,
  CAT_ORDER,
  CROPS,
  FLOORS,
  FLOOR_BASE,
  ITEMS,
  ROLES,
  ROLE_ICON,
  ROLE_NAME,
  SEASONS,
  STATUS_NAMES,
  STRUCT_LIST,
  WORK_ICON,
  WORK_NAME,
  WORK_TYPES,
  RECIPE_BY_ID,
  buildable,
  recipesFor,
  type Buildable,
  type ItemType,
  type Role,
  type WorkType,
} from '../data/defs';
import { canRotate, sizeRot } from '../data/structs';
import type { Camera } from '../render/camera';
import { commandOptions, issueCommand } from '../sim/commands';
import { stackMax, isGear } from '../data/defs';
import { hasIngredients, recipeCost, recipeTitle } from '../sim/craft';
import {
  ticksPerSecond,
  TICKS_PER_MONTH,
  dayNumber,
  formatClock,
  isNight,
  isPlantingSeason,
  seasonOf,
  taskLabel,
  type Game,
} from '../sim/game';
import { efficiency } from '../sim/needs';
import { CHEST_SLOTS, STOCK_PRESETS } from '../sim/storage';
import { cardTile, describe, inspectAt, type Card } from './inspect';
import { floorIcon, heldIcon, itemIcon, structIcon } from './icons';
import { infoButton, infoHtml } from './info';
import { economyHtml, lettersHtml, sendPickHtml, villageHtml, villagesHtml } from './villages';
import { buyFrom, declareWar, giveGift, proposeAlliance, recruitCitizen, requestAid, requestPeace, sellTo, sendCitizen, strikeVillage } from '../sim/diplomacy';
import { answerLetter, pendingLetters } from '../sim/events';
import { beep } from './sound';
import { sfx, setVolume } from './audio';
import { resetSettings, setSetting, settings, type Settings } from './settings';
import { DAY_TICKS, Game as GameClass } from '../sim/game';
import { sameTool, toolLabel, ui, type Tool } from './state';

interface MenuItem {
  label: string | (() => string);
  icon?: string;
  /** Imagem do sprite (tem prioridade sobre o emoji). */
  sprite?: string;
  hint?: string | (() => string);
  run: () => void;
  active?: () => boolean;
  back?: boolean;
  /** Referência do botão ℹ️ do item. */
  info?: string;
}

type Tab = 'status' | 'stock' | 'economy' | 'units' | 'stats';
const TAB_NAMES: Record<Tab, string> = { status: 'Status', stock: 'Estoque', economy: 'Economia', units: 'Unidades', stats: 'Estatísticas' };
const SERIES = [
  { key: 'mood', name: 'Felicidade média', color: '#4cd964' },
  { key: 'pop', name: 'População', color: '#5ac8fa' },
  { key: 'wealth', name: 'Riqueza', color: '#ffcc00' },
] as const;

const BUILD_ICON: Record<string, string> = {
  wall_wood: '🪵',
  wall_stone: '🧱',
  wall_brick: '🧱',
  wall_iron: '⬛',
  fence: '🚧',
  window: '🪟',
  door_wood: '🚪',
  door_iron: '🚪',
  bed_hay: '🛏️',
  bed_wood: '🛏️',
  bed_comfy: '🛌',
  table: '🍽️',
  chair: '🪑',
  chest: '🧰',
  torch: '🔥',
  statue: '🗿',
  flowerpot: '🪴',
  rug: '🟪',
  crystal_statue: '💎',
  lantern: '🏮',
  mine_entrance: '⛏️',
  recruit_board: '📣',
  palisade: '🪵',
  battlement: '🏰',
  gate_wood: '🚪',
  gate_iron: '🚪',
  tower: '🗼',
  guard_post: '🚩',
  spikes: '🔱',
  ballista: '🏹',
  campfire: '🔥',
  workbench: '🛠️',
  sawmill: '🪚',
  furnace: '🏭',
  smithy: '⚒️',
  kitchen: '🍳',
  mill: '🌾',
  loom: '🧵',
  tannery: '🐄',
  masonry: '🧱',
  brewery: '🍺',
  medbench: '⚕️',
  floor_wood: '🟫',
  floor_stone: '⬜',
  floor_brick: '🟥',
};

const PAGE_TITLE: Record<string, string> = {
  orders: 'PEDIDOS',
  build: 'CONSTRUIR',
  'b-wall': 'PAREDES',
  'b-floor': 'PISOS',
  'b-furniture': 'MÓVEIS',
  'b-deco': 'DECORAÇÃO',
  'b-station': 'BANCADAS',
  'b-mine': 'MINA',
  'b-defense': 'DEFESA',
  'b-attract': 'ATRAIR GENTE',
  zones: 'ZONAS',
  military: 'MILITARES',
};

const STANCE_NAME: Record<Stance, string> = { hold: 'Segurar', defend: 'Defender', charge: 'Perseguir' };
const STANCE_SHORT: Record<Stance, string> = { hold: 'luta só perto', defend: 'raio de 12', charge: 'ataca tudo' };
const STANCE_HELP: Record<Stance, string> = {
  hold: 'Segurar: em alerta, os soldados ficam no ponto e só lutam com quem chega perto (5 tiles).',
  defend: 'Defender: em alerta, lutam contra invasores num raio de 12 tiles.',
  charge: 'Perseguir: em alerta, atacam qualquer invasor do mapa.',
};

const SCHOOL_NAME: Record<string, string> = { attack: 'Ataque', heal: 'Cura', control: 'Controle', support: 'Suporte', rare: 'Rara' };
const EXP_STATE: Record<string, string> = { gathering: 'Reunindo', descending: 'Descendo', exploring: 'Explorando', fighting: 'Em combate', returning: 'Voltando', holding: 'Em posição' };
const CLASS_ICON = ['🛡️', '✨', '🏹'];
/** Itens que deixam a colônia mais atraente: recrutamento, beleza e cultura. */
const ATTRACT_KEYS = ['recruit_board', 'bookshelf', 'banner', 'fountain', 'statue', 'crystal_statue', 'flowerpot', 'rug'];
const $ = (id: string) => document.getElementById(id)!;
const bar = (v: number, color: string) =>
  `<div class="bar"><div style="width:${Math.max(0, Math.min(100, v))}%;background:${color}"></div></div>`;
const face = (mood: number) => (mood >= 65 ? '😀' : mood >= 40 ? '😐' : '🙁');
const costText = (cost: Buildable['cost']) =>
  Object.keys(cost)
    .map((t) => `${cost[t]} ${ITEMS[t].name.toLowerCase()}`)
    .join(', ');

export interface HudHooks {
  save(): Promise<void>;
  newGame(): void;
  /** Anel de feedback no tile tocado. */
  ping(tx: number, ty: number, color?: string): void;
}

export class Hud {
  private items: Array<{ el: HTMLButtonElement; item: MenuItem }> = [];
  private modalRender: (() => string) | null = null;
  private modalHtml = '';
  private acts: Record<string, (d: DOMStringMap) => void> = {};
  private tab: Tab = 'status';
  private statIdx = 0;
  private toastTimer = 0;
  private lastSlow = 0;
  private overShown = false;
  private cardHtml = '';
  private onlyRole = false;
  private queueCmd = false;
  private resHtml = '';
  private mineShown = false;
  private alertHtml = '';
  private seenAlert = -1;
  private crewHtml = '';

  constructor(
    private game: Game,
    private camera: Camera,
    private hooks: HudHooks,
    private view: () => { w: number; h: number },
  ) {
    document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.game.speed = Number(btn.dataset.speed);
      }),
    );
    $('btn-events').addEventListener('click', () => this.openEvents());
    $('btn-game').addEventListener('click', () => this.openGameMenu());
    $('btn-home').addEventListener('click', () => {
      const v = this.view();
      this.camera.centerOn(this.game.colony.x, this.game.colony.y, v.w, v.h);
    });
    $('btn-depth').addEventListener('click', () => {
      const underground = this.camera.layer === 'cave';
      const v = this.view();
      if (underground) this.camera.centerOn(CENTER_X, CENTER_Y, v.w, v.h);
      else this.camera.centerOn(STAIRS_X, STAIRS_Y, v.w, v.h);
    });
    $('banner-x').addEventListener('click', () => this.setTool(null));
    $('banner-rot').addEventListener('click', () => this.rotateTool());
    $('alertbar').addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-open-letters]')) return this.openLetters();
      const act = (e.target as HTMLElement).closest<HTMLElement>('[data-go]')?.dataset.go;
      const g = this.game;
      const v = this.view();
      if (act === 'look' && g.raid) {
        const foe = g.enemies.find((f) => !f.cave);
        if ((g.raid.phase === 'active' || g.raid.village) && foe) this.camera.centerOn(foe.x, foe.y, v.w, v.h);
        else {
          const a = raidAnchor(g, g.raid.side);
          this.camera.centerOn(a.x, a.y, v.w, v.h);
        }
      } else if (act === 'draft') g.setDrafted(true);
    });
    $('res').addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-open="visitors"]')) this.openVisitors();
      if ((e.target as HTMLElement).closest('[data-open="mine"]')) this.openMine();
      if ((e.target as HTMLElement).closest('[data-open="letters"]')) this.openLetters();
      if ((e.target as HTMLElement).closest('[data-open="economy"]')) {
        this.tab = 'economy';
        this.openColony();
      }
    });
    $('crew').addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-crew]');
      const c = el && this.game.colonists.find((k) => k.id === Number(el.dataset.crew));
      if (!c) return;
      ui.sel = { type: 'colonist', id: c.id };
      const v = this.view();
      this.camera.centerOn(c.x, c.y, v.w, v.h);
    });
    $('card-x').addEventListener('click', () => (ui.sel = null));
    const onInfo = (e: Event): void => {
      const inf = (e.target as HTMLElement).closest<HTMLElement>('[data-info]');
      if (inf) this.openInfo(inf.dataset.info!);
    };
    $('card-body').addEventListener('click', onInfo);
    $('topbar').addEventListener('click', onInfo);
    $('card-actions').addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-card]');
      if (el) this.cardAction(el.dataset.card!);
    });
    $('modal').addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.id === 'modal') return this.closeModal();
      const inf = t.closest<HTMLElement>('[data-info]');
      if (inf) {
        e.stopPropagation();
        return this.openInfo(inf.dataset.info!);
      }
      const el = t.closest<HTMLElement>('[data-act]');
      if (!el) return;
      const act = el.dataset.act!;
      if (act === 'close') return this.closeModal();
      this.acts[act]?.(el.dataset);
      this.refreshModal(true);
    });
    this.showPage('main');
  }

  // ------------------------------------------------------------ menu lateral

  private tool(label: string, icon: string, t: Tool, hint?: string, sprite?: string, info?: string): MenuItem {
    return { label, icon, sprite, hint, info, run: () => this.setTool(t), active: () => sameTool(ui.tool, t) };
  }

  private buildItems(filter: (b: Buildable) => boolean, floors = false): MenuItem[] {
    const list: Buildable[] = floors ? Object.values(FLOORS) : STRUCT_LIST.filter(filter);
    return list.map((b) =>
      this.tool(
        b.name,
        BUILD_ICON[b.key] ?? '🏠',
        { kind: 'build', struct: floors ? FLOOR_BASE + b.id : b.id },
        costText(b.cost) + (b.size && (b.size[0] > 1 || b.size[1] > 1) ? ` · ${b.size[0]}×${b.size[1]}` : ''),
        floors ? floorIcon(b.id) : structIcon(b.id),
        floors ? `floor:${b.id}` : `struct:${b.id}`,
      ),
    );
  }

  private pages(): Record<string, { parent: string | null; items: MenuItem[] }> {
    const g = this.game;
    const sub = (title: string, icon: string, page: string): MenuItem => ({ label: title, icon, run: () => this.showPage(page) });
    const back = (to: string): MenuItem => ({ label: '←', run: () => this.showPage(to), back: true });
    return {
      main: {
        parent: null,
        items: [
          sub('Pedidos', '📋', 'orders'),
          sub('Construir', '🔨', 'build'),
          sub('Zonas', '🗺️', 'zones'),
          { label: 'Colônia', icon: '🏠', run: () => this.openColony() },
          { label: 'Aldeias', icon: '🏘️', run: () => this.openVillages() },
          sub('Militares', '⚔️', 'military'),
          { label: 'Missão', icon: '🎯', run: () => this.openMission() },
        ],
      },
      orders: {
        parent: 'main',
        items: [
          back('main'),
          this.tool('Cortar', '🪓', { kind: 'chop' }, 'árvores', heldIcon('axe')),
          this.tool('Minerar', '⛏️', { kind: 'mine' }, 'pedra e minérios', heldIcon('pickaxe')),
          this.tool('Pescar', '🎣', { kind: 'fish' }, 'margem da água', heldIcon('rod')),
          this.tool('Caçar', '🏹', { kind: 'hunt' }, 'animais selvagens', heldIcon('bow', '#a8743c')),
          this.tool('Demolir', '💥', { kind: 'demolish' }, 'estruturas da área'),
          this.tool('Cancelar', '❌', { kind: 'cancel' }, 'ordens e obras'),
        ],
      },
      build: {
        parent: 'main',
        items: [
          back('main'),
          sub('Paredes', '🧱', 'b-wall'),
          sub('Pisos', '🟫', 'b-floor'),
          sub('Móveis', '🛏️', 'b-furniture'),
          sub('Decoração', '🪴', 'b-deco'),
          sub('Bancadas', '🛠️', 'b-station'),
          sub('Atrair gente', '📣', 'b-attract'),
          sub('Defesa', '🏰', 'b-defense'),
          sub('Mina', '⛏️', 'b-mine'),
        ],
      },
      'b-wall': { parent: 'build', items: [back('build'), ...this.buildItems((b) => b.cat === 'wall')] },
      'b-floor': { parent: 'build', items: [back('build'), ...this.buildItems(() => true, true)] },
      'b-furniture': { parent: 'build', items: [back('build'), ...this.buildItems((b) => b.cat === 'furniture')] },
      'b-deco': { parent: 'build', items: [back('build'), ...this.buildItems((b) => b.cat === 'deco')] },
      'b-attract': { parent: 'build', items: [back('build'), ...this.buildItems((b) => ATTRACT_KEYS.includes(b.key))] },
      'b-defense': { parent: 'build', items: [back('build'), ...this.buildItems((b) => b.cat === 'defense')] },
      'b-mine': { parent: 'build', items: [back('build'), ...this.buildItems((b) => b.cat === 'mine' && !b.hidden)] },
      'b-station': { parent: 'build', items: [back('build'), ...this.buildItems((b) => b.cat === 'station')] },
      zones: {
        parent: 'main',
        items: [
          back('main'),
          ...STOCK_PRESETS.map((p, k) =>
            this.tool(k === 0 ? 'Estoque' : `Estoque: ${p.name}`, p.icon, { kind: 'zone', what: 'stock', crop: k }, k === 0 ? 'guarda tudo (vale por cima de baús)' : 'só esta categoria'),
          ),
          this.tool('Floresta', '🌲', { kind: 'zone', what: 'forest', crop: 11 }, 'replantar árvores'),
          {
            label: 'Fazenda',
            icon: '🌾',
            run: () => this.openCropPicker(),
            active: () => ui.tool?.kind === 'zone' && ui.tool.what === 'farm',
          },
          this.tool('Apagar', '🧽', { kind: 'zone', what: 'erase', crop: 0 }),
        ],
      },
      military: {
        parent: 'main',
        items: [
          back('main'),
          {
            label: () => (g.squad.drafted ? 'Alerta ATIVO' : 'Alerta'),
            icon: '🚨',
            hint: () => (g.squad.drafted ? 'toque p/ dispensar' : 'soldados em posição'),
            run: () => g.setDrafted(!g.squad.drafted),
            active: () => g.squad.drafted,
          },
          {
            label: () => `Postura: ${STANCE_NAME[g.squad.stance]}`,
            icon: '⚔️',
            hint: () => STANCE_SHORT[g.squad.stance],
            run: () => {
              const order: Stance[] = ['hold', 'defend', 'charge'];
              g.setStance(order[(order.indexOf(g.squad.stance) + 1) % 3]);
              this.toast(STANCE_HELP[g.squad.stance]);
            },
          },
          this.tool('Ponto', '🚩', { kind: 'rally' }, 'toque; de novo remove'),
          {
            label: 'Tirar ponto',
            icon: '❎',
            hint: () => (g.squad.rally ? 'remove o ponto' : 'nenhum ponto'),
            run: () => {
              g.setRally(null);
              this.toast('Ponto de encontro removido');
            },
          },
          this.tool('Ronda', '🧭', { kind: 'patrol' }, 'toque nos pontos'),
          {
            label: () => (g.squad.patrolOn ? 'Patrulha: ligada' : 'Patrulha: off'),
            icon: '👣',
            hint: 'soldados ociosos',
            run: () => {
              g.squad.patrolOn = !g.squad.patrolOn;
              this.toast(g.squad.patrolOn ? 'Soldados ociosos vão patrulhar' : 'Patrulha desligada');
            },
            active: () => g.squad.patrolOn,
          },
          {
            label: 'Limpar ronda',
            icon: '🧹',
            hint: () => `${g.squad.patrol.length} ponto(s)`,
            run: () => {
              g.squad.patrol = [];
              this.toast('Ronda limpa: patrulha pelas torres, postos e portões');
            },
          },
          { label: 'Mina', icon: '⛏️', hint: () => (g.mineBuilt ? { closed: 'fechada', military: 'só militares', miners: 'mineradores', open: 'liberada' }[g.mineAccess] : 'não construída'), run: () => this.openMine() },
          { label: 'Esquadrão', icon: '🛡️', run: () => this.openSquad() },
        ],
      },
    };
  }

  private showPage(name: string): void {
    this.setTool(null);
    const menu = $('menu');
    menu.innerHTML = '';
    menu.scrollTop = 0;
    this.items = [];
    const trail: string[] = [];
    for (let n: string | null = name, pages = this.pages(); n; n = pages[n].parent) {
      if (PAGE_TITLE[n]) trail.unshift(PAGE_TITLE[n]);
    }
    $('crumb').textContent = trail.join(' › ');
    for (const item of this.pages()[name].items) {
      const el = document.createElement('button');
      if (item.back) el.classList.add('back');
      el.addEventListener('click', (e) => {
        const i = (e.target as HTMLElement).closest<HTMLElement>('[data-info]');
        if (i) {
          e.stopPropagation();
          this.openInfo(i.dataset.info!);
          return;
        }
        item.run();
      });
      menu.appendChild(el);
      this.items.push({ el, item });
    }
    this.updateMenu();
  }

  private updateMenu(): void {
    for (const { el, item } of this.items) {
      const label = typeof item.label === 'function' ? item.label() : item.label;
      const icon = item.sprite ? `<img class="ic" src="${item.sprite}" alt="" />` : item.icon ? `<span class="ic">${item.icon}</span>` : '';
      const hint = typeof item.hint === 'function' ? item.hint() : item.hint;
      const html = `${icon}${label}${hint ? `<small>${hint}</small>` : ''}${item.info ? infoButton(item.info) : ''}`;
      if (el.innerHTML !== html) el.innerHTML = html;
      el.classList.toggle('active', !!item.active?.());
    }
  }

  setTool(t: Tool | null): void {
    ui.tool = t;
    ui.drag = null;
    ui.commandFor = null;
    $('banner').classList.toggle('show', !!t);
    this.refreshBanner();
  }

  /** Texto da faixa da ferramenta e botão de girar (só para peças não quadradas). */
  private refreshBanner(): void {
    const t = ui.tool;
    const rotBtn = $('banner-rot');
    rotBtn.style.display = 'none';
    if (!t) return;
    if (t.kind === 'build' && t.struct < 100 && canRotate(t.struct)) {
      const [w, h] = sizeRot(t.struct, t.rot ?? 0);
      $('banner-text').textContent = `${toolLabel(t)} (${w}×${h}): toque no canto superior esquerdo`;
      rotBtn.style.display = '';
      return;
    }
    $('banner-text').textContent = `${toolLabel(t)}: ${t.kind === 'rally' || t.kind === 'patrol' ? 'toque no mapa' : 'arraste sobre o mapa'}`;
  }

  /** Gira a peça escolhida (beds, mesas e bancadas passam de 1×2 para 2×1 e vice-versa). */
  rotateTool(): void {
    const t = ui.tool;
    if (t?.kind !== 'build' || !canRotate(t.struct)) return;
    t.rot = t.rot ? 0 : 1;
    this.refreshBanner();
  }

  /** Próximo toque no mapa escolhe o alvo da ordem para este colono. */
  private startCommandMode(id: number): void {
    const c = this.game.colonists.find((k) => k.id === id);
    if (!c) return;
    this.setTool(null);
    ui.commandFor = id;
    $('banner').classList.add('show');
    $('banner-text').textContent = `Comandar ${c.name}: toque no alvo (item, árvore, obra, bancada, chão…)`;
  }

  toast(msg: string): void {
    if (!settings.toasts) return;
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.remove('show'), 2200);
  }

  // ------------------------------------------------------------ toques no mapa

  tap(tx: number, ty: number): void {
    const g = this.game;
    if (ui.commandFor !== null) {
      const id = ui.commandFor;
      this.setTool(null);
      if (g.world.inBounds(tx, ty)) {
        this.hooks.ping(tx, ty, '#ffe27a');
        this.openCommandOptions(id, cardTile(g, g.world.index(tx, ty)));
      }
      return;
    }
    const sel = inspectAt(g, tx, ty);
    ui.sel = sel;
    this.hooks.ping(tx, ty, sel?.type === 'enemy' ? '#ff5a5a' : sel?.type === 'animal' ? '#ffd23f' : '#ffffff');
  }

  private cardAction(act: string): void {
    const g = this.game;
    const sel = ui.sel;
    if (!sel) return;
    const idx = sel.type === 'tile' ? cardTile(g, sel.idx) : -1;
    if (act === 'huntMark' || act === 'huntCancel') {
      const an = g.animals.find((k) => k.id === (sel as { id: number }).id);
      if (an) {
        an.marked = act === 'huntMark';
        this.toast(an.marked ? 'Marcado para caça. Colonos com a função Pesca/Caça vão atrás.' : 'Caça cancelada');
      }
      return;
    }
    const w = g.world;
    const one = (): { x0: number; y0: number; x1: number; y1: number } => ({
      x0: idx % w.width,
      y0: Math.floor(idx / w.width),
      x1: idx % w.width,
      y1: Math.floor(idx / w.width),
    });
    switch (act) {
      case 'cancelBp':
        g.cancelBlueprint(idx);
        this.toast('Construção cancelada. Materiais devolvidos.');
        break;
      case 'demolish':
        g.demolish(idx);
        this.toast('Estrutura demolida. Materiais devolvidos.');
        break;
      case 'removeFloor':
        g.removeFloor(idx);
        this.toast('Piso removido. Materiais devolvidos.');
        break;
      case 'cancelDes':
        g.cancelDesignation(idx);
        this.toast('Ordem cancelada');
        break;
      case 'markChop':
        g.designate('chop', one());
        this.toast('Marcada para cortar');
        break;
      case 'markMine':
        g.designate('mine', one());
        this.toast('Marcada para minerar');
        break;
      case 'markFish':
        this.toast(g.designate('fish', one()) ? 'Ponto de pesca marcado' : 'Sem margem acessível aqui');
        break;
      case 'eraseZone':
        g.paintZone('erase', 0, one());
        this.toast('Zona apagada');
        break;
      case 'bills':
        this.openBills(idx);
        break;
      case 'send':
        this.openChooseColonist(idx);
        break;
      case 'recruit':
        this.openRecruit();
        break;
      case 'grimoire':
        if (sel.type === 'colonist') this.openGrimoire(sel.id);
        break;
      case 'assignPost':
        this.openAssignPost(idx);
        break;
      case 'freePost': {
        const who = g.colonists.find((k) => k.post === idx);
        if (who) g.assignPost(who.id, -1);
        this.toast('Posto liberado');
        break;
      }
      case 'clearPost':
        if (sel.type === 'colonist') {
          g.assignPost(sel.id, -1);
          this.toast('Posto liberado');
        }
        break;
      case 'openChest':
        this.openChest(idx);
        break;
      case 'bodyPref':
        if (sel.type === 'colonist') {
          const c = g.colonists.find((k) => k.id === sel.id);
          if (c) {
            c.bodyPref = c.bodyPref === 'auto' ? 'bag' : c.bodyPref === 'bag' ? 'armor' : 'auto';
            c.equipCheck = 0;
            this.toast(c.bodyPref === 'bag' ? 'Vai usar bolsa no lugar da armadura (precisa do nível)' : c.bodyPref === 'armor' ? 'Vai usar armadura, sem bolsa' : 'Automático: soldados usam armadura; carregadores, bolsa');
          }
        }
        break;
      case 'releaseBed':
        g.assignBed(idx, null);
        this.toast('Cama liberada');
        break;
      case 'assignBed':
        this.openAssignBed(idx);
        break;
      case 'command':
        if (sel.type === 'colonist') this.startCommandMode(sel.id);
        break;
      case 'work':
        if (sel.type === 'colonist') this.openWork(sel.id);
        break;
      case 'cancelTask':
        if (sel.type === 'colonist') {
          g.cancelColonistTask(sel.id);
          this.toast('Tarefa e ordens canceladas');
        }
        break;
      case 'villageOf':
        if (sel.type === 'npc') {
          const n = g.npcs.find((k) => k.id === sel.id);
          const v = n && g.villages[n.village - 1];
          if (v) {
            if (!v.discovered) v.discovered = true;
            this.openVillages(v.id);
          }
        }
        break;
      case 'villageTile':
        if (sel.type === 'tile') {
          const v = g.villages[g.villageAt[sel.idx] - 1];
          if (v?.discovered) this.openVillages(v.id);
        }
        break;
      case 'toggleSquad':
        if (sel.type === 'colonist') g.toggleSquadMember(sel.id);
        break;
      case 'focus':
        if (sel.type === 'colonist') {
          const c = g.colonists.find((k) => k.id === sel.id);
          if (c) this.camera.centerOn(c.x, c.y, this.view().w, this.view().h);
        }
        break;
    }
    this.cardHtml = '';
    this.updateCard();
  }

  // ------------------------------------------------------------ modais

  private openModal(render: () => string, acts: Record<string, (d: DOMStringMap) => void> = {}): void {
    this.modalRender = render;
    this.acts = acts;
    this.modalHtml = '';
    $('modal').classList.add('show');
    this.refreshModal(true);
  }

  /** Painel ℹ️: o que é, para que serve e como conseguir. Navega entre itens e volta ao menu anterior. */
  openInfo(ref: string): void {
    const prev = this.modalRender ? { render: this.modalRender, acts: this.acts } : null;
    const trail = [ref];
    this.openModal(
      () => `${infoHtml(trail[trail.length - 1])}<div class="grid3" style="margin-top:12px"><button class="big" data-act="back">${trail.length > 1 || prev ? '← Voltar' : 'Fechar'}</button></div>`,
      {
        info: (d) => {
          trail.push(d.ref!);
          $('modal-body').scrollTop = 0;
        },
        back: () => {
          if (trail.length > 1) trail.pop();
          else if (prev) this.openModal(prev.render, prev.acts);
          else this.closeModal();
        },
      },
    );
  }

  /** Aldeias: mapa-múndi, lista, ficha (diplomacia e comércio) e envio de colonos. */
  openVillages(startAt = 0): void {
    const g = this.game;
    type V = { kind: 'list' } | { kind: 'village'; id: number } | { kind: 'pick'; id: number };
    let view: V = startAt > 0 ? { kind: 'village', id: startAt } : { kind: 'list' };
    const go = (v: V): void => {
      view = v;
      $('modal-body').scrollTop = 0;
    };
    const vil = (d: DOMStringMap) => g.villages[Number(d.v) - 1];
    const act = (d: DOMStringMap, fn: (v: ReturnType<typeof vil>) => string): void => {
      const v = vil(d);
      if (v) this.toast(fn(v));
    };
    this.openModal(
      () => (view.kind === 'list' ? villagesHtml(g) : view.kind === 'village' ? villageHtml(g, view.id) : sendPickHtml(g, view.id)),
      {
        vopen: (d) => go({ kind: 'village', id: Number(d.v) }),
        vlist: () => go({ kind: 'list' }),
        vhome: () => {
          const v = this.view();
          this.camera.centerOn(g.colony.x, g.colony.y, v.w, v.h);
          this.closeModal();
        },
        poigo: (d) => {
          const poi = g.pois.find((k) => k.id === Number(d.id));
          if (!poi) return;
          const vw = this.view();
          this.camera.centerOn(poi.x, poi.y, vw.w, vw.h);
          this.closeModal();
        },
        vgo: (d) => {
          const v = vil(d);
          if (!v) return;
          const vw = this.view();
          this.camera.centerOn(v.x, v.y, vw.w, vw.h);
          this.closeModal();
        },
        vbuy: (d) => act(d, (v) => buyFrom(g, v, d.item!, Number(d.n))),
        vsell: (d) => act(d, (v) => sellTo(g, v, d.item!, Number(d.n))),
        vgift: (d) => act(d, (v) => giveGift(g, v, d.kind as 'coins' | 'wanted')),
        vaid: (d) => act(d, (v) => requestAid(g, v)),
        vally: (d) => act(d, (v) => proposeAlliance(g, v)),
        vwar: (d) => act(d, (v) => declareWar(g, v)),
        vpeace: (d) => act(d, (v) => requestPeace(g, v)),
        vrecruit: (d) => act(d, (v) => recruitCitizen(g, v)),
        vstrike: (d) => act(d, (v) => strikeVillage(g, v)),
        vsendpick: (d) => go({ kind: 'pick', id: Number(d.v) }),
        vsend: (d) => {
          const v = vil(d);
          if (!v) return;
          this.toast(sendCitizen(g, v, Number(d.id)));
          go({ kind: 'village', id: v.id });
        },
      },
    );
  }

  /** Cartas das aldeias (ultimatos, propostas, convites, pedidos de ajuda...). */
  openLetters(): void {
    const g = this.game;
    for (const l of pendingLetters(g)) l.read = true;
    this.openModal(() => lettersHtml(g), {
      lans: (d) => this.toast(answerLetter(g, Number(d.id), d.opt!)),
    });
  }

  /** Há um menu aberto? (usado pela opção de pausar com menus.) */
  modalOpen(): boolean {
    return this.modalRender !== null;
  }

  closeModal(): void {
    this.modalRender = null;
    const mb = $('modal-body');
    mb.oninput = null;
    mb.onchange = null;
    $('modal').classList.remove('show');
  }

  private refreshModal(force = false): void {
    if (!this.modalRender) return;
    const html = this.modalRender();
    if (force || html !== this.modalHtml) {
      const body = $('modal-body');
      const top = body.scrollTop;
      this.modalHtml = html;
      body.innerHTML = html;
      body.scrollTop = top;
    }
  }

  /** Conteúdo do baú: pilhas, filtro de categoria e retirada de itens. */
  openChest(idx: number): void {
    const g = this.game;
    if (g.villageAt[idx] !== 0) {
      this.toast('Isso pertence a uma aldeia.');
      return;
    }
    const render = (): string => {
      if (!g.isChest(idx)) return '<h2>Baú removido</h2>';
      const list = g.chests.get(idx) ?? [];
      const owner = g.chestOwner(idx);
      const oc = owner >= 0 ? g.colonists.find((k) => k.id === owner) : undefined;
      const kind = owner >= 0 ? `Armário pessoal de ${oc?.name ?? '—'}: guarda comida, café e equipamentos que ${oc ? 'ele(a)' : 'o dono'} usa. Outros colonos não mexem.` : g.cache.store.includes(idx) ? (g.world.zone[idx] === 1 ? 'Baú de estoque vinculado à zona (pintada por cima dele): colonos guardam aqui os itens e ele segue o filtro da zona.' : 'Baú de estoque: colonos guardam aqui os itens soltos da zona de estoque.') : 'Baú avulso: pinte uma zona de Estoque por cima dele (ou perto, até 2 tiles) para os colonos o encherem.';
      const preset = g.chestPreset.get(idx) ?? 0;
      const chips =
        owner >= 0
          ? ''
          : `<div class="sec">Aceita</div><div class="chips">${STOCK_PRESETS.map(
              (p, k) => `<button class="chip ${preset === k ? 'on' : ''}" data-act="cpreset" data-k="${k}">${p.icon} ${p.name}</button>`,
            ).join('')}</div>`;
      const rows = list
        .map(
          (it, k) =>
            `<div class="slot"><img class="ii" src="${itemIcon(it.type)}" alt="" /><span>${ITEMS[it.type].name}${isGear(it.type) && it.dur !== undefined ? ` <small>dur ${Math.round(it.dur)}</small>` : ''}</span><b>${it.count}${isGear(it.type) ? '' : `/${stackMax(it.type)}`}</b>${infoButton(`item:${it.type}`)}<button data-act="cdrop" data-k="${k}">Soltar</button></div>`,
        )
        .join('');
      return `<h2>Baú <small>${list.length}/${CHEST_SLOTS} pilhas</small></h2>${bar((list.length / CHEST_SLOTS) * 100, list.length >= CHEST_SLOTS ? '#e44' : '#6fb7ff')}
        <p class="hint">${kind}</p>${chips}
        <div class="sec">Conteúdo</div>${rows || '<p class="hint">Vazio.</p>'}
        <div class="grid3" style="margin-top:8px">${list.length > 1 ? '<button class="big" data-act="csort">🗂️ Organizar</button>' : ''}${list.length ? '<button class="big danger" data-act="cclear">Esvaziar no chão</button>' : ''}</div>`;
    };
    const spill = (k: number | null): void => {
      const list = g.chests.get(idx);
      if (!list) return;
      const w = g.world;
      const take = k === null ? [...list] : [list[k]];
      for (const it of take) {
        if (!it) continue;
        g.takeAt(idx, it.type, it.count);
        g.placeItem(it.type, it.count, idx % w.width, Math.floor(idx / w.width), it.dur);
      }
    };
    this.openModal(render, {
      cpreset: (d) => {
        g.chestPreset.set(idx, Number(d.k));
        if (g.world.zone[idx] === 1) g.world.zoneCrop[idx] = Number(d.k); // zona e baú andam juntos
      },
      csort: () => {
        g.sortChest(idx);
        this.toast('Baú organizado');
      },
      cdrop: (d) => spill(Number(d.k)),
      cclear: () => spill(null),
    });
  }

  private openAssignBed(bed: number): void {
    const g = this.game;
    this.openModal(
      () =>
        `<h2>Dar a cama a…</h2><div class="grid3">${g.colonists
          .map((c) => `<button class="big" data-act="own" data-id="${c.id}">${c.name}</button>`)
          .join('')}</div>`,
      {
        own: (d) => {
          g.assignBed(bed, Number(d.id));
          this.closeModal();
          this.toast('Cama atribuída');
        },
      },
    );
  }

  private openCropPicker(): void {
    this.openModal(
      () =>
        `<h2>Escolha a cultura</h2><div class="grid3">${Object.entries(CROPS)
          .filter(([k]) => Number(k) !== 11)
          .map(([k, c]) => {
            const days = Math.round((c.grow / DAY_TICKS) * 10) / 10;
            return `<button class="big" data-act="crop" data-crop="${k}">${c.name}${infoButton(`item:${c.item}`)}<small>${days} dia(s) · rende ${c.yield}× ${ITEMS[c.item].name.toLowerCase()}</small></button>`;
          })
          .join('')}</div><p class="hint">Só se planta na primavera e no verão. No inverno nada cresce.</p>`,
      {
        crop: (d) => {
          this.closeModal();
          this.setTool({ kind: 'zone', what: 'farm', crop: Number(d.crop) });
        },
      },
    );
  }

  // ---- produção em bancadas

  private openBills(idx: number): void {
    const g = this.game;
    const render = (): string => {
      const kind = g.world.structure[idx];
      if (!kind) return '<h2>Bancada removida</h2>';
      const bills = g.bills.get(idx) ?? [];
      const rows = bills
        .map((b) => {
          const rec = RECIPE_BY_ID[b.recipe];
          const ok = hasIngredients(g, rec);
          const mode = (m: string, label: string) =>
            `<button class="chip ${b.mode === m ? 'on' : ''}" data-act="bmode" data-id="${b.id}" data-mode="${m}">${label}</button>`;
          return `<div class="bill ${b.paused ? 'paused' : ''}">
             <div class="bh"><b>${recipeTitle(rec)}</b>${infoButton(`item:${Object.keys(rec.out)[0]}`)}<button data-act="bdel" data-id="${b.id}">✕</button></div>
            <div class="bm">${mode('count', 'Fazer')}${mode('until', 'Manter')}${mode('forever', 'Sempre')}
              ${b.mode === 'forever' ? '' : `<button data-act="bdec" data-id="${b.id}">−</button><b>${b.amount}</b><button data-act="binc" data-id="${b.id}">+</button>`}
              <button data-act="bpause" data-id="${b.id}">${b.paused ? '▶' : '⏸'}</button></div>
            <small class="${ok ? '' : 'lack'}">${ok ? 'Pronta' : 'Faltam ingredientes'} · usa ${recipeCost(rec)} · feitos ${b.done}</small>
          </div>`;
        })
        .join('');
      return `<h2>${buildable(kind).name} ${infoButton(`struct:${kind}`)}</h2>
        <p class="hint">Cada produção é executada por um colono com o trabalho da bancada ligado. "Fazer N" produz N vezes; "Manter N" produz enquanto houver menos de N em estoque.</p>
        ${rows || '<p class="hint">Nenhuma produção ainda.</p>'}
        <button class="big" data-act="badd">+ Nova produção</button>`;
    };
    const find = (d: DOMStringMap) => g.bills.get(idx)?.find((b) => b.id === Number(d.id));
    this.openModal(render, {
      badd: () => this.openRecipes(idx),
      bdel: (d) => g.removeBill(idx, Number(d.id)),
      bpause: (d) => {
        const b = find(d);
        if (b) g.updateBill(idx, b.id, { paused: !b.paused });
      },
      bmode: (d) => {
        const b = find(d);
        if (b) g.updateBill(idx, b.id, { mode: d.mode as 'count' | 'until' | 'forever' });
      },
      binc: (d) => {
        const b = find(d);
        if (b) g.updateBill(idx, b.id, { amount: b.amount + (b.amount >= 10 ? 5 : 1) });
      },
      bdec: (d) => {
        const b = find(d);
        if (b) g.updateBill(idx, b.id, { amount: b.amount - (b.amount > 10 ? 5 : 1) });
      },
    });
  }

  private openRecipes(idx: number): void {
    const g = this.game;
    const kind = g.world.structure[idx];
    this.openModal(
      () =>
        `<h2>Nova produção · ${buildable(kind).name} ${infoButton(`struct:${kind}`)}</h2><div class="recs">${recipesFor(kind)
          .map((r) => {
            const cost = Object.keys(r.in)
              .map((t) => `<span class="${g.countItem(t) >= (r.in[t] ?? 0) ? '' : 'lack'}">${r.in[t]} ${ITEMS[t].name.toLowerCase()} (${g.countItem(t)})</span>`)
              .join(', ');
            return `<button class="rec" data-act="radd" data-rid="${r.id}"><b>${recipeTitle(r)}</b>${infoButton(`item:${Object.keys(r.out)[0]}`)}<small>${cost} · ${(r.work / 10).toFixed(0)}s</small></button>`;
          })
          .join('')}</div><button class="big" data-act="back">Voltar</button>`,
      {
        radd: (d) => {
          g.addBill(idx, d.rid!);
          this.openBills(idx);
        },
        back: () => this.openBills(idx),
      },
    );
  }

  // ---- funções e ordens para colonos

  private openWork(id: number): void {
    const g = this.game;
    this.openModal(
      () => {
        const c = g.colonists.find((k) => k.id === id);
        if (!c) return '<h2>Colono não encontrado</h2>';
        const chip = (on: boolean, act: string, data: string, label: string) =>
          `<button class="chip ${on ? 'on' : ''}" data-act="${act}" ${data}>${label}</button>`;
        const eff = efficiency(c);
        const rows = WORK_TYPES.map((w) => {
          const cells = [0, 1, 2, 3]
            .map((p) => chip(c.work[w] === p, 'pr', `data-w="${w}" data-p="${p}"`, p === 0 ? 'Off' : String(p)))
            .join('');
          return `<div class="wrow"><span>${WORK_ICON[w]} ${WORK_NAME[w]}</span><div>${cells}</div></div>`;
        }).join('');
        return `<h2>${c.name} · ${ROLE_ICON[c.role]} ${ROLE_NAME[c.role]}</h2>
          <p class="hint">Desempenho atual: ${Math.round(eff.mult * 100)}%${eff.notes.length ? ' (' + eff.notes.map(([l]) => l).join(', ') + ')' : ''}.</p>
          <div class="sec">Função fixa</div>
          <div class="chips">${ROLES.map((r) => chip(c.role === r, 'role', `data-role="${r}"`, `${ROLE_ICON[r]} ${ROLE_NAME[r]}`)).join('')}</div>
          <div class="chips">${chip(this.onlyRole, 'only', '', this.onlyRole ? '✔ Só essa função (desliga o resto)' : 'Só essa função (desliga o resto)')}</div>
          <div class="sec">Prioridade de cada trabalho (1 = mais importante, Off = nunca faz)</div>
          ${rows}
          <div class="sec">Foco temporário (só faz este tipo de trabalho)</div>
          <div class="chips">${chip(c.focus === null, 'focus', 'data-w=""', 'Nenhum')}${WORK_TYPES.map((w) => chip(c.focus === w, 'focus', `data-w="${w}"`, `${WORK_ICON[w]} ${WORK_NAME[w]}`)).join('')}</div>`;
      },
      {
        role: (d) => g.setRole(id, d.role as Role, this.onlyRole),
        only: () => (this.onlyRole = !this.onlyRole),
        pr: (d) => g.setWorkPriority(id, d.w as WorkType, Number(d.p)),
        focus: (d) => g.setFocus(id, d.w ? (d.w as WorkType) : null),
      },
    );
  }

  private openChooseColonist(idx: number): void {
    const g = this.game;
    this.openModal(
      () =>
        `<h2>Qual colono?</h2><div class="units">${g.colonists
          .map(
            (c) => `<button class="unit" data-act="pick" data-id="${c.id}"><b>${ROLE_ICON[c.role]} ${c.name}</b><small>${taskLabel(c)} · ${Math.round(efficiency(c).mult * 100)}%</small></button>`,
          )
          .join('')}</div>`,
      { pick: (d) => this.openCommandOptions(Number(d.id), idx) },
    );
  }

  private openCommandOptions(colId: number, idx: number): void {
    const g = this.game;
    const c = g.colonists.find((k) => k.id === colId);
    if (!c) return;
    const options = commandOptions(g, c, idx);
    this.openModal(
      () => `<h2>Ordem para ${c.name}</h2>
        ${options.length ? '' : '<p class="hint">Nada a fazer aí.</p>'}
        <div class="recs">${options.map((o, i) => `<button class="rec" data-act="opt" data-i="${i}"><b>${o.label}</b></button>`).join('')}</div>
        <div class="chips"><button class="chip ${this.queueCmd ? 'on' : ''}" data-act="queue">${this.queueCmd ? '✔ ' : ''}Adicionar à fila (em vez de substituir)</button></div>`,
      {
        queue: () => (this.queueCmd = !this.queueCmd),
        opt: (d) => {
          const o = options[Number(d.i)];
          if (!o) return;
          issueCommand(g, c, o.cmd, this.queueCmd);
          this.closeModal();
          this.toast(`${c.name}: ordem recebida`);
          ui.sel = { type: 'colonist', id: c.id };
        },
      },
    );
  }

  // ---- colônia

  private openColony(): void {
    const acts: Record<string, (d: DOMStringMap) => void> = {
      tab: (d) => (this.tab = d.tab as Tab),
      stat: (d) => (this.statIdx = (this.statIdx + Number(d.dir) + SERIES.length) % SERIES.length),
      focus: (d) => {
        const c = this.game.colonists.find((k) => k.id === Number(d.id));
        if (!c) return;
        ui.sel = { type: 'colonist', id: c.id };
        const v = this.view();
        this.camera.centerOn(c.x, c.y, v.w, v.h);
        this.closeModal();
      },
      squad: (d) => this.game.toggleSquadMember(Number(d.id)),
      chest: (d) => this.openChest(Number(d.idx)),
    };
    this.openModal(() => this.colonyHtml(), acts);
  }

  private colonyHtml(): string {
    const g = this.game;
    const tabs = (Object.keys(TAB_NAMES) as Tab[])
      .map((t) => `<button class="tab ${t === this.tab ? 'on' : ''}" data-act="tab" data-tab="${t}">${TAB_NAMES[t]}</button>`)
      .join('');
    let body = '';
    if (this.tab === 'status') {
      const pop = g.colonists.length;
      const cap = Math.max(5, g.bedCount());
      const row = (k: string, v: string) => `<div class="row"><span>${k}</span><b>${v}</b></div>`;
      body =
        row('Status', STATUS_NAMES[Math.min(g.mission.level, STATUS_NAMES.length - 1)]) +
        row('População', `${pop}/${cap}`) +
        row('Atratividade', `${g.attraction()}/100`) +
        row('Território', `centro (${g.colony.x}, ${g.colony.y}) · raio ${g.colony.r}`) +
        `<p class="hint">${g.attractionFactors().filter(([, v]) => v !== 0).map(([k, v]) => `${k} ${v > 0 ? '+' : ''}${v}`).join(' · ') || 'Nada atrai viajantes ainda.'}</p>` +
        row('Riqueza', String(g.wealth())) +
        row('Camas', String(g.bedCount())) +
        row('Mortes de colonos', String(g.stats.deaths)) +
        row('Inimigos mortos', String(g.stats.kills)) +
        row('Níveis alcançados', String(g.mission.level)) +
        row('Tempo gasto', `${dayNumber(g.tick)} dia(s)`) +
        `<p class="hint">Novos colonos chegam conforme a atratividade (camas livres, humor, comida, beleza, defesas, Quadro de recrutamento — veja Construir → Atrair gente). Viajantes sem cama livre pedem sua aprovação (👤).</p>`;
    } else if (this.tab === 'stock') {
      const counts = g.countAll();
      const groups = CAT_ORDER.map((cat) => {
        const entries = Object.keys(ITEMS).filter((t) => ITEMS[t].cat === cat && (counts[t] ?? 0) > 0);
        if (!entries.length) return '';
        return `<div class="sec">${CAT_NAME[cat]}</div><div class="grid3">${entries
          .map((t) => `<div class="stat"><span><img class="ii" src="${itemIcon(t)}" alt="" />${ITEMS[t].name}</span><b>${counts[t]}${infoButton(`item:${t}`)}</b></div>`)
          .join('')}</div>`;
      }).join('');
      const w = g.world;
      const chests = g.cache.chest
        .map((i) => {
          const used = g.chests.get(i)?.length ?? 0;
          const owner = g.chestOwner(i);
          const who = owner >= 0 ? `Pessoal de ${g.colonists.find((k) => k.id === owner)?.name ?? '—'}` : g.cache.store.includes(i) ? 'Estoque' : 'Avulso';
          return `<button class="chestrow" data-act="chest" data-idx="${i}"><span><img class="ii" src="${structIcon(g.world.structure[i])}" alt="" />Baú (${i % w.width}, ${Math.floor(i / w.width)}) · ${who}</span><b>${used}/${CHEST_SLOTS}</b></button>`;
        })
        .join('');
      const sum = g.storageSummary();
      const summary = `<div class="grid3"><div class="stat"><span>🧰 Baús de estoque</span><b>${sum.chests}</b></div><div class="stat"><span>Pilhas nos baús</span><b>${sum.used}/${sum.capacity}</b></div><div class="stat"><span>Tiles livres na zona</span><b>${sum.zoneFree}/${sum.zoneTiles}</b></div><div class="stat"><span>Itens soltos fora da zona</span><b class="${sum.loose > 12 ? 'lack' : ''}">${sum.loose}</b></div></div>`;
      body =
        summary +
        (groups || '<p class="hint">Nada em estoque.</p>') +
        `<div class="sec">Baús</div>${chests || '<p class="hint">Construa baús (Construir → Móveis) perto de uma zona de estoque para guardar muito mais. Em um quarto, viram o armário pessoal do colono.</p>'}` +
        '<p class="hint">Conta itens soltos, em zonas de estoque e em baús de estoque. Baús pessoais não entram na conta.</p>';
    } else if (this.tab === 'economy') {
      body = economyHtml(g);
    } else if (this.tab === 'units') {
      body = `<div class="units">${g.colonists
        .map(
          (c) => `<div class="unit" data-act="focus" data-id="${c.id}">
            <div class="uh"><b>${ROLE_ICON[c.role]} ${c.name}</b><span>${face(c.mood)}</span></div>
            <small>${ROLE_NAME[c.role]} · ${taskLabel(c)} · ${Math.round(efficiency(c).mult * 100)}%</small>
            ${bar(c.hp, '#e44')}${bar(c.hunger, '#e8a030')}${bar(c.energy, '#5ac8fa')}
          </div>`,
        )
        .join('')}</div><p class="hint">Vida, fome e energia. Toque para selecionar e comandar.</p>`;
    } else {
      body = this.chartHtml();
    }
    return `<div class="tabs">${tabs}</div>${body}`;
  }

  private chartHtml(): string {
    const s = SERIES[this.statIdx];
    const data = this.game.stats.history[s.key];
    const head = `<div class="charthead"><button data-act="stat" data-dir="-1">◀</button><b>${s.name}</b><button data-act="stat" data-dir="1">▶</button></div>`;
    if (data.length < 2) {
      return `${head}<p class="hint">O gráfico aparece após o segundo mês de jogo.</p>`;
    }
    const W = 560;
    const H = 180;
    const min = Math.min(...data);
    const max = Math.max(...data);
    const span = max - min || 1;
    const pts = data
      .map((v, i) => `${(i / (data.length - 1)) * W},${H - ((v - min) / span) * (H - 20) - 10}`)
      .join(' ');
    return `${head}<svg viewBox="0 0 ${W} ${H}" class="chart"><polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="3"/></svg>
      <div class="row"><span>mín ${min} · máx ${max}</span><b>atual ${data[data.length - 1]}</b></div>`;
  }

  private openMission(): void {
    this.openModal(() => {
      const g = this.game;
      const have = g.countItem('ingot');
      const t = g.mission.target;
      return `<h2>CAMPANHA</h2><div class="band">ENTREGAR</div>
        <div class="row"><span>≥ ${t} Lingote de ferro</span><b>${Math.min(have, t)}/${t}</b></div>
        ${bar((have / t) * 100, '#5ac8fa')}
        <small>[SEM LIMITE DE TEMPO] · Nível ${g.mission.level + 1}</small>
        <p class="hint">1) Construa uma Fornalha. 2) Minere pedras com pontos laranja (ferro) e pretos (carvão). 3) Em Produção, peça lingotes: com madeira, carvão ou carvão vegetal. Os lingotes são entregues automaticamente.</p>`;
    });
  }

  private openEvents(): void {
    this.openModal(
      () =>
        `<h2>Últimos eventos</h2><div class="events">${[...this.game.events]
          .reverse()
          .map((e) => `<div class="ev ${e.kind}"><span>Dia ${dayNumber(e.tick)}</span> ${e.text}</div>`)
          .join('')}</div>`,
    );
  }

  private openSquad(): void {
    const g = this.game;
    const rows = (): string =>
      g.colonists
        .map((c) => {
          const wp = weaponOf(c);
          const weapon = wp.type ? ITEMS[wp.type].name : 'sem arma';
          const armor = c.equip.body ? ITEMS[c.equip.body.type].name : c.equip.shield ? ITEMS[c.equip.shield.type].name : 'sem armadura';
          const post = c.post >= 0 ? `${g.world.structure[c.post] === TOWER_ID ? '🗼 Torre' : '🚩 Posto'} (${c.post % g.world.width}, ${Math.floor(c.post / g.world.width)})${c.autoPost ? ' · auto' : ''}` : '';
          return `<div class="unit ${c.squad ? 'on' : ''}">
            <div class="uh"><b>${ROLE_ICON[c.role]} ${c.name}</b><span>${c.squad ? '🛡️ soldado' : 'civil'}</span></div>
            <small>${weapon} · ${armor}</small><small>${taskLabel(c)}${post ? ` · ${post}` : ''}</small>
            ${bar(c.hp, '#e44')}
            <div class="chips"><button class="chip ${c.squad ? 'on' : ''}" data-act="squad" data-id="${c.id}">${c.squad ? 'No esquadrão' : 'Recrutar'}</button>${c.post >= 0 ? `<button class="chip" data-act="free" data-id="${c.id}">Liberar posto</button>` : ''}</div>
          </div>`;
        })
        .join('');
    this.openModal(
      () =>
        `<h2>Esquadrão</h2>
        <div class="chips">
          <span class="chip ${g.squad.drafted ? 'on' : ''}">${g.squad.drafted ? '🚨 Alerta ativo' : '😌 Sem alerta'}</span>
          <span class="chip">🚩 ${g.squad.rally ? `Ponto (${g.squad.rally.x}, ${g.squad.rally.y})` : 'Sem ponto'}</span>
          <span class="chip">🧭 ${g.squad.patrol.length ? `${g.squad.patrol.length} ponto(s) de ronda` : 'Ronda automática'}</span>
        </div>
        <button class="big ${g.squad.drafted ? 'danger' : ''}" data-act="draft">${g.squad.drafted ? 'Dispensar (voltam à rotina)' : '🚨 Ativar alerta'}</button>
        <div class="sec">Postura em alerta</div>
        <div class="chips">${(['hold', 'defend', 'charge'] as Stance[]).map((s) => `<button class="chip ${g.squad.stance === s ? 'on' : ''}" data-act="stance" data-s="${s}">${STANCE_NAME[s]}</button>`).join('')}</div>
        <p class="hint">${STANCE_HELP[g.squad.stance]}</p>
        <div class="sec">Soldados e postos</div>
        <div class="units">${rows()}</div>
        <p class="hint"><b>Como funciona:</b> sem alerta, soldados trabalham e, quando ociosos, patrulham (ligue/desligue em Militares → Patrulha). Com alerta (manual ou automático numa invasão) vão ao <b>ponto de encontro</b> ou ao <b>posto</b>: arqueiros sobem em torres livres, atiram de cima com alcance maior e o corpo a corpo não os alcança. Toque numa torre ou posto avançado para guarnecê-lo.</p>`,
      {
        squad: (d) => g.toggleSquadMember(Number(d.id)),
        draft: () => g.setDrafted(!g.squad.drafted),
        stance: (d) => g.setStance(d.s as Stance),
        free: (d) => g.assignPost(Number(d.id), -1),
      },
    );
  }

  /** Grimório: afinidade, linhagem, magias conhecidas e as que vêm nos próximos níveis. */
  openGrimoire(id: number): void {
    const g = this.game;
    this.openModal(
      () => {
        const c = g.colonists.find((k) => k.id === id);
        if (!c?.magic) return '<h2>Sem magia</h2>';
        const m = c.magic;
        const el = ELEMENT_INFO[m.affinity];
        const arch = ARCHETYPE_INFO[m.archetype];
        const row = (s: (typeof SPELLS)[number], known: boolean): string => {
          const cd = Math.max(0, Math.ceil(((m.cd[s.id] ?? 0) - g.tick) / ticksPerSecond(g.speed)));
          return `<div class="slot ${known ? '' : 'locked'}"><span class="sp">${s.icon}</span><span><b>${s.name}</b> <small>${SCHOOL_NAME[s.school]} · ${s.cost} mana${known ? '' : ` · nível ${s.level}`}${known && cd > 0 ? ` · pronta em ${cd}s` : ''}</small><br><small>${s.desc}</small></span></div>`;
        };
        const all = SPELLS.filter((s) => (s.archetype ? s.archetype === m.archetype : s.element === m.affinity));
        const known = all.filter((s) => m.spells.includes(s.id));
        const locked = all.filter((s) => !m.spells.includes(s.id));
        return `<h2>${arch.icon} ${c.name}</h2>
          <p class="hint"><b>${mageTitle(c)}</b> · nível de Magia ${m.level} · afinidade ${el.icon} ${el.name}<br>${arch.desc}</p>
          <div class="bl"><span>Mana</span>${bar((m.mana / m.maxMana) * 100, '#5a8cff')}</div>
          <p class="hint">${Math.floor(m.mana)}/${m.maxMana}. Recupera meditando, dormindo ou bebendo Poção de mana. Um cajado (Mesa arcana) reforça as magias e a recuperação.</p>
          <div class="sec">Magias conhecidas</div>${known.map((s) => row(s, true)).join('') || '<p class="hint">Nenhuma.</p>'}
          ${locked.length ? `<div class="sec">Próximas magias</div>${locked.map((s) => row(s, false)).join('')}` : ''}`;
      },
      {},
    );
  }

  /** Quem pode entrar na mina e a expedição militar. `first` = acabou de abrir. */
  openMine(first = false): void {
    const g = this.game;
    const opts: Array<[MineAccess, string, string, string]> = [
      ['closed', '🔒', 'Fechar a mina', 'Ninguém desce. Mais seguro, mas sem minérios nem cristais.'],
      ['military', '⚔️', 'Só expedições militares', 'Recomendado: soldados descem em formação, lutam e trazem o que acharem. Civis ficam na superfície.'],
      ['miners', '⛏️', 'Mineradores e militares', 'Quem tem a função Minerador (ou prioridade 1 em mineração) e os soldados podem descer por conta própria.'],
      ['open', '🚪', 'Liberar para todos', 'Qualquer colono pode ir às cavernas buscar itens. Arriscado: criaturas matam quem se aventura sozinho.'],
    ];
    this.openModal(
      () => {
        const f = g.expedition();
        const members = f ? membersOf(g, f) : [];
        const order = f ? f.order.map((id) => g.colonists.find((c) => c.id === id)).filter(Boolean) : [];
        const expo = f
          ? `<div class="sec">Expedição em andamento · ${EXP_STATE[f.state]}</div>
             <p class="hint">${members.length} soldado(s) · blocos explorados: ${f.explored.length}/7 · criaturas abatidas: ${f.kills}. Formação (frente → trás): ${order.map((c) => `${CLASS_ICON[rowClass(c!)]}${c!.name}`).join(' ')}</p>
             <button class="big danger" data-act="recall" ${f.state === 'returning' ? 'disabled' : ''}>Chamar de volta</button>`
          : `<div class="sec">Expedição</div>
             <p class="hint">Envia os soldados do esquadrão (descansados, com vida e comida) para explorar as cavernas em formação: os mais fortes de corpo a corpo na frente, arqueiros e magos atrás, todos focando o mesmo inimigo. Voltam sozinhos se a vida cair, a comida acabar ou houver invasão.</p>
             <button class="big" data-act="go">🧭 Enviar expedição</button>`;
        return `<h2>⛏️ Mina</h2>
          ${first ? '<p class="hint"><b>A mina foi aberta!</b> Antes de alguém descer, escolha quem pode entrar. Você pode mudar depois em Militares → Mina.</p>' : ''}
          <div class="sec">Quem pode entrar</div>
          <div class="units">${opts
            .map(([k, ic, t, d]) => `<button class="unit ${g.mineAccess === k && !g.minePrompt ? 'on' : ''}" data-act="acc" data-k="${k}"><b>${ic} ${t}</b><small>${d}</small></button>`)
            .join('')}</div>
          ${expo}`;
      },
      {
        acc: (d) => g.setMineAccess(d.k as MineAccess),
        go: () => {
          const err = g.startExpedition();
          this.toast(err ?? 'Expedição a caminho da mina!');
        },
        recall: () => g.recallExpedition(),
      },
    );
  }

  /** Viajantes que pedem para entrar na colônia. */
  openVisitors(): void {
    const g = this.game;
    this.openModal(
      () => {
        const rows = g.offers
          .map((o) => {
            const left = Math.max(0, Math.ceil((o.until - g.tick) / ticksPerSecond(g.speed)));
            const why = { wanderer: 'Viajante', refugee: 'Refugiado (chega com fome)', recruit: 'Respondeu ao anúncio' }[o.kind];
            return `<div class="unit"><div class="uh"><b>${ROLE_ICON[o.role]} ${o.name}</b><span>${ROLE_NAME[o.role]}</span></div>
              <small>${why} · decide em ${left}s</small>
              <div class="chips"><button class="chip on" data-act="yes" data-id="${o.id}">Aceitar</button><button class="chip" data-act="no" data-id="${o.id}">Recusar</button></div></div>`;
          })
          .join('');
        return `<h2>Viajantes</h2>${rows ? `<div class="units">${rows}</div>` : '<p class="hint">Ninguém pedindo abrigo agora.</p>'}
          <p class="hint">Atratividade da colônia: <b>${g.attraction()}/100</b>. Sem cama livre, o recém-chegado dorme no chão (humor pior). Camas, comida, beleza, defesas e um Quadro de recrutamento atraem mais gente. Limite de ${g.options.maxColonists} colonos.</p>`;
      },
      {
        yes: (d) => this.toast(g.acceptOffer(Number(d.id)) ? 'Bem-vindo(a) à colônia!' : 'Não foi possível aceitar'),
        no: (d) => g.declineOffer(Number(d.id)),
      },
    );
  }

  /** Campanha do Quadro de recrutamento: escolhe a função do viajante que será atraído. */
  openRecruit(): void {
    const g = this.game;
    this.openModal(
      () => {
        const why = g.canRecruit();
        const c = GameClass.RECRUIT_COST;
        return `<h2>📣 Recrutar</h2>
          <p class="hint">Custo da campanha: <b>${c.plank} tábuas + ${c.food} de comida</b>. Em algumas horas um viajante da função escolhida aparece pedindo para entrar. Uma campanha por dia.</p>
          <p class="hint ${why ? 'lack' : ''}">${why ?? `Pronto! Escolha a função (camas livres: ${Math.max(0, g.bedCount() - g.colonists.length)}).`}</p>
          <div class="grid3">${ROLES.map((r) => `<button class="big" data-act="role" data-role="${r}" ${why ? 'disabled' : ''}>${ROLE_ICON[r]} ${ROLE_NAME[r]}</button>`).join('')}</div>
          ${g.recruitQueue.length ? `<p class="hint">Em andamento: ${g.recruitQueue.map((q) => ROLE_NAME[q.role]).join(', ')}</p>` : ''}`;
      },
      {
        role: (d) => {
          const err = g.recruit(d.role as Role);
          this.toast(err ?? 'Campanha iniciada!');
        },
      },
    );
  }

  /** Escolhe quem guarnece uma torre ou posto avançado. */
  private openAssignPost(idx: number): void {
    const g = this.game;
    this.openModal(
      () =>
        `<h2>Guarnecer ${g.world.structure[idx] === TOWER_ID ? 'torre' : 'posto'}</h2>
        <div class="units">${g.colonists
          .map((c) => {
            const wp = weaponOf(c);
            return `<button class="unit ${c.post === idx ? 'on' : ''}" data-act="post" data-id="${c.id}"><b>${ROLE_ICON[c.role]} ${c.name}</b><small>${wp.type ? ITEMS[wp.type].name : 'sem arma'}${wp.range > 1 ? ' · à distância' : ''}</small></button>`;
          })
          .join('')}</div>
        <p class="hint">Escolha um arqueiro para a torre (do alto o alcance cresce 3 tiles e o corpo a corpo não o alcança). O guarda fica no posto até você liberar; só desce para comer, dormir ou se ferido.</p>`,
      {
        post: (d) => {
          g.assignPost(Number(d.id), idx);
          this.closeModal();
          this.toast('Posto atribuído');
        },
      },
    );
  }

  private openGameMenu(): void {
    this.openModal(
      () => `<h2>Jogo</h2><div class="grid3">
        <button class="big" data-act="save">Salvar agora</button>
        <button class="big" data-act="settings">⚙️ Configurações</button>
        <button class="big" data-act="sound">${settings.muted ? '🔇 Som desligado' : '🔊 Som ligado'}</button>
        <button class="big" data-act="help">Como jogar</button>
        <button class="big danger" data-act="new">Novo jogo</button></div>
        <p class="hint">O jogo salva sozinho (intervalo nas configurações).</p>`,
      {
        save: () => void this.hooks.save().then(() => this.toast('Jogo salvo')),
        settings: () => this.openSettings(),
        sound: () => setSetting('muted', !settings.muted),
        help: () => this.openHelp(),
        new: () => this.openConfirmNew(),
      },
    );
  }

  /** Configurações: som, gráficos, interface e regras de jogabilidade. */
  openSettings(): void {
    const g = this.game;
    type Opt = { label: string; v: string };
    const slider = (id: string, label: string, min: number, max: number, step: number, val: number, fmt: string): string =>
      `<label class="srow"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-set="${id}" /><b data-out="${id}">${fmtVal(val, fmt)}</b></label>`;
    const choice = (id: string, label: string, cur: string, opts: Opt[]): string =>
      `<div class="srow col"><span>${label}</span><div class="chips">${opts.map((o) => `<button class="chip ${cur === o.v ? 'on' : ''}" data-act="pick" data-id="${id}" data-v="${o.v}">${o.label}</button>`).join('')}</div></div>`;
    const toggle = (id: string, label: string, on: boolean, hint = ''): string =>
      `<button class="srow tg ${on ? 'on' : ''}" data-act="tog" data-id="${id}"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span><b>${on ? 'Ligado' : 'Desligado'}</b></button>`;
    const fmtVal = (v: number, f: string): string => (f === '%' ? `${Math.round(v * 100)}%` : f === 's' ? (v <= 0 ? 'Nunca' : `${v} s`) : f === 'x' ? `${v}x` : String(v));
    const o = g.options;
    const build = (): string => `<h2>⚙️ Configurações</h2>
      <div class="sec">🔊 Som</div>
      ${slider('master', 'Volume geral', 0, 1, 0.05, settings.master, '%')}
      ${slider('music', 'Música', 0, 1, 0.05, settings.music, '%')}
      ${slider('sfx', 'Efeitos sonoros', 0, 1, 0.05, settings.sfx, '%')}
      ${slider('ambient', 'Ambiente (vento, chuva, pássaros)', 0, 1, 0.05, settings.ambient, '%')}
      ${toggle('muted', 'Silenciar tudo', settings.muted)}
      ${toggle('vibrate', 'Vibração em alertas', settings.vibrate, 'Só em celulares compatíveis')}
      <div class="sec">🖼️ Gráficos e interface</div>
      ${choice('quality', 'Qualidade (resolução)', settings.quality, [{ label: 'Auto', v: 'auto' }, { label: 'Alta', v: 'high' }, { label: 'Média', v: 'medium' }, { label: 'Baixa', v: 'low' }])}
      ${choice('effects', 'Partículas e efeitos', settings.effects, [{ label: 'Completos', v: 'full' }, { label: 'Reduzidos', v: 'reduced' }, { label: 'Mínimos', v: 'minimal' }])}
      ${toggle('showNames', 'Nomes dos colonos', settings.showNames)}
      ${toggle('showBars', 'Barras de vida', settings.showBars)}
      ${toggle('showBubbles', 'Balões de fala', settings.showBubbles)}
      ${toggle('showWeather', 'Chuva e neve na tela', settings.showWeather)}
      ${toggle('toasts', 'Mensagens rápidas', settings.toasts)}
      ${toggle('showFps', 'Mostrar FPS', settings.showFps)}
      <div class="sec">💾 Sistema</div>
      ${slider('autosave', 'Salvar sozinho a cada', 0, 120, 5, settings.autosave, 's')}
      ${toggle('pauseOnModal', 'Pausar o jogo com menus abertos', settings.pauseOnModal)}
      <div class="sec">🎮 Jogabilidade <small>(vale para este jogo)</small></div>
      ${choice('raids', 'Invasões', o.raids, [{ label: 'Desligadas', v: 'off' }, { label: 'Raras', v: 'rare' }, { label: 'Normais', v: 'normal' }, { label: 'Frequentes', v: 'often' }])}
      ${slider('needs', 'Fome e cansaço', 0.25, 2, 0.25, o.needs, 'x')}
      ${slider('crops', 'Crescimento das plantações', 0.5, 3, 0.5, o.crops, 'x')}
      ${slider('maxColonists', 'Limite de colonos', 4, 30, 1, o.maxColonists, 'n')}
      ${toggle('autoDraft', 'Convocar soldados na invasão', o.autoDraft)}
      ${toggle('autoAccept', 'Aceitar viajantes se houver cama', o.autoAccept)}
      ${toggle('pauseOnRaid', 'Pausar quando a invasão começar', o.pauseOnRaid)}
      ${choice('villages', 'Aldeias vizinhas', o.villages, [{ label: 'Pacíficas', v: 'peaceful' }, { label: 'Normais', v: 'normal' }, { label: 'Belicosas', v: 'hostile' }])}
      <div class="grid3" style="margin-top:12px"><button class="big" data-act="reset">Restaurar padrões</button><button class="big" data-act="close">Fechar</button></div>`;
    let html = build();
    const body = $('modal-body');
    const setGame = (id: string, v: number | string | boolean): void => {
      (g.options as unknown as Record<string, unknown>)[id] = v;
    };
    const isGameOpt = (id: string): boolean => id in g.options;
    const apply = (id: string, v: number | string | boolean): void => {
      if (isGameOpt(id)) setGame(id, v);
      else setSetting(id as keyof Settings, v as never);
    };
    // Sliders: atualizam na hora, sem redesenhar o modal (senão o arraste se perde).
    body.oninput = (e) => {
      const t = e.target as HTMLInputElement;
      const id = t.dataset.set;
      if (!id) return;
      const v = Number(t.value);
      if (id === 'master' || id === 'music' || id === 'sfx' || id === 'ambient') setVolume(id, v);
      else apply(id, v);
      const out = body.querySelector<HTMLElement>(`[data-out="${id}"]`);
      if (out) out.textContent = fmtVal(v, id === 'autosave' ? 's' : id === 'needs' || id === 'crops' ? 'x' : id === 'maxColonists' ? 'n' : '%');
    };
    body.onchange = (e) => {
      const id = (e.target as HTMLInputElement).dataset.set;
      if (id === 'sfx') sfx('built', 1);
      if (id === 'master') sfx('click', 1);
    };
    this.openModal(() => html, {
      pick: (d) => {
        apply(d.id!, d.v!);
        html = build();
      },
      tog: (d) => {
        const id = d.id!;
        const cur = isGameOpt(id) ? Boolean((g.options as unknown as Record<string, unknown>)[id]) : Boolean(settings[id as keyof Settings]);
        apply(id, !cur);
        html = build();
      },
      reset: () => {
        resetSettings();
        Object.assign(g.options, { raids: 'normal', needs: 1, crops: 1, maxColonists: 12, autoDraft: true, autoAccept: true, pauseOnRaid: false, villages: 'normal' });
        html = build();
        this.toast('Configurações restauradas');
      },
    });
  }

  private openConfirmNew(): void {
    this.openModal(
      () => `<h2>Começar um novo jogo?</h2><p class="hint">O progresso atual será apagado.</p>
        <div class="grid3"><button class="big danger" data-act="yes">Apagar e recomeçar</button>
        <button class="big" data-act="close">Cancelar</button></div>`,
      { yes: () => this.hooks.newGame() },
    );
  }

  openHelp(): void {
    this.openModal(
      () => `<h2>Como jogar</h2><ol class="help">
        <li><b>Arraste</b> o mapa com um dedo; use <b>pinça</b> para zoom. Com uma ferramenta ativa, use <b>dois dedos</b> para mover a câmera.</li>
        <li><b>Zonas → Estoque</b> guarda recursos; <b>Zonas → Fazenda</b> planta (13 culturas, só na primavera/verão); <b>Floresta</b> replanta árvores.</li><li><b>Aldeias (🏘️ no menu)</b>: o mapa é grande e tem aldeias de várias culturas que crescem sozinhas. Explore para descobri-las, negocie, faça amizade, responda às cartas (✉️) e prepare defesas: aldeias hostis podem cercar a colônia e exigir tributo.</li><li><b>Construir → Mina</b> abre o subsolo: cavernas, minérios, cristais e monstros. Use o botão ⬇️/⬆️ para alternar a visão.</li>
        <li><b>Pedidos</b>: cortar, minerar e pescar. Pedras com pontos laranja dão ferro; pretos, carvão.</li>
        <li><b>Construir</b>: paredes, pisos, móveis, decoração e <b>bancadas</b>. Colonos levam os materiais até a obra.</li>
        <li><b>Toque numa bancada → Produção</b> para pedir itens: ferramentas, armas, armaduras, roupas, comidas, café, cerveja…</li>
        <li>Há várias receitas para o mesmo item (ex.: lingotes com madeira, carvão ou carvão vegetal).</li>
        <li><b>Toque num colono</b>: ⚙️ Funções define o que cada um faz; 🎯 Comandar manda fazer algo específico.</li>
        <li>O colono só dorme quando a energia zera, e só acorda cheio. <b>Café</b> recupera energia sem dormir.</li>
        <li>Fome, energia, humor e ferimentos mudam o desempenho. Equipamentos aceleram o trabalho e se desgastam.</li>
        <li><b>Velocidade</b>: 1x, 2x e 4x (no PC: espaço pausa; teclas 1–3). Camas, mesas e bancadas ocupam mais de um tile: toque no canto superior esquerdo.</li>
        <li>Coloque uma <b>cadeira</b> na frente de uma bancada: o colono senta e produz 30% mais rápido. Itens no chão não impedem obras: o colono os tira da frente.</li>
        <li>Prioridade 1 vale na hora: quem está num trabalho menos importante troca quando surge um mais importante (ordens diretas nunca são trocadas).</li>
        <li><b>Mina</b>: ao ficar pronta, escolha quem pode descer. Use <b>Militares → Mina</b> para mudar e para enviar uma <b>expedição</b> em formação (fortes na frente, arqueiros e magos atrás).</li>
        <li><b>Magos</b> (recrute pelo Quadro, ou mude a função de alguém): têm afinidade e linhagem raras; toque no mago e abra o 📖 Grimório. Medite, beba Poção de mana e use cajados da <b>Mesa arcana</b>.</li>
        <li><b>Girar</b>: ao escolher uma cama, mesa ou bancada, o botão ↻ Girar (ou a tecla R) troca a orientação; arraste para ver onde a peça cabe (verde) ou não (vermelho). O botão 🏠 leva a câmera à colônia.</li>
        <li>Plantações demoram dias para crescer: faça áreas grandes e escalone o plantio.</li>
        <li>Invasores atacam (e quebram paredes). Há aviso com bastante tempo antes do ataque. Use <b>Militares</b>, <b>Construir → Defesa</b> (muralhas, portões, torres, balistas) e <b>Atrair gente</b> para trazer mais colonos.</li></ol>`,
    );
  }

  // ------------------------------------------------------------ atualização por frame

  private dateText = '';
  private speedShown = -1;

  /** Esc: fecha o menu aberto; senão limpa a ferramenta e a seleção. Devolve true se fez algo. */
  escape(): boolean {
    if (this.modalRender) this.closeModal();
    else if (ui.tool) this.setTool(null);
    else if (ui.sel) ui.sel = null;
    else return false;
    return true;
  }

  update(now: number): void {
    const g = this.game;
    // Só mexe no DOM quando o valor muda (evita trabalho de layout a cada quadro).
    const date = `${isNight(g.tick) ? '🌙' : '☀️'} ${formatClock(g.tick)} · Dia ${dayNumber(g.tick)}`;
    if (date !== this.dateText) {
      this.dateText = date;
      $('date').textContent = date;
    }
    if (g.speed !== this.speedShown) {
      this.speedShown = g.speed;
      document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((b) => b.classList.toggle('active', Number(b.dataset.speed) === g.speed));
    }
    if (now - this.lastSlow < 250) return;
    this.lastSlow = now;

    const season = seasonOf(g.tick);
    $('season').textContent = isPlantingSeason(g.tick) ? '+ época de plantio +' : SEASONS[season];
    $('season').classList.toggle('plant', isPlantingSeason(g.tick));
    $('mission').textContent = `Lingotes ${Math.min(g.countItem('ingot'), g.mission.target)}/${g.mission.target} · 👥 ${g.colonists.length}`;
    this.updateMenu();
    if (g.minePrompt && !this.mineShown) {
      this.mineShown = true;
      this.openMine(true);
    }
    if (!g.minePrompt) this.mineShown = false;
    this.updateAlerts();
    this.updateResources();
    this.updateCrew();
    this.refreshModal();
    this.updateCard();

    const last = g.events[g.events.length - 1];
    const unread = last && last.kind !== 'info' && g.tick - last.tick < 40;
    const depth = $('btn-depth');
    depth.style.display = this.game.mineBuilt ? '' : 'none';
    depth.textContent = this.camera.layer === 'cave' ? '⬆️' : '⬇️';
    $('btn-events').classList.toggle('alert', !!unread);

    if (g.gameOver && !this.overShown) {
      this.overShown = true;
      this.openModal(
        () => `<h2>Fim de jogo</h2><p class="hint">Todos os colonos morreram após ${(g.tick / TICKS_PER_MONTH).toFixed(1)} meses.</p>
          <button class="big danger" data-act="again">Novo jogo</button>`,
        { again: () => this.hooks.newGame() },
      );
    }
  }

  /** Faixa de alerta de invasão (com contagem), vinheta vermelha, aviso sonoro. */
  private updateAlerts(): void {
    const g = this.game;
    const foes = g.enemies.filter((e) => !e.cave && !e.poi).length;
    let html = '';
    let cls = '';
    if (g.raid?.phase === 'warning') {
      const secs = Math.max(0, Math.ceil((g.raid.at - g.tick) / ticksPerSecond(g.speed)));
      const sv = g.raid.village ? g.villages[g.raid.village - 1] : null;
      html = sv
        ? `<span>🏰 Exército de <b>${sv.name}</b> cerca o <b>${SIDE_NAME[g.raid.side].toUpperCase()}</b> · ataque em ${secs}s</span><button data-go="look">Ver</button><button data-open-letters="1">✉️ Ultimato</button>`
        : `<span>⚠️ Batedores no <b>${SIDE_NAME[g.raid.side].toUpperCase()}</b> · invasão em ${secs}s</span><button data-go="look">Ver</button>`;
      cls = 'warn';
    } else if (g.raid?.phase === 'active' && foes > 0) {
      const soldiers = g.colonists.filter((c) => c.squad).length;
      html = `<span>🚨 <b>INVASÃO!</b> ${foes} inimigo(s) · ${g.squad.drafted ? 'soldados em alerta' : `${soldiers} soldado(s) livres`}</span><button data-go="look">Ver</button>${g.squad.drafted ? '' : '<button data-go="draft">Convocar</button>'}`;
      cls = 'raid';
    }
    if (html !== this.alertHtml) {
      this.alertHtml = html;
      $('alertbar').innerHTML = html;
      $('alertbar').className = cls;
    }
    $('vignette').classList.toggle('on', cls === 'raid');
    const a = g.lastAlert;
    if (a.tick !== this.seenAlert && a.tick >= 0) {
      this.seenAlert = a.tick;
      if (a.kind === 'warn' || a.kind === 'raid') {
        this.toast(a.text);
        beep(a.kind);
        if (settings.vibrate && 'vibrate' in navigator) navigator.vibrate(a.kind === 'raid' ? [200, 100, 200] : 120);
      } else if (a.kind === 'clear' || a.kind === 'visitor') {
        this.toast(a.text);
        beep('good');
      }
    }
  }

  /** Recursos principais sempre visíveis no topo. */
  private updateResources(): void {
    const g = this.game;
    const counts = g.countAll();
    let food = 0;
    for (const t of Object.keys(counts)) if (ITEMS[t].food) food += counts[t] ?? 0;
    const chip = (img: string, n: number, extra = '', title = '', ref = ''): string =>
      `<span class="rc ${extra}" title="${title}" ${ref ? `data-info="${ref}"` : ''}><img src="${img}" alt="" />${n}</span>`;
    const lowFood = food < g.colonists.length * 4;
    const html =
      chip(itemIcon('wood'), counts.wood ?? 0, '', 'Madeira', 'item:wood') +
      chip(itemIcon('stone'), counts.stone ?? 0, '', 'Pedra', 'item:stone') +
      chip(itemIcon('plank'), counts.plank ?? 0, '', 'Tábuas', 'item:plank') +
      chip(itemIcon('bread'), food, lowFood ? 'low' : '', lowFood ? 'Pouca comida!' : 'Comida', 'item:bread') +
      chip(itemIcon('ingot'), counts.ingot ?? 0, 'goal', `Missão: ${g.mission.target} lingotes`, 'item:ingot') +
      `<button class="rc" data-open="economy" title="Moedas: ${g.gold}">🪙 ${g.gold >= 10000 ? `${Math.round(g.gold / 1000)}k` : g.gold}</button>` +
      `<span class="rc">👥 ${g.colonists.length}</span>` +
      (pendingLetters(g).length > 0 ? `<button class="rc visitor" data-open="letters">✉️ ${pendingLetters(g).length} carta(s)</button>` : '') +
      (g.expedition() ? `<button class="rc exp" data-open="mine">🧭 ${EXP_STATE[g.expedition()!.state]}</button>` : '') +
      (g.offers.length > 0 ? `<button class="rc visitor" data-open="visitors">👤 ${g.offers.length} viajante(s)</button>` : '');
    if (html !== this.resHtml) {
      this.resHtml = html;
      $('res').innerHTML = html;
    }
  }

  /** Faixa de colonos: humor, necessidade mais urgente e atividade. */
  private updateCrew(): void {
    const g = this.game;
    const sel = ui.sel?.type === 'colonist' ? ui.sel.id : -1;
    const act = (c: (typeof g.colonists)[number]): string => {
      if (c.fighting) return '⚔️';
      if (c.sleeping) return '💤';
      const k = c.task?.kind;
      if (!k) return c.carrying ? '📦' : '';
      return ({ chop: '🪓', mine: '⛏️', fish: '🎣', sow: '🌱', harvest: '🌾', build: '🔨', supply: '📦', haul: '📦', craft: '🛠️', equip: '🛡️', eat: '🍽️', sleep: '🛏️', flee: '❗' } as Record<string, string>)[k] ?? '';
    };
    const html = g.colonists
      .map((c) => {
        const low = Math.min(c.hp, c.hunger, c.energy);
        const cls = low < 25 || c.mood < 30 ? 'bad' : low < 50 || c.mood < 50 ? 'mid' : '';
        const color = low === c.hp ? '#e44' : low === c.hunger ? '#e8a030' : '#5ac8fa';
        return `<button class="cm ${cls} ${c.id === sel ? 'sel' : ''}" data-crew="${c.id}" title="${c.name}">${ROLE_ICON[c.role]}<span class="st">${act(c)}</span><span class="mini"><i style="width:${Math.round(low)}%;background:${color}"></i></span></button>`;
      })
      .join('');
    if (html !== this.crewHtml) {
      this.crewHtml = html;
      $('crew').innerHTML = html;
    }
  }

  private updateCard(): void {
    const card = $('card');
    const model: Card | null = ui.sel ? describe(this.game, ui.sel) : null;
    if (ui.sel && !model) ui.sel = null;
    card.classList.toggle('show', !!model);
    if (!model) return;
    const html = `<div class="ch"><span class="ci">${model.icon}</span><b>${model.title}</b>${model.info ? infoButton(model.info) : ''}</div>
      ${(model.bars ?? []).map((b) => `<div class="bl"><span>${b.label}</span>${bar(b.value, b.color)}</div>`).join('')}
      ${model.lines.map(([k, v]) => `<div class="cl"><span>${k}</span><b>${v}</b></div>`).join('')}`;
    if (html !== this.cardHtml) {
      this.cardHtml = html;
      $('card-body').innerHTML = html;
      $('card-actions').innerHTML = model.actions
        .map((a) => `<button class="${a.danger ? 'danger' : ''}" data-card="${a.act}">${a.label}</button>`)
        .join('');
    }
  }
}

export type { ItemType };

import { CROPS, ITEM_INFO, ITEM_ORDER, ROLE_NAME, SEASONS, STATUS_NAMES, STRUCTS } from '../data/defs';
import type { Camera } from '../render/camera';
import { formatClock, formatDate, isNight, isPlantingSeason, seasonOf, taskLabel, TICKS_PER_MONTH, type Game } from '../sim/game';
import { describe, inspectAt, type Card } from './inspect';
import { sameTool, toolLabel, ui, type Tool } from './state';

interface MenuItem {
  label: string | (() => string);
  icon?: string;
  hint?: string;
  run: () => void;
  active?: () => boolean;
  back?: boolean;
}

type Tab = 'status' | 'stock' | 'units' | 'stats';
const TAB_NAMES: Record<Tab, string> = { status: 'Status', stock: 'Estoque', units: 'Unidades', stats: 'Estatísticas' };
const SERIES = [
  { key: 'mood', name: 'Felicidade média', color: '#4cd964' },
  { key: 'pop', name: 'População', color: '#5ac8fa' },
  { key: 'wealth', name: 'Riqueza', color: '#ffcc00' },
] as const;

const $ = (id: string) => document.getElementById(id)!;
const bar = (v: number, color: string) =>
  `<div class="bar"><div style="width:${Math.max(0, Math.min(100, v))}%;background:${color}"></div></div>`;
const face = (mood: number) => (mood >= 65 ? '😀' : mood >= 40 ? '😐' : '🙁');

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
    $('banner-x').addEventListener('click', () => this.setTool(null));
    $('card-x').addEventListener('click', () => (ui.sel = null));
    $('card-actions').addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-card]');
      if (el) this.cardAction(el.dataset.card!);
    });
    $('modal').addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.id === 'modal') return this.closeModal();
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

  private tool(label: string, icon: string, t: Tool, hint?: string): MenuItem {
    return { label, icon, hint, run: () => this.setTool(t), active: () => sameTool(ui.tool, t) };
  }

  private pages(): Record<string, MenuItem[]> {
    const back: MenuItem = { label: '←', run: () => this.showPage('main'), back: true };
    const g = this.game;
    return {
      main: [
        { label: 'Pedidos', icon: '📋', run: () => this.showPage('orders') },
        { label: 'Construir', icon: '🔨', run: () => this.showPage('build') },
        { label: 'Zonas', icon: '🗺️', run: () => this.showPage('zones') },
        { label: 'Colônia', icon: '🏠', run: () => this.openColony() },
        { label: 'Militares', icon: '⚔️', run: () => this.showPage('military') },
        { label: 'Missão', icon: '🎯', run: () => this.openMission() },
      ],
      orders: [
        back,
        this.tool('Cortar', '🪓', { kind: 'chop' }, 'árvores'),
        this.tool('Minerar', '⛏️', { kind: 'mine' }, 'pedra'),
        this.tool('Cancelar', '❌', { kind: 'cancel' }, 'ordens e obras'),
      ],
      build: [
        back,
        ...[1, 2, 3].map((k) =>
          this.tool(
            STRUCTS[k].name,
            ['', '🧱', '🛏️', '🔥'][k],
            { kind: 'build', struct: k },
            Object.entries(STRUCTS[k].cost)
              .map(([t, n]) => `${n} ${ITEM_INFO[t as keyof typeof ITEM_INFO].name.toLowerCase()}`)
              .join(', '),
          ),
        ),
      ],
      zones: [
        back,
        this.tool('Estoque', '📦', { kind: 'zone', what: 'stock', crop: 0 }),
        {
          label: 'Fazenda',
          icon: '🌾',
          run: () => this.openCropPicker(),
          active: () => ui.tool?.kind === 'zone' && ui.tool.what === 'farm',
        },
        this.tool('Apagar', '🧽', { kind: 'zone', what: 'erase', crop: 0 }),
      ],
      military: [
        back,
        {
          label: () => (g.squad.drafted ? 'Dispensar' : 'Convocar'),
          icon: '📯',
          run: () => g.setDrafted(!g.squad.drafted),
          active: () => g.squad.drafted,
        },
        this.tool('Ponto', '🚩', { kind: 'rally' }, 'tocar no mapa'),
        { label: 'Esquadrão', icon: '🛡️', run: () => this.openSquad() },
      ],
    };
  }

  private showPage(name: string): void {
    this.setTool(null);
    const menu = $('menu');
    menu.innerHTML = '';
    this.items = [];
    for (const item of this.pages()[name]) {
      const el = document.createElement('button');
      if (item.back) el.classList.add('back');
      el.addEventListener('click', item.run);
      menu.appendChild(el);
      this.items.push({ el, item });
    }
    this.updateMenu();
  }

  private updateMenu(): void {
    for (const { el, item } of this.items) {
      const label = typeof item.label === 'function' ? item.label() : item.label;
      const icon = item.icon ? `<span class="ic">${item.icon}</span>` : '';
      const html = `${icon}${label}${item.hint ? `<small>${item.hint}</small>` : ''}`;
      if (el.innerHTML !== html) el.innerHTML = html;
      el.classList.toggle('active', !!item.active?.());
    }
  }

  setTool(t: Tool | null): void {
    ui.tool = t;
    ui.drag = null;
    const banner = $('banner');
    banner.classList.toggle('show', !!t);
    if (t) $('banner-text').textContent = `${toolLabel(t)}: ${t.kind === 'rally' ? 'toque no mapa' : 'arraste sobre o mapa'}`;
  }

  toast(msg: string): void {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.remove('show'), 2200);
  }

  // ------------------------------------------------------------ toques no mapa

  tap(tx: number, ty: number): void {
    const sel = inspectAt(this.game, tx, ty);
    ui.sel = sel;
    this.hooks.ping(tx, ty, sel?.type === 'enemy' ? '#ff5a5a' : '#ffffff');
  }

  private cardAction(act: string): void {
    const g = this.game;
    const sel = ui.sel;
    if (!sel) return;
    const idx = sel.type === 'tile' ? sel.idx : -1;
    const w = g.world;
    switch (act) {
      case 'cancelBp':
        g.cancelBlueprint(idx);
        this.toast('Construção cancelada. Materiais devolvidos.');
        break;
      case 'demolish':
        g.demolish(idx);
        this.toast('Estrutura demolida. Materiais devolvidos.');
        break;
      case 'cancelDes':
        g.cancelDesignation(idx);
        this.toast('Ordem cancelada');
        break;
      case 'markChop':
        g.designate('chop', { x0: idx % w.width, y0: Math.floor(idx / w.width), x1: idx % w.width, y1: Math.floor(idx / w.width) });
        this.toast('Marcada para cortar');
        break;
      case 'markMine':
        g.designate('mine', { x0: idx % w.width, y0: Math.floor(idx / w.width), x1: idx % w.width, y1: Math.floor(idx / w.width) });
        this.toast('Marcada para minerar');
        break;
      case 'eraseZone':
        g.paintZone('erase', 0, { x0: idx % w.width, y0: Math.floor(idx / w.width), x1: idx % w.width, y1: Math.floor(idx / w.width) });
        this.toast('Zona apagada');
        break;
      case 'cancelTask':
        if (sel.type === 'colonist') {
          g.cancelColonistTask(sel.id);
          this.toast('Tarefa cancelada');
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

  closeModal(): void {
    this.modalRender = null;
    $('modal').classList.remove('show');
  }

  private refreshModal(force = false): void {
    if (!this.modalRender) return;
    const html = this.modalRender();
    if (force || html !== this.modalHtml) {
      this.modalHtml = html;
      $('modal-body').innerHTML = html;
    }
  }

  private openCropPicker(): void {
    this.openModal(
      () =>
        `<h2>Escolha a cultura</h2><div class="grid3">${Object.entries(CROPS)
          .map(([k, c]) => {
            const days = Math.round(c.grow / TICKS_PER_MONTH * 10) / 10;
            return `<button class="big" data-act="crop" data-crop="${k}">${c.name}<small>${days} mês · rende ${c.yield}</small></button>`;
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
        row('Riqueza', String(g.wealth())) +
        row('Camas', String(g.bedCount())) +
        row('Mortes de colonos', String(g.stats.deaths)) +
        row('Inimigos mortos', String(g.stats.kills)) +
        row('Níveis alcançados', String(g.mission.level)) +
        row('Tempo gasto', `${(g.tick / (TICKS_PER_MONTH * 12)).toFixed(1)} anos`) +
        `<p class="hint">Novos colonos chegam quando há camas livres.</p>`;
    } else if (this.tab === 'stock') {
      const counts = g.countAll();
      body = `<div class="grid3">${ITEM_ORDER.map(
        (t) => `<div class="stat"><span>${ITEM_INFO[t].name}</span><b>${counts[t]}</b></div>`,
      ).join('')}</div><p class="hint">Inclui itens soltos e em zonas de estoque.</p>`;
    } else if (this.tab === 'units') {
      body = `<div class="units">${g.colonists
        .map(
          (c) => `<div class="unit" data-act="focus" data-id="${c.id}">
            <div class="uh"><b>${c.name}</b><span>${face(c.mood)}</span></div>
            <small>${ROLE_NAME[c.role]} · ${taskLabel(c)}</small>
            ${bar(c.hp, '#e44')}${bar(c.hunger, '#e8a030')}${bar(c.energy, '#5ac8fa')}
          </div>`,
        )
        .join('')}</div><p class="hint">Vida, fome e energia. Toque para focar na câmera.</p>`;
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
        <p class="hint">1) Construa uma Fornalha. 2) Minere pedras com pontos laranja para obter minério. 3) Cada lingote usa 2 minérios e 1 madeira. Os lingotes são entregues automaticamente.</p>`;
    });
  }

  private openEvents(): void {
    this.openModal(
      () =>
        `<h2>Últimos eventos</h2><div class="events">${[...this.game.events]
          .reverse()
          .map((e) => `<div class="ev ${e.kind}"><span>${formatDate(e.tick)}</span> ${e.text}</div>`)
          .join('')}</div>`,
    );
  }

  private openSquad(): void {
    const g = this.game;
    this.openModal(
      () =>
        `<h2>Esquadrão Alfa</h2><div class="units">${g.colonists
          .map(
            (c) => `<button class="unit ${c.squad ? 'on' : ''}" data-act="squad" data-id="${c.id}">
              <b>${c.name}</b><small>${c.squad ? 'No esquadrão' : 'Toque para recrutar'}</small></button>`,
          )
          .join('')}</div>
          <button class="big" data-act="draft">${g.squad.drafted ? 'Dispensar esquadrão' : 'Convocar esquadrão'}</button>
          <p class="hint">Convocados vão até o ponto marcado (Militares → Ponto) e atacam invasores num raio maior. O esquadrão causa mais dano.</p>`,
      {
        squad: (d) => g.toggleSquadMember(Number(d.id)),
        draft: () => g.setDrafted(!g.squad.drafted),
      },
    );
  }

  private openGameMenu(): void {
    this.openModal(
      () => `<h2>Jogo</h2><div class="grid3">
        <button class="big" data-act="save">Salvar agora</button>
        <button class="big" data-act="help">Como jogar</button>
        <button class="big danger" data-act="new">Novo jogo</button></div>
        <p class="hint">O jogo salva sozinho a cada 20 segundos.</p>`,
      {
        save: () => void this.hooks.save().then(() => this.toast('Jogo salvo')),
        help: () => this.openHelp(),
        new: () => this.openConfirmNew(),
      },
    );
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
        <li><b>Arraste</b> o mapa com um dedo; use <b>pinça</b> para zoom.</li>
        <li><b>Zonas → Estoque</b>: marque uma área para guardar recursos.</li>
        <li><b>Pedidos → Cortar / Minerar</b>: arraste sobre árvores ou pedra. Os colonos trabalham sozinhos.</li>
        <li><b>Zonas → Fazenda</b>: escolha a cultura e marque o terreno. Planta na primavera e no verão.</li>
        <li><b>Construir</b>: camas (colonos dormem melhor e novos chegam), paredes e fornalha.</li>
        <li><b>Missão</b>: funda lingotes de ferro na fornalha para subir de nível.</li>
        <li>Invasores atacam de tempos em tempos. Use <b>Militares</b> para convocar o esquadrão.</li>
        <li>Com uma ferramenta ativa, use <b>dois dedos</b> para mover a câmera.</li></ol>`,
    );
  }

  // ------------------------------------------------------------ atualização por frame

  update(now: number): void {
    const g = this.game;
    $('date').textContent = `${isNight(g.tick) ? '🌙' : '☀️'} ${formatClock(g.tick)}  ${formatDate(g.tick)}`;
    document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((b) =>
      b.classList.toggle('active', Number(b.dataset.speed) === g.speed),
    );
    if (now - this.lastSlow < 250) return;
    this.lastSlow = now;

    const season = seasonOf(g.tick);
    $('season').textContent = isPlantingSeason(g.tick) ? '+ época de plantio +' : SEASONS[season];
    $('season').classList.toggle('plant', isPlantingSeason(g.tick));
    $('mission').textContent = `Lingotes ${Math.min(g.countItem('ingot'), g.mission.target)}/${g.mission.target} · 👥 ${g.colonists.length}`;
    this.updateMenu();
    this.refreshModal();
    this.updateCard();

    const last = g.events[g.events.length - 1];
    const unread = last && last.kind !== 'info' && g.tick - last.tick < 40;
    $('btn-events').classList.toggle('alert', !!unread);

    if (g.gameOver && !this.overShown) {
      this.overShown = true;
      this.openModal(
        () => `<h2>Fim de jogo</h2><p class="hint">Todos os colonos morreram após ${(g.tick / (TICKS_PER_MONTH * 12)).toFixed(1)} anos.</p>
          <button class="big danger" data-act="again">Novo jogo</button>`,
        { again: () => this.hooks.newGame() },
      );
    }
  }

  private updateCard(): void {
    const card = $('card');
    const model: Card | null = ui.sel ? describe(this.game, ui.sel) : null;
    if (ui.sel && !model) ui.sel = null;
    card.classList.toggle('show', !!model);
    if (!model) return;
    const html = `<div class="ch"><span class="ci">${model.icon}</span><b>${model.title}</b></div>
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

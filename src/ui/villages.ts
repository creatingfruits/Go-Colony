import { CULTURES, STANCE_ICON, STANCE_NAME } from '../data/villages';
import { ITEMS, ROLE_ICON, ROLE_NAME } from '../data/defs';
import { traitOf, TRAIT_INFO } from '../data/traits';
import { ALLIANCE_COST, CITIZEN_COST, PEACE_COST, dayFlow, forSale, sellPrice, squadPower, strikeOdds, villagePower } from '../sim/diplomacy';
import { pendingLetters, type Letter } from '../sim/events';
import { POI_INFO } from '../sim/poi';
import type { Game } from '../sim/game';
import { stanceOf, villageLevel, type Village } from '../sim/village';
import { Tile, SURFACE_H, SURFACE_W } from '../sim/world';
import { DAY_TICKS, formatClock, dayNumber } from '../sim/common';
import { itemIcon } from './icons';
import { infoButton } from './info';

const TIER_NAME = ['Sem armadura', 'Couro', 'Ferro', 'Aço'];
const relBar = (r: number): string => `<div class="relbar"><i style="left:${(r + 100) / 2}%"></i></div>`;
const dist = (g: Game, v: Village): number => Math.round(Math.hypot(v.x - g.colony.x, v.y - g.colony.y));
/** Seta da direção da aldeia vista da colônia. */
const compass = (g: Game, v: Village): string => ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'][Math.round(Math.atan2(v.y - g.colony.y, v.x - g.colony.x) / (Math.PI / 4) + 8) % 8];

// ------------------------------------------------------------------ mapa-múndi

const TILE_RGB: Record<number, [number, number, number]> = {
  [Tile.Grass]: [91, 154, 58],
  [Tile.Dirt]: [180, 122, 70],
  [Tile.Stone]: [141, 145, 155],
  [Tile.Water]: [61, 122, 168],
  [Tile.Sand]: [220, 196, 135],
  [Tile.Shallow]: [128, 200, 214],
  [Tile.Cave]: [74, 68, 63],
};

let mapCache: { key: string; url: string } | null = null;

/** Imagem do mapa da superfície (4 tiles por pixel), guardada enquanto o terreno não muda de jeito. */
export function worldMapImage(g: Game): string {
  const key = `${g.seed}:${g.tick - (g.tick % 4800)}`;
  if (mapCache?.key === key) return mapCache.url;
  const S = 4;
  const w = Math.floor(SURFACE_W / S);
  const h = Math.floor(SURFACE_H / S);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(w, h);
  const world = g.world;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0;
      let gr = 0;
      let b = 0;
      let n = 0;
      for (let dy = 0; dy < S; dy += 2) {
        for (let dx = 0; dx < S; dx += 2) {
          const i = world.index(x * S + dx, y * S + dy);
          let c = TILE_RGB[world.tiles[i]] ?? TILE_RGB[Tile.Grass];
          if (world.trees[i] && world.tiles[i] !== Tile.Water) c = [52, 112, 48];
          r += c[0];
          gr += c[1];
          b += c[2];
          n++;
        }
      }
      const o = (y * w + x) * 4;
      img.data[o] = r / n;
      img.data[o + 1] = gr / n;
      img.data[o + 2] = b / n;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL();
  mapCache = { key, url };
  return url;
}

function mapHtml(g: Game): string {
  const pct = (x: number, y: number): string => `left:${(x / SURFACE_W) * 100}%;top:${(y / SURFACE_H) * 100}%`;
  const marks = g.villages
    .filter((v) => v.discovered)
    .map((v) => {
      const c = CULTURES[v.culture];
      const st = stanceOf(v);
      return `<button class="wm" style="${pct(v.x, v.y)};background:${c.color};border-color:${st === 'hostile' ? '#ff4040' : st === 'friendly' ? '#4cd964' : '#fff'}" data-act="vopen" data-v="${v.id}" title="${v.name}">${c.icon}</button>`;
    })
    .join('');
  const pois = g.pois
    .filter((p) => p.discovered)
    .map((p) => `<button class="wm poi" style="${pct(p.x, p.y)}" data-act="poigo" data-id="${p.id}" title="${POI_INFO[p.kind].name}">${POI_INFO[p.kind].icon}</button>`)
    .join('');
  const army = g.enemies.filter((e) => e.village && !e.cave).slice(0, 40).map((e) => `<i class="wd" style="${pct(e.x, e.y)}"></i>`).join('');
  const me = `<button class="wm home" style="${pct(g.colony.x, g.colony.y)}" data-act="vhome" title="Sua colônia">🏠</button>`;
  return `<div class="worldmap"><img src="${worldMapImage(g)}" alt="Mapa" />${army}${pois}${marks}${me}</div>`;
}

// ------------------------------------------------------------------ lista e ficha

export function villagesHtml(g: Game): string {
  const known = g.villages.filter((v) => v.discovered);
  const unknown = g.villages.length - known.length;
  const rows = known
    .sort((a, b) => dist(g, a) - dist(g, b))
    .map((v) => {
      const c = CULTURES[v.culture];
      const st = stanceOf(v);
      const tags = `${v.war ? ' ⚔️' : ''}${v.allied ? ' 🤝' : ''}${v.caravanUntil > g.tick ? ' 💰' : ''}${g.raid?.village === v.id ? ' 🚨' : ''}`;
      return `<button class="vrow" data-act="vopen" data-v="${v.id}"><span class="vic" style="background:${c.color}">${c.icon}</span><span class="vtx"><b>${v.name}${tags}</b><small>${c.name} · ${STANCE_ICON[st]} ${STANCE_NAME[st]} · ${compass(g, v)} ${dist(g, v)} tiles</small>${relBar(v.relation)}</span></button>`;
    })
    .join('');
  const dep = g.villages.filter((v) => v.discovered && v.trade > 0).length;
  return `<h2>🏘️ Aldeias</h2>
    ${mapHtml(g)}
    <p class="hint">Marcadores mostram as aldeias descobertas (borda verde = amiga, vermelha = hostil). ${unknown > 0 ? `Há ${unknown} aldeia(s) ainda desconhecida(s): explore o mapa com seus colonos ou arraste a câmera.` : 'Você conhece todas as aldeias.'}</p>
    <div class="row"><span>🪙 Moedas</span><b>${g.gold}</b></div>
    ${rows || '<p class="hint">Nenhuma aldeia descoberta ainda.</p>'}
    ${(() => {
      const places = g.pois.filter((p) => p.discovered).sort((a, b) => Math.hypot(a.x - g.colony.x, a.y - g.colony.y) - Math.hypot(b.x - g.colony.x, b.y - g.colony.y));
      if (!places.length) return `<div class="sec">Lugares</div><p class="hint">Há ${g.pois.length} lugares misteriosos pelo mapa (santuários, ruínas, covis...). Explore para descobri-los.</p>`;
      return `<div class="sec">Lugares descobertos (${places.length}/${g.pois.length})</div>${places
        .map((p) => {
          const i = POI_INFO[p.kind];
          const d = Math.round(Math.hypot(p.x - g.colony.x, p.y - g.colony.y));
          const st = p.kind === 'bandits' ? (p.done ? 'destruído' : 'perigoso') : ['ruins', 'camp', 'caravan', 'traveler'].includes(p.kind) ? (p.done ? 'explorado' : 'inexplorado') : g.tick < p.cooldown ? 'descansando' : 'pronto';
          return `<button class="vrow" data-act="poigo" data-id="${p.id}"><span class="vic">${i.icon}</span><span class="vtx"><b>${i.name}</b><small>${st} · ${d} tiles</small></span></button>`;
        })
        .join('')}`;
    })()}
    <p class="hint">${dep} aldeia(s) com comércio. Toque numa aldeia para negociar, fazer amizade ou declarar guerra.</p>`;
}

function actionBtn(act: string, label: string, v: Village, extra = '', disabled = false): string {
  return `<button class="big ${disabled ? 'lock' : ''}" data-act="${act}" data-v="${v.id}" ${extra}>${label}</button>`;
}

export function villageHtml(g: Game, id: number): string {
  const v = g.villages[id - 1];
  if (!v || !v.discovered) return '<h2>Aldeia desconhecida</h2>';
  const c = CULTURES[v.culture];
  const st = stanceOf(v);
  const lvl = villageLevel(v);
  const enemies = v.wars.map((k) => g.villages[k - 1]).filter(Boolean);
  const soldiers = g.colonists.filter((k) => k.squad && k.hp >= 40).length;
  const odds = Math.round(strikeOdds(g, v) * 100);
  const wanted = c.wants.map((t) => `<span class="chipi">${ITEMS[t] ? `<img class="ii" src="${itemIcon(t)}" alt="" /> ${ITEMS[t].name}` : t}</span>`).join(' ');
  const sale = forSale(v, g.tick)
    .slice(0, 12)
    .map(([item, qty, price]) => {
      return `<div class="slot"><img class="ii" src="${itemIcon(item)}" alt="" /><span>${ITEMS[item].name} <small>${qty} à venda</small></span><b>${price} 🪙</b>${infoButton(`item:${item}`)}<button data-act="vbuy" data-v="${v.id}" data-item="${item}" data-n="1">+1</button><button data-act="vbuy" data-v="${v.id}" data-item="${item}" data-n="5">+5</button></div>`;
    })
    .join('');
  const counts = g.countAll();
  const mine = Object.keys(counts)
    .filter((t) => (counts[t] ?? 0) > 0 && ITEMS[t] && ITEMS[t].value > 0)
    .sort((a, b) => sellPrice(v, b) * Math.min(5, counts[b]) - sellPrice(v, a) * Math.min(5, counts[a]))
    .slice(0, 12)
    .map((t) => `<div class="slot"><img class="ii" src="${itemIcon(t)}" alt="" /><span>${ITEMS[t].name} ${c.wants.includes(t) ? '⭐' : ''} <small>você tem ${counts[t]}</small></span><b>${sellPrice(v, t)} 🪙</b>${infoButton(`item:${t}`)}<button data-act="vsell" data-v="${v.id}" data-item="${t}" data-n="1">−1</button><button data-act="vsell" data-v="${v.id}" data-item="${t}" data-n="5">−5</button></div>`)
    .join('');
  const stock = Object.keys(v.stock).filter((t) => v.stock[t] >= 1 && ITEMS[t]).length;
  return `<h2><span class="vic" style="background:${c.color}">${c.icon}</span> ${v.name}</h2>
    <p class="hint">${c.name} · ${STANCE_ICON[st]} <b>${STANCE_NAME[st]}</b>${v.allied ? ' · 🤝 aliada' : ''}${v.war ? ' · ⚔️ em guerra' : ''} · a ${dist(g, v)} tiles${v.caravanUntil > g.tick ? ' · 💰 caravana na colônia' : ''}</p>
    <div class="sec">Relação ${Math.round(v.relation)}</div>${relBar(v.relation)}
    <div class="grid3" style="margin:8px 0"><button class="big" data-act="vgo" data-v="${v.id}">📍 Ir até lá</button><button class="big" data-act="vlist">← Aldeias</button></div>
    <p>${c.desc}</p>
    <div class="row"><span>👥 População</span><b>${v.pop}</b></div>
    <div class="row"><span>🛡️ Guardas</span><b>${v.guards} · ${TIER_NAME[v.tier]}</b></div>
    <div class="row"><span>🏗️ Desenvolvimento</span><b>nível ${lvl} · ${v.built}/${v.steps.length} construções</b></div>
    <div class="row"><span>📈 Prosperidade</span><b>${Math.round(v.prosperity * 100)}%</b></div>
    <div class="row"><span>⚔️ Poder militar</span><b>${villagePower(v)} (sua esquadra: ${squadPower(g)})</b></div>
    ${enemies.length ? `<div class="row"><span>🔥 Em guerra com</span><b>${enemies.map((e) => e.name).join(', ')}</b></div>` : ''}
    <div class="sec">Peculiaridades</div><ul class="help">${c.perks.map((p) => `<li>${p}</li>`).join('')}</ul>
    <div class="sec">O que mais querem</div><div>${wanted}</div>
    <div class="sec">Diplomacia</div>
    <div class="grid3">
      ${actionBtn('vgift', '🎁 Presente (30 🪙)', v, 'data-kind="coins"')}
      ${actionBtn('vgift', '🎁 Presente querido', v, 'data-kind="wanted"')}
      ${actionBtn('vaid', '🙏 Pedir ajuda', v)}
      ${v.allied ? '' : actionBtn('vally', `🤝 Aliança (${ALLIANCE_COST} 🪙)`, v)}
      ${v.war ? actionBtn('vpeace', `🕊️ Pedir paz (${PEACE_COST} 🪙)`, v) : actionBtn('vwar', '⚔️ Declarar guerra', v)}
      ${actionBtn('vrecruit', `👤 Convidar cidadão (${CITIZEN_COST} 🪙)`, v)}
      ${actionBtn('vsendpick', '➡️ Enviar um colono', v)}
      ${actionBtn('vstrike', `🗡️ Expedição militar (${odds}% de vitória)`, v)}
    </div>
    <p class="hint">${soldiers} soldado(s) saudável(is) na esquadra. A expedição exige 3 e deixa a aldeia em guerra: ela jurará vingança.</p>
    <div class="sec">Comprar (${stock} produtos)</div>${sale || '<p class="hint">Nada à venda agora.</p>'}
    <div class="sec">Vender</div>${mine || '<p class="hint">Seu estoque está vazio.</p>'}
    <p class="hint">Preços mudam com a relação, a cultura e a escassez. Amigos cobram menos; aliados, ainda menos. ⭐ = produto que a aldeia valoriza.</p>`;
}

export function sendPickHtml(g: Game, id: number): string {
  const v = g.villages[id - 1];
  const rows = g.colonists
    .map((c) => `<button class="vrow" data-act="vsend" data-v="${id}" data-id="${c.id}"><span class="vic">${ROLE_ICON[c.role]}</span><span class="vtx"><b>${c.name}</b><small>${ROLE_NAME[c.role]} · ${TRAIT_INFO[traitOf(c.id)].icon} ${TRAIT_INFO[traitOf(c.id)].name}</small></span></button>`)
    .join('');
  return `<h2>Enviar um colono a ${v?.name ?? ''}</h2><p class="hint">Ele passa a viver lá. A aldeia paga um bônus e a relação melhora bastante.</p>${rows}<button class="big" data-act="vopen" data-v="${id}">← Voltar</button>`;
}

// ------------------------------------------------------------------ cartas

const when = (g: Game, tick: number): string => {
  const h = Math.max(0, Math.round((g.tick - tick) / (DAY_TICKS / 24)));
  return h < 1 ? 'agora' : h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} dia(s)`;
};

function letterCard(g: Game, l: Letter, answered: boolean): string {
  const v = g.villages[l.village - 1];
  const c = v ? CULTURES[v.culture] : null;
  const opts = answered ? '' : `<div class="grid3">${l.options.map((o) => `<button class="big ${o.id === 'pay' || o.id === 'accept' || o.id === 'help' ? '' : 'sub'}" data-act="lans" data-id="${l.id}" data-opt="${o.id}">${o.label}</button>`).join('')}</div>`;
  const left = l.kind === 'ultimatum' && !answered ? `<p class="hint lack">⏳ O prazo termina ${Math.max(0, Math.ceil((l.expires - g.tick) / (DAY_TICKS / 24)))} h de jogo.</p>` : '';
  return `<div class="letter ${l.kind === 'ultimatum' ? 'ult' : ''}"><div class="lh"><span class="vic" style="background:${c?.color ?? '#555'}">${c?.icon ?? '✉️'}</span><b>${l.title}</b><small>${v?.name ?? ''} · ${when(g, l.tick)}</small></div><p class="lt">${l.text}</p>${left}${opts}</div>`;
}

export function lettersHtml(g: Game): string {
  const pend = pendingLetters(g).sort((a, b) => b.tick - a.tick);
  const done = g.letters.filter((l) => l.delivered && l.resolved).sort((a, b) => b.tick - a.tick).slice(0, 5);
  return `<h2>✉️ Cartas</h2>${pend.map((l) => letterCard(g, l, false)).join('') || '<p class="hint">Nenhuma carta esperando resposta. As aldeias escrevem de tempos em tempos: convites, pedidos de ajuda, propostas, avisos e... ultimatos.</p>'}${done.length ? `<div class="sec">Respondidas</div>${done.map((l) => letterCard(g, l, true)).join('')}` : ''}`;
}

// ------------------------------------------------------------------ economia

export function economyHtml(g: Game): string {
  const flow = dayFlow(g);
  const row = (k: string, v: string): string => `<div class="row"><span>${k}</span><b>${v}</b></div>`;
  const ledger = g.ledger
    .slice(0, 14)
    .map((e) => `<div class="row"><span>${e.text}<small> · Dia ${dayNumber(e.tick)} ${formatClock(e.tick).slice(0, 5)}</small></span><b class="${e.amount < 0 ? 'lack' : 'gain'}">${e.amount > 0 ? '+' : ''}${e.amount} 🪙</b></div>`)
    .join('');
  const partners = g.villages
    .filter((v) => v.discovered)
    .sort((a, b) => b.trade - a.trade)
    .slice(0, 6)
    .map((v) => `<div class="row"><span>${CULTURES[v.culture].icon} ${v.name} <small>${STANCE_NAME[stanceOf(v)]}</small></span><b>${v.trade} 🪙 negociados</b></div>`)
    .join('');
  return (
    row('🪙 Moedas', String(g.gold)) +
    row('Entradas (24 h)', `+${flow.income}`) +
    row('Saídas (24 h)', `−${flow.spent}`) +
    row('Riqueza da colônia', String(g.wealth())) +
    `<div class="sec">Parceiros comerciais</div>${partners || '<p class="hint">Descubra aldeias e negocie com elas.</p>'}` +
    `<div class="sec">Últimas transações</div>${ledger || '<p class="hint">Nenhuma transação ainda. Venda itens ou compre de aldeias amigas.</p>'}` +
    '<p class="hint">Fontes de renda: vender produtos, enviar cidadãos, pilhagens e espólios de soldados de aldeias. Gastos: compras, presentes, tributos, alianças e convites. Venda o que as aldeias mais querem (⭐) para ganhar mais.</p>'
  );
}

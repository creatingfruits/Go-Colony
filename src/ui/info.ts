import { CROPS, ITEMS, STATION_WORK, WORK_NAME, buildable, isGear, type ItemType } from '../data/defs';
import { RECIPES } from '../data/recipes';
import { FLOORS, STRUCTS } from '../data/structs';
import { floorIcon, itemIcon, structIcon } from './icons';
import { itemStats } from './inspect';
import { DAY_TICKS } from '../sim/common';

/**
 * Textos do botão ℹ️: o que é, para que serve, como conseguir e dicas.
 * A referência tem a forma "item:wood", "struct:41" ou "floor:1".
 */

const CAT_NAME: Record<string, string> = {
  resource: 'Recurso',
  material: 'Material',
  food: 'Comida',
  drink: 'Bebida',
  medical: 'Remédio',
  ammo: 'Munição',
  tool: 'Ferramenta',
  weapon: 'Arma',
  armor: 'Armadura',
  clothes: 'Roupa',
};

const STRUCT_CAT: Record<string, string> = {
  wall: 'Parede e abertura',
  furniture: 'Mobília',
  station: 'Bancada',
  deco: 'Decoração',
  mine: 'Mina',
  defense: 'Defesa',
  floor: 'Piso',
};

/** Como conseguir recursos que não saem de uma receita. */
const SOURCE: Record<string, string> = {
  wood: 'Marque árvores em Pedidos → Cortar. Cada árvore rende 4 madeiras. Zonas de Floresta replantam árvores sozinhas.',
  stone: 'Marque pedras em Pedidos → Minerar. Cada pedra rende 3. Também sai de meteoros.',
  ore: 'Minere pedras com pontos laranja (veios de ferro) na superfície ou no subsolo. Meteoros também deixam minério.',
  coal: 'Minere pedras com pontos pretos (carvão), principalmente no subsolo.',
  gem: 'Minere pedras com cristais no subsolo. Meteoros deixam gemas. É raro.',
  hide: 'Cace cervos, javalis e coelhos (Pedidos → Caçar). Cada animal abatido pode deixar couro cru.',
  silk: 'Aranhas das cavernas, no subsolo, deixam seda quando morrem.',
  fish: 'Pedidos → Pescar em tiles de água rasa. Uma vara de pescar acelera muito.',
  meat: 'Cace animais selvagens (Pedidos → Caçar).',
  arrow: 'Arqueiros inimigos às vezes deixam flechas ao morrer. Também se fabrica na Bancada de trabalho.',
};

/** Descrições curtas dos itens que não são óbvios pelos números. */
const ITEM_DESC: Record<string, string> = {
  wood: 'Material básico de construção, combustível de fogueiras e fornalhas e ingrediente de quase tudo no começo do jogo.',
  stone: 'Material de construção e base de ferramentas simples. Vira tijolo na bancada de pedreiro.',
  ore: 'Derretido na fornalha vira lingote de ferro. Base de ferramentas, armas e armaduras melhores.',
  coal: 'Combustível forte da fornalha: rende o dobro de lingotes e é necessário para fazer aço.',
  hide: 'Couro ainda sujo. No curtume vira couro de verdade.',
  gem: 'Cristal raro. Usado em poções de mana, cajados e na Mesa arcana.',
  silk: 'Fibra resistente. Na tecelagem rende tecido e corda.',
  coffee_bean: 'Grão torrado na cozinha vira café, que recupera energia.',
  cotton: 'Fibra para tecido e corda.',
  flax: 'Fibra para tecido, corda e ataduras.',
  herb: 'Erva usada em chá, remédio e poção de mana.',
  charcoal: 'Madeira queimada: combustível de fornalha, sem precisar de minas de carvão.',
  ingot: 'Ferro refinado. Base de armas, armaduras, escudos, ferramentas e da Forja. Também é a meta da missão.',
  steel: 'Aço: o melhor material comum. Exige lingotes e carvão e uma Forja.',
  flour: 'Vira pão e tortas na cozinha.',
  cloth: 'Tecido para roupas, bandagens e coletes.',
  cord: 'Corda para arcos, bolsas, armaduras de couro e cajados.',
  leather: 'Couro curtido: armaduras leves, bolsas e roupas quentes.',
  plank: 'Madeira serrada. Usada em pisos, móveis e bancadas melhores.',
  brick: 'Tijolo: paredes e pisos mais resistentes e bonitos que a pedra.',
  arrow: 'Munição de arcos e balistas. É gasta a cada disparo.',
  mana_potion: 'Bebida que recupera mana de um mago na hora. Os magos a procuram sozinhos quando a mana acaba.',
  coffee: 'Recupera bastante energia e dá humor por um tempo: ótimo para turnos longos.',
  beer: 'Dá muito humor por bastante tempo. Ajuda a manter a colônia feliz.',
  herbal_tea: 'Recupera um pouco de energia e vida e melhora o humor.',
  bandage: 'Cura ferimentos leves. Colonos feridos a procuram.',
  medicine: 'Cura ferimentos graves.',
  jerky: 'Comida que dura e empilha muito. Boa para estoques grandes.',
  oak_staff: 'Cajado básico de mago: reforça um pouco o poder das magias e a recuperação de mana.',
  crystal_staff: 'Cajado com cristal: foco bem maior que o de carvalho.',
  arcane_staff: 'O melhor cajado: foco enorme. Caro e demorado de fazer.',
  leather_bag: 'Bolsa pequena: o colono carrega mais itens de uma vez. Ocupa o lugar da armadura.',
  backpack: 'Mochila grande para carregadores. Ocupa o lugar da armadura.',
  explorer_pack: 'Mochila de explorador: muita capacidade para quem faz transporte pesado.',
};

/** Descrições das construções. */
const STRUCT_DESC: Record<string, string> = {
  wall_wood: 'Parede barata e rápida. Fecha cômodos e abriga do frio, mas queima fácil e cai rápido sob ataque.',
  wall_stone: 'Parede resistente e barata. Boa defesa no começo.',
  wall_brick: 'Parede forte e mais bonita que a de pedra.',
  wall_iron: 'A parede mais resistente. Cara, mas aguenta muitos golpes.',
  fence: 'Cerca baixa. Delimita áreas e segura animais, mas não protege de invasores.',
  window: 'Parede com janela: deixa a luz entrar e deixa o cômodo mais bonito.',
  door_wood: 'Passagem para colonos. Invasores precisam quebrá-la para entrar.',
  door_iron: 'Porta reforçada: bem mais difícil de derrubar.',
  bed_hay: 'Cama simples. Descansa pouco, mas é melhor que dormir no chão (que dá humor ruim).',
  bed_wood: 'Cama de madeira: descanso normal. Um quarto fechado com cama própria dá bônus de humor.',
  bed_comfy: 'Cama confortável: restaura a energia mais rápido e dá o melhor humor ao acordar.',
  table: 'Mesa. Colonos comem melhor perto dela (e de cadeiras) e ganham humor.',
  chair: 'Cadeira. Colocada na frente de uma bancada, aumenta a eficiência de quem trabalha ali.',
  chest: 'Guarda itens em pilhas organizadas. Perto de uma zona de estoque vira estoque; dentro de um quarto vira armário pessoal.',
  torch: 'Ilumina a noite num raio pequeno.',
  statue: 'Decoração que melhora o humor da área.',
  flowerpot: 'Vaso barato que deixa o ambiente mais agradável.',
  rug: 'Tapete: aumenta a beleza do cômodo.',
  crystal_statue: 'Estátua rara que embeleza bastante e brilha.',
  lantern: 'Lanterna de cristal: ilumina bem e embeleza.',
  bookshelf: 'Estante de livros: melhora o humor de quem passa por perto.',
  fountain: 'Fonte: decoração valiosa que deixa o ambiente muito mais agradável.',
  scarecrow: 'Espantalho: afasta animais e ajuda as plantações a crescerem mais rápido num raio curto.',
  lamp_post: 'Poste de luz: ilumina uma boa área à noite.',
  banner: 'Estandarte: decoração que dá uma identidade à colônia.',
  palisade: 'Cerca de estacas: bloqueia o caminho e é barata. Boa primeira linha de defesa.',
  battlement: 'Muralha com ameias: muito resistente.',
  gate_wood: 'Portão: colonos passam, invasores precisam quebrar.',
  gate_iron: 'Portão de ferro: a entrada mais segura.',
  tower: 'Torre de vigia. Arqueiros no alto atiram de longe e levam metade do dano das flechas. Atribua postos em Militares.',
  guard_post: 'Posto avançado: ponto de patrulha e defesa para soldados.',
  spikes: 'Espinhos: ferem os invasores que passam por cima. Gastam com o uso.',
  ballista: 'Balista: dispara flechas grandes à distância. Precisa de flechas em estoque e de um soldado.',
  recruit_board: 'Quadro de recrutamento: permite fazer campanhas para atrair colonos de uma função específica (custa tábuas e comida).',
  mine_entrance: 'Abre o caminho para o subsolo: cavernas, minérios, cristais e monstros. Você decide quem pode entrar.',
  stairs: 'Escada entre a superfície e a caverna.',
  campfire: 'Esquenta quem está perto, ilumina e cozinha receitas simples. Também faz carvão vegetal.',
  workbench: 'Faz ferramentas de madeira e pedra, armas simples, arcos, flechas, escudos e bolsas de couro.',
  sawmill: 'Serra madeira em tábuas.',
  furnace: 'Derrete minério em lingotes de ferro e faz aço (precisa de carvão).',
  smithy: 'Forja armas, armaduras, escudos e ferramentas de ferro e aço.',
  kitchen: 'Cozinha refeições melhores: pães, ensopados, tortas, espetos, café e chás.',
  mill: 'Mói trigo e milho em farinha.',
  loom: 'Tece tecido, corda e roupas.',
  tannery: 'Cura couro cru em couro.',
  masonry: 'Transforma pedra em tijolos.',
  brewery: 'Faz cerveja, que dá muito humor.',
  arcane_table: 'Faz poções de mana e cajados de mago.',
  medbench: 'Faz ataduras e remédios.',
  floor_wood: 'Piso de madeira: anda-se mais rápido e fica mais bonito.',
  floor_stone: 'Piso de pedra: barato e rápido de andar.',
  floor_brick: 'Piso de tijolo: o mais rápido e o mais bonito.',
};

const link = (ref: string, label: string, icon?: string): string =>
  `<button class="chip" data-act="info" data-ref="${ref}">${icon ? `<img class="ii" src="${icon}" alt="" /> ` : ''}${label}</button>`;

const itemLink = (t: ItemType, qty?: number): string => link(`item:${t}`, `${qty ? `${qty}× ` : ''}${ITEMS[t].name}`, itemIcon(t));

const costLine = (cost: Record<string, number | undefined>): string =>
  Object.keys(cost)
    .map((t) => itemLink(t, cost[t]))
    .join(' ');

const section = (title: string, body: string): string => (body ? `<div class="sec">${title}</div>${body}` : '');
const rows = (list: Array<[string, string]>): string => list.map(([k, v]) => `<div class="row"><span>${k}</span><b>${v}</b></div>`).join('');

const seconds = (ticks: number): string => `${Math.max(1, Math.round(ticks / 10))} s`;

function recipeLine(r: (typeof RECIPES)[number], showOut: boolean): string {
  const ins = Object.keys(r.in)
    .map((t) => itemLink(t, r.in[t]))
    .join(' ');
  const outs = Object.keys(r.out)
    .map((t) => itemLink(t, r.out[t]))
    .join(' ');
  return `<div class="rinfo">${link(`struct:${r.station}`, STRUCTS[r.station].name, structIcon(r.station))}<div>${ins}<span class="arrow">→</span>${showOut ? outs : ''}</div><small>${seconds(r.work)} de trabalho</small></div>`;
}

function itemInfo(type: ItemType): string {
  const d = ITEMS[type];
  if (!d) return '<h2>Item desconhecido</h2>';
  const lines: string[] = [];
  const desc = ITEM_DESC[type] ?? genericItemDesc(type);
  const stats = itemStats(type);
  const made = RECIPES.filter((r) => (r.out[type] ?? 0) > 0);
  const crops = Object.entries(CROPS).filter(([, c]) => c.item === type);
  const how: string[] = [];
  if (SOURCE[type]) how.push(`<p class="hint">${SOURCE[type]}</p>`);
  for (const [, c] of crops) how.push(`<p class="hint">Cultive em uma Zona → Fazenda com <b>${c.name}</b>: cresce em cerca de ${Math.round((c.grow / DAY_TICKS) * 10) / 10} dias e rende ${c.yield} por planta. Só na primavera e no verão.</p>`);
  how.push(...made.map((r) => recipeLine(r, true)));
  if (!how.length) how.push('<p class="hint">Não se fabrica nem se planta: aparece como saque, evento ou comércio.</p>');
  const used = RECIPES.filter((r) => (r.in[type] ?? 0) > 0);
  const usedOut = [...new Set(used.flatMap((r) => Object.keys(r.out)))].filter((t) => t !== type);
  const builds = [...Object.values(STRUCTS), ...Object.values(FLOORS)].filter((s) => !s.hidden && (s.cost[type] ?? 0) > 0);
  const useParts: string[] = [];
  if (usedOut.length) useParts.push(`<div>Receitas: ${usedOut.slice(0, 14).map((t) => itemLink(t)).join(' ')}${usedOut.length > 14 ? ' …' : ''}</div>`);
  if (builds.length) useParts.push(`<div>Construções: ${builds.slice(0, 14).map((s) => link(s.cat === 'floor' ? `floor:${s.id}` : `struct:${s.id}`, s.name, s.cat === 'floor' ? floorIcon(s.id) : structIcon(s.id))).join(' ')}${builds.length > 14 ? ' …' : ''}</div>`);
  lines.push(
    `<h2><img class="ii big" src="${itemIcon(type)}" alt="" /> ${d.name}</h2>`,
    `<p class="hint">${CAT_NAME[d.cat] ?? d.cat} · valor ${d.value}${isGear(type) ? ' · equipamento (não empilha)' : ''}</p>`,
    `<p>${desc}</p>`,
    stats.length ? section('Atributos', rows(stats)) : '',
    section('Como conseguir', how.join('')),
    section('Para que serve', useParts.join('')),
  );
  return lines.join('');
}

function genericItemDesc(type: ItemType): string {
  const d = ITEMS[type];
  switch (d.cat) {
    case 'food':
      return `Comida: recupera ${d.food ?? 0} de fome${d.mood ? ` e dá humor +${d.mood} por um tempo` : ''}. Os colonos comem sozinhos quando a fome aperta; comidas melhores deixam todos mais felizes.`;
    case 'drink':
      return 'Bebida consumida pelos colonos quando precisam.';
    case 'tool':
      return `Ferramenta: o colono que a equipa trabalha ${d.power ? `×${d.power}` : 'mais'} mais rápido nesse tipo de tarefa. Gasta com o uso e quebra no fim da durabilidade.`;
    case 'weapon':
      return 'Arma equipada por soldados (e por qualquer um que precise lutar). Armas melhores matam mais rápido. Gasta com o uso.';
    case 'armor':
      return 'Equipamento de proteção: reduz o dano recebido, mas armaduras pesadas deixam o colono mais lento. O dano máximo evitado é de 60%.';
    case 'clothes':
      return 'Roupa: protege do frio no inverno e melhora o humor (ficar sem roupa deixa o colono infeliz).';
    case 'ammo':
      return 'Munição para arcos e balistas.';
    case 'medical':
      return 'Cura ferimentos; colonos feridos pegam sozinhos.';
    case 'material':
      return 'Material intermediário usado em receitas e construções.';
    default:
      return 'Recurso básico do mundo.';
  }
}

function structInfo(id: number, floor: boolean): string {
  const s = floor ? FLOORS[id] : buildable(id);
  if (!s) return '<h2>Construção desconhecida</h2>';
  const icon = floor ? floorIcon(id) : structIcon(id);
  const stats: Array<[string, string]> = [];
  stats.push(['Tempo de obra', seconds(s.work)]);
  if (s.size && (s.size[0] > 1 || s.size[1] > 1)) stats.push(['Tamanho', `${s.size[0]}×${s.size[1]} tiles (pode girar)`]);
  if (!floor) stats.push(['Resistência', String(s.hp)]);
  stats.push(['Bloqueia a passagem', s.blocks ? 'sim' : 'não']);
  if (s.light) stats.push(['Luz', `raio de ${s.light} tiles`]);
  if (s.comfort) stats.push(['Conforto', `×${s.comfort}`]);
  if (s.beauty) stats.push(['Beleza', `+${s.beauty}`]);
  if (s.warm) stats.push(['Calor', 'esquenta quem está perto']);
  if (s.speed) stats.push(['Velocidade de andar', `×${s.speed}`]);
  const recipes = s.station ? RECIPES.filter((r) => r.station === s.id) : [];
  const makes = [...new Set(recipes.flatMap((r) => Object.keys(r.out)))];
  const work = STATION_WORK[s.id];
  return [
    `<h2><img class="ii big" src="${icon}" alt="" /> ${s.name}</h2>`,
    `<p class="hint">${STRUCT_CAT[s.cat] ?? s.cat}</p>`,
    `<p>${STRUCT_DESC[s.key] ?? 'Construção da colônia.'}</p>`,
    section('Custo', `<div>${Object.keys(s.cost).length ? costLine(s.cost) : 'grátis'}</div>`),
    section('Atributos', rows(stats)),
    s.station
      ? section('Como usar', `<p class="hint">Toque na bancada → Produção para pedir itens. Um colono com a função <b>${work ? WORK_NAME[work] : 'adequada'}</b> ligada faz o trabalho, parado num tile vizinho. Uma cadeira na frente da bancada aumenta a eficiência.</p>`)
      : '',
    makes.length ? section('O que produz', `<div>${makes.map((t) => itemLink(t)).join(' ')}</div>`) : '',
    s.station && s.cat === 'station' ? section('Receitas', recipes.map((r) => recipeLine(r, true)).join('')) : '',
  ].join('');
}

/** HTML do painel de informação para uma referência ("item:wood", "struct:41", "floor:1"). */
export function infoHtml(ref: string): string {
  const [kind, id] = ref.split(':');
  if (kind === 'item') return itemInfo(id);
  if (kind === 'struct') return structInfo(Number(id), false);
  if (kind === 'floor') return structInfo(Number(id), true);
  return '<h2>Sem informação</h2>';
}

/** Botão ℹ️ pronto para colocar em qualquer lista. */
export const infoButton = (ref: string): string => `<span class="info" role="button" aria-label="Informações" data-info="${ref}">ℹ️</span>`;


import { OUT, dot, ell, gloss, hash2, lgrad, lin, limb, poly, rbox, shade, type Ctx } from './kit';

/** Desenhos exclusivos das construções de vários tiles (peça de 16×16 por tile; topo em y < 0). */
export type Draw = (ctx: Ctx, c1: string, c2: string) => void;

const WOOD = '#a8743c';
const WOOD_DARK = '#7a5128';
const WOOD_LIGHT = '#c99a5a';
const IRON = '#8e939c';

const shadow = (ctx: Ctx, w = 7.4): void => ell(ctx, 8, 15.3, w, 1, 'rgba(0,0,0,0.25)', 0, false);

/** Bancada base: pernas, tampo e frente. */
function bench(ctx: Ctx, c1: string, c2: string, top = 7): void {
  shadow(ctx);
  for (const x of [1.6, 12.6]) rbox(ctx, x, top + 3, 1.8, 15 - top - 3, 0.4, c2, 0.5, false);
  rbox(ctx, 0.3, top, 15.4, 4.4, 1.2, c1, 0.85);
  lin(ctx, 1, top + 1.2, 15, top + 1.2, shade(c1, 1.3), 0.45);
  lin(ctx, 1, top + 4.2, 15, top + 4.2, 'rgba(0,0,0,0.3)', 0.6);
}

const hammer = (ctx: Ctx, x: number, y: number, a = 0.3): void => {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  lin(ctx, 0, 0, 0, -5, WOOD, 1.1);
  rbox(ctx, -1.6, -6.6, 3.2, 1.8, 0.4, IRON, 0.5);
  ctx.restore();
};

/** Duas peças para cada bancada de 2×1: lado a lado (horizontal) ou empilhadas (girada). */
export const PIECES: Record<string, [Draw, Draw]> = {
  workbench: [
    (ctx, c1, c2) => {
      bench(ctx, c1, c2);
      // torno de bancada e martelo
      rbox(ctx, 2, 3.4, 3.6, 4, 0.5, '#6b7078', 0.6);
      rbox(ctx, 2.6, 2.2, 2.4, 1.6, 0.4, IRON, 0.5);
      lin(ctx, 3.8, 1.4, 3.8, 2.4, '#444', 0.8);
      hammer(ctx, 10, 9.2, 1.2);
      dot(ctx, 7.6, 8.8, 0.5, '#444');
    },
    (ctx, c1, c2) => {
      bench(ctx, c1, c2);
      // tábua sendo serrada e serrote pendurado
      rbox(ctx, 2, 5.2, 11, 2.2, 0.5, WOOD_LIGHT, 0.6);
      for (const x of [4.4, 9]) lin(ctx, x, 5.6, x + 1.2, 7, 'rgba(0,0,0,0.3)', 0.4);
      poly(ctx, [9.6, 0.6, 15, 1.6, 15, 3.2, 9.6, 2.6], '#d4d8de', 0.5, true);
      lin(ctx, 9.6, 0.8, 8.2, 0.4, WOOD, 1.2);
      for (let k = 0; k < 5; k++) lin(ctx, 10.4 + k, 3, 10.6 + k, 3.8, '#8e939c', 0.3);
    },
  ],
  sawmill: [
    (ctx, c1, c2) => {
      shadow(ctx);
      rbox(ctx, 0.6, 9, 15.4, 5.6, 1, WOOD_DARK, 0.85);
      rbox(ctx, 1.6, 7, 13, 3.6, 1.4, c1, 0.75);
      // serra circular grande
      ctx.save();
      ctx.translate(9.4, 5.4);
      ctx.fillStyle = '#d8dce4';
      ctx.beginPath();
      for (let k = 0; k < 24; k++) {
        const r = k % 2 ? 3.8 : 5;
        ctx.lineTo(Math.cos(k * 0.2618) * r, Math.sin(k * 0.2618) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 0.6;
      ctx.strokeStyle = OUT;
      ctx.stroke();
      dot(ctx, 0, 0, 1.2, '#6a707a');
      lin(ctx, 0, 0, 3, -2, '#9aa0aa', 0.5);
      ctx.restore();
      void c2;
    },
    (ctx, c1, c2) => {
      shadow(ctx);
      // pilha de toras e tábuas com serragem
      for (const [x, y, w] of [[1.2, 11, 13], [2.4, 7.8, 11], [3.6, 4.8, 8.6]] as const) {
        rbox(ctx, x, y, w, 3, 1.2, WOOD, 0.8);
        ell(ctx, x + 1, y + 1.5, 1, 1.4, WOOD_LIGHT, 0.4);
        ell(ctx, x + w - 1, y + 1.5, 1, 1.4, WOOD_LIGHT, 0.4);
      }
      rbox(ctx, 9.4, 3, 5, 1.6, 0.4, '#d8b078', 0.5);
      for (let k = 0; k < 9; k++) dot(ctx, 1 + hash2(k, 2) * 14, 13.6 + hash2(k, 3) * 1.4, 0.3, '#e8d0a0');
      void c1;
      void c2;
    },
  ],
  smithy: [
    (ctx) => {
      shadow(ctx);
      // toco e bigorna
      rbox(ctx, 3.4, 9.2, 9, 6, 1.2, WOOD_DARK, 0.85);
      ell(ctx, 7.9, 9.4, 4.5, 1.2, WOOD_LIGHT, 0.4);
      poly(ctx, [2.4, 5.2, 14, 5.2, 14.6, 6.6, 11.4, 7.2, 11, 9.2, 5.4, 9.2, 5, 7.2, 1.6, 6.6], '#5b5f66', 0.8, true);
      gloss(ctx, 3.4, 5.6, 8, 0.7, 0.5);
      for (const [x, y] of [[4, 2.6], [8, 1.6], [11, 3]]) dot(ctx, x, y, 0.55, '#ffb040');
      hammer(ctx, 14, 12, -0.5);
    },
    (ctx) => {
      shadow(ctx);
      // forja de pedra com brasas, fole e chaminé
      rbox(ctx, 1, 4, 14, 11.4, 1, '#6b7078', 0.9);
      rbox(ctx, 5, -3, 6, 7.4, 0.8, '#5b5f66', 0.8);
      rbox(ctx, 2.6, 6.4, 10.8, 5.4, 1.4, '#1c1620', 0.6, false);
      ell(ctx, 8, 10.4, 4.6, 1.8, '#ff7a22', 0.4, false);
      ell(ctx, 8, 10, 3, 1.1, '#ffd060', 0.3, false);
      rbox(ctx, 13, 11.4, 2.8, 3.4, 0.8, '#7a5128', 0.6);
      lin(ctx, 1.4, 4.4, 14.6, 4.4, 'rgba(255,255,255,0.3)', 0.6);
    },
  ],
  kitchen: [
    (ctx, c1) => {
      shadow(ctx);
      rbox(ctx, 0.6, 5, 15.2, 10.4, 1.2, c1, 0.85);
      rbox(ctx, 2, 8.4, 5, 4.6, 1, '#2a2430', 0.6, false);
      ell(ctx, 4.5, 11, 2, 1.2, '#ff8a2a', 0.3, false);
      // panela fumegando
      rbox(ctx, 8.4, 2.4, 6.2, 4.6, 1.4, '#5b5f66', 0.8);
      ell(ctx, 11.5, 2.6, 3, 1, '#3a2a1c', 0.5, false);
      for (const x of [9.6, 12]) {
        ctx.beginPath();
        ctx.moveTo(x, 1.6);
        ctx.quadraticCurveTo(x + 1.4, 0.2, x, -1.4);
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 0.6;
        ctx.stroke();
      }
    },
    (ctx, c1, c2) => {
      shadow(ctx);
      rbox(ctx, 0.6, 5.4, 15.2, 10, 1.2, shade(c1, 0.96), 0.85);
      rbox(ctx, 0.2, 4.2, 15.8, 2.4, 0.8, '#d8c6a0', 0.7);
      // tábua de corte, faca, tigelas e concha pendurada
      rbox(ctx, 1.6, 2.4, 6, 2, 0.5, WOOD_LIGHT, 0.5);
      lin(ctx, 4, 3, 7, 2.4, '#d8dce4', 0.7);
      ell(ctx, 11, 3.4, 2.2, 1.1, '#e8e0d0', 0.5);
      ell(ctx, 13.8, 3.8, 1.4, 0.8, c2, 0.4);
      lin(ctx, 3, 8, 3, 13, WOOD, 0.8);
      ell(ctx, 3, 13.4, 1.2, 0.9, '#9aa0aa', 0.4);
      for (const x of [8, 12]) rbox(ctx, x, 9, 3, 4.4, 0.6, shade(c1, 0.8), 0.5, false);
    },
  ],
  loom: [
    (ctx, c1, c2) => {
      shadow(ctx);
      // armação do tear com fios e tecido
      for (const x of [1.4, 13.2]) rbox(ctx, x, 0, 1.6, 15, 0.4, WOOD_DARK, 0.7);
      rbox(ctx, 1.4, 0, 13.4, 1.8, 0.4, WOOD, 0.7);
      rbox(ctx, 1.4, 9.4, 13.4, 1.8, 0.4, WOOD, 0.7);
      for (let k = 0; k < 8; k++) lin(ctx, 3.2 + k * 1.3, 1.8, 3.2 + k * 1.3, 9.4, k % 2 ? '#f0e8d8' : c2, 0.5);
      rbox(ctx, 3, 10.6, 10, 3.6, 0.6, c2, 0.6);
      lin(ctx, 3.4, 12, 12.6, 12, shade(c2, 1.4), 0.5);
      void c1;
    },
    (ctx, c1, c2) => {
      shadow(ctx);
      // roda de fiar e cesta de lã
      ell(ctx, 5.6, 8, 4.6, 4.6, 'rgba(0,0,0,0)', 0.8, false);
      ctx.beginPath();
      ctx.arc(5.6, 8, 4.4, 0, Math.PI * 2);
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = OUT;
      ctx.stroke();
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = WOOD_LIGHT;
      ctx.stroke();
      for (let k = 0; k < 6; k++) lin(ctx, 5.6, 8, 5.6 + Math.cos(k * 1.047) * 4.2, 8 + Math.sin(k * 1.047) * 4.2, WOOD, 0.4);
      dot(ctx, 5.6, 8, 0.9, WOOD_DARK);
      lin(ctx, 5.6, 12.4, 5.6, 15, WOOD_DARK, 1.3);
      lin(ctx, 3, 15, 8.4, 15, WOOD_DARK, 1.3);
      rbox(ctx, 9.4, 9, 6, 6, 1.6, '#b08a54', 0.8);
      for (const [x, y, c] of [[10.6, 8.6, '#f4f1e6'], [12.6, 8, '#f8f6ee'], [14, 9, c2]] as const) dot(ctx, x, y, 1.5, c);
      void c1;
    },
  ],
  tannery: [
    (ctx) => {
      shadow(ctx);
      // armação com couro esticado
      for (const x of [1.4, 13.6]) lin(ctx, x, 15, x, 1, WOOD_DARK, 1.4);
      lin(ctx, 1.4, 2, 13.6, 2, WOOD_DARK, 1.2);
      poly(ctx, [3, 2.6, 12, 2.6, 13, 6, 11.4, 9, 12.6, 12.4, 3.6, 12.4, 4.4, 9, 3, 6], '#b88050', 0.8, true);
      for (const [x, y] of [[6, 6], [9, 8], [7.6, 10.4]]) dot(ctx, x, y, 0.6, '#8a5a2c');
      for (const x of [3.4, 12.6]) lin(ctx, x, 2.6, x, 12, '#e8d8b0', 0.3);
    },
    (ctx) => {
      shadow(ctx);
      // tina com líquido de curtir e raspador
      ctx.beginPath();
      ctx.moveTo(1.4, 6);
      ctx.lineTo(14.6, 6);
      ctx.lineTo(13.4, 15);
      ctx.lineTo(2.6, 15);
      ctx.closePath();
      ctx.fillStyle = '#8a5a2c';
      ctx.fill();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = OUT;
      ctx.stroke();
      ell(ctx, 8, 6, 6.6, 1.8, '#6a3e1c', 0.6);
      ell(ctx, 8, 6, 5.4, 1.2, '#a8743c', 0.3, false);
      for (const y of [9, 12.4]) lin(ctx, 2, y, 14, y, '#5a3a1c', 0.8);
      lin(ctx, 11, 1, 13.6, 7, WOOD, 1);
      rbox(ctx, 9.6, 0.4, 3, 1.4, 0.4, '#c8ccd2', 0.4);
    },
  ],
  masonry: [
    (ctx, c1, c2) => {
      shadow(ctx);
      // bloco de pedra sendo lavrado, cinzel e marreta
      poly(ctx, [1.6, 7, 4, 3.4, 12.4, 3.4, 14.6, 7, 14.6, 14.8, 1.6, 14.8], c1, 0.85, true);
      poly(ctx, [1.6, 7, 4, 3.4, 12.4, 3.4, 14.6, 7], shade(c1, 1.2), 0.5);
      for (const [x, y] of [[5, 10], [10, 11.4], [8, 8.4]]) lin(ctx, x, y, x + 2, y + 0.8, c2, 0.4);
      lin(ctx, 8, 3.4, 9.4, 0.2, '#c8ccd2', 0.9);
      hammer(ctx, 12, 5, 0.9);
      for (const [x, y] of [[3, 15], [13, 15.4], [14.6, 14]]) dot(ctx, x, y, 0.4, '#b0b4bc');
    },
    (ctx, c1, c2) => {
      shadow(ctx);
      // pilhas de tijolos
      for (const [row, y] of [[0, 12], [1, 9], [2, 6], [3, 3]] as const) {
        for (let k = 0; k < 4 - row; k++) rbox(ctx, 1.2 + k * 3.6 + row * 1.8, y, 3.4, 2.7, 0.4, k % 2 ? '#b8553a' : '#a84a32', 0.5);
      }
      for (const [x, y] of [[11, 12.6], [13, 12.6]]) rbox(ctx, x, y, 3, 2.4, 0.4, '#c0603f', 0.5);
      poly(ctx, [10, 9.6, 15, 9.6, 14, 11.4, 11, 11.4], '#c8ccd2', 0.4, true);
      void c1;
      void c2;
    },
  ],
  brewery: [
    (ctx, c1, c2) => {
      shadow(ctx);
      // barril grande com torneira e caneca
      rbox(ctx, 2, 2.4, 11, 12.8, 3, c1, 0.9);
      for (const y of [5.4, 11]) lin(ctx, 2.2, y, 12.8, y, c2, 1.2);
      lin(ctx, 4.8, 2.8, 4.8, 14.8, shade(c1, 0.75), 0.4);
      lin(ctx, 9.4, 2.8, 9.4, 14.8, shade(c1, 0.75), 0.4);
      rbox(ctx, 12.4, 8.4, 2.4, 1.2, 0.3, '#c9a35a', 0.4);
      rbox(ctx, 12.6, 11.6, 3, 3.2, 0.6, '#e8c870', 0.6);
      ell(ctx, 14.1, 11.8, 1.4, 0.6, '#fff4d0', 0.3, false);
      gloss(ctx, 3, 3.6, 1.2, 8, 0.3);
    },
    (ctx) => {
      shadow(ctx);
      // alambique de cobre com cano e bolhas
      ell(ctx, 6, 10, 5, 4.6, '#c0753a', 0.9);
      rbox(ctx, 3.8, 3.2, 4.6, 4, 1.6, '#d08a4a', 0.8);
      ell(ctx, 6, 3, 1.6, 1, '#e0a060', 0.5);
      lin(ctx, 8.2, 3.6, 14.6, 6, '#c0753a', 1.4);
      lin(ctx, 14.6, 6, 14.6, 13, '#c0753a', 1.4);
      ell(ctx, 14.6, 13.6, 1.6, 1, '#d08a4a', 0.5);
      for (const [x, y] of [[4.4, 9], [7, 11.6], [5.6, 12.6]]) dot(ctx, x, y, 0.5, 'rgba(255,255,255,0.5)');
      gloss(ctx, 2.6, 8, 1.2, 4, 0.5);
    },
  ],
  medbench: [
    (ctx, c1, c2) => {
      bench(ctx, '#e8e8e8', c2, 7);
      // pano branco, cruz vermelha e rolo de ataduras
      rbox(ctx, 1.4, 5.8, 13, 2.4, 0.8, '#fafafa', 0.5);
      rbox(ctx, 6.8, 1.8, 2.4, 6, 0.4, '#d8402e', 0.5);
      rbox(ctx, 4.8, 3.8, 6.4, 2.4, 0.4, '#d8402e', 0.5);
      ell(ctx, 13, 5, 1.6, 1.2, '#f0e8d8', 0.5);
      void c1;
    },
    (ctx, c1) => {
      shadow(ctx);
      // estante de frascos e ervas
      rbox(ctx, 1, 1, 14, 14, 1, c1 === '#e8e8e8' ? '#c8b89a' : '#a8743c', 0.85);
      lin(ctx, 1.4, 6, 14.6, 6, '#5a3a1c', 1);
      lin(ctx, 1.4, 11, 14.6, 11, '#5a3a1c', 1);
      const cols = ['#d8402e', '#4a8fe0', '#7ad88a', '#e8c030', '#b04fa8'];
      for (let k = 0; k < 5; k++) {
        rbox(ctx, 2.2 + k * 2.6, 2.6, 1.8, 3.2, 0.7, cols[k], 0.4);
        rbox(ctx, 2.2 + k * 2.6, 7.6, 1.8, 3.2, 0.7, cols[(k + 2) % 5], 0.4);
      }
      for (let k = 0; k < 4; k++) lin(ctx, 3 + k * 3.2, 14.6, 3.4 + k * 3.2, 12, '#4f9a4a', 0.7);
    },
  ],
  arcane_table: [
    (ctx, c1, c2) => {
      bench(ctx, c1, shade(c1, 0.6), 8);
      // círculo de runas, pedestal e orbe brilhante
      ell(ctx, 8, 9.6, 6, 1.8, 'rgba(176,112,255,0.35)', 0, false);
      ctx.beginPath();
      ctx.ellipse(8, 9.6, 6, 1.8, 0, 0, Math.PI * 2);
      ctx.strokeStyle = c2;
      ctx.lineWidth = 0.5;
      ctx.stroke();
      rbox(ctx, 6.6, 5.4, 2.8, 3.4, 0.8, '#3a2a4a', 0.6);
      ell(ctx, 8, 3.6, 3, 3, c2, 0.8);
      ell(ctx, 8, 3.6, 4.8, 4.8, 'rgba(176,112,255,0.25)', 0, false);
      ell(ctx, 7.2, 2.8, 1, 1, 'rgba(255,255,255,0.85)', 0, false);
      for (const [x, y] of [[3, 7.4], [13, 7.4], [4.4, 1.8]]) dot(ctx, x, y, 0.5, '#ffe27a');
    },
    (ctx, c1, c2) => {
      bench(ctx, c1, shade(c1, 0.6), 8);
      // tomo aberto, velas e frascos
      poly(ctx, [2.4, 8.4, 8, 6.4, 8, 10, 2.4, 11.4], '#f0e8d4', 0.6, true);
      poly(ctx, [8, 6.4, 13.6, 8.4, 13.6, 11.4, 8, 10], '#e8dcc0', 0.6, true);
      for (let k = 0; k < 3; k++) {
        lin(ctx, 3.4, 8.8 + k * 0.8, 7.2, 7.8 + k * 0.8, c2, 0.3);
        lin(ctx, 8.8, 8 + k * 0.8, 12.6, 9 + k * 0.8, c2, 0.3);
      }
      for (const x of [2.4, 13.4]) {
        rbox(ctx, x - 0.8, 3.6, 1.6, 4, 0.4, '#f4efe0', 0.5);
        ell(ctx, x, 2.6, 0.7, 1.1, '#ffb040', 0.2, false);
      }
      rbox(ctx, 6.6, 3, 2.2, 3, 0.8, '#5a78ff', 0.4);
    },
  ],
  bookshelf: [
    (ctx, c1) => shelf(ctx, c1, 1),
    (ctx, c1) => shelf(ctx, c1, 9),
  ],
};

function shelf(ctx: Ctx, c1: string, seed: number): void {
  shadow(ctx, 7);
  rbox(ctx, 0.6, 0.4, 14.8, 15, 1, c1, 0.85);
  for (const y of [5.4, 10.4]) lin(ctx, 1, y, 15, y, shade(c1, 0.55), 0.9);
  const cols = ['#c04a4a', '#4a6fb0', '#d6a43a', '#4a8f5a', '#8a4fa8', '#c06a3a', '#3e9aa0'];
  for (let row = 0; row < 3; row++) {
    let x = 1.4;
    for (let k = 0; k < 8 && x < 13.6; k++) {
      const w = 1.2 + hash2(row + seed, k) * 1.2;
      const h = 3 - hash2(k, row + seed, 3) * 0.9;
      rbox(ctx, x, 1.6 + row * 5 + (3.2 - h), w, h, 0.3, cols[(k + row * 3 + seed) % cols.length], 0.4);
      x += w + 0.2;
    }
  }
}

/** Mesa comprida: horizontal (32×16) ou vertical (16×32), vista de cima inclinada. */
export function longTable(ctx: Ctx, c1: string, c2: string, vertical: boolean): void {
  ctx.save();
  if (!vertical) {
    ell(ctx, 16, 15.3, 14.6, 1.2, 'rgba(0,0,0,0.25)', 0, false);
    for (const x of [2.4, 12.4, 18.6, 28]) rbox(ctx, x, 9, 1.8, 6.4, 0.4, c2, 0.5, false);
    rbox(ctx, 0.8, 3, 30.4, 9, 1.6, c1, 0.9);
    for (const y of [5.4, 8, 10.2]) lin(ctx, 2, y, 30, y, shade(c1, y > 6 ? 0.85 : 1.25), 0.4);
    // toalha de mesa e pratos no meio
    rbox(ctx, 10, 3.6, 12, 8, 0.8, 'rgba(240,230,210,0.55)', 0.3, false);
    ell(ctx, 13, 7, 1.6, 1, '#f4efe6', 0.4);
    ell(ctx, 19, 7, 1.6, 1, '#f4efe6', 0.4);
  } else {
    ell(ctx, 8, 31.4, 7, 1.2, 'rgba(0,0,0,0.25)', 0, false);
    for (const y of [4, 28]) for (const x of [1.4, 12.8]) rbox(ctx, x, y + 1, 1.8, 3.4, 0.4, c2, 0.5, false);
    rbox(ctx, 1, 0.8, 14, 30, 1.6, c1, 0.9);
    for (const x of [4, 8, 12]) lin(ctx, x, 2, x, 30, shade(c1, 0.85), 0.4);
    rbox(ctx, 3, 8, 10, 12, 0.8, 'rgba(240,230,210,0.55)', 0.3, false);
    ell(ctx, 8, 11.4, 1.6, 1, '#f4efe6', 0.4);
    ell(ctx, 8, 16.6, 1.6, 1, '#f4efe6', 0.4);
  }
  ctx.restore();
}

/** Moinho 2×2 (32×32): corpo de pedra, telhado de palha, porta, janela e velas grandes. */
export const bigMill: Draw = (ctx, c1, c2) => {
  ell(ctx, 16, 31, 14.6, 1.6, 'rgba(0,0,0,0.25)', 0, false);
  // base de pedra e corpo reboco
  poly(ctx, [5, 31, 7, 12, 25, 12, 27, 31], '#b8b0a0', 0.9, true);
  poly(ctx, [7, 12, 25, 12, 24.2, 16, 7.8, 16], '#cfc6b4', 0.4);
  for (const [x, y, w] of [[6, 20, 7], [15, 20, 9], [8, 25, 8], [18, 25, 7]] as const) lin(ctx, x, y, x + w, y, 'rgba(0,0,0,0.25)', 0.5);
  // telhado cônico
  poly(ctx, [3.4, 13, 16, 0.6, 28.6, 13], '#a8543a', 0.9, true);
  for (let k = 0; k < 5; k++) lin(ctx, 7 + k * 4.4, 11.4, 16, 2.4, shade('#a8543a', 0.75), 0.4);
  lin(ctx, 4, 12.6, 28, 12.6, shade('#a8543a', 0.7), 0.8);
  // porta com arco e janela
  rbox(ctx, 13, 22, 6, 9, 2.4, '#6a4222', 0.8);
  dot(ctx, 17.6, 27, 0.5, '#e8c870');
  rbox(ctx, 13.6, 15.4, 4.8, 4.2, 1.2, '#9ad0ff', 0.6);
  lin(ctx, 16, 15.6, 16, 19.4, '#5a3a1c', 0.5);
  // velas giratórias (em X) presas ao topo
  ctx.save();
  ctx.translate(16, 9);
  for (let k = 0; k < 4; k++) {
    ctx.save();
    ctx.rotate(0.35 + k * (Math.PI / 2));
    limb(ctx, 0, 0, 0, -15.4, '#7a5128', 1.3, 0.5);
    poly(ctx, [1, -4, 6.6, -4.4, 6.6, -14, 1, -14.6], '#f4f1e6', 0.7, true);
    for (let j = 0; j < 3; j++) lin(ctx, 1, -6 - j * 3.1, 6.6, -6.4 - j * 3.1, 'rgba(0,0,0,0.3)', 0.35);
    ctx.restore();
  }
  dot(ctx, 0, 0, 1.8, '#5a3a1c');
  ctx.restore();
  // sacos de grãos
  for (const [x, y] of [[4.4, 28], [26, 28.4]]) {
    ell(ctx, x, y, 2.6, 2.8, '#d8c8a0', 0.6);
    lin(ctx, x - 1.2, y - 2.2, x + 1.2, y - 2.2, '#8a7a50', 0.5);
  }
  void c1;
  void c2;
};

/** Fonte 2×2 (32×32): bacia de pedra, água, pilar com duas taças e jatos. */
export const bigFountain: Draw = (ctx, c1, c2) => {
  ell(ctx, 16, 28, 15, 4.2, 'rgba(0,0,0,0.3)', 0, false);
  // borda da bacia
  ell(ctx, 16, 25, 15, 6.6, shade(c1, 0.8), 0.9);
  ell(ctx, 16, 24, 15, 6.4, shade(c1, 1.15), 0.7);
  ell(ctx, 16, 24.6, 12.8, 5, c2, 0.5, false);
  ell(ctx, 16, 24.6, 9, 3, shade(c2, 1.25), 0.3, false);
  for (const [x, y, rx] of [[9, 25, 2.2], [22, 26.4, 2.6], [15, 28, 2]] as const) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, rx * 0.4, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 0.4;
    ctx.stroke();
  }
  // pilar central e taças
  rbox(ctx, 13.6, 11, 4.8, 14, 1.2, c1, 0.8);
  ell(ctx, 16, 15, 8, 2.8, shade(c1, 1.1), 0.8);
  ell(ctx, 16, 14.6, 6.6, 2, c2, 0.4, false);
  ell(ctx, 16, 8.6, 5, 1.8, shade(c1, 1.15), 0.8);
  ell(ctx, 16, 8.4, 4, 1.2, c2, 0.4, false);
  ell(ctx, 16, 3.6, 2.2, 2.6, c1, 0.7);
  // jatos d'água
  for (const [dx, a] of [[-1, 1], [1, 1], [0, 0.6]] as const) {
    ctx.beginPath();
    ctx.moveTo(16, 2.6);
    ctx.quadraticCurveTo(16 + dx * 6, -4.6, 16 + dx * 10 * a, 13);
    ctx.strokeStyle = 'rgba(190,225,255,0.85)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }
  // plantinhas junto à borda
  for (const [x, y] of [[2.6, 22], [29.6, 22.6], [5, 28.6]]) {
    for (let k = -1; k <= 1; k++) limb(ctx, x, y, x + k * 1.4, y - 3, '#3a8a44', 0.7, 0.3);
    dot(ctx, x, y - 3.2, 0.9, '#e56b9a');
  }
  const g = lgrad(ctx, 0, 14, 0, 26, 'rgba(255,255,255,0)', 'rgba(255,255,255,0.1)');
  ctx.fillStyle = g;
};

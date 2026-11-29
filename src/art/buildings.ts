import { CROPS } from '../data/crops';
import { FLOORS, STRUCTS, sizeRot } from '../data/structs';
import { PIECES, bigFountain, bigMill, longTable } from './large';
import { OUT, cached, dot, ell, gloss, hash2, lgrad, lin, limb, poly, rbox, shade, type Ctx } from './kit';

/** Estruturas têm 16 de largura e 20 de altura: 4 unidades de "teto" acima do tile. */
export const STRUCT_H = 20;
export const STRUCT_TOP = 4;

type Draw = (ctx: Ctx, c1: string, c2: string) => void;

const WOOD = '#a8743c';
const WOOD_DARK = '#7a5128';
const WOOD_LIGHT = '#c99a5a';
const STONE = '#8e939c';

function bevel(ctx: Ctx, x: number, y: number, w: number, h: number, light = 0.4, dark = 0.3): void {
  lin(ctx, x + 0.3, y + 0.5, x + w - 0.3, y + 0.5, `rgba(255,255,255,${light})`, 0.8);
  lin(ctx, x + 0.5, y + 0.3, x + 0.5, y + h - 0.3, `rgba(255,255,255,${light * 0.7})`, 0.6);
  lin(ctx, x + 0.3, y + h - 0.5, x + w - 0.3, y + h - 0.5, `rgba(0,0,0,${dark})`, 0.8);
  lin(ctx, x + w - 0.5, y + 0.3, x + w - 0.5, y + h - 0.3, `rgba(0,0,0,${dark * 0.7})`, 0.6);
}

const flame = (ctx: Ctx, x: number, y: number, s = 1): void => {
  ctx.beginPath();
  ctx.moveTo(x, y + 2.6 * s);
  ctx.bezierCurveTo(x - 2.2 * s, y + 1.4 * s, x - 1.2 * s, y - 1.4 * s, x, y - 3 * s);
  ctx.bezierCurveTo(x + 1.2 * s, y - 1.4 * s, x + 2.2 * s, y + 1.4 * s, x, y + 2.6 * s);
  ctx.fillStyle = '#ff8a22';
  ctx.fill();
  ctx.lineWidth = 0.4;
  ctx.strokeStyle = '#a83a10';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, y + 2 * s);
  ctx.bezierCurveTo(x - 1 * s, y + 1 * s, x - 0.6 * s, y - 0.4 * s, x, y - 1.4 * s);
  ctx.bezierCurveTo(x + 0.6 * s, y - 0.4 * s, x + 1 * s, y + 1 * s, x, y + 2 * s);
  ctx.fillStyle = '#ffe066';
  ctx.fill();
};

const steam = (ctx: Ctx, x: number, y: number): void => {
  ctx.beginPath();
  ctx.moveTo(x, y + 3);
  ctx.quadraticCurveTo(x + 1.4, y + 1.6, x, y);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 0.6;
  ctx.stroke();
};

const DRAW: Record<string, Draw> = {
  wall_wood: (ctx, c1, c2) => {
    rbox(ctx, 0.3, 0.3, 15.4, 15.4, 1.2, c1, 0.8);
    for (const x of [4, 8, 12]) lin(ctx, x, 1, x, 15, c2, 0.5);
    for (const [x, y] of [[2, 3], [6, 12], [10, 4], [14, 11], [2, 12], [10, 13]]) dot(ctx, x, y, 0.3, '#3a2a1a');
    ell(ctx, 6, 7, 0.9, 0.5, c2, 0.3, false);
    bevel(ctx, 0.3, 0.3, 15.4, 15.4);
  },
  wall_stone: (ctx, c1, c2) => {
    ctx.fillStyle = c2;
    ctx.beginPath();
    ctx.roundRect(0.3, 0.3, 15.4, 15.4, 1.2);
    ctx.fill();
    const stones: number[][] = [
      [1, 1, 7, 1, 7, 5.4, 1, 5.4],
      [8.2, 1, 15, 1, 15, 5, 8.2, 5.4],
      [1, 6.6, 4.8, 6.6, 5.4, 10.6, 1, 10.4],
      [6, 6.6, 11.6, 6.4, 11.4, 10.6, 6.4, 10.8],
      [12.6, 6.4, 15, 6.4, 15, 10.4, 12.4, 10.6],
      [1, 11.8, 7.4, 11.8, 7.2, 15, 1, 15],
      [8.6, 11.8, 15, 11.8, 15, 15, 8.4, 15],
    ];
    for (const p of stones) poly(ctx, p, mixTone(c1, hash2(p[0], p[1])), 0.5, true);
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = OUT;
    ctx.beginPath();
    ctx.roundRect(0.3, 0.3, 15.4, 15.4, 1.2);
    ctx.stroke();
    bevel(ctx, 0.3, 0.3, 15.4, 15.4, 0.3, 0.3);
  },
  wall_brick: (ctx, c1, c2) => {
    rbox(ctx, 0.3, 0.3, 15.4, 15.4, 1.2, '#d8cfc0', 0.8, false);
    for (let r = 0; r < 4; r++) {
      const y = 0.9 + r * 3.8;
      const off = r % 2 ? 0 : 3.6;
      for (let x = -3.6 + off; x < 16; x += 7.2) {
        const x0 = Math.max(0.9, x);
        const x1 = Math.min(15.1, x + 6.8);
        if (x1 - x0 < 1.2) continue;
        rbox(ctx, x0, y, x1 - x0, 3.2, 0.4, mixTone(c1, hash2(x, r)), 0.35);
        gloss(ctx, x0 + 0.4, y + 0.3, x1 - x0 - 0.8, 0.6, 0.25);
      }
    }
    void c2;
    bevel(ctx, 0.3, 0.3, 15.4, 15.4, 0.3, 0.3);
  },
  wall_iron: (ctx, c1, c2) => {
    rbox(ctx, 0.3, 0.3, 15.4, 15.4, 1.4, c1, 0.85);
    for (const [x, y] of [[1, 1], [8.3, 1], [1, 8.3], [8.3, 8.3]]) {
      rbox(ctx, x, y, 6.7, 6.7, 0.8, shade(c1, 1.06), 0.5);
      gloss(ctx, x + 0.6, y + 0.6, 5, 0.9, 0.35);
      for (const [dx, dy] of [[0.9, 0.9], [5.8, 0.9], [0.9, 5.8], [5.8, 5.8]]) dot(ctx, x + dx, y + dy, 0.4, c2);
    }
    bevel(ctx, 0.3, 0.3, 15.4, 15.4, 0.45, 0.4);
  },
  fence: (ctx, c1) => {
    for (const x of [2, 12]) {
      rbox(ctx, x, 2, 2, 13, 0.7, c1, 0.7);
      poly(ctx, [x, 2, x + 1, 0.4, x + 2, 2], shade(c1, 1.15), 0.5);
    }
    for (const y of [5, 9.6]) {
      rbox(ctx, 0.4, y, 15.2, 2.2, 0.6, shade(c1, 1.1), 0.7);
      lin(ctx, 1, y + 0.7, 15, y + 0.7, 'rgba(255,255,255,0.3)', 0.4);
    }
    ell(ctx, 8, 15.2, 6.5, 0.9, 'rgba(0,0,0,0.25)', 0, false);
  },
  window: (ctx, c1, c2) => {
    DRAW.wall_brick(ctx, c1, c2);
    rbox(ctx, 3, 3, 10, 10, 1, '#7a5128', 0.8);
    rbox(ctx, 4, 4, 8, 8, 0.6, '#9ad0f0', 0.5, true);
    gloss(ctx, 4.6, 4.6, 2, 5.4, 0.55);
    lin(ctx, 8, 4, 8, 12, '#7a5128', 0.8);
    lin(ctx, 4, 8, 12, 8, '#7a5128', 0.8);
  },
  door_wood: (ctx, c1, c2) => {
    rbox(ctx, 1.4, 0.6, 13.2, 14.8, 1, c2, 0.85);
    rbox(ctx, 2.4, 1.6, 11.2, 12.8, 0.6, c1, 0.5);
    for (const x of [5.2, 8, 10.8]) lin(ctx, x, 2, x, 14, c2, 0.4);
    lin(ctx, 2.8, 4.4, 13.2, 4.4, '#444', 0.7);
    lin(ctx, 2.8, 11.4, 13.2, 11.4, '#444', 0.7);
    dot(ctx, 11.6, 8.2, 0.9, '#e8c060');
    dot(ctx, 11.4, 8, 0.35, '#fff2b0');
    gloss(ctx, 3, 2, 1.1, 11, 0.25);
  },
  door_iron: (ctx, c1, c2) => {
    rbox(ctx, 1.4, 0.6, 13.2, 14.8, 1, c2, 0.85);
    rbox(ctx, 2.4, 1.6, 11.2, 12.8, 0.6, c1, 0.5);
    lin(ctx, 8, 2, 8, 14, c2, 0.5);
    for (const y of [4.4, 11.4]) lin(ctx, 2.8, y, 13.2, y, c2, 0.8);
    for (const [x, y] of [[3.4, 3], [12.6, 3], [3.4, 13], [12.6, 13], [3.4, 8], [12.6, 8]]) dot(ctx, x, y, 0.45, shade(c1, 0.6));
    dot(ctx, 10.4, 8.4, 0.9, '#e8c060');
    gloss(ctx, 3, 2, 1.2, 11, 0.4);
  },
  bed_hay: (ctx, c1, c2) => {
    rbox(ctx, 1, 2.4, 14, 12.6, 2.2, c1, 0.8);
    for (let k = 0; k < 14; k++) {
      const x = 1.8 + hash2(k, 1) * 12;
      const y = 4 + hash2(k, 2) * 10;
      lin(ctx, x, y, x + 1.8, y - 0.8 + hash2(k, 3) * 1.4, hash2(k, 4) > 0.5 ? c2 : '#f0e0a0', 0.4);
    }
    rbox(ctx, 2.6, 3.6, 5.4, 3.4, 1.4, '#f4eedc', 0.6);
    gloss(ctx, 3.2, 4, 3.4, 0.8, 0.5);
  },
  bed_wood: (ctx, c1, c2) => {
    rbox(ctx, 1, 1.6, 14, 14, 1.6, c2, 0.85);
    rbox(ctx, 2, 2.6, 12, 12, 1, '#efe6d4', 0.5);
    rbox(ctx, 2.4, 3.4, 5.4, 3.6, 1.4, '#fffaf0', 0.6);
    rbox(ctx, 2, 7.6, 12, 7, 1, c1, 0.7);
    lin(ctx, 2.6, 8.6, 13.4, 8.6, shade(c1, 1.35), 0.5);
    for (let x = 4; x < 13; x += 3) lin(ctx, x, 9.6, x, 14, shade(c1, 0.8), 0.3);
    gloss(ctx, 3, 3.8, 3, 0.7, 0.5);
  },
  bed_comfy: (ctx, c1, c2) => {
    rbox(ctx, 0.8, 1.4, 14.4, 14.4, 1.8, c2, 0.9);
    rbox(ctx, 1.8, 2.4, 12.4, 12.4, 1, '#f4ecd8', 0.5);
    rbox(ctx, 2.2, 3, 5.2, 3.6, 1.6, '#fffaf0', 0.6);
    rbox(ctx, 8.2, 3, 5.2, 3.6, 1.6, '#fffaf0', 0.6);
    rbox(ctx, 1.8, 7.4, 12.4, 7.4, 1.2, c1, 0.7);
    lin(ctx, 2.4, 9.4, 13.6, 9.4, '#e8c060', 0.7);
    for (const [x, y] of [[4, 12], [8, 11.6], [12, 12.2], [6, 13.6], [10, 13.4]]) dot(ctx, x, y, 0.35, shade(c1, 1.4));
    gloss(ctx, 2.8, 3.4, 3, 0.7, 0.5);
  },
  table: (ctx, c1, c2) => {
    ell(ctx, 8, 15, 7, 1.2, 'rgba(0,0,0,0.25)', 0, false);
    for (const [x, y] of [[2, 10], [12.4, 10], [2, 12.6], [12.4, 12.6]]) rbox(ctx, x, y, 1.6, 3, 0.4, c2, 0.5, false);
    rbox(ctx, 0.8, 3, 14.4, 9, 1.4, c1, 0.85);
    lin(ctx, 2, 5.4, 14, 5.4, shade(c1, 1.25), 0.4);
    lin(ctx, 2, 8, 14, 8, shade(c1, 0.85), 0.35);
    lin(ctx, 2, 10.2, 14, 10.2, shade(c1, 0.85), 0.35);
    bevel(ctx, 0.8, 3, 14.4, 9);
  },
  chair: (ctx, c1, c2) => {
    ell(ctx, 8, 14.6, 5.4, 1, 'rgba(0,0,0,0.25)', 0, false);
    rbox(ctx, 3.6, 1.8, 8.8, 4, 1, c2, 0.8);
    rbox(ctx, 3.2, 6, 9.6, 6.4, 1.6, c1, 0.85);
    gloss(ctx, 4, 6.6, 6, 1, 0.4);
    for (const x of [3.8, 11.4]) rbox(ctx, x, 12, 1.2, 2.6, 0.3, c2, 0.4, false);
  },
  chest: (ctx, c1, c2) => {
    rbox(ctx, 0.8, 4, 14.4, 11, 1.4, c1, 0.85);
    rbox(ctx, 0.8, 2.2, 14.4, 5.6, 2.2, shade(c1, 1.12), 0.85);
    lin(ctx, 0.8, 7.8, 15.2, 7.8, OUT, 0.7);
    for (const x of [3, 13]) lin(ctx, x, 2.4, x, 15, '#555', 1);
    rbox(ctx, 6.6, 6.4, 2.8, 3.4, 0.7, c2, 0.6);
    dot(ctx, 8, 8, 0.5, OUT);
    gloss(ctx, 2, 3, 12, 1, 0.35);
  },
  torch: (ctx, c1, c2) => {
    ell(ctx, 8, 15, 3, 0.8, 'rgba(0,0,0,0.25)', 0, false);
    limb(ctx, 8, 15, 8, 6.4, c1, 1.7, 0.5);
    rbox(ctx, 6.4, 5.4, 3.2, 2.4, 0.6, '#3a2a1a', 0.5);
    flame(ctx, 8, 3, 1.4);
    void c2;
  },
  statue: (ctx, c1, c2) => {
    rbox(ctx, 2.8, 12, 10.4, 3.4, 0.8, c2, 0.8);
    rbox(ctx, 4, 10.4, 8, 2.6, 0.6, shade(c2, 1.15), 0.7);
    ell(ctx, 8, 9, 3.4, 3.6, c1, 0.8);
    ell(ctx, 8, 4.6, 2.4, 2.6, c1, 0.8);
    limb(ctx, 5, 8, 3.4, 11, c1, 1.6, 0.5);
    limb(ctx, 11, 8, 12.6, 5, c1, 1.6, 0.5);
    gloss(ctx, 6.6, 6.4, 1.1, 4.4, 0.4);
  },
  crystal_statue: (ctx, c1, c2) => {
    rbox(ctx, 3, 12, 10, 3.4, 0.8, '#6a6e78', 0.8);
    for (const [x, h, w] of [[8, 11, 3], [4.6, 7, 2.2], [11.4, 8, 2.4]]) {
      poly(ctx, [x, 12.6 - h, x + w / 2, 12.6 - h * 0.7, x + w / 2, 12.6, x - w / 2, 12.6, x - w / 2, 12.6 - h * 0.7], c1, 0.7, true);
      poly(ctx, [x, 12.6 - h, x + w / 2, 12.6 - h * 0.7, x, 12.6 - h * 0.5], shade(c1, 1.4), 0, false);
    }
    void c2;
  },
  lantern: (ctx, c1, c2) => {
    limb(ctx, 8, 15, 8, 8, c2, 1.4, 0.5);
    rbox(ctx, 5, 2.8, 6, 6.4, 1.6, c1, 0.8);
    rbox(ctx, 6, 3.8, 4, 4.4, 1, '#cff4ff', 0.3, false);
    poly(ctx, [8, 2, 10, 3.2, 6, 3.2], '#444', 0.5);
    gloss(ctx, 6.4, 4.2, 1, 3, 0.7);
  },
  flowerpot: (ctx, c1, c2) => {
    ell(ctx, 8, 15.2, 4, 0.8, 'rgba(0,0,0,0.25)', 0, false);
    poly(ctx, [4.4, 9.4, 11.6, 9.4, 10.4, 14.8, 5.6, 14.8], c1, 0.8, true);
    rbox(ctx, 3.8, 8.4, 8.4, 2, 0.8, shade(c1, 1.15), 0.7);
    for (const [x, y] of [[8, 4], [5.4, 6], [10.6, 5.4]]) {
      limb(ctx, 8, 9, x, y + 1, '#3a8a44', 0.7, 0.3);
      for (let k = 0; k < 5; k++) dot(ctx, x + Math.cos(k * 1.26) * 1.4, y + Math.sin(k * 1.26) * 1.4, 0.9, c2);
      dot(ctx, x, y, 0.7, '#f2d54a');
    }
  },
  rug: (ctx, c1, c2) => {
    rbox(ctx, 0.8, 2, 14.4, 12, 1.2, c1, 0.7);
    rbox(ctx, 2, 3.2, 12, 9.6, 0.8, 'rgba(0,0,0,0)', 0.5, false);
    ctx.strokeStyle = c2;
    ctx.lineWidth = 0.7;
    ctx.strokeRect(2.2, 3.4, 11.6, 9.2);
    ell(ctx, 8, 8, 3.4, 2.6, c2, 0.4, false);
    ell(ctx, 8, 8, 1.6, 1.2, c1, 0.3, false);
    for (let x = 1.6; x < 15; x += 1.6) {
      lin(ctx, x, 2, x, 1, c2, 0.4);
      lin(ctx, x, 14, x, 15, c2, 0.4);
    }
  },
  recruit_board: (ctx, c1, c2) => {
    ell(ctx, 8, 15.4, 5.6, 1, 'rgba(0,0,0,0.25)', 0, false);
    for (const x of [3, 13]) lin(ctx, x, 15, x, 2, '#5a3a1c', 1.3);
    rbox(ctx, 1.4, 0.8, 13.2, 11.4, 1, c1, 0.85);
    rbox(ctx, 2.4, 1.8, 11.2, 9.4, 0.6, shade(c1, 1.18), 0.5, false);
    // bilhetes presos
    for (const [x, y, w, h, a, col] of [[3.2, 2.6, 3.8, 3.2, -0.08, c2], [7.6, 2.2, 4.4, 3, 0.07, '#f4efe0'], [4.2, 6.6, 3.2, 3.6, 0.06, '#f0d070'], [8.4, 6.2, 4, 4.2, -0.05, c2]] as const) {
      ctx.save();
      ctx.translate(x + w / 2, y + h / 2);
      ctx.rotate(a);
      rbox(ctx, -w / 2, -h / 2, w, h, 0.3, col, 0.4, false);
      lin(ctx, -w / 2 + 0.6, -h / 4, w / 2 - 0.6, -h / 4, 'rgba(0,0,0,0.35)', 0.3);
      lin(ctx, -w / 2 + 0.6, 0.2, w / 2 - 1, 0.2, 'rgba(0,0,0,0.3)', 0.3);
      ctx.restore();
      dot(ctx, x + w / 2, y + 0.4, 0.5, '#c04a4a');
    }
  },
  palisade: (ctx, c1, c2) => {
    ell(ctx, 8, 15.4, 7.4, 1, 'rgba(0,0,0,0.25)', 0, false);
    for (const [x, top] of [[2.2, 0.4], [5.4, -1.4], [8.6, -0.2], [11.8, -1.6], [14, 0.8]] as const) {
      poly(ctx, [x - 1.5, 15.4, x - 1.5, top + 2.4, x, top - 1.2, x + 1.5, top + 2.4, x + 1.5, 15.4], c1, 0.75, true);
      lin(ctx, x - 0.4, top + 2.6, x - 0.4, 14.6, c2, 0.4);
    }
    lin(ctx, 0.6, 7.6, 15.4, 7.6, '#5a3a1c', 1);
    lin(ctx, 0.6, 12, 15.4, 12, '#5a3a1c', 0.9);
  },
  battlement: (ctx, c1, c2) => {
    // Muralha ameada: corpo de pedra com ameias no topo.
    rbox(ctx, 0.2, 3.6, 15.6, 12.2, 0.8, c1, 0.85);
    for (const x of [0.3, 5.6, 10.9]) rbox(ctx, x, -0.4, 4.6, 4.6, 0.5, shade(c1, 1.1), 0.75);
    lin(ctx, 0.4, 4, 15.6, 4, 'rgba(0,0,0,0.35)', 0.7);
    for (const [x, y, w] of [[1, 7.4, 6], [8.4, 7.4, 6.4], [3.4, 11.2, 6], [10.4, 11.2, 4.6]] as const) lin(ctx, x, y, x + w, y, c2, 0.4);
    for (const [x, y1, y2] of [[7.6, 4.6, 7.4], [3.2, 7.6, 11.2], [10.2, 7.6, 11.2], [7, 11.6, 15.4]] as const) lin(ctx, x, y1, x, y2, c2, 0.4);
    gloss(ctx, 1, 4.6, 14, 0.8, 0.3);
    lin(ctx, 0.4, 15.4, 15.6, 15.4, 'rgba(0,0,0,0.3)', 0.8);
  },
  gate_wood: (ctx, c1, c2) => {
    rbox(ctx, 0, 1, 3.2, 14.8, 0.6, '#8e939c', 0.8);
    rbox(ctx, 12.8, 1, 3.2, 14.8, 0.6, '#8e939c', 0.8);
    rbox(ctx, 0, -1, 16, 3.6, 0.6, shade('#8e939c', 1.1), 0.75);
    rbox(ctx, 2.8, 2.4, 10.4, 13.4, 1.4, c1, 0.85);
    for (const x of [5.6, 8, 10.4]) lin(ctx, x, 3, x, 15.4, c2, 0.5);
    lin(ctx, 3, 6, 13, 6, '#444', 1);
    lin(ctx, 3, 12, 13, 12, '#444', 1);
    for (const [x, y] of [[4, 6], [12, 6], [4, 12], [12, 12]]) dot(ctx, x, y, 0.5, '#bbb');
    ell(ctx, 8, 9, 1, 1, '#c9a35a', 0.4);
  },
  gate_iron: (ctx, c1, c2) => {
    rbox(ctx, 0, 1, 3.2, 14.8, 0.6, '#6b7078', 0.8);
    rbox(ctx, 12.8, 1, 3.2, 14.8, 0.6, '#6b7078', 0.8);
    rbox(ctx, 0, -1, 16, 3.6, 0.6, '#7a8088', 0.75);
    poly(ctx, [3, 2.6, 13, 2.6, 13, 15.6, 3, 15.6], 'rgba(20,20,26,0.55)', 0, false);
    for (const x of [4.2, 6.4, 8.6, 10.8, 12]) {
      lin(ctx, x, 2.6, x, 15, c1, 1);
      poly(ctx, [x - 0.7, 14.6, x + 0.7, 14.6, x, 16.2], c1, 0.3);
    }
    for (const y of [5.4, 9.2, 13]) lin(ctx, 3, y, 13, y, c2, 0.9);
    gloss(ctx, 4, 3, 0.7, 11, 0.5);
  },
  tower: (ctx, c1, c2) => {
    // Torre de vigia: base de pedra, plataforma ameada no alto (onde fica o arqueiro).
    rbox(ctx, 1.4, 4.6, 13.2, 11.4, 0.8, c1, 0.9);
    for (const [x, y, w] of [[2, 8, 5], [8, 8, 5.4], [4, 11.6, 5.4], [10.4, 11.6, 3.4]] as const) lin(ctx, x, y, x + w, y, 'rgba(0,0,0,0.3)', 0.4);
    lin(ctx, 6.6, 4.8, 6.6, 8, 'rgba(0,0,0,0.3)', 0.4);
    rbox(ctx, 6.6, 9.4, 2.8, 3.8, 1.2, '#1c1a22', 0.6, false);
    rbox(ctx, 0, 1.4, 16, 3.8, 0.6, shade(c1, 1.12), 0.8);
    for (const x of [0.2, 5.6, 11]) rbox(ctx, x, -2.4, 4.8, 4.2, 0.5, shade(c1, 1.2), 0.75);
    rbox(ctx, 1.2, 2.2, 13.6, 1.2, 0.3, c2, 0.5, false);
    lin(ctx, 8, -2.4, 8, -4, '#5a3a1c', 0.7);
    poly(ctx, [8, -4, 12, -3, 8, -2], '#b03a3a', 0.4);
    gloss(ctx, 2, 5.4, 1.4, 9, 0.28);
  },
  guard_post: (ctx, c1, c2) => {
    ell(ctx, 8, 15.2, 6.4, 1.2, 'rgba(0,0,0,0.25)', 0, false);
    // pequena guarita aberta com telhado e bandeira
    for (const x of [2.4, 13.6]) lin(ctx, x, 15, x, 5.4, '#7a5128', 1.3);
    rbox(ctx, 1.4, 11.6, 13.2, 3.4, 0.6, c1, 0.7);
    poly(ctx, [0, 6, 8, 0.6, 16, 6], c2, 0.85, true);
    lin(ctx, 1.4, 5.6, 14.6, 5.6, 'rgba(0,0,0,0.3)', 0.6);
    lin(ctx, 8, 0.6, 8, -3.6, '#5a3a1c', 0.7);
    poly(ctx, [8, -3.6, 12.4, -2.4, 8, -1], '#e8c060', 0.4);
    ell(ctx, 8, 10.4, 2, 1.6, '#e8c870', 0.4, false);
  },
  spikes: (ctx, c1, c2) => {
    ell(ctx, 8, 13.4, 7, 2, 'rgba(0,0,0,0.25)', 0, false);
    for (const [x, y, h] of [[3, 13, 6], [6.4, 14, 7.4], [9.8, 13.4, 6.6], [13, 14, 5.6], [4.6, 10, 5], [11.6, 10.4, 5]] as const) {
      poly(ctx, [x - 1.3, y, x, y - h, x + 1.3, y], c2, 0.5, true);
      lin(ctx, x - 0.3, y, x, y - h * 0.8, 'rgba(255,255,255,0.6)', 0.3);
    }
    lin(ctx, 1.4, 14.4, 14.6, 14.4, c1, 1.2);
  },
  ballista: (ctx, c1, c2) => {
    ell(ctx, 8, 15.2, 7, 1.2, 'rgba(0,0,0,0.25)', 0, false);
    // rodas, base, arco enorme e uma seta carregada
    for (const x of [3.6, 12.4]) {
      ell(ctx, x, 13.8, 2.2, 2.2, '#6a4a28', 0.7);
      dot(ctx, x, 13.8, 0.6, '#c9a35a');
    }
    rbox(ctx, 2.4, 9.6, 11.2, 3.2, 0.8, c1, 0.8);
    rbox(ctx, 6.6, 6, 2.8, 4.4, 0.6, shade(c1, 0.85), 0.6);
    ctx.beginPath();
    ctx.moveTo(1.2, 3.4);
    ctx.quadraticCurveTo(8, 9.4, 14.8, 3.4);
    ctx.lineWidth = 1.7;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = shade(c1, 1.1);
    ctx.stroke();
    lin(ctx, 1.4, 3.6, 8, 7.4, '#e8e0c0', 0.4);
    lin(ctx, 14.6, 3.6, 8, 7.4, '#e8e0c0', 0.4);
    lin(ctx, 8, 7.4, 8, -0.6, '#7a5128', 0.9);
    poly(ctx, [7, 0, 8, -2.4, 9, 0], c2, 0.4, true);
  },
  bookshelf: (ctx, c1, c2) => {
    rbox(ctx, 1, 0.6, 14, 14.8, 1.2, c1, 0.85);
    for (const y of [5.4, 10.4]) lin(ctx, 1.4, y, 14.6, y, shade(c1, 0.6), 0.9);
    const cols = ['#c04a4a', '#4a6fb0', '#d6a43a', '#4a8f5a', '#8a4fa8', '#c06a3a'];
    for (const [row, y0] of [[0, 1.6], [1, 6.4], [2, 11.2]] as const) {
      let x = 2;
      for (let k = 0; k < 6 && x < 13.2; k++) {
        const w = 1.3 + hash2(row, k) * 1.1;
        rbox(ctx, x, y0 + hash2(k, row, 3) * 0.8, w, 3.4 - hash2(k, row, 3) * 0.8, 0.3, cols[(k + row * 2) % cols.length], 0.4);
        x += w + 0.25;
      }
    }
    bevel(ctx, 1, 0.6, 14, 14.8);
    void c2;
  },
  fountain: (ctx, c1, c2) => {
    ell(ctx, 8, 13, 7.4, 3, shade(c1, 0.8), 0.8);
    ell(ctx, 8, 12.4, 6.4, 2.4, c2, 0.6, false);
    rbox(ctx, 6.8, 5, 2.4, 7.4, 0.8, c1, 0.7);
    ell(ctx, 8, 5, 3.6, 1.4, shade(c1, 1.1), 0.7);
    ell(ctx, 8, 4.8, 2.8, 0.9, c2, 0.4, false);
    for (const [dx, a] of [[-1, -0.5], [1, 0.5], [0, 0]] as const) {
      ctx.beginPath();
      ctx.moveTo(8, 4.4);
      ctx.quadraticCurveTo(8 + dx * 2.6, 0.4, 8 + dx * 4.4 + a, 6.4);
      ctx.strokeStyle = 'rgba(190,225,255,0.85)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    gloss(ctx, 3.6, 12, 4, 0.6, 0.5);
  },
  scarecrow: (ctx, c1, c2) => {
    lin(ctx, 8, 15, 8, 3.4, WOOD_DARK, 1.2);
    lin(ctx, 3, 7, 13, 7, WOOD_DARK, 1.1);
    poly(ctx, [5.6, 7, 10.4, 7, 11, 12, 5, 12], c2, 0.7, true);
    for (const x of [2.4, 13.6]) lin(ctx, x, 6.6, x + (x < 8 ? 0.4 : -0.4), 9, '#d8c060', 0.8);
    ell(ctx, 8, 4.2, 2.4, 2.4, '#e8d8a8', 0.7);
    poly(ctx, [4.6, 3.6, 11.4, 3.6, 9.4, 0.8, 6.6, 0.8], c1, 0.6, true);
    dot(ctx, 7.2, 4.2, 0.4, OUT);
    dot(ctx, 8.8, 4.2, 0.4, OUT);
  },
  lamp_post: (ctx, c1, c2) => {
    ell(ctx, 8, 15.2, 3.4, 0.8, 'rgba(0,0,0,0.25)', 0, false);
    rbox(ctx, 6.4, 13, 3.2, 2.2, 0.6, c1, 0.6);
    limb(ctx, 8, 13.4, 8, 3, c1, 1.3, 0.5);
    rbox(ctx, 5.2, -2, 5.6, 6, 1.4, c1, 0.8);
    rbox(ctx, 6.2, -1, 3.6, 4, 0.8, c2, 0.3, false);
    poly(ctx, [8, -3, 10.4, -1.6, 5.6, -1.6], c1, 0.5);
    gloss(ctx, 6.6, -0.4, 0.8, 2.4, 0.7);
  },
  banner: (ctx, c1, c2) => {
    lin(ctx, 3, 15, 3, 0, WOOD_DARK, 1.2);
    lin(ctx, 2.4, 0.6, 12.6, 0.6, '#c9a35a', 1.1);
    poly(ctx, [3.4, 1, 12, 1, 12, 10.4, 7.6, 8.2, 3.4, 10.4], c1, 0.8, true);
    ell(ctx, 7.7, 4.6, 2, 2, c2, 0.5, false);
    lin(ctx, 3.6, 2, 11.8, 2, shade(c1, 1.3), 0.4);
  },
  // --- bancadas, cada uma com silhueta própria
  campfire: (ctx) => {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      ell(ctx, 8 + Math.cos(a) * 5.6, 10 + Math.sin(a) * 3.8, 1.9, 1.5, '#8e939c', 0.6);
    }
    ell(ctx, 8, 10, 4.2, 2.8, '#3a2a22', 0.4, false);
    limb(ctx, 4.6, 12, 11.4, 9.4, WOOD, 1.8, 0.5);
    limb(ctx, 4.6, 9.4, 11.4, 12, WOOD_DARK, 1.8, 0.5);
    flame(ctx, 8, 7.4, 1.9);
    flame(ctx, 6.4, 9.2, 1);
    flame(ctx, 9.8, 9, 1.1);
  },
  workbench: (ctx) => {
    ell(ctx, 8, 15.2, 7, 1, 'rgba(0,0,0,0.25)', 0, false);
    for (const x of [1.6, 12.4]) rbox(ctx, x, 9, 2, 6, 0.4, WOOD_DARK, 0.6, false);
    rbox(ctx, 0.6, 4.4, 14.8, 6, 1.2, WOOD, 0.85);
    lin(ctx, 1.6, 6.2, 14.4, 6.2, WOOD_LIGHT, 0.4);
    // serrote, martelo e pregos sobre a mesa
    poly(ctx, [2, 5.6, 8, 4.6, 8.2, 6.6, 2.4, 7.6], '#c8ccd4', 0.5, true);
    for (let x = 2.6; x < 8; x += 1) lin(ctx, x, 7.4, x + 0.2, 8, '#9aa0a8', 0.3);
    limb(ctx, 10.4, 8.2, 13.4, 5.6, WOOD_DARK, 1, 0.4);
    rbox(ctx, 11.4, 3.4, 3.2, 1.8, 0.5, '#8a8f98', 0.5);
    dot(ctx, 9.6, 6, 0.4, '#555');
    dot(ctx, 10.2, 7.2, 0.4, '#555');
  },
  sawmill: (ctx) => {
    ell(ctx, 8, 15.2, 7.4, 1, 'rgba(0,0,0,0.25)', 0, false);
    rbox(ctx, 0.8, 8.4, 14.4, 5, 1, WOOD_DARK, 0.8);
    rbox(ctx, 1.6, 6.2, 9.6, 3.8, 1.8, WOOD, 0.75);
    ell(ctx, 2.6, 8, 1, 1.9, WOOD_LIGHT, 0.4);
    ctx.save();
    ctx.translate(12, 6);
    ctx.fillStyle = '#d8dce4';
    ctx.beginPath();
    for (let k = 0; k < 16; k++) {
      const r = k % 2 ? 3 : 3.9;
      ctx.lineTo(Math.cos(k * 0.3927) * r, Math.sin(k * 0.3927) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 0.55;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    dot(ctx, 0, 0, 0.9, '#6a707a');
    ctx.restore();
    for (const [x, y] of [[4, 14], [6, 14.6], [8, 14]]) dot(ctx, x, y, 0.4, WOOD_LIGHT);
  },
  furnace: (ctx, c1) => {
    rbox(ctx, 5.4, -3, 5, 8, 0.8, '#6a6e78', 0.85);
    rbox(ctx, 4.8, -3.8, 6.2, 1.8, 0.6, '#7a7e88', 0.7);
    rbox(ctx, 1, 3.4, 14, 12, 2, c1, 0.9);
    for (const [x, y, w] of [[1.8, 5, 4], [6.4, 4.4, 4.2], [11, 5.2, 3.2], [2.4, 11.4, 4], [10.6, 11.4, 3.6]]) rbox(ctx, x, y, w, 2.8, 0.6, shade(c1, 1.1 + hash2(x, y) * 0.1), 0.4);
    ctx.beginPath();
    ctx.moveTo(4.6, 15);
    ctx.lineTo(4.6, 10.4);
    ctx.quadraticCurveTo(8, 6.6, 11.4, 10.4);
    ctx.lineTo(11.4, 15);
    ctx.closePath();
    ctx.fillStyle = '#2a1812';
    ctx.fill();
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    flame(ctx, 8, 12, 1.5);
    ctx.fillStyle = 'rgba(255,140,40,0.35)';
    ctx.beginPath();
    ctx.ellipse(8, 12, 3.4, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
  },
  smithy: (ctx) => {
    ell(ctx, 8, 15.2, 6.6, 1, 'rgba(0,0,0,0.25)', 0, false);
    rbox(ctx, 3.6, 9, 8.8, 6.4, 1.2, WOOD_DARK, 0.85);
    ell(ctx, 8, 9, 4.4, 1.4, WOOD, 0.6);
    poly(ctx, [1.6, 5.4, 12.6, 5.4, 14.4, 6.6, 11.6, 8, 10, 8.6, 10, 9.4, 5.6, 9.4, 5.6, 8.6, 5.6, 7.4, 2.6, 7.4], '#6a707a', 0.85, true);
    gloss(ctx, 3, 5.8, 8, 1, 0.4);
    limb(ctx, 12, 3.6, 14.4, 0.2, WOOD, 1, 0.4);
    rbox(ctx, 10.4, 2.4, 3.6, 2, 0.5, '#8a8f98', 0.5);
    for (const [x, y] of [[5, 3.4], [7.4, 2], [3.6, 2.4]]) dot(ctx, x, y, 0.45, '#ffd070');
    flame(ctx, 1.8, 12.4, 0.9);
  },
  kitchen: (ctx, c1) => {
    rbox(ctx, 12, -3, 2.6, 6, 0.5, '#6a6e78', 0.7);
    rbox(ctx, 0.8, 3, 14.4, 12.4, 1.6, c1, 0.9);
    rbox(ctx, 1.8, 4, 12.4, 3, 1, '#6a6e78', 0.6);
    for (const x of [4, 8, 12]) dot(ctx, x, 5.5, 0.55, '#d8402e');
    ctx.beginPath();
    ctx.moveTo(3, 7.4);
    ctx.lineTo(3, 11);
    ctx.quadraticCurveTo(8, 14.4, 13, 11);
    ctx.lineTo(13, 7.4);
    ctx.closePath();
    ctx.fillStyle = '#4a4a54';
    ctx.fill();
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ell(ctx, 8, 7.6, 5, 1.4, '#a85a2a', 0.5);
    gloss(ctx, 4, 8.6, 1.1, 2, 0.4);
    steam(ctx, 6, 3.4);
    steam(ctx, 9.6, 2.6);
  },
  mill: (ctx) => {
    ell(ctx, 8, 15.2, 7, 1, 'rgba(0,0,0,0.25)', 0, false);
    rbox(ctx, 3, 6, 10, 9.4, 1, '#e8dcc0', 0.85);
    poly(ctx, [2, 6, 8, 0.4, 14, 6], '#a8543a', 0.85, true);
    rbox(ctx, 6.6, 10, 2.8, 5.4, 0.8, WOOD_DARK, 0.6);
    ctx.save();
    ctx.translate(8, 5);
    for (let k = 0; k < 4; k++) {
      ctx.save();
      ctx.rotate((k * Math.PI) / 2 + 0.4);
      limb(ctx, 0, 0, 0, -8, WOOD, 0.8, 0.4);
      rbox(ctx, -1.3, -8, 2.6, 4, 0.3, '#f4f1e6', 0.45);
      ctx.restore();
    }
    dot(ctx, 0, 0, 1.2, WOOD_DARK);
    ctx.restore();
  },
  loom: (ctx) => {
    ell(ctx, 8, 15.2, 7, 1, 'rgba(0,0,0,0.25)', 0, false);
    for (const x of [1.4, 12.6]) rbox(ctx, x, 1.4, 2, 13.4, 0.6, WOOD, 0.75);
    rbox(ctx, 1.4, 1.4, 13.2, 1.8, 0.6, WOOD_DARK, 0.7);
    rbox(ctx, 1.4, 12.8, 13.2, 2, 0.6, WOOD_DARK, 0.7);
    for (let x = 4; x < 12.6; x += 1.2) lin(ctx, x, 3.2, x, 12.8, x > 8 ? '#6a8ee8' : '#d8402e', 0.5);
    rbox(ctx, 3.4, 8, 9.4, 2, 0.5, '#f4f1e6', 0.5);
    for (let x = 4; x < 12.4; x += 1.2) lin(ctx, x, 8.2, x + 0.6, 9.8, x % 2 ? '#e8c060' : '#b04fa8', 0.5);
  },
  tannery: (ctx) => {
    ell(ctx, 8, 15.2, 7, 1, 'rgba(0,0,0,0.25)', 0, false);
    for (const x of [1.2, 13]) rbox(ctx, x, 0.8, 1.8, 14, 0.5, WOOD_DARK, 0.7);
    rbox(ctx, 1.2, 0.8, 13.6, 1.6, 0.5, WOOD, 0.7);
    poly(ctx, [3.4, 2.4, 12.6, 2.4, 13, 6, 12, 10, 12.8, 13, 3.2, 13, 4, 10, 3, 6], '#b88050', 0.8, true);
    for (const [x, y] of [[6, 6], [9.6, 8.4], [7.4, 10.6]]) dot(ctx, x, y, 0.8, '#8a5a2c');
    for (const [x, y] of [[3.6, 3], [12.4, 3], [3.4, 12.6], [12.6, 12.6]]) lin(ctx, x, y, x < 8 ? 2 : 14, y - 0.4, '#d0b070', 0.5);
  },
  masonry: (ctx, c1) => {
    ell(ctx, 8, 15.2, 7, 1, 'rgba(0,0,0,0.25)', 0, false);
    rbox(ctx, 0.8, 8, 14.4, 7, 1, c1, 0.85);
    poly(ctx, [2, 8, 4, 3.6, 9, 3.6, 10.6, 8], '#a8adb6', 0.8, true);
    poly(ctx, [4, 3.6, 9, 3.6, 8, 5, 5, 5], '#d0d4dc', 0, false);
    rbox(ctx, 11, 4.4, 3.8, 3.6, 0.6, '#c8603e', 0.6);
    limb(ctx, 7, 7, 4.2, 3.2, WOOD_DARK, 0.9, 0.4);
    poly(ctx, [3.4, 2.4, 5, 2.4, 4.6, 4], '#c8ccd4', 0.4, true);
    for (const [x, y] of [[12, 9.4], [3, 11.8]]) dot(ctx, x, y, 0.5, '#c8cbd0');
  },
  brewery: (ctx) => {
    ell(ctx, 8, 15.4, 7.4, 1, 'rgba(0,0,0,0.25)', 0, false);
    for (const [x, y, r] of [[4.6, 10, 3.8], [11.2, 10.6, 3.6]]) {
      rbox(ctx, x - r, y - r * 1.1, r * 2, r * 2.4, 1.4, '#8a5a2c', 0.85);
      for (const dy of [-0.5, 0.9]) lin(ctx, x - r + 0.2, y + dy, x + r - 0.2, y + dy, '#5a5a62', 0.7);
      gloss(ctx, x - r + 0.8, y - r, 0.9, r * 1.8, 0.3);
    }
    ell(ctx, 8, 3.8, 3.4, 2, '#b87333', 0.8);
    rbox(ctx, 4.8, 3.6, 6.4, 3, 1, '#b87333', 0.8);
    ell(ctx, 8, 3.8, 3, 1.1, '#eab030', 0.4, false);
    steam(ctx, 7, 0.4);
  },
  medbench: (ctx) => {
    ell(ctx, 8, 15.2, 7, 1, 'rgba(0,0,0,0.25)', 0, false);
    rbox(ctx, 0.8, 3.4, 14.4, 11.4, 1.6, '#f2f2f2', 0.85);
    rbox(ctx, 1.8, 4.4, 12.4, 4.4, 1, '#e8e8f0', 0.5);
    rbox(ctx, 2.4, 9.4, 11.2, 4.4, 1, '#9ad0e8', 0.6);
    rbox(ctx, 2.6, 5, 4.6, 3, 1.2, '#fff', 0.5);
    rbox(ctx, 6.8, 0.8, 2.4, 6.4, 0.5, '#d83a2e', 0.5);
    rbox(ctx, 5, 2.8, 6, 2.4, 0.5, '#d83a2e', 0.5);
    dot(ctx, 12, 6.4, 0.9, '#58c878');
  },
  mine_entrance: (ctx) => {
    rbox(ctx, 0.4, 0.8, 15.2, 15, 2, '#7a7e88', 0.9);
    for (const [x, y, w, h] of [[1, 1.4, 4, 3.4], [6, 1.2, 5, 3.4], [11.6, 1.6, 3.4, 3.2], [1, 11.4, 3.6, 3.6], [11.4, 11.6, 3.6, 3.4]]) rbox(ctx, x, y, w, h, 0.8, shade(STONE, 0.9 + hash2(x, y) * 0.3), 0.5);
    ctx.beginPath();
    ctx.moveTo(3.4, 15.4);
    ctx.lineTo(3.4, 7);
    ctx.quadraticCurveTo(8, 0.4, 12.6, 7);
    ctx.lineTo(12.6, 15.4);
    ctx.closePath();
    ctx.fillStyle = lgrad(ctx, 0, 2, 0, 15, '#1a1420', '#050308');
    ctx.fill();
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    for (const x of [3.4, 12.6]) rbox(ctx, x - 0.9, 6.4, 1.8, 9.4, 0.4, WOOD, 0.6);
    rbox(ctx, 2.6, 5.4, 10.8, 1.8, 0.5, WOOD_DARK, 0.6);
    dot(ctx, 7, 11, 0.5, '#ff9a2e');
    dot(ctx, 9.6, 12.4, 0.4, '#ff9a2e');
    rbox(ctx, 6.2, 9, 3.6, 1, 0.3, '#6a6e78', 0.4);
  },
  stairs: (ctx) => {
    rbox(ctx, 0.4, 0.8, 15.2, 15, 1.6, '#4a4650', 0.9);
    for (let k = 0; k < 5; k++) {
      const y = 2.2 + k * 2.5;
      rbox(ctx, 2 + k * 0.4, y, 12 - k * 0.8, 2.3, 0.4, shade('#8e939c', 1.1 - k * 0.14), 0.5);
    }
    poly(ctx, [6.4, 1.8, 9.6, 1.8, 8, 0.4], '#9ad0ff', 0.4);
    gloss(ctx, 3, 3, 8, 0.6, 0.3);
  },
};

function mixTone(base: string, t: number): string {
  return shade(base, 0.9 + t * 0.2);
}

/** Cama de casal vertical: travesseiros no topo, coberta com dobra e pés na ponta (16 × 32). */
const bedTall = (kind: 'hay' | 'wood' | 'comfy'): Draw => (ctx, c1, c2) => {
  const H = 31;
  rbox(ctx, 0.8, 1, 14.4, H, 1.8, kind === 'hay' ? c1 : c2, 0.9);
  if (kind === 'hay') {
    for (let k = 0; k < 40; k++) {
      const x = 1.8 + hash2(k, 1) * 12;
      const y = 3 + hash2(k, 2) * 27;
      lin(ctx, x, y, x + 1.8, y - 0.8 + hash2(k, 3) * 1.4, hash2(k, 4) > 0.5 ? c2 : '#f0e0a0', 0.4);
    }
    rbox(ctx, 3, 3, 10, 6, 1.6, '#f4eedc', 0.6);
    rbox(ctx, 2.4, 11, 11.2, 17, 1.6, shade(c1, 0.92), 0.6, false);
    return;
  }
  rbox(ctx, 1.8, 2, 12.4, H - 2, 1.2, kind === 'wood' ? '#efe6d4' : '#f4ecd8', 0.5);
  if (kind === 'comfy') {
    rbox(ctx, 2.4, 3, 5.2, 5.2, 1.8, '#fffaf0', 0.6);
    rbox(ctx, 8.4, 3, 5.2, 5.2, 1.8, '#fffaf0', 0.6);
  } else rbox(ctx, 3, 3, 10, 5.6, 1.8, '#fffaf0', 0.6);
  rbox(ctx, 1.8, 11, 12.4, 20, 1.2, c1, 0.7);
  lin(ctx, 2.4, 12.6, 13.6, 12.6, kind === 'comfy' ? '#e8c060' : shade(c1, 1.35), 0.7);
  lin(ctx, 2.4, 16, 13.6, 16, shade(c1, 1.25), 0.4);
  for (let y = 18; y < 30; y += 3.4) for (let x = 4; x < 13; x += 3.2) dot(ctx, x + (y % 2), y, 0.35, shade(c1, kind === 'comfy' ? 1.4 : 0.8));
  rbox(ctx, 0.8, 29.4, 14.4, 2.8, 1, c2, 0.8);
  gloss(ctx, 3, 3.6, 3, 0.8, 0.5);
};
const TALL: Record<string, Draw> = { bed_hay: bedTall('hay'), bed_wood: bedTall('wood'), bed_comfy: bedTall('comfy') };
/** Construções de 2×2 têm arte própria (32×32). */
const BIG: Record<string, Draw> = { mill: bigMill, fountain: bigFountain };

export interface StructMetrics {
  /** Tiles de largura e altura (já considerando a orientação). */
  w: number;
  h: number;
  /** Altura extra desenhada acima do tile de cima. */
  top: number;
}

/** Medidas de uma estrutura. `legacy` = salvo antigo, de um tile só; `rot` = girada 90°. */
export function structMetrics(kind: number, legacy = false, rot = 0): StructMetrics {
  const def = STRUCTS[kind];
  const [w, h] = legacy ? [1, 1] : sizeRot(kind, rot);
  return { w, h, top: !legacy && BIG[def.key] ? STRUCT_TOP * 2 : STRUCT_TOP };
}

/** Estrutura em cache (16w × 16h + topo; o primeiro tile fica logo abaixo do topo). */
export function structSprite(kind: number, legacy = false, rot = 0): HTMLCanvasElement {
  const def = STRUCTS[kind];
  const m = structMetrics(kind, legacy, rot);
  const r = legacy ? 0 : rot;
  return cached(`struct:${kind}:${legacy ? 1 : 0}:${r}`, 16 * m.w, 16 * m.h + m.top, (ctx) => {
    ctx.translate(0, m.top);
    const draw = DRAW[def.key] ?? DRAW[def.emblem ?? ''] ?? DRAW.workbench;
    if (m.w === 1 && m.h === 1) {
      draw(ctx, def.c1, def.c2);
    } else if (BIG[def.key]) {
      BIG[def.key](ctx, def.c1, def.c2);
    } else if (def.key === 'table') {
      longTable(ctx, def.c1, def.c2, r === 1);
    } else if (TALL[def.key]) {
      if (r === 1) {
        // Cama deitada: a cabeceira fica à esquerda.
        ctx.translate(0, 16);
        ctx.rotate(-Math.PI / 2);
      }
      TALL[def.key](ctx, def.c1, def.c2);
    } else {
      const [a, b] = PIECES[def.key] ?? [draw, draw];
      a(ctx, def.c1, def.c2);
      ctx.translate(r === 1 ? 0 : 16, r === 1 ? 16 : 0);
      b(ctx, def.c1, def.c2);
    }
  });
}

/** Piso em cache (16 × 16). */
export function floorSprite(id: number): HTMLCanvasElement {
  const def = FLOORS[id];
  return cached(`floor:${id}`, 16, 16, (ctx) => {
    ctx.fillStyle = def.c1;
    ctx.fillRect(0, 0, 16, 16);
    if (def.key === 'floor_wood') {
      for (let y = 0; y < 16; y += 4) {
        ctx.fillStyle = shade(def.c1, 0.95 + hash2(y, 1) * 0.12);
        ctx.fillRect(0, y, 16, 4);
        lin(ctx, 0, y, 16, y, def.c2, 0.5);
        const o = hash2(y, 2) * 10 + 3;
        lin(ctx, o, y, o, y + 4, def.c2, 0.4);
        lin(ctx, 1, y + 1.6, 7, y + 1.8, shade(def.c1, 1.18), 0.3);
      }
    } else if (def.key === 'floor_stone') {
      for (const [x, y, w, h] of [[0, 0, 7, 7], [7, 0, 9, 7], [0, 7, 9, 9], [9, 7, 7, 9]]) {
        ctx.fillStyle = shade(def.c1, 0.92 + hash2(x, y) * 0.16);
        ctx.fillRect(x, y, w, h);
        lin(ctx, x, y, x + w, y, shade(def.c1, 1.25), 0.4);
        lin(ctx, x, y, x, y + h, def.c2, 0.5);
      }
    } else {
      for (let r = 0; r < 4; r++) {
        const off = r % 2 ? 0 : 4;
        for (let x = -4 + off; x < 16; x += 8) {
          ctx.fillStyle = shade(def.c1, 0.9 + hash2(x, r) * 0.2);
          ctx.fillRect(Math.max(0, x), r * 4, Math.min(16, x + 8) - Math.max(0, x), 4);
          lin(ctx, x, r * 4, x, r * 4 + 4, def.c2, 0.5);
        }
        lin(ctx, 0, r * 4, 16, r * 4, def.c2, 0.5);
      }
    }
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, 15, 16, 1);
  });
}

/** Planta em cache (16 × 16); a forma e a cor madura vêm de data/crops. */
export function cropSprite(crop: number, stage: number): HTMLCanvasElement {
  const def = CROPS[crop];
  return cached(`crop:${crop}:${stage}`, 16, 16, (ctx) => {
    const spots: Array<[number, number]> = [[3.4, 4.2], [11, 5], [6.8, 10.4], [12.6, 12], [2.6, 12.6]];
    if (def.shape === 'sapling') {
      // Muda de árvore: um brotinho que vai ganhando folhas.
      const s = [0.35, 0.55, 0.8, 1][stage];
      limb(ctx, 8, 14, 8, 14 - 6 * s, '#7a5128', 1.2, 0.4);
      ell(ctx, 8, 14 - 7 * s, 3 * s + 0.6, 3.2 * s + 0.6, '#4f9a4a', 0.6);
      if (stage >= 2) ell(ctx, 6.4, 14 - 6 * s, 2 * s, 2 * s, '#6ac060', 0.5);
      if (stage >= 3) ell(ctx, 10, 14 - 6.6 * s, 2.2 * s, 2.2 * s, '#3f8a40', 0.5);
      return;
    }
    for (const [x, y] of spots) {
      const s = [0.45, 0.7, 0.9, 1][stage];
      if (stage === 0) {
        limb(ctx, x, y + 2, x, y, '#4f9a4a', 0.7, 0.3);
        ell(ctx, x - 0.8, y - 0.2, 0.9, 0.55, '#6ac060', 0.3, false);
        ell(ctx, x + 0.8, y - 0.2, 0.9, 0.55, '#6ac060', 0.3, false);
        continue;
      }
      if (def.shape === 'stalk') {
        limb(ctx, x, y + 3, x, y - 3 * s, '#c8b050', 0.55, 0.3);
        for (const dx of [-1.5, 1.5]) ell(ctx, x + dx, y + 0.6, 1.8, 0.7, '#5aa050', 0.3, false);
        if (stage === 3) for (let k = 0; k < 4; k++) ell(ctx, x + (k % 2 ? 0.6 : -0.6), y - 3.4 + k * 0.9, 0.8, 1.1, def.color, 0.3, false);
      } else if (def.shape === 'root') {
        for (const [dx, a] of [[-1, -0.5], [0, 0], [1, 0.5]] as const) {
          ctx.save();
          ctx.translate(x + dx * 0.8, y + 1.6);
          ctx.rotate(a);
          ell(ctx, 0, -1.4 * s, 0.9 * s, 2.2 * s, '#4f9a4a', 0.4);
          ctx.restore();
        }
        if (stage === 3) ell(ctx, x, y + 2.4, 1.4, 0.9, def.color, 0.4);
      } else if (def.shape === 'puff') {
        ell(ctx, x, y + 0.4, 2.2 * s, 1.8 * s, '#4f9a4a', 0.4);
        if (stage === 3) for (const [dx, dy] of [[-1, -0.6], [1, -0.4], [0, 0.6]]) ell(ctx, x + dx, y + dy, 1, 0.9, '#f8f6ee', 0.35);
      } else if (def.shape === 'flower') {
        limb(ctx, x, y + 3, x, y - 1.6 * s, '#4f9a4a', 0.5, 0.25);
        ell(ctx, x - 1.2, y + 1, 1.1, 0.6, '#5aa050', 0.25, false);
        if (stage === 3) {
          dot(ctx, x, y - 2.2, 1.1, def.color);
          dot(ctx, x, y - 2.2, 0.4, '#fff2b0');
        }
      } else if (def.shape === 'round') {
        ell(ctx, x, y + 1, 2.4 * s, 1.5 * s, '#4f9a4a', 0.4);
        if (stage === 3) ell(ctx, x + 0.4, y + 2.2, 1.7, 1.4, def.color, 0.45);
      } else {
        ell(ctx, x, y + 0.6, 2.3 * s, 2 * s, '#4f9a4a', 0.45);
        if (stage === 3) for (const [dx, dy] of [[-1, 0], [1, 0.6], [0.2, 1.2]]) dot(ctx, x + dx, y + dy, 0.75, def.color);
      }
    }
  });
}

/** Rachaduras progressivas (estágio 1..3) para pedra sendo minerada ou paredes danificadas. */
export function crackSprite(stage: number): HTMLCanvasElement {
  return cached(`crack:${stage}`, 16, 16, (ctx) => {
    const segs: Array<[number, number, number, number]> = [
      [8, 2, 6.4, 7],
      [6.4, 7, 9.4, 11.4],
      [6.4, 7, 2.4, 9.6],
      [9.4, 11.4, 13.4, 12.6],
      [8, 2, 12, 0.8],
      [10.4, 6.4, 14.6, 5.6],
      [5.4, 4.6, 1.2, 2.8],
      [9.4, 11.4, 8.4, 15],
    ];
    const n = stage === 1 ? 2 : stage === 2 ? 5 : segs.length;
    for (const [x0, y0, x1, y1] of segs.slice(0, n)) {
      lin(ctx, x0, y0, x1, y1, 'rgba(0,0,0,0.85)', 0.9);
      lin(ctx, x0 + 0.5, y0, x1 + 0.5, y1, 'rgba(255,255,255,0.22)', 0.35);
    }
  });
}

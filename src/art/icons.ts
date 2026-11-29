import { ITEMS, type ItemType } from '../data/items';
import { OUT, SS, cached, dot, ell, gloss, lin, limb, makeCanvas, metalPoly, poly, rbox, shade, type Ctx } from './kit';

type IconFn = (ctx: Ctx, c: string) => void;

const WOOD = '#a8743c';
const WOOD_DARK = '#7a5128';
const WOOD_LIGHT = '#c99a5a';
const GREEN = '#4f9a4a';
const GREEN_DARK = '#2f6a34';

/** Cabo de madeira vertical (usado por ferramentas). */
function handle(ctx: Ctx, x: number, y0: number, y1: number, w = 1.5): void {
  limb(ctx, x, y1, x, y0, WOOD, w, 0.5);
  lin(ctx, x - w * 0.2, y1 - 0.5, x - w * 0.2, y0 + 0.5, WOOD_LIGHT, 0.35);
}

/** Ferramentas e armas desenhadas "em pé": cabo na vertical, de y=15 (mão) até y=1. */
export const UPRIGHT: Record<string, IconFn> = {
  axe: (ctx, c) => {
    handle(ctx, 8, 2, 15);
    metalPoly(ctx, [8.6, 2.6, 13, 1.8, 14, 4, 13.2, 6.6, 8.6, 7.4], c);
    lin(ctx, 9.2, 3.2, 12.6, 2.8, shade(c, 1.5), 0.5);
  },
  pickaxe: (ctx, c) => {
    handle(ctx, 8, 3, 15);
    ctx.beginPath();
    ctx.moveTo(1.2, 5.8);
    ctx.quadraticCurveTo(8, -0.6, 14.8, 5.8);
    ctx.quadraticCurveTo(8, 2.4, 1.2, 5.8);
    ctx.fillStyle = c;
    ctx.fill();
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(3, 4.6);
    ctx.quadraticCurveTo(8, 0.9, 13, 4.6);
    ctx.strokeStyle = shade(c, 1.5);
    ctx.lineWidth = 0.5;
    ctx.stroke();
  },
  hammer: (ctx, c) => {
    handle(ctx, 8, 4, 15);
    rbox(ctx, 3.6, 1.4, 8.8, 4.4, 1, c, 0.7);
    gloss(ctx, 4.4, 2, 7, 1.1, 0.4);
    rbox(ctx, 3.2, 1.8, 1.4, 3.6, 0.5, shade(c, 0.7), 0.5, false);
  },
  hoe: (ctx, c) => {
    handle(ctx, 8, 2, 15);
    metalPoly(ctx, [8.4, 2.2, 13.8, 2.6, 13.4, 5.6, 11.2, 4.6, 8.4, 4.4], c);
  },
  rod: (ctx, c) => {
    limb(ctx, 5, 15, 12, 1.4, c === '#c9a35a' ? c : WOOD_LIGHT, 0.9, 0.45);
    dot(ctx, 6.4, 11.2, 1.3, '#9aa4b0');
    ctx.beginPath();
    ctx.arc(6.4, 11.2, 1.3, 0, Math.PI * 2);
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(12, 1.4);
    ctx.quadraticCurveTo(14.5, 6, 13.2, 11);
    ctx.strokeStyle = 'rgba(235,235,235,0.9)';
    ctx.lineWidth = 0.35;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(13.1, 11.6, 0.8, 0, Math.PI * 1.4);
    ctx.strokeStyle = '#d8d8d8';
    ctx.lineWidth = 0.45;
    ctx.stroke();
  },
  staff: (ctx, c) => {
    // Cajado com orbe luminoso (a cor do item é a cor do orbe).
    limb(ctx, 8, 15, 8, 4, WOOD, 1.5, 0.5);
    lin(ctx, 7.7, 14, 7.7, 5, WOOD_LIGHT, 0.35);
    poly(ctx, [5.6, 5, 8, 2.2, 10.4, 5, 8, 6.4], WOOD_DARK, 0.6);
    ell(ctx, 8, 3.2, 2.4, 2.4, c, 0.7);
    ell(ctx, 7.2, 2.4, 0.8, 0.8, 'rgba(255,255,255,0.8)', 0, false);
  },
  sword: (ctx, c) => {
    metalPoly(ctx, [8, 0.6, 9.5, 2.2, 9.5, 10, 6.5, 10, 6.5, 2.2], c);
    lin(ctx, 8, 1.8, 8, 9.4, shade(c, 0.65), 0.4);
    lin(ctx, 7.1, 2.4, 7.1, 9.2, shade(c, 1.55), 0.35);
    rbox(ctx, 4.2, 10, 7.6, 1.5, 0.7, '#d8b050', 0.6);
    limb(ctx, 8, 11.4, 8, 14.2, '#7a4a28', 1.5, 0.5);
    dot(ctx, 8, 14.8, 1, '#d8b050');
  },
  knife: (ctx, c) => {
    metalPoly(ctx, [8, 3.4, 9.6, 5, 9.2, 10.6, 6.8, 10.6, 6.8, 5], c);
    lin(ctx, 7.4, 5.4, 7.4, 10, shade(c, 1.5), 0.35);
    rbox(ctx, 5.8, 10.6, 4.4, 1.1, 0.5, '#8a6a3a', 0.5);
    limb(ctx, 8, 11.6, 8, 14.8, '#6a4020', 1.6, 0.5);
  },
  spear: (ctx, c) => {
    limb(ctx, 8, 15.2, 8, 3, WOOD_LIGHT, 1.1, 0.5);
    metalPoly(ctx, [8, 0.2, 9.8, 3.4, 8, 4.6, 6.2, 3.4], c);
    lin(ctx, 8, 0.9, 8, 4, shade(c, 0.65), 0.35);
    lin(ctx, 6.6, 3.8, 9.4, 3.8, '#c04040', 0.7);
  },
  club: (ctx) => {
    ctx.beginPath();
    ctx.moveTo(7.2, 15);
    ctx.lineTo(8.8, 15);
    ctx.lineTo(10.4, 5);
    ctx.quadraticCurveTo(10.6, 0.8, 8, 0.8);
    ctx.quadraticCurveTo(5.4, 0.8, 5.6, 5);
    ctx.closePath();
    ctx.fillStyle = WOOD;
    ctx.fill();
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    lin(ctx, 6.6, 3, 6.8, 11, WOOD_LIGHT, 0.5);
    dot(ctx, 9.4, 4, 0.5, '#6a4020');
    dot(ctx, 7, 2.6, 0.45, '#6a4020');
  },
  bow: (ctx, c) => {
    ctx.beginPath();
    ctx.moveTo(5.2, 0.8);
    ctx.quadraticCurveTo(14.2, 8, 5.2, 15.2);
    ctx.lineWidth = 1.9;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = c;
    ctx.stroke();
    lin(ctx, 5.2, 0.8, 5.2, 15.2, 'rgba(240,240,240,0.95)', 0.3);
    lin(ctx, 5.2, 8, 11.5, 8, '#c8a868', 0.45);
    poly(ctx, [11.5, 8, 10.3, 7.2, 10.3, 8.8], '#c0c4c8', 0.3);
  },
};

const tilted = (name: string): IconFn => (ctx, c) => {
  ctx.save();
  ctx.translate(8, 8);
  ctx.rotate(0.62);
  ctx.scale(0.92, 0.92);
  ctx.translate(-8, -8.2);
  UPRIGHT[name](ctx, c);
  ctx.restore();
};

const ICONS: Record<string, IconFn> = {
  log: (ctx) => {
    for (const [y, o] of [[4.2, 0], [9.6, 0.8]] as const) {
      rbox(ctx, 2.4 + o, y, 10.6, 4.4, 2, WOOD, 0.7);
      lin(ctx, 4 + o, y + 1.4, 11 + o, y + 1.4, WOOD_LIGHT, 0.35);
      lin(ctx, 4.5 + o, y + 3, 10 + o, y + 3, WOOD_DARK, 0.3);
      ell(ctx, 3.2 + o, y + 2.2, 1.5, 2.2, WOOD_LIGHT, 0.6);
      ctx.beginPath();
      ctx.ellipse(3.2 + o, y + 2.2, 0.6, 1, 0, 0, Math.PI * 2);
      ctx.strokeStyle = WOOD;
      ctx.lineWidth = 0.35;
      ctx.stroke();
    }
  },
  rock: (ctx) => {
    poly(ctx, [2.6, 11.6, 3.4, 6.4, 7, 3.4, 11.4, 4.4, 13.6, 8.6, 12.6, 12.4, 7, 13.4], '#8e939c', 0.8, true);
    poly(ctx, [3.4, 6.4, 7, 3.4, 8.6, 6.4, 5.4, 8.8], '#b8bcc4', 0, false);
    lin(ctx, 8.6, 6.4, 11.4, 4.4, '#6a6e78', 0.4);
    lin(ctx, 8.2, 7, 10.6, 12.6, '#6a6e78', 0.35);
  },
  ore: (ctx) => {
    ICONS.rock(ctx, '');
    for (const [x, y, r] of [[6.4, 8.8, 1.2], [10, 7.2, 0.9], [9.4, 10.8, 1]]) {
      dot(ctx, x, y, r, '#e08a3a');
      dot(ctx, x - 0.3, y - 0.3, r * 0.4, '#ffd29a');
    }
  },
  coal: (ctx) => {
    poly(ctx, [3, 11.4, 3.8, 6.6, 7.4, 4, 11.6, 5, 13.4, 9, 11.8, 12.6, 6.6, 13.2], '#34303a', 0.8, true);
    poly(ctx, [4.6, 6.8, 7.4, 4.6, 8.4, 7, 5.8, 8.6], '#6a6474', 0, false);
    dot(ctx, 10.4, 9.6, 0.7, '#8a8494');
  },
  charcoal: (ctx) => {
    for (const [x, y, w, h, r] of [[2.6, 8, 5.4, 3.6, -0.2], [7.6, 5.4, 5.6, 3.8, 0.3], [4.4, 11, 6.4, 3, 0.1]]) {
      ctx.save();
      ctx.translate(x + w / 2, y + h / 2);
      ctx.rotate(r);
      rbox(ctx, -w / 2, -h / 2, w, h, 1, '#403840', 0.6);
      lin(ctx, -w / 2 + 1, -h / 4, w / 2 - 1, -h / 4, '#6a6070', 0.3);
      ctx.restore();
    }
    dot(ctx, 11.4, 6.2, 0.5, '#ff9a2e');
  },
  hide: (ctx) => {
    poly(ctx, [2, 4, 5, 3, 8, 4, 11, 3, 14, 5, 13, 8, 14.4, 11, 11, 13, 8, 12, 5, 13.4, 3, 11, 3.6, 8], '#a87444', 0.8, true);
    for (const [x, y] of [[6, 7], [9.4, 9], [8, 5.6]]) dot(ctx, x, y, 0.7, '#7a4e2a');
    lin(ctx, 4, 5, 6, 4.6, '#c89a68', 0.4);
  },
  leather: (ctx) => {
    rbox(ctx, 2.2, 3.6, 11.6, 8.8, 1.4, '#8a5a2c', 0.8);
    lin(ctx, 3.6, 5, 12.4, 5, '#b88050', 0.45);
    lin(ctx, 3.6, 11, 12.4, 11, '#5e3c1a', 0.4);
    for (const x of [4, 8, 12]) dot(ctx, x, 8, 0.4, '#c8a070');
  },
  gem: (ctx) => {
    poly(ctx, [8, 1.8, 13, 5.6, 8, 14.2, 3, 5.6], '#58c8f0', 0.8, true);
    poly(ctx, [3, 5.6, 8, 5.6, 8, 14.2], '#3a98c8', 0, false);
    poly(ctx, [8, 1.8, 13, 5.6, 8, 5.6], '#9ae4ff', 0, false);
    lin(ctx, 3, 5.6, 13, 5.6, '#d8f4ff', 0.4);
    gloss(ctx, 5, 3.4, 2, 1.1, 0.6);
  },
  silk: (ctx) => {
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(3 + i * 0.4, 13);
      ctx.bezierCurveTo(1 + i, 6, 12 + i * 0.6, 3 - i * 0.2, 12.4 - i * 0.3, 13);
      ctx.strokeStyle = i % 2 ? '#e8ecf2' : '#c8d0dc';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(8, 8.4, 4.6, 5, 0, 0, Math.PI * 2);
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 0.35;
    ctx.stroke();
  },
  plank: (ctx) => {
    for (const [y, o] of [[3, 0], [6.6, 1.2], [10.2, 0.4]] as const) {
      rbox(ctx, 2 + o, y, 11.4, 3.2, 0.7, WOOD_LIGHT, 0.65);
      lin(ctx, 3 + o, y + 1.2, 12 + o, y + 1.2, WOOD, 0.3);
      dot(ctx, 3.6 + o, y + 1.6, 0.3, WOOD_DARK);
      dot(ctx, 12 + o, y + 1.6, 0.3, WOOD_DARK);
    }
  },
  brick: (ctx) => {
    for (const [x, y] of [[2, 4], [8.2, 4], [5, 8.4]]) {
      rbox(ctx, x, y, 5.8, 3.8, 0.7, '#c8603e', 0.65);
      gloss(ctx, x + 0.6, y + 0.5, 4.4, 0.8, 0.3);
    }
    rbox(ctx, 2, 8.4, 2.4, 3.8, 0.7, '#b0502e', 0.65);
    rbox(ctx, 11, 8.4, 3, 3.8, 0.7, '#b0502e', 0.65);
  },
  ingot: (ctx, c) => {
    poly(ctx, [3.4, 11.8, 5.2, 6.4, 11.8, 6.4, 13.6, 11.8], c, 0.8, true);
    poly(ctx, [5.2, 6.4, 11.8, 6.4, 11.4, 7.8, 5.6, 7.8], shade(c, 1.45), 0, false);
    gloss(ctx, 6, 8.4, 3.2, 1, 0.45);
    lin(ctx, 3.6, 11.4, 13.4, 11.4, shade(c, 0.6), 0.5);
  },
  flour: (ctx) => {
    ctx.beginPath();
    ctx.moveTo(4.4, 5);
    ctx.quadraticCurveTo(1.6, 10, 4.2, 13.6);
    ctx.lineTo(11.8, 13.6);
    ctx.quadraticCurveTo(14.4, 10, 11.6, 5);
    ctx.closePath();
    ctx.fillStyle = '#ece6d4';
    ctx.fill();
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    rbox(ctx, 5.2, 3.2, 5.6, 2.4, 1, '#d8d0b8', 0.6);
    lin(ctx, 4.6, 5.2, 11.4, 5.2, '#a8a088', 0.5);
    lin(ctx, 4.8, 12, 11.2, 12, '#c8c0a8', 0.5);
    ell(ctx, 8, 9, 2.2, 1.6, '#c8b88a', 0.3, false);
  },
  cloth: (ctx) => {
    rbox(ctx, 2.4, 5, 11.2, 7.4, 1, '#ddd6c0', 0.75);
    rbox(ctx, 2.4, 3.6, 11.2, 2.4, 1, '#f2eddc', 0.75);
    lin(ctx, 3.2, 8, 12.8, 8, '#b8b098', 0.4);
    lin(ctx, 3.2, 10.4, 12.8, 10.4, '#b8b098', 0.4);
  },
  cord: (ctx) => {
    for (const r of [5.2, 3.8, 2.4]) {
      ctx.beginPath();
      ctx.arc(8, 8.4, r, 0, Math.PI * 2);
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 1.7;
      ctx.stroke();
      ctx.strokeStyle = '#d0b070';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    lin(ctx, 8, 6, 12.6, 3.2, '#d0b070', 0.9);
  },
  cotton: (ctx) => {
    limb(ctx, 8, 14.4, 8, 8, GREEN_DARK, 0.9, 0.45);
    for (const [x, y] of [[5.4, 6], [8, 3.8], [10.6, 6], [8, 6.6]]) ell(ctx, x, y, 2.2, 2, '#f6f3ea', 0.6);
    for (const [x, y] of [[5, 9.6], [11, 9.6]]) poly(ctx, [8, 11.4, x, y, 8, 10], GREEN, 0.4);
  },
  flax: (ctx) => {
    limb(ctx, 8, 14.6, 8, 4, GREEN, 0.8, 0.4);
    poly(ctx, [8, 11, 5, 9.2, 8, 10], GREEN_DARK, 0.3);
    poly(ctx, [8, 8, 11.4, 6.6, 8, 7], GREEN_DARK, 0.3);
    for (const [x, y] of [[6, 3.4], [10, 3.4], [8, 2.4], [8, 5]]) {
      dot(ctx, x, y, 1.4, '#6a8ee8');
      dot(ctx, x, y, 0.5, '#e8f0ff');
    }
  },
  herb: (ctx) => {
    limb(ctx, 8, 14.6, 8, 6, GREEN_DARK, 0.7, 0.4);
    for (const [x, y, a] of [[4.6, 5.6, -0.6], [11.4, 5, 0.6], [5, 10, -0.4], [11, 10, 0.4], [8, 2.8, 0]] as const) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ell(ctx, 0, 0, 1.6, 2.8, '#6ad87a', 0.55);
      lin(ctx, 0, -2, 0, 2, '#2f8a44', 0.3);
      ctx.restore();
    }
  },
  bean: (ctx) => {
    for (const [x, y, a] of [[5, 6.4, 0.5], [10, 5.4, -0.4], [9.6, 10.6, 0.8], [5.4, 10.8, -0.6]] as const) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ell(ctx, 0, 0, 2.8, 1.7, '#5a3a24', 0.6);
      lin(ctx, -1.8, 0, 1.8, 0, '#2e1a10', 0.35);
      ctx.restore();
    }
  },
  fish: (ctx) => {
    poly(ctx, [10.4, 8, 14.6, 4.6, 14.6, 11.4], '#6a8aa8', 0.7, true);
    ell(ctx, 6.8, 8, 5, 3.2, '#7a9ab8', 0.75);
    ctx.beginPath();
    ctx.ellipse(6.8, 9.2, 4.2, 1.7, 0, 0, Math.PI);
    ctx.fillStyle = '#d8e4ee';
    ctx.fill();
    dot(ctx, 3.6, 7.4, 0.8, '#fff');
    dot(ctx, 3.5, 7.4, 0.4, OUT);
    lin(ctx, 5, 6, 5, 10, '#5a7a98', 0.35);
    lin(ctx, 8, 5.6, 8.6, 5.2, '#5a7a98', 0.5);
  },
  grillfish: (ctx) => {
    poly(ctx, [10.4, 8, 14.6, 4.6, 14.6, 11.4], '#b8803c', 0.7, true);
    ell(ctx, 6.8, 8, 5, 3.2, '#c8904c', 0.75);
    for (const x of [4.6, 6.8, 9]) lin(ctx, x, 5.6, x, 10.4, '#6a3e18', 0.5);
    dot(ctx, 3.6, 7.4, 0.7, '#fff');
    dot(ctx, 3.5, 7.4, 0.35, OUT);
    lin(ctx, 3, 12.6, 13, 12.6, '#555', 0.5);
  },
  carrot: (ctx) => {
    for (const [x, a] of [[6.6, -0.5], [8, 0], [9.4, 0.5]] as const) {
      ctx.save();
      ctx.translate(8, 5);
      ctx.rotate(a);
      ell(ctx, x - 8, -1.6, 0.9, 2.4, GREEN, 0.45);
      ctx.restore();
    }
    poly(ctx, [4.8, 5, 11.2, 5, 8.4, 14.6], '#ee8a2c', 0.8, true);
    for (const y of [7, 9.2, 11.4]) lin(ctx, 6.4 + (y - 7) * 0.3, y, 9.6 - (y - 7) * 0.3, y, '#c86a18', 0.35);
    gloss(ctx, 6.2, 5.6, 1.1, 3, 0.35);
  },
  potato: (ctx) => {
    ell(ctx, 8, 8.8, 5.6, 4.2, '#b08040', 0.8);
    for (const [x, y] of [[5.6, 8], [9.4, 7.4], [8, 10.6], [11, 9.8]]) dot(ctx, x, y, 0.45, '#6a4a24');
    gloss(ctx, 4.6, 5.8, 3, 1.1, 0.35);
  },
  roast: (ctx) => {
    ell(ctx, 8, 9.2, 5.6, 4.2, '#c88a3c', 0.8);
    for (const [x, y] of [[5.6, 8.4], [9.6, 8], [8, 10.8]]) dot(ctx, x, y, 0.55, '#7a4a22');
    gloss(ctx, 4.6, 6.4, 3, 1.1, 0.4);
    for (const [x, y] of [[6, 3.4], [9.4, 2.6]]) {
      ctx.beginPath();
      ctx.moveTo(x, y + 2);
      ctx.quadraticCurveTo(x + 1.2, y + 1, x, y);
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
  },
  wheat: (ctx) => {
    for (const [x, a] of [[5.6, -0.25], [8, 0], [10.4, 0.25]] as const) {
      ctx.save();
      ctx.translate(x, 14.4);
      ctx.rotate(a);
      limb(ctx, 0, 0, 0, -9, '#c8a848', 0.5, 0.3);
      for (let k = 0; k < 4; k++) {
        ell(ctx, -0.9, -9.6 + k * 1.4, 0.8, 1.1, '#e0c050', 0.35, false);
        ell(ctx, 0.9, -9 + k * 1.4, 0.8, 1.1, '#e0c050', 0.35, false);
      }
      ell(ctx, 0, -11.6, 0.8, 1.2, '#e0c050', 0.35, false);
      ctx.restore();
    }
    lin(ctx, 5.4, 11.6, 10.6, 11.6, '#a05a2a', 0.8);
  },
  corn: (ctx) => {
    poly(ctx, [8, 14, 3.6, 6, 5.6, 2.6, 8, 8], '#58a850', 0.6, true);
    poly(ctx, [8, 14, 12.4, 6, 10.4, 2.6, 8, 8], '#4a9840', 0.6, true);
    ell(ctx, 8, 7.4, 2.8, 5.6, '#f0d24a', 0.8);
    for (const y of [4.6, 6.4, 8.2, 10]) for (const x of [7, 9]) dot(ctx, x, y, 0.55, '#ffe680');
    gloss(ctx, 6.4, 3.4, 1, 3.6, 0.35);
  },
  roastcorn: (ctx) => {
    poly(ctx, [8, 14, 3.6, 6, 5.6, 2.6, 8, 8], '#8a8a48', 0.6, true);
    poly(ctx, [8, 14, 12.4, 6, 10.4, 2.6, 8, 8], '#7a7a3c', 0.6, true);
    ell(ctx, 8, 7.4, 2.8, 5.6, '#d89a30', 0.8);
    for (const y of [4.6, 6.4, 8.2, 10]) for (const x of [7, 9]) dot(ctx, x, y, 0.55, '#8a5a18');
  },
  tomato: (ctx) => {
    ell(ctx, 8, 9, 5.4, 4.8, '#dc3e2c', 0.8);
    gloss(ctx, 4.8, 5.8, 3, 1.4, 0.45);
    for (const a of [0, 1.26, 2.5, 3.8, 5]) {
      ctx.save();
      ctx.translate(8, 4.6);
      ctx.rotate(a);
      ell(ctx, 0, -1.2, 0.8, 1.6, GREEN, 0.4);
      ctx.restore();
    }
  },
  pumpkin: (ctx) => {
    ell(ctx, 5.4, 9.4, 3.4, 4.6, '#e8802a', 0.75);
    ell(ctx, 10.6, 9.4, 3.4, 4.6, '#e8802a', 0.75);
    ell(ctx, 8, 9.4, 3.2, 5, '#f0983a', 0.75);
    lin(ctx, 8, 5.4, 8, 13.6, '#b8601a', 0.35);
    limb(ctx, 8, 5, 8.6, 2.6, '#4a8a3a', 1.2, 0.4);
    gloss(ctx, 6.6, 6.4, 1.2, 3, 0.35);
  },
  manapotion: (ctx) => {
    rbox(ctx, 6.4, 1.8, 3.2, 3, 0.7, '#c9a35a', 0.6);
    ctx.beginPath();
    ctx.moveTo(6.6, 4.6);
    ctx.bezierCurveTo(1.6, 7.6, 2.6, 14.6, 8, 14.6);
    ctx.bezierCurveTo(13.4, 14.6, 14.4, 7.6, 9.4, 4.6);
    ctx.closePath();
    ctx.fillStyle = '#5a78ff';
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ell(ctx, 8, 10, 3.6, 2.6, '#9ab4ff', 0.3, false);
    for (const [x, y] of [[6.6, 8.6], [9.4, 11], [8, 12.6]]) dot(ctx, x, y, 0.5, '#e0ecff');
    gloss(ctx, 4.6, 8, 1.2, 4, 0.5);
  },
  bread: (ctx) => {
    ctx.beginPath();
    ctx.moveTo(2.6, 11.4);
    ctx.bezierCurveTo(1.4, 6, 14.6, 6, 13.4, 11.4);
    ctx.closePath();
    ctx.fillStyle = '#d09a48';
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    for (const x of [5.2, 8, 10.8]) lin(ctx, x - 0.5, 7.6, x + 0.3, 9.6, '#8a5a22', 0.55);
    gloss(ctx, 4.4, 6.4, 4, 1, 0.4);
  },
  stew: (ctx) => {
    ctx.beginPath();
    ctx.moveTo(2.4, 8);
    ctx.quadraticCurveTo(8, 17, 13.6, 8);
    ctx.closePath();
    ctx.fillStyle = '#6a6a74';
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ell(ctx, 8, 8, 5.6, 1.9, '#a85a2a', 0.7);
    for (const [x, y, c] of [[6, 8, '#7a9a3a'], [9.4, 7.8, '#e8802a'], [8, 8.4, '#d8b070']] as const) dot(ctx, x, y, 0.8, c);
    for (const [x, y] of [[6, 4.4], [9.6, 3.4]]) {
      ctx.beginPath();
      ctx.moveTo(x, y + 2.6);
      ctx.quadraticCurveTo(x + 1.4, y + 1.2, x, y);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
  },
  soup: (ctx) => {
    ctx.beginPath();
    ctx.moveTo(2.4, 8);
    ctx.quadraticCurveTo(8, 17, 13.6, 8);
    ctx.closePath();
    ctx.fillStyle = '#c8c0b0';
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ell(ctx, 8, 8, 5.6, 1.9, '#f0983a', 0.7);
    gloss(ctx, 5, 7.6, 3, 0.6, 0.5);
    for (const [x, y] of [[6, 4.4], [9.6, 3.4]]) {
      ctx.beginPath();
      ctx.moveTo(x, y + 2.6);
      ctx.quadraticCurveTo(x + 1.4, y + 1.2, x, y);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
  },
  pie: (ctx) => {
    ell(ctx, 8, 10, 6.4, 3.4, '#d8a050', 0.8);
    ell(ctx, 8, 8.6, 5.8, 3.2, '#e8b868', 0.75);
    ell(ctx, 8, 8.4, 3.4, 1.8, '#e8802a', 0.5);
    for (const a of [0, 1, 2, 3, 4, 5]) lin(ctx, 8 + Math.cos(a * 1.05) * 3.4, 8.4 + Math.sin(a * 1.05) * 1.8, 8 + Math.cos(a * 1.05) * 5.4, 8.6 + Math.sin(a * 1.05) * 3, '#a87030', 0.4);
    gloss(ctx, 4.4, 6.2, 3, 0.8, 0.4);
  },
  meat: (ctx) => {
    ctx.beginPath();
    ctx.moveTo(3, 9);
    ctx.bezierCurveTo(2, 4, 9, 2.4, 12, 5.4);
    ctx.bezierCurveTo(14.4, 8, 11.4, 13.4, 7, 13.2);
    ctx.bezierCurveTo(4.6, 13, 3.4, 11.4, 3, 9);
    ctx.closePath();
    ctx.fillStyle = '#c8485a';
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ell(ctx, 8, 8, 2.4, 1.8, '#f0a0a8', 0.4, false);
    lin(ctx, 6, 6, 9, 5.4, '#a02a40', 0.5);
    rbox(ctx, 11.4, 9.4, 3.4, 1.6, 0.7, '#f4efe0', 0.6);
    dot(ctx, 15, 9.7, 1, '#f4efe0');
    dot(ctx, 15, 10.8, 1, '#f4efe0');
  },
  steak: (ctx) => {
    ctx.beginPath();
    ctx.moveTo(2.6, 9);
    ctx.bezierCurveTo(1.6, 4, 9, 2.4, 12.6, 5.6);
    ctx.bezierCurveTo(15, 8.4, 12, 13.6, 7, 13.4);
    ctx.bezierCurveTo(4.4, 13.2, 3, 11.4, 2.6, 9);
    ctx.closePath();
    ctx.fillStyle = '#8a4a28';
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    for (const x of [5, 7.6, 10]) lin(ctx, x, 5.6, x + 1.4, 11, '#4a2412', 0.55);
    ell(ctx, 7.6, 7.4, 1.8, 1, '#b8703c', 0.3, false);
    gloss(ctx, 4.6, 5.2, 4, 0.8, 0.35);
  },
  jerky: (ctx) => {
    for (const [x, y, a] of [[8, 5.2, 0.2], [8, 9, -0.15], [8, 12.4, 0.1]] as const) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      rbox(ctx, -5.6, -1.4, 11.2, 2.8, 1.2, '#7a3a24', 0.7);
      lin(ctx, -4, -0.2, 4, -0.2, '#a85a3c', 0.4);
      ctx.restore();
    }
    lin(ctx, 2.4, 2, 2.4, 14.6, '#7a5128', 0.8);
  },
  kebab: (ctx) => {
    lin(ctx, 1.6, 13.4, 14.4, 2.6, '#c9a35a', 0.9);
    for (const [x, y, c] of [[4.6, 11, '#8a4a28'], [7.2, 8.8, '#d8d0a0'], [9.6, 6.8, '#8a4a28'], [12, 4.8, '#e0603a']] as const) {
      ell(ctx, x, y, 1.9, 1.7, c, 0.6);
    }
  },
  berry: (ctx) => {
    limb(ctx, 8, 3.4, 8, 6, '#3a8a44', 0.8, 0.4);
    ell(ctx, 10.6, 4.4, 2.2, 1, '#4f9a4a', 0.5);
    for (const [x, y] of [[5.4, 9], [10.4, 9], [8, 12], [8, 8.4]] as const) {
      ell(ctx, x, y, 2.6, 2.6, '#b02a4a', 0.7);
      dot(ctx, x - 0.8, y - 0.8, 0.55, '#ff9aa8');
    }
  },
  onion: (ctx) => {
    for (const a of [-0.5, 0, 0.5]) limb(ctx, 8, 7, 8 + Math.sin(a) * 3.4, 1.4, '#6ac060', 0.9, 0.4);
    ell(ctx, 8, 10, 4.4, 4, '#e8d8a8', 0.8);
    lin(ctx, 8, 6.4, 8, 14, '#c8b078', 0.4);
    lin(ctx, 5.8, 7.4, 6.4, 13, '#c8b078', 0.35);
    lin(ctx, 10.2, 7.4, 9.6, 13, '#c8b078', 0.35);
  },
  melon: (ctx) => {
    ell(ctx, 8, 9, 6, 5, '#5aa850', 0.8);
    for (const x of [4.6, 6.4, 8, 9.6, 11.4]) lin(ctx, x, 5, x, 13, '#2f7a3a', 0.4);
    limb(ctx, 8, 4.6, 9.4, 2.6, '#6a8a2a', 0.8, 0.4);
    gloss(ctx, 4.6, 6.2, 3, 1, 0.4);
  },
  tea: (ctx) => {
    rbox(ctx, 3.2, 6.4, 7.6, 6.4, 1.6, '#d8c8a0', 0.8);
    ell(ctx, 7, 6.8, 3.4, 1, '#7ac060', 0.5, false);
    ctx.beginPath();
    ctx.arc(11.2, 9.2, 2, -1.2, 1.2);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = '#d8c8a0';
    ctx.stroke();
    ell(ctx, 12.4, 4, 1.2, 0.7, '#5aa850', 0.4);
    ell(ctx, 4, 4.4, 1.2, 0.7, '#5aa850', 0.4);
  },
  bag: (ctx, c) => {
    ctx.beginPath();
    ctx.moveTo(4.4, 5.6);
    ctx.bezierCurveTo(1.6, 8, 2, 14.4, 8, 14.4);
    ctx.bezierCurveTo(14, 14.4, 14.4, 8, 11.6, 5.6);
    ctx.closePath();
    ctx.fillStyle = c;
    ctx.fill();
    ctx.lineWidth = 0.85;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    poly(ctx, [4.2, 5.6, 11.8, 5.6, 10.8, 3.4, 5.2, 3.4], shade(c, 0.78), 0.7, true);
    lin(ctx, 5, 5.2, 11, 5.2, '#e8c870', 0.6);
    dot(ctx, 8, 9.6, 1, '#e8c870');
    lin(ctx, 4.4, 3.4, 5.6, 1.6, '#c9a35a', 0.8);
    lin(ctx, 11.6, 3.4, 10.4, 1.6, '#c9a35a', 0.8);
    gloss(ctx, 4.6, 8, 1.4, 4, 0.35);
  },
  backpack: (ctx, c) => {
    rbox(ctx, 3, 3.6, 10, 11, 2.6, c, 0.85);
    rbox(ctx, 3.4, 3.8, 9.2, 4.6, 2.2, shade(c, 0.78), 0.7);
    rbox(ctx, 5, 9.6, 6, 4, 1.2, shade(c, 1.15), 0.6);
    lin(ctx, 5.4, 9.8, 10.6, 9.8, '#e8c870', 0.5);
    rbox(ctx, 7.2, 7.2, 1.6, 2.2, 0.4, '#e8c870', 0.5);
    ctx.beginPath();
    ctx.arc(8, 3.6, 2.2, Math.PI, 0);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = shade(c, 0.9);
    ctx.stroke();
    gloss(ctx, 4.2, 5, 1.2, 6, 0.3);
  },
  coffee: (ctx) => {
    rbox(ctx, 3.4, 6, 7.4, 7, 1.6, '#eee6d6', 0.8);
    ell(ctx, 7.1, 6.4, 3.4, 1, '#4a2a18', 0.5, false);
    ctx.beginPath();
    ctx.arc(11.2, 9, 2, -1.2, 1.2);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = '#eee6d6';
    ctx.stroke();
    for (const [x, y] of [[5.6, 2.6], [8.6, 1.8]]) {
      ctx.beginPath();
      ctx.moveTo(x, y + 2.6);
      ctx.quadraticCurveTo(x + 1.4, y + 1.2, x, y);
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
  },
  beer: (ctx) => {
    rbox(ctx, 3.4, 3.6, 7.2, 10, 1.4, '#eab030', 0.8);
    gloss(ctx, 4.2, 5.4, 1.1, 6.6, 0.45);
    ell(ctx, 5.2, 3.4, 2, 1.4, '#fff', 0.6, false);
    ell(ctx, 8.4, 3.2, 2, 1.3, '#fff', 0.6, false);
    ctx.beginPath();
    ctx.arc(10.8, 8.4, 2.6, -1.1, 1.1);
    ctx.lineWidth = 1.9;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#c8c0b0';
    ctx.stroke();
  },
  bandage: (ctx) => {
    ell(ctx, 8, 8.4, 5.4, 5, '#f4efe2', 0.8);
    ell(ctx, 8, 8.4, 2, 1.8, OUT, 0.3, false);
    rbox(ctx, 7, 4, 2, 8.8, 0.5, '#d83a2e', 0, false);
    rbox(ctx, 3.6, 7.4, 8.8, 2, 0.5, '#d83a2e', 0, false);
  },
  medicine: (ctx) => {
    rbox(ctx, 4.6, 6, 6.8, 8, 2, '#58c878', 0.8);
    gloss(ctx, 5.4, 7, 1.1, 5, 0.5);
    rbox(ctx, 6.2, 3.4, 3.6, 3, 0.8, '#c8a060', 0.7);
    rbox(ctx, 5.6, 2.4, 4.8, 1.4, 0.6, '#9a7a40', 0.6);
    rbox(ctx, 6.4, 8.4, 3.2, 3, 0.4, '#f4efe2', 0.4, false);
    lin(ctx, 8, 8.8, 8, 10.8, '#d83a2e', 0.6);
    lin(ctx, 7, 9.8, 9, 9.8, '#d83a2e', 0.6);
  },
  arrow: (ctx) => {
    for (const o of [0, 2.6]) {
      lin(ctx, 3 + o, 13, 11 + o, 3.4, OUT, 1.5);
      lin(ctx, 3 + o, 13, 11 + o, 3.4, '#c9a060', 0.8);
      poly(ctx, [11.6 + o, 2.4, 10.2 + o, 4.6, 12.4 + o, 4.2], '#c0c4c8', 0.4, true);
      poly(ctx, [3 + o, 13, 1.6 + o, 12.2, 3.4 + o, 11.6], '#d84040', 0.35);
      poly(ctx, [4.2 + o, 11.6, 3.6 + o, 9.8, 5.6 + o, 10.4], '#d84040', 0.35);
    }
  },
  cap: (ctx, c) => {
    ctx.beginPath();
    ctx.moveTo(2.4, 11);
    ctx.bezierCurveTo(2.2, 4, 13.8, 4, 13.6, 11);
    ctx.closePath();
    ctx.fillStyle = c;
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    rbox(ctx, 1.6, 10.2, 12.8, 2.2, 1, shade(c, 0.75), 0.7);
    gloss(ctx, 4.4, 5.4, 4, 1.1, 0.35);
  },
  helmet: (ctx, c) => {
    ctx.beginPath();
    ctx.moveTo(2.6, 12);
    ctx.bezierCurveTo(2, 1.6, 14, 1.6, 13.4, 12);
    ctx.closePath();
    ctx.fillStyle = c;
    ctx.fill();
    ctx.lineWidth = 0.85;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ctx.fillStyle = shade(c, 1.35);
    ctx.beginPath();
    ctx.moveTo(4, 8);
    ctx.bezierCurveTo(4, 3.4, 8, 2.6, 8, 3);
    ctx.bezierCurveTo(6, 4, 5.4, 6, 5.8, 8.6);
    ctx.fill();
    rbox(ctx, 2.2, 11.2, 11.6, 2, 0.8, shade(c, 0.8), 0.7);
    rbox(ctx, 7, 6.4, 2, 6, 0.6, shade(c, 0.85), 0.6);
    poly(ctx, [8, 0.6, 9.2, 3.2, 6.8, 3.2], '#d84040', 0.45);
  },
  armor: (ctx, c) => {
    ctx.beginPath();
    ctx.moveTo(3, 4);
    ctx.lineTo(5.6, 2.8);
    ctx.quadraticCurveTo(8, 4.6, 10.4, 2.8);
    ctx.lineTo(13, 4);
    ctx.lineTo(12.2, 8.4);
    ctx.lineTo(11.4, 14);
    ctx.lineTo(4.6, 14);
    ctx.lineTo(3.8, 8.4);
    ctx.closePath();
    ctx.fillStyle = lgrad2(ctx, c);
    ctx.fill();
    ctx.lineWidth = 0.85;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ell(ctx, 3.6, 4.2, 2, 1.8, shade(c, 1.1), 0.6);
    ell(ctx, 12.4, 4.2, 2, 1.8, shade(c, 1.1), 0.6);
    lin(ctx, 8, 4.8, 8, 13.6, shade(c, 0.6), 0.45);
    rbox(ctx, 4.4, 9.4, 7.2, 1.3, 0.5, '#7a4a28', 0.5);
    dot(ctx, 8, 10, 0.55, '#d8b050');
    gloss(ctx, 4.6, 4.8, 2, 3.6, 0.35);
  },
  shield: (ctx, c) => {
    ctx.beginPath();
    ctx.moveTo(8, 1.6);
    ctx.quadraticCurveTo(13.6, 2.4, 13.4, 5.6);
    ctx.quadraticCurveTo(13.2, 11.6, 8, 15);
    ctx.quadraticCurveTo(2.8, 11.6, 2.6, 5.6);
    ctx.quadraticCurveTo(2.4, 2.4, 8, 1.6);
    ctx.fillStyle = lgrad2(ctx, c);
    ctx.fill();
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    lin(ctx, 8, 2.4, 8, 14, shade(c, 0.6), 0.5);
    lin(ctx, 3.4, 7, 12.6, 7, shade(c, 0.6), 0.5);
    dot(ctx, 8, 7, 1.6, '#d8b050');
    dot(ctx, 7.6, 6.6, 0.55, '#fff2b0');
    gloss(ctx, 3.8, 3, 2, 5, 0.3);
  },
  tunic: (ctx, c) => {
    ctx.beginPath();
    ctx.moveTo(5.4, 2.6);
    ctx.quadraticCurveTo(8, 4.4, 10.6, 2.6);
    ctx.lineTo(14.6, 5.4);
    ctx.lineTo(13, 8);
    ctx.lineTo(11.6, 7);
    ctx.lineTo(11.6, 14);
    ctx.lineTo(4.4, 14);
    ctx.lineTo(4.4, 7);
    ctx.lineTo(3, 8);
    ctx.lineTo(1.4, 5.4);
    ctx.closePath();
    ctx.fillStyle = lgrad2(ctx, c);
    ctx.fill();
    ctx.lineWidth = 0.85;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(6.2, 2.7);
    ctx.quadraticCurveTo(8, 4.8, 9.8, 2.7);
    ctx.strokeStyle = shade(c, 0.6);
    ctx.lineWidth = 0.6;
    ctx.stroke();
    lin(ctx, 4.6, 11.6, 11.4, 11.6, shade(c, 0.78), 0.5);
  },
  coat: (ctx, c) => {
    ICONS.tunic(ctx, c);
    lin(ctx, 8, 4, 8, 14, OUT, 0.8);
    poly(ctx, [5.4, 2.6, 8, 6.4, 6.4, 7], '#e8e0c8', 0.5);
    poly(ctx, [10.6, 2.6, 8, 6.4, 9.6, 7], '#e8e0c8', 0.5);
    for (const y of [8.4, 11]) dot(ctx, 9.2, y, 0.55, '#d8b050');
  },
  fine: (ctx, c) => {
    ICONS.tunic(ctx, c);
    lin(ctx, 4.4, 9.4, 11.6, 9.4, '#e8c060', 0.8);
    dot(ctx, 8, 5.6, 0.7, '#e8c060');
    for (const [x, y] of [[6, 11.6], [10, 12], [7.6, 7.2]]) dot(ctx, x, y, 0.35, '#fff2b0');
  },
  hat: (ctx, c) => {
    poly(ctx, [8, 1.6, 12.6, 12, 3.4, 12], c, 0.85, true);
    rbox(ctx, 2.6, 11, 10.8, 2.4, 1.1, shade(c, 0.78), 0.7);
    dot(ctx, 8, 1.6, 1.2, '#f4f1e6');
    lin(ctx, 5.4, 8.6, 10.6, 8.6, shade(c, 1.3), 0.4);
  },
};

function lgrad2(ctx: Ctx, c: string): CanvasGradient {
  const g = ctx.createLinearGradient(0, 2, 0, 14);
  g.addColorStop(0, shade(c, 1.3));
  g.addColorStop(1, shade(c, 0.78));
  return g;
}

for (const k of Object.keys(UPRIGHT)) ICONS[k] = tilted(k);

/** Ícone do item em cache (16×16 unidades). */
export function itemSprite(type: ItemType): HTMLCanvasElement {
  const def = ITEMS[type];
  const key = `item:${type}`;
  return cached(key, 16, 16, (ctx) => {
    const draw = ICONS[def?.icon ?? 'rock'] ?? ICONS.rock;
    draw(ctx, def?.color ?? '#9aa0a8');
  });
}

/** Ferramenta/arma na mão (em pé, cabo embaixo). */
export function heldSprite(icon: string, color: string): HTMLCanvasElement {
  return cached(`held:${icon}:${color}`, 16, 16, (ctx) => (UPRIGHT[icon] ?? UPRIGHT.club)(ctx, color));
}

export const hasHeld = (icon: string): boolean => icon in UPRIGHT;

export { makeCanvas, SS };

import { OUT, cached, dot, ell, lgrad, lin, poly, shade, type Ctx } from './kit';

/** Árvores têm 20 × 30 unidades; a base do tronco fica em (10, 28). */
export const TREE_W = 20;
export const TREE_H = 30;
export const TREE_BASE_X = 10;
export const TREE_BASE_Y = 28;

type Part = (ctx: Ctx) => void;

function trunk(ctx: Ctx, color: string, w = 2.8, top = 20): void {
  ctx.beginPath();
  ctx.moveTo(10 - w, 28.4);
  ctx.quadraticCurveTo(10 - w * 0.55, 26, 10 - w * 0.5, top);
  ctx.lineTo(10 + w * 0.5, top);
  ctx.quadraticCurveTo(10 + w * 0.55, 26, 10 + w, 28.4);
  ctx.closePath();
  ctx.fillStyle = lgrad(ctx, 10 - w, 0, 10 + w, 0, shade(color, 1.2), shade(color, 0.72));
  ctx.fill();
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = OUT;
  ctx.stroke();
}

const PARTS: Record<number, { trunk: Part; canopy: Part }> = {
  // Pinheiro: três camadas de folhas
  1: {
    trunk: (ctx) => {
      trunk(ctx, '#7a5128', 2.2, 20);
      lin(ctx, 9.4, 21, 9.4, 27, 'rgba(255,255,255,0.18)', 0.4);
    },
    canopy: (ctx) => {
      const layers: Array<[number, number, number, string]> = [
        [14.6, 8.2, 22, '#2f7a3c'],
        [10, 6.8, 18, '#3a8f48'],
        [5.4, 5.2, 13, '#49a656'],
      ];
      for (const [y, hw, base, c] of layers) {
        ctx.beginPath();
        ctx.moveTo(10, y - 6.6);
        ctx.quadraticCurveTo(10 + hw * 0.5, y + 1, 10 + hw, base - 6.6 + 3);
        ctx.quadraticCurveTo(10 + hw * 0.4, base - 6.6 + 4.6, 10, base - 6.6 + 3.4);
        ctx.quadraticCurveTo(10 - hw * 0.4, base - 6.6 + 4.6, 10 - hw, base - 6.6 + 3);
        ctx.quadraticCurveTo(10 - hw * 0.5, y + 1, 10, y - 6.6);
        ctx.closePath();
        ctx.fillStyle = lgrad(ctx, 0, y - 6, 0, base - 3, shade(c, 1.25), shade(c, 0.75));
        ctx.fill();
        ctx.lineWidth = 0.85;
        ctx.strokeStyle = OUT;
        ctx.stroke();
        poly(ctx, [10, y - 5.6, 10 - hw * 0.55, y + 3, 10 - hw * 0.1, y + 1], 'rgba(255,255,255,0.14)', 0, false);
        lin(ctx, 10 - hw * 0.6, base - 3.2, 10 + hw * 0.7, base - 3.2, 'rgba(0,0,0,0.18)', 0.6);
      }
    },
  },
  // Carvalho: copa redonda em tufos
  2: {
    trunk: (ctx) => {
      trunk(ctx, '#7a5430', 3.2, 17);
      lin(ctx, 10, 20, 6.6, 15.4, OUT, 1.8);
      lin(ctx, 10, 20, 6.6, 15.4, '#7a5430', 0.9);
      lin(ctx, 10, 19, 13.6, 14.6, OUT, 1.8);
      lin(ctx, 10, 19, 13.6, 14.6, '#7a5430', 0.9);
      lin(ctx, 9, 21, 9, 27, 'rgba(255,255,255,0.15)', 0.4);
    },
    canopy: (ctx) => {
      const blobs: Array<[number, number, number, string]> = [
        [10, 9.4, 7.4, '#3f8a3e'],
        [5.2, 12.4, 5, '#3a8038'],
        [14.8, 12.4, 5, '#3a8038'],
        [6.8, 5.8, 4.6, '#4a9a48'],
        [13.2, 5.8, 4.6, '#4a9a48'],
        [10, 14.4, 4.6, '#357a35'],
      ];
      for (const [x, y, r] of blobs) {
        ctx.beginPath();
        ctx.arc(x, y, r + 0.7, 0, Math.PI * 2);
        ctx.fillStyle = OUT;
        ctx.fill();
      }
      for (const [x, y, r, c] of blobs) {
        const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
        g.addColorStop(0, shade(c, 1.45));
        g.addColorStop(1, shade(c, 0.78));
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = g;
        ctx.fill();
      }
      for (const [x, y] of [[7, 8], [12.4, 6.8], [9.4, 12.4], [14.6, 11]]) dot(ctx, x, y, 0.6, 'rgba(255,255,255,0.22)');
    },
  },
  // Bétula: tronco claro e copa leve
  3: {
    trunk: (ctx) => {
      trunk(ctx, '#e8e4d8', 1.8, 15);
      for (const y of [18, 21, 24, 26.4]) lin(ctx, 9.2, y, 10.8, y + 0.3, '#3a3a3a', 0.6);
      for (const [x, y] of [[10.4, 19.6], [9.4, 22.6]]) dot(ctx, x, y, 0.35, '#3a3a3a');
    },
    canopy: (ctx) => {
      const blobs: Array<[number, number, number, number, string]> = [
        [10, 8, 5.4, 6.4, '#8ac85a'],
        [6.2, 11, 3.6, 4.4, '#7ab84e'],
        [13.8, 11, 3.6, 4.4, '#7ab84e'],
        [10, 13, 4, 3.4, '#6aa840'],
      ];
      for (const [x, y, rx, ry] of blobs) {
        ctx.beginPath();
        ctx.ellipse(x, y, rx + 0.7, ry + 0.7, 0, 0, Math.PI * 2);
        ctx.fillStyle = OUT;
        ctx.fill();
      }
      for (const [x, y, rx, ry, c] of blobs) ell(ctx, x, y, rx, ry, c, 0, true);
      for (const [x, y] of [[8, 6], [12, 9], [7, 11]]) dot(ctx, x, y, 0.7, 'rgba(255,255,230,0.35)');
    },
  },
};

export interface TreeSprites {
  trunk: HTMLCanvasElement;
  canopy: HTMLCanvasElement;
}

export function treeSprites(variant: number): TreeSprites {
  const v = PARTS[variant] ? variant : 1;
  return {
    trunk: cached(`tree:${v}:trunk`, TREE_W, TREE_H, PARTS[v].trunk),
    canopy: cached(`tree:${v}:canopy`, TREE_W, TREE_H, PARTS[v].canopy),
  };
}

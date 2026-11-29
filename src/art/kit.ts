/** Kit de desenho vetorial: formas com contorno, gradientes e cache em alta resolução. */

export const TILE = 16;
/** Supersampling dos sprites em cache (pixels por unidade do mapa). */
export const SS = 4;
export const OUT = '#2b2030';

export type Ctx = CanvasRenderingContext2D;

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  return c;
}

const caches = new Map<string, HTMLCanvasElement>();

/** Sprite em cache: `draw` desenha em unidades do mapa (w × h); o canvas tem SS× mais pixels. */
export function cached(key: string, w: number, h: number, draw: (ctx: Ctx) => void): HTMLCanvasElement {
  let c = caches.get(key);
  if (!c) {
    c = makeCanvas(w * SS, h * SS);
    const ctx = c.getContext('2d')!;
    ctx.scale(SS, SS);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    draw(ctx);
    caches.set(key, c);
  }
  return c;
}

/** Desenha um sprite em cache nas unidades do mapa. */
export function blit(ctx: Ctx, spr: HTMLCanvasElement, x: number, y: number, w?: number, h?: number): void {
  ctx.drawImage(spr, x, y, w ?? spr.width / SS, h ?? spr.height / SS);
}

// ------------------------------------------------------------------ cores

function parse(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

/** Clareia (f > 1) ou escurece (f < 1). */
export function shade(hex: string, f: number): string {
  const [r, g, b] = parse(hex);
  return f >= 1 ? toHex(r + (255 - r) * (f - 1), g + (255 - g) * (f - 1), b + (255 - b) * (f - 1)) : toHex(r * f, g * f, b * f);
}

export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = parse(a);
  const [r2, g2, b2] = parse(b);
  return toHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

export function lgrad(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, c0: string, c1: string): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, c0);
  g.addColorStop(1, c1);
  return g;
}

// ------------------------------------------------------------------ formas

const stroke = (ctx: Ctx, lw: number, color = OUT) => {
  if (lw <= 0) return;
  ctx.lineWidth = lw;
  ctx.strokeStyle = color;
  ctx.stroke();
};

/** Elipse preenchida com contorno e leve sombreado vertical. */
export function ell(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, fill: string, lw = 0.7, shadeIt = true): void {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = shadeIt ? lgrad(ctx, cx, cy - ry, cx, cy + ry, shade(fill, 1.22), shade(fill, 0.82)) : fill;
  ctx.fill();
  stroke(ctx, lw);
}

export function rbox(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string, lw = 0.7, shadeIt = true): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = shadeIt ? lgrad(ctx, x, y, x, y + h, shade(fill, 1.2), shade(fill, 0.82)) : fill;
  ctx.fill();
  stroke(ctx, lw);
}

/** Polígono a partir de [x0, y0, x1, y1, ...]. */
export function poly(ctx: Ctx, pts: number[], fill: string, lw = 0.7, shadeIt = false): void {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 1; i < pts.length; i += 2) {
    minY = Math.min(minY, pts[i]);
    maxY = Math.max(maxY, pts[i]);
  }
  ctx.fillStyle = shadeIt ? lgrad(ctx, 0, minY, 0, maxY, shade(fill, 1.22), shade(fill, 0.8)) : fill;
  ctx.fill();
  stroke(ctx, lw);
}

export function lin(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, color: string, w = 0.8): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
}

/** Linha grossa com contorno (cabos, braços, pernas). */
export function limb(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, color: string, w: number, lw = 0.6): void {
  lin(ctx, x0, y0, x1, y1, OUT, w + lw * 2);
  lin(ctx, x0, y0, x1, y1, color, w);
}

export function dot(ctx: Ctx, x: number, y: number, r: number, color: string): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

/** Brilho branco translúcido. */
export function gloss(ctx: Ctx, x: number, y: number, w: number, h: number, a = 0.35): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(w, h) / 2);
  ctx.fillStyle = `rgba(255,255,255,${a})`;
  ctx.fill();
}

/** Metal com gradiente e brilho. */
export function metalPoly(ctx: Ctx, pts: number[], color: string, lw = 0.6): void {
  poly(ctx, pts, color, lw, true);
}

/** Hash determinístico 0..1. */
export function hash2(x: number, y: number, k = 0): number {
  let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

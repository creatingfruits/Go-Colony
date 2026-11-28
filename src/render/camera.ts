import { TILE } from '../art/sprites';

export class Camera {
  /** Canto superior esquerdo da vista, em pixels do mundo. */
  x = 0;
  y = 0;
  zoom = 3;
  static readonly MAX_ZOOM = 8;

  constructor(
    private worldW: number,
    private worldH: number,
  ) {}

  minZoom(viewW: number, viewH: number): number {
    return Math.max(1.5, viewW / (this.worldW * TILE), viewH / (this.worldH * TILE));
  }

  clamp(viewW: number, viewH: number): void {
    this.zoom = Math.min(Camera.MAX_ZOOM, Math.max(this.minZoom(viewW, viewH), this.zoom));
    const maxX = this.worldW * TILE - viewW / this.zoom;
    const maxY = this.worldH * TILE - viewH / this.zoom;
    this.x = Math.min(Math.max(0, this.x), Math.max(0, maxX));
    this.y = Math.min(Math.max(0, this.y), Math.max(0, maxY));
  }

  centerOn(tileX: number, tileY: number, viewW: number, viewH: number): void {
    this.x = (tileX + 0.5) * TILE - viewW / this.zoom / 2;
    this.y = (tileY + 0.5) * TILE - viewH / this.zoom / 2;
    this.clamp(viewW, viewH);
  }

  /** Tile sob um ponto da tela (pode ficar fora do mapa; as ferramentas recortam). */
  tileAt(sx: number, sy: number): { x: number; y: number } {
    return {
      x: Math.floor((this.x + sx / this.zoom) / TILE),
      y: Math.floor((this.y + sy / this.zoom) / TILE),
    };
  }

  /** Muda o zoom mantendo fixo o ponto da tela (sx, sy). */
  zoomAt(sx: number, sy: number, newZoom: number): void {
    const wx = this.x + sx / this.zoom;
    const wy = this.y + sy / this.zoom;
    this.zoom = newZoom;
    this.x = wx - sx / this.zoom;
    this.y = wy - sy / this.zoom;
  }
}

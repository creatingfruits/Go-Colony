import { TILE } from '../art/sprites';

/** A superfície e o subsolo são "andares" separados: a câmera só enxerga um por vez. */
export type Layer = 'surface' | 'cave';

export class Camera {
  /** Canto superior esquerdo da vista, em pixels do mundo. */
  x = 0;
  y = 0;
  zoom = 3;
  layer: Layer = 'surface';
  static readonly MAX_ZOOM = 8;
  /** Tamanho da vista em px CSS (definido pelo renderer); permite limitar a câmera a cada gesto. */
  viewW = 0;
  viewH = 0;

  setView(w: number, h: number): void {
    this.viewW = w;
    this.viewH = h;
    this.limit();
  }

  /** Mantém zoom e posição dentro dos limites usando a vista conhecida. */
  limit(): void {
    if (this.viewW > 0) this.clamp(this.viewW, this.viewH);
  }

  /** Dimensões em tiles do mapa e onde começa o subsolo. */
  constructor(
    private worldW: number,
    private worldH: number,
    private caveStart: number = worldW,
  ) {}

  /** Limites do andar atual, em tiles: [x0, x1). */
  region(): { x0: number; x1: number } {
    return this.layer === 'surface' ? { x0: 0, x1: this.caveStart } : { x0: this.caveStart, x1: this.worldW };
  }

  minZoom(viewW: number, viewH: number): number {
    const r = this.region();
    return Math.max(1.2, viewW / ((r.x1 - r.x0) * TILE), viewH / (this.worldH * TILE));
  }

  setLayer(layer: Layer): void {
    this.layer = layer;
  }

  clamp(viewW: number, viewH: number): void {
    const r = this.region();
    this.zoom = Math.min(Camera.MAX_ZOOM, Math.max(this.minZoom(viewW, viewH), this.zoom));
    const minX = r.x0 * TILE;
    const maxX = r.x1 * TILE - viewW / this.zoom;
    const maxY = this.worldH * TILE - viewH / this.zoom;
    this.x = Math.min(Math.max(minX, this.x), Math.max(minX, maxX));
    this.y = Math.min(Math.max(0, this.y), Math.max(0, maxY));
  }

  centerOn(tileX: number, tileY: number, viewW: number, viewH: number): void {
    this.layer = tileX >= this.caveStart ? 'cave' : 'surface';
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
    // O zoom é limitado ANTES de recalcular a posição: senão o mapa "pula" ao passar do limite.
    this.zoom = this.viewW > 0 ? Math.min(Camera.MAX_ZOOM, Math.max(this.minZoom(this.viewW, this.viewH), newZoom)) : newZoom;
    this.x = wx - sx / this.zoom;
    this.y = wy - sy / this.zoom;
    this.limit();
  }
}

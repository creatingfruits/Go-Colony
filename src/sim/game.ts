import { findPath } from './pathfinding';
import { mulberry32, type Rng } from './rng';
import { generateWorld, type World } from './world';

export const TICKS_PER_SECOND = 10;
export const MOVE_TICKS = 4;
export const TICKS_PER_MONTH = 1200;
export const START_YEAR = 920;

const NAMES = ['Aldric', 'Brenna', 'Cael', 'Dara', 'Edda', 'Fenn', 'Gwen', 'Hob'];

export interface Colonist {
  id: number;
  name: string;
  x: number;
  y: number;
  /** Tile anterior (para interpolar o desenho). */
  fx: number;
  fy: number;
  /** Progresso do passo atual, 0..1 (1 = parado). */
  t: number;
  path: number[];
  idle: number;
  hair: number;
  cloth: number;
}

export class Game {
  readonly world: World;
  readonly colonists: Colonist[] = [];
  readonly rng: Rng;
  tick = 0;
  /** 0 = pausado, 1..3 = velocidade. */
  speed = 1;

  constructor(readonly seed: number) {
    this.rng = mulberry32(seed ^ 0x9e3779b9);
    this.world = generateWorld(seed);
    this.spawnColonists(5);
  }

  private spawnColonists(count: number): void {
    const cx = this.world.width >> 1;
    const cy = this.world.height >> 1;
    for (let i = 0; i < count; i++) {
      let x = cx;
      let y = cy;
      for (let tries = 0; tries < 50; tries++) {
        const tx = cx + Math.floor(this.rng() * 7) - 3;
        const ty = cy + Math.floor(this.rng() * 7) - 3;
        if (this.world.isWalkable(tx, ty) && !this.colonists.some((c) => c.x === tx && c.y === ty)) {
          x = tx;
          y = ty;
          break;
        }
      }
      this.colonists.push({
        id: i,
        name: NAMES[i % NAMES.length],
        x,
        y,
        fx: x,
        fy: y,
        t: 1,
        path: [],
        idle: Math.floor(this.rng() * 20),
        hair: i % 5,
        cloth: (i * 2) % 5,
      });
    }
  }

  step(): void {
    this.tick++;
    for (const c of this.colonists) this.updateColonist(c);
  }

  private updateColonist(c: Colonist): void {
    if (c.t < 1) {
      c.t = Math.min(1, c.t + 1 / MOVE_TICKS);
      return;
    }
    if (c.path.length > 0) {
      const next = c.path.shift()!;
      c.fx = c.x;
      c.fy = c.y;
      c.x = next % this.world.width;
      c.y = Math.floor(next / this.world.width);
      c.t = 0;
      return;
    }
    if (c.idle > 0) {
      c.idle--;
      return;
    }
    const tx = c.x + Math.floor(this.rng() * 25) - 12;
    const ty = c.y + Math.floor(this.rng() * 25) - 12;
    const path = findPath(this.world, c.x, c.y, tx, ty);
    if (path && path.length > 0) c.path = path;
    c.idle = 5 + Math.floor(this.rng() * 30);
  }
}

export function formatDate(tick: number): string {
  const month = Math.floor(tick / TICKS_PER_MONTH) % 12;
  const year = START_YEAR + Math.floor(tick / (TICKS_PER_MONTH * 12));
  return `${String(month + 1).padStart(2, '0')}/${year}`;
}

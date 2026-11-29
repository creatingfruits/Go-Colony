import { SURFACE_W, type World } from './world';

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/**
 * A* em grade (4 direções). Retorna os índices dos tiles do caminho, sem o ponto
 * de partida, ou null se não houver caminho dentro do limite de nós.
 */
export interface PathOptions {
  /** Substitui `world.isWalkable` (ex.: invasores atravessam paredes quebráveis). */
  passable?: (x: number, y: number) => boolean;
  /** Custo extra de entrar no tile (padrão 1). */
  cost?: (x: number, y: number) => number;
}

let bufSize = 0;
let gBuf = new Float32Array(0);
let parentBuf = new Int32Array(0);
let seenBuf = new Uint32Array(0);
let closedBuf = new Uint32Array(0);
let gen = 0;

function astar(
  world: World,
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  maxNodes = 6000,
  opts: PathOptions = {},
): number[] | null {
  const passable = opts.passable ?? ((x: number, y: number) => world.canPass(x, y));
  const cost = opts.cost;
  if (!passable(tx, ty)) return null;
  const w = world.width;
  const start = sy * w + sx;
  const goal = ty * w + tx;
  if (start === goal) return [];

  // Buffers reaproveitados entre chamadas: "carimbos" de geração evitam limpar 46 mil posições a cada A*.
  const size = w * world.height;
  if (bufSize < size) {
    bufSize = size;
    gBuf = new Float32Array(size);
    parentBuf = new Int32Array(size);
    seenBuf = new Uint32Array(size);
    closedBuf = new Uint32Array(size);
    gen = 0;
  }
  const stamp = ++gen;
  const g = gBuf;
  const parent = parentBuf;
  const seen = seenBuf;
  const closed = closedBuf;
  const gOf = (i: number): number => (seen[i] === stamp ? g[i] : Infinity);
  const heap: Array<[number, number]> = []; // [f, index]

  const push = (f: number, idx: number) => {
    heap.push([f, idx]);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = (): number => {
    const top = heap[0][1];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const h = (idx: number) => Math.abs((idx % w) - tx) + Math.abs(Math.floor(idx / w) - ty);

  g[start] = 0;
  seen[start] = stamp;
  push(h(start), start);
  let expanded = 0;

  while (heap.length > 0 && expanded < maxNodes) {
    const cur = pop();
    if (closed[cur] === stamp) continue;
    closed[cur] = stamp;
    expanded++;
    if (cur === goal) {
      const path: number[] = [];
      for (let n = goal; n !== start; n = parent[n]) path.push(n);
      return path.reverse();
    }
    const cx = cur % w;
    const cy = (cur - cx) / w;
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!passable(nx, ny)) continue;
      const ni = ny * w + nx;
      if (closed[ni] === stamp) continue;
      const ng = g[cur] + (cost ? cost(nx, ny) : 1);
      if (ng < gOf(ni)) {
        g[ni] = ng;
        seen[ni] = stamp;
        parent[ni] = cur;
        push(ng + h(ni), ni);
      }
    }
  }
  return null;
}

/**
 * Menor caminho em grade. Entre superfície e subsolo o trajeto passa pelo portal
 * (entrada da mina ↔ escada): planeja-se até ele e depois do outro lado.
 */
/** Política de quem está andando agora: sem permissão, o subsolo é terra proibida (só se sai dele). */
export const pathPolicy = { allowCave: true };

export function findPath(
  world: World,
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  maxNodes = 6000,
  opts: PathOptions = {},
): number[] | null {
  if (!pathPolicy.allowCave && tx >= SURFACE_W) return null;
  if (world.portals.size > 0 && sx >= SURFACE_W !== tx >= SURFACE_W) {
    const w = world.width;
    for (const [a, b] of world.portals) {
      if (a % w >= SURFACE_W !== sx >= SURFACE_W) continue;
      const first = astar(world, sx, sy, a % w, Math.floor(a / w), maxNodes, opts);
      if (!first) continue;
      const second = astar(world, b % w, Math.floor(b / w), tx, ty, maxNodes, opts);
      if (!second) continue;
      return [...first, b, ...second];
    }
    return null;
  }
  return astar(world, sx, sy, tx, ty, maxNodes, opts);
}

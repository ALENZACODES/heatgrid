// Road navigation: distance fields, A* paths and line of sight on the tile grid.
import { T, TILE } from "./city.js";

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function roadOnly(t) { return t === T.ROAD; }
export function driveable(t) { return t === T.ROAD || t === T.PLAZA || t === T.PARK || t === T.SAND; }

// Breadth-first distance (in tiles) from one tile to every reachable tile.
export function distanceField(city, start, pass = roadOnly, blocked = null) {
  const { W, H, tiles } = city;
  const dist = new Int32Array(W * H).fill(-1);
  if (start < 0 || !pass(tiles[start])) return dist;
  const q = new Int32Array(W * H);
  let head = 0, tail = 0;
  q[tail++] = start; dist[start] = 0;
  while (head < tail) {
    const c = q[head++];
    const x = c % W, y = (c / W) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (dist[ni] >= 0 || !pass(tiles[ni]) || (blocked && blocked.has(ni))) continue;
      dist[ni] = dist[c] + 1;
      q[tail++] = ni;
    }
  }
  return dist;
}

// A* over the grid; returns a list of tile indices from start to goal (inclusive) or [].
export function findPath(city, start, goal, pass = roadOnly, blocked = null) {
  const { W, H, tiles } = city;
  if (start === goal) return [start];
  if (!pass(tiles[start]) || !pass(tiles[goal])) return [];
  const gx = goal % W, gy = (goal / W) | 0;
  const g = new Float32Array(W * H).fill(Infinity);
  const came = new Int32Array(W * H).fill(-1);
  const closed = new Uint8Array(W * H);
  const open = new MinHeap();
  g[start] = 0;
  open.push(start, Math.abs(start % W - gx) + Math.abs(((start / W) | 0) - gy));
  while (open.size) {
    const c = open.pop();
    if (c === goal) break;
    if (closed[c]) continue;
    closed[c] = 1;
    const x = c % W, y = (c / W) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (closed[ni] || !pass(tiles[ni]) || (blocked && blocked.has(ni) && ni !== goal)) continue;
      const cost = tiles[ni] === T.ROAD ? 1 : 1.8;
      const ng = g[c] + cost;
      if (ng < g[ni]) {
        g[ni] = ng; came[ni] = c;
        open.push(ni, ng + Math.abs(nx - gx) + Math.abs(ny - gy));
      }
    }
  }
  if (came[goal] < 0) return [];
  const path = [goal];
  let c = goal;
  while (c !== start) { c = came[c]; path.push(c); }
  return path.reverse();
}

export function nearestTile(city, px, py, pass = roadOnly) {
  const { W, H, tiles } = city;
  const tx = Math.max(0, Math.min(W - 1, Math.floor(px / TILE)));
  const ty = Math.max(0, Math.min(H - 1, Math.floor(py / TILE)));
  for (let r = 0; r < Math.max(W, H); r++) {
    let best = -1, bd = Infinity;
    for (let y = ty - r; y <= ty + r; y++) for (let x = tx - r; x <= tx + r; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      if (Math.max(Math.abs(x - tx), Math.abs(y - ty)) !== r) continue;
      const i = y * W + x;
      if (!pass(tiles[i])) continue;
      const cx = (x + 0.5) * TILE - px, cy = (y + 0.5) * TILE - py;
      const d = cx * cx + cy * cy;
      if (d < bd) { bd = d; best = i; }
    }
    if (best >= 0) return best;
  }
  return -1;
}

export function tileCenter(city, i) { return { x: (i % city.W + 0.5) * TILE, y: (((i / city.W) | 0) + 0.5) * TILE }; }

// Ray march through tiles; buildings block sight.
export function lineOfSight(city, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len = Math.hypot(dx, dy);
  const steps = Math.ceil(len / (TILE / 4));
  for (let s = 1; s < steps; s++) {
    const x = ax + (dx * s) / steps, y = ay + (dy * s) / steps;
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (city.tiles[ty * city.W + tx] === T.BUILDING) return false;
  }
  return true;
}

export function roadNeighbours(city, i) {
  const x = i % city.W, y = (i / city.W) | 0;
  let n = 0;
  for (const [dx, dy] of DIRS) {
    const ni = (y + dy) * city.W + (x + dx);
    if (city.tiles[ni] === T.ROAD) n++;
  }
  return n;
}

class MinHeap {
  constructor() { this.k = []; this.p = []; }
  get size() { return this.k.length; }
  push(k, p) {
    const a = this.k, b = this.p; a.push(k); b.push(p);
    let i = a.length - 1;
    while (i > 0) {
      const pa = (i - 1) >> 1;
      if (b[pa] <= b[i]) break;
      [a[pa], a[i]] = [a[i], a[pa]]; [b[pa], b[i]] = [b[i], b[pa]]; i = pa;
    }
  }
  pop() {
    const a = this.k, b = this.p;
    const top = a[0];
    const lk = a.pop(), lp = b.pop();
    if (a.length) {
      a[0] = lk; b[0] = lp;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && b[l] < b[m]) m = l;
        if (r < a.length && b[r] < b[m]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; [b[m], b[i]] = [b[i], b[m]]; i = m;
      }
    }
    return top;
  }
}

// Procedural coastal city: a road grid with gaps, districts, parks, a beach and the sea.
import { makeRng } from "./rng.js";

export const TILE = 80;
export const T = { BUILDING: 0, ROAD: 1, PARK: 2, WATER: 3, SAND: 4, PLAZA: 5 };

export const DISTRICTS = [
  { name: "Neon Mile", color: "#ff2e88", roof: "#2c1230" },
  { name: "Glasswater", color: "#29e7ff", roof: "#122838" },
  { name: "Port Saltine", color: "#ffb02e", roof: "#30241a" },
  { name: "Palm Row", color: "#7dff6a", roof: "#16291f" },
  { name: "Old Foundry", color: "#b98cff", roof: "#231a3a" },
];

const AVENUES = ["Coral", "Mango", "Ocean", "Sunset", "Harbor", "Vista", "Flamingo", "Laguna", "Cypress", "Marlin"];
const STREETS = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th", "11th", "12th"];

export function generateCity(seed, W = 56, H = 56) {
  const rng = makeRng(seed);
  const tiles = new Uint8Array(W * H);
  const height = new Uint8Array(W * H);
  const district = new Uint8Array(W * H);
  const coast = W - 7; // sea starts here
  const idx = (x, y) => y * W + x;

  // road lines with irregular spacing
  const cols = [];
  for (let x = 2; x < coast - 3; x += rng.int(5, 8)) cols.push(x);
  cols.push(coast - 2); // coastal boulevard
  const rows = [];
  for (let y = 2; y < H - 3; y += rng.int(5, 8)) rows.push(y);
  rows.push(H - 3);

  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let t = T.BUILDING;
    if (x >= coast + 1) t = T.WATER;
    else if (x >= coast) t = T.SAND;
    tiles[idx(x, y)] = t;
  }
  const isLineX = new Set(cols), isLineY = new Set(rows);
  for (let y = rows[0]; y <= rows[rows.length - 1]; y++) for (const x of cols) tiles[idx(x, y)] = T.ROAD;
  for (let x = cols[0]; x <= cols[cols.length - 1]; x++) for (const y of rows) tiles[idx(x, y)] = T.ROAD;

  // remove some segments between intersections for variety, keep connectivity
  const segs = [];
  for (let ci = 0; ci < cols.length; ci++) for (let ri = 0; ri < rows.length - 1; ri++) segs.push({ v: true, x: cols[ci], y0: rows[ri] + 1, y1: rows[ri + 1] - 1 });
  for (let ri = 0; ri < rows.length; ri++) for (let ci = 0; ci < cols.length - 1; ci++) segs.push({ v: false, y: rows[ri], x0: cols[ci] + 1, x1: cols[ci + 1] - 1 });
  for (const s of segs) {
    if (!rng.chance(0.16)) continue;
    if ((s.v && s.x === coast - 2) || (!s.v && (s.y === rows[0] || s.y === rows[rows.length - 1]))) continue;
    const cells = [];
    if (s.v) for (let y = s.y0; y <= s.y1; y++) cells.push(idx(s.x, y));
    else for (let x = s.x0; x <= s.x1; x++) cells.push(idx(x, s.y));
    for (const c of cells) tiles[c] = T.BUILDING;
    if (!connected(tiles, W, H)) for (const c of cells) tiles[c] = T.ROAD;
  }
  // a couple of diagonal-feeling alleys: short one-tile shortcuts through blocks
  for (let k = 0; k < 10; k++) {
    const ci = rng.int(0, cols.length - 2), ri = rng.int(0, rows.length - 2);
    const x0 = cols[ci], x1 = cols[ci + 1], y0 = rows[ri], y1 = rows[ri + 1];
    if (x1 - x0 < 5 || y1 - y0 < 5) continue;
    if (rng.chance(0.5)) { const y = rng.int(y0 + 2, y1 - 2); for (let x = x0; x <= x1; x++) tiles[idx(x, y)] = T.ROAD; }
    else { const x = rng.int(x0 + 2, x1 - 2); for (let y = y0; y <= y1; y++) tiles[idx(x, y)] = T.ROAD; }
  }

  keepLargestRoadComponent(tiles, W, H);

  // districts via nearest seed
  const seeds = DISTRICTS.map(() => ({ x: rng.range(4, coast - 4), y: rng.range(4, H - 4) }));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let best = 0, bd = 1e9;
    seeds.forEach((s, i) => { const d = (s.x - x) ** 2 + (s.y - y) ** 2; if (d < bd) { bd = d; best = i; } });
    district[idx(x, y)] = best;
  }
  // blocks: parks, plazas, building heights
  for (let ri = 0; ri < rows.length - 1; ri++) for (let ci = 0; ci < cols.length - 1; ci++) {
    const roll = rng.next();
    const kind = roll < 0.12 ? T.PARK : roll < 0.18 ? T.PLAZA : T.BUILDING;
    for (let y = rows[ri] + 1; y < rows[ri + 1]; y++) for (let x = cols[ci] + 1; x < cols[ci + 1]; x++) {
      const i = idx(x, y);
      if (tiles[i] !== T.BUILDING) continue;
      if (kind !== T.BUILDING) tiles[i] = kind;
    }
  }
  for (let i = 0; i < W * H; i++) if (tiles[i] === T.BUILDING) height[i] = 1 + Math.floor(rng.next() * rng.next() * 7);
  // edges of map are buildings so nobody leaves the city
  for (let x = 0; x < W; x++) { tiles[idx(x, 0)] = T.BUILDING; tiles[idx(x, H - 1)] = T.BUILDING; }
  for (let y = 0; y < H; y++) { tiles[idx(0, y)] = T.BUILDING; }

  // decorations: palms on sand and parks
  const palms = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W; x++) {
    const t = tiles[idx(x, y)];
    if ((t === T.SAND && rng.chance(0.35)) || (t === T.PARK && rng.chance(0.3))) palms.push({ x: (x + rng.range(0.2, 0.8)) * TILE, y: (y + rng.range(0.2, 0.8)) * TILE, s: rng.range(0.8, 1.3) });
  }

  const avenueNames = cols.map((_, i) => AVENUES[(i + Math.floor(seed % 7)) % AVENUES.length] + " Ave");
  avenueNames[avenueNames.length - 1] = "Shoreline Blvd";
  const streetNames = rows.map((_, i) => STREETS[i % STREETS.length] + " St");

  const city = { seed, W, H, tiles, height, district, cols, rows, coast, palms, avenueNames, streetNames, roadTiles: [] };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (tiles[idx(x, y)] === T.ROAD) city.roadTiles.push(idx(x, y));
  return city;
}

export function connected(tiles, W, H) {
  let start = -1, total = 0;
  for (let i = 0; i < tiles.length; i++) if (tiles[i] === 1) { total++; if (start < 0) start = i; }
  if (start < 0) return false;
  const seen = new Uint8Array(tiles.length);
  const q = [start]; seen[start] = 1; let n = 0;
  while (q.length) {
    const c = q.pop(); n++;
    const x = c % W, y = (c / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (!seen[ni] && tiles[ni] === 1) { seen[ni] = 1; q.push(ni); }
    }
  }
  return n === total;
}

export function tileAt(city, px, py) {
  const x = Math.floor(px / TILE), y = Math.floor(py / TILE);
  if (x < 0 || y < 0 || x >= city.W || y >= city.H) return T.BUILDING;
  return city.tiles[y * city.W + x];
}

export function isSolidTile(t) { return t === T.BUILDING || t === T.WATER; }
export function isDrivable(t) { return t === T.ROAD || t === T.PARK || t === T.PLAZA || t === T.SAND; }

export function locationName(city, px, py) {
  const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
  let ax = 0, ay = 0, bx = 1e9, by = 1e9;
  city.cols.forEach((c, i) => { if (Math.abs(c - tx) < bx) { bx = Math.abs(c - tx); ax = i; } });
  city.rows.forEach((r, i) => { if (Math.abs(r - ty) < by) { by = Math.abs(r - ty); ay = i; } });
  const d = DISTRICTS[city.district[Math.max(0, Math.min(city.W * city.H - 1, ty * city.W + tx))]].name;
  return { street: city.avenueNames[ax] + " and " + city.streetNames[ay], district: d };
}

// Any road piece that is cut off from the main network becomes a plaza, so every road tile is reachable.
export function keepLargestRoadComponent(tiles, W, H) {
  const comp = new Int32Array(W * H).fill(-1);
  const sizes = [];
  for (let s = 0; s < tiles.length; s++) {
    if (tiles[s] !== 1 || comp[s] >= 0) continue;
    const id = sizes.length; let n = 0;
    const q = [s]; comp[s] = id;
    while (q.length) {
      const cur = q.pop(); n++;
      const x = cur % W, y = (cur / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const ni = ny * W + nx;
        if (tiles[ni] === 1 && comp[ni] < 0) { comp[ni] = id; q.push(ni); }
      }
    }
    sizes.push(n);
  }
  const main = sizes.indexOf(Math.max(...sizes));
  for (let i = 0; i < tiles.length; i++) if (tiles[i] === 1 && comp[i] !== main) tiles[i] = 0;
}

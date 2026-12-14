// Arcade car physics with real drift: forward and sideways speed are handled separately.
import { TILE, T, isSolidTile } from "./city.js";

export function makeCar(x, y, a, spec = {}) {
  return {
    x, y, a, vx: 0, vy: 0,
    r: spec.r ?? 16,
    maxSpeed: spec.maxSpeed ?? 440,
    accel: spec.accel ?? 520,
    brake: spec.brake ?? 900,
    turn: spec.turn ?? 3.0,
    grip: spec.grip ?? 9,
    mass: spec.mass ?? 1,
    hp: spec.hp ?? 100,
    drifting: false, lat: 0, fwd: 0, lastImpact: 0, surface: T.ROAD,
  };
}

const SURFACE_SPEED = { [T.ROAD]: 1, [T.PLAZA]: 0.92, [T.PARK]: 0.72, [T.SAND]: 0.6 };

export function stepCar(car, input, dt, city, rects = []) {
  const fx = Math.cos(car.a), fy = Math.sin(car.a);
  const rx = -fy, ry = fx;
  let fwd = car.vx * fx + car.vy * fy;
  let lat = car.vx * rx + car.vy * ry;
  const tx = Math.floor(car.x / TILE), ty = Math.floor(car.y / TILE);
  const surf = city.tiles[ty * city.W + tx] ?? T.ROAD;
  car.surface = surf;
  const sMul = SURFACE_SPEED[surf] ?? 1;
  const thr = input.throttle || 0;
  if (thr > 0) fwd += car.accel * thr * dt;
  else if (thr < 0) {
    if (fwd > 20) fwd -= car.brake * -thr * dt;
    else fwd += car.accel * 0.55 * thr * dt;
  }
  const maxF = car.maxSpeed * sMul;
  if (fwd > maxF) fwd -= (fwd - maxF) * Math.min(1, 6 * dt);
  if (fwd < -maxF * 0.4) fwd = -maxF * 0.4;
  fwd -= fwd * (thr === 0 ? 0.9 : 0.25) * dt;
  const grip = input.handbrake ? 1.4 : car.grip * (surf === T.ROAD ? 1 : 0.7);
  lat *= Math.exp(-grip * dt);
  if (input.handbrake) fwd -= fwd * 0.6 * dt;
  car.drifting = Math.abs(lat) > 90 && Math.abs(fwd) > 120;
  car.lat = lat; car.fwd = fwd;
  car.vx = fx * fwd + rx * lat;
  car.vy = fy * fwd + ry * lat;
  const speedK = Math.min(1, Math.abs(fwd) / 90 + (thr !== 0 ? 0.3 : 0));
  const steer = Math.max(-1, Math.min(1, input.steer || 0));
  car.a += steer * car.turn * speedK * Math.sign(fwd || 1) * (input.handbrake ? 1.35 : 1) * dt;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.lastImpact = collideWorld(car, city, rects);
  return car.lastImpact;
}

// Push the car out of solid tiles and barricades; returns impact speed.
export function collideWorld(car, city, rects) {
  let impact = 0;
  const r = car.r;
  const x0 = Math.floor((car.x - r) / TILE), x1 = Math.floor((car.x + r) / TILE);
  const y0 = Math.floor((car.y - r) / TILE), y1 = Math.floor((car.y + r) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const t = (tx < 0 || ty < 0 || tx >= city.W || ty >= city.H) ? T.BUILDING : city.tiles[ty * city.W + tx];
    if (!isSolidTile(t)) continue;
    impact = Math.max(impact, pushOut(car, tx * TILE, ty * TILE, TILE, TILE));
  }
  for (const b of rects) impact = Math.max(impact, pushOut(car, b.x, b.y, b.w, b.h));
  return impact;
}

function pushOut(car, rx, ry, rw, rh) {
  const cx = Math.max(rx, Math.min(car.x, rx + rw));
  const cy = Math.max(ry, Math.min(car.y, ry + rh));
  let dx = car.x - cx, dy = car.y - cy;
  let d = Math.hypot(dx, dy);
  if (d >= car.r) return 0;
  if (d < 1e-4) { dx = car.x - (rx + rw / 2); dy = car.y - (ry + rh / 2); d = Math.hypot(dx, dy) || 1; }
  const nx = dx / d, ny = dy / d;
  const pen = car.r - Math.min(d, car.r);
  car.x += nx * pen; car.y += ny * pen;
  const vn = car.vx * nx + car.vy * ny;
  if (vn < 0) {
    car.vx -= 1.35 * vn * nx;
    car.vy -= 1.35 * vn * ny;
    car.vx *= 0.9; car.vy *= 0.9;
    return -vn;
  }
  return 0;
}

// Two cars bump: separate them and trade momentum along the contact normal.
export function collideCars(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = a.r + b.r;
  if (d >= min || d < 1e-4) return 0;
  const nx = dx / d, ny = dy / d;
  const pen = min - d;
  const tm = a.mass + b.mass;
  a.x -= nx * pen * (b.mass / tm); a.y -= ny * pen * (b.mass / tm);
  b.x += nx * pen * (a.mass / tm); b.y += ny * pen * (a.mass / tm);
  const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rv > 0) return 0;
  const j = (-(1.4) * rv) / (1 / a.mass + 1 / b.mass);
  a.vx -= (j / a.mass) * nx; a.vy -= (j / a.mass) * ny;
  b.vx += (j / b.mass) * nx; b.vy += (j / b.mass) * ny;
  return -rv;
}

export function speed(car) { return Math.hypot(car.vx, car.vy); }

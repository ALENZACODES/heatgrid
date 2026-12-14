// Shared path-following steering used by police units and the autopilot driver.
import { TILE } from "../core/city.js";
import { tileCenter, lineOfSight } from "../core/nav.js";

export function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function followPath(car, path, city, memo, dt, aggr = 1) {
  if (!path || path.length === 0) return { throttle: 0, steer: 0, handbrake: false };
  // advance the cursor to the nearest upcoming tile
  let best = memo.cursor || 0, bd = Infinity;
  for (let i = memo.cursor || 0; i < Math.min(path.length, (memo.cursor || 0) + 6); i++) {
    const c = tileCenter(city, path[i]);
    const d = (c.x - car.x) ** 2 + (c.y - car.y) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  memo.cursor = best;
  // look as far ahead as the car can see with its full width, so it never cuts a corner into a wall
  let look = Math.min(path.length - 1, best + 1);
  for (let k = Math.min(path.length - 1, best + 4); k > best + 1; k--) {
    const q = tileCenter(city, path[k]);
    if (clearLine(city, car, q, car.r + 3)) { look = k; break; }
  }
  const p = tileCenter(city, path[look]);
  const ctrl = steerTo(car, p.x, p.y, memo, dt, aggr, look === path.length - 1);
  // brake before the next corner so the car arrives at a speed it can turn at
  const W = city.W;
  let cornerAt = -1;
  for (let i = best + 1; i < Math.min(path.length - 1, best + 10); i++) {
    const a = path[i] - path[i - 1], b = path[i + 1] - path[i];
    if (a !== b) { cornerAt = i; break; }
  }
  if (cornerAt < 0 && path.length - 1 - best < 6) cornerAt = path.length - 1;
  if (cornerAt >= 0 && memo.reverse <= 0) {
    const c = tileCenter(city, path[cornerAt]);
    const dist = Math.hypot(c.x - car.x, c.y - car.y);
    const spd = Math.hypot(car.vx, car.vy);
    const vCorner = 170;
    const brakeDist = (spd * spd - vCorner * vCorner) / (2 * 800);
    if (spd > vCorner && dist < brakeDist + TILE * 0.6) { ctrl.throttle = -0.8; ctrl.handbrake = false; }
  }
  return ctrl;
}

export function steerTo(car, x, y, memo, dt, aggr = 1, arriving = false) {
  const want = Math.atan2(y - car.y, x - car.x);
  const diff = angleDiff(car.a, want);
  const spd = Math.hypot(car.vx, car.vy);
  const dist = Math.hypot(x - car.x, y - car.y);
  // stuck recovery: reverse for a moment
  memo.stuck = memo.stuck || 0;
  if (memo.reverse > 0) {
    memo.reverse -= dt;
    return { throttle: -1, steer: -Math.sign(diff) || 1, handbrake: false };
  }
  if (spd < 25) memo.stuck += dt; else memo.stuck = Math.max(0, memo.stuck - dt * 2);
  if (memo.stuck > 0.9) { memo.stuck = 0; memo.reverse = 0.55; }
  let throttle = Math.abs(diff) < 0.6 ? 1 : Math.abs(diff) < 1.4 ? 0.55 : 0.25;
  if (arriving && dist < TILE * 1.5) throttle = Math.min(throttle, dist / (TILE * 1.5));
  if (Math.abs(diff) > 1.1 && spd > 260) throttle = -0.4;
  return {
    throttle: throttle * aggr,
    steer: Math.max(-1, Math.min(1, diff * 2.4)),
    handbrake: Math.abs(diff) > 1.0 && spd > 220,
  };
}

function clearLine(city, car, q, w) {
  const dx = q.x - car.x, dy = q.y - car.y, d = Math.hypot(dx, dy) || 1;
  const nx = -dy / d * w, ny = dx / d * w;
  return lineOfSight(city, car.x, car.y, q.x, q.y) && lineOfSight(city, car.x + nx, car.y + ny, q.x + nx, q.y + ny) && lineOfSight(city, car.x - nx, car.y - ny, q.x - nx, q.y - ny);
}

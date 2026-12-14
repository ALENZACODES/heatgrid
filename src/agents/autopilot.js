// A driver bot for the player car. Used by the attract mode, the trailer capture and the test bots.
import { TILE } from "../core/city.js";
import { findPath, driveable, nearestTile, tileCenter } from "../core/nav.js";
import { followPath } from "./steer.js";

export class Autopilot {
  constructor(game) { this.g = game; this.memo = {}; this.path = []; this.goal = -1; this.clock = 0; }
  objective() {
    const g = this.g, j = g.job;
    if (j && j.type === "SHAKE") {
      // run away from the nearest unit
      let far = -1, fd = -1;
      for (let k = 0; k < 12; k++) {
        const t = g.city.roadTiles[Math.floor(g.rng.next() * g.city.roadTiles.length)];
        const c = tileCenter(g.city, t);
        const d = Math.min(...g.units.map((u) => Math.hypot(u.car.x - c.x, u.car.y - c.y)), 1e9);
        if (d > fd) { fd = d; far = t; }
      }
      return far;
    }
    if (j) return j.stage === "pickup" ? j.pickup : j.stops[j.idx];
    return g.city.roadTiles[Math.floor(g.rng.next() * g.city.roadTiles.length)];
  }
  control(dt) {
    const g = this.g, p = g.player;
    this.clock -= dt;
    const want = g.job && g.job.type !== "SHAKE" ? this.objective() : this.goal;
    if (this.clock <= 0 || want !== this.goal || this.path.length === 0) {
      if (!(g.job && g.job.type !== "SHAKE") && this.clock > 0 && this.path.length) {} else {
        this.goal = g.job && g.job.type !== "SHAKE" ? want : this.objective();
        const start = nearestTile(g.city, p.x, p.y, driveable);
        this.path = findPath(g.city, start, this.goal, driveable, g.blockedTiles());
        this.memo.cursor = 0;
        this.clock = 1.2;
      }
    }
    return followPath(p, this.path, g.city, this.memo, dt, 0.95);
  }
}

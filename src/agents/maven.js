// MAVEN, the dispatch brain. Every planning tick it:
// 1. fuses what its units and the drone can see into one belief about the runner,
// 2. predicts the runner's route (job board intel at high heat, road extrapolation otherwise),
// 3. picks a doctrine (offline utility scoring, or a live language model if the player added a key),
// 4. hands every unit a role: chase, intercept, ambush, barricade or search.
import { TILE, locationName } from "../core/city.js";
import { distanceField, findPath, nearestTile, tileCenter, lineOfSight, roadOnly, roadNeighbours, driveable } from "../core/nav.js";

export const DOCTRINES = ["PRESSURE", "NET", "AMBUSH"];

export class Maven {
  constructor(game) {
    this.g = game;
    this.lastSeen = null; // {x, y, vx, vy, t}
    this.lostTimer = 0;
    this.visible = false;
    this.predicted = [];
    this.goalTile = -1;
    this.goalSource = "none";
    this.doctrine = "NET";
    this.doctrineWhy = "opening move";
    this.doctrineClock = 0;
    this.llmClock = 8;
    this.llmPending = false;
    this.llmUntil = 0;
    this.planClock = 0;
    this.blockClock = 4;
    this.decisions = 0;
    this.log = [];
  }

  sense(dt) {
    const g = this.g, p = g.player;
    let seen = false, by = null;
    for (const u of g.units) {
      u.sees = false;
      const d = Math.hypot(u.car.x - p.x, u.car.y - p.y);
      if (d < 9 * TILE && lineOfSight(g.city, u.car.x, u.car.y, p.x, p.y)) { u.sees = true; seen = true; by = by || u; }
    }
    if (g.drone.active && Math.hypot(g.drone.x - p.x, g.drone.y - p.y) < 6.5 * TILE) { seen = true; g.drone.sees = true; by = by || { kind: "OWL" }; } else g.drone.sees = false;
    if (seen) {
      if (!this.visible && g.heat > 0) this.say("MAVEN", "spotted");
      this.lastSeen = { x: p.x, y: p.y, vx: p.vx, vy: p.vy, t: g.time };
      this.lostTimer = 0;
    } else {
      if (this.visible && g.heat > 0) this.say("MAVEN", "lost", this.lastSeen);
      this.lostTimer += dt;
    }
    this.visible = seen;
    return by;
  }

  say(who, key, at, extra = {}) {
    const pos = at || this.g.player;
    const loc = locationName(this.g.city, pos.x, pos.y);
    this.g.say(who, key, { street: loc.street, district: loc.district, ...extra });
  }

  predictGoal() {
    const g = this.g;
    const job = g.job;
    const from = this.lastSeen || g.player;
    const start = nearestTile(g.city, from.x, from.y, driveable);
    // Intel: from heat 3 MAVEN can read the job board and knows the destination.
    if (job && g.heat >= 3) {
      const t = job.stage === "pickup" ? job.pickup : job.stops[job.idx];
      if (t >= 0) { this.goalSource = "job board"; return { start, goal: t }; }
    }
    // Otherwise extrapolate along the roads in the direction of travel.
    const sp = Math.hypot(from.vx, from.vy);
    if (sp < 40) { this.goalSource = "last seen"; return { start, goal: start }; }
    const ahead = 10 * TILE;
    const gx = from.x + (from.vx / sp) * ahead, gy = from.y + (from.vy / sp) * ahead;
    this.goalSource = "heading";
    return { start, goal: nearestTile(g.city, gx, gy, roadOnly) };
  }

  chooseDoctrine() {
    const g = this.g;
    const p = g.player;
    const sp = Math.hypot(p.vx, p.vy);
    const nearest = g.units.reduce((m, u) => Math.min(m, Math.hypot(u.car.x - p.x, u.car.y - p.y)), 1e9) / TILE;
    const pathLen = this.predicted.length;
    const score = {
      PRESSURE: (nearest < 5 ? 1 : 0.2) + (sp < 220 ? 0.6 : 0) + (g.player.hp < 50 ? 0.5 : 0),
      NET: 0.5 + (sp > 300 ? 0.6 : 0) + (g.units.filter((u) => u.kind === "VIPER").length > 0 ? 0.3 : -0.5),
      AMBUSH: (this.goalSource === "job board" ? 0.9 : 0) + (pathLen > 14 ? 0.5 : 0) + (nearest > 8 ? 0.3 : 0),
    };
    let best = "NET";
    for (const d of DOCTRINES) if (score[d] > score[best]) best = d;
    const why = best === "PRESSURE" ? "runner is close or hurt" : best === "NET" ? "runner is fast, cover the exits" : "destination known, get there first";
    return { doctrine: best, why };
  }

  situation() {
    const g = this.g, p = g.player;
    const loc = locationName(g.city, p.x, p.y);
    return {
      heat: g.heat,
      runnerSpeed: Math.round(Math.hypot(p.vx, p.vy)),
      runnerHealth: Math.round(p.hp),
      runnerVisible: this.visible,
      secondsSinceSeen: Math.round(this.lostTimer),
      runnerArea: loc.district,
      destinationKnown: this.goalSource === "job board",
      predictedRouteTiles: this.predicted.length,
      units: g.units.map((u) => ({ name: u.kind, role: u.role, tilesAway: Math.round(Math.hypot(u.car.x - p.x, u.car.y - p.y) / TILE) })),
      currentDoctrine: this.doctrine,
    };
  }

  setDoctrine(d, why, source) {
    if (!DOCTRINES.includes(d)) return;
    if (d !== this.doctrine && this.g.heat >= 2) this.g.say("MAVEN", "doctrine_" + d, {});
    this.doctrine = d; this.doctrineWhy = why; this.doctrineSource = source;
    this.decisions++;
  }

  update(dt) {
    const g = this.g;
    this.sense(dt);
    this.planClock -= dt;
    if (this.planClock > 0) return;
    this.planClock = 0.7;

    // heat decays when the runner stays out of sight
    if (g.heat > 0 && this.lostTimer > 10) {
      g.setHeat(g.heat - 1, "unseen for 10 s");
      this.lostTimer = 0.01;
      if (g.heat === 0) this.say("MAVEN", "recall");
    }

    const { start, goal } = this.predictGoal();
    this.goalTile = goal;
    this.predicted = start >= 0 && goal >= 0 ? findPath(g.city, start, goal, driveable, g.blockedTiles()).slice(0, 48) : [];

    // strategy layer
    this.doctrineClock -= 0.7;
    if (this.doctrineClock <= 0 && g.time > this.llmUntil) {
      const c = this.chooseDoctrine();
      this.setDoctrine(c.doctrine, c.why, "planner");
      this.doctrineClock = 5;
    }
    this.llmClock -= 0.7;
    if (g.brain && g.brain.ready && g.heat >= 2 && this.llmClock <= 0 && !this.llmPending) {
      this.llmPending = true; this.llmClock = 15;
      const sit = this.situation();
      g.brain.doctrine(sit).then((r) => {
        if (r && DOCTRINES.includes(r.doctrine)) {
          this.setDoctrine(r.doctrine, r.why || "live model call", "live model");
          this.llmUntil = g.time + 12;
          if (r.line) g.pushRadio("MAVEN", r.line, true);
        }
      }).catch(() => {}).finally(() => { this.llmPending = false; });
    }

    this.assign();
  }

  assign() {
    const g = this.g, p = g.player;
    const ref = this.lastSeen || { x: p.x, y: p.y };
    const refTile = nearestTile(g.city, ref.x, ref.y, driveable);
    const sp = Math.max(200, Math.hypot(p.vx, p.vy));
    const path = this.predicted;
    for (const u of g.units) {
      const prevRole = u.role, prevTarget = u.targetTile;
      if (g.heat === 0) { this.patrol(u); continue; }
      const lost = this.lostTimer > 2.5;
      if (u.kind === "HOUND" || (this.doctrine === "PRESSURE" && u.kind !== "BRICK")) {
        if (lost) this.search(u, refTile);
        else { u.role = "CHASE"; u.targetTile = refTile; }
      } else if (u.kind === "VIPER") {
        const field = distanceField(g.city, nearestTile(g.city, u.car.x, u.car.y, driveable), driveable);
        let pick = -1, eta = 0;
        if (this.doctrine === "AMBUSH" && path.length > 4) {
          pick = path[path.length - 1];
          u.role = "AMBUSH";
        } else {
          for (let i = 3; i < path.length; i++) {
            const d = field[path[i]];
            if (d < 0) continue;
            const tUnit = (d * TILE) / (u.car.maxSpeed * 0.75);
            const tRunner = (i * TILE) / sp;
            if (tUnit + 0.4 < tRunner) { pick = path[i]; eta = Math.max(1, Math.round(tRunner - tUnit)); break; }
          }
          u.role = pick >= 0 ? "INTERCEPT" : (lost ? "SEARCH" : "CHASE");
          if (pick < 0) pick = lost ? this.searchTile(refTile) : refTile;
        }
        u.targetTile = pick; u.eta = eta;
        if (u.role !== prevRole || (u.role === "INTERCEPT" && Math.abs(prevTarget - pick) > g.city.W * 3)) {
          const c = tileCenter(g.city, pick);
          if (u.role === "INTERCEPT") this.say("VIPER", "intercept", c, { eta });
          if (u.role === "AMBUSH") this.say("VIPER", "ambush", c);
        }
      } else if (u.kind === "BRICK") {
        this.blockClock -= 0.7;
        if (u.role !== "BLOCK" && this.blockClock <= 0 && path.length > 8) {
          for (let i = 6; i < Math.min(path.length, 22); i++) {
            const t = path[i];
            if (roadNeighbours(g.city, t) === 2 && !g.barricades.some((b) => b.tile === t)) { u.role = "BLOCK"; u.targetTile = t; break; }
          }
        }
        if (u.role !== "BLOCK") { u.role = lost ? "SEARCH" : "CHASE"; u.targetTile = lost ? this.searchTile(refTile) : refTile; }
      }
      if (u.role !== prevRole) this.decisions++;
    }
    // drone
    const dr = g.drone;
    if (dr.active) {
      if (this.lostTimer > 2) { dr.mode = "SEARCH"; dr.searchR = Math.min(8 * TILE, (dr.searchR || TILE) + 18); }
      else { dr.mode = "TRACK"; dr.searchR = TILE; }
      dr.anchor = { x: ref.x, y: ref.y };
    }
  }

  searchTile(refTile) {
    const g = this.g;
    const c = tileCenter(g.city, refTile);
    const r = (2 + Math.min(8, this.lostTimer)) * TILE;
    const a = g.rng.next() * Math.PI * 2;
    return nearestTile(g.city, c.x + Math.cos(a) * r, c.y + Math.sin(a) * r, roadOnly);
  }

  search(u, refTile) {
    if (u.role !== "SEARCH" || u.arrived) { u.targetTile = this.searchTile(refTile); u.arrived = false; }
    u.role = "SEARCH";
  }

  patrol(u) {
    const g = this.g;
    if (u.role !== "PATROL" || u.arrived || u.targetTile < 0) {
      u.targetTile = g.city.roadTiles[Math.floor(g.rng.next() * g.city.roadTiles.length)];
      u.arrived = false;
    }
    u.role = "PATROL";
  }
}

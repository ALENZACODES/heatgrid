// JUNO, your fixer. A small drama director: it tracks how intense the night has been
// and picks the next job type, distance and time limit to keep the run on a rising curve
// with breathers in between.
import { TILE, locationName } from "../core/city.js";
import { findPath, driveable, roadOnly, nearestTile, tileCenter } from "../core/nav.js";

export const JOB_TYPES = {
  DROP: { label: "DROP-OFF", tension: 0.15, pay: 1.0 },
  HOT: { label: "HOT CARGO", tension: 0.6, pay: 1.8 },
  RUN: { label: "CHECKPOINT RUN", tension: 0.3, pay: 1.4 },
  SHAKE: { label: "SHAKE THE HEAT", tension: 0.45, pay: 1.2 },
};

export class Juno {
  constructor(game) {
    this.g = game;
    this.tension = 0;
    this.streak = 0;
    this.fails = 0;
    this.completed = 0;
    this.offerClock = 1.5;
    this.lastPlan = null;
  }

  // what the night should feel like right now: a rising wave with dips
  targetTension() {
    const t = this.g.time;
    return Math.min(0.95, 0.25 + this.completed * 0.06 + 0.18 * Math.sin(t / 25));
  }

  measure() {
    const g = this.g;
    const chase = g.units.filter((u) => u.role === "CHASE" || u.role === "INTERCEPT").length;
    return Math.min(1, g.heat * 0.14 + chase * 0.06 + (100 - g.player.hp) / 250);
  }

  update(dt) {
    const g = this.g;
    this.tension += (this.measure() - this.tension) * Math.min(1, dt * 0.5);
    if (!g.job) {
      this.offerClock -= dt;
      if (this.offerClock <= 0) { g.startJob(this.plan()); this.offerClock = 2.5; }
    }
  }

  plan() {
    const g = this.g;
    const target = this.targetTension();
    const gap = target - this.tension;
    const options = Object.keys(JOB_TYPES).filter((k) => (k === "SHAKE" ? g.heat >= 2 : k === "HOT" ? this.completed >= 2 : true));
    let best = "DROP", bs = -1e9;
    const scores = {};
    for (const k of options) {
      let s = -Math.abs(gap - JOB_TYPES[k].tension * 0.6);
      if (k === "SHAKE" && g.heat >= 3) s += 0.4;
      if (k === this.lastPlan?.type) s -= 0.15; // variety
      s += g.rng.range(-0.05, 0.05);
      scores[k] = Math.round(s * 100) / 100;
      if (s > bs) { bs = s; best = k; }
    }
    const level = Math.min(10, this.completed);
    const slack = Math.max(1.05, 1.45 - this.streak * 0.05 + this.fails * 0.05);
    const p = g.player;
    const here = nearestTile(g.city, p.x, p.y, roadOnly);
    const pickTile = (from, minD, maxD) => {
      for (let tries = 0; tries < 60; tries++) {
        const t = g.city.roadTiles[Math.floor(g.rng.next() * g.city.roadTiles.length)];
        const a = tileCenter(g.city, from), b = tileCenter(g.city, t);
        const d = (Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) / TILE;
        if (d >= minD && d <= maxD) return t;
      }
      return g.city.roadTiles[Math.floor(g.rng.next() * g.city.roadTiles.length)];
    };
    const job = { type: best, label: JOB_TYPES[best].label, stage: "pickup", idx: 0, stops: [], pickup: -1, need: 0, routes: [], why: "", scores, target, tension: this.tension, slack };
    let total = 0;
    if (best === "SHAKE") {
      job.stage = "go"; job.need = 7 + Math.min(4, level * 0.4);
      job.timeLimit = 45; total = 30;
    } else {
      job.pickup = pickTile(here, 5, 12);
      let prev = job.pickup;
      const n = best === "RUN" ? 3 : 1;
      for (let i = 0; i < n; i++) {
        const s = pickTile(prev, best === "RUN" ? 7 : 14 + level, best === "RUN" ? 13 : 24 + level * 2);
        const route = findPath(g.city, prev, s, driveable);
        job.routes.push(route);
        total += route.length;
        job.stops.push(s); prev = s;
      }
      job.timeLimit = Math.round(((total * TILE) / 330) * slack + 6);
    }
    job.reward = Math.round((150 + total * 18) * JOB_TYPES[best].pay * (1 + level * 0.08) / 10) * 10;
    job.why = "tension " + this.tension.toFixed(2) + " vs target " + target.toFixed(2) + ", picked " + best + ", time slack x" + slack.toFixed(2);
    this.lastPlan = job;
    const pc = job.pickup >= 0 ? tileCenter(g.city, job.pickup) : p;
    const dc = job.stops.length ? tileCenter(g.city, job.stops[job.stops.length - 1]) : p;
    const pl = locationName(g.city, pc.x, pc.y), dl = locationName(g.city, dc.x, dc.y);
    job.ctx = { pickup: pl.street, pickupDistrict: pl.district, drop: dl.street, dropDistrict: dl.district, need: Math.round(job.need) };
    return job;
  }

  onSuccess() { this.completed++; this.streak++; this.g.say("JUNO", "success", {}); }
  onFail() { this.fails++; this.streak = 0; this.g.say("JUNO", "fail", {}); }
}

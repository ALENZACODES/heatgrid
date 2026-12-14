// The simulation. No DOM in here: it runs the same in the browser and in Node tests.
import { generateCity, TILE, T, locationName } from "./city.js";
import { makeRng } from "./rng.js";
import { makeCar, stepCar, collideCars, speed } from "./car.js";
import { nearestTile, tileCenter, findPath, driveable, lineOfSight } from "./nav.js";
import { Maven } from "../agents/maven.js";
import { Juno } from "../agents/juno.js";
import { followPath, steerTo } from "../agents/steer.js";
import { BASE_LINES, fill } from "../agents/characters.js";

const ROSTER = [
  ["HOUND", "HOUND"],
  ["HOUND", "HOUND"],
  ["HOUND", "HOUND"],
  ["HOUND", "HOUND", "VIPER"],
  ["HOUND", "HOUND", "VIPER", "VIPER", "BRICK"],
  ["HOUND", "HOUND", "HOUND", "VIPER", "VIPER", "BRICK"],
];
const UNIT_SPEC = {
  HOUND: { maxSpeed: 420, accel: 470, mass: 1.3, turn: 3.3 },
  VIPER: { maxSpeed: 460, accel: 520, mass: 1.1, turn: 3.4 },
  BRICK: { maxSpeed: 350, accel: 380, mass: 2.0, turn: 3.0, r: 19 },
};

export class Game {
  constructor(seed, opts = {}) {
    this.seed = seed >>> 0;
    this.rng = makeRng(this.seed ^ 0x9e3779b9);
    this.lineRng = makeRng(this.seed ^ 0x51ed27);
    this.city = generateCity(this.seed);
    this.lines = mergeLines(BASE_LINES, opts.extraLines);
    this.brain = opts.brain || null;
    const start = this.city.roadTiles[Math.floor(this.city.roadTiles.length / 2)];
    const c = tileCenter(this.city, start);
    this.player = makeCar(c.x, c.y, 0, { maxSpeed: 470, accel: 560, turn: 3.5, mass: 1 });
    this.units = [];
    this.nextUnitId = 1;
    this.drone = { active: false, x: c.x, y: c.y - 600, vx: 0, vy: 0, mode: "TRACK", anchor: null, searchR: TILE, ang: 0, sees: false };
    this.barricades = [];
    this.heat = 0;
    this.cash = 0;
    this.style = 0;
    this.combo = 1;
    this.comboClock = 0;
    this.strikes = 0;
    this.bust = 0;
    this.time = 0;
    this.job = null;
    this.state = "play";
    this.reason = "";
    this.events = [];
    this.radio = [];
    this.sayClock = {};
    this.stats = { jobs: 0, failed: 0, driftSeconds: 0, nearMisses: 0, maxHeat: 0, hits: 0, shook: 0 };
    this.driftClock = 0;
    this.hitCooldown = 0;
    this.nearCooldown = new Map();
    this.maven = new Maven(this);
    this.juno = new Juno(this);
    this.syncRoster();
    this.say("JUNO", "calm", {});
  }

  // radio
  say(who, key, ctx) {
    const bank = this.lines[who]?.[key];
    if (!bank || !bank.length) return;
    if ((this.sayClock[who] || -9) > this.time - 2.2) return;
    const text = fill(bank[Math.floor(this.lineRng.next() * bank.length)], ctx);
    this.pushRadio(who, text);
  }
  pushRadio(who, text, live = false) {
    this.sayClock[who] = this.time;
    this.radio.push({ who, text, t: this.time, live });
    if (this.radio.length > 40) this.radio.shift();
    this.events.push({ type: "radio", who });
  }

  setHeat(h, why) {
    h = Math.max(0, Math.min(5, h));
    if (h === this.heat) return;
    const up = h > this.heat;
    this.heat = h;
    this.stats.maxHeat = Math.max(this.stats.maxHeat, h);
    this.events.push({ type: up ? "heatUp" : "heatDown", heat: h, why });
    if (up) this.maven.lostTimer = 0;
    if (!up && h === 0 && this.job?.type !== "SHAKE") this.stats.shook++;
    this.syncRoster();
  }

  blockedTiles() { return new Set(this.barricades.map((b) => b.tile)); }

  syncRoster() {
    const want = ROSTER[this.heat].slice();
    const have = this.units.map((u) => u.kind);
    // add missing units
    for (const k of want) {
      const i = have.indexOf(k);
      if (i >= 0) have.splice(i, 1);
      else this.spawnUnit(k);
    }
    // recall extras (farthest first)
    for (const k of have) {
      const list = this.units.filter((u) => u.kind === k).sort((a, b) => this.distTo(b.car) - this.distTo(a.car));
      if (list[0]) this.units.splice(this.units.indexOf(list[0]), 1);
    }
    this.drone.active = this.heat >= 2;
    if (this.drone.active && !this.drone.wasActive) { this.drone.x = this.player.x - 500; this.drone.y = this.player.y - 500; }
    this.drone.wasActive = this.drone.active;
  }

  distTo(car) { return Math.hypot(car.x - this.player.x, car.y - this.player.y); }

  spawnUnit(kind) {
    const p = this.player;
    let tile = -1;
    for (let tries = 0; tries < 80; tries++) {
      const t = this.city.roadTiles[Math.floor(this.rng.next() * this.city.roadTiles.length)];
      const c = tileCenter(this.city, t);
      const d = Math.hypot(c.x - p.x, c.y - p.y) / TILE;
      if (d > 11 && d < 22 && !lineOfSight(this.city, c.x, c.y, p.x, p.y)) { tile = t; break; }
    }
    if (tile < 0) tile = this.city.roadTiles[Math.floor(this.rng.next() * this.city.roadTiles.length)];
    const c = tileCenter(this.city, tile);
    const car = makeCar(c.x, c.y, Math.atan2(p.y - c.y, p.x - c.x), UNIT_SPEC[kind]);
    this.units.push({ id: this.nextUnitId++, kind, car, memo: {}, path: [], pathFor: -1, pathClock: 0, role: "PATROL", targetTile: -1, arrived: false, sees: false, eta: 0 });
  }

  startJob(job) {
    this.job = job;
    job.timeLeft = job.type === "SHAKE" ? job.timeLimit : null;
    job.shake = 0;
    const key = { DROP: "brief_drop", HOT: "brief_hot", RUN: "brief_run", SHAKE: "brief_shake" }[job.type];
    this.say("JUNO", key, job.ctx);
    this.events.push({ type: "job", job });
    if (this.brain && this.brain.ready) {
      this.brain.briefing({ type: job.label, ...job.ctx, seconds: job.timeLimit, heat: this.heat }).then((t) => { if (t && this.job === job) this.pushRadio("JUNO", t, true); }).catch(() => {});
    }
  }

  reach(tile) {
    if (tile < 0) return false;
    const c = tileCenter(this.city, tile);
    return Math.hypot(c.x - this.player.x, c.y - this.player.y) < TILE * 0.95;
  }

  updateJob(dt) {
    const j = this.job;
    if (!j) return;
    if (j.type === "SHAKE") {
      j.timeLeft -= dt;
      j.shake = this.maven.visible ? 0 : j.shake + dt;
      if (j.shake >= j.need) return this.finishJob(true);
      if (this.heat === 0) return this.finishJob(true);
      if (j.timeLeft <= 0) return this.finishJob(false);
      return;
    }
    if (j.stage === "pickup") {
      if (this.reach(j.pickup)) {
        j.stage = "go"; j.timeLeft = j.timeLimit;
        this.events.push({ type: "pickup" });
        if (j.type === "HOT") this.setHeat(Math.max(this.heat + 1, 2), "hot cargo");
      }
      return;
    }
    j.timeLeft -= dt;
    if (this.reach(j.stops[j.idx])) {
      j.idx++;
      this.events.push({ type: "checkpoint" });
      if (j.idx >= j.stops.length) return this.finishJob(true);
    }
    if (j.timeLeft <= 0) this.finishJob(false);
  }

  finishJob(ok) {
    const j = this.job;
    this.job = null;
    if (ok) {
      const bonus = j.type === "SHAKE" ? 0 : Math.round(Math.max(0, j.timeLeft) * 10);
      const pay = Math.round((j.reward + bonus) * this.combo);
      this.cash += pay;
      this.stats.jobs++;
      this.events.push({ type: "cash", amount: pay, x: this.player.x, y: this.player.y });
      this.juno.onSuccess();
      if (j.type === "SHAKE") this.setHeat(0, "shook them");
      else if (this.juno.completed >= 2 && this.juno.completed % 2 === 0) this.setHeat(this.heat + 1, "job done, word gets out");
      this.player.hp = Math.min(100, this.player.hp + 20);
      this.bumpCombo();
    } else {
      this.strikes++;
      this.stats.failed++;
      this.juno.onFail();
      this.events.push({ type: "strike", n: this.strikes });
      if (this.strikes >= 3) this.end("THREE STRIKES. JUNO CUT YOU LOOSE.");
    }
  }

  bumpCombo() { this.combo = Math.min(5, this.combo + 0.5); this.comboClock = 6; }

  end(reason) {
    if (this.state !== "play") return;
    this.state = "over"; this.reason = reason;
    this.events.push({ type: "over", reason });
  }

  step(dt, input) {
    if (this.state !== "play") return;
    dt = Math.min(dt, 1 / 30);
    this.time += dt;
    const p = this.player;
    const impact = stepCar(p, input, dt, this.city, this.barricades);
    if (impact > 160) {
      p.hp -= (impact - 160) * 0.035;
      this.events.push({ type: "crash", x: p.x, y: p.y, power: impact });
    }

    // style: drifting builds score
    if (p.drifting && speed(p) > 200) {
      this.driftClock += dt; this.stats.driftSeconds += dt;
      this.style += dt * 40 * this.combo;
      if (this.driftClock > 1.2) { this.bumpCombo(); this.driftClock = 0; this.events.push({ type: "drift" }); }
    } else this.driftClock = 0;
    this.comboClock -= dt;
    if (this.comboClock <= 0 && this.combo > 1) { this.combo = Math.max(1, this.combo - 0.5); this.comboClock = 3; }

    this.maven.update(dt);
    this.juno.update(dt);
    this.updateUnits(dt);
    this.updateDrone(dt);
    this.updateJob(dt);

    // barricades expire
    for (const b of this.barricades) b.ttl -= dt;
    this.barricades = this.barricades.filter((b) => b.ttl > 0);

    // patrol notice: speeding in front of a patrol car lights you up
    if (this.heat === 0 && this.time > 15) {
      for (const u of this.units) if (u.sees && this.distTo(u.car) < 6 * TILE && speed(p) > 380) { this.setHeat(1, "speeding past a patrol"); this.maven.say("MAVEN", "spotted"); break; }
    }

    // bust meter: boxed in and slow
    const close = this.units.some((u) => this.distTo(u.car) < 54);
    if (close && speed(p) < 70 && this.heat > 0) this.bust += dt / 3; else this.bust = Math.max(0, this.bust - dt * 0.8);
    if (this.bust >= 1) this.end("BUSTED. MAVEN CLOSED THE NET.");
    if (p.hp <= 0) { p.hp = 0; this.end("WRECKED. THE COMET IS SCRAP."); }
    if (this.heat === 0 && p.hp < 100) p.hp = Math.min(100, p.hp + dt * 2);
    this.hitCooldown -= dt;
  }

  updateUnits(dt) {
    const p = this.player;
    for (const u of this.units) {
      const car = u.car;
      let ctrl;
      const d = this.distTo(car);
      if (u.targetTile >= 0 && this.reach.call({ city: this.city, player: car }, u.targetTile)) u.arrived = true;
      if (u.role === "BLOCK" && u.arrived && u.targetTile >= 0 && !this.barricades.some((b) => b.tile === u.targetTile)) {
        const c = tileCenter(this.city, u.targetTile);
        if (Math.hypot(c.x - p.x, c.y - p.y) > TILE * 1.5) {
          const tx = u.targetTile % this.city.W, ty = (u.targetTile / this.city.W) | 0;
          this.barricades.push({ tile: u.targetTile, x: tx * TILE + 6, y: ty * TILE + 6, w: TILE - 12, h: TILE - 12, ttl: 22 });
          this.maven.say("BRICK", "block", c);
          this.events.push({ type: "barricade", x: c.x, y: c.y });
        }
        u.role = "CHASE"; this.maven.blockClock = 10;
      }
      if (u.role === "CHASE" && u.sees && d < 5 * TILE) {
        // pure pursuit with a little lead
        ctrl = steerTo(car, p.x + p.vx * 0.35, p.y + p.vy * 0.35, u.memo, dt, 1);
        ctrl.handbrake = false;
        if (d < 160) this.say("HOUND", "chase", {});
      } else {
        u.pathClock -= dt;
        if (u.pathClock <= 0 || u.pathFor !== u.targetTile) {
          const from = nearestTile(this.city, car.x, car.y, driveable);
          u.path = u.targetTile >= 0 ? findPath(this.city, from, u.targetTile, driveable, this.blockedTiles()) : [];
          u.pathFor = u.targetTile; u.pathClock = 0.8; u.memo.cursor = 0;
        }
        ctrl = followPath(car, u.path, this.city, u.memo, dt, u.role === "PATROL" ? 0.55 : u.role === "AMBUSH" && u.arrived ? 0 : 1);
      }
      stepCar(car, ctrl, dt, this.city, this.barricades);
      const hit = collideCars(p, car);
      if (hit > 80) {
        p.hp -= (hit - 80) * 0.02;
        this.events.push({ type: "crash", x: (p.x + car.x) / 2, y: (p.y + car.y) / 2, power: hit, cop: true });
        if (this.hitCooldown <= 0) { this.say("HOUND", "hit", {}); this.stats.hits++; this.hitCooldown = 1.5; }
        if (this.heat > 0 && this.heat < 4 && hit > 320 && speed(p) > speed(car) + 80 && !(this.ramHeatAt > this.time - 8)) { this.ramHeatAt = this.time; this.setHeat(this.heat + 1, "rammed a unit"); }
      }
      // near miss: fast pass within a car length
      if (d < 76 && d > 36 && speed(p) > 300 && !(this.nearCooldown.get(u.id) > this.time) && this.heat > 0) {
        this.nearCooldown.set(u.id, this.time + 3);
        this.stats.nearMisses++;
        this.style += 60 * this.combo; this.bumpCombo();
        this.events.push({ type: "near", x: car.x, y: car.y });
      }
    }
    for (let i = 0; i < this.units.length; i++) for (let k = i + 1; k < this.units.length; k++) collideCars(this.units[i].car, this.units[k].car);
  }

  updateDrone(dt) {
    const d = this.drone;
    if (!d.active) return;
    d.ang += dt * 1.2;
    const a = d.anchor || this.player;
    let tx = a.x, ty = a.y;
    if (d.mode === "TRACK" && d.sees) { tx = this.player.x; ty = this.player.y; }
    if (d.mode === "SEARCH") { tx = a.x + Math.cos(d.ang) * d.searchR; ty = a.y + Math.sin(d.ang) * d.searchR; if (Math.random && this.time % 6 < dt) this.maven.say("OWL", "search", a); }
    else if (d.sees && this.time % 9 < dt) this.maven.say("OWL", "eyes", this.player);
    const dx = tx - d.x, dy = ty - d.y, dist = Math.hypot(dx, dy) || 1;
    const sp = Math.min(330, dist * 2);
    d.vx += ((dx / dist) * sp - d.vx) * Math.min(1, dt * 2);
    d.vy += ((dy / dist) * sp - d.vy) * Math.min(1, dt * 2);
    d.x += d.vx * dt; d.y += d.vy * dt;
  }

  location() { return locationName(this.city, this.player.x, this.player.y); }
  score() { return Math.round(this.cash + this.style); }
}

function mergeLines(base, extra) {
  const out = {};
  for (const who of Object.keys(base)) {
    out[who] = {};
    for (const k of Object.keys(base[who])) out[who][k] = base[who][k].concat(extra?.[who]?.[k] || []);
  }
  return out;
}

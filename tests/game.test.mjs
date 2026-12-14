import test from "node:test";
import assert from "node:assert/strict";
import { generateCity, T, TILE, connected } from "../src/core/city.js";
import { findPath, distanceField, lineOfSight, tileCenter, roadOnly } from "../src/core/nav.js";
import { Game } from "../src/core/game.js";
import { Autopilot } from "../src/agents/autopilot.js";
import { Brain } from "../src/agents/brain.js";
import { makeCar, stepCar } from "../src/core/car.js";

test("city generation is deterministic and every road tile is reachable", () => {
  for (const seed of [1, 2, 3, 99, 123456]) {
    const a = generateCity(seed), b = generateCity(seed);
    assert.deepEqual(a.tiles, b.tiles);
    assert.ok(connected(a.tiles, a.W, a.H), "roads connected for seed " + seed);
    assert.ok(a.roadTiles.length > 300);
  }
});

test("A* path is contiguous, on roads, and as short as breadth-first search", () => {
  const c = generateCity(7);
  for (let k = 0; k < 25; k++) {
    const s = c.roadTiles[(k * 37) % c.roadTiles.length], g = c.roadTiles[(k * 91 + 13) % c.roadTiles.length];
    const p = findPath(c, s, g, roadOnly);
    assert.equal(p[0], s); assert.equal(p[p.length - 1], g);
    for (let i = 1; i < p.length; i++) {
      const d = Math.abs(p[i] - p[i - 1]);
      assert.ok(d === 1 || d === c.W, "adjacent steps");
      assert.equal(c.tiles[p[i]], T.ROAD);
    }
    assert.equal(p.length - 1, distanceField(c, s, roadOnly)[g]);
  }
});

test("buildings block line of sight", () => {
  const c = generateCity(5);
  let found = 0;
  for (let i = 1; i < c.tiles.length - 10 && found < 5; i++) {
    if (c.tiles[i] !== T.ROAD || c.tiles[i + 1] !== T.BUILDING) continue;
    let k = i + 1;
    while (c.tiles[k] === T.BUILDING && k < i + 9) k++;
    if (c.tiles[k] !== T.ROAD || ((k / c.W) | 0) !== ((i / c.W) | 0)) continue;
    const a = tileCenter(c, i), z = tileCenter(c, k);
    assert.equal(lineOfSight(c, a.x, a.y, z.x, z.y), false);
    found++;
  }
  assert.ok(found > 0, "found building walls between roads");
});

test("car stays out of walls when driven into them", () => {
  const c = generateCity(9);
  const t = c.roadTiles[50], p = tileCenter(c, t);
  const car = makeCar(p.x, p.y, 0);
  for (let i = 0; i < 600; i++) stepCar(car, { throttle: 1, steer: i % 120 < 60 ? 0.4 : -0.4 }, 1 / 60, c);
  const tx = Math.floor(car.x / TILE), ty = Math.floor(car.y / TILE);
  assert.notEqual(c.tiles[ty * c.W + tx], T.BUILDING);
});

test("same seed and same inputs give the same run", () => {
  const run = () => { const g = new Game(4242); const ap = new Autopilot(g); for (let i = 0; i < 3600 && g.state === "play"; i++) { g.step(1 / 60, ap.control(1 / 60)); g.events.length = 0; } return [g.time, g.cash, g.heat, g.player.x, g.stats.jobs]; };
  assert.deepEqual(run(), run());
});

test("JUNO never offers hot cargo before two jobs are done, and every job is winnable on paper", () => {
  const g = new Game(31);
  for (let i = 0; i < 40; i++) {
    const job = g.juno.plan();
    if (g.juno.completed < 2) assert.notEqual(job.type, "HOT");
    if (job.type !== "SHAKE") {
      assert.ok(job.timeLimit > 0 && job.reward > 0);
      for (const r of job.routes) assert.ok(r.length > 1, "route exists");
    }
    g.juno.completed++;
  }
});

test("MAVEN plans interceptions and barricades in real chases", () => {
  let intercepts = 0, barricades = 0, doctrines = new Set();
  for (const seed of [3, 8, 12, 21, 27]) {
    const g = new Game(seed);
    g.setHeat(4, "test");
    const ap = new Autopilot(g);
    for (let i = 0; i < 60 * 60 && g.state === "play"; i++) {
      g.step(1 / 60, ap.control(1 / 60));
      for (const e of g.events) if (e.type === "barricade") barricades++;
      g.events.length = 0;
      if (g.units.some((u) => u.role === "INTERCEPT")) intercepts++;
      doctrines.add(g.maven.doctrine);
    }
  }
  assert.ok(intercepts > 0, "some intercept roles");
  assert.ok(barricades > 0, "some barricades");
  assert.ok(doctrines.size >= 2, "doctrine changes with the situation");
});

test("soak: 20 seeded autopilot runs end cleanly", () => {
  for (let seed = 100; seed < 120; seed++) {
    const g = new Game(seed);
    const ap = new Autopilot(g);
    for (let i = 0; i < 60 * 120 && g.state === "play"; i++) { g.step(1 / 60, ap.control(1 / 60)); g.events.length = 0; }
    assert.ok(Number.isFinite(g.player.x) && Number.isFinite(g.player.y));
    assert.ok(g.heat >= 0 && g.heat <= 5);
    assert.ok(["play", "over"].includes(g.state));
  }
});

test("live model replies are parsed and bad replies are rejected", async () => {
  const b = new Brain({ provider: "openrouter", key: "test" });
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: 'Sure: {"doctrine":"ambush","why":"they go home","line":"Hold the pier."}' } }] }) });
  const r = await b.doctrine({ heat: 3 });
  assert.equal(r.doctrine, "AMBUSH");
  assert.equal(r.line, "Hold the pier.");
  globalThis.fetch = async () => ({ ok: false, status: 429 });
  await assert.rejects(() => b.doctrine({ heat: 3 }));
});

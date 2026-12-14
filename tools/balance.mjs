// Balance report: the bot driver plays N seeded cities for up to 3 minutes each.
// Usage: node tools/balance.mjs [runs]
import { Game } from "../src/core/game.js";
import { Autopilot } from "../src/agents/autopilot.js";
const N = Number(process.argv[2] || 200);
const ends = {}; let time = 0, jobs = 0, bar = 0, reached3 = 0, interFrames = 0, chaseFrames = 0, decisions = 0;
for (let seed = 1; seed <= N; seed++) {
  const g = new Game(seed); const ap = new Autopilot(g);
  let r3 = false;
  for (let i = 0; i < 60 * 180 && g.state === "play"; i++) {
    g.step(1 / 60, ap.control(1 / 60));
    for (const e of g.events) if (e.type === "barricade") bar++;
    g.events.length = 0;
    if (g.heat >= 3) r3 = true;
    if (g.heat > 0) { chaseFrames++; if (g.units.some((u) => u.role === "INTERCEPT" || u.role === "AMBUSH")) interFrames++; }
  }
  const end = g.state === "play" ? "survived 3 min" : g.reason.split(".")[0].toLowerCase();
  ends[end] = (ends[end] || 0) + 1;
  time += g.time; jobs += g.stats.jobs; if (r3) reached3++; decisions += g.maven.decisions;
}
const out = { runs: N, avgSurvivalS: Math.round(time / N), avgJobs: +(jobs / N).toFixed(1), reachedHeat3Pct: Math.round((100 * reached3) / N), ends, barricadesPerRun: +(bar / N).toFixed(2), chaseTimeWithTrapSetPct: Math.round((100 * interFrames) / Math.max(1, chaseFrames)), mavenDecisionsPerRun: Math.round(decisions / N) };
console.log(JSON.stringify(out, null, 2));

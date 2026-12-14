// Boot, game loop and screens.
import { Game } from "./core/game.js";
import { dailySeed } from "./core/rng.js";
import { Renderer } from "./render/world.js";
import { Hud } from "./render/hud.js";
import { drawPortrait } from "./render/portrait.js";
import { Sound } from "./audio/sound.js";
import { Input } from "./input.js";
import { Autopilot } from "./agents/autopilot.js";
import { CAST } from "./agents/characters.js";
import { Brain, loadBrainConfig, saveBrainConfig } from "./agents/brain.js";

const qs = new URLSearchParams(location.search);
const $ = (s) => document.querySelector(s);
const canvas = $("#game");
const renderer = new Renderer(canvas);
const hud = new Hud(renderer);
const sound = new Sound();
const input = new Input();
input.bindTouch(document);
let extraLines = null;
try { extraLines = await (await fetch("src/data/lines.json")).json(); } catch { extraLines = null; }

let brain = makeBrain();
let mode = "title";
let game = null, pilot = null;
let seed = qs.has("seed") ? Number(qs.get("seed")) : dailySeed();
let seedLabel = qs.has("seed") ? "SEED " + seed : "DAILY CITY";
const autoplay = qs.get("autoplay") === "1";
renderer.showMind = qs.get("mind") !== "0";
if (qs.get("mute") === "1") sound.setMuted(true);

function makeBrain() { const cfg = loadBrainConfig(); return cfg && cfg.key ? new Brain(cfg) : null; }

function resize() { renderer.resize(innerWidth, innerHeight, Math.min(2, devicePixelRatio || 1)); }
addEventListener("resize", resize); resize();

function attract() {
  game = new Game(seed ^ 0xabc, { extraLines });
  game.setHeat(3, "attract");
  pilot = new Autopilot(game);
  renderer.cam.x = game.player.x; renderer.cam.y = game.player.y;
}

function startRun() {
  sound.start();
  game = new Game(seed, { extraLines, brain });
  if (qs.has("heat")) game.setHeat(Number(qs.get("heat")), "capture");
  pilot = autoplay ? new Autopilot(game) : null;
  renderer.cam.x = game.player.x; renderer.cam.y = game.player.y;
  renderer.particles = []; renderer.skids = []; renderer.floaters = [];
  mode = "play";
  show(null);
  $("#seedTag").textContent = seedLabel + (brain && brain.ready ? " · LIVE MODEL ON" : " · OFFLINE PLANNER");
}

function show(id) {
  for (const el of document.querySelectorAll(".screen")) el.classList.toggle("hidden", el.id !== id);
  document.body.classList.toggle("playing", id === null);
}

function gameOver() {
  mode = "over";
  const score = game.score();
  const key = "heatgrid.best." + seed;
  const best = Math.max(score, Number(localStorage.getItem(key) || 0));
  localStorage.setItem(key, best);
  $("#overReason").textContent = game.reason;
  const s = game.stats;
  $("#overStats").innerHTML = [
    ["SCORE", score.toLocaleString("en-US")], ["BEST ON THIS CITY", best.toLocaleString("en-US")], ["CASH", "$" + game.cash.toLocaleString("en-US")],
    ["JOBS DONE", s.jobs], ["JOBS FAILED", s.failed], ["TIME", Math.floor(game.time / 60) + ":" + String(Math.floor(game.time % 60)).padStart(2, "0")],
    ["DRIFT", s.driftSeconds.toFixed(1) + " s"], ["NEAR MISSES", s.nearMisses], ["PEAK HEAT", s.maxHeat],
  ].map(([k, v]) => "<div><b>" + v + "</b><span>" + k + "</span></div>").join("");
  const m = game.maven;
  $("#overMaven").textContent = "MAVEN made " + m.decisions + " role and doctrine calls tonight. JUNO planned " + (game.juno.completed + game.juno.fails + (game.job ? 1 : 0)) + " jobs.";
  show("over");
}

// title cast cards
const castEl = $("#cast");
for (const k of Object.keys(CAST)) {
  const c = CAST[k];
  const card = document.createElement("div");
  card.className = "card"; card.style.setProperty("--c", c.color);
  const cv = document.createElement("canvas"); cv.width = 120; cv.height = 120;
  card.appendChild(cv);
  card.insertAdjacentHTML("beforeend", "<h3>" + c.name + "</h3><em>" + c.role + "</em><p>" + c.blurb + "</p>");
  castEl.appendChild(card);
  card._cv = cv; card._who = k;
}

$("#play").onclick = () => { seed = qs.has("seed") ? seed : dailySeed(); seedLabel = qs.has("seed") ? "SEED " + seed : "DAILY CITY"; startRun(); };
$("#random").onclick = () => { seed = (Math.random() * 1e9) >>> 0; seedLabel = "SEED " + seed; startRun(); };
$("#again").onclick = () => startRun();
$("#toTitle").onclick = () => { mode = "title"; attract(); show("title"); };
$("#howBtn").onclick = () => show("how");
$("#howBack").onclick = () => show("title");
$("#setBtn").onclick = () => { const c = loadBrainConfig() || {}; $("#prov").value = c.provider || "gemini"; $("#key").value = c.key || ""; $("#model").value = c.model || ""; $("#testOut").textContent = ""; show("settings"); };
$("#setSave").onclick = () => { saveBrainConfig({ provider: $("#prov").value, key: $("#key").value.trim(), model: $("#model").value.trim() }); brain = makeBrain(); show("title"); };
$("#setClear").onclick = () => { saveBrainConfig(null); $("#key").value = ""; brain = null; $("#testOut").textContent = "Key removed from this browser."; };
$("#setTest").onclick = async () => {
  const b = new Brain({ provider: $("#prov").value, key: $("#key").value.trim(), model: $("#model").value.trim() });
  $("#testOut").textContent = "Asking MAVEN...";
  try { const r = await b.doctrine({ heat: 3, runnerSpeed: 410, runnerVisible: true, destinationKnown: true, units: [{ name: "HOUND", role: "CHASE", tilesAway: 3 }] }); $("#testOut").textContent = r ? "MAVEN: " + r.doctrine + ". " + r.line + " (" + b.lastMs + " ms)" : "No answer. The offline planner will be used."; }
  catch (e) { $("#testOut").textContent = "That did not work (" + e.message + "). The offline planner will be used."; }
};
$("#muteBtn").onclick = () => { sound.setMuted(!sound.muted); $("#muteBtn").textContent = sound.muted ? "SOUND OFF" : "SOUND ON"; };

const FIXED = 1 / 60;
let acc = 0, last = performance.now();
const captureMode = qs.get("capture") === "1";
let capT = 0;
function stepOnce(dt) {
  acc += dt;
  capT += dt;
  while (acc >= FIXED) {
    const ctrl = pilot ? pilot.control(FIXED) : input.read();
    game.step(FIXED, ctrl);
    if (mode === "title" && game.state !== "play") attract();
    acc -= FIXED;
  }
  renderer.consume(game); game.events.length = 0;
  renderer.draw(game, dt);
  if (mode === "title") for (const card of castEl.children) { const x = card._cv.getContext("2d"); x.clearRect(0, 0, 120, 120); drawPortrait(x, card._who, 0, 0, 120, capT, false); }
  else hud.draw(game, dt);
}
function frame(now) {
  if (captureMode) return;
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (input.wasPressed("KeyM")) renderer.showMind = !renderer.showMind;
  if (mode === "title" && input.wasPressed("Enter")) $("#play").click();
  if (mode === "over" && (input.wasPressed("KeyR") || input.wasPressed("Enter"))) startRun();
  if (mode === "play" && input.wasPressed("KeyR")) startRun();
  if (mode === "play" && (input.wasPressed("KeyP") || input.wasPressed("Escape"))) { mode = "paused"; show("paused"); }
  else if (mode === "paused" && (input.wasPressed("KeyP") || input.wasPressed("Escape"))) { mode = "play"; show(null); }
  acc += dt;
  while (acc >= FIXED) {
    if (mode === "play" || mode === "title") {
      const ctrl = pilot ? pilot.control(FIXED) : input.read();
      game.step(FIXED, ctrl);
      if (mode === "title" && game.state !== "play") attract();
    }
    acc -= FIXED;
  }
  renderer.consume(game);
  if (mode !== "title") sound.update(game);
  game.events.length = 0;
  renderer.draw(game, dt);
  if (mode === "play" || mode === "paused") hud.draw(game, dt);
  if (mode === "play" && game.state === "over") setTimeout(() => { if (mode === "play" && game.state === "over") gameOver(); }, 1200), mode = "dying";
  if (mode === "title") for (const card of castEl.children) { const x = card._cv.getContext("2d"); x.clearRect(0, 0, 120, 120); drawPortrait(x, card._who, 0, 0, 120, now / 1000, false); }
  input.endFrame();
  requestAnimationFrame(frame);
}

attract();
if ((qs.get("capture") === "1" && qs.get("title") !== "1") || autoplay) startRun(); else show("title");
window.__heatgrid = { get game() { return game; }, get renderer() { return renderer; }, startRun, advance: (frames, fps = 30) => { for (let i = 0; i < frames; i++) stepOnce(1 / fps); return game.state; }, Autopilot, setPilot: (on) => { pilot = on ? new Autopilot(game) : null; } };
requestAnimationFrame(frame);

// Heads-up display: cash, heat, job card, radio with talking portraits, minimap and the agents panel.
import { TILE, T } from "../core/city.js";
import { tileCenter } from "../core/nav.js";
import { CAST } from "../agents/characters.js";
import { drawPortrait, roundRect } from "./portrait.js";

export class Hud {
  constructor(renderer) { this.r = renderer; this.mini = null; this.miniFor = -1; }

  draw(game, dt) {
    const ctx = this.r.ctx, W = this.r.w, H = this.r.h, t = this.r.t;
    const small = W < 760;
    ctx.setTransform(this.r.dpr, 0, 0, this.r.dpr, 0, 0);
    ctx.textBaseline = "alphabetic";
    // cash and style
    ctx.textAlign = "left";
    ctx.font = "900 " + (small ? 22 : 30) + "px Orbitron, sans-serif";
    glowText(ctx, "$" + game.cash.toLocaleString("en-US"), 20, small ? 36 : 46, "#7dff6a");
    ctx.font = "700 " + (small ? 12 : 14) + "px Orbitron, sans-serif";
    glowText(ctx, "STYLE " + Math.round(game.style) + "   x" + game.combo.toFixed(1), 22, small ? 56 : 70, "#ff2e88");
    // health bar and strikes
    const bw = small ? 140 : 200;
    ctx.fillStyle = "rgba(10,8,24,0.75)"; roundRect(ctx, 20, small ? 64 : 80, bw, 12, 6); ctx.fill();
    const hp = game.player.hp / 100;
    ctx.fillStyle = hp > 0.5 ? "#29e7ff" : hp > 0.25 ? "#ffd23b" : "#ff3b3b"; roundRect(ctx, 20, small ? 64 : 80, Math.max(6, bw * hp), 12, 6); ctx.fill();
    ctx.font = "700 11px Orbitron, sans-serif"; ctx.fillStyle = "#fff";
    ctx.fillText("STRIKES " + "✕".repeat(game.strikes) + "·".repeat(3 - game.strikes), 20, small ? 92 : 110);
    if (game.bust > 0.02) {
      ctx.fillStyle = "rgba(255,59,59,0.25)"; roundRect(ctx, W / 2 - 150, H - 40, 300, 14, 7); ctx.fill();
      ctx.fillStyle = "#ff3b3b"; roundRect(ctx, W / 2 - 150, H - 40, 300 * game.bust, 14, 7); ctx.fill();
      ctx.textAlign = "center"; ctx.font = "900 14px Orbitron, sans-serif"; glowText(ctx, "BUST " + Math.round(game.bust * 100) + "%  KEEP MOVING", W / 2, H - 48, "#ff3b3b");
    }
    // heat chevrons
    ctx.textAlign = "right";
    ctx.font = "900 " + (small ? 12 : 14) + "px Orbitron, sans-serif";
    glowText(ctx, "HEAT", W - 20, small ? 22 : 28, game.heat ? "#ff3b3b" : "#8a86a8");
    for (let i = 0; i < 5; i++) {
      const x = W - 32 - (4 - i) * (small ? 22 : 30), y = small ? 30 : 38;
      const on = i < game.heat;
      ctx.fillStyle = on ? (Math.floor(t * 6) % 2 && game.heat >= 4 ? "#ffffff" : "#ff3b3b") : "rgba(255,255,255,0.12)";
      if (on) { ctx.shadowColor = "#ff3b3b"; ctx.shadowBlur = 14; }
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 12, y + 10); ctx.lineTo(x, y + 20); ctx.lineTo(x + 6, y + 10); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;
    }
    // job card
    const j = game.job;
    if (j) {
      const cw = small ? 230 : 330, cx = W / 2 - cw / 2, cy = 14;
      ctx.fillStyle = "rgba(10,6,24,0.8)"; roundRect(ctx, cx, cy, cw, 64, 12); ctx.fill();
      ctx.strokeStyle = j.type === "HOT" ? "#ff3b3b" : "#29e7ff"; ctx.lineWidth = 2; ctx.stroke();
      ctx.textAlign = "left"; ctx.font = "900 " + (small ? 12 : 15) + "px Orbitron, sans-serif";
      glowText(ctx, j.label, cx + 14, cy + 24, j.type === "HOT" ? "#ff3b3b" : "#29e7ff");
      ctx.font = "600 " + (small ? 11 : 13) + "px Inter, sans-serif"; ctx.fillStyle = "#d8d4f0";
      let sub;
      if (j.type === "SHAKE") sub = "Break line of sight " + Math.max(0, j.need - j.shake).toFixed(1) + "s";
      else if (j.stage === "pickup") sub = "Pick up at " + j.ctx.pickup;
      else sub = (j.stops.length > 1 ? "Checkpoint " + (j.idx + 1) + "/" + j.stops.length + " · " : "Deliver to ") + (j.stops.length > 1 ? "" : j.ctx.drop);
      ctx.fillText(sub, cx + 14, cy + 46);
      ctx.textAlign = "right"; ctx.font = "900 " + (small ? 18 : 24) + "px Orbitron, sans-serif";
      const tl = j.timeLeft;
      if (tl !== null && tl !== undefined) glowText(ctx, tl.toFixed(1), cx + cw - 14, cy + 30, tl < 8 ? (Math.floor(t * 4) % 2 ? "#ff3b3b" : "#fff") : "#fff");
      ctx.font = "700 12px Orbitron, sans-serif"; ctx.fillStyle = "#7dff6a";
      ctx.fillText("$" + j.reward, cx + cw - 14, cy + 52);
      this.drawArrow(game, j);
    }
    // radio
    this.drawRadio(game, small);
    // minimap
    if (!small) this.drawMinimap(game);
    // agents panel
    if (this.r.showMind && !small) this.drawMind(game);
    // location
    const loc = game.location();
    ctx.textAlign = "right"; ctx.font = "700 12px Orbitron, sans-serif";
    glowText(ctx, loc.district.toUpperCase(), W - 20, small ? 70 : 82, "#b98cff");
    ctx.font = "500 12px Inter, sans-serif"; ctx.fillStyle = "#cfc8ee"; ctx.fillText(loc.street, W - 20, small ? 86 : 100);
  }

  drawArrow(game, j) {
    const ctx = this.r.ctx, W = this.r.w, H = this.r.h, cam = this.r.cam;
    const tile = j.type === "SHAKE" ? -1 : j.stage === "pickup" ? j.pickup : j.stops[j.idx];
    if (tile < 0) return;
    const q = tileCenter(game.city, tile);
    const sx = (q.x - cam.x) * cam.zoom + W / 2, sy = (q.y - cam.y) * cam.zoom + H / 2;
    if (sx > 40 && sx < W - 40 && sy > 100 && sy < H - 40) return;
    const a = Math.atan2(sy - H / 2, sx - W / 2);
    const rx = W / 2 - 60, ry = H / 2 - 110;
    const k = Math.min(rx / Math.abs(Math.cos(a) || 1e-3), ry / Math.abs(Math.sin(a) || 1e-3));
    const x = W / 2 + Math.cos(a) * k, y = H / 2 + 20 + Math.sin(a) * k;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    const col = j.stage === "pickup" ? "#29e7ff" : "#ff2e88";
    ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-10, -12); ctx.lineTo(-4, 0); ctx.lineTo(-10, 12); ctx.closePath(); ctx.fill();
    ctx.restore();
    const dist = Math.hypot(q.x - game.player.x, q.y - game.player.y) / TILE;
    ctx.font = "700 11px Orbitron, sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#fff";
    ctx.fillText(Math.round(dist * 10) + " m", x - Math.cos(a) * 26, y - Math.sin(a) * 26 + 4);
  }

  drawRadio(game, small) {
    const ctx = this.r.ctx, H = this.r.h, t = this.r.t;
    const items = game.radio.slice(-3);
    const ps = small ? 40 : 54;
    let y = H - 16 - items.length * (ps + 8);
    items.forEach((m, i) => {
      const age = game.time - m.t;
      const last = i === items.length - 1;
      const c = CAST[m.who];
      const width = small ? Math.min(this.r.w - 40, 330) : 440;
      ctx.globalAlpha = last ? 1 : 0.7;
      ctx.fillStyle = "rgba(8,6,20,0.82)"; roundRect(ctx, 16, y, width, ps, 10); ctx.fill();
      ctx.strokeStyle = c.color; ctx.lineWidth = last ? 2 : 1; ctx.stroke();
      drawPortrait(ctx, m.who, 16, y, ps, t, last && age < 2.5);
      ctx.textAlign = "left";
      ctx.font = "900 " + (small ? 10 : 12) + "px Orbitron, sans-serif"; ctx.fillStyle = c.color;
      ctx.fillText(m.who + (m.live ? "  · LIVE" : "") + "  ·  " + c.role.toUpperCase(), 16 + ps + 10, y + (small ? 15 : 19));
      const shown = last ? m.text.slice(0, Math.floor(age * 60)) : m.text;
      ctx.font = "500 " + (small ? 11 : 13) + "px Inter, sans-serif"; ctx.fillStyle = "#f2efff";
      wrap(ctx, shown, 16 + ps + 10, y + (small ? 30 : 38), width - ps - 22, small ? 13 : 16, 2);
      y += ps + 8;
    });
    ctx.globalAlpha = 1;
  }

  drawMinimap(game) {
    const ctx = this.r.ctx, W = this.r.w, H = this.r.h, c = game.city;
    const s = 3.4, mw = c.W * s, mh = c.H * s;
    const x0 = W - mw - 18, y0 = H - mh - 18;
    if (this.miniFor !== c.seed) {
      this.mini = document.createElement("canvas");
      this.mini.width = mw; this.mini.height = mh;
      const m = this.mini.getContext("2d");
      for (let y = 0; y < c.H; y++) for (let x = 0; x < c.W; x++) {
        const tt = c.tiles[y * c.W + x];
        m.fillStyle = tt === T.ROAD ? "#4a4470" : tt === T.WATER ? "#0c2550" : tt === T.PARK ? "#14402a" : tt === T.SAND ? "#5a4646" : tt === T.PLAZA ? "#2f2850" : "#120e22";
        m.fillRect(x * s, y * s, s, s);
      }
      this.miniFor = c.seed;
    }
    ctx.fillStyle = "rgba(8,6,20,0.85)"; roundRect(ctx, x0 - 6, y0 - 6, mw + 12, mh + 12, 10); ctx.fill();
    ctx.strokeStyle = "#b98cff"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.drawImage(this.mini, x0, y0);
    const k = s / TILE;
    const m = game.maven;
    if (game.heat > 0 && m.predicted.length > 1) {
      ctx.strokeStyle = "rgba(255,59,59,0.9)"; ctx.lineWidth = 1.5; ctx.beginPath();
      m.predicted.forEach((tt, i) => { const q = tileCenter(c, tt); i ? ctx.lineTo(x0 + q.x * k, y0 + q.y * k) : ctx.moveTo(x0 + q.x * k, y0 + q.y * k); });
      ctx.stroke();
    }
    const j = game.job;
    if (j) {
      const tile = j.type === "SHAKE" ? -1 : j.stage === "pickup" ? j.pickup : j.stops[j.idx];
      if (tile >= 0) { const q = tileCenter(c, tile); ctx.fillStyle = j.stage === "pickup" ? "#29e7ff" : "#ff2e88"; ctx.beginPath(); ctx.arc(x0 + q.x * k, y0 + q.y * k, 4 + Math.sin(this.r.t * 6), 0, Math.PI * 2); ctx.fill(); }
    }
    for (const b of game.barricades) { ctx.fillStyle = "#ffd23b"; ctx.fillRect(x0 + b.x * k, y0 + b.y * k, 3, 3); }
    for (const u of game.units) { ctx.fillStyle = CAST[u.kind].color; ctx.fillRect(x0 + u.car.x * k - 2, y0 + u.car.y * k - 2, 4, 4); }
    if (game.drone.active) { ctx.fillStyle = "#7dff6a"; ctx.beginPath(); ctx.arc(x0 + game.drone.x * k, y0 + game.drone.y * k, 2.5, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x0 + game.player.x * k, y0 + game.player.y * k, 3.5, 0, Math.PI * 2); ctx.fill();
  }

  drawMind(game) {
    const ctx = this.r.ctx, W = this.r.w;
    const m = game.maven, ju = game.juno;
    const x = W - 300, y = 120, w = 282;
    const rows = [
      ["MAVEN", "Doctrine " + m.doctrine + (m.doctrineSource === "live model" ? " (live model)" : "")],
      ["MAVEN", m.doctrineWhy],
      ["MAVEN", game.heat ? "Route guess from " + m.goalSource + ", " + m.predicted.length + " tiles" : "Patrol. Waiting for a reason."],
      ["JUNO", "Tension " + ju.tension.toFixed(2) + " / target " + ju.targetTension().toFixed(2)],
      ["JUNO", ju.lastPlan ? "Picked " + ju.lastPlan.type + ", time slack x" + ju.lastPlan.slack.toFixed(2) : "Planning first job"],
    ];
    ctx.fillStyle = "rgba(8,6,20,0.72)"; roundRect(ctx, x, y, w, 26 + rows.length * 17, 10); ctx.fill();
    ctx.strokeStyle = "rgba(185,140,255,0.6)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.textAlign = "left"; ctx.font = "900 11px Orbitron, sans-serif"; ctx.fillStyle = "#b98cff";
    ctx.fillText("AGENT MINDS  [M]", x + 12, y + 17);
    ctx.font = "500 11.5px Inter, sans-serif";
    rows.forEach(([who, txt], i) => {
      ctx.fillStyle = CAST[who].color; ctx.fillText(who, x + 12, y + 36 + i * 17);
      ctx.fillStyle = "#e6e1ff"; ctx.fillText(txt.slice(0, 40), x + 62, y + 36 + i * 17);
    });
  }
}

function glowText(ctx, text, x, y, color) {
  ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillText(text, x + 2, y + 2);
  ctx.shadowColor = color; ctx.shadowBlur = 12; ctx.fillStyle = color; ctx.fillText(text, x, y); ctx.shadowBlur = 0;
}

function wrap(ctx, text, x, y, maxW, lh, maxLines) {
  const words = text.split(" ");
  let line = "", n = 0;
  for (const wd of words) {
    const test = line ? line + " " + wd : wd;
    if (ctx.measureText(test).width > maxW && line) { ctx.fillText(line, x, y + n * lh); line = wd; n++; if (n >= maxLines) return; }
    else line = test;
  }
  if (line) ctx.fillText(line, x, y + n * lh);
}

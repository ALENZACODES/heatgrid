// World renderer: neon night city with extruded buildings, lights, particles and the agents' plans.
import { TILE, T, DISTRICTS } from "../core/city.js";
import { tileCenter } from "../core/nav.js";
import { CAST } from "../agents/characters.js";
import { roundRect, shade } from "./portrait.js";

export class Renderer {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext("2d");
    this.cam = { x: 0, y: 0, zoom: 1, shake: 0 };
    this.particles = [];
    this.skids = [];
    this.floaters = [];
    this.flash = 0;
    this.flashColor = "255,40,80";
    this.showMind = true;
    this.t = 0;
  }

  resize(w, h, dpr) {
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
    this.cv.style.width = w + "px"; this.cv.style.height = h + "px";
    this.w = w; this.h = h; this.dpr = dpr;
  }

  consume(game) {
    for (const e of game.events) {
      if (e.type === "crash") {
        this.cam.shake = Math.min(18, this.cam.shake + e.power / 40);
        for (let i = 0; i < Math.min(30, e.power / 12); i++) this.particles.push({ x: e.x, y: e.y, vx: (Math.random() - 0.5) * 500, vy: (Math.random() - 0.5) * 500, life: 0.5 + Math.random() * 0.4, max: 0.9, kind: "spark", c: e.cop ? "120,180,255" : "255,200,90" });
      }
      if (e.type === "cash") this.floaters.push({ x: e.x, y: e.y - 20, text: "+$" + e.amount, life: 2, c: "#7dff6a", big: true });
      if (e.type === "near") this.floaters.push({ x: e.x, y: e.y - 20, text: "NEAR MISS", life: 1.2, c: "#29e7ff" });
      if (e.type === "drift") this.floaters.push({ x: game.player.x, y: game.player.y - 30, text: "DRIFT x" + game.combo.toFixed(1), life: 1, c: "#ff2e88" });
      if (e.type === "heatUp") { this.flash = 1; this.flashColor = "255,40,60"; }
      if (e.type === "heatDown") { this.flash = 0.7; this.flashColor = "40,200,255"; }
      if (e.type === "pickup" || e.type === "checkpoint") { this.flash = 0.5; this.flashColor = "40,255,200"; }
      if (e.type === "barricade") for (let i = 0; i < 20; i++) this.particles.push({ x: e.x, y: e.y, vx: (Math.random() - 0.5) * 300, vy: (Math.random() - 0.5) * 300, life: 0.6, max: 0.6, kind: "spark", c: "255,220,60" });
    }
  }

  draw(game, dt) {
    const ctx = this.ctx, p = game.player;
    this.W = game.city.W;
    this.t += dt;
    // camera with velocity lead and speed zoom
    const lead = 0.35;
    const tx = p.x + p.vx * lead, ty = p.y + p.vy * lead;
    this.cam.x += (tx - this.cam.x) * Math.min(1, dt * 4);
    this.cam.y += (ty - this.cam.y) * Math.min(1, dt * 4);
    const sp = Math.hypot(p.vx, p.vy);
    const base = Math.min(this.w, this.h) < 700 ? 0.72 : 1;
    const wantZoom = base * (1.05 - Math.min(0.22, sp / 2200));
    this.cam.zoom += (wantZoom - this.cam.zoom) * Math.min(1, dt * 2);
    this.cam.shake *= Math.exp(-dt * 6);
    const sx = (Math.random() - 0.5) * this.cam.shake, sy = (Math.random() - 0.5) * this.cam.shake;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = "#07040f"; ctx.fillRect(0, 0, this.w, this.h);
    ctx.save();
    ctx.translate(this.w / 2 + sx, this.h / 2 + sy);
    ctx.scale(this.cam.zoom, this.cam.zoom);
    ctx.translate(-this.cam.x, -this.cam.y);
    const vw = this.w / this.cam.zoom / 2 + TILE * 2, vh = this.h / this.cam.zoom / 2 + TILE * 2;
    const x0 = Math.max(0, Math.floor((this.cam.x - vw) / TILE)), x1 = Math.min(game.city.W - 1, Math.floor((this.cam.x + vw) / TILE));
    const y0 = Math.max(0, Math.floor((this.cam.y - vh) / TILE)), y1 = Math.min(game.city.H - 1, Math.floor((this.cam.y + vh) / TILE));
    this.view = { x0, x1, y0, y1 };

    this.drawGround(game, x0, x1, y0, y1);
    this.drawSkids(ctx, dt, game);
    if (this.showMind) this.drawPlans(game);
    this.drawObjectives(game);
    this.drawBarricades(game);
    // update particle smoke from drifting cars
    this.emitSmoke(p, dt);
    for (const u of game.units) this.emitSmoke(u.car, dt);
    this.drawCars(game);
    this.drawParticles(dt);
    this.drawBuildings(game, x0, x1, y0, y1);
    this.drawPalms(game);
    this.drawDrone(game);
    this.drawLights(game);
    if (this.showMind) this.drawTags(game);
    this.drawFloaters(dt);
    ctx.restore();

    // post: flash, vignette, scanlines
    if (this.flash > 0) {
      ctx.fillStyle = "rgba(" + this.flashColor + "," + (this.flash * 0.25) + ")";
      ctx.fillRect(0, 0, this.w, this.h);
      this.flash = Math.max(0, this.flash - dt * 2);
    }
    if (game.heat >= 3) {
      const a = 0.08 + 0.06 * Math.sin(this.t * 8);
      const g = ctx.createRadialGradient(this.w / 2, this.h / 2, this.h * 0.3, this.w / 2, this.h / 2, this.h * 0.9);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, (Math.floor(this.t * 4) % 2 ? "rgba(255,30,60," : "rgba(40,90,255,") + a + ")");
      ctx.fillStyle = g; ctx.fillRect(0, 0, this.w, this.h);
    }
    const v = ctx.createRadialGradient(this.w / 2, this.h / 2, this.h * 0.35, this.w / 2, this.h / 2, this.h * 0.85);
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.55)");
    ctx.fillStyle = v; ctx.fillRect(0, 0, this.w, this.h);
  }

  drawGround(game, x0, x1, y0, y1) {
    const ctx = this.ctx, c = game.city, W = c.W;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const t = c.tiles[y * W + x];
      const px = x * TILE, py = y * TILE;
      if (t === T.ROAD) {
        ctx.fillStyle = "#1a1730"; ctx.fillRect(px, py, TILE, TILE);
        const L = x > 0 && c.tiles[y * W + x - 1] === T.ROAD, Rr = x < W - 1 && c.tiles[y * W + x + 1] === T.ROAD;
        const U = y > 0 && c.tiles[(y - 1) * W + x] === T.ROAD, D = y < c.H - 1 && c.tiles[(y + 1) * W + x] === T.ROAD;
        const n = L + Rr + U + D;
        ctx.fillStyle = "rgba(255,210,90,0.55)";
        if (n <= 2 && (L || Rr) && !(U || D)) for (let i = 6; i < TILE; i += 26) ctx.fillRect(px + i, py + TILE / 2 - 1.5, 13, 3);
        else if (n <= 2 && (U || D) && !(L || Rr)) for (let i = 6; i < TILE; i += 26) ctx.fillRect(px + TILE / 2 - 1.5, py + i, 3, 13);
        else if (n >= 3) {
          ctx.fillStyle = "rgba(255,255,255,0.12)";
          for (let i = 8; i < TILE - 8; i += 10) { if (U) ctx.fillRect(px + i, py + 2, 5, 9); if (D) ctx.fillRect(px + i, py + TILE - 11, 5, 9); if (L) ctx.fillRect(px + 2, py + i, 9, 5); if (Rr) ctx.fillRect(px + TILE - 11, py + i, 9, 5); }
        }
        // curb glow next to blocks
        ctx.fillStyle = "rgba(140,90,255,0.35)";
        if (!U) ctx.fillRect(px, py, TILE, 3); if (!D) ctx.fillRect(px, py + TILE - 3, TILE, 3);
        if (!L) ctx.fillRect(px, py, 3, TILE); if (!Rr) ctx.fillRect(px + TILE - 3, py, 3, TILE);
      } else if (t === T.PARK) {
        ctx.fillStyle = (x + y) % 2 ? "#0f2e22" : "#11342a"; ctx.fillRect(px, py, TILE, TILE);
        ctx.fillStyle = "rgba(125,255,106,0.08)"; ctx.fillRect(px + 10, py + 10, TILE - 20, TILE - 20);
      } else if (t === T.PLAZA) {
        ctx.fillStyle = "#241d3a"; ctx.fillRect(px, py, TILE, TILE);
        ctx.strokeStyle = "rgba(255,255,255,0.06)"; ctx.strokeRect(px + 0.5, py + 0.5, TILE / 2, TILE / 2); ctx.strokeRect(px + TILE / 2 + 0.5, py + TILE / 2 + 0.5, TILE / 2 - 1, TILE / 2 - 1);
      } else if (t === T.SAND) {
        ctx.fillStyle = "#4a3b3e"; ctx.fillRect(px, py, TILE, TILE);
        ctx.fillStyle = "rgba(255,190,140,0.12)"; ctx.fillRect(px, py, TILE, TILE / 2);
      } else if (t === T.WATER) {
        const g = 0.5 + 0.5 * Math.sin(this.t * 1.5 + x * 0.7 + y * 0.4);
        ctx.fillStyle = "#0a1c3c"; ctx.fillRect(px, py, TILE, TILE);
        ctx.fillStyle = "rgba(41,231,255," + (0.05 + g * 0.08) + ")";
        ctx.fillRect(px + 8, py + 20 + g * 10, TILE - 30, 2); ctx.fillRect(px + 30, py + 50 - g * 8, TILE - 40, 2);
        if (x === c.coast + 1) { ctx.fillStyle = "rgba(220,240,255," + (0.15 + g * 0.2) + ")"; ctx.fillRect(px, py, 4 + g * 6, TILE); }
      } else {
        ctx.fillStyle = "#0d0a18"; ctx.fillRect(px, py, TILE, TILE);
      }
    }
  }

  drawBuildings(game, x0, x1, y0, y1) {
    const ctx = this.ctx, c = game.city, W = c.W;
    const list = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x;
      if (c.tiles[i] !== T.BUILDING) continue;
      const cx = (x + 0.5) * TILE, cy = (y + 0.5) * TILE;
      list.push({ x, y, i, d: (cx - this.cam.x) ** 2 + (cy - this.cam.y) ** 2, h: c.height[i] });
    }
    list.sort((a, b) => b.d - a.d);
    for (const b of list) {
      const px = b.x * TILE, py = b.y * TILE;
      const h = b.h * 0.028;
      const ox = (px + TILE / 2 - this.cam.x) * h, oy = (py + TILE / 2 - this.cam.y) * h;
      const d = DISTRICTS[c.district[b.i]];
      // walls: quads between base and roof
      const bx = [px, px + TILE, px + TILE, px], by = [py, py, py + TILE, py + TILE];
      const wall = shade(d.roof, -16);
      for (let k = 0; k < 4; k++) {
        const k2 = (k + 1) % 4;
        ctx.fillStyle = k % 2 ? shade(wall, 10) : wall;
        ctx.beginPath(); ctx.moveTo(bx[k], by[k]); ctx.lineTo(bx[k2], by[k2]); ctx.lineTo(bx[k2] + ox, by[k2] + oy); ctx.lineTo(bx[k] + ox, by[k] + oy); ctx.closePath(); ctx.fill();
      }
      // window strips on the walls facing the camera
      ctx.fillStyle = "rgba(255,220,150,0.25)";
      const lit = (b.i * 2654435761) >>> 0;
      for (let f = 1; f < b.h + 1; f++) {
        if ((lit >> f) & 1) {
          const tt = f / (b.h + 1);
          ctx.fillRect(px + ox * tt + 8, py + oy * tt + (oy < 0 ? TILE : 0) - 1, TILE - 16, 2);
        }
      }
      // roof
      const rx = px + ox, ry = py + oy;
      ctx.fillStyle = d.roof; ctx.fillRect(rx, ry, TILE, TILE);
      ctx.fillStyle = "rgba(255,255,255,0.04)"; ctx.fillRect(rx + 6, ry + 6, TILE - 12, TILE - 12);
      if (lit % 5 === 0) { ctx.fillStyle = "#1a1626"; ctx.fillRect(rx + 14, ry + 16, 18, 14); ctx.fillStyle = "rgba(255,255,255,0.08)"; ctx.fillRect(rx + 14, ry + 16, 18, 3); }
      if (lit % 7 === 1) { ctx.fillStyle = d.color; ctx.globalAlpha = 0.6 + 0.4 * Math.sin(this.t * 3 + b.i); ctx.fillRect(rx + TILE - 22, ry + 10, 10, 4); ctx.globalAlpha = 1; }
      // neon edge where the block meets the street
      ctx.strokeStyle = d.color; ctx.globalAlpha = 0.55 + 0.12 * b.h / 7; ctx.lineWidth = 2;
      const nT = b.y > 0 && c.tiles[b.i - W] === T.BUILDING, nB = c.tiles[b.i + W] === T.BUILDING;
      const nL = c.tiles[b.i - 1] === T.BUILDING, nR = c.tiles[b.i + 1] === T.BUILDING;
      ctx.beginPath();
      if (!nT) { ctx.moveTo(rx, ry + 1); ctx.lineTo(rx + TILE, ry + 1); }
      if (!nB) { ctx.moveTo(rx, ry + TILE - 1); ctx.lineTo(rx + TILE, ry + TILE - 1); }
      if (!nL) { ctx.moveTo(rx + 1, ry); ctx.lineTo(rx + 1, ry + TILE); }
      if (!nR) { ctx.moveTo(rx + TILE - 1, ry); ctx.lineTo(rx + TILE - 1, ry + TILE); }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
  }

  drawPalms(game) {
    const ctx = this.ctx, v = this.view;
    for (const p of game.city.palms) {
      if (p.x < v.x0 * TILE || p.x > (v.x1 + 1) * TILE || p.y < v.y0 * TILE || p.y > (v.y1 + 1) * TILE) continue;
      const h = 0.05 * p.s;
      const ox = (p.x - this.cam.x) * h, oy = (p.y - this.cam.y) * h;
      ctx.strokeStyle = "#5a3d2a"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + ox, p.y + oy); ctx.stroke();
      const sway = Math.sin(this.t * 1.3 + p.x) * 0.1;
      ctx.fillStyle = "#1f8a4c";
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2 + sway;
        ctx.beginPath(); ctx.ellipse(p.x + ox + Math.cos(a) * 11 * p.s, p.y + oy + Math.sin(a) * 11 * p.s, 13 * p.s, 4 * p.s, a, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = "#2fbf6a"; ctx.beginPath(); ctx.arc(p.x + ox, p.y + oy, 4 * p.s, 0, Math.PI * 2); ctx.fill();
    }
  }

  emitSmoke(car, dt) {
    if (!car.drifting) return;
    const back = { x: car.x - Math.cos(car.a) * 12, y: car.y - Math.sin(car.a) * 12 };
    if (Math.random() < dt * 40) this.particles.push({ x: back.x, y: back.y, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30, life: 0.9, max: 0.9, kind: "smoke" });
    const nx = -Math.sin(car.a) * 7, ny = Math.cos(car.a) * 7;
    this.skids.push({ x: back.x + nx, y: back.y + ny, a: car.a, life: 6 }, { x: back.x - nx, y: back.y - ny, a: car.a, life: 6 });
    if (this.skids.length > 900) this.skids.splice(0, this.skids.length - 900);
  }

  drawSkids(ctx, dt) {
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    for (const s of this.skids) { s.life -= dt; ctx.globalAlpha = Math.max(0, Math.min(1, s.life / 3)) * 0.6; ctx.fillRect(s.x - 2, s.y - 2, 4, 4); }
    ctx.globalAlpha = 1;
    this.skids = this.skids.filter((s) => s.life > 0);
  }

  drawPlans(game) {
    const ctx = this.ctx, m = game.maven, c = game.city;
    // JUNO's planned route for the job
    const j = game.job;
    if (j && j.routes && j.stage === "go") {
      const r = j.routes[j.idx];
      if (r) this.dashPath(r, "rgba(41,231,255,0.55)", 6, [2, 16], -this.t * 40);
    }
    if (game.heat === 0) return;
    // MAVEN's prediction
    if (m.predicted.length > 1) {
      this.dashPath(m.predicted, "rgba(255,59,59,0.75)", 4, [14, 10], this.t * 60);
      const end = tileCenter(c, m.predicted[m.predicted.length - 1]);
      ctx.strokeStyle = "rgba(255,59,59,0.9)"; ctx.lineWidth = 3;
      const r = 18 + 4 * Math.sin(this.t * 6);
      ctx.beginPath(); ctx.arc(end.x, end.y, r, 0, Math.PI * 2); ctx.stroke();
    }
    for (const u of game.units) {
      if ((u.role === "INTERCEPT" || u.role === "AMBUSH" || u.role === "BLOCK") && u.targetTile >= 0) {
        const q = tileCenter(c, u.targetTile);
        const col = CAST[u.kind].color;
        ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.setLineDash([6, 6]);
        ctx.beginPath(); ctx.moveTo(u.car.x, u.car.y); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.setLineDash([]);
        // crosshair
        const r = 22;
        ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2);
        ctx.moveTo(q.x - r - 8, q.y); ctx.lineTo(q.x - r + 8, q.y); ctx.moveTo(q.x + r - 8, q.y); ctx.lineTo(q.x + r + 8, q.y);
        ctx.moveTo(q.x, q.y - r - 8); ctx.lineTo(q.x, q.y - r + 8); ctx.moveTo(q.x, q.y + r - 8); ctx.lineTo(q.x, q.y + r + 8);
        ctx.stroke();
      }
    }
    const d = game.drone;
    if (d.active && d.mode === "SEARCH" && d.anchor) {
      ctx.strokeStyle = "rgba(125,255,106,0.5)"; ctx.setLineDash([4, 10]); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(d.anchor.x, d.anchor.y, d.searchR, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }
  }

  dashPath(path, color, width, dash, offset) {
    const ctx = this.ctx, c = this.lastCity;
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.lineDashOffset = offset; ctx.lineCap = "round";
    ctx.beginPath();
    path.forEach((t, i) => { const x = (t % this.W + 0.5) * TILE, y = (((t / this.W) | 0) + 0.5) * TILE; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
  }

  drawObjectives(game) {
    const ctx = this.ctx, j = game.job;
    if (!j) return;
    const marks = [];
    if (j.stage === "pickup" && j.pickup >= 0) marks.push({ t: j.pickup, c: "#29e7ff", label: "PICKUP" });
    else j.stops.forEach((s, i) => { if (i >= j.idx) marks.push({ t: s, c: i === j.idx ? "#ff2e88" : "rgba(255,46,136,0.35)", label: j.stops.length > 1 ? "CP " + (i + 1) : "DROP" }); });
    for (const m of marks) {
      const q = tileCenter(game.city, m.t);
      const pulse = (this.t * 1.2) % 1;
      ctx.strokeStyle = m.c; ctx.lineWidth = 3; ctx.globalAlpha = 1 - pulse;
      ctx.beginPath(); ctx.arc(q.x, q.y, 18 + pulse * 40, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
      const g = ctx.createLinearGradient(q.x, q.y - 120, q.x, q.y);
      g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(1, m.c);
      ctx.fillStyle = g; ctx.globalAlpha = 0.5; ctx.fillRect(q.x - 10, q.y - 120, 20, 120); ctx.globalAlpha = 1;
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(this.t * 2);
      ctx.fillStyle = m.c; ctx.fillRect(-9, -9, 18, 18); ctx.restore();
      ctx.font = "bold 13px Orbitron, sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#fff";
      ctx.fillText(m.label, q.x, q.y - 30);
    }
  }

  drawBarricades(game) {
    const ctx = this.ctx;
    for (const b of game.barricades) {
      ctx.fillStyle = "#111"; ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.save(); ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); ctx.clip();
      ctx.fillStyle = "#ffd23b";
      for (let i = -b.h; i < b.w; i += 16) { ctx.beginPath(); ctx.moveTo(b.x + i, b.y + b.h); ctx.lineTo(b.x + i + 8, b.y + b.h); ctx.lineTo(b.x + i + 8 + b.h, b.y); ctx.lineTo(b.x + i + b.h, b.y); ctx.fill(); }
      ctx.restore();
      const on = Math.floor(this.t * 4) % 2;
      ctx.fillStyle = on ? "#ff3b3b" : "#ffd23b";
      ctx.beginPath(); ctx.arc(b.x + 6, b.y + 6, 4, 0, Math.PI * 2); ctx.arc(b.x + b.w - 6, b.y + b.h - 6, 4, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawCars(game) {
    for (const u of game.units) this.drawCar(u.car, "law", u.kind);
    this.drawCar(game.player, "player");
  }

  drawCar(car, kind, unit) {
    const ctx = this.ctx;
    ctx.save(); ctx.translate(car.x, car.y); ctx.rotate(car.a);
    const L = car.r * 2.7, Wd = car.r * 1.5;
    ctx.fillStyle = "rgba(0,0,0,0.45)"; ctx.beginPath(); ctx.ellipse(4, 5, L / 2 + 3, Wd / 2 + 3, 0, 0, Math.PI * 2); ctx.fill();
    if (kind === "player") {
      ctx.globalCompositeOperation = "lighter";
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, L * 0.9);
      g.addColorStop(0, "rgba(255,46,136,0.55)"); g.addColorStop(1, "rgba(255,46,136,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, L * 0.9, Wd * 1.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = "source-over";
    }
    const body = kind === "player" ? "#ff2e88" : unit === "BRICK" ? "#2a2a33" : "#e9ecf5";
    ctx.fillStyle = body; roundRect(ctx, -L / 2, -Wd / 2, L, Wd, 6); ctx.fill();
    if (kind === "law") { ctx.fillStyle = "#141828"; ctx.fillRect(-L / 2 + 4, -Wd / 2, L * 0.28, Wd); ctx.fillRect(L / 2 - 4 - L * 0.2, -Wd / 2, L * 0.2, Wd); ctx.fillStyle = CAST[unit].color; ctx.fillRect(-L / 2 + 2, -2, L - 4, 4); }
    else { ctx.fillStyle = "#29e7ff"; ctx.fillRect(-L / 2 + 3, -Wd / 2 + 2, L - 6, 2.5); ctx.fillRect(-L / 2 + 3, Wd / 2 - 4.5, L - 6, 2.5); }
    ctx.fillStyle = "#0b0d1a"; roundRect(ctx, -L * 0.12, -Wd / 2 + 3, L * 0.38, Wd - 6, 3); ctx.fill();
    ctx.fillStyle = "rgba(120,200,255,0.5)"; ctx.fillRect(L * 0.16, -Wd / 2 + 4, 4, Wd - 8);
    ctx.fillStyle = "#fff8d0"; ctx.fillRect(L / 2 - 3, -Wd / 2 + 1, 3, 4); ctx.fillRect(L / 2 - 3, Wd / 2 - 5, 3, 4);
    ctx.fillStyle = "#ff2030"; ctx.fillRect(-L / 2, -Wd / 2 + 1, 2, 4); ctx.fillRect(-L / 2, Wd / 2 - 5, 2, 4);
    if (kind === "law") {
      const on = Math.floor(this.t * 8 + car.x) % 2;
      ctx.fillStyle = on ? "#ff2040" : "#3070ff"; ctx.fillRect(-3, -Wd / 2 + 2, 5, Wd / 2 - 2);
      ctx.fillStyle = on ? "#3070ff" : "#ff2040"; ctx.fillRect(-3, 0, 5, Wd / 2 - 2);
    }
    ctx.restore();
  }

  drawDrone(game) {
    const d = game.drone, ctx = this.ctx;
    if (!d.active) return;
    const hgt = 70;
    ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.beginPath(); ctx.ellipse(d.x, d.y, 18, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = "lighter";
    const g = ctx.createRadialGradient(d.x, d.y, 0, d.x, d.y, 130);
    g.addColorStop(0, d.sees ? "rgba(200,255,200,0.35)" : "rgba(125,255,106,0.15)"); g.addColorStop(1, "rgba(125,255,106,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(d.x, d.y, 130, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    const x = d.x, y = d.y - hgt;
    ctx.strokeStyle = "#20253a"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x - 16, y - 16); ctx.lineTo(x + 16, y + 16); ctx.moveTo(x + 16, y - 16); ctx.lineTo(x - 16, y + 16); ctx.stroke();
    for (const [dx, dy] of [[-16, -16], [16, -16], [-16, 16], [16, 16]]) {
      ctx.fillStyle = "rgba(220,255,230,0.4)"; ctx.beginPath(); ctx.ellipse(x + dx, y + dy, 11, 3, this.t * 30 + dx, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "#2a3048"; ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#7dff6a"; ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
  }

  drawLights(game) {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = "lighter";
    const cars = [game.player, ...game.units.map((u) => u.car)];
    for (const car of cars) {
      const fx = Math.cos(car.a), fy = Math.sin(car.a);
      const g = ctx.createRadialGradient(car.x + fx * 20, car.y + fy * 20, 4, car.x + fx * 90, car.y + fy * 90, 110);
      g.addColorStop(0, "rgba(255,240,200,0.12)"); g.addColorStop(1, "rgba(255,240,200,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(car.x + fx * 16, car.y + fy * 16);
      ctx.arc(car.x, car.y, 170, car.a - 0.38, car.a + 0.38); ctx.closePath(); ctx.fill();
    }
    for (const u of game.units) {
      const on = Math.floor(this.t * 8 + u.car.x) % 2;
      const col = on ? "255,30,60" : "40,100,255";
      const g = ctx.createRadialGradient(u.car.x, u.car.y, 0, u.car.x, u.car.y, 90);
      g.addColorStop(0, "rgba(" + col + ",0.28)"); g.addColorStop(1, "rgba(" + col + ",0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(u.car.x, u.car.y, 90, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  drawTags(game) {
    const ctx = this.ctx;
    ctx.font = "bold 11px Orbitron, sans-serif"; ctx.textAlign = "center";
    for (const u of game.units) {
      const c = CAST[u.kind];
      const label = u.kind + " · " + u.role + (u.role === "INTERCEPT" && u.eta ? " +" + u.eta + "s" : "");
      const w = ctx.measureText(label).width + 12;
      ctx.fillStyle = "rgba(8,6,20,0.8)"; roundRect(ctx, u.car.x - w / 2, u.car.y - 40, w, 17, 5); ctx.fill();
      ctx.strokeStyle = c.color; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = c.color; ctx.fillText(label, u.car.x, u.car.y - 28);
      if (u.sees) { ctx.fillStyle = "#fff"; ctx.fillText("◉", u.car.x + w / 2 + 8, u.car.y - 28); }
    }
    const d = game.drone;
    if (d.active) { ctx.fillStyle = "#7dff6a"; ctx.fillText("OWL · " + d.mode, d.x, d.y - 100); }
  }

  drawParticles(dt) {
    const ctx = this.ctx;
    for (const p of this.particles) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94;
      const a = Math.max(0, p.life / p.max);
      if (p.kind === "smoke") { ctx.fillStyle = "rgba(200,190,230," + a * 0.18 + ")"; ctx.beginPath(); ctx.arc(p.x, p.y, 8 + (1 - a) * 18, 0, Math.PI * 2); ctx.fill(); }
      else { ctx.fillStyle = "rgba(" + p.c + "," + a + ")"; ctx.fillRect(p.x - 2, p.y - 2, 4, 4); }
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    if (this.particles.length > 500) this.particles.splice(0, this.particles.length - 500);
  }

  drawFloaters(dt) {
    const ctx = this.ctx;
    ctx.textAlign = "center";
    for (const f of this.floaters) {
      f.life -= dt; f.y -= dt * 40;
      ctx.globalAlpha = Math.min(1, f.life);
      ctx.font = (f.big ? "900 30px" : "bold 16px") + " Orbitron, sans-serif";
      ctx.fillStyle = "#000"; ctx.fillText(f.text, f.x + 2, f.y + 2);
      ctx.fillStyle = f.c; ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
    this.floaters = this.floaters.filter((f) => f.life > 0);
  }
}

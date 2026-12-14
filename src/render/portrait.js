// Procedural character portraits, drawn on a canvas. No image files needed.
import { CAST } from "../agents/characters.js";

export function drawPortrait(ctx, who, x, y, s, t = 0, talking = false) {
  const c = CAST[who];
  if (!c) return;
  ctx.save();
  ctx.translate(x, y);
  // card
  const g = ctx.createLinearGradient(0, 0, s, s);
  g.addColorStop(0, c.color); g.addColorStop(1, "#120a24");
  ctx.fillStyle = g;
  roundRect(ctx, 0, 0, s, s, s * 0.14); ctx.fill();
  ctx.save();
  roundRect(ctx, 0, 0, s, s, s * 0.14); ctx.clip();
  // scan lines
  ctx.globalAlpha = 0.12; ctx.fillStyle = "#000";
  for (let i = 0; i < s; i += 4) ctx.fillRect(0, i, s, 2);
  ctx.globalAlpha = 1;
  const cx = s / 2;
  if (c.hair === "drone") {
    // OWL is a drone: body, arms, rotors and one big eye
    ctx.strokeStyle = "#0d0d18"; ctx.lineWidth = s * 0.06;
    ctx.beginPath(); ctx.moveTo(s * 0.2, s * 0.3); ctx.lineTo(s * 0.8, s * 0.7); ctx.moveTo(s * 0.8, s * 0.3); ctx.lineTo(s * 0.2, s * 0.7); ctx.stroke();
    for (const [rx, ry] of [[0.2, 0.3], [0.8, 0.3], [0.2, 0.7], [0.8, 0.7]]) {
      ctx.fillStyle = "rgba(220,255,230,0.35)";
      ctx.beginPath(); ctx.ellipse(s * rx, s * ry, s * 0.15, s * 0.05, t * 20 + rx * 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "#1a1f2e"; ctx.beginPath(); ctx.arc(cx, s / 2, s * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c.color; ctx.shadowColor = c.color; ctx.shadowBlur = s * 0.2;
    ctx.beginPath(); ctx.arc(cx + Math.sin(t * 2) * s * 0.04, s / 2, s * 0.09, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  } else {
    // shoulders / jacket
    ctx.fillStyle = c.side === "law" ? "#141828" : "#1d0f2c";
    ctx.beginPath(); ctx.ellipse(cx, s * 1.02, s * 0.46, s * 0.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c.accent;
    ctx.fillRect(cx - s * 0.04, s * 0.74, s * 0.08, s * 0.3);
    if (c.side === "law") { ctx.beginPath(); ctx.arc(cx - s * 0.2, s * 0.86, s * 0.045, 0, Math.PI * 2); ctx.fill(); }
    // neck and head
    ctx.fillStyle = shade(c.skin, -20);
    ctx.fillRect(cx - s * 0.08, s * 0.58, s * 0.16, s * 0.14);
    ctx.fillStyle = c.skin;
    ctx.beginPath(); ctx.ellipse(cx, s * 0.44, s * 0.2, s * 0.24, 0, 0, Math.PI * 2); ctx.fill();
    // hair styles
    ctx.fillStyle = c.hair === "helmet" ? "#1c1c2c" : c.hair === "cap" ? "#202a4a" : "#16101e";
    if (c.hair === "bob") {
      ctx.beginPath(); ctx.ellipse(cx, s * 0.34, s * 0.24, s * 0.17, 0, Math.PI, 0); ctx.fill();
      ctx.fillRect(cx - s * 0.25, s * 0.32, s * 0.09, s * 0.28); ctx.fillRect(cx + s * 0.16, s * 0.32, s * 0.09, s * 0.28);
      ctx.fillStyle = c.accent; ctx.fillRect(cx + s * 0.16, s * 0.32, s * 0.09, s * 0.08);
    } else if (c.hair === "cap") {
      ctx.beginPath(); ctx.ellipse(cx, s * 0.3, s * 0.22, s * 0.13, 0, Math.PI, 0); ctx.fill();
      ctx.fillRect(cx - s * 0.24, s * 0.28, s * 0.36, s * 0.05);
      ctx.fillStyle = c.color; ctx.fillRect(cx - s * 0.05, s * 0.2, s * 0.1, s * 0.05);
    } else if (c.hair === "helmet") {
      ctx.beginPath(); ctx.ellipse(cx, s * 0.4, s * 0.25, s * 0.29, 0, Math.PI * 1.02, Math.PI * 1.98); ctx.lineTo(cx + s * 0.25, s * 0.55); ctx.lineTo(cx - s * 0.25, s * 0.55); ctx.fill();
      ctx.strokeStyle = c.color; ctx.lineWidth = s * 0.03; ctx.beginPath(); ctx.moveTo(cx, s * 0.12); ctx.lineTo(cx, s * 0.3); ctx.stroke();
    } else if (c.hair === "buzz") {
      ctx.beginPath(); ctx.ellipse(cx, s * 0.32, s * 0.2, s * 0.11, 0, Math.PI, 0); ctx.fill();
    } else if (c.hair === "headset") {
      ctx.beginPath(); ctx.ellipse(cx, s * 0.32, s * 0.22, s * 0.16, 0, Math.PI, 0); ctx.fill();
      ctx.fillRect(cx - s * 0.22, s * 0.3, s * 0.06, s * 0.2);
      ctx.strokeStyle = "#cfd6e6"; ctx.lineWidth = s * 0.025;
      ctx.beginPath(); ctx.arc(cx, s * 0.42, s * 0.25, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      ctx.fillStyle = "#cfd6e6"; ctx.fillRect(cx + s * 0.21, s * 0.38, s * 0.07, s * 0.12);
      ctx.beginPath(); ctx.moveTo(cx + s * 0.24, s * 0.5); ctx.quadraticCurveTo(cx + s * 0.2, s * 0.62, cx + s * 0.06, s * 0.6); ctx.stroke();
    }
    // eyes or visor
    if (c.visor) {
      ctx.fillStyle = c.accent; ctx.shadowColor = c.accent; ctx.shadowBlur = s * 0.15;
      roundRect(ctx, cx - s * 0.17, s * 0.38, s * 0.34, s * 0.09, s * 0.04); ctx.fill(); ctx.shadowBlur = 0;
    } else {
      const blink = Math.sin(t * 1.7 + cx) > 0.97 ? 0.2 : 1;
      ctx.fillStyle = "#0b0b14";
      ctx.beginPath(); ctx.ellipse(cx - s * 0.08, s * 0.43, s * 0.025, s * 0.03 * blink, 0, 0, Math.PI * 2); ctx.ellipse(cx + s * 0.08, s * 0.43, s * 0.025, s * 0.03 * blink, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#0b0b14"; ctx.lineWidth = s * 0.02;
      ctx.beginPath(); ctx.moveTo(cx - s * 0.13, s * 0.37); ctx.lineTo(cx - s * 0.04, s * (who === "HOUND" || who === "BRICK" ? 0.39 : 0.36)); ctx.moveTo(cx + s * 0.13, s * 0.37); ctx.lineTo(cx + s * 0.04, s * (who === "HOUND" || who === "BRICK" ? 0.39 : 0.36)); ctx.stroke();
    }
    // mouth
    const open = talking ? Math.abs(Math.sin(t * 18)) * s * 0.04 : 0;
    ctx.fillStyle = "#3a1420";
    ctx.beginPath(); ctx.ellipse(cx, s * 0.55, s * 0.06, s * 0.012 + open, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = c.color; ctx.lineWidth = Math.max(2, s * 0.04);
  roundRect(ctx, 1, 1, s - 2, s - 2, s * 0.14); ctx.stroke();
  ctx.restore();
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt)), g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt)), b = Math.max(0, Math.min(255, (n & 255) + amt));
  return "#" + ((r << 16) | (g << 8) | b).toString(16).padStart(6, "0");
}

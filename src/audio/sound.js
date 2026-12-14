// All sound is synthesized live with the Web Audio API: music, engine, sirens and effects. No audio files.
const PROG = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.intensity = 0; }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.7; this.master.connect(c.destination);
    this.music = c.createGain(); this.music.gain.value = 0.32; this.music.connect(this.master);
    this.sfx = c.createGain(); this.sfx.gain.value = 0.8; this.sfx.connect(this.master);
    // reverb-ish delay for the music
    const delay = c.createDelay(); delay.delayTime.value = 0.3;
    const fb = c.createGain(); fb.gain.value = 0.28;
    delay.connect(fb); fb.connect(delay); delay.connect(this.music);
    this.delay = delay;
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // engine
    this.eng = c.createOscillator(); this.eng.type = "sawtooth";
    this.eng2 = c.createOscillator(); this.eng2.type = "square";
    this.engF = c.createBiquadFilter(); this.engF.type = "lowpass"; this.engF.frequency.value = 400;
    this.engG = c.createGain(); this.engG.gain.value = 0.0;
    this.eng.connect(this.engF); this.eng2.connect(this.engF); this.engF.connect(this.engG); this.engG.connect(this.sfx);
    this.eng.start(); this.eng2.start();
    // siren
    this.sir = c.createOscillator(); this.sir.type = "triangle";
    this.sirG = c.createGain(); this.sirG.gain.value = 0;
    this.sir.connect(this.sirG); this.sirG.connect(this.sfx); this.sir.start();
    this.step = 0; this.next = c.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 50);
  }

  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.7; }

  schedule() {
    const c = this.ctx, spb = 60 / 104 / 4;
    while (this.next < c.currentTime + 0.2) {
      const s = this.step % 64, bar = Math.floor(s / 16), beat = s % 16;
      const chord = PROG[bar];
      const t = this.next;
      if (beat % 4 === 0) this.kick(t);
      if (beat % 8 === 4) this.snare(t);
      if (beat % 2 === 1) this.hat(t, this.intensity > 0.3 ? 0.07 : 0.04);
      if (beat % 2 === 0) this.note(mtof(chord[0] - 24 + (beat % 4 === 2 ? 12 : 0)), t, spb * 1.6, "sawtooth", 0.16, 700, this.music);
      if (beat === 0) for (const n of chord) this.note(mtof(n), t, spb * 15, "triangle", 0.05, 1600, this.music, true);
      if (this.intensity > 0.25) {
        const arp = [0, 1, 2, 1, 2, 0, 1, 2];
        this.note(mtof(chord[arp[beat % 8]] + 12), t, spb * 0.9, "square", 0.035 + this.intensity * 0.03, 2400, this.delay);
      }
      this.next += spb; this.step++;
    }
  }

  note(f, t, dur, type, vol, cut, dest, slow = false) {
    const c = this.ctx;
    const o = c.createOscillator(), g = c.createGain(), fl = c.createBiquadFilter();
    o.type = type; o.frequency.value = f; fl.type = "lowpass"; fl.frequency.value = cut;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + (slow ? 0.4 : 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(fl); fl.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  kick(t) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o.connect(g); g.connect(this.music); o.start(t); o.stop(t + 0.3);
  }
  burst(t, dur, vol, freq, type, dest) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest || this.music); s.start(t); s.stop(t + dur + 0.05);
  }
  snare(t) { this.burst(t, 0.18, 0.25, 1800, "bandpass"); }
  hat(t, v) { this.burst(t, 0.05, v, 8000, "highpass"); }

  update(game) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const sp = Math.hypot(game.player.vx, game.player.vy);
    this.eng.frequency.setTargetAtTime(38 + sp * 0.16, now, 0.05);
    this.eng2.frequency.setTargetAtTime(19 + sp * 0.08, now, 0.05);
    this.engF.frequency.setTargetAtTime(300 + sp * 2.2, now, 0.05);
    this.engG.gain.setTargetAtTime(game.state === "play" ? 0.05 + Math.min(0.08, sp / 5000) : 0, now, 0.1);
    let near = 1e9;
    for (const u of game.units) near = Math.min(near, Math.hypot(u.car.x - game.player.x, u.car.y - game.player.y));
    const sv = game.heat > 0 && game.state === "play" ? Math.max(0, 1 - near / 900) * 0.07 : 0;
    this.sir.frequency.setTargetAtTime(Math.floor(now * 2.2) % 2 ? 960 : 720, now, 0.04);
    this.sirG.gain.setTargetAtTime(sv, now, 0.1);
    this.intensity = Math.min(1, game.heat / 4);
    for (const e of game.events) this.event(e);
  }

  event(e) {
    const t = this.ctx.currentTime;
    if (e.type === "crash") this.burst(t, 0.25 + Math.min(0.4, e.power / 1200), Math.min(0.6, e.power / 900), 900, "lowpass", this.sfx);
    if (e.type === "cash") [0, 4, 7, 12].forEach((n, i) => this.note(mtof(72 + n), t + i * 0.07, 0.3, "triangle", 0.15, 5000, this.sfx));
    if (e.type === "pickup" || e.type === "checkpoint") [0, 7].forEach((n, i) => this.note(mtof(76 + n), t + i * 0.06, 0.2, "square", 0.08, 4000, this.sfx));
    if (e.type === "radio") { this.burst(t, 0.06, 0.06, 2500, "bandpass", this.sfx); this.note(1200, t + 0.02, 0.05, "square", 0.03, 3000, this.sfx); }
    if (e.type === "heatUp") [0, 0.18].forEach((d, i) => this.note(i ? 660 : 880, t + d, 0.16, "sawtooth", 0.08, 3000, this.sfx));
    if (e.type === "heatDown") [0, 0.12].forEach((d, i) => this.note(i ? 880 : 660, t + d, 0.16, "triangle", 0.08, 3000, this.sfx));
    if (e.type === "near") this.burst(t, 0.3, 0.15, 3000, "bandpass", this.sfx);
    if (e.type === "barricade") this.note(110, t, 0.3, "square", 0.12, 600, this.sfx);
    if (e.type === "over") [0, 3, 7, 10].forEach((n, i) => this.note(mtof(57 - n), t + i * 0.15, 0.5, "sawtooth", 0.1, 1500, this.sfx));
  }
}

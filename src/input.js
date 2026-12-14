// Keyboard, gamepad and touch input merged into one control state.
export class Input {
  constructor() {
    this.keys = new Set();
    this.touch = { throttle: 0, steer: 0, handbrake: false };
    this.pressed = new Set();
    addEventListener("keydown", (e) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener("keyup", (e) => this.keys.delete(e.code));
    addEventListener("blur", () => this.keys.clear());
    this.padPrev = {};
  }
  wasPressed(code) { const h = this.pressed.has(code); return h; }
  endFrame() { this.pressed.clear(); }
  read() {
    const k = this.keys;
    let throttle = (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0);
    let steer = (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) - (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0);
    let handbrake = k.has("Space") || k.has("ShiftLeft");
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const ax = p.axes[0] || 0;
      if (Math.abs(ax) > 0.15) steer = ax;
      const rt = p.buttons[7]?.value || 0, lt = p.buttons[6]?.value || 0;
      if (rt > 0.05 || lt > 0.05) throttle = rt - lt;
      if (p.buttons[0]?.pressed) throttle = Math.max(throttle, 1);
      if (p.buttons[1]?.pressed || p.buttons[5]?.pressed) handbrake = true;
      const map = { 9: "Enter", 3: "KeyM", 8: "KeyR" };
      for (const [b, code] of Object.entries(map)) { const on = p.buttons[b]?.pressed; if (on && !this.padPrev[b]) this.pressed.add(code); this.padPrev[b] = on; }
    }
    if (this.touch.active) { throttle = this.touch.throttle; steer = this.touch.steer; handbrake = this.touch.handbrake; }
    return { throttle, steer, handbrake };
  }
  bindTouch(root) {
    const btns = root.querySelectorAll("[data-touch]");
    const state = {};
    const upd = () => {
      this.touch.active = true;
      this.touch.throttle = (state.gas ? 1 : 0) - (state.brake ? 1 : 0);
      this.touch.steer = (state.right ? 1 : 0) - (state.left ? 1 : 0);
      this.touch.handbrake = !!state.drift;
    };
    btns.forEach((b) => {
      const k = b.dataset.touch;
      const on = (e) => { e.preventDefault(); state[k] = true; b.classList.add("on"); upd(); };
      const off = (e) => { e.preventDefault(); state[k] = false; b.classList.remove("on"); upd(); };
      b.addEventListener("pointerdown", on); b.addEventListener("pointerup", off); b.addEventListener("pointerleave", off); b.addEventListener("pointercancel", off);
    });
  }
}

// Optional live language model for MAVEN's doctrine and JUNO's briefings.
// The game ships with no key. A player can paste their own key in Settings; it stays in their browser.
// Every call has a short timeout and the offline planner takes over if anything fails.
const SYSTEM_MAVEN = "You are MAVEN, the police dispatch brain in a neon arcade driving game. You get a JSON snapshot of the chase. Choose one doctrine: PRESSURE (all units chase), NET (interceptors cut ahead on the predicted route), AMBUSH (hold the known destination). Reply with JSON only: {\"doctrine\":\"PRESSURE|NET|AMBUSH\",\"why\":\"under 8 words\",\"line\":\"one short radio line, under 14 words, no names of real places\"}.";
const SYSTEM_JUNO = "You are JUNO, a calm, witty getaway fixer in a neon arcade driving game. Write one radio briefing line for the job, under 22 words. Mention the pickup or drop street if given. Plain text only, no quotes.";

export class Brain {
  constructor(cfg) {
    this.cfg = cfg || {};
    this.ready = !!(this.cfg.key && this.cfg.provider);
    this.calls = 0; this.fails = 0; this.lastMs = 0;
  }

  async ask(system, user, json) {
    const { provider, key, model } = this.cfg;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    const t0 = performance.now();
    try {
      let text = "";
      if (provider === "gemini") {
        const m = model || "gemini-2.5-flash";
        const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(m) + ":generateContent", {
          method: "POST", signal: ctrl.signal,
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }], generationConfig: { temperature: 0.9, maxOutputTokens: 200, responseMimeType: json ? "application/json" : "text/plain", thinkingConfig: { thinkingBudget: 0 } } }),
        });
        if (!r.ok) throw new Error("http " + r.status);
        const d = await r.json();
        text = d.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "";
      } else if (provider === "openrouter") {
        const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST", signal: ctrl.signal,
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + key, "X-Title": "HEATGRID" },
          body: JSON.stringify({ model: model || "nvidia/nemotron-3.5-lightning:free", temperature: 0.9, max_tokens: 200, reasoning: { enabled: false }, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
        });
        if (!r.ok) throw new Error("http " + r.status);
        const d = await r.json();
        text = d.choices?.[0]?.message?.content || "";
      }
      this.calls++; this.lastMs = Math.round(performance.now() - t0);
      return text.trim();
    } catch (e) {
      this.fails++;
      if (this.fails >= 3 && this.calls === 0) this.ready = false; // bad key: stop trying
      throw e;
    } finally { clearTimeout(timer); }
  }

  async doctrine(situation) {
    const txt = await this.ask(SYSTEM_MAVEN, JSON.stringify(situation), true);
    const m = txt.match(/\{[\s\S]*\}/);
    if (!m) return null;
    const o = JSON.parse(m[0]);
    return { doctrine: String(o.doctrine || "").toUpperCase(), why: clean(o.why, 60), line: clean(o.line, 110) };
  }

  async briefing(ctx) {
    return clean(await this.ask(SYSTEM_JUNO, JSON.stringify(ctx), false), 150);
  }
}

function clean(s, n) { return String(s || "").replace(/[\r\n]+/g, " ").replace(/["]/g, "").trim().slice(0, n); }

export function loadBrainConfig() {
  try { return JSON.parse(localStorage.getItem("heatgrid.brain") || "null"); } catch { return null; }
}
export function saveBrainConfig(cfg) {
  if (!cfg || !cfg.key) localStorage.removeItem("heatgrid.brain");
  else localStorage.setItem("heatgrid.brain", JSON.stringify(cfg));
}

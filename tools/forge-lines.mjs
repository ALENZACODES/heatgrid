// Build-time line forge: asks Gemini for extra radio lines in each character's voice,
// checks every line, and writes src/data/lines.json. The game never needs a key at runtime.
// Usage: OPENROUTER_API_KEY=... node tools/forge-lines.mjs   (free ":free" models)
//    or: GEMINI_API_KEY=... FORGE_PROVIDER=gemini node tools/forge-lines.mjs
import { writeFileSync } from "node:fs";
import { BASE_LINES, CAST } from "../src/agents/characters.js";

const PROVIDER = process.env.FORGE_PROVIDER || "openrouter";
const key = PROVIDER === "gemini" ? process.env.GEMINI_API_KEY : process.env.OPENROUTER_API_KEY;
if (!key) { console.error("Set an API key first."); process.exit(1); }
const MODEL = process.env.FORGE_MODEL || (PROVIDER === "gemini" ? "gemini-2.5-flash" : "meta-llama/llama-3.3-70b-instruct:free");
const BANNED = /\b(gta|rockstar|vice city|los santos|leonida|liberty city|ai|artificial|kill|blood)\b/i;

async function ask(prompt) {
  if (PROVIDER !== "gemini") {
    const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key, "X-Title": "HEATGRID line forge" },
      body: JSON.stringify({ model: MODEL, temperature: 1.0, messages: [{ role: "user", content: prompt + " Output only the JSON array." }] }),
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const d = await r.json();
    const txt = d.choices[0].message.content;
    return JSON.parse(txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1));
  }
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + MODEL + ":generateContent", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 1.0, responseMimeType: "application/json", thinkingConfig: { thinkingBudget: 0 } } }),
  });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const d = await r.json();
  return JSON.parse(d.candidates[0].content.parts.map((p) => p.text).join(""));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function askRetry(prompt) {
  for (let i = 0; i < 5; i++) {
    try { return await ask(prompt); } catch (e) { console.error("retry", i + 1, e.message); await sleep(6000 * (i + 1)); }
  }
  return {};
}

const out = { _meta: { tool: "tools/forge-lines.mjs", provider: PROVIDER, model: MODEL, date: new Date().toISOString().slice(0, 10), note: "Lines are checked for length, placeholders and banned words before they are saved." } };
let kept = 0, dropped = 0;
for (const who of Object.keys(BASE_LINES)) {
  const events = Object.keys(BASE_LINES[who]);
  const spec = events.map((ev) => {
    const ex = BASE_LINES[who][ev];
    const slots = [...new Set(ex.join(" ").match(/\{\w+\}/g) || [])];
    return '"' + ev + '": examples ' + JSON.stringify(ex) + (slots.length ? ", allowed placeholders " + slots.join(" ") : ", no placeholders");
  }).join("; ");
  const prompt = "You write radio chatter for " + who + " (" + CAST[who].role + ": " + CAST[who].blurb + ") in an original neon arcade getaway driving game set in a made-up coastal city. For each event key below, write 5 new lines that match the tone of the examples. Each line under 14 words. Use placeholders only exactly as listed. No real places, brands or other games. Events: " + spec + ". Reply with a JSON object mapping each event key to an array of strings.";
  const res = await askRetry(prompt);
  out[who] = {};
  for (const ev of events) {
    const slots = [...new Set(BASE_LINES[who][ev].join(" ").match(/\{\w+\}/g) || [])];
    const lines = Array.isArray(res[ev]) ? res[ev] : [];
    out[who][ev] = lines.map(String).filter((s) => {
      const used = s.match(/\{\w+\}/g) || [];
      const good = s.length >= 6 && s.length <= 95 && !BANNED.test(s) && used.every((u) => slots.includes(u)) && !s.includes("\n");
      good ? kept++ : dropped++;
      return good;
    }).map((s) => s.replace(/\u2014/g, ",").trim());
  }
  await sleep(3000);
}
out._meta.kept = kept; out._meta.dropped = dropped;
writeFileSync(new URL("../src/data/lines.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
console.log("kept", kept, "dropped", dropped);

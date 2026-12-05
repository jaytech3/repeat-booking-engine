// Weekly refresh: pull new public Play Store reviews, code them, and write data.json and REPORT.md.
import fs from "fs";
import gplay from "google-play-scraper";
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const { classify } = require("../rules.js");
const API = "https://fix-or-call.vercel.app/api/engine";

const data = JSON.parse(fs.readFileSync("data.json", "utf8"));
// Bump the ?v= tag in index.html after a refresh so browsers fetch the new data.
const seen = new Set(data.map((r) => r.id));

let fresh = [], token = null;
for (let i = 0; i < 5; i++) {
  const r = await gplay.reviews({ appId: "com.urbanclap.urbanclap", lang: "en", country: "in", sort: gplay.sort.NEWEST, num: 200, paginate: true, nextPaginationToken: token });
  fresh.push(...r.data); token = r.nextPaginationToken; if (!token) break;
}
const words = (t) => (t || "").trim().split(/\s+/).length;
const add = fresh.filter((x) => x.text && words(x.text) >= 12 && !seen.has(x.id.slice(0, 8))).map((x) => {
  const c = classify(x.text);
  return { id: x.id.slice(0, 8), s: x.score, d: new Date(x.date).toISOString().slice(0, 10), t: x.text.replace(/\s+/g, " ").slice(0, 320), sc: c.scope, c: c.categories, th: c.themes, w: 1, src: "Play Store" };
});

for (let i = 0; i < add.length; i += 10) {
  const batch = add.slice(i, i + 10);
  try {
    const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: "code", reviews: batch.map((x) => ({ id: x.id, text: x.t })) }) });
    const j = await r.json();
    for (const c of j.codes || []) {
      const row = batch.find((x) => x.id === c.id);
      if (row) row.a = { s: c.scope, c: c.category, t: c.themes || [], al: c.alternative || "none", in: c.intent || "unclear" };
    }
  } catch (e) { console.log("coding failed for a batch", e.message); }
  await new Promise((r) => setTimeout(r, 1500));
}

const all = data.concat(add);
const ps = all.filter((r) => r.src === "Play Store");
const core = ps.filter((r) => r.a && r.a.s === "core");
const stop = core.filter((r) => r.a.in === "stopping").length;
const counts = {}; core.forEach((r) => r.a.t.forEach((t) => (counts[t] = (counts[t] || 0) + 1)));
const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
const today = new Date().toISOString().slice(0, 10);
fs.writeFileSync("data.json", "[\n" + all.map((r) => JSON.stringify(r)).join(",\n") + "\n]");
fs.writeFileSync("REPORT.md", `# Weekly report, ${today}\n\n- New detailed reviews this run: ${add.length}\n- Core-service reviews coded in total: ${core.length}\n- Share saying they are stopping: ${(100 * stop / core.length).toFixed(1)}%\n\nTop themes:\n${top.map(([t, n]) => `- ${t}: ${n}`).join("\n")}\n`);
const idx = fs.readFileSync("index.html", "utf8").replace(/data\.json\?v=\d+/, "data.json?v=" + today.replace(/-/g, ""));
fs.writeFileSync("index.html", idx);
console.log("added", add.length);

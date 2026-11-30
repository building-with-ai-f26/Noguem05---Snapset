// Photo test (Build 4, Track A): sends labeled photos to the app's real identifyMachine()
// and scores each answer with the 4-rule rubric. REAL AI CALLS: costs money, ask first.
// Never touches the database.
//
//   node scripts/eval-photos.js <photo folder> [--passes 3] [--stop 0.10] [--model id]
//        [--only file1,file2] [--reasoning] [--out results.json]
//
// The photo folder holds photos already shrunk the way the page does (longest side 1536px,
// JPEG 80%), named as in evals/photo-labels.json. Photos are private, so they aren't in the repo.
const fs = require("fs");
const path = require("path");

const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const folder = args[0];
if (!folder || folder.startsWith("--")) { console.error("Usage: node scripts/eval-photos.js <photo folder> [options]"); process.exit(1); }
const PASSES = Number(flag("--passes", 3));
const STOP_AT = Number(flag("--stop", 0.10)); // stop before spending more than this ($)
const only = flag("--only", "") ? flag("--only").split(",") : null;
const out = flag("--out", null);

const overrides = {};
if (flag("--model")) overrides.model = flag("--model");
if (args.includes("--reasoning")) overrides.reasoning = { enabled: true }; // the app turns it off

const { identifyMachine } = require("../server.js"); // loads .env too

// identifyMachine logs "... (cost: $X)": read the cost from that line instead of printing it
let lastCost = null;
const log = console.log;
console.log = (...a) => { const m = a.join(" ").match(/cost: \$([\d.eE-]+)/); if (m) lastCost = Number(m[1]); else log(...a); };

// ---- The 4 rules ----
// 1. names the right machine  2. never confidently wrong  3. non-machines say so  4. <5s and <1 cent
function score(item, answer, ms, cost) {
  const isMachinePhoto = item.accept.length > 0;
  const r = {
    r1: isMachinePhoto ? item.accept.includes(answer.machine) : null,
    r2: !answer.machine || item.accept.includes(answer.machine),
    r3: isMachinePhoto ? null : answer.notMachine === true,
    r4: !answer.error && ms < 5000 && (cost ?? 0) < 0.01,
    // Partial credit for rule 1: unsure, but the right machine is one tap away in the top 3
    inTop3: isMachinePhoto && !answer.machine && answer.suggestions.some((s) => item.accept.includes(s)),
  };
  r.pass = (r.r1 ?? r.r3) && r.r2 && r.r4;
  return r;
}

function describe(a) {
  if (a.error) return "ERROR";
  if (a.machine) return a.machine;
  if (a.notMachine) return "not a machine";
  return `unsure: ${a.suggestions.join(" / ") || "-"}`;
}

(async () => {
  let labels = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "evals", "photo-labels.json"), "utf8"));
  if (only) labels = labels.filter((l) => only.includes(l.file));
  const results = [];
  let total = 0;
  outer: for (let pass = 1; pass <= PASSES; pass++) {
    for (const item of labels) {
      if (total >= STOP_AT) { log(`STOPPED: spent $${total.toFixed(4)} (limit $${STOP_AT})`); break outer; }
      const image = "data:image/jpeg;base64," + fs.readFileSync(path.join(folder, item.file)).toString("base64");
      lastCost = null;
      const t0 = Date.now();
      let answer;
      try {
        answer = await identifyMachine(image, overrides);
      } catch (e) {
        answer = { machine: null, suggestions: [], notMachine: false, error: String(e.message).slice(0, 150) };
      }
      const ms = Date.now() - t0;
      total += lastCost || 0;
      const s = score(item, answer, ms, lastCost);
      results.push({ round: pass, file: item.file, kind: item.kind, accept: item.accept, answer, ms, cost: lastCost, ...s });
      log(`${pass} | ${item.file.padEnd(44)} | ${(s.pass ? "PASS " : "fail ") + describe(answer).padEnd(52)} | ` +
        `${(ms / 1000).toFixed(1)}s | $${lastCost ?? "?"} | label "${answer.label ?? ""}"${answer.error ? " | " + answer.error : ""}`);
    }
  }

  // ---- Summary ----
  const n = (arr, f) => arr.filter(f).length;
  const pct = (a, b) => `${a}/${b} (${b ? Math.round((100 * a) / b) : 0}%)`;
  const m = results.filter((x) => x.accept.length), adv = results.filter((x) => !x.accept.length);
  const ms = results.map((x) => x.ms).sort((a, b) => a - b);
  log("\nRule 1 right machine          ", pct(n(m, (x) => x.r1), m.length), " | right one in top 3 when unsure:", n(m, (x) => x.inTop3));
  log("Rule 2 never confidently wrong", pct(n(results, (x) => x.r2), results.length));
  log("Rule 3 says 'not a machine'   ", pct(n(adv, (x) => x.r3), adv.length));
  log("Rule 4 <5s and <1 cent        ", pct(n(results, (x) => x.r4), results.length), " | <5s:", n(results, (x) => x.ms < 5000));
  log("ALL 4 RULES                   ", pct(n(results, (x) => x.pass), results.length));
  for (const k of ["normal", "messy", "adversarial"]) {
    const s = results.filter((x) => x.kind === k);
    if (s.length) log(`   ${k.padEnd(12)}`, pct(n(s, (x) => x.pass), s.length));
  }
  log(`Median ${(ms[Math.floor(ms.length / 2)] / 1000).toFixed(1)}s, slowest ${(ms.at(-1) / 1000).toFixed(1)}s. ` +
    `Total cost $${total.toFixed(4)} for ${results.length} calls.`);
  if (out) fs.writeFileSync(out, JSON.stringify(results, null, 2));
})();

// train-emote.mjs — trains the on-device emote n-gram for the 13-option EFK-1 question (dataset v2).
//   node sysrouter/bench/train-emote.mjs            (data/v2: the reviewed dataset; writes the shipped model)
//   node sysrouter/bench/train-emote.mjs --draft    (data/v2-draft: unreviewed drafts; writes to results/draft/ only)
//
// What it does, in order, all deterministic (fixed seed, fixed order):
//  1. Features: feature set 2 (words in any script, ! ? …, capitals, repeats) with speaker tags (D-24),
//     hashed into DIM columns (src/s1-ngram.js `features`, the same function the engine runs).
//  2. Model: multinomial logistic regression, class-balanced, L2, plain SGD.
//  3. Hyperparameters chosen by out-of-fold log loss (5 folds, grouped so a line and its plain variant stay
//     together). There is no held-out split (B, 2026-12-13): this is the MVP pace car and offline fallback,
//     trained on every reviewed line; the held-out test of emote is the Workshop's simulation ratings.
//  4. Calibration: one temperature that minimises out-of-fold log loss, so a stated 0.8 is right about
//     80% of the time on lines the model did not see.
//  5. Gate: fitted on the out-of-fold scores, the way bench/report.mjs fits every gate: the lowest top
//     probability at which wrong faces stay within TARGET of all tuning lines. 1f610 (neutral) shows nothing new.
//  6. Cross-validated report, on the original lines (not their plain variants), each scored by a model that
//     never saw it: accuracy, macro-F1, by speaker, calibration error, what the gate lets through, and the
//     most common confusions. Written to results/emote-ngram.json and results/EMOTE-NGRAM.md.
//  7. Files: models/emote.ngram.json (core and bench), the plugin's engine with the model inlined
//     (ext/emote/engines/ngram.js), and the gate in models/gates.json under the capability "emote/read".

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { ROOT } from "./lib.mjs";
import { features } from "../src/s1-ngram.js";
import { engineSource } from "./emote-engine.mjs";

const draft = process.argv.includes("--draft");
const DATA = ROOT + (draft ? "data/v2-draft/emote.jsonl" : "data/v2/emote.jsonl");
if (!existsSync(DATA)) { console.error("train-emote: " + DATA + " is missing. Run data/build-emote.mjs" + (draft ? " --draft" : "") + " first."); process.exit(2); }
const manifest = JSON.parse(readFileSync(ROOT + "ext/emote/plugin.json", "utf8"));
const question = manifest.capabilities.find((c) => c.id === "emote/read").steps[0].question;
const classes = Object.keys(question.criteria), C = classes.length, NONE = "1f610";
const DIM = 16384, FOLDS = 5, FEAT = 2, ROLES = ["person", "creature"], TARGET = 0.05, VERSION = "emote.ngram-v2";
const rows = readFileSync(DATA, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const tune = rows;   // every row trains the shipped model; the figures below are out of fold
for (const r of rows) if (!classes.includes(r.label)) throw new Error("label not in the question: " + r.label);
const foldOf = (r) => parseInt(createHash("sha1").update("fold:" + (r.of || r.text)).digest("hex").slice(0, 8), 16) % FOLDS;
const featOf = (r) => features(r.text, DIM, r.from, FEAT);

// ---- the model ----
function fit(X, y, epochs, lr, l2) {
  const W = Array.from({ length: C }, () => new Float32Array(DIM)), b = new Float32Array(C), n = new Array(C).fill(0);
  for (const c of y) n[c]++;
  const wt = n.map((k) => k ? X.length / (C * k) : 0);
  let seed = 12345; const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const order = X.map((_, i) => i);
  for (let ep = 0; ep < epochs; ep++) {
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const step = lr / (1 + ep * 0.15);
    for (const i of order) {
      const x = X[i], p = softmax(logits(W, b, x));
      for (let c = 0; c < C; c++) {
        const g = (p[c] - (y[i] === c ? 1 : 0)) * wt[y[i]], w = W[c];
        for (let k = 0; k < x.idx.length; k++) { const j = x.idx[k]; w[j] -= step * (g * x.val[k] + l2 * w[j]); }
        b[c] -= step * g;
      }
    }
  }
  return { W, b };
}
function logits(W, b, x) { const z = new Array(C); for (let c = 0; c < C; c++) { let s = b[c]; const w = W[c]; for (let k = 0; k < x.idx.length; k++) s += w[x.idx[k]] * x.val[k]; z[c] = s; } return z; }
function softmax(z) { const m = Math.max(...z), e = z.map((v) => Math.exp(v - m)), s = e.reduce((a, v) => a + v, 0); return e.map((v) => v / s); }
const logLoss = (Z, y, t) => { let l = 0; for (let i = 0; i < Z.length; i++) l -= Math.log(softmax(Z[i].map((v) => v / t))[y[i]] + 1e-12); return l / Z.length; };
function temperature(Z, y) { let best = 1, bl = Infinity; for (let t = 0.05; t <= 5; t *= 1.04) { const l = logLoss(Z, y, t); if (l < bl) { bl = l; best = t; } } return Math.round(best * 1000) / 1000; }

// int8 weights with one scale per class, exactly as the engine reads them (s1-ngram `unpack`)
function quantize(m) {
  const bytes = new Int8Array(C * DIM), scale = [];
  for (let c = 0; c < C; c++) { let mx = 0; for (const v of m.W[c]) mx = Math.max(mx, Math.abs(v)); const s = (mx || 1) / 127; scale.push(s); for (let j = 0; j < DIM; j++) bytes[c * DIM + j] = Math.round(m.W[c][j] / s); }
  return { b: Array.from(m.b, (v) => Math.round(v * 1e5) / 1e5), scale, w: Buffer.from(bytes.buffer).toString("base64") };
}
// the quantized model's logits, so every reported number is from the weights that ship
function qlogits(q, x) {
  const w = new Int8Array(Buffer.from(q.w, "base64").buffer.slice(0)), z = new Array(C);
  for (let c = 0; c < C; c++) { let s = q.b[c]; for (let k = 0; k < x.idx.length; k++) s += w[c * DIM + x.idx[k]] * q.scale[c] * x.val[k]; z[c] = s; }
  return z;
}

// ---- 1-4: features, hyperparameters, out-of-fold scores, temperature ----
const X = tune.map(featOf), y = tune.map((r) => classes.indexOf(r.label)), fold = tune.map(foldOf);
function oof(hp) {
  const Z = new Array(tune.length);
  for (let f = 0; f < FOLDS; f++) {
    const tr = tune.map((_, i) => i).filter((i) => fold[i] !== f), m = fit(tr.map((i) => X[i]), tr.map((i) => y[i]), hp.epochs, hp.lr, hp.l2);
    tune.forEach((_, i) => { if (fold[i] === f) Z[i] = logits(m.W, m.b, X[i]); });
  }
  return Z;
}
const GRID = [];
for (const l2 of [1e-5, 3e-5, 1e-4]) for (const epochs of [20, 40]) GRID.push({ epochs, lr: 0.6, l2 });
let best = null;
for (const hp of GRID) {
  const Z = oof(hp), t = temperature(Z, y), loss = logLoss(Z, y, t);
  const acc = Z.filter((z, i) => z.indexOf(Math.max(...z)) === y[i]).length / Z.length;
  console.log("  grid l2 " + hp.l2 + " epochs " + hp.epochs + ": out-of-fold log loss " + loss.toFixed(4) + ", accuracy " + acc.toFixed(3));
  if (!best || loss < best.loss) best = { hp, Z, t, loss, acc };
}
const temp = best.t;

// ---- 5: gate, on out-of-fold scores (report.mjs fitGate, same rule) ----
const topP = (p) => Math.max(...p);
const oofP = best.Z.map((z) => softmax(z.map((v) => v / temp)));
const ORIG = tune.map((r, i) => i).filter((i) => tune[i].kind !== "variant-plain");   // the lines as written: what is scored and gated
function fitGate() {
  const bad = ORIG.map((i) => [oofP[i], i]).filter(([p, i]) => { const k = p.indexOf(topP(p)); return classes[k] !== NONE && k !== y[i]; }).map(([p]) => topP(p)).sort((a, b) => b - a);
  const allowed = Math.floor(TARGET * ORIG.length);
  const p = bad.length <= allowed ? 0.5001 : bad[allowed] >= 1 ? 1.01 : Math.min(1.01, Math.round((bad[allowed] + 1e-4) * 1e4) / 1e4);
  const pos = ORIG.filter((i) => tune[i].label !== NONE);
  const miss = pos.map((i) => oofP[i]).filter((pp) => classes[pp.indexOf(topP(pp))] === NONE).map(topP).sort((a, b) => b - a);
  const am = Math.floor(0.05 * pos.length), pn = miss.length <= am ? 0.5001 : Math.min(1.01, Math.round((miss[am] + 1e-4) * 1e4) / 1e4);
  return { p, pn };
}
const gate = fitGate();

// ---- final model on all tuning lines, quantized ----
const final = fit(X, y, best.hp.epochs, best.hp.lr, best.hp.l2), q = quantize(final);
const model = Object.assign({ id: VERSION, dim: DIM, feat: FEAT, roles: ROLES, classes, temp }, q, {
  question: "emote/read (EFK-1, 13 options)", role: "MVP pace car and offline fallback (no held-out evaluation)", trained_on: (draft ? "data/v2-draft (UNREVIEWED DRAFTS)" : "data/v2") + ", all " + tune.length + " rows",
  hyperparameters: best.hp, trained: new Date().toISOString().slice(0, 10) });

// ---- 6: cross-validated report: each original line, scored out of fold ----
const H = ORIG.map((i) => { const p = oofP[i], k = p.indexOf(topP(p)); return { r: tune[i], p, pick: classes[k], top: p[k] }; });
const acc = (hs) => hs.length ? hs.filter((h) => h.pick === h.r.label).length / hs.length : null;
function macroF1(hs) {
  let s = 0;
  for (const c of classes) { const tp = hs.filter((h) => h.pick === c && h.r.label === c).length, fp = hs.filter((h) => h.pick === c && h.r.label !== c).length, fn = hs.filter((h) => h.pick !== c && h.r.label === c).length; s += tp ? (2 * tp) / (2 * tp + fp + fn) : 0; }
  return s / C;
}
function ece(hs) { const bins = Array.from({ length: 10 }, () => ({ n: 0, p: 0, ok: 0 })); for (const h of hs) { const b = bins[Math.min(9, Math.floor(h.top * 10))]; b.n++; b.p += h.top; b.ok += h.pick === h.r.label ? 1 : 0; } return bins.reduce((e, b) => e + (b.n ? (b.n / hs.length) * Math.abs(b.p / b.n - b.ok / b.n) : 0), 0); }
function gated(hs) {
  const acts = hs.filter((h) => h.pick !== NONE && h.top >= gate.p), right = acts.filter((h) => h.pick === h.r.label).length;
  const should = hs.filter((h) => h.r.label !== NONE).length;
  return { shown: acts.length, right, wrong: acts.length - right, precision: acts.length ? right / acts.length : null, recall: should ? right / should : null, wrong_of_all: hs.length ? (acts.length - right) / hs.length : null };
}
const confusions = {};
for (const h of H) if (h.pick !== h.r.label) { const k = h.r.label + " → " + h.pick; confusions[k] = (confusions[k] || 0) + 1; }
const t0 = process.hrtime.bigint(); for (let i = 0; i < 2000; i++) qlogits(q, featOf(tune[i % tune.length])); const usPerLine = Number(process.hrtime.bigint() - t0) / 2000 / 1000;
// int8 weights ship: how often the shipped (quantized) model picks the same face as the float model it came from
const agree = tune.filter((r) => { const x = featOf(r), zf = logits(final.W, final.b, x), zq = qlogits(q, x); return zf.indexOf(Math.max(...zf)) === zq.indexOf(Math.max(...zq)); }).length / tune.length;
// the baseline: the pilot keyword lexicon (ext/emote/engines/sentiment-lexicon.js), which is not trained, on the same lines
const lexSrc = readFileSync(ROOT + "ext/emote/engines/sentiment-lexicon.js", "utf8").replace(/onmessage[\s\S]*$/, "return classify;");
const lexicon = new Function(lexSrc)();
const lexAcc = H.filter((h) => lexicon(h.r.text).choice === h.r.label).length / H.length;
const round = (v) => v === null ? null : Math.round(v * 10000) / 10000;
const report = {
  model: VERSION, draft, data: DATA.replace(ROOT, ""), data_sha256: createHash("sha256").update(readFileSync(DATA)).digest("hex"),
  role: "MVP pace car and offline fallback. No held-out evaluation: figures are 5-fold cross-validated on the lines as written.",
  rows: tune.length, scored_lines: H.length, hyperparameters: best.hp, temperature: temp, gate, log_loss: round(best.loss),
  cross_validated: { accuracy: round(acc(H)), macro_f1: round(macroF1(H)), ece: round(ece(H)), gated: Object.fromEntries(Object.entries(gated(H)).map(([k, v]) => [k, round(v)])),
    by_speaker: Object.fromEntries(ROLES.map((s) => [s, { rows: H.filter((h) => h.r.from === s).length, accuracy: round(acc(H.filter((h) => h.r.from === s))) }])),
    by_face: Object.fromEntries(classes.map((c) => [c, { rows: H.filter((h) => h.r.label === c).length, recall: round(acc(H.filter((h) => h.r.label === c))) }])),
    top_confusions: Object.entries(confusions).sort((a, b) => b[1] - a[1]).slice(0, 12) },
  quantized_agrees_with_float: round(agree), lexicon_baseline_accuracy: round(lexAcc), microseconds_per_line_node: Math.round(usPerLine * 10) / 10, model_bytes: JSON.stringify(model).length,
};

// ---- 7: files ----
const outDir = draft ? ROOT + "results/draft/" : ROOT;
mkdirSync(outDir + "results", { recursive: true }); mkdirSync(outDir + "models", { recursive: true });
writeFileSync(outDir + "models/emote.ngram.json", JSON.stringify(model) + "\n");
writeFileSync(outDir + "results/emote-ngram.json", JSON.stringify(report, null, 1) + "\n");
const pc = (v) => v === null ? "–" : (v * 100).toFixed(1) + "%";
let md = "# Emote n-gram (" + VERSION + ")" + (draft ? " — DRAFT, unreviewed data" : "") + "\n\nWritten by `bench/train-emote.mjs`. **MVP: the pace car and offline fallback.** It has no held-out evaluation: it trains on every reviewed line, and every number below is 5-fold cross-validated, so each of the " + H.length + " lines was scored by a model that never saw it (plain variants are trained on, never scored). The held-out test of emote is the Workshop's simulation ratings.\n\n";
md += "| Measure (cross-validated) | Value |\n|---|---|\n| Accuracy (13 faces) | " + pc(report.cross_validated.accuracy) + " |\n| Macro-F1 | " + pc(report.cross_validated.macro_f1) + " |\n| Calibration error (ECE, 10 bins) | " + report.cross_validated.ece.toFixed(3) + " |\n";
md += "| Gate (lowest top probability that shows a face) | " + gate.p + " |\n| Faces shown past the gate, right | " + pc(report.cross_validated.gated.precision) + " |\n| Lines that should show a face, shown right | " + pc(report.cross_validated.gated.recall) + " |\n";
md += "| Accuracy, heard lines (person) | " + pc(report.cross_validated.by_speaker.person.accuracy) + " (" + report.cross_validated.by_speaker.person.rows + ") |\n| Accuracy, spoken lines (creature) | " + pc(report.cross_validated.by_speaker.creature.accuracy) + " (" + report.cross_validated.by_speaker.creature.rows + ") |\n";
md += "| Keyword lexicon baseline on the same lines (untrained) | " + pc(report.lexicon_baseline_accuracy) + " |\n";
md += "| Shipped int8 weights pick the same face as the float model | " + pc(report.quantized_agrees_with_float) + " |\n";
md += "| Time per line (Node, one core) | " + report.microseconds_per_line_node + " µs |\n| Model size | " + (report.model_bytes / 1024).toFixed(0) + " kB |\n\n";
md += "## Recall by face\n\n| Face | Lines | Recall |\n|---|---|---|\n" + classes.map((c) => "| " + c + " | " + report.cross_validated.by_face[c].rows + " | " + pc(report.cross_validated.by_face[c].recall) + " |").join("\n") + "\n\n";
md += "## Most common confusions (true → picked)\n\n" + report.cross_validated.top_confusions.map(([k, n]) => "- " + k + ": " + n).join("\n") + "\n\n";
md += "These lines were written for this effort (" + (draft ? "unreviewed drafts" : "reviewed by B") + "), not recorded in use. The scores say how well the model fits that writing; the simulation ratings in the Workshop are the test of real conversations.\n";
writeFileSync(outDir + "results/EMOTE-NGRAM.md", md);

if (!draft) {
  // the plugin's engine: the template with this model inlined, so the Worker needs no network (SRP-1 §6.1)
  writeFileSync(ROOT + "ext/emote/engines/ngram.js", engineSource(model));
  const gates = JSON.parse(readFileSync(ROOT + "models/gates.json", "utf8"));
  gates["emote/read"] = Object.assign({}, gates["emote/read"], { ["emote/ngram@" + VERSION]: gate.p <= 1 ? { p: gate.p, pn: Math.min(1, gate.pn) } : undefined });
  writeFileSync(ROOT + "models/gates.json", JSON.stringify(gates, null, 1) + "\n");
}
console.log((draft ? "DRAFT " : "") + VERSION + ": cross-validated accuracy " + pc(report.cross_validated.accuracy) + ", macro-F1 " + pc(report.cross_validated.macro_f1) + ", ECE " + report.cross_validated.ece.toFixed(3) + ", gate " + gate.p + " (shown right " + pc(report.cross_validated.gated.precision) + ", recall " + pc(report.cross_validated.gated.recall) + "), " + report.microseconds_per_line_node + " µs/line, " + (report.model_bytes / 1024).toFixed(0) + " kB");

// build-emote.mjs — assembles dataset v2 for the 13-option EFK-1 emote question.
//   node sysrouter/data/build-emote.mjs            (needs review/emote-review.json: B's verdicts)
//   node sysrouter/data/build-emote.mjs --draft    (no review: builds from the drafts as written, for
//                                                   testing the pipeline only; never committed or shipped)
// Reads:  authored.mjs EXPRESS (the v1 lines, all heard), authored-emote.mjs (v2 drafts and the v1 relabels),
//         review/emote-review.json (one entry per reviewed line: keep, relabel to a face, or drop).
// Writes: v2/emote.jsonl and v2/MANIFEST.json (or v2-draft/ with --draft).
//
// Row: { id, route: "emote", text, label (EFK-1 machine id), from ("person" | "creature"), kind, split, of? }
// No held-out split (B, 2026-12-13): this n-gram is the MVP pace car and offline fallback, so it trains on
// every reviewed line, and its figures are 5-fold cross-validated instead (bench/train-emote.mjs): each line
// is scored by a model that never saw it. The held-out test of the emote models is the Workshop's simulation
// ratings, which nothing trains on. Every row is "split": "tune".
// Variants: each heard line also gets a plain variant (lower case, no punctuation), the shape speech-to-text
// or quick typing can take; it stays in its line's fold and is never scored. Spoken (creature) lines come
// from the brain's `say`, which is always punctuated, so they get none.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { EXPRESS } from "./authored.mjs";
import { EMOTE13, V1_LABEL, V1_RELABEL } from "./authored-emote.mjs";

const here = new URL(".", import.meta.url).pathname;
const draft = process.argv.includes("--draft");
const sha = (t) => createHash("sha1").update(t).digest("hex");
const lineId = (from, text) => sha("emote:" + from + ":" + text).slice(0, 10);
const plain = (t) => t.toLowerCase().replace(/[‘’ʼ]/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ").trim();
const IDS = ["1f610", "1f60a", "1f622", "1f628", "1f6a8", "1f914", "1f620", "1f60d", "1f609", "1f617", "1f62e-200d-1f4a8", "1fae8", "1f929"];

// every drafted line, with the face it was drafted under
const lines = [];
for (const label in EXPRESS) for (const t of EXPRESS[label]) lines.push({ text: t, from: "person", face: V1_RELABEL[t] || V1_LABEL[label], kind: "authored-v1" });
for (const from of ["person", "creature"]) for (const face in EMOTE13[from]) for (const t of EMOTE13[from][face]) lines.push({ text: t, from, face, kind: "authored-v2" });
for (const l of lines) { if (!IDS.includes(l.face)) throw new Error("unknown face " + l.face + " on: " + l.text); l.id = lineId(l.from, l.text); }

// B's review: { reviewed: "YYYY-MM-DD", lines: { <id>: { verdict: "keep"|"relabel"|"drop", face?: <id> } } }
let review = null;
const reviewPath = here + "review/emote-review.json";
if (!draft) {
  if (!existsSync(reviewPath)) { console.error("build-emote: no review/emote-review.json. Run with --draft to test the pipeline on unreviewed drafts."); process.exit(2); }
  review = JSON.parse(readFileSync(reviewPath, "utf8"));
  const missing = lines.filter((l) => !review.lines[l.id]);
  if (missing.length) { console.error("build-emote: " + missing.length + " lines have no review entry, first: " + JSON.stringify(missing[0].text)); process.exit(2); }
}

const rows = [], seen = new Set();
let kept = 0, relabelled = 0, dropped = 0;
for (const l of lines) {
  let face = l.face;
  if (review) {
    const v = review.lines[l.id];
    if (v.verdict === "drop") { dropped++; continue; }
    if (v.verdict === "relabel") { if (!IDS.includes(v.face)) throw new Error("bad relabel for " + l.id); face = v.face; relabelled++; } else kept++;
  }
  const key = l.from + "|" + l.text;
  if (seen.has(key)) continue; seen.add(key);
  rows.push({ id: l.id, route: "emote", text: l.text, label: face, from: l.from, kind: l.kind, split: "tune" });
  if (l.from === "person") {
    const p = plain(l.text);
    if (p && p !== l.text) rows.push({ id: lineId(l.from, "plain:" + l.text), route: "emote", text: p, label: face, from: l.from, kind: "variant-plain", split: "tune", of: l.text });
  }
}

const out = here + (draft ? "v2-draft/" : "v2/");
mkdirSync(out, { recursive: true });
writeFileSync(out + "emote.jsonl", rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
const count = (f) => { const c = {}; for (const r of rows.filter(f)) { const k = r.from + " " + r.label; c[k] = (c[k] || 0) + 1; } return c; };
const manifest = {
  dataset: "emote v2", built: new Date().toISOString().slice(0, 10), draft,
  reviewed: review ? review.reviewed : null, review_counts: review ? { kept, relabelled, dropped } : null,
  rows: rows.length, lines: rows.filter((r) => r.kind !== "variant-plain").length, variants: rows.filter((r) => r.kind === "variant-plain").length,
  by_speaker_and_face: count((r) => r.kind !== "variant-plain"),
  sha256: createHash("sha256").update(readFileSync(out + "emote.jsonl")).digest("hex"),
};
writeFileSync(out + "MANIFEST.json", JSON.stringify(manifest, null, 1) + "\n");
console.log((draft ? "DRAFT " : "") + "emote v2: " + rows.length + " rows (" + manifest.lines + " lines, " + manifest.variants + " plain variants)" + (review ? ", review kept " + kept + " relabelled " + relabelled + " dropped " + dropped : ""));

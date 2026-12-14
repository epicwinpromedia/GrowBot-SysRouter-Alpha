// review-emote.mjs — turns B's review sheet into data/review/emote-review.json for build-emote.mjs.
//   node sysrouter/data/review-emote.mjs <sheet-rows.json>
// <sheet-rows.json>: the Review sheet's rows as read from the sheet, a JSON array of
//   [Face, Speaker, Line, Verdict, New face, Note, Source, Face id]   (the header row may be included)
// Verdict: blank or "Keep" keeps the line; "Relabel" needs a New face; "Drop" drops it.
// "New face" is the glyph-and-name label from the sheet's Key ("😍 adore"); it is mapped back to its id.
// Every drafted line must appear exactly once, and nothing else may: anything else stops the import.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { EXPRESS } from "./authored.mjs";
import { EMOTE13 } from "./authored-emote.mjs";

const here = new URL(".", import.meta.url).pathname;
const FACES = { "😐 neutral": "1f610", "😊 joy": "1f60a", "😢 sad": "1f622", "😨 fear": "1f628", "🚨 alert": "1f6a8", "🤔 wonder": "1f914", "😠 grumpy": "1f620",
  "😍 adore": "1f60d", "😉 wink": "1f609", "😗 whistle": "1f617", "😮‍💨 phew": "1f62e-200d-1f4a8", "🫨 jitter": "1fae8", "🤩 wow": "1f929" };
const lineId = (from, text) => createHash("sha1").update("emote:" + from + ":" + text).digest("hex").slice(0, 10);

const src = process.argv[2];
if (!src) { console.error("usage: review-emote.mjs <sheet-rows.json>"); process.exit(2); }
const rows = JSON.parse(readFileSync(src, "utf8")).filter((r) => r && r[2] && r[2] !== "Line");
const known = new Set();
for (const t of Object.values(EXPRESS).flat()) known.add(lineId("person", t));
for (const from of ["person", "creature"]) for (const ls of Object.values(EMOTE13[from])) for (const t of ls) known.add(lineId(from, t));

const lines = {}, problems = [];
for (const r of rows) {
  const from = /creature/.test(String(r[1])) ? "creature" : /person/.test(String(r[1])) ? "person" : null, text = String(r[2]);
  if (!from) { problems.push("unknown speaker: " + r[1] + " on " + JSON.stringify(text)); continue; }
  const id = lineId(from, text);
  if (!known.has(id)) { problems.push("not a drafted line (edited text?): " + JSON.stringify(text)); continue; }
  if (lines[id]) { problems.push("listed twice: " + JSON.stringify(text)); continue; }
  const v = String(r[3] || "Keep").trim().toLowerCase();
  if (v === "keep") lines[id] = { verdict: "keep" };
  else if (v === "drop") lines[id] = { verdict: "drop" };
  else if (v === "relabel") {
    const face = FACES[String(r[4] || "").trim()];
    if (!face) { problems.push("Relabel without a known New face: " + JSON.stringify(text)); continue; }
    lines[id] = { verdict: "relabel", face };
  } else problems.push("unknown verdict " + JSON.stringify(r[3]) + " on " + JSON.stringify(text));
  if (r[5]) lines[id].note = String(r[5]);
}
const missing = [...known].filter((id) => !lines[id]).length;
if (missing) problems.push(missing + " drafted lines are not in the sheet");
if (problems.length) { console.error("review-emote: " + problems.length + " problem(s):\n  " + problems.slice(0, 20).join("\n  ")); process.exit(1); }
mkdirSync(here + "review", { recursive: true });
writeFileSync(here + "review/emote-review.json", JSON.stringify({ reviewed: new Date().toISOString().slice(0, 10), by: "B", lines }, null, 1) + "\n");
const n = (v) => Object.values(lines).filter((l) => l.verdict === v).length;
console.log("emote review: " + Object.keys(lines).length + " lines, keep " + n("keep") + ", relabel " + n("relabel") + ", drop " + n("drop"));

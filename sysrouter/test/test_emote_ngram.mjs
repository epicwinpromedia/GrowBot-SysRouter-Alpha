// test_emote_ngram.mjs — the 13-face emote n-gram: its feature set, the model file, the plugin's Worker
// engine built from it, and its gate, each checked against the source of truth it must match.

import { readFileSync } from "node:fs";
import { Worker } from "node:worker_threads";
import { check, done } from "./t.mjs";
import { ROOT } from "../bench/lib.mjs";
import { engineSource } from "../bench/emote-engine.mjs";
import { features, words2, ngramProvider } from "../src/s1-ngram.js";
import { checkNgramModel } from "../panel/lib/models.js";
import { createRouter } from "../src/sysrouter.js";

const manifest = JSON.parse(readFileSync(ROOT + "ext/emote/plugin.json", "utf8"));
const cap = manifest.capabilities.find((c) => c.id === "emote/read"), question = cap.steps[0].question, options = Object.keys(question.criteria);
const model = JSON.parse(readFileSync(ROOT + "models/emote.ngram.json", "utf8"));
const gates = JSON.parse(readFileSync(ROOT + "models/gates.json", "utf8"));
const LINES = ["Watch out, the edge!", "You're so cute!", "I'm so tired.", "Hmm, what's inside that box?", "Just kidding!", "la la la", "THERE'S A SNAKE!", "The meeting is at three.", "Wow, look at the stars!", "No. I don't want to.", "¿Qué pasa? 😱", ""];

// ---- feature set 2 ----
check("set 2 keeps ! ? and … as tokens", words2("Really?! no...").join(" ") === "really ? ! no …", words2("Really?! no..."));
check("set 2 keeps letters beyond a-z", words2("Qué café").join(" ") === "qué café");
check("set 2 keeps an emoji as a token", words2("so good 😍").includes("😍"));
const caps = features("THERE IS A SNAKE", 1 << 20, undefined, 2).idx, low = features("there is a snake", 1 << 20, undefined, 2).idx;
check("set 2 marks a line in capitals (shouting)", caps.length === low.length + 1);
check("set 2 marks a word said twice in a row (one feature more than set 1 on the same plain words)", features("go go go", 1 << 20, undefined, 2).idx.length === features("go go go", 1 << 20).idx.length + 1 && features("go now please", 1 << 20, undefined, 2).idx.length === features("go now please", 1 << 20).idx.length);
check("set 1 is unchanged by the set 2 code (no feat = set 1)", features("Watch out!", 16384).idx.join() === features("Watch out!", 16384, undefined, 1).idx.join() && features("Watch out!", 16384).idx.join() !== features("Watch out!", 16384, undefined, 2).idx.join());

// ---- the model file ----
const mc = checkNgramModel(model);
check("the model file passes the Console's file check", mc.ok, mc.errors);
check("its classes are the emote question's 13 options, in order", JSON.stringify(model.classes) === JSON.stringify(options), model.classes);
check("it uses feature set 2 and reads both speakers", model.feat === 2 && JSON.stringify(model.roles) === '["person","creature"]');
check("it says what it was trained on, and that was reviewed data", /^data\/v2, all /.test(model.trained_on), model.trained_on);
const P = ngramProvider(model);
const a = P.ask({ state: "Watch out, the edge!", from: "person", questions: { q: question } }).answers.q;
check("it answers the emote question with all 13 probabilities, summing to 1", options.every((k) => k in a.probabilities) && Math.abs(Object.values(a.probabilities).reduce((s, v) => s + v, 0) - 1) < 1e-9);
check("the speaker changes the answer (D-24)", LINES.some((t) => { const x = P.probs(t, "person"), y = P.probs(t, "creature"); return x.some((v, i) => Math.abs(v - y[i]) > 1e-6); }));

// ---- the plugin's engine ----
const src = readFileSync(ROOT + "ext/emote/engines/ngram.js", "utf8");
check("engines/ngram.js is exactly what the template, src/s1-ngram.js and the model build (nothing hand-edited or stale)", src === engineSource(model));
const val = (await import("node:child_process")).spawnSync(process.execPath, [ROOT + "tools/srp-validate.mjs", ROOT + "ext/emote"], { encoding: "utf8" });
check("the emote plugin package still passes the SRP-1 validator with the new engine (the CI step)", val.status === 0, (val.stdout + val.stderr).split("\n").filter((l) => /FAIL|\[V/.test(l)).slice(0, 4));
check("the manifest declares the engine, with no network, and the capability asks it first", manifest.engines.some((e) => e.id === "emote/ngram" && e.file === "engines/ngram.js" && Array.isArray(e.network) && !e.network.length) && cap.steps[0].engines[0] === "emote/ngram");
const shim = "const { parentPort } = require('node:worker_threads'); const postMessage = (m) => parentPort.postMessage(m); let onmessage = null; parentPort.on('message', (d) => onmessage && onmessage({ data: d }));\n";
const w = new Worker(shim + src.replace(/^onmessage = /m, "onmessage = "), { eval: true });
const replies = new Map(); w.on("message", (m) => replies.set(m.id, m));
let id = 0; const sent = [];
for (const t of LINES) for (const from of ["person", "creature", undefined]) { id++; sent.push({ id, t, from }); w.postMessage({ id, primitive: "sr/primitive.choice@1", input: t, from }); }
const t0 = Date.now(); while (replies.size < sent.length && Date.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 10));
await w.terminate();
check("the Worker answers every message", replies.size === sent.length, replies.size + " of " + sent.length);
let same = 0, contract = 0;
for (const s of sent) {
  const r = replies.get(s.id); if (!r || !r.ok) continue;
  const want = P.probs(s.t, s.from), got = model.classes.map((c) => r.output.probabilities[c]);
  if (r.model === model.id && got.every((v, i) => Math.abs(v - want[i]) < 1e-12) && r.output.choice === model.classes[want.indexOf(Math.max(...want))]) same++;
  if (Object.keys(r.output.probabilities).length === 13 && Math.abs(got.reduce((x, v) => x + v, 0) - 1) < 1e-9) contract++;
}
check("the Worker gives exactly what src/s1-ngram.js gives, for each speaker and none", same === sent.length, same + " of " + sent.length);
check("every Worker answer covers all 13 options and sums to 1", contract === sent.length);

// ---- the gate ----
const gk = "emote/ngram@" + model.id, g = gates["emote/read"] && gates["emote/read"][gk];
check("models/gates.json holds the gate for this exact model under emote/read", g && g.p > 0.5 && g.p <= 1, gates["emote/read"]);
const report = JSON.parse(readFileSync(ROOT + "results/emote-ngram.json", "utf8"));
check("the report and the gate file agree, and the report is from the reviewed data", report.gate.p === g.p && report.model === model.id && report.draft === false);
const rows = []; const sr2 = createRouter({ log: (ev, d) => rows.push(d), flags: {} });
sr2.provider("emote/ngram", P); sr2.calibrate({ "emote/read": { [gk]: g } });
sr2.stream({ id: "emote/out", types: ["pick"] });
sr2.capability({ id: "emote/read", steps: [{ primitive: "choice", engines: ["emote/ngram"], question }], budgetMs: 500, notFor: cap.notFor || "x", mode: "live", behavior: { publish: "emote/out" } });
sr2.command({ id: "emote/read.run", capability: "emote/read" });
sr2.trigger({ id: "emote/on-speech", on: { stream: "speech" }, command: "emote/read.run", mode: "live" });
const outs = []; sr2.watch("emote/out", (e) => outs.push(e));
for (const t of ["Watch out, the stove is hot!", "You're the cutest thing I've ever seen.", "Wow, look at the fireworks!", "I'm so sleepy."]) await sr2.hear(t).done;
await new Promise((r) => setTimeout(r, 20));
check("calibrate() takes a plugin capability's gate: the capability decides instead of answering no_gate", !rows.some((r) => r.why === "no_gate") && rows.length > 0, rows.map((r) => r.why));
done("emote n-gram (13 faces)");

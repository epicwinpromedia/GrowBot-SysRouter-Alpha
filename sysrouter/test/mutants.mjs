// mutants.mjs — do the tests have teeth? Each mutant is the router with ONE law deliberately
// broken. The test suite must FAIL on every one of them. A mutant that survives means a law
// could be broken without anyone noticing, which makes the passing tests worth less.
//   node sysrouter/test/mutants.mjs
// The mutated files are written to a temporary copy; nothing in the repository is changed.

import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, symlinkSync, readdirSync, copyFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { ROOT } from "../bench/lib.mjs";
import { check, done } from "./t.mjs";

const R = "src/sysrouter.js", REG = "src/registry.js", W = "src/worker-engine.js", BOOT = "src/boot.js";
const SOURCES = { [R]: readFileSync(ROOT + R, "utf8"), [REG]: readFileSync(ROOT + REG, "utf8"), [W]: readFileSync(ROOT + W, "utf8"), [BOOT]: readFileSync(ROOT + BOOT, "utf8") };
// [the law that is broken, the exact text to find, what to put instead, optional file (default src/sysrouter.js)]
const MUTANTS = [
  ["a shadow route acts", "if (mode === 'shadow' && !isCap) return row(r, 'shadow', x);", ""],
  ["a model with no fitted gate acts", "if (!g) return { d: null, x, why: 'no_gate' };", "if (!g) return { d, x, why: '' };"],
  ["the gate is ignored", "if (d.p < (target ? g.p : g.pn) || d.p - d.second < g.margin)", "if (false)"],
  ["an option the route never listed is accepted", "if (typeof pick !== 'string' || !has(q.criteria, pick)) return null;", "if (typeof pick !== 'string') return null;"],
  ["probabilities are not range-checked", "const ok = (x) => typeof x === 'number' && x >= 0 && x <= 1;", "const ok = (x) => true;"],
  ["an answer about older words still acts", "fresh = () => seqOf[sk] === my;", "fresh = () => true;"],
  // the kill switch is enforced twice (hear() returns at once, and every route's mode reads "off"), so breaking it takes both edits
  ["the kill switch is ignored", ["if (flags.off) return null;", "if (flags.off || typeof text !== 'string'", "const modeOf = (r) => flags.off ? 'off' : "], ["", "if (typeof text !== 'string'", "const modeOf = (r) => "]],
  ["a probability alone reaches a reserved action", "if (a.reserved && !(who.tier === 'core' || ps.every((pid) => providers[pid].exact) || spec.addsRecall === true)) fail('reserved action needs exact providers, or addsRecall:true');", "", REG],
  ["an extension reaches a reserved action", "if (a.reserved && who.tier === 'extension') fail('extensions cannot reach reserved actions');", "", REG],
  ["an extension uses an action outside its grant", "if (who.grants && !who.grants.actions.includes(aid)) fail('no grant for action ' + aid);", "", REG],
  ["an extension uses a provider outside its grant", "if (!who.grants.providers.includes(pid)) fail('no grant for provider ' + pid);", "void 0;", REG],
  ["an extension removes a system route", "if (!r || (who.name || '') !== r.owner || r.tier !== who.tier) return false;", "if (!r) return false;", REG],
  ["a lower tier pre-empts a higher tier's hold", "if (h && h.until > t && h.tier < tier) return row(r, 'held', x);", ""],
  ["a stop is subject to cooldown and holds", "if (mode !== 'shadow' && !a.reserved) {\n      if (cd", "if (mode !== 'shadow') {\n      if (cd"],
  ["a stop does not clear holds", "const clearHolds = () => { for (const k in held) delete held[k]; };", "const clearHolds = () => {};"],
  ["a deterministic stop waits for a promise", "for (; i < engines.length && providers[engines[i]].sync; i++) {", "for (; false; i++) {"],
  ["a spent budget still asks the next engine", "if (signal.aborted) return skip(whyAbort());", ""],
  ["the rate cap is ignored", "if (++s.n > r.perMin) { row(r, 'rate'); return false; }", ""],
  ["notFor is not required", "if (typeof spec.notFor !== 'string' || spec.notFor.trim().length < 12) fail(", "if (false) fail(", REG],
  ["route collisions are allowed", "if (o.question.instructions === instructions && Object.keys(onMap).some((k) => has(o.on, k) && o.on[k] !== onMap[k])) fail('collides with ' + rid);", "", REG],
  ["an unlimited amount of text is sent to an engine", "raw.length > 600 ? raw.slice(0, 600) : raw", "raw"],
  ["a reserved action can be added after seal()", "if (a.reserved && sealed) throw new Error('sysrouter: reserved actions are registered before seal()');", ""],
  ["an executor that throws escapes", "try { if (a.run) a.run({ route: r.id, pick, tier: r.tier, args: checkedArgs }); } catch (e) { return row(r, 'act_error', x); }", "if (a.run) a.run({ route: r.id, pick, tier: r.tier, args: checkedArgs });"],
  ["a failing engine is asked forever (no circuit breaker)", "if (h.until > t0) return skip('open');", ""],
  ["the spend cap is ignored", "if (overBudget(r, pid)) return skip('budget');", ""],
  ["an action can loop words back into the router without limit", "const hop = typeof explicitHop === 'number' ? explicitHop : (activeHop >= 0 ? activeHop + 1 : 0);", "const hop = 0;"],
  ["an option may be named like a built-in object member", "KEY.test(k) && !(k in Object.prototype) && ", "KEY.test(k) && ", REG],
  ["a registered question can be edited afterwards by its author", "Object.freeze(Object.assign({}, q.criteria));", "q.criteria;", REG],
  ["a registered answer table can be edited afterwards by its author", "on: Object.freeze(Object.assign(dict(), on)),", "on: rawSpec.on,", REG],
  ["engines still working on older words are not told to stop", "if (flight[fk]) flight[fk].abort('stale');", ""],
  ["an engine's reported name goes into the journal unchecked", ".replace(/[^\\w.\\/:@~-]/g, '')", ""],
  ["a confident \"nothing\" does not end a cascade", "      if (res.d) { winRes = res; if (onWin) onWin(res); return true; }", "      if (res.d && has(r.on, res.d.pick)) { winRes = res; if (onWin) onWin(res); return true; }"],
  ["a late answer past the budget acts", "return Promise.race([p, aborted]).finally(() => signal.removeEventListener('abort', onAbort)).then(\n      (res) => signal.aborted ? { d: null, x: { p: pid, ms: Math.round(now() - t0) }, why: whyAbort() } : settle(r, pid, res, t0),", "return p.then(\n      (res) => settle(r, pid, res, t0),"],
  ["a race loser trips the breaker", "signal.reason === 'won' ? 'lost'", "signal.reason === 'won' ? 'timeout'"],
  ["an unversioned gate acts", "return g[pid + '@' + model] || null;", "return g[pid + '@' + model] || g[pid] || null;"],
  ["a getter changes `on` after validation", "const spec = snapshot(rawSpec);", "const spec = rawSpec;", REG],
  ["an extension reaches a stop", "if (a && a.reserved) throw new Error('sysrouter: extensions cannot be granted reserved actions');", "", REG],
  ["a cost of $1 or more is not counted", "if (Number.isFinite(cost) && cost >= 0)", "if (typeof cost === 'number' && cost >= 0 && cost < 1)"],
  ["a throwing action keeps its hold", "try { if (a.run) a.run({ route: r.id, pick, tier: r.tier, args: checkedArgs }); } catch (e) { return row(r, 'act_error', x); }\n    finally { activeHop = prevHop; }\n    last[r.id + '>' + aid] = t;\n    if (a.reserved) clearHolds();                                                        // a stop clears every hold, whoever owns it\n    else if (a.resource && a.holdMs) held[a.resource] = { tier, until: t + a.holdMs };", "last[r.id + '>' + aid] = t;\n    if (a.reserved) clearHolds();                                                        // a stop clears every hold, whoever owns it\n    else if (a.resource && a.holdMs) held[a.resource] = { tier, until: t + a.holdMs };\n    try { if (a.run) a.run({ route: r.id, pick, tier: r.tier, args: checkedArgs }); } catch (e) { return row(r, 'act_error', x); }\n    finally { activeHop = prevHop; }"],
  ["the system lane registers after seal", "const assertOpen = () => { if (sealed) throw new Error('sysrouter: sealed'); };", "const assertOpen = () => {};"],
  ["the port exposes `route`", "const port = Object.freeze({", "const port = Object.freeze({ route: (spec) => reg.addRoute(spec, { tier: 'system' }),"],
  ["a failed cascade step writes no row", "if (k === rest.length - 1 || res.why !== 'abstain') row(r, res.why, res.x);", "if (k === rest.length - 1) row(r, res.why, res.x);"],
  ["a readers match is requested again", "if (x.p && providers[x.p] && providers[x.p].inFunnel) {", "if (false) {"],
  ["an event past the hop limit is dispatched", "if (hop > maxHops) {", "if (false) {"],
  ["out-of-range args reach the capability", "if (a.args) { const okArgs = checkArgs(a.args, checkedArgs, kinds); if (!okArgs) return row(r, 'bad_args', x); checkedArgs = okArgs; }", "if (false) {}"],
  ["a blocked hash installs", "if (blockList.hashes.has(hash)) throw new Error('sysrouter: blocked extension hash ' + hash);", "", REG],
  ["a creature request reaches an unexposed command", "if (!a.exposeTo.includes(from)) return row({ id: 'request', tier: a.tier, owner: a.owner, mode: 'live' }, 'refused', { act: commandId, from, did: 0 });", ""],
  ["a tick reply writes an agree row", "if (kind === 'event') {", "if (true) {"],
  ["an async capability drops its hop count", "const nextHop = (typeof hop === 'number' ? hop : (activeHop >= 0 ? activeHop : -1)) + 1;", "const nextHop = 0;"],
  ["a probabilistic capability reaches a reserved command", "if (a.reserved && !(who.tier === 'core' || allExact || addsRecall)) fail('reserved action needs exact providers, or addsRecall:true');", "", REG],
  ["a shadow capability publishes", "if (isShadow) {\n        if (cap.behavior.request && finalDecision) act(r, finalDecision.d.pick, finalDecision.x, undefined, hop, true);\n        return { ok: true, output: cur, decision: finalDecision ? finalDecision.d : null };\n      }", "if (false) {}"],
  ["a command bound to an unknown capability registers", "if (typeof run !== 'function' && !has(capabilities, cap)) throw new Error('sysrouter: unknown capability ' + cap);", "", REG],
  ["an extension is granted an unexposed system command", "if (a && a.tier !== 'extension' && !a.exposeTo.includes('third-party')) throw new Error('sysrouter: command not exposed to third-party: ' + id);", "", REG],
  ["a creature trigger registers for an unexposed command", "if (!a.exposeTo.includes('creature')) throw new Error('sysrouter: command not exposed to creature: ' + cmd);", "", REG],
  ["an attachment emits onto a stream it does not own", "if (s.tier === 'core' || s.tier !== tier || s.owner !== owner) return;", ""],
  ["a manifest with a function installs", "assertJsonData(manifest);", "", REG],
  ["an extension route hears speech without a grant", "if (!who.grants || !who.grants.streams || !who.grants.streams.includes('speech')) fail('no grant for stream speech');", "", REG],
  ["an extension trigger ignores perMin", "if (!metered && !checkExtRate(tr)) return null;", ""],
  ["an extension ignores its maxUsd cap", "if (r.tier === 'extension' && r.owner && (extUsd[r.owner] || 0) >= (r.maxUsd || 0)) return true;", ""],
  ["a third-party engine sets exact:true", "if (decl.exact || decl.inFunnel) throw new Error('sysrouter: third-party engines cannot set exact or inFunnel');", ""],
  ["a reply with no kind writes an agree row", "if (kind === 'event') {", "if (kind === undefined || kind === 'event') {"],
  ["a creature unsure row overwrites person lastPick", "if (r._from) o.from = r._from;", ""],
  ["a creature tick aborts person in-flight emote", "const sk = r.input === 'both' ? rid + ':' + from : rid;", "const sk = rid;"],
  ["an unexposed fuzzy command logs none instead of unexposed", "if (r.unexposed && r.unexposed.includes(pick)) { x.did = 0; return row(r, 'unexposed', x); }", ""],
  ["workerEngine accepts malformed primitive output", "if (checked === null) { entry.reject(new Error('sysrouter: bad_answer')); return; }", "", W],
  ["workerEngine forwards invalid worker errors as ok", "if (!msg.ok) { entry.reject(new Error(String(msg.error || 'worker error'))); return; }", "", W],
  ["boot exposes all 8 commands when host.command is used without host.commands", "const DEFAULT_COMMAND_KINDS = ['halt', 'still', 'follow', 'unfollow'];", "const DEFAULT_COMMAND_KINDS = Object.keys(FUZZY.on);", BOOT],
  ["boot publishes unsealed router instead of frozen port", "w.SysRouter = sr.port();", "w.SysRouter = sr;", BOOT],
  ["L12: plugin registers kind outside its namespace", "if (!kind.startsWith(ns)) throw new Error('sysrouter: kind outside plugin namespace: ' + kind);", "", REG],
  ["L12: workerEngine silently defaults missing primitive to choice", "if (!primitive) return Promise.reject(new Error('sysrouter: unknown primitive'));", "if (!primitive) return Promise.resolve({ output: 'ok' });", W],
  ["L13: suppressed preference still executes behavior", "if (suppressed[r.id] && suppressed[r.id].has(pick)) { x.did = 0; return row(r, 'suppressed', x); }", ""],
  ["L12: unknown primitive kind is accepted on provider", "if (!pk || pk.family !== 'primitive') throw new Error('sysrouter: unknown primitive ' + k);", ""],
  ["D-24: a two-speaker route is not told who spoke", "const req = r.input === 'both' ? { state, from, questions: { q: r.question } } : { state, questions: { q: r.question } }", "const req = { state, questions: { q: r.question } }"],
  ["D-24: every route is told the speaker, changing one-speaker requests", "const req = r.input === 'both' ? { state, from, questions: { q: r.question } } : { state, questions: { q: r.question } }", "const req = { state, from, questions: { q: r.question } }"],
  ["D-24: a speech-fired capability is not told who spoke", "if (speaker) req.from = speaker;", ""],
  ["a plugin capability's gate is silently dropped by calibrate()", "if (!FLEX_ID.test(rawRid) || !table[rawRid] || typeof table[rawRid] !== 'object') continue;", "if (!ID.test(rawRid) || !table[rawRid] || typeof table[rawRid] !== 'object') continue;"],
  ["D-24: the worker message drops the speaker", "worker.postMessage(from ? { id, primitive, input, from } : { id, primitive, input });", "worker.postMessage({ id, primitive, input });", W]
];

const dir = mkdtempSync(tmpdir() + "/sysrouter-mutants-");
for (const e of readdirSync(ROOT)) if (e !== "src" && e !== "node_modules") symlinkSync(ROOT + e, dir + "/" + e);
mkdirSync(dir + "/src"); for (const f of readdirSync(ROOT + "src")) copyFileSync(ROOT + "src/" + f, dir + "/src/" + f);
// node resolves an imported file to its real path, so the tests must be real files beside the mutated src
rmSync(dir + "/test"); mkdirSync(dir + "/test"); for (const f of readdirSync(ROOT + "test")) if (f.endsWith(".mjs")) copyFileSync(ROOT + "test/" + f, dir + "/test/" + f); else symlinkSync(ROOT + "test/" + f, dir + "/test/" + f);
rmSync(dir + "/bench"); mkdirSync(dir + "/bench"); for (const f of readdirSync(ROOT + "bench")) copyFileSync(ROOT + "bench/" + f, dir + "/bench/" + f);

const SUITE = [["test/test_router.mjs"], ["test/test_providers.mjs"], ["test/test_emote_ngram.mjs"], ["test/test_boot.mjs"], ["test/test_extensibility.mjs"], ["test/fuzz_router.mjs", "8000"]];
const runs = () => { for (const [t, ...a] of SUITE) { const r = spawnSync(process.execPath, [dir + "/" + t, ...a], { cwd: dir, encoding: "utf8", timeout: 120000 }); if (r.status !== 0) return t.replace("test/", ""); } return ""; };

for (const [file, src] of Object.entries(SOURCES)) writeFileSync(dir + "/" + file, src);
check("the unmutated router passes in the temporary copy (the harness itself is sound)", runs() === "");
let killed = 0;
for (const [law, find, put, target] of MUTANTS) {
  const file = target || R, orig = SOURCES[file];
  const finds = [].concat(find), puts = [].concat(put);
  if (!finds.every((f) => orig.includes(f))) { check("mutant applies: " + law, false, "text not found in " + file + " (the source moved: update this mutant)"); continue; }
  writeFileSync(dir + "/" + file, finds.reduce((src, f, i) => src.replace(f, puts[i]), orig));
  const by = runs();
  writeFileSync(dir + "/" + file, orig);
  if (check("caught — " + law, by !== "", "SURVIVED: no test noticed")) { killed++; console.log("  caught by " + by.padEnd(22) + " " + law); }
}
rmSync(dir, { recursive: true, force: true });
console.log("  " + killed + " of " + MUTANTS.length + " deliberately broken routers were caught");
done("mutation check");

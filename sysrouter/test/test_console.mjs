// test_console.mjs — the SysRouter Console's logic: settings forms generated from settings kinds,
// manifests described in plain words, the registry the active plugins make, and the checks a
// registered model and its answers must pass. The page itself only draws what these return.

import { readFileSync } from "node:fs";
import { check, done } from "./t.mjs";
import { settingsFields, settingsDefaults, readControl, checkSettings } from "../panel/lib/settings-form.js";
import { STAGE_HINTS, permissionLines, describeManifest, buildKindRegistry, providersByPrimitive, tryKindDeclaration } from "../panel/lib/plugins.js";
import { BUILTIN_MODELS, checkModelDecl, checkNgramModel, coverage, checkChoiceAnswer } from "../panel/lib/models.js";
import { ngramProvider } from "../src/s1-ngram.js";

const ROOT = new URL("..", import.meta.url).pathname;
const manifest = (p) => JSON.parse(readFileSync(ROOT + "ext/" + p + "/plugin.json", "utf8"));
const emote = manifest("emote"), template = manifest("_template"), fuzzy = manifest("fuzzy");
const emoteSettings = emote.kinds.find((k) => k.kind === emote.settings.kind);

// --- settings forms (D-21) ---
const fields = settingsFields(emoteSettings);
check("one control per declared setting, in order", fields.map((f) => f.key).join() === "speakers,crossfadeMs,placement,size,frame,hidden", fields.map((f) => f.key));
check("enum becomes a select with its values", fields[0].control === "select" && fields[0].values.join() === "both,person,creature");
check("int becomes a number with its range", fields[1].control === "number" && fields[1].min === 0 && fields[1].max === 1000 && fields[1].step === 1);
check("bool becomes a checkbox", fields[5].control === "checkbox");
check("labels are readable", fields[1].label === "Crossfade Ms");
check("defaults come from the kind", JSON.stringify(settingsDefaults(emoteSettings)) === JSON.stringify({ speakers: "both", crossfadeMs: 300, placement: "br", size: 176, frame: "oled", hidden: false }));
check("an empty value means not set", readControl(fields[1], "").value === undefined);
check("a number control refuses text", !readControl(fields[1], "abc").ok);
check("a JSON control parses JSON", readControl({ control: "json" }, '{"a":1}').value.a === 1);
check("a JSON control refuses bad JSON", !readControl({ control: "json" }, "{a").ok);
let r = checkSettings(emoteSettings, { size: 200 });
check("a valid change is accepted and the rest take defaults", r.ok && r.value.size === 200 && r.value.frame === "oled");
r = checkSettings(emoteSettings, { size: 999 });
check("an out-of-range value is refused on its field", !r.ok && r.errors[0].key === "size" && /max 260/.test(r.errors[0].reason), r.errors);
r = checkSettings(emoteSettings, { frame: "neon" });
check("a value outside an enum is refused", !r.ok && r.errors[0].key === "frame");
r = checkSettings(emoteSettings, { extra: 1 });
check("an undeclared setting is refused", !r.ok && r.errors[0].key === "extra");
r = checkSettings(emoteSettings, { __proto__: { polluted: 1 } });
check("a prototype key never becomes a setting", r.ok && !("polluted" in r.value));
check("a kind with no record declares no settings", settingsFields({ kind: "x/y@1", data: { block: "bool" } }).length === 0 && !checkSettings({ kind: "x/y@1" }, {}).ok);

// --- manifests in plain words ---
const d = describeManifest(emote);
check("capabilities list their primitive and 13 options", d.capabilities[0].primitive === "sr/primitive.choice@1" && d.capabilities[0].options.length === 13);
check("the settings kind is found", d.settingsKind && d.settingsKind.kind === "emote/settings@1");
check("triggers show stream and command", d.triggers[0].on === "sr/speech" && d.triggers[0].command === "emote/read.run");
check("bundled content is listed", d.content[0].bundled.length === 3);
const perm = permissionLines(emote).join(" | ");
check("permissions read in plain words", /Listens to: sr\/speech/.test(perm) && /Publishes on its own stream: emote\/face/.test(perm) && /Requests no commands/.test(perm) && /use no network/.test(perm) && /Spends no money/.test(perm), perm);
check("network hosts are named", /contact: api\.example\.com/.test(permissionLines({ name: "x", engines: [{ network: ["api.example.com"] }] }).join()));
check("a missing manifest describes as null", describeManifest(null) === null);
check("every validator stage has a hint", ["V1", "V2", "V3", "V4", "V5", "V6", "V7", "V8", "V9", "V10", "V11"].every((s) => typeof STAGE_HINTS[s] === "string"));

// --- the registry the active plugins make ---
let reg = buildKindRegistry([emote, template]);
check("core and plugin kinds share one registry", reg.registry.resolve("sr/primitive.choice@1") && reg.registry.resolve("emote/pick@1") && reg.registry.resolve("template/settings@1") && !reg.refused.length);
check("plugin kinds keep their owner", reg.registry.resolve("emote/pick@1").owner === "emote" && reg.registry.resolve("emote/pick@1").tier === "extension");
check("an inactive plugin adds nothing", !buildKindRegistry([template]).registry.resolve("emote/pick@1"));
reg = buildKindRegistry([{ name: "bad", kinds: [{ kind: "other/x@1", family: "setting", data: { block: "bool" } }] }]);
check("a kind outside its namespace is refused and reported", reg.refused.length === 1 && /namespace/.test(reg.refused[0].reason), reg.refused);
reg = buildKindRegistry([{ name: "bad", kinds: [{ kind: "bad/x@1", family: "plugin" }] }]);
check("a plugin cannot declare a core-only family", reg.refused.length === 1 && /family/.test(reg.refused[0].reason), reg.refused);
const prov = providersByPrimitive([{ id: "a", provides: ["sr/primitive.choice@1"], from: "plugin x" }, { id: "b", provides: ["sr/primitive.choice@1", "sr/primitive.noul@1"] }]);
check("providers are grouped by primitive", prov["sr/primitive.choice@1"].length === 2 && prov["sr/primitive.noul@1"][0].id === "b");

// --- drafting a kind ---
check("a good draft registers", tryKindDeclaration('{"kind":"my/s@1","family":"setting","data":{"block":"bool"}}', "my").ok);
check("a draft outside its namespace is refused", /namespace/.test(tryKindDeclaration('{"kind":"other/s@1","family":"setting"}', "my").reason));
check("a draft with an unknown block is refused", /building block/.test(tryKindDeclaration('{"kind":"my/s@1","family":"setting","data":{"block":"regex"}}', "my").reason));
check("a draft that is not JSON is refused", /JSON/.test(tryKindDeclaration("{kind:", "my").reason));

// --- model declarations ---
check("built-in models declare valid ids and types", BUILTIN_MODELS.every((m) => checkModelDecl(m).ok), BUILTIN_MODELS.map((m) => checkModelDecl(m).errors));
check("a hosted model needs vendor/model", !checkModelDecl({ id: "x", title: "X", type: "hosted", hosted: { model: "clef" } }).ok);
check("a hosted model with a provider pin passes", checkModelDecl({ id: "x", title: "X", type: "hosted", hosted: { model: "cloudflare/clef", provider: "deepinfra", usdPerMTok: 0.19 } }).ok);
check("a file model needs its file", !checkModelDecl({ id: "x", title: "X", type: "ngram" }).ok);
check("ids are unique", !checkModelDecl({ id: "clef", title: "X", type: "hosted", hosted: { model: "a/b" } }, new Set(["clef"])).ok);
check("a bad id is refused", !checkModelDecl({ id: "Bad Id", title: "X", type: "hosted", hosted: { model: "a/b" } }).ok);

// --- n-gram files ---
const ngram = JSON.parse(readFileSync(ROOT + "models/express.ngram.json", "utf8"));
const nc = checkNgramModel(ngram);
check("the shipped n-gram passes the file check", nc.ok && nc.info.classes.length === 6, nc.errors);
check("a truncated weight table is caught", !checkNgramModel(Object.assign({}, ngram, { w: ngram.w.slice(0, 400) })).ok);
check("a missing bias is caught", !checkNgramModel(Object.assign({}, ngram, { b: ngram.b.slice(1) })).ok);
check("a non-object is refused", !checkNgramModel([1, 2]).ok);
const emoteOpts = Object.keys(emote.capabilities[0].steps[0].question.criteria);
const cv = coverage(ngram.classes, emoteOpts);
check("the 6-label n-gram covers none of the 13 EFK-1 ids", cv.covered.length === 0 && cv.missing.length === 13 && cv.extra.length === 6);

// --- answers against the choice contract ---
const q = emote.capabilities[0].steps[0].question;
const ans = ngramProvider(ngram).ask({ questions: { q }, state: "watch out" }).answers.q;
check("an engine that does not cover the question abstains, and the check says so", !checkChoiceAnswer(emoteOpts, ans).ok && /abstained/.test(checkChoiceAnswer(emoteOpts, ans).issues[0]));
const even = Object.fromEntries(emoteOpts.map((k) => [k, 1 / 13]));
let c = checkChoiceAnswer(emoteOpts, { choice: "1f60a", probabilities: even });
check("a complete answer passes", c.ok && c.choice === "1f60a" && Math.abs(c.sum - 1) < 1e-9);
c = checkChoiceAnswer(emoteOpts, { probabilities: Object.assign({}, even, { happy: 0.1 }) });
check("a probability for an undeclared option is caught", !c.ok && c.issues.some((i) => /undeclared/.test(i)));
c = checkChoiceAnswer(emoteOpts, { probabilities: { "1f60a": 0.9 } });
check("a renormalized subset is caught", !c.ok && c.issues.some((i) => /12 of 13/.test(i)) && c.issues.some((i) => /sum/.test(i)), c.issues);
c = checkChoiceAnswer(emoteOpts, { probabilities: Object.assign({}, even, { "1f60a": 1.5 }) });
check("a probability above 1 is caught", !c.ok);
c = checkChoiceAnswer(emoteOpts, { choice: "1f600", probabilities: even });
check("a choice outside the options is caught", !c.ok);

done("console");

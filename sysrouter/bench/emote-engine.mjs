// emote-engine.mjs — builds the emote plugin's n-gram engine source (ext/emote/engines/ngram.js).
// Shared by bench/train-emote.mjs, which writes the file, and test/test_emote_ngram.mjs, which checks
// that the committed file is exactly what this would build from the current template, engine code and model.

import { readFileSync } from "node:fs";
import { ROOT } from "./lib.mjs";

// the plugin engine's source: the template, with src/s1-ngram.js (its exports made local) and this model inlined
export function engineSource(m) {
  const tpl = readFileSync(ROOT + "bench/emote-engine.template.js", "utf8"), src = readFileSync(ROOT + "src/s1-ngram.js", "utf8").replace(/^export /gm, "");
  if (!tpl.includes("/*NGRAM*/") || !tpl.includes("/*MODEL*/null")) throw new Error("emote-engine.template.js is missing a marker");
  return tpl.replace("/*NGRAM*/", () => src).replace("/*MODEL*/null", () => JSON.stringify({ id: m.id, dim: m.dim, feat: m.feat, roles: m.roles, classes: m.classes, temp: m.temp, b: m.b, scale: m.scale, w: m.w }));
}

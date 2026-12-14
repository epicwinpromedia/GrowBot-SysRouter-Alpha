// models.js — registering a model as an engine, and checking what it answers. Pure functions
// shared by the console's Models screen and the tests.
//
// A model declaration is data. Three types, matching the three ways an engine exists today:
//   ngram   a hashed n-gram weight file (src/s1-ngram.js runs it, in the page, no network)
//   worker  an engine script run in a dedicated Worker (SRP-1 §6.1, src/worker-engine.js)
//   hosted  a decision model behind the shared /systemone contract (src/s1-http.js), reached
//           through the key resolver (src/keys.js), so the console never holds a key
// Every type answers the same question with the same shape: { choice, probabilities }.

export const MODEL_TYPES = Object.freeze(['ngram', 'worker', 'hosted']);
const ID = /^[a-z][a-z0-9_.-]{0,39}$/;
const HOSTED_MODEL = /^[a-z0-9][a-z0-9._-]{0,63}\/[a-z0-9][a-z0-9._:-]{0,63}$/i;
const CLASS_KEY = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/;

// The engines the console offers before anyone registers one. Files are repository paths
// relative to sysrouter/; hosted ids are OpenRouter's (research/VENDORS.md).
export const BUILTIN_MODELS = Object.freeze([
  Object.freeze({ id: 'emote-ngram-v2', type: 'ngram', builtin: true, title: 'Emote n-gram v2 (13 faces, reads who spoke)', source: 'models/emote.ngram.json', provides: ['sr/primitive.choice@1'] }),
  Object.freeze({ id: 'emote-lexicon', type: 'worker', builtin: true, title: 'Emote lexicon (pilot, 13 emotes)', source: 'ext/emote/engines/sentiment-lexicon.js', provides: ['sr/primitive.choice@1'] }),
  Object.freeze({ id: 'express-ngram-v1', type: 'ngram', builtin: true, title: 'Express n-gram v1 (6 labels)', source: 'models/express.ngram.json', provides: ['sr/primitive.choice@1'] }),
  Object.freeze({ id: 'jev', type: 'hosted', builtin: true, title: 'Jev 1.14 (TypeSafe)', hosted: { model: 'typesafe/jev-1.14' }, provides: ['sr/primitive.choice@1', 'sr/primitive.noul@1', 'sr/primitive.score@1'] }),
  Object.freeze({ id: 'clef', type: 'hosted', builtin: true, title: 'Clef (Cloudflare)', hosted: { model: 'cloudflare/clef' }, provides: ['sr/primitive.choice@1', 'sr/primitive.noul@1', 'sr/primitive.score@1'] }),
  Object.freeze({ id: 'clef-flash', type: 'hosted', builtin: true, title: 'Clef-flash (Cloudflare)', hosted: { model: 'cloudflare/clef-flash' }, provides: ['sr/primitive.choice@1', 'sr/primitive.noul@1', 'sr/primitive.score@1'] })
]);

// Check a declaration a person typed into the Register form. Returns { ok, errors: [string] }.
export function checkModelDecl(d, taken) {
  const errors = [];
  if (!d || typeof d !== 'object') return { ok: false, errors: ['declaration must be an object'] };
  if (!ID.test(d.id || '')) errors.push('id: lowercase letters, digits, ".", "_" or "-", starting with a letter, at most 40');
  else if (taken && taken.has(d.id)) errors.push('id: "' + d.id + '" is already registered');
  if (typeof d.title !== 'string' || !d.title.trim() || d.title.length > 60 || /[\r\n]/.test(d.title)) errors.push('title: one line, 1 to 60 characters');
  if (!MODEL_TYPES.includes(d.type)) errors.push('type: one of ' + MODEL_TYPES.join(', '));
  if (d.type === 'hosted') {
    const h = d.hosted || {};
    if (!HOSTED_MODEL.test(h.model || '')) errors.push('model: "vendor/model", for example cloudflare/clef-flash');
    if (h.provider !== undefined && h.provider !== '' && !/^[a-z0-9][a-z0-9._-]{0,39}$/i.test(h.provider)) errors.push('provider: a provider slug such as deepinfra, or empty');
    if (h.usdPerMTok !== undefined && !(Number.isFinite(+h.usdPerMTok) && +h.usdPerMTok >= 0)) errors.push('price: a number of dollars per million input tokens, 0 or more');
  }
  if ((d.type === 'ngram' || d.type === 'worker') && !d.builtin && !d.asset) errors.push('file: choose the model file to register');
  return { ok: !errors.length, errors };
}

// Check an n-gram weight file before it is registered: the shape src/s1-ngram.js expects,
// down to the weight table's exact size. Returns { ok, errors, info }.
export function checkNgramModel(m) {
  const errors = [];
  if (!m || typeof m !== 'object' || Array.isArray(m)) return { ok: false, errors: ['the file is not a JSON object'], info: null };
  if (typeof m.id !== 'string' || !m.id) errors.push('id: missing');
  if (!Number.isInteger(m.dim) || m.dim < 16 || m.dim > 1 << 20) errors.push('dim: an integer table width (16 to 1048576)');
  const C = Array.isArray(m.classes) ? m.classes.length : 0;
  if (!C) errors.push('classes: a list of the option keys this model scores');
  else {
    if (new Set(m.classes).size !== C) errors.push('classes: duplicate class');
    for (const c of m.classes) if (typeof c !== 'string' || !CLASS_KEY.test(c)) { errors.push('classes: "' + c + '" is not an option key'); break; }
  }
  if (!Array.isArray(m.b) || m.b.length !== C || !m.b.every(Number.isFinite)) errors.push('b: one finite bias per class');
  if (!Array.isArray(m.scale) || m.scale.length !== C || !m.scale.every((v) => Number.isFinite(v) && v > 0)) errors.push('scale: one positive scale per class');
  if (!(Number.isFinite(m.temp) && m.temp > 0)) errors.push('temp: a positive temperature');
  if (m.feat !== undefined && m.feat !== 1 && m.feat !== 2) errors.push('feat: the feature set, 1 or 2 (src/s1-ngram.js)');
  if (m.roles !== undefined && (!Array.isArray(m.roles) || !m.roles.every((r) => r === 'person' || r === 'creature'))) errors.push('roles: the speakers the model reads, "person" and/or "creature" (D-24)');
  let wBytes = -1;
  if (typeof m.w !== 'string') errors.push('w: base64 int8 weights');
  else { try { wBytes = atob(m.w).length; } catch (e) { errors.push('w: not valid base64'); } }
  if (wBytes >= 0 && Number.isInteger(m.dim) && C && wBytes !== m.dim * C) errors.push('w: ' + wBytes + ' weights, expected dim × classes = ' + m.dim * C);
  return { ok: !errors.length, errors, info: errors.length ? null : { id: m.id, classes: m.classes.slice(), dim: m.dim, weights: wBytes, feat: m.feat || 1, roles: Array.isArray(m.roles) ? m.roles.slice() : [] } };
}

// How a model's own classes line up with a question's options.
export function coverage(classes, options) {
  const c = new Set(classes || []), o = new Set(options || []);
  return {
    covered: [...o].filter((k) => c.has(k)),
    missing: [...o].filter((k) => !c.has(k)),
    extra: [...c].filter((k) => !o.has(k))
  };
}

// Check one choice answer against the question it answered. Every engine is held to the same
// contract: probabilities only over declared options, each in [0, 1], summing to about 1, and a
// choice among them. Returns { ok, issues, choice, p, sum, ranked }.
export function checkChoiceAnswer(options, a) {
  const issues = [], opts = new Set(options || []);
  if (!a || typeof a !== 'object') return { ok: false, issues: ['no answer'], choice: null, p: 0, sum: 0, ranked: [] };
  if (a.abstain) return { ok: false, issues: ['abstained: the model does not score every option of this question'], choice: null, p: 0, sum: 0, ranked: [] };
  const probs = a.probabilities && typeof a.probabilities === 'object' ? a.probabilities : null;
  if (!probs) issues.push('no probabilities');
  const ranked = [];
  let sum = 0;
  if (probs) for (const k of Object.keys(probs)) {
    const v = probs[k];
    if (!opts.has(k)) issues.push('probability for undeclared option "' + k + '"');
    if (typeof v !== 'number' || !(v >= 0 && v <= 1)) issues.push('probability for "' + k + '" is not in [0, 1]');
    else { sum += v; ranked.push([k, v]); }
  }
  ranked.sort((x, y) => y[1] - x[1]);
  if (probs && Math.abs(sum - 1) > 0.02) issues.push('probabilities sum to ' + sum.toFixed(3) + ', not 1');
  const missing = [...opts].filter((k) => !probs || !(k in probs));
  if (probs && missing.length) issues.push('no probability for ' + missing.length + ' of ' + opts.size + ' options');
  const choice = typeof a.choice === 'string' ? a.choice : ranked.length ? ranked[0][0] : null;
  if (choice !== null && !opts.has(choice)) issues.push('choice "' + choice + '" is not a declared option');
  return { ok: !issues.length, issues, choice, p: choice && probs ? +probs[choice] || 0 : 0, sum, ranked };
}

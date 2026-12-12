// settings-form.js — turns a plugin's settings kind into a form, and a form back into a
// checked settings value (SRP-1 §8, decision D-21). Pure functions, zero dependencies, so the
// console and the tests share one definition of what a valid setting is.
//
// A settings kind is a `record` block (validator.js). Each field becomes one control:
//   bool → checkbox · int, num → number (min, max) · enum → select · str → text (maxLen)
//   anything else (list, map, record, emoji, …) → a JSON text area, checked the same way.
// The value a person saves is always re-checked by validateBlock, the same function the
// plugin validator uses, so the form can never accept what the standard refuses.

import { validateBlock } from '../../src/validator.js';

const SIMPLE = new Set(['bool', 'int', 'num', 'enum', 'str']);

// The record block a settings kind declares, or null when the kind has none.
export function settingsBlock(kindDecl) {
  const d = kindDecl && kindDecl.data;
  return d && (d.block || d.type) === 'record' && d.fields && typeof d.fields === 'object' ? d : null;
}

// One descriptor per field, in declaration order: what control to draw and its limits.
export function settingsFields(kindDecl) {
  const rec = settingsBlock(kindDecl);
  if (!rec) return [];
  return Object.keys(rec.fields).map((key) => {
    const f = rec.fields[key], block = f.type || f, kind = block.block || block.type;
    const control = !SIMPLE.has(kind) ? 'json' : kind === 'bool' ? 'checkbox' : kind === 'enum' ? 'select' : kind === 'str' ? 'text' : 'number';
    return Object.freeze({
      key, control, block,
      label: key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase()),
      required: !!f.required,
      default: f.default,
      min: block.min, max: block.max,
      step: kind === 'int' ? 1 : 'any',
      values: kind === 'enum' && Array.isArray(block.values) ? block.values.slice() : null,
      maxLen: kind === 'str' ? block.maxLen : undefined
    });
  });
}

// The value the kind produces when nothing has been set: every declared default.
export function settingsDefaults(kindDecl) {
  const out = {};
  for (const f of settingsFields(kindDecl)) if (f.default !== undefined) out[f.key] = f.default;
  return out;
}

// One control's raw string (or checkbox boolean) → the typed value its block expects.
// Returns { ok, value } or { ok: false, reason }. Empty input means "not set" (undefined).
export function readControl(field, raw) {
  if (field.control === 'checkbox') return { ok: true, value: !!raw };
  const s = raw === undefined || raw === null ? '' : String(raw);
  if (s === '') return { ok: true, value: undefined };
  if (field.control === 'number') {
    const n = Number(s);
    return Number.isFinite(n) ? { ok: true, value: n } : { ok: false, reason: 'not a number' };
  }
  if (field.control === 'json') {
    try { return { ok: true, value: JSON.parse(s) }; } catch (e) { return { ok: false, reason: 'not valid JSON' }; }
  }
  return { ok: true, value: s };
}

// The whole settings value, checked against the kind. Missing optional fields take their
// defaults, exactly as validateBlock fills them. Returns { ok, value, errors: [{ key, reason }] }.
export function checkSettings(kindDecl, values) {
  const rec = settingsBlock(kindDecl);
  if (!rec) return { ok: false, value: null, errors: [{ key: '$', reason: 'this kind declares no record of settings' }] };
  const clean = {};
  for (const k of Object.keys(values || {})) if (values[k] !== undefined) clean[k] = values[k];
  const r = validateBlock(rec, clean, { kind: kindDecl.kind }, '$', 0);
  if (r.ok) return { ok: true, value: Object.assign({}, r.value), errors: [] };
  return { ok: false, value: null, errors: r.errors.map((e) => ({ key: e.path.replace(/^\$\.?/, '').split(/[.[]/)[0] || '$', reason: e.reason })) };
}

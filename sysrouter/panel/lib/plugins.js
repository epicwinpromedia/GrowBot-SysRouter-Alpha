// plugins.js — what the console says about a plugin: its manifest in plain words, what each
// validator stage means when it refuses, and the kind registry the active plugins add up to.
// Pure functions, zero dependencies besides the core modules they explain.

import { createKindRegistry } from '../../src/registry.js';

// SRP-1 §5.1: one line per validator stage, shown beside a refusal so a developer knows
// which part of the package to look at without opening the standard.
export const STAGE_HINTS = Object.freeze({
  V1: 'Container: the ZIP or file map itself (paths, sizes, duplicate or unsafe entries).',
  V2: 'Manifest: plugin.json must be JSON with only the SRP-1 fields, and valid header text.',
  V3: 'Versions: "standard" must be "srp/1" and "core" must be "3".',
  V4: 'Namespace: every id (kinds, streams, engines, capabilities, commands, triggers) starts with "<name>/".',
  V5: 'Kinds: each kind needs a namespaced id with @version, an allowed family and a block spec built from the closed blocks.',
  V6: 'Contracts: engines must say which primitive kinds they provide; content must name its kind.',
  V7: 'Files: every file in the package is referenced by the manifest, and every reference exists.',
  V8: 'Privilege: third-party plugins cannot declare exact or in-funnel engines, or reserved commands.',
  V9: 'Content: bundled content (FaceKits) is validated against its own standard, and its hash must match.',
  V10: 'Block list: this plugin or one of its content packages is blocked by hash or name.',
  V11: 'Exposure: the plugin asks for a stream or command this instance does not expose.'
});

const arr = (v) => (Array.isArray(v) ? v : []);

// The person-facing summary of what a plugin may do (D-21: "permissions in plain words").
export function permissionLines(m) {
  const p = (m && m.permissions) || {}, ns = (m && m.name) + '/';
  const out = [];
  const streams = arr(p.streams);
  const reads = streams.filter((s) => !s.startsWith(ns)), owns = streams.filter((s) => s.startsWith(ns));
  out.push(reads.length ? 'Listens to: ' + reads.join(', ') : 'Listens to no streams');
  if (owns.length) out.push('Publishes on its own stream: ' + owns.join(', '));
  const cmds = arr(p.commands);
  out.push(cmds.length ? 'May request commands: ' + cmds.join(', ') : 'Requests no commands');
  const hosts = [...new Set(arr(m && m.engines).flatMap((e) => arr(e.network)))];
  out.push(hosts.length ? 'Its engines contact: ' + hosts.join(', ') : 'Its engines use no network');
  if (typeof p.perMin === 'number') out.push('At most ' + p.perMin + ' decisions a minute');
  if (typeof p.maxUsd === 'number') out.push(p.maxUsd > 0 ? 'Spending cap: $' + p.maxUsd : 'Spends no money');
  if (typeof p.storageMiB === 'number') out.push('Up to ' + p.storageMiB + ' MiB of storage on this device');
  return out;
}

// Everything the console's detail view shows, flattened from the manifest.
export function describeManifest(m) {
  if (!m || typeof m !== 'object') return null;
  const caps = arr(m.capabilities).map((c) => {
    const step = arr(c.steps)[0] || {}, q = step.question || {};
    return {
      id: c.id, mode: c.mode || 'shadow', primitive: step.primitive || '', engines: arr(step.engines),
      questionType: q.type || '', options: q.criteria ? Object.keys(q.criteria) : [], question: q, notFor: c.notFor || ''
    };
  });
  const settingsKindId = m.settings && m.settings.kind;
  return {
    name: m.name, title: m.title || m.name, version: m.version, author: m.author, license: m.license, summary: m.summary || '',
    kinds: arr(m.kinds).map((k) => ({ kind: k.kind, family: k.family, summary: k.summary || '' })),
    settingsKind: arr(m.kinds).find((k) => k.kind === settingsKindId) || null,
    streams: arr(m.streams).map((s) => ({ id: s.id, event: s.event || '', types: arr(s.types) })),
    engines: arr(m.engines).map((e) => ({ id: e.id, file: e.file, provides: arr(e.provides), network: arr(e.network) })),
    capabilities: caps,
    commands: arr(m.commands).map((c) => ({ id: c.id, capability: c.capability || '' })),
    triggers: arr(m.triggers).map((t) => ({ id: t.id, on: (t.on && t.on.stream) || '', command: t.command || '', mode: t.mode || 'shadow' })),
    content: arr(m.content).map((c) => ({ kind: c.kind, importable: !!c.import, bundled: arr(c.bundled).map((b) => b.file) })),
    surface: m.surface ? m.surface.file : '',
    permissions: permissionLines(m)
  };
}

// The two-layer registry as the active plugins make it: the core kinds plus each plugin's own,
// registered through the same path the router uses (tier 'extension', namespace enforced).
// Returns { registry, refused: [{ plugin, kind, reason }] } so a refusal is shown, not hidden.
export function buildKindRegistry(manifests) {
  const registry = createKindRegistry(), refused = [];
  for (const m of arr(manifests)) {
    for (const k of arr(m && m.kinds)) {
      try { registry.register(k, { tier: 'extension', name: m.name }); }
      catch (e) { refused.push({ plugin: m && m.name, kind: k && k.kind, reason: String(e.message || e).replace(/^sysrouter: /, '') }); }
    }
  }
  return { registry, refused };
}

// Which engine provides which primitive kind, across plugins and registered models.
// engines: [{ id, provides: [kind], from }] → { [primitiveKind]: [{ id, from }] }
export function providersByPrimitive(engines) {
  const out = Object.create(null);
  for (const e of arr(engines)) for (const k of arr(e.provides)) (out[k] = out[k] || []).push({ id: e.id, from: e.from || '' });
  return out;
}

// Try a kind declaration the way a plugin would register it, against a scratch registry, so a
// developer can iterate on a kind before packaging. Never touches the live registry.
export function tryKindDeclaration(text, namespace) {
  let decl;
  try { decl = JSON.parse(text); } catch (e) { return { ok: false, reason: 'not valid JSON: ' + e.message }; }
  const scratch = createKindRegistry();
  try {
    const id = scratch.register(decl, { tier: 'extension', name: namespace });
    return { ok: true, kind: id, entry: scratch.resolve(id) };
  } catch (e) { return { ok: false, reason: String(e.message || e).replace(/^sysrouter: /, '') }; }
}

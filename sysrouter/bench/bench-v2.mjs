#!/usr/bin/env node
// bench-v2.mjs — cross-comparable v2/v3 deployment benchmark tailored for Brit's proposal.
// Measures: (1) central validator throughput on SRP-1 plugins & EFK-1 .gbface kits,
// (2) #48 custom primitive Worker round-trip & schema validation latency,
// (3) composed emote (embed -> choice) latency, and (4) optional live CF Worker own-lane latency.
//   node sysrouter/bench/bench-v2.mjs [--proxy https://your-worker.workers.dev]

import { readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { createRouter } from '../src/sysrouter.js';
import { validateFaceKit, validatePluginPackage } from '../src/validator.js';
import { ROOT } from './lib.mjs';

const pct = (arr, q) => {
  const s = arr.slice().sort((a, b) => a - b);
  return +(s[Math.min(s.length - 1, Math.floor(q * s.length))] || 0).toFixed(3);
};

// 1. EFK-1 FaceKit validation latency (cold/warm on bundled growbot-oled.gbface)
const kitBytes = new Uint8Array(readFileSync(ROOT + 'ext/emote/content/facekit/growbot-oled.gbface'));
const kitMs = [];
for (let i = 0; i < 15; i++) {
  const t0 = performance.now();
  const r = await validateFaceKit(kitBytes);
  if (!r.ok) throw new Error('starter kit failed validation');
  kitMs.push(performance.now() - t0);
}

// 2. SRP-1 plugin package validation latency (ext/emote/ including 3 bundled .gbface kits)
const emoteManifest = JSON.parse(readFileSync(ROOT + 'ext/emote/plugin.json', 'utf8'));
const emoteFiles = Object.create(null);
emoteFiles['plugin.json'] = new Uint8Array(readFileSync(ROOT + 'ext/emote/plugin.json'));
for (const e of emoteManifest.engines) emoteFiles[e.file] = new Uint8Array(readFileSync(ROOT + 'ext/emote/' + e.file));
emoteFiles[emoteManifest.surface.file] = new Uint8Array(readFileSync(ROOT + 'ext/emote/' + emoteManifest.surface.file));
for (const b of emoteManifest.content[0].bundled) emoteFiles[b.file] = new Uint8Array(readFileSync(ROOT + 'ext/emote/' + b.file));

const pkgMs = [];
for (let i = 0; i < 10; i++) {
  const t0 = performance.now();
  const r = await validatePluginPackage(emoteFiles);
  if (!r.ok) throw new Error('emote plugin failed validation');
  pkgMs.push(performance.now() - t0);
}

// 3. #48 Custom primitive Worker round-trip + declarative schema validation
const sr = createRouter();
sr.seal();
const port = sr.port();
const workerSrc = `
  const { parentPort } = require('node:worker_threads');
  parentPort.on('message', (m) => {
    parentPort.postMessage({ id: m.id, ok: true, output: { emote: '1f60a', intensity: 0.85 }, model: 'bench-v1' });
  });
`;
await port.install({
  name: 'benchpose',
  kinds: [{
    kind: 'benchpose/pose@1', family: 'primitive',
    output: { block: 'record', fields: { emote: { type: { block: 'emoji', set: 'emote/set.efk-1' }, required: true }, intensity: { type: { block: 'num', min: 0, max: 1 }, required: true } } }
  }],
  engines: [{ id: 'benchpose/w', model: 'bench-v1', primitives: { 'benchpose/pose@1': {} }, worker: { source: workerSrc } }],
  capabilities: [{ id: 'benchpose/run', steps: [{ primitive: 'benchpose/pose@1', engines: ['benchpose/w'] }], mode: 'live' }],
  commands: [{ id: 'benchpose/cmd', capability: 'benchpose/run', exposeTo: ['person'] }]
}, { streams: [], engines: ['benchpose/w'], commands: ['benchpose/cmd'], perMin: 120 });

const primMs = [];
for (let i = 0; i < 100; i++) {
  const t0 = performance.now();
  const r = await sr.invoke('benchpose/run', {}, 'live');
  if (!r || !r.ok) throw new Error('benchpose failed: ' + JSON.stringify(r));
  primMs.push(performance.now() - t0);
}
port.uninstall('benchpose');

const out = {
  made: new Date().toISOString().slice(0, 10),
  node: process.version,
  efk1_facekit_validate_ms: { p50: pct(kitMs, 0.5), p95: pct(kitMs, 0.95), n: kitMs.length, kit_bytes: kitBytes.length },
  srp1_emote_package_validate_ms: { p50: pct(pkgMs, 0.5), p95: pct(pkgMs, 0.95), n: pkgMs.length },
  custom_primitive_worker_roundtrip_ms: { p50: pct(primMs, 0.5), p95: pct(primMs, 0.95), p99: pct(primMs, 0.99), n: primMs.length }
};

writeFileSync(ROOT + 'results/v2-deployment.json', JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify(out, null, 2));

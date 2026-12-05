#!/usr/bin/env node
// srp-validate.mjs — CLI validator for SRP-1 plugin packages (.srp or folder) and EFK-1 FaceKits (.gbface).
// Uses the exact same central validator module as the runtime (ARCHITECTURE A9, SRP-1 §11).
//   node sysrouter/tools/srp-validate.mjs <path-to-plugin-or-gbface>

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { validatePluginPackage, validateFaceKit } from '../src/validator.js';

function walkDir(dir, base, out) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkDir(full, base, out);
    else if (entry.isFile()) out[relative(base, full).replace(/\\/g, '/')] = new Uint8Array(readFileSync(full));
  }
  return out;
}

const target = process.argv[2];
if (!target) {
  console.error('Usage: node sysrouter/tools/srp-validate.mjs <plugin-dir | package.srp | kit.gbface>');
  process.exit(2);
}

const st = statSync(target);
let res, kind;
if (st.isDirectory()) {
  const files = walkDir(target, target, Object.create(null));
  if ('kit.json' in files && !('plugin.json' in files)) {
    kind = 'emote/facekit@1';
    res = await validateFaceKit(files);
  } else {
    kind = 'sr/plugin@1';
    res = await validatePluginPackage(files);
  }
} else {
  const bytes = new Uint8Array(readFileSync(target));
  if (target.endsWith('.gbface')) {
    kind = 'emote/facekit@1';
    res = await validateFaceKit(bytes);
  } else {
    kind = 'sr/plugin@1';
    res = await validatePluginPackage(bytes);
  }
}

if (res.ok) {
  console.log(`PASS ${kind}  state=${res.state}  hash=${res.hash}`);
  if (res.bundledHashes && Object.keys(res.bundledHashes).length) {
    for (const [f, h] of Object.entries(res.bundledHashes)) console.log(`  bundled ${f}  hash=${h}`);
  }
  process.exit(0);
} else {
  console.log(`FAIL ${kind}  state=${res.state}  (${res.errors.length} error(s))`);
  for (const e of res.errors) console.log(`  [${e.stage || e.kind || 'err'}] ${e.path || '$'}: ${e.reason}`);
  process.exit(1);
}

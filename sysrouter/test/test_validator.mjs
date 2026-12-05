// test_validator.mjs — conformance tests for src/validator.js (building blocks, emoji identity,
// ZIP/PNG checks, EFK-1 FaceKit validation, SRP-1 V1-V11 plugin validation, L14/L15).
import { deflateSync } from 'node:zlib';
import {
  EFK1_EMOTES, EFK1_NON_BASE_IDS, EFK1_SET_IDS,
  glyphToEmojiId, emojiIdToGlyph,
  validateBlock, validateBlockSpec, checkPng, crc32, buildZip, readZip,
  validateFaceKit, validatePluginPackage, questionHash
} from '../src/validator.js';

let pass = 0, fail = 0;
function ok(cond, name) { if (cond) pass++; else { fail++; console.log('  FAIL:', name); } }

// Minimal valid 256x256 RGBA PNG generator (real IHDR + IDAT + IEND)
function makePng(w, h) {
  const chunk = (type, data) => {
    const b = new Uint8Array(12 + data.length);
    const dv = new DataView(b.buffer);
    dv.setUint32(0, data.length, false);
    for (let i = 0; i < 4; i++) b[4 + i] = type.charCodeAt(i);
    b.set(data, 8);
    dv.setUint32(8 + data.length, crc32(b.subarray(4, 8 + data.length)), false);
    return b;
  };
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w, false); dv.setUint32(4, h, false);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  // One filter byte + w*4 zero bytes per row, zlib-compressed
  const raw = new Uint8Array(h * (1 + w * 4));
  const idat = new Uint8Array(deflateSync(raw));
  const parts = [sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let pos = 0;
  for (const p of parts) { out.set(p, pos); pos += p.length; }
  return out;
}

// 1. Building blocks conformance
ok(validateBlock({ block: 'bool' }, true).ok, 'bool valid');
ok(!validateBlock({ block: 'bool' }, 'true').ok, 'bool rejects string');
ok(validateBlock({ block: 'int', min: 1, max: 10 }, 5).ok, 'int valid');
ok(!validateBlock({ block: 'int', min: 1, max: 10 }, 5.5).ok, 'int rejects float');
ok(!validateBlock({ block: 'num', min: 0, max: 1 }, NaN).ok, 'num rejects NaN');
ok(!validateBlock({ block: 'num', min: 0, max: 1 }, Infinity).ok, 'num rejects Infinity');
ok(validateBlock({ block: 'str', format: 'semver', maxLen: 20 }, '1.2.3').ok, 'str semver valid');
ok(!validateBlock({ block: 'str', format: 'line', maxLen: 20 }, 'a\nb').ok, 'str line rejects newline');
ok(validateBlock({ block: 'str', format: 'prose', maxLen: 20 }, 'a\nb').ok, 'str prose allows newline');
ok(!validateBlock({ block: 'str', format: 'line', maxLen: 20 }, 'e\u0301').ok, 'str rejects non-NFC');
ok(!validateBlock({ block: 'str', format: 'line', maxLen: 20 }, 'hi\x07').ok, 'str rejects control char');
ok(validateBlock({ block: 'enum', values: ['a', 'b'] }, 'a').ok, 'enum valid');
ok(!validateBlock({ block: 'enum', values: ['a', 'b'] }, 'c').ok, 'enum rejects unknown');

// Record closed-fields & null-prototype frozen output
const recSpec = { block: 'record', fields: { a: { type: { block: 'int', min: 0, max: 9 }, required: true } } };
const recOk = validateBlock(recSpec, { a: 3 });
ok(recOk.ok && Object.getPrototypeOf(recOk.value) === null && Object.isFrozen(recOk.value), 'record returns frozen null-proto');
ok(!validateBlock(recSpec, { a: 3, extra: 1 }).ok, 'record refuses undeclared field');
ok(!validateBlock(recSpec, JSON.parse('{"a":3,"__proto__":{"x":1}}')).ok, 'record refuses __proto__');

// Map prototype key refusal
const mapSpec = { block: 'map', key: { block: 'str', format: 'key', maxLen: 20 }, value: { block: 'bool' }, maxEntries: 10 };
ok(!validateBlock(mapSpec, JSON.parse('{"constructor":true}')).ok, 'map refuses constructor key');
ok(!validateBlock(mapSpec, JSON.parse('{"__proto__":true}')).ok, 'map refuses __proto__ key');

// Getter trap refused
const getterObj = {};
Object.defineProperty(getterObj, 'a', { enumerable: true, get() { return 1; } });
ok(!validateBlock(recSpec, getterObj).ok, 'record refuses getter');

// Unknown block fails closed
ok(!validateBlock({ block: 'regex' }, 'abc').ok, 'unknown block fails closed');
ok(validateBlockSpec({ block: 'regex' }) !== null, 'validateBlockSpec rejects unknown block');

// 2. Emoji identity (EFK-1 §4)
ok(EFK1_EMOTES.length === 13, 'EFK-1 has 13 standard emotes');
ok(glyphToEmojiId('😮‍💨') === '1f62e-200d-1f4a8', 'ZWJ glyph -> ASCII id');
ok(emojiIdToGlyph('1f62e-200d-1f4a8') === '😮‍💨', 'ASCII id -> ZWJ glyph');
ok(validateBlock({ block: 'emoji', set: 'emote/set.efk-1' }, '😊').value === '1f60a', 'emoji block normalizes glyph to ASCII id');
ok(validateBlock({ block: 'emoji', set: 'emote/set.efk-1' }, '1f60a').value === '1f60a', 'emoji block accepts ASCII id');
ok(!validateBlock({ block: 'emoji', set: 'emote/set.efk-1' }, '🚀').ok, 'emoji block rejects out-of-set emoji');

// 3. PNG & ZIP security
const png256 = makePng(256, 256);
const png64 = makePng(64, 64);
ok(checkPng(png256, { width: 256, height: 256, rgbaOnly: true }).ok, 'valid 256x256 PNG passes');
ok(!checkPng(png64, { width: 256, height: 256, rgbaOnly: true }).ok, '64x64 PNG fails 256x256 check');
ok(!checkPng(new Uint8Array([1, 2, 3, 4]), { width: 256, height: 256 }).ok, 'non-PNG bytes fail');

const badZipTraversal = buildZip([{ name: '../evil.txt', data: new TextEncoder().encode('x') }]);
ok(!(await readZip(badZipTraversal)).ok, 'ZIP rejects path traversal');
const badZipDup = buildZip([
  { name: 'a.txt', data: new TextEncoder().encode('1') },
  { name: 'a.txt', data: new TextEncoder().encode('2') }
]);
ok(!(await readZip(badZipDup)).ok, 'ZIP rejects duplicate entries');

// 4. EFK-1 FaceKit validation
function makeValidKitFiles() {
  const entries = {};
  for (const id of EFK1_NON_BASE_IDS) entries[id] = { fps: 10, switch: 'momentary', holdMs: 2000 };
  const kitJson = {
    standard: 'efk/1', name: 'Test OLED', version: '1.0.0', author: 'Test',
    license: 'CC-BY-NC-4.0', pixelated: false, baseline: { fps: 6 }, entries
  };
  const files = [
    { name: 'kit.json', data: new TextEncoder().encode(JSON.stringify(kitJson)) },
    { name: 'preview.png', data: png256 }
  ];
  for (const id of EFK1_SET_IDS) files.push({ name: `faces/${id}/01.png`, data: png256 });
  return files;
}

const kitZip = buildZip(makeValidKitFiles());
const kitRes = await validateFaceKit(kitZip);
ok(kitRes.ok && kitRes.state === 'available' && /^[0-9a-f]{64}$/.test(kitRes.hash), 'valid EFK-1 .gbface passes with SHA-256 hash');

// Blocked kit hash (L15)
const blockedKit = await validateFaceKit(kitZip, { blockList: { content: new Set([kitRes.hash]) } });
ok(!blockedKit.ok && blockedKit.state === 'blocked', 'blocked FaceKit content hash is refused');

// Stowaway file in FaceKit fails
const stowFiles = makeValidKitFiles().concat([{ name: 'extra.txt', data: new TextEncoder().encode('hi') }]);
ok(!(await validateFaceKit(buildZip(stowFiles))).ok, 'FaceKit refuses stowaway file');

// Non-contiguous frames fail
const gapFiles = makeValidKitFiles().concat([{ name: 'faces/1f60a/03.png', data: png256 }]);
ok(!(await validateFaceKit(buildZip(gapFiles))).ok, 'FaceKit refuses non-contiguous frames (01, 03)');

// 5. SRP-1 Plugin package validation (V1-V11)
function makeValidPluginFiles(extra) {
  const manifest = {
    standard: 'srp/1', name: 'sample', version: '0.1.0', title: 'Sample Plugin',
    summary: 'Minimal test plugin.', author: 'Tester', license: 'MIT', core: '3',
    engines: [{ id: 'sample/eng', file: 'engines/eng.js', provides: ['sr/primitive.noul@1'], network: [] }],
    capabilities: [{ id: 'sample/cap', steps: [{ primitive: 'sr/primitive.noul@1', engines: ['sample/eng'] }] }],
    commands: [{ id: 'sample/cmd', capability: 'sample/cap' }],
    triggers: [{ id: 'sample/trig', on: { stream: 'sr/speech' }, command: 'sample/cmd', mode: 'shadow' }],
    permissions: { streams: ['sr/speech'], commands: [], engines: [], perMin: 10, maxUsd: 0 }
  };
  if (extra && extra.patch) Object.assign(manifest, extra.patch);
  const files = [
    { name: 'plugin.json', data: new TextEncoder().encode(JSON.stringify(manifest)) },
    { name: 'engines/eng.js', data: new TextEncoder().encode('onmessage = () => {};') }
  ];
  if (extra && extra.files) files.push(...extra.files);
  return files;
}

const pkgZip = buildZip(makeValidPluginFiles());
const pkgRes = await validatePluginPackage(pkgZip);
ok(pkgRes.ok && pkgRes.state === 'available' && /^[0-9a-f]{64}$/.test(pkgRes.hash), 'valid SRP-1 .srp passes V1-V9');

// Stowaway file refused (V7)
const pkgStow = buildZip(makeValidPluginFiles({ files: [{ name: 'engines/sneaky.js', data: new TextEncoder().encode('x') }] }));
ok(!(await validatePluginPackage(pkgStow)).ok, 'SRP-1 refuses unreferenced stowaway file (V7)');

// Namespace escape refused (V4)
const pkgNs = buildZip(makeValidPluginFiles({ patch: { commands: [{ id: 'other/cmd', capability: 'sample/cap' }] } }));
ok(!(await validatePluginPackage(pkgNs)).ok, 'SRP-1 refuses command outside plugin namespace (V4)');

// Reserved stop command refused (V8)
const pkgResv = buildZip(makeValidPluginFiles({ patch: { commands: [{ id: 'sample/cmd', capability: 'sample/cap', reserved: true }] } }));
ok(!(await validatePluginPackage(pkgResv)).ok, 'SRP-1 refuses reserved command in plugin (V8)');

// Separate content hash independence (L15): adding/changing bundled content does not change non-content files hash unless manifest changes
const pkgWithKit = makeValidPluginFiles({
  patch: {
    content: [{ kind: 'emote/facekit@1', import: true, bundled: [{ file: 'content/facekit/test.gbface', hash: kitRes.hash }] }]
  },
  files: [{ name: 'content/facekit/test.gbface', data: kitZip }]
});
const pkgKitRes = await validatePluginPackage(buildZip(pkgWithKit));
ok(pkgKitRes.ok && pkgKitRes.bundledHashes['content/facekit/test.gbface'] === kitRes.hash, 'SRP-1 validates bundled EFK-1 kit and verifies hash (V9)');

// Wrong bundled content hash fails V9
const pkgBadHash = makeValidPluginFiles({
  patch: {
    content: [{ kind: 'emote/facekit@1', import: true, bundled: [{ file: 'content/facekit/test.gbface', hash: '0'.repeat(64) }] }]
  },
  files: [{ name: 'content/facekit/test.gbface', data: kitZip }]
});
ok(!(await validatePluginPackage(buildZip(pkgBadHash))).ok, 'SRP-1 rejects bundled content hash mismatch (V9)');

// V11 exposure ceiling returns unavailable
const pkgUnavail = await validatePluginPackage(pkgZip, { exposed: { streams: new Set(), commands: new Set() } });
ok(!pkgUnavail.ok && pkgUnavail.state === 'unavailable', 'SRP-1 reports unavailable when requested stream is not exposed (V11)');

// 6. Question hash (ARCHITECTURE §5.4)
const q1 = { type: 'choice', instructions: 'Pick one', criteria: { a: 'A', b: 'B' } };
const q2 = { type: 'choice', instructions: 'Pick one edited', criteria: { a: 'A', b: 'B' } };
ok((await questionHash(q1, 'full')) !== (await questionHash(q2, 'full')), 'full questionHash changes when instructions change');
ok((await questionHash(q1, 'keys')) === (await questionHash(q2, 'keys')), 'keys questionHash stays invariant when instructions change');

console.log(`${pass} checks passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

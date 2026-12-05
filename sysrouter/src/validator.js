// validator.js — central building-block validator, emoji identity, ZIP/PNG archive checker,
// and SRP-1 / EFK-1 package validators (ARCHITECTURE §4, SRP-1 §5, EFK-1 §4-6). Zero dependencies.

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const dict = () => Object.create(null);

export const NS_ID = /^[a-z][a-z0-9_-]{0,31}\/[a-z][a-z0-9_.-]{0,39}$/;
export const KIND_ID = /^[a-z][a-z0-9_-]{0,31}\/[a-z][a-z0-9_.-]{0,39}@[1-9][0-9]{0,3}$/;
export const SIMPLE_ID = /^[a-z][a-z0-9_.-]{0,39}$/;
export const KEY_FMT = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/;
export const SEMVER_FMT = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
export const SHA256_FMT = /^[0-9a-f]{64}$/;
export const HTTPS_URL_FMT = /^https:\/\/[^\s/$.?#].[^\s]*$/;
export const PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const SPDX_LICENSES = Object.freeze([
  'PolyForm-Noncommercial-1.0.0', 'CC-BY-NC-4.0', 'CC-BY-4.0', 'CC0-1.0',
  'MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'MPL-2.0',
  'GPL-3.0-only', 'LGPL-3.0-only', 'Unlicense'
]);

export const SANDBOX_TOKENS = Object.freeze(['popups']);
export const KIND_FAMILIES = Object.freeze(['primitive', 'event', 'arg', 'content', 'setting', 'plugin', 'kind']);
export const PLUGIN_KIND_FAMILIES = Object.freeze(['primitive', 'event', 'arg', 'content', 'setting']);
export const BUILDING_BLOCKS = Object.freeze(['bool', 'int', 'num', 'str', 'enum', 'emoji', 'list', 'record', 'map', 'oneOf', 'ref', 'bytes', 'archive']);

// EFK-1 §2 canonical 13-emote standard set (Draft 13 locked 2026-12-05).
export const EFK1_EMOTES = Object.freeze([
  Object.freeze({ glyph: '😐', id: '1f610', name: 'idle', category: 'baseline', criteria: 'An ordinary, neutral remark or a practical statement with no strong feeling. Shows nothing new.' }),
  Object.freeze({ glyph: '😊', id: '1f60a', name: 'happy', category: 'emotion', criteria: 'Joy, praise, warmth, celebration or good news.' }),
  Object.freeze({ glyph: '😢', id: '1f622', name: 'sad', category: 'emotion', criteria: 'Sorrow, disappointment, loss, loneliness or an apology.' }),
  Object.freeze({ glyph: '😨', id: '1f628', name: 'scared', category: 'emotion', criteria: 'Startled, threatened or alarmed; being insulted or shouted at angrily; fear.' }),
  Object.freeze({ glyph: '🚨', id: '1f6a8', name: 'alert', category: 'emotion', criteria: 'An urgent warning, a physical danger such as an edge, a drop or heat, or a sudden call for attention.' }),
  Object.freeze({ glyph: '🤔', id: '1f914', name: 'curious', category: 'emotion', criteria: 'Wondering or puzzling, a mystery, exploring, or an intriguing question.' }),
  Object.freeze({ glyph: '😠', id: '1f620', name: 'grumpy', category: 'emotion', criteria: 'Frustration, annoyance, stubbornness or a grumpy refusal.' }),
  Object.freeze({ glyph: '😍', id: '1f60d', name: 'love', category: 'emotion', criteria: 'Adoration or affection, or calling the creature cute or precious.' }),
  Object.freeze({ glyph: '😉', id: '1f609', name: 'wink', category: 'beat', criteria: 'A playful wink, a cheeky remark, teasing, or "just kidding".' }),
  Object.freeze({ glyph: '😗', id: '1f617', name: 'whistle', category: 'beat', criteria: 'Whistling, a playful tune, humming, or a breezy, cruising mood.' }),
  Object.freeze({ glyph: '😮‍💨', id: '1f62e-200d-1f4a8', name: 'sigh', category: 'beat', criteria: 'A relieved exhale ("phew"), or being tired, exhausted or sleepy.' }),
  Object.freeze({ glyph: '🫨', id: '1fae8', name: 'shake', category: 'beat', criteria: 'An excited jitter, a hyper buzz, or a startled shiver ("whoa", "brrr", "yikes").' }),
  Object.freeze({ glyph: '🤩', id: '1f929', name: 'sparkle', category: 'beat', criteria: 'Awe, amazement, "wow", or a mind-blown moment.' })
]);

export const EFK1_INSTRUCTIONS = 'A person is speaking to a small pet-like robot creature. You reflect the evolving inner subjective emotional disposition of the creature as it dynamically responds expressively in real time to convey an endearing, evocative, and engaging performance of emotional state as it endeavors to interact.';

export const EFK1_SET_IDS = Object.freeze(EFK1_EMOTES.map((e) => e.id));
export const EFK1_NON_BASE_IDS = Object.freeze(EFK1_EMOTES.filter((e) => e.category !== 'baseline').map((e) => e.id));

export function glyphToEmojiId(glyph) {
  if (typeof glyph !== 'string' || !glyph || glyph !== glyph.normalize('NFC')) return null;
  const cps = [];
  for (const ch of glyph) cps.push(ch.codePointAt(0).toString(16).padStart(4, '0'));
  return cps.join('-');
}

export function emojiIdToGlyph(id) {
  if (typeof id !== 'string' || !/^[0-9a-f]{4,6}(?:-[0-9a-f]{4,6}){0,7}$/.test(id)) return null;
  try {
    const g = String.fromCodePoint(...id.split('-').map((h) => parseInt(h, 16)));
    return glyphToEmojiId(g) === id ? g : null;
  } catch (e) { return null; }
}

export const BUILTIN_EMOJI_SETS = Object.freeze({
  'emote/set.efk-1': EFK1_SET_IDS,
  'emote/set.efk-1-entries': EFK1_NON_BASE_IDS
});

export function canonJson(v) {
  if (v === undefined || typeof v === 'function' || typeof v === 'symbol' || typeof v === 'bigint') throw new Error('validator: non-JSON value');
  if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('validator: non-JSON value');
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map((x) => canonJson(x)).join(',') + ']';
  const keys = Object.keys(v).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonJson(v[k])).join(',') + '}';
}

export async function sha256BytesHex(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const buf = await crypto.subtle.digest('SHA-256', u8);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(v) {
  const bytes = new TextEncoder().encode(typeof v === 'string' ? v : canonJson(v));
  return sha256BytesHex(bytes);
}

// ARCHITECTURE §5.4: hash of a question as the engine receives it.
// form = 'full' (hosted: instructions + options + criteria) | 'keys' (trained local: option keys only).
export async function questionHash(q, form) {
  if (!q || typeof q !== 'object') return '';
  if (form === 'keys') {
    const keys = q.type === 'noul' ? ['false', 'true']
      : q.type === 'score' && Array.isArray(q.criteria) ? q.criteria.map((_, i) => String(i))
      : q.criteria && typeof q.criteria === 'object' ? Object.keys(q.criteria).sort() : [];
    return sha256Hex({ type: q.type, keys });
  }
  return sha256Hex({ type: q.type, instructions: q.instructions || '', criteria: q.criteria || null });
}

function hasControlChars(s, allowNewline) {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 0x7f || (c < 0x20 && !(allowNewline && c === 0x0a))) return true;
  }
  return false;
}

function isPlainObject(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}

function hasAccessor(obj, key) {
  const d = Object.getOwnPropertyDescriptor(obj, key);
  return !!(d && (d.get || d.set));
}

// PNG header & IHDR check (SRP-1 §5.2, EFK-1 §5.2).
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
export function checkPng(bytes, opts) {
  opts = opts || {};
  if (!(bytes instanceof Uint8Array) || bytes.length < 33) return { ok: false, reason: 'not a valid PNG (too short)' };
  for (let i = 0; i < 8; i++) if (bytes[i] !== PNG_SIG[i]) return { ok: false, reason: 'bad PNG signature' };
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ihdrLen = dv.getUint32(8, false);
  const ihdrType = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  if (ihdrLen !== 13 || ihdrType !== 'IHDR') return { ok: false, reason: 'missing IHDR chunk' };
  const width = dv.getUint32(16, false), height = dv.getUint32(20, false);
  const colorType = bytes[25];
  if (!width || !height || width > 8192 || height > 8192) return { ok: false, reason: 'invalid PNG dimensions' };
  if (opts.rgbaOnly && colorType !== 2 && colorType !== 6) return { ok: false, reason: 'PNG must be RGB or RGBA' };
  const checkDim = (v, spec, name) => {
    if (spec === undefined) return null;
    if (typeof spec === 'number') return v === spec ? null : `${name} must be ${spec}, got ${v}`;
    if (spec && typeof spec === 'object') {
      if (spec.min !== undefined && v < spec.min) return `${name} ${v} < ${spec.min}`;
      if (spec.max !== undefined && v > spec.max) return `${name} ${v} > ${spec.max}`;
    }
    return null;
  };
  const ew = checkDim(width, opts.width, 'width'), eh = checkDim(height, opts.height, 'height');
  if (ew) return { ok: false, reason: ew };
  if (eh) return { ok: false, reason: eh };
  // Verify IEND trailer is present
  let off = 8, sawIend = false;
  while (off + 12 <= bytes.length) {
    const len = dv.getUint32(off, false);
    const type = String.fromCharCode(bytes[off + 4], bytes[off + 5], bytes[off + 6], bytes[off + 7]);
    if (off + 12 + len > bytes.length) return { ok: false, reason: 'truncated PNG chunk' };
    if (type === 'IEND') { sawIend = true; break; }
    off += 12 + len;
  }
  if (!sawIend) return { ok: false, reason: 'missing IEND chunk' };
  return { ok: true, width, height, colorType };
}

// Pure-JS CRC-32 + ZIP writer/reader (store + deflate-raw, browser + Node, zero deps).
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZip(files) {
  const enc = new TextEncoder(), locals = [], centrals = [];
  let offset = 0;
  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const data = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data);
    const crc = crc32(data);
    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);
    locals.push(lh, data);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    centrals.push(ch);
    offset += lh.length + data.length;
  }
  const cdSize = centrals.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const total = offset + cdSize + 22;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const b of locals) { out.set(b, pos); pos += b.length; }
  for (const b of centrals) { out.set(b, pos); pos += b.length; }
  out.set(eocd, pos);
  return out;
}

async function inflateRawBytes(comp, maxOut) {
  if (typeof DecompressionStream === 'function') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(comp);
    writer.close();
    const reader = ds.readable.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxOut) throw new Error('uncompressed size exceeds limit');
      chunks.push(value);
    }
    const out = new Uint8Array(total);
    let p = 0;
    for (const c of chunks) { out.set(c, p); p += c.byteLength; }
    return out;
  }
  const { inflateRawSync } = await import('node:zlib');
  const buf = inflateRawSync(comp, { maxOutputLength: maxOut });
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

const ARCHIVE_PATH_RE = /^[a-z0-9._/-]+$/;
export function checkArchivePath(p) {
  if (typeof p !== 'string' || !p || p.length > 200) return 'invalid path length';
  if (!ARCHIVE_PATH_RE.test(p)) return 'path must be lowercase ASCII (a-z, 0-9, -, _, ., /)';
  if (p.startsWith('/') || p.endsWith('/') || p.includes('//')) return 'invalid leading/trailing/empty path segment';
  const segs = p.split('/');
  if (segs.length > 5) return 'path depth exceeds limit (4)';
  for (const s of segs) if (s === '.' || s === '..') return 'path traversal not allowed';
  return null;
}

export async function readZip(rawBytes, limits) {
  limits = limits || {};
  const maxEntries = limits.maxEntries || 2048;
  const maxBytes = limits.maxBytes || 64 * 1024 * 1024;
  const maxRatio = limits.maxRatio || 100;
  const bytes = rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes);
  const errors = [];
  if (bytes.length < 22) return { ok: false, errors: [{ path: '', reason: 'archive too short' }], files: null };
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocdOff = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocdOff = i; break; }
  }
  if (eocdOff < 0) return { ok: false, errors: [{ path: '', reason: 'not a valid ZIP (missing EOCD)' }], files: null };
  const entryCount = dv.getUint16(eocdOff + 10, true);
  const cdSize = dv.getUint32(eocdOff + 12, true);
  const cdOff = dv.getUint32(eocdOff + 16, true);
  if (entryCount > maxEntries) return { ok: false, errors: [{ path: '', reason: `entry count ${entryCount} exceeds maxEntries ${maxEntries}` }], files: null };
  if (cdOff + cdSize > bytes.length) return { ok: false, errors: [{ path: '', reason: 'corrupt central directory' }], files: null };

  const dec = new TextDecoder('utf-8', { fatal: true });
  const files = dict();
  let totalUncomp = 0, off = cdOff;
  for (let i = 0; i < entryCount; i++) {
    if (off + 46 > bytes.length || dv.getUint32(off, true) !== 0x02014b50) {
      errors.push({ path: '', reason: 'corrupt central directory header' });
      break;
    }
    const flags = dv.getUint16(off + 8, true);
    const method = dv.getUint16(off + 10, true);
    const crc = dv.getUint32(off + 16, true);
    const compSize = dv.getUint32(off + 20, true);
    const uncompSize = dv.getUint32(off + 24, true);
    const nameLen = dv.getUint16(off + 28, true);
    const extraLen = dv.getUint16(off + 30, true);
    const commentLen = dv.getUint16(off + 32, true);
    const extAttr = dv.getUint32(off + 38, true);
    const localOff = dv.getUint32(off + 42, true);
    let name;
    try { name = dec.decode(bytes.subarray(off + 46, off + 46 + nameLen)); }
    catch (e) { errors.push({ path: `#${i}`, reason: 'non-UTF8 filename' }); off += 46 + nameLen + extraLen + commentLen; continue; }
    off += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue; // directory entry
    const pathErr = checkArchivePath(name);
    if (pathErr) { errors.push({ path: name, reason: pathErr }); continue; }
    if (has(files, name)) { errors.push({ path: name, reason: 'duplicate entry' }); continue; }
    if (flags & 1) { errors.push({ path: name, reason: 'encrypted entries not allowed' }); continue; }
    if (((extAttr >>> 16) & 0o170000) === 0o120000) { errors.push({ path: name, reason: 'symbolic links not allowed' }); continue; }
    if (method !== 0 && method !== 8) { errors.push({ path: name, reason: `unsupported compression method ${method}` }); continue; }
    if (compSize > 0 && uncompSize / compSize > maxRatio) { errors.push({ path: name, reason: `expansion ratio exceeds ${maxRatio}x` }); continue; }
    if (compSize === 0 && uncompSize > 0) { errors.push({ path: name, reason: 'invalid zero compressed size' }); continue; }
    totalUncomp += uncompSize;
    if (totalUncomp > maxBytes) { errors.push({ path: name, reason: `total uncompressed size exceeds ${maxBytes} bytes` }); break; }
    if (localOff + 30 > bytes.length || dv.getUint32(localOff, true) !== 0x04034b50) { errors.push({ path: name, reason: 'corrupt local file header' }); continue; }
    const lNameLen = dv.getUint16(localOff + 26, true), lExtraLen = dv.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    if (dataStart + compSize > bytes.length) { errors.push({ path: name, reason: 'truncated entry data' }); continue; }
    const comp = bytes.subarray(dataStart, dataStart + compSize);
    let data;
    try {
      data = method === 0 ? comp.slice() : await inflateRawBytes(comp, Math.min(maxBytes, Math.max(uncompSize, compSize * maxRatio)));
    } catch (e) { errors.push({ path: name, reason: 'inflate failed: ' + e.message }); continue; }
    if (data.length !== uncompSize) { errors.push({ path: name, reason: 'uncompressed size mismatch' }); continue; }
    if (crc32(data) !== crc) { errors.push({ path: name, reason: 'CRC-32 mismatch' }); continue; }
    files[name] = data;
  }
  return { ok: errors.length === 0, errors, files: errors.length === 0 ? files : null };
}

// Central building-block validator (ARCHITECTURE §4, SRP-1 §5.2).
// Always returns a fresh, frozen, null-prototype normalized copy on success, or errors with paths.
export function validateBlock(block, raw, ctx, path, depth) {
  ctx = ctx || {};
  path = path || '$';
  depth = depth || 0;
  const errs = [];
  const fail = (reason, p) => { errs.push({ kind: ctx.kind || '', path: p || path, reason }); return { ok: false, errors: errs }; };
  if (depth > 10) return fail('nesting depth exceeds 10');
  if (!block || typeof block !== 'object') return fail('malformed block declaration');

  const kind = block.block || block.type;
  if (kind === 'bool') {
    if (typeof raw !== 'boolean') return fail('expected boolean');
    return { ok: true, value: raw, errors: [] };
  }
  if (kind === 'int' || kind === 'num') {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return fail('expected finite number');
    if (kind === 'int' && !Number.isInteger(raw)) return fail('expected integer');
    if (block.min !== undefined && raw < block.min) return fail(`value ${raw} < min ${block.min}`);
    if (block.max !== undefined && raw > block.max) return fail(`value ${raw} > max ${block.max}`);
    return { ok: true, value: raw, errors: [] };
  }
  if (kind === 'str') {
    if (typeof raw !== 'string') return fail('expected string');
    if (raw !== raw.normalize('NFC')) return fail('string must be NFC normalized');
    const maxLen = Math.min(4000, block.maxLen !== undefined ? block.maxLen : 4000);
    if (raw.length > maxLen) return fail(`string length ${raw.length} > maxLen ${maxLen}`);
    if (block.minLen !== undefined && raw.length < block.minLen) return fail(`string length ${raw.length} < minLen ${block.minLen}`);
    const fmt = block.format || 'line';
    if (hasControlChars(raw, fmt === 'prose')) return fail('control characters not allowed');
    if (fmt === 'id' && !(SIMPLE_ID.test(raw) || NS_ID.test(raw))) return fail('invalid id format');
    else if (fmt === 'key' && !KEY_FMT.test(raw)) return fail('invalid key format');
    else if (fmt === 'semver' && !SEMVER_FMT.test(raw)) return fail('invalid semver format');
    else if (fmt === 'sha256' && !SHA256_FMT.test(raw)) return fail('invalid sha256 format');
    else if (fmt === 'https-url' && !HTTPS_URL_FMT.test(raw)) return fail('invalid https-url format');
    else if (fmt === 'line' && (raw.includes('\n') || raw.includes('\r'))) return fail('line cannot contain line breaks');
    else if (!['id', 'key', 'semver', 'sha256', 'line', 'prose', 'https-url'].includes(fmt)) return fail('unknown str format ' + fmt);
    return { ok: true, value: raw, errors: [] };
  }
  if (kind === 'enum') {
    if (!Array.isArray(block.values) || !block.values.length || block.values.length > 64) return fail('invalid enum declaration');
    if (typeof raw !== 'string' || !block.values.includes(raw)) return fail(`expected one of [${block.values.join(', ')}]`);
    return { ok: true, value: raw, errors: [] };
  }
  if (kind === 'emoji') {
    const sets = Object.assign(dict(), BUILTIN_EMOJI_SETS, ctx.emojiSets || {});
    const set = block.set && has(sets, block.set) ? sets[block.set] : null;
    if (!set) return fail('unknown emoji set ' + block.set);
    if (typeof raw !== 'string') return fail('expected emoji id or canonical glyph');
    let id = raw;
    if (!set.includes(id)) {
      const converted = glyphToEmojiId(raw);
      if (converted && set.includes(converted)) id = converted;
      else return fail(`emoji "${raw}" not in set ${block.set}`);
    }
    return { ok: true, value: id, errors: [] };
  }
  if (kind === 'list') {
    if (!Array.isArray(raw)) return fail('expected array');
    const maxItems = Math.min(1024, block.maxItems !== undefined ? block.maxItems : 1024);
    const minItems = block.minItems !== undefined ? block.minItems : 0;
    if (raw.length < minItems) return fail(`length ${raw.length} < minItems ${minItems}`);
    if (raw.length > maxItems) return fail(`length ${raw.length} > maxItems ${maxItems}`);
    const out = [];
    const seen = block.unique ? new Set() : null;
    for (let i = 0; i < raw.length; i++) {
      if (hasAccessor(raw, i)) return fail('accessor property not allowed', `${path}[${i}]`);
      const r = validateBlock(block.of, raw[i], ctx, `${path}[${i}]`, depth + 1);
      if (!r.ok) errs.push(...r.errors);
      else {
        if (seen) {
          const k = typeof r.value === 'object' ? canonJson(r.value) : String(r.value);
          if (seen.has(k)) errs.push({ kind: ctx.kind || '', path: `${path}[${i}]`, reason: 'duplicate item' });
          seen.add(k);
        }
        out.push(r.value);
      }
    }
    return errs.length ? { ok: false, errors: errs } : { ok: true, value: Object.freeze(out), errors: [] };
  }
  if (kind === 'record') {
    if (!isPlainObject(raw)) return fail('expected plain object');
    const fields = block.fields || {};
    const out = dict();
    for (const k of Object.keys(raw)) {
      if (PROTO_KEYS.has(k)) { errs.push({ kind: ctx.kind || '', path: `${path}.${k}`, reason: 'prototype key refused' }); continue; }
      if (hasAccessor(raw, k)) { errs.push({ kind: ctx.kind || '', path: `${path}.${k}`, reason: 'accessor property not allowed' }); continue; }
      if (!has(fields, k)) errs.push({ kind: ctx.kind || '', path: `${path}.${k}`, reason: 'undeclared field' });
    }
    for (const k of Object.keys(fields)) {
      const f = fields[k];
      const present = has(raw, k) && raw[k] !== undefined;
      if (!present) {
        if (f.required) errs.push({ kind: ctx.kind || '', path: `${path}.${k}`, reason: 'missing required field' });
        else if (f.default !== undefined) out[k] = f.default;
        continue;
      }
      const r = validateBlock(f.type || f, raw[k], ctx, `${path}.${k}`, depth + 1);
      if (!r.ok) errs.push(...r.errors);
      else out[k] = r.value;
    }
    return errs.length ? { ok: false, errors: errs } : { ok: true, value: Object.freeze(out), errors: [] };
  }
  if (kind === 'map') {
    if (!isPlainObject(raw)) return fail('expected plain object');
    const keys = Object.keys(raw);
    const maxEntries = Math.min(1024, block.maxEntries !== undefined ? block.maxEntries : 1024);
    const minEntries = block.minEntries !== undefined ? block.minEntries : 0;
    if (keys.length < minEntries) return fail(`entry count ${keys.length} < minEntries ${minEntries}`);
    if (keys.length > maxEntries) return fail(`entry count ${keys.length} > maxEntries ${maxEntries}`);
    const out = dict();
    for (const k of keys) {
      if (PROTO_KEYS.has(k)) { errs.push({ kind: ctx.kind || '', path: `${path}.${k}`, reason: 'prototype key refused' }); continue; }
      if (hasAccessor(raw, k)) { errs.push({ kind: ctx.kind || '', path: `${path}.${k}`, reason: 'accessor property not allowed' }); continue; }
      const kr = validateBlock(block.key, k, ctx, `${path}[key:${k}]`, depth + 1);
      if (!kr.ok) { errs.push(...kr.errors); continue; }
      const vr = validateBlock(block.value, raw[k], ctx, `${path}.${k}`, depth + 1);
      if (!vr.ok) errs.push(...vr.errors);
      else out[kr.value] = vr.value;
    }
    return errs.length ? { ok: false, errors: errs } : { ok: true, value: Object.freeze(out), errors: [] };
  }
  if (kind === 'oneOf') {
    if (!isPlainObject(raw)) return fail('expected plain object');
    const tag = block.tag;
    if (typeof tag !== 'string' || !has(raw, tag)) return fail(`missing tag field "${tag}"`);
    const tv = raw[tag];
    if (typeof tv !== 'string' || !block.variants || !has(block.variants, tv)) return fail(`unknown variant "${tv}"`);
    return validateBlock(block.variants[tv], raw, ctx, path, depth + 1);
  }
  if (kind === 'ref') {
    const kId = block.kind || block.ref;
    const reg = ctx.kinds;
    const target = reg && typeof reg.get === 'function' ? reg.get(kId) : null;
    if (!target) return fail('unknown kind ' + kId);
    return validateBlock(target.data || target.output || target.schema, raw, Object.assign({}, ctx, { kind: target.kind }), path, depth + 1);
  }
  if (kind === 'bytes') {
    if (!(raw instanceof Uint8Array)) return fail('expected Uint8Array');
    if (block.maxBytes !== undefined && raw.length > block.maxBytes) return fail(`bytes ${raw.length} > maxBytes ${block.maxBytes}`);
    if (block.media === 'image/png') {
      const pr = checkPng(raw, { width: block.width, height: block.height, rgbaOnly: block.rgbaOnly });
      if (!pr.ok) return fail(pr.reason);
    } else if (block.media === 'application/json') {
      try { JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)); }
      catch (e) { return fail('invalid UTF-8 JSON bytes'); }
    } else if (block.media === 'text/plain') {
      try { new TextDecoder('utf-8', { fatal: true }).decode(raw); }
      catch (e) { return fail('invalid UTF-8 text bytes'); }
    } else return fail('unsupported media type ' + block.media);
    return { ok: true, value: raw, errors: [] };
  }
  return fail('unknown building block ' + kind);
}

// Validate a building-block declaration itself (so plugin-declared kinds are safe data, A2).
export function validateBlockSpec(spec, depth) {
  depth = depth || 0;
  if (depth > 8) return 'block spec too deep';
  if (!isPlainObject(spec)) return 'block spec must be a plain object';
  const kind = spec.block || spec.type;
  if (!BUILDING_BLOCKS.includes(kind)) return 'unknown building block: ' + kind;
  if (kind === 'list') return spec.of ? validateBlockSpec(spec.of, depth + 1) : 'list needs of';
  if (kind === 'record') {
    if (!isPlainObject(spec.fields)) return 'record needs fields';
    for (const k of Object.keys(spec.fields)) {
      if (PROTO_KEYS.has(k) || !KEY_FMT.test(k)) return 'bad record field ' + k;
      const f = spec.fields[k];
      if (!isPlainObject(f)) return 'bad field spec ' + k;
      const err = validateBlockSpec(f.type || f, depth + 1);
      if (err) return err;
    }
    return null;
  }
  if (kind === 'map') {
    if (!spec.key || !spec.value) return 'map needs key and value';
    return validateBlockSpec(spec.key, depth + 1) || validateBlockSpec(spec.value, depth + 1);
  }
  if (kind === 'oneOf') {
    if (typeof spec.tag !== 'string' || !isPlainObject(spec.variants)) return 'oneOf needs tag and variants';
    for (const k of Object.keys(spec.variants)) {
      const err = validateBlockSpec(spec.variants[k], depth + 1);
      if (err) return err;
    }
    return null;
  }
  return null;
}

// EFK-1 §6.1 kit.json schema built purely from the closed building blocks.
export const EFK1_KITJSON_BLOCK = Object.freeze({
  block: 'record',
  fields: {
    standard: { type: { block: 'enum', values: ['efk/1'] }, required: true },
    name: { type: { block: 'str', format: 'line', minLen: 1, maxLen: 60 }, required: true },
    version: { type: { block: 'str', format: 'semver', maxLen: 40 }, required: true },
    author: { type: { block: 'str', format: 'line', minLen: 1, maxLen: 80 }, required: true },
    license: { type: { block: 'enum', values: SPDX_LICENSES }, required: true },
    pixelated: { type: { block: 'bool' }, required: true },
    baseline: {
      type: { block: 'record', fields: { fps: { type: { block: 'int', min: 1, max: 30 }, required: true } } },
      required: true
    },
    entries: {
      type: {
        block: 'map',
        key: { block: 'emoji', set: 'emote/set.efk-1-entries' },
        value: {
          block: 'record',
          fields: {
            fps: { type: { block: 'int', min: 1, max: 30 }, required: true },
            switch: { type: { block: 'enum', values: ['momentary', 'latch'] }, required: true },
            holdMs: { type: { block: 'int', min: 0, max: 10000 }, required: true }
          }
        },
        minEntries: EFK1_NON_BASE_IDS.length,
        maxEntries: EFK1_NON_BASE_IDS.length
      },
      required: true
    }
  }
});

// EFK-1 §6.4: kit hash = SHA-256 over canonical JSON of { kit, files: [[path, sha256(bytes)], ...] }.
export async function hashKit(normalizedKit, fileMap) {
  const paths = Object.keys(fileMap).sort();
  const files = [];
  for (const p of paths) files.push([p, await sha256BytesHex(fileMap[p])]);
  return sha256Hex({ kit: normalizedKit, files });
}

// EFK-1 §5-6 FaceKit validator (accepts ZIP Uint8Array/ArrayBuffer OR pre-extracted { path: Uint8Array } map).
export async function validateFaceKit(input, opts) {
  opts = opts || {};
  const errors = [];
  let files = null;
  if (input instanceof Uint8Array || input instanceof ArrayBuffer) {
    const z = await readZip(input instanceof Uint8Array ? input : new Uint8Array(input), { maxEntries: 900, maxBytes: 24 * 1024 * 1024, maxRatio: 100 });
    if (!z.ok) return { ok: false, state: 'rejected', errors: z.errors.map((e) => ({ kind: 'emote/facekit@1', path: e.path, reason: e.reason })), kit: null, hash: '', files: null };
    files = z.files;
  } else if (isPlainObject(input)) {
    files = dict();
    for (const k of Object.keys(input)) {
      const pe = checkArchivePath(k);
      if (pe) errors.push({ kind: 'emote/facekit@1', path: k, reason: pe });
      else files[k] = input[k] instanceof Uint8Array ? input[k] : new Uint8Array(input[k]);
    }
  } else {
    return { ok: false, state: 'rejected', errors: [{ kind: 'emote/facekit@1', path: '$', reason: 'expected ZIP bytes or file map' }], kit: null, hash: '', files: null };
  }

  // Required kit.json and preview.png
  if (!has(files, 'kit.json')) errors.push({ kind: 'emote/facekit@1', path: 'kit.json', reason: 'missing kit.json' });
  if (!has(files, 'preview.png')) errors.push({ kind: 'emote/facekit@1', path: 'preview.png', reason: 'missing preview.png' });

  let kit = null;
  if (has(files, 'kit.json')) {
    if (files['kit.json'].length > 65536) errors.push({ kind: 'emote/facekit@1', path: 'kit.json', reason: 'kit.json exceeds 64 KiB' });
    else {
      let parsed = null;
      try { parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(files['kit.json'])); }
      catch (e) { errors.push({ kind: 'emote/facekit@1', path: 'kit.json', reason: 'invalid JSON: ' + e.message }); }
      if (parsed !== null) {
        const kr = validateBlock(EFK1_KITJSON_BLOCK, parsed, { kind: 'emote/kitjson@1' }, 'kit.json', 0);
        if (!kr.ok) errors.push(...kr.errors);
        else kit = kr.value;
      }
    }
  }

  if (has(files, 'preview.png')) {
    const pr = validateBlock({ block: 'bytes', media: 'image/png', width: 256, height: 256, maxBytes: 262144, rgbaOnly: true }, files['preview.png'], { kind: 'emote/facekit@1' }, 'preview.png', 0);
    if (!pr.ok) errors.push(...pr.errors);
  }

  // Validate faces/<id>/<nn>.png and reject stowaways
  const framesByEmote = dict();
  for (const p of Object.keys(files)) {
    if (p === 'kit.json' || p === 'preview.png') continue;
    const parts = p.split('/');
    if (parts.length !== 3 || parts[0] !== 'faces' || !parts[2].endsWith('.png')) {
      errors.push({ kind: 'emote/facekit@1', path: p, reason: 'unexpected file in FaceKit archive' });
      continue;
    }
    const emoId = parts[1], stem = parts[2].slice(0, -4);
    if (!EFK1_SET_IDS.includes(emoId)) {
      errors.push({ kind: 'emote/facekit@1', path: p, reason: `unknown emote id "${emoId}" (not in emote/set.efk-1)` });
      continue;
    }
    if (!/^[0-9]{2}$/.test(stem) || +stem < 1 || +stem > 64) {
      errors.push({ kind: 'emote/facekit@1', path: p, reason: 'frame filename must be 01.png..64.png' });
      continue;
    }
    const pr = validateBlock({ block: 'bytes', media: 'image/png', width: 256, height: 256, maxBytes: 262144, rgbaOnly: true }, files[p], { kind: 'emote/facekit@1' }, p, 0);
    if (!pr.ok) errors.push(...pr.errors);
    (framesByEmote[emoId] = framesByEmote[emoId] || []).push(+stem);
  }

  // Closed relations: same-set(e, baseline+entries), contiguous(n), count(n, 1, 64)
  for (const emoId of EFK1_SET_IDS) {
    const nums = framesByEmote[emoId];
    if (!nums || !nums.length) {
      errors.push({ kind: 'emote/facekit@1', path: `faces/${emoId}`, reason: 'missing frames for standard emote' });
      continue;
    }
    nums.sort((a, b) => a - b);
    if (nums.length > 64) errors.push({ kind: 'emote/facekit@1', path: `faces/${emoId}`, reason: 'more than 64 frames' });
    for (let i = 0; i < nums.length; i++) {
      if (nums[i] !== i + 1) {
        errors.push({ kind: 'emote/facekit@1', path: `faces/${emoId}`, reason: `frames must be contiguous 01..${String(nums.length).padStart(2, '0')}` });
        break;
      }
    }
  }

  if (errors.length) return { ok: false, state: 'rejected', errors, kit: null, hash: '', files: null };
  const hash = await hashKit(kit, files);
  if (opts.blockList && opts.blockList.content && opts.blockList.content.has(hash)) {
    return { ok: false, state: 'blocked', errors: [{ kind: 'emote/facekit@1', path: '$', reason: 'blocked content hash ' + hash }], kit, hash, files: null };
  }
  return { ok: true, state: 'available', errors: [], kit, hash, files };
}

// SRP-1 §4: package hash covers manifest + every file except content/**.
export async function hashPackage(normalizedManifest, fileMap) {
  const paths = Object.keys(fileMap).filter((p) => !p.startsWith('content/')).sort();
  const files = [];
  for (const p of paths) files.push([p, await sha256BytesHex(fileMap[p])]);
  return sha256Hex({ manifest: normalizedManifest, files });
}

const SRP1_MANIFEST_FIELDS = new Set([
  'standard', 'name', 'version', 'title', 'summary', 'author', 'license', 'core',
  'kinds', 'streams', 'engines', 'capabilities', 'commands', 'triggers',
  'settings', 'surface', 'content', 'permissions'
]);

function inNamespace(id, ns) {
  return typeof id === 'string' && id.startsWith(ns + '/');
}

// SRP-1 §5.1 V1–V11 plugin package validator.
export async function validatePluginPackage(input, opts) {
  opts = opts || {};
  const errors = [];
  const err = (stage, path, reason) => errors.push({ stage, kind: 'sr/plugin@1', path, reason });

  // V1 Container
  let files = null;
  if (input instanceof Uint8Array || input instanceof ArrayBuffer) {
    const z = await readZip(input instanceof Uint8Array ? input : new Uint8Array(input), { maxEntries: 2048, maxBytes: 64 * 1024 * 1024, maxRatio: 100 });
    if (!z.ok) return { ok: false, state: 'rejected', errors: z.errors.map((e) => ({ stage: 'V1', kind: 'sr/plugin@1', path: e.path, reason: e.reason })), manifest: null, hash: '', bundledHashes: dict() };
    files = z.files;
  } else if (isPlainObject(input)) {
    files = dict();
    for (const k of Object.keys(input)) {
      const pe = checkArchivePath(k);
      if (pe) err('V1', k, pe);
      else files[k] = input[k] instanceof Uint8Array ? input[k] : new Uint8Array(input[k]);
    }
  } else {
    err('V1', '$', 'expected ZIP bytes or file map');
    return { ok: false, state: 'rejected', errors, manifest: null, hash: '', bundledHashes: dict() };
  }

  if (!has(files, 'plugin.json')) {
    err('V1', 'plugin.json', 'missing plugin.json');
    return { ok: false, state: 'rejected', errors, manifest: null, hash: '', bundledHashes: dict() };
  }

  // V2 Manifest parse & closed fields
  let m = null;
  try { m = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(files['plugin.json'])); }
  catch (e) { err('V2', 'plugin.json', 'invalid JSON: ' + e.message); return { ok: false, state: 'rejected', errors, manifest: null, hash: '', bundledHashes: dict() }; }
  if (!isPlainObject(m)) { err('V2', 'plugin.json', 'manifest must be a JSON object'); return { ok: false, state: 'rejected', errors, manifest: null, hash: '', bundledHashes: dict() }; }
  for (const k of Object.keys(m)) {
    if (PROTO_KEYS.has(k)) err('V2', k, 'prototype key refused');
    else if (!SRP1_MANIFEST_FIELDS.has(k)) err('V2', k, 'undeclared manifest field');
  }

  // V3 Versions
  if (m.standard !== 'srp/1') err('V3', 'standard', 'must be "srp/1"');
  const coreVal = String(m.core || '');
  if (coreVal !== '3') err('V3', 'core', `unsupported core major "${coreVal}" (expected "3")`);

  // Header metadata checks
  const ns = typeof m.name === 'string' ? m.name : '';
  if (!/^[a-z][a-z0-9_-]{0,31}$/.test(ns) || ns === 'sr' || ns === 'brit') err('V4', 'name', 'invalid or reserved plugin namespace');
  for (const [field, fmt, maxLen] of [['version', 'semver', 40], ['title', 'line', 60], ['summary', 'line', 140], ['author', 'line', 80]]) {
    const r = validateBlock({ block: 'str', format: fmt, minLen: 1, maxLen }, m[field], { kind: 'sr/plugin@1' }, field, 0);
    if (!r.ok) for (const e of r.errors) err('V2', e.path, e.reason);
  }
  if (!SPDX_LICENSES.includes(m.license)) err('V2', 'license', 'unsupported SPDX license');

  // V4 Namespace & V5 Kinds
  const declaredKinds = new Set();
  if (m.kinds !== undefined) {
    if (!Array.isArray(m.kinds)) err('V5', 'kinds', 'must be an array');
    else for (let i = 0; i < m.kinds.length; i++) {
      const kd = m.kinds[i], kp = `kinds[${i}]`;
      if (!isPlainObject(kd)) { err('V5', kp, 'kind must be an object'); continue; }
      if (!KIND_ID.test(kd.kind || '')) err('V5', kp + '.kind', 'invalid kind id');
      else if (ns && !inNamespace(kd.kind, ns)) err('V4', kp + '.kind', `kind outside plugin namespace "${ns}/"`);
      else declaredKinds.add(kd.kind);
      if (!PLUGIN_KIND_FAMILIES.includes(kd.family)) err('V5', kp + '.family', 'disallowed kind family ' + kd.family);
      if (kd.data !== undefined) {
        const be = validateBlockSpec(kd.data);
        if (be) err('V5', kp + '.data', be);
      }
      if (kd.output !== undefined) {
        const be = validateBlockSpec(kd.output);
        if (be) err('V5', kp + '.output', be);
      }
    }
  }

  // Referenced files set for V7 stowaway check
  const referenced = new Set(['plugin.json']);
  for (const opt of ['README.md', 'LICENSE']) if (has(files, opt)) referenced.add(opt);

  // V4/V7/V8 Streams, Engines, Capabilities, Commands, Triggers, Surface, Content
  if (Array.isArray(m.streams)) for (let i = 0; i < m.streams.length; i++) {
    const s = m.streams[i];
    if (!isPlainObject(s) || !NS_ID.test(s.id || '')) err('V4', `streams[${i}].id`, 'invalid namespaced stream id');
    else if (ns && !inNamespace(s.id, ns)) err('V4', `streams[${i}].id`, 'stream outside plugin namespace');
  }
  if (Array.isArray(m.engines)) for (let i = 0; i < m.engines.length; i++) {
    const e = m.engines[i], ep = `engines[${i}]`;
    if (!isPlainObject(e)) { err('V2', ep, 'engine must be an object'); continue; }
    if (!NS_ID.test(e.id || '') || (ns && !inNamespace(e.id, ns))) err('V4', ep + '.id', 'engine outside plugin namespace');
    if (e.exact || e.inFunnel) err('V8', ep, 'third-party engines cannot set exact or inFunnel');
    if (typeof e.file !== 'string' || !/^engines\/[a-z0-9_-]+\.js$/.test(e.file)) err('V7', ep + '.file', 'engine file must match engines/<name>.js');
    else {
      referenced.add(e.file);
      if (!has(files, e.file)) err('V7', ep + '.file', 'missing engine file ' + e.file);
    }
    if (!Array.isArray(e.provides) || !e.provides.length) err('V6', ep + '.provides', 'engine must declare provided primitive kinds');
  }
  if (Array.isArray(m.capabilities)) for (let i = 0; i < m.capabilities.length; i++) {
    const c = m.capabilities[i];
    if (!isPlainObject(c) || !NS_ID.test(c.id || '') || (ns && !inNamespace(c.id, ns))) err('V4', `capabilities[${i}].id`, 'capability outside plugin namespace');
  }
  if (Array.isArray(m.commands)) for (let i = 0; i < m.commands.length; i++) {
    const c = m.commands[i];
    if (!isPlainObject(c) || !NS_ID.test(c.id || '') || (ns && !inNamespace(c.id, ns))) err('V4', `commands[${i}].id`, 'command outside plugin namespace');
    if (c.reserved) err('V8', `commands[${i}]`, 'plugins cannot declare reserved commands');
  }
  if (Array.isArray(m.triggers)) for (let i = 0; i < m.triggers.length; i++) {
    const t = m.triggers[i];
    if (!isPlainObject(t) || !NS_ID.test(t.id || '') || (ns && !inNamespace(t.id, ns))) err('V4', `triggers[${i}].id`, 'trigger outside plugin namespace');
  }
  if (m.surface !== undefined) {
    if (!isPlainObject(m.surface) || m.surface.file !== 'surface/index.html') err('V7', 'surface.file', 'surface must be surface/index.html');
    else {
      referenced.add('surface/index.html');
      if (!has(files, 'surface/index.html')) err('V7', 'surface.file', 'missing surface/index.html');
    }
    if (m.surface.sandbox !== undefined) {
      if (!Array.isArray(m.surface.sandbox) || m.surface.sandbox.some((t) => !SANDBOX_TOKENS.includes(t))) err('V2', 'surface.sandbox', 'unknown sandbox token');
    }
  }

  // V9 Bundled content
  const bundledHashes = dict();
  if (Array.isArray(m.content)) for (let i = 0; i < m.content.length; i++) {
    const c = m.content[i], cp = `content[${i}]`;
    if (!isPlainObject(c) || !KIND_ID.test(c.kind || '')) { err('V6', cp + '.kind', 'invalid content kind id'); continue; }
    if (Array.isArray(c.bundled)) for (let j = 0; j < c.bundled.length; j++) {
      const b = c.bundled[j], bp = `${cp}.bundled[${j}]`;
      if (!isPlainObject(b) || typeof b.file !== 'string' || !b.file.startsWith('content/')) { err('V7', bp + '.file', 'bundled file must be under content/'); continue; }
      referenced.add(b.file);
      if (!has(files, b.file)) { err('V7', bp + '.file', 'missing bundled content ' + b.file); continue; }
      if (c.kind === 'emote/facekit@1') {
        const fk = await validateFaceKit(files[b.file], { blockList: opts.blockList });
        if (!fk.ok) {
          if (fk.state === 'blocked') err('V10', b.file, 'bundled content is blocked');
          else for (const fe of fk.errors) err('V9', `${b.file}:${fe.path}`, fe.reason);
        } else {
          bundledHashes[b.file] = fk.hash;
          if (b.hash && b.hash !== fk.hash) err('V9', bp + '.hash', `hash mismatch: manifest=${b.hash}, actual=${fk.hash}`);
        }
      }
    }
  }

  // V7 Stowaway check
  for (const p of Object.keys(files)) {
    if (!referenced.has(p)) err('V7', p, 'unreferenced stowaway file');
  }

  if (errors.some((e) => e.stage !== 'V10' && e.stage !== 'V11')) {
    return { ok: false, state: 'rejected', errors, manifest: null, hash: '', bundledHashes };
  }

  const hash = await hashPackage(m, files);

  // V10 Block list
  const bl = opts.blockList;
  if (bl) {
    if ((bl.names && bl.names.has(ns)) || (bl.plugins && bl.plugins.has(hash)) || (bl.hashes && bl.hashes.has(hash))) {
      err('V10', '$', 'plugin is on block list');
      return { ok: false, state: 'blocked', errors, manifest: m, hash, bundledHashes };
    }
    if (errors.some((e) => e.stage === 'V10')) {
      return { ok: false, state: 'blocked', errors, manifest: m, hash, bundledHashes };
    }
  }

  // V11 Exposure ceiling (optional when validating offline)
  if (opts.exposed && m.permissions) {
    const missing = [];
    for (const sid of (m.permissions.streams || [])) {
      if (opts.exposed.streams && !opts.exposed.streams.has(sid)) missing.push('stream:' + sid);
    }
    for (const cid of (m.permissions.commands || [])) {
      if (opts.exposed.commands && !opts.exposed.commands.has(cid)) missing.push('command:' + cid);
    }
    if (missing.length) {
      err('V11', 'permissions', 'not exposed on this instance: ' + missing.join(', '));
      return { ok: false, state: 'unavailable', errors, manifest: m, hash, bundledHashes };
    }
  }

  return { ok: true, state: 'available', errors: [], manifest: m, hash, bundledHashes };
}

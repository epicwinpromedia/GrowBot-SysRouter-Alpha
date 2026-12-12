// store.js — where the console keeps things on this device. Small JSON (settings, activation,
// model declarations) goes in localStorage; bytes (installed .srp packages, model files) go in
// IndexedDB. Every read is wrapped: storage can be missing, full or blocked, and the console
// must still open (it then works for the session and says so).

const PREFIX = 'sysrouter.console.';
let warned = false;
const warn = (e) => { if (!warned) { warned = true; console.warn('sysrouter console: storage unavailable, changes last this session only', e); } };
const memory = new Map();

export function readJson(name, fallback) {
  try { const v = localStorage.getItem(PREFIX + name); return v === null ? fallback : JSON.parse(v); }
  catch (e) { warn(e); return memory.has(name) ? memory.get(name) : fallback; }
}
export function writeJson(name, value) {
  memory.set(name, value);
  try { localStorage.setItem(PREFIX + name, JSON.stringify(value)); return true; } catch (e) { warn(e); return false; }
}

const DB = 'sysrouter-console', STORE = 'blobs';
let dbPromise = null;
function db() {
  if (!dbPromise) dbPromise = new Promise((ok, no) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    } catch (e) { no(e); }
  });
  return dbPromise;
}
function tx(mode, fn) {
  return db().then((d) => new Promise((ok, no) => {
    const t = d.transaction(STORE, mode), s = t.objectStore(STORE), req = fn(s);
    t.oncomplete = () => ok(req && req.result);
    t.onerror = () => no(t.error);
  }));
}
const blobMemory = new Map();
export async function putBytes(key, bytes) {
  blobMemory.set(key, bytes);
  try { await tx('readwrite', (s) => s.put(bytes, key)); } catch (e) { warn(e); }
}
export async function getBytes(key) {
  try { const v = await tx('readonly', (s) => s.get(key)); if (v) return new Uint8Array(v); } catch (e) { warn(e); }
  return blobMemory.get(key) || null;
}
export async function deleteBytes(key) {
  blobMemory.delete(key);
  try { await tx('readwrite', (s) => s.delete(key)); } catch (e) { warn(e); }
}

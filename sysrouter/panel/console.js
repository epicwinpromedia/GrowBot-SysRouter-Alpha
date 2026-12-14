// console.js — the SysRouter Console: plugins, the kind registry, and models, in one page.
// Zero dependencies, browser ES modules, no build step (C-14). Everything a plugin or a model
// brings is untrusted data: it is validated by the same modules the router uses, and every
// string from it is escaped before it reaches the page.

import { validatePluginPackage, validateBlock, buildZip, EFK1_EMOTES } from '../src/validator.js';
import { ngramProvider } from '../src/s1-ngram.js';
import { httpProvider } from '../src/s1-http.js';
import { keyring, browserEnv } from '../src/keys.js';
import { workerEngine } from '../src/worker-engine.js';
import { STAGE_HINTS, describeManifest, buildKindRegistry, providersByPrimitive, tryKindDeclaration } from './lib/plugins.js';
import { settingsFields, settingsDefaults, readControl, checkSettings } from './lib/settings-form.js';
import { BUILTIN_MODELS, checkModelDecl, checkNgramModel, coverage, checkChoiceAnswer } from './lib/models.js';
import { readJson, writeJson, putBytes, getBytes, deleteBytes } from './lib/store.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const json = (v) => esc(JSON.stringify(v, null, 2));
const EXPOSED = { streams: new Set(['sr/speech', 'emote/face']), commands: new Set() };   // what this local instance exposes (V11)
const EMO = Object.fromEntries(EFK1_EMOTES.map((e) => [e.id, e]));
const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(what + ' timed out after ' + ms + ' ms')), ms))]);

// The earlier panel kept activation under its own key; carry it over once.
let active = readJson('active', null);
if (!active) { try { active = JSON.parse(localStorage.getItem('sysrouter.panel.active') || '{}'); } catch (e) { active = {}; } writeJson('active', active); }

const S = {
  plugins: [],                                   // { entry, res, desc, installed }
  active,
  settings: readJson('settings', {}),            // plugin name -> saved settings value
  installed: readJson('installed', []),          // [{ name }], bytes in IndexedDB under 'srp:<name>'
  models: readJson('models', []),                // registered model declarations
  include: readJson('include', { 'emote-lexicon': true, 'express-ngram-v1': true }),
  fam: 'all', kindSel: null,
  cache: Object.create(null), engines: Object.create(null), runs: []
};

// ---------- routing ----------
const VIEWS = ['plugins', 'registry', 'models'];
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'plugins';
  for (const name of VIEWS) $('view-' + name).hidden = name !== v;
  for (const a of document.querySelectorAll('nav.tabs a')) a.classList.toggle('on', a.dataset.view === v);
  if (v === 'registry') renderRegistry();
  if (v === 'models') renderModels();
}
addEventListener('hashchange', route);

// ---------- plugins ----------
async function fetchBytes(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ': ' + r.status);
  return new Uint8Array(await r.arrayBuffer());
}
async function fetchPluginFiles(base) {
  const files = Object.create(null);
  files['plugin.json'] = await fetchBytes(base + '/plugin.json');
  const m = JSON.parse(new TextDecoder().decode(files['plugin.json']));
  const paths = [];
  for (const e of m.engines || []) paths.push(e.file);
  if (m.surface && m.surface.file) paths.push(m.surface.file);
  for (const c of m.content || []) for (const b of c.bundled || []) paths.push(b.file);
  for (const p of paths) if (typeof p === 'string') files[p] = await fetchBytes(base + '/' + p);
  return files;
}

async function loadPlugins() {
  const out = [];
  let idx = { plugins: [] };
  try { idx = await (await fetch('../ext/index.json')).json(); } catch (e) { console.warn('ext/index.json', e); }
  for (const entry of idx.plugins || []) {
    let res;
    try { res = await validatePluginPackage(await fetchPluginFiles('../ext/' + entry.path), { exposed: EXPOSED }); }
    catch (e) { res = { ok: false, state: 'rejected', errors: [{ stage: 'V1', path: entry.path, reason: String(e.message || e) }], manifest: null, hash: '', bundledHashes: {} }; }
    out.push({ entry, res, desc: describeManifest(res.manifest), installed: false });
  }
  for (const ins of S.installed) {
    const bytes = await getBytes('srp:' + ins.name);
    if (!bytes) continue;
    const res = await validatePluginPackage(bytes, { exposed: EXPOSED });   // re-verified on every load (L14)
    out.push({ entry: { name: ins.name, lane: 'third-party', path: '' }, res, desc: describeManifest(res.manifest), installed: true });
  }
  S.plugins = out;
  renderPlugins();
}

const isSystem = (p) => p.entry.lane === 'system';
const isActive = (p) => p.res.ok && (isSystem(p) || !!S.active[p.entry.name]);

function errorList(errors) {
  if (!errors || !errors.length) return '';
  const stages = [...new Set(errors.map((e) => e.stage))].filter((s) => STAGE_HINTS[s]);
  return `<div class="box" style="margin-top:10px;border-color:var(--err)">
    <b class="err">Refused by the validator</b>
    <ul class="plain">${errors.map((e) => `<li><code>${esc(e.stage)}</code> <code>${esc(e.path)}</code>: ${esc(e.reason)}</li>`).join('')}</ul>
    ${stages.length ? `<div class="meta" style="margin-top:6px">${stages.map((s) => `<div><code>${esc(s)}</code> ${esc(STAGE_HINTS[s])}</div>`).join('')}</div>` : ''}
  </div>`;
}

function table(head, rows) {
  if (!rows.length) return '<div class="meta">none</div>';
  return `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

function detailsHtml(p) {
  const d = p.desc;
  if (!d) return errorList(p.res.errors);
  const code = (s) => `<code>${esc(s)}</code>`;
  return `
    <div class="grid" style="margin-top:10px">
      <div class="box"><b>What it may do</b><ul class="plain">${d.permissions.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div>
      <div class="box"><b>Identity</b><div class="meta" style="margin-top:4px">Package hash, covering the manifest and every file outside <code>content/</code> (L15)</div><pre>${esc(p.res.hash || 'n/a')}</pre>
        ${d.content.length ? `<div class="meta" style="margin-top:6px">Content hashes (each kit has its own identity)</div><pre>${json(p.res.bundledHashes || {})}</pre>` : ''}</div>
    </div>
    <h3>Engines</h3>${table(['Engine', 'File', 'Provides', 'Network'], d.engines.map((e) => [code(e.id), code(e.file), e.provides.map(code).join(' '), e.network.length ? e.network.map(code).join(' ') : 'none']))}
    <h3>Capabilities</h3>${table(['Capability', 'Primitive', 'Engines', 'Options', 'Mode'], d.capabilities.map((c) => [code(c.id), code(c.primitive), c.engines.map(code).join(' '), String(c.options.length), esc(c.mode)]))}
    <h3>Triggers</h3>${table(['Trigger', 'On stream', 'Runs command', 'Mode'], d.triggers.map((t) => [code(t.id), code(t.on), code(t.command), esc(t.mode)]))}
    <h3>Streams it publishes</h3>${table(['Stream', 'Event kind', 'Types'], d.streams.map((s) => [code(s.id), code(s.event), esc(s.types.join(', '))]))}
    <h3>Kinds it declares</h3>${table(['Kind', 'Family', 'Summary'], d.kinds.map((k) => [code(k.kind), esc(k.family), esc(k.summary)]))}
    ${d.content.length ? `<h3>Content</h3>${table(['Kind', 'Importable', 'Bundled'], d.content.map((c) => [code(c.kind), c.importable ? 'yes' : 'no', c.bundled.map(code).join('<br>')]))}` : ''}
    ${errorList(p.res.errors)}`;
}

function settingsHtml(p) {
  const kind = p.desc && p.desc.settingsKind;
  if (!kind) return '<div class="meta" style="margin-top:10px">This plugin declares no settings. It still has its on/off switch (D-21).</div>';
  const saved = Object.assign(settingsDefaults(kind), S.settings[p.entry.name] || {});
  const rows = settingsFields(kind).map((f) => {
    const id = `set-${esc(p.entry.name)}-${esc(f.key)}`, v = saved[f.key];
    let ctl;
    if (f.control === 'checkbox') ctl = `<input type="checkbox" id="${id}" data-key="${esc(f.key)}" ${v ? 'checked' : ''}>`;
    else if (f.control === 'select') ctl = `<select id="${id}" data-key="${esc(f.key)}">${f.values.map((o) => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    else if (f.control === 'number') ctl = `<input type="number" id="${id}" data-key="${esc(f.key)}" value="${esc(v)}" ${f.min !== undefined ? `min="${esc(f.min)}"` : ''} ${f.max !== undefined ? `max="${esc(f.max)}"` : ''} step="${esc(f.step)}">`;
    else if (f.control === 'json') ctl = `<textarea id="${id}" data-key="${esc(f.key)}" style="min-height:60px">${v === undefined ? '' : json(v)}</textarea>`;
    else ctl = `<input id="${id}" data-key="${esc(f.key)}" value="${esc(v)}" ${f.maxLen ? `maxlength="${esc(f.maxLen)}"` : ''}>`;
    const range = f.min !== undefined || f.max !== undefined ? ` <span class="meta">(${esc(f.min ?? '')} to ${esc(f.max ?? '')})</span>` : '';
    return `<label for="${id}">${esc(f.label)}${range}</label>${ctl}<div class="ferr" data-err="${esc(f.key)}" hidden></div>`;
  }).join('');
  return `<div class="box" style="margin-top:10px">
      <div class="meta">Generated from <code>${esc(kind.kind)}</code>. Saving checks the value with the same validator the standard uses. Settings act on behaviour only, never on the question (L13).</div>
      <div class="form" style="margin-top:8px">${rows}</div>
      <div class="row" style="margin-top:10px"><button type="button" class="primary" data-act="save">Save settings</button><button type="button" data-act="reset">Reset to defaults</button><span class="meta" data-out></span></div>
    </div>`;
}

function wireSettings(card, p) {
  const kind = p.desc && p.desc.settingsKind, area = card.querySelector('.settingsArea');
  if (!kind) return;
  const fields = settingsFields(kind);
  area.querySelector('[data-act="save"]').onclick = () => {
    const values = {}, bad = [];
    for (const f of fields) {
      const el = area.querySelector(`[data-key="${CSS.escape(f.key)}"]`);
      const r = readControl(f, f.control === 'checkbox' ? el.checked : el.value);
      if (!r.ok) bad.push({ key: f.key, reason: r.reason }); else values[f.key] = r.value;
    }
    const res = bad.length ? { ok: false, errors: bad } : checkSettings(kind, values);
    for (const el of area.querySelectorAll('[data-err]')) { el.hidden = true; el.textContent = ''; }
    const out = area.querySelector('[data-out]');
    if (!res.ok) {
      for (const e of res.errors) { const el = area.querySelector(`[data-err="${CSS.escape(e.key)}"]`); if (el) { el.hidden = false; el.textContent = e.reason; } }
      out.innerHTML = '<span class="err">Not saved: fix the fields marked.</span>';
      return;
    }
    S.settings[p.entry.name] = res.value; writeJson('settings', S.settings);
    out.innerHTML = '<span class="okc">Saved.</span>';
  };
  area.querySelector('[data-act="reset"]').onclick = () => {
    delete S.settings[p.entry.name]; writeJson('settings', S.settings);
    area.innerHTML = settingsHtml(p); wireSettings(card, p);
    area.querySelector('[data-out]').innerHTML = '<span class="okc">Defaults restored.</span>';
  };
}

function renderPluginCard(p) {
  const d = p.desc, name = p.entry.name, on = isActive(p);
  const state = on ? 'active' : p.res.state;
  const card = document.createElement('div'); card.className = 'card';
  const toggle = !p.res.ok ? '' : isSystem(p)
    ? `<button type="button" disabled title="System-lane plugins are activated by boot before seal()">Activated by boot</button>`
    : `<button type="button" data-act="toggle" class="${on ? '' : 'primary'}">${on ? 'Deactivate' : 'Activate'}</button>`;
  card.innerHTML = `
    <div class="top">
      <div class="grow">
        <div class="row"><strong>${esc(d ? d.title : name)}</strong>
          ${d ? `<span class="badge">v${esc(d.version)}</span>` : ''}
          <span class="badge">${esc(p.entry.lane)} lane</span>
          <span class="badge ${esc(state)}">${esc(state)}</span>
          ${p.installed ? '<span class="badge">installed</span>' : '<span class="badge">bundled</span>'}
          <span class="badge" title="${esc(p.res.hash)}">${esc((p.res.hash || 'no hash').slice(0, 12))}</span>
        </div>
        <div class="meta" style="margin-top:4px">${d ? `${esc(d.summary)} By ${esc(d.author)}, ${esc(d.license)}.` : 'The manifest could not be read.'}</div>
      </div>
      <div class="row">
        ${toggle}
        ${d && d.settingsKind ? '<button type="button" data-act="settings">Settings</button>' : ''}
        <button type="button" data-act="details">Details</button>
        ${d && d.surface && !p.installed ? `<a href="../ext/${esc(p.entry.path)}/${esc(d.surface)}">Open surface</a>` : ''}
        ${p.installed ? '<button type="button" class="danger" data-act="remove">Remove</button>' : ''}
      </div>
    </div>
    <div class="settingsArea" hidden></div>
    <div class="detailsArea" hidden></div>
    ${p.res.ok ? '' : errorList(p.res.errors)}`;
  const q = (a) => card.querySelector(`[data-act="${a}"]`);
  if (q('toggle')) q('toggle').onclick = () => { S.active[name] = !S.active[name]; writeJson('active', S.active); renderPlugins(); };
  if (q('settings')) q('settings').onclick = () => {
    const a = card.querySelector('.settingsArea');
    a.hidden = !a.hidden;
    if (!a.hidden && !a.innerHTML) { a.innerHTML = settingsHtml(p); wireSettings(card, p); }
  };
  q('details').onclick = () => { const a = card.querySelector('.detailsArea'); a.hidden = !a.hidden; if (!a.hidden && !a.innerHTML) a.innerHTML = detailsHtml(p); };
  if (q('remove')) q('remove').onclick = async () => {
    await deleteBytes('srp:' + name);
    S.installed = S.installed.filter((i) => i.name !== name); writeJson('installed', S.installed);
    delete S.active[name]; writeJson('active', S.active);
    delete S.settings[name]; writeJson('settings', S.settings);
    await loadPlugins();
  };
  return card;
}

function renderPlugins() {
  const list = $('pluginList');
  list.innerHTML = '';
  if (!S.plugins.length) { list.innerHTML = '<div class="card meta">No plugins found.</div>'; return; }
  for (const p of S.plugins) list.appendChild(renderPluginCard(p));
}

async function installSrp(file) {
  const out = $('installOut');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const res = await validatePluginPackage(bytes, { exposed: EXPOSED });
  const name = res.manifest && res.manifest.name;
  if (!res.ok) { out.innerHTML = `<div class="meta" style="margin-top:8px">${esc(file.name)}: <span class="badge ${esc(res.state)}">${esc(res.state)}</span></div>` + errorList(res.errors); return; }
  if (S.plugins.some((p) => p.entry.name === name)) { out.innerHTML = `<div class="err" style="margin-top:8px">A plugin named "${esc(name)}" is already listed. Remove it first, or change the name in its manifest.</div>`; return; }
  await putBytes('srp:' + name, bytes);
  S.installed.push({ name }); writeJson('installed', S.installed);
  out.innerHTML = `<div class="okc" style="margin-top:8px">Installed ${esc(res.manifest.title)} (${esc(res.hash.slice(0, 12))}). It is inactive until you activate it.</div>`;
  await loadPlugins();
}
$('inpSrp').onchange = (ev) => { const f = ev.target.files[0]; if (f) installSrp(f); ev.target.value = ''; };
const drop = $('dropSrp');
drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) installSrp(f); };

$('btnTemplate').onclick = async () => {
  const files = await fetchPluginFiles('../ext/_template');
  const zip = buildZip(Object.keys(files).sort().map((name) => ({ name, data: files[name] })));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([zip], { type: 'application/zip' }));
  a.download = 'template.srp'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

// ---------- registry ----------
const activeManifests = () => S.plugins.filter(isActive).map((p) => p.res.manifest);
function allEngines() {
  const out = [];
  for (const p of S.plugins.filter(isActive)) for (const e of (p.desc ? p.desc.engines : [])) out.push({ id: e.id, provides: e.provides, from: 'plugin ' + p.entry.name });
  for (const m of allModels()) out.push({ id: m.id, provides: m.provides || ['sr/primitive.choice@1'], from: 'model' });
  return out;
}

function renderRegistry() {
  const { registry, refused } = buildKindRegistry(activeManifests());
  S.registry = registry;
  const list = registry.list();
  const fams = ['all', ...new Set(list.map((k) => k.family))];
  $('famChips').innerHTML = fams.map((f) => `<button type="button" class="chip ${f === S.fam ? 'on' : ''}" data-fam="${esc(f)}">${esc(f)}</button>`).join('');
  for (const b of $('famChips').querySelectorAll('[data-fam]')) b.onclick = () => { S.fam = b.dataset.fam; renderRegistry(); };
  const term = $('kindSearch').value.trim().toLowerCase();
  const rows = list.filter((k) => (S.fam === 'all' || k.family === S.fam) && (!term || (k.kind + ' ' + k.summary + ' ' + k.alias).toLowerCase().includes(term)));
  $('kindRows').innerHTML = rows.map((k) => `<tr class="pick ${k.kind === S.kindSel ? 'sel' : ''}" data-kind="${esc(k.kind)}"><td><code>${esc(k.kind)}</code>${k.alias ? ` <span class="meta">${esc(k.alias)}</span>` : ''}</td><td>${esc(k.family)}</td><td>${esc(k.tier === 'core' ? 'core' : k.owner)}</td><td>${esc(k.summary)}</td></tr>`).join('') || '<tr><td colspan="4" class="meta">No kinds match.</td></tr>';
  for (const tr of $('kindRows').querySelectorAll('[data-kind]')) tr.onclick = () => { S.kindSel = tr.dataset.kind; renderRegistry(); };
  $('kindRefused').innerHTML = refused.length ? `<div class="box" style="margin-top:10px;border-color:var(--err)"><b class="err">Kinds refused at registration</b><ul class="plain">${refused.map((r) => `<li><code>${esc(r.kind)}</code> from ${esc(r.plugin)}: ${esc(r.reason)}</li>`).join('')}</ul></div>` : '';
  renderKindDetail();
  const prov = providersByPrimitive(allEngines());
  $('primRows').innerHTML = list.filter((k) => k.family === 'primitive').map((k) => {
    const who = prov[k.kind] || [];
    return `<tr><td><code>${esc(k.kind)}</code></td><td>${esc(k.summary)}</td><td>${who.length ? who.map((w) => `<code>${esc(w.id)}</code> <span class="meta">${esc(w.from)}</span>`).join('<br>') : '<span class="meta">no engine yet</span>'}</td></tr>`;
  }).join('');
}

function renderKindDetail() {
  const box = $('kindDetail'), e = S.kindSel && S.registry.resolve(S.kindSel);
  if (!e) { box.innerHTML = '<div class="meta">Select a kind to see its contract.</div>'; return; }
  const spec = e.data || e.output || e.input;
  box.innerHTML = `
    <h2><code>${esc(e.kind)}</code></h2>
    <div class="meta">${esc(e.family)} · ${esc(e.tier === 'core' ? 'core' : 'declared by ' + e.owner)}${e.alias ? ' · alias ' + esc(e.alias) : ''}${e.decision ? ' · a decision: answers with probabilities and needs a fitted gate' : ''}</div>
    <p>${esc(e.summary)}</p>
    ${spec ? `<h3>Contract</h3><pre>${json({ data: e.data || undefined, input: e.input || undefined, output: e.output || undefined })}</pre>
      <h3>Check a value</h3><textarea id="kindValue" spellcheck="false" style="min-height:80px" placeholder="A JSON value of this kind"></textarea>
      <div class="row" style="margin-top:6px"><button type="button" id="btnKindCheck" class="primary">Check</button></div><pre id="kindCheckOut"></pre>`
      : '<div class="meta">This kind carries no data contract of its own: the core implements it (a closed building block of the router).</div>'}`;
  const btn = $('btnKindCheck');
  if (btn) btn.onclick = () => {
    let v;
    try { v = JSON.parse($('kindValue').value); } catch (err) { $('kindCheckOut').innerHTML = `<span class="err">Not valid JSON: ${esc(err.message)}</span>`; return; }
    const r = validateBlock(spec, v, { kind: e.kind, kinds: S.registry }, '$', 0);
    $('kindCheckOut').innerHTML = r.ok ? `<span class="okc">Valid ${esc(e.kind)}.</span> Normalized:\n${json(r.value)}` : `<span class="err">Refused:</span>\n${r.errors.map((x) => esc(x.path + ': ' + x.reason)).join('\n')}`;
  };
}
$('kindSearch').oninput = () => renderRegistry();
$('btnDraft').onclick = () => {
  const r = tryKindDeclaration($('draftKind').value, $('draftNs').value.trim());
  $('draftOut').innerHTML = r.ok ? `<span class="okc">Registers as ${esc(r.kind)}.</span>\n${json(r.entry)}` : `<span class="err">Refused:</span> ${esc(r.reason)}`;
};

// ---------- models ----------
const allModels = () => [...BUILTIN_MODELS, ...S.models];
function questions() {
  const out = [];
  for (const p of S.plugins) for (const c of (p.desc ? p.desc.capabilities : [])) {
    if (c.questionType === 'choice' && c.options.length) out.push({ id: c.id, plugin: p.entry.name, on: isActive(p), q: c.question });
  }
  return out.sort((a, b) => Object.keys(b.q.criteria).length - Object.keys(a.q.criteria).length);   // the richest question first: emote's 13
}
const currentQuestion = () => questions().find((x) => x.id === $('selQuestion').value) || questions()[0] || null;

async function loadNgram(d) {
  if (S.cache[d.id]) return S.cache[d.id];
  const bytes = d.builtin ? await fetchBytes('../' + d.source) : await getBytes(d.asset);
  if (!bytes) throw new Error('model file missing from this device');
  return (S.cache[d.id] = JSON.parse(new TextDecoder().decode(bytes)));
}
async function workerFor(d) {
  if (S.engines[d.id]) return S.engines[d.id];
  const bytes = d.builtin ? await fetchBytes('../' + d.source) : await getBytes(d.asset);
  if (!bytes) throw new Error('engine file missing from this device');
  const url = URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' }));
  return (S.engines[d.id] = workerEngine(new Worker(url), { model: d.id }));
}
const sender = () => keyring(browserEnv(localStorage), { origin: location.origin }).sender('systemone');

async function modelStatus(d, q) {
  try {
    if (d.type === 'hosted') return sender() ? { state: 'ready', cov: 'all options' } : { state: 'needs-key', cov: 'all options', note: 'add a key below' };
    if (d.type === 'ngram') {
      const m = await loadNgram(d), chk = checkNgramModel(m);
      if (!chk.ok) return { state: 'error', note: chk.errors.join('; ') };
      if (!q) return { state: 'ready', cov: chk.info.classes.length + ' classes' };
      const cv = coverage(chk.info.classes, Object.keys(q.q.criteria));
      return { state: cv.missing.length ? 'partial' : 'ready', cov: `${cv.covered.length} of ${cv.covered.length + cv.missing.length}`, note: cv.missing.length ? 'abstains on this question' : '' };
    }
    return { state: 'ready', cov: 'checked per answer' };
  } catch (e) { return { state: 'error', note: String(e.message || e) }; }
}

async function renderModels() {
  const qs = questions(), sel = $('selQuestion'), prev = sel.value;
  sel.innerHTML = qs.map((x) => `<option value="${esc(x.id)}">${esc(x.id)} · ${Object.keys(x.q.criteria).length} options${x.on ? '' : ' (plugin inactive)'}</option>`).join('') || '<option value="">No choice questions: activate a plugin that declares one</option>';
  if (qs.some((x) => x.id === prev)) sel.value = prev;
  const q = currentQuestion();
  const rows = [];
  for (const d of allModels()) {
    const st = await modelStatus(d, q);
    const src = d.type === 'hosted' ? `<code>${esc(d.hosted.model)}</code>${d.hosted.provider ? ` via ${esc(d.hosted.provider)}` : ''}` : `<code>${esc(d.source || d.asset)}</code>`;
    rows.push(`<tr>
      <td><input type="checkbox" data-inc="${esc(d.id)}" ${S.include[d.id] ? 'checked' : ''} aria-label="Include ${esc(d.title)}"></td>
      <td><strong>${esc(d.title)}</strong><div class="meta"><code>${esc(d.id)}</code>${d.builtin ? ' · built in' : ''}</div></td>
      <td>${esc(d.type)}</td><td>${src}</td><td>${esc(st.cov || '')}</td>
      <td><span class="badge ${esc(st.state)}">${esc(st.state)}</span>${st.note ? `<div class="meta">${esc(st.note)}</div>` : ''}</td>
      <td>${d.builtin ? '' : `<button type="button" class="danger" data-del="${esc(d.id)}">Remove</button>`}</td></tr>`);
  }
  $('modelRows').innerHTML = rows.join('');
  for (const cb of $('modelRows').querySelectorAll('[data-inc]')) cb.onchange = () => { S.include[cb.dataset.inc] = cb.checked; writeJson('include', S.include); };
  for (const b of $('modelRows').querySelectorAll('[data-del]')) b.onclick = async () => {
    const d = S.models.find((m) => m.id === b.dataset.del);
    if (d && d.asset) await deleteBytes(d.asset);
    if (S.engines[b.dataset.del]) { S.engines[b.dataset.del].terminate(); delete S.engines[b.dataset.del]; }
    delete S.cache[b.dataset.del];
    S.models = S.models.filter((m) => m.id !== b.dataset.del); writeJson('models', S.models);
    renderModels();
  };
  renderKeys();
}
$('selQuestion').onchange = () => renderModels();

async function runModel(d, q, text, from) {   // from: the speaker, passed exactly as the router passes it (D-24)
  const opts = Object.keys(q.criteria), t0 = performance.now();
  try {
    let ans, model = d.id, usd, own = null;
    if (d.type === 'ngram') {
      const m = await loadNgram(d), prov = ngramProvider(m);
      const r = prov.ask({ questions: { q }, state: text, from });
      ans = r.answers.q; model = r.model;
      if (ans.abstain) { const z = prov.probs(text, from); own = m.classes.map((c, i) => [c, z[i]]).sort((a, b) => b[1] - a[1]); }
    } else if (d.type === 'worker') {
      const eng = await workerFor(d);
      const r = await withTimeout(eng.ask({ questions: { q }, state: text, from }), 3000, d.id);
      ans = r.answers.q; model = r.model;
    } else {
      const send = sender();
      if (!send) throw new Error('needs a key: add one under Keys for hosted models');
      const h = d.hosted, ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
      try {
        const prov = httpProvider({ model: h.model, send, usdPerMTok: h.usdPerMTok, extra: h.provider ? { provider: { order: [h.provider], allow_fallbacks: false } } : undefined });
        const r = await prov.ask({ state: text, from, questions: { q } }, { signal: ctl.signal });
        ans = r.answers.q; model = r.model; usd = r.usd;
      } finally { clearTimeout(timer); }
    }
    return { d, ms: performance.now() - t0, model, usd, ans, check: checkChoiceAnswer(opts, ans), own };
  } catch (e) {
    const msg = String(e.message || e);
    return { d, ms: performance.now() - t0, error: /bad_answer/.test(msg) ? 'Answer refused by the choice contract: it does not fit this question\'s options (src/worker-engine.js checks every Worker reply).' : msg };
  }
}

function label(id) { const e = EMO[id]; return e ? `${e.glyph} ${e.name}` : id; }
function resultCard(r, q) {
  if (r.error) return `<div class="box"><div class="row"><strong>${esc(r.d.title)}</strong><span class="badge error">error</span></div><div class="err" style="margin-top:6px">${esc(r.error)}</div></div>`;
  const c = r.check, opts = Object.keys(q.criteria), probs = (r.ans && r.ans.probabilities) || {};
  const head = c.choice ? `<div class="row"><span class="glyph">${esc(EMO[c.choice] ? EMO[c.choice].glyph : '')}</span><div><strong>${esc(label(c.choice))}</strong><div class="meta">p = ${c.p.toFixed(3)}</div></div></div>` : '<div class="meta">No choice</div>';
  const bars = opts.map((k) => { const v = +probs[k] || 0; return `<span title="${esc(k)}">${esc(EMO[k] ? EMO[k].glyph : k)}</span><div class="bar ${k === c.choice ? 'top' : ''}"><i style="width:${(v * 100).toFixed(1)}%"></i></div><span>${(v * 100).toFixed(1)}%</span>`; }).join('');
  return `<div class="box">
    <div class="row" style="justify-content:space-between"><strong>${esc(r.d.title)}</strong><span class="badge ${c.ok ? 'ready' : 'error'}">${c.ok ? 'contract ok' : 'contract issues'}</span></div>
    <div class="meta">${esc(r.model)} · ${r.ms.toFixed(1)} ms${typeof r.usd === 'number' ? ` · $${r.usd.toFixed(6)}` : ''}</div>
    <div style="margin-top:8px">${head}</div>
    ${c.issues.length ? `<ul class="plain warnc">${c.issues.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}
    ${r.own ? `<div class="meta" style="margin-top:6px">Its own ${r.own.length} classes: ${r.own.map(([k, v]) => `${esc(k)} ${(v * 100).toFixed(0)}%`).join(', ')}</div>` : ''}
    ${c.ranked.length ? `<div class="bars">${bars}</div>` : ''}
  </div>`;
}

$('btnRun').onclick = async () => {
  const qi = currentQuestion(), text = $('inpLine').value.trim();
  if (!qi || !text) return;
  const q = qi.q, chosen = allModels().filter((d) => S.include[d.id]);
  $('runResults').innerHTML = chosen.length ? '<div class="meta">Running…</div>' : '<div class="meta">Tick at least one model below.</div>';
  if (!chosen.length) return;
  const res = await Promise.all(chosen.map((d) => runModel(d, q, text, $('selRole').value)));
  S.runs.unshift({ at: new Date().toISOString(), question: qi.id, role: $('selRole').value, text, results: res.map((r) => ({ model: r.d.id, ms: r.ms, choice: r.check && r.check.choice, p: r.check && r.check.p, error: r.error })) });
  S.runs.length = Math.min(S.runs.length, 50);
  $('runResults').innerHTML = res.map((r) => resultCard(r, q)).join('');
};
$('inpLine').onkeydown = (e) => { if (e.key === 'Enter') $('btnRun').click(); };

// register
const syncRegForm = () => {
  const hosted = $('regType').value === 'hosted';
  for (const el of document.querySelectorAll('.r-file')) el.hidden = hosted;
  for (const el of document.querySelectorAll('.r-hosted')) el.hidden = !hosted;
  $('regFile').accept = $('regType').value === 'ngram' ? '.json,application/json' : '.js,text/javascript';
};
$('regType').onchange = syncRegForm; syncRegForm();

$('btnRegister').onclick = async () => {
  const out = $('regOut'), type = $('regType').value;
  const d = { id: $('regId').value.trim(), title: $('regTitle').value.trim(), type, provides: type === 'hosted' ? ['sr/primitive.choice@1', 'sr/primitive.noul@1', 'sr/primitive.score@1'] : ['sr/primitive.choice@1'] };
  const notes = [];
  let bytes = null;
  if (type === 'hosted') {
    d.hosted = { model: $('regModel').value.trim() };
    if ($('regProvider').value.trim()) d.hosted.provider = $('regProvider').value.trim();
    if ($('regPrice').value !== '') d.hosted.usdPerMTok = +$('regPrice').value;
  } else {
    const f = $('regFile').files[0];
    if (f) { bytes = new Uint8Array(await f.arrayBuffer()); d.asset = 'model:' + d.id; d.source = f.name; }
    if (bytes && type === 'ngram') {
      let m = null;
      try { m = JSON.parse(new TextDecoder().decode(bytes)); } catch (e) { out.innerHTML = `<div class="err">The file is not JSON: ${esc(e.message)}</div>`; return; }
      const chk = checkNgramModel(m);
      if (!chk.ok) { out.innerHTML = `<div class="err">This is not an n-gram model file:</div><ul class="plain err">${chk.errors.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`; return; }
      const qi = currentQuestion();
      if (qi) { const cv = coverage(chk.info.classes, Object.keys(qi.q.criteria)); if (cv.missing.length) notes.push(`Scores ${cv.covered.length} of ${qi.q && Object.keys(qi.q.criteria).length} options of ${qi.id}; it abstains there until it scores them all.`); }
      notes.push(`${chk.info.classes.length} classes, ${chk.info.dim}-wide table.`);
    }
    if (bytes && type === 'worker') {
      const src = new TextDecoder().decode(bytes);
      if (!/onmessage|addEventListener\(\s*['"]message/.test(src)) notes.push('No message handler found: a Worker engine answers { id, ok, output } to each { id, primitive, input }.');
      notes.push('Its answers are checked against the contract on every run.');
    }
  }
  const chk = checkModelDecl(d, new Set(allModels().map((m) => m.id)));
  if (!chk.ok) { out.innerHTML = `<ul class="plain err">${chk.errors.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`; return; }
  if (bytes) await putBytes(d.asset, bytes);
  S.models.push(d); writeJson('models', S.models);
  S.include[d.id] = true; writeJson('include', S.include);
  out.innerHTML = `<div class="okc">Registered ${esc(d.title)}.</div>${notes.length ? `<ul class="plain meta">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}`;
  renderModels();
};

// keys: written under the app's own names; never read back into the page
function renderKeys() {
  const desc = keyring(browserEnv(localStorage), { origin: location.origin }).describe().find((x) => x.purpose === 'systemone');
  $('keysOut').textContent = desc.lanes.length ? 'Lanes ready for decision models, in the order they are tried:\n' + desc.lanes.map((l) => `  ${l.lane} → ${l.host}${l.key ? '  key ' + l.key : ''}`).join('\n') : 'No lane configured: hosted models need your own Worker URL or an OpenRouter key.';
}
$('btnKeys').onclick = () => {
  const set = (k, v) => { if (v) localStorage.setItem(k, v); };
  set('pb_s1_url', $('keyOwnUrl').value.trim()); set('pb_s1_key', $('keyOwnKey').value.trim()); set('pb_byok', $('keyByok').value.trim());
  $('keyOwnUrl').value = $('keyOwnKey').value = $('keyByok').value = '';
  renderModels();
};
$('btnKeysClear').onclick = () => { for (const k of ['pb_s1_url', 'pb_s1_key', 'pb_byok']) localStorage.removeItem(k); renderModels(); };

// ---------- start ----------
route();
await loadPlugins();
route();

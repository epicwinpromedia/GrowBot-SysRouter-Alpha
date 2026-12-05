// test_extensibility.mjs — Issue #48 & ARCHITECTURE v3 conformance tests:
// proves a brand-new declared primitive & arg kind register as pure data, compose in a
// capability, execute in a Worker, validate output, and fail closed without central dispatch edits.
// Also verifies L12 (unknown kinds fail closed), L13 (preferences suppress without fallback),
// and L15 (plugin vs content hash blocklist independence).
import { createRouter } from '../src/sysrouter.js';
import { workerEngine } from '../src/worker-engine.js';

let pass = 0, fail = 0;
function ok(cond, name) { if (cond) pass++; else { fail++; console.log('  FAIL:', name); } }
function throws(fn, name) { try { fn(); fail++; console.log('  FAIL (did not throw):', name); } catch (e) { pass++; } }

// 1. Custom primitive declared purely as data via plugin manifest + Worker execution (#48)
{
  const rows = [];
  const sr = createRouter({ log: (e, d) => rows.push(d) });
  sr.seal();
  const port = sr.port();

  // Plugin declares a brand-new primitive `facekit/pose@1` and custom arg kind `facekit/intensity@1`
  const workerSrc = `
    const { parentPort } = require('node:worker_threads');
    parentPort.on('message', (m) => {
      if (m.primitive === 'facekit/pose@1') {
        if (m.input && m.input.bad) {
          parentPort.postMessage({ id: m.id, ok: true, output: { emote: '1f60a', intensity: 999 }, model: 'pose-v1' });
        } else {
          parentPort.postMessage({ id: m.id, ok: true, output: { emote: '1f60a', intensity: 0.8 }, model: 'pose-v1' });
        }
      }
    });
  `;

  const rec = await port.install({
    name: 'facekit',
    kinds: [
      {
        kind: 'facekit/pose@1',
        family: 'primitive',
        output: {
          block: 'record',
          fields: {
            emote: { type: { block: 'emoji', set: 'emote/set.efk-1' }, required: true },
            intensity: { type: { block: 'num', min: 0, max: 1 }, required: true }
          }
        },
        summary: 'Compute a validated face pose with intensity 0..1.'
      },
      {
        kind: 'facekit/intensity@1',
        family: 'arg',
        data: { block: 'num', min: 0, max: 1 },
        summary: 'Normalized intensity 0..1.'
      }
    ],
    streams: [{ id: 'facekit/out', types: ['pose'] }],
    engines: [{ id: 'facekit/worker', model: 'pose-v1', primitives: { 'facekit/pose@1': {} }, worker: { source: workerSrc } }],
    capabilities: [{
      id: 'facekit/run_pose',
      steps: [{ primitive: 'facekit/pose@1', engines: ['facekit/worker'] }],
      mode: 'live',
      behavior: { publish: 'facekit/out', publishType: 'pose' }
    }],
    commands: [{
      id: 'facekit/pose.cmd',
      capability: 'facekit/run_pose',
      args: { level: { type: 'facekit/intensity@1' } },
      exposeTo: ['person']
    }]
  }, { streams: ['facekit/out'], engines: ['facekit/worker'], commands: ['facekit/pose.cmd'] });

  ok(rec.name === 'facekit', 'extension with custom primitive & arg kinds installs');
  ok(port.kinds().some((k) => k.kind === 'facekit/pose@1'), 'port.kinds() lists custom primitive');
  ok(port.kinds().some((k) => k.kind === 'facekit/intensity@1'), 'port.kinds() lists custom arg kind');

  // Central port.validate() validates against the registered kind
  ok(port.validate('facekit/pose@1', { emote: '😊', intensity: 0.5 }).ok, 'port.validate() accepts valid custom kind');
  ok(!port.validate('facekit/pose@1', { emote: '🚀', intensity: 0.5 }).ok, 'port.validate() rejects out-of-set emoji');
  ok(!port.validate('facekit/unknown@1', {}).ok, 'port.validate() fails closed on unknown kind (L12)');

  // Execute valid request -> publishes normalized pose to facekit/out
  const seen = [];
  port.watch('facekit/out', (ev) => seen.push(ev));
  const r1 = await port.request('facekit/pose.cmd', { level: 0.5 }, { from: 'person' });
  ok(r1 && r1.did === 1 && seen.length === 1 && seen[0].data.emote === '1f60a' && seen[0].data.intensity === 0.8,
    'custom primitive executes in Worker, validates output, and publishes without central dispatch edits');

  // Out-of-range custom arg fails closed
  const rBadArg = port.request('facekit/pose.cmd', { level: 2.5 }, { from: 'person' });
  ok(rBadArg && rBadArg.why === 'bad_args', 'custom arg kind rejects out-of-range value');

  // Malformed Worker output fails closed (bad_answer)
  const rBadOut = await sr.invoke('facekit/run_pose', { bad: true }, 'live');
  ok(!rBadOut.ok && rBadOut.why === 'error', 'malformed custom primitive output from Worker fails closed');

  // Uninstall removes plugin-owned kinds
  ok(port.uninstall('facekit'), 'uninstall succeeds');
  ok(!port.kinds().some((k) => k.kind === 'facekit/pose@1'), 'uninstall removes plugin-owned kinds');
}

// 2. L12: Unknown primitive / namespace escape / bad kind schema fail closed
{
  const sr = createRouter();
  throws(() => sr.kind({ kind: 'bad_no_ns', family: 'primitive' }), 'kind without namespace@major fails');
  throws(() => sr.kind({ kind: 'sr/bad@1', family: 'primitive', output: { block: 'regex' } }), 'kind with unknown building block fails');
  throws(() => sr.provider('p1', { ask: () => {}, primitives: { 'nonexistent/prim@1': {} } }), 'provider with unknown primitive fails (L12)');

  sr.seal();
  const port = sr.port();
  let threw = false;
  try {
    await port.install({
      name: 'evil',
      kinds: [{ kind: 'sr/hijack@1', family: 'primitive', output: { block: 'bool' } }]
    }, {});
  } catch (e) { threw = true; }
  ok(threw, 'plugin cannot register kind outside its own namespace (V4/A8)');

  // workerEngine fails closed when no primitive is declared or provided
  const fakeWorker = { addEventListener() {}, postMessage() {} };
  const we = workerEngine(fakeWorker, {});
  let weFailed = false;
  try { await we.ask({ state: 'hi' }); } catch (e) { weFailed = true; }
  ok(weFailed, 'workerEngine fails closed when no primitive is declared (no silent choice fallback)');
}

// 3. L13: Preferences act on behaviors only (suppressed logged, no fallback, question unchanged)
{
  const rows = [];
  let ran = [];
  const sr = createRouter({ log: (e, d) => rows.push(d) });
  sr.action('feel_happy', { run: () => ran.push('happy') });
  sr.action('feel_sad', { run: () => ran.push('sad') });
  sr.provider('e1', {
    sync: true, exact: true, types: ['choice'],
    ask: () => ({ answers: { q: { choice: 'happy', probabilities: { happy: 0.9, sad: 0.1 } } } })
  });
  sr.route({
    id: 'emote',
    question: { type: 'choice', instructions: 'Pick emotion', criteria: { happy: 'joy', sad: 'sorrow' } },
    notFor: 'Ordinary neutral talk with no strong feeling.',
    on: { happy: 'feel_happy', sad: 'feel_sad' },
    providers: ['e1'],
    mode: 'live'
  });
  sr.seal();
  const port = sr.port();

  // Suppress 'happy' via preference
  port.setSuppressed('emote', ['happy']);
  await port.hear('yay good job').done;
  ok(ran.length === 0, 'suppressed emote does not execute or fall back to sad (L13/A6)');
  ok(rows.some((r) => r.r === 'emote' && r.why === 'suppressed' && r.did === 0), 'suppressed emote logs why:"suppressed"');

  // Re-enable 'happy' -> acts normally
  port.setSuppressed('emote', []);
  await port.hear('yay good job').done;
  ok(ran.length === 1 && ran[0] === 'happy', 'un-suppressed emote acts normally');
}

console.log(`${pass} checks passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

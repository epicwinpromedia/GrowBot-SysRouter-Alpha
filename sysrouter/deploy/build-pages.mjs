#!/usr/bin/env node
// build-pages.mjs — builds a self-contained static directory for Cloudflare Pages staging
// containing sysrouter/, app/ (unmodified), a staging-only patched copy of app/v3/next.html
// generated via integration/apply.mjs, and a root landing page linking the Plugin Panel,
// Emote FaceKit Workshop, SysRouter Bench, and Live Shadow Test Page.
//   node sysrouter/deploy/build-pages.mjs [outDir]    default: sysrouter/deploy/dist

import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const REPO = resolve(new URL('../..', import.meta.url).pathname);
const OUT = resolve(process.argv[2] || (REPO + '/sysrouter/deploy/dist'));

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

// Copy sysrouter/ (excluding deploy/dist and node_modules) and app/
cpSync(REPO + '/sysrouter', OUT + '/sysrouter', {
  recursive: true,
  filter: (src) => !src.includes('/deploy/dist') && !src.includes('/node_modules')
});
cpSync(REPO + '/app', OUT + '/app', { recursive: true });

// Generate staging-only patched next.html via anchored apply.mjs (repo's app/ stays untouched)
mkdirSync(OUT + '/staging', { recursive: true });
const r = spawnSync(process.execPath, [REPO + '/sysrouter/integration/apply.mjs', '--out', OUT + '/staging/next.html'], { encoding: 'utf8' });
if (r.status !== 0) {
  console.error('apply.mjs failed:', r.stdout, r.stderr);
  process.exit(1);
}

// Root landing page for Cloudflare Pages
writeFileSync(OUT + '/index.html', `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>GrowBot SysRouter Alpha — Staging &amp; Workshop</title>
<style>
  body { font: 15px/1.5 system-ui, sans-serif; background: #0b0f17; color: #e6eefb; max-width: 780px; margin: 40px auto; padding: 0 18px; }
  h1 { font-size: 1.35rem; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; margin: 20px 0; }
  a.card { display: block; background: #121824; border: 1px solid #27344d; border-radius: 10px; padding: 14px; color: inherit; text-decoration: none; }
  a.card:hover { border-color: #38e8ff; }
  a.card h2 { margin: 0 0 6px; font-size: 1rem; color: #38e8ff; }
  p.dim { color: #8fa1be; font-size: 13px; margin: 0; }
</style>
</head>
<body>
  <h1>GrowBot SysRouter Alpha — Staging Deployment</h1>
  <p class="dim">Zero-dependency browser ES modules · SRP-1 Plugin Standard · EFK-1 Emote FaceKit Standard.</p>
  <div class="cards">
    <a class="card" href="./sysrouter/ext/emote/surface/"><h2>Emote FaceKit Workshop</h2><p class="dim">Live 13-emote EFK-1 renderer, Worker engine, .gbface validator/import/export, and own-lane proxy selector.</p></a>
    <a class="card" href="./sysrouter/panel/"><h2>SysRouter Console</h2><p class="dim">Install, validate, activate and configure plugins; browse the kind registry; register models and try them side by side.</p></a>
    <a class="card" href="./sysrouter/demo/"><h2>SysRouter Bench</h2><p class="dim">Test fuzzy commands &amp; emote cascades against Brit's live sliced regex readers.</p></a>
    <a class="card" href="./staging/next.html?sysrouter=1"><h2>Live Shadow Integration</h2><p class="dim">Staging-patched GrowBot app with ?sysrouter=1 shadow logging (repo app/ mirror untouched).</p></a>
  </div>
</body>
</html>
`);

console.log('BUILT Cloudflare Pages bundle at', OUT);

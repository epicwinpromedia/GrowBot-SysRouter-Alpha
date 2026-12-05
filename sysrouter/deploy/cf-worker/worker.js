// worker.js — Cloudflare Worker `own`-lane proxy for GrowBot SysRouter (mirrors sysrouter/tools/proxy.mjs).
// Keeps API keys off the phone/browser (R-SEC-5). Set secrets via `wrangler secret put`:
//   OPENROUTER_API_KEY   (required for OpenRouter /api/v1/systemone & /chat/completions)
//   SYSROUTER_KEY        (optional bearer token required from clients)
//   ALLOW_ORIGINS        (comma-separated allowed origins, e.g. "https://growbot-sysrouter.pages.dev,https://growbot.dev,http://localhost:8765")

const MAX_BYTES = 2 * 1024 * 1024;
const UPSTREAM_S1 = 'https://openrouter.ai/api/v1/systemone';
const UPSTREAM_CHAT = 'https://openrouter.ai/api/v1/chat/completions';

function scrub(msg, secret) {
  let s = String(msg || 'proxy error');
  if (secret && secret.length > 6) s = s.split(secret).join('[redacted]');
  return s.replace(/sk-[A-Za-z0-9_-]{10,}/g, '[redacted]').slice(0, 300);
}

function corsHeaders(origin, allowed) {
  if (!origin || !allowed.includes(origin)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-headers': 'content-type, authorization',
    'access-control-allow-methods': 'POST, OPTIONS',
    'vary': 'origin'
  };
}

export default {
  async fetch(request, env) {
    const allowed = String(env.ALLOW_ORIGINS || 'https://growbot.dev,http://localhost:8765,http://127.0.0.1:8765')
      .split(',').map((s) => s.trim()).filter(Boolean);
    const origin = request.headers.get('origin') || '';
    const cors = corsHeaders(origin, allowed);
    const json = (status, obj) => new Response(JSON.stringify(obj), {
      status, headers: Object.assign({ 'content-type': 'application/json' }, cors)
    });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (origin && !allowed.includes(origin)) return json(403, { error: 'origin not allowed' });
    if (env.SYSROUTER_KEY && request.headers.get('authorization') !== 'Bearer ' + env.SYSROUTER_KEY) {
      return json(401, { error: 'unauthorized' });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');
    if (request.method === 'GET' && (path === '' || path === '/health')) {
      return json(200, { ok: true, lane: 'own', endpoints: ['/systemone', '/chat/completions'] });
    }
    const target = path.endsWith('/systemone') ? UPSTREAM_S1 : path.endsWith('/chat/completions') ? UPSTREAM_CHAT : '';
    if (request.method !== 'POST' || !target) return json(404, { error: 'POST /systemone or /chat/completions' });
    if (!env.OPENROUTER_API_KEY) return json(503, { error: 'OPENROUTER_API_KEY not configured on Worker' });

    const len = Number(request.headers.get('content-length') || 0);
    if (len > MAX_BYTES) return json(413, { error: 'payload too large' });

    try {
      const raw = await request.text();
      if (raw.length > MAX_BYTES) return json(413, { error: 'payload too large' });
      const body = JSON.parse(raw);
      if (body && body.stream) return json(400, { error: 'streaming is not proxied: set ?stream=0 in the app' });

      const t0 = Date.now();
      const up = await fetch(target, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'content-type': 'application/json',
          'authorization': 'Bearer ' + env.OPENROUTER_API_KEY,
          'http-referer': origin || 'https://growbot.dev',
          'x-title': 'GrowBot SysRouter Own-Lane Proxy'
        },
        body: JSON.stringify(body)
      });
      const text = await up.text();
      return new Response(text, {
        status: up.status,
        headers: Object.assign({
          'content-type': 'application/json',
          'x-sysrouter-proxy-ms': String(Date.now() - t0)
        }, cors)
      });
    } catch (e) {
      return json(502, { error: scrub(e.message, env.OPENROUTER_API_KEY) });
    }
  }
};

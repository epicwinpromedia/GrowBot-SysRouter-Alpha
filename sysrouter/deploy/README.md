# Cloudflare Pages + Cloudflare Worker Deployment (`own` Key Lane)

This folder deploys the full SysRouter Alpha staging environment (Emote FaceKit Workshop, SRP-1 Plugin Panel, SysRouter Bench, and staging-patched `next.html?sysrouter=1`) on **Cloudflare Pages**, backed by a **Cloudflare Worker** `own`-lane key proxy so phones and browsers never hold API keys.

## 1. Deploy the Cloudflare Worker (`own`-lane key proxy)

```bash
cd sysrouter/deploy/cf-worker
npx wrangler secret put OPENROUTER_API_KEY
# Optional shared client bearer token:
# npx wrangler secret put SYSROUTER_KEY
npx wrangler deploy
```

Add your Cloudflare Pages origin (e.g. `https://growbot-sysrouter.pages.dev`) to `ALLOW_ORIGINS` in `wrangler.toml`, then redeploy.

Verify health:

```bash
curl https://<your-worker>.workers.dev/health
```

## 2. Build & Deploy Cloudflare Pages

```bash
node sysrouter/deploy/build-pages.mjs
npx wrangler pages deploy sysrouter/deploy/dist --project-name growbot-sysrouter
```

In the Emote FaceKit Workshop or staging `next.html?sysrouter=1`, point `localStorage.pb_s1_url` to `https://<your-worker>.workers.dev` (or enter it in the Workshop's **Engine & Own-Lane Proxy** panel).

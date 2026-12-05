# Upstream GrowBot Contract Proposals (Issues #49–#52)

**Status:** `[proposal to Brit]` — deferred until after Brit reviews the SysRouter Alpha proposal.
**Policy:** Per `README.md` and `sysrouter/INTEGRATION.md`, `app/` in this repository is Brit's read-only mirror of `growbot.dev` and is intentionally untouched. The shared two-layer Kind Registry and building-block validator built in `sysrouter/src/validator.js` and `sysrouter/src/registry.js` (Issue `#48`) demonstrate the exact pattern proposed for these four upstream areas.

| Issue | Upstream Surface | Core Problem | Proposed Direction (using `ARCHITECTURE.md` A1/A2/A4/A9) |
|---|---|---|---|
| **#49** | `app/growbot_runner.js` | Observation channels use a closed `KNOWN` list and name-specific `resolve()` branches. | Host-owned channel descriptor registry (type id, shape, units, coordinate frame, history semantics, trusted source adapter); unknown channels fail closed; existing names kept as compatibility descriptors. |
| **#50** | `app/growbot_policy.js` & `policy/growbot_policy.js` | Two byte-identical copies with no canonical source or CI parity check. | Designate `policy/growbot_policy.js` as canonical source, generate or hash-verify `app/growbot_policy.js` in CI (A7/A9), and keep pinned benchmark snapshots separate. |
| **#51** | `app/v3/agent_kernel.js`, `app/agent-gateway.js`, `app/growbot_runner.js`, `app/v3/body.json`, `app/parts.js`, `firmware/` | Fixed two-channel `l`/`r` positional servo model hard-coded across runner, gateway, and firmware. | Versioned body/actuator descriptors (operation kind, units, dimensions, bounds, neutral/failsafe) with trusted host/firmware adapters; keep biped `l`/`r` as a legacy profile. |
| **#52** | `app/v3/agent_kernel.js`, `agent-harness/reference-loop.mjs`, `app/parts.js` | Separate partial argument validators; `validateParam()` silently passes unknown schema types. | Reuse a shared declarative building-block schema validator (same model as `sysrouter/src/validator.js`) that fails closed on unknown schema types at registration/compilation. |

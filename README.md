# GrowBot System Router — Alpha Development Repository

This repository is the development workspace for the **GrowBot System Router (SysRouter) Alpha Build**. It combines GrowBot's open hardware and software assets with the specification, reference implementation, tests, benchmarks, threat model, and integration plan for a co-processing mind architecture.

The SysRouter Alpha is a proposal and implementation package for Brit Cruise's GrowBot. It is not the hosted GrowBot brain or server, and it is not yet a drop-in replacement for GrowBot's existing behavior.

## Submission status: v1 (2026-12-13)

This is the v1 proposal as submitted to Brit: the MVP with its supporting tools. What ships, complete for v1:

- **The standards:** [SRP-1](sysrouter/standards/SRP-1-PLUGINS.md) (plugin contract and interface) and [EFK-1](sysrouter/standards/EFK-1-EMOTE-FACEKIT.md) (emote interface and FaceKit).
- **The router:** the two-layer kind and thing registry, the central validator, laws L1–L15, the system and third-party lanes, streams, triggers, commands, capabilities, and every engine adapter (readers, n-gram, MiniLM, hosted Jev and Clef, small chat models, Worker-isolated plugin engines).
- **Two implementations:**
  - **Fuzzy commands** (system lane), shadow first.
  - **Emote** (third-party lane, the reference plugin), with 13 faces, three starter FaceKits and the FaceKit Workshop. Its on-device engine is the **13-face n-gram `emote.ngram-v2`**: the MVP pace car and offline fallback. It reads who spoke (the person or the creature), takes under 0.1 ms a line and needs no network.
- **The tools:** the [SysRouter Console](sysrouter/panel/index.html) (plugins, kind registry, models), the FaceKit Workshop, the Bench, the `srp-validate` CLI, the benchmark suite, and the Cloudflare staging deployment.

**Not in this submission:** the small on-device sentiment model (a "BERT-esque" model) planned as emote's primary engine. The n-gram makes emote work on-device now, if not optimally. It shows that the co-processor architecture works end to end, and the model can be added later as one more engine without changing the router or the standards.

**About the n-gram's figures:** it was trained on every one of 901 lines, all reviewed by B, so it has no held-out test. Its figures are 5-fold cross-validated: 59.9% accuracy over 13 faces, and 85.8% of the faces it shows are right at its gate ([sysrouter/results/EMOTE-NGRAM.md](sysrouter/results/EMOTE-NGRAM.md)).

Everything starts off or in shadow. Nothing here acts in Brit's app until he adopts the base integration and exposes commands ([sysrouter/INTEGRATION.md](sysrouter/INTEGRATION.md)).

## Mission

GrowBot's creature agent processes speech and decisions on one single-flight brain path. SysRouter adds a sanctioned, controlled way to run many intelligence primitives alongside that path without changing or preempting it.

The goal is to make engines of any kind available as composable primitives:

- deterministic rules and Brit's existing regex readers;
- on-device models;
- hosted decision models;
- generative models;
- external APIs;
- sensors and actuators attached to a developer's own hardware.

Developers compose primitives into capabilities, expose capabilities through commands, and bind commands to triggers that react to events in streams. A capability can publish a result, request an exposed command, or operate an attachment.

## System boundary

The router is part of the mind. Brit's layer remains owner of the body, reflexes, senses, chip link, creature agent, prompts, memory, and `think()` loop.

| Direction | Allowed crossing |
|---|---|
| Brit's layer to SysRouter | Speech, creature replies, and sensor events that Brit explicitly exposes as streams |
| SysRouter to Brit's layer | A request for a command Brit exposed |
| SysRouter to Brit's layer | A published result Brit's layer may read without the router starting or changing a brain turn |

SysRouter never changes, delays, intercepts, replaces, or preempts the existing GrowBot layer. It never calls `think()`. Model output is advisory; GrowBot's own command paths and deterministic safety controls decide whether and how to act.

## Core vocabulary

The specification uses one registration chain across both lanes:

```text
event in a stream -> trigger -> command -> capability -> behavior
                                                  |
                                  primitives provided by engines
```

- **Engine:** provides primitives, including models, rules, APIs, or attachments.
- **Primitive:** a typed operation such as `noul`, `choice`, `score`, `box`, `generate`, `match`, `embed`, `query`, `sense`, or `actuate`.
- **Capability:** one primitive or a composed sequence of primitives.
- **Command:** a named entry point to a capability.
- **Trigger:** reacts to an event, a person, or the creature.
- **Stream:** a registered source of named events.
- **Behavior:** publishes an event, requests a command, or actuates an attachment.

## Requirements

The Alpha requirements cover boundary control, routing, registration, streams, safety, trust, secrets, observability, performance, compatibility, and evidence.

- **Boundary:** SysRouter reads only exposed streams and reaches GrowBot only through exposed commands.
- **Fallback:** errors, missing keys, timeouts, low confidence, and the kill switch leave GrowBot behaving as before.
- **Shadow first:** new triggers default to shadow mode, which decides and logs but never requests an action.
- **Safety:** stop, halt, limp, and pause remain Brit's deterministic code. No probabilistic engine can replace or preempt them.
- **Lanes:** Brit's privileged system lane is sealed at page load; an open third-party lane receives only its own registrations and granted permissions.
- **Isolation:** third-party code runs in a Worker or behind a URL rather than sharing the page JavaScript scope.
- **Secrets:** one credential convention covers the browser, Node tools, hosted engines, firmware, and local proxies. Credentials are host-bound and never logged or exported.
- **Observability:** each decision is logged with trigger, capability, engine, model, bounded probability, latency, cost, requested command, and reason, never the spoken text.
- **Compatibility:** the shipped browser path uses ES modules with no dependencies and guards every call into Brit's code.
- **Evidence:** every engine and cascade is tested against versioned held-out datasets and reported for accuracy, false triggers, latency, cost, calibration, and failure behavior. The one exception is the emote n-gram pace car, which by B's decision has no held-out split and is reported with cross-validated figures (D-25).

The normative requirement list is in [sysrouter/REQUIREMENTS.md](sysrouter/REQUIREMENTS.md).

## Alpha use cases

The reference package defines three use cases:

| Use case | Status | Purpose |
|---|---|---|
| Fuzzy commands | Implemented in shadow | Recognize a natural phrasing of one of Brit's commands that his regex readers missed, then request that command through his own command path |
| Emote | Implemented in shadow (13 faces; on-device n-gram pace car) | Read person speech and creature replies, knowing who spoke, and drive expression in parallel with dialogue |
| Siren attachment | Specified | Demonstrate a developer-built sensor and actuator extension, including permissions, streams, commands, triggers, and a Worker-isolated driver |

Fuzzy commands and Emote ship in the reference implementation. Neither is live by default. Siren remains a documented design that tests the attachment model.

## Implementation & deployment status

The reference implementation is in [sysrouter/src/](sysrouter/src/) and uses **14 zero-dependency browser ES modules (2,772 lines)**, verified by **15 plain Node test suites** and **77/77 caught mutants** (`node sysrouter/test/run-all.mjs`). It includes:

- a **two-layer Kind & Thing Registry** ([sysrouter/src/registry.js](sysrouter/src/registry.js)) and router ([sysrouter/src/sysrouter.js](sysrouter/src/sysrouter.js)) with open, declaration-driven primitive/arg/event/content/setting contracts and fail-closed validation (`L12`–`L15`);
- a **central building-block validator** ([sysrouter/src/validator.js](sysrouter/src/validator.js)) shared across runtime, FaceKit Workshop, and CLI ([sysrouter/tools/srp-validate.mjs](sysrouter/tools/srp-validate.mjs)) for `SRP-1` plugin packages (V1–V11) and `EFK-1` `.gbface` archives (ZIP/PNG/schema/SHA-256);
- Brit's regex readers, on-device n-gram and MiniLM decision engines, hosted Jev/Clef engines, and Worker-isolated third-party engines;
- **SRP-1 bundled plugins** under [sysrouter/ext/](sysrouter/ext/): `_template/` (minimal reference), `fuzzy/` (system-lane reference), and `emote/` (13-emote `EFK-1` reference with 3 bundled verified `.gbface` starter kits and live **Emote FaceKit Workshop** surface);
- the **13-face on-device emote n-gram** (`emote.ngram-v2`, [results](sysrouter/results/EMOTE-NGRAM.md)): it is told who spoke (D-24), reads punctuation, capitals and any script (feature set 2), and ships inside the emote plugin as a Worker engine with its model inlined. It is the MVP pace car and fallback, trained on every line of reviewed dataset v2 ([datasheet](sysrouter/data/DATASHEET.md)) and reported with cross-validated figures;
- the **SysRouter Console** ([sysrouter/panel/](sysrouter/panel/index.html)): install, validate, activate and configure plugins (settings forms generated from each plugin's settings kind), browse the kind registry and check values against any kind, and register models and run them side by side against a question;
- **Cloudflare Pages + Cloudflare Worker (`own` key lane)** staging deployment ([sysrouter/deploy/](sysrouter/deploy/README.md)) so phones and browsers can test hosted engines without holding API keys, alongside a staging-only patched copy of `app/v3/next.html` (generated via `apply.mjs` while keeping `app/` untouched);
- key resolution, host-bound credential checks, shadow/live/off trigger modes, L13 preference suppression, circuit breakers, spend limits, and cross-comparable v1 + v3 benchmark suites.

The implementation status is intentionally explicit. Remaining non-built items (`box` primitive, third-party host-bound key senders `R-SEC-3`/`T7`, `when` trigger conditions, Bluetooth/serial bridge, and Brit's optional page proposals) are tracked in [sysrouter/SPEC.md](sysrouter/SPEC.md) §0, §15, and §16 and [sysrouter/ARCHITECTURE.md](sysrouter/ARCHITECTURE.md) §11.

## Repository map

| Path | Contents |
|---|---|
| [sysrouter/](sysrouter/) | SysRouter Alpha mission, v3 architecture, specification, standards (`SRP-1`, `EFK-1`), requirements, integration plan, implementation, benchmarks, tests, threat model, and results |
| [sysrouter/src/](sysrouter/src/) | 14 zero-dependency browser ES modules (router, two-layer registry, central validator, engines, keys, Worker adapter, boot) |
| [sysrouter/standards/](sysrouter/standards/) | Normative companion standards: [SRP-1-PLUGINS.md](sysrouter/standards/SRP-1-PLUGINS.md) and [EFK-1-EMOTE-FACEKIT.md](sysrouter/standards/EFK-1-EMOTE-FACEKIT.md) |
| [sysrouter/ext/](sysrouter/ext/) | Bundled `SRP-1` plugins (`_template/`, `fuzzy/`, `emote/` with FaceKit Workshop surface & `.gbface` starter kits) |
| [sysrouter/panel/](sysrouter/panel/) | SysRouter Console: plugins, registry, models |
| [sysrouter/deploy/](sysrouter/deploy/) | Cloudflare Pages staging builder (`build-pages.mjs`) and Cloudflare Worker `own`-lane key proxy (`cf-worker/`) |
| [sysrouter/test/](sysrouter/test/) | 15 plain Node test suites, fuzzing, 77 mutants, validator & extensibility conformance, and reader regression checks |
| [sysrouter/bench/](sysrouter/bench/) | Dataset slicing, engine runs, browser measurements, report generation, and v3 deployment benchmarks (`bench-v2.mjs`) |
| [sysrouter/results/](sysrouter/results/) | Benchmark tables, raw engine replies (including option-reorder shuffle tests), browser measurements, and `v2-deployment.json` |
| [sysrouter/integration/](sysrouter/integration/) | Anchored page integration (`apply.mjs`) and upstream proposal briefs |
| [app/](app/) | Read-only snapshot of GrowBot browser code; untouched by SysRouter changes |
| [firmware/](firmware/) | Pico 2 W MicroPython firmware, Wi-Fi setup, servo drivers, and the shipped relay client |
| [hardware/](hardware/) | Printable body parts, templates, CAD-related assets, and hardware documentation |
| [policy/](policy/) | Open walk-policy runners, trained weights, and forward-model or simulation exports |
| [ports/](ports/) | Examples for placing the GrowBot brain in other machines; starts with a robot lawnmower |
| [agent-harness/](agent-harness/) | Terminal runner for a local or hosted LLM, identity and memory rules, and body abstractions |

## Specification package

Read the documents in this order:

1. [sysrouter/MISSION.md](sysrouter/MISSION.md) defines the intent, boundary, vocabulary, lanes, and goals.
2. [sysrouter/ARCHITECTURE.md](sysrouter/ARCHITECTURE.md) defines the v3 principles, two-layer Kind/Thing Registry, and central validation model.
3. [sysrouter/standards/SRP-1-PLUGINS.md](sysrouter/standards/SRP-1-PLUGINS.md) and [sysrouter/standards/EFK-1-EMOTE-FACEKIT.md](sysrouter/standards/EFK-1-EMOTE-FACEKIT.md) define the plugin and Emote FaceKit standards.
4. [sysrouter/SPEC.md](sysrouter/SPEC.md) defines the full contract and marks each part by implementation status.
5. [sysrouter/REQUIREMENTS.md](sysrouter/REQUIREMENTS.md) provides stable requirement IDs and evidence.
6. [sysrouter/RESULTS.md](sysrouter/RESULTS.md) summarizes measured v1 benchmark, browser, option-reorder stability, and v3 plugin/FaceKit/Worker results.
7. [sysrouter/INTEGRATION.md](sysrouter/INTEGRATION.md) proposes small, independently reversible integration steps for Brit.
8. [sysrouter/THREAT-MODEL.md](sysrouter/THREAT-MODEL.md) describes protected assets, threats, mitigations, and remaining limits.
9. [sysrouter/data/DATASHEET.md](sysrouter/data/DATASHEET.md) documents the benchmark data sources, licences, splits, and limitations.

Supporting code-map, vendor, and claims research is under [sysrouter/research/](sysrouter/research/).

## Changelog & issue resolution status

- **v1 submission (2026-12-13, PRs `#60`–`#62`):**
  - **SysRouter Console** (`#60`) replaces the Plugin Panel. It installs, validates, activates and configures plugins; its settings forms come from each plugin's settings kind (D-21). It also browses the kind registry, checks values against any kind, and registers models and runs them side by side. Every manifest string is now escaped before it reaches the page.
  - **Engines are told who spoke** (`#61`, D-24): requests carry `from: 'person' | 'creature'` where the router knows it. Requests that don't need it are unchanged.
  - **Emote n-gram v2** (`#62`, D-25): the 13-face on-device model, feature set 2 and dataset v2. The `calibrate()` fix lets a plugin capability's gate load; before it, no plugin capability could ever be gated or act.
  - Not shipped: the small on-device sentiment model planned as emote's primary engine.
- **v3 Extensibility, FaceKit Workshop & Cloudflare Deployment (2026-12-05):**
  - **Resolved `#48`** — Replaced closed primitive/arg allowlists with the two-layer Kind Registry (`src/registry.js`) and central building-block validator (`src/validator.js`), added fail-closed `L12`–`L15` enforcement, conformance tests (`test_validator.mjs`, `test_extensibility.mjs`), and 4 new mutants (72/72 caught).
  - **Deployed Emote FaceKit Workshop & SRP-1 Panel** — Adopted `ARCHITECTURE.md` v3, `SRP-1`, and `EFK-1` (Draft 13 standard set); shipped bundled `_template`, `fuzzy` (system-lane), and `emote` plugins with 3 verified `.gbface` starter kits, the real-SysRouter-wired FaceKit Workshop surface, and `srp-validate.mjs` in CI.
  - **Reconciled & Expanded Benchmarks** — Salvaged missing option-reorder shuffle results (`clef-flash`: 99.3%, `clef`: 100.0%, `llama8b-groq`: 84.7%, `llama8b-logprobs`: 88.0%) into `TABLES.md`/`RESULTS.md` and added v3 deployment benchmarks (`bench-v2.mjs` → `v2-deployment.json`).
  - **Staging Deployment Ready** — Added Cloudflare Worker `own`-lane key proxy and Cloudflare Pages staging builder (`sysrouter/deploy/`).
  - **Documented `#49`–`#52` as Upstream Proposals** — Preserved `app/` strictly as Brit's read-only mirror and recorded `#49` (policy observation channel contracts), `#50` (canonical `growbot_policy.js` source & CI parity), `#51` (typed body/actuator profiles), and `#52` (fail-closed shared agent argument schemas) in [sysrouter/integration/proposals/upstream-contracts-49-52.md](sysrouter/integration/proposals/upstream-contracts-49-52.md), deferred until after Brit's SysRouter Alpha review.
- **Phase 2 Audit & Hardening (2026-11-23, PRs `#42`–`#47`):**
  - **Resolved `#18`–`#41`** — Split v2 registry, unified resolution pipeline, enforced exposure ceilings, data-only manifests, sense ownership, extension rate/spend caps, `manifest.engines`, per-speaker state isolation, composed emote (`embed -> choice`), `kind === 'event'` agreement checks, v2 fuzzer/boot/mutant suites, and `doccheck.mjs`.

### Archived / deprecated legacy branches (nondestructive record)

Both pre-v3 branches are retained intact on GitHub for historical traceability and tagged as archived/deprecated. Do not merge them into `main`:

| Legacy branch | Archive tag | Status | Disposition |
|---|---|---|---|
| `ccr-c131f4b7-0mi4ke` (`9a5f3da`) | `archive/deprecated-ccr-phase2-audit` | **Deprecated** | Pre-fix Phase 2 audit notes; all 24 items (`#18`–`#41`) were implemented and closed in PRs `#43`–`#47`. |
| `claude/growbot-router-test-bench-e2bh8m` (`f54c159`) | `archive/deprecated-claude-v1-bench` | **Deprecated** | Divergent v1 code lineage (`wakeword.js`/`expressive.js`). Its 4 unique option-reorder shuffle `.jsonl` files were salvaged into `main`. |

## Run tests, Workshop, Panel & staging deploy

The tests use Node and require no API key or `npm install` for the no-key suite:

```bash
node sysrouter/test/run-all.mjs
node sysrouter/tools/srp-validate.mjs sysrouter/ext/emote
node sysrouter/tools/serve.mjs
```

- **Emote FaceKit Workshop:** `http://localhost:8765/sysrouter/ext/emote/surface/`
- **SysRouter Console:** `http://localhost:8765/sysrouter/panel/` (plugins, registry, models)
- **SysRouter Bench:** `http://localhost:8765/sysrouter/demo/`

To deploy the staging site and `own`-lane proxy to **Cloudflare Pages + Cloudflare Worker**, follow [sysrouter/deploy/README.md](sysrouter/deploy/README.md). To rebuild benchmarks, review [sysrouter/README.md](sysrouter/README.md).

## Build and port GrowBot

- [BUILD.md](BUILD.md): standard Pico 2 W body build.
- [BOM.md](BOM.md): tested parts and power requirements.
- [PORTING.md](PORTING.md): use the GrowBot brain with another body or run another mind through the same app safety layer.
- [firmware/README.md](firmware/README.md): chip software and installation.
- [agent-harness/README.md](agent-harness/README.md): terminal-based agent and body contract.

The hosted GrowBot app is available at [growbot.dev](https://growbot.dev). Its public build is separate from this repository's SysRouter work.

## Contributing

Keep changes focused and open an issue before a large proposal. The repository also contains a read-only [app/](app/) snapshot that is replaced from live GrowBot releases; changes belong at the live source or in a separate proposal.

See [CONTRIBUTING.md](CONTRIBUTING.md) for branch, pull-request, and contribution rules.

## License

- Code, including the SysRouter implementation and firmware: [PolyForm Noncommercial 1.0.0](LICENSE).
- Hardware and documentation: [CC BY-NC 4.0](hardware/LICENSE.md).
- Third-party benchmark data retains the licences recorded in [sysrouter/data/DATASHEET.md](sysrouter/data/DATASHEET.md).

Commercial use requires a separate licence. Commercial enquiries: info@growbot.dev

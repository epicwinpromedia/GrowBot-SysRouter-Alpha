# SysRouter — Architecture and Design Specification (v3 draft, 2026-11-24)

**Status:** accepted by B (decision log D-01 to D-23) and submitted to Brit with the v1 proposal, 2026-12-13. It refines `MISSION.md` v2 and `SPEC.md` v2. `SPEC.md` has not yet been rewritten in this document's structure. Where the two differ, the `[built]` labels in `SPEC.md` say what the code does.
**Companion standards:**
- `standards/SRP-1-PLUGINS.md`: the plugin contract and interface standard.
- `standards/EFK-1-EMOTE-FACEKIT.md`: the emote interface contract and FaceKit standard.

**What v3 changes:**
- v2 described the parts of the system.
- v3 states the principles those parts follow first, then derives from each principle the practices that give the system structure and predictability.
- v3 makes the registry two layers: a registry of **kinds of things** and a registry of **things**. v2 built only the second, which is the root cause of issues #48–#52 (§9).

---

## 0. How to read this document

Every rule carries one status label. The labels from `SPEC.md` §0 still apply:

| Label | Meaning |
|---|---|
| **[built]** | In `src/`, tested, passing |
| **[carried]** | Decided in v2 and unchanged here; the v2 section is cited |
| **[new]** | New in v3; specified, not yet in code |
| **[decision: B]** | Needs B's decision before it is final |
| **[proposal to Brit]** | Needs a change in Brit's layer, which only he can decide |
| **[deferred]** | Decided to wait for a named later version; the place for it is reserved now |

Two words are used precisely:
- **Kind**: a registered definition of a type of thing, such as "a `choice` primitive", "a speech event" or "a FaceKit".
- **Thing**: a registered instance of a kind, such as "the `fuzzy` capability", "the person's words" or "the GrowBot OLED kit".

---

## 1. What SysRouter is

SysRouter is two things that work as one:

1. **A registry with two layers.**
   - The **kind registry** holds the contracts: what each kind of thing is, what shape it has, and how a value of it is checked.
   - The **thing registry** holds the instances: every stream, engine, capability, command, trigger, plugin and content package that exists in this instance. Each is checked against its kind's contract before it is registered.
2. **A router** that lets compatible kinds meet without knowing each other in advance. A stream that produces events of kind *X* can feed any capability that accepts *X*. An engine that provides primitive *Y* can answer any capability step that asks for *Y*. Neither side names the other; both name the kind.

Through the router, access moves in two directions:

- **Upward**, to "the System": Brit's layer and his creature agent. The router publishes results his layer may read, and requests commands he chose to expose. His layer decides what happens [carried, `SPEC.md` §1, §9].
- **Downward**, to the person who owns the instance and its hardware. They see every well-formed plugin that is available, activate the ones they want, grant what each may use, and configure what actually happens on their instance [new, §6].

Developers contribute in between, as plugins. A plugin brings its own kinds and things, inside the limits the standard sets (`SRP-1`).

---

## 2. The principles

These are the tie-breakers. Every practice in §3–§8 cites the principle it comes from. A practice that cannot cite one is not part of the design.

The principles in `MISSION.md` §10 still apply: principles before practices, Rule of Least Power, the clamp is code, privilege is possession, measure before claiming, fit the codebase's conventions, thin. The principles below are added in v3 and are specific to the registry and the standards.

| # | Principle | What it means | The failure it prevents |
|---|---|---|---|
| **A1** | **Kinds before things.** | Nothing exists in the system unless its kind is registered. A thing is accepted only if it conforms to a registered kind. | Open classes implemented as closed lists of names in code (#48–#52) |
| **A2** | **Closed materials, open kinds.** | New kinds are **data** composed from a small, closed set of trusted building blocks (§4.2). Only a release of the core adds a building block. A contributor can define new kinds but can never add code to the router's own context. | Extensibility that requires running contributors' validation code in a trusted context |
| **A3** | **Contract, inventory, preference.** | Every typed thing belongs to exactly one of three layers, and each layer changes only at its own time (§3.3). A preference never changes a contract or an inventory. | The emote menu shrinking when a person turns a display off. The manifest hash changing with a preference. Constants standing in for inventory |
| **A4** | **Validate at every boundary, every time.** | A value crossing into the system is checked against its kind when it is produced and again when it is opened. Where it came from is never evidence that it conforms. | Trusting a package because a trusted tool made it. Silently passing unknown types (#52) |
| **A5** | **Unknown fails closed; uncertain fails to today.** | An unknown kind, version, field or name is refused at registration. A well-formed but uncertain decision does nothing, and the row says why. | Accepting what was not understood. Acting on what was not sure |
| **A6** | **Match, or nothing.** | A decision either names a registered member exactly or causes no behavior. There is no nearest neighbour, no fallback to a second choice, and no repair of a near-miss. | Approximate actions. Reintroducing a narrowed menu by fallback |
| **A7** | **Identity is content.** | Anything that can be blocked, gated, trusted or cached is identified by the hash of its content. Things that change independently get separate identities: a plugin and the content it loads are hashed separately. | A block list that a preference or a content swap defeats. Gates applied to a question they were not fitted on |
| **A8** | **Authority is directional.** | Three parties each hold one kind of authority (§6): **Brit** sets the ceiling of what is exposed; a **developer** controls what their plugin brings; the **person** decides what is active on their instance. No party's authority is exercised by another. | Plugins that grant themselves access. A system that decides for the person what runs on their hardware |
| **A9** | **One standard, many producers.** | The standard is the validator. Tools that produce conforming output (the FaceKit Workshop, a template, a CLI) are conveniences. The same validator code runs wherever conformance is checked. | Two definitions of "valid" that drift apart. The canonical source of a runtime being assumed rather than declared (#50) |
| **A10** | **Build for the declared inventory; reserve the offramp.** | Each standard carries a version, and a version defines exactly what it accepts. A later version can widen what is accepted without changing what an earlier one meant. A version the core does not know is refused (A5). | Building for imagined generality now. Being unable to widen later without breaking what shipped |

---

## 3. The registry

### 3.1 Two layers [new]

| Layer | Holds | Example entries | Who registers |
|---|---|---|---|
| **Kind registry** | Contracts: identity, version, shape, the building blocks that check it, and what consumes it | `sr/primitive.choice@1`, `sr/event.speech@1`, `sr/arg.number@1`, `emote/facekit@1`, `sr/plugin@1` | The core registers built-in kinds before `seal()`. A plugin may register kinds in its own namespace, as data only (§3.4) |
| **Thing registry** | Instances, each checked against its kind | the `speech` stream, the `fuzzy` capability, the `emote` plugin, the GrowBot OLED kit | Each lane registers its own things (§6) |

The thing registry is what `src/registry.js` holds today: streams, engines, capabilities, commands, triggers and installed extensions [built]. The kind registry does not exist in code. Its role is played by constants and branches: `PRIMITIVES`, `TYPES` and `ARG_TYPES` (`registry.js:9–12`), the name branches in `readPrimitive`, and the `'choice'` default in `worker-engine.js` [built, to be replaced].

### 3.2 What a kind declares [new]

```js
{
  kind: 'sr/primitive.choice@1',      // namespace/name@major. The identity
  family: 'primitive',                // which kind family (§3.5)
  input:  { ref: 'sr/question.choice@1' },   // building-block descriptions (§4.2)
  output: { ref: 'sr/answer.choice@1' },
  consumers: ['capability.step'],     // where a thing of this kind may be used
  summary: 'Pick one of the declared options, with a probability for each.'
}
```

A kind is pure data. Its checks are compositions of building blocks, so registering a kind never adds code (A2). The core checks a kind's own declaration against the kind-of-kinds, `sr/kind@1`, before registering it (A1, A4).

### 3.3 Contract, inventory and preference [new]

Every typed thing in the system sits in exactly one of these layers:

| Layer | What it is | Owned by | Changes when | Examples |
|---|---|---|---|---|
| **Contract** | A kind (§3.2) | The core, or the plugin that declared it | A release of the core or the plugin | the `choice` primitive; the FaceKit format; the speech event |
| **Inventory** | The registered things of a kind that exist in this instance | The lane that registered them | When they are loaded or registered. Fixed until reloaded | the commands Brit exposed; the emotes in the active kit; a body's actuators |
| **Preference** | What the person lets through, and how | The person | Any time | an emote turned off; a plugin deactivated; a capability in shadow; PiP placement |

**The rules that follow:**

1. A capability's **question is derived from inventory**, and only from inventory. It changes only when the inventory reloads: a kit change, or a reboot with different exposed commands. Gates are fitted to a question (§5.4).
2. A **preference acts only on triggers and behaviors**. It may stop a trigger from firing, or stop a behavior from happening. It never changes a question, an option set, an identity or a hash.
3. When a decision selects a member whose behavior the person turned off, the behavior is **suppressed and logged** (`why: "suppressed"`). Nothing else is chosen instead (A6).
4. Fuzzy commands already follows rules 1–3 for exposure: Brit's question is fixed, and an unexposed pick is logged `why: "unexposed"`, `did: 0` (`src/sysrouter.js:265`) [built]. Emote is brought to the same pattern (`EFK-1` §3).

### 3.4 Namespaces [new]

- Every kind id and thing id is namespaced: `<namespace>/<name>`.
- `sr/` is the core's. `brit/` is reserved for Brit's system lane. A plugin's namespace is its plugin name, and it may register only inside that namespace.
- The router refuses any registration outside the registrant's namespace (A5, A8).

### 3.5 Kind families [new]

A kind family is a fixed role in the router. The families are a **closed** list, because each one is a place where the router itself does work. A new family is a release of the core, never a registration (A2).

| Family | The router uses it to | Built-in kinds today |
|---|---|---|
| `primitive` | match engines to capability steps, and check each step's input and output | `noul`, `choice`, `score`, `generate`, `match`, `embed`, `query`, `sense`, `actuate` [built as names] |
| `event` | check what an event on a stream carries | `speech` (`person`, `creature`), `body.sense` (`trig`) [built as names, no payload contract] |
| `arg` | check a command's arguments | `number`, `string`, `boolean`, `enum` [built as names] |
| `content` | check a package a plugin imports (a FaceKit, a reflex set) | none built |
| `setting` | check and render a plugin's settings (`SRP-1` §7) | none built |
| `plugin` | check a plugin package | `sr/plugin@1` (`SRP-1`) [new] |

**The members of each family are open:** any member can be registered as data. That is the difference from today, where the members are closed lists of names.

### 3.6 Practices from the principles, for the registry

| Practice | From | Replaces |
|---|---|---|
| The core's built-in kinds are registered through the same call a plugin uses, before `seal()` | A1, A9 | `PRIMITIVES`, `TYPES`, `ARG_TYPES` and the name branches |
| A thing referencing an unknown kind, or an unknown major version, is refused at registration with the kind id in the reason | A5 | Silent defaults (`worker-engine.js` defaulting to `'choice'`) |
| A kind's checks are compositions of building blocks; there is no `validate` function field | A2 | Per-name validation code in `readPrimitive` |
| The registry can list itself: `port.kinds()` returns every kind with its declaration | A9 | Kinds that exist only in code |
| Existing names stay valid as compatibility aliases for the built-in kinds (`choice` → `sr/primitive.choice@1`) | A10 | — |

---

## 4. Validation

### 4.1 The central validator [new]

There is one validator. It is the only code that decides whether a value conforms to a kind. It runs:

- in the router, at registration, at install, at content import, and on every engine reply;
- in the plugin and FaceKit tools (the Workshop, `tools/srp-validate.mjs`), as the same module.

Because it is one module, "valid" has one meaning (A9). The validator takes untrusted input and a kind id. It returns either a **normalized, frozen, null-prototype copy** of the value, or a refusal with a path and a reason. Consumers use only the returned copy, never the input. This extends the single-read snapshot already built for registrations (`snapshot()`, `registry.js`, #41) [built for registrations].

### 4.2 The building blocks [new]

This closed list is the material every kind is made of (A2). The full parameter table is in `SRP-1` §5.

| Block | Checks |
|---|---|
| `bool`, `int`, `num` | type; `min`/`max`; numbers are finite |
| `str` | length cap; one format from a closed list (`id`, `key`, `semver`, `sha256`, `line`, `prose`, `https-url`); NFC; no control characters |
| `enum` | one of the listed values |
| `emoji` | one member of a registered emoji set, in canonical form (`EFK-1` §4) |
| `list` | item kind; `minItems`/`maxItems`; `unique` |
| `record` | named fields, each required or optional; **no fields beyond those declared** |
| `map` | key block, value block, `maxEntries`; prototype keys refused |
| `oneOf` | a tagged union over a field named by the kind |
| `ref` | a value of another registered kind |
| `bytes` | media type from a closed list (`image/png`, `application/json`, `text/plain`); size cap; media-specific header checks (PNG signature and dimensions) |
| `archive` | a ZIP whose entries match declared path patterns built from blocks; caps on entries, total size and expansion ratio; no traversal, links or duplicates |

**Contributors cannot supply regular expressions.** A pattern from an untrusted author can make the validator take exponential time. Patterns are built only from blocks, for example `faces/{e:emoji}/{n:int}.png`.

### 4.3 Practices from the principles, for validation

| Practice | From |
|---|---|
| Every value is checked when produced and again when opened; there is no "trusted source" bypass | A4, A9 |
| Refusals name the kind, the path and the reason; they are shown to developers, never silently dropped | A5 |
| A value is used only through the validator's normalized copy | A4 |
| A tool and the runtime import the same validator module | A9 |
| Limits are part of the kind (sizes, counts, depths), never chosen by the consumer at use | A1 |

---

## 5. The router

### 5.1 The chain [carried, `SPEC.md` §2.1, restated in kinds]

```
an EVENT (kind E) in a STREAM ─▶ a TRIGGER ─▶ a COMMAND ─▶ a CAPABILITY ─▶ a BEHAVIOR
                                                              │
                                    steps of PRIMITIVES (kind P), answered by ENGINES that provide P
```

The router matches by kind, at registration:
- a trigger may bind a stream to a capability only if the capability's first step accepts the stream's event kind;
- an engine may answer a step only if it declared that step's primitive kind;
- a step's output must be the next step's input kind;
- a behavior may publish only events of its stream's declared kind.

A chain whose kinds do not fit is refused when registered, never discovered at runtime (A1, A5).

### 5.2 The laws [carried]

Laws L1–L11 (`SPEC.md` §3) are unchanged and remain [built]. Two are restated so they read as instances of the v3 principles:
- **L1** (select, never author) is A6 applied to engines.
- **L3** (no gate, no action) is A5 applied to probabilities.

### 5.3 New laws [new]

| # | Law | From |
|---|---|---|
| L12 | **Unknown kinds fail closed.** A registration, install, import or engine reply that references an unknown kind or major version is refused with a row or a reason. | A1, A5 |
| L13 | **Preferences act on behaviors only.** No preference changes a question, an option set, an identity or a hash. A suppressed behavior writes a `suppressed` row. | A3 |
| L14 | **Every package is validated on open.** A plugin or content package is validated every time it is loaded, whatever produced it. | A4 |
| L15 | **Separate content, separate identity.** A plugin's hash covers its own files only. Content it loads has its own hash, and both can be blocked independently. | A7 |

Each new law gets a test and a mutant, on the pattern of `test/mutants.mjs` (`SRP-1` §11).

### 5.4 Gates follow the question [new, refines `SPEC.md` §14.3]

- A gate is keyed by `<engine>@<model>` **and by the hash of the question it was fitted on**.
- Today's key, route plus `engine@model` [built], becomes route plus `engine@model` plus question hash.
- While a question depends only on the code (fuzzy today, emote under `EFK-1` v1), its hash is constant, and the existing `gates.json` values migrate one-to-one, except gates fitted on a question that has since changed (the last bullet).
- When a question depends on loaded content (`EFK-1` v2), a new question has no gate. By L3 it then acts only after it is calibrated. The first-run policy for that case is [deferred] with `EFK-1` v2 (A10).
- **The hash covers the question as the engine receives it.**
  - A hosted engine receives the instructions, the options and their criteria, so its hash covers all three.
  - A trained on-device engine (the n-gram model, a trained head) reads only the option keys, so its hash covers the option keys only. Editing the wording then does not invalidate a model that never reads the wording.
  - Each engine declares which form it receives [new].
- **The current code shows why this is needed.** The emote gates in `models/gates.json` were fitted on 2026-11-17. The emote instructions were rewritten on 2026-11-22 (commit `01a5dfa`). The hosted gates now apply to a question they were not fitted on, and nothing in the code can tell. With the question hash in the key, they would have stopped acting (L3) until refitted.

### 5.5 Practices from the principles, for the router

| Practice | From |
|---|---|
| Chains are type-checked by kind at registration | A1, A5 |
| A dispatcher that reads like `_handleEvent`, with resolution separate (1D.0) | carried, `PLAN-PHASE2.md` |
| Suppressed, unexposed and refused decisions each write their own `why` | A3, A5, A6 |
| Gate keys include the question hash | A7 |

---

## 6. Lanes and the three parties

### 6.1 Lanes [carried, `SPEC.md` §8]

- The **system lane** is Brit's, registered at boot and sealed.
- The **third-party lane** is open, and it is where plugins are installed.
- Privilege is possession of the reference (L9). Neither of these changes.

### 6.2 The three parties [new framing of carried rules]

| Party | Authority | Exercised through | Upward or downward |
|---|---|---|---|
| **Brit** (the System) | The ceiling: which of his streams and commands are exposed to which audience; the block list; adopting a plugin into the system lane | `exposeTo` on his streams and commands [built]; `setBlockList` [built]; installing a plugin before `seal()` [new] | Receives upward: published streams, requests |
| **A developer** | What their plugin brings: its kinds, engines, capabilities, commands, triggers, surface and content types, within the standard | The plugin package (`SRP-1`) | — |
| **The person** | What is active on their instance: activation, permissions within Brit's ceiling, settings, preferences | The plugin panel (`SRP-1` §8) and their stored settings | Receives downward: the list of available plugins, and control over each |

### 6.3 Adoption: from the open lane into the system lane [new]

A plugin uses the same package in either lane. Brit adopts a third-party plugin by installing its package in the system lane before `seal()`. Nothing about the plugin changes except the lane, which comes from who installed it (L9).

That is the path from the open lane into his curated menu, and it is his decision alone.

**Where fuzzy commands sits** [decision: B]:
- Extensions can never reach reserved stop commands (L8; `registry.js:276`, `:300`) [built].
- Fuzzy's main value is requesting stops Brit's readers missed.
- So fuzzy is packaged as a plugin and installed in the system lane as the officially sanctioned reference.
- Whether Brit's exposure may ever open a reserved command to the third-party lane is his decision [proposal to Brit]. This document does not change L8.

### 6.4 Practices from the principles, for lanes and parties

| Practice | From |
|---|---|
| Every plugin installs inactive; the person activates it | A8 |
| Permissions requested ⊆ what Brit exposed; granted ⊆ requested | A8 |
| The person sees every well-formed plugin, and every refused one with its reason | A5, A8 |
| One package format in both lanes; the lane comes from who installs | A9, L9 |

---

## 7. Plugins [new; contract in `SRP-1`]

A plugin is a self-contained package with a manifest. It is validated by the central validator, listed for the person, and runs only when they activate it. The details are in `SRP-1`. The architecture fixes these points:

1. **Data and code are separated.**
   - The manifest and every content package are data.
   - A plugin's compute runs in dedicated Workers [carried, `SPEC.md` §8.4].
   - A plugin's interface runs in a sandboxed frame with an opaque origin [new, `SRP-1` §6].
   - Neither shares the page's scope.
2. **There is a minimum interface for every plugin.** The host, not the plugin, renders an entry for each plugin: what it is, its hash, its state, an on/off switch, its permissions, and a settings form generated from its declared settings kind. A plugin without a surface is still fully controllable (A8).
3. **A plugin can add kinds within its own namespace.** This covers its content types and its event types. Content a plugin imports is validated by the central validator against the plugin's declared content kind, never by the plugin's own code (A2, A4). That is how a plugin with its own expansion packs (emote with FaceKits) stays safe: it tells the router what to expect, and the router checks.
4. **Identity is the package hash.** The hash is SHA-256 over the canonical manifest and the sorted digests of every file in the package (L15).
   - Today the hash covers the manifest only (`registry.js:414`). Worker code is safe under that because it travels inline as `worker.source`.
   - In the package format, code is a file, so the files must be in the hash.

---

## 8. Implementation conventions

| Convention | Status |
|---|---|
| Browser ES modules, zero dependencies in the shipped path, no build step | [carried, R-COMPAT-1] |
| Static type checking: plain `.js` with JSDoc types and `// @ts-check`, checked by `tsc --noEmit` in CI. No TypeScript source, no build. Plugin authors get generated `.d.ts` files for the port and the kinds. | [decision: B] (recommended over TypeScript source; reasons in the conversation of 2026-11-24) |
| Runtime validation by the central validator is the safety mechanism. Static types are a development aid. | [new] |
| No edits to `app/`; everything in Brit's page is a proposal | [carried, R-COMPAT-3] |

---

## 9. What v3 resolves

### 9.1 The cause behind #48–#52

**The common cause:**
- names of kinds were declared in data;
- the meaning of each name lived in scattered branches in code;
- each consumer handled the names it knew, and refused or silently passed the rest.

A1, A2 and A4 remove that cause. Every kind is registered once, built from the closed blocks, and checked by the one validator.

| Issue | What it reported | Resolved by | Where the work is |
|---|---|---|---|
| #48 | SysRouter's primitives, argument types, query fields and event types are closed name lists with separate partial validators | §3, §4: kind registry, building blocks, one validator | This repository, in the refactor pass |
| #49 | Policy observation channels are a closed `KNOWN` set (`app/growbot_runner.js:209`) | Channel descriptors as kinds in a host-owned registry | `app/`: [proposal to Brit] |
| #50 | Two byte-identical runner copies with no canonical source (`app/growbot_policy.js`, `policy/growbot_policy.js`) | A7, A9: one canonical source identified by hash, distribution copies checked against it in CI | `app/`, `policy/`: [proposal to Brit] |
| #51 | Bodies described as data but executed as fixed left/right channels (`L_PORT, R_PORT = 1, 3`, `firmware/relay_chip.py:58`) | Actuator and body profiles as kinds, with trusted adapters | `app/`, firmware: [proposal to Brit] |
| #52 | Agent argument validators accept unknown schema types (`app/v3/agent_kernel.js` `validateParam`) | The `arg` family and the shared building blocks | `app/`, `agent-harness/`: [proposal to Brit] |

How #49–#52 are handled is [decision: B]. They sit in Brit's code, which this repository does not edit. This document's reading is that the same kind registry is built and demonstrated here, then offered for his layer as a proposal.

### 9.2 Emote and fuzzy

| Was | Becomes |
|---|---|
| Emote registered in `boot.js` with six fixed labels, in the system lane | The `emote` reference plugin, installed through the plugin path, whose options are the standard set defined by `EFK-1` |
| Turning an emote off changes the menu (workbench) | Suppressed and logged (L13) |
| Option names must match `KEY` (ASCII) | Emoji are a building block. The machine form is a derived ASCII id, so `KEY` continues to hold (`EFK-1` §4) |
| Fuzzy's eight commands fixed in `fuzzy.js` | Inventory: the commands Brit exposes at boot. The question is derived from them. Packaged as a plugin and installed in the system lane [decision: B] |

### 9.3 Decisions this document records

| Decision | Recorded in |
|---|---|
| A disabled emote's decision is suppressed and logged, never replaced by a second choice | A6, L13, `EFK-1` §3 |
| A plugin and its content (kits) are hashed separately | A7, L15 |
| The emote standard ships for one fixed standard set. The place for kits with other sets is reserved for a later version | A10, `EFK-1` §2, §11 |

---

## 10. What carries forward from v2 unchanged

These sections of `SPEC.md` v2 remain as they are, and the rewrite keeps them:
- §1 the boundary;
- §3 laws L1–L11;
- §5.3 reliability limits;
- §6.2–§6.3 stream rules and chaining;
- §7.1 policies and modes;
- §8.4–§8.5 isolation and attachments;
- §9 the interface to Brit's layer, including the creature's door and the block list;
- §10 the journal row (adding `suppressed`);
- §11 flags;
- §12 keys;
- §14 decisions.

`MISSION.md` changes in one place only: §1 and §7 gain the sentence that the registry has two layers, kinds and things, and that the router lets compatible kinds meet.

---

## 11. Open decisions

| # | Decision | Status / Owner |
|---|---|---|
| O1 | Which emoji form the v1 standard set (`EFK-1` §2) | **Decided (B, 2026-12-05):** Draft 13 (baseline `😐` + 12 emotions/beats) |
| O2 | Fuzzy installed as a system-lane plugin (§6.3) | **Decided (B, 2026-12-05):** Yes — packaged as system-lane `srp/1` plugin installed before `seal()` (preserves L8) |
| O3 | #49–#52 built here and offered to Brit as proposals (§9.1) | **Decided (B, 2026-12-05):** Resolve #48 in `sysrouter/` now; keep `app/` read-only; document #49–#52 as separate upstream proposals |
| O4 | Static type-checking convention (§8) | **Decided (B, 2026-12-05):** Plain `.js` without `tsc --noEmit` in CI (keep zero dev-dependency CI) |
| O5 | First-run gate policy for questions that depend on loaded content | [deferred] to `EFK-1` v2 |
| O6 | Where the plugin panel is shown: the SysRouter panel page, and, if Brit chooses, his own app (`SRP-1` §8) | **Decided (B, 2026-12-05):** `sysrouter/panel/` on Cloudflare Pages (+ Cloudflare Worker `own`-lane proxy); optional in-app panel remains [proposal to Brit] |
| O7 | Whether Brit's exposure may open reserved commands to the third-party lane | Brit |

---

## 12. The single refactor pass, in order

This is the order of the work, not the roadmap; the one-page roadmap follows B's review of these three documents.

1. **The validator and the building blocks** (§4), with conformance fixtures.
2. **The kind registry** (§3), with the core's built-in kinds registered through it. Today's names stay as aliases, and the whole existing suite passes unchanged.
3. **Remove** the name lists and branches that the registry replaces (#48), each removal covered by a mutant.
4. **Gate keys** gain the question hash (§5.4), migrating `gates.json`.
5. **The plugin package format, loader, lifecycle and panel** (`SRP-1`).
6. **Fuzzy as a system-lane plugin; emote as the reference plugin with FaceKits** (`EFK-1`).
7. **Documents:** `SPEC.md` v3, `REQUIREMENTS.md`, `THREAT-MODEL.md` and the doc-count checks.

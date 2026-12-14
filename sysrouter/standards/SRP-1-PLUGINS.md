# SRP-1 — SysRouter Plugin Contract and Interface Standard (draft, 2026-11-24)

**Status:** `srp/1`, accepted by B and submitted to Brit with the v1 proposal, 2026-12-13. The validator (`src/validator.js`, V1–V11) enforces it, and the three bundled plugins conform to it (`tools/srp-validate.mjs`, CI). Status labels as in `ARCHITECTURE.md` §0.
**Standard id:** `srp/1`. A manifest declares `"standard": "srp/1"`; the core refuses any other value it does not know (A5).
**Depends on:** `ARCHITECTURE.md` v3, particularly §3 (the two-layer registry) and §4 (the central validator and building blocks).

The words **must**, **must not** and **may** are requirements. A plugin that fails a **must** is refused.

---

## 1. Scope

This standard defines:
- what a SysRouter plugin is;
- how it is packaged and identified;
- how the central validator checks it;
- what states it moves through;
- where its code runs;
- what interface every plugin gets;
- how a plugin declares content its users can import, so the router can check that content on the plugin's behalf.

It applies to both lanes. A plugin Brit adopts into the system lane uses the same package (`ARCHITECTURE.md` §6.3).

It does not change the laws L1–L11 or the boundary with Brit's layer. A plugin reaches his layer only by requesting commands he exposed (L6), and never reaches his stop commands (L8).

## 2. Terms

| Term | Meaning |
|---|---|
| **Plugin** | A package of kinds and things, with one manifest and one identity (§4) |
| **Package** | A ZIP archive with the extension `.srp`, or a folder with the same layout under `sysrouter/ext/<name>/`. The validator treats both identically. |
| **Manifest** | `plugin.json`, a value of kind `sr/plugin@1` (§3.2) |
| **Engine file** | A JavaScript module that runs in a dedicated Worker and answers primitives |
| **Surface** | The plugin's own interface: one self-contained HTML file that runs in a sandboxed frame (§6.2). Optional |
| **Content kind** | A kind the plugin declares for packages its users import, such as a FaceKit (§5.3) |
| **Content** | A package of a content kind, either bundled with the plugin or imported by the person |
| **Panel** | The interface the host renders for every plugin, whether or not the plugin has a surface (§8) |
| **Grant** | What the person allowed an active plugin to use, within what Brit exposed |

## 3. The package

### 3.1 Layout [new]

```
plugin.json                 must. The manifest
engines/<name>.js           may. One Worker module per engine
surface/index.html          may. The surface, a single self-contained file
content/<kind>/<file>       may. Bundled content, each validated against its content kind
README.md, LICENSE          may. Plain text or Markdown, shown in the panel
```

**Container rules** (checked by the `archive` building block, `ARCHITECTURE.md` §4.2):

| Rule | Value |
|---|---|
| Paths | ASCII; lowercase `a-z`, `0-9`, `-`, `_`, `.`, `/`; no `..`, no leading `/`, no empty segments; depth ≤ 4 |
| Allowed files | only the paths above. `engines/*.js`, `surface/index.html`, `content/**` as each content kind allows, `README.md`, `LICENSE`. Any other file refuses the package |
| ZIP methods | store or deflate only. No encryption, no symbolic links, no duplicate names |
| Entries | ≤ 2,048 |
| Total uncompressed size | ≤ 64 MiB |
| Expansion ratio | uncompressed size ≤ 100 × compressed size, per entry |
| Stowaways | every file is referenced by the manifest, except `README.md` and `LICENSE` |

These caps are first values, set so the emote plugin with three bundled kits fits with room to spare. They are [to be measured] against real packages before `srp/1` is final.

### 3.2 The manifest, `sr/plugin@1` [new]

```json
{
  "standard": "srp/1",
  "name": "emote",
  "version": "0.3.0",
  "title": "Emote",
  "summary": "Shows the creature's feeling on a face, in parallel with the dialogue.",
  "author": "B.L. Harris, EPIC WIN Pro Media",
  "license": "PolyForm-Noncommercial-1.0.0",
  "core": "3",

  "kinds":        [ { "kind": "emote/pick@1", "family": "event", "data": { "record": { "...": "..." } } } ],
  "streams":      [ { "id": "emote/face", "event": "emote/pick@1" } ],
  "engines":      [ { "id": "emote/sentiment", "file": "engines/sentiment.js",
                      "provides": ["sr/primitive.choice@1"], "network": [] } ],
  "capabilities": [ { "id": "emote/read", "steps": [ { "primitive": "sr/primitive.choice@1",
                      "engines": ["emote/sentiment"], "question": { "from": "inventory" } } ],
                      "behavior": { "publish": "emote/face" } } ],
  "commands":     [ { "id": "emote/read.run", "capability": "emote/read" } ],
  "triggers":     [ { "id": "emote/on-speech", "on": { "stream": "sr/speech" },
                      "command": "emote/read.run", "mode": "shadow" } ],
  "settings":     { "kind": "emote/settings@1" },
  "surface":      { "file": "surface/index.html", "sandbox": ["popups"] },
  "content":      [ { "kind": "emote/facekit@1", "import": true,
                      "bundled": [ { "file": "content/facekit/growbot-oled.gbface", "hash": "…" } ] } ],
  "permissions":  { "streams": ["sr/speech"], "commands": [], "engines": [],
                    "perMin": 20, "maxUsd": 0, "storageMiB": 32 }
}
```

| Field | Rules |
|---|---|
| `standard` | must be `srp/1` |
| `name` | `id` format; becomes the plugin's namespace (`ARCHITECTURE.md` §3.4). Must not be `sr` or `brit` |
| `version` | semver |
| `title`, `summary`, `author` | `line`, ≤ 60, 140 and 80 characters |
| `license` | an SPDX id from a closed list kept with the validator |
| `core` | the major version(s) of the core it was built for. An unknown major refuses the package |
| `kinds` | kind declarations, each in the plugin's namespace, in the families `primitive`, `event`, `arg`, `content` or `setting` (`ARCHITECTURE.md` §3.5). The families `plugin` and `kind` are the core's |
| `streams`, `capabilities`, `commands`, `triggers` | the v2 registration shapes (`SPEC.md` §6–§7) [built], with kind ids in place of bare names and ids in the plugin's namespace |
| `engines` | each names its file, the primitive kinds it provides, the model id it reports, and the network hosts it contacts (§6.1). `exact` and `inFunnel` are refused, as today (`sysrouter.js:125`) [built] |
| `settings` | optional; names a `setting` kind (§7) |
| `surface` | optional; the file, and sandbox tokens from a closed list (§6.2) |
| `content` | optional; content kinds the plugin uses, whether the person may import more (`import`), and bundled packages, each with its content hash |
| `permissions` | what the plugin requests. Granted ≤ requested ≤ exposed (§9) |

**What a manifest cannot contain:**
- functions or code of any kind (the manifest is data, `assertJsonData`, `registry.js`) [built];
- reserved commands (`registry.js:276`) [built];
- ids outside its namespace, other than references to kinds and things it is permitted to use.

## 4. Identity

- **The package hash** is SHA-256 over the canonical JSON of:
  ```json
  { "manifest": <plugin.json>, "files": [ [path, sha256(bytes)], … sorted by path ] }
  ```
  - Every file except those under `content/` is included.
  - Canonical JSON is `canonJson` (`registry.js`) [built]: keys sorted at every depth, no whitespace.
- **Bundled content** has its own content hash, defined by its content kind (for FaceKits, `EFK-1` §6.4). Each bundled content hash is written in the manifest. So a release commits to exactly the content it ships, while each kit stays independently identifiable and blockable (L15).
- **Imported content** never changes the plugin's hash (A7).
- **The block list** extends from `{ names, hashes }` [built] to `{ names, plugins, content }`:
  - `plugins` holds package hashes; `content` holds content hashes.
  - The loader refuses, and deactivates, anything on it [carried, `SPEC.md` §9.5].

Today `install()` hashes the manifest alone (`registry.js:414`). That is sound only while engine code travels inside the manifest as `worker.source` [built]. In `srp/1` code is a file, so the file digests must be in the hash.

## 5. Validation

### 5.1 The stages [new]

The central validator (`ARCHITECTURE.md` §4.1) checks a package in this order. It runs every stage it can and reports every reason, so a developer sees all problems at once. Any failure refuses the package.

| Stage | Checks | Failure |
|---|---|---|
| V1 Container | §3.1 rules | `rejected` |
| V2 Manifest | `plugin.json` against `sr/plugin@1`; no fields beyond those declared | `rejected` |
| V3 Versions | `standard` and `core` are known majors | `rejected` |
| V4 Namespace | every declared id is inside the plugin's namespace | `rejected` |
| V5 Kinds | each declared kind against `sr/kind@1`, built only from building blocks | `rejected` |
| V6 References | every referenced kind and thing resolves. Chains type-check by kind (`ARCHITECTURE.md` §5.1) | `rejected` |
| V7 Files | every referenced file exists and has the role its directory allows; no stowaways | `rejected` |
| V8 Lane rules | no reserved commands, no `exact` or `inFunnel` engines, no functions | `rejected` |
| V9 Bundled content | each bundled package against its content kind, and its hash against the manifest | `rejected` |
| V10 Block list | name, package hash, bundled content hashes | `blocked` |
| V11 Ceiling | everything requested is something Brit exposed on this instance | `unavailable`, with what is missing |

V1–V9 decide whether the package is **well-formed**. V10 and V11 decide whether a well-formed package **can run here**.

A package refused at V1–V9 is listed in the panel as rejected, with every reason (A5, A8). It is never offered for activation.

### 5.2 The building blocks [new]

This is the closed list from `ARCHITECTURE.md` §4.2, with parameters. Every kind a plugin declares is built only from these.

| Block | Parameters | Normalized value |
|---|---|---|
| `bool` | — | `true` or `false` |
| `int` | `min`, `max` (required) | integer |
| `num` | `min`, `max` (required) | finite number |
| `str` | `format`: `id` \| `key` \| `semver` \| `sha256` \| `line` \| `prose` \| `https-url`; `maxLen` (required, ≤ 4,000) | NFC string; `line` has no line breaks; no control characters except `\n` in `prose` |
| `enum` | `values`: 1–64 `key` strings | the value |
| `emoji` | `set`: a registered emoji set id (`EFK-1` §4) | the canonical machine id; the glyph is derived from it |
| `list` | `of`, `minItems`, `maxItems` (required, ≤ 1,024), `unique` | frozen array |
| `record` | `fields`: `{ name: { type, required?, default? } }` | frozen null-prototype object; undeclared fields refuse |
| `map` | `key` (`str` `key`/`id`, or `emoji`), `value`, `maxEntries` (required, ≤ 1,024) | frozen null-prototype object; `__proto__`, `constructor`, `prototype` refuse |
| `oneOf` | `tag` (field name), `variants`: `{ tagValue: record }` | the matched variant |
| `ref` | `kind` | the value as that kind normalizes it |
| `bytes` | `media`: `image/png` \| `application/json` \| `text/plain`; `maxBytes` (required); for `image/png`: `width`, `height` (exact or `{min,max}`) | the bytes. PNG: signature, `IHDR` and dimensions checked, and the image must decode in the validator's Worker |
| `archive` | `entries`: `[{ path, type, min?, max? }]`; `maxEntries`, `maxBytes`, `maxRatio` | a map from path to normalized value |

**Paths in `archive` are patterns built from blocks**, never regular expressions:
- literal segments and typed placeholders, such as `faces/{e:emoji}/{n:int}.png`;
- placeholders are named, so a kind can require relations between them, such as "every `e` in `faces/` is a key in `kit.json` entries".

The relations a kind may require are a closed list:
- `same-set(a, b)`: the set of values bound to `a` equals the set of values of `b`;
- `contiguous(n)`: the values of `n` within each group are 1..k with no gaps;
- `count(a, min, max)`: how many values `a` takes.

**Global limits**, regardless of parameters: nesting depth ≤ 10 [built, `snapshot()`]; strings NFC; numbers finite; prototype keys refuse everywhere [built].

### 5.3 Content kinds: how a plugin tells the router what to expect [new]

A plugin whose users import their own packages, such as emote with FaceKits, declares a **content kind**. The router, not the plugin, validates each imported package against it:

1. The person chooses a file in the plugin's surface or the panel.
2. The bytes go to the host (`content.import`, §6.3), never parsed by the plugin.
3. The central validator checks them against the declared content kind (A4).
4. On success, the host stores the normalized value, addressed by its content hash, and gives the plugin a frozen copy. On failure, the person sees the reasons.
5. The block list is checked against the content hash (V10) at import and on every load (L14).

A content kind is data built from the building blocks, so the plugin adds no validation code to the router (A2). If a check cannot be expressed in the blocks, the content kind cannot require it. Such a need is a request for a new building block, which only a release of the core can add.

## 6. Where a plugin's code runs

### 6.1 Engines: dedicated Workers [carried, `SPEC.md` §8.4; message protocol `src/worker-engine.js`]

- One dedicated module Worker per engine, created from the engine file.
- **Messages:**
  - page → worker: `{ id, primitive, input }`, where `primitive` is a kind id;
  - worker → page: `{ id, ok: true, output, model, usd? }` or `{ id, ok: false, error }`;
  - abort: `{ id, abort: true }`.
- Every `output` is validated against the primitive's output kind; a failure is `bad_answer` [built for the decision kinds].
- The engine's declared `network` hosts are shown to the person before activation.
- **Residual:** a Worker created by the page follows the page's network policy, so the browser cannot confine one engine's network access to its declared hosts. The declaration is a disclosure the person sees, not an enforced limit.
  - Whether a Worker started from inside the plugin's own sandboxed frame (§6.2) inherits that frame's policy in the target browsers is [to be verified]. If it does, engines move there and the limit becomes enforced.
  - Until then, this stays a stated residual (`THREAT-MODEL.md` T9, T21 below).

### 6.2 Surfaces: sandboxed frames [new]

- **How it is loaded:** the surface is one self-contained HTML file, loaded as the `srcdoc` of an `<iframe sandbox="allow-scripts">`.
  - Without `allow-same-origin`, it runs with an opaque origin.
  - It has no access to the page, its storage, its cookies or Brit's code.
- **Network policy:** the host adds a Content-Security-Policy meta element at the top of the document before loading it: `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src <declared hosts>`. Script in a document cannot relax a policy that is already applied, so the surface's network access is limited to its declared hosts.
- **Sandbox tokens** a manifest may request: a closed list. In `srp/1` it has one entry, `popups` (`allow-popups`, without `allow-popups-to-escape-sandbox`), so a window the surface opens inherits the sandbox. Emote uses it for the pop-out display (`EFK-1` §7.2). Each token is shown to the person as a permission.
- **Assets** (images, kits) reach the surface as data through the port (§6.3), not as separate files.
- **To verify:** the behaviour of the target browsers for opaque-origin frames, `srcdoc` with a CSP meta element, popups inheriting the sandbox, and canvas rendering in such a frame is [to be verified] on Chrome Android and Safari iOS. The conformance kit records the results (§11).

### 6.3 The surface port [new]

The host transfers one `MessagePort` to the surface at load. It is the surface's only way in or out, and it offers exactly:

| Call | Does | Limited by |
|---|---|---|
| `state()` | active or inactive; the plugin's own version and hash | — |
| `watch(stream)`, `read(stream)` | events of the stream, validated against its event kind | the grant |
| `request(command, args)` | requests a command (L6) | the grant, rate cap, exposure |
| `settings.get()`, `settings.set(value)` | the plugin's settings | the settings kind (§7) |
| `content.list(kind)`, `content.get(hash)`, `content.import(kind, bytes)`, `content.remove(hash)` | the plugin's content | the content kind, `storageMiB` |
| `log(level, message)` | development diagnostics, to the console only, never the journal | 600 characters |

Every message in either direction is validated against a kind. Unknown calls are refused (L12).

## 7. Settings [new]

- A plugin may declare one `setting` kind: a `record` whose fields carry a `label` (`line`, ≤ 60) and a `default`.
- The host stores the settings under `sysrouter.ext.<name>.settings` and validates them on every read and write. On a read, a stored value that no longer conforms is replaced by the defaults and logged.
- The cap is 64 KiB.
- Larger content lives in the content store, IndexedDB addressed by content hash, within `storageMiB`.
- The host renders a form from the settings kind:

  | Block | Rendered as |
  |---|---|
  | `bool` | switch |
  | `enum` | choice list |
  | `int`/`num` | slider with its `min`/`max` |
  | `str` `line` | text field |
  | `map` of `emoji` → `bool` | a grid of labelled switches |

- A plugin's own surface may show a richer interface for the same settings. Both write through the same validated store.

**Preferences are settings** (`ARCHITECTURE.md` §3.3). The standard rule therefore applies to every plugin: a setting may stop a trigger or a behavior; it must not change a question, an option set or an identity (L13).

## 8. The panel: the interface every plugin has [new]

The host renders one entry per plugin. The plugin cannot remove or restyle it. This is how a plugin with no surface is still controllable (A8).

| Element | Content |
|---|---|
| Header | title, version, author, lane, the first 12 hex characters of the package hash |
| State | `available`, `active`, `unavailable` (with what is missing), `blocked`, `rejected` (with every reason) |
| Switch | on/off. Off means deactivated (§10) |
| Permissions | what is requested, and what is granted, in plain words generated from each kind's `summary`, including declared network hosts and sandbox tokens |
| Settings | the generated form (§7) |
| Open | if the plugin has a surface |
| Content | for each content kind: the list of packages with their hashes; import; remove |
| Remove | deletes the plugin, its settings and its content |

**Where the panel is shown** [decision: B, then Brit]:
- [new] On the SysRouter panel page, `sysrouter/panel/`, served from the same origin as the app so both read the same stored state.
- [proposal to Brit] Through `port.plugins()`, so Brit can render the same entries inside his app if he chooses.

**Residual:** activating a plugin is the person's act. A port call that activates can also be made by any script in the page, the same trust scope as T6 (`THREAT-MODEL.md`).

## 9. Permissions [extends `SPEC.md` §8.3, built]

The rule stays: **granted ≤ requested ≤ exposed**.
- Brit sets what is exposed.
- The plugin requests.
- The person grants.

| Permission | Means | Ceiling set by |
|---|---|---|
| `streams` | streams it may read | Brit's `exposeTo` on his streams [built] |
| `commands` | his exposed commands it may request | Brit's `exposeTo` on his commands [built] |
| `engines` | engines outside the plugin it may call | the engine's owner |
| `perMin`, `maxUsd` | rate and spend caps [built] | core defaults |
| `storageMiB` | content store quota | core default (32) |
| `network` (per engine and surface) | hosts it contacts | disclosure (§6.1); enforced for surfaces (§6.2) |
| `sandbox` | surface sandbox tokens | the closed list (§6.2) |

The panel shows each permission in plain words before activation. On an upgrade:
- if the new version requests nothing beyond the current grant, it stays active;
- otherwise it becomes `available` until the person grants again.

## 10. Lifecycle [new]

```
discovered ─▶ validated ─┬─▶ rejected            (V1–V9 failed; reasons shown)
                         ├─▶ blocked             (V10)
                         ├─▶ unavailable         (V11; what is missing shown)
                         └─▶ available ─▶ active ─▶ deactivated ─▶ active …
                                           │                        │
                                           └──────────▶ removed ◀───┘
```

| Transition | What happens |
|---|---|
| **Discover** | From the bundled index, `sysrouter/ext/index.json` (its own kind), or a package file the person opens. A catalog of community plugins is [deferred]; when it exists, it is one more source, and every package from it passes the same validator (A4). |
| **Validate** | §5. Repeated on every page load for every installed plugin (L14). |
| **Activate** | Only by the person, from the panel. The host records `{ name, hash, grant }`; registers the plugin's kinds and things in the third-party lane, inside the grant; and starts its Workers. Every new trigger starts in `shadow` unless the person sets it `live` (L2). |
| **Run** | Through the router like any registration. Every decision is a journal row with the plugin's name [built]. |
| **Deactivate** | Unregisters its triggers, commands, capabilities and streams; terminates its Workers; unloads its surface. Settings and content are kept. |
| **Reload** | If the package's hash differs from the recorded hash, the plugin comes back `available`, not active. |
| **Remove** | Deactivates, then deletes the package record, settings and content. |

**System-lane plugins** follow the same lifecycle, except that Brit's boot code activates them before `seal()` [new]. The person can switch a system-lane plugin to shadow or off with the existing flags (`SPEC.md` §11) [carried], and cannot remove it.

## 11. Conformance [new]

- **One validator, two entry points:**
  - the runtime imports `src/validator.js`;
  - developers run `node tools/srp-validate.mjs <package-or-folder>`, which imports the same module and prints the state and every reason (A9).
- **Fixtures** live in `standards/conformance/srp-1/`:
  - each refusal reason has at least one invalid fixture;
  - each building block has valid and invalid cases, including prototype keys, non-NFC strings, oversize and over-deep values, traversal paths, ZIP bombs and duplicate entries;
  - CI runs them all.
- **The template**, `ext/_template/`, is the smallest useful valid plugin:
  - one engine answering a `noul`;
  - one capability, one command and one trigger in `shadow`;
  - one `bool` setting;
  - no surface.

  It validates as `available`, and the panel gives it an on/off switch and a settings form with no code from the plugin.
- **Laws L12–L15** (`ARCHITECTURE.md` §5.3) each get a test and a mutant in `test/mutants.mjs`. Examples:
  - "a package with an unreferenced file installs";
  - "an imported kit changes the plugin hash";
  - "a disabled emote changes the question";
  - "a surface reads `localStorage`".

## 12. Additions to the threat model

| # | Threat | What stops it | What remains |
|---|---|---|---|
| T18 | **A hostile package.** A ZIP bomb, path traversal, duplicate entries or a file in an unexpected place. | V1 caps and path grammar; stowaway check | — |
| T19 | **A surface escapes its frame.** It reads the page, its storage or Brit's code. | Opaque-origin sandbox; the port as the only channel; CSP for network | Browser bugs. Verified per target browser (§6.2) |
| T20 | **Content as model input.** Text in an imported package becomes criteria a model reads. | Content is data and passes through the validator; an engine can only select a declared option (L1); `EFK-1` v1 takes criteria from the standard, not from kits | Under `EFK-1` v2, a kit's descriptions shape its own question. Bounded by L1 and the 300-character criteria cap [built] |
| T21 | **An engine sends data to undeclared hosts.** | Declared hosts shown to the person | Not enforced for Workers created by the page (§6.1). Grant streams only to plugins you trust |
| T22 | **A content package spreads after it is found to be a problem.** | Block list by content hash (§4), checked at import and on every load | A changed package gets a new hash. Curation, not a boundary [carried, `SPEC.md` §9.5] |

## 13. Compatibility with what is built

| Today [built] | Under `srp/1` |
|---|---|
| `port.install(manifest, permissions)` | Kept for one release as the path for a manifest without files. The loader calls the same registration code after validation and the person's grant. |
| Ids matching `ID = /^[a-z][a-z0-9_.-]{0,39}$/` | Namespaced ids `<ns>/<name>`. Built-in ids keep their bare names as aliases (`speech` = `sr/speech`). |
| `grants`, `actions`, `providers` | Accepted aliases, as today [built] |
| Manifest hash (`registry.js:414`) | Package hash (§4) |
| `{ names, hashes }` block list | `{ names, plugins, content }`; `hashes` accepted as `plugins` |

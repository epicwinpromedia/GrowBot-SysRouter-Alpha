# EFK-1 — Emote Interface Contract and FaceKit Standard (draft, 2026-11-24)

**Status:** `efk/1`, accepted by B and submitted to Brit with the v1 proposal, 2026-12-13. The emote plugin and its three bundled FaceKits conform to it. Status labels as in `ARCHITECTURE.md` §0.
**Standard ids:**
- the emote plugin conforms to `srp/1` (`SRP-1-PLUGINS.md`);
- a FaceKit declares `"standard": "efk/1"`;
- the content kind that checks a FaceKit is `emote/facekit@1`.

**Pilot:** `growbot_emote_extension_workbench-v1.html`, the pre-alpha demo. It shows how emote and the Workshop should behave. This standard keeps that behavior and specifies the contracts underneath it. §10 lists what changes between the demo and the implementation.

---

## 1. Scope

This standard has three parts:

1. **The emote interface contract** (§3): what the emote plugin reads, what question it asks, what it does with the answer, and what it publishes.
2. **The FaceKit standard** (§4–§6): the identity of each emote, the package format, `kit.json`, and how a kit is validated and identified.
3. **The FaceKit Workshop** (§9): the tool that produces conforming kits. It is a producer of the standard, not its definition (A9).

**The scope of version 1** (A10):
- `efk/1` defines **one fixed standard set** of emotes (§2). Every valid `efk/1` kit contains exactly that set.
- The question emote asks is therefore the same for every valid kit, so one fitted gate per engine serves every kit.
- Kits with other sets are `efk/2`. What `efk/2` needs is built into `efk/1` now (§11), so widening the set later needs no change to what `efk/1` meant.

## 2. The standard set (`efk/1`) [decision: B, `ARCHITECTURE.md` O1]

**Draft set:** the vocabulary of the pilot workbench, one baseline plus twelve.
- The `id` is the machine form defined in §4.
- The `criteria` text is owned by this standard, not by any kit.
- `category` affects only how the Workshop groups the slots.

| Glyph | `id` | Name | Category | Criteria (the option text the engine reads) |
|---|---|---|---|---|
| 😐 | `1f610` | idle | baseline | An ordinary, neutral remark or a practical statement with no strong feeling. Shows nothing new. |
| 😊 | `1f60a` | happy | emotion | Joy, praise, warmth, celebration or good news. |
| 😢 | `1f622` | sad | emotion | Sorrow, disappointment, loss, loneliness or an apology. |
| 😨 | `1f628` | scared | emotion | Startled, threatened or alarmed; being insulted or shouted at angrily; fear. |
| 🚨 | `1f6a8` | alert | emotion | An urgent warning, a physical danger such as an edge, a drop or heat, or a sudden call for attention. |
| 🤔 | `1f914` | curious | emotion | Wondering or puzzling, a mystery, exploring, or an intriguing question. |
| 😠 | `1f620` | grumpy | emotion | Frustration, annoyance, stubbornness or a grumpy refusal. |
| 😍 | `1f60d` | love | emotion | Adoration or affection, or calling the creature cute or precious. |
| 😉 | `1f609` | wink | beat | A playful wink, a cheeky remark, teasing, or "just kidding". |
| 😗 | `1f617` | whistle | beat | Whistling, a playful tune, humming, or a breezy, cruising mood. |
| 😮‍💨 | `1f62e-200d-1f4a8` | sigh | beat | A relieved exhale ("phew"), or being tired, exhausted or sleepy. |
| 🫨 | `1fae8` | shake | beat | An excited jitter, a hyper buzz, or a startled shiver ("whoa", "brrr", "yikes"). |
| 🤩 | `1f929` | sparkle | beat | Awe, amazement, "wow", or a mind-blown moment. |

The criteria above are edited from the criteria table in the Emote Sentiment Model Evaluation & Benchmark Brief (§2.1) and are speaker-neutral, because emote reads both speakers.

**The instructions** are the text in `src/emote.js` `EMOTE.question.instructions`, B's revision of 2026-11-22, with the misspelling "iteracts" corrected [B to confirm].

**What each choice costs:**

| | Draft set (13) | The six already built: 😐 calm, 😊, 😢, 😨, 🚨, 🤔 |
|---|---|---|
| Hosted engines (Jev, Clef) | Answer at once, because the options travel in the request. They need gates fitted on a 13-option labeled set before they act (L3). | The gates in `models/gates.json` were fitted on 2026-11-17. The instructions changed on 2026-11-22 (commit `01a5dfa`), so these gates belong to a question that no longer exists and must be refitted (`ARCHITECTURE.md` §5.4) |
| On-device engines | The n-gram model `emote.ngram-v2` was trained on dataset v2 (13 faces, 2026-12-13) and answers the standard question [built]. The MiniLM head still knows six classes. | Work today (`models/express.*`) |
| Until then | Emote runs in `shadow`. The n-gram's gate is fitted, so its shadow rows already show which faces it would show | Emote can be `live` on the device |

The six are a subset of the thirteen, so choosing thirteen keeps every label already trained.

## 3. The emote interface contract

### 3.1 Identity [new]

`emote` is a plugin under `srp/1`. It is the reference plugin: the first, and the one every other plugin can copy. It is installed through the plugin path, not registered in `boot.js` as it is today (`src/boot.js`, `registerEmote`) [built, to be moved].

### 3.2 What it reads

| Input | Kind | Notes |
|---|---|---|
| `sr/speech`, type `person` | `sr/event.speech@1` | The person's transcribed words [built] |
| `sr/speech`, type `creature` | `sr/event.speech@1` | The creature's replies [built, `replied(o, kind)`] |
| The active kit | `emote/facekit@1` | Chosen in settings; the inventory |
| A press on a face tile | a `person` trigger | §3.5 |

Which speakers emote listens to is a **trigger preference** (§8). It changes which events start a decision. It never changes the question (L13).

### 3.3 The question [new]

The question is derived from the active kit's inventory (`ARCHITECTURE.md` §3.3):
- **Options:** the ids of the kit's emotes. The baseline is the "nothing to show" option.
- **Criteria:** the standard's criteria for each id (§2).
- **Instructions:** the standard's instructions (§2).

Under `efk/1`, every valid kit's inventory is the standard set, so the question and its hash are identical for every kit. Changing kits changes only the pictures.

**What does not change the question:**
- turning an emote's display off;
- choosing which speakers to listen to;
- any other setting (L13).

### 3.4 What it does with an answer [new]

| The answer | Behavior | Row `why` |
|---|---|---|
| No gate for this engine, model and question | nothing | `no_gate` [built] |
| Below the gate, error, timeout, malformed | nothing | `unsure`, `error`, `timeout`, `bad_answer` [built] |
| The baseline (`1f610`) | nothing new is shown | `none` [built] |
| An emote whose display the person turned off | **suppressed**: nothing is shown, published or requested. No other emote is chosen instead (A6) | `suppressed` [new] |
| Any other emote, in `shadow` | nothing | `shadow` [built] |
| Any other emote, in `live` | publishes an event on `emote/face`; the face shows it; and, if Brit exposed an expression command for that emote and the person granted it, requests it | `acted` [built] |

**The published event**, kind `emote/pick@1`:

```json
{ "id": "1f60a", "p": 0.81, "from": "person", "kit": "<kit hash>" }
```

| Field | Block |
|---|---|
| `id` | `emoji`, set `emote/set.efk-1` |
| `p` | `num` 0..1 |
| `from` | `enum`: `person`, `creature`, `manual` |
| `kit` | `str` `sha256` |

Brit's layer may read it (`port.read`, `port.watch`) [built] if and when he chooses (`SPEC.md` §9.3).

**Requests to Brit's layer** are optional and declared:
- The manifest maps standard ids to his command ids. Today's mapping is `REACTIONS` in `src/emote.js` (`happy` → `feel_happy`, and so on) [built].
- A mapping entry is active only if he exposed that command (V11) and the person granted it.

### 3.5 Pressing a face tile [new]

- The surface shows one tile for each emote that is turned on. A tile for an emote that is turned off is not offered.
- Pressing a tile is the person's direct act. It publishes `emote/pick@1` with `"from": "manual"` and `"p": 1`, without asking any engine, so no gate is involved.
- It is rate-capped like any person trigger [built].

### 3.6 Engines [new]

An engine is valid for emote if it provides `sr/primitive.choice@1` and returns a probability for every option of the standard question. A reply missing an option, or naming one that is not an option, is `bad_answer` (L1) [built, `readAnswer`].

| Engine | Status under the draft set |
|---|---|
| Hosted `choice` (Jev, Clef) over `s1-http.js` | [built]. Needs gates for the standard question |
| MiniLM, plus a head trained on the standard set | Not in v1. The small on-device sentiment model planned as emote's primary engine takes this place, after Brit's review |
| The n-gram model `emote.ngram-v2`, trained on the standard set (`ext/emote/engines/ngram.js`) | [built], 2026-12-13. It is the MVP pace car and offline fallback, and the engine `emote/read` asks first. It reads who spoke (D-24). Its gate is in `models/gates.json` under `emote/read`. It has no held-out split; its figures are cross-validated (`results/EMOTE-NGRAM.md`, D-25) |
| The pilot's lexicon engine (`local-sentiment-v0`) | May run as a `shadow` arm for comparison. It is a probabilistic engine, so it needs a gate like any other (L3) |

### 3.7 Gates and modes [carried, refined]

- Every trigger starts in `shadow` (L2).
- Gates are keyed by engine, model and question hash (`ARCHITECTURE.md` §5.4).
- The person cannot set a gate. The pilot's "Confidence Gate" slider is removed: a gate is fitted on held-out data and stored as data (L3, R-RT-6).

## 4. Emote identity

### 4.1 The two forms of an emote [new]

| Form | Example | Used for |
|---|---|---|
| **Glyph** | 😮‍💨 | Everything a person reads: the Workshop, tiles, badges, the panel |
| **Machine id** | `1f62e-200d-1f4a8` | Everything a machine reads: option keys, file paths, `kit.json` keys, events, journal rows, gate files |

The two forms are related by one fixed rule, with no lookup table:
- **Glyph → id:** each code point in lowercase hexadecimal, zero-padded to at least 4 digits, joined by `-`.
- **Id → glyph:** the reverse.
- **The glyph's canonical form** is the fully-qualified sequence, as Unicode's emoji test data lists it, in NFC.

A glyph that is not canonical, such as one missing a required variation selector, is not repaired. It is refused (A5, A6). The Workshop only ever writes canonical forms.

### 4.2 Why the machine form is ASCII [new]

The core's option-key rule (`KEY`, `src/registry.js:5`) is ASCII [built]. Machine ids satisfy it unchanged: the longest id in the draft set is 16 characters, under the 40-character cap. Using ASCII ids for machine-read values also avoids two problems a glyph would bring:
- **Look-alike strings.** Two glyphs can look identical but be different strings, for example with and without a variation selector.
- **ZIP filename encodings.** Tools that do not set the UTF-8 flag write filenames in other encodings.

### 4.3 Emoji sets as registered things [new]

- The `emoji` building block takes a `set` parameter, the id of a registered emoji set (`SRP-1` §5.2).
- `efk/1` registers one set, `emote/set.efk-1`: the thirteen ids of §2, or whichever set B approves (O1).
- A set of all supported Unicode emoji, pinned to one Unicode emoji version, is [deferred] to `efk/2` (§11). Every emoji in the draft set is from Emoji 15.0 or earlier (🫨 is the newest, from 15.0).

## 5. The FaceKit package (`.gbface`)

### 5.1 Layout [new]

A FaceKit is a ZIP archive with the extension `.gbface`:

```
kit.json                    the kit's metadata (§6)
preview.png                 256 × 256; shown in the panel and any catalog
faces/<id>/<nn>.png         the frames of one emote: nn = 01, 02, …, contiguous
```

- **One emote, one folder.** A still emote is a folder with one frame. The pilot README allowed two forms (`😊.png` and `😊/01.png`); one form means one rule to check and one path to render (Rule of Least Power).
- **Paths are ASCII.** Folder names are machine ids (§4.1). Artists never type them: the Workshop names every file (§9).
- **Nothing else** may be in the archive.

### 5.2 Limits [new; first values, to be measured against real kits]

| Limit | Value |
|---|---|
| Frames per emote | 1–64 |
| Each PNG | exactly 256 × 256; ≤ 256 KiB; RGBA or RGB; must decode |
| `preview.png` | exactly 256 × 256; ≤ 256 KiB |
| `kit.json` | ≤ 64 KiB |
| Whole kit, uncompressed | ≤ 24 MiB |
| ZIP | store or deflate; no encryption, links or duplicate names; expansion ≤ 100× per entry |

## 6. `kit.json` (`efk/1`)

### 6.1 Fields [new]

```json
{
  "standard": "efk/1",
  "name": "GrowBot OLED",
  "version": "1.0.0",
  "author": "GrowBot Starter Kit",
  "license": "CC-BY-NC-4.0",
  "pixelated": false,
  "baseline": { "fps": 6 },
  "entries": {
    "1f60a": { "fps": 10, "switch": "momentary", "holdMs": 2200 },
    "1f62e-200d-1f4a8": { "fps": 8, "switch": "momentary", "holdMs": 1900 }
  }
}
```

(The example shows two of the twelve entries.)

| Field | Block | Rule |
|---|---|---|
| `standard` | `enum` | `efk/1` |
| `name` | `str` `line` | ≤ 60 |
| `version` | `str` `semver` | |
| `author` | `str` `line` | ≤ 80 |
| `license` | `enum` | an SPDX id from the closed list kept with the validator |
| `pixelated` | `bool` | render with nearest-neighbour scaling |
| `baseline` | `record` `{ fps: int 1..30 }` | The baseline always loops; it has no `switch` |
| `entries` | `map`: key `emoji` (set `emote/set.efk-1`, baseline excluded), value `record` below, exactly 12 entries | Under `efk/1`, the keys must be the whole standard set |
| entry `fps` | `int` 1..30 | frames per second |
| entry `switch` | `enum` `momentary` \| `latch` | the kit's default; the person may override it (§8) |
| entry `holdMs` | `int` 0..10,000 | minimum time a momentary emote stays up |

**Fields `efk/1` refuses:**
- any field not listed (the record is closed);
- a `description` on an entry. Under `efk/1` the criteria belong to the standard. The field is reserved for `efk/2` (§11).

### 6.2 Structure instead of rules [new]

Two rules the pilot README states as prose are expressed by the shape of the format, so there is nothing extra to check:
- **"The baseline always loops"** holds because `baseline` is its own field and has no `switch`.
- **"Every kit includes 😐"** holds because `baseline` is required, and `faces/1f610/` is required by §6.3.

### 6.3 The content kind `emote/facekit@1` [new]

The emote plugin declares the kind as data built from the `SRP-1` building blocks, so the router validates every kit, and the plugin's own code parses none (`SRP-1` §5.3):

```json
{
  "kind": "emote/facekit@1",
  "family": "content",
  "summary": "A FaceKit: one face per emote in the standard set.",
  "data": { "archive": {
    "maxEntries": 900, "maxBytes": 25165824, "maxRatio": 100,
    "entries": [
      { "path": "kit.json",                     "type": { "ref": "emote/kitjson@1" }, "min": 1, "max": 1 },
      { "path": "preview.png",                  "type": { "bytes": { "media": "image/png", "width": 256, "height": 256, "maxBytes": 262144 } }, "min": 1, "max": 1 },
      { "path": "faces/{e:emoji}/{n:int}.png",  "type": { "bytes": { "media": "image/png", "width": 256, "height": 256, "maxBytes": 262144 } } }
    ],
    "relations": [
      { "same-set": ["e", "kit.json#baseline+entries"] },
      { "contiguous": "n" },
      { "count": ["n", 1, 64] }
    ]
  } }
}
```

`emote/kitjson@1` is the record of §6.1, declared beside it. The relation `kit.json#baseline+entries` means "the baseline id together with the keys of `entries`".

The exact notation for relations is part of `SRP-1` §5.2 and is [new]; this example fixes what the relations must express, not their final spelling.

### 6.4 The kit hash [new]

The kit hash is SHA-256 over the canonical JSON of:

```json
{ "kit": <normalized kit.json>, "files": [ [path, sha256(bytes)], … sorted by path ] }
```

- It covers every file in the kit, including `preview.png`.
- It is computed by the validator, never stored inside the kit. A hash stored inside the content it covers cannot cover itself.
- The pilot README's "pack integrity hash in `kit.json`" is replaced by this.

The kit hash is:
- the kit's identity in the content store;
- the value of `kit` in every `emote/pick@1` event;
- what a block list names (`SRP-1` §4).

It is separate from the emote plugin's package hash (L15).

## 7. The face: rendering contract

### 7.1 The layer stack [new; the pilot implements momentary layers only]

| Rule | |
|---|---|
| z0 | The baseline, looping, always present |
| A momentary emote | Pushes a layer that plays its frames once and stays at least `holdMs`. It is removed after `max(frames / fps, holdMs / 1000)` seconds |
| A latching emote | Pushes a layer that loops until the same emote is picked again or the person releases it |
| Visible | The top layer |
| Depth | At most 8 layers. When a ninth arrives, the oldest layer above z0 is dropped |
| Transition | Crossfade between top layers, default 300 ms with cubic ease-out, a preference from 0 to 1,000 ms |

The switch for each emote is the kit's `switch`, unless the person overrides it (§8).

### 7.2 Where the face is shown [new]

| Place | How | Status |
|---|---|---|
| Inside the emote surface | The surface's own canvas, opened from the panel | [new] |
| A pop-out window, such as a second screen or a tablet | Opened by the surface with the `popups` sandbox token. Frames are sent to it by `postMessage`; the window inherits the sandbox | [new], browsers [to be verified] (`SRP-1` §6.2) |
| A physical display, such as a 2" AMOLED or an LED matrix | An attachment engine with an `actuate` primitive, sent quantized frames over the network (`SPEC.md` §8.5) | [deferred]: the frame quantizer and the device protocol are open, as in the pilot README §6.3 |
| Over GrowBot's own screen | Only if Brit gives plugins a place on his screen | [proposal to Brit]. The pilot README's `host.stations` becomes that proposal. The router never draws on his screen |

## 8. Preferences: the settings kind `emote/settings@1` [new]

| Setting | Block | Default | Acts on |
|---|---|---|---|
| `enabled` | `map` `emoji` → `bool` | every emote on | behaviors: a picked emote that is off is suppressed (§3.4) |
| `switch` | `map` `emoji` → `enum` `kit`, `momentary`, `latch` | `kit` | rendering |
| `speakers` | `enum` `both`, `person`, `creature` | `both` | the trigger |
| `kit` | `str` `sha256` | the first bundled kit | which kit is the inventory. Changing it reloads the inventory |
| `crossfadeMs` | `int` 0..1,000 | 300 | rendering |
| `placement` | `enum` `free`, `tl`, `tr`, `bl`, `br`, `center` | `br` | rendering in the surface |
| `size` | `int` 96..260 | 176 | rendering |
| `frame` | `enum` `oled`, `glow`, `none` | `oled` | rendering |
| `hidden` | `bool` | `false` | rendering: decisions and publishing continue, the face is not drawn |

**Removed from the pilot:**
- the confidence gate slider (§3.7);
- the visibility rules by app context (dialog, idle, dreaming, world). Those contexts are states of Brit's app, which the router can see only if his layer publishes them as a stream. That is [proposal to Brit], and the place for it is a later version of this settings kind.

The pilot's "Regular / Emote Live" switch is the panel's on/off switch (`SRP-1` §8).

## 9. The FaceKit Workshop

### 9.1 What it is [new]

- The Workshop is the "Kits" part of the emote surface.
- It is a producer of `efk/1` kits. It is not the authority on what a kit is: the content kind `emote/facekit@1` is, and the same validator runs in the Workshop and in the loader (A9).
- A kit made by hand, or by another tool, is accepted if and only if it validates.

### 9.2 What it does in version 1 [new]

1. **Shows the standard set as slots:** the baseline plus twelve, each labelled with its glyph and name, grouped by category. The set is the menu the artist assigns pictures to; there is no free-form naming.
2. **Takes frames for each slot.** The artist adds PNG frames in order. Images that are not 256 × 256 can be scaled, but only as an explicit step the artist takes. The validator never scales.
3. **Edits each slot's** `fps`, `switch` and `holdMs`, and the kit's name, author, licence and `pixelated`.
4. **Previews** each slot and the whole layer stack, with the same renderer the face uses (§7).
5. **Exports** a `.gbface`. Export runs the validator first. A kit that does not validate cannot be exported, and the Workshop shows every reason. A kit that does shows its kit hash.
6. **Imports** a `.gbface` through the host (`content.import`, `SRP-1` §6.3), which validates it, so it can be inspected, cloned and edited.

**Out of scope** [carried from the pilot README §6.2]: sprite-sheet slicing, GIF decomposition, background removal and frame-order editing. These belong to a separate authoring tool.

### 9.3 The starter kits [new]

- The pilot draws its three starter kits at runtime. The implementation produces them once, at build time, as real `.gbface` files.
- They are bundled under `content/facekit/` in the emote package, and their kit hashes are written in the manifest (`SRP-1` §4).
- They are then ordinary kits: validated on every load, blockable like any other, and impossible to delete only because they are bundled.

## 10. From the pilot to the implementation

| The pilot | The implementation | Reason |
|---|---|---|
| A mini-kernel inside the page | The real router, through the plugin port (`SRP-1`) | One router |
| `runLocalSentimentChoice(text, activeEmojis)` scores only enabled emotes | The question is the whole kit inventory; an emote that is off is suppressed | L13, A6 |
| `refreshManifestView()` reinstalls with new criteria on each toggle | The manifest never changes with a setting | A7, L13 |
| Hash by `JSON.stringify(manifest)` | Package hash and kit hash over canonical JSON (`canonJson`, built) | A7 |
| Emoji filenames, decoded as UTF-8 whatever the ZIP flag; two forms for stills | ASCII id paths, one form | §4.2, §5.1 |
| `parseUploadedZipKit` checks nothing and merges `kit.json` with `Object.assign` (a `__proto__` key in it changes the object's prototype) | The central validator; consumers use only its normalized, null-prototype copy | A4 |
| A lexicon engine with twelve emotes in its code | Engines that answer the standard question; the lexicon becomes a shadow arm | §3.6 |
| A `sense` step with an `onboard-stt` engine | A trigger on `sr/speech`. Transcription is Brit's stream, not a step | `SPEC.md` §9.1 |
| A confidence gate slider | Gates are fitted data | L3 |
| Starter kits drawn at runtime | Bundled kits with fixed hashes | §9.3 |
| Web Speech microphone and sample dialog | Kept for a development harness only; in GrowBot, speech comes from Brit's stream | — |
| The ZIP reader | Becomes part of the validator's `archive` block. The ZIP writer stays in the Workshop | A9 |

What carries over as it is:
- the z-stack renderer, apart from adding latch and crossfade;
- the pad;
- the PiP drag and placement;
- the mirror canvas;
- the kit inspector;
- the visual design.

## 11. The offramp: `efk/2` [deferred]

`efk/2` lets a kit carry emotes beyond the standard set, chosen from the supported Unicode set. **What it will add:**

| Addition | Effect |
|---|---|
| A registered set of supported Unicode emoji, pinned to one Unicode emoji version and generated from its emoji test data | The `entries` key set widens from `emote/set.efk-1` to that set |
| A required `description` (`str` `line`, ≤ 300) for each entry not in the standard set | The kit supplies the criteria for its extra emotes |
| A question per kit | The question hash differs between kits, so gates differ between kits |
| A first-run gate policy for a kit with no fitted gate | [open] (`ARCHITECTURE.md` O5) |
| Engines that take the options in the request | Hosted `choice` already does. A local engine comparing MiniLM embeddings with each entry's description is the candidate. A trained head is valid only for kits whose set equals its training set |
| A higher `KEY` cap | The longest emoji sequences (flag sequences) have 41-character ids, over today's 40 |

**What `efk/1` builds now, so that `efk/2` changes no `efk/1` meaning:**
- the question is derived from inventory (§3.3), even though under `efk/1` the inventory is always the standard set;
- gates are keyed by question hash (`ARCHITECTURE.md` §5.4);
- every kit has its own hash (§6.4);
- `entries` is a `map` keyed by the `emoji` block with a set parameter, so widening is a change of set id;
- `description` is reserved (§6.1);
- the validator refuses `efk/2` kits until the core knows that version (A5).

## 12. Open decisions

| # | Decision | Status / Owner |
|---|---|---|
| O1 | The standard set: the draft thirteen, the six already built, or another set (§2) | **Decided (B, 2026-12-05):** Draft 13 (`1f610` baseline + 12 emotions/beats) |
| E1 | The instructions text, with the spelling fix (§2) | **Decided (B, 2026-12-05):** Confirmed (`"iteracts"` → `"interact"`) |
| E2 | A place for plugins on Brit's screen (§7.2) | Brit |
| E3 | Brit publishing his app's context as a stream, for visibility rules (§8) | Brit |
| E4 | Behaviour of sandboxed frames and their popups on Chrome Android and Safari iOS (§7.2, `SRP-1` §6.2) | to be verified |

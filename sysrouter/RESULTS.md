# SysRouter — Results (2026-11-17)

What was built, what was measured, what the measurements show, and what they cannot show. Every figure here is in `results/results.json` or `results/browser.json`, was produced by `bench/report.mjs` from the raw replies in `results/raw/` (every engine's answer to every line, 9 MB), and can be rebuilt without a network by `node sysrouter/bench/report.mjs`. The full tables are in [`results/TABLES.md`](results/TABLES.md).

## 1. In one page

**What exists.** A router of 274 lines with no dependencies; five kinds of engine behind one interface; two co-processors (semantic wakewording and the expressive loop) and creature-written soft reflexes as registrations; one key resolver; a three-line, machine-checked change for the app page. All of it starts in shadow, where it writes journal rows and runs nothing.

**It is safe to add.** Brit's real input funnel was run on all 3,844 dataset lines in each of the three states it branches on, with and without the change: across 46,128 comparisons the calls it makes are identical whether the router is absent, off, running, or throwing. The added cost is 0.03 ms at the median, 0.15 ms at the 99th percentile.

**The tests have teeth.** 265 checks, 20,000 fuzzed utterances through random routers with misbehaving engines, 30,000 hostile strings through the readers, and 33 routers each with one safety law deliberately broken: all 33 are caught. The fuzzer and the tests found four real defects during this work, all fixed and pinned by a named test (§8).

**What the data says about the engines** (spoken commands, held-out lines, gates fitted so that wrong or unasked actions stay under 0.5% on the tuning data):

| | Commands recognised without the brain | Acted when nothing was asked | Median time | Cost per 1,000 |
|---|---|---|---|---|
| Today: Brit's readers alone | 20% | 0.2% | 0.01 ms | $0 |
| Readers → on-device model (no key, no network) | **57%** | 0.6% | 0.03 ms | $0 |
| Readers → Jev | **83%** | 0.2% | 173 ms | $0.024 |
| Readers → on-device → Jev | **85%** | 0.6% | 0.03 ms (202 ms at p95) | $0.008 |

The readers recognise four of the eight commands, and only in the phrasings their rules cover. That is by design: they were written for exactness, not coverage. A cascade keeps every one of their decisions and adds the rest.

**The honest limits.** No field data: the lines were written for this benchmark, not recorded from users. English only. Latency is from a datacentre, not a phone. Label counts are small (about 20 held-out lines per command), so per-label figures move by 5 points on a single line. Details in §9.

## 2. Semantic wakewording (`wake`)

1,410 held-out lines: 348 that are a command, 1,062 that are not (traps, ordinary talk, 813 real assistant requests from CLINC150). Gate = the probability an engine must reach before it may act.

| Engine | Accuracy, no gate | Gate | Recall | Wrong action | False trigger | Median ms | p95 ms | $ / 1,000 | Failed calls | Stable under option reorder |
|---|---|---|---|---|---|---|---|---|---|---|
| Brit's readers | – | exact | 20.1% | 0.6% | 0.2% | 0.01 | 0.4 | $0 | 0 | – |
| n-gram, on-device | 91.8% | 0.935 | 47.7% | 1.7% | 0.4% | 0.04 | 0.15 | $0 | 0 | – |
| MiniLM + head, on-device | 93.9% | 0.941 | 53.4% | 1.7% | 0.6% | 1.4 | 1.8 | $0 | 0 | – |
| MiniLM zero-shot, on-device | 27.0% | 0.990 | 11.8% | 0.3% | 0.4% | 1.4 | 2.2 | $0 | 0 | 100% |
| **Jev 1.14** (TypeSafe) | 97.1% | 0.910 | **81.0%** | 0.3% | 0.0% | 166 | 305 | $0.025 | 0 / 2,778 | 98.7% |
| Clef (Cloudflare) | 96.3% | 0.885 | 60.1% | 0.0% | 0.1% | 337 | 513 | $0.105 | 0 / 2,778 | 100% |
| Clef-flash (Cloudflare) | 97.6% | 0.879 | 56.0% | 0.0% | 0.0% | 245 | 677 | $0.017 | 0 / 2,778 | 99.3% |
| Llama 3.1 8B (Groq) | 96.2% | never | 0% | – | – | 222 | 469 | $0.017 | 0 / 2,778 | 84.7% |
| Llama 3.1 8B (logprobs host) | 96.2% | never | 0% | – | – | 216 | 455 | $0.074 | 0 / 2,778 | 88.0% |

Reading it:

- **Without a gate the decision models and the small Llama are all about 96–98% accurate.** The differences appear when the question becomes "how often may it act wrongly", which is the question that matters for a body.
- **Jev keeps the most recall under that constraint** (81%) because its probabilities are the best calibrated (expected calibration error 0.007; Clef 0.075, Clef-flash 0.173). A well-calibrated engine can be gated without throwing away its correct answers.
- **The small Llama cannot be gated at this target.** Its wrong answers arrive at full confidence (p = 1 on Groq, which returns no token probabilities; near 1 on the host that does), so no threshold separates them from its right ones. It is also the only engine whose answer changes when the options are listed in a different order (15% of lines). A looser target would let it act; it would then act wrongly more often than the others. This is the arm Brit asked about by name, and the answer is: fast and accurate on average, but not controllable enough to move a body unsupervised.
- **Zero-shot (no training at all) is weak for commands** (12% recall). It is the fallback for a route registered a moment ago, not a substitute for a trained model.

### Cascades, replayed through the real router

| Cascade | Recall | Wrong action | False trigger | Lines that reach the last engine | Median ms | p95 ms | $ / 1,000 |
|---|---|---|---|---|---|---|---|
| readers → n-gram | 57.2% | 1.7% | 0.6% | 95% | 0.03 | 0.06 | $0 |
| readers → MiniLM head | 63.2% | 2.0% | 0.8% | 95% | 1.6 | 2.2 | $0 |
| readers → Jev | 83.3% | 0.9% | 0.2% | 95% | 173 | 228 | $0.024 |
| readers → Clef-flash | 67.5% | 0.6% | 0.2% | 95% | 233 | 487 | $0.016 |
| readers → n-gram → Jev | **85.1%** | 2.0% | 0.6% | **32%** | 0.03 | 202 | $0.008 |
| readers → n-gram → Clef-flash | 74.4% | 1.7% | 0.6% | 32% | 0.03 | 384 | $0.005 |

The three-stage cascade is the interesting one: the on-device model settles two lines in three by itself (confidently a command, or confidently nothing), so only a third of utterances ever leave the phone, cost falls to a third, and recall is the best measured. It inherits the on-device model's wrong actions (2.0%), which is the price.

### What a recogniser does to the words

The same command lines after a text-to-speech → Whisper round trip (306 held-out lines; Whisper changed the words in about one in ten: "stop face tracking" → "Stop feast tracking.", "stay" → "Day.").

| | Typed line | As Whisper heard it (clean) | With noise (16 lines) |
|---|---|---|---|
| Brit's readers | 20.2% | 20.8% | 8.3% |
| readers → n-gram | 58.9% | 56.5% | 41.7% |
| readers → Jev | 86.9% | 80.4% | 75.0% |
| readers → n-gram → Jev | 88.7% | 82.1% | 75.0% |

Every approach loses some recall to transcription. The engines that read meaning lose less than the rules do under noise. The noisy column is 16 lines and only indicative.

### Per command

| | follow | halt | still | unfollow | walk fwd | walk back | spin | sing |
|---|---|---|---|---|---|---|---|---|
| Brit's readers | 52% | 25% | 22% | 53% | 0% | 0% | 0% | 0% |
| n-gram | 17% | 44% | 44% | 44% | 67% | 68% | 50% | 53% |
| Jev | 76% | 67% | 69% | 91% | 95% | 84% | 82% | 88% |
| Clef | 46% | 56% | 49% | 27% | 79% | 68% | 84% | 78% |
| Clef-flash | 0% | 56% | 58% | 53% | 67% | 76% | 84% | 60% |

Clef-flash never clears its gate on `follow`: it recognises the lines but splits its probability between "follow" and the forward walk ("come here" / "follow me"), which a sharper option description would likely fix. That is refinement, deliberately left for later.

## 3. The expressive loop (`express`)

129 in-domain held-out lines (107 that call for a reaction, 22 neutral), plus 445 Reddit comments from GoEmotions as a transfer check.

| Engine | Accuracy, no gate | Recall | Wrong reaction | Reacted to a neutral line | $ / 1,000 | Transfer: recall / false reaction |
|---|---|---|---|---|---|---|
| n-gram, on-device | 49.6% | 14.9% | 3.7% | 4.5% | $0 | 3% / 0% |
| MiniLM + head, on-device | 73.6% | 51.4% | 0.9% | 9.1% | $0 | 17% / 20% |
| **Jev 1.14** | 97.7% | **87.8%** | 0.9% | 0.0% | $0.021 | 25% / 18% |
| Clef-flash (Cloudflare) | 90.7% | 83.2% | 2.8% | 0.0% | $0.012 | 24% / 21% |
| Clef (Cloudflare) | 94.6% | 74.8% | 0.9% | 0.0% | $0.077 | 17% / 11% |
| Llama 3.1 8B | 92–93% | not gateable | – | – | $0.012–0.053 | – |

- **For feelings, the hosted decision models are far ahead of what could be trained on-device here**, because there were only 111 in-domain training lines. The on-device figures say "not enough data yet", not "cannot work".
- **Clef-flash is nearly as good as Jev on this route at about half the cost**, the reverse of the command route. Which engine fits depends on the route, which is the reason for a registry.
- **Nothing transfers to Reddit comments.** That is expected (a comment about a film is not something said to a creature, and the label mapping is ours) and is the measured reason not to tune on borrowed data.

## 4. Thresholds do not transfer (CLAIMS-LEDGER #26: now measured)

| Engine | Gate to act, `wake` | Gate to act, `express` |
|---|---|---|
| n-gram | 0.935 | 0.670 |
| Jev 1.14 | 0.910 | 0.790 |
| Clef (Cloudflare) | 0.885 | 0.707 |
| Clef-flash (Cloudflare) | 0.879 | 0.524 |
| Clef (same weights, another host) | 0.856 | 0.500 |
| Clef-flash (same weights, another host) | 0.910 | 0.616 |

The gate differs by engine, by route, and **between two hosts serving the same weights under the same model id** (the second host's quantisation is not published). A threshold copied from one engine to another, or kept across a model update, would be wrong. This is why the router keeps gates as fitted data keyed by the reported model id and refuses to act for a model it has no gate for.

## 5. Latency, cost, reliability

Measured one call at a time from a datacentre through OpenRouter, 120 calls each. **Not a phone, not a home connection.**

| Engine | p50 | p95 | p99 | Vendor's own claim | Tokens per call | $ / 1,000 decisions |
|---|---|---|---|---|---|---|
| Jev 1.14 (TypeSafe) | 166 ms | 305 ms | 475 ms | none published | 602 | $0.025 |
| Clef-flash (Cloudflare) | 245 ms | 677 ms | 771 ms | 38.8 ms median | 438 | $0.017 |
| Clef (Cloudflare) | 337 ms | 513 ms | 608 ms | 209.3 ms median | 438 | $0.105 |
| Llama 3.1 8B (Groq) | 222 ms | 469 ms | 526 ms | – | 332 | $0.017 |
| the brain's model family, same question (3 calls, not a benchmark) | 2.7–6.8 s | | | | | |

- **Jev was the fastest and the steadiest in these runs**, the opposite of the ordering in Cloudflare's published comparison (`research/VENDORS.md` §3). Cloudflare's figures are for its own hardware without a network in between; ours include OpenRouter and the internet. Both can be true. What a phone sees will be closer to ours.
- **Reliability:** TypeSafe, Cloudflare and Groq returned 0 failures in 2,778 calls each at six calls in flight. The alternative Clef host returned HTTP 429 (rate limit) on 244 of 3,007 calls. Hosts differ; the router's time budget, circuit breaker and fall-through exist for exactly this.
- **Cost is small.** A thousand decisions cost between a cent and ten cents. A creature that heard 500 utterances a day would spend about a cent a day on Jev, or a third of that behind the on-device model. The router also enforces a per-session spend cap (default $0.25).
- **Route budgets** are set from these tails: 900 ms for `wake`, 700 ms for `express`. Past the budget the words simply take today's path.

## 6. In the browser

Headless Chromium 153, the app's own ONNX Runtime Web build (1.19.2, one thread), `bench/browser.mjs`. CPU throttling is a stand-in for a slower device, **not a phone measurement**.

| | Full speed | CPU ÷ 4 | CPU ÷ 6 |
|---|---|---|---|
| n-gram decision | 0.015 ms | 0.045 ms | 0.085 ms |
| MiniLM decision (median / p95) | 5.7 / 9.9 ms | 25.7 / 32.6 ms | 40.3 / 63.8 ms |
| `hear()`: the part that runs before it returns (median / p95) | 0.1 / 0.2 ms | 0.7 / 1.3 ms | 1.1 / 2.2 ms |
| Web Worker message round trip (median / p95) | <0.1 / 0.2 ms | 0.1 / 0.9 ms | 0.2 / 1.7 ms |
| MiniLM first load (23 MB model) | 0.6 s | 2.3 s | – |

- The on-device n-gram engine is effectively free. MiniLM is tens of milliseconds on a slow device: still several times faster than any hosted call, at the price of a 23 MB download.
- **Isolating an extension's engine in a Worker costs about a millisecond in the worst case measured.** That settles R-TRUST-5: the hard boundary is affordable (`SPEC.md` §9).

## 7. Keys

- One resolver (`src/keys.js`): a key goes to one host, over https, with redirects refused, and is scrubbed from every error. 21 checks.
- The local proxy (`tools/proxy.mjs`) was run live: a request from an allowed page origin was forwarded and answered by Clef-flash; the same request from another origin got 403; an unknown path got 404. The page never held a key.
- `tools/keyscan.mjs` finds no key in the 351 files of the tree, and runs in CI.

## 8. What the tests found

| Found by | Defect | Consequence if shipped | Now |
|---|---|---|---|
| router fuzz | A cascade whose first engine used the whole time budget asked the next engine after the deadline, and the decision never settled. | A slowly leaking pile of pending work on a bad connection. | Fixed; named test; mutant caught |
| provider tests | An **empty** reply from the chat model was read as option A, which on the command route is `halt`. | A network hiccup could have stopped the creature. | Fixed: exactly one listed letter or it is an error |
| provider tests | A route's cooldown blocked a *different* command said right after a stop. | "Stop… okay, spin" would have ignored the spin. | Fixed: the cooldown is per action |
| live probe | The small Llama answered the person instead of classifying about one line in six ("Once upon a…"). | Garbage decisions. | Prompt quotes the words as data; strict parsing; 0 failures in 2,778 after |
| self-review | A gates file with a `__proto__` key could write onto `Object.prototype`. | A poisoned configuration file could alter the page's behaviour. | Fixed: prototype-free maps, shaped keys, frozen registrations; tests and mutants |

Added in the same hardening pass, each with a test and a mutant: one flight per route (older words are never sent, an engine mid-answer is told to stop), a circuit breaker (an engine that fails three times running is left alone for 30 s while the cascade carries on), the session spend cap, and a guard against an action looping words back into the router.

## 9. What these results cannot tell you

1. **How real users talk to a GrowBot.** No field data exists in this repo. The lines were written by the same hand that designed the routes. Expect field recall to be lower and field false triggers to differ. The remedy is the shadow run on the live page (INTEGRATION step 4), which costs users nothing.
2. **End-to-end time on a phone.** Brit's own measurements put transcription at 1.3–1.9 s (code comments, 0827). A fast decision after that still saves the brain's turn, but the total a person feels has not been measured here.
3. **Today's behaviour as a whole.** "Readers plus the brain" needs Brit's server and its 13k-token prompt. The readers alone were measured; the brain's contribution was not.
4. **Other languages.** English only.
5. **Per-label precision.** About 20 held-out lines per command.
6. **Feelings on-device.** 111 training lines is too few to judge.
7. **Kaggle.** The brief asked for Kaggle data as well. Kaggle was not reachable from this environment (HTTP 404 through the session's proxy, no credentials), so the public data is from Hugging Face only.
8. **Performance tuning.** None was done, on purpose. Option descriptions, gate targets and model choices are first drafts measured as they are. The numbers above are a floor.

## 10. Reproduce

```bash
node sysrouter/test/run-all.mjs          # every test, no key, about a minute
node sysrouter/bench/report.mjs          # rebuild every table from the raw replies in results/raw/
cp env.example .env                      # add your OpenRouter key
node sysrouter/bench/run.mjs             # measure again from the engines themselves
```

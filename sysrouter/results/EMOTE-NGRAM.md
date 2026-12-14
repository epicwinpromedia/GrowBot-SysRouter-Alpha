# Emote n-gram (emote.ngram-v2)

Written by `bench/train-emote.mjs`. **MVP: the pace car and offline fallback.** It has no held-out evaluation: it trains on every reviewed line, and every number below is 5-fold cross-validated, so each of the 901 lines was scored by a model that never saw it (plain variants are trained on, never scored). The held-out test of emote is the Workshop's simulation ratings.

| Measure (cross-validated) | Value |
|---|---|
| Accuracy (13 faces) | 59.9% |
| Macro-F1 | 59.6% |
| Calibration error (ECE, 10 bins) | 0.030 |
| Gate (lowest top probability that shows a face) | 0.6566 |
| Faces shown past the gate, right | 85.8% |
| Lines that should show a face, shown right | 33.3% |
| Accuracy, heard lines (person) | 54.6% (533) |
| Accuracy, spoken lines (creature) | 67.7% (368) |
| Keyword lexicon baseline on the same lines (untrained) | 38.3% |
| Shipped int8 weights pick the same face as the float model | 100.0% |
| Time per line (Node, one core) | 99.4 µs |
| Model size | 278 kB |

## Recall by face

| Face | Lines | Recall |
|---|---|---|
| 1f610 | 86 | 60.5% |
| 1f60a | 80 | 56.3% |
| 1f622 | 82 | 54.9% |
| 1f628 | 80 | 60.0% |
| 1f6a8 | 81 | 65.4% |
| 1f914 | 81 | 76.5% |
| 1f620 | 60 | 38.3% |
| 1f60d | 63 | 61.9% |
| 1f609 | 59 | 35.6% |
| 1f617 | 56 | 69.6% |
| 1f62e-200d-1f4a8 | 57 | 57.9% |
| 1fae8 | 58 | 75.9% |
| 1f929 | 58 | 62.1% |

## Most common confusions (true → picked)

- 1f6a8 → 1f628: 8
- 1f6a8 → 1f610: 8
- 1f622 → 1f610: 7
- 1f617 → 1f610: 7
- 1f62e-200d-1f4a8 → 1f60a: 7
- 1f60a → 1f60d: 6
- 1f610 → 1f622: 6
- 1f610 → 1f6a8: 6
- 1f620 → 1f628: 6
- 1f62e-200d-1f4a8 → 1f610: 6
- 1f60a → 1f610: 5
- 1f60a → 1f929: 5

These lines were written for this effort (reviewed by B), not recorded in use. The scores say how well the model fits that writing; the simulation ratings in the Workshop are the test of real conversations.

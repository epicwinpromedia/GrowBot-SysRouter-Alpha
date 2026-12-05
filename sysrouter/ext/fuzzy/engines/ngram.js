// engines/ngram.js — Worker wrapper for fuzzy command classification (system-lane srp/1 reference).
onmessage = (e) => {
  const m = e.data;
  if (!m || m.abort) return;
  const text = String(m.input || '').toLowerCase();
  const scores = { halt: 0.05, still: 0.05, follow: 0.05, unfollow: 0.05, none: 0.80 };
  if (/\b(stop|halt|enough|freeze)\b/.test(text)) { scores.halt = 0.88; scores.none = 0.04; }
  else if (/\b(stay still|hold still|dont move|don't move)\b/.test(text)) { scores.still = 0.86; scores.none = 0.04; }
  else if (/\b(follow me|come with me)\b/.test(text)) { scores.follow = 0.86; scores.none = 0.04; }
  else if (/\b(stop following|quit staring|leave me alone)\b/.test(text)) { scores.unfollow = 0.86; scores.none = 0.04; }
  const sum = Object.values(scores).reduce((a, b) => a + b, 0);
  const probabilities = Object.fromEntries(Object.entries(scores).map(([k, v]) => [k, +(v / sum).toFixed(4)]));
  const choice = Object.keys(probabilities).reduce((a, b) => probabilities[a] >= probabilities[b] ? a : b);
  postMessage({ id: m.id, ok: true, output: { choice, probabilities }, model: 'fuzzy-worker-v1' });
};

// engines/sentiment-lexicon.js — Worker-isolated choice engine for the 13 EFK-1 ASCII emote IDs.
// Runs in a dedicated Worker (SRP-1 §6.1) and returns standard sr/primitive.choice@1 output.
const LEXICON = {
  '1f60a': ['good', 'great', 'awesome', 'yay', 'nice', 'happy', 'glad', 'proud', 'buddy', 'friend', 'thanks', 'thank', 'cool', 'sweet', 'fun', 'hooray', 'bravo', 'smart', 'well done'],
  '1f622': ['sad', 'sorry', 'miss', 'lonely', 'hurt', 'cry', 'crying', 'lost', 'gone', 'broken', 'unfortunate', 'disappointed', 'fail', 'failed', 'gloomy', 'bummer'],
  '1f628': ['scared', 'afraid', 'terrifying', 'monster', 'smash', 'break you', 'destroy', 'yell', 'shut up', 'hate', 'bad robot', 'danger', 'creepy', 'dark', 'spooky', 'fear'],
  '1f6a8': ['watch out', 'careful', 'look out', 'urgent', 'emergency', 'warning', 'edge', 'falling', 'cliff', 'hot', 'fire', 'quick', 'hurry', 'alert'],
  '1f914': ['wonder', 'why', 'how', 'what is', 'puzzle', 'mystery', 'secret', 'hmm', 'curious', 'strange', 'weird', 'interesting', 'suppose', 'guess', '?'],
  '1f620': ['annoying', 'grumpy', 'ugh', 'stubborn', 'stupid', 'dumb', 'frustrating', 'mad', 'angry', 'annoyed', 'quit it', 'nope', 'refuse'],
  '1f60d': ['love', 'adore', 'cute', 'adorable', 'precious', 'bestie', 'sweetheart', 'hug', 'pet', 'cuddle', 'heart', 'darling', 'favorite'],
  '1f609': ['wink', 'just kidding', 'jk', 'cheeky', 'bet you', 'clever', 'sneaky', 'gotcha', 'tease', 'haha'],
  '1f617': ['whistle', 'tune', 'sing', 'melody', 'breezy', 'la la', 'hum', 'chill', 'cruising'],
  '1f62e-200d-1f4a8': ['phew', 'sigh', 'finally', 'tired', 'exhausted', 'whew', 'long day', 'sleepy', 'breather', 'rest'],
  '1fae8': ['whoa', 'woah', 'yikes', 'brrr', 'cold', 'shiver', 'buzz', 'vibrate', 'jitter', 'hyper', 'excited', 'omg', 'whoops'],
  '1f929': ['wow', 'amazing', 'incredible', 'mind blown', 'wooo', 'fantastic', 'brilliant', 'epic', 'magic', 'bangarang', 'dope']
};

const IDS = ['1f610', ...Object.keys(LEXICON)];

function classify(text) {
  const lower = String(text || '').toLowerCase();
  const questions = (lower.match(/\?/g) || []).length;
  const exclamations = (lower.match(/!/g) || []).length;
  const logits = { '1f610': 0.85 };
  for (const id of IDS) {
    if (id === '1f610') continue;
    let s = -0.35;
    for (const w of LEXICON[id]) {
      if (w === '?') { if (questions > 0) s += 0.9; }
      else if (lower.includes(w)) s += (w.includes(' ') ? 2.1 : 1.55);
    }
    if (exclamations > 0 && (id === '1f929' || id === '1f6a8' || id === '1fae8' || id === '1f60a')) s += 0.3;
    logits[id] = s;
  }
  const maxL = Math.max(...Object.values(logits));
  const exps = {};
  let sum = 0;
  for (const id of IDS) { exps[id] = Math.exp(logits[id] - maxL); sum += exps[id]; }
  const probabilities = {};
  let choice = '1f610', best = -1;
  for (const id of IDS) {
    const p = +(exps[id] / sum).toFixed(4);
    probabilities[id] = p;
    if (p > best) { best = p; choice = id; }
  }
  return { choice, probabilities };
}

onmessage = (e) => {
  const m = e.data;
  if (!m || m.abort) return;
  const out = classify(m.input);
  postMessage({ id: m.id, ok: true, output: out, model: 'lexicon-efk1-v1' });
};

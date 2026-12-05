// engines/echo.js — minimal SRP-1 Worker engine answering sr/primitive.noul@1.
onmessage = (e) => {
  const m = e.data;
  if (!m || m.abort) return;
  const text = String(m.input || '').toLowerCase();
  const noul = /\bhello\b/.test(text) ? 0.92 : 0.08;
  postMessage({ id: m.id, ok: true, output: { noul }, model: 'template-echo-v1' });
};

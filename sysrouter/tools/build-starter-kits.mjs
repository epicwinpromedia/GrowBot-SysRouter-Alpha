#!/usr/bin/env node
// build-starter-kits.mjs — builds the 3 bundled EFK-1 starter .gbface kits with real 256x256
// RGBA PNG frames and verifies each through src/validator.js (EFK-1 §9.3). Zero dependencies.
//   node sysrouter/tools/build-starter-kits.mjs

import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { EFK1_EMOTES, EFK1_NON_BASE_IDS, crc32, buildZip, validateFaceKit } from '../src/validator.js';

const OUT_DIR = new URL('../ext/emote/content/facekit/', import.meta.url).pathname;
mkdirSync(OUT_DIR, { recursive: true });

const W = 256, H = 256;

function encodePng(rgba) {
  const chunk = (type, data) => {
    const b = new Uint8Array(12 + data.length);
    const dv = new DataView(b.buffer);
    dv.setUint32(0, data.length, false);
    for (let i = 0; i < 4; i++) b[4 + i] = type.charCodeAt(i);
    b.set(data, 8);
    dv.setUint32(8 + data.length, crc32(b.subarray(4, 8 + data.length)), false);
    return b;
  };
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, W, false); dv.setUint32(4, H, false);
  ihdr[8] = 8; ihdr[9] = 6;
  const raw = new Uint8Array(H * (1 + W * 4));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 4)] = 0;
    raw.set(rgba.subarray(y * W * 4, (y + 1) * W * 4), y * (1 + W * 4) + 1);
  }
  const idat = new Uint8Array(deflateSync(raw, { level: 6 }));
  const parts = [sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let pos = 0;
  for (const p of parts) { out.set(p, pos); pos += p.length; }
  return out;
}

function drawCircle(buf, cx, cy, r, col) {
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(W - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(H - 1, Math.ceil(cy + r));
  const r2 = r * r;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r2) {
        const i = (y * W + x) * 4;
        buf[i] = col[0]; buf[i + 1] = col[1]; buf[i + 2] = col[2]; buf[i + 3] = col[3];
      }
    }
  }
}

function drawRect(buf, x, y, w, h, col) {
  const x0 = Math.max(0, Math.floor(x)), x1 = Math.min(W - 1, Math.floor(x + w));
  const y0 = Math.max(0, Math.floor(y)), y1 = Math.min(H - 1, Math.floor(y + h));
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      const i = (yy * W + xx) * 4;
      buf[i] = col[0]; buf[i + 1] = col[1]; buf[i + 2] = col[2]; buf[i + 3] = col[3];
    }
  }
}

function renderFacePng(style, emoName, frameIdx, totalFrames) {
  const buf = new Uint8Array(W * H * 4);
  const pal = style === 'oled'
    ? { bg: [9, 13, 20, 255], fg: [56, 232, 255, 255], acc: [255, 196, 64, 255], blush: [255, 100, 140, 255] }
    : style === 'kawaii'
      ? { bg: [255, 241, 246, 255], fg: [68, 45, 76, 255], acc: [255, 122, 168, 255], blush: [255, 160, 190, 255] }
      : { bg: [18, 24, 16, 255], fg: [148, 232, 92, 255], acc: [240, 210, 72, 255], blush: [232, 110, 92, 255] };
  drawRect(buf, 0, 0, W, H, pal.bg);

  const phase = totalFrames > 1 ? (frameIdx / totalFrames) * Math.PI * 2 : 0;
  const bob = Math.round(Math.sin(phase) * (emoName === 'shake' ? 8 : 4));
  const shakeX = emoName === 'shake' || emoName === 'scared' ? Math.round(Math.cos(phase * 2) * 7) : 0;

  // Eyes
  const eyeY = 104 + bob;
  const lx = 84 + shakeX, rx = 172 + shakeX;
  if (emoName === 'wink') {
    drawCircle(buf, lx, eyeY, 20, pal.fg);
    drawRect(buf, rx - 22, eyeY - 4, 44, 8, pal.fg);
  } else if (emoName === 'happy' || emoName === 'love' || emoName === 'sparkle') {
    drawCircle(buf, lx, eyeY, 22, pal.fg);
    drawCircle(buf, rx, eyeY, 22, pal.fg);
    drawCircle(buf, lx, eyeY + 10, 16, pal.bg);
    drawCircle(buf, rx, eyeY + 10, 16, pal.bg);
    drawCircle(buf, lx - 32, eyeY + 30, 12, pal.blush);
    drawCircle(buf, rx + 32, eyeY + 30, 12, pal.blush);
    if (emoName === 'sparkle') {
      drawRect(buf, 124, 34 + bob, 8, 28, pal.acc);
      drawRect(buf, 114, 44 + bob, 28, 8, pal.acc);
    }
  } else if (emoName === 'grumpy') {
    drawRect(buf, lx - 22, eyeY - 8, 44, 16, pal.fg);
    drawRect(buf, rx - 22, eyeY - 8, 44, 16, pal.fg);
    drawRect(buf, lx - 10, eyeY - 22, 34, 8, pal.acc);
    drawRect(buf, rx - 24, eyeY - 22, 34, 8, pal.acc);
  } else if (emoName === 'sad' || emoName === 'sigh') {
    drawCircle(buf, lx, eyeY + 6, 18, pal.fg);
    drawCircle(buf, rx, eyeY + 6, 18, pal.fg);
    drawCircle(buf, lx - 16, eyeY + 34 + Math.abs(bob), 7, pal.acc);
  } else if (emoName === 'alert') {
    drawCircle(buf, lx, eyeY, 24, pal.acc);
    drawCircle(buf, rx, eyeY, 24, pal.acc);
    drawCircle(buf, lx, eyeY, 9, pal.bg);
    drawCircle(buf, rx, eyeY, 9, pal.bg);
    drawRect(buf, 122, 26, 12, 30, pal.blush);
    drawRect(buf, 122, 62, 12, 10, pal.blush);
  } else {
    const blink = emoName === 'idle' && frameIdx === totalFrames - 1;
    if (blink) {
      drawRect(buf, lx - 20, eyeY - 3, 40, 6, pal.fg);
      drawRect(buf, rx - 20, eyeY - 3, 40, 6, pal.fg);
    } else {
      drawCircle(buf, lx, eyeY, emoName === 'scared' ? 24 : 20, pal.fg);
      drawCircle(buf, rx, eyeY, emoName === 'curious' ? 26 : (emoName === 'scared' ? 24 : 20), pal.fg);
      drawCircle(buf, lx + 6, eyeY - 6, 6, pal.bg);
      drawCircle(buf, rx + 6, eyeY - 6, 6, pal.bg);
    }
  }

  // Mouth
  const my = 172 + bob;
  if (emoName === 'happy' || emoName === 'love' || emoName === 'sparkle' || emoName === 'wink') {
    drawCircle(buf, 128 + shakeX, my, 24, pal.fg);
    drawRect(buf, 100 + shakeX, my - 26, 56, 26, pal.bg);
  } else if (emoName === 'sad' || emoName === 'grumpy') {
    drawCircle(buf, 128 + shakeX, my + 16, 22, pal.fg);
    drawRect(buf, 102 + shakeX, my + 16, 52, 26, pal.bg);
  } else if (emoName === 'whistle' || emoName === 'sigh' || emoName === 'scared') {
    drawCircle(buf, 128 + shakeX, my, emoName === 'whistle' ? 11 : 18, pal.fg);
    drawCircle(buf, 128 + shakeX, my, emoName === 'whistle' ? 5 : 10, pal.bg);
  } else {
    drawRect(buf, 104 + shakeX, my - 4, 48, 8, pal.fg);
  }

  return encodePng(buf);
}

const KITS = [
  { file: 'growbot-oled.gbface', name: 'GrowBot OLED', style: 'oled', pixelated: false },
  { file: 'kawaii-pastel.gbface', name: 'Kawaii Pastel', style: 'kawaii', pixelated: false },
  { file: 'retro-pixel.gbface', name: 'Retro Pixel', style: 'retro', pixelated: true }
];

const summary = [];
for (const k of KITS) {
  const entries = {};
  for (const id of EFK1_NON_BASE_IDS) {
    entries[id] = { fps: 8, switch: 'momentary', holdMs: 2200 };
  }
  const kitJson = {
    standard: 'efk/1',
    name: k.name,
    version: '1.0.0',
    author: 'GrowBot Starter Kit',
    license: 'CC-BY-NC-4.0',
    pixelated: k.pixelated,
    baseline: { fps: 6 },
    entries
  };
  const files = [
    { name: 'kit.json', data: new TextEncoder().encode(JSON.stringify(kitJson, null, 2)) },
    { name: 'preview.png', data: renderFacePng(k.style, 'happy', 0, 2) }
  ];
  for (const emo of EFK1_EMOTES) {
    const frames = emo.category === 'baseline' ? 3 : 2;
    for (let i = 0; i < frames; i++) {
      const nn = String(i + 1).padStart(2, '0');
      files.push({ name: `faces/${emo.id}/${nn}.png`, data: renderFacePng(k.style, emo.name, i, frames) });
    }
  }
  const zip = buildZip(files);
  const res = await validateFaceKit(zip);
  if (!res.ok) {
    console.error('FAIL', k.file, res.errors);
    process.exit(1);
  }
  writeFileSync(OUT_DIR + k.file, zip);
  summary.push({ file: 'content/facekit/' + k.file, hash: res.hash, bytes: zip.length });
  console.log(`BUILT ${k.file}  ${zip.length} B  hash=${res.hash}`);
}
console.log(JSON.stringify(summary, null, 2));

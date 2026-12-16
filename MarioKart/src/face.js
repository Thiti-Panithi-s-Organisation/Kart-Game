// A driver's face drawn flat on a 2D canvas, from their look ids: for the minimap, the racers list
// and the picker's player tags. No three.js here, so it is cheap to draw every frame.

import { colorHex, readLook } from './character.js';

const css = (hex) => `#${hex.toString(16).padStart(6, '0')}`;
const INK = '#1a1626';

function eye(ctx, x, y, r) {
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = INK;
  ctx.beginPath(); ctx.arc(x, y + r * 0.1, r * 0.5, 0, Math.PI * 2); ctx.fill();
}

// The head's outline, centred on 0, 0 with a radius of about 1.
const BODIES = {
  blob: (ctx) => ctx.ellipse(0, 0.05, 0.85, 0.98, 0, 0, Math.PI * 2),
  bean: (ctx) => ctx.roundRect(-0.68, -0.98, 1.36, 2, 0.68),
  cube: (ctx) => ctx.roundRect(-0.9, -0.82, 1.8, 1.7, 0.36),
  round: (ctx) => ctx.ellipse(0, 0.08, 1, 0.86, 0, 0, Math.PI * 2),
};

const EYES = {
  one: (ctx) => eye(ctx, 0, -0.1, 0.36),
  two: (ctx) => { eye(ctx, -0.3, -0.1, 0.24); eye(ctx, 0.3, -0.1, 0.24); },
  three: (ctx) => { eye(ctx, -0.4, -0.05, 0.2); eye(ctx, 0, -0.18, 0.2); eye(ctx, 0.4, -0.05, 0.2); },
  visor(ctx) {
    ctx.fillStyle = INK; ctx.beginPath(); ctx.roundRect(-0.6, -0.32, 1.2, 0.36, 0.18); ctx.fill();
    ctx.fillStyle = '#00e5ff'; ctx.fillRect(-0.42, -0.16, 0.84, 0.06);
  },
  sleepy(ctx, skin) {
    for (const x of [-0.3, 0.3]) {
      eye(ctx, x, -0.1, 0.24);
      ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(x, -0.1, 0.27, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 0.06; ctx.beginPath(); ctx.moveTo(x - 0.26, -0.1); ctx.lineTo(x + 0.26, -0.1); ctx.stroke();
    }
  },
  grumpy(ctx) {
    eye(ctx, -0.3, -0.05, 0.22); eye(ctx, 0.3, -0.05, 0.22);
    ctx.strokeStyle = INK; ctx.lineWidth = 0.13; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-0.55, -0.42); ctx.lineTo(-0.12, -0.26); ctx.moveTo(0.55, -0.42); ctx.lineTo(0.12, -0.26); ctx.stroke();
  },
  specs(ctx) {
    eye(ctx, -0.3, -0.1, 0.18); eye(ctx, 0.3, -0.1, 0.18);
    ctx.strokeStyle = '#d4a017'; ctx.lineWidth = 0.08;
    ctx.beginPath(); ctx.arc(-0.3, -0.1, 0.26, 0, Math.PI * 2); ctx.moveTo(0.56, -0.1); ctx.arc(0.3, -0.1, 0.26, 0, Math.PI * 2);
    ctx.moveTo(-0.04, -0.12); ctx.lineTo(0.04, -0.12); ctx.stroke();
  },
};

const MOUTHS = {
  smile(ctx) { ctx.beginPath(); ctx.arc(0, 0.3, 0.22, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke(); },
  frown(ctx) { ctx.beginPath(); ctx.arc(0, 0.62, 0.2, 1.2 * Math.PI, 1.8 * Math.PI); ctx.stroke(); },
  flat(ctx) { ctx.beginPath(); ctx.moveTo(-0.15, 0.47); ctx.lineTo(0.15, 0.47); ctx.stroke(); },
  grin(ctx) { ctx.fillStyle = '#5a1f2e'; ctx.beginPath(); ctx.arc(0, 0.36, 0.24, 0, Math.PI); ctx.fill(); },
  ooh(ctx) { ctx.fillStyle = '#5a1f2e'; ctx.beginPath(); ctx.ellipse(0, 0.48, 0.1, 0.13, 0, 0, Math.PI * 2); ctx.fill(); },
  none() {},
};

// top: y of the top of the head.
const HATS = {
  antenna(ctx, c, top) {
    ctx.strokeStyle = INK; ctx.lineWidth = 0.08; ctx.beginPath(); ctx.moveTo(0, top); ctx.lineTo(0, top - 0.4); ctx.stroke();
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(0, top - 0.45, 0.17, 0, Math.PI * 2); ctx.fill();
  },
  cap(ctx, c, top) {
    ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(0, top + 0.25, 0.75, 0.45, 0, Math.PI, 0); ctx.fill();
    ctx.fillRect(-0.15, top + 0.18, 0.95, 0.12);
  },
  beanie(ctx, c, top) {
    ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(0, top + 0.35, 0.82, 0.55, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#fff6e6'; ctx.fillRect(-0.85, top + 0.28, 1.7, 0.16);
    ctx.beginPath(); ctx.arc(0, top - 0.22, 0.16, 0, Math.PI * 2); ctx.fill();
  },
  crown(ctx, c, top) {
    ctx.fillStyle = c; ctx.beginPath();
    ctx.moveTo(-0.5, top + 0.15); ctx.lineTo(-0.5, top - 0.25); ctx.lineTo(-0.25, top - 0.05); ctx.lineTo(0, top - 0.32);
    ctx.lineTo(0.25, top - 0.05); ctx.lineTo(0.5, top - 0.25); ctx.lineTo(0.5, top + 0.15); ctx.fill();
  },
  horns(ctx, c, top) {
    ctx.fillStyle = c;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(s * 0.35, top + 0.2); ctx.lineTo(s * 0.75, top - 0.35); ctx.lineTo(s * 0.62, top + 0.25); ctx.fill();
    }
  },
  propeller(ctx, c, top) {
    ctx.fillStyle = '#ff3d4a'; ctx.beginPath(); ctx.ellipse(0, top + 0.15, 0.55, 0.32, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = c; ctx.fillRect(-0.6, top - 0.3, 1.2, 0.1); ctx.fillRect(-0.04, top - 0.3, 0.08, 0.3);
  },
  headphones(ctx, c, top) {
    ctx.strokeStyle = INK; ctx.lineWidth = 0.12;
    ctx.beginPath(); ctx.arc(0, 0, 0.95, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    ctx.fillStyle = c;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.roundRect(s * 0.95 - 0.17, -0.3, 0.34, 0.5, 0.15); ctx.fill(); }
  },
  bow(ctx, c, top) {
    ctx.fillStyle = c; ctx.save(); ctx.translate(0.35, top + 0.05); ctx.rotate(-0.35); ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(-0.4, -0.25); ctx.lineTo(-0.4, 0.25); ctx.closePath();
    ctx.moveTo(0, 0); ctx.lineTo(0.4, -0.25); ctx.lineTo(0.4, 0.25); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, 0.11, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  },
  sprout(ctx, c, top) {
    ctx.strokeStyle = '#5a9e3a'; ctx.lineWidth = 0.08; ctx.beginPath(); ctx.moveTo(0, top + 0.05); ctx.lineTo(0, top - 0.35); ctx.stroke();
    ctx.fillStyle = c;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 0.2, top - 0.38, 0.22, 0.1, s * -0.5, 0, Math.PI * 2); ctx.fill(); }
  },
  none() {},
};

// Draws the face centred on x, y, about size pixels across (the hat sticks out above).
export function drawFace(ctx, look, x, y, size) {
  look = readLook(look, '');
  const skin = css(colorHex(look.skin) ?? 0xb79ced);
  const accent = css(colorHex(look.hatColor) ?? 0xffc93c);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 2.2, size / 2.2);
  ctx.beginPath();
  (BODIES[look.body] || BODIES.blob)(ctx);
  ctx.fillStyle = skin;
  ctx.fill();
  ctx.lineWidth = 0.12;
  ctx.strokeStyle = INK;
  ctx.stroke();
  (EYES[look.eyes] || EYES.one)(ctx, skin);
  ctx.strokeStyle = INK; ctx.lineWidth = 0.09; ctx.lineCap = 'round';
  (MOUTHS[look.mouth] || MOUTHS.smile)(ctx);
  const top = look.body === 'cube' ? -0.82 : look.body === 'round' ? -0.78 : -0.95;
  (HATS[look.hat] || HATS.none)(ctx, accent, top);
  ctx.restore();
}

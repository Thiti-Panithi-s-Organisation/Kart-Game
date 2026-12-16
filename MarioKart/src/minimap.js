// The minimap: the whole track from above, with a marker for every racer.
// It knows nothing about karts or the network: give draw() a plain list of markers,
//   { x, z, heading, look, color, you, stale }
// look (character.js) draws the racer's own face: their body, skin, eyes and hat, in a ring of
// color with a notch pointing the way they face. Without a look it is a dot (or an arrow for you).
// you marks a player on this computer (drawn on top, bigger), and stale marks
// a racer whose updates have stopped arriving (a laggy or dropped remote player: drawn faded).
// The map is drawn once per track; each frame only the markers are drawn over it.
// It is laid out like the map's picture on the vote screen (and the drawing it came from).

import { ROAD, TUNNEL_HEIGHT } from './track.js';
import { colorHex } from './character.js';

const BOX = 200; // the longer side, in CSS pixels
const PAD = 10;
const YOU = '#ff8a5c';
const OTHER = '#3d8bff';

export function createMinimap(canvas) {
  const g = canvas.getContext('2d');
  const base = document.createElement('canvas'); // the track, drawn once
  let place = null; // world (x, z) to canvas pixels
  let ratio = 1;

  function load(track) {
    ratio = Math.min(2, window.devicePixelRatio || 1);
    // Fit everything that is drawn: the road and every side route.
    const all = [track.samples, ...track.branches.map((b) => b.samples)].flat();
    const xs = all.map((p) => -p.x);
    const ys = all.map((p) => -p.z);
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const scale = (BOX - PAD * 2) / Math.max(right - left, bottom - top, 1);
    const width = Math.round((right - left) * scale + PAD * 2);
    const height = Math.round((bottom - top) * scale + PAD * 2);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.width = base.width = width * ratio;
    canvas.height = base.height = height * ratio;
    place = (x, z) => [(PAD + (-x - left) * scale) * ratio, (PAD + (-z - top) * scale) * ratio];
    const px = (metres, least) => Math.max(least, metres * scale) * ratio;

    const b = base.getContext('2d');
    b.clearRect(0, 0, base.width, base.height);
    b.lineJoin = b.lineCap = 'round';
    const line = (points, width, color, closed = false) => {
      b.lineWidth = width;
      b.strokeStyle = color;
      b.beginPath();
      for (const p of points) b.lineTo(...place(p.x, p.z));
      if (closed) b.closePath();
      b.stroke();
    };

    for (const m of track.mountains) {
      b.fillStyle = m.hill ? '#9bd47a66' : '#c98b5a66';
      b.beginPath();
      b.arc(...place(m.x, m.z), px(m.foot, 3), 0, Math.PI * 2);
      b.fill();
    }
    for (const c of track.canyons) {
      // Wide enough to read as a gap, not wider than it really is.
      for (let i = 1; i < c.samples.length; i++) {
        line([c.samples[i - 1], c.samples[i]], px(c.samples[i].hw * 2, 2), c.water ? '#5fb0f0' : '#8a5a3c');
      }
    }

    const road = px(ROAD * 2, 3);
    // Side routes first, so the main road sits on top where they meet. Tunnels are dashed.
    for (const br of track.branches) {
      const color = br.surface === 'dirt' ? '#c08a55' : '#8a8499';
      line(br.samples, road * 0.8 + 2 * ratio, '#2d2a3a');
      let run = [];
      let under = null;
      const flush = () => {
        b.setLineDash(under ? [3 * ratio, 3 * ratio] : []);
        line(run, road * 0.8, color);
        b.setLineDash([]);
      };
      for (const p of br.samples) {
        const now = br.groundAt(p.at) <= -TUNNEL_HEIGHT;
        if (under !== null && now !== under) { run.push(p); flush(); run = [p]; } else run.push(p);
        under = now;
      }
      flush();
    }
    line(track.samples, road + 2 * ratio, '#2d2a3a', true);
    line(track.samples, road, '#fff6e6', true);

    // The start line, across the road.
    const s = track.samples[0];
    const half = Math.max(ROAD, 5 / scale);
    b.lineWidth = 2 * ratio;
    b.strokeStyle = '#d9531e';
    b.beginPath();
    b.moveTo(...place(s.x - s.rx * half, s.z - s.rz * half));
    b.lineTo(...place(s.x + s.rx * half, s.z + s.rz * half));
    b.stroke();
  }

  function draw(markers) {
    if (!place) return;
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.drawImage(base, 0, 0);
    const order = [...markers].sort((a, b) => !!a.you - !!b.you); // yours last, so never hidden
    for (const r of order) {
      const [x, y] = place(r.x, r.z);
      g.globalAlpha = r.stale ? 0.35 : 1;
      if (r.look) face(g, x, y, r, ratio);
      else dot(g, x, y, r, ratio);
    }
    g.globalAlpha = 1;
  }

  return { load, draw };
}

const css = (id, fallback) => { const h = colorHex(id); return h === null ? fallback : `#${h.toString(16).padStart(6, '0')}`; };
const INK = '#2d2a3a';

// A plain marker: an arrow for you, a dot for anyone else.
function dot(g, x, y, r, ratio) {
  g.fillStyle = r.color || (r.you ? YOU : OTHER);
  g.strokeStyle = INK;
  g.lineWidth = 1.5 * ratio;
  g.beginPath();
  if (r.you) {
    const size = 8 * ratio;
    const fx = -Math.sin(r.heading);
    const fy = -Math.cos(r.heading);
    g.moveTo(x + fx * size, y + fy * size);
    g.lineTo(x - fx * size * 0.6 - fy * size * 0.6, y - fy * size * 0.6 + fx * size * 0.6);
    g.lineTo(x - fx * size * 0.25, y - fy * size * 0.25);
    g.lineTo(x - fx * size * 0.6 + fy * size * 0.6, y - fy * size * 0.6 - fx * size * 0.6);
    g.closePath();
  } else g.arc(x, y, 4.5 * ratio, 0, Math.PI * 2);
  g.fill();
  g.stroke();
}

// The racer's face, drawn small and always upright, so it reads at a glance.
function face(g, x, y, r, ratio) {
  const look = r.look;
  const R = (r.you ? 10 : 7.5) * ratio; // the ring
  const ring = r.color || (r.you ? YOU : OTHER);
  const fx = -Math.sin(r.heading);
  const fy = -Math.cos(r.heading);

  // The notch: which way they are going.
  g.fillStyle = ring;
  g.strokeStyle = INK;
  g.lineWidth = 1.5 * ratio;
  g.beginPath();
  g.moveTo(x + fx * R * 1.55, y + fy * R * 1.55);
  g.lineTo(x + fy * R * 0.7, y - fx * R * 0.7);
  g.lineTo(x - fy * R * 0.7, y + fx * R * 0.7);
  g.closePath();
  g.fill();
  g.stroke();

  // The ring, and the head in it.
  g.beginPath();
  g.arc(x, y, R, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  const h = R * 0.72;
  g.save();
  g.beginPath();
  g.arc(x, y, R - 1.5 * ratio, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = '#fff6e6';
  g.fill();
  g.fillStyle = css(look.skin, '#b79ced');
  g.beginPath();
  if (look.body === 'cube') g.roundRect(x - h, y - h * 0.8, h * 2, h * 2, h * 0.35);
  else if (look.body === 'bean') g.ellipse(x, y + h * 0.15, h * 0.8, h * 1.1, 0, 0, Math.PI * 2);
  else g.arc(x, y + h * 0.2, look.body === 'round' ? h * 1.05 : h * 0.95, 0, Math.PI * 2);
  g.fill();

  // Eyes.
  const eye = (ex, size) => {
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(x + ex, y + h * 0.05, size, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = INK;
    g.beginPath();
    g.arc(x + ex, y + h * 0.1, size * 0.5, 0, Math.PI * 2);
    g.fill();
  };
  if (look.eyes === 'visor') {
    g.fillStyle = INK;
    g.beginPath();
    g.roundRect(x - h * 0.75, y - h * 0.2, h * 1.5, h * 0.45, h * 0.2);
    g.fill();
  } else if (look.eyes === 'two') { eye(-h * 0.35, h * 0.28); eye(h * 0.35, h * 0.28); }
  else if (look.eyes === 'three') { eye(-h * 0.5, h * 0.22); eye(0, h * 0.25); eye(h * 0.5, h * 0.22); }
  else eye(0, h * 0.42);

  // The hat, on top.
  g.fillStyle = css(look.hatColor, '#ffc93c');
  g.strokeStyle = g.fillStyle;
  g.lineWidth = Math.max(1, h * 0.18);
  const top = y - h * 0.75;
  g.beginPath();
  if (look.hat === 'cap' || look.hat === 'beanie') {
    g.arc(x, top + h * 0.2, h * 0.85, Math.PI, 0);
    g.fill();
  } else if (look.hat === 'crown') {
    g.moveTo(x - h * 0.7, top + h * 0.2);
    for (let i = 0; i <= 4; i++) g.lineTo(x - h * 0.7 + i * h * 0.35, top + (i % 2 ? -h * 0.05 : -h * 0.45));
    g.lineTo(x + h * 0.7, top + h * 0.2);
    g.closePath();
    g.fill();
  } else if (look.hat === 'horns') {
    for (const side of [-1, 1]) {
      g.moveTo(x + side * h * 0.35, top + h * 0.15);
      g.lineTo(x + side * h * 0.8, top - h * 0.5);
      g.lineTo(x + side * h * 0.75, top + h * 0.3);
    }
    g.fill();
  } else if (look.hat === 'antenna') {
    g.moveTo(x, top + h * 0.1);
    g.lineTo(x, top - h * 0.3);
    g.stroke();
    g.beginPath();
    g.arc(x, top - h * 0.4, h * 0.22, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

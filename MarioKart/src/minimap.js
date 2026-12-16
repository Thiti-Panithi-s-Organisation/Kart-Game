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
import { drawFace } from './face.js';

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
  g.save();
  g.beginPath();
  g.arc(x, y, R - 1.5 * ratio, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = '#fff6e6';
  g.fill();
  drawFace(g, look, x, y + R * 0.15, R * 1.7);
  g.restore();
}

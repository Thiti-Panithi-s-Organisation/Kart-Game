// The maps you can vote for: two built in, plus the ones you draw.
// A map is { id, name, points, ramps?, loops?, biome? }. Points are [x, z] in metres, in driving order.

import { createTrack } from './track.js';

const KEY = 'kart-maps';
const MIN_CORNER = 18; // tightest corner, as a radius in metres
const MIN_GAP = 30; // how far apart two pieces of road must be
const METRES_PER_PIXEL = 1.7;
const MIN_LENGTH = 700;
const MAX_STRETCH = 3; // how much a cramped drawing may be enlarged

// Helpers for drawing big maps in code.
const line = (a, b, step = 20) => { // evenly spaced, so the smooth curve does not overshoot
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
  return Array.from({ length: n }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
};
// Part of a circle, from one angle to another in degrees (0 = +x, 90 = +z).
const arc = (cx, cz, r, from, to, step = 18) => {
  const n = Math.max(2, Math.round((Math.abs(to - from) * Math.PI * r) / 180 / step));
  return Array.from({ length: n }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
  });
};

export const BUILT_IN = [
  {
    id: 'loop',
    name: 'Lollipop Loop',
    biome: 'meadow',
    ramps: [{ at: 340, type: 'kicker' }, { at: 825, type: 'ramp' }, { at: 1145, type: 'curve' }, { at: 1760, type: 'ramp' }],
    points: [
      [0, 0], [0, 90], [10, 170], [50, 215], [105, 205], [130, 160], [125, 105],
      [150, 65], [200, 60], [235, 95], [235, 150], [265, 195], [320, 200],
      [360, 165], [360, 110], [330, 65], [325, 15], [355, -30], [350, -85],
      [305, -115], [255, -100], [215, -60], [165, -35], [110, -45], [85, -85],
      [100, -135], [145, -165], [150, -215], [110, -250], [55, -245], [15, -205],
      [0, -140], [0, -70],
    ],
  },
  {
    id: 'tour',
    name: 'The Long Way Home',
    biome: 'forest',
    points: [
      [0, 0], [0, 120], [0, 240], [30, 340], [120, 380], [210, 340], [240, 250],
      [240, 150], [290, 80], [380, 70], [450, 130], [460, 230], [440, 330],
      [480, 420], [570, 450], [680, 430], [760, 370], [770, 270], [700, 200],
      [610, 180], [580, 100], [640, 30], [740, 20], [820, -40], [830, -140],
      [760, -210], [650, -210], [560, -160], [460, -150], [370, -190],
      [350, -290], [420, -370], [530, -380], [640, -410], [670, -500],
      [600, -580], [490, -590], [380, -560], [280, -510], [230, -420],
      [220, -310], [180, -230], [100, -220], [30, -190], [0, -110],
    ],
  },
  {
    // Big and dramatic: long straights, switchback hairpins, mega jumps and two cliffs to glide off.
    id: 'skyway',
    name: 'Sky Canyon Rally',
    biome: 'canyon',
    points: [
      ...line([0, -100], [0, 940]),
      ...arc(40, 940, 40, 180, 0), // hairpin 1
      ...line([80, 940], [160, 600]),
      ...arc(260, 600, 100, 180, 270), // sweep onto the canyon straight
      ...line([260, 500], [1100, 500]),
      ...arc(1100, 620, 120, -90, 0), // turn north
      ...line([1220, 620], [1220, 1100]),
      ...arc(1190, 1100, 30, 0, 180), // switchback hairpins
      ...line([1160, 1100], [1160, 900]),
      ...arc(1130, 900, 30, 0, -180),
      ...line([1100, 900], [1100, 1250]),
      ...arc(1000, 1250, 100, 0, 90), // turn west
      ...line([1000, 1350], [700, 1350]),
      ...arc(700, 1280, 70, 90, 150, 20), // S-bends
      ...arc(580, 1350, 70, -30, -150, 20),
      ...arc(460, 1280, 70, 30, 90, 20),
      ...line([460, 1350], [-160, 1350]),
      ...arc(-160, 1250, 100, 90, 180), // turn south
      ...line([-260, 1250], [-260, -100]),
      ...arc(-130, -100, 130, 180, 360), // big U back to the start
    ],
    loops: [{ near: [0, 140] }, { near: [1010, 500] }],
    // Five huge ones: four jumps over river canyons, each wider than the last, and a cliff to glide off.
    ramps: [
      { near: [0, 400], type: 'canyon', gap: 80 },
      { near: [430, 500], type: 'cliff', height: 16, length: 300 },
      { near: [1220, 660], type: 'canyon', gap: 95, height: 14, landHeight: 6 },
      { near: [400, 1350], type: 'canyon', gap: 110, launch: 55, height: 18, landHeight: 6 },
      { near: [-260, 1030], type: 'canyon', gap: 130, launch: 70, height: 22, landHeight: 6, depth: 60 },
      // Curved jumps round the big sweeping corners
      { near: [190, 530], type: 'curve' },
      { near: [1180, 530], type: 'curve' },
      { near: [-220, -190], type: 'curve' },
    ],
  },
];

export function loadDrawn() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || [];
  } catch {
    return [];
  }
}

export function saveDrawn(maps) {
  localStorage.setItem(KEY, JSON.stringify(maps));
}

// Longer maps get fewer laps, so a race stays a sensible length.
export const lapsFor = (length) => Math.max(1, Math.min(3, Math.round(6000 / length)));

// --- Turning a drawing into a track ---

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function loopLength(pts) {
  return pts.reduce((sum, p, i) => sum + dist(p, pts[(i + 1) % pts.length]), 0);
}

// Evenly spaced points around the closed loop.
function resample(pts, count) {
  const gap = loopLength(pts) / count;
  const out = [];
  let walked = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const len = dist(a, b);
    while (out.length < count && out.length * gap <= walked + len) {
      const t = len ? (out.length * gap - walked) / len : 0;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    walked += len;
  }
  return out;
}

const smooth = (pts) => pts.map((p, i) => {
  const a = pts[(i - 1 + pts.length) % pts.length];
  const b = pts[(i + 1) % pts.length];
  return [p[0] / 2 + (a[0] + b[0]) / 4, p[1] / 2 + (a[1] + b[1]) / 4];
});

// Where the road crosses itself, or null.
function findCrossing(pts) {
  const n = pts.length;
  const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const [a, b, c, d] = [pts[i], pts[i + 1], pts[j], pts[(j + 1) % n]];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return a;
    }
  }
  return null;
}

// Finds a corner that is too tight, or two roads that are too close, at this scale.
function findProblem(pts, scale) {
  const n = pts.length;
  const gap = (loopLength(pts) / n) * scale;
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n];
    const b = pts[i];
    const c = pts[(i + 1) % n];
    const turn = Math.abs(Math.atan2(
      (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]),
      (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]),
    ));
    if (turn > 1e-6 && gap / turn < MIN_CORNER) return { spot: b, text: 'This corner is too tight.' };
    for (let j = i + 1; j < n; j++) {
      const along = Math.min(j - i, n - j + i) * gap;
      if (along > MIN_GAP * 2.5 && dist(b, pts[j]) * scale < MIN_GAP) {
        return { spot: b, text: 'These roads are too close together.' };
      }
    }
  }
  return null;
}

// stroke: [x, y] screen positions in the order they were drawn.
// Returns { points } ready for a map, or { error, spot } to show the artist.
export function fromDrawing(stroke) {
  const size = [0, 1].map((k) => {
    const v = stroke.map((p) => p[k]);
    return Math.max(...v) - Math.min(...v);
  });
  if (stroke.length < 8 || Math.max(...size) < 60) return { error: 'Draw a bigger loop!' };

  // People often stop a bit early or go past the start. Join the two ends where they come closest.
  const ends = Math.floor(stroke.length * 0.2);
  let best = { d: Infinity };
  for (let i = 0; i <= ends; i++) {
    for (let j = stroke.length - 1 - ends; j < stroke.length; j++) {
      const d = dist(stroke[i], stroke[j]);
      if (d < best.d || (d === best.d && j - i > best.j - best.i)) best = { d, i, j };
    }
  }
  const loop = stroke.slice(best.i, best.j + 1);
  if (best.d > loopLength(loop) * 0.25) {
    return { error: 'Finish your line where you started, to make a loop.', spot: stroke[stroke.length - 1] };
  }

  const count = Math.max(60, Math.min(260, Math.round(loopLength(loop) / 7)));
  let pts = resample(loop, count);
  for (let i = 0; i < 4; i++) pts = smooth(pts);
  const crossing = findCrossing(pts);
  if (crossing) return { error: 'Roads cannot cross here. Try again without crossing your line.', spot: crossing };

  // Round off the wobbles first. If that is not enough, make the whole map bigger.
  let problem = null;
  for (let stretch = 1; stretch <= MAX_STRETCH; stretch += 0.5) {
    let tidy = pts;
    for (let round = 0; round < 12; round++) {
      const scale = Math.max(METRES_PER_PIXEL * stretch, MIN_LENGTH / loopLength(tidy));
      const found = findProblem(tidy, scale);
      if (!found) return { points: toWorld(tidy, scale) };
      problem = found;
      for (let i = 0; i < 4; i++) tidy = smooth(tidy);
    }
  }
  return { error: `${problem.text} Give it more room.`, spot: problem.spot };
}

function toWorld(pts, scale) {
  const n = pts.length;
  const gap = (loopLength(pts) / n) * scale;
  const heading = (i) => {
    const a = pts[i % n];
    const b = pts[(i + 1) % n];
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  };
  // Put the start line at the beginning of the straightest piece.
  const ahead = Math.max(2, Math.round(90 / gap));
  let start = 0;
  let least = Infinity;
  for (let i = 0; i < n; i++) {
    let bend = 0;
    for (let k = 0; k < ahead; k++) {
      const d = heading(i + k + 1) - heading(i + k);
      bend += Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
    }
    if (bend < least) { least = bend; start = i; }
  }
  const first = pts[start];
  // Both directions flip, so a right turn in the drawing is a right turn on the road.
  return pts.map((_, i) => pts[(start + i) % n])
    .map(([x, y]) => [x - first[0], y - first[1]].map((v) => Math.round(-v * scale * 10) / 10));
}

const RAMP_DOTS = { kicker: '#ffe14d', ramp: '#22d3c5', mega: '#ff3d8b', whoops: '#ff9f1c', cliff: '#b16cff', curve: '#7cff4d', canyon: '#ff6a00' };

// Draws a small picture of a map.
export function drawPreview(canvas, map) {
  const track = createTrack(map);
  const xs = track.samples.map((p) => -p.x);
  const ys = track.samples.map((p) => -p.z);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const { width, height } = canvas;
  const pad = 18;
  const scale = Math.min((width - pad * 2) / (right - left), (height - pad * 2) / (bottom - top));
  const place = (p) => [
    width / 2 + (-p.x - (left + right) / 2) * scale,
    height / 2 + (-p.z - (top + bottom) / 2) * scale,
  ];
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, width, height);
  g.lineJoin = 'round';
  for (const [w, c] of [[12, '#fff6e6'], [8, '#6b6480']]) {
    g.lineWidth = w;
    g.strokeStyle = c;
    g.beginPath();
    track.samples.forEach((p) => g.lineTo(...place(p)));
    g.closePath();
    g.stroke();
  }
  const dot = (p, color, r) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(...place(p), r, 0, Math.PI * 2);
    g.fill();
  };
  for (const r of track.ramps) dot(track.pointAt(r.at), RAMP_DOTS[r.type], r.type === 'mega' || r.type === 'cliff' ? 7 : 5);
  for (const at of track.loops) dot(track.pointAt(at), '#ff8fab', 6);
  dot(track.samples[0], '#ff8a5c', 7);
  return track;
}

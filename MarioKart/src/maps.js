// The maps you can vote for: two built in, plus the ones you draw.
// A map is { id, name, points, ramps?, loops?, pads?, cubes?, biome? }. Points are [x, z] in metres, in driving order.

import { createTrack, RAMP_TYPES, WALL, PAD } from './track.js';
import { cubeRowsFor, CUBE_LANES } from './powers.js';

const KEY = 'kart-maps';
const MIN_CORNER = 18; // tightest corner, as a radius in metres
const MIN_GAP = 2 * WALL + 6; // how far apart two pieces of road must be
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

// A hairpin, like the one at the bottom of Monte Carlo's hill: a long straight into a turn so tight
// you nearly stop, then out down the other side. You arrive heading `dir` degrees (0 = +x, 90 = +z)
// at [x, z], go round a bend `r` metres from its middle (to the right, or to the left with left: true;
// `turn` degrees), and leave on a straight `out` metres long. turn 180 makes a symmetrical U, the two
// legs side by side. The legs are closer than two walls apart near the bend: the strip between them
// is a barrier (see CUT in track.js), so it cannot be cut.
const hairpin = ([x, z], dir, { r = 15, turn = 160, out = 110, left = false } = {}) => {
  const rad = (d) => (d * Math.PI) / 180;
  const k = left ? -1 : 1; // which way round
  const cx = x + Math.cos(rad(dir - 90 * k)) * r; // the middle of the bend
  const cz = z + Math.sin(rad(dir - 90 * k)) * r;
  const bend = arc(cx, cz, r, dir + 90 * k, dir + 90 * k - turn * k, 5);
  const end = [cx + Math.cos(rad(dir + 90 * k - turn * k)) * r, cz + Math.sin(rad(dir + 90 * k - turn * k)) * r];
  const away = rad(dir - turn * k);
  return [...bend, ...line(end, [end[0] + Math.cos(away) * out, end[1] + Math.sin(away) * out], 22)];
};

// Sky Canyon's great canyon: a meander west to east, its half width growing towards the east.
const canyonZ = (x) => 650 + 100 * Math.sin(x / 150);
const lerpTable = (table, v) => {
  for (let i = 1; i < table.length; i++) {
    if (v <= table[i][0]) {
      const [a, wa] = table[i - 1];
      const [b, wb] = table[i];
      const t = Math.max(0, (v - a) / (b - a));
      return wa + (wb - wa) * t * t * (3 - 2 * t);
    }
  }
  return table[table.length - 1][1];
};
const CANYON_W = [[-640, 8], [-560, 34], [-236, 43], [0, 48], [236, 50], [500, 40], [707, 30], [1000, 38], [1250, 26], [1340, 8]];
const canyonW = (x) => lerpTable(CANYON_W, x);
const CANYON = Array.from({ length: 67 }, (_, i) => -640 + i * 30);


export const BUILT_IN = [
  {
    id: 'loop',
    name: 'Lollipop Loop',
    biome: 'meadow',
    // Up the start straight, round the hairpin, and a kicker on the way out of it.
    ramps: [{ near: [52, 182], type: 'kicker' }, { near: [361, 112], type: 'ramp' }, { near: [261, -104], type: 'curve' }, { near: [1, -146], type: 'ramp' }],
    points: [
      [0, 0], [0, 90], [0, 170], [0, 205], ...hairpin([0, 240], 90),
      [95, 98], [150, 65], [200, 60], [235, 95], [235, 150], [265, 195], [320, 200],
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
      [0, 0], [0, 120], [0, 240], [0, 330], [0, 365], ...hairpin([0, 400], 90, { out: 75 }),
      [64, 309], [86, 292], [125, 281], [175, 268], [240, 250],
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
    // One great winding canyon anchors the map. The road jumps it once, swings along its north side
    // to a teardrop hairpin, plunges back over it on a bridge, wraps round its east tip, and comes
    // home off the Sky Ramp, a dash to the canyon's lip with a hairpin on the edge, Lookout Mesa, and a wavy road with curving jumps.
    id: 'skyway',
    name: 'Sky Canyon Rally',
    biome: 'canyon',
    canyons: [
      { points: CANYON.map((x) => [x, canyonZ(x), canyonW(x)]) },
      // Two rivers in shallow gullies, each crossed on a bridge
      { water: true, depth: 6, points: [[120, -520, 8], [110, -450, 13], [60, -250, 14], [130, -60, 14], [60, 150, 13], [120, 330, 12], [75, 520, 10], [65, 590, 6]] },
      { water: true, depth: 6, points: [[1140, 255, 6], [1180, 250, 12], [1350, 200, 14], [1550, 280, 14], [1750, 230, 13], [1950, 300, 12], [2010, 320, 6]] },
    ],
    // Free-flowing points: the spline through them does the curving. The straight runs are the
    // two crossings, which meet the canyon head on, and the 1 km Boost Run (its points sit on one line).
    points: [
      [-740, 40], [-690, 140], [-640, 240], // start
      [-540, 310], [-420, 330], [-300, 360], [-245, 410], [-236, 460],
      [-236, 520], [-236, 600], [-234, 680], // the canyon jump
      [-215, 770], [-150, 840], [-40, 870], [90, 880], [230, 905],
      [370, 960], [500, 1030], [620, 1105], [720, 1180], [790, 1210], [850, 1170], // the teardrop hairpin
      [862, 1060], [858, 960], [857, 820], [857, 700], [857, 600], [857, 500], [860, 400], // down, over the bridge
      [890, 320], [960, 290], [1060, 360], [1220, 480], [1390, 570],
      [1470, 690], [1430, 800], [1330, 860], // round the east tip
      [1380, 960], [1520, 1000], [1630, 945], [1690, 840], // the Sky Ramp: up into the clouds...
      [1704, 720], [1706, 600], [1706, 480], [1704, 360], [1700, 240], // ...and a long glide down, over a river
      [1698, 120], [1712, 0], [1760, -110], [1800, -240], [1770, -370], [1700, -470], // south, snaking...
      [1660, -590], [1610, -700], [1520, -780], [1410, -805], [1310, -775], [1240, -705], // ...and sweeping round...
      [1195, -609], [1091, -439], [987, -268], [883, -97], [779, 74], [675, 245],
      [545, 458], [520, 499], // ...into the Boost Run: 1 km of pads, dead straight to the canyon...
      // ...and a U-turn hairpin on its lip, both legs side by side: stand on the brakes...
      ...hairpin([503, 527], 121.4, { left: true, turn: 180, out: 60 }),
      [515, 432], [500, 385], [478, 335], [445, 297], [400, 280], // ...and south, away from the canyon crossing...
      [368, 283], [348, 302], [336, 332], [295, 366], [240, 376], [190, 357], [157, 318], [149, 270], [157, 240], // ...up round Lookout Mesa...
      [180, 225], [205, 215], [230, 191], // ...over the top and off the edge...
      [260, 162], [300, 120], [320, 40], [310, -70], // ...down to the plain...
      [290, -170], [180, -200], [60, -150], // ...west over the river...
      [-40, -105], [-240, -165], // ...and the waves
      [-430, -110], [-600, -60], [-720, -40],
    ],
    // The canyon crossing splits three ways: the jump in the middle, a bridge round to the left,
    // and a mineshaft to the right that dives under the rim, runs along the canyon floor and
    // climbs out the far side. Dirt down there: slower unless your racer is good off-road.
    splits: [
      {
        name: 'bridge', from: [-640, 240], to: [-150, 840], width: 5, padEvery: 55,
        via: [[-655, 335], [-615, 445], [-560, 555], [-520, 640], [-492, 712], [-455, 785], [-385, 832], [-285, 852]],
      },
      {
        name: 'mineshaft', from: [-330, 352], to: [230, 905], surface: 'dirt', width: 6.4,
        via: [[-262, 370], [-200, 400], [-150, 460], [-115, 528], [-88, 570], [-55, 614], [-24, 652], [8, 700],
          [52, 768], [102, 832], [165, 878]],
        heights: [[-220, 387, 0], [-88, 570, -44.9], [-9, 673, -44.9], [122, 849, 0]],
      },
    ],
    // Mine Mesa: the mine runs under it. Lookout Mesa: late in the lap the road spirals up its side,
    // crosses the top and launches off the far edge.
    mountains: [
      { x: -60, z: 420, height: 32, top: 80, foot: 120, bulge: [[188, 40]] },
      // Lookout Mesa, the one the road climbs. It sits well away from the canyon crossing: from its top
      // you could otherwise glide back down onto the start of the lap (see tools/skips.mjs).
      { x: 240, z: 270, height: 32, top: 80, foot: 120, bulge: [[188, 40]] },
      // Two rolling hills the road rides straight over: a big one on the way south, a small one near home.
      { x: 1765, z: -120, height: 16, top: 12, foot: 150, hill: true },
      { x: -575, z: -75, height: 8, top: 8, foot: 115, hill: true },
    ],
    heights: [
      [368, 283, 0], [149, 270, 25], [190, 220, 32], [228, 193, 32.5, 'gap'], [310, 100, 0],
      [1698, 120, 0, 'ground'], [1700, -470, 0], [-430, -110, 0, 'ground'], [-720, -40, 0],
    ],
    loops: [{ near: [-680, 160] }, { near: [857, 1000] }],
    strips: [{ from: [1138, -516], to: [618, 338] }],
    bridges: [{ near: [857, 600] }, { near: [90, -162] }, { near: [1700, 245] }],
    arches: [{ near: [230, 905] }, { near: [690, 220] }, { near: [-420, 330] }],
    // The canyon jump, the Sky Ramp, a mega ramp and jumps that curve with the road.
    ramps: [
      { near: [-236, 550], type: 'canyon', launch: 50, height: 15, landHeight: 6 },
      { near: [1700, 790], type: 'sky' },
      { near: [1470, 690], type: 'curve' },
      { near: [800, 40], type: 'mega' },
      { near: [-40, -105], type: 'curve' },
      { near: [-240, -165], type: 'curve' },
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

export const RAMP_DOTS = { kicker: '#ffe14d', ramp: '#22d3c5', mega: '#ff3d8b', whoops: '#ff9f1c', cliff: '#b16cff', curve: '#7cff4d', canyon: '#ff6a00', sky: '#ffffff' };
const LOOP_COLOR = '#ff8fab';
const PAD_COLOR = '#00e5ff';
export const CUBE_COLOR = '#ffffff';

// What a track has on it, in the form the map maker edits and a map saves.
export function itemsOf(track) {
  return {
    ramps: track.ramps.filter((r) => r.type !== 'canyon').map((r) => ({ at: r.at, type: r.type })),
    loops: [...track.loops],
    pads: track.pads.filter((p) => !p.strip).map((p) => ({ at: p.at, side: p.side })),
    cubes: cubeRowsFor(track),
  };
}

// How a track fits on a canvas: place(point) gives canvas [x, y]; scale is pixels per metre.
export function layout(canvas, track) {
  const xs = track.samples.map((p) => -p.x);
  const ys = track.samples.map((p) => -p.z);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const { width, height } = canvas;
  const pad = Math.max(18, width * 0.04);
  const scale = Math.min((width - pad * 2) / (right - left), (height - pad * 2) / (bottom - top));
  const place = (p) => [
    width / 2 + (-p.x - (left + right) / 2) * scale,
    height / 2 + (-p.z - (top + bottom) / 2) * scale,
  ];
  return { place, scale };
}

const rampLength = (r) => r.length ?? RAMP_TYPES[r.type].length;

// Draws a track and what is on it. ghost: { kind, at, side, type, ok } shows where a click would put something.
// highlight: an item to mark, like the one the eraser would take away.
export function paintMap(canvas, track, items, { ghost, highlight } = {}) {
  const { place, scale } = layout(canvas, track);
  const g = canvas.getContext('2d');
  const big = canvas.width > 400; // the map maker, not a vote card
  const road = Math.max(big ? 10 : 8, WALL * 2 * scale * 0.8);
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.lineJoin = g.lineCap = 'round';
  for (const [w, c] of [[road + 4, '#fff6e6'], [road, '#6b6480']]) {
    g.lineWidth = w;
    g.strokeStyle = c;
    g.beginPath();
    track.samples.forEach((p) => g.lineTo(...place(p)));
    g.closePath();
    g.stroke();
  }
  const at = (metres, side = 0) => {
    const p = track.pointAt(((metres % track.length) + track.length) % track.length);
    return place({ x: p.x + p.rx * side, z: p.z + p.rz * side });
  };
  const dot = (spot, color, r) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(...spot, r, 0, Math.PI * 2);
    g.fill();
  };
  const unit = Math.max(big ? 7 : 3, 3 * scale);

  const drawRamp = (r, color) => {
    g.strokeStyle = color;
    g.lineWidth = road * 0.75;
    g.beginPath();
    for (let d = 0; d <= rampLength(r); d += 3) g.lineTo(...at(r.at + d));
    g.stroke();
    dot(at(r.at), color, ['mega', 'cliff', 'sky'].includes(r.type) ? unit * 1.5 : unit * 1.1);
  };
  const drawLoop = (l, color) => {
    g.strokeStyle = color;
    g.lineWidth = big ? 4 : 3;
    g.beginPath();
    g.arc(...at(l), unit * 1.8, 0, Math.PI * 2);
    g.stroke();
  };
  const drawPad = (p, color) => {
    const [x, y] = at(p.at + 4.5, p.side);
    const s = Math.max(unit * 0.8, PAD.half * scale);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, y - s); g.lineTo(x + s, y); g.lineTo(x, y + s); g.lineTo(x - s, y);
    g.fill();
  };
  const drawCubes = (c, color) => {
    const s = Math.max(unit * 0.5, 1.6 * scale);
    g.fillStyle = color;
    g.strokeStyle = '#2d2a3a';
    g.lineWidth = 1.5;
    const lanes = big ? CUBE_LANES : [0];
    lanes.forEach((lane, i) => {
      const [x, y] = at(c, big ? lane : 0);
      const k = lanes.length > 1 ? 0.8 + 0.4 * (i === 1) : 1; // the middle box a little bigger, so a row reads as a row
      g.fillRect(x - s * k, y - s * k, s * k * 2, s * k * 2);
      g.strokeRect(x - s * k, y - s * k, s * k * 2, s * k * 2);
    });
  };
  const draw = { ramp: drawRamp, loop: drawLoop, pad: drawPad, cubes: drawCubes };

  for (const r of items.ramps) drawRamp(r, RAMP_DOTS[r.type]);
  for (const l of items.loops) drawLoop(l, LOOP_COLOR);
  for (const p of items.pads) drawPad(p, PAD_COLOR);
  for (const c of items.cubes) drawCubes(c, CUBE_COLOR);
  dot(place(track.samples[0]), '#ff8a5c', unit * 1.3); // the start line

  if (highlight) {
    g.globalAlpha = 0.85;
    draw[highlight.kind](highlight.item, '#e0335c');
    g.globalAlpha = 1;
  }
  if (ghost) {
    g.globalAlpha = 0.6;
    const color = ghost.ok ? '#ffffff' : '#e0335c';
    if (ghost.kind === 'ramp') drawRamp({ at: ghost.at, type: ghost.type }, ghost.ok ? RAMP_DOTS[ghost.type] : color);
    else draw[ghost.kind](ghost.kind === 'pad' ? { at: ghost.at, side: ghost.side } : ghost.at, color);
    g.globalAlpha = 1;
  }
  return { place, scale };
}

// Draws a small picture of a map.
export function drawPreview(canvas, map) {
  const track = createTrack(map);
  paintMap(canvas, track, itemsOf(track));
  return track;
}

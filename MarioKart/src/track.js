// Turns a map's points into a smooth closed road. The maps themselves are in maps.js.
// No graphics code in here.

export const ROAD = 8; // half the road width
export const WALL = 12; // distance from the middle of the road to the wall

// A map can list its ramps as metres after the start line, or as objects:
// { at: metres } or { near: [x, z] }, plus a type from RAMP_TYPES (default 'ramp').
// Without a list, ramps go wherever there is enough straight road to land on.
// length and height in metres; clear: how far past the end karts may still be flying.
export const RAMP_TYPES = {
  kicker: { length: 8, height: 1.4, clear: 40 },
  ramp: { length: 14, height: 3, clear: 110 },
  mega: { length: 34, height: 8, clear: 190 },
  curve: { length: 18, height: 3.6, clear: 70 }, // a ramp built round a bend: jump while you turn
  whoops: { length: 75, height: 1.5, humps: 3, clear: 25 }, // rolling bumps
  cliff: { length: 330, height: 11, rise: 110, lip: 14, clear: 130 }, // climb, plateau, then a drop
  // A huge ramp, a gap over a deep valley, and a ramp down on the far side. Fall short and you drop in.
  canyon: { launch: 42, height: 12, gap: 70, depth: 45, land: 70, landHeight: 7, clear: 40 },
};
export const RAMP_LENGTH = RAMP_TYPES.ramp.length;

// Boost pads: drive over one and it fires you forward. A map can list them as
// { near: [x, z], side } or { at, side } (side: metres right of the middle). Otherwise they are
// put on long straights, and every canyon jump gets two on its run-up.
export const PAD = { length: 9, half: 3.2, seconds: 1.2 };

// Loops: the road curls right over. You go in on the left side and come out on the right.
export const LOOP_RADIUS = 10;
export const LOOP_HALF_WIDTH = 3.5;
export const LOOP_SIDE = 4; // how far left it starts, and how far right it ends
const FUNNEL = 60; // metres before a loop where the road starts to narrow

const SPACING = 1.2; // metres between samples

function spline(a, b, c, d, t) {
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t
    + (3 * b - a - 3 * c + d) * t * t * t);
}

export function createTrack({ points, ramps, loops, pads }) {
  const n = points.length;
  const samples = [];
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => points[(i + k + n) % n]);
    const steps = Math.max(3, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / SPACING));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      samples.push({ x: spline(a[0], b[0], c[0], d[0], t), z: spline(a[1], b[1], c[1], d[1], t) });
    }
  }

  const count = samples.length;
  let length = 0;
  for (let i = 0; i < count; i++) {
    const p = samples[i];
    const next = samples[(i + 1) % count];
    const prev = samples[(i - 1 + count) % count];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz);
    p.tx = tx / len; // direction of travel
    p.tz = tz / len;
    p.rx = -p.tz; // points to the driver's right
    p.rz = p.tx;
    p.at = length; // distance from the start line
    length += Math.hypot(next.x - p.x, next.z - p.z);
  }

  // Closest place on the middle of the road to a position.
  function nearest(x, z) {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < count; i++) {
      const d = (samples[i].x - x) ** 2 + (samples[i].z - z) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    let result = null;
    for (const i of [(best - 1 + count) % count, best]) {
      const a = samples[i];
      const b = samples[(i + 1) % count];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len2 = dx * dx + dz * dz;
      const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / len2));
      const px = a.x + dx * t;
      const pz = a.z + dz * t;
      const dist = Math.hypot(x - px, z - pz);
      if (!result || dist < result.dist) {
        result = { x: px, z: pz, dist, tx: a.tx, tz: a.tz, at: (a.at + Math.sqrt(len2) * t) % length };
      }
    }
    return result;
  }

  // The spot on the middle of the road this many metres after the start line.
  function pointAt(at) {
    const i = samples.findIndex((s) => s.at > at);
    const a = samples[(i - 1 + count) % count];
    const b = samples[(i + count) % count];
    const t = (at - a.at) / ((i > 0 ? b.at : length) - a.at);
    return { ...a, x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
  }

  // Height of the ground. Most ramps curve up gently, then end in a drop.
  function groundAt(at) {
    const r = ramps.find((q) => at >= q.at && at <= q.at + q.length);
    if (!r) return 0;
    const d = at - r.at;
    const t = d / r.length;
    if (r.type === 'canyon') {
      if (d < r.launch) return r.height * (d / r.launch) ** 1.5;
      if (d < r.launch + r.gap) return -r.depth;
      return r.landHeight * (1 - (d - r.launch - r.gap) / r.land) ** 1.6;
    }
    if (r.type === 'whoops') return r.height * Math.sin(Math.PI * r.humps * t) ** 2;
    if (r.type === 'cliff') {
      if (d < r.rise) { const u = d / r.rise; return r.height * u * u * (3 - 2 * u); }
      const lip = d - (r.length - r.lip);
      return r.height + (lip > 0 ? 1.4 * (lip / r.lip) ** 1.5 : 0); // a little kick at the edge
    }
    return r.height * t ** 1.5;
  }

  // Sideways offset of the road ahead or behind, measured from a spot.
  function bendAt(at, from, to) {
    const a = pointAt(at);
    let bend = 0;
    for (let d = from; d <= to; d += 10) {
      const p = pointAt((at + d + length) % length);
      bend = Math.max(bend, Math.abs((p.x - a.x) * a.rx + (p.z - a.z) * a.rz));
    }
    return bend;
  }

  // A loop needs room for its funnel, and nobody should land in the middle of it.
  function clash(loop, ramp) {
    const gap = (loop - ramp.at + length) % length;
    return gap < ramp.length + ramp.clear + 70 || gap > length - 35;
  }

  // Every map opens with a loop just after the start line.
  // Longer maps get more, on their straightest pieces.
  function findLoops() {
    const spots = [];
    for (let at = 90; at < length - 50; at += 10) {
      if (!(ramps || []).some((r) => clash(at, r))) spots.push({ at, bend: bendAt(at, -60, 30) });
    }
    spots.sort((a, b) => a.bend - b.bend);
    const opening = spots.find((s) => s.at <= 130) || spots[0];
    const found = opening ? [opening.at] : [];
    for (const { at, bend } of spots) {
      if (bend > 8 || found.length >= 4) break;
      if (found.every((f) => Math.abs(f - at) > 900)) found.push(at);
    }
    return found;
  }

  // Where the road surface is, part way round a loop. angle goes from 0 to 2 pi.
  function loopPoint(loop, angle, side) {
    const p = pointAt(loop);
    const t = Math.min(1, Math.max(0, angle / (Math.PI * 2)));
    const across = side + LOOP_SIDE * (2 * t * t * (3 - 2 * t) - 1);
    const along = LOOP_RADIUS * Math.sin(angle);
    return {
      x: p.x + p.tx * along + p.rx * across,
      y: LOOP_RADIUS * (1 - Math.cos(angle)),
      z: p.z + p.tz * along + p.rz * across,
    };
  }

  // Before a loop the road narrows. Returns [left, right] sideways limits, or null.
  function funnelAt(at) {
    const loop = loops.find((l) => at >= l - FUNNEL && at < l);
    if (loop === undefined) return null;
    const t = Math.min(1, (at - loop + FUNNEL) / (FUNNEL - 6));
    const edge = WALL - 1.1;
    return [-edge + (edge - 6.4) * t, edge - (edge + 1.6) * t];
  }

  // Long straights get a mega ramp, shorter ones a normal ramp, and every third one a kicker.
  function findRamps() {
    const found = [];
    for (let at = 150; at < length - 40 && found.length < 10; at += 10) {
      const prev = found[found.length - 1];
      if (prev && at - prev.at < prev.length + prev.clear + 80) continue;
      const type = bendAt(at, 10, 260) < 15 ? 'mega' : bendAt(at, 10, 110) < 15
        ? (found.length % 3 === 2 ? 'kicker' : 'ramp') : null;
      if (!type || at + RAMP_TYPES[type].length + RAMP_TYPES[type].clear > length) continue;
      if (loops.some((l) => clash(l, rampAt(at, type)))) continue;
      found.push(rampAt(at, type));
    }
    return found;
  }

  // A map may change a ramp's sizes, like { type: 'canyon', gap: 90 }.
  function rampAt(at, type = 'ramp', sizes = {}) {
    const { near: _n, at: _a, type: _t, ...own } = sizes;
    const r = { at, type, ...RAMP_TYPES[type], ...own };
    if (type === 'canyon') r.length = r.launch + r.gap + r.land;
    return r;
  }
  const place = (spot) => (Array.isArray(spot.near) ? nearest(...spot.near).at : spot.at);
  if (ramps) {
    ramps = ramps.map((r) => (typeof r === 'number' ? rampAt(r) : rampAt(place(r), r.type, r)))
      .sort((a, b) => a.at - b.at);
  }
  loops = loops && loops.map((l) => (typeof l === 'number' ? l : place(l)));
  loops = loops || findLoops();
  ramps = ramps || findRamps();

  // Somewhere a pad would be in the way: on a ramp or its landing, or in a loop's funnel.
  const padBusy = (at) => ramps.some((r) => at > r.at - 15 && at < r.at + r.length + r.clear)
    || loops.some((l) => at > l - 70 && at < l + 30);
  function findPads() {
    const found = [];
    for (let at = 120; at < length - 60 && found.length < 8; at += 10) {
      if (found.length && at - found[found.length - 1].at < 520) continue;
      if (padBusy(at) || bendAt(at, 0, 60) > 4) continue;
      found.push({ at, side: [0, -4, 4][found.length % 3] });
    }
    return found;
  }
  pads = pads ? pads.map((p) => ({ at: place(p), side: p.side || 0 })) : findPads();
  for (const r of ramps.filter((q) => q.type === 'canyon')) {
    pads.push({ at: r.at - 70, side: 0 }, { at: r.at - 35, side: 0 });
  }
  pads = pads.filter((p) => p.at > 0).sort((a, b) => a.at - b.at);

  return {
    samples, length, ramps, loops, pads, nearest, pointAt, groundAt, loopPoint, funnelAt,
  };
}

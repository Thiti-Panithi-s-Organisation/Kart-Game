// Turns a map's points into a smooth closed road. The maps themselves are in maps.js.
// No graphics code in here.

export const ROAD = 8; // half the road width
export const WALL = 12; // distance from the middle of the road to the wall

// A map can list its ramps as metres after the start line.
// Without a list, ramps go wherever there is enough straight road to land on.
export const RAMP_LENGTH = 14;
export const RAMP_HEIGHT = 3;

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

export function createTrack({ points, ramps, loops }) {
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

  // Height of the ground. Ramps curve up gently, then end in a drop.
  function groundAt(at) {
    const start = ramps.find((r) => at >= r && at <= r + RAMP_LENGTH);
    return start === undefined ? 0 : RAMP_HEIGHT * ((at - start) / RAMP_LENGTH) ** 1.5;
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
    const gap = (loop - ramp + length) % length;
    return gap < 185 || gap > length - 35;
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

  function findRamps() {
    const found = [];
    for (let at = 150; at < length - 40 && found.length < 10; at += 10) {
      if (at - (found[found.length - 1] ?? -300) < 300) continue;
      if (loops.some((l) => clash(l, at))) continue;
      if (bendAt(at, 10, 110) < 15) found.push(at);
    }
    return found;
  }
  loops = loops || findLoops();
  ramps = ramps || findRamps();

  return {
    samples, length, ramps, loops, nearest, pointAt, groundAt, loopPoint, funnelAt,
  };
}

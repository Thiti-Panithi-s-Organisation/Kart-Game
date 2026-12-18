// Turns a map's points into a smooth closed road. The maps themselves are in maps.js.
// No graphics code in here.

export const ROAD = 12; // half the road width
export const WALL = 18; // distance from the middle of the road to the wall
// Roads were once 2/3 this wide. Side routes give their width in those old metres (a map's `width`),
// and are widened by the same amount, so a narrow route stays narrow next to the main road.
export const WIDEN = 1.5;
// Two pieces of road closer than 2 x WALL (the two legs of a hairpin) share the strip between them.
// A kart there must not hop from one to the other: whichever is nearest swaps by more than this
// many metres of track in one step, and that counts as hitting the barrier in the middle.
export const CUT = 20;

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
  // Climb into the clouds, then launch off the top and glide all the way down.
  sky: { length: 340, height: 40, rise: 270, lip: 18, clear: 420 },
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

// Canyons: winding gorges a map can lay across the land, as { points: [[x, z, halfWidth], ...], depth, water }
// (water: a river fills the floor)
// along the middle. The road jumps one wherever it crosses. Used by the physics and the graphics.
const CANYON_STEP = 6;
const CELL = 60;
export function makeCanyon({ points, depth = RAMP_TYPES.canyon.depth, water = false }) {
  const pts = points.map(([x, z, w = 40]) => [x, z, w]);
  const ext = [pts[0], ...pts, pts[pts.length - 1]];
  const raw = [];
  for (let i = 1; i < ext.length - 2; i++) {
    const [a, b, c, d] = [ext[i - 1], ext[i], ext[i + 1], ext[i + 2]];
    const n = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / CANYON_STEP));
    for (let k = 0; k < n; k++) raw.push([0, 1, 2].map((j) => spline(a[j], b[j], c[j], d[j], k / n)));
  }
  raw.push(pts[pts.length - 1]);
  let s = 0;
  const samples = raw.map(([x, z, hw], i) => {
    const a = raw[Math.max(0, i - 1)];
    const b = raw[Math.min(raw.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    if (i) s += Math.hypot(x - raw[i - 1][0], z - raw[i - 1][1]);
    return { x, z, s, hw: Math.max(4, hw), tx: (b[0] - a[0]) / len, tz: (b[1] - a[1]) / len };
  });
  const grid = new Map();
  const cellKey = (i, j) => i * 65536 + j;
  samples.forEach((p) => {
    const k = cellKey(Math.floor(p.x / CELL), Math.floor(p.z / CELL));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(p);
  });
  // How far a spot is from the middle line, and the canyon's half width there.
  function dist(x, z) {
    const ci = Math.floor(x / CELL);
    const cj = Math.floor(z / CELL);
    let best = { d: Infinity, hw: 0, p: null };
    for (let i = ci - 2; i <= ci + 2; i++) {
      for (let j = cj - 2; j <= cj + 2; j++) {
        for (const p of grid.get(cellKey(i, j)) || []) {
          const d = Math.hypot(x - p.x, z - p.z);
          if (d < best.d) best = { d, hw: p.hw, p };
        }
      }
    }
    return best;
  }
  const inside = (x, z, margin = 0) => {
    const { d, hw } = dist(x, z);
    return d < hw + margin;
  };
  return { samples, depth, water, length: s, dist, inside };
}

// A smooth road through points, sampled every SPACING metres: closed (a loop) or open (a branch).
// An open path runs from points[1] to points[n-2]; the first and last points only shape its ends.
function makePath(points, closed) {
  const n = points.length;
  const samples = [];
  const segments = closed ? n : n - 3;
  for (let i = 0; i < segments; i++) {
    const j = closed ? i : i + 1;
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => points[closed ? (j + k + n) % n : j + k]);
    const steps = Math.max(3, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / SPACING));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      samples.push({ x: spline(a[0], b[0], c[0], d[0], t), z: spline(a[1], b[1], c[1], d[1], t) });
    }
  }
  if (!closed) samples.push({ x: points[n - 2][0], z: points[n - 2][1] });

  const count = samples.length;
  const step = (i, k) => (closed ? samples[(i + k + count) % count] : samples[Math.max(0, Math.min(count - 1, i + k))]);
  let length = 0;
  for (let i = 0; i < count; i++) {
    const p = samples[i];
    const next = step(i, 1);
    const prev = step(i, -1);
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz);
    p.tx = tx / len; // direction of travel
    p.tz = tz / len;
    p.rx = -p.tz; // points to the driver's right
    p.rz = p.tx;
    p.at = length; // distance from the start
    if (closed || i < count - 1) length += Math.hypot(next.x - p.x, next.z - p.z);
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
    const pairs = closed ? [(best - 1 + count) % count, best] : [Math.max(0, best - 1), Math.min(count - 2, best)];
    for (const i of pairs) {
      const a = samples[i];
      const b = samples[(i + 1) % count];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len2 = dx * dx + dz * dz || 1e-9;
      const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / len2));
      const px = a.x + dx * t;
      const pz = a.z + dz * t;
      const dist = Math.hypot(x - px, z - pz);
      if (!result || dist < result.dist) {
        const at = a.at + Math.sqrt(len2) * t;
        result = { x: px, z: pz, dist, tx: a.tx, tz: a.tz, at: closed ? at % length : at };
      }
    }
    return result;
  }

  // The spot on the middle of the road this many metres from the start.
  function pointAt(at) {
    if (!closed) at = Math.max(0, Math.min(length - 1e-6, at));
    // The first sample past `at` (count when there is none), by halving: computer racers ask a lot.
    let lo = 0;
    let hi = count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].at > at) hi = mid; else lo = mid + 1;
    }
    const i = lo === count ? -1 : lo;
    const a = samples[(i - 1 + count) % count];
    const b = samples[(i + count) % count];
    const t = (at - a.at) / ((i > 0 ? b.at : length) - a.at);
    return { ...a, x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
  }

  return { samples, length, nearest, pointAt, closed };
}

// A steady slope with rounded ends (the first and last fifth ease in and out), so the steepest
// part is only a quarter steeper than the average.
function ease(t) {
  const k = 0.2;
  const peak = 1 / (1 - k);
  if (t < k) return (peak * t * t) / (2 * k);
  if (t > 1 - k) return 1 - (peak * (1 - t) ** 2) / (2 * k);
  return (peak * k) / 2 + peak * (t - k);
}

// Heights between points: [[metres along, height], ...] in order.
function profile(points) {
  return (u) => {
    if (!points.length) return 0;
    if (u <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      const [ua, ha] = points[i - 1];
      const [ub, hb] = points[i];
      if (u <= ub) {
        return ha + (hb - ha) * ease((u - ua) / (ub - ua || 1));
      }
    }
    return points[points.length - 1][1];
  };
}

export const TUNNEL_HEIGHT = 9; // headroom in a tunnel: deeper than this underground, it has a roof

export function createTrack({ points, ramps, loops, pads, cubes, strips, canyons, bridges, arches, splits, mountains, heights }) {
  const main = makePath(points, true);
  const { samples, length, nearest, pointAt } = main;
  const count = samples.length;

  // Height of the ground. Most ramps curve up gently, then end in a drop.
  function groundAt(at) {
    const r = ramps.find((q) => at >= q.at && at <= q.at + q.length);
    if (!r) return climb(at);
    const d = at - r.at;
    const t = d / r.length;
    if (r.type === 'canyon') {
      if (d < r.launch) return r.height * (d / r.launch) ** 1.5;
      if (d < r.launch + r.gap) return -r.depth;
      return r.landHeight * (1 - (d - r.launch - r.gap) / r.land) ** 1.6;
    }
    if (r.type === 'whoops') return r.height * Math.sin(Math.PI * r.humps * t) ** 2;
    if (r.type === 'cliff' || r.type === 'sky') {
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

  // A bend tighter than a 25 m radius (a hairpin) somewhere in the `span` metres from `at`.
  function hairpinNear(at, span) {
    for (let d = 0; d <= span; d += 5) {
      const a = pointAt((at + d + length) % length);
      const b = pointAt((at + d + 20 + length) % length);
      const turn = Math.abs(Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz));
      if (turn > 20 / 25) return true;
    }
    return false;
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
      // Not where a jump could carry you into a hairpin, or over it: a fast kart could fly the lot.
      if (hairpinNear(at - 40, RAMP_TYPES[type].length + RAMP_TYPES[type].clear + 160)) continue;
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
  // A canyon jump fits itself to the canyon it crosses: the launch ends at the near rim and the
  // landing starts at the far one. Maps without canyons get a straight one under each jump.
  canyons = (canyons || []).map(makeCanyon);

  // Mountains: flat-topped mesas, { x, z, height, top, foot, bulge: [[degrees, metres], ...] },
  // or rounded hills (hill: true), which roll gently from the foot to the top.
  // top and foot are the radii where the sides start and end; a bulge pushes the foot out
  // that way. They fade out before a canyon's rim.
  mountains = (mountains || []).map((m) => ({ top: 80, foot: 120, bulge: [], ...m }));
  function mountainRaw(x, z) {
    let best = 0;
    for (const m of mountains) {
      const dx = x - m.x;
      const dz = z - m.z;
      const r = Math.hypot(dx, dz);
      const a = Math.atan2(dz, dx);
      const lumpy = 1 + 0.05 * Math.sin(3 * a + 1) + 0.035 * Math.sin(5 * a + 2) + 0.02 * Math.sin(11 * a);
      let foot = m.foot;
      for (const [deg, more] of m.bulge) {
        const off = Math.atan2(Math.sin(a - (deg * Math.PI) / 180), Math.cos(a - (deg * Math.PI) / 180));
        foot += more * Math.max(0, Math.cos(Math.min(Math.PI, Math.abs(off) * 3))) ** 1.5;
      }
      const top = m.top * lumpy;
      foot = Math.max(top + 10, foot * lumpy);
      if (r >= foot) continue;
      const t = r <= top ? 1 : (foot - r) / (foot - top);
      let h = m.hill ? m.height * t * t * (3 - 2 * t) : m.height * (t * t * (3 - 2 * t)) ** 0.75; // mesas: steep sides
      for (const c of canyons) {
        const { d, hw } = c.dist(x, z);
        const k = Math.min(1, Math.max(0, (d - hw) / 30));
        h *= k * k * (3 - 2 * k);
      }
      best = Math.max(best, h);
    }
    return best;
  }

  // Road heights a map sets: [[x, z, height, kind], ...]. kind 'gap': past this point the road
  // stops, off the edge, until the next point (you jump it, or roll down the slope below).
  // kind 'ground': the road rides over the hills until the next point.
  const lifts = (heights || []).map(([x, z, h, kind]) => ({ at: nearest(x, z).at, h, gap: kind === 'gap', ground: kind === 'ground' }))
    .sort((a, b) => a.at - b.at);
  function climb(at) {
    if (!lifts.length || at <= lifts[0].at || at >= lifts[lifts.length - 1].at) return 0;
    const i = lifts.findIndex((p) => p.at > at);
    const a = lifts[i - 1];
    const b = lifts[i];
    if (a.gap || a.ground) { const p = pointAt(at); return mountainRaw(p.x, p.z); }
    return a.h + (b.h - a.h) * ease((at - a.at) / (b.at - a.at || 1));
  }
  const gapAt = (at) => {
    const i = lifts.findIndex((p) => p.at > at);
    return i > 0 && lifts[i - 1].gap;
  };

  // A mountain is cut back wherever a road runs past it: the road on a ledge, a rock face beside it.
  // (Worked out on first use, once the ramps have settled.)
  let cutBy = null;
  function mountainAt(x, z) {
    let h = mountainRaw(x, z);
    if (h <= 0) return 0;
    cutBy ??= samples.filter((p) => mountains.some((m) => Math.hypot(p.x - m.x, p.z - m.z) < m.foot + 120))
      .filter((p) => !gapAt(p.at)).map((p) => ({ x: p.x, z: p.z, h: groundAt(p.at) }));
    for (const p of cutBy) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < WALL + 40) h = Math.min(h, p.h - 0.05 + Math.max(0, d - (WALL + 1.5)) * 1.6);
    }
    return Math.max(0, h);
  }
  const wrap = (at) => ((at % length) + length) % length;
  // The stretch of road inside a canyon nearest a spot, as metres before (start) and after (end) it.
  function crossing(at) {
    const runs = [];
    let run = null;
    for (let d = -400; d <= 400; d += 1) {
      const p = pointAt(wrap(at + d));
      const c = canyons.findIndex((k) => k.inside(p.x, p.z));
      if (c >= 0 && run && run.c === c) run.end = d;
      else if (c >= 0) runs.push(run = { c, start: d, end: d });
      else run = null;
    }
    // the run that comes closest to the spot asked for
    const away = (r) => Math.max(0, r.start, -r.end);
    return runs.sort((a, b) => away(a) - away(b))[0] || null;
  }
  function fitCanyon(r) {
    const best = crossing(r.at);
    if (best) {
      r.gap = best.end - best.start + 4;
      r.at = wrap(r.at + best.start - 2 - r.launch);
      r.canyon = best.c;
    } else {
      const p = pointAt(wrap(r.at + r.launch + r.gap / 2));
      let across = 220; // stop well short of any other stretch of road
      for (let at = 0; at < length; at += 4) {
        const d = Math.abs(wrap(at - r.at - r.launch - r.gap / 2 + length / 2) - length / 2);
        if (d < r.gap / 2 + r.launch + 40) continue;
        const q = pointAt(at);
        if (Math.abs((q.x - p.x) * p.tx + (q.z - p.z) * p.tz) > r.gap / 2 + 30) continue;
        across = Math.min(across, Math.abs((q.x - p.x) * p.rx + (q.z - p.z) * p.rz) - 30);
      }
      across = Math.max(across, 40);
      const w = r.gap / 2 + 1;
      canyons.push(makeCanyon({ depth: r.depth,
        points: [-1, -0.97, 0.97, 1].map((k) => [p.x + p.rx * across * k, p.z + p.rz * across * k, Math.abs(k) === 1 ? w * 0.4 : w]) }));
      r.canyon = canyons.length - 1;
    }
    r.length = r.launch + r.gap + r.land;
    r.depth = canyons[r.canyon].depth;
  }
  if (ramps) {
    ramps.filter((r) => r.type === 'canyon').forEach(fitCanyon);
    ramps.sort((a, b) => a.at - b.at);
  }
  // Bridges: where the road crosses a canyon on the level.
  bridges = (bridges || []).map((b) => {
    const at = place(b);
    const c = crossing(at);
    return c ? { from: wrap(at + c.start), to: wrap(at + c.end), canyon: c.c } : null;
  }).filter(Boolean);
  // Road that runs over a canyon anywhere but on a jump or a bridge: the map needs moving.
  for (let at = 0; at < length; at += 5) {
    const p = pointAt(at);
    if (canyons.some((c) => c.inside(p.x, p.z, WALL + 2))
      && !(ramps || []).some((r) => r.type === 'canyon' && at > r.at - 30 && at < r.at + r.length + 30)
      && !bridges.some((b) => at > b.from - 40 && at < b.to + 40)) {
      console.warn(`Road runs into a canyon at ${Math.round(at)} m (${Math.round(p.x)}, ${Math.round(p.z)})`);
      break;
    }
  }
  arches = (arches || []).map(place); // rock arches over the road: scenery only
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
      found.push({ at, side: [0, -6, 6][found.length % 3] });
    }
    return found;
  }
  pads = pads ? pads.map((p) => ({ at: place(p), side: p.side || 0 })) : findPads();
  for (const r of ramps.filter((q) => q.type === 'canyon')) {
    pads.push({ at: r.at - 70, side: 0 }, { at: r.at - 35, side: 0 });
  }
  // Boost strips: a carpet of pads in two lanes from one spot to another, so you stay boosted.
  for (const strip of strips || []) {
    const from = place({ near: strip.from });
    const span = wrap(place({ near: strip.to }) - from);
    for (let d = 0; d + PAD.length <= span; d += PAD.length + 1) {
      const at = wrap(from + d);
      if (!padBusy(at)) pads.push({ at, side: -PAD.half, strip: true }, { at, side: PAD.half, strip: true });
    }
  }
  pads = pads.filter((p) => p.at > 0).sort((a, b) => a.at - b.at);
  // Mystery box rows a map placed itself, as metres after the start line (or { near }). Otherwise powers.js picks.
  const cubeRows = cubes ? cubes.map((c) => (typeof c === 'number' ? c : place(c))).sort((a, b) => a - b) : null;

  // Splits: another road leaves the main one at `from` and joins it again at `to`, by way of `via`.
  // heights: [[x, z, height], ...] along it (0 elsewhere). surface 'dirt': a dirt road, as quick as
  // tarmac; off its edges is loose dirt, which slows you like grass unless you have off-road grip. Progress along a branch counts as progress along the main road it skips.
  const branches = (splits || []).map((spec, index) => {
    const A = nearest(...spec.from);
    const B = nearest(...spec.to);
    const pre = pointAt((A.at - 30 + length) % length);
    const post = pointAt((B.at + 30) % length);
    const path = makePath([[pre.x, pre.z], [A.x, A.z], ...spec.via, [B.x, B.z], [post.x, post.z]], false);
    const heights = [[0, 0], ...(spec.heights || []).map(([x, z, h]) => [path.nearest(x, z).at, h]), [path.length, 0]]
      .sort((p, q) => p[0] - q[0]);
    const span = ((B.at - A.at) + length) % length;
    // A narrow road (spec.width is its half width) and boost pads swapping sides every so often.
    const road = spec.width ? spec.width * WIDEN : ROAD;
    const pads = [];
    for (let u = 120; spec.padEvery && u < path.length - 120; u += spec.padEvery) {
      pads.push({ at: u, half: 1.8, side: (pads.length % 2 ? 1 : -1) * (road - 2.3) }); // off the middle line: weave for them
    }
    return {
      ...path, index, name: spec.name, surface: spec.surface || 'road', from: A.at, to: B.at,
      road, wall: road + (WALL - ROAD) * (road / ROAD), pads,
      // Full width where it meets the main road, narrowing over the first and last 60 m.
      widthAt(u) {
        const t = Math.min(1, Math.min(u, path.length - u) / 60);
        return { road: ROAD + (this.road - ROAD) * t, wall: WALL + (this.wall - WALL) * t };
      },
      groundAt: profile(heights),
      toMain: (u) => (A.at + span * (u / path.length)) % length,
    };
  });

  // Where a kart is: on the main road (on = -1) or a branch. Karts only move onto a branch near
  // where it leaves, and back to the main road near where it joins again.
  function locate(x, z, on = -1) {
    const m = nearest(x, z);
    const onMain = { ...m, on: -1, ground: groundAt(m.at), surface: 'road', u: m.at, road: ROAD, wall: WALL };
    if (on >= 0) {
      const b = branches[on];
      const n = b.nearest(x, z);
      const atEnd = n.at > b.length - 40;
      // Near either end the two roads overlap: follow whichever is closer.
      if (((atEnd || n.at < 100) && m.dist < n.dist) || n.at >= b.length - 0.01) return onMain;
      return { ...n, at: b.toMain(n.at), u: n.at, on, ground: b.groundAt(n.at), surface: b.surface, ...b.widthAt(n.at) };
    }
    for (const b of branches) {
      if (((m.at - b.from + 40 + length) % length) > 160) continue; // from just before the fork
      const n = b.nearest(x, z);
      if (n.at < 100 && n.dist < m.dist) return { ...n, at: b.toMain(n.at), u: n.at, on: b.index, ground: b.groundAt(n.at), surface: b.surface, ...b.widthAt(n.at) };
    }
    return onMain;
  }

  // The top of the rock at a spot: the ground, a mountain, or down a canyon's leaning wall to its floor.
  const rockAt = (x, z) => {
    let y = mountainAt(x, z);
    for (const c of canyons) {
      const { d, hw } = c.dist(x, z);
      if (d >= hw) continue;
      const shelf = Math.min(hw * 0.35, 18);
      const t = hw - d >= shelf ? 1 : ((hw - d) / shelf) ** (1 / 1.4);
      y = Math.min(y, -c.depth * t);
    }
    return y;
  };

  // The ground away from the road: flat, apart from canyons, river beds and mountains.
  const terrainAt = (x, z) => {
    const c = canyons.find((k) => k.inside(x, z));
    return c ? -c.depth : mountainAt(x, z);
  };

  return {
    samples, length, ramps, loops, pads, cubeRows, canyons, bridges, arches, branches, nearest, pointAt, groundAt, terrainAt, rockAt, locate, mountains, mountainAt, mountainRaw, gapAt,
    loopPoint, funnelAt,
  };
}

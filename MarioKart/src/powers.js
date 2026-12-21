// Power-ups: what they are, where the mystery boxes sit, what you get from one, and what each
// power does once used. Things thrown or dropped on the road live here too.
// No 3D code in here (drawing is in scene.js), so a server can run it when racing goes online.
//
// A kart carries up to two powers (kart.items, front first). Use fires the front one and the back
// one moves up; swap trades them round. A box only fills an empty slot: with both full you drive
// through it and it stays for the next racer.

import { ROAD } from './track.js';

// role: speed, attack (sabotage), sight (only what you can see), defence, catchup.
// seconds: how long it lasts once used (on you, or on whoever it hits). uses: fires this many times.
export const POWERS = {
  fizz: { name: 'Fizz Blast', does: 'Long boost', role: 'speed', color: '#ff5fa2', seconds: 5 },
  zap: { name: 'Zap Pop', does: 'Short, very fast burst', role: 'speed', color: '#ffc21f', seconds: 1 },
  trio: { name: 'Fizz Trio', does: 'Three quick bursts', role: 'speed', color: '#ff86c1', seconds: 1, uses: 3 },
  sauce: { name: 'Hot Sauce', does: 'Drifts charge twice as fast', role: 'speed', color: '#e2384f', seconds: 6 },
  moon: { name: 'Moon Hop', does: 'Giant floaty jump', role: 'speed', color: '#8a6fc9', seconds: 4 },
  top: { name: 'Spinner Top', does: 'Throw ahead: spins out the first kart it hits', role: 'attack', color: '#f08a3c' },
  gumdrop: { name: 'Gumdrop', does: 'Drop behind: whoever hits it gets stuck', role: 'attack', color: '#ff3d8b', seconds: 1.5 },
  snowball: { name: 'Snowball', does: 'Roll ahead: bowls over everyone it hits', role: 'attack', color: '#9fd8ff' },
  jelly: { name: 'Jelly Block', does: 'Drop behind: bounces karts away', role: 'attack', color: '#2fc77a' },
  balloon: { name: 'Party Balloon', does: 'Lifts the racer two places ahead', role: 'attack', color: '#ff7a1a', seconds: 2 },
  soap: { name: 'Soap Slick', does: 'Drop behind: karts slide about', role: 'attack', color: '#5cc0f0', seconds: 1.2 },
  frosting: { name: 'Frosting Splat', does: 'Splats the screens of everyone ahead', role: 'sight', color: '#f49ac1', seconds: 4 },
  glitter: { name: 'Glitter Bomb', does: 'Blurs the screens of everyone close by', role: 'sight', color: '#b77cff', seconds: 3 },
  dark: { name: 'Lights Out', does: 'Darkness for the kart just ahead', role: 'sight', color: '#3b3552', seconds: 4 },
  bubble: { name: 'Bubble', does: 'Blocks one hit', role: 'defence', color: '#3aa6c9', seconds: 15 },
  brolly: { name: 'Brolly', does: 'Blocks one thing from behind', role: 'defence', color: '#e8505b', seconds: 8 },
  magnet: { name: 'Magnet Mitt', does: 'Pulls you to the racer ahead', role: 'catchup', color: '#d6334f', seconds: 3 },
  sling: { name: 'Slingshot', does: 'Boost until you pass the racer ahead', role: 'catchup', color: '#00b8c4', seconds: 6 },
};

export const SLOTS = 2;

// What a box gives, by where you are in the race: the leaders get boxes to defend with and small
// boosts, the middle gets sabotage, the back gets catch-up and big boosts. Weights, not chances.
const ODDS = {
  front: { fizz: 2, zap: 2, trio: 1, sauce: 3, moon: 1, gumdrop: 4, jelly: 3, soap: 3, top: 1, snowball: 1, bubble: 3, brolly: 4 },
  middle: { fizz: 2, zap: 2, trio: 2, sauce: 2, moon: 1, top: 3, snowball: 3, gumdrop: 2, jelly: 2, soap: 2, balloon: 2, frosting: 2, glitter: 2, dark: 1, bubble: 1, brolly: 1 },
  back: { fizz: 3, zap: 3, trio: 3, sauce: 1, moon: 1, top: 2, snowball: 2, balloon: 2, frosting: 2, glitter: 1, dark: 2, magnet: 3, sling: 3 },
};
// A gold box always gives one of the strong ones for your place.
const GOLD = {
  front: { bubble: 1, brolly: 1, trio: 1 },
  middle: { snowball: 1, top: 1, dark: 1, trio: 1 },
  back: { sling: 2, zap: 1, trio: 1, magnet: 1 },
};

// place: 1 for the leader, out of count racers.
export function bandFor(place, count) {
  if (count <= 1) return 'middle';
  const f = (place - 1) / (count - 1);
  return f < 0.25 ? 'front' : f < 0.6 ? 'middle' : 'back';
}

function draw(weights) {
  const ids = Object.keys(weights);
  let roll = Math.random() * ids.reduce((s, id) => s + weights[id], 0);
  for (const id of ids) {
    roll -= weights[id];
    if (roll < 0) return id;
  }
  return ids[0];
}

export const rollPower = (band, gold = false) => draw((gold ? GOLD : ODDS)[band]);

// --- Mystery boxes ---

const ROW_GAP = 400; // about this many metres from one row to the next (about 11 s at top speed)
const LANES = [-6, 0, 6]; // sideways from the middle of the road
const BIG_JUMPS = new Set(['mega', 'cliff', 'canyon', 'sky']); // only these get a gold box after them
const COMES_BACK = 2.5; // seconds until a taken box returns

// Boxes across a road this wide (half width): three on a full road, fewer on a narrow one.
export const lanesFor = (half) => (half >= 7 ? LANES : half >= 4.5 ? [-2.5, 2.5] : [0]);

// Where the rows of boxes go, as metres after the start line: the map's own, or spread out evenly.
export function cubeRowsFor(track) {
  if (track.cubeRows) return [...track.cubeRows];
  const count = Math.max(2, Math.round(track.length / ROW_GAP));
  const rows = [];
  for (let i = 0; i < count; i++) {
    let at = ((i + 0.25) / count) * track.length;
    while (busy(track, at)) at += 10;
    if (at < track.length - 10) rows.push(at);
  }
  return rows;
}

// Not on a ramp, not where karts are flying over, and not around a loop.
const busy = (track, at) => track.ramps.some((r) => at > r.at - 20 && at < r.at + r.length + (r.clear || 0))
  || track.loops.some((l) => at > l - 70 && at < l + 30);

// LANES are for a road 8 m either side of the middle line; the main road is wider now, so its rows spread out to match.
export const CUBE_LANES = LANES.map((lane) => (lane * ROAD) / 8);
// How close a kart has to come to a box to take it: a brush with the side of the box counts.
const REACH = 2.2;
const GOLD_REACH = 2.65;

const box = (p, lane, ground, gold = false) => ({
  x: p.x + p.rx * lane,
  z: p.z + p.rz * lane,
  y: ground, // the ground under the box
  facing: Math.atan2(-p.tx, -p.tz), // towards the drivers
  wait: 0, // above zero while the box is gone
  gold,
});

export function createCubes(track) {
  const rows = cubeRowsFor(track);
  const cubes = rows.flatMap((at) => {
    const p = track.pointAt(at);
    return CUBE_LANES.map((lane) => box(p, lane, track.groundAt(at)));
  });
  const wrap = (at) => ((at % track.length) + track.length) % track.length;
  // Gold boxes on the brave lines: where a big jump lands (not every kicker) and just out of a
  // loop, and never on top of a row.
  const gap = (a, b) => Math.min(wrap(a - b), wrap(b - a));
  const gold = (start) => {
    let at = wrap(start);
    for (let tries = 0; tries < 10 && (busy(track, at) || rows.some((r) => gap(r, at) < 30)); tries++) at = wrap(at + 10);
    if (!busy(track, at) && !rows.some((r) => gap(r, at) < 30)) cubes.push(box(track.pointAt(at), 0, track.groundAt(at), true));
  };
  for (const r of track.ramps) if (BIG_JUMPS.has(r.type)) gold(r.at + r.length + (r.clear || 0) + 15);
  for (const l of track.loops) gold(l + 45);
  // Side roads get their own rows, sized to the road, so no route is the one with the boxes;
  // and a gold box half way along.
  for (const b of track.branches || []) {
    const n = Math.max(1, Math.round((b.length - 120) / ROW_GAP));
    for (let i = 0; i < n; i++) {
      const u = 60 + ((i + 0.5) / n) * (b.length - 120);
      const p = b.pointAt(u);
      for (const lane of lanesFor(b.widthAt(u).road)) cubes.push(box(p, lane, b.groundAt(u)));
    }
    const mid = b.length / 2 + ROW_GAP / 4;
    cubes.push(box(b.pointAt(mid), 0, b.groundAt(mid), true));
  }
  return cubes;
}

// Counts down the boxes that are gone. Once a physics step, however many racers there are.
export function stepCubes(cubes, dt) {
  for (const c of cubes) c.wait = Math.max(0, c.wait - dt);
}

// A kart drives through a box: returns the power it got, or null. band: from bandFor.
// What is inside is decided when it is opened, so it fits the racer who opens it.
export function pickUp(cubes, kart, band) {
  if (kart.items.length >= SLOTS) return null;
  for (const c of cubes) {
    if (c.wait || kart.y > c.y + 2.4 || kart.y < c.y - 2) continue;
    if (Math.hypot(kart.x - c.x, kart.z - c.z) < (c.gold ? GOLD_REACH : REACH)) {
      c.wait = COMES_BACK;
      const id = rollPower(band, c.gold);
      kart.items.push({ id, uses: POWERS[id].uses || 1 });
      return id;
    }
  }
  return null;
}

// --- Using a power ---
// race: { racers, places (Map racer -> place), things, track, drives?, onHit? }. The kart has already let go of
// the power (kart.js), and Moon Hop's jump is done there too. Everything else happens here.

const forward = (kart) => [Math.sin(kart.heading), Math.cos(kart.heading)];
const ahead = (racer, race, by = 1) => {
  const mine = race.places.get(racer);
  return [...race.places].find(([r, p]) => p === mine - by && !r.finished)?.[0] || null;
};
const groundUnder = (track, x, z, on = -1) => {
  const near = track.locate(x, z, on);
  return near.dist > near.wall ? track.terrainAt(x, z) : near.ground;
};
const MAX_THINGS = 80; // the oldest things dropped on the road go first

// Online, each computer only decides hits on the karts it drives (race.drives(racer); online.js).
const drives = (race, r) => !race.drives || race.drives(r);

export function useItem(racer, id, race) {
  const { kart, T } = racer;
  const { things, track } = race;
  const surge = (seconds, power) => {
    kart.surge = Math.max(kart.surge, seconds);
    kart.surgePower = Math.max(kart.surge > seconds ? kart.surgePower : 1, power);
  };
  const boostPower = T?.boostPower ?? 1.32;
  const [fx, fz] = forward(kart);
  const drop = (kind, extra = {}) => {
    const x = kart.x - fx * 3.2;
    const z = kart.z - fz * 3.2;
    things.push({ kind, x, z, y: groundUnder(track, x, z, kart.branch), owner: racer.id, age: 0, life: 40, ...extra });
  };

  switch (id) {
    case 'fizz': surge(POWERS.fizz.seconds, boostPower); break;
    case 'zap': surge(POWERS.zap.seconds, boostPower * 1.35); break;
    case 'trio': surge(POWERS.trio.seconds, boostPower); break;
    case 'sauce': kart.active.sauce = POWERS.sauce.seconds; break;
    case 'moon': kart.active.moon = POWERS.moon.seconds; break;
    case 'bubble': kart.active.bubble = POWERS.bubble.seconds; break;
    case 'brolly': kart.active.brolly = POWERS.brolly.seconds; break;
    case 'magnet': {
      kart.active.magnet = POWERS.magnet.seconds;
      kart.pull = ahead(racer, race)?.id ?? null;
      surge(POWERS.magnet.seconds, 1.15);
      break;
    }
    case 'sling': {
      // A little faster than a Fizz Blast, and it lasts until you get past them.
      const target = ahead(racer, race);
      kart.active.sling = POWERS.sling.seconds;
      kart.pull = target?.id ?? null;
      surge(POWERS.sling.seconds, boostPower + 0.1);
      break;
    }
    case 'gumdrop': drop('gumdrop', { r: 1.4 }); break;
    case 'jelly': drop('jelly', { r: 1.7 }); break;
    case 'soap': drop('soap', { r: 2.3 }); break;
    case 'top': {
      // Spins along the road ahead, following it round the bends, until it finds a kart.
      const near = track.locate(kart.x, kart.z);
      const side = (kart.x - near.x) * near.tz * -1 + (kart.z - near.z) * near.tx;
      things.push({ kind: 'top', at: kart.trackAt + 3, side, speed: Math.max(0, kart.speed) + 24, x: kart.x, z: kart.z, y: kart.y, owner: racer.id, age: 0, life: 7, r: 1.2 });
      break;
    }
    case 'snowball': {
      // Rolls dead straight and grows until it hits the wall.
      const speed = Math.max(0, kart.speed) + 18;
      things.push({ kind: 'snowball', x: kart.x + fx * 2.5, z: kart.z + fz * 2.5, y: kart.y, vx: fx * speed, vz: fz * speed, on: kart.branch, owner: racer.id, age: 0, life: 5, r: 0.7, hit: [] });
      break;
    }
    case 'balloon': {
      const target = ahead(racer, race, 2) || ahead(racer, race, 1);
      if (target) things.push({ kind: 'balloon', x: kart.x, z: kart.z, y: kart.y + 2, target: target.id, owner: racer.id, age: 0, life: 6, r: 0.8 });
      break;
    }
    case 'frosting': {
      const mine = race.places.get(racer);
      for (const [r, p] of race.places) if (p < mine && !r.finished && drives(race, r)) hitKart(r.kart, id, null);
      break;
    }
    case 'dark': {
      // Only the kart just ahead of you: the nearest place in front that is still racing.
      const mine = race.places.get(racer);
      let target = null;
      let best = 0;
      for (const [r, p] of race.places) if (p < mine && p > best && !r.finished) { target = r; best = p; }
      if (target && drives(race, target)) hitKart(target.kart, 'dark', null);
      break;
    }
    case 'glitter': {
      for (const r of race.racers) {
        if (r !== racer && !r.finished && drives(race, r) && Math.hypot(r.kart.x - kart.x, r.kart.z - kart.z) < 15) hitKart(r.kart, 'glitter', null);
      }
      break;
    }
    default: break;
  }
  while (things.length > MAX_THINGS) things.shift();
}

// --- Getting hit ---
// kind: a power id, or 'spin' / 'tumble' for what tops and snowballs do.
// from: [vx, vz] the way the thing was moving, to tell if it came from behind; null if it did not.
// Returns 'hit', 'blocked' or null (could not be hit just then).
export function hitKart(kart, kind, from) {
  if (kart.loop || kart.crash) return null;
  if (kart.active.bubble > 0) {
    kart.active.bubble = 0;
    kart.hitFx = 'blocked';
    return 'blocked';
  }
  if (from && kart.active.brolly > 0) {
    const [fx, fz] = forward(kart);
    if (from[0] * fx + from[1] * fz > 0) { // moving the same way the kart faces: from behind
      kart.active.brolly = 0;
      kart.hitFx = 'blocked';
      return 'blocked';
    }
  }
  const a = kart.active;
  switch (kind) {
    case 'spin': a.spin = 0.9; kart.speed *= 0.35; break;
    case 'tumble': a.spin = 0.9; kart.speed *= 0.4; kart.vy = Math.max(kart.vy, 5); kart.grounded = false; break;
    case 'gumdrop': a.sticky = POWERS.gumdrop.seconds; kart.speed *= 0.7; break;
    case 'soap': a.slip = POWERS.soap.seconds; break;
    case 'balloon': a.lift = POWERS.balloon.seconds; kart.speed *= 0.8; break;
    case 'jelly': {
      // Bounced off sideways, away from where you hit it.
      kart.slide = (kart.slide >= 0 ? 1 : -1) * 11;
      kart.speed *= 0.55;
      kart.vy = Math.max(kart.vy, 4);
      kart.grounded = false;
      break;
    }
    case 'frosting': case 'glitter': case 'dark': a[kind] = POWERS[kind].seconds; break;
    default: break;
  }
  if (['spin', 'tumble', 'jelly'].includes(kind)) {
    kart.driftDir = 0;
    kart.charge = 0;
  }
  kart.hitFx = kind;
  return 'hit';
}

// --- Things on the road ---
// Once a physics step: move what is moving, and hit whoever runs into something.
export function stepThings(race, dt) {
  const { things, racers, track } = race;
  const byId = new Map(racers.map((r) => [r.id, r]));
  const live = (r) => !r.finished && !r.kart.loop && !r.kart.crash;
  for (const t of things) {
    t.age += dt;
    if (t.kind === 'top') {
      t.at += t.speed * dt;
      const p = track.pointAt(((t.at % track.length) + track.length) % track.length);
      t.side *= 1 - Math.min(1, dt * 0.8); // drifts to the middle of the road
      const nx = p.x + p.rx * t.side;
      const nz = p.z + p.rz * t.side;
      t.vx = (nx - t.x) / dt;
      t.vz = (nz - t.z) / dt;
      Object.assign(t, { x: nx, z: nz, y: track.groundAt(((t.at % track.length) + track.length) % track.length) });
    } else if (t.kind === 'snowball') {
      t.x += t.vx * dt;
      t.z += t.vz * dt;
      t.r = Math.min(2.2, t.r + dt * 0.4);
      const near = track.locate(t.x, t.z, t.on);
      t.on = near.on;
      if (near.dist > near.wall - t.r) t.life = 0; // breaks on the wall
      t.y = near.ground;
    } else if (t.kind === 'balloon') {
      const target = byId.get(t.target);
      if (!target || !live(target)) { t.life = 0; continue; }
      const k = target.kart;
      const dx = k.x - t.x;
      const dz = k.z - t.z;
      const d = Math.hypot(dx, dz);
      const step = 70 * dt;
      const vx = (dx / (d || 1)) * 70;
      const vz = (dz / (d || 1)) * 70;
      if (d <= step + 1) {
        if (drives(race, target)) hitKart(k, 'balloon', [vx, vz]);
        t.life = 0;
      } else {
        t.x += (dx / d) * step;
        t.z += (dz / d) * step;
        t.y += (k.y + 3 - t.y) * Math.min(1, dt * 3);
      }
      continue;
    }

    for (const r of racers) {
      if (!live(r) || t.life <= 0 || !drives(race, r)) continue;
      if (r.id === t.owner && t.age < 1) continue; // not your own, as it leaves your hands
      const k = r.kart;
      if (Math.abs(k.y - t.y) > 2.2 + (t.r || 0)) continue; // flying over it
      if (Math.hypot(k.x - t.x, k.z - t.z) > (t.r || 1) + 1.1) continue;
      if (t.kind === 'snowball') {
        if (t.hit.includes(r.id)) continue;
        t.hit.push(r.id);
        hitKart(k, 'tumble', [t.vx, t.vz]);
        continue; // it keeps rolling
      }
      const kind = t.kind === 'top' ? 'spin' : t.kind;
      hitKart(k, kind, t.kind === 'top' ? [t.vx, t.vz] : null);
      t.life = 0;
      race.onHit?.(t); // online: the others take it away too
    }
  }
  for (let i = things.length - 1; i >= 0; i--) {
    if (things[i].life <= 0 || things[i].age > things[i].life) things.splice(i, 1);
  }

  // Magnet Mitt steers you a little towards who you are chasing; a Slingshot ends once you pass them.
  for (const r of racers) {
    const k = r.kart;
    if (!k.pull) continue;
    const target = byId.get(k.pull);
    if (!target || (!(k.active.magnet > 0) && !(k.active.sling > 0))) { k.pull = null; continue; }
    if (k.active.sling > 0 && k.travel > target.kart.travel + 4) {
      k.active.sling = 0;
      k.surge = Math.min(k.surge, 0.3);
      k.pull = null;
      continue;
    }
    if (k.active.magnet > 0 && k.grounded) {
      const want = Math.atan2(target.kart.x - k.x, target.kart.z - k.z);
      const off = Math.atan2(Math.sin(want - k.heading), Math.cos(want - k.heading));
      if (Math.abs(off) < 0.6) k.heading += off * Math.min(1, dt * 2);
    }
  }
}

// --- Computer racers ---
// When a computer racer presses use (see setItemRule in ai.js). Called a few times a second.
// Fires on a press, so it lets go on the decision after each press.
export function aiItemRule(racer, racers, track, places) {
  const { kart, ai } = racer;
  if (ai.pressed) { ai.pressed = false; return false; }
  if (ai.seen !== kart.items.length) { ai.seen = kart.items.length; ai.holding = 0; } // a new one: think again
  const item = kart.items[0];
  if (!item || kart.loop || kart.crash || kart.active.spin > 0) return false;
  if (ai.holding < 0.8) return false;
  const role = POWERS[item.id].role;
  const nearLoop = track.loops.some((l) => (l - kart.trackAt + track.length) % track.length < 90);
  const others = racers.filter((r) => r !== racer && !r.finished);
  const [fx, fz] = forward(kart);
  const rel = (r) => {
    const dx = r.kart.x - kart.x;
    const dz = r.kart.z - kart.z;
    return { d: Math.hypot(dx, dz), front: dx * fx + dz * fz };
  };
  const mine = places?.get(racer) ?? 1;
  let go = false;
  if (role === 'speed' || role === 'catchup') go = kart.grounded && !nearLoop && (item.id !== 'sauce' || kart.driftDir !== 0 || ai.holding > 4);
  else if (role === 'defence') go = true;
  else if (['gumdrop', 'jelly', 'soap'].includes(item.id)) go = others.some((r) => { const q = rel(r); return q.front < -3 && q.front > -30 && q.d < 32; }) || ai.holding > 7;
  else if (['top', 'snowball'].includes(item.id)) go = others.some((r) => { const q = rel(r); return q.front > 8 && q.front < 70 && Math.abs(q.d - q.front) < 6; }) || ai.holding > 9;
  else if (item.id === 'glitter') go = others.some((r) => rel(r).d < 14) || ai.holding > 8;
  else go = mine > 1; // balloon, frosting, lights out: someone has to be ahead
  if (go) ai.pressed = true;
  return go;
}

// A computer racer with a free slot drifts across to the nearest box coming up.
// (ai.js keeps a lane, metres right of the middle of the road; this moves it.)
export function aiSeekBox(racer, cubes, track) {
  const { kart, ai } = racer;
  if (!ai) return;
  ai.seek = null;
  if (kart.items.length >= SLOTS || kart.branch >= 0) return;
  const [fx, fz] = forward(kart);
  let best = null;
  for (const c of cubes) {
    if (c.wait) continue;
    const dx = c.x - kart.x;
    const dz = c.z - kart.z;
    const front = dx * fx + dz * fz;
    if (front < 8 || front > 60) continue;
    const side = dx * -fz + dz * fx; // + to the right
    if (Math.abs(side) > ROAD + 6) continue; // on some other stretch of road
    if (!best || Math.abs(side) < Math.abs(best)) best = side;
  }
  if (best === null) return;
  const p = track.pointAt(kart.trackAt);
  const now = (kart.x - p.x) * p.rx + (kart.z - p.z) * p.rz;
  ai.seek = now + best;
}

// --- Pictures ---

// Draws a power's picture for the on-screen slot, or 'mystery' / 'gold' for the box sides.
export function drawIcon(id) {
  const box = id === 'mystery' || id === 'gold';
  const back = id === 'mystery' ? '#5b3f8c' : id === 'gold' ? '#e0a31a' : POWERS[id].color;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const dot = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  const ring = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); };
  const line = (...pts) => {
    g.beginPath();
    pts.forEach(([x, y]) => g.lineTo(x, y));
    g.stroke();
  };
  const shape = (...pts) => {
    g.beginPath();
    pts.forEach(([x, y]) => g.lineTo(x, y));
    g.closePath();
    g.fill();
  };
  const cream = '#fff6e6';
  g.fillStyle = cream;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = back;
  g.fillRect(8, 8, 112, 112);
  g.fillStyle = g.strokeStyle = cream;
  g.lineWidth = 11;
  g.lineCap = g.lineJoin = 'round';

  if (box) {
    // Our question mark: the dot is the driver's big eye, looking back at you.
    g.lineWidth = 13;
    g.beginPath();
    g.arc(64, 44, 20, Math.PI, Math.PI * 2.4);
    g.lineTo(64, 74);
    g.stroke();
    dot(64, 99, 13);
    g.fillStyle = '#2d2a3a';
    dot(66, 100, 6);
    if (id === 'gold') {
      g.fillStyle = cream;
      for (const [x, y] of [[26, 26], [102, 30], [98, 98], [28, 100]]) dot(x, y, 5);
    }
  } else if (id === 'fizz') {
    line([36, 66], [64, 38], [92, 66]);
    line([36, 92], [64, 64], [92, 92]);
    dot(34, 34, 7);
    dot(96, 38, 5);
  } else if (id === 'zap') {
    shape([70, 18], [34, 70], [60, 70], [52, 110], [94, 54], [66, 54]);
  } else if (id === 'trio') {
    g.lineWidth = 9;
    for (const x of [36, 64, 92]) line([x - 13, 76], [x, 56], [x + 13, 76]);
    dot(36, 96, 6); dot(64, 96, 6); dot(92, 96, 6);
  } else if (id === 'sauce') {
    g.fillRect(52, 20, 24, 18);
    shape([46, 40], [82, 40], [92, 104], [36, 104]);
    g.fillStyle = back;
    shape([64, 56], [74, 76], [64, 92], [54, 76]);
  } else if (id === 'moon') {
    dot(60, 64, 36);
    g.fillStyle = back;
    dot(77, 54, 30);
  } else if (id === 'top') {
    shape([28, 52], [100, 52], [64, 108]);
    g.fillRect(58, 22, 12, 32);
    g.strokeStyle = back;
    g.lineWidth = 6;
    line([40, 64], [88, 64]);
  } else if (id === 'gumdrop') {
    g.beginPath();
    g.moveTo(26, 98);
    g.quadraticCurveTo(30, 30, 64, 28);
    g.quadraticCurveTo(98, 30, 102, 98);
    g.closePath();
    g.fill();
    g.fillStyle = back;
    for (const [x, y] of [[50, 56], [74, 50], [62, 76], [84, 78], [42, 82]]) dot(x, y, 4);
  } else if (id === 'snowball') {
    dot(64, 66, 38);
    g.fillStyle = back;
    dot(52, 56, 6); dot(76, 72, 5); dot(60, 84, 4);
  } else if (id === 'jelly') {
    g.beginPath();
    g.moveTo(30, 100);
    g.lineTo(30, 46);
    g.quadraticCurveTo(64, 26, 98, 46);
    g.lineTo(98, 100);
    g.closePath();
    g.fill();
    g.strokeStyle = back;
    g.lineWidth = 6;
    line([42, 56], [42, 86]);
  } else if (id === 'balloon') {
    g.beginPath();
    g.ellipse(64, 50, 28, 34, 0, 0, Math.PI * 2);
    g.fill();
    shape([58, 84], [70, 84], [64, 92]);
    g.lineWidth = 4;
    line([64, 92], [56, 104], [68, 112]);
  } else if (id === 'soap') {
    g.lineWidth = 8;
    ring(44, 70, 20);
    ring(80, 56, 16);
    ring(78, 94, 11);
    dot(38, 64, 5);
  } else if (id === 'frosting') {
    dot(64, 70, 30);
    for (const a of [0, 1.2, 2.4, 3.6, 4.8]) dot(64 + Math.cos(a) * 36, 70 + Math.sin(a) * 34, 10);
    dot(64, 26, 9);
  } else if (id === 'glitter') {
    const star = (x, y, r) => shape([x, y - r], [x + r * 0.28, y - r * 0.28], [x + r, y], [x + r * 0.28, y + r * 0.28], [x, y + r], [x - r * 0.28, y + r * 0.28], [x - r, y], [x - r * 0.28, y - r * 0.28]);
    star(58, 58, 32);
    star(96, 92, 14);
    star(30, 98, 10);
  } else if (id === 'dark') {
    dot(64, 64, 38);
    g.fillStyle = back;
    dot(64, 64, 26);
    g.fillStyle = cream;
    dot(64, 64, 8);
  } else if (id === 'bubble') {
    ring(64, 64, 34);
    dot(52, 52, 8);
  } else if (id === 'brolly') {
    g.beginPath();
    g.arc(64, 64, 42, Math.PI, 0);
    g.closePath();
    g.fill();
    g.lineWidth = 8;
    line([64, 64], [64, 100], [52, 108]);
  } else if (id === 'magnet') {
    g.lineWidth = 18;
    g.lineCap = 'butt';
    g.beginPath();
    g.arc(64, 58, 28, Math.PI, 0, true);
    g.stroke();
    g.fillRect(27, 28, 18, 16);
    g.fillRect(83, 28, 18, 16);
  } else if (id === 'sling') {
    g.lineWidth = 9;
    line([38, 108], [64, 64], [90, 108]);
    line([64, 64], [64, 108]);
    g.lineWidth = 6;
    line([28, 30], [64, 54], [100, 30]);
    dot(64, 54, 10);
  }
  return c;
}

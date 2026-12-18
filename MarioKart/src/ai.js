// Computer racers: who they are, and how they drive.
// No graphics in here, so the same code can run on a server when racing goes online.
//
// Every race has GRID_SIZE karts. The players on this computer take their places, and computer
// racers fill the rest. Each one gets a random vehicle and a driver from the roster that nobody else
// in the race has. When there are more empty places than free roster drivers, the rest get a
// made-up driver with a random look, so no two racers look the same.
//
// A computer racer drives through racer.input, the same { steer, go, brake, hop, drift, use } a
// player's controls give, so stepKart treats everyone alike.

import { createRacer } from './racers.js';
import { PARTS, KINDS } from './garage.js';
import { randomLook, readLook } from './character.js';
import { ROSTER, CUSTOM_ID, lookFor } from './roster.js';
import { ROAD } from './track.js';

export const GRID_SIZE = 10;

const THINK = 1 / 30; // seconds between decisions; the karts themselves still move at 120 Hz
const LOOK_AHEAD = 9; // metres ahead to aim at, plus a bit more with speed
const LANE = 5; // how far either side of the middle line a racer likes to drive
const BRAKING = 26; // metres per second, per second: a little under what the brakes can do
const LOOP_RUN_UP = 160; // never slow down this close before a loop
const CANYON_RUN_UP = 140; // or before a canyon jump

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const shuffle = (list) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

export const randomBuild = () => Object.fromEntries(KINDS.map(({ kind }) => [kind, pick(PARTS[kind])]));

// Who drives the empty places on the grid. players: the racers already in it ({ char, name }).
// Returns the computer racers, not yet on the grid.
export function makeComputerRacers(count, players = []) {
  const free = shuffle(ROSTER.filter((c) => !players.some((p) => p.char === c.id)));
  const names = new Set(players.map((p) => p.name));
  return Array.from({ length: Math.max(0, count) }, (_, i) => {
    const c = free[i];
    let look;
    if (c) look = lookFor(c.id);
    else {
      // No roster driver left: someone new, with a name nobody else has.
      do look = randomLook(); while (names.has(look.name) || ROSTER.some((d) => d.name === look.name));
    }
    names.add(look.name);
    const racer = createRacer({
      id: `cpu${i + 1}`, name: c ? c.name : look.name, control: 'ai',
      build: randomBuild(), look: readLook(look), char: c ? c.id : CUSTOM_ID,
    });
    resetDriver(racer);
    return racer;
  });
}

// Back to the grid: forget everything from the last go (R restarts the same racers).
export function resetDriver(racer) {
  racer.ai = newBrain();
  racer.input = racer.ai.input;
}

// What a computer racer remembers between decisions. Each one drives a little differently.
function newBrain() {
  return {
    think: Math.random() * THINK, // so they do not all decide on the same step
    lane: (Math.random() * 2 - 1) * LANE,
    laneDrift: 0,
    pace: 0.9 + Math.random() * 0.1, // share of top speed on the straights
    drifts: Math.random() < 0.6, // some drift through long bends for the boost, some do not
    stuck: 0,
    reversing: 0,
    lastTravel: 0,
    route: new Map(), // branch index -> taking it this time round
    holding: 0, // seconds an item has been held
    seek: null, // a lane to aim for instead, for a mystery box
    input: { steer: 0, go: 0, brake: 0, hop: false, drift: false, use: false, swap: false },
  };
}

// --- Items ---
// When a computer racer uses what it holds. The booster update replaces this with its own rule,
// which can look at everyone in the race (to aim sabotage, say): setItemRule(fn).
// fn(racer, racers, track) returns true to press use on this decision. powers.js sets it.
let itemRule = defaultItemRule;
export function setItemRule(fn) { itemRule = fn || defaultItemRule; }

function defaultItemRule(racer, racers, track) {
  const { kart, ai } = racer;
  const item = kart.items[0]?.id;
  if (!item || kart.loop || kart.crash || !kart.grounded) return false;
  if (ai.holding < 1.5) return false; // a moment's thought first
  // Jumps and boosts are wasted just before a loop; anything else, any time.
  if (['fizz', 'moon'].includes(item) && nearLoop(track, kart, 90)) return false;
  return true;
}

const nearLoop = (track, kart, metres) => track.loops.some((l) => {
  const d = (l - kart.trackAt + track.length) % track.length;
  return d < metres;
});
const nearCanyon = (track, kart, metres) => track.ramps.some((r) => {
  if (r.type !== 'canyon') return false;
  const d = (r.at - kart.trackAt + track.length) % track.length;
  return d < metres || (kart.trackAt >= r.at && kart.trackAt < r.at + r.length + r.launch);
});

// --- Driving ---

// The road the racer is following: the main road, or a side road it is on or turning into.
// Returns { path, at, side } where at is how far along that path the kart is.
function following(racer, track) {
  const { kart, ai } = racer;
  if (kart.branch >= 0) {
    const b = track.branches[kart.branch];
    return { path: b, at: b.nearest(kart.x, kart.z).at, open: true };
  }
  for (const b of track.branches) {
    const before = (b.from - kart.trackAt + track.length) % track.length;
    if (before > 80 && before < track.length - 20) {
      ai.route.delete(b.index); // past it, or far off: decide again next lap
      continue;
    }
    if (!ai.route.has(b.index)) ai.route.set(b.index, Math.random() < 0.5);
    if (ai.route.get(b.index)) return { path: b, at: b.nearest(kart.x, kart.z).at, open: true };
  }
  return { path: track, at: kart.trackAt, open: false };
}

const pointOn = (route, at) => route.path.pointAt(route.open ? clamp(at, 0, route.path.length - 0.01)
  : (at + route.path.length) % route.path.length);

// How fast to be going now, to make the bends coming up.
function safeSpeed(route, T) {
  let best = Infinity;
  const turn = T.turn * 0.9; // a little short of what the kart can do, to keep some in hand
  const grip = (T.cornerGrip ?? 20) * 0.85;
  for (let d = 0; d <= 84; d += 7) {
    const a = pointOn(route, route.at + d);
    const b = pointOn(route, route.at + d + 8);
    const bend = Math.abs(wrapAngle(Math.atan2(b.tx, b.tz) - Math.atan2(a.tx, a.tz))) / 8; // radians per metre
    if (bend < 1e-4) continue;
    const corner = Math.min(turn / bend, Math.sqrt(grip / bend));
    best = Math.min(best, Math.sqrt(corner * corner + 2 * BRAKING * d));
  }
  return best;
}

// How much the road turns over the next stretch: + right, - left, in radians.
function turnAhead(route, from, to) {
  const a = pointOn(route, route.at + from);
  const b = pointOn(route, route.at + to);
  return -wrapAngle(Math.atan2(b.tx, b.tz) - Math.atan2(a.tx, a.tz));
}

// Decide this racer's controls. Called every physics step; really thinks THINK times a second.
// players: the racers driven by people, for the catch-up rule.
export function drive(racer, track, racers, dt, players = []) {
  const { kart, ai, T } = racer;
  const input = ai.input;
  racer.input = input;
  if (kart.items.length) ai.holding += dt; else ai.holding = 0;
  ai.think -= dt;
  if (ai.think > 0) return;
  ai.think += THINK;
  input.hop = false;
  input.use = itemRule(racer, racers, track);
  if (kart.crash || !T) return;

  // Stuck against something: back off for a moment, steering the other way.
  if (ai.reversing > 0) {
    ai.reversing -= THINK;
    Object.assign(input, { go: 0, brake: 1, drift: false });
    return;
  }
  ai.stuck = kart.travel - ai.lastTravel < 0.05 && !kart.loop ? ai.stuck + THINK : 0;
  ai.lastTravel = kart.travel;
  if (ai.stuck > 1.2) {
    ai.stuck = 0;
    ai.reversing = 0.8;
    input.steer = -(Math.sign(input.steer) || 1); // backing out turns the nose the other way
    return;
  }

  const route = following(racer, track);

  // Wander slowly across the road so the pack spreads out.
  ai.laneDrift += (Math.random() * 2 - 1) * 0.6 * THINK;
  ai.laneDrift = clamp(ai.laneDrift, -1, 1);
  ai.lane = clamp(ai.lane + ai.laneDrift * THINK, -LANE, LANE);
  const width = route.open ? Math.min(LANE, (route.path.road ?? ROAD) - 3) : LANE;
  // Heading for a mystery box (powers.js aiSeekBox sets seek) beats wandering.
  const lane = !route.open && ai.seek != null ? clamp(ai.seek, -(ROAD - 3), ROAD - 3) : clamp(ai.lane, -width, width);

  // Aim at a spot on the road a little ahead.
  const ahead = LOOK_AHEAD + Math.max(0, kart.speed) * 0.35;
  const p = pointOn(route, route.at + ahead);
  const tx = p.x + p.rx * lane;
  const tz = p.z + p.rz * lane;
  const want = Math.atan2(tx - kart.x, tz - kart.z);
  const off = wrapAngle(want - kart.heading); // + means the spot is to the left
  let steer = clamp(-off * 2.6, -1, 1);
  // Frosted, glittered or in the dark: a computer racer cannot see well either, and wobbles.
  const blind = Math.max(kart.active.frosting || 0, kart.active.glitter || 0, kart.active.dark || 0);
  if (blind > 0) steer = clamp(steer + Math.sin(ai.lane * 7 + kart.travel * 0.15) * 0.55, -1, 1);

  // Speed: as fast as the bends ahead allow, flat out before loops and canyon jumps.
  const flatOut = !route.open && (nearLoop(track, kart, LOOP_RUN_UP) || nearCanyon(track, kart, CANYON_RUN_UP));
  const top = T.topSpeed * paceFor(racer, players);
  const limit = flatOut ? Infinity : Math.min(top, safeSpeed(route, T));
  let go = 1;
  let brake = 0;
  if (kart.speed > limit + 2) brake = clamp((kart.speed - limit) / 6, 0.2, 1);
  else if (kart.speed > limit) go = 0;
  if (flatOut) { go = 1; brake = 0; }

  // Drifting through long bends earns a boost, like a player would.
  let drift = false;
  if (ai.drifts && kart.grounded && !route.open) {
    const bend = turnAhead(route, 0, 30);
    if (kart.driftDir) drift = Math.sign(bend) === kart.driftDir && Math.abs(bend) > 0.25 && Math.abs(off) < 0.9;
    else drift = Math.abs(bend) > 0.6 && kart.speed > 20 && Math.sign(steer) === Math.sign(bend) && Math.abs(steer) > 0.4;
    if (drift) brake = 0;
  }
  Object.assign(input, { steer, go, brake, drift });
}

// A computer racer far ahead of every player eases off a little; one far behind them all stops
// holding back. Players are never slowed down.
function paceFor(racer, players) {
  const { ai, kart } = racer;
  if (!players.length) return ai.pace;
  const travel = players.map((p) => p.kart.travel);
  if (kart.travel > Math.max(...travel) + 250) return ai.pace - 0.06;
  if (kart.travel < Math.min(...travel) - 150) return 1;
  return ai.pace;
}

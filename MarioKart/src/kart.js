// Kart driving rules. This is arcade physics: the kart goes where it points,
// and sliding is added on top, so it always stays controllable.
// No graphics code in here, so the same rules can drive computer karts later.

import { LOOP_RADIUS, LOOP_SIDE, PAD, TUNNEL_HEIGHT, CUT, ROAD } from './track.js';

const GRAVITY = 32;
const MOON_GRAVITY = 9;
const MOON_JUMP = 11;

// Gliding: the wings open by themselves this high above the ground.
const GLIDE_HEIGHT = 1.2;
const GLIDE_GRAVITY = 16;
const GLIDE_FALL = 4; // gentle falling speed with the wings open
const DIVE_FALL = 13; // falling speed while holding brake
// Air drag on the wings, as a share of top speed per second at top speed. It grows with the square
// of speed, like real drag, so a fast glide bleeds speed quickly and a slow one hardly at all.
// Champ: long glides should not be a bad choice, so the drag is gentle.
const AIR_DRAG = 0.1;
// Falling pays for flying: a normal glide's sink gives back this much (same units), so a long glide
// settles at about 88% of top speed (sqrt(FALL_PUSH / AIR_DRAG)). A dive falls 3x faster, so it
// gains speed back, up to the wings' top speed. Still climbing gives nothing back.
const FALL_PUSH = 0.0774;
// Every jump (a hop, an air jump) kicks you forwards a little: this share of top speed. It can push
// you a little past your top speed, which then eases away, so hopping all the time gains almost nothing.
const JUMP_KICK = 0.04;
const KICK_CAP = 1.05;
const KICK_EVERY = 1; // seconds: one kick at most this often, so hopping non-stop is not a second engine
const MAX_LAUNCH = 14;
// Loops: climbing costs speed, and at the top only speed keeps you on.
const LOOP_GRAVITY = 15;
const LOOP_PUSH = 4; // how much the engine helps inside a loop
const RUN_UP = 75; // after a wipeout you restart this many metres before the loop
const RESTART_SPEED = 14;
const WIPEOUT_TIME = 0.9; // seconds between hitting the ground and coming back
export const LOOP_SAFE_SPEED = 26; // enter slower than this and you will probably fall
const STEP_UP = 0.7; // anything taller than this is a wall, like the back of a ramp
const KART_RADIUS = 1.1;
// How far the middle of the kart stays from the barrier between two legs of a hairpin: half the
// kart, half a barrier block (0.9 wide in world.js) and a little room.
const STRIP_CLEAR = KART_RADIUS + 0.45 + 0.15;
const MIN_DRIFT_SPEED = 12;
// A drift can turn this much harder than the tyres' grip allows in a normal turn: it is a slide,
// not magic, so a hairpin still needs braking for even with a drift.
const DRIFT_GRIP = 1.2;

// Hold a drift this long (seconds, roughly) to earn each boost level.
const TIERS = [
  { charge: 0.8, boost: 0.55 },
  { charge: 1.8, boost: 1.0 },
  { charge: 3.0, boost: 1.6 },
];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

export function createKart(track) {
  const s = track.samples[0];
  return {
    x: s.x, y: 0, z: s.z,
    heading: Math.atan2(s.tx, s.tz),
    speed: 0, // forwards
    slide: 0, // sideways, positive is right
    vy: 0,
    grounded: true,
    climb: 0, // how fast the ground is lifting the kart
    gliding: false,
    loop: null, // { at, angle, side } while going round a loop
    loopNext: null, // the loop a kart is flying into, until it meets the road
    crash: null, // { vx, vy, vz, loop, landed } while falling off a loop
    pitch: 0, // nose up or down, only for looks
    steer: 0,
    lean: 0, // extra body angle, only for looks
    driftDir: 0, // -1 left, 0 not drifting, 1 right
    charge: 0,
    boost: 0, // seconds of boost left
    hopHeld: false,
    airJumps: 0, // jumps left before touching the ground again
    kickWait: 0, // seconds until a jump can kick you forwards again
    useHeld: false,
    items: [], // the power-ups being carried, front first: [{ id, uses }] (powers.js)
    active: {}, // seconds left of each power or hit on this kart, by name (powers.js)
    surge: 0, // seconds left of a power-up boost
    surgePower: 1, // its top speed multiplier
    pull: null, // the racer a Magnet Mitt or Slingshot is chasing
    spinLook: 0, // how far round a spin-out has turned the kart, only for looks
    hitFx: null, // what last hit it, for effects (cleared by the game each step)
    onGrass: false,
    onDirt: false,
    branch: -1, // which side route the kart is on, -1 for the main road
    travel: 0, // distance along the track since the start
    trackAt: 0,
    offAt: null, // where on the track the kart flew out over the barriers, while it is out there
    flown: 0, // how far it has flown since
  };
}

export function driftTier(kart) {
  return TIERS.filter((t) => kart.charge >= t.charge).length;
}

// input: { steer: -1..1, go: 0..1, brake: 0..1, hop: true/false, drift: true/false, use: true/false }
// Returns what happened, for effects: { boosted, bump, used, landed, wiped, respawned }
export function stepKart(kart, inputGiven, dt, track, T) {
  let input = inputGiven;
  const events = { boosted: 0, bump: 0, used: null, landed: false, wiped: false, respawned: false, pad: false, airJump: false };
  const { grounded } = kart;
  let jump = 0;

  kart.steer += (input.steer - kart.steer) * ease(T.steerRate ?? 8, dt); // lazier than a snap: a tap no longer flicks the kart round

  // --- Power-ups ---
  // What each one does is in powers.js; here the kart lets go of it, and Moon Hop jumps.
  const { active } = kart;
  const surging = kart.surge > 0;
  for (const id in active) {
    // A boost shakes frosting off faster.
    const fade = id === 'frosting' && (surging || kart.boost > 0) ? 3 : 1;
    active[id] = Math.max(0, active[id] - dt * fade);
  }
  const spinning = active.spin > 0;
  if (spinning) {
    // Spun out: no control until it has gone all the way round.
    kart.spinLook += (Math.PI * 2 * dt) / 0.9;
    input = { ...input, steer: 0, go: 0, brake: 0, hop: false, drift: false, use: false };
    kart.speed *= Math.exp(-3 * dt);
  } else if (kart.spinLook) kart.spinLook = 0;
  if (active.slip > 0) {
    // On soap: the wheels wander whatever you do.
    input = { ...input, steer: clamp(input.steer * 0.4 + Math.sin(active.slip * 11) * 0.9, -1, 1), drift: false };
  }
  if (input.use && !kart.useHeld && kart.items.length && !kart.loop && !kart.crash && !spinning) {
    const item = kart.items[0];
    events.used = item.id;
    item.uses -= 1;
    if (item.uses <= 0) kart.items.shift();
    if (item.id === 'moon') jump = MOON_JUMP;
  }
  kart.useHeld = input.use;
  if (input.swap && !kart.swapHeld && kart.items.length === 2) kart.items.reverse();
  kart.swapHeld = input.swap;

  if (kart.crash) {
    stepCrash(kart, dt, track, events);
    return events;
  }
  if (kart.loop) {
    stepLoop(kart, input, dt, track, T);
    return events;
  }

  // --- Hop and drift ---
  if (grounded) kart.airJumps = Math.round(T.airJumps ?? 0);
  if (input.hop && !kart.hopHeld && !jump) {
    if (grounded) jump = T.hop;
    else if (kart.airJumps > 0) {
      // Air jump: replaces the falling speed, so it always lifts you.
      kart.airJumps -= 1;
      jump = T.airJump;
      events.airJump = true;
    }
  }
  kart.hopHeld = input.hop;

  if (kart.driftDir) {
    if (!input.drift || kart.gliding) {
      cashInDrift(kart, events);
    } else if (kart.speed < MIN_DRIFT_SPEED * 0.75) {
      endDrift(kart);
    }
  } else if (input.drift && grounded && !jump
    && Math.abs(input.steer) > 0.3 && kart.speed > MIN_DRIFT_SPEED) {
    kart.driftDir = Math.sign(input.steer);
  }

  const into = kart.steer * kart.driftDir; // 1 = steering into the drift
  if (kart.driftDir && !kart.onGrass) kart.charge += dt * (T.driftCharge ?? 1) * (active.sauce > 0 ? 2 : 1) * (0.8 + 0.5 * Math.max(0, into));

  // --- Speed ---
  const boosting = kart.boost > 0 || kart.surge > 0;
  const power = Math.max(kart.boost > 0 ? T.boostPower : 1, kart.surge > 0 ? kart.surgePower : 1);
  kart.boost = Math.max(0, kart.boost - dt);
  kart.surge = Math.max(0, kart.surge - dt);
  let max = T.topSpeed;
  if (boosting) max *= power;
  else if (kart.gliding) max *= T.airSpeed ?? 1;
  else {
    if (kart.onGrass) max *= T.grassSpeed;
    // A dirt road is as quick as tarmac; it is off its edge, in the loose dirt, that you slow down.
    // Hard normal turns cost a little speed. Drifting does not, so it is worth learning.
    if (!kart.driftDir) max *= 1 - 0.12 * (T.cornerLoss ?? 1) * Math.abs(kart.steer);
  }

  // Stuck in a gumdrop, or lifted by a balloon.
  if (active.sticky > 0) max *= 0.5;
  if (active.lift > 0) max *= 0.6;

  if (kart.gliding && !boosting) {
    // No engine in the air: drag slows the wings, and only height turns back into speed.
    // Brake dives (see below): it trades height for speed. Better wings (airSpeed) have less drag.
    if (kart.speed > 0) {
      const u = kart.speed / T.topSpeed;
      const rush = Math.max(1, kart.speed / 34);
      const sink = Math.max(0, -kart.vy) / (rush * GLIDE_FALL * (T.airFall ?? 1));
      const pull = FALL_PUSH * Math.min(sink, DIVE_FALL / GLIDE_FALL) - AIR_DRAG * u * u / (T.airSpeed ?? 1);
      kart.speed = Math.max(0, kart.speed + pull * T.topSpeed * dt);
    }
  } else if (input.brake > 0.1 && !boosting) {
    if (kart.speed > 0) kart.speed -= 42 * (T.brake ?? 1) * input.brake * dt;
    else kart.speed = Math.max(-T.topSpeed * 0.3, kart.speed - 16 * input.brake * dt);
  } else if (boosting || input.go > 0.1) {
    const push = boosting ? T.accel * 3 : T.accel * input.go;
    if (kart.speed < max) {
      kart.speed = Math.min(max, kart.speed + push * (1 - 0.85 * Math.max(0, kart.speed) / max) * dt);
    }
  } else {
    kart.speed *= Math.exp(-0.9 * dt);
    if (Math.abs(kart.speed) < 0.15) kart.speed = 0;
  }
  kart.kickWait = Math.max(0, (kart.kickWait ?? 0) - dt);
  if (jump && kart.speed > 0 && kart.kickWait === 0) {
    kart.kickWait = KICK_EVERY;
    kart.speed = Math.max(kart.speed, Math.min(max * KICK_CAP, kart.speed + JUMP_KICK * T.topSpeed));
  }
  // Too fast for this surface: ease down instead of snapping.
  if (kart.speed > max) kart.speed += (max - kart.speed) * ease(2.5, dt);

  // --- Steering --- (positive = turning right)
  // The tyres can only push sideways so hard (T.cornerGrip, metres per second per second), so the
  // faster you go, the wider the tightest turn: at full speed even full lock only takes a gentle
  // bend, and tight corners need braking for. The whole stick is still used: full lock is always
  // the tightest turn there is at that speed.
  const speed = Math.max(1, Math.abs(kart.speed));
  const cornerGrip = T.cornerGrip ?? 23;
  let turnRate;
  if (kart.driftDir) {
    const most = T.driftTurn * 1.55;
    turnRate = kart.driftDir * T.driftTurn * (1 + 0.55 * into) * Math.min(1, (DRIFT_GRIP * cornerGrip) / (speed * most));
  } else {
    const bite = clamp(kart.speed / 8, -1, 1);
    turnRate = kart.steer * Math.min(T.turn * Math.abs(bite), cornerGrip / speed) * Math.sign(bite);
  }
  if (!grounded) turnRate *= kart.gliding ? 0.8 * (T.airTurn ?? 1) : 0.6;
  kart.heading -= turnRate * dt;

  const slideTarget = -turnRate * kart.speed * (kart.driftDir ? T.driftSlide : 0.008);
  const grip = T.grip ?? 16;
  kart.slide += (slideTarget - kart.slide) * ease(kart.driftDir ? grip * 0.45 : grip, dt);

  const leanTarget = kart.driftDir ? -kart.driftDir * (0.42 + 0.14 * into) : -kart.steer * 0.08;
  kart.lean += (leanTarget - kart.lean) * ease(9, dt);

  // --- Move ---
  const fx = Math.sin(kart.heading);
  const fz = Math.cos(kart.heading);
  let vx = fx * kart.speed - fz * kart.slide;
  let vz = fz * kart.speed + fx * kart.slide;
  const from = { x: kart.x, z: kart.z };
  kart.x += vx * dt;
  kart.z += vz * dt;

  // --- Loops ---
  // A kart in the air at the way in keeps flying, and joins the loop where its path meets the
  // curve of the road, so a jump is never pulled down out of the sky.
  const was = kart.trackAt;
  for (const loop of kart.branch < 0 ? track.loops : []) {
    const now = track.nearest(kart.x, kart.z);
    const into = now.at - loop;
    if (into >= 0 && into < LOOP_RADIUS && (was < loop || kart.loopNext === loop)) {
      const angle = Math.asin(into / LOOP_RADIUS);
      const surface = LOOP_RADIUS * (1 - Math.cos(angle));
      if (kart.y > surface + 0.05) {
        kart.loopNext = loop; // still above the road: wait for it to curve up to meet us
        continue;
      }
      kart.loopNext = null;
      const t = angle / (Math.PI * 2);
      const side = (kart.x - now.x) * -now.tz + (kart.z - now.z) * now.tx + LOOP_SIDE * (1 - 2 * t * t * (3 - 2 * t));
      cashInDrift(kart, events);
      kart.loop = { at: loop, angle, side: clamp(side, -2.4, 2.4) };
      Object.assign(kart, { vy: 0, climb: 0, grounded: true, gliding: false, onGrass: false, slide: 0 });
      stepLoop(kart, input, dt, track, T);
      return events;
    }
    if (kart.loopNext === loop) kart.loopNext = null; // flew right over it
    if (was >= loop && was - loop < 6 && now.at < loop && loop - now.at < 6) {
      // Loops are one way only.
      events.bump = Math.abs(kart.speed);
      kart.x = from.x;
      kart.z = from.z;
      kart.speed *= -0.4;
    }
  }

  // --- Walls: push back in, bounce a little, turn along the wall ---
  // Only on the ground: in the air nothing holds you in, and you can fly out over the barriers.
  // Down in a mine there is rock all round, so its walls hold you in the air as well.
  // A wall facing out along (nx, nz): lose the speed into it, keep the speed along it, and turn
  // to run along the road (tx, tz).
  const hitWall = (nx, nz, tx, tz) => {
    const hit = vx * nx + vz * nz;
    if (hit <= 0) return;
    vx -= nx * hit * 1.4;
    vz -= nz * hit * 1.4;
    const keep = 1 - Math.min(0.4, hit / T.topSpeed * 0.5);
    kart.speed = (vx * fx + vz * fz) * keep;
    kart.slide = -vx * fz + vz * fx;
    const along = Math.sign(fx * tx + fz * tz) || 1;
    const wanted = Math.atan2(tx * along, tz * along);
    const off = Math.atan2(Math.sin(wanted - kart.heading), Math.cos(wanted - kart.heading));
    kart.heading += off * ease(6, dt);
    if (hit > 3) {
      events.bump = Math.max(events.bump, hit);
      endDrift(kart);
    }
  };
  const wasOn = kart.branch;
  let near = track.locate(kart.x, kart.z, kart.branch);
  const strip = wasOn < 0 && near.on < 0 && kart.offAt === null;
  // Hopping from one leg of a hairpin to the other, across the strip between them: that is a barrier.
  // Only a backstop now: the strip wall below keeps the kart off that barrier before it gets there.
  if (strip) {
    const jump = Math.abs(((near.at - kart.trackAt + track.length * 1.5) % track.length) - track.length / 2);
    if (jump > CUT) {
      events.bump = Math.abs(kart.speed);
      kart.x = from.x;
      kart.z = from.z;
      near = track.locate(kart.x, kart.z, kart.branch);
      const nx = (kart.x - near.x) / (near.dist || 1);
      const nz = (kart.z - near.z) / (near.dist || 1);
      hitWall(nx, nz, near.tx, near.tz);
    }
  }
  // The barrier row down the middle of the strip between two legs of road (world.js puts it
  // where the nearest leg swaps). Feel for it just past the kart's side and treat it like any
  // wall, so the kart slides along it instead of nosing in and sticking.
  if (strip && near.dist > ROAD - STRIP_CLEAR) {
    const ox = (kart.x - near.x) / (near.dist || 1);
    const oz = (kart.z - near.z) / (near.dist || 1);
    const other = track.nearest(kart.x + ox * STRIP_CLEAR, kart.z + oz * STRIP_CLEAR);
    const swap = Math.abs(((other.at - near.at + track.length * 1.5) % track.length) - track.length / 2);
    if (swap > CUT) {
      // From this leg's middle towards the other's; the barrier is halfway.
      let nx = other.x - near.x;
      let nz = other.z - near.z;
      const gap = Math.hypot(nx, nz) || 1;
      nx /= gap;
      nz /= gap;
      const into = (kart.x - near.x) * nx + (kart.z - near.z) * nz - gap / 2 + STRIP_CLEAR;
      if (into > 0) {
        kart.x -= nx * into;
        kart.z -= nz * into;
        hitWall(-nx, -nz, near.tx, near.tz);
        near = track.locate(kart.x, kart.z, kart.branch);
      }
    }
  }
  kart.branch = near.on;
  const limit = near.wall - KART_RADIUS;
  const sunk = near.on >= 0 && near.ground < -5;
  let pushed = false;
  if (near.dist > limit && (kart.grounded || sunk)) {
    pushed = true;
    const nx = (kart.x - near.x) / near.dist;
    const nz = (kart.z - near.z) / near.dist;
    kart.x = near.x + nx * limit;
    kart.z = near.z + nz * limit;
    hitWall(nx, nz, near.tx, near.tz);
  }

  // The road narrows before a loop and guides the kart to the way in.
  const funnel = near.on < 0 && track.funnelAt(near.at);
  if (funnel) {
    const side = (kart.x - near.x) * -near.tz + (kart.z - near.z) * near.tx;
    const push = clamp(side, funnel[0], funnel[1]) - side;
    if (push) {
      kart.x += push * -near.tz;
      kart.z += push * near.tx;
      const off = Math.atan2(near.tx, near.tz) - kart.heading;
      if (Math.cos(off) > 0) kart.heading += Math.atan2(Math.sin(off), Math.cos(off)) * ease(5, dt);
    }
  }

  // Out over the barriers: remember where you left the road, and how far you have flown.
  let outside = near.dist > limit && !sunk && !pushed; // pushed back in by a wall is not out
  if (outside && kart.offAt === null) {
    kart.offAt = kart.trackAt;
    kart.flown = 0;
  }
  if (kart.offAt !== null) kart.flown += Math.hypot(kart.x - from.x, kart.z - from.z);

  // --- Up and down: ramps, jumps and gliding ---
  let ground = outside ? track.terrainAt(kart.x, kart.z) : near.ground;
  if (ground - kart.y > STEP_UP) {
    // Ran into the tall back of a ramp: bounce off it.
    events.bump = Math.max(events.bump, Math.abs(kart.speed));
    kart.x = from.x;
    kart.z = from.z;
    kart.speed *= -0.4;
    endDrift(kart);
    near = track.locate(kart.x, kart.z, kart.branch);
    kart.branch = near.on;
    outside = near.dist > limit && !sunk && !pushed;
    ground = outside ? track.terrainAt(kart.x, kart.z) : near.ground;
  }

  if (jump) {
    kart.vy = jump + (grounded ? Math.max(0, kart.climb) : 0);
    kart.grounded = false;
  } else if (grounded && ground < kart.y - 0.15) {
    kart.vy = clamp(kart.climb, 0, MAX_LAUNCH); // drove off the end of a ramp
    kart.grounded = false;
  }

  if (kart.grounded) {
    kart.climb = (ground - kart.y) / dt;
    kart.y = ground;
  } else {
    // Very fast karts come down sooner, so a flight never overshoots the next corner.
    const rush = Math.max(1, kart.speed / 34);
    const glideGravity = active.moon ? MOON_GRAVITY : GLIDE_GRAVITY;
    if (kart.gliding) {
      kart.vy -= glideGravity * rush * dt;
      kart.vy = Math.max(kart.vy, -rush * (input.brake > 0.1 ? DIVE_FALL : GLIDE_FALL * (T.airFall ?? 1)));
    } else {
      kart.vy -= (active.moon ? MOON_GRAVITY : GRAVITY) * dt;
    }
    kart.y += kart.vy * dt;
    const down = kart.y <= ground || (ground < -5 && kart.y < -1);
    if (kart.offAt !== null && down && !backOnTrack(kart, near, outside, track)) {
      offCourse(kart, near, vx, vz, Math.min(ground, kart.y), track, T);
      return events;
    }
    if (ground < -5 && kart.y < -1 && (near.on < 0 || outside)) {
      // Fell into a valley: tumble to the bottom, then try again from before the ramp, at full speed.
      const r = track.ramps.find((q) => near.at >= q.at && near.at <= q.at + q.length);
      kart.crash = {
        vx, vz, vy: kart.vy, loop: r ? r.at : near.at, floor: ground + 0.6, back: 150, speed: T.topSpeed, landed: 0,
      };
      Object.assign(kart, { gliding: false, boost: 0, surge: 0 });
      endDrift(kart);
      return events;
    }
    if (kart.y - ground > GLIDE_HEIGHT) kart.gliding = true;
    if (kart.y <= ground) {
      events.landed = kart.gliding;
      Object.assign(kart, { y: ground, vy: 0, climb: 0, grounded: true, gliding: false });
    }
  }
  // Inside a tunnel the roof stops a jump.
  const roof = sunk && track.rockAt(near.x, near.z) - ground > TUNNEL_HEIGHT ? ground + TUNNEL_HEIGHT - 1.6 : Infinity;
  if (kart.y > roof) {
    kart.y = roof;
    kart.vy = Math.min(kart.vy, 0);
  }

  const pitchTarget = kart.grounded ? Math.atan2(kart.climb, Math.max(8, Math.abs(kart.speed)))
    : kart.gliding ? clamp(kart.vy * 0.035, -0.4, 0.4) : 0;
  kart.pitch += (pitchTarget - kart.pitch) * ease(10, dt);

  kart.onGrass = near.dist > near.road + 0.5 && kart.grounded;
  kart.onDirt = near.surface === 'dirt' && kart.grounded;

  // Boost pads
  if (kart.grounded) {
    const side = (kart.x - near.x) * -near.tz + (kart.z - near.z) * near.tx;
    const pads = near.on < 0 ? track.pads : track.branches[near.on].pads;
    const pad = pads.find((p) => near.u >= p.at && near.u <= p.at + PAD.length && Math.abs(side - p.side) < (p.half ?? PAD.half));
    if (pad) {
      if (kart.boost < PAD.seconds * 0.5) events.pad = true;
      kart.boost = Math.max(kart.boost, PAD.seconds);
    }
  }

  // --- Progress: driving backwards counts down, so laps cannot be cheated ---
  if (kart.offAt !== null) return events; // out over the barriers: counted when you land
  let moved = near.at - kart.trackAt;
  if (moved > track.length / 2) moved -= track.length;
  if (moved < -track.length / 2) moved += track.length;
  kart.travel += moved;
  kart.trackAt = near.at;

  return events;
}

// Going round: speed holds the wheels on, and steering moves you from side to side.
function stepLoop(kart, input, dt, track, T) {
  const { loop } = kart;
  const boosting = kart.boost > 0 || kart.surge > 0;
  const power = Math.max(kart.boost > 0 ? T.boostPower : 1, kart.surge > 0 ? kart.surgePower : 1);
  kart.boost = Math.max(0, kart.boost - dt);
  kart.surge = Math.max(0, kart.surge - dt);
  const max = T.topSpeed * (boosting ? power : 1);
  if (kart.speed > max) kart.speed += (max - kart.speed) * ease(2.5, dt);
  else if (boosting || input.go > 0.1) kart.speed += LOOP_PUSH * (boosting ? 3 : input.go) * dt;
  if (!boosting) kart.speed -= 20 * input.brake * dt;
  const g = LOOP_GRAVITY * (T.loopGravity ?? 1); // lighter in a slow class, so its top speed still makes it round
  kart.speed -= g * Math.sin(loop.angle) * dt; // slower going up, faster coming down

  loop.angle += (kart.speed / LOOP_RADIUS) * dt;
  loop.side = clamp(loop.side + kart.steer * 7 * dt, -2.4, 2.4);
  kart.lean += (0 - kart.lean) * ease(9, dt);

  const road = track.pointAt(loop.at);

  // Upside down, the push of going round has to beat gravity. On the way up, just keep moving.
  const grip = kart.speed ** 2 / LOOP_RADIUS + g * Math.cos(loop.angle);
  if (kart.speed < 2 || grip < 0) {
    const along = kart.speed * Math.cos(loop.angle);
    kart.crash = {
      vx: road.tx * along,
      vz: road.tz * along,
      vy: kart.speed * Math.sin(loop.angle),
      loop: loop.at,
      landed: 0, // seconds since hitting the ground
    };
    kart.loop = null;
    kart.grounded = false;
    kart.boost = 0;
    kart.surge = 0;
    return;
  }

  const off = Math.atan2(road.tx, road.tz) - kart.heading;
  kart.heading += Math.atan2(Math.sin(off), Math.cos(off)) * ease(14, dt);

  if (loop.angle < Math.PI * 2) {
    const p = track.loopPoint(loop.at, loop.angle, loop.side);
    kart.x = p.x;
    kart.z = p.z;
    kart.y = p.y;
    kart.pitch = loop.angle;
    return;
  }

  // Out again, just past the start of the loop.
  const beyond = 0.5 + (loop.angle - Math.PI * 2) * LOOP_RADIUS;
  const p = track.loopPoint(loop.at, Math.PI * 2, loop.side);
  kart.x = p.x + road.tx * beyond;
  kart.z = p.z + road.tz * beyond;
  kart.y = 0;
  kart.pitch = 0;
  kart.loop = null;
  const { at } = track.nearest(kart.x, kart.z);
  kart.travel += at - kart.trackAt;
  kart.trackAt = at;
}

// Falling off a loop, hitting the ground, then coming back for another try.
function stepCrash(kart, dt, track, events) {
  const { crash } = kart;
  if (!crash.landed) {
    crash.vy -= GRAVITY * dt;
    kart.x += crash.vx * dt;
    kart.z += crash.vz * dt;
    kart.y += crash.vy * dt;
    kart.pitch += 5 * dt; // tumble
    const floor = crash.floor ?? 0;
    if (kart.y > floor) return;
    kart.y = floor;
    kart.speed = 0;
    events.wiped = true;
  }
  crash.landed += dt;
  if (crash.landed < WIPEOUT_TIME) return;

  const at = Math.max(5, crash.loop - (crash.back ?? RUN_UP));
  const road = track.pointAt(at);
  Object.assign(kart, {
    x: road.x, y: track.groundAt(at), z: road.z, heading: Math.atan2(road.tx, road.tz),
    speed: crash.speed ?? RESTART_SPEED, slide: 0, steer: 0, lean: 0, pitch: 0, vy: 0, climb: 0,
    grounded: true, onGrass: false, onDirt: false, branch: -1, crash: null, offAt: null,
    travel: kart.travel + at - kart.trackAt, trackAt: at,
  });
  events.respawned = true;
}

// Landing after flying out over the barriers. Anywhere on the road counts, even a stretch far
// ahead: a good glider can cut out a big piece of the lap. More than 60% of a lap "ahead" is
// really road behind you (a glide can carry you back hundreds of metres), so it counts as backwards.
function backOnTrack(kart, near, outside, track) {
  if (outside) return false;
  let moved = (near.at - kart.offAt + track.length) % track.length;
  if (moved > track.length * 0.6) moved -= track.length;
  kart.travel += moved;
  kart.trackAt = near.at;
  kart.offAt = null;
  return true;
}

// Came down off the course: a wipeout, then back on the road where you left it (or further on,
// if you got that far the honest way).
function offCourse(kart, near, vx, vz, ground, track, T) {
  let ahead = near.at - kart.offAt;
  if (ahead > track.length / 2) ahead -= track.length;
  if (ahead < -track.length / 2) ahead += track.length;
  const at = ahead > 0 && ahead < kart.flown + 60 ? near.at : kart.offAt;
  // Left from a ramp: come back before it, at full speed, for another go.
  const ramp = track.ramps.find((q) => at > q.at - 15 && at < q.at + q.length + (q.clear || 0));
  kart.crash = {
    vx: vx * 0.3, vz: vz * 0.3, vy: 0, floor: ground, landed: 0,
    ...(ramp ? { loop: ramp.at, back: 60, speed: T.topSpeed } : { loop: at, back: 0, speed: RESTART_SPEED }),
  };
  kart.y = ground;
  kart.offAt = null;
  Object.assign(kart, { gliding: false, boost: 0, surge: 0 });
  endDrift(kart);
}

// Ends a drift and pays out the boost it earned.
function cashInDrift(kart, events) {
  const tier = driftTier(kart);
  if (tier) {
    kart.boost = Math.max(kart.boost, TIERS[tier - 1].boost);
    events.boosted = tier;
  }
  endDrift(kart);
}

function endDrift(kart) {
  kart.driftDir = 0;
  kart.charge = 0;
}

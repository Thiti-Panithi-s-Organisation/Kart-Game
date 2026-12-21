// The lobby: before a race everyone drives round a plaza and votes by parking on a map's platform.
// A few more platforms lead elsewhere: drawing a map, the list of maps, and back to the garage.
// No graphics in here (that is lobbyworld.js), so the rules can be tested on their own.

import { createKart } from './kart.js';

export const PLATFORM_RADIUS = 6.5;
export const PLATFORM_HEIGHT = 0.35;
const EDGE = 1.2; // the sloped rim round a platform, so karts roll up onto it
export const HOLD = 1.2; // seconds parked on a platform to vote (or to go where it leads)
const SPACING = 21; // metres between neighbouring platforms, round the ring
const ROOM = 18; // open plaza between the ring of platforms and the fence
const KART_RADIUS = 1.1;

// entries: [{ kind: 'map', map } | { kind: 'draw' } | { kind: 'edit' } | { kind: 'garage' }], in ring order.
export function createLobby(entries) {
  const n = entries.length;
  const ring = Math.max(32, (n * SPACING) / (Math.PI * 2));
  const fence = ring + ROOM;
  // Round the ring, the first one straight ahead of where everyone starts.
  const platforms = entries.map((entry, i) => {
    const a = (i / n) * Math.PI * 2;
    return { ...entry, index: i, x: Math.sin(a) * ring, z: Math.cos(a) * ring, angle: a };
  });

  const groundAt = (x, z) => {
    for (const p of platforms) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < PLATFORM_RADIUS) return PLATFORM_HEIGHT;
      if (d < PLATFORM_RADIUS + EDGE) return PLATFORM_HEIGHT * (1 - (d - PLATFORM_RADIUS) / EDGE);
    }
    return 0;
  };

  // A stand-in for a race track (track.js) that kart.js and scene.js can drive on: open ground with
  // no road edges anywhere, so the karts go wherever they like. The fence is kept below, in keepIn.
  const middle = { x: 0, z: 0, tx: 0, tz: 1, rx: -1, rz: 0, at: 0 };
  const here = (x, z) => ({ ...middle, x, z, u: 0, dist: 0, on: -1, ground: groundAt(x, z), road: 1e4, wall: 1e4, surface: 'road' });
  const track = {
    samples: [middle], length: 1e6, loops: [], ramps: [], pads: [], branches: [], canyons: [], bridges: [], arches: [],
    locate: here, nearest: here, pointAt: () => middle, groundAt: () => 0, terrainAt: groundAt,
    rockAt: () => -Infinity, funnelAt: () => null, gapAt: () => null, mountainAt: () => 0,
  };

  // Where each player starts: side by side in the middle, facing the first platform.
  function spawn(slot, count) {
    const kart = createKart(track);
    kart.x = (slot - (count - 1) / 2) * 3.4;
    kart.z = -6;
    kart.heading = 0;
    kart.y = 0;
    return kart;
  }

  // The fence: a kart that reaches it is pushed back in and slowed. Returns how hard it hit.
  function keepIn(kart) {
    const d = Math.hypot(kart.x, kart.z);
    const limit = fence - KART_RADIUS;
    if (d <= limit) return 0;
    const nx = kart.x / d;
    const nz = kart.z / d;
    kart.x = nx * limit;
    kart.z = nz * limit;
    const out = Math.sin(kart.heading) * nx + Math.cos(kart.heading) * nz; // 1 = driving straight at it
    if (out <= 0) return 0;
    const hit = Math.abs(kart.speed) * out;
    kart.speed *= 1 - 0.7 * out;
    // Turn along the fence, the way that needs least turning.
    const along = Math.atan2(-nz, nx);
    const pick = (a) => Math.atan2(Math.sin(a - kart.heading), Math.cos(a - kart.heading));
    const turn = [pick(along), pick(along + Math.PI)].sort((a, b) => Math.abs(a) - Math.abs(b))[0];
    kart.heading += turn * 0.5;
    return hit;
  }

  // The platform a kart is parked on (wheels on it), or null.
  function platformUnder(kart) {
    if (!kart.grounded) return null;
    return platforms.find((p) => Math.hypot(kart.x - p.x, kart.z - p.z) < PLATFORM_RADIUS - 0.5) || null;
  }

  // Each player: where they are parked, for how long, and what they voted for.
  const seats = [];
  const seat = (slot) => (seats[slot] ??= { on: null, held: 0, vote: null });

  // One physics step for one player. Returns { voted: platform } the moment a map vote is cast,
  // { go: platform } when someone waits on a platform that leads elsewhere, or null.
  function update(slot, kart, dt) {
    const s = seat(slot);
    const p = platformUnder(kart);
    if (p !== s.on) { s.on = p; s.held = 0; }
    if (!p) return null;
    if (p.kind === 'map' && s.vote === p) return null; // already voted here
    const before = s.held;
    s.held += dt;
    if (before < HOLD && s.held >= HOLD) {
      if (p.kind !== 'map') return { go: p };
      s.vote = p;
      return { voted: p };
    }
    return null;
  }

  // Votes per platform index.
  function tally() {
    const count = platforms.map(() => 0);
    for (const s of seats) if (s?.vote) count[s.vote.index]++;
    return count;
  }

  // Once every player here has voted: the map with most votes, a tie drawn at random.
  function winner(players) {
    if (!Array.from({ length: players }, (_, i) => seats[i]?.vote).every(Boolean)) return null;
    const count = tally();
    const most = Math.max(...count);
    const top = platforms.filter((p) => count[p.index] === most);
    return { platform: top[Math.floor(Math.random() * top.length)], tie: top.length > 1 };
  }

  return {
    platforms, track, ring, fence, spawn, keepIn, update, tally, winner,
    seat, // a player's { on, held, vote }, for the screen
  };
}

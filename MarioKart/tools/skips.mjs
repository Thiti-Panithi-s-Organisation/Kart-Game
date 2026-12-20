// Finds places where a kart can fly from one part of a map to a much later part, skipping road.
// Run: node MarioKart/tools/skips.mjs [mapId] [--all] [--class=club|pro|hyper]
//
// From every spot on the road (every STEP_M metres) a kart drives up to the spot at boost speed,
// then turns to a set of headings, hops and air-jumps at the top, and glides until it lands.
// A skip is the track distance it got credit for, minus how far it actually flew.
// Uses the real kart physics (kart.js) at a coarser time step, so numbers are close, not exact.

globalThis.localStorage = { getItem: () => null, setItem() {} };
const { BUILT_IN } = await import('../src/maps.js');
const { createTrack } = await import('../src/track.js');
const { createKart, stepKart } = await import('../src/kart.js');
const { DEFAULTS } = await import('../src/tuning.js');
const { classById, classTune } = await import('../src/classes.js');

const DT = 1 / 60;
const STEP_M = 20; // metres between launch spots
const RUN_UP = 50; // metres driven along the road before each launch
const TURNS = [-80, -60, -40, -20, 0, 20, 40, 60, 80].map((d) => (d * Math.PI) / 180);
const ALLOWED = 300; // a skip shorter than this is a fair air-jump shortcut (Champ: those stay legal)
const args = process.argv.slice(2);
const classArg = args.find((a) => a.startsWith('--class='));
const T = classTune(DEFAULTS, classById(classArg ? classArg.slice(8) : 'pro'));
const only = args.find((a) => !a.startsWith('--'));
const showAll = args.includes('--all');

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Drive along the road (main road only) from `start` to `at`, boosting, and return the kart there.
function approach(track, at) {
  const k = createKart(track);
  const start = (at - RUN_UP + track.length) % track.length;
  const p = track.pointAt(start);
  Object.assign(k, {
    x: p.x, z: p.z, y: track.groundAt(start), heading: Math.atan2(p.tx, p.tz),
    speed: T.topSpeed * T.boostPower, trackAt: start, travel: start,
  });
  for (let i = 0; i < 400; i++) {
    if (k.crash || k.loop) return null;
    const ahead = track.pointAt((k.trackAt + 12) % track.length);
    const want = Math.atan2(ahead.x - k.x, ahead.z - k.z);
    const steer = Math.max(-1, Math.min(1, -wrap(want - k.heading) * 3));
    k.boost = 1;
    stepKart(k, { steer, go: 1, brake: 0, hop: false, drift: false, use: false }, DT, track, T);
    const done = ((k.trackAt - at + track.length) % track.length);
    if (done < track.length / 2 && done >= 0 && k.travel - start >= RUN_UP - 1) return k;
  }
  return null;
}

// From a kart already moving, turn by `turn`, hop, air-jump at the top, glide until down,
// steering `steer` the whole time it is in the air.
function fly(track, base, turn, steer) {
  const k = structuredClone(base);
  k.heading = wrap(k.heading + turn);
  const startTravel = k.travel;
  let path = 0;
  let jumped = false;
  let airJumped = false;
  let pressed = false;
  for (let i = 0; i < 60 * 20; i++) {
    const x = k.x;
    const z = k.z;
    const want = !jumped || (!airJumped && !k.grounded && k.vy <= 0);
    const hop = want && !pressed; // a fresh press each time
    if (hop && !jumped) jumped = true;
    else if (hop) airJumped = true;
    pressed = hop;
    k.boost = Math.max(k.boost, 0.5);
    const ev = stepKart(k, { steer: k.grounded ? 0 : steer, go: 1, brake: 0, hop, drift: false, use: false }, DT, track, T);
    path += Math.hypot(k.x - x, k.z - z);
    if (k.crash || k.loop || ev.respawned) return null; // a wipeout puts you back: no skip
    if (i > 5 && k.grounded && k.offAt === null) return { gain: k.travel - startTravel, path, x: k.x, z: k.z, at: k.trackAt };
  }
  return null;
}

let bad = 0;
for (const map of BUILT_IN) {
  if (only && map.id !== only) continue;
  const track = createTrack(map);
  const found = [];
  const t0 = Date.now();
  for (let at = 0; at < track.length; at += STEP_M) {
    const base = approach(track, at);
    if (!base) continue;
    for (const turn of TURNS) for (const steer of [-1, 0, 1]) {
      const r = fly(track, base, turn, steer);
      if (!r) continue;
      const skip = r.gain - r.path;
      if (skip > ALLOWED || (showAll && skip > 40)) {
        found.push({ from: Math.round(at), to: Math.round(r.at), skip: Math.round(skip), turn: Math.round((turn * 180) / Math.PI), fromXZ: [Math.round(base.x), Math.round(base.z)], toXZ: [Math.round(r.x), Math.round(r.z)] });
      }
    }
  }
  found.sort((a, b) => b.skip - a.skip);
  const worst = [];
  for (const f of found) {
    if (worst.some((w) => Math.abs(w.from - f.from) < 120 && Math.abs(w.to - f.to) < 200)) continue;
    worst.push(f);
  }
  console.log(`${map.id} (${Math.round(track.length)} m, ${((Date.now() - t0) / 1000).toFixed(0)} s): ${worst.length ? `${worst.length} skip spots` : 'no skips'}`);
  bad += worst.length;
  for (const w of worst.slice(0, 15)) {
    console.log(`  ${w.from} m (${w.fromXZ}) turn ${w.turn}° -> lands at ${w.to} m (${w.toXZ}), skips ${w.skip} m`);
  }
}
process.exitCode = bad ? 1 : 0;

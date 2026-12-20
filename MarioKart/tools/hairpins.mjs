// Checks the barrier row between two legs of a hairpin: karts aimed into it must slide off it,
// not stick in it, and their bodies must stay off the blocks.
// Run: node MarioKart/tools/hairpins.mjs [club|pro|hyper]
// From every few metres of strip barrier, a kart starts 6 m from it, aimed in at 20/45/70 degrees,
// at 30/70/100% top speed, either holding the wheel straight or steering back down the road.
// Stuck: under 3 m/s for over 1.2 s, or under 25 m of progress in 4 s while steering away.
// Clip: how far the kart's body overlaps the barrier blocks (0.9 m wide), worst case.
globalThis.localStorage = { getItem: () => null, setItem() {} };
const R = '..';
const { BUILT_IN } = await import(R + '/src/maps.js');
const { createTrack, ROAD, WALL, CUT } = await import(R + '/src/track.js');
const { createKart, stepKart } = await import(R + '/src/kart.js');
const { DEFAULTS } = await import(R + '/src/tuning.js');
const { classById, classTune } = await import(R + '/src/classes.js');
const T = classTune(DEFAULTS, classById(process.argv[2] || 'pro'));
const DT = 1 / 120;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function middleOf(track, p, side) {
  const along = (q) => Math.abs(((q.at - p.at + track.length * 1.5) % track.length) - track.length / 2);
  for (let d = ROAD + 0.9; d <= WALL + 0.6; d += 0.5) {
    const q = track.nearest(p.x + p.rx * side * d, p.z + p.rz * side * d);
    if (along(q) > CUT) return d - 0.45 > ROAD + 0.9 ? d - 0.45 : null;
  }
  return null;
}
let total = 0, stuckN = 0, clipMax = 0;
for (const map of BUILT_IN) {
  const track = createTrack(map);
  let mt = 0, ms = 0, mclip = 0;
  const ex = [];
  for (let i = 0; i < track.samples.length; i += 3) {
    const p = track.samples[i];
    for (const s of [-1, 1]) {
      const mid = middleOf(track, p, s);
      if (!mid) continue;
      for (const ang of [20, 45, 70]) for (const spd of [0.3, 0.7, 1]) for (const mode of ['hold', 'escape']) {
        const k = createKart(track);
        const fwd = Math.atan2(p.tx, p.tz);
        const at = p.at;
        // start 6 m from the barrier, aimed into it
        const d0 = mid - 6;
        Object.assign(k, { x: p.x + p.rx * s * d0, z: p.z + p.rz * s * d0, y: track.groundAt(at), heading: fwd - s * ang * Math.PI / 180, speed: T.topSpeed * spd, trackAt: at, travel: at });
        let clip = -9;
        const t0 = k.travel;
        let slowT = 0, maxSlow = 0;
        for (let n = 0; n < 120 * 4; n++) {
          let steer = 0;
          if (mode === 'escape' && n > 60) { // after 0.5 s the player steers back down the road
            const ah = track.pointAt((k.trackAt + 15) % track.length);
            steer = Math.max(-1, Math.min(1, -wrap(Math.atan2(ah.x - k.x, ah.z - k.z) - k.heading) * 3));
          }
          stepKart(k, { steer, go: 1, brake: 0, hop: false, drift: false, use: false }, DT, track, T);
          {
            const A = track.nearest(k.x, k.z);
            if (A.dist > 8) {
              const ox = (k.x - A.x) / A.dist, oz = (k.z - A.z) / A.dist;
              for (const pr of [2, 4, 6]) {
                const B = track.nearest(k.x + ox * pr, k.z + oz * pr);
                const sw = Math.abs(((B.at - A.at + track.length * 1.5) % track.length) - track.length / 2);
                if (sw > CUT) {
                  const g = Math.hypot(B.x - A.x, B.z - A.z);
                  const toMid = g / 2 - ((k.x - A.x) * (B.x - A.x) + (k.z - A.z) * (B.z - A.z)) / g;
                  clip = Math.max(clip, 1.55 - toMid); // >0: body overlaps the barrier blocks
                  break;
                }
              }
            }
          }
          if (Math.abs(k.speed) < 3) { slowT += DT; maxSlow = Math.max(maxSlow, slowT); } else slowT = 0;
        }
        const prog = k.travel - t0;
        mt++;
        mclip = Math.max(mclip, clip);
        if (prog < 25 && mode === 'escape' || maxSlow > 1.2) { ms++; if (ex.length < 6) ex.push({ at: Math.round(at), s, ang, spd, mode, prog: Math.round(prog), maxSlow: +maxSlow.toFixed(2) }); }
      }
    }
  }
  console.log(map.id, 'tries', mt, 'stuck', ms, 'max clip m', mclip.toFixed(2));
  for (const e of ex) console.log('  ', JSON.stringify(e));
  total += mt; stuckN += ms;
}
console.log('total', total, 'stuck', stuckN);
process.exitCode = stuckN ? 1 : 0;

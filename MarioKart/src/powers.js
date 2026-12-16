// Power-ups: what they are, where the cubes sit, and picking them up.
// How each one changes the driving is in kart.js. No 3D code in here.

// seconds: how long the power lasts once used
export const POWERS = {
  fizz: { name: 'Fizz Blast', does: 'Super long boost', color: '#ff5fa2', seconds: 2.5 },
  moon: { name: 'Moon Hop', does: 'Giant floaty jump', color: '#8a6fc9', seconds: 4 },
  bubble: { name: 'Bubble', does: 'Ignore grass and walls', color: '#3aa6c9', seconds: 7 },
  paws: { name: 'Sticky Paws', does: 'Super sharp turns', color: '#f08a3c', seconds: 7 },
  nap: { name: 'Clock Nap', does: 'Race clock stops', color: '#3f9e6b', seconds: 4 },
};

const ROW_GAP = 380; // about this many metres from one row to the next
const LANES = [-6, 0, 6]; // sideways from the middle of the road
const COMES_BACK = 4; // seconds until a taken cube returns

const randomPower = () => {
  const ids = Object.keys(POWERS);
  return ids[Math.floor(Math.random() * ids.length)];
};

// Where the rows of cubes go, as metres after the start line: the map's own, or spread out evenly.
export function cubeRowsFor(track) {
  if (track.cubeRows) return [...track.cubeRows];
  const count = Math.max(2, Math.round(track.length / ROW_GAP));
  // Not on a ramp, not where karts are flying over, and not around a loop.
  const busy = (at) => track.ramps.some((r) => at > r.at - 20 && at < r.at + r.length + r.clear)
    || track.loops.some((l) => at > l - 70 && at < l + 30);
  const rows = [];
  for (let i = 0; i < count; i++) {
    let at = ((i + 0.25) / count) * track.length;
    while (busy(at)) at += 10;
    if (at < track.length - 10) rows.push(at);
  }
  return rows;
}

export const CUBE_LANES = LANES;

export function createCubes(track) {
  return cubeRowsFor(track).flatMap((at) => {
    const p = track.pointAt(at);
    return LANES.map((lane) => ({
      id: randomPower(), // a secret until you pick it up
      x: p.x + p.rx * lane,
      z: p.z + p.rz * lane,
      y: track.groundAt(at), // the ground under the cube
      facing: Math.atan2(-p.tx, -p.tz), // towards the drivers
      wait: 0, // above zero while the cube is gone
    }));
  });
}

// Counts down the cubes that are gone. Once a physics step, however many racers there are.
export function stepCubes(cubes, dt) {
  for (const c of cubes) c.wait = Math.max(0, c.wait - dt);
}

// Returns the id of a power this kart picks up now, or null.
// A new cube replaces the one you are holding.
export function pickUp(cubes, kart) {
  for (const c of cubes) {
    if (c.wait || kart.y > c.y + 2.4) continue;
    if (Math.hypot(kart.x - c.x, kart.z - c.z) < 1.8) {
      c.wait = COMES_BACK;
      kart.item = c.id;
      c.id = randomPower(); // a new surprise when it comes back
      return kart.item;
    }
  }
  return null;
}

// Draws a power's picture for the on-screen slot, or 'mystery' for the cube sides.
export function drawIcon(id) {
  const back = id === 'mystery' ? '#5b3f8c' : POWERS[id].color;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const dot = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  const line = (...pts) => {
    g.beginPath();
    pts.forEach(([x, y]) => g.lineTo(x, y));
    g.stroke();
  };
  g.fillStyle = '#fff6e6';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = back;
  g.fillRect(8, 8, 112, 112);
  g.fillStyle = g.strokeStyle = '#fff6e6';
  g.lineWidth = 11;
  g.lineCap = g.lineJoin = 'round';

  if (id === 'mystery') {
    // Our question mark: the dot is the driver's big eye, looking back at you.
    g.lineWidth = 13;
    g.beginPath();
    g.arc(64, 44, 20, Math.PI, Math.PI * 2.4);
    g.lineTo(64, 74);
    g.stroke();
    dot(64, 99, 13);
    g.fillStyle = '#2d2a3a';
    dot(66, 100, 6);
  } else if (id === 'fizz') {
    line([36, 66], [64, 38], [92, 66]);
    line([36, 92], [64, 64], [92, 92]);
    dot(34, 34, 7);
    dot(96, 38, 5);
  } else if (id === 'moon') {
    dot(60, 64, 36);
    g.fillStyle = back;
    dot(77, 54, 30);
  } else if (id === 'bubble') {
    g.beginPath();
    g.arc(64, 64, 34, 0, Math.PI * 2);
    g.stroke();
    dot(52, 52, 8);
  } else if (id === 'paws') {
    dot(64, 80, 22);
    dot(33, 60, 10);
    dot(52, 40, 11);
    dot(76, 40, 11);
    dot(95, 60, 10);
  } else {
    dot(64, 64, 38);
    g.strokeStyle = back;
    line([64, 40], [64, 66], [82, 76]);
  }
  return c;
}

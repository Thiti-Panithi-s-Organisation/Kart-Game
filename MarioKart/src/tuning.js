// Every number that decides how the kart FEELS lives here.
// Press T in the game to change them with sliders while driving (just for that race).
// Units: 1 unit is roughly 1 metre, speeds are units per second.

export const DEFAULTS = {
  topSpeed: 34,
  accel: 24,
  turn: 1.725, // normal steering at low speed, radians per second
  steerRate: 8, // how fast the wheels follow the stick: higher is snappier
  cornerGrip: 23, // how hard the tyres can turn you, metres per second per second: the tightest turn at speed v is v * v / cornerGrip
  driftTurn: 1.5, // steering while drifting
  driftSlide: 0.07, // how far the kart swings wide in a drift
  grip: 16, // how fast sideways sliding dies away: higher = tighter
  hop: 5,
  airJumps: 1, // extra jumps you can do in the air
  airJump: 9, // how strong each air jump is
  boostPower: 1.32, // top speed multiplier while boosting
  grassSpeed: 0.5, // top speed multiplier on grass
  camDistance: 7.5,
};

// [label, min, max, step]
export const SLIDERS = {
  topSpeed: ['Top speed', 15, 60, 1],
  accel: ['Acceleration', 8, 60, 1],
  turn: ['Steering', 0.6, 2.5, 0.05],
  steerRate: ['Steering speed', 2, 30, 0.5],
  cornerGrip: ['Cornering grip', 8, 60, 1],
  driftTurn: ['Drift steering', 0.6, 2.5, 0.05],
  driftSlide: ['Drift slide', 0, 0.4, 0.01],
  grip: ['Grip', 4, 30, 1],
  hop: ['Hop height', 0, 12, 0.5],
  airJumps: ['Air jumps', 0, 6, 1],
  airJump: ['Air jump strength', 3, 20, 0.5],
  boostPower: ['Boost power', 1, 2, 0.02],
  grassSpeed: ['Speed on grass', 0.2, 1, 0.05],
  camDistance: ['Camera distance', 4, 16, 0.5],
};

// The sliders are for playing around: changes last until the next race starts from the menus
// (R to restart keeps them), and are never saved, so they can't leak into later races.
export const tuning = { ...DEFAULTS };

// Earlier versions saved the sliders on this computer. Forget those so nobody stays stuck with them.
for (const old of ['kart-tuning', 'kart-tuning-v2', 'kart-tuning-v3']) {
  try { localStorage.removeItem(old); } catch { /* storage blocked: nothing saved anyway */ }
}

export function isTuned() {
  return Object.keys(DEFAULTS).some((k) => tuning[k] !== DEFAULTS[k]);
}

// Press 0 in a race: every slider to its best. That is the top of the slider, except Drift slide,
// where less is better (no swinging wide), Air jumps, which stays at one, and Camera distance,
// which is a view, not a stat.
const BEST_IS_LOW = ['driftSlide'];
const NOT_A_STAT = ['camDistance'];
// Some sliders stay put when maxed: one air jump is enough, even with everything else at the top.
const MAXED_AS = { airJumps: 1 };
const best = () => Object.fromEntries(Object.entries(SLIDERS)
  .filter(([key]) => !NOT_A_STAT.includes(key))
  .map(([key, [, min, max]]) => [key, key in MAXED_AS ? MAXED_AS[key] : BEST_IS_LOW.includes(key) ? min : max]));

export function isMaxed() {
  return Object.entries(best()).every(([key, v]) => tuning[key] === v);
}

export function maxTuning() {
  Object.assign(tuning, best());
}

// Split screen (two or more players on this computer) starts with the steering sliders 30% above
// normal: how sharp you can turn, how fast the wheels follow, how hard the tyres can corner (which
// caps turning at speed), and drift steering. Speed, boost and the rest stay normal.
const STEERING = ['turn', 'steerRate', 'cornerGrip', 'driftTurn'];
const SPLIT_STEERING = 1.3;
const splitSteer = (key) => Math.round(DEFAULTS[key] * SPLIT_STEERING * 1000) / 1000;

export function splitScreenSteering() {
  for (const key of STEERING) tuning[key] = splitSteer(key);
}

export function isSplitScreenSteering() {
  return Object.keys(DEFAULTS).every((k) => tuning[k] === (STEERING.includes(k) ? splitSteer(k) : DEFAULTS[k]));
}

export function resetTuning() {
  Object.assign(tuning, DEFAULTS);
}

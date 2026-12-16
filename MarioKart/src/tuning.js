// Every number that decides how the kart FEELS lives here.
// Press T in the game to change them with sliders while driving.
// Units: 1 unit is roughly 1 metre, speeds are units per second.

export const DEFAULTS = {
  topSpeed: 34,
  accel: 24,
  turn: 1.5, // normal steering, radians per second
  driftTurn: 1.3, // steering while drifting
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

// Only sliders you moved are saved, so later changes to the defaults still reach you.
// (v3: earlier versions saved every value, which froze the old defaults in place.)
const KEY = 'kart-tuning-v3';

export const tuning = { ...DEFAULTS, ...load() };

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

export function saveTuning() {
  const changed = Object.fromEntries(Object.entries(tuning).filter(([k, v]) => v !== DEFAULTS[k]));
  localStorage.setItem(KEY, JSON.stringify(changed));
}

export function resetTuning() {
  Object.assign(tuning, DEFAULTS);
  localStorage.removeItem(KEY);
}

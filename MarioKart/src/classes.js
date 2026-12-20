// Engine classes: how powerful every kart in the race is, picked once before the menus.
// A higher class is faster and fiercer for everyone (computer racers too), and harder to drive:
// the tyres grip only a little better while the speed climbs a lot, so every corner needs more
// braking. No graphics in here.

const KEY = 'kart-class';

// Each class multiplies the kart's numbers (tuning.js, after the garage parts). Each class up is
// 25% faster and quicker off the line (compounding: Hyper is 1.25 x 1.25 Club), and steers 10% sharper (quicker wheels, more grip): not enough to keep up with the
// speed, so every class up is harder to drive. All of it is then multiplied by PACE.
// fovKick: how much the camera widens with speed, so a fast class feels fast.
const sharper = (k) => ({ turn: k, driftTurn: k, cornerGrip: k, steerRate: k });

// Every class runs at this pace on top of its own numbers (Champ, 2026-12-20: "30% faster with
// 30% better handling to compensate"). PACE_SPEED is top speed and pick-up; PACE_HANDLING is the
// steering, the tyres' grip and the brakes. Grip that rises as fast as speed still leaves the
// tightest turn at full speed 30% wider (radius = v * v / grip), so corners ask a little more braking.
export const PACE_SPEED = 1.3;
export const PACE_HANDLING = 1.3;
const PACE = { topSpeed: PACE_SPEED, accel: PACE_SPEED, brake: PACE_HANDLING, ...sharper(PACE_HANDLING) };
export const CLASSES = [
  {
    id: 'club', name: 'Club', about: 'Gentle engines. Room to learn the lines.',
    scale: { topSpeed: 0.8, accel: 0.8, boostPower: 0.97, loopGravity: 0.64, ...sharper(1) }, fovKick: 0.8,
  },
  {
    id: 'pro', name: 'Pro', about: 'The proper race. Brake for the hairpins.',
    scale: { ...sharper(1.1) }, fovKick: 1,
  },
  {
    id: 'hyper', name: 'Hyper', about: 'Monster engines. Brutal speed, brake early or hit the wall.',
    scale: { topSpeed: 1.25, accel: 1.25, boostPower: 1.04, brake: 1.2, ...sharper(1.21) }, fovKick: 1.5,
  },
];

export const classById = (id) => CLASSES.find((c) => c.id === id) || CLASSES[1];

// The kart numbers for this class, from what the garage gave (garage.js tuneFor).
export function classTune(T, cls) {
  const out = { ...T, fovKick: cls.fovKick };
  for (const scale of [PACE, cls.scale]) {
    for (const [key, times] of Object.entries(scale)) out[key] = (out[key] ?? 1) * times;
  }
  return out;
}

export function loadClass() {
  try { return classById(localStorage.getItem(KEY)); } catch { return CLASSES[1]; }
}

export function saveClass(cls) {
  try { localStorage.setItem(KEY, cls.id); } catch { /* storage blocked: it lasts until the page closes */ }
}

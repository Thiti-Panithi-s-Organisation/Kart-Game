// Engine classes: how powerful every kart in the race is, picked once before the menus.
// A higher class is faster and fiercer for everyone (computer racers too), and harder to drive:
// the tyres grip only a little better while the speed climbs a lot, so every corner needs more
// braking. No graphics in here.

const KEY = 'kart-class';

// Each class multiplies the kart's numbers (tuning.js, after the garage parts).
// fovKick: how much the camera widens with speed, so a fast class feels fast.
export const CLASSES = [
  {
    id: 'club', name: 'Club', about: 'Gentle engines. Room to learn the lines.',
    scale: { topSpeed: 0.82, accel: 0.85, boostPower: 0.97 }, fovKick: 0.8,
  },
  {
    id: 'pro', name: 'Pro', about: 'The proper race. Brake for the hairpins.',
    scale: {}, fovKick: 1,
  },
  {
    id: 'hyper', name: 'Hyper', about: 'Monster engines. Brutal speed, brake early or hit the wall.',
    scale: { topSpeed: 1.28, accel: 1.4, boostPower: 1.04, brake: 1.2, cornerGrip: 1.1, turn: 1.05 }, fovKick: 1.5,
  },
];

export const classById = (id) => CLASSES.find((c) => c.id === id) || CLASSES[1];

// The kart numbers for this class, from what the garage gave (garage.js tuneFor).
export function classTune(T, cls) {
  const out = { ...T, fovKick: cls.fovKick };
  for (const [key, times] of Object.entries(cls.scale)) out[key] = (out[key] ?? 1) * times;
  return out;
}

export function loadClass() {
  try { return classById(localStorage.getItem(KEY)); } catch { return CLASSES[1]; }
}

export function saveClass(cls) {
  try { localStorage.setItem(KEY, cls.id); } catch { /* storage blocked: it lasts until the page closes */ }
}

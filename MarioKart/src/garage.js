// The garage: a vehicle, an engine, wheels and a glider, and the screen for choosing them.
// Every part gives or takes points on the eight stats. The bars show those points, and the same
// points change how the kart drives, so what you see is what you get.

import { createShowroom } from './racer.js';

// The eight stats every racer has, and what one point of each does to the kart's numbers
// (0.05 = 5% more per point; a minus number means less). Every part adds or takes away points
// on several of them, so each stat comes from more than one part.
export const STATS = [
  { id: 'accel', name: 'Acceleration', effect: { accel: 0.12 } },
  { id: 'speed', name: 'Top speed', effect: { topSpeed: 0.04 } },
  { id: 'handling', name: 'Handling', effect: { turn: 0.06, driftTurn: 0.05 } },
  { id: 'braking', name: 'Braking', effect: { brake: 0.15 } },
  { id: 'grip', name: 'Grip', effect: { grip: 0.1, driftSlide: -0.15, cornerLoss: -0.15 } },
  { id: 'boost', name: 'Boost', effect: { boostExtra: 0.12, driftCharge: 0.1 } },
  { id: 'air', name: 'Air', effect: { airFall: -0.1, airTurn: 0.12, airSpeed: 0.04 } },
  { id: 'offroad', name: 'Off-road', effect: { grassSpeed: 0.1 } },
];

export const KINDS = [
  { kind: 'vehicle', title: 'Vehicle' },
  { kind: 'engine', title: 'Engine' },
  { kind: 'wheels', title: 'Wheels' },
  { kind: 'glider', title: 'Glider' },
];

// Points each part gives (or takes); stats not listed are left alone.
export const PARTS = {
  vehicle: [
    { id: 'kart', name: 'Go-Kart', about: 'Light and nimble', stats: { accel: 1, speed: -1, handling: 2, braking: 1, offroad: -1 } },
    { id: 'moto', name: 'Motorbike', about: 'Quick and twitchy, hates dirt', stats: { accel: 2, speed: 1, handling: 2, braking: -1, grip: -1, air: 1, offroad: -2 } },
    { id: 'muscle', name: 'Muscle Car', about: 'Flat out, wide in the turns', stats: { accel: -1, speed: 2, handling: -1, braking: -1, grip: 1, boost: 2, offroad: -1 } },
    { id: 'truck', name: 'Monster Truck', about: 'Rolls over anything, flies like a brick', stats: { handling: -2, braking: 1, grip: 1, speed: -1, air: -1, offroad: 3 } },
    { id: 'racer', name: 'Race Car', about: 'Fastest on tarmac, nowhere else', stats: { accel: 1, speed: 3, handling: 1, braking: 1, grip: 1, boost: -1, air: -1, offroad: -3 } },
    { id: 'buggy', name: 'Dune Buggy', about: 'Happy on sand, grass and in the air', stats: { accel: 1, speed: -1, braking: -1, grip: -1, air: 1, offroad: 2 } },
  ],
  engine: [
    { id: 'standard', name: 'Standard', about: 'Does the job', stats: { braking: 1 } },
    { id: 'v8', name: 'V8', about: 'Big pull, big weight', stats: { accel: 2, speed: 1, boost: -1, handling: -1, air: -1 } },
    { id: 'turbo', name: 'Twin Turbo', about: 'Huge boosts, slow to spool', stats: { accel: -2, speed: 1, boost: 3, braking: -1 } },
    { id: 'electric', name: 'Electric', about: 'Instant go, light, weak boosts', stats: { accel: 3, speed: -1, boost: -2, air: 1 } },
    { id: 'rotary', name: 'Rotary', about: 'Revs high, loves to drift', stats: { boost: 1, handling: 1, offroad: -1 } },
  ],
  wheels: [
    { id: 'standard', name: 'Standard', about: 'All-rounders', stats: {} },
    { id: 'slick', name: 'Slicks', about: 'Stick to the road, hate dirt', stats: { grip: 2, braking: 1, offroad: -2 } },
    { id: 'offroad', name: 'Off-road', about: 'Knobbly, made for dirt', stats: { offroad: 3, speed: -1, handling: -1 } },
    { id: 'drift', name: 'Drift', about: 'Hard and slippery, on purpose', stats: { handling: 2, grip: -2, boost: 1 } },
  ],
  glider: [
    { id: 'leaf', name: 'Leaf', about: 'Easy and steady', stats: { air: 1 } },
    { id: 'moth', name: 'Moth', about: 'Floats for ages, catches the wind', stats: { air: 3, speed: -1, accel: -1 } },
    { id: 'paper', name: 'Paper Plane', about: 'Light and slippery', stats: { speed: 1 } },
    { id: 'umbrella', name: 'Umbrella', about: 'A handy air brake', stats: { air: 2, braking: 1, speed: -1, boost: -1 } },
    { id: 'delta', name: 'Delta Wing', about: 'Long glides, a bit of drag', stats: { air: 2, handling: -1 } },
  ],
};

const EXTRAS = { airFall: 1, airTurn: 1, airSpeed: 1, driftCharge: 1, brake: 1, cornerLoss: 1 };

// A racer's total points on each stat.
export function totals(choice) {
  const sum = Object.fromEntries(STATS.map((s) => [s.id, 0]));
  for (const { kind } of KINDS) {
    for (const [id, points] of Object.entries(choice[kind]?.stats || {})) sum[id] += points;
  }
  return sum;
}

// The numbers the kart really drives with: the sliders, changed by the four parts' points.
export function tuneFor(tuning, choice) {
  const T = { ...tuning, ...EXTRAS };
  const sum = totals(choice);
  let boostExtra = 1;
  for (const stat of STATS) {
    for (const [key, per] of Object.entries(stat.effect)) {
      const times = Math.max(0.25, 1 + per * sum[stat.id]);
      if (key === 'boostExtra') boostExtra *= times;
      else T[key] *= times;
    }
  }
  T.boostPower = 1 + (Math.max(1, T.boostPower) - 1) * boostExtra; // boosts add more, or less, on top
  T.grassSpeed = Math.min(1, T.grassSpeed);
  return T;
}

// --- The screen ---

const KEY = 'kart-racer';
const $ = (id) => document.getElementById(id);

function loadChoice() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* start fresh */ }
  if (!saved.glider && saved.wings) saved.glider = saved.wings; // saved before there were vehicles
  const choice = {};
  for (const { kind } of KINDS) choice[kind] = PARTS[kind].find((p) => p.id === saved[kind]) || PARTS[kind][0];
  return choice;
}

const ids = (choice) => Object.fromEntries(KINDS.map(({ kind }) => [kind, choice[kind].id]));

const hue = (t) => `hsl(${Math.round(Math.max(0, Math.min(1, t)) * 130)}, 68%, 46%)`;
const RANGE = 6; // totals run from -6 to +6: the middle of the bar is average
const fraction = (points) => Math.max(0, Math.min(1, (points + RANGE) / (RANGE * 2)));
const width = (points) => 4 + fraction(points) * 96;

// The racer's total on one stat: one smooth bar, half full is average. With a part being looked
// at, the change it would make shows on the end of the bar: green for a gain, red for a loss.
function total(name, now, next = now) {
  const row = document.createElement('span');
  row.className = 'stat';
  const label = document.createElement('span');
  label.className = 'label';
  label.textContent = name;
  const track = document.createElement('span');
  track.className = 'track';
  const fill = document.createElement('span');
  fill.className = 'fill';
  fill.style.width = `${width(Math.min(now, next))}%`;
  fill.style.background = hue(fraction(now));
  track.append(fill);
  if (next !== now) {
    const delta = document.createElement('span');
    delta.className = `delta ${next > now ? 'gain' : 'loss'}`;
    delta.style.left = `${width(Math.min(now, next))}%`;
    delta.style.width = `${width(Math.max(now, next)) - width(Math.min(now, next))}%`;
    track.append(delta);
  }
  row.append(label, track);
  row.title = `${name} ${now > 0 ? '+' : ''}${now}${next !== now ? ` → ${next > 0 ? '+' : ''}${next}` : ''}`;
  return row;
}

export function createGarage(onDone) {
  const choice = loadChoice();
  const rows = KINDS.map(({ kind, title }) => ({ kind, title, box: $(`parts-${kind}`) }));
  let row = 0; // the row the controller is on
  const showroom = createShowroom($('showroom'));

  function pick(kind, part) {
    choice[kind] = part;
    localStorage.setItem(KEY, JSON.stringify(ids(choice)));
    showroom.show(ids(choice));
    mark();
  }

  let looking = null; // { kind, part } under the mouse: its change shows on the totals

  function mark() {
    rows.forEach(({ kind, box }, r) => {
      [...box.children].forEach((b, i) => b.setAttribute('aria-pressed', PARTS[kind][i] === choice[kind]));
      box.classList.toggle('active', r === row);
    });
    const now = totals(choice);
    const next = looking ? totals({ ...choice, [looking.kind]: looking.part }) : now;
    $('racerStats').replaceChildren(...STATS.map((s) => total(s.name, now[s.id], next[s.id])));
  }

  rows.forEach(({ kind, box }, r) => {
    box.replaceChildren(...PARTS[kind].map((part) => {
      const b = document.createElement('button');
      b.className = 'part';
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = part.name;
      const about = document.createElement('span');
      about.className = 'about';
      about.textContent = part.about;
      b.append(name, about);
      b.onmouseenter = () => { looking = { kind, part }; mark(); };
      b.onmouseleave = () => { looking = null; mark(); };
      b.onclick = () => { row = r; looking = null; pick(kind, part); b.blur(); };
      return b;
    }));
  });
  $('garageDone').onclick = onDone;
  showroom.show(ids(choice));
  mark();

  return {
    choice,
    open() { row = 0; mark(); },
    draw: showroom.draw,
    // Controller: stick chooses, Go moves down a row, and after the last row on to the maps.
    move(direction) {
      const { kind } = rows[row];
      const parts = PARTS[kind];
      pick(kind, parts[(parts.indexOf(choice[kind]) + direction + parts.length) % parts.length]);
      rows[row].box.children[parts.indexOf(choice[kind])].scrollIntoView({ block: 'nearest' });
    },
    next() {
      if (row < rows.length - 1) { row++; mark(); rows[row].box.scrollIntoView({ block: 'nearest' }); } else onDone();
    },
  };
}

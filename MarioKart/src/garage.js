// The garage: carts and wings to choose from, and the screen for choosing them.
// "mods" multiply the normal numbers: 1.1 is 10% more, 0.9 is 10% less.

import { createShowroom } from './racer.js';

export const CARTS = [
  {
    id: 'tub', name: 'Bubble Tub', pro: 'Good at everything', con: 'Best at nothing', mods: {},
  },
  {
    id: 'pickle', name: 'Pickle Rocket', pro: 'Highest top speed', con: 'Slow to get going, wide turns',
    mods: { topSpeed: 1.12, accel: 0.7, turn: 0.88, driftTurn: 0.92 },
  },
  {
    id: 'toast', name: 'Turbo Toast', pro: 'Fastest start, stronger boosts', con: 'Lower top speed',
    mods: { topSpeed: 0.94, accel: 1.6, boostPower: 1.1 },
  },
  {
    id: 'muffin', name: 'Mud Muffin', pro: 'Barely slows down on grass', con: 'Weaker boosts, slower start',
    mods: { grassSpeed: 1.8, boostPower: 0.9, accel: 0.85 },
  },
  {
    id: 'sneaker', name: 'Speedy Sneaker', pro: 'Sharp turns, quick drift boosts', con: 'Lower top speed, slow on grass',
    mods: { topSpeed: 0.95, turn: 1.2, driftTurn: 1.12, driftCharge: 1.4, grassSpeed: 0.75 },
  },
];

export const WINGS = [
  {
    id: 'leaf', name: 'Leaf Wings', pro: 'Easy, steady gliding', con: 'Nothing special', mods: {},
  },
  {
    id: 'moth', name: 'Moth Wings', pro: 'Longest flights', con: 'Hard to steer in the air',
    mods: { airFall: 0.65, airTurn: 0.65 },
  },
  {
    id: 'paper', name: 'Paper Plane', pro: 'Speeds up in the air', con: 'Drops quickly',
    mods: { airSpeed: 1.2, airFall: 1.6 },
  },
  {
    id: 'umbrella', name: 'Umbrella', pro: 'Super sharp turns in the air', con: 'Slows you down in the air',
    mods: { airTurn: 1.6, airSpeed: 0.85 },
  },
];

const EXTRAS = { airFall: 1, airTurn: 1, airSpeed: 1, driftCharge: 1 };

// The numbers the kart really drives with: the sliders, changed by the cart and wings.
export function tuneFor(tuning, { cart, wings }) {
  const T = { ...tuning, ...EXTRAS };
  for (const part of [cart, wings]) {
    for (const [key, times] of Object.entries(part.mods)) T[key] *= times;
  }
  T.grassSpeed = Math.min(1, T.grassSpeed);
  T.boostPower = Math.max(1, T.boostPower);
  return T;
}

// --- The screen ---

const KEY = 'kart-racer';
const $ = (id) => document.getElementById(id);

export function createGarage(onDone) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* start fresh */ }
  const choice = {
    cart: CARTS.find((c) => c.id === saved.cart) || CARTS[0],
    wings: WINGS.find((w) => w.id === saved.wings) || WINGS[0],
  };
  const rows = [['cart', CARTS, $('carts')], ['wings', WINGS, $('wings')]];
  let row = 0; // the row the controller is on
  const showroom = createShowroom($('showroom'));

  function pick(kind, part) {
    choice[kind] = part;
    localStorage.setItem(KEY, JSON.stringify({ cart: choice.cart.id, wings: choice.wings.id }));
    showroom.show(choice.cart.id, choice.wings.id);
    mark();
  }

  function mark() {
    rows.forEach(([kind, parts, box], r) => {
      [...box.children].forEach((b, i) => {
        b.setAttribute('aria-pressed', parts[i] === choice[kind]);
      });
      box.classList.toggle('active', r === row);
    });
  }

  rows.forEach(([kind, parts, box], r) => {
    box.replaceChildren(...parts.map((part) => {
      const b = document.createElement('button');
      b.className = 'part';
      for (const [cls, text] of [['name', part.name], ['pro', `+ ${part.pro}`], ['con', `− ${part.con}`]]) {
        const line = document.createElement('span');
        line.className = cls;
        line.textContent = text;
        b.append(line);
      }
      b.onclick = () => { row = r; pick(kind, part); b.blur(); };
      return b;
    }));
  });
  $('garageDone').onclick = onDone;
  showroom.show(choice.cart.id, choice.wings.id);
  mark();

  return {
    choice,
    open() { row = 0; mark(); },
    draw: showroom.draw,
    // Controller: stick chooses, Go moves on to the wings and then the maps.
    move(direction) {
      const [kind, parts] = rows[row];
      pick(kind, parts[(parts.indexOf(choice[kind]) + direction + parts.length) % parts.length]);
    },
    next() {
      if (row === 0) { row = 1; mark(); } else onDone();
    },
  };
}

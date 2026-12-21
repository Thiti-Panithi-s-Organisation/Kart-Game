// Turns a controller or the keyboard into { steer, go, brake, hop, drift, use, swap }.
// On the keyboard hop and drift are separate keys. On a controller only buttons drive: go and
// brake are face buttons, L or R uses a power-up, ZL or ZR hops and drifts, and + or - swaps the
// two power-ups. A motion controller (motion.js: Joy-Con held sideways, Pro Controller, PS4/PS5)
// steers by tilting like a wheel; any other controller steers with the stick. Controllers the
// browser does not recognise can be taught with learn(); a taught one keeps the buttons it was taught.

import { pads as motionPads, sameAsMotion } from './motion.js';
import './feed.js'; // the phone controller's game feed (Touch Bar Panel)

const KEY = 'kart-pads';
const DEAD_ZONE = 0.12;

// The browser's standard layout by position: 0 bottom, 1 right, 2 left, 3 top face button,
// 4 L, 5 R, 6 ZL, 7 ZR, 8 minus, 9 plus. Bottom and right still go and brake, and confirm and go
// back on the menus.
const STANDARD = {
  steer: [{ axis: 0, rest: 0, sign: 1 }],
  go: [{ button: 0 }],
  brake: [{ button: 1 }],
  drift: [{ button: 6 }, { button: 7 }], // ZL and ZR hop and drift
  use: [{ button: 4 }, { button: 5 }], // L and R use a power-up
  swap: [{ button: 8 }, { button: 9 }], // - and + trade your two power-ups round
};
// Nintendo pads have A on the right and B at the bottom, so A goes (and confirms), as on a Switch.
// Then A = go, B = brake on both Nintendo and Xbox pads.
const NINTENDO = { ...STANDARD, go: [{ button: 1 }], brake: [{ button: 0 }] };

export const LEARN_STEPS = [
  ['steer', 'Push the stick all the way RIGHT'],
  ['go', 'Press the button for GO'],
  ['brake', 'Press the button for BRAKE'],
  ['drift', 'Press the button for HOP / DRIFT'],
  ['use', 'Press the button for POWER-UP'],
  ['swap', 'Press the button to SWAP power-ups'],
];

const keys = new Set();
const justPressed = new Set();
addEventListener('keydown', (e) => {
  if (e.target.matches?.('input[type=text]')) return; // typing a map name
  if (e.target.matches?.('input')) e.target.blur();
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (!e.repeat) justPressed.add(e.code);
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

export function keyPressed(code) {
  return justPressed.delete(code);
}

let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* start fresh */ }

// Browsers name the same controller differently ("Pro Controller (Vendor: 057e Product: 2009)"
// in Chrome, "057e-2009-Pro Controller" in Firefox), and some rename it on reconnect. Taught
// buttons are kept under the maker and model numbers where the name has them, so they stick.
function padKey(id) {
  const chrome = /Vendor:\s*([0-9a-f]{4})\s*Product:\s*([0-9a-f]{4})/i.exec(id);
  const firefox = /^([0-9a-f]{1,4})-([0-9a-f]{1,4})-/i.exec(id);
  const m = chrome || firefox;
  return m ? `usb:${m[1].padStart(4, '0')}:${m[2].padStart(4, '0')}`.toLowerCase() : id;
}

// The buttons for this controller: the ones taught for it, else the browser's standard layout
// when it knows the controller, else the last buttons anybody taught (most people have one pad).
function mapFor(pad) {
  return saved[padKey(pad.id)] || saved[pad.id]
    || (pad.mapping === 'standard' ? (/^usb:057e:/.test(padKey(pad.id)) ? NINTENDO : STANDARD) : saved.last || STANDARD);
}

// --- Who holds what ---
// Every player on this computer has a seat: { keys, pad }.
//   keys: 'all' (arrows and WASD), 'left' (WASD), 'right' (arrows) or null
//   pad: a controller's index, or 'rest' for every controller nobody else has.
// Player 1 always sits in seat 0 with pad 'rest', so on their own they drive with anything.

const KEYS = {
  all: { left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], go: ['ArrowUp', 'KeyW'], brake: ['ArrowDown', 'KeyS'], hop: ['Space'], drift: ['ShiftLeft', 'ShiftRight', 'KeyQ'], use: ['KeyE'], swap: ['KeyF'] },
  left: { left: ['KeyA'], right: ['KeyD'], go: ['KeyW'], brake: ['KeyS'], hop: ['Space'], drift: ['ShiftLeft', 'KeyQ'], use: ['KeyE'], swap: ['KeyF'] },
  // The second player on one keyboard: Right Shift hops and drifts (like a controller's shoulder
  // button), the key under it, / (or - on some keyboards), uses a power-up, and . swaps them.
  right: { left: ['ArrowLeft'], right: ['ArrowRight'], go: ['ArrowUp'], brake: ['ArrowDown'], hop: ['ShiftRight'], drift: ['ShiftRight'], use: ['Slash', 'Minus'], swap: ['Period'] },
};

let seats = [{ keys: 'all', pad: 'rest' }];
let activeIndex = -1;
let learning = null;
const startWasDown = new Map(); // by controller index

export function setSeats(list) {
  seats = list.map((s) => ({ ...s }));
}

// Every controller: the browser's, minus any that are open as motion controllers (one controller
// is one player), plus the motion controllers. Those borrow the browser pad's rumble.
function connected() {
  const list = [];
  for (const p of navigator.getGamepads()) {
    if (!p || !p.connected) continue;
    const twin = sameAsMotion(p);
    if (twin) twin.vibrationActuator = p.vibrationActuator || null;
    else list.push(p);
  }
  return list.concat(motionPads.filter((p) => p.connected));
}
const takenPads = () => new Set(seats.filter((s) => typeof s.pad === 'number').map((s) => s.pad));

// The controller for a seat. For player 1 alone ('rest'): the last one somebody pressed a button
// on, among those nobody else has. slot -1 is anybody: the menus listen to every control.
const ANYBODY = { keys: 'all', pad: 'any' };
const seatOf = (slot) => (slot < 0 ? ANYBODY : seats[slot]);

export function getPad(slot = 0) {
  const seat = seatOf(slot);
  if (!seat) return null;
  const pads = connected();
  if (typeof seat.pad === 'number') return pads.find((p) => p.index === seat.pad) || null;
  if (seat.pad !== 'rest' && seat.pad !== 'any') return null;
  const taken = seat.pad === 'rest' ? takenPads() : new Set();
  const free = pads.filter((p) => !taken.has(p.index));
  const pressed = free.find((p) => p.buttons.some((b) => b.pressed));
  if (pressed) activeIndex = pressed.index;
  return free.find((p) => p.index === activeIndex) || free[0] || null;
}

function read(pad, b) {
  if (b.button !== undefined) return pad.buttons[b.button]?.value ?? 0;
  return ((pad.axes[b.axis] ?? b.rest) - b.rest) * b.sign;
}

const strongest = (pad, list) => Math.max(0, ...list.map((b) => read(pad, b)));

// The controls of the player in seat `slot`: { steer, go, brake, hop, drift, use, swap, restart }.
// R and Enter restart for everybody, so they count for player 1 only (or anybody, slot -1).
// driving: true in a race. On the menus the stick only moves the cursor, so pushing it up or down
// never confirms or goes back; A and B do.
export function readInput(slot = 0, { driving = false } = {}) {
  const seat = seatOf(slot) || {};
  const k = KEYS[seat.keys];
  const down = (name) => !!k && k[name].some((c) => keys.has(c));
  const out = {
    steer: (down('right') ? 1 : 0) - (down('left') ? 1 : 0),
    go: down('go') ? 1 : 0,
    brake: down('brake') ? 1 : 0,
    hop: down('hop'),
    drift: down('drift'),
    use: down('use'),
    swap: down('swap'),
    restart: slot <= 0 && (keyPressed('KeyR') || keyPressed('Enter')),
  };

  const pad = getPad(slot);
  if (!pad) return out;
  if (learning && slot <= 0) { updateLearning(pad); return { ...out, steer: 0, go: 0, brake: 0, hop: false, drift: false, use: false, swap: false }; }

  if (pad.motion && driving) {
    // Tilt steers; the stick and d-pad do nothing in a race. Buttons drive.
    const d = pad.drive;
    // A phone sending no motion steers with its stick, or with "Tilt to steer" on the right stick.
    const wheel = Math.abs(pad.axes[2]) > 0.04 ? pad.axes[2] : 0;
    const stickX = wheel || (Math.abs(pad.axes[0]) < DEAD_ZONE ? 0 : pad.axes[0]);
    out.steer = Math.max(-1, Math.min(1, out.steer + (pad.hasMotion === false ? stickX : pad.tilt)));
    out.go = Math.max(out.go, d.go);
    out.brake = Math.max(out.brake, d.brake);
    out.hop = out.hop || d.drift;
    out.drift = out.drift || d.drift;
    out.use = out.use || d.use;
    out.swap = out.swap || d.swap;
    startWasDown.set(pad.index, !!pad.buttons[9]?.pressed);
    return out;
  }

  const map = pad.motion ? STANDARD : mapFor(pad); // a motion pad's buttons are laid out already
  const raw = read(pad, map.steer[0]);
  // Ignore tiny stick wobble, and be gentle near the middle for small corrections.
  const size = Math.abs(raw);
  const stick = size < DEAD_ZONE ? 0 : Math.sign(raw) * Math.min(1, (size - DEAD_ZONE) / (0.95 - DEAD_ZONE)) ** 1.3;
  out.steer = Math.max(-1, Math.min(1, out.steer + stick));
  // In a race the right stick's sideways push steers too, straight through (no curve): the phone
  // controller's "Tilt to steer" puts the wheel angle there, so tilt works through the TBP Stick
  // in any browser.
  if (driving && pad.mapping === 'standard') {
    const wheel = pad.axes[2] ?? 0;
    if (Math.abs(wheel) > 0.04) out.steer = Math.max(-1, Math.min(1, out.steer + wheel));
  }
  if (pad.mapping === 'standard') {
    out.steer = Math.max(-1, Math.min(1, out.steer + (pad.buttons[15]?.value ?? 0) - (pad.buttons[14]?.value ?? 0)));
    // Plus starts a race from the menus; in a race it swaps power-ups instead of restarting.
    const start = !!pad.buttons[9]?.pressed;
    if (!driving && start && !startWasDown.get(pad.index)) out.restart = true;
    startWasDown.set(pad.index, start);
  }
  out.go = Math.max(out.go, Math.min(1, strongest(pad, map.go)));
  out.brake = Math.max(out.brake, Math.min(1, strongest(pad, map.brake)));
  const shoulder = strongest(pad, map.drift) > 0.4;
  out.hop = out.hop || shoulder;
  out.drift = out.drift || shoulder;
  // Controllers taught before power-ups existed have no button for these yet.
  out.use = out.use || strongest(pad, map.use || []) > 0.4;
  // On the menus + and - are for starting a race, not swapping.
  out.swap = out.swap || (driving || (map !== STANDARD && map !== NINTENDO) ? strongest(pad, map.swap || []) > 0.4 : false);
  return out;
}

export function rumble(strength, ms, slot = 0) {
  const motor = getPad(slot)?.vibrationActuator;
  motor?.playEffect?.('dual-rumble', {
    duration: ms, strongMagnitude: strength, weakMagnitude: strength,
  })?.catch?.(() => {});
}

// --- Taking a seat ---
// On the players screen each player presses to take their controls: Go on a controller, Space for
// the left of the keyboard (WASD) or Right Shift for the right (the arrows).
export const CLAIM_KEYS = { Space: 'left', ShiftRight: 'right' };
const goWasDown = new Map(); // by controller index
const goDown = (pad) => strongest(pad, (pad.motion ? STANDARD : mapFor(pad)).go || [{ button: 0 }]) > 0.5;

// Forget presses made before the players screen opened, so they do not take a seat.
export function startClaiming() {
  for (const code of Object.keys(CLAIM_KEYS)) justPressed.delete(code);
  for (const pad of connected()) goWasDown.set(pad.index, goDown(pad));
}

// One new press: { pad } or { keys }, or null. Call every frame while seats are being taken.
export function claimPressed() {
  let found = null;
  for (const pad of connected()) {
    const down = goDown(pad);
    if (down && !goWasDown.get(pad.index)) found ??= { pad: pad.index };
    goWasDown.set(pad.index, down);
  }
  for (const [code, keys] of Object.entries(CLAIM_KEYS)) if (keyPressed(code)) found ??= { keys };
  return found;
}

// A short name for a seat's controls, for the screen.
export function describeSeat(seat) {
  const pads = connected();
  const named = (i) => {
    const pad = pads.find((p) => p.index === i);
    if (pad?.motion) return `${pad.name} (tilt)`;
    return pad ? `Controller ${i + 1}` : `Controller ${i + 1} (unplugged)`;
  };
  const keysName = { all: 'Keyboard', left: 'Keyboard WASD', right: 'Keyboard arrows' }[seat.keys];
  const padName = typeof seat.pad === 'number' ? named(seat.pad) : seat.pad === 'rest' ? 'any controller' : '';
  return [keysName, padName].filter(Boolean).join(' + ');
}

// --- Teaching the game a new controller ---

export function learn(onPrompt) {
  learning = { step: 0, rest: null, waiting: true, map: {}, onPrompt };
  onPrompt('Let go of everything…');
}

export function stopLearning() {
  learning = null;
}

export function forgetPad() {
  const pad = getPad();
  if (pad) {
    if (JSON.stringify(saved.last) === JSON.stringify(saved[padKey(pad.id)])) delete saved.last;
    delete saved[padKey(pad.id)];
    delete saved[pad.id];
  }
  localStorage.setItem(KEY, JSON.stringify(saved));
}

function updateLearning(pad) {
  const L = learning;
  if (L.waiting) {
    // Wait until nothing is held and the sticks have stopped moving.
    const still = L.last && pad.axes.every((a, i) => Math.abs(a - L.last[i]) < 0.02);
    L.last = [...pad.axes];
    L.stillFrames = still && !pad.buttons.some((b) => b.pressed) ? (L.stillFrames || 0) + 1 : 0;
    if (L.stillFrames < 25) return;
    L.rest = [...pad.axes];
    L.waiting = false;
    L.onPrompt(LEARN_STEPS[L.step][1]);
    return;
  }

  const [action] = LEARN_STEPS[L.step];
  const axis = pad.axes.findIndex((a, i) => Math.abs(a - L.rest[i]) > 0.6);
  const button = pad.buttons.findIndex((b) => b.pressed);
  let found = null;
  if (action !== 'steer' && button >= 0) found = { button };
  else if (axis >= 0) found = { axis, rest: L.rest[axis], sign: Math.sign(pad.axes[axis] - L.rest[axis]) };
  if (!found) return;

  L.map[action] = [found];
  L.step++;
  L.stillFrames = 0;
  if (L.step < LEARN_STEPS.length) {
    L.waiting = true;
    L.onPrompt('Got it! Let go…');
    return;
  }
  saved[padKey(pad.id)] = L.map;
  saved.last = L.map;
  localStorage.setItem(KEY, JSON.stringify(saved));
  learning = null;
  L.onPrompt('All set. Go drive!');
}

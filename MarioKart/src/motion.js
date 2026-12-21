// Tilt steering: reads a controller's motion sensors straight over WebHID (Chrome and Edge on a
// computer; Safari and Firefox have no WebHID, and no browser's Gamepad API passes motion on).
//
// Works with a single Joy-Con held sideways, a Switch Pro Controller, and PS4/PS5 pads held
// normally. Each one shows up as a pad shaped like a Gamepad (index 100+) that input.js lists
// with the others, plus:
//   motion: true, tilt (steer -1..1 from tilting like a wheel), ready (tilt set up),
//   drive { go, brake, drift, use, swap } (the driving buttons; the stick does not drive).
//
// The first time a controller connects it is set up in two steps: hold it level, then turn it
// right like a steering wheel. From those two the game learns which way is "right" for that
// controller held that way, whatever its sensors' axes are, so no model needs hand-made axes.

const NINTENDO = 0x057e;
const SONY = 0x054c;
const MODELS = {
  [`${NINTENDO}:${0x2006}`]: { kind: 'joyconL', name: 'Joy-Con (L)' },
  [`${NINTENDO}:${0x2007}`]: { kind: 'joyconR', name: 'Joy-Con (R)' },
  [`${NINTENDO}:${0x2009}`]: { kind: 'pro', name: 'Pro Controller' },
  [`${SONY}:${0x05c4}`]: { kind: 'ds4', name: 'DualShock 4' },
  [`${SONY}:${0x09cc}`]: { kind: 'ds4', name: 'DualShock 4' },
  [`${SONY}:${0x0ba0}`]: { kind: 'ds4', name: 'DualShock 4' },
  [`${SONY}:${0x0ce6}`]: { kind: 'dualsense', name: 'DualSense' },
  [`${SONY}:${0x0df2}`]: { kind: 'dualsense', name: 'DualSense Edge' },
};
export const HID_FILTERS = Object.keys(MODELS).map((k) => {
  const [vendorId, productId] = k.split(':').map(Number);
  return { vendorId, productId };
});

// Steering feel. Turning the controller FULL_TILT degrees from level is full lock.
export const FULL_TILT = 30;
const DEAD_TILT = 2.5; // degrees of wobble that do nothing
const CURVE = 1.15; // a touch gentler near the middle for small corrections
const SMOOTH = 0.25; // seconds for the accelerometer to pull the gyro back to true (drift fix)

// Gyro size of one step, radians per second (refined during setup).
const GYRO_STEP = { joycon: 0.07 * Math.PI / 180, sony: Math.PI / 180 / 16.4 };

const KEY = 'kart-motion';
let saved = {};
try { saved = JSON.parse(globalThis.localStorage?.getItem(KEY)) || {}; } catch { /* start fresh */ }
const save = () => { try { globalThis.localStorage?.setItem(KEY, JSON.stringify(saved)); } catch { /* full */ } };

export const pads = []; // the open motion controllers, Gamepad-shaped
let nextIndex = 100;
let onPrompt = () => {};
let lastUsed = null;

export const supported = () => typeof navigator !== 'undefined' && !!navigator.hid;

// Where the setup steps are shown.
export function setPrompt(fn) { onPrompt = fn; }

// --- Little vector helpers ---
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(norm(a), norm(b)))));
// Turn a fixed-in-the-room vector seen from a controller spinning at w (rad/s) for dt seconds.
const spin = (v, w, dt, sign) => {
  const c = cross(v, w);
  return norm([v[0] + c[0] * dt * sign, v[1] + c[1] * dt * sign, v[2] + c[2] * dt * sign]);
};

// --- Reading each controller's reports ---
// Each returns { buttons: { go, brake, ... , menu buttons }, stick: [x, y], samples: [{ a, g }] }
// or null for a report it does not use.

const bit = (byte, mask) => (byte & mask) !== 0;
const s16 = (d, o) => d.getInt16(o, true);

// Joy-Con / Pro Controller full report 0x30 (after the report id): 2 right buttons, 3 shared,
// 4 left buttons, 5-7 left stick, 8-10 right stick, 12.. three motion samples of 12 bytes.
function readNintendo(kind, id, d) {
  if (id !== 0x30 || d.byteLength < 48) return null;
  const r = d.getUint8(2); const s = d.getUint8(3); const l = d.getUint8(4);
  const stickAt = (o) => {
    const x = d.getUint8(o) | ((d.getUint8(o + 1) & 0x0f) << 8);
    const y = (d.getUint8(o + 1) >> 4) | (d.getUint8(o + 2) << 4);
    return [(x - 2048) / 1400, (y - 2048) / 1400]; // y up
  };
  const samples = [];
  for (let i = 0; i < 3; i++) {
    const o = 12 + i * 12;
    samples.push({
      a: [s16(d, o), s16(d, o + 2), s16(d, o + 4)],
      g: [s16(d, o + 6), s16(d, o + 8), s16(d, o + 10)],
    });
  }
  const R = { Y: bit(r, 0x01), X: bit(r, 0x02), B: bit(r, 0x04), A: bit(r, 0x08), SR: bit(r, 0x10), SL: bit(r, 0x20), R: bit(r, 0x40), ZR: bit(r, 0x80) };
  const L = { down: bit(l, 0x01), up: bit(l, 0x02), right: bit(l, 0x04), left: bit(l, 0x08), SR: bit(l, 0x10), SL: bit(l, 0x20), L: bit(l, 0x40), ZL: bit(l, 0x80) };
  const minus = bit(s, 0x01); const plus = bit(s, 0x02);
  let b; let stick;
  if (kind === 'joyconR') {
    // Held sideways (rail on top, stick on the left): X is the right button, A the bottom one.
    const [x, y] = stickAt(8);
    stick = [y, x]; // turned a quarter clockwise
    b = { go: R.X, brake: R.A, drift: R.SR || R.R || R.ZR, use: R.SL, swap: plus, back: R.B, top: R.Y, plus };
  } else if (kind === 'joyconL') {
    // Held sideways (rail on top, stick on the left): Down is the right button, Left the bottom.
    const [x, y] = stickAt(5);
    stick = [-y, -x]; // turned a quarter anticlockwise
    b = { go: L.down, brake: L.left, drift: L.SR || L.L || L.ZL, use: L.SL, swap: minus, back: L.up, top: L.right, plus: minus };
  } else {
    stick = stickAt(5);
    b = {
      go: R.A, brake: R.B, drift: L.ZL || R.ZR, use: L.L || R.R, swap: plus || minus, back: R.Y, top: R.X, plus,
      minus, dup: L.up, ddown: L.down, dleft: L.left, dright: L.right,
    };
  }
  stick[1] = -stick[1]; // the Gamepad API's y is down
  return { buttons: b, stick, samples };
}

// PS4 and PS5: USB report 0x01, or Bluetooth 0x11 (PS4, 2 bytes in) / 0x31 (PS5, 1 byte in).
function readSony(kind, id, d) {
  let o;
  if (kind === 'ds4') o = id === 0x01 && d.byteLength >= 30 ? 0 : id === 0x11 ? 2 : -1;
  else o = id === 0x01 && d.byteLength >= 30 ? 0 : id === 0x31 ? 1 : -1;
  if (o < 0 || d.byteLength < o + 30) return null;
  const at = (i) => d.getUint8(o + i);
  const btn = kind === 'ds4' ? 4 : 7;
  const gyro = kind === 'ds4' ? 12 : 15;
  const b0 = at(btn); const b1 = at(btn + 1);
  const hat = b0 & 0x0f;
  const sample = {
    g: [s16(d, o + gyro), s16(d, o + gyro + 2), s16(d, o + gyro + 4)],
    a: [s16(d, o + gyro + 6), s16(d, o + gyro + 8), s16(d, o + gyro + 10)],
  };
  const square = bit(b0, 0x10); const cross_ = bit(b0, 0x20); const circle = bit(b0, 0x40); const triangle = bit(b0, 0x80);
  const L1 = bit(b1, 0x01); const R1 = bit(b1, 0x02); const L2 = bit(b1, 0x04); const R2 = bit(b1, 0x08);
  const create = bit(b1, 0x10); const options = bit(b1, 0x20);
  return {
    buttons: {
      go: cross_, brake: square || circle, drift: L2 || R2, use: L1 || R1, swap: options || create,
      back: circle, top: triangle, plus: options, minus: create,
      dup: hat === 7 || hat <= 1, dright: hat >= 1 && hat <= 3, ddown: hat >= 3 && hat <= 5, dleft: hat >= 5 && hat <= 7,
    },
    stick: [(at(0) - 128) / 127, (at(1) - 128) / 127],
    samples: [sample],
  };
}

// --- Opening a controller ---

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function startNintendo(device) {
  let n = 0;
  const sub = (cmd, ...args) => device.sendReport(0x01, new Uint8Array([
    n++ & 0x0f, 0x00, 0x01, 0x40, 0x40, 0x00, 0x01, 0x40, 0x40, cmd, ...args,
  ])).catch(() => {});
  await sub(0x40, 0x01); // motion sensors on
  await wait(40);
  await sub(0x03, 0x30); // full reports with motion, 60+ a second
  await wait(40);
  await sub(0x30, 0x01); // first player light, so you can see it is connected
}

async function startSony(device) {
  // Over Bluetooth the pads only send motion after this feature report has been read.
  for (const id of [0x05, 0x02]) {
    try { await device.receiveFeatureReport(id); } catch { /* not on this pad or connection */ }
  }
}

const blank = () => ({ pressed: false, value: 0, touched: false });

// Starts reading one HID device. Exported for the tests, which hand in a fake device.
export async function attach(device) {
  if (pads.some((p) => p.device === device)) return null;
  const key = `${device.vendorId}:${device.productId}`;
  const model = MODELS[key];
  if (!model) return null;
  if (!device.opened) await device.open();
  const nintendo = device.vendorId === NINTENDO;
  const pad = makePad({
    id: `${model.name} motion (Vendor: ${device.vendorId.toString(16).padStart(4, '0')} Product: ${device.productId.toString(16).padStart(4, '0')})`,
    name: model.name, kind: model.kind, key, gyroStep: nintendo ? GYRO_STEP.joycon : GYRO_STEP.sony,
  });
  Object.assign(pad, { device, vendorId: device.vendorId, productId: device.productId });
  const read = nintendo ? readNintendo : readSony;
  device.addEventListener('inputreport', (e) => {
    const r = read(model.kind, e.reportId, e.data);
    if (r) feed(pad, r, e.timeStamp ?? performance.now());
  });
  pads.push(pad);
  if (nintendo) await startNintendo(device); else await startSony(device);
  if (!pad.ready) calibrate(pad);
  return pad;
}

// A motion pad, Gamepad-shaped. `known` is the setup for a controller whose sensor directions are
// known already (feed.js), so it needs none; a setup done on this computer wins over it.
export function makePad({ id, name, kind, key, gyroStep, known = null }) {
  const cal = saved[key] || known;
  return {
    id, name, kind, key, index: nextIndex++, connected: true, mapping: 'standard', motion: true,
    buttons: Array.from({ length: 17 }, blank), axes: [0, 0, 0, 0], timestamp: 0,
    drive: { go: 0, brake: 0, drift: false, use: false, swap: false },
    tilt: 0, degrees: 0, ready: !!cal, cal: cal ? { ...cal } : null, centre: 0,
    gravity: null, gyroStep: cal?.k || gyroStep, setup: null, lastReport: 0, vibrationActuator: null,
  };
}

// Feeds one report into a pad: buttons, stick, then each motion sample.
export function feed(pad, r, now) {
  const b = r.buttons;
  const set = (i, on) => { pad.buttons[i] = { pressed: !!on, value: on ? 1 : 0, touched: !!on }; };
  // The standard layout for the menus: 0 confirm (= go), 1 back (= brake), 4/5 power-up,
  // 6/7 drift, 8/9 minus/plus, 12-15 the d-pad.
  set(0, b.go); set(1, b.brake || b.back); set(2, false); set(3, b.top);
  set(4, b.use); set(5, b.use); set(6, b.drift); set(7, b.drift);
  set(8, b.minus || b.swap); set(9, b.plus);
  set(12, b.dup); set(13, b.ddown); set(14, b.dleft); set(15, b.dright);
  pad.axes = [r.stick[0], r.stick[1], r.right?.[0] ?? 0, r.right?.[1] ?? 0];
  pad.drive = { go: b.go ? 1 : 0, brake: b.brake ? 1 : 0, drift: !!b.drift, use: !!b.use, swap: !!b.swap };
  if (pad.buttons.some((x) => x.pressed)) lastUsed = pad;
  pad.timestamp = now;

  const gap = pad.lastReport ? Math.min(0.05, Math.max(0.001, (now - pad.lastReport) / 1000)) : 1 / 66;
  pad.lastReport = now;
  const dt = gap / r.samples.length;
  for (const s of r.samples) sample(pad, s, dt);
}

function sample(pad, s, dt) {
  const a = norm(s.a);
  if (!len(s.a)) return;
  const w = s.g.map((v) => v * pad.gyroStep);
  const pull = 1 - Math.exp(-dt / SMOOTH);
  if (!pad.gravity) pad.gravity = a;
  else if (pad.cal?.s) {
    // Follow the gyro (fast, smooth), and lean on the accelerometer to stop it drifting.
    const g = spin(pad.gravity, w, dt, pad.cal.s);
    pad.gravity = norm([g[0] + (a[0] - g[0]) * pull, g[1] + (a[1] - g[1]) * pull, g[2] + (a[2] - g[2]) * pull]);
  } else {
    const k = 1 - Math.exp(-dt / 0.08); // not set up yet: plain smoothing
    pad.gravity = norm([pad.gravity[0] + (a[0] - pad.gravity[0]) * k, pad.gravity[1] + (a[1] - pad.gravity[1]) * k, pad.gravity[2] + (a[2] - pad.gravity[2]) * k]);
  }
  if (pad.setup) stepSetup(pad, a, w, dt);
  if (pad.ready && pad.cal) {
    const raw = Math.asin(Math.max(-1, Math.min(1, dot(pad.gravity, pad.cal.r)))) * 180 / Math.PI;
    pad.degrees = raw - pad.centre;
    pad.tilt = tiltToSteer(pad.degrees);
  } else {
    pad.degrees = 0;
    pad.tilt = 0;
  }
}

export function tiltToSteer(deg) {
  const size = Math.abs(deg);
  if (size < DEAD_TILT) return 0;
  return Math.sign(deg) * Math.min(1, (size - DEAD_TILT) / (FULL_TILT - DEAD_TILT)) ** CURVE;
}

// --- Setup: hold it level, then turn it right ---

const STILL = 0.25; // rad/s: slower than this counts as held still
const TURN_ENOUGH = 25 * Math.PI / 180;

export function calibrate(pad = lastUsed || pads[pads.length - 1]) {
  if (!pad) { onPrompt('Connect a motion controller first.'); return false; }
  pad.ready = false;
  pad.setup = { step: 'level', still: 0, lp: null };
  onPrompt(`${pad.name}: hold it level, the way you will hold it to drive…`);
  return true;
}

function stepSetup(pad, a, w, dt) {
  const S = pad.setup;
  const k = 1 - Math.exp(-dt / 0.1);
  S.lp = S.lp ? norm(S.lp.map((v, i) => v + (a[i] - v) * k)) : a;
  const still = len(w) < STILL;
  S.still = still ? S.still + dt : 0;
  if (S.step === 'level') {
    if (S.still < 0.7) return;
    S.g0 = S.lp;
    S.plus = S.g0; S.minus = S.g0; // the level direction turned by the gyro, each way round
    S.gyroTurn = 0;
    S.step = 'turn';
    S.still = 0;
    onPrompt(`${pad.name}: now turn it to the RIGHT, like a steering wheel, and hold it there…`);
    return;
  }
  // Turning: track where the gyro says "down" went, both ways round, to learn its direction.
  S.plus = spin(S.plus, w, dt, 1);
  S.minus = spin(S.minus, w, dt, -1);
  S.gyroTurn += len(w) * dt;
  if (angle(S.lp, S.g0) < TURN_ENOUGH || S.still < 0.3) return;
  const g1 = S.lp;
  const along = dot(g1, S.g0);
  const r = norm(g1.map((v, i) => v - S.g0[i] * along));
  const s = angle(S.plus, g1) < angle(S.minus, g1) ? 1 : -1;
  // Fix the gyro's size from how far the accelerometer says it really turned.
  const turned = angle(S.g0, g1);
  const gyroSaid = angle(S.g0, s > 0 ? S.plus : S.minus);
  const ratio = gyroSaid > 0.05 ? turned / gyroSaid : 1;
  if (ratio > 0.6 && ratio < 1.6) pad.gyroStep *= ratio;
  pad.cal = { r, s, k: pad.gyroStep };
  saved[pad.key] = pad.cal;
  save();
  pad.setup = null;
  pad.centre = 0;
  pad.ready = true;
  onPrompt(`${pad.name}: all set. Tilt to steer. A full turn is ${FULL_TILT}°.`);
}

// While the lights count down, whatever angle you hold (within reason) becomes straight ahead.
export function recentre() {
  for (const pad of pads) {
    if (!pad.ready || !pad.cal || !pad.gravity) continue;
    const raw = Math.asin(Math.max(-1, Math.min(1, dot(pad.gravity, pad.cal.r)))) * 180 / Math.PI;
    if (Math.abs(raw) < 20) pad.centre = raw;
  }
}

// --- Finding controllers ---

export async function connectNew() {
  if (!supported()) {
    onPrompt('Tilt steering needs Chrome or Edge on a computer. Other browsers keep stick steering.');
    return;
  }
  let devices = [];
  try { devices = await navigator.hid.requestDevice({ filters: HID_FILTERS }); } catch { /* closed */ }
  if (!devices.length) { onPrompt('No controller picked.'); return; }
  for (const d of devices) await attach(d).catch(() => onPrompt(`Could not open ${d.productName}. Is another tab using it?`));
}

function forget(device) {
  const i = pads.findIndex((p) => p.device === device);
  if (i >= 0) { pads[i].connected = false; pads.splice(i, 1); }
}

// Controllers allowed before open again by themselves, also when they wake up later.
if (supported()) {
  navigator.hid.getDevices().then((list) => list.forEach((d) => attach(d).catch(() => {}))).catch(() => {});
  navigator.hid.addEventListener('connect', (e) => attach(e.device).catch(() => {}));
  navigator.hid.addEventListener('disconnect', (e) => forget(e.device));
}

// Is this Gamepad API pad the same controller as an open motion pad? Then it is hidden, so one
// controller is not two players. Chrome joins two Joy-Cons into one pad (product 200e).
export function sameAsMotion(gamepad) {
  if (!pads.length) return null;
  const m = /Vendor:\s*([0-9a-f]{4})\s*Product:\s*([0-9a-f]{4})/i.exec(gamepad.id)
    || /^([0-9a-f]{1,4})-([0-9a-f]{1,4})-/i.exec(gamepad.id);
  if (!m) return null;
  const vendor = parseInt(m[1], 16); const product = parseInt(m[2], 16);
  return pads.find((p) => p.vendorId === vendor
    && (p.productId === product || (product === 0x200e && p.kind.startsWith('joycon')))) || null;
}

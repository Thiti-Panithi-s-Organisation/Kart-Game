// The phone controller from Touch Bar Panel, read from its game feed on this Mac: one line of
// JSON per WebSocket message on ws://127.0.0.1:47331. It works in every browser.
//
//   {"v":1,"seq":42,"lx":0,"ly":0,"rx":0,"ry":0,"lt":0,"rt":0,"buttons":["a","rb"],
//    "gyro":[0,0,0],"accel":[0,1,0]}
//
// Sticks -1..1 (right and up positive), triggers 0..1, buttons by name while held. gyro is
// degrees a second and accel is g, on the controller's directions: x to its right, y up out of
// its face, z towards the player. Hold the phone like a steering wheel and tilt it to steer.
//
// The phone shows up as a motion pad (motion.js), so the seats, menus and split screen treat it
// like any controller. A: go, B: brake, LB or RB: power-up, LT or RT: hop and drift,
// Back or Start: swap (Start also starts a race from the menus).

import { makePad, feed, pads } from './motion.js';

export const FEED_URL = 'ws://127.0.0.1:47331';
const RETRY = 3000; // ms between tries while Touch Bar Panel is not running

// Tilting the right side down tips "up" away from the phone's right (x): that is steering right.
// The gyro uses the same directions, so it needs no setup.
const KNOWN = { r: [-1, 0, 0], s: 1, k: Math.PI / 180 };

let pad = null;
let socket = null;

export function feedPad() { return pad?.connected ? pad : null; }

function message(text) {
  let m;
  try { m = JSON.parse(text); } catch { return; }
  if (!m || typeof m !== 'object' || !Array.isArray(m.buttons)) return;
  if (!pad) {
    pad = makePad({ id: 'Phone controller (game feed)', name: 'Phone controller', kind: 'feed', key: 'feed', gyroStep: Math.PI / 180, known: KNOWN });
  }
  if (!pads.includes(pad)) { pad.connected = true; pads.push(pad); }
  const held = new Set(m.buttons);
  const num = (v) => (Number.isFinite(v) ? v : 0);
  const lt = num(m.lt) > 0.5; const rt = num(m.rt) > 0.5;
  const r = {
    buttons: {
      go: held.has('a'), brake: held.has('b'), back: false, top: held.has('y'),
      use: held.has('lb') || held.has('rb'), drift: lt || rt,
      swap: held.has('back') || held.has('start'), plus: held.has('start'), minus: held.has('back'),
      dup: held.has('up'), ddown: held.has('down'), dleft: held.has('left'), dright: held.has('right'),
    },
    stick: [num(m.lx), -num(m.ly)], // the Gamepad API's y is down
    right: [num(m.rx), -num(m.ry)],
    samples: [],
  };
  if (Array.isArray(m.accel) && m.accel.length === 3) {
    r.samples.push({ a: m.accel.map(num), g: Array.isArray(m.gyro) && m.gyro.length === 3 ? m.gyro.map(num) : [0, 0, 0] });
  }
  feed(pad, r, performance.now());
  // A phone with motion turned off steers with its stick instead (input.js).
  pad.hasMotion = r.samples.length > 0;
}

function drop() {
  if (!pad) return;
  pad.connected = false;
  const i = pads.indexOf(pad);
  if (i >= 0) pads.splice(i, 1);
}

function connect() {
  if (typeof WebSocket === 'undefined') return;
  try { socket = new WebSocket(FEED_URL); } catch { setTimeout(connect, RETRY); return; }
  socket.onmessage = (e) => { if (typeof e.data === 'string') message(e.data); };
  socket.onclose = () => { drop(); socket = null; setTimeout(connect, RETRY); };
  socket.onerror = () => {}; // onclose follows and retries
}

if (typeof window !== 'undefined' && !/[?&]nofeed\b/.test(location.search)) connect();

// For the tests.
export const _message = message;

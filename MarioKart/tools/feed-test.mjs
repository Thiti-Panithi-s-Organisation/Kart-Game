// Checks the phone controller feed (src/feed.js) with fake feed lines.
// Run: node MarioKart/tools/feed-test.mjs
globalThis.localStorage = { getItem: () => null, setItem() {} };
let t = 0; globalThis.performance = { now: () => t };
const F = await import('../src/feed.js');
const M = await import('../src/motion.js');
let fails = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fails++; };
const deg = Math.PI / 180;
let th = 0; // degrees turned right
const send = (rate, buttons = [], accelOk = true, extra = {}) => {
  t += 10;
  const a = [-Math.sin(th * deg), 0, -Math.cos(th * deg)];
  F._message(JSON.stringify({ v: 1, seq: 1, lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, buttons, gyro: [0, -rate, 0], accel: accelOk ? a : [0, 0, -1], ...extra }));
};
for (let i = 0; i < 50; i++) send(0);
const pad = F.feedPad();
ok(pad && pad.ready && M.pads.includes(pad), 'phone pad appears, ready without setup');
ok(Math.abs(pad.tilt) < 0.01, `level -> ${pad.tilt}`);
// turn right 20° in 0.2 s
for (let i = 0; i < 20; i++) { th += 1; send(100); }
ok(pad.degrees > 15, `turned right 20°: ${pad.degrees.toFixed(1)}° steer ${pad.tilt.toFixed(2)}`);
for (let i = 0; i < 100; i++) send(0);
ok(Math.abs(pad.degrees - 20) < 1, `settles at ${pad.degrees.toFixed(1)}°`);
// the gyro speeds a quick turn up: 10° in 0.1 s, compared with no gyro
const quick = (gyro) => { th = 0; for (let i = 0; i < 200; i++) send(0); for (let i = 0; i < 10; i++) { th += 1; send(gyro ? 100 : 0); } return pad.degrees; };
const withGyro = quick(true); const without = quick(false);
ok(withGyro > without + 1 && withGyro > 9, `quick 10° turn: ${withGyro.toFixed(1)}° with gyro, ${without.toFixed(1)}° without`);
th = -15; for (let i = 0; i < 150; i++) send(0);
ok(pad.tilt < -0.3, `left 15° -> ${pad.tilt.toFixed(2)}`);
// flat on a table, rolled right 20°: up=(−sin,cos,0)
th = 0;
F._message(JSON.stringify({ v: 1, buttons: ['a', 'rb'], lt: 0, rt: 0.9, lx: 0, ly: 0, gyro: [0, 0, 0], accel: [-Math.sin(20 * deg), Math.cos(20 * deg), 0] }));
for (let i = 0; i < 150; i++) { t += 10; F._message(JSON.stringify({ v: 1, buttons: ['a', 'rb'], lt: 0, rt: 0.9, lx: 0, ly: 0, gyro: [0, 0, 0], accel: [-Math.sin(20 * deg), Math.cos(20 * deg), 0] })); }
ok(pad.degrees > 18, `held flat, rolled right 20°: ${pad.degrees.toFixed(1)}°`);
ok(pad.drive.go && pad.drive.use && pad.drive.drift && pad.buttons[0].pressed, 'A go, RB power-up, RT drift');
F._message(JSON.stringify({ v: 1, buttons: ['start'], lx: 0.8, ly: 0.5 }));
ok(pad.hasMotion === false && pad.buttons[9].pressed && pad.axes[0] === 0.8 && pad.axes[1] === -0.5, 'no motion -> stick, start = button 9');
F._message('not json'); F._message('{"v":1}'); ok(true, 'bad messages ignored');
console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);

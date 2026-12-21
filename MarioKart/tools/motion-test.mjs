// Checks tilt steering (src/motion.js) with fake controllers: no hardware needed.
// Run: node MarioKart/tools/motion-test.mjs
// Fake HID devices: feed synthetic reports through motion.js and check steering + buttons.
globalThis.localStorage = { getItem: () => null, setItem() {} };
const M = await import('../src/motion.js');
let prompts = []; M.setPrompt((t) => prompts.push(t));

// rotation helpers
const rot = (axis, deg, v) => { // rotate v around unit axis by deg
  const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
  const [x, y, z] = axis, d = x*v[0]+y*v[1]+z*v[2];
  const cr = [y*v[2]-z*v[1], z*v[0]-x*v[2], x*v[1]-y*v[0]];
  return v.map((vi, i) => vi*c + cr[i]*s + axis[i]*d*(1-c));
};
class Dev {
  constructor(v, p) { this.vendorId = v; this.productId = p; this.opened = false; this.l = []; this.sent = []; }
  async open() { this.opened = true; }
  async sendReport(id, d) { this.sent.push([id, [...d]]); }
  async receiveFeatureReport(id) { this.sent.push(['feat', id]); return new DataView(new ArrayBuffer(40)); }
  addEventListener(t, f) { this.l.push(f); }
  emit(id, buf, ts) { for (const f of this.l) f({ reportId: id, data: new DataView(buf), timeStamp: ts }); }
}
// Build reports. gravity g (unit, sensor frame, 'up' reading like real accel), gyro w rad/s.
function nin(g, w, btn = {}) {
  const b = new ArrayBuffer(48), d = new DataView(b);
  d.setUint8(2, btn.r || 0); d.setUint8(3, btn.s || 0); d.setUint8(4, btn.l || 0);
  // sticks centered
  for (const o of [5, 8]) { d.setUint8(o, 0x00); d.setUint8(o+1, 0x08); d.setUint8(o+2, 0x80); }
  for (let i = 0; i < 3; i++) { const o = 12 + i*12;
    g.forEach((v, k) => d.setInt16(o + k*2, Math.round(v * 4096), true));
    w.forEach((v, k) => d.setInt16(o + 6 + k*2, Math.round(v / (0.07*Math.PI/180) * GYRO_TRUE), true)); }
  return b;
}
let GYRO_TRUE = 1; // true gyro scale vs nominal (test the scale learning)
let GYRO_SIGN = 1; // sensor gyro convention
function sony(kind, bt, g, w, btn = {}) {
  const off = kind === 'ds4' ? (bt ? 2 : 0) : (bt ? 1 : 0);
  const b = new ArrayBuffer(off + 63), d = new DataView(b);
  d.setUint8(off+0, 128); d.setUint8(off+1, 128);
  const bo = kind === 'ds4' ? 4 : 7, go = kind === 'ds4' ? 12 : 15;
  d.setUint8(off+bo, (btn.b0 ?? 0x08)); d.setUint8(off+bo+1, btn.b1 || 0);
  w.forEach((v, k) => d.setInt16(off+go+k*2, Math.round(v * 16.4 * 180/Math.PI * GYRO_TRUE), true));
  g.forEach((v, k) => d.setInt16(off+go+6+k*2, Math.round(v * 8192), true));
  return [kind === 'ds4' ? (bt ? 0x11 : 0x01) : (bt ? 0x31 : 0x01), b];
}

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };

async function scenario(name, v, p, mk, g0, wheelAxis, rateHz) {
  prompts = [];
  const dev = new Dev(v, p);
  const pad = await M.attach(dev);
  let t = 1000, g = g0.slice();
  const dt = 1000 / rateHz;
  const send = (w, btn) => { t += dt; const [id, buf] = mk(g, w, btn); dev.emit(id, buf, t); };
  // level, still 1 s
  for (let i = 0; i < rateHz; i++) send([0,0,0]);
  ok(prompts.some((x) => /RIGHT/.test(x)), `${name}: asked to turn right`);
  // turn right 40° over 0.5 s around wheelAxis (physical clockwise when viewed by player)
  const steps = rateHz / 2, rate = 40 / 0.5; // deg/s
  for (let i = 0; i < steps; i++) {
    // device rotates by +a about wheelAxis (body frame): gravity in body frame rotates by -a
    g = rot(wheelAxis, -rate * dt/1000, g);
    send(wheelAxis.map((x) => x * rate * Math.PI/180 * GYRO_SIGN));
  }
  for (let i = 0; i < rateHz / 2; i++) send([0,0,0]);
  ok(pad.ready, `${name}: set up (${prompts.at(-1)})`);
  ok(pad.tilt > 0.9, `${name}: held right 40° -> steer ${pad.tilt.toFixed(2)}`);
  // back to level then left 15°
  for (let i = 0; i < steps; i++) { g = rot(wheelAxis, rate * dt/1000, g); send(wheelAxis.map((x) => -x * rate * Math.PI/180 * GYRO_SIGN)); }
  for (let i = 0; i < rateHz/2; i++) send([0,0,0]);
  ok(Math.abs(pad.tilt) < 0.05, `${name}: level -> ${pad.tilt.toFixed(2)} (${pad.degrees.toFixed(1)}°)`);
  g = rot(wheelAxis, 15, g);
  for (let i = 0; i < rateHz/2; i++) send([0,0,0]);
  ok(pad.tilt < -0.3 && pad.tilt > -0.6, `${name}: left 15° -> ${pad.tilt.toFixed(2)}`);
  // pitch the controller back 30° (around player's left-right axis) — steering should barely change
  g = rot(wheelAxis, -15, g); // back to level
  const lr = [ -wheelAxis[1], wheelAxis[0], wheelAxis[2] ]; // some other axis
  // compute a left-right axis: perpendicular to wheelAxis and to g0
  const cr = (a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const leftRight = cr(wheelAxis, g0);
  g = rot(leftRight, 30, g);
  for (let i = 0; i < rateHz/2; i++) send([0,0,0]);
  ok(Math.abs(pad.tilt) < 0.1, `${name}: pitched back 30° -> ${pad.tilt.toFixed(2)}`);
  // gyro-fast response: quick 20° flick, check before accel settles (fusion) - after 50ms
  g = rot(leftRight, -30, g);
  for (let i = 0; i < rateHz/2; i++) send([0,0,0]);
  return { pad, dev, send, setG: (x) => { g = x; } };
}

// Joy-Con R sideways: player looks at face; say face normal is sensor z, wheel axis = z.
// g0 'up' reading along sensor -x (whatever) for joycon.
let r = await scenario('JoyCon R', 0x057e, 0x2007, (g, w, b) => [0x30, nin(g, w, b)], [-1, 0, 0], [0, 0, 1], 66);
ok(r.dev.sent.some(([, d]) => d[9] === 0x40) && r.dev.sent.some(([, d]) => d[9] === 0x03 && d[10] === 0x30), 'JoyCon: IMU + 0x30 mode sent');
r.send([0,0,0], { r: 0x02 | 0x10 }); // X + SR
ok(r.pad.drive.go === 1 && r.pad.drive.drift && r.pad.buttons[0].pressed, 'JoyCon R: X=go, SR=drift, menu confirm');
r.send([0,0,0], { r: 0x08 | 0x20 }); // A + SL
ok(r.pad.drive.brake === 1 && r.pad.drive.use && !r.pad.drive.go, 'JoyCon R: A=brake, SL=power-up');

GYRO_SIGN = -1; GYRO_TRUE = 1.3;
r = await scenario('JoyCon L (flipped gyro, scale 1.3)', 0x057e, 0x2006, (g, w, b) => [0x30, nin(g, w, b)], [0.3, -0.95, 0], [0, 0, -1], 66);
ok(Math.abs(r.pad.gyroStep / (0.07*Math.PI/180) - 1/1.3) < 0.15, `gyro scale learned ${(r.pad.gyroStep/(0.07*Math.PI/180)).toFixed(2)} (want 0.77)`);
r.send([0,0,0], { l: 0x01 }); ok(r.pad.drive.go === 1, 'JoyCon L: Down=go');
GYRO_SIGN = 1; GYRO_TRUE = 1;
// Pro controller held normally, tilted back 40°: face toward player-ish
r = await scenario('Pro (tilted back)', 0x057e, 0x2009, (g, w, b) => [0x30, nin(g, w, b)], [0, 0.64, 0.77], [0, 0.77, -0.64], 66);
r.send([0,0,0], { r: 0x08, l: 0x80 }); ok(r.pad.drive.go && r.pad.drive.drift, 'Pro: A=go, ZL=drift');
r = await scenario('DS4 USB', 0x054c, 0x09cc, (g, w, b) => sony('ds4', false, g, w, b), [0, 1, 0], [0, 0, 1], 250);
r.send([0,0,0], { b0: 0x08 | 0x20, b1: 0x01 }); ok(r.pad.drive.go && r.pad.drive.use, 'DS4: Cross=go, L1=power-up');
r.send([0,0,0], { b0: 0x06 }); ok(r.pad.buttons[14].pressed && !r.pad.buttons[15].pressed, 'DS4: hat left');
ok(r.dev.sent.some((x) => x[0] === 'feat'), 'DS4: feature report read');
r = await scenario('DualSense BT', 0x054c, 0x0ce6, (g, w, b) => sony('dualsense', true, g, w, b), [0, 0.9, 0.44], [0, 0.44, -0.9], 250);
r.send([0,0,0], { b0: 0x08 | 0x10, b1: 0x08 }); ok(r.pad.drive.brake && r.pad.drive.drift, 'DualSense: Square=brake, R2=drift');

// recentre
r.setG(rot([0, 0.44, -0.9], 8, [0, 0.9, 0.44])); for (let i = 0; i < 125; i++) r.send([0,0,0]);
const before = r.pad.degrees; M.recentre(); for (let i = 0; i < 5; i++) r.send([0,0,0]);
ok(Math.abs(before) > 6 && Math.abs(r.pad.degrees) < 0.5, `recentre: ${before.toFixed(1)}° -> ${r.pad.degrees.toFixed(1)}°`);

ok(M.sameAsMotion({ id: 'Joy-Con L+R (Vendor: 057e Product: 200e)' }), 'Chrome joined Joy-Con pad hidden');
ok(!M.sameAsMotion({ id: 'Xbox (Vendor: 045e Product: 0b13)' }), 'Xbox pad kept');
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);

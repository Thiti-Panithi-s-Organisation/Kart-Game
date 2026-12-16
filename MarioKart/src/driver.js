// The drivers in 3D: body, eyes, hat, floating hands and feet, and how each one moves.
//
// buildFigure(look) makes the driver that sits in a kart (racer.js uses it). buildCharacter(look, id)
// stands one on its own for the picker screen. Which moves a driver uses, and what they say, is data
// in roster.js; the moves themselves are here, as small functions of time that set a pose.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { colorHex, readLook } from './character.js';
import { characterById, CUSTOM_ID } from './roster.js';

const plastic = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.05, ...more });
const INK = 0x1a1626;

function add(parent, geo, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, color?.isMaterial ? color : plastic(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}
const ball = (r, w = 20, h = 16) => new THREE.SphereGeometry(r, w, h);
const dome = (r) => new THREE.SphereGeometry(r, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2);

// --- Bodies. top: where a hat sits; eyes: [height, forward]; hat: head width at the top. ---
// Heights are from the driver's seat point, as they were in racer.js.
const BODIES = {
  blob: { top: 1.96, eyes: [1.5, 0.2], hat: 0.5, make: () => [ball(0.55), [1, 1.2, 1], 1.3] },
  bean: { top: 2.05, eyes: [1.6, 0.12], hat: 0.42, make: () => [new THREE.CapsuleGeometry(0.42, 0.55, 8, 20), [1, 1, 1], 1.35] },
  cube: { top: 1.7, eyes: [1.3, 0.18], hat: 0.52, make: () => [new RoundedBoxGeometry(1, 1, 0.9, 4, 0.22), [1, 1, 1], 1.2] },
  round: { top: 1.77, eyes: [1.35, 0.3], hat: 0.55, make: () => [ball(0.62), [1.12, 0.92, 1], 1.2] },
};

// --- Eyes. Each adds to the eye group, which sits on the front of the face. ---
function addEye(parent, r, x = 0, y = 0) {
  add(parent, ball(r), 0xffffff, x, y, 0);
  add(parent, ball(r * 0.46), INK, x, y, r * 0.83);
  add(parent, ball(r * 0.17), 0xffffff, x + r * 0.17, y + r * 0.2, r * 1.25);
}
const PAIR = [-0.19, 0.19];

const EYES = {
  one: (eye) => addEye(eye, 0.24),
  two: (eye) => { for (const x of PAIR) addEye(eye, 0.15, x); },
  three: (eye) => { for (const [x, y] of [[-0.25, -0.02], [0, 0.07], [0.25, -0.02]]) addEye(eye, 0.12, x, y); },
  visor(eye) {
    const geo = new THREE.CapsuleGeometry(0.13, 0.5, 6, 16);
    geo.rotateZ(Math.PI / 2);
    const visor = add(eye, geo, new THREE.MeshStandardMaterial({ color: INK, roughness: 0.1, metalness: 0.6 }));
    visor.scale.z = 0.6;
    add(eye, new THREE.BoxGeometry(0.5, 0.03, 0.02),
      new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x00e5ff, emissiveIntensity: 1.5 }), 0, 0.02, 0.08);
  },
  // Heavy lids, in the skin colour, over the top half of each eye.
  sleepy(eye, skin) {
    for (const x of PAIR) {
      addEye(eye, 0.15, x);
      const lid = add(eye, new THREE.SphereGeometry(0.165, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), plastic(skin), x, 0, 0.01);
      lid.rotation.x = 0.55; // tipped forward: the lid comes down over the front
    }
  },
  // Two eyes under heavy brows that slope down to the middle.
  grumpy(eye) {
    for (const side of [-1, 1]) {
      addEye(eye, 0.14, side * 0.19);
      const brow = add(eye, new THREE.BoxGeometry(0.26, 0.07, 0.08), INK, side * 0.19, 0.15, 0.1);
      brow.rotation.z = side * 0.35;
    }
  },
  // Two eyes in round glasses.
  specs(eye) {
    const frame = new THREE.MeshStandardMaterial({ color: 0xd4a017, roughness: 0.25, metalness: 0.8 });
    for (const x of PAIR) {
      addEye(eye, 0.12, x);
      add(eye, new THREE.TorusGeometry(0.16, 0.025, 8, 24), frame, x, 0, 0.12);
    }
    add(eye, new THREE.CylinderGeometry(0.018, 0.018, 0.08), frame, 0, 0.02, 0.12).rotation.z = Math.PI / 2;
  },
};

// --- Hats sit on the top of the head. r: how wide the head is there; head: { w, down } is the
// half width of the head and how far its middle is below the hat. Moving bits go in hat.userData.
const HATS = {
  antenna(hat, r, color, skin) {
    add(hat, new THREE.CylinderGeometry(0.03, 0.03, 0.5), skin.clone().multiplyScalar(0.75), 0, 0.14, 0);
    hat.userData.bob = add(hat, ball(0.13), color, 0, 0.44, 0);
  },
  cap(hat, r, color) {
    add(hat, dome(r), color, 0, -0.3, 0).scale.y = 0.8;
    add(hat, new THREE.CylinderGeometry(r * 0.6, r * 0.6, 0.05, 20), color, 0, -0.28, r * 0.85).scale.z = 0.8;
    add(hat, ball(0.06), 0xfff6e6, 0, 0.1, 0);
  },
  beanie(hat, r, color) {
    add(hat, dome(r * 1.03), color, 0, -0.32, 0);
    const band = add(hat, new THREE.TorusGeometry(r * 1.02, 0.07, 8, 28), 0xfff6e6, 0, -0.3, 0);
    band.rotation.x = Math.PI / 2;
    add(hat, ball(0.15), 0xfff6e6, 0, r * 1.03 - 0.22, 0);
  },
  crown(hat, r, color) {
    const gold = { roughness: 0.25, metalness: 0.7, side: THREE.DoubleSide };
    add(hat, new THREE.CylinderGeometry(r * 0.62, r * 0.55, 0.22, 20, 1, true), plastic(color, gold), 0, 0.02, 0);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      add(hat, new THREE.ConeGeometry(0.075, 0.2, 8), plastic(color, gold), Math.sin(a) * r * 0.6, 0.22, Math.cos(a) * r * 0.6);
      add(hat, ball(0.04), 0xff3d4a, Math.sin(a) * r * 0.63, 0.02, Math.cos(a) * r * 0.63);
    }
  },
  horns(hat, r, color) {
    for (const side of [-1, 1]) {
      add(hat, new THREE.ConeGeometry(0.1, 0.42, 12), color, side * r * 0.55, 0.05, 0).rotation.z = -side * 0.45;
    }
  },
  // A little cap with a propeller that spins (faster when the driver is happy or going fast).
  propeller(hat, r, color) {
    add(hat, dome(r * 0.75), 0xff3d4a, 0, -0.12, 0).scale.y = 0.7;
    add(hat, new THREE.CylinderGeometry(0.025, 0.025, 0.22), 0xfff6e6, 0, 0.08, 0);
    const spin = new THREE.Group();
    spin.position.y = 0.2;
    for (const side of [-1, 1]) {
      const blade = add(spin, new THREE.BoxGeometry(0.42, 0.02, 0.11), color, side * 0.22, 0, 0);
      blade.rotation.x = side * 0.3;
    }
    add(spin, ball(0.05), color);
    hat.add(spin);
    hat.userData.spin = spin;
  },
  // A band over the top and a cup on each side of the head.
  headphones(hat, r, color, skin, head) {
    const band = add(hat, new THREE.TorusGeometry(head.w * 1.02, 0.045, 8, 32, Math.PI), INK, 0, -head.down, 0);
    band.scale.y = (head.down + 0.06) / head.w;
    for (const side of [-1, 1]) {
      const cup = add(hat, new THREE.CylinderGeometry(0.17, 0.17, 0.14, 20), color, side * (head.w + 0.03), -head.down, 0);
      cup.rotation.z = Math.PI / 2;
      add(hat, new THREE.CylinderGeometry(0.11, 0.11, 0.02, 16), 0xfff6e6, side * (head.w + 0.11), -head.down, 0).rotation.z = Math.PI / 2;
    }
  },
  // A big bow, worn a little to one side.
  bow(hat, r, color) {
    const bow = new THREE.Group();
    bow.position.set(r * 0.35, -0.04, 0.05);
    bow.rotation.z = -0.35;
    for (const side of [-1, 1]) {
      const geo = new THREE.ConeGeometry(0.17, 0.34, 12);
      geo.rotateZ(side * Math.PI / 2);
      add(bow, geo, color, side * 0.17, 0, 0).scale.z = 0.55;
    }
    add(bow, ball(0.08), color).scale.z = 0.7;
    hat.add(bow);
    hat.userData.bob = bow;
  },
  // A green shoot with two leaves, which sways.
  sprout(hat, r, color) {
    const stem = new THREE.Group();
    stem.position.y = -0.05;
    add(stem, new THREE.CylinderGeometry(0.025, 0.035, 0.36), 0x5a9e3a, 0, 0.16, 0);
    for (const side of [-1, 1]) {
      const leaf = add(stem, ball(0.13, 14, 10), color, side * 0.13, 0.34, 0);
      leaf.scale.set(1, 0.45, 0.6);
      leaf.rotation.z = side * 0.5;
    }
    hat.add(stem);
    hat.userData.sway = stem;
  },
  none() {},
};

// The look made into a figure. Its parts, from the outside in:
//   root: the driver's seat point (in a kart) or a spot on the floor (standing); jumps move it
//   torso: turns and leans about the middle of the body; carries the hands
//   squash: squashes and stretches from the bottom of the body; carries the eyes and hat
//   feet: stay with root, so they stay on the floor when the body leans
export function buildFigure(look, { standing = false } = {}) {
  look = readLook(look, '');
  const shape = BODIES[look.body] || BODIES.blob;
  const skin = new THREE.Color(colorHex(look.skin) ?? 0xb79ced);
  const accent = colorHex(look.hatColor) ?? 0xffc93c;
  const [geo, scale, height] = shape.make();
  geo.computeBoundingBox();
  const box = geo.boundingBox;
  const bottom = height + box.min.y * scale[1];
  const middle = height + (box.min.y + box.max.y) / 2 * scale[1];
  const w = box.max.x * scale[0];

  const root = new THREE.Group();
  const torso = new THREE.Group();
  torso.position.set(0, middle, -0.25);
  root.add(torso);
  const squash = new THREE.Group();
  squash.position.y = bottom - middle;
  torso.add(squash);

  const body = add(squash, geo, plastic(skin), 0, height - bottom, 0);
  body.scale.set(...scale);
  const eye = new THREE.Group();
  eye.position.set(0, shape.eyes[0] - bottom, shape.eyes[1] + 0.25);
  squash.add(eye);
  (EYES[look.eyes] || EYES.one)(eye, skin);
  const hat = new THREE.Group();
  hat.position.set(0, shape.top - bottom, 0);
  squash.add(hat);
  (HATS[look.hat] || HATS.none)(hat, shape.hat, accent, skin, { w: w * 0.98, down: shape.top - middle });

  // Mitten hands, a shade darker than the skin, and shoes in the hat colour.
  const handMat = plastic(skin.clone().multiplyScalar(0.82));
  const hands = [-1, 1].map((side) => {
    const h = add(torso, ball(0.15, 14, 12), handMat);
    h.scale.set(1, 0.9, 1.1);
    h.userData.side = side;
    return h;
  });
  const shoeMat = plastic(accent);
  const feet = [-1, 1].map((side) => {
    const f = add(root, ball(0.17, 14, 10), shoeMat);
    f.scale.set(0.9, 0.55, 1.35);
    f.userData.side = side;
    f.visible = standing; // in a kart the feet are down in the footwell
    return f;
  });

  // Where the hands and feet rest, in the torso's and root's space.
  const rest = standing
    ? { hands: [-1, 1].map((s) => new THREE.Vector3(s * (w + 0.14), -0.12, 0.05)),
      feet: [-1, 1].map((s) => new THREE.Vector3(s * 0.26, bottom - 0.2, -0.2)) }
    // On the steering wheel, which is just in front of the face.
    : { hands: [-1, 1].map((s) => new THREE.Vector3(s * 0.22, 1.4 - middle, 0.72)),
      feet: [-1, 1].map((s) => new THREE.Vector3(s * 0.26, bottom - 0.2, 0.4)) };

  return {
    root, torso, squash, body, eye, hat, hands, feet, rest, standing,
    size: { bottom, middle, w, top: shape.top },
    // Standing, the soles touch y = 0 when root sits there.
    floor: bottom - 0.2 - 0.17 * 0.55,
  };
}

// --- Poses. A move sets fields on a fresh pose; applyPose puts it on the figure. ---
const newPose = () => ({
  y: 0, rx: 0, ry: 0, rz: 0, // the whole body: lift, lean forward, turn, tip sideways
  sq: 1, // squash (< 1) or stretch (> 1), keeping the volume
  hands: [[0, 0, 0], [0, 0, 0]], feet: [[0, 0, 0], [0, 0, 0]], // offsets from rest; [left, right]
  look: [0, 0], // eyes: sideways, up
  lids: 1, // how open the eyes are
  prop: 1, // how fast a propeller spins
});

function applyPose(f, p, dt, time) {
  f.root.position.y = (f.standing ? -f.floor : 0) + p.y;
  f.torso.rotation.set(p.rx, p.ry, p.rz, 'YXZ');
  const side = 1 / Math.sqrt(p.sq);
  f.squash.scale.set(side, p.sq, side);
  f.hands.forEach((h, i) => h.position.copy(f.rest.hands[i]).add(new THREE.Vector3(...p.hands[i])));
  f.feet.forEach((h, i) => h.position.copy(f.rest.feet[i]).add(new THREE.Vector3(...p.feet[i])));
  const base = f.eye.userData.base ??= f.eye.position.clone();
  f.eye.position.set(base.x + p.look[0] * 0.06, base.y + p.look[1] * 0.05, base.z);
  // A blink every few seconds, on top of whatever the move asks of the eyes.
  const blink = (time % 3.7) < 0.12;
  f.eye.scale.y = Math.max(0.1, blink ? 0.12 : p.lids);
  const u = f.hat.userData;
  if (u.spin) u.spin.rotation.y += dt * 14 * p.prop;
  if (u.sway) u.sway.rotation.z = Math.sin(time * 2.3) * 0.15 - p.rz * 0.8;
  if (u.bob) {
    u.bob.userData.y ??= u.bob.position.y;
    u.bob.position.y = u.bob.userData.y + Math.sin(time * 6) * 0.02 * (1 + Math.abs(p.rz) * 4);
  }
}

const wave = (t, speed = 1) => Math.sin(t * speed);
const hop = (t, period, height) => Math.abs(Math.sin((t / period) * Math.PI)) * height;
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
// 0 -> 1 -> 0 over [a, b], smooth at both ends.
const bump = (t, a, b) => (t <= a || t >= b ? 0 : Math.sin(((t - a) / (b - a)) * Math.PI));

// Standing around (loops).
const IDLE = {
  bounce(t, p) {
    p.y = hop(t, 0.55, 0.12);
    p.sq = 1 + Math.cos((t / 0.55) * Math.PI * 2) * 0.06;
    p.hands[0][1] = p.hands[1][1] = wave(t, 11.4) * 0.06;
  },
  // Pip: looks round in jumps, wringing its hands.
  fidget(t, p) {
    const glance = Math.sin(Math.floor(t / 0.9) * 2.4);
    p.ry = glance * 0.45;
    p.look[0] = glance * 1.2;
    p.hands[0] = [0.2 + wave(t, 13) * 0.03, 0.08, 0.3];
    p.hands[1] = [-0.2 - wave(t, 13) * 0.03, 0.08, 0.3];
    p.y = (t % 2.7 < 0.25 ? hop(t % 2.7, 0.25, 0.1) : 0);
    p.rz = wave(t, 23) * 0.015;
  },
  // Brick: arms folded, tapping a foot.
  footTap(t, p) {
    p.hands[0] = [0.42, -0.12, 0.45];
    p.hands[1] = [-0.42, -0.06, 0.48];
    p.feet[1][1] = Math.max(0, wave(t, 9)) * 0.08;
    p.rz = wave(t, 1.3) * 0.03;
    p.rx = -0.05;
  },
  // Duchess: a stately sway, one hand at her hip and one holding a teacup to her chin.
  prim(t, p) {
    p.rz = wave(t, 1.2) * 0.04;
    p.ry = wave(t, 0.6) * 0.15;
    p.rx = -0.06;
    p.hands[0] = [-0.04, -0.05, -0.1];
    p.hands[1] = [-0.25, 0.4 + wave(t, 1.2) * 0.03, 0.4];
  },
  // Noodle: nodding off, then waking with a start.
  doze(t, p) {
    const c = t % 5;
    const nod = c < 4 ? ease(c / 4) : 1 - ease((c - 4) / 0.2);
    p.rx = 0.05 + nod * 0.3;
    p.sq = 1 + wave(t, 1.6) * 0.03;
    p.lids = c < 4.05 ? 0.15 : 0.6;
    p.hands[0][1] = p.hands[1][1] = -0.1;
  },
  // Sprocket: hovers a little off the floor, scanning.
  hover(t, p) {
    p.y = 0.15 + wave(t, 2.2) * 0.05;
    p.ry = Math.round(wave(t, 0.7) * 3) / 3 * 0.5; // turns in steps, like a machine
    p.look[0] = p.ry * 2;
    p.feet[0][1] = p.feet[1][1] = -0.02;
    p.hands[0][1] = p.hands[1][1] = wave(t, 2.2 - 0.5) * 0.04;
  },
  // Fizz: dancing to music only Fizz can hear.
  bop(t, p) {
    p.y = hop(t, 0.35, 0.08);
    p.rz = wave(t, 4.5) * 0.12;
    p.ry = wave(t, 2.25) * 0.2;
    p.hands[0] = [0, 0.25 + wave(t, 9) * 0.2, 0.1];
    p.hands[1] = [0, 0.25 - wave(t, 9) * 0.2, 0.1];
    p.feet[0][1] = Math.max(0, wave(t, 9)) * 0.06;
    p.feet[1][1] = Math.max(0, -wave(t, 9)) * 0.06;
  },
  // Nana: rocking on her heels, hands folded.
  rock(t, p) {
    p.rx = wave(t, 1.6) * 0.07;
    p.hands[0] = [0.3, -0.05, 0.38];
    p.hands[1] = [-0.3, -0.05, 0.38];
    p.look[0] = wave(t, 0.5) * 0.6;
  },
  // Momo: swaying like a plant in the wind.
  sway(t, p) {
    p.rz = wave(t, 1.1) * 0.08;
    p.ry = wave(t, 0.55) * 0.12;
    p.hands[0][1] = wave(t, 1.1) * 0.05;
    p.hands[1][1] = -wave(t, 1.1) * 0.05;
  },
};

// The moment a driver is picked (plays once). [length in seconds, move].
const SELECT = {
  jump: [1, (t, p) => {
    p.sq = 1 - bump(t, 0, 0.22) * 0.2 + bump(t, 0.22, 0.6) * 0.15 - bump(t, 0.7, 0.9) * 0.18;
    p.y = bump(t, 0.2, 0.72) * 0.9;
    const up = bump(t, 0.15, 0.85);
    p.hands[0] = [-0.1 * up, 0.8 * up, 0];
    p.hands[1] = [0.1 * up, 0.8 * up, 0];
  }],
  startle: [1.2, (t, p) => {
    p.y = bump(t, 0, 0.3) * 0.35;
    p.sq = 1 + bump(t, 0, 0.3) * 0.3;
    const cover = ease(t / 0.2);
    p.hands[0] = [0.15 * cover, 0.45 * cover, 0.35 * cover];
    p.hands[1] = [-0.15 * cover, 0.45 * cover, 0.35 * cover];
    p.rz = t > 0.3 ? wave(t, 60) * 0.03 * (1.2 - t) : 0;
    p.look[1] = 1;
  }],
  flex: [1.4, (t, p) => {
    const up = ease(t / 0.3) * (1 - ease((t - 1.1) / 0.3));
    p.hands[0] = [-0.15 * up, 0.55 * up, 0];
    p.hands[1] = [0.15 * up, 0.55 * up, 0];
    p.sq = 1 - (bump(t, 0.35, 0.6) + bump(t, 0.75, 1)) * 0.12;
    p.rx = -0.1 * up;
  }],
  curtsy: [1.5, (t, p) => {
    const dip = bump(t, 0.1, 1.3);
    p.sq = 1 - dip * 0.15;
    p.rx = dip * 0.3;
    p.hands[0] = [-0.15 * dip, -0.1 * dip, 0.1];
    p.hands[1] = [0.15 * dip, -0.1 * dip, 0.1];
  }],
  yawn: [1.8, (t, p) => {
    const s = bump(t, 0, 1.6);
    p.sq = 1 + s * 0.15;
    p.rx = -s * 0.15;
    p.hands[0] = [0.2 * s, 0.9 * s, -0.1 * s];
    p.hands[1] = [-0.2 * s, 0.9 * s, -0.1 * s];
    p.lids = 1 - s * 0.9;
  }],
  salute: [1.3, (t, p) => {
    const up = ease(t / 0.15) * (1 - ease((t - 1) / 0.25));
    p.hands[1] = [-0.3 * up, 0.7 * up, 0.25 * up];
    p.y = bump(t, 0, 0.2) * 0.12;
    p.sq = 1 + up * 0.04;
  }],
  spin: [1, (t, p) => {
    p.ry = ease(t / 0.8) * Math.PI * 2;
    p.y = bump(t, 0, 0.8) * 0.45;
    const out = bump(t, 0, 0.9);
    p.hands[0] = [-0.25 * out, 0.4 * out, 0];
    p.hands[1] = [0.25 * out, 0.4 * out, 0];
  }],
  thumbsUp: [1.3, (t, p) => {
    const up = ease(t / 0.2) * (1 - ease((t - 1) / 0.3));
    p.hands[1] = [-0.1 * up, 0.35 * up, 0.35 * up];
    p.rx = -0.12 * up;
    p.y = bump(t, 0, 0.25) * 0.15;
    p.lids = t > 0.3 && t < 0.7 ? 0.2 : 1; // a happy squint
  }],
  bow: [1.5, (t, p) => {
    const down = bump(t, 0.05, 1.4);
    p.rx = down * 0.55;
    p.hands[0] = [0.2 * down, 0, 0.25 * down];
    p.hands[1] = [-0.2 * down, 0, 0.25 * down];
  }],
};

// Winning (loops).
const VICTORY = {
  wobbleDance(t, p) {
    p.rz = wave(t, 6) * 0.25;
    p.sq = 1 + wave(t, 12) * 0.08;
    p.y = hop(t, 0.52, 0.2);
    p.hands[0] = [0, 0.5 + wave(t, 6) * 0.3, 0];
    p.hands[1] = [0, 0.5 - wave(t, 6) * 0.3, 0];
  },
  // Pip cannot believe it: hands on head, turning round and round.
  disbeliefSpin(t, p) {
    p.ry = t * 2.5;
    p.y = hop(t, 0.6, 0.15);
    p.hands[0] = [0.25, 0.7, -0.05];
    p.hands[1] = [-0.25, 0.7, -0.05];
    p.prop = 3;
    p.look[1] = 1;
  },
  stompFlex(t, p) {
    const beat = (t % 1) < 0.5 ? 0 : 1;
    const step = hop(t, 0.5, 1);
    p.feet[beat][1] = step * 0.15;
    p.sq = 1 - (1 - step) * 0.1;
    p.rz = (beat ? 1 : -1) * 0.08;
    p.hands[0] = [-0.15, 0.55, 0];
    p.hands[1] = [0.15, 0.55, 0];
  },
  royalWave(t, p) {
    p.ry = wave(t, 0.8) * 0.3;
    p.rx = -0.08;
    p.hands[0] = [-0.04, -0.05, -0.1];
    p.hands[1] = [-0.1 + wave(t, 7) * 0.12, 0.75, 0.1];
  },
  lazyWave(t, p) {
    const c = t % 4;
    const up = bump(c, 0, 2);
    p.hands[1] = [wave(t, 4) * 0.1 * up, 0.6 * up, 0];
    p.rx = c > 2 ? ease((c - 2) / 1.5) * 0.3 : 0;
    p.lids = c > 2.2 ? 0.1 : 0.5;
  },
  robotDance(t, p) {
    const beat = Math.floor(t / 0.35) % 4;
    p.ry = [0.5, 0, -0.5, 0][beat];
    p.rz = [0, 0.1, 0, -0.1][beat];
    p.hands[0] = [[0, 0.5, 0.2], [0, 0, 0.4], [0, 0.5, 0.2], [0, -0.1, 0]][beat];
    p.hands[1] = [[0, -0.1, 0], [0, 0.5, 0.2], [0, 0, 0.4], [0, 0.5, 0.2]][beat];
    p.y = 0.1 + (beat % 2) * 0.05;
  },
  backflip(t, p) {
    const c = t % 1.6;
    p.sq = 1 - bump(c, 0, 0.25) * 0.22 - bump(c, 1.05, 1.3) * 0.2;
    p.y = bump(c, 0.2, 1.1) * 1.3;
    p.rx = -ease((c - 0.25) / 0.8) * Math.PI * 2;
    const up = bump(c, 0.1, 1.2);
    p.hands[0] = [0, 0.6 * up, 0];
    p.hands[1] = [0, 0.6 * up, 0];
  },
  fistPump(t, p) {
    const pump = Math.max(0, wave(t, 8));
    p.hands[1] = [-0.1, 0.4 + pump * 0.35, 0.1];
    p.hands[0] = [0.05, 0.05, 0.1];
    p.y = pump * 0.1;
    p.rz = -0.08;
    p.lids = 0.9;
  },
  twirl(t, p) {
    p.ry = t * 3;
    p.y = 0.05 + wave(t, 3) * 0.05;
    p.hands[0] = [-0.3, 0.3, 0];
    p.hands[1] = [0.3, 0.3, 0];
    p.rz = 0.06;
  },
};

// --- In the kart. info: { steer -1..1, speed 0..1, boosting, drifting, fx, finished, airborne } ---
const STYLES = {
  happy: (t, p) => { p.y += Math.abs(wave(t, 8)) * 0.03; },
  tense: (t, p) => { p.rx += 0.18; p.sq *= 0.94; p.rz += wave(t, 40) * 0.01; p.look[1] = 0.5; },
  charge: (t, p) => { p.rx += 0.25; p.lids = 0.8; },
  upright: (t, p) => { p.rx -= 0.08; p.sq *= 1.03; },
  slouch: (t, p) => { p.rx -= 0.2; p.y -= 0.06; p.lids = 0.4; },
  rigid: (t, p) => { p.rz = Math.round(p.rz * 8) / 8; },
  bouncy: (t, p) => { p.y += Math.abs(wave(t, 10)) * 0.06; p.rz += wave(t, 5) * 0.05; },
  tuck: (t, p) => { p.rx += 0.3; p.sq *= 0.92; },
  calm: (t, p) => { p.rz += wave(t, 1.2) * 0.03; },
};

// The driver's moves, and what they are doing now.
function mover(f, moves) {
  let time = 0;
  let once = null; // { move, start, length } for a move that plays once
  let loop = moves.idle;
  const race = moves.race || { style: 'happy', lean: 1, bob: 1 };
  // In a kart: how long since each thing happened.
  const since = { boost: 9, hit: 9, land: 9 };
  let steer = 0;

  return {
    play(name) {
      if (name === 'select' && SELECT[moves.select]) {
        const [length, fn] = SELECT[moves.select];
        once = { at: time, length, fn };
      } else if (name === 'victory') { once = null; loop = moves.victory; }
      else if (name === 'idle') { once = null; loop = moves.idle; }
    },
    update(dt, info) {
      time += dt;
      const p = newPose();
      if (info) {
        // Racing: hands on the wheel, leaning into corners, reacting to what happens.
        for (const k in since) since[k] += dt;
        if (info.fx?.boosted || info.fx?.pad) since.boost = 0;
        if (info.fx?.wiped || info.fx?.bump || info.wrecked) since.hit = 0;
        if (info.fx?.landed) since.land = 0;
        steer += ((info.steer || 0) - steer) * (1 - Math.exp(-dt * 10));
        const turn = steer * (info.drifting ? 1.6 : 1);
        p.rz = -turn * 0.18 * race.lean;
        p.ry = turn * 0.12;
        p.y = wave(time, 15) * 0.015 * race.bob * (info.speed || 0);
        // Hands go round the wheel as it turns.
        const a = -turn * 0.6;
        for (const i of [0, 1]) {
          const from = i ? 0 : Math.PI;
          p.hands[i] = [0.22 * (Math.cos(from + a) - Math.cos(from)), 0.22 * Math.sin(from + a), 0];
        }
        (STYLES[race.style] || STYLES.happy)(time, p);
        p.prop = 1 + (info.speed || 0) * 3;
        if (since.land < 0.3) p.sq *= 1 - bump(since.land, 0, 0.3) * 0.2;
        if (since.boost < 0.8) { // a cheer: one hand up off the wheel
          const up = bump(since.boost, 0, 0.8);
          p.hands[1] = [0.1 * up, 0.75 * up, -0.5 * up];
          p.rx -= 0.15 * up;
          p.lids = Math.min(p.lids, 0.5);
        }
        if (since.hit < 1) { // dizzy: head shake
          p.ry += Math.sin(since.hit * 30) * 0.3 * (1 - since.hit);
          p.lids = 0.3;
        }
        if (info.finished) { // a wave from the kart
          p.hands[0] = [0.05, 0.7, -0.6];
          p.hands[0][0] += wave(time, 9) * 0.12;
          p.y += hop(time, 0.5, 0.06);
        }
      } else if (once && time - once.at < once.length) {
        once.fn(time - once.at, p);
      } else {
        once = null;
        (IDLE[loop] || VICTORY[loop] || IDLE.bounce)(time, p);
      }
      applyPose(f, p, dt, time);
    },
  };
}

// One driver standing on their own, for the picker screen: feet on y = 0, facing +z.
// id: the roster id (their moves); the look is the one given, so a custom driver works too.
// Returns { root, height, play('idle' | 'select' | 'victory'), update(dt) }.
export function buildCharacter(look, id = CUSTOM_ID) {
  const f = buildFigure(look, { standing: true });
  const m = mover(f, characterById(id).moves);
  m.update(0);
  return { root: f.root, height: f.size.top - f.floor, figure: f, play: m.play, update: (dt) => m.update(dt) };
}

// A seated driver for a kart. update(dt, info) each frame; see STYLES above for info.
export function buildSeated(look, id = CUSTOM_ID) {
  const f = buildFigure(look);
  const m = mover(f, characterById(id).moves);
  m.update(0, {});
  return { root: f.root, figure: f, eye: f.eye, update: m.update };
}

export { IDLE, SELECT, VICTORY, STYLES };

// The drivers in 3D: proper little cartoon characters with a head, a body, arms with elbows and
// mitten hands, legs with knees and shoes, a face (eyes, mouth, cheeks) and an outfit.
//
// buildCharacter(look, id) stands one on its own for the picker screen; buildSeated(look, id) sits
// one in a kart (racer.js). Which moves a driver uses, and what they say, is data in roster.js. The
// moves are here: small functions of time that set a pose (joint angles), which applyPose puts on
// the figure.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { colorHex, readLook } from './character.js';
import { characterById, CUSTOM_ID } from './roster.js';

const plastic = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.05, ...more });
const INK = 0x1a1626;
const CREAM = 0xfff6e6;

function add(parent, geo, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, color?.isMaterial ? color : plastic(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}
const ball = (r, w = 20, h = 16) => new THREE.SphereGeometry(r, w, h);
const dome = (r) => new THREE.SphereGeometry(r, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2);
const capsule = (r, len) => new THREE.CapsuleGeometry(r, len, 6, 14);

// --- Builds. Each body id gives a head and a torso of the same kind of shape: [geometry, scale].
const BUILDS = {
  blob: { head: () => [ball(0.46), [1, 1.06, 0.95]], torso: () => [ball(0.32), [1, 1.15, 0.85]] },
  bean: { head: () => [capsule(0.36, 0.28), [1, 1, 0.95]], torso: () => [capsule(0.25, 0.24), [1, 1, 0.9]] },
  cube: { head: () => [new RoundedBoxGeometry(0.9, 0.78, 0.78, 4, 0.2), [1, 1, 1]],
    torso: () => [new RoundedBoxGeometry(0.66, 0.52, 0.46, 4, 0.14), [1, 1, 1]] },
  round: { head: () => [ball(0.46), [1.16, 0.9, 1]], torso: () => [ball(0.36), [1.12, 0.95, 0.92]] },
};

// A shape's size once scaled: half width, half height, half depth, and its middle's height.
function measure(geo, scale) {
  geo.computeBoundingBox();
  const b = geo.boundingBox;
  return { w: b.max.x * scale[0], h: (b.max.y - b.min.y) / 2 * scale[1], d: b.max.z * scale[2], mid: (b.max.y + b.min.y) / 2 * scale[1] };
}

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


// --- Mouths. A face keeps its own mouth, and swaps to a grin or an "ooh" for big moments.
function arc(r, tube, from, length) {
  return new THREE.TorusGeometry(r, tube, 8, 20, length).rotateZ(from);
}
const MOUTHS = {
  smile: (m) => add(m, arc(0.11, 0.022, Math.PI * 1.15, Math.PI * 0.7), INK),
  frown: (m) => add(m, arc(0.1, 0.022, Math.PI * 0.18, Math.PI * 0.64), INK, 0, -0.1, 0),
  flat: (m) => add(m, capsule(0.02, 0.12).rotateZ(Math.PI / 2), INK, 0, -0.06, 0),
  grin(m) {
    const geo = new THREE.CircleGeometry(0.13, 20, Math.PI, Math.PI);
    add(m, geo, plastic(0x5a1f2e, { side: THREE.DoubleSide }), 0, -0.04, 0);
    add(m, new THREE.CircleGeometry(0.07, 16, Math.PI, Math.PI), plastic(0xff7a8a, { side: THREE.DoubleSide }), 0, -0.1, 0.004);
    add(m, new THREE.PlaneGeometry(0.2, 0.035), plastic(0xffffff, { side: THREE.DoubleSide }), 0, -0.055, 0.006);
  },
  ooh(m) {
    add(m, ball(0.06, 14, 10), 0x5a1f2e, 0, -0.07, -0.02).scale.set(0.9, 1.15, 0.4);
    add(m, new THREE.TorusGeometry(0.065, 0.018, 8, 18), INK, 0, -0.07, 0);
  },
  none() {},
};


// --- Outfits. Each dresses the torso (t: its size) and says what colour the sleeves and
// trousers are (null: bare skin). c: the outfit colour.
const metalMat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.75 });
const OUTFITS = {
  none: () => ({}),
  // A sports top with a big number disc and a white collar.
  jersey(g, t, c) {
    add(g, new THREE.CylinderGeometry(0.13, 0.13, 0.03, 24).rotateX(Math.PI / 2), CREAM, 0, t.mid + 0.02, t.d * 0.97);
    add(g, new THREE.CylinderGeometry(0.06, 0.06, 0.035, 12).rotateX(Math.PI / 2), c, 0, t.mid + 0.02, t.d * 0.99);
    add(g, new THREE.TorusGeometry(t.w * 0.55, 0.035, 8, 24).rotateX(Math.PI / 2), CREAM, 0, t.top - 0.04, 0);
    return { torso: c, sleeve: c, pants: INK };
  },
  // A puffy safety vest: fat rings round the middle and a high collar.
  puffer(g, t, c) {
    for (const [y, k] of [[0.3, 1.02], [0.55, 1.05], [0.8, 0.95]]) {
      add(g, new THREE.TorusGeometry(t.w * 0.86 * k, 0.08, 10, 28).rotateX(Math.PI / 2), c, 0, t.top * y, 0).scale.z = t.d / t.w;
    }
    add(g, new THREE.TorusGeometry(t.w * 0.5, 0.06, 8, 24).rotateX(Math.PI / 2), c, 0, t.top - 0.03, 0);
    return { torso: c, pants: 0x2f6bff };
  },
  // Dungarees: a bib and straps, two gold buttons, trousers to match.
  overalls(g, t, c) {
    add(g, new RoundedBoxGeometry(t.w * 1.15, t.top * 0.42, 0.06, 2, 0.03), c, 0, t.top * 0.52, t.d * 0.92);
    add(g, new THREE.SphereGeometry(t.w * 1.03, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), c, 0, t.top * 0.42, 0).scale.set(1, 0.7, t.d / t.w);
    for (const s of [-1, 1]) {
      const strap = add(g, new THREE.BoxGeometry(0.07, t.top * 0.62, 0.05), c, s * t.w * 0.42, t.top * 0.68, t.d * 0.55);
      strap.rotation.x = -0.35;
      add(g, ball(0.035, 10, 8), 0xffc93c, s * t.w * 0.42, t.top * 0.68, t.d * 0.98);
    }
    return { pants: c };
  },
  // A royal gown: a wide skirt from the waist and a frilly white collar.
  dress(g, t, c) {
    const skirt = add(g, new THREE.CylinderGeometry(t.w * 0.85, t.w * 1.55, 0.5, 28, 1, true), plastic(c, { side: THREE.DoubleSide }), 0, t.top * 0.1, 0);
    skirt.scale.z = 0.95;
    add(g, new THREE.TorusGeometry(t.w * 1.5, 0.04, 8, 28).rotateX(Math.PI / 2), 0xffc93c, 0, t.top * 0.1 - 0.25, 0);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      add(g, ball(0.07, 10, 8), CREAM, Math.sin(a) * t.w * 0.5, t.top - 0.02, Math.cos(a) * t.d * 0.55);
    }
    return { torso: c, sleeve: c };
  },
  // A long knitted scarf: round the neck, one end hanging down the front.
  scarf(g, t, c) {
    add(g, new THREE.TorusGeometry(t.w * 0.55, 0.075, 10, 24).rotateX(Math.PI / 2), c, 0, t.top - 0.02, 0);
    const tail = add(g, new RoundedBoxGeometry(0.15, 0.42, 0.06, 2, 0.025), c, t.w * 0.3, t.top - 0.25, t.d * 0.95);
    tail.rotation.z = 0.12;
    for (const y of [-0.08, 0.04]) add(g, new THREE.BoxGeometry(0.16, 0.035, 0.07), CREAM, t.w * 0.3 + y * 0.12, t.top - 0.25 + y - 0.1, t.d * 0.95);
    return { pants: 0x55506a };
  },
  // A metal body with a chest panel of lights.
  robot(g, t, c) {
    add(g, new RoundedBoxGeometry(t.w * 1.1, t.top * 0.45, 0.06, 2, 0.03), metalMat(0x8d8aa3), 0, t.mid + 0.03, t.d * 0.93);
    [0x3dff8a, 0xffd21f, 0xff3d4a].forEach((hex, i) => {
      add(g, ball(0.035, 10, 8), new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.2 }), (i - 1) * 0.1, t.mid + 0.07, t.d * 0.99);
    });
    add(g, new THREE.BoxGeometry(0.22, 0.03, 0.02), c, 0, t.mid - 0.04, t.d * 0.99);
    add(g, new THREE.CylinderGeometry(0.1, 0.13, 0.1, 16), metalMat(0x8d8aa3), 0, t.top, 0);
    return { torso: metalMat(0x55506a), sleeve: metalMat(0x8d8aa3), pants: metalMat(0x8d8aa3), hand: metalMat(0x55506a) };
  },
  // A hoodie: the hood down behind the neck, a front pocket and two drawstrings.
  hoodie(g, t, c) {
    const hood = add(g, new THREE.TorusGeometry(t.w * 0.6, 0.11, 10, 24, Math.PI).rotateX(-Math.PI / 2), c, 0, t.top - 0.02, 0);
    hood.rotation.x = -0.35; // round the back of the neck, lifted a little
    add(g, new RoundedBoxGeometry(t.w * 1.0, t.top * 0.26, 0.06, 2, 0.03), new THREE.Color(c).multiplyScalar(0.85), 0, t.top * 0.3, t.d * 0.93);
    for (const s of [-1, 1]) add(g, new THREE.CylinderGeometry(0.015, 0.015, 0.2), CREAM, s * 0.07, t.top - 0.16, t.d * 0.97);
    return { torso: c, sleeve: c, pants: INK };
  },
  // A buttoned cardigan and a string of pearls.
  cardigan(g, t, c) {
    for (let i = 0; i < 4; i++) add(g, ball(0.03, 10, 8), CREAM, 0, t.top * (0.25 + i * 0.17), t.d * 0.98);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      add(g, ball(0.03, 8, 6), 0xffffff, Math.sin(a) * t.w * 0.5, t.top - 0.05 - Math.max(0, Math.cos(a)) * 0.08, Math.cos(a) * t.d * 0.6);
    }
    return { torso: c, sleeve: c, pants: 0x55506a };
  },
  // A gardening apron with a pocket, over bare arms.
  apron(g, t, c) {
    add(g, new RoundedBoxGeometry(t.w * 1.1, t.top * 0.62 + 0.1, 0.05, 2, 0.025), c, 0, t.top * 0.36 - 0.05, t.d * 0.9);
    add(g, new RoundedBoxGeometry(t.w * 0.55, 0.13, 0.04, 2, 0.02), new THREE.Color(c).multiplyScalar(0.8), 0, t.top * 0.25, t.d * 1.03);
    add(g, new THREE.TorusGeometry(t.w * 0.5, 0.025, 6, 20).rotateX(Math.PI / 2), c, 0, t.top - 0.02, 0);
    return { pants: 0x7a4fd0 };
  },
};

// A jointed limb: joint (shoulder or hip) > upper part > mid (elbow or knee) > lower part > end.
function limb(parent, at, upper, lower, r, mats) {
  const joint = new THREE.Group();
  joint.position.copy(at);
  parent.add(joint);
  add(joint, capsule(r, upper), mats[0], 0, -upper / 2, 0);
  const mid = new THREE.Group();
  mid.position.y = -upper;
  joint.add(mid);
  add(mid, ball(r * 1.05, 12, 10), mats[0]); // a round elbow or knee, so the bend looks smooth
  add(mid, capsule(r * 0.95, lower), mats[1], 0, -lower / 2, 0);
  const end = new THREE.Group();
  end.position.y = -lower;
  mid.add(end);
  return { joint, mid, end };
}

const ARM = [0.24, 0.22]; // upper arm, forearm
const LEG = [0.2, 0.2]; // thigh, shin
const FOOT = 0.07; // from the ankle to the sole

// The look made into a figure. Its parts, from the outside in:
//   root: a spot on the floor (standing) or the seat point (in a kart)
//   hips: lifts and turns the whole driver (a jump, a spin, a backflip); carries the legs
//   torso: the body leaning and tipping over the hips; carries the arms and the neck
//   squash: squashes and stretches the body and its outfit from the bottom
//   neck: turns and tips the head, which carries the face and the hat
export function buildFigure(look, { standing = false } = {}) {
  look = readLook(look, '');
  const kind = BUILDS[look.body] || BUILDS.blob;
  const skin = new THREE.Color(colorHex(look.skin) ?? 0xb79ced);
  const accent = colorHex(look.hatColor) ?? 0xffc93c;
  const outfitHex = colorHex(look.outfitColor) ?? 0xff3d4a;
  const skinMat = plastic(skin);

  const root = new THREE.Group();
  const hips = new THREE.Group();
  root.add(hips);
  const torso = new THREE.Group();
  hips.add(torso);
  const squash = new THREE.Group();
  torso.add(squash);

  // The body, its bottom just below the hips.
  const [tGeo, tScale] = kind.torso();
  const tm = measure(tGeo, tScale);
  const sink = 0.06;
  const body = add(squash, tGeo, skinMat, 0, tm.h - tm.mid - sink, 0);
  body.scale.set(...tScale);
  const t = { w: tm.w, d: tm.d, top: tm.h * 2 - sink, mid: tm.h - sink };
  const dress = (OUTFITS[look.outfit] || OUTFITS.none)(squash, t, outfitHex) || {};
  const matOf = (v, fallback) => (v == null ? fallback : v.isMaterial ? v : plastic(v));
  body.material = matOf(dress.torso, skinMat);

  // The head on a short neck.
  const neck = new THREE.Group();
  neck.position.y = t.top - 0.04;
  torso.add(neck);
  const [hGeo, hScale] = kind.head();
  const hm = measure(hGeo, hScale);
  const headMid = hm.h - 0.02;
  const head = add(neck, hGeo, skinMat, 0, headMid - hm.mid, 0);
  head.scale.set(...hScale);
  // The front of the head at a height dy above its middle (it is roughly an ellipsoid).
  const front = look.body === 'cube' ? () => hm.d
    : (dy, dx = 0) => hm.d * Math.sqrt(Math.max(0, 1 - (dy / hm.h) ** 2 - (dx / hm.w) ** 2));
  const eyeY = headMid + hm.h * 0.12;
  const eye = new THREE.Group();
  eye.position.set(0, eyeY, front(hm.h * 0.12) - (look.eyes === 'visor' ? 0.03 : 0.1));
  neck.add(eye);
  (EYES[look.eyes] || EYES.one)(eye, skin);
  const mouthY = headMid - hm.h * 0.38;
  const mouth = new THREE.Group();
  mouth.position.set(0, mouthY, front(-hm.h * 0.38) - 0.005);
  neck.add(mouth);
  const mouths = {};
  for (const id of new Set([look.mouth, 'grin', 'ooh'])) {
    const g = new THREE.Group();
    (MOUTHS[id] || MOUTHS.smile)(g);
    g.visible = id === look.mouth;
    mouth.add(g);
    mouths[id] = g;
  }
  if (look.eyes !== 'visor' && look.outfit !== 'robot') { // rosy cheeks
    for (const s of [-1, 1]) {
      const x = s * hm.w * 0.55;
      const cheek = add(neck, ball(0.07, 12, 8), plastic(0xff7a8a, { transparent: true, opacity: 0.55 }), x, mouthY + 0.07, front(-hm.h * 0.25, x) - 0.03);
      cheek.scale.set(1, 0.6, 0.35);
      cheek.rotation.y = s * 0.5;
    }
  }
  const hat = new THREE.Group();
  hat.position.set(0, headMid + hm.h, 0);
  neck.add(hat);
  (HATS[look.hat] || HATS.none)(hat, hm.w * (look.body === 'bean' ? 1 : 0.9), accent, skin, { w: hm.w, down: hm.h });

  // Arms from the shoulders, legs from the hips.
  const sleeve = matOf(dress.sleeve, skinMat);
  const handMat = matOf(dress.hand, plastic(skin.clone().multiplyScalar(0.85)));
  const arms = [-1, 1].map((s) => {
    const a = limb(torso, new THREE.Vector3(s * (t.w * 0.92), t.top - 0.16, 0), ARM[0], ARM[1], 0.065, [sleeve, sleeve]);
    const hand = add(a.end, ball(0.1, 14, 12), handMat, 0, -0.05, 0);
    hand.scale.set(0.95, 1, 0.8);
    add(a.end, ball(0.045, 10, 8), handMat, -s * 0.07, -0.03, 0.05); // thumb
    return a;
  });
  const pants = matOf(dress.pants, skinMat);
  const shoeMat = plastic(accent);
  const legs = [-1, 1].map((s) => {
    const l = limb(hips, new THREE.Vector3(s * Math.min(0.17, t.w * 0.55), 0.04, 0), LEG[0], LEG[1], 0.075, [pants, skinMat]);
    const shoe = add(l.end, ball(0.13, 14, 10), shoeMat, 0, -FOOT + 0.04, 0.07);
    shoe.scale.set(0.8, 0.55, 1.35);
    return l;
  });

  const hipHeight = LEG[0] + LEG[1] + FOOT - 0.04 + 0.04;
  return {
    root, hips, torso, squash, neck, eye, hat, mouths, arms, legs, standing,
    shoulders: arms.map((a) => a.joint.position.clone()),
    // Where the hips sit: on the floor's legs standing, on the seat in a kart.
    seat: standing ? new THREE.Vector3(0, hipHeight, 0) : new THREE.Vector3(0, 0.98, -0.2),
    height: hipHeight + t.top + hm.h * 2,
    neckHeight: t.top - 0.04,
  };
}

// --- Poses. A move sets fields on a fresh pose; applyPose puts it on the figure.
// Arms: fwd swings forward (up to pi = straight up in front), out lifts sideways (pi = straight up),
// bend folds the elbow forward, twist turns the arm on itself. Legs: fwd kicks forward, bend folds
// the knee back. Arrays are [left, right].
const newPose = () => ({
  y: 0, rx: 0, ry: 0, rz: 0, // the whole driver: lift, flip forward, turn, tip sideways
  lean: 0, tip: 0, // the body over the hips: forward, sideways
  sq: 1, // squash (< 1) or stretch (> 1), keeping the volume
  head: [0, 0, 0], // nod, turn, tilt
  arms: [{ fwd: 0, out: 0.18, bend: 0.25, twist: 0 }, { fwd: 0, out: 0.18, bend: 0.25, twist: 0 }],
  legs: [{ fwd: 0, out: 0.03, bend: 0 }, { fwd: 0, out: 0.03, bend: 0 }],
  look: [0, 0], // eyes: sideways, up
  lids: 1, // how open the eyes are
  mouth: null, // null: their own; or 'grin', 'ooh'
  prop: 1, // how fast a propeller spins
});

function applyPose(f, p, dt, time) {
  f.hips.position.set(f.seat.x, f.seat.y + p.y, f.seat.z);
  f.hips.rotation.set(p.rx, p.ry, p.rz, 'YXZ');
  f.torso.rotation.set(p.lean, 0, p.tip);
  const side = 1 / Math.sqrt(p.sq);
  f.squash.scale.set(side, p.sq, side);
  f.neck.position.y = f.neckHeight * p.sq;
  f.neck.rotation.set(p.head[0], p.head[1], p.head[2], 'YXZ');
  f.arms.forEach((a, i) => {
    const s = i ? 1 : -1;
    const q = p.arms[i];
    a.joint.position.set(f.shoulders[i].x * side, f.shoulders[i].y * p.sq, f.shoulders[i].z);
    a.joint.rotation.set(-q.fwd, s * q.twist, s * q.out, 'XZY');
    a.mid.rotation.x = -q.bend;
  });
  f.legs.forEach((l, i) => {
    const s = i ? 1 : -1;
    const q = p.legs[i];
    l.joint.rotation.set(-q.fwd, 0, s * q.out, 'XZY');
    l.mid.rotation.x = q.bend;
    l.end.rotation.x = q.fwd - q.bend; // the shoe stays flat
  });
  const base = f.eye.userData.base ??= f.eye.position.clone();
  f.eye.position.set(base.x + p.look[0] * 0.05, base.y + p.look[1] * 0.04, base.z);
  const blink = (time % 3.7) < 0.12;
  f.eye.scale.y = Math.max(0.1, blink ? 0.12 : p.lids);
  const want = f.mouths[p.mouth] ? p.mouth : Object.keys(f.mouths)[0];
  for (const [id, g] of Object.entries(f.mouths)) g.visible = id === want;
  const u = f.hat.userData;
  if (u.spin) u.spin.rotation.y += dt * 14 * p.prop;
  if (u.sway) u.sway.rotation.z = Math.sin(time * 2.3) * 0.15 - (p.rz + p.tip) * 0.8;
  if (u.bob) {
    u.bob.userData.y ??= u.bob.position.y;
    u.bob.position.y = u.bob.userData.y + Math.sin(time * 6) * 0.02 * (1 + Math.abs(p.rz) * 4);
  }
}

// Points an arm at a spot (in the torso's space) with the elbow bent to just reach it.
function reach(f, i, target, q) {
  const s = i ? 1 : -1;
  const d = target.clone().sub(f.shoulders[i]);
  const len = Math.min(d.length(), ARM[0] + ARM[1] + 0.08 - 0.001);
  d.normalize();
  const [a, b] = [ARM[0], ARM[1] + 0.08];
  const bend = Math.PI - Math.acos(Math.min(1, Math.max(-1, (a * a + b * b - len * len) / (2 * a * b))));
  const lift = Math.acos(Math.min(1, Math.max(-1, (a * a + len * len - b * b) / (2 * a * len))));
  q.out = s * Math.asin(Math.max(-1, Math.min(1, d.x)));
  q.fwd = Math.atan2(d.z, -d.y) - lift;
  q.bend = bend;
  q.twist = 0;
}

const wave = (t, speed = 1) => Math.sin(t * speed);
const hop = (t, period, height) => Math.abs(Math.sin((t / period) * Math.PI)) * height;
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
// 0 -> 1 -> 0 over [a, b], smooth at both ends.
const bump = (t, a, b) => (t <= a || t >= b ? 0 : Math.sin(((t - a) / (b - a)) * Math.PI));
// Sets an arm or leg: arm(p, 1, { fwd: 1 }) changes only what is given.
const arm = (p, i, q) => Object.assign(p.arms[i], q);
const leg = (p, i, q) => Object.assign(p.legs[i], q);
const both = (p, q) => { arm(p, 0, q); arm(p, 1, q); };
// Bends the knees and lowers the hips to match, so the feet stay on the floor.
function crouch(p, k) {
  for (const i of [0, 1]) leg(p, i, { fwd: k, bend: k * 2 });
  p.y -= (1 - Math.cos(k)) * 0.2 * 2;
  p.lean += k * 0.3;
}

// Standing around (loops).
const IDLE = {
  bounce(t, p) {
    const k = hop(t + 0.275, 0.55, 1);
    crouch(p, (1 - k) * 0.25);
    p.y += k * 0.05;
    arm(p, 0, { fwd: wave(t, 11.4) * 0.3, out: 0.3 });
    arm(p, 1, { fwd: -wave(t, 11.4) * 0.3, out: 0.3 });
    p.head[2] = wave(t, 5.7) * 0.08;
  },
  // Pip: glancing round in jumps, wringing its hands at its chest.
  fidget(t, p) {
    const glance = Math.sin(Math.floor(t / 0.9) * 2.4);
    p.head[1] = glance * 0.5;
    p.look[0] = glance;
    both(p, { fwd: 1.1, out: -0.25, bend: 1.7 });
    p.arms[0].fwd += wave(t, 14) * 0.08;
    p.arms[1].fwd -= wave(t, 14) * 0.08;
    crouch(p, 0.12);
    p.tip = wave(t, 23) * 0.02;
    if (t % 2.7 < 0.3) p.y += hop(t % 2.7, 0.3, 0.12);
  },
  // Brick: arms folded, tapping a foot, glaring.
  footTap(t, p) {
    arm(p, 0, { fwd: 1.2, out: -0.55, bend: 1.9 });
    arm(p, 1, { fwd: 1.05, out: -0.5, bend: 1.95 });
    leg(p, 1, { fwd: 0.15 + Math.max(0, wave(t, 9)) * 0.2, bend: 0.1 });
    p.lean = -0.08;
    p.head[0] = 0.08;
    p.tip = wave(t, 1.3) * 0.03;
  },
  // Duchess: a stately sway, one hand on her hip and the other holding a teacup to her chin.
  prim(t, p) {
    p.rz = wave(t, 1.2) * 0.03;
    p.ry = wave(t, 0.6) * 0.15;
    p.lean = -0.08;
    p.head = [-0.12, 0, 0.1];
    arm(p, 0, { out: 0.7, fwd: -0.3, bend: 1.8 });
    arm(p, 1, { fwd: 1.2, out: 0.2, bend: 2.1 + wave(t, 1.2) * 0.1 });
    leg(p, 1, { fwd: 0.12, out: -0.08 });
  },
  // Noodle: nodding off, snoring, then waking with a start.
  doze(t, p) {
    const c = t % 5;
    const nod = c < 4 ? ease(c / 4) : 1 - ease((c - 4) / 0.2);
    p.head[0] = 0.1 + nod * 0.45;
    p.lean = nod * 0.12;
    p.sq = 1 + wave(t, 1.6) * 0.03;
    p.lids = c < 4.05 ? 0.12 : 0.6;
    p.mouth = c < 4 && wave(t, 1.6) > 0 ? 'ooh' : null;
    both(p, { out: 0.05, fwd: 0.1, bend: 0.1 });
    crouch(p, 0.08);
  },
  // Sprocket: hovering, turning in steps to scan the room, arms at right angles.
  hover(t, p) {
    p.y = 0.15 + wave(t, 2.2) * 0.05;
    p.head[1] = Math.round(wave(t, 0.7) * 3) / 3 * 0.6;
    p.look[0] = p.head[1] * 1.5;
    both(p, { out: 0.2, fwd: 0.2, bend: Math.PI / 2 });
    leg(p, 0, { fwd: 0.1 }); leg(p, 1, { fwd: 0.1 });
  },
  // Fizz: dancing to music only Fizz can hear.
  bop(t, p) {
    crouch(p, hop(t, 0.35, 0.3));
    p.tip = wave(t, 4.5) * 0.15;
    p.ry = wave(t, 2.25) * 0.2;
    p.head[0] = hop(t, 0.35, 0.2);
    arm(p, 0, { fwd: 1.4 + wave(t, 9) * 0.9, out: 0.3, bend: 1.3 });
    arm(p, 1, { fwd: 1.4 - wave(t, 9) * 0.9, out: 0.3, bend: 1.3 });
    p.mouth = 'grin';
  },
  // Nana: rocking on her heels, hands folded, looking about.
  rock(t, p) {
    p.rx = wave(t, 1.6) * 0.05;
    both(p, { fwd: 0.65, out: -0.3, bend: 1.4 });
    p.head[1] = wave(t, 0.5) * 0.4;
    p.look[0] = wave(t, 0.5) * 0.5;
  },
  // Momo: swaying like a plant in the wind, palms up.
  sway(t, p) {
    p.rz = wave(t, 1.1) * 0.06;
    p.tip = wave(t, 1.1) * 0.05;
    p.head[2] = -wave(t, 1.1) * 0.12;
    arm(p, 0, { out: 0.45 + wave(t, 1.1) * 0.1, bend: 0.6, fwd: 0.3 });
    arm(p, 1, { out: 0.45 - wave(t, 1.1) * 0.1, bend: 0.6, fwd: 0.3 });
  },
};

// The moment a driver is picked (plays once). [length in seconds, move].
const SELECT = {
  jump: [1.1, (t, p) => {
    crouch(p, bump(t, 0, 0.25) * 0.6 + bump(t, 0.75, 1.0) * 0.6);
    p.y += bump(t, 0.22, 0.78) * 0.9;
    const up = bump(t, 0.15, 0.95);
    both(p, { out: 0.2 + up * 2.6, bend: 0.2 });
    p.legs[0].bend += bump(t, 0.3, 0.7) * 0.8;
    p.legs[1].bend += bump(t, 0.3, 0.7) * 0.8;
    p.mouth = 'grin';
  }],
  startle: [1.3, (t, p) => {
    p.y = bump(t, 0, 0.3) * 0.35;
    p.sq = 1 + bump(t, 0, 0.3) * 0.2;
    const cover = ease(t / 0.2) * (1 - ease((t - 1.1) / 0.2));
    both(p, { fwd: 1.9 * cover, out: -0.3 * cover, bend: 2.2 * cover });
    p.rz = t > 0.3 ? wave(t, 60) * 0.03 * (1.3 - t) : 0;
    p.look[1] = 1;
    p.mouth = 'ooh';
  }],
  flex: [1.5, (t, p) => {
    const up = ease(t / 0.3) * (1 - ease((t - 1.2) / 0.3));
    both(p, { out: 0.18 + up * 1.4, bend: 0.25 + up * 1.8, twist: up * 1.57 });
    p.sq = 1 - (bump(t, 0.35, 0.6) + bump(t, 0.75, 1)) * 0.1;
    crouch(p, up * 0.25);
    p.mouth = up > 0.5 ? 'grin' : null;
  }],
  curtsy: [1.6, (t, p) => {
    const dip = bump(t, 0.1, 1.4);
    leg(p, 0, { fwd: -0.5 * dip, bend: 0.9 * dip, out: 0.25 * dip });
    leg(p, 1, { fwd: 0.4 * dip, bend: 0.8 * dip });
    p.y = -0.12 * dip;
    p.lean = 0.25 * dip;
    p.head[0] = 0.2 * dip;
    both(p, { out: 0.18 + 0.6 * dip, fwd: 0.2 * dip, bend: 0.3 });
  }],
  yawn: [1.9, (t, p) => {
    const s = bump(t, 0, 1.7);
    p.sq = 1 + s * 0.12;
    p.lean = -s * 0.2;
    p.head[0] = -s * 0.35;
    both(p, { out: 0.2 + s * 2.5, bend: 0.3 + s * 0.6 });
    p.lids = 1 - s * 0.9;
    p.mouth = s > 0.3 ? 'ooh' : null;
  }],
  salute: [1.4, (t, p) => {
    const up = ease(t / 0.15) * (1 - ease((t - 1.1) / 0.25));
    arm(p, 1, { out: 0.2 + up * 1.2, fwd: up * 0.7, bend: 0.25 + up * 2.1 });
    both(p, {});
    p.y = bump(t, 0, 0.2) * 0.1;
    p.lean = -0.05 * up;
    p.head[0] = -0.08 * up;
  }],
  spin: [1.1, (t, p) => {
    p.ry = ease(t / 0.85) * Math.PI * 2;
    p.y = bump(t, 0, 0.85) * 0.45;
    const out = bump(t, 0, 1);
    both(p, { out: 0.2 + out * 1.3, bend: 0.2 });
    leg(p, 1, { fwd: 0.6 * out, bend: 1.2 * out });
    p.mouth = 'grin';
  }],
  thumbsUp: [1.4, (t, p) => {
    const up = ease(t / 0.2) * (1 - ease((t - 1.1) / 0.3));
    arm(p, 1, { fwd: 1.3 * up, out: 0.2, bend: 1.2 * up, twist: -0.6 * up });
    arm(p, 0, { out: 0.6 * up, fwd: -0.2, bend: 1.7 * up });
    p.lean = -0.1 * up;
    p.y = bump(t, 0, 0.25) * 0.12;
    p.lids = t > 0.3 && t < 0.8 ? 0.2 : 1; // a happy squint
    p.mouth = 'grin';
  }],
  bow: [1.6, (t, p) => {
    const down = bump(t, 0.05, 1.45);
    p.lean = down * 0.7;
    p.head[0] = down * 0.2;
    arm(p, 1, { fwd: 0.5 * down, out: -0.4 * down, bend: 1.5 * down });
    arm(p, 0, { fwd: -0.6 * down, out: 0.1, bend: 1.2 * down });
  }],
};

// Winning (loops).
const VICTORY = {
  wobbleDance(t, p) {
    p.tip = wave(t, 6) * 0.22;
    p.rz = wave(t, 6) * 0.08;
    crouch(p, hop(t, 0.52, 0.3));
    p.y += hop(t, 0.52, 0.12);
    arm(p, 0, { out: 2.2 + wave(t, 6) * 0.5, bend: 0.4 });
    arm(p, 1, { out: 2.2 - wave(t, 6) * 0.5, bend: 0.4 });
    p.head[2] = -wave(t, 6) * 0.15;
    p.mouth = 'grin';
  },
  // Pip cannot believe it: hands on its head, turning round and round.
  disbeliefSpin(t, p) {
    p.ry = t * 2.5;
    p.y = hop(t, 0.6, 0.15);
    both(p, { out: 2.0, bend: 2.0, fwd: 0.3 });
    p.prop = 3;
    p.look[1] = 1;
    p.mouth = 'ooh';
  },
  stompFlex(t, p) {
    const beat = (t % 1) < 0.5 ? 0 : 1;
    const step = hop(t, 0.5, 1);
    leg(p, beat, { fwd: step * 0.7, bend: step * 1.1 });
    p.sq = 1 - (1 - step) * 0.08;
    p.tip = (beat ? 1 : -1) * 0.08;
    both(p, { out: 1.55, bend: 1.9, twist: 1.57 });
    p.mouth = 'grin';
  },
  royalWave(t, p) {
    p.ry = wave(t, 0.8) * 0.3;
    p.lean = -0.08;
    p.head = [-0.1, 0, 0.08];
    arm(p, 0, { out: 0.7, fwd: -0.3, bend: 1.8 });
    arm(p, 1, { out: 2.4 + wave(t, 7) * 0.25, bend: 0.5, fwd: 0.2 });
  },
  lazyWave(t, p) {
    const c = t % 4;
    const up = bump(c, 0, 2);
    arm(p, 1, { out: 0.2 + up * 2.0 + wave(t, 4) * 0.2 * up, bend: 0.4 });
    p.head[0] = c > 2 ? ease((c - 2) / 1.5) * 0.4 : 0;
    p.lids = c > 2.2 ? 0.1 : 0.5;
    p.mouth = c < 2 ? null : 'ooh';
  },
  robotDance(t, p) {
    const beat = Math.floor(t / 0.35) % 4;
    p.ry = [0.5, 0, -0.5, 0][beat];
    p.tip = [0, 0.1, 0, -0.1][beat];
    const poses = [{ out: 1.57, bend: 1.57, twist: 1.57 }, { out: 0.2, fwd: 1.57, bend: 0 }, { out: 0.2, bend: Math.PI / 2 }];
    arm(p, 0, poses[beat % 3]);
    arm(p, 1, poses[(beat + 1) % 3]);
    p.y = 0.1 + (beat % 2) * 0.05;
    p.head[1] = -p.ry;
  },
  backflip(t, p) {
    const c = t % 1.7;
    crouch(p, bump(c, 0, 0.28) * 0.7 + bump(c, 1.15, 1.45) * 0.6);
    p.y += bump(c, 0.22, 1.18) * 1.3;
    p.rx = -ease((c - 0.28) / 0.85) * Math.PI * 2;
    const tuck = bump(c, 0.35, 1.1);
    for (const i of [0, 1]) leg(p, i, { fwd: p.legs[i].fwd + tuck * 1.6, bend: p.legs[i].bend + tuck * 2 });
    both(p, { out: 0.2 + bump(c, 0.1, 1.3) * 2.4, bend: 0.3 });
    p.mouth = 'grin';
  },
  fistPump(t, p) {
    const pump = Math.max(0, wave(t, 8));
    arm(p, 1, { out: 0.3 + pump * 0.4, fwd: 1.6 + pump * 1.1, bend: 1.6 - pump * 1.3 });
    arm(p, 0, { out: 0.7, fwd: -0.3, bend: 1.8 });
    p.y = pump * 0.08;
    p.tip = -0.06;
    p.mouth = 'grin';
  },
  twirl(t, p) {
    p.ry = t * 3;
    p.y = 0.05 + wave(t, 3) * 0.05;
    both(p, { out: 1.3, bend: 0.3 });
    leg(p, 0, { fwd: -0.5, bend: 1.0 });
    p.tip = 0.06;
    p.head[2] = 0.15;
  },
};

// --- In the kart. info: { steer -1..1, speed 0..1, boosting, drifting, fx, finished, wrecked } ---
const STYLES = {
  happy: (t, p) => { p.y += Math.abs(wave(t, 8)) * 0.02; },
  tense: (t, p) => { p.lean += 0.25; p.sq *= 0.95; p.tip += wave(t, 40) * 0.01; p.look[1] = 0.5; p.mouth = p.mouth || 'ooh'; },
  charge: (t, p) => { p.lean += 0.3; p.head[0] += 0.1; p.lids = 0.8; },
  upright: (t, p) => { p.lean -= 0.05; p.head[0] -= 0.12; },
  slouch: (t, p) => { p.lean -= 0.12; p.y -= 0.05; p.head[2] += 0.15; p.lids = 0.4; },
  rigid: (t, p) => { p.tip = Math.round(p.tip * 8) / 8; },
  bouncy: (t, p) => { p.y += Math.abs(wave(t, 10)) * 0.05; p.head[0] += Math.abs(wave(t, 10)) * 0.15; },
  tuck: (t, p) => { p.lean += 0.35; p.head[0] -= 0.2; },
  calm: (t, p) => { p.head[2] += wave(t, 1.2) * 0.06; },
};

// The steering wheel of the go-kart, in the driver's space: its middle, its radius, and the way
// its face tips back (a guess that suits the other vehicles' handlebars well enough).
const WHEEL = { at: new THREE.Vector3(0, 1.43, 0.47), r: 0.2, up: new THREE.Vector3(0, 0.5, 0.87) };

// The driver's moves, and what they are doing now.
function mover(f, moves) {
  let time = 0;
  let once = null; // { at, length, fn } for a move that plays once
  let loop = moves.idle;
  const race = moves.race || { style: 'happy', lean: 1, bob: 1 };
  const since = { boost: 9, hit: 9, land: 9 }; // in a kart: how long since each thing happened
  let steer = 0;
  const target = new THREE.Vector3();
  const torsoAt = f.seat.clone();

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
        // Racing: sitting, hands on the wheel, leaning into corners, reacting to what happens.
        for (const k in since) since[k] += dt;
        if (info.fx?.boosted || info.fx?.pad) since.boost = 0;
        if (info.fx?.wiped || info.fx?.bump || info.wrecked) since.hit = 0;
        if (info.fx?.landed) since.land = 0;
        steer += ((info.steer || 0) - steer) * (1 - Math.exp(-dt * 10));
        const turn = steer * (info.drifting ? 1.6 : 1);
        for (const i of [0, 1]) leg(p, i, { fwd: 1.45, bend: 1.3, out: 0.12 });
        p.lean = 0.15;
        p.tip = -turn * 0.16 * race.lean;
        p.head[2] = -turn * 0.1;
        p.head[1] = turn * 0.2;
        p.y = wave(time, 15) * 0.012 * race.bob * (info.speed || 0);
        (STYLES[race.style] || STYLES.happy)(time, p);
        p.prop = 1 + (info.speed || 0) * 3;
        if (since.land < 0.3) p.sq *= 1 - bump(since.land, 0, 0.3) * 0.15;
        // Both hands on the wheel, which turns with the steering.
        const a = -turn * 0.7;
        const side = new THREE.Vector3(1, 0, 0);
        for (const i of [0, 1]) {
          const from = i ? 0 : Math.PI;
          target.copy(WHEEL.at).addScaledVector(side, Math.cos(from + a) * WHEEL.r).addScaledVector(WHEEL.up, Math.sin(from + a) * WHEEL.r);
          // Into the torso's space: undo the seat and the lean (near enough for small angles).
          target.sub(torsoAt);
          target.applyAxisAngle(side, -p.lean);
          reach(f, i, target, p.arms[i]);
        }
        if (since.boost < 0.9) { // a cheer: one fist in the air
          const up = bump(since.boost, 0, 0.9);
          arm(p, 1, { out: p.arms[1].out * (1 - up) + up * 0.4, fwd: p.arms[1].fwd * (1 - up) + up * 2.8, bend: p.arms[1].bend * (1 - up) + up * 0.3 });
          p.lean -= 0.15 * up;
          p.lids = Math.min(p.lids, 0.5);
          p.mouth = 'grin';
        }
        if (since.hit < 1) { // dizzy: head shake
          p.head[1] += Math.sin(since.hit * 30) * 0.4 * (1 - since.hit);
          p.lids = 0.3;
          p.mouth = 'ooh';
        }
        if (info.finished) { // a wave from the kart
          arm(p, 0, { out: 2.4 + wave(time, 9) * 0.25, fwd: 0.2, bend: 0.4, twist: 0 });
          p.y += hop(time, 0.5, 0.05);
          p.mouth = 'grin';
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
  return { root: f.root, height: f.height, figure: f, play: m.play, update: (dt) => m.update(dt) };
}

// A seated driver for a kart. update(dt, info) each frame; see STYLES above for info.
export function buildSeated(look, id = CUSTOM_ID) {
  const f = buildFigure(look);
  const m = mover(f, characterById(id).moves);
  m.update(0, {});
  return { root: f.root, figure: f, eye: f.eye, update: m.update };
}

export { IDLE, SELECT, VICTORY, STYLES };

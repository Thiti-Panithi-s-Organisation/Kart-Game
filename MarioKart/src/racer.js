// The 3D models of our vehicles, their wheels, engines and gliders, and the driver. The front is +z.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { colorHex, defaultLook, readLook } from './character.js';
import { buildSeated, buildCharacter } from './driver.js';

// Glossy toy plastic. The old name stays so the parts below read the same.
const lambert = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.05, ...more });
const metal = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.25, metalness: 0.9 });

function add(parent, geo, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, lambert(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const ball = (r) => new THREE.SphereGeometry(r, 20, 16);

// The vehicle bodies are modelled in Blender (art/build_karts.py -> assets/karts.glb).
// Here, for each one: its wheels [x, z, radius, steers], where the driver sits (raised by dy,
// at z), where the engine goes, how far apart its two pipes are, and the Blender materials that
// take the main paint and the trim colour.
const VEHICLES = {
  kart: { wheels: [[-0.82, 0.95, 0.34, 1], [0.82, 0.95, 0.34, 1], [-0.88, -0.9, 0.4], [0.88, -0.9, 0.4]], seat: [-0.45, -0.3], engine: [0, 0.55, -1.3], pipes: 0.4, paint: 'kart_red', trim: 'kart_white' },
  moto: { wheels: [[0, 1.15, 0.5, 1], [0, -1.05, 0.5]], seat: [0.05, -0.35], engine: [0, 0.6, -0.55], pipes: 0.24, paint: 'moto_blue', trim: 'moto_yellow' },
  muscle: { wheels: [[-0.9, 1.05, 0.45, 1], [0.9, 1.05, 0.45, 1], [-0.92, -1.05, 0.48], [0.92, -1.05, 0.48]], seat: [-0.15, -0.2], engine: [0, 0.5, -1.65], pipes: 0.55, paint: 'muscle_orange', trim: 'muscle_stripe' },
  truck: { wheels: [[-1.15, 1.0, 0.75, 1], [1.15, 1.0, 0.75, 1], [-1.15, -1.0, 0.75], [1.15, -1.0, 0.75]], seat: [0.55, -0.2], engine: [0, 1.0, -1.5], pipes: 0.6, paint: 'truck_green', trim: 'shock' },
  racer: { wheels: [[-0.95, 1.2, 0.38, 1], [0.95, 1.2, 0.38, 1], [-0.98, -1.0, 0.46], [0.98, -1.0, 0.46]], seat: [-0.4, -0.25], engine: [0, 0.55, -1.35], pipes: 0.25, paint: 'race_red', trim: 'race_white' },
  buggy: { wheels: [[-0.95, 1.0, 0.55, 1], [0.95, 1.0, 0.55, 1], [-0.98, -0.95, 0.58], [0.98, -0.95, 0.58]], seat: [0.05, -0.2], engine: [0, 0.85, -1.15], pipes: 0.4, paint: 'buggy_yellow', trim: 'buggy_cage' },
};
const bodies = {};

// Call once before building any racer.
export async function loadKarts() {
  const gltf = await new GLTFLoader().loadAsync('assets/karts.glb');
  for (const node of gltf.scene.children) {
    node.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.userData.keep = true; // shared by every copy: never thrown away
    });
    bodies[node.name.replace('cart_', '')] = node;
  }
}

// --- Wheels: each kind has its own tyre and hub. size scales the vehicle's wheel radius.
const WHEEL_LOOKS = {
  standard: { size: 1, width: 0.22, hub: 0xffd21f, spokes: 0xff3d6e },
  slick: { size: 0.95, width: 0.3, hub: 0xffffff, ring: 0xff3d4a },
  offroad: { size: 1.1, width: 0.28, hub: 0x55506a, lugs: true },
  drift: { size: 1, width: 0.2, hub: 0xd9dde6, wall: 0xffffff },
};

function buildWheel(kind, radius) {
  const look = WHEEL_LOOKS[kind] || WHEEL_LOOKS.standard;
  const r = radius * look.size;
  const w2 = look.width;
  const spin = new THREE.Group();
  // A chunky tyre with rounded shoulders, turned on a lathe.
  const profile = [];
  for (let i = 0; i <= 12; i++) {
    const a = -Math.PI / 2 + (i / 12) * Math.PI;
    profile.push(new THREE.Vector2(r - 0.13 + Math.cos(a) * 0.13, Math.sin(a) * w2));
  }
  profile.unshift(new THREE.Vector2(r * 0.5, -w2));
  profile.push(new THREE.Vector2(r * 0.5, w2));
  const tyreGeo = new THREE.LatheGeometry(profile, 28);
  tyreGeo.rotateZ(Math.PI / 2);
  const tyre = add(spin, tyreGeo, 0x221d2e);
  tyre.material.roughness = 0.85;
  if (look.lugs) { // knobbly blocks all round, for grip in the dirt
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const lug = add(spin, box(w2 * 1.6, 0.07, 0.11), 0x221d2e, 0, Math.cos(a) * (r - 0.02), Math.sin(a) * (r - 0.02));
      lug.rotation.x = -a;
      lug.material = tyre.material;
    }
  }
  const hubGeo = new THREE.CylinderGeometry(r * 0.55, r * 0.5, w2 * 2 + 0.02, 16);
  hubGeo.rotateZ(Math.PI / 2);
  spin.add(new THREE.Mesh(hubGeo, metal(look.hub)));
  if (look.spokes) { // spokes, to see them turn
    add(spin, box(w2 * 2 + 0.06, r * 0.75, 0.1), look.spokes);
    add(spin, box(w2 * 2 + 0.06, 0.1, r * 0.75), look.spokes);
  }
  for (const side of [-1, 1]) {
    if (look.ring) { // a coloured rim stripe
      const ring = add(spin, new THREE.TorusGeometry(r * 0.42, 0.035, 8, 24), look.ring, side * (w2 + 0.02), 0, 0);
      ring.rotation.y = Math.PI / 2;
    }
    if (look.wall) { // a white wall on the tyre
      const wall = add(spin, new THREE.TorusGeometry(r * 0.72, 0.045, 8, 28), look.wall, side * (w2 + 0.005), 0, 0);
      wall.rotation.y = Math.PI / 2;
    }
  }
  add(spin, box(w2 * 2 + 0.08, 0.08, 0.08), 0x1a1626); // a dark nut in the middle, to see it turn
  return { spin, radius: r, tyre: tyre.material };
}

// --- Engines: what sits at the back, and where its boost flames come out.
// Each returns the points (in engine space) where flames come out, and their colours.
const PINK = [0xff3df0, 0xfff2b0];
const ENGINE_LOOKS = {
  standard(engine, half) {
    return { exits: [-half, half].map((x) => pipe(engine, x, 0.13)), colors: PINK };
  },
  v8(engine, half) {
    add(engine, box(0.6, 0.32, 0.45), 0xb3263a, 0, 0.15, 0.25).material.roughness = 0.3;
    for (const x of [-0.14, 0.14]) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.4, 12), metal(0xd9dde6));
      stack.position.set(x, 0.45, 0.25);
      engine.add(stack);
    }
    return { exits: [-half, half].map((x) => pipe(engine, x, 0.17)), colors: [0xff6a1a, 0xffe14d] };
  },
  turbo(engine, half) {
    for (const x of [-half, half]) {
      const snail = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.08, 10, 20), metal(0xc9c9d6));
      snail.position.set(x, 0.28, 0.15);
      snail.rotation.y = Math.PI / 2;
      engine.add(snail);
    }
    return { exits: [-half, half].map((x) => pipe(engine, x, 0.12)), colors: [0x3d8bff, 0xd8f4ff] };
  },
  electric(engine, half) {
    const cell = add(engine, box(0.7, 0.28, 0.35), 0x1a1626, 0, 0.12, 0.2);
    cell.material.roughness = 0.4;
    const exits = [-half, half].map((x) => {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.035, 8, 20),
        new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x00e5ff, emissiveIntensity: 2 }));
      coil.position.set(x, 0, 0);
      engine.add(coil);
      return new THREE.Vector3(x, 0, -0.05);
    });
    add(engine, box(0.72, 0.05, 0.37), 0x00e5ff, 0, 0.28, 0.2).material.emissive = new THREE.Color(0x00e5ff);
    return { exits, colors: [0x00e5ff, 0xe6fdff] };
  },
  rotary(engine) {
    add(engine, ball(0.3), 0x8a6fc9, 0, 0.1, 0.3).scale.set(1, 0.7, 1);
    return { exits: [pipe(engine, 0, 0.24)], colors: [0xb86bff, 0xfff2b0] };
  },
};

function pipe(engine, x, r) {
  const p = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.2, 0.5, 12, 1, true), metal(0xc9c9d6));
  p.rotation.x = Math.PI / 2;
  p.position.set(x, 0, 0);
  engine.add(p);
  return new THREE.Vector3(x, 0, -0.2);
}

function stalk(wings, color) {
  add(wings, new THREE.CylinderGeometry(0.06, 0.09, 1.4), color, 0, 0.7, 0);
}

// A left and right copy of a flat shape, hinged in the middle so it can flap.
function flaps(wings, shape, color, { height, tilt, back = 0 }, decorate) {
  const geo = new THREE.ShapeGeometry(shape, 16);
  geo.rotateX(Math.PI / 2);
  return [-1, 1].map((side) => {
    const leaf = new THREE.Group();
    leaf.position.set(0, height, back);
    leaf.rotation.x = tilt; // tipped up so the camera sees the whole wing
    const blade = new THREE.Mesh(geo, lambert(color, { side: THREE.DoubleSide }));
    blade.scale.x = side;
    blade.castShadow = true;
    leaf.add(blade);
    decorate?.(leaf, side);
    wings.add(leaf);
    return { leaf, side };
  });
}

// Each one returns the parts that flap.
const WING_SHAPES = {
  leaf(wings) {
    stalk(wings, 0x5f8f3e);
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(0.8, 1.3, 2.4, 1.3, 3.6, -0.3);
    shape.bezierCurveTo(2.4, -1.1, 0.9, -1.1, 0, 0);
    return flaps(wings, shape, 0x9ccc4f, { height: 1.35, tilt: -0.6 }, (leaf, side) => {
      add(leaf, box(3.3, 0.07, 0.09), 0xe6f2b3, 1.7 * side, 0, 0);
    });
  },
  moth(wings) {
    stalk(wings, 0x6b4f8f);
    const spot = (x, z, r) => (leaf, side) => {
      for (const [size, color] of [[r, 0xffe08a], [r * 0.5, 0x5b3f8c]]) {
        const s = add(leaf, ball(size), color, x * side, 0, z);
        s.scale.y = 0.25;
      }
    };
    const top = new THREE.Shape();
    top.moveTo(0, 0);
    top.bezierCurveTo(0.6, 1.9, 3.4, 2.2, 3.9, 1);
    top.bezierCurveTo(4, 0, 2, -0.5, 0, 0);
    const low = new THREE.Shape();
    low.moveTo(0, 0);
    low.bezierCurveTo(1.6, 0.1, 2.9, -0.5, 2.4, -1.4);
    low.bezierCurveTo(1.7, -2.1, 0.5, -1.3, 0, 0);
    return [
      ...flaps(wings, top, 0xc9a7f0, { height: 1.4, tilt: -0.7 }, spot(2.7, 0.9, 0.42)),
      ...flaps(wings, low, 0xe9b7d6, { height: 1.35, tilt: -0.7 }, spot(1.6, -0.9, 0.28)),
    ];
  },
  paper(wings) {
    stalk(wings, 0x9aa5b8);
    const plane = new THREE.Group();
    const part = (points, color) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, lambert(color, { side: THREE.DoubleSide }));
      m.castShadow = true;
      plane.add(m);
    };
    for (const s of [-1, 1]) {
      part([[0, 0, 2.2], [2.8 * s, 0.4, -1.4], [0.35 * s, 0.1, -1.4]], s < 0 ? 0xffffff : 0xe8eefc);
      part([[0, 0, 2.2], [0.35 * s, 0.1, -1.4], [0, -0.6, -1.4]], 0xb9c8ea);
    }
    plane.position.y = 1.6;
    plane.rotation.x = -0.4;
    wings.add(plane);
    return [];
  },
  delta(wings) {
    stalk(wings, 0x3a3550);
    const sail = new THREE.Shape();
    sail.moveTo(0, 1.6);
    sail.lineTo(3.4, -1.0);
    sail.quadraticCurveTo(1.6, -0.5, 0, -0.7);
    return flaps(wings, sail, 0xff8a1c, { height: 1.45, tilt: -0.45 }, (leaf, side) => {
      add(leaf, box(0.08, 0.06, 2.3), 0xfff6e6, 0.05 * side, 0.02, 0.45);
      add(leaf, box(2.2, 0.05, 0.12), 0x2f6bff, 1.3 * side, 0.02, 0.05).rotation.y = -0.62 * side;
    });
  },
  umbrella(wings) {
    add(wings, new THREE.CylinderGeometry(0.06, 0.06, 2.2), 0xfff6e6, 0, 1, 0);
    const colors = [0xff8a5c, 0xfff6e6];
    for (let i = 0; i < 8; i++) {
      const slice = new THREE.SphereGeometry(2.7, 6, 8, (i * Math.PI) / 4, Math.PI / 4, 0, Math.PI / 3);
      const m = new THREE.Mesh(slice, lambert(colors[i % 2], { side: THREE.DoubleSide }));
      m.castShadow = true;
      m.position.y = -0.5;
      wings.add(m);
    }
    add(wings, ball(0.14), 0xffc93c, 0, 2.3, 0);
    return [];
  },
};

// --- The driver: a body, a skin colour, eyes and something on top. Measured in the seat's space:
// where the top of the head is, where the eyes go [y, z], and how wide a hat should be.
// The vehicle's own paint swapped for the chosen colours. The bodies share their materials, so the
// repainted copies are kept here and shared too: one per material and colour, never thrown away.
const repainted = new Map();
function repaint(body, v, look) {
  const swaps = { [v.paint]: colorHex(look.paint), [v.trim]: colorHex(look.trim) };
  body.traverse((o) => {
    if (!o.isMesh) return;
    const hex = swaps[o.material.name];
    if (hex == null) return;
    const key = `${o.material.name}:${hex}`;
    if (!repainted.has(key)) {
      const m = o.material.clone();
      m.color.setHex(hex);
      repainted.set(key, m);
    }
    o.material = repainted.get(key);
  });
}

// choice: { vehicle, engine, wheels, glider } part ids
// look: the driver and paint from character.js (left out: the default look)
// char: who the driver is (roster.js), for how they move; 'custom' moves like Wobbles
export function buildRacer({ vehicle, engine: engineId, wheels: wheelId, glider }, look = defaultLook(''), char) {
  look = readLook(look, '');
  const v = VEHICLES[vehicle] || VEHICLES.kart;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Wheels first: bigger tyres lift the whole body.
  const wheels = [];
  let lift = 0;
  for (const [x, z, radius, front] of v.wheels) {
    const w = buildWheel(wheelId, radius);
    lift += (w.radius - radius) / v.wheels.length;
    const pivot = new THREE.Group();
    pivot.position.set(x, w.radius, z);
    pivot.add(w.spin);
    root.add(pivot);
    wheels.push({ pivot, spin: w.spin, front: Boolean(front), radius: w.radius, tyre: w.tyre });
  }
  body.position.y = lift;
  body.add(bodies[vehicle].clone()); // keeps its Blender placement

  // The driver, sat in the seat, and the kart's own paint.
  const [dy, dz] = v.seat;
  const figure = buildSeated(look, char);
  const driver = figure.root;
  driver.position.set(0, dy, dz + 0.25);
  body.add(driver);
  repaint(body, v, look);

  // The engine, and boost flames that glow: a hot core inside a coloured shell.
  const engine = new THREE.Group();
  engine.position.set(...v.engine);
  body.add(engine);
  const engineLook = (ENGINE_LOOKS[engineId] || ENGINE_LOOKS.standard)(engine, v.pipes);
  const flames = engineLook.exits.map((at) => {
    const f = new THREE.Group();
    f.position.copy(at);
    for (const [r, len, color, glow] of [[0.24, 1.5, engineLook.colors[0], 2.5], [0.12, 0.9, engineLook.colors[1], 5]]) {
      const geo = new THREE.ConeGeometry(r, len, 12);
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, 0, -len / 2);
      f.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(glow), transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })));
    }
    f.visible = false;
    engine.add(f);
    return f;
  });

  const bubble = new THREE.Mesh(ball(2), bubbleMaterial());
  bubble.position.y = 1.2 + lift;
  bubble.visible = false;
  root.add(bubble);

  const wings = new THREE.Group();
  wings.position.set(0, 1.4 + dy + lift, dz - 0.45);
  const leaves = (WING_SHAPES[glider] || WING_SHAPES.leaf)(wings);
  root.add(wings);

  return { root, body, wheels, flames, flameColors: engineLook.colors, bubble, wings, leaves, eye: figure.eye, driver, figure };
}

// Wings flap, and the driver steers, leans, blinks and reacts (driver.js).
// info: { steer, speed (0 to 1), boosting, drifting, fx, finished, wrecked }; left out in the garage.
export function animateRacer(racer, time, info = {}, dt = 1 / 60) {
  for (const { leaf, side } of racer.leaves) leaf.rotation.z = side * (0.2 + Math.sin(time * 9) * 0.05);
  racer.figure.update(dt, info);
}

// A soap bubble: clear in the middle, rainbow-bright round the edge.
function bubbleMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */`
      varying vec3 vNormal, vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalMatrix * normal;
        vView = -mv.xyz; // normalised per pixel
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vNormal, vView;
      void main() {
        // No pow() and no normalize() of a vector that could be zero: on some GPUs either can
        // give NaN, which the glow pass smears into black squares.
        float ln = length(vNormal), lv = length(vView);
        vec3 n = ln > 1e-4 ? vNormal / ln : vec3(0.0, 0.0, 1.0);
        vec3 v = lv > 1e-4 ? vView / lv : vec3(0.0, 0.0, 1.0);
        float edge = clamp(1.0 - abs(dot(n, v)), 0.0, 1.0);
        float rim = edge * edge * sqrt(edge); // edge to the power 2.5
        vec3 rainbow = 0.5 + 0.5 * cos(6.28 * (rim * 1.5 + vec3(0.0, 0.33, 0.67)));
        gl_FragColor = vec4(mix(vec3(0.6, 0.95, 1.0), rainbow, rim) * (0.4 + rim * 2.0), 0.08 + rim * 0.7);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

export function throwAway(object) {
  object.removeFromParent();
  object.traverse((o) => {
    if (o.userData.keep) return;
    o.geometry?.dispose();
    // A mesh can carry an array of materials: material.map would then be Array.prototype.map.
    for (const m of [o.material].flat()) {
      if (!m) continue;
      m.map?.dispose?.();
      m.dispose();
    }
    if (o.isInstancedMesh) o.dispose();
  });
}

// A model on a little stage, for the screens before a race: a racer in their kart, slowly
// turning (show), or a driver standing on their own, facing you (stand).
export function createShowroom(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(canvas.width, canvas.height, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  scene.add(new THREE.HemisphereLight(0xbfe3ff, 0xffb38a, 0.8));
  const sun = new THREE.DirectionalLight(0xfff0d8, 3);
  sun.position.set(4, 9, 5);
  sun.castShadow = true;
  scene.add(sun);
  // A round stage under the kart, catching its shadow.
  const stage = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.8, 0.24, 48),
    new THREE.MeshStandardMaterial({ color: 0xff9ec4, roughness: 0.45 }));
  stage.position.y = -0.12;
  stage.receiveShadow = true;
  scene.add(stage);
  const camera = new THREE.PerspectiveCamera(35, canvas.width / canvas.height, 0.1, 50);
  camera.position.set(0, 3.8, 10);
  camera.lookAt(0, 1.6, 0);
  let racer = null;
  let person = null; // a driver standing on their own: { root, height, play, update }
  let time = 0;
  // Choosing the driver's look moves the camera in on the driver; anything else shows the racer.
  // The close-up looks at the middle of the driver, from a little above and to one side (the
  // steering wheel is right in front of the face).
  const views = { racer: [new THREE.Vector3(0, 3.8, 10), new THREE.Vector3(0, 1.6, 0)],
    kart: [new THREE.Vector3(0, 3.2, 8.4), new THREE.Vector3(0, 1.1, 0)],
    driver: [new THREE.Vector3(), new THREE.Vector3()],
    stand: [new THREE.Vector3(0, 2.2, 7.4), new THREE.Vector3(0, 1.15, 0)] };
  let view = 'racer';
  let spin = 0.6;
  const aim = views.racer[1].clone();

  return {
    // A racer in their kart. choice: part ids; char: their roster id.
    show(choice, look, char) {
      if (racer) throwAway(racer.root);
      if (person) { throwAway(person.root); person = null; }
      racer = buildRacer(choice, look, char);
      racer.root.traverse((o) => { o.castShadow = o.isMesh && o.material.blending !== THREE.AdditiveBlending; });
      scene.add(racer.root);
      racer.root.rotation.y = 0;
      racer.root.updateMatrixWorld(true);
      const head = new THREE.Box3().setFromObject(racer.driver).getCenter(new THREE.Vector3());
      head.x = 0;
      views.driver[1].copy(head).add(new THREE.Vector3(0, 0.25, 0));
      views.driver[0].copy(head).add(new THREE.Vector3(0, 2.4, 4.6));
    },
    // A driver standing on their own (driver.js), sized to fit the stage.
    stand(look, char) {
      if (person) throwAway(person.root);
      if (racer) { throwAway(racer.root); racer = null; }
      person = buildCharacter(look, char);
      person.root.traverse((o) => { o.castShadow = o.isMesh; });
      scene.add(person.root);
      const h = person.height || 2.2;
      views.stand[0].set(0, h * 0.85, 2.8 * h);
      views.stand[1].set(0, h * 0.55, 0);
    },
    // 'idle', 'select' or 'victory', for a standing driver.
    play(move) { person?.play(move); },
    // 'racer' (all of it), 'kart' (no glider, closer) or 'driver' (the driver's face).
    focus(on) { view = views[on] ? on : 'racer'; },
    draw(dt) {
      time += dt;
      const ease = 1 - Math.exp(-dt * 6);
      if (person) {
        person.root.rotation.y = Math.sin(time * 0.6) * 0.25; // facing you, shifting a little
        person.update(dt);
        camera.position.lerp(views.stand[0], ease);
        aim.lerp(views.stand[1], ease);
        camera.lookAt(aim);
        renderer.render(scene, camera);
        return;
      }
      if (!racer) return;
      // The racer turns slowly; looking at the driver it swings round to show the face.
      if (view === 'driver') {
        const front = Math.round(spin / (Math.PI * 2)) * Math.PI * 2 - 0.7 + Math.sin(time * 0.7) * 0.2;
        spin += (front - spin) * ease;
      } else spin += dt * 0.6;
      racer.root.rotation.y = spin;
      racer.wings.visible = view === 'racer'; // the glider would hide the driver, or fill the picture
      camera.position.lerp(views[view][0], ease);
      aim.lerp(views[view][1], ease);
      camera.lookAt(aim);
      animateRacer(racer, time, {}, dt);
      renderer.render(scene, camera);
    },
  };
}

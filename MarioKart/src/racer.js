// The 3D models of our carts, wings and driver. The front is +z.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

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

// Each cart adds its body and says where the driver sits and how big its wheels are.
const BODIES = {
  tub(body) {
    add(body, box(1.3, 0.4, 2.5), 0x1fa39a, 0, 0.55, 0);
    add(body, box(0.9, 0.3, 0.8), 0xfff6e6, 0, 0.7, 1.15);
    add(body, box(1.5, 0.5, 0.5), 0x167a75, 0, 0.85, -1.05);
    add(body, box(1.7, 0.1, 0.45), 0xff8a5c, 0, 1.4, -1.3);
    return { seat: 0, wheel: 0.45 };
  },
  pickle(body) {
    const hull = new THREE.CapsuleGeometry(0.58, 2.2, 8, 18);
    hull.rotateX(Math.PI / 2);
    add(body, hull, 0x5f9e3a, 0, 0.7, 0.1);
    for (const [x, y, z] of [[0.35, 1.12, 0.9], [-0.3, 1.15, 1.2], [0.55, 0.85, 0.5], [-0.56, 0.8, 0.9], [0.5, 0.95, -0.9], [-0.5, 0.95, -0.7]]) {
      add(body, ball(0.1), 0x86c455, x, y, z);
    }
    add(body, box(0.1, 0.8, 0.6), 0xffc93c, 0, 1.45, -1.25);
    add(body, box(1.5, 0.1, 0.5), 0xffc93c, 0, 0.8, -1.3);
    return { seat: 0.1, wheel: 0.4 };
  },
  toast(body) {
    add(body, box(1.5, 0.3, 2.3), 0xb9733a, 0, 0.55, 0);
    add(body, box(1.3, 0.1, 2.1), 0xf6d9a0, 0, 0.73, 0);
    add(body, box(0.5, 0.14, 0.5), 0xffdf5a, 0.1, 0.83, 0.75).rotation.y = 0.4;
    for (const z of [-0.95, -1.25]) {
      add(body, box(1.3, 0.8, 0.16), 0xb9733a, 0, 1.1, z);
      add(body, box(1.1, 0.64, 0.18), 0xf6d9a0, 0, 1.1, z);
    }
    return { seat: 0.05, wheel: 0.42 };
  },
  muffin(body) {
    add(body, new THREE.CylinderGeometry(0.95, 0.65, 0.75, 14), 0xd96b8f, 0, 0.75, 0).material.flatShading = true;
    const top = add(body, ball(1.08), 0x8a5a3c, 0, 1.1, 0);
    top.scale.y = 0.42;
    for (const [x, z] of [[0.6, 0.5], [-0.5, 0.65], [0.1, 0.9], [0.75, -0.2], [-0.8, -0.1], [0.4, -0.75], [-0.35, -0.8]]) {
      add(body, ball(0.11), 0x4a4fa3, x, 1.4, z);
    }
    return { seat: 0.35, wheel: 0.66 };
  },
  sneaker(body) {
    add(body, box(1.25, 0.22, 2.8), 0xffffff, 0, 0.45, 0.1);
    add(body, box(1.1, 0.5, 1.7), 0x3f7fd9, 0, 0.8, -0.4);
    const toe = add(body, ball(0.6), 0xffffff, 0, 0.56, 1);
    toe.scale.set(0.95, 0.75, 1);
    add(body, box(1.1, 0.55, 0.3), 0x2f62ad, 0, 1.2, -1.1);
    for (const z of [0.3, 0.5]) add(body, box(0.9, 0.08, 0.1), 0xffc93c, 0, 1.06, z);
    return { seat: 0.05, wheel: 0.42 };
  },
};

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

export function buildRacer(cartId, wingsId) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const { seat, wheel } = BODIES[cartId](body);

  // The driver: a one-eyed blob
  const driver = new THREE.Group();
  driver.position.y = seat;
  body.add(driver);
  add(driver, ball(0.55), 0xb79ced, 0, 1.3, -0.25).scale.y = 1.2;
  const eye = new THREE.Group();
  eye.position.set(0, 1.5, 0.2);
  driver.add(eye);
  add(eye, ball(0.24), 0xffffff);
  add(eye, ball(0.11), 0x1a1626, 0, 0, 0.2);
  add(eye, ball(0.04), 0xffffff, 0.04, 0.05, 0.3); // a shine in the eye
  add(driver, new THREE.CylinderGeometry(0.03, 0.03, 0.5), 0x8a6fc9, 0, 2.1, -0.25);
  add(driver, ball(0.13), 0xffc93c, 0, 2.4, -0.25);

  // Exhaust pipes, and boost flames that glow: a hot core inside a pink shell.
  const flames = [-0.4, 0.4].map((x) => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.5, 12, 1, true), metal(0xc9c9d6));
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(x, 0.7, -1.35);
    body.add(pipe);
    const f = new THREE.Group();
    f.position.set(x, 0.7, -1.55);
    for (const [r, len, color, glow] of [[0.24, 1.5, 0xff3df0, 2.5], [0.12, 0.9, 0xfff2b0, 5]]) {
      const geo = new THREE.ConeGeometry(r, len, 12);
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, 0, -len / 2);
      f.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(glow), transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })));
    }
    f.visible = false;
    body.add(f);
    return f;
  });

  const wheels = [];
  for (const [x, z, front] of [[-0.9, 0.85, true], [0.9, 0.85, true], [-0.95, -0.85, false], [0.95, -0.85, false]]) {
    const pivot = new THREE.Group();
    const spin = new THREE.Group();
    pivot.position.set(x, wheel, z);
    pivot.add(spin);
    root.add(pivot);
    const tyre = new THREE.CylinderGeometry(wheel, wheel, 0.4, 16);
    tyre.rotateZ(Math.PI / 2);
    const tyreMesh = add(spin, tyre, 0x221d2e);
    tyreMesh.material.roughness = 0.85;
    const hub = new THREE.CylinderGeometry(wheel * 0.55, wheel * 0.55, 0.44, 12);
    hub.rotateZ(Math.PI / 2);
    const hubMesh = new THREE.Mesh(hub, metal(0xffd21f));
    spin.add(hubMesh);
    add(spin, box(0.45, wheel * 1.1, 0.14), 0xffc93c);
    wheels.push({ pivot, spin, front, radius: wheel, tyre: tyreMesh.material });
  }

  const bubble = new THREE.Mesh(ball(2), bubbleMaterial());
  bubble.position.y = 1.2;
  bubble.visible = false;
  root.add(bubble);

  const wings = new THREE.Group();
  wings.position.set(0, 1.4 + seat, -0.7);
  const leaves = WING_SHAPES[wingsId](wings);
  root.add(wings);

  return { root, body, wheels, flames, bubble, wings, leaves, eye };
}

// Wings flap, and the driver blinks now and then.
export function animateRacer(racer, time) {
  for (const { leaf, side } of racer.leaves) leaf.rotation.z = side * (0.2 + Math.sin(time * 9) * 0.05);
  const blink = (time % 3.7) < 0.12;
  racer.eye.scale.y = blink ? 0.12 : 1;
}

// A soap bubble: clear in the middle, rainbow-bright round the edge.
function bubbleMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */`
      varying vec3 vNormal, vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vNormal, vView;
      void main() {
        float rim = pow(1.0 - abs(dot(vNormal, vView)), 2.5);
        vec3 rainbow = 0.5 + 0.5 * cos(6.28 * (rim * 1.5 + vec3(0.0, 0.33, 0.67)));
        gl_FragColor = vec4(mix(vec3(0.6, 0.95, 1.0), rainbow, rim) * (0.4 + rim * 2.0), 0.08 + rim * 0.7);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

export function throwAway(object) {
  object.removeFromParent();
  object.traverse((o) => {
    o.geometry?.dispose();
    o.material?.map?.dispose();
    o.material?.dispose();
    if (o.isInstancedMesh) o.dispose();
  });
}

// A slowly turning model for the garage screen.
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
  const stage = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.4, 0.3, 48),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }));
  stage.position.y = -0.15;
  stage.receiveShadow = true;
  scene.add(stage);
  const camera = new THREE.PerspectiveCamera(35, canvas.width / canvas.height, 0.1, 50);
  camera.position.set(0, 4, 10.5);
  camera.lookAt(0, 2, 0);
  let racer = null;
  let time = 0;

  return {
    show(cartId, wingsId) {
      if (racer) throwAway(racer.root);
      racer = buildRacer(cartId, wingsId);
      racer.root.traverse((o) => { o.castShadow = o.isMesh && o.material.blending !== THREE.AdditiveBlending; });
      scene.add(racer.root);
    },
    draw(dt) {
      time += dt;
      racer.root.rotation.y = 0.6 + time * 0.6;
      animateRacer(racer, time);
      renderer.render(scene, camera);
    },
  };
}

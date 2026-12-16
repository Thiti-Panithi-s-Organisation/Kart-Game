// Everything you can see. Simple shapes for now; make it pretty here later.

import * as THREE from 'three';
import { ROAD, WALL, RAMP_LENGTH, LOOP_HALF_WIDTH } from './track.js';
import { drawIcon } from './powers.js';
import { buildRacer, flapWings, throwAway } from './racer.js';

const SPARKS = [0xf4ead8, 0x9be564, 0xffc93c, 0xff5fa2]; // dust, then boost levels 1 to 3

export function createScene() {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  document.body.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xffd9c2);
  scene.fog = new THREE.Fog(0xffd9c2, 110, 330);
  scene.add(new THREE.HemisphereLight(0xfff4e8, 0x6a8f7a, 1.9));

  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, far: 120 });
  scene.add(sun, sun.target);

  const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 600);
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  let kart = null;
  const sparks = buildSparks(scene);
  let world = null;
  let drawCubes = () => {};

  let camHeading = null;
  let camY = 0;
  let camPitch = 0; // follows the kart round a loop
  let close = 0; // 1 when the camera has moved in for a loop
  const look = new THREE.Vector3();
  let wingSize = 0;
  let flutter = 0;
  let wrecked = false;
  let fallCamera = null; // stands beside the loop during a wipeout

  return {
    // Swap to another map.
    load(track, cubes) {
      if (world) throwAway(world);
      world = new THREE.Group();
      buildWorld(world, track);
      drawCubes = buildCubes(world, cubes);
      scene.add(world);
    },

    setRacer({ cart, wings }) {
      if (kart) throwAway(kart.root);
      kart = buildRacer(cart.id, wings.id);
      scene.add(kart.root);
    },

    // view: the kart state, already smoothed between physics steps
    render(view, info, T, dt) {
      const { x, y, z, heading, lean, pitch, steer, speed } = view;

      kart.root.position.set(x, y, z);
      kart.root.rotation.set(-pitch, heading + lean, info.gliding ? steer * 0.3 : 0, 'YXZ');
      // A wipeout ends in a burst of confetti.
      if (info.wrecked && !wrecked) for (let i = 0; i < 40; i++) sparks.emit(x, z, i * 0.7, 1 + (i % 3));
      wrecked = info.wrecked;
      kart.root.visible = !wrecked;

      // Wings spring open in the air and fold away on landing.
      wingSize += ((info.gliding ? 1 : 0) - wingSize) * (1 - Math.exp(-12 * dt));
      kart.wings.visible = wingSize > 0.03;
      kart.wings.scale.setScalar(Math.max(0.03, wingSize));
      flutter += dt;
      flapWings(kart, flutter);
      kart.body.rotation.z = steer * Math.min(1, speed / T.topSpeed) * 0.07;
      kart.body.rotation.x = info.boosting ? -0.06 : 0;
      for (const w of kart.wheels) {
        w.spin.rotation.x += (speed * dt) / w.radius;
        w.tyre.color.set(info.active.paws ? 0xf08a3c : 0x2d2a3a);
        if (w.front) w.pivot.rotation.y = -steer * 0.45;
      }
      for (const f of kart.flames) {
        f.visible = info.boosting;
        f.scale.z = 0.8 + Math.random() * 0.6;
      }

      kart.bubble.visible = info.active.bubble > 0;
      drawCubes(dt);

      if (info.drifting && info.grounded) sparks.emit(x, z, heading + lean, info.tier);
      sparks.update(dt);

      // The camera turns a little later than the kart. That lag is what feels smooth.
      if (camHeading === null || info.snapCamera) camHeading = heading;
      if (info.snapCamera) camY = y;
      camY += (y - camY) * (1 - Math.exp(-5 * dt)); // small hops barely move it
      camHeading += (heading - camHeading) * (1 - Math.exp(-6 * dt));
      const sx = Math.sin(camHeading);
      const sz = Math.cos(camHeading);
      // In a loop the camera rolls over with the kart, close in so it stays inside.
      if (info.looping) camY = y;
      const wantPitch = info.looping ? pitch : 0;
      if (wantPitch < camPitch - Math.PI || info.snapCamera) camPitch -= Math.PI * 2 * Math.round((camPitch - wantPitch) / (Math.PI * 2));
      camPitch += (wantPitch - camPitch) * (1 - Math.exp(-(info.crashing ? 4 : 10) * dt));
      // Never trail far behind, except while falling, when it rolls upright gently.
      if (info.looping) camPitch = Math.min(wantPitch + 0.35, Math.max(wantPitch - 0.35, camPitch));
      close += ((info.nearLoop ? 1 : 0) - close) * (1 - Math.exp(-(info.nearLoop ? 7 : 3) * dt));
      const away = T.camDistance + (Math.min(4.8, T.camDistance) - T.camDistance) * close;
      const up = 3.6 - 0.6 * close;
      const ps = Math.sin(camPitch);
      const pc = Math.cos(camPitch);
      const place = (ahead, above, to) => to.set(
        x + sx * (ahead * pc - above * ps),
        camY + ahead * ps + above * pc,
        z + sz * (ahead * pc - above * ps),
      );
      place(-away, up, camera.position);
      camera.position.y = Math.max(0.8, camera.position.y);
      place(5, 1.3, look);
      camera.up.set(-sx * ps, pc, -sz * ps);
      if (info.crashing) {
        fallCamera ??= new THREE.Vector3(x + sz * 15 - sx * 9, 6, z - sx * 15 - sz * 9);
        camera.position.copy(fallCamera);
        camera.up.set(0, 1, 0);
        look.set(x, y + 1, z);
      } else fallCamera = null;
      camera.lookAt(look);
      const fov = 62 + 10 * Math.min(1, Math.max(0, speed / T.topSpeed)) + (info.boosting ? 9 : 0);
      camera.fov += (fov - camera.fov) * (1 - Math.exp(-5 * dt));
      camera.updateProjectionMatrix();

      sun.position.set(x + 25, 50, z - 20);
      sun.target.position.set(x, 0, z);
      renderer.render(scene, camera);
    },
  };
}

// A flat ribbon that follows the track between two sideways offsets.
function ribbon(track, from, to, y, colorAt) {
  const pos = [];
  const col = [];
  const index = [];
  const color = new THREE.Color();
  const n = track.samples.length;
  for (let i = 0; i < n; i++) {
    const a = track.samples[i];
    const b = track.samples[(i + 1) % n];
    const hex = colorAt(i);
    if (hex === null) continue;
    const base = pos.length / 3;
    for (const [p, side] of [[a, from], [a, to], [b, from], [b, to]]) {
      pos.push(p.x + p.rx * side, y, p.z + p.rz * side);
      color.set(hex);
      col.push(color.r, color.g, color.b);
    }
    index.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({
    vertexColors: true, side: THREE.DoubleSide,
  }));
  mesh.receiveShadow = true;
  return mesh;
}

function checker(a, b, repeat) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = a;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = b;
  g.fillRect(0, 0, 32, 32);
  g.fillRect(32, 32, 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function buildWorld(scene, track) {
  const xs = track.samples.map((p) => p.x);
  const zs = track.samples.map((p) => p.z);
  const [left, right] = [Math.min(...xs) - 70, Math.max(...xs) + 70];
  const [back, front] = [Math.min(...zs) - 70, Math.max(...zs) + 70];
  const wide = right - left + 800;
  const deep = front - back + 800;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(wide, deep),
    new THREE.MeshLambertMaterial({ map: checker('#7cc99a', '#73c091', [wide / 16, deep / 16]) }),
  );
  ground.position.set((left + right) / 2, 0, (back + front) / 2);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  scene.add(ribbon(track, -ROAD, ROAD, 0.03, (i) => (i % 12 < 6 ? 0x6b6480 : 0x716a87)));
  scene.add(ribbon(track, -0.2, 0.2, 0.05, (i) => (i % 12 < 6 ? 0xf4ead8 : null)));
  for (const s of [-1, 1]) {
    scene.add(ribbon(track, s * ROAD, s * (ROAD + 0.9), 0.06, (i) => (i % 8 < 4 ? 0xff8a5c : 0xfff6e6)));
  }

  for (const at of track.ramps) scene.add(buildRamp(track, at));

  for (const at of track.loops) scene.add(buildLoop(track, at));

  // Start line
  const start = track.samples[0];
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(ROAD * 2, 2.4),
    new THREE.MeshLambertMaterial({ map: checker('#ffffff', '#2d2a3a', [8, 1]) }),
  );
  line.rotation.set(-Math.PI / 2, 0, Math.atan2(start.tx, start.tz));
  line.position.set(start.x, 0.08, start.z);
  scene.add(line);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // Walls: rounded bumpers all the way round
  const spots = [];
  for (let i = 0; i < track.samples.length; i += 8) {
    const p = track.samples[i];
    for (const s of [-1, 1]) {
      const x = p.x + p.rx * s * (WALL + 0.6);
      const z = p.z + p.rz * s * (WALL + 0.6);
      if (track.nearest(x, z).dist > WALL) spots.push([x, z]);
    }
  }
  // More bumpers where the road narrows before a loop
  for (const loop of track.loops) {
    for (let at = loop - 58; at < loop; at += 3) {
      const p = track.pointAt(at);
      track.funnelAt(at).forEach((side, i) => {
        const s = side + (i ? 2 : -2);
        if (Math.abs(s) < WALL) spots.push([p.x + p.rx * s, p.z + p.rz * s]);
      });
    }
  }
  const bumpers = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.9, 12, 8), new THREE.MeshLambertMaterial(), spots.length);
  spots.forEach(([x, z], i) => {
    dummy.position.set(x, 0.5, z);
    dummy.updateMatrix();
    bumpers.setMatrixAt(i, dummy.matrix);
    bumpers.setColorAt(i, color.set(i % 4 < 2 ? 0x4fb3bf : 0xfff6e6));
  });
  scene.add(bumpers);

  // Lollipop trees
  const trees = [];
  const wanted = Math.min(1500, Math.round(((right - left) * (front - back)) / 700));
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < wanted * 3 && trees.length < wanted; i++) {
    const x = left + random() * (right - left);
    const z = back + random() * (front - back);
    if (track.nearest(x, z).dist > WALL + 5) trees.push([x, z, 0.8 + random() * 0.9]);
  }
  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.3, 0.4, 4, 6), new THREE.MeshLambertMaterial({ color: 0xfff6e6 }), trees.length);
  const tops = new THREE.InstancedMesh(
    new THREE.SphereGeometry(2, 12, 9), new THREE.MeshLambertMaterial(), trees.length);
  const candy = [0xff8fab, 0xb79ced, 0x6fd0c5, 0xffb86b];
  trees.forEach(([x, z, s], i) => {
    dummy.scale.setScalar(s);
    dummy.position.set(x, 2 * s, z);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.y = 5.2 * s;
    dummy.updateMatrix();
    tops.setMatrixAt(i, dummy.matrix);
    tops.setColorAt(i, color.set(candy[i % candy.length]));
  });
  scene.add(trunks, tops);
}

function buildRamp(track, start) {
  const SLICES = 14;
  const pos = [];
  const col = [];
  const color = new THREE.Color();
  const quad = (a, b, c, d, hex) => {
    for (const p of [a, b, c, b, d, c]) {
      pos.push(...p);
      color.set(hex);
      col.push(color.r, color.g, color.b);
    }
  };
  const edge = (i) => {
    const at = start + (RAMP_LENGTH * i) / SLICES;
    const p = track.pointAt(at);
    const y = track.groundAt(Math.min(at, start + RAMP_LENGTH)) + 0.1;
    return [-1, 1].map((s) => [p.x + p.rx * s * WALL, y, p.z + p.rz * s * WALL]);
  };
  const floor = ([x, , z]) => [x, 0, z];
  for (let i = 0; i < SLICES; i++) {
    const [a, b] = edge(i);
    const [c, d] = edge(i + 1);
    quad(a, b, c, d, i % 4 < 2 ? 0x4fb3bf : 0xfff6e6);
    quad(floor(a), a, floor(c), c, 0x2f7f8a);
    quad(b, floor(b), d, floor(d), 0x2f7f8a);
  }
  const [l, r] = edge(SLICES);
  quad(l, r, floor(l), floor(r), 0x2f7f8a);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.receiveShadow = true;
  return mesh;
}

// A candy-striped loop, with a rail along both sides.
function buildLoop(track, at) {
  const SLICES = 96;
  const pos = [];
  const col = [];
  const color = new THREE.Color();
  const quad = (a, b, c, d, hex) => {
    for (const p of [a, b, c, b, d, c]) {
      pos.push(p.x, p.y + 0.12, p.z);
      color.set(hex);
      col.push(color.r, color.g, color.b);
    }
  };
  const w = LOOP_HALF_WIDTH;
  for (let i = 0; i < SLICES; i++) {
    const [a, b] = [i, i + 1].map((k) => (k / SLICES) * Math.PI * 2);
    const strip = (from, to, hex) => quad(
      track.loopPoint(at, a, from), track.loopPoint(at, a, to),
      track.loopPoint(at, b, from), track.loopPoint(at, b, to), hex);
    strip(-w, w, i % 8 < 4 ? 0xff8fab : 0xfff6e6);
    strip(-w - 0.5, -w, 0x8a6fc9);
    strip(w, w + 0.5, 0x8a6fc9);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // Ignores light and shadow, so the stripes stay bright upside down.
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.castShadow = true;
  return mesh;
}

function buildCubes(scene, cubes) {
  const geo = new THREE.BoxGeometry(1.7, 1.7, 1.7);
  const map = new THREE.CanvasTexture(drawIcon('mystery'));
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshLambertMaterial({ map });
  const meshes = cubes.map(() => {
    const m = new THREE.Mesh(geo, material);
    m.castShadow = true;
    scene.add(m);
    return m;
  });
  let t = 0;
  return (dt) => {
    t += dt;
    meshes.forEach((m, i) => {
      const c = cubes[i];
      // Sway instead of spinning, so the picture always faces the driver.
      m.position.set(c.x, 1.5 + Math.sin(t * 2.5 + i) * 0.2, c.z);
      m.rotation.y = c.facing + Math.sin(t * 1.5 + i) * 0.35;
      m.scale.setScalar(c.wait ? Math.max(0.001, 1 - c.wait * 4) : 1); // grows back at the end
    });
  };
}

function buildSparks(scene) {
  const MAX = 160;
  const mesh = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.16), new THREE.MeshBasicMaterial(), MAX);
  mesh.frustumCulled = false;
  const color = new THREE.Color();
  const dummy = new THREE.Object3D();
  const list = Array.from({ length: MAX }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }));
  list.forEach((_, i) => mesh.setColorAt(i, color.set(0xffffff)));
  scene.add(mesh);
  let next = 0;

  return {
    emit(x, z, angle, tier) {
      const fx = Math.sin(angle);
      const fz = Math.cos(angle);
      for (const side of [-0.9, 0.9]) {
        const p = list[next];
        p.life = 0.35;
        p.x = x - fx * 1.1 - fz * side;
        p.z = z - fz * 1.1 + fx * side;
        p.y = 0.2;
        p.vx = -fx * 4 + (Math.random() - 0.5) * 5;
        p.vz = -fz * 4 + (Math.random() - 0.5) * 5;
        p.vy = 2 + Math.random() * 3;
        mesh.setColorAt(next, color.set(SPARKS[tier]));
        next = (next + 1) % MAX;
      }
      mesh.instanceColor.needsUpdate = true;
    },
    update(dt) {
      list.forEach((p, i) => {
        p.life = Math.max(0, p.life - dt);
        p.vy -= 14 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        dummy.position.set(p.x, p.y, p.z);
        dummy.scale.setScalar(p.life / 0.35);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

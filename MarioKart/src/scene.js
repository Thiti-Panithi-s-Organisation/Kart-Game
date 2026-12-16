// Everything you see: the world, the karts, effects and the chase camera.
// The camera, effects and blob shadow follow the player's kart; the other racers' karts are only posed.
// What the track is made of is in world.js; particles and screen effects are in effects.js.

import * as THREE from 'three';
import { drawIcon, POWERS } from './powers.js';
import { buildRacer, animateRacer, throwAway, loadKarts } from './racer.js';
import { buildWorld, buildSky, loadProps, wind, SUN, BIOMES } from './world.js';
import { createParticles, createSkids, createPost } from './effects.js';
import { TUNNEL_HEIGHT } from './track.js';

const SPARKS = ['#fff4d6', '#3dff8a', '#ffd21f', '#ff3df0']; // dust, then boost levels 1 to 3
const QUALITY_KEY = 'kart-graphics';
const CONFETTI = ['#ff2d55', '#ffcc00', '#00c2ff', '#7c4dff', '#00e676', '#ff6d00'];

// Most triangles to draw in a frame, shadows included. Far scenery thins out to stay under.
const TRIANGLES_HIGH = 1_000_000;
const TRIANGLES_LOW = 400_000;
const LOW_EXPOSURE = 1.15;

export function createScene() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.info.autoReset = false; // counted per frame, across the glow passes too
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // crisp edges
  document.body.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x4a7a3a, 0.55);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d8, 3.6); // strong sun, weak fill: bold, high-contrast shadows
  sun.castShadow = true;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 1, far: 300 });
  scene.add(sun, sun.target);
  const pmrem = new THREE.PMREMGenerator(renderer);

  const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 2500);
  let high = localStorage.getItem(QUALITY_KEY) !== 'low';
  let post = null;
  const resize = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, high ? 1.5 : 1)); // 2x on retina screens costs a lot for little
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    post?.setSize(innerWidth, innerHeight);
  };
  const applyQuality = () => {
    sun.shadow.mapSize.setScalar(high ? 4096 : 1536);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    post?.dispose?.();
    post = createPost(renderer, scene, camera, high);
    renderer.toneMappingExposure = high ? 1.05 : LOW_EXPOSURE; // no glow on low: a little brighter instead
    resize();
  };
  addEventListener('resize', resize);
  applyQuality();

  let props = null;
  const ready = Promise.all([loadProps().then((p) => { props = p; }), loadKarts()]);

  let kart = null;
  const others = new Map(); // the other racers' karts, by racer id
  let track = null;
  let world = null;
  let sky = null;
  let drawCubes = () => {};
  const glow = createParticles(scene, { max: 2500, glow: true });
  const smoke = createParticles(scene, { max: 1800 });
  const skids = createSkids(scene);
  const shadow = blobShadow();
  scene.add(shadow);

  let frame = 0; // counts frames, for jobs done every few
  let detail = 1; // how far scenery reaches, 0.3 to 1
  let triangles = 0; // drawn last frame, shadows included
  let camHeading = null;
  let camY = 0;
  let camPitch = 0; // follows the kart round a loop
  let close = 0; // 1 when the camera has moved in for a loop
  const look = new THREE.Vector3();
  let clock = 0;
  let wrecked = false;
  let fallCamera = null; // stands beside the loop during a wipeout
  let shake = 0;
  let dustColor = '#ffffff';
  let wasFinished = false;

  function burst(x, y, z, count, o) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random();
      const sp = (o.speed ?? 8) * (0.4 + Math.random() * 0.6);
      (o.system || glow).spawn({
        x, y, z, vx: Math.cos(a) * sp * (1 - up * 0.5), vy: up * sp * (o.lift ?? 1), vz: Math.sin(a) * sp * (1 - up * 0.5),
        life: (o.life ?? 0.6) * (0.6 + Math.random() * 0.6), size: o.size ?? 0.35, end: o.end,
        color: Array.isArray(o.color) ? o.color[i % o.color.length] : o.color, bright: o.bright ?? 3,
        gravity: o.gravity ?? 12, drag: o.drag ?? 1.5, alpha: o.alpha,
      });
    }
  }

  function makeKart(choice, look) {
    const k = buildRacer(Object.fromEntries(Object.entries(choice).map(([kind, part]) => [kind, part.id])), look);
    k.wingSize = 0;
    scene.add(k.root);
    return k;
  }

  // Puts a kart where its racer is, and moves its wheels, wings, flames and bubble.
  // info: { boosting, gliding, active, wrecked }
  function pose(k, { x, y, z, heading, lean, pitch, steer, speed }, info, T, dt) {
    k.root.position.set(x, y, z);
    k.root.rotation.set(-pitch, heading + lean, info.gliding ? steer * 0.3 : 0, 'YXZ');
    k.root.visible = !info.wrecked;

    // Wings spring open in the air and fold away on landing.
    k.wingSize += ((info.gliding ? 1 : 0) - k.wingSize) * (1 - Math.exp(-12 * dt));
    k.wings.visible = k.wingSize > 0.03;
    k.wings.scale.setScalar(Math.max(0.03, k.wingSize));
    animateRacer(k, clock);
    k.body.rotation.z = steer * Math.min(1, speed / T.topSpeed) * 0.07;
    k.body.rotation.x = info.boosting ? -0.06 : 0;
    for (const w of k.wheels) {
      w.spin.rotation.x += (speed * dt) / w.radius;
      w.tyre.color.set(info.active.paws ? 0xff8a1c : 0x221d2e);
      if (w.front) w.pivot.rotation.y = -steer * 0.45;
    }
    for (const f of k.flames) {
      f.visible = info.boosting;
      f.scale.set(1, 1, 0.7 + Math.random() * 0.7);
    }
    k.bubble.visible = info.active.bubble > 0;
    k.bubble.rotation.y += dt;
  }

  return {
    ready,
    root: scene, // for testing and exporting
    renderer,

    // Swap to another map.
    load(newTrack, cubes, biomeName = 'meadow') {
      track = newTrack;
      if (world) throwAway(world);
      if (sky) throwAway(sky);
      const biome = BIOMES[biomeName] || BIOMES.meadow;
      world = buildWorld(track, props, biomeName);
      drawCubes = buildCubes(world, cubes, (c) => burst(c.x, c.y + 1.5, c.z, 40, { color: CONFETTI, speed: 10, size: 0.4 }));
      scene.add(world);
      sky = buildSky(biome);
      scene.add(sky);
      const horizon = new THREE.Color(biome.sky[2]);
      scene.fog = new THREE.Fog(horizon, 170, 760);
      hemi.color.set(biome.sky[1]);
      hemi.groundColor.set(biome.grass[1]);
      dustColor = biome.shoulder;
      // Light bouncing off the sky and ground: an environment map made from the sky itself.
      const envScene = new THREE.Scene();
      envScene.add(buildSky(biome));
      scene.environment?.dispose();
      scene.environment = pmrem.fromScene(envScene, 0.02).texture;
      scene.environmentIntensity = 0.5;
      skids.clear();
    },

    // The player's kart. choice: the garage's { vehicle, engine, wheels, glider } parts; look: the driver
    setRacer(choice, look) {
      if (kart) throwAway(kart.root);
      kart = makeKart(choice, look);
    },

    // Everyone else in the race: [{ id, build, look }]. Karts are only rebuilt for racers who are new.
    setOthers(racers) {
      const keep = new Set(racers.map((r) => r.id));
      for (const [id, k] of others) {
        if (!keep.has(id)) { throwAway(k.root); others.delete(id); }
      }
      for (const r of racers) if (!others.has(r.id)) others.set(r.id, makeKart(r.build, r.look));
    },

    // G key: trade the glow, speed effects and sharpest shadows for speed.
    toggleQuality() {
      high = !high;
      localStorage.setItem(QUALITY_KEY, high ? 'high' : 'low');
      applyQuality();
      return high;
    },
    get high() { return high; },

    // view: the kart state, already smoothed between physics steps
    // info.fx: what happened since the last frame (landed, bump, boosted, used, wiped)
    // othersNow: the other racers, [{ id, view, boosting, gliding, active, wrecked, T }]
    render(view, info, T, dt, othersNow = []) {
      const { x, y, z, heading, lean, pitch, steer, speed } = view;
      clock += dt;
      wind.value = clock;
      const fx = info.fx || {};
      const fwd = [Math.sin(heading + lean), Math.cos(heading + lean)];
      const rear = (side) => [x - fwd[0] * 0.85 - fwd[1] * side, z - fwd[1] * 0.85 + fwd[0] * side];

      // A wipeout ends in a burst of confetti.
      if (info.wrecked && !wrecked) burst(x, y + 1, z, 90, { color: CONFETTI, speed: 14, size: 0.45, life: 1.2 });
      wrecked = info.wrecked;
      pose(kart, view, info, T, dt);
      for (const o of othersNow) {
        const k = others.get(o.id);
        if (k) pose(k, o.view, o, o.T, dt);
      }
      drawCubes(dt);

      // --- Effects ---
      const onGround = info.grounded && !info.looping && !info.crashing;
      if (info.drifting && onGround) {
        for (const side of [-0.95, 0.95]) {
          const [wx, wz] = rear(side);
          const tier = info.tier;
          glow.spawn({
            x: wx, y: y + 0.15, z: wz, vx: -fwd[0] * 4 + (Math.random() - 0.5) * 6, vy: 2 + Math.random() * 3,
            vz: -fwd[1] * 4 + (Math.random() - 0.5) * 6, life: 0.35, size: tier ? 0.3 + tier * 0.06 : 0.18,
            color: SPARKS[tier], bright: tier ? 4 : 1.5, gravity: 14,
          });
          if (Math.random() < 0.6) {
            smoke.spawn({
              x: wx, y: y + 0.3, z: wz, vx: (Math.random() - 0.5) * 2, vy: 1 + Math.random(), vz: (Math.random() - 0.5) * 2,
              life: 0.9, size: 0.7, end: 2.6, color: '#ffffff', alpha: 0.35, drag: 2,
            });
          }
        }
      }
      if (info.onGrass && onGround && speed > 6 && Math.random() < 0.7) {
        const [wx, wz] = rear(Math.random() < 0.5 ? -0.95 : 0.95);
        smoke.spawn({
          x: wx, y: y + 0.3, z: wz, vx: -fwd[0] * 3 + (Math.random() - 0.5) * 3, vy: 1.5 + Math.random() * 2,
          vz: -fwd[1] * 3 + (Math.random() - 0.5) * 3, life: 0.8, size: 0.6, end: 2.2, color: dustColor, alpha: 0.6, gravity: 2, drag: 2,
        });
      }
      skids.mark(info.drifting && onGround && y < 0.2 ? [rear(-0.95), rear(0.95)] : [null, null], 0);
      if (info.boosting && !wrecked) {
        for (const f of kart.flames) {
          const p = f.getWorldPosition(new THREE.Vector3());
          glow.spawn({
            x: p.x - fwd[0] * 0.6, y: p.y, z: p.z - fwd[1] * 0.6,
            vx: -fwd[0] * (8 + Math.random() * 4) + (Math.random() - 0.5) * 2, vy: (Math.random() - 0.3) * 2,
            vz: -fwd[1] * (8 + Math.random() * 4) + (Math.random() - 0.5) * 2,
            life: 0.25, size: 0.55, end: 0.1, color: kart.flameColors[Math.random() < 0.5 ? 0 : 1], bright: 3,
          });
        }
      }
      if (fx.landed) {
        burst(x, y + 0.2, z, 26, { system: smoke, color: dustColor, speed: 7, lift: 0.25, size: 0.9, end: 2.8, life: 0.9, gravity: 1, drag: 2.5, bright: 1, alpha: 0.6 });
        shake = Math.min(1, shake + 0.45);
      }
      if (fx.bump) {
        burst(x + fwd[0] * 1.2, y + 0.8, z + fwd[1] * 1.2, 14, { color: '#ffe14d', speed: 6, size: 0.25, life: 0.4 });
        shake = Math.min(1, shake + Math.min(0.7, fx.bump / 25));
      }
      if (fx.boosted) burst(x - fwd[0] * 1.5, y + 0.6, z - fwd[1] * 1.5, 10 + fx.boosted * 8, { color: SPARKS[fx.boosted], speed: 7, size: 0.35 });
      if (fx.used) burst(x, y + 1.2, z, 50, { color: POWERS[fx.used].color, speed: 9, size: 0.4, life: 0.7 });
      if (fx.wiped) shake = 1;
      if (fx.airJump) burst(x, y + 0.1, z, 24, { color: ['#ffffff', '#bfe9ff'], speed: 6, size: 0.35, life: 0.45, gravity: 2, lift: -0.4 });
      if (fx.pad) {
        burst(x - fwd[0], y + 0.4, z - fwd[1], 30, { color: ['#00e5ff', '#ffffff'], speed: 8, size: 0.35, lift: 0.6 });
        shake = Math.min(1, shake + 0.25);
      }
      if (info.finished && !wasFinished) burst(x, y + 2, z, 160, { color: CONFETTI, speed: 16, size: 0.5, life: 2.2, gravity: 6, lift: 1.4 });
      if (info.finished && Math.random() < 0.5) {
        burst(x + (Math.random() - 0.5) * 10, y + 7, z + (Math.random() - 0.5) * 10, 3, { color: CONFETTI, speed: 3, size: 0.4, life: 2, gravity: 3 });
      }
      wasFinished = info.finished;
      glow.update(dt);
      smoke.update(dt);

      // The kart's own soft shadow, so you can always tell where you will land.
      if (track && !info.looping && !info.crashing) {
        const ground = track.locate(x, z, info.branch ?? -1).ground;
        const height = Math.max(0, y - ground);
        shadow.visible = true;
        shadow.position.set(x, ground + 0.1, z);
        shadow.rotation.y = heading + lean;
        shadow.scale.setScalar(1 + height * 0.08);
        shadow.material.opacity = 0.55 * Math.max(0.25, 1 - height / 25);
      } else shadow.visible = false;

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
      // Never under the ground. Down the mine that is the mine's floor, and under its roof too.
      const floor = track && info.branch >= 0 ? track.locate(x, z, info.branch).ground : 0;
      camera.position.y = Math.max(floor + 0.8, camera.position.y);
      if (floor < -5) camera.position.y = Math.min(camera.position.y, floor + TUNNEL_HEIGHT - 1);
      place(5, 1.3, look);
      camera.up.set(-sx * ps, pc, -sz * ps);
      if (info.crashing) {
        fallCamera ??= new THREE.Vector3(x + sz * 15 - sx * 9, Math.max(6, y + 8), z - sx * 15 - sz * 9);
        camera.position.copy(fallCamera);
        camera.up.set(0, 1, 0);
        look.set(x, y + 1, z);
      } else fallCamera = null;
      // Shake after bumps and hard landings.
      shake = Math.max(0, shake - dt * 1.8);
      if (shake > 0) {
        const s = shake * shake * 0.35;
        camera.position.x += (Math.random() - 0.5) * s;
        camera.position.y += (Math.random() - 0.5) * s;
        camera.position.z += (Math.random() - 0.5) * s;
      }
      camera.lookAt(look);
      const fov = 62 + 10 * Math.min(1, Math.max(0, speed / T.topSpeed)) + (info.boosting ? 9 : 0);
      camera.fov += (fov - camera.fov) * (1 - Math.exp(-5 * dt));
      camera.updateProjectionMatrix();


      // The sun follows the kart, so its sharp shadows are always round you.
      sun.position.set(x + SUN.x * 120, y + SUN.y * 120, z + SUN.z * 120);
      sun.target.position.set(x, y, z);
      sky.position.copy(camera.position);
      if (world.userData.clouds) world.userData.clouds.rotation.y = clock * 0.004;
      // Keep within the triangle budget: draw less far scenery when over, more when there is room.
      if ((frame = (frame + 1) % 10) === 0) {
        const budget = high ? TRIANGLES_HIGH : TRIANGLES_LOW;
        if (triangles > budget) detail = Math.max(0.3, detail * 0.88);
        else if (triangles < budget * 0.8) detail = Math.min(1, detail * 1.04);
        world.userData.cull?.(x, z, detail);
      }
      if (world.userData.pads) world.userData.pads.offset.y = (clock * 2.2) % 1;
      glow.scale.value = smoke.scale.value = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));

      const rush = Math.min(1, Math.max(0, (speed / T.topSpeed - 0.75) / 0.35)) * 0.6 + (info.boosting ? 0.5 : 0);
      renderer.info.reset();
      if (post) post.render(dt, Math.min(1, rush));
      else renderer.render(scene, camera);
      triangles = renderer.info.render.triangles;
    },
  };
}

function blobShadow() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 8, 64, 64, 64);
  grad.addColorStop(0, 'rgba(10,6,20,1)');
  grad.addColorStop(1, 'rgba(10,6,20,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const geo = new THREE.PlaneGeometry(2.6, 3.6);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  }));
  mesh.renderOrder = 1;
  return mesh;
}

// Power-up cubes: glossy, glowing, with a spinning ring. onTaken(cube) when one is picked up.
function buildCubes(group, cubes, onTaken) {
  const geo = new THREE.BoxGeometry(1.7, 1.7, 1.7);
  const map = new THREE.CanvasTexture(drawIcon('mystery'));
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.25 });
  const ringGeo = new THREE.TorusGeometry(1.45, 0.06, 6, 40);
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd21f').multiplyScalar(3.5) });
  const items = cubes.map(() => {
    const cube = new THREE.Mesh(geo, material);
    cube.castShadow = true;
    const ring = new THREE.Mesh(ringGeo, ringMat);
    group.add(cube, ring);
    return { cube, ring, wait: 0 };
  });
  let t = 0;
  return (dt) => {
    t += dt;
    items.forEach((it, i) => {
      const c = cubes[i];
      if (c.wait > it.wait + 1) onTaken(c);
      it.wait = c.wait;
      const y = c.y + 1.5 + Math.sin(t * 2.5 + i) * 0.2;
      // Sway instead of spinning, so the picture always faces the driver.
      it.cube.position.set(c.x, y, c.z);
      it.cube.rotation.y = c.facing + Math.sin(t * 1.5 + i) * 0.35;
      const grow = c.wait ? Math.max(0.001, 1 - c.wait * 4) : 1; // grows back at the end
      it.cube.scale.setScalar(grow);
      it.ring.position.set(c.x, y, c.z);
      it.ring.rotation.set(Math.PI / 2 + Math.sin(t + i) * 0.4, t * 2 + i, 0);
      it.ring.scale.setScalar(grow);
    });
  };
}

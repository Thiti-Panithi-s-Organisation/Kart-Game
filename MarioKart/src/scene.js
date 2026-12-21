// Everything you see: the world, the karts, effects and the chase cameras.
// Every racer's kart is posed and gets its own sparks, dust and shadow. Each player on this computer
// gets a screen of their own (split screen): a camera that chases their kart, with its own shake.
// What the track is made of is in world.js; particles and screen effects are in effects.js.

import * as THREE from 'three';
import { drawIcon, POWERS } from './powers.js';
import { buildRacer, animateRacer, throwAway, loadKarts } from './racer.js';
import { buildWorld, buildSky, loadProps, wind, SUN, BIOMES } from './world.js';
import { createParticles, createSkids, createPost } from './effects.js';
import { TUNNEL_HEIGHT, LOOP_RADIUS } from './track.js';

const SPARKS = ['#fff4d6', '#3dff8a', '#ffd21f', '#ff3df0']; // dust, then boost levels 1 to 3
const QUALITY_KEY = 'kart-graphics';
const CONFETTI = ['#ff2d55', '#ffcc00', '#00c2ff', '#7c4dff', '#00e676', '#ff6d00'];
// Bursts when a kart is hit, by what hit it.
const HIT_COLORS = {
  spin: ['#f08a3c', '#ffe14d'], tumble: ['#ffffff', '#bfe9ff'], gumdrop: ['#ff3d8b', '#ffd1e4'], jelly: ['#2fc77a', '#b8ffd9'],
  soap: ['#bfe9ff', '#ffffff'], balloon: ['#ff7a1a', '#ffe14d'], frosting: ['#f49ac1', '#fff3e0'], glitter: ['#b77cff', '#ffffff'], dark: ['#3b3552', '#7d74a8'],
};

// Most triangles to draw in a frame, shadows and every screen included. Far scenery thins out to stay under.
const TRIANGLES_HIGH = 1_000_000;
const TRIANGLES_LOW = 400_000;
const LOW_EXPOSURE = 1.15;
export const MAX_SCREENS = 4;

// Where each screen goes, as fractions of the window from the top left: [left, top, width, height].
// Two players sit side by side; three or four get a quarter each (with three, the empty quarter is
// left for the minimap).
export function layout(count) {
  if (count <= 1) return [[0, 0, 1, 1]];
  if (count === 2) return [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]];
  return [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]].slice(0, count);
}

// A screen wider than 16:9 (a very wide window) keeps the same view to the sides as a
// full screen and loses some height, instead of stretching sideways like a fish-eye lens.
const WIDEST = 16 / 9;
function fitFov(fov, aspect) {
  if (aspect <= WIDEST) return fov;
  const half = Math.tan((fov * Math.PI) / 360) * WIDEST;
  return (Math.atan(half / aspect) * 360) / Math.PI;
}

export function createScene() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.info.autoReset = false; // counted per frame, across the glow passes and every screen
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

  let high = localStorage.getItem(QUALITY_KEY) !== 'low';

  // One per player on this computer. Each has its own camera, glow and motion blur, and remembers
  // how its camera has been moving, so the chase stays smooth.
  const newScreen = () => ({
    camera: new THREE.PerspectiveCamera(65, 1, 0.1, 2500),
    fov: 65,
    post: null,
    rect: [0, 0, 1, 1], // CSS pixels: left, top, width, height
    heading: null,
    y: 0,
    pitch: 0, // follows the kart round a loop
    away: null, // how far behind the kart the camera is
    up: 3.6, // and how high above it
    look: new THREE.Vector3(),
    fallCamera: null, // stands beside the loop during a wipeout
    shake: 0,
  });
  let screens = [newScreen()];

  const resize = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, high ? 1.5 : 1)); // 2x on retina screens costs a lot for little
    renderer.setSize(innerWidth, innerHeight);
    layout(screens.length).forEach(([l, t, w, h], i) => {
      const s = screens[i];
      // Whole pixels, so neighbouring screens meet without a gap or an overlap.
      const left = Math.round(l * innerWidth);
      const top = Math.round(t * innerHeight);
      s.rect = [left, top, Math.round((l + w) * innerWidth) - left, Math.round((t + h) * innerHeight) - top];
      s.camera.aspect = s.rect[2] / s.rect[3];
      s.camera.updateProjectionMatrix();
      s.post?.setSize(s.rect[2], s.rect[3]);
    });
  };
  const makePosts = () => {
    for (const s of screens) {
      s.post?.dispose?.();
      s.post = createPost(renderer, scene, s.camera, high);
    }
  };
  const applyQuality = () => {
    sun.shadow.mapSize.setScalar(high ? 4096 : 1536);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    makePosts();
    renderer.toneMappingExposure = high ? 1.05 : LOW_EXPOSURE; // no glow on low: a little brighter instead
    resize();
  };
  addEventListener('resize', resize);
  applyQuality();

  let props = null;
  const ready = Promise.all([loadProps().then((p) => { props = p; }), loadKarts()]);

  // Every racer's kart, by racer id: { model, key, shadow, wrecked, finished }
  const karts = new Map();
  let track = null;
  let world = null;
  let sky = null;
  let drawCubes = () => {};
  const drawThings = buildThings(scene);
  const glow = createParticles(scene, { max: 2500, glow: true });
  const smoke = createParticles(scene, { max: 1800 });
  const skids = createSkids(scene);

  let frame = 0; // counts frames, for jobs done every few
  let detail = 1; // how far scenery reaches, 0.3 to 1
  let triangles = 0; // drawn last frame, shadows and every screen included
  let clock = 0;
  let dustColor = '#ffffff';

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

  const partIds = (choice) => Object.fromEntries(Object.entries(choice).map(([kind, part]) => [kind, part.id]));

  function makeKart(choice, look, char) {
    const k = buildRacer(partIds(choice), look, char);
    k.wingSize = 0;
    scene.add(k.root);
    return k;
  }

  // Puts a kart where its racer is, and moves its wheels, wings, flames and bubble.
  // info: { boosting, gliding, active, wrecked }
  function pose(k, { x, y, z, heading, lean, pitch, steer, speed }, info, T, dt) {
    k.root.position.set(x, y, z);
    k.root.rotation.set(-pitch, heading + lean + (info.spin || 0), info.gliding ? steer * 0.3 : 0, 'YXZ');
    k.root.visible = !info.wrecked;

    // Wings spring open in the air and fold away on landing.
    k.wingSize += ((info.gliding ? 1 : 0) - k.wingSize) * (1 - Math.exp(-12 * dt));
    k.wings.visible = k.wingSize > 0.03;
    k.wings.scale.setScalar(Math.max(0.03, k.wingSize));
    animateRacer(k, clock, { steer, speed: Math.min(1, Math.abs(speed) / T.topSpeed), boosting: info.boosting,
      drifting: info.drifting, fx: info.fx, finished: info.finished, wrecked: info.wrecked }, dt);
    k.body.rotation.z = steer * Math.min(1, speed / T.topSpeed) * 0.07;
    k.body.rotation.x = info.boosting ? -0.06 : 0;
    for (const w of k.wheels) {
      w.spin.rotation.x += (speed * dt) / w.radius;
      if (w.front) w.pivot.rotation.y = -steer * 0.45;
    }
    for (const f of k.flames) {
      f.visible = info.boosting;
      f.scale.set(1, 1, 0.7 + Math.random() * 0.7);
    }
    k.bubble.visible = info.active.bubble > 0;
    k.bubble.rotation.y += dt;
    // A Brolly held up behind the driver; a party balloon tugging the back of the kart.
    k.brolly ??= makeBrolly(k.root);
    k.brolly.visible = info.active.brolly > 0;
    k.balloon ??= makeBalloon(k.root);
    k.balloon.visible = info.active.lift > 0;
    if (k.balloon.visible) k.balloon.children[0].position.y = 3.2 + Math.sin(clock * 6) * 0.15;
  }

  // A name over a kart: a sprite that always faces the camera, about as wide as a kart.
  function makeTag(text, color) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const g = canvas.getContext('2d');
    g.font = 'bold 64px ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif';
    const w = Math.min(500, g.measureText(text).width + 60);
    g.fillStyle = '#2d2a3acc';
    g.beginPath();
    g.roundRect((512 - w) / 2, 14, w, 100, 50);
    g.fill();
    g.lineWidth = 8;
    g.strokeStyle = color;
    g.stroke();
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 256, 66, 460);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, transparent: true }));
    sprite.scale.set(4, 1, 1);
    sprite.renderOrder = 10;
    return sprite;
  }
  function dropTag(e) {
    if (!e?.tag) return;
    scene.remove(e.tag);
    e.tag.material.map.dispose();
    e.tag.material.dispose();
    e.tag = null;
  }

  // One racer's kart and everything it throws up: sparks, dust, skids, flames, bursts, its shadow.
  function drawKart(r, dt) {
    const e = karts.get(r.id);
    if (!e) return;
    const { x, y, z, heading, lean, speed } = r.view;
    e.tag?.position.set(x, y + 3.3, z);
    const fx = r.fx || {};
    const fwd = [Math.sin(heading + lean), Math.cos(heading + lean)];
    const rear = (side) => [x - fwd[0] * 0.85 - fwd[1] * side, z - fwd[1] * 0.85 + fwd[0] * side];

    // A wipeout ends in a burst of confetti.
    if (r.wrecked && !e.wrecked) burst(x, y + 1, z, 90, { color: CONFETTI, speed: 14, size: 0.45, life: 1.2 });
    e.wrecked = r.wrecked;
    pose(e.model, r.view, r, r.T, dt);

    const onGround = r.grounded && !r.looping && !r.crashing;
    if (r.drifting && onGround) {
      for (const side of [-0.95, 0.95]) {
        const [wx, wz] = rear(side);
        const tier = r.tier;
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
    if (r.onGrass && onGround && speed > 6 && Math.random() < 0.7) {
      const [wx, wz] = rear(Math.random() < 0.5 ? -0.95 : 0.95);
      smoke.spawn({
        x: wx, y: y + 0.3, z: wz, vx: -fwd[0] * 3 + (Math.random() - 0.5) * 3, vy: 1.5 + Math.random() * 2,
        vz: -fwd[1] * 3 + (Math.random() - 0.5) * 3, life: 0.8, size: 0.6, end: 2.2, color: dustColor, alpha: 0.6, gravity: 2, drag: 2,
      });
    }
    skids.mark(r.drifting && onGround && y < 0.2 ? [rear(-0.95), rear(0.95)] : [null, null], 0, r.id);
    if (r.boosting && !r.wrecked) {
      for (const f of e.model.flames) {
        const p = f.getWorldPosition(new THREE.Vector3());
        glow.spawn({
          x: p.x - fwd[0] * 0.6, y: p.y, z: p.z - fwd[1] * 0.6,
          vx: -fwd[0] * (8 + Math.random() * 4) + (Math.random() - 0.5) * 2, vy: (Math.random() - 0.3) * 2,
          vz: -fwd[1] * (8 + Math.random() * 4) + (Math.random() - 0.5) * 2,
          life: 0.25, size: 0.55, end: 0.1, color: e.model.flameColors[Math.random() < 0.5 ? 0 : 1], bright: 3,
        });
      }
    }
    if (fx.landed) burst(x, y + 0.2, z, 26, { system: smoke, color: dustColor, speed: 7, lift: 0.25, size: 0.9, end: 2.8, life: 0.9, gravity: 1, drag: 2.5, bright: 1, alpha: 0.6 });
    if (fx.bump) burst(x + fwd[0] * 1.2, y + 0.8, z + fwd[1] * 1.2, 14, { color: '#ffe14d', speed: 6, size: 0.25, life: 0.4 });
    if (fx.boosted) burst(x - fwd[0] * 1.5, y + 0.6, z - fwd[1] * 1.5, 10 + fx.boosted * 8, { color: SPARKS[fx.boosted], speed: 7, size: 0.35 });
    if (fx.used) burst(x, y + 1.2, z, 50, { color: POWERS[fx.used].color, speed: 9, size: 0.4, life: 0.7 });
    if (fx.hit === 'blocked') burst(x, y + 1.2, z, 60, { color: ['#bfe9ff', '#ffffff'], speed: 10, size: 0.35, life: 0.5 });
    else if (fx.hit) burst(x, y + 1.4, z, 40, { color: HIT_COLORS[fx.hit] || ['#ffe14d', '#ffffff'], speed: 8, size: 0.4, life: 0.6 });
    if (fx.airJump) burst(x, y + 0.1, z, 24, { color: ['#ffffff', '#bfe9ff'], speed: 6, size: 0.35, life: 0.45, gravity: 2, lift: -0.4 });
    if (fx.pad) burst(x - fwd[0], y + 0.4, z - fwd[1], 30, { color: ['#00e5ff', '#ffffff'], speed: 8, size: 0.35, lift: 0.6 });
    if (r.finished && !e.finished) burst(x, y + 2, z, 160, { color: CONFETTI, speed: 16, size: 0.5, life: 2.2, gravity: 6, lift: 1.4 });
    if (r.finished && Math.random() < 0.5) {
      burst(x + (Math.random() - 0.5) * 10, y + 7, z + (Math.random() - 0.5) * 10, 3, { color: CONFETTI, speed: 3, size: 0.4, life: 2, gravity: 3 });
    }
    e.finished = r.finished;

    // The kart's own soft shadow, so you can always tell where you will land.
    const shadow = e.shadow;
    if (track && !r.looping && !r.crashing && !r.wrecked) {
      const ground = track.locate(x, z, r.branch ?? -1).ground;
      const height = Math.max(0, y - ground);
      shadow.visible = true;
      shadow.position.set(x, ground + 0.1, z);
      shadow.rotation.y = heading + lean;
      shadow.scale.setScalar(1 + height * 0.08);
      shadow.material.opacity = 0.55 * Math.max(0.25, 1 - height / 25);
    } else shadow.visible = false;
  }

  // Moves a screen's camera after its kart. The camera turns a little later than the kart: that
  // lag is what feels smooth. r: the kart's info, as for drawKart; f: { snapCamera }
  function aim(s, r, f, dt) {
    const { x, y, z, heading, pitch, speed } = r.view;
    const { T } = r;
    const fx = r.fx || {};
    const camera = s.camera;
    if (fx.landed) s.shake = Math.min(1, s.shake + 0.45);
    if (fx.hit && fx.hit !== 'blocked') s.shake = Math.min(1, s.shake + 0.6);
    if (fx.bump) s.shake = Math.min(1, s.shake + Math.min(0.7, fx.bump / 25));
    if (fx.wiped) s.shake = 1;
    if (fx.pad) s.shake = Math.min(1, s.shake + 0.25);

    if (s.heading === null || f.snapCamera) s.heading = heading;
    if (f.snapCamera) s.y = y;
    s.y += (y - s.y) * (1 - Math.exp(-5 * dt)); // small hops barely move it
    s.heading += (heading - s.heading) * (1 - Math.exp(-6 * dt));
    const sx = Math.sin(s.heading);
    const sz = Math.cos(s.heading);
    // In a loop the camera rolls over with the kart.
    if (r.looping) s.y = y;
    const wantPitch = r.looping ? pitch : 0;
    if (wantPitch < s.pitch - Math.PI || f.snapCamera) s.pitch -= Math.PI * 2 * Math.round((s.pitch - wantPitch) / (Math.PI * 2));
    s.pitch += (wantPitch - s.pitch) * (1 - Math.exp(-(r.crashing ? 4 : 10) * dt));
    // Never trail far behind, except while falling, when it rolls upright gently.
    if (r.looping) s.pitch = Math.min(wantPitch + 0.35, Math.max(wantPitch - 0.35, s.pitch));
    // Round a loop the camera keeps its usual distance and rises a little, so it stays inside the
    // ring. It comes closer only if the distance slider is turned right up. Nothing changes on the
    // way in, or in the air.
    s.up += ((r.looping ? 4.5 : 3.6) - s.up) * (1 - Math.exp(-6 * dt));
    const inside = LOOP_RADIUS - 0.6;
    const roomy = Math.sqrt(inside * inside - (LOOP_RADIUS - 4.5) ** 2);
    const wantAway = r.looping ? Math.min(T.camDistance, roomy) : T.camDistance;
    s.away ??= wantAway;
    s.away += (wantAway - s.away) * (1 - Math.exp(-4 * dt));
    const { up } = s;
    const away = s.away;
    const ps = Math.sin(s.pitch);
    const pc = Math.cos(s.pitch);
    const place = (ahead, above, to) => to.set(
      x + sx * (ahead * pc - above * ps),
      s.y + ahead * ps + above * pc,
      z + sz * (ahead * pc - above * ps),
    );
    place(-away, up, camera.position);
    // Never under the ground. Down the mine that is the mine's floor, and under its roof too.
    const floor = track && r.branch >= 0 ? track.locate(x, z, r.branch).ground : 0;
    camera.position.y = Math.max(floor + 0.8, camera.position.y);
    if (floor < -5) camera.position.y = Math.min(camera.position.y, floor + TUNNEL_HEIGHT - 1);
    place(5, 1.3, s.look);
    camera.up.set(-sx * ps, pc, -sz * ps);
    if (r.crashing) {
      s.fallCamera ??= new THREE.Vector3(x + sz * 15 - sx * 9, Math.max(6, y + 8), z - sx * 15 - sz * 9);
      camera.position.copy(s.fallCamera);
      camera.up.set(0, 1, 0);
      s.look.set(x, y + 1, z);
    } else s.fallCamera = null;
    // Shake after bumps and hard landings.
    s.shake = Math.max(0, s.shake - dt * 1.8);
    if (s.shake > 0) {
      const k = s.shake * s.shake * 0.35;
      camera.position.x += (Math.random() - 0.5) * k;
      camera.position.y += (Math.random() - 0.5) * k;
      camera.position.z += (Math.random() - 0.5) * k;
    }
    camera.lookAt(s.look);
    // The view widens with speed. Round a loop it holds steady, so slowing at the top is no zoom.
    const fov = 62 + 10 * (T.fovKick ?? 1) * Math.min(1, Math.max(0, speed / T.topSpeed)) + (r.boosting ? 9 : 0);
    if (!r.looping) s.fov += (fov - s.fov) * (1 - Math.exp(-5 * dt));
    camera.fov = fitFov(s.fov, camera.aspect);
    camera.updateProjectionMatrix();
  }

  // Draws one screen into its part of the window.
  function drawScreen(s, r, dt) {
    const { x, y, z, speed } = r.view;
    const [left, top, width, height] = s.rect;
    const bottom = innerHeight - top - height; // WebGL counts up from the bottom
    renderer.setViewport(left, bottom, width, height);
    renderer.setScissor(left, bottom, width, height);
    world.userData.bands?.(x, z, detail);
    // The sun follows the kart, so its sharp shadows are always round it. With more than one
    // screen the shadows are drawn again for each, round that screen's kart.
    sun.position.set(x + SUN.x * 120, y + SUN.y * 120, z + SUN.z * 120);
    sun.target.position.set(x, y, z);
    sky.position.copy(s.camera.position);
    glow.scale.value = smoke.scale.value = (height * renderer.getPixelRatio()) / (2 * Math.tan((s.camera.fov * Math.PI) / 360));
    const rush = Math.min(1, Math.max(0, (speed / r.T.topSpeed - 0.75) / 0.35)) * 0.6 + (r.boosting ? 0.5 : 0);
    s.post.render(dt, Math.min(1, rush));
  }

  // Shows a world (a track's, or the lobby's) under the sky of its biome.
  function setWorld(newTrack, built, biomeName) {
    track = newTrack;
    if (world) throwAway(world);
    if (sky) throwAway(sky);
    const biome = BIOMES[biomeName] || BIOMES.meadow;
    world = built;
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
  }

  return {
    ready,
    root: scene, // for testing and exporting
    renderer,
    get cameras() { return screens.map((s) => s.camera); },

    // Swap to another map.
    load(newTrack, cubes, biomeName = 'meadow') {
      setWorld(newTrack, buildWorld(newTrack, props, biomeName), biomeName);
      drawCubes = buildCubes(world, cubes, (c) => burst(c.x, c.y + 1.5, c.z, 40, { color: CONFETTI, speed: 10, size: 0.4 }));
    },

    // The lobby before a race (lobby.js, lobbyworld.js): its open ground, and the world drawn for it.
    loadLobby(lobbyTrack, built) {
      setWorld(lobbyTrack, built, 'meadow');
      drawCubes = () => {};
    },
    get props() { return props; }, // the scenery models, for the lobby's trees

    // Everyone in the race: [{ id, build, look, char }]. build: the garage's { vehicle, engine, wheels,
    // glider } parts; look: the driver and paint; char: who
    // the driver is (roster.js), for how they move. A kart is only rebuilt when it is new or changed.
    setRacers(racers) {
      const keep = new Set(racers.map((r) => r.id));
      for (const [id, e] of karts) {
        if (!keep.has(id)) { throwAway(e.model.root); throwAway(e.shadow); dropTag(e); karts.delete(id); }
      }
      for (const r of racers) {
        const key = JSON.stringify([partIds(r.build), r.look, r.char]);
        const e = karts.get(r.id);
        if (e?.key === key) continue;
        if (e) throwAway(e.model.root);
        const shadow = e?.shadow || blobShadow();
        if (!e) scene.add(shadow);
        karts.set(r.id, { model: makeKart(r.build, r.look, r.char), key, shadow, wrecked: false, finished: 0, tag: e?.tag, tagKey: e?.tagKey });
      }
      // Name tags over the karts of people on other computers (r.tag: { text, color }).
      for (const r of racers) {
        const e = karts.get(r.id);
        const tagKey = r.tag ? `${r.tag.text}|${r.tag.color}` : '';
        if (e.tagKey === tagKey) continue;
        dropTag(e);
        e.tagKey = tagKey;
        if (r.tag) { e.tag = makeTag(r.tag.text, r.tag.color); scene.add(e.tag); }
      }
    },

    // How many players share the window: 1 to 4.
    setScreens(count) {
      count = Math.max(1, Math.min(MAX_SCREENS, count));
      if (count === screens.length) return;
      while (screens.length > count) screens.pop().post?.dispose?.();
      while (screens.length < count) screens.push(newScreen());
      makePosts();
      resize();
    },
    get screens() { return screens.length; },

    // G key: trade the glow, speed effects and sharpest shadows for speed.
    toggleQuality() {
      high = !high;
      localStorage.setItem(QUALITY_KEY, high ? 'high' : 'low');
      applyQuality();
      return high;
    },
    get high() { return high; },

    // now: every racer's kart, [{ id, view, T, boosting, drifting, tier, active, grounded, gliding,
    //   looping, crashing, wrecked, onGrass, branch, finished, fx }]
    //   view: the kart state, already smoothed between physics steps
    //   fx: what happened since the last frame (landed, bump, boosted, used, wiped, pad, airJump)
    // follow: one per screen, in screen order, [{ id, snapCamera }]: whose kart it chases
    // things: what racers have thrown or dropped on the road (powers.js).
    render(dt, now, follow, things = []) {
      clock += dt;
      drawThings(things, clock);
      wind.value = clock;
      const byId = new Map(now.map((r) => [r.id, r]));
      for (const r of now) drawKart(r, dt);
      drawCubes(dt);
      glow.update(dt);
      smoke.update(dt);
      if (world.userData.clouds) world.userData.clouds.rotation.y = clock * 0.004;
      if (world.userData.pads) world.userData.pads.offset.y = (clock * 2.2) % 1;

      const shown = follow.map((f) => [f, byId.get(f.id)]).filter(([, r]) => r);
      // Keep within the triangle budget: draw less far scenery when over, more when there is room.
      // Scenery near any screen's kart is kept.
      if ((frame = (frame + 1) % 10) === 0) {
        const budget = high ? TRIANGLES_HIGH : TRIANGLES_LOW;
        if (triangles > budget) detail = Math.max(0.3, detail * 0.88);
        else if (triangles < budget * 0.8) detail = Math.min(1, detail * 1.04);
        world.userData.cull?.(shown.map(([, r]) => [r.view.x, r.view.z]), detail);
      }

      renderer.info.reset();
      renderer.setScissorTest(true);
      shown.forEach(([f, r], i) => {
        const s = screens[i];
        if (!s) return;
        aim(s, r, f, dt);
        drawScreen(s, r, dt);
      });
      renderer.setScissorTest(false);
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
  const goldMap = new THREE.CanvasTexture(drawIcon('gold'));
  goldMap.colorSpace = THREE.SRGBColorSpace;
  const goldMaterial = new THREE.MeshStandardMaterial({ map: goldMap, emissiveMap: goldMap, emissive: 0xffffff, emissiveIntensity: 0.6, roughness: 0.15, metalness: 0.3 });
  const ringGeo = new THREE.TorusGeometry(1.45, 0.06, 6, 40);
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd21f').multiplyScalar(3.5) });
  const items = cubes.map((c) => {
    const cube = new THREE.Mesh(geo, c.gold ? goldMaterial : material);
    if (c.gold) cube.scale.setScalar(1.25);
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
      it.cube.scale.setScalar(grow * (c.gold ? 1.25 : 1));
      it.ring.position.set(c.x, y, c.z);
      it.ring.rotation.set(Math.PI / 2 + Math.sin(t + i) * 0.4, t * 2 + i, 0);
      it.ring.scale.setScalar(grow);
    });
  };
}

// --- Power-ups out on the road ---

function makeBrolly(root) {
  const g = new THREE.Group();
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.7, 8, 1, true), new THREE.MeshStandardMaterial({ color: '#e8505b', roughness: 0.5, side: THREE.DoubleSide }));
  canopy.position.y = 2.6;
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6), new THREE.MeshStandardMaterial({ color: '#2d2a3a' }));
  stick.position.y = 1.9;
  g.add(canopy, stick);
  g.position.z = -1.2; // behind the driver
  g.rotation.x = -0.5; // tipped back, to catch what comes from behind
  g.visible = false;
  root.add(g);
  return g;
}

function makeBalloon(root) {
  const g = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.75, 16, 12), new THREE.MeshStandardMaterial({ color: '#ff7a1a', roughness: 0.3 }));
  ball.scale.y = 1.2;
  ball.position.y = 3.2;
  const str = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.4), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  str.position.y = 1.8;
  g.add(ball, str);
  g.position.z = -1;
  g.visible = false;
  root.add(g);
  return g;
}

// One mesh per thing, reused from frame to frame: gumdrops, jelly, soap, tops, snowballs, balloons.
function buildThings(scene) {
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.35, ...o });
  const kinds = {
    gumdrop: () => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.9, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), std('#ff3d8b', { emissive: '#ff3d8b', emissiveIntensity: 0.25 }));
      m.scale.y = 1.3;
      return m;
    },
    jelly: () => new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 2.2), std('#2fc77a', { transparent: true, opacity: 0.75, emissive: '#2fc77a', emissiveIntensity: 0.3 })),
    soap: () => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(2.4, 24), std('#bfe9ff', { transparent: true, opacity: 0.8, roughness: 0.05 }));
      m.rotation.x = -Math.PI / 2;
      return m;
    },
    top: () => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.3, 12), std('#f08a3c', { emissive: '#f08a3c', emissiveIntensity: 0.3 }));
      body.rotation.x = Math.PI;
      body.position.y = 0.75;
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.12, 6, 20), std('#ffe14d'));
      band.rotation.x = Math.PI / 2;
      band.position.y = 1.2;
      g.add(body, band);
      return g;
    },
    snowball: () => new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), std('#ffffff', { roughness: 0.8, emissive: '#bfe9ff', emissiveIntensity: 0.15 })),
    balloon: () => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.75, 16, 12), std('#ff7a1a'));
      m.scale.y = 1.2;
      return m;
    },
  };
  const pools = Object.fromEntries(Object.keys(kinds).map((k) => [k, []]));
  return (things, clock) => {
    const used = Object.fromEntries(Object.keys(kinds).map((k) => [k, 0]));
    for (const t of things) {
      const pool = pools[t.kind];
      if (!pool) continue;
      let m = pool[used[t.kind]++];
      if (!m) {
        m = kinds[t.kind]();
        m.traverse((o) => { o.castShadow = true; });
        scene.add(m);
        pool.push(m);
      }
      m.visible = true;
      const bob = t.kind === 'balloon' ? 0 : 0.05;
      m.position.set(t.x, t.y + bob, t.z);
      if (t.kind === 'jelly') {
        m.position.y = t.y + 0.9;
        m.scale.set(1 + Math.sin(clock * 9 + t.x) * 0.06, 1 - Math.sin(clock * 9 + t.x) * 0.06, 1 + Math.sin(clock * 9 + t.x) * 0.06);
      } else if (t.kind === 'soap') m.position.y = t.y + 0.06;
      else if (t.kind === 'top') m.rotation.y = clock * 30;
      else if (t.kind === 'snowball') {
        m.scale.setScalar(t.r);
        m.position.y = t.y + t.r;
        m.rotation.x = t.age * 8;
      } else if (t.kind === 'gumdrop') m.rotation.y = t.age;
    }
    for (const k of Object.keys(pools)) for (let i = used[k]; i < pools[k].length; i++) pools[k][i].visible = false;
  };
}

// Everything the track is made of, built once per map: sky, ground, road, ramps and scenery.
// The props (trees, rocks, ...) are modelled in Blender: see art/build_props.py and assets/.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ROAD, WALL, LOOP_HALF_WIDTH, PAD } from './track.js';

export const SUN = new THREE.Vector3(32, 40, -26).normalize(); // direction the sunlight comes from

// The colours the game paints "tint" materials with. Keep in step with TINTS in art/build_props.py.
const TINTS = {
  tint_leaf: ['#3ddc2f', '#14b85a', '#a6e22e', '#ff9f1c', '#ff4f3a'],
  tint_pine: ['#0fa88a', '#138a4e', '#1fbfa8', '#2e7d32'],
  tint_frond: ['#4cd137', '#2ecc71', '#a3e635'],
  tint_birch: ['#ffe600', '#c6f432', '#ffb400'],
  tint_cypress: ['#0b7d3b', '#15965a', '#0e6e4f'],
  tint_blossom: ['#ff6ec7', '#ff2d95', '#ffd1ec', '#c77dff'],
  tint_bush: ['#2bd45a', '#18b04a', '#7ee03a'],
  tint2_flower: ['#ff3d8b', '#ffe14d', '#ffffff', '#b16cff'],
  tint_rock: ['#b9a7c9', '#c7b299', '#9fb4c8', '#d0c4d8'],
  tint_cap: ['#ff2a3a', '#ff7a00', '#a855f7', '#2f80ff', '#ffcc00'],
  tint_balloon: ['#ff2d55', '#ffcc00', '#00c2ff', '#7c4dff', '#00e676', '#ff6d00'],
  tint_petal: ['#ffe600', '#ff4fa3', '#ffffff', '#a66bff', '#ff8a00'],
};

// Each map has a look. weights: how often each prop appears.
export const BIOMES = {
  meadow: {
    sky: ['#0a6cff', '#5cc8ff', '#fff2cf'], // top, middle, horizon
    grass: ['#3ccf3c', '#2cb53a', '#62e04a', '#86e83c'],
    shoulder: '#2a9e3a',
    road: '#55516d',
    far: ['#2fae5a', '#3fc1a0', '#6b8cff', '#9a6bff'],
    props: { tree_round: 4, tree_blossom: 2, tree_pine: 1, mushroom: 1.2, bush: 3, flowers: 7, rock: 1, balloon: 0.25 },
  },
  forest: {
    sky: ['#0757d6', '#47b5ff', '#e9fbff'],
    grass: ['#22b14c', '#179443', '#3ccc52', '#5bd34a'],
    shoulder: '#178a3c',
    road: '#4f4c63',
    far: ['#13804b', '#1f9e6e', '#2c6fd6', '#5a5fd8'],
    props: { tree_pine: 4, tree_birch: 2.5, tree_cypress: 2, tree_round: 1.5, bush: 3, rock: 1.5, flowers: 4, mushroom: 0.8 },
  },
  canyon: {
    sky: ['#0b5cf0', '#41b7ff', '#ffe2b8'],
    grass: ['#ffad4d', '#f79a3c', '#ffc46b', '#f2874a'],
    shoulder: '#e07a3a',
    road: '#57506a',
    far: ['#e2573b', '#f0763f', '#c94a4a', '#ff9a52'],
    buttes: true,
    props: { tree_palm: 3, tree_cypress: 0.8, rock: 4, bush: 1.4, flowers: 1.5, tree_blossom: 0.3 },
  },
};

const PROP_NAMES = ['tree_round', 'tree_pine', 'tree_palm', 'tree_birch', 'tree_cypress', 'tree_blossom',
  'bush', 'rock', 'mushroom', 'flowers', 'cloud', 'balloon'];
const TALL = new Set(['tree_round', 'tree_pine', 'tree_palm', 'tree_birch', 'tree_cypress', 'tree_blossom', 'balloon']);

// --- Loading the Blender props ---

// Every part of a prop becomes one plain geometry: position, normal, color and tintMask
// (1 where the game recolours it). Then all props can share one material and one draw call.
function plainPart(mesh, toNode) {
  const src = mesh.geometry.clone().applyMatrix4(toNode);
  const n = src.attributes.position.count;
  const mat = mesh.material;
  const tint = mat.name in TINTS;
  const base = tint ? new THREE.Color(1, 1, 1) : mat.color;
  const col = new Float32Array(n * 3);
  const shade = src.attributes.color;
  for (let i = 0; i < n; i++) {
    const s = shade ? shade.getX(i) : 1; // the baked light-to-dark shading
    col[i * 3] = base.r * s;
    col[i * 3 + 1] = base.g * s;
    col[i * 3 + 2] = base.b * s;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(src.attributes.position.array.slice(), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(src.attributes.normal.array.slice(), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('tintMask', new THREE.Float32BufferAttribute(new Float32Array(n).fill(tint ? 1 : 0), 1));
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(src.index.array), 1));
  return { geometry: g, tint: tint ? mat.name : null };
}

function mergeParts(parts) {
  const out = new THREE.BufferGeometry();
  let vertices = 0;
  const index = [];
  for (const { geometry: g } of parts) {
    for (const i of g.index.array) index.push(i + vertices);
    vertices += g.attributes.position.count;
  }
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['tintMask', 1]]) {
    const arr = new Float32Array(vertices * size);
    let at = 0;
    for (const { geometry: g } of parts) {
      arr.set(g.attributes[name].array, at);
      at += g.attributes[name].array.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  out.setIndex(index);
  out.computeBoundingSphere();
  return out;
}

// Returns { name: [{ geometry, tint }, ...one per variant] }.
export async function loadProps() {
  const loader = new GLTFLoader();
  const props = {};
  await Promise.all(PROP_NAMES.map(async (name) => {
    const gltf = await loader.loadAsync(`assets/${name}.glb`);
    gltf.scene.updateMatrixWorld(true);
    props[name] = gltf.scene.children
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((node) => {
        const parts = [];
        const toNode = new THREE.Matrix4();
        const inverse = node.matrixWorld.clone().invert();
        node.traverse((o) => {
          if (o.isMesh) parts.push(plainPart(o, toNode.multiplyMatrices(inverse, o.matrixWorld)));
        });
        return { geometry: mergeParts(parts), tint: parts.find((p) => p.tint)?.tint || null };
      });
  }));
  return props;
}

// One material for every prop: vertex colours, recoloured per copy where tintMask is 1, and swaying in the wind.
export const wind = { value: 0 };
function propMaterial(options = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, ...options });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind;
    shader.vertexShader = `attribute float tintMask;\nuniform float uWind;\n${shader.vertexShader}`
      .replace('#include <color_vertex>', THREE.ShaderChunk.color_vertex
        .replace('vColor.xyz *= batchingColor.xyz;', 'vColor.xyz *= mix(vec3(1.0), batchingColor.xyz, tintMask);'))
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_BATCHING
          float phase = batchingMatrix[3].x * 0.07 + batchingMatrix[3].z * 0.05;
          float bend = max(0.0, position.y - 2.0) * tintMask;
          transformed.x += sin(uWind * 1.7 + phase) * 0.035 * bend;
          transformed.z += cos(uWind * 1.3 + phase) * 0.03 * bend;
        #endif`);
  };
  return m;
}

// All placed props in one BatchedMesh. items: [{ name, variant, x, y, z, turn, scale, tint }]
function batchProps(props, items, { shadows = true, ...materialOptions } = {}) {
  if (!items.length) return null;
  const used = new Map();
  let vertices = 0;
  let indices = 0;
  for (const it of items) {
    const key = `${it.name}/${it.variant}`;
    if (used.has(key)) continue;
    const g = props[it.name][it.variant].geometry;
    used.set(key, g);
    vertices += g.attributes.position.count;
    indices += g.index.count;
  }
  const mesh = new THREE.BatchedMesh(items.length, vertices, indices, propMaterial(materialOptions));
  const ids = new Map();
  for (const [key, g] of used) ids.set(key, mesh.addGeometry(g));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const color = new THREE.Color();
  for (const it of items) {
    const id = mesh.addInstance(ids.get(`${it.name}/${it.variant}`));
    q.setFromAxisAngle(up, it.turn);
    m.compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(it.scale, it.scale * (it.stretch || 1), it.scale));
    mesh.setMatrixAt(id, m);
    const tint = props[it.name][it.variant].tint;
    const palette = TINTS[tint] || ['#ffffff'];
    mesh.setColorAt(id, color.set(palette[it.tint % palette.length]));
  }
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  mesh.userData.items = items; // so an exporter can rebuild them as plain meshes
  mesh.userData.props = props;
  return mesh;
}
export { TINTS };

// --- Small helpers ---

function random(seed) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// Smooth random hills between 0 and 1, for large patches of colour.
function valueNoise(x, z) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fz = z - zi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash2(xi, zi);
  const b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1);
  const d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function canvasTexture(size, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function speckle(g, size, colors, count, maxR) {
  const rnd = random(size + count);
  for (let i = 0; i < count; i++) {
    g.fillStyle = colors[i % colors.length];
    g.globalAlpha = 0.25 + rnd() * 0.5;
    g.beginPath();
    g.arc(rnd() * size, rnd() * size, 0.5 + rnd() * maxR, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

// Spots near the road, quickly: a grid of road samples.
function roadIndex(track) {
  const CELL = 16;
  const grid = new Map();
  track.samples.forEach((p, i) => {
    const key = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(i);
  });
  // Distance to the middle of the nearest road, up to `reach` metres (Infinity beyond that).
  return (x, z, reach = 48) => {
    let best = Infinity;
    const r = Math.ceil(reach / CELL);
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    for (let i = -r; i <= r; i++) {
      for (let j = -r; j <= r; j++) {
        for (const k of grid.get(`${cx + i},${cz + j}`) || []) {
          const p = track.samples[k];
          best = Math.min(best, (p.x - x) ** 2 + (p.z - z) ** 2);
        }
      }
    }
    return Math.sqrt(best);
  };
}

// Height of the road surface, or NaN where there is no road (over a canyon).
// Kickers, ramps, mega ramps and canyon launch ramps are their own meshes on top of flat road.
function roadHeight(track) {
  return (at) => {
    const r = track.ramps.find((q) => at >= q.at && at <= q.at + q.length);
    if (!r) return 0;
    if (r.type === 'canyon') {
      const d = at - r.at;
      if (d < r.launch) return 0;
      if (d < r.launch + r.gap) return NaN;
      return track.groundAt(at);
    }
    return r.type === 'whoops' || r.type === 'cliff' ? track.groundAt(at) : 0;
  };
}

// The canyons under the big jumps, as rectangles: centre, along-road and across directions, half sizes.
function canyons(track) {
  return track.ramps.filter((r) => r.type === 'canyon').map((r) => {
    const mid = r.at + r.launch + r.gap / 2;
    const p = track.pointAt(mid);
    // As wide as the land allows: stop well short of any other stretch of road.
    let across = 220;
    for (let at = 0; at < track.length; at += 4) {
      const d = Math.abs(((at - mid) % track.length + track.length * 1.5) % track.length - track.length / 2);
      if (d < r.gap / 2 + r.launch + 40) continue; // this jump's own road
      const q = track.pointAt(at);
      const dx = q.x - p.x;
      const dz = q.z - p.z;
      if (Math.abs(dx * p.tx + dz * p.tz) > r.gap / 2 + 30) continue;
      across = Math.min(across, Math.abs(dx * -p.tz + dz * p.tx) - 30);
    }
    return { x: p.x, z: p.z, tx: p.tx, tz: p.tz, along: r.gap / 2, across: Math.max(across, 40), depth: r.depth, r };
  });
}
const inCanyon = (list, x, z, margin = 0) => list.some((c) => {
  const dx = x - c.x;
  const dz = z - c.z;
  return Math.abs(dx * c.tx + dz * c.tz) < c.along + margin && Math.abs(dx * -c.tz + dz * c.tx) < c.across + margin;
});

// A strip that follows the track. shape(p, y) gives [[side, height], ...] across the road;
// colorAt(i, k) gives a colour for sample i and band k, or null for a gap.
function strip(track, shape, colorAt, { vScale = 0, heightAt, material }) {
  const pos = [];
  const col = [];
  const uv = [];
  const color = new THREE.Color();
  const n = track.samples.length;
  for (let i = 0; i < n; i++) {
    const a = track.samples[i];
    const b = track.samples[(i + 1) % n];
    const ya = heightAt(a.at);
    const yb = heightAt(i + 1 < n ? b.at : 0);
    if (Number.isNaN(ya) || Number.isNaN(yb)) continue; // no road over a canyon
    const sa = shape(a, ya);
    const sb = shape(b, yb);
    const va = a.at / (vScale || 1);
    const vb = (i + 1 < n ? b.at : track.length) / (vScale || 1);
    for (let k = 0; k < sa.length - 1; k++) {
      const hex = colorAt(i, k, ya);
      if (hex === null) continue;
      color.set(hex);
      const corners = [
        [a, sa[k], va, k], [a, sa[k + 1], va, k + 1], [b, sb[k], vb, k], [b, sb[k + 1], vb, k + 1],
      ];
      for (const idx of [0, 2, 1, 1, 2, 3]) {
        const [p, [side, h], v, kk] = corners[idx];
        pos.push(p.x + p.rx * side, h, p.z + p.rz * side);
        col.push(color.r, color.g, color.b);
        uv.push(kk / (sa.length - 1), v);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  material.side = THREE.DoubleSide; // the bands are wound both ways, depending on the side of the road
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return mesh;
}

// --- The sky ---

export function buildSky(biome) {
  const [top, mid, horizon] = biome.sky.map((h) => new THREE.Color(h));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      top: { value: top }, mid: { value: mid }, horizon: { value: horizon },
      ground: { value: new THREE.Color(biome.grass[1]).multiplyScalar(0.6) },
      sun: { value: SUN }, sunColor: { value: new THREE.Color('#fff1c4') },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww; // always at the far end
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 top, mid, horizon, ground, sun, sunColor;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.25, h));
        col = mix(col, top, smoothstep(0.25, 0.9, h));
        col = mix(col, ground, smoothstep(0.0, -0.08, h));
        float s = max(dot(d, sun), 0.0);
        col += sunColor * (pow(s, 6.0) * 0.25 + pow(s, 80.0) * 0.8);
        col += sunColor * smoothstep(0.9990, 0.9994, s) * 6.0; // the sun itself, bright enough to glow
        gl_FragColor = vec4(col, 1.0);
      }`,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), material);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  return sky;
}

// --- The whole world for one map ---

export function buildWorld(track, props, biomeName = 'meadow') {
  const biome = BIOMES[biomeName] || BIOMES.meadow;
  const world = new THREE.Group();
  const near = roadIndex(track);
  const heightAt = roadHeight(track);
  const xs = track.samples.map((p) => p.x);
  const zs = track.samples.map((p) => p.z);
  const box = { left: Math.min(...xs) - 90, right: Math.max(...xs) + 90, back: Math.min(...zs) - 90, front: Math.max(...zs) + 90 };
  const center = [(box.left + box.right) / 2, (box.back + box.front) / 2];
  const radius = Math.hypot(box.right - box.left, box.front - box.back) / 2;

  const holes = canyons(track);
  world.add(buildGround(box, biome, holes));
  for (const c of holes) world.add(buildCanyon(c, props));
  buildRoad(world, track, biome, heightAt);
  buildBarriers(world, track, near, heightAt);
  for (const r of track.ramps) {
    if (['kicker', 'ramp', 'mega', 'curve'].includes(r.type)) world.add(buildRamp(track, r));
    if (r.type === 'canyon') {
      world.add(buildRamp(track, { ...r, length: r.launch, type: 'canyon' }));
      world.add(endFace(track, r.at + r.launch + r.gap + 0.6, r.landHeight + 0.03, '#b85d40', 0.6));
    }
  }
  const pads = buildPads(track, heightAt);
  world.add(pads);
  world.userData.pads = pads.userData.texture;
  for (const at of track.loops) world.add(buildLoop(track, at));
  world.add(buildStartGate(track, props));
  world.add(buildFar(center, radius, biome));
  const scenery = batchProps(props, scatter(track, near, box, biome, holes));
  if (scenery) world.add(scenery);

  // Clouds drift slowly round the map.
  const clouds = new THREE.Group();
  const rnd = random(99);
  const puffs = Array.from({ length: Math.round(18 + radius / 40) }, (_, i) => {
    const a = rnd() * Math.PI * 2;
    const d = radius * (0.2 + rnd() * 1.3);
    return {
      name: 'cloud', variant: i % 5, x: Math.cos(a) * d, y: 70 + rnd() * 70, z: Math.sin(a) * d,
      turn: rnd() * 6, scale: 2.5 + rnd() * 3, tint: 0,
    };
  });
  const cloudMesh = batchProps(props, puffs, { shadows: false, fog: false, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.35 });
  clouds.add(cloudMesh);
  clouds.position.set(center[0], 0, center[1]);
  world.add(clouds);
  world.userData.clouds = clouds;
  return world;
}

function buildGround(box, biome, holes) {
  const wide = box.right - box.left + 1400;
  const deep = box.front - box.back + 1400;
  const segs = 96;
  const geo = new THREE.PlaneGeometry(wide, deep, segs, segs);
  geo.rotateX(-Math.PI / 2);
  geo.translate((box.left + box.right) / 2, 0, (box.back + box.front) / 2);
  // Big soft patches of colour, so the ground never looks like one flat sheet.
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const a = new THREE.Color(biome.grass[0]);
  const b = new THREE.Color(biome.grass[2]);
  const c = new THREE.Color(biome.grass[1]);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    tmp.copy(a).lerp(b, valueNoise(x / 90, z / 90)).lerp(c, valueNoise(x / 37 + 9, z / 37) * 0.6);
    col.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const map = canvasTexture(256, (g, s) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, s, s);
    speckle(g, s, ['#d8d8d8', '#ffffff', '#e8e8e8', '#c4c4c4'], 1600, 2.2);
  }, [wide / 9, deep / 9]);
  const material = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.95 });
  if (holes.length) {
    // Cut the canyons out of the ground.
    const rects = holes.slice(0, 8).map((c) => new THREE.Vector4(c.x, c.z, c.tx, c.tz));
    const sizes = holes.slice(0, 8).map((c) => new THREE.Vector2(c.along, c.across));
    while (rects.length < 8) { rects.push(new THREE.Vector4(1e9, 1e9, 1, 0)); sizes.push(new THREE.Vector2(0, 0)); }
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uHoles = { value: rects };
      shader.uniforms.uSizes = { value: sizes };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vGround;\nuniform vec4 uHoles[8];\nuniform vec2 uSizes[8];')
        .replace('void main() {', `void main() {
          for (int i = 0; i < 8; i++) {
            vec2 d = vGround - uHoles[i].xy;
            vec2 t = uHoles[i].zw;
            if (abs(dot(d, t)) < uSizes[i].x && abs(dot(d, vec2(-t.y, t.x))) < uSizes[i].y) discard;
          }`);
    };
  }
  const ground = new THREE.Mesh(geo, material);
  ground.name = 'ground';
  ground.receiveShadow = true;
  return ground;
}

function buildRoad(world, track, biome, heightAt) {
  const asphalt = canvasTexture(256, (g, s) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, s, s);
    speckle(g, s, ['#cfcfd8', '#f4f4ff', '#bdbdc8'], 2400, 1.4);
    // Worn racing lines where the wheels go.
    for (const x of [0.28, 0.72]) {
      const grad = g.createLinearGradient((x - 0.08) * s, 0, (x + 0.08) * s, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.5, 'rgba(40,30,60,0.12)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, s, s);
    }
  });
  const road = new THREE.MeshStandardMaterial({ map: asphalt, vertexColors: true, roughness: 0.82 });
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  const lift = (y) => (p, h) => y.map(([side, dy]) => [side, h + dy]);

  world.add(strip(track, lift([[-ROAD, 0.03], [ROAD, 0.03]]), () => biome.road, { vScale: 14, heightAt, material: road }));
  // Dashed middle line and solid edge lines
  world.add(strip(track, lift([[-0.22, 0.05], [0.22, 0.05]]), (i) => (i % 12 < 6 ? '#ffffff' : null), { heightAt, material: paint }));
  for (const s of [-1, 1]) {
    world.add(strip(track, lift([[s * (ROAD - 0.55), 0.05], [s * (ROAD - 0.3), 0.05]]), () => '#ffffff', { heightAt, material: paint }));
    // Raised kerbs: red and white blocks with a sloped inner edge
    const kerb = s < 0
      ? [[-(ROAD + 0.9), 0.04], [-(ROAD + 0.75), 0.16], [-(ROAD + 0.15), 0.16], [-ROAD, 0.04]]
      : [[ROAD, 0.04], [ROAD + 0.15, 0.16], [ROAD + 0.75, 0.16], [ROAD + 0.9, 0.04]];
    world.add(strip(track, lift(kerb), (i) => (i % 6 < 3 ? '#ff2848' : '#ffffff'), { heightAt, material: paint }));
    // Where the road is raised up, it needs ground on each side and a rocky bank down to the floor.
    const shoulder = s < 0 ? [[-(WALL + 1.2), 0.02], [-(ROAD + 0.9), 0.02]] : [[ROAD + 0.9, 0.02], [WALL + 1.2, 0.02]];
    world.add(strip(track, lift(shoulder), (i, k, h) => (h > 0.05 ? biome.shoulder : null), { heightAt, material: paint }));
    const bank = (p, h) => {
      const out = WALL + 1.2 + h * 0.7;
      return s < 0 ? [[-out, -0.5], [-(WALL + 1.2), h]] : [[WALL + 1.2, h], [out, -0.5]];
    };
    world.add(strip(track, bank, (i, k, h) => (h > 0.05 ? (i % 10 < 5 ? '#c96b4a' : '#b85d40') : null),
      { heightAt, material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }) }));
  }
  // The cliff face where a raised road ends.
  for (const r of track.ramps.filter((q) => q.type === 'cliff')) {
    const h = track.groundAt(r.at + r.length - 0.01);
    world.add(endFace(track, r.at + r.length - 0.6, h, '#b85d40', 0));
    // Chevrons warning that the edge is coming
    world.add(stripeBoard(track, r.at + r.length - 3, h + 0.2));
  }

  // Start line
  const start = track.samples[0];
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(ROAD * 2, 2.6),
    new THREE.MeshStandardMaterial({ map: checker('#ffffff', '#1a1626', [8, 1]), roughness: 0.6 }),
  );
  line.rotation.set(-Math.PI / 2, 0, Math.atan2(start.tx, start.tz));
  line.position.set(start.x, 0.07, start.z);
  line.receiveShadow = true;
  world.add(line);
}

// A rock wall across the road's full width, from the floor up to height h.
function endFace(track, at, h, color, base) {
  const p = track.pointAt(at);
  const face = new THREE.Mesh(
    new THREE.BoxGeometry((WALL + 1.2) * 2, h + base, 1.2),
    new THREE.MeshStandardMaterial({ color, roughness: 0.95 }),
  );
  face.position.set(p.x, (h - base) / 2, p.z);
  face.rotation.y = Math.atan2(p.tx, p.tz);
  face.castShadow = face.receiveShadow = true;
  return face;
}

function stripeBoard(track, at, y) {
  const p = track.pointAt(at);
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(ROAD * 2, 1.4),
    new THREE.MeshStandardMaterial({ map: chevrons('#ffe600', '#1a1626', 'up'), roughness: 0.5, emissive: '#ffe600', emissiveIntensity: 0.2 }),
  );
  board.rotation.set(-Math.PI / 2, 0, Math.atan2(p.tx, p.tz));
  board.position.set(p.x, y - 0.12, p.z);
  board.receiveShadow = true;
  return board;
}

function checker(a, b, repeat) {
  return canvasTexture(64, (g) => {
    g.fillStyle = a;
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = b;
    g.fillRect(0, 0, 32, 32);
    g.fillRect(32, 32, 32, 32);
  }, repeat);
}

function chevrons(a, b) {
  return canvasTexture(128, (g, s) => {
    g.fillStyle = b;
    g.fillRect(0, 0, s, s);
    g.fillStyle = a;
    for (const y0 of [0, s / 2]) {
      g.beginPath();
      g.moveTo(s * 0.1, y0 + s * 0.42);
      g.lineTo(s * 0.5, y0 + s * 0.12);
      g.lineTo(s * 0.9, y0 + s * 0.42);
      g.lineTo(s * 0.9, y0 + s * 0.3);
      g.lineTo(s * 0.5, y0);
      g.lineTo(s * 0.1, y0 + s * 0.3);
      g.closePath();
      g.fill();
    }
  }, [3, 1]);
}

// Padded barrier blocks along both sides, except where another piece of road is in the way.
function buildBarriers(world, track, near, heightAt) {
  const spots = [];
  const n = track.samples.length;
  for (let i = 0; i < n; i += 2) {
    const p = track.samples[i];
    for (const s of [-1, 1]) {
      const x = p.x + p.rx * s * (WALL + 0.6);
      const z = p.z + p.rz * s * (WALL + 0.6);
      const h = heightAt(p.at);
      if (Number.isNaN(h)) continue; // nothing to stand on over a canyon
      if (near(x, z, 32) > WALL) spots.push([x, Math.max(h, track.groundAt(p.at)), z, Math.atan2(p.tx, p.tz), i]);
    }
  }
  // Extra bumpers where the road narrows before a loop
  const balls = [];
  for (const loop of track.loops) {
    for (let at = loop - 58; at < loop; at += 3) {
      const p = track.pointAt(at);
      track.funnelAt(at).forEach((side, k) => {
        const s = side + (k ? 2 : -2);
        if (Math.abs(s) < WALL) balls.push([p.x + p.rx * s, p.z + p.rz * s]);
      });
    }
  }
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const blocks = new THREE.InstancedMesh(new RoundedBoxGeometry(0.9, 1.1, 2.5, 3, 0.3),
    new THREE.MeshStandardMaterial({ roughness: 0.45 }), spots.length);
  spots.forEach(([x, y, z, turn, i], k) => {
    dummy.position.set(x, y + 0.55, z);
    dummy.rotation.set(0, turn, 0);
    dummy.updateMatrix();
    blocks.setMatrixAt(k, dummy.matrix);
    blocks.setColorAt(k, color.set(Math.floor(i / 4) % 2 ? '#ffffff' : '#ff2848'));
  });
  blocks.castShadow = blocks.receiveShadow = true;
  world.add(blocks);

  const bumpers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.9, 16, 12),
    new THREE.MeshStandardMaterial({ roughness: 0.35 }), balls.length);
  balls.forEach(([x, z], k) => {
    dummy.position.set(x, 0.6, z);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    bumpers.setMatrixAt(k, dummy.matrix);
    bumpers.setColorAt(k, color.set(k % 4 < 2 ? '#00c2ff' : '#ffffff'));
  });
  bumpers.castShadow = true;
  world.add(bumpers);
}

// Kicker, ramp or mega ramp: a solid wedge with glowing arrows on top.
const RAMP_LOOK = {
  kicker: { top: '#ffe600', arrows: '#1a1626', side: '#d9a600' },
  ramp: { top: '#00d5ff', arrows: '#ffffff', side: '#0091c2' },
  mega: { top: '#ff2d95', arrows: '#ffffff', side: '#b3166a' },
  canyon: { top: '#ff6a00', arrows: '#ffffff', side: '#b84300' },
  curve: { top: '#7c3aff', arrows: '#7cff4d', side: '#4b1fb0' },
};

function buildRamp(track, r) {
  const look = RAMP_LOOK[r.type];
  const SLICES = r.type === 'mega' || r.type === 'canyon' || r.type === 'curve' ? 32 : 14;
  const top = [];
  const topUv = [];
  const side = [];
  const edge = (i) => {
    const at = r.at + (r.length * i) / SLICES;
    const p = track.pointAt(at);
    const y = track.groundAt(Math.min(at, r.at + r.length - 0.001)) + 0.1;
    return [-1, 1].map((s) => [p.x + p.rx * s * WALL, y, p.z + p.rz * s * WALL]);
  };
  const floor = ([x, , z]) => [x, 0, z];
  const quad = (list, a, b, c, d) => list.push(...a, ...c, ...b, ...b, ...c, ...d);
  for (let i = 0; i < SLICES; i++) {
    const [a, b] = edge(i);
    const [c, d] = edge(i + 1);
    quad(top, a, b, c, d);
    const v0 = (i / SLICES) * (r.length / 6);
    const v1 = ((i + 1) / SLICES) * (r.length / 6);
    topUv.push(0, v0, 0, v1, 1, v0, 1, v0, 0, v1, 1, v1);
    quad(side, floor(a), a, floor(c), c);
    quad(side, b, floor(b), d, floor(d));
  }
  const [l, rr] = edge(SLICES);
  quad(side, l, rr, floor(l), floor(rr));

  const group = new THREE.Group();
  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute('position', new THREE.Float32BufferAttribute(top, 3));
  topGeo.setAttribute('uv', new THREE.Float32BufferAttribute(topUv, 2));
  topGeo.computeVertexNormals();
  const arrows = chevrons(look.arrows, look.top);
  arrows.repeat.set(3, 1);
  const topMesh = new THREE.Mesh(topGeo, new THREE.MeshStandardMaterial({
    map: arrows, roughness: 0.4, side: THREE.DoubleSide, emissive: look.top, emissiveIntensity: 0.25,
  }));
  const sideGeo = new THREE.BufferGeometry();
  sideGeo.setAttribute('position', new THREE.Float32BufferAttribute(side, 3));
  sideGeo.computeVertexNormals();
  const sideMesh = new THREE.Mesh(sideGeo, new THREE.MeshStandardMaterial({ color: look.side, roughness: 0.5, side: THREE.DoubleSide }));
  for (const m of [topMesh, sideMesh]) {
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  // Glowing light bars along the top edges of the big ones
  if (r.type !== 'kicker') {
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(look.top).multiplyScalar(3) });
    for (const k of [0, 1]) {
      const pts = [];
      for (let i = 0; i <= SLICES; i++) pts.push(new THREE.Vector3(...edge(i)[k]).add(new THREE.Vector3(0, 0.12, 0)));
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), SLICES * 2, 0.16, 6), glow));
    }
  }
  return group;
}

// A candy-striped loop, with glowing rails along both sides.
function buildLoop(track, at) {
  const SLICES = 120;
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
    const band = (from, to, hex) => quad(
      track.loopPoint(at, a, from), track.loopPoint(at, a, to),
      track.loopPoint(at, b, from), track.loopPoint(at, b, to), hex);
    band(-w, w, i % 10 < 5 ? '#ff2d95' : '#ffffff');
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const group = new THREE.Group();
  // Lit only by itself, so the stripes stay bright upside down.
  const track3 = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  track3.castShadow = true;
  group.add(track3);
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color('#b16cff').multiplyScalar(3.5) });
  for (const s of [-w - 0.3, w + 0.3]) {
    const pts = [];
    for (let i = 0; i <= 64; i++) {
      const p = track.loopPoint(at, (i / 64) * Math.PI * 2, s);
      pts.push(new THREE.Vector3(p.x, p.y + 0.3, p.z));
    }
    const rail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.22, 8), glow);
    group.add(rail);
  }
  return group;
}

function buildStartGate(track, props) {
  const p = track.samples[0];
  const gate = new THREE.Group();
  const paint = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.4, ...extra });
  for (const s of [-1, 1]) {
    const pillar = new THREE.Mesh(new RoundedBoxGeometry(1.4, 9, 1.4, 3, 0.35), paint('#ff2d95'));
    pillar.position.set(s * (WALL + 1.6), 4.5, 0);
    pillar.castShadow = true;
    gate.add(pillar);
  }
  const banner = canvasTexture(1024, (g, s) => {
    g.fillStyle = '#1a1626';
    g.fillRect(0, 0, s, s);
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 32; i++) for (let k = 0; k < 2; k++) if ((i + k) % 2) g.fillRect(i * 32, k * 32 + (s / 2 - 96), 32, 32);
    for (let i = 0; i < 32; i++) for (let k = 0; k < 2; k++) if ((i + k) % 2) g.fillRect(i * 32, k * 32 + (s / 2 + 32), 32, 32);
    g.font = '900 96px ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#ffe600';
    g.fillText('WOBBLE RACERS', s / 2, s / 2);
  });
  banner.wrapS = banner.wrapT = THREE.ClampToEdgeWrapping;
  banner.repeat.set(1, 0.25);
  banner.offset.set(0, 0.375);
  const bar = new THREE.Mesh(new THREE.BoxGeometry((WALL + 1.6) * 2 + 1.4, 2.4, 0.8),
    [paint('#ff2d95'), paint('#ff2d95'), paint('#ff2d95'), paint('#ff2d95'),
      paint('#ffffff', { map: banner, emissive: '#ffffff', emissiveMap: banner, emissiveIntensity: 0.35 }),
      paint('#ffffff', { map: banner, emissive: '#ffffff', emissiveMap: banner, emissiveIntensity: 0.35 })]);
  bar.position.y = 9.2;
  bar.castShadow = true;
  gate.add(bar);
  // Balloons tied to the pillars
  const balloons = [];
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      balloons.push({ name: 'balloon', variant: (k + (s > 0 ? 2 : 0)) % 5, x: s * (WALL + 1.6 + k * 0.8), y: 4 + k, z: (k - 1) * 0.8, turn: k, scale: 1, tint: k * 2 + (s > 0 ? 1 : 0) });
    }
  }
  gate.add(batchProps(props, balloons));
  gate.position.set(p.x, 0, p.z);
  gate.rotation.y = Math.atan2(p.tx, p.tz);
  return gate;
}

// Far away: rolling hills, or red rock towers in the canyon.
function buildFar(center, radius, biome) {
  const group = new THREE.Group();
  const rnd = random(31);
  const colors = biome.far.map((h) => new THREE.Color(h));
  const count = 60;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rnd() * 0.08;
    const d = radius + 140 + rnd() * 260;
    let mesh;
    if (biome.buttes) {
      const h = 40 + rnd() * 90;
      const r = 25 + rnd() * 45;
      const geo = new THREE.CylinderGeometry(r * (0.75 + rnd() * 0.2), r, h, 9, 4);
      const pos = geo.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        const y = pos.getY(k);
        const wob = 1 + (hash2(k, i) - 0.5) * 0.25;
        if (Math.abs(y) < h / 2 - 0.01) { pos.setX(k, pos.getX(k) * wob); pos.setZ(k, pos.getZ(k) * wob); }
      }
      geo.computeVertexNormals();
      // Stripes of rock in layers
      const col = new Float32Array(pos.count * 3);
      for (let k = 0; k < pos.count; k++) {
        const c = colors[Math.floor((pos.getY(k) / h + 0.5) * 4 + i) % colors.length];
        col.set([c.r, c.g, c.b], k * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }));
      mesh.position.y = h / 2 - 2;
    } else {
      const r = 60 + rnd() * 120;
      const geo = new THREE.SphereGeometry(r, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: colors[i % colors.length], flatShading: true, roughness: 0.9 }));
      mesh.scale.y = 0.35 + rnd() * 0.5;
    }
    mesh.position.x = center[0] + Math.cos(a) * d;
    mesh.position.z = center[1] + Math.sin(a) * d;
    group.add(mesh);
  }
  return group;
}

// Where the props go: a few close to the road, most further out, never on it.
function scatter(track, near, box, biome, holes) {
  const weights = Object.entries(biome.props);
  const total = weights.reduce((s, [, w]) => s + w, 0);
  const pick = (r) => {
    let t = r * total;
    for (const [name, w] of weights) if ((t -= w) <= 0) return name;
    return weights[0][0];
  };
  const rnd = random(7);
  const items = [];
  const add = (x, z, name) => {
    const tall = TALL.has(name);
    if (inCanyon(holes, x, z, tall ? 6 : 2)) return;
    const d = near(x, z, 60);
    if (d < WALL + (tall ? 6 : 2.5)) return;
    items.push({
      name, variant: Math.floor(rnd() * 5), x, y: 0, z, turn: rnd() * Math.PI * 2,
      scale: (name === 'flowers' ? 1.4 : 1) * (0.75 + rnd() * 0.6), stretch: 0.9 + rnd() * 0.25, tint: Math.floor(rnd() * 12),
    });
  };
  // Lots along the roadside, in little clumps
  const n = track.samples.length;
  for (let i = 0; i < n; i += 3) {
    const p = track.samples[i];
    for (const s of [-1, 1]) {
      if (rnd() > 0.55) continue;
      const out = WALL + 3 + rnd() ** 1.6 * 55;
      const x = p.x + p.rx * s * out + (rnd() - 0.5) * 6;
      const z = p.z + p.rz * s * out + (rnd() - 0.5) * 6;
      const name = pick(rnd());
      add(x, z, name);
      if (name === 'flowers' || name === 'bush' || name === 'rock') add(x + (rnd() - 0.5) * 5, z + (rnd() - 0.5) * 5, name);
    }
  }
  // Thinner everywhere else, so the ground is never empty
  const area = (box.right - box.left) * (box.front - box.back);
  const wanted = Math.min(6000, Math.round(area / 260));
  for (let i = 0; i < wanted; i++) {
    const x = box.left + rnd() * (box.right - box.left);
    const z = box.back + rnd() * (box.front - box.back);
    const d = near(x, z, 60);
    if (d < 60 && rnd() < 0.5) continue;
    add(x, z, pick(rnd()));
  }
  // Palms and rocks down on the canyon floors, beside the river.
  for (const c of holes) {
    for (let i = 0; i < 70; i++) {
      const u = (rnd() * 2 - 1) * c.across * 0.9;
      const v = (rnd() < 0.5 ? -1 : 1) * (7 + rnd() * (c.along * 0.6 - 7));
      if (Math.abs(v) < 8) continue;
      items.push({
        name: rnd() < 0.55 ? 'tree_palm' : rnd() < 0.6 ? 'rock' : 'bush', variant: Math.floor(rnd() * 5),
        x: c.x + c.tx * v - c.tz * u, y: -c.depth, z: c.z + c.tz * v + c.tx * u,
        turn: rnd() * 6.3, scale: 0.9 + rnd() * 0.8, tint: Math.floor(rnd() * 12),
      });
    }
  }
  return items;
}

// The canyon under a jump: layered rock walls, a sunny floor and a river.
function buildCanyon(c, props) {
  const group = new THREE.Group();
  const layers = ['#e2573b', '#f0763f', '#ffb15a', '#c94a4a', '#ff8f4a', '#d9603f'].map((h) => new THREE.Color(h));
  const ALONG = 70; // segments along the canyon
  const DOWN = 12; // segments down each wall
  const shelf = Math.min(c.along * 0.35, 18); // how far the walls lean in at the bottom
  // Local coordinates: u along the canyon (across the road), v along the road, y up.
  const place = (u, v, y) => [c.x + c.tx * v - c.tz * u, y, c.z + c.tz * v + c.tx * u];
  const pos = [];
  const col = [];
  const tri = (a, b, d, ca, cb, cd) => { pos.push(...a, ...b, ...d); col.push(...ca, ...cb, ...cd); };
  for (const s of [-1, 1]) {
    const grid = [];
    for (let i = 0; i <= ALONG; i++) {
      const u = -c.across + (2 * c.across * i) / ALONG;
      const row = [];
      for (let k = 0; k <= DOWN; k++) {
        const t = k / DOWN;
        const y = -c.depth * t;
        const jag = k === 0 ? 0 : (valueNoise(u / 14 + s * 5, y / 6) - 0.3) * 6 * Math.sin(Math.PI * Math.min(1, t * 1.2));
        const v = s * (c.along - shelf * t ** 1.4 - jag);
        const lc = layers[Math.floor((y / -c.depth) * 9 + valueNoise(u / 60, s) * 2) % layers.length];
        const dark = 1 - 0.6 * t; // deeper is darker, so the drop reads from above
        row.push([place(u, v, y), [lc.r * dark, lc.g * dark, lc.b * (dark * 0.9 + 0.1)]]);
      }
      grid.push(row);
    }
    for (let i = 0; i < ALONG; i++) {
      for (let k = 0; k < DOWN; k++) {
        const [a, ca] = grid[i][k];
        const [b, cb] = grid[i + 1][k];
        const [d, cd] = grid[i][k + 1];
        const [e, ce] = grid[i + 1][k + 1];
        tri(a, b, d, ca, cb, cd);
        tri(b, e, d, cb, ce, cd);
      }
    }
  }
  // End walls, so you cannot see out of the canyon's sides.
  for (const s of [-1, 1]) {
    const u = s * c.across;
    const top = [place(u, -c.along, 0), place(u, c.along, 0)];
    const bot = [place(u, -c.along + shelf, -c.depth), place(u, c.along - shelf, -c.depth)];
    const k = [layers[0].r, layers[0].g, layers[0].b];
    tri(top[0], top[1], bot[0], k, k, k);
    tri(top[1], bot[1], bot[0], k, k, k);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const walls = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, side: THREE.DoubleSide }));
  walls.receiveShadow = walls.castShadow = true;
  group.add(walls);

  const floorW = (c.along - shelf) * 2;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(floorW, c.across * 2),
    new THREE.MeshStandardMaterial({ color: '#8a4a2a', roughness: 1 }));
  const river = new THREE.Mesh(new THREE.PlaneGeometry(12, c.across * 2),
    new THREE.MeshStandardMaterial({ color: '#00b4ff', roughness: 0.08, metalness: 0.1, emissive: '#0077ff', emissiveIntensity: 0.35 }));
  for (const [m, y] of [[floor, -c.depth + 0.02], [river, -c.depth + 0.3]]) {
    m.rotation.set(-Math.PI / 2, 0, Math.atan2(c.tx, c.tz) + Math.PI / 2);
    m.position.set(c.x, y, c.z);
    m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

// Boost pads: glowing arrows that scroll forwards.
function buildPads(track, heightAt) {
  const tex = chevrons('#ffffff', '#00e5ff');
  tex.repeat.set(1, 2);
  const material = new THREE.MeshStandardMaterial({
    map: tex, emissiveMap: tex, emissive: new THREE.Color('#00e5ff'), emissiveIntensity: 2.2, roughness: 0.3,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const group = new THREE.Group();
  for (const pad of track.pads) {
    const p = track.pointAt(pad.at + PAD.length / 2);
    const h = heightAt(pad.at);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(PAD.half * 2, PAD.length), material);
    m.rotation.set(-Math.PI / 2, 0, Math.atan2(p.tx, p.tz) + Math.PI);
    m.position.set(p.x + p.rx * pad.side, (Number.isNaN(h) ? 0 : h) + 0.06, p.z + p.rz * pad.side);
    m.receiveShadow = true;
    group.add(m);
  }
  group.userData.texture = tex;
  return group;
}

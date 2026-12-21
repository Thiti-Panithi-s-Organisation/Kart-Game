// Everything the track is made of, built once per map: sky, ground, road, ramps and scenery.
// The props (trees, rocks, ...) are modelled in Blender: see art/build_props.py and assets/.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ROAD, WALL, CUT, LOOP_HALF_WIDTH, PAD, TUNNEL_HEIGHT } from './track.js';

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
const SMALL = new Set(['flowers', 'bush', 'rock', 'mushroom']);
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
    const merged = (node) => {
      const parts = [];
      const toNode = new THREE.Matrix4();
      const inverse = node.matrixWorld.clone().invert();
      node.traverse((o) => {
        if (o.isMesh) parts.push(plainPart(o, toNode.multiplyMatrices(inverse, o.matrixWorld)));
      });
      return { geometry: mergeParts(parts), tint: parts.find((p) => p.tint)?.tint || null };
    };
    // Each variant has a full model, name_i, and a simple one for far away, name_i_lod.
    const nodes = gltf.scene.children;
    props[name] = nodes.filter((n) => !n.name.endsWith('_lod'))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((node) => {
        const full = merged(node);
        const far = nodes.find((n) => n.name === `${node.name}_lod`);
        return { ...full, lod: far ? merged(far).geometry : full.geometry };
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
export function batchProps(props, items, { shadows = true, ...materialOptions } = {}) {
  if (!items.length) return null;
  const used = new Map();
  let vertices = 0;
  let indices = 0;
  for (const it of items) {
    const key = `${it.name}/${it.variant}`;
    if (used.has(key)) continue;
    const { geometry, lod } = props[it.name][it.variant];
    used.set(key, [geometry, lod]);
    for (const g of new Set([geometry, lod])) {
      vertices += g.attributes.position.count;
      indices += g.index.count;
    }
  }
  const mesh = new THREE.BatchedMesh(items.length, vertices, indices, propMaterial(materialOptions));
  const ids = new Map(); // key -> [full id, far id]
  for (const [key, [g, lod]] of used) {
    const full = mesh.addGeometry(g);
    ids.set(key, [full, lod === g ? full : mesh.addGeometry(lod)]);
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const color = new THREE.Color();
  for (const it of items) {
    const id = mesh.addInstance(ids.get(`${it.name}/${it.variant}`)[0]);
    q.setFromAxisAngle(up, it.turn);
    m.compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(it.scale, it.scale * (it.stretch || 1), it.scale));
    mesh.setMatrixAt(id, m);
    const tint = props[it.name][it.variant].tint;
    const palette = TINTS[tint] || ['#ffffff'];
    mesh.setColorAt(id, color.set(palette[it.tint % palette.length]));
  }
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  mesh.sortObjects = false; // all solid: sorting thousands of props every frame buys nothing
  // Full detail close by, the simple model further out, and nothing past the reach: little props
  // vanish sooner than trees. detail (0..1) shrinks every distance, to keep within the triangle budget.
  // hidden(it) lets the caller hide props that something blocks from view.
  const reach = items.map((it) => (SMALL.has(it.name) ? 200 : it.name === 'cloud' ? Infinity : 520) * (it.scale > 2 ? 1.6 : 1));
  const pair = items.map((it) => ids.get(`${it.name}/${it.variant}`));
  const state = items.map(() => 0); // 0 full, 1 simple, 2 hidden
  // points: [[x, z], ...], every kart a screen follows. A prop is as near as the nearest of them.
  mesh.userData.cull = (points, detail = 1, hidden = () => false) => {
    items.forEach((it, i) => {
      let d2 = Infinity;
      for (const [x, z] of points) d2 = Math.min(d2, (it.x - x) ** 2 + (it.z - z) ** 2);
      const r = reach[i] * detail;
      const near = Math.min(r, 70 + 90 * detail) * (it.scale > 2 ? 1.6 : 1);
      const want = d2 > r * r || hidden(it) ? 2 : d2 > near * near ? 1 : 0;
      if (want === state[i]) return;
      if (want === 2) mesh.setVisibleAt(i, false);
      else {
        if (state[i] === 2) mesh.setVisibleAt(i, true);
        mesh.setGeometryIdAt(i, pair[i][want]);
      }
      state[i] = want;
    });
  };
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
// roads: the main track and the parts of side routes up on the surface. A narrow road counts
// as further away, by how much narrower it is, so "more than WALL" always means off every road.
function roadIndex(track, branchParts = []) {
  const CELL = 16;
  const grid = new Map();
  const points = track.samples.map((p) => ({ x: p.x, z: p.z, extra: 0 }));
  for (const { b, kind } of branchParts) {
    b.samples.forEach((p, i) => {
      if (kind[i] !== 'tunnel') points.push({ x: p.x, z: p.z, extra: WALL - b.widthAt(p.at).wall });
    });
  }
  points.forEach((p, i) => {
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
          const p = points[k];
          best = Math.min(best, Math.hypot(p.x - x, p.z - z) + p.extra);
        }
      }
    }
    return best;
  };
}

// Height of the road surface, or NaN where there is no road (over a canyon).
// Kickers, ramps, mega ramps and canyon launch ramps are their own meshes on top of flat road.
function roadHeight(track) {
  return (at) => {
    const r = track.ramps.find((q) => at >= q.at && at <= q.at + q.length);
    if (!r) return track.gapAt(at) ? NaN : track.groundAt(at); // no road over a gap you jump
    if (r.type === 'canyon') {
      const d = at - r.at;
      if (d < r.launch) return 0;
      if (d < r.launch + r.gap) return NaN;
      return track.groundAt(at);
    }
    return ['whoops', 'cliff', 'sky'].includes(r.type) ? track.groundAt(at) : 0;
  };
}

const inCanyon = (list, x, z, margin = 0) => list.some((c) => c.inside(x, z, margin));

// A strip that follows the track. shape(p, y) gives [[side, height], ...] across the road;
// colorAt(i, k) gives a colour for sample i and band k, or null for a gap.
function strip(track, shape, colorAt, { vScale = 0, heightAt, material }) {
  const color = new THREE.Color();
  const n = track.samples.length;
  material.side = THREE.DoubleSide; // the bands are wound both ways, depending on the side of the road
  const group = new THREE.Group();
  // In sections about 150 m long, so road off screen or past the fog is not drawn.
  for (let from = 0; from < n; from += SECTION) {
    const pos = [];
    const col = [];
    const uv = [];
    for (let i = from; i < Math.min(n, from + SECTION); i++) {
      if (track.closed === false && i === n - 1) break; // a side route does not join up with itself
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
    if (!pos.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = true;
    mesh.userData.section = from;
    group.add(mesh);
  }
  return group;
}

// Things drawn only within a band of distances from the kart: [from, to] in metres.
// scaled: the band shrinks with the detail level, to keep within the triangle budget.
let cullList = [];
function farAway(obj, from, to, scaled = true) {
  obj.geometry.computeBoundingSphere();
  const c = obj.geometry.boundingSphere;
  cullList.push({ obj, x: c.center.x, z: c.center.z, r: c.radius, from, to, scaled });
  return obj;
}
const ROAD_REACH = 820; // the fog is solid by 760 m
const SECTION = 125; // track samples per section, about 150 m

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
  const parts = track.branches.map((b) => ({ b, kind: branchKinds(track, b) }));
  const near = roadIndex(track, parts);
  const heightAt = roadHeight(track);
  const xs = track.samples.map((p) => p.x);
  const zs = track.samples.map((p) => p.z);
  const box = { left: Math.min(...xs) - 90, right: Math.max(...xs) + 90, back: Math.min(...zs) - 90, front: Math.max(...zs) + 90 };
  const center = [(box.left + box.right) / 2, (box.back + box.front) / 2];
  const radius = Math.hypot(box.right - box.left, box.front - box.back) / 2;

  cullList = [];
  const holes = track.canyons;
  world.add(buildGround(box, biome, holes, mineCuts(track, parts)));
  for (const c of holes) world.add(buildCanyon(c, parts));
  for (const m of track.mountains) world.add(buildMountain(track, m, biome, parts));
  for (const b of track.bridges) world.add(buildBridge(track, b, holes[b.canyon]));
  for (const at of track.arches) world.add(buildArch(track, at));
  buildRoad(world, track, biome, heightAt, parts);
  buildBarriers(world, track, near, heightAt, branchBarrierSpots(parts, near));
  for (const part of parts) buildBranch(world, track, part, biome);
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
  const scenery = batchProps(props, scatter(track, near, box, biome, holes, parts));
  if (scenery) world.add(scenery);
  const list = cullList;
  // Road sections and their far versions: cheap to switch, so done for each screen as it is drawn
  // (with split screen, a near and a far version of the same piece must never show together).
  world.userData.bands = (x, z, detail = 1) => {
    for (const e of list) {
      const d = Math.max(0, Math.hypot(e.x - x, e.z - z) - e.r);
      const k = e.scaled ? detail : 1;
      e.obj.visible = d >= e.from * k && d < e.to * k;
    }
  };
  // The props, every few frames. points: one [x, z] for each screen's kart; anything any of them
  // should see is kept. Canyon floors cannot be seen from away from the rim, so their props are
  // hidden unless a kart is close to that canyon.
  world.userData.cull = (points, detail = 1) => {
    const nearRim = holes.map((c) => points.some(([x, z]) => { const { d, hw } = c.dist(x, z); return d < hw + 90; }));
    scenery?.userData.cull(points, detail, (it) => it.floor !== undefined && !nearRim[it.floor]);
  };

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

  // The Sky Ramp: a bank of cloud round the top, and a rainbow to launch through.
  const sky = [];
  for (const r of track.ramps.filter((q) => q.type === 'sky')) {
    for (let i = 0; i < 46; i++) {
      const d = r.rise * 0.45 + rnd() * (r.length - r.rise * 0.45 + 140);
      const p = track.pointAt((r.at + d) % track.length);
      const side = (rnd() < 0.5 ? -1 : 1) * (WALL + 10 + rnd() * 70);
      const top = track.groundAt(r.at + Math.min(d, r.length - 1));
      sky.push({
        name: 'cloud', variant: i % 5, x: p.x + p.rx * side, y: top - 14 + rnd() * 24, z: p.z + p.rz * side,
        turn: rnd() * 6, scale: 1.6 + rnd() * 2.6, tint: 0,
      });
    }
    world.add(buildRainbow(track, r.at + r.length - 2, r.height + 1.4));
  }
  if (sky.length) world.add(batchProps(props, sky, { shadows: false, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.35 }));
  return world;
}

function buildGround(box, biome, holes, cuts = []) {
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
  if (holes.length || cuts.length) {
    // Cut the canyons (and the open trenches down to the mine) out of the ground with a mask:
    // white where there is no ground. Drawn a little narrower than the canyon, so the ground's
    // edge hangs over the top of the walls.
    const all = [...holes.flatMap((c) => c.samples), ...cuts.flat()];
    const pad = 80;
    const x0 = Math.min(...all.map((p) => p.x)) - pad;
    const z0 = Math.min(...all.map((p) => p.z)) - pad;
    const sx = Math.max(...all.map((p) => p.x)) + pad - x0;
    const sz = Math.max(...all.map((p) => p.z)) + pad - z0;
    const W = 2048;
    const H = 2048;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff';
    for (const p of holes.flatMap((c) => c.samples)) {
      g.beginPath();
      g.ellipse(((p.x - x0) / sx) * W, ((p.z - z0) / sz) * H, ((p.hw - 1.2) / sx) * W, ((p.hw - 1.2) / sz) * H, 0, 0, Math.PI * 2);
      g.fill();
    }
    // Trenches: one smooth ribbon each, as wide as the top of the trench at each spot.
    const px = (x) => ((x - x0) / sx) * W;
    const pz = (z) => ((z - z0) / sz) * H;
    for (const run of cuts) {
      for (let i = 1; i < run.length; i++) {
        const [a, b] = [run[i - 1], run[i]];
        g.beginPath();
        g.moveTo(px(a.x + a.rx * a.hw), pz(a.z + a.rz * a.hw));
        g.lineTo(px(b.x + b.rx * b.hw), pz(b.z + b.rz * b.hw));
        g.lineTo(px(b.x - b.rx * b.hw), pz(b.z - b.rz * b.hw));
        g.lineTo(px(a.x - a.rx * a.hw), pz(a.z - a.rz * a.hw));
        g.closePath();
        g.fill();
      }
    }
    const mask = new THREE.CanvasTexture(canvas);
    mask.generateMipmaps = false;
    mask.minFilter = THREE.LinearFilter;
    mask.flipY = false;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uMask = { value: mask };
      shader.uniforms.uMaskBox = { value: new THREE.Vector4(x0, z0, sx, sz) };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vGround;\nuniform sampler2D uMask;\nuniform vec4 uMaskBox;')
        .replace('void main() {', `void main() {
          vec2 mUv = (vGround - uMaskBox.xy) / uMaskBox.zw;
          if (all(greaterThan(mUv, vec2(0.0))) && all(lessThan(mUv, vec2(1.0))) && texture2D(uMask, mUv).r > 0.5) discard;`);
    };
  }
  const ground = new THREE.Mesh(geo, material);
  ground.name = 'ground';
  ground.receiveShadow = true;
  return ground;
}

function buildRoad(world, track, biome, heightAt, branchParts = []) {
  const parts = new THREE.Group(); // every strip, merged into a few meshes per section at the end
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

  parts.add(strip(track, lift([[-ROAD, 0.03], [ROAD, 0.03]]), () => biome.road, { vScale: 14, heightAt, material: road }));
  // Dashed middle line and solid edge lines
  parts.add(strip(track, lift([[-0.22, 0.05], [0.22, 0.05]]), (i) => (i % 12 < 6 ? '#ffffff' : null), { heightAt, material: paint }));
  for (const s of [-1, 1]) {
    parts.add(strip(track, lift([[s * (ROAD - 0.55), 0.05], [s * (ROAD - 0.3), 0.05]]), () => '#ffffff', { heightAt, material: paint }));
    // Raised kerbs: red and white blocks with a sloped inner edge
    const kerb = s < 0
      ? [[-(ROAD + 0.9), 0.04], [-(ROAD + 0.75), 0.16], [-(ROAD + 0.15), 0.16], [-ROAD, 0.04]]
      : [[ROAD, 0.04], [ROAD + 0.15, 0.16], [ROAD + 0.75, 0.16], [ROAD + 0.9, 0.04]];
    // No kerb across the mouth of a side route: you drive straight on to it there.
    const mouth = track.samples.map((p) => branchParts.some(({ b }) => {
      const n = b.nearest(p.x + p.rx * s * (ROAD + 0.45), p.z + p.rz * s * (ROAD + 0.45));
      return (n.at < 150 || n.at > b.length - 150) && n.dist < b.widthAt(n.at).wall;
    }));
    parts.add(strip(track, lift(kerb), (i) => (mouth[i] ? null : i % 6 < 3 ? '#ff2848' : '#ffffff'), { heightAt, material: paint }));
    // Where the road is raised up, it needs ground on each side and a rocky bank down to the floor.
    const shoulder = s < 0 ? [[-(WALL + 1.2), 0.02], [-(ROAD + 0.9), 0.02]] : [[ROAD + 0.9, 0.02], [WALL + 1.2, 0.02]];
    parts.add(strip(track, lift(shoulder), (i, k, h) => (h > 0.05 ? biome.shoulder : null), { heightAt, material: paint }));
    const bank = (p, h) => {
      const out = WALL + 1.2 + h * 0.7;
      return s < 0 ? [[-out, -0.5], [-(WALL + 1.2), h]] : [[WALL + 1.2, h], [out, -0.5]];
    };
    parts.add(strip(track, bank, (i, k, h) => (h > 0.05 ? (i % 10 < 5 ? '#c96b4a' : '#b85d40') : null),
      { heightAt, material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }) }));
  }
  // One mesh per material in each section: a handful of draw calls instead of dozens.
  const merged = new Map();
  parts.traverse((o) => {
    if (!o.isMesh) return;
    const key = `${o.material.uuid}/${o.userData.section}`;
    if (!merged.has(key)) merged.set(key, { material: o.material, pieces: [] });
    merged.get(key).pieces.push(o.geometry);
  });
  for (const { material, pieces } of merged.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(pieces), material);
    pieces.forEach((g) => g.dispose());
    mesh.receiveShadow = true;
    world.add(farAway(mesh, 0, ROAD_REACH, false));
  }
  // The cliff face where a raised road ends.
  for (const r of track.ramps.filter((q) => q.type === 'cliff' || q.type === 'sky')) {
    const h = track.groundAt(r.at + r.length - 0.01);
    world.add(endFace(track, r.at + r.length - 0.6, h, '#b85d40', 0));
    // Chevrons warning that the edge is coming
    world.add(stripeBoard(track, r.at + r.length - 3, h + 0.2));
  }

  // Chevrons before the edge of a gap you jump.
  for (let i = 1; i < track.samples.length; i++) {
    const p = track.samples[i];
    if (track.gapAt(p.at) && !track.gapAt(track.samples[i - 1].at)) world.add(stripeBoard(track, p.at - 4, track.groundAt(p.at - 4) + 0.2));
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

// How far out from the middle of the road, to the `side`, another part of the road (one well
// along the track) becomes the nearer one: the middle of the strip between two legs. null when
// that is on the road itself or past the wall, or when it is just this road's own side route.
function middleOf(track, p, side) {
  const along = (q) => Math.abs(((q.at - p.at + track.length * 1.5) % track.length) - track.length / 2);
  for (let d = ROAD + 0.9; d <= WALL + 0.6; d += 0.5) {
    const q = track.nearest(p.x + p.rx * side * d, p.z + p.rz * side * d);
    if (along(q) > CUT) return d - 0.45 > ROAD + 0.9 ? d - 0.45 : null;
  }
  return null;
}

// Padded barrier blocks along both sides, except where another piece of road is in the way.
function buildBarriers(world, track, near, heightAt, extra = []) {
  const spots = [...extra];
  const n = track.samples.length;
  for (let i = 0; i < n; i += 2) {
    const p = track.samples[i];
    for (const s of [-1, 1]) {
      const x = p.x + p.rx * s * (WALL + 0.6);
      const z = p.z + p.rz * s * (WALL + 0.6);
      const h = heightAt(p.at);
      if (Number.isNaN(h)) continue; // nothing to stand on over a canyon
      if (near(x, z, 32) > WALL) spots.push([x, Math.max(h, track.groundAt(p.at)), z, Math.atan2(p.tx, p.tz), i]);
      else {
        // Another leg of road close by, as in a hairpin: a row of barriers down the middle of the
        // strip between them, where the kart physics puts its wall (CUT in track.js).
        const mid = middleOf(track, p, s);
        if (mid) spots.push([p.x + p.rx * s * mid, Math.max(h, track.groundAt(p.at)), p.z + p.rz * s * mid, Math.atan2(p.tx, p.tz), i]);
      }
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
  // In short sections, so only the barriers on screen (or near enough to cast a shadow) get drawn:
  // rounded blocks close by, plain boxes further out.
  const shapes = [new RoundedBoxGeometry(0.9, 1.1, 2.5, 2, 0.3), new THREE.BoxGeometry(0.9, 1.1, 2.5)];
  const paint = new THREE.MeshStandardMaterial({ roughness: 0.45 });
  const sections = new Map();
  for (const spot of spots) {
    const key = Math.floor(spot[4] / 100);
    if (!sections.has(key)) sections.set(key, []);
    sections.get(key).push(spot);
  }
  for (const list of sections.values()) {
    shapes.forEach((shape, lod) => {
      const blocks = new THREE.InstancedMesh(shape, paint, list.length);
      list.forEach(([x, y, z, turn, i], k) => {
        dummy.position.set(x, y + 0.55, z);
        dummy.rotation.set(0, turn, 0);
        dummy.updateMatrix();
        blocks.setMatrixAt(k, dummy.matrix);
        blocks.setColorAt(k, color.set(Math.floor(i / 4) % 2 ? '#ffffff' : '#ff2848'));
      });
      blocks.computeBoundingSphere();
      blocks.castShadow = blocks.receiveShadow = true;
      const c = blocks.boundingSphere;
      cullList.push({ obj: blocks, x: c.center.x, z: c.center.z, r: c.radius, from: lod ? 140 : 0, to: lod ? 600 : 140, scaled: true });
      world.add(blocks);
    });
  }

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
function scatter(track, near, box, biome, holes, parts = []) {
  // Down on a canyon floor the mine road runs through: keep props off it.
  const sunk = parts.flatMap(({ b }) => b.samples.filter((p) => b.groundAt(p.at) < -5).map((p) => [p.x, p.z, b.wall + 4]));
  const onMineRoad = (x, z) => sunk.some(([px, pz, r]) => (px - x) ** 2 + (pz - z) ** 2 < r * r);
  const edgeRocks = [];
  const rocky = random(31);
  for (const { b, kind } of parts) {
    b.samples.forEach((p, i) => {
      const y = b.groundAt(p.at);
      if (kind[i] !== 'open' || y > -5 || i % 4) return;
      const w = b.widthAt(p.at).wall;
      for (const s of [-1, 1]) {
        const out = w + 1.2 + rocky() * 2.5;
        edgeRocks.push({
          name: 'rock', variant: Math.floor(rocky() * 5), x: p.x + p.rx * s * out, y: y - 0.2, z: p.z + p.rz * s * out,
          floor: holes.findIndex((c) => c.inside(p.x, p.z)), turn: rocky() * 6.3, scale: 1.3 + rocky() * 1.4, tint: 1, // sandy, like the canyon
        });
      }
    });
  }
  const weights = Object.entries(biome.props);
  const total = weights.reduce((s, [, w]) => s + w, 0);
  const pick = (r) => {
    let t = r * total;
    for (const [name, w] of weights) if ((t -= w) <= 0) return name;
    return weights[0][0];
  };
  const rnd = random(7);
  const items = [...edgeRocks]; // boulders along both sides of a route across a canyon floor, to show the way
  const add = (x, z, name) => {
    const tall = TALL.has(name);
    if (inCanyon(holes, x, z, tall ? 6 : 2)) return;
    // On a mountain: only up on the flat top, never on its sides.
    const y = track.mountainAt(x, z);
    const mesa = track.mountains.find((m) => !m.hill && Math.hypot(x - m.x, z - m.z) < m.foot + 60);
    if (mesa && y > 0.2 && y < mesa.height - 0.6) return;
    const d = near(x, z, 60);
    if (d < WALL + (tall ? 6 : 2.5)) return;
    items.push({
      name, variant: Math.floor(rnd() * 5), x, y, z, turn: rnd() * Math.PI * 2,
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
  holes.forEach((c, floor) => {
    const count = Math.round(c.length / 9);
    for (let i = 0; i < count; i++) {
      const p = c.samples[Math.floor(rnd() * c.samples.length)];
      const room = p.hw - Math.min(p.hw * 0.35, 18) - 3;
      const u = (rnd() < 0.5 ? -1 : 1) * (9 + rnd() * Math.max(0, room - 9));
      if (room < 10) continue;
      if (onMineRoad(p.x - p.tz * u, p.z + p.tx * u)) continue;
      items.push({
        name: rnd() < 0.55 ? 'tree_palm' : rnd() < 0.6 ? 'rock' : 'bush', variant: Math.floor(rnd() * 5),
        x: p.x - p.tz * u, y: -c.depth, z: p.z + p.tx * u, floor,
        turn: rnd() * 6.3, scale: 0.9 + rnd() * 0.8, tint: Math.floor(rnd() * 12),
      });
    }
  });
  return items;
}

// A canyon: layered rock walls all the way round, a sunny floor and a winding river.
function buildCanyon(c, parts = []) {
  const group = new THREE.Group();
  // Where a mine tunnel comes out through the canyon wall, leave a hole in the wall for it.
  const mines = parts.filter(({ b }) => b.samples.some((p) => b.groundAt(p.at) < -5)).map(({ b }) => b);
  const throughMine = (x, y, z) => mines.some((b) => {
    const n = b.nearest(x, z);
    return n.dist < b.wall + 0.8 && y < b.groundAt(n.at) + TUNNEL_HEIGHT + 0.5;
  });
  const layers = (c.water ? ['#7a5a3a', '#5e8a34', '#8d6b45', '#6f9a3c', '#6b4a2e', '#7fa344']
    : ['#e2573b', '#f0763f', '#ffb15a', '#c94a4a', '#ff8f4a', '#d9603f']).map((h) => new THREE.Color(h));
  const S = c.samples;
  const DOWN = 12; // segments down each wall
  // The rim as one closed loop: down the left side, round the far end, back up the right, round the start.
  // in: the way into the canyon from that point.
  const rim = [];
  const CAP = 10;
  S.forEach((p) => rim.push({ x: p.x - p.tz * p.hw, z: p.z + p.tx * p.hw, ix: p.tz, iz: -p.tx, hw: p.hw }));
  const cap = (p, sign) => {
    for (let k = 1; k < CAP; k++) {
      const a = (Math.PI * k) / CAP;
      // from the left normal, round through the tangent (or back against it), to the right normal
      const dx = -p.tz * sign * Math.cos(a) + p.tx * sign * Math.sin(a);
      const dz = p.tx * sign * Math.cos(a) + p.tz * sign * Math.sin(a);
      rim.push({ x: p.x + dx * p.hw, z: p.z + dz * p.hw, ix: -dx, iz: -dz, hw: p.hw });
    }
  };
  cap(S[S.length - 1], 1);
  for (let i = S.length - 1; i >= 0; i--) {
    const p = S[i];
    rim.push({ x: p.x + p.tz * p.hw, z: p.z - p.tx * p.hw, ix: -p.tz, iz: p.tx, hw: p.hw });
  }
  cap(S[0], -1);
  let run = 0;
  const pos = [];
  const col = [];
  const grid = rim.map((r, i) => {
    if (i) run += Math.hypot(r.x - rim[i - 1].x, r.z - rim[i - 1].z);
    const shelf = Math.min(r.hw * 0.35, 18); // how far the walls lean in at the bottom
    const row = [];
    for (let k = 0; k <= DOWN; k++) {
      const t = k / DOWN;
      const y = k === 0 ? 0.05 : -c.depth * t;
      const jag = k === 0 ? 0 : (valueNoise(run / 14, y / 6) - 0.3) * 6 * Math.sin(Math.PI * Math.min(1, t * 1.2));
      const inward = shelf * t ** 1.4 + jag;
      const lc = layers[Math.floor(t * 9 + valueNoise(run / 60, 3) * 2) % layers.length];
      const dark = 1 - 0.6 * t; // deeper is darker, so the drop reads from above
      row.push([[r.x + r.ix * inward, y, r.z + r.iz * inward], [lc.r * dark, lc.g * dark, lc.b * (dark * 0.9 + 0.1)]]);
    }
    return row;
  });
  for (let i = 0; i < grid.length; i++) {
    const A = grid[i];
    const B = grid[(i + 1) % grid.length];
    for (let k = 0; k < DOWN; k++) {
      for (const tri of [[A[k], B[k], A[k + 1]], [B[k], B[k + 1], A[k + 1]]]) {
        const cx = (tri[0][0][0] + tri[1][0][0] + tri[2][0][0]) / 3;
        const cy = (tri[0][0][1] + tri[1][0][1] + tri[2][0][1]) / 3;
        const cz = (tri[0][0][2] + tri[1][0][2] + tri[2][0][2]) / 3;
        if (mines.length && throughMine(cx, cy, cz)) continue;
        for (const v of tri) { pos.push(...v[0]); col.push(...v[1]); }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const walls = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, side: THREE.DoubleSide }));
  walls.receiveShadow = walls.castShadow = true;
  group.add(walls);

  // Floor and river: ribbons along the middle. The floor runs on past the ends, out of sight under the ground.
  const ribbon = (half, y, trim, material) => {
    const v = [];
    const idx = [];
    const ext = [
      { ...S[0], x: S[0].x - S[0].tx * trim, z: S[0].z - S[0].tz * trim },
      ...S,
      { ...S[S.length - 1], x: S[S.length - 1].x + S[S.length - 1].tx * trim, z: S[S.length - 1].z + S[S.length - 1].tz * trim },
    ];
    ext.forEach((p, i) => {
      const w = Math.min(half, p.hw);
      v.push(p.x - p.tz * w, y, p.z + p.tx * w, p.x + p.tz * w, y, p.z - p.tx * w);
      if (i) idx.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i - 1, 2 * i, 2 * i + 1);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, material);
    m.material.side = THREE.DoubleSide;
    m.receiveShadow = true;
    return m;
  };
  group.add(ribbon(200, -c.depth + 0.02, 40, new THREE.MeshStandardMaterial({ color: '#8a4a2a', roughness: 1 })));
  const water = new THREE.MeshStandardMaterial({ color: '#00b4ff', roughness: 0.08, metalness: 0.1, emissive: '#0077ff', emissiveIntensity: 0.35 });
  if (c.water) group.add(ribbon(200, -1.1, 20, water)); // a river fills the gully almost to the brim
  else group.add(ribbon(6, -c.depth + 0.3, -8, water));
  return group;
}

// A rainbow arching over the road: the Sky Ramp's launch gate.
function buildRainbow(track, at, y) {
  const p = track.pointAt(at);
  const group = new THREE.Group();
  ['#ff2d55', '#ff8a00', '#ffe14d', '#3ddc55', '#22a7ff', '#8a5cff'].forEach((hex, i) => {
    const band = new THREE.Mesh(new THREE.TorusGeometry(WALL + 9 - i * 1.15, 0.6, 8, 64, Math.PI),
      new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.1, roughness: 0.4 }));
    group.add(band);
  });
  group.position.set(p.x, y - 2, p.z);
  group.rotation.y = Math.atan2(p.rx, p.rz) + Math.PI / 2; // the arch spans the road
  return group;
}

// A natural rock arch spanning the road.
function buildArch(track, at) {
  const p = track.pointAt(at);
  const span = WALL + 8;
  const top = 21;
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * (i / 10);
    pts.push(new THREE.Vector3(-Math.cos(a) * span, Math.sin(a) ** 0.6 * (top + 3) - 3, 0));
  }
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 4.2, 9).toNonIndexed();
  const pos = geo.attributes.position;
  const col = [];
  const layers = ['#e2573b', '#f0763f', '#ffb15a', '#c94a4a', '#ff8f4a'].map((h) => new THREE.Color(h));
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const bump = (valueNoise(x / 5 + 3, y / 5) - 0.5) * 3.2;
    pos.setXYZ(i, x * (1 + bump * 0.03), y + bump * 0.5, z * (1.3 + bump * 0.12));
    const lc = layers[Math.floor(Math.max(0, y) / 3.5) % layers.length];
    col.push(lc.r, lc.g, lc.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const arch = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
  arch.castShadow = arch.receiveShadow = true;
  arch.position.set(p.x, 0, p.z);
  arch.rotation.y = Math.atan2(p.rx, p.rz) + Math.PI / 2;
  return arch;
}

// A steel arch bridge where the road crosses a canyon on the level.
function buildBridge(track, b, c, half = WALL + 0.6) {
  const group = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: '#ff2d55', roughness: 0.35, metalness: 0.3 });
  const deckMat = new THREE.MeshStandardMaterial({ color: '#5a4a5e', roughness: 0.8 });
  const from = b.from - 8;
  const to = b.to + 8;
  const span = to - from;
  const depth = c ? c.depth : 45;
  // The deck: a thick slab under the road
  const steps = Math.ceil(span / 3);
  const v = [];
  const idx = [];
  for (let i = 0; i <= steps; i++) {
    const p = track.pointAt(from + (span * i) / steps);
    for (const [side, y] of [[-half, -0.02], [half, -0.02], [half, -2.2], [-half, -2.2]]) v.push(p.x + p.rx * side, y, p.z + p.rz * side);
    if (i) {
      const a = (i - 1) * 4;
      const n = i * 4;
      for (let k = 0; k < 4; k++) {
        const k2 = (k + 1) % 4;
        idx.push(a + k, n + k, a + k2, a + k2, n + k, n + k2);
      }
    }
  }
  const deck = new THREE.BufferGeometry();
  deck.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  deck.setIndex(idx);
  deck.computeVertexNormals();
  const slab = new THREE.Mesh(deck, deckMat);
  slab.material.side = THREE.DoubleSide;
  slab.castShadow = slab.receiveShadow = true;
  group.add(slab);
  // Two arches under the deck, springing from the walls, with struts up to the deck
  const rise = Math.min(depth * 0.6, span * 0.35);
  for (const side of [-half + 1, half - 1]) {
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      const p = track.pointAt(from + 8 + (span - 16) * u);
      pts.push(new THREE.Vector3(p.x + p.rx * side, -2.2 - rise + rise * Math.sin(Math.PI * u), p.z + p.rz * side));
    }
    const arch = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.9, 8), red);
    arch.castShadow = true;
    group.add(arch);
    for (let i = 2; i <= 22; i += 2) {
      const a = pts[i];
      const h = -2.2 - a.y;
      if (h < 0.6) continue;
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, h, 6), red);
      strut.position.set(a.x, a.y + h / 2, a.z);
      strut.castShadow = true;
      group.add(strut);
    }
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
  // One mesh for the single pads and one for boost strips, which glow much less: hundreds of
  // pads at full glow would wash the whole screen out to white.
  const strip = material.clone();
  strip.emissiveIntensity = 0.45;
  strip.color.set('#b8f4ff');
  const dummy = new THREE.Object3D();
  const group = new THREE.Group();
  const on = (path, height) => (pad) => ({ ...pad, path, height });
  const single = [...track.pads.filter((p) => !p.strip).map(on(track, heightAt)),
    ...track.branches.flatMap((b) => b.pads.map(on(b, b.groundAt)))];
  for (const [pads, mat] of [[single, material], [track.pads.filter((p) => p.strip).map(on(track, heightAt)), strip]]) {
    if (!pads.length) continue;
    const pieces = pads.map((pad) => {
      const p = pad.path.pointAt(pad.at + PAD.length / 2);
      const h = pad.height(pad.at);
      dummy.rotation.set(-Math.PI / 2, 0, Math.atan2(p.tx, p.tz) + Math.PI);
      dummy.position.set(p.x + p.rx * pad.side, (Number.isNaN(h) ? 0 : h) + 0.06, p.z + p.rz * pad.side);
      dummy.updateMatrix();
      return new THREE.PlaneGeometry((pad.half ?? PAD.half) * 2, PAD.length).applyMatrix4(dummy.matrix);
    });
    const m = new THREE.Mesh(mergeGeometries(pieces), mat);
    m.receiveShadow = true;
    group.add(m);
    pieces.forEach((g) => g.dispose());
  }
  group.userData.texture = tex;
  return group;
}

// --- Side routes ---

// What each stretch of a side route is: 'open' (on the surface, or on a canyon floor),
// 'cut' (an open trench down into the rock) or 'tunnel' (rock overhead).
function branchKinds(track, b) {
  return b.samples.map((p) => {
    const deep = track.rockAt(p.x, p.z) - b.groundAt(p.at);
    return deep < 1 ? 'open' : deep < TUNNEL_HEIGHT ? 'cut' : 'tunnel';
  });
}

// How far a trench wall leans out at the top: none where the road has only just dipped, so
// the trench opens up gently as the road goes down.
const trenchLean = (depth) => Math.min(3, depth * 0.4);
const inTrench = (track, b, p, kind) => kind !== 'tunnel' && track.rockAt(p.x, p.z) - b.groundAt(p.at) > 0.04;

// Holes in the ground over the trenches: runs of [{ x, z, rx, rz, hw }], hw the half width at the top.
function mineCuts(track, parts) {
  const runs = [];
  for (const { b, kind } of parts) {
    let run = null;
    b.samples.forEach((p, i) => {
      const deep = track.rockAt(p.x, p.z) - b.groundAt(p.at);
      if (inTrench(track, b, p, kind[i]) && track.rockAt(p.x, p.z) > -0.5 && b.groundAt(p.at) < -0.05) {
        if (!run) runs.push(run = []);
        run.push({ x: p.x, z: p.z, rx: p.rx, rz: p.rz, hw: b.widthAt(p.at).wall + trenchLean(deep) - 0.15 });
      } else run = null;
    });
  }
  return runs;
}

// Barrier blocks along the side routes where they are out in the open.
function branchBarrierSpots(parts, near) {
  const spots = [];
  parts.forEach(({ b, kind }, k) => {
    for (let i = 0; i < b.samples.length; i += 2) {
      if (kind[i] !== 'open' || b.groundAt(b.samples[i].at) < -5) continue; // boulders down on a canyon floor instead
      const p = b.samples[i];
      const { wall } = b.widthAt(p.at);
      for (const s of [-1, 1]) {
        const x = p.x + p.rx * s * (wall + 0.6);
        const z = p.z + p.rz * s * (wall + 0.6);
        if (near(x, z, 32) > WALL) spots.push([x, b.groundAt(p.at), z, Math.atan2(p.tx, p.tz), 100000 * (k + 1) + i]);
      }
    }
  });
  return spots;
}

function buildBranch(world, track, { b, kind }, biome) {
  const dirt = b.surface === 'dirt';
  const parts = new THREE.Group();
  const height = (at) => b.groundAt(at);
  const width = (p) => b.widthAt(p.at);
  const roadTex = canvasTexture(256, (g, s) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, s, s);
    speckle(g, s, dirt ? ['#c9b39a', '#e8d8c4', '#a88f74', '#f2e6d6'] : ['#cfcfd8', '#f4f4ff', '#bdbdc8'], dirt ? 5200 : 2400, dirt ? 1.3 : 1.4);
  });
  if (dirt) roadTex.repeat.set(4, 1); // fine grit, not big blotches
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, vertexColors: true, roughness: dirt ? 1 : 0.82 });
  // Lantern light: keeps dirt and rock warm brown in the shade instead of going sky blue.
  const warm = (m, k) => Object.assign(m, { emissive: new THREE.Color('#5a3418'), emissiveIntensity: k });
  if (dirt) warm(roadMat, 0.55);
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  const rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
  warm(rock, 0.35);
  const at = (f) => (p, h) => f(width(p), h, p);
  // Where the route still lies on the main road, leave that part to the main road, so it stays
  // asphalt until the two roads split. [a, b] across the route is trimmed to stay off it.
  const MAIN = ROAD + 0.9;
  const offMain = new Map(b.samples.map((p) => {
    const m = track.nearest(p.x, p.z);
    return [p, (m.x - p.x) * p.rx + (m.z - p.z) * p.rz]; // where the main road's middle is, across this route
  }));
  const clip = (p, a, c) => {
    const d = offMain.get(p);
    if (d === undefined || Math.abs(d) > Math.max(Math.abs(a), Math.abs(c)) + MAIN) return [a, c];
    if (d >= 0) { const hi = Math.min(c, d - MAIN); return [Math.min(a, hi), hi]; }
    const lo = Math.max(a, d + MAIN);
    return [lo, Math.max(c, lo)];
  };
  const band = (lo, hi, y) => (w, h, p) => { const [a, c] = clip(p, lo(w), hi(w)); return [[a, h + y], [c, h + y]]; };

  if (dirt) {
    // A dirt road: packed hard and darker down the middle, as quick as tarmac, with loose lighter
    // dirt out to the walls, which slows you like grass. Down on a canyon floor the floor itself is
    // the loose dirt, so only the packed track is laid on it, between the boulders (see scatter).
    const floorRun = (i) => kind[i] === 'open' && b.groundAt(b.samples[i].at) < -5;
    parts.add(strip(b, at(band((w) => -w.wall, (w) => w.wall, 0.03)), (i) => (floorRun(i) ? null : '#c9a274'), { vScale: 5, heightAt: height, material: roadMat }));
    parts.add(strip(b, at(band((w) => -w.road, (w) => w.road, 0.06)), () => '#8f5f3a', { vScale: 5, heightAt: height, material: roadMat }));
  } else {
    parts.add(strip(b, at(band((w) => -w.road, (w) => w.road, 0.03)), () => biome.road, { vScale: 14, heightAt: height, material: roadMat }));
    parts.add(strip(b, at(band(() => -0.22, () => 0.22, 0.05)), (i) => (i % 12 < 6 ? '#ffffff' : null), { heightAt: height, material: paint }));
    for (const s of [-1, 1]) {
      const lane = (a, c, y) => band((w) => Math.min(s * (w.road - a), s * (w.road - c)), (w) => Math.max(s * (w.road - a), s * (w.road - c)), y);
      parts.add(strip(b, at(lane(0.55, 0.3, 0.05)), () => '#ffffff', { heightAt: height, material: paint }));
      parts.add(strip(b, at(lane(-0.9, 0, 0.1)), (i) => (i % 6 < 3 ? '#ff2848' : '#ffffff'), { heightAt: height, material: paint }));
      // The strip of ground between the kerb and the barriers.
      parts.add(strip(b, at((w, h, p) => {
        const [a, c] = clip(p, ...(s < 0 ? [-(w.wall + 1.2), -(w.road + 0.9)] : [w.road + 0.9, w.wall + 1.2]));
        return [[a, h + 0.02], [c, h + 0.02]];
      }), () => biome.shoulder, { heightAt: height, material: paint }));
    }
  }

  // Trench walls: from the road up to the top of the rock, leaning out a little.
  const layers = ['#9b5a3c', '#b8693f', '#8a4e36', '#c47a4a', '#a3603f'];
  for (const s of [-1, 1]) {
    parts.add(strip(b, (p, h) => {
      const w = width(p).wall;
      const top = track.rockAt(p.x, p.z) + 0.05;
      const out = w + trenchLean(top - h);
      return s < 0 ? [[-out, top], [-w, h]] : [[w, h], [out, top]];
    }, (i) => (inTrench(track, b, b.samples[i], kind[i]) ? layers[Math.floor(i / 7) % layers.length] : null), { heightAt: height, material: rock }));
  }
  // Tunnels: walls and a rounded roof, dark inside.
  const H = TUNNEL_HEIGHT;
  parts.add(strip(b, at((w, h) => [[-w.wall, h], [-w.wall, h + H - 2.2], [-w.wall + 2.2, h + H], [w.wall - 2.2, h + H], [w.wall, h + H - 2.2], [w.wall, h]]),
    (i, k) => (kind[i] === 'tunnel' ? ['#5a3d2b', '#3d2a1f', '#2e2018', '#3d2a1f', '#5a3d2b'][k] : null), { heightAt: height, material: rock }));

  const merged = new Map();
  parts.traverse((o) => {
    if (!o.isMesh) return;
    const key = `${o.material.uuid}/${o.userData.section}`;
    if (!merged.has(key)) merged.set(key, { material: o.material, pieces: [] });
    merged.get(key).pieces.push(o.geometry);
  });
  for (const { material, pieces } of merged.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(pieces), material);
    pieces.forEach((g) => g.dispose());
    mesh.receiveShadow = true;
    mesh.castShadow = material === rock;
    world.add(farAway(mesh, 0, ROAD_REACH, false));
  }

  // A bridge deck and arches wherever the route crosses a canyon on the level.
  for (const c of track.canyons) {
    let from = null;
    b.samples.forEach((p, i) => {
      const over = kind[i] === 'open' && c.inside(p.x, p.z) && b.groundAt(p.at) > -5;
      if (over && from === null) from = p.at;
      if ((!over || i === b.samples.length - 1) && from !== null) {
        world.add(buildBridge(b, { from, to: p.at }, c, b.wall + 0.6));
        from = null;
      }
    });
  }

  // Timber frames holding up the trench and tunnel, lanterns, and a rock face over each tunnel mouth.
  const frames = [];
  const lamps = [];
  const faces = [];
  let lastFrame = -Infinity;
  b.samples.forEach((p, i) => {
    if (kind[i] === 'open') return;
    const h = b.groundAt(p.at);
    const mouth = i > 0 && i < b.samples.length - 1 && (kind[i - 1] === 'tunnel') !== (kind[i] === 'tunnel');
    if (mouth) faces.push({ p, h });
    if (kind[i] !== 'tunnel' && !mouth) return;
    if (!mouth && p.at - lastFrame < 11) return;
    lastFrame = p.at;
    frames.push({ p, h, w: width(p).wall, mouth });
    if (frames.length % 2 === 0) lamps.push({ p, h, w: width(p).wall });
  });
  const wood = new THREE.MeshStandardMaterial({ color: '#8a5a32', roughness: 0.9 });
  const box = new THREE.BoxGeometry(1, 1, 1);
  const beams = new THREE.InstancedMesh(box, wood, frames.length * 3);
  const dummy = new THREE.Object3D();
  frames.forEach(({ p, h, w, mouth }, k) => {
    const turn = Math.atan2(p.tx, p.tz);
    const thick = mouth ? 1.4 : 0.7;
    for (const s of [-1, 1]) {
      dummy.position.set(p.x + p.rx * s * (w - 0.5), h + (H - 0.6) / 2, p.z + p.rz * s * (w - 0.5));
      dummy.rotation.set(0, turn, 0);
      dummy.scale.set(thick, H - 0.6, thick);
      dummy.updateMatrix();
      beams.setMatrixAt(k * 3 + (s < 0 ? 0 : 1), dummy.matrix);
    }
    dummy.position.set(p.x, h + H - 0.9, p.z);
    dummy.scale.set((w + 0.2) * 2, thick, thick);
    dummy.updateMatrix();
    beams.setMatrixAt(k * 3 + 2, dummy.matrix);
  });
  beams.castShadow = beams.receiveShadow = true;
  if (frames.length) world.add(beams);

  const glowMat = new THREE.MeshStandardMaterial({ color: '#ffd27a', emissive: '#ffb347', emissiveIntensity: 2.4 });
  const glow = new THREE.InstancedMesh(new THREE.SphereGeometry(0.35, 10, 8), glowMat, lamps.length * 2);
  lamps.forEach(({ p, h, w }, k) => {
    for (const s of [-1, 1]) {
      dummy.position.set(p.x + p.rx * s * (w - 1.2), h + H - 2.4, p.z + p.rz * s * (w - 1.2));
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1.3, 1);
      dummy.updateMatrix();
      glow.setMatrixAt(k * 2 + (s < 0 ? 0 : 1), dummy.matrix);
    }
  });
  if (lamps.length) world.add(glow);

  // Rock over a tunnel mouth, from the roof up to the top of the rock.
  const faceMat = new THREE.MeshStandardMaterial({ color: '#9b5a3c', roughness: 0.95, side: THREE.DoubleSide });
  for (const { p, h } of faces) {
    if (track.canyons.some((c) => c.inside(p.x, p.z, 6))) continue; // the canyon wall itself is the rock there
    const top = track.rockAt(p.x, p.z);
    const tall = top - (h + H);
    if (tall < 0.3) continue;
    const w = width(p).wall;
    const face = new THREE.Mesh(new THREE.PlaneGeometry((w + trenchLean(top - h)) * 2, tall), faceMat);
    face.position.set(p.x, h + H + tall / 2, p.z);
    face.rotation.y = Math.atan2(p.tx, p.tz);
    face.castShadow = face.receiveShadow = true;
    world.add(face);
  }
}

// A mesa: a height grid over its footprint, layered rock on the sides and a sandy top.
// Holes are left where the mine goes in, and the road's ledges are already cut by mountainAt.
function buildMountain(track, m, biome, parts) {
  const STEP = 3;
  const R = m.foot + Math.max(0, ...m.bulge.map(([, more]) => more)) + 15;
  const n = Math.ceil((R * 2) / STEP);
  const x0 = m.x - R;
  const z0 = m.z - R;
  const hs = new Float32Array((n + 1) * (n + 1));
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) hs[j * (n + 1) + i] = track.mountainAt(x0 + i * STEP, z0 + j * STEP);
  const mines = parts.filter(({ b }) => b.samples.some((p) => b.groundAt(p.at) < -5)).map(({ b }) => b);
  const cutForMine = (x, y, z) => mines.some((b) => {
    const q = b.nearest(x, z);
    const g = b.groundAt(q.at);
    return q.dist < b.widthAt(q.at).wall + trenchLean(Math.max(0, y - g)) + 0.5 && y < g + TUNNEL_HEIGHT + 0.6 && q.at > 1 && q.at < b.length - 1;
  });
  const layers = ['#e2573b', '#f0763f', '#ffb15a', '#c94a4a', '#ff8f4a', '#d9603f'].map((h) => new THREE.Color(h));
  const topColor = new THREE.Color(biome.grass[1]);
  const ground = [0, 1, 2].map((k) => new THREE.Color(biome.grass[[0, 1, 2][k]])); // same patches as the ground
  const pos = [];
  const col = [];
  const c = new THREE.Color();
  const vert = (i, j) => {
    const h = hs[j * (n + 1) + i];
    const x = x0 + i * STEP + (valueNoise(i * 0.7, j * 0.7) - 0.5) * (h > 0.5 && h < m.height - 0.5 ? 1.6 : 0);
    const z = z0 + j * STEP + (valueNoise(j * 0.7 + 5, i * 0.7) - 0.5) * (h > 0.5 && h < m.height - 0.5 ? 1.6 : 0);
    return [x, h, z];
  };
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = vert(i, j);
      const b = vert(i + 1, j);
      const d = vert(i, j + 1);
      const e = vert(i + 1, j + 1);
      for (const tri of [[a, d, b], [b, d, e]]) {
        if (tri.every((v) => v[1] < 0.05)) continue; // flat ground: the ground plane is there
        const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3;
        const cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
        const cz = (tri[0][2] + tri[1][2] + tri[2][2]) / 3;
        if (mines.length && cutForMine(cx, cy, cz)) continue;
        const flatTop = tri.every((v) => v[1] > m.height - 0.4);
        if (m.hill) c.copy(ground[0]).lerp(ground[2], valueNoise(cx / 90, cz / 90)).lerp(ground[1], valueNoise(cx / 37 + 9, cz / 37) * 0.6);
        else if (flatTop) c.copy(topColor);
        else c.copy(layers[Math.floor(cy / 3.2 + valueNoise(cx / 40, cz / 40) * 1.5) % layers.length]);
        for (const v of tri) { pos.push(...v); col.push(c.r, c.g, c.b); }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: !m.hill, roughness: 0.95, side: THREE.DoubleSide }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

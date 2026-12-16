// Particles, skid marks and the full-screen effects (glow, speed lines, colour).

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// --- Particles ---
// glow: adds light (sparks, flames, confetti). Otherwise soft puffs (smoke, dust).
export function createParticles(scene, { max = 1500, glow = false } = {}) {
  const geo = new THREE.BufferGeometry();
  const position = new Float32Array(max * 3);
  const color = new Float32Array(max * 3);
  const size = new Float32Array(max);
  const alpha = new Float32Array(max);
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aColor', new THREE.BufferAttribute(color, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
  const scale = { value: 500 };
  const material = new THREE.ShaderMaterial({
    uniforms: { uScale: scale },
    vertexShader: /* glsl */`
      attribute vec3 aColor;
      attribute float aSize, aAlpha;
      uniform float uScale;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uScale / max(0.5, -mv.z);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, ${glow ? '0.0' : '0.35'}, d) * vAlpha;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vColor * ${glow ? '(1.0 + 2.0 * (1.0 - d))' : '1.0'}, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.renderOrder = glow ? 3 : 2;
  scene.add(points);

  const life = new Float32Array(max);
  const span = new Float32Array(max);
  const vel = new Float32Array(max * 3);
  const grow = new Float32Array(max * 2); // start and end size
  const fall = new Float32Array(max * 2); // gravity and drag
  const fade = new Float32Array(max);
  let next = 0;
  const c = new THREE.Color();

  return {
    scale,
    // o: { x, y, z, vx, vy, vz, life, size, end, color, bright, gravity, drag, alpha }
    spawn(o) {
      const i = next;
      next = (next + 1) % max;
      position.set([o.x, o.y, o.z], i * 3);
      vel.set([o.vx || 0, o.vy || 0, o.vz || 0], i * 3);
      c.set(o.color ?? 0xffffff).multiplyScalar(o.bright ?? 1);
      color.set([c.r, c.g, c.b], i * 3);
      life[i] = span[i] = o.life ?? 0.5;
      grow[i * 2] = o.size ?? 0.3;
      grow[i * 2 + 1] = o.end ?? (o.size ?? 0.3) * 0.2;
      fall[i * 2] = o.gravity ?? 0;
      fall[i * 2 + 1] = o.drag ?? 0;
      fade[i] = o.alpha ?? 1;
    },
    update(dt) {
      for (let i = 0; i < max; i++) {
        if (life[i] <= 0) { alpha[i] = 0; continue; }
        life[i] -= dt;
        const t = 1 - Math.max(0, life[i]) / span[i]; // 0 at birth, 1 at death
        const k = Math.exp(-fall[i * 2 + 1] * dt);
        vel[i * 3] *= k;
        vel[i * 3 + 1] = vel[i * 3 + 1] * k - fall[i * 2] * dt;
        vel[i * 3 + 2] *= k;
        position[i * 3] += vel[i * 3] * dt;
        position[i * 3 + 1] += vel[i * 3 + 1] * dt;
        position[i * 3 + 2] += vel[i * 3 + 2] * dt;
        size[i] = grow[i * 2] + (grow[i * 2 + 1] - grow[i * 2]) * t;
        alpha[i] = fade[i] * Math.min(1, (1 - t) * 3) * Math.min(1, t * 12 + 0.2);
      }
      for (const name of ['position', 'aColor', 'aSize', 'aAlpha']) geo.attributes[name].needsUpdate = true;
    },
  };
}

// --- Skid marks: dark strips laid on the road behind the back wheels while drifting ---
export function createSkids(scene, max = 900) {
  const geo = new THREE.PlaneGeometry(0.32, 1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({
    color: 0x1a1426, transparent: true, opacity: 0.4, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }), max);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < max; i++) mesh.setMatrixAt(i, hidden);
  scene.add(mesh);
  let next = 0;
  const lasts = new Map(); // each kart's two back wheels, where they last left a mark
  const dummy = new THREE.Object3D();
  return {
    // wheels: [[x, z], [x, z]] for the left and right back wheels, or null to lift them
    // who: which kart, so two karts drifting side by side each leave their own marks
    mark(wheels, y, who = '') {
      if (!lasts.has(who)) lasts.set(who, [null, null]);
      const last = lasts.get(who);
      wheels.forEach((w, k) => {
        if (!w) { last[k] = null; return; }
        const prev = last[k];
        if (prev && Math.hypot(w[0] - prev[0], w[1] - prev[1]) > 4) last[k] = null;
        if (!last[k]) { last[k] = w; return; }
        const len = Math.hypot(w[0] - prev[0], w[1] - prev[1]);
        if (len < 0.35) return;
        dummy.position.set((w[0] + prev[0]) / 2, y + 0.075, (w[1] + prev[1]) / 2);
        dummy.rotation.set(0, Math.atan2(w[0] - prev[0], w[1] - prev[1]), 0);
        dummy.scale.set(1, 1, len + 0.05);
        dummy.updateMatrix();
        mesh.setMatrixAt(next, dummy.matrix);
        next = (next + 1) % max;
        last[k] = w;
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
    clear() {
      for (let i = 0; i < max; i++) mesh.setMatrixAt(i, hidden);
      mesh.instanceMatrix.needsUpdate = true;
      lasts.clear();
    },
  };
}

// --- Full-screen effects ---
// Speed blur and speed lines towards the edges, a punchier colour grade, and a soft vignette.
const FinishShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uSpeed: { value: 0 }, // 0..1, how strong the speed effects are
    uAspect: { value: 1 },
    uSaturation: { value: 1.22 },
    uBlur: { value: 1 }, // 0 skips the speed blur, for low graphics
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime, uSpeed, uAspect, uSaturation, uBlur;
    varying vec2 vUv;
    float hash(float n) { return fract(sin(n) * 43758.5453); }
    void main() {
      vec2 c = vUv - 0.5;
      vec2 p = c * vec2(uAspect, 1.0);
      float r = length(p);
      // Blur towards the middle of the screen, more at the edges and at speed.
      float amount = uSpeed * smoothstep(0.25, 0.85, r) * 0.05;
      vec3 col = vec3(0.0);
      if (uBlur > 0.5 && amount > 0.0005) {
        for (int i = 0; i < 6; i++) col += texture2D(tDiffuse, vUv - c * amount * float(i) / 5.0).rgb;
        col /= 6.0;
      } else col = texture2D(tDiffuse, vUv).rgb;
      // Speed lines: thin streaks rushing outwards.
      float ang = atan(p.y, p.x);
      float ray = floor(ang * 70.0);
      float on = step(0.82, hash(ray + floor(uTime * 9.0) * 0.37));
      float run = fract(r * 1.6 - uTime * 3.5 + hash(ray) * 7.0);
      float line = on * smoothstep(0.55, 1.0, run) * smoothstep(0.35, 0.8, r);
      col += vec3(1.0) * line * uSpeed * 0.4;
      // Punchier colour.
      float grey = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = max(vec3(0.0), mix(vec3(grey), col, uSaturation));
      // Soft dark corners.
      col *= 1.0 - 0.32 * smoothstep(0.45, 1.05, r);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

// high: glow, smoothed edges and speed blur. Low keeps only the colour grade, so both look alike.
const CleanShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      bool bad = any(isnan(c)) || any(isinf(c));
      gl_FragColor = bad ? vec4(0.0, 0.0, 0.0, 1.0) : min(c, vec4(64.0));
    }`,
};

export function createPost(renderer, scene, camera, high = true) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: high ? 4 : 0 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  // A pixel that came out NaN or infinite (a shader dividing by zero on some GPU) would be smeared
  // by the glow into black squares. Replace any such pixel first, so it stays a single dot.
  if (high) composer.addPass(new ShaderPass(CleanShader));
  if (high) composer.addPass(new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.55, 0.45, 1.0));
  const finish = new ShaderPass(FinishShader);
  finish.uniforms.uBlur.value = high ? 1 : 0;
  composer.addPass(finish);
  composer.addPass(new OutputPass());

  return {
    setSize(w, h) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
      finish.uniforms.uAspect.value = w / h;
    },
    dispose() {
      composer.dispose();
      target.dispose();
    },
    render(dt, speed) {
      finish.uniforms.uTime.value += dt;
      finish.uniforms.uSpeed.value = speed;
      composer.render(dt);
    },
  };
}

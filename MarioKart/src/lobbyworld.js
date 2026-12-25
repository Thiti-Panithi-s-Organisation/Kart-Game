// The lobby in 3D: a round plaza, a fence, and a ring of platforms. Each map's platform shows the map
// on top and its name and votes on a sign behind it. The rules are in lobby.js.

import * as THREE from 'three';
import { PLATFORM_RADIUS, PLATFORM_HEIGHT, HOLD } from './lobby.js';
import { drawPreview, lapsFor } from './maps.js';
import { batchProps } from './world.js';

// How the platforms that lead elsewhere look.
const SPECIAL = {
  draw: { title: 'Draw a map', note: 'Park here to draw your own', color: '#ff8a5c', icon: '✎' },
  edit: { title: 'Edit maps', note: 'Change or delete your maps', color: '#b16cff', icon: '☰' },
  garage: { title: 'Garage', note: 'Back to drivers and karts', color: '#3aa6c9', icon: '⚙' },
};
const MAP_COLORS = ['#ff4f6d', '#ffb21f', '#22c55e', '#00b4d8', '#7c5cff', '#ff6ec7', '#f97316', '#14b8a6'];
const FONT = '"Trebuchet MS", system-ui, sans-serif';

function canvasTexture(width, height, draw) {
  const c = Object.assign(document.createElement('canvas'), { width, height });
  draw(c.getContext('2d'), c);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// The plaza floor: warm paving, rings, and a path from the middle out to every platform.
function floorTexture(lobby) {
  const size = 2048;
  const k = size / (lobby.fence * 2);
  return canvasTexture(size, size, (g) => {
    g.fillStyle = '#efe2c8';
    g.fillRect(0, 0, size, size);
    const at = (x, z) => [size / 2 - x * k, size / 2 - z * k];
    g.lineCap = 'round';
    for (const p of lobby.platforms) {
      g.strokeStyle = '#d9c6a3';
      g.lineWidth = 9 * k;
      g.beginPath(); g.moveTo(...at(0, 0)); g.lineTo(...at(p.x, p.z)); g.stroke();
    }
    g.strokeStyle = '#e3d2b2';
    for (const r of [10, lobby.ring, lobby.fence - 3]) {
      g.lineWidth = 2.5 * k;
      g.beginPath(); g.arc(size / 2, size / 2, r * k, 0, Math.PI * 2); g.stroke();
    }
    // A star in the middle, where everyone starts.
    g.fillStyle = '#ffcf5a';
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = (i % 2 ? 2.6 : 6) * k;
      const a = (i / 10) * Math.PI * 2;
      g.lineTo(size / 2 + Math.sin(a) * r, size / 2 - Math.cos(a) * r);
    }
    g.fill();
  });
}

// The top of a platform: the map itself, or a big symbol for the others.
function topTexture(p, color) {
  return canvasTexture(512, 512, (g) => {
    g.fillStyle = color;
    g.beginPath(); g.arc(256, 256, 256, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff6e6';
    g.beginPath(); g.arc(256, 256, 236, 0, Math.PI * 2); g.fill();
    if (p.kind === 'map') {
      const pic = Object.assign(document.createElement('canvas'), { width: 360, height: 300 });
      drawPreview(pic, p.map);
      // The picture is drawn as seen from the middle of the plaza, so it reads the right way round
      // as you drive up to it.
      g.save();
      g.translate(256, 256);
      g.rotate(Math.PI);
      g.drawImage(pic, -180, -150);
      g.restore();
    } else {
      g.fillStyle = color;
      g.font = `bold 260px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.save();
      g.translate(256, 256);
      g.rotate(Math.PI);
      g.fillText(SPECIAL[p.kind].icon, 0, 10);
      g.restore();
    }
  });
}

// The sign behind a platform: its name on top, a picture of the map, and its length, laps and who
// voted for it underneath. The others show their symbol and where they lead.
export const SIGN = { width: 1024, height: 860 }; // canvas pixels
const PICTURE = { x: 112, y: 168, w: 800, h: 500 }; // where the map's picture goes on the sign

function drawSign(g, p, color, votes) {
  const { width: w, height: h } = SIGN;
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#2d2a3a';
  roundRect(g, 0, 0, w, h, 60); g.fill();
  g.fillStyle = color;
  roundRect(g, 16, 16, w - 32, h - 32, 48); g.fill();
  g.fillStyle = '#fff6e6';
  roundRect(g, 36, 36, w - 72, h - 72, 36); g.fill();
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';

  // The name.
  g.fillStyle = '#2d2a3a';
  const title = p.kind === 'map' ? p.map.name : SPECIAL[p.kind].title;
  let size = 104;
  g.font = `bold ${size}px ${FONT}`;
  while (g.measureText(title).width > w - 120 && size > 50) g.font = `bold ${(size -= 6)}px ${FONT}`;
  g.fillText(title, w / 2, 140);

  // The picture: the map on grass, like the cards on the map list.
  const { x, y, w: pw, h: ph } = PICTURE;
  g.fillStyle = p.kind === 'map' ? '#7cc99a' : color;
  roundRect(g, x, y, pw, ph, 30); g.fill();
  if (p.kind === 'map') g.drawImage(p.picture, x, y, pw, ph);
  else {
    g.fillStyle = '#fff6e6';
    g.font = `bold 300px ${FONT}`;
    g.textBaseline = 'middle';
    g.fillText(SPECIAL[p.kind].icon, w / 2, y + ph / 2 + 10);
    g.textBaseline = 'alphabetic';
  }

  // Underneath: how long it is and who voted for it, or where it leads.
  const line = y + ph + 100;
  g.fillStyle = '#6b6478';
  if (p.kind !== 'map') {
    g.font = `52px ${FONT}`;
    g.fillText(`${SPECIAL[p.kind].note}: wait ${HOLD} s here`, w / 2, line);
    return;
  }
  const laps = lapsFor(p.length);
  const about = `${(p.length / 1000).toFixed(1)} km · ${laps} ${laps === 1 ? 'lap' : 'laps'}`;
  if (!votes.length) {
    g.font = `56px ${FONT}`;
    g.fillText(`${about}   ·   Park here to vote`, w / 2, line);
    return;
  }
  // The length on the left, a chip for each player who voted here on the right.
  g.textAlign = 'left';
  g.font = `56px ${FONT}`;
  g.fillText(about, x, line);
  const cw = 130;
  votes.slice(0, 5).forEach((who, i) => {
    const cx = x + pw - cw - i * (cw + 16);
    g.fillStyle = who.color;
    roundRect(g, cx, line - 70, cw, 92, 26); g.fill();
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.font = `bold 58px ${FONT}`;
    g.fillText(who.label, cx + cw / 2, line, cw - 12);
  });
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// lobby: from createLobby. props: the scenery models (world.js loadProps), for trees round the fence.
export function buildLobbyWorld(lobby, props) {
  const group = new THREE.Group();

  // Grass to the horizon, and the plaza on it.
  const grass = new THREE.Mesh(new THREE.CircleGeometry(lobby.fence + 400, 64), new THREE.MeshStandardMaterial({ color: '#4fd04a', roughness: 1 }));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.02;
  grass.receiveShadow = true;
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(lobby.fence + 1.5, 128), new THREE.MeshStandardMaterial({ map: floorTexture(lobby), roughness: 0.9 }));
  plaza.rotation.x = -Math.PI / 2;
  plaza.rotation.z = Math.PI; // the texture was drawn looking down the other way
  plaza.receiveShadow = true;
  group.add(grass, plaza);

  // The fence: red and white blocks all the way round, like the barriers on the tracks.
  const blocks = Math.round((lobby.fence * Math.PI * 2) / 2.2);
  const fenceGeometry = new THREE.BoxGeometry(2.05, 0.9, 0.7);
  const fence = new THREE.InstancedMesh(fenceGeometry, new THREE.MeshStandardMaterial({ roughness: 0.6 }), blocks);
  const m = new THREE.Matrix4();
  const color = new THREE.Color();
  for (let i = 0; i < blocks; i++) {
    const a = (i / blocks) * Math.PI * 2;
    const r = lobby.fence + 0.4;
    m.makeRotationY(a + Math.PI / 2).setPosition(Math.sin(a) * r, 0.45, Math.cos(a) * r);
    fence.setMatrixAt(i, m);
    fence.setColorAt(i, color.set(i % 2 ? '#ffffff' : '#ff3b4e'));
  }
  fence.castShadow = fence.receiveShadow = true;
  group.add(fence);

  // Trees in a loose ring outside the fence.
  if (props) {
    const kinds = ['tree_round', 'tree_pine', 'tree_blossom', 'tree_birch', 'tree_cypress'].filter((k) => props[k]?.length);
    const items = [];
    const count = Math.round(lobby.fence * 1.4);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.sin(i * 12.9) * 0.02;
      const r = lobby.fence + 9 + ((i * 37) % 23);
      const name = kinds[i % kinds.length];
      if (!name) break;
      items.push({ name, variant: i % props[name].length, x: Math.sin(a) * r, y: 0, z: Math.cos(a) * r, turn: i * 2.4, scale: 1 + ((i * 7) % 5) * 0.12, tint: i });
    }
    const trees = batchProps(props, items);
    if (trees) group.add(trees);
  }

  // The platforms.
  const signs = [];
  const rings = [];
  lobby.platforms.forEach((p, i) => {
    const color = p.kind === 'map' ? MAP_COLORS[i % MAP_COLORS.length] : SPECIAL[p.kind].color;
    if (p.kind === 'map') {
      // The map's picture, drawn once: for the sign, which is redrawn as the votes change.
      p.picture = Object.assign(document.createElement('canvas'), { width: PICTURE.w, height: PICTURE.h });
      p.length = drawPreview(p.picture, p.map).length;
    }
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(PLATFORM_RADIUS + 0.2, PLATFORM_RADIUS + 1.2, PLATFORM_HEIGHT, 64),
      new THREE.MeshStandardMaterial({ color, roughness: 0.5 }),
    );
    base.position.set(p.x, PLATFORM_HEIGHT / 2, p.z);
    base.castShadow = base.receiveShadow = true;
    const top = new THREE.Mesh(new THREE.CircleGeometry(PLATFORM_RADIUS, 64), new THREE.MeshStandardMaterial({ map: topTexture(p, color), roughness: 0.7 }));
    top.rotation.x = -Math.PI / 2;
    top.rotation.z = p.angle; // the picture faces the middle of the plaza
    top.position.set(p.x, PLATFORM_HEIGHT + 0.01, p.z);
    top.receiveShadow = true;
    // A glowing ring that fills as someone waits on the platform.
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(PLATFORM_RADIUS + 0.15, 0.18, 8, 96),
      new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: 0.4, roughness: 0.4 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(p.x, PLATFORM_HEIGHT + 0.05, p.z);
    rings.push(ring);

    // The sign stands on the far side, facing the middle.
    const out = [Math.sin(p.angle), Math.cos(p.angle)];
    const away = PLATFORM_RADIUS + 3.5; // far enough back to read the whole sign while parked
    const sx = p.x + out[0] * away;
    const sz = p.z + out[1] * away;
    const canvas = Object.assign(document.createElement('canvas'), SIGN);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const [bw, bh] = [8, (8 * SIGN.height) / SIGN.width];
    const middle = 2.2 + bh / 2; // the sign's bottom edge 2.2 m up, clear of the karts
    const board = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshBasicMaterial({ map: texture, alphaTest: 0.5 })); // solid, so the posts behind stay hidden
    board.position.set(sx, middle, sz);
    board.rotation.y = p.angle + Math.PI; // facing the middle
    const back = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshStandardMaterial({ color: '#2d2a3a' }));
    back.position.set(sx + out[0] * 0.02, middle, sz + out[1] * 0.02);
    back.rotation.y = p.angle;
    const postMaterial = new THREE.MeshStandardMaterial({ color: '#4a4458', roughness: 0.6 });
    for (const side of [-3, 3]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, middle, 10), postMaterial);
      post.position.set(sx + out[1] * side + out[0] * 0.25, middle / 2, sz - out[0] * side + out[1] * 0.25);
      post.castShadow = true;
      group.add(post);
    }
    group.add(base, top, ring, board, back);
    signs.push({ canvas, texture, color, key: null });
  });

  // who: everyone in the lobby, [{ seat: { on, held, vote } (lobby.seat), color, label }], label
  // being what their chip on a sign says (P1, or a name's first letters online). Every frame.
  function update(who, time) {
    const seats = who.map((w) => w.seat);
    lobby.platforms.forEach((p, i) => {
      const parked = seats.filter((s) => s?.on === p);
      const voted = who.filter((w) => w.seat?.vote === p);
      const fill = parked.length ? Math.min(1, Math.max(...parked.map((s) => s.held)) / HOLD) : 0;
      const ring = rings[i];
      ring.material.emissiveIntensity = voted.length ? 1.6 + Math.sin(time * 4) * 0.3 : 0.4 + fill * 2.2;
      ring.scale.setScalar(1 + fill * 0.04);
      const s = signs[i];
      const key = voted.map((w) => `${w.label}${w.color}`).join();
      if (s.key !== key) {
        s.key = key;
        drawSign(s.canvas.getContext('2d'), p, s.color, voted);
        s.texture.needsUpdate = true;
      }
    });
  }

  return { group, update };
}

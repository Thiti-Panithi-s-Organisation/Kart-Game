// The game loop: read input, step the physics, draw, update the on-screen text.

import { createTrack } from './track.js';
import { stepKart, driftTier, LOOP_SAFE_SPEED } from './kart.js';
import { readInput, keyPressed, getPad, rumble, learn, stopLearning, forgetPad } from './input.js';
import { tuning, SLIDERS, saveTuning, resetTuning } from './tuning.js';
import { createScene } from './scene.js';
import { createMenu } from './menu.js';
import { tuneFor } from './garage.js';
import { lapsFor } from './maps.js';
import { POWERS, createCubes, stepCubes, pickUp, drawIcon } from './powers.js';
import { createRacer, lineUp, IDLE } from './racers.js';
import { createMinimap } from './minimap.js';
import { createDummies } from './dummies.js';

const STEP = 1 / 120; // physics always runs at this rate, whatever the screen does
const COUNTDOWN = 3;
const SMOOTHED = ['x', 'y', 'z', 'heading', 'lean', 'pitch', 'steer', 'speed'];

const $ = (id) => document.getElementById(id);
const scene = createScene();
await scene.ready; // the Blender props
const menu = createMenu(startRace);
const minimap = createMinimap($('minimap'));
const dummies = createDummies();
const icons = Object.fromEntries(Object.keys(POWERS).map((id) => [id, drawIcon(id)]));

let track;
let cubes;
let laps;
let bestKey; // each map keeps its own record
let best;
let racers = []; // everyone in the race, in grid order
let player; // the racer on this screen: the camera follows them and the controls drive them
let clock; // below zero while counting down
let snapCamera;
let fx = {}; // what happened to the player since the last frame, for effects

function startRace(map) {
  track = createTrack(map);
  cubes = createCubes(track);
  laps = lapsFor(track.length);
  bestKey = `kart-best-${map.id}`;
  // The first map's record was saved under another name before there were more maps.
  const old = map.id === 'loop' ? localStorage.getItem('kart-best-1906') : 0;
  best = Number(localStorage.getItem(bestKey) || old) || 0;
  scene.load(track, cubes, map.biome);
  // Only you for now. Computer racers and players online join this list, each with their own build and look.
  player = createRacer({ id: 'you', name: menu.look?.name || 'You', control: 'local', build: menu.racer, look: menu.look });
  racers = [player];
  scene.setRacer(player.build, player.look);
  scene.setOthers(racers.filter((r) => r !== player));
  minimap.load(track);
  document.body.classList.add('racing');
  restart();
}

function openMenu() {
  document.body.classList.remove('racing');
  menu.open();
}

function restart() {
  racers.forEach((r, slot) => lineUp(r, track, slot));
  for (const c of cubes) c.wait = 0;
  clock = -COUNTDOWN;
  snapCamera = true;
  dummies.reset();
}

function step(input) {
  for (const r of racers) r.before = { ...r.kart };
  const wasCounting = clock < 0;
  // Clock Nap stops the race clock. ASSUMPTION: only the player's nap does, as it did with one racer.
  if (clock < 0 || !player.kart.active.nap) clock += STEP;
  if (clock < 0) return;
  if (wasCounting) clock = 0;

  dummies.step(STEP);
  if (racers.some((r) => !r.finished)) stepCubes(cubes, STEP);
  for (const r of racers) {
    r.lapTime += STEP;
    const controls = r.finished ? IDLE : r.control === 'local' ? input : r.input;
    const events = stepKart(r.kart, controls, STEP, track, r.T);
    const got = !r.finished && pickUp(cubes, r.kart);
    if (events.respawned) r.before = { ...r.kart }; // jump there, do not slide there
    if (r === player) feel(events, got);
    countLap(r);
  }
}

// Effects and rumble, for the player only.
function feel(events, got) {
  fx.landed ||= events.landed;
  fx.bump = Math.max(fx.bump || 0, events.bump > 3 ? events.bump : 0);
  fx.boosted = Math.max(fx.boosted || 0, events.boosted);
  fx.used ||= events.used;
  fx.wiped ||= events.wiped;
  fx.pad ||= events.pad;
  fx.airJump ||= events.airJump;
  if (events.pad) rumble(0.5, 150);
  if (got) rumble(0.3, 80);
  if (events.wiped) rumble(1, 400);
  if (events.respawned) snapCamera = true;
  if (events.landed) rumble(0.5, 120);
  if (events.airJump) rumble(0.35, 90);
  if (events.used) rumble(0.6, 200);
  if (events.bump) rumble(Math.min(1, events.bump / 20), 120);
  if (events.boosted) rumble(0.4 + events.boosted * 0.2, 200);
}

function countLap(r) {
  if (r.finished || r.kart.travel < r.lap * track.length) return;
  // The best lap on this computer is the player's own.
  if (r === player && (!best || r.lapTime < best)) {
    best = r.lapTime;
    localStorage.setItem(bestKey, String(best));
  }
  r.lapTime = 0;
  if (r.lap === laps) r.finished = clock;
  else r.lap++;
}

const time = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;

const loopAhead = (metres, kart = player.kart) => track.loops.some((l) => kart.trackAt > l - metres && kart.trackAt < l);
// A canyon jump coming up (or being climbed) and not fast enough to clear it.
const canyonAhead = (kart = player.kart) => track.ramps.some((r) => r.type === 'canyon'
  && kart.trackAt > r.at - 110 && kart.trackAt < r.at + r.launch) && kart.speed < 29 && kart.grounded;

function drawHud() {
  const { kart, lap, finished } = player;
  $('speed').textContent = Math.round(Math.abs(kart.speed) * 3);
  $('lap').textContent = `Lap ${lap}/${laps}`;
  $('time').textContent = time(finished || Math.max(0, clock));
  // Every racer on the map. Remote players join this list once there is multiplayer.
  minimap.draw([...dummies.markers(track), { x: kart.x, z: kart.z, heading: kart.heading, you: true }]);
  $('best').textContent = best ? `Best lap ${time(best)}` : '';
  $('time').classList.toggle('napping', kart.active.nap > 0);

  if ($('slot').dataset.item !== (kart.item || '')) {
    $('slot').dataset.item = kart.item || '';
    $('slot').replaceChildren(...(kart.item ? [icons[kart.item]] : []));
    $('itemName').textContent = kart.item ? POWERS[kart.item].name : '';
    $('itemDoes').textContent = kart.item ? POWERS[kart.item].does : '';
  }
  $('active').textContent = Object.keys(POWERS).filter((id) => kart.active[id] > 0)
    .map((id) => `${POWERS[id].name} ${Math.ceil(kart.active[id])}`).join('   ');

  const pad = getPad();
  $('pad').textContent = pad
    ? `Controller ready: ${pad.id.split('(')[0].trim()}`
    : 'Press any controller button to connect';
  $('pad').classList.toggle('on', !!pad);

  let big = '';
  if (clock < 0) big = String(Math.ceil(-clock));
  else if (clock < 0.8) big = 'GO!';
  else if (finished) big = 'Finished!';
  else if (kart.crash) big = 'Wipeout!';
  else if (!kart.loop && kart.speed < LOOP_SAFE_SPEED && loopAhead(35)) big = 'Faster!';
  else if (canyonAhead()) big = 'Faster!';
  $('big').textContent = big;
  $('small').textContent = finished ? `${time(finished)}. Press Start or R to race again, or M for the garage and maps`
    : kart.crash ? (kart.crash.floor ? 'Into the canyon! Hit the ramp faster, or glide further.' : 'Too slow for the loop!') : '';
}

// --- Panels ---

function drawSliders() {
  $('sliders').replaceChildren(...Object.entries(SLIDERS).map(([key, [label, min, max, stepBy]]) => {
    const row = document.createElement('label');
    const name = document.createElement('span');
    const slider = Object.assign(document.createElement('input'), { type: 'range', min, max, step: stepBy });
    slider.value = tuning[key];
    const show = () => { name.textContent = `${label}: ${tuning[key]}`; };
    slider.oninput = () => { tuning[key] = Number(slider.value); saveTuning(); show(); };
    show();
    row.append(name, slider);
    return row;
  }));
}

function toggle(id) {
  const opening = $(id).hidden;
  $('tune').hidden = $('controller').hidden = true;
  $(id).hidden = !opening;
  if ($('controller').hidden) stopLearning();
}

function drawPadTest() {
  if ($('controller').hidden) return;
  const pad = getPad();
  if (!pad) { $('padtest').textContent = 'No controller found yet. Press a button on it.'; return; }
  const held = pad.buttons.map((b, i) => (b.pressed ? i : null)).filter((i) => i !== null);
  $('padtest').textContent = `${pad.id}\nSticks: ${pad.axes.map((a) => a.toFixed(2)).join('  ')}\nButtons held: ${held.join(', ') || 'none'}`;
}

function toggleGraphics() {
  scene.toggleQuality();
  showGraphics();
}
const showGraphics = () => { $('gfxButton').textContent = `Graphics: ${scene.high ? 'High' : 'Low'} (G)`; };
showGraphics();
$('gfxButton').onclick = toggleGraphics;
$('tuneButton').onclick = () => toggle('tune');
$('mapsButton').onclick = () => { if (!menu.isOpen()) openMenu(); };
$('padButton').onclick = () => toggle('controller');
$('resetTuning').onclick = () => { resetTuning(); drawSliders(); };
$('learn').onclick = () => {
  if (getPad()) learn((text) => { $('prompt').textContent = text; });
  else $('prompt').textContent = 'Connect a controller first.';
};
$('forget').onclick = () => { stopLearning(); forgetPad(); $('prompt').textContent = 'Back to the normal buttons.'; };
for (const b of document.querySelectorAll('button')) b.addEventListener('click', () => b.blur());

// --- Loop ---

let last = performance.now();
let owed = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;

  const input = readInput();
  if (keyPressed('KeyT')) toggle('tune');
  if (keyPressed('KeyC')) toggle('controller');
  if (keyPressed('KeyG')) toggleGraphics();
  drawPadTest();
  const mapsPressed = keyPressed('KeyM');
  if (menu.isOpen()) {
    menu.update(input, dt);
    owed = 0;
    return;
  }
  if (mapsPressed) { openMenu(); return; }
  if (input.restart) restart();

  owed += dt;
  for (const r of racers) r.T = tuneFor(tuning, r.build);
  while (owed >= STEP) {
    step(input);
    owed -= STEP;
  }

  // Draw between the last two physics steps so motion stays smooth on any screen.
  const mix = owed / STEP;
  const { kart, T } = player;
  const others = racers.filter((r) => r !== player).map((r) => ({
    id: r.id, view: smooth(r, mix), boosting: r.kart.boost > 0, gliding: r.kart.gliding,
    active: r.kart.active, wrecked: !!r.kart.crash?.landed, T: r.T,
  }));
  scene.render(smooth(player, mix), {
    boosting: kart.boost > 0, drifting: kart.driftDir !== 0, tier: driftTier(kart), active: kart.active,
    grounded: kart.grounded, gliding: kart.gliding, looping: !!kart.loop,
    nearLoop: !!kart.loop || loopAhead(45),
    crashing: !!kart.crash, wrecked: !!kart.crash?.landed, snapCamera,
    onGrass: kart.onGrass || kart.onDirt, branch: kart.branch, finished: !!player.finished, fx,
  }, T, dt, others);
  snapCamera = false;
  fx = {};

  drawHud();
}

function smooth({ kart, before }, mix) {
  // A full turn round a loop ends where it began, so do not draw the kart spinning back.
  before.pitch += Math.round((kart.pitch - before.pitch) / (Math.PI * 2)) * Math.PI * 2;
  const view = {};
  for (const k of SMOOTHED) view[k] = before[k] + (kart[k] - before[k]) * mix;
  return view;
}

// For testing: open the game with #debug to reach the karts from the browser console.
// game.addRacer() puts a standing kart with your build on the grid, to see more than one racer.
if (location.hash === '#debug') {
  window.game = {
    get kart() { return player.kart; }, get racers() { return racers; }, get player() { return player; },
    get track() { return track; }, restart, scene,
    snap() { player.before = { ...player.kart }; snapCamera = true; },
    addRacer(o = {}) {
      const r = createRacer({ id: `test-${racers.length}`, name: `Racer ${racers.length + 1}`, control: 'ai', build: menu.racer, look: menu.look, ...o });
      racers.push(r);
      lineUp(r, track, racers.length - 1);
      scene.setOthers(racers.filter((x) => x !== player));
      return r;
    },
  };
}

openMenu();
drawSliders();
$('loading').remove();
requestAnimationFrame(frame);

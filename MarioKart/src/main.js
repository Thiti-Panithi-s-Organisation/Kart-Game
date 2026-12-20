// The game loop: read input, step the physics, draw, update the on-screen text.

import { createTrack } from './track.js';
import { stepKart, driftTier, LOOP_SAFE_SPEED } from './kart.js';
import { readInput, keyPressed, getPad, rumble, learn, stopLearning, forgetPad } from './input.js';
import * as motion from './motion.js';
import { tuning, DEFAULTS, SLIDERS, resetTuning, isTuned, isMaxed, maxTuning } from './tuning.js';
import { createScene, layout } from './scene.js';
import { createMenu } from './menu.js';
import { tuneFor } from './garage.js';
import { classTune } from './classes.js';
import { lapsFor } from './maps.js';
import { POWERS, createCubes, stepCubes, pickUp, drawIcon, bandFor, useItem, stepThings, aiItemRule, aiSeekBox } from './powers.js';
import { createRacer, lineUp, IDLE } from './racers.js';
import { GRID_SIZE, makeComputerRacers, drive, resetDriver, setItemRule } from './ai.js';
import { createMinimap } from './minimap.js';
import { createDummies } from './dummies.js';
import { drawFace } from './face.js';
import { PLAYER_COLORS, lookOf, nameOf } from './players.js';

const STEP = 1 / 120; // physics always runs at this rate, whatever the screen does
const COUNTDOWN = 3;
const SMOOTHED = ['x', 'y', 'z', 'heading', 'lean', 'pitch', 'steer', 'speed'];

const $ = (id) => document.getElementById(id);
const scene = createScene();
await scene.ready; // the Blender props
const menu = createMenu(startRace);
const minimap = createMinimap($('minimap'));
const dummies = createDummies();
// A fresh picture each time, so every player's screen can show the same power-up at once.
// The powers that work on you, shown with their seconds left under the slots.
const SHOWN_ACTIVE = ['sauce', 'moon', 'bubble', 'brolly', 'magnet', 'sling'];
const icons = Object.fromEntries(Object.keys(POWERS).map((id) => [id, () => drawIcon(id)]));

let track;
let cubes;
let things = []; // what racers have thrown or dropped on the road (powers.js)
let race = null; // { racers, places, things, track }: what the power-ups need to know, each step
let laps;
let bestKey; // each map keeps its own record
let best;
let racers = []; // everyone in the race, in grid order
let locals = []; // the players on this computer, one screen each, player 1 first
let player; // player 1: their best laps are saved, and the menu and panels are theirs
let huds = []; // each local player's on-screen numbers, by screen
let clock; // below zero while counting down

function startRace(map) {
  track = createTrack(map);
  cubes = createCubes(track);
  things = [];
  laps = lapsFor(track.length);
  // Each map keeps a record per engine class. v2: the roads got wider and the hairpins came in,
  // so records from before do not compare.
  bestKey = `kart-best-v3-${map.id}-${menu.engineClass.id}`;
  best = Number(localStorage.getItem(bestKey)) || 0;
  scene.load(track, cubes, map.biome);
  // Every race from the menus starts on the normal numbers; slider play lasts one race.
  // Split screen (two or more players here) starts maxed out instead. 0 still goes back to normal.
  resetTuning();
  if (menu.players.list.length > 1) maxTuning();
  drawSliders();
  // Everyone on this computer, one screen each.
  locals = menu.players.list.map((p, seat) => {
    const r = createRacer({ id: `p${seat + 1}`, name: nameOf(p) || `Player ${seat + 1}`, control: 'local', build: p.build, look: lookOf(p), char: p.char });
    r.seat = seat; // which keys and controller drive them, see input.js
    return r;
  });
  player = locals[0];
  // Computer racers fill the grid, each with a roster driver none of the players picked. They start
  // in front and the players at the back, so there is a pack to chase. Players online will take
  // places from the computer racers later.
  const computers = makeComputerRacers(GRID_SIZE - locals.length, locals);
  racers = [...computers, ...locals];
  scene.setRacers(racers);
  scene.setScreens(locals.length);
  makeHuds();
  minimap.load(track);
  document.body.classList.add('racing');
  restart();
}

function openMenu() {
  document.body.classList.remove('racing');
  $('tune').hidden = true; // the sliders belong to a race
  menu.open();
}

function restart() {
  racers.forEach((r, slot) => {
    lineUp(r, track, slot);
    if (r.ai) resetDriver(r);
    r.fx = {};
    r.snapCamera = true;
  });
  for (const c of cubes) c.wait = 0;
  things.length = 0;
  clock = -COUNTDOWN;
  dummies.reset();
}

// One set of on-screen numbers per player, over their part of the window.
function makeHuds() {
  const rects = layout(locals.length);
  huds = locals.map((r, i) => {
    const el = $('screenHud').content.firstElementChild.cloneNode(true);
    const [left, top, width, height] = rects[i];
    Object.assign(el.style, { left: `${left * 100}%`, top: `${top * 100}%`, width: `${width * 100}%`, height: `${height * 100}%` });
    el.classList.toggle('east', left >= 0.5); // the right-hand column: numbers on the right
    const part = (name) => el.querySelector(`.${name}`);
    const who = part('who');
    who.textContent = locals.length > 1 ? `P${i + 1} ${r.name}` : '';
    who.style.background = PLAYER_COLORS[i];
    return Object.fromEntries(['lap', 'time', 'best', 'place', 'speed', 'slot', 'slot2', 'uses', 'itemName', 'itemDoes', 'active', 'big', 'small', 'frosting', 'glitter', 'dark']
      .map((name) => [name, part(name)]).concat([['el', el]]));
  });
  $('screens').replaceChildren(...huds.map((h) => h.el));
  document.body.classList.toggle('split', locals.length > 1);
  for (let n = 2; n <= 4; n++) document.body.classList.toggle(`players-${n}`, locals.length === n);
}

function step(inputs) {
  for (const r of racers) r.before = { ...r.kart };
  const wasCounting = clock < 0;
  clock += STEP;
  if (clock < 0) { motion.recentre(); return; } // however you hold it now is straight ahead
  if (wasCounting) clock = 0;

  dummies.step(STEP);
  if (racers.some((r) => !r.finished)) stepCubes(cubes, STEP);
  race = { racers, places: places(), things, track };
  for (const r of racers) {
    r.lapTime += STEP;
    if (r.control === 'ai' && !r.finished) {
      aiSeekBox(r, cubes, track);
      drive(r, track, racers, STEP, locals);
    }
    const controls = r.finished ? IDLE : r.control === 'local' ? inputs[r.seat] : r.input;
    const events = stepKart(r.kart, controls, STEP, track, r.T);
    if (events.used) useItem(r, events.used, race);
    const got = !r.finished && pickUp(cubes, r.kart, bandFor(race.places.get(r), racers.length));
    if (events.respawned) r.before = { ...r.kart }; // jump there, do not slide there
    feel(r, events, got);
    countLap(r);
  }
  stepThings(race, STEP);
  for (const r of racers) {
    r.fx.hit ||= r.kart.hitFx;
    if (r.kart.hitFx && r.control === 'local') rumble(r.kart.hitFx === 'blocked' ? 0.4 : 0.9, r.kart.hitFx === 'blocked' ? 120 : 350, r.seat);
    r.kart.hitFx = null;
  }
}

// Computer racers decide when to use their power-ups with the race in view (who is ahead, and where).
setItemRule((r, all, t) => aiItemRule(r, all, t, race?.places));

// What happened to a racer since the last frame, for effects; and rumble, for players here.
function feel(r, events, got) {
  const fx = r.fx;
  fx.landed ||= events.landed;
  fx.bump = Math.max(fx.bump || 0, events.bump > 3 ? events.bump : 0);
  fx.boosted = Math.max(fx.boosted || 0, events.boosted);
  fx.used ||= events.used;
  fx.wiped ||= events.wiped;
  fx.pad ||= events.pad;
  fx.airJump ||= events.airJump;
  if (events.respawned) r.snapCamera = true;
  if (r.control !== 'local') return;
  const buzz = (strength, ms) => rumble(strength, ms, r.seat);
  if (events.pad) buzz(0.5, 150);
  if (got) buzz(0.3, 80);
  if (events.wiped) buzz(1, 400);
  if (events.landed) buzz(0.5, 120);
  if (events.airJump) buzz(0.35, 90);
  if (events.used) buzz(0.6, 200);
  if (events.bump) buzz(Math.min(1, events.bump / 20), 120);
  if (events.boosted) buzz(0.4 + events.boosted * 0.2, 200);
}

function countLap(r) {
  if (r.finished || r.kart.travel < r.lap * track.length) return;
  // The best lap on this computer: any player sitting at it can set it, but not with a tuned or
  // maxed-out kart, so a record is always one you can beat on the normal numbers.
  if (r.control === 'local' && !isTuned() && !r.build.maxed && (!best || r.lapTime < best)) {
    best = r.lapTime;
    localStorage.setItem(bestKey, String(best));
  }
  r.lapTime = 0;
  if (r.lap === laps) r.finished = clock;
  else r.lap++;
}

const time = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;

const loopAhead = (metres, kart) => track.loops.some((l) => kart.trackAt > l - metres && kart.trackAt < l);
// A canyon jump coming up (or being climbed) and not fast enough to clear it.
const canyonAhead = (kart) => track.ramps.some((r) => r.type === 'canyon'
  && kart.trackAt > r.at - 110 && kart.trackAt < r.at + r.launch) && kart.speed < 29 && kart.grounded;

// Places in the race: furthest round first, and finishers in the order they finished.
function places() {
  const order = [...racers].sort((a, b) => (a.finished && b.finished ? a.finished - b.finished
    : a.finished ? -1 : b.finished ? 1 : b.kart.travel - a.kart.travel));
  return new Map(order.map((r, i) => [r, i + 1]));
}
const ordinal = (n) => `${n}${['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;

function drawHud() {
  const place = places();
  const everyoneDone = locals.every((r) => r.finished);
  // Every racer on the map, as their driver's face, ringed in their player colour.
  minimap.draw([...dummies.markers(track), ...racers.map((r) => ({
    x: r.kart.x, z: r.kart.z, heading: r.kart.heading, look: r.look,
    you: r.control === 'local', color: r.control === 'local' ? PLAYER_COLORS[r.seat] : undefined,
  }))]);
  locals.forEach((r, i) => drawScreenHud(huds[i], r, place.get(r), everyoneDone));
  drawBoard(place, everyoneDone);

  const pad = getPad();
  $('pad').textContent = pad
    ? `Controller ready: ${pad.motion ? `${pad.name}${pad.ready ? ', tilt to steer' : ' (tilt not set up: C)'}` : pad.id.split('(')[0].trim()}`
    : 'Press any controller button to connect';
  $('pad').classList.toggle('on', !!pad);
}

// Once everyone here has finished: every racer in place order, with their finishing time.
// Computer racers still out on the track keep their place and finish while it is showing.
let boardKey = '';
function drawBoard(place, show) {
  $('board').hidden = !show;
  if (!show) { boardKey = ''; return; }
  const order = [...place.keys()].sort((a, b) => place.get(a) - place.get(b));
  const key = order.map((r) => `${r.id}:${r.finished}`).join();
  if (key === boardKey) return;
  boardKey = key;
  const winner = order[0].finished;
  $('boardRows').replaceChildren(...order.map((r, i) => {
    const row = document.createElement('li');
    const local = r.control === 'local';
    if (local) {
      row.classList.add('you');
      row.style.setProperty('--player', PLAYER_COLORS[r.seat]);
    }
    row.classList.toggle('racing', !r.finished);
    const pos = Object.assign(document.createElement('span'), { className: 'pos', textContent: ordinal(i + 1) });
    const face = Object.assign(document.createElement('canvas'), { width: 60, height: 60 });
    face.style.width = face.style.height = '30px';
    drawFace(face.getContext('2d'), r.look, 30, 30, 52);
    const name = document.createElement('span');
    if (local && locals.length > 1) name.append(Object.assign(document.createElement('span'), { className: 'tag', textContent: `P${r.seat + 1}` }));
    name.append(r.name);
    const t = Object.assign(document.createElement('span'), { className: 't' });
    t.textContent = !r.finished ? 'racing…' : i === 0 ? time(r.finished) : `+${(r.finished - winner).toFixed(2)}`;
    row.append(pos, face, name, t);
    return row;
  }));
}

function drawScreenHud(h, r, place, everyoneDone) {
  const { kart, lap, finished } = r;
  h.speed.textContent = Math.round(Math.abs(kart.speed) * 3);
  h.lap.textContent = `Lap ${lap}/${laps}`;
  h.time.textContent = time(finished || Math.max(0, clock));
  h.best.textContent = best ? `Best lap ${time(best)}` : '';
  h.place.textContent = racers.length > 1 ? ordinal(place) : '';

  // Two slots: the big one is used next, the small one moves up after it (or swap them round).
  const [front, back] = kart.items;
  const key = kart.items.map((it) => `${it.id}${it.uses}`).join();
  if (h.slot.dataset.items !== key) {
    h.slot.dataset.items = key;
    h.slot.replaceChildren(...(front ? [icons[front.id]()] : []));
    h.slot2.replaceChildren(...(back ? [icons[back.id]()] : []));
    h.uses.textContent = front && front.uses > 1 ? `×${front.uses}` : '';
    h.itemName.textContent = front ? POWERS[front.id].name : '';
    h.itemDoes.textContent = front ? POWERS[front.id].does : '';
  }
  h.active.textContent = SHOWN_ACTIVE.filter((id) => kart.active[id] > 0)
    .map((id) => `${POWERS[id].name} ${Math.ceil(kart.active[id])}`).join('   ');
  // Hit by something you can only see: frosting on the screen, a blur of glitter, or the dark.
  for (const id of ['frosting', 'glitter', 'dark']) {
    const left = kart.active[id] || 0;
    h[id].style.opacity = String(Math.min(1, left / 0.6));
  }

  let big = '';
  if (clock < 0) big = String(Math.ceil(-clock));
  else if (clock < 0.8) big = 'GO!';
  else if (finished) big = racers.length > 1 ? `${ordinal(place)}!` : 'Finished!';
  else if (kart.crash) big = 'Wipeout!';
  else if (!kart.loop && kart.speed < LOOP_SAFE_SPEED * Math.sqrt(r.T.loopGravity ?? 1) && loopAhead(35, kart)) big = 'Faster!';
  else if (canyonAhead(kart)) big = 'Faster!';
  if (everyoneDone) big = ''; // the leaderboard says it all
  h.big.textContent = big;
  h.small.textContent = everyoneDone ? '' : finished
    ? `${time(finished)}. Waiting for the others…`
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
    slider.oninput = () => { tuning[key] = Number(slider.value); show(); showTuned(); };
    show();
    row.append(name, slider);
    return row;
  }));
  showTuned();
}

// While the sliders are off normal, say so, and how to get back.
function showTuned() {
  $('tuned').hidden = !isTuned();
  $('tuned').textContent = isMaxed() ? 'Maxed-out kart: 0 to go back to normal' : 'Tuned kart: T to change, or Back to normal';
}

// 0 in a race: every slider to its best, or back to normal if they already are.
function toggleMaxTuning() {
  if (isMaxed()) resetTuning(); else maxTuning();
  drawSliders();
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
  const tilt = pad.motion ? `\nTilt: ${pad.ready ? `${pad.degrees.toFixed(0)}° = steer ${pad.tilt.toFixed(2)}` : 'not set up'}` : '';
  $('padtest').textContent = `${pad.id}\nSticks: ${pad.axes.map((a) => a.toFixed(2)).join('  ')}\nButtons held: ${held.join(', ') || 'none'}${tilt}`;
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
  if (getPad()?.motion) $('prompt').textContent = 'A motion controller knows its buttons already.';
  else if (getPad()) learn((text) => { $('prompt').textContent = text; });
  else $('prompt').textContent = 'Connect a controller first.';
};
// Tilt steering (motion.js). Setup prompts open the controller panel so you can see them.
motion.setPrompt((text) => {
  $('prompt').textContent = text;
  if ($('controller').hidden) toggle('controller');
});
$('motion').onclick = () => motion.connectNew();
$('tiltSetup').onclick = () => motion.calibrate();
if (!motion.supported()) $('motionNote').textContent = 'Tilt steering needs Chrome or Edge on a computer; this browser steers with the stick.';
$('forget').onclick = () => { stopLearning(); forgetPad(); $('prompt').textContent = 'Back to the normal buttons.'; };
for (const b of document.querySelectorAll('button')) b.addEventListener('click', () => b.blur());

// --- Loop ---

let last = performance.now();
let owed = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;

  if (keyPressed('KeyT') && document.body.classList.contains('racing')) toggle('tune');
  const zero = keyPressed('Digit0') + keyPressed('Numpad0') > 0; // both read, so neither is left waiting
  if (zero && document.body.classList.contains('racing')) toggleMaxTuning();
  if (keyPressed('KeyC')) toggle('controller');
  if (keyPressed('KeyG')) toggleGraphics();
  drawPadTest();
  const mapsPressed = keyPressed('KeyM');
  if (menu.isOpen()) {
    menu.update(readInput(-1), dt); // anybody can press on the menus; the player panels read their own
    owed = 0;
    return;
  }
  if (mapsPressed) { openMenu(); return; }
  const inputs = locals.map((r) => readInput(r.seat, { driving: true }));
  if (inputs.some((i) => i.restart)) restart();

  owed += dt;
  // The sliders (and 0 to max them) tune the players' karts. Computer karts keep the normal numbers.
  for (const r of racers) r.T = classTune(tuneFor(r.control === 'local' ? tuning : DEFAULTS, r.build), menu.engineClass);
  while (owed >= STEP) {
    step(inputs);
    owed -= STEP;
  }

  // Draw between the last two physics steps so motion stays smooth on any screen.
  const mix = owed / STEP;
  const shown = racers.map((r) => {
    const { kart } = r;
    return {
      id: r.id, view: smooth(r, mix), T: r.T, fx: r.fx,
      boosting: kart.boost > 0 || kart.surge > 0, spin: kart.spinLook, drifting: kart.driftDir !== 0, tier: driftTier(kart), active: kart.active,
      grounded: kart.grounded, gliding: kart.gliding, looping: !!kart.loop,
      crashing: !!kart.crash, wrecked: !!kart.crash?.landed,
      onGrass: kart.onGrass || kart.onDirt, branch: kart.branch, finished: !!r.finished,
    };
  });
  const follow = locals.map((r) => ({ id: r.id, snapCamera: r.snapCamera }));
  scene.render(dt, shown, follow, things);
  for (const r of racers) {
    r.snapCamera = false;
    r.fx = {};
  }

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
// game.addRacer() puts an extra standing kart with your build on the grid.
if (location.hash === '#debug') {
  window.game = {
    get kart() { return player.kart; }, get racers() { return racers; }, get player() { return player; },
    get track() { return track; }, restart, scene,
    snap() { for (const r of locals) { r.before = { ...r.kart }; r.snapCamera = true; } },
    addRacer(o = {}) {
      const r = createRacer({ id: `test-${racers.length}`, name: `Racer ${racers.length + 1}`, control: 'remote', build: player.build, look: player.look, char: player.char, ...o });
      racers.push(r);
      lineUp(r, track, racers.length - 1);
      r.fx = {};
      scene.setRacers(racers);
      return r;
    },
  };
}

openMenu();
drawSliders();
$('loading').remove();
requestAnimationFrame(frame);

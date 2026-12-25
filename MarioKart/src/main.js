// The game loop: read input, step the physics, draw, update the on-screen text.

import { createTrack } from './track.js';
import { stepKart, driftTier, LOOP_SAFE_SPEED } from './kart.js';
import { readInput, keyPressed, getPad, rumble, learn, stopLearning, forgetPad } from './input.js';
import * as motion from './motion.js';
import { tuning, DEFAULTS, SLIDERS, resetTuning, isTuned, isMaxed, maxTuning, splitScreenSteering, isSplitScreenSteering } from './tuning.js';
import { createScene, layout } from './scene.js';
import { createMenu } from './menu.js';
import { tuneFor } from './garage.js';
import { classTune, classById, CLASSES } from './classes.js';
import { lapsFor, BUILT_IN } from './maps.js';
import { POWERS, createCubes, stepCubes, pickUp, drawIcon, bandFor, useItem, stepThings, aiItemRule, aiSeekBox } from './powers.js';
import { createRacer, lineUp, IDLE } from './racers.js';
import { GRID_SIZE, makeComputerRacers, drive, resetDriver, setItemRule } from './ai.js';
import { createMinimap } from './minimap.js';
import { createDummies } from './dummies.js';
import { drawFace } from './face.js';
import { createLobby, HOLD } from './lobby.js';
import { buildLobbyWorld } from './lobbyworld.js';
import { PLAYER_COLORS, lookOf } from './players.js';
import * as board from './leaderboard.js';
import { startAccounts, accountName, onAccount, signedIn, cleanName } from './account.js';
import { online, stepRemote, wireOf, racerFromWire, memberRacer } from './online.js';
import { drawAccount } from './accountui.js';
import { createOnlinePanel } from './onlineui.js';
import { rankedWanted, setRankedWanted, normalBuild } from './ranked.js';

const STEP = 1 / 120; // physics always runs at this rate, whatever the screen does
const COUNTDOWN = 3;
const SMOOTHED = ['x', 'y', 'z', 'heading', 'lean', 'pitch', 'steer', 'speed'];

const $ = (id) => document.getElementById(id);
const scene = createScene();
await scene.ready; // the Blender props
const menu = createMenu(startRace, openLobby);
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
let raceMap; // the map being raced, for the world leaderboard
let bestKey; // each map keeps its own record
let best;
let racers = []; // everyone in the race, in grid order
let locals = []; // the players on this computer, one screen each, player 1 first
let player; // player 1: their best laps are saved, and the menu and panels are theirs
let huds = []; // each local player's on-screen numbers, by screen
let clock; // below zero while counting down
let lobby = null; // while everyone drives round the lobby to vote: { rules, world, time, done }
let raceClass = CLASSES[1]; // the engine class of the race on now (online: the host's)
let rankedRace = false; // this race counts for the world leaderboards (ranked.js)

// The name a player here goes by: player 1 is the signed-in account, the others are guests.
const localName = (seat) => (seat === 0 ? accountName() || 'Guest' : `Guest ${seat + 1}`);

// net: an online race ({ racers, cls }, see startOnlineRace); left out for a race on this computer.
function startRace(map, net = null) {
  leaveLobby();
  track = createTrack(map);
  raceMap = map;
  raceClass = net ? net.cls : menu.engineClass;
  // Ranked: ticked in the lobby, and one player alone here. Normal kart, no tuning (ranked.js).
  rankedRace = !net && menu.players.list.length === 1 && rankedWanted();
  document.body.classList.toggle('ranked', rankedRace);
  if (rankedRace && menu.players.list[0].build.maxed) {
    menu.players.list[0].build = normalBuild(menu.players.list[0].build);
    menu.players.save();
  }
  cubes = createCubes(track);
  things = [];
  laps = lapsFor(track.length);
  // Each map keeps a record per engine class. v2: the roads got wider and the hairpins came in,
  // so records from before do not compare.
  bestKey = `kart-best-v3-${map.id}-${raceClass.id}`;
  best = Number(localStorage.getItem(bestKey)) || 0;
  scene.load(track, cubes, map.biome);
  // Every race from the menus starts on the normal numbers; slider play lasts one race.
  // Split screen (two or more players here) starts with the steering 30% sharper, the rest normal.
  resetTuning();
  if (menu.players.list.length > 1 && !net) splitScreenSteering();
  drawSliders();
  if (net) {
    // Online: the grid came from the host; one player here.
    racers = net.racers;
    locals = racers.filter((r) => r.control === 'local');
    online.setRacers(racers);
  } else {
    // Everyone on this computer, one screen each.
    locals = menu.players.list.map((p, seat) => {
      const r = createRacer({ id: `p${seat + 1}`, name: localName(seat), control: 'local', build: p.build, look: lookOf(p), char: p.char });
      r.seat = seat; // which keys and controller drive them, see input.js
      return r;
    });
    // Computer racers fill the grid, each with a roster driver none of the players picked. They start
    // in front and the players at the back, so there is a pack to chase.
    const computers = makeComputerRacers(GRID_SIZE - locals.length, locals);
    racers = [...computers, ...locals];
  }
  player = locals[0];
  scene.setRacers(racers);
  scene.setScreens(locals.length);
  makeHuds();
  minimap.load(track);
  document.body.classList.add('racing');
  restart();
}

function openMenu() {
  leaveLobby();
  document.body.classList.remove('racing', 'ranked');
  $('tune').hidden = true; // the sliders belong to a race
  menu.open();
}

// --- The lobby: drive onto a map's platform and park there to vote (lobby.js) ---
// Offline: everyone on this computer. Online: everyone in the room, each driving on their own
// computer; votes go to the host, who decides and starts the race (online.js).

// Online players' colours, by their place in the room, for name tags and the chips on the signs.
const ONLINE_COLORS = ['#ff5a3c', '#2f8bff', '#2fb35a', '#ffb81f', '#b16cff', '#1fbfbf'];
const initials = (name) => (String(name).replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2) || '?').toUpperCase();

// The platforms online: the maps (a built-in one by id, a drawn one whole) and the garage. Drawing
// and editing maps would change the vote under everyone's wheels, so those stay offline.
const entriesToWire = (entries) => entries.filter((e) => e.kind === 'map' || e.kind === 'garage')
  .map((e) => (e.kind === 'map' ? { kind: 'map', map: BUILT_IN.includes(e.map) ? { id: e.map.id } : e.map } : { kind: 'garage' }));
const entriesFromWire = (list) => list.map((e) => {
  if (e?.kind === 'garage') return { kind: 'garage' };
  if (e?.kind !== 'map') return null;
  // A drawn map never counts for the world boards, whatever it is called.
  return { kind: 'map', map: BUILT_IN.find((m) => m.id === e.map?.id) || { ...e.map, id: `net-${String(e.map?.id).slice(0, 24)}` } };
}).filter(Boolean);
const lobbyEntries = () => [...menu.maps().map((map) => ({ kind: 'map', map })), { kind: 'draw' }, { kind: 'edit' }, { kind: 'garage' }];

// From the menus (Ready on the vehicle screen). In a room, that is the room's lobby.
function openLobby() {
  if (online.active && online.lobbyEntries && !online.roomRacing) { openOnlineLobby(); return; }
  enterLobby(lobbyEntries(), null);
}

// Host: everyone in the room into the lobby (a new room, or after a race).
function hostLobby() {
  online.openLobby(entriesToWire(lobbyEntries()));
  openOnlineLobby();
}
function openOnlineLobby() {
  $('menu').hidden = true;
  $('online').hidden = true;
  enterLobby(entriesFromWire(online.lobbyEntries || []), online);
}

function enterLobby(entries, net) {
  const rules = createLobby(entries);
  const world = buildLobbyWorld(rules, scene.props);
  scene.loadLobby(rules.track, world.group);
  resetTuning(); // the lobby drives on the normal numbers; the race sets its own
  drawSliders();
  things = [];
  lobby = { rules, world, time: 0, done: null, swapWas: true, net: !!net, go: null, was: {} };
  if (net) {
    racers = [];
    syncLobbyRacers();
  } else {
    const count = menu.players.list.length;
    locals = menu.players.list.map((p, seat) => {
      const r = createRacer({ id: `p${seat + 1}`, name: localName(seat), control: 'local', build: p.build, look: lookOf(p), char: p.char });
      Object.assign(r, { seat, key: seat, label: `P${seat + 1}`, color: PLAYER_COLORS[seat] });
      placeInLobby(r, seat, count);
      return r;
    });
    racers = locals;
    scene.setRacers(racers);
  }
  player = locals[0];
  scene.setScreens(locals.length);
  makeHuds();
  document.body.classList.add('racing', 'lobby');
  document.body.classList.remove('ranked');
  // The Ranked box is only for one player on their own (online races are never ranked).
  document.body.classList.toggle('solo', !net && locals.length === 1);
  drawRankedBox();
  drawGoMenu();
  $('tune').hidden = true;
  if (net) applyVotes(online.votes);
}

function placeInLobby(r, slot, count) {
  r.kart = lobby.rules.spawn(slot, count);
  Object.assign(r, { before: { ...r.kart }, fx: {}, snapCamera: true, lap: 1, lapTime: 0, finished: 0 });
}

// Online: one kart for each person in the room, added and taken away as they come and go.
function syncLobbyRacers() {
  if (!lobby?.net) return;
  const list = online.members.some((m) => m.sid === online.sid) ? online.members
    : [...online.members, { sid: online.sid, name: accountName(), wire: wireOf(menu.players.list[0]) }];
  const me = menu.players.list[0];
  racers = racers.filter((r) => list.some((m) => m.sid === r.sid));
  list.forEach((m, i) => {
    let r = racers.find((x) => x.sid === m.sid);
    const color = ONLINE_COLORS[i % ONLINE_COLORS.length];
    if (!r) {
      const mine = m.sid === online.sid;
      const who = mine ? { build: wireBuild(me), look: lookOf(me), char: me.char } : racerFromWire(m.wire);
      r = createRacer({ id: `m-${m.sid}`, name: mine ? localName(0) : m.name, control: mine ? 'local' : 'remote', ...who });
      Object.assign(r, { sid: m.sid, key: m.sid, seat: mine ? 0 : undefined });
      placeInLobby(r, i, Math.max(list.length, 2));
      racers.push(r);
      if (!mine) online.addRacer(r);
    }
    Object.assign(r, { color, label: initials(r.name), tag: r.control === 'remote' ? { text: r.name, color } : null });
  });
  locals = racers.filter((r) => r.control === 'local');
  online.setRacers(racers, 'lobby');
  scene.setRacers(racers);
}

// Online: the host's list of everyone's votes. The host decides once everyone has voted.
function applyVotes(votes) {
  if (!lobby?.net) return;
  for (const r of racers) {
    const i = votes[r.sid];
    lobby.rules.seat(r.key).vote = Number.isInteger(i) ? lobby.rules.platforms[i] ?? null : null;
  }
  if (!online.isHost || lobby.done) return;
  const won = lobby.rules.winner(racers.map((r) => r.key));
  if (won) decide(won);
}
function decide(won) {
  online.announce(won.platform.index, won.tie);
  lobby.done = { ...won, at: lobby.time + 2.2 };
}
// Host: start without waiting for everyone (Start now in the Online panel): the votes cast so
// far decide, or any map if nobody has voted.
function startNow() {
  if (!lobby?.net || !online.isHost || lobby.done) return;
  const voted = racers.filter((r) => lobby.rules.seat(r.key).vote).map((r) => r.key);
  const maps = lobby.rules.platforms.filter((p) => p.kind === 'map');
  decide(lobby.rules.winner(voted) || { platform: maps[Math.floor(Math.random() * maps.length)], tie: false });
}

function leaveLobby() {
  lobby = null;
  $('goMenu').hidden = true;
  document.body.classList.remove('lobby', 'solo');
}

// What a platform that leads elsewhere opens.
function goFromLobby(kind) {
  if (online.inLobby) online.pause(); // the others keep the lobby; back here after the garage
  leaveLobby();
  document.body.classList.remove('racing');
  if (kind === 'draw') menu.showDraw();
  else if (kind === 'edit') menu.showMaps();
  else menu.showGarage();
}

// The lobby's Ranked box (one player only): click it, or press Swap (F, + or -).
function drawRankedBox() {
  $('rankedTick').checked = rankedWanted();
  $('rankedNote').textContent = !rankedWanted() ? 'Tick it to put your times on the world leaderboard.'
    : !board.ready() ? 'The world leaderboard is not switched on.'
    : !signedIn() ? 'Sign in (L) so your times go on the board.'
    : 'Your times go on the world leaderboard. Normal kart: no tuning, no maxed-out stats.';
}
function setRanked(on) {
  setRankedWanted(on);
  // Ranked karts are normal ones: take a maxed-out kart (Z) back to what its parts give.
  const p = menu.players.list[0];
  if (on && p.build.maxed) {
    p.build = normalBuild(p.build);
    menu.players.save();
    for (const r of locals) if (r.seat === 0) r.build = p.build;
  }
  drawRankedBox();
}
$('rankedTick').onchange = () => setRanked($('rankedTick').checked);

// --- Go to: a list of the platforms; picking one puts your kart on it (then park to vote) ---
// Tab or the Go to button opens it; on a controller, the power-up button (L or R). Left and right
// choose, Go picks, Brake closes. The mouse picks for player 1.
function drawGoMenu() {
  if (!lobby) return;
  const chosen = lobby.go?.index ?? -1;
  $('goList').replaceChildren(...lobby.rules.platforms.map((p, i) => {
    const b = Object.assign(document.createElement('button'), { textContent: titleOf(p) });
    b.setAttribute('aria-pressed', i === chosen);
    b.onclick = () => teleport(locals[0], i);
    return b;
  }));
}
function openGoMenu(r) {
  if (!lobby || lobby.done) return;
  lobby.go = { seat: r.seat, index: Math.max(0, lobby.rules.seat(r.key).on?.index ?? 0) };
  $('goMenu').hidden = false;
  drawGoMenu();
}
function closeGoMenu() {
  if (lobby) lobby.go = null;
  $('goMenu').hidden = true;
}
function teleport(r, index) {
  if (!lobby || lobby.done || !r) return;
  lobby.rules.teleport(r.kart, index);
  r.before = { ...r.kart };
  r.snapCamera = true;
  closeGoMenu();
}
$('goButton').onclick = () => { if (lobby) ($('goMenu').hidden ? openGoMenu(locals[0]) : closeGoMenu()); };
addEventListener('keydown', (e) => {
  if (e.code !== 'Tab' || !lobby || e.target.matches?.('input[type=text]')) return;
  e.preventDefault();
  if ($('goMenu').hidden) openGoMenu(locals[0]); else closeGoMenu();
});

// The menu's buttons on a controller (or the keys): each player's presses since last frame.
function goMenuInput(inputs) {
  for (const r of locals) {
    const now = inputs[r.seat];
    const was = lobby.was[r.seat] || { use: true, go: true, brake: true, steer: 0 };
    lobby.was[r.seat] = { use: now.use, go: now.go > 0.5, brake: now.brake > 0.5, steer: Math.abs(now.steer) > 0.5 ? Math.sign(now.steer) : 0 };
    const pressed = (k) => lobby.was[r.seat][k] && !was[k];
    if (!lobby.go) { if (pressed('use')) openGoMenu(r); continue; }
    if (lobby.go.seat !== r.seat) continue;
    const n = lobby.rules.platforms.length;
    const steer = lobby.was[r.seat].steer;
    if (steer && steer !== was.steer) { lobby.go.index = (lobby.go.index + steer + n) % n; drawGoMenu(); }
    if (pressed('go')) { teleport(r, lobby.go.index); return; }
    if (pressed('brake') || pressed('use')) closeGoMenu();
  }
}

function stepLobby(inputs) {
  const { rules } = lobby;
  for (const r of racers) {
    r.before = { ...r.kart };
    if (r.control === 'remote') { stepRemote(r, STEP); continue; } // driven on another computer
    const held = lobby.done || lobby.go?.seat === r.seat; // choosing in Go to: the kart waits
    const events = stepKart(r.kart, held ? IDLE : inputs[r.seat], STEP, rules.track, r.T);
    if (events.landed) r.fx.landed = true;
    if (events.airJump) r.fx.airJump = true;
    const hit = rules.keepIn(r.kart);
    if (hit > 3) { r.fx.bump = hit; rumble(Math.min(1, hit / 20), 120, r.seat); }
    if (lobby.done) continue;
    const happened = rules.update(r.key, r.kart, STEP);
    if (happened?.go) { goFromLobby(happened.go.kind); return; }
    if (happened?.voted) {
      rumble(0.5, 160, r.seat);
      if (lobby.net) online.vote(happened.voted.index); // the host counts it
      else {
        const won = rules.winner(locals.map((x) => x.key));
        if (won) lobby.done = { ...won, at: lobby.time + 2.2 };
      }
    }
  }
  online.afterStep(lobby.time);
}

function lobbyFrame(dt, inputs) {
  lobby.time += dt;
  const swap = !lobby.net && locals.length === 1 && inputs[0].swap;
  if (swap && !lobby.swapWas) setRanked(!rankedWanted());
  lobby.swapWas = swap;
  goMenuInput(inputs);
  if (!lobby) return;
  owed += dt;
  for (const r of racers) r.T = classTune(tuneFor(r.control === 'local' ? tuning : DEFAULTS, r.build), menu.engineClass);
  raceClass = menu.engineClass;
  while (owed >= STEP && lobby) {
    stepLobby(inputs);
    owed -= STEP;
  }
  if (!lobby) return; // drove off to another screen
  if (lobby.done && lobby.time >= lobby.done.at) {
    // Online, the host starts the race for everyone; the others wait for it.
    if (!lobby.net) { startRace(lobby.done.platform.map); return; }
    if (online.isHost) { hostOnlineRace(lobby.done.platform.map, onlinePanel.engineClass()); return; }
  }
  const mix = owed / STEP;
  scene.render(dt, racers.map((r) => shownKart(r, mix)), locals.map((r) => ({ id: r.id, snapCamera: r.snapCamera })), []);
  for (const r of racers) { r.snapCamera = false; r.fx = {}; }
  lobby.world.update(racers.map((r) => ({ seat: lobby.rules.seat(r.key), color: r.color, label: r.label })), lobby.time);
  locals.forEach((r, i) => drawLobbyHud(huds[i], lobby.rules.seat(r.key)));
}

const titleOf = (p) => (p.kind === 'map' ? p.map.name : { draw: 'Draw a map', edit: 'Edit maps', garage: 'Garage' }[p.kind]);

function drawLobbyHud(h, s) {
  const { done } = lobby;
  let text;
  if (done) {
    text = done.tie ? `It's a tie! Lucky pick: ${done.platform.map.name}!` : `The winner is ${done.platform.map.name}!`;
    if (lobby.net && !online.isHost && lobby.time > done.at) text += ' Starting…';
  } else if (s.on && !(s.on.kind === 'map' && s.vote === s.on)) {
    const filled = Math.min(1, s.held / HOLD);
    const bar = '■'.repeat(Math.round(filled * 10)) + '□'.repeat(10 - Math.round(filled * 10));
    text = s.on.kind === 'map' ? `Voting for ${titleOf(s.on)}  ${bar}` : `${titleOf(s.on)}  ${bar}`;
  } else if (s.vote) {
    const waiting = racers.filter((r) => !lobby.rules.seat(r.key).vote).map((r) => (lobby.net ? r.name : r.label));
    const more = waiting.length > 3 ? ` and ${waiting.length - 3} more` : '';
    text = `You voted for ${s.vote.map.name}. ${waiting.length ? `Waiting for ${waiting.slice(0, 3).join(', ')}${more}…` : ''} Park on another map to change it.`;
  } else {
    const code = lobby.net ? `Room ${online.code}: ` : '';
    text = `${code}Drive onto a map and park on it to vote (Tab: go to).`;
  }
  h.big.textContent = '';
  if (h.small.textContent !== text) h.small.textContent = text;
}

function restart() {
  racers.forEach((r, slot) => {
    lineUp(r, track, slot);
    if (r.ai) resetDriver(r);
    r.fx = {};
    r.snapCamera = true;
    r.lapTuned = false;
    r.raceTuned = false;
  });
  for (const c of cubes) c.wait = 0;
  things.length = 0;
  clock = -COUNTDOWN;
  dummies.reset();
  if (online.racing) online.restarted();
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
  // Online, this computer only decides hits on the karts it drives (online.js).
  const net = online.racing;
  race = { racers, places: places(), things, track, drives: net ? (r) => r.control !== 'remote' : null, onHit: net ? (t) => online.gone(t) : null };
  if (net) playNetEvents();
  const fair = fairTuning();
  const people = racers.filter((r) => r.control !== 'ai'); // for the computer racers' catch-up rule
  for (const r of racers) {
    if (r.control === 'remote') {
      // Driven on another computer: follow its messages. It still opens boxes here, so they vanish.
      stepRemote(r, STEP);
      if (!r.finished) pickUp(cubes, r.kart, bandFor(race.places.get(r), racers.length));
      continue;
    }
    r.lapTime += STEP;
    if (!fair) r.lapTuned = r.raceTuned = true;
    if (r.control === 'ai' && !r.finished) {
      aiSeekBox(r, cubes, track);
      drive(r, track, racers, STEP, people);
    }
    const controls = r.finished ? IDLE : r.control === 'local' ? inputs[r.seat] : r.input;
    const events = stepKart(r.kart, controls, STEP, track, r.T);
    if (events.used) {
      const had = new Set(things);
      useItem(r, events.used, race);
      if (net) online.used(r, events.used, things.filter((t) => !had.has(t)));
    }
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
  online.afterStep(clock);
}

// Power-ups other players used, and things that hit someone on another computer (online.js).
function playNetEvents() {
  for (const ev of online.drain()) {
    if (ev.t === 'gone') {
      const i = things.findIndex((t) => t.nid === ev.id);
      if (i >= 0) things.splice(i, 1);
      continue;
    }
    if (!POWERS[ev.item] || !racers.includes(ev.racer)) continue;
    // Played out from where they were when they used it.
    const k = ev.racer.kart;
    for (const key of ['x', 'y', 'z', 'heading', 'speed', 'trackAt', 'travel']) if (Number.isFinite(ev.pose[key])) k[key] = ev.pose[key];
    if (Number.isInteger(ev.pose.branch)) k.branch = ev.pose.branch;
    const had = new Set(things);
    useItem(ev.racer, ev.item, race);
    things.filter((t) => !had.has(t)).forEach((t, n) => { t.nid = `${ev.e}.${n}`; });
    ev.racer.fx.used = ev.item;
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
  // The best lap on this computer: any player sitting at it can set it.
  if (r.control === 'local' && (!best || r.lapTime < best)) {
    best = r.lapTime;
    localStorage.setItem(bestKey, String(best));
  }
  if (r.control === 'local') toWorldBoard(r, 'laps', r.lapTime, r.lapTuned);
  r.lapTime = 0;
  r.lapTuned = !fairTuning();
  if (r.lap === laps) {
    r.finished = clock;
    if (r.control === 'local') toWorldBoard(r, 'races', clock, r.raceTuned);
  } else r.lap++;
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
  if (!boardKey) showWorldLine();
  boardKey = key;
  const winner = order[0].finished;
  $('boardHint').textContent = !online.racing ? 'Press Start or R to race again, or M to change drivers and maps'
    : online.isHost ? 'Start or R: race again (everyone). M: everyone back to the lobby.' : 'Waiting for the host… M leaves the room.';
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
  const world = r.worldNote && r.worldNote.until > performance.now() ? ` · ${r.worldNote.text}` : '';
  h.best.textContent = (best ? `Best lap ${time(best)}` : '') + world;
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
  $('tuned').textContent = isMaxed() ? 'Maxed-out kart: 0 to go back to normal'
    : isSplitScreenSteering() ? 'Split screen: steering +30% (T to change)'
    : 'Tuned kart: T to change, or Back to normal';
}

// 0 in a race: every slider to its best, or back to normal if they already are.
function toggleMaxTuning() {
  if (isMaxed()) resetTuning(); else maxTuning();
  drawSliders();
}

function toggle(id) {
  const opening = $(id).hidden;
  $('tune').hidden = $('controller').hidden = $('leaders').hidden = $('online').hidden = true;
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
$('mapsButton').onclick = () => { if (!menu.isOpen()) leaveRace(); };
$('onlineButton').onclick = toggleOnline;
$('padButton').onclick = () => toggle('controller');
$('leadersButton').onclick = toggleLeaders;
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

  // Online races are all on the normal numbers: no tuning.
  const tunable = document.body.classList.contains('racing') && !lobby && !online.racing && !rankedRace;
  if (keyPressed('KeyT') && tunable) toggle('tune');
  const zero = keyPressed('Digit0') + keyPressed('Numpad0') > 0; // both read, so neither is left waiting
  if (zero && tunable) toggleMaxTuning();
  if (keyPressed('KeyC')) toggle('controller');
  if (keyPressed('KeyL')) toggleLeaders();
  if (keyPressed('KeyO')) toggleOnline();
  if (keyPressed('KeyG')) toggleGraphics();
  drawPadTest();
  const mapsPressed = keyPressed('KeyM');
  if (menu.isOpen()) {
    menu.update(readInput(-1), dt); // anybody can press on the menus; the player panels read their own
    owed = 0;
    return;
  }
  if (mapsPressed) { leaveRace(); return; }
  const inputs = locals.map((r) => readInput(r.seat, { driving: true }));
  if (lobby) { lobbyFrame(dt, inputs); return; }
  if (inputs.some((i) => i.restart)) {
    if (!online.racing) restart();
    else if (online.isHost) { online.restart(); restart(); } // online, only the host starts it again
  }

  owed += dt;
  // The sliders (and 0 to max them) tune the players' karts. Computer karts keep the normal numbers.
  for (const r of racers) r.T = classTune(tuneFor(r.control === 'local' ? tuning : DEFAULTS, r.build), raceClass);
  while (owed >= STEP) {
    step(inputs);
    owed -= STEP;
  }

  // Draw between the last two physics steps so motion stays smooth on any screen.
  const mix = owed / STEP;
  const shown = racers.map((r) => shownKart(r, mix));
  const follow = locals.map((r) => ({ id: r.id, snapCamera: r.snapCamera }));
  scene.render(dt, shown, follow, things);
  for (const r of racers) {
    r.snapCamera = false;
    r.fx = {};
  }

  drawHud();
}

// What the scene needs to draw one kart (scene.js render).
function shownKart(r, mix) {
  const { kart } = r;
  return {
    id: r.id, view: smooth(r, mix), T: r.T, fx: r.fx,
    boosting: kart.boost > 0 || kart.surge > 0, spin: kart.spinLook, drifting: kart.driftDir !== 0, tier: driftTier(kart), active: kart.active,
    grounded: kart.grounded, gliding: kart.gliding, looping: !!kart.loop,
    crashing: !!kart.crash, wrecked: !!kart.crash?.landed,
    onGrass: kart.onGrass || kart.onDirt, branch: kart.branch, finished: !!r.finished,
  };
}

function smooth({ kart, before }, mix) {
  // A full turn round a loop ends where it began, so do not draw the kart spinning back.
  before.pitch += Math.round((kart.pitch - before.pitch) / (Math.PI * 2)) * Math.PI * 2;
  const view = {};
  for (const k of SMOOTHED) view[k] = before[k] + (kart[k] - before[k]) * mix;
  return view;
}

// --- Online races in a hosted room (online.js, net.js; the panel is onlineui.js) ---

// Host: everyone in the room races, and computer racers fill the rest of the grid.
function hostOnlineRace(map, cls) {
  const people = online.members.map((m, i) => ({ id: `h${i + 1}`, sid: m.sid, name: m.name, wire: m.wire, ...memberRacer(m) }));
  const computers = makeComputerRacers(GRID_SIZE - people.length, people);
  const grid = [
    ...computers.map((c) => ({ id: c.id, ai: true, name: c.name, wire: wireOf(c) })),
    ...people.map(({ id, sid, name, wire }) => ({ id, sid, name, wire })),
  ];
  // A built-in map goes by its id; a drawn one goes whole, since the others do not have it.
  const setup = online.start({ map: BUILT_IN.includes(map) ? { id: map.id } : map, cls: cls.id, grid });
  if (setup) startOnlineRace(setup);
}

// Everyone: the host started a race. setup: { map, cls, grid: [{ id, sid?, ai?, name, wire }] }.
function startOnlineRace(setup) {
  if (!Array.isArray(setup?.grid) || !setup.grid.some((s) => s.sid === online.sid)) return; // joined too late for this one
  // A drawn map never counts for the world boards, whatever it is called.
  const map = BUILT_IN.find((m) => m.id === setup.map?.id) || { ...setup.map, id: `net-${String(setup.map?.id).slice(0, 24)}` };
  const me = menu.players.list[0];
  const grid = setup.grid.slice(0, GRID_SIZE).map((spec) => {
    const mine = spec.sid === online.sid;
    const control = mine ? 'local' : online.isHost && spec.ai ? 'ai' : 'remote';
    const who = mine ? { build: wireBuild(me), look: lookOf(me), char: me.char } : racerFromWire(spec.wire);
    const r = createRacer({ id: String(spec.id), name: mine ? localName(0) : cleanName(spec.name) || 'Racer', control, ...who });
    r.sid = spec.sid || null;
    if (mine) r.seat = 0;
    if (control === 'ai') resetDriver(r);
    // People on other computers wear their name, in their room colour (as in the lobby).
    const place = online.members.findIndex((m) => m.sid === spec.sid);
    if (!mine && spec.sid) r.tag = { text: r.name, color: ONLINE_COLORS[Math.max(0, place) % ONLINE_COLORS.length] };
    return r;
  });
  try {
    $('menu').hidden = true;
    $('online').hidden = true;
    startRace(map, { racers: grid, cls: classById(setup.cls) });
  } catch {
    online.leave();
    openMenu();
    onlinePanel.say('Could not build that map. Left the room.');
  }
}
// Online, a maxed-out kart (Z) goes back to normal.
const wireBuild = (p) => racerFromWire(wireOf(p)).build;

// M (or the Drivers and maps button). Online, in a race the host takes everyone back to the
// lobby; in the lobby the host closes the room. A guest leaves the room.
function leaveRace() {
  const inRoom = online.racing || lobby?.net;
  if (!inRoom) { openMenu(); return; }
  if (online.isHost && online.racing) { hostLobby(); return; }
  if (!confirm(online.isHost ? 'Close the room for everyone?' : 'Leave the online room?')) return;
  online.leave(); // closed: back to the menu
}

function dropRacer(sid) {
  const gone = racers.find((r) => r.sid === sid && r.control === 'remote');
  if (!gone) return;
  racers = racers.filter((r) => r !== gone);
  online.dropRacer(gone.id);
  if (document.body.classList.contains('racing') && !lobby) scene.setRacers(racers);
}

online.on('start', startOnlineRace);
online.on('restart', () => { if (online.racing) restart(); });
// Into the lobby: just joined, or the race is over. Someone in the garage comes when they are ready.
// Joining a room, or the host calling everyone back: into the room's lobby, from wherever you are.
online.on('lobby', () => { openOnlineLobby(); onlinePanel.draw(); });
online.on('votes', applyVotes);
online.on('winner', (index, tie) => {
  const platform = lobby?.net && lobby.rules.platforms[index];
  if (platform?.kind === 'map' && !lobby.done) lobby.done = { platform, tie, at: lobby.time + 2.2 };
});
online.on('left', dropRacer);
online.on('members', () => { onlinePanel.draw(); syncLobbyRacers(); });
online.on('closed', (reason) => {
  const wasIn = document.body.classList.contains('racing') && (lobby?.net || racers.some((r) => r.control === 'remote'));
  if (wasIn) openMenu();
  onlinePanel.say(reason || '');
  if (reason && $('online').hidden) toggle('online');
  onlinePanel.draw();
});

const onlinePanel = createOnlinePanel({
  online,
  engineClass: () => menu.engineClass,
  me: () => ({ name: accountName(), wire: wireOf(menu.players.list[0]) }),
  hosted: hostLobby, // a new room opens straight into the lobby
  startNow,
  toLobby: openOnlineLobby,
});

function toggleOnline() {
  const opening = $('online').hidden;
  toggle('online');
  if (opening) onlinePanel.draw();
}

// --- The world leaderboards: each account's fastest lap and fastest race, top 50 per built-in map and class (leaderboard.js) ---

// Times count for the world only in a ranked race (one player, ticked in the lobby: ranked.js),
// which starts on the normal numbers and hides the tuning. The checks here are a second guard.
const fairTuning = () => !isTuned() || isSplitScreenSteering();
const ranked = () => raceMap && BUILT_IN.some((m) => m.id === raceMap.id);

// Player 1 (the signed-in account) set a lap or finished a race: send it if it is their best.
async function toWorldBoard(r, kind, seconds, tuned) {
  if (!rankedRace || r !== player || !board.ready() || !signedIn() || !ranked() || tuned || r.build?.maxed) return;
  const map = raceMap.id;
  const cls = raceClass.id;
  if (!board.send({ board: kind, map, cls, seconds, laps })) return;
  await board.flush();
  try {
    const rows = await board.top(kind, map, cls);
    const at = rows.findIndex((row) => board.isMine(row) && row.ms === Math.round(seconds * 1000));
    const what = kind === 'races' ? 'race' : 'lap';
    r.worldNote = { text: at >= 0 ? `World #${at + 1} ${what}!` : `New best ${what}`, until: performance.now() + 6000 };
  } catch { /* offline: it is sent next time */ }
}

// Under the results: the records on this map, and where to see the rest.
async function showWorldLine() {
  const line = $('worldLine');
  line.textContent = '';
  if (!board.ready()) return;
  if (!rankedRace) {
    line.textContent = online.racing || locals.length > 1 ? 'Only ranked races on your own go on the world leaderboard.' : 'Not ranked: tick Ranked race in the lobby to put your times on the world leaderboard.';
    return;
  }
  if (!ranked()) { line.textContent = 'Drawn maps are not on the world leaderboard.'; return; }
  const map = raceMap.id;
  try {
    const [lapsTop, racesTop] = await Promise.all([board.top('laps', map, raceClass.id), board.top('races', map, raceClass.id)]);
    if (raceMap?.id !== map) return;
    const parts = [];
    if (racesTop.length) parts.push(`Race record: ${time(racesTop[0].ms / 1000)} by ${racesTop[0].name}.`);
    if (lapsTop.length) parts.push(`Lap record: ${time(lapsTop[0].ms / 1000)} by ${lapsTop[0].name}.`);
    if (!parts.length) parts.push('No world times on this map yet: set the first!');
    parts.push(signedIn() ? `L for the top ${board.SHOWN}.` : 'Sign in (L) to put your times on the board.');
    line.textContent = parts.join(' ');
  } catch { /* offline */ }
}

let leaderBoard = board.BOARDS[0].id;
let leaderMap = BUILT_IN[0].id;
let leaderClass = CLASSES[1].id;
function toggleLeaders() {
  const opening = $('leaders').hidden;
  toggle('leaders');
  if (!opening) return;
  if (ranked()) leaderMap = raceMap.id;
  leaderClass = (document.body.classList.contains('racing') ? raceClass : menu.engineClass).id;
  drawLeaders();
}

let leaderAsk = 0;
async function drawLeaders() {
  drawAccount($('leaderAccount'), 'Sign in to put your times on the world leaderboard.');
  const tabs = (list, chosen, pick) => list.map((it) => {
    const b = Object.assign(document.createElement('button'), { textContent: it.name });
    b.setAttribute('aria-pressed', it.id === chosen);
    b.onclick = () => { pick(it.id); drawLeaders(); };
    return b;
  });
  $('leaderBoards').replaceChildren(...tabs(board.BOARDS, leaderBoard, (id) => { leaderBoard = id; }));
  $('leaderMaps').replaceChildren(...tabs(BUILT_IN, leaderMap, (id) => { leaderMap = id; }));
  $('leaderClasses').replaceChildren(...tabs(CLASSES, leaderClass, (id) => { leaderClass = id; }));
  const note = $('leaderNote');
  const rows = $('leaderRows');
  rows.replaceChildren();
  if (!board.ready()) { note.textContent = 'The world leaderboard is not switched on (see tools/leaderboard.sql).'; return; }
  note.textContent = 'Loading…';
  const ask = ++leaderAsk;
  let list;
  try { list = await board.top(leaderBoard, leaderMap, leaderClass); } catch { if (ask === leaderAsk) note.textContent = 'Could not reach the leaderboard. Are you online?'; return; }
  if (ask !== leaderAsk) return; // they picked another tab meanwhile
  const what = leaderBoard === 'races' ? 'Fastest whole race (lights to finish)' : 'Fastest single lap';
  note.textContent = list.length ? `${what} of each account, from ranked races (tick Ranked race in the lobby, on your own).` : 'No times yet. Tick Ranked race in the lobby and set the first!';
  rows.replaceChildren(...list.map((row, i) => {
    const li = document.createElement('li');
    li.classList.toggle('mine', board.isMine(row));
    li.append(
      Object.assign(document.createElement('span'), { className: 'pos', textContent: i + 1 }),
      Object.assign(document.createElement('span'), { className: 'who', textContent: row.name }),
      Object.assign(document.createElement('span'), { className: 't', textContent: time(row.ms / 1000) }),
    );
    return li;
  }));
}

// Signing in or out changes names everywhere, the boards' highlights and what the panels offer.
onAccount(() => {
  if (!$('leaders').hidden) drawLeaders();
  onlinePanel.draw();
  board.flush(); // anything set offline last time
  if (locals.length && !online.racing) locals.forEach((r) => { r.name = localName(r.seat); });
});

// For testing: open the game with #debug to reach the karts from the browser console.
// game.addRacer() puts an extra standing kart with your build on the grid; game.race('loop') races;
// game.lobby() opens the lobby.
if (location.hash === '#debug') {
  window.game = {
    get kart() { return player.kart; }, get racers() { return racers; }, get player() { return player; },
    get track() { return track; }, get things() { return things; }, online, restart, scene,
    lobby: () => { $('menu').hidden = true; openLobby(); },
    race(id = BUILT_IN[0].id) { $('menu').hidden = true; startRace(BUILT_IN.find((m) => m.id === id)); }, // a race on this computer, no menus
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

startAccounts();
openMenu();
drawSliders();
$('loading').remove();
requestAnimationFrame(frame);

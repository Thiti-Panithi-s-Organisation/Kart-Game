// The screens before the map vote, in order:
//   0. Title: the game's name and its drivers. Go (or Start) to play.
//   ½. Class: how powerful the engines are (classes.js), for everyone in the race.
//   1. Players: how many are playing, and everyone takes a controller or half the keyboard.
//   2. Drivers: one panel per player, each driven by that player's own controls.
//   3. Vehicles: the same, for the vehicle, its paint and the parts, with the stats.
//
// On a panel the stick (or left and right) changes the row's choice, Go moves down a row and
// after the last row says Ready, and Brake goes back up (or takes Ready back). When everyone is
// ready the next screen opens. Player 1's Brake on the top row goes back a screen.
// Players are only chosen at the start: after a race the menu opens on the drivers, and going back
// from there leads to the title screen, which starts again from the beginning.

import { createShowroom } from './racer.js';
import { PARTS, STATS, totals, statBar, ids } from './garage.js';
import { LOOK_OPTIONS, NAME_LENGTH, cleanName, randomName, randomLook } from './character.js';
import { readInput, startClaiming, claimPressed, describeSeat, keyPressed } from './input.js';
import { MAX_PLAYERS, PLAYER_COLORS, lookOf } from './players.js';
import { ROSTER, CUSTOM, CUSTOM_ID, characterById, say } from './roster.js';
import { colorHex } from './character.js';
import { drawFace } from './face.js';
import { CLASSES, loadClass, saveClass } from './classes.js';
import { rankedWanted, normalBuild } from './ranked.js';

const $ = (id) => document.getElementById(id);

// The driver: one of the roster (roster.js), or your own (custom: the rows after it).
const DRIVERS = [...ROSTER, CUSTOM];
const DRIVER_ROWS = [
  { key: 'char', title: 'Driver' },
  { key: 'body', title: 'Body', custom: true },
  { key: 'skin', title: 'Skin', custom: true },
  { key: 'eyes', title: 'Eyes', custom: true },
  { key: 'hat', title: 'Hat', custom: true },
  { key: 'hatColor', title: 'Hat colour', custom: true },
  { key: 'mouth', title: 'Mouth', custom: true },
  { key: 'outfit', title: 'Outfit', custom: true },
  { key: 'outfitColor', title: 'Outfit colour', custom: true },
];
const VEHICLE_ROWS = [
  { kind: 'vehicle', title: 'Vehicle' },
  { key: 'paint', title: 'Paint' },
  { key: 'trim', title: 'Trim' },
  { kind: 'engine', title: 'Engine' },
  { kind: 'wheels', title: 'Wheels' },
  { kind: 'glider', title: 'Glider' },
];

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

// players: from players.js. onDone() when every vehicle is ready.
export function createSelect(players, onDone) {
  let stage = 'title'; // 'title', 'class', 'players', 'driver' or 'vehicle'
  let cls = loadClass(); // the engine class, kept for next time
  let claiming = false; // seats are being taken on the players screen
  let count = players.count;
  let was = { go: true, steer: true, brake: true };
  let panels = [];
  let seatedAt = 0; // when the last seat was taken: a moment to see it before moving on
  const showrooms = []; // one 3D preview per player, made when first needed and kept

  const VIEWS = ['titleView', 'classView', 'playersView', 'selectView'];
  const showView = (id) => { for (const v of VIEWS) $(v).hidden = v !== id; };

  // --- 0. Title ---

  function showTitle() {
    stage = 'title';
    showView('titleView');
    // Every driver's face in a row, each with a little bounce of their own.
    const c = $('titleFaces');
    const g = c.getContext('2d');
    const ratio = Math.min(2, devicePixelRatio || 1);
    c.width = c.clientWidth * ratio || 900;
    c.height = c.clientHeight * ratio || 150;
    g.setTransform(1, 0, 0, 1, 0, 0);
    titleTime = 0;
    drawTitle(0);
  }
  let titleTime = 0;
  function drawTitle(dt) {
    titleTime += dt;
    const c = $('titleFaces');
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    const n = ROSTER.length;
    const size = Math.min(c.height * 0.55, (c.width / n) * 0.7);
    ROSTER.forEach((who, i) => {
      const x = (c.width / n) * (i + 0.5);
      const hop = Math.max(0, Math.sin(titleTime * 3 + i * 0.9)) * size * 0.25;
      drawFace(g, { ...who.look, name: who.name }, x, c.height * 0.6 - hop, size);
    });
  }

  function start() {
    claiming = false;
    count = players.count;
    showClass();
  }
  $('titleStart').onclick = () => { $('titleStart').blur(); start(); };

  // --- ½. Engine class ---

  function showClass() {
    stage = 'class';
    showView('classView');
    $('classes').replaceChildren(...CLASSES.map((c, i) => {
      const b = Object.assign(document.createElement('button'), { className: 'class' });
      b.setAttribute('aria-pressed', c === cls);
      const meter = Object.assign(document.createElement('div'), { className: 'meter', textContent: '▮'.repeat(i + 1) + '▯'.repeat(CLASSES.length - 1 - i) });
      const name = Object.assign(document.createElement('div'), { className: 'name', textContent: c.name });
      const about = Object.assign(document.createElement('div'), { className: 'about', textContent: c.about });
      b.append(meter, name, about);
      b.onclick = () => { b.blur(); cls = c; pickClass(); };
      return b;
    }));
  }

  function pickClass() {
    saveClass(cls);
    showPlayers();
  }
  $('classBack').onclick = () => { $('classBack').blur(); showTitle(); };

  function updateClass(input) {
    const now = { go: input.go > 0.5, steer: Math.abs(input.steer) > 0.5, brake: input.brake > 0.5 };
    if (now.steer && !was.steer) {
      const i = CLASSES.indexOf(cls) + Math.sign(input.steer);
      cls = CLASSES[Math.max(0, Math.min(CLASSES.length - 1, i))];
      showClass();
    }
    if (now.go && !was.go) pickClass();
    else if (now.brake && !was.brake) showTitle();
    was = now;
  }

  function updateTitle(input, dt) {
    drawTitle(dt);
    const now = { go: input.go > 0.5, steer: Math.abs(input.steer) > 0.5, brake: input.brake > 0.5 };
    if ((now.go && !was.go) || input.restart) start();
    was = now;
  }

  // --- 1. Players ---

  function showPlayers() {
    stage = 'players';
    showView('playersView');
    $('counts').replaceChildren(...Array.from({ length: MAX_PLAYERS }, (_, i) => {
      const b = Object.assign(document.createElement('button'), { className: 'count', textContent: i + 1 });
      b.setAttribute('aria-pressed', i + 1 === count);
      b.onclick = () => { b.blur(); count = i + 1; claiming = false; showPlayers(); };
      return b;
    }));
    const seated = players.count === count && players.seated;
    $('seats').replaceChildren(...(count > 1 ? Array.from({ length: count }, (_, i) => {
      const seat = players.count === count ? players.list[i].seat : null;
      const card = document.createElement('div');
      card.className = `seat${seat ? ' taken' : ''}`;
      card.style.setProperty('--player', PLAYER_COLORS[i]);
      const who = Object.assign(document.createElement('div'), { className: 'who', textContent: `P${i + 1}` });
      const how = Object.assign(document.createElement('div'), { className: 'how', textContent: seat ? describeSeat(seat) : 'Waiting…' });
      card.append(who, how);
      return card;
    }) : []));
    $('playersHint').textContent = count === 1
      ? 'Keyboard or any controller. Press Go to choose your driver.'
      : claiming
        ? 'Each player in turn: press Go (A) on your controller, Space for the WASD keys or Right Shift for the arrow keys. Brake goes back.'
        : seated ? 'Everyone has their controls. Press Go to choose drivers.' : `Press Go, then each player takes their controls.`;
    $('playersNext').textContent = claiming ? 'Back' : seated || count === 1 ? 'Next: drivers' : 'Take controls';
    $('playersRedo').hidden = !(seated && count > 1 && !claiming);
  }

  function confirmCount() {
    players.setCount(count);
    if (count === 1 || players.seated) { showPanels('driver'); return; }
    claiming = true;
    startClaiming();
    showPlayers();
  }

  $('playersNext').onclick = () => {
    $('playersNext').blur();
    if (claiming) { claiming = false; players.unseat(); showPlayers(); } else confirmCount();
  };
  $('playersRedo').onclick = () => {
    $('playersRedo').blur();
    players.unseat();
    claiming = true;
    startClaiming();
    showPlayers();
  };

  function updatePlayers(input, dt) {
    const now = { go: input.go > 0.5, steer: Math.abs(input.steer) > 0.5, brake: input.brake > 0.5 };
    if (claiming) {
      const device = claimPressed();
      if (device && players.claim(device) >= 0) {
        showPlayers();
        if (players.seated) seatedAt = 0.6;
      }
      if (seatedAt > 0 && (seatedAt -= dt) <= 0) { claiming = false; showPanels('driver'); }
      else if (now.brake && !was.brake && !players.seated) { claiming = false; players.unseat(); showPlayers(); }
    } else {
      if (now.steer && !was.steer) { count = Math.max(1, Math.min(MAX_PLAYERS, count + Math.sign(input.steer))); showPlayers(); }
      if (now.go && !was.go) confirmCount();
      else if (now.brake && !was.brake) showClass();
    }
    was = now;
  }

  // --- 2 and 3. Drivers and vehicles: a panel each ---

  function showPanels(which) {
    stage = which;
    showView('selectView');
    $('selectTitle').textContent = which === 'driver' ? 'Choose your driver' : 'Choose your ride';
    $('selectView').dataset.players = players.count;
    const rows = which === 'driver' ? DRIVER_ROWS : VEHICLE_ROWS;
    keyPressed('KeyZ'); // a Z pressed earlier, like in the race, does not count
    panels = players.list.map((p, i) => makePanel(p, i, rows));
    $('panels').replaceChildren(...panels.map((pn) => pn.el));
    panels.forEach(refresh);
    // Controls held from the screen before do not count.
    was = { go: true, steer: true, brake: true };
    for (const pn of panels) pn.was = { go: true, steer: true, brake: true };
  }

  function optionsFor(row) {
    if (row.kind) return PARTS[row.kind];
    if (row.key === 'char') return DRIVERS;
    if (row.key === 'name') return null;
    return LOOK_OPTIONS[row.key];
  }

  function chosen(p, row) {
    if (row.kind) return p.build[row.kind];
    if (row.key === 'char') return characterById(p.char);
    return optionsFor(row).find((o) => o.id === p.look[row.key]);
  }

  function change(pn, row, direction) {
    const p = pn.player;
    if (row.key === 'name') {
      let name = randomName();
      while (name === p.look.name) name = randomName();
      p.look = { ...p.look, name };
    } else {
      const options = optionsFor(row);
      const at = options.indexOf(chosen(p, row));
      const next = options[(at + direction + options.length) % options.length];
      if (row.kind) p.build = { ...p.build, [row.kind]: next };
      else if (row.key === 'char') {
        p.char = next.id;
        // A roster driver comes in their own colours; the vehicle screen can change them.
        if (next.look) p.look = { ...p.look, paint: next.look.paint, trim: next.look.trim };
        pn.picked = true;
      } else p.look = { ...p.look, [row.key]: next.id };
    }
    players.save();
    refresh(pn);
  }

  // The rows this panel steps through: a roster driver has only the one.
  const shown = (pn, row) => !row.custom || pn.player.char === CUSTOM_ID;
  function step(pn, direction) {
    for (let r = pn.row + direction; r >= 0 && r < pn.rows.length; r += direction) {
      if (shown(pn, pn.rows[r])) { pn.row = r; return true; }
    }
    return false;
  }

  function makePanel(player, slot, rows) {
    const el = document.createElement('div');
    el.className = 'panel-player';
    el.style.setProperty('--player', PLAYER_COLORS[slot]);
    const head = Object.assign(document.createElement('div'), { className: 'head' });
    const tag = Object.assign(document.createElement('span'), { className: 'tag', textContent: `P${slot + 1}` });
    const how = Object.assign(document.createElement('span'), { className: 'how', textContent: describeSeat(player.seat || {}) });
    head.append(tag, how);
    if (!showrooms[slot]) {
      const canvas = Object.assign(document.createElement('canvas'), { width: 360, height: 220, className: 'showroom' });
      showrooms[slot] = { canvas, shown: '', ...createShowroom(canvas) };
    }
    const view = showrooms[slot];
    const list = Object.assign(document.createElement('div'), { className: 'rows' });
    const stats = Object.assign(document.createElement('div'), { className: 'stats' });
    const bio = Object.assign(document.createElement('div'), { className: 'bio' });
    const bubble = Object.assign(document.createElement('div'), { className: 'bubble' });
    const ready = Object.assign(document.createElement('button'), { className: 'ready', textContent: 'Ready' });
    const pn = { el, player, slot, rows, row: 0, ready: false, view, list, stats, bio, bubble, readyButton: ready, lines: [] };
    pn.lines = rows.map((row, r) => {
      const line = Object.assign(document.createElement('div'), { className: 'srow' });
      const label = Object.assign(document.createElement('span'), { className: 'label', textContent: row.title });
      const left = Object.assign(document.createElement('button'), { className: 'arrow', textContent: '◀' });
      const right = Object.assign(document.createElement('button'), { className: 'arrow', textContent: '▶' });
      let value;
      if (row.key === 'name') {
        // Typed with the mouse and keyboard; Left or Right picks a random name.
        value = Object.assign(document.createElement('input'), { type: 'text', className: 'value', maxLength: NAME_LENGTH * 4, spellcheck: false });
        value.setAttribute('aria-label', `Player ${slot + 1} name`);
        value.oninput = () => { const name = cleanName(value.value); if (name) { player.look = { ...player.look, name }; players.save(); } };
        value.onchange = () => refresh(pn);
      } else value = Object.assign(document.createElement('span'), { className: 'value' });
      const about = Object.assign(document.createElement('div'), { className: 'about' });
      line.onclick = () => { if (!pn.ready) { pn.row = r; refresh(pn); } };
      if (row.key === 'char') { line.classList.add('big'); }
      left.onclick = (e) => { e.stopPropagation(); left.blur(); if (!pn.ready) { pn.row = r; change(pn, row, -1); } };
      right.onclick = (e) => { e.stopPropagation(); right.blur(); if (!pn.ready) { pn.row = r; change(pn, row, 1); } };
      line.append(label, left, value, right, about);
      list.append(line);
      return { line, value, about };
    });
    ready.onclick = () => { ready.blur(); setReady(pn, !pn.ready); };
    const extras = [];
    if (stage === 'driver') {
      const dice = Object.assign(document.createElement('button'), { className: 'dice', textContent: 'Surprise me' });
      dice.onclick = () => {
        dice.blur();
        if (pn.ready) return;
        player.char = CUSTOM_ID;
        player.look = randomLook(player.look.name);
        pn.picked = true;
        players.save();
        refresh(pn);
      };
      extras.push(dice);
    }
    const buttons = Object.assign(document.createElement('div'), { className: 'buttons' });
    buttons.append(...extras, ready);
    const box = Object.assign(document.createElement('div'), { className: 'stage' });
    box.append(view.canvas, bubble);
    el.append(head, box, bio, list, stats, buttons);
    return pn;
  }

  function refresh(pn) {
    const { player: p } = pn;
    // The driver standing on their own on the driver screen; in their vehicle on the next.
    const look = lookOf(p);
    const key = JSON.stringify([stage, ids(p.build), look, p.char]);
    if (pn.view.shown !== key) {
      if (stage === 'driver') pn.view.stand(look, p.char);
      else pn.view.show(ids(p.build), look, p.char);
      pn.view.shown = key;
    }
    if (stage === 'driver' && pn.picked) {
      pn.picked = false;
      pn.view.play('select');
      const line = say(p.char, 'select');
      pn.bubble.textContent = line || '';
      pn.bubble.classList.toggle('on', !!line);
      clearTimeout(pn.bubbleTimer);
      pn.bubbleTimer = setTimeout(() => pn.bubble.classList.remove('on'), 2600);
    }
    if (stage === 'vehicle') pn.view.focus(pn.rows[pn.row]?.kind === 'glider' ? 'racer' : 'kart');
    const who = characterById(p.char);
    pn.bio.replaceChildren();
    if (stage === 'driver') {
      const traits = Object.assign(document.createElement('div'), { className: 'traits' });
      traits.append(...who.traits.map((t) => Object.assign(document.createElement('span'), { className: 'trait', textContent: t })));
      pn.bio.append(traits, who.bio);
    }
    pn.rows.forEach((row, r) => {
      const { line, value, about } = pn.lines[r];
      line.classList.toggle('on', r === pn.row && !pn.ready);
      line.hidden = !shown(pn, row);
      if (row.key === 'name') {
        if (document.activeElement !== value) value.value = p.look.name;
        return;
      }
      const option = chosen(p, row);
      value.replaceChildren();
      if ('hex' in option) {
        const swatch = Object.assign(document.createElement('span'), { className: 'swatch' });
        if (option.hex === null) swatch.classList.add('stock');
        else swatch.style.background = hex(option.hex);
        value.append(swatch);
      }
      if (row.key === 'char') {
        const hexColor = colorHex(option.color ?? p.look.skin);
        const dot = Object.assign(document.createElement('span'), { className: 'swatch' });
        dot.style.background = hex(hexColor ?? 0xb79ced);
        value.append(dot, option.id === CUSTOM_ID ? `${option.name}` : option.name);
      } else value.append(option.name);
      about.textContent = option.about || '';
    });
    if (stage === 'vehicle') {
      if (ranked() && p.build.maxed) p.build = normalBuild(p.build); // ranked: no maxed-out karts
      const sum = totals(p.build);
      pn.stats.replaceChildren(...STATS.map((s) => statBar(s.name, sum[s.id])));
      if (p.build.maxed) {
        pn.stats.prepend(Object.assign(document.createElement('div'), { className: 'maxed', textContent: 'Maxed out! Press Z to go back to normal' }));
      }
    } else pn.stats.replaceChildren();
    pn.el.classList.toggle('isReady', pn.ready);
    pn.readyButton.textContent = pn.ready ? 'Ready!' : 'Ready';
  }

  function setReady(pn, on) {
    pn.ready = on;
    if (stage === 'driver') pn.view.play(on ? 'victory' : 'idle');
    refresh(pn);
    if (panels.every((x) => x.ready)) {
      players.save();
      if (stage === 'driver') showPanels('vehicle');
      else onDone();
    }
  }

  // Ranked is ticked and there is one player: Z (max out) does nothing.
  function ranked() { return rankedWanted() && players.count === 1; }

  function back() {
    if (stage === 'vehicle') showPanels('driver');
    else { claiming = false; showTitle(); }
  }

  // Z on the vehicle screen: every stat to the top, or back to what the parts give.
  // It goes to the keyboard players; with nobody on the keyboard, to player 1.
  function toggleMaxed() {
    if (ranked()) return; // ranked races are on normal karts (ranked.js)
    const open = panels.filter((pn) => !pn.ready);
    const keyboard = open.filter((pn) => pn.player.seat?.keys);
    const who = keyboard.length ? keyboard : open.filter((pn) => pn.slot === 0);
    for (const pn of who) {
      const { maxed, ...build } = pn.player.build;
      pn.player.build = maxed ? build : { ...build, maxed: true };
      refresh(pn);
    }
    if (who.length) players.save();
  }

  function updatePanels(dt) {
    const typing = document.activeElement?.matches?.('input[type=text]');
    if (stage === 'vehicle' && keyPressed('KeyZ') && !typing) toggleMaxed();
    for (const pn of panels) {
      pn.view.draw(dt);
      const input = readInput(pn.slot);
      const now = { go: input.go > 0.5, steer: Math.abs(input.steer) > 0.5, brake: input.brake > 0.5 };
      const typing = document.activeElement?.matches?.('input[type=text]');
      const before = pn.was;
      const pressed = (k) => now[k] && !before[k] && !typing;
      pn.was = now;
      if (pn.ready) {
        if (pressed('brake')) setReady(pn, false);
        continue;
      }
      if (pressed('steer')) change(pn, pn.rows[pn.row], Math.sign(input.steer));
      if (pressed('go')) {
        if (step(pn, 1)) refresh(pn); else setReady(pn, true);
      } else if (pressed('brake')) {
        if (step(pn, -1)) refresh(pn); else if (pn.slot === 0) { back(); return; }
      }
      if (!panels.includes(pn)) return; // the screen changed
    }
  }

  return {
    // at: 'title' (the game opening), 'driver' (after a race: same players) or 'vehicle' (the map
    // vote's Back button).
    // The engine class picked for this race.
    get engineClass() { return cls; },
    open(at = 'title') {
      count = players.count;
      claiming = false;
      was = { go: true, steer: true, brake: true };
      if (at === 'vehicle' || at === 'driver') showPanels(at);
      else showTitle();
    },
    update(input, dt) {
      if (stage === 'title') updateTitle(input, dt);
      else if (stage === 'class') updateClass(input);
      else if (stage === 'players') updatePlayers(input, dt);
      else updatePanels(dt);
    },
  };
}

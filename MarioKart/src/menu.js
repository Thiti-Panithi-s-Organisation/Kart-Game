// Before the race: draw maps, vote, and find out which one won.

import { BUILT_IN, loadDrawn, saveDrawn, fromDrawing, drawPreview, lapsFor } from './maps.js';
import { createPlayers, PLAYER_COLORS } from './players.js';
import { createSelect } from './select.js';
import { readInput } from './input.js';
import { createMapMaker } from './mapmaker.js';

const MAX_DRAWN = 10;
const $ = (id) => document.getElementById(id);

// onRace(map) is called with the winning map. onLobby() when it is time to drive into the lobby
// and vote there (lobby.js); the list of maps here is the other way to vote, and where maps are edited.
// Before the vote: how many players, then drivers, then vehicles (select.js).
export function createMenu(onRace, onLobby) {
  let drawn = loadDrawn();
  // One vote each: by player seat, the map id they voted for. A player can change it until the race.
  let votes = [];
  let cursors = []; // by player seat, the card that player's controls point at
  let pressedWas = []; // by player seat, { go, steer, brake } last frame
  let stroke = [];
  let drawing = false;
  let result = null;
  let revealing = false;
  let was = { go: true, steer: true };

  const players = createPlayers();
  const select = createSelect(players, toLobby); // players, drivers and vehicles come first
  const maps = () => [...BUILT_IN, ...drawn];
  const canvas = $('paper');
  const g = canvas.getContext('2d');
  const maker = createMapMaker({ canvas, toolbar: $('tools'), say: (text) => { $('drawText').textContent = text; } });
  let editing = null; // the saved map being changed, or null for a new one

  function showSelect(at) {
    if (revealing) return;
    $('voteView').hidden = $('drawView').hidden = true;
    select.open(at);
  }
  // Off to the lobby: the menu closes and the 3D plaza takes over.
  function toLobby() {
    if (revealing) return;
    $('menu').hidden = true;
    onLobby();
  }
  // Opens the menu on one of its screens, from the lobby.
  function reopen(show) {
    $('menu').hidden = false;
    for (const v of ['titleView', 'classView', 'playersView', 'selectView', 'voteView', 'drawView']) $(v).hidden = true;
    show();
  }
  const selecting = () => !$('titleView').hidden || !$('classView').hidden || !$('playersView').hidden || !$('selectView').hidden;
  let started = false; // the title and the players screen come once; after a race, the drivers

  // --- Voting ---

  function showVote() {
    $('drawView').hidden = $('titleView').hidden = $('classView').hidden = $('playersView').hidden = $('selectView').hidden = true;
    $('voteView').hidden = false;
    pressedWas = []; // controls held from the screen before do not count
    $('cards').replaceChildren(...maps().map((map, i) => {
      const card = document.createElement('div');
      card.className = 'card';
      card.onclick = () => vote(0, i); // the mouse is player 1's
      const picture = Object.assign(document.createElement('canvas'), { width: 220, height: 150 });
      const track = drawPreview(picture, map);
      const name = document.createElement('div');
      name.className = 'name';
      name.textContent = map.name;
      const laps = lapsFor(track.length);
      const info = document.createElement('div');
      info.textContent = `${(track.length / 1000).toFixed(1)} km, ${laps} ${laps === 1 ? 'lap' : 'laps'}`;
      const count = document.createElement('div');
      count.className = 'votes';
      const marks = document.createElement('div');
      marks.className = 'marks';
      card.append(marks, picture, name, info, count);
      if (!BUILT_IN.includes(map)) {
        const edit = document.createElement('button');
        edit.textContent = 'Edit';
        edit.onclick = (e) => {
          e.stopPropagation();
          showDraw(map);
        };
        card.append(edit);
        const bin = document.createElement('button');
        bin.textContent = 'Delete';
        bin.onclick = (e) => {
          e.stopPropagation();
          if (revealing || !confirm(`Delete "${map.name}"?`)) return;
          drawn = drawn.filter((m) => m !== map);
          votes = votes.map((v) => (v === map.id ? null : v));
          saveDrawn(drawn);
          cursors = cursors.map(() => 0);
          showVote();
        };
        card.append(bin);
      }
      return card;
    }));
    showCounts();
  }

  // Each player's mark on the card they point at: hollow while choosing, filled once voted.
  function showCounts() {
    const n = players.count;
    const cast = votes.filter(Boolean).length;
    [...$('cards').children].forEach((card, i) => {
      const id = maps()[i].id;
      const count = votes.filter((v) => v === id).length;
      card.querySelector('.votes').textContent = count ? `${count} ${count === 1 ? 'vote' : 'votes'}` : 'No votes yet';
      card.classList.toggle('chosen', votes.includes(id));
      card.querySelector('.marks').replaceChildren(...players.list.map((_, slot) => slot)
        .filter((slot) => votes[slot] === id || (n > 1 && cursors[slot] === i && !votes[slot]))
        .map((slot) => {
          const mark = Object.assign(document.createElement('span'), { className: `mark${votes[slot] === id ? ' voted' : ''}`, textContent: `P${slot + 1}` });
          mark.style.setProperty('--player', PLAYER_COLORS[slot]);
          return mark;
        }));
    });
    $('raceButton').disabled = !cast;
    $('voteText').textContent = n === 1
      ? 'Pick a map: click it, or choose with the stick and press Go.'
      : cast < n
        ? `Everyone gets one vote: move with your stick or keys, Go votes, Brake takes it back. ${cast} of ${n} voted.`
        : 'Everyone voted!';
  }

  // slot: the player voting; i: the card. Once everyone has voted, the winner is drawn.
  function vote(slot, i) {
    if (revealing) return;
    cursors[slot] = i;
    votes[slot] = maps()[i].id;
    showCounts();
    if (players.list.every((_, s) => votes[s])) race();
  }

  function race() {
    const tally = {};
    for (const id of votes) if (id) tally[id] = (tally[id] || 0) + 1;
    const most = Math.max(0, ...Object.values(tally));
    if (!most || revealing) return;
    const top = maps().filter((m) => tally[m.id] === most);
    const winner = top[Math.floor(Math.random() * top.length)];
    revealing = true;
    $('voteText').textContent = top.length > 1
      ? `It's a tie! Lucky pick: ${winner.name}!`
      : `The winner is ${winner.name}!`;
    [...$('cards').children].forEach((card, i) => {
      card.classList.toggle('chosen', maps()[i] === winner);
      card.classList.toggle('lost', maps()[i] !== winner);
    });
    setTimeout(() => {
      revealing = false;
      $('menu').hidden = true;
      onRace(winner);
    }, 2000);
  }

  // --- Drawing ---

  // map: one of your saved maps to change, or leave out to draw a new one.
  function showDraw(map) {
    if (revealing) return;
    $('voteView').hidden = true;
    $('drawView').hidden = false;
    $('mapName').value = map ? map.name : '';
    clearPaper();
    if (map) {
      editing = map;
      const has = ['ramps', 'loops', 'pads', 'cubes'].every((k) => Array.isArray(map[k]));
      startEditing(map.points, has ? { ramps: map.ramps, loops: map.loops, pads: map.pads, cubes: map.cubes } : null);
    }
  }

  function clearPaper() {
    stroke = [];
    result = null;
    editing = null;
    maker.close();
    $('tools').hidden = true;
    $('addMap').textContent = 'Add to the vote';
    paint();
    $('addMap').disabled = true;
    $('drawText').textContent = 'Hold the mouse button and draw one big loop.';
  }

  // Second step: put loops, pads, mystery boxes and ramps on the road.
  function startEditing(points, items) {
    result = { points };
    $('tools').hidden = false;
    $('addMap').disabled = false;
    $('addMap').textContent = editing ? 'Save changes' : 'Add to the vote';
    maker.open(points, items);
  }

  function paint() {
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.lineJoin = g.lineCap = 'round';
    g.lineWidth = 12;
    g.strokeStyle = '#6b6480';
    g.beginPath();
    stroke.forEach((p) => g.lineTo(...p));
    g.stroke();
    if (stroke.length) {
      g.fillStyle = '#ff8a5c';
      g.beginPath();
      g.arc(...stroke[0], 10, 0, Math.PI * 2);
      g.fill();
    }
    if (result?.spot) {
      g.lineWidth = 5;
      g.strokeStyle = '#e0335c';
      g.beginPath();
      g.arc(...result.spot, 26, 0, Math.PI * 2);
      g.stroke();
    }
  }

  const position = (e) => {
    const box = canvas.getBoundingClientRect();
    return [
      ((e.clientX - box.left) / box.width) * canvas.width,
      ((e.clientY - box.top) / box.height) * canvas.height,
    ];
  };
  canvas.onpointerdown = (e) => {
    if (maker.editing) { maker.click(position(e)); return; }
    clearPaper();
    drawing = true;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer already left */ }
    stroke.push(position(e));
  };
  canvas.onpointermove = (e) => {
    if (maker.editing) { maker.move(position(e)); return; }
    if (!drawing) return;
    const p = position(e);
    const last = stroke[stroke.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 4) return;
    stroke.push(p);
    paint();
  };
  canvas.onpointerup = canvas.onpointercancel = () => {
    if (!drawing) return;
    drawing = false;
    result = fromDrawing(stroke);
    if (result.error) {
      $('drawText').textContent = result.error;
      paint();
      return;
    }
    // Show the finished track in place of the rough line, ready to put things on.
    startEditing(result.points);
    $('drawText').textContent = 'Great track! Now place loops, speed pads, mystery boxes and ramps, or just name it and add it.';
  };
  canvas.onpointerleave = () => maker.leave();

  $('addMap').onclick = () => {
    if (!result?.points) return;
    const name = $('mapName').value.trim() || editing?.name || `Map ${drawn.length + 1}`;
    const items = maker.editing ? maker.items() : {};
    if (editing) {
      const i = drawn.indexOf(editing);
      drawn[i] = { ...editing, name, ...items };
      saveDrawn(drawn);
      cursors[0] = BUILT_IN.length + i;
      toLobby();
      return;
    }
    if (drawn.length >= MAX_DRAWN) {
      $('drawText').textContent = `You have ${MAX_DRAWN} maps already. Delete one first.`;
      return;
    }
    drawn.push({ id: `drawn-${Date.now()}`, name, points: result.points, ...items });
    saveDrawn(drawn);
    cursors[0] = maps().length - 1;
    toLobby();
  };
  $('clearPaper').onclick = clearPaper;
  $('toVote').onclick = toLobby;
  $('toLobby').onclick = toLobby;
  $('toDraw').onclick = () => showDraw();
  $('toGarage').onclick = () => showSelect('vehicle');
  $('clearVotes').onclick = () => { if (!revealing) { votes = []; showCounts(); } };
  $('raceButton').onclick = race;

  return {
    players, // everyone on this computer, player 1 first, with their build and look: see players.js
    get engineClass() { return select.engineClass; }, // how powerful the engines are: classes.js
    maps, // the built-in maps and the ones drawn here
    isOpen: () => !$('menu').hidden,
    maps, // every map you can vote for: the built-in ones, then the drawn ones
    // From the lobby's platforms:
    showDraw: () => reopen(() => showDraw()),
    showMaps: () => reopen(showVote),
    showGarage: () => reopen(() => select.open('vehicle')),
    open() {
      votes = [];
      cursors = [];
      was = { go: true, steer: true }; // buttons still held from the race do not count
      $('menu').hidden = false;
      showSelect(started ? 'driver' : 'title');
      started = true;
    },
    // On the vote, each player moves their own mark: stick chooses, Go votes, Brake takes it back.
    // Start (or Enter) races with the votes so far.
    update(input, dt) {
      const now = { go: input.go > 0.5, steer: Math.abs(input.steer) > 0.5 };
      if (selecting()) select.update(input, dt);
      else if (!$('voteView').hidden && !revealing) {
        const n = maps().length;
        players.list.forEach((_, slot) => {
          const mine = readInput(slot);
          const press = { go: mine.go > 0.5, steer: Math.abs(mine.steer) > 0.5, brake: mine.brake > 0.5 };
          const before = pressedWas[slot] || { go: true, steer: true, brake: true };
          pressedWas[slot] = press;
          if (press.steer && !before.steer && !votes[slot]) {
            cursors[slot] = ((cursors[slot] || 0) + Math.sign(mine.steer) + n) % n;
            showCounts();
            $('cards').children[cursors[slot]].scrollIntoView({ block: 'nearest' });
          }
          if (press.go && !before.go) vote(slot, cursors[slot] || 0);
          else if (press.brake && !before.brake && votes[slot]) { votes[slot] = null; showCounts(); }
        });
        if (input.restart) race();
      }
      was = now;
    },
  };
}

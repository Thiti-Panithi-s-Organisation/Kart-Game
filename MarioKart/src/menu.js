// Before the race: draw maps, vote, and find out which one won.

import { createGarage } from './garage.js';
import { BUILT_IN, loadDrawn, saveDrawn, fromDrawing, drawPreview, lapsFor } from './maps.js';
import { createPlayers, MAX_PLAYERS } from './players.js';
import { readInput, joinPressed, listenForDevice, describeSeat } from './input.js';
import { colorHex } from './character.js';
import { createMapMaker } from './mapmaker.js';

const MAX_DRAWN = 10;
const $ = (id) => document.getElementById(id);

// onRace(map) is called with the winning map.
// garage is the vehicle and parts screen, which comes first.
export function createMenu(onRace) {
  let drawn = loadDrawn();
  let votes = {};
  let chosen = 0; // the card the controller is pointing at
  let stroke = [];
  let drawing = false;
  let result = null;
  let revealing = false;
  let was = { go: true, steer: true };

  const garage = createGarage(showVote);
  const players = createPlayers({ build: garage.choice, look: garage.look });
  let listening = null; // waiting for a new player's controller, after "Add player"
  let guestWas = []; // each guest's power-up button last frame
  const maps = () => [...BUILT_IN, ...drawn];
  const canvas = $('paper');
  const g = canvas.getContext('2d');
  const maker = createMapMaker({ canvas, toolbar: $('tools'), say: (text) => { $('drawText').textContent = text; } });
  let editing = null; // the saved map being changed, or null for a new one

  function showGarage() {
    if (revealing) return;
    $('voteView').hidden = $('drawView').hidden = true;
    $('garageView').hidden = false;
    garage.open();
  }

  // --- Players (split screen) ---

  function showPlayers() {
    const full = players.count >= MAX_PLAYERS;
    $('players').replaceChildren(...players.list.map((p, i) => {
      const chip = document.createElement('div');
      chip.className = 'player';
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = `#${(colorHex(p.look.skin) ?? 0xb79ced).toString(16).padStart(6, '0')}`;
      const name = document.createElement('span');
      name.className = 'who';
      name.textContent = `P${i + 1} ${p.look.name}`;
      const how = document.createElement('span');
      how.className = 'how';
      how.textContent = `${describeSeat(p.seat)} · ${p.build.vehicle.name}`;
      chip.append(dot, name, how);
      if (i > 0) {
        // Blurred after a click, so Space (player 1's hop) cannot press them again.
        const shuffle = Object.assign(document.createElement('button'), { textContent: 'Shuffle' });
        shuffle.onclick = () => { shuffle.blur(); players.shuffle(i); showPlayers(); };
        const leave = Object.assign(document.createElement('button'), { textContent: 'Leave' });
        leave.onclick = () => { leave.blur(); players.leave(i); showPlayers(); };
        chip.append(shuffle, leave);
      }
      return chip;
    }));
    $('addPlayer').disabled = full;
    $('addPlayer').textContent = listening ? 'Cancel' : 'Add player';
    $('playersText').textContent = listening
      ? 'New player: press any button on your controller, or Right Shift to use the arrow keys.'
      : full ? 'Four players: the screen is split four ways.'
        : 'Friends join with Select (Back, Share or −) on their controller, or Right Shift for the arrow keys.'
          + (players.count > 1 ? ' Your power-up button shuffles your racer; Select again to leave.' : '');
  }

  function join(device) {
    listening = null;
    players.join(device);
    showPlayers();
  }

  $('addPlayer').onclick = () => {
    listening = listening ? null : listenForDevice();
    showPlayers();
  };

  // Joining, leaving and shuffling from the guests' own controllers.
  function updatePlayers() {
    if (listening) {
      const device = listening();
      if (device) join(device);
    }
    const pressed = joinPressed();
    if (pressed && !listening) {
      const at = players.owner(pressed);
      if (at > 0) players.leave(at);
      else players.join(pressed);
      showPlayers();
    }
    players.list.forEach((p, i) => {
      if (i === 0) return;
      const use = readInput(i).use;
      if (use && !guestWas[i]) { players.shuffle(i); showPlayers(); }
      guestWas[i] = use;
    });
  }

  // --- Voting ---

  function showVote() {
    $('drawView').hidden = $('garageView').hidden = true;
    $('voteView').hidden = false;
    showPlayers();
    $('cards').replaceChildren(...maps().map((map, i) => {
      const card = document.createElement('div');
      card.className = 'card';
      card.onclick = () => vote(i);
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
      card.append(picture, name, info, count);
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
          delete votes[map.id];
          saveDrawn(drawn);
          chosen = 0;
          showVote();
        };
        card.append(bin);
      }
      return card;
    }));
    showCounts();
  }

  function showCounts() {
    const total = Object.values(votes).reduce((a, b) => a + b, 0);
    [...$('cards').children].forEach((card, i) => {
      const n = votes[maps()[i].id] || 0;
      card.querySelector('.votes').textContent = n ? `${n} ${n === 1 ? 'vote' : 'votes'}` : 'No votes yet';
      card.classList.toggle('chosen', i === chosen);
    });
    $('raceButton').disabled = !total;
    $('voteText').textContent = total
      ? 'Everybody voted? Press Race!'
      : 'Take turns: everybody clicks the map they want.';
  }

  function vote(i) {
    if (revealing) return;
    chosen = i;
    const { id } = maps()[i];
    votes[id] = (votes[id] || 0) + 1;
    showCounts();
  }

  function race() {
    const most = Math.max(0, ...Object.values(votes));
    if (!most || revealing) return;
    const top = maps().filter((m) => votes[m.id] === most);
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
      chosen = BUILT_IN.length + i;
      showVote();
      return;
    }
    if (drawn.length >= MAX_DRAWN) {
      $('drawText').textContent = `You have ${MAX_DRAWN} maps already. Delete one first.`;
      return;
    }
    drawn.push({ id: `drawn-${Date.now()}`, name, points: result.points, ...items });
    saveDrawn(drawn);
    chosen = maps().length - 1;
    showVote();
  };
  $('clearPaper').onclick = clearPaper;
  $('toVote').onclick = showVote;
  $('toDraw').onclick = () => showDraw();
  $('toGarage').onclick = showGarage;
  $('clearVotes').onclick = () => { if (!revealing) { votes = {}; showCounts(); } };
  $('raceButton').onclick = race;

  return {
    racer: garage.choice, // { vehicle, engine, wheels, glider }
    look: garage.look, // the driver and paint, see character.js
    players, // everyone on this computer, player 1 first: see players.js
    isOpen: () => !$('menu').hidden,
    open() {
      votes = {};
      chosen = 0;
      listening = null;
      guestWas = players.list.map(() => true);
      was = { go: true, steer: true }; // buttons still held from the race do not count
      $('menu').hidden = false;
      showGarage();
    },
    // Voting with a controller: stick chooses, Go votes, Start races.
    update(input, dt) {
      const now = { go: input.go > 0.5, steer: Math.abs(input.steer) > 0.5 };
      if (!$('garageView').hidden) {
        garage.draw(dt);
        if (now.steer && !was.steer) garage.move(Math.sign(input.steer));
        if (input.restart) showVote();
        else if (now.go && !was.go) garage.next();
      } else if (!$('voteView').hidden && !revealing) {
        updatePlayers();
        if (now.steer && !was.steer) {
          const n = maps().length;
          chosen = (chosen + Math.sign(input.steer) + n) % n;
          showCounts();
          $('cards').children[chosen].scrollIntoView({ block: 'nearest' });
        }
        if (now.go && !was.go) vote(chosen);
        if (input.restart) race();
      }
      was = now;
    },
  };
}

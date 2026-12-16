// The players on this computer: split screen for up to four.
//
// Player 1 is whoever built a racer in the garage; they drive with the keyboard and any controller
// nobody else has. Players 2 to 4 join on the map screen with a controller of their own (press
// Select) or the arrow keys (press Right Shift), and get a random driver and parts they can shuffle.
// Guests' racers are kept on this computer by seat number, so the same friends get the same racers.
//
// Each player has a seat in input.js: which keys and which controller are theirs.

import { setSeats } from './input.js';
import { PARTS, KINDS } from './garage.js';
import { readLook, randomLook } from './character.js';

export const MAX_PLAYERS = 4;
const KEY = 'kart-guests';

let saved = [];
try { saved = JSON.parse(localStorage.getItem(KEY)) || []; } catch { /* start fresh */ }

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const randomBuild = () => Object.fromEntries(KINDS.map(({ kind }) => [kind, pick(PARTS[kind])]));
const buildFrom = (ids = {}) => Object.fromEntries(KINDS.map(({ kind }) =>
  [kind, PARTS[kind].find((p) => p.id === ids[kind]) || PARTS[kind][0]]));
const idsOf = (build) => Object.fromEntries(KINDS.map(({ kind }) => [kind, build[kind].id]));

// host: player 1's { build, look }, the same objects the garage edits.
export function createPlayers(host) {
  // [{ seat: { keys, pad }, build, look }]; player 1 first.
  const list = [{ seat: { keys: 'all', pad: 'rest' }, get build() { return host.build; }, get look() { return host.look; } }];

  function save() {
    list.slice(1).forEach((p, i) => { saved[i] = { look: p.look, parts: idsOf(p.build) }; });
    localStorage.setItem(KEY, JSON.stringify(saved));
  }

  function seat() {
    // Somebody on the arrow keys leaves player 1 with WASD.
    list[0].seat.keys = list.some((p) => p.seat.keys === 'right') ? 'left' : 'all';
    setSeats(list.map((p) => p.seat));
  }

  const owner = (device) => list.findIndex((p, i) => i > 0
    && (device.pad !== undefined ? p.seat.pad === device.pad : p.seat.keys === device.keys));

  return {
    list,
    get count() { return list.length; },

    // device: { pad } or { keys: 'right' }, from input.js. Returns the new player, or null if full
    // or that device already has a player.
    join(device) {
      if (list.length >= MAX_PLAYERS || owner(device) >= 0) return null;
      const slot = list.length - 1;
      const old = saved[slot];
      const player = {
        seat: device.pad !== undefined ? { keys: null, pad: device.pad } : { keys: 'right', pad: null },
        build: old ? buildFrom(old.parts) : randomBuild(),
        look: old ? readLook(old.look) : randomLook(),
      };
      list.push(player);
      seat();
      save();
      return player;
    },

    leave(index) {
      if (index < 1 || index >= list.length) return;
      // Everyone after moves up a seat, and keeps their racer.
      list.splice(index, 1);
      seat();
      save();
    },

    // The player a device belongs to (not player 1), or -1.
    owner,

    // A new random driver and parts for a guest, keeping their name.
    shuffle(index) {
      const p = list[index];
      if (!p || index === 0) return;
      p.look = randomLook(p.look.name);
      p.build = randomBuild();
      save();
    },
  };
}

// The players on this computer: split screen for up to four.
//
// Before every set of races the first screen asks how many are playing. With one, player 1 drives
// with the keyboard and any controller. With more, each player takes a controller (press Go on it)
// or half of the keyboard (Space for WASD, Right Shift for the arrows). Then everyone picks a
// driver, then a vehicle, each on their own panel with their own controls.
//
// Player 1's racer is saved where the garage always kept it; the others' by seat number, so the
// same friends find the same racers next time.

import { setSeats } from './input.js';
import { PARTS, KINDS, loadChoice, saveChoice } from './garage.js';
import { readLook, randomLook, loadLook, saveLook } from './character.js';

export const MAX_PLAYERS = 4;
// Each player's colour on the screens before the race and round their face on the minimap.
export const PLAYER_COLORS = ['#ff5a3c', '#2f8bff', '#2fb35a', '#ffb81f'];
const KEY = 'kart-guests';

let saved = [];
try { saved = JSON.parse(localStorage.getItem(KEY)) || []; } catch { /* start fresh */ }

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const randomBuild = () => Object.fromEntries(KINDS.map(({ kind }) => [kind, pick(PARTS[kind])]));
const buildFrom = (ids = {}) => Object.fromEntries(KINDS.map(({ kind }) =>
  [kind, PARTS[kind].find((p) => p.id === ids[kind]) || PARTS[kind][0]]));
const idsOf = (build) => Object.fromEntries(KINDS.map(({ kind }) => [kind, build[kind].id]));

const SOLO = { keys: 'all', pad: 'rest' };

function guest(slot) {
  const old = saved[slot - 1];
  return { seat: null, build: old ? buildFrom(old.parts) : randomBuild(), look: old ? readLook(old.look) : randomLook() };
}

export function createPlayers() {
  // [{ seat: { keys, pad } or null until claimed, build, look }]; player 1 first.
  const list = [{ seat: { ...SOLO }, build: loadChoice(), look: loadLook() }];

  function seat() {
    setSeats(list.map((p) => p.seat || { keys: null, pad: null }));
  }

  return {
    list,
    get count() { return list.length; },

    // How many are playing. Seats are kept when the number does not change, so going back to
    // this screen and on again needs no new presses.
    setCount(n) {
      n = Math.max(1, Math.min(MAX_PLAYERS, n));
      if (n === list.length && (n === 1 || list.every((p) => p.seat))) return;
      while (list.length > n) list.pop();
      while (list.length < n) list.push(guest(list.length));
      if (n === 1) list[0].seat = { ...SOLO };
      else for (const p of list) p.seat = null;
      seat();
    },

    get seated() { return list.every((p) => p.seat); },

    // Gives the next empty seat this device: { pad } or { keys: 'left' | 'right' }.
    // A keyboard player alone on the keyboard gets all of it. Returns the seat number, or -1.
    claim(device) {
      const taken = list.some((p) => p.seat && (device.pad !== undefined ? p.seat.pad === device.pad
        : p.seat.keys === device.keys || p.seat.keys === 'all'));
      const slot = list.findIndex((p) => !p.seat);
      if (taken || slot < 0) return -1;
      list[slot].seat = device.pad !== undefined ? { keys: null, pad: device.pad } : { keys: device.keys, pad: null };
      const keyboard = list.filter((p) => p.seat?.keys);
      if (keyboard.length === 1 && list.every((p) => p.seat)) keyboard[0].seat.keys = 'all';
      seat();
      return slot;
    },

    // Empties every seat, to press again.
    unseat() {
      if (list.length > 1) for (const p of list) p.seat = null;
      seat();
    },

    save() {
      saveChoice(list[0].build);
      saveLook(list[0].look);
      list.slice(1).forEach((p, i) => { saved[i] = { look: readLook(p.look), parts: idsOf(p.build) }; });
      localStorage.setItem(KEY, JSON.stringify(saved));
    },
  };
}

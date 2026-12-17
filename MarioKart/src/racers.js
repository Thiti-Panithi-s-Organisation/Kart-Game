// Everyone in a race: you, computer racers (ai.js), and later players online.
// No graphics in here. What makes a racer who they are (id, name, control, build, look) is
// plain data, so it can be saved, or sent to another computer, as it is.

import { createKart } from './kart.js';

export const IDLE = { steer: 0, go: 0, brake: 0, hop: false, drift: false, use: false, swap: false };
const GRID_SIDE = 3.5; // metres either side of the middle of the road
const GRID_ROW = 7; // metres between rows

// control: 'local' (this keyboard or controller), 'ai' or 'remote'. Only 'local' reads the controls;
// the others drive with whatever is put in racer.input: ai.js fills it for computer racers.
// build: the garage's { vehicle, engine, wheels, glider } parts. look: the driver's appearance.
// char: which driver from roster.js ('custom' for one made in the garage).
export function createRacer({ id, name, control = 'local', build, look, char = 'custom' }) {
  return {
    id, name, control, build, look, char,
    input: IDLE,
    kart: null,
    before: null, // the kart one physics step ago, to draw smoothly between steps
    lap: 1,
    lapTime: 0, // real driving time, so Clock Nap cannot fake a best lap
    finished: 0, // the race time they finished at
  };
}

// Back to the start, on grid place `slot`. Place 0 is the start line itself.
export function lineUp(racer, track, slot) {
  const kart = createKart(track);
  if (slot > 0) {
    // Two by two behind the line: odd places on the left, even on the right.
    const back = Math.ceil(slot / 2) * GRID_ROW;
    const side = slot % 2 ? -GRID_SIDE : GRID_SIDE;
    const s = track.samples[0];
    kart.x += -s.tx * back + s.rx * side;
    kart.z += -s.tz * back + s.rz * side;
    // Starting behind the line means further to go: the lap counts from the line.
    kart.travel = -back;
    kart.trackAt = (track.length - back) % track.length;
  }
  Object.assign(racer, { kart, before: { ...kart }, lap: 1, lapTime: 0, finished: 0 });
}

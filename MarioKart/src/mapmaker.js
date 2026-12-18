// The map maker: after drawing a road, place loops, speed pads, mystery boxes and ramps on it.
// Click the road to put something down; the eraser takes things away.
// Everything is kept as metres after the start line, which is how maps save it.

import { createTrack, RAMP_TYPES, ROAD, WALL, PAD } from './track.js';
import { itemsOf, paintMap, RAMP_DOTS } from './maps.js';

export const TOOLS = [
  { id: 'loop', label: 'Loop', color: '#ff8fab' },
  { id: 'pad', label: 'Speed pad', color: '#00e5ff' },
  { id: 'cubes', label: 'Mystery boxes', color: '#ffffff' },
  { id: 'kicker', label: 'Small ramp', ramp: true },
  { id: 'ramp', label: 'Ramp', ramp: true },
  { id: 'mega', label: 'Mega ramp', ramp: true },
  { id: 'curve', label: 'Corner ramp', ramp: true },
  { id: 'whoops', label: 'Bumps', ramp: true },
  { id: 'cliff', label: 'Cliff', ramp: true },
  { id: 'sky', label: 'Sky ramp', ramp: true },
  { id: 'erase', label: 'Eraser', color: '#e0335c' },
];

const PAD_LANES = [-6, 0, 6]; // speed pads snap to the left, middle or right of the road
const LOOP_ROOM = [70, 30]; // a loop's funnel before it, and its way out after
const ERASE_REACH = 22; // pixels
const LOOP_BEND = 10; // metres the road may wander sideways around a loop

const rampSize = (type) => RAMP_TYPES[type];

// Rules for where things may go. Each returns a reason it cannot go there, or null.
function makeRules(track, items) {
  const L = track.length;
  const ahead = (from, to) => ((to - from) % L + L) % L; // metres driving forward from one spot to another
  const within = (at, from, to) => ahead(from, at) <= to - from; // inside [from, to], across the start line too
  const onRamp = (at, before = 5) => items.ramps.some((r) => within(at, r.at - before, r.at + rampSize(r.type).length));
  // Karts are still in the air here after a jump, so nothing on the road could be reached.
  const inFlight = (at) => items.ramps.some((r) => within(at, r.at, r.at + rampSize(r.type).length + rampSize(r.type).clear));
  const nearLoop = (at) => items.loops.some((l) => within(at, l - LOOP_ROOM[0], l + LOOP_ROOM[1]));
  // Same as the track's own rule: room for the funnel, and nobody lands in a loop.
  const loopClash = (loop, ramp) => {
    const { length, clear } = rampSize(ramp.type);
    const gap = ahead(ramp.at, loop);
    return gap < length + clear + 70 || gap > L - 35;
  };
  const bend = (at) => {
    const a = track.pointAt(at);
    let most = 0;
    for (let d = -60; d <= 30; d += 10) {
      const p = track.pointAt((at + d + L) % L);
      most = Math.max(most, Math.abs((p.x - a.x) * a.rx + (p.z - a.z) * a.rz));
    }
    return most;
  };

  return {
    loop(at) {
      if (at < 80 || at > L - 40) return 'Too close to the start line.';
      if (bend(at) > LOOP_BEND) return 'The road bends too much here. Loops need a straight bit.';
      if (items.loops.some((l) => Math.min(ahead(l, at), ahead(at, l)) < 200)) return 'Too close to another loop.';
      if (items.ramps.some((r) => loopClash(at, r))) return 'A ramp is in the way. Loops need room before and after.';
      if (items.pads.some((p) => within(p.at, at - LOOP_ROOM[0], at + LOOP_ROOM[1]))) return 'A speed pad is in the way. Erase it first.';
      if (items.cubes.some((c) => within(c, at - LOOP_ROOM[0], at + LOOP_ROOM[1]))) return 'Mystery boxes are in the way. Erase them first.';
      return null;
    },
    ramp(at, type) {
      const { length, clear } = rampSize(type);
      if (at < 30) return 'Too close to the start line.';
      if (at + length + clear > L) return 'Not enough road before the finish for this ramp. Try earlier.';
      const span = (r) => [r.at - 10, r.at + rampSize(r.type).length + rampSize(r.type).clear];
      const [a0, a1] = span({ at, type });
      if (items.ramps.some((r) => { const [b0, b1] = span(r); return a0 < b1 && b0 < a1; })) {
        return 'Too close to another ramp. Karts need room to land.';
      }
      if (items.loops.some((l) => loopClash(l, { at, type }))) return 'A loop is in the way.';
      const blocked = (spot) => within(spot, at - 5, at + length + clear);
      if (items.pads.some((p) => blocked(p.at))) return 'A speed pad is in the way. Erase it first.';
      if (items.cubes.some(blocked)) return 'Mystery boxes are in the way. Erase them first.';
      return null;
    },
    pad(at, side) {
      if (at < 5 || at + PAD.length > L) return 'Too close to the start line.';
      if (onRamp(at) || onRamp(at + PAD.length)) return 'Speed pads go on flat road, not on a ramp.';
      if (inFlight(at)) return 'Karts are still flying over this spot after the ramp. Try further on.';
      if (nearLoop(at)) return 'Too close to a loop.';
      if (items.pads.some((p) => p.side === side && Math.min(ahead(p.at, at), ahead(at, p.at)) < PAD.length + 1)) {
        return 'There is a speed pad here already.';
      }
      return null;
    },
    cubes(at) {
      if (at < 15 || at > L - 5) return 'Too close to the start line.';
      if (onRamp(at)) return 'Mystery boxes go on flat road, not on a ramp.';
      if (inFlight(at)) return 'Karts are still flying over this spot after the ramp. Try further on.';
      if (nearLoop(at)) return 'Too close to a loop.';
      if (items.cubes.some((c) => Math.min(ahead(c, at), ahead(at, c)) < 20)) return 'There are mystery boxes here already.';
      return null;
    },
  };
}

// say(text) shows a message above the canvas.
export function createMapMaker({ canvas, toolbar, say }) {
  let track = null;
  let items = null;
  let tool = 'pad';
  let hover = null; // { ghost } or { highlight }
  let view = null;

  const buttons = TOOLS.map((t) => {
    const b = Object.assign(document.createElement('button'), { textContent: t.label, className: 'tool' });
    b.style.setProperty('--dot', t.color || RAMP_DOTS[t.id]);
    b.onclick = () => { b.blur(); pick(t.id); };
    return b;
  });
  const fill = Object.assign(document.createElement('button'), { textContent: 'Fill for me', className: 'tool plain' });
  fill.onclick = () => { fill.blur(); items = itemsOf(createTrack({ points: track.points })); paint(); say('Filled the road with the usual things. Change anything you like.'); };
  const empty = Object.assign(document.createElement('button'), { textContent: 'Remove everything', className: 'tool plain' });
  empty.onclick = () => { empty.blur(); items = { ramps: [], loops: [], pads: [], cubes: [] }; paint(); say('The road is empty. Pick something and click the road.'); };
  toolbar.replaceChildren(...buttons, fill, empty);

  function pick(id) {
    tool = id;
    TOOLS.forEach((t, i) => buttons[i].setAttribute('aria-pressed', t.id === id));
    hover = null;
    paint();
    const t = TOOLS.find((x) => x.id === id);
    say(id === 'erase' ? 'Click something to take it away.' : `Click the road to place: ${t.label}.`);
  }

  function paint() {
    if (!track) return;
    view = paintMap(canvas, track, items, hover || {});
  }

  // The spot on the road under a canvas position: { at, side }, or null off the road.
  function spotAt([px, py]) {
    let best = null;
    for (const p of track.samples) {
      const [x, y] = view.place(p);
      const d = (x - px) ** 2 + (y - py) ** 2;
      if (!best || d < best.d) best = { d, p, x, y };
    }
    if (Math.sqrt(best.d) > WALL * view.scale + 14) return null;
    const { p } = best;
    const [rx, ry] = view.place({ x: p.x + p.rx, z: p.z + p.rz });
    const ux = rx - best.x;
    const uy = ry - best.y;
    const side = ((px - best.x) * ux + (py - best.y) * uy) / (ux * ux + uy * uy);
    return { at: p.at, side: Math.max(-ROAD, Math.min(ROAD, side)) };
  }

  // What the eraser would take: the closest thing within reach of the pointer.
  function closest(pos) {
    const L = track.length;
    const screen = (at, side = 0) => {
      const p = track.pointAt(((at % L) + L) % L);
      return view.place({ x: p.x + p.rx * side, z: p.z + p.rz * side });
    };
    const far = (spots) => Math.min(...spots.map(([x, y]) => Math.hypot(x - pos[0], y - pos[1])));
    const found = [
      ...items.ramps.map((item) => ({ kind: 'ramp', item, d: far(Array.from({ length: 8 }, (_, i) => screen(item.at + (rampSize(item.type).length * i) / 7))) })),
      ...items.loops.map((item) => ({ kind: 'loop', item, d: far([screen(item)]) })),
      ...items.pads.map((item) => ({ kind: 'pad', item, d: far([screen(item.at + PAD.length / 2, item.side)]) })),
      ...items.cubes.map((item) => ({ kind: 'cubes', item, d: far([-6, 0, 6].map((s) => screen(item, s))) })),
    ].sort((a, b) => a.d - b.d)[0];
    return found && found.d < ERASE_REACH ? found : null;
  }

  // What clicking here would do: { ghost, reason } to place, { highlight } to erase, or null.
  function plan(pos) {
    if (tool === 'erase') {
      const near = closest(pos);
      return near ? { highlight: near } : null;
    }
    const spot = spotAt(pos);
    if (!spot) return null;
    const rules = makeRules(track, items);
    const t = TOOLS.find((x) => x.id === tool);
    const at = Math.round(spot.at);
    let ghost;
    let reason;
    if (t.ramp) {
      ghost = { kind: 'ramp', at, type: tool };
      reason = rules.ramp(at, tool);
    } else if (tool === 'pad') {
      const side = PAD_LANES.reduce((a, b) => (Math.abs(b - spot.side) < Math.abs(a - spot.side) ? b : a));
      ghost = { kind: 'pad', at, side };
      reason = rules.pad(at, side);
    } else {
      ghost = { kind: tool, at };
      reason = rules[tool](at);
    }
    ghost.ok = !reason;
    return { ghost, reason };
  }

  return {
    // Start editing a road. items: what is on it now, or leave out to fill it the usual way.
    open(points, start) {
      track = { ...createTrack({ points, ramps: [], loops: [], pads: [], cubes: [] }), points };
      items = start ? structuredClone(start) : itemsOf(createTrack({ points }));
      hover = null;
      pick(tool);
    },
    close() { track = null; items = null; hover = null; },
    get editing() { return !!track; },
    items: () => structuredClone(items),
    move(pos, quiet = false) {
      if (!track) return;
      const p = plan(pos);
      hover = p && (p.ghost ? { ghost: p.ghost } : { highlight: p.highlight });
      if (quiet) { /* keep the last message */ } else if (p?.reason) say(p.reason);
      else if (p?.ghost) say('Click to place it here.');
      else if (p?.highlight) say('Click to take this away.');
      paint();
    },
    leave() { if (track) { hover = null; paint(); } },
    click(pos) {
      if (!track) return;
      const p = plan(pos);
      if (!p) {
        say(tool === 'erase' ? 'Nothing to erase there.' : 'Click on the road.');
        return;
      }
      if (p.highlight) {
        const { kind, item } = p.highlight;
        const list = { ramp: 'ramps', loop: 'loops', pad: 'pads', cubes: 'cubes' }[kind];
        items[list] = items[list].filter((x) => x !== item);
        say('Gone!');
      } else if (p.reason) {
        say(p.reason);
        return;
      } else {
        const { kind, at, side, type } = p.ghost;
        if (kind === 'ramp') items.ramps.push({ at, type });
        else if (kind === 'loop') items.loops.push(at);
        else if (kind === 'pad') items.pads.push({ at, side });
        else items.cubes.push(at);
        say('Placed! Keep going, or name your map and save it.');
      }
      this.move(pos, true);
    },
  };
}

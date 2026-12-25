// Online races in a hosted room (net.js carries the messages; this gives them meaning).
//
// Who simulates what: every player drives their own kart on their own computer and sends where it
// is twenty times a second. The host also drives the computer racers. Everyone else's karts are
// drawn from those messages, a tenth of a second behind, smoothly in between.
// Power-ups: whoever uses one says so, and every computer plays it out from that spot, so the same
// spinner flies down the road everywhere. Only the computer that drives a kart decides whether a
// thing hit it (and then tells the others to take that thing away).
//
// Messages (t):
//   me       guest -> host   who I race as now: { name, wire } (character.js toWire)
//   members  host -> all     who is in the room, and whether a race is on
//   lobby    host -> all     into the 3D lobby: its platforms (the maps to vote for)
//   vote     guest -> host   I parked on this platform
//   votes    host -> all     everyone's votes, by player
//   winner   host -> all     the map that won the vote
//   start    host -> all     a race: the map, the engine class and the grid
//   restart  host -> all     the same race again from the lights
//   snaps    any             where karts are (unreliable); the host passes guests' on
//   use      any             a power-up was used; the host passes guests' on
//   gone     any             a thing on the road hit someone and is gone

import { hostRoom, joinRoom } from './net.js';
import { toWire, fromWire, readLook } from './character.js';
import { PARTS, KINDS, ids } from './garage.js';
import { CHARACTER_IDS, CUSTOM_ID, lookFor } from './roster.js';
import { cleanName } from './account.js';

const SEND_EVERY = 6; // physics steps between kart messages: 120 / 6 = 20 a second
const DELAY = 0.12; // seconds behind the newest message that other karts are drawn
const POSE = ['x', 'y', 'z', 'heading', 'pitch', 'lean', 'steer', 'speed', 'spinLook', 'travel', 'slide', 'vy'];
const ANGLES = new Set(['heading', 'pitch']);
const ALLOWED_PARTS = Object.fromEntries(KINDS.map(({ kind }) => [kind, PARTS[kind].map((p) => p.id)]));

const round = (v, places) => { const f = 10 ** places; return Math.round(v * f) / f; };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// --- Who a player races as, sent to the others ---

export const wireOf = ({ build, look, char }) => toWire(look, ids(build), char); // never maxed online
export function racerFromWire(data) {
  const w = fromWire(data, ALLOWED_PARTS, CHARACTER_IDS);
  const build = Object.fromEntries(KINDS.map(({ kind }) => [kind, PARTS[kind].find((p) => p.id === w.parts[kind])]));
  const look = readLook(w.look, 'Racer');
  // A roster driver looks like themselves, in the kart paint the player chose (players.js lookOf).
  if (w.char !== CUSTOM_ID) return { build, look: { ...lookFor(w.char, look), paint: look.paint, trim: look.trim }, char: w.char };
  return { build, look, char: w.char };
}

// --- Packing a kart ---

function pack(r, clock) {
  const k = r.kart;
  const fx = r.netFx || {};
  r.netFx = {};
  const active = {};
  for (const [id, left] of Object.entries(k.active)) if (left > 0) active[id] = round(left, 2);
  return {
    i: r.id, c: round(clock, 3),
    p: POSE.map((key) => round(k[key] || 0, ANGLES.has(key) ? 3 : 2)),
    s: [round(k.boost, 2), round(k.surge, 2), round(k.charge, 2), k.driftDir, k.branch, k.trackAt | 0],
    f: (k.grounded ? 1 : 0) | (k.gliding ? 2 : 0) | (k.loop ? 4 : 0) | (k.crash ? 8 : 0)
      | (k.crash?.landed ? 16 : 0) | (k.onGrass ? 32 : 0) | (k.onDirt ? 64 : 0),
    l: r.lap, n: r.finished ? round(r.finished, 3) : 0,
    it: k.items.map((it) => [it.id, it.uses]),
    a: active, fx,
  };
}

// The newest messages about a kart someone else drives.
function remember(r, snap) {
  const net = (r.net ||= { buf: [], play: null, shown: -Infinity });
  const last = net.buf[net.buf.length - 1];
  if (last && snap.c <= last.c) return; // old news (unordered channel)
  net.buf.push(snap);
  if (net.buf.length > 40) net.buf.shift();
}

// Each physics step, for a kart driven elsewhere: move it along the messages, DELAY behind.
export function stepRemote(r, dt) {
  const net = r.net;
  if (!net?.buf.length) return;
  const newest = net.buf[net.buf.length - 1].c;
  const target = newest - DELAY;
  if (net.play === null || Math.abs(net.play - target) > 0.6) net.play = target;
  else net.play += dt + (target - net.play) * 0.05; // catch up or ease off, gently
  const t = Math.min(net.play, newest);
  let a = net.buf[0];
  let b = a;
  for (const s of net.buf) {
    if (s.c <= t) a = s;
    if (s.c >= t) { b = s; break; }
  }
  if (b.c < t) b = a;
  // What happened (sparks, bumps, boosts) as the playhead passes each message.
  for (const s of net.buf) {
    if (s.c > t || s.c <= net.shown) continue;
    net.shown = s.c;
    mergeFx(r.fx ||= {}, s.fx);
  }
  while (net.buf.length > 2 && net.buf[1].c <= t) net.buf.shift();
  const mix = b.c > a.c ? (t - a.c) / (b.c - a.c) : 1;
  const k = r.kart;
  POSE.forEach((key, i) => {
    const from = a.p[i];
    const to = b.p[i];
    k[key] = ANGLES.has(key) ? from + wrap(to - from) * mix : from + (to - from) * mix;
  });
  const [boost, surge, charge, driftDir, branch, trackAt] = a.s;
  Object.assign(k, { boost, surge, charge, driftDir, branch, trackAt });
  k.grounded = !!(a.f & 1);
  k.gliding = !!(a.f & 2);
  k.loop = a.f & 4 ? (k.loop || {}) : null;
  k.crash = a.f & 8 ? { landed: !!(a.f & 16) } : null;
  k.onGrass = !!(a.f & 32);
  k.onDirt = !!(a.f & 64);
  k.items = a.it.map(([id, uses]) => ({ id, uses }));
  k.active = { ...a.a };
  r.lap = a.l;
  r.finished = b.n || a.n;
}

function mergeFx(into, fx = {}) {
  for (const [key, v] of Object.entries(fx)) {
    into[key] = typeof v === 'number' ? Math.max(into[key] || 0, v) : into[key] || v;
  }
}

// --- The room, for the game ---

let room = null;
let phase = null; // on this computer: 'lobby' or 'race' while one is on, else null
let lobbyMsg = null; // the lobby on now ({ t: 'lobby', g, entries }), for whoever joins it
let votes = {}; // sid -> platform index
let gen = 0; // which race (and restart): messages from an older one are ignored
let tick = 0;
let seq = 0;
let racers = [];
let byId = new Map();
let inbox = []; // power-up messages, played out at the next physics step
let members = []; // [{ sid, name, wire, host, link }]
let roomRacing = false; // a race is on in the room (a guest who just joined waits for the next)
const handlers = {};
const fire = (type, ...args) => handlers[type]?.(...args);

export const online = {
  get active() { return !!room && !room.closed; },
  get racing() { return phase === 'race' && online.active; },
  get inLobby() { return phase === 'lobby' && online.active; },
  get lobbyEntries() { return lobbyMsg?.entries || null; },
  get votes() { return votes; },
  get isHost() { return !!room?.isHost; },
  get sid() { return room?.sid; },
  get code() { return room?.code; },
  get members() { return members; },
  get roomRacing() { return roomRacing; },
  link: (sid) => (room ? room.link(sid) : ''),
  // lobby(entries), votes(votes), winner(index, tie), start(setup), restart(), left(sid),
  // closed(reason), members(list)
  on(type, fn) { handlers[type] = fn; },

  async host(me) { await open(() => hostRoom(me)); },
  async join(code, me) { await open(() => joinRoom(code, me)); },
  leave() { room?.leave(); },

  // Who I race as, when it changes (the drivers and vehicles screens are still open in a room).
  setMe(me) {
    if (!room) return;
    if (room.isHost) {
      room.setMembers(room.members.map((m) => (m.sid === room.sid ? { ...m, ...me } : m)));
    } else room.broadcast({ t: 'me', me });
  },

  // Host: a new race for everyone. setup: { map, cls, grid }.
  start(setup) {
    if (!room?.isHost) return null;
    gen++;
    const full = { ...setup, g: gen };
    room.broadcast({ t: 'start', setup: full });
    shareMembers(true);
    return full;
  },
  restart() {
    if (!room?.isHost) return;
    gen++;
    room.broadcast({ t: 'restart', g: gen });
  },
  // Host: everyone into the 3D lobby to vote. entries: its platforms, as they go on the wire.
  openLobby(entries) {
    if (!room?.isHost) return;
    gen++;
    lobbyMsg = { t: 'lobby', g: gen, entries };
    votes = {};
    room.broadcast(lobbyMsg);
    shareMembers(false);
  },
  // I parked on a platform in the lobby (its index).
  vote(index) {
    if (!room) return;
    if (room.isHost) setVote(room.sid, index);
    else room.broadcast({ t: 'vote', g: gen, i: index });
  },
  // Host: the vote is decided.
  announce(index, tie) {
    if (!room?.isHost) return;
    room.broadcast({ t: 'winner', g: gen, i: index, tie });
  },

  // The karts on this computer in the lobby or race that just began here ('lobby' or 'race').
  setRacers(list, now = 'race') {
    racers = list;
    byId = new Map(list.map((r) => [r.id, r]));
    inbox = [];
    phase = now;
    for (const r of list) { r.net = null; r.netFx = {}; }
  },
  // Off to the menus (the garage, say): nothing to send until back in the lobby or a race.
  pause() { phase = null; },
  addRacer(r) {
    racers.push(r);
    byId.set(r.id, r);
    r.net = null;
    r.netFx = {};
  },
  restarted() {
    inbox = [];
    tick = 0;
    for (const r of racers) { r.net = null; r.netFx = {}; }
  },
  dropRacer(id) {
    racers = racers.filter((r) => r.id !== id);
    byId.delete(id);
  },
  get gen() { return gen; },

  // After each physics step: send the karts this computer drives, twenty times a second.
  afterStep(clock) {
    if (!phase || !online.active) return;
    for (const r of racers) if (r.control !== 'remote') mergeFx(r.netFx ||= {}, r.fx);
    if (++tick % SEND_EVERY) return;
    const s = racers.filter((r) => r.control !== 'remote').map((r) => pack(r, clock));
    if (s.length) room.broadcast({ t: 'snaps', g: gen, s }, false);
  },

  // A kart driven here used a power-up; `made`: the things that put on the road.
  used(r, item, made) {
    if (!online.racing) return;
    const e = `${r.id}.${++seq}`;
    made.forEach((t, n) => { t.nid = `${e}.${n}`; });
    const k = r.kart;
    const pose = { x: k.x, y: k.y, z: k.z, heading: k.heading, speed: k.speed, trackAt: k.trackAt, travel: k.travel, branch: k.branch };
    room.broadcast({ t: 'use', g: gen, i: r.id, it: item, e, k: pose });
  },
  // A thing on the road hit a kart driven here.
  gone(t) {
    if (!online.racing || !t.nid) return;
    room.broadcast({ t: 'gone', g: gen, id: t.nid });
  },
  // The power-up messages that came in, to play out in this physics step.
  // [{ t: 'use', racer, item, e, pose } | { t: 'gone', id }]
  drain() {
    const out = inbox;
    inbox = [];
    return out;
  },
};

async function open(make) {
  room?.leave();
  room = null;
  phase = lobbyMsg = null;
  votes = {};
  roomRacing = false;
  members = [];
  const r = await make();
  room = r;
  r.on((ev) => {
    if (room !== r) return;
    if (ev.type === 'members') onMembers(ev.members);
    else if (ev.type === 'link') { if (r.isHost) shareMembers(); else fire('members', members); } else if (ev.type === 'message') onMessage(ev.from, ev.msg);
    else if (ev.type === 'closed') {
      room = null;
      phase = lobbyMsg = null;
      votes = {};
      members = [];
      fire('closed', ev.reason);
    }
  });
  if (r.isHost) onMembers(r.members);
  // A guest: anything the host sent before it was let in is lost, so ask for where the room is.
  else r.send(r.hostSid, { t: 'catchup' });
}

// Host: the room's list changed (someone came or went).
function onMembers(list) {
  if (!room?.isHost) return;
  const gone = members.filter((m) => !list.some((x) => x.sid === m.sid));
  const fresh = list.filter((m) => m.sid !== room.sid && !members.some((x) => x.sid === m.sid));
  shareMembers();
  for (const m of gone) {
    room.broadcast({ t: 'left', sid: m.sid });
    fire('left', m.sid);
    if (m.sid in votes) { delete votes[m.sid]; shareVotes(); }
  }
  // Someone new while the lobby is open: straight in, with the votes so far.
  for (const m of fresh) catchUp(m.sid);
}

function catchUp(sid) {
  if (!lobbyMsg || roomRacing) return;
  room.send(sid, lobbyMsg);
  room.send(sid, { t: 'votes', g: gen, votes });
}

function setVote(sid, index) {
  if (!Number.isInteger(index) || index < 0 || index >= (lobbyMsg?.entries.length ?? 0)) return;
  votes = { ...votes, [sid]: index };
  shareVotes();
}
function shareVotes() {
  room.broadcast({ t: 'votes', g: gen, votes });
  fire('votes', votes);
}

function shareMembers(nowRacing = roomRacing) {
  if (!room?.isHost) return;
  roomRacing = nowRacing;
  members = room.members.map((m) => ({
    sid: m.sid, name: cleanName(m.name) || 'Racer', wire: m.wire, host: !!m.host,
    link: m.sid === room.sid ? 'host' : room.link(m.sid),
  }));
  room.broadcast({ t: 'members', members, racing: roomRacing });
  fire('members', members);
}

function onMessage(from, msg) {
  if (!msg || typeof msg !== 'object') return;
  const host = room.isHost;
  const fromHost = from === room.hostSid;
  switch (msg.t) {
    case 'me':
      if (!host) return;
      room.setMembers(room.members.map((m) => (m.sid === from ? { ...m, name: msg.me?.name, wire: msg.me?.wire } : m)));
      break;
    case 'members':
      if (!fromHost || !Array.isArray(msg.members)) return;
      members = msg.members.map((m) => ({ ...m, name: cleanName(m.name) || 'Racer' }));
      roomRacing = !!msg.racing;
      fire('members', members);
      break;
    case 'lobby':
      if (!fromHost || !Array.isArray(msg.entries)) return;
      if (lobbyMsg?.g === msg.g && phase === 'lobby') return; // sent twice to someone just in
      gen = msg.g;
      lobbyMsg = msg;
      votes = {};
      roomRacing = false;
      fire('lobby', msg.entries);
      break;
    case 'catchup':
      if (host) { room.send(from, { t: 'members', members, racing: roomRacing }); catchUp(from); }
      break;
    case 'vote':
      if (host && msg.g === gen) setVote(from, msg.i);
      break;
    case 'votes':
      if (!fromHost || msg.g !== gen || !msg.votes || typeof msg.votes !== 'object') return;
      votes = msg.votes;
      fire('votes', votes);
      break;
    case 'winner':
      if (fromHost && msg.g === gen) fire('winner', msg.i, !!msg.tie);
      break;
    case 'start':
      if (!fromHost) return;
      gen = msg.setup.g;
      fire('start', msg.setup);
      break;
    case 'restart':
      if (!fromHost) return;
      gen = msg.g;
      fire('restart');
      break;
    case 'left':
      if (fromHost) fire('left', msg.sid);
      break;
    case 'snaps': {
      if (msg.g !== gen || !Array.isArray(msg.s)) return;
      if (host) room.broadcast(msg, false, from);
      for (const s of msg.s) {
        const r = byId.get(s?.i);
        if (r && r.control === 'remote' && Array.isArray(s.p) && s.p.length === POSE.length) remember(r, s);
      }
      break;
    }
    case 'use': {
      if (msg.g !== gen) return;
      if (host) room.broadcast(msg, true, from);
      const r = byId.get(msg.i);
      if (r && r.control === 'remote') inbox.push({ t: 'use', racer: r, item: String(msg.it), e: String(msg.e), pose: msg.k || {} });
      break;
    }
    case 'gone':
      if (msg.g !== gen) return;
      if (host) room.broadcast(msg, true, from);
      inbox.push({ t: 'gone', id: String(msg.id) });
      break;
    default: break;
  }
}

// Who a room member races as, from what they sent.
export const memberRacer = (m) => racerFromWire(m.wire);

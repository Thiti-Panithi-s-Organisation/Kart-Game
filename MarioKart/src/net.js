// Online rooms: one player hosts and gets a code, friends join with it.
//
// Finding each other goes through a Supabase Realtime channel (kart-room-<code>): who is there
// (presence), and the few messages needed to connect. The race itself then goes directly between
// browsers over WebRTC data channels, so it does not use up the Realtime message quota.
// It is a star: every guest connects to the host, and the host passes on what the others need.
// When a direct connection cannot be made (some strict networks need a TURN server, see
// config.js), messages go through the channel instead, at a lower rate.
//
// No game rules in here: a room carries any JSON message. online.js gives them meaning.

import { CONFIG, LOCAL_TEST } from './config.js';
import { supabase } from './account.js';

export const MAX_GUESTS = 5; // six online: the rest of the grid is computer racers
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I
const CODE_LENGTH = 5;
const JOIN_WAIT = 8000; // ms a guest waits for the host to answer
const P2P_WAIT = 9000; // ms to make a direct connection before relaying through the channel
const RELAY_GAP = 95; // ms between unreliable messages to one player while relaying (about 10 a second)
const GONE_AFTER = 6000; // ms a player can be missing from the room before they count as gone

export const newCode = () => Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join('');
export const cleanCode = (text) => String(text ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
const newSid = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;

// --- Signalling: the channel everyone in a room shares ---
// open(code, me, onMessage, onPresence) -> { send(payload), close() }
// onPresence(list of the `me` objects of everyone in the room now, this tab included)

async function openRealtime(code, me, onMessage, onPresence) {
  const sb = await supabase();
  if (!sb) throw new Error('Online play needs the Supabase project set up.');
  await sb.realtime.setAuth(); // private channels: the signed-in player's token
  const channel = sb.channel(`kart-room-${code}`, {
    config: { private: true, broadcast: { self: false, ack: false }, presence: { key: me.sid } },
  });
  channel.on('broadcast', { event: 'm' }, ({ payload }) => onMessage(payload));
  channel.on('presence', { event: 'sync' }, () => {
    onPresence(Object.values(channel.presenceState()).map((list) => list[0]).filter(Boolean));
  });
  await new Promise((resolve, reject) => {
    channel.subscribe((status, err) => {
      if (status === 'SUBSCRIBED') resolve();
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') reject(err || new Error(status));
    });
  });
  await channel.track(me);
  return {
    send: (payload) => channel.send({ type: 'broadcast', event: 'm', payload }),
    close: () => sb.removeChannel(channel),
  };
}

// For testing without Supabase (?net=local): tabs of this browser find each other.
async function openLocal(code, me, onMessage, onPresence) {
  const bc = new BroadcastChannel(`kart-room-${code}`);
  const seen = new Map([[me.sid, { me, at: Infinity }]]);
  const report = () => onPresence([...seen.values()].map((s) => s.me));
  bc.onmessage = ({ data }) => {
    if (data.kind === 'here') {
      const fresh = !seen.has(data.me.sid);
      seen.set(data.me.sid, { me: data.me, at: Date.now() });
      if (fresh) { bc.postMessage({ kind: 'here', me }); report(); }
    } else if (data.kind === 'bye') { seen.delete(data.sid); report(); } else if (data.kind === 'm') onMessage(data.payload);
  };
  const beat = setInterval(() => {
    bc.postMessage({ kind: 'here', me });
    for (const [sid, s] of seen) if (Date.now() - s.at > 3000) { seen.delete(sid); report(); }
  }, 1000);
  bc.postMessage({ kind: 'here', me });
  report();
  return {
    send: (payload) => bc.postMessage({ kind: 'm', payload }),
    close: () => { clearInterval(beat); bc.postMessage({ kind: 'bye', sid: me.sid }); bc.close(); },
  };
}

const openSignal = LOCAL_TEST ? openLocal : openRealtime;

// --- A direct connection to one other player ---
// Two data channels: 'r' reliable and in order (joining, starting, power-ups), 'u' unreliable and
// unordered (where the karts are, many times a second: a late one is useless anyway).

function createPeer({ initiator, signal, onMessage, onState }) {
  const pc = new RTCPeerConnection({ iceServers: CONFIG.iceServers });
  const channels = {};
  let remoteSet = false;
  const waiting = []; // ICE candidates that came before the other side's description
  let state = 'connecting';
  const setState = (s) => { if (state !== s && state !== 'closed') { state = s; onState(s); } };
  const isOpen = () => channels.r?.readyState === 'open' && channels.u?.readyState === 'open';

  const wire = (ch) => {
    channels[ch.label] = ch;
    ch.onopen = () => { if (isOpen()) setState('open'); };
    ch.onclose = () => setState('failed');
    ch.onmessage = (e) => { try { onMessage(JSON.parse(e.data)); } catch { /* not ours */ } };
  };
  if (initiator) {
    wire(pc.createDataChannel('r', { ordered: true }));
    wire(pc.createDataChannel('u', { ordered: false, maxRetransmits: 0 }));
  } else pc.ondatachannel = (e) => wire(e.channel);

  pc.onicecandidate = (e) => { if (e.candidate) signal({ candidate: e.candidate.toJSON() }); };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') setState('failed');
  };
  const timer = setTimeout(() => { if (state === 'connecting') setState('failed'); }, P2P_WAIT);

  if (initiator) {
    (async () => {
      await pc.setLocalDescription(await pc.createOffer());
      signal({ sdp: pc.localDescription.toJSON() });
    })().catch(() => setState('failed'));
  }

  return {
    get state() { return state; },
    async receive(data) {
      try {
        if (data.sdp) {
          await pc.setRemoteDescription(data.sdp);
          remoteSet = true;
          for (const c of waiting.splice(0)) await pc.addIceCandidate(c);
          if (data.sdp.type === 'offer') {
            await pc.setLocalDescription(await pc.createAnswer());
            signal({ sdp: pc.localDescription.toJSON() });
          }
        } else if (data.candidate) {
          if (remoteSet) await pc.addIceCandidate(data.candidate);
          else waiting.push(data.candidate);
        }
      } catch { setState('failed'); }
    },
    // false when it could not go this way (not open yet, or failed)
    send(msg, reliable) {
      const ch = channels[reliable ? 'r' : 'u'];
      if (!isOpen() || !ch) return false;
      // A slow link: drop kart positions rather than let them pile up.
      if (!reliable && ch.bufferedAmount > 64 * 1024) return true;
      ch.send(JSON.stringify(msg));
      return true;
    },
    close() {
      clearTimeout(timer);
      state = 'closed';
      try { pc.close(); } catch { /* already */ }
    },
  };
}

// --- A room ---
// me: { name, ...anything the game wants others to know when joining }.
// Events, from room.on(fn): fn(event)
//   { type: 'members', members }       who is in the room changed (host's list, host first)
//   { type: 'message', from, msg }     a message from another player
//   { type: 'link', sid, link }        how we reach a player changed: 'connecting', 'direct' or 'relay'
//   { type: 'closed', reason }         the room is gone for us (the host left, or we were refused)

function createRoom({ code, isHost, me }) {
  const sid = newSid();
  const self = { ...me, sid };
  const listeners = new Set();
  const emit = (e) => { for (const fn of listeners) fn(e); };
  const peers = new Map(); // sid -> peer
  const relayed = new Map(); // sid -> time of the last unreliable message sent through the channel
  const links = new Map(); // sid -> 'connecting' | 'direct' | 'relay'
  let members = isHost ? [{ ...self, host: true }] : []; // the host's list of who is in
  let hostSid = isHost ? sid : null;
  let signal = null;
  let closed = false;

  const setLink = (other, link) => {
    if (links.get(other) === link) return;
    links.set(other, link);
    emit({ type: 'link', sid: other, link });
  };

  const post = (payload) => { if (!closed) signal?.send({ ...payload, from: sid }); };

  function connect(other, initiator) {
    peers.get(other)?.close();
    setLink(other, 'connecting');
    const peer = createPeer({
      initiator,
      signal: (data) => post({ kind: 'signal', to: other, data }),
      onMessage: (msg) => emit({ type: 'message', from: other, msg }),
      onState: (s) => setLink(other, s === 'open' ? 'direct' : s === 'failed' ? 'relay' : 'connecting'),
    });
    peers.set(other, peer);
    return peer;
  }

  function onSignal(p) {
    if (closed || p.from === sid || (p.to && p.to !== sid)) return;
    switch (p.kind) {
      case 'hello': // a guest asking to join (host only)
        if (!isHost) return;
        if (!members.some((m) => m.sid === p.from) && members.length > MAX_GUESTS) { post({ kind: 'full', to: p.from }); return; }
        if (!members.some((m) => m.sid === p.from)) {
          members = [...members, { ...p.me, sid: p.from, host: false }];
          emit({ type: 'members', members });
        }
        post({ kind: 'welcome', to: p.from });
        break;
      case 'welcome':
        if (isHost || hostSid) return;
        hostSid = p.from;
        joined?.();
        connect(hostSid, true);
        break;
      case 'full':
        joinFailed?.(new Error('That room is full.'));
        break;
      case 'signal': {
        let peer = peers.get(p.from);
        if (!peer && isHost && p.data.sdp?.type === 'offer') peer = connect(p.from, false);
        else if (peer && isHost && p.data.sdp?.type === 'offer') peer = connect(p.from, false); // they tried again
        peer?.receive(p.data);
        break;
      }
      case 'data': // a message relayed through the channel
        emit({ type: 'message', from: p.from, msg: p.msg });
        break;
      default: break;
    }
  }

  // Presence only says something when someone comes or goes, so keep who is here now and look
  // again a little later: a player missing for GONE_AFTER is gone (a short drop is forgiven).
  let present = new Set();
  function onPresence(list) {
    present = new Set(list.map((m) => m.sid));
    if (!isHost && hostSid && !present.has(hostSid)) {
      setTimeout(() => { if (!closed && !present.has(hostSid)) close('The host left the room.'); }, GONE_AFTER);
    }
    if (isHost) {
      for (const m of members) {
        if (m.sid === sid || present.has(m.sid)) continue;
        setTimeout(() => { if (!closed && !present.has(m.sid)) drop(m.sid); }, GONE_AFTER);
      }
    }
  }

  function drop(other) {
    if (!members.some((m) => m.sid === other)) return;
    peers.get(other)?.close();
    peers.delete(other);
    links.delete(other);
    members = members.filter((m) => m.sid !== other);
    emit({ type: 'members', members });
  }

  function close(reason) {
    if (closed) return;
    closed = true;
    for (const p of peers.values()) p.close();
    peers.clear();
    signal?.close();
    emit({ type: 'closed', reason });
  }

  let joined = null;
  let joinFailed = null;

  const room = {
    code, isHost, sid,
    get hostSid() { return hostSid; },
    get members() { return members; },
    get closed() { return closed; },
    link: (other) => links.get(other) || 'connecting',
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    // To one player. reliable: must arrive (and in order); otherwise it may be dropped.
    send(to, msg, reliable = true) {
      if (closed || to === sid) return;
      const peer = peers.get(to);
      if (peer?.send(msg, reliable)) return;
      if (!reliable) {
        // Through the channel, at most about ten a second per player.
        const now = performance.now();
        if (now - (relayed.get(to) || 0) < RELAY_GAP) return;
        relayed.set(to, now);
      }
      post({ kind: 'data', to, msg });
    },
    // Host: to every guest (but `except`). Guest: to the host.
    broadcast(msg, reliable = true, except = null) {
      if (isHost) for (const m of members) { if (m.sid !== sid && m.sid !== except) room.send(m.sid, msg, reliable); } else if (hostSid) room.send(hostSid, msg, reliable);
    },
    // Host: say who is in the room now (with what each player told the host about themselves).
    setMembers(list) { members = list; emit({ type: 'members', members }); },
    kick: drop,
    leave() { close(''); },
  };

  const start = async () => {
    signal = await openSignal(code, { sid, name: me.name, host: isHost }, onSignal, onPresence);
    if (isHost) return room;
    // A guest: ask to join until the host answers.
    await new Promise((resolve, reject) => {
      const ask = () => post({ kind: 'hello', me: self });
      const again = setInterval(ask, 1500);
      const done = (err) => { clearInterval(again); clearTimeout(timeout); joined = joinFailed = null; if (err) reject(err); else resolve(); };
      const timeout = setTimeout(() => done(new Error('No room with that code. Check it and try again.')), JOIN_WAIT);
      joined = () => done();
      joinFailed = (err) => done(err);
      ask();
    }).catch((err) => { close(err.message); throw err; });
    return room;
  };
  return { room, start };
}

// Opens a new room with a fresh code. Resolves to the room.
export async function hostRoom(me) {
  const { room, start } = createRoom({ code: newCode(), isHost: true, me });
  return start();
}

// Joins the room with this code. Rejects with a message to show when it cannot.
export async function joinRoom(code, me) {
  const { room, start } = createRoom({ code: cleanCode(code), isHost: false, me });
  return start();
}

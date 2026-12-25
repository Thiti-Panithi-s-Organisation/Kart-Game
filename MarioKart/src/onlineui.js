// The Online panel (O): host a room or join one with its code, and see who is in. Everyone in a
// room meets in the 3D lobby and votes for the map there; the host picks the engine class and can
// start without waiting for the last votes. Online races need an account.

import { account } from './account.js';
import { drawAccount } from './accountui.js';
import { cleanCode } from './net.js';
import { CLASSES, classById } from './classes.js';
import { GRID_SIZE } from './ai.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const LINKS = { host: 'host', direct: 'connected', relay: 'connected (relayed: may lag)', connecting: 'connecting…' };

// online: online.js. engineClass(): the class picked on the menus. me(): who this player races as
// ({ name, wire }). hosted(): a room was just opened (into the lobby). startNow(): the host stops
// the vote and starts with the votes so far. toLobby(): back into the room's lobby from the menus.
export function createOnlinePanel({ online, engineClass, me, hosted, startNow, toLobby }) {
  let message = '';
  let busy = '';
  let classId = null;
  let accountKey = '';
  let sent = '';

  const say = (text) => { message = text; draw(); };

  async function go(what, fn) {
    busy = what;
    message = '';
    draw();
    try {
      await fn();
      sent = JSON.stringify(me());
    } catch (err) { message = err?.message || 'Could not connect. Try again.'; }
    busy = '';
    draw();
  }

  function draw() {
    // The account part only when it changed, so typing a name is not interrupted.
    const key = `${account.status}|${account.name}|${account.error}`;
    if (key !== accountKey) {
      accountKey = key;
      drawAccount($('onlineAccount'), 'Sign in to race other people online.');
    }
    $('onlineBody').replaceChildren(...body());
  }

  function body() {
    const note = (text, cls = 'note') => el('p', { className: cls, textContent: text });
    const out = [];
    if (message) out.push(note(message, 'note warn'));
    if (account.status !== 'in') return [...out, note('Online races need an account.')];
    if (busy) return [...out, note(busy)];
    if (!online.active) {
      const host = el('button', { textContent: 'Host a room' });
      host.onclick = () => go('Opening a room…', async () => { await online.host(me()); hosted(); });
      const code = el('input', { type: 'text', maxLength: 5, placeholder: 'CODE', className: 'code' });
      code.setAttribute('aria-label', 'Room code');
      const join = el('button', { textContent: 'Join' });
      const tryJoin = () => {
        const c = cleanCode(code.value);
        if (c.length < 5) { say('Room codes have 5 letters.'); return; }
        go(`Joining ${c}…`, () => online.join(c, me()));
      };
      join.onclick = tryJoin;
      code.onkeydown = (e) => { if (e.key === 'Enter') tryJoin(); };
      code.oninput = () => { code.value = cleanCode(code.value); };
      out.push(
        note('Host a room and send your friends its code, or type a friend\'s code to join. Up to 6 people; computer racers fill the other places.'),
        el('div', { className: 'line' }, host),
        el('div', { className: 'line' }, code, join),
        note('Online you race as player 1 (your account), on normal numbers: no tuning or maxed-out karts.'),
      );
      return out;
    }

    out.push(el('div', { className: 'roomCode' }, 'Room ', el('b', { textContent: online.code })));
    const list = el('ol', { className: 'members' });
    for (const m of online.members) {
      const you = m.sid === online.sid;
      list.append(el('li', {},
        el('span', { className: 'who', textContent: `${m.name}${you ? ' (you)' : ''}` }),
        el('span', { className: 'link', textContent: m.host ? 'host' : LINKS[you ? 'direct' : online.isHost ? online.link(m.sid) : m.link] || '' })));
    }
    out.push(list);

    out.push(note(online.roomRacing ? (online.racing ? 'Racing.' : 'A race is on. You join the next one.')
      : 'Everyone meets in the lobby: park on a map to vote (Tab: go to). The garage platform changes your kart.'));
    if (online.lobbyEntries && !online.inLobby && !online.racing && !online.roomRacing) {
      const back = el('button', { className: 'go', textContent: 'To the lobby' });
      back.onclick = () => toLobby();
      out.push(el('div', { className: 'line' }, back));
    }
    if (online.isHost) {
      classId ||= engineClass().id;
      const classPick = el('select');
      for (const c of CLASSES) classPick.append(el('option', { value: c.id, textContent: c.name, selected: c.id === classId }));
      classPick.onchange = () => { classId = classPick.value; };
      const now = el('button', { textContent: 'Start now', disabled: !online.inLobby });
      now.onclick = () => startNow();
      out.push(
        el('label', {}, 'Engines ', classPick),
        el('div', { className: 'line' }, now),
        note(`Start now: race with the votes so far, without waiting for everyone. ${online.members.length} ${online.members.length === 1 ? 'person' : 'people'} and ${GRID_SIZE - online.members.length} computer racers.`),
      );
    }
    const leave = el('button', { textContent: 'Leave room' });
    leave.onclick = () => { online.leave(); message = ''; draw(); };
    out.push(el('div', { className: 'line' }, leave));
    return out;
  }

  // Changed driver or vehicle while in the room: tell the host.
  setInterval(() => {
    if (!online.active || online.racing) return;
    const now = JSON.stringify(me());
    if (now !== sent) { sent = now; online.setMe(JSON.parse(now)); }
  }, 1000);

  return {
    draw, say,
    engineClass: () => classById(classId || engineClass().id), // the host's pick for online races
  };
}

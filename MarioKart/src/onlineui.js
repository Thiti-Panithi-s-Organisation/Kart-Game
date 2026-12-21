// The Online panel (O): host a room or join one with its code, see who is in, and (the host)
// pick the map and engine class and start the race. Online races need an account.

import { account } from './account.js';
import { drawAccount } from './accountui.js';
import { cleanCode } from './net.js';
import { CLASSES, classById } from './classes.js';
import { GRID_SIZE } from './ai.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const LINKS = { host: 'host', direct: 'connected', relay: 'connected (relayed: may lag)', connecting: 'connecting…' };

// online: online.js. maps(): the maps to pick from. engineClass(): the class picked on the menus.
// me(): who this player races as ({ name, wire }). start(map, cls): the host starts a race.
export function createOnlinePanel({ online, maps, engineClass, me, start }) {
  let message = '';
  let busy = '';
  let mapId = null;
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
      host.onclick = () => go('Opening a room…', () => online.host(me()));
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

    if (online.isHost) {
      const all = maps();
      if (!all.some((m) => m.id === mapId)) mapId = all[0]?.id;
      classId ||= engineClass().id;
      const mapPick = el('select');
      for (const m of all) mapPick.append(el('option', { value: m.id, textContent: m.name, selected: m.id === mapId }));
      mapPick.onchange = () => { mapId = mapPick.value; };
      const classPick = el('select');
      for (const c of CLASSES) classPick.append(el('option', { value: c.id, textContent: c.name, selected: c.id === classId }));
      classPick.onchange = () => { classId = classPick.value; };
      const startButton = el('button', { className: 'go', textContent: online.racing ? 'Race on…' : 'Start race', disabled: online.racing });
      startButton.onclick = () => {
        const map = maps().find((m) => m.id === mapId);
        if (map) start(map, classById(classId));
      };
      out.push(
        el('label', {}, 'Map ', mapPick),
        el('label', {}, 'Engines ', classPick),
        el('div', { className: 'line' }, startButton),
        note(`${online.members.length} ${online.members.length === 1 ? 'person' : 'people'} and ${GRID_SIZE - online.members.length} computer racers.`),
      );
    } else {
      out.push(note(online.roomRacing ? 'A race is on. You join the next one.' : 'Waiting for the host to start the race. You can change your driver and vehicle meanwhile.'));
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

  return { draw, say };
}

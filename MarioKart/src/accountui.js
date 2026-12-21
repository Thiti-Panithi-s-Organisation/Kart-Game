// The account line in the leaderboard and online panels: sign in with Google, pick a name.

import { account, signInWithGoogle, signOut, setName, NAME_MAX } from './account.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

let renaming = false;

// box: the element to fill. why: what an account is for, shown to someone signed out.
export function drawAccount(box, why) {
  const { status, name, error } = account;
  const redraw = () => drawAccount(box, why);
  let kids;
  if (status === 'off') kids = [el('p', { className: 'note', textContent: 'Accounts are not switched on (see tools/leaderboard.sql).' })];
  else if (status === 'loading') kids = [el('p', { className: 'note', textContent: 'Checking your account…' })];
  else if (status === 'out') {
    const button = el('button', { className: 'google', textContent: 'Sign in with Google' });
    button.onclick = () => { button.disabled = true; button.textContent = 'Going to Google…'; signInWithGoogle(); };
    kids = [el('p', { className: 'note', textContent: why }), button];
    if (error) kids.push(el('p', { className: 'note warn', textContent: error }));
  } else if (status === 'naming' || renaming) {
    const input = el('input', { type: 'text', maxLength: NAME_MAX, value: name, placeholder: 'Your racing name' });
    input.setAttribute('aria-label', 'Your racing name');
    const save = el('button', { textContent: 'Save' });
    const msg = el('p', { className: 'note warn' });
    const go = async () => {
      save.disabled = true;
      const problem = await setName(input.value);
      save.disabled = false;
      if (problem) { msg.textContent = problem; return; }
      renaming = false;
      redraw();
    };
    save.onclick = go;
    input.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    kids = [el('p', { className: 'note', textContent: 'Pick the name everyone sees: over your kart, on the results, on the leaderboards and online.' }), el('div', { className: 'line' }, input, save), msg];
    if (status === 'in') {
      const cancel = el('button', { textContent: 'Cancel' });
      cancel.onclick = () => { renaming = false; redraw(); };
      kids[1].append(cancel);
    } else {
      const out = el('button', { textContent: 'Sign out' });
      out.onclick = () => signOut();
      kids.push(out);
    }
    setTimeout(() => input.focus(), 0);
  } else {
    const change = el('button', { textContent: 'Change name' });
    change.onclick = () => { renaming = true; redraw(); };
    const out = el('button', { textContent: 'Sign out' });
    out.onclick = () => signOut();
    kids = [el('p', {}, 'Signed in as ', el('b', { textContent: name })), el('div', { className: 'line' }, change, out)];
  }
  box.replaceChildren(...kids);
}

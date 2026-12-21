// Accounts: sign in with Google, then pick the name you go by. That name is what everyone sees:
// over your screen, on the results, on the world leaderboards and in online rooms.
// Leaderboard times and online rooms need an account.

import { CONFIG, SDK, LOCAL_TEST, configured } from './config.js';

export const NAME_MIN = 2;
export const NAME_MAX = 16;
export const cleanName = (name) => String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

// status: 'off' (no Supabase set up), 'loading', 'out', 'naming' (signed in, no name yet) or 'in'.
const state = { status: configured() || LOCAL_TEST ? 'loading' : 'off', user: null, name: '', error: '' };
const listeners = new Set();
const changed = () => { for (const fn of listeners) fn(state); };

export const account = state;
export const onAccount = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const signedIn = () => state.status === 'in';
export const userId = () => (state.status === 'in' ? state.user.id : null);
export const accountName = () => (state.status === 'in' ? state.name : '');

let clientPromise = null;
// The Supabase client, shared with the leaderboard and the online rooms. null when not set up.
export function supabase() {
  if (LOCAL_TEST || !configured()) return Promise.resolve(null);
  clientPromise ??= import(SDK).then(({ createClient }) => createClient(CONFIG.url, CONFIG.key, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  }));
  return clientPromise;
}

async function loadProfile(user) {
  const sb = await supabase();
  const { data, error } = await sb.from('profiles').select('name').eq('id', user.id).maybeSingle();
  if (error) throw error;
  return data?.name || '';
}

async function useSession(session) {
  if (!session?.user) {
    Object.assign(state, { status: 'out', user: null, name: '' });
    changed();
    return;
  }
  try {
    const name = await loadProfile(session.user);
    Object.assign(state, { status: name ? 'in' : 'naming', user: session.user, name, error: '' });
  } catch {
    Object.assign(state, { status: 'out', user: null, name: '', error: 'Could not reach the accounts server.' });
  }
  changed();
}

export async function startAccounts() {
  if (LOCAL_TEST) {
    const params = new URLSearchParams(location.search);
    const name = cleanName(params.get('name')) || 'Tester';
    Object.assign(state, { status: 'in', user: { id: `local-${name.toLowerCase()}` }, name });
    changed();
    return;
  }
  if (!configured()) return;
  try {
    const sb = await supabase();
    // Coming back from Google: the client swaps the code in the address for a session itself.
    const { data } = await sb.auth.getSession();
    await useSession(data.session);
    sb.auth.onAuthStateChange((event, session) => {
      // Token refreshes keep the same account; anything else may change who is signed in.
      if (event === 'TOKEN_REFRESHED' || (session?.user?.id && session.user.id === state.user?.id && state.status !== 'out')) return;
      setTimeout(() => useSession(session), 0); // not inside the callback: supabase-js advises against awaiting there
    });
    // Tidy the address after the sign-in round trip.
    if (location.search.includes('code=')) history.replaceState(null, '', location.pathname + location.hash);
  } catch {
    Object.assign(state, { status: 'out', error: 'Could not load sign-in. Are you online?' });
    changed();
  }
}

export async function signInWithGoogle() {
  const sb = await supabase();
  if (!sb) return;
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
  if (error) { state.error = error.message; changed(); }
}

export async function signOut() {
  if (LOCAL_TEST) return;
  const sb = await supabase();
  await sb?.auth.signOut();
  Object.assign(state, { status: 'out', user: null, name: '' });
  changed();
}

// Picks or changes the account's name. Returns '' when saved, or what went wrong.
export async function setName(raw) {
  const name = cleanName(raw);
  if (name.length < NAME_MIN) return `At least ${NAME_MIN} letters, please.`;
  if (LOCAL_TEST) { state.name = name; state.status = 'in'; changed(); return ''; }
  const sb = await supabase();
  if (!sb || !state.user) return 'Sign in first.';
  // A first name is an insert, a new one an update. Not an upsert: that also rewrites the id,
  // which players may not change (tools/leaderboard.sql), so the database refuses it.
  const table = sb.from('profiles');
  let { error } = state.status === 'naming'
    ? await table.insert({ id: state.user.id, name })
    : await table.update({ name }).eq('id', state.user.id);
  // Named already (in another tab, say): change it instead.
  if (error?.code === '23505' && !String(error.message).includes('name')) ({ error } = await table.update({ name }).eq('id', state.user.id));
  if (error) return error.code === '23505' ? 'Someone already has that name.' : `Could not save the name (${error.message || 'no connection'}).`;
  Object.assign(state, { status: 'in', name });
  changed();
  return '';
}

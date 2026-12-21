// The world leaderboards, top 50 per built-in map and engine class:
//   laps:  each account's fastest single lap
//   races: each account's fastest whole race, from the start lights to the finish
// One row per account, so one very good player shows once. Only signed-in players can add times,
// and only as themselves (tools/leaderboard.sql). There is no game server checking times, so a
// determined player could still send a made-up one from the browser console; the database refuses
// impossible ones, and you can delete rows in the Supabase dashboard.

import { supabase, userId, signedIn } from './account.js';
import { configured, LOCAL_TEST } from './config.js';

export const SHOWN = 50;
export const BOARDS = [{ id: 'laps', name: 'Best lap' }, { id: 'races', name: 'Best race' }];
const PENDING_KEY = 'kart-board-pending-v2';
const BESTS_KEY = 'kart-board-bests-v2';

export const ready = () => configured() && !LOCAL_TEST;

const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ } };

// This account's best so far on a board, map and class (seconds), to send only improvements.
export function myBest(board, map, cls) {
  return read(BESTS_KEY, {})[`${userId()}/${board}/${map}/${cls}`] || 0;
}
function remember(board, map, cls, seconds) {
  const all = read(BESTS_KEY, {});
  all[`${userId()}/${board}/${map}/${cls}`] = seconds;
  write(BESTS_KEY, all);
}

// A time for a board: { board: 'laps' | 'races', map, cls, seconds, laps }. Only sent when it beats
// this account's best, and kept until the database has it, so a time set offline goes next time.
// Returns false when it was not sent (not signed in, or not a best).
export function send({ board, map, cls, seconds, laps = 1 }) {
  if (!ready() || !signedIn()) return false;
  const best = myBest(board, map, cls);
  if (best && best <= seconds) return false;
  const row = { map, class: cls, ms: Math.round(seconds * 1000), ...(board === 'races' ? { laps } : {}) };
  write(PENDING_KEY, [...read(PENDING_KEY, []), { board, user: userId(), row }].slice(-20));
  flush();
  return true;
}

let flushing = null;
export function flush() {
  if (!ready() || !signedIn()) return Promise.resolve();
  flushing ??= (async () => {
    try {
      const sb = await supabase();
      // Only this account's: a time set by someone else on this browser waits for them.
      for (const item of read(PENDING_KEY, []).filter((p) => p.user === userId())) {
        const { error } = await sb.from(item.board).insert(item.row);
        // A refused row (a check failed) will not go next time either; a network error will.
        if (error && !error.code) throw error;
        // Remembered only once the database has it, so a refused time does not block the next one.
        if (!error) remember(item.board, item.row.map, item.row.class, item.row.ms / 1000);
        write(PENDING_KEY, read(PENDING_KEY, []).filter((p) => JSON.stringify(p) !== JSON.stringify(item)));
        delete cache[`${item.board}/${item.row.map}/${item.row.class}`];
      }
    } catch { /* offline: try again with the next time or next load */ }
  })().finally(() => { flushing = null; });
  return flushing;
}

// The top 50 on a board, fastest first: [{ name, ms, user_id, created_at }]. Kept for 20 seconds.
const cache = {};
export async function top(board, map, cls) {
  if (!ready()) return [];
  const key = `${board}/${map}/${cls}`;
  const hit = cache[key];
  if (hit && Date.now() - hit.at < 20000) return hit.rows;
  const sb = await supabase();
  const { data, error } = await sb.rpc(board === 'races' ? 'top_races' : 'top_laps', { p_map: map, p_class: cls });
  if (error) throw error;
  cache[key] = { at: Date.now(), rows: data || [] };
  return cache[key].rows;
}

export const isMine = (row) => !!userId() && row.user_id === userId();

// The world leaderboard: everybody's fastest laps on the built-in maps, top 50 per map and engine
// class. The times live in a Supabase project (a hosted Postgres database) set up with
// tools/leaderboard.sql. Fill in its Project URL and publishable key below to switch it on.
//
// The publishable key is meant to be in the page: the database lets anyone read the times and add
// new ones, nothing else (no changing or deleting). There is no game server checking laps, so
// someone could send a made-up time from the browser console; the database only refuses
// impossible ones (under 5 seconds).
export const CONFIG = {
  url: 'https://ontaiydawgrncsvdpdpm.supabase.co',
  key: 'sb_publishable_VvjaWhfKrgcKZ6zM5mrKoQ_Lh4x3ic-',
};

export const SHOWN = 50;
const NAME_KEY = 'kart-board-name';
const DEVICE_KEY = 'kart-board-device';
const PENDING_KEY = 'kart-board-pending';
const MAX_NAME = 16;

export const ready = () => !!(CONFIG.url && CONFIG.key);

const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ } };

// This browser. With the name it makes the player, so each player shows once with their best lap,
// and two people taking turns on one computer show as two.
function device() {
  let id = read(DEVICE_KEY, '');
  if (!id) {
    id = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    write(DEVICE_KEY, id);
  }
  return id;
}

// The name player 1 goes by on the board. Empty means their driver's name.
export const boardName = () => read(NAME_KEY, '');
export const setBoardName = (name) => write(NAME_KEY, cleanName(name));
export const cleanName = (name) => String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);

const headers = (extra) => ({ apikey: CONFIG.key, 'Content-Type': 'application/json', ...extra });

// One lap: { map, cls, name, seconds }. Kept until the database has it, so a lap set offline is
// sent next time.
export function sendLap({ map, cls, name, seconds }) {
  if (!ready()) return Promise.resolve();
  const shown = cleanName(name) || 'Driver';
  const lap = { map, class: cls, name: shown, player: `${device()}-${shown.toLowerCase()}`, ms: Math.round(seconds * 1000) };
  write(PENDING_KEY, [...read(PENDING_KEY, []), lap].slice(-20));
  return flush();
}

let flushing = null;
export function flush() {
  if (!ready()) return Promise.resolve();
  // Cleared once done, after it is set (with nothing waiting the body finishes before ??= assigns).
  flushing ??= (async () => {
    try {
      for (const lap of read(PENDING_KEY, [])) {
        const res = await fetch(`${CONFIG.url}/rest/v1/laps`, { method: 'POST', headers: headers({ Prefer: 'return=minimal' }), body: JSON.stringify(lap) });
        // 4xx: the database refused it (a check failed), so sending again will not help.
        if (!res.ok && res.status >= 500) throw new Error(`leaderboard: ${res.status}`);
        write(PENDING_KEY, read(PENDING_KEY, []).filter((l) => !(l.player === lap.player && l.ms === lap.ms && l.map === lap.map && l.class === lap.class)));
        delete cache[`${lap.map}/${lap.class}`];
      }
    } catch { /* offline: try again with the next lap or next load */ }
  })().finally(() => { flushing = null; });
  return flushing;
}

// The top 50 for a map and class, fastest first: [{ name, ms, player, created_at }], one row per
// player. Kept for 20 seconds so opening the board again does not ask again.
const cache = {};
export async function topLaps(map, cls) {
  if (!ready()) return [];
  const key = `${map}/${cls}`;
  const hit = cache[key];
  if (hit && Date.now() - hit.at < 20000) return hit.rows;
  const res = await fetch(`${CONFIG.url}/rest/v1/rpc/top_laps`, { method: 'POST', headers: headers(), body: JSON.stringify({ p_map: map, p_class: cls }) });
  if (!res.ok) throw new Error(`leaderboard: ${res.status}`);
  const rows = await res.json();
  cache[key] = { at: Date.now(), rows };
  return rows;
}

// Is this row one of the players on this browser?
export const isMine = (row) => typeof row.player === 'string' && row.player.startsWith(`${device()}-`);

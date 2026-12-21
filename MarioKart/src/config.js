// The game's Supabase project: accounts (Google sign-in), the world leaderboards and the online
// rooms. Set up with tools/leaderboard.sql. The publishable key is meant to be in the page: the
// database's row-level security decides what it may do.
export const CONFIG = {
  url: 'https://ontaiydawgrncsvdpdpm.supabase.co',
  key: 'sb_publishable_VvjaWhfKrgcKZ6zM5mrKoQ_Lh4x3ic-',
  // Online races connect players directly (WebRTC). STUN finds a way through most home routers;
  // a TURN server relays for the rest (strict mobile and office networks). Add one here, for
  // example Cloudflare's: { urls: 'turn:turn.cloudflare.com:3478', username, credential }.
  iceServers: [
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:stun.l.google.com:19302' },
  ],
};

// The supabase-js build, loaded only when it is needed.
export const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm';

// Open the game with ?net=local&name=Ann to try accounts and online rooms with no Supabase:
// a made-up account, and rooms between tabs of this browser (BroadcastChannel). For testing only.
export const LOCAL_TEST = new URLSearchParams(location.search).get('net') === 'local';

export const configured = () => !!(CONFIG.url && CONFIG.key);

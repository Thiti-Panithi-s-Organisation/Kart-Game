// Ranked races: the only races whose times go on the world leaderboards (leaderboard.js).
// Ticked in the lobby, and only for one player alone on this computer (not split screen, not
// online). A ranked race is on the normal numbers: no tuning sliders and no maxed-out kart (Z),
// and those are hidden while it is ticked. Saved, so it stays ticked for the next race.

const KEY = 'kart-ranked';
let wanted = false;
try { wanted = localStorage.getItem(KEY) === '1'; } catch { /* storage blocked */ }

export const rankedWanted = () => wanted;
export function setRankedWanted(on) {
  wanted = !!on;
  try { localStorage.setItem(KEY, wanted ? '1' : '0'); } catch { /* storage blocked */ }
}

// A build with the maxed-out stats taken off.
export function normalBuild(build) {
  const { maxed, ...rest } = build;
  return rest;
}

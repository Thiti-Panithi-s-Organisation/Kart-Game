// Stand-in racers for trying the minimap before there is multiplayer: open the game with
// ?dummies=3 and three markers drive round the middle of the road at steady speeds.
// They are markers only: no kart, no physics.

const COLORS = ['#3d8bff', '#2fb35a', '#b86bff', '#ffc93c', '#ff3d8b', '#00c2c7', '#e2384f'];

export function createDummies() {
  const count = Math.min(COLORS.length, Number(new URLSearchParams(location.search).get('dummies')) || 0);
  let dummies = [];
  return {
    reset() {
      dummies = Array.from({ length: count }, (_, i) => ({ speed: 22 + i * 3, travel: -(i + 1) * 6, color: COLORS[i] }));
    },
    step(dt) {
      for (const d of dummies) d.travel += d.speed * dt;
    },
    // Where each one is now, in the minimap's marker shape.
    markers(track) {
      return dummies.map((d) => {
        const p = track.pointAt(((d.travel % track.length) + track.length) % track.length);
        return { x: p.x, z: p.z, heading: Math.atan2(p.tx, p.tz), color: d.color };
      });
    },
  };
}

# Wobble Racers (working title)

Our own kart racer. It runs in Chrome, with nothing to install.

## Play

Double-click `start.command`, or run `python3 serve.py`. The game opens at http://localhost:8123.
It needs the internet to start, because it loads the Three.js graphics library from the web.

Press **G** (or the Graphics button) to switch between High and Low graphics. Low turns off the glow,
motion blur and sharp shadows, for slower computers.

## Maps

- **Lollipop Loop** and **The Long Way Home**: shorter tracks with ramps, kickers and curved jumps.
- **Sky Canyon Rally** (11.3 km, one lap): a winding canyon anchors the map. You jump it once
  (88 m, glide or fall in) and cross back on an arch bridge. Then come the Sky Ramp, a 40 m climb into
  the clouds with a launch through a rainbow, two rivers, rock arches, and the Boost Run: 2 km dead
  straight, carpeted with boost pads, over a mega ramp and into a hairpin on the canyon's edge. Then a
  wavy road home with curved jumps. Cyan arrow pads boost you.

A map in `src/maps.js` can have `ramps` (kicker, ramp, mega, curve, whoops, cliff, sky, canyon),
`loops`, `pads`, `strips` (a carpet of pads from one spot to another), `canyons` (winding shapes; `water: true` makes a river), `bridges` and `arches`.
A canyon jump sizes its gap to where the road crosses the canyon.

## Where things are

| File | What it does |
| --- | --- |
| `src/tuning.js` | The numbers that decide how the kart feels |
| `src/kart.js` | Driving rules: speed, steering, hop, drift, boost, walls |
| `src/powers.js` | Power-ups: names, how long they last, where the cubes are |
| `src/garage.js` | Carts and wings, their pros and cons, and the screen to pick them |
| `src/racer.js` | 3D models of the carts, wings and driver |
| `src/maps.js` | The built-in maps, and turning drawings into tracks |
| `src/menu.js` | The draw and vote screens before a race |
| `src/track.js` | Builds a smooth road from a map's points |
| `src/input.js` | Controller and keyboard |
| `src/scene.js` | Lights, camera, effects and drawing each frame |
| `src/world.js` | The world: sky, ground, road, canyons, rivers, bridges, ramps, trees and props |
| `src/effects.js` | Sparks, smoke, dust, skid marks, and the glow and motion blur |
| `assets/` | 3D models made in Blender: 12 kinds of tree and prop (5 versions each) and the 5 carts |
| `art/` | The Blender scripts that make `assets/`, and preview pictures |
| `src/main.js` | Game loop, laps, on-screen text |

## Remaking the 3D models

The models in `assets/` are made by Python scripts that drive Blender. You only need this to change them.

```
python3 -m venv bvenv && bvenv/bin/pip install bpy
bvenv/bin/python art/build_props.py          # trees and props -> assets/*.glb
bvenv/bin/python art/build_karts.py          # the 5 carts -> assets/karts.glb
```

Add `--preview out.png` to either script to render a picture of what it made.

## Ideas for later

- Coins
- Power-ups that affect other racers
- Computer racers, then split-screen multiplayer
- More carts and wings
- Sound and music

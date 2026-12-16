# Wobble Racers (working title)

Our own kart racer. It runs in Chrome, with nothing to install.

## Play

Double-click `start.command`, or run `python3 serve.py`. The game opens at http://localhost:8123.
It needs the internet to start, because it loads the Three.js graphics library from the web.

Press **G** (or the Graphics button) to switch between High and Low graphics. Low turns off the glow,
motion blur and sharp shadows, for slower computers.

## Garage

Build your racer from four parts: a **vehicle** (Go-Kart, Motorbike, Muscle Car, Monster Truck,
Race Car, Dune Buggy), an **engine** (Standard, V8, Twin Turbo, Electric, Rotary), **wheels**
(Standard, Slicks, Off-road, Drift) and a **glider** (Leaf, Moth, Paper Plane, Umbrella, Delta Wing).
Every part adds or takes points on eight stats: acceleration, top speed, handling, braking, grip,
boost, air and off-road. The bars show your racer's totals; point at a part to see what it would
change (striped green for a gain, red for a loss). The same points decide how the kart drives.

## Your driver

The garage starts with your driver: a name, a body (Blob, Bean, Cube, Round), a skin colour, eyes
(one, two, three, a visor, sleepy, grumpy or specs) and a hat (antenna, cap, beanie, crown, horns,
propeller, headphones, bow, sprout or nothing), a mouth, and an outfit (jersey, puffer, overalls,
dress, scarf, robot, hoodie, cardigan, apron or nothing) in any colour in any
colour. Under the vehicles you can repaint it: a main colour and a trim colour, or keep it as built.
**Surprise me** picks everything at random and keeps your name. The look is only for show; it does
not change the stats.

The look is a small set of ids (`src/character.js`), saved on this computer and ready to send to
other players later: `toWire()` packs a racer (look and parts), and `fromWire()` checks one that
came from someone else, so a strange or broken message still builds a normal racer.

## Drivers

Nine drivers of our own, proper little cartoon characters (a head with a face, a body in an outfit,
arms with elbows and mitten hands, legs with knees and shoes), each with a look, a short bio, a few traits, things they say, and their own
moves: an idle, a move when you pick them, a victory dance, and how they sit and react in the kart
(leaning into corners, a cheer on a boost, a dizzy shake when hit, a wave at the finish).

| Driver | Who they are |
| --- | --- |
| Wobbles | The very first Wobble Racer. Cheerful, clumsy, lucky. |
| Pip | Three eyes from worrying so much. Nervous, quick. Propeller hat. |
| Brick | Square, red and grumpy. Knits tiny jumpers for snails in secret. |
| Duchess Marmalade | Posh orange royalty who stops for tea on lap two. |
| Noodle | The most relaxed bean alive. Sleepy, chill. |
| Sprocket | A tidy robot who calculates every corner. |
| Fizz | Hyper, headphones on, always dancing. Backflips when winning. |
| Nana Nitro | Retired stunt driver in round specs. Fearless and cheeky. |
| Momo | A gentle gardener with a sprout on top. |

Who they are is data in `src/roster.js` (no graphics, server-safe): only the driver's id is saved
or sent, and `readCharacter()` turns an unknown id into a real one. `custom` is the driver you make
in the garage. The models and moves are in `src/driver.js`: `buildCharacter(look, id)` stands one
on its own for the picker, `buildSeated` puts one in a kart. `src/face.js` draws any driver's face
flat on a canvas, for the minimap and player tags.

## Split screen

Up to four players on one computer, each with their own part of the screen, camera and numbers
(lap, time, place, speed, power-up). Two players share it top and bottom; three or four get a
quarter each. Player 1 builds their racer in the garage and drives with the keyboard and any
controller nobody else has.

Friends join on the map screen: press **Select** (Back, Share or −) on a controller, or
**Right Shift** to drive with the arrow keys (Right Shift = hop and drift, / = power-up; player 1
then keeps WASD, Space, Q and E). **Add player** does the same with the mouse. Each friend gets a
random driver and parts: their power-up button (or **Shuffle**) picks new ones, and Select again
(or **Leave**) leaves. Their racers are kept on this computer for next time. The race ends when
everyone here has finished; Start or R races again.

Every kart throws its own sparks, dust and skid marks. More screens mean more to draw, so far
scenery thins out sooner; press G for Low graphics on a slower computer.

## Maps

- **Lollipop Loop** and **The Long Way Home**: shorter tracks with ramps, kickers and curved jumps.
- **Sky Canyon Rally** (10.3 km, one lap): a winding canyon anchors the map. At the first crossing
  the road splits three ways: the jump (88 m, glide or fall in), a narrow bridge round to the left
  with boost pads to weave for, or a dirt mineshaft that dives under Mine Mesa, runs along the canyon
  floor through the stream and climbs out (quicker with good off-road tyres, slow on slicks). You
  cross back on an arch bridge. Then come the Sky Ramp, a 40 m climb into the clouds with a launch
  through a rainbow, a big rolling hill, two rivers, rock arches, and the Boost Run: 1 km dead
  straight, carpeted with boost pads, over a mega ramp and into a hairpin on the canyon's edge. Then
  the road spirals up Mine Mesa, crosses the top and launches off the edge, and comes home over a
  wavy road with curved jumps and one more hill. Cyan arrow pads boost you.

A map in `src/maps.js` can have `ramps` (kicker, ramp, mega, curve, whoops, cliff, sky, canyon),
`loops`, `pads`, `strips` (a carpet of pads from one spot to another), `canyons` (winding shapes; `water: true` makes a river), `bridges` and `arches`.
`splits` are side routes that leave the road and join it again (`width`, `padEvery`, `surface: 'dirt'`,
and `heights` to dive underground: deep enough and it becomes a tunnel). `mountains` are mesas, or
rounded hills with `hill: true`, and `heights` lifts the main road: `'ground'` rides over the hills,
`'gap'` ends the road at an edge to jump.
A canyon jump sizes its gap to where the road crosses the canyon.

## Where things are

| File | What it does |
| --- | --- |
| `src/tuning.js` | The numbers that decide how the kart feels |
| `src/kart.js` | Driving rules: speed, steering, hop, drift, boost, walls |
| `src/racers.js` | Everyone in a race: who they are (build, look, who drives them), grid places, laps |
| `src/powers.js` | Power-ups: names, how long they last, where the cubes are |
| `src/garage.js` | The parts, the eight stats, how they change the driving, and the garage screen |
| `src/character.js` | Your driver's look and the kart's paint: the choices, the name rules, saving and sending |
| `src/racer.js` | 3D models: vehicles with their wheels, engines and gliders, paint, and the driver |
| `src/maps.js` | The built-in maps, and turning drawings into tracks |
| `src/menu.js` | The draw and vote screens before a race |
| `src/track.js` | Builds a smooth road from a map's points |
| `src/input.js` | Controller and keyboard, and which player each one belongs to |
| `src/players.js` | The players on this computer (split screen): joining, leaving, guests' racers |
| `src/scene.js` | Lights, a chase camera per player, effects and drawing each frame |
| `src/world.js` | The world: sky, ground, road, canyons, rivers, bridges, ramps, trees and props |
| `src/effects.js` | Sparks, smoke, dust, skid marks, and the glow and motion blur |
| `assets/` | 3D models made in Blender: 12 kinds of tree and prop (5 versions each) and the 6 vehicles |
| `art/` | The Blender scripts that make `assets/`, and preview pictures |
| `src/main.js` | Game loop, laps, on-screen text |
| `src/minimap.js` | The minimap: the whole track from above, with a marker for every racer |
| `src/dummies.js` | Stand-in racers for trying the minimap: open the game with `?dummies=3` |

## Remaking the 3D models

The models in `assets/` are made by Python scripts that drive Blender. You only need this to change them.

```
python3 -m venv bvenv && bvenv/bin/pip install bpy
bvenv/bin/python art/build_props.py          # trees and props -> assets/*.glb
bvenv/bin/python art/build_karts.py          # the 6 vehicles -> assets/karts.glb
```

Add `--preview out.png` to either script to render a picture of what it made.

## Ideas for later

- Coins
- Power-ups that affect other racers
- Computer racers
- Guests picking their own parts and driver in the garage (they get random ones now)
- Sound and music

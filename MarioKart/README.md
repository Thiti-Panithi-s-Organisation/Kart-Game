# Wobble Racers (working title)

Our own kart racer. It runs in Chrome, with nothing to install.

## Play

Double-click `start.command`, or run `python3 serve.py`. The game opens at http://localhost:8123.
It needs the internet to start, because it loads the Three.js graphics library from the web.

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
| `src/scene.js` | Everything you see |
| `src/main.js` | Game loop, laps, on-screen text |

## Ideas for later

- Coins
- Power-ups that affect other racers
- Computer racers, then split-screen multiplayer
- More carts and wings
- Better graphics, sound and music

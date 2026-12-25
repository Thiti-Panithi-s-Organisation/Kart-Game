# Wobble Racers (working title)

Our own kart racer. It runs in Chrome, with nothing to install.

## Play

Double-click `start.command`, or run `python3 serve.py`. The game opens at http://localhost:8123.
It needs the internet to start, because it loads the Three.js graphics library from the web.

Press **G** (or the Graphics button) to switch between High and Low graphics. Low turns off the glow,
motion blur and sharp shadows, for slower computers.

## Garage

On the vehicle screen, build your racer from four parts: a **vehicle** (Go-Kart, Motorbike, Muscle Car, Monster Truck,
Race Car, Dune Buggy), an **engine** (Standard, V8, Twin Turbo, Electric, Rotary), **wheels**
(Standard, Slicks, Off-road, Drift) and a **glider** (Leaf, Moth, Paper Plane, Umbrella, Delta Wing).
Every part adds or takes points on eight stats: acceleration, top speed, handling, braking, grip,
boost, air and off-road. The bars show your racer's totals; point at a part to see what it would
change (striped green for a gain, red for a loss). The same points decide how the kart drives.

In the air there is no engine: once the wings open, drag slows you down (harder the faster you go),
so a long glide settles at about 88% of top speed. Brake to dive: falling faster turns height back
into speed, up to the glider's top speed. Better gliders (more air points) have less drag. Every
jump (a hop or an air jump) kicks you forwards a little, at most once a second.

## Your driver

Pick **Custom** on the driver screen to make your own look: a body (Blob, Bean, Cube, Round), a skin colour, eyes
(one, two, three, a visor, sleepy, grumpy or specs) and a hat (antenna, cap, beanie, crown, horns,
propeller, headphones, bow, sprout or nothing), a mouth, and an outfit (jersey, puffer, overalls,
dress, scarf, robot, hoodie, cardigan, apron or nothing) in any colour. On the vehicle screen you
can repaint the kart: a main colour and a trim colour, or keep it as built. **Surprise me** makes a
random custom driver. The look is only for show; it does
not change the stats, and your name comes from your account (see Accounts).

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
on the driver screen. The models and moves are in `src/driver.js`: `buildCharacter(look, id)` stands one
on its own for the picker, `buildSeated` puts one in a kart. `src/face.js` draws any driver's face
flat on a canvas, for the minimap and player tags.

## Controller

Only buttons drive: the **bottom face button goes, the right one brakes** (A and B on an Xbox-style pad or the phone, ✕ and ○ on PlayStation; the same spots on a Switch pad), **L or R** uses a
power-up, **ZL or ZR** hops and drifts, and **+ or -** swaps the two power-ups (+ starts a race from
the menus but never restarts one). The stick never drives; on the menus it moves the cursor.

**Tilt steering.** Hold a motion controller like a steering wheel and turn it to steer: a single
Joy-Con held sideways, a Pro Controller, or a PS4/PS5 pad. Press **C**, then **Connect motion
controller**, and pick it (once; after that it reconnects by itself). The first time, it asks you to
hold it level and then turn it right, so it learns which way is right for how you hold it. A 30°
turn is full lock, and whatever angle you hold while the lights count down becomes straight ahead.
**Set up tilt again** redoes the setup. On a sideways Joy-Con the right-hand button goes, the bottom one
brakes, **SR** hops and drifts, **SL** uses a power-up, and + or - swaps.

**Phone controller (Touch Bar Panel).** The phone controller app works in **every browser**: Touch
Bar Panel sends its game feed to the page over a WebSocket on this Mac (ws://127.0.0.1:47331), and
the game picks it up by itself (`src/feed.js`). Hold the phone like a steering wheel and tilt it; no
setup is needed. A goes, B brakes, LB or RB uses a power-up, LT or RT hops and drifts, and Back or
Start swaps. Set the browser's profile in Touch Bar Panel to **Game feed only**, so the phone doesn't
also press keys. With motion turned off on the phone, its stick steers.

**Through the TBP Stick.** Turn on **Tilt to steer** in the phone app's settings: the phone then
puts the wheel angle (30° is full lock) on the right stick's sideways axis, and in a race the right
stick steers, so tilt works through the stick in any browser, with no setup in the game.

Tilt for a real Joy-Con, Pro Controller or PS pad needs **Chrome or Edge on a computer**: the game reads the controller's motion sensors over
WebHID, which Safari and Firefox do not have (and no browser's gamepad support passes motion on).
There, and with any controller without motion sensors, the stick steers. The code is in
`src/motion.js`.

A controller taught with **Teach buttons** keeps its old taught layout.

## Power-ups

Drive through a mystery box to get a power-up. You carry **two**: the big slot is used next
(E, / for the second keyboard player, or L/R on a controller) and the small one moves up after it.
**Swap** trades them round (F, the full stop key, or + / - on a controller). A box
only fills an empty slot, so with both full you drive through and it stays for whoever is next.

What a box gives depends on your place: the leaders get defence and small boosts, the middle of
the pack gets sabotage, the back gets catch-up and big boosts. **Gold boxes** sit on the brave
lines (where a jump lands, just out of a loop, half way along a side road) and always give one of
the strong ones. Rows of boxes come about every 250 m and are back 2.5 s after someone takes one.

| | Power-up | What it does |
| --- | --- | --- |
| Speed | Fizz Blast | Long boost, 5 s |
| | Zap Pop | A 1 s burst, much faster than any other boost |
| | Fizz Trio | Three 1 s bursts at Fizz Blast speed, one per press |
| | Hot Sauce | Drifts charge twice as fast for 6 s |
| | Moon Hop | Giant floaty jump |
| Sabotage | Spinner Top | Thrown ahead, follows the road: the first kart it hits spins right round |
| | Gumdrop | Dropped behind: whoever hits it is stuck at half speed for 1.5 s |
| | Snowball | Rolled straight ahead, grows, bowls over everyone it hits until it breaks on the wall |
| | Jelly Block | Dropped behind: bounces karts off sideways |
| | Party Balloon | Flies to the racer two places ahead and lifts their back wheels for 2 s |
| | Soap Slick | Dropped behind: karts slide about for a moment |
| Sight only | Frosting Splat | Splats the screens of everyone ahead for 4 s (a boost shakes it off sooner) |
| | Glitter Bomb | Blurs the screens of everyone within 15 m for 3 s |
| | Lights Out | The kart just ahead of you drives in the dark for 4 s, with only a headlight |
| Defence | Bubble | Blocks the next hit of any kind |
| | Brolly | Blocks the next thing that comes from behind, for 8 s |
| Catch-up | Magnet Mitt | Pulls you towards the racer ahead for 3 s |
| | Slingshot | A boost a little faster than Fizz Blast that lasts until you pass the racer ahead |

Computer racers use them too (the rule is `aiItemRule` in `src/powers.js`), head for boxes when
they have a free slot, and drive a little wobbly when they cannot see.

## How it drives

The tyres can only grip so hard, so the faster you go the wider your tightest turn: flat out, even
full lock only takes a gentle bend, and the tight corners need the brakes. The wheels also follow
the stick a little lazily, so a tap no longer flicks the kart round. The road is wide (24 m), and
anywhere off it, grass or dirt, slows you down.

## Before a race

0. **Title screen.** The game opens on its name and its drivers; press A, Enter or Start.
½. **Engine class.** Club (gentle), Pro (the normal race) or Hyper (much faster and more powerful,
   and much harder to keep on the road). Everyone in the race, computer racers too, gets the same
   class, and each map keeps a best lap per class.
1. **How many players?** Players are only chosen here, at the start. Pick 1 to 4 with the stick or arrows and press Go. With more than one,
   each player takes their controls in turn: Go (A) on a controller, **Space** for the left of the
   keyboard (WASD, Space hops, Left Shift drifts, E uses a power-up, F swaps) or **Right Shift** for the right (the
   arrows, Right Shift hops and drifts, / uses a power-up, . swaps). Alone, you drive with anything.
2. **Choose your driver.** A panel each, driven by your own controls: left and right pick a driver
   (or your own custom one, with its name, body, skin, eyes and hat rows), Go moves down and readies
   up, Brake goes back. Each driver stands on their own, shows their bio and traits, says something
   when picked and celebrates when ready.
3. **Choose your ride.** The same, for the vehicle, its paint and trim, engine, wheels and glider,
   with the eight stat bars.
4. **Vote in the lobby.** Everyone drives into a 3D plaza with a platform for every map. Park on a
   map's platform for a moment to vote for it (park on another to change your vote). When everyone
   has voted the winner is drawn (a tie is a lucky pick) and the race starts. Three more platforms
   lead to **Draw a map**, **Edit maps** (the list of maps, where you can also vote with cards) and
   the **Garage**. Instead of driving there, press **Tab** (or the **Go to…** button; on a
   controller, the power-up button) for a list of every platform: pick one and you are put on it.

## Accounts

Press **L** or **O** and **Sign in with Google**. The first time, pick the name you go by (2 to 16
letters, nobody else can have it). That name is who you are everywhere: over your kart, on the
results, on the world leaderboards and in online rooms. Signed out, you race as Guest; split-screen
friends on the same computer race as Guest 2, 3 and 4. The driver you pick (Sprocket, Pip, your own
custom one...) is only how you look. Computer racers keep the roster drivers' names.

## World leaderboards

Press **L** for two boards on each built-in map, per engine class, top 50 each:

- **Best lap**: each account's fastest single lap.
- **Best race**: each account's fastest whole race, from the start lights to the finish line.

There is one row per account, its best, so one very good player shows once and does not fill the
board.

**Only ranked races count.** In the lobby, playing on your own, tick **Ranked race** (top left; click
it, or press F, + or -). It stays ticked for the next races. A ranked race is on normal karts: the
tuning sliders, T, 0 and the Tune button are gone, Z on the vehicle screen does nothing, and a
maxed-out kart goes back to what its parts give. The race shows a Ranked race tag. Split screen,
online races and drawn maps are never ranked. You need to be signed in for your times to go on the
board; when one does, your screen shows its world place, and the results show the map's race and lap
records.

## Online

Press **O** (or the Online button). Online needs an account.

- **Host a room**: you get a five-letter code. Send it to your friends.
- **Join**: type a friend's code.

Up to six people in a room; computer racers fill the other places of the 10. Hosting a room puts you
straight into the lobby, and everyone who joins arrives there too, each kart with its driver's
account name over it. Everyone votes by parking on a map, as on your own (Tab to jump to one); the
maps are the host's, drawn ones included. When everyone has voted, the host's computer draws the
winner and the race starts for all. The host sets the engine class in the Online panel, and can
press **Start now** there to go with the votes so far. In a race the host's Start or R restarts it
for everyone and M takes everyone back to the lobby; a guest's M (in a race or the lobby) leaves the
room. Someone who joins during a race waits and comes into the lobby after it. Online races are all on normal numbers: no tuning sliders, and a maxed-out
kart goes back to normal. Online races do not go on the world leaderboards (only ranked races on your
own do).

How it works: the room is found through a Supabase Realtime channel, and then the race goes directly
between the players' browsers (WebRTC), so it does not use up Supabase's message quota. Every
player drives their own kart on their own computer and sends where it is 20 times a second; the host
also drives the computer racers. The other karts are drawn a tenth of a second behind, smoothly. A
power-up used anywhere is played out on every computer from the same spot, and only the computer
that drives a kart decides whether something hit it. Each player's own computer decides their
times; there is no game server checking them.

Some strict networks (some mobile and office networks) block direct connections. Then that player's
messages go through the Realtime channel instead, at 10 a second, and their kart may look jumpier
(the room shows "relayed"). A TURN server fixes that: add one to `iceServers` in `src/config.js`
(Cloudflare's TURN service has a free tier).

**Trying it without Supabase:** open two tabs at `http://localhost:8123/?net=local&name=Ann` and
`?net=local&name=Bob`. They get made-up accounts and find each other's rooms inside this browser.

## Setting up Supabase (accounts, leaderboards, online)

Everything runs on one free [Supabase](https://supabase.com) project. The URL and publishable key
are in `src/config.js`. The publishable key is meant to be public: row-level security decides what
it may do.

1. **Database.** SQL Editor, New query, paste in `tools/leaderboard.sql`, Run. It is safe to run
   again, and it upgrades the first, anonymous leaderboard in place (old laps stay in the table but
   are not shown, since they belong to no account).
2. **Google sign-in.** In Google Cloud Console make an OAuth client (type Web application) with
   the authorised redirect URI `https://<project>.supabase.co/auth/v1/callback`. In Supabase,
   Authentication → Sign In / Providers → Google: turn it on and paste the client ID and secret.
3. **Where players come back to.** Authentication → URL Configuration: set the Site URL to the
   game's address (the GitHub Pages one) and add it, and `http://localhost:8123/`, to the Redirect
   URLs.
4. **Online rooms.** Realtime → Settings: turn off "Allow public access", so only signed-in players
   can open rooms (the SQL already lets them use channels named `kart-room-…`).

Do steps 1 to 3 before this version reaches the live site: the game expects the new tables.
Times are only as honest as the players' browsers; you can delete rows in the Table Editor.

## Computer racers

Every race has 10 karts. The players on this computer start at the back of the grid and computer
racers fill the other places. Each computer racer gets a random vehicle, engine, wheels and glider,
and a driver from the roster that no player picked, so nobody appears twice. If more places are
left than roster drivers (one player on a roster driver leaves 8 free for 9 places), the rest get
a made-up driver with a random look.

They follow the road (and sometimes take a side route), slow down for tight bends, go flat out
before loops and canyon jumps, drift through long bends for the boost, back out when stuck, and
use the power-ups they pick up. One far ahead of every player eases off a little, and one far
behind stops holding back. When everyone on this computer has finished, a results board lists all 10 racers in order with
their times; computer racers still out on the track show as racing and fill in as they finish. How they drive is in `src/ai.js`; `setItemRule(fn)` there swaps in a
different rule for when they use items.

## Split screen

Each player gets their own part of the screen, camera and numbers (name, lap, time, place, speed,
power-up). Two players sit side by side; three or four get a quarter each. The minimap shows every
racer's face, ringed in their player colour. The race ends when everyone here has finished; Start
or R races again, and M goes back to the drivers (same players). To change the number of
players, go back from the drivers to the title screen and start again.

Every kart throws its own sparks, dust and skid marks. More screens mean more to draw, so far
scenery thins out sooner; press G for Low graphics on a slower computer.

## Maps

- **Lollipop Loop** and **The Long Way Home**: shorter tracks with ramps, kickers and curved jumps,
  and each a brutal hairpin at the top of the start straight: brake hard, or hit the barrier.
- **Sky Canyon Rally** (10.5 km, one lap): a winding canyon anchors the map. At the first crossing
  the road splits three ways: the jump (88 m, glide or fall in), a narrow bridge round to the left
  with boost pads to weave for, or a dirt mineshaft that dives under Mine Mesa, runs along the canyon
  floor through the stream and climbs out (the dirt road itself is as quick as tarmac; stray off it
  into the loose dirt and you slow down, unless you have good off-road tyres). You
  cross back on an arch bridge. Then come the Sky Ramp, a 40 m climb into the clouds with a launch
  through a rainbow, a big rolling hill, two rivers, rock arches, and the Boost Run: 1 km dead
  straight, carpeted with boost pads, over a mega ramp and into a hairpin on the canyon's edge. Then
  the road swings south to Lookout Mesa, spirals up it, crosses the top and launches off the edge,
  crosses a river and comes home over a wavy road with curved jumps and one more hill. Lookout Mesa
  sits well away from the canyon crossing, so nobody can glide off it back to the start. Cyan arrow
  pads boost you.

A map in `src/maps.js` can have `ramps` (kicker, ramp, mega, curve, whoops, cliff, sky, canyon),
`loops`, `pads`, `strips` (a carpet of pads from one spot to another), `canyons` (winding shapes; `water: true` makes a river), `bridges` and `arches`.
`splits` are side routes that leave the road and join it again (`width`, `padEvery`, `surface: 'dirt'`,
and `heights` to dive underground: deep enough and it becomes a tunnel). `mountains` are mesas, or
rounded hills with `hill: true`, and `heights` lifts the main road: `'ground'` rides over the hills,
`'gap'` ends the road at an edge to jump.
A canyon jump sizes its gap to where the road crosses the canyon.

Air-jump shortcuts are allowed, but not ones that skip a big part of a map. After changing a map,
run `node tools/skips.mjs` (from `MarioKart/`). It launches the real kart physics off every spot on
every built-in map, in every direction, and lists any flight that skips more than 300 m of road.
Fix one by moving the two parts of the road further apart, not by changing the jump.

## Where things are

| File | What it does |
| --- | --- |
| `src/tuning.js` | The numbers that decide how the kart feels |
| `src/kart.js` | Driving rules: speed, steering, hop, drift, boost, walls |
| `src/classes.js` | Engine classes (Club, Pro, Hyper): how powerful every kart in the race is |
| `src/racers.js` | Everyone in a race: who they are (build, look, who drives them), grid places, laps |
| `src/powers.js` | Power-ups: what each does, the odds by place, where the boxes are, things on the road, when computer racers use them |
| `src/garage.js` | The parts, the eight stats and how they change the driving |
| `src/character.js` | Your driver's look and the kart's paint: the choices, the name rules, saving and sending |
| `src/racer.js` | 3D models: vehicles with their wheels, engines and gliders, paint, and the driver |
| `src/maps.js` | The built-in maps, and turning drawings into tracks |
| `src/menu.js` | The draw screen and the list of maps before a race (one vote each) |
| `src/lobby.js` | The lobby's rules: the ring of platforms, open ground to drive on, voting by parking |
| `src/config.js` | The Supabase project, the TURN/STUN servers, and the `?net=local` test mode |
| `src/account.js` | Accounts: Google sign-in through Supabase, and the name each player goes by |
| `src/accountui.js` | The sign-in and name line in the leaderboard and online panels |
| `src/ranked.js` | Ranked races: the lobby's tick box, the only races that go on the world leaderboards |
| `src/leaderboard.js` | The world leaderboards (best lap, best race): sends times and reads the top 50 (set-up in `tools/leaderboard.sql`) |
| `src/net.js` | Online rooms: codes, finding each other on a Realtime channel, direct WebRTC connections, relaying when those fail |
| `src/online.js` | Online races: who drives which kart, sending and smoothing kart positions, power-ups across computers |
| `src/onlineui.js` | The Online panel: host, join, who is in, map and class, start |
| `src/lobbyworld.js` | The lobby in 3D: plaza, fence, platforms with each map on top, signs with the votes |
| `src/track.js` | Builds a smooth road from a map's points |
| `src/input.js` | Controller and keyboard, and which player each one belongs to |
| `src/players.js` | The players on this computer (split screen): how many, their controls, their racers |
| `src/select.js` | The players, driver and vehicle screens, a panel per player |
| `src/scene.js` | Lights, a chase camera per player, effects and drawing each frame |
| `src/world.js` | The world: sky, ground, road, canyons, rivers, bridges, ramps, trees and props |
| `src/effects.js` | Sparks, smoke, dust, skid marks, and the glow and motion blur |
| `assets/` | 3D models made in Blender: 12 kinds of tree and prop (5 versions each) and the 6 vehicles |
| `art/` | The Blender scripts that make `assets/`, and preview pictures |
| `src/main.js` | Game loop, laps, on-screen text |
| `src/ai.js` | Computer racers: who fills the grid, and how they drive |
| `src/minimap.js` | The minimap: the whole track from above, with a marker for every racer |
| `tools/skips.mjs` | Finds glides that skip too much of a map: `node tools/skips.mjs [mapId]` |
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

- Online with strangers: a public queue that fills rooms
- Coins
- Sound and music

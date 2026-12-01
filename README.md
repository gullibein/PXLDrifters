# PXLDrifters

A cute retro pixel-art space game: fly a ship with real momentum, mine asteroids, trade at
stations, fight pausable tactical ship battles, land on procedurally generated planets, dig
for minerals in side view, and build and staff a colony.

Play it in the browser: https://gullibein.github.io/PXLDrifters/

## Run it

```bash
npm install
npm run dev      # play at the printed localhost URL
npm run build    # one self-contained file: dist/index.html
npm test         # generation, economy and colony simulation tests
```

Every push to `main` runs the tests, builds the game and publishes it to GitHub Pages
(`.github/workflows/pages.yml`).

## Controls

| Where  | Keys |
| ------ | ---- |
| Space  | `A`/`D` turn, `W` thrust, `S` brake, `Space` mining laser, `M` star map, `C` ship + crew. Thrusting and braking burn fuel; coasting is free. Planets and stations have gravity: come up to one slowly (it says when you are too fast) and without thrusting, and the ship is drawn into orbit round it; from orbit `E` lands, docks or scoops gas, and thrusting breaks away. The station opens as a panel over the view: `Esc`, UNDOCK or a click outside it puts you back in orbit |
| Landing | `A`/`D` steer, `W` thrust over the planet's map, `E` land on the spot under the ship, `Q` back to orbit |
| Planet | `A`/`D` walk, hold `W` or `Up` for the jetpack (a small tank: recharges on the ground, fast at the ship or a habitat), `Space` jumps (high enough to clear one square), `X` fires the zapper (you start without one: the first is sold at a shipyard), hold `S` to dig down, walk into a wall to tunnel (drilling needs both feet on the ground; in the air she is eased round corners and into side tunnels instead; walking more than half over an open shaft drops her in). With a block right overhead the jump and jetpack do nothing, unless she is far enough past its corner to slip round it. `E` use (at a building: open the base), `B` build, `C` base, `I` opens INFO, with tabs for the place you have landed (climate, air, gravity, weather), the mission objectives, what your gear can do, the local creatures and the controls. The creatures tab only lists the life forms you have logged: stand close to one and it is logged. A red RESCUE button under the HUD takes you back to the ship if you get stuck (it costs your backpack and 20 credits). Taking damage tints the screen red for a moment, once a second under steady damage. Standing at the ship shows how full its cargo bay is; standing at a building shows the base's store (and air, at a habitat) |
| Battle | `Space` or `P` pause, click an enemy room to aim, `+`/`-` to route power. Each ship is shown cut open into six rooms: helm, shields, guns, engines, medbay and reactor core. Click one of your crew (or the room they stand in), then a room, and they walk there through the doors. Crew at a console boost it; hits start fires that burn machinery, hurt anyone in the room and spread next door until crew put them out; crew then mend what is broken; hurt crew heal in the medbay; a damaged core gives less power |
| Panels | arrow keys move between buttons (straight across to the next one in the same row or column when there is one), `Enter` or `Space` presses one, `Esc` closes. The focus can rest on greyed-out buttons too, so it always moves in straight lines. In a station `Tab` steps through MARKET, SHIPYARD and CANTINA. Everything is clickable too |
| Market | goods are listed by kind (minerals, supplies, fuel, other). Pick SELL or BUY, set how many of each with `+` and `-` (hold to keep counting; ALL takes everything you have), then press the one button that does the whole deal |

On a touch screen:

- **Ship and lander:** swipe sideways to turn, hold two fingers down to thrust. The mining
  laser fires by itself when a rock is lined up. One small BRAKE button.
- **Astronaut:** swipe and keep your finger down: sideways to walk (and tunnel), up to fly,
  down to drill. Lift to stop. Touch with a second finger to shoot, toward the side it is on.
- **Everything else:** tap it. Prompts such as LAND or LAUNCH are buttons.

The whole game is drawn on one grid of game pixels, the same on every screen, with each
game pixel a whole number of real screen pixels. The mouse pointer is drawn on that grid
too. Nothing is spun freely. Your ship has 32 directions, every one a pixel-for-pixel copy of a
hand-drawn frame: five drawn frames cover the first 45 degrees (`art/ship-turning.png`),
their mirror images cover the next 45, and quarter turns do the rest. Pirate ships are
drawn in eight directions with a small pixel-art turn in between; stations do not turn at all. Normally the grid is at least 320x180. A phone held upright keeps the same big pixels
with a narrower grid instead (at least 180 wide and 300 tall), and every panel has a
narrow layout for it: tabs on their own row, one thing per line, buttons that carry the
prices, the two ships in a battle stacked one above the other.

## How it is put together

- `src/gen.ts` — the world definition. Galaxy, star systems, planets, each planet's world map
  and the terrain at every landing site are pure functions of the seed, so the same seed
  always rebuilds the same universe. `ORE_BASE` / `ORE_RICH` set how scarce ore is.
- `src/state.ts` — the save file. Only what the player changed is stored (dug tiles,
  buildings, mined asteroids, crew, cargo), keyed by seed-derived ids.
- `src/colony.ts` — colony simulation as pure functions, run live while you are on the planet
  and fast-forwarded when you come back.
- `src/events.ts` — encounter framework: text nodes, choices, crew skill checks, loot, battles.
- `src/modes/` — one file per way of playing: `space`, `descent` (choosing a landing site),
  `planet`, `combat`, `station`, plus shared `screens` (dialogs, star map, ship screen).
- `src/art.ts`, `src/core/gfx.ts` — every sprite, tile and the font are drawn in code from one
  palette at one pixel scale. Text drawn inside a panel or button can never leave it: it is
  cut short as a last resort and logged in `overflow`, which the play-tests check is empty. `src/data.ts` holds resources, parts, weapons and buildings.

## Aliens

Twelve body plans, each with two looks and its own way of living. `src/aliens.ts` holds the
drawings, `src/modes/wildlife.ts` the behaviour, and `src/climb.ts` the wall-climbing logic
(tested on small text maps). Add `#aliens` to the page address to see them all side by side.

| Kind | Where | What it does |
| ---- | ----- | ------------ |
| Hopper | surface | bounces across open ground in arcs |
| Grazer | surface, where plants grow | plods about; always harmless |
| Herd beast | surface, where plants grow | roams in a herd; zap one and they all stampede, trampling whatever is in the way |
| Flyer | open sky, where there is air | glides above the ground and never goes under it; hostile ones swoop |
| Spitter | surface, where plants grow | rooted to the spot; lobs acid at you in an arc |
| Climber | caves | clings to walls and ceilings and walks round corners |
| Dropper | cave ceilings | hangs on a thread and drops on whatever walks beneath, then reels itself back up |
| Burrower | surface and caves | digs its own tunnels through soil and soft rock |
| Ore eater | caves | chews through mineral veins; zap it to get its last meal back |
| Fire drake | hot or volcanic worlds | breathes a jet of fire at anything close |
| Swimmer | seas and lakes | stays in the water; territorial ones bite swimmers |
| Lavaling | lava pools | lurks with just its top showing, then leaps out at you and jumps home |

Each species is peaceful, territorial or hostile; hostile ones have yellow eyes.

## What is in, and what is not

Playable now: seeded 40-system galaxy; star systems with orbiting planets, an asteroid belt,
a station, wrecks and pirates; momentum flight; asteroid mining; station market with
per-station prices, shipyard with 12 upgradeable parts (everything starts out poor: a slow drill, no zapper at all (and the first one is weak and short-ranged), a weak jetpack good for a one-second hop, a suit for mild weather with half a minute of oxygen, a small fuel tank and a 30-slot cargo bay), crew for hire; tactical battles with
power routing, shields, room targeting, crew stations and repairs; six landable planet types
with their own air, gravity, weather, ore mix, wildlife and ruins; a world map per planet
where you steer the lander to a landing site (forest, island, mountain peak, ice cap, dunes,
crater...) that changes the soil, rock, ice, water, plants and ore you find there; digging,
backpack, oxygen, storms, lava, swimming; ground temperature that the suit only tolerates
within a range (rock shelters you from surface heat and cold, lava and the core are hot);
volcanic worlds with smoking vents that erupt and throw lava bombs; 7 colony buildings with power, air, water, food and crew jobs; relics that
turn into free upgrades; objectives; autosave.

Simplified on purpose: one galaxy (not several); no boarding parties; weather is calm/storm cycles; crew have skills and levels but
no traits, relationships or dialogue; one faction of pirates.

Not started: factions and quests, crafting and research trees, music, underground colony
automation beyond the mining rig, multiplayer.

# PXLDrifters

A cute retro pixel-art space game: fly a ship with real momentum, mine asteroids, trade at
stations, fight pirates ship to ship with a growing arsenal, land on procedurally generated planets, dig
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

The long lines of key instructions that used to cover the screen at the start of a flight, a landing or a fight are gone (the on-screen prompts and buttons still show their key, as in `E: DOCK`): the controls are in the help. `Esc` (or the small pause button in the HUD, which is what a touch screen uses) **pauses** the game wherever you are flying, landing, walking or fighting: everything stands still, and the pause screen has RESUME, SOUND on/off, MUSIC on/off, SOUND FX new/old, HELP and TIPS. The help is a few pages covering every screen, opens at the page for the screen you paused, and lists keys on a keyboard and gestures on a touch screen. TIPS shows a game tip at random, and another as often as you ask. Sound and music settings are kept between visits, apart from the saved game. Where a screen has a panel open, `Esc` closes that first.

| Where  | Keys |
| ------ | ---- |
| Space  | `A`/`D` turn, `W` thrust, `S` brake, `Space` fires a **missile** at a rock: the ship starts with only its missile cannon, one missile blows any rock apart, and the blast shakes a piece or two extra out of it. Missiles cost money (and are the same ones you fight with), so small rocks and iron are not worth one; big rocks and the good ores are. A plain missile that would pass a rock by a pixel or two turns in to hit it. Once the ship has bought a **LASER CANNON** (sold further from home), `Space` cuts rocks with that instead, for free, and `X` fires a missile (the laser cannot hurt a ship, though shooting a pirate with either starts a fight). Every five seconds a crosshair closes in on your ship on the minimap, `M` star map, `Tab` (or `C`) opens the **Ship Control Panel**. Thrusting and braking burn fuel; coasting is free. Planets and stations have gravity: come up to one slowly (it says when you are too fast) and without thrusting, and the ship is drawn into orbit round it (a fast arrival is caught on a wide circle, which draws in to a close one within five seconds); from orbit `E` lands, docks or scoops gas, and thrusting breaks away. The station opens as a panel over the view: `Esc`, UNDOCK or a click outside it puts you back in orbit |
| Landing | First the ship: `A`/`D` steer, `W` thrust over the planet's map, `E` land on the spot under the ship, `Q` back to orbit. One of the crew then takes the **lander** down: whoever is posted as EXPLORER on the Ship Control Panel's CREW tab, and with nobody posted the game asks who to send. The lander is let go high above the ground and falls: `W` (or `Up`, `Space`) fires its main engine, `A`/`D` its side jets, which lean it a little the way it is pushed. The engines **overheat** when held too long (the HEAT bar; about nine seconds of burning) and cut out for a couple of seconds until they have cooled, and the **fuel tank** (the FUEL bar) is filled once for the whole trip, down and back up, which takes about a quarter of it if flown straight. Set it down gently on two level squares of ground (a mark under it is green where it can stand; the SPEED readout is green when slow enough). A rough landing shakes the explorer, a crash costs them more health and dents the hull by 2; on uneven ground, water or lava it hops off toward level ground, and out of fuel it slides there. Then the explorer steps out. **Leaving** works the other way round: `E` at the lander climbs aboard (`E` again steps back out), then hold the main engine to fly it up through the sky; off the top of the screen it is back with the ship in orbit. Let go too soon and it falls back and has to be landed again. With the tank empty the lander cannot fly: at the lander `E` then calls a **tow ship**, which brings lander and explorer back up to orbit for 120 credits (or whatever is left of them) |
| Planet | `A`/`D` walk, hold `W` or `Up` for the jetpack (a small tank: recharges on the ground, fast at the ship or a habitat), `Space` jumps (high enough to clear one square), `X` fires the zapper (you start without one: the first is sold at a shipyard), hold `S` to dig down, walk into a wall to tunnel (drilling needs both feet on the ground; in the air she is eased round corners and into side tunnels instead; walking more than half over an open shaft drops her in). With a block right overhead the jump and jetpack do nothing, unless she is far enough past its corner to slip round it. `E` use (at a building: open the base), `B` build, `C` base, `G` opens the gear you carry (a number key or a tap uses a piece), `I` opens INFO, with tabs for the place you have landed (climate, air, gravity, weather), the mission objectives, what your gear can do, the local creatures, and a HELP tab that opens the help. The creatures tab only lists the life forms you have logged: stand close to one and it is logged. A red RESCUE button under the HUD takes you back to the ship if you get stuck, for 20 credits, the same as running out of health. Either way the **backpack stays where you fell**: it lies there on the ground (an arrow bobs over it, it shows at the edge of the view when it is out of sight, and INFO says how far off it is), saved with that place, so it is still there if you leave the planet and come back, and the landing map marks the spot. Walk over it to take back whatever fits in the pack you are carrying; the rest waits. One lost to lava ends up at the last place you stood. Taking damage tints the screen red for a moment, once a second under steady damage. Standing at the ship shows how full its cargo bay is; standing at a building shows the base's store (and air, at a habitat) |
| Fights | Pirates hail you first (pay, bluff or fight). A fight has a screen of its own, the **battlefield**: one screen wide, with a few solid rocks for cover; the two ships are drawn smaller, fly slower and start in opposite corners. You begin the game with one weapon, the **missile cannon**. It fires whichever kind of missile is loaded, takes about four seconds to charge (a better reactor shortens that) and missiles have to be bought: plain ones five for 200 credits (they fly straight, but one that would pass the enemy by a pixel or two turns in to hit), **homing missiles** 200 each - those need your nose held on the enemy for three seconds to lock on (brackets close on it) before they will fire - and **scrap bombs**, sold at the first station and some others, which burst just ahead of the ship into a cloud of scrap that stops missiles and shots, your own included. Cluster bombs and torpedoes are sold further out. `Space` fires, `R` loads the next kind of missile, `1`-`4` (or `Q`) picks among the armed weapons. An enemy flies by the same rules as you (thrust along its nose, momentum, a top speed). It closes in and **aims** (a blinking dotted line in the colour of the weapon shows where it will fire, and a ring closes on its gun to count down), then **fires**, flies on past and takes a moment to come about. Hit it **from behind** or while it is **staggered** and it takes half as much damage again. Holding `Shift` (or `F`) raises the shield while its charge lasts: it stops cannon shots and halves everything else, unless an augment is fitted for that kind of damage - but raise it in the last third of a second before a hit and it is a **perfect block**: it stops anything, costs no charge and staggers whoever fired. A ship left alone slowly **comes to a stop** on the battlefield (out in space it coasts for ever), and the first missile cannon **kicks the ship back** a little when it fires - a better reactor takes the kick out. The ship has one slot for a **maneuver device**, set off by tapping `W` twice (or `B`): an AFTERBURNER (a hard kick along the nose; the only one that also works out in space), a BLINK DRIVE (a short jump ahead, past rocks too), an EMP PULSER (knocks out an enemy close by and kills missiles round the ship), a DECOY (a false ship the enemy aims at), a REPULSOR (throws ships, shots and scrap away) or a CLOAK DEVICE (unseen for a few seconds, until you fire). You start with none; stations sell up to three kinds each, and a better engine recharges them faster. Out of missiles, or losing? Press `X` (or the WARP button) to **warp out**: the drive takes ten seconds to charge with the first engine and a second and a half less with each better one (5.5 seconds with the best) - a ring closes on the ship and a countdown runs - and then the ship is gone from the fight. `X` again calls it off, and an EMP hit stalls the charge. The edge of the battlefield is a wall: there is no flying out. A ship that is destroyed blows up, and the game waits a moment before it says who won; a wreck leaves credits, ore and a few missiles. For now the title screen has a RANDOM BATTLE button: a practice fight against a random ship, which does not touch your save |
| Panels | arrow keys move between buttons (straight across to the next one in the same row or column when there is one), `Enter` or `Space` presses one, `Esc` closes. The focus can rest on greyed-out buttons too, so it always moves in straight lines. In a station `Tab` steps through MARKET, YARD (upgrades for the ship and for the spacesuit), ARMS (guns, missiles for the cannon, shield augments and maneuver devices), CREW and, at the stations that stock any, GEAR. `Tab` anywhere else (in space, in a fight, on a planet) opens the **Ship Control Panel**: the ship from above, its hull, fuel, shield and cannon charge, which weapons are armed (one bay to start with, up to four with GUN BAYS from a shipyard; you can own six) which missile is in the cannon and which maneuver device is fitted; its other tabs are the crew, the ship's systems and the cargo. Everything is clickable too |
| Market | goods are listed by kind (minerals, supplies, fuel, other). Pick SELL or BUY, set how many of each with `+` and `-` (hold to keep counting; ALL takes everything you have), then press the one button that does the whole deal |

On a touch screen:

- **Lander (on the way down):** hold a finger down for the main engine, slide it sideways
  for the side jets.
- **Ship (in space and over a planet's map):** swipe sideways to turn, hold two fingers down to thrust. A small BRAKE button, a MISSILE button (and BOOST, with an
  afterburner fitted). On a ship that has a laser cannon, the laser fires by itself when a rock is lined up.
- **Battles:** the same gestures, with BRAKE, SHIELD and FIRE buttons, and one for the
  maneuver device if one is fitted. Tap the missile's
  name in the bar at the bottom to load the next kind, tap the numbered boxes to change weapon, WARP starts the charge to get out,
  and SHIP opens the Ship Control Panel.
- **Astronaut:** swipe and keep your finger down: sideways to walk (and tunnel), up to fly,
  down to drill. Lift to stop. Touch with a second finger to shoot, toward the side it is on.
- **Everything else:** tap it. Prompts such as LAND or BOARD THE LANDER are buttons.

The whole game is drawn on one grid of game pixels, the same on every screen, with each
game pixel a whole number of real screen pixels. The mouse pointer is drawn on that grid
too. Nothing is spun freely. Your ship has 32 directions, every one a pixel-for-pixel copy of a
hand-drawn frame: five drawn frames cover the first 45 degrees (`art/ship-turning.png`; a second,
smaller set is drawn for the battle screen),
their mirror images cover the next 45, and quarter turns do the rest. Pirate ships are
drawn in eight directions with a small pixel-art turn in between; stations do not turn at all. Normally the grid is at least 320x180. A phone held upright keeps the same big pixels
with a narrower grid instead (at least 180 wide and 300 tall), and every panel has a
narrow layout for it: tabs on their own row, one thing per line, buttons that carry the
prices, a battle bar on two rows.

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
  `planet`, `battle` (the battlefield a fight is fought on), `station`, plus shared `screens`
  (dialogs, star map, the Ship Control Panel) and `pause` (the pause screen, the help and the tips).
- `src/core/synth.ts` — the music engine: a small synthesizer and step sequencer on WebAudio (no sound files). A
  song is plain data: a tempo, a round of chords and a list of tracks, each with a **voice** (oscillators, noise,
  envelopes, filter, pitch bend, waver), a **rule** (a rhythm, chances, and a way of picking notes from the chord;
  its SWING makes every second step fall late, for a shuffled beat that leans back)
  and a **mixer strip** (filter with a slow sweep, drive, bit crusher, tape wow and flutter, chorus, grains, a
  radio, a record, pan and auto-pan, level, and how much goes to the song's echo and reverb). The **radio** makes a track
  sound as an old receiver picks it up: STATIC (a rushing noise that is never even; right up, about as loud as a note of a tune), CRACKLE (pops and clicks),
  WHISTLE (the thin, wandering tone of a set a little off the station), SPEAKER (the narrow sound of a small
  loudspeaker), FADING (the station comes and goes, and the noise swells as it does) and SQUELCH (at 0 the noise
  never stops; turned up it is hushed while the track itself is silent, so a track that plays nothing audible can
  bring static in and out with the arrangement). Static and whistle mark a whole piece as "heard over a radio", so
  they are on one track of a piece at most, and written into two pieces only (LONG WAVE and DEAD SIGNAL; DEEP FIELD has them on its wind, as it was tuned in the studio). The **record** makes a track
  sound as played off worn vinyl. The record turns once in 1.8 seconds (33 and a third turns a minute) and the
  needle moves a groove nearer the middle with every turn, so what lies on the record is met again exactly a turn
  later, and only for a few turns. CRACKLE is how much dust is in the groove (how many ticks, not how loud): each
  speck is heard two or three turns running. POPS is how many scratches there are: each is a dull knock with a
  thump at about 90 Hz under it, heard four to eight turns running, the bigger the more, faint as the needle
  comes to it, loudest in the middle and faint again as it leaves; a scratch that does not point at the middle of
  the record comes a little sooner or later each turn. VOLUME is how loud the crackle and the pops are together,
  HISS is the hiss of the groove, RUMBLE the low rumble of the turntable (both swell and sink a little once a
  turn), and COLOUR gives the track and its record noise the sound of a cheap old player: the top and the bottom
  worn off, loud moments pressed down, left and right drawn together. Every tick keeps its place between left and
  right each time round. The noise goes on while the track is silent (unless the radio's squelch is turned up),
  and like the radio it is on one track of a piece at most: NIGHT WATCH and STARDUST each have a RECORD track that
  plays nothing else. The bit crusher, the grains, the radio and the record run in an audio
  worklet (`prepare`). In the game and the jukebox a strip is built from only the effects its track uses.
- `src/core/sounds.ts`, `src/core/audio.ts` — the sound effects. They are made with the synthesizer the music is
  made with, so that the two sound of a piece: each of the twelve (a shot, a hit, an explosion, the drill, a
  pick-up, a button...) is a track with a voice, a rule and a mixer strip, and all of them are one "song" that is
  never played as a song. A sound is one of its tracks played through once (`strike` in `synth.ts`), in one small
  room, with the music's echo. What a rule leaves to chance (a pitch never quite the same, an explosion of two
  or three bursts) keeps a sound heard many times a minute from being the same each time. The player of the
  sounds is out of the sound output about eight seconds after the last one. The sounds the game had before (one
  oscillator each) are kept: SOUND FX on the pause screen switches between NEW and OLD, and the choice is kept.
- `src/core/songs.ts`, `src/core/songs2.ts`, `src/core/kit.ts` — the twenty-seven songs that come with the game as
  that data, all balanced to about the same loudness, the library of ready-made sounds they are built from
  (`kit.ts`), and the player's own versions (`allSongs`: what the studio saves in the browser takes the place of
  the song of the same name). `songs.ts` has the first sixteen; `songs2.ts` has more for every scene (two each, one for battle, and two more for space), written
  with the whole mixer in mind (every track in a room of its own choosing, and the crusher, tape, grains, chorus,
  auto-pan and radio as part of the sound).
  - Space, orbit and stations: DRIFT, DEEP FIELD, STARLANES, NEBULA, LONG WAVE (a tune coming through radio
    static), SLOW ORBIT (a figure of glass notes that circles the listener once with every chord), and two
    as off an old record, with a swung beat, worn-down sounds and vinyl crackle under them: NIGHT WATCH (electric
    piano chords, a lazy beat, a thin far tune) and STARDUST (a glass figure, a slow half-time beat, a choir off
    a tired tape, bells that answer each other).
  - Battle: RED ALERT (driving), DOGFIGHT (fast, arcade-like), IRON TIDE (a heavy march), LAST STAND (urgent, in
    seven), BROADSIDE (torn bass, crushed lead, other ships calling).
  - A peaceful planet: MEADOW, TIDEPOOLS, DUNE WALK, FIRST LIGHT, CLOUD GARDEN (a thumb piano in five), RIVER
    STONES (mallets that skip like stones, a burbling brook).
  - Dark or unknown ground: THE DEEP, OLD SECRETS, DEAD SIGNAL (a broken transmission on a dead world), ASH FALL
    (a worn tape choir, a low horn, a counter clicking).
  - Immediate danger: HUNTED, RUN!, RED LINE (breath, heartbeat and the suit alarm), TEETH (a lurching beat, a
    growl, shrieks).
- `src/core/tuned.ts`, `tools/take-songs.ts` — the songs are worked on by ear in the studio, and what was changed
  there is kept apart from how they are written: `songs.ts` has the songs as first written (`WRITTEN`), `tuned.ts`
  has whatever the studio changed in each (made by the tool, not by hand), and the game plays the one laid over the
  other (`SONGS`). To make the songs of a studio file (EXPORT ALL) the game's own:
  `npx vite-node tools/take-songs.ts <file>` — it checks that each song comes out exactly as in the file.
- `studio.html`, `src/studio.ts` — **the studio**: a page of its own (built to `dist/studio.html`, published at
  `/studio.html`) for changing the music while it plays. A mixer row for every track (off, solo, volume, level
  meter) with the arrangement beside it (in which parts of the song the track plays); for the chosen track,
  knobs for its SOUND and its EFFECTS, its RULE as a rhythm grid, chances and note-picking settings, said back in
  plain words, and its REVERB: a room of its own (level, size, predelay, decay, damping, low cut, width and first
  echoes, with a picture of the room answering a clap; tracks whose rooms are the same share one, to spare the
  machine: a room is the heaviest thing in a piece, and the work grows with its length, so of a long room only the
  first echoes and the first second and a half of the wash are worked out, and the rest of its dying away is that
  wash heard again and again, each time as much quieter and duller as the room would have become); the song's tempo, echo and chords. SAVE keeps the song in the browser (the game
  and the jukebox on the same site then play that version), EXPORT and IMPORT move songs as files (EXPORT ALL writes every song into one file as it is now, and IMPORT of that file takes them all in), BACK TO
  ORIGINAL throws the changes to the open song away, PAUSE holds the music at the very moment (the next step comes when it was due, and a note that was sounding sounds on from where it had got to; STOP lets it go, and PLAY then begins with the next chord), UNDO and REDO (also Ctrl+Z, Ctrl+Shift+Z) take a change back
  or bring it again while the music plays on from where it is, as if the knob had been turned back by hand, and GAME'S MUSIC throws away every kept version of the
  game's songs at once, so that the studio (and the game and jukebox in that browser) has the music as the game
  plays it now; songs made under a name of one's own stay. A song saved under a new name is added to the jukebox's list.
  PLAY ALL goes through every song in turn, five minutes each, as the jukebox does (a song with changes that are
  not saved is held until they are saved).
- `src/core/music.ts` — the game's side of it. Every screen names a scene and the game plays a piece of that group,
  picked at random and never the one that played there last: the calm scene (title, space, orbit, the landing
  map, stations) takes a space piece, a fight a battle piece, a gentle world a planet piece, a lava, toxic,
  barren or airless world a dark piece, and on any world a danger piece takes over while the explorer is badly
  hurt, nearly out of air or has a giant worm closing in. After a wound or a worm it stays for 20 seconds; when
  it was only the air running low, the world's own music is back the moment there is air again.
  After five minutes of a piece another of its group takes its place (after a few seconds of quiet, so that the
  machine never has two pieces to work out for long). The calm piece waits while another scene plays and goes on
  from where it was, so a short fight does not start it again; a piece that is waiting or stopped is taken out of
  the sound output and costs the machine nothing, and the effects worklet does nothing for a track that is
  silent. The music is driven by the game's frames and, when the page gets none (a tab in the background), by a
  timer in a worker, so it plays on. A page that is not looked at schedules its notes a second and a half ahead
  (`patience` in `synth.ts`: more only where the browser turns out to keep the page waiting longer), because notes
  that wait their turn cost the sound thread, and three seconds of a busy piece cost half as much again as the piece. There is no choosing a piece
  in the game (the jukebox and the studio are for listening); MUSIC on the pause screen turns it on and off.
  **Every change is heard at once.** A mixer knob moves a part of the sound that is always there, but a note is made
  all at once when its step comes, so a change to a track's sound or rule, or to a chord, would be heard only in
  the notes made after it (and a held chord can last many seconds). The player therefore keeps, for every note, a
  record of how it was arrived at (which hit of the rhythm, which note of the chord, what the dice said) and not of
  what came out; on a change the notes of the track that are sounding are made again in the middle from what the
  sound, the rule and the chord say now (the same notes: the dice are not thrown again), a dozen times a second at
  most while a knob turns, and the steps already scheduled are scheduled again. Where the rule has become another
  kind of rule, or a track was only just switched into the part, its part of the chord is played again as far as
  it would still be sounding. A change of tempo takes back everything that has not begun.
- `jukebox.html`, `src/jukebox.ts` — **the jukebox**: a page of its own (built to `dist/jukebox.html`, one file,
  and published beside the game at `/jukebox.html`) that plays any of the pieces and keeps playing while
  its tab or window is in the background (its clock is a worker, and notes are scheduled a second and a half ahead, or as far as the page is kept waiting).
  PLAY ALL gives each piece five minutes, fades it out, goes on to the next, and starts again after the last
  (`?slot=60` in the address changes the five minutes to that many seconds).
- The words are set in MICRO, a 3x5 pixel font with square corners (53 letters to a line in the narrow view); the
  older 5x7 font is kept for the big letters of the title.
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
| Flyer | open sky, where there is air | glides above the ground and the sea and never goes under either; hostile ones swoop. One look of flyer is a diver: over a sea it plunges in, paddles about slowly under water and comes back up |
| Spitter | surface, where plants grow | rooted to the spot; lobs acid at you in an arc |
| Climber | caves | clings to walls and ceilings and walks round corners |
| Dropper | cave ceilings | hangs on a thread and drops on whatever walks beneath, then reels itself back up |
| Burrower | surface and caves | digs its own tunnels through soil and soft rock |
| Ore eater | caves | chews through mineral veins; zap it to get its last meal back |
| Fire drake | hot or volcanic worlds | breathes a jet of fire at anything close |
| Swimmer | seas and lakes | stays in the water; territorial ones bite swimmers |
| Lavaling | lava pools | lurks with just its top showing, then leaps out at you and jumps home |

Each species is peaceful, territorial or hostile; hostile ones have yellow eyes.

**Giant worms** live in the ground of some harsh worlds (desert, barren, ice and lava ones; never in the home system;
the INFO panel says so when you have landed on one). A worm swims through soil and rock, feels footsteps and drilling
from a long way off and comes for whoever is making them: the ground shakes as it closes in. It is slower than someone
running, cannot feel anyone who is off the ground, and keeps clear of the lander; but it lunges the last stretch, and
whoever its mouth closes on is swallowed whole. Zapping it enough makes it sink away for a while.

**Alien city remains** are rare (less so on worlds known for their ruins). Over a planet's map the ship's scanner says
which way old walls lie when they are within a few cells, and marks the spot when it is close. Some stand on the
surface: a row of broken buildings with stairs of fallen blocks inside. Others lie under the ground: two levels of
halls at the bottom of a stairway that comes up by two old pillars. Relics lie about in them, and each has one sealed
VAULT. Cutting it open gives either a hoard of relics or a piece of old technology no station sells: the ELDER LANCE
and the SPARK SWARM (weapons), the PHASE SHIFTER (a maneuver device: for two seconds every shot goes straight through
you) or the ELDER WARD (a shield augment that stops lasers, fire, EMP and ion).

What looks like a relic in a ruin's wall is not always one. About one in three is a true **relic** (sell it, or
have it studied for a free upgrade). The others, each fixed to its square so the same one is the same thing every
time: a **LIGHT STONE** (the helmet lamp reaches a square further for good; a lamp takes two), a **POWER CELL**
(fills the ship's tank and the lander's), a **TEACHING STONE** (the explorer goes up a level), a **SURVEY CACHE**
(two ultralights and a sonic sensor), a **MAP STONE** (the ore, water, lava and old walls for thirty squares round
show through the dark) and, rarely, **THE SLEEPER**: someone still breathing in a pod, who knows a great deal of
science and joins the crew (with a full crew the pod is empty and its fittings sell).

**The dark underground.** Four squares below the surface the daylight is gone. The ground above fades to dark
grey, the weather and the animals up there can no longer be seen, and the helmet lamp is all there is: the
cheapest suit lights two squares each way, and every better suit a little more (3, 4, then 5.5). Ground the lamp
has passed over stays on the screen as a dim memory of rock and ore, without anything that moves in it; ground
never seen is black. Lava does not glow through it. The memory lasts until the lander leaves. More than five
squares down, the HUD no longer names the weather and a storm that starts is not announced.

**Gear** is sold on a station's GEAR tab (the first station has ultralights and air canisters; each other station
stocks about half of the kinds) and carried nine of a kind at most. `G` on a planet (or the GEAR button, which
shows only while something is carried) opens it. An **ULTRALIGHT** is a flare: for seven seconds it lights most
of the screen, and what it shows is remembered. A **SONIC SENSOR** is planted on the surface and sounds the
ground forty squares wide and a hundred deep, once: a panel shows the column with its ore, water, lava and old
walls, the count of each, and those squares then show through the dark when you dig down to them. The mast stays
(`E` beside it reads it again) and the planet remembers it. An **AIR CANISTER** fills the suit once.

**Engines.** A better ENGINE part gives more thrust, speed and jump range, and a shorter wait to warp out of a
fight. An engineer posted at ENGINES adds to it: 4% more thrust per skill level, in space and in a fight, and the
lander's engines take 8% longer per level to overheat.

## What is in, and what is not

Playable now: seeded 40-system galaxy; star systems with orbiting planets, an asteroid belt,
a station, wrecks and pirates; momentum flight; asteroid mining; station market with
per-station prices, shipyard (the station's SHIP tab) with 12 upgradeable parts (everything starts out poor: a slow drill, no zapper at all (and the first one is weak and short-ranged), a weak jetpack good for a one-second hop, a suit for mild weather with half a minute of oxygen, a small fuel tank and a 30-slot cargo bay; with an ancient blueprint the next upgrade is free, and each button says what it would have cost, as `FREE (250)`), crew for hire (the station's CREW tab: pointing at a skill on a crew card, or touching it, says underneath what the skill is good for, there and on the Ship Control Panel; YOUR CREW shows the crew you have, where anyone but the captain can be let go, asked twice, to make room); real-time fights on a battlefield of their own with a hold-to-raise shield, a missile cannon
that takes five kinds of bought ammunition (missiles, homing missiles, scrap bombs, cluster
bombs, torpedoes), nine guns (cannon, scatter gun, fire cannon, mines, laser cannon, ion
blaster, EMP cannon, railgun, arc caster) sold further and further from home, and shield
augments; six landable planet types
with their own air, gravity, weather, ore mix, wildlife and ruins; a world map per planet
where you steer the ship to a landing site (forest, island, mountain peak, ice cap, dunes,
crater...) that changes the soil, rock, ice, water, plants and ore you find there; digging,
backpack, oxygen (on a world with good air too, for as long as your head is under water; at the last quarter of it the O2 label blinks, an alarm beeps faster as it runs down and a message says where to go), lava, swimming; weather that comes and goes (plain rain and thunder only get you wet; acid, poison and fire rain, ash, blizzards, sandstorms and meteors hurt. What falls from the sky is kept off by anything solid overhead - a cave, an overhang, a habitat - and falls straight into a pit that is open to the sky; a sandstorm blows along the ground, so any hole is cover from it); ground temperature that the suit only tolerates
within a range (rock shelters you from surface heat and cold, lava and the core are hot);
volcanic worlds with smoking vents that erupt and throw lava bombs; 7 colony buildings with power, air, water, food and crew jobs; relics that
turn into free upgrades, and six other things a ruin can hold; a dark underground lit by the suit's lamp; gear (flares, ground sensors, air) sold at some stations; objectives; autosave.

Simplified on purpose: one galaxy (not several); no boarding parties; weather is calm/storm cycles; crew have skills and levels but
no traits, relationships or dialogue; one faction of pirates.

Not started: factions and quests, crafting and research trees, underground colony
automation beyond the mining rig, multiplayer.

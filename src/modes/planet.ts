// Mode C: side-view planet surface. One of the crew flies the lander down and sets it on the ground, then
// steps out to walk, jetpack, dig for minerals, meet the locals, and build + run a colony. The cross-section shows the base above and the tunnels below.
import { g, canvas, mk, ui as gui, view, rect, wrap, text, textW, panel, button, bar, draw, drawRot, outline, hover, clicked, narrow, PAL, LH } from '../core/gfx';
import { down, pressed, setTouchBtns, touch, gest } from '../core/input';
import { sfx } from '../core/audio';
import { RNG, hash2 } from '../core/rng';
import { game, Mode, push, removeMode, toast, save, progress } from '../game';
import { PlanetDef, genTerrain, planetPos, tempAt, STORM_TEMP, T, TW, TH, TILE, TILE_INFO, SEA_ROW, isSolid } from '../gen';
import { Bag, RES, RES_IDS, ResId, STRUCTS, STRUCT_IDS, StructId, OBJECTIVES, MAX_PART, PARTS, PartId, GEAR, GEAR_IDS, GearId } from '../data';
import { addCargo, postSkill, bagText, bagTotal, cargoCap, cargoUsed, o2Cap, packCap, planetSave, suitRange, jetBurn, jetLift, jetCharge, drillSpeed, zapper, hasZapper, Struct, explorerOf, giveXp, LostPack, lampRange, gearOf } from '../state';
import { pauseButton, pauseMode } from './pause';
import { colonyCatchUp, colonyInfo, colonyStep, colonists } from '../colony';
import { astronaut, BIOMES, AIRLESS, hills, landerSprite, LANDER_W, LANDER_H, LANDER_JETS, suitColor, structSprite, tileSet, chip, treeSprite, creatureSprite, faunaOf } from '../art';
import { dialog, crewRow, shipScreen } from './screens';
import { SKILL_SHORT } from '../data';
import { portrait } from '../art';
import { relicEvent, vaultEvent, ruinFind, ruinKind } from '../events';
import { makeWorms } from './worm';
import { placeShipNear, orbitBody } from './space';
import { makeWildlife } from './wildlife';
import { ALIENS } from '../aliens';

const PW = 6, PH = 8;
/** How far out of line (pixels) the astronaut can be and still be eased into a tunnel or round a corner, and how fast. */
const SLIP = 6, SLIP_SPEED = 90;
/** How high a jump carries her, in pixels: enough to get up one 8-pixel square with room to spare, and not two -
 * which is why she is eased UP into an opening from a little less far (SLIP_UP) than sideways or down: 10.5 + 5 stays under 16. */
const JUMP_H = 10.5, SLIP_UP = 5;
/** Seconds the red damage tint takes to fade in and out again. */
const FLASH = 0.35;
/** How close (pixels) the astronaut must stand to a creature to log it. */
const LOG_RANGE = 26;
/** Touch: how far (screen points of finger travel) a swipe must go to count, and how far its start point lets the finger get ahead. */
const SWIPE_MIN_PT = 9, SWIPE_REACH_PT = 28;
interface Part { x: number; y: number; vx: number; vy: number; t: number; c: string }
interface Wx { x: number; y: number; vx: number; vy: number; s: number; ph: number }
/**
 * How each kind of weather looks: particle count, wind (px/s), fall speed, side-to-side sway, shape, colours, and the
 * haze it throws over the sky. `hurt` is how hard it is on anyone out in it (0: only wet) and `blown` marks the storms
 * that come sideways with the wind instead of falling: a hole in the ground is cover from those, but what falls is
 * only kept off by something solid overhead.
 */
const WEATHER: Record<string, { n: number; vx: [number, number]; vy: [number, number]; sway: number; shape: 'flake' | 'drop' | 'grain' | 'meteor'; col: string[]; haze: string; hurt: number; blown?: boolean }> = {
  BLIZZARD: { n: 200, vx: [-150, -40], vy: [35, 120], sway: 26, shape: 'flake', col: ['#f4f4f4', '#f4f4f4', '#c6e6f2', '#94b0c2'], haze: 'rgba(198,230,242,0.26)', hurt: 1 },
  RAIN: { n: 110, vx: [-30, -8], vy: [190, 290], sway: 0, shape: 'drop', col: ['#f4f4f4', '#94b0c2', '#73eff7'], haze: 'rgba(86,108,134,0.22)', hurt: 0 },
  THUNDER: { n: 150, vx: [-60, -20], vy: [220, 320], sway: 0, shape: 'drop', col: ['#f4f4f4', '#94b0c2'], haze: 'rgba(41,54,111,0.4)', hurt: 0 },
  'ACID RAIN': { n: 110, vx: [-25, -5], vy: [170, 260], sway: 0, shape: 'drop', col: ['#a7f070', '#f4f4f4'], haze: 'rgba(56,183,100,0.2)', hurt: 1 },
  'POISON RAIN': { n: 100, vx: [-20, -4], vy: [150, 230], sway: 0, shape: 'drop', col: ['#ff77a8', '#b13e53', '#5d275d'], haze: 'rgba(93,39,93,0.28)', hurt: 1.2 },
  'FIRE RAIN': { n: 80, vx: [-45, -15], vy: [130, 220], sway: 0, shape: 'drop', col: ['#ffcd75', '#ef7d57', '#ef7d57', '#b13e53'], haze: 'rgba(177,62,83,0.24)', hurt: 1.6 },
  SANDSTORM: { n: 220, vx: [150, 320], vy: [-12, 34], sway: 14, shape: 'grain', col: ['#fff1c8', '#f4d9a0', '#8b5a3c'], haze: 'rgba(194,139,90,0.42)', hurt: 1, blown: true },
  ASHFALL: { n: 120, vx: [-14, 14], vy: [16, 46], sway: 16, shape: 'flake', col: ['#94b0c2', '#f4f4f4', '#566c86'], haze: 'rgba(51,60,87,0.35)', hurt: 1 },
  METEORS: { n: 5, vx: [-230, -140], vy: [250, 360], sway: 0, shape: 'meteor', col: ['#ef7d57'], haze: 'rgba(0,0,0,0)', hurt: 1 },
};

/** `drop`: the lander has just been let go above the ground and has to be flown down (otherwise it already stands there). */
export function planetMode(def: PlanetDef, drop = false): Mode {
  const st = game.st, ps = planetSave(st, def.id);
  const { tiles, surface, vents, indoor } = genTerrain(def);
  for (const k in ps.tiles) tiles[+k] = ps.tiles[k]; // layer the player's changes over the generated world
  colonyCatchUp(st, def, ps);
  const tset = tileSet(def.type), biome = BIOMES[def.type as keyof typeof BIOMES];
  const breathable = def.atmo === 'breathable';
  const waterCol = def.type === 'toxic' ? '#5aa83c' : def.type === 'ice' ? '#41a6f6' : '#3b5dc9';
  // the crew member who came down in the lander: it is them you walk about as
  const who = explorerOf(st), suit = suitColor(who);
  st.explorer = who.id;
  /** the first row down a column that is not open air */
  const topRow = (tx: number) => { let r = 0; while (r < TH - 1 && (tiles[r * TW + tx] === T.AIR || tiles[r * TW + tx] === T.PLANT)) r++; return r; };
  /** is there something solid over this square, all the way up? (a pit that is open to the sky is no shelter from what falls) */
  const roofed = (tx: number, ty: number) => { for (let r = ty - 1; r >= 0; r--) if (isSolid(tiles[r * TW + tx])) return true; return false; };
  const wxStyle = WEATHER[def.weather] as (typeof WEATHER)[string] | undefined, wxHurt = wxStyle ? wxStyle.hurt : 1;
  // where the lander stands: the left one of the two columns of ground under it, and the row of that ground
  let shipTx = Math.max(2, Math.min(TW - 4, Math.round(st.landX ?? TW / 2))), shipGY = topRow(shipTx);
  const skyGY = surface[TW / 2]; // (the sky and the far hills hang from the height of the middle of the map)
  // Row where "underground" starts in each column. By the sea that is sea level; inland it is
  // the lowest ground within a few steps, so a tunnel through a bump shows sky and then goes
  // dark as it runs deeper into a hill.
  const darkRow = new Int16Array(TW);
  for (let x = 0; x < TW; x++) {
    let low = 0;
    for (let k = Math.max(0, x - 8); k <= Math.min(TW - 1, x + 8); k++) low = Math.max(low, surface[k]);
    darkRow[x] = def.site?.sea ? SEA_ROW : low;
  }
  const grav = 320 * def.gravity;
  const pl = { x: shipTx * 8 + 5, y: shipGY * 8 - PH, vx: 0, vy: 0, face: 1, ground: false, hp: 100, o2: o2Cap(st), jet: 100, walk: 0, hurt: 0, zapCd: 0 };
  let pack: Bag = {};
  const safeSpot = { x: pl.x + 3, y: pl.y + PH }; // the last place she stood on solid ground (where a pack lost to lava ends up)
  let digKey = -1, digT = 0, digNeed = 1;
  let packFullShown = false;
  let zapsFired = 0;
  let groundT = 0; // how long she has had her feet on the ground
  let wantUse = false; // the on-screen prompt button was pressed
  let airLow = false, beepT = 0, dangerT = 0; // the air warning; and seconds the music of danger still has to run
  let openBase = false; // open the base panel on the next frame (so the key that asked for it does not also press a button in it)
  let jumpBuf = 0; // a jump pressed a moment before landing still counts
  let lastHp = 100, flashT = 9; // damage flash: time since the red tint last started
  let infoTab = 0;
  let slipUp = false; // she is being eased up into an opening beside her (so the easing carries on once a jump's speed is spent)
  const camSeen = { x: 0, y: 0 }; // where the camera was when last drawn (to read finger positions) // the "backpack full" notice shows once each time it fills up
  let ui: 'none' | 'build' | 'colony' | 'info' | 'gear' | 'scan' = 'none', buildSel = 0;
  // ---- the dark underground. Four squares down the daylight is gone: only what the suit's lamp reaches is seen as
  // it is. What has been seen before (in the lamp, or from up on the surface) stays as a grey memory with nothing
  // moving in it, and the rest is fog. `seen`: 1 = has been seen; 2 = sounded by a sonic sensor (its ore shows).
  const seen = new Uint8Array(TW * TH);
  let dark = 0, flare = 0; // how far the dark has closed in (0..1); seconds an ultralight still burns
  let snap: HTMLCanvasElement | null = null; // the ground as drawn this frame, before anything that moves
  let scanAt = -1, pingT = 9; // the sensor whose reading is open; seconds since one was planted (its ping runs down the screen first)
  let banner = 6, stormOn = false, stormT = 40 + Math.random() * 40, saveT = 0, time = 0;
  let parts: Part[] = [], zaps: { x: number; y: number; vx: number; t: number; dmg: number }[] = [];
  // temperature the astronaut feels right now, and how much of it comes from lava close by
  let temp = def.tempC, lavaHeat = 0, heatScanT = 0;
  // volcano state: time until the next eruption, how long the current one has left
  let eruptT = 20 + Math.random() * 30, erupting = 0, rumbled = false, ventX = vents[0] ?? 0, bombT = 0;
  let bombs: { x: number; y: number; vx: number; vy: number }[] = [], smoke: Part[] = [];
  const wx: Wx[] = [], wxCam = { x: 0, y: 0 };
  let wxRamp = 0, wxTime = 0, flash = 0;
  game.dbg.astro = () => ({ jet: pl.jet, o2: pl.o2, ground: pl.ground, pack, temp, hp: pl.hp, erupting, bombs: bombs.length, vents, x: pl.x, y: pl.y });
  game.dbg.hurt = (n: number) => { pl.hp -= n; };
  game.dbg.air = (n: number) => { pl.o2 = n; };
  game.dbg.flash = () => flashT;
  game.dbg.erupt = () => { eruptT = 4.5; };
  game.dbg.zapCount = () => zapsFired;
  game.dbg.storm = () => { stormOn = true; stormT = 30; };
  game.dbg.find = (kind: Parameters<typeof ruinFind>[0]) => push(dialog(ruinFind(kind, who, () => {}, def.seed))); // (play-tests: what a ruin can hold)
  game.dbg.dark = () => ({ dark, flare, seen: seen.reduce((n, v) => n + (v ? 1 : 0), 0) });
  game.dbg.parts = () => parts;
  game.dbg.warpPx = (x: number, y: number) => { pl.x = x; pl.y = y; pl.vx = pl.vy = 0; pl.hp = 100; };
  game.dbg.warp = (tx: number) => { pl.x = tx * 8; pl.y = surface[tx] * 8 - 40; pl.vy = 0; };
  const floats: { x: number; y: number; msg: string; c: string; t: number }[] = [];

  const tileAt = (tx: number, ty: number): number => (tx < 0 || tx >= TW || ty >= TH ? T.BEDROCK : ty < 0 ? T.AIR : tiles[ty * TW + tx]);
  const setTile = (tx: number, ty: number, t: number) => { tiles[ty * TW + tx] = t; ps.tiles[ty * TW + tx] = t; };
  const solidPx = (x: number, y: number) => isSolid(tileAt(Math.floor(x / 8), Math.floor(y / 8)));
  // the box covers [x, x+w) x [y, y+h); sample just inside its far edges
  const E = 0.01;
  const boxHits = (x: number, y: number, w = PW, h = PH) => solidPx(x, y) || solidPx(x + w - E, y) || solidPx(x, y + h - E) || solidPx(x + w - E, y + h - E);
  const packN = () => bagTotal(pack);
  const nearShip = () => Math.abs(pl.x + 3 - (shipTx * 8 + 8)) < 20 && Math.abs(pl.y + PH - shipGY * 8) < 22;
  const inStruct = (types: StructId[]) => ps.structs.find((s) => types.includes(s.type) && pl.x + PW > s.x * 8 && pl.x < s.x * 8 + 24 && pl.y + PH > (s.y - 1) * 8 && pl.y < (s.y + 1) * 8);
  const atStruct = () => inStruct(STRUCT_IDS);
  /** how many squares her feet are below the surface (0 standing on it) */
  const depthNow = () => Math.floor((pl.y + PH) / 8) - surface[Math.max(0, Math.min(TW - 1, Math.floor((pl.x + 3) / 8)))];
  // a sonic sensor sounds the ground under it, twenty squares to either side and a hundred down
  const SCAN_W = 20, SCAN_D = 100, FLARE = 7;
  const sounded = (x: number) => {
    for (let tx = Math.max(0, x - SCAN_W); tx <= Math.min(TW - 1, x + SCAN_W); tx++)
      for (let ty = Math.max(0, surface[tx] - 1); ty < Math.min(TH, surface[x] + SCAN_D); ty++) seen[ty * TW + tx] = 2;
  };
  for (const x of ps.scans ?? []) sounded(x);
  const sensorHere = () => (ps.scans ?? []).find((x) => Math.abs(x * 8 + 4 - (pl.x + 3)) < 10 && Math.abs(depthNow()) <= 1);
  const gearHeld = () => GEAR_IDS.filter((id) => gearOf(st, id) > 0);
  /** use one of a kind of gear, here and now */
  function useGear(id: GearId) {
    if (gearOf(st, id) <= 0) return;
    const spend = () => { st.gear![id] = gearOf(st, id) - 1; ui = 'none'; };
    if (id === 'ultralight') {
      if (dark < 0.5) return toast('THERE IS LIGHT ENOUGH HERE', PAL.s, 3);
      flare = FLARE; spend(); sfx('zap');
    } else if (id === 'air') {
      if (pl.o2 >= o2Cap(st) - 0.5) return toast('THE SUIT IS FULL OF AIR ALREADY', PAL.s, 3);
      pl.o2 = o2Cap(st); spend(); sfx('good'); toast('THE SUIT IS FULL OF AIR AGAIN', PAL.l);
    } else {
      const x = Math.max(0, Math.min(TW - 1, Math.floor((pl.x + 3) / 8)));
      if (!pl.ground || Math.abs(depthNow()) > 1) return toast('PLANT IT ON THE GROUND, UP ON THE SURFACE', PAL.y, 3);
      if ((ps.scans ?? []).some((q) => Math.abs(q - x) < 4)) return toast('THERE IS A SENSOR HERE ALREADY', PAL.s, 3);
      (ps.scans ??= []).push(x); sounded(x); spend(); scanAt = x; pingT = 0; sfx('jump');
    }
  }
  const protectedTile = (tx: number, ty: number) =>
    (ty === shipGY && tx >= shipTx - 1 && tx <= shipTx + 2) || ps.structs.some((s) => ty === s.y + 1 && tx >= s.x && tx <= s.x + 2);
  const puff = (x: number, y: number, n: number, c: string, sp = 30) => {
    for (let i = 0; i < n; i++) parts.push({ x, y, vx: (Math.random() - 0.5) * sp, vy: -Math.random() * sp, t: 0.3 + Math.random() * 0.3, c });
  };
  const say = (msg: string, c: string = PAL.w) => floats.push({ x: pl.x + 3, y: pl.y - 6, msg, c, t: 1.1 });
  const toPack = (res: ResId, n = 1): boolean => {
    if (packN() + n > packCap(st)) {
      if (!packFullShown) { packFullShown = true; toast('BACKPACK FULL - UNLOAD AT YOUR SHIP OR A HABITAT', PAL.y); }
      return false;
    }
    pack[res] = (pack[res] ?? 0) + n;
    say('+' + RES[res].name, RES[res].color);
    sfx('pick');
    return true;
  };

  // ---- wildlife: see wildlife.ts for how each kind of alien behaves
  const wild = makeWildlife({
    def, surface, get shipTx() { return shipTx; }, grav, tileAt, setTile, pl, say, puff,
    safe: () => !!ld || outT > 0 || nearShip() || !!inStruct(['habitat']), // (nothing gets at her inside the lander)
    noDig: (tx, ty) => protectedTile(tx, ty) || Math.abs(tx - shipTx) < 8 || ps.structs.some((s) => tx >= s.x - 1 && tx <= s.x + 3 && ty >= s.y - 2 && ty <= s.y + 2),
  });
  // ---- giant worms (some harsh worlds): see worm.ts
  const worms = makeWorms({
    def, surface, get shipTx() { return shipTx; }, tileAt, pl, puff,
    safe: () => nearShip() || !!inStruct(['habitat']),
    warn: () => toast('THE GROUND SHAKES. SOMETHING BIG IS COMING: RUN!', PAL.r, 12),
    swallow: () => { toast('SWALLOWED WHOLE BY A GIANT WORM!', PAL.r); rescue(); },
  });
  game.dbg.worms = worms;
  const crits = wild.crits;
  game.dbg.wild = wild;
  game.dbg.tileAt = tileAt;
  game.dbg.setTile = setTile;
  game.dbg.zap = (x: number, y: number) => { zaps.push({ x, y, vx: 0, t: 0.1, dmg: 1 }); };
  game.dbg.surface = surface;
  const petTarget = () => crits.find((c) => c.hp > 0 && c.lf.temper === 'peaceful' && Math.hypot(c.x + c.w / 2 - pl.x - 3, c.y + c.h / 2 - pl.y - 4) < 14);

  function deposit() {
    if (!packN()) return;
    let left = 0;
    for (const r of RES_IDS) {
      const n = pack[r] ?? 0;
      if (!n) continue;
      let got = addCargo(st, r, n);
      if (got < n && ps.structs.length) { ps.store[r] = (ps.store[r] ?? 0) + (n - got); got = n; } // overflow goes to the colony
      pack[r] = n - got;
      left += n - got;
    }
    if (left) toast('SHIP CARGO IS FULL!', PAL.y, 20);
    else { say('UNLOADED', PAL.l); sfx('good'); }
    progress();
  }

  /** Climb aboard: the lander sits ready, and has to be flown up through the sky (see landingStep). */
  function liftOff() {
    deposit();
    ui = 'none';
    if (tank() <= 0) return askTow();
    ld = { x: shipTx * 8, y: shipGY * 8 - LANDER_H, vx: 0, vy: 0, heat: 0, hot: false, tilt: 0, burn: false, side: 0, hops: 0, up: true, sat: true };
    sfx('ui');
  }
  /** The tank is empty: the lander cannot fly. A tow brings it and its pilot back up to the ship, for a price. */
  function askTow() {
    const cost = Math.min(TOW, Math.floor(st.credits));
    push(dialog({
      title: 'OUT OF FUEL',
      text: `The lander's tank is empty: it cannot fly. A tow ship can bring it and ${who.name} back up to orbit${cost >= TOW ? ` for ${TOW} credits.` : cost > 0 ? `. It costs ${TOW} credits: they will take the ${cost} you have.` : '. You have no credits: this once they do it for nothing.'}`,
      choices: [
        { label: cost ? `Call the tow (${cost} credits)` : 'Call the tow', go: () => { st.credits = Math.max(0, st.credits - cost); toast(cost ? `TOWED BACK TO ORBIT: -${cost} CREDITS` : 'TOWED BACK TO ORBIT', PAL.o); st.landerFuel = 100; launch(); return null; } },
        { label: 'Not yet', cancel: true, go: () => null },
      ],
    }));
  }
  /** Step back out of a lander that has not left the ground. */
  function stepOut() {
    ld = null;
    outT = 0.8; outFrom = shipTx * 8 + 5;
    pl.x = outFrom; pl.y = shipGY * 8 - PH; pl.vx = pl.vy = 0; pl.ground = true;
    sfx('hop');
  }
  function launch() {
    ld = null;
    deposit();
    ps.lastT = st.time;
    st.landed = null; st.explorer = undefined; st.landX = undefined;
    // back up to orbit round the planet
    const pi = game.sys.planets.findIndex((q) => def.id.startsWith(q.id + '@') || def.id === q.id);
    if (pi >= 0) orbitBody('planet', pi);
    else { const p = planetPos(def, st.time); placeShipNear(p.x, p.y, def.radius + 34); }
    sfx('jump');
    removeMode(self);
    save();
  }

  /** Where something let go at (x, y) comes to rest: on the first solid ground below. Nothing comes to rest in lava. */
  const settle = (x: number, y: number) => {
    const tx = Math.max(0, Math.min(TW - 1, Math.floor(x / 8)));
    let ty = Math.max(0, Math.min(TH - 2, Math.floor(y / 8)));
    while (ty > 0 && isSolid(tileAt(tx, ty))) ty--;
    while (ty < TH - 2 && !isSolid(tileAt(tx, ty + 1))) ty++;
    return tileAt(tx, ty) === T.LAVA ? null : { x: tx * 8 + 4, y: (ty + 1) * 8 };
  };
  /** The backpack is left lying where its owner fell, and stays there (it is saved with this place) until it is fetched. */
  function dropPack(): boolean {
    if (!packN()) return false;
    const at = settle(pl.x + 3, pl.y + PH - 1) ?? settle(safeSpot.x, safeSpot.y - 1) ?? { x: safeSpot.x, y: safeSpot.y };
    const lost = (ps.lost ??= []), heap = lost.find((l) => Math.abs(l.x - at.x) < 8 && Math.abs(l.y - at.y) < 8);
    if (heap) for (const r of RES_IDS) { if (pack[r]) heap.bag[r] = (heap.bag[r] ?? 0) + pack[r]!; }
    else lost.push({ x: at.x, y: at.y, bag: pack });
    pack = {};
    return true;
  }
  /** Walking over a lost backpack: everything in it that fits goes back on her back. */
  function takeBack(l: LostPack) {
    let room = packCap(st) - packN(), got = 0;
    for (const r of RES_IDS) {
      const n = Math.min(l.bag[r] ?? 0, room);
      if (n <= 0) continue;
      pack[r] = (pack[r] ?? 0) + n; l.bag[r] = l.bag[r]! - n; room -= n; got += n;
    }
    if (bagTotal(l.bag) <= 0) { toast('YOU HAVE YOUR BACKPACK BACK!', PAL.l); sfx('good'); }
    else if (got) { toast('THAT IS ALL YOU CAN CARRY: THE REST WAITS HERE', PAL.y); sfx('pick'); }
    else toast('NO ROOM FOR WHAT IS IN THE LOST BACKPACK: UNLOAD FIRST', PAL.y, 8);
  }
  /** the lost backpack, standing on the ground at (x, y) on the screen */
  const drawPack = (x: number, y: number) => {
    rect(x - 1, y - 8, 3, 1, PAL.k); // the strap
    rect(x - 3, y - 7, 7, 7, PAL.k);
    rect(x - 2, y - 6, 5, 5, PAL.o); rect(x - 2, y - 6, 5, 2, PAL.y); rect(x, y - 4, 1, 1, PAL.k);
  };
  game.dbg.lost = () => ps.lost ?? [];
  game.dbg.rescue = () => rescue();

  function rescue() {
    const left = dropPack();
    pl.x = outX(); pl.y = shipGY * 8 - PH; pl.vx = pl.vy = 0; pl.hp = lastHp = 100; pl.o2 = o2Cap(st); pl.jet = 100;
    st.credits = Math.max(0, st.credits - 20);
    sfx('bad');
    toast(left ? 'RESCUED! -20 CREDITS. YOUR BACKPACK LIES WHERE YOU FELL' : 'RESCUED! -20 CREDITS', PAL.o);
    save();
  }

  // ---- building
  const have = (res: ResId) => Math.floor(st.cargo[res] ?? 0) + Math.floor(ps.store[res] ?? 0);
  const canAfford = (cost: Bag) => Object.keys(cost).every((k) => have(k as ResId) >= cost[k as ResId]!);
  const ghost = () => ({ gx: Math.floor((pl.x + 3) / 8) - 1, gy: Math.floor((pl.y + PH - 1) / 8) });
  // Buildings level their own plot: the 3x2 footprint is dug out and the floor filled in,
  // so they work on bumpy ground and as carved-out rooms underground.
  function canPlace(gx: number, gy: number): boolean {
    if (gx < 1 || gx + 2 > TW - 2 || gy < 2 || gy + 1 > TH - 2) return false;
    for (let dx = 0; dx < 3; dx++) {
      for (let dy = 0; dy < 2; dy++) {
        const t = tileAt(gx + dx, gy - dy);
        if (t === T.BEDROCK || t === T.LAVA || t === T.WATER || t === T.RUIN || t === T.RELIC || t === T.VAULT || protectedTile(gx + dx, gy - dy)) return false;
      }
      if (tileAt(gx + dx, gy + 1) === T.LAVA) return false;
    }
    if (ps.structs.some((s) => Math.abs(s.x - gx) < 3 && Math.abs(s.y - gy) < 2)) return false;
    if (Math.abs(gy - (shipGY - 1)) < 4 && gx + 2 >= shipTx - 2 && gx <= shipTx + 3) return false;
    return true;
  }
  function build(type: StructId) {
    const { gx, gy } = ghost(), cost = STRUCTS[type].cost;
    if (!canAfford(cost)) return toast('NOT ENOUGH MATERIALS: ' + bagText(cost), PAL.y);
    if (!canPlace(gx, gy)) return toast('CANNOT BUILD HERE - WALK A FEW STEPS AWAY', PAL.y);
    for (const k in cost) {
      let n = cost[k as ResId]!;
      const fromShip = Math.min(n, Math.floor(st.cargo[k as ResId] ?? 0));
      st.cargo[k as ResId] = (st.cargo[k as ResId] ?? 0) - fromShip;
      n -= fromShip;
      if (n) ps.store[k as ResId] = (ps.store[k as ResId] ?? 0) - n;
    }
    for (let dx = 0; dx < 3; dx++) {
      for (let dy = 0; dy < 3; dy++) if (tileAt(gx + dx, gy - dy) !== T.AIR && (dy < 2 || tileAt(gx + dx, gy - dy) === T.PLANT)) setTile(gx + dx, gy - dy, T.AIR);
      if (!isSolid(tileAt(gx + dx, gy + 1))) setTile(gx + dx, gy + 1, T.SOIL);
    }
    ps.structs.push({ id: ps.nextId++, type, x: gx, y: gy });
    puff(gx * 8 + 12, gy * 8, 14, PAL.s, 50);
    sfx('good');
    toast(STRUCTS[type].name + ' BUILT!', PAL.l);
    ui = 'none';
    progress();
    save();
  }

  function dig(tx: number, ty: number, dt: number): boolean {
    const t = tileAt(tx, ty), info = TILE_INFO[t];
    if (!info || !isSolid(t)) return false;
    if (t === T.BEDROCK) return false;
    if (protectedTile(tx, ty)) { toast('CANNOT DIG UNDER YOUR SHIP OR BUILDINGS', PAL.s, 6); return false; }
    if (info.minDrill > st.ship.parts.drill) { toast('TOO HARD! UPGRADE YOUR DRILL AT A SHIPYARD', PAL.y, 6); return false; }
    const key = ty * TW + tx;
    if (key !== digKey) { digKey = key; digT = 0; }
    digNeed = info.hard / drillSpeed(st) / (1 + 0.1 * who.skills.miner); // (the explorer's own mining skill)
    digT += dt;
    if (Math.random() < 0.3) puff(tx * 8 + 4, ty * 8 + 4, 1, biome.rock[2], 40);
    if (Math.floor(digT * 9) !== Math.floor((digT - dt) * 9)) sfx('dig');
    if (digT < digNeed) return true;
    digKey = -1;
    // (a relic in a ruin's wall may turn out to be something else: only a true relic goes in the pack)
    const find = t === T.RELIC ? ruinKind(hash2(def.seed + 91, tx, ty)) : null;
    if (info.yields && !(find && find !== 'relic') && !toPack(info.yields)) return true; // leave the ore in the wall until there is room
    if (info.yields && giveXp(who, 2)) toast(who.name + ' LEVELLED UP!', PAL.l); // digging ore out teaches the explorer
    setTile(tx, ty, T.AIR);
    if (tileAt(tx, ty - 1) === T.PLANT) setTile(tx, ty - 1, T.AIR);
    st.stats.dug++;
    progress();
    if (t === T.VAULT) push(dialog(vaultEvent(def.seed, (n) => { pack.relic = (pack.relic ?? 0) + n; })));
    if (t === T.RELIC && find === 'relic') push(dialog(relicEvent(() => { pack.relic = Math.max(0, (pack.relic ?? 0) - 1); })));
    else if (find) push(dialog(ruinFind(find, who, () => {
      // the map stone: the ground for thirty squares round shows as a sensor would show it
      for (let y = Math.max(0, ty - 30); y < Math.min(TH, ty + 31); y++) for (let x = Math.max(0, tx - 30); x < Math.min(TW, tx + 31); x++) if (Math.hypot(x - tx, y - ty) <= 30) seen[y * TW + x] = 2;
    }, def.seed + tx * 7 + ty)));
    return true;
  }

  /** where the explorer stands after stepping out: beside the lander if the ground there is level with it, else right in front of it */
  const outX = () => {
    const level = (tx: number) => topRow(tx) === shipGY && isSolid(tileAt(tx, shipGY));
    return level(shipTx + 2) ? shipTx * 8 + 17 : level(shipTx - 1) ? shipTx * 8 - 7 : shipTx * 8 + 5;
  };
  if (!drop) pl.x = outX();

  // ---- the way down. The lander is let go high over the middle of the map and falls under the planet's gravity.
  // Its main engine pushes up, its side jets push sideways, and its fuel is limited: it has to be set down
  // gently on two level squares of ground. A hard landing shakes the explorer; a crash dents the lander too.
  /** how high (in the map's pixels: its top is 0, up is negative) a lander taking off has to climb to be back in orbit */
  const SKY_TOP = -96;
  const SOFT = 40 + 4 * who.skills.pilot, HARD = 85 + 4 * who.skills.pilot; // touchdown speeds (pixels a second); a good pilot gets more leeway
  const gLand = 20 + 22 * def.gravity;
  // (`up`: it is on its way back to orbit; `sat`: it has not left the ground yet)
  // Its engines run hot: held too long they overheat, cut out, and have to cool before they fire again. Its fuel
  // is another matter: one tank, filled aboard the ship, has to last the way down and the way back up (st.landerFuel).
  let ld: { x: number; y: number; vx: number; vy: number; heat: number; hot: boolean; tilt: number; burn: boolean; side: number; hops: number; up?: boolean; sat?: boolean } | null = drop
    ? { x: TW * 4 - 7 + (Math.random() - 0.5) * 70, y: skyGY * 8 - 185, vx: (Math.random() < 0.5 ? -1 : 1) * (8 + Math.random() * 10), vy: 10, heat: 0, hot: false, tilt: 0, burn: false, side: 0, hops: 0 }
    : null;
  if (drop) st.landerFuel = 100;
  const tank = () => st.landerFuel ?? 100;
  const TOW = 120; // credits for having a lander with an empty tank towed back up to the ship
  let camFrac = drop ? 0.34 : 0.5; // how far down the view the explorer (or the lander) is kept
  let outT = 0, outFrom = 0; // stepping out of the lander: seconds left, and where the explorer starts from
  if (ld) { pl.x = ld.x + 4; pl.y = ld.y + 3; }
  game.dbg.drop = () => ld;
  const builtOn = (tx: number) => ps.structs.some((b) => tx >= b.x && tx <= b.x + 2);
  /** can the lander stand on columns tx and tx+1? Two level squares of solid ground with nothing built on them. */
  const padAt = (tx: number) => tx >= 1 && tx + 1 <= TW - 2 && topRow(tx) === topRow(tx + 1) && isSolid(tileAt(tx, topRow(tx))) && isSolid(tileAt(tx + 1, topRow(tx))) && !builtOn(tx) && !builtOn(tx + 1);
  const nearestPad = (tx: number) => { for (let d = 0; d < TW; d++) for (const c of [tx - d, tx + d]) if (padAt(c)) return c; return TW / 2; };
  game.dbg.padAt = padAt; game.dbg.topRow = topRow;
  /** does the lander, with its top left corner there, touch anything but air? (water and lava count: it cannot set down in them) */
  const landerHits = (x: number, y: number) => {
    for (let ty = Math.floor(y / 8); ty <= Math.floor((y + LANDER_H - E) / 8); ty++)
      for (let tx = Math.floor(x / 8); tx <= Math.floor((x + LANDER_W - E) / 8); tx++) { const t = tileAt(tx, ty); if (t !== T.AIR && t !== T.PLANT) return true; }
    return false;
  };
  function touchDown(tx: number, speed: number, slid: boolean) {
    const up = !!ld?.up;
    shipTx = tx; shipGY = topRow(tx);
    st.landX = tx;
    ld = null;
    puff(shipTx * 8 + 2, shipGY * 8, 6, biome.rock[2], 40); puff(shipTx * 8 + 13, shipGY * 8, 6, biome.rock[2], 40);
    const back = pl.hp; // (a take-off that came back down: no prize for landing where it started)
    if (speed > HARD) { pl.hp = 60; st.ship.hull = Math.max(1, st.ship.hull - 2); toast('CRASH LANDING! THE LANDER IS DENTED: HULL -2', PAL.r); sfx('boom'); }
    else if (speed > SOFT || slid) { pl.hp = 85; toast(slid ? 'THE LANDER SLID DOWN TO LEVEL GROUND' : 'ROUGH LANDING! ' + who.name + ' IS SHAKEN', PAL.y); sfx('hit'); }
    else if (up) { toast('BACK ON THE GROUND', PAL.s); sfx('ui'); }
    else { toast('SOFT LANDING!', PAL.l); sfx('good'); if (giveXp(who, 8)) toast(who.name + ' LEVELLED UP!', PAL.l); }
    pl.hp = Math.min(pl.hp, back);
    lastHp = pl.hp;
    if (tank() <= 0) toast('THE LANDER IS OUT OF FUEL: IT WILL HAVE TO BE TOWED BACK UP', PAL.r);
    outT = 1; outFrom = shipTx * 8 + 5;
    pl.x = outFrom; pl.y = shipGY * 8 - PH; pl.vx = pl.vy = 0; pl.face = 1; pl.ground = true;
    save();
  }
  function landingStep(dt: number, L: boolean, R: boolean, J: boolean) {
    const l = ld!;
    if (l.sat) {
      // sitting on the ground, ready to go: nothing happens until the main engine fires
      l.burn = false; l.side = 0;
      if (!J) return;
      l.sat = false; l.vy = -12;
      sfx('jump');
      puff(l.x + 2, l.y + LANDER_H, 8, biome.rock[2], 50); puff(l.x + 13, l.y + LANDER_H, 8, biome.rock[2], 50);
    }
    const fuel = tank(), can = fuel > 0 && !l.hot;
    const main = J && can, side = can ? (R ? 1 : 0) - (L ? 1 : 0) : 0;
    if ((J || L || R) && fuel <= 0) toast('THE LANDER IS OUT OF FUEL!', PAL.r, 6);
    l.burn = main; l.side = side;
    st.landerFuel = Math.max(0, fuel - ((main ? 3.2 : 0) + (side ? 0.8 : 0)) * dt);
    // heat: the main engine cannot be held for much more than nine seconds on end. Overheated, everything cuts out
    // and the vents open, until it is half cool again (about two seconds)
    if (l.hot) { l.heat -= 25 * dt; if (l.heat <= 50) l.hot = false; }
    else {
      // (an engineer at the ship's ENGINES post has the lander tuned: it takes longer to run hot)
      l.heat = Math.max(0, l.heat + ((main ? 11 : -8) + (side ? 3 : 0)) / (main || side ? 1 + 0.08 * postSkill(st, 'engines', 'engineer') : 1) * dt);
      if (l.heat >= 100) { l.heat = 100; l.hot = true; sfx('bad'); toast('THE ENGINES HAVE OVERHEATED! THEY CUT OUT UNTIL THEY COOL', PAL.r, 4); }
    }
    // it leans a little into a sideways move
    l.tilt += (Math.max(-0.2, Math.min(0.2, side * 0.11 + (l.vx / 70) * 0.1)) - l.tilt) * Math.min(1, dt * 7);
    l.vy = Math.max(-70, Math.min(190, l.vy + (gLand - (main ? 105 : 0)) * dt));
    l.vx = Math.max(-70, Math.min(70, l.vx + side * 50 * dt));
    if (def.atmo !== 'none') l.vx *= Math.max(0, 1 - 0.25 * dt); // air takes the edge off a sideways drift
    if (main) for (const j of LANDER_JETS) if (Math.random() < 0.5) parts.push({ x: l.x + j, y: l.y + LANDER_H + 3, vx: (Math.random() - 0.5) * 14, vy: 50 + l.vy, t: 0.2 + Math.random() * 0.15, c: Math.random() < 0.5 ? PAL.y : PAL.o });
    // sideways first, then down
    let nx = Math.max(8, Math.min(TW * 8 - 8 - LANDER_W, l.x + l.vx * dt));
    if (landerHits(nx, l.y)) { nx = l.x; l.vx *= -0.4; }
    let ny = l.y + l.vy * dt;
    // through the top of the sky: a lander on its way up is back in orbit; one on its way down cannot climb out
    if (l.up && ny < SKY_TOP) return launch();
    if (!l.up && ny <= -60) { ny = -60; l.vy = Math.max(0, l.vy); }
    if (landerHits(nx, ny)) {
      ny = l.y;
      if (l.vy <= 0) l.vy = 0;
      else {
        const speed = Math.hypot(l.vx, l.vy), c = Math.round(nx / 8), foot = l.y + LANDER_H;
        // the pair of squares it is most nearly over (or, failing that, the pair next to it)
        const ok = [c, nx / 8 > c ? c + 1 : c - 1].find((k) => padAt(k) && Math.abs(topRow(k) * 8 - foot) < 7 && Math.abs(k * 8 - nx) <= 6);
        if (ok !== undefined) return touchDown(ok, speed, false);
        // nowhere to stand here: it hops off toward the nearest level ground (out of fuel, or after too many hops, it slides there)
        const pad = nearestPad(c);
        if (tank() <= 0 || ++l.hops > 8) return touchDown(pad, speed, true);
        const under = tileAt(Math.floor((nx + 7) / 8), Math.floor((foot + 2) / 8));
        toast(under === T.WATER ? 'CANNOT LAND ON WATER' : under === T.LAVA ? 'CANNOT LAND ON LAVA' : 'TOO UNEVEN TO LAND HERE: FIND LEVEL GROUND', PAL.y, 6);
        l.vy = -Math.max(30, Math.min(60, l.vy * 0.4)); l.vx = (Math.sign(pad * 8 - nx) || 1) * 22;
        sfx('hit');
      }
    }
    l.x = nx; l.y = ny;
    pl.x = l.x + 4; pl.y = l.y + 3; // (the view follows the lander)
  }
  /** sparks, dust and floating words carry on whatever else is happening */
  function tick(dt: number) {
    for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 120 * dt; p.t -= dt; }
    parts = parts.filter((p) => p.t > 0);
    for (const f of floats) { f.t -= dt; f.y -= 10 * dt; }
    for (let i = floats.length - 1; i >= 0; i--) if (floats[i].t <= 0) floats.splice(i, 1);
  }

  const self: Mode = {
    canPause: () => ui === 'none',
    // a gentle world, a harsh or airless one, or (for as long as it lasts, and a little after) immediate danger
    get music() { return dangerT > 0 || airLow ? 'danger' : def.atmo === 'none' || def.type === 'lava' || def.type === 'toxic' || def.type === 'barren' ? 'dark' : 'planet'; },
    get help() { return ld ? 'landing' : 'planet'; },
    update(dt) {
      st.time += dt; time += dt;
      camFrac += ((ld ? (ld.up ? (ld.sat ? 0.5 : 0.64) : 0.34) : 0.5) - camFrac) * Math.min(1, dt * 2.5);
      if (ld || outT > 0) {
        // coming down in the lander, then stepping out of it: nothing else can be done until the explorer is on the ground
        // (or sitting in it, or flying it up: the creatures of the place go on about their lives all the while)
        colonyStep(st, def, ps, dt, stormOn);
        ps.lastT = st.time;
        wild.update(dt);
        if (ld) {
          let L = down('ArrowLeft', 'KeyA'), R = down('ArrowRight', 'KeyD'), J = down('ArrowUp', 'KeyW', 'Space');
          if (gest.n >= 1) {
            // touch: a finger held down fires the main engine; sliding it sideways fires the side jets as well
            J = true;
            const f = gest.pts[0], sx = f.x - f.sx;
            if (Math.abs(sx) > SWIPE_MIN_PT / view.scale) { if (sx < 0) L = true; else R = true; }
          }
          if (ld.sat && (pressed('KeyE', 'Enter') || wantUse)) stepOut();
          else landingStep(dt, L, R, J);
          wantUse = false;
        } else {
          const before = outT;
          outT = Math.max(0, outT - dt);
          if (before > 0.8 && outT <= 0.8) sfx('hop'); // the hatch opens
          const to = outX();
          pl.x = outFrom + (to - outFrom) * Math.max(0, Math.min(1, (0.8 - outT) / 0.6));
          pl.face = to < outFrom ? -1 : 1;
          if (pl.x !== to) pl.walk += dt * 9;
          if (outT <= 0) { pl.x = to; banner = 6; }
        }
        tick(dt);
        return;
      }
      banner -= dt; pl.hurt -= dt; pl.zapCd -= dt;
      colonyStep(st, def, ps, dt, stormOn);
      ps.lastT = st.time;
      if ((saveT += dt) > 20) { saveT = 0; save(); }
      if (pressed('KeyB')) ui = ui === 'build' ? 'none' : 'build';
      if (pressed('KeyC')) ui = ui === 'colony' ? 'none' : 'colony';
      if (pressed('Tab')) { push(shipScreen()); return; } // (the Ship Control Panel opens anywhere)
      if (pressed('KeyI')) ui = ui === 'info' ? 'none' : 'info';
      if (pressed('KeyG') && gearHeld().length) ui = ui === 'gear' ? 'none' : 'gear';
      if (ui === 'gear') gearHeld().forEach((id, i) => { if (pressed('Digit' + (i + 1))) useGear(id); });
      if (pressed('Escape')) ui = 'none';
      if (openBase) { openBase = false; ui = 'colony'; }
      if (ui === 'build') STRUCT_IDS.forEach((s, i) => { if (pressed('Digit' + (i + 1))) build(s); });

      // ---- weather
      if (def.storm > 0) {
        stormT -= dt;
        if (stormT <= 0) { stormOn = !stormOn; stormT = stormOn ? 14 + Math.random() * 10 : 45 + Math.random() * 45; if (stormOn && depthNow() <= 5) { if (!wxHurt) toast(def.weather + '. IT DOES NO HARM', PAL.s); else toast(def.weather + (wxStyle?.blown ? '! GET BELOW GROUND OR INDOORS' : '! GET UNDER A ROOF'), PAL.o); } }
      }

      // ---- movement
      // keys: A/D walk, W or Up fires the jetpack for as long as it is held, Space jumps (one square high), S drills, X shoots
      let L = down('ArrowLeft', 'KeyA'), R = down('ArrowRight', 'KeyD'), D = down('ArrowDown', 'KeyS'), J = down('ArrowUp', 'KeyW');
      const jumpKey = down('Space');
      if (pressed('Space')) jumpBuf = 0.12;
      if (gest.n >= 1) {
        // touch: swipe and keep the finger down - sideways walks (and tunnels), up flies,
        // down drills. The swipe is measured from where the finger started; on a long swipe
        // that start point trails along behind, so reversing only takes a short flick back.
        const f = gest.pts[0], SWIPE_MIN = SWIPE_MIN_PT / view.scale, SWIPE_REACH = SWIPE_REACH_PT / view.scale;
        let sx = f.x - f.sx, sy = f.y - f.sy;
        const far = Math.hypot(sx, sy);
        if (far > SWIPE_REACH) { f.sx = f.x - (sx / far) * SWIPE_REACH; f.sy = f.y - (sy / far) * SWIPE_REACH; sx = f.x - f.sx; sy = f.y - f.sy; }
        const ax = Math.abs(sx), ay = Math.abs(sy);
        if (ax > SWIPE_MIN && ax >= ay * 0.6) { if (sx < 0) L = true; else R = true; }
        if (sy < -SWIPE_MIN && ay >= ax * 0.6) J = true;
        if (sy > SWIPE_MIN && ay > ax) D = true; // drilling down wants a clearly downward swipe
      }
      const locked = ui === 'colony' || ui === 'info' || ui === 'scan';
      if (packN() < packCap(st)) packFullShown = false;
      const swim = tileAt(Math.floor((pl.x + 3) / 8), Math.floor((pl.y + 4) / 8)) === T.WATER; // water slows and floats you
      pl.vx = locked ? 0 : ((R ? 1 : 0) - (L ? 1 : 0)) * (swim ? 36 : 58);
      if (pl.vx) pl.face = Math.sign(pl.vx);
      // the jetpack runs on its own small tank: it recharges slowly while you stand, fast at the ship or a habitat
      // A block right overhead: from the ground neither the jump nor the jetpack does anything - unless she
      // stands far enough past its corner to be slid round it (the same test the flying code uses).
      const headroom = () => {
        if (!boxHits(pl.x, pl.y - 1)) return true;
        const c0 = Math.floor((pl.x - 1) / 8);
        return [c0 * 8 + 1, (c0 + 1) * 8 + 1].some((x) => Math.abs(x - pl.x) <= SLIP && (x - pl.x) * pl.vx >= 0 && !boxHits(x, pl.y - 1) && !boxHits(x, pl.y));
      };
      const canRise = !pl.ground || swim || headroom();
      // the jetpack runs on its own small tank: it recharges slowly while you stand, fast at the ship or a habitat
      const wantJet = (J || (swim && jumpKey)) && !locked; // in water, the jump key swims up as well
      const jet = wantJet && canRise && (swim || pl.jet > 0);
      if (wantJet && !swim && pl.jet <= 0) toast('JETPACK EMPTY - STAND ON THE GROUND TO RECHARGE', PAL.y, 12);
      jumpBuf -= dt;
      if (jumpBuf > 0 && pl.ground && !swim && !locked && canRise) {
        // the same height on every world: weak gravity only makes the jump slower and floatier
        pl.vy = -Math.sqrt(2 * grav * JUMP_H);
        jumpBuf = 0;
        sfx('hop');
      }
      if (jet) {
        if (!swim) pl.jet = Math.max(0, pl.jet - jetBurn(st) * dt);
        // the jetpack burns in the air; in water there is no flame, only the bubbles of someone kicking upward
        if (!swim) { if (Math.random() < 0.6) parts.push({ x: pl.x + 3, y: pl.y + PH, vx: (Math.random() - 0.5) * 16, vy: 40, t: 0.25, c: Math.random() < 0.5 ? PAL.y : PAL.o }); }
        else if (Math.random() < 0.12) parts.push({ x: pl.x + 1 + Math.random() * 4, y: pl.y + 2, vx: (Math.random() - 0.5) * 6, vy: -34, t: 0.3, c: PAL.a });
      }
      if (swim) pl.vy = Math.max(-50, Math.min(40, pl.vy + (jet ? -120 : grav * 0.3) * dt));
      else {
        pl.vy = Math.min(270, pl.vy + grav * dt);
        // the jetpack lifts her up to its top speed; a jump may briefly be faster than that
        const lift = jetLift(st), top = (85 * lift) / Math.sqrt(def.gravity);
        if (jet && pl.vy > -top) pl.vy = Math.max(-top, pl.vy - (grav + (150 * lift) / Math.sqrt(def.gravity)) * dt);
      }
      // The astronaut is exactly as tall as a tunnel and nearly as wide, so without help she
      // would have to line up to the pixel. Instead she is eased round corners: `slip` is how
      // far off she may be and still be slid into an opening.
      const nearest = (opts: number[], from: number) => opts.sort((p, q) => Math.abs(p - from) - Math.abs(q - from))[0];
      const ease = (to: number, from: number) => Math.max(-SLIP_SPEED * dt, Math.min(SLIP_SPEED * dt, to - from));
      let wall = 0;
      let nx = pl.x + pl.vx * dt;
      if (!boxHits(nx, pl.y)) slipUp = false;
      else {
        // flying past the mouth of a side tunnel: ease up or down into line with it and go in
        const r0 = Math.floor(pl.y / 8);
        // (only upward when she is actually flying up: someone dropping into a hole must not be lifted back onto its lip)
        const fit = pl.ground ? undefined : nearest([r0 * 8, (r0 + 1) * 8].filter((y) => Math.abs(y - pl.y) <= (y >= pl.y ? SLIP : SLIP_UP) && (y >= pl.y || pl.vy < 0 || slipUp) && !boxHits(nx, y) && !boxHits(pl.x, y)), pl.y);
        slipUp = fit !== undefined && fit < pl.y;
        if (fit !== undefined) {
          pl.y += ease(fit, pl.y);
          pl.vy = 0;
          if (boxHits(nx, pl.y)) nx = pl.x; // not lined up yet: hold position this frame
        } else {
          wall = Math.sign(pl.vx);
          nx = pl.vx > 0 ? Math.floor((nx + PW - E) / 8) * 8 - PW : Math.floor(nx / 8) * 8 + 8;
          if (boxHits(nx, pl.y)) nx = pl.x;
        }
      }
      pl.x = Math.max(8, Math.min(TW * 8 - 8 - PW, nx));
      let ny = pl.y + pl.vy * dt;
      pl.ground = false;
      if (boxHits(pl.x, ny)) {
        // flying up and catching the corner of a block: slide sideways round it and carry on up
        const c0 = Math.floor((pl.x - 1) / 8);
        // (never against the way she is steering: heading right into a side tunnel must not pull her back left)
        const gap = pl.vy < 0 ? nearest([c0 * 8 + 1, (c0 + 1) * 8 + 1].filter((x) => Math.abs(x - pl.x) <= SLIP && (x - pl.x) * pl.vx >= 0 && !boxHits(x, ny) && !boxHits(x, pl.y)), pl.x) : undefined;
        if (gap !== undefined) {
          pl.x += ease(gap, pl.x);
          if (boxHits(pl.x, ny)) ny = pl.y; // still under the corner: wait there, keeping the upward speed
        } else {
          if (pl.vy > 0) {
            if (pl.vy > 205) { const d = (pl.vy - 205) * 0.3 * def.gravity; pl.hp -= d; pl.hurt = 0.4; sfx('hit'); say('OOF', PAL.r); }
            ny = Math.floor((ny + PH - E) / 8) * 8 - PH;
            pl.ground = true;
          } else ny = Math.floor(ny / 8) * 8 + 8;
          pl.vy = 0;
          if (boxHits(pl.x, ny)) ny = pl.y;
        }
      }
      pl.y = Math.max(-60, ny);
      if (pl.vx && pl.ground) pl.walk += dt * 9;

      // ---- dropping into holes: once she is more than half over an open shaft she slides in,
      // whether walking across it or standing on its edge. Use the jetpack to cross one.
      // (Not in the first moments after landing: someone who has just flown or fallen onto the
      // lip of a side tunnel is on her way in, and must not be dragged back into the shaft.)
      groundT = pl.ground ? groundT + dt : 0;
      if (pl.ground && groundT > 0.3 && !jet && !locked) {
        const mid = Math.floor((pl.x + 3) / 8), under = Math.floor((pl.y + PH) / 8);
        if (!isSolid(tileAt(mid, under))) pl.x += ease(mid * 8 + 1, pl.x);
      }

      // ---- digging: only with both feet on the ground - down, or sideways into a wall
      const cx = Math.floor((pl.x + 3) / 8), cy = Math.floor((pl.y + 4) / 8);
      let digging = false;
      if (!locked && pl.ground) {
        if (D) {
          // standing half over an open shaft: step into it rather than drilling its edge
          const cL = Math.floor(pl.x / 8), cR = Math.floor((pl.x + PW - E) / 8), under = Math.floor((pl.y + PH) / 8);
          const openL = !isSolid(tileAt(cL, under)), openR = !isSolid(tileAt(cR, under));
          if (cL !== cR && openL !== openR) pl.x += ease((openL ? cL : cR) * 8 + 1, pl.x);
          else {
            digging = dig(cx, cy + 1, dt);
            if (digging) pl.x += Math.max(-30 * dt, Math.min(30 * dt, cx * 8 + 1 - pl.x)); // centre over the hole
          }
        } else if (wall) digging = dig(cx + wall, cy, dt);
      }
      if (!digging) { digKey = -1; digT = 0; }

      // ---- zapper
      // touch: a second finger on the screen shoots, toward whichever side of you it is on
      const twoFingers = gest.n >= 2 && !locked;
      if (twoFingers && pl.zapCd <= 0) {
        const side = gest.pts[1].x - (pl.x + 3 - camSeen.x);
        if (Math.abs(side) > 10) pl.face = Math.sign(side);
      }
      if ((down('KeyX') || twoFingers) && !locked && !hasZapper(st)) toast('NO ZAPPER - BUY ONE AT A SHIPYARD', PAL.y, 10);
      if ((down('KeyX') || twoFingers) && pl.zapCd <= 0 && !locked && hasZapper(st)) {
        const gun = zapper(st); // the first zapper is slow, short-ranged and weak
        pl.zapCd = gun.cd;
        zapsFired++;
        zaps.push({ x: pl.x + 3 + pl.face * 4, y: pl.y + 3, vx: pl.face * 170, t: gun.reach / 170, dmg: gun.dmg });
        sfx('zap');
      }
      for (const z of zaps) {
        z.x += z.vx * dt; z.t -= dt;
        if (worms.hit(z.x, z.y, z.dmg)) { z.t = 0; puff(z.x, z.y, 5, PAL.w); sfx('hit'); continue; } // (a worm is hit through the ground it is in)
        if (solidPx(z.x, z.y)) z.t = 0;
        for (const c of crits) if (c.hp > 0 && Math.abs(c.x + c.w / 2 - z.x) < c.w / 2 + 2 && Math.abs(c.y + c.h / 2 - z.y) < c.h / 2 + 2) {
          z.t = 0; c.hp -= z.dmg; c.stun = 0.6;
          puff(c.x + c.w / 2, c.y + c.h / 2, 6, c.lf.c1);
          sfx('hit');
          if (c.hp <= 0) { toPack(c.loot ?? 'bio'); if (c.lf.temper === 'peaceful') say('...OH NO', PAL.s); } // ore eaters give back their last meal
        }
      }
      zaps = zaps.filter((z) => z.t > 0);

      wild.update(dt);
      worms.update(dt);
      // a lost backpack lies where it fell (and drops further if the ground under it is dug away): walking over it takes it back
      if (pl.ground && tileAt(Math.floor((pl.x + 3) / 8), Math.floor((pl.y + PH - 1) / 8)) !== T.LAVA) { safeSpot.x = pl.x + 3; safeSpot.y = pl.y + PH; }
      if (ps.lost) {
        for (const l of ps.lost) {
          const ty = Math.floor(l.y / 8);
          if (ty < TH - 1 && !isSolid(tileAt(Math.floor(l.x / 8), ty))) l.y += 70 * dt;
          else l.y = ty * 8;
          if (Math.abs(pl.x + 3 - l.x) < 7 && pl.y + PH > l.y - 8 && pl.y < l.y) takeBack(l);
        }
        ps.lost = ps.lost.filter((l) => bagTotal(l.bag) > 0);
        if (!ps.lost.length) delete ps.lost;
      }
      // standing close to a creature logs its kind (the LIFE tab of the INFO panel lists what has been logged)
      for (const c of crits) {
        if (c.hp <= 0 || st.lifeLog.includes(lifeKey(c.lf)) || Math.hypot(c.x + c.w / 2 - pl.x - 3, c.y + c.h / 2 - pl.y - 4) > LOG_RANGE) continue;
        st.lifeLog.push(lifeKey(c.lf));
        toast('LIFE FORM LOGGED: ' + c.lf.name, PAL.l);
        sfx('pick');
      }

      // ---- interactions
      const here = tileAt(cx, cy), habitat = inStruct(['habitat']);
      const pet = petTarget();
      if (nearShip() || inStruct(['habitat', 'depot'])) deposit();
      const use = pressed('KeyE', 'Enter') || wantUse;
      wantUse = false;
      if (use && ui === 'none') {
        if (nearShip()) return liftOff();
        if (pet) {
          floats.push({ x: pet.x + pet.w / 2, y: pet.y - 6, msg: '{', c: PAL.P, t: 1 });
          sfx('pick');
          if (pet.gift) { pet.gift = false; if (toPack('bio')) toast('THE ' + pet.lf.name + ' GIVES YOU A SLIMY GIFT', PAL.l); }
        } else if (here === T.PLANT) {
          if (toPack(def.type === 'garden' ? 'food' : 'bio')) setTile(cx, cy, T.AIR);
        } else if (here === T.WATER && def.type !== 'toxic') toPack('water');
        else if (atStruct()) openBase = true; // at a building: look inside
        else if (sensorHere() !== undefined) { scanAt = sensorHere()!; ui = 'scan'; sfx('ui'); }
      }

      // ---- survival
      const safe = nearShip() || !!habitat;
      if (!breathable) {
        if (nearShip()) pl.o2 = Math.min(o2Cap(st), pl.o2 + 45 * dt);
        else if (habitat && ps.air > 1) { const n = Math.min(o2Cap(st) - pl.o2, 40 * dt); pl.o2 += n; ps.air -= n * 0.15; }
        else pl.o2 -= dt * (jet ? 1.8 : 1);
        if (pl.o2 <= 0) { pl.o2 = 0; pl.hp -= 12 * dt; toast('OUT OF OXYGEN!', PAL.r, 5); }
      } else if (tileAt(cx, Math.floor((pl.y + 1) / 8)) === T.WATER) {
        // good air is no use with your head under water: a dive runs on the suit's own supply
        pl.o2 -= dt;
        if (pl.o2 <= 0) { pl.o2 = 0; pl.hp -= 12 * dt; toast('OUT OF AIR! SWIM UP', PAL.r, 5); }
      } else pl.o2 = Math.min(o2Cap(st), pl.o2 + 45 * dt); // and fills again at the first breath
      // the last quarter of the air: a warning, and a beep that gets quicker as it runs out
      const low = pl.o2 < o2Cap(st) * 0.25;
      if (low) {
        const diving = breathable, msg = diving ? 'AIR IS RUNNING OUT: SWIM UP!' : 'OXYGEN IS RUNNING OUT: GET BACK TO THE LANDER' + (ps.structs.some((s) => s.type === 'habitat') ? ' OR A HABITAT' : '');
        if (!airLow) { sfx('bad'); beepT = 0.6; }
        if (pl.o2 > 0) toast(msg, PAL.r, 12);
        if ((beepT -= dt) <= 0) { sfx('alarm'); beepT = pl.o2 < o2Cap(st) * 0.1 ? 0.45 : 1.1; }
      }
      airLow = low;
      // immediate danger (it decides the music): badly hurt, nearly out of air, or a giant worm closing in
      // (running out of air is danger for as long as it lasts and not a moment longer: see `music`)
      dangerT = pl.hp < 35 || worms.near > 0.3 ? 20 : Math.max(0, dangerT - dt);
      // the dark closes in four squares down, and lifts again on the way up; an ultralight burns down
      dark = Math.max(0, Math.min(1, dark + (depthNow() >= 4 ? 2.5 : -2.5) * dt));
      flare = Math.max(0, flare - dt);
      if (pingT < 1.4 && (pingT += dt) >= 1.4) ui = 'scan';
      if (here === T.LAVA || tileAt(cx, Math.floor((pl.y + PH - 1) / 8)) === T.LAVA) { pl.hp -= 45 * dt; pl.hurt = 0.2; }
      if (here === T.WATER && def.type === 'toxic') { pl.hp -= 7 * dt; toast('THE SLUDGE BURNS! GET OUT', PAL.o, 8); }
      // out in the weather: what falls from the sky reaches anyone with nothing solid over their head, however deep
      // the hole they stand in; a storm that blows along the ground is escaped by getting below it
      const onTop = pl.y + PH <= surface[cx] * 8 + 2;
      const exposed = wxStyle?.blown ? onTop && !roofed(cx, Math.floor(pl.y / 8)) : !roofed(cx, Math.floor(pl.y / 8));
      if (stormOn && exposed && !safe && wxHurt > 0) {
        pl.hp -= 5 * def.storm * wxHurt * dt;
        if (!onTop) toast('THIS PIT IS OPEN TO THE SKY: FIND A ROOF', PAL.o, 9);
      }

      // ---- temperature: surface air, evened out by rock as you go down, then heat from lava and the core
      const depthT = cy - surface[cx], frac = depthT / (TH - surface[cx]);
      if ((heatScanT -= dt) <= 0) {
        heatScanT = 0.25;
        lavaHeat = 0;
        for (let dy = -6; dy <= 6; dy++)
          for (let dx = -6; dx <= 6; dx++)
            if (tileAt(cx + dx, cy + dy) === T.LAVA) { const d = Math.hypot(dx, dy); if (d < 6.5) lavaHeat += 16 * Math.pow(1 - d / 6.5, 2); }
        lavaHeat = Math.min(260, lavaHeat);
      }
      let target = tempAt(def, depthT, frac) + lavaHeat + wild.heat; // fire breath counts too
      if (stormOn && exposed) target += STORM_TEMP[def.weather] ?? 0;
      if (erupting > 0 && onTop && Math.abs(cx - ventX) < 30) target += 35;
      if (here === T.WATER) target = (target + 12) / 2; // water takes the edge off
      if (safe) target = 20; // climate control by the ship and in habitats
      temp += (target - temp) * Math.min(1, dt * 1.6);
      const [coldLim, hotLim] = suitRange(st);
      const excess = temp > hotLim ? temp - hotLim : temp < coldLim ? coldLim - temp : 0;
      if (excess > 0 && !safe) {
        pl.hp -= Math.min(14, excess / 14) * dt;
        if (temp > hotLim) toast(lavaHeat > 30 ? 'LAVA NEARBY - TOO HOT! BACK AWAY' : depthT > 6 ? 'TOO HOT THIS DEEP! CLIMB UP OR UPGRADE YOUR SUIT' : 'TOO HOT! COOL OFF UNDERGROUND OR UPGRADE YOUR SUIT', PAL.o, 25);
        else toast(depthT > 6 ? 'FREEZING! UPGRADE YOUR SUIT' : 'FREEZING! WARM UP UNDERGROUND OR UPGRADE YOUR SUIT', PAL.a, 25);
      }

      // ---- volcanic activity: vents smoke all the time and erupt now and then, throwing lava bombs
      if (vents.length) {
        for (const vx of vents) if (Math.random() < dt * (erupting > 0 ? 30 : 5)) smoke.push({ x: vx * 8 + 1 + Math.random() * 6, y: surface[vx] * 8, vx: (Math.random() - 0.5) * 12, vy: -14 - Math.random() * 22, t: 1.6, c: Math.random() < 0.3 ? PAL.s : PAL.d });
        if (erupting <= 0) {
          eruptT -= dt;
          if (eruptT < 4 && !rumbled) { rumbled = true; toast('THE GROUND RUMBLES...', PAL.o); sfx('boom'); }
          if (eruptT <= 0) {
            erupting = 4 + Math.random() * 3;
            ventX = vents[Math.floor(Math.random() * vents.length)];
            toast('ERUPTION! WATCH OUT FOR LAVA BOMBS', PAL.r);
            sfx('boom');
          }
        } else {
          erupting -= dt;
          if ((bombT -= dt) <= 0) {
            bombT = 0.11;
            bombs.push({ x: ventX * 8 + 4, y: surface[ventX] * 8 - 2, vx: (Math.random() - 0.5) * 230, vy: -170 - Math.random() * 160 });
            if (Math.random() < 0.15) sfx('boom');
          }
          if (erupting <= 0) { eruptT = (45 + Math.random() * 60) / (0.5 + def.volcanic); rumbled = false; }
        }
      }
      for (const b of bombs) {
        b.vy += 260 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
        const hitYou = pl.hurt <= 0 && !safe && Math.abs(b.x - pl.x - 3) < 6 && Math.abs(b.y - pl.y - 4) < 7;
        if (hitYou) { pl.hp -= 16; pl.hurt = 0.8; say('-16', PAL.r); sfx('hit'); }
        if (hitYou || b.y > TH * 8 || b.x < 0 || b.x > TW * 8 || (b.vy > 0 && solidPx(b.x, b.y))) { puff(b.x, b.y - 2, 5, PAL.o, 50); b.y = 1e9; }
      }
      bombs = bombs.filter((b) => b.y < 1e8);
      for (const p of smoke) { p.x += p.vx * dt; p.y += p.vy * dt; p.t -= dt; }
      smoke = smoke.filter((p) => p.t > 0);
      if (safe) pl.hp = Math.min(100, pl.hp + 12 * dt);
      if (!jet) pl.jet = Math.min(100, pl.jet + (safe ? 120 : pl.ground ? jetCharge(st) : 0) * dt);
      if (pl.hp <= 0) rescue();
      // taking damage tints the whole screen red for a moment; under steady damage, once a second
      flashT += dt;
      if (pl.hp < lastHp - 1e-6 && flashT >= FLASH + 1) flashT = 0;
      lastHp = pl.hp;

      tick(dt);
    },

    draw() {
      const W = view.w, H = view.h;
      const quake = Math.max(erupting > 0 ? 1.5 : rumbled ? 0.6 : 0, worms.near > 0 ? 0.8 + 1.6 * worms.near : 0); // the screen shakes with the volcano, and with a worm on its way
      const camX = Math.round(Math.max(0, Math.min(TW * 8 - W, pl.x + 3 - W / 2)) + (Math.random() - 0.5) * quake);
      // (on the way down the lander rides high in the view, so the ground it is heading for shows; on the way up it rides low; `camFrac` slides between)
      const camY = Math.round(Math.max(-70, Math.min(TH * 8 - H, pl.y + 4 - H * camFrac)) + (Math.random() - 0.5) * quake);
      // sky: worlds without air get black space; the far hills are drawn in their own colour with a lit ridge
      const sky = def.atmo === 'none' ? AIRLESS.sky : biome.sky, far = def.atmo === 'none' ? AIRLESS.far : biome.far;
      rect(0, 0, W, H, sky[0]);
      const hz = skyGY * 8 - camY;
      rect(0, hz - 70, W, 500, sky[1]);
      rect(0, hz - 28, W, 500, sky[2]);
      for (let i = 0; i < W; i += 2) { rect(i, hz - 71 - ((i >> 1) & 1), 2, 1, sky[1]); rect(i, hz - 29 - ((i >> 1) & 1), 2, 1, sky[2]); }
      // stars sit at fixed, scattered places in the sky: everywhere without air, only high up through thin air
      const starFloor = def.atmo === 'none' ? H : def.atmo === 'thin' || def.type === 'lava' ? hz - 76 : 0;
      for (let i = 0; i < 70; i++) {
        const sx = Math.floor(hash2(def.world, i, 1) * W), sy = Math.floor(hash2(def.world, i, 2) * H * 0.9);
        if (sy < starFloor) rect(sx, sy, 1, 1, hash2(def.world, i, 3) < 0.25 ? PAL.w : PAL.s);
      }
      const hl = hills(def, 512, far[0], far[1]), hx = -Math.floor(camX * 0.35) % 512;
      for (let x = hx - 512; x < W; x += 512) draw(hl, x, hz - 52);
      // the far hills carry on down behind everything, so low ground and sea never show a gap under them
      rect(0, hz + 8, W, Math.max(0, H - hz - 8), far[0]);
      // high up in the lander the sky darkens toward space (the ground and the lander are drawn over it afterwards)
      if (ld) { const high = Math.max(0, Math.min(0.85, (skyGY * 8 - ld.y - 130) / 190)); if (high > 0) { g.globalAlpha = high; rect(0, 0, W, H, '#0c0d18'); g.globalAlpha = 1; } }
      // storm haze dims the sky and the far hills (the ground is drawn over it afterwards)
      if (wxRamp > 0 && WEATHER[def.weather]) { g.globalAlpha = wxRamp; rect(0, 0, W, H, WEATHER[def.weather].haze); g.globalAlpha = 1; }

      // tiles
      const tx0 = Math.floor(camX / 8), ty0 = Math.max(0, Math.floor(camY / 8));
      if (def.site?.trees)
        for (let tx = Math.max(1, tx0 - 1); tx <= Math.min(TW - 2, tx0 + Math.ceil(W / 8) + 1); tx++) {
          // forest backdrop: a tree stands wherever its patch of soil is still there
          if (hash2(def.seed + 31, tx, 0) > 0.42 || Math.abs(tx - TW / 2) < 5 || tiles[surface[tx] * TW + tx] !== T.SOIL || isSolid(tileAt(tx, surface[tx] - 1))) continue;
          const tr = treeSprite(def.type, hash2(def.seed + 37, tx, 0) < 0.5 ? 0 : 1);
          draw(tr, tx * 8 - 5 - camX, surface[tx] * 8 - tr.height - camY);
        }
      for (let ty = ty0; ty <= Math.min(TH - 1, ty0 + Math.ceil(H / 8) + 1); ty++)
        for (let tx = tx0; tx <= Math.min(TW - 1, tx0 + Math.ceil(W / 8)); tx++) {
          const t = tiles[ty * TW + tx], sx = tx * 8 - camX, sy = ty * 8 - camY;
          if (t === T.AIR || t === T.PLANT) {
            // holes above the ground line open onto the backdrop; from there down they are dark rock
            if ((ty >= surface[tx] && ty >= darkRow[tx]) || indoor[ty * TW + tx]) { rect(sx, sy, 8, 8, biome.back); if (hash2(def.seed, tx, ty) > 0.86) rect(sx + 2, sy + 3, 2, 1, biome.hard[0]); }
            if (t === T.PLANT) draw(tset[T.PLANT], sx, sy);
            continue;
          }
          if (t === T.WATER) {
            rect(sx, sy, 8, 8, waterCol);
            if (tileAt(tx, ty - 1) === T.AIR) rect(sx + ((Math.floor(time * 2) + tx * 3) % 6), sy, 3, 1, 'rgba(255,255,255,0.6)');
            else if (hash2(def.seed, tx, ty) > 0.9) rect(sx + 3, sy + 4, 2, 1, 'rgba(255,255,255,0.2)');
            continue;
          }
          draw(tset[t], sx, sy);
          if (t === T.LAVA) { if ((Math.floor(time * 3) + tx + ty) % 3 === 0) rect(sx + ((tx * 3) % 5), sy + 1, 3, 1, PAL.y); continue; }
          const above = tileAt(tx, ty - 1);
          if (!isSolid(above)) {
            if (t === T.SOIL && ty <= surface[tx] + 1) { rect(sx, sy, 8, 2, biome.top); rect(sx + ((tx * 5) % 6), sy + 2, 2, 1, biome.top); }
            else rect(sx, sy, 8, 1, 'rgba(255,255,255,0.18)');
          }
          if (!isSolid(tileAt(tx, ty + 1))) rect(sx, sy + 7, 8, 1, 'rgba(0,0,0,0.3)');
        }
      if (digKey >= 0) {
        const tx = digKey % TW, ty = Math.floor(digKey / TW), f = Math.min(1, digT / digNeed);
        const sx = tx * 8 - camX, sy = ty * 8 - camY;
        for (let i = 0; i < Math.floor(f * 10); i++) rect(sx + ((i * 5) % 8), sy + ((i * 3) % 8), 1, 2, PAL.k);
      }

      // sonic sensors: a small mast where each was planted, with a light that winks
      for (const x of ps.scans ?? []) {
        const sx = x * 8 - camX, sy = topRow(x) * 8 - camY;
        rect(sx + 1, sy - 1, 6, 1, PAL.d); rect(sx + 3, sy - 7, 2, 6, PAL.s); rect(sx + 1, sy - 9, 6, 2, PAL.a);
        rect(sx + 3, sy - 10, 2, 1, Math.floor(time * 2) % 2 ? PAL.l : PAL.g);
      }
      // buildings, ship
      const info = colonyInfo(st, def, ps, stormOn);
      for (const s of ps.structs) {
        const sx = s.x * 8 - camX, sy = (s.y - 1) * 8 - camY;
        draw(structSprite(s.type), sx, sy);
        const worker = st.crew.find((c) => c.loc === def.id && c.job === String(s.id));
        if (worker) draw(chip(worker), sx + 9, sy + 10 + (Math.floor(time * 2 + s.id) % 2));
        if (STRUCTS[s.type].power < 0 && info.ratio < 1 && Math.floor(time * 2) % 2) text('|', sx + 10, sy - 8, PAL.r);
      }
      if (!ld) draw(landerSprite(), shipTx * 8 - camX, shipGY * 8 - LANDER_H - camY);
      else {
        // on its way down: a mark on the ground under it shows whether it could stand there
        const lx = Math.round(ld.x) - camX, ly = Math.round(ld.y) - camY, c = Math.round(ld.x / 8), ok = padAt(c);
        const gy = Math.min(topRow(c), topRow(c + 1)) * 8 - camY;
        if (!ld.up && Math.floor(time * 5) % 2) { rect(c * 8 - camX, gy - 1, 3, 1, ok ? PAL.l : PAL.r); rect(c * 8 + 13 - camX, gy - 1, 3, 1, ok ? PAL.l : PAL.r); }
        if (Math.abs(ld.tilt) > 0.02) drawRot(landerSprite(), lx + LANDER_W / 2, ly + LANDER_H / 2, ld.tilt, 128); else draw(landerSprite(), lx, ly);
        if (ld.burn) for (const j of LANDER_JETS) { const n = 2 + Math.floor(Math.random() * 3); rect(lx + j, ly + LANDER_H, 1, n, PAL.y); rect(lx + j, ly + LANDER_H + n, 1, 1, PAL.o); }
        if (ld.side) rect(ld.side > 0 ? lx - 2 : lx + LANDER_W, ly + 8, 2, 1, Math.random() < 0.5 ? PAL.y : PAL.w);
      }
      // standing at the ship or a building: a small sign over it says how full it is
      const sign = (wx: number, wy: number, rows: [string, number, string][]) => {
        const sw = Math.max(...rows.map((r) => textW(r[0]))) + 6, sh = rows.length * 13 + 1;
        const x = Math.round(Math.max(2, Math.min(W - sw - 2, wx - camX - sw / 2))), y = Math.round(Math.max(narrow() ? 34 : 24, wy - camY - sh));
        if (banner > 0 && y < 84) return; // not on top of the arrival notes
        rect(x, y, sw, sh, 'rgba(12,13,24,0.85)'); outline(x, y, sw, sh, PAL.e);
        rows.forEach(([msg, frac, colr], i) => { text(msg, x + 3, y + 2 + i * 13, colr); bar(x + 3, y + 10 + i * 13, sw - 6, 2, frac, colr); });
      };
      if ((ui === 'none' || ui === 'build') && !ld && outT <= 0) {
        const full = (n: number, cap: number): [number, string] => [cap ? n / cap : 0, n >= cap ? PAL.y : PAL.l];
        if (nearShip()) sign(shipTx * 8 + 8, shipGY * 8 - LANDER_H - 3, [[`CARGO ${cargoUsed(st)}/${cargoCap(st)}`, ...full(cargoUsed(st), cargoCap(st))]]);
        else {
          const b = atStruct();
          if (b) {
            // buildings share one store per base; a habitat also holds the base's air
            const rows: [string, number, string][] = [[`STORE ${Math.floor(bagTotal(ps.store))}/${info.storeCap}`, ...full(Math.floor(bagTotal(ps.store)), info.storeCap)]];
            if (b.type === 'habitat' && info.needsAir) rows.push([`AIR ${Math.floor(ps.air)}/${info.airCap}`, info.airCap ? ps.air / info.airCap : 0, ps.air < 1 ? PAL.r : PAL.a]);
            sign(b.x * 8 + 12, (b.y - 1) * 8 - 3, rows);
          }
        }
      }
      if (ui === 'build') {
        const { gx, gy } = ghost();
        outline(gx * 8 - camX, (gy - 1) * 8 - camY, 24, 16, canPlace(gx, gy) ? PAL.l : PAL.r);
      }
      // (in the dark: the ground as it stands now is kept, to draw again over whatever moves out of the light)
      if (dark >= 1) {
        if (!snap || snap.width !== W || snap.height !== H) snap = mk(W, H)[0];
        snap.getContext('2d')!.drawImage(canvas, 0, 0);
      }
      // creatures, player
      wild.draw(camX, camY, time);
      worms.draw(camX, camY, time, W, H);
      for (const l of ps.lost ?? []) {
        const x = Math.round(l.x - camX), y = Math.round(l.y - camY);
        drawPack(x, y);
        // (a small arrow bobs over it, so it is not taken for a rock)
        const ay = y - 13 - (Math.floor(time * 3) % 2);
        rect(x - 2, ay, 5, 1, PAL.y); rect(x - 1, ay + 1, 3, 1, PAL.y); rect(x, ay + 2, 1, 1, PAL.y);
      }
      const stepping = outT > 0 && outT <= 0.8 && pl.x !== outX();
      if (!ld && outT <= 0.8 && (pl.hurt <= 0 || Math.floor(time * 14) % 2)) draw(astronaut((pl.ground && pl.vx) || stepping ? 1 + (Math.floor(pl.walk) % 2) : 0, pl.face < 0, suit), pl.x - camX - (pl.face < 0 ? 1 : 0), pl.y - camY);
      for (const z of zaps) rect(z.x - camX - 2, z.y - camY, 4, 1, PAL.a);
      if (gest.n >= 1 && ui !== 'colony' && !ld && outT <= 0) {
        // show the swipe: a ring where it started and a knob where the finger is now
        const f = gest.pts[0], SWIPE_REACH = SWIPE_REACH_PT / view.scale;
        for (let k = 0; k < 12; k++) rect(f.sx + Math.cos((k / 12) * 6.283) * SWIPE_REACH, f.sy + Math.sin((k / 12) * 6.283) * SWIPE_REACH, 1, 1, 'rgba(244,244,244,0.5)');
        rect(f.x - 2, f.y - 2, 5, 5, 'rgba(244,244,244,0.55)');
        rect(f.sx, f.sy, 1, 1, 'rgba(244,244,244,0.5)');
      }
      for (const p of smoke) rect(p.x - camX, p.y - camY, p.t > 0.8 ? 2 : 1, p.t > 0.8 ? 2 : 1, p.c);
      for (const b of bombs) { rect(b.x - camX - 1, b.y - camY - 1, 3, 3, PAL.o); rect(b.x - camX, b.y - camY, 1, 1, PAL.y); }
      for (const p of parts) rect(p.x - camX, p.y - camY, 1, 1, p.c);
      for (const f of floats) text(f.msg, f.x - camX, f.y - camY, f.c, 1, true);

      // weather: each flake / drop is its own particle with its own speed, size and sway, scattered over the
      // whole screen and blown about by gusts. Storms fade in and out instead of switching on.
      const wdt = Math.min(0.05, time - wxTime);
      wxTime = time;
      wxRamp = Math.max(0, Math.min(1, wxRamp + (stormOn ? 0.35 : -0.5) * wdt));
      const style = WEATHER[def.weather];
      if (style && wxRamp > 0) {
        const rnd = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
        // where the open sky ends (the ground line) at a given screen x
        // (the top of whatever is there now: rain falls into a pit that is open to the sky, and stops on a roof)
        const tops = new Map<number, number>();
        const skyY = (x: number) => {
          const tx = Math.max(0, Math.min(TW - 1, Math.floor((x + camX) / 8)));
          let r = tops.get(tx);
          if (r === undefined) tops.set(tx, (r = topRow(tx)));
          return r * 8 - camY;
        };
        // a storm starts already spread through the whole sky, never from a line or a point
        while (wx.length < style.n) {
          const x = rnd(-40, W + 40);
          wx.push({ x, y: rnd(-40, Math.max(-30, Math.min(H, skyY(x)))), vx: rnd(style.vx[0], style.vx[1]), vy: rnd(style.vy[0], style.vy[1]), s: Math.random(), ph: rnd(0, 6.28) });
        }
        const windy = Math.abs(style.vx[0] + style.vx[1]) > Math.abs(style.vy[0] + style.vy[1]); // blows sideways more than it falls
        const upwindX = () => (style.vx[0] + style.vx[1] < 0 ? W + rnd(4, 40) : -rnd(4, 40));
        const gust = 1 + 0.45 * Math.sin(time * 0.6) + 0.25 * Math.sin(time * 1.7 + 2);
        // camera movement since last frame (ignored when the view jumps, e.g. after a rescue)
        let cdx = camX - wxCam.x, cdy = camY - wxCam.y;
        if (Math.abs(cdx) > 40 || Math.abs(cdy) > 40) cdx = cdy = 0;
        const shown = Math.floor(style.n * wxRamp);
        for (let i = 0; i < wx.length; i++) {
          const p = wx[i];
          // move with the wind, and against the camera so the weather stays put in the world
          p.x += (p.vx * gust + Math.sin(p.ph + time * (1.5 + p.s)) * style.sway) * wdt - cdx;
          p.y += (p.vy + Math.cos(p.ph + time * (1 + p.s)) * style.sway * 0.4) * wdt - cdy;
          // anything that leaves comes back at a random spot along the edge it would blow in from
          // (each one gets a fresh speed too, so no two ever follow the same track)
          const landed = p.y >= skyY(p.x) || p.y > H + 12;
          if (landed || p.y < -44 || p.x < -44 || p.x > W + 44) {
            if (windy && (Math.random() < 0.6 || p.x < -44 || p.x > W + 44)) { p.x = upwindX(); p.y = rnd(-30, Math.max(-20, Math.min(H, skyY(p.x < 0 ? 0 : W - 1)))); }
            else { p.x = rnd(-40, W + 40); p.y = rnd(-30, -4); }
            p.vx = rnd(style.vx[0], style.vx[1]); p.vy = rnd(style.vy[0], style.vy[1]); p.s = Math.random();
            continue;
          }
          if (i >= shown || p.x < 0 || p.x >= W || p.y < 0) continue;
          const col = style.col[Math.floor(p.s * style.col.length)];
          if (style.shape === 'flake') { const big = p.s > 0.6 ? 2 : 1; rect(p.x, p.y, big, big, col); }
          else if (style.shape === 'grain') rect(p.x, p.y, 2 + Math.floor(p.s * 3), 1, col);
          else if (style.shape === 'drop') { rect(p.x, p.y, 1, 3 + Math.floor(p.s * 2), col); }
          else for (let k = 0; k < 7; k++) rect(p.x - (p.vx / 60) * k, p.y - (p.vy / 60) * k, k < 2 ? 2 : 1, k < 2 ? 2 : 1, k < 2 ? PAL.y : PAL.o); // meteor + tail
        }
        if (def.weather === 'THUNDER' && stormOn) {
          if (flash <= 0 && Math.random() < wdt * 0.2) { flash = 0.14; sfx('boom'); }
          if (flash > 0) { flash -= wdt; if (dark < 1) rect(0, 0, W, H, 'rgba(244,244,244,0.22)'); }
        }
      }
      wxCam.x = camX; wxCam.y = camY;

      // ---- the dark. Up in the daylight everything on the screen is seen (and remembered). Underground, a square
      // is lit if the lamp reaches it; just past that it is half lit; a square seen before is a grey memory of
      // the ground alone (drawn again from `snap`, so that no creature or weather shows in it); the rest is fog.
      {
        const fx0 = Math.floor(camX / 8), fy0 = Math.floor(camY / 8), fx1 = fx0 + Math.ceil(W / 8), fy1 = fy0 + Math.ceil(H / 8);
        // (an ultralight reaches most of the screen, and sinks back to the lamp in its last second and a half)
        const reach = lampRange(st) + (flare > 0 ? (15 - lampRange(st)) * Math.min(1, flare / 1.5) : 0);
        const px = pl.x + 3, py = pl.y + 4, FOG = '#24262f', DEEP = '#1b1c24';
        for (let ty = fy0; ty <= fy1; ty++)
          for (let tx = fx0; tx <= fx1; tx++) {
            const inMap = tx >= 0 && tx < TW && ty >= 0 && ty < TH, k = ty * TW + tx;
            if (dark <= 0) { if (inMap && !seen[k]) seen[k] = 1; continue; }
            const d = Math.hypot(tx * 8 + 4 - px, ty * 8 + 4 - py) / 8, sx = tx * 8 - camX, sy = ty * 8 - camY;
            if (d <= reach + 1.5 && inMap && !seen[k]) seen[k] = 1;
            if (d <= reach + 0.5) continue;
            if (d <= reach + 1.5) { g.globalAlpha = 0.5 * dark; rect(sx, sy, 8, 8, FOG); continue; }
            const known = !inMap || seen[k] > 0; // (the sky over the map is always known)
            if (!known) { g.globalAlpha = dark; rect(sx, sy, 8, 8, DEEP); if (dark >= 1 && hash2(def.seed + 5, tx, ty) > 0.82) rect(sx + ((tx * 3) % 5), sy + ((ty * 5) % 6), 2, 1, FOG); continue; }
            if (snap && dark >= 1) {
              const cx0 = Math.max(0, sx), cy0 = Math.max(0, sy), cw = Math.min(W, sx + 8) - cx0, chh = Math.min(H, sy + 8) - cy0;
              if (cw > 0 && chh > 0) { g.globalAlpha = 1; g.drawImage(snap, cx0, cy0, cw, chh, cx0, cy0, cw, chh); }
            }
            // what a sensor has sounded shows through: ore, water, lava, and what the old ones built
            const t = inMap ? tiles[k] : T.AIR, shows = inMap && seen[k] === 2 && (TILE_INFO[t]?.yields !== undefined || t === T.LAVA || t === T.WATER || t === T.RUIN || t === T.VAULT);
            g.globalAlpha = dark * (shows ? 0.35 : 0.8);
            rect(sx, sy, 8, 8, FOG);
          }
        g.globalAlpha = 1;
        // a sensor just planted: its ping runs down through the ground
        if (pingT < 1.4 && scanAt >= 0) {
          const sx = scanAt * 8 + 4 - camX, sy = topRow(scanAt) * 8 - camY;
          for (let i = 0; i < 3; i++) { const r = (pingT * 150 - i * 22); if (r > 0) for (let a = 0.15; a < 3; a += 0.04) rect(sx + Math.cos(a) * r, sy + Math.sin(a) * r, 1, 1, i ? PAL.c : PAL.a); }
        }
      }

      // ---- HUD (two rows when the view is narrow, as on a phone held upright)
      camSeen.x = camX; camSeen.y = camY;
      if (ld || outT > 0) {
        // the way down has a display of its own: fuel, speed (green = a soft landing) and height above the ground
        rect(0, 0, W, 12, 'rgba(12,13,24,0.8)');
        if (ld) {
          const sp = Math.round(Math.hypot(ld.vx, ld.vy)), c = Math.round(ld.x / 8);
          const alt = Math.max(0, Math.round((Math.min(topRow(c), topRow(c + 1)) * 8 - (ld.y + LANDER_H)) / 4));
          const fuel = tank(), blink = Math.floor(time * 4) % 2 === 1;
          text('FUEL', 20, 3, fuel < 25 && blink ? PAL.r : PAL.o, 2); bar(23, 3, 22, 6, fuel / 100, fuel < 25 ? PAL.r : PAL.o);
          text('HEAT', 67, 3, (ld.hot || ld.heat > 75) && blink ? PAL.r : PAL.y, 2); bar(70, 3, 22, 6, ld.heat / 100, ld.hot || ld.heat > 75 ? PAL.r : PAL.y);
          text(`SPEED ${sp}`, 98, 3, sp <= SOFT ? PAL.l : sp <= HARD ? PAL.y : PAL.r);
          text(`ALT ${alt}M`, W - 3, 3, PAL.w, 2);
          const how = touch.on ? ['HOLD A FINGER DOWN: ENGINE', 'SLIDE IT SIDEWAYS: SIDE JETS'] : [];
          const tips = (ld.sat ? [touch.on ? 'HOLD A FINGER DOWN TO TAKE OFF' : 'HOLD W TO TAKE OFF'] : ld.up ? how.concat('CLIMB TO THE TOP OF THE SKY') : how.concat('SET DOWN GENTLY ON LEVEL GROUND')).flatMap((l) => wrap(l, W - 8));
          tips.forEach((l, i) => text(l, W / 2, H - 4 - (tips.length - i) * (LH + 1), PAL.w, 1, true));
          // (still on the ground: the explorer can get back out)
          if (ld.sat) { const label = touch.on ? 'STEP OUT' : 'E: STEP OUT', bw = textW(label) + 10; if (button(W / 2 - bw / 2, H / 2 + 20, bw, 13, label)) wantUse = true; }
        } else text(who.name + ' STEPS OUT', W / 2, 3, PAL.w, 1);
        pauseButton(2, 14);
        setTouchBtns([]);
        return;
      }
      const slim = narrow(), top = slim ? 22 : 12, row2 = slim ? 13 : 3;
      rect(0, 0, W, top, 'rgba(12,13,24,0.8)');
      // (shorter bars in a narrow view, so the row clears the BUILD and BASE buttons)
      const bw = slim ? 16 : 20, o2x = 15 + bw, jx = o2x + (slim ? 39 : 40);
      text('{', 3, 3, PAL.r); bar(11, 3, bw, 6, pl.hp / 100, pl.hp < 35 ? PAL.r : PAL.g);
      if (breathable && pl.o2 >= o2Cap(st) - 0.01) text('AIR OK', o2x, 3, PAL.l);
      else { const low = pl.o2 < o2Cap(st) * 0.25; text('O2', o2x + 11, 3, low ? (Math.floor(time * 4) % 2 ? PAL.r : PAL.w) : PAL.a, 2); bar(o2x + 14, 3, bw, 6, pl.o2 / o2Cap(st), low ? PAL.r : PAL.a); }
      text('JET', jx + 17, 3, pl.jet < 20 && Math.floor(time * 4) % 2 ? PAL.r : PAL.o, 2); bar(jx + 20, 3, bw, 6, pl.jet / 100, pl.jet < 20 ? PAL.r : PAL.o);
      text(`PACK ${packN()}/${packCap(st)}`, slim ? 3 : 121, row2, packN() >= packCap(st) ? PAL.y : PAL.w);
      // thermometer: red = too hot for the suit, blue = too cold, yellow = getting close
      const [coldLim, hotLim] = suitRange(st);
      const bad = temp > hotLim || temp < coldLim, near = temp > hotLim - 10 || temp < coldLim + 10;
      if (!bad || Math.floor(time * 4) % 2) text(`${Math.round(temp)}C`, slim ? 70 : 166, row2, temp > hotLim ? PAL.r : temp < coldLim ? PAL.a : near ? PAL.y : PAL.w);
      const depth = Math.floor((pl.y + PH) / 8) - surface[Math.max(0, Math.min(TW - 1, Math.floor((pl.x + 3) / 8)))];
      // INFO: what this place is like (it used to be printed across the screen on landing)
      if (slim ? button(W - 32, 12, 30, 10, 'INFO', { on: ui === 'info' }) : button(W - 100, 1, 30, 10, 'INFO', { on: ui === 'info' })) ui = ui === 'info' ? 'none' : 'info';
      if (button(W - 68, 1, 34, 10, 'BUILD', { on: ui === 'build' })) ui = ui === 'build' ? 'none' : 'build';
      // GEAR: only with something to use (G)
      if (gearHeld().length && (slim ? button(W - 32, top + 2, 30, 10, 'GEAR', { on: ui === 'gear' }) : button(W - 132, 1, 30, 10, 'GEAR', { on: ui === 'gear' }))) ui = ui === 'gear' ? 'none' : 'gear';
      if (button(W - 32, 1, 30, 10, 'BASE', { on: ui === 'colony' })) ui = ui === 'colony' ? 'none' : 'colony';
      if (depth > 0) {
        // small down arrow + how deep you are: on the second HUD row, or under the buttons in a wide view
        const ax = slim ? 108 : W - 36, ay = slim ? row2 : top + 3;
        rect(ax + 2, ay, 1, 5, PAL.s); rect(ax, ay + 3, 5, 1, PAL.s); rect(ax + 1, ay + 4, 3, 1, PAL.s); rect(ax + 2, ay + 5, 1, 1, PAL.s);
        text(`${depth * 2}M`, ax + 8, ay, PAL.s, 0, !slim);
      }
      // a lost backpack that is out of sight shows at the edge of the view, the way to go for it
      for (const l of ps.lost ?? []) {
        const x = l.x - camX, y = l.y - camY;
        if (x >= 0 && x < W && y >= top + 8 && y < H) continue;
        if (Math.floor(time * 2) % 2) drawPack(Math.round(Math.max(5, Math.min(W - 6, x))), Math.round(Math.max(top + 24, Math.min(H - 4, y))));
      }
      // RESCUE: for when you are stuck. The same rescue as running out of health, without the wait.
      if (!panelOpen()) pauseButton(2, top + 2);
      if (!nearShip() && !panelOpen() && button(15, top + 2, 44, 11, 'RESCUE', { danger: true })) { ui = 'none'; rescue(); }
      const hudBottom = top + 15;
      // (the weather is no news more than five squares under the ground)
      if (depth > 5) { /* nothing */ }
      else if (stormOn) text(wxHurt ? def.weather + '!' : def.weather, W / 2, hudBottom + 2, wxHurt ? PAL.o : PAL.s, 1, true);
      else if (def.storm > 0 && stormT < 6 && Math.floor(time * 3) % 2) text(def.weather + ' COMING...', W / 2, hudBottom + 2, wxHurt ? PAL.y : PAL.s, 1, true);
      if (banner > 0 && ui === 'none') {
        // arrival: just where you are, plus anything that will hurt. The rest is behind the INFO button.
        const notes: [string, string][] = [[placeName, PAL.w], ...dangers()];
        let by = hudBottom + 14;
        for (const [msg, colr] of notes) for (const line of wrap(msg, W - 10)) { text(line, W / 2, by, colr, 1, true); by += LH + 1; }
        // how to move is spelled out on a first landing only, and only for fingers: which key does what is in the help
        if (st.stats.landings <= 1) {
          const help = controlTips().flatMap((l) => wrap(l, W - 8));
          help.forEach((l, i) => text(l, W / 2, H - 4 - (help.length - i) * (LH + 1), PAL.w, 1, true));
        }
      }
      if (ui === 'none') {
        const here = tileAt(Math.floor((pl.x + 3) / 8), Math.floor((pl.y + 4) / 8));
        const hint = nearShip() ? (tank() <= 0 ? 'CALL FOR A TOW' : 'BOARD THE LANDER') : here === T.PLANT ? 'PICK PLANT' : here === T.WATER && def.type !== 'toxic' ? 'COLLECT WATER' : petTarget() ? 'SAY HELLO' : atStruct() ? 'OPEN BASE' : sensorHere() !== undefined ? 'READ THE SENSOR' : '';
        // the prompt is a real button: click or tap it, or press E
        if (hint) { const label = (touch.on ? '' : 'E: ') + hint, w = textW(label) + 10; if (button(W / 2 - w / 2, H / 2 + 20, w, 13, label)) wantUse = true; }
      }

      if (ui === 'build') {
        // compact bar under the HUD so the building site stays visible; its cells shrink to fit a narrow view
        const n = STRUCT_IDS.length, bw = Math.min(34, Math.floor((W - 12) / n)), w = n * bw + 8, x = Math.floor((W - w) / 2), y = hudBottom + 2;
        const d = STRUCTS[STRUCT_IDS[buildSel]], ok = canAfford(d.cost), oneLine = textW(d.name) + textW(bagText(d.cost)) + 18 <= w;
        const cost = oneLine ? [] : wrap(bagText(d.cost), w - 12), desc = wrap(d.desc, w - 12), iy = y + 14 + cost.length * LH;
        panel(x, y, w, iy - y + 28 + desc.length * LH);
        text(d.name, x + 6, y + 4, PAL.w);
        if (oneLine) text(bagText(d.cost), x + w - 6, y + 4, ok ? PAL.l : PAL.o, 2);
        else cost.forEach((l, i) => text(l, x + 6, y + 13 + i * LH, ok ? PAL.l : PAL.o));
        STRUCT_IDS.forEach((s, i) => {
          const bx = x + 4 + i * bw, can = canAfford(STRUCTS[s].cost);
          if (hover(bx, iy, bw - 1, 24)) buildSel = i;
          rect(bx, iy, bw - 1, 24, i === buildSel ? PAL.b : PAL.n);
          outline(bx, iy, bw - 1, 24, i === buildSel ? PAL.a : PAL.e);
          draw(structSprite(s), bx + Math.floor((bw - 1 - 24) / 2), iy + 6);
          if (!can) rect(bx + 1, iy + 1, bw - 3, 22, 'rgba(26,28,44,0.6)');
          text(String(i + 1), bx + 2, iy + 1, PAL.y);
          if (clicked(bx, iy, bw - 1, 24)) build(s);
        });
        desc.forEach((l, i) => text(l, x + 6, iy + 27 + i * LH, PAL.s));
      }
      if (ui === 'colony') drawColony(W, H);
      if (ui === 'info') drawInfo(W, H);
      if (ui === 'scan') drawScan(W, H);
      if (ui === 'gear') {
        // the gear carried: one line each with how many, and a button (or its number) to use one here
        const held = gearHeld(), w = Math.min(150, W - 8), x = Math.floor((W - w) / 2), y = hudBottom + 2;
        if (!held.length) ui = 'none';
        else {
          let tipOf: GearId = held[0];
          held.forEach((id, i) => { if (hover(x + 3, y + 4 + i * 12, w - 6, 12)) tipOf = id; });
          const desc = wrap(GEAR[tipOf].desc, w - 12);
          panel(x, y, w, 8 + held.length * 12 + desc.length * LH + 4);
          held.forEach((id, i) => {
            const ry = y + 5 + i * 12;
            text(String(i + 1), x + 6, ry + 1, PAL.y);
            text(GEAR[id].name, x + 14, ry + 1, id === tipOf ? PAL.w : PAL.s);
            text('x' + gearOf(st, id), x + w - 40, ry + 1, PAL.l, 2);
            if (button(x + w - 36, ry, 30, 10, 'USE')) useGear(id);
          });
          desc.forEach((l, i) => text(l, x + 6, y + 7 + held.length * 12 + i * LH, PAL.s));
        }
      }

      if (flashT < FLASH) rect(0, 0, W, H, `rgba(200,30,45,${(0.3 * Math.sin((Math.PI * flashT) / FLASH)).toFixed(3)})`);

      setTouchBtns([]); // no buttons on a touch screen: it is all swipes, plus a second finger to shoot
    },
  };

  const lifeKey = (lf: { name: string }) => def.id.split('@')[0] + ':' + lf.name; // logged per planet, whichever site you met it at
  const panelOpen = () => ui === 'colony' || ui === 'info' || ui === 'scan';

  /** What a sonic sensor has found: the ground under it drawn small, a square to a dot, with a count of what is in it. */
  function drawScan(W: number, H: number) {
    const x0 = Math.max(0, scanAt - SCAN_W), x1 = Math.min(TW - 1, scanAt + SCAN_W);
    let top = TH; for (let tx = x0; tx <= x1; tx++) top = Math.min(top, surface[tx]);
    top = Math.max(0, top - 2);
    const rows = Math.min(TH, surface[scanAt] + SCAN_D) - top, cols = x1 - x0 + 1;
    const k = W >= 184 && H - 44 >= rows * 2 ? 2 : 1, mw = cols * k, mh = rows * k;
    // what is down there, counted
    const n: Partial<Record<ResId, number>> = {}; let lava = 0, water = 0, built = 0;
    for (let ty = top; ty < top + rows; ty++) for (let tx = x0; tx <= x1; tx++) {
      const t = tiles[ty * TW + tx], r = TILE_INFO[t]?.yields;
      if (t === T.LAVA) lava++; else if (t === T.WATER) water++; else if (t === T.RUIN || t === T.VAULT || t === T.RELIC) built++;
      else if (r) n[r] = (n[r] ?? 0) + 1;
    }
    const found: [string, string][] = RES_IDS.filter((r) => n[r]).map((r) => [`${RES[r].short} ${n[r]}`, RES[r].color] as [string, string]);
    if (water) found.push(['WATER', '#41a6f6']);
    if (lava) found.push(['LAVA', PAL.r]);
    if (built) found.push(['RUINS', PAL.y]);
    if (!found.length) found.push(['BARE ROCK', PAL.s]);
    const w = 8 + mw + 20 + 50 + 6, h = 18 + Math.max(mh, found.length * (LH + 1)) + 6, x = Math.floor((W - w) / 2), y = Math.max(2, Math.floor((H - h) / 2));
    gui.nav = true;
    panel(x, y, w, h, 'SONIC SCAN');
    if (button(x + w - 44, y + 2, 42, 11, 'CLOSE')) ui = 'none';
    const mx = x + 6, my = y + 18;
    rect(mx - 1, my - 1, mw + 2, mh + 2, PAL.d);
    for (let ty = 0; ty < rows; ty++) for (let tx = 0; tx < cols; tx++) {
      const t = tiles[(top + ty) * TW + x0 + tx], r = TILE_INFO[t]?.yields;
      const c = t === T.AIR || t === T.PLANT ? (top + ty < surface[x0 + tx] ? '#0c0d18' : '#1a1c2c') : t === T.LAVA ? PAL.r : t === T.WATER ? '#41a6f6'
        : t === T.RUIN ? '#8b6b2c' : t === T.VAULT || t === T.RELIC ? PAL.y : r ? RES[r].color : t === T.BEDROCK ? '#0c0d18' : t === T.HARD ? '#4a4e63' : '#333649';
      rect(mx + tx * k, my + ty * k, k, k, c);
    }
    // where the sensor stands and where she is; and how deep, down the side (a square is two metres)
    rect(mx + (scanAt - x0) * k, my + (surface[scanAt] - top - 1) * k, k, k, PAL.a);
    const ptx = Math.floor((pl.x + 3) / 8), pty = Math.floor((pl.y + 4) / 8);
    if (ptx >= x0 && ptx <= x1 && pty >= top && pty < top + rows && Math.floor(time * 3) % 2) rect(mx + (ptx - x0) * k, my + (pty - top) * k, k, k, PAL.w);
    for (let d = 25; surface[scanAt] - top + d < rows; d += 25) {
      const ly = my + (surface[scanAt] - top + d) * k;
      rect(mx + mw + 1, ly, 3, 1, PAL.s);
      text(d * 2 + 'M', mx + mw + 5, ly - 3, PAL.d);
    }
    found.forEach(([msg, c], i) => text(msg, mx + mw + 24, my + i * (LH + 1), c));
  }
  const placeName = (def.site ? def.site.label + ' ON ' : 'PLANET ') + def.name;
  const controlTips = () => touch.on
    ? ['SWIPE AND HOLD: SIDEWAYS TO WALK, UP TO FLY, DOWN TO DRILL', 'TOUCH WITH A SECOND FINGER TO SHOOT']
    : ['PAUSE THE GAME FOR HELP'];
  /** the things about this place that will hurt: shown on arrival and at the top of the INFO panel */
  const dangers = (): [string, string][] => {
    const [coldLim, hotLim] = suitRange(st), out: [string, string][] = [];
    if (def.tempC > hotLim || def.tempC < coldLim) out.push([`TOO ${def.tempC > hotLim ? 'HOT' : 'COLD'} FOR YOUR SUIT (SAFE ${coldLim}C TO ${hotLim}C)`, PAL.o]);
    if (vents.length) out.push(['ACTIVE VOLCANO NEARBY!', PAL.o]);
    const l = ps.lost?.[0];
    if (l) { const d = Math.round((l.x - pl.x - 3) / 4); out.push([Math.abs(d) < 6 ? 'YOUR LOST BACKPACK IS RIGHT HERE' : `YOUR LOST BACKPACK LIES ${Math.abs(d)}M TO THE ${d < 0 ? 'WEST' : 'EAST'}`, PAL.y]); }
    return out;
  };

  /** INFO: five tabs - this place, the mission, your gear, the local life, and the controls. */
  function drawInfo(W: number, H: number) {
    const slim = narrow(), w = Math.min(300, W - 4), inner = w - 12, h = Math.min(H - 16, slim ? 250 : 164);
    const x = Math.floor((W - w) / 2), y = Math.max(14, Math.floor((H - h) / 2)), bottom = y + h - 4;
    const [coldLim, hotLim] = suitRange(st);
    panel(x, y, w, h, 'INFO');
    gui.nav = true;
    if (button(x + w - 44, y + 2, 42, 11, 'CLOSE')) ui = 'none';
    const TABS = ['HERE', 'GOAL', 'GEAR', 'LIFE', 'HELP'], tw = Math.floor((inner - 8) / TABS.length);
    TABS.forEach((t, i) => { if (button(x + 6 + i * (tw + 2), y + 15, tw, 12, t, { on: infoTab === i, def: infoTab === i })) { sfx('ui'); if (i === 4) push(pauseMode('help', 'planet')); else infoTab = i; } });
    let ry = y + 32;
    // a paragraph of wrapped lines; stops at the bottom of the panel
    const para = (msg: string, colr: string, indent = 0) => {
      for (const l of wrap(msg, inner - indent)) { if (ry + 7 > bottom) return; text(l, x + 6 + indent, ry, colr); ry += LH; }
    };
    if (infoTab === 0) {
      // ---- this place
      const tempCol = temp > hotLim || temp < coldLim ? PAL.o : PAL.l;
      para(placeName, PAL.w);
      for (const [msg, colr] of dangers()) para(msg, colr);
      if (slim) {
        para('WORLD: ' + def.type.toUpperCase(), PAL.s);
        para(`CLIMATE: ${def.temp}, ${def.tempC}C`, PAL.s);
        para(`NOW: ${Math.round(temp)}C. SUIT SAFE ${coldLim}C TO ${hotLim}C`, tempCol);
        para(`GRAVITY: ${def.gravity}G`, PAL.s);
        para('AIR: ' + def.atmo.toUpperCase(), breathable ? PAL.l : PAL.o);
        para('WEATHER: ' + def.weather, PAL.s);
      } else {
        para(`WORLD: ${def.type.toUpperCase()}   GRAVITY: ${def.gravity}G   WEATHER: ${def.weather}`, PAL.s);
        para(`CLIMATE: ${def.temp}, ${def.tempC}C   AIR: ${def.atmo.toUpperCase()}`, breathable ? PAL.s : PAL.o);
        para(`NOW: ${Math.round(temp)}C. YOUR SUIT IS SAFE FROM ${coldLim}C TO ${hotLim}C`, tempCol);
      }
      if (def.volcanic > 0 && !vents.length) para('THIS WORLD IS VOLCANIC', PAL.o);
      if (def.worms) para('TREMORS: SOMETHING VERY BIG LIVES IN THE GROUND HERE', PAL.r);
      const depth = Math.floor((pl.y + PH) / 8) - surface[Math.max(0, Math.min(TW - 1, Math.floor((pl.x + 3) / 8)))];
      para(depth > 0 ? `YOU ARE ${depth * 2}M UNDERGROUND` : 'YOU ARE ON THE SURFACE', PAL.s);
      para(ps.structs.length ? `YOUR BASE HERE: ${ps.structs.length} BUILDING${ps.structs.length > 1 ? 'S' : ''}, ${colonists(st, def.id).length} CREW` : 'NO BASE HERE YET', PAL.s);
    } else if (infoTab === 1) {
      // ---- the mission: every objective, ticked off as it is done (they can be done in any order)
      const last = OBJECTIVES.length - 1, done = st.objDone.filter((i) => i < last).length;
      para(`MISSION: ${done} OF ${last} DONE. EACH PAYS 50 CREDITS`, PAL.w);
      ry += 3;
      OBJECTIVES.forEach((o, i) => {
        const isDone = st.objDone.includes(i), now = i === st.obj;
        if (i === last && done < last) return; // the open-ended one shows once the rest are finished
        para((isDone ? '* ' : now ? '> ' : '- ') + o, isDone ? PAL.d : now ? PAL.y : PAL.s);
      });
    } else if (infoTab === 2) {
      // ---- the astronaut's gear, with what each level actually gives
      const gun = zapper(st);
      const rows: [PartId, string][] = [
        ['drill', `${Math.round(drillSpeed(st) * 100)}% SPEED`],
        ['zapper', hasZapper(st) ? `${(1 / gun.cd).toFixed(1)}/S  REACH ${Math.round(gun.reach / 8)}  HIT ${gun.dmg}` : 'NONE YET'],
        ['jetpack', `${(100 / jetBurn(st)).toFixed(1)}S BURST`],
        ['suit', `${coldLim}C TO ${hotLim}C, ${o2Cap(st)}S AIR, LAMP ${lampRange(st)}`],
      ];
      for (const [p, stat] of rows) {
        text(PARTS[p].name, x + 6, ry, PAL.y);
        for (let k = 0; k < MAX_PART; k++) rect(x + 54 + k * 6, ry, 5, 7, k < st.ship.parts[p] ? PAL.l : PAL.e);
        if (slim) { ry += 9; para(stat, PAL.w, 8); ry += 2; }
        else { text(stat, x + 86, ry, PAL.w); ry += 10; }
      }
      ry += 2;
      para(`BACKPACK: ${packN()}/${packCap(st)}   SHIP CARGO: ${cargoUsed(st)}/${cargoCap(st)}`, PAL.s);
      if (gearHeld().length) para('CARRIED (G): ' + gearHeld().map((id) => `${gearOf(st, id)} ${GEAR[id].name}`).join(', '), PAL.s);
      para('BETTER GEAR IS SOLD AT A STATION SHIPYARD', PAL.d);
    } else if (infoTab === 3) {
      // ---- the creatures of this world that you have logged, each with its picture
      const shown = faunaOf(def), kinds = shown.filter((f, i) => shown.findIndex((q) => q.name === f.name) === i), seen = kinds.filter((f) => st.lifeLog.includes(lifeKey(f)));
      if (!kinds.length) para('NO LIFE HERE', PAL.s);
      else {
        para(`${seen.length} OF ${kinds.length} LIFE FORMS LOGGED HERE`, PAL.w);
        if (seen.length < kinds.length) para('STAND CLOSE TO A CREATURE TO LOG IT', PAL.d);
        ry += 3;
      }
      for (const lf of seen) {
        if (ry + 12 > bottom) break;
        const sp = creatureSprite(lf, Math.floor(time * 3) % 2, false), top = ry;
        draw(sp, x + 6 + Math.floor((16 - sp.width) / 2), ry);
        const title = `${lf.name} (${lf.temper.toUpperCase()})`, tCol = lf.temper === 'hostile' ? PAL.r : lf.temper === 'territorial' ? PAL.y : PAL.l;
        if (slim) { para(title, tCol, 20); para(ALIENS[lf.kind].does, PAL.s, 20); }
        else {
          // a wide panel is short: name and description run on as one paragraph, with the name picked out in colour
          para(`${title}: ${ALIENS[lf.kind].does}`, PAL.s, 20);
          text(title + ':', x + 26, top, tCol);
        }
        ry = Math.max(ry, top + sp.height + 1) + 3;
      }
    }
  }

  function drawColony(W: number, H: number) {
    const slim = narrow();
    const w = Math.min(316, W - 4), h = slim ? H - 18 : Math.min(164, H - 16), x = Math.floor((W - w) / 2), y = 14, inner = w - 12;
    const info = colonyInfo(st, def, ps, stormOn);
    panel(x, y, w, h, 'BASE ON ' + def.name);
    gui.nav = true; // the base panel freezes the astronaut, so the arrows are free to pick buttons
    if (button(x + w - 44, y + 2, 42, 11, 'CLOSE')) ui = 'none';
    if (!ps.structs.length) {
      wrap(touch.on ? 'NO BUILDINGS YET. BUILD A HABITAT FIRST.' : 'NO BUILDINGS YET. PRESS B AND BUILD A HABITAT.', inner).forEach((l, i) => text(l, x + 8, y + 22 + i * LH, PAL.w));
      return;
    }
    let ry = y + 17;
    const rate = (n: number) => (n >= 0 ? '+' : '') + n.toFixed(1) + '/M';
    // the vital signs: two to a line normally, one to a line in a narrow view
    const stats: [string, string][] = [
      [`| POWER ${info.supply.toFixed(1)}/${info.demand}`, info.ratio < 1 ? PAL.r : PAL.y],
      [info.needsAir ? `AIR ${Math.floor(ps.air)}/${info.airCap} ${rate(info.rates.air)}` : 'AIR: BREATHABLE', info.needsAir && ps.air <= 0 ? PAL.r : PAL.a],
      [`WATER ${Math.floor(ps.store.water ?? 0)} ${rate(info.rates.water)}`, PAL.c],
      [`FOOD ${Math.floor(ps.store.food ?? 0)} ${rate(info.rates.food)}`, PAL.P],
    ];
    stats.forEach(([msg, colr], i) => {
      text(msg, x + 6 + (slim ? 0 : (i % 2) * 104), ry, colr);
      if (slim || i % 2) ry += 9;
    });
    text(`BEDS ${info.pop}/${info.beds}`, x + w - 6, ry - 9, PAL.s, 2);
    const ores = RES_IDS.filter((r) => r !== 'water' && r !== 'food' && Math.floor(ps.store[r] ?? 0) > 0);
    // what is in store: as much as fits on two lines
    const store = `STORE ${Math.floor(bagTotal(ps.store))}/${info.storeCap}: ` + (ores.length ? ores.map((r) => `${Math.floor(ps.store[r]!)} ${RES[r].short}`).join(', ') : 'NO ORE YET');
    const storeLines = wrap(store, inner);
    const maxLines = slim ? 3 : 2; // a narrow panel is tall: room for one more line
    storeLines.slice(0, maxLines).forEach((l, i) => text(i === maxLines - 1 && storeLines.length > maxLines ? l.slice(0, -3) + '...' : l, x + 6, ry + i * LH, PAL.w));
    ry += Math.min(maxLines, storeLines.length) * LH + 1;
    const half = Math.floor((inner - 4) / 2);
    if (button(x + 6, ry, slim ? inner : 86, 12, 'ORE > SHIP', { off: !ores.length })) {
      for (const r of ores) { const n = addCargo(st, r, Math.floor(ps.store[r]!)); ps.store[r] = ps.store[r]! - n; }
      sfx('good');
      if (cargoUsed(st) >= cargoCap(st)) toast('SHIP CARGO IS FULL', PAL.y);
    }
    if (slim) ry += 14;
    for (const [i, r] of (['food', 'water'] as ResId[]).entries()) {
      if (button(slim ? x + 6 + i * (half + 4) : x + 96 + i * 72, ry, slim ? half : 70, 12, `+5 ${r.toUpperCase()}`, { off: Math.floor(st.cargo[r] ?? 0) < 1 || bagTotal(ps.store) >= info.storeCap })) {
        const n = Math.min(5, Math.floor(st.cargo[r] ?? 0));
        st.cargo[r] = (st.cargo[r] ?? 0) - n; ps.store[r] = (ps.store[r] ?? 0) + n;
        sfx('ui');
      }
    }
    ry += 16;
    for (const l of wrap('CREW: SEND THEM TO THE BASE AND GIVE THEM A JOB', inner)) { text(l, x + 6, ry, PAL.s); ry += LH; }
    ry += 1;
    const jobs: Struct[] = ps.structs.filter((s) => STRUCTS[s.type].skill);
    const pitch = slim ? 23 : 15;
    for (const c of st.crew) {
      if (c.loc !== 'ship' && c.loc !== def.id) continue;
      if (ry > y + h - pitch - 1) break;
      if (slim) {
        // narrow: name and buttons on one line, level and the three base skills underneath
        draw(portrait(c), x + 6, ry);
        text(c.name, x + 21, ry + 2, PAL.w);
        text(`L${c.level}  ` + (['engineer', 'miner', 'botany'] as const).map((k) => SKILL_SHORT[k] + c.skills[k]).join(' '), x + 21, ry + 13, PAL.s);
      } else crewRow(c, x + 6, ry, w - 132, ['engineer', 'miner', 'botany']);
      const here = c.loc === def.id;
      // (whoever is out exploring cannot be posted to the base from here, and the captain always stays with the ship)
      if (c.id === who.id) text(slim ? 'YOU' : 'THAT IS YOU', x + w - 6, ry + 3, PAL.d, 2);
      else if (c.id === 0) text(slim ? 'SHIP' : 'STAYS ABOARD', x + w - 6, ry + 3, PAL.d, 2);
      else {
        const jw = slim ? 58 : 70, lw = slim ? 32 : 44;
        if (button(x + w - 10 - jw - lw, ry, lw, 12, here ? 'BASE' : 'SHIP', { on: here, off: !here && info.pop >= info.beds })) {
          c.loc = here ? 'ship' : def.id; c.job = ''; sfx('ui');
        }
        if (here) {
          const cur = jobs.find((s) => String(s.id) === c.job);
          if (button(x + w - 6 - jw, ry, jw, 12, cur ? STRUCTS[cur.type].name.split(' ')[0] : 'NO JOB', { color: cur ? PAL.y : PAL.s })) {
            const free = jobs.filter((s) => !colonists(st, def.id).some((o) => o !== c && o.job === String(s.id)));
            const next = free[free.findIndex((s) => String(s.id) === c.job) + 1];
            c.job = next ? String(next.id) : '';
            sfx('ui');
          }
        }
      }
      ry += pitch;
    }
  }

  return self;
}

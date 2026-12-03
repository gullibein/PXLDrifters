// Mode A: top-down space flight inside one star system. Rotate + thrust with real momentum.
import { g, view, rect, draw, rotated, big, text, textMid, textW, wrap, button, clicked, bar, PAL, outline } from '../core/gfx';
import { down, pressed, setTouchBtns, touch, gest } from '../core/input';
import { sfx } from '../core/audio';
import { hash2 } from '../core/rng';
import { game, Mode, push, toast, save, progress } from '../game';
import { planetPos, PlanetDef, AsteroidDef, PirateDef, siteFromKey } from '../gen';
import { addCargo, cargoCap, cargoUsed, maxHull, maxFuel, sysSave, shipCrew, giveXp, weaponBays, shieldTime, shieldRecharge, reloadRate } from '../state';
import { ResId, OBJECTIVES, WEAPONS, WeaponId, Weapon, AUGMENTS, Skill } from '../data';
import { shipFacing, pirateFacing, wreckSprite, stationSprite, planetSprite, starSprite, asteroidSprite, resIcon } from '../art';
import { galaxyMap, shipScreen, dialog } from './screens';
import { stationMode } from './station';
import { planetMode } from './planet';
import { descentMode } from './descent';
import { wreckEvent, pirateEvent, shipLost } from '../events';

interface Ast { def: AsteroidDef; x: number; y: number; hp: number; rot: number }
/** hailed = it has made its demand; hostile = it is shooting. burn / emp / ion = seconds of each effect left. */
interface Pirate {
  def: PirateDef; x: number; y: number; vx: number; vy: number; angle: number; calm: number;
  hp: number; hailed: boolean; hostile: boolean; guns: WeaponId[]; cds: number[]; shield: number; shieldCd: number;
  burn: number; emp: number; ion: number; flash: number; strafe: number;
  /**
   * How it fights: it closes in, winds up (a glow and an aim line give you time to react), fires a burst along
   * the line it locked, flies on past, and takes a moment to come about - tail toward you. A perfectly timed
   * block of its attack staggers it. pt = seconds left in the phase; gun = which of its weapons this attack uses.
   */
  phase: 'close' | 'windup' | 'burst' | 'pass' | 'recover' | 'stagger'; pt: number; gun: number; fired: number;
}
/** Anything fired: a bullet, a missile, a mine waiting, or the flash of a beam (x2, y2 = where the beam ends). */
interface Shot { x: number; y: number; vx: number; vy: number; t: number; life: number; w: WeaponId; fromP: boolean; kind: Weapon['kind'] | 'bomblet' | 'beam'; dmg: number; x2?: number; y2?: number; by?: Pirate }
interface Pickup { x: number; y: number; vx: number; vy: number; res: ResId; t: number }
interface Part { x: number; y: number; vx: number; vy: number; t: number; c: string }

let asts: Ast[] = [], pirates: Pirate[] = [], pickups: Pickup[] = [], shots: Shot[] = [], parts: Part[] = [];
// the player's side of a fight: the weapon bay in use, each bay's reload, the cannon's heat, the shield's charge,
// and how long the ship stays on fire / knocked out by EMP / slowed by ion
let sel = 0, wcd = [0, 0, 0, 0], heat = 0, hot = false, idle = 9, shE = 1, shLock = false, shOn = false, pBurn = 0, pEmp = 0, pIon = 0, hurtT = 0, wrecked = '';
// A block is PERFECT when the shield went up no more than this long before the hit (and had been down a while
// first, so it cannot be had by hammering the key): it stops anything, costs nothing and staggers the attacker.
const PERFECT = 0.3;
let shUpT = 9, shDownT = 9, perfectOK = false, perfectT = 0, perfects = 0;
// boost: a kick along the nose on a double tap of thrust; one charge, refilled faster by a better engine
let boostE = 1, boostT = 0, lastTap = -9;
// the battle view: in a fight the view moves in close (everything twice the size), and the small rocks that
// drift everywhere but are too small to see from further off come into view
let zoom = 1, cut = 0, calmT = 9;
let pebblesGone = new Set<string>();
const PEBBLE_CELL = 34;
/** the small rock (if any) in one cell of space: where it is and how big */
const pebbleIn = (cx: number, cy: number): { x: number; y: number; r: number; key: string } | null => {
  const seed = game.sys.def.seed + 977, key = cx + ',' + cy;
  if (hash2(seed, cx, cy) > 0.38 || pebblesGone.has(key)) return null;
  return { x: (cx + 0.15 + hash2(seed + 1, cx, cy) * 0.7) * PEBBLE_CELL, y: (cy + 0.15 + hash2(seed + 2, cx, cy) * 0.7) * PEBBLE_CELL, r: 1.5 + hash2(seed + 3, cx, cy) * 1.5, key };
};
/** the small rock touching a point, if there is one (only in the battle view: from further off they are dust) */
const pebbleAt = (x: number, y: number, pad = 0) => {
  if (zoom < 2) return null;
  const cx = Math.floor(x / PEBBLE_CELL), cy = Math.floor(y / PEBBLE_CELL);
  for (let j = cy - 1; j <= cy + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) { const pb = pebbleIn(i, j); if (pb && Math.hypot(pb.x - x, pb.y - y) < pb.r + pad) return pb; }
  return null;
};
const PIRATE_HP = [10, 16, 22, 30, 40];
const PIRATE_GUNS: WeaponId[][] = [['cannon'], ['cannon', 'missile'], ['laser', 'flame'], ['laser', 'homing', 'ion'], ['emp', 'torpedo', 'laser']];
const pirateLevel = (p: Pirate) => Math.max(0, Math.min(4, p.def.level));
const mkPirate = (def: PirateDef, hostile = false, guns?: WeaponId[]): Pirate => {
  const lv = Math.max(0, Math.min(4, def.level)), g = guns ?? PIRATE_GUNS[lv];
  return { def, x: def.x, y: def.y, vx: 0, vy: 0, angle: 0, calm: 0, hp: PIRATE_HP[lv], hailed: hostile, hostile, guns: g, cds: g.map(() => 1 + Math.random() * 2), shield: 0, shieldCd: 3, burn: 0, emp: 0, ion: 0, flash: 0, strafe: Math.random() < 0.5 ? 1 : -1, phase: 'close', pt: 0, gun: 0, fired: 0 };
};
game.dbg.fightState = () => ({ sel, heat, hot, shE, shOn, shLock, pBurn, pEmp, pIon, zoom, boostE, perfects, shots: shots.length, incoming: shots.filter((q) => !q.fromP && q.kind !== 'beam').map((q) => ({ x: q.x, y: q.y, vx: q.vx, vy: q.vy })), pirates: pirates.map((p) => ({ x: p.x, y: p.y, vx: p.vx, vy: p.vy, angle: p.angle, phase: p.phase, pt: p.pt, hp: p.hp, hostile: p.hostile, lv: p.def.level, burn: p.burn, emp: p.emp, ion: p.ion, shield: p.shield })) });
/** A practice fight: clear the area and set one enemy ship, with the weapons given, on the player. */
export function arenaFoe(guns: WeaponId[], level: number) {
  const sh = game.st.ship, a = Math.random() * 6.28;
  asts = []; pickups = []; shots = [];
  pirates = [mkPirate({ i: -1, x: sh.x + Math.cos(a) * 90, y: sh.y + Math.sin(a) * 60, level }, true, guns)];
}
/** A pirate that turns up shooting (a trap sprung, a bluff called). */
export function ambush(level: number) {
  const sh = game.st.ship, a = Math.random() * 6.28;
  pirates.push(mkPirate({ i: -1, x: sh.x + Math.cos(a) * 190, y: sh.y + Math.sin(a) * 190, level }, true));
  toast('PIRATES ATTACK!', PAL.r);
}
let loadedSys = -1, fireCd = 0, bumpCd = 0, banner = 0, scoopCd = 0, autosave = 0, edgeWarn = 0;
let prompt: { label: string; act: () => void } | null = null;

function loadSystem() {
  const sys = game.sys, ss = sysSave(game.st, sys.def.id);
  asts = sys.asteroids.filter((a) => !ss.ast.includes(a.i)).map((a) => ({ def: a, x: Math.cos(a.ang) * a.r, y: Math.sin(a.ang) * a.r, hp: a.size * 2, rot: a.rot }));
  pirates = sys.pirates.filter((p) => !ss.pirates.includes(p.i)).map((p) => mkPirate(p));
  pickups = []; shots = []; parts = [];
  wcd = [0, 0, 0, 0]; heat = 0; hot = false; shE = 1; shLock = shOn = false; pBurn = pEmp = pIon = 0; wrecked = '';
  boostE = 1; boostT = 0; zoom = 1; cut = 0; calmT = 9; pebblesGone = new Set();
  loadedSys = sys.def.id;
  banner = 4;
}

/** Put the ship just outside a body so it does not instantly re-trigger a landing. */
export function placeShipNear(x: number, y: number, dist: number) {
  const sh = game.st.ship, a = Math.atan2(y, x);
  sh.x = x + Math.cos(a) * dist; sh.y = y + Math.sin(a) * dist; sh.vx = 0; sh.vy = 0;
}
export function resetSpace() {
  loadedSys = -1;
}

// ---------------------------------------------------------------- orbits
// Fly into a planet or a station and the ship settles into orbit round it. Landing, docking and gas scooping
// are done from orbit; thrusting leaves it.
type OrbitRef = { kind: 'planet' | 'station'; i: number };
/** How fast the ship goes round, in pixels a second along the orbit. */
const ORBIT_V = 30;
/** A body's gravity reaches this far beyond its orbit; a ship inside that is slower than CAPTURE_SPEED (and not thrusting) is drawn into orbit. */
const GRAVITY_REACH = 40, CAPTURE_SPEED = 80; // (the reach is measured from the outside of the orbit band)
/** how fast a body itself is moving round its star */
const bodyVel = (b: { orbitR: number; phase: number; speed: number }, time: number) => { const a = b.phase + b.speed * time; return { x: -Math.sin(a) * b.orbitR * b.speed, y: Math.cos(a) * b.orbitR * b.speed }; };
const orbitBodyOf = (o: OrbitRef) => (o.kind === 'station' ? game.sys.station : game.sys.planets[o.i]) ?? null;
/** An orbit can be anywhere in this band round a body: a slow arrival circles close in, a faster one further out. */
const orbitBand = (o: OrbitRef): [number, number] => { const lo = o.kind === 'station' ? 30 : game.sys.planets[o.i].radius + 10; return [lo, lo + 36]; };
/** the size of the circle a ship is on (or, for one put straight into orbit, a middling one) */
const orbitRadius = (o: OrbitRef & { R?: number }) => o.R ?? orbitBand(o)[0] + 12;
let orbitPut: { x: number; y: number } | null = null; // where the orbit last put the ship (if it is elsewhere, something moved it)
let camK = 0, camRef: OrbitRef | null = null; // the view slides from the ship to the body it orbits, and back
let easeTo: (OrbitRef & { R: number; V: number }) | null = null; // the circle a ship being eased in is heading for
let escaping: OrbitRef | null = null; // the body whose orbit was just broken: its gravity lets the ship go until it is clear
let easeK = 0; // how far into being eased into an orbit the ship is (the view starts to slide across with it)
let tooFast = false; // inside a gravity field but moving too fast to be caught (the HUD says so)
let flownT = 0; // seconds of free flight this session (the how-to-fly tips show for the first few)
/** Put the ship straight into orbit (after a launch, an undocking, a tow...). */
export function orbitBody(kind: 'planet' | 'station', i: number) {
  const st = game.st, ref = { kind, i }, body = orbitBodyOf(ref);
  if (!body) { st.orbit = null; return; }
  const c = planetPos(body, st.time), r = orbitRadius(ref);
  st.orbit = { kind, i, a: -Math.PI / 2, r, dir: 1, w: ORBIT_V / r, R: r, v: ORBIT_V };
  st.ship.x = c.x; st.ship.y = c.y - r; st.ship.vx = st.ship.vy = 0;
  orbitPut = null; escaping = null;
}

function puff(x: number, y: number, n: number, c: string, sp = 40) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.28, v = Math.random() * sp;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0.3 + Math.random() * 0.4, c });
  }
}

/** Radians turned per screen point of sideways swipe (finger travel, whatever the zoom): about a third of a turn for a thumb-length swipe. */
const SWIPE_TURN = 0.012;
/** Fuel burned per second of main-engine thrust (braking burns half). Coasting is free. */
const FUEL_BURN = 0.07;
let cargoFullShown = false; // the "cargo full" notice shows once each time the bay fills up

// ---------------------------------------------------------------- fighting
/** the best skill among crew posted to a ship station (helm, shields, weapons, engines) */
const posted = (job: string, skill: Skill) => shipCrew(game.st).reduce((m, c) => (c.job === job ? Math.max(m, c.skills[skill]) : m), 0);
const AST_R = [0, 5, 7, 10];

/** An asteroid takes a hit; when it breaks it sheds its ore. */
function hitAst(a: Ast, dmg: number) {
  if (dmg <= 0 || a.hp <= 0) return;
  a.hp -= dmg;
  if (a.hp > 0) return;
  sysSave(game.st, game.sys.def.id).ast.push(a.def.i);
  puff(a.x, a.y, 12, '#9a8c8c', 60);
  sfx('boom');
  const n = a.def.size + (Math.random() < 0.4 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const an = Math.random() * 6.28;
    pickups.push({ x: a.x, y: a.y, vx: Math.cos(an) * 25, vy: Math.sin(an) * 25, res: Math.random() < 0.75 ? a.def.ore : 'iron', t: 40 });
  }
}

function killPirate(p: Pirate) {
  const st = game.st, lv = pirateLevel(p), cr = 50 + lv * 45 + Math.floor(Math.random() * 30);
  if (p.def.i >= 0) sysSave(st, game.sys.def.id).pirates.push(p.def.i);
  pirates = pirates.filter((q) => q !== p);
  puff(p.x, p.y, 26, PAL.o, 90); puff(p.x, p.y, 12, PAL.y, 50);
  sfx('boom');
  st.credits += cr;
  for (let i = 0; i < 2 + lv; i++) { const an = Math.random() * 6.28; pickups.push({ x: p.x, y: p.y, vx: Math.cos(an) * 30, vy: Math.sin(an) * 30, res: i === 0 && lv >= 2 ? 'uranium' : i === 1 && lv >= 1 ? 'titanium' : 'scrap', t: 40 }); }
  for (const c of shipCrew(st)) if (giveXp(c, 20 + lv * 10)) toast(c.name + ' LEVELLED UP!', PAL.l);
  if (st.arena) { game.arenaEnd?.(true); return; }
  toast(`PIRATE DESTROYED! +${cr} CREDITS`, PAL.y);
  st.stats.kills++;
  progress();
}

/**
 * A weapon lands on a pirate, or (who = null) on you; by = the pirate that fired it.
 * A pirate hit from behind, or while staggered, is EXPOSED: half as much damage again, and its shield does not count.
 * Your own shield stops some kinds of damage and halves the rest - but a perfectly timed block stops anything.
 */
function strike(who: Pirate | null, id: WeaponId, dmg: number, by?: Pirate) {
  const w = WEAPONS[id], st = game.st, sh = st.ship;
  let k = 1; // how much gets through
  if (who) {
    who.hostile = who.hailed = true; who.calm = 0;
    // from behind = the blow travels the way the pirate is pointing
    const d = Math.hypot(who.x - sh.x, who.y - sh.y) || 1, rear = ((who.x - sh.x) / d) * Math.cos(who.angle) + ((who.y - sh.y) / d) * Math.sin(who.angle) > 0.45;
    const exposed = rear || who.phase === 'stagger';
    if (exposed) { k = 1.5; puff(who.x, who.y, 7, PAL.y, 60); }
    else if (who.shield > 0 && w.kind !== 'torpedo') { if (w.type === 'kinetic') { puff(who.x, who.y, 5, PAL.a); sfx('zap'); return; } k = 0.5; }
    who.hp -= dmg * k; who.flash = exposed ? 0.25 : 0.15;
    if (w.type === 'fire') who.burn = 4 * k;
    if (w.type === 'emp') { who.emp = 3 * k; who.shield = 0; }
    if (w.type === 'ion') { who.ion = 3 * k; who.shield = 0; who.shieldCd += 2; }
    sfx('hit');
    if (who.hp <= 0) killPirate(who);
    return;
  }
  if (shOn && perfectOK && shUpT <= PERFECT) {
    // a perfect block: nothing gets through, the shield is as good as new, and whoever fired is knocked off balance
    puff(sh.x, sh.y, 14, PAL.a, 80); puff(sh.x, sh.y, 6, PAL.w, 50);
    sfx('good');
    shE = 1; shLock = false; perfectT = 0.7; perfects++;
    if (by && pirates.includes(by)) { by.phase = 'stagger'; by.pt = 1.6; by.shield = 0; }
    return;
  }
  if (shOn) {
    const stops = w.type === 'kinetic' || st.augments.some((a) => AUGMENTS[a].stops.includes(w.type));
    // (a torpedo goes straight through a plain shield; blast plating takes half of it)
    if (w.kind === 'torpedo') k = stops ? 0.5 : 1;
    else if (stops) { puff(sh.x, sh.y, 6, PAL.a); sfx('zap'); return; }
    else k = 0.5;
  }
  sh.hull -= dmg * k; hurtT = 0.3;
  if (w.type === 'fire') pBurn = 4 * k;
  if (w.type === 'emp') { pEmp = 2.5 * k; shOn = false; }
  if (w.type === 'ion') { pIon = 3 * k; shE = 0; shLock = true; shOn = false; }
  if (dmg * k > 0) sfx('hit');
  if (sh.hull <= 0) wrecked = 'The pirates shot your ship to bits.';
}

/** An explosion: everything of the other side within reach is hit, and rocks too. */
function blast(x: number, y: number, r: number, id: WeaponId, dmg: number, fromP: boolean, by?: Pirate) {
  puff(x, y, 14, PAL.o, 70); puff(x, y, 6, PAL.y, 40);
  sfx('boom');
  for (const a of asts) if (Math.hypot(a.x - x, a.y - y) < r + AST_R[a.def.size]) hitAst(a, dmg);
  if (fromP) { for (const p of [...pirates]) if (Math.hypot(p.x - x, p.y - y) < r + 9) strike(p, id, dmg); }
  else if (Math.hypot(game.st.ship.x - x, game.st.ship.y - y) < r + 7) strike(null, id, dmg, by);
}

/** Fire a weapon from (x, y) along `ang`. (vx, vy) = how fast whoever fired it is moving. */
function launch(id: WeaponId, x: number, y: number, ang: number, fromP: boolean, vx: number, vy: number, by?: Pirate) {
  const w = WEAPONS[id], sh = game.st.ship;
  const shot = (a: number, kind: Shot['kind'], speed = w.speed, life = w.life, dmg = w.dmg) => shots.push({ x, y, vx: vx + Math.cos(a) * speed, vy: vy + Math.sin(a) * speed, t: 0, life, w: id, fromP, kind, dmg, by });
  if (w.kind === 'spread') for (let k = -2; k <= 2; k++) shot(ang + k * 0.14, 'shot');
  else if (w.kind === 'mine') shots.push({ x: x - Math.cos(ang) * 16, y: y - Math.sin(ang) * 16, vx: vx * 0.3, vy: vy * 0.3, t: 0, life: w.life, w: id, fromP, kind: 'mine', dmg: w.dmg, by });
  else if (w.kind === 'rail') {
    // straight to the first thing in the way, at once
    let ex = x, ey = y;
    for (let d = 0; d < 260; d += 4) {
      ex = x + Math.cos(ang) * d; ey = y + Math.sin(ang) * d;
      const rock = asts.find((a) => Math.hypot(a.x - ex, a.y - ey) < AST_R[a.def.size]);
      if (rock) { hitAst(rock, w.dmg); break; }
      if (fromP) { const p = pirates.find((q) => Math.hypot(q.x - ex, q.y - ey) < 9 / zoom); if (p) { strike(p, id, w.dmg); break; } }
      else if (Math.hypot(sh.x - ex, sh.y - ey) < 7 / zoom) { strike(null, id, w.dmg, by); break; }
    }
    shots.push({ x, y, vx: 0, vy: 0, t: 0, life: w.life, w: id, fromP, kind: 'beam', dmg: 0, x2: ex, y2: ey });
  } else if (w.kind === 'arc') {
    // lightning to the nearest ship, jumping on to up to two more close behind it
    let fx = x, fy = y, reach = 150;
    const done = new Set<Pirate>();
    for (let n = 0; n < (fromP ? 3 : 1); n++) {
      const t = fromP ? pirates.filter((p) => !done.has(p) && Math.hypot(p.x - fx, p.y - fy) < reach).sort((p, q) => Math.hypot(p.x - fx, p.y - fy) - Math.hypot(q.x - fx, q.y - fy))[0] : null;
      const tx = fromP ? t?.x : sh.x, ty = fromP ? t?.y : sh.y;
      if (tx === undefined || ty === undefined || (!fromP && Math.hypot(sh.x - fx, sh.y - fy) > reach)) break;
      shots.push({ x: fx, y: fy, vx: 0, vy: 0, t: 0, life: w.life, w: id, fromP, kind: 'beam', dmg: 0, x2: tx, y2: ty });
      if (t) { done.add(t); strike(t, id, w.dmg); } else strike(null, id, w.dmg, by);
      fx = tx; fy = ty; reach = 90;
    }
    if (fx === x && fy === y) shots.push({ x, y, vx: 0, vy: 0, t: 0, life: w.life, w: id, fromP, kind: 'beam', dmg: 0, x2: x + Math.cos(ang) * 40, y2: y + Math.sin(ang) * 40 }); // nothing in reach: it fizzles
  } else shot(ang, w.kind);
}

/** Move everything that has been fired, and see what it hits. */
function stepShots(dt: number) {
  const sh = game.st.ship, born: Shot[] = [];
  for (const s of shots) {
    s.t += dt;
    if (s.kind === 'beam') continue;
    const w = WEAPONS[s.w];
    const boom = s.kind === 'missile' || s.kind === 'homing' || s.kind === 'torpedo' || s.kind === 'bomblet' || s.kind === 'mine';
    const end = () => { s.t = s.life + 1; };
    if (s.kind === 'homing') {
      // turn toward the nearest target
      const t = s.fromP ? [...pirates].sort((p, q) => Math.hypot(p.x - s.x, p.y - s.y) - Math.hypot(q.x - s.x, q.y - s.y))[0] : sh;
      if (t) {
        const cur = Math.atan2(s.vy, s.vx), want = Math.atan2(t.y - s.y, t.x - s.x), turn = Math.max(-3 * dt, Math.min(3 * dt, Math.atan2(Math.sin(want - cur), Math.cos(want - cur))));
        const sp = Math.hypot(s.vx, s.vy); s.vx = Math.cos(cur + turn) * sp; s.vy = Math.sin(cur + turn) * sp;
      }
    } else if (s.kind === 'missile' || s.kind === 'torpedo') { s.vx *= 1 + 0.7 * dt; s.vy *= 1 + 0.7 * dt; }
    else if (s.kind === 'mine') { s.vx *= 1 - 2 * dt; s.vy *= 1 - 2 * dt; }
    else if (s.kind === 'cluster' && s.t >= s.life) {
      const a0 = Math.atan2(s.vy, s.vx);
      for (let k = 0; k < 6; k++) { const a = a0 + (k - 2.5) * 0.36; born.push({ x: s.x, y: s.y, vx: Math.cos(a) * 170, vy: Math.sin(a) * 170, t: 0, life: 0.45, w: s.w, fromP: s.fromP, kind: 'bomblet', dmg: s.dmg, by: s.by }); }
      puff(s.x, s.y, 6, PAL.y);
      continue;
    }
    s.x += s.vx * dt; s.y += s.vy * dt;
    if (boom && s.kind !== 'mine' && Math.random() < 0.5) parts.push({ x: s.x, y: s.y, vx: 0, vy: 0, t: 0.2, c: PAL.s }); // smoke trail
    const hit = () => { if (boom) blast(s.x, s.y, s.kind === 'torpedo' ? 26 : s.kind === 'bomblet' ? 14 : 20, s.w, s.dmg, s.fromP, s.by); end(); };
    if (s.kind === 'mine') {
      // armed after a moment: goes off when a ship of the other side comes close
      if (s.t > 0.6 && (s.fromP ? pirates.some((p) => Math.hypot(p.x - s.x, p.y - s.y) < 18) : Math.hypot(sh.x - s.x, sh.y - s.y) < 16)) hit();
      continue;
    }
    // a small rock in the way stops a shot (and is knocked to dust): something to duck behind
    const pb = pebbleAt(s.x, s.y, 1);
    if (pb) { pebblesGone.add(pb.key); puff(pb.x, pb.y, 5, '#9a8c8c', 40); if (boom) hit(); else { sfx('hit'); end(); } continue; }
    const rock = asts.find((a) => Math.hypot(a.x - s.x, a.y - s.y) < AST_R[a.def.size]);
    if (rock) {
      if (boom) hit();
      else { hitAst(rock, w.type === 'emp' ? 0 : w.type === 'kinetic' || w.type === 'laser' ? s.dmg : s.dmg * 0.5); puff(s.x, s.y, 4, PAL.s); sfx('hit'); end(); }
      continue;
    }
    if (s.fromP) {
      const p = pirates.find((q) => Math.hypot(q.x - s.x, q.y - s.y) < 9 / zoom);
      if (p) { if (boom) hit(); else { strike(p, s.w, s.dmg); puff(s.x, s.y, 4, w.color); end(); } }
    } else if (Math.hypot(sh.x - s.x, sh.y - s.y) < 7 / zoom) { if (boom) hit(); else { strike(null, s.w, s.dmg, s.by); puff(s.x, s.y, 4, w.color); end(); } }
  }
  shots = shots.filter((s) => s.t < s.life).concat(born);
  asts = asts.filter((a) => a.hp > 0);
}

function landOn(p: PlanetDef) {
  sfx('ui');
  push(descentMode(p)); // pick a landing site on the planet's map first
}

export const spaceMode: Mode = {
  enter() {
    if (loadedSys !== game.sys.def.id) loadSystem();
    const st = game.st;
    if (st.ship.x === 0 && st.ship.y === 0) {
      // a new game begins in orbit round the station
      orbitBody(game.sys.station ? 'station' : 'planet', 0);
    }
    // resume a save made while standing on a planet
    if (st.landed) {
      const key = st.landed;
      const p = game.sys.planets.find((q) => key.startsWith(q.id + '@'));
      const def = p && siteFromKey(p, key, st.planets[key]?.legacy);
      if (def) push(planetMode(def));
      else st.landed = null;
    }
  },
  resume() {
    if (loadedSys !== game.sys.def.id) loadSystem();
    save();
  },
  update(dt) {
    const st = game.st, sh = st.ship, sys = game.sys;
    st.time += dt;
    fireCd -= dt; bumpCd -= dt; banner -= dt; scoopCd -= dt; edgeWarn -= dt;
    if ((autosave += dt) > 20) { autosave = 0; save(); }

    // ---- orbit: the ship goes round the body it has been caught by, until it thrusts away
    const thrusting = down('ArrowUp', 'KeyW') || gest.n >= 2;
    let orb = st.orbit;
    const orbBody = orb && orbitBodyOf(orb);
    if (orb && (!orbBody || (orbitPut && Math.hypot(sh.x - orbitPut.x, sh.y - orbitPut.y) > 3))) orb = st.orbit = null; // gone, or the ship was moved
    if (orb && orbBody) {
      // gravity eases it in: the distance settles onto the orbit and the turning speed settles to the orbit's own
      const c = planetPos(orbBody, st.time), R = orbitRadius(orb), wT = (orb.dir * (orb.v ?? ORBIT_V)) / R, r0 = orb.r;
      orb.w ??= wT;
      orb.r += (R - orb.r) * Math.min(1, 0.8 * dt);
      orb.w += (wT - orb.w) * Math.min(1, 1.2 * dt);
      orb.a += orb.w * dt;
      const px = sh.x, py = sh.y;
      sh.x = c.x + Math.cos(orb.a) * orb.r; sh.y = c.y + Math.sin(orb.a) * orb.r;
      // nose along the way it is actually going (a spiral at first, then the circle), turning to it smoothly
      const along = Math.atan2(Math.sin(orb.a) * (orb.r - r0) + Math.cos(orb.a) * orb.r * orb.w * dt, Math.cos(orb.a) * (orb.r - r0) - Math.sin(orb.a) * orb.r * orb.w * dt);
      const want = orbitPut ? Math.atan2(sh.y - py, sh.x - px) : along;
      sh.angle += Math.atan2(Math.sin(want - sh.angle), Math.cos(want - sh.angle)) * Math.min(1, 4 * dt);
      sh.vx = sh.vy = 0;
      orbitPut = { x: sh.x, y: sh.y };
      camRef = { kind: orb.kind, i: orb.i };
      if (thrusting) {
        // thrust breaks orbit: off along the way it was already going, at the speed it was going
        // (with a push from the orbit itself - and the body's gravity lets go of it until it is clear)
        const v = Math.abs(orb.r * orb.w) + 30, bv = bodyVel(orbBody, st.time);
        sh.vx = Math.cos(sh.angle) * v + bv.x; sh.vy = Math.sin(sh.angle) * v + bv.y;
        escaping = { kind: orb.kind, i: orb.i };
        orb = st.orbit = null; orbitPut = null;
      }
    } else orbitPut = null;
    camK += ((st.orbit ? 1 : easeK) - camK) * Math.min(1, 3 * dt);
    const orbiting = !!st.orbit;
    if (!orbiting) flownT += dt;

    // ---- flight
    if (!orbiting) {
      const eng = sh.parts.engine, turn = (2.3 + 0.5 * sh.parts.gyro) * (1 + 0.05 * posted('helm', 'pilot')), acc = (70 + 28 * eng) * (pIon > 0 ? 0.4 : 1), vmax = 170 + 35 * eng;
      if (down('ArrowLeft', 'KeyA')) sh.angle -= turn * dt;
      sh.angle += gest.dx * view.scale * SWIPE_TURN; // touch: swipe sideways to turn
      if (down('ArrowRight', 'KeyD')) sh.angle += turn * dt;
      const thrust = down('ArrowUp', 'KeyW') || gest.n >= 2, dry = sh.fuel <= 0; // touch: two fingers down = thrust
      // boost: tap thrust twice quickly (or the BOOST button) for a kick along the nose - to get clear, or get behind
      let wantBoost = pressed('KeyB');
      if (pressed('ArrowUp', 'KeyW')) { if (st.time - lastTap < 0.3) wantBoost = true; lastTap = st.time; }
      if (wantBoost && boostE >= 1) {
        boostE = 0; boostT = 0.6;
        sh.vx += Math.cos(sh.angle) * 170; sh.vy += Math.sin(sh.angle) * 170;
        for (let i = 0; i < 10; i++) parts.push({ x: sh.x - Math.cos(sh.angle) * 8, y: sh.y - Math.sin(sh.angle) * 8, vx: sh.vx - Math.cos(sh.angle) * (60 + Math.random() * 80) + (Math.random() - 0.5) * 40, vy: sh.vy - Math.sin(sh.angle) * (60 + Math.random() * 80) + (Math.random() - 0.5) * 40, t: 0.4, c: Math.random() < 0.5 ? PAL.a : PAL.w });
        sfx('zap');
      }
      if (thrust) {
        // an empty tank is never a dead end: emergency thrusters give a quarter of the push
        const a = acc * (dry ? 0.25 : 1);
        sh.vx += Math.cos(sh.angle) * a * dt;
        sh.vy += Math.sin(sh.angle) * a * dt;
        sh.fuel = Math.max(0, sh.fuel - FUEL_BURN * dt);
        if (Math.random() < (dry ? 0.2 : 0.7))
          parts.push({ x: sh.x - Math.cos(sh.angle) * 7, y: sh.y - Math.sin(sh.angle) * 7, vx: sh.vx - Math.cos(sh.angle) * 50 + (Math.random() - 0.5) * 20, vy: sh.vy - Math.sin(sh.angle) * 50 + (Math.random() - 0.5) * 20, t: 0.3, c: Math.random() < 0.5 ? PAL.y : PAL.o });
      }
      const brake = down('ArrowDown', 'KeyS');
      if (brake && Math.hypot(sh.vx, sh.vy) > 4) sh.fuel = Math.max(0, sh.fuel - FUEL_BURN * 0.5 * dt);
      if (dry) toast('OUT OF FUEL! LIMPING ON EMERGENCY THRUSTERS', PAL.r, 25);
      else if (sh.fuel < 3) toast('FUEL IS LOW - REFUEL AT A STATION', PAL.y, 90);
      const damp = Math.max(0, 1 - (brake ? 2.2 : 0.05) * dt);
      sh.vx *= damp; sh.vy *= damp;
      const sp = Math.hypot(sh.vx, sh.vy);
      const top = vmax + 170 * Math.max(0, Math.min(1, boostT / 0.3)); // (a boost may briefly outrun the engine)
      if (sp > top) { sh.vx *= top / sp; sh.vy *= top / sp; }
      sh.x += sh.vx * dt; sh.y += sh.vy * dt;
      const dC = Math.hypot(sh.x, sh.y);
      if (dC > sys.radius) {
        sh.vx -= (sh.x / dC) * 120 * dt; sh.vy -= (sh.y / dC) * 120 * dt;
        if (edgeWarn <= 0) { toast('EDGE OF THE SYSTEM - PRESS M TO JUMP AWAY', PAL.y); edgeWarn = 8; }
      }
      if (dC < sys.star.r + 30) {
        sh.hull -= 3 * dt;
        toast('TOO CLOSE TO THE STAR!', PAL.r);
        if (sh.hull <= 0) { shipLost('Your ship melted a little. A lot, actually.'); return; }
      }
    }

    // ---- weapons: 1-4 pick a bay, Q steps through them, Space fires the one picked
    const bays = st.weapons.slice(0, weaponBays(st));
    for (let i = 0; i < bays.length; i++) if (pressed('Digit' + (i + 1))) sel = i;
    if (pressed('KeyQ') && bays.length) { sel = (sel + 1) % bays.length; sfx('ui'); }
    sel = Math.max(0, Math.min(bays.length - 1, sel));
    const reload = reloadRate(st) * (1 + 0.06 * posted('weapons', 'gunner'));
    for (let i = 0; i < wcd.length; i++) wcd[i] -= dt * reload;
    // the cannon's barrel: five shots heat it right up, and then it must cool for three seconds
    idle += dt;
    if (hot) { heat -= (dt / 3) * reload; if (heat <= 0) { heat = 0; hot = false; } }
    else if (idle > 0.6) heat = Math.max(0, heat - 0.5 * dt);
    // on a touch screen the weapon fires by itself when a rock or a hostile ship is lined up
    let lined = false;
    if (touch.on && !orbiting) {
      const inLine = (x: number, y: number, far: number) => { const dx = x - sh.x, dy = y - sh.y, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx); return d < far && Math.abs(Math.atan2(Math.sin(a - sh.angle), Math.cos(a - sh.angle))) < 0.2 + 8 / d; };
      lined = asts.some((a) => inLine(a.x, a.y, 150)) || pirates.some((p) => p.hostile && inLine(p.x, p.y, 220));
    }
    pBurn -= dt; pEmp -= dt; pIon -= dt; hurtT -= dt;
    if (pBurn > 0) { sh.hull -= 0.5 * dt; if (sh.hull <= 0) wrecked = 'The fire got the better of your ship.'; }
    if ((down('Space') || lined) && !orbiting && pEmp <= 0 && bays.length && wcd[sel] <= 0) {
      const id = bays[sel], w = WEAPONS[id];
      if (!(w.heat && hot)) {
        launch(id, sh.x + Math.cos(sh.angle) * 8, sh.y + Math.sin(sh.angle) * 8, sh.angle, true, sh.vx, sh.vy);
        wcd[sel] = w.cd; idle = 0;
        if (w.heat) { heat += w.heat; if (heat >= 0.999) { heat = 1; hot = true; sfx('bad'); } }
        sfx('shoot');
      }
    }
    // ---- shield: up for as long as the key is held and the charge lasts; it recharges while it is down
    const wasUp = shOn;
    if (down('ShiftLeft', 'ShiftRight', 'KeyF') && !shLock && shE > 0 && pEmp <= 0) {
      shOn = true;
      shE -= dt / shieldTime(st);
      if (shE <= 0) { shE = 0; shLock = true; shOn = false; } // run flat: it has to charge right up again
    } else {
      shOn = false;
      shE = Math.min(1, shE + (dt / shieldRecharge(st)) * (1 + 0.1 * posted('shields', 'engineer')));
      if (shE >= 1) shLock = false;
    }
    // (for the perfect block: how long it has been up, and whether it had been down long enough before that)
    if (shOn && !wasUp) { perfectOK = shDownT >= 0.5; shUpT = 0; }
    if (shOn) { shUpT += dt; shDownT = 0; } else shDownT += dt;
    perfectT -= dt;
    boostE = Math.min(1, boostE + dt / [4, 3.3, 2.6, 2][Math.max(1, Math.min(4, sh.parts.engine)) - 1]);
    boostT -= dt;
    // knocking a small rock aside does the ship no harm
    { const pb = pebbleAt(sh.x, sh.y, 3); if (pb) { pebblesGone.add(pb.key); puff(pb.x, pb.y, 4, '#9a8c8c', 30); } }
    stepShots(dt);
    if (wrecked) { const why = wrecked; wrecked = ''; shipLost(why); return; }
    const ss = sysSave(st, sys.def.id);

    // ---- asteroid bumps
    for (const a of asts) {
      const R = [0, 5, 7, 10][a.def.size] + 4, dx = sh.x - a.x, dy = sh.y - a.y, d = Math.hypot(dx, dy);
      if (d < R && d > 0) {
        sh.x = a.x + (dx / d) * R; sh.y = a.y + (dy / d) * R;
        const hard = Math.hypot(sh.vx, sh.vy) > 110;
        sh.vx *= -0.3; sh.vy *= -0.3;
        if (hard && bumpCd <= 0) { sh.hull -= 1; bumpCd = 1; sfx('hit'); toast('OUCH! HULL -1', PAL.r); if (sh.hull <= 0) { shipLost('You parked inside an asteroid.'); return; } }
      }
    }

    // ---- pickups
    const bayFull = cargoUsed(st) >= cargoCap(st);
    if (!bayFull) cargoFullShown = false;
    else if (!cargoFullShown) { cargoFullShown = true; toast('CARGO BAY FULL - SELL AT A STATION', PAL.y); } // once, as it fills
    for (const p of pickups) {
      const dx = sh.x - p.x, dy = sh.y - p.y, d = Math.hypot(dx, dy);
      if (d < 46 && !bayFull) { p.vx += (dx / d) * 300 * dt; p.vy += (dy / d) * 300 * dt; }
      p.vx *= 1 - 1.2 * dt; p.vy *= 1 - 1.2 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.t -= dt;
      if (d < 9) {
        if (addCargo(st, p.res, 1)) { p.t = 0; st.stats.mined++; sfx('pick'); progress(); }
      }
    }
    pickups = pickups.filter((p) => p.t > 0);
    for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.t -= dt; }
    parts = parts.filter((p) => p.t > 0);

    // ---- pirates: they close in and make their demand; if it comes to a fight they make attack runs
    // the part of space on the screen, in the battle view (half its width and height)
    const hx = view.w / 2 / zoom, hy = (view.h / 2 - 8) / zoom, mySpeed = Math.hypot(sh.vx, sh.vy);
    for (const p of [...pirates]) {
      p.calm -= dt; p.flash -= dt; p.burn -= dt; p.emp -= dt; p.ion -= dt;
      if (p.burn > 0) { p.hp -= dt; if (Math.random() < 0.4) parts.push({ x: p.x + (Math.random() - 0.5) * 10, y: p.y + (Math.random() - 0.5) * 10, vx: 0, vy: -20, t: 0.3, c: Math.random() < 0.5 ? PAL.o : PAL.y }); if (p.hp <= 0) { killPirate(p); continue; } }
      if (p.calm <= 0 && p.hailed && !p.hostile) p.hailed = false; // (bought off for a while: they will be back)
      const dx = sh.x - p.x, dy = sh.y - p.y, d = Math.hypot(dx, dy), lv = pirateLevel(p), slow = p.ion > 0 ? 0.5 : 1;
      if (p.hostile && d > 700) { p.hostile = false; p.calm = 20; p.phase = 'close'; } // lost you
      const aware = (p.hostile || p.calm <= 0) && d < (p.hostile ? 560 : 340);
      const aim = Math.atan2(dy, dx), turnTo = (a: number, rate: number) => { p.angle += Math.max(-rate * dt, Math.min(rate * dt, Math.atan2(Math.sin(a - p.angle), Math.cos(a - p.angle)))); };
      const off = Math.abs(Math.atan2(Math.sin(aim - p.angle), Math.cos(aim - p.angle)));
      const seen = Math.abs(dx) < hx - 6 && Math.abs(dy) < hy - 6;
      const pace = (k: number) => { p.vx += (sh.vx - p.vx) * Math.min(1, k * dt); p.vy += (sh.vy - p.vy) * Math.min(1, k * dt); }; // drift along with you
      const w = WEAPONS[p.guns[p.gun % p.guns.length]];
      if (!aware || p.emp > 0) { p.vx *= 1 - dt; p.vy *= 1 - dt; if (p.emp > 0 && p.phase !== 'stagger') p.phase = 'close'; }
      else if (!p.hostile) {
        // not fighting (yet): it just comes at you
        turnTo(aim, 3);
        p.vx += Math.cos(aim) * 85 * dt; p.vy += Math.sin(aim) * 85 * dt;
        const ps = Math.hypot(p.vx, p.vy), pmax = 120 + lv * 12;
        if (ps > pmax) { p.vx *= pmax / ps; p.vy *= pmax / ps; }
      } else if (p.phase === 'stagger') {
        // knocked off balance by a perfect block: it drifts, helpless, until it gathers itself
        pace(1.5);
        p.angle += 5 * dt;
        if ((p.pt -= dt) <= 0) p.phase = 'close';
      } else if (p.phase === 'close') {
        // getting into position: nose on you, at a distance that fits the screen
        const want = Math.min(hx, hy) * 0.7, thr = (seen ? 110 : 300) * slow * dt;
        turnTo(aim, 3.2);
        pace(1.2);
        if (d > want + 8 || !seen) { p.vx += Math.cos(aim) * thr; p.vy += Math.sin(aim) * thr; }
        else if (d < want - 14) { p.vx -= Math.cos(aim) * thr; p.vy -= Math.sin(aim) * thr; }
        else if (off < 0.3) { p.phase = 'windup'; p.pt = Math.max(0.45, 0.85 - lv * 0.08); p.gun = (p.gun + 1) % p.guns.length; }
      } else if (p.phase === 'windup') {
        // the tell: it steadies, glows, and shows where it will fire. The aim follows you until just before it does.
        pace(3);
        if (p.pt > 0.2) turnTo(aim, 2.6);
        p.shield = 1; // its front is covered while it attacks: shoot it then and a cannon just wastes its heat
        if ((p.pt -= dt) <= 0) { p.phase = 'burst'; p.pt = 0; p.fired = 0; }
      } else if (p.phase === 'burst') {
        // the attack, along the line it locked: a burst from a gun, or one of anything bigger - and it is off on its pass
        const shotsN = w.kind === 'shot' ? (w.dmg >= 3 ? 1 : 2) + (lv >= 2 ? 1 : 0) + (lv >= 4 ? 1 : 0) : 1; // (bigger bursts from tougher ships)
        p.vx += Math.cos(p.angle) * 240 * slow * dt; p.vy += Math.sin(p.angle) * 240 * slow * dt;
        if ((p.pt -= dt) <= 0) {
          launch(p.guns[p.gun % p.guns.length], p.x + Math.cos(p.angle) * 9, p.y + Math.sin(p.angle) * 9, p.angle + (Math.random() - 0.5) * 0.06, false, p.vx, p.vy, p);
          sfx('shoot');
          p.pt = 0.17;
          p.shield = 1;
          if (++p.fired >= shotsN) { p.phase = 'pass'; p.pt = 0.9; p.shield = 0; }
        }
      } else if (p.phase === 'pass') {
        // straight on past you, no turning: this is when its tail is there to be shot at
        const v = (95 + lv * 12) * slow;
        p.vx += (sh.vx * 0.6 + Math.cos(p.angle) * v - p.vx) * Math.min(1, 3 * dt); p.vy += (sh.vy * 0.6 + Math.sin(p.angle) * v - p.vy) * Math.min(1, 3 * dt);
        if ((p.pt -= dt) <= 0 || !seen) { p.phase = 'recover'; p.pt = 1.1 - lv * 0.1; }
      } else {
        // coming about, slowly
        pace(1.6);
        turnTo(aim, 1.5);
        if ((p.pt -= dt) <= 0) p.phase = 'close';
      }
      if (p.phase !== 'windup' && p.phase !== 'burst') p.shield = 0;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.hostile && aware && d < 420) {
        // It may slip to the edge of the screen, but a few pixels of it always stay in view.
        const ex = hx + 4 / zoom, ey = hy + 2 / zoom;
        if (p.x < sh.x - ex) { p.x = sh.x - ex; p.vx = Math.max(p.vx, sh.vx); } else if (p.x > sh.x + ex) { p.x = sh.x + ex; p.vx = Math.min(p.vx, sh.vx); }
        if (p.y < sh.y - ey) { p.y = sh.y - ey; p.vy = Math.max(p.vy, sh.vy); } else if (p.y > sh.y + ey) { p.y = sh.y + ey; p.vy = Math.min(p.vy, sh.vy); }
      }
      if (aware && !p.hailed && !p.hostile && d < 150 && !orbiting) {
        // close enough to shout: pay, bluff, or fight it out
        p.hailed = true; sh.vx *= 0.3; sh.vy *= 0.3; p.vx = p.vy = 0;
        push(dialog(pirateEvent(lv, () => { p.calm = 90; }, (first) => { p.hostile = true; p.phase = first ? 'windup' : 'close'; p.pt = 0.6; })));
        return;
      }
    }
    // ---- the battle view: close in while there is a fight on, back out a moment after it is over
    {
      const fighting = pirates.some((p) => p.hostile && Math.hypot(p.x - sh.x, p.y - sh.y) < 420);
      calmT = fighting ? 0 : calmT + dt;
      const want = fighting || (zoom === 2 && calmT < 1.5) ? 2 : 1;
      if (want !== zoom) { zoom = want; cut = 0.3; if (zoom === 1) pebblesGone = new Set(); }
      cut -= dt;
    }

    // ---- what can we interact with?
    prompt = null;
    tooFast = false;
    let easing = 0; // how strongly the ship is being eased into an orbit right now (0 = not at all)
    if (st.arena) easeTo = null; // (a practice fight is left alone by gravity)
    else if (!st.orbit) {
      // Inside the gravity of a planet or a station. Gravity always pulls: only a little on a fast ship, more on a
      // slow one. A ship slow enough (and not under thrust) is also steered, gently, into a circle round the body -
      // its real velocity is bent toward the circle's, so nothing jumps. How big a circle depends on how fast it
      // came in: a slow ship circles close, a faster one further out. Once it is on its circle, it is in orbit.
      const refs: OrbitRef[] = [...(sys.station ? [{ kind: 'station' as const, i: 0 }] : []), ...sys.planets.map((_, i) => ({ kind: 'planet' as const, i }))];
      let inField = false;
      for (const ref of refs) {
        const body = orbitBodyOf(ref)!, c = planetPos(body, st.time), dx = sh.x - c.x, dy = sh.y - c.y, d = Math.hypot(dx, dy), [lo, hi] = orbitBand(ref), reach = hi + GRAVITY_REACH;
        const leaving = !!escaping && escaping.kind === ref.kind && escaping.i === ref.i;
        if (d >= reach) { if (leaving) escaping = null; continue; }
        if (leaving) break; // on its way out: nothing holds it back
        inField = true;
        const bv = bodyVel(body, st.time), rvx = sh.vx - bv.x, rvy = sh.vy - bv.y, speed = Math.hypot(rvx, rvy);
        const ux = d > 1 ? dx / d : 1, uy = d > 1 ? dy / d : 0; // outward from the body
        const dir = dx * rvy - dy * rvx < 0 ? -1 : 1; // which way round it is already going
        const depth = 1 - d / reach, slow = Math.max(0.3, Math.min(1, 1 - (speed - CAPTURE_SPEED) / 120));
        easing = thrusting ? 0 : Math.max(0, Math.min(1, (CAPTURE_SPEED * 1.3 - speed) / (CAPTURE_SPEED * 0.5)));
        // gravity, and a little drag from the field: both let go as the easing takes over, and the drag has less
        // grip the faster the ship is going, so a really fast one is hardly slowed at all
        const pull = thrusting ? 0 : 90 * depth * slow * (1 - easing) * dt; // (engines on: the ship goes where it is pointed)
        sh.vx -= ux * pull; sh.vy -= uy * pull;
        if (!thrusting) { const drag = 0.6 * depth * Math.max(0, Math.min(1, 1 - (speed - CAPTURE_SPEED) / 100)) * (1 - easing) * dt; sh.vx -= rvx * drag; sh.vy -= rvy * drag; }
        if (easing > 0) {
          // the circle it is heading for is fixed as the easing begins: its size and its speed from how fast the ship is
          if (!easeTo || easeTo.kind !== ref.kind || easeTo.i !== ref.i) { const k = Math.min(1, speed / CAPTURE_SPEED); easeTo = { ...ref, R: Math.round(lo + k * (hi - lo)), V: 24 + k * 20 }; }
          const R = easeTo.R, V = easeTo.V;
          // the velocity it should have: round the body at the circle's speed, drifting in or out toward the circle
          const drift = Math.max(-35, Math.min(35, (R - d) * 0.9));
          const wantX = -uy * dir * V + ux * drift, wantY = ux * dir * V + uy * drift, gain = Math.min(1, 1.6 * easing * dt);
          sh.vx += (wantX - rvx) * gain; sh.vy += (wantY - rvy) * gain;
          // and the steady inward pull that keeps a circling ship circling (fading out near the middle of the body)
          const vt = (dx * rvy - dy * rvx) / Math.max(d, 1), hold = ((vt * vt) / Math.max(d, lo * 0.6)) * Math.min(1, d / (lo * 0.6)) * easing * dt;
          sh.vx -= ux * hold; sh.vy -= uy * hold;
          // the nose comes round to the way it is going, at an unhurried rate
          const along = Math.atan2(sh.vy - bv.y, sh.vx - bv.x), off = Math.atan2(Math.sin(along - sh.angle), Math.cos(along - sh.angle));
          sh.angle += Math.max(-2.2 * easing * dt, Math.min(2.2 * easing * dt, off));
          camRef = ref;
          if (easing >= 1 && Math.abs(d - R) < 4 && Math.hypot(wantX - rvx, wantY - rvy) < 5 && Math.abs(off) < 0.25) {
            // settled: from here it simply keeps going round
            st.orbit = { ...ref, a: Math.atan2(dy, dx), r: d, dir, w: (dx * rvy - dy * rvx) / (d * d), R, v: V };
            orbitPut = null; easeTo = null;
            sfx('pick');
          }
        } else { tooFast = !thrusting; easeTo = null; }
        break;
      }
      if (!inField) easeTo = null;
    } else if (st.orbit.kind === 'station') {
      prompt = { label: 'DOCK AT ' + sys.station!.name, act: () => { sfx('ui'); push(stationMode()); } };
    } else {
      const p = sys.planets[st.orbit.i];
      if (p.landable) prompt = { label: 'LAND ON ' + p.name, act: () => landOn(p) };
      else prompt = {
        label: 'SCOOP GAS FROM ' + p.name,
        act: () => {
          if (scoopCd > 0) return toast('SCOOP IS RECHARGING', PAL.s);
          const n = addCargo(st, 'gas', 4);
          scoopCd = 30;
          toast(n ? `SCOOPED ${n} GAS` : 'CARGO BAY FULL', n ? PAL.a : PAL.y);
          if (n) sfx('pick');
        },
      };
    }
    easeK = easing;
    for (const w of sys.wrecks) {
      if (ss.wrecks.includes(w.i)) continue;
      if (Math.hypot(sh.x - w.x, sh.y - w.y) < 30) prompt = { label: 'SALVAGE WRECK', act: () => { ss.wrecks.push(w.i); sh.vx = sh.vy = 0; push(dialog(wreckEvent(w.seed))); } };
    }
    if (prompt && pressed('KeyE', 'Enter')) prompt.act();
    if (pressed('KeyM')) push(galaxyMap());
    if (pressed('Tab', 'KeyC')) push(shipScreen());
  },

  draw() {
    const st = game.st, sh = st.ship, sys = game.sys, W = view.w, H = view.h;
    // the view follows the ship; in orbit it slides across to the planet or station, and the ship circles it
    let fx = sh.x, fy = sh.y;
    const camBody = camK > 0.002 && camRef ? orbitBodyOf(camRef) : null;
    if (camBody) { const c = planetPos(camBody, st.time); fx += (c.x - sh.x) * camK; fy += (c.y - sh.y) * camK; }
    // Z = how close the view is: 1 normally, 2 in a fight. Close in, every sprite is redrawn at twice the size
    // (as pixel art, on the same pixel grid as everything else) and distances on screen double.
    const Z = zoom, X = (wx: number) => Math.round((wx - fx) * Z + W / 2), Y = (wy: number) => Math.round((wy - fy) * Z + H / 2);
    const spr = (img: HTMLCanvasElement) => (Z === 2 ? big(img) : img);
    const put = (img: HTMLCanvasElement, wx: number, wy: number) => { const c = spr(img); draw(c, X(wx) - Math.floor(c.width / 2), Y(wy) - Math.floor(c.height / 2)); };
    // (ships are icons: in the close view they are further apart on screen, but no bigger)
    const icon = (img: HTMLCanvasElement, wx: number, wy: number) => draw(img, X(wx) - Math.floor(img.width / 2), Y(wy) - Math.floor(img.height / 2));
    const camX = Math.round(fx * Z - W / 2), camY = Math.round(fy * Z - H / 2);
    rect(0, 0, W, H, '#0c0d18');
    // parallax starfield, hashed per cell so it is endless and stable
    for (let layer = 0; layer < 3; layer++) {
      const f = [0.15, 0.35, 0.6][layer], cell = 48, ox = camX * f, oy = camY * f;
      const x0 = Math.floor(ox / cell), y0 = Math.floor(oy / cell);
      for (let cy = y0; cy <= y0 + Math.ceil(H / cell) + 1; cy++)
        for (let cx = x0; cx <= x0 + Math.ceil(W / cell) + 1; cx++) {
          const h = hash2(sys.def.seed + layer * 31, cx, cy);
          if (h > 0.62) continue;
          const sx = cx * cell + hash2(layer + 5, cx, cy) * cell - ox, sy = cy * cell + hash2(layer + 9, cx, cy) * cell - oy;
          rect(sx, sy, 1, 1, layer === 2 ? (h < 0.08 ? PAL.y : PAL.w) : layer === 1 ? PAL.s : PAL.d);
          if (layer === 2 && h < 0.03) { rect(sx - 1, sy, 3, 1, PAL.w); rect(sx, sy - 1, 1, 3, PAL.w); }
        }
    }
    const on = (x: number, y: number, r: number) => X(x) > -r * Z && X(x) < W + r * Z && Y(y) > -r * Z && Y(y) < H + r * Z;
    // orbits
    g.fillStyle = 'rgba(86,108,134,0.35)';
    for (const p of sys.planets) {
      const steps = Math.floor(p.orbitR * 0.5);
      for (let i = 0; i < steps; i += 2) {
        const a = (i / steps) * 6.2832, x = X(Math.cos(a) * p.orbitR), y = Y(Math.sin(a) * p.orbitR);
        if (x >= 0 && x < W && y >= 0 && y < H) g.fillRect(x, y, 1, 1);
      }
    }
    const star = starSprite(sys.star.color, sys.star.r);
    if (on(0, 0, star.width)) put(star, 0, 0);
    for (const p of sys.planets) {
      const pp = planetPos(p, st.time);
      if (!on(pp.x, pp.y, 60)) continue;
      put(planetSprite(p), pp.x, pp.y);
      textMid(p.name, X(pp.x), Y(pp.y) + p.radius * Z + 6, PAL.s, true);
    }
    if (sys.station) {
      const sp = planetPos(sys.station, st.time);
      if (on(sp.x, sp.y, 40)) {
        // the station keeps still (turning it smeared the pixels); its beacons blink instead
        const sx = X(sp.x), sy = Y(sp.y), lit = Math.floor(st.time * 1.5) % 2 === 0;
        put(stationSprite(), sp.x, sp.y);
        for (const [bx, by] of [[0, -21], [20, 0], [0, 20], [-21, 0]]) rect(sx + bx * Z, sy + by * Z, 2 * Z, 2 * Z, lit === (bx === 0) ? PAL.r : PAL.y);
        textMid(sys.station.name, sx, sy + 22 * Z + 5, PAL.y, true);
      }
    }
    const ss = sysSave(st, sys.def.id);
    for (const w of sys.wrecks) if (!ss.wrecks.includes(w.i) && on(w.x, w.y, 20)) put(rotated(wreckSprite(), (w.seed % 628) / 100), w.x, w.y);
    for (const a of asts) if (on(a.x, a.y, 14)) put(rotated(asteroidSprite(a.def.size, a.def.ore, a.def.i % 3), a.rot + st.time * 0.1 * ((a.def.i % 5) - 2), 64), a.x, a.y);
    if (Z === 2) {
      // the small rocks that only show from this close: a few grey pixels each
      const c0 = Math.floor((fx - W / 4) / PEBBLE_CELL) - 1, c1 = Math.floor((fx + W / 4) / PEBBLE_CELL) + 1, r0 = Math.floor((fy - H / 4) / PEBBLE_CELL) - 1, r1 = Math.floor((fy + H / 4) / PEBBLE_CELL) + 1;
      for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) {
        const pb = pebbleIn(cx, cy);
        if (!pb) continue;
        const x = X(pb.x), y = Y(pb.y), r = Math.round(pb.r * 2);
        rect(x - r, y - r + 1, r * 2, r * 2 - 2, '#6f6a72'); rect(x - r + 1, y - r, r * 2 - 2, r * 2, '#6f6a72');
        rect(x - r + 1, y - r + 1, Math.max(1, r - 1), 1, '#9a8c8c'); rect(x, y + r - 2, r - 1, 1, PAL.e);
      }
    }
    for (const p of pickups) if (p.t > 4 || Math.floor(p.t * 6) % 2) icon(resIcon(p.res), p.x, p.y);
    for (const p of parts) rect(X(p.x), Y(p.y), 1, 1, p.c);
    // a ring of dots (a shield that is up), or just the front part of one
    const ring = (cx: number, cy: number, r: number, c: string, facing?: number) => {
      g.fillStyle = c;
      const n = Math.round(r * 1.6);
      for (let i = 0; i < n; i++) {
        const a = facing === undefined ? (i / n) * 6.2832 + st.time * 2 : facing - 1.1 + (i / n) * 2.2;
        g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1);
      }
    };
    for (const q of shots) {
      const w = WEAPONS[q.w], x = X(q.x), y = Y(q.y);
      if (q.kind === 'beam') {
        // a straight flash from the gun to whatever it reached
        const n = Math.max(1, Math.round((Math.hypot(q.x2! - q.x, q.y2! - q.y) * Z) / 2));
        g.fillStyle = q.t < q.life / 2 ? PAL.w : w.color;
        for (let i = 0; i <= n; i++) g.fillRect(X(q.x + ((q.x2! - q.x) * i) / n) + (w.kind === 'arc' ? Math.round((Math.random() - 0.5) * 3) : 0), Y(q.y + ((q.y2! - q.y) * i) / n) + (w.kind === 'arc' ? Math.round((Math.random() - 0.5) * 3) : 0), 1, 1);
      } else if (q.kind === 'mine') { rect(x - 2, y - 1, 5, 3, PAL.d); rect(x - 1, y - 2, 3, 5, PAL.d); rect(x, y, 1, 1, q.t > 0.6 && Math.floor(st.time * 4) % 2 ? PAL.r : PAL.k); }
      else if (q.kind === 'torpedo') { rect(x - 2, y - 2, 5, 5, PAL.s); rect(x - 1, y - 1, 3, 3, w.color); }
      else if (q.kind === 'missile' || q.kind === 'homing' || q.kind === 'cluster') { rect(x - 1, y - 1, 3, 3, w.color); rect(x, y, 1, 1, PAL.r); }
      else rect(x - 1, y - 1, 2, 2, w.color);
    }
    for (const p of pirates) if (on(p.x, p.y, 20)) {
      const px = X(p.x), py = Y(p.y), full = PIRATE_HP[pirateLevel(p)], wp = WEAPONS[p.guns[p.gun % p.guns.length]];
      if (p.hostile && (p.phase === 'windup' || p.phase === 'burst')) {
        // the tell: a dotted line along its aim in the colour of the weapon it is about to fire - blinking while
        // it still follows you, solid once it has locked
        const locked = p.phase === 'burst' || p.pt <= 0.2;
        if (locked || Math.floor(st.time * 10) % 2) {
          g.fillStyle = wp.color;
          for (let k = 12; k < 170 * Z; k += locked ? 3 : 6) g.fillRect(Math.round(px + Math.cos(p.angle) * k), Math.round(py + Math.sin(p.angle) * k), 1, 1);
        }
      }
      icon(pirateFacing(p.angle), p.x, p.y);
      if (p.hostile && p.phase === 'windup') { const k = 9; rect(Math.round(px + Math.cos(p.angle) * k) - 1, Math.round(py + Math.sin(p.angle) * k) - 1, 2, 2, Math.floor(st.time * 12) % 2 ? PAL.w : wp.color); } // its gun, glowing
      if (p.flash > 0) rect(px - 3, py - 3, 6, 6, p.flash > 0.15 ? PAL.y : PAL.w);
      if (p.shield > 0) ring(px, py, 14, PAL.P, p.angle); // a shield over its front only
      if (p.phase === 'stagger' && p.hostile) for (let i = 0; i < 3; i++) { const a = st.time * 6 + i * 2.1; rect(Math.round(px + Math.cos(a) * 9), Math.round(py - 8 + Math.sin(a) * 2), 1, 1, PAL.y); } // seeing stars
      if (p.emp > 0) for (let i = 0; i < 3; i++) rect(px + (Math.random() - 0.5) * 16, py + (Math.random() - 0.5) * 16, 1, 1, PAL.a);
      if (p.hp < full) bar(px - 8, py - 15, 16, 2, p.hp / full, PAL.r, PAL.k);
      else if (!p.hostile && p.calm <= 0 && Math.hypot(sh.x - p.x, sh.y - p.y) < 340 && Math.floor(st.time * 4) % 2) text('!', px, py - 16, PAL.r, 1);
    }
    const orbNow = st.orbit, orbC = orbNow ? planetPos(orbitBodyOf(orbNow)!, st.time) : null, orbR = orbNow ? orbitRadius(orbNow) : 0;
    if (orbNow && orbC) {
      // the orbit, as a dotted ring
      g.fillStyle = PAL.d;
      const n = Math.floor(orbR * 0.9);
      for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832; g.fillRect(X(orbC.x + Math.cos(a) * orbR), Y(orbC.y + Math.sin(a) * orbR), 1, 1); }
    }
    // (placed from the point the view follows, not from the rounded camera: otherwise it trembles by a pixel as it flies)
    icon(shipFacing(sh.angle), sh.x, sh.y);
    {
      const mx0 = X(sh.x), my0 = Y(sh.y);
      if (shOn) ring(mx0, my0, 13, shUpT <= PERFECT && perfectOK ? PAL.w : PAL.a);
      if (perfectT > 0) { ring(mx0, my0, Math.round(13 + (0.7 - perfectT) * 30), PAL.w); text('PERFECT!', mx0, my0 - 22, PAL.w, 1, true); }
      if (pBurn > 0) for (let i = 0; i < 4; i++) rect(mx0 + (Math.random() - 0.5) * 12, my0 + (Math.random() - 0.5) * 12, 1, 2, Math.random() < 0.5 ? PAL.o : PAL.y);
      if (pEmp > 0) for (let i = 0; i < 4; i++) rect(mx0 + (Math.random() - 0.5) * 16, my0 + (Math.random() - 0.5) * 16, 1, 1, PAL.a);
    }

    // ---- edge markers for things off screen
    const mark = (x: number, y: number, c: string, label: string) => {
      const dx = (x - fx) * Z, dy = (y - fy) * Z;
      if (Math.abs(dx) < W / 2 - 4 && Math.abs(dy) < H / 2 - 4) return;
      const k = Math.min((W / 2 - 8) / Math.abs(dx || 1), (H / 2 - 22) / Math.abs(dy || 1));
      const mx = W / 2 + dx * k, my = H / 2 + dy * k;
      rect(mx - 2, my - 2, 4, 4, PAL.k); rect(mx - 1, my - 1, 2, 2, c);
      if (label) text(label, Math.max(2, Math.min(W - textW(label) - 2, mx - textW(label) / 2)), my + (dy > 0 ? -10 : 4), c);
    };
    for (const p of sys.planets) { const pp = planetPos(p, st.time); mark(pp.x, pp.y, p.landable ? PAL.c : PAL.o, ''); }
    if (sys.station) { const sp = planetPos(sys.station, st.time); mark(sp.x, sp.y, PAL.y, 'STATION'); }
    if (st.obj === 0 && asts.length) {
      let best = asts[0], bd = 1e9;
      for (const a of asts) { const d = Math.hypot(a.x - sh.x, a.y - sh.y); if (d < bd) { bd = d; best = a; } }
      mark(best.x, best.y, PAL.s, 'BELT');
    }
    for (const p of pirates) if (Math.hypot(sh.x - p.x, sh.y - p.y) < 500) mark(p.x, p.y, PAL.r, '');

    // ---- HUD (two rows when the view is narrow, as on a phone held upright)
    const narrow = W < 320, top = narrow ? 22 : 12;
    rect(0, 0, W, top, 'rgba(12,13,24,0.8)');
    text('HULL', 3, 3, PAL.s); bar(29, 3, 34, 6, sh.hull / maxHull(st), sh.hull < maxHull(st) * 0.35 ? PAL.r : PAL.g);
    text('FUEL', 68, 3, sh.fuel < 3 && Math.floor(st.time * 3) % 2 ? PAL.r : PAL.s); bar(94, 3, 26, 6, sh.fuel / maxFuel(st), sh.fuel < 3 ? PAL.r : PAL.o);
    text(`CARGO ${cargoUsed(st)}/${cargoCap(st)}`, narrow ? 3 : 126, narrow ? 13 : 3, cargoUsed(st) >= cargoCap(st) ? PAL.y : PAL.w);
    text(`~${Math.floor(st.credits)}`, narrow ? 87 : 210, narrow ? 13 : 3, PAL.y);
    if (button(W - 56, 1, 24, 10, 'MAP')) push(galaxyMap());
    if (button(W - 30, 1, 28, 10, 'SHIP')) push(shipScreen());
    const goal = st.arena ? [] : wrap('> ' + OBJECTIVES[st.obj], W - 6);
    goal.forEach((l, i) => text(l, 3, top + 3 + i * 9, PAL.y, 0, true));
    const bannerY = top + 6 + goal.length * 9;

    // minimap
    const noMap = false;
    if (!noMap) {
      const mr = 24, mx = W - mr - 4, my = H - mr - 4, sc = mr / sys.radius;
      rect(mx - mr - 1, my - mr - 1, mr * 2 + 3, mr * 2 + 3, PAL.k);
      outline(mx - mr - 1, my - mr - 1, mr * 2 + 3, mr * 2 + 3, PAL.e);
      rect(mx - 1, my - 1, 2, 2, sys.star.color);
      for (const p of sys.planets) { const pp = planetPos(p, st.time); rect(mx + pp.x * sc, my + pp.y * sc, p.landable ? 1 : 2, p.landable ? 1 : 2, p.landable ? PAL.c : PAL.o); }
      if (sys.station) { const sp = planetPos(sys.station, st.time); rect(mx + sp.x * sc - 1, my + sp.y * sc - 1, 2, 2, PAL.y); }
      for (const p of pirates) rect(mx + p.x * sc, my + p.y * sc, 1, 1, PAL.r);
      if (pEmp > 0) { rect(mx - mr, my - mr, mr * 2 + 1, mr * 2 + 1, PAL.k); for (let i = 0; i < 30; i++) rect(mx - mr + Math.random() * mr * 2, my - mr + Math.random() * mr * 2, 1, 1, PAL.d); text('EMP', mx, my - 3, PAL.a, 1); }
      if (Math.floor(st.time * 3) % 2) rect(Math.max(mx - mr, Math.min(mx + mr, mx + sh.x * sc)), Math.max(my - mr, Math.min(my + mr, my + sh.y * sc)), 1, 1, PAL.w);
    }

    // in orbit: what you can do here, and the way out - both under the ring
    const py = orbNow ? Math.min(Math.round(H / 2 + orbR + 9), H - 18) : H / 2 + 22;
    if (orbNow && banner <= 0) text('ORBITING ' + (orbNow.kind === 'station' ? sys.station!.name : sys.planets[orbNow.i].name), W / 2, Math.max(bannerY, Math.round(H / 2 - orbR - 16)), PAL.w, 1, true);
    if (prompt) {
      const label = (touch.on ? '' : 'E: ') + prompt.label, w = Math.min(W - 8, textW(label) + 10);
      if (button(W / 2 - w / 2, py, w, 13, label)) prompt.act();
    }
    if (tooFast && Math.floor(st.time * 3) % 2) text('TOO FAST TO ORBIT - SLOW DOWN', W / 2, bannerY + (banner > 0 ? 32 : 0), PAL.y, 1, true);
    else if (!orbNow && easeK > 0) text('ENTERING ORBIT', W / 2, bannerY + (banner > 0 ? 32 : 0), PAL.l, 1, true);
    if (banner > 0) {
      text(sys.def.name + ' SYSTEM', W / 2, bannerY, PAL.w, 1, true);
      text(sys.star.name, W / 2, bannerY + 10, PAL.s, 1, true);
      text(sys.def.danger ? 'DANGER ' + '!'.repeat(sys.def.danger) : 'SAFE SPACE', W / 2, bannerY + 20, sys.def.danger ? PAL.o : PAL.l, 1, true);
    }
    if (flownT < 25 && st.time < 900 && !orbNow && !pirates.some((p) => p.hostile)) {
      // how to fly: under the ship, clear of the weapon list, the minimap and the touch buttons (and never during a fight)
      const tips = touch.on
        ? ['SWIPE SIDEWAYS TO TURN', 'HOLD TWO FINGERS TO THRUST', 'YOUR GUN FIRES AT WHAT IS AHEAD', 'SHIELD BLOCKS SHOTS. BOOST GETS YOU CLEAR', 'DRIFT SLOWLY UP TO A PLANET OR STATION TO ORBIT IT']
        : ['TURN: A/D   THRUST: W   BRAKE: S', 'FIRE: SPACE  SHIELD: SHIFT  BOOST: W W', 'M: STAR MAP   C: SHIP + CREW', 'DRIFT SLOWLY UP TO A PLANET OR STATION TO ORBIT IT'];
      const help = tips.flatMap((l) => wrap(l, W - 8)), low = touch.on ? 58 : 26;
      const y0 = Math.max(H / 2 + 18, H - low - help.length * 10);
      help.forEach((l, i) => text(l, W / 2, y0 + i * 10, PAL.s, 1, true));
    }
    // the only button left on a touch screen: everything else is a gesture
    // ---- weapons and shield, bottom left (above the touch buttons)
    {
      const bays = st.weapons.slice(0, weaponBays(st)), y0 = H - (touch.on ? 28 : 4) - 9 * (bays.length + 1);
      text('BOOST', 3, y0 - 9, boostE >= 1 ? PAL.l : PAL.d, 0, true);
      bar(42, y0 - 8, 30, 5, boostE, boostE >= 1 ? PAL.l : PAL.d, PAL.k);
      text('SHIELD', 3, y0, shOn ? PAL.a : shLock ? PAL.d : PAL.s, 0, true);
      bar(42, y0 + 1, 30, 5, shE, shLock ? PAL.d : PAL.a, PAL.k);
      // (on a touch screen, tapping the list of weapons steps to the next one)
      if (touch.on && bays.length > 1 && clicked(0, y0 + 8, 110, 9 * bays.length + 2)) { sel = (sel + 1) % bays.length; sfx('ui'); }
      bays.forEach((id, i) => {
        const w = WEAPONS[id], y = y0 + 9 + i * 9, on = i === sel, hotNow = !!w.heat && hot;
        text(`${i + 1} ${w.name}`, 3, y, on ? (hotNow ? PAL.r : PAL.y) : PAL.d, 0, true);
        // the bar: the cannon's heat, any other weapon's reload
        if (on) { if (w.heat) bar(3 + textW(`${i + 1} ${w.name}`) + 4, y + 1, 24, 5, heat, hot ? PAL.r : PAL.o, PAL.k); else bar(3 + textW(`${i + 1} ${w.name}`) + 4, y + 1, 24, 5, 1 - Math.max(0, wcd[i]) / w.cd, PAL.l, PAL.k); }
      });
      if (pEmp > 0 && Math.floor(st.time * 6) % 2) text('SYSTEMS DOWN!', W / 2, H / 2 - 30, PAL.a, 1, true);
      else if (pBurn > 0 && Math.floor(st.time * 4) % 2) text('ON FIRE!', W / 2, H / 2 - 30, PAL.o, 1, true);
    }
    if (hurtT > 0) rect(0, 0, W, H, `rgba(200,30,45,${(0.3 * Math.min(1, hurtT / 0.3)).toFixed(3)})`);
    // the few buttons a touch screen needs: everything else is a gesture
    // going in close for a fight, or back out: a quick blink of the view, like a shutter
    if (cut > 0) { const k = Math.round((H / 2) * Math.sin((cut / 0.3) * Math.PI)); rect(0, 0, W, k, '#0c0d18'); rect(0, H - k, W, k, '#0c0d18'); }
    setTouchBtns([{ x: 4, y: H - 24, w: 34, h: 20, code: 'ArrowDown', label: 'BRAKE' }, { x: 40, y: H - 24, w: 40, h: 20, code: 'ShiftLeft', label: 'SHIELD' }, { x: 82, y: H - 24, w: 36, h: 20, code: 'KeyB', label: 'BOOST' }]);
  },
};


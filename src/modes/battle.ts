// The battle screen. A fight is not flown out in open space: when one starts, the two ships meet on a battlefield
// exactly one screen big. They begin in opposite corners, they are drawn a little smaller than usual and they fly
// slower, and a few solid rocks give cover. Everything here is measured in pixels on the screen.
import { g, view, rect, draw, small, ghost, text, textW, wrap, button, clicked, bar, PAL, narrow, LH } from '../core/gfx';
import { down, pressed, setTouchBtns, touch, gest } from '../core/input';
import { sfx } from '../core/audio';
import { hash2 } from '../core/rng';
import { game, Mode, push, removeMode, toast } from '../game';
import { maxHull, shipCrew, shieldTime, shieldRecharge, reloadRate, launcherCharge, ammoOf, gadgetCharge, launcherRecoil } from '../state';
import { WEAPONS, WeaponId, Weapon, AUGMENTS, AMMO_IDS, Skill, GADGETS, GadgetId } from '../data';
import { shipFacingSmall, pirateFacing, rocketFacing, rockSprite } from '../art';
import { shipScreen } from './screens';
import { pauseButton } from './pause';

export type BattleResult = 'won' | 'lost' | 'fled';
/** level = how tough the enemy is (0-4); guns = its weapons (its level's usual ones if not given); first = it gets the first shot. */
export interface BattleSetup { level: number; guns?: WeaponId[]; first?: boolean; onEnd: (result: BattleResult, why: string) => void }

export const PIRATE_HP = [10, 16, 22, 30, 40];
export const PIRATE_GUNS: WeaponId[][] = [['cannon'], ['cannon', 'missile'], ['laser', 'flame'], ['laser', 'homing', 'ion'], ['emp', 'torpedo', 'laser']];
/** the best skill among crew posted to a ship station (helm, shields, weapons, engines) */
export const posted = (job: string, skill: Skill) => shipCrew(game.st).reduce((m, c) => (c.job === job ? Math.max(m, c.skills[skill]) : m), 0);

interface Body { x: number; y: number; vx: number; vy: number; angle: number }
/**
 * The enemy. It closes in, AIMS (a dotted line and a ring closing on its gun give you time to react), FIRES a
 * burst along the line it locked, flies on past, and takes a moment to come about - tail toward you. A perfectly
 * timed block of its attack staggers it. pt = seconds left in the phase; gun = which of its weapons this attack uses.
 */
interface Foe extends Body {
  lv: number; hp: number; full: number; guns: WeaponId[]; shield: number; burn: number; emp: number; ion: number; flash: number; strafe: number;
  phase: 'close' | 'windup' | 'burst' | 'pass' | 'recover' | 'stagger'; pt: number; gun: number; fired: number; wind: number; mf: number;
}
/** Anything fired: a bullet, a missile, a mine waiting, or the flash of a beam (x2, y2 = where the beam ends). */
interface Shot {
  x: number; y: number; vx: number; vy: number; t: number; life: number; w: WeaponId; fromP: boolean; kind: Weapon['kind'] | 'bomblet' | 'beam'; dmg: number; x2?: number; y2?: number;
  /** a beam stays on the gun that fired it: (ox, oy) = where its ship was when last seen; rigid = the far end moves along too */
  ox?: number; oy?: number; rigid?: boolean;
}
interface Rock { x: number; y: number; r: number; dmg: number; seed: number }
/** A bit of scrap from a scrap bomb: it stops one shot or sets off one missile - anybody's - and is gone. */
interface Scrap { x: number; y: number; vx: number; vy: number; t: number; look: number }
interface Part { x: number; y: number; vx: number; vy: number; t: number; c: string }

/** how far in front of a ship's middle its gun is, how close a shot must pass to hit you / the enemy, and how close two ships can get */
const NOSE = 7, MY_R = 5, FOE_R = 6, SHIP_GAP = 12;
/** how far outside a ship's hull (in pixels) a passing plain missile still turns in to hit it */
const MISSILE_NUDGE = 3;
/** Radians turned per screen point of sideways swipe. */
const SWIPE_TURN = 0.012;
const FUEL_BURN = 0.07;
/** how long a scrap cloud lasts, and how long a homing missile needs your aim held on the enemy */
const SCRAP_LIFE = 24, LOCK_TIME = 3;
// A block is PERFECT when the shield went up no more than this long before the hit (and had been down a while
// first, so it cannot be had by hammering the key): it stops anything, costs nothing and staggers the attacker.
const PERFECT = 0.3;
/** how fast a coasting ship loses its speed (per second), how long a cloak lasts and how long a decoy does */
const DRAG = 0.6, CLOAK_TIME = 3.5, DECOY_TIME = 4.5, PHASE_TIME = 2;
/** how long the drive takes to charge for warping out of a fight */
const WARP_TIME = 10;

let setup: BattleSetup = { level: 0, onEnd: () => {} };
let me: Body = { x: 0, y: 0, vx: 0, vy: 0, angle: 0 }, foe: Foe | null = null;
let shots: Shot[] = [], parts: Part[] = [], rocks: Rock[] = [], scraps: Scrap[] = [], booms: { x: number; y: number; t: number }[] = [];
// your side: the armed weapon in use, each weapon's reload, the cannon's heat, the shield's charge, and how long
// the ship stays on fire / knocked out by EMP / slowed by ion
let sel = 0, cds: Partial<Record<WeaponId, number>> = {}, heat = 0, hot = false, idle = 9, shE = 1, shLock = false, shOn = false, pBurn = 0, pEmp = 0, pIon = 0, hurtT = 0, mfT = 0;
let shUpT = 9, shDownT = 9, perfectOK = false, perfectT = 0, perfects = 0;
// the maneuver device: its charge, and what it has going. (seenX, seenY) = where the enemy last saw you.
let gadE = 1, boostT = 0, lastTap = -9, cloakT = 0, phaseT = 0, seenX = 0, seenY = 0, gadgetWas: GadgetId | null = null;
let decoy: { x: number; y: number; angle: number; t: number } | null = null;
let rings: { x: number; y: number; t: number; r: number; c: string }[] = [];
// warpT = how long the drive has been charging to warp out (-1 = it is not)
let lockT = 0, warpT = -1, time = 0, intro = 0, bumpCd = 0, noAmmoT = 0;
let ending: { res: BattleResult; t: number; why: string } | null = null;
let armedWas = '', loadedWas: WeaponId = 'missile';

/** The battlefield: the screen, less the bars along the top and bottom (and the buttons of a touch screen). */
const field = () => { const bars = narrow() ? 22 : 12; return { x0: 4, y0: bars + 3, x1: view.w - 4, y1: view.h - bars - (touch.on ? 24 : 0) - 3 }; };

function puff(x: number, y: number, n: number, c: string, sp = 40) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.28, v = Math.random() * sp;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0.3 + Math.random() * 0.4, c });
  }
}
/** A ship blows up: a flash, a ring, and bursts of sparks one after another. */
function explode(x: number, y: number) {
  booms.push({ x, y, t: 0 });
  puff(x, y, 30, PAL.o, 55); puff(x, y, 14, PAL.y, 35); puff(x, y, 8, PAL.w, 20);
  sfx('boom');
}

/** Begin a fight: the two ships in opposite corners, a few rocks between them. */
export function startBattle(s: BattleSetup) {
  setup = s;
  const f = field(), lv = Math.max(0, Math.min(4, s.level)), guns = s.guns ?? PIRATE_GUNS[lv];
  me = { x: f.x0 + 22, y: f.y1 - 20, vx: 0, vy: 0, angle: 0 };
  foe = { x: f.x1 - 22, y: f.y0 + 20, vx: 0, vy: 0, angle: 0, lv, hp: PIRATE_HP[lv], full: PIRATE_HP[lv], guns, shield: 0, burn: 0, emp: 0, ion: 0, flash: 0, strafe: Math.random() < 0.5 ? 1 : -1, phase: 'close', pt: 0, gun: 0, fired: 0, wind: 1, mf: 0 };
  me.angle = Math.atan2(foe.y - me.y, foe.x - me.x); foe.angle = me.angle + Math.PI;
  if (s.first) { foe.phase = 'windup'; foe.pt = foe.wind = 1; } // (it gets the first shot)
  // a few rocks, clear of both corners and of each other
  rocks = [];
  const want = Math.max(2, Math.min(4, Math.round(((f.x1 - f.x0) * (f.y1 - f.y0)) / 15000)));
  for (let tries = 0; rocks.length < want && tries < 200; tries++) {
    const r = 5 + Math.floor(Math.random() * 5), x = f.x0 + 18 + Math.random() * (f.x1 - f.x0 - 36), y = f.y0 + 16 + Math.random() * (f.y1 - f.y0 - 32);
    if (Math.hypot(x - me.x, y - me.y) < 50 || Math.hypot(x - foe.x, y - foe.y) < 50 || rocks.some((q) => Math.hypot(q.x - x, q.y - y) < 44)) continue;
    rocks.push({ x, y, r, dmg: 0, seed: Math.floor(Math.random() * 1e6) });
  }
  shots = []; parts = []; scraps = []; booms = []; ending = null;
  sel = 0; cds = {}; heat = 0; hot = false; idle = 9; shE = 1; shLock = shOn = false; pBurn = pEmp = pIon = 0; hurtT = 0; mfT = 0;
  shUpT = shDownT = 9; perfectOK = false; perfectT = 0; perfects = 0;
  gadE = 1; boostT = 0; lastTap = -9; cloakT = 0; phaseT = 0; decoy = null; rings = []; seenX = me.x; seenY = me.y; gadgetWas = game.st.gadget; lockT = 0; warpT = -1; time = 0; intro = 1.3; bumpCd = 0; noAmmoT = 0;
  cds.launcher = launcherCharge(game.st) * 0.5; // (the cannon comes into a fight half charged)
  armedWas = game.st.armed.join(); loadedWas = game.st.loaded;
  push(battleMode);
}

// ---------------------------------------------------------------- rocks and scrap
const rockAt = (x: number, y: number, pad = 0): Rock | null => rocks.find((q) => Math.hypot(q.x - x, q.y - y) < q.r + pad) ?? null;
const scrapAt = (x: number, y: number, pad = 0): Scrap | null => scraps.find((q) => Math.hypot(q.x - x, q.y - y) < 3 + pad) ?? null;
/** the first rock or bit of scrap a shot meets on its way from one point to another, and where */
function onPath(x0: number, y0: number, x1: number, y1: number, scrapToo: boolean): { rock?: Rock; scrap?: Scrap; x: number; y: number } | null {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 1.5));
  for (let i = 1; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n, rock = rockAt(x, y);
    if (rock) return { rock, x, y };
    const scrap = scrapToo ? scrapAt(x, y, 0.5) : null;
    if (scrap) return { scrap, x, y };
  }
  return null;
}
/** A rock takes a hit: the big ones stand a good few before they break up. */
function hitRock(q: Rock, dmg: number) {
  q.dmg += Math.max(0.5, dmg);
  if (q.dmg >= q.r * 1.6) { rocks = rocks.filter((k) => k !== q); puff(q.x, q.y, 12, '#9a8c8c', 45); sfx('boom'); }
  else { puff(q.x, q.y, 4, '#9a8c8c', 25); sfx('hit'); }
}
function hitScrap(q: Scrap) {
  scraps = scraps.filter((k) => k !== q);
  puff(q.x, q.y, 3, PAL.s, 25);
}
/** Rocks are solid: a ship that runs into one is stopped by it, and bounces off a little. */
function bumpRock(o: Body) {
  const q = rockAt(o.x, o.y, 5);
  if (!q) return;
  const d = Math.hypot(o.x - q.x, o.y - q.y) || 1, nx = (o.x - q.x) / d, ny = (o.y - q.y) / d, vn = o.vx * nx + o.vy * ny;
  o.x = q.x + nx * (q.r + 5); o.y = q.y + ny * (q.r + 5);
  if (vn < 0) { o.vx -= 1.3 * vn * nx; o.vy -= 1.3 * vn * ny; }
}
/** The edge of the battlefield holds a ship in. Returns which way is out, if the ship is against it. */
function wall(o: Body, bounce: number): { nx: number; ny: number } | null {
  const f = field(), pad = 6;
  let nx = 0, ny = 0;
  if (o.x < f.x0 + pad) { o.x = f.x0 + pad; nx = -1; if (o.vx < 0) o.vx *= -bounce; } else if (o.x > f.x1 - pad) { o.x = f.x1 - pad; nx = 1; if (o.vx > 0) o.vx *= -bounce; }
  if (o.y < f.y0 + pad) { o.y = f.y0 + pad; ny = -1; if (o.vy < 0) o.vy *= -bounce; } else if (o.y > f.y1 - pad) { o.y = f.y1 - pad; ny = 1; if (o.vy > 0) o.vy *= -bounce; }
  return nx || ny ? { nx, ny } : null;
}

// ---------------------------------------------------------------- hits
function killFoe() {
  if (!foe) return;
  explode(foe.x, foe.y);
  foe = null;
  if (!ending) ending = { res: 'won', t: 2.3, why: '' }; // (the result waits until the explosion has been seen)
}
/**
 * A weapon lands on the enemy (onFoe), or on you.
 * An enemy hit from behind, or while staggered, is EXPOSED: half as much damage again, and its shield does not count.
 * Your own shield stops some kinds of damage and halves the rest - but a perfectly timed block stops anything.
 */
function strike(onFoe: boolean, id: WeaponId, dmg: number) {
  const w = WEAPONS[id], st = game.st, sh = st.ship;
  let k = 1; // how much gets through
  if (onFoe) {
    const who = foe;
    if (!who) return;
    // from behind = the blow travels the way the enemy is pointing
    const d = Math.hypot(who.x - me.x, who.y - me.y) || 1, rear = ((who.x - me.x) / d) * Math.cos(who.angle) + ((who.y - me.y) / d) * Math.sin(who.angle) > 0.45;
    const exposed = rear || who.phase === 'stagger';
    if (exposed) { k = 1.5; puff(who.x, who.y, 7, PAL.y, 50); }
    else if (who.shield > 0 && w.kind !== 'torpedo') { if (w.type === 'kinetic') { puff(who.x, who.y, 5, PAL.a); sfx('zap'); return; } k = 0.5; }
    who.hp -= dmg * k; who.flash = exposed ? 0.25 : 0.15;
    if (w.type === 'fire') who.burn = 4 * k;
    if (w.type === 'emp') { who.emp = 3 * k; who.shield = 0; }
    if (w.type === 'ion') { who.ion = 3 * k; who.shield = 0; }
    sfx('hit');
    if (who.hp <= 0) killFoe();
    return;
  }
  if (ending) return; // (it is all over already)
  if (shOn && perfectOK && shUpT <= PERFECT) {
    // a perfect block: nothing gets through, the shield is as good as new, and whoever fired is knocked off balance
    puff(me.x, me.y, 14, PAL.a, 70); puff(me.x, me.y, 6, PAL.w, 40);
    sfx('good');
    shE = 1; shLock = false; perfectT = 0.7; perfects++;
    if (foe) { foe.phase = 'stagger'; foe.pt = 1.6; foe.shield = 0; }
    return;
  }
  if (shOn) {
    const stops = w.type === 'kinetic' || st.augments.some((a) => AUGMENTS[a].stops.includes(w.type));
    // (a torpedo goes straight through a plain shield; blast plating takes half of it)
    if (w.kind === 'torpedo') k = stops ? 0.5 : 1;
    else if (stops) { puff(me.x, me.y, 6, PAL.a); sfx('zap'); return; }
    else k = 0.5;
  }
  sh.hull -= dmg * k; hurtT = 0.3;
  if (w.type === 'fire') pBurn = 4 * k;
  if (w.type === 'emp') { pEmp = 2.5 * k; shOn = false; }
  if (w.type === 'ion') { pIon = 3 * k; shE = 0; shLock = true; shOn = false; }
  if (dmg * k > 0) sfx('hit');
  if (sh.hull <= 0) lose('The pirates shot your ship to bits.');
}
function lose(why: string) {
  if (ending) return;
  explode(me.x, me.y);
  me.vx = me.vy = 0; shOn = false;
  game.st.ship.hull = Math.min(0, game.st.ship.hull);
  ending = { res: 'lost', t: 2.3, why };
}
/** An explosion: the other side's ship within reach is hit, and rocks and scrap too. */
function blast(x: number, y: number, r: number, id: WeaponId, dmg: number, fromP: boolean) {
  puff(x, y, 12, PAL.o, 55); puff(x, y, 6, PAL.y, 30);
  sfx('boom');
  for (const q of [...rocks]) if (Math.hypot(q.x - x, q.y - y) < r + q.r) hitRock(q, dmg);
  for (const q of [...scraps]) if (Math.hypot(q.x - x, q.y - y) < r + 2) hitScrap(q);
  if (fromP) { if (foe && Math.hypot(foe.x - x, foe.y - y) < r + FOE_R) strike(true, id, dmg); }
  else if (phaseT <= 0 && Math.hypot(me.x - x, me.y - y) < r + MY_R) strike(false, id, dmg);
}

/** Fire a weapon from (x, y) along `ang`. (vx, vy) = how fast whoever fired it is moving. */
function launch(id: WeaponId, x: number, y: number, ang: number, fromP: boolean, vx: number, vy: number) {
  const w = WEAPONS[id], own: Body | null = fromP ? me : foe;
  const shot = (a: number, kind: Shot['kind'], speed = w.speed, life = w.life, dmg = w.dmg) => shots.push({ x, y, vx: vx + Math.cos(a) * speed, vy: vy + Math.sin(a) * speed, t: 0, life, w: id, fromP, kind, dmg });
  const beam = (x1: number, y1: number, x2: number, y2: number, held: boolean, rigid = false) => shots.push({ x: x1, y: y1, vx: 0, vy: 0, t: 0, life: w.life, w: id, fromP, kind: 'beam', dmg: 0, x2, y2, ox: held ? own?.x : undefined, oy: held ? own?.y : undefined, rigid });
  if (w.kind === 'spread') for (let i = -2; i <= 2; i++) shot(ang + i * 0.14, 'shot');
  else if (w.kind === 'mine') shots.push({ x: x - Math.cos(ang) * 14, y: y - Math.sin(ang) * 14, vx: vx * 0.3, vy: vy * 0.3, t: 0, life: w.life, w: id, fromP, kind: 'mine', dmg: w.dmg });
  else if (w.kind === 'rail') {
    // straight to the first thing in the way, at once
    let ex = x, ey = y;
    for (let d = 0; d < 420; d += 1.5) {
      ex = x + Math.cos(ang) * d; ey = y + Math.sin(ang) * d;
      const rock = rockAt(ex, ey);
      if (rock) { hitRock(rock, w.dmg); break; }
      const scrap = d > 4 ? scrapAt(ex, ey, 0.5) : null;
      if (scrap) { hitScrap(scrap); break; }
      if (fromP) { if (foe && Math.hypot(foe.x - ex, foe.y - ey) < FOE_R) { strike(true, id, w.dmg); break; } }
      else if (phaseT <= 0 && Math.hypot(me.x - ex, me.y - ey) < MY_R) { strike(false, id, w.dmg); break; }
    }
    beam(x, y, ex, ey, true, true);
  } else if (w.kind === 'arc') {
    // lightning to the other ship, if it is in reach
    const t = fromP ? foe : decoy ?? (cloakT > 0 ? null : me);
    if (t && Math.hypot(t.x - x, t.y - y) < 110) { beam(x, y, t.x, t.y, true); if (fromP || t === me) strike(fromP, id, w.dmg); else popDecoy(); }
    else beam(x, y, x + Math.cos(ang) * 30, y + Math.sin(ang) * 30, true, true); // nothing in reach: it fizzles
  } else shot(ang, w.kind);
}

function popDecoy() {
  if (!decoy) return;
  puff(decoy.x, decoy.y, 8, PAL.a, 30);
  decoy = null;
}

/** Set the maneuver device off. */
function useGadget(id: GadgetId) {
  const f = field(), cs = Math.cos(me.angle), sn = Math.sin(me.angle);
  gadE = 0;
  if (id === 'burner') {
    // a kick along the nose
    boostT = 0.6;
    me.vx += cs * 80; me.vy += sn * 80;
    for (let i = 0; i < 8; i++) parts.push({ x: me.x - cs * 6, y: me.y - sn * 6, vx: me.vx - cs * (30 + Math.random() * 40) + (Math.random() - 0.5) * 20, vy: me.vy - sn * (30 + Math.random() * 40) + (Math.random() - 0.5) * 20, t: 0.4, c: Math.random() < 0.5 ? PAL.a : PAL.w });
  } else if (id === 'blink') {
    // a jump ahead - as far as there is room: not into a rock, not on top of the enemy, not off the battlefield
    const x0 = me.x, y0 = me.y;
    let d = 58;
    for (; d > 0; d -= 2) {
      const x = x0 + cs * d, y = y0 + sn * d;
      if (x < f.x0 + 6 || x > f.x1 - 6 || y < f.y0 + 6 || y > f.y1 - 6 || rockAt(x, y, 6) || (foe && Math.hypot(foe.x - x, foe.y - y) < SHIP_GAP)) continue;
      break;
    }
    d = Math.max(0, d);
    me.x = x0 + cs * d; me.y = y0 + sn * d;
    puff(x0, y0, 10, PAL.a, 30); puff(me.x, me.y, 10, PAL.w, 30);
    rings.push({ x: x0, y: y0, t: 0, r: 9, c: PAL.a }, { x: me.x, y: me.y, t: 0, r: 9, c: PAL.w });
  } else if (id === 'pulse') {
    // a burst round the ship: an enemy in it loses its weapons and shield for a while, and missiles in it are dead
    const r = 36;
    rings.push({ x: me.x, y: me.y, t: 0, r, c: PAL.a }, { x: me.x, y: me.y, t: -0.06, r, c: PAL.w });
    puff(me.x, me.y, 16, PAL.a, 80);
    if (foe && Math.hypot(foe.x - me.x, foe.y - me.y) < r + FOE_R) { foe.emp = 2.5; foe.shield = 0; foe.flash = 0.15; }
    for (const s of shots) if (['missile', 'homing', 'torpedo', 'bomblet', 'mine', 'cluster'].includes(s.kind) && Math.hypot(s.x - me.x, s.y - me.y) < r) { puff(s.x, s.y, 4, PAL.a, 20); s.t = s.life + 1; }
  } else if (id === 'decoy') {
    // a false ship, left where you are: the enemy goes for it until it is hit or fades
    decoy = { x: me.x, y: me.y, angle: me.angle, t: DECOY_TIME };
    puff(me.x, me.y, 8, PAL.a, 25);
  } else if (id === 'repel') {
    // everything close by is thrown outward: the enemy (which loses its aim), shots, mines, scrap
    const r = 46;
    rings.push({ x: me.x, y: me.y, t: 0, r, c: PAL.l });
    if (foe) {
      const d = Math.hypot(foe.x - me.x, foe.y - me.y) || 1;
      if (d < r + FOE_R) { foe.vx += ((foe.x - me.x) / d) * 110; foe.vy += ((foe.y - me.y) / d) * 110; if (foe.phase !== 'stagger') { foe.phase = 'recover'; foe.pt = 0.9; } }
    }
    for (const s of shots) {
      const d = Math.hypot(s.x - me.x, s.y - me.y) || 1;
      if (s.kind === 'beam' || d > r) continue;
      const sp = Math.max(70, Math.hypot(s.vx, s.vy));
      s.vx = ((s.x - me.x) / d) * sp; s.vy = ((s.y - me.y) / d) * sp;
    }
    for (const q of scraps) { const d = Math.hypot(q.x - me.x, q.y - me.y) || 1; if (d < r) { q.vx += ((q.x - me.x) / d) * 80; q.vy += ((q.y - me.y) / d) * 80; } }
  } else if (id === 'phase') {
    // out of step with everything for a moment: shots and blasts go straight through
    phaseT = PHASE_TIME;
    rings.push({ x: me.x, y: me.y, t: 0, r: 12, c: PAL.y });
    puff(me.x, me.y, 12, PAL.y, 30);
  } else {
    // cloaked: the enemy cannot see you, so it cannot aim - until the cloak runs down, or you fire
    cloakT = CLOAK_TIME;
    puff(me.x, me.y, 12, PAL.d, 30);
  }
  sfx('zap');
}

/** A scrap bomb goes off: a cloud of scrap round the spot, which drifts to a stop. */
function scrapBurst(x: number, y: number) {
  puff(x, y, 10, PAL.s, 50); puff(x, y, 5, PAL.w, 30);
  sfx('boom');
  // (thick enough that a missile flying through the cloud nearly always meets a piece)
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * 6.28 + Math.random() * 0.3, v = 30 + Math.random() * 75;
    scraps.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: SCRAP_LIFE - Math.random() * 4, look: Math.floor(Math.random() * 4) });
  }
}

/** Move everything that has been fired, and see what it hits. */
function stepShots(dt: number) {
  const born: Shot[] = [], f = field();
  for (const s of shots) {
    s.t += dt;
    if (s.kind === 'beam') {
      // (a beam is drawn from the gun, wherever the ship has got to since: it never hangs in space behind it)
      const o = s.fromP ? me : foe;
      if (o && s.ox !== undefined && s.oy !== undefined) {
        const dx = o.x - s.ox, dy = o.y - s.oy;
        s.x += dx; s.y += dy; s.ox = o.x; s.oy = o.y;
        if (s.rigid) { s.x2! += dx; s.y2! += dy; }
      }
      continue;
    }
    const w = WEAPONS[s.w];
    const boom = s.kind === 'missile' || s.kind === 'homing' || s.kind === 'torpedo' || s.kind === 'bomblet' || s.kind === 'mine';
    const end = () => { s.t = s.life + 1; };
    if (s.kind === 'homing') {
      // turn toward the target
      const t = s.fromP ? foe : decoy ?? (cloakT > 0 ? null : me); // (theirs go for a decoy, and lose a cloaked ship)
      if (t) {
        const cur = Math.atan2(s.vy, s.vx), want = Math.atan2(t.y - s.y, t.x - s.x), turn = Math.max(-4.2 * dt, Math.min(4.2 * dt, Math.atan2(Math.sin(want - cur), Math.cos(want - cur))));
        const sp = Math.hypot(s.vx, s.vy); s.vx = Math.cos(cur + turn) * sp; s.vy = Math.sin(cur + turn) * sp;
      }
    } else if (s.kind === 'missile' || s.kind === 'torpedo') {
      s.vx *= 1 + 0.6 * dt; s.vy *= 1 + 0.6 * dt;
      // a plain missile has just enough of a seeker to turn in on a ship it would miss by a pixel or two
      const t = s.kind !== 'missile' ? null : s.fromP ? foe : decoy ?? (cloakT > 0 ? null : me);
      if (t) { const d = Math.hypot(t.x - s.x, t.y - s.y) || 1, sp = Math.hypot(s.vx, s.vy); if (d < (s.fromP ? FOE_R : MY_R) + MISSILE_NUDGE) { s.vx = ((t.x - s.x) / d) * sp; s.vy = ((t.y - s.y) / d) * sp; } }
    }
    else if (s.kind === 'mine') { s.vx *= 1 - 2 * dt; s.vy *= 1 - 2 * dt; }
    else if (s.kind === 'cluster' && s.t >= s.life) {
      const a0 = Math.atan2(s.vy, s.vx);
      for (let k = 0; k < 6; k++) { const a = a0 + (k - 2.5) * 0.36; born.push({ x: s.x, y: s.y, vx: Math.cos(a) * 80, vy: Math.sin(a) * 80, t: 0, life: 0.5, w: s.w, fromP: s.fromP, kind: 'bomblet', dmg: s.dmg }); }
      puff(s.x, s.y, 6, PAL.y);
      continue;
    } else if (s.kind === 'scrap' && s.t >= s.life) { scrapBurst(s.x, s.y); continue; }
    const x0 = s.x, y0 = s.y;
    s.x += s.vx * dt; s.y += s.vy * dt;
    if (s.x < f.x0 - 8 || s.x > f.x1 + 8 || s.y < f.y0 - 8 || s.y > f.y1 + 8) { end(); continue; } // off the battlefield
    if (boom && s.kind !== 'mine' && Math.random() < 0.5) parts.push({ x: s.x, y: s.y, vx: 0, vy: 0, t: 0.25, c: PAL.s }); // smoke trail
    const hit = () => { if (boom) blast(s.x, s.y, s.kind === 'torpedo' ? 15 : s.kind === 'bomblet' ? 8 : 11, s.w, s.dmg, s.fromP); end(); };
    if (s.kind === 'mine') {
      // armed after a moment: goes off when the other side's ship comes close
      if (s.t > 0.6 && (s.fromP ? !!foe && Math.hypot(foe.x - s.x, foe.y - s.y) < 12 : Math.hypot(me.x - s.x, me.y - s.y) < 11)) hit();
      continue;
    }
    // a rock in the way stops a shot or a missile dead (and is chipped by it), and so does a bit of scrap - whoever fired
    const on = onPath(x0, y0, s.x, s.y, s.kind !== 'scrap');
    if (on) {
      s.x = on.x; s.y = on.y;
      if (on.scrap) hitScrap(on.scrap);
      if (s.kind === 'scrap') { scrapBurst(s.x, s.y); end(); }
      else if (boom && on.scrap) {
        // a missile that meets scrap goes off there and then, too early to hurt a ship - it just tears a hole in the cloud
        puff(s.x, s.y, 10, PAL.o, 45); puff(s.x, s.y, 5, PAL.y, 25); sfx('boom');
        for (const q of [...scraps]) if (Math.hypot(q.x - s.x, q.y - s.y) < 7) hitScrap(q);
        end();
      } else if (boom) hit();
      else { if (on.rock) hitRock(on.rock, w.type === 'emp' ? 0.5 : s.dmg); puff(s.x, s.y, 3, w.color); end(); }
      continue;
    }
    if (s.kind === 'scrap') continue; // (a scrap bomb hits nothing: it bursts where it gets to)
    // (a shot of theirs that reaches the decoy is wasted on it)
    if (!s.fromP && decoy && Math.hypot(decoy.x - s.x, decoy.y - s.y) < MY_R) { popDecoy(); if (boom) hit(); else { puff(s.x, s.y, 4, w.color); end(); } continue; }
    if (s.fromP) {
      if (foe && Math.hypot(foe.x - s.x, foe.y - s.y) < FOE_R) { if (boom) hit(); else { strike(true, s.w, s.dmg); puff(s.x, s.y, 4, w.color); end(); } }
    } else if (!ending && phaseT <= 0 && Math.hypot(me.x - s.x, me.y - s.y) < MY_R) { if (boom) hit(); else { strike(false, s.w, s.dmg); puff(s.x, s.y, 4, w.color); end(); } }
  }
  // (a missile that runs out of fuel goes off where it is)
  for (const s of shots) if (s.t >= s.life && s.t < s.life + 1 && (s.kind === 'missile' || s.kind === 'homing' || s.kind === 'torpedo')) puff(s.x, s.y, 5, PAL.s, 25);
  shots = shots.filter((s) => s.t < s.life).concat(born);
}

/** Start charging the drive to warp out of the fight - or, if it is charging, call it off. */
function toggleWarp() {
  if (ending || intro > 0 || !foe) return;
  warpT = warpT >= 0 ? -1 : 0;
  sfx(warpT >= 0 ? 'ui' : 'bad');
}

/** Load the next kind of missile there is some of. The cannon has to charge again for it. */
function nextAmmo() {
  const st = game.st, have = AMMO_IDS.filter((id) => ammoOf(st, id) > 0);
  if (!st.armed.includes('launcher')) return;
  if (have.length < 2 && (have[0] === st.loaded || !have.length)) { sfx('bad'); return; }
  st.loaded = have[(have.indexOf(st.loaded) + 1) % have.length];
  sfx('ui');
}

game.dbg.battle = () => ({ me, foe, shots: shots.map((q) => ({ x: q.x, y: q.y, vx: q.vx, vy: q.vy, kind: q.kind, fromP: q.fromP })), rocks, scraps: scraps.length, scrapList: scraps, lockT, warpT, intro, ending: ending ? ending.res : '', shE, shOn, gadE, cloakT, decoy, perfects, sel, cds, heat, hot, field: field() });
game.dbg.foeHp = (n: number) => { if (foe) foe.hp = n; };

export const battleMode: Mode = {
  canPause: () => true,
  help: 'battle',
  music: 'battle',
  resume() {
    // back from the ship control panel: a newly armed weapon takes a moment to come on line, and a different
    // kind of missile has to be charged up from nothing
    const st = game.st;
    lastTap = -9;
    if (st.armed.join() !== armedWas) { for (const id of st.armed) if (!armedWas.split(',').includes(id)) cds[id] = Math.max(cds[id] ?? 0, 2.5); sel = Math.min(sel, st.armed.length - 1); }
    armedWas = st.armed.join();
    if (st.gadget !== gadgetWas) { gadgetWas = st.gadget; gadE = 0; } // (a device just fitted has to charge up)
  },
  update(dt) {
    const st = game.st, sh = st.ship;
    time += dt;
    for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.t -= dt; }
    parts = parts.filter((p) => p.t > 0);
    if (pressed('Tab', 'KeyC')) { push(shipScreen()); return; }
    if (intro > 0) { intro -= dt; return; }
    bumpCd -= dt; noAmmoT -= dt;
    const gone = !!ending && ending.res === 'lost';

    // ---- flight: the same rules as out in space, only slower
    let thrust = false;
    if (!gone && ending?.res !== 'fled') {
      const eng = sh.parts.engine, turn = (2.3 + 0.5 * sh.parts.gyro) * (1 + 0.05 * posted('helm', 'pilot')), acc = (32 + 12 * eng) * (pIon > 0 ? 0.4 : 1), vmax = 62 + 12 * eng;
      if (down('ArrowLeft', 'KeyA')) me.angle -= turn * dt;
      me.angle += gest.dx * view.scale * SWIPE_TURN; // touch: swipe sideways to turn
      if (down('ArrowRight', 'KeyD')) me.angle += turn * dt;
      thrust = down('ArrowUp', 'KeyW') || gest.n >= 2; // touch: two fingers down = thrust
      const dry = sh.fuel <= 0;
      // the maneuver device: tap thrust twice quickly (or its button)
      let wantGad = pressed('KeyB');
      if (pressed('ArrowUp', 'KeyW')) { const now = performance.now() / 1000; if (now - lastTap < 0.3) wantGad = true; lastTap = wantGad ? -9 : now; }
      if (wantGad && st.gadget && gadE >= 1 && pEmp <= 0 && !ending) useGadget(st.gadget);
      if (thrust) {
        const a = acc * (dry ? 0.25 : 1); // (an empty tank still leaves the emergency thrusters)
        me.vx += Math.cos(me.angle) * a * dt; me.vy += Math.sin(me.angle) * a * dt;
        sh.fuel = Math.max(0, sh.fuel - FUEL_BURN * dt);
        if (Math.random() < (dry ? 0.2 : 0.6)) {
          const k = Math.floor(Math.random() * 3) - 1, back = k ? 4.5 : 6; // (one of the three engines: the tail or a wing prong)
          parts.push({ x: me.x - Math.cos(me.angle) * back - Math.sin(me.angle) * k * 5, y: me.y - Math.sin(me.angle) * back + Math.cos(me.angle) * k * 5, vx: me.vx - Math.cos(me.angle) * 30 + (Math.random() - 0.5) * 12, vy: me.vy - Math.sin(me.angle) * 30 + (Math.random() - 0.5) * 12, t: 0.3, c: Math.random() < 0.5 ? PAL.y : PAL.o });
        }
      }
      const brake = down('ArrowDown', 'KeyS'), damp = Math.max(0, 1 - (brake ? 2.2 : DRAG) * dt); // (left alone, the ship slowly comes to a stop)
      me.vx *= damp; me.vy *= damp;
      const sp = Math.hypot(me.vx, me.vy), top = vmax + 80 * Math.max(0, Math.min(1, boostT / 0.3)); // (an afterburner may briefly outrun the engine)
      if (sp > top) { me.vx *= top / sp; me.vy *= top / sp; }
      me.x += me.vx * dt; me.y += me.vy * dt;
      bumpRock(me);
      wall(me, 0); // (the edge of the battlefield holds you in)
    }
    // ---- warping out: X (or the WARP button) starts the drive charging, and ten seconds later the ship is gone.
    // Pressing it again calls it off. The charge stands still while an EMP has the ship's systems down.
    if (pressed('KeyX')) toggleWarp();
    if (warpT >= 0 && !ending) {
      if (!foe) warpT = -1;
      else if (pEmp <= 0 && (warpT += dt) >= WARP_TIME) {
        ending = { res: 'fled', t: 0.8, why: '' };
        puff(me.x, me.y, 16, PAL.a, 60); puff(me.x, me.y, 8, PAL.w, 30);
        sfx('good');
      } else if (Math.random() < 0.3 + 0.05 * warpT) {
        // sparks drawn in toward the ship, thicker as the moment comes
        const a = Math.random() * 6.28, d = 14 + Math.random() * 6;
        parts.push({ x: me.x + Math.cos(a) * d, y: me.y + Math.sin(a) * d, vx: me.vx - Math.cos(a) * 40, vy: me.vy - Math.sin(a) * 40, t: 0.3, c: Math.random() < 0.5 ? PAL.a : PAL.w });
      }
    }

    // ---- weapons: 1-4 pick one of the armed weapons, Q steps through them, R loads the next kind of missile
    const armed = st.armed;
    for (let i = 0; i < armed.length; i++) if (pressed('Digit' + (i + 1))) sel = i;
    if (pressed('KeyQ') && armed.length > 1) { sel = (sel + 1) % armed.length; sfx('ui'); }
    sel = Math.max(0, Math.min(armed.length - 1, sel));
    if (pressed('KeyR')) nextAmmo();
    if (st.loaded !== loadedWas) { loadedWas = st.loaded; cds.launcher = launcherCharge(st); lockT = 0; } // (a fresh load needs a full charge)
    const gunner = 1 + 0.06 * posted('weapons', 'gunner'), reload = reloadRate(st) * gunner;
    for (const id of armed) cds[id] = (cds[id] ?? 0) - dt * (id === 'launcher' ? gunner : reload);
    // the cannon's barrel: five shots heat it right up, and then it must cool for three seconds
    idle += dt;
    if (hot) { heat -= (dt / 3) * reload; if (heat <= 0) { heat = 0; hot = false; } }
    else if (idle > 0.6) heat = Math.max(0, heat - 0.5 * dt);
    pBurn -= dt; pEmp -= dt; pIon -= dt; hurtT -= dt; mfT -= dt;
    if (pBurn > 0 && !ending) { sh.hull -= 0.5 * dt; if (sh.hull <= 0) lose('The fire got the better of your ship.'); }
    // a homing missile has to be locked on: hold the nose on the enemy for three seconds
    const id = armed[sel], homing = id === 'launcher' && st.loaded === 'homing' && ammoOf(st, 'homing') > 0 && !!foe && !ending;
    if (homing && foe) {
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(foe.y - me.y, foe.x - me.x) - me.angle), Math.cos(Math.atan2(foe.y - me.y, foe.x - me.x) - me.angle)));
      if (off < 0.3) { const was = lockT; lockT = Math.min(LOCK_TIME, lockT + dt); if (was < LOCK_TIME && lockT >= LOCK_TIME) sfx('good'); }
      else lockT = Math.max(0, lockT - 3 * dt);
    } else lockT = 0;
    if (down('Space') && !ending && pEmp <= 0 && id && (cds[id] ?? 0) <= 0) {
      const mx = me.x + Math.cos(me.angle) * NOSE, my = me.y + Math.sin(me.angle) * NOSE;
      if (id === 'launcher') {
        const kind = st.loaded, k = WEAPONS[kind];
        if (ammoOf(st, kind) <= 0) { if (noAmmoT <= 0) { noAmmoT = 1.5; sfx('bad'); toast(AMMO_IDS.some((a) => ammoOf(st, a) > 0) ? `NO ${k.name} LEFT - R LOADS ANOTHER KIND` : 'OUT OF MISSILES!', PAL.r); } }
        else if (kind === 'homing' && lockT < LOCK_TIME) { /* still locking on */ }
        else {
          launch(kind, mx, my, me.angle, true, me.vx, me.vy);
          st.ammo[kind] = ammoOf(st, kind) - 1;
          cds.launcher = launcherCharge(st); lockT = 0; mfT = 0.07; cloakT = 0;
          // (the cannon kicks: the first one hard enough to push the ship back, a better one less)
          { const kick = launcherRecoil(st); me.vx -= Math.cos(me.angle) * kick; me.vy -= Math.sin(me.angle) * kick; }
          sfx('shoot');
          if (ammoOf(st, kind) <= 0) {
            // the last one of its kind: the next kind there is goes into the cannon
            const next = AMMO_IDS.find((a) => ammoOf(st, a) > 0);
            if (next) { st.loaded = loadedWas = next; toast(`LAST ${k.name} GONE - LOADING ${WEAPONS[next].name}`, PAL.y); } else toast('THAT WAS YOUR LAST MISSILE!', PAL.r);
          }
        }
      } else {
        const w = WEAPONS[id];
        if (!(w.heat && hot)) {
          launch(id, mx, my, me.angle, true, me.vx, me.vy);
          cds[id] = w.cd; idle = 0; mfT = 0.07; cloakT = 0;
          if (w.heat) { heat += w.heat; if (heat >= 0.999) { heat = 1; hot = true; sfx('bad'); } }
          sfx('shoot');
        }
      }
    }
    // ---- shield: up for as long as the key is held and the charge lasts; it recharges while it is down
    const wasUp = shOn;
    if (down('ShiftLeft', 'ShiftRight', 'KeyF') && !shLock && shE > 0 && pEmp <= 0 && !gone) {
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
    // the maneuver device recharges (a cloak only once it is off again); a decoy fades; the enemy keeps track of you
    boostT -= dt; cloakT -= dt; phaseT -= dt;
    if (st.gadget && cloakT <= 0 && phaseT <= 0) gadE = Math.min(1, gadE + dt / gadgetCharge(st, st.gadget));
    if (decoy && (decoy.t -= dt) <= 0) decoy = null;
    for (const q of rings) q.t += dt;
    rings = rings.filter((q) => q.t < 0.35);
    if (cloakT <= 0) { seenX = me.x; seenY = me.y; }

    // ---- scrap drifts to a stop, is pushed aside by a ship, and in the end is gone
    for (const q of scraps) {
      q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 1 - 3 * dt; q.vy *= 1 - 3 * dt; q.t -= dt;
      for (const o of foe ? [me, foe] : [me]) { const d = Math.hypot(q.x - o.x, q.y - o.y); if (d < 8) { const nx = d ? (q.x - o.x) / d : 1, ny = d ? (q.y - o.y) / d : 0; q.x = o.x + nx * 8; q.y = o.y + ny * 8; q.vx += nx * 20 + o.vx * 0.5; q.vy += ny * 20 + o.vy * 0.5; } }
      const f = field();
      q.x = Math.max(f.x0 + 2, Math.min(f.x1 - 2, q.x)); q.y = Math.max(f.y0 + 2, Math.min(f.y1 - 2, q.y));
    }
    scraps = scraps.filter((q) => q.t > 0);
    stepShots(dt);
    // explosions run their course: two more bursts after the first
    for (const b of booms) { const t0 = b.t; b.t += dt; for (const at of [0.16, 0.34]) if (t0 < at && b.t >= at) { puff(b.x + (Math.random() - 0.5) * 6, b.y + (Math.random() - 0.5) * 6, 16, Math.random() < 0.5 ? PAL.o : PAL.y, 45); sfx('boom'); } }
    booms = booms.filter((b) => b.t < 0.9);

    // ---- the enemy
    const p = foe;
    if (p) {
      p.flash -= dt; p.burn -= dt; p.emp -= dt; p.ion -= dt; p.mf -= dt;
      if (p.burn > 0) { p.hp -= dt; if (Math.random() < 0.4) parts.push({ x: p.x + (Math.random() - 0.5) * 8, y: p.y + (Math.random() - 0.5) * 8, vx: 0, vy: -15, t: 0.3, c: Math.random() < 0.5 ? PAL.o : PAL.y }); }
      // what it is after: you - or your decoy - or, with you cloaked, the last place it saw you
      const blind = cloakT > 0 && !decoy, tg = decoy ? { x: decoy.x, y: decoy.y, vx: 0, vy: 0 } : blind ? { x: seenX, y: seenY, vx: 0, vy: 0 } : me;
      const dx = tg.x - p.x, dy = tg.y - p.y, d = Math.hypot(dx, dy), lv = p.lv, slow = p.ion > 0 ? 0.5 : 1;
      const aim = Math.atan2(dy, dx), turnTo = (a: number, rate: number) => { p.angle += Math.max(-rate * dt, Math.min(rate * dt, Math.atan2(Math.sin(a - p.angle), Math.cos(a - p.angle)))); };
      const off = Math.abs(Math.atan2(Math.sin(aim - p.angle), Math.cos(aim - p.angle)));
      const w = WEAPONS[p.guns[p.gun % p.guns.length]];
      // It flies by the same rules as your ship: it can only push along its nose, it turns at a set rate, it keeps
      // its momentum, it has brakes and a top speed.
      const acc = (36 + 5 * lv) * slow, pmax = 66 + 6 * lv, rate = 2.5 + 0.2 * lv;
      let braking = false;
      const burn = (k = 1) => {
        p.vx += Math.cos(p.angle) * acc * k * dt; p.vy += Math.sin(p.angle) * acc * k * dt;
        if (Math.random() < 0.6 * k) parts.push({ x: p.x - Math.cos(p.angle) * 6, y: p.y - Math.sin(p.angle) * 6, vx: p.vx - Math.cos(p.angle) * 30 + (Math.random() - 0.5) * 12, vy: p.vy - Math.sin(p.angle) * 30 + (Math.random() - 0.5) * 12, t: 0.3, c: Math.random() < 0.5 ? PAL.r : PAL.o });
      };
      /** Steer for the velocity it wants: nose round to the push that needs, engine on once it points that way, brakes if it is simply going too fast. */
      const fly = (wvx: number, wvy: number, turn = rate) => {
        const ax = wvx - p.vx, ay = wvy - p.vy, need = Math.hypot(ax, ay), ps = Math.hypot(p.vx, p.vy);
        if (need < 4) return;
        if (ps > Math.hypot(wvx, wvy) + 12 && ax * p.vx + ay * p.vy < -0.7 * need * ps) braking = true;
        const a = Math.atan2(ay, ax);
        turnTo(a, turn);
        if (Math.abs(Math.atan2(Math.sin(a - p.angle), Math.cos(a - p.angle))) < 0.5) burn(Math.min(1, need / 14));
      };
      if (p.hp <= 0) killFoe();
      else if (p.emp > 0 || gone || ending?.res === 'fled') { p.vx *= 1 - dt; p.vy *= 1 - dt; if (p.emp > 0 && p.phase !== 'stagger') { p.phase = 'close'; p.pt = 0; } }
      else if (p.phase === 'stagger') {
        // knocked off balance by a perfect block: it tumbles on, helpless, until it gathers itself
        p.angle += 5 * dt;
        if ((p.pt -= dt) <= 0) { p.phase = 'close'; p.pt = 0; }
      } else if (p.phase === 'close') {
        // getting into position: it matches your speed, at a good range (pt = how long it has been at it)
        const want = 60, err = d - want, rel = Math.hypot(p.vx - tg.vx, p.vy - tg.vy);
        const sp = err > 0 ? Math.min(pmax, Math.sqrt(1.2 * acc * err)) : Math.max(-30, err * 2);
        fly(tg.vx + Math.cos(aim) * sp, tg.vy + Math.sin(aim) * sp);
        p.pt = Math.max(0, p.pt) + dt;
        if (!blind && d < want + 34 && ((rel < 30 && d > want - 22) || p.pt > 2.5)) { p.phase = 'windup'; p.pt = p.wind = Math.max(0.55, 0.95 - lv * 0.08); p.gun = (p.gun + 1) % p.guns.length; }
      } else if (p.phase === 'windup') {
        // AIMING: engine off, it swings its nose onto you, and a ring closes on its gun. The aim follows you until
        // just before it fires - and the count only runs while it has you in its sights.
        if (blind && p.pt > 0.2) { p.phase = 'close'; p.pt = 0; } // (you vanished before it had locked: it has nothing to aim at)
        else {
          if (p.pt > 0.2) turnTo(aim, 3.2);
          p.shield = 1; // its front is covered while it attacks: shoot it then and a cannon just wastes its heat
          if ((p.pt <= 0.2 || off < 0.5) && (p.pt -= dt) <= 0) { p.phase = 'burst'; p.pt = 0; p.fired = 0; }
        }
      } else if (p.phase === 'burst') {
        // FIRING, along the line it locked: a burst from a gun, or one of anything bigger - engine on for its run past you
        const shotsN = w.kind === 'shot' ? (w.dmg >= 3 ? 1 : 2) + (lv >= 2 ? 1 : 0) + (lv >= 4 ? 1 : 0) : 1; // (bigger bursts from tougher ships)
        burn();
        if ((p.pt -= dt) <= 0) {
          launch(p.guns[p.gun % p.guns.length], p.x + Math.cos(p.angle) * NOSE, p.y + Math.sin(p.angle) * NOSE, p.angle + (Math.random() - 0.5) * 0.06, false, p.vx, p.vy);
          sfx('shoot');
          p.pt = 0.2; p.mf = 0.09;
          p.shield = 1;
          if (++p.fired >= shotsN) { p.phase = 'pass'; p.pt = 0.9; p.shield = 0; }
        }
      } else if (p.phase === 'pass') {
        // on past you with the engine on, veering just enough not to ram you: this is when its tail is there to be shot at
        if (off < 0.5 && d < 34) turnTo(aim + p.strafe * 0.9, 1.6);
        burn(0.6);
        if ((p.pt -= dt) <= 0) { p.phase = 'recover'; p.pt = 1.2 - lv * 0.1; }
      } else {
        // coming about, slowly: it has to kill the speed of its run before it can come back
        fly(tg.vx, tg.vy, 1.7);
        if ((p.pt -= dt) <= 0) { p.phase = 'close'; p.pt = 0; }
      }
      if (foe) {
        if (p.phase !== 'windup' && p.phase !== 'burst') p.shield = 0;
        { const damp = Math.max(0, 1 - (braking ? 2.2 : DRAG) * dt), ps = Math.hypot(p.vx, p.vy) * damp; p.vx *= damp; p.vy *= damp; if (ps > pmax) { p.vx *= pmax / ps; p.vy *= pmax / ps; } }
        p.x += p.vx * dt; p.y += p.vy * dt;
        bumpRock(p);
        wall(p, 0.3);
        // two ships cannot be in the same place: they knock each other apart
        const rx = me.x - p.x, ry = me.y - p.y, rd = Math.hypot(rx, ry);
        if (rd > 0 && rd < SHIP_GAP && !gone) {
          const nx = rx / rd, ny = ry / rd, shove = (SHIP_GAP - rd) / 2, vn = (me.vx - p.vx) * nx + (me.vy - p.vy) * ny;
          p.x -= nx * shove; p.y -= ny * shove; me.x += nx * shove; me.y += ny * shove;
          if (vn < 0) { me.vx -= nx * vn * 0.8; me.vy -= ny * vn * 0.8; p.vx += nx * vn * 0.8; p.vy += ny * vn * 0.8; if (vn < -25 && bumpCd <= 0) { bumpCd = 0.5; sfx('hit'); } }
        }
      }
    }

    // ---- over: the screen stays up until the last explosion has been seen
    if (ending && (ending.t -= dt) <= 0) {
      const e = ending; ending = null;
      removeMode(battleMode);
      setup.onEnd(e.res, e.why);
    }
  },

  draw() {
    const st = game.st, sh = st.ship, W = view.w, H = view.h, f = field(), slim = narrow();
    const R = Math.round;
    rect(0, 0, W, H, '#0c0d18');
    // a still field of stars (the battlefield does not move)
    for (let i = 0; i < 70; i++) {
      const h = hash2(game.sys.def.seed, i, 3);
      rect(R(hash2(11, i, 1) * W), R(hash2(12, i, 2) * H), 1, 1, h < 0.1 ? PAL.y : h < 0.4 ? PAL.s : PAL.d);
    }
    // the corners of the battlefield
    for (const [cx, cy, sx, sy] of [[f.x0, f.y0, 1, 1], [f.x1 - 1, f.y0, -1, 1], [f.x0, f.y1 - 1, 1, -1], [f.x1 - 1, f.y1 - 1, -1, -1]]) { rect(Math.min(cx, cx + sx * 5), cy, 6, 1, PAL.e); rect(cx, Math.min(cy, cy + sy * 5), 1, 6, PAL.e); }
    // a pixel disc, and a ring of dots (a shield that is up) or just the front part of one
    const disc = (cx: number, cy: number, r: number, c: string) => { for (let dy = -r; dy <= r; dy++) { const hw = R(Math.sqrt(r * r - dy * dy)); rect(cx - hw, cy + dy, hw * 2 + 1, 1, c); } };
    const ring = (cx: number, cy: number, r: number, c: string, facing?: number) => {
      g.fillStyle = c;
      const n = R(r * 1.6);
      for (let i = 0; i < n; i++) {
        const a = facing === undefined ? (i / n) * 6.2832 + time * 2 : facing - 1.1 + (i / n) * 2.2;
        g.fillRect(R(cx + Math.cos(a) * r), R(cy + Math.sin(a) * r), 1, 1);
      }
    };
    const icon = (img: HTMLCanvasElement, x: number, y: number) => draw(img, R(x) - Math.floor(img.width / 2), R(y) - Math.floor(img.height / 2));
    // rocks: boulders, cracked once they have been hit and more so as they weaken
    for (const q of rocks) { const hurt = q.dmg / (q.r * 1.6); icon(rockSprite(q.r, q.seed, hurt > 0.6 ? 2 : hurt > 0 ? 1 : 0), q.x, q.y); }
    // the maneuver devices: rings racing outward, and a decoy flickering where it was left
    for (const q of rings) if (q.t >= 0) ring(R(q.x), R(q.y), Math.max(2, R(q.r * Math.min(1, q.t / 0.25))), q.c);
    if (decoy && Math.floor(time * (decoy.t < 1 ? 16 : 10)) % 4 !== 0) icon(shipFacingSmall(decoy.angle), decoy.x, decoy.y);
    // scrap: tumbling bits of metal (they blink before they go)
    for (const q of scraps) {
      if (q.t < 3 && Math.floor(q.t * 6) % 2) continue;
      const x = R(q.x), y = R(q.y), turn = (Math.floor(time * 3 + q.look) % 2) === 0;
      if (q.look < 2) { rect(x - 2, y - 1, 4, 3, PAL.d); rect(x - 2 + (turn ? 0 : 1), y - 1, 3, 1, PAL.s); rect(x - 1, y, 1, 1, PAL.e); }
      else { rect(x - 1, y - 2, 3, 4, PAL.d); rect(x - 1, y - 2 + (turn ? 0 : 1), 1, 3, PAL.w); rect(x, y, 1, 1, PAL.e); }
    }
    for (const p of parts) rect(R(p.x), R(p.y), 1, 1, p.c);
    for (const q of shots) {
      const w = WEAPONS[q.w], x = R(q.x), y = R(q.y);
      if (q.kind === 'beam') {
        // a straight flash from the gun to whatever it reached: white at first, then the weapon's colour
        const len = Math.hypot(q.x2! - q.x, q.y2! - q.y), n = Math.max(1, R(len)), arc = w.kind === 'arc', fresh = q.t < q.life / 2;
        const nx = len ? -(q.y2! - q.y) / len : 0, ny = len ? (q.x2! - q.x) / len : 0;
        for (let i = 0; i <= n; i++) {
          const bx = R(q.x + ((q.x2! - q.x) * i) / n) + (arc ? R((Math.random() - 0.5) * 3) : 0), by = R(q.y + ((q.y2! - q.y) * i) / n) + (arc ? R((Math.random() - 0.5) * 3) : 0);
          if (!arc && fresh) { g.fillStyle = w.color; g.fillRect(R(bx + nx), R(by + ny), 1, 1); g.fillRect(R(bx - nx), R(by - ny), 1, 1); }
          g.fillStyle = fresh ? PAL.w : w.color; g.fillRect(bx, by, 1, 1);
        }
      } else if (q.kind === 'mine') { rect(x - 2, y - 1, 5, 3, PAL.d); rect(x - 1, y - 2, 3, 5, PAL.d); rect(x, y, 1, 1, q.t > 0.6 && Math.floor(time * 4) % 2 ? PAL.r : PAL.k); }
      else if (q.kind === 'torpedo') { rect(x - 2, y - 2, 5, 5, PAL.s); rect(x - 1, y - 1, 3, 3, w.color); rect(x, y, 1, 1, q.fromP ? PAL.w : PAL.r); }
      else if (q.kind === 'homing' || q.kind === 'missile') {
        // a little rocket, nose along its course, with a flame flickering at its tail (a homing one has a blinking light)
        const a = Math.atan2(q.vy, q.vx);
        icon(rocketFacing(a, !q.fromP), q.x, q.y);
        rect(R(x - Math.cos(a) * 5), R(y - Math.sin(a) * 5), 1, 1, Math.floor(time * 20) % 2 ? PAL.y : PAL.o);
        if (q.kind === 'homing' && Math.floor(time * 8) % 2) rect(x, y, 1, 1, PAL.r);
      }
      else if (q.kind === 'scrap') { rect(x - 2, y - 1, 4, 3, PAL.d); rect(x - 1, y - 2, 2, 5, PAL.d); rect(x - 1, y - 1, 2, 2, PAL.s); }
      else if (q.kind === 'cluster') { rect(x - 2, y - 1, 5, 3, w.color); rect(x - 1, y - 2, 3, 5, w.color); rect(x - 1, y - 1, 3, 3, q.fromP ? PAL.w : PAL.r); }
      else {
        // Each kind of shot has its own look. Yours have a white heart, theirs a red one.
        const core = q.fromP ? PAL.w : PAL.r, sp = Math.hypot(q.vx, q.vy) || 1, ux = q.vx / sp, uy = q.vy / sp, tick = Math.floor(time * 14) % 2;
        // a fast bolt: a bright head with a streak behind it
        const bolt = (len: number) => { g.fillStyle = w.color; for (let i = 1; i <= len; i++) g.fillRect(R(x - ux * i), R(y - uy * i), i < len / 2 ? 2 : 1, i < len / 2 ? 2 : 1); rect(x - 1, y - 1, 3, 3, w.color); rect(x, y, 1, 1, core); };
        if (w.type === 'fire') { disc(x, y, 3, tick ? PAL.o : PAL.r); disc(x, y, 2, tick ? PAL.y : PAL.o); rect(x, y, 1, 1, core); } // a slow, fat ball of fire
        else if (w.type === 'emp') { ring(x, y, 5, w.color); disc(x, y, 2, tick ? PAL.a : w.color); rect(x, y, 1, 1, core); } // a big crackling ball
        else if (w.type === 'ion') { disc(x, y, 2, w.color); rect(x - 3 + tick * 6, y, 1, 1, PAL.w); rect(x, y - 3 + tick * 6, 1, 1, PAL.w); rect(x, y, 1, 1, core); } // a sparking blob
        else if (w.type === 'laser') bolt(9); // a long, very fast dart
        else if (w.kind === 'spread' || q.kind === 'bomblet') { rect(x - 1, y - 1, 3, 3, w.color); rect(x, y, 1, 1, core); } // pellets and bomblets
        else bolt(5);
      }
    }
    const gone = !!ending && ending.res !== 'won'; // (your ship has blown up, or warped out)
    const p = foe;
    if (p) {
      const px = R(p.x), py = R(p.y), wp = WEAPONS[p.guns[p.gun % p.guns.length]];
      const gx = R(px + Math.cos(p.angle) * NOSE), gy = R(py + Math.sin(p.angle) * NOSE); // its gun
      if (p.phase === 'windup') {
        // AIMING: a dotted line along its aim in the colour of the weapon it is about to fire - blinking while it
        // still follows you, steady once it has locked. (The line goes the moment it fires. A rock cuts it short.)
        const locked = p.pt <= 0.2;
        if (locked || Math.floor(time * 10) % 2) {
          g.fillStyle = locked ? PAL.w : wp.color;
          for (let k = 11; k < 420; k += locked ? 3 : 6) { const lx = p.x + Math.cos(p.angle) * k, ly = p.y + Math.sin(p.angle) * k; if (rockAt(lx, ly) || lx < f.x0 || lx > f.x1 || ly < f.y0 || ly > f.y1) break; g.fillRect(R(lx), R(ly), 1, 1); }
        }
      }
      icon(small(pirateFacing(p.angle)), p.x, p.y);
      if (p.phase === 'windup') {
        // ...and a ring closing on its gun counts down to the shot
        ring(gx, gy, R(2 + 9 * Math.max(0, p.pt / p.wind)), p.pt <= 0.2 ? PAL.w : wp.color);
        rect(gx - 1, gy - 1, 2, 2, Math.floor(time * 12) % 2 ? PAL.w : wp.color);
      }
      if (p.mf > 0) { rect(gx - 2, gy - 1, 5, 3, PAL.y); rect(gx - 1, gy - 2, 3, 5, PAL.y); rect(gx - 1, gy - 1, 3, 3, PAL.w); } // FIRING: a flash at the muzzle for every shot
      if (p.flash > 0) rect(px - 2, py - 2, 5, 5, p.flash > 0.15 ? PAL.y : PAL.w);
      if (p.shield > 0) ring(px, py, 10, PAL.P, p.angle); // a shield over its front only
      if (p.phase === 'stagger') for (let i = 0; i < 3; i++) { const a = time * 6 + i * 2.1; rect(R(px + Math.cos(a) * 7), R(py - 7 + Math.sin(a) * 2), 1, 1, PAL.y); } // seeing stars
      if (p.emp > 0) for (let i = 0; i < 3; i++) rect(px + (Math.random() - 0.5) * 12, py + (Math.random() - 0.5) * 12, 1, 1, PAL.a);
      if (p.burn > 0 && Math.floor(time * 8) % 2) rect(px - 1, py - 8, 2, 2, PAL.o);
      // locking a homing missile on: brackets close on it, and turn red when it is locked
      if (lockT > 0) {
        const k = lockT / LOCK_TIME, s = R(13 - 6 * k), c = k >= 1 ? PAL.r : PAL.y;
        if (k < 1 || Math.floor(time * 8) % 2) for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { rect(Math.min(px + sx * s, px + sx * (s - 3)), py + sy * s, 4, 1, c); rect(px + sx * s, Math.min(py + sy * s, py + sy * (s - 3)), 1, 4, c); }
      }
    }
    if (ending?.res === 'fled') {
      // warped out: the ship is a streak of light along its nose, gone in a moment
      const k = 0.8 - ending.t, x0 = me.x + Math.cos(me.angle) * k * 500, y0 = me.y + Math.sin(me.angle) * k * 500;
      if (k < 0.35) for (let i = 0; i < 60; i++) { const lx = R(x0 - Math.cos(me.angle) * i * 2), ly = R(y0 - Math.sin(me.angle) * i * 2); if (lx >= f.x0 && lx < f.x1 && ly >= f.y0 && ly < f.y1 && i * 2 <= k * 500) rect(lx, ly, i < 6 ? 2 : 1, i < 6 ? 2 : 1, i < 6 ? PAL.w : i < 30 ? PAL.a : PAL.c); }
      if (k < 0.3) ring(R(me.x), R(me.y), R(4 + k * 60), PAL.a);
    }
    if (!gone) {
      const mx = R(me.x), my = R(me.y);
      // the drive charging to warp out: a ring that closes on the ship, over and over, quicker each time
      if (warpT >= 0) { const beat = 1.2 - 0.08 * warpT, ph = (warpT % beat) / beat; ring(mx, my, R(16 - 9 * ph), ph > 0.8 ? PAL.w : PAL.a); }
      icon(cloakT > 0 || (phaseT > 0 && Math.floor(time * 14) % 2) ? ghost(shipFacingSmall(me.angle)) : shipFacingSmall(me.angle), me.x, me.y);
      if (shOn) ring(mx, my, 9, shUpT <= PERFECT && perfectOK ? PAL.w : PAL.a);
      if (perfectT > 0) { ring(mx, my, R(9 + (0.7 - perfectT) * 24), PAL.w); text('PERFECT!', Math.max(f.x0 + 26, Math.min(f.x1 - 26, mx)), Math.max(f.y0 + 1, my - 18), PAL.w, 1, true); }
      if (pBurn > 0) for (let i = 0; i < 4; i++) rect(mx + (Math.random() - 0.5) * 9, my + (Math.random() - 0.5) * 9, 1, 2, Math.random() < 0.5 ? PAL.o : PAL.y);
      if (pEmp > 0) for (let i = 0; i < 4; i++) rect(mx + (Math.random() - 0.5) * 12, my + (Math.random() - 0.5) * 12, 1, 1, PAL.a);
      if (mfT > 0) { const ux = R(mx + Math.cos(me.angle) * NOSE), uy = R(my + Math.sin(me.angle) * NOSE); rect(ux - 1, uy, 3, 1, PAL.w); rect(ux, uy - 1, 1, 3, PAL.w); }
    }
    // a ship blowing up: a white flash that swells and reddens, and a ring of sparks racing outward
    for (const b of booms) {
      const x = R(b.x), y = R(b.y);
      if (b.t < 0.3) disc(x, y, R(4 + b.t * 28), b.t < 0.08 ? PAL.w : b.t < 0.18 ? PAL.y : PAL.o);
      if (b.t > 0.1 && b.t < 0.3) disc(x, y, R(2 + b.t * 18), b.t < 0.2 ? PAL.w : PAL.y);
      if (b.t > 0.12) ring(x, y, R(7 + b.t * 34), b.t < 0.5 ? PAL.y : b.t < 0.7 ? PAL.o : PAL.r);
    }
    if (hurtT > 0) rect(0, 0, W, H, `rgba(200,30,45,${(0.3 * Math.min(1, hurtT / 0.3)).toFixed(3)})`);

    // ---- the bars along the top: your ship on the left, the enemy on the right
    const top = slim ? 22 : 12;
    rect(0, 0, W, top, 'rgba(12,13,24,0.85)');
    text('HULL', 26, 3, PAL.s, 2); bar(29, 3, slim ? 34 : 40, 6, sh.hull / maxHull(st), sh.hull < maxHull(st) * 0.35 ? PAL.r : PAL.g);
    { const sx = slim ? 3 : 75, sy = slim ? 13 : 3;
      text('SHIELD', sx + 35, sy, shOn ? PAL.a : shLock ? PAL.d : PAL.s, 2); bar(sx + 38, sy, 26, 6, shE, shLock ? PAL.d : PAL.a, PAL.k);
      // the maneuver device, if one is fitted: its charge (or, cloaked, how much longer the cloak holds)
      if (st.gadget) { const on = cloakT > 0 || phaseT > 0, lit = on || gadE >= 1; text(GADGETS[st.gadget].short, sx + 70, sy, on ? PAL.w : lit ? PAL.l : PAL.d); bar(sx + 102, sy, 20, 6, phaseT > 0 ? phaseT / PHASE_TIME : on ? cloakT / CLOAK_TIME : gadE, on ? PAL.w : lit ? PAL.l : PAL.d, PAL.k); } }
    if (button(W - 30, 1, 28, 10, 'SHIP')) push(shipScreen());
    { const bw = slim ? 34 : 40, bx = W - 34 - bw;
      pauseButton(bx - 46, 1);
      text('ENEMY', bx - 3, 3, PAL.o, 2); bar(bx, 3, bw, 6, p ? p.hp / p.full : 0, PAL.r, PAL.k); }

    // ---- the weapons along the bottom: a box for each armed weapon, and the one in use spelled out
    const rows = slim ? 2 : 1, hy = H - (touch.on ? 24 : 0) - rows * 10 - 2;
    rect(0, hy, W, H - hy, 'rgba(12,13,24,0.85)');
    const armed = st.armed, id = armed[Math.min(sel, armed.length - 1)], w = WEAPONS[id];
    armed.forEach((_, i) => {
      const bx = 3 + i * 11, on = i === sel;
      rect(bx, hy + 1, 10, 9, on ? PAL.y : PAL.e); text(String(i + 1), bx + 2, hy + 2, on ? PAL.k : PAL.s);
      if (!on && clicked(bx, hy + 1, 10, 9)) { sel = i; sfx('ui'); }
    });
    // WARP: start (or call off) the charge to get out of the fight
    if (button(W - 32, hy + 1, 30, 9, warpT >= 0 && !ending ? 'STOP' : 'WARP', { on: warpT >= 0 && !ending, off: !foe || !!ending })) toggleWarp();
    const nx = 3 + armed.length * 11 + 3, hotNow = !!w.heat && hot;
    text(w.name, nx, hy + 2, hotNow ? PAL.r : PAL.y);
    let ax = slim ? 3 : nx + textW(w.name) + 6;
    const ay = slim ? hy + 12 : hy + 2;
    if (id === 'launcher') {
      // what is in the cannon, how many are left, and how far it has charged (tap it, or R, for the next kind)
      const n = ammoOf(st, st.loaded), label = `> ${WEAPONS[st.loaded].name} x${n}`;
      text(label, ax, ay, n ? PAL.w : PAL.r);
      if (clicked(ax, ay - 1, textW(label), 9)) nextAmmo();
      ax += textW(label) + 5;
      const full = launcherCharge(st), k = 1 - Math.max(0, cds.launcher ?? 0) / full, ready = k >= 1 && n > 0;
      bar(ax, ay + 1, Math.min(28, W - (slim ? 2 : 35) - ax), 5, k, ready ? PAL.l : PAL.o, PAL.k); // (cut short rather than run under the WARP button)
      if (st.loaded === 'homing' && n > 0 && ax + 34 + textW('LOCKED') < W - (slim ? 2 : 34)) text(lockT >= LOCK_TIME ? 'LOCKED' : lockT > 0 ? 'LOCKING' : 'NO LOCK', ax + 33, ay, lockT >= LOCK_TIME ? PAL.r : lockT > 0 ? PAL.y : PAL.d);
    } else if (w.heat) bar(ax, ay + 1, 28, 5, heat, hot ? PAL.r : PAL.o, PAL.k);
    else bar(ax, ay + 1, 28, 5, 1 - Math.max(0, cds[id] ?? 0) / w.cd, PAL.l, PAL.k);

    game.toastBase = f.y1 - 14; // (messages stack up from just above the weapon bar, never over it)
    // ---- words over the battlefield
    const mid = R((f.x0 + f.x1) / 2), cy = R((f.y0 + f.y1) / 2);
    if (intro > 0) {
      const tips = wrap(touch.on ? 'SWIPE TO TURN. TWO FINGERS THRUST. TAP THE MISSILE NAME TO CHANGE IT. WARP GETS YOU OUT' : 'DESTROY THE ENEMY, OR WARP OUT TO GET AWAY', f.x1 - f.x0 - 12);
      rect(f.x0, cy - 16, f.x1 - f.x0, 21 + tips.length * LH, 'rgba(12,13,24,0.8)'); // (a band behind the words, so that a rock under them does not muddle them)
      text('BATTLE!', mid, cy - 12, Math.floor(time * 8) % 2 ? PAL.y : PAL.w, 1, true);
      tips.forEach((l, i) => text(l, mid, cy + 2 + i * LH, PAL.s, 1, true));
    } else if (ending?.res === 'won') text('ENEMY DESTROYED!', mid, f.y0 + 6, PAL.y, 1, true);
    else if (ending?.res === 'fled') text('WARPED OUT!', mid, f.y0 + 6, PAL.a, 1, true);
    else if (warpT >= 0) {
      text(pEmp > 0 ? 'WARP DRIVE DOWN!' : `WARPING OUT IN ${Math.ceil(WARP_TIME - warpT)}`, mid, f.y0 + 6, pEmp > 0 ? PAL.r : PAL.a, 1, true);
      bar(mid - 30, f.y0 + 16, 60, 3, warpT / WARP_TIME, PAL.a, PAL.k);
    } else if (pEmp > 0 && Math.floor(time * 6) % 2) text('SYSTEMS DOWN!', mid, f.y0 + 6, PAL.a, 1, true);
    else if (pBurn > 0 && Math.floor(time * 4) % 2) text('ON FIRE!', mid, f.y0 + 6, PAL.o, 1, true);
    else if (!gone && !ending && !AMMO_IDS.some((a) => ammoOf(st, a) > 0) && armed.every((a) => a === 'launcher')) wrap('NO MISSILES! WARP OUT TO GET AWAY' + (touch.on ? '' : ' (X)'), f.x1 - f.x0 - 12).forEach((l, i) => text(l, mid, f.y0 + 6 + i * LH, PAL.r, 1, true));
    // the fight opens with a quick blink of the view, like a shutter
    if (time < 0.3) { const k = R((H / 2) * Math.cos((time / 0.3) * Math.PI * 0.5)); rect(0, 0, W, k, '#0c0d18'); rect(0, H - k, W, k, '#0c0d18'); }
    // the few buttons a touch screen needs: everything else is a gesture
    setTouchBtns([{ x: 4, y: H - 23, w: 34, h: 20, code: 'ArrowDown', label: 'BRAKE' }, { x: 40, y: H - 23, w: 40, h: 20, code: 'ShiftLeft', label: 'SHIELD' }, ...(st.gadget ? [{ x: 82, y: H - 23, w: 36, h: 20, code: 'KeyB', label: GADGETS[st.gadget].short }] : []), { x: W - 48, y: H - 23, w: 44, h: 20, code: 'Space', label: 'FIRE' }]);
  },
};

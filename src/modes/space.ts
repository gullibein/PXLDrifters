// Mode A: top-down space flight inside one star system. Rotate + thrust with real momentum.
import { g, view, rect, draw, rotated, text, textMid, textW, wrap, button, bar, PAL, outline, LH } from '../core/gfx';
import { down, pressed, setTouchBtns, touch, gest } from '../core/input';
import { sfx } from '../core/audio';
import { hash2 } from '../core/rng';
import { game, Mode, push, toast, save, progress } from '../game';
import { planetPos, PlanetDef, AsteroidDef, PirateDef, siteFromKey } from '../gen';
import { addCargo, cargoCap, cargoUsed, maxHull, maxFuel, sysSave, shipCrew, giveXp, ammoOf, gadgetCharge, launcherCharge, GameState } from '../state';
import { ResId, OBJECTIVES, MAX_AMMO } from '../data';
import { shipFacing, pirateFacing, rocketFacing, wreckSprite, stationSprite, planetSprite, starSprite, asteroidSprite, resIcon } from '../art';
import { galaxyMap, shipScreen, dialog } from './screens';
import { pauseButton } from './pause';
import { stationMode } from './station';
import { planetMode } from './planet';
import { descentMode } from './descent';
import { wreckEvent, pirateEvent, shipLost } from '../events';
import { startBattle, posted, BattleResult } from './battle';

interface Ast { def: AsteroidDef; x: number; y: number; hp: number; rot: number }
/**
 * A pirate out in space: it comes at you and makes its demand. If it comes to a fight, that is fought on the
 * battle screen. hailed = it has made its demand; calm = seconds it leaves you alone.
 */
interface Pirate { def: PirateDef; x: number; y: number; vx: number; vy: number; angle: number; calm: number; hailed: boolean }
/** a bolt from the mining laser */
interface Bolt { x: number; y: number; vx: number; vy: number; t: number }
interface Pickup { x: number; y: number; vx: number; vy: number; res: ResId; t: number }
interface Part { x: number; y: number; vx: number; vy: number; t: number; c: string }

/** a missile on its way to a rock */
interface Rocket { x: number; y: number; vx: number; vy: number; t: number }

let asts: Ast[] = [], pirates: Pirate[] = [], pickups: Pickup[] = [], bolts: Bolt[] = [], parts: Part[] = [], rockets: Rocket[] = [];
// Rocks are mined with what the ship has. It starts with only its missile cannon: one missile blows a rock
// apart and shakes a piece or two extra out of it, but missiles cost money, so only the big rocks and the
// good ores are worth one. A ship that has bought a LASER CANNON can cut rocks with that instead, for nothing:
// five shots heat its barrel right up, and then it has to cool.
/** Can the ship cut rocks with a laser? (It has to have bought the laser cannon.) */
export const hasMiningLaser = (st: GameState) => st.weapons.includes('laser');
let missileCd = 0; // seconds until the missile cannon has charged again
let mapT = 0; // runs while the game does: times the crosshair that picks the ship out on the minimap
let heat = 0, hot = false, idle = 9, laserCd = 0, wrecked = '';
// the afterburner (a maneuver device, if that is the one fitted): a kick along the nose on a double tap of thrust
let boostE = 1, boostT = 0, lastTap = -9;
// the ship blowing up (flown into the star, or a rock), and the pause before the game says so
let booms: { x: number; y: number; t: number }[] = [];
let ending: { t: number; why: string } | null = null;
/** a fight about to begin (it starts on the next frame, once whatever panel called for it has closed) */
let pendingFight: { p: Pirate | null; level: number; first: boolean } | null = null;
function explode(x: number, y: number) {
  booms.push({ x, y, t: 0 });
  puff(x, y, 34, PAL.o, 70); puff(x, y, 16, PAL.y, 45); puff(x, y, 8, PAL.w, 25);
  sfx('boom');
}
const pirateLevel = (p: Pirate) => Math.max(0, Math.min(4, p.def.level));
const mkPirate = (def: PirateDef): Pirate => ({ def, x: def.x, y: def.y, vx: 0, vy: 0, angle: 0, calm: 0, hailed: false });
/** Pirates that turn up shooting (a trap sprung): straight to the battle screen, and they get the first shot. */
export function ambush(level: number) {
  pendingFight = { p: null, level, first: true };
}
/** A fight is over: the spoils if you won, the tow home if you lost. */
function fightOver(p: Pirate | null, lv: number, res: BattleResult, why: string) {
  const st = game.st, sh = st.ship;
  sh.vx = sh.vy = 0;
  if (res === 'lost') { shipLost(why); return; }
  if (res === 'fled') {
    if (p) { p.calm = 45; p.hailed = true; p.vx = p.vy = 0; } // (they give up the chase for a while)
    toast('YOU WARPED OUT OF THE FIGHT', PAL.l);
    save();
    return;
  }
  const cr = 120 + lv * 90 + Math.floor(Math.random() * 40), found = Math.min(MAX_AMMO - ammoOf(st, 'missile'), 1 + Math.floor(Math.random() * 3));
  if (p) { if (p.def.i >= 0) sysSave(st, game.sys.def.id).pirates.push(p.def.i); pirates = pirates.filter((q) => q !== p); }
  st.credits += cr;
  if (found > 0) st.ammo.missile = ammoOf(st, 'missile') + found;
  // what is left of it drifts where the fight was
  for (let i = 0; i < 2 + lv; i++) { const an = Math.random() * 6.28; pickups.push({ x: sh.x + Math.cos(an) * 26, y: sh.y + Math.sin(an) * 26, vx: Math.cos(an) * 12, vy: Math.sin(an) * 12, res: i === 0 && lv >= 2 ? 'uranium' : i === 1 && lv >= 1 ? 'titanium' : 'scrap', t: 40 }); }
  for (const c of shipCrew(st)) if (giveXp(c, 20 + lv * 10)) toast(c.name + ' LEVELLED UP!', PAL.l);
  toast(`PIRATE DESTROYED! +${cr} CREDITS`, PAL.y);
  if (found > 0) toast(`SALVAGED ${found} MISSILE${found > 1 ? 'S' : ''} FROM THE WRECK`, PAL.l);
  st.stats.kills++;
  progress();
  save();
}
game.dbg.spaceState = () => ({ heat, hot, boostE, rockets: rockets.map((m) => ({ x: m.x, y: m.y })), missileCd, bolts: bolts.length, asts: asts.map((a) => ({ x: a.x, y: a.y, hp: a.hp, size: a.def.size })), pickups: pickups.length, ending: ending ? ending.t : 0, pirates: pirates.map((p) => ({ x: p.x, y: p.y, calm: p.calm, hailed: p.hailed, lv: p.def.level })) });
let loadedSys = -1, fireCd = 0, bumpCd = 0, banner = 0, scoopCd = 0, autosave = 0, edgeWarn = 0;
let prompt: { label: string; act: () => void } | null = null;

function loadSystem() {
  const sys = game.sys, ss = sysSave(game.st, sys.def.id);
  asts = sys.asteroids.filter((a) => !ss.ast.includes(a.i)).map((a) => ({ def: a, x: Math.cos(a.ang) * a.r, y: Math.sin(a.ang) * a.r, hp: a.size * 2, rot: a.rot }));
  pirates = sys.pirates.filter((p) => !ss.pirates.includes(p.i)).map((p) => mkPirate(p));
  pickups = []; bolts = []; parts = []; rockets = []; missileCd = 0;
  heat = 0; hot = false; laserCd = 0; wrecked = '';
  boostE = 1; boostT = 0; booms = []; ending = null; pendingFight = null;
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
/** how far above the bottom of the band a settled orbit ends up, and how fast (px/s) a wider one draws in to that */
const ORBIT_CLOSE = 12, ORBIT_TIGHTEN = 5.4; // (the widest orbit is drawn right in within five seconds)
const orbitRadius = (o: OrbitRef & { R?: number }) => o.R ?? orbitBand(o)[0] + ORBIT_CLOSE;
let orbitPut: { x: number; y: number } | null = null; // where the orbit last put the ship (if it is elsewhere, something moved it)
let camK = 0, camRef: OrbitRef | null = null; // the view slides from the ship to the body it orbits, and back
let easeTo: (OrbitRef & { R: number; V: number }) | null = null; // the circle a ship being eased in is heading for
let escaping: OrbitRef | null = null; // the body whose orbit was just broken: its gravity lets the ship go until it is clear
let easeK = 0; // how far into being eased into an orbit the ship is (the view starts to slide across with it)
let thrustLock = false; // set when the ship is put straight into orbit: thrust is ignored until the key is let go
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
  thrustLock = true;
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

const AST_R = [0, 5, 7, 10];
/** how far outside a rock (in pixels) a passing missile still turns in to hit it */
const MISSILE_NUDGE = 3;
/** how far in front of the ship's middle its nose is */
const NOSE = 10;

/** An asteroid takes a hit; when it breaks it sheds its ore (`extra`: pieces a blast shakes out on top of that). */
function hitAst(a: Ast, dmg: number, extra = 0) {
  if (dmg <= 0 || a.hp <= 0) return;
  a.hp -= dmg;
  if (a.hp > 0) return;
  sysSave(game.st, game.sys.def.id).ast.push(a.def.i);
  puff(a.x, a.y, 12, '#9a8c8c', 60);
  sfx('boom');
  const n = a.def.size + (Math.random() < 0.4 ? 1 : 0) + extra;
  for (let i = 0; i < n; i++) {
    const an = Math.random() * 6.28;
    pickups.push({ x: a.x, y: a.y, vx: Math.cos(an) * 25, vy: Math.sin(an) * 25, res: Math.random() < 0.75 ? a.def.ore : 'iron', t: 40 });
  }
}

function landOn(p: PlanetDef) {
  sfx('ui');
  push(descentMode(p)); // pick a landing site on the planet's map first
}

export const spaceMode: Mode = {
  canPause: () => true,
  help: 'space',
  music: 'space',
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
    lastTap = -9; // (a tap from before the panel opened is forgotten)
    save();
  },
  update(dt) {
    const st = game.st, sh = st.ship, sys = game.sys;
    // a fight that has been called for begins here: off to the battle screen
    if (pendingFight) {
      const { p, level, first } = pendingFight;
      pendingFight = null;
      sh.vx = sh.vy = 0;
      startBattle({ level, first, onEnd: (res, why) => fightOver(p, level, res, why) });
      return;
    }
    st.time += dt;
    fireCd -= dt; bumpCd -= dt; banner -= dt; scoopCd -= dt; edgeWarn -= dt;
    if ((autosave += dt) > 20) { autosave = 0; save(); }
    mapT += dt;

    // ---- orbit: the ship goes round the body it has been caught by, until it thrusts away
    // (a thrust key still held from before the ship was put in orbit - flying the lander up, say - does not count until it is let go)
    const thrustHeld = down('ArrowUp', 'KeyW') || gest.n >= 2;
    if (!thrustHeld) thrustLock = false;
    const thrusting = thrustHeld && !thrustLock;
    let orb = st.orbit;
    const orbBody = orb && orbitBodyOf(orb);
    if (orb && (!orbBody || (orbitPut && Math.hypot(sh.x - orbitPut.x, sh.y - orbitPut.y) > 3))) orb = st.orbit = null; // gone, or the ship was moved
    if (orb && orbBody) {
      // gravity eases it in: the distance settles onto the orbit and the turning speed settles to the orbit's own
      const c = planetPos(orbBody, st.time), R = orbitRadius(orb), wT = (orb.dir * (orb.v ?? ORBIT_V)) / R, r0 = orb.r;
      orb.w ??= wT;
      // a wide orbit does not stay wide: once the ship is on its circle, the circle slowly draws in to a close one
      const [lo, hi] = orbitBand(orb), close = lo + ORBIT_CLOSE;
      const drawIn = R > close && Math.abs(orb.r - R) < 6;
      if (drawIn) {
        orb.R = Math.max(close, R - ORBIT_TIGHTEN * dt);
        if (orb.v !== undefined) orb.v = Math.min(orb.v, 24 + (20 * (orb.R - lo)) / (hi - lo));
      }
      orb.r += (R - orb.r) * Math.min(1, (drawIn ? 3 : 0.8) * dt);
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
    if (!orbiting && !ending) {
      const eng = sh.parts.engine, turn = (2.3 + 0.5 * sh.parts.gyro) * (1 + 0.05 * posted('helm', 'pilot')), acc = (70 + 28 * eng) * (1 + 0.04 * posted('engines', 'engineer')), vmax = 170 + 35 * eng;
      if (down('ArrowLeft', 'KeyA')) sh.angle -= turn * dt;
      sh.angle += gest.dx * view.scale * SWIPE_TURN; // touch: swipe sideways to turn
      if (down('ArrowRight', 'KeyD')) sh.angle += turn * dt;
      const thrust = thrusting, dry = sh.fuel <= 0; // touch: two fingers down = thrust
      // with an afterburner fitted: tap thrust twice quickly (or the BOOST button) for a kick along the nose
      let wantBoost = pressed('KeyB');
      // (timed by the clock on the wall, not the game's: game time stands still under a panel and starts again
      // from nothing in a practice fight, and then one tap could pass for two)
      if (pressed('ArrowUp', 'KeyW')) { const now = performance.now() / 1000; if (now - lastTap < 0.3) wantBoost = true; lastTap = wantBoost ? -9 : now; }
      if (wantBoost && boostE >= 1 && st.gadget === 'burner') {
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
        if (Math.random() < (dry ? 0.2 : 0.7)) {
          // (the flame is not part of the ship's picture: it comes out of one of its three engines, the tail or a wing prong)
          const k = Math.floor(Math.random() * 3) - 1, back = k ? 6 : 8, ex = sh.x - Math.cos(sh.angle) * back - Math.sin(sh.angle) * k * 7, ey = sh.y - Math.sin(sh.angle) * back + Math.cos(sh.angle) * k * 7;
          parts.push({ x: ex, y: ey, vx: sh.vx - Math.cos(sh.angle) * 50 + (Math.random() - 0.5) * 20, vy: sh.vy - Math.sin(sh.angle) * 50 + (Math.random() - 0.5) * 20, t: 0.3, c: Math.random() < 0.5 ? PAL.y : PAL.o });
        }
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
        if (edgeWarn <= 0) { toast(touch.on ? 'EDGE OF THE SYSTEM - OPEN THE MAP TO JUMP AWAY' : 'EDGE OF THE SYSTEM - PRESS M TO JUMP AWAY', PAL.y); edgeWarn = 8; }
      }
      if (dC < sys.star.r + 30) {
        sh.hull -= 3 * dt;
        toast('TOO CLOSE TO THE STAR!', PAL.r);
        if (sh.hull <= 0) wrecked = 'Your ship melted a little. A lot, actually.';
      }
    }

    // ---- missiles: Space fires one (X once the ship has a laser, which takes Space over; MISSILE on a touch screen)
    const laser = hasMiningLaser(st);
    missileCd = Math.max(0, missileCd - dt);
    if ((pressed('KeyX') || (!laser && pressed('Space'))) && !orbiting && !ending) {
      if (ammoOf(st, 'missile') <= 0) { toast('NO MISSILES LEFT: BUY MORE AT A STATION', PAL.y, 6); sfx('bad'); }
      else if (missileCd <= 0) {
        st.ammo.missile = ammoOf(st, 'missile') - 1;
        rockets.push({ x: sh.x + Math.cos(sh.angle) * NOSE, y: sh.y + Math.sin(sh.angle) * NOSE, vx: sh.vx + Math.cos(sh.angle) * 170, vy: sh.vy + Math.sin(sh.angle) * 170, t: 1.7 });
        missileCd = launcherCharge(st);
        sfx('shoot');
      }
    }
    for (const m of rockets) {
      m.x += m.vx * dt; m.y += m.vy * dt; m.t -= dt;
      if (Math.random() < 0.7) parts.push({ x: m.x, y: m.y, vx: -m.vx * 0.1 + (Math.random() - 0.5) * 14, vy: -m.vy * 0.1 + (Math.random() - 0.5) * 14, t: 0.25, c: Math.random() < 0.5 ? PAL.y : PAL.o });
      // a missile that would pass a rock by a pixel or two turns in to hit it (that is all the homing it has)
      const close = asts.find((a) => Math.hypot(a.x - m.x, a.y - m.y) < AST_R[a.def.size] + MISSILE_NUDGE);
      if (close) { const sp = Math.hypot(m.vx, m.vy), d = Math.hypot(close.x - m.x, close.y - m.y) || 1; m.vx = ((close.x - m.x) / d) * sp; m.vy = ((close.y - m.y) / d) * sp; }
      const rock = asts.find((a) => Math.hypot(a.x - m.x, a.y - m.y) < AST_R[a.def.size]);
      const p = rock ? undefined : pirates.find((q) => Math.hypot(q.x - m.x, q.y - m.y) < 10);
      if (rock) hitAst(rock, 99, 1 + (Math.random() < 0.5 ? 1 : 0)); // one is enough for any rock, and the blast frees a piece or two more
      else if (p && !pendingFight) { toast('THAT MADE THEM ANGRY!', PAL.r); pendingFight = { p, level: pirateLevel(p), first: false }; }
      if (rock || p || m.t <= 0) { puff(m.x, m.y, 14, PAL.o, 60); puff(m.x, m.y, 8, PAL.y, 35); if (!rock) sfx('boom'); m.t = 0; }
    }
    rockets = rockets.filter((m) => m.t > 0);

    // ---- the mining laser, on a ship that has one: Space fires it (on a touch screen it fires by itself when a rock is lined up)
    idle += dt; laserCd -= dt;
    if (hot) { heat -= dt / 3; if (heat <= 0) { heat = 0; hot = false; } }
    else if (idle > 0.6) heat = Math.max(0, heat - 0.5 * dt);
    let lined = false;
    if (touch.on && !orbiting && laser) {
      const inLine = (x: number, y: number, far: number) => { const dx = x - sh.x, dy = y - sh.y, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx); return d < far && Math.abs(Math.atan2(Math.sin(a - sh.angle), Math.cos(a - sh.angle))) < 0.2 + 8 / d; };
      lined = asts.some((a) => inLine(a.x, a.y, 150));
    }
    if (laser && (down('Space') || lined) && !orbiting && !ending && laserCd <= 0 && !hot) {
      bolts.push({ x: sh.x + Math.cos(sh.angle) * NOSE, y: sh.y + Math.sin(sh.angle) * NOSE, vx: sh.vx + Math.cos(sh.angle) * 340, vy: sh.vy + Math.sin(sh.angle) * 340, t: 0.6 });
      laserCd = 0.28; idle = 0;
      heat += 0.2; if (heat >= 0.999) { heat = 1; hot = true; sfx('bad'); }
      sfx('shoot');
    }
    for (const b of bolts) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.t -= dt;
      const rock = asts.find((a) => Math.hypot(a.x - b.x, a.y - b.y) < AST_R[a.def.size]);
      if (rock) { hitAst(rock, 1); puff(b.x, b.y, 4, PAL.s); sfx('hit'); b.t = 0; continue; }
      // a pirate's hull takes no harm from it - but they do take offence
      const p = pirates.find((q) => Math.hypot(q.x - b.x, q.y - b.y) < 9);
      if (p) { b.t = 0; puff(b.x, b.y, 4, PAL.a); sfx('zap'); if (!pendingFight) { toast('THAT MADE THEM ANGRY!', PAL.r); pendingFight = { p, level: pirateLevel(p), first: false }; } }
    }
    bolts = bolts.filter((b) => b.t > 0);
    asts = asts.filter((a) => a.hp > 0);
    boostE = Math.min(1, boostE + dt / gadgetCharge(st, 'burner'));
    boostT -= dt;
    // explosions run their course: two more bursts after the first
    for (const b of booms) { const t0 = b.t; b.t += dt; for (const at of [0.16, 0.34]) if (t0 < at && b.t >= at) { puff(b.x + (Math.random() - 0.5) * 6, b.y + (Math.random() - 0.5) * 6, 18, Math.random() < 0.5 ? PAL.o : PAL.y, 60); sfx('boom'); } }
    booms = booms.filter((b) => b.t < 0.9);
    // Your ship is destroyed: it blows up, and only after that (and a moment more) does the game say so.
    if (wrecked && !ending) { explode(sh.x, sh.y); sh.vx = sh.vy = 0; sh.hull = Math.min(0, sh.hull); ending = { t: 2.3, why: wrecked }; }
    wrecked = '';
    if (ending && (ending.t -= dt) <= 0) { const e = ending; ending = null; shipLost(e.why); return; }
    const ss = sysSave(st, sys.def.id);

    // ---- asteroid bumps
    for (const a of asts) {
      const R = [0, 5, 7, 10][a.def.size] + 4, dx = sh.x - a.x, dy = sh.y - a.y, d = Math.hypot(dx, dy);
      if (d < R && d > 0) {
        sh.x = a.x + (dx / d) * R; sh.y = a.y + (dy / d) * R;
        const hard = Math.hypot(sh.vx, sh.vy) > 110;
        sh.vx *= -0.3; sh.vy *= -0.3;
        if (hard && bumpCd <= 0) { sh.hull -= 1; bumpCd = 1; sfx('hit'); toast('OUCH! HULL -1', PAL.r); if (sh.hull <= 0) wrecked = 'You parked inside an asteroid.'; }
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

    // ---- pirates: they come at you and make their demand. If it comes to a fight, it is fought on the battle screen.
    for (const p of [...pirates]) {
      p.calm -= dt;
      if (p.calm <= 0 && p.hailed) p.hailed = false; // (bought off, or shaken off, for a while: they will be back)
      const dx = sh.x - p.x, dy = sh.y - p.y, d = Math.hypot(dx, dy), lv = pirateLevel(p);
      const aware = p.calm <= 0 && d < 340 && !ending;
      if (!aware) { p.vx *= 1 - dt; p.vy *= 1 - dt; }
      else {
        // nose round to you, engine on once it points your way
        const aim = Math.atan2(dy, dx), rate = 2.5 + 0.2 * lv, off = Math.atan2(Math.sin(aim - p.angle), Math.cos(aim - p.angle));
        p.angle += Math.max(-rate * dt, Math.min(rate * dt, off));
        if (Math.abs(off) < 0.5) {
          p.vx += Math.cos(p.angle) * 85 * dt; p.vy += Math.sin(p.angle) * 85 * dt;
          if (Math.random() < 0.6) parts.push({ x: p.x - Math.cos(p.angle) * 8, y: p.y - Math.sin(p.angle) * 8, vx: p.vx - Math.cos(p.angle) * 50 + (Math.random() - 0.5) * 20, vy: p.vy - Math.sin(p.angle) * 50 + (Math.random() - 0.5) * 20, t: 0.3, c: Math.random() < 0.5 ? PAL.r : PAL.o });
        }
        const ps = Math.hypot(p.vx, p.vy), pmax = 120 + lv * 12;
        if (ps > pmax) { p.vx *= pmax / ps; p.vy *= pmax / ps; }
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (aware && !p.hailed && d < 150 && !orbiting) {
        // close enough to shout: pay, bluff, or fight it out
        p.hailed = true; sh.vx *= 0.3; sh.vy *= 0.3; p.vx = p.vy = 0;
        push(dialog(pirateEvent(lv, () => { p.calm = 90; }, (first) => { pendingFight = { p, level: lv, first }; })));
        return;
      }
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
          const drift = Math.max(-40, Math.min(40, (R - d) * 1.1));
          const wantX = -uy * dir * V + ux * drift, wantY = ux * dir * V + uy * drift, gain = Math.min(1, 2.0 * easing * dt);
          sh.vx += (wantX - rvx) * gain; sh.vy += (wantY - rvy) * gain;
          // and the steady inward pull that keeps a circling ship circling (fading out near the middle of the body)
          const vt = (dx * rvy - dy * rvx) / Math.max(d, 1), hold = ((vt * vt) / Math.max(d, lo * 0.6)) * Math.min(1, d / (lo * 0.6)) * easing * dt;
          sh.vx -= ux * hold; sh.vy -= uy * hold;
          // the nose comes round to the way it is going, at an unhurried rate
          const along = Math.atan2(sh.vy - bv.y, sh.vx - bv.x), off = Math.atan2(Math.sin(along - sh.angle), Math.cos(along - sh.angle));
          sh.angle += Math.max(-3 * easing * dt, Math.min(3 * easing * dt, off));
          camRef = ref;
          if (easing >= 1 && Math.abs(d - R) < 5 && Math.hypot(wantX - rvx, wantY - rvy) < 6 && Math.abs(off) < 0.3) {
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
    const Z = 1, X = (wx: number) => Math.round((wx - fx) * Z + W / 2), Y = (wy: number) => Math.round((wy - fy) * Z + H / 2);
    const put = (img: HTMLCanvasElement, wx: number, wy: number) => draw(img, X(wx) - Math.floor(img.width / 2), Y(wy) - Math.floor(img.height / 2));
    const icon = put;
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
    for (const p of pickups) if (p.t > 4 || Math.floor(p.t * 6) % 2) icon(resIcon(p.res), p.x, p.y);
    for (const p of parts) rect(X(p.x), Y(p.y), 1, 1, p.c);
    // a ring of dots, and a pixel disc (for an explosion)
    const ring = (cx: number, cy: number, r: number, c: string) => {
      g.fillStyle = c;
      const n = Math.round(r * 1.6);
      for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832 + st.time * 2; g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1); }
    };
    const disc = (cx: number, cy: number, r: number, c: string) => { for (let dy = -r; dy <= r; dy++) { const hw = Math.round(Math.sqrt(r * r - dy * dy)); rect(cx - hw, cy + dy, hw * 2 + 1, 1, c); } };
    for (const m of rockets) { const im = rocketFacing(Math.atan2(m.vy, m.vx), false); draw(im, Math.round(X(m.x) - im.width / 2), Math.round(Y(m.y) - im.height / 2)); }
    // the mining laser's bolts: a bright head with a streak behind it
    for (const b of bolts) {
      const x = X(b.x), y = Y(b.y), sp = Math.hypot(b.vx, b.vy) || 1;
      g.fillStyle = PAL.l;
      for (let i = 1; i <= 5; i++) g.fillRect(Math.round(x - (b.vx / sp) * i), Math.round(y - (b.vy / sp) * i), i < 3 ? 2 : 1, i < 3 ? 2 : 1);
      rect(x - 1, y - 1, 3, 3, PAL.l); rect(x, y, 1, 1, PAL.w);
    }
    for (const p of pirates) if (on(p.x, p.y, 20)) {
      const px = X(p.x), py = Y(p.y);
      icon(pirateFacing(p.angle), p.x, p.y);
      if (p.calm <= 0 && Math.hypot(sh.x - p.x, sh.y - p.y) < 340 && Math.floor(st.time * 4) % 2) text('!', px, py - 16, PAL.r, 1); // it has seen you
    }
    const orbNow = st.orbit, orbC = orbNow ? planetPos(orbitBodyOf(orbNow)!, st.time) : null, orbR = orbNow ? orbitRadius(orbNow) : 0;
    if (orbNow && orbC) {
      // the orbit, as a dotted ring
      g.fillStyle = PAL.d;
      const n = Math.floor(orbR * 0.9);
      for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832; g.fillRect(X(orbC.x + Math.cos(a) * orbR), Y(orbC.y + Math.sin(a) * orbR), 1, 1); }
    }
    const gone = !!ending; // (your ship has blown up)
    // (placed from the point the view follows, not from the rounded camera: otherwise it trembles by a pixel as it flies)
    if (!gone) icon(shipFacing(sh.angle), sh.x, sh.y);
    // the ship blowing up: a white flash that swells and reddens, and a ring of sparks racing outward
    for (const b of booms) {
      const x = X(b.x), y = Y(b.y);
      if (b.t < 0.3) disc(x, y, Math.round(5 + b.t * 34), b.t < 0.08 ? PAL.w : b.t < 0.18 ? PAL.y : PAL.o);
      if (b.t > 0.1 && b.t < 0.3) disc(x, y, Math.round(2 + b.t * 22), b.t < 0.2 ? PAL.w : PAL.y);
      if (b.t > 0.12) ring(x, y, Math.round(8 + b.t * 40), b.t < 0.5 ? PAL.y : b.t < 0.7 ? PAL.o : PAL.r);
    }

    // ---- edge markers for things off screen
    const labels: { x: number; y: number; w: number }[] = [];
    const mark = (x: number, y: number, c: string, label: string) => {
      const dx = (x - fx) * Z, dy = (y - fy) * Z;
      if (Math.abs(dx) < W / 2 - 4 && Math.abs(dy) < H / 2 - 4) return;
      const k = Math.min((W / 2 - 8) / Math.abs(dx || 1), (H / 2 - 22) / Math.abs(dy || 1));
      const mx = W / 2 + dx * k, my = H / 2 + dy * k;
      rect(mx - 2, my - 2, 4, 4, PAL.k); rect(mx - 1, my - 1, 2, 2, c);
      if (label && banner <= 0) {
        // (two labels never sit on top of each other: the later one moves a line further in)
        const lw = textW(label), lx = Math.round(Math.max(2, Math.min(W - lw - 2, mx - lw / 2)));
        let ly = Math.round(my + (dy > 0 ? -10 : 4));
        while (labels.some((l) => lx < l.x + l.w + 3 && l.x < lx + lw + 3 && Math.abs(l.y - ly) < 8)) ly += dy > 0 ? -8 : 8;
        labels.push({ x: lx, y: ly, w: lw });
        text(label, lx, ly, c);
      }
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
    text('HULL', 26, 3, PAL.s, 2); bar(29, 3, 34, 6, sh.hull / maxHull(st), sh.hull < maxHull(st) * 0.35 ? PAL.r : PAL.g);
    text('FUEL', 91, 3, sh.fuel < 3 && Math.floor(st.time * 3) % 2 ? PAL.r : PAL.s, 2); bar(94, 3, 26, 6, sh.fuel / maxFuel(st), sh.fuel < 3 ? PAL.r : PAL.o);
    text(`CARGO ${cargoUsed(st)}/${cargoCap(st)}`, narrow ? 3 : 126, narrow ? 13 : 3, cargoUsed(st) >= cargoCap(st) ? PAL.y : PAL.w);
    text(`~${Math.floor(st.credits)}`, narrow ? 87 : 210, narrow ? 13 : 3, PAL.y);
    pauseButton(W - 69, 1);
    if (button(W - 56, 1, 24, 10, 'MAP')) push(galaxyMap());
    if (button(W - 30, 1, 28, 10, 'SHIP')) push(shipScreen());
    const goal = st.arena ? [] : wrap('> ' + OBJECTIVES[st.obj], W - 6);
    goal.forEach((l, i) => text(l, 3, top + 3 + i * LH, PAL.y, 0, true));
    const bannerY = top + 6 + goal.length * LH;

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
      const meX = Math.round(Math.max(mx - mr, Math.min(mx + mr, mx + sh.x * sc))), meY = Math.round(Math.max(my - mr, Math.min(my + mr, my + sh.y * sc)));
      if (Math.floor(st.time * 3) % 2) rect(meX, meY, 1, 1, PAL.w);
      // every five seconds a crosshair closes in on the ship, to show where on the map it is, and is gone again
      const sweep = (mapT % 5) / 0.9;
      if (sweep < 1) {
        const d = Math.round(11 - 9 * sweep);
        g.save(); g.beginPath(); g.rect(mx - mr, my - mr, mr * 2 + 1, mr * 2 + 1); g.clip(); // (kept inside the map's frame)
        rect(meX - d - 2, meY, 3, 1, PAL.y); rect(meX + d, meY, 3, 1, PAL.y); rect(meX, meY - d - 2, 1, 3, PAL.y); rect(meX, meY + d, 1, 3, PAL.y);
        g.restore();
      }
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
    // ---- the gauges, bottom left, above the touch buttons: the afterburner (if one is fitted), the mining laser
    // (if the ship has one) and the missile cannon, with how many missiles are left
    const burner = st.gadget === 'burner', laser = hasMiningLaser(st), nMis = ammoOf(st, 'missile');
    const low = H - (touch.on ? 28 : 4) - 9 * (1 + (burner ? 1 : 0) + (laser ? 1 : 0));
    let gy = low;
    if (burner) { text('BOOST', 45, gy, boostE >= 1 ? PAL.l : PAL.d, 2, true); bar(48, gy + 1, 24, 5, boostE, boostE >= 1 ? PAL.l : PAL.d, PAL.k); gy += 9; }
    if (laser) { text('LASER', 45, gy, hot ? PAL.r : PAL.s, 2, true); bar(48, gy + 1, 24, 5, heat, hot ? PAL.r : PAL.o, PAL.k); gy += 9; }
    const ready = missileCd <= 0 && nMis > 0;
    text('MISSILE', 45, gy, !nMis ? PAL.r : ready ? PAL.s : PAL.d, 2, true);
    bar(48, gy + 1, 24, 5, nMis ? 1 - missileCd / launcherCharge(st) : 0, ready ? PAL.y : PAL.d, PAL.k);
    text(String(nMis), 75, gy, !nMis ? PAL.r : PAL.w, 0, true);
    if (flownT < 25 && st.time < 900 && !orbNow && !ending && !game.toasts.length) {
      // how to fly: under the ship, clear of the gauges, the minimap and the touch buttons
      const tips = touch.on
        ? ['SWIPE SIDEWAYS TO TURN', 'HOLD TWO FINGERS TO THRUST', laser ? 'THE MINING LASER CUTS ROCKS BY ITSELF' : 'MISSILE BLOWS UP A ROCK FOR ITS ORE', 'DRIFT SLOWLY UP TO A PLANET OR STATION TO ORBIT IT']
        : [laser ? 'THE MINING LASER CUTS ROCKS FOR THEIR ORE' : 'A MISSILE BLOWS UP A ROCK FOR ITS ORE', 'DRIFT SLOWLY UP TO A PLANET OR STATION TO ORBIT IT', 'PAUSE THE GAME FOR HELP'];
      // (the minimap takes the right-hand end of the bottom of the screen, so the lines keep to the left of it)
      const help = tips.flatMap((l) => wrap(l, W - 62));
      const y0 = Math.max(H / 2 + 14, low - 4 - help.length * (LH + 1));
      help.forEach((l, i) => text(l, (W - 54) / 2, y0 + i * (LH + 1), PAL.s, 1, true));
    }
    // the few buttons a touch screen needs: everything else is a gesture
    // (no MISSILE button in orbit: nothing can be fired from there, and the orbit's own button needs the room)
    const mx = burner ? 78 : 40;
    setTouchBtns([{ x: 4, y: H - 24, w: 34, h: 20, code: 'ArrowDown', label: 'BRAKE' }, ...(burner ? [{ x: 40, y: H - 24, w: 36, h: 20, code: 'KeyB', label: 'BOOST' }] : []), ...(orbNow ? [] : [{ x: mx, y: H - 24, w: 46, h: 20, code: 'KeyX', label: 'MISSILE' }])]);
  },
};


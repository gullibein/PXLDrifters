// Mode A: top-down space flight inside one star system. Rotate + thrust with real momentum.
import { g, view, rect, draw, drawRot, text, textMid, textW, wrap, button, bar, PAL, outline } from '../core/gfx';
import { down, pressed, setTouchBtns, touch, gest } from '../core/input';
import { sfx } from '../core/audio';
import { hash2 } from '../core/rng';
import { game, Mode, push, toast, save, progress } from '../game';
import { planetPos, PlanetDef, AsteroidDef, PirateDef, siteFromKey } from '../gen';
import { addCargo, cargoCap, cargoUsed, maxHull, maxFuel, sysSave } from '../state';
import { ResId, OBJECTIVES } from '../data';
import { shipFacing, pirateFacing, wreckSprite, stationSprite, planetSprite, starSprite, asteroidSprite, resIcon } from '../art';
import { galaxyMap, shipScreen, dialog } from './screens';
import { stationMode } from './station';
import { planetMode } from './planet';
import { descentMode } from './descent';
import { wreckEvent, pirateEvent, shipLost } from '../events';

interface Ast { def: AsteroidDef; x: number; y: number; hp: number; rot: number }
interface Pirate { def: PirateDef; x: number; y: number; vx: number; vy: number; angle: number; calm: number }
interface Pickup { x: number; y: number; vx: number; vy: number; res: ResId; t: number }
interface Bolt { x: number; y: number; vx: number; vy: number; t: number }
interface Part { x: number; y: number; vx: number; vy: number; t: number; c: string }

let asts: Ast[] = [], pirates: Pirate[] = [], pickups: Pickup[] = [], bolts: Bolt[] = [], parts: Part[] = [];
let loadedSys = -1, fireCd = 0, bumpCd = 0, banner = 0, scoopCd = 0, autosave = 0, edgeWarn = 0;
let prompt: { label: string; act: () => void } | null = null;

function loadSystem() {
  const sys = game.sys, ss = sysSave(game.st, sys.def.id);
  asts = sys.asteroids.filter((a) => !ss.ast.includes(a.i)).map((a) => ({ def: a, x: Math.cos(a.ang) * a.r, y: Math.sin(a.ang) * a.r, hp: a.size * 2, rot: a.rot }));
  pirates = sys.pirates.filter((p) => !ss.pirates.includes(p.i)).map((p) => ({ def: p, x: p.x, y: p.y, vx: 0, vy: 0, angle: 0, calm: 0 }));
  pickups = []; bolts = []; parts = [];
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
      const eng = sh.parts.engine, turn = 2.3 + 0.5 * sh.parts.gyro, acc = 70 + 28 * eng, vmax = 170 + 35 * eng;
      if (down('ArrowLeft', 'KeyA')) sh.angle -= turn * dt;
      sh.angle += gest.dx * view.scale * SWIPE_TURN; // touch: swipe sideways to turn
      if (down('ArrowRight', 'KeyD')) sh.angle += turn * dt;
      const thrust = down('ArrowUp', 'KeyW') || gest.n >= 2, dry = sh.fuel <= 0; // touch: two fingers down = thrust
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
      if (sp > vmax) { sh.vx *= vmax / sp; sh.vy *= vmax / sp; }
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

    // ---- mining laser
    // on a touch screen the mining laser fires by itself when a rock is lined up
    let lined = false;
    if (touch.on && !orbiting)
      for (const a of asts) {
        const dx = a.x - sh.x, dy = a.y - sh.y, d = Math.hypot(dx, dy);
        if (d < 150 && Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - sh.angle), Math.cos(Math.atan2(dy, dx) - sh.angle))) < 0.2 + 8 / d) { lined = true; break; }
      }
    if ((down('Space') || lined) && fireCd <= 0 && !orbiting) {
      fireCd = 0.28;
      bolts.push({ x: sh.x + Math.cos(sh.angle) * 8, y: sh.y + Math.sin(sh.angle) * 8, vx: sh.vx + Math.cos(sh.angle) * 280, vy: sh.vy + Math.sin(sh.angle) * 280, t: 0.55 });
      sfx('shoot');
    }
    const ss = sysSave(st, sys.def.id);
    for (const b of bolts) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.t -= dt;
      for (const a of asts) {
        const R = [0, 5, 7, 10][a.def.size];
        if (Math.abs(a.x - b.x) < R && Math.abs(a.y - b.y) < R) {
          b.t = 0;
          a.hp -= 1 + (sh.parts.weapon - 1) * 0.5;
          puff(b.x, b.y, 4, PAL.s);
          sfx('hit');
          if (a.hp <= 0) {
            ss.ast.push(a.def.i);
            puff(a.x, a.y, 12, '#9a8c8c', 60);
            sfx('boom');
            const n = a.def.size + (Math.random() < 0.4 ? 1 : 0);
            for (let i = 0; i < n; i++) {
              const an = Math.random() * 6.28;
              pickups.push({ x: a.x, y: a.y, vx: Math.cos(an) * 25, vy: Math.sin(an) * 25, res: Math.random() < 0.75 ? a.def.ore : 'iron', t: 40 });
            }
          }
          break;
        }
      }
      for (const p of pirates) if (Math.hypot(p.x - b.x, p.y - b.y) < 9) { b.t = 0; p.calm = 0; puff(b.x, b.y, 4, PAL.r); }
    }
    bolts = bolts.filter((b) => b.t > 0);
    asts = asts.filter((a) => a.hp > 0);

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

    // ---- pirates
    for (const p of pirates) {
      p.calm -= dt;
      const dx = sh.x - p.x, dy = sh.y - p.y, d = Math.hypot(dx, dy);
      if (p.calm <= 0 && d < 340) {
        p.angle = Math.atan2(dy, dx);
        p.vx += Math.cos(p.angle) * 85 * dt; p.vy += Math.sin(p.angle) * 85 * dt;
      } else { p.vx *= 1 - dt; p.vy *= 1 - dt; }
      const ps = Math.hypot(p.vx, p.vy), pmax = 120 + p.def.level * 12;
      if (ps > pmax) { p.vx *= pmax / ps; p.vy *= pmax / ps; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.calm <= 0 && d < 16) {
        sh.vx = sh.vy = p.vx = p.vy = 0;
        p.calm = 25;
        push(dialog(pirateEvent(p.def.level, (won) => {
          if (won) { ss.pirates.push(p.def.i); pirates = pirates.filter((q) => q !== p); puff(p.x, p.y, 20, PAL.o, 80); }
          else { st.orbit = null; placeShipNear(sh.x, sh.y, 60); }
        })));
        return;
      }
    }

    // ---- what can we interact with?
    prompt = null;
    tooFast = false;
    let easing = 0; // how strongly the ship is being eased into an orbit right now (0 = not at all)
    if (!st.orbit) {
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
    const camX = Math.round(fx - W / 2), camY = Math.round(fy - H / 2);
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
    const on = (x: number, y: number, r: number) => x - camX > -r && x - camX < W + r && y - camY > -r && y - camY < H + r;
    // orbits
    g.fillStyle = 'rgba(86,108,134,0.35)';
    for (const p of sys.planets) {
      const steps = Math.floor(p.orbitR * 0.5);
      for (let i = 0; i < steps; i += 2) {
        const a = (i / steps) * 6.2832, x = Math.cos(a) * p.orbitR - camX, y = Math.sin(a) * p.orbitR - camY;
        if (x >= 0 && x < W && y >= 0 && y < H) g.fillRect(Math.round(x), Math.round(y), 1, 1);
      }
    }
    const star = starSprite(sys.star.color, sys.star.r);
    if (on(0, 0, star.width)) draw(star, -camX - star.width / 2, -camY - star.height / 2);
    for (const p of sys.planets) {
      const pp = planetPos(p, st.time);
      if (!on(pp.x, pp.y, 60)) continue;
      const s = planetSprite(p);
      draw(s, pp.x - camX - s.width / 2, pp.y - camY - s.height / 2);
      textMid(p.name, pp.x - camX, pp.y - camY + p.radius + 6, PAL.s, true);
    }
    if (sys.station) {
      const sp = planetPos(sys.station, st.time);
      if (on(sp.x, sp.y, 40)) {
        // the station keeps still (turning it smeared the pixels); its beacons blink instead
        const sx = Math.round(sp.x - camX), sy = Math.round(sp.y - camY), lit = Math.floor(st.time * 1.5) % 2 === 0;
        draw(stationSprite(), sx - 22, sy - 22);
        for (const [bx, by] of [[0, -21], [20, 0], [0, 20], [-21, 0]]) rect(sx + bx, sy + by, 2, 2, lit === (bx === 0) ? PAL.r : PAL.y);
        textMid(sys.station.name, sp.x - camX, sp.y - camY + 27, PAL.y, true);
      }
    }
    const ss = sysSave(st, sys.def.id);
    for (const w of sys.wrecks) if (!ss.wrecks.includes(w.i) && on(w.x, w.y, 20)) drawRot(wreckSprite(), w.x - camX, w.y - camY, (w.seed % 628) / 100);
    for (const a of asts) if (on(a.x, a.y, 14)) drawRot(asteroidSprite(a.def.size, a.def.ore, a.def.i % 3), a.x - camX, a.y - camY, a.rot + st.time * 0.1 * ((a.def.i % 5) - 2), 64);
    for (const p of pickups) if (p.t > 4 || Math.floor(p.t * 6) % 2) draw(resIcon(p.res), p.x - camX - 2, p.y - camY - 2);
    for (const p of parts) rect(p.x - camX, p.y - camY, 1, 1, p.c);
    for (const b of bolts) rect(b.x - camX - 1, b.y - camY - 1, 2, 2, PAL.l);
    for (const p of pirates) if (on(p.x, p.y, 20)) {
      { const ps = pirateFacing(p.angle); draw(ps, Math.round(p.x - camX - ps.width / 2), Math.round(p.y - camY - ps.height / 2)); }
      if (p.calm <= 0 && Math.hypot(sh.x - p.x, sh.y - p.y) < 340 && Math.floor(st.time * 4) % 2) text('!', p.x - camX, p.y - camY - 16, PAL.r, 1);
    }
    const orbNow = st.orbit, orbC = orbNow ? planetPos(orbitBodyOf(orbNow)!, st.time) : null, orbR = orbNow ? orbitRadius(orbNow) : 0;
    if (orbNow && orbC) {
      // the orbit, as a dotted ring
      g.fillStyle = PAL.d;
      const n = Math.floor(orbR * 0.9);
      for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832; g.fillRect(Math.round(orbC.x + Math.cos(a) * orbR - camX), Math.round(orbC.y + Math.sin(a) * orbR - camY), 1, 1); }
    }
    // (placed from the point the view follows, not from the rounded camera: otherwise it trembles by a pixel as it flies)
    { const me = shipFacing(sh.angle); draw(me, Math.round(W / 2 + (sh.x - fx) - me.width / 2), Math.round(H / 2 + (sh.y - fy) - me.height / 2)); }

    // ---- edge markers for things off screen
    const mark = (x: number, y: number, c: string, label: string) => {
      const dx = x - fx, dy = y - fy;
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
    const goal = wrap('> ' + OBJECTIVES[st.obj], W - 6);
    goal.forEach((l, i) => text(l, 3, top + 3 + i * 9, PAL.y, 0, true));
    const bannerY = top + 6 + goal.length * 9;

    // minimap
    const mr = 24, mx = W - mr - 4, my = H - mr - 4, sc = mr / sys.radius;
    rect(mx - mr - 1, my - mr - 1, mr * 2 + 3, mr * 2 + 3, PAL.k);
    outline(mx - mr - 1, my - mr - 1, mr * 2 + 3, mr * 2 + 3, PAL.e);
    rect(mx - 1, my - 1, 2, 2, sys.star.color);
    for (const p of sys.planets) { const pp = planetPos(p, st.time); rect(mx + pp.x * sc, my + pp.y * sc, p.landable ? 1 : 2, p.landable ? 1 : 2, p.landable ? PAL.c : PAL.o); }
    if (sys.station) { const sp = planetPos(sys.station, st.time); rect(mx + sp.x * sc - 1, my + sp.y * sc - 1, 2, 2, PAL.y); }
    for (const p of pirates) rect(mx + p.x * sc, my + p.y * sc, 1, 1, PAL.r);
    if (Math.floor(st.time * 3) % 2) rect(Math.max(mx - mr, Math.min(mx + mr, mx + sh.x * sc)), Math.max(my - mr, Math.min(my + mr, my + sh.y * sc)), 1, 1, PAL.w);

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
    if (flownT < 25 && st.time < 900 && !orbNow) {
      // how to fly, above the minimap and the brake button
      const tips = touch.on ? ['SWIPE SIDEWAYS TO TURN', 'HOLD TWO FINGERS TO THRUST', 'THE LASER FIRES AT ROCKS AHEAD', 'FLY SLOWLY UP TO A PLANET OR STATION TO ORBIT IT. THRUST TO LEAVE'] : ['TURN: A/D   THRUST: W', 'BRAKE: S   LASER: SPACE', 'M: STAR MAP   C: SHIP + CREW', 'FLY SLOWLY UP TO A PLANET OR STATION TO ORBIT IT. THRUST TO LEAVE'];
      const help = tips.flatMap((l) => wrap(l, W - 8)), low = W < 380 || touch.on ? 58 : 4;
      help.forEach((l, i) => text(l, W < 380 || touch.on ? W / 2 : (W - 52) / 2, H - low - (help.length - i) * 10, PAL.s, 1, true));
    }
    // the only button left on a touch screen: everything else is a gesture
    setTouchBtns([{ x: 4, y: H - 24, w: 40, h: 20, code: 'ArrowDown', label: 'BRAKE' }]);
  },
};


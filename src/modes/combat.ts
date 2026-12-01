// Mode B: pausable tactical ship battle. Route reactor power between systems, aim weapons at
// enemy rooms, move crew to man stations and repair damage.
import { view, rect, text, wrap, panel, button, bar, draw, outline, hover, press, ui, narrow, PAL } from '../core/gfx';
import { pressed, setTouchBtns, touch } from '../core/input';
import { sfx } from '../core/audio';
import { game, Mode, removeMode, progress, save } from '../game';
import { WeaponDef, weaponsFor } from '../data';
import { addCargo, giveXp, maxFuel, maxHull, reactorCap, shipCrew, SHIP_JOBS, Crew } from '../state';
import { chip } from '../art';
import { shipLost } from '../events';

interface Sys { level: number; power: number; dmg: number; rep: number }
interface Wpn { def: WeaponDef; charge: number; target: number }
/** fire[i] = how fierce the fire in room i is (0 = none, 1 = raging); burn / age = its damage and burn-out timers */
interface Side { name: string; hull: number; maxHull: number; sys: Sys[]; shields: number; shT: number; wpns: Wpn[]; fire: number[]; burn: number[]; age: number[] }
interface Shot { fromP: boolean; room: number; t: number; delay: number; def: WeaponDef }
interface Float { x: number; y: number; msg: string; c: string; t: number }
/** A crew member aboard during the fight: the room they are in, and the rooms still to walk through. */
interface Hand { c: Crew; room: number; path: number[]; t: number }

// The six rooms of a ship. The first four are the powered systems; the medbay heals, the core feeds everything.
const HELM = 0, SHIELDS = 1, WEAPONS = 2, ENGINES = 3, MEDBAY = 4, CORE = 5;
const ROOMS = ['HELM', 'SHIELD', 'GUNS', 'ENGINE', 'MEDBAY', 'CORE'];
/** where each room sits in the hull: [column from the tail, row] */
const POS = [[2, 1], [1, 0], [2, 0], [0, 0], [1, 1], [0, 1]];
const NEXT = POS.map(([c, r]) => POS.map(([c2, r2], j) => (Math.abs(c - c2) + Math.abs(r - r2) === 1 ? j : -1)).filter((j) => j >= 0));
const RW = 41, STEP = 0.6; // room width in pixels; seconds to walk from one room to the next
/** the rooms to walk through to get from one room to another */
function route(from: number, to: number): number[] {
  const prev = new Map<number, number>([[from, -1]]), queue = [from];
  while (queue.length) {
    const r = queue.shift()!;
    if (r === to) break;
    for (const n of NEXT[r]) if (!prev.has(n)) { prev.set(n, r); queue.push(n); }
  }
  const path: number[] = [];
  for (let r = to; r !== from && r >= 0; r = prev.get(r) ?? -1) path.unshift(r);
  return path;
}
const ENEMIES = [
  { name: 'SCRAP DRONE', hull: 6, shield: 0, wl: 1, engine: 1 },
  { name: 'PIRATE SKIFF', hull: 9, shield: 1, wl: 2, engine: 1 },
  { name: 'PIRATE RAIDER', hull: 13, shield: 2, wl: 3, engine: 2 },
  { name: 'PIRATE CRUISER', hull: 18, shield: 2, wl: 4, engine: 2 },
  { name: 'DREAD POKER', hull: 24, shield: 3, wl: 4, engine: 3 },
];
const usable = (s: Sys) => Math.max(0, s.level - s.dmg);

export function combatMode(level: number, ambush: boolean, done: (won: boolean) => void): Mode {
  const st = game.st;
  const tmpl = ENEMIES[Math.max(0, Math.min(ENEMIES.length - 1, level))];
  const mkSys = (level: number, power = level): Sys => ({ level, power, dmg: 0, rep: 0 });
  const none = () => [0, 0, 0, 0, 0, 0];
  const pw = weaponsFor(st.ship.parts.weapon);
  const player: Side = {
    name: 'YOUR SHIP', hull: st.ship.hull, maxHull: maxHull(st), shields: 0, shT: 0, fire: none(), burn: none(), age: none(),
    sys: [mkSys(1), mkSys(st.ship.parts.shield, 0), mkSys(pw.reduce((a, w) => a + w.power, 0), 0), mkSys(st.ship.parts.engine, 0), mkSys(1), mkSys(2)],
    wpns: pw.map((def) => ({ def, charge: 0, target: WEAPONS })), // default aim: their guns
  };
  const ew = weaponsFor(tmpl.wl);
  const enemy: Side = {
    name: tmpl.name, hull: tmpl.hull, maxHull: tmpl.hull, shields: tmpl.shield, shT: 0, fire: none(), burn: none(), age: none(),
    sys: [mkSys(1), mkSys(tmpl.shield), mkSys(ew.reduce((a, w) => a + w.power, 0)), mkSys(tmpl.engine), mkSys(1), mkSys(2)],
    wpns: ew.map((def) => ({ def: { ...def, cd: def.cd * 1.3 }, charge: ambush ? def.cd * 1.3 : Math.random() * 3, target: -1 })),
  };
  const fullCap = reactorCap(st);
  /** reactor power available now: a damaged core gives less */
  const cap = () => Math.max(1, fullCap - Math.ceil(fullCap * 0.35) * player.sys[CORE].dmg);
  // sensible starting power: shields, then guns, then engines
  let free = fullCap;
  for (const i of [SHIELDS, WEAPONS, ENGINES]) { const n = Math.min(free, player.sys[i].level); player.sys[i].power = n; free -= n; }
  player.shields = player.sys[SHIELDS].power;

  // everyone starts at the station they were given on the ship screen; the rest wait in the medbay
  const crew: Crew[] = shipCrew(st);
  const hands: Hand[] = crew.map((c) => ({ c, room: SHIP_JOBS.indexOf(c.job) >= 0 ? SHIP_JOBS.indexOf(c.job) : MEDBAY, path: [], t: 0 }));
  const ko = new Set<number>();
  game.dbg.battle = { player, enemy, hands, ko, roomRect: (isP: boolean, i: number) => roomRect(isP, i) };
  let paused = true, selCrew = -1, selWpn = -1, fleeing = false, fleeT = 0, time = 0;
  let over: null | 'won' | 'lost' | 'fled' = null, loot = '';
  let shots: Shot[] = [], floats: Float[] = [], shake = 0;

  const used = () => player.sys[SHIELDS].power + player.sys[WEAPONS].power + player.sys[ENGINES].power;
  /** crew standing in a room (not walking through, not knocked out) */
  const at = (room: number) => hands.filter((h) => h.room === room && !h.path.length && !ko.has(h.c.id));
  /** the best skill among crew working a room's console - nobody can while it is on fire */
  const skillAt = (room: number, skill: 'pilot' | 'engineer' | 'gunner') => (player.fire[room] > 0 ? 0 : at(room).reduce((m, h) => Math.max(m, h.c.skills[skill]), 0));
  const manned = (room: number) => player.fire[room] <= 0 && at(room).length > 0;
  const evade = (s: Side, isP: boolean) => {
    if (usable(s.sys[HELM]) <= 0) return 0;
    if (!isP) return 0.05 + 0.05 * usable(s.sys[ENGINES]);
    return Math.min(0.6, (manned(HELM) ? 1 : 0.4) * (0.05 + 0.06 * player.sys[ENGINES].power + 0.03 * skillAt(HELM, 'pilot')));
  };
  const powered = (s: Side, i: number) => {
    let need = 0;
    for (let k = 0; k <= i; k++) need += s.wpns[k].def.power;
    return need <= Math.min(s.sys[WEAPONS].power, usable(s.sys[WEAPONS]));
  };

  // layout (recomputed each frame so resizing works)
  // wide: the two ships side by side, noses toward each other. narrow (a phone held upright): enemy above, you below, controls under that.
  let ox = 0, oy = 0;
  const lay = { px: 0, py: 0, ex: 0, ey: 0, rh: 30 };
  const roomRect = (isP: boolean, i: number): [number, number, number, number] =>
    [(isP ? lay.px : lay.ex) + (isP ? POS[i][0] : 2 - POS[i][0]) * (RW + 2), (isP ? lay.py : lay.ey) + POS[i][1] * (lay.rh + 2), RW, lay.rh];
  const roomMid = (isP: boolean, i: number) => { const [x, y, w, h] = roomRect(isP, i); return [x + w / 2, y + h / 2]; };
  const float = (isP: boolean, room: number, msg: string, c: string) => { const [x, y] = roomMid(isP, room); floats.push({ x, y: y - 4, msg, c, t: 1.2 }); };
  /** where a crew member is drawn: at their spot in a room, or part-way through a door */
  const handAt = (h: Hand): [number, number] => {
    const [rx, ry, , rh] = roomRect(true, h.room), k = hands.filter((q) => q.room === h.room && !q.path.length).indexOf(h);
    const sx = rx + 4 + Math.max(0, k) * 8, sy = ry + rh - 8;
    if (!h.path.length) return [sx, sy];
    const [nx, ny, nw, nh] = roomRect(true, h.path[0]);
    return [Math.round(rx + RW / 2 - 2 + (nx + nw / 2 - rx - RW / 2) * h.t), Math.round(sy + (ny + nh - 8 - sy) * h.t)];
  };
  const order = (h: Hand, room: number) => { h.path = route(h.room, room); h.t = 0; };
  const knock = (h: Hand) => { h.c.hp = 1; h.path = []; ko.add(h.c.id); float(true, h.room, h.c.name + ' IS OUT!', PAL.o); if (selCrew === h.c.id) selCrew = -1; };

  function resolve(s: Shot) {
    const def = s.fromP ? enemy : player, isP = !s.fromP;
    if (Math.random() < evade(def, isP)) { float(isP, s.room, 'MISS', PAL.s); return; }
    if (!s.def.pierce && def.shields > 0) { def.shields--; def.shT = 0; float(isP, s.room, 'SHIELD', PAL.a); sfx('zap'); return; }
    def.hull -= s.def.dmg;
    const sy = def.sys[s.room];
    sy.dmg = Math.min(sy.level, sy.dmg + 1);
    sy.power = Math.min(sy.power, usable(sy));
    float(isP, s.room, '-' + s.def.dmg, PAL.r);
    sfx('boom');
    // a hit can set the room alight: torpedoes most of all
    if (Math.random() < (s.def.pierce ? 0.5 : 0.22)) { def.fire[s.room] = Math.max(def.fire[s.room], 0.5); def.age[s.room] = 0; }
    if (isP) {
      shake = 0.25;
      for (const h of at(s.room)) { h.c.hp -= 15; if (h.c.hp <= 0) knock(h); }
    }
  }

  /** Fires burn the machinery, hurt anyone in the room and can spread next door; crew in the room fight them. */
  function burnShip(s: Side, isP: boolean, dt: number) {
    for (let i = 0; i < 6; i++) {
      if (s.fire[i] <= 0) continue;
      const here = isP ? at(i) : [], sy = s.sys[i];
      const fight = isP ? here.reduce((n, h) => n + 0.12 + 0.04 * h.c.skills.engineer, 0) : 0.1; // (their crew do it by themselves, slowly)
      s.fire[i] = Math.min(1, s.fire[i] + (0.05 - fight) * dt);
      for (const h of here) { h.c.hp -= 5 * s.fire[i] * dt; if (h.c.hp <= 0) knock(h); }
      if ((s.burn[i] += dt) >= 5) {
        s.burn[i] = 0;
        if (sy.dmg < sy.level) { sy.dmg++; sy.power = Math.min(sy.power, usable(sy)); float(isP, i, 'BURNT', PAL.o); }
      }
      if (s.fire[i] >= 0.9 && Math.random() < 0.06 * dt) {
        const to = NEXT[i].filter((n) => s.fire[n] <= 0);
        if (to.length) { const n = to[Math.floor(Math.random() * to.length)]; s.fire[n] = 0.35; s.age[n] = 0; float(isP, n, 'FIRE!', PAL.o); }
      }
      // with nothing left to burn it dies down by itself
      if (sy.dmg >= sy.level && (s.age[i] += dt) > 6) s.fire[i] = 0;
      if (s.fire[i] <= 0) { s.fire[i] = 0; s.burn[i] = 0; float(isP, i, 'FIRE OUT', PAL.l); if (isP) sfx('pick'); }
    }
  }

  function finish(result: 'won' | 'lost' | 'fled') {
    over = result;
    st.ship.hull = Math.max(0, player.hull);
    for (const c of crew) { c.hp = ko.has(c.id) ? 20 : Math.max(1, Math.round(c.hp)); }
    // whoever ended the fight at a console keeps that station
    for (const h of hands) if (h.room < 4 && !h.path.length) h.c.job = SHIP_JOBS[h.room];
    if (result === 'won') {
      const cr = 50 + level * 45 + Math.floor(Math.random() * 30);
      st.credits += cr;
      const bits = [`+${cr} CREDITS`];
      const sc = addCargo(st, 'scrap', 2 + level * 2); if (sc) bits.push(`+${sc} SCRAP`);
      if (Math.random() < 0.5) { const n = addCargo(st, level >= 2 ? 'uranium' : 'titanium', 1 + Math.floor(level / 2)); if (n) bits.push(`+${n} ${level >= 2 ? 'URANIUM' : 'TITANIUM'}`); }
      st.ship.fuel = Math.min(maxFuel(st), st.ship.fuel + 1); bits.push('+1 FUEL');
      for (const c of crew) if (giveXp(c, 20 + level * 10)) bits.push(`${c.name} LEVELLED UP!`);
      loot = bits.join(', ');
      st.stats.kills++;
      progress();
      sfx('good');
    }
  }

  const self: Mode = {
    update(dt) {
      if (over) return;
      // P always pauses. Space does too, unless the arrow keys are being used to pick buttons.
      if (pressed('KeyP') || (pressed('Space') && !ui.kbNav)) { paused = !paused; sfx('ui'); }
      for (const f of floats) { f.t -= dt; f.y -= 8 * dt; }
      floats = floats.filter((f) => f.t > 0);
      shake -= dt;
      if (paused) return;
      time += dt;
      // crew on the move: one room at a time, through the doors
      for (const h of hands) {
        if (!h.path.length || ko.has(h.c.id)) continue;
        if ((h.t += dt / STEP) >= 1) { h.room = h.path.shift()!; h.t = 0; }
      }
      // a damaged core gives less power: the engines go dark first, then the guns, then the shields
      while (used() > cap()) { const sy = [ENGINES, WEAPONS, SHIELDS].map((i) => player.sys[i]).find((q) => q.power > 0); if (!sy) break; sy.power--; }
      const starved = 1 - 0.3 * enemy.sys[CORE].dmg; // theirs just runs everything slower
      // shields
      for (const [s, isP] of [[player, true], [enemy, false]] as [Side, boolean][]) {
        const max = isP ? Math.min(s.sys[SHIELDS].power, usable(s.sys[SHIELDS])) : usable(s.sys[SHIELDS]);
        if (s.shields > max) s.shields = max;
        if (s.shields < max) {
          s.shT += dt * (isP ? 1 + 0.15 * skillAt(SHIELDS, 'engineer') : starved); // 8s per layer: slower than a laser, so shields leak
          if (s.shT >= 8) { s.shT = 0; s.shields++; }
        }
      }
      // weapons
      const gun = 1 + 0.12 * skillAt(WEAPONS, 'gunner');
      player.wpns.forEach((w, i) => {
        if (!powered(player, i)) { w.charge = Math.max(0, w.charge - dt * 2); return; }
        w.charge = Math.min(w.def.cd, w.charge + dt * gun);
        if (w.charge >= w.def.cd && w.target >= 0) {
          w.charge = 0;
          for (let k = 0; k < w.def.shots; k++) shots.push({ fromP: true, room: w.target, t: 0, delay: k * 0.25, def: w.def });
          sfx('shoot');
        }
      });
      enemy.wpns.forEach((w, i) => {
        if (!powered(enemy, i)) return;
        w.charge += dt * starved;
        if (w.charge >= w.def.cd) {
          w.charge = 0;
          const pool = [HELM, HELM, WEAPONS, WEAPONS, WEAPONS, ENGINES, ENGINES, MEDBAY, CORE, CORE, ...(player.sys[SHIELDS].level ? [SHIELDS, SHIELDS, SHIELDS] : [])];
          const room = pool[Math.floor(Math.random() * pool.length)];
          for (let k = 0; k < w.def.shots; k++) shots.push({ fromP: false, room, t: 0, delay: k * 0.25, def: w.def });
          sfx('shoot');
        }
      });
      for (const s of shots) {
        if (s.delay > 0) { s.delay -= dt; continue; }
        s.t += dt / 0.7;
        if (s.t >= 1) resolve(s);
      }
      shots = shots.filter((s) => s.t < 1);
      burnShip(player, true, dt);
      burnShip(enemy, false, dt);
      // repairs: once any fire is out, your crew mend the room they stand in; the enemy patches itself slowly
      player.sys.forEach((sy, i) => {
        if (sy.dmg > 0 && player.fire[i] <= 0 && at(i).length) {
          sy.rep += dt * (0.16 + 0.07 * at(i).reduce((m, h) => Math.max(m, h.c.skills.engineer), 0));
          if (sy.rep >= 1) {
            sy.rep = 0; sy.dmg--;
            if (i >= SHIELDS && i <= ENGINES && used() < cap()) sy.power++; // repaired systems power back up by themselves
            float(true, i, 'FIXED', PAL.l); sfx('pick');
          }
        }
      });
      // the medbay patches up whoever stands in it
      if (usable(player.sys[MEDBAY]) > 0 && player.fire[MEDBAY] <= 0) for (const h of at(MEDBAY)) h.c.hp = Math.min(100, h.c.hp + 9 * dt);
      const mend = usable(enemy.sys[MEDBAY]) > 0 ? 1 / 12 : 1 / 30; // without their medbay their repairs crawl
      enemy.sys.forEach((sy, i) => { if (sy.dmg > 0 && enemy.fire[i] <= 0) { sy.rep += dt * mend; if (sy.rep >= 1) { sy.rep = 0; sy.dmg--; sy.power = usable(sy); } } });
      if (fleeing) {
        fleeT += dt * (player.sys[ENGINES].power > 0 && usable(player.sys[HELM]) > 0 ? 0.5 + 0.5 * player.sys[ENGINES].power : 0);
        if (fleeT >= 12) return finish('fled');
      }
      if (enemy.hull <= 0) return finish('won');
      if (player.hull <= 0) return finish('lost');
    },

    draw() {
      setTouchBtns([]);
      const W = view.w, H = view.h;
      // once the fight is over only the result panel takes input; the battle controls under it go dead
      const live = ui.enabled;
      ui.nav = true;
      ui.enabled = live && !over;
      if (!over) ui.spaceReserved = true;
      const slim = narrow();
      ox = Math.floor((W - 320) / 2); oy = Math.floor((H - 180) / 2);
      if (slim) {
        lay.rh = 25 + Math.max(0, Math.min(5, Math.floor((H - 300) / 4))); // rooms grow a little on a taller screen
        lay.ex = lay.px = Math.floor((W - (3 * RW + 4)) / 2);
        lay.ey = 21; lay.py = lay.ey + 2 * lay.rh + 2 + 26;
      } else { lay.rh = 30; lay.px = ox + 9; lay.ex = ox + 182; lay.py = lay.ey = oy + 28; }
      const shipW = 3 * RW + 4, shipH = 2 * lay.rh + 2;
      rect(0, 0, W, H, '#0c0d18');
      for (let i = 0; i < 60; i++) rect((i * 97 + Math.floor(time * (3 + (i % 3) * 4))) % W, (i * 53) % H, 1, 1, i % 4 ? PAL.e : PAL.d);
      const sx = shake > 0 ? Math.round((Math.random() - 0.5) * 3) : 0;

      // clicking one of your crew picks them (clicks reach the crew before the room behind them)
      for (const h of hands) {
        if (ko.has(h.c.id)) continue;
        const [cx, cy] = handAt(h);
        if (press(cx - 1 + sx, cy - 2, 7, 9)) { selCrew = selCrew === h.c.id ? -1 : h.c.id; sfx('ui'); }
      }

      for (const [s, isP] of [[player, true], [enemy, false]] as [Side, boolean][]) {
        const x0 = (isP ? lay.px : lay.ex) + (isP ? sx : 0), y0 = isP ? lay.py : lay.ey;
        const maxSh = isP ? Math.min(s.sys[SHIELDS].power, usable(s.sys[SHIELDS])) : usable(s.sys[SHIELDS]);
        const hullCol = s.hull < s.maxHull * 0.35 ? PAL.r : PAL.g;
        if (slim) {
          // one header line across the view, then the hull bar with the shield pips at its right end
          const hy = y0 - 19;
          text(s.name, 4, hy, isP ? PAL.a : PAL.P);
          if (isP) text(`DODGE ${Math.round(evade(player, true) * 100)}%`, 64, hy, PAL.s);
          text(`HULL ${Math.max(0, Math.ceil(s.hull))}`, W - 4, hy, PAL.s, 2);
          bar(4, hy + 9, W - 44, 5, s.hull / s.maxHull, hullCol);
          for (let i = 0; i < maxSh; i++) {
            const px = W - 10 - i * 8;
            outline(px, hy + 9, 6, 5, PAL.c);
            if (i < s.shields) rect(px + 1, hy + 10, 4, 3, PAL.a);
          }
        } else {
          text(s.name, isP ? ox + 6 : ox + 314, oy + 3, isP ? PAL.a : PAL.P, isP ? 0 : 2);
          bar(isP ? ox + 6 : ox + 188, oy + 11, 126, 5, s.hull / s.maxHull, hullCol);
          text(`HULL ${Math.max(0, Math.ceil(s.hull))}`, isP ? ox + 132 : ox + 188, oy + 3, PAL.s, isP ? 2 : 0);
          for (let i = 0; i < maxSh; i++) {
            const px = isP ? ox + 6 + i * 8 : ox + 308 - i * 8;
            outline(px, oy + 17, 6, 5, PAL.c);
            if (i < s.shields) rect(px + 1, oy + 18, 4, 3, PAL.a);
          }
        }
        // the hull, cut open: a pointed nose toward the enemy, engine nozzles at the back
        const edge = isP ? PAL.d : PAL.p, plate = isP ? PAL.s : '#7a3a7a', nose = isP ? x0 + shipW + 2 : x0 - 3, back = isP ? x0 - 6 : x0 + shipW + 2;
        rect(x0 - 3, y0 - 3, shipW + 6, shipH + 6, edge);
        rect(x0 - 2, y0 - 2, shipW + 4, shipH + 4, plate);
        for (let k = 0; k < 7; k++) rect(isP ? nose + k : nose - k, y0 + 2 + k * 3, 1, Math.max(2, shipH - 4 - k * 6), k === 6 ? edge : plate);
        for (const ny of [y0 + 4, y0 + shipH - 12]) { rect(back, ny, 4, 8, edge); if (!paused && !over) rect(isP ? back - 2 : back + 4, ny + 2, 2, 4, Math.floor(time * 12) % 2 ? PAL.o : PAL.y); }
        if (s.shields > 0) outline(x0 - (isP ? 8 : 12), y0 - 6, shipW + 20, shipH + 12, Math.floor(time * 6) % 2 ? PAL.a : PAL.c);
        for (let i = 0; i < 6; i++) {
          const [rx0, ry, rw, rh] = roomRect(isP, i), rx = rx0 + (isP ? sx : 0), sy = s.sys[i], fire = s.fire[i];
          const dead = usable(sy) <= 0;
          rect(rx, ry, rw, rh, dead ? '#4a2030' : PAL.k);
          outline(rx, ry, rw, rh, PAL.e);
          // doors to the rooms next door
          for (const n of NEXT[i]) if (n > i) {
            const [nx, ny] = roomRect(isP, n);
            if (ny === ry) rect(Math.max(rx0, nx) - 2 + (isP ? sx : 0), ry + rh - 11, 2, 9, PAL.d);
            else rect(rx + Math.floor(rw / 2) - 4, Math.max(ry, ny) - 2, 9, 2, PAL.d);
          }
          text(ROOMS[i], rx + 3, ry + 2, dead ? PAL.r : PAL.s);
          for (let k = 0; k < sy.level; k++) {
            const broken = k >= sy.level - sy.dmg;
            rect(rx + 3 + k * 5, ry + 10, 4, 3, broken ? PAL.r : i === HELM || i > ENGINES || k < sy.power ? PAL.l : PAL.e);
          }
          // someone is mending it: a thin bar fills as they work
          if (isP && sy.dmg > 0 && fire <= 0 && sy.rep > 0) bar(rx + 3, ry + 14, rw - 6, 1, sy.rep, PAL.y);
          if (sy.dmg > 0 && fire <= 0 && Math.floor(time * 5) % 2) text('!', rx + rw - 7, ry + 2, PAL.o);
          if (fire > 0) {
            // flames along the floor, taller as the fire grows
            rect(rx + 1, ry + rh - 2, rw - 2, 1, PAL.r);
            for (let k = 0; k < Math.floor((rw - 2) / 3); k++) {
              const tall = Math.round((2 + fire * (rh - 14)) * (0.45 + 0.55 * Math.abs(Math.sin(time * 9 + k * 1.7 + i))));
              rect(rx + 1 + k * 3, ry + rh - 2 - tall, 2, tall, (k + Math.floor(time * 8)) % 3 ? PAL.o : PAL.y);
              if (tall > 4) rect(rx + 1 + k * 3, ry + rh - 4, 2, 2, PAL.r);
            }
          }
          if (isP) {
            if (selCrew >= 0 && hover(rx, ry, rw, rh)) outline(rx, ry, rw, rh, PAL.y);
            if (press(rx, ry, rw, rh)) {
              const picked = hands.find((h) => h.c.id === selCrew), here = at(i);
              if (picked) { order(picked, i); selCrew = -1; } // send the chosen crew member here
              else if (here.length) selCrew = here[0].c.id; // or choose whoever is standing here
              sfx('ui');
            }
          } else {
            const aimed = player.wpns.some((w) => w.target === i);
            if (aimed) { outline(rx + 1, ry + 1, rw - 2, rh - 2, PAL.r); text('+', rx + rw - 7, ry + rh - 9, PAL.r); }
            if (hover(rx, ry, rw, rh)) outline(rx, ry, rw, rh, PAL.y);
            if (press(rx, ry, rw, rh)) {
              if (selWpn >= 0) player.wpns[selWpn].target = i;
              else for (const w of player.wpns) w.target = i;
              selWpn = -1;
              sfx('ui');
            }
          }
        }
      }
      // your crew: at their posts, walking through the doors, or out cold
      for (const h of hands) {
        const [cx, cy] = handAt(h), x = cx + sx, out = ko.has(h.c.id);
        if (out) { text('Z', x, cy - 1, PAL.d); continue; }
        draw(chip(h.c), x, cy - (h.path.length && Math.floor(time * 8) % 2 ? 1 : 0));
        rect(x, cy - 2, 5, 1, PAL.e); rect(x, cy - 2, Math.max(1, Math.round((h.c.hp / 100) * 5)), 1, h.c.hp < 35 ? PAL.r : PAL.l);
        if (selCrew === h.c.id) outline(x - 1, cy - 3, 7, 10, PAL.y);
      }
      for (const s of shots) {
        if (s.delay > 0) continue;
        const [ax, ay] = roomMid(s.fromP, WEAPONS), [bx, by] = roomMid(!s.fromP, s.room);
        const x = ax + (bx - ax) * s.t, y = ay + (by - ay) * s.t - Math.sin(s.t * Math.PI) * 10;
        rect(x - 2, y - 1, s.def.pierce ? 5 : 4, s.def.pierce ? 3 : 2, s.def.color);
        rect(x - 1, y, 2, 1, PAL.w);
      }
      for (const f of floats) text(f.msg, f.x, f.y, f.c, 1, true);

      // ---- control panels: power on the left and weapons on the right, or stacked in a narrow view
      const py = slim ? lay.py + shipH + 6 : oy + 94, cx = slim ? 2 : ox + 2, cw = slim ? W - 4 : 152;
      panel(cx, py, cw, slim ? 64 : 84);
      const freeP = cap() - used();
      text('REACTOR', cx + 6, py + 5, PAL.y);
      for (let i = 0; i < fullCap; i++) rect(cx + 54 + i * 6, py + 5, 5, 7, i >= cap() ? PAL.r : i < freeP ? PAL.l : PAL.e);
      [1, 2, 3].forEach((si, row) => {
        const sy = player.sys[si], ry = py + (slim ? 16 : 18) + row * 15;
        text(ROOMS[si], cx + 6, ry + 3, PAL.w);
        if (button(cx + 56, ry, 13, 13, '-', { off: sy.power <= 0 })) { sy.power--; sfx('ui'); }
        for (let k = 0; k < sy.level; k++) rect(cx + 72 + k * 7, ry + 3, 6, 7, k >= sy.level - sy.dmg ? PAL.r : k < sy.power ? PAL.l : PAL.e);
        if (button(cx + 72 + Math.max(4, sy.level) * 7 + 2, ry, 13, 13, '+', { off: freeP <= 0 || sy.power >= usable(sy) })) { sy.power++; sfx('ui'); }
      });
      const noHelm = !manned(HELM);
      if (!slim) {
        text(`DODGE ${Math.round(evade(player, true) * 100)}%`, ox + 8, py + 65, PAL.s);
        if (noHelm) text('NOBODY AT THE HELM!', ox + 8, py + 74, PAL.o);
      }

      const wx = slim ? 2 : ox + 156, wy = slim ? py + 66 : py, ww = slim ? W - 4 : 162, pitch = slim ? 15 : 16;
      panel(wx, wy, ww, slim ? 76 : 84);
      player.wpns.forEach((w, i) => {
        const ry = wy + (slim ? 3 : 4) + i * pitch, on = powered(player, i);
        if (button(wx + 4, ry, ww - 8, 14, '', { on: selWpn === i })) { selWpn = selWpn === i ? -1 : i; sfx('ui'); }
        text(w.def.name, wx + 8, ry + 4, on ? PAL.w : PAL.d);
        bar(wx + ww - 92, ry + 4, 38, 6, w.charge / w.def.cd, w.charge >= w.def.cd ? PAL.y : PAL.o);
        text(!on ? 'NO PWR' : w.target < 0 ? 'NO AIM' : ROOMS[w.target], wx + ww - 8, ry + 4, !on ? PAL.r : w.target < 0 ? PAL.y : PAL.l, 2);
      });
      const gy = wy + (slim ? 49 : 54), half = Math.floor((ww - 12) / 2);
      if (button(wx + 4, gy, half, 13, paused ? (touch.on ? 'GO!' : 'GO! [SPACE]') : 'PAUSE', { on: paused, def: true })) { paused = !paused; sfx('ui'); }
      if (button(wx + 8 + half, gy, half, 13, fleeing ? `FLEEING ${Math.floor((fleeT / 12) * 100)}%` : 'FLEE', { on: fleeing })) { fleeing = !fleeing; fleeT = 0; }
      // one line of advice: who is picked, then whatever most needs doing
      const picked = hands.find((h) => h.c.id === selCrew), onFire = player.fire.some((f) => f > 0), broken = player.sys.some((q) => q.dmg > 0);
      const hurt = hands.some((h) => !ko.has(h.c.id) && h.c.hp < 35 && h.room !== MEDBAY);
      const tip = picked ? `${picked.c.name.slice(0, 10)}: PICK A ROOM` : selWpn >= 0 ? 'NOW CLICK AN ENEMY ROOM'
        : onFire ? 'FIRE! SEND CREW THERE' : hurt ? 'HURT CREW: USE THE MEDBAY' : broken ? 'SEND CREW TO MEND DAMAGE'
        : noHelm ? 'NOBODY AT THE HELM!' : paused ? 'PAUSED. PRESS GO TO FIGHT' : 'CLICK CREW, THEN A ROOM';
      text(tip, wx + 6, gy + (slim ? 16 : 18), !picked && selWpn < 0 && (onFire || hurt || noHelm) ? PAL.o : PAL.y);

      if (over) {
        ui.enabled = live;
        rect(0, 0, W, H, 'rgba(12,13,24,0.7)');
        const title = over === 'won' ? 'VICTORY!' : over === 'fled' ? 'YOU GOT AWAY' : 'SHIP DISABLED';
        const msg = over === 'won' ? loot : over === 'fled' ? 'Engines howling, you leave them in your sparkly dust.' : 'Everything goes dark and beepy.';
        const rw = Math.min(240, W - 8), rx = Math.floor((W - rw) / 2);
        const lines = wrap(msg, rw - 16), ph = 40 + lines.length * 9, py0 = Math.floor((H - ph) / 2);
        panel(rx, py0, rw, ph, title);
        lines.forEach((line, i) => text(line, rx + 8, py0 + 18 + i * 9, PAL.w));
        if (button(Math.floor((W - 100) / 2), py0 + ph - 18, 100, 13, 'CONTINUE', { def: true }) || pressed('Enter')) {
          removeMode(self);
          if (over === 'lost') shipLost('Your ship lost the fight.');
          else { done(over === 'won'); save(); }
        }
      }
    },
  };
  return self;
}

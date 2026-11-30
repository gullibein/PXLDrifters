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
interface Side { name: string; hull: number; maxHull: number; sys: Sys[]; shields: number; shT: number; wpns: Wpn[] }
interface Shot { fromP: boolean; room: number; t: number; delay: number; def: WeaponDef }
interface Float { x: number; y: number; msg: string; c: string; t: number }

const ROOMS = ['HELM', 'SHIELDS', 'WEAPONS', 'ENGINES'];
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
  const pw = weaponsFor(st.ship.parts.weapon);
  const player: Side = {
    name: 'YOUR SHIP', hull: st.ship.hull, maxHull: maxHull(st), shields: 0, shT: 0,
    sys: [mkSys(1), mkSys(st.ship.parts.shield, 0), mkSys(pw.reduce((a, w) => a + w.power, 0), 0), mkSys(st.ship.parts.engine, 0)],
    wpns: pw.map((def) => ({ def, charge: 0, target: 2 })), // default aim: their guns
  };
  const ew = weaponsFor(tmpl.wl);
  const enemy: Side = {
    name: tmpl.name, hull: tmpl.hull, maxHull: tmpl.hull, shields: tmpl.shield, shT: 0,
    sys: [mkSys(1), mkSys(tmpl.shield), mkSys(ew.reduce((a, w) => a + w.power, 0)), mkSys(tmpl.engine)],
    wpns: ew.map((def) => ({ def: { ...def, cd: def.cd * 1.3 }, charge: ambush ? def.cd * 1.3 : Math.random() * 3, target: -1 })),
  };
  const cap = reactorCap(st);
  // sensible starting power: shields, then guns, then engines
  let free = cap;
  for (const i of [1, 2, 3]) { const n = Math.min(free, player.sys[i].level); player.sys[i].power = n; free -= n; }
  player.shields = player.sys[1].power;

  const crew: Crew[] = shipCrew(st);
  const ko = new Set<number>();
  let paused = true, selCrew = -1, selWpn = -1, fleeing = false, fleeT = 0, time = 0;
  let over: null | 'won' | 'lost' | 'fled' = null, loot = '';
  let shots: Shot[] = [], floats: Float[] = [], shake = 0;

  const used = () => player.sys[1].power + player.sys[2].power + player.sys[3].power;
  const at = (room: number) => crew.filter((c) => c.job === SHIP_JOBS[room] && !ko.has(c.id));
  const skillAt = (room: number, skill: 'pilot' | 'engineer' | 'gunner') => at(room).reduce((m, c) => Math.max(m, c.skills[skill]), 0);
  const evade = (s: Side, isP: boolean) => {
    if (usable(s.sys[0]) <= 0) return 0;
    if (!isP) return 0.05 + 0.05 * usable(s.sys[3]);
    return Math.min(0.6, (at(0).length ? 1 : 0.4) * (0.05 + 0.06 * player.sys[3].power + 0.03 * skillAt(0, 'pilot')));
  };
  const powered = (s: Side, i: number) => {
    let need = 0;
    for (let k = 0; k <= i; k++) need += s.wpns[k].def.power;
    return need <= Math.min(s.sys[2].power, usable(s.sys[2]));
  };

  // layout (recomputed each frame so resizing works)
  // wide: the two ships side by side. narrow (a phone held upright): enemy above, you below, controls under that.
  let ox = 0, oy = 0;
  const lay = { px: 0, py: 0, ex: 0, ey: 0, rh: 30 };
  const roomRect = (isP: boolean, i: number): [number, number, number, number] =>
    [(isP ? lay.px : lay.ex) + (i % 2) * 64, (isP ? lay.py : lay.ey) + Math.floor(i / 2) * (lay.rh + 2), 62, lay.rh];
  const roomMid = (isP: boolean, i: number) => { const [x, y, w, h] = roomRect(isP, i); return [x + w / 2, y + h / 2]; };
  const float = (isP: boolean, room: number, msg: string, c: string) => { const [x, y] = roomMid(isP, room); floats.push({ x, y: y - 4, msg, c, t: 1.2 }); };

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
    if (isP) {
      shake = 0.25;
      for (const c of at(s.room)) { c.hp -= 18; if (c.hp <= 0) { c.hp = 1; ko.add(c.id); float(true, s.room, c.name + ' IS OUT!', PAL.o); } }
    }
  }

  function finish(result: 'won' | 'lost' | 'fled') {
    over = result;
    st.ship.hull = Math.max(0, player.hull);
    for (const c of crew) if (ko.has(c.id)) c.hp = 20;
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
      // shields
      for (const [s, isP] of [[player, true], [enemy, false]] as [Side, boolean][]) {
        const max = isP ? Math.min(s.sys[1].power, usable(s.sys[1])) : usable(s.sys[1]);
        if (s.shields > max) s.shields = max;
        if (s.shields < max) {
          s.shT += dt * (isP ? 1 + 0.15 * skillAt(1, 'engineer') : 1); // 8s per layer: slower than a laser, so shields leak
          if (s.shT >= 8) { s.shT = 0; s.shields++; }
        }
      }
      // weapons
      const gun = 1 + 0.12 * skillAt(2, 'gunner');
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
        w.charge += dt;
        if (w.charge >= w.def.cd) {
          w.charge = 0;
          const pool = [0, 0, 2, 2, 2, 3, 3, ...(player.sys[1].level ? [1, 1, 1] : [])];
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
      // repairs: your crew fix the room they stand in, the enemy patches itself slowly
      player.sys.forEach((sy, i) => {
        if (sy.dmg > 0 && at(i).length) {
          sy.rep += dt * (0.16 + 0.07 * skillAt(i, 'engineer'));
          if (sy.rep >= 1) {
            sy.rep = 0; sy.dmg--;
            if (i > 0 && used() < cap) sy.power++; // repaired systems power back up by themselves
            float(true, i, 'FIXED', PAL.l); sfx('pick');
          }
        }
      });
      for (const sy of enemy.sys) if (sy.dmg > 0) { sy.rep += dt / 12; if (sy.rep >= 1) { sy.rep = 0; sy.dmg--; sy.power = usable(sy); } }
      if (fleeing) {
        fleeT += dt * (player.sys[3].power > 0 && usable(player.sys[0]) > 0 ? 0.5 + 0.5 * player.sys[3].power : 0);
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
        lay.rh = 24 + Math.max(0, Math.min(6, Math.floor((H - 296) / 4))); // rooms grow a little on a taller screen
        lay.ex = lay.px = Math.floor((W - 126) / 2);
        lay.ey = 21; lay.py = lay.ey + 2 * lay.rh + 2 + 26;
      } else { lay.rh = 30; lay.px = ox + 6; lay.ex = ox + 188; lay.py = lay.ey = oy + 28; }
      const shipH = 2 * lay.rh + 2;
      rect(0, 0, W, H, '#0c0d18');
      for (let i = 0; i < 60; i++) rect((i * 97 + Math.floor(time * (3 + (i % 3) * 4))) % W, (i * 53) % H, 1, 1, i % 4 ? PAL.e : PAL.d);
      const sx = shake > 0 ? Math.round((Math.random() - 0.5) * 3) : 0;

      for (const [s, isP] of [[player, true], [enemy, false]] as [Side, boolean][]) {
        const [x0, y0] = roomRect(isP, 0), bx = x0 + (isP ? sx : 0);
        const maxSh = isP ? Math.min(s.sys[1].power, usable(s.sys[1])) : usable(s.sys[1]);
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
        // hull silhouette
        rect(bx - 3, y0 - 3, 132, shipH + 6, isP ? PAL.d : PAL.p);
        rect(bx - 2, y0 - 2, 130, shipH + 4, isP ? PAL.s : '#7a3a7a');
        if (s.shields > 0) outline(bx - 5, y0 - 5, 136, shipH + 10, Math.floor(time * 6) % 2 ? PAL.a : PAL.c);
        for (let i = 0; i < 4; i++) {
          const [rx0, ry, rw, rh] = roomRect(isP, i), rx = rx0 + (isP ? sx : 0), sy = s.sys[i];
          const dead = usable(sy) <= 0 && sy.level > 0;
          rect(rx, ry, rw, rh, dead ? '#4a2030' : PAL.k);
          outline(rx, ry, rw, rh, PAL.e);
          text(ROOMS[i], rx + 3, ry + 3, dead ? PAL.r : PAL.s);
          for (let k = 0; k < sy.level; k++) {
            const broken = k >= sy.level - sy.dmg;
            rect(rx + 3 + k * 5, ry + 12, 4, 4, broken ? PAL.r : i === 0 || k < sy.power ? PAL.l : PAL.e);
          }
          if (sy.dmg > 0 && Math.floor(time * 5) % 2) text('!', rx + rw - 8, ry + 3, PAL.o);
          if (isP) {
            at(i).forEach((c, k) => {
              const cx = rx + 3 + k * 8, cy = ry + rh - 8;
              draw(chip(c), cx, cy);
              if (selCrew === c.id) outline(cx - 1, cy - 1, 7, 8, PAL.y);
              if (press(cx - 1, cy - 1, 7, 8)) { selCrew = selCrew === c.id ? -1 : c.id; sfx('ui'); }
            });
            crew.filter((c) => ko.has(c.id) && c.job === SHIP_JOBS[i]).forEach((_, k) => text('Z', rx + rw - 8 - k * 6, ry + rh - 9, PAL.d));
            if (selCrew >= 0 && hover(rx, ry, rw, rh)) outline(rx, ry, rw, rh, PAL.y);
            if (selCrew >= 0 && press(rx, ry, rw, rh)) { const c = crew.find((q) => q.id === selCrew); if (c) c.job = SHIP_JOBS[i]; selCrew = -1; sfx('ui'); }
          } else {
            const aimed = player.wpns.some((w) => w.target === i);
            if (aimed) { outline(rx + 1, ry + 1, rw - 2, rh - 2, PAL.r); text('+', rx + rw - 8, ry + rh - 9, PAL.r); }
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
      for (const s of shots) {
        if (s.delay > 0) continue;
        const [ax, ay] = roomMid(s.fromP, 2), [bx, by] = roomMid(!s.fromP, s.room);
        const x = ax + (bx - ax) * s.t, y = ay + (by - ay) * s.t - Math.sin(s.t * Math.PI) * 10;
        rect(x - 2, y - 1, s.def.pierce ? 5 : 4, s.def.pierce ? 3 : 2, s.def.color);
        rect(x - 1, y, 2, 1, PAL.w);
      }
      for (const f of floats) text(f.msg, f.x, f.y, f.c, 1, true);

      // ---- control panels: power on the left and weapons on the right, or stacked in a narrow view
      const py = slim ? lay.py + shipH + 6 : oy + 94, cx = slim ? 2 : ox + 2, cw = slim ? W - 4 : 152;
      panel(cx, py, cw, slim ? 64 : 84);
      const freeP = cap - used();
      text('REACTOR', cx + 6, py + 5, PAL.y);
      for (let i = 0; i < cap; i++) rect(cx + 54 + i * 6, py + 5, 5, 7, i < freeP ? PAL.l : PAL.e);
      [1, 2, 3].forEach((si, row) => {
        const sy = player.sys[si], ry = py + (slim ? 16 : 18) + row * 15;
        text(ROOMS[si], cx + 6, ry + 3, PAL.w);
        if (button(cx + 56, ry, 13, 13, '-', { off: sy.power <= 0 })) { sy.power--; sfx('ui'); }
        for (let k = 0; k < sy.level; k++) rect(cx + 72 + k * 7, ry + 3, 6, 7, k >= sy.level - sy.dmg ? PAL.r : k < sy.power ? PAL.l : PAL.e);
        if (button(cx + 72 + Math.max(4, sy.level) * 7 + 2, ry, 13, 13, '+', { off: freeP <= 0 || sy.power >= usable(sy) })) { sy.power++; sfx('ui'); }
      });
      const noHelm = !at(0).length;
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
      const tip = selCrew >= 0 ? 'CLICK ONE OF YOUR ROOMS' : selWpn >= 0 ? 'NOW CLICK AN ENEMY ROOM'
        : slim && noHelm ? 'NOBODY AT THE HELM!' : paused ? 'PAUSED. PRESS GO TO FIGHT' : 'CLICK CREW TO MOVE THEM';
      text(tip, wx + 6, gy + (slim ? 16 : 18), slim && noHelm && selCrew < 0 && selWpn < 0 ? PAL.o : PAL.y);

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

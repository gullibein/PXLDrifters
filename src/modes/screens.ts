// Overlay screens shared by all modes: event dialog, star map, ship/crew screen.
import { g, view, rect, text, wrap, panel, button, buttonWrap, bar, draw, outline, hot, hover, focused, press, ui, narrow, big, PAL, LH } from '../core/gfx';
import { pressed, input, setTouchBtns } from '../core/input';
import { sfx, audio, saveSettings } from '../core/audio';
import { game, Mode, removeMode, enterSystem, toast, save, push, progress } from '../game';
import { EvNode, jumpEvent } from '../events';
import { BASE_JUMP, JUMP_PER_ENGINE, STAR_TYPES, SystemDef } from '../gen';
import { PARTS, PART_IDS, RES, RES_IDS, SKILLS, SKILL_NAME, SKILL_SHORT, SKILL_DESC, SPECIES, MAX_PART, Skill, WEAPONS, AMMO_IDS, GADGETS } from '../data';
import { SHIP_JOBS, cargoCap, cargoUsed, maxFuel, maxHull, Crew, weaponBays, launcherCharge, shieldTime, ammoOf } from '../state';
import { portrait, shipFacing } from '../art';
import { resetSpace } from './space';

// ---------------------------------------------------------------- event dialog
export function dialog(start: EvNode): Mode {
  let node = start;
  const self: Mode = {
    overlay: true,
    update() {},
    draw() {
      setTouchBtns([]);
      const W = view.w, H = view.h, w = Math.min(300, W - 12), inner = w - 16;
      const lines = wrap(node.text, inner);
      // long choices wrap inside their buttons, so the panel works in a narrow view too
      const labels = node.choices.map((c, i) => wrap(`${i + 1}. ${c.label}`.toUpperCase(), inner - 8));
      const h = 22 + lines.length * LH + labels.reduce((n, l) => n + l.length * LH + 8, 0) + 4;
      const x = Math.floor((W - w) / 2), y = Math.max(2, Math.floor((H - h) / 2));
      rect(0, 0, W, H, 'rgba(12,13,24,0.6)');
      panel(x, y, w, h, node.title);
      // (the note a skill check leaves is picked out: green when it worked, orange when it did not)
      lines.forEach((l, i) => text(l, x + 8, y + 18 + i * LH, /CHECK PASSED!$/.test(l) ? PAL.l : /CHECK FAILED!$/.test(l) ? PAL.o : PAL.w));
      let by = y + 22 + lines.length * LH;
      ui.nav = true; // arrows pick a choice, Enter or Space takes it; number keys still work
      const first = node.choices.findIndex((c) => !c.off);
      const cancel = node.choices.length === 1 ? node.choices[0] : node.choices.find((c) => c.cancel && !c.off);
      node.choices.forEach((c, i) => {
        const key = (pressed('Digit' + (i + 1)) && !c.off) || (c === cancel && pressed('Escape'));
        const b = buttonWrap(x + 8, by, inner, `${i + 1}. ${c.label}`, { off: c.off, def: i === first });
        if (b.hit || key) {
          sfx('ui');
          const next = c.go();
          if (next) node = next;
          else removeMode(self);
        }
        by += b.h + 2;
      });
    },
  };
  return self;
}

// ---------------------------------------------------------------- star map
export const jumpRange = () => BASE_JUMP + JUMP_PER_ENGINE * game.st.ship.parts.engine;
export const jumpCost = (a: SystemDef, b: SystemDef) => Math.max(1, Math.round(Math.hypot(a.x - b.x, a.y - b.y) / 14));

export function galaxyMap(): Mode {
  let sel = -1;
  const self: Mode = {
    update() {
      if (pressed('KeyM', 'Escape')) removeMode(self);
    },
    draw() {
      setTouchBtns([]);
      const W = view.w, H = view.h, st = game.st, cur = game.galaxy[st.sys];
      rect(0, 0, W, H, '#0c0d18');
      // fit the whole galaxy into the space above the info panel
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const s of game.galaxy) { x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y); }
      const slim = narrow(), dry = st.ship.fuel < 1, ph = slim ? (dry ? 92 : 78) : 44; // info panel: taller when its buttons sit under the text
      const sc = Math.min((W - 30) / (x1 - x0), (H - ph - 40) / (y1 - y0));
      const cx = W / 2 - ((x0 + x1) / 2) * sc, cy = 18 + (H - ph - 24) / 2 - ((y0 + y1) / 2) * sc;
      const P = (s: SystemDef) => [Math.round(cx + s.x * sc), Math.round(cy + s.y * sc)];
      const range = jumpRange();
      // jump range ring
      const [ox, oy] = P(cur);
      g.fillStyle = PAL.t;
      for (let i = 0; i < 120; i++) { const a = (i / 120) * 6.2832; g.fillRect(Math.round(ox + Math.cos(a) * range * sc), Math.round(oy + Math.sin(a) * range * sc), 1, 1); }
      // each star can be clicked, or reached with the arrow keys: moving onto a star selects it,
      // and Enter on the selected star (or J) makes the jump
      ui.nav = true;
      let hotStar = -1, wantJump = pressed('KeyJ');
      for (const s of game.galaxy) {
        const [x, y] = P(s);
        if (input.kb && focused(x - 3, y - 3, 7, 7) && sel !== s.id && ui.kbNav) sel = s.id;
        if (press(x - 3, y - 3, 7, 7, s.id === st.sys)) {
          if (input.kb && sel === s.id) wantJump = true;
          sel = s.id;
          sfx('ui');
        }
        if (hot(x - 3, y - 3, 7, 7)) hotStar = s.id;
      }
      for (const s of game.galaxy) {
        const [x, y] = P(s);
        const seen = st.visited.includes(s.id), near = Math.hypot(s.x - cur.x, s.y - cur.y) <= range;
        g.globalAlpha = seen || near ? 1 : 0.45;
        rect(x - 1, y - 1, 3, 3, STAR_TYPES[s.star].color);
        if (seen) rect(x, y - 3, 1, 1, PAL.w);
        g.globalAlpha = 1;
        if (s.id === st.sys) outline(x - 4, y - 4, 9, 9, PAL.l);
        if (s.id === sel) outline(x - 3, y - 3, 7, 7, PAL.y);
        if (s.id === hotStar) text(s.name, x, y - 12, PAL.w, 1, true);
      }
      text('STAR MAP', 4, 3, PAL.y);
      text(`FUEL ${Math.floor(st.ship.fuel)}/${maxFuel(st)}` + (slim ? '' : `   SEED ${st.seed}`), W - 4, 3, PAL.s, 2);
      const py = H - ph - 2, tw = slim ? W - 16 : W - 128; // text runs the full width when the buttons are underneath
      panel(2, py, W - 4, ph);
      // buttons: down the right-hand side normally, in a row along the bottom in a narrow view
      const bw = slim ? Math.floor((W - 20) / 2) : 102;
      const closeAt: [number, number] = slim ? [8, H - 18] : [W - 110, py + 2], jumpAt: [number, number] = slim ? [12 + bw, H - 18] : [W - 110, py + 16];
      const dropAt: [number, number] = slim ? [8, H - 32] : [W - 110, py + 31];
      let jumpLabel = '', canJump = false;
      if (sel < 0) {
        text('YOU ARE IN ' + cur.name + '.', 8, py + 6, PAL.l);
        wrap('PICK A STAR INSIDE THE RING, THEN JUMP. BETTER ENGINES JUMP FURTHER.', tw).slice(0, slim ? 5 : 3).forEach((l, i) => text(l, 8, py + 16 + i * LH, PAL.w));
      } else {
        const s = game.galaxy[sel], dist = Math.hypot(s.x - cur.x, s.y - cur.y), cost = jumpCost(cur, s);
        const known = st.visited.includes(sel) || dist <= range;
        text(s.name + (st.visited.includes(sel) ? ' (VISITED)' : ''), 8, py + 6, PAL.y);
        const info = wrap(known ? `${STAR_TYPES[s.star].name}, ${s.hasStation ? 'HAS A STATION' : 'NO STATION'}` : 'TOO FAR TO SCAN', tw);
        info.forEach((l, i) => text(l, 8, py + 16 + i * LH, PAL.w));
        text(known ? (s.danger ? 'DANGER ' + '!'.repeat(s.danger) : 'SAFE SPACE') : '', 8, py + 16 + info.length * LH, s.danger ? PAL.o : PAL.l);
        canJump = sel !== st.sys && dist <= range && st.ship.fuel >= cost;
        jumpLabel = sel === st.sys ? 'YOU ARE HERE' : dist > range ? 'OUT OF RANGE' : st.ship.fuel < cost ? `NEED ${cost} FUEL` : `JUMP (${cost} FUEL)`;
        if (button(jumpAt[0], jumpAt[1], bw, slim ? 14 : 14, jumpLabel, { off: !canJump }) || (canJump && wantJump)) {
          st.ship.fuel -= cost;
          st.time += 90;
          st.stats.jumps++;
          enterSystem(sel);
          resetSpace();
          st.orbit = null;
          const a = Math.atan2(cur.y - s.y, cur.x - s.x); // arrive on the side you came from
          st.ship.x = Math.cos(a) * (game.sys.radius - 350); st.ship.y = Math.sin(a) * (game.sys.radius - 350);
          st.ship.vx = st.ship.vy = 0; st.ship.angle = a + Math.PI;
          sfx('jump');
          progress();
          removeMode(self);
          save();
          const ev = jumpEvent();
          if (ev) push(dialog(ev));
          return;
        }
      }
      if (button(closeAt[0], closeAt[1], bw, slim ? 14 : 12, slim ? 'CLOSE' : 'CLOSE (M)')) removeMode(self);
      // never leave the player stranded with an empty tank
      if (dry && button(dropAt[0], dropAt[1], slim ? W - 16 : bw, 12, 'FUEL DROP ~' + Math.min(40, Math.floor(st.credits)))) {
        st.credits -= Math.min(40, Math.floor(st.credits));
        st.ship.fuel = 3;
        sfx('good');
        toast('A FUEL DRONE TOPS YOU UP: +3 FUEL', PAL.l);
      }
    },
  };
  return self;
}

// ---------------------------------------------------------------- ship + crew screen
export function crewRow(c: Crew, x: number, y: number, w: number, skills: readonly Skill[] = SKILLS) {
  draw(portrait(c), x, y);
  text(c.name, x + 15, y, PAL.w);
  text(`${SPECIES[c.species]} L${c.level}`, x + 15, y + 8, PAL.s);
  let sx = x + 88;
  for (const s of skills) {
    if (sx + 28 > x + w) break;
    text(SKILL_SHORT[s] + c.skills[s], sx, y, c.skills[s] >= 3 ? PAL.l : c.skills[s] ? PAL.w : PAL.d);
    sx += 26;
  }
  bar(x + 88, y + 9, 40, 3, c.hp / 100, c.hp < 30 ? PAL.r : PAL.g);
}

/**
 * One crew member as a card: portrait, name, a line under it, then every skill by name with
 * level pips. The cantina and the ship's crew tab both use it, so they always look alike.
 * Gives back the skill that is pointed at (or touched), if one is: the screen says what it is good for.
 */
export function crewCard(c: { id: number; name: string; species: number; hue: number; skills: Record<Skill, number> }, sub: string, cx: number, ry: number, cw: number, ch: number): Skill | null {
  rect(cx, ry, cw, ch, '#20233a');
  outline(cx, ry, cw, ch, PAL.e);
  draw(portrait(c), cx + 4, ry + 4);
  text(c.name, cx + 20, ry + 4, PAL.w);
  text(sub, cx + 20, ry + 12, PAL.s);
  let at: Skill | null = null;
  SKILLS.forEach((sk, k) => {
    const sy = ry + 24 + k * 10, v = c.skills[sk];
    if (ui.enabled && hover(cx + 1, sy - 2, cw - 2, 10)) { at = sk; rect(cx + 2, sy - 1, cw - 4, 9, PAL.e); }
    text(SKILL_NAME[sk], cx + 4, sy, v >= 3 ? PAL.l : v ? PAL.w : PAL.d);
    const step = cw < 90 ? 4 : 5; // narrower pips on a narrow card, so the skill names still fit beside them
    for (let q = 0; q < 6; q++) rect(cx + cw - 4 - (6 - q) * step, sy + 1, step - 1, 5, q < v ? (v >= 3 ? PAL.l : PAL.y) : at === sk ? PAL.d : PAL.e);
  });
  return at;
}
/** How many crew cards fit side by side: three, or two on a very narrow screen. */
export const cardCols = (w: number) => (w >= 280 ? 3 : 2);

export function shipScreen(): Mode {
  let tab = 0, off = 0; // off = first crew member shown when there are more than fit
  const self: Mode = {
    overlay: true,
    update() {
      if (pressed('Tab', 'KeyC', 'Escape')) removeMode(self);
    },
    draw() {
      setTouchBtns([]);
      const W = view.w, H = view.h, st = game.st, slim = narrow();
      const w = Math.min(316, W - 4), h = slim ? H - 4 : Math.min(176, H - 4), x = Math.floor((W - w) / 2), y = Math.floor((H - h) / 2);
      rect(0, 0, W, H, 'rgba(12,13,24,0.6)');
      panel(x, y, w, h, 'SHIP CONTROL');
      ui.nav = true;
      // tabs sit in the title bar normally, on their own row in a narrow view
      const tabW = slim ? Math.floor((w - 18) / 4) : 0;
      // (shorter names where four have to fit across a phone)
      (slim ? ['WEAPON', 'CREW', 'SYSTEM', 'CARGO'] : ['WEAPONS', 'CREW', 'SYSTEMS', 'CARGO']).forEach((name, i) => {
        const hit = slim ? button(x + 6 + i * (tabW + 2), y + 15, tabW, 12, name, { on: tab === i }) : button(x + 82 + [0, 48, 82, 130][i], y + 2, [46, 32, 46, 34][i], 11, name, { on: tab === i });
        if (hit) { tab = i; sfx('ui'); }
      });
      if (button(x + w - 44, y + 2, 42, 11, 'CLOSE')) removeMode(self);
      const top = y + (slim ? 32 : 18), inner = w - 12;
      if (tab === 0) {
        // ---- the ship from above, how it is doing, which weapons are armed and what the missile cannon is loaded with
        const sh = st.ship, bays = weaponBays(st), bw = slim ? 52 : 60, pitch = 10;
        const pic = big(shipFacing(-Math.PI / 2));
        rect(x + 6, top, bw, bw, PAL.k); outline(x + 6, top, bw, bw, PAL.e);
        draw(pic, x + 6 + Math.floor((bw - pic.width) / 2), top + Math.floor((bw - pic.height) / 2));
        // the weapon bays, as lamps under the picture: lit for an armed weapon, dark for a bay with nothing in it
        const lampY = top + bw + 3;
        text('BAYS', x + 6, lampY, PAL.s);
        for (let i = 0; i < 4; i++) { const lx = x + 34 + i * 7; if (i < bays) rect(lx, lampY, 5, 7, i < st.armed.length ? PAL.l : PAL.e); else outline(lx, lampY, 5, 7, PAL.e); }
        const stats: [string, string, string][] = [
          ['HULL', `${Math.ceil(sh.hull)}/${maxHull(st)}`, sh.hull < maxHull(st) * 0.35 ? PAL.r : PAL.w],
          ['FUEL', `${Math.floor(sh.fuel)}/${maxFuel(st)}`, sh.fuel < 3 ? PAL.r : PAL.w],
          ['SHIELD', shieldTime(st).toFixed(1) + 'S', PAL.w],
          ['CHARGE', launcherCharge(st).toFixed(1) + 'S', PAL.w],
          ['CREDITS', '~' + Math.floor(st.credits), PAL.y],
        ];
        // (beside the picture in a narrow view, under it otherwise)
        const sx = slim ? x + 6 + bw + 6 : x + 6, sy = slim ? top + 1 : lampY + 12, sw = slim ? inner - bw - 6 : 88;
        stats.forEach(([k, v, c], i) => { text(k, sx, sy + i * LH, PAL.s); text(v, sx + Math.min(sw, 96), sy + i * LH, c, 2); });
        const cx = slim ? x + 6 : x + 6 + 100, cw = slim ? inner : inner - 100;
        let ry = slim ? lampY + 24 : top, tip = '';
        // the maneuver device in the slot (NEXT fits the next one aboard): under the stats, or on a line of its own
        {
          const gd = st.gadget ? GADGETS[st.gadget] : null, more = st.gadgets.length > 1;
          const next = () => { st.gadget = st.gadgets[(st.gadgets.indexOf(st.gadget!) + 1) % st.gadgets.length]; sfx('ui'); };
          const gy = slim ? lampY + 12 : sy + stats.length * LH + 4;
          text('MANEUVER', x + 6, gy, PAL.y);
          if (slim) {
            text(gd ? gd.name : 'NO DEVICE', x + 59, gy, gd ? PAL.w : PAL.d);
            if (button(x + 6 + inner - 30, gy - 1, 30, 9, 'NEXT', { off: !more })) next();
            if (hot(x + 6, gy - 1, inner, 10) && gd) tip = gd.desc + '. USE ITS BUTTON IN A FIGHT';
          } else {
            text(gd ? gd.name : 'NO DEVICE', x + 6, gy + 9, gd ? PAL.w : PAL.d);
            if (button(x + 6, gy + 19, 70, 9, 'NEXT DEVICE', { off: !more })) next();
            if (hot(x + 6, gy, 96, 29)) tip = gd ? gd.desc + '. TAP W TWICE (OR B) IN A FIGHT' : 'A MANEUVER DEVICE DOES SOMETHING SUDDEN IN A FIGHT. STATIONS SELL THEM UNDER ARMS';
          }
        }
        const head = (label: string) => { if (ry > top) rect(cx, ry - 2, cw, 1, PAL.d); text(label, cx, ry, PAL.y); ry += 9; };
        head(`WEAPONS ARMED ${st.armed.length}/${bays}`);
        for (const id of st.weapons) {
          const wp = WEAPONS[id], at = st.armed.indexOf(id), on = at >= 0, noBay = !on && st.armed.length >= bays, last = on && st.armed.length <= 1;
          // (an armed weapon shows the number key that picks it in a fight)
          text(on ? String(at + 1) : '-', cx, ry + 1, on ? PAL.l : PAL.d);
          text(wp.name, cx + 9, ry + 1, on ? PAL.w : PAL.s);
          if (button(cx + cw - 44, ry, 44, 9, on ? 'ARMED' : 'ARM', { on, off: noBay || last })) {
            if (on) st.armed.splice(at, 1); else st.armed.push(id);
            sfx('ui');
          }
          if (hot(cx, ry, cw, pitch - 1)) tip = noBay ? 'NO FREE BAY. DISARM ANOTHER WEAPON FIRST, OR ADD A GUN BAY AT A SHIPYARD' : last ? wp.desc + '. ONE WEAPON MUST STAY ARMED' : wp.desc;
          ry += pitch;
        }
        ry += 3;
        head('IN THE MISSILE CANNON');
        for (const id of AMMO_IDS) {
          const n = ammoOf(st, id), wp = WEAPONS[id], on = st.loaded === id;
          if (!n && !on) continue; // (kinds you have none of are left out)
          text(String(n), cx + 11, ry + 1, n ? PAL.l : PAL.r, 2);
          text(wp.name, cx + 15, ry + 1, on ? PAL.w : PAL.s);
          if (button(cx + cw - 44, ry, 44, 9, on ? 'LOADED' : 'LOAD', { on, off: !n && !on })) { st.loaded = id; sfx('ui'); }
          if (hot(cx, ry, cw, pitch - 1)) tip = wp.desc;
          ry += pitch;
        }
        if (!AMMO_IDS.some((id) => ammoOf(st, id) > 0)) tip ||= 'NO MISSILES LEFT! STATIONS SELL THEM UNDER ARMS';
        tip ||= 'THE MISSILE CANNON TAKES ' + launcherCharge(st).toFixed(1) + ' SECONDS TO CHARGE. A BETTER REACTOR MAKES IT FASTER';
        { const lines = wrap(tip, cw).slice(0, 3), ty = y + h - 3 - lines.length * LH; if (ry <= ty) lines.forEach((l, i) => text(l, cx, ty + i * LH, PAL.s)); }
      } else if (tab === 1) {
        const crew = st.crew, cols = cardCols(w), gap = 4, cw = Math.floor((inner - gap * (cols - 1)) / cols);
        const maxOff = Math.max(0, crew.length - cols);
        off = Math.max(0, Math.min(maxOff, off));
        let ry = top;
        const hint = wrap('POSTS HELP IN BATTLE. EXPLORER LANDS', slim || maxOff === 0 ? inner : inner - 84);
        hint.forEach((l, i) => text(l, x + 6, ry + i * LH, PAL.s));
        if (slim) ry += hint.length * LH;
        if (maxOff > 0) {
          text(`${off + 1}-${off + cols} OF ${crew.length}`, x + w - 38, ry + (slim ? 2 : 0), PAL.w, 2);
          // the arrow buttons step through the crew; so does pushing left/right past the last card
          if ((button(x + w - 34, ry - (slim ? 0 : 2), 13, 11, '<', { off: off <= 0 }) || ui.miss === 'left') && off > 0) { off--; sfx('ui'); }
          if ((button(x + w - 19, ry - (slim ? 0 : 2), 13, 11, '>', { off: off >= maxOff }) || ui.miss === 'right') && off < maxOff) { off++; sfx('ui'); }
          if (slim) ry += 13;
        }
        ry += slim ? 2 : 11;
        // (under the cards: what the skill that is pointed at is good for)
        const tipRows = slim ? 3 : 2, ch = Math.min(132, y + h - ry - 5 - tipRows * LH);
        let tip = '';
        crew.slice(off, off + cols).forEach((c, i) => {
          const cx = x + 6 + i * (cw + gap);
          const sk = crewCard(c, `${SPECIES[c.species]} L${c.level}`, cx, ry, cw, ch);
          if (sk) tip = SKILL_DESC[sk];
          text('HEALTH', cx + 4, ry + 88, PAL.s); bar(cx + 44, ry + 89, cw - 48, 5, c.hp / 100, c.hp < 30 ? PAL.r : PAL.g);
          text('XP', cx + 4, ry + 98, PAL.s); bar(cx + 44, ry + 99, cw - 48, 5, c.xp / (40 + c.level * 30), PAL.c);
          if (c.loc !== 'ship') text('AT A BASE', cx + cw / 2, ry + ch - 14, PAL.t, 1);
          else if (button(cx + 4, ry + ch - 17, cw - 8, 13, c.job ? c.job : 'NO STATION', { color: c.job ? PAL.y : PAL.s })) {
            c.job = SHIP_JOBS[SHIP_JOBS.indexOf(c.job) + 1] ?? '';
            sfx('ui');
          }
        });
        wrap(tip, inner).slice(0, tipRows).forEach((l, i) => text(l, x + 6, ry + ch + 2 + i * LH, PAL.s));
      } else if (tab === 2) {
        let ry = top, tip = '';
        const status = [`HULL ${Math.ceil(st.ship.hull)}/${maxHull(st)}`, `FUEL ${Math.floor(st.ship.fuel)}/${maxFuel(st)}`, `~${Math.floor(st.credits)}`];
        if (st.blueprints && !slim) status.push(`BLUEPRINTS ${st.blueprints}`); // (a wide panel has no room for a line of its own)
        for (const l of wrap(status.join('   '), inner)) { text(l, x + 6, ry, PAL.w); ry += LH + 1; }
        ry += 1;
        for (const p of PART_IDS) {
          const lvl = st.ship.parts[p];
          text(PARTS[p].name, x + 6, ry, PAL.y);
          for (let i = 0; i < MAX_PART; i++) rect(x + 66 + i * 6, ry, 5, 7, i < lvl ? PAL.l : PAL.e);
          // what the part does: beside it when there is room, otherwise below the list for whichever is pointed at
          if (!slim) text(PARTS[p].desc, x + 96, ry, PAL.s);
          else if (hot(x + 6, ry, inner, 9)) tip = PARTS[p].desc;
          ry += 9;
        }
        ry += 4;
        if (slim && tip) { text(tip, x + 6, ry, PAL.s); }
        if (slim) ry += 10;
        if (st.blueprints && slim) for (const l of wrap(`ANCIENT BLUEPRINTS: ${st.blueprints} (FREE UPGRADE AT A SHIPYARD)`, inner)) { text(l, x + 6, ry, PAL.P); ry += LH + 1; }
        const gas = Math.floor(st.cargo.gas ?? 0), oil = Math.floor(st.cargo.oil ?? 0), full = st.ship.fuel >= maxFuel(st);
        const bw = slim ? inner : 130; // side by side normally, stacked in a narrow view
        if (button(x + 6, ry, bw, 13, 'REFINE 1 GAS > 1 FUEL', { off: gas < 1 || full })) { st.cargo.gas = gas - 1; st.ship.fuel = Math.min(maxFuel(st), st.ship.fuel + 1); sfx('pick'); }
        if (slim) ry += 15;
        if (button(slim ? x + 6 : x + 140, ry, bw, 13, 'REFINE 1 OIL > 2 FUEL', { off: oil < 1 || full })) { st.cargo.oil = oil - 1; st.ship.fuel = Math.min(maxFuel(st), st.ship.fuel + 2); sfx('pick'); }
        ry += 17;
        const half = slim ? Math.floor((inner - 4) / 2) : 80;
        if (button(x + 6, ry, half, 13, audio.muted ? 'SOUND: OFF' : 'SOUND: ON')) { audio.muted = !audio.muted; saveSettings(); }
        if (button(x + 10 + half, ry, half, 13, 'SAVE GAME')) { save(); toast(game.storageOk ? 'GAME SAVED' : 'SAVED FOR THIS VISIT ONLY (NO BROWSER STORAGE)', PAL.l); }
      } else {
        let ry = top;
        text(`CARGO BAY ${cargoUsed(st)}/${cargoCap(st)}`, x + 6, ry, PAL.w);
        ry += 11;
        let col = 0;
        const colW = Math.floor(inner / 2);
        for (const r of RES_IDS) {
          const n = Math.floor(st.cargo[r] ?? 0);
          const cx = x + 6 + col * colW;
          rect(cx, ry + 1, 5, 5, RES[r].color);
          text(slim ? RES[r].short : RES[r].name, cx + 9, ry, n ? PAL.w : PAL.d);
          text(String(n), cx + Math.min(110, colW - 6), ry, n ? PAL.y : PAL.d, 2);
          if (hot(cx, ry, colW - 2, 8)) text('WORTH ABOUT ~' + RES[r].price, x + 6, y + h - 12, PAL.s);
          if (col === 1) ry += 10;
          col = 1 - col;
        }
      }
    },
  };
  return self;
}

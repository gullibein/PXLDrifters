// Landing approach: fly the ship over the planet's world map and pick where to set down. Then one of the
// crew takes the lander down from there (see the landing in planet.ts).
// The region you choose (forest, mountain peak, island, ice cap...) shapes the ground you get.
import { g, view, rect, text, wrap, panel, button, draw, outline, PAL, LH } from '../core/gfx';
import { down, pressed, setTouchBtns, touch, gest } from '../core/input';
import { sfx } from '../core/audio';
import { game, Mode, push, removeMode, toast } from '../game';
import { PlanetDef, MW, MH, Site, siteAt, siteDef, siteKey, siteFromKey, planetPos, cityAt } from '../gen';
import { RES, ResId } from '../data';
import { suitRange, postedExplorer, shipCrew, Crew } from '../state';
import { dialog } from './screens';
import { pauseButton } from './pause';
import { SKILL_SHORT } from '../data';
import { planetMapCanvas, MAP_CELL, shipFacing, flagSprite } from '../art';
import { planetMode } from './planet';
import { orbitBody } from './space';

export function descentMode(planet: PlanetDef): Mode {
  const st = game.st, C = MAP_CELL, WW = MW * C, WH = MH * C;
  const { big, mini } = planetMapCanvas(planet);
  // your places on this world: bases (sites with at least one building), and anywhere a backpack was left behind
  const bases = Object.keys(st.planets)
    .filter((k) => k.startsWith(planet.id + '@') && (st.planets[k].structs.length || st.planets[k].lost?.length))
    .map((k) => { const m = /@(\d+),(\d+)$/.exec(k)!; return { key: k, cx: +m[1], cy: +m[2], built: st.planets[k].structs.length > 0, lost: !!st.planets[k].lost?.length }; })
    .sort((a, b) => +b.built - +a.built);
  // start right over your first base (so E takes you straight back to it), or over the middle of the map
  const sh = { x: (bases[0]?.cx ?? MW / 2) * C + 3, y: (bases[0]?.cy ?? MH / 2) * C + 3, vx: 0, vy: 0, a: Math.PI / 2 };
  sh.y = Math.max(10, sh.y);
  let t = 0, cellKey = '', site: Site | null = null, base: (typeof bases)[number] | null = null;
  // the ship's scanner picks up the remains of an alien city from a few cells off: which way it lies, and what it is
  let scan: { dx: number; dy: number; kind: number } | null = null;
  const SCAN = 6;
  game.dbg.lander = sh;
  game.dbg.cityAt = (cx: number, cy: number) => cityAt(planet, cx, cy);
  game.dbg.siteAt = (cx: number, cy: number) => siteAt(planet, cx, cy);

  const backToOrbit = () => {
    if (!st.orbit) orbitBody('planet', game.sys.planets.indexOf(planet)); // (normally still in orbit from before)
    removeMode(self);
  };
  const land = () => {
    const def = base ? siteFromKey(planet, base.key, st.planets[base.key].legacy) : site ? siteDef(planet, site) : null;
    if (!def) { toast('CANNOT LAND ON OPEN ' + (planet.type === 'lava' ? 'LAVA' : 'SEA'), PAL.y, 3); sfx('bad'); return; }
    const go = (c: Crew) => {
      st.explorer = c.id;
      st.landX = undefined;
      st.landed = def.id;
      st.stats.landings++;
      sfx('jump');
      removeMode(self);
      push(planetMode(def, true)); // (true: the lander is let go high above the ground and has to be flown down)
    };
    // whoever is posted as EXPLORER goes; with nobody posted, ask who to send
    const aboard = shipCrew(st), posted = postedExplorer(st);
    if (posted || aboard.length <= 1) return go(posted ?? aboard[0] ?? st.crew[0]);
    push(dialog({
      title: 'WHO GOES DOWN?',
      text: 'Nobody is posted as EXPLORER. Who takes the lander down to explore and mine?',
      choices: [
        ...aboard.map((c) => ({ label: `${c.name} (${SKILL_SHORT.miner} ${c.skills.miner}, ${SKILL_SHORT.pilot} ${c.skills.pilot})`, go: () => { go(c); return null; } })),
        { label: 'Stay in orbit', cancel: true, go: () => null },
      ],
    }));
  };

  const self: Mode = {
    canPause: () => true,
    help: 'landing',
    update(dt) {
      t += dt;
      // same stick as in space, just slower and with air drag
      if (down('ArrowLeft', 'KeyA')) sh.a -= 3 * dt;
      if (down('ArrowRight', 'KeyD')) sh.a += 3 * dt;
      sh.a += gest.dx * view.scale * 0.012; // touch: swipe sideways to turn, hold two fingers to thrust
      if (down('ArrowUp', 'KeyW') || gest.n >= 2) { sh.vx += Math.cos(sh.a) * 150 * dt; sh.vy += Math.sin(sh.a) * 150 * dt; }
      const damp = Math.max(0, 1 - (down('ArrowDown', 'KeyS') ? 4 : 1.1) * dt);
      sh.vx *= damp; sh.vy *= damp;
      const sp = Math.hypot(sh.vx, sh.vy);
      if (sp > 90) { sh.vx *= 90 / sp; sh.vy *= 90 / sp; }
      sh.x = (sh.x + sh.vx * dt + WW) % WW; // the world wraps east-west
      sh.y = Math.max(4, Math.min(WH - 4, sh.y + sh.vy * dt));
      const cx = Math.floor(sh.x / C), cy = Math.floor(sh.y / C);
      if (cx + ',' + cy !== cellKey) {
        cellKey = cx + ',' + cy;
        site = siteAt(planet, cx, cy);
        scan = null;
        for (let dy = -SCAN, best = SCAN + 0.5; dy <= SCAN; dy++) for (let dx = -SCAN; dx <= SCAN; dx++) {
          const d = Math.hypot(dx, dy), kind = d < best ? cityAt(planet, cx + dx, cy + dy) : 0;
          if (kind) { best = d; scan = { dx, dy, kind }; }
        }
        base = bases.find((b) => Math.min(Math.abs(b.cx - cx), MW - Math.abs(b.cx - cx)) <= 2 && Math.abs(b.cy - cy) <= 2) ?? null;
      }
      if (pressed('KeyE', 'Enter')) land();
      if (pressed('KeyQ')) backToOrbit();
    },
    draw() {
      const W = view.w, H = view.h, narrow = W < 320, PH = narrow ? 52 : 40;
      rect(0, 0, W, H, '#0c0d18');
      const viewH = H - PH;
      const camX = Math.round(sh.x - W / 2);
      const camY = Math.round(WH <= viewH ? (WH - viewH) / 2 : Math.max(0, Math.min(WH - viewH, sh.y - viewH / 2)));
      g.save();
      g.beginPath(); g.rect(0, 0, W, viewH); g.clip();
      for (let ox = -(((camX % WW) + WW) % WW); ox < W; ox += WW) draw(big, ox, -camY);
      const sx = W / 2, sy = Math.round(sh.y - camY);
      for (const b of bases) {
        let bx = b.cx * C + 3 - camX;
        bx = ((bx % WW) + WW) % WW;
        if (bx > W) bx -= WW;
        if (b.built) draw(flagSprite(), bx - 2, b.cy * C - camY - 4);
        if (b.lost && Math.floor(t * 3) % 2) { const y = b.cy * C - camY + (b.built ? 6 : 2); rect(bx - 1, y - 1, 5, 5, PAL.k); rect(bx, y, 3, 3, PAL.o); rect(bx, y, 3, 1, PAL.y); }
      }
      // landing marker on the ground, lander floating above its shadow
      const ok = !!(site || base);
      const pulse = Math.floor(t * 4) % 2;
      outline(sx - 4 - pulse, sy - 4 - pulse, 9 + pulse * 2, 9 + pulse * 2, ok ? PAL.w : PAL.r);
      rect(sx - 1, sy, 3, 1, ok ? PAL.w : PAL.r); rect(sx, sy - 1, 1, 3, ok ? PAL.w : PAL.r);
      g.fillStyle = 'rgba(12,13,24,0.35)';
      g.fillRect(Math.round(sx) - 4, sy - 2, 9, 5);
      { const me = shipFacing(sh.a); draw(me, Math.round(sx - me.width / 2), Math.round(sy - 14 + Math.sin(t * 3) - me.height / 2)); }
      if (scan && (scan.dx || scan.dy) && Math.hypot(scan.dx, scan.dy) <= 2.5 && Math.floor(t * 4) % 2) {
        // close by: its place on the map shows
        const mx = Math.round(sx + (Math.floor(sh.x / C) + scan.dx) * C + C / 2 - sh.x), my = Math.round(sy + (Math.floor(sh.y / C) + scan.dy) * C + C / 2 - sh.y);
        rect(mx, my - 2, 1, 5, PAL.P); rect(mx - 2, my, 5, 1, PAL.P);
      }
      g.restore();

      const head = wrap('CHOOSE WHERE TO LAND ON ' + planet.name, W - 8);
      head.forEach((l, i) => text(l, 4, 3 + i * LH, PAL.w, 0, true));
      // overview in the corner
      const mx = W - mini.width - 4, my = 6 + head.length * LH;
      rect(mx - 1, my - 1, mini.width + 2, mini.height + 2, PAL.k);
      draw(mini, mx, my);
      if (Math.floor(t * 3) % 2) rect(mx + Math.floor(sh.x / C / 2) - 1, my + Math.floor(sh.y / C / 2) - 1, 3, 3, PAL.w);
      for (const b of bases) rect(mx + Math.floor(b.cx / 2), my + Math.floor(b.cy / 2), 1, 1, b.built ? PAL.o : PAL.y);
      const far = !!scan && (scan.dx !== 0 || scan.dy !== 0);
      if (far && scan) {
        const a = Math.atan2(scan.dy, scan.dx), way = ['EAST', 'SOUTH-EAST', 'SOUTH', 'SOUTH-WEST', 'WEST', 'NORTH-WEST', 'NORTH', 'NORTH-EAST'][((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
        text('SCANNER: OLD WALLS TO THE ' + way, W / 2, H - PH - 12, Math.floor(t * 2) % 2 ? PAL.P : PAL.w, 1, true);
      }
      if (t < 12 && touch.on) ['SWIPE SIDEWAYS TO TURN', 'HOLD TWO FINGERS TO THRUST'].forEach((l, i) => text(l, W / 2, H - PH - (far ? 36 : 24) + i * (LH + 1), PAL.w, 1, true));

      panel(0, H - PH, W, PH);
      const label = base ? (base.built ? 'YOUR BASE' : 'YOUR LOST BACKPACK') : site ? site.label : planet.type === 'lava' ? 'LAVA SEA' : 'OPEN SEA';
      text(label, 6, H - PH + 5, base ? PAL.o : site ? PAL.y : PAL.r);
      if (site && !base) {
        // local temperature, coloured by whether your suit can take it
        const tC = siteDef(planet, site).tempC, [lo, hi] = suitRange(st);
        text(`${tC}C`, W - 6, H - PH + 5, tC > hi ? PAL.r : tC < lo ? PAL.a : PAL.l, 2);
      }
      let info = 'NOWHERE TO SET DOWN HERE';
      if (base) info = !base.built ? 'YOU LEFT A BACKPACK DOWN HERE' : base.lost ? 'YOUR BUILDINGS AND A LOST BACKPACK ARE HERE' : 'LAND NEXT TO YOUR BUILDINGS';
      else if (site) {
        const good = (Object.keys(site.mult) as ResId[]).filter((k) => site!.mult[k]! > 1.15 && (planet.rich[k] ?? 0) > 0.05).concat(Object.keys(site.add) as ResId[]);
        info = good.length ? 'MORE ' + good.slice(0, 3).map((k) => RES[k].short).join(', ') : 'ORDINARY GROUND';
        if (site.sea) info += '. BY THE ' + (planet.type === 'lava' ? 'LAVA' : 'SEA');
        if (site.vents) info += '. ACTIVE VOLCANO';
        if (site.city) info = 'THE REMAINS OF AN ALIEN CITY ARE HERE'; // (standing on the surface, or down under the ground)
      }
      wrap(info, W - 12).slice(0, narrow ? 2 : 1).forEach((l, i) => text(l, 6, H - PH + 15 + i * LH, site?.city && !base ? PAL.P : PAL.s));
      if (button(W - 152, H - 17, 72, 13, touch.on ? 'LAND' : 'LAND [E]', { off: !ok })) land();
      if (button(W - 76, H - 17, 72, 13, touch.on ? 'ORBIT' : 'ORBIT [Q]')) backToOrbit();
      pauseButton(4, H - 15);
      setTouchBtns([]);
    },
  };
  return self;
}

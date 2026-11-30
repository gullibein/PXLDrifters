// Mode C: side-view planet surface. Walk, jetpack, dig for minerals, meet the locals,
// and build + run a colony. The cross-section shows the base above and the tunnels below.
import { g, ui as gui, view, rect, wrap, text, textW, panel, button, bar, draw, outline, hover, clicked, PAL } from '../core/gfx';
import { down, pressed, setTouchBtns, touch, gest } from '../core/input';
import { sfx } from '../core/audio';
import { RNG, hash2 } from '../core/rng';
import { game, Mode, push, removeMode, toast, save, progress } from '../game';
import { PlanetDef, genTerrain, planetPos, tempAt, STORM_TEMP, T, TW, TH, TILE, TILE_INFO, SEA_ROW, isSolid } from '../gen';
import { Bag, RES, RES_IDS, ResId, STRUCTS, STRUCT_IDS, StructId, OBJECTIVES } from '../data';
import { addCargo, bagText, bagTotal, bestSkill, cargoCap, cargoUsed, o2Cap, packCap, planetSave, suitRange, jetBurn, Struct } from '../state';
import { colonyCatchUp, colonyInfo, colonyStep, colonists } from '../colony';
import { astronaut, BIOMES, AIRLESS, hills, landedShip, structSprite, tileSet, chip, treeSprite } from '../art';
import { dialog, crewRow } from './screens';
import { relicEvent } from '../events';
import { placeShipNear } from './space';
import { makeWildlife } from './wildlife';
import { ALIENS } from '../aliens';

const PW = 6, PH = 8;
/** How far out of line (pixels) the astronaut can be and still be eased into a tunnel or round a corner, and how fast. */
const SLIP = 6, SLIP_SPEED = 90;
/** Touch: how far (screen points of finger travel) a swipe must go to count, and how far its start point lets the finger get ahead. */
const SWIPE_MIN_PT = 9, SWIPE_REACH_PT = 28;
interface Part { x: number; y: number; vx: number; vy: number; t: number; c: string }
interface Wx { x: number; y: number; vx: number; vy: number; s: number; ph: number }
/** How each kind of storm looks: particle count, wind (px/s), fall speed, side-to-side sway, shape, colours, and the haze it throws over the sky. */
const WEATHER: Record<string, { n: number; vx: [number, number]; vy: [number, number]; sway: number; shape: 'flake' | 'drop' | 'grain' | 'meteor'; col: string[]; haze: string }> = {
  BLIZZARD: { n: 200, vx: [-150, -40], vy: [35, 120], sway: 26, shape: 'flake', col: ['#f4f4f4', '#f4f4f4', '#c6e6f2', '#94b0c2'], haze: 'rgba(198,230,242,0.26)' },
  RAIN: { n: 110, vx: [-30, -8], vy: [190, 290], sway: 0, shape: 'drop', col: ['#f4f4f4', '#94b0c2', '#73eff7'], haze: 'rgba(86,108,134,0.22)' },
  THUNDER: { n: 150, vx: [-60, -20], vy: [220, 320], sway: 0, shape: 'drop', col: ['#f4f4f4', '#94b0c2'], haze: 'rgba(41,54,111,0.4)' },
  'ACID RAIN': { n: 110, vx: [-25, -5], vy: [170, 260], sway: 0, shape: 'drop', col: ['#a7f070', '#f4f4f4'], haze: 'rgba(56,183,100,0.2)' },
  SANDSTORM: { n: 220, vx: [150, 320], vy: [-12, 34], sway: 14, shape: 'grain', col: ['#fff1c8', '#f4d9a0', '#8b5a3c'], haze: 'rgba(194,139,90,0.42)' },
  ASHFALL: { n: 120, vx: [-14, 14], vy: [16, 46], sway: 16, shape: 'flake', col: ['#94b0c2', '#f4f4f4', '#566c86'], haze: 'rgba(51,60,87,0.35)' },
  METEORS: { n: 5, vx: [-230, -140], vy: [250, 360], sway: 0, shape: 'meteor', col: ['#ef7d57'], haze: 'rgba(0,0,0,0)' },
};

export function planetMode(def: PlanetDef): Mode {
  const st = game.st, ps = planetSave(st, def.id);
  const { tiles, surface, vents } = genTerrain(def);
  for (const k in ps.tiles) tiles[+k] = ps.tiles[k]; // layer the player's changes over the generated world
  colonyCatchUp(st, def, ps);
  const tset = tileSet(def.type), biome = BIOMES[def.type as keyof typeof BIOMES];
  const breathable = def.atmo === 'breathable';
  const waterCol = def.type === 'toxic' ? '#5aa83c' : def.type === 'ice' ? '#41a6f6' : '#3b5dc9';
  const shipTx = TW / 2, shipGY = surface[shipTx];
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
  const pl = { x: shipTx * 8 + 16, y: shipGY * 8 - PH, vx: 0, vy: 0, face: 1, ground: false, hp: 100, o2: o2Cap(st), jet: 100, walk: 0, hurt: 0, zapCd: 0 };
  let pack: Bag = {};
  let digKey = -1, digT = 0, digNeed = 1;
  let packFullShown = false;
  let zapsFired = 0;
  let groundT = 0; // how long she has had her feet on the ground
  let wantUse = false; // the on-screen prompt button was pressed
  const camSeen = { x: 0, y: 0 }; // where the camera was when last drawn (to read finger positions) // the "backpack full" notice shows once each time it fills up
  let ui: 'none' | 'build' | 'colony' = 'none', buildSel = 0;
  let banner = 6, stormOn = false, stormT = 40 + Math.random() * 40, saveT = 0, time = 0;
  let parts: Part[] = [], zaps: { x: number; y: number; vx: number; t: number }[] = [];
  // temperature the astronaut feels right now, and how much of it comes from lava close by
  let temp = def.tempC, lavaHeat = 0, heatScanT = 0;
  // volcano state: time until the next eruption, how long the current one has left
  let eruptT = 20 + Math.random() * 30, erupting = 0, rumbled = false, ventX = vents[0] ?? 0, bombT = 0;
  let bombs: { x: number; y: number; vx: number; vy: number }[] = [], smoke: Part[] = [];
  const wx: Wx[] = [], wxCam = { x: 0, y: 0 };
  let wxRamp = 0, wxTime = 0, flash = 0;
  game.dbg.astro = () => ({ jet: pl.jet, temp, hp: pl.hp, erupting, bombs: bombs.length, vents, x: pl.x, y: pl.y });
  game.dbg.erupt = () => { eruptT = 4.5; };
  game.dbg.zapCount = () => zapsFired;
  game.dbg.storm = () => { stormOn = true; stormT = 30; };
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
  const nearShip = () => Math.abs(pl.x + 3 - (shipTx * 8 + 4)) < 20 && Math.abs(pl.y + PH - shipGY * 8) < 22;
  const inStruct = (types: StructId[]) => ps.structs.find((s) => types.includes(s.type) && pl.x + PW > s.x * 8 && pl.x < s.x * 8 + 24 && pl.y + PH > (s.y - 1) * 8 && pl.y < (s.y + 1) * 8);
  const protectedTile = (tx: number, ty: number) =>
    (ty === shipGY && Math.abs(tx - shipTx) <= 1) || ps.structs.some((s) => ty === s.y + 1 && tx >= s.x && tx <= s.x + 2);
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
    def, surface, shipTx, grav, tileAt, setTile, pl, say, puff,
    safe: () => nearShip() || !!inStruct(['habitat']),
    noDig: (tx, ty) => protectedTile(tx, ty) || Math.abs(tx - shipTx) < 8 || ps.structs.some((s) => tx >= s.x - 1 && tx <= s.x + 3 && ty >= s.y - 2 && ty <= s.y + 2),
  });
  const crits = wild.crits;
  game.dbg.wild = wild;
  game.dbg.tileAt = tileAt;
  game.dbg.setTile = setTile;
  game.dbg.zap = (x: number, y: number) => { zaps.push({ x, y, vx: 0, t: 0.1 }); };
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

  function launch() {
    deposit();
    ps.lastT = st.time;
    st.landed = null;
    const p = planetPos(def, st.time);
    placeShipNear(p.x, p.y, def.radius + 34);
    sfx('jump');
    removeMode(self);
    save();
  }

  function rescue() {
    pack = {};
    pl.x = shipTx * 8 + 16; pl.y = shipGY * 8 - PH; pl.vx = pl.vy = 0; pl.hp = 100; pl.o2 = o2Cap(st); pl.jet = 100;
    st.credits = Math.max(0, st.credits - 20);
    sfx('bad');
    toast('RESCUED! BACKPACK LOST. -20 CREDITS', PAL.o);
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
        if (t === T.BEDROCK || t === T.LAVA || t === T.WATER || t === T.RUIN || t === T.RELIC || protectedTile(gx + dx, gy - dy)) return false;
      }
      if (tileAt(gx + dx, gy + 1) === T.LAVA) return false;
    }
    if (ps.structs.some((s) => Math.abs(s.x - gx) < 3 && Math.abs(s.y - gy) < 2)) return false;
    if (Math.abs(gy - (shipGY - 1)) < 4 && gx + 2 >= shipTx - 2 && gx <= shipTx + 2) return false;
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
    digNeed = info.hard / (1 + 0.6 * (st.ship.parts.drill - 1)) / (1 + 0.1 * bestSkill(st, 'miner'));
    digT += dt;
    if (Math.random() < 0.3) puff(tx * 8 + 4, ty * 8 + 4, 1, biome.rock[2], 40);
    if (Math.floor(digT * 9) !== Math.floor((digT - dt) * 9)) sfx('dig');
    if (digT < digNeed) return true;
    digKey = -1;
    if (info.yields && !toPack(info.yields)) return true; // leave the ore in the wall until there is room
    setTile(tx, ty, T.AIR);
    if (tileAt(tx, ty - 1) === T.PLANT) setTile(tx, ty - 1, T.AIR);
    st.stats.dug++;
    progress();
    if (t === T.RELIC) push(dialog(relicEvent(() => { pack.relic = Math.max(0, (pack.relic ?? 0) - 1); })));
    return true;
  }

  const self: Mode = {
    update(dt) {
      st.time += dt; time += dt;
      banner -= dt; pl.hurt -= dt; pl.zapCd -= dt;
      colonyStep(st, def, ps, dt, stormOn);
      ps.lastT = st.time;
      if ((saveT += dt) > 20) { saveT = 0; save(); }
      if (pressed('KeyB')) ui = ui === 'build' ? 'none' : 'build';
      if (pressed('KeyC', 'Tab')) ui = ui === 'colony' ? 'none' : 'colony';
      if (pressed('Escape')) ui = 'none';
      if (ui === 'build') STRUCT_IDS.forEach((s, i) => { if (pressed('Digit' + (i + 1))) build(s); });

      // ---- weather
      if (def.storm > 0) {
        stormT -= dt;
        if (stormT <= 0) { stormOn = !stormOn; stormT = stormOn ? 14 + Math.random() * 10 : 45 + Math.random() * 45; if (stormOn) toast(def.weather + '! GET UNDERGROUND OR INDOORS', PAL.o); }
      }

      // ---- movement
      let L = down('ArrowLeft', 'KeyA'), R = down('ArrowRight', 'KeyD'), U = down('ArrowUp', 'KeyW'), D = down('ArrowDown', 'KeyS');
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
        if (sy < -SWIPE_MIN && ay >= ax * 0.6) U = true;
        if (sy > SWIPE_MIN && ay > ax) D = true; // drilling down wants a clearly downward swipe
      }
      const locked = ui === 'colony';
      if (packN() < packCap(st)) packFullShown = false;
      const swim = tileAt(Math.floor((pl.x + 3) / 8), Math.floor((pl.y + 4) / 8)) === T.WATER; // water slows and floats you
      pl.vx = locked ? 0 : ((R ? 1 : 0) - (L ? 1 : 0)) * (swim ? 36 : 58);
      if (pl.vx) pl.face = Math.sign(pl.vx);
      // the jetpack runs on its own small tank: it recharges slowly while you stand, fast at the ship or a habitat
      const jet = U && !locked && (swim || pl.jet > 0);
      if (U && !locked && !jet) toast('JETPACK EMPTY - STAND ON THE GROUND TO RECHARGE', PAL.y, 12);
      if (jet) {
        if (!swim) pl.jet = Math.max(0, pl.jet - jetBurn(st) * dt);
        pl.vy -= (swim ? grav * 0.3 + 120 : grav + 150 / Math.sqrt(def.gravity)) * dt;
        if (Math.random() < 0.6) parts.push({ x: pl.x + 3, y: pl.y + PH, vx: (Math.random() - 0.5) * 16, vy: 40, t: 0.25, c: Math.random() < 0.5 ? PAL.y : PAL.o });
      }
      pl.vy = swim ? Math.max(-50, Math.min(40, pl.vy + grav * 0.3 * dt)) : Math.max(-85 / Math.sqrt(def.gravity), Math.min(270, pl.vy + grav * dt));
      // The astronaut is exactly as tall as a tunnel and nearly as wide, so without help she
      // would have to line up to the pixel. Instead she is eased round corners: `slip` is how
      // far off she may be and still be slid into an opening.
      const nearest = (opts: number[], from: number) => opts.sort((p, q) => Math.abs(p - from) - Math.abs(q - from))[0];
      const ease = (to: number, from: number) => Math.max(-SLIP_SPEED * dt, Math.min(SLIP_SPEED * dt, to - from));
      let wall = 0;
      let nx = pl.x + pl.vx * dt;
      if (boxHits(nx, pl.y)) {
        // flying past the mouth of a side tunnel: ease up or down into line with it and go in
        const r0 = Math.floor(pl.y / 8);
        // (only upward when she is actually flying up: someone dropping into a hole must not be lifted back onto its lip)
        const fit = pl.ground ? undefined : nearest([r0 * 8, (r0 + 1) * 8].filter((y) => Math.abs(y - pl.y) <= SLIP && (y >= pl.y || pl.vy < 0) && !boxHits(nx, y) && !boxHits(pl.x, y)), pl.y);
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
      if ((pressed('Space', 'KeyX') || twoFingers) && pl.zapCd <= 0 && !locked) {
        pl.zapCd = 0.35;
        zapsFired++;
        zaps.push({ x: pl.x + 3 + pl.face * 4, y: pl.y + 3, vx: pl.face * 170, t: 0.32 });
        sfx('zap');
      }
      for (const z of zaps) {
        z.x += z.vx * dt; z.t -= dt;
        if (solidPx(z.x, z.y)) z.t = 0;
        for (const c of crits) if (c.hp > 0 && Math.abs(c.x + c.w / 2 - z.x) < c.w / 2 + 2 && Math.abs(c.y + c.h / 2 - z.y) < c.h / 2 + 2) {
          z.t = 0; c.hp--; c.stun = 0.6;
          puff(c.x + c.w / 2, c.y + c.h / 2, 6, c.lf.c1);
          sfx('hit');
          if (c.hp <= 0) { toPack(c.loot ?? 'bio'); if (c.lf.temper === 'peaceful') say('...OH NO', PAL.s); } // ore eaters give back their last meal
        }
      }
      zaps = zaps.filter((z) => z.t > 0);

      wild.update(dt);

      // ---- interactions
      const here = tileAt(cx, cy), habitat = inStruct(['habitat']);
      const pet = petTarget();
      if (nearShip() || inStruct(['habitat', 'depot'])) deposit();
      const use = pressed('KeyE', 'Enter') || wantUse;
      wantUse = false;
      if (use && ui === 'none') {
        if (nearShip()) return launch();
        if (pet) {
          floats.push({ x: pet.x + pet.w / 2, y: pet.y - 6, msg: '{', c: PAL.P, t: 1 });
          sfx('pick');
          if (pet.gift) { pet.gift = false; if (toPack('bio')) toast('THE ' + pet.lf.name + ' GIVES YOU A SLIMY GIFT', PAL.l); }
        } else if (here === T.PLANT) {
          if (toPack(def.type === 'garden' ? 'food' : 'bio')) setTile(cx, cy, T.AIR);
        } else if (here === T.WATER && def.type !== 'toxic') toPack('water');
      }

      // ---- survival
      const safe = nearShip() || !!habitat;
      if (!breathable) {
        if (nearShip()) pl.o2 = Math.min(o2Cap(st), pl.o2 + 45 * dt);
        else if (habitat && ps.air > 1) { const n = Math.min(o2Cap(st) - pl.o2, 40 * dt); pl.o2 += n; ps.air -= n * 0.15; }
        else pl.o2 -= dt * (jet ? 1.8 : 1);
        if (pl.o2 <= 0) { pl.o2 = 0; pl.hp -= 12 * dt; toast('OUT OF OXYGEN!', PAL.r, 5); }
      }
      if (here === T.LAVA || tileAt(cx, Math.floor((pl.y + PH - 1) / 8)) === T.LAVA) { pl.hp -= 45 * dt; pl.hurt = 0.2; }
      if (here === T.WATER && def.type === 'toxic') { pl.hp -= 7 * dt; toast('THE SLUDGE BURNS! GET OUT', PAL.o, 8); }
      const exposed = pl.y + PH <= surface[cx] * 8 + 2;
      if (stormOn && exposed && !safe) pl.hp -= 5 * def.storm * dt;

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
      if (erupting > 0 && exposed && Math.abs(cx - ventX) < 30) target += 35;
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
      if (!jet) pl.jet = Math.min(100, pl.jet + (safe ? 60 : pl.ground ? 5 : 0) * dt);
      if (pl.hp <= 0) rescue();

      for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 120 * dt; p.t -= dt; }
      parts = parts.filter((p) => p.t > 0);
      for (const f of floats) { f.t -= dt; f.y -= 10 * dt; }
      for (let i = floats.length - 1; i >= 0; i--) if (floats[i].t <= 0) floats.splice(i, 1);
    },

    draw() {
      const W = view.w, H = view.h;
      const quake = erupting > 0 ? 1.5 : rumbled ? 0.6 : 0; // the screen shakes with the volcano
      const camX = Math.round(Math.max(0, Math.min(TW * 8 - W, pl.x + 3 - W / 2)) + (Math.random() - 0.5) * quake);
      const camY = Math.round(Math.max(-70, Math.min(TH * 8 - H, pl.y + 4 - H * 0.5)) + (Math.random() - 0.5) * quake);
      // sky: worlds without air get black space; the far hills are drawn in their own colour with a lit ridge
      const sky = def.atmo === 'none' ? AIRLESS.sky : biome.sky, far = def.atmo === 'none' ? AIRLESS.far : biome.far;
      rect(0, 0, W, H, sky[0]);
      const hz = shipGY * 8 - camY;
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
      // storm haze dims the sky and the far hills (the ground is drawn over it afterwards)
      if (wxRamp > 0 && WEATHER[def.weather]) { g.globalAlpha = wxRamp; rect(0, 0, W, H, WEATHER[def.weather].haze); g.globalAlpha = 1; }

      // tiles
      const tx0 = Math.floor(camX / 8), ty0 = Math.max(0, Math.floor(camY / 8));
      if (def.site?.trees)
        for (let tx = Math.max(1, tx0 - 1); tx <= Math.min(TW - 2, tx0 + Math.ceil(W / 8) + 1); tx++) {
          // forest backdrop: a tree stands wherever its patch of soil is still there
          if (hash2(def.seed + 31, tx, 0) > 0.42 || Math.abs(tx - shipTx) < 5 || tiles[surface[tx] * TW + tx] !== T.SOIL || isSolid(tileAt(tx, surface[tx] - 1))) continue;
          const tr = treeSprite(def.type, hash2(def.seed + 37, tx, 0) < 0.5 ? 0 : 1);
          draw(tr, tx * 8 - 5 - camX, surface[tx] * 8 - tr.height - camY);
        }
      for (let ty = ty0; ty <= Math.min(TH - 1, ty0 + Math.ceil(H / 8) + 1); ty++)
        for (let tx = tx0; tx <= Math.min(TW - 1, tx0 + Math.ceil(W / 8)); tx++) {
          const t = tiles[ty * TW + tx], sx = tx * 8 - camX, sy = ty * 8 - camY;
          if (t === T.AIR || t === T.PLANT) {
            // holes above the ground line open onto the backdrop; from there down they are dark rock
            if (ty >= surface[tx] && ty >= darkRow[tx]) { rect(sx, sy, 8, 8, biome.back); if (hash2(def.seed, tx, ty) > 0.86) rect(sx + 2, sy + 3, 2, 1, biome.hard[0]); }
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

      // buildings, ship
      const info = colonyInfo(st, def, ps, stormOn);
      for (const s of ps.structs) {
        const sx = s.x * 8 - camX, sy = (s.y - 1) * 8 - camY;
        draw(structSprite(s.type), sx, sy);
        const worker = st.crew.find((c) => c.loc === def.id && c.job === String(s.id));
        if (worker) draw(chip(worker), sx + 9, sy + 10 + (Math.floor(time * 2 + s.id) % 2));
        if (STRUCTS[s.type].power < 0 && info.ratio < 1 && Math.floor(time * 2) % 2) text('|', sx + 10, sy - 8, PAL.r);
      }
      draw(landedShip(), shipTx * 8 + 4 - 10 - camX, shipGY * 8 - 28 - camY);
      if (ui === 'build') {
        const { gx, gy } = ghost();
        outline(gx * 8 - camX, (gy - 1) * 8 - camY, 24, 16, canPlace(gx, gy) ? PAL.l : PAL.r);
      }
      // creatures, player
      wild.draw(camX, camY, time);
      if (pl.hurt <= 0 || Math.floor(time * 14) % 2) draw(astronaut(pl.ground && pl.vx ? 1 + (Math.floor(pl.walk) % 2) : 0, pl.face < 0), pl.x - camX - (pl.face < 0 ? 1 : 0), pl.y - camY);
      for (const z of zaps) rect(z.x - camX - 2, z.y - camY, 4, 1, PAL.a);
      if (gest.n >= 1 && ui !== 'colony') {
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
        const skyY = (x: number) => surface[Math.max(0, Math.min(TW - 1, Math.floor((x + camX) / 8)))] * 8 - camY;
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
          if (flash > 0) { flash -= wdt; rect(0, 0, W, H, 'rgba(244,244,244,0.22)'); }
        }
      }
      wxCam.x = camX; wxCam.y = camY;

      // ---- HUD (two rows when the view is narrow, as on a phone held upright)
      camSeen.x = camX; camSeen.y = camY;
      const narrow = W < 300, top = narrow ? 22 : 12, row2 = narrow ? 13 : 3;
      rect(0, 0, W, top, 'rgba(12,13,24,0.8)');
      text('{', 3, 3, PAL.r); bar(11, 3, 20, 6, pl.hp / 100, pl.hp < 35 ? PAL.r : PAL.g);
      if (breathable) text('AIR OK', 36, 3, PAL.l);
      else { text('O2', 36, 3, PAL.a); bar(50, 3, 20, 6, pl.o2 / o2Cap(st), pl.o2 < o2Cap(st) * 0.25 ? PAL.r : PAL.a); }
      text('JET', 76, 3, pl.jet < 20 && Math.floor(time * 4) % 2 ? PAL.r : PAL.o); bar(96, 3, 20, 6, pl.jet / 100, pl.jet < 20 ? PAL.r : PAL.o);
      text(`PACK ${packN()}/${packCap(st)}`, narrow ? 3 : 121, row2, packN() >= packCap(st) ? PAL.y : PAL.w);
      // thermometer: red = too hot for the suit, blue = too cold, yellow = getting close
      const [coldLim, hotLim] = suitRange(st);
      const bad = temp > hotLim || temp < coldLim, near = temp > hotLim - 10 || temp < coldLim + 10;
      if (!bad || Math.floor(time * 4) % 2) text(`${Math.round(temp)}C`, narrow ? 70 : 185, row2, temp > hotLim ? PAL.r : temp < coldLim ? PAL.a : near ? PAL.y : PAL.w);
      const depth = Math.floor((pl.y + PH) / 8) - surface[Math.max(0, Math.min(TW - 1, Math.floor((pl.x + 3) / 8)))];
      if (depth > 0) {
        // small down arrow + how deep you are
        const ax = narrow ? 108 : 219;
        rect(ax + 2, row2, 1, 5, PAL.s); rect(ax, row2 + 3, 5, 1, PAL.s); rect(ax + 1, row2 + 4, 3, 1, PAL.s); rect(ax + 2, row2 + 5, 1, 1, PAL.s);
        text(`${depth * 2}M`, ax + 8, row2, PAL.s);
      }
      if (button(W - 68, 1, 34, 10, 'BUILD', { on: ui === 'build' })) ui = ui === 'build' ? 'none' : 'build';
      if (button(W - 32, 1, 30, 10, 'BASE', { on: ui === 'colony' })) ui = ui === 'colony' ? 'none' : 'colony';
      const goal = wrap('> ' + OBJECTIVES[st.obj], W - 6);
      goal.forEach((l, i) => text(l, 3, top + 3 + i * 9, PAL.y, 0, true));
      const hudBottom = top + 3 + goal.length * 9;
      if (stormOn) text(def.weather + '!', W / 2, hudBottom + 2, PAL.o, 1, true);
      else if (def.storm > 0 && stormT < 6 && Math.floor(time * 3) % 2) text(def.weather + ' COMING...', W / 2, hudBottom + 2, PAL.y, 1, true);
      if (banner > 0) {
        // arrival notes: each line wraps to the width of the view
        const okT = def.tempC <= hotLim && def.tempC >= coldLim;
        const notes: [string, string][] = [
          [(def.site ? def.site.label + ' ON ' : 'PLANET ') + def.name, PAL.w],
          [`${def.type.toUpperCase()} - ${def.temp} ${def.tempC}C - GRAVITY ${def.gravity}G`, PAL.s],
          [`AIR: ${def.atmo.toUpperCase()}   WEATHER: ${def.weather}`, breathable ? PAL.l : PAL.o],
        ];
        if (def.fauna.length) notes.push(['LIFE: ' + [...new Set(def.fauna.map((f) => ALIENS[f.kind].plural))].join(', '), PAL.P]);
        notes.push([okT ? `YOUR SUIT IS SAFE FROM ${coldLim}C TO ${hotLim}C` : `TOO ${def.tempC > hotLim ? 'HOT' : 'COLD'} FOR YOUR SUIT (SAFE ${coldLim}C TO ${hotLim}C)`, okT ? PAL.l : PAL.o]);
        if (vents.length) notes.push(['ACTIVE VOLCANO NEARBY!', PAL.o]);
        else if (def.volcanic > 0) notes.push(['THIS WORLD IS VOLCANIC', PAL.o]);
        let by = hudBottom + 14;
        for (const [msg, colr] of notes) for (const line of wrap(msg, W - 10)) { text(line, W / 2, by, colr, 1, true); by += 10; }
        const tips = touch.on ? ['SWIPE AND HOLD: SIDEWAYS TO WALK, UP TO FLY, DOWN TO DRILL', 'TOUCH WITH A SECOND FINGER TO SHOOT'] : ['MOVE: A/D   JETPACK: W   ZAP: SPACE', 'DIG: HOLD S, OR WALK INTO A WALL'];
        const help = tips.flatMap((l) => wrap(l, W - 8));
        help.forEach((l, i) => text(l, W / 2, H - 4 - (help.length - i) * 10, PAL.w, 1, true));
      }
      if (ui === 'none') {
        const here = tileAt(Math.floor((pl.x + 3) / 8), Math.floor((pl.y + 4) / 8));
        const hint = nearShip() ? 'LAUNCH INTO ORBIT' : here === T.PLANT ? 'PICK PLANT' : here === T.WATER && def.type !== 'toxic' ? 'COLLECT WATER' : petTarget() ? 'SAY HELLO' : '';
        // the prompt is a real button: click or tap it, or press E
        if (hint) { const label = (touch.on ? '' : 'E: ') + hint, w = textW(label) + 10; if (button(W / 2 - w / 2, H / 2 + 20, w, 13, label)) wantUse = true; }
      }

      if (ui === 'build') {
        // compact bar under the HUD so the building site stays visible
        const n = STRUCT_IDS.length, bw = 34, w = n * bw + 8, x = Math.floor((W - w) / 2), y = hudBottom + 2;
        panel(x, y, w, 52);
        STRUCT_IDS.forEach((s, i) => {
          const bx = x + 4 + i * bw, ok = canAfford(STRUCTS[s].cost);
          if (hover(bx, y + 14, bw - 2, 24)) buildSel = i;
          rect(bx, y + 14, bw - 2, 24, i === buildSel ? PAL.b : PAL.n);
          outline(bx, y + 14, bw - 2, 24, i === buildSel ? PAL.a : PAL.e);
          draw(structSprite(s), bx + 4, y + 20);
          if (!ok) rect(bx + 1, y + 15, bw - 4, 22, 'rgba(26,28,44,0.6)');
          text(String(i + 1), bx + 2, y + 15, PAL.y);
          if (clicked(bx, y + 14, bw - 2, 24)) build(s);
        });
        const d = STRUCTS[STRUCT_IDS[buildSel]], ok = canAfford(d.cost);
        text(d.name, x + 6, y + 4, PAL.w);
        text(bagText(d.cost), x + w - 6, y + 4, ok ? PAL.l : PAL.o, 2);
        text(d.desc, x + 6, y + 41, PAL.s);
      }
      if (ui === 'colony') drawColony(W, H);

      setTouchBtns([]); // no buttons on a touch screen: it is all swipes, plus a second finger to shoot
    },
  };

  function drawColony(W: number, H: number) {
    const w = Math.min(316, W - 4), h = Math.min(164, H - 16), x = Math.floor((W - w) / 2), y = 14;
    const info = colonyInfo(st, def, ps, stormOn);
    panel(x, y, w, h, 'BASE ON ' + def.name);
    gui.nav = true; // the base panel freezes the astronaut, so the arrows are free to pick buttons
    if (button(x + w - 44, y + 2, 42, 11, 'CLOSE')) ui = 'none';
    if (!ps.structs.length) {
      text('NO BUILDINGS YET. PRESS B AND BUILD A HABITAT.', x + 8, y + 22, PAL.w);
      return;
    }
    let ry = y + 17;
    const rate = (n: number) => (n >= 0 ? '+' : '') + n.toFixed(1) + '/M';
    text(`| POWER ${info.supply.toFixed(1)}/${info.demand}`, x + 6, ry, info.ratio < 1 ? PAL.r : PAL.y);
    text(info.needsAir ? `AIR ${Math.floor(ps.air)}/${info.airCap} ${rate(info.rates.air)}` : 'AIR: BREATHABLE', x + 110, ry, info.needsAir && ps.air <= 0 ? PAL.r : PAL.a);
    ry += 9;
    text(`WATER ${Math.floor(ps.store.water ?? 0)} ${rate(info.rates.water)}`, x + 6, ry, PAL.c);
    text(`FOOD ${Math.floor(ps.store.food ?? 0)} ${rate(info.rates.food)}`, x + 110, ry, PAL.P);
    text(`BEDS ${info.pop}/${info.beds}`, x + w - 6, ry, PAL.s, 2);
    ry += 9;
    const ores = RES_IDS.filter((r) => r !== 'water' && r !== 'food' && Math.floor(ps.store[r] ?? 0) > 0);
    // list as many stored ores as fit on the line, then say how many more there are
    let store = `STORE ${Math.floor(bagTotal(ps.store))}/${info.storeCap}: ` + (ores.length ? '' : 'NO ORE YET');
    const maxC = Math.floor((w - 12) / 6);
    ores.forEach((r, i) => {
      const bit = `${Math.floor(ps.store[r]!)} ${RES[r].short}`, rest = ores.length - i;
      if (store.endsWith('MORE')) return;
      if (store.length + bit.length + 10 > maxC && rest > 1) store += `+${rest} MORE`;
      else store += bit + (rest > 1 ? ', ' : '');
    });
    text(store, x + 6, ry, PAL.w);
    ry += 10;
    if (button(x + 6, ry, 86, 12, 'ORE > SHIP', { off: !ores.length })) {
      for (const r of ores) { const n = addCargo(st, r, Math.floor(ps.store[r]!)); ps.store[r] = ps.store[r]! - n; }
      sfx('good');
      if (cargoUsed(st) >= cargoCap(st)) toast('SHIP CARGO IS FULL', PAL.y);
    }
    for (const [i, r] of (['food', 'water'] as ResId[]).entries()) {
      if (button(x + 96 + i * 72, ry, 70, 12, `+5 ${r.toUpperCase()}`, { off: Math.floor(st.cargo[r] ?? 0) < 1 || bagTotal(ps.store) >= info.storeCap })) {
        const n = Math.min(5, Math.floor(st.cargo[r] ?? 0));
        st.cargo[r] = (st.cargo[r] ?? 0) - n; ps.store[r] = (ps.store[r] ?? 0) + n;
        sfx('ui');
      }
    }
    ry += 16;
    text('CREW: SEND THEM TO THE BASE AND GIVE THEM A JOB', x + 6, ry, PAL.s);
    ry += 10;
    const jobs: Struct[] = ps.structs.filter((s) => STRUCTS[s.type].skill);
    for (const c of st.crew) {
      if (c.loc !== 'ship' && c.loc !== def.id) continue;
      if (ry > y + h - 16) break;
      crewRow(c, x + 6, ry, w - 132, ['engineer', 'miner', 'botany']);
      const here = c.loc === def.id;
      if (c.id === 0) text('THAT IS YOU', x + w - 6, ry + 3, PAL.d, 2);
      else {
        if (button(x + w - 122, ry, 44, 12, here ? 'BASE' : 'SHIP', { on: here, off: !here && info.pop >= info.beds })) {
          c.loc = here ? 'ship' : def.id; c.job = ''; sfx('ui');
        }
        if (here) {
          const cur = jobs.find((s) => String(s.id) === c.job);
          if (button(x + w - 76, ry, 70, 12, cur ? STRUCTS[cur.type].name.split(' ')[0] : 'NO JOB', { color: cur ? PAL.y : PAL.s })) {
            const free = jobs.filter((s) => !colonists(st, def.id).some((o) => o !== c && o.job === String(s.id)));
            const next = free[free.findIndex((s) => String(s.id) === c.job) + 1];
            c.job = next ? String(next.id) : '';
            sfx('ui');
          }
        }
      }
      ry += 15;
    }
  }

  return self;
}

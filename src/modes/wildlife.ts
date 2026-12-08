// Alien wildlife on a planet. Each body plan has its own way of living:
//   hopper    bounces across open ground          grazer   plods and grazes, harmless
//   herd      roams as a group, stampedes if hurt  flyer    keeps to the open sky, may swoop
//   spitter   rooted, lobs acid in an arc          climber  clings to walls and ceilings
//   dropper   hangs from ceilings and drops        burrower digs its own tunnels
//   oreeater  chews through mineral veins          drake    breathes fire
//   swimmer   lives in seas and lakes              lavaling leaps out of lava
import { g, PAL, rect, draw, drawRot } from '../core/gfx';
import { RNG } from '../core/rng';
import { sfx } from '../core/audio';
import { PlanetDef, Lifeform, T, TW, TH, TILE_INFO, isSolid } from '../gen';
import { ResId } from '../data';
import { alienSize } from '../aliens';
import { climbStep } from '../climb';
import { creatureSprite, faunaOf } from '../art';

export interface Crit {
  lf: Lifeform; x: number; y: number; w: number; h: number; vx: number; vy: number; dir: number;
  hp: number; t: number; gift: boolean; stun: number; ground: boolean; wait: number; mode: number;
  /** what it drops when zapped, if not the usual bio sample (ore eaters give back ore) */
  loot?: ResId;
  // climbers move tile to tile: (tx,ty) is the tile they are in, d the way they are heading,
  // n points from the creature into the surface it is holding on to. ok = d has been checked.
  tx: number; ty: number; dx: number; dy: number; nx: number; ny: number; prog: number; falling: boolean; ok: boolean;
  digT: number; digX: number; digY: number; dug: number; // burrowers, ore eaters
  fire: number; wind: number; cool: number; // drakes (and the open-mouth moment of a spitter)
  alt: number; dive: number; // flyers
  homeX: number; homeY: number; // droppers hang here, lavalings live here
  herd: number; // which herd it belongs to
}
export interface WildCtx {
  def: PlanetDef; surface: Int16Array; shipTx: number; grav: number;
  tileAt(tx: number, ty: number): number;
  setTile(tx: number, ty: number, t: number): void;
  /** tiles no animal may dig: under the ship, under and around buildings */
  noDig(tx: number, ty: number): boolean;
  pl: { x: number; y: number; vy: number; hp: number; hurt: number };
  safe(): boolean;
  say(msg: string, c: string): void;
  puff(x: number, y: number, n: number, c: string, sp?: number): void;
}
/** How many tiles one burrower may dig, or one ore eater may eat, per visit. */
const DIG_BUDGET = 10, ORE_BUDGET = 6;
const ARC_G = 300; // gravity for things that are thrown or leap (acid, lavalings)
const isOre = (t: number) => t >= T.IRON && t <= T.CRYSTAL;

export function makeWildlife(ctx: WildCtx) {
  const { def, surface, grav, tileAt, pl } = ctx;
  const solidT = (tx: number, ty: number) => isSolid(tileAt(tx, ty));
  const solidPx = (x: number, y: number) => solidT(Math.floor(x / 8), Math.floor(y / 8));
  const liquidT = (tx: number, ty: number) => { const t = tileAt(tx, ty); return t === T.LAVA || t === T.WATER; };
  const liquidPx = (x: number, y: number) => liquidT(Math.floor(x / 8), Math.floor(y / 8));
  const tilePx = (x: number, y: number) => tileAt(Math.floor(x / 8), Math.floor(y / 8));
  const pass = (tx: number, ty: number) => tx > 0 && tx < TW - 1 && ty > 0 && ty < TH - 3 && !solidT(tx, ty) && !liquidT(tx, ty);
  const free = (tx: number, ty: number) => { const t = tileAt(tx, ty); return t === T.AIR || t === T.PLANT; };
  /** the row where the open sky ends in a column: the ground, or the top of a sea or a lava lake lying on it */
  const skyEnd = (tx: number) => { let r = surface[tx]; while (r > 1 && !free(tx, r - 1)) r--; return r; };
  const col = (x: number) => Math.max(0, Math.min(TW - 1, Math.floor(x / 8)));
  const crits: Crit[] = [];
  const herds: { dir: number; wait: number; panic: number; moving: boolean; cx: number; turn: number }[] = [];
  let flames: { x: number; y: number; vx: number; vy: number; t: number }[] = [];
  let globs: { x: number; y: number; vx: number; vy: number; dmg: number; c: string }[] = [];
  const api = { crits, heat: 0, update, draw: drawAll };

  // ---------------------------------------------------------------- spawning
  const r = new RNG(def.seed + 5);
  const make = (lf: Lifeform, tx: number, ty: number, x: number, y: number): Crit => {
    const { w, h } = alienSize(lf.kind, lf.look), dir = r.chance(0.5) ? 1 : -1;
    const c: Crit = {
      lf, x, y, w, h, vx: 0, vy: 0, dir, hp: lf.hp, t: r.range(0, 6), gift: r.chance(0.4), stun: 0, ground: false,
      wait: r.range(0, 3), mode: 0, tx, ty, dx: dir, dy: 0, nx: 0, ny: 1, prog: 0, falling: false, ok: false,
      digT: 0, digX: 0, digY: 0, dug: 0, fire: 0, wind: 0, cool: r.range(0, 2), alt: r.range(26, 58), dive: 0,
      homeX: x, homeY: y, herd: -1,
    };
    crits.push(c);
    return c;
  };
  /** some kinds of flyer fish: they plunge into a sea, paddle about under it for a while and come back up */
  const diver = (lf: Lifeform) => lf.kind === 'flyer' && lf.look % 2 === 1;
  const awayFromShip = (tx: number) => Math.abs(tx - ctx.shipTx) >= 12;
  /** a spot on the ground (open air above solid rock) for a creature of this size */
  const standable = (tx: number, ty: number, w: number, h: number) =>
    free(tx, ty) && solidT(tx, ty + 1) && (w <= 8 || (free(tx + 1, ty) && solidT(tx + 1, ty + 1))) && (h <= 8 || free(tx, ty - 1));

  for (const lf of faunaOf(def)) {
    const { w, h } = alienSize(lf.kind, lf.look), kind = lf.kind;
    if (lf.zone === 'lava') {
      // lavalings: the open tops of lava pools (craters, lava seas, deep pockets)
      const pools: [number, number][] = [];
      for (let ty = 3; ty < TH - 4; ty++) for (let tx = 3; tx < TW - 3; tx++) if (tileAt(tx, ty) === T.LAVA && free(tx, ty - 1) && awayFromShip(tx)) pools.push([tx, ty]);
      for (let i = 0; i < 5 && pools.length; i++) {
        const [tx, ty] = pools.splice(r.int(0, pools.length - 1), 1)[0];
        if (crits.some((c) => c.lf === lf && Math.abs(c.tx - tx) < 5 && Math.abs(c.ty - ty) < 5)) continue;
        make(lf, tx, ty, tx * 8 + 4 - w / 2, ty * 8 - 3); // sits low in the lava, just its top showing
      }
      continue;
    }
    if (kind === 'herd') {
      // one herd, standing together
      for (let tries = 0; tries < 200; tries++) {
        const cx = r.int(12, TW - 13);
        if (Math.abs(cx - ctx.shipTx) < 20) continue;
        const members: number[] = [];
        for (let k = -6; k <= 6 && members.length < 6; k += 2) if (standable(cx + k, surface[cx + k] - 1, w, h)) members.push(cx + k);
        if (members.length < 4) continue;
        herds.push({ dir: r.chance(0.5) ? 1 : -1, wait: r.range(2, 5), panic: 0, moving: false, cx: cx * 8, turn: 0 });
        for (const tx of members) make(lf, tx, surface[tx] - 1, tx * 8, surface[tx] * 8 - h).herd = herds.length - 1;
        break;
      }
      continue;
    }
    const want = kind === 'flyer' || kind === 'spitter' ? 4 : kind === 'drake' || kind === 'burrower' ? 3 : kind === 'oreeater' ? 2 : kind === 'swimmer' || kind === 'dropper' ? 5 : lf.zone === 'surface' ? 5 : 7;
    for (let i = 0, tries = 0; i < want && tries < 600; tries++) {
      const tx = r.int(4, TW - 6);
      if (!awayFromShip(tx)) continue;
      if (lf.zone === 'sea') {
        const ty = r.int(surface[tx] - 14, surface[tx] - 1);
        if (tileAt(tx, ty) !== T.WATER || tileAt(tx + 1, ty) !== T.WATER || tileAt(tx - 1, ty) !== T.WATER) continue;
        make(lf, tx, ty, tx * 8, ty * 8 + 1);
      } else if (kind === 'flyer') {
        const ty = skyEnd(tx) - r.int(4, 8);
        if (!free(tx, ty)) continue;
        make(lf, tx, ty, tx * 8, ty * 8);
      } else if (kind === 'dropper') {
        // a ceiling with a clear drop beneath it
        const ty = r.int(surface[tx] + 8, TH - 10);
        if (!solidT(tx, ty - 1) || !free(tx, ty) || !free(tx, ty + 1) || !free(tx, ty + 2) || !free(tx, ty + 3)) continue;
        if (crits.some((c) => c.lf === lf && Math.abs(c.tx - tx) < 3 && Math.abs(c.ty - ty) < 6)) continue;
        make(lf, tx, ty, tx * 8 + 4 - w / 2, ty * 8);
      } else {
        const ty = lf.zone === 'surface' ? surface[tx] - 1 : r.int(surface[tx] + 8, TH - 8);
        if (!standable(tx, ty, w, h)) continue;
        make(lf, tx, ty, tx * 8, (ty + 1) * 8 - h);
      }
      i++;
    }
  }

  // ---------------------------------------------------------------- shared movement
  /** Walk / fall for anything that lives on the ground. Returns true if something is in the way. */
  function ground(c: Crit, vx: number, dt: number): boolean {
    let blocked = false;
    if (vx) {
      const ahead = vx > 0 ? c.x + c.w + vx * dt : c.x + vx * dt;
      if (ahead < 8 || ahead > TW * 8 - 8 || solidPx(ahead, c.y + c.h - 2) || solidPx(ahead, c.y + 1) || liquidPx(ahead, c.y + c.h - 2) || liquidPx(ahead, c.y + c.h + 3)) blocked = true;
      else c.x += vx * dt;
    }
    c.vy = Math.min(230, c.vy + grav * dt);
    let ny = c.y + c.vy * dt;
    c.ground = false;
    if (c.vy >= 0) {
      if (solidPx(c.x + 1, ny + c.h) || solidPx(c.x + c.w - 2, ny + c.h)) { ny = Math.floor((ny + c.h) / 8) * 8 - c.h; c.vy = 0; c.ground = true; }
    } else if (solidPx(c.x + 1, ny) || solidPx(c.x + c.w - 2, ny)) { c.vy = 0; ny = c.y; }
    c.y = ny;
    return blocked;
  }
  /** Is there a drop of more than a tile just ahead? Careful walkers turn round instead. */
  const ledge = (c: Crit) => { const ax = c.dir > 0 ? c.x + c.w + 2 : c.x - 2; return !solidPx(ax, c.y + c.h + 3) && !solidPx(ax, c.y + c.h + 11); };
  const canDig = (tx: number, ty: number) => {
    const t = tileAt(tx, ty);
    return (t === T.SOIL || t === T.ROCK) && tx > 1 && tx < TW - 2 && ty < TH - 4 && !ctx.noDig(tx, ty);
  };
  const canEat = (tx: number, ty: number) => isOre(tileAt(tx, ty)) && !ctx.noDig(tx, ty);
  /** velocity that throws something from (x,y) to land on (tx,ty) after `time` seconds */
  const lob = (x: number, y: number, tx: number, ty: number, time: number) => ({ vx: (tx - x) / time, vy: (ty - y - 0.5 * ARC_G * time * time) / time });
  /** does that throw get there without hitting rock on the way? */
  const arcClear = (x: number, y: number, v: { vx: number; vy: number }, time: number) => {
    for (let k = 1; k < 8; k++) { const t = (time * k) / 8; if (solidPx(x + v.vx * t, y + v.vy * t + 0.5 * ARC_G * t * t)) return false; }
    return true;
  };
  const hurtPlayer = (dmg: number, knock = true) => {
    pl.hp -= dmg; pl.hurt = 1;
    if (knock) pl.vy = -70;
    sfx('hit');
    ctx.say('-' + dmg, PAL.r);
  };

  // ---------------------------------------------------------------- behaviour
  function update(dt: number) {
    api.heat = 0;
    const safe = ctx.safe();
    const px = pl.x + 3, py = pl.y + 4;
    const plExposed = pl.y + 8 <= surface[col(px)] * 8 + 2;
    const plInWater = tilePx(px, py) === T.WATER;

    // herds decide together: wander, rest, or run
    for (const [hi, h] of herds.entries()) {
      const members = crits.filter((c) => c.herd === hi && c.hp > 0);
      if (!members.length) continue;
      h.cx = members.reduce((s, c) => s + c.x + c.w / 2, 0) / members.length;
      h.turn -= dt;
      if (h.panic <= 0 && crits.some((c) => c.herd === hi && c.stun > 0.4)) {
        h.panic = 5; h.dir = Math.sign(h.cx - px) || 1; // one was hit: everybody runs, away from you
        sfx('boom');
      }
      if (h.panic > 0) h.panic -= dt;
      else if ((h.wait -= dt) <= 0) { h.moving = !h.moving; h.wait = 2 + Math.random() * 5; if (Math.random() < 0.3) h.dir = -h.dir; }
    }

    for (const c of crits) {
      if (c.hp <= 0) continue;
      c.t += dt; c.stun -= dt; c.wait -= dt; c.cool -= dt;
      const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
      const dxp = px - cx, dyp = py - cy, dist = Math.hypot(dxp, dyp);
      // who wants to bite: hostile species from further off, territorial ones only up close
      let angry = c.lf.temper === 'hostile' ? dist < 80 : c.lf.temper === 'territorial' ? dist < 30 : false;
      const kind = c.lf.kind;
      const walker = kind !== 'climber' && kind !== 'flyer' && kind !== 'dropper' && kind !== 'swimmer' && kind !== 'lavaling';
      if (c.stun > 0) { if (walker) ground(c, 0, dt); continue; }

      if (kind === 'hopper') {
        if (c.ground) {
          if (angry) c.dir = Math.sign(dxp) || 1;
          c.vx = 0;
          if (c.wait <= 0) {
            c.vy = -Math.sqrt(2 * grav * (11 + Math.random() * 11));
            c.vx = c.dir * (angry ? 46 : 24);
            c.wait = angry ? 0.3 : 0.5 + Math.random() * 1.8;
            if (!angry && Math.random() < 0.2) c.dir = -c.dir;
          }
        }
        if (ground(c, c.vx, dt)) { c.dir = -c.dir; c.vx = -c.vx * 0.4; }
      } else if (kind === 'grazer') {
        if (c.wait <= 0) { c.mode = c.mode ? 0 : 1; c.wait = 2 + Math.random() * 4; if (Math.random() < 0.3) c.dir = -c.dir; }
        if (c.mode && c.ground && ledge(c)) c.dir = -c.dir;
        if (ground(c, c.mode ? c.dir * 7 : 0, dt)) c.dir = -c.dir;
      } else if (kind === 'herd') {
        const h = herds[c.herd];
        const stampede = h.panic > 0;
        // stay with the others; stragglers hurry back
        const off = h.cx - cx, stray = !stampede && Math.abs(off) > 34;
        c.dir = stray ? Math.sign(off) : h.dir;
        const speed = stampede ? 56 : stray ? 14 : h.moving ? 8 : 0;
        const blocked = ground(c, c.dir * speed, dt);
        if (stampede) {
          if (blocked && c.ground) c.vy = -Math.sqrt(2 * grav * 12); // bound over whatever is in the way
          if (pl.hurt <= 0 && !safe && Math.abs(dxp) < c.w / 2 + 2 && Math.abs(dyp) < c.h / 2 + 3) hurtPlayer(9); // trampled
        } else if (c.ground && speed && !stray && (blocked || ledge(c)) && h.turn <= 0) { h.dir = -h.dir; h.turn = 1.5; }
        c.mode = speed ? 1 : 0;
        angry = false;
      } else if (kind === 'spitter') {
        ground(c, 0, dt); // rooted, but falls if the ground under it is dug away
        c.wind -= dt;
        c.dir = Math.sign(dxp) || 1;
        const reach = c.lf.temper === 'hostile' ? 84 : 52;
        if (dist < reach && dist > 10 && c.cool <= 0 && !safe) {
          const mx = cx + c.dir * 3, my = c.y + 2, time = 0.45 + dist / 170;
          const v = lob(mx, my, px, py, time);
          if (arcClear(mx, my, v, time)) {
            globs.push({ x: mx, y: my, vx: v.vx, vy: v.vy, dmg: c.lf.dmg, c: c.lf.c2 });
            c.cool = 2.2 + Math.random(); c.wind = 0.35;
            sfx('zap');
          } else c.cool = 0.5;
        }
        angry = false;
      } else if (kind === 'burrower' || kind === 'oreeater') {
        const eater = kind === 'oreeater';
        if (c.digT > 0) {
          // digging / chewing: kick out dirt, then the tile is gone for good
          c.digT -= dt;
          const t = tileAt(c.digX, c.digY);
          if (Math.random() < 0.35) ctx.puff(c.digX * 8 + 4, c.digY * 8 + 4, 1, isOre(t) ? PAL.y : PAL.B, 30);
          if (c.digT <= 0) {
            if (isOre(t)) { c.loot = TILE_INFO[t]?.yields; c.dug++; } // remembers its last meal
            else if (!eater) c.dug++;
            ctx.setTile(c.digX, c.digY, T.AIR);
            if (tileAt(c.digX, c.digY - 1) === T.PLANT) ctx.setTile(c.digX, c.digY - 1, T.AIR);
            c.cool = eater ? 1.5 : 3 + Math.random() * 5; // a breather before the next one
          }
          ground(c, 0, dt);
        } else {
          const blocked = ground(c, c.dir * (angry ? 22 : eater ? 8 : 10), dt);
          if (c.ground) {
            const fx = Math.floor((c.dir > 0 ? c.x + c.w + 2 : c.x - 2) / 8), fy = Math.floor((c.y + c.h - 2) / 8);
            const bx = Math.floor((c.x + (c.dir > 0 ? c.w - 3 : 2)) / 8), by = Math.floor((c.y + c.h + 2) / 8);
            const startDig = (tx: number, ty: number, time = 1.5) => { c.digX = tx; c.digY = ty; c.digT = time; };
            if (eater) {
              const hungry = c.dug < ORE_BUDGET && c.cool <= 0;
              // ore straight ahead or underfoot gets eaten; ore a few tiles further on is worth tunnelling to
              let smells = false;
              for (let k = 2; k <= 4; k++) if (isOre(tileAt(fx + c.dir * (k - 1), fy))) smells = true;
              if (hungry && canEat(fx, fy)) startDig(fx, fy, 2);
              else if (hungry && canEat(bx, by)) startDig(bx, by, 2);
              else if (blocked) { if (hungry && smells && canDig(fx, fy)) startDig(fx, fy); else c.dir = -c.dir; }
              else if (c.wait <= 0) { c.wait = 4 + Math.random() * 6; if (Math.random() < 0.3) c.dir = -c.dir; }
            } else if (blocked) {
              if (c.dug < DIG_BUDGET && c.cool <= 0 && canDig(fx, fy) && Math.random() < 0.5) startDig(fx, fy); // tunnel straight on
              else c.dir = -c.dir;
            } else if (c.wait <= 0) {
              c.wait = 8 + Math.random() * 10;
              // now and then it digs straight down and drops into its own hole
              if (c.dug < DIG_BUDGET && c.cool <= 0 && canDig(bx, by) && Math.random() < 0.45) startDig(bx, by);
              else if (Math.random() < 0.3) c.dir = -c.dir;
            }
          }
        }
      } else if (kind === 'drake') {
        const mx = c.dir > 0 ? c.x + c.w : c.x, my = c.y + 4;
        if (c.fire > 0) {
          c.fire -= dt;
          for (let k = 0; k < 2; k++) flames.push({ x: mx, y: my, vx: c.dir * (55 + Math.random() * 45), vy: (Math.random() - 0.5) * 24, t: 0.4 + Math.random() * 0.15 });
          // anything standing in the jet gets cooked
          const fx = (px - mx) * c.dir, fy = Math.abs(py - my);
          if (fx > -2 && fx < 46 && fy < 5 + fx * 0.22 && !safe) { pl.hp -= 12 * dt; pl.hurt = Math.max(pl.hurt, 0.12); api.heat = 70; }
          if (c.fire <= 0) c.cool = 2.5 + Math.random() * 2;
          ground(c, 0, dt);
        } else if (c.wind > 0) {
          c.wind -= dt; // drawing breath
          if (c.wind <= 0) { c.fire = 1.1; sfx('boom'); }
          ground(c, 0, dt);
        } else {
          const reach = c.lf.temper === 'hostile' ? 52 : 34;
          let clear = true;
          for (let k = 1; k <= 4; k++) if (solidPx(mx + (dxp * k) / 5, my + (dyp * k) / 5)) clear = false;
          if (dist < reach && Math.abs(dyp) < 14 && c.cool <= 0 && clear && !safe) { c.dir = Math.sign(dxp) || 1; c.wind = 0.5; }
          else {
            if (angry && Math.abs(dyp) < 20) c.dir = Math.sign(dxp) || 1;
            else if (c.wait <= 0) { c.wait = 3 + Math.random() * 5; if (Math.random() < 0.4) c.dir = -c.dir; }
            if (c.ground && ledge(c)) c.dir = -c.dir;
            // hostile drakes close to firing range, then hold their ground
            const hold = angry && Math.abs(dxp) < reach - 8;
            if (ground(c, hold ? 0 : c.dir * (angry ? 16 : 8), dt) && !hold) c.dir = -c.dir;
            c.mode = hold ? 0 : 1;
          }
        }
        angry = false; // drakes burn, they do not bite
      } else if (kind === 'flyer') {
        // the ground or the sea under it (and beside it): flyers always stay above this line. Water is not air:
        // only the diving kinds go into it, and they fold their wings and paddle about slowly while they are under
        const floor = Math.min(skyEnd(col(cx - 8)), skyEnd(col(cx)), skyEnd(col(cx + 8))) * 8 - c.h - 4;
        const seaTop = skyEnd(col(cx)) * 8, overSea = tileAt(col(cx), skyEnd(col(cx))) === T.WATER;
        if (c.mode > 0) {
          // a dive: 1 plunging, 2 under water, 3 back up into the air
          const wet = (x: number, y: number) => tilePx(x, y) === T.WATER;
          if (c.mode === 1) {
            c.y += 80 * dt;
            if (!overSea) c.mode = 3;
            else if (c.y + c.h > seaTop && (c.y > seaTop + 5 || !wet(cx, c.y + c.h + 3))) { c.mode = 2; c.wait = 2.5 + Math.random() * 3; }
          } else if (c.mode === 2) {
            const vx = c.dir * 9, front = vx > 0 ? c.x + c.w + 2 : c.x - 2;
            if (wet(front, cy)) c.x += vx * dt; else c.dir = -c.dir;
            const vy = Math.sin(c.t * 1.4) * 5, edge = vy > 0 ? c.y + c.h + 2 : c.y - 2;
            if (wet(cx, edge)) c.y += vy * dt;
            if (c.wait <= 0 || !wet(cx, cy)) c.mode = 3;
          } else {
            c.y -= 46 * dt;
            if (c.y <= floor - c.alt * 0.5) { c.mode = 0; c.cool = 7 + Math.random() * 8; c.wait = 2; }
          }
          angry = false;
        } else if (c.dive > 0) {
          c.dive -= dt;
          c.dir = Math.sign(dxp) || 1;
          c.x += c.dir * 54 * dt;
          c.y += Math.max(-70 * dt, Math.min(70 * dt, pl.y - c.y));
          if (!plExposed || plInWater || c.dive <= 0) { c.dive = 0; c.cool = 4; }
          angry = true;
        } else {
          if (c.lf.temper === 'hostile' && plExposed && !plInWater && Math.abs(dxp) < 80 && c.cool <= 0 && !safe) c.dive = 2.2;
          if (c.wait <= 0) { c.wait = 4 + Math.random() * 6; if (Math.random() < 0.4) c.dir = -c.dir; }
          if (c.x < 16) c.dir = 1;
          if (c.x > TW * 8 - 32) c.dir = -1;
          c.x += c.dir * (18 + Math.sin(c.t) * 6) * dt;
          const want = floor - c.alt + Math.sin(c.t * 1.3) * 5;
          c.y += Math.max(-34 * dt, Math.min(34 * dt, want - c.y));
          if (diver(c.lf) && overSea && c.dive <= 0 && c.cool <= 0 && Math.random() < dt * 0.25 && tileAt(col(cx), skyEnd(col(cx)) + 1) === T.WATER) c.mode = 1;
          angry = false;
        }
        if (c.mode === 0) c.y = Math.min(c.y, floor); // never under the ground, and never in the sea
      } else if (kind === 'dropper') {
        // mode 0 hanging, 1 dropping, 2 landed, 3 reeling itself back up its thread
        if (c.mode === 0) {
          c.y = c.homeY;
          let clear = dyp > 6 && dyp < 96;
          for (let y = c.y + c.h + 2; clear && y < py - 2; y += 6) if (solidPx(cx, y)) clear = false;
          if (Math.abs(dxp) < 9 && clear && c.cool <= 0 && !safe) { c.mode = 1; c.vy = 30; }
          if (!solidPx(cx, c.homeY - 3)) { c.mode = 1; c.vy = 0; c.homeY = -1; } // its ceiling was dug away
          angry = false;
        } else if (c.mode === 1) {
          c.vy = Math.min(260, c.vy + grav * 1.2 * dt);
          c.y += c.vy * dt;
          if (solidPx(cx, c.y + c.h) || liquidPx(cx, c.y + c.h)) { c.y = Math.floor((c.y + c.h) / 8) * 8 - c.h; c.mode = 2; c.wait = 1.4; }
          angry = true;
        } else if (c.mode === 2) {
          if (c.wait <= 0) c.mode = c.homeY < 0 ? 2 : 3; // with no ceiling left it just sits there
        } else {
          c.y -= 26 * dt;
          if (c.y <= c.homeY) { c.y = c.homeY; c.mode = 0; c.cool = 2.5; }
          angry = false;
        }
      } else if (kind === 'swimmer') {
        // stays inside its water; only takes an interest in you when you are in it too
        const chase = c.lf.temper !== 'peaceful' && plInWater && dist < 60 && !safe;
        const sp = chase ? 34 : 14;
        let vx = c.dir * sp, vy = Math.sin(c.t * 1.7) * 6;
        if (chase) { c.dir = Math.sign(dxp) || 1; vx = c.dir * sp; vy = Math.max(-20, Math.min(20, dyp * 2)); }
        else if (c.wait <= 0) { c.wait = 3 + Math.random() * 5; if (Math.random() < 0.4) c.dir = -c.dir; }
        const frontX = vx > 0 ? c.x + c.w + 1 : c.x - 1;
        if (tilePx(frontX + vx * dt, cy) === T.WATER) c.x += vx * dt; else c.dir = -c.dir;
        if (tilePx(cx, (vy > 0 ? c.y + c.h + 1 : c.y - 1) + vy * dt) === T.WATER) c.y += vy * dt;
        angry = chase;
      } else if (kind === 'lavaling') {
        // mode 0 lurking in its pool, 1 leaping at you, 2 landed, 3 leaping home
        if (c.mode === 0) {
          c.x = c.homeX; c.y = c.homeY;
          const reach = c.lf.temper === 'hostile' ? 70 : 44;
          if (dist < reach && dist > 12 && c.cool <= 0 && !safe) {
            const v = lob(cx, c.y, px, py - 4, 0.8);
            if (arcClear(cx, c.y, v, 0.8)) { c.vx = v.vx; c.vy = v.vy; c.mode = 1; c.wait = 0.8; sfx('boom'); ctx.puff(cx, c.y + 2, 8, PAL.o, 60); }
            else c.cool = 0.6;
          }
          if (tileAt(c.tx, c.ty) !== T.LAVA) c.hp = 0; // its pool is gone
          angry = false;
        } else if (c.mode === 1 || c.mode === 3) {
          c.vy += ARC_G * dt; c.x += c.vx * dt; c.y += c.vy * dt;
          if (Math.random() < 0.5) flames.push({ x: cx, y: cy, vx: (Math.random() - 0.5) * 14, vy: 10, t: 0.25 });
          if (c.mode === 1) {
            angry = true;
            if (c.wait <= 0 || (c.vy > 0 && solidPx(cx, c.y + c.h))) { c.mode = 2; c.wait = 1; c.vx = 0; c.vy = 0; }
          } else {
            angry = false;
            if (c.wait <= 0) { c.mode = 0; c.cool = 3; c.x = c.homeX; c.y = c.homeY; ctx.puff(c.homeX + c.w / 2, c.homeY + 2, 6, PAL.o, 50); }
          }
        } else {
          // out of the lava it is slow and easy to hit; then it jumps home
          ground(c, 0, dt);
          angry = false;
          if (c.wait <= 0) {
            const v = lob(cx, c.y, c.homeX + c.w / 2, c.homeY, 0.8);
            if (arcClear(cx, c.y, v, 0.8)) { c.vx = v.vx; c.vy = v.vy; c.mode = 3; c.wait = 0.8; }
            else { ctx.puff(cx, cy, 10, PAL.o, 50); c.mode = 0; c.cool = 3; c.x = c.homeX; c.y = c.homeY; } // no clear jump: it melts into the rock and seeps home
          }
        }
        if (angry && pl.hurt <= 0 && !safe && Math.abs(dxp) < c.w / 2 + 3 && Math.abs(dyp) < c.h / 2 + 4) { api.heat = 60; }
      } else {
        // climber: every step is checked before it is taken (see climb.ts)
        if (c.falling) {
          c.vy = Math.min(230, c.vy + grav * dt);
          c.prog += (c.vy * dt) / 8;
          while (c.prog >= 1 && c.falling) {
            c.prog -= 1;
            if (pass(c.tx, c.ty + 1)) c.ty++;
            else { c.falling = false; c.ok = false; c.prog = 0; c.nx = 0; c.ny = 1; c.dx = c.dir; c.dy = 0; if (liquidT(c.tx, c.ty + 1)) c.hp = 0; }
          }
        } else {
          if (c.ok) {
            c.prog += ((angry ? 30 : 13) * dt) / 8;
            if (c.prog >= 1) { c.prog = 0; c.tx += c.dx; c.ty += c.dy; c.ok = false; }
          }
          if (!c.ok && c.wait <= 0) {
            if (angry && c.cool <= 0) {
              // head for the player if turning round gets it closer
              const ahead = Math.hypot(c.tx + c.dx - px / 8, c.ty + c.dy - py / 8), behind = Math.hypot(c.tx - c.dx - px / 8, c.ty - c.dy - py / 8);
              if (behind + 0.5 < ahead && pass(c.tx - c.dx, c.ty - c.dy)) { c.dx = -c.dx; c.dy = -c.dy; c.cool = 1.2; }
            }
            const step = climbStep(c, solidT, pass);
            if (step === 'go') c.ok = true;
            else if (step === 'fall') { c.falling = true; c.vy = 0; c.prog = 0; }
            else c.wait = 0.8; // boxed in: look again shortly
          }
        }
        const ox = c.falling ? 0 : c.ok ? c.dx * c.prog : 0, oy = c.falling ? c.prog : c.ok ? c.dy * c.prog : 0;
        // sit snug against whatever it is holding on to
        c.x = (c.tx + ox) * 8 + 4 + c.nx * (4 - c.h / 2) - c.w / 2;
        c.y = (c.ty + oy) * 8 + 4 + c.ny * (4 - c.h / 2) - c.h / 2;
        if (c.dx) c.dir = c.dx;
      }

      if (c.lf.dmg > 0 && angry && pl.hurt <= 0 && !safe && Math.abs(dxp) < c.w / 2 + 3 && Math.abs(dyp) < c.h / 2 + 4) {
        hurtPlayer(c.lf.dmg);
        if (kind === 'flyer') { c.dive = 0; c.cool = 4; }
      }
    }
    for (const f of flames) { f.x += f.vx * dt; f.y += f.vy * dt; f.t -= dt; if (solidPx(f.x, f.y)) f.t = 0; }
    flames = flames.filter((f) => f.t > 0);
    for (const b of globs) {
      b.vy += ARC_G * dt; b.x += b.vx * dt; b.y += b.vy * dt;
      const hit = pl.hurt <= 0 && !safe && Math.abs(b.x - px) < 5 && Math.abs(b.y - py) < 6;
      if (hit) hurtPlayer(b.dmg, false);
      if (hit || solidPx(b.x, b.y) || b.y > TH * 8) { ctx.puff(b.x, b.y - 1, 5, b.c, 40); b.y = 1e9; }
    }
    globs = globs.filter((b) => b.y < 1e8);
  }

  // ---------------------------------------------------------------- drawing
  function drawAll(camX: number, camY: number, time: number) {
    for (const c of crits) {
      if (c.hp <= 0 || (c.stun > 0 && Math.floor(time * 12) % 2)) continue;
      const k = c.lf.kind, sx = Math.round(c.x - camX), sy = Math.round(c.y - camY);
      const anim = Math.floor(c.t * 6) % 2;
      let frame = anim;
      if (k === 'hopper') frame = c.ground ? 0 : 1;
      else if (k === 'grazer' || k === 'herd') frame = c.mode ? anim : 0;
      else if (k === 'drake') frame = c.mode === 1 && c.fire <= 0 && c.wind <= 0 ? anim : 0;
      else if (k === 'burrower') frame = c.digT > 0 ? 0 : anim;
      else if (k === 'spitter') frame = c.wind > 0 ? 1 : 0;
      else if (k === 'dropper') frame = c.mode === 1 ? 1 : 0;
      else if (k === 'flyer') frame = Math.floor(c.t * (c.mode === 2 ? 1.5 : 5)) % 2; // under water it only paddles
      else if (k === 'lavaling') frame = c.mode === 1 || c.mode === 3 ? 1 : 0;
      const img = creatureSprite(c.lf, frame, c.dir < 0);
      if (k === 'climber' && !c.falling) {
        // turn the drawing so its feet face the surface, and mirror it to face the way it is going
        const mirrored = c.nx * c.dy - c.ny * c.dx > 0;
        drawRot(creatureSprite(c.lf, frame, mirrored), c.x + c.w / 2 - camX, c.y + c.h / 2 - camY, Math.atan2(c.ny, c.nx) - Math.PI / 2);
      } else if (k === 'dropper') {
        // its thread, from the ceiling down to wherever it is now
        if (c.homeY >= 0 && c.y > c.homeY + 1) rect(sx + Math.floor(c.w / 2), c.homeY - camY, 1, c.y - c.homeY, PAL.s);
        draw(img, sx, sy);
      } else if (k === 'lavaling' && c.mode === 0) {
        // lurking: only the top of it shows above the lava, bobbing
        const show = 3 + (Math.floor(c.t * 2) % 2);
        g.drawImage(img, 0, 0, c.w, show, sx, sy + 3 - show + 3, c.w, show);
      } else draw(img, sx, sy);
      if (k === 'drake' && c.wind > 0) rect((c.dir > 0 ? c.x + c.w : c.x - 2) - camX, c.y + 3 - camY, 2, 2, Math.floor(time * 16) % 2 ? PAL.y : PAL.o);
    }
    for (const f of flames) {
      const big = f.t > 0.25 ? 3 : 2;
      rect(f.x - camX - 1, f.y - camY - 1, big, big, f.t > 0.3 ? PAL.y : f.t > 0.15 ? PAL.o : PAL.r);
    }
    for (const b of globs) { rect(b.x - camX - 1, b.y - camY - 1, 3, 3, b.c); rect(b.x - camX, b.y - camY - 1, 1, 1, PAL.w); }
  }
  return api;
}

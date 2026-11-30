// Alien wildlife on a planet's surface and in its caves. Each body plan has its own way of
// getting about: hoppers bounce, grazers plod, climbers cling to walls and ceilings,
// burrowers dig their own tunnels, drakes breathe fire, and flyers keep to the open sky.
import { PAL, rect, draw, drawRot } from '../core/gfx';
import { RNG } from '../core/rng';
import { sfx } from '../core/audio';
import { PlanetDef, Lifeform, T, TW, TH, isSolid } from '../gen';
import { alienSize } from '../aliens';
import { creatureSprite } from '../art';

export interface Crit {
  lf: Lifeform; x: number; y: number; w: number; h: number; vx: number; vy: number; dir: number;
  hp: number; t: number; gift: boolean; stun: number; ground: boolean; wait: number; mode: number;
  // climbers move tile to tile: (tx,ty) is the tile they are in, d the way they are heading,
  // n points from the creature into the surface it is holding on to
  tx: number; ty: number; dx: number; dy: number; nx: number; ny: number; prog: number; falling: boolean;
  digT: number; digX: number; digY: number; dug: number; // burrowers
  fire: number; wind: number; cool: number; // drakes
  alt: number; dive: number; // flyers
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
/** How many tiles one burrower may dig per visit, so the ground never turns to lace. */
const DIG_BUDGET = 10;

export function makeWildlife(ctx: WildCtx) {
  const { def, surface, grav, tileAt, pl } = ctx;
  const solidT = (tx: number, ty: number) => isSolid(tileAt(tx, ty));
  const solidPx = (x: number, y: number) => solidT(Math.floor(x / 8), Math.floor(y / 8));
  const liquidT = (tx: number, ty: number) => { const t = tileAt(tx, ty); return t === T.LAVA || t === T.WATER; };
  const liquidPx = (x: number, y: number) => liquidT(Math.floor(x / 8), Math.floor(y / 8));
  const pass = (tx: number, ty: number) => tx > 0 && tx < TW - 1 && ty > 0 && ty < TH - 3 && !solidT(tx, ty) && !liquidT(tx, ty);
  const col = (x: number) => Math.max(0, Math.min(TW - 1, Math.floor(x / 8)));
  const crits: Crit[] = [];
  let flames: { x: number; y: number; vx: number; vy: number; t: number }[] = [];
  const api = { crits, heat: 0, update, draw: drawAll };

  // ---- spawn each species from the site seed
  const r = new RNG(def.seed + 5);
  for (const lf of def.fauna) {
    const { w, h } = alienSize(lf.kind, lf.look);
    const want = lf.kind === 'flyer' ? 4 : lf.kind === 'drake' || lf.kind === 'burrower' ? 3 : lf.zone === 'surface' ? 5 : 7;
    for (let i = 0, tries = 0; i < want && tries < 500; tries++) {
      const tx = r.int(4, TW - 6);
      if (Math.abs(tx - ctx.shipTx) < 12) continue;
      const ty = lf.kind === 'flyer' ? surface[tx] - r.int(4, 8) : lf.zone === 'surface' ? surface[tx] - 1 : r.int(surface[tx] + 8, TH - 8);
      const free = (x: number, y: number) => { const t = tileAt(x, y); return t === T.AIR || t === T.PLANT; };
      if (!free(tx, ty) || (w > 8 && !free(tx + 1, ty)) || (h > 8 && !free(tx, ty - 1))) continue;
      if (lf.kind !== 'flyer' && (!solidT(tx, ty + 1) || (w > 8 && !solidT(tx + 1, ty + 1)))) continue; // needs ground to stand on
      const dir = r.chance(0.5) ? 1 : -1;
      crits.push({
        lf, x: tx * 8, y: (ty + 1) * 8 - h, w, h, vx: 0, vy: 0, dir, hp: lf.hp, t: r.range(0, 6), gift: r.chance(0.4), stun: 0, ground: false,
        wait: r.range(0, 3), mode: 0, tx, ty, dx: dir, dy: 0, nx: 0, ny: 1, prog: 0, falling: false,
        digT: 0, digX: 0, digY: 0, dug: 0, fire: 0, wind: 0, cool: r.range(0, 2), alt: r.range(26, 58), dive: 0,
      });
      i++;
    }
  }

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

  /** Climber: pick the next tile, turning round outer corners and up inner ones. */
  function climbNext(c: Crit, angry: boolean) {
    if (angry && c.wait <= 0) {
      // head for the player if turning round gets it closer
      const px = (pl.x + 3) / 8, py = (pl.y + 4) / 8;
      const ahead = Math.hypot(c.tx + c.dx - px, c.ty + c.dy - py), behind = Math.hypot(c.tx - c.dx - px, c.ty - c.dy - py);
      if (behind + 0.5 < ahead && pass(c.tx - c.dx, c.ty - c.dy)) { c.dx = -c.dx; c.dy = -c.dy; c.wait = 1.2; }
    }
    for (let k = 0; k < 4; k++) {
      if (!solidT(c.tx + c.nx, c.ty + c.ny)) {
        // the surface ended: let go if there is nothing left to hold, otherwise go round the corner
        if (!solidT(c.tx + 1, c.ty) && !solidT(c.tx - 1, c.ty) && !solidT(c.tx, c.ty + 1) && !solidT(c.tx, c.ty - 1)) { c.falling = true; c.vy = 0; return; }
        [c.dx, c.dy, c.nx, c.ny] = [c.nx, c.ny, -c.dx, -c.dy];
        if (pass(c.tx + c.dx, c.ty + c.dy)) return;
      } else if (!pass(c.tx + c.dx, c.ty + c.dy)) {
        if (solidT(c.tx + c.dx, c.ty + c.dy)) [c.nx, c.ny, c.dx, c.dy] = [c.dx, c.dy, -c.nx, -c.ny]; // wall ahead: climb it
        else { c.dx = -c.dx; c.dy = -c.dy; } // lava or water ahead: turn back
        if (pass(c.tx + c.dx, c.ty + c.dy) && solidT(c.tx + c.nx, c.ty + c.ny)) return;
      } else return;
    }
    c.stun = 1; // boxed in: sit tight for a moment
  }

  function update(dt: number) {
    api.heat = 0;
    const safe = ctx.safe();
    const plExposed = pl.y + 8 <= surface[col(pl.x + 3)] * 8 + 2;
    for (const c of crits) {
      if (c.hp <= 0) continue;
      c.t += dt; c.stun -= dt; c.wait -= dt; c.cool -= dt;
      const dxp = pl.x + 3 - (c.x + c.w / 2), dyp = pl.y + 4 - (c.y + c.h / 2), dist = Math.hypot(dxp, dyp);
      let angry = c.lf.temper === 'hostile' ? dist < 80 : c.lf.temper === 'territorial' ? dist < 30 : false;
      if (c.stun > 0) { if (c.lf.kind !== 'climber' && c.lf.kind !== 'flyer') ground(c, 0, dt); continue; }
      const kind = c.lf.kind;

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
      } else if (kind === 'burrower') {
        if (c.digT > 0) {
          // digging: kick out dirt, then the tile is gone for good
          c.digT -= dt;
          if (Math.random() < 0.35) ctx.puff(c.digX * 8 + 4, c.digY * 8 + 4, 1, PAL.B, 30);
          if (c.digT <= 0) {
            ctx.setTile(c.digX, c.digY, T.AIR);
            if (tileAt(c.digX, c.digY - 1) === T.PLANT) ctx.setTile(c.digX, c.digY - 1, T.AIR);
            c.dug++;
            c.cool = 3 + Math.random() * 5; // a breather before the next bit of digging
          }
          ground(c, 0, dt);
        } else {
          const blocked = ground(c, c.dir * (angry ? 22 : 10), dt);
          if (c.ground) {
            const fx = Math.floor((c.dir > 0 ? c.x + c.w + 2 : c.x - 2) / 8), fy = Math.floor((c.y + c.h - 2) / 8);
            const startDig = (tx: number, ty: number) => { c.digX = tx; c.digY = ty; c.digT = 1.5; };
            if (blocked) {
              if (c.dug < DIG_BUDGET && c.cool <= 0 && canDig(fx, fy) && Math.random() < 0.5) startDig(fx, fy); // tunnel straight on
              else c.dir = -c.dir;
            } else if (c.wait <= 0) {
              c.wait = 8 + Math.random() * 10;
              // now and then it digs straight down and drops into its own hole
              const bx = Math.floor((c.x + (c.dir > 0 ? c.w - 3 : 2)) / 8), by = Math.floor((c.y + c.h + 2) / 8);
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
          const fx = (pl.x + 3 - mx) * c.dir, fy = Math.abs(pl.y + 4 - my);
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
        const cx = c.x + c.w / 2;
        // the ground under it (and beside it): flyers always stay above this line
        const floor = Math.min(surface[col(cx - 8)], surface[col(cx)], surface[col(cx + 8)]) * 8 - c.h - 4;
        if (c.dive > 0) {
          c.dive -= dt;
          c.dir = Math.sign(dxp) || 1;
          c.x += c.dir * 54 * dt;
          c.y += Math.max(-70 * dt, Math.min(70 * dt, pl.y - c.y));
          if (!plExposed || c.dive <= 0) { c.dive = 0; c.cool = 4; }
          angry = true;
        } else {
          if (c.lf.temper === 'hostile' && plExposed && Math.abs(dxp) < 80 && c.cool <= 0 && !safe) c.dive = 2.2;
          if (c.wait <= 0) { c.wait = 4 + Math.random() * 6; if (Math.random() < 0.4) c.dir = -c.dir; }
          if (c.x < 16) c.dir = 1;
          if (c.x > TW * 8 - 32) c.dir = -1;
          c.x += c.dir * (18 + Math.sin(c.t) * 6) * dt;
          const want = floor - c.alt + Math.sin(c.t * 1.3) * 5;
          c.y += Math.max(-34 * dt, Math.min(34 * dt, want - c.y));
          angry = false;
        }
        c.y = Math.min(c.y, floor); // never under the ground
      } else {
        // climber
        if (c.falling) {
          c.vy = Math.min(230, c.vy + grav * dt);
          c.prog += (c.vy * dt) / 8;
          while (c.prog >= 1 && c.falling) {
            c.prog -= 1;
            if (pass(c.tx, c.ty + 1)) c.ty++;
            else { c.falling = false; c.prog = 0; c.nx = 0; c.ny = 1; c.dx = c.dir; c.dy = 0; if (liquidT(c.tx, c.ty + 1)) c.hp = 0; }
          }
        } else {
          c.prog += ((angry ? 30 : 13) * dt) / 8;
          if (c.prog >= 1) { c.prog = 0; c.tx += c.dx; c.ty += c.dy; climbNext(c, angry); }
        }
        const ox = c.falling ? 0 : c.dx * c.prog, oy = c.falling ? c.prog : c.dy * c.prog;
        // sit snug against whatever it is holding on to
        c.x = (c.tx + ox) * 8 + 4 + c.nx * (4 - c.h / 2) - c.w / 2;
        c.y = (c.ty + oy) * 8 + 4 + c.ny * (4 - c.h / 2) - c.h / 2;
        if (c.dx) c.dir = c.dx;
      }

      if (c.lf.dmg > 0 && angry && pl.hurt <= 0 && !safe && Math.abs(dxp) < c.w / 2 + 3 && Math.abs(dyp) < c.h / 2 + 4) {
        pl.hp -= c.lf.dmg; pl.hurt = 1; pl.vy = -70;
        sfx('hit');
        ctx.say('-' + c.lf.dmg, PAL.r);
        if (kind === 'flyer') { c.dive = 0; c.cool = 4; }
      }
    }
    for (const f of flames) { f.x += f.vx * dt; f.y += f.vy * dt; f.t -= dt; if (solidPx(f.x, f.y)) f.t = 0; }
    flames = flames.filter((f) => f.t > 0);
  }

  function drawAll(camX: number, camY: number, time: number) {
    for (const c of crits) {
      if (c.hp <= 0 || (c.stun > 0 && Math.floor(time * 12) % 2)) continue;
      const k = c.lf.kind;
      const moving = k === 'grazer' || k === 'drake' ? c.mode === 1 && c.fire <= 0 && c.wind <= 0 : k === 'burrower' ? c.digT <= 0 : true;
      const frame = k === 'hopper' ? (c.ground ? 0 : 1) : moving ? Math.floor(c.t * (k === 'flyer' ? 5 : 6)) % 2 : 0;
      if (k === 'climber' && !c.falling) {
        // turn the drawing so its feet face the surface, and mirror it to face the way it is going
        const mirrored = c.nx * c.dy - c.ny * c.dx > 0;
        drawRot(creatureSprite(c.lf, frame, mirrored), c.x + c.w / 2 - camX, c.y + c.h / 2 - camY, Math.atan2(c.ny, c.nx) - Math.PI / 2);
      } else draw(creatureSprite(c.lf, frame, c.dir < 0), c.x - camX, c.y - camY);
      if (k === 'drake' && c.wind > 0) rect((c.dir > 0 ? c.x + c.w : c.x - 2) - camX, c.y + 3 - camY, 2, 2, Math.floor(time * 16) % 2 ? PAL.y : PAL.o);
    }
    for (const f of flames) {
      const big = f.t > 0.25 ? 3 : 2;
      rect(f.x - camX - 1, f.y - camY - 1, big, big, f.t > 0.3 ? PAL.y : f.t > 0.15 ? PAL.o : PAL.r);
    }
  }
  return api;
}

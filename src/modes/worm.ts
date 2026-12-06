// Giant worms. On some harsh worlds something very big lives in the ground. It swims through soil and rock as if
// they were water (it leaves no tunnel), feels footsteps and drilling from a long way off, and comes for whoever
// is making them. It is slower than someone running, so it can be outrun; it cannot feel anyone who is off the
// ground; and it keeps clear of the lander. But it lunges the last stretch, breaching the surface if it has to,
// and whoever its mouth closes on is swallowed whole.
import { PAL, rect } from '../core/gfx';
import { RNG } from '../core/rng';
import { sfx } from '../core/audio';
import { PlanetDef, T, TW, TH } from '../gen';

export interface Worm {
  x: number; y: number; a: number; // the head, and the way it is going
  mode: 'roam' | 'hunt' | 'lunge' | 'sink'; t: number; // (t: seconds left of a lunge or of sinking away)
  tx: number; ty: number; // where it is making for
  wob: number; gape: number; stun: number; hp: number; lost: number; // lost: seconds since it last felt its prey
  trail: { x: number; y: number }[];
}
export interface WormCtx {
  def: PlanetDef; surface: Int16Array; shipTx: number;
  tileAt(tx: number, ty: number): number;
  pl: { x: number; y: number; ground: boolean };
  safe(): boolean;
  puff(x: number, y: number, n: number, c: string, sp?: number): void;
  /** it has started to come for the explorer */
  warn(): void;
  /** it got them */
  swallow(): void;
}

const SEGS = 11, GAP = 3; // body segments, and how many trail points apart they sit (a point every 2 px)
const FEEL = 150, LOSE = 230; // how far off it feels footsteps, and how far its prey has to get to be left alone
const ROAM_V = 16, HUNT_V = 38, LUNGE_V = 112, LUNGE_T = 0.55, LUNGE_AT = 30;
const BREACH = 22; // how far above the ground a lunge can carry its head
const SHIP_ZONE = 64; // it will not hunt anyone this close to the lander
const HP = 8;
const COLOURS: Record<string, [string, string]> = { desert: [PAL.T, PAL.B], ice: [PAL.a, PAL.c], lava: [PAL.o, PAL.r], barren: [PAL.s, PAL.d] };

export function makeWorms(ctx: WormCtx) {
  const { def, surface, pl } = ctx;
  const worms: Worm[] = [];
  const api = { worms, near: 0, update, draw, hit };
  if (!def.worms) return api;
  // where the ground itself begins in each column (under any old walls that stand on it)
  const ground = new Float32Array(TW);
  for (let c = 0; c < TW; c++) {
    let r = surface[c];
    while (r < TH - 6) { const t = ctx.tileAt(c, r); if (t !== T.AIR && t !== T.PLANT && t !== T.RUIN && t !== T.RELIC && t !== T.VAULT) break; r++; }
    ground[c] = r * 8;
  }
  const groundAt = (x: number) => ground[Math.max(0, Math.min(TW - 1, Math.floor(x / 8)))];
  const deep = (TH - 6) * 8;
  const r = new RNG(def.seed + 31337);
  const roamTo = (w: Worm) => {
    for (let i = 0; i < 20; i++) {
      w.tx = 40 + Math.random() * (TW * 8 - 80);
      if (Math.abs(w.tx - ctx.shipTx * 8) > 120) break;
    }
    w.ty = Math.min(deep, groundAt(w.tx) + 70 + Math.random() * 160);
  };
  for (let i = 0; i < def.worms; i++) {
    let c = 0;
    for (let k = 0; k < 40; k++) { c = r.int(10, TW - 11); if (Math.abs(c - ctx.shipTx) >= 40) break; }
    const y = Math.min(deep, ground[c] + r.int(90, 220));
    const w: Worm = { x: c * 8, y, a: r.chance(0.5) ? 0 : Math.PI, mode: 'roam', t: 0, tx: c * 8, ty: y, wob: r.range(0, 6), gape: 0, stun: 0, hp: HP, lost: 0, trail: [] };
    for (let k = 0; k < SEGS * GAP + 2; k++) w.trail.push({ x: w.x - Math.cos(w.a) * 2 * k, y: w.y });
    roamTo(w);
    worms.push(w);
  }

  function update(dt: number) {
    api.near = 0;
    const px = pl.x + 3, py = pl.y + 4, safe = ctx.safe();
    // it feels whoever is standing, walking or drilling on (or in) the ground - not the lander's own patch of it
    const felt = pl.ground && !safe && Math.abs(px - ctx.shipTx * 8 - 8) > SHIP_ZONE;
    for (const w of worms) {
      w.wob += dt * 3;
      w.gape = Math.max(0, w.gape - dt * 1.5);
      if (w.stun > 0) { w.stun -= dt; continue; }
      const d = Math.hypot(px - w.x, py - w.y);
      if (w.mode === 'roam') {
        if (felt && d < FEEL) { w.mode = 'hunt'; w.lost = 0; ctx.warn(); sfx('boom'); }
        else if (Math.hypot(w.tx - w.x, w.ty - w.y) < 14) roamTo(w);
      } else if (w.mode === 'hunt') {
        w.lost = felt ? 0 : w.lost + dt;
        if (felt) { w.tx = px; w.ty = py; }
        if (w.lost > 2.5 || d > LOSE || safe) { w.mode = 'roam'; roamTo(w); }
        else if (felt && d < LUNGE_AT) { w.mode = 'lunge'; w.t = LUNGE_T; w.a = Math.atan2(py - w.y, px - w.x); w.gape = 1; sfx('boom'); }
      } else if ((w.t -= dt) <= 0) {
        if (w.mode === 'lunge') { w.mode = 'sink'; w.t = 3.5; w.tx = w.x + Math.cos(w.a) * 50; w.ty = Math.min(deep, groundAt(w.x) + 120); }
        else { w.mode = 'roam'; w.hp = HP; roamTo(w); }
      }
      if (w.mode === 'hunt' || w.mode === 'lunge') {
        api.near = Math.max(api.near, 1 - d / FEEL);
        if (w.mode === 'lunge') w.gape = 1;
        if (!safe && Math.abs(px - w.x) < 7 && Math.abs(py - w.y) < 8) {
          w.mode = 'sink'; w.t = 20; w.tx = w.x; w.ty = Math.min(deep, groundAt(w.x) + 160);
          ctx.swallow();
          continue;
        }
      }
      // steer for where it is going (a lunge goes straight), with a slow side-to-side wind in the body
      const v = w.mode === 'lunge' ? LUNGE_V : w.mode === 'hunt' ? HUNT_V : w.mode === 'sink' ? 30 : ROAM_V;
      if (w.mode !== 'lunge') {
        const want = Math.atan2(w.ty - w.y, w.tx - w.x), turn = (w.mode === 'hunt' ? 3.4 : 1.5) * dt;
        w.a += Math.max(-turn, Math.min(turn, Math.atan2(Math.sin(want - w.a), Math.cos(want - w.a))));
      }
      const wind = w.mode === 'lunge' ? 0 : Math.sin(w.wob) * (w.mode === 'hunt' ? 0.18 : 0.4);
      w.x += Math.cos(w.a + wind) * v * dt; w.y += Math.sin(w.a + wind) * v * dt;
      // it stays in the ground: only a lunge takes its head out into the air, and not far
      w.x = Math.max(20, Math.min(TW * 8 - 20, w.x));
      const top = groundAt(w.x) + (w.mode === 'lunge' ? -BREACH : 4);
      if (w.y < top) { w.y = top; if (w.mode !== 'lunge' && Math.sin(w.a) < 0) w.a = Math.cos(w.a) < 0 ? Math.PI : 0; }
      if (w.y > deep) { w.y = deep; w.a = Math.cos(w.a) < 0 ? Math.PI : 0; }
      const last = w.trail[0];
      if (Math.hypot(w.x - last.x, w.y - last.y) >= 2) { w.trail.unshift({ x: w.x, y: w.y }); w.trail.length = Math.min(w.trail.length, SEGS * GAP + 2); }
      // the ground heaves above a hunting worm that is close under it
      if (w.mode !== 'roam' && w.y < groundAt(w.x) + 26 && Math.random() < dt * 14) ctx.puff(w.x + (Math.random() - 0.5) * 12, groundAt(w.x) - 1, 1, PAL.s, 30);
    }
  }

  /** A zapper shot at (x, y): it stings. Enough of them and the worm gives up and sinks away for a while. */
  function hit(x: number, y: number, dmg: number): boolean {
    for (const w of worms) {
      const on = w.trail.some((p, i) => i % GAP === 0 && Math.hypot(p.x - x, p.y - y) < 7);
      if (!on) continue;
      w.hp -= dmg; w.stun = 0.4;
      if (w.hp <= 0) { w.hp = HP; w.mode = 'sink'; w.t = 25; w.tx = w.x; w.ty = Math.min(deep, groundAt(w.x) + 170); }
      return true;
    }
    return false;
  }

  const disc = (cx: number, cy: number, rad: number, c: string) => {
    for (let dy = -rad; dy <= rad; dy++) { const hw = Math.round(Math.sqrt(rad * rad - dy * dy)); rect(cx - hw, cy + dy, hw * 2 + 1, 1, c); }
  };
  function draw(camX: number, camY: number, time: number, W: number, H: number) {
    const [c1, c2] = COLOURS[def.type] ?? COLOURS.barren;
    for (const w of worms) {
      if (w.x - camX < -90 || w.x - camX > W + 90 || w.y - camY < -90 || w.y - camY > H + 90) continue;
      if (w.stun > 0 && Math.floor(time * 14) % 2) continue;
      // body: fat behind the head, thinning to the tail. Dark edge first, then the rings, so the segments run together
      const segs: [number, number, number][] = [];
      for (let i = SEGS; i >= 1; i--) { const p = w.trail[Math.min(w.trail.length - 1, i * GAP)]; segs.push([Math.round(p.x - camX), Math.round(p.y - camY), i > SEGS - 2 ? 2 : i > SEGS - 4 ? 3 : i > SEGS - 6 ? 4 : 5]); }
      const hx = Math.round(w.x - camX), hy = Math.round(w.y - camY);
      for (const [x, y, rad] of segs) disc(x, y, rad + 1, PAL.k);
      disc(hx, hy, 7, PAL.k);
      segs.forEach(([x, y, rad], i) => { disc(x, y, rad, i % 2 ? c1 : c2); if (rad > 2) rect(x - 1, y - rad + 1, 2, 1, PAL.w); });
      disc(hx, hy, 6, c1);
      // the mouth: a dark ring of teeth at the front, wide open in a lunge
      const mr = w.gape > 0.3 ? 4 : 2, mx = Math.round(hx + Math.cos(w.a) * (7 - mr)), my = Math.round(hy + Math.sin(w.a) * (7 - mr));
      disc(mx, my, mr, PAL.r); disc(mx, my, mr - 1, PAL.k);
      for (let k = 0; k < 4; k++) { const ta = w.a + Math.PI / 4 + (k * Math.PI) / 2; rect(Math.round(mx + Math.cos(ta) * mr), Math.round(my + Math.sin(ta) * mr), 1, 1, PAL.w); }
    }
  }
  return api;
}

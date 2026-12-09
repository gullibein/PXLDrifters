// Low-res pixel renderer: integer-scaled canvas, bitmap font, sprite helpers, tiny immediate-mode UI.
import { mouse, input, pressed, consumeTouch } from './input';

export const PAL = {
  k: '#1a1c2c', p: '#5d275d', r: '#b13e53', o: '#ef7d57', y: '#ffcd75', l: '#a7f070',
  g: '#38b764', t: '#257179', n: '#29366f', b: '#3b5dc9', c: '#41a6f6', a: '#73eff7',
  w: '#f4f4f4', s: '#94b0c2', d: '#566c86', e: '#333c57', P: '#ff77a8', B: '#8b5a3c', T: '#c28b5a',
} as const;

export const canvas = document.getElementById('game') as HTMLCanvasElement;
export const g = canvas.getContext('2d')!;
export const view = { w: 320, h: 180, scale: 2 };

/**
 * Size the canvas: one grid of game pixels for the whole game, the same on every screen,
 * with each game pixel a whole number of real screen pixels.
 *
 * Normally the view is at least 320x180. On a small upright screen (a phone held in
 * portrait) that would make the pixels tiny, so there the view is narrower - at least
 * 180 wide and 300 tall - with pixels about two screen points across. Every screen and
 * panel has a layout for that narrow view (see `narrow()`); nothing changes resolution.
 */
export function resize() {
  const dpr = window.devicePixelRatio || 1;
  const W = window.innerWidth, H = window.innerHeight;
  let s = Math.max(1, Math.floor(Math.min((W * dpr) / 320, (H * dpr) / 180)));
  if (s / dpr < 2) s = Math.max(s, Math.min(Math.floor((W * dpr) / 180), Math.floor((H * dpr) / 300), Math.ceil(2 * dpr)));
  view.scale = s / dpr;
  view.w = Math.ceil((W * dpr) / s);
  view.h = Math.ceil((H * dpr) / s);
  canvas.width = view.w;
  canvas.height = view.h;
  canvas.style.width = view.w * view.scale + 'px';
  canvas.style.height = view.h * view.scale + 'px';
  g.imageSmoothingEnabled = false;
}

/** True when the view is the narrow, tall one used on upright phones: panels stack their contents instead of spreading them out. */
export const narrow = () => view.w < 320;

export function mk(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  x.imageSmoothingEnabled = false;
  return [c, x];
}

/** Build a sprite from rows of palette letters ('.' = transparent). */
export function sprite(rows: string[], map: Record<string, string> = {}): HTMLCanvasElement {
  const [c, x] = mk(rows[0].length, rows.length);
  for (let j = 0; j < rows.length; j++)
    for (let i = 0; i < rows[j].length; i++) {
      const ch = rows[j][i];
      if (ch === '.' || ch === ' ') continue;
      x.fillStyle = map[ch] || (PAL as Record<string, string>)[ch] || '#f0f';
      x.fillRect(i, j, 1, 1);
    }
  return c;
}

export function flipX(src: HTMLCanvasElement): HTMLCanvasElement {
  const [c, x] = mk(src.width, src.height);
  x.translate(src.width, 0);
  x.scale(-1, 1);
  x.drawImage(src, 0, 0);
  return c;
}

export function rect(x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function outline(x: number, y: number, w: number, h: number, c: string) {
  rect(x, y, w, 1, c);
  rect(x, y + h - 1, w, 1, c);
  rect(x, y, 1, h, c);
  rect(x + w - 1, y, 1, h, c);
}

export function draw(img: HTMLCanvasElement, x: number, y: number) {
  g.drawImage(img, Math.round(x), Math.round(y));
}

/** A quarter turn clockwise, pixel for pixel. */
export function turn90(src: HTMLCanvasElement): HTMLCanvasElement {
  const w = src.width, h = src.height, [c, x] = mk(h, w);
  const from = src.getContext('2d')!.getImageData(0, 0, w, h), to = x.createImageData(h, w);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const s = (j * w + i) * 4, d = (i * h + (h - 1 - j)) * 4;
      for (let k = 0; k < 4; k++) to.data[d + k] = from.data[s + k];
    }
  x.putImageData(to, 0, 0);
  return c;
}

const rotCache = new WeakMap<HTMLCanvasElement, Map<number, HTMLCanvasElement>>();
/**
 * A sprite turned clockwise by `ang`, rounded to one of `steps` directions, and kept as crisp pixel art:
 * every new pixel takes the colour that most of it lands on (no blending, no new colours, no holes).
 * Quarter turns are exact copies. Results are remembered, so each sprite is only ever turned once per direction.
 */
export function rotated(img: HTMLCanvasElement, ang: number, steps = 32): HTMLCanvasElement {
  const idx = ((Math.round((ang / (Math.PI * 2)) * steps) % steps) + steps) % steps;
  if (idx === 0) return img;
  let byIdx = rotCache.get(img);
  if (!byIdx) rotCache.set(img, (byIdx = new Map()));
  const key = idx * 1000 + steps;
  let out = byIdx.get(key);
  if (out) return out;
  if ((idx * 4) % steps === 0) {
    out = img;
    for (let k = 0; k < (idx * 4) / steps; k++) out = turn90(out);
  } else {
    const w = img.width, h = img.height, a = (idx / steps) * Math.PI * 2, cos = Math.cos(a), sin = Math.sin(a);
    let D = Math.ceil(Math.hypot(w, h));
    if ((D - w) % 2) D++; // keep the middle of the sprite on the same half-pixel as before
    const src = new Uint32Array(img.getContext('2d')!.getImageData(0, 0, w, h).data.buffer);
    const [c, x] = mk(D, D), dst = x.createImageData(D, D), px = new Uint32Array(dst.data.buffer);
    const S = 4, votes = new Map<number, number>();
    for (let dy = 0; dy < D; dy++)
      for (let dx = 0; dx < D; dx++) {
        votes.clear();
        let clear = 0;
        for (let sy = 0; sy < S; sy++)
          for (let sx = 0; sx < S; sx++) {
            const qx = dx + (sx + 0.5) / S - D / 2, qy = dy + (sy + 0.5) / S - D / 2;
            const ix = Math.floor(qx * cos + qy * sin + w / 2), iy = Math.floor(-qx * sin + qy * cos + h / 2);
            const col = ix >= 0 && ix < w && iy >= 0 && iy < h ? src[iy * w + ix] : 0;
            if (col >>> 24 === 0) clear++;
            else votes.set(col, (votes.get(col) ?? 0) + 1);
          }
        if (clear * 2 >= S * S) continue;
        let best = 0, n = 0;
        for (const [col, m] of votes) if (m > n) { best = col; n = m; }
        px[dy * D + dx] = best;
      }
    x.putImageData(dst, 0, 0);
    out = c;
  }
  byIdx.set(key, out);
  return out;
}

const smallCache = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
/**
 * A sprite at about three quarters of its size, for the battle screen - still crisp pixel art: every new pixel
 * takes the colour that most of it covers (no blending, no new colours). Remembered.
 */
export function small(img: HTMLCanvasElement): HTMLCanvasElement {
  let out = smallCache.get(img);
  if (out) return out;
  const w = img.width, h = img.height, k = 0.74;
  let nw = Math.round(w * k), nh = Math.round(h * k);
  if ((nw - w) % 2) nw++; // (the middle of the sprite stays on the middle pixel)
  if ((nh - h) % 2) nh++;
  const src = new Uint32Array(img.getContext('2d')!.getImageData(0, 0, w, h).data.buffer);
  const [c, x] = mk(nw, nh), dst = x.createImageData(nw, nh), px = new Uint32Array(dst.data.buffer);
  const S = 6, votes = new Map<number, number>();
  for (let dy = 0; dy < nh; dy++)
    for (let dx = 0; dx < nw; dx++) {
      votes.clear();
      let solid = 0;
      for (let sy = 0; sy < S; sy++)
        for (let sx = 0; sx < S; sx++) {
          const ix = Math.floor(((dx + (sx + 0.5) / S - nw / 2) / k) + w / 2), iy = Math.floor(((dy + (sy + 0.5) / S - nh / 2) / k) + h / 2);
          const col = ix >= 0 && ix < w && iy >= 0 && iy < h ? src[iy * w + ix] : 0;
          if (col >>> 24) { solid++; votes.set(col, (votes.get(col) ?? 0) + 1); }
        }
      if (solid * 2.2 < S * S) continue;
      let best = 0, n = 0;
      for (const [col, m] of votes) if (m > n) { best = col; n = m; }
      px[dy * nw + dx] = best;
    }
  x.putImageData(dst, 0, 0);
  smallCache.set(img, (out = c));
  return out;
}
const ghostCache = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
/**
 * A cloaked ship: only every other pixel of the sprite, in one dark tone - the shape is just about there to be
 * seen by whoever knows where to look. Remembered.
 */
export function ghost(img: HTMLCanvasElement): HTMLCanvasElement {
  let out = ghostCache.get(img);
  if (out) return out;
  const w = img.width, h = img.height, src = new Uint32Array(img.getContext('2d')!.getImageData(0, 0, w, h).data.buffer);
  const [c, x] = mk(w, h);
  x.fillStyle = '#566c86';
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (src[j * w + i] >>> 24 && (i + j) % 2 === 0) x.fillRect(i, j, 1, 1);
  ghostCache.set(img, (out = c));
  return out;
}

const bigCache = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
/**
 * A sprite at twice the size, for the close-up battle view - redrawn as pixel art, not just doubled: corners
 * and diagonals are filled in so edges stay one pixel fine (the Scale2x rule). No new colours. Remembered.
 */
export function big(img: HTMLCanvasElement): HTMLCanvasElement {
  let out = bigCache.get(img);
  if (out) return out;
  const w = img.width, h = img.height, src = new Uint32Array(img.getContext('2d')!.getImageData(0, 0, w, h).data.buffer);
  const [c, x] = mk(w * 2, h * 2), dst = x.createImageData(w * 2, h * 2), px = new Uint32Array(dst.data.buffer);
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= w || j >= h ? 0 : src[j * w + i]);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const P = at(i, j), A = at(i, j - 1), B = at(i + 1, j), C = at(i - 1, j), D = at(i, j + 1), o = j * 2 * w * 2 + i * 2;
      px[o] = C === A && C !== D && A !== B ? A : P;
      px[o + 1] = A === B && A !== C && B !== D ? B : P;
      px[o + w * 2] = D === C && D !== B && C !== A ? C : P;
      px[o + w * 2 + 1] = B === D && B !== A && D !== C ? D : P;
    }
  x.putImageData(dst, 0, 0);
  bigCache.set(img, (out = c));
  return out;
}

/** Draw a sprite centred on (x, y), turned clockwise by `ang` (see `rotated`). */
export function drawRot(img: HTMLCanvasElement, x: number, y: number, ang: number, steps = 32) {
  const r = rotated(img, ang, steps);
  g.drawImage(r, Math.round(x - r.width / 2), Math.round(y - r.height / 2));
}

// ---------------------------------------------------------------- bitmap fonts
// The game's words are set in MICRO, a 3x5 font with square corners. The older 5x7 font below is kept for
// the big scaled-up letters of the title.
const CHARS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,!?:;\'"-+/()%*=<>[]#$&_^{}|~';
// prettier-ignore
const BIG_GLYPHS: number[][] = [
  [0,0,0,0,0,0,0],
  [0x0e,0x11,0x11,0x1f,0x11,0x11,0x11],[0x1e,0x11,0x11,0x1e,0x11,0x11,0x1e],[0x0e,0x11,0x10,0x10,0x10,0x11,0x0e],
  [0x1e,0x11,0x11,0x11,0x11,0x11,0x1e],[0x1f,0x10,0x10,0x1e,0x10,0x10,0x1f],[0x1f,0x10,0x10,0x1e,0x10,0x10,0x10],
  [0x0e,0x11,0x10,0x17,0x11,0x11,0x0f],[0x11,0x11,0x11,0x1f,0x11,0x11,0x11],[0x0e,0x04,0x04,0x04,0x04,0x04,0x0e],
  [0x07,0x02,0x02,0x02,0x02,0x12,0x0c],[0x11,0x12,0x14,0x18,0x14,0x12,0x11],[0x10,0x10,0x10,0x10,0x10,0x10,0x1f],
  [0x11,0x1b,0x15,0x15,0x11,0x11,0x11],[0x11,0x19,0x15,0x13,0x11,0x11,0x11],[0x0e,0x11,0x11,0x11,0x11,0x11,0x0e],
  [0x1e,0x11,0x11,0x1e,0x10,0x10,0x10],[0x0e,0x11,0x11,0x11,0x15,0x12,0x0d],[0x1e,0x11,0x11,0x1e,0x14,0x12,0x11],
  [0x0f,0x10,0x10,0x0e,0x01,0x01,0x1e],[0x1f,0x04,0x04,0x04,0x04,0x04,0x04],[0x11,0x11,0x11,0x11,0x11,0x11,0x0e],
  [0x11,0x11,0x11,0x11,0x11,0x0a,0x04],[0x11,0x11,0x11,0x15,0x15,0x1b,0x11],[0x11,0x11,0x0a,0x04,0x0a,0x11,0x11],
  [0x11,0x11,0x0a,0x04,0x04,0x04,0x04],[0x1f,0x01,0x02,0x04,0x08,0x10,0x1f],
  [0x0e,0x11,0x13,0x15,0x19,0x11,0x0e],[0x04,0x0c,0x04,0x04,0x04,0x04,0x0e],[0x0e,0x11,0x01,0x02,0x04,0x08,0x1f],
  [0x1f,0x02,0x04,0x02,0x01,0x11,0x0e],[0x02,0x06,0x0a,0x12,0x1f,0x02,0x02],[0x1f,0x10,0x1e,0x01,0x01,0x11,0x0e],
  [0x06,0x08,0x10,0x1e,0x11,0x11,0x0e],[0x1f,0x01,0x02,0x04,0x08,0x08,0x08],[0x0e,0x11,0x11,0x0e,0x11,0x11,0x0e],
  [0x0e,0x11,0x11,0x0f,0x01,0x02,0x0c],
  [0,0,0,0,0,0x0c,0x0c],[0,0,0,0,0x0c,0x04,0x08],[0x04,0x04,0x04,0x04,0x04,0,0x04],[0x0e,0x11,0x01,0x02,0x04,0,0x04],
  [0,0x0c,0x0c,0,0x0c,0x0c,0],[0,0x0c,0x0c,0,0x0c,0x04,0x08],[0x04,0x04,0x08,0,0,0,0],[0x0a,0x0a,0x0a,0,0,0,0],
  [0,0,0,0x1f,0,0,0],[0,0x04,0x04,0x1f,0x04,0x04,0],[0,0x01,0x02,0x04,0x08,0x10,0],
  [0x02,0x04,0x08,0x08,0x08,0x04,0x02],[0x08,0x04,0x02,0x02,0x02,0x04,0x08],[0x18,0x19,0x02,0x04,0x08,0x13,0x03],
  [0,0x04,0x15,0x0e,0x15,0x04,0],[0,0,0x1f,0,0x1f,0,0],[0x02,0x04,0x08,0x10,0x08,0x04,0x02],[0x08,0x04,0x02,0x01,0x02,0x04,0x08],
  [0x0e,0x08,0x08,0x08,0x08,0x08,0x0e],[0x0e,0x02,0x02,0x02,0x02,0x02,0x0e],[0x0a,0x0a,0x1f,0x0a,0x1f,0x0a,0x0a],
  [0x04,0x0f,0x14,0x0e,0x05,0x1e,0x04],[0x0c,0x12,0x14,0x08,0x15,0x12,0x0d],[0,0,0,0,0,0,0x1f],
  [0x04,0x0e,0x15,0x04,0x04,0x04,0x04], // ^ up arrow
  [0,0x0a,0x1f,0x1f,0x0e,0x04,0],       // { heart
  [0x04,0x04,0x1f,0x0e,0x0a,0x11,0],    // } star
  [0x02,0x04,0x0c,0x1f,0x06,0x04,0x08], // | bolt
  [0,0x04,0x0e,0x1f,0x0e,0x04,0],       // ~ credit gem
];
/** MICRO: one glyph per character of CHARS, five rows of three pixels each (bit 4 is the left-hand pixel). `{` is a heart, `~` the credit gem, `|` a bolt. */
// prettier-ignore
const GLYPHS: number[][] = [
  [0,0,0,0,0],[7,5,7,5,5],[6,5,6,5,7],[7,4,4,4,7],[6,5,5,5,6],[7,4,6,4,7],[7,4,6,4,4],[7,4,5,5,7],
  [5,5,7,5,5],[7,2,2,2,7],[1,1,1,5,7],[5,5,6,5,5],[4,4,4,4,7],[5,7,7,5,5],[6,5,5,5,5],[7,5,5,5,7],
  [7,5,7,4,4],[7,5,5,7,1],[7,5,6,5,5],[7,4,7,1,7],[7,2,2,2,2],[5,5,5,5,7],[5,5,5,5,2],[5,5,7,7,5],
  [5,5,2,5,5],[5,5,7,2,2],[7,1,2,4,7],[2,5,5,5,2],[2,6,2,2,7],[7,1,7,4,7],[7,1,3,1,7],[5,5,7,1,1],
  [7,4,7,1,7],[7,4,7,5,7],[7,1,1,1,1],[7,5,7,5,7],[7,5,7,1,7],[0,0,0,0,2],[0,0,0,2,4],[2,2,2,0,2],
  [7,1,2,0,2],[0,2,0,2,0],[0,2,0,2,4],[2,2,0,0,0],[5,5,0,0,0],[0,0,7,0,0],[0,2,7,2,0],[1,1,2,4,4],
  [2,4,4,4,2],[2,1,1,1,2],[5,1,2,4,5],[0,5,2,5,0],[0,7,0,7,0],[1,2,4,2,1],[4,2,1,2,4],[6,4,4,4,6],
  [3,1,1,1,3],[5,7,5,7,5],[3,6,7,3,6],[2,5,2,5,3],[0,0,0,0,7],[2,7,2,2,2],[5,7,7,2,0],[2,7,2,5,0],
  [1,2,7,2,4],[0,2,7,2,0],
];
/** how far one character is from the next, how tall the letters are, and how far one line of words is below the last */
export const FW = 4, FH = 5, LH = 7;
const CHAR_IX: Record<string, number> = {};
for (let i = 0; i < CHARS.length; i++) CHAR_IX[CHARS[i]] = i;
const fontCache = new Map<string, HTMLCanvasElement>();

function atlas(cache: Map<string, HTMLCanvasElement>, glyphs: number[][], gw: number, gh: number, color: string): HTMLCanvasElement {
  let a = cache.get(color);
  if (a) return a;
  const [c, x] = mk(CHARS.length * (gw + 1), gh);
  x.fillStyle = color;
  for (let i = 0; i < glyphs.length; i++)
    for (let r = 0; r < gh; r++)
      for (let b = 0; b < gw; b++) if (glyphs[i][r] & ((1 << (gw - 1)) >> b)) x.fillRect(i * (gw + 1) + b, r, 1, 1);
  cache.set(color, c);
  return c;
}
const bigCacheFont = new Map<string, HTMLCanvasElement>();
const fontAtlas = (color: string) => atlas(fontCache, GLYPHS, 3, FH, color);

export function textW(s: string): number {
  return s.length * FW - 1;
}

// Panels drawn so far in the current mode's draw call. Text anchored inside a panel is
// never allowed past that panel's edges: it is cut short with ".." as a last resort.
// Anything that had to be cut is recorded in `overflow` so tests can flag it for a real fix.
const panels: { x: number; y: number; w: number; h: number }[] = [];
export const overflow = new Set<string>();
export function resetPanels() {
  panels.length = 0;
}
function fit(s: string, avail: number): string {
  const max = Math.floor((avail + 1) / FW);
  if (s.length <= max) return s;
  overflow.add(s);
  return max < 3 ? s.slice(0, Math.max(0, max)) : s.slice(0, max - 2) + '..';
}

/** align: 0 left, 1 centre, 2 right */
export function text(s: string, x: number, y: number, color: string = PAL.w, align = 0, shadow = false) {
  s = String(s).toUpperCase();
  x = Math.round(x);
  y = Math.round(y);
  for (let i = panels.length - 1; i >= 0; i--) {
    const p = panels[i];
    if (x < p.x || x > p.x + p.w || y < p.y || y >= p.y + p.h) continue;
    const L = p.x + 3, R = p.x + p.w - 3;
    s = fit(s, align === 0 ? R - x : align === 2 ? x - L : 2 * Math.min(x - L, R - x));
    break;
  }
  if (align === 1) x -= Math.floor(textW(s) / 2);
  else if (align === 2) x -= textW(s);
  if (shadow) text(s, x + 1, y + 1, PAL.k);
  const a = fontAtlas(color);
  for (let i = 0; i < s.length; i++) {
    const ix = CHAR_IX[s[i]];
    if (ix) g.drawImage(a, ix * FW, 0, 3, FH, x + i * FW, y + 1, 3, FH); // (y is the top of a 7-high slot: the letters sit one pixel down in it)
  }
}

/** Centred text that is nudged sideways rather than running off the edge of the view. */
export function textMid(s: string, x: number, y: number, color: string = PAL.w, shadow = false) {
  const w = textW(String(s));
  text(s, Math.max(2, Math.min(view.w - w - 2, Math.round(x - w / 2))), y, color, 0, shadow);
}

/** Chunky scaled text for titles. */
export function bigText(s: string, x: number, y: number, color: string, scale: number) {
  s = String(s).toUpperCase();
  const a = atlas(bigCacheFont, BIG_GLYPHS, 5, 7, color);
  for (let i = 0; i < s.length; i++) {
    const ix = CHAR_IX[s[i]];
    if (ix) g.drawImage(a, ix * 6, 0, 5, 7, Math.round(x) + i * 6 * scale, Math.round(y), 5 * scale, 7 * scale);
  }
}

export function wrap(s: string, maxW: number): string[] {
  const maxC = Math.max(4, Math.floor((maxW + 1) / FW));
  const out: string[] = [];
  for (const para of s.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      if (line.length + word.length + (line ? 1 : 0) > maxC) {
        out.push(line);
        line = word;
      } else line += (line ? ' ' : '') + word;
    }
    out.push(line);
  }
  return out;
}

export function textWrap(s: string, x: number, y: number, maxW: number, color: string = PAL.w): number {
  const lines = wrap(s, maxW);
  lines.forEach((l, i) => text(l, x, y + i * LH, color));
  return lines.length * LH;
}

// ---------------------------------------------------------------- immediate-mode UI
export function panel(x: number, y: number, w: number, h: number, title?: string) {
  panels.push({ x, y, w, h });
  rect(x + 1, y + 1, w, h, 'rgba(0,0,0,0.35)');
  rect(x, y, w, h, PAL.k);
  outline(x, y, w, h, PAL.d);
  outline(x + 1, y + 1, w - 2, h - 2, PAL.e);
  if (title) {
    rect(x + 2, y + 2, w - 4, 11, PAL.n);
    text(title, x + 6, y + 4, PAL.y);
  }
}

/**
 * ui.enabled - false while drawing a screen that another screen covers, so only the top one takes input.
 * ui.nav     - a panel sets this while it draws: its buttons can then be picked with the arrow keys.
 * ui.miss    - the direction pushed this frame when there was nothing further that way (lists use it to scroll).
 * ui.kbNav   - the focus was last moved with the arrow keys.
 * ui.spaceReserved - a panel that keeps Space for itself (battle pause) unless the arrows are in use.
 */
export const ui = { enabled: true, nav: false, miss: '', kbNav: false, spaceReserved: false, overButton: false };
interface Zone { x: number; y: number; w: number; h: number; def: boolean }
let zones: Zone[] = [], prevZones: Zone[] = [], focus: Zone | null = null, act = false;
let grab = false; // the next thing drawn that can take the focus, takes it (see focusNext)
/** Put the keyboard focus on whatever pressable thing is drawn next - e.g. the first button of a tab just opened. */
export function focusNext() { grab = true; }
const sameZone = (a: Zone, x: number, y: number, w: number, h: number) => a.x === x && a.y === y && a.w === w && a.h === h;

/** Once per frame, before drawing: move the keyboard focus using the zones drawn last frame. */
export function uiBegin() {
  prevZones = zones;
  zones = [];
  ui.miss = '';
  ui.overButton = false;
  act = false;
  grab = false;
  const spaceReserved = ui.spaceReserved;
  ui.spaceReserved = false;
  if (mouse.moved || mouse.clicked) ui.kbNav = false;
  if (!prevZones.length) { focus = null; return; }
  const f0 = focus;
  if (!f0 || !prevZones.some((z) => sameZone(z, f0.x, f0.y, f0.w, f0.h))) focus = prevZones.find((z) => z.def) ?? prevZones[0];
  if (mouse.moved) for (let i = prevZones.length - 1; i >= 0; i--) { const z = prevZones[i]; if (hover(z.x, z.y, z.w, z.h)) { focus = z; break; } }
  if (!input.kb || !focus) return;
  const dir = pressed('ArrowLeft') ? [-1, 0, 'left'] as const : pressed('ArrowRight') ? [1, 0, 'right'] as const : pressed('ArrowUp') ? [0, -1, 'up'] as const : pressed('ArrowDown') ? [0, 1, 'down'] as const : null;
  if (dir) {
    ui.kbNav = true;
    const f = focus, fx = f.x + f.w / 2, fy = f.y + f.h / 2;
    let best: Zone | null = null, bestScore = 1e9, inLine = false;
    for (const z of prevZones) {
      const dx = z.x + z.w / 2 - fx, dy = z.y + z.h / 2 - fy;
      const along = dx * dir[0] + dy * dir[1], across = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]);
      if (along < 1) continue; // must actually lie in that direction
      // Something straight across from the focus (in the same row for left/right, the same column for up/down)
      // always beats something off to one side, however near: left of a button is the button to its left.
      const shared = dir[0] ? Math.min(z.y + z.h, f.y + f.h) - Math.max(z.y, f.y) : Math.min(z.x + z.w, f.x + f.w) - Math.max(z.x, f.x);
      const straight = shared >= Math.min(dir[0] ? z.h : z.w, dir[0] ? f.h : f.w) * 0.5;
      if (inLine && !straight) continue;
      const score = straight ? along + across * 0.01 : along + across * 3;
      if ((straight && !inLine) || score < bestScore) { bestScore = score; best = z; inLine = straight; }
    }
    if (best) focus = best;
    else ui.miss = dir[2];
  }
  act = pressed('Enter', 'NumpadEnter') || (pressed('Space') && (ui.kbNav || !spaceReserved));
}

/** Is the keyboard focus on something inside this rectangle? */
export function focused(x: number, y: number, w: number, h: number): boolean {
  if (!input.kb || !ui.nav || !focus) return false;
  const cx = focus.x + focus.w / 2, cy = focus.y + focus.h / 2;
  return cx >= x && cx < x + w && cy >= y && cy < y + h;
}
/** Pointed at by the mouse or by the keyboard focus - for tips. */
export const hot = (x: number, y: number, w: number, h: number) => (ui.enabled && hover(x, y, w, h)) || focused(x, y, w, h);

export function hover(x: number, y: number, w: number, h: number): boolean {
  return mouse.x >= x && mouse.x < x + w && mouse.y >= y && mouse.y < y + h;
}

/**
 * Anything that can be pushed: true when it is clicked, or when it has the keyboard focus and
 * Enter/Space is pressed. Buttons, battle rooms, crew chips and map stars all go through this.
 */
export function press(x: number, y: number, w: number, h: number, def = false): boolean {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  if (!ui.enabled) return false;
  if (hover(x, y, w, h)) ui.overButton = true; // the pixel cursor lights up over anything pressable
  if (ui.nav) {
    zones.push({ x, y, w, h, def });
    if (grab) { grab = false; focus = { x, y, w, h, def }; act = false; } // (and the key that got us here does not also press it)
    if (input.kb && focus && sameZone(focus, x, y, w, h)) {
      outline(x - 1, y - 1, w + 2, h + 2, PAL.y);
      if (act) { act = false; return true; }
    }
  }
  return clicked(x, y, w, h);
}

/**
 * A place the keyboard focus can rest on that does nothing when pressed: a greyed-out button. Letting the
 * focus pass over these keeps the arrow keys moving in straight lines through a grid of buttons.
 */
export function rest(x: number, y: number, w: number, h: number) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  if (!ui.enabled || !ui.nav) return;
  zones.push({ x, y, w, h, def: false });
  if (grab) { grab = false; focus = { x, y, w, h, def: false }; }
  if (input.kb && focus && sameZone(focus, x, y, w, h)) outline(x - 1, y - 1, w + 2, h + 2, PAL.y);
}

export function clicked(x: number, y: number, w: number, h: number): boolean {
  if (!ui.enabled) return false;
  if (mouse.clicked && hover(x, y, w, h)) {
    mouse.clicked = false;
    consumeTouch();
    return true;
  }
  return false;
}

export function button(x: number, y: number, w: number, h: number, label: string, o: { off?: boolean; on?: boolean; color?: string; def?: boolean; danger?: boolean } = {}): boolean {
  const hot = !o.off && ui.enabled && (hover(x, y, w, h) || (ui.nav && input.kb && !!focus && sameZone(focus, Math.round(x), Math.round(y), Math.round(w), Math.round(h))));
  // (danger: a red button, for things that cost you something)
  rect(x, y, w, h, o.off ? PAL.e : o.danger ? (hot ? PAL.o : PAL.r) : o.on ? PAL.t : hot ? PAL.b : PAL.n);
  outline(x, y, w, h, o.off ? PAL.d : o.danger ? (hot ? PAL.w : PAL.o) : hot || o.on ? PAL.a : PAL.c);
  text(fit(String(label).toUpperCase(), w - 3), x + w / 2, y + Math.floor((h - 7) / 2), o.off ? PAL.d : o.color || PAL.w, 1);
  if (o.off) { rest(x, y, w, h); return false; }
  return press(x, y, w, h, o.def);
}

/** A button whose label wraps onto extra lines when it is too long for one. Returns whether it was pressed and how tall it came out. */
export function buttonWrap(x: number, y: number, w: number, label: string, o: { off?: boolean; on?: boolean; color?: string; def?: boolean } = {}): { hit: boolean; h: number } {
  const lines = wrap(String(label).toUpperCase(), w - 8), h = lines.length * LH + 6;
  const hit = button(x, y, w, h, '', o);
  lines.forEach((l, i) => text(l, x + w / 2, y + 3 + i * LH, o.off ? PAL.d : o.color || PAL.w, 1));
  return { hit, h };
}

export function bar(x: number, y: number, w: number, h: number, frac: number, color: string, back: string = PAL.e) {
  rect(x, y, w, h, back);
  rect(x, y, Math.round(w * Math.max(0, Math.min(1, frac))), h, color);
}

/** Filled pixel circle (no anti-aliasing) drawn onto any context. */
export function pxCircle(x: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  x.fillStyle = color;
  for (let j = -r; j <= r; j++) {
    const half = Math.floor(Math.sqrt(r * r - j * j) + 0.35);
    x.fillRect(Math.round(cx - half), Math.round(cy + j), half * 2 + 1, 1);
  }
}

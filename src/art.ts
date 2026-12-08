// All artwork is generated in code so the whole game shares one palette and one pixel scale.
import { PAL, sprite, flipX, mk, pxCircle, turn90, rotated } from './core/gfx';
import { hash2, noise2, fbm } from './core/rng';
import { PlanetDef, PlanetType, T, Lifeform, genPlanetMap, MW, MH, REGION, LIFE_COLORS } from './gen';
import { ResId, RES, StructId } from './data';
import { ALIENS } from './aliens';

type Cv = HTMLCanvasElement;
const cache = new Map<string, Cv>();
function memo(key: string, make: () => Cv): Cv {
  let c = cache.get(key);
  if (!c) cache.set(key, (c = make()));
  return c;
}

// ---------------------------------------------------------------- ships (drawn nose-up)
export const shipSprite = () => memo('ship', () => sprite([
  '......w......',
  '.....wsw.....',
  '....wsssw....',
  '....saaas....',
  '...wsacasw...',
  '...ssaaass...',
  '...sssssss...',
  '..wsssssssw..',
  '..sdsssssds..',
  '.rsdsssssdsr.',
  'rrsdsssssdsrr',
  'rr.ddsssdd.rr',
  'r...dd.dd...r',
]));
export const pirateSprite = () => memo('pirate', () => sprite([
  '......r......',
  '.....rpr.....',
  '.....ppp.....',
  'r...ppypp...r',
  'r...pyyyp...r',
  'rp..ppppp..pr',
  'rpppppppppppr',
  'rpppkpppkpppr',
  '.rppkpppkppr.',
  '..rp.ppp.pr..',
  '...r.....r...',
]));
const pirateDiagonal = () => memo('pirateNE', () => sprite([
  '...............',
  '...............',
  '....r..........',
  '...r......rr...',
  '..rp..pppppr...',
  '.rpppppyyyp....',
  '.rppppppyyp....',
  '.rppkppppyp....',
  '.rpkppppppp....',
  '.r..pppppp.....',
  '...ppppkpp..r..',
  '....p.kppppr...',
  '......ppppr....',
  '.....rrrrr.....',
  '...............',
]));

/**
 * A pirate ship pointing along `heading` (radians, 0 = right, clockwise). It is drawn by hand in eight
 * directions; in between, the nearest drawing is turned by a small step (never more than 22.5 degrees),
 * so the picture always stays close to a hand-drawn one.
 */
function facing(key: string, up: Cv, diagonal: Cv, heading: number): Cv {
  const eight = Array.from({ length: 8 }, (_, i) => memo(key + i, () => {
    let c = i % 2 ? diagonal : up;
    for (let k = 0; k < Math.floor(i / 2); k++) c = turn90(c);
    return c;
  }));
  const STEPS = 32, idx = ((Math.round(((heading + Math.PI / 2) / (Math.PI * 2)) * STEPS) % STEPS) + STEPS) % STEPS;
  const base = Math.floor((idx + 1) / 4) % 8, extra = idx - Math.floor((idx + 1) / 4) * 4; // -1, 0, 1 or 2 steps past the drawing
  return rotated(eight[base], (extra / STEPS) * Math.PI * 2, STEPS);
}
/** The player's ship (the Trident), drawn turning through its first 45 degrees: pointing up, then every 11.25 degrees clockwise.
 * Each is 23x23 with the ship's middle on the middle pixel. No engine flame is drawn in: that is added only while it thrusts. */
const SHIP_TURN: string[][] = [
  [
    '.......................',
    '.......................',
    '.......................',
    '.......................',
    '.......................',
    '...........w...........',
    '...........s...........',
    '..........wsw..........',
    '..........sas..........',
    '....w.....sas.....w....',
    '....r.....scs.....r....',
    '....r....wsssw....r....',
    '....r...rsssssr...r....',
    '....r..rrsssssrr..r....',
    '....r.rrrsssssrrr.r....',
    '....rrrrrsssssrrrrr....',
    '....prrrrdsssdrrrrp....',
    '....p....ddsdd....p....',
    '..........ddd..........',
    '.......................',
    '.......................',
    '.......................',
    '.......................',
  ],
  [
    '.......................',
    '.......................',
    '.......................',
    '.......................',
    '.......................',
    '............w..........',
    '............s..........',
    '...........wsw.........',
    '....w......sas.........',
    '....r.....sas..........',
    '....r.....scs.....w....',
    '....r...rwsss.....r....',
    '....r..rrssssw....r....',
    '...r.rrrrsssssr...r....',
    '...rrrrrsssssrrr..r....',
    '...prrrrsssssrrrrr.....',
    '...p....dsssdrrrrr.....',
    '........ddsddrrrrp.....',
    '.........ddd.....p.....',
    '.......................',
    '.......................',
    '.......................',
    '.......................',
  ],
  [
    '.......................',
    '.......................',
    '.......................',
    '.......................',
    '.......................',
    '.............w.........',
    '.....w.......s.........',
    '.....r......ws.........',
    '....r......sas.........',
    '....r......sas.........',
    '....r.....scss.........',
    '...r...rrwsss..........',
    '...rrrrrsssssw....w....',
    '..prrrrrsssssr....r....',
    '..p.rrrrsssssrr..r.....',
    '.......dsssssrr..r.....',
    '.......ddsssrrr.r......',
    '........ddddrrrrr......',
    '........dd...rrp.......',
    '...............p.......',
    '.......................',
    '.......................',
    '.......................',
  ],
  [
    '.......................',
    '.......................',
    '.......................',
    '.......................',
    '.......................',
    '......w................',
    '......r.......w........',
    '.....r......wss........',
    '.....r......saw........',
    '....r......sass........',
    '...r...rrwsscs.........',
    '...prrrrrssss..........',
    '..prrrrrsssssw.........',
    '.....rrssssss.....w....',
    '......dssssssr...r.....',
    '......ddssssrr...r.....',
    '......ddsssrrr..r......',
    '.......ddddrrr.r.......',
    '............rrrp.......',
    '.............rp........',
    '.......................',
    '.......................',
    '.......................',
  ],
  [
    '.......................',
    '.......................',
    '.......................',
    '.......................',
    '.......................',
    '.......w...............',
    '......r................',
    '.....r.........w.......',
    '....r.......sws........',
    '...r.......ssaw........',
    '..prrrrrrwsscss........',
    '....rrrrssssss.........',
    '.....rrssssss..........',
    '......dsssssw..........',
    '......dsssssr..........',
    '......dssssrr....w.....',
    '......ddddrrr...r......',
    '..........rrr..r.......',
    '...........rr.r........',
    '............rr.........',
    '............p..........',
    '.......................',
    '.......................',
  ],
];
/** The same ship drawn smaller for the battle screen (17x17), turning the same way. Drawn by hand as well:
 * shrinking the big frames would break its thin wing prongs. */
const SHIP_TURN_SMALL: string[][] = [
  [
    '.................',
    '.................',
    '.................',
    '.................',
    '........w........',
    '........s........',
    '.......sas.......',
    '...w...scs...w...',
    '...r..wsssw..r...',
    '...r.rsssssr.r...',
    '...rrrsssssrrr...',
    '...prrdsssdrrp...',
    '...p...ddd...p...',
    '.................',
    '.................',
    '.................',
    '.................',
  ],
  [
    '.................',
    '.................',
    '.................',
    '.................',
    '.........w.......',
    '........ss.......',
    '...w...sas.......',
    '...r...scs.......',
    '...r..wsss...w...',
    '...r.rssssw..r...',
    '..prrrsssssrrr...',
    '..p..ddsssrrr....',
    '.......dddrrp....',
    '............p....',
    '.................',
    '.................',
    '.................',
  ],
  [
    '.................',
    '.................',
    '.................',
    '.................',
    '.........w.......',
    '....w....s.......',
    '....r...sa.......',
    '...r...scs.......',
    '...rrrwsss.......',
    '..prrssssss..w...',
    '..p.rdssssr..r...',
    '.....ddsssrrr....',
    '......ddddrrr....',
    '...........p.....',
    '.................',
    '.................',
    '.................',
  ],
  [
    '.................',
    '.................',
    '.................',
    '.................',
    '....w............',
    '....r.....w......',
    '...r....sas......',
    '..rrrrwsscs......',
    '..prrrssss.......',
    '....rsssss.......',
    '.....dssssr..w...',
    '.....ddssrr.r....',
    '......dddrrrr....',
    '..........rr.....',
    '..........p......',
    '.................',
    '.................',
  ],
  [
    '.................',
    '.................',
    '.................',
    '.................',
    '.....w...........',
    '....r......w.....',
    '...rr...sas......',
    '..prrrwsscs......',
    '....rssssss......',
    '....dsssss.......',
    '.....dsssw.......',
    '.....ddssr..w....',
    '.......drrrr.....',
    '.........rr......',
    '.........p.......',
    '.................',
    '.................',
  ],
];
/** A square sprite mirrored in its rising diagonal: something pointing up comes out pointing right. */
function mirrorDiagonal(src: Cv): Cv {
  const n = src.width, [c, x] = mk(n, n);
  const from = src.getContext('2d')!.getImageData(0, 0, n, n), to = x.createImageData(n, n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const sI = (j * n + i) * 4, dI = ((n - 1 - i) * n + (n - 1 - j)) * 4;
      for (let k = 0; k < 4; k++) to.data[dI + k] = from.data[sI + k];
    }
  x.putImageData(to, 0, 0);
  return c;
}
/**
 * The player's ship in 32 directions, every one a pixel-for-pixel copy of a hand-drawn frame: the five drawn
 * ones cover 0 to 45 degrees, their mirror images in the diagonal cover 45 to 90, and quarter turns do the rest.
 */
const turnFrames = (key: string, drawn: string[][]) => {
  const eighth = (i: number) => memo(key + 'Turn' + i, () => (i <= 4 ? sprite(drawn[i]) : mirrorDiagonal(sprite(drawn[8 - i]))));
  return Array.from({ length: 32 }, (_, i) => memo(key + 'Dir' + i, () => {
    let c = eighth(i % 8);
    for (let k = 0; k < Math.floor(i / 8); k++) c = turn90(c);
    return c;
  }));
};
const dir32 = (heading: number) => ((Math.round(((heading + Math.PI / 2) / (Math.PI * 2)) * 32) % 32) + 32) % 32;
export const shipFacing = (heading: number) => turnFrames('ship', SHIP_TURN)[dir32(heading)];
/** The ship at its battle-screen size. */
export const shipFacingSmall = (heading: number) => turnFrames('shipSmall', SHIP_TURN_SMALL)[dir32(heading)];
export const pirateFacing = (heading: number) => facing('pirate8', pirateSprite(), pirateDiagonal(), heading);

// ---------------------------------------------------------------- the homing missile: a little rocket
// Drawn by hand pointing up, a little to the right of up, and up-and-right; the other thirteen directions are
// mirror images and quarter turns of those three, so it is never a smeared rotation.
const ROCKET = [
  [
    '....y....',
    '...yyy...',
    '...wws...',
    '...wws...',
    '...wws...',
    '...wws...',
    '..rwwsr..',
    '..r.d.r..',
    '.........',
  ],
  [
    '......y..',
    '.....yy..',
    '....wwy..',
    '....wws..',
    '...wws...',
    '...wws...',
    '.rwws....',
    '..rdsr...',
    '.....r...',
  ],
  [
    '.........',
    '......yy.',
    '....wwyy.',
    '...wwws..',
    '.r.wwss..',
    '..rwss...',
    '...ddr...',
    '....r....',
    '.........',
  ],
];
/** The rocket heading a given way (16 directions). Theirs is in the pirates' colours. */
export function rocketFacing(heading: number, theirs: boolean): Cv {
  const i = ((Math.round(((heading + Math.PI / 2) / (Math.PI * 2)) * 16) % 16) + 16) % 16;
  return memo('rocket' + i + theirs, () => {
    const rows = (k: number) => (theirs ? ROCKET[k].map((r) => r.replace(/w/g, 'P').replace(/s/g, 'p').replace(/y/g, 'r').replace(/d/g, 'k')) : ROCKET[k]);
    let c = i % 4 < 3 ? sprite(rows(i % 4)) : mirrorDiagonal(sprite(rows(1)));
    for (let k = 0; k < Math.floor(i / 4); k++) c = turn90(c);
    return c;
  });
}

export const wreckSprite = () => memo('wreck', () => sprite([
  '....dd.......',
  '...dsed..d...',
  '..dsseed.....',
  '.dssekedd....',
  '.dseeesssd...',
  '..deksssed.d.',
  '...dssseed...',
  '....dseed....',
  '..d..ded.....',
  '......d......',
]));

/** The lander (the ground-exploration vessel), drawn as its left half and mirrored. It stands on its two engine pods; no flames are drawn in. */
const LANDER = [
  '......ss',
  '.....sss',
  '.....saa',
  '.....sac',
  '.....sss',
  '..w..sds',
  '..sd.sds',
  '.wsdssds',
  '.sssssds',
  '.sbsssds',
  '.sbs.sds',
  '.sbs.sss',
  '.dbd.dss',
  '.ded..dd',
].map((r) => r + [...r].reverse().slice(1).join(''));
export const LANDER_W = 15, LANDER_H = LANDER.length;
/** Where its three engines are, as pixels across from its left edge (the flames come out of its underside there). */
export const LANDER_JETS = [2, 7, 12];
export function landerSprite(): Cv {
  return memo('lander', () => sprite(LANDER));
}

export function stationSprite(): Cv {
  return memo('station', () => {
    const [c, x] = mk(44, 44);
    const cx = 22, cy = 22;
    pxCircle(x, cx, cy, 21, PAL.d);
    pxCircle(x, cx, cy, 19, PAL.s);
    pxCircle(x, cx, cy, 16, PAL.e);
    x.globalCompositeOperation = 'destination-out';
    pxCircle(x, cx, cy, 14, '#000');
    x.globalCompositeOperation = 'source-over';
    x.fillStyle = PAL.d;
    x.fillRect(cx - 1, 2, 3, 40); x.fillRect(2, cy - 1, 40, 3);
    pxCircle(x, cx, cy, 8, PAL.s);
    pxCircle(x, cx, cy, 6, PAL.w);
    pxCircle(x, cx, cy, 3, PAL.c);
    x.fillStyle = PAL.a; x.fillRect(cx - 1, cy - 2, 2, 1);
    x.fillStyle = PAL.y;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.26;
      x.fillRect(Math.round(cx + Math.cos(a) * 18), Math.round(cy + Math.sin(a) * 18), 1, 1);
    }
    return c;
  });
}

// ---------------------------------------------------------------- celestial bodies
const PLANET_COLS: Record<PlanetType, string[]> = {
  garden: ['#3b5dc9', '#41a6f6', '#38b764', '#a7f070', '#f4f4f4'],
  desert: ['#b06a48', '#ef7d57', '#ffcd75', '#c28b5a', '#f4d9a0'],
  ice: ['#566c86', '#94b0c2', '#c6e6f2', '#f4f4f4', '#73eff7'],
  lava: ['#1a1c2c', '#333c57', '#b13e53', '#ef7d57', '#ffcd75'],
  toxic: ['#44204a', '#5d275d', '#38b764', '#a7f070', '#7a3a7a'],
  barren: ['#333c57', '#566c86', '#7d8590', '#94b0c2', '#566c86'],
  gas: ['#b06a48', '#ef7d57', '#ffcd75', '#f4d9a0', '#c28b5a'],
};

export function planetSprite(p: PlanetDef): Cv {
  return memo('planet:' + p.id + ':' + p.seed, () => {
    const R = p.radius, size = R * 2 + 5;
    const [c, x] = mk(size, size);
    const cols = PLANET_COLS[p.type], cx = R + 2, cy = R + 2;
    const gasShift = p.type === 'gas' ? Math.floor(hash2(p.seed, 1, 1) * 3) : 0;
    for (let j = -R; j <= R; j++)
      for (let i = -R; i <= R; i++) {
        const d2 = i * i + j * j;
        if (d2 > R * R + R * 0.7) continue;
        let n: number;
        if (p.type === 'gas') n = noise2(p.seed, 0.3 + i / 40, j / 3.2 + noise2(p.seed + 1, i / 9, j / 9));
        else n = fbm(p.seed, i / (R * 0.45) + 9, j / (R * 0.45) + 9, 3);
        let ci = Math.min(3, Math.floor(n * 4.6 + gasShift * 0.3));
        if (p.type === 'garden') ci = n > 0.5 ? (n > 0.62 ? 3 : 2) : n > 0.36 ? 1 : 0;
        if (p.type === 'lava') ci = n > 0.6 ? 3 : n > 0.53 ? 2 : n > 0.3 ? 1 : 0;
        let col = cols[ci];
        // polar caps / clouds
        if ((p.type === 'garden' || p.type === 'ice') && Math.abs(j) > R * 0.78 - n * 4) col = cols[p.type === 'garden' ? 4 : 3];
        if (p.type === 'barren' && hash2(p.seed + 2, Math.floor(i / 3), Math.floor(j / 3)) > 0.9) col = cols[0];
        x.fillStyle = col;
        x.fillRect(cx + i, cy + j, 1, 1);
        // shading: lit from the upper left, dithered terminator
        const lit = (i * 0.6 + j * 0.6) / R;
        if (lit > 0.35 && (lit > 0.6 || (i + j) & 1)) { x.fillStyle = 'rgba(10,10,30,0.42)'; x.fillRect(cx + i, cy + j, 1, 1); }
        else if (lit < -0.75 && (i + j) & 1) { x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(cx + i, cy + j, 1, 1); }
      }
    if (p.atmo !== 'none') {
      x.fillStyle = p.atmo === 'toxic' ? 'rgba(167,240,112,0.5)' : 'rgba(115,239,247,0.5)';
      for (let a = 0; a < 200; a++) {
        const t = (a / 200) * Math.PI * 2;
        x.fillRect(Math.round(cx + Math.cos(t) * (R + 1.5)), Math.round(cy + Math.sin(t) * (R + 1.5)), 1, 1);
      }
    }
    return c;
  });
}

export function starSprite(color: string, R: number): Cv {
  return memo('star:' + color + R, () => {
    const G = R + 22, [c, x] = mk(G * 2 + 1, G * 2 + 1);
    for (let j = -G; j <= G; j++)
      for (let i = -G; i <= G; i++) {
        const d = Math.sqrt(i * i + j * j);
        if (d > G) continue;
        if (d <= R * 0.55) x.fillStyle = '#ffffff';
        else if (d <= R) x.fillStyle = (d > R * 0.8 && (i + j) & 1) || d <= R * 0.8 ? color : '#ffffff';
        else {
          const k = (d - R) / 22; // dithered corona
          if (hash2(7, i, j) < k * 1.2 || (k > 0.3 && (i + j) & 1)) continue;
          x.fillStyle = color;
          x.globalAlpha = 0.5 * (1 - k);
        }
        x.fillRect(G + i, G + j, 1, 1);
        x.globalAlpha = 1;
      }
    return c;
  });
}

export function asteroidSprite(size: number, ore: ResId, variant: number): Cv {
  return memo(`ast:${size}:${ore}:${variant}`, () => {
    const R = [0, 4, 6, 9][size], [c, x] = mk(R * 2 + 3, R * 2 + 3);
    const seed = size * 100 + variant * 7 + ore.length;
    for (let j = -R - 1; j <= R + 1; j++)
      for (let i = -R - 1; i <= R + 1; i++) {
        const ang = Math.atan2(j, i), d = Math.sqrt(i * i + j * j);
        const rr = R * (0.72 + 0.3 * noise2(seed, Math.cos(ang) * 1.5 + 5, Math.sin(ang) * 1.5 + 5));
        if (d > rr) continue;
        const edge = d > rr - 1.2;
        const lit = i + j < -R * 0.4;
        x.fillStyle = edge ? '#4a4050' : lit ? '#9a8c8c' : '#75686e';
        if (!edge && hash2(seed, i, j) > 0.86) x.fillStyle = RES[ore].color;
        x.fillRect(R + 1 + i, R + 1 + j, 1, 1);
      }
    return c;
  });
}

/**
 * A boulder on the battlefield: a faceted lump of stone, lit from the upper left. Each face is one flat tone, so it
 * reads as rock and not as a blob. cracks = how badly it has been hit (0-2): the cracks run out from its middle.
 */
export function rockSprite(r: number, seed: number, cracks: number): Cv {
  return memo(`rock:${r}:${seed}:${cracks}`, () => {
    const n = 2 * r + 3, [c, x] = mk(n, n), mid = r + 1;
    // its outline: seven corners at uneven distances
    const N = 7, pts: [number, number][] = [];
    for (let i = 0; i < N; i++) { const a = ((i + 0.5 * hash2(seed, i, 1)) / N) * 6.2832, d = r * (0.74 + 0.26 * hash2(seed, i, 2)); pts.push([Math.cos(a) * d, Math.sin(a) * d]); }
    // the point the faces meet at: off centre, toward the light
    const px = -r * 0.18 + (hash2(seed, 9, 3) - 0.5) * r * 0.3, py = -r * 0.22 + (hash2(seed, 9, 4) - 0.5) * r * 0.3;
    const side = (ax: number, ay: number, bx: number, by: number, qx: number, qy: number) => (bx - ax) * (qy - ay) - (by - ay) * (qx - ax);
    const tone: (string | null)[][] = [];
    for (let j = 0; j < n; j++) {
      tone.push([]);
      for (let i = 0; i < n; i++) {
        const qx = i - mid, qy = j - mid;
        let col: string | null = null;
        for (let k = 0; k < N && !col; k++) {
          const [ax, ay] = pts[k], [bx, by] = pts[(k + 1) % N];
          if (side(px, py, ax, ay, qx, qy) < 0 || side(ax, ay, bx, by, qx, qy) < 0 || side(bx, by, px, py, qx, qy) < 0) continue;
          // which way the face looks: the middle of its outer edge, seen from the meeting point
          const fx = (ax + bx) / 2 - px, fy = (ay + by) / 2 - py, fl = Math.hypot(fx, fy) || 1, lit = (-fx - fy) / (fl * 1.414);
          col = lit > 0.45 ? '#c2b4a8' : lit > -0.25 ? '#948589' : lit > -0.75 ? '#665a68' : '#463e52';
        }
        tone[j].push(col);
      }
    }
    const at = (i: number, j: number) => (i < 0 || j < 0 || i >= n || j >= n ? null : tone[j][i]);
    // (a pixel sticking out on its own is trimmed off: corners stay blunt)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (tone[j][i] && [at(i - 1, j), at(i + 1, j), at(i, j - 1), at(i, j + 1)].filter(Boolean).length < 2) tone[j][i] = null;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const t = tone[j][i];
        if (!t) continue;
        // a dark edge underneath and to the right; where the light catches the upper left edge, a bright one
        const under = !at(i + 1, j) || !at(i, j + 1), over = !at(i - 1, j) || !at(i, j - 1);
        x.fillStyle = under ? '#262433' : over ? (t === '#c2b4a8' ? '#e2d6c6' : t === '#948589' ? '#b3a59d' : t) : t;
        x.fillRect(i, j, 1, 1);
      }
    // a few specks of darker grit on the lit faces
    for (let k = 0; k < r - 3; k++) {
      const i = Math.round(mid + (hash2(seed, k, 5) - 0.5) * r * 1.3), j = Math.round(mid + (hash2(seed, k, 6) - 0.5) * r * 1.3), t = at(i, j);
      if ((t === '#c2b4a8' || t === '#948589') && at(i + 1, j) && at(i, j + 1) && at(i - 1, j) && at(i, j - 1)) { x.fillStyle = t === '#c2b4a8' ? '#948589' : '#665a68'; x.fillRect(i, j, 1, 1); }
    }
    // cracks: jagged dark lines from the middle outward
    for (let k = 0; k < cracks * 2; k++) {
      let a = hash2(seed, k, 7) * 6.2832, cx = mid + px, cy = mid + py;
      x.fillStyle = '#1a1c2c';
      for (let step = 0; step < r + 2; step++) {
        if (!at(Math.round(cx), Math.round(cy))) break;
        x.fillRect(Math.round(cx), Math.round(cy), 1, 1);
        a += (hash2(seed, k * 31 + step, 8) - 0.5) * 1.4;
        cx += Math.cos(a); cy += Math.sin(a);
      }
    }
    return c;
  });
}

export function resIcon(res: ResId): Cv {
  return memo('res:' + res, () => {
    const col = RES[res].color;
    return sprite(['.kkk.', 'kcwck', 'kcccK', 'kKcKk', '.kkk.'].map((r) => r.replace(/K/g, 'd')), { c: col, w: '#ffffff', d: 'rgba(0,0,0,0.25)', k: PAL.k });
  });
}

// ---------------------------------------------------------------- characters
/** The explorer in a spacesuit. `suit` is the colour of the overalls (each crew member has their own). */
export function astronaut(frame: number, left: boolean, suit: string = PAL.o): Cv {
  return memo(`astro:${frame}:${left}:${suit}`, () => {
    const legs = ['.d...d.', '..d.d..', '.dd..d.'][frame];
    const s = sprite(['.wwwww.', 'wwwwwww', 'wwaaaak', 'wwaaack', 'wwwwwww', 'sooooo.', 'soowoo.', legs], { o: suit });
    return left ? flipX(s) : s;
  });
}
/** The colour of a crew member's overalls (the same one their portrait wears). */
export const suitColor = (c: { hue: number }) => SUIT[c.hue % 5];

/**
 * A world's creatures as they are shown on it. One that lives above ground and would be the colour of the sky there
 * (a blue bird with wings of exactly the high sky's blue is a ball with no wings) is given the next colouring in
 * the list that has nothing of that sky in it. Which colouring a species was given is not changed anywhere else.
 */
export function faunaOf(def: PlanetDef): Lifeform[] {
  return memoFauna.get(def) ?? (() => {
    const sky = def.type === 'gas' ? [] : def.atmo === 'none' ? AIRLESS.sky : BIOMES[def.type].sky;
    const lost = (p: [string, string]) => sky.includes(p[0]) || sky.includes(p[1]);
    const out = def.fauna.map((lf) => {
      const at = LIFE_COLORS.findIndex((p) => p[0] === lf.c1 && p[1] === lf.c2);
      if (lf.zone !== 'surface' || at < 0 || !lost([lf.c1, lf.c2])) return lf;
      for (let i = 1; i < LIFE_COLORS.length; i++) { const p = LIFE_COLORS[(at + i) % LIFE_COLORS.length]; if (!lost(p)) return { ...lf, c1: p[0], c2: p[1] }; }
      return lf;
    });
    memoFauna.set(def, out);
    return out;
  })();
}
const memoFauna = new WeakMap<PlanetDef, Lifeform[]>();

export function creatureSprite(lf: Pick<Lifeform, 'kind' | 'look' | 'temper' | 'c1' | 'c2'>, frame: number, left: boolean): Cv {
  return memo(`alien:${lf.kind}:${lf.look}:${lf.temper}:${lf.c1}:${lf.c2}:${frame}:${left}`, () => {
    const look = ALIENS[lf.kind].looks[lf.look % ALIENS[lf.kind].looks.length];
    // hostile species get yellow eyes so you can tell at a glance
    const s = sprite(frame ? look.f1 : look.f0, { '1': lf.c1, '2': lf.c2, e: lf.temper === 'hostile' ? PAL.y : PAL.w, k: PAL.k, o: PAL.o });
    return left ? flipX(s) : s;
  });
}

const SKIN = ['#ffcd75', '#f4d9a0', '#c28b5a', '#8b5a3c'];
const HAIR = ['#1a1c2c', '#b13e53', '#ef7d57', '#5d275d', '#f4f4f4'];
const SUIT = ['#ef7d57', '#41a6f6', '#38b764', '#ff77a8', '#ffcd75'];
export function portrait(c: { id: number; species: number; hue: number }): Cv {
  return memo(`face:${c.id}:${c.species}:${c.hue}`, () => {
    const [cv, x] = mk(12, 12);
    const R = (a: number, b: number, w: number, h: number, col: string) => { x.fillStyle = col; x.fillRect(a, b, w, h); };
    const suit = SUIT[c.hue % 5];
    R(0, 0, 12, 12, PAL.n);
    R(2, 10, 8, 2, suit);
    if (c.species === 0) {
      const skin = SKIN[c.hue % 4], hair = HAIR[(c.hue >> 1) % 5];
      R(3, 3, 6, 7, skin); R(2, 4, 8, 4, skin); R(2, 1, 8, 3, hair); R(2, 3, 1, 3, hair); R(9, 3, 1, 2, hair);
      R(4, 5, 1, 2, PAL.k); R(7, 5, 1, 2, PAL.k); R(5, 8, 2, 1, PAL.r);
    } else if (c.species === 1) {
      R(5, 0, 2, 2, PAL.d); R(5, 0, 2, 1, PAL.r); R(2, 2, 8, 8, PAL.s); R(2, 2, 8, 1, PAL.w); R(9, 3, 1, 7, PAL.d);
      R(3, 4, 2, 2, PAL.a); R(7, 4, 2, 2, PAL.a); R(4, 7, 4, 1, PAL.k); R(1, 5, 1, 2, PAL.d); R(10, 5, 1, 2, PAL.d);
    } else if (c.species === 2) {
      const col = ['#a7f070', '#73eff7', '#ff77a8'][c.hue % 3];
      R(3, 2, 6, 8, col); R(2, 4, 8, 6, col); R(4, 1, 4, 1, col);
      R(4, 4, 4, 3, PAL.w); R(5, 5, 2, 2, PAL.k); R(5, 8, 2, 1, PAL.t); R(3, 3, 1, 1, PAL.w);
    } else {
      const col = ['#c28b5a', '#f4d9a0', '#94b0c2'][c.hue % 3];
      R(2, 0, 1, 3, PAL.B); R(9, 0, 1, 3, PAL.B); R(1, 0, 1, 1, PAL.y); R(10, 0, 1, 1, PAL.y);
      R(3, 3, 6, 7, col); R(2, 4, 8, 5, col); R(3, 5, 2, 2, PAL.k); R(7, 5, 2, 2, PAL.k); R(3, 5, 1, 1, PAL.w); R(7, 5, 1, 1, PAL.w);
      R(5, 8, 2, 1, PAL.P);
    }
    return cv;
  });
}
/** tiny crew chip used inside ship rooms and colony buildings */
export function chip(c: { id: number; species: number; hue: number }): Cv {
  return memo(`chip:${c.species}:${c.hue}`, () => {
    const head = c.species === 0 ? SKIN[c.hue % 4] : c.species === 1 ? PAL.s : c.species === 2 ? ['#a7f070', '#73eff7', '#ff77a8'][c.hue % 3] : ['#c28b5a', '#f4d9a0', '#94b0c2'][c.hue % 3];
    return sprite(['.hhh.', 'hkhkh', 'hhhhh', '.sss.', 'sssss', '.s.s.'], { h: head, s: SUIT[c.hue % 5], k: PAL.k });
  });
}

// ---------------------------------------------------------------- planet surface
export interface Biome { soil: string[]; top: string; rock: string[]; hard: string[]; sky: string[]; back: string; far: [string, string] }
/** Sky and far-hill colours for any world without air: black space, grey ridges. */
export const AIRLESS = { sky: ['#0c0d18', '#0c0d18', '#161827'], far: ['#262938', '#444860'] as [string, string] };
export const BIOMES: Record<Exclude<PlanetType, 'gas'>, Biome> = {
  garden: { soil: ['#8b5a3c', '#6e4630', '#a8724c'], top: '#38b764', rock: ['#566c86', '#44566c', '#6f86a0'], hard: ['#333c57', '#262c44', '#465070'], sky: ['#3b5dc9', '#41a6f6', '#73eff7'], back: '#2a2233', far: ['#4e8ea2', '#74b4c4'] },
  desert: { soil: ['#e0a55a', '#c28b5a', '#ffcd75'], top: '#ffcd75', rock: ['#b06a48', '#96563c', '#c88058'], hard: ['#6e3a30', '#582c28', '#84483a'], sky: ['#b13e53', '#ef7d57', '#ffcd75'], back: '#3a2226', far: ['#b0784c', '#d09a66'] },
  ice: { soil: ['#c6e6f2', '#a4cce0', '#f4f4f4'], top: '#f4f4f4', rock: ['#6f9dc0', '#5a84a8', '#8ab6d4'], hard: ['#3b5dc9', '#2f4aa4', '#5070d8'], sky: ['#29366f', '#41a6f6', '#c6e6f2'], back: '#1c2444', far: ['#6f8fb4', '#f4f4f4'] },
  lava: { soil: ['#4a3040', '#3a2634', '#5e3e50'], top: '#b13e53', rock: ['#333c57', '#282e46', '#444e6c'], hard: ['#22242e', '#1a1c2c', '#30323e'], sky: ['#1a1c2c', '#5d275d', '#b13e53'], back: '#161018', far: ['#3a1a2a', '#6a3044'] },
  toxic: { soil: ['#5d275d', '#4a1f4c', '#743474'], top: '#a7f070', rock: ['#3d5a50', '#304840', '#4c6e62'], hard: ['#25303a', '#1c242e', '#32404c'], sky: ['#1e3a2c', '#257179', '#38b764'], back: '#1a1a24', far: ['#1c4a44', '#2e7264'] },
  barren: { soil: ['#7d8590', '#687078', '#929aa6'], top: '#9da5b0', rock: ['#566c86', '#48596f', '#667c96'], hard: ['#333c57', '#282f46', '#414b6a'], sky: ['#0c0d18', '#0c0d18', '#1a1c2c'], back: '#14151f', far: ['#262938', '#444860'] },
};

function texTile(cols: string[], seed: number): Cv {
  const [c, x] = mk(8, 8);
  x.fillStyle = cols[0];
  x.fillRect(0, 0, 8, 8);
  for (let j = 0; j < 8; j++)
    for (let i = 0; i < 8; i++) {
      const h = hash2(seed, i, j);
      if (h > 0.84) { x.fillStyle = cols[1]; x.fillRect(i, j, 1, 1); }
      else if (h < 0.1) { x.fillStyle = cols[2]; x.fillRect(i, j, 1, 1); }
    }
  return c;
}
function gemTile(base: Cv, color: string, seed: number, shape: 'gem' | 'blob' | 'vein'): Cv {
  const [c, x] = mk(8, 8);
  x.drawImage(base, 0, 0);
  const pts = shape === 'gem' ? [[2, 2], [5, 4], [3, 6]] : shape === 'blob' ? [[2, 3], [4, 4]] : [[1, 2], [3, 3], [5, 5], [6, 2]];
  for (const [px, py] of pts) {
    const ox = Math.floor(hash2(seed, px, py) * 2);
    x.fillStyle = color;
    if (shape === 'blob') x.fillRect(px + ox - 1, py - 1, 3, 3);
    else x.fillRect(px + ox, py, 2, shape === 'gem' ? 2 : 1);
    x.fillStyle = 'rgba(255,255,255,0.7)';
    x.fillRect(px + ox, py - (shape === 'blob' ? 1 : 0), 1, 1);
  }
  return c;
}

/** Tile images for one planet type, indexed by tile id. */
export function tileSet(type: PlanetType): Cv[] {
  const b = BIOMES[type as Exclude<PlanetType, 'gas'>];
  const out: Cv[] = [];
  const key = (n: string) => `tile:${type}:${n}`;
  const rock = memo(key('rock'), () => texTile(b.rock, 3));
  out[T.SOIL] = memo(key('soil'), () => texTile(b.soil, 1));
  out[T.ROCK] = rock;
  out[T.HARD] = memo(key('hard'), () => texTile(b.hard, 5));
  out[T.BEDROCK] = memo(key('bed'), () => {
    const c = texTile(['#14151f', '#0c0d18', '#22242e'], 9), x = c.getContext('2d')!;
    x.fillStyle = '#2c2e3a';
    for (let i = 0; i < 8; i += 4) x.fillRect(i, (i * 3) % 8, 3, 1);
    return c;
  });
  const ore = (name: string, res: ResId, shape: 'gem' | 'blob' | 'vein') => memo(key(name), () => gemTile(rock, RES[res].color, name.length * 13, shape));
  out[T.IRON] = ore('iron', 'iron', 'vein');
  out[T.COPPER] = ore('copper', 'copper', 'vein');
  out[T.TITANIUM] = ore('titanium', 'titanium', 'gem');
  out[T.URANIUM] = ore('uranium', 'uranium', 'gem');
  out[T.CRYSTAL] = ore('crystal', 'crystal', 'gem');
  out[T.OIL] = ore('oil', 'oil', 'blob');
  out[T.GAS] = ore('gas', 'gas', 'blob');
  out[T.BIO] = ore('bio', 'bio', 'blob');
  out[T.ICE] = memo(key('ice'), () => {
    const c = texTile(['#73eff7', '#41a6f6', '#f4f4f4'], 21), x = c.getContext('2d')!;
    x.fillStyle = '#f4f4f4'; x.fillRect(1, 1, 3, 1); x.fillRect(1, 2, 1, 2);
    return c;
  });
  out[T.RELIC] = memo(key('relic'), () => {
    const [c, x] = mk(8, 8);
    x.drawImage(rock, 0, 0);
    x.fillStyle = PAL.k; x.fillRect(1, 1, 6, 6);
    x.fillStyle = PAL.y; x.fillRect(2, 2, 4, 4);
    x.fillStyle = PAL.o; x.fillRect(3, 3, 2, 2);
    x.fillStyle = PAL.w; x.fillRect(2, 2, 1, 1);
    return c;
  });
  out[T.RUIN] = memo(key('ruin'), () => {
    const c = texTile(['#566c86', '#333c57', '#94b0c2'], 31), x = c.getContext('2d')!;
    x.fillStyle = PAL.k; x.fillRect(0, 3, 8, 1); x.fillRect(0, 7, 8, 1); x.fillRect(3, 0, 1, 3); x.fillRect(6, 4, 1, 3);
    x.fillStyle = PAL.t; x.fillRect(1, 5, 2, 1);
    return c;
  });
  // a sealed vault door: dark metal with a ring of old light round its lock
  out[T.VAULT] = memo(key('vault'), () => sprite(['dddddddd', 'dkkkkkkd', 'dkPPPPkd', 'dkPyyPkd', 'dkPyyPkd', 'dkPPPPkd', 'dkkkkkkd', 'dddddddd'], { d: PAL.d, k: PAL.k, P: PAL.P, y: PAL.y }));
  out[T.LAVA] = memo(key('lava'), () => texTile(['#ef7d57', '#b13e53', '#ffcd75'], 41));
  out[T.PLANT] = memo(key('plant'), () => {
    const leaf = type === 'toxic' ? PAL.P : type === 'ice' ? PAL.a : type === 'desert' ? PAL.g : PAL.l;
    return sprite(['...f....', '..fLf...', '.L.L.L..', '.LLLLL..', '..LLL...', '...S....', '...S....', '...S....'], { L: leaf, S: PAL.g, f: type === 'toxic' ? PAL.l : PAL.y });
  });
  return out;
}

export function structSprite(type: StructId): Cv {
  return memo('struct:' + type, () => {
    const [c, x] = mk(24, 16);
    const R = (a: number, b: number, w: number, h: number, col: string) => { x.fillStyle = col; x.fillRect(a, b, w, h); };
    if (type === 'habitat') {
      R(4, 4, 16, 12, PAL.s); R(6, 2, 12, 2, PAL.s); R(8, 1, 8, 1, PAL.w); R(2, 7, 2, 9, PAL.d); R(20, 7, 2, 9, PAL.d);
      R(4, 4, 16, 1, PAL.w); R(6, 6, 4, 4, PAL.k); R(7, 7, 2, 2, PAL.a); R(14, 6, 4, 4, PAL.k); R(15, 7, 2, 2, PAL.y);
      R(10, 10, 4, 6, PAL.d); R(11, 11, 2, 5, PAL.k); R(4, 14, 16, 1, PAL.o);
    } else if (type === 'solar') {
      R(11, 8, 2, 8, PAL.d); R(8, 15, 8, 1, PAL.s);
      for (let i = 0; i < 20; i++) R(2 + i, 9 - Math.floor(i / 3), 1, 3, i % 5 === 4 ? PAL.s : PAL.b);
      for (let i = 0; i < 20; i += 2) R(2 + i, 9 - Math.floor(i / 3), 1, 1, PAL.c);
    } else if (type === 'o2gen') {
      R(3, 5, 8, 11, PAL.g); R(3, 5, 8, 1, PAL.l); R(4, 3, 6, 2, PAL.t); R(5, 8, 4, 5, PAL.k); R(6, 9, 2, 1, PAL.a); R(6, 11, 1, 1, PAL.a);
      R(11, 12, 4, 2, PAL.d); R(14, 6, 7, 10, PAL.s); R(14, 6, 7, 1, PAL.w); R(16, 2, 3, 4, PAL.d); R(16, 1, 3, 1, PAL.w); R(16, 9, 3, 3, PAL.a);
    } else if (type === 'extractor') {
      R(10, 0, 4, 16, PAL.d); R(11, 0, 2, 16, PAL.s); R(6, 3, 12, 2, PAL.o); R(7, 5, 1, 3, PAL.d); R(16, 5, 1, 3, PAL.d);
      R(2, 9, 7, 7, PAL.b); R(2, 9, 7, 1, PAL.c); R(3, 11, 2, 3, PAL.a); R(15, 10, 7, 6, PAL.s); R(15, 10, 7, 1, PAL.w); R(17, 12, 3, 2, PAL.c);
    } else if (type === 'greenhouse') {
      R(2, 5, 20, 11, PAL.t); R(4, 3, 16, 2, PAL.t); R(3, 6, 18, 9, PAL.k);
      for (let i = 0; i < 3; i++) { R(5 + i * 6, 9, 1, 6, PAL.g); R(4 + i * 6, 8, 3, 2, PAL.l); R(5 + i * 6, 7, 1, 1, PAL.r); }
      R(3, 6, 18, 1, PAL.a); R(8, 5, 1, 10, PAL.t); R(15, 5, 1, 10, PAL.t); R(2, 15, 20, 1, PAL.d);
    } else if (type === 'rig') {
      R(10, 0, 4, 2, PAL.y); R(9, 2, 6, 14, PAL.o); R(11, 2, 2, 14, PAL.k);
      for (let i = 0; i < 4; i++) { R(9 + (i % 2) * 4, 3 + i * 3, 2, 1, PAL.y); }
      R(2, 10, 6, 6, PAL.d); R(2, 10, 6, 1, PAL.s); R(3, 12, 2, 2, PAL.y); R(16, 11, 6, 5, PAL.B); R(16, 11, 6, 1, PAL.T); R(17, 9, 4, 2, PAL.s);
    } else {
      R(2, 8, 9, 8, PAL.B); R(2, 8, 9, 1, PAL.T); R(6, 8, 1, 8, PAL.T); R(12, 5, 10, 11, PAL.d); R(12, 5, 10, 1, PAL.s);
      R(14, 8, 6, 1, PAL.y); R(14, 11, 6, 1, PAL.y); R(5, 3, 6, 5, PAL.T); R(5, 3, 6, 1, PAL.y);
    }
    return c;
  });
}

/** Far-away hills behind the surface, one strip per planet. */
export function hills(p: PlanetDef, w: number, col: string, rim: string): Cv {
  return memo(`hills:${p.id}:${w}:${col}`, () => {
    const [c, x] = mk(w, 60);
    const f = (i: number) => fbm(p.seed + 77, i / 40, 3, 3);
    for (let i = 0; i < w; i++) {
      // blended with a copy one strip-width over, so the strip tiles without a seam
      const h = Math.round(14 + (f(i) * (1 - i / w) + f(i - w) * (i / w)) * 40);
      x.fillStyle = col;
      x.fillRect(i, 60 - h, 1, h);
      x.fillStyle = rim; // lit ridge line, so the silhouette reads against any sky
      x.fillRect(i, 60 - h, 1, 1);
    }
    return c;
  });
}

// ---------------------------------------------------------------- planet world map (landing screen)
export const MAP_CELL = 6;
// base colour per region: SEA, SHORE, PLAINS, FOREST, HILLS, MOUNTAIN, POLAR, DUNES, CRATER, WETLAND
const MAP_COLS: Record<Exclude<PlanetType, 'gas'>, string[]> = {
  garden: ['#3b5dc9', '#f4d9a0', '#8fd45a', '#38b764', '#8a9a5a', '#8c9cae', '#f4f4f4', '#ffcd75', '#8b5a3c', '#257179'],
  desert: ['#c28b5a', '#e0a55a', '#f0dcae', '#b0a060', '#b06a48', '#8b4a3c', '#f4f4f4', '#ffcd75', '#6e3a30', '#c28b5a'],
  ice: ['#3b5dc9', '#94b0c2', '#c6e6f2', '#a4cce0', '#94c4dc', '#6f9dc0', '#f4f4f4', '#c6e6f2', '#566c86', '#94b0c2'],
  lava: ['#ef7d57', '#5e3e50', '#3c3a52', '#4a3040', '#4a3040', '#262838', '#f4f4f4', '#5c6278', '#b13e53', '#4a3040'],
  toxic: ['#7fc850', '#3d5a50', '#6a3a6c', '#c8507c', '#4c2a54', '#2c3844', '#f4f4f4', '#5d275d', '#44204a', '#257179'],
  barren: ['#333c57', '#566c86', '#5c6c84', '#566c86', '#7d8590', '#a0a8b4', '#c6e6f2', '#7d8590', '#3a4460', '#566c86'],
};
// 6x6 texture per region: d = darker pixel, l = lighter pixel
const MAP_TEX: Record<number, string[]> = {
  [REGION.SEA]: ['......', '.ll...', '......', '......', '...ll.', '......'],
  [REGION.SHORE]: ['......', '..d...', '......', '....l.', '......', '.l....'],
  [REGION.PLAINS]: ['......', '.l....', '......', '....d.', '......', '..l...'],
  [REGION.FOREST]: ['.ll...', 'lddl..', '.dd.l.', '...ldd', '.l..dd', 'ldd...'],
  [REGION.HILLS]: ['......', '..ll..', '.lddd.', '......', 'l...ll', 'dd.ldd'],
  [REGION.MOUNTAIN]: ['..l...', '.lld..', 'llldd.', '....l.', '...lld', '..lldd'],
  [REGION.POLAR]: ['......', '....d.', '.d....', '......', '...d..', '......'],
  [REGION.DUNES]: ['......', 'll..dd', '..ll..', '......', '.dd.ll', 'l..d..'],
  [REGION.CRATER]: ['.ddd..', 'd...d.', 'd...l.', '.lll..', '......', '....d.'],
  [REGION.WETLAND]: ['d..l..', '......', '..dd..', '.l....', '....d.', '..l...'],
};
function rgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

/** Full-size world map (MW*6 x MH*6 px) plus a small overview, both cached per planet. */
export function planetMapCanvas(p: PlanetDef): { big: Cv; mini: Cv } {
  const big = memo('map:' + p.world, () => {
    const map = genPlanetMap(p), C = MAP_CELL, W = MW * C, H = MH * C;
    const [c, x] = mk(W, H), img = x.createImageData(W, H), d = img.data;
    const cols = MAP_COLS[p.type as Exclude<PlanetType, 'gas'>].map(rgb);
    const reg = (cx: number, cy: number) => map.cells[Math.max(0, Math.min(MH - 1, cy)) * MW + ((cx + MW) % MW)];
    for (let py = 0; py < H; py++)
      for (let px = 0; px < W; px++) {
        const cx = Math.floor(px / C), cy = Math.floor(py / C), r = reg(cx, cy);
        const tex = MAP_TEX[r][(py + cy * 2) % 6][(px + cx * 4) % 6];
        let k = tex === 'd' ? 0.8 : tex === 'l' ? 1.15 : 1;
        k *= 0.9 + map.elev[cy * MW + cx] * 0.2;
        // dark outline where land meets sea, light surf on the sea side
        const lx = px % C, ly = py % C;
        const nb = lx === C - 1 ? reg(cx + 1, cy) : lx === 0 ? reg(cx - 1, cy) : ly === C - 1 ? reg(cx, cy + 1) : ly === 0 ? reg(cx, cy - 1) : r;
        if (nb !== r && (r === REGION.SEA) !== (nb === REGION.SEA)) k = r === REGION.SEA ? 1.3 : 0.6;
        const col = cols[r], i = (py * W + px) * 4;
        d[i] = Math.min(255, col[0] * k); d[i + 1] = Math.min(255, col[1] * k); d[i + 2] = Math.min(255, col[2] * k); d[i + 3] = 255;
      }
    x.putImageData(img, 0, 0);
    return c;
  });
  const mini = memo('minimap:' + p.world, () => {
    const map = genPlanetMap(p), [c, x] = mk(MW / 2, MH / 2);
    const cols = MAP_COLS[p.type as Exclude<PlanetType, 'gas'>];
    for (let y = 0; y < MH / 2; y++)
      for (let xx = 0; xx < MW / 2; xx++) { x.fillStyle = cols[map.cells[y * 2 * MW + xx * 2]]; x.fillRect(xx, y, 1, 1); }
    return c;
  });
  return { big, mini };
}

export function flagSprite(): Cv {
  return memo('flag', () => sprite(['.koo.', '.kooo', '.koo.', '.k...', '.k...', 'kkk..']));
}

/** Background tree for forest sites (decoration only). */
export function treeSprite(type: PlanetType, variant: number): Cv {
  return memo(`tree:${type}:${variant}`, () => {
    const [c, x] = mk(18, 30);
    const R = (a: number, b: number, w: number, h: number, col: string) => { x.fillStyle = col; x.fillRect(a, b, w, h); };
    if (type === 'toxic') {
      // giant mushroom
      const top = variant ? 4 : 9;
      R(8, top + 6, 3, 24 - top, '#c8a0c8'); R(8, top + 6, 1, 24 - top, '#f4d9f4'); R(7, 28, 5, 2, '#7a3a7a');
      pxCircle(x, 9, top + 6, 8, PAL.r); pxCircle(x, 9, top + 5, 7, PAL.P);
      x.clearRect(0, top + 8, 18, 8);
      R(8, top + 8, 3, 22 - top, '#c8a0c8'); R(8, top + 8, 1, 22 - top, '#f4d9f4');
      R(5, top + 2, 2, 2, PAL.w); R(11, top + 1, 2, 2, PAL.w); R(8, top + 4, 1, 1, PAL.w); R(2, top + 6, 14, 1, PAL.r);
    } else if (variant) {
      // conifer
      R(8, 22, 2, 8, PAL.B);
      for (let k = 0; k < 4; k++) {
        const y = 2 + k * 5, w = 4 + k * 3;
        for (let j = 0; j < 7; j++) { const ww = Math.round((w * (j + 1)) / 7); R(9 - ww, y + j, ww * 2, 1, j < 2 ? PAL.g : PAL.t); }
        R(9 - Math.round(w / 2), y + 2, 2, 1, PAL.l);
      }
    } else {
      // broadleaf
      R(8, 14, 2, 16, PAL.B); R(7, 28, 4, 2, PAL.B); R(10, 18, 3, 1, PAL.B); R(5, 16, 3, 1, PAL.B);
      pxCircle(x, 9, 9, 8, PAL.t); pxCircle(x, 8, 8, 7, PAL.g); pxCircle(x, 12, 11, 4, PAL.g);
      pxCircle(x, 6, 6, 3, PAL.l); R(11, 5, 2, 1, PAL.l); R(12, 10, 2, 1, PAL.l); R(4, 11, 2, 1, PAL.t);
    }
    return c;
  });
}

/** The mouse pointer, drawn in game pixels. It turns yellow over anything you can press. */
export function cursorSprite(over: boolean): Cv {
  return memo('cursor:' + over, () => sprite(
    ['k.......', 'kk......', 'kwk.....', 'kwwk....', 'kwwwk...', 'kwwwwk..', 'kwwwwwk.', 'kwwwkkkk', 'kwkwk...', 'kk.kwk..', '....kk..'],
    { w: over ? PAL.y : PAL.w, k: PAL.k },
  ));
}

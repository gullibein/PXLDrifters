// Title screen: continue, or start a new seeded universe.
import { view, rect, text, wrap, bigText, button, outline, draw, ui, PAL, LH } from '../core/gfx';
import { setTouchBtns } from '../core/input';
import { sfx, audio, saveSettings } from '../core/audio';
import { TRACKS } from '../core/music';
import { hash2 } from '../core/rng';
import { game, Mode, setRoot, startGame, save, push, toast } from '../game';
import { startBattle } from './battle';
import { loadGame, newGame, wipeSave } from '../state';
import { placeName, WEAPONS, GUN_IDS, WeaponId, GADGET_IDS, GADGETS } from '../data';
import { dialog } from './screens';
import { RNG } from '../core/rng';
import { shipFacing, planetSprite, astronaut } from '../art';
import { genPlanet } from '../gen';
import { spaceMode, resetSpace } from './space';

let t = 0, confirmNew = false;
let saved: ReturnType<typeof loadGame> = null;
const deco = genPlanet(4242, 99, 0, 700, 0.5, 'garden');
const deco2 = genPlanet(777, 98, 1, 900, 0.1, 'gas');

function begin(st: ReturnType<typeof newGame>) {
  startGame(st);
  resetSpace();
  setRoot(spaceMode);
  save();
}

// ---------------------------------------------------------------- RANDOM BATTLE (a temporary practice fight)
/** what a weapon is worth in a fight (its price; a free one counts for a little) */
const worth = (ids: WeaponId[]) => ids.reduce((n, id) => n + Math.max(80, WEAPONS[id].ammo ? WEAPONS[id].ammo!.price * 2 : WEAPONS[id].price), 0);
const pick = (n: number, from: WeaponId[]): WeaponId[] => [...from].sort(() => Math.random() - 0.5).slice(0, n);
/**
 * You get the missile cannon with a full magazine and a random gun or two; the enemy gets weapons of about the
 * same worth (within a fifth), sharing as few kinds of damage as possible - a fair match, not the same ship.
 */
function matchUp(): { mine: WeaponId[]; theirs: WeaponId[] } {
  const n = 1 + Math.floor(Math.random() * 2), mine = pick(n, GUN_IDS), target = worth(mine) + 400;
  const pool: WeaponId[] = [...GUN_IDS.filter((id) => !mine.includes(id)), 'missile', 'homing', 'torpedo', 'cluster'];
  let best: WeaponId[] = pick(n + 1, pool), bestScore = 1e9;
  for (let i = 0; i < 300; i++) {
    const t = pick(n + 1, pool), gap = Math.abs(worth(t) - target) / target;
    const shared = t.filter((id) => mine.some((m) => WEAPONS[m].type === WEAPONS[id].type)).length;
    const score = (gap > 0.2 ? 10 + gap : gap) + shared * 0.3;
    if (score < bestScore) { bestScore = score; best = t; }
  }
  return { mine, theirs: best };
}
function randomBattle() {
  const { mine, theirs } = matchUp(), st = newGame('ARENA-' + Math.floor(Math.random() * 1e6));
  const level = Math.max(1, Math.min(4, Math.round((worth(mine) + 400) / 650))); // how tough a pair of ships these weapons make
  st.arena = true;
  st.weapons = ['launcher', ...mine];
  st.armed = [...st.weapons];
  st.ammo = { missile: 12, homing: 3, scrap: 3 };
  st.loaded = 'missile';
  st.gadget = GADGET_IDS[Math.floor(Math.random() * GADGET_IDS.length)]; // (and a maneuver device, picked at random)
  st.gadgets = [st.gadget];
  st.ship.parts.weapon = Math.min(4, st.weapons.length); // a bay for each weapon
  st.ship.parts.shield = Math.min(4, level);
  st.ship.parts.hull = Math.min(4, level);
  st.ship.hull = 14 + 6 * st.ship.parts.hull;
  startGame(st);
  setRoot(titleMode);
  const names = (ids: WeaponId[]) => ids.map((w) => WEAPONS[w].name).join(', ');
  startBattle({
    level, guns: theirs,
    onEnd: (res) => {
      push(dialog({
        title: res === 'won' ? 'VICTORY!' : res === 'fled' ? 'WARPED OUT' : 'SHOT DOWN',
        text: (res === 'won' ? 'The enemy ship is space dust.' : res === 'fled' ? 'You warped out of the fight in one piece.' : 'Your ship is space dust.') + '\nYOU HAD: ' + names(st.weapons) + ', ' + GADGETS[st.gadget!].name + '\nTHEY HAD: ' + names(theirs),
        choices: [{ label: 'ANOTHER BATTLE', go: () => { randomBattle(); return null; } }, { label: 'BACK TO THE MENU', cancel: true, go: () => { setRoot(titleMode); return null; } }],
      }));
    },
  });
  toast('ENEMY: ' + names(theirs), PAL.o);
}

export const titleMode: Mode = {
  music: 'space',
  enter() {
    saved = loadGame();
  },
  update(dt) {
    t += dt;
  },
  draw() {
    setTouchBtns([]);
    ui.nav = true;
    const W = view.w, H = view.h;
    rect(0, 0, W, H, '#0c0d18');
    for (let i = 0; i < 90; i++) {
      const tw = hash2(3, i, 0) > 0.8 && Math.floor(t * 2 + i) % 3 === 0;
      rect((hash2(1, i, 0) * W + t * (2 + (i % 3) * 3)) % W, hash2(2, i, 0) * H, 1, 1, tw ? PAL.w : i % 3 ? PAL.d : PAL.s);
    }
    draw(planetSprite(deco2), W - 52, -34); // gas giant tucked into the corner, clear of the title
    draw(planetSprite(deco), 10, H - 94);
    draw(astronaut(0, false), 34, H - 102 + Math.round(Math.sin(t * 1.5) * 2));
    { const me = shipFacing(Math.sin(t * 1.1) * 0.2); draw(me, Math.round(W / 2 + Math.cos(t * 0.7) * 90 - me.width / 2), Math.round(44 + Math.sin(t * 1.1) * 8 - me.height / 2)); }
    const title = 'PXLDRIFTERS', big = W < 210 ? 2 : 3; // a smaller logo on a narrow screen
    for (let i = 0; i < title.length; i++) {
      const x = W / 2 - title.length * big * 3 + i * big * 6, y = 58 + Math.round(Math.sin(t * 2 + i * 0.6) * 2);
      bigText(title[i], x + 1, y + 1, PAL.p, big);
      bigText(title[i], x, y, [PAL.y, PAL.o, PAL.P, PAL.a, PAL.l][i % 5], big);
    }
    wrap('A TINY CREW IN A VERY BIG GALAXY', W - 8).forEach((l, i) => text(l, W / 2, 84 + i * LH, PAL.s, 1));
    const tight = H < 200, step = tight ? 17 : 19; // (three buttons have to clear the footer on a short screen)
    let y = tight ? 100 : 104;
    if (saved) {
      if (button(W / 2 - 60, y, 120, 15, 'CONTINUE', { def: true })) { sfx('good'); begin(saved); }
      y += step;
    }
    if (button(W / 2 - 60, y, 120, 15, confirmNew ? 'REALLY? ERASES SAVE' : 'NEW GAME', { color: confirmNew ? PAL.o : PAL.w })) {
      if (saved && !confirmNew) confirmNew = true;
      else {
        wipeSave();
        const seed = placeName(new RNG((Date.now() % 1e9) | 0)) + '-' + Math.floor(Math.random() * 900 + 100);
        sfx('good');
        confirmNew = false;
        begin(newGame(seed));
      }
    }
    y += step;
    // (temporary: a quick fight against a random, evenly matched ship; it does not touch your save)
    if (button(W / 2 - 60, y, 120, 15, 'RANDOM BATTLE', { color: PAL.a })) { sfx('good'); confirmNew = false; randomBattle(); }
    const foot = wrap('EVERY NEW GAME IS A NEW PROCEDURAL GALAXY', W - 8).concat('KEYBOARD + MOUSE, OR TOUCH');
    foot.forEach((l, i) => text(l, W / 2, H - 3 - (foot.length - i) * (LH + 1), PAL.d, 1));
    // the pieces of music to choose from: the ticked one is the one that plays (beside the buttons on a wide
    // screen, under them on a narrow one)
    {
      const wide = W >= 300, x = wide ? W / 2 + 68 : W / 2 - 60, w = wide ? Math.min(86, W - x - 4) : 120;
      let ly = wide ? (tight ? 100 : 104) : y + step + 3;
      text('MUSIC', x + w / 2, ly, PAL.a, 1);
      ly += LH + 2;
      const tick = (bx: number, on: boolean) => {
        rect(bx, ly + 2, 7, 7, PAL.e); outline(bx, ly + 2, 7, 7, on ? PAL.a : PAL.c);
        if (on) for (const [dx, dy] of [[1, 3], [2, 4], [3, 3], [4, 2], [5, 1]]) rect(bx + dx, ly + 2 + dy, 1, 1, PAL.l);
      };
      const n = TRACKS.length, now = Math.max(0, Math.min(n - 1, audio.track | 0));
      if (ly + n * 12 <= H - 5 - foot.length * (LH + 1)) TRACKS.forEach((name, i) => {
        const on = audio.music && audio.track === i;
        if (button(x, ly, w, 11, '', { on })) {
          // (picking the piece that is playing turns the music off; any other pick plays that piece)
          if (on) audio.music = false; else { audio.track = i; audio.music = true; }
          saveSettings(); sfx('ui');
        }
        tick(x + 3, on);
        text(name, x + 14, ly + 2, on ? PAL.w : PAL.s);
        ly += 12;
      });
      else {
        // (no room for the whole list: one piece is shown, with an arrow each side to go through them)
        const go = (d: number) => { audio.track = (now + d + n) % n; audio.music = true; saveSettings(); sfx('ui'); };
        if (button(x, ly, 12, 11, '<')) go(-1);
        if (button(x + w - 12, ly, 12, 11, '>')) go(1);
        if (button(x + 13, ly, w - 26, 11, '', { on: audio.music })) { audio.music = !audio.music; saveSettings(); sfx('ui'); }
        tick(x + 16, audio.music);
        text(TRACKS[now], x + 26, ly + 2, audio.music ? PAL.w : PAL.s);
      }
    }
  },
};

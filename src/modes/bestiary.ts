// A plain contact sheet of every alien drawing (both looks, three colourings, animating).
// Reached by adding #aliens to the page address; handy when designing new creatures.
import { view, rect, text, draw, PAL } from '../core/gfx';
import { setTouchBtns } from '../core/input';
import { Mode } from '../game';
import { ALIENS, ALIEN_KINDS } from '../aliens';
import { creatureSprite } from '../art';

const COLOURS: [string, string, 'peaceful' | 'territorial' | 'hostile'][] = [['#a7f070', '#38b764', 'peaceful'], ['#73eff7', '#3b5dc9', 'territorial'], ['#ff77a8', '#b13e53', 'hostile']];
let t = 0;

export const bestiaryMode: Mode = {
  update(dt) {
    t += dt;
  },
  draw() {
    setTouchBtns([]);
    rect(0, 0, view.w, view.h, '#20233a');
    const rowH = Math.max(13, Math.floor((view.h - 4) / ALIEN_KINDS.length));
    ALIEN_KINDS.forEach((kind, row) => {
      const y = 3 + row * rowH;
      text(ALIENS[kind].plural, 4, y + 3, PAL.w);
      ALIENS[kind].looks.forEach((_, look) => {
        COLOURS.forEach(([c1, c2, temper], ci) => {
          // each look in three colourings; the middle one animates
          draw(creatureSprite({ kind, look, temper, c1, c2 }, ci === 1 ? Math.floor(t * 4) % 2 : 0, false), 84 + look * 118 + ci * 38, y);
        });
      });
    });
  },
};

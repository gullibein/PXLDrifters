// A plain contact sheet of every alien drawing (both looks, both frames, three colourings).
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
    text('ALIENS', 4, 3, PAL.y);
    ALIEN_KINDS.forEach((kind, row) => {
      const y = 16 + row * 27;
      text(ALIENS[kind].plural, 4, y + 6, PAL.w);
      ALIENS[kind].looks.forEach((_, look) => {
        COLOURS.forEach(([c1, c2, temper], ci) => {
          const x = 78 + look * 122 + ci * 40;
          // left: frame held still, right: animating
          draw(creatureSprite({ kind, look, temper, c1, c2 }, 0, false), x, y);
          draw(creatureSprite({ kind, look, temper, c1, c2 }, Math.floor(t * 5) % 2, true), x + 18, y + 12);
        });
      });
    });
  },
};

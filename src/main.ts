// Boot + main loop. Modes live on a stack; overlays draw on top of the mode beneath them.
import { canvas, view, resize, rect, text, outline, textW, wrap, resetPanels, small, overflow, ui, uiBegin, draw, PAL } from './core/gfx';
import { initInput, endFrame, touch, touchBtns, keys, mouse, input, pressed } from './core/input';
import { cursorSprite, shipFacing, shipFacingSmall, pirateFacing, rocketFacing, rockSprite } from './art';
import { game, setRoot, save } from './game';
import { titleMode } from './modes/title';
import { bestiaryMode } from './modes/bestiary';
import { orbitBody, ambush } from './modes/space';
import { push } from './game';
import { pauseMode } from './modes/pause';

resize();
window.addEventListener('resize', () => resize());
initInput(canvas, view);
// open the page with #aliens on the end to see every alien drawing side by side
setRoot(location.hash === '#aliens' ? bestiaryMode : titleMode);
window.addEventListener('beforeunload', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const stack = game.stack, top = stack[stack.length - 1];
  // ESC pauses a playing screen that has nothing of its own left to close; everything stands still under the pause
  if (pressed('Escape') && top.canPause?.()) push(pauseMode());
  else top.update(dt);
  // draw from the lowest mode still visible beneath the overlays
  let from = game.stack.length - 1;
  while (from > 0 && game.stack[from].overlay) from--;
  uiBegin();
  for (let i = from; i < game.stack.length; i++) {
    resetPanels();
    ui.nav = false;
    ui.enabled = i === game.stack.length - 1; // a covered screen is drawn but cannot be clicked through
    game.stack[i].draw();
  }
  ui.enabled = true;
  ui.nav = false;
  resetPanels();

  // toasts stack upward from the lower middle, clear of the HUD and the player
  let ty = game.toastBase || view.h - 40;
  game.toastBase = 0;
  for (let i = game.toasts.length - 1; i >= 0; i--) {
    const t = game.toasts[i];
    t.t -= dt;
    // long messages wrap instead of running off the screen
    const lines = wrap(t.msg, view.w - 20), h = lines.length * 9 + 2;
    const w = Math.max(...lines.map(textW)) + 8, x = Math.floor((view.w - w) / 2);
    ty -= h - 11;
    rect(x, ty, w, h, 'rgba(12,13,24,0.85)');
    outline(x, ty, w, h, PAL.e);
    lines.forEach((l, k) => text(l, x + 4, ty + 2 + k * 9, t.color));
    ty -= 12;
  }
  game.toasts = game.toasts.filter((t) => t.t > 0);

  if (touch.on)
    for (const b of touchBtns) {
      rect(b.x, b.y, b.w, b.h, keys[b.code] ? 'rgba(115,239,247,0.45)' : 'rgba(148,176,194,0.22)');
      outline(b.x, b.y, b.w, b.h, 'rgba(244,244,244,0.5)');
      text(b.label, b.x + b.w / 2, b.y + b.h / 2 - 3, PAL.w, 1);
    }
  // the mouse pointer is drawn by the game, on the same pixel grid as everything else
  if (mouse.inside && !touch.on && !input.kb) draw(cursorSprite(ui.overButton), Math.floor(mouse.x), Math.floor(mouse.y));
  endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Handy for debugging and automated play-tests.
game.dbg.ambush = ambush; // (play-tests: bring on a pirate of a given level)
game.dbg.shipFacing = shipFacing; game.dbg.shipFacingSmall = shipFacingSmall; game.dbg.pirateFacing = pirateFacing; game.dbg.rocketFacing = rocketFacing; game.dbg.small = small; game.dbg.rockSprite = rockSprite;
game.dbg.orbit = orbitBody; // (play-tests: put the ship straight into orbit)
(window as unknown as Record<string, unknown>).__game = game;
(window as unknown as Record<string, unknown>).__overflow = overflow;

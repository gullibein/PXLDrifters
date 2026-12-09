// Boot + main loop. Modes live on a stack; overlays draw on top of the mode beneath them.
import { canvas, view, resize, rect, text, outline, textW, wrap, resetPanels, small, overflow, ui, uiBegin, draw, PAL, LH } from './core/gfx';
import { initInput, endFrame, touch, touchBtns, keys, mouse, input, pressed } from './core/input';
import { cursorSprite, shipFacing, shipFacingSmall, pirateFacing, rocketFacing, rockSprite } from './art';
import { game, setRoot, save } from './game';
import { titleMode } from './modes/title';
import { bestiaryMode } from './modes/bestiary';
import { orbitBody, ambush } from './modes/space';
import { push } from './game';
import { pauseMode } from './modes/pause';
import { musicFrame, musicNow, musicTurn } from './core/music';
import { soundsFrame, classic, sfx } from './core/audio';
import { SOUND_FX, type Sfx } from './core/sounds';
game.dbg.music = musicNow; game.dbg.musicTurn = musicTurn;
import { makeMusic, patience, prepare, type Song } from './core/synth';
import { SONGS } from './core/songs';
let scene: string | undefined, frameAt = 0; // the music the screen called for last, and when the last frame was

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
  // the music belongs to the topmost screen that names one (panels and dialogs leave it to the screen they cover)
  { let i = game.stack.length - 1; while (i > 0 && game.stack[i].music === undefined) i--; scene = game.stack[i].music; frameAt = performance.now(); musicFrame(scene); soundsFrame(); }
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
    const lines = wrap(t.msg, view.w - 20), h = lines.length * LH + 4;
    const w = Math.max(...lines.map(textW)) + 8, x = Math.floor((view.w - w) / 2);
    ty -= h - 11;
    rect(x, ty, w, h, 'rgba(12,13,24,0.85)');
    outline(x, ty, w, h, PAL.e);
    lines.forEach((l, k) => text(l, x + 4, ty + 2 + k * LH, t.color));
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
// A page that is not seen gets no frames, and the music would stop within a second. So when no frame has come for
// a while, the music is kept going from a timer: one in a worker, which a browser does not slow down for a page in
// the background as it does the page's own (that one is here in case the worker cannot be had).
const waited = patience();
function unseen() { const far = waited(); if (performance.now() - frameAt > 400) musicFrame(scene, far); }
try {
  const w = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 250);'], { type: 'text/javascript' })));
  w.onmessage = unseen;
} catch { /* the page's own timer will have to do */ }
setInterval(unseen, 500);

// Handy for debugging and automated play-tests.
game.dbg.ambush = ambush; // (play-tests: bring on a pirate of a given level)
game.dbg.shipFacing = shipFacing; game.dbg.shipFacingSmall = shipFacingSmall; game.dbg.pirateFacing = pirateFacing; game.dbg.rocketFacing = rocketFacing; game.dbg.small = small; game.dbg.rockSprite = rockSprite;
// (play-tests: render the music off line and measure how loud it is)
game.dbg.songs = SONGS; // (play-tests: the songs, to render changed copies of)
game.dbg.musicTest = async (seconds: number, piece: number | Song = 0) => {
  const ctx = new OfflineAudioContext(2, 44100 * seconds, 44100);
  await prepare(ctx);
  makeMusic(ctx, ctx.destination, typeof piece === 'number' ? SONGS[piece] ?? SONGS[0] : piece).scheduleAll(seconds);
  const buf = await ctx.startRendering(), a = buf.getChannelData(0), b = buf.getChannelData(1);
  const out: { t: number; peak: number; rms: number }[] = [];
  for (let s = 0; s < seconds; s += 12.8) {
    let peak = 0, sum = 0, n = 0;
    for (let i = Math.floor(s * 44100); i < Math.min(a.length, (s + 12.8) * 44100); i++) { peak = Math.max(peak, Math.abs(a[i]), Math.abs(b[i])); sum += a[i] * a[i] + b[i] * b[i]; n += 2; }
    out.push({ t: s, peak: +peak.toFixed(3), rms: +Math.sqrt(sum / n).toFixed(4) });
  }
  return { out, pcm: [a, b] };
};
game.dbg.sfx = sfx; game.dbg.soundFx = SOUND_FX;
// (play-tests: one sound effect rendered off line, as the synthesizer makes it or as the game had it before)
game.dbg.sfxTest = async (kind: Sfx, synth = true, seconds = 2, times = 1, gap = 0.11) => {
  const ctx = new OfflineAudioContext(2, 44100 * seconds, 44100);
  const tr = SOUND_FX.tracks.find((t) => t.name === kind)!;
  const m = synth ? makeMusic(ctx, ctx.destination, SOUND_FX) : null;
  for (let i = 1; i < times; i++) void ctx.suspend(Math.ceil(i * gap * 44100 / 128) * 128 / 44100).then(() => { if (m) m.strike(tr); else classic(ctx, kind); void ctx.resume(); });
  if (m) m.strike(tr); else classic(ctx, kind);
  const buf = await ctx.startRendering();
  return [buf.getChannelData(0), buf.getChannelData(1)];
};
game.dbg.orbit = orbitBody; // (play-tests: put the ship straight into orbit)
(window as unknown as Record<string, unknown>).__game = game;
(window as unknown as Record<string, unknown>).__overflow = overflow;

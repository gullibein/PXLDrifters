// The jukebox (jukebox.html): every piece of the game's music on one page, for listening to outside the game
// (each in the player's own version, where one has been saved in the studio).
//
// Unlike the game it has to keep playing while its tab is in the background, where a browser lets a page run only
// about once a second (or less). So the clock that keeps the notes coming is a worker, which is not slowed down,
// and the notes are scheduled a second and a half ahead (more, where the page turns out to be held up for longer).
import { makeMusic, needsFx, patience, prepare, type Group } from './core/synth';
import { allSongs } from './core/songs';

const PIECES = allSongs(); // (with the changes saved in the studio, if there are any)

const params = new URLSearchParams(location.search);
const SLOT = Math.max(4, +(params.get('slot') ?? 300)); // seconds to a piece when playing them all
const FADE = Math.min(8, SLOT / 3); // ... the last of which it spends dying away
// Seconds of notes kept scheduled: more for a page in the background, which gets to run less often, but not much
// more, because every note that waits its turn costs the sound thread a little.
const waited = patience();
let far = 1.5;
const ahead = () => far;
const GROUPS: [Group, string][] = [
  ['space', 'SPACE, ORBIT AND STATIONS'],
  ['battle', 'BATTLE'],
  ['planet', 'PLANET: PEACEFUL EXPLORING'],
  ['dark', 'PLANET: DARK OR UNKNOWN GROUND'],
  ['danger', 'PLANET: IMMEDIATE DANGER'],
];
const KEY = 'pxldrifters-jukebox';
const $ = (id: string) => document.getElementById(id)!;
const clock = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

let ctx: AudioContext | null = null, out: GainNode | null = null;
let cur: ReturnType<typeof makeMusic> | null = null;
let index = 0; // the piece that is playing, or that PLAY will start
let playing = false, all = false, fading = false, startAt = 0;
let volume = 65;
let fx = false; // the bit crusher and the grains are loaded
try {
  const s = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  if (s.index >= 0 && s.index < PIECES.length) index = s.index | 0;
  all = !!s.all;
  if (s.volume >= 0 && s.volume <= 100) volume = +s.volume;
} catch { /* no browser storage: start from the top */ }
const remember = () => { try { localStorage.setItem(KEY, JSON.stringify({ index, all, volume })); } catch { /* as above */ } };

function sound(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'playback' }); // (unbroken sound matters here, a quick answer does not)
    // (the game keeps its music under its sound effects; here it is all there is, so it is turned up, with a
    // limiter after it so that the loudest moment of the loudest piece cannot clip)
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -3; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.003; limit.release.value = 0.1;
    out = ctx.createGain();
    out.connect(limit); limit.connect(ctx.destination);
    setVolume();
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return ctx;
}
function setVolume() { if (out && ctx) out.gain.setTargetAtTime((volume / 100) * 3, ctx.currentTime, 0.05); }

function start(i: number) {
  const c = sound(), now = c.currentTime;
  cur?.end(now, 0.3);
  index = (i + PIECES.length) % PIECES.length;
  if (needsFx(PIECES[index]) && !fx) { cur = null; void prepare(c).then(() => { fx = true; if (index === (i + PIECES.length) % PIECES.length) start(i); }); return; } // (its effects have to be loaded first)
  cur = makeMusic(c, out!, PIECES[index]);
  playing = true; fading = false; startAt = now;
  cur.frame(now, true, ahead());
  remember(); draw();
}
function stop() {
  if (ctx) cur?.end(ctx.currentTime, 0.15);
  cur = null; playing = false; fading = false;
  draw();
}
/** The clock: keeps the notes of the next few seconds scheduled, and (playing them all) moves on when a piece's time is up. */
function tick() {
  far = waited();
  if (!playing || !ctx) return;
  if (ctx.state !== 'running') { ctx.resume().catch(() => {}); return; }
  const now = ctx.currentTime, at = now - startAt;
  if (all && at >= SLOT) { start(index + 1); return; }
  if (all && !fading && at >= SLOT - FADE) { fading = true; cur?.end(now, FADE / 4); cur = null; }
  cur?.frame(now, true, ahead());
}

// ---------------------------------------------------------------- the page
const list = $('list');
const rows: HTMLButtonElement[] = [];
for (const [group, title] of GROUPS) {
  const h = document.createElement('h2');
  h.textContent = title;
  list.append(h);
  PIECES.forEach((p, i) => {
    if (p.group !== group) return;
    const b = document.createElement('button');
    b.className = 'piece';
    const box = document.createElement('span'), name = document.createElement('b'), about = document.createElement('small');
    box.className = 'box'; name.textContent = p.name; about.textContent = p.about;
    b.append(box, name, about);
    b.onclick = () => (playing && index === i ? stop() : start(i));
    rows[i] = b;
    list.append(b);
  });
}
function draw() {
  rows.forEach((b, i) => {
    b.classList.toggle('on', playing && i === index);
    b.classList.toggle('next', playing && all && i === (index + 1) % PIECES.length);
    b.setAttribute('aria-pressed', String(playing && i === index));
  });
  $('play').textContent = playing ? 'Stop' : 'Play';
  $('all').classList.toggle('on', all);
  $('all').setAttribute('aria-pressed', String(all));
  $('alltext').textContent = 'Play all: ' + (SLOT % 60 ? SLOT + ' s' : SLOT / 60 + ' min') + ' each, round and round';
  $('name').textContent = playing ? PIECES[index].name : 'NOTHING PLAYING';
  time();
}
function time() {
  const at = playing && ctx ? Math.max(0, ctx.currentTime - startAt) : 0;
  $('time').textContent = playing ? (all ? clock(at) + ' / ' + clock(SLOT) : clock(at)) : '';
  $('then').textContent = !playing ? 'Pick a piece below, or play them all' : all ? 'Then: ' + PIECES[(index + 1) % PIECES.length].name : 'Plays until you stop it';
  ($('bar') as HTMLElement).style.width = (playing && all ? Math.min(100, (at / SLOT) * 100) : 0) + '%';
  document.title = (playing ? PIECES[index].name + ' - ' : '') + 'PXLDrifters jukebox';
}
$('play').onclick = () => (playing ? stop() : start(index));
$('prev').onclick = () => start(index - 1);
$('next').onclick = () => start(index + 1);
$('all').onclick = () => {
  all = !all;
  if (all && !playing) start(index); // (turning it on is also the button that starts it)
  else if (all && ctx) startAt = ctx.currentTime; // the piece that is playing gets its full time from now
  else if (!all && playing && !cur) start(index); // it was dying away to make room for the next: bring it back
  fading = false;
  remember(); draw();
};
const vol = $('vol') as HTMLInputElement;
vol.value = String(volume);
vol.oninput = () => { volume = +vol.value; setVolume(); remember(); };
document.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLElement && /^(BUTTON|INPUT)$/.test(e.target.tagName)) return;
  if (e.code === 'Space') { e.preventDefault(); if (playing) stop(); else start(index); }
  if (e.code === 'ArrowRight') start(index + 1);
  if (e.code === 'ArrowLeft') start(index - 1);
});

// the clock: a worker (a page in the background has its own timers slowed down, a worker's are not), with the
// page's own timer as well in case the worker cannot be made
try {
  const w = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 250);'], { type: 'text/javascript' })));
  w.onmessage = tick;
} catch { /* no workers here: the page's own timer below does it alone */ }
setInterval(() => { tick(); time(); }, 500);
document.addEventListener('visibilitychange', tick);
// a song saved in the studio (in another tab) is played that way from the next time it is started
window.addEventListener('storage', (e) => {
  if (e.key !== 'pxldrifters-songs') return;
  const fresh = allSongs();
  PIECES.forEach((p, i) => { const f = fresh.find((x) => x.name === p.name); if (f) PIECES[i] = f; });
});
draw();
(window as unknown as Record<string, unknown>).__juke = { sound: () => ({ ctx, out }), state: () => ({ index, name: PIECES[index].name, playing, all, fading, at: ctx ? ctx.currentTime - startAt : 0, ctx: ctx?.state, slot: SLOT, pieces: PIECES.length }) };

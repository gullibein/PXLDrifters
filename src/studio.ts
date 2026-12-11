// The studio (studio.html): a synthesizer and mixer for changing the game's music. Every song is plain data (see
// synth.ts): this page shows all of it as knobs, sliders, switches and grids, plays the song while it is changed,
// and keeps the result in the browser, where the game and the jukebox find it (see allSongs in songs.ts).
import { makeMusic, prepare, roomShape, hall, patience, type Song, type Track, type Wave, type FType, type Mode, type Note, type Group } from './core/synth';
import { SONGS, SOUNDS, allSongs, builtIn, saveSong, forgetSong, savedSongs, tidy, voice, rule, strip } from './core/songs';

// Seconds of notes kept scheduled. While the page is being worked in: little, so that little has to be made again
// when something is changed (a change is heard at once: see watch in synth.ts), but enough that a busy page does
// not make the music stumble. A page that is not being looked at (in the
// background, or behind another window) schedules further ahead, in case it is held up: but only as far as it has
// to (see patience in synth.ts), because every note that waits its turn costs the sound thread, and music left
// playing behind other work is where that is least to spare. When the page is in front again, what was scheduled
// beyond the next moment is taken back (see trim in synth.ts).
const NEAR = 0.7;
const waited = patience();
let AHEAD = NEAR, forced = 0, far = 1.5;
const KEY = 'pxldrifters-studio';
const SLOT = Math.max(4, +(new URLSearchParams(location.search).get('slot') ?? 300)); // seconds to a song when playing them all ...
const FADE = Math.min(8, SLOT / 3); // ... the last of which it spends dying away
const $ = (id: string) => document.getElementById(id)!;
type Kid = Node | string | null | false | undefined;
/** make an element: h('div', { class: 'row', onclick }, child, 'text') */
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const k of Object.keys(props)) {
    const v = props[k];
    if (v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') (e as unknown as Record<string, unknown>)[k] = v;
    else if (k === 'class') e.className = String(v);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids) if (c) e.append(c);
  return e;
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));

// ---------------------------------------------------------------- notes by name
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** 60 is C4, 61 is C#4 (a pitch between two notes is shown as a number) */
const noteName = (m: number) => (Number.isInteger(m) ? NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1) : String(+m.toFixed(2)));
function parseNote(s: string): number | null {
  const t = s.trim(), m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(t);
  if (m) return [9, 11, 0, 2, 4, 5, 7]['abcdefg'.indexOf(m[1].toLowerCase())] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3] + 1) * 12;
  return t !== '' && isFinite(+t) ? +t : null;
}

// ---------------------------------------------------------------- the song, and what has been done to it
let song: Song = copy(SONGS[0]);
let sel = 0; // the track being edited
let dirty = false;
let past: string[] = [], future: string[] = [];
let volume = 65, all = false, testNote = 48; // (testNote: the lowest of the keys for trying a sound)
try {
  const s = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  if (s.volume >= 0 && s.volume <= 100) volume = +s.volume;
  all = !!s.all;
  const first = allSongs().find((x) => x.name === s.song);
  if (first) song = first;
} catch { /* no browser storage: start with the first song */ }
const remember = () => { try { localStorage.setItem(KEY, JSON.stringify({ volume, all, song: song.name })); } catch { /* as above */ } };
const track = (): Track | undefined => song.tracks[sel];

// ---------------------------------------------------------------- sound
let ctx: AudioContext | null = null, out: GainNode | null = null, scope: AnalyserNode | null = null;
let cur: ReturnType<typeof makeMusic> | null = null;
let playing = false, needApply = false, starting: Promise<void> | null = null;
let paused = false, pausedAt = 0; // held where it is (PAUSE), and since when
let startAt = 0, fading = false; // playing them all: when this song's time began, and whether it is dying away to make room for the next
let noWorklet = false; // this browser will not run the bit crusher and the grains
/** the sound output and the player for the song (made at the first click: a browser will not make sound before one) */
function ensure(): Promise<void> {
  if (!starting) starting = (async () => {
    // (asked to favour unbroken sound over a quick answer: a slow machine then has more time for each piece of sound)
    ctx = new AudioContext({ latencyHint: 'playback' });
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -3; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.003; limit.release.value = 0.1;
    out = ctx.createGain(); scope = ctx.createAnalyser(); scope.fftSize = 1024;
    out.connect(limit); limit.connect(ctx.destination); out.connect(scope);
    setVolume();
    if (!(await prepare(ctx))) { noWorklet = true; drawEditor(); }
  })();
  return starting.then(() => {
    if (ctx!.state !== 'running') void ctx!.resume().catch(() => {});
    if (!cur) cur = makeMusic(ctx!, out!, song, true);
  });
}
function setVolume() { if (out && ctx) out.gain.setTargetAtTime((volume / 100) * 3, ctx.currentTime, 0.05); }
async function play() {
  await ensure();
  playing = true;
  if (paused) startAt += ctx!.currentTime - pausedAt; else startAt = ctx!.currentTime; // (playing them all: the time it was held does not count)
  paused = false;
  cur!.frame(ctx!.currentTime, true, AHEAD);
  drawDeck();
}
/** held where it is: PAUSE again, or PLAY, carries on with the very next step */
function pause() {
  if (paused) { void play(); return; }
  if (!playing || !ctx || !cur) return;
  if (fading) swap(true);
  cur.pause(ctx.currentTime);
  playing = false; paused = true; pausedAt = ctx.currentTime;
  drawDeck();
}
function stop() {
  playing = false; paused = false;
  if (fading) swap(true); // (it was dying away to make room for the next song: here it is again, for the next PLAY)
  if (ctx && cur) cur.frame(ctx.currentTime, false);
  drawDeck();
}
/** the song is another object now (another song, or a step back): a new player for it, carrying on where the old one was */
function swap(keepPlace: boolean) {
  fading = false;
  if (!ctx || !cur) return;
  const at = keepPlace ? cur.where()?.section ?? 0 : 0;
  cur.end(ctx.currentTime, 0.04);
  cur = makeMusic(ctx, out!, song, true);
  cur.rewind(at);
  if (playing) cur.frame(ctx.currentTime, true, AHEAD);
}
function tick() {
  far = waited();
  if (!forced && AHEAD !== NEAR) AHEAD = far;
  if (!playing || !ctx || !cur) return;
  if (ctx.state !== 'running') { void ctx.resume().catch(() => {}); return; }
  const now = ctx.currentTime;
  if (all) {
    // playing them all: a song dies away at the end of its time and the next one starts. One with changes that are
    // not saved is held (they would be lost), and moves on once they are saved.
    if (dirty) { if (fading) swap(true); }
    else if (fading) { if (now - startAt >= SLOT) { nextSong(); return; } }
    else if (now - startAt >= SLOT - FADE) { startAt = now - (SLOT - FADE); fading = true; cur.end(now, FADE / 4); return; }
  } else if (fading) swap(true);
  if (!fading) cur.frame(now, true, AHEAD);
}
// ---------------------------------------------------------------- the keyboard
// The keyboard has a small player of its own, apart from the song's, holding only the chosen track: its sound and
// its effects and its reverb, with the song's echo. So a key always sounds, whether the song is playing or not and
// whether the track is switched off in the mixer or not, and nothing of the song comes out with it.
const KEY_LEVEL = 0.16; // a key is at least as loud as a note played this loud (a quiet track is brought up to it)
let keysPlayer: ReturnType<typeof makeMusic> | null = null, keysSong: Song | null = null, keysTrack: Track | null = null, keysOf: Track | null = null;
let keysIdle = 0;
/** the keyboard's player follows the chosen track and what has been changed in it */
function keysFollow(): Track | null {
  const tr = track();
  if (!ctx || !out || !tr) return null;
  if (!keysTrack || keysOf !== tr) { keysTrack = { name: tr.name, mute: false, solo: false, arr: '', voice: tr.voice, rule: tr.rule, mix: { ...tr.mix } }; keysOf = tr; }
  keysTrack.voice = tr.voice; keysTrack.rule = tr.rule;
  Object.assign(keysTrack.mix, tr.mix, { vol: 1 }); // (the fader of the mixer is left out of it, like its OFF and SOLO)
  const gain = song.gain * clamp(KEY_LEVEL / Math.max(0.005, tr.rule.vel), 1, 10);
  if (!keysSong) keysSong = { ...song, tracks: [] };
  Object.assign(keysSong, { step: song.step, steps: song.steps, echo: song.echo, chords: song.chords, gain, tracks: [keysTrack] });
  if (!keysPlayer) keysPlayer = makeMusic(ctx, out, keysSong, true); else keysPlayer.apply();
  return keysTrack;
}
const held = new Map<number, (() => void) | null>(); // the keys that are down, each with the way to let its note go (none yet: its sound has not started)
let keyButtons = new Map<number, HTMLElement>();
/** a key goes down: its note sounds until the key is let go (a struck sound dies away by itself) */
function keyDown(m: number) {
  if (held.has(m)) return;
  held.set(m, null);
  keyButtons.get(m)?.classList.add('down');
  clearTimeout(keysIdle);
  void ensure().then(() => {
    const t = keysFollow();
    if (!t || !keysPlayer) return;
    if (!held.has(m)) keysPlayer.audition(t, m); // (let go before the sound was ready, the first time: a short note all the same)
    else if (!held.get(m)) held.set(m, keysPlayer.press(t, m));
  });
}
function keyUp(m: number) {
  if (!held.has(m)) return;
  held.get(m)?.();
  held.delete(m);
  keyButtons.get(m)?.classList.remove('down');
  // (left alone for a while, the keyboard's player is put away, to spare the machine)
  clearTimeout(keysIdle);
  if (!held.size) keysIdle = window.setTimeout(() => { if (held.size) return; if (ctx) keysPlayer?.end(ctx.currentTime, 0.1); keysPlayer = null; keysTrack = null; keysOf = null; }, 40000);
}
// The computer's keys, laid out as a piano the way music programs do it: the bottom row of letters is the white
// keys of the first octave shown, with the black keys on the row above it; the row from Q is the second octave,
// with its black keys among the numbers. (By the place of the key, so it is the same on every keyboard layout.)
const TYPED: Record<string, number> = {
  KeyZ: 0, KeyS: 1, KeyX: 2, KeyD: 3, KeyC: 4, KeyV: 5, KeyG: 6, KeyB: 7, KeyH: 8, KeyN: 9, KeyJ: 10, KeyM: 11, Comma: 12, KeyL: 13, Period: 14, Semicolon: 15, Slash: 16,
  KeyQ: 12, Digit2: 13, KeyW: 14, Digit3: 15, KeyE: 16, KeyR: 17, Digit5: 18, KeyT: 19, Digit6: 20, KeyY: 21, Digit7: 22, KeyU: 23, KeyI: 24, Digit9: 25, KeyO: 26, Digit0: 27, KeyP: 28,
};
const typed = new Map<string, number>(); // the computer's keys that are down, and the note of each

/** the page went into the background, or came back in front: how far ahead the music is scheduled follows */
function attend() {
  const was = AHEAD;
  AHEAD = forced > 0 ? forced : !document.hidden && document.hasFocus() ? NEAR : far;
  if (AHEAD < was && playing && ctx && cur && !fading) cur.trim(ctx.currentTime, AHEAD);
  tick();
}
/** the songs in the order of the list at the top */
const inOrder = () => { const l = allSongs(); return GROUPS.flatMap(([g]) => l.filter((x) => x.group === g)); };
function nextSong() {
  const l = inOrder(), next = l[(l.findIndex((x) => x.name === song.name) + 1) % l.length];
  if (next) { load(next, true); remember(); }
}
const clock = (sec: number) => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');

// ---------------------------------------------------------------- changes
/** something was changed (done: the change is complete, so it becomes a step that UNDO goes back over) */
function touched(done = true) {
  dirty = true; needApply = true;
  if (done) {
    const j = JSON.stringify(song);
    if (j !== past[past.length - 1]) { past.push(j); future = []; if (past.length > 120) past.shift(); }
  }
  drawStatus();
}
function load(s: Song, fresh: boolean) {
  paused = false;
  song = s; sel = clamp(sel, 0, Math.max(0, song.tracks.length - 1));
  if (fresh) { past = [JSON.stringify(song)]; future = []; dirty = false; sel = 0; if (ctx) startAt = ctx.currentTime; }
  swap(!fresh);
  drawAll();
}
/**
 * A step back, or forward again: the song becomes what it was then, without the music stopping. What is playing is
 * this very song and these very tracks, so they are kept and only filled in again: it is heard as if every knob had
 * been turned back by hand. (A track is found again by its name, or failing that by its place in the list.)
 */
function restore(j: string) {
  const then = JSON.parse(j) as Song, old = song.tracks, used = new Set<Track>();
  const kept: (Track | undefined)[] = then.tracks.map((t, i) => {
    const m = old[i] && old[i].name === t.name && !used.has(old[i]) ? old[i] : old.find((o) => o.name === t.name && !used.has(o));
    if (m) used.add(m);
    return m;
  });
  then.tracks.forEach((_, i) => { if (!kept[i] && old[i] && !used.has(old[i])) { kept[i] = old[i]; used.add(old[i]); } });
  const fill = (into: object, from: object) => { for (const k of Object.keys(into)) delete (into as Record<string, unknown>)[k]; return Object.assign(into, from); };
  const tracks = then.tracks.map((t, i) => (kept[i] ? fill(kept[i]!, t) as Track : t));
  fill(song, { ...then, tracks });
  sel = clamp(sel, 0, Math.max(0, song.tracks.length - 1));
  dirty = true; needApply = true;
  drawAll();
}
function undo() { if (past.length < 2) return; future.push(past.pop()!); restore(past[past.length - 1]); }
function redo() { const j = future.pop(); if (!j) return; past.push(j); restore(j); }

// ---------------------------------------------------------------- controls
interface K {
  min: number; max: number; def?: number;
  log?: boolean; // the knob moves in ratios (pitches, times)
  curve?: number; // above 1: finer at the low end
  int?: boolean; dp?: number; unit?: string;
  show?: (v: number) => string;
  hint?: string;
  late?: boolean; // only tell the music when the knob is let go (for changes that take a moment)
  peek?: () => void; // called at every change, also while a late knob is still being turned
}
type Bag = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const COL = { bg: '#0c0d18', line: '#333c57', soft: '#94b0c2', navy: '#29366f', sky: '#41a6f6', cyan: '#73eff7', white: '#f4f4f4', yellow: '#ffcd75', green: '#a7f070', dim: '#566c86' };
/** A knob for the number obj[key]. */
function knob(label: string, obj: Bag, key: string, k: K, after?: () => void): HTMLElement {
  const dp = k.dp ?? (k.int ? 0 : 2);
  const toPos = (v: number) => clamp(k.log ? Math.log(Math.max(v, k.min) / k.min) / Math.log(k.max / k.min) : Math.pow((v - k.min) / (k.max - k.min), 1 / (k.curve ?? 1)), 0, 1);
  const fromPos = (p: number) => (k.log ? k.min * Math.pow(k.max / k.min, p) : k.min + (k.max - k.min) * Math.pow(p, k.curve ?? 1));
  const fmt = (v: number) => (k.show ? k.show(v) : (+v.toFixed(dp)) + (k.unit ? ' ' + k.unit : ''));
  const cv = h('canvas', { width: 20, height: 20, tabindex: 0, role: 'slider', 'aria-label': label, 'aria-valuemin': k.min, 'aria-valuemax': k.max });
  const val = h('button', { class: 'val', title: 'Click to type a value' });
  const box = h('div', { class: 'knob', title: k.hint }, h('span', {}, label), cv, val);
  const g = cv.getContext('2d')!;
  function paint() {
    const v = +obj[key], p = toPos(v), zero = k.min < 0 && k.max > 0 ? toPos(0) : 0;
    g.clearRect(0, 0, 20, 20);
    // a ring of lights up to where the knob is (from the middle, for a knob that goes both ways)
    for (let i = 0; i <= 12; i++) {
      const q = i / 12, a = ((135 + 270 * q) * Math.PI) / 180, lit = q >= Math.min(p, zero) - 0.001 && q <= Math.max(p, zero) + 0.001 && (p !== zero || zero > 0);
      g.fillStyle = lit ? COL.green : COL.line;
      g.fillRect(Math.round(9.5 + Math.cos(a) * 9), Math.round(9.5 + Math.sin(a) * 9), 1, 1);
    }
    for (let y = 3; y < 17; y++) for (let x = 3; x < 17; x++) {
      const d = Math.hypot(x - 9.5, y - 9.5);
      if (d < 6.6) { g.fillStyle = d > 5.4 ? COL.sky : y < 9 && x < 10 && d < 4.5 ? '#35468c' : COL.navy; g.fillRect(x, y, 1, 1); }
    }
    const a = ((135 + 270 * p) * Math.PI) / 180;
    g.fillStyle = COL.white;
    for (const r of [2.2, 3.4, 4.6]) g.fillRect(Math.round(9.5 + Math.cos(a) * r - 0.5), Math.round(9.5 + Math.sin(a) * r - 0.5), 1, 1);
    val.textContent = fmt(v);
    cv.setAttribute('aria-valuenow', String(v)); cv.setAttribute('aria-valuetext', fmt(v));
  }
  const places = k.dp === 0 ? 0 : Math.max(dp, 2) + 1; // (kept a little finer than it is shown)
  const round = (v: number) => { v = clamp(v, k.min, k.max); return k.int ? Math.round(v) : +v.toFixed(places); };
  function put(v: number, done: boolean) {
    v = round(v);
    const was = obj[key];
    obj[key] = v;
    paint(); k.peek?.();
    if ((v !== was || done) && (!k.late || done)) { touched(done); after?.(); }
  }
  let drag: { x: number; y: number; p: number } | null = null;
  cv.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY, p: toPos(+obj[key]) }; cv.setPointerCapture(e.pointerId); cv.focus(); e.preventDefault(); };
  cv.onpointermove = (e) => {
    if (!drag) return;
    const d = ((drag.y - e.clientY) + (e.clientX - drag.x)) / (e.shiftKey ? 700 : 170);
    put(fromPos(clamp(drag.p + d, 0, 1)), false);
  };
  cv.onpointerup = cv.onpointercancel = () => { if (drag) { drag = null; put(+obj[key], true); } };
  cv.ondblclick = () => { if (k.def !== undefined) put(k.def, true); };
  // (a key held down is one change, not a hundred: it is counted when the key is let go)
  let keyed = false;
  cv.onkeydown = (e) => {
    const dir = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 0;
    const v = +obj[key];
    let n: number;
    if (dir) {
      n = k.int ? v + dir : round(fromPos(clamp(toPos(v) + dir * (e.shiftKey ? 0.002 : 0.01), 0, 1)));
      if (n === v) n = v + dir * Math.pow(10, -places); // (the smallest step there is, where the knob is at its finest)
    } else if (e.key === 'Home') n = k.min; else if (e.key === 'End') n = k.max; else return;
    e.preventDefault();
    keyed = true; put(n, false);
  };
  cv.onkeyup = cv.onblur = () => { if (keyed) { keyed = false; put(+obj[key], true); } };
  val.onclick = () => {
    const inp = h('input', { type: 'number', step: 'any', value: String(+(+obj[key]).toFixed(places)), 'aria-label': label });
    const done = (keep: boolean) => { if (keep && inp.value !== '' && isFinite(+inp.value)) put(+inp.value, true); inp.replaceWith(val); };
    inp.onblur = () => done(true);
    inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); if (e.key === 'Escape') { inp.onblur = null; done(false); } e.stopPropagation(); };
    val.replaceWith(inp); inp.focus(); inp.select();
  };
  paint();
  return box;
}
/** a choice among a few named things (the bare list, for the heading of a group) */
function choose<T extends string>(label: string, obj: Bag, key: string, options: [T, string][], after?: () => void, hint?: string): HTMLSelectElement {
  const s = h('select', { class: 'small', 'aria-label': label, title: hint });
  for (const [v, t] of options) s.append(h('option', { value: v }, t));
  s.value = obj[key];
  s.onchange = () => { obj[key] = s.value; touched(); after?.(); };
  return s;
}
/** the same with its name beside it */
function pick<T extends string>(label: string, obj: Bag, key: string, options: [T, string][], cls = '', after?: () => void): HTMLElement {
  const s = choose(label, obj, key, options, after);
  s.className = '';
  return h('label', { class: 'field ' + cls }, label, s);
}
function textField(label: string, obj: Bag, key: string, cls = '', max = 28, after?: () => void): HTMLElement {
  const i = h('input', { type: 'text', value: obj[key], maxlength: max, 'aria-label': label });
  i.onchange = () => { obj[key] = i.value; touched(); after?.(); };
  i.onkeydown = (e) => e.stopPropagation();
  return h('label', { class: 'field ' + cls }, label, i);
}
/** a list of numbers (or, with `names`, of notes) written out with spaces between */
function listField(label: string, obj: Bag, key: string, o: { names?: boolean; hint?: string; plus?: number; wide?: boolean; min?: number } = {}, after?: () => void): HTMLElement {
  const plus = o.plus ?? 0;
  const show = () => (obj[key] as number[]).map((v) => (o.names ? noteName(v) : String(v + plus))).join(' ');
  const i = h('input', { type: 'text', value: show(), 'aria-label': label, title: o.hint, size: 8 });
  i.onchange = () => {
    const words = i.value.split(/[\s,]+/).filter(Boolean), vals = words.map((w) => (o.names ? parseNote(w) : isFinite(+w) ? +w - plus : null));
    if (vals.some((v) => v === null) || vals.length < (o.min ?? 0)) { i.classList.add('bad'); return; }
    i.classList.remove('bad');
    obj[key] = vals; i.value = show(); touched(); after?.();
  };
  i.onkeydown = (e) => e.stopPropagation();
  return h('label', { class: 'field' + (o.wide ? ' wide' : ''), title: o.hint }, label, i);
}
/** a small picture for a button, from rows of '#' and '.' (each '#' is one square of it) */
function icon(rows: string[], color = COL.white): HTMLCanvasElement {
  const c = h('canvas', { width: rows[0].length, height: rows.length, 'aria-hidden': 'true', style: 'display:block;width:' + rows[0].length * 2 + 'px;height:' + rows.length * 2 + 'px' });
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '#') g.fillRect(x, y, 1, 1); }));
  return c;
}
const PLUS = ['.........', '....#....', '....#....', '....#....', '.#######.', '....#....', '....#....', '....#....', '.........'];
const TWO = ['...######', '...#....#', '######..#', '#....#..#', '#....#..#', '#....####', '#....#...', '######...', '.........'];
const BIN = ['...###...', '.#######.', '.........', '..#####..', '..#.#.#..', '..#.#.#..', '..#.#.#..', '..#####..', '.........'];
// the pictures of the buttons of the top bar
const I_PLAY = ['.........', '.##......', '.####....', '.######..', '.#######.', '.######..', '.####....', '.##......', '.........'];
const I_PAUSE = ['.........', '.###.###.', '.###.###.', '.###.###.', '.###.###.', '.###.###.', '.###.###.', '.###.###.', '.........'];
const I_STOP = ['.........', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.........'];
const I_PREV = ['.........', '.##....#.', '.##..###.', '.##.####.', '.#######.', '.##.####.', '.##..###.', '.##....#.', '.........'];
const I_NEXT = I_PREV.map((r) => [...r].reverse().join(''));
const I_FIRST = ['.........', '...#....#', '..##...##', '.###..###', '####.####', '.###..###', '..##...##', '...#....#', '.........'];
const I_ALL = ['.....#...', '..#####..', '.#...#.#.', '.#.....#.', '.#.....#.', '.#.....#.', '.#.#...#.', '..#####..', '...#.....'];
const I_SAVE = ['########.', '#.#..#.##', '#.#..#..#', '#.####..#', '#.......#', '#.#####.#', '#.#...#.#', '#.#...#.#', '#########'];
const I_UNDO = ['.........', '...#.....', '..#......', '.######..', '..#....#.', '...#...#.', '.......#.', '...####..', '.........'];
const I_REDO = I_UNDO.map((r) => [...r].reverse().join(''));
const I_BACK = ['.........', '.#.###...', '.##...#..', '.###...#.', '.......#.', '.#.....#.', '..#...#..', '...###...', '.........'];
const I_EXPORT = ['....#....', '....#....', '....#....', '..#.#.#..', '...###...', '....#....', '.#.....#.', '.#######.', '.........'];
const I_EXPORTALL = ['..#...#..', '..#...#..', '#.#.#.#.#', '.###.###.', '..#...#..', '.........', '#.......#', '#########', '.........'];
const I_IMPORT = ['....#....', '...###...', '..#.#.#..', '....#....', '....#....', '....#....', '.#.....#.', '.#######.', '.........'];
const I_GAME = ['...######', '...#....#', '...######', '...#....#', '...#....#', '.###..###', '####.####', '.##...##.', '.........'];
// the four waves, as they would look on a screen
const WAVE_ICON: Record<Wave, string[]> = {
  sine: ['.........', '..##.....', '.#..#....', '#....#..#', '.....#..#', '......##.', '.........'],
  triangle: ['.........', '..#......', '.#.#.....', '#...#...#', '.....#.#.', '......#..', '.........'],
  sawtooth: ['.........', '....#...#', '...##..##', '..#.#.#.#', '.#..##..#', '#...#...#', '.........'],
  square: ['.........', '#####....', '#...#....', '#...#...#', '....#...#', '....#####', '.........'],
};
const GRIP = ['.....', '.#.#.', '.....', '.#.#.', '.....', '.#.#.', '.....', '.#.#.', '.....'];
/** a box of controls with a heading (the heading may carry a control or two of its own) */
const group = (title: Kid | Kid[], ...kids: Kid[]) => h('fieldset', { class: 'grp' }, h('legend', {}, ...(Array.isArray(title) ? title : [title])), ...kids);
const row = (...kids: Kid[]) => h('div', { class: 'row' }, ...kids);
const pair = (...kids: Kid[]) => h('div', { class: 'pair' }, ...kids);
const note = (t: string) => h('p', { class: 'note' }, t);
const FILTERS: [FType, string][] = [['none', 'OFF'], ['lowpass', 'LOW PASS'], ['highpass', 'HIGH PASS'], ['bandpass', 'BAND PASS']];
const FILTER_HINT = 'Low pass: duller. High pass: thinner. Band pass: nasal.';
const WAVES: [Wave, string][] = [['sine', 'SINE'], ['triangle', 'TRIANGLE'], ['sawtooth', 'SAW'], ['square', 'SQUARE']];
const WAVE_HINT = 'Sine: pure. Triangle: soft. Saw: bright. Square: hollow.';
const HZ = (v: number) => (v >= 1000 ? +(v / 1000).toFixed(2) + ' kHz' : Math.round(v) + ' Hz');
const SEC = (v: number) => (v < 1 ? Math.round(v * 1000) + ' ms' : +v.toFixed(2) + ' s');
const PCT = (v: number) => Math.round(v * 100) + '%';

let shown = { part: -1, chord: -1, step: -1 }; // what the moving marks on the page show now
let thenName = ''; // playing them all: the song that comes after this one
let mine = new Set(Object.keys(savedSongs())); // the names of the songs saved in this browser

// ---------------------------------------------------------------- the top bar
function drawDeck() {
  $('play').classList.toggle('on', playing);
  ($('stop') as HTMLButtonElement).disabled = !playing && !paused;
  $('pause').classList.toggle('on', paused);
  $('pause').setAttribute('aria-pressed', String(paused));
  ($('pause') as HTMLButtonElement).disabled = !playing && !paused;
  $('all').classList.toggle('on', all);
  $('all').setAttribute('aria-pressed', String(all));
  $('all').title = 'Play all: plays every song in turn, ' + (SLOT % 60 ? SLOT + ' seconds' : SLOT / 60 + ' minutes') + ' each, round and round. A song with changes that are not saved is held until they are saved.';
}
function drawStatus() {
  const own = !SONGS.some((s) => s.name === song.name), kept = mine.has(song.name);
  const sv = $('save');
  sv.classList.toggle('dirty', dirty);
  sv.title = (dirty ? 'CHANGED, NOT SAVED. ' : kept ? 'Saved in this browser: the game and the jukebox play this version. ' : 'As it comes with the game. ') + 'Save (Ctrl+S) keeps this song in this browser. The game and the jukebox on this site then play it your way.';
  ($('undo') as HTMLButtonElement).disabled = past.length < 2;
  ($('redo') as HTMLButtonElement).disabled = !future.length;
  const rv = $('revert') as HTMLButtonElement;
  if (rv.dataset.own !== String(own)) { rv.dataset.own = String(own); rv.replaceChildren(icon(own ? BIN : I_BACK)); }
  rv.title = own ? 'Delete song: remove this song of yours from this browser' : 'Back to original: throw away your version of this song and go back to the one that comes with the game';
  rv.setAttribute('aria-label', own ? 'Delete song' : 'Back to original');
  rv.disabled = own ? !kept : !kept && !dirty;
  ($('fresh') as HTMLButtonElement).disabled = !(dirty && !own) && ![...mine].some((n) => SONGS.some((x) => x.name === n));
  document.title = (dirty ? '* ' : '') + song.name + ' - PXLDrifters studio';
}
const GROUPS: [Group, string][] = [['space', 'SPACE, ORBIT AND STATIONS'], ['battle', 'BATTLE'], ['planet', 'PLANET: PEACEFUL'], ['dark', 'PLANET: DARK'], ['danger', 'PLANET: DANGER']];
function drawPicker() {
  const s = $('song') as HTMLSelectElement, list = allSongs();
  mine = new Set(Object.keys(savedSongs()));
  s.replaceChildren();
  for (const [g, title] of GROUPS) {
    const og = h('optgroup', { label: title });
    for (const x of list) if (x.group === g) og.append(h('option', { value: x.name }, x.name + (mine.has(x.name) ? '  (yours)' : '')));
    if (og.children.length) s.append(og);
  }
  if (!list.some((x) => x.name === song.name)) s.append(h('option', { value: song.name }, song.name + '  (not saved)'));
  const l = inOrder();
  thenName = l[(l.findIndex((x) => x.name === song.name) + 1) % l.length]?.name ?? '';
  s.value = song.name;
}
function save() {
  const s = copy(song);
  for (const t of s.tracks) t.solo = false;
  if (!saveSong(s)) { alert('This browser would not keep the song. EXPORT saves it as a file instead.'); return; }
  dirty = false; remember(); drawPicker(); drawStatus();
}
function download(name: string, text: string) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name });
  document.body.append(a); a.click(); a.remove();
}

// ---------------------------------------------------------------- the song as a whole
function drawSong() {
  // (the speed is kept as the length of a step; shown as steps a minute, which is easier to think in)
  const speed = { get v() { return 60 / song.step; }, set v(n: number) { song.step = +(60 / n).toFixed(4); } };
  tryBox = h('fieldset', { class: 'grp', id: 'try' });
  $('songpanel').replaceChildren(
    row(
      h('h2', {}, 'SONG'),
      textField('Name', song, 'name', 'inline', 28, () => { drawStatus(); }),
      pick('Plays in', song, 'group', GROUPS, 'inline'),
      textField('About', song, 'about', 'inline wide', 140),
    ),
    h('div', { class: 'pair tight', style: 'margin-top:6px' },
      group('TIME AND LEVEL',
        row(
          knob('Speed', speed, 'v', { min: 30, max: 900, log: true, dp: 0, def: 200, show: (v) => Math.round(v) + ' /min', hint: 'Steps a minute. Every rhythm in the song is counted in steps.' }),
          knob('Steps', song, 'steps', { min: 1, max: 96, int: true, hint: 'How many steps each chord lasts' }),
          knob('Parts', song, 'sections', { min: 1, max: 32, int: true, late: true, hint: 'How many parts the arrangement has (each part lasts one chord). It goes round and round.' }, () => {
            for (const t of song.tracks) t.arr = t.arr.padEnd(song.sections, 'x').slice(0, song.sections);
            drawTracks();
          }),
          knob('Level', song, 'gain', { min: 0, max: 3, dp: 2, def: 1, curve: 2, hint: 'How loud the whole song is' }),
        )),
      group('ECHO',
        row(
          knob('Time', song.echo, 'steps', { min: 0.25, max: 8, dp: 2, def: 2, unit: 'step', hint: 'How long after a note its echo comes, in steps' }),
          knob('Repeats', song.echo, 'back', { min: 0, max: 0.92, dp: 2, def: 0.4, show: PCT, hint: 'How much of each echo comes back again' }),
          knob('Tone', song.echo, 'tone', { min: 200, max: 9000, log: true, dp: 0, def: 1700, show: HZ, hint: 'Each echo is duller than the last: lower is duller' }),
          knob('Level', song.echo, 'level', { min: 0, max: 1.5, dp: 2, def: 0.5 }),
        )),
      tryBox,
      monitor,
    ),
  );
  drawTry();
}
/** the picture of the sound as it goes out, and under it how loud it is listened to (which changes nothing in the song) */
const scopeView = h('canvas', { id: 'scope', width: 64, height: 24, 'aria-hidden': 'true' });
const vol = h('input', { id: 'vol', type: 'range', min: 0, max: 100, value: String(volume), 'aria-label': 'Listening volume', title: 'Listening volume: how loud it plays here. The song itself is not changed' });
vol.oninput = () => { volume = +vol.value; setVolume(); remember(); };
const monitor = h('fieldset', { class: 'grp', id: 'monitor' }, h('legend', {}, 'LISTEN'), h('div', { class: 'screen' }, scopeView, vol));
/** the keys for trying the sound of the chosen track */
let tryBox: HTMLElement | null = null;
function drawTry() {
  if (!tryBox) return;
  const tr = track(), had = tryBox.contains(document.activeElement);
  const keys = h('div', { class: 'keys', title: 'Plays the sound of the chosen track, for as long as a key is held. With the mouse, or with the computer\'s keys: Z S X D C V G B H N J M for the first octave, Q 2 W 3 E R 5 T 6 Y 7 U for the second.' });
  // (the mouse: a key sounds while the button is down, and sliding along the keys goes from one to the next)
  let mouse = -1;
  const under = (e: PointerEvent) => { const el = document.elementFromPoint(e.clientX, e.clientY); return el instanceof HTMLElement && keys.contains(el) && el.dataset.m ? +el.dataset.m : -1; };
  keys.onpointerdown = (e) => { if (e.button !== 0) return; const m = under(e); if (m < 0) return; e.preventDefault(); keys.setPointerCapture(e.pointerId); mouse = m; keyDown(m); };
  keys.onpointermove = (e) => { if (mouse < 0) return; const m = under(e); if (m >= 0 && m !== mouse) { keyUp(mouse); mouse = m; keyDown(m); } };
  keys.onpointerup = keys.onpointercancel = keys.onlostpointercapture = () => { if (mouse >= 0) { keyUp(mouse); mouse = -1; } };
  keyButtons = new Map();
  const WHITES = 22, LEAN: Record<number, number> = { 1: -0.08, 3: 0.08, 6: -0.1, 8: 0, 10: 0.1 }; // (three octaves from a C, and the C above; the black keys sit a little off the joins, as on a piano)
  let whites = 0;
  for (let m = testNote; m <= testNote + 36; m++) {
    const pc = ((m % 12) + 12) % 12, black = pc in LEAN;
    const key = h('button', { class: (black ? 'b' : '') + (held.has(m) ? ' down' : ''), 'data-m': m, 'aria-label': 'Play ' + noteName(m), title: noteName(m), onclick: (e: MouseEvent) => { if (e.detail === 0) { keyDown(m); setTimeout(() => keyUp(m), 300); } } }); // (the click: a key pressed with ENTER)
    keyButtons.set(m, key);
    if (black) key.style.left = ((whites + LEAN[pc] - 0.3) / WHITES) * 100 + '%'; else whites++;
    keys.append(key);
  }
  const from = { get v() { return testNote / 12 - 1; }, set v(n: number) { testNote = (n + 1) * 12; } };
  tryBox.replaceChildren(
    h('legend', {}, 'KEYBOARD', tr && h('small', {}, tr.name)),
    row(knob('From', from, 'v', { min: 1, max: 5, int: true, def: 3, show: (v) => 'C' + v, late: true, hint: 'The lowest of the keys' }, drawTry), keys));
  if (had) tryBox.querySelector('canvas')?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- tracks and arrangement
let heads: HTMLElement[] = [], meters: HTMLElement[] = [], trackRows: HTMLElement[] = [];
function drawTracks() {
  const t = h('table', { class: 'tracks' }), n = song.sections, nc = Math.max(1, song.chords.length);
  heads = []; meters = []; trackRows = []; shown.part = -1;
  const top = h('tr', {}, h('th', { colspan: 6, style: 'text-align:right;padding-right:6px' }, 'PART'));
  const sub = h('tr', {}, h('th', { colspan: 6, style: 'text-align:right;padding-right:6px' }, 'CHORD'));
  for (let i = 0; i < n; i++) {
    const th = h('th', {}, h('button', { class: 'part', title: 'Play from part ' + (i + 1), 'aria-label': 'Play from part ' + (i + 1), onclick: () => goPart(i) }, String(i + 1)));
    heads.push(th); top.append(th); sub.append(h('th', {}, String((i % nc) + 1)));
  }
  t.append(top, sub);
  const anySolo = song.tracks.some((x) => x.solo);
  song.tracks.forEach((tr, i) => {
    const r = h('tr', { class: (i === sel ? 'sel ' : '') + (tr.mute || (anySolo && !tr.solo) ? 'off' : '') });
    const nameB = h('button', { class: 'tname', title: tr.name, onclick: () => { sel = i; drawTracks(); drawEditor(); } }, tr.name);
    const m = h('button', { class: 'ms m' + (tr.mute ? ' on' : ''), title: 'Off (mute)', 'aria-pressed': tr.mute, onclick: () => { tr.mute = !tr.mute; touched(); drawTracks(); } }, 'M');
    const s = h('button', { class: 'ms s' + (tr.solo ? ' on' : ''), title: 'Only this (solo)', 'aria-pressed': tr.solo, onclick: () => { tr.solo = !tr.solo; touched(); drawTracks(); } }, 'S');
    const vol = h('input', { type: 'range', min: 0, max: 200, value: Math.round(tr.mix.vol * 100), 'aria-label': tr.name + ' volume', title: 'Volume' });
    vol.oninput = () => { tr.mix.vol = +vol.value / 100; touched(false); };
    vol.onchange = () => { touched(); if (i === sel) drawEditor(); };
    const bar = h('i'), meter = h('span', { class: 'meter' }, bar);
    meters.push(bar);
    // (the handle: the track is dragged up or down the list by it, or moved with the arrow keys)
    const grip = h('button', { class: 'grip', title: 'Drag to move the track up or down the list', 'aria-label': 'Move ' + tr.name + ' (arrow keys)' }, icon(GRIP, COL.soft));
    let to = -1;
    const mark = (k: number) => trackRows.forEach((x, j) => { x.classList.toggle('before', j === k); x.classList.toggle('after', k === trackRows.length && j === k - 1); });
    grip.onpointerdown = (e) => { e.preventDefault(); grip.setPointerCapture(e.pointerId); grip.focus(); to = i; r.classList.add('drag'); };
    grip.onpointermove = (e) => {
      if (to < 0) return;
      let k = 0; // (the gap it would go into: above the first track whose middle is below the pointer)
      for (const x of trackRows) { const b = x.getBoundingClientRect(); if (e.clientY > b.top + b.height / 2) k++; }
      to = k > i ? k - 1 : k;
      mark(to === i ? -1 : k);
    };
    const drop = (keep: boolean) => { if (to < 0) return; const t2 = to; to = -1; r.classList.remove('drag'); mark(-1); if (keep) moveTrack(i, t2); };
    grip.onpointerup = () => drop(true); grip.onpointercancel = () => drop(false);
    grip.onkeydown = (e) => {
      const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0, j = i + d;
      if (!d) return;
      e.preventDefault(); e.stopPropagation();
      if (j >= 0 && j < song.tracks.length) { moveTrack(i, j); (trackRows[j]?.querySelector('.grip') as HTMLElement | null)?.focus(); }
    };
    r.append(h('td', {}, grip), h('td', {}, nameB), h('td', {}, m), h('td', {}, s), h('td', {}, vol), h('td', {}, meter));
    for (let k = 0; k < n; k++) {
      const c = h('button', { class: 'cell' + (tr.arr[k] === 'x' ? ' x' : ''), 'aria-label': tr.name + ', part ' + (k + 1), 'aria-pressed': tr.arr[k] === 'x' });
      c.onclick = () => {
        const a = [...tr.arr.padEnd(n, '.')]; a[k] = a[k] === 'x' ? '.' : 'x'; tr.arr = a.join('');
        c.classList.toggle('x', a[k] === 'x'); c.setAttribute('aria-pressed', String(a[k] === 'x'));
        touched(); if (i === sel) drawWords();
      };
      r.append(h('td', {}, c));
    }
    trackRows.push(r); t.append(r);
  });
  $('tracks').replaceChildren(t);
  const cur0 = track();
  const name = cur0 && textField('Name', cur0, 'name', 'inline', 28, () => {
    const here = document.activeElement?.getAttribute('aria-label') === 'Track name';
    drawTracks(); drawEditor();
    if (here) ($('trackbuttons').querySelector('input[type=text]') as HTMLElement | null)?.focus();
  });
  name?.querySelector('input')?.setAttribute('aria-label', 'Track name');
  if (name) name.title = 'The name of the chosen track';
  $('trackbuttons').replaceChildren(
    h('button', { class: 'ic', title: 'New track', 'aria-label': 'New track', onclick: () => {
      song.tracks.push({ name: 'NEW TRACK', mute: false, solo: false, arr: 'x'.repeat(song.sections), voice: SOUNDS[4][1](), rule: rule({ pat: 'x...', seq: [0, 2, 4, 2], vel: 0.07 }), mix: strip({ echo: 1 }) });
      sel = song.tracks.length - 1; touched(); drawTracks(); drawEditor();
    } }, icon(PLUS)),
    h('button', { class: 'ic', title: 'Duplicate the chosen track', 'aria-label': 'Duplicate track', onclick: () => { const t0 = track(); if (!t0) return; const c = copy(t0); c.name = (c.name + ' 2').slice(0, 28); c.solo = false; song.tracks.splice(sel + 1, 0, c); sel++; touched(); drawTracks(); drawEditor(); } }, icon(TWO)),
    h('button', { class: 'ic warn', onclick: () => { if (song.tracks.length < 2) return; song.tracks.splice(sel, 1); sel = clamp(sel, 0, song.tracks.length - 1); touched(); drawTracks(); drawEditor(); }, title: 'Delete the chosen track', 'aria-label': 'Delete track' }, icon(BIN)),
    ...(name ? [name] : []),
  );
}
/** the music goes to the start of a part, at once (and starts, if it was not playing) */
function goPart(i: number) {
  void ensure().then(() => {
    if (!cur || !ctx) return;
    if (fading) swap(true);
    cur.jump(ctx.currentTime, i);
    if (playing) cur.frame(ctx.currentTime, true, AHEAD); else void play();
  });
}
/** the track at place `from` in the list goes to place `to` (the one being edited stays the one being edited) */
function moveTrack(from: number, to: number) {
  if (to === from || to < 0 || to >= song.tracks.length) return;
  const [t] = song.tracks.splice(from, 1);
  song.tracks.splice(to, 0, t);
  if (sel === from) sel = to; else if (from < sel && to >= sel) sel--; else if (from > sel && to <= sel) sel++;
  touched(); drawTracks();
}

// ---------------------------------------------------------------- the track being edited
const MODES: [Mode, string, string][] = [
  ['chord', 'CHORD', 'All the held notes of the chord, together (or only some of them).'],
  ['bass', 'BASS', 'The bass note of the chord.'],
  ['seq', 'IN ORDER', 'The chord\'s tune notes, in an order you set, one to each hit.'],
  ['random', 'BY CHANCE', 'Any one of the chord\'s tune notes, picked afresh every hit.'],
  ['walk', 'WANDER', 'A note close to the last one: it wanders up and down the tune notes.'],
  ['tune', 'WRITTEN', 'A tune written out note by note.'],
  ['note', 'ONE PITCH', 'Always the same pitch (drums and noises).'],
  ['free', 'ANYWHERE', 'Any pitch at all between two limits (drops, chirps).'],
];
let wordsBox: HTMLElement | null = null, patCells: HTMLElement[] = [], envCanvas: HTMLCanvasElement | null = null;
/** the rule of a track, said in plain words */
function inWords(tr: Track): string {
  const r = tr.rule, out: string[] = [], nth = (l: number[]) => l.map((v) => v + 1).join(', ');
  const parts = [...tr.arr].filter((c) => c === 'x').length;
  if (r.mode === 'tune') out.push('Plays a written tune (' + r.tunes.length + (r.tunes.length === 1 ? ' line, the same for every chord' : ' lines, one for each chord in turn') + ')' + (r.chance < 1 ? ', leaving out about ' + PCT(1 - r.chance) + ' of the notes' : '') + '.');
  else {
    const L = r.pat.length, xs = [...r.pat].filter((c) => c === 'x').length, os = [...r.pat].filter((c) => c === 'o').length;
    if (!xs && !os) out.push('Its rhythm is empty: it plays nothing.');
    else {
      let s = xs + os === L ? 'Plays on every step' : 'Plays on ' + (xs + os) + ' of every ' + L + ' steps' + (L >= song.steps ? ' (once through for each chord)' : '');
      if (os) s += xs + os === L ? ' (of every ' + L + ', ' + xs + ' loud and ' + os + ' soft)' : ': ' + xs + ' loud, ' + os + ' soft';
      if (r.chance < 1 || (os && r.chanceLo < 1)) s += '. A loud hit sounds ' + PCT(r.chance) + ' of the time' + (os ? ', a soft one ' + PCT(r.chanceLo) : '');
      out.push(s + '.');
    }
    const span = 'tune notes ' + (Math.round(r.from) + 1) + ' to ' + (Math.round(r.to) + 1);
    out.push({
      chord: r.seq.length ? 'Each hit plays held notes ' + nth(r.seq) + ' of the chord together.' : 'Each hit plays all the held notes of the chord together.',
      bass: 'Each hit plays the bass note of the chord.',
      seq: 'The hits take the chord\'s tune notes in this order: ' + nth(r.seq) + (r.climb ? ', starting ' + r.climb + ' further up each time round' : '') + '.',
      random: 'Each hit picks one of ' + span + ' by chance.',
      walk: 'Each hit moves from the last note by one of these: ' + r.walk.join(', ') + ' (staying within ' + span + ')' + (r.home.length ? '; it starts each chord on note ' + nth(r.home.slice(0, 2)).replace(', ', ' to ') : '') + '.',
      note: 'Every hit is the same pitch: ' + noteName(r.note) + '.',
      free: 'Each hit is any pitch between ' + noteName(Math.round(r.from)) + ' and ' + noteName(Math.round(r.to)) + '.',
      tune: '',
    }[r.mode]);
  }
  if (r.shift) out.push('Everything is moved ' + Math.abs(r.shift) + ' half steps ' + (r.shift > 0 ? 'up' : 'down') + (Math.abs(r.shift) === 12 ? ' (an octave)' : '') + '.');
  if (r.offs.some((v) => v)) out.push('The hits in turn are raised by ' + r.offs.join(', ') + ' half steps.');
  if (r.stack.length) out.push('Each note sounds together with the notes ' + r.stack.join(', ') + ' half steps above the one picked.');
  if (r.again > 0) out.push(PCT(r.again) + ' of the time a second note follows, ' + r.againShift + ' half steps away, ' + r.againAfter + ' steps later.');
  if (r.burst[1] > 1) out.push('Each hit is ' + r.burst[0] + ' to ' + r.burst[1] + ' quick notes.');
  if (r.slide.length) out.push('Each note slides by ' + r.slide.join(' or ') + ' half steps as it sounds.');
  out.push(parts === song.sections ? 'It plays in every part of the song.' : parts ? 'It plays in ' + parts + ' of the ' + song.sections + ' parts of the song.' : 'It is in none of the parts of the song.');
  return out.filter(Boolean).join(' ');
}
function drawWords() { const t = track(); if (wordsBox && t) wordsBox.textContent = inWords(t); }
function drawEnv() {
  const t = track(), c = envCanvas;
  if (!t || !c) return;
  if (c.clientWidth > 8) { c.width = Math.round(c.clientWidth / 2); c.height = Math.round(c.clientHeight / 2); }
  const v = t.voice, g = c.getContext('2d')!, W = c.width, H = c.height, struck = v.s <= 0.001;
  // (the loudness of one note over time: up, down to where it is held, and away after it is let go)
  const hold = struck ? 0 : Math.max(0.3, (v.a + v.d + v.r) * 0.3), total = struck ? Math.max(v.a + 0.01, v.d) : v.a + v.d + hold + v.r;
  const X = (s: number) => 2 + (s / total) * (W - 4), Y = (l: number) => H - 3 - l * (H - 6);
  g.clearRect(0, 0, W, H);
  g.strokeStyle = COL.green; g.lineWidth = 1; g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(v.a), Y(1));
  if (struck) for (let i = 1; i <= 24; i++) { const s = v.a + ((total - v.a) * i) / 24; g.lineTo(X(s), Y(Math.pow(0.0001, (s - v.a) / (total - v.a)))); }
  else { g.lineTo(X(v.a + v.d), Y(v.s)); g.lineTo(X(v.a + v.d + hold), Y(v.s)); g.lineTo(X(total), Y(0)); }
  g.stroke();
}
function soundPanel(tr: Track): HTMLElement {
  const v = tr.voice, redo = () => drawEditor();
  const ready = h('select', { class: 'small', 'aria-label': 'Ready-made sounds' }, h('option', { value: '' }, 'READY-MADE SOUNDS...'));
  SOUNDS.forEach(([name], i) => ready.append(h('option', { value: i }, name)));
  ready.onchange = () => { if (ready.value !== '') { tr.voice = SOUNDS[+ready.value][1](); touched(); drawEditor(); } };
  const more = () => { v.oscs.push({ wave: 'sine', semi: 0, cents: 0, level: 0.5 }); touched(); redo(); };
  const oscs: Kid[] = v.oscs.map((o, i) => {
    const waves = WAVES.map(([w, name]) => h('button', { class: 'wv' + (o.wave === w ? ' on' : ''), role: 'radio', 'aria-checked': o.wave === w, 'aria-label': 'Wave ' + (i + 1) + ': ' + name, title: name + '. ' + WAVE_HINT, onclick: () => {
      o.wave = w; touched();
      waves.forEach((b, k) => { b.classList.toggle('on', WAVES[k][0] === w); b.setAttribute('aria-checked', String(WAVES[k][0] === w)); });
    } }, icon(WAVE_ICON[w])));
    return h('div', { class: 'osc' },
      h('div', { class: 'waves', role: 'radiogroup', 'aria-label': 'Wave of oscillator ' + (i + 1) },
        h('b', {}, String(i + 1)), ...waves,
        h('button', { class: 'small warn x', title: 'Remove this oscillator', 'aria-label': 'Remove oscillator ' + (i + 1), onclick: () => { v.oscs.splice(i, 1); touched(); redo(); } }, 'X')),
      row(
        knob('Pitch', o, 'semi', { min: -24, max: 36, dp: 2, def: 0, unit: 'st', hint: 'Half steps above or below the note (12: an octave up)' }),
        knob('Fine', o, 'cents', { min: -50, max: 50, dp: 0, def: 0, unit: 'ct', hint: 'Hundredths of a half step out of tune' }),
        knob('Level', o, 'level', { min: 0, max: 1.5, dp: 2, def: 1 })));
  });
  // (one more goes where there is room for it: in the empty place beside the last one, or else up in the heading)
  const odd = v.oscs.length % 2 === 1 && v.oscs.length < 4;
  if (odd) oscs.push(h('button', { class: 'add', title: 'One more oscillator', 'aria-label': 'Add an oscillator', onclick: more }, icon(PLUS, COL.soft), 'Oscillator'));
  envCanvas = h('canvas', { id: 'env', width: 60, height: 30, 'aria-hidden': 'true', title: 'The loudness of one note as time goes by' });
  return h('section', { class: 'panel p-sound' },
    h('div', { class: 'row head' }, h('h2', {}, 'SOUND', h('small', {}, tr.name)), ready),
    group(['OSCILLATORS', !odd && v.oscs.length < 4 && h('button', { class: 'small', title: 'One more oscillator', 'aria-label': 'Add an oscillator', onclick: more }, '+ Add')],
      h('div', { class: 'oscs' }, ...oscs)),
    group('NOISE',
      row(
        knob('Level', v, 'noise', { min: 0, max: 2, dp: 2, def: 0, hint: 'Hiss: breath, drums, wind, the sea' }),
        v.nTrack ? knob('At', v, 'nFreq', { min: 0.25, max: 8, log: true, dp: 2, def: 2, show: (x) => 'x ' + +x.toFixed(2), hint: 'Where the noise filter is set, as so many times the note' }) : knob('At', v, 'nFreq', { min: 40, max: 12000, log: true, dp: 0, def: 2000, show: HZ, hint: 'Where the noise filter is set' }),
        knob('Peak', v, 'nQ', { min: 0.1, max: 12, log: true, dp: 2, def: 0.7, hint: 'How sharp the noise filter is' }),
        h('div', { class: 'stack side-stack' },
          h('label', { class: 'field', title: FILTER_HINT }, 'Filter', choose('Noise filter', v, 'nType', FILTERS, undefined, FILTER_HINT)),
          h('button', { class: 'small' + (v.nTrack ? ' on' : ''), 'aria-pressed': v.nTrack, title: 'The noise filter follows the note that is played', onclick: () => { v.nTrack = !v.nTrack; v.nFreq = v.nTrack ? 2 : 2000; touched(); redo(); } }, 'Follows note')),
      )),
    group('LOUDNESS OVER THE NOTE',
      row(
        knob('Attack', v, 'a', { min: 0.001, max: 8, curve: 3, dp: 3, def: 0.008, show: SEC, hint: 'How long the note takes to come in' }, drawEnv),
        knob('Decay', v, 'd', { min: 0.01, max: 10, curve: 3, dp: 2, def: 1, show: SEC, hint: 'How long it takes to fall to the HOLD level (with HOLD at 0: how long the note rings)' }, drawEnv),
        knob('Hold', v, 's', { min: 0, max: 1, dp: 2, def: 0, show: PCT, hint: 'The level a held note stays at. At 0 the note is struck, and dies away by itself however long it is held' }, drawEnv),
        knob('Release', v, 'r', { min: 0.005, max: 8, curve: 3, dp: 3, def: 0.1, show: SEC, hint: 'How long it takes to die away once it is let go' }, drawEnv),
        envCanvas,
      )),
    group(['FILTER', choose('Kind', v, 'fType', FILTERS, undefined, FILTER_HINT)],
      row(
        knob('Cutoff', v, 'cut', { min: 40, max: 12000, log: true, dp: 0, def: 2000, show: HZ }),
        knob('Peak', v, 'q', { min: 0.1, max: 14, log: true, dp: 2, def: 0.7, hint: 'Sharpness: a ringing peak at the cutoff' }),
        knob('Opens', v, 'fEnv', { min: 0.25, max: 8, log: true, dp: 2, def: 1, show: (x) => 'x ' + +x.toFixed(2), hint: 'Each note starts with the filter at this many times the cutoff, and comes back to it. 1: it does not move' }),
        knob('Open in', v, 'fAtk', { min: 0, max: 1, curve: 2.5, dp: 3, def: 0, show: SEC, hint: 'How long the filter takes to open' }),
        knob('Close in', v, 'fDec', { min: 0, max: 4, curve: 2.5, dp: 2, def: 0, show: (x) => (x <= 0 ? 'note' : SEC(x)), hint: 'How long it takes to come back. 0: over the whole note' }),
      )),
    pair(
      group('PITCH BEND',
        row(
          knob('From', v, 'pFrom', { min: 0.25, max: 4, log: true, dp: 2, def: 1, show: (x) => 'x ' + +x.toFixed(2), hint: 'Each note starts at this many times its pitch (a kick drum starts high and drops)' }),
          knob('To', v, 'pTo', { min: 0.25, max: 4, log: true, dp: 2, def: 1, show: (x) => 'x ' + +x.toFixed(2), hint: '... and ends at this many times its pitch' }),
          knob('In', v, 'pTime', { min: 0.005, max: 1.5, curve: 2.5, dp: 3, def: 0.05, show: SEC, hint: 'How long the bend takes' }),
          knob('Flip', v, 'pFlip', { min: 0, max: 1, dp: 2, def: 0, show: PCT, hint: 'How often a note bends the other way instead' }),
        )),
      group('THICKEN',
        row(
          knob('Spread', v, 'spread', { min: 0, max: 40, dp: 0, def: 0, unit: 'ct', hint: 'Above 0, every oscillator is doubled, one a little flat and one a little sharp: thicker, like several players' }),
        ))),
    group('WAVER',
      row(
        knob('Speed', v, 'lfoRate', { min: 0.1, max: 20, log: true, dp: 1, def: 5, unit: 'Hz' }),
        knob('After', v, 'lfoDelay', { min: 0, max: 2, dp: 2, def: 0, show: SEC, hint: 'The waver starts this long into the note' }),
        knob('Pitch', v, 'vib', { min: 0, max: 0.06, curve: 2, dp: 3, def: 0, show: (x) => +(x * 100).toFixed(1) + '%', hint: 'How much the pitch wavers (vibrato)' }),
        knob('Loudness', v, 'trem', { min: 0, max: 1, dp: 2, def: 0, show: PCT, hint: 'How much the loudness wavers (tremolo)' }),
      )),
  );
}
function effectsPanel(tr: Track): HTMLElement {
  const m = tr.mix;
  return h('section', { class: 'panel p-effects' },
    h('h2', {}, 'EFFECTS', h('small', {}, tr.name)),
    group('LEVEL AND PLACE',
      row(
        knob('Volume', m, 'vol', { min: 0, max: 2, dp: 2, def: 1 }, () => { const s = trackRows[sel]?.querySelector('input[type=range]') as HTMLInputElement | null; if (s) s.value = String(Math.round(m.vol * 100)); }),
        knob('Pan', m, 'pan', { min: -1, max: 1, dp: 2, def: 0, show: (v) => (Math.abs(v) < 0.005 ? 'MIDDLE' : (v < 0 ? 'L ' : 'R ') + Math.round(Math.abs(v) * 100)) }),
        knob('Dry', m, 'dry', { min: 0, max: 1.5, dp: 2, def: 1, hint: 'How much of the track is heard as it is. At 0 only its echo and reverb are heard: far away' }),
        knob('Echo', m, 'echo', { min: 0, max: 1.5, dp: 2, def: 0, hint: 'How much of the track goes to the echo' }),
      )),
    group(['FILTER', choose('Kind', m, 'fType', FILTERS, undefined, FILTER_HINT)],
      row(
        knob('Cutoff', m, 'cut', { min: 40, max: 12000, log: true, dp: 0, def: 1000, show: HZ }),
        knob('Peak', m, 'q', { min: 0.1, max: 14, log: true, dp: 2, def: 0.7, hint: 'Sharpness: a ringing peak at the cutoff' }),
        knob('Sweep', m, 'sweep', { min: 0, max: 3000, curve: 2, dp: 0, def: 0, show: HZ, hint: 'The cutoff goes slowly up and down by this much (keep it below the cutoff)' }),
        knob('Rate', m, 'rate', { min: 0.005, max: 8, log: true, dp: 3, def: 0.027, unit: 'Hz', hint: 'How fast the sweep goes' }),
        knob('Soften', m, 'smooth', { min: 0, max: 4, dp: 2, def: 0, show: (v) => (v <= 0 ? 'OFF' : 'x ' + +v.toFixed(2)), hint: 'A second, fixed low-pass filter at this many times the cutoff: takes the edge off' }),
      )),
    pair(
      group('DRIVE AND BIT CRUSH',
        row(
          knob('Drive', m, 'drive', { min: 0, max: 1, curve: 2, dp: 2, def: 0, show: PCT, hint: 'Overdrive: from warm to torn' }),
          knob('Bits', m, 'bits', { min: 1, max: 16, dp: 1, def: 16, show: (v) => (v >= 15.5 ? 'OFF' : +v.toFixed(1) + ' bit'), hint: 'Fewer bits: grittier, like an old console' }),
          knob('Keep', m, 'down', { min: 1, max: 40, int: true, def: 1, show: (v) => (v <= 1 ? 'ALL' : '1 in ' + v), hint: 'Sample hold: keeps only one sample in so many, for a metallic ring' }),
        )),
      group('TAPE AND CHORUS',
        row(
          knob('Wow', m, 'wow', { min: 0, max: 60, curve: 2, dp: 1, def: 0, unit: 'ct', hint: 'The pitch drifts slowly, like a worn tape' }),
          knob('Flutter', m, 'flutter', { min: 0, max: 30, curve: 2, dp: 1, def: 0, unit: 'ct', hint: 'The pitch shivers quickly' }),
          knob('Chorus', m, 'chorus', { min: 0, max: 1, dp: 2, def: 0, show: PCT, hint: 'A second copy of the sound, a moment late and drifting in pitch, over the first' }),
        ))),
    pair(
      group('GRAINS',
        row(
          knob('Amount', m, 'grain', { min: 0, max: 1, dp: 2, def: 0, show: PCT, hint: 'Cuts what was just played into short grains and scatters them back over it. At 100% only the grains are heard' }),
          knob('Size', m, 'size', { min: 0.01, max: 0.6, curve: 2, dp: 3, def: 0.12, show: SEC, hint: 'How long each grain is' }),
          knob('Scatter', m, 'spray', { min: 0, max: 1.5, curve: 2, dp: 2, def: 0.3, show: SEC, hint: 'How far back in time grains are taken from' }),
          knob('Pitch', m, 'pitch', { min: -12, max: 12, int: true, def: 0, unit: 'st', hint: 'The grains are played higher or lower' }),
        )),
      group('AUTO-PAN',
        row(
          knob('Depth', m, 'spin', { min: 0, max: 1, dp: 2, def: 0, show: PCT, hint: 'The track goes from side to side by itself' }),
          knob('Speed', m, 'spinRate', { min: 0.02, max: 12, log: true, dp: 2, def: 0.3, unit: 'Hz' }),
        ))),
    group('RADIO',
      row(
        knob('Static', m, 'hiss', { min: 0, max: 1, dp: 2, def: 0, show: PCT, hint: 'The rushing noise of a radio between stations' }),
        knob('Crackle', m, 'crackle', { min: 0, max: 1, dp: 2, def: 0, show: PCT, hint: 'Pops and clicks: a few, or a storm of them' }),
        knob('Whistle', m, 'whine', { min: 0, max: 1, dp: 2, def: 0, show: PCT, hint: 'The thin whistle of a set that is a little off the station, wandering in pitch' }),
        knob('Speaker', m, 'band', { min: 0, max: 1, dp: 2, def: 0, show: PCT, hint: 'Squeezes the track into the narrow sound of a small loudspeaker: no lows, no highs' }),
        knob('Fading', m, 'drift', { min: 0, max: 1, dp: 2, def: 0, show: PCT, hint: 'The station comes and goes: the track fades now and then, and the noise swells as it does' }),
        knob('Squelch', m, 'squelch', { min: 0, max: 1, dp: 2, def: 0, show: PCT, hint: 'At 0% the noise of the radio and of the record never stops. Turned up, it is hushed whenever the track itself is silent' }),
      )),
    group('RECORD',
      row(
        knob('Crackle', m, 'dust', { min: 0, max: 1, dp: 2, def: 0, show: PCT, hint: 'The fine crackle of a worn record, with a little hiss of the groove under it. It goes on while the track is silent, unless the radio\'s Squelch is turned up' }),
        knob('Pops', m, 'pops', { min: 0, max: 1, dp: 2, def: 0, show: PCT, hint: 'Louder clicks now and then, and scratches that come round again with every turn of the record' }),
        knob('Rumble', m, 'rumble', { min: 0, max: 1, dp: 2, def: 0, show: PCT, hint: 'The low rumble of the turntable' }),
        knob('Colour', m, 'lofi', { min: 0, max: 1, dp: 2, def: 0, show: PCT, hint: 'Lo-fi colour: what this track plays, as from a cheap old player. The top and the bottom are worn off, loud moments pressed down, left and right drawn together. The crackle, pops and rumble are left as they are' }),
      )),
    noWorklet && note('This browser will not run BITS, KEEP, GRAINS, RADIO and RECORD: they are left out here.'),
  );
}
function tuneLine(line: Note[]): string { return line.map((n) => n[0] + ' ' + (n[1] < 24 ? 'n' + (n[1] + 1) : noteName(n[1])) + ' ' + n[2]).join(', '); }
function parseTune(text: string): Note[] | null {
  const out: Note[] = [];
  for (const part of text.split(',').map((p) => p.trim()).filter(Boolean)) {
    const w = part.split(/\s+/), nm = /^n(\d+)$/i.exec(w[1] ?? ''), m = nm ? +nm[1] - 1 : parseNote(w[1] ?? '');
    if (w.length !== 3 || !isFinite(+w[0]) || m === null || !(+w[2] > 0)) return null;
    out.push([+w[0], m, +w[2]]);
  }
  return out;
}
function rulePanel(tr: Track): HTMLElement {
  const r = tr.rule, redo = () => drawEditor();
  wordsBox = h('p', { class: 'words' }, inWords(tr));
  const body: Kid[] = [];
  // ---- when
  patCells = [];
  if (r.mode !== 'tune') {
    const cells = h('div', { class: 'pat', title: 'Click a step: bright is a loud hit, dark a soft one, empty is silence. The rhythm repeats until the chord changes (' + song.steps + ' steps).' });
    [...r.pat].forEach((c, i) => {
      const b = h('button', { 'aria-label': 'Step ' + (i + 1) });
      const look = (c: string) => { b.className = 'cell' + (c === 'x' ? ' x' : c === 'o' ? ' o' : ''); b.title = 'Step ' + (i + 1) + ': ' + (c === 'x' ? 'loud' : c === 'o' ? 'soft' : 'silent'); };
      look(c);
      b.onclick = () => { const a = [...r.pat]; a[i] = a[i] === '.' ? 'x' : a[i] === 'x' ? 'o' : '.'; r.pat = a.join(''); look(a[i]); shown.step = -1; touched(); drawWords(); };
      patCells.push(b); cells.append(b);
    });
    const len = { get v() { return r.pat.length; }, set v(n: number) { r.pat = r.pat.padEnd(n, '.').slice(0, n); } };
    body.push(group('RHYTHM',
      cells,
      row(
        knob('Steps', len, 'v', { min: 1, max: 96, int: true, late: true, hint: 'How many steps before the rhythm repeats' }, redo),
        knob('Loud %', r, 'chance', { min: 0, max: 1, dp: 2, def: 1, show: PCT, hint: 'How likely each loud hit is to sound at all' }, drawWords),
        knob('Soft %', r, 'chanceLo', { min: 0, max: 1, dp: 2, def: 1, show: PCT, hint: 'How likely each soft hit is to sound' }, drawWords),
        h('div', { class: 'stack' },
          h('button', { class: 'small', title: 'The rhythm twice over, to change the second half', onclick: () => { r.pat = (r.pat + r.pat).slice(0, 96); touched(); redo(); } }, 'Double'),
          h('button', { class: 'small', title: 'Empty the rhythm', onclick: () => { r.pat = '.'.repeat(r.pat.length); touched(); redo(); } }, 'Clear')),
        listField('Steps held', r, 'len', { min: 1, hint: 'How many steps the first hit is held, the second, and so on, round and round. 0: until the chord changes. (A struck sound dies away by itself all the same.)' }),
      )));
  }
  // ---- which notes
  const which: Kid[] = [], lines: Kid[] = [];
  const tones = { min: 0, max: 5, int: true, show: (v: number) => 'note ' + (v + 1) };
  if (r.mode === 'chord') which.push(listField('Held notes', r, 'seq', { plus: 1, hint: 'Which of the held notes of the chord are played, numbered from 1, lowest first. Empty: all of them' }, drawWords));
  if (r.mode === 'seq') which.push(
    listField('Order of the tune notes', r, 'seq', { plus: 1, min: 1, wide: true, hint: 'Each chord has six tune notes, numbered 1 to 6 from the lowest (see CHORDS). Write them in the order they are to be played' }, drawWords),
    knob('Climb', r, 'climb', { min: -3, max: 3, int: true, def: 0, hint: 'Start this many notes further up each time the rhythm comes round, and with every chord' }, drawWords));
  if (r.mode === 'random' || r.mode === 'walk') which.push(
    knob('Lowest', r, 'from', { ...tones, def: 0, hint: 'The lowest of the chord\'s tune notes it may use' }, drawWords),
    knob('Highest', r, 'to', { ...tones, def: 5, hint: 'The highest of the chord\'s tune notes it may use' }, drawWords),
    r.mode === 'walk' && listField('Moves', r, 'walk', { min: 1, hint: 'The moves to pick from: how far it may go from the last note, in tune notes (-1 is one down, 2 is two up). Write a move twice to make it twice as likely' }, drawWords),
    r.mode === 'walk' && listField('Starts on', r, 'home', { plus: 1, hint: 'The note it starts each chord on: one number, or two for anywhere from the first to the second. Empty: it carries on from where it was' }, drawWords));
  if (r.mode === 'note') which.push(knob('Pitch', r, 'note', { min: 12, max: 108, dp: 2, def: 60, show: noteName }, drawWords));
  if (r.mode === 'free') which.push(
    knob('Lowest', r, 'from', { min: 12, max: 120, dp: 1, def: 60, show: (v) => noteName(Math.round(v)) }, drawWords),
    knob('Highest', r, 'to', { min: 12, max: 120, dp: 1, def: 72, show: (v) => noteName(Math.round(v)) }, drawWords));
  if (r.mode === 'tune') {
    const tuneHint = 'One line of notes for each chord in turn (with fewer lines than chords, they go round). Each note is three things: the step it starts on (the first step is 0), the note (a name such as E5, or n1 to n6 for one of the chord\'s tune notes), and how many steps it is held. Commas between notes.';
    lines.push(note('Each note: step, note, steps held'));
    r.tunes.forEach((line, i) => {
      const inp = h('input', { type: 'text', value: tuneLine(line), 'aria-label': 'Tune line ' + (i + 1), style: 'flex:1 1 200px;padding:2px 6px', title: tuneHint });
      inp.onkeydown = (e) => e.stopPropagation();
      inp.onchange = () => { const t = parseTune(inp.value); if (!t) { inp.classList.add('bad'); return; } inp.classList.remove('bad'); r.tunes[i] = t; inp.value = tuneLine(t); touched(); };
      lines.push(h('div', { class: 'row', style: 'margin-top:3px;align-items:center' }, h('span', { style: 'width:16px;text-align:right;color:var(--dim)' }, String(i + 1)), inp,
        h('button', { class: 'small warn', title: 'Remove this line', onclick: () => { r.tunes.splice(i, 1); touched(); redo(); } }, 'X')));
    });
    which.push(
      h('button', { class: 'small', onclick: () => { r.tunes.push([[0, 0, 4]]); touched(); redo(); } }, '+ Line'),
      knob('Chance', r, 'chance', { min: 0, max: 1, dp: 2, def: 1, show: PCT, hint: 'How likely each written note is to sound' }, drawWords));
  }
  body.push(group(['WHICH NOTES', choose('Way of choosing notes', r, 'mode', MODES.map((x) => [x[0], x[1]] as [Mode, string]), redo, MODES.map((x) => x[1] + ': ' + x[2]).join('\n'))],
    ...lines,
    h('div', { class: 'row', style: lines.length ? 'margin-top:5px' : '' },
      ...which,
      knob('Move', r, 'shift', { min: -36, max: 36, int: true, def: 0, unit: 'st', hint: 'Everything this many half steps up or down (12: an octave)' }, drawWords),
      r.mode !== 'tune' && listField('Raise in turn', r, 'offs', { hint: 'Half steps added to the first hit, the second, and so on, round and round. Empty: nothing' }, drawWords),
      listField('Together with', r, 'stack', { hint: 'More notes sounded with each one, as half steps above it: 0 7 12 makes every note a hollow chord. Empty: only the note itself' }, drawWords),
      listField('Slide by', r, 'slide', { hint: 'Each note slides this many half steps while it sounds. With several numbers, one is picked each time. Empty: no slide' }, drawWords),
    )));
  // ---- how
  const burst = { get lo() { return r.burst[0]; }, set lo(v: number) { r.burst[0] = v; r.burst[1] = Math.max(r.burst[1], v); }, get hi() { return r.burst[1]; }, set hi(v: number) { r.burst[1] = v; r.burst[0] = Math.min(r.burst[0], v); } };
  const times = (v: number) => 'x ' + +v.toFixed(2);
  body.push(group('HOW LOUD',
    row(
      knob('Loudness', r, 'vel', { min: 0, max: 1, curve: 3, dp: 3, def: 0.05, hint: 'How loud this track\'s notes are played (the fader in the mixer comes after its effects; this comes before)' }),
      knob('Loud', r, 'hi', { min: 0, max: 2, dp: 2, def: 1, show: times, hint: 'The loud hits are played at this many times the loudness' }),
      knob('Soft', r, 'lo', { min: 0, max: 2, dp: 2, def: 0.55, show: times, hint: 'The soft hits are played at this many times the loudness' }),
      knob('Fade in', r, 'fadeSteps', { min: 0, max: 64, int: true, def: 0, show: (v) => (v ? v + ' step' : 'OFF'), hint: 'With every chord the track comes in quietly, and is at its full loudness after about this many steps. 0: no fade' }),
      knob('From', r, 'fadeFrom', { min: 0, max: 1, dp: 2, def: 1, show: PCT, hint: 'With FADE IN above 0: the track starts each chord at this much of its loudness' }),
    )));
  const second = group('SECOND NOTE',
    row(
      knob('Chance', r, 'again', { min: 0, max: 1, dp: 2, def: 0, show: PCT, hint: 'How often a note is followed by a second one' }, drawWords),
      knob('Pitch', r, 'againShift', { min: -12, max: 12, int: true, def: 1, unit: 'st', hint: 'How far above or below the first note it is' }, drawWords),
      knob('After', r, 'againAfter', { min: 0.25, max: 8, dp: 2, def: 1.5, unit: 'step', hint: 'How many steps after the first note it comes' }, drawWords),
      knob('Level', r, 'againLevel', { min: 0, max: 1.5, dp: 2, def: 0.7, hint: 'How loud it is beside the first note' }),
    ));
  const place = group([choose('Notes go', r, 'pan', [['none', 'PAN: NONE'], ['alt', 'PAN: L R L R'], ['random', 'PAN: CHANCE'], ['wave', 'PAN: SWEEP']], undefined, 'Where each note is put. None: all in one place. L R L R: left and right in turn. Chance: anywhere. Sweep: slowly from side to side.')],
    row(
      knob('Width', r, 'width', { min: 0, max: 1, dp: 2, def: 0.4, show: PCT, hint: 'How far to the sides the notes go' }),
      knob('Rate', r, 'panRate', { min: 0.05, max: 3, dp: 2, def: 0.5, hint: 'With PAN: SWEEP, how fast it goes from side to side' }),
    ));
  const quick = group('BURST OF NOTES',
    row(
      knob('Fewest', burst, 'lo', { min: 1, max: 8, int: true, def: 1, hint: 'Several quick notes for each hit: at least this many' }, drawWords),
      knob('Most', burst, 'hi', { min: 1, max: 8, int: true, def: 1, hint: '... and at most this many' }, drawWords),
      knob('Gap', r, 'burstGap', { min: 0.02, max: 0.5, curve: 2, dp: 3, def: 0.09, show: SEC, hint: 'The time from one quick note to the next' }),
      knob('Spread', r, 'burstJitter', { min: 0, max: 12, dp: 1, def: 0, unit: 'st', hint: 'Each quick note is up to this many half steps off' }),
    ));
  const timing = group('TIMING',
    row(
      knob('Gate', r, 'gate', { min: 0.05, max: 1, dp: 2, def: 1, show: PCT, hint: 'How much of the length of each note is sounded. Less than 100% leaves a gap before the next note' }),
      knob('Loose', r, 'loose', { min: 0, max: 1, dp: 2, def: 0, show: PCT, hint: 'Each note may fall behind its step by up to this much of a step: loose, like rain' }),
      knob('Swing', r, 'swing', { min: 0, max: 0.75, dp: 2, def: 0, show: PCT, hint: 'Every second step falls this much of a step late: the lazy lilt of a shuffled beat. Give the drums and the bass the same' }),
    ));
  body.push(pair(second, place), pair(quick, timing));
  return h('section', { class: 'panel p-rule' },
    h('h2', {}, 'RULE', h('small', {}, tr.name)),
    wordsBox, ...body);
}
function drawEditor() {
  const tr = track(), ed = $('editor');
  if (!tr) { roomCanvas = null; ed.replaceChildren(); drawTry(); return; }
  // (the panels are made afresh, so the control that was being used is found again and given the keys back)
  const named = () => [...ed.querySelectorAll<HTMLElement>('[aria-label]')];
  const act = document.activeElement instanceof HTMLElement && ed.contains(document.activeElement) ? document.activeElement : null;
  const label = act?.getAttribute('aria-label') ?? null, nth = act && label ? named().filter((e) => e.getAttribute('aria-label') === label).indexOf(act) : -1;
  ed.replaceChildren(soundPanel(tr), effectsPanel(tr), h('div', { class: 'side' }, rulePanel(tr), reverbPanel(tr)));
  drawEnv(); drawRoom(); drawTry();
  shown.step = -1;
  if (label && nth >= 0) named().filter((e) => e.getAttribute('aria-label') === label)[nth]?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- chords
let chordRows: HTMLElement[] = [];
function drawChords() {
  const t = h('table', { class: 'chords' }, h('tr', {}, h('th', { class: 'n' }), h('th', { class: 'bass', title: 'What the bass tracks play' }, 'BASS'), h('th', { class: 'held', title: 'What the chord tracks play' }, 'HELD NOTES'), h('th', { title: 'The six notes the other tracks pick from, lowest first. C4 is the middle of a piano; # is a sharp.' }, 'TUNE NOTES (1 TO 6)'), h('th', { class: 'x' })));
  chordRows = []; shown.chord = -1;
  song.chords.forEach((c, i) => {
    const bass = { get v() { return [c.bass]; }, set v(l: number[]) { c.bass = l[0]; } };
    const r = h('tr', {},
      h('td', { class: 'n' }, String(i + 1)),
      h('td', {}, listField('', bass, 'v', { names: true, min: 1 })),
      h('td', {}, listField('', c, 'pad', { names: true, min: 1 })),
      h('td', {}, listField('', c, 'tones', { names: true, min: 1 })),
      h('td', {}, h('button', { class: 'small warn', title: 'Remove this chord', onclick: () => { if (song.chords.length < 2) return; song.chords.splice(i, 1); touched(); drawChords(); drawTracks(); } }, 'X')));
    chordRows.push(r); t.append(r);
  });
  $('chords').replaceChildren(
    h('div', { class: 'row head' },
      h('h2', {}, 'CHORDS'),
      h('button', { class: 'small', title: 'One more chord, the same as the last', onclick: () => { song.chords.push(copy(song.chords[song.chords.length - 1])); touched(); drawChords(); drawTracks(); } }, '+ Chord')),
    h('div', { class: 'scroll' }, t));
}
/** the chosen track's reverb: a room of its own */
let roomCanvas: HTMLCanvasElement | null = null;
const ROOM = ['room', 'decay', 'pre', 'damp', 'lowCut', 'wide', 'early'] as const;
function reverbPanel(tr: Track): HTMLElement {
  const m = tr.mix, peek = drawRoom;
  roomCanvas = h('canvas', { id: 'room', width: 60, height: 40, 'aria-hidden': 'true', title: 'The room answering one clap, as time goes by (to 15 seconds). White: the clap. Blue: the first echoes. Green: the wash dying away, and under it its high sounds' });
  return h('section', { class: 'panel p-reverb' },
    h('div', { class: 'row head' },
      h('h2', {}, 'REVERB', h('small', {}, tr.name)),
      h('button', { class: 'small', style: 'margin-left:auto', title: 'Put every track in this room (each keeps its own level)', onclick: () => { for (const t of song.tracks) for (const k of ROOM) t.mix[k] = m[k]; touched(); } }, 'Room to all')),
    h('div', { class: 'pair' },
      h('div', { class: 'stack' },
        row(
          knob('Level', m, 'reverb', { min: 0, max: 2, dp: 2, def: 0, curve: 2, peek, hint: 'How loud the room answers. At 0 the track has no reverb; at 1 it comes back from the room as loud as it went in' }),
          knob('Size', m, 'room', { min: 0, max: 1, dp: 2, def: 0.4, show: PCT, late: true, peek, hint: 'How big the room is: how far apart its first echoes are, and how slowly the wash swells' }),
          knob('Predelay', m, 'pre', { min: 0, max: 0.25, dp: 3, def: 0, curve: 2, show: SEC, peek, hint: 'How long before the room answers at all. Longer: the sound itself stays clear, and the room seems bigger' }),
          knob('Decay', m, 'decay', { min: 0.2, max: 15, dp: 2, def: 3, curve: 2, show: SEC, late: true, peek, hint: 'How long until the sound has died away. (Tracks with the same room share it; many different long rooms at once are heavy work for the machine)' })),
        row(
          knob('Damp', m, 'damp', { min: 0, max: 1, dp: 2, def: 0.2, show: PCT, late: true, peek, hint: 'How dull the room is, and how much sooner its high sounds die away than its low. 0%: a hall of glass. 100%: a hall of curtains' }),
          knob('Low cut', m, 'lowCut', { min: 20, max: 1000, log: true, dp: 0, def: 20, show: HZ, hint: 'Sounds lower than this are kept out of the room, so that a bass does not turn it to mud' }),
          knob('Width', m, 'wide', { min: 0, max: 1, dp: 2, def: 1, show: PCT, late: true, hint: 'From the middle only, to all around' }),
          knob('Early', m, 'early', { min: 0, max: 1, dp: 2, def: 0.3, show: PCT, late: true, peek, hint: 'How loud the first clear echoes off the walls are, beside the wash that follows them' }))),
      roomCanvas));
}
/** the picture of the room: one clap, and what comes back of it. Time runs to the right (the early part wider), loudness upwards */
function drawRoom() {
  const c = roomCanvas, r = track()?.mix;
  if (!c || !r) return;
  if (c.clientWidth > 8) { c.width = Math.round(c.clientWidth / 2); c.height = Math.round(c.clientHeight / 2); }
  const g = c.getContext('2d')!, W = c.width, H = c.height, shape = roomShape(r), END = 16;
  const X = (s: number) => 2 + Math.round(Math.sqrt(Math.min(s, END) / END) * (W - 5)), FLOOR = -54, TOP = 8;
  const Y = (db: number) => 2 + Math.round(((TOP - db) / (TOP - FLOOR)) * (H - 7)), base = H - 4, up = r.reverb > 0 ? 20 * Math.log10(r.reverb) : -200;
  g.clearRect(0, 0, W, H);
  g.fillStyle = COL.line; g.fillRect(1, base, W - 2, 1);
  for (const s of [1, 2, 5, 10]) g.fillRect(X(s), base + 1, 1, 2); // (the seconds: 1, 2, 5 and 10)
  g.fillStyle = COL.white; g.fillRect(X(0), Y(0), 1, base - Y(0)); // the clap itself
  // the wash, one dot to every column: all of it, and (dimmer) its high sounds, which die sooner when it is damped
  const wash = (s: number) => up - 6 + 20 * Math.log10(Math.max(1e-6, 1 - Math.exp(-s / shape.rise))) - (60 * s) / shape.decay;
  for (let x = X(r.pre); x < W - 1; x++) {
    const s = Math.pow((x - 2) / (W - 5), 2) * END - r.pre;
    if (s < 0 || s > shape.length) continue;
    const fc = shape.bright * Math.pow(shape.dull, s / shape.decay), all = wash(s), high = all - 10 * Math.log10(1 + Math.pow(4000 / fc, 2)) + 0.3;
    if (all > FLOOR) { g.fillStyle = COL.navy; g.fillRect(x, Y(all), 1, base - Y(all)); }
    if (high > FLOOR) { g.fillStyle = COL.sky; g.fillRect(x, Y(high), 1, 1); }
    if (all > FLOOR) { g.fillStyle = COL.green; g.fillRect(x, Y(all), 1, 1); }
  }
  // the first echoes
  if (r.early > 0 && r.reverb > 0) for (const t of shape.taps) {
    const db = up - 3 + 20 * Math.log10(r.early * (Math.abs(t.l) + Math.abs(t.r)) / 1.4);
    if (db > FLOOR) { g.fillStyle = COL.cyan; g.fillRect(X(r.pre + t.t), Y(db), 1, base - Y(db)); }
  }
}
function drawAll() { drawDeck(); drawPicker(); drawStatus(); drawSong(); drawTracks(); drawEditor(); drawChords(); }

// ---------------------------------------------------------------- what moves while it plays
let frames = 0, quietAt = 0, posText = '', timeText = '';
function frame(t: number) {
  requestAnimationFrame(frame);
  if (needApply) { needApply = false; cur?.apply(); if (keysPlayer) keysFollow(); }
  if (playing) quietAt = t + 2500; // (after STOP the meters are watched a little longer, while the sound dies away)
  const w = (playing || paused) && ctx ? cur?.where(paused ? 0 : ctx.outputLatency || 0) ?? null : null;
  const text = w ? 'PART ' + (w.part + 1) + ' CHORD ' + (w.chord + 1) + ' STEP ' + String(w.step + 1).padStart(2, ' ') : '';
  if (text !== posText) $('pos').textContent = posText = text;
  // (playing them all: how far into its time the song is, and what comes after it)
  const held = all && playing && dirty;
  const tt = !all || !playing || !ctx ? '' : held ? 'HELD' : clock(Math.min(SLOT, ctx.currentTime - startAt));
  if (tt !== timeText) {
    const e = $('time');
    e.textContent = timeText = tt; e.classList.toggle('held', held);
    e.title = held ? 'This song has changes that are not saved: it goes on playing until they are saved' : tt ? 'Of ' + clock(SLOT) + '. Then: ' + thenName : '';
  }
  const part = w ? w.part : -1, chord = w ? w.chord : -1, step = w ? w.step : -1;
  if (part !== shown.part) heads.forEach((e, i) => e.classList.toggle('now', i === part));
  if (chord !== shown.chord) chordRows.forEach((e, i) => e.classList.toggle('now', i === chord));
  if (step !== shown.step || part !== shown.part) {
    const tr = track(), L = patCells.length, at = w && tr && tr.arr[part] === 'x' && L ? step % L : -1;
    patCells.forEach((e, i) => e.classList.toggle('now', i === at));
  }
  shown = { part, chord, step };
  // the meters and the picture of the sound are drawn only every third frame, and not at all when there is nothing to show
  if (++frames % 3 || t > quietAt + 200) return;
  const live = t < quietAt;
  if (cur) song.tracks.forEach((tr, i) => { const m = meters[i]; if (m) m.style.width = (live ? Math.min(100, Math.sqrt(cur!.level(tr)) * 160) : 0) + '%'; });
  const g = scopeView.getContext('2d')!;
  g.clearRect(0, 0, 64, 24);
  g.fillStyle = COL.green;
  if (scope && live) {
    scope.getFloatTimeDomainData(scopeData);
    for (let x = 0; x < 64; x++) g.fillRect(x, clamp(Math.round(12 - scopeData[x * 16] * 21), 0, 23), 1, 1);
  } else g.fillRect(0, 12, 64, 1);
}
const scopeData = new Float32Array(1024);

// ---------------------------------------------------------------- buttons and keys
const PICTURES: Record<string, string[]> = { prev: I_PREV, play: I_PLAY, pause: I_PAUSE, stop: I_STOP, next: I_NEXT, rewind: I_FIRST, all: I_ALL, save: I_SAVE, undo: I_UNDO, redo: I_REDO, export: I_EXPORT, exportall: I_EXPORTALL, import: I_IMPORT, fresh: I_GAME };
for (const id of Object.keys(PICTURES)) $(id).prepend(icon(PICTURES[id]));
$('play').onclick = () => { if (!playing) void play(); };
$('pause').onclick = pause;
$('stop').onclick = stop;
/** the song before this one in the list, or the one after it (asking first, where changes would be lost) */
function stepSong(by: number) {
  const l = inOrder(), i = l.findIndex((x) => x.name === song.name), next = l[i < 0 ? (by > 0 ? 0 : l.length - 1) : (i + by + l.length) % l.length];
  if (!next || next.name === song.name) return;
  if (dirty && !confirm('Open ' + next.name + '? The changes to ' + song.name + ' that are not saved will be lost.')) return;
  load(next, true); remember();
}
$('prev').onclick = () => stepSong(-1);
$('next').onclick = () => stepSong(1);
$('all').onclick = () => {
  all = !all; remember(); drawDeck();
  if (all && !playing) void play(); // (turning it on is also the button that starts it)
  else if (all && ctx) startAt = ctx.currentTime; // the song that is playing gets its full time from now
};
$('rewind').onclick = () => {
  if (fading) swap(true);
  if (ctx) startAt = ctx.currentTime; // (playing them all: the song has its time again)
  if (ctx) cur?.jump(ctx.currentTime, 0);
  if (playing && ctx) cur?.frame(ctx.currentTime, true, AHEAD);
};
$('save').onclick = save;
$('undo').onclick = undo;
$('redo').onclick = redo;
$('revert').onclick = () => {
  const original = builtIn(song.name);
  if (!confirm(original ? 'Throw away your version of ' + song.name + ' and go back to the one that comes with the game?' : 'Delete ' + song.name + ' from this browser?')) return;
  forgetSong(song.name);
  mine.delete(song.name);
  load(original ?? allSongs()[0], true);
  remember();
};
// the game's own music again: every kept version of a song that comes with the game is thrown away (the player's own songs stay)
$('fresh').onclick = () => {
  const old = [...mine].filter((n) => SONGS.some((x) => x.name === n)), own = !SONGS.some((x) => x.name === song.name);
  if (!confirm('Throw away ' + (old.length ? 'your versions of ' + old.length + (old.length === 1 ? ' song' : ' songs') : 'the changes to ' + song.name) + ' and load all the music as the game plays it now?' + (dirty && !own && old.length ? ' The changes to ' + song.name + ' that are not saved will be lost.' : ''))) return;
  for (const n of old) forgetSong(n);
  if (own) drawAll(); else load(builtIn(song.name) ?? allSongs()[0], true);
  remember();
};
$('export').onclick = () => download(song.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.pxlsong.json', JSON.stringify(song, null, 1));
// every song in one file, as it is now: the saved versions, the open song with its changes whether saved or not, and the rest as they come with the game
$('exportall').onclick = () => {
  const songs = allSongs().map((s) => (s.name === song.name ? copy(song) : s));
  if (!songs.some((s) => s.name === song.name)) songs.push(copy(song));
  for (const s of songs) for (const t of s.tracks) t.solo = false;
  download('pxldrifters-all-songs.json', JSON.stringify({ pxldrifters: 'songs', songs }, null, 1));
};
$('import').onclick = () => ($('file') as HTMLInputElement).click();
($('file') as HTMLInputElement).onchange = async (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  (e.target as HTMLInputElement).value = '';
  if (!f) return;
  let s: Song | null = null, raw: unknown = null;
  try { raw = JSON.parse(await f.text()); } catch { raw = null; }
  // a file of all the songs (see EXPORT ALL): each of them is kept in this browser, in place of the one of its name
  const many = Array.isArray(raw) ? raw : Array.isArray((raw as { songs?: unknown } | null)?.songs) ? (raw as { songs: unknown[] }).songs : null;
  if (many) {
    const list = many.map(tidy).filter((x): x is Song => !!x);
    if (!list.length) { alert('There are no songs from this studio in that file.'); return; }
    if (!confirm('Take in the ' + list.length + ' songs of this file? Each is kept in this browser in place of the song of the same name' + (dirty ? ', and the changes to ' + song.name + ' that are not saved will be lost' : '') + '.')) return;
    let kept = 0;
    for (const x of list) {
      for (const t of x.tracks) t.solo = false;
      const original = builtIn(x.name);
      // (one that is just as it comes with the game needs no keeping)
      if (original && JSON.stringify(tidy(original)) === JSON.stringify(x)) forgetSong(x.name); else if (saveSong(x)) kept++; else { alert('This browser would not keep ' + x.name + '.'); break; }
    }
    load(allSongs().find((x) => x.name === song.name) ?? allSongs()[0], true); remember();
    alert(list.length + ' songs taken in' + (kept < list.length ? ' (' + (list.length - kept) + ' of them just as they come with the game)' : '') + '.');
    return;
  }
  s = tidy(raw);
  if (!s) { alert('That file is not a song from this studio.'); return; }
  if (dirty && !confirm('Open ' + s.name + '? The changes to ' + song.name + ' that are not saved will be lost.')) return;
  load(s, true); dirty = true; drawPicker(); drawStatus();
};
($('song') as HTMLSelectElement).onchange = (e) => {
  const s = e.target as HTMLSelectElement, next = allSongs().find((x) => x.name === s.value);
  if (!next || (dirty && !confirm('Open ' + next.name + '? The changes to ' + song.name + ' that are not saved will be lost.'))) { s.value = song.name; return; }
  load(next, true); remember();
};
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); return; }
  // (the computer's keys as a piano: everywhere but where something is being typed or picked from a list)
  if (e.code in TYPED && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName))) {
    e.preventDefault();
    if (!e.repeat && !typed.has(e.code)) { const m = testNote + TYPED[e.code]; typed.set(e.code, m); keyDown(m); }
    return;
  }
  if (e.target instanceof HTMLElement && /^(BUTTON|INPUT|SELECT|CANVAS)$/.test(e.target.tagName)) return;
  if (e.code === 'Space') { e.preventDefault(); if (playing) stop(); else void play(); }
});
document.addEventListener('keyup', (e) => { const m = typed.get(e.code); if (m !== undefined) { typed.delete(e.code); if (![...typed.values()].includes(m)) keyUp(m); } });
window.addEventListener('blur', () => { for (const m of [...held.keys()]) keyUp(m); typed.clear(); }); // (a key let go while the page is not looking would never be heard of)
document.addEventListener('visibilitychange', attend);
window.addEventListener('focus', attend);
window.addEventListener('blur', attend);
window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
try {
  const w = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 80);'], { type: 'text/javascript' })));
  w.onmessage = tick;
} catch { /* no workers here: the page's own timer below does it alone */ }
setInterval(tick, 150);
past = [JSON.stringify(song)];
attend();
drawAll();
requestAnimationFrame(frame);
(window as unknown as Record<string, unknown>).__studio = {
  state: () => ({ ahead: AHEAD, song: song.name, tracks: song.tracks.length, sel, dirty, playing, paused, all, fading, at: ctx ? ctx.currentTime - startAt : 0, ctx: ctx?.state, where: cur?.where() ?? null, past: past.length, health: cur?.health() ?? null, hidden: document.hidden, focus: document.hasFocus() }),
  song: () => song,
  level: () => { if (!scope) return 0; const d = new Float32Array(1024); scope.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length); },
  levels: () => song.tracks.map((t) => cur?.level(t) ?? 0),
  keys: () => (keysPlayer && keysTrack ? keysPlayer.level(keysTrack) : 0),
  /** (for measuring) how far ahead the music is scheduled, whatever the page is doing */
  ahead: (n: number) => { forced = n; attend(); },
  /** a song rendered off line, for checking the effects by machine */
  test: async (s: Song, seconds: number) => {
    const c = new OfflineAudioContext(2, 44100 * seconds, 44100);
    await prepare(c);
    makeMusic(c, c.destination, s).scheduleAll(seconds);
    const b = await c.startRendering();
    return [b.getChannelData(0), b.getChannelData(1)];
  },
  /** (for measuring) a room answering one clap: as it is played, or (whole) worked out in full */
  clap: async (r: Parameters<typeof hall>[1], seconds: number, whole = false) => {
    const c = new OfflineAudioContext(2, 44100 * seconds, 44100), b = c.createBuffer(2, 8, 44100), src = c.createBufferSource();
    b.getChannelData(0)[0] = 1; b.getChannelData(1)[0] = 1; src.buffer = b;
    src.connect(hall(c, r, c.destination, whole).input); src.start();
    const o = await c.startRendering();
    return [o.getChannelData(0), o.getChannelData(1)];
  },
  /**
   * (for measuring) a song played off line, with things done to it on the way: `at(player, song, time)` is called at
   * each of `times` (tenths of a second), and what it gives back says whether the song is to play on (false: held)
   */
  live: async (s: Song, seconds: number, times: number[], at: (m: ReturnType<typeof makeMusic>, s: Song, t: number) => boolean | void) => {
    const c = new OfflineAudioContext(2, 44100 * seconds, 44100);
    await prepare(c);
    const m = makeMusic(c, c.destination, s, true), todo = new Set(times.map((t) => Math.round(t * 10)));
    let go = true;
    for (let k = 0; k < seconds * 10 - 1; k++) void c.suspend(k / 10).then(() => { if (todo.has(k)) go = at(m, s, c.currentTime) !== false; if (go) m.frame(c.currentTime, true, NEAR); void c.resume(); });
    const b = await c.startRendering();
    return [b.getChannelData(0), b.getChannelData(1)];
  },
  /** (for measuring) the machine's work for a song played as it is here, note by note as its time comes: milliseconds for every second of music */
  cost: async (s: Song, seconds: number, ahead = NEAR) => {
    const c = new OfflineAudioContext(2, 44100 * seconds, 44100);
    await prepare(c);
    const m = makeMusic(c, c.destination, s, true);
    for (let t = 0; t < seconds - 0.05; t += 0.1) void c.suspend(t).then(() => { m.frame(t, true, ahead); void c.resume(); });
    const t0 = performance.now();
    await c.startRendering();
    return (performance.now() - t0) / seconds;
  },
};

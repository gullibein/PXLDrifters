// The music engine: a small synthesizer and step sequencer on WebAudio (there are no sound files). This file knows
// nothing of the game, so the jukebox and the studio pages use it on their own; music.ts is the game's side of it.
//
// A SONG is plain data (see songs.ts for the ones that come with the game, and studio.html for the page that edits
// them): a tempo, a round of chords, and a list of TRACKS. Every track has three parts:
//   - a VOICE: how one note sounds (oscillators, noise, envelopes, a filter, an LFO);
//   - a RULE: when notes are played and which ones (a rhythm, chances, and a way of picking notes from the chord);
//   - a MIX: the track's channel strip (filter, drive, bit crusher, tape wobble, grains, a radio with its static, a record with its crackle,
//     pan, level and how much of it goes to the echo and the reverb).
// Time is cut into short steps; every `steps` steps the chord changes, and each track's `arr` says in which chords
// of the round it plays. Notes are scheduled a little ahead of the clock, so timing does not depend on how often
// the page gets to run.

export type Wave = 'sine' | 'triangle' | 'sawtooth' | 'square';
export type FType = 'none' | 'lowpass' | 'bandpass' | 'highpass';
export type Group = 'space' | 'battle' | 'planet' | 'dark' | 'danger';
/** a written note: [the step it starts on, the note (under 24: which of the chord's tune notes; else a MIDI number), steps held] */
export type Note = [number, number, number];
/** bass note, the notes held under it, and the six notes the tunes are picked from (all as MIDI note numbers) */
export interface Chord { bass: number; pad: number[]; tones: number[] }
export interface Osc { wave: Wave; semi: number; cents: number; level: number }

export interface Voice {
  oscs: Osc[];
  spread: number; // above 0, every oscillator is doubled: one this many cents flat, one sharp
  noise: number; nType: FType; nFreq: number; nQ: number; nTrack: boolean; // hiss, and its filter (nTrack: nFreq is a multiple of the note)
  a: number; d: number; s: number; r: number; // loudness: attack, decay, sustain level (0: a struck note that dies in `d`), release
  fType: FType; cut: number; q: number; fEnv: number; fAtk: number; fDec: number; // filter, and how it moves over the note
  pFrom: number; pTo: number; pTime: number; pFlip: number; // the pitch bends from one multiple of the note to another (pFlip: chance it bends the other way)
  lfoRate: number; lfoDelay: number; vib: number; trem: number; // a waver in pitch (vib) and loudness (trem)
}

export type Mode = 'chord' | 'bass' | 'seq' | 'random' | 'walk' | 'tune' | 'note' | 'free';
export interface Rule {
  mode: Mode;
  pat: string; // the rhythm: 'x' a loud hit, 'o' a soft one, '.' none; it repeats
  chance: number; chanceLo: number; // how likely an 'x' and an 'o' are to sound
  vel: number; hi: number; lo: number; // loudness, and what 'x' and 'o' multiply it by
  seq: number[]; // seq: which tune notes, in turn; chord: which held notes (none: all)
  offs: number[]; // half steps added, in turn
  stack: number[]; // notes sounded together, as half steps above the one picked
  climb: number; // seq: start this many notes further up every time the rhythm comes round, and with every chord
  from: number; to: number; // random and walk: the tune notes to pick among; free: the lowest and highest pitch
  walk: number[]; home: number[]; // walk: the moves to choose from; where it starts each chord (none: it carries on)
  note: number; // note: the pitch
  tunes: Note[][]; // tune: the written notes, a list for each chord in turn
  shift: number; // half steps up or down
  len: number[]; // steps a note is held, in turn (0: until the chord changes)
  gate: number; // how much of that length is sounded
  loose: number; // how far a note may fall behind its step
  swing: number; // every second step falls this much of a step late: a shuffled, lazy beat
  pan: 'none' | 'alt' | 'random' | 'wave'; width: number; panRate: number;
  fadeFrom: number; fadeSteps: number; // comes in from this fraction of its loudness over so many steps of each chord
  again: number; againShift: number; againAfter: number; againLevel: number; // chance of a second note after the first
  burst: number[]; burstGap: number; burstJitter: number; // several quick notes for one: [fewest, most]
  slide: number[]; // the note slides this many half steps (one is picked)
}

export interface Strip {
  vol: number; pan: number; dry: number; echo: number;
  // the track's own reverb: a room of its own (tracks whose rooms are the same share one)
  reverb: number; // how loud the room answers (at 1, the track comes back from it about as loud as it went in)
  room: number; // 0 to 1, how big the room is: how late and how spread out its first echoes are, and how slowly it swells
  decay: number; // seconds until the sound has died away (to a thousandth of what it was)
  pre: number; // seconds before the room answers at all
  damp: number; // 0 to 1: how dull the room is, and how much sooner its high sounds die away than its low
  lowCut: number; // Hz: sounds lower than this are kept out of the room
  wide: number; // 0 to 1: from the middle only, to all around
  early: number; // 0 to 1: how loud the first clear echoes off the walls are, beside the wash that follows
  fType: FType; cut: number; q: number; sweep: number; rate: number; smooth: number; // filter over the whole track, slowly opening and closing
  drive: number; bits: number; down: number;
  wow: number; flutter: number; // tape: slow and fast wobble of pitch, in cents
  chorus: number; // how much of a second, drifting copy of the sound is laid over it
  spin: number; spinRate: number; // the sound goes from side to side by itself: how far, and how many times a second
  grain: number; size: number; spray: number; pitch: number;
  // a radio: the track as picked up by an old receiver (all 0 to 1)
  hiss: number; // the static: a rushing noise that is never quite even
  crackle: number; // pops and clicks, the more of them the higher
  whine: number; // the thin whistle of a set that is a little off the station, wandering in pitch
  band: number; // how much the sound is squeezed into the narrow band of a small loudspeaker
  drift: number; // the station comes and goes: the track fades now and then, and the noise swells as it does
  squelch: number; // how much the noise is hushed while the track itself is silent (at 0 it never stops)
  // a record: the track as played off worn vinyl (all 0 to 1; the squelch hushes its noise too). What lies on a
  // record is met again with every turn, 1.8 seconds apart, for as many turns as the needle takes to pass it.
  dust: number; // crackle: how much dust there is in the groove (how many ticks, not how loud); each speck is heard two or three turns running
  pops: number; // how many scratches there are: each is a pop with some weight to it, four to eight turns running, the bigger the more
  tickVol: number; // how loud the crackle and the pops are, together
  groove: number; // the hiss of the groove
  rumble: number; // the low rumble of the turntable
  lofi: number; // colour: the track and its record noise as from a cheap old player: the top and the bottom worn off, pressed together a little, narrower from side to side
}
export interface Track { name: string; mute: boolean; solo: boolean; arr: string; voice: Voice; rule: Rule; mix: Strip }
export interface Song {
  name: string; group: Group; about: string;
  step: number; // seconds to a step
  steps: number; // steps to a chord
  sections: number; // chords to a round of the arrangement
  gain: number;
  echo: { steps: number; back: number; tone: number; level: number };
  chords: Chord[];
  tracks: Track[];
}

const VOL = 0.4; // (kept under the sound effects)
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const any = (n: number) => Math.floor(Math.random() * n);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const at = <T>(list: T[], i: number, or: T): T => (list.length ? list[((i % list.length) + list.length) % list.length] : or);

// ---------------------------------------------------------------- bit crusher, grains and radio (run in an audio worklet)
const FX = `
class TrackFx extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [['bits', 16], ['down', 1], ['grain', 0], ['size', 0.12], ['spray', 0.3], ['pitch', 0], ['hiss', 0], ['crackle', 0], ['whine', 0], ['band', 0], ['drift', 0], ['squelch', 0], ['dust', 0], ['pops', 0], ['tickVol', 0.5], ['groove', 0], ['rumble', 0], ['lofi', 0]].map(([name, defaultValue]) => ({ name, defaultValue, automationRate: 'k-rate' }));
  }
  constructor() {
    super();
    this.n = Math.floor(sampleRate * 2);
    this.buf = [new Float32Array(this.n), new Float32Array(this.n)];
    this.w = 0; this.count = 0; this.held = [0, 0]; this.grains = []; this.next = 0;
    // the radio: how strong the signal is (env), the filters of the static and of the loudspeaker, and what wanders
    this.env = 0; this.open = 0; this.nh = 0; this.nl = 0; this.rough = 0; this.pop = 0; this.pops = 0; this.popWait = 0;
    this.fade = 0; this.fadeTo = 0; this.fadeWait = 0; this.tone = 1800; this.toneTo = 1800; this.toneWait = 0; this.ph = 0; this.ph2 = 0;
    this.sp = [[0, 0, 0, 0], [0, 0, 0, 0]];
    // the record. What lies on it comes round again a turn later, for a few turns: the specks of dust wait their
    // turn in a line (t: when, a: how big, side, left: turns still to come, kind: how it swells and fades over its
    // turns), the scratches in a short list. Then the sounds: ticks, pops and their thump, hiss, rumble, colour.
    this.clock = 0; this.turn = 0; this.scr = []; this.nextScr = Infinity;
    this.dq = { t: new Float64Array(2048), a: new Float32Array(2048), side: new Float32Array(2048), left: new Int8Array(2048), kind: new Int8Array(2048), head: 0, n: 0 };
    this.tk = [0, 0, 0, 0, 0, 0]; this.pp = [0, 0, 0, 0]; this.th = [0, 0, 0, 0]; this.gh = [0, 0, 0, 0]; this.rm = [0, 0]; this.col = [0, 0, 0, 0, 0, 0];
    this.still = 0; this.gap = 0; // samples for which nothing has come in; samples that were skipped
  }
  process(inputs, outputs, p) {
    const inp = inputs[0], out = outputs[0], bits = p.bits[0], down = Math.round(p.down[0]), mix = p.grain[0];
    const crush = bits < 15.5 || down > 1, n = this.n, len = out[0].length;
    const hiss = p.hiss[0], crackle = p.crackle[0], whine = p.whine[0], band = p.band[0], drift = p.drift[0], squelch = p.squelch[0];
    const dust = p.dust[0], pops = p.pops[0], groove = p.groove[0], rumble = p.rumble[0], lofi = p.lofi[0];
    const record = dust > 0 || pops > 0 || groove > 0 || rumble > 0 || this.dq.n > 0 || this.scr.length > 0; // (what is still to come round is played out)
    const radio = hiss > 0 || crackle > 0 || whine > 0 || band > 0 || drift > 0 || record || lofi > 0;
    if (!crush && mix <= 0 && !this.grains.length && !radio) { // nothing to do: straight through
      for (let c = 0; c < out.length; c++) { if (inp[c]) out[c].set(inp[c]); else if (inp[0]) out[c].set(inp[0]); }
      return true;
    }
    const q = 0.5 / Math.pow(2, bits), size = Math.max(64, p.size[0] * sampleRate), rate = Math.pow(2, p.pitch[0] / 12);
    // A track is silent most of the time, and then there is nothing to do: once nothing has come in for longer than
    // the grains reach back, and the radio's noise is shut off (or there is none), the block is left empty.
    let live = false;
    if (inp[0]) for (let c = 0; c < inp.length && !live; c++) { const x = inp[c]; for (let i = 0; i < len; i++) if (x[i] !== 0) { live = true; break; } }
    this.still = live ? 0 : this.still + len;
    const reach = mix > 0 ? size * (1 + 2 * Math.max(1, rate)) + p.spray[0] * sampleRate : 0;
    const noisy = (hiss > 0 || crackle > 0 || whine > 0 || record) && !(squelch > 0.999 && this.open < 0.001);
    if (this.still > reach + 2048 && !noisy) {
      this.grains.length = 0; this.held[0] = this.held[1] = 0; this.env = 0; this.gap += len;
      return true;
    }
    if (this.gap) { // (what was skipped is silence in the memory the grains are taken from)
      if (this.gap >= n) { this.buf[0].fill(0); this.buf[1].fill(0); } else for (let k = 0; k < this.gap; k++) { this.buf[0][this.w] = 0; this.buf[1][this.w] = 0; this.w = (this.w + 1) % n; }
      this.gap = 0;
    }
    // (everything the loop needs is taken out of the object first, and put back after: it runs 44100 times a second)
    const b0 = this.buf[0], b1 = this.buf[1], grains = this.grains, in0 = inp[0], in1 = inp[1] || in0, o0 = out[0], o1 = out[1];
    const reachBack = size * Math.max(1, rate), spray = p.spray[0] * sampleRate, dry = 1 - mix, wet = mix * 0.95;
    let w = this.w, count = this.count, h0 = this.held[0], h1 = this.held[1], next = this.next;
    for (let i = 0; i < len; i++) {
      let l = in0 ? in0[i] : 0, r = in0 ? in1[i] : 0;
      if (crush) {
        if (++count >= down) { count = 0; h0 = Math.round(l / q) * q; h1 = Math.round(r / q) * q; }
        l = h0; r = h1;
      }
      b0[w] = l; b1[w] = r;
      if (mix > 0 && --next <= 0) {
        // a new grain: a short piece of what was just played, from a little way back, sounded again
        // (its swell and fall is a turning wheel: c and s go once round while it sounds)
        next = size / 3;
        const pan = Math.random(), turn = (2 * Math.PI) / size;
        grains.push({ pos: (w - reachBack - Math.random() * spray + n * 4) % n, i: 0, len: size, l: 1.3 - pan * 0.6, r: 0.7 + pan * 0.6, c: 1, s: 0, ct: Math.cos(turn), st: Math.sin(turn) });
      }
      let gl = 0, gr = 0;
      for (let k = grains.length - 1; k >= 0; k--) {
        const g = grains[k], win = 0.5 - 0.5 * g.c, at = g.pos | 0, c = g.c * g.ct - g.s * g.st;
        gl += b0[at] * win * g.l; gr += b1[at] * win * g.r;
        g.s = g.s * g.ct + g.c * g.st; g.c = c;
        g.pos += rate; if (g.pos >= n) g.pos -= n;
        if (++g.i >= g.len) grains.splice(k, 1);
      }
      o0[i] = l * dry + gl * wet;
      if (o1) o1[i] = r * dry + gr * wet;
      if (++w >= n) w = 0;
    }
    this.w = w; this.count = count; this.held[0] = h0; this.held[1] = h1; this.next = next;
    if (radio) this.radio(out, len, hiss, crackle, whine, band, drift, squelch, dust, pops, p.tickVol[0], groove, rumble, lofi);
    return true;
  }
  // something on the record strikes the needle: into one of the record's sounds, somewhere between the two sides
  hit(to, a, side) { to[0] += a * Math.min(1, 1.7 - 1.4 * side); to[1] += a * Math.min(1, 0.3 + 1.4 * side); }
  // a speck of dust will be met again
  later(t, a, side, left, kind) {
    const q = this.dq;
    if (q.n >= 2048) return;
    const k = (q.head + q.n) & 2047;
    q.t[k] = t; q.a[k] = a; q.side[k] = side; q.left[k] = left; q.kind[k] = kind; q.n++;
  }
  // The radio: the track as an old receiver picks it up. Its noise is the same on both sides, as from one loudspeaker.
  // The record: the track as played off worn vinyl. The record turns once in 1.8 seconds (33 and a third turns a
  // minute) and the needle moves a groove nearer the middle with every turn: so a speck of dust or a scratch is met
  // again exactly a turn later, a little louder or fainter, and after a few turns the needle is past it. Ticks and
  // pops fall anywhere between the two sides (the same side every time round).
  radio(out, len, hiss, crackle, whine, band, drift, squelch, dust, pops, tickVol, groove, rumble, lofi) {
    const sr = sampleRate, L = out[0], R = out[1] || out[0], pole = (hz) => 1 - Math.exp(-2 * Math.PI * hz / sr);
    const kh = pole(350), kl = pole(5200), kRough = pole(14), kFade = pole(0.5), kTone = pole(0.35), kUp = pole(60), kDown = pole(1.3);
    // (the loudspeaker: nothing below about 450 Hz and little above 2600 Hz with the knob right up)
    const lo = pole(20 * Math.pow(22, band)), hi = pole(20000 * Math.pow(0.13, band)), popFall = Math.exp(-1 / (0.0005 * sr));
    const rate = crackle * crackle * 34 / sr, sp = this.sp, up = 1 + band * band * band; // (what the loudspeaker takes away is made up for)
    const record = dust > 0 || pops > 0 || groove > 0 || rumble > 0 || this.dq.n > 0 || this.scr.length > 0;
    const tk = this.tk, pp = this.pp, th = this.th, gh = this.gh, rm = this.rm, col = this.col, dq = this.dq, scr = this.scr, period = Math.round(1.8 * sr), turnBy = 6.2832 / period;
    // dust: so many new specks a second (the knob is how many, not how loud). A tick is gone in a few samples and
    // heard between about 700 and 6000 Hz. A speck is met two or three turns running: DUST is how loud at each
    const ticking = dust > 0 || dq.n > 0, popping = pops > 0 || scr.length > 0, DUST = [[1, 0.6], [0.6, 1], [0.55, 1, 0.5]];
    const dustRate = dust * dust * 60 / sr, tickGain = tickVol * tickVol * 0.24, tickFall = Math.exp(-1 / (0.00012 * sr)), kt = pole(6000), kb = pole(700);
    // scratches: fewer, and each a pop with weight: a dull knock, and under it a thump of the arm at about 90 Hz
    // that is gone in a hundredth of a second
    const scrRate = pops * pops * 1.0 / sr, popGain = tickGain * 1.4, popFall2 = Math.exp(-1 / (0.0012 * sr)), kp = pole(1400);
    const tw = 6.2832 * 90 / sr, tr = Math.exp(-1 / (0.009 * sr)), c1 = 2 * tr * Math.cos(tw), c2 = tr * tr, thumpIn = Math.sin(tw) * 1.6;
    const kgl = pole(7000), kgh = pole(500), hissGain = groove * groove * 0.06, kr = pole(48), rumbleSize = rumble * rumble * 2.2;
    // colour: the top and the bottom worn off, the loud pressed down, the sides drawn together
    const kcl = pole(18000 * Math.pow(0.17, lofi)), kch = pole(20 * Math.pow(8, lofi)), push = 1 + lofi * 5, narrow = 1 - 0.6 * lofi, lift = 1 + 0.25 * lofi;
    if (!ticking) tk.fill(0);
    if (!popping) { pp.fill(0); th.fill(0); }
    for (let i = 0; i < len; i++) {
      let l = L[i], r = R[i];
      // how strong the signal is, and from that whether the squelch is open
      const a = Math.max(Math.abs(l), Math.abs(r));
      this.env += (a > this.env ? kUp : kDown) * (a - this.env);
      const want = Math.min(1, Math.max(0, (this.env - 0.0003) / 0.003)); // (a sound that swells in slowly brings the noise in slowly with it)
      this.open += (want > this.open ? 0.004 : 0.0004) * (want - this.open);
      const heard = 1 - squelch * (1 - this.open);
      // the station comes and goes
      if (--this.fadeWait <= 0) { this.fadeWait = (0.4 + Math.random() * 2.6) * sr; const f = Math.random(); this.fadeTo = f * f; }
      this.fade += kFade * (this.fadeTo - this.fade);
      const lost = drift * this.fade, sig = 1 - 0.92 * lost, more = 1 + lost;
      let noise = 0;
      if (hiss > 0) {
        const w = Math.random() * 2 - 1;
        this.nh += kh * (w - this.nh); this.nl += kl * (w - this.nh - this.nl);
        this.rough += kRough * (Math.random() - this.rough); // (the static is never even: it shivers)
        noise += this.nl * hiss * hiss * 0.18 * (0.35 + 1.3 * this.rough);
      }
      if (crackle > 0) {
        if (this.pops > 0 && --this.popWait <= 0) { this.pops--; this.popWait = (0.001 + Math.random() * 0.012) * sr; this.pop += (Math.random() < 0.5 ? -1 : 1) * (0.2 + Math.random() * 0.5); }
        if (Math.random() < rate) { const v = Math.random(); this.pop += (Math.random() < 0.5 ? -1 : 1) * (0.25 + v * v * v); if (Math.random() < 0.25) { this.pops = 2 + Math.floor(Math.random() * 6); this.popWait = 0.002 * sr; } }
        noise += this.pop * crackle * 0.2;
        this.pop *= popFall;
      }
      if (whine > 0) {
        if (--this.toneWait <= 0) { this.toneWait = (0.5 + Math.random() * 3.5) * sr; this.toneTo = 700 * Math.pow(5.5, Math.random()); }
        this.tone += kTone * (this.toneTo - this.tone);
        this.ph += this.tone / sr; this.ph2 += (this.tone * 1.93 + 40) / sr;
        if (this.ph > 1) this.ph -= 1; if (this.ph2 > 1) this.ph2 -= 1;
        noise += (Math.sin(6.2832 * this.ph) + 0.3 * Math.sin(6.2832 * this.ph2)) * whine * whine * 0.04 * (0.5 + 0.5 * this.rough + lost);
      }
      noise *= heard * more;
      l = l * sig + noise; r = r * sig + noise;
      if (band > 0) {
        const x = sp[0], y = sp[1];
        x[0] += lo * (l - x[0]); l -= x[0]; x[1] += lo * (l - x[1]); l -= x[1]; x[2] += hi * (l - x[2]); x[3] += hi * (x[2] - x[3]); l = x[3] * up;
        y[0] += lo * (r - y[0]); r -= y[0]; y[1] += lo * (r - y[1]); r -= y[1]; y[2] += hi * (r - y[2]); y[3] += hi * (y[2] - y[3]); r = y[3] * up;
      }
      if (record) {
        const now = this.clock++;
        if (++this.turn >= period) this.turn = 0;
        const wob = 0.8 + 0.2 * Math.sin(this.turn * turnBy); // (no record is quite flat: its noise swells and sinks a little once a turn)
        let vl = 0, vr = 0;
        if (ticking) {
          // the specks whose turn has come round, and then a new one
          while (dq.n > 0 && dq.t[dq.head] <= now) {
            const h = dq.head, t = dq.t[h], a = dq.a[h], side = dq.side[h], left = dq.left[h], kind = dq.kind[h], e = DUST[kind];
            dq.head = (h + 1) & 2047; dq.n--;
            this.hit(tk, a * e[e.length - left] * tickGain, side);
            if (left > 1) this.later(t + period, a, side, left - 1, kind);
          }
          if (Math.random() < dustRate) {
            // (most are small, a few are not; the bigger ones lie across three turns of the groove)
            const v = Math.random(), a = (Math.random() < 0.5 ? -1 : 1) * (0.12 + 0.88 * v * v * v), side = Math.random(), kind = v > 0.55 ? 2 : Math.random() < 0.5 ? 0 : 1;
            this.hit(tk, a * DUST[kind][0] * tickGain, side);
            this.later(now + period, a, side, DUST[kind].length - 1, kind);
          }
          tk[2] += kt * (tk[0] - tk[2]); tk[4] += kb * (tk[2] - tk[4]); vl += tk[2] - tk[4];
          tk[3] += kt * (tk[1] - tk[3]); tk[5] += kb * (tk[3] - tk[5]); vr += tk[3] - tk[5];
          tk[0] *= tickFall; tk[1] *= tickFall;
        }
        if (popping) {
          if (Math.random() < scrRate) {
            // a new scratch: the bigger it is the more turns it lasts (four to eight) and the louder it is; one that
            // does not point straight at the middle of the record comes a little sooner or later every turn
            const s = Math.pow(Math.random(), 1.6);
            scr.push({ t: now, a: (Math.random() < 0.5 ? -1 : 1) * (0.35 + 0.65 * s), s, side: Math.random(), n: 4 + Math.round(4 * s), i: 0, by: period + Math.round((Math.random() * 2 - 1) * 0.012 * sr) });
            this.nextScr = now;
          }
          let ex0 = 0, ex1 = 0;
          if (now >= this.nextScr) {
            let next = Infinity;
            for (let k = scr.length - 1; k >= 0; k--) {
              const m = scr[k];
              if (m.t <= now) {
                // (faint as the needle comes to it, loudest in the middle, faint again as it leaves)
                const a = m.a * Math.sin(3.1416 * (m.i + 0.5) / m.n) * (0.85 + 0.3 * Math.random()) * popGain, low = a * (0.5 + 0.9 * m.s) * thumpIn;
                this.hit(pp, a, m.side);
                ex0 += low * (0.5 + 0.5 * Math.min(1, 1.7 - 1.4 * m.side)); ex1 += low * (0.5 + 0.5 * Math.min(1, 0.3 + 1.4 * m.side)); // (the low end of a record is near the middle)
                if (++m.i >= m.n) { scr.splice(k, 1); continue; }
                m.t += m.by;
              }
              if (m.t < next) next = m.t;
            }
            this.nextScr = next;
          }
          pp[2] += kp * (pp[0] - pp[2]); pp[3] += kp * (pp[1] - pp[3]);
          const y0 = c1 * th[0] - c2 * th[1] + ex0, y1 = c1 * th[2] - c2 * th[3] + ex1;
          th[1] = th[0]; th[0] = y0; th[3] = th[2]; th[2] = y1;
          vl += pp[2] * 0.6 + y0; vr += pp[3] * 0.6 + y1;
          pp[0] *= popFall2; pp[1] *= popFall2;
        }
        if (groove > 0) {
          const w = Math.random() * 2 - 1, u = w * 0.5 + (Math.random() * 2 - 1) * 0.87, g = hissGain * wob;
          gh[0] += kgl * (w - gh[0]); gh[1] += kgh * (gh[0] - gh[1]); vl += (gh[0] - gh[1]) * g;
          gh[2] += kgl * (u - gh[2]); gh[3] += kgh * (gh[2] - gh[3]); vr += (gh[2] - gh[3]) * g;
        }
        if (rumble > 0) {
          rm[0] += kr * (Math.random() * 2 - 1 - rm[0]); rm[1] += kr * (rm[0] - rm[1]);
          const low = rm[1] * rumbleSize * (wob + 0.05);
          vl += low; vr += low;
        }
        l += vl * heard; r += vr * heard;
      }
      if (lofi > 0) {
        const mid = (l + r) * 0.5, sd = (l - r) * 0.5 * narrow;
        l = Math.tanh((mid + sd) * push) / push; r = Math.tanh((mid - sd) * push) / push;
        col[0] += kcl * (l - col[0]); col[1] += kcl * (col[0] - col[1]); col[2] += kch * (col[1] - col[2]); l = (col[1] - col[2]) * lift;
        col[3] += kcl * (r - col[3]); col[4] += kcl * (col[3] - col[4]); col[5] += kch * (col[4] - col[5]); r = (col[4] - col[5]) * lift;
      }
      L[i] = l; if (out[1]) out[1][i] = r;
    }
  }
}
registerProcessor('track-fx', TrackFx);`;
const ready = new WeakMap<BaseAudioContext, boolean>(), loading = new WeakMap<BaseAudioContext, Promise<boolean>>();
/**
 * Load the bit crusher, the grains, the radio and the record into this sound output. Until this has been done (or where a browser
 * will not have it) songs play without those effects.
 */
export function prepare(ctx: BaseAudioContext): Promise<boolean> {
  let p = loading.get(ctx);
  if (!p) {
    p = (async () => {
      // (as a data address first: a page opened straight from a file may not load a worklet from a blob)
      for (const url of ['data:text/javascript;charset=utf-8,' + encodeURIComponent(FX), '']) {
        try {
          await ctx.audioWorklet.addModule(url || URL.createObjectURL(new Blob([FX], { type: 'text/javascript' })));
          ready.set(ctx, true);
          return true;
        } catch { /* try the other way */ }
      }
      ready.set(ctx, false);
      return false;
    })();
    loading.set(ctx, p);
  }
  return p;
}
const RADIO = ['hiss', 'crackle', 'whine', 'band', 'drift', 'squelch', 'dust', 'pops', 'tickVol', 'groove', 'rumble', 'lofi'] as const;
const usesFx = (m: Strip) => m.bits < 15.5 || m.down > 1 || m.grain > 0 || m.hiss > 0 || m.crackle > 0 || m.whine > 0 || m.band > 0 || m.drift > 0 || m.dust > 0 || m.pops > 0 || m.groove > 0 || m.rumble > 0 || m.lofi > 0;
/** Does this song need prepare() to sound as it should? */
export const needsFx = (song: Song) => song.tracks.some((t) => usesFx(t.mix));

/** what makes a room of the reverb what it is (two tracks with the same of all these are in the same room) */
export type Room = Pick<Strip, 'room' | 'decay' | 'damp' | 'wide' | 'early'>;
const roomKey = (m: Room) => [m.room, m.decay, m.damp, m.wide, m.early].join();
/** The first echoes of a room: when, as a part of the time they are spread over, and how strong, left and right. (Fixed, so that a room is the same every time, and the studio can draw it.) */
const TAPS: [number, number, number][] = [[0.07, 0.9, 0.5], [0.14, -0.5, 0.8], [0.22, 0.7, -0.4], [0.31, -0.35, 0.6], [0.42, 0.5, 0.3], [0.53, -0.3, -0.45], [0.67, 0.35, 0.25], [0.82, -0.2, 0.3], [1, 0.2, -0.2]];
/** the shape of a room in time, for building it and for drawing it: when its first echoes come (seconds, and how strong), how fast the wash swells, how long the whole of it is kept, and how the wash is dulled (above `bright` Hz it is quieter from the start, and that falls to `dull` of itself by the time the sound has died) */
export function roomShape(r: Pick<Strip, 'room' | 'decay' | 'damp'>) {
  const room = clamp(r.room, 0, 1), decay = clamp(r.decay, 0.1, 20), spread = 0.012 + room * 0.11, damp = clamp(r.damp, 0, 1);
  return { decay, bright: 16000 * Math.pow(0.3, damp), dull: Math.pow(0.015, damp), rise: 0.003 + room * 0.06, taps: TAPS.map(([t, l, rr]) => ({ t: t * spread, l, r: rr })), length: Math.min(14, decay * 0.9) + spread };
}
/**
 * A room for the reverb, as the sound of one clap in it: a few clear echoes off the walls, then a wash of noise that
 * swells and dies away, its high sounds sooner than its low. It is made to give back as much as it is given, so that
 * the level of a reverb means the same for a small room as for a great hall.
 */
function room(ctx: BaseAudioContext, r: Room): AudioBuffer {
  const sr = ctx.sampleRate, shape = roomShape(r), n = Math.max(64, Math.floor(sr * shape.length)), buf = ctx.createBuffer(2, n, sr);
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  const w = clamp(r.wide, 0, 1), even = 1 / Math.sqrt((1 - w) * (1 - w) + w * w), damp = clamp(r.damp, 0, 1);
  const fall = Math.exp(-6.908 / (shape.decay * sr)), swell = Math.exp(-1 / (shape.rise * sr)), dull = Math.pow(shape.dull, 1 / (shape.decay * sr)); // (each of them, from one sample to the next)
  let env = 1, low = 1, fc = shape.bright, k = 1, yl = 0, yr = 0, wash = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 2 - 1, b = Math.random() * 2 - 1, e = env * (1 - low);
    let l = a * e, rr = (a * (1 - w) + b * w) * even * e;
    wash += l * l + rr * rr; // (measured before it is dulled: damping takes the high sounds away, and leaves the low as loud as they were)
    if (damp > 0.004) {
      if (i % 64 === 0) k = 1 - Math.exp((-2 * Math.PI * fc) / sr);
      l = yl += k * (l - yl); rr = yr += k * (rr - yr);
      fc *= dull;
    }
    L[i] = l; R[i] = rr;
    env *= fall; low *= swell;
  }
  // the first echoes: single claps, with (at EARLY 1) half as much in them together as in all of the wash
  const early = clamp(r.early, 0, 1), size = early * Math.sqrt((0.5 * wash / 2) / TAPS.reduce((x, t) => x + (t[1] * t[1] + t[2] * t[2]) / 2, 0));
  let sum = wash;
  if (early > 0) for (const t of shape.taps) {
    const i = Math.floor(t.t * sr), tl = t.l * size, tr = (t.l * (1 - w) + t.r * w) * size;
    if (i < n) { L[i] += tl; R[i] += tr; sum += tl * tl + tr * tr; }
  }
  // the end is faded, and the whole brought to the same strength whatever its length
  const tail = Math.floor(n * 0.06), to = 1 / Math.sqrt(Math.max(1e-9, sum / 2));
  for (let i = 0; i < n; i++) { const f = (i > n - tail ? (n - i) / tail : 1) * to; L[i] *= f; R[i] *= f; }
  return buf;
}
/**
 * A room, ready to be played into. A long room is by far the heaviest thing here for the machine, and the work grows
 * with its length: so only the start of a long one is kept whole (the first echoes, the swell, and the first second
 * and a half of the wash), and the rest of its dying away is that last stretch of the wash heard again and again,
 * each time as much quieter and duller as the room itself would have become by then.
 */
const HELD = 1.4; // seconds of the wash that are heard again
export function hall(ctx: BaseAudioContext, r: Room, out: AudioNode, whole = false): { input: AudioNode; off: () => void } {
  const buf = room(ctx, r), sr = ctx.sampleRate, shape = roomShape(r), spread = shape.taps[shape.taps.length - 1].t;
  const conv = (b: AudioBuffer) => { const c = ctx.createConvolver(); c.normalize = false; c.buffer = b; c.connect(out); return c; }; // (the room is brought to strength where it is made: see room)
  const head = Math.floor(sr * (spread + shape.rise * 4 + 0.02)), held = Math.floor(sr * HELD);
  if (whole || buf.length < head + held + sr * 0.5) { const c = conv(buf); return { input: c, off: () => c.disconnect() }; }
  const part = (from: number, n: number) => { const b = ctx.createBuffer(2, n, sr); for (let c = 0; c < 2; c++) b.getChannelData(c).set(buf.getChannelData(c).subarray(from, from + n)); return b; };
  const input = ctx.createGain(), first = conv(part(0, head)), wash = conv(part(head, held));
  const wait = ctx.createDelay(1), again = ctx.createDelay(HELD + 0.1), less = ctx.createGain(), sum = ctx.createGain();
  wait.delayTime.value = head / sr; again.delayTime.value = held / sr;
  less.gain.value = Math.pow(10, (-3 * HELD) / shape.decay);
  input.connect(first); input.connect(wait); wait.connect(sum); sum.connect(wash);
  sum.connect(again); again.connect(less);
  let last: AudioNode = less;
  if (clamp(r.damp, 0, 1) > 0.004) {
    // The room loses its high sounds as it dies: above a height that sinks all the while, so many dB a second more.
    // Here that is a shelf, of the dB lost in one turn, placed where the room loses half as much while it can be heard.
    const fc = (t: number) => shape.bright * Math.pow(shape.dull, t / shape.decay), loss = (f: number, t: number) => -10 * Math.log10(1 + (f / fc(t)) ** 2);
    const t1 = head / sr + HELD / 2, t2 = t1 + shape.decay / 2, dB = (20 * Math.log10(shape.dull) * HELD) / shape.decay;
    let lo = Math.log(20), hi = Math.log(20000);
    for (let i = 0; i < 30; i++) { const f = Math.exp((lo + hi) / 2); if ((loss(f, t2) - loss(f, t1)) / ((t2 - t1) / HELD) > dB / 2) lo = Math.log(f); else hi = Math.log(f); }
    const shelf = ctx.createBiquadFilter();
    shelf.type = 'highshelf'; shelf.frequency.value = Math.exp(lo); shelf.gain.value = dB;
    less.connect(shelf); last = shelf;
  }
  last.connect(sum);
  return { input, off: () => { first.disconnect(); wash.disconnect(); last.disconnect(); input.disconnect(); } };
}
function driveCurve(drive: number): Float32Array<ArrayBuffer> | null {
  if (drive <= 0) return null;
  // (the harder it is driven the more it is turned down after, so that the knob changes the sound more than the loudness)
  const k = 1 + drive * 60, n = 2048, c = new Float32Array(new ArrayBuffer(n * 4)), norm = Math.tanh(0.1 * k) * 10;
  for (let i = 0; i < n; i++) c[i] = Math.tanh(k * ((i / (n - 1)) * 2 - 1)) / norm;
  return c;
}

/**
 * How many seconds of notes to keep scheduled, for a page that is not being looked at: call it every time the page
 * gets a turn to schedule. Notes that wait their turn cost the sound thread (three seconds of a busy piece, half as
 * much again as the piece itself), so it is no more than is needed: a second and a half, and more only where the
 * page turns out to be kept waiting longer than that between two turns (some browsers let a page in the background
 * run only now and then). What it has learnt it forgets again over a few minutes.
 */
export function patience(least = 1.5, most = 5) {
  let last = 0, worst = 0;
  return (): number => {
    const t = performance.now() / 1000, gap = last ? t - last : 0;
    last = t;
    worst = Math.max(gap, worst * Math.exp(-gap / 90));
    return clamp(worst * 1.5 + 0.4, least, most);
  };
}
/**
 * Play a song. `live` is for the studio: every track gets a level meter, and the music keeps note of where it is.
 */
export function makeMusic(ctx: BaseAudioContext, out: AudioNode, song: Song, live = false) {
  const master = ctx.createGain();
  master.gain.value = 0;
  // (a gentle limiter, so that a thick moment never clips)
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = 0.05; comp.release.value = 0.5;
  master.connect(comp); comp.connect(out);
  // A player that has been off for a moment is taken out of the sound output, and then costs the machine nothing
  // (its rooms, its effects and what is left of its notes are no longer worked out); it is put back when it plays.
  let wired = true, restAt = Infinity;
  const wake = () => { restAt = Infinity; if (!wired) { comp.connect(out); wired = true; } };

  // the reverb: every track has a room of its own, but tracks whose rooms are the same share the one (a room is the
  // heaviest thing here for the machine). A room nobody is in any more is left to ring out, and then taken away
  // (no more than two at a time: when a knob is turned in many small steps, the rooms before the last are cut short).
  const rooms = new Map<string, { hall: ReturnType<typeof hall>; users: number }>(), ringing: ReturnType<typeof hall>[] = [];
  function enter(m: Room): AudioNode {
    const key = roomKey(m);
    let r = rooms.get(key);
    if (!r) rooms.set(key, r = { hall: hall(ctx, m, master), users: 0 });
    r.users++;
    return r.hall.input;
  }
  function leave(key: string) {
    const r = rooms.get(key);
    if (!r || --r.users > 0) return;
    rooms.delete(key);
    ringing.push(r.hall);
    while (ringing.length > 2) ringing.shift()!.off();
    setTimeout(() => { const i = ringing.indexOf(r.hall); if (i >= 0) { ringing.splice(i, 1); r.hall.off(); } }, 15000);
  }
  // the echo: each note comes back a little later, duller every time
  const delay = ctx.createDelay(4), back = ctx.createGain(), dull = ctx.createBiquadFilter(), echo = ctx.createGain();
  dull.type = 'lowpass';
  delay.connect(dull); dull.connect(back); back.connect(delay);
  delay.connect(echo); echo.connect(master);

  const noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const set = (p: AudioParam, v: number, now: number, first: boolean) => { if (first) p.value = v; else p.setTargetAtTime(v, now, 0.03); };

  // ---- a track's channel strip
  // (A strip is made of only the effects its track uses, to spare the machine: each one is added to the chain the
  // first time its knob is turned up, and then stays.)
  function makeStrip() {
    const input = ctx.createGain(), fader = ctx.createGain(), running: OscillatorNode[] = [];
    // (everything in a strip is in stereo, so that a note sounds as loud whether or not it has been moved to one side)
    input.channelCount = 2; input.channelCountMode = 'explicit';
    const lfo = (rate: number, depth: number, to: AudioParam) => {
      const o = ctx.createOscillator(), by = ctx.createGain();
      o.frequency.value = rate; by.gain.value = depth; o.connect(by); if (depth) by.connect(to); o.start(); running.push(o);
      return { o, by, rate, to, on: depth !== 0 };
    };
    type Lfo = ReturnType<typeof lfo>;
    // (A knob with something wired to it is worked out for every sample, which for a filter is five times the work:
    // so what moves a knob is wired to it only while it moves it at all.)
    const swing = (l: Lfo, depth: number, now: number, first: boolean) => {
      if ((depth !== 0) !== l.on) { l.on = depth !== 0; if (l.on) l.by.connect(l.to); else l.by.disconnect(); }
      set(l.by.gain, depth, now, first);
    };
    let f1: BiquadFilterNode | null = null, f2: BiquadFilterNode | null = null, sweep: Lfo | null = null;
    let shaper: WaveShaperNode | null = null, fx: AudioWorkletNode | null = null, noFx = false;
    let tape: DelayNode | null = null, reels: Lfo[] = [];
    let chorus: { d: DelayNode; g: GainNode; sum: GainNode } | null = null;
    let pan: StereoPannerNode | null = null, spin: Lfo | null = null;
    const dry = ctx.createGain(), toEcho = ctx.createGain(), toReverb = ctx.createGain();
    fader.connect(dry); fader.connect(toEcho); fader.connect(toReverb);
    dry.connect(master); toEcho.connect(delay);
    // (the way to the track's room is made when its reverb is first turned up: past the low cut, and the wait before the room answers)
    let rv: { cut: BiquadFilterNode; wait: DelayNode; key: string } | null = null;
    const meter = live ? (ctx as AudioContext).createAnalyser() : null;
    if (meter) { meter.fftSize = 512; fader.connect(meter); }
    input.connect(fader);
    /** make whatever this setting of the strip needs and the chain does not have yet; true if something was added */
    function grow(m: Strip): boolean {
      let grew = false;
      const add = <T>(have: T | null, used: boolean, make: () => T): T | null => { if (have || !used) return have; grew = true; return make(); };
      f1 = add(f1, m.fType !== 'none', () => { const f = ctx.createBiquadFilter(); sweep = lfo(m.rate, 0, f.frequency); return f; });
      f2 = add(f2, m.fType !== 'none' && m.smooth > 0, () => ctx.createBiquadFilter());
      shaper = add(shaper, m.drive > 0, () => { const w = ctx.createWaveShaper(); w.oversample = '2x'; return w; });
      if (!fx && !noFx && usesFx(m) && ready.get(ctx)) {
        try { fx = new AudioWorkletNode(ctx, 'track-fx', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] }); grew = true; } catch { noFx = true; }
      }
      // a worn tape: the pitch wanders slowly (two slow drifts that never line up) and shivers a little
      tape = add(tape, m.wow > 0 || m.flutter > 0, () => { const d = ctx.createDelay(0.5); reels = [0.37, 0.83, 6.3].map((rate) => lfo(rate, 0, d.delayTime)); return d; });
      // a chorus: the sound again a moment later, drifting a little in pitch, on top of itself
      chorus = add(chorus, m.chorus > 0, () => { const d = ctx.createDelay(0.1); d.delayTime.value = 0.019; lfo(0.6, 0.004, d.delayTime); return { d, g: ctx.createGain(), sum: ctx.createGain() }; });
      pan = add(pan, m.pan !== 0 || m.spin > 0, () => { const p = ctx.createStereoPanner(); spin = lfo(m.spinRate, 0, p.pan); return p; });
      return grew;
    }
    /** join the chain up again, from the notes to the fader, through everything there is */
    function wire() {
      let last: AudioNode = input;
      for (const n of [input, f1, f2, shaper, fx, tape, chorus?.d, chorus?.g, chorus?.sum, pan]) n?.disconnect();
      const link = (n: AudioNode | null) => { if (n) { last.connect(n); last = n; } };
      link(f1); link(f2); link(shaper); link(fx); link(tape);
      if (chorus) { last.connect(chorus.d); chorus.d.connect(chorus.g); chorus.g.connect(chorus.sum); link(chorus.sum); }
      link(pan); last.connect(fader);
    }
    let drive = -1;
    return {
      input, meter,
      apply(m: Strip, loud: boolean, now: number, first: boolean) {
        if (grow(m)) { wire(); first = true; } // (what is new is set at once, not slid to)
        const lp = m.fType !== 'none';
        if (f1) {
          f1.type = lp ? m.fType as BiquadFilterType : 'allpass';
          set(f1.frequency, lp ? m.cut : 1000, now, first); set(f1.Q, lp ? m.q : 0.7, now, first);
        }
        if (sweep) { swing(sweep, lp ? m.sweep : 0, now, first); set(sweep.o.frequency, m.rate, now, first); }
        if (f2) {
          const two = lp && m.smooth > 0;
          f2.type = two ? 'lowpass' : 'allpass';
          set(f2.frequency, two ? m.cut * m.smooth : 1000, now, first); set(f2.Q, 0.5, now, first);
        }
        if (shaper && m.drive !== drive) { drive = m.drive; shaper.curve = driveCurve(drive); }
        if (fx) for (const k of ['bits', 'down', 'grain', 'size', 'spray', 'pitch', ...RADIO] as const) set(fx.parameters.get(k)!, m[k], now, first);
        if (tape) {
          // (so many cents of wobble is this much swing of a delay line)
          const depths = [m.wow * 0.625, m.wow * 0.375, m.flutter].map((cents, i) => (Math.pow(2, cents / 1200) - 1) / (2 * Math.PI * reels[i].rate));
          reels.forEach((r, i) => swing(r, depths[i], now, first));
          set(tape.delayTime, depths[0] + depths[1] + depths[2] + (m.wow || m.flutter ? 0.001 : 0), now, first);
        }
        if (chorus) set(chorus.g.gain, m.chorus, now, first);
        if (pan) set(pan.pan, clamp(m.pan, -1, 1), now, first);
        if (spin) { swing(spin, m.spin, now, first); set(spin.o.frequency, m.spinRate, now, first); }
        set(fader.gain, loud ? m.vol : 0, now, first);
        set(dry.gain, m.dry, now, first); set(toEcho.gain, m.echo, now, first); set(toReverb.gain, m.reverb, now, first);
        let newRv = first;
        if (!rv && m.reverb > 0) {
          const cut = ctx.createBiquadFilter(), wait = ctx.createDelay(0.6);
          cut.type = 'highpass'; cut.Q.value = 0.5; toReverb.connect(cut); cut.connect(wait);
          rv = { cut, wait, key: '' }; newRv = true;
        }
        if (rv) {
          const key = roomKey(m);
          if (key !== rv.key) { if (rv.key) { rv.wait.disconnect(); leave(rv.key); } rv.wait.connect(enter(m)); rv.key = key; } // (into another room, made only now if nobody was in it)
          set(rv.cut.frequency, clamp(m.lowCut, 10, 4000), now, newRv); set(rv.wait.delayTime, clamp(m.pre, 0, 0.5), now, newRv);
        }
      },
      stop() {
        for (const n of running) { try { n.stop(); } catch { /* already stopped */ } }
        dry.disconnect(); toEcho.disconnect(); toReverb.disconnect();
        if (rv) { rv.wait.disconnect(); if (rv.key) leave(rv.key); rv = null; }
      },
    };
  }
  const strips = new Map<Track, ReturnType<typeof makeStrip>>();
  const walks = new Map<Track, number>();
  let down = 0; // (studio: keys of the keyboard held just now)
  let applied = false, on = false;
  /** Set every knob of the mix to what the song says now (the studio calls this whenever something is changed). */
  function apply() {
    const now = ctx.currentTime, first = !applied;
    applied = true;
    set(delay.delayTime, clamp(song.step * song.echo.steps, 0.01, 3.9), now, first);
    set(back.gain, Math.min(0.95, song.echo.back), now, first); set(dull.frequency, song.echo.tone, now, first); set(echo.gain, song.echo.level, now, first);
    if (on) master.gain.setTargetAtTime(VOL * song.gain, now, 0.1);
    const solo = song.tracks.some((t) => t.solo);
    for (const tr of song.tracks) {
      let s = strips.get(tr), fresh = first;
      if (!s) { s = makeStrip(); strips.set(tr, s); fresh = true; }
      s.apply(tr.mix, !tr.mute && (!solo || tr.solo), now, fresh);
    }
    for (const [tr, s] of strips) if (!song.tracks.includes(tr)) { s.stop(); strips.delete(tr); }
    if (live) watch(now);
  }

  // ---- one note of a voice
  // (`held`: the note is held until it is let go, see press: what comes back is then the way to let it go)
  // A line of values over time on a knob: each point is a time, a value, and how it is reached (0: at once,
  // 1: in a straight line from the point before, 2: in a curve). A note that is made again while it sounds
  // (`from` inside the line) gets the value it would have had by then, and what is still to come: so a note can be
  // taken away and put back in the middle, as another sound, without starting again (`swell`: it comes in over
  // so many seconds, as the one before it goes).
  type Pt = [t: number, v: number, kind: 0 | 1 | 2];
  function line(p: AudioParam, pts: Pt[], from: number, swell = 0) {
    let i = 0;
    if (from > pts[0][0]) {
      let v = pts[0][1];
      for (i = 1; i < pts.length && pts[i][0] <= from; i++) v = pts[i][1];
      if (i < pts.length && pts[i][2]) {
        const t1 = pts[i - 1][0], x = (from - t1) / Math.max(1e-6, pts[i][0] - t1), v2 = pts[i][1];
        v = pts[i][2] === 1 || v <= 0 || v2 <= 0 ? v + (v2 - v) * x : v * Math.pow(v2 / v, x);
      }
      if (swell > 0) {
        p.value = 0; p.setValueAtTime(0, from); p.linearRampToValueAtTime(v, from + swell);
        while (i < pts.length && pts[i][0] <= from + swell) i++;
      } else { p.value = v; p.setValueAtTime(v, from); }
    }
    for (; i < pts.length; i++) {
      const [t, v, k] = pts[i];
      if (k === 0) p.setValueAtTime(v, t); else if (k === 1) p.linearRampToValueAtTime(v, t); else p.exponentialRampToValueAtTime(Math.max(v, 1e-5), t); // (a curve cannot end at nothing)
    }
  }
  /**
   * One note. What comes back can take it away again (`kill`: at once if it has not begun, in a few thousandths of
   * a second if it sounds) and, for a note that is held, let it go (`release`). With `from` later than its start
   * the note is made in the middle: what is left of it, from then (nothing, if it would be over).
   */
  function sound(v: Voice, to: AudioNode, f: number, t: number, hold: number, vel: number, side: number | null, slide: number, held = false, from = 0) {
    const a = Math.max(0.001, v.a), srcs: AudioScheduledSourceNode[] = [], mid = from > t, t0 = mid ? from : t;
    let end: number, off = t;
    const env: Pt[] = [[t, 0, 0], [t + a, vel, 1]];
    if (v.s <= 0.001) { // a struck note: it dies away in its own time, however long it is held
      end = t + Math.max(a + 0.01, v.d);
      env.push([end, 0.0001, 2]);
    } else {
      off = t + Math.max(a, hold);
      if (v.s < 0.999 && off > t + a + 0.005) env.push([Math.min(off, t + a + Math.max(0.005, v.d)), vel * v.s, 2]);
      env.push([off, vel * Math.min(1, v.s), 0]);
      end = off + Math.max(0.005, v.r);
      env.push([end, 0, 1]);
    }
    if (mid && end <= from + 0.03) return null; // (it would be over)
    const g = ctx.createGain();
    g.gain.value = 0; // (shut until the note begins: left open, the very first sample of a note can slip through at full strength, a click)
    line(g.gain, env, from, 0.012);
    const stop = end + 0.05;
    let pre: AudioNode = g;
    if (v.fType !== 'none') {
      const lp = ctx.createBiquadFilter();
      lp.type = v.fType; lp.Q.value = v.q; lp.frequency.value = v.cut;
      if (v.fEnv !== 1) {
        const settle = v.fDec > 0 ? v.fDec : Math.max(0.02, (held ? t + a + 0.6 : end) - t - v.fAtk);
        const pts: Pt[] = v.fAtk > 0 ? [[t, v.cut * 0.5, 0], [t + v.fAtk, v.cut * v.fEnv, 1]] : [[t, v.cut * v.fEnv, 0]];
        pts.push([t + v.fAtk + settle, v.cut, 2]);
        line(lp.frequency, pts, from);
      }
      lp.connect(g); pre = lp;
    }
    // (the bend, the slide and the waver all move every oscillator together)
    let bendFrom = v.pFrom, toR = v.pTo;
    if (v.pFlip > 0 && Math.random() < v.pFlip) { bendFrom = 1 / bendFrom; toR = 1 / toR; }
    const bend = bendFrom !== 1 || toR !== 1;
    const lfo = v.vib > 0 || v.trem > 0 ? ctx.createOscillator() : null, vibBy = v.vib > 0 ? ctx.createGain() : null;
    let ender: AudioScheduledSourceNode | null = null; // (one of the note's sources: when it has finished, so has the note)
    if (lfo) { lfo.frequency.value = v.lfoRate; lfo.start(t0); lfo.stop(stop); srcs.push(lfo); }
    if (lfo && vibBy) {
      const cents = 1200 * Math.log2(1 + v.vib);
      if (v.lfoDelay > 0) line(vibBy.gain, [[t, 0, 0], [t + v.lfoDelay, 0, 0], [t + v.lfoDelay + 0.35, cents, 1]], from); else vibBy.gain.value = cents;
      lfo.connect(vibBy);
    }
    for (const o of v.oscs) {
      if (o.level <= 0) continue;
      const fo = f * Math.pow(2, o.semi / 12);
      let dest: AudioNode = pre;
      if (o.level !== 1) { const lv = ctx.createGain(); lv.gain.value = o.level; lv.connect(pre); dest = lv; }
      const pitch: Pt[] = [];
      if (bend) pitch.push([t, fo * bendFrom, 0], [t + Math.max(0.005, v.pTime), fo * toR, 2]);
      if (slide) pitch.push([t + (off - t) * 0.45, fo * toR, 0], [off + (end - off) * 0.55, fo * toR * Math.pow(2, slide / 12), 2]);
      for (const cents of v.spread > 0 ? [o.cents - v.spread, o.cents + v.spread - 1] : [o.cents]) {
        const n = ctx.createOscillator();
        n.type = o.wave; n.frequency.value = fo; n.detune.value = cents;
        if (pitch.length) line(n.frequency, pitch, from);
        if (vibBy) vibBy.connect(n.detune);
        n.connect(dest); n.start(t0); n.stop(stop); ender = n; srcs.push(n);
      }
    }
    if (v.noise > 0) {
      const s = ctx.createBufferSource(), lv = ctx.createGain();
      s.buffer = noise; s.loop = true; lv.gain.value = v.noise;
      if (v.nType !== 'none') {
        const nf = ctx.createBiquadFilter();
        nf.type = v.nType; nf.frequency.value = clamp(v.nTrack ? f * v.nFreq : v.nFreq, 20, 18000); nf.Q.value = v.nQ;
        s.connect(nf); nf.connect(lv);
      } else s.connect(lv);
      lv.connect(g); s.start(t0, Math.random() * 3); s.stop(stop); ender = s; srcs.push(s);
    }
    let last: AudioNode = g;
    if (lfo && v.trem > 0) {
      const am = ctx.createGain(), by = ctx.createGain();
      am.gain.value = 1 - v.trem; by.gain.value = v.trem; lfo.connect(by); by.connect(am.gain);
      last.connect(am); last = am;
    }
    if (side !== null) { const p = ctx.createStereoPanner(); p.pan.value = clamp(side, -1, 1); last.connect(p); last = p; }
    if (!ender) return null; // (a voice with nothing in it)
    last.connect(to);
    // A finished note is taken out of the chain at once. Left to the browser, what is left of it (its filter, its
    // envelope) stays wired in, and goes on costing the sound thread a little, until the browser next tidies up its
    // memory: seldom, for a page in the background, so that there they pile up until the sound breaks up.
    const done = last;
    ender.onended = () => done.disconnect();
    const hush = (at: number) => { if (g.gain.cancelAndHoldAtTime) g.gain.cancelAndHoldAtTime(at); else g.gain.cancelScheduledValues(at); };
    return {
      end,
      kill(now: number) {
        if (now < t0) { done.disconnect(); for (const n of srcs) n.stop(); return; }
        hush(now); g.gain.setTargetAtTime(0, now, 0.004);
        for (const n of srcs) n.stop(now + 0.04);
      },
      // (a struck note dies away by itself: there is nothing to let go)
      release: !held || v.s <= 0.001 ? null : (now: number) => {
        // let go: not before the note has come in, then away over its release
        const at = Math.max(now, t + a), r = Math.max(0.005, v.r);
        hush(at); g.gain.setTargetAtTime(0, at, r / 4);
        for (const n of srcs) n.stop(at + r * 1.5 + 0.05);
      },
    };
  }

  // ---- a track's rule, for one step
  // Every note a rule makes is kept as a record of how it was arrived at (which hit of the rhythm, which note of the
  // chord, what the dice said), not of what came out. So when the sound, the rule or the chord is changed while
  // the note sounds, the same note can be made again from what they say now, there and then (see refresh).
  interface Rec {
    tr: Track; mark: number; sec: number; step: number; // the track, and the step that made it: its time, its chord's turn, its number
    hit: number; loud: boolean; len: number | null; pick: (c: Chord, r: Rule) => number; // which hit, an 'x' or an 'o', a written length, and the way to its note
    k: number; b: number; again: boolean; // which of the notes stacked, which of a burst, the second note after the first
    lag: number; pan: number; slideAt: number; jit: number; // what the dice said
    note: ReturnType<typeof sound>; end: number;
  }
  let recs: Rec[] = [];
  const plays = (tr: Track, sec: number, arr = tr.arr) => at([...arr], sec % Math.max(1, song.sections), '.') === 'x';
  /** the note of a record, made (or made again, from `from` on) out of what the rule, the sound and the chord say now */
  function make(rec: Rec, from: number) {
    const tr = rec.tr, r = tr.rule, strip = strips.get(tr), ch = song.chords[rec.sec % Math.max(1, song.chords.length)];
    rec.note = null; rec.end = 0;
    if (!strip || !ch) return;
    const held = rec.len ?? at(r.len, rec.hit, 1), steps = held > 0 ? held : song.steps - rec.step, hold = steps * song.step * r.gate;
    const fade = r.fadeSteps > 0 ? Math.min(1, r.fadeFrom + rec.step / r.fadeSteps) : 1, vel = r.vel * (rec.loud ? r.hi : r.lo) * fade;
    const when = rec.mark + (r.loose > 0 ? rec.lag * r.loose * song.step : 0) + (r.swing > 0 && rec.step % 2 ? r.swing * song.step : 0);
    const side = r.pan === 'alt' ? (rec.hit % 2 ? r.width : -r.width) : r.pan === 'random' ? rec.pan * r.width : r.pan === 'wave' ? Math.sin(rec.step * r.panRate) * r.width : null;
    const slide = r.slide.length ? r.slide[Math.min(r.slide.length - 1, Math.floor(rec.slideAt * r.slide.length))] : 0;
    const base = hz(rec.pick(ch, r) + r.shift + at(r.offs, rec.hit, 0) + (r.stack.length ? at(r.stack, rec.k, 0) : 0));
    rec.note = rec.again
      ? sound(tr.voice, strip.input, base * Math.pow(2, r.againShift / 12), when + r.againAfter * song.step, hold, vel * r.againLevel, side === null ? null : -side, slide, false, from)
      : sound(tr.voice, strip.input, base * (r.burstJitter ? Math.pow(2, (rec.jit * r.burstJitter) / 12) : 1), when + rec.b * r.burstGap, hold, vel, side, slide, false, from);
    rec.end = rec.note ? rec.note.end : 0;
  }
  /** what a track's rule plays on one step (`from`: only what of it would still be sounding then) */
  function playTrack(tr: Track, sec: number, step: number, t: number, from = 0) {
    const r = tr.rule, n = Math.max(1, song.chords.length), idx = sec % n, ch = song.chords[idx];
    if (!ch || !strips.get(tr)) return;
    const play = (pick: Rec['pick'], hit: number, loud: boolean, len: number | null) => {
      const lag = Math.random(), pan = Math.random() * 2 - 1, slideAt = Math.random();
      const count = Math.max(1, Math.round(r.burst[0] + Math.random() * (r.burst[1] - r.burst[0])));
      const add = (k: number, b: number, again: boolean) => {
        const rec: Rec = { tr, mark: t, sec, step, hit, loud, len, pick, k, b, again, lag, pan, slideAt, jit: Math.random() * 2 - 1, note: null, end: 0 };
        make(rec, from);
        if (live && rec.note) recs.push(rec);
      };
      for (let k = 0; k < Math.max(1, r.stack.length); k++) {
        for (let b = 0; b < count; b++) add(k, b, false);
        if (r.again > 0 && Math.random() < r.again) add(k, 0, true);
      }
    };
    if (r.mode === 'tune') {
      for (const nt of at(r.tunes, idx, [] as Note[])) if (nt[0] === step && Math.random() < r.chance) { const p = nt[1]; play((c) => (p < 24 ? at(c.tones, p, 60) : p), 0, true, nt[2]); }
      return;
    }
    const L = Math.max(1, r.pat.length), c = r.pat[step % L];
    if (c !== 'x' && c !== 'o') return;
    if (Math.random() >= (c === 'x' ? r.chance : r.chanceLo)) return;
    // (which hit of the chord this is, counting only the steps the rhythm sounds)
    let inCycle = 0, perCycle = 0;
    for (let i = 0; i < L; i++) if (r.pat[i] === 'x' || r.pat[i] === 'o') { perCycle++; if (i < step % L) inCycle++; }
    const cycle = Math.floor(step / L), hit = inCycle + perCycle * cycle, loud = c === 'x';
    const lo = clamp(Math.round(r.from), 0, ch.tones.length - 1), hi = clamp(Math.round(r.to), lo, ch.tones.length - 1);
    switch (r.mode) {
      case 'chord':
        if (r.seq.length) for (const i of r.seq) play((k) => at(k.pad, i, 60), hit, loud, null);
        else ch.pad.forEach((_, j) => play((k) => at(k.pad, j, 60), hit, loud, null));
        break;
      case 'bass': play((k) => k.bass, hit, loud, null); break;
      case 'seq': play((k, q) => at(k.tones, at(q.seq, hit, 0) + q.climb * (cycle + sec), 60), hit, loud, null); break;
      case 'random': { const i = lo + any(hi - lo + 1); play((k) => at(k.tones, i, 60), hit, loud, null); break; }
      case 'walk': {
        let w = walks.get(tr) ?? 2;
        if (hit === 0 && r.home.length) w = Math.round(r.home[0] + Math.random() * ((r.home[1] ?? r.home[0]) - r.home[0]));
        else w += at(r.walk, any(Math.max(1, r.walk.length)), 0);
        w = clamp(w, lo, hi); walks.set(tr, w);
        const i = w;
        play((k) => at(k.tones, i, 60), hit, loud, null); break;
      }
      case 'note': play((_, q) => q.note, hit, loud, null); break;
      case 'free': { const x = Math.random(); play((_, q) => q.from + x * (q.to - q.from), hit, loud, null); break; }
    }
  }

  let section = 0, step = 0, nextT = 0, late = 0, behind = 0;
  const scratch = new Float32Array(512);
  const marks: { t: number; section: number; step: number }[] = []; // (studio: what was scheduled for when, to show where the music is)
  let paused = false, pausedAt = 0, reach = 0.6;
  function playStep(t: number) {
    if (live) {
      marks.push({ t, section, step }); if (marks.length > 600) marks.splice(0, 200);
      if (recs.length > 300) { const now = ctx.currentTime; recs = recs.filter((r) => r.end > now); }
    }
    for (const tr of song.tracks) if (plays(tr, section)) playTrack(tr, section, step, t);
    if (++step >= song.steps) { step = 0; section++; }
  }
  /** (studio) the steps from this time on are taken back, with their notes: the music is to carry on from the first of them */
  function takeBack(after: number, now: number) {
    const i = marks.findIndex((m) => m.t > after);
    if (i < 0) return;
    const cut = marks[i];
    for (const r of recs) if (r.mark >= cut.t) r.note?.kill(now);
    recs = recs.filter((r) => r.mark < cut.t);
    section = cut.section; step = cut.step; nextT = cut.t;
    marks.length = i;
  }

  // ---- (studio) a change is heard at once
  // What a knob of the mixer does is heard as it turns. A note, though, is made all at once when its step comes: so
  // a change to a track's sound or rule, or to the chords, would be heard only in the notes made after it (and a held
  // chord can last many seconds). Here every change is looked for, and then: the notes of the track that sound are
  // made again in the middle, as they are now (the same notes: the dice are not thrown again); the steps already
  // scheduled are scheduled again; and where the rule is another kind of rule now, or the track was only just
  // switched into this part, its part of this chord is played again as far as it would still be sounding.
  const seen = new Map<Track, { voice: string; rule: string; shape: string; arr: string }>();
  let seenSong = '', seenChords = '', flushed = -1, timer: ReturnType<typeof setTimeout> | null = null;
  const todo = { resound: new Set<Track>(), restart: new Set<Track>(), arr: new Map<Track, string>(), all: false, retime: false };
  const shapeOf = (r: Rule) => JSON.stringify([r.mode, r.pat, r.seq, r.stack.length, r.tunes, r.burst, r.len, r.from, r.to, r.walk, r.home, r.climb]);
  const forget = () => { todo.resound.clear(); todo.restart.clear(); todo.arr.clear(); todo.all = todo.retime = false; };
  function watch(now: number) {
    const songSig = [song.step, song.steps, song.sections].join(), chordSig = JSON.stringify(song.chords), first = !seenSong;
    if (!first && songSig !== seenSong) todo.retime = true;
    if (!first && chordSig !== seenChords) todo.all = true;
    seenSong = songSig; seenChords = chordSig;
    for (const tr of song.tracks) {
      const is = { voice: JSON.stringify(tr.voice), rule: JSON.stringify(tr.rule), shape: shapeOf(tr.rule), arr: tr.arr }, was = seen.get(tr);
      if (!was) { if (!first) todo.restart.add(tr); }
      else {
        if (is.shape !== was.shape) todo.restart.add(tr); else if (is.voice !== was.voice || is.rule !== was.rule) todo.resound.add(tr);
        if (is.arr !== was.arr && !todo.arr.has(tr)) todo.arr.set(tr, was.arr);
      }
      seen.set(tr, is);
    }
    for (const tr of [...seen.keys()]) if (!song.tracks.includes(tr)) { // (a track that is gone: its notes with it)
      seen.delete(tr);
      for (const r of recs) if (r.tr === tr) r.note?.kill(now);
      recs = recs.filter((r) => r.tr !== tr);
    }
    if (!todo.all && !todo.retime && !todo.resound.size && !todo.restart.size && !todo.arr.size) return;
    if (!on) { forget(); return; } // (nothing is playing: the next notes will be made from what is there then)
    // (while a knob is being turned this comes many times a second: the notes are made again a dozen times a second at most)
    const wait = flushed + 0.085 - now;
    if (wait <= 0) refresh(); else if (!timer) timer = setTimeout(() => { timer = null; refresh(); }, wait * 1000);
  }
  function refresh() {
    const now = ctx.currentTime, soon = now + 0.02;
    flushed = now;
    if (!on) { forget(); return; }
    const all = todo.all || todo.retime, changed = (tr: Track) => all || todo.resound.has(tr) || todo.restart.has(tr);
    const i = marks.findIndex((m) => m.t > soon), ahead = i < 0 ? [] : marks.slice(i), here = marks[(i < 0 ? marks.length : i) - 1];
    if (todo.retime) takeBack(soon, now);
    const keep: Rec[] = [];
    for (const rec of recs) {
      if (rec.end <= now) continue;
      const tr = rec.tr, arr = todo.arr.has(tr);
      if (!changed(tr) && !arr) { keep.push(rec); continue; }
      // (what has not begun is scheduled again below; what sounds in a part the track is no longer in, or by a rule that is another now, goes)
      if (rec.mark > soon || todo.restart.has(tr) || !plays(tr, rec.sec)) { rec.note?.kill(now); continue; }
      if (changed(tr)) { rec.note?.kill(now); make(rec, now); }
      if (rec.note) keep.push(rec);
    }
    recs = keep;
    if (here) for (const tr of song.tracks) {
      const was = todo.arr.get(tr);
      if (!plays(tr, here.section) || !(todo.restart.has(tr) || (was !== undefined && !plays(tr, here.section, was)))) continue;
      for (const m of marks) if (m.section === here.section && m.t <= soon) playTrack(tr, m.section, m.step, m.t, now);
    }
    if (todo.retime) { while (nextT < now + reach) { playStep(nextT); nextT += song.step; } }
    else for (const m of ahead) for (const tr of song.tracks) if ((changed(tr) || todo.arr.has(tr)) && plays(tr, m.section)) playTrack(tr, m.section, m.step, m.t);
    forget();
  }
  apply();
  return {
    apply,
    /**
     * Call often: fades the music in or out, and schedules the notes of the time just ahead (`ahead` seconds: a
     * page that may be left in the background, where it gets to run only now and then, asks for more).
     */
    frame(now: number, want: boolean, ahead = 0.6) {
      reach = ahead;
      if (!want) paused = false;
      if (want !== on) {
        on = want;
        master.gain.cancelScheduledValues(now);
        if (want && paused) {
          // it was only held: everything is moved on by the time it was held, and the notes that were sounding are
          // made again from where they had got to
          const d = now - pausedAt;
          wake(); master.gain.setTargetAtTime(VOL * song.gain, now, 0.02);
          for (const m of marks) m.t += d;
          nextT += d;
          for (const r of recs) { r.mark += d; make(r, now); }
          recs = recs.filter((r) => r.note);
        }
        else {
          master.gain.setTargetAtTime(want ? VOL * song.gain : 0, now, want ? 1 : 0.4);
          if (want) { wake(); if (step) { step = 0; section++; } nextT = now + 0.1; } // (it comes back in at the start of a chord)
          else restAt = Math.min(restAt, now + 3);
        }
        paused = false;
      }
      if (!on) { if (wired && now > restAt) { comp.disconnect(); wired = false; } return; }
      if (nextT < now) { late++; behind = Math.max(behind, now - nextT); } // (the page did not get to run in time: a gap was heard)
      if (nextT < now - 0.3) { if (step) { step = 0; section++; } nextT = now + 0.1; } // the page was asleep for a while
      while (nextT < now + ahead) { playStep(nextT); nextT += song.step; }
    },
    /**
     * (studio) Takes back the notes scheduled for later than `keep` seconds from now, and carries on from there. A
     * page in the background schedules far ahead, to play on unbroken; back in front, a change is to be heard at once.
     */
    trim(now: number, keep = 0.3) { if (on) takeBack(now + keep, now); },
    /**
     * (studio) Held where it is: what sounds is hushed, what was to come is taken back, and frame(…, true) carries
     * on from that very moment: the next step comes when it was due, and a note that was sounding sounds on from
     * where it had got to (and not, as after a stop, from the next chord).
     */
    pause(now: number) {
      if (!on) return;
      takeBack(now, now);
      recs = recs.filter((r) => r.end > now);
      for (const r of recs) r.note?.kill(now);
      on = false; paused = true; pausedAt = now;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0, now, 0.015);
      restAt = Math.min(restAt, now + 3);
    },
    /** Another piece is to play: this one goes on while it dies away (over about three times `fade` seconds), and is then put away. */
    end(now: number, fade = 0.25) {
      if (on) while (nextT < now + fade * 5) { playStep(nextT); nextT += song.step; }
      on = false;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0, now, fade);
      master.gain.setTargetAtTime(0, now + fade * 3, 0.04); // (the last twentieth of it goes quickly, and then it is taken away)
      setTimeout(() => { for (const s of strips.values()) s.stop(); comp.disconnect(); wired = false; }, (fade * 3 + 0.3) * 1000);
    },
    /** For checking it by machine: everything from the first note to `seconds`, at full volume. */
    scheduleAll(seconds: number) {
      wake();
      master.gain.value = VOL * song.gain;
      for (let t = 0; t < seconds; t += song.step) playStep(t);
    },
    /** where the music has got to (studio only): the part of the round, the chord, and the step in it; null before the first note */
    /** for checking it by machine: how often the notes were not scheduled in time, and by how much at worst */
    health: () => ({ late, behind, ahead: nextT - ctx.currentTime }),
    where(lag = 0) {
      const now = ctx.currentTime - lag;
      let m = null;
      for (const k of marks) { if (k.t > now) break; m = k; }
      return m && (on || paused) ? { section: m.section, step: m.step, chord: m.section % Math.max(1, song.chords.length), part: m.section % Math.max(1, song.sections) } : null;
    },
    /** go to the start of a part of the round (the first, unless told otherwise) */
    rewind(to = 0) { section = Math.max(0, to); step = 0; marks.length = 0; nextT = Math.min(nextT, ctx.currentTime + 0.1); if (paused) { pausedAt = ctx.currentTime; recs = []; } },
    /**
     * (studio) The same at once, while it plays: what is sounding is hushed, what was scheduled is taken back, and
     * the part starts a moment later. (What rings on in the echo and the reverb is left to ring.)
     */
    jump(now: number, to: number) {
      const sounding = recs.some((r) => r.mark <= now && r.end > now);
      for (const r of recs) r.note?.kill(now);
      recs = [];
      if (paused) pausedAt = now; // (held: it will go on from here, whenever that is)
      section = Math.max(0, to); step = 0; marks.length = 0; walks.clear();
      nextT = now + (on && sounding ? 0.06 : 0.02);
    },
    /** how loud a track is just now, 0 to 1 (studio only) */
    level(tr: Track) {
      const m = strips.get(tr)?.meter;
      if (!m) return 0;
      m.getFloatTimeDomainData(scratch);
      let peak = 0;
      for (const v of scratch) peak = Math.max(peak, Math.abs(v));
      return peak;
    },
    /**
     * One note of a track, now (the studio's keyboard, which has a player to itself: this opens the way out for the
     * note and what rings on after it, and nothing else is to be waiting behind it).
     */
    audition(tr: Track, m: number) {
      const s = strips.get(tr), now = ctx.currentTime;
      if (!s) return;
      wake();
      master.gain.cancelScheduledValues(now); master.gain.setTargetAtTime(VOL * song.gain, now, 0.01);
      sound(tr.voice, s.input, hz(m), now + 0.01, 0.6, tr.rule.vel, null, 0);
      if (!on) { master.gain.setTargetAtTime(0, now + 15, 1); restAt = now + 20; }
    },
    /**
     * (the game's sound effects) A track's rule played through once, from now: one chord of it, with its sound, its
     * strip and its room. As with a key of the keyboard, the way out opens for it and closes when it has rung out
     * (call frame(now, false) now and then for that).
     */
    strike(tr: Track) {
      if (!strips.get(tr)) return;
      const now = ctx.currentTime;
      wake();
      master.gain.cancelScheduledValues(now); master.gain.setValueAtTime(VOL * song.gain, now);
      for (let k = 0; k < song.steps; k++) playTrack(tr, 0, k, now + 0.004 + k * song.step);
      const rung = song.step * song.steps + 5; // (the phrase, and its echo and room after it)
      if (!on) { master.gain.setTargetAtTime(0, now + rung, 0.3); restAt = now + rung + 2; }
    },
    /** A key goes down (the same, held): the note sounds until what this gives back is called. A struck sound dies away by itself. */
    press(tr: Track, m: number): () => void {
      const s = strips.get(tr), now = ctx.currentTime;
      if (!s) return () => {};
      wake();
      master.gain.cancelScheduledValues(now); master.gain.setTargetAtTime(VOL * song.gain, now, 0.01);
      const off = sound(tr.voice, s.input, hz(m), now + 0.005, 600, tr.rule.vel, null, 0, true);
      down++;
      let let_go = false;
      return () => {
        if (let_go) return;
        let_go = true; down--;
        const t = ctx.currentTime;
        off?.release?.(t);
        if (!on && down <= 0) { master.gain.cancelScheduledValues(t); master.gain.setTargetAtTime(0, t + 15, 1); restAt = t + 20; } // (the way out closes when the last key has rung out)
      };
    },
  };
}

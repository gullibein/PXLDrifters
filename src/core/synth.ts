// The music itself: the instruments, the pieces, and the step sequencer that plays them. Everything is made as it
// plays, with WebAudio (there are no sound files). This file knows nothing of the game, so the jukebox page
// (jukebox.html) can use it on its own; music.ts is the game's side of it.
//
// Every piece runs on the same small step sequencer. Time is cut into short steps (eighth-notes in the slow pieces,
// sixteenths in the fast ones); every few bars the chord changes, and each piece has an arrangement that says which
// chords get which of its parts. Notes are scheduled a little ahead of the clock, so the timing does not depend on
// how often the page gets to run.

const VOL = 0.4; // (kept under the sound effects)
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const any = (n: number) => Math.floor(Math.random() * n);
/** a rhythm written out: 'x' is a strong hit, 'o' a soft one, '.' none; it repeats */
const pat = (p: string, step: number) => { const c = p[step % p.length]; return c === 'x' ? 1 : c === 'o' ? 0.55 : 0; };
/** a written tune: [the step it starts on, the note (or which of the chord's notes), how many steps it is held] */
type Note = [number, number, number];

export type Group = 'space' | 'battle' | 'planet' | 'dark' | 'danger';
/** bass note, the notes held under it, and the six notes the tunes are picked from (all as MIDI note numbers) */
interface Chord { bass: number; pad: number[]; tones: number[] }
/** the room a piece is played in: its loudness, echo (in steps, and how much comes back), reverb and the filter over the chords */
interface Mix {
  gain: number; echo: number; back: number; room: number; wet: number; padCut: number; padSweep: number; wind: number;
  soft?: number; // a second, fixed filter over the chords, this many times padCut: takes the edge off them
  wobble?: number; // the chords drift in pitch like a worn tape, by up to this many hundredths of a half step
}
/** one step of a piece: which chord (and its place in the round), which parts the arrangement asks for, and when */
interface Cue { ch: Chord; idx: number; kind: string; step: number; t: number; dur: number; len: number; section: number }
interface Piece {
  name: string;
  group: Group;
  about: string;
  step: number; // seconds to a step
  steps: number; // steps to a chord
  mix: Mix;
  chords: Chord[];
  arrangement: string[];
  play(k: Kit, c: Cue): void;
}
type Kit = ReturnType<typeof makeKit>;

/** A big empty room: a few seconds of noise dying away, for the reverb. */
function room(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2);
  }
  return buf;
}

/** The instruments, and the echo and reverb they play through. */
function makeKit(ctx: BaseAudioContext, out: AudioNode, mix: Mix, stepLen: number) {
  const master = ctx.createGain();
  master.gain.value = 0;
  // (a gentle limiter, so that a thick moment never clips)
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = 0.05; comp.release.value = 0.5;
  master.connect(comp); comp.connect(out);

  const reverb = ctx.createConvolver();
  reverb.buffer = room(ctx, mix.room);
  const wet = ctx.createGain();
  wet.gain.value = mix.wet;
  reverb.connect(wet); wet.connect(master);

  // the echo: each note comes back a little later, duller every time
  const delay = ctx.createDelay(3), back = ctx.createGain(), dull = ctx.createBiquadFilter(), echo = ctx.createGain();
  delay.delayTime.value = stepLen * mix.echo; back.gain.value = mix.back; dull.type = 'lowpass'; dull.frequency.value = 1700; echo.gain.value = 0.5;
  delay.connect(dull); dull.connect(back); back.connect(delay);
  delay.connect(echo); echo.connect(master); echo.connect(reverb);

  // the chords go through one filter that opens and closes very slowly
  const padLp = ctx.createBiquadFilter(), sweep = ctx.createOscillator(), sweepBy = ctx.createGain();
  padLp.type = 'lowpass'; padLp.frequency.value = mix.padCut; padLp.Q.value = 0.7;
  sweep.frequency.value = 0.027; sweepBy.gain.value = mix.padSweep;
  sweep.connect(sweepBy); sweepBy.connect(padLp.frequency); sweep.start();
  {
    let from: AudioNode = padLp;
    if (mix.soft) {
      const lp2 = ctx.createBiquadFilter();
      lp2.type = 'lowpass'; lp2.frequency.value = mix.padCut * mix.soft; lp2.Q.value = 0.5;
      padLp.connect(lp2); from = lp2;
    }
    from.connect(master); from.connect(reverb);
  }
  // a worn tape: the pitch of the chords wanders slowly (two slow drifts that never line up) and shivers a little
  const wobble = ctx.createGain(), reels: OscillatorNode[] = [];
  if (mix.wobble) for (const [rate, share] of [[0.37, 0.5], [0.83, 0.3], [6.3, 0.2]]) {
    const o = ctx.createOscillator(), by = ctx.createGain();
    o.frequency.value = rate; by.gain.value = mix.wobble * share;
    o.connect(by); by.connect(wobble); o.start(); reels.push(o);
  }

  // and under everything, a breath of wind that is hardly there
  const noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const wind = ctx.createBufferSource(), drift = ctx.createOscillator();
  {
    const band = ctx.createBiquadFilter(), g = ctx.createGain(), driftBy = ctx.createGain();
    wind.buffer = noise; wind.loop = true;
    band.type = 'bandpass'; band.frequency.value = 520; band.Q.value = 1.4;
    drift.frequency.value = 0.041; driftBy.gain.value = 260;
    drift.connect(driftBy); driftBy.connect(band.frequency); drift.start();
    g.gain.value = mix.wind;
    wind.connect(band); band.connect(g); g.connect(reverb); wind.start();
  }

  const swell = (g: GainNode, t: number, rise: number, peak: number, hold: number, fall: number) => {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + rise);
    g.gain.setValueAtTime(peak, t + rise + Math.max(0, hold));
    g.gain.linearRampToValueAtTime(0, t + rise + Math.max(0, hold) + fall);
  };
  const strike = (g: GainNode, t: number, vel: number, decay: number, attack = 0.008) => {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  };
  const osc = (type: OscillatorType, f: number, t: number, end: number, to: AudioNode, cents = 0) => {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.value = f; o.detune.value = cents;
    o.connect(to); o.start(t); o.stop(end);
    return o;
  };
  /** a stretch of hiss, to be filtered into a drum, a breath or the sea */
  const hiss = (t: number, end: number, to: AudioNode) => {
    const s = ctx.createBufferSource();
    s.buffer = noise; s.loop = true;
    s.connect(to); s.start(t, Math.random() * 3); s.stop(end);
  };
  const filter = (type: BiquadFilterType, f: number, q = 0.7) => {
    const b = ctx.createBiquadFilter();
    b.type = type; b.frequency.value = f; b.Q.value = q;
    return b;
  };

  return {
    master, mem: { tune: 2 } as Record<string, number>,
    /** one note of a chord: two slightly out-of-tune voices that swell in and die away over the next chord */
    pad(m: number, t: number, dur: number, peak = 0.055, wave: OscillatorType | 'soft' = 'sawtooth', cents = 8, rise = Math.min(4, dur * 0.4), fall = 5) {
      const g = ctx.createGain(), end = t + dur + fall + 0.2;
      swell(g, t, rise, peak, dur - rise, fall);
      // ('soft' is a round triangle wave with only a little of the sawtooth's buzz in it)
      const voices = [osc(wave === 'soft' ? 'triangle' : wave, hz(m), t, end, g, -cents), osc(wave === 'soft' ? 'triangle' : wave, hz(m), t, end, g, cents - 1)];
      if (wave === 'soft') {
        const edge = ctx.createGain();
        edge.gain.value = 0.3; edge.connect(g);
        voices.push(osc('sawtooth', hz(m), t, end, edge, -cents), osc('sawtooth', hz(m), t, end, edge, cents - 1));
      }
      if (mix.wobble) for (const o of voices) wobble.connect(o.detune);
      g.connect(padLp);
    },
    bass(m: number, t: number, dur: number, peak = 0.06) {
      for (const [shift, type, k] of [[0, 'sine', 1], [12, 'triangle', 0.58]] as [number, OscillatorType, number][]) {
        const g = ctx.createGain();
        swell(g, t, 1.5, peak * k, dur - 3, 3);
        osc(type, hz(m + shift), t, t + Math.max(3, dur) + 1.7, g); g.connect(master);
      }
    },
    /** a short soft note, a little to one side, with the echo after it */
    pluck(m: number, t: number, vel: number, side: number, wave: OscillatorType = 'triangle', cut = 2200, decay = 1.3) {
      const g = ctx.createGain(), lp = filter('lowpass', cut), pan = ctx.createStereoPanner(), edge = ctx.createGain();
      pan.pan.value = side; edge.gain.value = 0.12;
      strike(g, t, vel, decay);
      osc(wave, hz(m), t, t + decay + 0.1, lp);
      if (wave === 'triangle') { osc('square', hz(m), t, t + decay + 0.1, edge); edge.connect(lp); }
      lp.connect(g); g.connect(pan); pan.connect(master); pan.connect(delay);
    },
    /** a far-off bell: a pure note and a fainter one above it, ringing for a long time (or, short, a mallet on wood or metal) */
    bell(m: number, t: number, vel: number, decay = 4, ratio = 2.005, upper = 0.28) {
      const g = ctx.createGain(), og = ctx.createGain();
      strike(g, t, vel, decay, decay < 2 ? 0.004 : 0.02);
      og.gain.value = upper;
      osc('sine', hz(m), t, t + decay + 0.1, g); osc('sine', hz(m) * ratio, t, t + decay + 0.1, og); og.connect(g);
      g.connect(master); g.connect(delay); g.connect(reverb);
    },
    /** a sonar ping: a pure note that starts a touch sharp and settles */
    ping(m: number, t: number, vel: number) {
      const g = ctx.createGain(), o = osc('sine', hz(m), t, t + 3.1, g);
      o.frequency.setValueAtTime(hz(m) * 1.5, t); o.frequency.exponentialRampToValueAtTime(hz(m), t + 0.07);
      strike(g, t, vel, 3, 0.005);
      g.connect(master); g.connect(delay); g.connect(reverb);
    },
    /** a long slow call that slides from one note to another, a long way off */
    glide(from: number, to: number, t: number, dur: number, peak: number) {
      const g = ctx.createGain(), o = osc('sine', hz(from), t, t + dur + 0.1, g);
      o.frequency.setValueAtTime(hz(from), t + dur * 0.25); o.frequency.exponentialRampToValueAtTime(hz(to), t + dur * 0.8);
      swell(g, t, dur * 0.35, peak, dur * 0.2, dur * 0.45);
      g.connect(reverb); g.connect(delay);
    },
    /** a singing voice with a little waver in it */
    lead(m: number, t: number, dur: number, vel: number, wave: OscillatorType = 'triangle', cut = 2400) {
      const g = ctx.createGain(), lp = filter('lowpass', cut), waver = ctx.createGain();
      const o = osc(wave, hz(m), t, t + dur + 0.7, lp);
      waver.gain.value = hz(m) * 0.006; osc('sine', 5.2, t, t + dur + 0.7, waver); waver.connect(o.frequency);
      swell(g, t, Math.min(0.09, dur * 0.3), vel, dur - 0.09, wave === 'triangle' ? 0.55 : 0.18);
      lp.connect(g); g.connect(master); g.connect(delay); g.connect(reverb);
    },
    /** a flute: a pure note with breath in it, and a waver that comes in once the note is held */
    flute(m: number, t: number, dur: number, vel: number) {
      const g = ctx.createGain(), end = t + dur + 0.5, over = ctx.createGain(), waver = ctx.createGain(), breath = ctx.createGain(), bp = filter('bandpass', hz(m) * 2, 2.5);
      const o = osc('sine', hz(m), t, end, g);
      over.gain.value = 0.16; osc('triangle', hz(m) * 2, t, end, over); over.connect(g);
      waver.gain.setValueAtTime(0, t); waver.gain.setValueAtTime(0, t + 0.25); waver.gain.linearRampToValueAtTime(hz(m) * 0.007, t + 0.6);
      osc('sine', 5, t, end, waver); waver.connect(o.frequency);
      breath.gain.value = 1.3; hiss(t, end, bp); bp.connect(breath); breath.connect(g);
      swell(g, t, 0.07, vel, dur - 0.07, 0.35);
      g.connect(master); g.connect(delay); g.connect(reverb);
    },
    /** brass: a bright note that opens up as it is hit */
    brass(m: number, t: number, dur: number, vel: number) {
      const g = ctx.createGain(), lp = filter('lowpass', 500, 1.2);
      lp.frequency.setValueAtTime(500, t); lp.frequency.linearRampToValueAtTime(2400, t + 0.05); lp.frequency.exponentialRampToValueAtTime(1000, t + dur + 0.25);
      swell(g, t, 0.025, vel, dur - 0.025, 0.25);
      osc('sawtooth', hz(m), t, t + dur + 0.3, lp, -6); osc('sawtooth', hz(m), t, t + dur + 0.3, lp, 6);
      lp.connect(g); g.connect(master); g.connect(reverb);
    },
    /** strings played with a shaking bow */
    trem(m: number, t: number, dur: number, peak: number, rate = 8) {
      const g = ctx.createGain(), am = ctx.createGain(), depth = ctx.createGain(), lp = filter('lowpass', 2000), rise = Math.min(1.2, dur * 0.3), end = t + dur + 0.7;
      am.gain.value = 0.6; depth.gain.value = 0.4; osc('sine', rate, t, end, depth); depth.connect(am.gain);
      swell(g, t, rise, peak, dur - rise, 0.6);
      osc('sawtooth', hz(m), t, end, lp, -9); osc('sawtooth', hz(m), t, end, lp, 9);
      lp.connect(g); g.connect(am); am.connect(master); am.connect(reverb);
    },
    /** a soft round bass note that is gone at once */
    thump(m: number, t: number, vel: number) {
      const g = ctx.createGain(), lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.setValueAtTime(700, t); lp.frequency.exponentialRampToValueAtTime(220, t + 0.3);
      strike(g, t, vel, 0.45);
      osc('sawtooth', hz(m), t, t + 0.5, lp); osc('sine', hz(m), t, t + 0.5, g);
      lp.connect(g); g.connect(master);
    },
    /** a hard buzzing bass note, held as long as asked */
    growl(m: number, t: number, dur: number, vel: number, cut = 800) {
      const g = ctx.createGain(), lp = filter('lowpass', cut, 3), sq = ctx.createGain(), under = ctx.createGain();
      lp.frequency.setValueAtTime(cut * 3.5, t); lp.frequency.exponentialRampToValueAtTime(cut, t + 0.1);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.008); g.gain.setValueAtTime(vel, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.05);
      sq.gain.value = 0.5;
      osc('sawtooth', hz(m), t, t + dur + 0.1, lp, -7); osc('square', hz(m), t, t + dur + 0.1, sq, 6); sq.connect(lp);
      under.gain.value = 0.4; osc('sine', hz(m), t, t + dur + 0.1, under); under.connect(g);
      lp.connect(g); g.connect(master);
    },
    /** drums: the big one, */
    kick(t: number, vel: number, low = 48) {
      const g = ctx.createGain(), o = osc('sine', low, t, t + 0.4, g);
      o.frequency.setValueAtTime(low * 3.2, t); o.frequency.exponentialRampToValueAtTime(low, t + 0.09);
      strike(g, t, vel, 0.32, 0.003);
      g.connect(master);
    },
    /** the sharp one, */
    snare(t: number, vel: number) {
      const g = ctx.createGain(), bp = filter('bandpass', 1900, 0.7), body = ctx.createGain(), far = ctx.createGain();
      strike(g, t, vel, 0.16, 0.002); hiss(t, t + 0.2, bp); bp.connect(g);
      strike(body, t, vel * 0.5, 0.09, 0.002); osc('triangle', 185, t, t + 0.12, body);
      far.gain.value = 0.35;
      g.connect(master); body.connect(master); g.connect(far); far.connect(reverb);
    },
    /** the tuned ones, */
    tom(m: number, t: number, vel: number) {
      const g = ctx.createGain(), o = osc('sine', hz(m), t, t + 0.45, g);
      o.frequency.setValueAtTime(hz(m) * 1.6, t); o.frequency.exponentialRampToValueAtTime(hz(m), t + 0.05);
      strike(g, t, vel, 0.36, 0.003);
      g.connect(master); g.connect(reverb);
    },
    /** and the lightest tap, to keep time (a longer, duller one is a shaker) */
    tick(t: number, vel: number, decay = 0.07, cut = 6500) {
      const hp = filter('highpass', cut), g = ctx.createGain();
      strike(g, t, vel, decay, 0.002);
      hiss(t, t + decay + 0.03, hp); hp.connect(g); g.connect(master); g.connect(reverb);
    },
    /** a rush of air that swells and dies: high, it is a shimmer; lower, the sea */
    shimmer(t: number, dur: number, peak: number, freq = 5200) {
      const bp = filter('bandpass', freq, 0.9), g = ctx.createGain();
      swell(g, t, dur * 0.5, peak, 0, dur * 0.5);
      hiss(t, t + dur + 0.1, bp); bp.connect(g); g.connect(reverb);
    },
    /** something very big moving a long way down */
    rumble(t: number, dur: number, peak: number) {
      const lp = filter('lowpass', 120), g = ctx.createGain();
      swell(g, t, dur * 0.4, peak, 0, dur * 0.6);
      hiss(t, t + dur + 0.1, lp); lp.connect(g); g.connect(master);
    },
    /** a small creature calling: a few quick notes that bend */
    chirp(t: number, vel: number, side: number) {
      const pan = ctx.createStereoPanner(), base = 2200 + Math.random() * 1600;
      pan.pan.value = side;
      for (let i = 0, n = 2 + any(3); i < n; i++) {
        const tt = t + i * 0.09, f = base * (0.85 + Math.random() * 0.3), g = ctx.createGain(), o = osc('sine', f, tt, tt + 0.1, g);
        o.frequency.setValueAtTime(f, tt); o.frequency.exponentialRampToValueAtTime(f * (any(2) ? 1.35 : 0.75), tt + 0.07);
        strike(g, tt, vel, 0.08, 0.005);
        g.connect(pan);
      }
      pan.connect(master); pan.connect(reverb); pan.connect(delay);
    },
    /** a drop of water falling into a pool */
    drip(t: number, vel: number, side: number) {
      const pan = ctx.createStereoPanner(), g = ctx.createGain(), f = 700 + Math.random() * 800, o = osc('sine', f, t, t + 0.2, g);
      pan.pan.value = side;
      o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.8, t + 0.04);
      strike(g, t, vel, 0.15, 0.003);
      g.connect(pan); pan.connect(master); pan.connect(reverb); pan.connect(delay);
    },
    /** stop everything that runs on its own (the piece has been put away) */
    stop() {
      for (const n of [sweep, drift, wind, ...reels]) { try { n.stop(); } catch { /* already stopped */ } }
      comp.disconnect();
    },
  };
}

// ---------------------------------------------------------------- the pieces
// written tunes (see Note); the numbers are MIDI notes
const DOGFIGHT_TUNE: Note[][] = [
  [[0, 69, 6], [6, 72, 2], [8, 76, 6], [14, 74, 2], [16, 72, 4], [20, 71, 4], [24, 69, 8]],
  [[0, 77, 6], [6, 76, 2], [8, 72, 6], [14, 69, 2], [16, 72, 8], [24, 74, 4], [28, 76, 4]],
  [[0, 79, 6], [6, 76, 2], [8, 72, 8], [16, 76, 4], [20, 79, 4], [24, 84, 8]],
  [[0, 83, 6], [6, 81, 2], [8, 79, 6], [14, 74, 2], [16, 79, 8], [24, 74, 8]],
  [[0, 76, 4], [4, 81, 4], [8, 84, 6], [14, 83, 2], [16, 81, 8], [24, 76, 8]],
  [[0, 77, 4], [4, 81, 4], [8, 84, 6], [14, 81, 2], [16, 77, 8], [24, 72, 8]],
  [[0, 74, 4], [4, 79, 4], [8, 83, 6], [14, 79, 2], [16, 86, 8], [24, 83, 8]],
  [[0, 76, 6], [6, 80, 2], [8, 83, 8], [16, 80, 4], [20, 76, 4], [24, 71, 8]],
];
const MEADOW_TUNE: Note[][] = [
  [[0, 74, 5], [6, 71, 3], [9, 74, 3], [12, 79, 9]],
  [[0, 76, 5], [6, 74, 3], [9, 71, 3], [12, 67, 9]],
  [[0, 72, 5], [6, 74, 3], [9, 76, 3], [12, 79, 6], [18, 76, 5]],
  [[0, 78, 5], [6, 76, 3], [9, 74, 3], [12, 69, 10]],
  [[0, 71, 3], [3, 74, 3], [6, 79, 5], [12, 83, 5], [18, 81, 5]],
  [[0, 78, 6], [6, 74, 6], [12, 71, 10]],
  [[0, 76, 5], [6, 79, 3], [9, 76, 3], [12, 72, 5], [18, 74, 5]],
  [[0, 74, 11], [12, 69, 10]],
];
const FIRST_LIGHT_TUNE: Note[][] = [
  [[0, 76, 3], [3, 79, 1], [4, 84, 8], [12, 79, 4]],
  [[0, 83, 3], [3, 79, 1], [4, 74, 8], [12, 79, 4]],
  [[0, 72, 3], [3, 76, 1], [4, 81, 8], [12, 84, 4]],
  [[0, 81, 6], [6, 79, 2], [8, 77, 4], [12, 72, 4]],
  [[0, 79, 3], [3, 76, 1], [4, 72, 8], [12, 76, 4]],
  [[0, 77, 3], [3, 81, 1], [4, 84, 6], [10, 81, 2], [12, 77, 4]],
  [[0, 77, 6], [6, 76, 2], [8, 74, 4], [12, 69, 4]],
  [[0, 74, 8], [8, 79, 4], [12, 83, 4]],
];

export const PIECES: Piece[] = [
  // ------------------------------------------------------------ space, orbit, stations
  {
    // slow chords in D minor under a soft sequencer line and a few far-off bells
    name: 'DRIFT', group: 'space', about: 'Calm and wide: slow chords, a soft sequencer line, far-off bells.',
    step: 0.4, steps: 32,
    mix: { gain: 1.1, echo: 1.5, back: 0.45, room: 3.8, wet: 0.5, padCut: 750, padSweep: 260, wind: 0.02, soft: 1.7, wobble: 10 },
    chords: [
      { bass: 38, pad: [50, 57, 60, 64, 65], tones: [62, 65, 69, 72, 76, 77] }, // D minor 9
      { bass: 34, pad: [46, 53, 57, 62], tones: [58, 62, 65, 69, 72, 74] }, // B flat major 7
      { bass: 41, pad: [53, 57, 60, 64, 67], tones: [60, 65, 67, 69, 72, 76] }, // F major 9
      { bass: 36, pad: [48, 55, 60, 62, 64], tones: [60, 62, 64, 67, 72, 74] }, // C with an added 2nd
      { bass: 43, pad: [55, 58, 60, 62, 65], tones: [62, 65, 67, 70, 72, 74] }, // G minor 11
      { bass: 33, pad: [57, 60, 64, 67], tones: [60, 64, 67, 69, 72, 76] }, // A minor 7
      { bass: 34, pad: [58, 60, 62, 65, 69], tones: [62, 65, 69, 70, 72, 77] }, // B flat major 9
      { bass: 33, pad: [57, 62, 64, 69], tones: [57, 62, 64, 69, 74, 76] }, // A suspended
    ],
    // p = the sequencer line, s = scattered notes, l = bells
    arrangement: ['', 's', 's', 'p', 'p', 'pl', 'sl', 'l', 'p', 'p', 'pl', 's', 'l', 'sl', 'p', ''],
    play(k, { ch, kind, step, t, dur }) {
      if (step === 0) { for (const m of ch.pad) k.pad(m, t, dur, 0.031, 'soft'); k.bass(ch.bass, t, dur); }
      if (kind.includes('p')) {
        // the line goes up the chord two steps forward, one back; it comes in quietly, and leans a little on each beat
        const fade = Math.min(1, 0.35 + step / 10);
        k.pluck(ch.tones[[0, 2, 1, 3, 2, 4, 3, 5][step % 8]], t, 0.085 * fade * (step % 4 === 0 ? 1.2 : 0.8), step % 2 ? 0.35 : -0.35);
      } else if (kind.includes('s') && Math.random() < (step % 2 ? 0.07 : 0.4)) k.pluck(ch.tones[any(6)], t, 0.085, Math.random() * 1.2 - 0.6);
      if (kind.includes('l')) {
        // a slow tune of bells that wanders up and down the chord a step or two at a time
        if ((step === 4 || step === 12 || step === 20) && Math.random() < 0.8) {
          k.mem.tune = Math.max(0, Math.min(5, k.mem.tune + [-2, -1, 1, 1, 2][any(5)]));
          k.bell(ch.tones[k.mem.tune] + 12, t, 0.075);
        }
      } else if (step === 16 && Math.random() < 0.35) k.bell(ch.tones[any(6)] + 12, t, 0.05);
    },
  },
  {
    // dark and very slow: long hollow chords in E minor, sonar pings, something calling a long way off
    name: 'DEEP FIELD', group: 'space', about: 'Dark and very slow: hollow chords, sonar pings, something calling a long way off.',
    step: 0.5, steps: 48,
    mix: { gain: 1, echo: 2, back: 0.6, room: 6, wet: 0.65, padCut: 1100, padSweep: 380, wind: 0.045, soft: 1.7 },
    chords: [
      { bass: 40, pad: [52, 59, 66, 67], tones: [64, 66, 67, 71, 74, 76] }, // E minor with a 9th
      { bass: 36, pad: [48, 55, 59, 66], tones: [60, 64, 66, 67, 71, 76] }, // C major 7 with a sharp 11th
      { bass: 33, pad: [45, 57, 60, 64, 71], tones: [60, 64, 67, 69, 71, 76] }, // A minor 9
      { bass: 35, pad: [47, 54, 59, 64], tones: [59, 64, 66, 71, 76, 78] }, // B suspended
    ],
    // g = a far-off call, b = a few bells, h = a rush of high air (the pings are always there)
    arrangement: ['', 'h', 'g', 'b', 'gh', 'b', 'g', 'bh'],
    play(k, { ch, kind, step, t, dur, len }) {
      if (step === 0) {
        for (const m of ch.pad) k.pad(m, t, dur, 0.048, 'triangle', 5);
        k.pad(ch.pad[0] - 12, t, dur, 0.028, 'sine', 3);
        k.bass(ch.bass, t, dur, 0.03); k.bass(ch.bass + 7, t, dur, 0.012); // (a hollow fifth in the bass)
      }
      if (step === 2 || (step === 26 && Math.random() < 0.6)) k.ping(ch.tones[step === 2 ? 3 : any(6)] + 12, t, 0.07);
      if (kind.includes('g') && step === 12) { const from = ch.tones[any(3)] - 12; k.glide(from, from + [-2, 3, 5, 7][any(4)], t, 7, 0.09); }
      if (kind.includes('b') && step % 6 === 0 && step > 0 && Math.random() < 0.3) k.bell(ch.tones[any(6)], t, 0.06, 5);
      if (kind.includes('h') && step === 30) k.shimmer(t, len * 14, 0.05);
    },
  },
  {
    // brighter and on the move: a pulsing bass, a square-wave arpeggio and a tune over the top, in A minor
    name: 'STARLANES', group: 'space', about: 'On the move: a pulsing bass, a square-wave arpeggio and a tune over the top.',
    step: 0.3125, steps: 32,
    mix: { gain: 1.1, echo: 1.5, back: 0.4, room: 2.8, wet: 0.4, padCut: 900, padSweep: 300, wind: 0.012, soft: 1.7 },
    chords: [
      { bass: 45, pad: [57, 60, 64, 71], tones: [64, 69, 72, 76, 79, 81] }, // A minor 9
      { bass: 41, pad: [53, 57, 60, 64], tones: [65, 69, 72, 76, 77, 81] }, // F major 7
      { bass: 48, pad: [55, 60, 62, 64], tones: [64, 67, 72, 74, 76, 79] }, // C with an added 2nd
      { bass: 43, pad: [55, 59, 62, 64], tones: [62, 67, 71, 74, 76, 79] }, // G 6
      { bass: 38, pad: [53, 57, 60, 65], tones: [62, 65, 69, 72, 74, 77] }, // D minor 7
      { bass: 45, pad: [55, 57, 60, 64], tones: [64, 67, 69, 72, 76, 79] }, // A minor 7
      { bass: 41, pad: [53, 57, 64, 67], tones: [65, 67, 69, 72, 76, 81] }, // F major 9
      { bass: 43, pad: [55, 60, 62, 67], tones: [62, 67, 72, 74, 79, 81] }, // G suspended
    ],
    // b = the bass pulse, p = the arpeggio, t = a light tap on the off-beats, l = the tune
    arrangement: ['', 'b', 'bp', 'bpt', 'bptl', 'bptl', 'bp', 'l', 'b', 'bp', 'bptl', 'bptl', 'bpt', 'bl', 'p', ''],
    play(k, { ch, kind, step, t, dur, len }) {
      if (step === 0) { for (const m of ch.pad) k.pad(m, t, dur, 0.032, 'soft'); k.bass(ch.bass - 12, t, dur, 0.048); }
      // the bass counts three, three, two
      if (kind.includes('b') && [0, 3, 6].includes(step % 8)) k.thump(ch.bass + (step % 8 === 6 ? 12 : 0), t, step % 8 === 0 ? 0.15 : 0.1);
      if (kind.includes('p')) k.pluck(ch.tones[[0, 2, 4, 2, 5, 2, 4, 3][step % 8]], t, 0.07 * Math.min(1, 0.4 + step / 8) * (step % 2 ? 0.75 : 1), step % 2 ? 0.45 : -0.45, 'square', 1500, 0.6);
      if (kind.includes('t') && step % 2 === 1) k.tick(t, step % 4 === 3 ? 0.04 : 0.024);
      if (kind.includes('l')) {
        // a phrase of five notes to each chord, moving by step, each held until the next
        const at = [0, 6, 8, 14, 16], hold = [5, 2, 5, 2, 12], i = at.indexOf(step);
        if (i >= 0) {
          k.mem.tune = Math.max(0, Math.min(5, i === 0 ? 2 + any(3) : k.mem.tune + [-1, -1, 1, 1, -2][any(5)]));
          k.lead(ch.tones[k.mem.tune], t, hold[i] * len, 0.075);
        }
      }
    },
  },
  {
    // wide-eyed and bright: a rolling harp in six-eight time, glassy bells and soft strings, around F and C major
    name: 'NEBULA', group: 'space', about: 'Bright and full of wonder: a rolling harp in six-eight time, glass bells, soft strings.',
    step: 0.36, steps: 24,
    mix: { gain: 1.05, echo: 2, back: 0.35, room: 5, wet: 0.6, padCut: 1050, padSweep: 320, wind: 0.02, soft: 1.7 },
    chords: [
      { bass: 41, pad: [53, 57, 64, 71], tones: [53, 60, 64, 69, 71, 76] }, // F major 7 with a sharp 11th
      { bass: 40, pad: [52, 55, 59, 62], tones: [52, 59, 62, 67, 71, 74] }, // E minor 7
      { bass: 38, pad: [53, 57, 60, 64], tones: [50, 57, 60, 65, 69, 76] }, // D minor 9
      { bass: 36, pad: [52, 55, 59, 62], tones: [48, 55, 59, 64, 67, 74] }, // C major 9
      { bass: 41, pad: [57, 60, 64, 67], tones: [53, 60, 65, 69, 72, 79] }, // F major 9
      { bass: 43, pad: [55, 59, 62, 64, 69], tones: [55, 59, 62, 67, 69, 76] }, // G 6 with a 9th
      { bass: 33, pad: [55, 57, 60, 64, 71], tones: [57, 60, 64, 67, 71, 76] }, // A minor 9
      { bass: 43, pad: [55, 60, 62, 67], tones: [55, 60, 62, 67, 72, 74] }, // G suspended
    ],
    // h = the harp, l = the glass bells, a = a rush of high air as the chord comes in
    arrangement: ['a', 'h', 'h', 'hl', 'hla', 'l', 'h', 'hl', 'hla', 'l', 'h', ''],
    play(k, { ch, kind, step, t, dur, len }) {
      if (step === 0) {
        for (const m of ch.pad) k.pad(m, t, dur, 0.033, 'soft', 14); // (wide apart, like a section of strings)
        k.bass(ch.bass, t, dur, 0.062);
        if (kind.includes('a')) k.shimmer(t, len * 10, 0.044);
      }
      // the harp rolls up the chord and half-way back down, twice to the chord
      if (kind.includes('h')) k.pluck(ch.tones[[0, 1, 2, 3, 4, 5, 4, 3, 2, 3, 2, 1][step % 12]], t, 0.088 * (step % 6 === 0 ? 1.15 : 0.8), Math.sin(step * 0.52) * 0.6, 'triangle', 2600, 2.2);
      if (kind.includes('l') && [0, 9, 12, 21].includes(step) && Math.random() < 0.75) {
        k.mem.tune = Math.max(1, Math.min(5, k.mem.tune + [-2, -1, 1, 1, 2][any(5)]));
        k.bell(ch.tones[k.mem.tune] + 12, t, 0.075, 5, 3.01, 0.16);
      }
    },
  },
  // ------------------------------------------------------------ battle
  {
    // a hard driving machine: four on the floor, a bass that never lets up, brass stabs
    name: 'RED ALERT', group: 'battle', about: 'Driving and hard: a pounding beat, a bass that never lets up, brass stabs.',
    step: 0.125, steps: 32,
    mix: { gain: 0.86, echo: 3, back: 0.3, room: 1.8, wet: 0.25, padCut: 1600, padSweep: 500, wind: 0 },
    chords: [
      { bass: 40, pad: [52, 55, 59, 64], tones: [64, 67, 71, 74, 76, 79] }, // E minor
      { bass: 40, pad: [52, 57, 59, 62], tones: [62, 64, 69, 71, 76, 78] }, // E minor, opened out
      { bass: 36, pad: [48, 55, 60, 64], tones: [60, 64, 67, 72, 76, 79] }, // C
      { bass: 38, pad: [50, 57, 62, 66], tones: [62, 66, 69, 74, 78, 81] }, // D
      { bass: 40, pad: [52, 55, 59, 64], tones: [64, 67, 71, 74, 76, 79] }, // E minor
      { bass: 40, pad: [52, 55, 59, 66], tones: [64, 66, 71, 76, 78, 83] }, // E minor with a 9th
      { bass: 43, pad: [55, 59, 62, 67], tones: [62, 67, 71, 74, 79, 83] }, // G
      { bass: 35, pad: [47, 54, 59, 63], tones: [63, 66, 71, 75, 78, 83] }, // B
    ],
    // k = kick, s = snare, h = hats, b = the bass, a = arpeggio, x = brass stabs, l = the tune
    arrangement: ['b', 'kb', 'kbh', 'kbsh', 'kbsha', 'kbshax', 'kbshl', 'kbshlx', 'ba', 'kbsa', 'kbshx', 'kbshxl', 'kbshal', 'kbshalx', 'kbshx', 'kh'],
    play(k, { ch, idx, kind, step, t, dur, len }) {
      if (step === 0) for (const m of ch.pad) k.pad(m, t, dur, 0.04, 'sawtooth', 9, 0.4, 1);
      if (kind.includes('k') && pat('x...', step)) k.kick(t, 0.28);
      if (kind.includes('s')) { const v = pat('....x.......x..o', step); if (v) k.snare(t, 0.34 * v); }
      if (kind.includes('h')) k.tick(t, step % 4 === 2 ? 0.06 : 0.025);
      if (kind.includes('b')) k.growl(ch.bass + [0, 0, 12, 0, 0, 12, 0, 0, 0, 0, 12, 0, 0, 12, 7, 12][step % 16], t, len * 0.7, step % 4 === 0 ? 0.105 : 0.075);
      if (kind.includes('a')) k.pluck(ch.tones[[0, 2, 4, 2, 1, 3, 5, 3][step % 8]], t, 0.065, step % 2 ? 0.6 : -0.6, 'square', 2600, 0.25);
      if (kind.includes('x')) { const v = pat('x.....x.....x...x.....x.....o...', step); if (v) for (const m of ch.pad) k.brass(m + 12, t, len * 1.5, 0.06 * v); }
      if (kind.includes('l')) {
        const n = (idx % 2 ? [[0, 4, 4], [4, 5, 4], [8, 3, 8], [16, 2, 6], [22, 3, 2], [24, 4, 8]] : [[0, 3, 6], [6, 2, 2], [8, 4, 8], [16, 5, 6], [22, 4, 2], [24, 3, 8]]).find((n) => n[0] === step);
        if (n) k.lead(ch.tones[n[1]] + 12, t, n[2] * len * 0.9, 0.075, 'sawtooth', 2600);
      }
    },
  },
  {
    // quick and brave, like an old arcade game: a galloping bass, racing arpeggios and a hero's tune
    name: 'DOGFIGHT', group: 'battle', about: 'Fast and brave, like an old arcade game: galloping bass, racing arpeggios, a hero\'s tune.',
    step: 0.107, steps: 32,
    mix: { gain: 0.88, echo: 3, back: 0.25, room: 1.2, wet: 0.18, padCut: 2000, padSweep: 500, wind: 0 },
    chords: [
      { bass: 45, pad: [57, 60, 64], tones: [64, 69, 72, 76, 81, 84] }, // A minor
      { bass: 41, pad: [53, 57, 60], tones: [65, 69, 72, 77, 81, 84] }, // F
      { bass: 36, pad: [55, 60, 64], tones: [64, 67, 72, 76, 79, 84] }, // C
      { bass: 43, pad: [55, 59, 62], tones: [62, 67, 71, 74, 79, 83] }, // G
      { bass: 45, pad: [57, 60, 64], tones: [64, 69, 72, 76, 81, 84] }, // A minor
      { bass: 41, pad: [53, 57, 60], tones: [65, 69, 72, 77, 81, 84] }, // F
      { bass: 43, pad: [55, 59, 62], tones: [62, 67, 71, 74, 79, 83] }, // G
      { bass: 40, pad: [56, 59, 64], tones: [64, 68, 71, 76, 80, 83] }, // E
    ],
    // k = kick, s = snare, f = a snare roll into the next chord, h = hats, b = the galloping bass, a = arpeggio, l = the tune
    arrangement: ['ba', 'kba', 'kbsa', 'kbsha', 'kbsh', 'kbsha', 'kbsha', 'kbshaf', 'kbshl', 'kbshl', 'kbshal', 'kbshal', 'kbshl', 'kbshl', 'kbshal', 'kbshalf'],
    play(k, { ch, idx, kind, step, t, dur, len }) {
      if (step === 0) for (const m of ch.pad) k.pad(m, t, dur, 0.03, 'square', 6, 0.2, 0.6);
      if (kind.includes('k') && pat('x...', step)) k.kick(t, 0.32);
      if (kind.includes('s')) { const v = pat(kind.includes('f') ? '....x.......x.......x.......xoxx' : '....x.......x...', step); if (v) k.snare(t, 0.32 * v); }
      if (kind.includes('h') && step % 4 === 2) k.tick(t, 0.055);
      if (kind.includes('b')) { const v = pat('x.xo', step); if (v) k.thump(ch.bass + (step % 8 === 6 ? 12 : 0), t, 0.13 * v); }
      if (kind.includes('a')) k.pluck(ch.tones[[0, 1, 2, 3, 4, 3, 2, 1][step % 8]], t, 0.06 * (step % 4 ? 0.8 : 1.1), step % 2 ? 0.55 : -0.55, 'square', 3000, 0.18);
      if (kind.includes('l')) { const n = DOGFIGHT_TUNE[idx].find((n) => n[0] === step); if (n) k.lead(n[1], t, n[2] * len * 0.85, 0.07, 'square', 2600); }
    },
  },
  {
    // a slow heavy march: war drums, a growling bass, brass chords like a fleet coming over the horizon
    name: 'IRON TIDE', group: 'battle', about: 'A slow, heavy march: war drums, a growling bass, big brass chords.',
    step: 0.17, steps: 32,
    mix: { gain: 0.72, echo: 4, back: 0.3, room: 3.2, wet: 0.4, padCut: 800, padSweep: 300, wind: 0.01 },
    chords: [
      { bass: 38, pad: [50, 53, 57, 62], tones: [62, 65, 69, 74, 77, 81] }, // D minor
      { bass: 38, pad: [50, 55, 57, 62], tones: [62, 67, 69, 74, 76, 81] }, // D suspended
      { bass: 34, pad: [46, 53, 58, 62], tones: [58, 62, 65, 70, 74, 77] }, // B flat
      { bass: 36, pad: [48, 52, 55, 60], tones: [60, 64, 67, 72, 76, 79] }, // C
      { bass: 38, pad: [50, 53, 57, 62], tones: [62, 65, 69, 74, 77, 81] }, // D minor
      { bass: 43, pad: [50, 55, 58, 62], tones: [62, 67, 70, 74, 79, 82] }, // G minor
      { bass: 34, pad: [46, 53, 58, 62], tones: [58, 62, 65, 70, 74, 77] }, // B flat
      { bass: 33, pad: [45, 52, 57, 61], tones: [61, 64, 69, 73, 76, 81] }, // A
    ],
    // d = the war drums, s = snare, t = a light tap, g = the growling bass, r = brass chords, l = the horn tune
    arrangement: ['d', 'dg', 'dgt', 'dgr', 'dgsr', 'dgsrl', 'dgsrl', 'dgstr', 'g', 'dg', 'dgsr', 'dgsrl', 'dgsrtl', 'dgsrtl', 'dsr', 'd'],
    play(k, { ch, idx, kind, step, t, dur, len }) {
      if (step === 0) { for (const m of ch.pad) k.pad(m, t, dur, 0.05, 'sawtooth', 10, 1.2, 2); k.bass(ch.bass, t, dur, 0.025); }
      if (kind.includes('d')) {
        const lo = pat('x..x..x.o..x..xo', step), hi = pat('......o......o..', step);
        if (lo) k.tom(38, t, 0.2 * lo);
        if (hi) k.tom(45, t, 0.2 * hi);
        if (step % 8 === 0) k.kick(t, 0.32, 44);
      }
      if (kind.includes('s')) { const v = pat('....x..o....x.oo', step); if (v) k.snare(t, 0.3 * v); }
      if (kind.includes('t') && step % 2 === 0) k.tick(t, step % 4 ? 0.03 : 0.015);
      if (kind.includes('g')) { const i = [0, 8, 16].indexOf(step); if (i >= 0) k.growl(ch.bass, t, [6, 6, 13][i] * len, 0.08, 520); }
      if (kind.includes('r') && (step === 0 || step === 16)) for (const m of ch.pad) k.brass(m + 12, t, (step ? 13 : 11) * len, 0.055);
      if (kind.includes('l')) {
        const n = (idx % 2 ? [[0, 3, 8], [8, 2, 4], [12, 1, 4], [16, 0, 12]] : [[4, 0, 4], [8, 1, 4], [12, 2, 4], [16, 3, 12]]).find((n) => n[0] === step);
        if (n) k.brass(ch.tones[n[1]], t, n[2] * len * 0.9, 0.14);
      }
    },
  },
  {
    // urgent, in a limping seven: sawing strings that never stop, a rising tune, everything about to give way
    name: 'LAST STAND', group: 'battle', about: 'Urgent, in an uneven seven-beat: sawing strings, shaking violins, a tune that keeps climbing.',
    step: 0.115, steps: 28,
    mix: { gain: 1.1, echo: 3, back: 0.3, room: 1.6, wet: 0.25, padCut: 1400, padSweep: 400, wind: 0 },
    chords: [
      { bass: 36, pad: [48, 51, 55, 60], tones: [60, 63, 67, 72, 75, 79] }, // C minor
      { bass: 36, pad: [48, 53, 55, 62], tones: [60, 62, 67, 72, 74, 79] }, // C suspended
      { bass: 44, pad: [48, 51, 56, 60], tones: [60, 63, 68, 72, 75, 80] }, // A flat
      { bass: 46, pad: [50, 53, 58, 62], tones: [62, 65, 70, 74, 77, 82] }, // B flat
      { bass: 36, pad: [48, 51, 55, 60], tones: [60, 63, 67, 72, 75, 79] }, // C minor
      { bass: 41, pad: [48, 53, 56, 60], tones: [60, 65, 68, 72, 77, 80] }, // F minor
      { bass: 44, pad: [48, 51, 56, 60], tones: [60, 63, 68, 72, 75, 80] }, // A flat
      { bass: 43, pad: [47, 50, 55, 59], tones: [59, 62, 67, 71, 74, 79] }, // G
    ],
    // o = the sawing strings, k = kick, s = snare, h = hats, b = bass, t = shaking violins, l = the tune, x = brass stabs
    arrangement: ['o', 'ok', 'okh', 'okhb', 'okhbs', 'okhbst', 'okhbsl', 'okhbslx', 'ot', 'okb', 'okhbs', 'okhbsx', 'okhbstl', 'okhbstlx', 'okhbsx', 'ob'],
    play(k, { ch, idx, kind, step, t, dur, len }) {
      const s = step % 14; // (a bar of seven: two, two and three)
      if (step === 0) for (const m of ch.pad) k.pad(m, t, dur, 0.028, 'sawtooth', 9, 0.4, 0.8);
      if (kind.includes('o')) k.pluck(ch.tones[[0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 3, 2, 1, 2][s]] - 12, t, 0.1 * (s === 0 || s === 4 || s === 8 ? 1.25 : 0.8), s % 2 ? 0.5 : -0.5, 'sawtooth', 1800, 0.14);
      if (kind.includes('k')) { const v = pat('x.......x.o...', s); if (v) k.kick(t, 0.28 * v); }
      if (kind.includes('s')) { const v = pat('....x......x..', s); if (v) k.snare(t, 0.32 * v); }
      if (kind.includes('h') && s % 2 === 0) k.tick(t, s === 0 ? 0.055 : 0.03);
      if (kind.includes('b')) { const i = [0, 4, 8].indexOf(s); if (i >= 0) k.growl(ch.bass + (step === 22 ? 12 : 0), t, [3, 3, 5][i] * len, 0.085); }
      if (kind.includes('t') && step === 0) { k.trem(ch.tones[4] + 12, t, dur, 0.035, 9); k.trem(ch.tones[5] + 12, t, dur, 0.028, 9); }
      if (kind.includes('l')) {
        const i = [0, 8, 14, 22].indexOf(step);
        if (i >= 0) k.lead(ch.tones[idx % 2 ? 5 - i : 2 + i] + 12, t, [7, 5, 7, 5][i] * len, 0.075, 'sawtooth', 2400);
      }
      if (kind.includes('x') && (step === 14 || step === 22)) for (const m of ch.pad) k.brass(m + 12, t, len * 2, 0.06);
    },
  },
  // ------------------------------------------------------------ a peaceful planet
  {
    // a green world on a mild day: a thumb piano in three-time, a flute tune, small creatures calling
    name: 'MEADOW', group: 'planet', about: 'A green world on a mild day: a thumb piano in waltz time, a flute tune, small creatures calling.',
    step: 0.3, steps: 24,
    mix: { gain: 0.94, echo: 2, back: 0.35, room: 3, wet: 0.45, padCut: 1400, padSweep: 450, wind: 0.03 },
    chords: [
      { bass: 43, pad: [55, 59, 62, 69], tones: [62, 67, 69, 71, 74, 79] }, // G with a 9th
      { bass: 40, pad: [52, 59, 62, 67], tones: [64, 67, 69, 71, 74, 76] }, // E minor 7
      { bass: 36, pad: [48, 55, 62, 64], tones: [60, 64, 67, 69, 74, 76] }, // C with a 9th
      { bass: 38, pad: [50, 57, 62, 66], tones: [62, 66, 69, 71, 74, 78] }, // D
      { bass: 43, pad: [55, 59, 62, 69], tones: [62, 67, 69, 71, 74, 79] }, // G
      { bass: 35, pad: [54, 57, 59, 62], tones: [62, 66, 69, 71, 74, 78] }, // B minor 7
      { bass: 36, pad: [48, 55, 60, 64], tones: [60, 64, 67, 69, 72, 76] }, // C
      { bass: 38, pad: [50, 57, 62, 67], tones: [62, 67, 69, 74, 76, 79] }, // D suspended
    ],
    // m = the thumb piano, p = a soft low note on each bar, f = the flute, c = creatures
    arrangement: ['c', 'mc', 'mc', 'mpc', 'mpf', 'mpfc', 'mpf', 'mpfc', 'pc', 'mp', 'mpc', 'mpf', 'mpfc', 'mpf', 'mpfc', 'pc'],
    play(k, { ch, idx, kind, step, t, dur, len }) {
      if (step === 0) { for (const m of ch.pad) k.pad(m, t, dur, 0.05, 'triangle', 6); k.bass(ch.bass, t, dur, 0.05); }
      if (kind.includes('m')) k.bell(ch.tones[[0, 2, 4, 2, 3, 2, 0, 2, 5, 2, 4, 2][step % 12]], t, 0.07 * (step % 6 === 0 ? 1.2 : 0.8), 0.9, 4, 0.15);
      if (kind.includes('p') && step % 6 === 0) k.pluck(ch.bass + 12, t, 0.07, 0, 'triangle', 1200, 1.2);
      if (kind.includes('f')) { const n = MEADOW_TUNE[idx].find((n) => n[0] === step); if (n) k.flute(n[1], t, n[2] * len * 0.9, 0.06); }
      if (kind.includes('c') && Math.random() < 0.06) k.chirp(t + Math.random() * len, 0.025, Math.random() * 1.6 - 0.8);
    },
  },
  {
    // by the water: notes that lap like small waves, the wash of the sea, drops falling into pools
    name: 'TIDEPOOLS', group: 'planet', about: 'By the water: notes lapping like small waves, the wash of the sea, drops falling into pools.',
    step: 0.42, steps: 20,
    mix: { gain: 0.79, echo: 3, back: 0.55, room: 5, wet: 0.6, padCut: 1500, padSweep: 500, wind: 0.03 },
    chords: [
      { bass: 38, pad: [50, 57, 61, 66], tones: [62, 66, 68, 69, 73, 78] }, // D major 7 with a sharp 11th
      { bass: 38, pad: [52, 56, 59, 64], tones: [59, 64, 68, 71, 76, 80] }, // E over D
      { bass: 35, pad: [47, 54, 57, 61], tones: [61, 62, 66, 69, 73, 78] }, // B minor 9
      { bass: 33, pad: [52, 57, 61, 64, 68], tones: [61, 64, 69, 73, 76, 80] }, // A major 7
    ],
    // w = the lapping notes, s = the sea, d = drops, b = high bells, g = something calling under the water
    arrangement: ['s', 'ws', 'wsd', 'wdb', 'wsdb', 'sdg', 'wsd', 'wdbs'],
    play(k, { ch, kind, step, t, dur, len, section }) {
      if (step === 0) {
        for (const m of ch.pad) k.pad(m, t, dur, 0.06, 'triangle', 6);
        k.bass(ch.bass, t, dur, 0.045);
        if (kind.includes('s')) k.shimmer(t, len * 13, 0.07, 1800);
      }
      // five notes to a wave, three of them sounded; each wave starts one note further up the chord
      if (kind.includes('w') && pat('x.xx.', step)) k.pluck(ch.tones[([0, 2, 4, 3, 1][step % 5] + Math.floor(step / 5) + section) % 6], t, 0.08, Math.sin(step * 0.9) * 0.6, 'triangle', 1600, 2.5);
      if (kind.includes('d') && Math.random() < 0.12) k.drip(t + Math.random() * len, 0.035, Math.random() * 1.6 - 0.8);
      if (kind.includes('b') && (step === 7 || step === 16) && Math.random() < 0.7) k.bell(ch.tones[3 + any(3)] + 12, t, 0.05, 5);
      if (kind.includes('g') && step === 5) { const from = ch.tones[any(3)] - 12; k.glide(from, from + [-5, -3, 4][any(3)], t, 6, 0.08); }
    },
  },
  {
    // walking over warm sand: a hand drum and a shaker, a plucked riff, a wandering flute
    name: 'DUNE WALK', group: 'planet', about: 'Walking over warm sand: a hand drum and shaker, a plucked riff, a wandering flute.',
    step: 0.26, steps: 32,
    mix: { gain: 1.48, echo: 3, back: 0.35, room: 2.6, wet: 0.35, padCut: 1000, padSweep: 350, wind: 0.035 },
    chords: [
      { bass: 38, pad: [50, 57, 60, 65], tones: [62, 65, 69, 72, 74, 77] }, // D minor 7
      { bass: 43, pad: [55, 59, 62, 65], tones: [62, 65, 67, 71, 74, 77] }, // G 7
      { bass: 45, pad: [57, 60, 64, 67], tones: [60, 64, 67, 69, 72, 76] }, // A minor 7
      { bass: 38, pad: [53, 57, 60, 64], tones: [62, 64, 65, 69, 72, 76] }, // D minor 9
      { bass: 41, pad: [53, 57, 60, 64], tones: [60, 64, 65, 69, 72, 77] }, // F major 7
      { bass: 43, pad: [55, 59, 62, 67], tones: [59, 62, 67, 71, 74, 79] }, // G
      { bass: 38, pad: [50, 57, 62, 65], tones: [62, 65, 69, 74, 77, 81] }, // D minor
      { bass: 45, pad: [57, 62, 64, 69], tones: [57, 62, 64, 69, 74, 76] }, // A suspended
    ],
    // d = hand drum and shaker, u = the plucked riff, b = bass, f = the flute
    arrangement: ['d', 'du', 'dub', 'dub', 'dubf', 'dubf', 'dub', 'uf', 'd', 'dub', 'dubf', 'dubf', 'dub', 'dubf', 'ub', 'd'],
    play(k, { ch, kind, step, t, dur, len }) {
      if (step === 0) { for (const m of ch.pad) k.pad(m, t, dur, 0.035); k.bass(ch.bass, t, dur, 0.03); }
      if (kind.includes('d')) {
        const lo = pat('x..x..o.x..x.o..', step), hi = pat('....o.....o...o.', step);
        if (lo) k.tom(45, t, 0.13 * lo);
        if (hi) k.tom(57, t, 0.11 * hi);
        if (step % 2 === 0) k.tick(t, step % 4 ? 0.022 : 0.012, 0.11, 4500);
      }
      if (kind.includes('u')) { const i = [0, 3, 6, 8, 11, 14].indexOf(step % 16); if (i >= 0) k.pluck(ch.tones[[0, 2, 3, 2, 4, 1][i]], t, 0.09, i % 2 ? 0.3 : -0.3, 'triangle', 1800, 0.7); }
      if (kind.includes('b')) { const v = pat('x.....o.x.....o.', step); if (v) k.thump(ch.bass, t, 0.13 * v); }
      if (kind.includes('f')) {
        // the flute wanders up and down the chord, with a quick neighbour note before each long one
        const at = [0, 3, 4, 10, 12, 16], hold = [3, 1, 5, 2, 4, 12], i = at.indexOf(step);
        if (i >= 0) {
          k.mem.tune = Math.max(0, Math.min(5, i === 0 ? 1 + any(3) : k.mem.tune + [-1, 1, 1, -1, 2, -2][any(6)]));
          k.flute(ch.tones[k.mem.tune] + 12, t, hold[i] * len * 0.9, 0.05);
        }
      }
    },
  },
  {
    // the first morning on a new world: broken chords like a piano, a clear hopeful tune, strings joining in
    name: 'FIRST LIGHT', group: 'planet', about: 'The first morning on a new world: piano-like broken chords and a clear, hopeful tune.',
    step: 0.33, steps: 16,
    mix: { gain: 1.24, echo: 2, back: 0.3, room: 3.5, wet: 0.45, padCut: 1300, padSweep: 450, wind: 0.015 },
    chords: [
      { bass: 36, pad: [52, 55, 60, 64], tones: [60, 64, 67, 72, 76, 79] }, // C
      { bass: 35, pad: [50, 55, 59, 62], tones: [59, 62, 67, 71, 74, 79] }, // G over B
      { bass: 33, pad: [52, 57, 60, 64], tones: [60, 64, 69, 72, 76, 81] }, // A minor
      { bass: 41, pad: [53, 57, 60, 64], tones: [60, 65, 69, 72, 77, 81] }, // F major 7
      { bass: 40, pad: [55, 60, 64, 67], tones: [60, 64, 67, 72, 76, 79] }, // C over E
      { bass: 41, pad: [53, 57, 60, 67], tones: [60, 65, 67, 69, 72, 77] }, // F with a 9th
      { bass: 38, pad: [53, 57, 60, 62], tones: [62, 65, 69, 72, 74, 77] }, // D minor 7
      { bass: 43, pad: [55, 59, 62, 67], tones: [62, 67, 71, 74, 79, 83] }, // G
    ],
    // p = the broken chords, m = the tune, v = a voice singing the tune along
    arrangement: ['', 'p', 'p', 'p', 'pm', 'pm', 'pm', 'pm', 'pmv', 'pmv', 'pmv', 'pmv', 'pmv', 'pmv', 'pm', 'p'],
    play(k, { ch, idx, kind, step, t, dur, len }) {
      if (step === 0) { for (const m of ch.pad) k.pad(m, t, dur, 0.04, 'sawtooth', 13, 2, 4); k.bass(ch.bass, t, dur, 0.05); }
      if (kind.includes('p')) k.pluck(ch.tones[[0, 2, 3, 2, 4, 2, 3, 2][step % 8]] - 12, t, 0.075 * (step % 4 ? 0.8 : 1.1), step % 2 ? 0.25 : -0.25, 'triangle', 3000, 1.8);
      const n = FIRST_LIGHT_TUNE[idx].find((n) => n[0] === step);
      if (n && kind.includes('m')) { k.pluck(n[1], t, 0.1, 0.1, 'triangle', 3400, 2.6); k.bell(n[1] + 12, t, 0.018, 2.5); }
      if (n && kind.includes('v') && n[2] > 1) k.lead(n[1] - 12, t, n[2] * len * 0.9, 0.035);
    },
  },
  // ------------------------------------------------------------ dark and unknown ground
  {
    // a long way under the ground: one low note that never moves, gongs, slow low piano notes, water dripping
    name: 'THE DEEP', group: 'dark', about: 'A long way underground: a low drone that never moves, far-off gongs, slow low notes, dripping water.',
    step: 0.6, steps: 32,
    mix: { gain: 1.13, echo: 2.5, back: 0.6, room: 7, wet: 0.7, padCut: 700, padSweep: 220, wind: 0.05 },
    chords: [
      { bass: 36, pad: [36, 43, 48, 51], tones: [48, 51, 54, 55, 58, 61] }, // C minor, with the notes that do not belong
      { bass: 36, pad: [36, 44, 48, 53], tones: [48, 53, 56, 60, 61, 65] }, // F minor over C
      { bass: 35, pad: [35, 42, 47, 50], tones: [47, 50, 54, 57, 59, 62] }, // down a half step: B minor
      { bass: 36, pad: [36, 42, 48, 51], tones: [48, 51, 54, 57, 60, 63] }, // C diminished
    ],
    // d = drops, n = slow low notes, g = a gong, r = a rumble from below, w = something wailing far off
    arrangement: ['d', 'dn', 'dgr', 'dnw', 'dg', 'dnr', 'dgw', 'nr'],
    play(k, { ch, kind, step, t, dur, len }) {
      if (step === 0) { for (const m of ch.pad) k.pad(m, t, dur, 0.05, 'sawtooth', 12); k.bass(ch.bass, t, dur, 0.045); }
      if (kind.includes('d') && Math.random() < 0.08) k.drip(t + Math.random() * len, 0.055, Math.random() * 1.8 - 0.9);
      if (kind.includes('n') && [4, 14, 22].includes(step) && Math.random() < 0.7) {
        // a low note, and often the one a half step above it straight after
        const m = ch.tones[any(4)] - 12;
        k.pluck(m, t, 0.14, -0.2, 'triangle', 900, 4);
        if (Math.random() < 0.5) k.pluck(m + 1, t + len * 1.5, 0.1, 0.2, 'triangle', 900, 4);
      }
      if (kind.includes('g') && step === 8) k.bell(ch.tones[any(3)] - 12, t, 0.13, 7, 2.76, 0.5);
      if (kind.includes('r') && step === 16) k.rumble(t, len * 12, 0.9);
      if (kind.includes('w') && step === 20) { const from = ch.tones[3 + any(3)] + 12; k.glide(from, from - 1, t, 8, 0.07); }
    },
  },
  {
    // an old place that is hiding something: a broken music box, a clock, a slow heartbeat
    name: 'OLD SECRETS', group: 'dark', about: 'An old place hiding something: a broken music box, a ticking clock, a slow heartbeat.',
    step: 0.4, steps: 24,
    mix: { gain: 1.06, echo: 3, back: 0.5, room: 5.5, wet: 0.6, padCut: 900, padSweep: 300, wind: 0.03 },
    chords: [
      { bass: 45, pad: [57, 60, 64, 71], tones: [69, 72, 76, 77, 80, 81] }, // A minor, with the notes of the harmonic scale
      { bass: 45, pad: [57, 62, 65, 71], tones: [69, 71, 74, 77, 80, 81] }, // D minor 6 over A
      { bass: 41, pad: [53, 57, 60, 63], tones: [65, 69, 72, 75, 77, 81] }, // F with a note that does not belong
      { bass: 40, pad: [52, 56, 62, 65], tones: [64, 68, 71, 74, 77, 80] }, // E 7 with a flat 9th
    ],
    // c = the clock, m = the music box, h = a heartbeat, e = something sliding upwards, p = a low answer
    arrangement: ['c', 'cm', 'cmh', 'mhe', 'cmp', 'cmhp', 'mhe', 'ch'],
    play(k, { ch, kind, step, t, dur, len }) {
      if (step === 0) { for (const m of ch.pad) k.pad(m, t, dur, 0.045, 'triangle', 10); k.bass(ch.bass, t, dur, 0.035); }
      if (kind.includes('c') && step % 2 === 0) k.tick(t, 0.04, 0.03, step % 4 ? 2200 : 3200);
      if (kind.includes('m') && step % 3 === 0 && step !== 15 && Math.random() < 0.88) k.bell(ch.tones[[0, 2, 4, 3, 5, 0, 1, 4][step / 3]] + 12, t, 0.08, 1.6, 3, 0.3);
      if (kind.includes('h') && (step % 12 === 0 || step % 12 === 2)) k.kick(t, step % 12 ? 0.22 : 0.32, 42);
      if (kind.includes('e') && step === 12) { const from = ch.tones[2 + any(3)] + 12; k.glide(from, from + 6, t, 6, 0.055); }
      if (kind.includes('p') && (step === 20 || step === 21)) k.pluck(ch.bass + (step === 20 ? 13 : 12), t, 0.12, 0, 'triangle', 1000, 3);
    },
  },
  // ------------------------------------------------------------ immediate danger
  {
    // something is after you: a racing heartbeat, a low figure going round and round, strings climbing a half step at a time
    name: 'HUNTED', group: 'danger', about: 'Something is after you: a racing heartbeat, a low figure going round and round, strings climbing step by step.',
    step: 0.14, steps: 32,
    mix: { gain: 1.29, echo: 3, back: 0.35, room: 2.2, wet: 0.3, padCut: 700, padSweep: 250, wind: 0.01 },
    chords: [
      { bass: 40, pad: [52, 55, 59], tones: [52, 55, 59, 64, 67, 71] }, // E minor
      { bass: 40, pad: [52, 55, 58], tones: [52, 55, 58, 64, 67, 70] }, // E diminished
      { bass: 41, pad: [53, 56, 60], tones: [53, 56, 60, 65, 68, 72] }, // F minor
      { bass: 41, pad: [53, 56, 59], tones: [53, 56, 59, 65, 68, 71] }, // F diminished
      { bass: 42, pad: [54, 57, 61], tones: [54, 57, 61, 66, 69, 73] }, // F sharp minor
      { bass: 42, pad: [54, 57, 60], tones: [54, 57, 60, 66, 69, 72] }, // F sharp diminished
      { bass: 43, pad: [55, 58, 62], tones: [55, 58, 62, 67, 70, 74] }, // G minor
      { bass: 43, pad: [55, 58, 61], tones: [55, 58, 61, 67, 70, 73] }, // G diminished
    ],
    // h = heartbeat, o = the low figure, k = a ticking, t = shaking strings, s = snare, r = a rising wail, x = a low brass blow
    arrangement: ['h', 'ho', 'hok', 'hokt', 'hokts', 'hoktsr', 'hoktsx', 'hoktsrx', 'ht', 'hok', 'hokts', 'hoktsr', 'hoktsx', 'hoktsrx', 'hoktsrx', 'hr'],
    play(k, { ch, kind, step, t, dur, len }) {
      if (step === 0) for (const m of ch.pad) k.pad(m, t, dur, 0.04, 'sawtooth', 12, 0.8, 1.5);
      if (kind.includes('h') && (step % 8 === 0 || step % 8 === 2)) k.kick(t, step % 8 ? 0.25 : 0.36, 44);
      if (kind.includes('o')) k.pluck(ch.bass + 12 + [0, 0, 3, 0, 0, 7, 0, 6][step % 8], t, 0.12 * (step % 4 ? 0.8 : 1.15), 0, 'sawtooth', 900, 0.16);
      if (kind.includes('k')) k.tick(t, step % 4 ? 0.018 : 0.04);
      if (kind.includes('t') && step === 0) { k.trem(ch.tones[4] + 12, t, dur, 0.04, 9); k.trem(ch.tones[4] + 13, t, dur, 0.03, 9.5); }
      if (kind.includes('s')) { const v = pat('............x...............x.oo', step); if (v) k.snare(t, 0.3 * v); }
      if (kind.includes('r') && step === 0) k.glide(ch.tones[3] + 12, ch.tones[3] + 24, t, dur, 0.09);
      if (kind.includes('x') && step === 0) for (const d of [12, 18, 24]) k.brass(ch.bass + d, t, len * 3, 0.08);
    },
  },
  {
    // run: drums that will not stop, an alarm, a bass at full speed, the ground falling away under the chords
    name: 'RUN!', group: 'danger', about: 'Run: drums that will not stop, an alarm going off, a bass at full speed.',
    step: 0.115, steps: 16,
    mix: { gain: 0.83, echo: 3, back: 0.25, room: 1.4, wet: 0.2, padCut: 1200, padSweep: 300, wind: 0 },
    chords: [
      { bass: 38, pad: [50, 53, 57], tones: [62, 65, 69, 74, 77, 81] }, // D minor
      { bass: 38, pad: [50, 53, 57], tones: [62, 65, 69, 74, 77, 81] }, // D minor
      { bass: 44, pad: [51, 56, 60], tones: [63, 68, 72, 75, 80, 84] }, // A flat: as far from D as it gets
      { bass: 38, pad: [50, 53, 57], tones: [62, 65, 69, 74, 77, 81] }, // D minor
      { bass: 38, pad: [50, 53, 58], tones: [62, 65, 70, 74, 77, 82] }, // D minor with a flat 6th
      { bass: 46, pad: [50, 53, 58], tones: [62, 65, 70, 74, 77, 82] }, // B flat
      { bass: 45, pad: [49, 52, 57], tones: [61, 64, 69, 73, 76, 81] }, // A
      { bass: 45, pad: [49, 52, 55], tones: [61, 64, 67, 73, 76, 79] }, // A 7
    ],
    // d = the running drums, k = kick, s = snare, h = hats, b = bass, a = the alarm, x = brass stabs, l = a run of notes
    arrangement: ['dk', 'dkb', 'dkbh', 'dkbhs', 'dkbhsa', 'dkbhsx', 'dkbhsax', 'dkbhsl', 'db', 'dkb', 'dkbhsa', 'dkbhsx', 'dkbhsxl', 'dkbhsal', 'dkbhsax', 'dk'],
    play(k, { ch, kind, step, t, dur, len }) {
      if (step === 0) for (const m of ch.pad) k.pad(m, t, dur, 0.04, 'sawtooth', 10, 0.3, 0.6);
      if (kind.includes('d')) { const v = pat('x.xox.xox.xoxxoo', step); if (v) k.tom(v === 1 ? 41 : 48, t, v === 1 ? 0.11 : 0.08); }
      if (kind.includes('k') && step % 4 === 0) k.kick(t, 0.28);
      if (kind.includes('s') && step % 8 === 4) k.snare(t, 0.32);
      if (kind.includes('h')) k.tick(t, step % 2 ? 0.03 : 0.05);
      if (kind.includes('b') && step % 2 === 0) k.growl(ch.bass + (step % 8 === 6 ? 12 : 0), t, len * 1.4, 0.085);
      if (kind.includes('a') && step % 2 === 0) k.pluck(ch.tones[4] + (step % 4 ? 1 : 0), t, 0.07, step % 4 ? 0.6 : -0.6, 'square', 3500, 0.2);
      if (kind.includes('x') && pat('x..x..x.........', step)) for (const m of ch.pad) k.brass(m + 12, t, len, 0.065);
      if (kind.includes('l')) k.pluck(ch.tones[[0, 1, 2, 3, 4, 5, 4, 3, 2, 3, 4, 5, 4, 3, 2, 1][step]] + 12, t, 0.06, Math.sin(step * 0.8) * 0.5, 'sawtooth', 2800, 0.15);
    },
  },
];

export function makeMusic(ctx: BaseAudioContext, out: AudioNode, which = 0) {
  const piece = PIECES[which] ?? PIECES[0], k = makeKit(ctx, out, piece.mix, piece.step), n = piece.chords.length;
  let section = 0, step = 0, nextT = 0, on = false;
  function playStep(t: number) {
    piece.play(k, { ch: piece.chords[section % n], idx: section % n, kind: piece.arrangement[section % piece.arrangement.length], step, t, dur: piece.steps * piece.step, len: piece.step, section });
    if (++step >= piece.steps) { step = 0; section++; }
  }
  return {
    /**
     * Call often: fades the music in or out, and schedules the notes of the time just ahead (`ahead` seconds: a
     * page that may be left in the background, where it gets to run only now and then, asks for more).
     */
    frame(now: number, want: boolean, ahead = 0.6) {
      if (want !== on) {
        on = want;
        k.master.gain.cancelScheduledValues(now);
        k.master.gain.setTargetAtTime(want ? VOL * piece.mix.gain : 0, now, want ? 1 : 0.4);
        if (want) { if (step) { step = 0; section++; } nextT = now + 0.1; } // (it comes back in at the start of a chord)
      }
      if (!on) return;
      if (nextT < now - 0.3) { if (step) { step = 0; section++; } nextT = now + 0.1; } // the page was asleep for a while
      while (nextT < now + ahead) { playStep(nextT); nextT += piece.step; }
    },
    /** Another piece is to play: this one goes on while it dies away (over about four times `fade` seconds), and is then put away. */
    end(now: number, fade = 0.25) {
      if (on) while (nextT < now + fade * 5) { playStep(nextT); nextT += piece.step; }
      on = false;
      k.master.gain.cancelScheduledValues(now);
      k.master.gain.setTargetAtTime(0, now, fade);
      setTimeout(() => k.stop(), (fade * 6 + 1) * 1000);
    },
    /** For checking it by machine: everything from the first note to `seconds`, at full volume. */
    scheduleAll(seconds: number) {
      k.master.gain.value = VOL * piece.mix.gain;
      for (let t = 0; t < seconds; t += piece.step) playStep(t);
    },
  };
}

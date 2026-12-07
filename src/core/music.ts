// Music, made as it plays (there are no sound files). There are four pieces for the calm side of the game (the
// title, flying through space, orbiting, stations), each with its own instruments, key and pace; the player picks
// one on the title screen.
//
// Every piece runs on the same small step sequencer. Time is cut into eighth-notes; every few bars the chord
// changes, and each piece has an arrangement that says which chords get which of its parts. Notes are scheduled a
// little ahead of the clock each frame, so the timing does not depend on the frame rate.
import { audio, audioContext } from './audio';

const VOL = 0.4; // (kept under the sound effects)
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const any = (n: number) => Math.floor(Math.random() * n);

/** bass note, the notes held under it, and the six notes the tunes are picked from (all as MIDI note numbers) */
interface Chord { bass: number; pad: number[]; tones: number[] }
/** the room a piece is played in: its echo (in eighth-notes, and how much comes back), reverb and the filter over the chords */
interface Mix { echo: number; back: number; room: number; wet: number; padCut: number; padSweep: number; wind: number }
/** one eighth-note of a piece: which chord, which parts the arrangement asks for, and when */
interface Cue { ch: Chord; kind: string; step: number; t: number; dur: number; len: number; section: number }
interface Piece {
  name: string;
  step: number; // seconds to an eighth-note
  steps: number; // eighth-notes to a chord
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
  padLp.connect(master); padLp.connect(reverb);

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

  return {
    master, mem: { tune: 2 } as Record<string, number>,
    /** one note of a chord: two slightly out-of-tune voices that swell in and die away over the next chord */
    pad(m: number, t: number, dur: number, peak = 0.055, wave: OscillatorType = 'sawtooth', cents = 8) {
      const g = ctx.createGain(), rise = Math.min(4, dur * 0.4);
      swell(g, t, rise, peak, dur - rise, 5);
      osc(wave, hz(m), t, t + dur + 5.2, g, -cents); osc(wave, hz(m), t, t + dur + 5.2, g, cents - 1);
      g.connect(padLp);
    },
    bass(m: number, t: number, dur: number, peak = 0.06) {
      for (const [shift, type, k] of [[0, 'sine', 1], [12, 'triangle', 0.58]] as [number, OscillatorType, number][]) {
        const g = ctx.createGain();
        swell(g, t, 1.5, peak * k, dur - 3, 3);
        osc(type, hz(m + shift), t, t + dur + 1.7, g); g.connect(master);
      }
    },
    /** a short soft note, a little to one side, with the echo after it */
    pluck(m: number, t: number, vel: number, side: number, wave: OscillatorType = 'triangle', cut = 2200, decay = 1.3) {
      const g = ctx.createGain(), lp = ctx.createBiquadFilter(), pan = ctx.createStereoPanner(), edge = ctx.createGain();
      lp.type = 'lowpass'; lp.frequency.value = cut;
      pan.pan.value = side; edge.gain.value = 0.12;
      strike(g, t, vel, decay);
      osc(wave, hz(m), t, t + decay + 0.1, lp);
      if (wave === 'triangle') { osc('square', hz(m), t, t + decay + 0.1, edge); edge.connect(lp); }
      lp.connect(g); g.connect(pan); pan.connect(master); pan.connect(delay);
    },
    /** a far-off bell: a pure note and a fainter one above it, ringing for a long time */
    bell(m: number, t: number, vel: number, decay = 4, ratio = 2.005, upper = 0.28) {
      const g = ctx.createGain(), og = ctx.createGain();
      strike(g, t, vel, decay, 0.02);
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
    lead(m: number, t: number, dur: number, vel: number) {
      const g = ctx.createGain(), lp = ctx.createBiquadFilter(), waver = ctx.createGain();
      lp.type = 'lowpass'; lp.frequency.value = 2400;
      const o = osc('triangle', hz(m), t, t + dur + 0.7, lp);
      waver.gain.value = hz(m) * 0.006; osc('sine', 5.2, t, t + dur + 0.7, waver); waver.connect(o.frequency);
      swell(g, t, 0.09, vel, dur - 0.09, 0.55);
      lp.connect(g); g.connect(master); g.connect(delay); g.connect(reverb);
    },
    /** a soft round bass note that is gone at once */
    thump(m: number, t: number, vel: number) {
      const g = ctx.createGain(), lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.setValueAtTime(700, t); lp.frequency.exponentialRampToValueAtTime(220, t + 0.3);
      strike(g, t, vel, 0.45);
      osc('sawtooth', hz(m), t, t + 0.5, lp); osc('sine', hz(m), t, t + 0.5, g);
      lp.connect(g); g.connect(master);
    },
    /** the lightest tap, to keep time */
    tick(t: number, vel: number) {
      const s = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noise; hp.type = 'highpass'; hp.frequency.value = 6500;
      strike(g, t, vel, 0.07, 0.002);
      s.connect(hp); hp.connect(g); g.connect(master); g.connect(reverb);
      s.start(t, Math.random() * 3); s.stop(t + 0.1);
    },
    /** a rush of high air that swells and dies */
    shimmer(t: number, dur: number, peak: number) {
      const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noise; s.loop = true; bp.type = 'bandpass'; bp.frequency.value = 5200; bp.Q.value = 0.9;
      swell(g, t, dur * 0.5, peak, 0, dur * 0.5);
      s.connect(bp); bp.connect(g); g.connect(reverb);
      s.start(t, Math.random() * 3); s.stop(t + dur + 0.1);
    },
    /** stop everything that runs on its own (the piece has been put away) */
    stop() {
      for (const n of [sweep, drift, wind]) { try { n.stop(); } catch { /* already stopped */ } }
      comp.disconnect();
    },
  };
}

// ---------------------------------------------------------------- the pieces
const PIECES: Piece[] = [
  {
    // slow chords in D minor under a soft sequencer line and a few far-off bells
    name: 'DRIFT', step: 0.4, steps: 32,
    mix: { echo: 1.5, back: 0.45, room: 3.8, wet: 0.5, padCut: 900, padSweep: 380, wind: 0.02 },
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
      if (step === 0) { for (const m of ch.pad) k.pad(m, t, dur); k.bass(ch.bass, t, dur); }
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
    name: 'DEEP FIELD', step: 0.5, steps: 48,
    mix: { echo: 2, back: 0.6, room: 6, wet: 0.65, padCut: 1300, padSweep: 500, wind: 0.045 },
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
    name: 'STARLANES', step: 0.3125, steps: 32,
    mix: { echo: 1.5, back: 0.4, room: 2.8, wet: 0.4, padCut: 1100, padSweep: 420, wind: 0.012 },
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
      if (step === 0) { for (const m of ch.pad) k.pad(m, t, dur, 0.055); k.bass(ch.bass - 12, t, dur, 0.048); }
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
    name: 'NEBULA', step: 0.36, steps: 24,
    mix: { echo: 2, back: 0.35, room: 5, wet: 0.6, padCut: 1300, padSweep: 450, wind: 0.02 },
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
        for (const m of ch.pad) k.pad(m, t, dur, 0.05, 'sawtooth', 14); // (wide apart, like a section of strings)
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
];
/** the names of the pieces, for the list on the title screen */
export const TRACKS = PIECES.map((p) => p.name);

export function makeMusic(ctx: BaseAudioContext, out: AudioNode, which = 0) {
  const piece = PIECES[which] ?? PIECES[0], k = makeKit(ctx, out, piece.mix, piece.step);
  let section = 0, step = 0, nextT = 0, on = false;
  function playStep(t: number) {
    piece.play(k, { ch: piece.chords[section % piece.chords.length], kind: piece.arrangement[section % piece.arrangement.length], step, t, dur: piece.steps * piece.step, len: piece.step, section });
    if (++step >= piece.steps) { step = 0; section++; }
  }
  return {
    /** Call often: fades the music in or out, and schedules the notes of the next half second. */
    frame(now: number, want: boolean) {
      if (want !== on) {
        on = want;
        k.master.gain.cancelScheduledValues(now);
        k.master.gain.setTargetAtTime(want ? VOL : 0, now, want ? 1 : 0.4);
        if (want) { if (step) { step = 0; section++; } nextT = now + 0.1; } // (it comes back in at the start of a chord)
      }
      if (!on) return;
      if (nextT < now - 0.3) { if (step) { step = 0; section++; } nextT = now + 0.1; } // the page was asleep for a while
      while (nextT < now + 0.6) { playStep(nextT); nextT += piece.step; }
    },
    /** Another piece has been chosen: this one dies away and is put away. */
    end(now: number) {
      on = false;
      k.master.gain.cancelScheduledValues(now);
      k.master.gain.setTargetAtTime(0, now, 0.25);
      setTimeout(() => k.stop(), 2500);
    },
    /** For checking it by machine: everything from the first note to `seconds`, at full volume. */
    scheduleAll(seconds: number) {
      k.master.gain.value = VOL;
      for (let t = 0; t < seconds; t += piece.step) playStep(t);
    },
  };
}

let music: ReturnType<typeof makeMusic> | null = null, playing = -1;
/** Once a frame. `scene` is the music the screen calls for ('space' plays the chosen piece; anything else is silence). */
export function musicFrame(scene: string | undefined) {
  const ctx = audioContext();
  if (!ctx || ctx.state !== 'running') return;
  const which = Math.max(0, Math.min(PIECES.length - 1, audio.track | 0));
  if (music && playing !== which) { music.end(ctx.currentTime); music = null; }
  if (!music) { music = makeMusic(ctx, ctx.destination, which); playing = which; }
  music.frame(ctx.currentTime, audio.music && scene === 'space');
}

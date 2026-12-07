// Music, made as it plays (there are no sound files). So far there is one piece: the calm, wide-open music of
// flying through space, orbiting and sitting in a station. Slow chords drift under a soft sequencer line and a
// few far-off bell notes, with a long echo and a big empty room round all of it.
//
// It is a small step sequencer. Time is cut into eighth-notes; every four bars the chord changes, and a fixed
// arrangement says which chords get the steady sequencer line, which get scattered notes, and which are left bare.
// Notes are scheduled a little ahead of the clock each frame, so the timing does not depend on the frame rate.
import { audio, audioContext } from './audio';

const STEP = 0.4; // seconds to an eighth-note (75 beats a minute)
const STEPS = 32; // eighth-notes to a chord: four bars
const VOL = 0.4; // (kept under the sound effects)
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** bass note, the notes held under it, and the six notes the tunes are picked from (all as MIDI note numbers) */
interface Chord { bass: number; pad: number[]; arp: number[] }
// eight chords in D minor that never quite settle: the last one leans back into the first
const CHORDS: Chord[] = [
  { bass: 38, pad: [50, 57, 60, 64, 65], arp: [62, 65, 69, 72, 76, 77] }, // D minor 9
  { bass: 34, pad: [46, 53, 57, 62], arp: [58, 62, 65, 69, 72, 74] }, // B flat major 7
  { bass: 41, pad: [53, 57, 60, 64, 67], arp: [60, 65, 67, 69, 72, 76] }, // F major 9
  { bass: 36, pad: [48, 55, 60, 62, 64], arp: [60, 62, 64, 67, 72, 74] }, // C with an added 2nd
  { bass: 43, pad: [55, 58, 60, 62, 65], arp: [62, 65, 67, 70, 72, 74] }, // G minor 11
  { bass: 33, pad: [57, 60, 64, 67], arp: [60, 64, 67, 69, 72, 76] }, // A minor 7
  { bass: 34, pad: [58, 60, 62, 65, 69], arp: [62, 65, 69, 70, 72, 77] }, // B flat major 9
  { bass: 33, pad: [57, 62, 64, 69], arp: [57, 62, 64, 69, 74, 76] }, // A suspended
];
// what plays over each chord, sixteen chords to the round: p = the sequencer line, s = scattered notes, l = bells
const ARRANGEMENT = ['', 's', 's', 'p', 'p', 'pl', 'sl', 'l', 'p', 'p', 'pl', 's', 'l', 'sl', 'p', ''];
const LINE = [0, 2, 1, 3, 2, 4, 3, 5]; // the sequencer line: up the chord two steps forward, one back

/** A big empty room: a few seconds of noise dying away, for the reverb. */
function room(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2);
  }
  return buf;
}

export function makeMusic(ctx: BaseAudioContext, out: AudioNode) {
  const master = ctx.createGain();
  master.gain.value = 0;
  // (a gentle limiter, so that a thick moment never clips)
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = 0.05; comp.release.value = 0.5;
  master.connect(comp); comp.connect(out);

  const reverb = ctx.createConvolver();
  reverb.buffer = room(ctx, 3.8);
  const wet = ctx.createGain();
  wet.gain.value = 0.5;
  reverb.connect(wet); wet.connect(master);

  // the echo: each note comes back a beat and a half later, duller every time
  const delay = ctx.createDelay(2), back = ctx.createGain(), dull = ctx.createBiquadFilter(), echo = ctx.createGain();
  delay.delayTime.value = STEP * 1.5; back.gain.value = 0.45; dull.type = 'lowpass'; dull.frequency.value = 1700; echo.gain.value = 0.5;
  delay.connect(dull); dull.connect(back); back.connect(delay);
  delay.connect(echo); echo.connect(master); echo.connect(reverb);

  // the chords go through one filter that opens and closes very slowly
  const padLp = ctx.createBiquadFilter(), sweep = ctx.createOscillator(), sweepBy = ctx.createGain();
  padLp.type = 'lowpass'; padLp.frequency.value = 900; padLp.Q.value = 0.7;
  sweep.frequency.value = 0.027; sweepBy.gain.value = 380;
  sweep.connect(sweepBy); sweepBy.connect(padLp.frequency); sweep.start();
  padLp.connect(master); padLp.connect(reverb);

  // and under everything, a breath of wind that is hardly there
  {
    const n = ctx.sampleRate * 4, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), g = ctx.createGain(), drift = ctx.createOscillator(), driftBy = ctx.createGain();
    src.buffer = buf; src.loop = true;
    band.type = 'bandpass'; band.frequency.value = 520; band.Q.value = 1.4;
    drift.frequency.value = 0.041; driftBy.gain.value = 260;
    drift.connect(driftBy); driftBy.connect(band.frequency); drift.start();
    g.gain.value = 0.02;
    src.connect(band); band.connect(g); g.connect(reverb); src.start();
  }

  const swell = (g: GainNode, t: number, rise: number, peak: number, hold: number, fall: number) => {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + rise);
    g.gain.setValueAtTime(peak, t + rise + hold);
    g.gain.linearRampToValueAtTime(0, t + rise + hold + fall);
  };
  /** one note of a chord: two slightly out-of-tune sawtooths that swell in and die away over the next chord */
  function pad(m: number, t: number, dur: number) {
    const g = ctx.createGain();
    swell(g, t, 4, 0.055, dur - 4, 5);
    for (const cents of [-8, 7]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = cents;
      o.connect(g); o.start(t); o.stop(t + dur + 5.2);
    }
    g.connect(padLp);
  }
  function bass(m: number, t: number, dur: number) {
    for (const [shift, type, peak] of [[0, 'sine', 0.06], [12, 'triangle', 0.035]] as [number, OscillatorType, number][]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.value = hz(m + shift);
      swell(g, t, 1.5, peak, dur - 3, 3);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 1.7);
    }
  }
  /** a short soft note of the sequencer line, a little to one side, with the echo after it */
  function pluck(m: number, t: number, vel: number, side: number) {
    const g = ctx.createGain(), lp = ctx.createBiquadFilter(), pan = ctx.createStereoPanner();
    lp.type = 'lowpass'; lp.frequency.value = 2200;
    pan.pan.value = side;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
    for (const [type, mix] of [['triangle', 1], ['square', 0.12]] as [OscillatorType, number][]) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = type; o.frequency.value = hz(m); og.gain.value = mix;
      o.connect(og); og.connect(lp); o.start(t); o.stop(t + 1.4);
    }
    lp.connect(g); g.connect(pan); pan.connect(master); pan.connect(delay);
  }
  /** a far-off bell: a pure note and a faint one an octave above it, ringing for a long time */
  function bell(m: number, t: number, vel: number) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 4);
    for (const [mult, mix] of [[1, 1], [2.005, 0.28]]) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sine'; o.frequency.value = hz(m) * mult; og.gain.value = mix;
      o.connect(og); og.connect(g); o.start(t); o.stop(t + 4.1);
    }
    g.connect(master); g.connect(delay); g.connect(reverb);
  }

  let section = 0, step = 0, nextT = 0, tune = 2, on = false;
  const any = (n: number) => Math.floor(Math.random() * n);
  function playStep(t: number) {
    const ch = CHORDS[section % CHORDS.length], kind = ARRANGEMENT[section % ARRANGEMENT.length], dur = STEPS * STEP;
    if (step === 0) {
      for (const m of ch.pad) pad(m, t, dur);
      bass(ch.bass, t, dur);
    }
    if (kind.includes('p')) {
      // the line comes in quietly over the first bar, and leans a little on each beat
      const fade = Math.min(1, 0.35 + step / 10);
      pluck(ch.arp[LINE[step % 8]], t, 0.085 * fade * (step % 4 === 0 ? 1.2 : 0.8), step % 2 ? 0.35 : -0.35);
    } else if (kind.includes('s')) {
      if (Math.random() < (step % 2 ? 0.07 : 0.4)) pluck(ch.arp[any(6)], t, 0.085, Math.random() * 1.2 - 0.6);
    }
    if (kind.includes('l')) {
      // a slow tune of bells that wanders up and down the chord a step or two at a time
      if ((step === 4 || step === 12 || step === 20) && Math.random() < 0.8) {
        tune = Math.max(0, Math.min(5, tune + [-2, -1, 1, 1, 2][any(5)]));
        bell(ch.arp[tune] + 12, t, 0.075);
      }
    } else if (step === 16 && Math.random() < 0.35) bell(ch.arp[any(6)] + 12, t, 0.05);
    if (++step >= STEPS) { step = 0; section++; }
  }

  return {
    /** Call often: fades the music in or out, and schedules the notes of the next half second. */
    frame(now: number, want: boolean) {
      if (want !== on) {
        on = want;
        master.gain.cancelScheduledValues(now);
        master.gain.setTargetAtTime(want ? VOL : 0, now, want ? 1 : 0.4);
        if (want) { if (step) { step = 0; section++; } nextT = now + 0.1; } // (it comes back in at the start of a chord)
      }
      if (!on) return;
      if (nextT < now - 0.3) { if (step) { step = 0; section++; } nextT = now + 0.1; } // the page was asleep for a while
      while (nextT < now + 0.6) { playStep(nextT); nextT += STEP; }
    },
    /** For checking it by machine: everything from the first note to `seconds`, at full volume. */
    scheduleAll(seconds: number) {
      master.gain.value = VOL;
      for (let t = 0; t < seconds; t += STEP) playStep(t);
    },
  };
}

let music: ReturnType<typeof makeMusic> | null = null;
/** Once a frame. `scene` is the music the screen calls for ('space' is the only piece so far; anything else is silence). */
export function musicFrame(scene: string | undefined) {
  const ctx = audioContext();
  if (!ctx || ctx.state !== 'running') return;
  music ??= makeMusic(ctx, ctx.destination);
  music.frame(ctx.currentTime, audio.music && scene === 'space');
}

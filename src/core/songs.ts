// The songs that come with the game, as data for the engine in synth.ts, and the small library of sounds they are
// made from. The studio page edits copies of these; what it saves is kept in the browser and takes the place of
// the song of the same name (see allSongs below).
import type { Song, Track, Voice, Rule, Strip, Osc, Wave, Chord, Note, Group } from './synth';
import { TUNED } from './tuned';

const o = (wave: Wave, level = 1, semi = 0, cents = 0): Osc => ({ wave, semi, cents, level });
/** a voice, a rule and a mixer strip with everything at rest, changed by what is given */
export const voice = (v: Partial<Voice> = {}): Voice => ({
  oscs: [o('triangle')], spread: 0, noise: 0, nType: 'none', nFreq: 1000, nQ: 0.7, nTrack: false, a: 0.008, d: 1, s: 0, r: 0.1,
  fType: 'none', cut: 2000, q: 0.7, fEnv: 1, fAtk: 0, fDec: 0, pFrom: 1, pTo: 1, pTime: 0.05, pFlip: 0, lfoRate: 5, lfoDelay: 0, vib: 0, trem: 0, ...v,
});
export const rule = (r: Partial<Rule> = {}): Rule => ({
  mode: 'seq', pat: 'x', chance: 1, chanceLo: r.chance ?? 1, vel: 0.05, hi: 1, lo: 0.55, seq: [0], offs: [], stack: [], climb: 0, from: 0, to: 5,
  walk: [-2, -1, 1, 1, 2], home: [], note: 60, tunes: [], shift: 0, len: [1], gate: 1, loose: 0, pan: 'none', width: 0, panRate: 0.5,
  fadeFrom: 1, fadeSteps: 0, again: 0, againShift: 1, againAfter: 1.5, againLevel: 0.7, burst: [1, 1], burstGap: 0.09, burstJitter: 0, slide: [], ...r,
});
export const strip = (m: Partial<Strip> = {}): Strip => ({
  vol: 1, pan: 0, dry: 1, echo: 0, reverb: 0, room: 0.4, decay: 3, pre: 0, damp: 0.2, lowCut: 20, wide: 1, early: 0.3, fType: 'none', cut: 1000, q: 0.7, sweep: 0, rate: 0.027, smooth: 0,
  drive: 0, bits: 16, down: 1, wow: 0, flutter: 0, chorus: 0, spin: 0, spinRate: 0.3, grain: 0, size: 0.12, spray: 0.3, pitch: 0, ...m,
});

// ---------------------------------------------------------------- the sounds
const S = {
  /** held chords: every note doubled a little out of tune, swelling in and dying away over the next chord ('soft': round, with a little buzz) */
  pad: (wave: Wave | 'soft' = 'sawtooth', cents = 8, rise = 4, fall = 5) => voice({ oscs: wave === 'soft' ? [o('triangle'), o('sawtooth', 0.3)] : [o(wave)], spread: cents, a: rise, s: 1, r: fall }),
  bass: () => voice({ oscs: [o('sine'), o('triangle', 0.58, 12)], a: 1.5, s: 1, r: 3 }),
  /** a short soft note */
  pluck: (wave: Wave = 'triangle', cut = 2200, decay = 1.3) => voice({ oscs: wave === 'triangle' ? [o('triangle'), o('square', 0.12)] : [o(wave)], fType: 'lowpass', cut, d: decay }),
  /** a pure note and a fainter one above it: long, a far-off bell; short, a mallet on wood or metal */
  bell: (decay = 4, ratio = 2.005, upper = 0.28) => voice({ oscs: [o('sine'), o('sine', upper, +(12 * Math.log2(ratio)).toFixed(2))], a: decay < 2 ? 0.004 : 0.02, d: decay }),
  /** a sonar ping: a pure note that starts sharp and settles */
  ping: () => voice({ oscs: [o('sine')], a: 0.005, d: 3, pFrom: 1.5, pTime: 0.07 }),
  /** a long call that slides from one note to another (its rule says how far), lasting so many seconds */
  glide: (seconds: number) => voice({ oscs: [o('sine')], a: +(seconds * 0.35).toFixed(2), s: 1, r: +(seconds * 0.45).toFixed(2) }),
  /** a singing voice with a waver in it */
  lead: (wave: Wave = 'triangle', cut = 2400) => voice({ oscs: [o(wave)], fType: 'lowpass', cut, a: 0.09, s: 1, r: wave === 'triangle' ? 0.55 : 0.18, lfoRate: 5.2, vib: 0.006 }),
  flute: () => voice({ oscs: [o('sine'), o('triangle', 0.16, 12)], noise: 1.3, nType: 'bandpass', nFreq: 2, nQ: 2.5, nTrack: true, a: 0.07, s: 1, r: 0.35, lfoRate: 5, lfoDelay: 0.25, vib: 0.007 }),
  /** a bright note that opens up as it is hit */
  brass: () => voice({ oscs: [o('sawtooth')], spread: 6, fType: 'lowpass', cut: 1000, q: 1.2, fEnv: 2.4, fAtk: 0.05, a: 0.025, s: 1, r: 0.25 }),
  /** strings played with a shaking bow */
  trem: (rate = 9, rise = 1.2) => voice({ oscs: [o('sawtooth')], spread: 9, fType: 'lowpass', cut: 2000, a: rise, s: 1, r: 0.6, lfoRate: rate, trem: 0.4 }),
  /** a soft round bass note that is gone at once */
  thump: () => voice({ oscs: [o('sawtooth'), o('sine')], fType: 'lowpass', cut: 220, q: 1, fEnv: 3.18, fDec: 0.3, d: 0.45 }),
  /** a hard buzzing bass note, held as long as asked */
  growl: (cut = 800) => voice({ oscs: [o('sawtooth', 1, 0, -7), o('square', 0.5, 0, 6), o('sine', 0.4)], fType: 'lowpass', cut, q: 3, fEnv: 3.5, fDec: 0.1, s: 1, r: 0.05 }),
  kick: () => voice({ oscs: [o('sine')], a: 0.003, d: 0.32, pFrom: 3.2, pTime: 0.09 }),
  snare: () => voice({ oscs: [o('triangle', 0.5)], noise: 1, nType: 'bandpass', nFreq: 1900, nQ: 0.7, a: 0.002, d: 0.16 }),
  tom: () => voice({ oscs: [o('sine')], a: 0.003, d: 0.36, pFrom: 1.6, pTime: 0.05 }),
  /** the lightest tap (longer and duller, a shaker) */
  tick: (decay = 0.07, cut = 6500) => voice({ oscs: [], noise: 1, nType: 'highpass', nFreq: cut, a: 0.002, d: decay }),
  /** a rush of air that swells and dies: high, a shimmer; lower, the sea (rising and falling for so many seconds each) */
  air: (freq: number, half: number) => voice({ oscs: [], noise: 1, nType: 'bandpass', nFreq: freq, nQ: 0.9, a: half, s: 1, r: half }),
  rumble: (rise: number, fall: number) => voice({ oscs: [], noise: 1, nType: 'lowpass', nFreq: 120, a: rise, s: 1, r: fall }),
  /** a small creature calling: quick notes that bend up or down */
  chirp: () => voice({ oscs: [o('sine')], a: 0.005, d: 0.08, pTo: 1.35, pTime: 0.07, pFlip: 0.5 }),
  /** a drop of water falling into a pool */
  drip: () => voice({ oscs: [o('sine')], a: 0.003, d: 0.15, pTo: 1.8, pTime: 0.04 }),
  wind: () => voice({ oscs: [], noise: 1, a: 1, s: 1, r: 1 }),
};
/** the sounds by name, for the studio's list of ready-made sounds */
export const SOUNDS: [string, () => Voice][] = [
  ['SOFT CHORDS', () => S.pad('soft')], ['BRIGHT CHORDS', () => S.pad('sawtooth')], ['HOLLOW CHORDS', () => S.pad('triangle', 5)], ['DEEP BASS', S.bass],
  ['PLUCK', () => S.pluck()], ['SQUARE PLUCK', () => S.pluck('square', 1500, 0.6)], ['HARP', () => S.pluck('triangle', 2600, 2.2)], ['LOW PIANO', () => S.pluck('triangle', 900, 4)],
  ['BELL', () => S.bell()], ['GLASS BELL', () => S.bell(5, 3.01, 0.16)], ['THUMB PIANO', () => S.bell(0.9, 4, 0.15)], ['MUSIC BOX', () => S.bell(1.6, 3, 0.3)], ['GONG', () => S.bell(7, 2.76, 0.5)],
  ['SONAR PING', S.ping], ['FAR CALL', () => S.glide(7)], ['VOICE', () => S.lead()], ['SAW LEAD', () => S.lead('sawtooth', 2600)], ['SQUARE LEAD', () => S.lead('square', 2600)],
  ['FLUTE', S.flute], ['BRASS', S.brass], ['SHAKING STRINGS', () => S.trem()], ['ROUND BASS', S.thump], ['GROWL BASS', () => S.growl()],
  ['KICK', S.kick], ['SNARE', S.snare], ['TOM', S.tom], ['HAT', () => S.tick()], ['SHAKER', () => S.tick(0.11, 4500)],
  ['SHIMMER', () => S.air(5200, 2)], ['SEA', () => S.air(1800, 2.7)], ['RUMBLE', () => S.rumble(2.9, 4.3)], ['CHIRP', S.chirp], ['WATER DROP', S.drip], ['WIND', S.wind],
];

// ---------------------------------------------------------------- putting a song together
// where a track's sound goes: straight out, and how much to the echo and the reverb
const DRY = () => strip(), ECHO = (m: Partial<Strip> = {}) => strip({ echo: 1, ...m }), ROOM = (m: Partial<Strip> = {}) => strip({ reverb: 1, ...m });
const BOTH = (m: Partial<Strip> = {}) => strip({ echo: 1, reverb: 1, ...m }), FAR = (m: Partial<Strip> = {}) => strip({ dry: 0, echo: 1, reverb: 1, ...m });
/** the strip of held chords: a filter that opens and closes very slowly (smooth: a second filter to take the edge off) */
const CHORDS = (cut: number, sweep: number, smooth = 0, m: Partial<Strip> = {}) => strip({ reverb: 1, fType: 'lowpass', cut, sweep, smooth, ...m });
/** a rhythm of so many steps with loud hits (and soft ones) on the steps given */
const P = (n: number, xs: number[], os: number[] = []) => Array.from({ length: n }, (_, i) => (xs.includes(i) ? 'x' : os.includes(i) ? 'o' : '.')).join('');
// fixed pitches for the drums (the kick at 48, 44 and 42 Hz; the body of the snare)
const KICK = 30.64, KICK_LOW = 29.14, HEART = 28.33, SNARE = 54;
const drum = (r: Partial<Rule>) => rule({ mode: 'note', ...r });
const wholeChord = (n: number, r: Partial<Rule>) => rule({ pat: P(n, [0]), len: [0], ...r });

interface Part { name: string; when: string; voice: Voice; rule: Rule; mix: Strip }
/** a track: `when` says in which chords of the plan it plays ('*': all; 'p': where the plan has p; '!p': where not; 's!p': s but not p) */
const T = (name: string, when: string, v: Voice, r: Rule, mix: Strip = DRY()): Part => ({ name, when, voice: v, rule: r, mix });
/** a breath of wind that is hardly there, under everything */
const WIND = (n: number, level: number) => T('WIND', '*', S.wind(), wholeChord(n, { mode: 'note', vel: level }), strip({ dry: 0, reverb: 1, fType: 'bandpass', cut: 520, q: 1.4, sweep: 260, rate: 0.041 }));
/**
 * The songs here give their reverb as it used to be set: one room for the whole song, by two numbers (seconds of
 * room, and how much of it), and for each track how much of it goes there. Every track now has a room of its own,
 * and this makes the same room for each of them: as loud (the old one was the quieter the shorter its room was,
 * which the number makes up for), about as long to the ear, with a little of the damping a real room has.
 */
export const oldReverb = (seconds: number, much: number): Pick<Strip, 'reverb' | 'room' | 'decay' | 'pre' | 'damp' | 'lowCut' | 'wide' | 'early'> => ({
  reverb: +(0.2625 * Math.sqrt(seconds) * much).toFixed(3), room: +Math.max(0.1, Math.min(1, seconds / 8)).toFixed(2), decay: +(seconds * 1.3).toFixed(2),
  pre: 0, damp: 0.2, lowCut: 20, wide: 1, early: 0.3,
});
/** a track's strip in the one room its song used to have: `sent` is how much of the track went there */
const inRoom = (m: Strip, sent: number, r: ReturnType<typeof oldReverb>): Strip => ({ ...m, ...r, reverb: +(sent * r.reverb).toFixed(3) });
interface Plan {
  name: string; group: Group; about: string; step: number; steps: number; gain: number;
  echo: [number, number]; reverb: [number, number]; // [steps, how much comes back], [seconds, how much]
  plan: string[]; // for each chord of the round, a letter for every part that plays in it
  chords: Chord[]; parts: Part[];
}
function song(p: Plan): Song {
  const was = oldReverb(p.reverb[0], p.reverb[1]);
  const tracks: Track[] = p.parts.map((t) => {
    const [yes, no = ''] = t.when === '*' ? ['', ''] : t.when.split('!');
    const arr = p.plan.map((k) => ([...yes].every((c) => k.includes(c)) && ![...no].some((c) => k.includes(c)) ? 'x' : '.')).join('');
    return { name: t.name, mute: false, solo: false, arr, voice: t.voice, rule: t.rule, mix: inRoom(t.mix, t.mix.reverb, was) };
  });
  return {
    name: p.name, group: p.group, about: p.about, step: p.step, steps: p.steps, sections: p.plan.length, gain: p.gain,
    echo: { steps: p.echo[0], back: p.echo[1], tone: 1700, level: 0.5 }, chords: p.chords, tracks,
  };
}

// written tunes (see Note in synth.ts); the numbers are MIDI notes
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

/**
 * The songs as they were first written, here. They are not played like this: every one has since been worked on by
 * ear in the studio, and what was changed there is laid over these (see TUNED, and tune below).
 */
export const WRITTEN: Song[] = [
  // ------------------------------------------------------------ space, orbit, stations
  song({
    name: 'DRIFT', group: 'space', about: 'Calm and wide: slow chords, a soft sequencer line, far-off bells.',
    step: 0.4, steps: 32, gain: 1.1, echo: [1.5, 0.45], reverb: [3.8, 0.5],
    plan: ['', 's', 's', 'p', 'p', 'pl', 'sl', 'l', 'p', 'p', 'pl', 's', 'l', 'sl', 'p', ''],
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
    parts: [
      T('CHORDS', '*', S.pad('soft'), wholeChord(32, { mode: 'chord', seq: [], vel: 0.031 }), CHORDS(750, 260, 1.7, { wow: 8, flutter: 2 })),
      T('BASS', '*', S.bass(), wholeChord(32, { mode: 'bass', vel: 0.06, gate: 0.883 })),
      // the line goes up the chord two steps forward, one back; it comes in quietly, and leans a little on each beat
      T('SEQUENCER', 'p', S.pluck(), rule({ pat: 'xooo', seq: [0, 2, 1, 3, 2, 4, 3, 5], vel: 0.085, hi: 1.2, lo: 0.8, fadeFrom: 0.35, fadeSteps: 10, pan: 'alt', width: 0.35 }), ECHO()),
      T('SCATTERED NOTES', 's!p', S.pluck(), rule({ mode: 'random', pat: 'xo', chance: 0.4, chanceLo: 0.07, lo: 1, vel: 0.085, pan: 'random', width: 0.6 }), ECHO()),
      // a slow tune of bells that wanders up and down the chord a step or two at a time
      T('BELLS', 'l', S.bell(), rule({ mode: 'walk', pat: P(32, [4, 12, 20]), chance: 0.8, shift: 12, vel: 0.075 }), BOTH()),
      T('STRAY BELL', '!l', S.bell(), rule({ mode: 'random', pat: P(32, [16]), chance: 0.35, shift: 12, vel: 0.05 }), BOTH()),
      WIND(32, 0.02),
    ],
  }),
  song({
    name: 'DEEP FIELD', group: 'space', about: 'Dark and very slow: hollow chords, sonar pings, something calling a long way off.',
    step: 0.5, steps: 48, gain: 1, echo: [2, 0.6], reverb: [6, 0.65],
    plan: ['', 'h', 'g', 'b', 'gh', 'b', 'g', 'bh'],
    chords: [
      { bass: 40, pad: [52, 59, 66, 67], tones: [64, 66, 67, 71, 74, 76] }, // E minor with a 9th
      { bass: 36, pad: [48, 55, 59, 66], tones: [60, 64, 66, 67, 71, 76] }, // C major 7 with a sharp 11th
      { bass: 33, pad: [45, 57, 60, 64, 71], tones: [60, 64, 67, 69, 71, 76] }, // A minor 9
      { bass: 35, pad: [47, 54, 59, 64], tones: [59, 64, 66, 71, 76, 78] }, // B suspended
    ],
    parts: [
      T('CHORDS', '*', S.pad('triangle', 5), wholeChord(48, { mode: 'chord', seq: [], vel: 0.048 }), CHORDS(1100, 380, 1.7)),
      T('LOW CHORD NOTE', '*', S.pad('sine', 3), wholeChord(48, { mode: 'chord', seq: [0], shift: -12, vel: 0.028 }), CHORDS(1100, 380, 1.7)),
      // (a hollow fifth in the bass)
      T('BASS', '*', S.bass(), wholeChord(48, { mode: 'bass', vel: 0.03, gate: 0.9375 })),
      T('BASS FIFTH', '*', S.bass(), wholeChord(48, { mode: 'bass', shift: 7, vel: 0.012, gate: 0.9375 })),
      T('SONAR PING', '*', S.ping(), rule({ pat: P(48, [2]), seq: [3], shift: 12, vel: 0.07 }), BOTH()),
      T('SECOND PING', '*', S.ping(), rule({ mode: 'random', pat: P(48, [26]), chance: 0.6, shift: 12, vel: 0.07 }), BOTH()),
      T('FAR CALL', 'g', S.glide(7), rule({ mode: 'random', pat: P(48, [12]), from: 0, to: 2, shift: -12, slide: [-2, 3, 5, 7], len: [7.7], vel: 0.09 }), FAR()),
      T('BELLS', 'b', S.bell(5), rule({ mode: 'random', pat: P(48, [6, 12, 18, 24, 30, 36, 42]), chance: 0.3, vel: 0.06 }), BOTH()),
      T('HIGH AIR', 'h', S.air(5200, 3.5), drum({ pat: P(48, [30]), vel: 0.05 }), strip({ dry: 0, reverb: 1 })),
      WIND(48, 0.045),
    ],
  }),
  song({
    name: 'STARLANES', group: 'space', about: 'On the move: a pulsing bass, a square-wave arpeggio and a tune over the top.',
    step: 0.3125, steps: 32, gain: 1.1, echo: [1.5, 0.4], reverb: [2.8, 0.4],
    plan: ['', 'b', 'bp', 'bpt', 'bptl', 'bptl', 'bp', 'l', 'b', 'bp', 'bptl', 'bptl', 'bpt', 'bl', 'p', ''],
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
    parts: [
      T('CHORDS', '*', S.pad('soft'), wholeChord(32, { mode: 'chord', seq: [], vel: 0.032 }), CHORDS(900, 300, 1.7)),
      T('DEEP BASS', '*', S.bass(), wholeChord(32, { mode: 'bass', shift: -12, vel: 0.048, gate: 0.85 })),
      // the bass counts three, three, two
      T('BASS PULSE', 'b', S.thump(), rule({ mode: 'bass', pat: 'x..o..o.', offs: [0, 0, 12], vel: 0.15, lo: 0.667 })),
      T('ARPEGGIO', 'p', S.pluck('square', 1500, 0.6), rule({ pat: 'xo', seq: [0, 2, 4, 2, 5, 2, 4, 3], vel: 0.07, lo: 0.75, fadeFrom: 0.4, fadeSteps: 8, pan: 'alt', width: 0.45 }), ECHO()),
      T('OFF-BEAT TAP', 't', S.tick(), drum({ pat: '.o.x', vel: 0.04, lo: 0.6 }), ROOM()),
      // a phrase of five notes to each chord, moving by step, each held until the next
      T('TUNE', 'l', S.lead(), rule({ mode: 'walk', pat: P(32, [0, 6, 8, 14, 16]), len: [5, 2, 5, 2, 12], home: [2, 4], walk: [-1, -1, 1, 1, -2], vel: 0.075 }), BOTH()),
      WIND(32, 0.012),
    ],
  }),
  song({
    name: 'NEBULA', group: 'space', about: 'Bright and full of wonder: a rolling harp in six-eight time, glass bells, soft strings.',
    step: 0.36, steps: 24, gain: 1.05, echo: [2, 0.35], reverb: [5, 0.6],
    plan: ['a', 'h', 'h', 'hl', 'hla', 'l', 'h', 'hl', 'hla', 'l', 'h', ''],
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
    parts: [
      // (wide apart, like a section of strings)
      T('STRINGS', '*', S.pad('soft', 14, 3.46), wholeChord(24, { mode: 'chord', seq: [], vel: 0.033 }), CHORDS(1050, 320, 1.7)),
      T('BASS', '*', S.bass(), wholeChord(24, { mode: 'bass', vel: 0.062, gate: 0.826 })),
      T('HIGH AIR', 'a', S.air(5200, 1.8), drum({ pat: P(24, [0]), vel: 0.044 }), strip({ dry: 0, reverb: 1 })),
      // the harp rolls up the chord and half-way back down, twice to the chord
      T('HARP', 'h', S.pluck('triangle', 2600, 2.2), rule({ pat: 'xooooo', seq: [0, 1, 2, 3, 4, 5, 4, 3, 2, 3, 2, 1], vel: 0.088, hi: 1.15, lo: 0.8, pan: 'wave', panRate: 0.52, width: 0.6 }), ECHO()),
      T('GLASS BELLS', 'l', S.bell(5, 3.01, 0.16), rule({ mode: 'walk', pat: P(24, [0, 9, 12, 21]), chance: 0.75, from: 1, to: 5, shift: 12, vel: 0.075 }), BOTH()),
      WIND(24, 0.02),
    ],
  }),
  // ------------------------------------------------------------ battle
  song({
    name: 'RED ALERT', group: 'battle', about: 'Driving and hard: a pounding beat, a bass that never lets up, brass stabs.',
    step: 0.125, steps: 32, gain: 0.86, echo: [3, 0.3], reverb: [1.8, 0.25],
    plan: ['b', 'kb', 'kbh', 'kbsh', 'kbsha', 'kbshax', 'kbshl', 'kbshlx', 'ba', 'kbsa', 'kbshx', 'kbshxl', 'kbshal', 'kbshalx', 'kbshx', 'kh'],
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
    parts: [
      T('CHORDS', '*', S.pad('sawtooth', 9, 0.4, 1), wholeChord(32, { mode: 'chord', seq: [], vel: 0.04 }), CHORDS(1600, 500)),
      T('KICK', 'k', S.kick(), drum({ pat: 'x...', note: KICK, vel: 0.28 })),
      T('SNARE', 's', S.snare(), drum({ pat: '....x.......x..o', note: SNARE, vel: 0.34 }), strip({ reverb: 0.35 })),
      T('HATS', 'h', S.tick(), drum({ pat: 'ooxo', vel: 0.06, lo: 0.417 }), ROOM()),
      T('BASS', 'b', S.growl(), rule({ mode: 'bass', pat: 'xooo', offs: [0, 0, 12, 0, 0, 12, 0, 0, 0, 0, 12, 0, 0, 12, 7, 12], gate: 0.7, vel: 0.105, lo: 0.714 })),
      T('ARPEGGIO', 'a', S.pluck('square', 2600, 0.25), rule({ seq: [0, 2, 4, 2, 1, 3, 5, 3], vel: 0.065, pan: 'alt', width: 0.6 }), ECHO()),
      T('BRASS STABS', 'x', S.brass(), rule({ mode: 'chord', seq: [], pat: 'x.....x.....x...x.....x.....o...', shift: 12, len: [1.5], vel: 0.06 }), ROOM()),
      T('TUNE', 'l', S.lead('sawtooth', 2600), rule({ mode: 'tune', shift: 12, gate: 0.9, vel: 0.075, tunes: [[[0, 3, 6], [6, 2, 2], [8, 4, 8], [16, 5, 6], [22, 4, 2], [24, 3, 8]], [[0, 4, 4], [4, 5, 4], [8, 3, 8], [16, 2, 6], [22, 3, 2], [24, 4, 8]]] }), BOTH()),
    ],
  }),
  song({
    name: 'DOGFIGHT', group: 'battle', about: 'Fast and brave, like an old arcade game: galloping bass, racing arpeggios, a hero\'s tune.',
    step: 0.107, steps: 32, gain: 0.88, echo: [3, 0.25], reverb: [1.2, 0.18],
    plan: ['ba', 'kba', 'kbsa', 'kbsha', 'kbsh', 'kbsha', 'kbsha', 'kbshaf', 'kbshl', 'kbshl', 'kbshal', 'kbshal', 'kbshl', 'kbshl', 'kbshal', 'kbshalf'],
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
    parts: [
      T('CHORDS', '*', S.pad('square', 6, 0.2, 0.6), wholeChord(32, { mode: 'chord', seq: [], vel: 0.03 }), CHORDS(2000, 500)),
      T('KICK', 'k', S.kick(), drum({ pat: 'x...', note: KICK, vel: 0.32 })),
      T('SNARE', 's!f', S.snare(), drum({ pat: '....x.......x...', note: SNARE, vel: 0.32 }), strip({ reverb: 0.35 })),
      // (a snare roll into the next chord)
      T('SNARE WITH ROLL', 'sf', S.snare(), drum({ pat: '....x.......x.......x.......xoxx', note: SNARE, vel: 0.32 }), strip({ reverb: 0.35 })),
      T('HATS', 'h', S.tick(), drum({ pat: '..x.', vel: 0.055 }), ROOM()),
      T('GALLOPING BASS', 'b', S.thump(), rule({ mode: 'bass', pat: 'x.xo', offs: [0, 0, 0, 0, 12, 0], vel: 0.13 })),
      T('ARPEGGIO', 'a', S.pluck('square', 3000, 0.18), rule({ pat: 'xooo', seq: [0, 1, 2, 3, 4, 3, 2, 1], vel: 0.06, hi: 1.1, lo: 0.8, pan: 'alt', width: 0.55 }), ECHO()),
      T('TUNE', 'l', S.lead('square', 2600), rule({ mode: 'tune', gate: 0.85, vel: 0.07, tunes: DOGFIGHT_TUNE }), BOTH()),
    ],
  }),
  song({
    name: 'IRON TIDE', group: 'battle', about: 'A slow, heavy march: war drums, a growling bass, big brass chords.',
    step: 0.17, steps: 32, gain: 0.72, echo: [4, 0.3], reverb: [3.2, 0.4],
    plan: ['d', 'dg', 'dgt', 'dgr', 'dgsr', 'dgsrl', 'dgsrl', 'dgstr', 'g', 'dg', 'dgsr', 'dgsrl', 'dgsrtl', 'dgsrtl', 'dsr', 'd'],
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
    parts: [
      T('CHORDS', '*', S.pad('sawtooth', 10, 1.2, 2), wholeChord(32, { mode: 'chord', seq: [], vel: 0.05 }), CHORDS(800, 300)),
      T('DEEP BASS', '*', S.bass(), wholeChord(32, { mode: 'bass', vel: 0.025, gate: 0.724 })),
      T('WAR DRUM', 'd', S.tom(), drum({ pat: 'x..x..x.o..x..xo', note: 38, vel: 0.2 }), ROOM()),
      T('HIGH DRUM', 'd', S.tom(), drum({ pat: '......x......x..', note: 45, vel: 0.11 }), ROOM()),
      T('KICK', 'd', S.kick(), drum({ pat: 'x.......', note: KICK_LOW, vel: 0.32 })),
      T('SNARE', 's', S.snare(), drum({ pat: '....x..o....x.oo', note: SNARE, vel: 0.3 }), strip({ reverb: 0.35 })),
      T('TAP', 't', S.tick(), drum({ pat: 'o.x.', vel: 0.03, lo: 0.5 }), ROOM()),
      T('GROWLING BASS', 'g', S.growl(520), rule({ mode: 'bass', pat: P(32, [0, 8, 16]), len: [6, 6, 13], vel: 0.08 })),
      T('BRASS CHORDS', 'r', S.brass(), rule({ mode: 'chord', seq: [], pat: P(32, [0, 16]), shift: 12, len: [11, 13], vel: 0.055 }), ROOM()),
      T('HORN TUNE', 'l', S.brass(), rule({ mode: 'tune', gate: 0.9, vel: 0.14, tunes: [[[4, 0, 4], [8, 1, 4], [12, 2, 4], [16, 3, 12]], [[0, 3, 8], [8, 2, 4], [12, 1, 4], [16, 0, 12]]] }), ROOM()),
      WIND(32, 0.01),
    ],
  }),
  song({
    name: 'LAST STAND', group: 'battle', about: 'Urgent, in an uneven seven-beat: sawing strings, shaking violins, a tune that keeps climbing.',
    step: 0.115, steps: 28, gain: 1.1, echo: [3, 0.3], reverb: [1.6, 0.25],
    plan: ['o', 'ok', 'okh', 'okhb', 'okhbs', 'okhbst', 'okhbsl', 'okhbslx', 'ot', 'okb', 'okhbs', 'okhbsx', 'okhbstl', 'okhbstlx', 'okhbsx', 'ob'],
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
    parts: [
      T('CHORDS', '*', S.pad('sawtooth', 9, 0.4, 0.8), wholeChord(28, { mode: 'chord', seq: [], vel: 0.028 }), CHORDS(1400, 400)),
      // (a bar of seven: two, two and three)
      T('SAWING STRINGS', 'o', S.pluck('sawtooth', 1800, 0.14), rule({ pat: 'xoooxoooxooooo', seq: [0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 3, 2, 1, 2], shift: -12, vel: 0.1, hi: 1.25, lo: 0.8, pan: 'alt', width: 0.5 }), ECHO()),
      T('KICK', 'k', S.kick(), drum({ pat: 'x.......x.o...', note: KICK, vel: 0.28 })),
      T('SNARE', 's', S.snare(), drum({ pat: '....x......x..', note: SNARE, vel: 0.32 }), strip({ reverb: 0.35 })),
      T('HATS', 'h', S.tick(), drum({ pat: 'x.o.o.o.o.o.o.', vel: 0.055, lo: 0.545 }), ROOM()),
      T('BASS', 'b', S.growl(), rule({ mode: 'bass', pat: 'x...x...x.....', len: [3, 3, 5], offs: [0, 0, 0, 0, 0, 12], vel: 0.085 })),
      T('SHAKING VIOLINS', 't', S.trem(9, 0.97), wholeChord(28, { seq: [4], shift: 12, vel: 0.035 }), ROOM()),
      T('SECOND VIOLINS', 't', S.trem(9, 0.97), wholeChord(28, { seq: [5], shift: 12, vel: 0.028 }), ROOM()),
      // (the tune climbs the chord in one chord and comes back down in the next)
      T('TUNE', 'l', S.lead('sawtooth', 2400), rule({ mode: 'tune', shift: 12, vel: 0.075, tunes: [[[0, 2, 7], [8, 3, 5], [14, 4, 7], [22, 5, 5]], [[0, 5, 7], [8, 4, 5], [14, 3, 7], [22, 2, 5]]] }), BOTH()),
      T('BRASS STABS', 'x', S.brass(), rule({ mode: 'chord', seq: [], pat: P(28, [14, 22]), shift: 12, len: [2], vel: 0.06 }), ROOM()),
    ],
  }),
  // ------------------------------------------------------------ a peaceful planet
  song({
    name: 'MEADOW', group: 'planet', about: 'A green world on a mild day: a thumb piano in waltz time, a flute tune, small creatures calling.',
    step: 0.3, steps: 24, gain: 0.94, echo: [2, 0.35], reverb: [3, 0.45],
    plan: ['c', 'mc', 'mc', 'mpc', 'mpf', 'mpfc', 'mpf', 'mpfc', 'pc', 'mp', 'mpc', 'mpf', 'mpfc', 'mpf', 'mpfc', 'pc'],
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
    parts: [
      T('CHORDS', '*', S.pad('triangle', 6, 2.88), wholeChord(24, { mode: 'chord', seq: [], vel: 0.05 }), CHORDS(1400, 450)),
      T('BASS', '*', S.bass(), wholeChord(24, { mode: 'bass', vel: 0.05, gate: 0.792 })),
      T('THUMB PIANO', 'm', S.bell(0.9, 4, 0.15), rule({ pat: 'xooooo', seq: [0, 2, 4, 2, 3, 2, 0, 2, 5, 2, 4, 2], vel: 0.07, hi: 1.2, lo: 0.8 }), BOTH()),
      T('LOW NOTE', 'p', S.pluck('triangle', 1200, 1.2), rule({ mode: 'bass', pat: 'x.....', shift: 12, vel: 0.05 }), ECHO()),
      T('FLUTE', 'f', S.flute(), rule({ mode: 'tune', gate: 0.9, vel: 0.06, tunes: MEADOW_TUNE }), BOTH()),
      T('CREATURES', 'c', S.chirp(), rule({ mode: 'free', chance: 0.06, from: 96.9, to: 106.3, burst: [2, 4], burstJitter: 2.6, loose: 1, vel: 0.025, pan: 'random', width: 0.8 }), BOTH()),
      WIND(24, 0.03),
    ],
  }),
  song({
    name: 'TIDEPOOLS', group: 'planet', about: 'By the water: notes lapping like small waves, the wash of the sea, drops falling into pools.',
    step: 0.42, steps: 20, gain: 0.79, echo: [3, 0.55], reverb: [5, 0.6],
    plan: ['s', 'ws', 'wsd', 'wdb', 'wsdb', 'sdg', 'wsd', 'wdbs'],
    chords: [
      { bass: 38, pad: [50, 57, 61, 66], tones: [62, 66, 68, 69, 73, 78] }, // D major 7 with a sharp 11th
      { bass: 38, pad: [52, 56, 59, 64], tones: [59, 64, 68, 71, 76, 80] }, // E over D
      { bass: 35, pad: [47, 54, 57, 61], tones: [61, 62, 66, 69, 73, 78] }, // B minor 9
      { bass: 33, pad: [52, 57, 61, 64, 68], tones: [61, 64, 69, 73, 76, 80] }, // A major 7
    ],
    parts: [
      T('CHORDS', '*', S.pad('triangle', 6, 3.36), wholeChord(20, { mode: 'chord', seq: [], vel: 0.06 }), CHORDS(1500, 500)),
      T('BASS', '*', S.bass(), wholeChord(20, { mode: 'bass', vel: 0.045, gate: 0.821 })),
      T('THE SEA', 's', S.air(1800, 2.73), drum({ pat: P(20, [0]), vel: 0.07 }), strip({ dry: 0, reverb: 1 })),
      // five steps to a wave, three of them sounded; each wave starts one note further up the chord
      T('LAPPING NOTES', 'w', S.pluck('triangle', 1600, 2.5), rule({ pat: 'x.xx.', seq: [0, 4, 3], climb: 1, vel: 0.08, pan: 'wave', panRate: 0.9, width: 0.6 }), ECHO()),
      T('WATER DROPS', 'd', S.drip(), rule({ mode: 'free', chance: 0.12, from: 77, to: 90.2, loose: 1, vel: 0.035, pan: 'random', width: 0.8 }), BOTH()),
      T('HIGH BELLS', 'b', S.bell(5), rule({ mode: 'random', pat: P(20, [7, 16]), chance: 0.7, from: 3, to: 5, shift: 12, vel: 0.05 }), BOTH()),
      T('CALL UNDER WATER', 'g', S.glide(6), rule({ mode: 'random', pat: P(20, [5]), from: 0, to: 2, shift: -12, slide: [-5, -3, 4], len: [7.86], vel: 0.08 }), FAR()),
      WIND(20, 0.03),
    ],
  }),
  song({
    name: 'DUNE WALK', group: 'planet', about: 'Walking over warm sand: a hand drum and shaker, a plucked riff, a wandering flute.',
    step: 0.26, steps: 32, gain: 1.48, echo: [3, 0.35], reverb: [2.6, 0.35],
    plan: ['d', 'du', 'dub', 'dub', 'dubf', 'dubf', 'dub', 'uf', 'd', 'dub', 'dubf', 'dubf', 'dub', 'dubf', 'ub', 'd'],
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
    parts: [
      T('CHORDS', '*', S.pad('sawtooth', 8, 3.33), wholeChord(32, { mode: 'chord', seq: [], vel: 0.035 }), CHORDS(1000, 350)),
      T('DEEP BASS', '*', S.bass(), wholeChord(32, { mode: 'bass', vel: 0.03, gate: 0.82 })),
      T('HAND DRUM', 'd', S.tom(), drum({ pat: 'x..x..o.x..x.o..', note: 45, vel: 0.13 }), ROOM()),
      T('HIGH DRUM', 'd', S.tom(), drum({ pat: '....x.....x...x.', note: 57, vel: 0.06 }), ROOM()),
      T('SHAKER', 'd', S.tick(0.11, 4500), drum({ pat: 'o.x.', vel: 0.022, lo: 0.545 }), ROOM()),
      T('PLUCKED RIFF', 'u', S.pluck('triangle', 1800, 0.7), rule({ pat: P(16, [0, 3, 6, 8, 11, 14]), seq: [0, 2, 3, 2, 4, 1], vel: 0.09, pan: 'alt', width: 0.3 }), ECHO()),
      T('BASS', 'b', S.thump(), rule({ mode: 'bass', pat: 'x.....o.x.....o.', vel: 0.13 })),
      // the flute wanders up and down the chord, with a quick neighbour note before each long one
      T('FLUTE', 'f', S.flute(), rule({ mode: 'walk', pat: P(32, [0, 3, 4, 10, 12, 16]), len: [3, 1, 5, 2, 4, 12], gate: 0.9, home: [1, 3], walk: [-1, 1, 1, -1, 2, -2], shift: 12, vel: 0.05 }), BOTH()),
      WIND(32, 0.035),
    ],
  }),
  song({
    name: 'FIRST LIGHT', group: 'planet', about: 'The first morning on a new world: piano-like broken chords and a clear, hopeful tune.',
    step: 0.33, steps: 16, gain: 1.24, echo: [2, 0.3], reverb: [3.5, 0.45],
    plan: ['', 'p', 'p', 'p', 'pm', 'pm', 'pm', 'pm', 'pmv', 'pmv', 'pmv', 'pmv', 'pmv', 'pmv', 'pm', 'p'],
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
    parts: [
      T('STRINGS', '*', S.pad('sawtooth', 13, 2, 4), wholeChord(16, { mode: 'chord', seq: [], vel: 0.04 }), CHORDS(1300, 450)),
      T('BASS', '*', S.bass(), wholeChord(16, { mode: 'bass', vel: 0.05, gate: 0.716 })),
      T('BROKEN CHORDS', 'p', S.pluck('triangle', 3000, 1.8), rule({ pat: 'xooo', seq: [0, 2, 3, 2, 4, 2, 3, 2], shift: -12, vel: 0.075, hi: 1.1, lo: 0.8, pan: 'alt', width: 0.25 }), ECHO()),
      T('TUNE', 'm', S.pluck('triangle', 3400, 2.6), rule({ mode: 'tune', vel: 0.066, tunes: FIRST_LIGHT_TUNE }), ECHO({ pan: 0.1 })),
      T('TUNE, A BELL ABOVE', 'm', S.bell(2.5), rule({ mode: 'tune', shift: 12, vel: 0.018, tunes: FIRST_LIGHT_TUNE }), BOTH()),
      // (a voice sings the longer notes of the tune along)
      T('VOICE', 'v', S.lead(), rule({ mode: 'tune', shift: -12, gate: 0.9, vel: 0.035, tunes: FIRST_LIGHT_TUNE.map((c) => c.filter((n) => n[2] > 1)) }), BOTH()),
      WIND(16, 0.015),
    ],
  }),
  // ------------------------------------------------------------ dark and unknown ground
  song({
    name: 'THE DEEP', group: 'dark', about: 'A long way underground: a low drone that never moves, far-off gongs, slow low notes, dripping water.',
    step: 0.6, steps: 32, gain: 1.13, echo: [2.5, 0.6], reverb: [7, 0.7],
    plan: ['d', 'dn', 'dgr', 'dnw', 'dg', 'dnr', 'dgw', 'nr'],
    chords: [
      { bass: 36, pad: [36, 43, 48, 51], tones: [48, 51, 54, 55, 58, 61] }, // C minor, with the notes that do not belong
      { bass: 36, pad: [36, 44, 48, 53], tones: [48, 53, 56, 60, 61, 65] }, // F minor over C
      { bass: 35, pad: [35, 42, 47, 50], tones: [47, 50, 54, 57, 59, 62] }, // down a half step: B minor
      { bass: 36, pad: [36, 42, 48, 51], tones: [48, 51, 54, 57, 60, 63] }, // C diminished
    ],
    parts: [
      T('DRONE', '*', S.pad('sawtooth', 12), wholeChord(32, { mode: 'chord', seq: [], vel: 0.05 }), CHORDS(700, 220)),
      T('BASS', '*', S.bass(), wholeChord(32, { mode: 'bass', vel: 0.045, gate: 0.922 })),
      T('WATER DROPS', 'd', S.drip(), rule({ mode: 'free', chance: 0.08, from: 77, to: 90.2, loose: 1, vel: 0.055, pan: 'random', width: 0.9 }), BOTH()),
      // a low note, and often the one a half step above it straight after
      T('SLOW LOW NOTES', 'n', S.pluck('triangle', 900, 4), rule({ mode: 'random', pat: P(32, [4, 14, 22]), chance: 0.7, from: 0, to: 3, shift: -12, vel: 0.14, again: 0.5, againShift: 1, againAfter: 1.5, againLevel: 0.714, pan: 'alt', width: 0.2 }), ECHO()),
      T('GONG', 'g', S.bell(7, 2.76, 0.5), rule({ mode: 'random', pat: P(32, [8]), from: 0, to: 2, shift: -12, vel: 0.13 }), BOTH()),
      T('RUMBLE FROM BELOW', 'r', S.rumble(2.88, 4.32), drum({ pat: P(32, [16]), vel: 0.9 })),
      T('FAR WAIL', 'w', S.glide(8), rule({ mode: 'random', pat: P(32, [20]), from: 3, to: 5, shift: 12, slide: [-1], len: [7.33], vel: 0.07 }), FAR()),
      WIND(32, 0.05),
    ],
  }),
  song({
    name: 'OLD SECRETS', group: 'dark', about: 'An old place hiding something: a broken music box, a ticking clock, a slow heartbeat.',
    step: 0.4, steps: 24, gain: 1.06, echo: [3, 0.5], reverb: [5.5, 0.6],
    plan: ['c', 'cm', 'cmh', 'mhe', 'cmp', 'cmhp', 'mhe', 'ch'],
    chords: [
      { bass: 45, pad: [57, 60, 64, 71], tones: [69, 72, 76, 77, 80, 81] }, // A minor, with the notes of the harmonic scale
      { bass: 45, pad: [57, 62, 65, 71], tones: [69, 71, 74, 77, 80, 81] }, // D minor 6 over A
      { bass: 41, pad: [53, 57, 60, 63], tones: [65, 69, 72, 75, 77, 81] }, // F with a note that does not belong
      { bass: 40, pad: [52, 56, 62, 65], tones: [64, 68, 71, 74, 77, 80] }, // E 7 with a flat 9th
    ],
    parts: [
      T('CHORDS', '*', S.pad('triangle', 10, 3.84), wholeChord(24, { mode: 'chord', seq: [], vel: 0.045 }), CHORDS(900, 300)),
      T('BASS', '*', S.bass(), wholeChord(24, { mode: 'bass', vel: 0.035, gate: 0.844 })),
      T('CLOCK: TICK', 'c', S.tick(0.03, 3200), drum({ pat: 'x...', vel: 0.04 }), ROOM()),
      T('CLOCK: TOCK', 'c', S.tick(0.03, 2200), drum({ pat: '..x.', vel: 0.04 }), ROOM()),
      // (one note of it is missing, and now and then another)
      T('MUSIC BOX', 'm', S.bell(1.6, 3, 0.3), rule({ pat: P(24, [0, 3, 6, 9, 12, 18, 21]), chance: 0.88, seq: [0, 2, 4, 3, 5, 1, 4], shift: 12, vel: 0.08 }), BOTH()),
      T('HEARTBEAT', 'h', S.kick(), drum({ pat: 'x.o.........', note: HEART, vel: 0.32, lo: 0.69 })),
      T('SOMETHING SLIDING UP', 'e', S.glide(6), rule({ mode: 'random', pat: P(24, [12]), from: 2, to: 4, shift: 12, slide: [6], len: [8.25], vel: 0.055 }), FAR()),
      T('LOW ANSWER', 'p', S.pluck('triangle', 1000, 3), rule({ mode: 'bass', pat: P(24, [20, 21]), offs: [13, 12], vel: 0.085 }), ECHO()),
      WIND(24, 0.03),
    ],
  }),
  // ------------------------------------------------------------ immediate danger
  song({
    name: 'HUNTED', group: 'danger', about: 'Something is after you: a racing heartbeat, a low figure going round and round, strings climbing step by step.',
    step: 0.14, steps: 32, gain: 1.29, echo: [3, 0.35], reverb: [2.2, 0.3],
    plan: ['h', 'ho', 'hok', 'hokt', 'hokts', 'hoktsr', 'hoktsx', 'hoktsrx', 'ht', 'hok', 'hokts', 'hoktsr', 'hoktsx', 'hoktsrx', 'hoktsrx', 'hr'],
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
    parts: [
      T('CHORDS', '*', S.pad('sawtooth', 12, 0.8, 1.5), wholeChord(32, { mode: 'chord', seq: [], vel: 0.04 }), CHORDS(700, 250)),
      T('HEARTBEAT', 'h', S.kick(), drum({ pat: 'x.o.....', note: KICK_LOW, vel: 0.36, lo: 0.694 })),
      T('LOW FIGURE', 'o', S.pluck('sawtooth', 900, 0.16), rule({ mode: 'bass', pat: 'xooo', shift: 12, offs: [0, 0, 3, 0, 0, 7, 0, 6], vel: 0.085, hi: 1.15, lo: 0.8 }), ECHO()),
      T('TICKING', 'k', S.tick(), drum({ pat: 'xooo', vel: 0.04, lo: 0.45 }), ROOM()),
      // (two notes a half step apart)
      T('SHAKING STRINGS', 't', S.trem(9), wholeChord(32, { seq: [4], shift: 12, vel: 0.04 }), ROOM()),
      T('STRINGS, A HALF STEP UP', 't', S.trem(9.5), wholeChord(32, { seq: [4], shift: 13, vel: 0.03 }), ROOM()),
      T('SNARE', 's', S.snare(), drum({ pat: '............x...............x.oo', note: SNARE, vel: 0.3 }), strip({ reverb: 0.35 })),
      T('RISING WAIL', 'r', S.glide(4.48), rule({ pat: P(32, [0]), seq: [3], shift: 12, slide: [12], len: [17.6], vel: 0.09 }), FAR()),
      T('LOW BRASS', 'x', S.brass(), rule({ mode: 'bass', pat: P(32, [0]), stack: [12, 18, 24], len: [3], vel: 0.08 }), ROOM()),
      WIND(32, 0.01),
    ],
  }),
  song({
    name: 'RUN!', group: 'danger', about: 'Run: drums that will not stop, an alarm going off, a bass at full speed.',
    step: 0.115, steps: 16, gain: 0.83, echo: [3, 0.25], reverb: [1.4, 0.2],
    plan: ['dk', 'dkb', 'dkbh', 'dkbhs', 'dkbhsa', 'dkbhsx', 'dkbhsax', 'dkbhsl', 'db', 'dkb', 'dkbhsa', 'dkbhsx', 'dkbhsxl', 'dkbhsal', 'dkbhsax', 'dk'],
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
    parts: [
      T('CHORDS', '*', S.pad('sawtooth', 10, 0.3, 0.6), wholeChord(16, { mode: 'chord', seq: [], vel: 0.04 }), CHORDS(1200, 300)),
      T('RUNNING DRUM', 'd', S.tom(), drum({ pat: 'x.x.x.x.x.x.xx..', note: 41, vel: 0.11 }), ROOM()),
      T('HIGH DRUM', 'd', S.tom(), drum({ pat: '...x...x...x..xx', note: 48, vel: 0.08 }), ROOM()),
      T('KICK', 'k', S.kick(), drum({ pat: 'x...', note: KICK, vel: 0.28 })),
      T('SNARE', 's', S.snare(), drum({ pat: '....x...', note: SNARE, vel: 0.32 }), strip({ reverb: 0.35 })),
      T('HATS', 'h', S.tick(), drum({ pat: 'xo', vel: 0.05, lo: 0.6 }), ROOM()),
      T('BASS', 'b', S.growl(), rule({ mode: 'bass', pat: 'x.', offs: [0, 0, 0, 12], len: [1.4], vel: 0.085 })),
      // (two notes a half step apart, going from side to side)
      T('ALARM', 'a', S.pluck('square', 3500, 0.2), rule({ pat: 'x.', seq: [4], offs: [0, 1], vel: 0.07, pan: 'alt', width: 0.6 }), ECHO()),
      T('BRASS STABS', 'x', S.brass(), rule({ mode: 'chord', seq: [], pat: 'x..x..x.........', shift: 12, vel: 0.065 }), ROOM()),
      T('RUN OF NOTES', 'l', S.pluck('sawtooth', 2800, 0.15), rule({ seq: [0, 1, 2, 3, 4, 5, 4, 3, 2, 3, 4, 5, 4, 3, 2, 1], shift: 12, vel: 0.06, pan: 'wave', panRate: 0.8, width: 0.5 }), ECHO()),
    ],
  }),
];

/** What the studio changed in a song: settings of the song itself, its tracks in their new order (where tracks were added, removed or moved), and for a track whatever is different in it. */
export interface Tuned {
  song?: Partial<Omit<Song, 'tracks'>>;
  order?: string[];
  tracks?: Record<string, { arr?: string; mute?: boolean; voice?: Partial<Voice>; rule?: Partial<Rule>; mix?: Partial<Strip> }>;
}
/** a song with the studio's changes laid over it (a track the song did not have starts as an empty one) */
export function tune(base: Song, t?: Tuned): Song {
  if (!t) return base;
  const top = { ...base, ...t.song };
  const tracks = (t.order ?? base.tracks.map((x) => x.name)).map((name): Track => {
    const b = base.tracks.find((x) => x.name === name) ?? { name, mute: false, solo: false, arr: 'x'.repeat(top.sections), voice: voice(), rule: rule(), mix: strip() };
    const o = t.tracks?.[name];
    return o ? { ...b, arr: o.arr ?? b.arr, mute: o.mute ?? b.mute, voice: { ...b.voice, ...o.voice }, rule: { ...b.rule, ...o.rule }, mix: { ...b.mix, ...o.mix } } : b;
  });
  return { ...top, tracks };
}
/** the songs that come with the game (see allSongs for these with the player's own changes) */
export const SONGS: Song[] = WRITTEN.map((s) => tune(s, TUNED[s.name]));

// ---------------------------------------------------------------- the player's own versions
const KEY = 'pxldrifters-songs';
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const num = (v: unknown, or: number) => (typeof v === 'number' && isFinite(v) ? v : or);
const nums = (v: unknown, or: number[]) => (Array.isArray(v) ? v.map((x) => num(x, 0)) : or);
/**
 * Make sure a song from outside (the browser's storage, or a file) has everything the engine reads, so that one
 * saved by an older version of the page, or edited by hand, cannot stop the music. Returns null if it is no song.
 */
export function tidy(raw: unknown): Song | null {
  const s = raw as (Partial<Song> & { reverb?: Record<string, unknown> }) | null;
  if (!s || typeof s !== 'object' || !Array.isArray(s.tracks) || !Array.isArray(s.chords) || !s.chords.length) return null;
  const chords: Chord[] = s.chords.map((c) => ({ bass: num(c?.bass, 36), pad: nums(c?.pad, [48, 55, 60]), tones: nums(c?.tones, [60, 62, 64, 67, 69, 72]) }));
  for (const c of chords) { if (!c.pad.length) c.pad = [48]; if (!c.tones.length) c.tones = [60]; }
  const sections = Math.max(1, Math.min(64, Math.round(num(s.sections, 8))));
  // (a song from when the reverb was one room for the whole song: every track is given that room for its own)
  const lim = (v: unknown, or: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, num(v, or)));
  const o = s.reverb && typeof s.reverb === 'object' ? s.reverb : null;
  const was = !o ? null : o.level !== undefined || o.decay !== undefined
    ? { reverb: num(o.level, 0.3), room: num(o.room, 0.4), decay: num(o.decay, 3), pre: num(o.pre, 0), damp: num(o.damp, 0.2), lowCut: num(o.cut, 20), wide: num(o.width, 1), early: num(o.early, 0.3) }
    : oldReverb(lim(o.size, 3, 0.1, 12), lim(o.mix, 0.4, 0, 4));
  const tracks: Track[] = s.tracks.slice(0, 32).map((t, i) => {
    const v = { ...voice(), ...(t?.voice ?? {}) }, r = { ...rule(), ...(t?.rule ?? {}) };
    let m = { ...strip(), ...(t?.mix ?? {}) };
    if (was && t?.mix?.decay === undefined) m = inRoom(m, num(m.reverb, 0), was);
    Object.assign(m, { reverb: lim(m.reverb, 0, 0, 4), room: lim(m.room, 0.4, 0, 1), decay: lim(m.decay, 3, 0.1, 20), pre: lim(m.pre, 0, 0, 0.5), damp: lim(m.damp, 0.2, 0, 1), lowCut: lim(m.lowCut, 20, 10, 4000), wide: lim(m.wide, 1, 0, 1), early: lim(m.early, 0.3, 0, 1) });
    v.oscs = (Array.isArray(v.oscs) ? v.oscs : []).slice(0, 4).map((x) => ({ wave: (['sine', 'triangle', 'sawtooth', 'square'] as Wave[]).includes(x?.wave) ? x.wave : 'sine', semi: num(x?.semi, 0), cents: num(x?.cents, 0), level: num(x?.level, 1) }));
    for (const k of ['seq', 'offs', 'stack', 'walk', 'home', 'len', 'burst', 'slide'] as const) r[k] = nums(r[k], []);
    if (r.burst.length < 2) r.burst = [1, 1];
    r.pat = typeof r.pat === 'string' && r.pat ? r.pat : 'x';
    r.tunes = Array.isArray(r.tunes) ? r.tunes.map((c) => (Array.isArray(c) ? c.filter((n) => Array.isArray(n) && n.length >= 3).map((n) => [num(n[0], 0), num(n[1], 0), num(n[2], 1)] as Note) : [])) : [];
    const arr = (typeof t?.arr === 'string' ? t.arr : '').padEnd(sections, 'x').slice(0, sections);
    return { name: String(t?.name ?? 'TRACK ' + (i + 1)).slice(0, 28), mute: !!t?.mute, solo: !!t?.solo, arr, voice: v, rule: r, mix: m };
  });
  return {
    name: String(s.name ?? 'SONG').slice(0, 28), group: (['space', 'battle', 'planet', 'dark', 'danger'] as Group[]).includes(s.group as Group) ? s.group as Group : 'space', about: String(s.about ?? ''),
    step: Math.max(0.04, Math.min(2, num(s.step, 0.3))), steps: Math.max(1, Math.min(96, Math.round(num(s.steps, 16)))), sections, gain: Math.max(0, Math.min(4, num(s.gain, 1))),
    echo: { steps: num(s.echo?.steps, 2), back: num(s.echo?.back, 0.4), tone: num(s.echo?.tone, 1700), level: num(s.echo?.level, 0.5) },
    chords, tracks,
  };
}
/** what the player has saved in the studio, by song name */
export function savedSongs(): Record<string, Song> {
  const out: Record<string, Song> = {};
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    for (const k of Object.keys(all)) { const s = tidy(all[k]); if (s) out[s.name] = s; }
  } catch { /* no storage, or nothing readable in it: only the songs that come with the game */ }
  return out;
}
export function saveSong(s: Song): boolean {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    all[s.name] = s;
    localStorage.setItem(KEY, JSON.stringify(all));
    return true;
  } catch { return false; }
}
export function forgetSong(name: string) {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    delete all[name];
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch { /* nothing was saved */ }
}
/** a fresh copy of a song that comes with the game */
export const builtIn = (name: string): Song | null => { const s = SONGS.find((x) => x.name === name); return s ? copy(s) : null; };
/**
 * Every song there is to play: the ones that come with the game, each in the player's own version where one has
 * been saved in the studio, and after them any songs the player has made under a new name.
 */
export function allSongs(): Song[] {
  const mine = savedSongs();
  const list = SONGS.map((s) => mine[s.name] ?? copy(s));
  for (const k of Object.keys(mine)) if (!SONGS.some((s) => s.name === k)) list.push(mine[k]);
  return list;
}

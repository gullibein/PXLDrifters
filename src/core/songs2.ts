// More songs for every scene of the game (two each; one for battle). Unlike the first sixteen (songs.ts), these were written with the
// whole of the studio's mixer in mind: every track says which room it is in, and the bit crusher, the tape, the
// grains, the chorus, the auto-pan and the radio are part of how the pieces are meant to sound.
// (The bit crusher counts in fixed steps of loudness, so a quiet sound would fall through it: a track that is
// crushed is played loud into its strip, and turned down again by the strip's volume.)
import type { Song, Chord, Note, Strip, Voice } from './synth';
import { o, voice, rule, strip, S, P, KICK, KICK_LOW, HEART, SNARE, drum, wholeChord, T, room, piece } from './kit';

const C = (bass: number, pad: number[], tones: number[]): Chord => ({ bass, pad, tones });
/** held chords behind a filter that slowly opens and closes */
const pad = (cut: number, sweep: number, m: Partial<Strip>): Strip => strip({ fType: 'lowpass', cut, sweep, rate: 0.027, smooth: 1.7, ...m });
/** a breath of wind under everything, heard only from the room */
const AIR = (n: number, level: number, r: Partial<Strip>) => T('WIND', '*', S.wind(), wholeChord(n, { mode: 'note', vel: level }), strip({ dry: 0, reverb: 0.4, fType: 'bandpass', cut: 520, q: 1.4, sweep: 260, rate: 0.041, ...r }));
/** a short pure beep, as a machine makes */
const beep = (): Voice => voice({ oscs: [o('sine')], a: 0.004, s: 1, r: 0.02 });
/** a sound nobody hears for itself: it only opens the squelch of a radio, so that the radio's noise comes and goes with it */
const carrier = (n: number, at: number[] = [0], len = 0) => wholeChord(n, { mode: 'note', pat: P(n, at), len: [len], vel: 0.004, gate: 0.9 });
/** the record a piece is played off: nothing of its own to hear, only its dust and scratches coming round, the hiss of the groove and the rumble, from the first chord to the last */
const RECORD = (n: number, m: Pick<Strip, 'dust' | 'pops' | 'tickVol' | 'groove' | 'rumble' | 'lofi'>) => T('RECORD', '*', beep(), wholeChord(n, { mode: 'note', note: 12, vel: 0.00002 }), strip(m));
/** noise for short bursts: it is there at once */
const key = (): Voice => voice({ oscs: [], noise: 1, a: 0.02, s: 1, r: 0.1 });

const LONG_WAVE_TUNE: Note[][] = [
  [[0, 4, 6], [6, 3, 2], [8, 2, 10], [20, 3, 4], [24, 5, 8]],
  [[0, 5, 6], [6, 4, 2], [8, 3, 12], [22, 2, 2], [24, 3, 8]],
  [[0, 3, 4], [4, 4, 4], [8, 5, 10], [20, 4, 4], [24, 3, 8]],
  [[0, 3, 8], [8, 2, 4], [12, 1, 4], [16, 3, 14]],
  [[0, 5, 6], [6, 4, 2], [8, 3, 8], [16, 2, 6], [24, 3, 8]],
  [[0, 4, 4], [4, 3, 4], [8, 2, 8], [16, 1, 4], [20, 2, 4], [24, 3, 8]],
  [[0, 3, 6], [6, 4, 2], [8, 5, 12], [24, 4, 8]],
  [[0, 3, 12], [12, 2, 4], [16, 1, 16]],
];
const BROADSIDE_TUNE: Note[][] = [
  [[0, 3, 3], [3, 2, 3], [6, 3, 2], [8, 4, 6], [14, 3, 2], [16, 2, 8], [24, 1, 4], [28, 2, 4]],
  [[0, 4, 3], [3, 3, 3], [6, 4, 2], [8, 5, 8], [16, 4, 4], [20, 3, 4], [24, 2, 8]],
  [[0, 2, 6], [6, 3, 2], [8, 4, 6], [14, 5, 2], [16, 4, 12], [28, 3, 4]],
  [[0, 5, 4], [4, 4, 4], [8, 3, 4], [12, 2, 4], [16, 3, 3], [19, 4, 3], [22, 5, 10]],
];
const NIGHT_WATCH_TUNE: Note[][] = [
  [[0, 2, 10], [12, 4, 4], [16, 3, 12]],
  [[0, 4, 8], [10, 3, 4], [16, 1, 14]],
  [[2, 1, 6], [8, 2, 6], [16, 4, 8], [26, 3, 6]],
  [[0, 4, 12], [14, 2, 2], [16, 1, 14]],
  [[0, 5, 6], [6, 4, 4], [12, 2, 4], [16, 1, 14]],
  [[0, 3, 8], [10, 4, 4], [16, 2, 12]],
  [[0, 4, 6], [6, 3, 2], [8, 2, 8], [20, 0, 10]],
  [[0, 1, 12], [16, 3, 14]],
];
const CLOUD_TUNE: Note[][] = [
  [[0, 4, 5], [5, 3, 3], [8, 2, 2], [10, 3, 8]],
  [[0, 3, 5], [5, 4, 3], [8, 5, 2], [10, 4, 8]],
  [[0, 4, 3], [3, 3, 2], [5, 2, 5], [10, 1, 4], [14, 2, 5]],
  [[0, 4, 8], [10, 3, 3], [13, 2, 6]],
  [[0, 2, 3], [3, 3, 2], [5, 4, 5], [10, 5, 5], [15, 4, 4]],
  [[0, 5, 5], [5, 4, 3], [8, 3, 2], [10, 2, 8]],
  [[0, 3, 3], [3, 4, 2], [5, 5, 5], [10, 4, 3], [13, 3, 6]],
  [[0, 3, 10], [10, 1, 8]],
];
const RIVER_TUNE: Note[][] = [
  [[0, 2, 4], [4, 3, 2], [6, 4, 6], [12, 3, 4], [16, 5, 8], [24, 4, 6]],
  [[0, 5, 6], [6, 4, 2], [8, 3, 8], [16, 2, 4], [20, 3, 4], [24, 1, 6]],
  [[0, 3, 4], [4, 4, 4], [8, 5, 6], [14, 4, 2], [16, 3, 12]],
  [[0, 3, 6], [6, 2, 2], [8, 1, 8], [16, 2, 4], [20, 3, 4], [24, 4, 6]],
  [[0, 2, 4], [4, 3, 2], [6, 4, 6], [12, 5, 4], [16, 4, 8], [24, 3, 6]],
  [[0, 5, 6], [6, 4, 2], [8, 3, 6], [14, 2, 2], [16, 3, 12]],
  [[0, 4, 4], [4, 5, 4], [8, 4, 4], [12, 3, 4], [16, 2, 8], [24, 3, 6]],
  [[0, 3, 8], [8, 2, 8], [16, 1, 14]],
];

export const MORE: Song[] = (() => {
  const list: Song[] = [];
  // ------------------------------------------------------------ space, orbit, stations
  {
    const HALL = room(0.8, 6.5, 0.35, 0.03, 140, 0.2);
    list.push(piece({
      name: 'LONG WAVE', group: 'space', about: 'A far-off station on the radio: a slow tune coming through the static, warm chords off an old tape, signals from who knows where.',
      step: 0.36, steps: 32, gain: 1, echo: [3, 0.45],
      plan: ['', 'p', 'pr', 'pr', 'prg', 'rg', 'n', 'pn', 'pr', 'prg', 'prg', 'g', 'pn', 'pr', 'rg', ''],
      chords: [
        C(33, [57, 61, 64, 68, 71], [64, 68, 69, 71, 73, 76]), // A major 9
        C(42, [54, 57, 61, 64, 71], [61, 64, 66, 69, 71, 73]), // F sharp minor 11
        C(38, [54, 57, 61, 68], [62, 66, 68, 69, 73, 78]), // D major 7 with a sharp 11th
        C(40, [52, 57, 59, 61, 66], [64, 66, 69, 71, 73, 76]), // E suspended, with a 6th
        C(37, [56, 59, 61, 64], [61, 64, 68, 71, 73, 76]), // C sharp minor 7
        C(35, [50, 54, 57, 61], [62, 66, 69, 71, 73, 78]), // B minor 9
        C(38, [54, 57, 61, 64], [62, 64, 66, 69, 73, 76]), // D major 9
        C(40, [52, 57, 59, 64], [64, 66, 69, 71, 76, 78]), // E suspended
      ],
      parts: [
        T('TAPE CHORDS', '*', S.pad('soft', 9, 4, 5), wholeChord(32, { mode: 'chord', seq: [], vel: 0.03 }), pad(820, 300, { reverb: 0.3, ...HALL, wow: 16, flutter: 4, chorus: 0.45 })),
        T('BASS', '*', S.bass(), wholeChord(32, { mode: 'bass', vel: 0.055, gate: 0.88 })),
        // the tune, as a small radio picks it up: thin (the static is one track only, BETWEEN STATIONS: it marks the whole piece as it is)
        T('RADIO TUNE', 'r', S.lead(), rule({ mode: 'tune', gate: 0.92, vel: 0.07, tunes: LONG_WAVE_TUNE }), strip({ vol: 1.4, pan: -0.15, echo: 0.5, reverb: 0.22, ...HALL, fType: 'bandpass', cut: 1100, q: 0.8 })),
        // (between stations: nothing but noise and a whistle, where the tune is away)
        T('BETWEEN STATIONS', 'n', S.wind(), carrier(32), strip({ pan: 0.2, reverb: 0.1, ...HALL, band: 0.7, hiss: 0.38, crackle: 0.3, whine: 0.4, drift: 1, squelch: 1 })),
        T('SIGNALS', 'n', beep(), rule({ pat: 'x.xx.x..xxx.x...', chance: 0.8, seq: [4], gate: 0.45, vel: 0.03 }), strip({ vol: 2.2, pan: 0.4, echo: 0.3, reverb: 0.1, ...HALL, fType: 'bandpass', cut: 1300, q: 1 })),
        T('PULSE', 'p', S.pluck(), rule({ pat: 'x..o..o.', seq: [0, 2, 4, 1, 3, 5, 2, 4, 3], vel: 0.1, hi: 1.15, lo: 0.8, fadeFrom: 0.4, fadeSteps: 10, pan: 'alt', width: 0.4 }), strip({ echo: 1, reverb: 0.12, ...HALL, chorus: 0.3 })),
        // glass bells, each one followed by a cloud of itself an octave up, going slowly round
        T('GLITTER', 'g', S.bell(5, 3.01, 0.16), rule({ mode: 'walk', pat: P(32, [2, 10, 18, 26]), chance: 0.7, shift: 12, vel: 0.08 }), strip({ echo: 0.8, reverb: 0.4, ...HALL, grain: 0.5, size: 0.16, spray: 0.9, pitch: 12, spin: 0.6, spinRate: 0.07 })),
        AIR(32, 0.018, HALL),
      ],
    }));
  }
  {
    const HALL = room(0.9, 7, 0.4, 0.04, 140, 0.15), CABIN = room(0.25, 1.4, 0.5, 0.005, 200, 0.5);
    list.push(piece({
      name: 'SLOW ORBIT', group: 'space', about: 'Going round a quiet world: a figure of glass notes that circles you once with every chord, the ship humming, its computers talking to themselves.',
      step: 0.3, steps: 30, gain: 1, echo: [2.5, 0.5],
      plan: ['', 'o', 'od', 'odg', 'odc', 'odcg', 'f', 'oc', 'odg', 'odcg', 'dgf', 'o'],
      chords: [
        C(39, [55, 58, 62, 65], [58, 62, 63, 65, 67, 70]), // E flat major 9
        C(36, [51, 55, 58, 65], [60, 63, 65, 67, 70, 72]), // C minor 11
        C(44, [51, 55, 60, 62], [60, 62, 63, 67, 68, 72]), // A flat major 7 with a sharp 11th
        C(34, [53, 58, 60, 62, 67], [58, 60, 62, 65, 67, 70]), // B flat 6 with a 9th
        C(43, [53, 58, 62, 69], [58, 62, 65, 67, 69, 74]), // G minor 9
        C(44, [51, 55, 58, 60], [60, 63, 67, 68, 70, 72]), // A flat major 9
        C(41, [51, 56, 60, 67], [60, 63, 65, 67, 68, 72]), // F minor 9
        C(34, [53, 58, 63, 65], [58, 63, 65, 68, 70, 75]), // B flat suspended
      ],
      parts: [
        T('CHORDS', '*', S.pad('triangle', 7, 3.5, 4.5), wholeChord(30, { mode: 'chord', seq: [], vel: 0.045 }), pad(1100, 400, { reverb: 0.3, ...HALL, chorus: 0.5 })),
        T('BASS', '*', S.bass(), wholeChord(30, { mode: 'bass', vel: 0.05, gate: 0.85 })),
        // (the ship: a low fifth that throbs, warmed up a little)
        T('SHIP HUM', '*', voice({ oscs: [o('sine'), o('sine', 0.4, 7)], a: 3, s: 1, r: 4, lfoRate: 0.7, trem: 0.5 }), wholeChord(30, { mode: 'bass', shift: 12, vel: 0.02 }), strip({ drive: 0.3, chorus: 0.4, reverb: 0.15, ...HALL })),
        // ten steps to the figure, three times to a chord; the auto-pan takes it once round in that time
        T('TURNING FIGURE', 'o', S.bell(1.6, 3, 0.2), rule({ pat: 'x..o.o..o.', seq: [0, 2, 4, 3, 1, 3, 5, 4, 2, 4, 3, 1], vel: 0.07, hi: 1.15, lo: 0.8 }), strip({ echo: 0.7, reverb: 0.25, ...HALL, spin: 0.85, spinRate: 0.111 })),
        T('DEEP PULSE', 'd', S.thump(), rule({ mode: 'bass', pat: 'x.........', vel: 0.11 }), strip({ drive: 0.15 })),
        T('COMPUTERS', 'c', S.pluck('square', 2400, 0.12), rule({ mode: 'random', pat: 'x.x..x.xx...x..', chance: 0.55, from: 2, to: 5, shift: 12, vel: 0.12, pan: 'random', width: 0.7 }), strip({ vol: 0.3, echo: 0.6, reverb: 0.3, ...CABIN, bits: 5, down: 7 })),
        T('GLASS TRAIL', 'g', S.bell(5, 3.01, 0.16), rule({ mode: 'walk', pat: P(30, [5, 15, 25]), chance: 0.75, shift: 12, vel: 0.075 }), strip({ echo: 0.8, reverb: 0.45, ...HALL, grain: 0.6, size: 0.2, spray: 1.2, pitch: 7 })),
        T('FAR CALL', 'f', S.glide(7), rule({ mode: 'random', pat: P(30, [10]), from: 0, to: 2, slide: [5, 7, -2], len: [9], vel: 0.07 }), strip({ dry: 0, echo: 0.8, reverb: 0.45, ...HALL, wow: 20 })),
        AIR(30, 0.02, HALL),
      ],
    }));
  }
  // Two pieces as off an old record: a beat that leans back (every second sixteenth falls late, the same for all the
  // tracks of the beat), sounds with their high end worn off and a little grit from a cheap sampler, tape wobble on
  // whatever is held, and the record itself crackling under all of it.
  {
    const HALL = room(0.8, 6, 0.45, 0.03, 160, 0.15), DEN = room(0.18, 0.8, 0.6, 0.004, 220, 0.5), SW = 0.3;
    list.push(piece({
      name: 'NIGHT WATCH', group: 'space', about: 'The quiet hours aboard, off a worn record: electric piano chords, a lazy beat that leans back, a round bass, and a thin tune like a signal from a long way off.',
      step: 0.2, steps: 32, gain: 1.4, echo: [3, 0.42, 1500, 0.5],
      plan: ['k', 'k', 'kbh', 'kbh', 'kbdh', 'kbdhp', 'kbdht', 'kbdht', 'kbdhs', 'kbdhsp', 'bdhts', 'bdht', 'kbdh', 'kbdhts', 'kbhp', 'ks'],
      chords: [
        C(38, [53, 57, 60, 64], [62, 65, 69, 72, 76, 77]), // D minor 9
        C(43, [53, 57, 59, 64], [62, 64, 67, 69, 71, 74]), // G 13
        C(36, [52, 55, 59, 62], [64, 67, 71, 72, 74, 76]), // C major 9
        C(33, [52, 55, 59, 60], [60, 64, 67, 69, 71, 72]), // A minor 9
        C(34, [53, 57, 60, 62], [62, 65, 69, 70, 72, 74]), // B flat major 9
        C(33, [52, 55, 57, 60], [60, 64, 67, 69, 72, 76]), // A minor 7
        C(43, [53, 57, 58, 62], [62, 65, 67, 69, 70, 74]), // G minor 9
        C(33, [52, 55, 57, 62], [62, 64, 67, 69, 74, 76]), // A 7 suspended
      ],
      parts: [
        T('WARM AIR', '*', S.pad('soft', 7, 3, 4), wholeChord(32, { mode: 'chord', seq: [], vel: 0.014 }), pad(800, 300, { reverb: 0.3, ...HALL, wow: 10, flutter: 2 })),
        // (the notes of a chord are struck a hair apart, as a hand does it)
        T('KEYS', 'k', S.keys(), rule({ mode: 'chord', seq: [], pat: P(32, [0, 16], [6, 22, 29]), vel: 0.07, lo: 0.7, loose: 0.12, swing: SW }), strip({ fType: 'lowpass', cut: 2000, wow: 12, flutter: 3, chorus: 0.25, bits: 12, down: 3, reverb: 0.2, ...DEN })),
        T('BASS', 'b', voice({ oscs: [o('sine'), o('triangle', 0.35, 12)], fType: 'lowpass', cut: 500, a: 0.012, d: 0.3, s: 0.8, r: 0.12 }), rule({ mode: 'bass', pat: P(32, [0, 10, 16], [7, 22, 27]), offs: [0, 12, 0, 0, 7, 12], len: [6, 2, 5, 5, 3, 3], gate: 0.9, vel: 0.08, lo: 0.75, swing: SW }), strip({ drive: 0.06 })),
        T('KICK', 'd', S.dustyKick(), drum({ pat: P(32, [0, 10, 16, 26], [7, 23]), note: KICK, vel: 0.28, lo: 0.6, swing: SW }), strip({ drive: 0.05, fType: 'lowpass', cut: 1800 })),
        T('SNARE', 'd', S.brush(), drum({ pat: P(32, [4, 12, 20, 28], [15, 31]), chanceLo: 0.45, note: SNARE, vel: 0.2, lo: 0.3, loose: 0.08, swing: SW }), strip({ fType: 'lowpass', cut: 3200, reverb: 0.25, ...DEN })),
        T('HATS', 'h', S.tick(0.05, 6000), drum({ pat: 'x.o.x.oox.o.x.o.x.o.x.o.x.oox.oo', chanceLo: 0.85, vel: 0.035, lo: 0.55, swing: SW }), strip({ pan: 0.25, reverb: 0.12, ...DEN })),
        T('FAR TUNE', 't', voice({ oscs: [o('sine'), o('triangle', 0.2)], a: 0.12, s: 1, r: 0.7, lfoRate: 5, lfoDelay: 0.3, vib: 0.008 }), rule({ mode: 'tune', tunes: NIGHT_WATCH_TUNE, shift: 12, vel: 0.036, gate: 0.95 }), strip({ dry: 0.5, echo: 0.7, reverb: 0.4, ...HALL, wow: 10 })),
        T('SPARKS', 's', S.pluck(), rule({ mode: 'random', pat: 'x..o..o.', chance: 0.35, chanceLo: 0.15, shift: 12, vel: 0.08, pan: 'random', width: 0.7, swing: SW }), strip({ dry: 0.6, echo: 0.9, reverb: 0.35, ...HALL })),
        T('SONAR', 'p', S.ping(), rule({ pat: P(32, [20]), seq: [2], shift: 12, vel: 0.06 }), strip({ dry: 0.25, echo: 0.8, reverb: 0.5, ...HALL })),
        RECORD(32, { dust: 0.5, pops: 0.3, tickVol: 0.4, groove: 0.3, rumble: 0.25, lofi: 0.3 }),
      ],
    }));
  }
  {
    const HALL = room(0.85, 6.5, 0.4, 0.035, 150, 0.15), DEN = room(0.2, 0.9, 0.6, 0.004, 220, 0.5), SW = 0.36;
    list.push(piece({
      name: 'STARDUST', group: 'space', about: 'Dust on the record and dust between the stars: a glass figure going round, a slow heavy beat half asleep, a choir off a tired tape, bells that answer each other across the dark.',
      step: 0.225, steps: 32, gain: 1.4, echo: [3, 0.45, 1600, 0.5],
      plan: ['', 'a', 'ab', 'abh', 'abdh', 'abdhs', 'abdhsl', 'abdhsl', 'bdhp', 'bdhpf', 'abdhs', 'abdhsl', 'abdhl', 'abdhsp', 'abh', 'ap'],
      chords: [
        C(35, [54, 57, 61, 62], [62, 66, 69, 71, 73, 78]), // B minor 9
        C(43, [54, 57, 59, 62], [62, 66, 67, 69, 71, 74]), // G major 9
        C(38, [54, 57, 61, 64], [62, 64, 66, 69, 73, 76]), // D major 9
        C(33, [52, 54, 59, 61], [61, 64, 66, 69, 71, 73]), // A 6 with a 9th
        C(40, [55, 59, 62, 66], [64, 66, 67, 71, 74, 76]), // E minor 9
        C(43, [54, 59, 61, 62], [62, 66, 67, 71, 73, 74]), // G major 7 with a sharp 11th
        C(42, [52, 57, 59, 61], [61, 64, 66, 69, 71, 73]), // F sharp minor 11
        C(42, [54, 59, 61, 64], [61, 64, 66, 71, 73, 76]), // F sharp 7 suspended
      ],
      parts: [
        T('TAPE CHOIR', '*', S.pad('soft', 9, 3, 4.5), wholeChord(32, { mode: 'chord', seq: [], vel: 0.02 }), pad(950, 350, { reverb: 0.35, ...HALL, wow: 16, flutter: 3, chorus: 0.4 })),
        // nine notes to the bar from a round of ten: the figure never comes out the same way twice running
        T('GLASS FIGURE', 'a', S.bell(1.1, 3, 0.18), rule({ pat: 'x.ox.ox.x.o.xo..', seq: [0, 2, 4, 3, 5, 4, 2, 3, 1, 2], vel: 0.105, hi: 1.1, lo: 0.7, swing: SW, pan: 'alt', width: 0.4 }), strip({ echo: 0.6, reverb: 0.25, ...HALL, bits: 10, down: 4 })),
        T('BASS', 'b', voice({ oscs: [o('sine'), o('triangle', 0.3, 12)], fType: 'lowpass', cut: 420, a: 0.015, d: 0.4, s: 0.75, r: 0.2 }), rule({ mode: 'bass', pat: P(32, [0, 16], [11, 14, 27]), offs: [0, 12, 7, 0, 7], len: [9, 2, 2, 9, 4], gate: 0.92, vel: 0.085, lo: 0.75, swing: SW }), strip({ drive: 0.08 })),
        T('KICK', 'd', S.dustyKick(), drum({ pat: P(32, [0, 10, 16, 26], [7, 21]), note: KICK_LOW, vel: 0.3, lo: 0.55, swing: SW }), strip({ drive: 0.05, fType: 'lowpass', cut: 1500 })),
        // the back beat comes once a bar only, a rim click with a brush under it
        T('RIM', 'd', S.rim(), drum({ pat: P(32, [8, 24], [15, 29]), chanceLo: 0.4, note: 70, vel: 0.1, lo: 0.4, loose: 0.06, swing: SW }), strip({ pan: -0.15, reverb: 0.3, ...DEN })),
        T('BRUSH', 'd', S.brush(), drum({ pat: P(32, [8, 24]), note: SNARE, vel: 0.11, loose: 0.1 }), strip({ fType: 'lowpass', cut: 2800, reverb: 0.3, ...DEN })),
        T('HATS', 'h', S.tick(0.04, 7000), drum({ pat: 'o.x.o.x.o.x.o.xo', chanceLo: 0.9, vel: 0.03, lo: 0.5, swing: SW }), strip({ pan: 0.3, reverb: 0.12, ...DEN })),
        T('SHAKER', 's', S.tick(0.11, 4500), drum({ pat: 'o.oxo.ox', vel: 0.016, lo: 0.6, swing: SW }), strip({ pan: -0.35, reverb: 0.12, ...DEN })),
        // a bell, and its answer an octave under it from the other side
        T('BELLS', 'l', S.bell(), rule({ mode: 'walk', pat: P(32, [4, 20]), chance: 0.85, shift: 12, vel: 0.075, pan: 'alt', width: 0.6, again: 0.6, againShift: -12, againAfter: 6, againLevel: 0.6 }), strip({ echo: 0.7, reverb: 0.45, ...HALL })),
        T('SONAR', 'p', S.ping(), rule({ pat: P(32, [12]), seq: [2], shift: 12, vel: 0.05 }), strip({ dry: 0.25, echo: 0.8, reverb: 0.5, ...HALL })),
        T('FAR CALL', 'f', S.glide(6), rule({ mode: 'random', pat: P(32, [8]), from: 0, to: 2, slide: [5, 7, -2], len: [12], vel: 0.05 }), strip({ dry: 0, echo: 0.8, reverb: 0.45, ...HALL, wow: 20 })),
        RECORD(32, { dust: 0.55, pops: 0.35, tickVol: 0.4, groove: 0.35, rumble: 0.3, lofi: 0.3 }),
      ],
    }));
  }
  // ------------------------------------------------------------ battle
  {
    const BAY = room(0.3, 1.5, 0.3, 0.005, 180, 0.4);
    list.push(piece({
      name: 'BROADSIDE', group: 'battle', about: 'All guns firing: a torn, wobbling bass, drums driven hard, a lead out of a broken arcade machine and the other ships calling.',
      step: 0.12, steps: 32, gain: 0.85, echo: [3, 0.3],
      plan: ['b', 'kb', 'kbh', 'kbhs', 'kbhsp', 'kbhspc', 'kbhspl', 'kbhsplf', 'bcg', 'kbsg', 'kbhsp', 'kbhspl', 'kbhsplg', 'kbhsplcf', 'kbhspg', 'kcf'],
      chords: [
        C(40, [52, 59, 64], [64, 67, 71, 76, 79, 83]), // E minor
        C(40, [52, 59, 64], [64, 67, 71, 74, 76, 79]), // E minor
        C(41, [53, 60, 65], [65, 69, 72, 77, 81, 84]), // F: a half step above
        C(43, [55, 62, 67], [62, 67, 71, 74, 79, 83]), // G
        C(40, [52, 59, 64], [64, 67, 71, 76, 79, 83]), // E minor
        C(36, [48, 55, 60], [64, 67, 72, 76, 79, 84]), // C
        C(38, [50, 57, 62], [62, 66, 69, 74, 78, 81]), // D
        C(35, [47, 54, 59], [63, 66, 71, 75, 78, 83]), // B
      ],
      parts: [
        T('CHORDS', '*', S.pad('sawtooth', 9, 0.4, 1), wholeChord(32, { mode: 'chord', seq: [], vel: 0.03 }), pad(1500, 500, { smooth: 0, reverb: 0.15, ...BAY, drive: 0.2 })),
        T('KICK', 'k', S.kick(), drum({ pat: 'x...x...x...x.x.', note: KICK, vel: 0.3 }), strip({ drive: 0.12 })),
        T('SNARE', 's', S.snare(), drum({ pat: '....x.......x...', note: SNARE, vel: 0.32 }), strip({ reverb: 0.15, ...BAY, drive: 0.2, bits: 9 })),
        T('HATS', 'h', S.tick(), drum({ pat: 'x.xoxox.', vel: 0.05, lo: 0.5 }), strip({ reverb: 0.08, ...BAY, bits: 7, down: 3, spin: 0.5, spinRate: 2.08 })),
        // (the bass is overdriven, behind a filter that opens and shuts twice a second)
        T('TORN BASS', 'b', S.growl(700), rule({ mode: 'bass', pat: 'x.xx.xx.x.xx.xxo', offs: [0, 0, 0, 12, 0, 0, 7, 0, 0, 12, 10], gate: 0.6, vel: 0.1, lo: 0.75 }), strip({ fType: 'lowpass', cut: 900, q: 4, sweep: 600, rate: 1.04, drive: 0.55 })),
        T('POWER CHORDS', 'p', voice({ ...S.pad('sawtooth', 8, 0.01, 0.12) }), rule({ mode: 'chord', seq: [], pat: 'x..x..x...x.x...', len: [2, 2, 3, 1.5, 3], gate: 0.8, vel: 0.028 }), strip({ fType: 'lowpass', cut: 2400, reverb: 0.12, ...BAY, drive: 0.7, chorus: 0.3 })),
        T('CRUSHED LEAD', 'l', S.lead('square', 3000), rule({ mode: 'tune', gate: 0.88, vel: 0.24, tunes: BROADSIDE_TUNE }), strip({ vol: 0.25, echo: 0.7, reverb: 0.15, ...BAY, bits: 4.5, down: 4, chorus: 0.25 })),
        T('GUNS', 'g', voice({ oscs: [o('sawtooth')], a: 0.002, d: 0.14, pFrom: 4, pTo: 0.5, pTime: 0.12 }), drum({ pat: P(32, [10, 11, 26, 27, 30]), chance: 0.7, note: 72, vel: 0.1, pan: 'random', width: 0.9 }), strip({ echo: 0.5, drive: 0.3, bits: 6 })),
        // the other ships, over a small loudspeaker
        T('RADIO CHATTER', 'c', beep(), rule({ mode: 'random', pat: 'x.x..xx.x...x.x.', chance: 0.6, from: 3, to: 5, gate: 0.5, vel: 0.035 }), strip({ vol: 2, pan: -0.5, fType: 'bandpass', cut: 1300, q: 1.2 })),
        T('TOM FILL', 'f', S.tom(), drum({ pat: P(32, [24, 26, 28, 29, 30, 31]), note: 50, offs: [0, -2, -4, -5, -7, -9], vel: 0.16 }), strip({ reverb: 0.15, ...BAY })),
      ],
    }));
  }
  // ------------------------------------------------------------ a peaceful planet
  {
    const SKY = room(0.75, 5, 0.3, 0.03, 160, 0.2);
    list.push(piece({
      name: 'CLOUD GARDEN', group: 'planet', about: 'High over a soft world: a thumb piano counting in fives with sparks flying off it, chords from a worn tape, a flute a long way off, rain on leaves.',
      step: 0.27, steps: 20, gain: 0.88, echo: [2.5, 0.4],
      plan: ['', 'k', 'km', 'kmr', 'kmf', 'kmfd', 'kmfdc', 'kmdv', 'rc', 'kd', 'kmfd', 'kmfdv', 'kmfdvc', 'kmdr', 'kfv', 'r'],
      chords: [
        C(41, [53, 57, 60, 64, 67], [60, 64, 65, 67, 69, 72]), // F major 9
        C(38, [53, 57, 60, 64], [62, 64, 65, 69, 72, 74]), // D minor 9
        C(46, [50, 53, 57, 62], [58, 62, 65, 69, 70, 74]), // B flat major 7
        C(36, [52, 55, 57, 62], [60, 62, 64, 67, 69, 72]), // C 6 with a 9th
        C(45, [52, 55, 60, 64], [60, 64, 67, 69, 72, 76]), // A minor 7
        C(46, [53, 57, 60, 62], [60, 62, 65, 69, 70, 74]), // B flat major 9
        C(43, [53, 58, 60, 65], [58, 60, 62, 65, 67, 70]), // G minor 11
        C(36, [53, 55, 60, 65], [60, 62, 65, 67, 70, 72]), // C suspended
      ],
      parts: [
        T('TAPE CHORDS', '*', S.pad('triangle', 6, 2.5, 3.5), wholeChord(20, { mode: 'chord', seq: [], vel: 0.05 }), pad(1300, 400, { smooth: 0, reverb: 0.28, ...SKY, wow: 12, flutter: 3, chorus: 0.4 })),
        T('BASS', '*', S.bass(), wholeChord(20, { mode: 'bass', vel: 0.05, gate: 0.8 })),
        // (three, three, two and two; the grains throw each note back an octave up)
        T('THUMB PIANO', 'k', S.bell(0.9, 4, 0.15), rule({ pat: 'x..o..x.o.', seq: [0, 2, 4, 3, 1, 4, 2, 5], vel: 0.12, hi: 1.15, lo: 0.8 }), strip({ echo: 0.6, reverb: 0.25, ...SKY, grain: 0.3, size: 0.08, spray: 0.25, pitch: 12 })),
        T('LOW NOTE', 'm', S.pluck('triangle', 1200, 1.2), rule({ mode: 'bass', pat: 'x....o....', shift: 12, vel: 0.05, lo: 0.7 }), strip({ echo: 1, reverb: 0.1, ...SKY })),
        T('FAR FLUTE', 'f', S.flute(), rule({ mode: 'tune', shift: 12, gate: 0.9, vel: 0.085, tunes: CLOUD_TUNE }), strip({ dry: 0.6, echo: 0.6, reverb: 0.4, ...SKY, wow: 6 })),
        T('SOFT DRUM', 'd', S.tom(), drum({ pat: 'x....o..x.', note: 43, vel: 0.1, lo: 0.6 }), strip({ reverb: 0.2, ...SKY })),
        T('SHAKER', 'd', S.tick(0.11, 4500), drum({ pat: '..x.o', vel: 0.025, lo: 0.6 }), strip({ reverb: 0.15, ...SKY, spin: 0.5, spinRate: 0.37 })),
        T('HUMMING', 'v', S.lead(), wholeChord(20, { seq: [2], gate: 0.85, vel: 0.025 }), strip({ reverb: 0.4, ...SKY, chorus: 0.6 })),
        T('RAIN', 'r', S.tick(0.03, 7000), drum({ chance: 0.3, loose: 1, vel: 0.05, pan: 'random', width: 1 }), strip({ reverb: 0.3, ...SKY })),
        T('CREATURES', 'c', S.chirp(), rule({ mode: 'free', chance: 0.06, from: 94, to: 104, burst: [2, 4], burstJitter: 2.6, loose: 1, vel: 0.025, pan: 'random', width: 0.8 }), strip({ echo: 0.8, reverb: 0.3, ...SKY })),
        AIR(20, 0.03, SKY),
      ],
    }));
  }
  {
    const BANK = room(0.5, 3, 0.3, 0.015, 160, 0.3);
    list.push(piece({
      name: 'RIVER STONES', group: 'planet', about: 'A stream over stones: mallet notes that skip like a flat stone on the water, a reed tune, the brook burbling all the while.',
      step: 0.24, steps: 32, gain: 1, echo: [3, 0.35],
      plan: ['w', 'wm', 'wmb', 'wmbh', 'wmbhc', 'wmbhc', 'wmbhcd', 'wmhg', 'wd', 'wmb', 'wmbhc', 'wmbhcg', 'wmbhcd', 'wmbhcg', 'wmbg', 'wd'],
      chords: [
        C(43, [55, 59, 62, 64, 69], [62, 64, 67, 69, 71, 74]), // G 6 with a 9th
        C(36, [52, 55, 59, 62], [60, 62, 64, 67, 71, 72]), // C major 9
        C(40, [52, 55, 59, 62], [59, 62, 64, 67, 71, 74]), // E minor 7
        C(38, [50, 57, 59, 66], [62, 66, 69, 71, 74, 78]), // D 6
        C(35, [55, 59, 62, 67], [62, 67, 69, 71, 74, 79]), // G over B
        C(36, [52, 55, 60, 62], [60, 62, 64, 67, 72, 76]), // C with a 9th
        C(45, [55, 57, 60, 62], [60, 62, 64, 67, 69, 72]), // A minor 11
        C(38, [50, 57, 60, 67], [60, 62, 67, 69, 72, 74]), // D 7 suspended
      ],
      parts: [
        T('STRINGS', '*', S.pad('soft', 10, 2, 3), wholeChord(32, { mode: 'chord', seq: [], vel: 0.035 }), pad(1200, 400, { reverb: 0.25, ...BANK, chorus: 0.5 })),
        T('BASS', '*', S.bass(), wholeChord(32, { mode: 'bass', vel: 0.045, gate: 0.8 })),
        // the brook: wind through a filter that never keeps still, cut into grains
        T('THE BROOK', 'w', S.wind(), wholeChord(32, { mode: 'note', vel: 0.035 }), strip({ reverb: 0.2, ...BANK, fType: 'bandpass', cut: 2400, q: 1.2, sweep: 1500, rate: 0.31, grain: 0.5, size: 0.04, spray: 0.4, spin: 0.3, spinRate: 0.13 })),
        // (every note is followed by the same note an octave up, softer: the skip of the stone)
        T('SKIPPING STONES', 'm', S.bell(0.5, 4, 0.2), rule({ pat: 'x..x..x.', seq: [0, 2, 4, 1, 3, 5, 2, 4, 3, 1], vel: 0.13, again: 0.6, againShift: 12, againAfter: 1, againLevel: 0.6, pan: 'alt', width: 0.5 }), strip({ echo: 0.4, reverb: 0.2, ...BANK })),
        T('ROUND BASS', 'b', S.thump(), rule({ mode: 'bass', pat: 'x.....x...x.....', vel: 0.12 })),
        T('HAND DRUM', 'h', S.tom(), drum({ pat: 'x.....o.x..o..o.', note: 45, vel: 0.11, lo: 0.6 }), strip({ reverb: 0.2, ...BANK })),
        T('SHAKER', 'h', S.tick(0.11, 4500), drum({ pat: 'o.x.', vel: 0.02, lo: 0.55 }), strip({ reverb: 0.15, ...BANK, bits: 9 })),
        T('REED TUNE', 'c', S.lead('square', 1400), rule({ mode: 'tune', gate: 0.9, vel: 0.045, tunes: RIVER_TUNE }), strip({ pan: 0.1, echo: 0.5, reverb: 0.25, ...BANK, wow: 5 })),
        T('WATER DROPS', 'd', S.drip(), rule({ mode: 'free', chance: 0.1, from: 77, to: 90, loose: 1, vel: 0.035, pan: 'random', width: 0.8 }), strip({ echo: 1, reverb: 0.3, ...BANK })),
        T('SUN ON THE WATER', 'g', S.bell(3, 3.01, 0.16), rule({ mode: 'random', pat: P(32, [4, 12, 20, 28]), chance: 0.6, from: 2, to: 5, shift: 12, vel: 0.06 }), strip({ echo: 0.8, reverb: 0.35, ...BANK, grain: 0.5, size: 0.1, spray: 0.7, pitch: 7 })),
      ],
    }));
  }
  // ------------------------------------------------------------ dark and unknown ground
  {
    const VOID = room(1, 6.5, 0.45, 0.05, 120, 0.1);
    list.push(piece({
      name: 'DEAD SIGNAL', group: 'dark', about: 'A dead world, and a radio that still picks something up: a tune breaking apart in the static, numbers being sent to nobody, the ground groaning.',
      step: 0.5, steps: 32, gain: 1.15, echo: [3, 0.55],
      plan: ['s', 'sh', 'st', 'shtg', 'nm', 'shtn', 'stgm', 'hg'],
      chords: [
        C(37, [37, 44, 49, 51, 52], [49, 51, 52, 56, 59, 61]), // C sharp minor with a 9th
        C(37, [45, 50, 54, 56], [50, 54, 56, 57, 61, 62]), // D over C sharp
        C(35, [42, 47, 50, 54], [47, 50, 54, 57, 59, 61]), // B minor
        C(37, [37, 43, 49, 52], [49, 52, 55, 58, 61, 64]), // C sharp diminished
      ],
      parts: [
        T('DRONE', '*', S.pad('sawtooth', 14), wholeChord(32, { mode: 'chord', seq: [], vel: 0.04 }), pad(520, 200, { smooth: 0, reverb: 0.35, ...VOID, drive: 0.25, wow: 10 })),
        T('BASS', '*', S.bass(), wholeChord(32, { mode: 'bass', vel: 0.04, gate: 0.92 })),
        // the open channel: static that swells and sinks, crackle, a whistle that will not settle
        T('STATIC', 's', S.wind(), carrier(32), strip({ dry: 0.8, reverb: 0.15, ...VOID, band: 0.6, hiss: 0.5, crackle: 0.4, whine: 0.35, drift: 1, squelch: 1, spin: 0.3, spinRate: 0.05 })),
        // (what is left of a tune: notes go missing, and the station keeps slipping away)
        T('BROKEN TUNE', 't', S.lead(), rule({ mode: 'tune', chance: 0.8, shift: 12, gate: 0.9, vel: 0.05, tunes: [[[0, 3, 6], [8, 2, 4], [12, 1, 8], [24, 2, 6]], [[2, 3, 6], [10, 4, 4], [14, 2, 10]], [[0, 4, 4], [4, 3, 4], [8, 2, 8], [20, 1, 8]], [[4, 2, 6], [12, 3, 6], [20, 4, 10]]] }), strip({ pan: -0.2, echo: 0.6, reverb: 0.3, ...VOID, fType: 'bandpass', cut: 1100, q: 0.8, vol: 1.45 })),
        T('NUMBERS', 'n', beep(), rule({ pat: 'x.x.xx..x...xx.x....x.x.x...xx..', chance: 0.85, seq: [5], gate: 0.4, vel: 0.045 }), strip({ vol: 2.2, pan: 0.35, echo: 0.4, reverb: 0.2, ...VOID, fType: 'bandpass', cut: 1300, q: 1 })),
        T('THE GROUND GROANS', 'g', S.glide(8), rule({ mode: 'random', pat: P(32, [4]), from: 0, to: 2, shift: -12, slide: [-3, -5, 2], len: [10], vel: 0.08 }), strip({ dry: 0.5, reverb: 0.45, ...VOID, drive: 0.45, grain: 0.5, size: 0.3, spray: 1, pitch: -12 })),
        // (a gong with most of its samples thrown away: it rings like sheet metal)
        T('METAL', 'm', S.bell(7, 2.76, 0.5), rule({ mode: 'random', pat: P(32, [6]), from: 0, to: 2, shift: -12, vel: 0.18 }), strip({ vol: 0.5, echo: 0.7, reverb: 0.4, ...VOID, bits: 6, down: 9 })),
        T('HEARTBEAT', 'h', S.kick(), drum({ pat: 'x.o.....', note: HEART, vel: 0.26, lo: 0.69 })),
        AIR(32, 0.04, VOID),
      ],
    }));
  }
  {
    const PLAIN = room(0.95, 7.5, 0.5, 0.04, 110, 0.15);
    list.push(piece({
      name: 'ASH FALL', group: 'dark', about: 'Ash coming down on hot rock: a choir off a tape that has seen better days, a slow heavy pulse, a horn over the plain, sparks, and a counter clicking.',
      step: 0.45, steps: 24, gain: 1, echo: [3, 0.5],
      plan: ['', 'p', 'pls', 'phg', 'plsr', 'phsg', 'plhr', 'sg'],
      chords: [
        C(41, [41, 48, 53, 55, 56], [53, 55, 56, 60, 63, 65]), // F minor with a 9th
        C(41, [46, 49, 54, 58], [54, 58, 61, 65, 66, 70]), // G flat over F
        C(39, [46, 51, 54, 58], [51, 54, 58, 61, 63, 66]), // E flat minor
        C(36, [40, 46, 49, 55], [52, 55, 58, 61, 64, 67]), // C 7 with a flat 9th
      ],
      parts: [
        T('TAPE CHOIR', '*', S.pad('triangle', 12, 3, 4), wholeChord(24, { mode: 'chord', seq: [], vel: 0.04 }), pad(900, 300, { smooth: 0, reverb: 0.35, ...PLAIN, wow: 34, flutter: 9, chorus: 0.6 })),
        T('BASS', '*', S.bass(), wholeChord(24, { mode: 'bass', vel: 0.045, gate: 0.9 })),
        T('HEAVY PULSE', 'p', S.thump(), rule({ mode: 'bass', pat: 'x.....o.....', vel: 0.12, lo: 0.6 }), strip({ drive: 0.4 })),
        T('LOW HORN', 'h', S.brass(), rule({ mode: 'tune', shift: -12, gate: 0.92, vel: 0.07, tunes: [[[0, 0, 8], [8, 2, 4], [12, 3, 10]], [[0, 1, 8], [8, 0, 12]], [[0, 2, 6], [6, 1, 6], [12, 0, 10]], [[0, 1, 12], [12, 3, 10]]] }), strip({ echo: 0.3, reverb: 0.4, ...PLAIN, drive: 0.15 })),
        T('SPARKS', 's', S.tick(0.02, 8000), drum({ chance: 0.25, burst: [1, 3], burstGap: 0.03, loose: 1, vel: 0.12, pan: 'random', width: 1 }), strip({ vol: 0.5, echo: 0.4, reverb: 0.2, ...PLAIN, bits: 5, grain: 0.4, size: 0.03, spray: 0.6, pitch: 12 })),
        // (low piano notes, each smeared out an octave down behind it)
        T('LOW PIANO', 'l', S.pluck('triangle', 900, 4), rule({ mode: 'random', pat: P(24, [3, 9, 15, 20]), chance: 0.6, from: 0, to: 3, vel: 0.13, again: 0.4, againShift: 1, againAfter: 1.5, againLevel: 0.7 }), strip({ echo: 0.8, reverb: 0.45, ...PLAIN, grain: 0.35, size: 0.25, spray: 1.2, pitch: -12 })),
        T('LAVA', 'r', S.rumble(3, 4), drum({ pat: P(24, [10]), vel: 0.6 }), strip({ fType: 'lowpass', cut: 300, sweep: 150, rate: 0.2, drive: 0.4 })),
        // (the counter: dry clicks, now one, now a handful)
        T('COUNTER', 'g', S.tick(0.004, 1800), drum({ chance: 0.3, burst: [1, 5], burstGap: 0.05, loose: 1, vel: 0.12 }), strip({ pan: 0.5, reverb: 0.1, ...PLAIN })),
        AIR(24, 0.04, PLAIN),
      ],
    }));
  }
  // ------------------------------------------------------------ immediate danger
  {
    const SUIT = room(0.2, 1.2, 0.4, 0.004, 200, 0.5), OUT = room(0.6, 2.6, 0.35, 0.015, 150, 0.25);
    list.push(piece({
      name: 'RED LINE', group: 'danger', about: 'The air is nearly gone: your own breath, a heart going faster than the drums, the suit alarm in your ear, and chords that climb a half step at a time.',
      step: 0.12, steps: 16, gain: 0.82, echo: [3, 0.3],
      plan: ['hg', 'hgb', 'hgbk', 'hgbka', 'hbkas', 'hbkast', 'hbkastl', 'hbkastlr', 'hga', 'hbk', 'hbkas', 'hbkastr', 'hbkastl', 'hbkastlr', 'hbkastlr', 'hgr'],
      // (eight minor chords, each a half step above the last)
      chords: Array.from({ length: 8 }, (_, k) => C(36 + k, [48 + k, 51 + k, 55 + k], [60 + k, 63 + k, 67 + k, 72 + k, 75 + k, 79 + k])),
      parts: [
        T('CHORDS', '*', S.pad('sawtooth', 10, 0.3, 0.6), wholeChord(16, { mode: 'chord', seq: [], vel: 0.035 }), pad(1000, 300, { smooth: 0, reverb: 0.2, ...OUT, drive: 0.2 })),
        T('HEARTBEAT', 'h', S.kick(), drum({ pat: 'x.ox.o..', note: KICK_LOW, vel: 0.32, lo: 0.7 })),
        T('BREATH', 'g', voice({ oscs: [], noise: 1, nType: 'bandpass', nFreq: 1100, nQ: 1.2, a: 0.25, s: 1, r: 0.3 }), drum({ pat: 'x.......', len: [3], vel: 0.16 }), strip({ reverb: 0.3, ...SUIT, fType: 'bandpass', cut: 1000, q: 0.8, sweep: 400, rate: 0.52 })),
        T('BASS', 'b', S.growl(), rule({ mode: 'bass', pat: 'xoxo', offs: [0, 0, 12, 0], gate: 0.6, vel: 0.09, lo: 0.75 }), strip({ drive: 0.5 })),
        T('HATS', 'k', S.tick(), drum({ pat: 'xo', vel: 0.09, lo: 0.55 }), strip({ vol: 0.5, reverb: 0.1, ...OUT, bits: 6, down: 3 })),
        // the alarm, inside the helmet: two notes as far apart as notes get, through the suit's small speaker
        T('SUIT ALARM', 'a', S.pluck('square', 3500, 0.2), rule({ pat: 'x...', seq: [3], offs: [0, 6], vel: 0.1, pan: 'alt', width: 0.5 }), strip({ vol: 1.75, echo: 0.4, reverb: 0.25, ...SUIT, fType: 'bandpass', cut: 1500, q: 0.8 })),
        // (the grains make every hit of the snare stutter)
        T('SNARE', 's', S.snare(), drum({ pat: '....x...', note: SNARE, vel: 0.34 }), strip({ reverb: 0.12, ...OUT, grain: 0.35, size: 0.03, spray: 0.04 })),
        T('SHAKING STRINGS', 't', S.trem(10, 0.5), wholeChord(16, { seq: [4], shift: 12, vel: 0.035 }), strip({ reverb: 0.2, ...OUT, drive: 0.3 })),
        T('STRINGS, A HALF STEP UP', 't', S.trem(10.5, 0.5), wholeChord(16, { seq: [5], shift: 13, vel: 0.025 }), strip({ reverb: 0.2, ...OUT, drive: 0.3 })),
        T('RUN OF NOTES', 'l', S.pluck('sawtooth', 2800, 0.15), rule({ seq: [0, 1, 2, 3, 4, 5, 4, 3, 2, 3, 4, 5, 4, 3, 2, 1], shift: 12, vel: 0.075, pan: 'wave', panRate: 0.8, width: 0.5 }), strip({ echo: 1, chorus: 0.3 })),
        // a siren going up through the whole chord, thrown from side to side
        T('SIREN', 'r', S.glide(1.5), rule({ pat: P(16, [0]), seq: [3], slide: [12], len: [14], vel: 0.06 }), strip({ dry: 0.6, echo: 0.5, reverb: 0.3, ...OUT, bits: 7, spin: 1, spinRate: 2.08 })),
      ],
    }));
  }
  {
    const CAVE = room(0.7, 2.8, 0.4, 0.02, 130, 0.3);
    list.push(piece({
      name: 'TEETH', group: 'danger', about: 'It has seen you: a lurching beat like heavy footfalls, a growl under the ground, shrieks in the dark, and something scratching at the hull.',
      step: 0.11, steps: 24, gain: 0.85, echo: [3, 0.35],
      plan: ['f', 'fl', 'flc', 'flcg', 'flcgs', 'flcgst', 'flcgsk', 'flcgstx', 'fr', 'flr', 'flcgs', 'flcgsk', 'flcgstx', 'flcgstkx', 'fcgsx', 'fr'],
      chords: [
        C(35, [47, 50, 53], [59, 62, 65, 68, 71, 74]), // B diminished
        C(36, [48, 51, 55, 59], [60, 63, 67, 71, 72, 75]), // C minor with a major 7th
        C(38, [50, 53, 56], [59, 62, 65, 68, 71, 74]), // B diminished over D
        C(39, [51, 55, 59], [63, 67, 71, 75, 79, 83]), // E flat augmented
        C(35, [47, 50, 53], [59, 62, 65, 68, 71, 74]), // B diminished
        C(37, [49, 52, 56], [61, 64, 68, 73, 76, 80]), // C sharp minor
        C(36, [48, 51, 55], [60, 63, 67, 72, 75, 79]), // C minor
        C(42, [48, 51, 54, 57], [60, 63, 66, 69, 72, 75]), // F sharp diminished
      ],
      parts: [
        T('CHORDS', '*', S.pad('sawtooth', 14, 0.6, 1.2), wholeChord(24, { mode: 'chord', seq: [], vel: 0.035 }), pad(650, 250, { smooth: 0, reverb: 0.25, ...CAVE, drive: 0.3, wow: 15 })),
        T('FOOTFALLS', 'f', S.tom(), drum({ pat: 'x.....x....o', note: 36, vel: 0.22, lo: 0.6 }), strip({ reverb: 0.25, ...CAVE, drive: 0.3 })),
        T('STAMP', 'f', S.kick(), drum({ pat: 'x.....x.....', note: KICK_LOW, vel: 0.3 })),
        // (a low figure that creeps round the notes nearest the bass)
        T('CREEPING LINE', 'l', S.pluck('sawtooth', 900, 0.18), rule({ mode: 'bass', pat: 'xooxoo', shift: 12, offs: [0, 1, 3, 0, 6, 3, 0, 1, 3, 6, 7, 6], vel: 0.085, hi: 1.15, lo: 0.8 }), strip({ echo: 1, chorus: 0.3 })),
        T('CLAWS', 'c', S.tick(), drum({ pat: 'x.ox.o', vel: 0.08, lo: 0.5 }), strip({ vol: 0.5, reverb: 0.1, ...CAVE, bits: 6, spin: 0.6, spinRate: 3.03 })),
        // the growl: an overdriven bass behind a filter that snaps open and shut three times a second
        T('GROWL', 'g', S.growl(500), rule({ mode: 'bass', pat: 'x..x.ox..xo.', len: [2.5], gate: 0.8, vel: 0.07, lo: 0.75 }), strip({ fType: 'lowpass', cut: 700, q: 5, sweep: 450, rate: 3.03, drive: 0.6 })),
        T('SNARE', 's', S.snare(), drum({ pat: '...x.....x..', note: SNARE, vel: 0.32 }), strip({ reverb: 0.15, ...CAVE, grain: 0.4, size: 0.025, spray: 0.03 })),
        // (three notes at once: a half step and the worst interval there is)
        T('STRING CLUSTER', 't', S.trem(11, 0.3), wholeChord(24, { seq: [3], stack: [0, 1, 6], shift: 12, vel: 0.028 }), strip({ reverb: 0.25, ...CAVE })),
        T('SHRIEK', 'k', voice({ oscs: [o('sawtooth')], fType: 'bandpass', cut: 2400, q: 3, a: 0.05, s: 1, r: 0.5 }), rule({ mode: 'random', pat: P(24, [6]), chance: 0.7, from: 3, to: 5, shift: 12, slide: [-7, -12, 5], len: [5], vel: 0.07, pan: 'random', width: 0.8 }), strip({ dry: 0.7, echo: 0.7, reverb: 0.35, ...CAVE, drive: 0.5, bits: 6 })),
        T('LOW BRASS', 'x', S.brass(), rule({ mode: 'bass', pat: P(24, [0, 18]), stack: [12, 18, 24], len: [3, 4], vel: 0.07 }), strip({ reverb: 0.25, ...CAVE })),
        T('SCRATCHING', 'r', key(), wholeChord(24, { mode: 'note', pat: P(24, [2, 14, 15]), len: [3], vel: 0.08, gate: 0.9 }), strip({ pan: -0.6, fType: 'bandpass', cut: 2600, q: 3, sweep: 1400, rate: 9 })),
      ],
    }));
  }
  return list;
})();

// What songs are put together from: a voice, a rule and a mixer strip at rest, the library of ready-made sounds, and
// the short ways of writing a track and a song that songs.ts and songs2.ts use.
import type { Song, Track, Voice, Rule, Strip, Osc, Wave, Chord, Group } from './synth';

export const o = (wave: Wave, level = 1, semi = 0, cents = 0): Osc => ({ wave, semi, cents, level });
/** a voice, a rule and a mixer strip with everything at rest, changed by what is given */
export const voice = (v: Partial<Voice> = {}): Voice => ({
  oscs: [o('triangle')], spread: 0, noise: 0, nType: 'none', nFreq: 1000, nQ: 0.7, nTrack: false, a: 0.008, d: 1, s: 0, r: 0.1,
  fType: 'none', cut: 2000, q: 0.7, fEnv: 1, fAtk: 0, fDec: 0, pFrom: 1, pTo: 1, pTime: 0.05, pFlip: 0, lfoRate: 5, lfoDelay: 0, vib: 0, trem: 0, ...v,
});
export const rule = (r: Partial<Rule> = {}): Rule => ({
  mode: 'seq', pat: 'x', chance: 1, chanceLo: r.chance ?? 1, vel: 0.05, hi: 1, lo: 0.55, seq: [0], offs: [], stack: [], climb: 0, from: 0, to: 5,
  walk: [-2, -1, 1, 1, 2], home: [], note: 60, tunes: [], shift: 0, len: [1], gate: 1, loose: 0, swing: 0, pan: 'none', width: 0, panRate: 0.5,
  fadeFrom: 1, fadeSteps: 0, again: 0, againShift: 1, againAfter: 1.5, againLevel: 0.7, burst: [1, 1], burstGap: 0.09, burstJitter: 0, slide: [], ...r,
});
export const strip = (m: Partial<Strip> = {}): Strip => ({
  vol: 1, pan: 0, dry: 1, echo: 0, reverb: 0, room: 0.4, decay: 3, pre: 0, damp: 0.2, lowCut: 20, wide: 1, early: 0.3, fType: 'none', cut: 1000, q: 0.7, sweep: 0, rate: 0.027, smooth: 0,
  drive: 0, bits: 16, down: 1, wow: 0, flutter: 0, chorus: 0, spin: 0, spinRate: 0.3, grain: 0, size: 0.12, spray: 0.3, pitch: 0, hiss: 0, crackle: 0, whine: 0, band: 0, drift: 0, squelch: 0, dust: 0, pops: 0, tickVol: 0.5, groove: 0, rumble: 0, lofi: 0, ...m,
});

// ---------------------------------------------------------------- the sounds
export const S = {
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
  /** an electric piano: a round note that barks a little as it is struck, and wavers slowly as it dies */
  keys: (decay = 2.6) => voice({ oscs: [o('sine'), o('sine', 0.28, 12), o('triangle', 0.14)], fType: 'lowpass', cut: 1500, q: 0.8, fEnv: 2.4, fDec: 0.22, a: 0.006, d: decay, lfoRate: 4.3, trem: 0.14 }),
  kick: () => voice({ oscs: [o('sine')], a: 0.003, d: 0.32, pFrom: 3.2, pTime: 0.09 }),
  /** a kick with less of a click and more of a thud, as off an old record */
  dustyKick: () => voice({ oscs: [o('sine'), o('triangle', 0.2)], a: 0.004, d: 0.4, pFrom: 2.3, pTime: 0.07 }),
  /** a stick on the rim of a drum: a short woody click */
  rim: () => voice({ oscs: [o('triangle', 0.7), o('sine', 0.4, 19)], noise: 0.6, nType: 'bandpass', nFreq: 3200, nQ: 1.2, a: 0.001, d: 0.05 }),
  /** a snare played with a brush: soft, with more hiss than drum */
  brush: () => voice({ oscs: [o('triangle', 0.3)], noise: 1, nType: 'bandpass', nFreq: 1500, nQ: 0.8, a: 0.004, d: 0.2 }),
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
  ['ELECTRIC PIANO', () => S.keys()],
  ['KICK', S.kick], ['DUSTY KICK', S.dustyKick], ['SNARE', S.snare], ['BRUSH SNARE', S.brush], ['RIM CLICK', S.rim], ['TOM', S.tom], ['HAT', () => S.tick()], ['SHAKER', () => S.tick(0.11, 4500)],
  ['SHIMMER', () => S.air(5200, 2)], ['SEA', () => S.air(1800, 2.7)], ['RUMBLE', () => S.rumble(2.9, 4.3)], ['CHIRP', S.chirp], ['WATER DROP', S.drip], ['WIND', S.wind],
];

// ---------------------------------------------------------------- putting a song together
// where a track's sound goes: straight out, and how much to the echo and the reverb
export const DRY = () => strip(), ECHO = (m: Partial<Strip> = {}) => strip({ echo: 1, ...m }), ROOM = (m: Partial<Strip> = {}) => strip({ reverb: 1, ...m });
export const BOTH = (m: Partial<Strip> = {}) => strip({ echo: 1, reverb: 1, ...m }), FAR = (m: Partial<Strip> = {}) => strip({ dry: 0, echo: 1, reverb: 1, ...m });
/** the strip of held chords: a filter that opens and closes very slowly (smooth: a second filter to take the edge off) */
export const CHORDS = (cut: number, sweep: number, smooth = 0, m: Partial<Strip> = {}) => strip({ reverb: 1, fType: 'lowpass', cut, sweep, smooth, ...m });
/** a rhythm of so many steps with loud hits (and soft ones) on the steps given */
export const P = (n: number, xs: number[], os: number[] = []) => Array.from({ length: n }, (_, i) => (xs.includes(i) ? 'x' : os.includes(i) ? 'o' : '.')).join('');
// fixed pitches for the drums (the kick at 48, 44 and 42 Hz; the body of the snare)
export const KICK = 30.64, KICK_LOW = 29.14, HEART = 28.33, SNARE = 54;
export const drum = (r: Partial<Rule>) => rule({ mode: 'note', ...r });
export const wholeChord = (n: number, r: Partial<Rule>) => rule({ pat: P(n, [0]), len: [0], ...r });

export interface Part { name: string; when: string; voice: Voice; rule: Rule; mix: Strip }
/** a track: `when` says in which chords of the plan it plays ('*': all; 'p': where the plan has p; '!p': where not; 's!p': s but not p) */
export const T = (name: string, when: string, v: Voice, r: Rule, mix: Strip = DRY()): Part => ({ name, when, voice: v, rule: r, mix });
/** a breath of wind that is hardly there, under everything */
export const WIND = (n: number, level: number) => T('WIND', '*', S.wind(), wholeChord(n, { mode: 'note', vel: level }), strip({ dry: 0, reverb: 1, fType: 'bandpass', cut: 520, q: 1.4, sweep: 260, rate: 0.041 }));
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
export const inRoom = (m: Strip, sent: number, r: ReturnType<typeof oldReverb>): Strip => ({ ...m, ...r, reverb: +(sent * r.reverb).toFixed(3) });
export interface Plan {
  name: string; group: Group; about: string; step: number; steps: number; gain: number;
  echo: [number, number]; reverb: [number, number]; // [steps, how much comes back], [seconds, how much]
  plan: string[]; // for each chord of the round, a letter for every part that plays in it
  chords: Chord[]; parts: Part[];
}
export function song(p: Plan): Song {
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


/** a room for the reverb, to be shared by the tracks of a song that are given it */
export const room = (size: number, decay: number, damp = 0.3, pre = 0.02, lowCut = 120, early = 0.3): Pick<Strip, 'room' | 'decay' | 'damp' | 'pre' | 'lowCut' | 'early' | 'wide'> => ({ room: size, decay, damp, pre, lowCut, early, wide: 1 });
export interface Piece {
  name: string; group: Group; about: string; step: number; steps: number; gain: number;
  echo: [number, number, number?, number?]; // [steps, how much comes back, how bright (Hz), how loud]
  plan: string[]; chords: Chord[]; parts: Part[];
}
/** a song whose tracks each say for themselves which room they are in and how much of them goes there */
export function piece(p: Piece): Song {
  const tracks: Track[] = p.parts.map((t) => {
    const [yes, no = ''] = t.when === '*' ? ['', ''] : t.when.split('!');
    const arr = p.plan.map((k) => ([...yes].every((c) => k.includes(c)) && ![...no].some((c) => k.includes(c)) ? 'x' : '.')).join('');
    return { name: t.name, mute: false, solo: false, arr, voice: t.voice, rule: t.rule, mix: t.mix };
  });
  return {
    name: p.name, group: p.group, about: p.about, step: p.step, steps: p.steps, sections: p.plan.length, gain: p.gain,
    echo: { steps: p.echo[0], back: p.echo[1], tone: p.echo[2] ?? 1700, level: p.echo[3] ?? 0.5 }, chords: p.chords, tracks,
  };
}

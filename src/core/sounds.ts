// The game's sound effects, made with the synthesizer the music is made with (synth.ts): each one is a track, with a
// voice, a mixer strip and a rule, and all of them together are a "song" that is never played as one. A sound is one
// of its tracks played through once (strike in synth.ts): the rule is the little phrase of the sound, and what the
// rule leaves to chance (a pitch that is never quite the same, a burst of two or three) keeps a sound that is heard
// many times a minute from being the same every time. They share the music's echo and reverb, in one small room.
//
// No track uses the bit crusher, the grains or the radio: those need the effects worklet, which is loaded only when
// a piece of music asks for it, and a sound has to be there from the first key pressed.
import type { Song, Voice, Rule, Strip } from './synth';
import { o, voice, rule, strip, S, P, room, drum } from './kit';

export type Sfx = 'shoot' | 'hit' | 'pick' | 'ui' | 'boom' | 'dig' | 'bad' | 'good' | 'jump' | 'zap' | 'hop' | 'alarm';

const STEPS = 16, STEP = 0.05; // (a sound is at most 16 steps of a twentieth of a second: its rule's rhythm is written in those)
const ROOM = room(0.3, 1.3, 0.4, 0.004, 200, 0.4);
const at = (...xs: number[]) => P(STEPS, xs);
const fx = (v: Voice, r: Partial<Rule>, m: Partial<Strip> = {}): [Voice, Rule, Strip] => [v, drum({ pat: at(0), ...r }), strip({ ...ROOM, ...m })];

const DEFS: Record<Sfx, [Voice, Rule, Strip]> = {
  // a shot leaving the ship: a note that drops two octaves in a tenth of a second, with a spit of noise on it
  shoot: fx(voice({ oscs: [o('square'), o('sawtooth', 0.5, -12)], noise: 0.5, nType: 'bandpass', nFreq: 3200, nQ: 1.2, fType: 'lowpass', cut: 1800, q: 1.5, fEnv: 3, fDec: 0.08, a: 0.002, d: 0.13, pFrom: 2, pTo: 0.5, pTime: 0.09 }),
    { note: 74, vel: 0.075, burstJitter: 0.7 }, { vol: 0.69, drive: 0.25, echo: 0.15, reverb: 0.1 }),
  // a shot stopped by a shield, a creature stunned: a thin, ringing note that falls, smeared by the chorus
  zap: fx(voice({ oscs: [o('sawtooth'), o('square', 0.6, 7)], fType: 'bandpass', cut: 1500, q: 4, fEnv: 2.5, fDec: 0.1, a: 0.002, d: 0.16, pFrom: 2.4, pTo: 0.6, pTime: 0.11 }),
    { note: 79, vel: 0.14, burstJitter: 1 }, { chorus: 0.5, echo: 0.3, reverb: 0.15 }),
  // something struck: a dull thud with a crunch of noise, driven a little
  hit: fx(voice({ oscs: [o('triangle'), o('square', 0.3)], noise: 0.9, nType: 'lowpass', nFreq: 900, a: 0.002, d: 0.15, pFrom: 2.2, pTo: 0.6, pTime: 0.07 }),
    { note: 47, vel: 0.11, burstJitter: 1.5 }, { vol: 0.65, drive: 0.5, reverb: 0.12 }),
  // something picked up: two quick bell notes, the second a fifth higher
  pick: fx(S.bell(0.3, 2.005, 0.3),
    { pat: at(0, 1), note: 81, offs: [0, 7], vel: 0.075 }, { vol: 0.65, echo: 0.25, reverb: 0.15 }),
  // a button, a choice in a list (heard all the time: short, soft and dry)
  ui: fx(voice({ oscs: [o('triangle'), o('square', 0.15)], fType: 'lowpass', cut: 2600, a: 0.002, d: 0.06, pFrom: 0.85, pTime: 0.03 }),
    { note: 77, vel: 0.07 }, { vol: 0.86, reverb: 0.05 }),
  // an explosion: a low note falling into the ground and a burst of noise, two or three of them on each other's heels, in the room
  boom: fx(voice({ oscs: [o('sine'), o('sawtooth', 0.4)], noise: 1.5, nType: 'lowpass', nFreq: 600, fType: 'lowpass', cut: 500, a: 0.002, d: 0.55, pFrom: 3, pTo: 0.4, pTime: 0.28 }),
    { note: 38, vel: 0.13, burst: [2, 3], burstGap: 0.045, burstJitter: 5 }, { vol: 0.56, drive: 0.6, echo: 0.2, reverb: 0.4 }),
  // the drill biting (nine times a second): a scrape of noise and a small thump, never at quite the same pitch
  dig: fx(voice({ oscs: [o('triangle')], noise: 1.2, nType: 'bandpass', nFreq: 750, nQ: 1.5, a: 0.002, d: 0.055, pFrom: 1.5, pTo: 0.7, pTime: 0.04 }),
    { note: 45, vel: 0.085, burstJitter: 2.5 }, { vol: 0.68, drive: 0.3, reverb: 0.06 }),
  // that will not do: two buzzing notes, the second a tritone below the first
  bad: fx(voice({ oscs: [o('sawtooth', 1, 0, -7), o('square', 0.5, 0, 6)], fType: 'lowpass', cut: 900, q: 2, a: 0.004, s: 1, r: 0.05 }),
    { pat: at(0, 3), note: 52, offs: [0, -6], len: [2.4, 3.4], vel: 0.075 }, { vol: 0.24, drive: 0.3, reverb: 0.12 }),
  // well done: three plucked notes going up a chord, ringing on in the echo
  good: fx(S.pluck('square', 3000, 0.3),
    { pat: at(0, 2, 4), note: 72, offs: [0, 4, 7], vel: 0.075 }, { vol: 0.72, echo: 0.4, reverb: 0.2 }),
  // a jump to another star, a lander leaving: a note that climbs three octaves in most of a second, in a rush of air
  jump: fx(voice({ oscs: [o('sine'), o('sawtooth', 0.25)], spread: 7, noise: 0.5, nType: 'bandpass', nFreq: 1400, nQ: 0.8, fType: 'lowpass', cut: 3000, a: 0.25, s: 1, r: 0.3, pTo: 8, pTime: 0.75 }),
    { note: 55, len: [9], vel: 0.085 }, { vol: 0.28, chorus: 0.5, echo: 0.35, reverb: 0.4 }),
  // a hop, a hatch: a small soft note that bends up
  hop: fx(voice({ oscs: [o('triangle'), o('sine', 0.5, 12)], fType: 'lowpass', cut: 2000, a: 0.003, d: 0.1, pTo: 1.7, pTime: 0.07 }),
    { note: 62, vel: 0.085 }, { vol: 0.8, reverb: 0.1 }),
  // the suit's alarm: two short beeps out of a small loudspeaker
  alarm: fx(voice({ oscs: [o('square')], a: 0.004, s: 1, r: 0.03 }),
    { pat: at(0, 2), note: 83, offs: [0, -1], len: [1.2], vel: 0.1 }, { vol: 0.355, fType: 'bandpass', cut: 1500, q: 0.8, echo: 0.2, reverb: 0.1 }),
};

/** the sounds as the tracks of one song (its group means nothing: it is in no list, and is never played as a song) */
export const SOUND_FX: Song = {
  name: 'SOUND EFFECTS', group: 'space', about: 'The sounds of the game, each a track.',
  step: STEP, steps: STEPS, sections: 1, gain: 2.5,
  echo: { steps: 3, back: 0.3, tone: 2200, level: 0.5 },
  chords: [{ bass: 45, pad: [57, 60, 64], tones: [69, 72, 76, 81, 84, 88] }],
  tracks: (Object.keys(DEFS) as Sfx[]).map((name) => ({ name, mute: false, solo: false, arr: 'x', voice: DEFS[name][0], rule: DEFS[name][1], mix: DEFS[name][2] })),
};

// The songs as they were worked on by ear in the studio: for each song, whatever is different from how it is written
// in songs.ts (WRITTEN). The game lays these over the written songs (see tune there).
//
// MADE BY tools/take-songs.ts FROM A FILE OF THE STUDIO'S "EXPORT ALL": not to be changed by hand. To take in a new
// file:  npx vite-node tools/take-songs.ts <file>
import type { Tuned } from './songs';
export const TUNED: Record<string, Tuned> = {
  'DRIFT': {
    tracks: {
      'CHORDS': {voice: {lfoDelay: 0.424, vib: 0.0063}, mix: {dry: 0.797, wow: 2.631, flutter: 4.359, chorus: 0.132, spin: 0.159, spinRate: 0.053}},
      'BELLS': {mix: {vol: 0.6, fType: 'lowpass', q: 0.246, smooth: 2.221}},
      'STRAY BELL': {mix: {vol: 0.54, fType: 'lowpass', smooth: 1.525}},
      'WIND': {mix: {vol: 2, drive: 0.191}},
    },
  },
  'DEEP FIELD': {
    tracks: {
      'CHORDS': {voice: {oscs: [{wave: 'sine', semi: 0, cents: 0, level: 0.5}]}, mix: {dry: 0.885, drive: 0.052, bits: 8.235, wow: 2.234, flutter: 2.235, chorus: 0.202, grain: 0.259, size: 0.0104, spray: 0.891, pitch: 2}},
      'BASS': {voice: {spread: 12}, rule: {vel: 0.05}, mix: {chorus: 0.376}},
      'SONAR PING': {voice: {a: 0.0123}, mix: {vol: 0.9, reverb: 0.996, fType: 'lowpass', q: 0.318, smooth: 2.315, wow: 3.456, flutter: 1.797, chorus: 0.16, grain: 0.099, size: 0.0118, spray: 0.007}},
      'SECOND PING': {voice: {a: 0.0123}, mix: {vol: 0.9, echo: 0.859, reverb: 0.996, fType: 'lowpass', smooth: 0.791, wow: 6.326, flutter: 1.728, chorus: 0.071, grain: 0.155, spray: 0.12}},
      'FAR CALL': {mix: {vol: 1.02}},
      'BELLS': {mix: {vol: 0.64, reverb: 0.627}},
      'HIGH AIR': {rule: {vel: 0.0846}, mix: {vol: 1.16}},
      'WIND': {mix: {vol: 1.41, drive: 0.008, grain: 0.088, size: 0.0177, hiss: 0.312, crackle: 0.624, whine: 0.159}},
    },
  },
  'STARLANES': {
    tracks: {
      'ARPEGGIO': {mix: {wow: 4.985, flutter: 2.392, chorus: 0.159}},
      'TUNE': {voice: {a: 0.1128}, mix: {vol: 0.89, dry: 0.929, drive: 0.038, bits: 8.676, wow: 5.832, flutter: 1.346, chorus: 0.212}},
    },
  },
  'NEBULA': {
    tracks: {
      'STRINGS': {mix: {wow: 2.998, flutter: 8.979, chorus: 0.388}},
      'GLASS BELLS': {voice: {a: 0.03}, mix: {dry: 0.727, fType: 'lowpass', cut: 3027, smooth: 1.365, flutter: 8.978}},
      'WIND': {rule: {vel: 0.2504}, mix: {vol: 1.11, size: 0.0185, spray: 0.699, pitch: 1}},
    },
  },
  'RED ALERT': {
    tracks: {
      'SNARE': {rule: {pat: '....x.......x..o.o...ox.....x.o.'}},
    },
  },
  'DOGFIGHT': {
    tracks: {
      'TUNE': {voice: {a: 0.0647, r: 0.0845}, mix: {vol: 0.882, drive: 0.238, bits: 8, down: 2, flutter: 1.499, chorus: 0.106}},
    },
  },
  'IRON TIDE': {
    tracks: {
      'HORN TUNE': {mix: {dry: 0.797, fType: 'lowpass', cut: 4376, smooth: 1.412, wow: 6.055}},
    },
  },
  'LAST STAND': {
    order: ['CHORDS', 'SAWING STRINGS', 'KICK', 'SNARE', 'SNARE 2', 'HATS', 'BASS', 'SHAKING VIOLINS', 'SECOND VIOLINS', 'TUNE', 'BRASS STABS'],
    tracks: {
      'CHORDS': {voice: {spread: 10}, mix: {drive: 0.04, bits: 6.735, wow: 1.297, flutter: 5.532, chorus: 0.259, spin: 0.147, grain: 0.041, size: 0.01}},
      'KICK': {voice: {spread: 6}, mix: {reverb: 0.233}},
      'SNARE': {arr: '....x.x...x.x.x.', rule: {pat: '....x......x.....x......ox..'}},
      'SNARE 2': {arr: '.....x.x...x.x..', voice: {oscs: [{wave: 'triangle', semi: 0, cents: 0, level: 0.5}], noise: 1, nType: 'bandpass', nFreq: 1900, a: 0.002, d: 0.16}, rule: {mode: 'note', pat: '....x......x.........x......', vel: 0.32, note: 54}, mix: {reverb: 0.029, room: 0.2, decay: 2.08}},
      'TUNE': {voice: {noise: 0.143, nFreq: 2163}, mix: {vol: 1.519, fType: 'bandpass', drive: 0.053, bits: 9.382, grain: 0.629, size: 0.0749}},
    },
  },
  'MEADOW': {
    tracks: {
      'FLUTE': {voice: {noise: 0.994, nFreq: 1.566, nQ: 2.111}, mix: {vol: 1.624, dry: 0.92, fType: 'bandpass', cut: 1311, q: 0.151, rate: 0.0295, smooth: 1.106, wow: 2.4, flutter: 16.48, chorus: 0.188}},
    },
  },
  'DUNE WALK': {
    tracks: {
      'FLUTE': {voice: {noise: 1.23}, rule: {vel: 0.0524, lo: 0.656}, mix: {vol: 1.388, fType: 'lowpass', cut: 4671, q: 0.66, smooth: 0.235, drive: 0.093, flutter: 14.454, chorus: 0.071}},
    },
  },
  'FIRST LIGHT': {
    tracks: {
      'STRINGS': {voice: {noise: 0.506, nType: 'highpass'}, mix: {vol: 0.84, cut: 1438, smooth: 3.012, drive: 0.058, flutter: 1.831}},
      'WIND': {mix: {vol: 1.16}},
    },
  },
  'THE DEEP': {
    tracks: {
      'WATER DROPS': {mix: {dry: 0.841, reverb: 0.585, spin: 0.347, spinRate: 11.983}},
      'SLOW LOW NOTES': {voice: {d: 4.602, s: 0.076}, mix: {vol: 1.29}},
    },
  },
  'OLD SECRETS': {
    tracks: {
      'MUSIC BOX': {voice: {a: 0.008}, mix: {dry: 0.841, fType: 'lowpass', cut: 3346, smooth: 0.918, bits: 9.294, wow: 4.204, flutter: 3.373, chorus: 0.594}},
    },
  },
  'HUNTED': {
    tracks: {
      'CHORDS': {voice: {noise: 0.424, nType: 'highpass'}, mix: {wow: 4.944, flutter: 3.737, chorus: 0.197}},
      'HEARTBEAT': {voice: {d: 0.519}, mix: {echo: 0.41, reverb: 0.165, drive: 0.112}},
      'SHAKING STRINGS': {mix: {dry: 0.803, reverb: 0.129, wow: 4.02, flutter: 0.638}},
      'STRINGS, A HALF STEP UP': {mix: {dry: 0.796, reverb: 0.129, wow: 4.47, flutter: 0.598}},
    },
  },
  'RUN!': {
    tracks: {
      'KICK': {mix: {reverb: 0.022}},
      'HATS': {mix: {echo: 0.063, reverb: 0.093}},
    },
  },
  'LONG WAVE': {
    tracks: {
      'BETWEEN STATIONS': {mix: {reverb: 0.465, decay: 8.063, hiss: 0.268, whine: 0.217}},
      'GLITTER': {mix: {vol: 0.76, spinRate: 0.123}},
    },
  },
  'SLOW ORBIT': {
    tracks: {
      'CHORDS': {mix: {wow: 4.019, grain: 0.106, size: 0.0148, spray: 0.583}},
      'BASS': {mix: {chorus: 0.435, size: 0.0433}},
      'TURNING FIGURE': {mix: {wow: 5.832, flutter: 7.5, chorus: 0.288}},
    },
  },
  'BROADSIDE': {
    tracks: {
      'POWER CHORDS': {rule: {pat: 'x.....x...x.....', len: [4, 2, 3]}, mix: {cut: 2601, flutter: 2.721}},
      'CRUSHED LEAD': {mix: {flutter: 12.109}},
      'RADIO CHATTER': {arr: '.....x..x.xx.x.x', rule: {pat: 'xox..xx.x.o.x.x.', chance: 0.614}},
    },
  },
};

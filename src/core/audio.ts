// Tiny chiptune-style sound effects synthesised with WebAudio (no asset files).
let ac: AudioContext | null = null;
/** What the player has switched on and off (kept between visits, apart from the saved game). */
export const audio = { muted: false, music: true, track: 0 }; // (track: which piece of music plays, see music.ts)
const SETTINGS_KEY = 'pxldrifters-settings';
try {
  const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
  audio.muted = !!s.muted;
  audio.music = s.music !== false;
  audio.track = +s.track || 0;
} catch { /* no browser storage: the settings last for this visit */ }
export function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(audio)); } catch { /* as above */ }
}

/** the page's sound output, once the player has touched a key or the screen (browsers allow no sound before that) */
export const audioContext = () => ac;

export function initAudio() {
  if (!ac) {
    try {
      ac = new AudioContext();
    } catch {
      ac = null;
    }
  }
  if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
}

type Sfx = 'shoot' | 'hit' | 'pick' | 'ui' | 'boom' | 'dig' | 'bad' | 'good' | 'jump' | 'zap' | 'hop' | 'alarm';
const DEFS: Record<Sfx, [OscillatorType, number, number, number, number]> = {
  // wave, start Hz, end Hz, seconds, volume
  shoot: ['square', 880, 220, 0.09, 0.05],
  zap: ['sawtooth', 1200, 300, 0.12, 0.05],
  hit: ['square', 200, 80, 0.12, 0.07],
  pick: ['square', 660, 1320, 0.08, 0.05],
  ui: ['square', 520, 620, 0.04, 0.04],
  boom: ['sawtooth', 160, 30, 0.35, 0.09],
  dig: ['triangle', 140, 90, 0.05, 0.06],
  bad: ['sawtooth', 220, 110, 0.25, 0.06],
  good: ['square', 523, 1046, 0.22, 0.05],
  jump: ['sine', 200, 1600, 0.7, 0.07],
  hop: ['square', 300, 520, 0.07, 0.04],
  alarm: ['square', 990, 940, 0.09, 0.05],
};

export function sfx(kind: Sfx) {
  if (!ac || audio.muted || ac.state !== 'running') return;
  const [wave, f0, f1, dur, vol] = DEFS[kind];
  const t = ac.currentTime;
  const o = ac.createOscillator();
  const gn = ac.createGain();
  o.type = wave;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  gn.gain.setValueAtTime(vol, t);
  gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(gn).connect(ac.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

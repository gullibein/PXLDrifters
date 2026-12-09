// The page's sound: what is switched on and off, and the sound effects (synthesised with WebAudio: no asset files).
import { makeMusic } from './synth';
import { SOUND_FX, type Sfx } from './sounds';
let ac: AudioContext | null = null;
/** What the player has switched on and off (kept between visits, apart from the saved game). */
export const audio = { muted: false, music: true, synth: true }; // (synth: the sound effects are made with the music's synthesizer)
const SETTINGS_KEY = 'pxldrifters-settings';
try {
  const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
  audio.muted = !!s.muted;
  audio.music = s.music !== false;
  audio.synth = s.synth !== false;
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

// ---- the sound effects
// They are made with the synthesizer the music is made with (sounds.ts), so that the two sound of a piece. The
// sounds the game had before (one oscillator each, sliding from one pitch to another) are kept, and SOUND FX on the
// pause screen goes back to them (SOUND FX: OLD).
const CLASSIC: Record<Sfx, [OscillatorType, number, number, number, number]> = {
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
/** a sound as the game had it before, into any output (the play-tests measure the new ones against these) */
export function classic(c: BaseAudioContext, kind: Sfx, t = c.currentTime) {
  const [wave, f0, f1, dur, vol] = CLASSIC[kind];
  const o = c.createOscillator();
  const gn = c.createGain();
  o.type = wave;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  gn.gain.setValueAtTime(vol, t);
  gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(gn).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}
let player: ReturnType<typeof makeMusic> | null = null;
export function sfx(kind: Sfx) {
  if (!ac || audio.muted || ac.state !== 'running') return;
  if (!audio.synth) { classic(ac, kind); return; }
  player ??= makeMusic(ac, ac.destination, SOUND_FX);
  const tr = SOUND_FX.tracks.find((t) => t.name === kind);
  if (tr) player.strike(tr);
}
/** call every frame: the sounds' player is taken out of the sound output when nothing has sounded for a while (it then costs nothing) */
export function soundsFrame() { if (ac && player) player.frame(ac.currentTime, false); }

// The game's side of the music: which piece plays on which screen. (The pieces themselves, and the sequencer that
// plays them, are in synth.ts; jukebox.html plays all of them for listening outside the game.)
//
// So far the game uses the four calm pieces, for the title, flying through space, orbiting and stations; the
// player picks one on the title screen. The pieces for fights and planets are written but not yet used.
import { audio, audioContext } from './audio';
import { PIECES, makeMusic } from './synth';

export { makeMusic };
/** the names of the pieces to choose from on the title screen */
export const TRACKS = PIECES.filter((p) => p.group === 'space').map((p) => p.name);

let music: ReturnType<typeof makeMusic> | null = null, playing = -1;
/** Once a frame. `scene` is the music the screen calls for ('space' plays the chosen piece; anything else is silence). */
export function musicFrame(scene: string | undefined) {
  const ctx = audioContext();
  if (!ctx || ctx.state !== 'running') return;
  const which = Math.max(0, Math.min(TRACKS.length - 1, audio.track | 0)); // (the calm pieces come first in the list)
  if (music && playing !== which) { music.end(ctx.currentTime); music = null; }
  if (!music) { music = makeMusic(ctx, ctx.destination, which); playing = which; }
  music.frame(ctx.currentTime, audio.music && scene === 'space');
}

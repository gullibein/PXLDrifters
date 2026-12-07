// The game's side of the music: which piece plays on which screen. (The pieces are in songs.ts and the
// synthesizer that plays them in synth.ts; jukebox.html plays all of them for listening outside the game, and
// studio.html is for changing them.)
//
// So far the game uses the four calm pieces, for the title, flying through space, orbiting and stations; the
// player picks one on the title screen. The pieces for fights and planets are written but not yet used.
import { audio, audioContext } from './audio';
import { makeMusic, needsFx, prepare } from './synth';
import { SONGS, allSongs } from './songs';

/** the names of the pieces to choose from on the title screen */
export const TRACKS = SONGS.filter((p) => p.group === 'space').map((p) => p.name);

let music: ReturnType<typeof makeMusic> | null = null, playing = -1;
let effects: 'no' | 'loading' | 'tried' = 'no'; // (the bit crusher and the grains have to be loaded before a song that uses them)
/** Once a frame. `scene` is the music the screen calls for ('space' plays the chosen piece; anything else is silence). */
export function musicFrame(scene: string | undefined) {
  const ctx = audioContext();
  if (!ctx || ctx.state !== 'running') return;
  const which = Math.max(0, Math.min(TRACKS.length - 1, audio.track | 0)); // (the calm pieces come first in the list)
  if (music && playing !== which) { music.end(ctx.currentTime); music = null; }
  if (!music) {
    // (a piece the player has changed and saved in the studio is played their way)
    const song = allSongs().find((s) => s.name === TRACKS[which]) ?? SONGS[0];
    if (needsFx(song) && effects !== 'tried') {
      if (effects === 'no') { effects = 'loading'; void prepare(ctx).then(() => { effects = 'tried'; }); }
      return;
    }
    music = makeMusic(ctx, ctx.destination, song); playing = which;
  }
  music.frame(ctx.currentTime, audio.music && scene === 'space');
}

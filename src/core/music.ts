// The game's side of the music: which piece plays on which screen. (The pieces are in songs.ts and the
// synthesizer that plays them in synth.ts; jukebox.html plays all of them for listening outside the game, and
// studio.html is for changing them.)
//
// A screen names the music it wants (see Mode.music):
//   'space'   the title, flying through space, orbiting and stations: the one calm piece the player picked on the
//             title screen. It is kept waiting while something else plays, and goes on from where it was.
//   'battle'  a fight
//   'planet'  down on a gentle world        'dark'  on a harsh or airless one        'danger'  in immediate danger
// For each of the last four there are several pieces: one is picked at random when the scene begins (never the one
// that was played there last), and after five minutes of it another takes its place.
import { audio, audioContext } from './audio';
import { makeMusic, needsFx, prepare, type Group, type Song } from './synth';
import { SONGS, allSongs } from './songs';

/** the names of the pieces to choose from on the title screen */
export const TRACKS = SONGS.filter((p) => p.group === 'space').map((p) => p.name);
/** the scenes that have a group of pieces to pick from */
const GROUPS: Record<string, Group> = { battle: 'battle', planet: 'planet', dark: 'dark', danger: 'danger' };
const TURN = 300, FADE = 1.5; // seconds of one piece before another of its group has a turn; seconds a piece takes to fade when its scene ends

type Player = ReturnType<typeof makeMusic>;
let calm: Player | null = null, calmIs = -1;
let other: { scene: string; name: string; music: Player; since: number } | null = null;
const last: Record<string, string> = {}; // the piece each scene played last
let effects: 'no' | 'loading' | 'tried' = 'no'; // (the bit crusher and the grains have to be loaded before a song that uses them)
/** a song is ready to be played (one that uses the effects waits a moment the first time, while they load) */
function ready(ctx: AudioContext, song: Song): boolean {
  if (!needsFx(song) || effects === 'tried') return true;
  if (effects === 'no') { effects = 'loading'; void prepare(ctx).then(() => { effects = 'tried'; }); }
  return false;
}
/** which piece a scene gets now: any of its group but the one it had last */
export function pickPiece(names: string[], was: string | undefined, rnd = Math.random): string {
  const fresh = names.filter((n) => n !== was), from = fresh.length ? fresh : names;
  return from[Math.floor(rnd() * from.length) % from.length];
}
/** for the tests: what is playing now */
export const musicNow = () => ({ scene: other?.scene ?? (calm ? 'space' : ''), piece: other?.name ?? (calm ? TRACKS[calmIs] : '') });

/** Once a frame. `scene` is the music the screen calls for (see the top of this file; anything else is silence). */
export function musicFrame(scene: string | undefined) {
  const ctx = audioContext();
  if (!ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime, want = audio.music && scene ? scene : '';
  // (a piece the player has changed and saved in the studio is played their way)
  // ---- the calm piece
  const which = Math.max(0, Math.min(TRACKS.length - 1, audio.track | 0)); // (the calm pieces come first in the list)
  if (calm && calmIs !== which) { calm.end(now); calm = null; }
  if (!calm && want === 'space') {
    const song = allSongs().find((s) => s.name === TRACKS[which]) ?? SONGS[0];
    if (ready(ctx, song)) { calm = makeMusic(ctx, ctx.destination, song); calmIs = which; }
  }
  calm?.frame(now, want === 'space');
  // ---- a piece for a fight or a planet
  if (other && (other.scene !== want || now - other.since > TURN)) {
    // (its scene is over, or it has had its turn and there is another to take its place)
    const more = allSongs().filter((s) => s.group === GROUPS[other!.scene]).length > 1;
    if (other.scene !== want || more) { other.music.end(now, other.scene !== want ? FADE : 4); other = null; } else other.since = now;
  }
  if (!other && GROUPS[want]) {
    const list = allSongs().filter((s) => s.group === GROUPS[want]);
    const song = list.find((s) => s.name === pickPiece(list.map((s) => s.name), last[want]));
    if (song && ready(ctx, song)) { other = { scene: want, name: song.name, music: makeMusic(ctx, ctx.destination, song), since: now }; last[want] = song.name; }
  }
  other?.music.frame(now, true);
}

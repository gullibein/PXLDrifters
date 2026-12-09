// The game's side of the music: which piece plays on which screen. (The pieces are in songs.ts and the
// synthesizer that plays them in synth.ts; jukebox.html plays all of them for listening outside the game, and
// studio.html is for changing them.)
//
// A screen names the music it wants (see Mode.music):
//   'space'   the title, flying through space, orbiting and stations
//   'battle'  a fight
//   'planet'  down on a gentle world        'dark'  on a harsh or airless one        'danger'  in immediate danger
// For each there are several pieces: one is picked at random when the scene begins (never the one that was played
// there last), and after five minutes of it another takes its place. The calm piece of 'space' is kept waiting while
// one of the other scenes plays, and goes on from where it was: a short fight does not start it again.
import { audio, audioContext } from './audio';
import { makeMusic, needsFx, prepare, type Group, type Song } from './synth';
import { SONGS, allSongs } from './songs';

/** the scenes, and the group of pieces each picks from */
const GROUPS: Record<string, Group> = { space: 'space', battle: 'battle', planet: 'planet', dark: 'dark', danger: 'danger' };
let TURN = 300; const FADE = 1.5; // seconds of one piece before another of its group has a turn; seconds a piece takes to fade when its scene ends

type Player = ReturnType<typeof makeMusic>;
let calm: { name: string; music: Player; played: number } | null = null; // (played: seconds it has been heard, not counting the time it waited)
let other: { scene: string; name: string; music: Player; since: number } | null = null;
let before = 0;
const chosen: Record<string, string> = {}; // the piece a scene has picked and is waiting for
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
/** for the tests: a shorter turn than five minutes */
export const musicTurn = (seconds: number) => { TURN = seconds; };
/** for the tests: what is playing now */
export const musicNow = () => ({ scene: other?.scene ?? (calm ? 'space' : ''), piece: other?.name ?? calm?.name ?? '' });
/** a piece of a scene's group, other than the one the scene had last, if it is ready to be played */
function pick(ctx: AudioContext, scene: string): Song | null {
  // (a piece the player has changed and saved in the studio is played their way)
  const list = allSongs().filter((s) => s.group === GROUPS[scene]);
  // (the choice is made once and then waited for: picking again while the effects load would favour the pieces that need none)
  const name = chosen[scene] ?? (chosen[scene] = pickPiece(list.map((s) => s.name), last[scene])), song = list.find((s) => s.name === name);
  if (song && !ready(ctx, song)) return null;
  delete chosen[scene];
  if (song) last[scene] = song.name;
  return song ?? null;
}
const more = (scene: string) => SONGS.filter((s) => s.group === GROUPS[scene]).length > 1;

/** Once a frame. `scene` is the music the screen calls for (see the top of this file; anything else is silence). */
export function musicFrame(scene: string | undefined) {
  const ctx = audioContext();
  if (!ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime, want = audio.music && scene ? scene : '', dt = Math.max(0, now - before);
  before = now;
  // ---- the calm piece: it waits while another scene plays, and has had its turn after five minutes of being heard
  if (calm && want === 'space' && (calm.played += dt) > TURN) { if (more('space')) { calm.music.end(now, 4); calm = null; } else calm.played = 0; }
  if (!calm && want === 'space') {
    const song = pick(ctx, 'space');
    if (song) calm = { name: song.name, music: makeMusic(ctx, ctx.destination, song), played: 0 };
  }
  calm?.music.frame(now, want === 'space');
  // ---- a piece for a fight or a planet
  const mine = want !== 'space' && GROUPS[want] ? want : '';
  if (other && (other.scene !== mine || now - other.since > TURN)) {
    // (its scene is over, or it has had its turn and there is another to take its place)
    if (other.scene !== mine || more(other.scene)) { other.music.end(now, other.scene !== mine ? FADE : 4); other = null; } else other.since = now;
  }
  if (!other && mine) {
    const song = pick(ctx, mine);
    if (song) other = { scene: mine, name: song.name, music: makeMusic(ctx, ctx.destination, song), since: now };
  }
  other?.music.frame(now, true);
}

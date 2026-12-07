import { describe, it, expect } from 'vitest';
import { SONGS, SOUNDS, allSongs, builtIn, tidy, voice, rule, strip } from '../src/core/songs';

describe('the songs that come with the game', () => {
  it('are sixteen, with different names, four of them for space', () => {
    expect(SONGS.length).toBe(16);
    expect(new Set(SONGS.map((s) => s.name)).size).toBe(16);
    expect(SONGS.filter((s) => s.group === 'space').map((s) => s.name)).toEqual(['DRIFT', 'DEEP FIELD', 'STARLANES', 'NEBULA']);
  });
  it('have an arrangement square for every part, and rules the engine can read', () => {
    for (const s of SONGS) {
      expect(s.chords.length).toBeGreaterThan(0);
      expect(s.tracks.length).toBeGreaterThan(3);
      for (const t of s.tracks) {
        expect(t.arr.length, s.name + ' / ' + t.name).toBe(s.sections);
        expect(/^[xo.]+$/.test(t.rule.pat), s.name + ' / ' + t.name).toBe(true);
        expect(t.arr.includes('x'), s.name + ' / ' + t.name + ' plays somewhere').toBe(true);
        if (t.rule.mode === 'tune') expect(t.rule.tunes.length).toBeGreaterThan(0);
        for (const line of t.rule.tunes) for (const n of line) expect(n[0]).toBeLessThan(s.steps);
        for (const i of t.rule.mode === 'seq' ? t.rule.seq : []) expect(i).toBeLessThan(6);
      }
      for (const c of s.chords) expect(c.tones.length).toBe(6);
    }
  });
  it('come through tidying unchanged (so a saved or exported song is the song)', () => {
    for (const s of SONGS) expect(tidy(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
  it('are handed out as copies', () => {
    const a = builtIn('DRIFT')!;
    a.tracks[0].mix.vol = 0;
    expect(SONGS[0].tracks[0].mix.vol).toBe(1);
    expect(builtIn('NO SUCH SONG')).toBeNull();
    expect(allSongs().map((s) => s.name)).toEqual(SONGS.map((s) => s.name)); // (no browser storage here: only the built-in ones)
  });
});
describe('tidying a song from outside', () => {
  it('refuses what is not a song', () => {
    for (const bad of [null, 3, 'x', {}, { tracks: [] }, { tracks: [], chords: [] }]) expect(tidy(bad)).toBeNull();
  });
  it('fills in whatever is missing', () => {
    const s = tidy({ name: 'MINE', chords: [{ bass: 40 }], tracks: [{ name: 'A', rule: { pat: 'x.o.' } }, {}] })!;
    expect(s.tracks.length).toBe(2);
    expect(s.tracks[0].voice).toEqual(voice());
    expect(s.tracks[0].rule).toEqual(rule({ pat: 'x.o.' }));
    expect(s.tracks[1].mix).toEqual(strip());
    expect(s.tracks[1].arr.length).toBe(s.sections);
    expect(s.chords[0].tones.length).toBeGreaterThan(0);
    expect(s.step).toBeGreaterThan(0);
  });
});
describe('the ready-made sounds', () => {
  it('all make something to hear', () => {
    for (const [name, make] of SOUNDS) { const v = make(); expect(v.oscs.length + v.noise, name).toBeGreaterThan(0); }
  });
});

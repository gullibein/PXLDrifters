import { describe, it, expect, vi } from 'vitest';
import { SONGS, WRITTEN, SOUNDS, allSongs, builtIn, tidy, tune, voice, rule, strip, oldReverb } from '../src/core/songs';
import { TUNED } from '../src/core/tuned';
import { roomShape, patience, type Song } from '../src/core/synth';
import { SOUND_FX } from '../src/core/sounds';
import { pickPiece } from '../src/core/music';

describe('the songs that come with the game', () => {
  it('are sixteen, with different names, four of them for space', () => {
    expect(SONGS.length).toBe(27);
    expect(new Set(SONGS.map((s) => s.name)).size).toBe(27);
    expect(SONGS.filter((s) => s.group === 'space').map((s) => s.name)).toEqual(['DRIFT', 'DEEP FIELD', 'STARLANES', 'NEBULA', 'LONG WAVE', 'SLOW ORBIT', 'NIGHT WATCH', 'STARDUST']);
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
  it('gives every track the room its song used to have, when the reverb was one room for the whole song', () => {
    const base = { name: 'MINE', chords: [{ bass: 40 }] }, room = oldReverb(4, 0.5);
    // as it was at first: seconds of room and how much, and for each track how much of it went there
    const old = tidy({ ...base, reverb: { size: 4, mix: 0.5 }, tracks: [{ mix: { reverb: 1 } }, { mix: { reverb: 0.5 } }, {}] })!;
    expect('reverb' in old).toBe(false);
    expect(old.tracks[0].mix).toEqual(strip(room));
    expect(old.tracks[0].mix.reverb).toBeCloseTo(0.2625, 2); // (the old room gave back the less the shorter it was: 0.2625 for each second, under a root)
    expect(old.tracks[1].mix.reverb).toBeCloseTo(old.tracks[0].mix.reverb / 2, 2);
    expect(old.tracks[2].mix).toEqual(strip({ ...room, reverb: 0 })); // (no reverb, but in the same room when it is turned up)
    // as it was for a while: one room with all its settings
    const mid = tidy({ ...base, reverb: { level: 0.5, room: 0.7, decay: 5, pre: 0.08, damp: 0.5, cut: 200, width: 0.4, early: 0.1 }, tracks: [{ mix: { reverb: 0.8 } }] })!;
    expect(mid.tracks[0].mix).toEqual(strip({ reverb: 0.4, room: 0.7, decay: 5, pre: 0.08, damp: 0.5, lowCut: 200, wide: 0.4, early: 0.1 }));
    // and as it is now: each track's own room is kept, and held in bounds
    const now = tidy({ ...base, tracks: [{ mix: { reverb: 9, room: 0.7, decay: 50, pre: 0.08, damp: 0.5, lowCut: 200, wide: 0.4, early: 0.1 } }] })!;
    expect(now.tracks[0].mix).toEqual(strip({ reverb: 4, room: 0.7, decay: 20, pre: 0.08, damp: 0.5, lowCut: 200, wide: 0.4, early: 0.1 }));
  });
});
describe('what the studio changed in the songs', () => {
  it('is laid over the songs as they are written', () => {
    const base = WRITTEN[0], first = base.tracks[0].name, last = base.tracks[base.tracks.length - 1].name;
    expect(tune(base)).toBe(base);
    const t = tune(base, { song: { gain: 0.5 }, order: [last, 'NEW ONE', first], tracks: { [first]: { arr: '.x', mix: { vol: 0.3 }, voice: { a: 0.5 } }, 'NEW ONE': { rule: { pat: 'x..' } } } });
    expect(t.gain).toBe(0.5);
    expect(t.step).toBe(base.step);
    expect(t.tracks.map((x) => x.name)).toEqual([last, 'NEW ONE', first]);
    expect(t.tracks[2].mix).toEqual({ ...base.tracks[0].mix, vol: 0.3 });
    expect(t.tracks[2].voice).toEqual({ ...base.tracks[0].voice, a: 0.5 });
    expect(t.tracks[2].arr).toBe('.x');
    expect(t.tracks[2].rule).toEqual(base.tracks[0].rule);
    expect(t.tracks[1]).toEqual({ name: 'NEW ONE', mute: false, solo: false, arr: 'x'.repeat(base.sections), voice: voice(), rule: rule({ pat: 'x..' }), mix: strip() });
    expect(base.tracks[0].mix.vol).not.toBe(0.3); // (the written song is left as it was)
  });
  it('names only songs and tracks there are', () => {
    for (const [name, t] of Object.entries(TUNED)) {
      const base = WRITTEN.find((s) => s.name === name);
      expect(base, name).toBeTruthy();
      const made = SONGS.find((s) => s.name === name)!;
      for (const k of Object.keys(t.tracks ?? {})) expect(made.tracks.some((x) => x.name === k), name + ': ' + k).toBe(true);
      expect(made.tracks.every((x) => x.arr.length === made.sections), name).toBe(true);
    }
  });
});
describe('the room of the reverb', () => {
  it('is bigger, longer and duller as its knobs say', () => {
    const r = strip(oldReverb(3, 0.4)), small = roomShape({ ...r, room: 0 }), big = roomShape({ ...r, room: 1 });
    expect(big.taps[big.taps.length - 1].t).toBeGreaterThan(small.taps[small.taps.length - 1].t * 5);
    expect(big.rise).toBeGreaterThan(small.rise);
    expect(roomShape({ ...r, decay: 8 }).length).toBeGreaterThan(roomShape({ ...r, decay: 2 }).length * 3);
    expect(roomShape({ ...r, damp: 0 }).dull).toBe(1);
    expect(roomShape({ ...r, damp: 1 }).bright).toBeLessThan(roomShape({ ...r, damp: 0 }).bright / 2);
  });
});
describe('the ready-made sounds', () => {
  it('all make something to hear', () => {
    for (const [name, make] of SOUNDS) { const v = make(); expect(v.oscs.length + v.noise, name).toBeGreaterThan(0); }
  });
});
describe('the piece the game picks', () => {
  it('is never the one that played last, where there is another', () => {
    const names = ['A', 'B', 'C'];
    for (let i = 0; i < 40; i++) expect(pickPiece(names, 'B', () => i / 40)).not.toBe('B');
    expect(pickPiece(['A'], 'A')).toBe('A');
    expect(names).toContain(pickPiece(names, undefined, () => 0.99));
  });
  it('has something for every scene', () => {
    for (const g of ['space', 'battle', 'planet', 'dark', 'danger']) expect(SONGS.some((s) => s.group === g), g).toBe(true);
  });
});

describe('the radio', () => {
  const noisy = (list: Song[]) => list.map((s) => s.tracks.filter((t) => t.mix.hiss > 0 || t.mix.crackle > 0 || t.mix.whine > 0).length);
  it('has its static, crackle and whistle on one track of a piece at most (it marks the whole piece)', () => {
    expect(Math.max(...noisy(SONGS))).toBe(1);
  });
  it('is written into two pieces only (a piece tuned in the studio may have been given it there)', () => {
    const n = noisy(WRITTEN);
    expect(WRITTEN.filter((_, i) => n[i]).map((s) => s.name)).toEqual(['LONG WAVE', 'DEAD SIGNAL']);
  });
});

describe('the record', () => {
  const worn = (s: Song) => s.tracks.filter((t) => t.mix.dust > 0 || t.mix.pops > 0 || t.mix.groove > 0 || t.mix.rumble > 0);
  it('crackles under two pieces only, on one track of each, from the first chord to the last', () => {
    expect(SONGS.filter((s) => worn(s).length).map((s) => s.name)).toEqual(['NIGHT WATCH', 'STARDUST']);
    for (const s of SONGS) {
      expect(worn(s).length, s.name).toBeLessThanOrEqual(1);
      for (const t of worn(s)) { expect(t.arr, s.name).toBe('x'.repeat(s.sections)); expect(t.mix.squelch).toBe(0); }
    }
  });
  it('is played with a beat that leans back: every track of the beat as late as the others', () => {
    for (const name of ['NIGHT WATCH', 'STARDUST']) {
      const s = SONGS.find((x) => x.name === name)!, swung = new Set(s.tracks.map((t) => t.rule.swing).filter((v) => v > 0));
      expect(swung.size, name).toBe(1);
      expect(s.steps % 2, name).toBe(0); // (an odd count of steps would turn the swing round with every chord)
    }
    for (const s of SONGS) if (!['NIGHT WATCH', 'STARDUST'].includes(s.name)) for (const t of s.tracks) expect(t.rule.swing, s.name).toBe(0);
  });
});

describe('how far ahead a page that is not looked at schedules', () => {
  it('is a second and a half while the page gets its turns, more when it is kept waiting, and never more than five', () => {
    let now = 1000;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    const waited = patience();
    expect(waited()).toBe(1.5);
    for (let i = 0; i < 50; i++) { now += 80; expect(waited()).toBe(1.5); }
    now += 1000; // (a browser that lets the page run once a second)
    expect(waited()).toBeCloseTo(1.9, 5);
    now += 4000; // (held up for four seconds)
    expect(waited()).toBe(5);
    for (let i = 0; i < 6000; i++) { now += 100; waited(); } // (ten minutes of prompt turns: forgotten)
    expect(waited()).toBe(1.5);
    clock.mockRestore();
  });
});

describe('the sound effects', () => {
  const KINDS = ['shoot', 'hit', 'pick', 'ui', 'boom', 'dig', 'bad', 'good', 'jump', 'zap', 'hop', 'alarm'];
  it('are a track each of one song the studio could read', () => {
    expect(SOUND_FX.tracks.map((t) => t.name).sort()).toEqual([...KINDS].sort());
    expect(tidy(JSON.parse(JSON.stringify(SOUND_FX)))?.tracks.length).toBe(KINDS.length);
  });
  it('need nothing that has to be loaded first (no bit crusher, grains or radio), and sound at once', () => {
    for (const t of SOUND_FX.tracks) {
      const m = t.mix;
      expect(m.bits >= 16 && m.down <= 1 && m.grain === 0 && m.hiss === 0 && m.crackle === 0 && m.whine === 0 && m.band === 0, t.name).toBe(true);
      expect(t.rule.pat[0], t.name).toBeTruthy();
    }
  });
});

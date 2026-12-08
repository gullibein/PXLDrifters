// Makes the songs of a studio file the songs that come with the game.
//
//   npx vite-node tools/take-songs.ts <file from the studio's EXPORT ALL>
//
// The songs are written out in src/core/songs.ts (WRITTEN). This compares each song of the file with the written one
// and puts whatever is different into src/core/tuned.ts, which the game lays over the written songs. It then checks
// that the result is the file's song exactly, and stops with an error if it is not.
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { WRITTEN, tidy, tune, voice, rule, strip, type Tuned } from '../src/core/songs';
import type { Song, Track } from '../src/core/synth';

const path = process.argv[2];
if (!path) { console.error('Which file? npx vite-node tools/take-songs.ts <file>'); process.exit(1); }
const raw = JSON.parse(readFileSync(path, 'utf8'));
const list: unknown[] = Array.isArray(raw) ? raw : Array.isArray(raw?.songs) ? raw.songs : [raw];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** the settings of `now` that are not as in `was` (each whole: a list is not compared item by item) */
const changed = <T extends object>(was: T, now: T): Partial<T> => {
  const out: Partial<T> = {};
  for (const k of Object.keys(now) as (keyof T)[]) if (!same(was[k], now[k])) out[k] = now[k];
  return out;
};
const some = (o: object) => Object.keys(o).length > 0;
/** the same thing with its settings in a fixed order, so that two of them can be compared as text */
const sorted = (v: unknown): unknown => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted((v as Record<string, unknown>)[k])])) : v);

const all: Record<string, Tuned> = {};
let wrong = 0;
for (const item of list) {
  const theirs = tidy(item);
  if (!theirs) { console.error('Not a song: skipped.'); wrong++; continue; }
  const base = WRITTEN.find((s) => s.name === theirs.name);
  if (!base) { console.error(theirs.name + ' is not one of the songs written in src/core/songs.ts: a new song has to be added there first.'); wrong++; continue; }
  for (const s of [base, theirs]) if (new Set(s.tracks.map((t) => t.name)).size !== s.tracks.length) { console.error(s.name + ' has two tracks of the same name: they are told apart by name.'); process.exit(1); }
  for (const t of theirs.tracks) t.solo = false;
  const t: Tuned = {};
  const { tracks: _a, ...was } = tidy(JSON.parse(JSON.stringify(base)))!, { tracks: _b, ...now } = theirs;
  const top = changed(was, now);
  if (some(top)) t.song = top;
  if (!same(base.tracks.map((x) => x.name), theirs.tracks.map((x) => x.name))) t.order = theirs.tracks.map((x) => x.name);
  const sections = theirs.sections;
  for (const tr of theirs.tracks) {
    const b: Track = base.tracks.find((x) => x.name === tr.name) ?? { name: tr.name, mute: false, solo: false, arr: 'x'.repeat(sections), voice: voice(), rule: rule(), mix: strip() };
    const o: NonNullable<Tuned['tracks']>[string] = {};
    if (tr.arr !== b.arr) o.arr = tr.arr;
    if (tr.mute !== b.mute) o.mute = tr.mute;
    const v = changed(b.voice, tr.voice), r = changed(b.rule, tr.rule), m = changed(b.mix, tr.mix);
    if (some(v)) o.voice = v;
    if (some(r)) o.rule = r;
    if (some(m)) o.mix = m;
    if (some(o)) (t.tracks ??= {})[tr.name] = o;
  }
  // the proof: the written song with this laid over it is the file's song
  const made = tidy(JSON.parse(JSON.stringify(tune(base, t))));
  if (!same(sorted(made), sorted(theirs))) { console.error(theirs.name + ': what was made is NOT the song of the file.'); wrong++; continue; }
  if (some(t)) all[theirs.name] = t;
  const n = Object.values(t.tracks ?? {}).reduce((x, o) => x + Object.keys(o.voice ?? {}).length + Object.keys(o.rule ?? {}).length + Object.keys(o.mix ?? {}).length + (o.arr ? 1 : 0) + (o.mute !== undefined ? 1 : 0), 0) + Object.keys(t.song ?? {}).length;
  console.log(theirs.name.padEnd(14), some(t) ? n + ' settings changed' + (t.order ? ', tracks ' + base.tracks.length + ' -> ' + theirs.tracks.length : '') : 'as written');
}
if (wrong) { console.error('\nNothing was written: ' + wrong + ' of the songs could not be taken.'); process.exit(1); }
// (songs the file does not have keep what was taken for them before)
const { TUNED: before } = await import('../src/core/tuned');
for (const s of WRITTEN) if (!list.some((x) => (x as Song | null)?.name === s.name) && before[s.name]) all[s.name] = before[s.name];

const q = (v: unknown) => JSON.stringify(v).replace(/"([A-Za-z_][A-Za-z0-9_]*)":/g, '$1: ').replace(/,(?=[^ ])/g, ', ').replace(/"/g, "'");
let text = `// The songs as they were worked on by ear in the studio: for each song, whatever is different from how it is written
// in songs.ts (WRITTEN). The game lays these over the written songs (see tune there).
//
// MADE BY tools/take-songs.ts FROM A FILE OF THE STUDIO'S "EXPORT ALL": not to be changed by hand. To take in a new
// file:  npx vite-node tools/take-songs.ts <file>
import type { Tuned } from './songs';
export const TUNED: Record<string, Tuned> = {\n`;
for (const s of WRITTEN) {
  const t = all[s.name];
  if (!t) continue;
  text += `  ${q(s.name)}: {\n`;
  if (t.song) text += `    song: ${q(t.song)},\n`;
  if (t.order) text += `    order: ${q(t.order)},\n`;
  if (t.tracks) { text += '    tracks: {\n'; for (const [name, o] of Object.entries(t.tracks)) text += `      ${q(name)}: ${q(o)},\n`; text += '    },\n'; }
  text += '  },\n';
}
text += '};\n';
writeFileSync(fileURLToPath(new URL('../src/core/tuned.ts', import.meta.url)), text);
console.log('\nWritten to src/core/tuned.ts: ' + Object.keys(all).length + ' of the ' + WRITTEN.length + ' songs have changes.');

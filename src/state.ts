// The persistent save: everything the player has changed. The generated universe is NOT
// stored here - only deltas (dug tiles, buildings, mined asteroids...) keyed by seed-derived ids.
import { RNG } from './core/rng';
import { Bag, PartId, PART_IDS, ResId, RES, RES_IDS, Skill, SKILLS, StructId, PARTS, MAX_PART } from './data';

export interface Crew {
  id: number; name: string; species: number; hue: number; skills: Record<Skill, number>;
  hp: number; xp: number; level: number;
  loc: string; // 'ship' or a planet id
  job: string; // ship: helm|shields|weapons|engines ; colony: structure id ; '' = idle
}
export interface Struct { id: number; type: StructId; x: number; y: number }
export interface PlanetSave { tiles: Record<number, number>; structs: Struct[]; store: Bag; air: number; lastT: number; acc: number; nextId: number; legacy?: boolean }
export interface SysSave { ast: number[]; wrecks: number[]; pirates: number[]; hired: number[] }
export interface GameState {
  v: number; seed: string; time: number; credits: number; cargo: Bag;
  ship: { hull: number; fuel: number; parts: Record<PartId, number>; x: number; y: number; vx: number; vy: number; angle: number };
  crew: Crew[]; nextId: number; sys: number; visited: number[];
  sysSave: Record<number, SysSave>; planets: Record<string, PlanetSave>;
  stats: { mined: number; sold: number; landings: number; dug: number; kills: number; jumps: number; hires: number };
  obj: number; objDone: number[]; blueprints: number; landed: string | null;
}

export const SAVE_KEY = 'pxldrifters-save';
/** Saves made before the game was renamed are still picked up from here. */
const OLD_SAVE_KEY = 'driftlings-save-v1';
export const SHIP_JOBS = ['helm', 'shields', 'weapons', 'engines'];

export function newGame(seed: string): GameState {
  const parts = {} as Record<PartId, number>;
  for (const p of PART_IDS) parts[p] = 1;
  const sk = (o: Partial<Record<Skill, number>>) => {
    const s = {} as Record<Skill, number>;
    for (const k of SKILLS) s[k] = o[k] ?? 0;
    return s;
  };
  const r = new RNG('crew:' + seed);
  return {
    v: 2, seed, time: 0, credits: 150,
    cargo: { water: 6, food: 8 }, // supplies only: every bit of metal has to be mined or bought
    ship: { hull: 20, fuel: 16, parts, x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2 },
    crew: [
      { id: 0, name: 'CAPTAIN', species: 0, hue: r.int(0, 19), skills: sk({ pilot: 2, miner: 1, science: 1 }), hp: 100, xp: 0, level: 1, loc: 'ship', job: 'helm' },
      { id: 1, name: 'BOLT', species: 1, hue: r.int(0, 19), skills: sk({ engineer: 2, gunner: 1 }), hp: 100, xp: 0, level: 1, loc: 'ship', job: 'weapons' },
    ],
    nextId: 2, sys: 0, visited: [0], sysSave: {}, planets: {},
    stats: { mined: 0, sold: 0, landings: 0, dug: 0, kills: 0, jumps: 0, hires: 0 },
    obj: 0, objDone: [], blueprints: 0, landed: null,
  };
}

// ---------------------------------------------------------------- derived ship stats
export const maxHull = (s: GameState) => 14 + 6 * s.ship.parts.hull;
export const maxFuel = (_s: GameState) => 20;
export const cargoCap = (s: GameState) => 40 + 20 * (s.ship.parts.cargo - 1);
export const packCap = (s: GameState) => 8 + 6 * (s.ship.parts.suit - 1);
export const o2Cap = (s: GameState) => 60 + 40 * (s.ship.parts.suit - 1);
export const reactorCap = (s: GameState) => 2 + 2 * s.ship.parts.reactor;
/** Jetpack fuel (out of a 100-unit tank) burned per second of flight; each jetpack level burns less. */
export const jetBurn = (s: GameState) => 18 * [1, 0.75, 0.55, 0.4][Math.max(1, Math.min(4, s.ship.parts.jetpack ?? 1)) - 1];
/** Temperatures (Celsius) the suit keeps you safe in; each suit level widens the range by 25 degrees either way. */
export const suitRange = (s: GameState): [number, number] => [-30 - 25 * (s.ship.parts.suit - 1), 50 + 25 * (s.ship.parts.suit - 1)];

export function bagTotal(b: Bag): number {
  let n = 0;
  for (const k of RES_IDS) n += b[k] ?? 0;
  return n;
}
export const cargoUsed = (s: GameState) => Math.floor(bagTotal(s.cargo));

/** Adds up to n units, returns how many actually fit. */
export function addCargo(s: GameState, res: ResId, n: number): number {
  const fit = Math.max(0, Math.min(n, cargoCap(s) - cargoUsed(s)));
  if (fit > 0) s.cargo[res] = (s.cargo[res] ?? 0) + fit;
  return fit;
}
export function hasBag(have: Bag, need: Bag | null): boolean {
  if (!need) return true;
  for (const k in need) if (Math.floor(have[k as ResId] ?? 0) < need[k as ResId]!) return false;
  return true;
}
export function takeBag(have: Bag, need: Bag | null) {
  if (!need) return;
  for (const k in need) have[k as ResId] = (have[k as ResId] ?? 0) - need[k as ResId]!;
}
export function bagText(b: Bag | null): string {
  if (!b) return '';
  return Object.keys(b).map((k) => b[k as ResId] + ' ' + RES[k as ResId].short).join(', ');
}

export const shipCrew = (s: GameState) => s.crew.filter((c) => c.loc === 'ship');
export function bestSkill(s: GameState, skill: Skill): number {
  let b = 0;
  for (const c of shipCrew(s)) b = Math.max(b, c.skills[skill]);
  return b;
}
export function crewAt(s: GameState, job: string): Crew | undefined {
  return s.crew.find((c) => c.loc === 'ship' && c.job === job);
}
export function giveXp(c: Crew, n: number): boolean {
  c.xp += n;
  const need = 40 + c.level * 30;
  if (c.xp < need) return false;
  c.xp -= need;
  c.level++;
  // level-ups sharpen what the crew member is already good at
  const top = [...SKILLS].sort((a, b) => c.skills[b] - c.skills[a])[c.level % 2];
  c.skills[top] = Math.min(6, c.skills[top] + 1);
  return true;
}

export function sysSave(s: GameState, id: number): SysSave {
  return (s.sysSave[id] ??= { ast: [], wrecks: [], pirates: [], hired: [] });
}
export function planetSave(s: GameState, id: string): PlanetSave {
  return (s.planets[id] ??= { tiles: {}, structs: [], store: {}, air: 0, lastT: s.time, acc: 0, nextId: 1 });
}

export function upgradeCost(s: GameState, p: PartId): { cost: number; need: Bag | null } | null {
  const lvl = s.ship.parts[p];
  if (lvl >= MAX_PART) return null;
  return { cost: PARTS[p].cost[lvl - 1], need: PARTS[p].need[lvl - 1] };
}

/** Objective chain progress - returns true if it advanced. */
export function checkObjective(s: GameState): boolean {
  const anyStruct = (t: StructId) => Object.values(s.planets).some((p) => p.structs.some((x) => x.type === t));
  const done = [
    () => s.stats.mined >= 4,
    () => s.stats.sold >= 1,
    () => s.stats.landings >= 1,
    () => s.stats.dug >= 12,
    () => anyStruct('habitat'),
    () => anyStruct('solar') && anyStruct('o2gen'),
    () => s.stats.hires >= 1,
    () => s.stats.kills >= 1,
    () => s.stats.jumps >= 1,
    () => false,
  ];
  // Objectives can be finished in any order; the HUD shows the first one still open.
  let advanced = false;
  done.forEach((fn, i) => {
    if (!s.objDone.includes(i) && fn()) {
      s.objDone.push(i);
      s.credits += 50;
      advanced = true;
    }
  });
  s.obj = done.findIndex((_, i) => !s.objDone.includes(i));
  return advanced;
}

// ---------------------------------------------------------------- persistence
let memorySave: string | null = null; // fallback when localStorage is unavailable
export function saveGame(s: GameState): boolean {
  const json = JSON.stringify(s);
  memorySave = json;
  try {
    localStorage.setItem(SAVE_KEY, json);
    return true;
  } catch {
    return false;
  }
}
export function loadGame(): GameState | null {
  let json: string | null = null;
  try {
    json = localStorage.getItem(SAVE_KEY) ?? localStorage.getItem(OLD_SAVE_KEY);
  } catch {
    json = null;
  }
  json ??= memorySave;
  if (!json) return null;
  try {
    const s = JSON.parse(json) as GameState;
    return s && (s.v === 1 || s.v === 2) ? s : null;
  } catch {
    return null;
  }
}
export function wipeSave() {
  memorySave = null;
  try {
    localStorage.removeItem(SAVE_KEY);
    localStorage.removeItem(OLD_SAVE_KEY);
  } catch {
    /* ignore */
  }
}

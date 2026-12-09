// The persistent save: everything the player has changed. The generated universe is NOT
// stored here - only deltas (dug tiles, buildings, mined asteroids...) keyed by seed-derived ids.
import { RNG } from './core/rng';
import { Bag, PartId, PART_IDS, ResId, RES, RES_IDS, Skill, SKILLS, StructId, PARTS, MAX_PART, WeaponId, AugId, WEAPONS, AMMO_IDS, MAX_WEAPONS, GadgetId, GADGETS, GearId, GEAR, MAX_GEAR } from './data';

export interface Crew {
  id: number; name: string; species: number; hue: number; skills: Record<Skill, number>;
  hp: number; xp: number; level: number;
  loc: string; // 'ship' or a planet id
  job: string; // ship: helm|shields|weapons|engines ; colony: structure id ; '' = idle
}
export interface Struct { id: number; type: StructId; x: number; y: number }
export interface PlanetSave { tiles: Record<number, number>; structs: Struct[]; store: Bag; air: number; lastT: number; acc: number; nextId: number; legacy?: boolean; lost?: LostPack[]; scans?: number[] } // (scans: the columns where a sonic sensor stands)
/** A backpack left lying where its owner fell: (x, y) is the spot on the ground under it, in pixels of that site's terrain. */
export interface LostPack { x: number; y: number; bag: Bag }
export interface SysSave { ast: number[]; wrecks: number[]; pirates: number[]; hired: number[] }
export interface GameState {
  v: number; seed: string; time: number; credits: number; cargo: Bag;
  ship: { hull: number; fuel: number; parts: Record<PartId, number>; x: number; y: number; vx: number; vy: number; angle: number };
  crew: Crew[]; nextId: number; sys: number; visited: number[];
  sysSave: Record<number, SysSave>; planets: Record<string, PlanetSave>;
  stats: { mined: number; sold: number; landings: number; dug: number; kills: number; jumps: number; hires: number };
  obj: number; objDone: number[]; blueprints: number; landed: string | null;
  /** the planet (by index in its system) or station the ship is orbiting: a = angle round it, r = distance, dir = which way round, w = how fast it is going round, R and v = the size and speed of the circle it settles on */
  orbit: { kind: 'planet' | 'station'; i: number; a: number; r: number; dir: number; w?: number; R?: number; v?: number } | null;
  /** a one-off practice fight from the title screen: never saved */
  arena?: boolean;
  /** the weapons the ship owns (the MISSILE CANNON always among them), and the shield augments fitted */
  weapons: WeaponId[]; augments: AugId[];
  /** the weapons that are armed (no more than the ship has bays), the missiles aboard, and the kind loaded in the cannon */
  armed: WeaponId[]; ammo: Partial<Record<WeaponId, number>>; loaded: WeaponId;
  /** maneuver devices: the ones aboard, and the one fitted in the slot (null = none) */
  gadgets: GadgetId[]; gadget: GadgetId | null;
  gear?: Partial<Record<GearId, number>>; lamp?: number; // explorer's gear by kind; light stones found in ruins (each adds a square to the suit's lamp)
  /** while landed: the id of the crew member who went down in the lander, and the column of ground the lander stands on */
  explorer?: number; landX?: number;
  /** what is left in the lander's tank, out of 100 (it is filled aboard the ship, before every trip down) */
  landerFuel?: number;
  /** life forms the astronaut has been close enough to log: `planet id:name` */
  lifeLog: string[];
}

export const SAVE_KEY = 'pxldrifters-save';
/** Saves made before the game was renamed are still picked up from here. */
const OLD_SAVE_KEY = 'driftlings-save-v1';
/** Posts aboard the ship. The EXPLORER is the one who takes the lander down to a planet. */
export const SHIP_JOBS = ['helm', 'shields', 'weapons', 'engines', 'explorer'];
/** The crew member posted as explorer, if there is one aboard. */
export const postedExplorer = (s: GameState) => s.crew.find((c) => c.loc === 'ship' && c.job === 'explorer');
/** The crew member who is down on the planet in the lander (or would go: the first one aboard). */
export const explorerOf = (s: GameState) => s.crew.find((c) => c.id === s.explorer && c.loc === 'ship') ?? postedExplorer(s) ?? s.crew.find((c) => c.loc === 'ship') ?? s.crew[0];

export function newGame(seed: string): GameState {
  const parts = {} as Record<PartId, number>;
  for (const p of PART_IDS) parts[p] = 1;
  parts.zapper = 0; // the astronaut starts unarmed: the first zapper is bought at a shipyard
  const sk = (o: Partial<Record<Skill, number>>) => {
    const s = {} as Record<Skill, number>;
    for (const k of SKILLS) s[k] = o[k] ?? 0;
    return s;
  };
  const r = new RNG('crew:' + seed);
  return {
    v: 2, seed, time: 0, credits: 150,
    cargo: { water: 6, food: 8 }, // supplies only: every bit of metal has to be mined or bought
    ship: { hull: 20, fuel: 10, parts, x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2 },
    crew: [
      { id: 0, name: 'CAPTAIN', species: 0, hue: r.int(0, 19), skills: sk({ pilot: 2, miner: 1, science: 1 }), hp: 100, xp: 0, level: 1, loc: 'ship', job: 'helm' },
      { id: 1, name: 'BOLT', species: 1, hue: r.int(0, 19), skills: sk({ engineer: 2, gunner: 1 }), hp: 100, xp: 0, level: 1, loc: 'ship', job: 'weapons' },
    ],
    nextId: 2, sys: 0, visited: [0], sysSave: {}, planets: {},
    stats: { mined: 0, sold: 0, landings: 0, dug: 0, kills: 0, jumps: 0, hires: 0 },
    obj: 0, objDone: [], blueprints: 0, landed: null, lifeLog: [], orbit: null, weapons: ['launcher'], augments: [], armed: ['launcher'], ammo: { missile: 10 }, loaded: 'missile', gadgets: [], gadget: null,
  };
}

// ---------------------------------------------------------------- derived ship stats
export const maxHull = (s: GameState) => 14 + 6 * s.ship.parts.hull;
// What each level of a part gives. Everything starts out poor (level 1) and is worth upgrading.
const lvl = (s: GameState, p: PartId) => Math.max(1, Math.min(MAX_PART, s.ship.parts[p] ?? 1)) - 1;
export const maxFuel = (s: GameState) => [10, 16, 24, 34][lvl(s, 'tank')];
export const cargoCap = (s: GameState) => [30, 50, 75, 100][lvl(s, 'cargo')];
export const packCap = (s: GameState) => 8 + 6 * (s.ship.parts.suit - 1);
/** Seconds of oxygen in the suit. */
/** How many squares the suit's lamp lights in the dark underground: two with the first suit, more with each better one (and with a light stone). */
export const lampRange = (s: GameState) => [2, 3, 4, 5.5][lvl(s, 'suit')] + (s.lamp ?? 0);
export const gearOf = (s: GameState, id: GearId) => s.gear?.[id] ?? 0;
/** one more of a kind of gear, if there is room for it (nine of a kind at most) */
export function addGear(s: GameState, id: GearId, n = 1): boolean {
  if (!GEAR[id] || gearOf(s, id) >= MAX_GEAR) return false;
  (s.gear ??= {})[id] = Math.min(MAX_GEAR, gearOf(s, id) + n);
  return true;
}
export const o2Cap = (s: GameState) => [35, 70, 110, 160][lvl(s, 'suit')];
/** How many weapons the ship can have armed at once. */
export const weaponBays = (s: GameState) => lvl(s, 'weapon') + 1;
/** The shield: seconds it can be held up, and seconds to recharge from empty. The first one is barely a blink. */
export const shieldTime = (s: GameState) => [1, 1.6, 2.4, 3.4][lvl(s, 'shield')];
export const shieldRecharge = (s: GameState) => [3, 2.6, 2.2, 1.8][lvl(s, 'shield')];
/** Seconds the missile cannon takes to charge for a shot: a long wait until the reactor is upgraded. */
export const launcherCharge = (s: GameState) => [4, 3.1, 2.3, 1.6][lvl(s, 'reactor')];
/** How many of a kind of missile are aboard. */
export const ammoOf = (s: GameState, id: WeaponId) => Math.max(0, Math.floor(s.ammo[id] ?? 0));
/**
 * Keep the weapons in order: old saves had missiles as weapons of their own (they become missiles for the cannon),
 * the cannon is always aboard, no more is armed than there are bays, and something is always armed and loaded.
 */
export function fixLoadout(s: GameState) {
  s.ammo ??= {};
  const had = s.weapons ?? [];
  if (!had.includes('launcher')) {
    // (a save from before the missile cannon: each missile weapon it had becomes a few of those missiles)
    for (const id of had) if (WEAPONS[id]?.ammo) s.ammo[id] = (s.ammo[id] ?? 0) + (id === 'missile' ? 10 : 3);
    s.ammo.missile = Math.max(10, s.ammo.missile ?? 0);
  }
  s.weapons = ['launcher', ...had.filter((id, i) => WEAPONS[id] && !WEAPONS[id].ammo && id !== 'launcher' && had.indexOf(id) === i)].slice(0, MAX_WEAPONS) as WeaponId[];
  const bays = weaponBays(s);
  s.armed = (s.armed ?? s.weapons).filter((id, i, a) => s.weapons.includes(id) && a.indexOf(id) === i).slice(0, bays);
  if (!s.armed.length) s.armed = [s.weapons[0]];
  if (!s.loaded || !WEAPONS[s.loaded]?.ammo) s.loaded = 'missile';
  // (an empty kind is swapped for one there is some of)
  if (ammoOf(s, s.loaded) <= 0) s.loaded = AMMO_IDS.find((id) => ammoOf(s, id) > 0) ?? s.loaded;
  // maneuver devices: with any aboard, one of them is fitted
  s.gadgets = (s.gadgets ?? []).filter((id, i, a) => GADGETS[id] && a.indexOf(id) === i);
  if (!s.gadget || !s.gadgets.includes(s.gadget)) s.gadget = s.gadgets[0] ?? null;
}
/** Seconds a maneuver device takes to recharge: a better engine brings it down (to a little over half). */
export const gadgetCharge = (s: GameState, id: GadgetId) => GADGETS[id].cd * [1, 0.85, 0.7, 0.55][lvl(s, 'engine')];
/** How hard the missile cannon kicks the ship back when it fires: the first cannon a good deal, the best not at all. */
export const launcherRecoil = (s: GameState) => [20, 11, 5, 0][lvl(s, 'reactor')];
/** How much faster guns reload and cool with a better reactor. */
export const reloadRate = (s: GameState) => [1, 1.12, 1.25, 1.4][lvl(s, 'reactor')];
/** Jetpack fuel (out of a 100-unit tank) burned per second of flight: the first jetpack only manages a short burst. */
export const jetBurn = (s: GameState) => [110, 60, 30, 14][lvl(s, 'jetpack')];
/** How hard the jetpack pushes (1 = the standard pack) and how fast its tank refills while you stand on the ground. */
export const jetLift = (s: GameState) => [0.7, 0.85, 1, 1.15][lvl(s, 'jetpack')];
export const jetCharge = (s: GameState) => [14, 18, 24, 32][lvl(s, 'jetpack')];
/** How fast the drill cuts, as a multiple of a tile's base digging time. */
export const drillSpeed = (s: GameState) => [0.6, 1.1, 1.8, 2.8][lvl(s, 'drill')];
/** Has the astronaut got a zapper at all? */
export const hasZapper = (s: GameState) => (s.ship.parts.zapper ?? 0) >= 1;
/** The astronaut's gun: seconds between shots, how far a shot carries (pixels), and damage. */
export const zapper = (s: GameState) => [{ cd: 0.7, reach: 28, dmg: 1 }, { cd: 0.45, reach: 54, dmg: 1 }, { cd: 0.33, reach: 80, dmg: 2 }, { cd: 0.24, reach: 110, dmg: 3 }][lvl(s, 'zapper')];
/** Temperatures (Celsius) the suit keeps you safe in: the first suit only copes with mild weather. */
export const suitRange = (s: GameState): [number, number] => [[-5, -30, -60, -100][lvl(s, 'suit')], [38, 60, 90, 125][lvl(s, 'suit')]];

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
/** the best of a skill among the crew at one of the ship's posts (helm, shields, weapons, engines) */
export const postSkill = (s: GameState, job: string, skill: Skill) => shipCrew(s).reduce((m, c) => (c.job === job ? Math.max(m, c.skills[skill]) : m), 0);
/** seconds the drive takes to charge for warping out of a fight: a better engine is quicker */
export const warpTime = (s: GameState) => 10 - 1.5 * (Math.max(1, s.ship.parts.engine) - 1);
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
  if (lvl < 1) return { cost: PARTS[p].first ?? 0, need: null }; // buying the first one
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

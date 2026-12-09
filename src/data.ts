// Static game data: resources, ship parts, weapons, colony structures, names.
// Pure data, no DOM - shared by every gameplay mode.
import { RNG } from './core/rng';

export type ResId = 'iron' | 'copper' | 'titanium' | 'uranium' | 'crystal' | 'water' | 'oil' | 'gas' | 'bio' | 'relic' | 'scrap' | 'food';
export const RES: Record<ResId, { name: string; short: string; price: number; color: string }> = {
  iron: { name: 'IRON', short: 'IRON', price: 8, color: '#94b0c2' },
  copper: { name: 'COPPER', short: 'COPPER', price: 12, color: '#ef7d57' },
  titanium: { name: 'TITANIUM', short: 'TITAN', price: 32, color: '#f4f4f4' },
  uranium: { name: 'URANIUM', short: 'URAN', price: 60, color: '#a7f070' },
  crystal: { name: 'CRYSTAL', short: 'CRYSTAL', price: 90, color: '#ff77a8' },
  water: { name: 'WATER', short: 'WATER', price: 6, color: '#41a6f6' },
  oil: { name: 'OIL', short: 'OIL', price: 22, color: '#5d275d' },
  gas: { name: 'GAS', short: 'GAS', price: 16, color: '#73eff7' },
  bio: { name: 'BIO SAMPLE', short: 'BIO', price: 40, color: '#38b764' },
  relic: { name: 'RELIC', short: 'RELIC', price: 160, color: '#ffcd75' },
  scrap: { name: 'SCRAP', short: 'SCRAP', price: 5, color: '#566c86' },
  food: { name: 'FOOD', short: 'FOOD', price: 10, color: '#b13e53' },
};
export const RES_IDS = Object.keys(RES) as ResId[];
/** How the market lists goods. */
export const RES_GROUPS: [string, ResId[]][] = [
  ['MINERALS', ['iron', 'copper', 'titanium', 'uranium', 'crystal']],
  ['SUPPLIES', ['water', 'food']],
  ['FUEL', ['oil', 'gas']],
  ['OTHER', ['bio', 'relic', 'scrap']],
];
export type Bag = Partial<Record<ResId, number>>;

export type Skill = 'pilot' | 'engineer' | 'gunner' | 'science' | 'miner' | 'botany';
export const SKILLS: Skill[] = ['pilot', 'engineer', 'gunner', 'science', 'miner', 'botany'];
export const SKILL_NAME: Record<Skill, string> = { pilot: 'PILOT', engineer: 'ENGINEER', gunner: 'GUNNER', science: 'SCIENCE', miner: 'MINER', botany: 'BOTANY' };
/** what a skill is good for, in a line (shown under a crew card when the skill is pointed at) */
export const SKILL_DESC: Record<Skill, string> = {
  pilot: 'PILOT: AT THE HELM, TURNS THE SHIP FASTER. FLIES IT OUT OF TROUBLE',
  engineer: 'ENGINEER: AT THE SHIELDS, FASTER RECHARGE. AT THE ENGINES, MORE THRUST, A COOLER LANDER. AT A BASE, AIR AND WATER',
  gunner: 'GUNNER: AT THE WEAPONS, RELOADS THEM FASTER',
  science: 'SCIENCE: MAKES SENSE OF THE RELICS, RIFTS AND ALIEN TECH YOU COME ACROSS',
  miner: 'MINER: DIGS FASTER AS THE EXPLORER. RUNS A MINING RIG AT A BASE',
  botany: 'BOTANY: GROWS MORE FOOD IN A GREENHOUSE AT A BASE',
};
export const SKILL_SHORT: Record<Skill, string> = { pilot: 'PIL', engineer: 'ENG', gunner: 'GUN', science: 'SCI', miner: 'MIN', botany: 'BOT' };

export type PartId = 'engine' | 'tank' | 'gyro' | 'shield' | 'weapon' | 'reactor' | 'hull' | 'cargo' | 'drill' | 'zapper' | 'suit' | 'jetpack';
export const MAX_PART = 4;
/** cost[i] / need[i] = price of upgrading from level i+1 to level i+2 */
export const PARTS: Record<PartId, { name: string; desc: string; cost: number[]; need: (Bag | null)[]; first?: number }> = {
  engine: { name: 'ENGINE', desc: 'THRUST, SPEED, JUMP RANGE, QUICKER WARP OUT', cost: [250, 600, 1400], need: [null, { titanium: 4 }, { crystal: 3 }] },
  tank: { name: 'FUEL TANK', desc: 'MORE FUEL: FLY AND JUMP FURTHER', cost: [150, 380, 850], need: [null, { iron: 8 }, { titanium: 5 }] },
  gyro: { name: 'GYRO', desc: 'TURNING', cost: [120, 300, 700], need: [null, null, { titanium: 4 }] },
  shield: { name: 'SHIELDS', desc: 'SHIELD HOLDS LONGER, RECHARGES FASTER', cost: [300, 700, 1500], need: [null, { crystal: 2 }, { crystal: 5 }] },
  weapon: { name: 'GUN BAYS', desc: 'ROOM TO ARM ONE MORE WEAPON', cost: [280, 650, 1500], need: [null, { titanium: 3 }, { uranium: 3 }] },
  reactor: { name: 'REACTOR', desc: 'MISSILE CANNON CHARGES FASTER, GUNS TOO', cost: [260, 620, 1300], need: [null, { uranium: 2 }, { uranium: 5 }] },
  hull: { name: 'HULL', desc: 'HULL STRENGTH', cost: [200, 450, 1000], need: [null, { titanium: 5 }, { titanium: 10 }] },
  cargo: { name: 'CARGO BAY', desc: 'SHIP CARGO SPACE', cost: [180, 400, 900], need: [null, null, { titanium: 4 }] },
  drill: { name: 'DRILL', desc: 'DIG FASTER, HARDER ROCK', cost: [150, 420, 1000], need: [null, { titanium: 3 }, { crystal: 2 }] },
  // (the one part you do not start with: `first` is what the first one costs)
  zapper: { name: 'ZAPPER', desc: 'ASTRONAUT GUN: RANGE, RATE, POWER', first: 90, cost: [130, 360, 800], need: [null, { copper: 5 }, { crystal: 2 }] },
  suit: { name: 'SUIT', desc: 'OXYGEN, BACKPACK, HEAT + COLD, A BRIGHTER LAMP', cost: [140, 380, 850], need: [null, null, { crystal: 1 }] },
  jetpack: { name: 'JETPACK', desc: 'LONGER JETPACK BURSTS', cost: [160, 420, 950], need: [null, { copper: 6 }, { titanium: 4 }] },
};
export const PART_IDS = Object.keys(PARTS) as PartId[];
/** The parts that belong to the astronaut's spacesuit rather than to the ship itself. */
export const SUIT_PARTS: PartId[] = ['drill', 'zapper', 'suit', 'jetpack'];
export const SHIP_PARTS: PartId[] = PART_IDS.filter((p) => !SUIT_PARTS.includes(p));

// ---------------------------------------------------------------- ship weapons and shield augments
/** What a weapon's damage is made of. A plain shield stops kinetic shots; an augment makes it stop another kind. */
export type DmgType = 'kinetic' | 'laser' | 'fire' | 'emp' | 'ion' | 'blast';
export type WeaponId = 'launcher' | 'cannon' | 'scatter' | 'flame' | 'missile' | 'mine' | 'laser' | 'ion' | 'homing' | 'scrap' | 'cluster' | 'emp' | 'torpedo' | 'rail' | 'arc' | 'lance' | 'swarm';
/**
 * kind = how it flies. tier = how far from home it is first sold (0 = everywhere; ALIEN = nowhere: it has to be found). cd = seconds between shots.
 * speed = pixels a second across the battle screen; life = seconds it flies.
 * heat = how much of the barrel's heat limit one shot uses (the cannon overheats after five).
 * ammo = it is not a weapon of its own but a missile for the MISSILE CANNON, sold `pack` at a time for `price`.
 */
export interface Weapon {
  name: string; desc: string; type: DmgType; kind: 'launcher' | 'shot' | 'spread' | 'missile' | 'homing' | 'scrap' | 'cluster' | 'mine' | 'torpedo' | 'rail' | 'arc';
  tier: number; price: number; dmg: number; cd: number; speed: number; life: number; color: string; heat?: number;
  ammo?: { pack: number; price: number };
}
/** The tier of things no station sells: old alien technology, found in the vaults of their abandoned cities. */
export const ALIEN = 9;
export const WEAPONS: Record<WeaponId, Weapon> = {
  // the ship's own gun: it fires whichever kind of missile is loaded, and takes its time charging between shots
  launcher: { name: 'MISSILE CANNON', desc: 'FIRES THE MISSILE THAT IS LOADED', type: 'blast', kind: 'launcher', tier: 0, price: 0, dmg: 0, cd: 0, speed: 0, life: 0, color: '#ffcd75' },
  missile: { name: 'MISSILE', desc: 'A ROCKET WITH A BIG BANG', type: 'blast', kind: 'missile', tier: 0, price: 0, dmg: 4, cd: 2.4, speed: 70, life: 2.8, color: '#ffcd75', ammo: { pack: 5, price: 200 } },
  homing: { name: 'HOMING MISSILE', desc: 'HOLD YOUR AIM 3 SECONDS TO LOCK. THEN IT CHASES', type: 'blast', kind: 'homing', tier: 0, price: 0, dmg: 4, cd: 3.2, speed: 72, life: 5, color: '#ffcd75', ammo: { pack: 1, price: 200 } },
  scrap: { name: 'SCRAP BOMB', desc: 'BURSTS INTO A CLOUD OF SCRAP ROUND YOU THAT STOPS MISSILES - YOURS TOO', type: 'kinetic', kind: 'scrap', tier: 0, price: 0, dmg: 0, cd: 3, speed: 60, life: 0.22, color: '#94b0c2', ammo: { pack: 1, price: 150 } },
  cluster: { name: 'CLUSTER BOMB', desc: 'BURSTS INTO SIX SMALLER BOMBS', type: 'blast', kind: 'cluster', tier: 1, price: 0, dmg: 1.5, cd: 4, speed: 65, life: 0.9, color: '#ef7d57', ammo: { pack: 1, price: 260 } },
  torpedo: { name: 'TORPEDO', desc: 'SLOW AND HUGE. GOES THROUGH SHIELDS', type: 'blast', kind: 'torpedo', tier: 2, price: 0, dmg: 8, cd: 6, speed: 48, life: 5, color: '#f4f4f4', ammo: { pack: 1, price: 400 } },
  // guns: bought once, they never run out
  cannon: { name: 'CANNON', desc: 'WEAK. OVERHEATS AFTER FIVE SHOTS', type: 'kinetic', kind: 'shot', tier: 0, price: 160, dmg: 1, cd: 0.28, speed: 160, life: 1.1, color: '#a7f070', heat: 0.2 },
  scatter: { name: 'SCATTER GUN', desc: 'FIVE PELLETS IN A FAN. SHORT RANGE', type: 'kinetic', kind: 'spread', tier: 0, price: 220, dmg: 0.8, cd: 1.1, speed: 120, life: 0.6, color: '#f4f4f4' },
  flame: { name: 'FIRE CANNON', desc: 'SETS SHIPS ON FIRE FOR A WHILE', type: 'fire', kind: 'shot', tier: 0, price: 260, dmg: 0.5, cd: 0.9, speed: 75, life: 1.6, color: '#ef7d57' },
  mine: { name: 'MINES', desc: 'DROPPED BEHIND YOU. WAITS FOR A SHIP', type: 'blast', kind: 'mine', tier: 0, price: 240, dmg: 5, cd: 3, speed: 0, life: 20, color: '#b13e53' },
  laser: { name: 'LASER CANNON', desc: 'FAST BEAM, GREAT HULL DAMAGE. CUTS ROCKS FOR ORE TOO, FOR FREE', type: 'laser', kind: 'shot', tier: 1, price: 520, dmg: 3, cd: 0.9, speed: 220, life: 0.9, color: '#ff77a8' },
  ion: { name: 'ION BLASTER', desc: 'SLOWS ENGINES AND DRAINS SHIELDS', type: 'ion', kind: 'shot', tier: 1, price: 480, dmg: 1, cd: 0.7, speed: 110, life: 1.4, color: '#73eff7' },
  emp: { name: 'EMP CANNON', desc: 'KNOCKS OUT WEAPONS, SHIELD, RADAR', type: 'emp', kind: 'shot', tier: 2, price: 800, dmg: 0, cd: 2.5, speed: 85, life: 1.8, color: '#41a6f6' },
  rail: { name: 'RAILGUN', desc: 'HITS AT ONCE, A LONG WAY OFF', type: 'kinetic', kind: 'rail', tier: 2, price: 1100, dmg: 5, cd: 3, speed: 0, life: 0.15, color: '#a7f070' },
  // old alien weapons
  lance: { name: 'ELDER LANCE', desc: 'ALIEN. A BEAM OF OLD LIGHT THAT HITS AT ONCE, AND HARD', type: 'laser', kind: 'rail', tier: ALIEN, price: 1800, dmg: 6, cd: 2.4, speed: 0, life: 0.18, color: '#ffcd75' },
  swarm: { name: 'SPARK SWARM', desc: 'ALIEN. FIVE SPARKS IN A FAN THAT DRAIN SHIELDS AND SLOW ENGINES', type: 'ion', kind: 'spread', tier: ALIEN, price: 1500, dmg: 1, cd: 1, speed: 135, life: 0.8, color: '#ff77a8' },
  arc: { name: 'ARC CASTER', desc: 'LIGHTNING THAT JUMPS BETWEEN SHIPS', type: 'ion', kind: 'arc', tier: 3, price: 1400, dmg: 2, cd: 1.6, speed: 0, life: 0.15, color: '#73eff7' },
};
export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];
/** The kinds of missile the MISSILE CANNON can be loaded with, and the guns that can be bought as weapons of their own. */
export const AMMO_IDS = WEAPON_IDS.filter((id) => !!WEAPONS[id].ammo);
export const GUN_IDS = WEAPON_IDS.filter((id) => !WEAPONS[id].ammo && id !== 'launcher');
/** The most weapons a ship can own (armed in its bays, or stowed), and the most of one kind of missile it can carry. */
export const MAX_WEAPONS = 6, MAX_AMMO = 30;
export type AugId = 'plate' | 'sink' | 'mirror' | 'ground' | 'ward';
/** Shield augments: with one fitted, a raised shield stops that kind of damage outright instead of only halving it. */
export const AUGMENTS: Record<AugId, { name: string; desc: string; stops: DmgType[]; tier: number; price: number }> = {
  plate: { name: 'BLAST PLATING', desc: 'SHIELD STOPS MISSILES, MINES, BOMBS', stops: ['blast'], tier: 0, price: 350 },
  sink: { name: 'HEAT SINK', desc: 'SHIELD STOPS FIRE', stops: ['fire'], tier: 0, price: 300 },
  mirror: { name: 'LASER MIRROR', desc: 'SHIELD STOPS LASERS', stops: ['laser'], tier: 1, price: 400 },
  ground: { name: 'EMP GROUNDING', desc: 'SHIELD STOPS EMP AND ION', stops: ['emp', 'ion'], tier: 1, price: 450 },
  ward: { name: 'ELDER WARD', desc: 'ALIEN. SHIELD STOPS LASERS, FIRE, EMP AND ION', stops: ['laser', 'fire', 'emp', 'ion'], tier: ALIEN, price: 1400 },
};
export const AUG_IDS = Object.keys(AUGMENTS) as AugId[];

/**
 * Maneuver devices. The ship has one slot for a device that does something sudden in a fight, set off by tapping
 * thrust twice (or its button). cd = seconds to recharge; short = the name on its gauge and its button.
 */
export type GadgetId = 'burner' | 'blink' | 'pulse' | 'decoy' | 'repel' | 'cloak' | 'phase';
export interface Gadget { name: string; short: string; desc: string; tier: number; price: number; cd: number }
export const GADGETS: Record<GadgetId, Gadget> = {
  burner: { name: 'AFTERBURNER', short: 'BOOST', desc: 'A HARD KICK ALONG YOUR NOSE. WORKS OUT IN SPACE TOO', tier: 0, price: 180, cd: 4 },
  blink: { name: 'BLINK DRIVE', short: 'BLINK', desc: 'JUMPS THE SHIP A SHORT WAY AHEAD, IN AN INSTANT', tier: 0, price: 320, cd: 6 },
  pulse: { name: 'EMP PULSER', short: 'PULSE', desc: 'A BURST ROUND THE SHIP: KNOCKS OUT AN ENEMY CLOSE BY AND KILLS MISSILES', tier: 0, price: 360, cd: 9 },
  decoy: { name: 'DECOY', short: 'DECOY', desc: 'LEAVES A FALSE SHIP BEHIND FOR THE ENEMY TO AIM AT', tier: 1, price: 420, cd: 10 },
  repel: { name: 'REPULSOR', short: 'REPEL', desc: 'THROWS SHIPS, SHOTS AND SCRAP AWAY FROM YOU', tier: 1, price: 480, cd: 7 },
  cloak: { name: 'CLOAK DEVICE', short: 'CLOAK', desc: 'UNSEEN FOR A FEW SECONDS: THE ENEMY CANNOT AIM AT YOU. FIRING ENDS IT', tier: 2, price: 700, cd: 11 },
  // (an old alien device)
  phase: { name: 'PHASE SHIFTER', short: 'PHASE', desc: 'ALIEN. FOR TWO SECONDS EVERY SHOT GOES STRAIGHT THROUGH YOU', tier: ALIEN, price: 1600, cd: 12 },
};
/** The old alien technology that can turn up in a vault. */
export const ALIEN_TECH: ({ kind: 'weapon'; id: WeaponId } | { kind: 'gadget'; id: GadgetId } | { kind: 'augment'; id: AugId })[] = [
  { kind: 'weapon', id: 'lance' }, { kind: 'gadget', id: 'phase' }, { kind: 'augment', id: 'ward' }, { kind: 'weapon', id: 'swarm' },
];
export const GADGET_IDS = Object.keys(GADGETS) as GadgetId[];

export type StructId = 'habitat' | 'solar' | 'o2gen' | 'extractor' | 'greenhouse' | 'rig' | 'depot';
/** power > 0 generates, power < 0 consumes. skill = the crew skill that boosts this building. */
export const STRUCTS: Record<StructId, { name: string; desc: string; cost: Bag; power: number; skill?: Skill }> = {
  habitat: { name: 'HABITAT', desc: 'BEDS FOR 3. STORES AIR. REFILLS SUIT.', cost: { iron: 8 }, power: 0 },
  solar: { name: 'SOLAR ARRAY', desc: 'MAKES POWER FROM STARLIGHT', cost: { iron: 3, copper: 4 }, power: 4 },
  o2gen: { name: 'O2 GENERATOR', desc: 'MAKES BREATHABLE AIR', cost: { iron: 5, copper: 3 }, power: -2, skill: 'engineer' },
  extractor: { name: 'WATER EXTRACTOR', desc: 'PULLS WATER FROM THE GROUND', cost: { iron: 6, copper: 2 }, power: -2, skill: 'engineer' },
  greenhouse: { name: 'GREENHOUSE', desc: 'TURNS WATER INTO FOOD', cost: { iron: 4, water: 3 }, power: -1, skill: 'botany' },
  rig: { name: 'MINING RIG', desc: 'DIGS UP ORE BY ITSELF', cost: { iron: 10, copper: 4, titanium: 2 }, power: -3, skill: 'miner' },
  depot: { name: 'DEPOT', desc: 'MORE COLONY STORAGE', cost: { iron: 6 }, power: 0 },
};
export const STRUCT_IDS = Object.keys(STRUCTS) as StructId[];

export const SPECIES = ['HUMAN', 'BOTLING', 'GLOOP', 'MOTHKIN'];
const CREW_NAMES = ['PIP', 'NOVA', 'BEAN', 'ZIGGY', 'MOCHI', 'TAU', 'ROO', 'KIKI', 'DIZZY', 'FERN', 'ODO', 'LUNA', 'SPROUT', 'GIZMO', 'DOT', 'MIRO', 'YUZU', 'PEBBLE', 'WREN', 'COMET', 'NIB', 'TOFU', 'ORBIT', 'JUNO', 'FIZZ', 'KOA', 'PLUM', 'RIVET', 'MOSS', 'ECHO'];
export function crewName(r: RNG): string {
  return r.pick(CREW_NAMES);
}

const SYL = ['ZO', 'KA', 'MI', 'LU', 'RA', 'NE', 'VO', 'TI', 'BE', 'SA', 'QUI', 'XA', 'PO', 'DU', 'FE', 'GLO', 'NU', 'ORI', 'ZE', 'TA', 'KI', 'MO', 'YU', 'WA', 'BLI', 'PIP', 'NOO', 'BOP', 'THA', 'EL', 'UM', 'IX'];
export function placeName(r: RNG): string {
  let s = '';
  const n = r.int(2, 3);
  for (let i = 0; i < n; i++) s += r.pick(SYL);
  return s;
}

/** Tutorial-ish objective chain that walks the player round the core loop. */
export const OBJECTIVES: string[] = [
  'FLY TO THE ASTEROID BELT AND BLOW UP ROCKS FOR ORE',
  'DOCK AT THE STATION AND SELL SOMETHING',
  'LAND ON A PLANET',
  'DIG DOWN AND FILL YOUR BACKPACK',
  'BUILD A HABITAT ON A PLANET',
  'BUILD A SOLAR ARRAY AND AN O2 GENERATOR',
  'HIRE A CREW MEMBER AT A STATION CANTINA',
  'WIN A SHIP BATTLE',
  'JUMP TO ANOTHER STAR SYSTEM',
  'EXPLORE! FIND RELICS, UPGRADE, EXPAND',
];

// ---- explorer's gear: things carried down to a planet and used up there. Some stations sell some of it.
export type GearId = 'ultralight' | 'sonic' | 'air';
export const GEAR_IDS: GearId[] = ['ultralight', 'sonic', 'air'];
export const MAX_GEAR = 9;
export const GEAR: Record<GearId, { name: string; desc: string; price: number }> = {
  ultralight: { name: 'ULTRALIGHT', desc: 'A FLARE FOR THE DARK UNDERGROUND: LIGHTS UP MOST OF THE SCREEN FOR A FEW SECONDS', price: 55 },
  sonic: { name: 'SONIC SENSOR', desc: 'PLANT IT ON THE SURFACE: IT SOUNDS THE GROUND A HUNDRED SQUARES DOWN AND SHOWS WHAT IS THERE. WORKS ONCE', price: 240 },
  air: { name: 'AIR CANISTER', desc: 'FILLS THE SUIT WITH AIR, ONCE', price: 40 },
};

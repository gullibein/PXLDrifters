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
export const SKILL_SHORT: Record<Skill, string> = { pilot: 'PIL', engineer: 'ENG', gunner: 'GUN', science: 'SCI', miner: 'MIN', botany: 'BOT' };

export type PartId = 'engine' | 'tank' | 'gyro' | 'shield' | 'weapon' | 'reactor' | 'hull' | 'cargo' | 'drill' | 'zapper' | 'suit' | 'jetpack';
export const MAX_PART = 4;
/** cost[i] / need[i] = price of upgrading from level i+1 to level i+2 */
export const PARTS: Record<PartId, { name: string; desc: string; cost: number[]; need: (Bag | null)[]; first?: number }> = {
  engine: { name: 'ENGINE', desc: 'THRUST, SPEED, JUMP RANGE', cost: [250, 600, 1400], need: [null, { titanium: 4 }, { crystal: 3 }] },
  tank: { name: 'FUEL TANK', desc: 'MORE FUEL: FLY AND JUMP FURTHER', cost: [150, 380, 850], need: [null, { iron: 8 }, { titanium: 5 }] },
  gyro: { name: 'GYRO', desc: 'TURNING', cost: [120, 300, 700], need: [null, null, { titanium: 4 }] },
  shield: { name: 'SHIELDS', desc: 'SHIELD LAYERS IN COMBAT', cost: [300, 700, 1500], need: [null, { crystal: 2 }, { crystal: 5 }] },
  weapon: { name: 'WEAPONS', desc: 'MORE AND BIGGER GUNS', cost: [280, 650, 1500], need: [null, { titanium: 3 }, { uranium: 3 }] },
  reactor: { name: 'REACTOR', desc: 'POWER FOR SHIP SYSTEMS', cost: [260, 620, 1300], need: [null, { uranium: 2 }, { uranium: 5 }] },
  hull: { name: 'HULL', desc: 'HULL STRENGTH', cost: [200, 450, 1000], need: [null, { titanium: 5 }, { titanium: 10 }] },
  cargo: { name: 'CARGO BAY', desc: 'SHIP CARGO SPACE', cost: [180, 400, 900], need: [null, null, { titanium: 4 }] },
  drill: { name: 'DRILL', desc: 'DIG FASTER, HARDER ROCK', cost: [150, 420, 1000], need: [null, { titanium: 3 }, { crystal: 2 }] },
  // (the one part you do not start with: `first` is what the first one costs)
  zapper: { name: 'ZAPPER', desc: 'ASTRONAUT GUN: RANGE, RATE, POWER', first: 90, cost: [130, 360, 800], need: [null, { copper: 5 }, { crystal: 2 }] },
  suit: { name: 'SUIT', desc: 'OXYGEN, BACKPACK, HEAT + COLD', cost: [140, 380, 850], need: [null, null, { crystal: 1 }] },
  jetpack: { name: 'JETPACK', desc: 'LONGER JETPACK BURSTS', cost: [160, 420, 950], need: [null, { copper: 6 }, { titanium: 4 }] },
};
export const PART_IDS = Object.keys(PARTS) as PartId[];

export interface WeaponDef { name: string; power: number; dmg: number; shots: number; cd: number; pierce: boolean; color: string }
const PEA: WeaponDef = { name: 'PEA LASER', power: 1, dmg: 1, shots: 1, cd: 5, pierce: false, color: '#a7f070' };
const TWIN: WeaponDef = { name: 'TWIN LASER', power: 2, dmg: 1, shots: 2, cd: 8, pierce: false, color: '#73eff7' };
const TORP: WeaponDef = { name: 'TORPEDO', power: 2, dmg: 2, shots: 1, cd: 12, pierce: true, color: '#ef7d57' };
export function weaponsFor(level: number): WeaponDef[] {
  return [[PEA], [PEA, PEA], [TWIN, PEA], [TWIN, PEA, TORP]][Math.max(1, Math.min(4, level)) - 1];
}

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
  'FLY TO THE ASTEROID BELT AND SHOOT ROCKS FOR ORE',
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

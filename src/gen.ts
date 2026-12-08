// Procedural universe: galaxy -> star systems -> planets -> side-view terrain.
// Everything here is a pure function of a seed (the "world definition"). Player changes
// are stored separately in the save file and layered on top at runtime.
import { RNG, hashStr, noise2, fbm, hash2 } from './core/rng';
import { ResId, placeName, crewName, Skill, SKILLS } from './data';
import { ALIENS, AlienKind, AlienZone } from './aliens';

// ---------------------------------------------------------------- galaxy
export interface SystemDef { id: number; name: string; x: number; y: number; seed: number; danger: number; star: number; hasStation: boolean }
export const STAR_TYPES = [
  { name: 'RED DWARF', color: '#ef7d57', heat: 0.6, r: 56 },
  { name: 'YELLOW STAR', color: '#ffcd75', heat: 1.0, r: 72 },
  { name: 'BLUE GIANT', color: '#73eff7', heat: 1.5, r: 92 },
  { name: 'WHITE DWARF', color: '#f4f4f4', heat: 0.8, r: 44 },
];
export const BASE_JUMP = 46;
export const JUMP_PER_ENGINE = 14;

export function genGalaxy(seed: string, count = 40): SystemDef[] {
  const r = new RNG('galaxy:' + seed);
  const out: SystemDef[] = [];
  for (let i = 0; i < count; i++) {
    let x = 0, y = 0;
    for (let tries = 0; tries < 40; tries++) {
      const t = i / count;
      const ang = t * Math.PI * 3.4 + (i % 2) * Math.PI + r.range(-0.5, 0.5);
      const dist = i === 0 ? 0 : 14 + t * 150 + r.range(-12, 12);
      x = Math.cos(ang) * dist;
      y = Math.sin(ang) * dist * 0.8;
      if (out.every((o) => Math.hypot(o.x - x, o.y - y) > 16)) break;
    }
    const d = Math.hypot(x, y);
    out.push({
      id: i,
      name: placeName(r),
      x, y,
      seed: hashStr(seed + ':sys:' + i),
      danger: i === 0 ? 0 : Math.min(3, Math.floor(d / 48 + r.range(0, 0.8))),
      star: i === 0 ? 1 : r.weighted([[0, 4], [1, 4], [2, 1.5], [3, 1.5]]),
      hasStation: i === 0 || r.chance(0.6),
    });
  }
  // Guarantee every system is reachable from home with a starter engine.
  const reach = new Set<number>([0]);
  let grew = true;
  while (reach.size < out.length) {
    grew = false;
    for (const s of out)
      if (!reach.has(s.id) && out.some((o) => reach.has(o.id) && Math.hypot(o.x - s.x, o.y - s.y) <= BASE_JUMP + JUMP_PER_ENGINE)) {
        reach.add(s.id);
        grew = true;
      }
    if (!grew) {
      // pull the closest stranded system toward the connected cluster
      let best: SystemDef | null = null, bestO: SystemDef | null = null, bd = 1e9;
      for (const s of out) {
        if (reach.has(s.id)) continue;
        for (const o of out) {
          if (!reach.has(o.id)) continue;
          const dd = Math.hypot(o.x - s.x, o.y - s.y);
          if (dd < bd) { bd = dd; best = s; bestO = o; }
        }
      }
      if (!best || !bestO) break;
      const k = ((BASE_JUMP + JUMP_PER_ENGINE) * 0.9) / bd;
      best.x = bestO.x + (best.x - bestO.x) * k;
      best.y = bestO.y + (best.y - bestO.y) * k;
    }
  }
  return out;
}

// ---------------------------------------------------------------- planets
export type PlanetType = 'garden' | 'desert' | 'ice' | 'lava' | 'toxic' | 'barren' | 'gas';
export type Atmo = 'breathable' | 'thin' | 'toxic' | 'none';
export interface Lifeform {
  name: string; kind: AlienKind; look: number; temper: 'peaceful' | 'territorial' | 'hostile';
  zone: AlienZone; c1: string; c2: string; hp: number; dmg: number;
}
export interface PlanetDef {
  id: string; name: string; seed: number; type: PlanetType;
  world: number; // the planet's own seed (seed becomes site-specific after landing)
  orbitR: number; phase: number; speed: number; radius: number;
  landable: boolean; gravity: number; atmo: Atmo; temp: string;
  weather: string; storm: number; // storm severity 0..1
  flora: number; // 0 none .. 3 abundant
  water: number; // 0..1 how easy water is to extract
  light: number; // solar power multiplier
  rich: Partial<Record<ResId, number>>;
  ruins: boolean; fauna: Lifeform[];
  worms: number; // giant worms in the ground (0 on most worlds)
  tempC: number; // typical surface air temperature, in Celsius
  volcanic: number; // 0 = geologically quiet .. 1 = very active
  site?: Site; // set once a landing site has been chosen
}

const TYPE_RULES: Record<Exclude<PlanetType, 'gas'>, {
  atmo: [Atmo, number][]; temp: string; weather: [string, number][]; flora: [number, number]; water: [number, number];
  rich: Partial<Record<ResId, number>>; ruins: number; life: number;
}> = {
  garden: { atmo: [['breathable', 8], ['thin', 2]], temp: 'TEMPERATE', weather: [['CALM', 3], ['RAIN', 4], ['THUNDER', 2]], flora: [2, 3], water: [0.6, 1], rich: { iron: 0.9, copper: 0.8, bio: 0.9, oil: 0.5, titanium: 0.3 }, ruins: 0.35, life: 0.95 },
  desert: { atmo: [['thin', 6], ['breathable', 2], ['none', 2]], temp: 'HOT', weather: [['CALM', 3], ['SANDSTORM', 5]], flora: [0, 1], water: [0.08, 0.25], rich: { copper: 1.1, oil: 1.0, iron: 0.6, titanium: 0.6, uranium: 0.3 }, ruins: 0.5, life: 0.5 },
  ice: { atmo: [['thin', 5], ['none', 4], ['breathable', 1]], temp: 'FROZEN', weather: [['CALM', 3], ['BLIZZARD', 5]], flora: [0, 1], water: [0.9, 1], rich: { water: 1.3, crystal: 0.8, gas: 0.8, iron: 0.5, titanium: 0.4 }, ruins: 0.3, life: 0.4 },
  lava: { atmo: [['toxic', 6], ['none', 4]], temp: 'SCORCHING', weather: [['ASHFALL', 3], ['FIRE RAIN', 2], ['CALM', 2]], flora: [0, 0], water: [0.02, 0.1], rich: { titanium: 1.1, uranium: 1.0, iron: 0.8, crystal: 0.6, copper: 0.4 }, ruins: 0.25, life: 0.25 },
  toxic: { atmo: [['toxic', 10]], temp: 'HUMID', weather: [['ACID RAIN', 4], ['POISON RAIN', 2], ['CALM', 2]], flora: [2, 3], water: [0.3, 0.6], rich: { bio: 1.3, gas: 1.1, uranium: 0.7, copper: 0.5, oil: 0.6 }, ruins: 0.3, life: 0.9 },
  barren: { atmo: [['none', 9], ['thin', 1]], temp: 'COLD', weather: [['CALM', 6], ['METEORS', 3]], flora: [0, 0], water: [0.05, 0.3], rich: { iron: 1.0, titanium: 0.8, copper: 0.5, crystal: 0.4, uranium: 0.4 }, ruins: 0.6, life: 0.1 },
};
/** coldest and hottest typical surface temperature (Celsius) for each kind of world, by how close it orbits */
const TEMP_RANGE: Record<Exclude<PlanetType, 'gas'>, [number, number]> = {
  garden: [8, 24], desert: [36, 62], ice: [-95, -45], lava: [110, 190], toxic: [30, 52], barren: [-85, 25],
};
const VOLCANIC_CHANCE: Record<Exclude<PlanetType, 'gas'>, number> = { garden: 0.15, desert: 0.25, ice: 0.15, lava: 1, toxic: 0.3, barren: 0.2 };
export const LIFE_COLORS: [string, string][] = [['#a7f070', '#38b764'], ['#ff77a8', '#b13e53'], ['#73eff7', '#3b5dc9'], ['#ffcd75', '#ef7d57'], ['#f4f4f4', '#94b0c2'], ['#c28b5a', '#8b5a3c'], ['#b13e53', '#5d275d']];
const FIRE_COLORS: [string, string][] = [['#b13e53', '#ef7d57'], ['#ef7d57', '#ffcd75'], ['#5d275d', '#ef7d57']];
// how likely each kind is to be gentle, wary or aggressive
const TEMPERS: Record<AlienKind, [Lifeform['temper'], number][]> = {
  hopper: [['peaceful', 5], ['territorial', 2]],
  grazer: [['peaceful', 1]],
  herd: [['peaceful', 1]],
  flyer: [['peaceful', 4], ['hostile', 2]],
  spitter: [['territorial', 3], ['hostile', 3]],
  burrower: [['peaceful', 3], ['territorial', 3]],
  oreeater: [['peaceful', 4], ['territorial', 1]],
  climber: [['territorial', 3], ['hostile', 3]],
  dropper: [['territorial', 3], ['hostile', 2]],
  drake: [['territorial', 3], ['hostile', 2]],
  swimmer: [['peaceful', 4], ['territorial', 2]],
  lavaling: [['territorial', 2], ['hostile', 3]],
};
const BASE_HP: Record<AlienKind, number> = { hopper: 1, grazer: 2, herd: 2, flyer: 1, spitter: 2, burrower: 2, oreeater: 3, climber: 2, dropper: 2, drake: 3, swimmer: 1, lavaling: 2 };

/**
 * Which aliens live on a world. Each species has a body plan that decides how it behaves.
 * The rules keep it believable: flyers need air to fly in, grazers and herds need plants to
 * eat, fire-breathers live where it is hot, swimmers need a sea, lavalings need lava, and
 * nothing that flies lives underground.
 */
function genLife(r: RNG, type: PlanetType, atmo: Atmo, chance: number, flora: number, volcanic: number): Lifeform[] {
  const out: Lifeform[] = [];
  const hot = type === 'lava' || type === 'desert' || volcanic > 0;
  const harsh = (type === 'toxic' || type === 'lava' ? 1 : 0) + (type === 'garden' ? -1 : 0);
  const add = (kind: AlienKind, zone: AlienZone) => {
    const temper = r.weighted(TEMPERS[kind].map(([t, w]) => [t, t === 'peaceful' ? Math.max(0.5, w - harsh * 1.5) : w + harsh] as const));
    const [c1, c2] = r.pick(kind === 'lavaling' ? FIRE_COLORS : LIFE_COLORS);
    out.push({
      name: placeName(r).slice(0, 4) + ' ' + r.pick(ALIENS[kind].names),
      kind, look: r.int(0, ALIENS[kind].looks.length - 1), temper, zone, c1, c2,
      hp: BASE_HP[kind] + (temper === 'hostile' ? 1 : 0),
      dmg: temper === 'peaceful' ? 0 : r.int(6, 14),
    });
  };
  const pickSome = (opts: [AlienKind, number][], n: number, zone: AlienZone) => {
    for (let i = 0; i < n && opts.length; i++) {
      const kind = r.weighted(opts);
      opts.splice(opts.findIndex((o) => o[0] === kind), 1); // no two species of the same kind in one zone
      add(kind, zone);
    }
  };
  if (r.chance(atmo === 'none' ? chance * 0.3 : chance)) {
    const opts: [AlienKind, number][] = [['hopper', 3], ['burrower', 1.5]];
    if (flora > 0) opts.push(['grazer', 3], ['herd', 2], ['spitter', type === 'toxic' ? 3 : 1.5]);
    if (atmo !== 'none') opts.push(['flyer', 2.5]);
    if (hot) opts.push(['drake', 2]);
    pickSome(opts, r.int(1, flora > 1 ? 3 : 2), 'surface');
  }
  if (r.chance(chance * 0.7 + 0.2)) {
    const opts: [AlienKind, number][] = [['climber', 4], ['burrower', 2], ['dropper', 3], ['oreeater', 2]];
    if (hot) opts.push(['drake', 2.5]);
    pickSome(opts, r.int(1, 3), 'cave');
  }
  // the seas of garden and toxic worlds, and the lava of volcanic ones, have their own residents
  if ((type === 'garden' || type === 'toxic') && r.chance(0.75)) add('swimmer', 'sea');
  if ((type === 'lava' || volcanic > 0) && r.chance(0.75)) add('lavaling', 'lava');
  return out;
}

/** How likely each kind of harsh world is to have giant worms in its ground. */
const WORM_CHANCE: Partial<Record<PlanetType, number>> = { desert: 0.4, barren: 0.3, ice: 0.25, lava: 0.25 };

export function genPlanet(sysSeed: number, sysId: number, index: number, orbitR: number, heatHere: number, forced?: PlanetType): PlanetDef {
  const seed = hashStr(sysSeed + ':planet:' + index);
  const r = new RNG(seed);
  // Type comes from how much starlight reaches this orbit, so systems read hot -> cold.
  let type: PlanetType;
  if (forced) type = forced;
  else if (heatHere > 0.72) type = r.weighted([['lava', 5], ['desert', 4], ['barren', 2]]);
  else if (heatHere > 0.36) type = r.weighted([['garden', 4], ['desert', 3], ['toxic', 3], ['barren', 1], ['gas', 1]]);
  else type = r.weighted([['ice', 5], ['barren', 3], ['gas', 4]]);
  const base = {
    id: sysId + ':' + index, name: placeName(r), seed, world: seed, type, orbitR,
    phase: r.range(0, Math.PI * 2), speed: 0.0012 * (700 / orbitR),
  };
  if (type === 'gas')
    return { ...base, radius: r.int(48, 62), landable: false, gravity: 2.5, tempC: -140, volcanic: 0, atmo: 'toxic', temp: 'COLD', weather: 'SUPERSTORMS', storm: 1, flora: 0, water: 0, light: 0, rich: { gas: 2 }, ruins: false, fauna: [], worms: 0 };
  const rule = TYPE_RULES[type];
  const radius = r.int(20, 34);
  const atmo = r.weighted(rule.atmo);
  const weather = r.weighted(rule.weather);
  const rich: Partial<Record<ResId, number>> = {};
  for (const k in rule.rich) rich[k as ResId] = Math.max(0, rule.rich[k as ResId]! * r.range(0.6, 1.3));
  const planet: PlanetDef = {
    ...base, radius, landable: true,
    gravity: Math.round((0.55 + ((radius - 20) / 14) * 0.9) * 100) / 100, // bigger world = heavier
    atmo, temp: rule.temp, weather,
    storm: weather === 'CALM' ? 0 : r.range(0.4, 1),
    flora: atmo === 'none' ? 0 : r.int(rule.flora[0], rule.flora[1]),
    water: r.range(rule.water[0], rule.water[1]),
    light: Math.max(0.35, Math.min(1.5, 0.4 + heatHere)) * (weather === 'CALM' ? 1 : 0.9),
    rich, ruins: r.chance(rule.ruins),
    // derived from the seed without drawing from `r`, so older worlds keep everything else unchanged
    tempC: Math.round(TEMP_RANGE[type][0] + (TEMP_RANGE[type][1] - TEMP_RANGE[type][0]) * Math.max(0, Math.min(1, heatHere / 1.2))),
    volcanic: type === 'lava' ? 0.6 + 0.4 * hash2(seed, 91, 17) : hash2(seed, 91, 17) < VOLCANIC_CHANCE[type] ? 0.35 + 0.5 * hash2(seed, 92, 17) : 0,
    fauna: [], // filled in below, once flora and volcanism are known
    // giant worms live in the ground of some harsh worlds (never in the home system)
    worms: sysId !== 0 && hash2(seed, 93, 17) < (WORM_CHANCE[type] ?? 0) ? (hash2(seed, 94, 17) < 0.3 ? 2 : 1) : 0,
  };
  planet.fauna = genLife(r, type, atmo, rule.life, planet.flora, planet.volcanic);
  return planet;
}

// ---------------------------------------------------------------- star systems
export interface AsteroidDef { i: number; ang: number; r: number; size: number; ore: ResId; rot: number }
export interface StationDef { name: string; seed: number; orbitR: number; phase: number; speed: number }
export interface WreckDef { i: number; x: number; y: number; seed: number }
export interface PirateDef { i: number; x: number; y: number; level: number }
export interface SystemFull {
  def: SystemDef; star: (typeof STAR_TYPES)[number]; planets: PlanetDef[]; asteroids: AsteroidDef[];
  beltR: number; station: StationDef | null; wrecks: WreckDef[]; pirates: PirateDef[]; radius: number;
}

export function genSystem(def: SystemDef): SystemFull {
  const r = new RNG(def.seed);
  const star = STAR_TYPES[def.star];
  const home = def.id === 0;
  const forced: (PlanetType | undefined)[] = home ? ['desert', 'garden', 'barren', 'ice', 'gas'] : [];
  const n = home ? 5 : r.int(3, 6);
  const planets: PlanetDef[] = [];
  // Orbits are far apart on purpose: space should feel big when you fly it by hand.
  let orbit = star.r + 420;
  let beltR = 0;
  const beltAfter = home ? 1 : r.int(0, n - 2);
  for (let i = 0; i < n; i++) {
    orbit += r.range(430, 680);
    const heat = star.heat * (1 - (i / Math.max(1, n - 1)) * 0.95) + (home ? 0 : r.range(-0.12, 0.12));
    planets.push(genPlanet(def.seed, def.id, i, orbit, heat, forced[i]));
    if (i === beltAfter) {
      orbit += 520;
      beltR = orbit;
      orbit += 220;
    }
  }
  // The belt is a ring of rock clusters, so there are fields to work rather than lone pebbles.
  const asteroids: AsteroidDef[] = [];
  const rare = def.danger; // richer belts further out
  const clusters = 15;
  for (let c = 0; c < clusters; c++) {
    const ca = (c / clusters) * Math.PI * 2 + r.range(-0.12, 0.12), cr = beltR + r.range(-110, 110);
    const count = r.int(4, 8);
    for (let k = 0; k < count; k++)
      asteroids.push({
        i: asteroids.length, ang: ca + r.range(-90, 90) / cr, r: cr + r.range(-80, 80), size: r.weighted([[1, 5], [2, 3], [3, 1.5]]),
        ore: r.weighted([['iron', 10], ['copper', 6], ['water', 2], ['titanium', 1.2 + rare], ['crystal', 0.3 + rare * 0.5], ['uranium', rare * 0.6]]),
        rot: r.range(0, 6.28),
      });
  }
  let station: StationDef | null = null;
  if (def.hasStation) {
    const host = planets[Math.min(1, planets.length - 1)];
    station = { name: placeName(r) + ' STATION', seed: hashStr(def.seed + ':station'), orbitR: host.orbitR, phase: host.phase + 260 / host.orbitR, speed: host.speed };
  }
  const radius = orbit + 800;
  const wrecks: WreckDef[] = [];
  const nw = r.int(2, 4);
  for (let i = 0; i < nw; i++) {
    const a = r.range(0, Math.PI * 2), d = r.range(star.r + 600, radius - 400);
    wrecks.push({ i, x: Math.cos(a) * d, y: Math.sin(a) * d, seed: hashStr(def.seed + ':wreck:' + i) });
  }
  const pirates: PirateDef[] = [];
  const np = home ? 1 : def.danger + r.int(0, 2);
  for (let i = 0; i < np; i++) {
    const a = r.range(0, Math.PI * 2), d = home ? radius - 900 : r.range(star.r + 800, radius - 400);
    pirates.push({ i, x: Math.cos(a) * d, y: Math.sin(a) * d, level: home ? 0 : Math.max(0, def.danger + (r.chance(0.3) ? 1 : 0) - (r.chance(0.3) ? 1 : 0)) });
  }
  return { def, star, planets, asteroids, beltR, station, wrecks, pirates, radius };
}

export function planetPos(p: { orbitR: number; phase: number; speed: number }, time: number): { x: number; y: number } {
  const a = p.phase + p.speed * time;
  return { x: Math.cos(a) * p.orbitR, y: Math.sin(a) * p.orbitR };
}

/** Station economy: each station has its own taste in goods, seeded. */
export function stationPrices(seed: number, ids: ResId[], base: (id: ResId) => number): Record<string, number> {
  const r = new RNG(seed);
  const out: Record<string, number> = {};
  for (const id of ids) out[id] = Math.max(1, Math.round(base(id) * r.range(0.65, 1.45)));
  return out;
}

export interface Recruit { key: number; name: string; species: number; hue: number; skills: Record<Skill, number>; cost: number }
export function stationRecruits(seed: number): Recruit[] {
  const r = new RNG(seed + 7);
  const out: Recruit[] = [];
  for (let i = 0; i < 3; i++) {
    const skills = {} as Record<Skill, number>;
    let total = 0;
    const main = r.pick(SKILLS);
    for (const s of SKILLS) {
      skills[s] = s === main ? r.int(2, 4) : r.weighted([[0, 5], [1, 3], [2, 1]]);
      total += skills[s];
    }
    out.push({ key: i, name: crewName(r), species: r.int(0, 3), hue: r.int(0, 19), skills, cost: 60 + total * 35 });
  }
  return out;
}

// ---------------------------------------------------------------- planet surface map + landing sites
// Every landable planet has a world map (wrapping east-west). Where you set the lander down
// picks a "site": its region reshapes the side-view terrain, soil, ore mix, plants and water.
export const MW = 128, MH = 64;
export const REGION = { SEA: 0, SHORE: 1, PLAINS: 2, FOREST: 3, HILLS: 4, MOUNTAIN: 5, POLAR: 6, DUNES: 7, CRATER: 8, WETLAND: 9 } as const;
export interface PlanetMap { cells: Uint8Array; elev: Float32Array }
type Landable = Exclude<PlanetType, 'gas'>;
/** sea = level below which the liquid sea lies (0 = this world has none); polar = latitude where caps start */
const MAP_RULES: Record<Landable, { sea: number; polar: number; peak: string; names: Partial<Record<number, string>> }> = {
  garden: { sea: 0.47, polar: 0.86, peak: 'MOUNTAIN PEAK', names: { 0: 'OCEAN', 1: 'BEACH', 2: 'MEADOW', 3: 'FOREST', 4: 'HILLS', 5: 'MOUNTAINS', 6: 'POLAR ICE CAP', 9: 'MARSH' } },
  desert: { sea: 0, polar: 0.92, peak: 'MOUNTAIN PEAK', names: { 2: 'SALT FLATS', 4: 'MESAS', 5: 'MOUNTAINS', 6: 'FROST CAP', 7: 'DUNE SEA', 8: 'CANYON' } },
  ice: { sea: 0, polar: 0.74, peak: 'ICE PEAK', names: { 2: 'SNOWFIELD', 4: 'GLACIER', 5: 'ICE MOUNTAINS', 6: 'DEEP ICE CAP', 8: 'CREVASSE FIELD' } },
  lava: { sea: 0.38, polar: 2, peak: 'VOLCANO SUMMIT', names: { 0: 'LAVA SEA', 1: 'SCORCHED SHORE', 2: 'BASALT PLAINS', 4: 'CINDER HILLS', 5: 'VOLCANO', 7: 'ASH FIELDS' } },
  toxic: { sea: 0.42, polar: 2, peak: 'HIGH SPIRE', names: { 0: 'SLUDGE SEA', 1: 'SLIME SHORE', 2: 'SPORE FLATS', 3: 'FUNGAL JUNGLE', 4: 'HILLS', 5: 'SPIRES', 9: 'BOG' } },
  barren: { sea: 0, polar: 0.9, peak: 'MOUNTAIN PEAK', names: { 2: 'DUST PLAINS', 4: 'HIGHLANDS', 5: 'MOUNTAINS', 6: 'SHADOWED ICE', 8: 'CRATER FIELD' } },
};

function hash3(seed: number, x: number, y: number, z: number): number {
  let h = (seed ^ Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise3(seed: number, x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const s = (t: number) => t * t * (3 - 2 * t);
  const fx = s(x - xi), fy = s(y - yi), fz = s(z - zi);
  const L = (a: number, b: number, t: number) => a + (b - a) * t;
  const P = (dx: number, dy: number, dz: number) => hash3(seed, xi + dx, yi + dy, zi + dz);
  return L(L(L(P(0, 0, 0), P(1, 0, 0), fx), L(P(0, 1, 0), P(1, 1, 0), fx), fy), L(L(P(0, 0, 1), P(1, 0, 1), fx), L(P(0, 1, 1), P(1, 1, 1), fx), fy), fz);
}
/** Noise sampled on a cylinder so the map joins up seamlessly east-west. */
function mapNoise(seed: number, x: number, y: number, scale: number): number {
  const a = (x / MW) * Math.PI * 2, rr = MW / (Math.PI * 2 * scale);
  let v = 0, amp = 0.5, tot = 0, f = 1;
  for (let o = 0; o < 4; o++) {
    v += noise3(seed + o * 977, Math.cos(a) * rr * f + 50, (y / scale) * f, Math.sin(a) * rr * f + 50) * amp;
    tot += amp; amp *= 0.5; f *= 2;
  }
  return Math.max(0, Math.min(1, (v / tot - 0.5) * 2.1 + 0.5));
}

const mapCache = new Map<string, PlanetMap>();
export function genPlanetMap(p: PlanetDef): PlanetMap {
  const key = p.world + ':' + p.type;
  const hit = mapCache.get(key);
  if (hit) return hit;
  const rule = MAP_RULES[p.type as Landable];
  const seed = hashStr(p.world + ':map');
  const cells = new Uint8Array(MW * MH), elev = new Float32Array(MW * MH);
  for (let y = 0; y < MH; y++)
    for (let x = 0; x < MW; x++) {
      const e = mapNoise(seed, x, y, 15), m = mapNoise(seed + 5000, x, y, 10);
      const lat = Math.abs(y - (MH - 1) / 2) / (MH / 2) + (mapNoise(seed + 9000, x, y, 6) - 0.5) * 0.14;
      let r: number;
      if (e < rule.sea) r = lat > rule.polar ? REGION.POLAR : REGION.SEA;
      else if (lat > rule.polar) r = REGION.POLAR;
      else if (rule.sea && e < rule.sea + 0.04) r = REGION.SHORE;
      else if (e > 0.77) r = REGION.MOUNTAIN;
      else if (e > 0.66) r = REGION.HILLS;
      else if (p.type === 'garden') r = m > 0.72 && e < rule.sea + 0.1 ? REGION.WETLAND : m > 0.46 ? REGION.FOREST : REGION.PLAINS;
      else if (p.type === 'desert') r = m > 0.7 ? REGION.CRATER : m < 0.52 ? REGION.DUNES : REGION.PLAINS;
      else if (p.type === 'ice') r = m > 0.7 ? REGION.CRATER : REGION.PLAINS;
      else if (p.type === 'lava') r = m < 0.45 ? REGION.DUNES : REGION.PLAINS;
      else if (p.type === 'toxic') r = m > 0.55 ? REGION.FOREST : m > 0.4 ? REGION.WETLAND : REGION.PLAINS;
      else r = m > 0.6 ? REGION.CRATER : REGION.PLAINS;
      cells[y * MW + x] = r;
      elev[y * MW + x] = e;
    }
  const map = { cells, elev };
  mapCache.set(key, map);
  return map;
}

export interface Site {
  cx: number; cy: number; region: number; label: string;
  amp: number; soil: number; flora: number; // multipliers on hills, soil depth, plants
  mult: Partial<Record<ResId, number>>; add: Partial<Record<ResId, number>>;
  sea: 0 | 1 | 2; // 0 inland, 1 coast (sea on one side), 2 island (sea on both sides)
  cap: boolean; trees: boolean; ruins: boolean; lava: number;
  freq: number; // how tightly packed the ups and downs are
  vents: number; // active volcanic vents at this site
  city: 0 | 1 | 2; // the remains of an alien city: 0 none, 1 standing on the surface, 2 under the ground
}
// amp/freq shape the skyline: hills are tall and tightly packed, mountains taller and broader, plains nearly flat.
// dT is how much warmer or colder the region is than the planet's average.
const REGION_FX: Record<number, { amp: number; freq: number; dT: number; soil: number; flora: number; water: number; light: number; mult: Partial<Record<ResId, number>>; add?: Partial<Record<ResId, number>> }> = {
  [REGION.SHORE]: { amp: 0.3, freq: 1, dT: 0, soil: 1.3, flora: 0.8, water: 0.25, light: 1, mult: { oil: 1.5, water: 1.5, bio: 1.2 } },
  [REGION.PLAINS]: { amp: 0.35, freq: 1, dT: 0, soil: 1.1, flora: 1, water: 0, light: 1, mult: {} },
  [REGION.FOREST]: { amp: 0.5, freq: 1, dT: -2, soil: 1.5, flora: 2.2, water: 0.1, light: 0.9, mult: { bio: 1.8, oil: 1.3, iron: 0.8 } },
  [REGION.HILLS]: { amp: 2.4, freq: 1.7, dT: -3, soil: 0.7, flora: 0.6, water: -0.05, light: 1.05, mult: { iron: 1.3, copper: 1.3 } },
  [REGION.MOUNTAIN]: { amp: 3.2, freq: 0.9, dT: -14, soil: 0, flora: 0.25, water: -0.15, light: 1.15, mult: { iron: 1.5, titanium: 1.6, crystal: 1.4, bio: 0.4, oil: 0.3 } },
  [REGION.POLAR]: { amp: 0.4, freq: 1, dT: -18, soil: 0.4, flora: 0, water: 0.5, light: 0.6, mult: { crystal: 1.3, gas: 1.4, bio: 0.3 }, add: { water: 0.9 } },
  [REGION.DUNES]: { amp: 0.9, freq: 1.5, dT: 5, soil: 2.2, flora: 0.3, water: -0.05, light: 1.05, mult: { oil: 1.4, copper: 1.2 } },
  [REGION.CRATER]: { amp: 1.2, freq: 1.2, dT: 0, soil: 0.5, flora: 0.3, water: 0, light: 1, mult: { uranium: 1.6, titanium: 1.3, crystal: 1.2 } },
  [REGION.WETLAND]: { amp: 0.2, freq: 1, dT: 2, soil: 1.6, flora: 1.6, water: 0.3, light: 0.9, mult: { gas: 1.6, bio: 1.5, oil: 1.2 } },
};

export const siteKey = (planetId: string, cx: number, cy: number) => `${planetId}@${cx},${cy}`;
const wrapX = (x: number) => ((x % MW) + MW) % MW;

/**
 * Is there an old alien city at map cell (cx, cy)? They are rare (less so on worlds known for their ruins):
 * 0 = no, 1 = its remains stand on the surface, 2 = they lie under the ground.
 */
export function cityAt(p: PlanetDef, cx: number, cy: number): 0 | 1 | 2 {
  cx = wrapX(cx);
  if (cy < 0 || cy >= MH || !p.landable) return 0;
  const s = hashStr(p.world + ':site:' + cx + ',' + cy);
  if (hash2(s, 5, 9) >= (p.ruins ? 0.0025 : 0.0008)) return 0;
  if (genPlanetMap(p).cells[cy * MW + cx] === REGION.SEA) return 0;
  return hash2(s, 6, 9) < 0.5 ? 1 : 2;
}

/** What you would get by landing on map cell (cx, cy). null = open sea, cannot land. */
export function siteAt(p: PlanetDef, cx: number, cy: number): Site | null {
  cx = wrapX(cx);
  cy = Math.max(0, Math.min(MH - 1, cy));
  const map = genPlanetMap(p), region = map.cells[cy * MW + cx];
  if (region === REGION.SEA) return null;
  let sea = 0, n = 0;
  for (let dy = -3; dy <= 3; dy++)
    for (let dx = -3; dx <= 3; dx++) {
      const y = cy + dy;
      if (y < 0 || y >= MH) continue;
      n++;
      if (map.cells[y * MW + wrapX(cx + dx)] === REGION.SEA) sea++;
    }
  const coast = sea / n, fx = REGION_FX[region], rule = MAP_RULES[p.type as Landable], names = rule.names;
  const peak = region === REGION.MOUNTAIN && map.elev[cy * MW + cx] > 0.87;
  const island = coast > 0.5;
  const s = hashStr(p.world + ':site:' + cx + ',' + cy);
  // volcanic worlds have vents: common in their mountains, occasional elsewhere, never out at sea
  const ventRoll = hash2(s, 2, 2);
  const vents = p.volcanic <= 0 || island ? 0 : region === REGION.MOUNTAIN ? (ventRoll < 0.3 + p.volcanic * 0.6 ? (ventRoll < 0.2 ? 2 : 1) : 0) : ventRoll < p.volcanic * 0.14 ? 1 : 0;
  return {
    cx, cy, region,
    label: vents && region === REGION.MOUNTAIN ? 'VOLCANO' : island ? (p.type === 'garden' ? 'SMALL ISLAND' : 'ROCKY ISLAND') : peak ? rule.peak : names[region] ?? 'WILDERNESS',
    amp: fx.amp * (peak ? 1.3 : 1), soil: fx.soil, flora: fx.flora,
    mult: fx.mult, add: fx.add ?? {},
    sea: island ? 2 : coast > 0.1 ? 1 : 0,
    cap: region === REGION.POLAR || (peak && p.type === 'garden'),
    trees: region === REGION.FOREST,
    ruins: hash2(s, 1, 1) < (p.ruins ? 0.45 : 0.08) + (region === REGION.CRATER ? 0.3 : 0),
    lava: p.type === 'lava' && (region === REGION.MOUNTAIN || region === REGION.SHORE) ? 0.05 : 0,
    freq: fx.freq, vents, city: cityAt(p, cx, cy),
  };
}

/** The planet as seen from one landing site: same world, local seed and local conditions. */
export function siteDef(p: PlanetDef, site: Site): PlanetDef {
  const fx = REGION_FX[site.region];
  return {
    ...p, id: siteKey(p.id.split('@')[0], site.cx, site.cy), seed: hashStr(p.world + ':site:' + site.cx + ',' + site.cy),
    water: Math.max(0.02, Math.min(1, p.water + fx.water + (site.sea ? 0.2 : 0))),
    light: p.light * fx.light, site,
    // colder toward the poles and up high
    tempC: Math.round(p.tempC + fx.dT - Math.pow(Math.abs(site.cy - (MH - 1) / 2) / (MH / 2), 2) * 28 - (site.label.includes('PEAK') ? 8 : 0)),
  };
}
/** Rebuild a site definition from its save key. Legacy saves predate the map and keep the planet seed. */
export function siteFromKey(p: PlanetDef, key: string, legacy = false): PlanetDef | null {
  const m = /@(\d+),(\d+)$/.exec(key);
  if (!m) return null;
  if (legacy) return { ...p, id: key };
  const site = siteAt(p, +m[1], +m[2]);
  return site ? siteDef(p, site) : null;
}
/** First landable cell spiralling out from the middle of the map. */
export function defaultCell(p: PlanetDef): [number, number] {
  for (let rad = 0; rad < MW; rad++)
    for (let dy = -rad; dy <= rad; dy++)
      for (let dx = -rad; dx <= rad; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
        const cx = wrapX(MW / 2 + dx), cy = MH / 2 + dy;
        if (cy >= 0 && cy < MH && siteAt(p, cx, cy)) return [cx, cy];
      }
  return [MW / 2, MH / 2];
}

// ---------------------------------------------------------------- terrain
export const TW = 160, TH = 110, TILE = 8, SURFACE_Y = 26, SEA_ROW = SURFACE_Y + 2;
export const T = {
  AIR: 0, SOIL: 1, ROCK: 2, HARD: 3, BEDROCK: 4, IRON: 5, COPPER: 6, TITANIUM: 7, URANIUM: 8, CRYSTAL: 9,
  ICE: 10, OIL: 11, GAS: 12, RELIC: 13, LAVA: 14, RUIN: 15, PLANT: 16, BIO: 17, WATER: 18, VAULT: 19,
} as const;
/** seconds to dig with a level-1 drill; minDrill = drill level needed */
export const TILE_INFO: Record<number, { hard: number; minDrill: number; yields?: ResId }> = {
  [T.SOIL]: { hard: 0.22, minDrill: 1 }, [T.ROCK]: { hard: 0.5, minDrill: 1 }, [T.HARD]: { hard: 1.1, minDrill: 2 },
  [T.BEDROCK]: { hard: 99, minDrill: 99 }, [T.IRON]: { hard: 0.6, minDrill: 1, yields: 'iron' },
  [T.COPPER]: { hard: 0.6, minDrill: 1, yields: 'copper' }, [T.TITANIUM]: { hard: 0.9, minDrill: 1, yields: 'titanium' },
  [T.URANIUM]: { hard: 1.0, minDrill: 2, yields: 'uranium' }, [T.CRYSTAL]: { hard: 1.1, minDrill: 2, yields: 'crystal' },
  [T.ICE]: { hard: 0.3, minDrill: 1, yields: 'water' }, [T.OIL]: { hard: 0.5, minDrill: 1, yields: 'oil' },
  [T.GAS]: { hard: 0.5, minDrill: 1, yields: 'gas' }, [T.RELIC]: { hard: 1.0, minDrill: 1, yields: 'relic' },
  [T.RUIN]: { hard: 1.3, minDrill: 2 }, [T.BIO]: { hard: 0.3, minDrill: 1, yields: 'bio' },
  [T.VAULT]: { hard: 2.4, minDrill: 1 }, // (a sealed alien vault: slow to cut open, but any drill will do it)
};
// ore, tile, depth band (fraction of underground), noise scale
const ORE_BANDS: [ResId, number, number, number, number][] = [
  ['crystal', T.CRYSTAL, 0.6, 1, 3.5], ['uranium', T.URANIUM, 0.5, 1, 4], ['titanium', T.TITANIUM, 0.3, 1, 4],
  ['gas', T.GAS, 0.4, 1, 5], ['oil', T.OIL, 0.25, 0.8, 6], ['bio', T.BIO, 0.08, 0.6, 3],
  ['copper', T.COPPER, 0.04, 0.75, 4], ['iron', T.IRON, 0.02, 0.65, 4.5], ['water', T.ICE, 0, 0.55, 5],
];
/** Ore scarcity: a vein appears where noise exceeds ORE_BASE - ORE_RICH * richness. Raise ORE_BASE for rarer ore. */
export const ORE_BASE = 0.975, ORE_RICH = 0.085;

export function isSolid(t: number): boolean {
  return t !== T.AIR && t !== T.PLANT && t !== T.LAVA && t !== T.WATER;
}

/** `indoor` marks the squares inside the walls of an old city's buildings (they are drawn dark, like a cave). */
export function genTerrain(p: PlanetDef): { tiles: Uint8Array; surface: Int16Array; vents: number[]; indoor: Uint8Array } {
  const seed = p.seed, site = p.site;
  const tiles = new Uint8Array(TW * TH);
  const surface = new Int16Array(TW);
  const indoor = new Uint8Array(TW * TH);
  const baseAmp = ({ garden: 5, desert: 4, ice: 6, lava: 8, toxic: 5, barren: 7 } as Record<string, number>)[p.type] ?? 5;
  const amp = site ? Math.min(19, baseAmp * site.amp) : baseAmp;
  const cx = TW / 2;
  const seaTile = p.type === 'lava' ? T.LAVA : T.WATER;
  const seaLeft = hash2(seed, 7, 7) < 0.5; // which side a coast's sea is on
  for (let x = 0; x < TW; x++) {
    const flat = Math.min(1, Math.max(0, (Math.abs(x - cx) - 5) / 8)); // flat landing pad mid-map
    let h = SURFACE_Y + (fbm(seed, x / 20, 0.5, 3) - 0.5) * 2 * amp * flat;
    // chosen sites use the full height range, so hills really rise into peaks and drop into valleys
    if (site) h = SURFACE_Y + Math.max(-1, Math.min(1, (fbm(seed, (x * site.freq) / 20, 0.5, 3) - 0.5) * 3.8)) * amp * flat;
    if (site?.sea) {
      // the ground slopes away under the sea toward the map edge(s)
      const edge = site.sea === 2 ? Math.min(x, TW - 1 - x) : seaLeft ? x : TW - 1 - x;
      const k = Math.max(0, (46 - edge) / 46);
      h = h * (1 - k) + (SURFACE_Y + 1) * k + Math.pow(k, 1.4) * 13;
    }
    surface[x] = Math.max(6, Math.round(h));
  }
  // volcanic vents: a cone with a crater, fed by a lava pipe from the deep
  const vents: number[] = [];
  if (site?.vents) {
    const r = new RNG(seed + 555);
    for (let k = 0; k < site.vents; k++) {
      const side = site.sea === 1 ? (seaLeft ? 1 : -1) : k % 2 ? -1 : 1;
      const vx = cx + side * r.int(site.sea === 2 ? 24 : 30, site.sea === 2 ? 30 : 62), coneH = r.int(8, 12);
      for (let dx = -10; dx <= 10; dx++)
        surface[vx + dx] = Math.max(5, surface[vx + dx] - Math.round(coneH * Math.pow(1 - Math.abs(dx) / 10, 1.2)) + (Math.abs(dx) <= 1 ? 3 : 0));
      vents.push(vx);
    }
  }
  for (let x = 0; x < TW; x++) {
    const sy = surface[x];
    if (site?.sea) for (let y = SEA_ROW; y < sy; y++) tiles[y * TW + x] = seaTile;
    for (let y = sy; y < TH; y++) {
      const i = y * TW + x;
      if (y >= TH - 2 || x === 0 || x === TW - 1) { tiles[i] = T.BEDROCK; continue; }
      const depth = y - sy;
      const frac = depth / (TH - sy);
      const soilDepth = Math.round((3 + Math.floor(hash2(seed + 3, x >> 2, 0) * 4)) * (site?.soil ?? 1));
      let t: number = depth < soilDepth ? T.SOIL : frac > 0.55 + (noise2(seed + 5, x / 9, y / 9) - 0.5) * 0.25 ? T.HARD : T.ROCK;
      if (site?.cap && depth < 2 + Math.floor(hash2(seed + 4, x >> 1, 0) * 4)) t = T.ICE; // ice cap / snow line
      else
        for (const [res, tile, d0, d1, sc] of ORE_BANDS) {
          const rich = (p.rich[res] ?? 0) * (site?.mult[res] ?? 1) + (site?.add[res] ?? 0);
          if (rich < 0.05 || frac < d0 || frac > d1) continue;
          if (noise2(seed + tile * 131, x / sc, y / sc) > ORE_BASE - ORE_RICH * Math.min(2, rich)) { t = tile; break; }
        }
      const landing = Math.abs(x - cx) < 6 && depth < 8; // keep ground under the ship solid
      if (!landing && depth > 4 && fbm(seed + 11, x / 13, y / 9, 2) > 0.665) t = T.AIR;
      let lavaAt = p.type === 'lava' ? 0.3 : 0.88, lavaThr = (p.type === 'lava' ? 0.68 : 0.74) - (site?.lava ?? 0);
      if (site) {
        if (p.type !== 'lava' && p.volcanic > 0) lavaAt = 0.88 - 0.35 * p.volcanic; // magma sits higher on active worlds
        if (frac > 0.9) lavaThr -= (frac - 0.9) * 4.5; // and every world is molten near its core
      }
      if (frac > lavaAt && fbm(seed + 17, x / 8, y / 5, 2) > lavaThr) t = T.LAVA;
      tiles[i] = t;
    }
  }
  for (const vx of vents) for (let y = surface[vx]; y < TH - 2; y++) {
    tiles[y * TW + vx] = T.LAVA;
    if (y > surface[vx] + 12) tiles[y * TW + vx + 1] = T.LAVA;
  }
  if (site ? site.ruins : p.ruins) {
    const r = new RNG(seed + 99);
    const rooms = r.int(2, 4);
    for (let k = 0; k < rooms; k++) {
      const w = r.int(7, 10), h = 5;
      let rx = r.int(6, TW - 18);
      if (Math.abs(rx + w / 2 - cx) < 12) rx += 24;
      rx = Math.min(TW - w - 2, rx);
      const ry = Math.min(TH - 10, surface[rx] + r.int(10, 60));
      for (let y = ry; y < ry + h; y++)
        for (let x = rx; x < rx + w; x++) {
          const edge = y === ry || y === ry + h - 1 || x === rx || x === rx + w - 1;
          tiles[y * TW + x] = edge ? T.RUIN : T.AIR;
        }
      const relics = r.int(1, 2);
      for (let q = 0; q < relics; q++) tiles[(ry + h - 2) * TW + rx + r.int(1, w - 2)] = T.RELIC;
    }
  }
  if (site?.city) genCity(p, tiles, surface, indoor, vents, site.sea === 1 ? (seaLeft ? 1 : -1) : 0);
  const flora = p.flora * (site?.flora ?? 1);
  if (flora > 0)
    for (let x = 2; x < TW - 2; x++) {
      if (Math.abs(x - cx) < 7 || tiles[(surface[x] - 1) * TW + x] !== T.AIR) continue;
      if (hash2(seed + 23, x, 0) < 0.08 * flora && isSolid(tiles[surface[x] * TW + x])) tiles[(surface[x] - 1) * TW + x] = T.PLANT;
    }
  return { tiles, surface, vents, indoor };
}

/**
 * The remains of an alien city (rare). On the surface: a row of broken buildings off to one side of the landing
 * ground, up to three storeys each, with stairs of fallen blocks inside. Under the ground: two levels of halls,
 * reached by a stairway that comes up by two old pillars. Relics lie about in both, and each city has one sealed
 * VAULT, in the place furthest from the way in. `inland` = the side away from the sea (0: no sea, either will do).
 *
 * (This is a side view, so a flight of stairs is also a wall: every flight is solid underneath, climbs to the
 * right in a building, and has open floor at its foot and a clear way on at its head.)
 */
function genCity(p: PlanetDef, tiles: Uint8Array, surface: Int16Array, indoor: Uint8Array, vents: number[], inland: number) {
  const r = new RNG(p.seed + 4242), cx = TW / 2, site = p.site!;
  const at = (x: number, y: number) => y * TW + x;
  const ok = (x: number, y: number) => x > 1 && x < TW - 2 && y > 1 && y < TH - 3;
  const set = (x: number, y: number, t: number) => { if (ok(x, y)) tiles[at(x, y)] = t; };
  const side = inland || (vents.length === 1 ? (vents[0] > cx ? -1 : 1) : r.chance(0.5) ? 1 : -1);
  const nearVent = (x0: number, x1: number) => vents.some((v) => v > x0 - 13 && v < x1 + 13);
  let built = 0;
  if (site.city === 1) {
    // ---- on the surface
    const room = (x: number, y: number) => { if (ok(x, y)) { tiles[at(x, y)] = T.AIR; indoor[at(x, y)] = 1; } };
    let x = cx + side * r.int(15, 20), vault: [number, number] | null = null;
    for (let k = 0, n = r.int(4, 6); k < n; k++) {
      const floors = r.int(1, 3), w = floors === 3 ? 11 : floors === 2 ? r.int(7, 9) : r.int(5, 7), h = floors * 4;
      const x0 = side > 0 ? x : x - w + 1, x1 = x0 + w - 1;
      x += side * (w + r.int(2, 5));
      if (x0 < 5 || x1 > TW - 6) break;
      if (nearVent(x0, x1)) continue;
      // it stands on the lowest ground under it (higher ground is cut away), on a paved floor
      let base = 0, high = TH, wet = false;
      for (let c = x0; c <= x1; c++) { base = Math.max(base, surface[c]); high = Math.min(high, surface[c]); if (!isSolid(tiles[at(c, surface[c])]) || tiles[at(c, surface[c] - 1)] !== T.AIR) wet = true; }
      if (wet || base - high > 3 || base - h < 4) continue; // (not in the sea, not on a steep slope, not through the top of the sky)
      const roof = base - h;
      for (let c = x0; c <= x1; c++) {
        for (let y = roof; y < base; y++) {
          if (c === x0 || c === x1 || (base - y) % 4 === 0) set(c, y, T.RUIN); else room(c, y); // (walls, and a slab for the roof and each floor)
        }
        set(c, base, T.RUIN);
      }
      for (const c of [x0, x1]) { room(c, base - 1); room(c, base - 2); } // doorways at street level
      for (let f = 1; f < floors; f++) {
        // a flight up from floor f-1: three blocks, solid below, with the slab above them opened
        const fl = base - (f - 1) * 4, xs = x0 + 1 + (f - 1) * 4;
        for (let i = 0; i < 3; i++) { for (let y = fl - 1 - i; y < fl; y++) set(xs + i, y, T.RUIN); room(xs + i, fl - 4); }
      }
      // a relic here and there: on the ground floor, or up on the top one
      const topRow = base - (floors - 1) * 4 - 1, clear = x0 + 1 + (floors - 1) * 4 + 1;
      if (r.chance(0.5) && clear <= x1 - 2) set(r.int(clear, x1 - 2), topRow, T.RELIC);
      if (floors > 1 && r.chance(0.4)) set(r.int(x0 + 4, x1 - 1), base - 1, T.RELIC);
      vault = [x1 - 1, topRow]; // (the last building that got built keeps the vault, at the far end of its top floor)
      // time has been at the roof and the top of the walls
      for (let c = x0; c <= x1; c++) if (r.chance(0.3)) { tiles[at(c, roof)] = T.AIR; if ((c === x0 || c === x1) && r.chance(0.6)) tiles[at(c, roof + 1)] = T.AIR; }
      for (let c = x0; c <= x1; c++) { let y = roof; while (y < base && tiles[at(c, y)] === T.AIR) y++; surface[c] = y; }
      built++;
    }
    if (vault) set(vault[0], vault[1], T.VAULT);
    if (built) return;
  }
  // ---- under the ground (or where the ground was no good for building on): two levels of three halls
  const widths = [r.int(9, 11), r.int(9, 11), r.int(9, 11)], total = widths[0] + widths[1] + widths[2] - 2;
  let xa = side > 0 ? cx + r.int(26, 32) : cx - r.int(26, 32) - total + 1;
  xa = Math.max(6, Math.min(TW - 7 - total, xa));
  let top = 0;
  for (let c = xa; c < xa + total; c++) top = Math.max(top, surface[c]);
  const y0 = Math.min(TH - 16, top + r.int(7, 10)); // the ceiling of the upper level
  const xs = [xa, xa + widths[0] - 1, xa + widths[0] + widths[1] - 2, xa + total - 1]; // the walls
  for (let lv = 0; lv < 2; lv++) {
    const yt = y0 + lv * 4;
    for (let c = xa; c < xa + total; c++) for (let y = yt; y <= yt + 4; y++) set(c, y, y === yt || y === yt + 4 || xs.includes(c) ? T.RUIN : T.AIR);
  }
  // near = toward the landing ground. The halls of the upper level open into each other; below, only the far two do
  const N = side > 0 ? xs[0] : xs[3], wn = side > 0 ? xs[1] : xs[2], wf = side > 0 ? xs[2] : xs[1], F = side > 0 ? xs[3] : xs[0];
  for (const c of [wn, wf]) { set(c, y0 + 3, T.AIR); set(c, y0 + 2, T.AIR); }
  set(wf, y0 + 7, T.AIR); set(wf, y0 + 6, T.AIR);
  // the way in: a stairway from the floor of the near hall up through its roof and the ground, toward the lander
  let mouth = N;
  for (let k = 0; k < 40; k++) {
    const c = N + side * (4 - k), y = y0 + 3 - k;
    if (!ok(c, y - 3) || y < surface[c]) break;
    for (let q = y; q <= Math.max(y, Math.min(y0 + 3, y + 3)); q++) set(c, q, T.RUIN); // (solid underneath)
    for (let q = 1; q <= 3; q++) set(c, y - q, T.AIR);
    mouth = c;
  }
  // two old pillars stand by where it comes up
  for (const [d, tall] of [[5, 3], [8, 2]]) {
    const c = mouth + side * d, g = surface[c];
    if (!isSolid(tiles[at(c, g)]) || tiles[at(c, g - 1)] !== T.AIR) continue;
    for (let q = 1; q <= tall; q++) set(c, g - q, T.RUIN);
    surface[c] = g - tall;
  }
  // down to the lower level: a flight in the middle hall, coming up at the doorway from the near hall
  for (let i = 0; i < 3; i++) { const c = wn + side * (3 - i); for (let y = y0 + 7 - i; y <= y0 + 7; y++) set(c, y, T.RUIN); set(c, y0 + 4, T.AIR); }
  // relics about the place (one in the lower near hall, which is walled off), and the vault in the far corner below
  const spot = (c: number, y: number) => { if (tiles[at(c, y)] === T.AIR && tiles[at(c, y + 1)] === T.RUIN) set(c, y, T.RELIC); };
  spot(N + side * r.int(2, widths[side > 0 ? 0 : 2] - 3), y0 + 7);
  if (r.chance(0.7)) spot(wn + side * r.int(5, widths[1] - 3), y0 + 3);
  if (r.chance(0.6)) spot(wn + side * r.int(5, widths[1] - 3), y0 + 7);
  if (r.chance(0.7)) spot(F - side * r.int(2, widths[side > 0 ? 2 : 0] - 3), y0 + 3);
  if (r.chance(0.6)) spot(F - side * r.int(3, widths[side > 0 ? 2 : 0] - 3), y0 + 7);
  set(F - side, y0 + 7, T.VAULT);
}

// ---------------------------------------------------------------- temperature
/**
 * Air/rock temperature (Celsius) for someone `depth` tiles below the surface (<= 0 = out in
 * the open), where `frac` is how far down toward the core they are (0..1).
 * Rock evens out the surface extremes, so going underground cools a hot world and warms a
 * frozen one; deeper still, heat rising from the core takes over.
 */
export function tempAt(p: PlanetDef, depth: number, frac: number): number {
  const crust = p.tempC * 0.3 + 12;
  const core = p.type === 'lava' ? 420 : p.volcanic > 0 ? 240 : p.type === 'ice' ? 90 : 160;
  const rock = crust + core * Math.pow(Math.max(0, Math.min(1, frac)), 2.2);
  const k = Math.max(0, Math.min(1, depth / 6));
  return p.tempC + (rock - p.tempC) * k;
}
/** How the current weather shifts the air temperature while a storm is blowing. */
export const STORM_TEMP: Record<string, number> = { BLIZZARD: -25, ASHFALL: 20, 'FIRE RAIN': 30, SANDSTORM: 8, RAIN: -5, THUNDER: -5 };

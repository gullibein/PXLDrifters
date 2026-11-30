// Colony simulation. Pure functions over the save data so a colony can be advanced in
// real time while the player is there, or fast-forwarded when they come back after a trip.
import { ResId, RES_IDS, STRUCTS } from './data';
import { PlanetDef } from './gen';
import { GameState, PlanetSave, Crew, bagTotal } from './state';

export interface ColonyInfo {
  supply: number; demand: number; ratio: number; pop: number; beds: number;
  airCap: number; storeCap: number; needsAir: boolean;
  rates: { air: number; water: number; food: number; ore: number }; // net per minute
}

export const colonists = (st: GameState, id: string): Crew[] => st.crew.filter((c) => c.loc === id);

export function colonyInfo(st: GameState, def: PlanetDef, ps: PlanetSave, storm = false): ColonyInfo {
  let supply = 0, demand = 0, beds = 0, airCap = 0, storeCap = 30;
  let air = 0, water = 0, food = 0, ore = 0;
  const eff = (structId: number, skill?: string): number => {
    const w = st.crew.find((c) => c.loc === def.id && c.job === String(structId));
    if (!w || w.hp < 30) return 0.4; // automation only
    return 1 + 0.15 * (skill ? w.skills[skill as keyof typeof w.skills] : 0);
  };
  for (const s of ps.structs) {
    const d = STRUCTS[s.type];
    if (d.power > 0) supply += d.power * def.light * (storm ? 0.3 : 1);
    else demand += -d.power;
    if (s.type === 'habitat') { beds += 3; airCap += 120; storeCap += 20; }
    if (s.type === 'depot') storeCap += 80;
  }
  const ratio = demand <= 0 ? 1 : Math.min(1, supply / demand);
  for (const s of ps.structs) {
    const d = STRUCTS[s.type];
    const f = eff(s.id, d.skill) * ratio;
    if (s.type === 'o2gen') air += 1.2 * f;
    else if (s.type === 'extractor') water += (0.03 + def.water * 0.14) * f;
    else if (s.type === 'greenhouse') { food += 0.07 * f * (1 + def.flora * 0.1); water -= 0.04 * f; }
    else if (s.type === 'rig') ore += 0.055 * f;
  }
  const pop = colonists(st, def.id).length;
  const needsAir = def.atmo !== 'breathable';
  food -= pop / 90;
  water -= pop / 70;
  if (needsAir) air -= pop * 0.25;
  return { supply, demand, ratio, pop, beds, airCap, storeCap, needsAir, rates: { air: air * 60, water: water * 60, food: food * 60, ore: ore * 60 } };
}

function pickOre(def: PlanetDef, roll: number): ResId {
  const opts = RES_IDS.filter((k) => (def.rich[k] ?? 0) > 0.05 && k !== 'relic');
  if (!opts.length) return 'iron';
  let total = 0;
  for (const k of opts) total += def.rich[k]!;
  let r = roll * total;
  for (const k of opts) {
    r -= def.rich[k]!;
    if (r <= 0) return k;
  }
  return opts[0];
}

/** Advance one colony by dt seconds. */
export function colonyStep(st: GameState, def: PlanetDef, ps: PlanetSave, dt: number, storm = false, rand: () => number = Math.random) {
  if (!ps.structs.length) return;
  const info = colonyInfo(st, def, ps, storm);
  const perSec = (perMin: number) => (perMin / 60) * dt;
  const room = () => info.storeCap - bagTotal(ps.store);
  const add = (res: ResId, n: number) => {
    const cur = ps.store[res] ?? 0;
    ps.store[res] = Math.max(0, n > 0 ? cur + Math.min(n, Math.max(0, room())) : cur + n);
  };
  ps.air = Math.max(0, Math.min(info.airCap, ps.air + perSec(info.rates.air)));
  // Greenhouses only run while there is water to feed them.
  const hasWater = (ps.store.water ?? 0) > 0;
  add('water', perSec(info.rates.water));
  let foodRate = info.rates.food;
  if (!hasWater) foodRate = Math.min(foodRate, (-info.pop / 90) * 60);
  add('food', perSec(foodRate));
  ps.acc += perSec(info.rates.ore);
  while (ps.acc >= 1) {
    ps.acc -= 1;
    if (room() >= 1) add(pickOre(def, rand()), 1);
  }
  // Colonist wellbeing: shortages wear people down until they hibernate, supplies restore them.
  const short = (ps.store.food ?? 0) <= 0 || (ps.store.water ?? 0) <= 0 || (info.needsAir && ps.air <= 0);
  for (const c of colonists(st, def.id)) c.hp = Math.max(10, Math.min(100, c.hp + (short ? -0.4 : 0.5) * dt));
}

/** Fast-forward a colony for the time the player was away (coarse steps, capped). */
export function colonyCatchUp(st: GameState, def: PlanetDef, ps: PlanetSave, rand: () => number = Math.random) {
  let elapsed = Math.min(3600, st.time - ps.lastT);
  ps.lastT = st.time;
  while (elapsed > 0) {
    const dt = Math.min(10, elapsed);
    colonyStep(st, def, ps, dt, false, rand);
    elapsed -= dt;
  }
}

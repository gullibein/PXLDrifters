import { describe, expect, test } from 'vitest';
import { genGalaxy, genSystem, genTerrain, genPlanetMap, siteAt, siteDef, cityAt, siteFromKey, defaultCell, BASE_JUMP, JUMP_PER_ENGINE, T, TW, TH, MW, MH, REGION, SEA_ROW, SURFACE_Y, tempAt, isSolid, stationPrices, PlanetDef, Site } from '../src/gen';
import { newGame, addCargo, cargoCap, cargoUsed, planetSave, checkObjective, upgradeCost, suitRange, jetBurn, maxFuel, o2Cap, drillSpeed, zapper, weaponBays, shieldTime, shieldRecharge, launcherCharge, ammoOf, fixLoadout, gadgetCharge, launcherRecoil , SHIP_JOBS, postedExplorer, explorerOf } from '../src/state';
import { PartId, WEAPONS, WEAPON_IDS, GUN_IDS, AMMO_IDS, AUGMENTS, AUG_IDS, GADGETS, GADGET_IDS } from '../src/data';
import { colonyInfo, colonyStep, colonyCatchUp } from '../src/colony';
import { RES, RES_IDS } from '../src/data';
import { ALIENS, ALIEN_KINDS } from '../src/aliens';
import { climbStep, Climber } from '../src/climb';
import { RNG } from '../src/core/rng';

describe('procedural generation', () => {
  test('same seed rebuilds the same galaxy, systems and terrain', () => {
    const a = genGalaxy('TEST-1'), b = genGalaxy('TEST-1');
    expect(a).toEqual(b);
    expect(genSystem(a[5])).toEqual(genSystem(b[5]));
    const p = genSystem(a[0]).planets.find((q) => q.landable)!;
    expect(Array.from(genTerrain(p).tiles)).toEqual(Array.from(genTerrain(p).tiles));
  });

  test('different seeds give different galaxies', () => {
    expect(genGalaxy('TEST-1').map((s) => s.name)).not.toEqual(genGalaxy('TEST-2').map((s) => s.name));
  });

  test('every system is reachable from home with a starter engine', () => {
    for (const seed of ['A', 'B', 'C', 'D', 'E']) {
      const g = genGalaxy(seed), range = BASE_JUMP + JUMP_PER_ENGINE;
      const seen = new Set([0]);
      for (let grew = true; grew; ) {
        grew = false;
        for (const s of g) if (!seen.has(s.id) && g.some((o) => seen.has(o.id) && Math.hypot(o.x - s.x, o.y - s.y) <= range)) { seen.add(s.id); grew = true; }
      }
      expect(seen.size).toBe(g.length);
    }
  });

  test('home system always has a station, a belt and the starter planets', () => {
    for (const seed of ['A', 'B', 'C']) {
      const sys = genSystem(genGalaxy(seed)[0]);
      expect(sys.station).not.toBeNull();
      expect(sys.asteroids.length).toBeGreaterThan(20);
      expect(sys.planets.map((p) => p.type)).toEqual(['desert', 'garden', 'barren', 'ice', 'gas']);
      expect(sys.def.danger).toBe(0);
    }
  });

  test('planets are coherent: airless worlds have no plants, gas giants cannot be landed on', () => {
    for (const s of genGalaxy('COHERENT')) for (const p of genSystem(s).planets) {
      if (p.atmo === 'none') expect(p.flora).toBe(0);
      if (p.type === 'gas') expect(p.landable).toBe(false);
      if (p.type === 'lava') expect(p.water).toBeLessThan(0.2);
      if (p.type === 'ice') expect(p.water).toBeGreaterThan(0.8);
    }
  });

  test('terrain has a solid landing pad, bedrock floor and a sane amount of ore', () => {
    for (const s of genGalaxy('TERRAIN').slice(0, 8)) for (const p of genSystem(s).planets) {
      if (!p.landable) continue;
      const { tiles, surface } = genTerrain(p);
      const cx = TW / 2;
      for (let x = cx - 2; x <= cx + 2; x++) {
        expect(surface[x]).toBe(surface[cx]);
        expect(isSolid(tiles[surface[x] * TW + x])).toBe(true);
        expect(tiles[(surface[x] - 1) * TW + x]).toBe(T.AIR);
      }
      for (let x = 0; x < TW; x++) expect(tiles[(TH - 1) * TW + x]).toBe(T.BEDROCK);
      let ore = 0, total = 0;
      for (let x = 0; x < TW; x++) for (let y = surface[x]; y < TH; y++) { total++; const t = tiles[y * TW + x]; if (t >= T.IRON && t <= T.RELIC) ore++; if (t === T.BIO) ore++; }
      expect(ore / total).toBeGreaterThan(0.01);
      expect(ore / total).toBeLessThan(0.12);
    }
  });

  test('station prices are stable per station and stay near base value', () => {
    const a = stationPrices(123, RES_IDS, (id) => RES[id].price);
    expect(a).toEqual(stationPrices(123, RES_IDS, (id) => RES[id].price));
    for (const id of RES_IDS) { expect(a[id]).toBeGreaterThanOrEqual(Math.floor(RES[id].price * 0.6)); expect(a[id]).toBeLessThanOrEqual(Math.ceil(RES[id].price * 1.5)); }
  });
});

describe('planet maps and landing sites', () => {
  const garden = genSystem(genGalaxy('SITES')[0]).planets[1];
  const find = (p: PlanetDef, ok: (s: Site) => boolean): Site => {
    for (let cy = 0; cy < MH; cy++) for (let cx = 0; cx < MW; cx++) { const s = siteAt(p, cx, cy); if (s && ok(s)) return s; }
    throw new Error('no such site');
  };
  const count = (tiles: Uint8Array, t: number) => tiles.reduce((n, v) => n + (v === t ? 1 : 0), 0);

  test('a garden world has seas, forests, mountains and polar caps', () => {
    const seen = new Set(genPlanetMap(garden).cells);
    for (const r of [REGION.SEA, REGION.FOREST, REGION.MOUNTAIN, REGION.POLAR, REGION.PLAINS]) expect(seen.has(r)).toBe(true);
    expect(genPlanetMap(garden)).toBe(genPlanetMap(garden)); // cached, deterministic
  });
  test('open sea cannot be landed on; the default site always can', () => {
    const map = genPlanetMap(garden);
    const sea = map.cells.indexOf(REGION.SEA);
    expect(siteAt(garden, sea % MW, Math.floor(sea / MW))).toBeNull();
    for (const s of genGalaxy('SITES').slice(0, 6)) for (const p of genSystem(s).planets) if (p.landable) expect(siteAt(p, ...defaultCell(p))).not.toBeNull();
  });
  test('the same spot always gives the same ground, and a save key rebuilds it', () => {
    const site = find(garden, (s) => s.region === REGION.FOREST);
    const a = siteDef(garden, site), b = siteFromKey(garden, a.id)!;
    expect(b.seed).toBe(a.seed);
    expect(Array.from(genTerrain(a).tiles)).toEqual(Array.from(genTerrain(b).tiles));
    expect(siteDef(garden, find(garden, (s) => s.region === REGION.FOREST && s.cx !== site.cx)).seed).not.toBe(a.seed);
  });
  test('where you land changes the ground: mountains are bare rock, ice caps are icy, forests are leafy', () => {
    const mountain = genTerrain(siteDef(garden, find(garden, (s) => s.region === REGION.MOUNTAIN && !s.cap)));
    const forest = genTerrain(siteDef(garden, find(garden, (s) => s.region === REGION.FOREST && !s.sea)));
    const polar = genTerrain(siteDef(garden, find(garden, (s) => s.region === REGION.POLAR)));
    expect(count(mountain.tiles, T.SOIL)).toBe(0);
    expect(count(forest.tiles, T.SOIL)).toBeGreaterThan(400);
    expect(count(forest.tiles, T.PLANT)).toBeGreaterThan(count(mountain.tiles, T.PLANT));
    expect(polar.tiles[polar.surface[20] * TW + 20]).toBe(T.ICE);
    const spread = (s: Int16Array) => Math.max(...s) - Math.min(...s);
    expect(spread(mountain.surface)).toBeGreaterThan(spread(forest.surface));
  });
  test('an island has sea on both sides and dry, solid ground under the ship', () => {
    const d = siteDef(garden, find(garden, (s) => s.sea === 2)), { tiles, surface } = genTerrain(d);
    expect(tiles[SEA_ROW * TW + 3]).toBe(T.WATER);
    expect(tiles[SEA_ROW * TW + TW - 4]).toBe(T.WATER);
    const cx = TW / 2;
    expect(surface[cx]).toBeLessThan(SEA_ROW);
    for (let x = cx - 2; x <= cx + 2; x++) { expect(isSolid(tiles[surface[x] * TW + x])).toBe(true); expect(tiles[(surface[x] - 1) * TW + x]).toBe(T.AIR); }
  });
  test('ore stays scarce at every kind of site', () => {
    for (const s of genGalaxy('SCARCE').slice(0, 5)) for (const p of genSystem(s).planets) {
      if (!p.landable) continue;
      for (let k = 0; k < 12; k++) {
        const site = siteAt(p, (k * 37) % MW, (k * 11 + 3) % MH);
        if (!site) continue;
        const { tiles, surface } = genTerrain(siteDef(p, site));
        let ore = 0, total = 0;
        for (let x = 0; x < TW; x++) for (let y = surface[x]; y < TH; y++) { total++; const t = tiles[y * TW + x]; if ((t >= T.IRON && t <= T.CRYSTAL) || (t >= T.OIL && t <= T.RELIC) || t === T.BIO) ore++; }
        expect(ore / total).toBeLessThan(0.1);
      }
    }
  });
});

describe('hills, temperature and volcanoes', () => {
  const planets = genGalaxy('HEAT').flatMap((g) => genSystem(g).planets).filter((p) => p.landable);
  const find = (p: PlanetDef, ok: (s: Site) => boolean): Site | null => {
    for (let cy = 0; cy < MH; cy++) for (let cx = 0; cx < MW; cx++) { const s = siteAt(p, cx, cy); if (s && ok(s)) return s; }
    return null;
  };
  const garden = genSystem(genGalaxy('HEAT')[0]).planets[1];

  test('hills have real peaks and valleys, far more than plains', () => {
    const skyline = (region: number) => genTerrain(siteDef(garden, find(garden, (s) => s.region === region && !s.sea && !s.vents)!)).surface;
    const spread = (s: Int16Array) => Math.max(...s) - Math.min(...s);
    const turns = (s: Int16Array) => { let n = 0, dir = 0; for (let x = 1; x < s.length; x++) { const d = Math.sign(s[x] - s[x - 1]); if (d && dir && d !== dir) n++; if (d) dir = d; } return n; };
    const hills = skyline(REGION.HILLS), plains = skyline(REGION.PLAINS);
    expect(spread(hills)).toBeGreaterThanOrEqual(14);
    expect(spread(hills)).toBeGreaterThan(spread(plains) * 2.5);
    expect(turns(hills)).toBeGreaterThanOrEqual(8);
    expect(Math.min(...hills)).toBeLessThan(SURFACE_Y - 6); // peaks well above the landing pad
    expect(Math.max(...hills)).toBeGreaterThan(SURFACE_Y + 6); // valleys well below it
  });
  test('going underground cools a hot world and warms a frozen one', () => {
    const hot = planets.find((p) => p.type === 'desert')!, cold = planets.find((p) => p.type === 'ice')!;
    expect(tempAt(hot, 0, 0)).toBe(hot.tempC);
    expect(tempAt(hot, 8, 0.1)).toBeLessThan(hot.tempC - 15);
    expect(tempAt(cold, 8, 0.1)).toBeGreaterThan(cold.tempC + 30);
  });
  test('it gets hotter toward the core, hottest on lava worlds', () => {
    const lava = planets.find((p) => p.type === 'lava')!;
    for (const p of planets) {
      expect(tempAt(p, 50, 0.95)).toBeGreaterThan(tempAt(p, 20, 0.3) + 50);
      if (p.type !== 'lava') expect(tempAt(lava, 50, 0.95)).toBeGreaterThan(tempAt(p, 50, 0.95));
    }
  });
  test('poles and peaks are colder than the lowlands', () => {
    const polar = find(garden, (s) => s.region === REGION.POLAR)!, meadow = find(garden, (s) => s.region === REGION.PLAINS && Math.abs(s.cy - MH / 2) < 12)!;
    expect(siteDef(garden, polar).tempC).toBeLessThan(siteDef(garden, meadow).tempC - 20);
  });
  test('a better suit survives a wider range of temperatures', () => {
    const st = newGame('X');
    const first = suitRange(st);
    expect(first[1] - first[0]).toBeLessThan(50); // the first suit only copes with mild weather
    let last = first;
    for (const l of [2, 3, 4]) {
      st.ship.parts.suit = l;
      const r = suitRange(st);
      expect(r[0]).toBeLessThan(last[0]);
      expect(r[1]).toBeGreaterThan(last[1]);
      last = r;
    }
  });
  test('a better jetpack burns less fuel, and the first one only manages a short burst', () => {
    const st = newGame('X');
    const burns = [1, 2, 3, 4].map((l) => { st.ship.parts.jetpack = l; return jetBurn(st); });
    for (let i = 1; i < 4; i++) expect(burns[i]).toBeLessThan(burns[i - 1]);
    expect(100 / burns[0]).toBeLessThan(3);
    expect(100 / burns[0]).toBeLessThan(1.2); // barely a hop
    expect(100 / burns[3]).toBeGreaterThan(6);
  });
  test('weapons: only a missile cannon to start with, and missiles that have to be bought', () => {
    const st = newGame('X');
    expect(st.weapons).toEqual(['launcher']);
    expect(st.armed).toEqual(['launcher']);
    expect(st.loaded).toBe('missile');
    expect(ammoOf(st, 'missile')).toBeGreaterThan(0);
    expect(ammoOf(st, 'homing')).toBe(0);
    expect(st.augments).toEqual([]);
    expect(weaponBays(st)).toBe(1); // room for one weapon...
    st.ship.parts.weapon = 4;
    expect(weaponBays(st)).toBe(4); // ...and for four in the end
    st.ship.parts.weapon = 1;
    expect(WEAPONS.missile.ammo).toEqual({ pack: 5, price: 200 });
    expect(WEAPONS.homing.ammo).toEqual({ pack: 1, price: 200 });
    expect(WEAPONS.scrap.ammo).toBeDefined();
    // the cannon is slow to charge until the reactor is upgraded
    expect(launcherCharge(st)).toBeGreaterThanOrEqual(3.5);
    st.ship.parts.reactor = 4;
    expect(launcherCharge(st)).toBeLessThan(2);
    expect(shieldTime(st)).toBeCloseTo(1); // the first shield: about a second up...
    expect(shieldRecharge(st)).toBeCloseTo(3); // ...and about three to recharge
    expect(Math.round(1 / WEAPONS.cannon.heat!)).toBe(5); // the cannon overheats after five shots
    expect(GUN_IDS).not.toContain('launcher');
    for (const id of AMMO_IDS) expect(GUN_IDS).not.toContain(id);
    expect(GUN_IDS.filter((w) => WEAPONS[w].tier === 0).length).toBeGreaterThanOrEqual(3);
    expect(WEAPON_IDS.length).toBeGreaterThanOrEqual(12);
    for (const w of ['flame', 'laser', 'emp', 'ion', 'missile', 'homing', 'cluster', 'mine', 'torpedo', 'scrap'] as const) expect(WEAPONS[w]).toBeDefined();
    // every kind of damage but plain kinetic has an augment that stops it
    for (const t of ['laser', 'fire', 'emp', 'ion', 'blast'] as const) expect(AUG_IDS.some((a) => AUGMENTS[a].stops.includes(t))).toBe(true);
    st.ship.parts.shield = 4;
    expect(shieldTime(st)).toBeGreaterThan(3);
    expect(shieldRecharge(st)).toBeLessThan(2);
  });
  test('maneuver devices: none to start with, one slot, the afterburner among them', () => {
    const st = newGame('X');
    expect(st.gadgets).toEqual([]);
    expect(st.gadget).toBeNull();
    for (const id of ['burner', 'blink', 'pulse', 'cloak'] as const) expect(GADGETS[id]).toBeDefined();
    expect(GADGET_IDS.length).toBeGreaterThanOrEqual(5);
    expect(GADGET_IDS.filter((id) => GADGETS[id].tier === 0).length).toBeGreaterThanOrEqual(3); // some at the first station
    for (const id of GADGET_IDS) { expect(GADGETS[id].short.length).toBeLessThanOrEqual(5); expect(GADGETS[id].cd).toBeGreaterThan(0); }
    // with any aboard, one is fitted; one that is sold is no longer fitted
    st.gadgets = ['cloak', 'blink'];
    fixLoadout(st);
    expect(st.gadget).toBe('cloak');
    st.gadgets = ['blink'];
    fixLoadout(st);
    expect(st.gadget).toBe('blink');
    st.gadgets = [];
    fixLoadout(st);
    expect(st.gadget).toBeNull();
    // a better engine recharges a device faster; a better reactor takes the kick out of the cannon
    const slow = gadgetCharge(st, 'burner');
    st.ship.parts.engine = 4;
    expect(gadgetCharge(st, 'burner')).toBeLessThan(slow * 0.7);
    expect(launcherRecoil(st)).toBeGreaterThan(0);
    st.ship.parts.reactor = 4;
    expect(launcherRecoil(st)).toBe(0);
    // a save from before the devices
    const old = newGame('Y');
    for (const k of ['gadgets', 'gadget']) delete (old as unknown as Record<string, unknown>)[k];
    fixLoadout(old);
    expect(old.gadgets).toEqual([]);
    expect(old.gadget).toBeNull();
  });
  test('loadout: old saves get the missile cannon, and no more is armed than there are bays', () => {
    const st = newGame('X');
    // a save from before the missile cannon: guns and missile weapons side by side, nothing about ammunition
    st.weapons = ['cannon', 'homing', 'laser', 'torpedo'];
    for (const k of ['armed', 'ammo', 'loaded']) delete (st as unknown as Record<string, unknown>)[k];
    fixLoadout(st);
    expect(st.weapons).toEqual(['launcher', 'cannon', 'laser']);
    expect(ammoOf(st, 'missile')).toBeGreaterThanOrEqual(10);
    expect(ammoOf(st, 'homing')).toBe(3);
    expect(ammoOf(st, 'torpedo')).toBe(3);
    expect(st.armed).toEqual(['launcher']); // one bay
    expect(st.loaded).toBe('missile');
    st.ship.parts.weapon = 3;
    st.armed = ['cannon', 'laser', 'launcher', 'cannon', 'rail'];
    fixLoadout(st);
    expect(st.armed).toEqual(['cannon', 'laser', 'launcher']); // (no doubles, nothing you do not own)
    // the last missile of a kind gone: the cannon is loaded with a kind there is some of
    st.ammo.missile = 0;
    fixLoadout(st);
    expect(st.loaded).toBe('homing');
    // running it again changes nothing
    const before = JSON.stringify([st.weapons, st.armed, st.ammo, st.loaded]);
    fixLoadout(st);
    expect(JSON.stringify([st.weapons, st.armed, st.ammo, st.loaded])).toBe(before);
  });
  test('starting equipment is poor and every level of it is better than the last', () => {
    const st = newGame('X');
    expect(cargoCap(st)).toBe(30);
    expect(st.ship.parts.zapper).toBe(0); // unarmed to begin with
    expect(upgradeCost(st, 'zapper')).toEqual({ cost: 90, need: null });
    expect(st.ship.fuel).toBe(maxFuel(st));
    expect(maxFuel(st)).toBeLessThanOrEqual(10);
    const up = (part: PartId, read: () => number) => [1, 2, 3, 4].map((l) => { st.ship.parts[part] = l; return read(); });
    const rising = (v: number[]) => v.every((n, i) => i === 0 || n > v[i - 1]);
    expect(rising(up('cargo', () => cargoCap(st)))).toBe(true);
    expect(rising(up('tank', () => maxFuel(st)))).toBe(true);
    expect(rising(up('suit', () => o2Cap(st)))).toBe(true);
    expect(rising(up('drill', () => drillSpeed(st)))).toBe(true);
    expect(rising(up('zapper', () => zapper(st).reach))).toBe(true);
    expect(rising(up('zapper', () => 1 / zapper(st).cd))).toBe(true);
    expect(drillSpeed(st)).toBeGreaterThan(2);
    st.ship.parts.drill = 1;
    expect(drillSpeed(st)).toBeLessThan(1);
  });
  test('lava worlds are always volcanic and only some others are', () => {
    for (const p of planets) if (p.type === 'lava') expect(p.volcanic).toBeGreaterThan(0.5);
    const others = planets.filter((p) => p.type !== 'lava');
    expect(others.some((p) => p.volcanic > 0)).toBe(true);
    expect(others.some((p) => p.volcanic === 0)).toBe(true);
  });
  test('a volcano site has a lava-filled vent in a raised cone, away from the ship', () => {
    const p = planets.find((q) => q.volcanic > 0 && find(q, (s) => s.vents > 0))!;
    const site = find(p, (s) => s.vents > 0)!, { tiles, surface, vents } = genTerrain(siteDef(p, site));
    expect(vents.length).toBe(site.vents);
    for (const vx of vents) {
      expect(Math.abs(vx - TW / 2)).toBeGreaterThanOrEqual(24);
      expect(tiles[surface[vx] * TW + vx]).toBe(T.LAVA); // crater floor is molten
      expect(tiles[(surface[vx] + 30) * TW + vx]).toBe(T.LAVA); // fed by a pipe from below
      expect(surface[vx - 3]).toBeLessThan(surface[vx - 10]); // the rim stands above the foot of the cone
    }
    // quiet worlds never get vents
    const quiet = planets.find((q) => q.volcanic === 0)!;
    expect(find(quiet, (s) => s.vents > 0)).toBeNull();
  });
  test('every world is molten near its core', () => {
    const { tiles } = genTerrain(siteDef(garden, find(garden, (s) => s.region === REGION.PLAINS && !s.sea)!));
    let lava = 0, n = 0;
    for (let x = 2; x < TW - 2; x++) for (let y = TH - 6; y < TH - 2; y++) { n++; if (tiles[y * TW + x] === T.LAVA) lava++; }
    expect(lava / n).toBeGreaterThan(0.4);
  });
});

describe('aliens', () => {
  const planets = genGalaxy('ALIENS').flatMap((g) => genSystem(g).planets).filter((p) => p.landable);
  const all = planets.flatMap((p) => p.fauna.map((f) => ({ p, f })));

  test('every alien drawing is a clean rectangle and both frames match', () => {
    for (const kind of ALIEN_KINDS) {
      expect(ALIENS[kind].looks.length).toBeGreaterThanOrEqual(2);
      for (const look of ALIENS[kind].looks) {
        for (const frame of [look.f0, look.f1]) for (const row of frame) expect(row.length, `${kind}: "${row}"`).toBe(look.f0[0].length);
        expect(look.f1.length).toBe(look.f0.length);
        expect(look.f0.join('')).toMatch(/e/); // has an eye
      }
    }
  });
  test('a galaxy holds every kind of alien', () => {
    const seen = new Set(all.map((x) => x.f.kind));
    for (const kind of ALIEN_KINDS) expect(seen.has(kind), kind).toBe(true);
  });
  test('nothing flies underground, and flyers only live where there is air', () => {
    for (const { p, f } of all) if (f.kind === 'flyer') { expect(f.zone).toBe('surface'); expect(p.atmo).not.toBe('none'); }
  });
  test('each kind only lives where it could: heat, plants, caves, seas, lava', () => {
    for (const { p, f } of all) {
      const hot = p.type === 'lava' || p.type === 'desert' || p.volcanic > 0;
      if (f.kind === 'drake') expect(hot).toBe(true);
      if (f.kind === 'grazer' || f.kind === 'herd') { expect(p.flora).toBeGreaterThan(0); expect(f.temper).toBe('peaceful'); expect(f.dmg).toBe(0); }
      if (f.kind === 'spitter') expect(p.flora).toBeGreaterThan(0);
      if (f.kind === 'climber' || f.kind === 'dropper' || f.kind === 'oreeater') expect(f.zone).toBe('cave');
      if (f.kind === 'swimmer') { expect(f.zone).toBe('sea'); expect(['garden', 'toxic']).toContain(p.type); }
      if (f.kind === 'lavaling') { expect(f.zone).toBe('lava'); expect(p.type === 'lava' || p.volcanic > 0).toBe(true); }
      if (f.zone === 'sea') expect(f.kind).toBe('swimmer');
      if (f.zone === 'lava') expect(f.kind).toBe('lavaling');
    }
  });
  test('a world never has two species of the same kind in one zone', () => {
    for (const p of planets) for (const zone of ['surface', 'cave', 'sea', 'lava']) {
      const kinds = p.fauna.filter((f) => f.zone === zone).map((f) => f.kind);
      expect(new Set(kinds).size).toBe(kinds.length);
    }
  });
});

describe('wall climbing', () => {
  // tiny maps drawn as text: # = rock, ~ = lava, anything else = open
  const world = (rows: string[]) => {
    const at = (x: number, y: number) => (y < 0 || y >= rows.length || x < 0 || x >= rows[0].length ? '#' : rows[y][x]);
    const solid = (x: number, y: number) => at(x, y) === '#';
    const pass = (x: number, y: number) => at(x, y) === '.';
    return { solid, pass };
  };
  /** walk n steps, returning every tile visited; fails if it ever stands somewhere it should not */
  const walk = (rows: string[], c: Climber, n: number) => {
    const { solid, pass } = world(rows), seen: string[] = [];
    for (let i = 0; i < n; i++) {
      const res = climbStep(c, solid, pass);
      if (res !== 'go') { seen.push(res); break; }
      c.tx += c.dx; c.ty += c.dy;
      expect(pass(c.tx, c.ty), `walked into ground at ${c.tx},${c.ty}`).toBe(true);
      seen.push(c.tx + ',' + c.ty);
    }
    return seen;
  };

  test('goes from a wall onto the top of a block without letting go', () => {
    const rows = ['.....', '.....', '..#..', '..#..', '#####'];
    // climbing the left side of the pillar, holding the rock to its right
    const seen = walk(rows, { tx: 1, ty: 3, dx: 0, dy: -1, nx: 1, ny: 0 }, 6);
    expect(seen).toEqual(['1,2', '1,1', '2,1', '3,1', '3,2', '3,3']); // up, over the top, down the far side
  });
  test('walks all the way round a single block', () => {
    const rows = ['.....', '.....', '..#..', '.....', '.....'];
    const seen = walk(rows, { tx: 2, ty: 1, dx: 1, dy: 0, nx: 0, ny: 1 }, 8);
    expect(seen).toEqual(['3,1', '3,2', '3,3', '2,3', '1,3', '1,2', '1,1', '2,1']);
  });
  test('climbs a wall it meets, and crosses a ceiling', () => {
    const rows = ['#####', '#...#', '#...#', '#####'];
    const seen = walk(rows, { tx: 1, ty: 2, dx: 1, dy: 0, nx: 0, ny: 1 }, 8);
    expect(seen).toEqual(['2,2', '3,2', '3,1', '2,1', '1,1', '1,2', '2,2', '3,2']); // floor, right wall, ceiling, left wall, round again
  });
  test('turns back at lava instead of walking through it', () => {
    const rows = ['.....', '..~..', '#####'];
    // steps up to the lava, turns back, then climbs the wall at the edge of the map rather than wade in
    expect(walk(rows, { tx: 0, ty: 1, dx: 1, dy: 0, nx: 0, ny: 1 }, 3)).toEqual(['1,1', '0,1', '0,0']);
  });
  test('lets go only when there is nothing left to hold', () => {
    const { solid, pass } = world(['...', '...', '...']);
    expect(climbStep({ tx: 1, ty: 1, dx: 1, dy: 0, nx: 0, ny: 1 }, solid, pass)).toBe('fall');
    // its block was dug away but there is a wall beside it: it grabs the wall
    const w = world(['#..', '#..', '#..']);
    const c = { tx: 1, ty: 1, dx: 1, dy: 0, nx: 0, ny: 1 };
    expect(climbStep(c, w.solid, w.pass)).toBe('go');
    expect([c.nx, c.ny]).toEqual([-1, 0]);
  });
  test('never enters rock in a random cave, however long it wanders', () => {
    const r = new RNG('climb');
    for (let trial = 0; trial < 40; trial++) {
      const rows: string[] = [];
      for (let y = 0; y < 14; y++) { let row = ''; for (let x = 0; x < 18; x++) row += r.chance(0.38) ? '#' : r.chance(0.04) ? '~' : '.'; rows.push(row); }
      const { solid, pass } = world(rows);
      // start on any floor tile
      let start: Climber | null = null;
      for (let y = 0; y < 13 && !start; y++) for (let x = 1; x < 17 && !start; x++) if (pass(x, y) && solid(x, y + 1)) start = { tx: x, ty: y, dx: 1, dy: 0, nx: 0, ny: 1 };
      if (start) walk(rows, start, 300);
    }
  });
});

describe('ship + economy', () => {
  test('a new game starts within cargo capacity', () => {
    const st = newGame('X');
    expect(cargoUsed(st)).toBeLessThanOrEqual(cargoCap(st));
  });
  test('cargo never exceeds capacity', () => {
    const st = newGame('X');
    const fit = addCargo(st, 'iron', 999);
    expect(cargoUsed(st)).toBe(cargoCap(st));
    expect(fit).toBeLessThan(999);
    expect(addCargo(st, 'copper', 1)).toBe(0);
  });
  test('upgrades stop at max level', () => {
    const st = newGame('X');
    expect(upgradeCost(st, 'engine')!.cost).toBe(250);
    st.ship.parts.engine = 4;
    expect(upgradeCost(st, 'engine')).toBeNull();
  });
  test('objectives complete in any order', () => {
    const st = newGame('X');
    st.stats.landings = 1;
    expect(checkObjective(st)).toBe(true);
    expect(st.obj).toBe(0); // first open objective is still the asteroid one
    st.stats.mined = 4;
    expect(checkObjective(st)).toBe(true);
    expect(st.obj).toBe(1);
  });
});

describe('colony simulation', () => {
  const setup = () => {
    const st = newGame('COLONY');
    const def = genSystem(genGalaxy('COLONY')[0]).planets[2]; // barren: no air
    const ps = planetSave(st, def.id);
    return { st, def, ps };
  };
  test('an unpowered generator makes nothing; adding solar fixes it', () => {
    const { st, def, ps } = setup();
    ps.structs.push({ id: 1, type: 'habitat', x: 10, y: 10 }, { id: 2, type: 'o2gen', x: 14, y: 10 });
    expect(colonyInfo(st, def, ps).ratio).toBe(0);
    colonyStep(st, def, ps, 60);
    expect(ps.air).toBe(0);
    ps.structs.push({ id: 3, type: 'solar', x: 18, y: 10 }, { id: 4, type: 'solar', x: 22, y: 10 });
    expect(colonyInfo(st, def, ps).ratio).toBeGreaterThan(0.5);
    colonyStep(st, def, ps, 60);
    expect(ps.air).toBeGreaterThan(0);
  });
  test('a skilled worker beats automation', () => {
    const { st, def, ps } = setup();
    ps.structs.push({ id: 1, type: 'habitat', x: 10, y: 10 }, { id: 2, type: 'rig', x: 14, y: 10 }, { id: 3, type: 'solar', x: 18, y: 10 }, { id: 4, type: 'solar', x: 22, y: 10 });
    const auto = colonyInfo(st, def, ps).rates.ore;
    st.crew[1].loc = def.id; st.crew[1].job = '2'; st.crew[1].skills.miner = 3;
    expect(colonyInfo(st, def, ps).rates.ore).toBeGreaterThan(auto * 2);
  });
  test('colonists without supplies wear down but never die; supplies restore them', () => {
    const { st, def, ps } = setup();
    ps.structs.push({ id: 1, type: 'habitat', x: 10, y: 10 });
    st.crew[1].loc = def.id;
    for (let i = 0; i < 100; i++) colonyStep(st, def, ps, 10);
    expect(st.crew[1].hp).toBe(10);
    ps.store.food = 20; ps.store.water = 20; ps.air = 120;
    for (let i = 0; i < 20; i++) colonyStep(st, def, ps, 10);
    expect(st.crew[1].hp).toBeGreaterThan(50);
  });
  test('catch-up simulates time away, storage is capped', () => {
    const { st, def, ps } = setup();
    ps.structs.push({ id: 1, type: 'habitat', x: 10, y: 10 }, { id: 2, type: 'rig', x: 14, y: 10 }, { id: 3, type: 'solar', x: 18, y: 10 }, { id: 4, type: 'solar', x: 22, y: 10 });
    st.time += 100000;
    colonyCatchUp(st, def, ps, () => 0.5);
    const info = colonyInfo(st, def, ps);
    const total = RES_IDS.reduce((n, r) => n + (ps.store[r] ?? 0), 0);
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThanOrEqual(info.storeCap);
    expect(ps.lastT).toBe(st.time);
  });
});

describe('the explorer', () => {
  test('explorer is a post aboard the ship, and nobody holds it at the start', () => {
    const st = newGame('x');
    expect(SHIP_JOBS).toContain('explorer');
    expect(postedExplorer(st)).toBeUndefined();
  });
  test('whoever is posted as explorer goes down; someone at a base does not count', () => {
    const st = newGame('x');
    st.crew[1].job = 'explorer';
    expect(postedExplorer(st)).toBe(st.crew[1]);
    expect(explorerOf(st)).toBe(st.crew[1]);
    st.crew[1].loc = 'some planet';
    expect(postedExplorer(st)).toBeUndefined();
    expect(explorerOf(st)).toBe(st.crew[0]);
  });
  test('the one chosen for this landing is remembered over the posted one', () => {
    const st = newGame('x');
    st.crew[1].job = 'explorer';
    st.explorer = 0;
    expect(explorerOf(st)).toBe(st.crew[0]);
    st.explorer = undefined;
    expect(explorerOf(st)).toBe(st.crew[1]);
  });
});

describe('rare finds', () => {
  const gal = genGalaxy('TEST-1');
  const worlds = gal.slice(0, 12).flatMap((d) => genSystem(d).planets.filter((p) => p.landable));
  test('alien cities are rare, and each has exactly one vault', () => {
    let seen = 0;
    for (const p of worlds.slice(0, 6)) {
      const found: [number, number][] = [];
      for (let cy = 0; cy < MH; cy++) for (let cx = 0; cx < MW; cx++) if (cityAt(p, cx, cy)) found.push([cx, cy]);
      expect(found.length).toBeLessThan(MW * MH * 0.006);
      for (const [cx, cy] of found.slice(0, 4)) {
        const site = siteAt(p, cx, cy)!;
        expect(site.city).toBe(cityAt(p, cx, cy));
        const { tiles } = genTerrain(siteDef(p, site));
        expect(Array.from(tiles).filter((t) => t === T.VAULT).length).toBe(1);
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(3);
    // and nowhere else
    const p = worlds[0], plain = siteAt(p, 5, 30) ?? siteAt(p, 60, 30)!;
    if (!plain.city) expect(Array.from(genTerrain(siteDef(p, plain)).tiles).includes(T.VAULT)).toBe(false);
  });
  test('giant worms live only in harsh worlds, and never in the home system', () => {
    expect(genSystem(gal[0]).planets.every((p) => !p.worms)).toBe(true);
    expect(worlds.filter((p) => p.type === 'garden' || p.type === 'toxic').every((p) => !p.worms)).toBe(true);
    expect(worlds.some((p) => p.worms > 0)).toBe(true);
  });
});

describe('what a crew skill is good for', () => {
  // (the line under the crew cards: two rows of 69 letters in a wide panel, three of 41 in the narrowest)
  const rows = (s: string, max: number) => { let n = 1, len = 0; for (const w of s.split(' ')) { if (len + w.length + (len ? 1 : 0) > max) { n++; len = w.length; } else len += w.length + (len ? 1 : 0); } return n; };
  test('every skill has a line, and the line fits under the cards', async () => {
    const { SKILLS, SKILL_DESC, SKILL_NAME } = await import('../src/data');
    for (const s of SKILLS) {
      expect(SKILL_DESC[s].startsWith(SKILL_NAME[s] + ': '), s).toBe(true);
      expect(rows(SKILL_DESC[s], 69), s).toBeLessThanOrEqual(2);
      expect(rows(SKILL_DESC[s], 41), s).toBeLessThanOrEqual(3);
    }
  });
});

describe('engines, the lamp and carried gear', () => {
  test('a better engine warps out of a fight sooner', async () => {
    const { warpTime } = await import('../src/state');
    const st = newGame('WARP');
    const times = [1, 2, 3, 4].map((e) => { st.ship.parts.engine = e; return warpTime(st); });
    expect(times).toEqual([10, 8.5, 7, 5.5]);
  });

  test('an engineer at the engines counts, and only there', async () => {
    const { postSkill } = await import('../src/state');
    const st = newGame('POST');
    st.crew[0].skills.engineer = 3; st.crew[0].job = 'helm';
    expect(postSkill(st, 'engines', 'engineer')).toBe(0);
    st.crew[0].job = 'engines';
    expect(postSkill(st, 'engines', 'engineer')).toBe(3);
  });

  test('the lamp starts at two squares and grows with the suit and with light stones', async () => {
    const { lampRange } = await import('../src/state');
    const st = newGame('LAMP');
    const reach = [1, 2, 3, 4].map((v) => { st.ship.parts.suit = v; return lampRange(st); });
    expect(reach[0]).toBe(2);
    for (let i = 1; i < 4; i++) expect(reach[i]).toBeGreaterThan(reach[i - 1]);
    st.ship.parts.suit = 1; st.lamp = 1;
    expect(lampRange(st)).toBe(3);
  });

  test('gear is counted, capped, and a save without any still reads as none', async () => {
    const { addGear, gearOf } = await import('../src/state');
    const { MAX_GEAR, GEAR, GEAR_IDS } = await import('../src/data');
    const st = JSON.parse(JSON.stringify(newGame('GEAR')));
    delete st.gear; delete st.lamp;
    for (const id of GEAR_IDS) { expect(gearOf(st, id)).toBe(0); expect(GEAR[id].price).toBeGreaterThan(0); }
    expect(addGear(st, 'ultralight', 2)).toBe(true);
    expect(gearOf(st, 'ultralight')).toBe(2);
    expect(addGear(st, 'ultralight', 20)).toBe(true);
    expect(gearOf(st, 'ultralight')).toBe(MAX_GEAR);
    expect(addGear(st, 'ultralight')).toBe(false);
  });
});

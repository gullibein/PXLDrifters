// Encounter framework: an event is a little graph of text nodes with choices. Choices can
// run skill checks against the crew, hand out loot, or start a ship battle.
import { RNG } from './core/rng';
import { sfx } from './core/audio';
import { game, push, setRoot, save } from './game';
import { Skill, SKILLS, SKILL_NAME, ResId, RES, RES_IDS, crewName, ALIEN_TECH, WEAPONS, GADGETS, AUGMENTS, MAX_WEAPONS } from './data';
import { addCargo, addGear, bestSkill, giveXp, maxFuel, maxHull, shipCrew, Crew } from './state';
import { planetPos } from './gen';
import { spaceMode, orbitBody, ambush } from './modes/space';
import { dialog } from './modes/screens';

/** cancel = the walk-away choice: pressing Esc picks it. A node with a single choice is closed by Esc too. */
export interface Choice { label: string; off?: boolean; cancel?: boolean; go: () => EvNode | null | void }
export interface EvNode { title: string; text: string; choices: Choice[] }

// Every skill check leaves a one-line note saying which skill was tried and whether it worked.
let lastCheck = '';
const note = () => { const n = lastCheck; lastCheck = ''; return n ? '\n' + n : ''; };
const end = (title: string, text: string, after?: () => void): EvNode => ({ title, text: text + note(), choices: [{ label: 'OK', go: () => { after?.(); return null; } }] });
const d6 = () => 1 + Math.floor(Math.random() * 6);
/** d6 + best matching skill aboard vs a difficulty. Whoever tried learns from it. */
function check(skill: Skill, diff: number): boolean {
  const st = game.st, best = bestSkill(st, skill);
  const who = shipCrew(st).find((c) => c.skills[skill] === best);
  if (who && giveXp(who, 12)) sfx('good');
  const roll = d6(), ok = roll + best >= diff;
  lastCheck = `${SKILL_NAME[skill]} CHECK ${ok ? 'PASSED' : 'FAILED'}!`; // (the dialog shows this line in green or orange)
  return ok;
}
function give(res: ResId, n: number): string {
  const got = addCargo(game.st, res, n);
  return got ? `+${got} ${RES[res].name}` : `(NO ROOM FOR ${RES[res].name})`;
}
function credits(n: number): string {
  game.st.credits += n;
  return `+${n} CREDITS`;
}
function hurt(n: number): string {
  game.st.ship.hull = Math.max(1, game.st.ship.hull - n);
  return `HULL -${n}`;
}

export function wreckEvent(seed: number): EvNode {
  const r = new RNG(seed), st = game.st;
  const kind = r.int(0, 2);
  if (kind === 0)
    return {
      title: 'DRIFTING HAULER',
      text: 'A cracked cargo hauler tumbles slowly in the dark. Its hold is still sealed. Something inside is ticking.',
      choices: [
        { label: 'CUT INTO THE HOLD (ENGINEER)', go: () => check('engineer', 5)
          ? (sfx('good'), end('JACKPOT', `Your engineer pops the hold like a snack box. ${give('scrap', r.int(4, 7))}, ${give('titanium', r.int(1, 3))}, ${credits(r.int(30, 70))}.`))
          : (sfx('bad'), end('IT EXPLODED', `The ticking was a leaking fuel cell, and cutting in set it off. ${hurt(2)}. You grab what floats past: ${give('scrap', 2)}.`)) },
        { label: 'JUST STRIP THE OUTER HULL', go: () => end('SALVAGE', `Slow, safe, boring. ${give('scrap', r.int(2, 4))}.`) },
        { label: 'LEAVE IT', cancel: true, go: () => null },
      ],
    };
  if (kind === 1)
    return {
      title: 'SLEEPER POD',
      text: 'A frosty escape pod blinks a sleepy green light. Someone - or something - is curled up inside.',
      choices: [
        { label: 'WAKE THEM UP (SCIENCE)', go: () => {
          if (check('science', 5) && st.crew.length < 8) {
            const skills = {} as Record<Skill, number>;
            for (const s of SKILLS) skills[s] = r.int(0, 2);
            skills[r.pick(SKILLS)] = 3;
            const c = { id: st.nextId++, name: crewName(r), species: r.int(0, 3), hue: r.int(0, 19), skills, hp: 100, xp: 0, level: 1, loc: 'ship', job: '' };
            st.crew.push(c);
            st.stats.hires++;
            sfx('good');
            return end('NEW FRIEND', `${c.name} yawns, stretches, and asks what year it is. They would love to join your crew!`);
          }
          sfx('bad');
          return end('NOT A PERSON', `Waking it failed: inside was an angry space barnacle, which bit the ship. ${hurt(2)}. It left some slime behind: ${give('bio', 2)}.`);
        } },
        { label: 'TOW THE POD TO A SALVAGE BUOY', go: () => end('FINDERS FEE', `The salvage guild pays a finder's fee. ${credits(60)}.`) },
        { label: 'LEAVE IT', cancel: true, go: () => null },
      ],
    };
  return {
    title: 'SILENT PROBE',
    text: 'An ancient probe covered in spiral markings. Its data core still hums with a patient, old light.',
    choices: [
      { label: 'DECODE THE CORE (SCIENCE)', go: () => {
        if (check('science', 6)) { st.blueprints++; sfx('good'); return end('ANCIENT BLUEPRINT', 'The core unfolds into a blueprint! Your next shipyard upgrade costs no credits.'); }
        return end('DECODING FAILED', `The data core burns out before you can read it. You sell the empty casing. ${credits(35)}.`);
      } },
      { label: 'TAKE IT APART FOR PARTS', go: () => end('PARTS', `${give('scrap', 3)}, ${give('copper', 2)}.`) },
      { label: 'LEAVE IT', cancel: true, go: () => null },
    ],
  };
}

/** A pirate hails you. peace() = they leave you alone for a while; fight(first) = it is on (first: they shoot first). */
export function pirateEvent(level: number, peace: () => void, fight: (first: boolean) => void): EvNode {
  const st = game.st, toll = 40 + level * 40;
  return {
    title: 'PIRATES!',
    text: `A spiky ship locks on. "Hand over ${toll} credits, tiny captain, and nobody gets poked."`,
    choices: [
      { label: `PAY ${toll} CREDITS`, off: st.credits < toll, go: () => { st.credits -= toll; peace(); return end('ROBBED', 'They take the credits and zoom off cackling.'); } },
      { label: 'FIGHT!', go: () => { fight(false); return null; } },
      { label: 'BLUFF: "WE HAVE SPACE PLAGUE" (SCIENCE)', go: () => {
        if (check('science', 6)) { peace(); return end('IT WORKED', 'They back away very, very quickly.'); }
        return { title: 'BLUFF FAILED', text: 'They scan your ship and find no plague. Now they are angry, and they get the first shot.' + note(), choices: [{ label: 'FIGHT!', go: () => { fight(true); return null; } }] };
      } },
    ],
  };
}

/** Maybe something happens when you arrive in a new system. */
export function jumpEvent(): EvNode | null {
  const st = game.st, danger = game.sys.def.danger, roll = Math.random();
  if (roll > 0.45) return null;
  if (roll < 0.15)
    return {
      title: 'DISTRESS CALL',
      text: 'A tiny freighter drifts without power. "Please! Just a splash of fuel and we can make it home!"',
      choices: [
        { label: 'GIVE THEM 2 FUEL', off: st.ship.fuel < 3, go: () => {
          st.ship.fuel -= 2;
          if (danger > 0 && Math.random() < 0.25) return { title: 'IT IS A TRAP', text: 'The freighter was bait. Pirates attack, and they get the first shot.', choices: [{ label: 'FIGHT!', go: () => { ambush(danger); return null; } }] };
          return end('THANK YOU!', `They insist on paying you back. ${credits(90 + danger * 40)}, ${give('crystal', 1)}.`);
        } },
        { label: 'FLY ON', cancel: true, go: () => null },
      ],
    };
  if (roll < 0.3)
    return {
      title: 'WANDERING MERCHANT',
      text: 'A patchwork trade pod pulls alongside. A cheerful Gloop waves three arms. "Deals! Mysteries! Fuel!"',
      choices: [
        { label: 'BUY 3 FUEL (30 CREDITS)', off: st.credits < 30 || st.ship.fuel >= maxFuel(st), go: () => { st.credits -= 30; st.ship.fuel = Math.min(maxFuel(st), st.ship.fuel + 3); return end('FUEL', 'Glug glug glug.'); } },
        { label: 'BUY A MYSTERY CRATE (80 CREDITS)', off: st.credits < 80, go: () => {
          st.credits -= 80;
          const got = [() => give('crystal', 2), () => give('uranium', 3), () => give('relic', 1), () => give('scrap', 5), () => give('food', 8)][Math.floor(Math.random() * 5)]();
          return end('MYSTERY CRATE', `You shake it. You open it. ${got}!`);
        } },
        { label: 'NO THANKS', cancel: true, go: () => null },
      ],
    };
  return {
    title: 'SHIMMERING RIFT',
    text: 'Space ripples ahead like a heat haze. Your instruments are making noises you have never heard before.',
    choices: [
      { label: 'SCAN IT CAREFULLY (SCIENCE)', go: () => {
        if (check('science', 6)) { for (const c of shipCrew(st)) giveXp(c, 25); return end('SCAN WORKED', `You record the rift safely. The whole crew gains experience, and the data sells well. ${credits(40)}.`); }
        return end('SCAN FAILED', `The scan goes wrong: a burst of energy from the rift overloads your sensors and damages the ship. ${hurt(2)}.`);
      } },
      { label: 'SURF THE EDGE (PILOT)', go: () => {
        if (check('pilot', 6)) { st.ship.fuel = maxFuel(st); return end('GREAT FLYING', 'You skim the edge of the rift and scoop up its energy. Your fuel tank is now full.'); }
        return end('ROUGH RIDE', `You hit the rift at the wrong angle and it batters the ship. ${hurt(3)}.`);
      } },
      { label: 'GO AROUND', cancel: true, go: () => null },
    ],
  };
}

export function relicEvent(consume: () => void): EvNode {
  return {
    title: 'ANCIENT RELIC',
    text: 'You pry a humming golden relic out of the rock. It is warm. It might be valuable to a collector... or to science.',
    choices: [
      { label: 'STUDY IT NOW (SCIENCE)', go: () => {
        consume();
        if (check('science', 5)) { game.st.blueprints++; sfx('good'); return end('BLUEPRINT!', 'The relic projects a glowing blueprint. Your next shipyard upgrade costs no credits!'); }
        return end('STUDY FAILED', 'The relic crumbles into dust while you examine it. It is gone.');
      } },
      { label: 'KEEP IT TO SELL', cancel: true, go: () => null },
    ],
  };
}

// ---- what the old ones left in their ruins. A golden relic in the wall of a ruin is not always a relic: which it
// is depends on where it lies (so the same one is the same thing every time), and shows only when it is dug out.
export type RuinFind = 'relic' | 'lamp' | 'cell' | 'stone' | 'cache' | 'map' | 'sleeper';
const FIND_ODDS: [RuinFind, number][] = [['relic', 3], ['lamp', 1.3], ['cell', 1.3], ['stone', 1.5], ['cache', 1.5], ['map', 1.5], ['sleeper', 0.9]];
/** which find lies at a square of a planet (`roll` in 0..1 is fixed for the square) */
export function ruinKind(roll: number): RuinFind {
  const st = game.st, odds = FIND_ODDS.filter(([k]) => !(k === 'lamp' && (st.lamp ?? 0) >= 2)); // (two light stones are all a lamp can take)
  let at = roll * odds.reduce((n, o) => n + o[1], 0);
  for (const [k, w] of odds) if ((at -= w) < 0) return k;
  return 'relic';
}
/**
 * Something other than a relic has come out of the wall. `who` dug it out; `reveal` shows the ground far around
 * through the dark (the map stone).
 */
export function ruinFind(kind: RuinFind, who: Crew, reveal: () => void, seed: number): EvNode {
  const st = game.st;
  sfx('good');
  if (kind === 'lamp') {
    st.lamp = (st.lamp ?? 0) + 1;
    return end('LIGHT STONE', 'Not gold: a smooth stone that glows from inside, and brighter when you hold it. It clips into the lamp on your helmet as if it was made for it. The lamp reaches a square further, for good.');
  }
  if (kind === 'cell') {
    st.ship.fuel = maxFuel(st); st.landerFuel = 100;
    return end('POWER CELL', 'A heavy cylinder, still humming after all this time. The lander drinks from it and sends the rest up to the ship: both tanks are full.');
  }
  if (kind === 'stone') {
    const need = 40 + who.level * 30 - who.xp;
    giveXp(who, need);
    return end('TEACHING STONE', `${who.name} touches the carvings and stands very still for a minute, then blinks. "I know how they did it," ${who.name} says. ${who.name} is now level ${who.level}.`);
  }
  if (kind === 'cache') {
    const a = addGear(st, 'ultralight', 2), b = addGear(st, 'sonic', 1);
    return end('SURVEY CACHE', a || b ? 'A sealed case of tools, left by someone who meant to come back. Most are past guessing at, but two flares and a ground sensor work like new. They are in your gear (G).' : 'A sealed case of old survey tools. You carry all the gear you can already, so you take the case itself: it will sell.', a || b ? undefined : () => { st.credits += 150; });
  }
  if (kind === 'map') {
    reveal();
    return end('MAP STONE', 'A flat stone, cut with lines too fine to follow. When you turn it to the light, it answers: for a moment you see the ground around you as the old ones knew it. Every seam of ore for a long way round now shows through the dark.');
  }
  if (kind === 'sleeper') {
    if (st.crew.length >= 8) { st.credits += 200; return end('EMPTY POD', 'A sleeping pod, open and long empty. Whoever lay here walked away. The fittings are worth 200 credits to a collector.'); }
    const r = new RNG(seed), skills = {} as Record<Skill, number>;
    for (const s of SKILLS) skills[s] = r.int(0, 2);
    skills.science = 4;
    const c = { id: st.nextId++, name: crewName(r), species: r.int(1, 3), hue: r.int(0, 19), skills, hp: 100, xp: 0, level: 2, loc: 'ship', job: '' };
    st.crew.push(c); st.stats.hires++;
    return end('THE SLEEPER', `Behind the stone is a pod, and in the pod someone is breathing. ${c.name} wakes slowly, looks at your suit with great interest, and asks to come along. ${c.name} knows a great deal of science, and waits for you aboard the ship.`);
  }
  return end('ANCIENT RELIC', 'A humming golden relic.');
}

/**
 * A sealed vault in the remains of an alien city has been cut open. Sometimes there is old technology in it
 * that no station sells (which one is settled by the place, and it is never one the ship already has);
 * otherwise a hoard of relics. `relics(n)` puts that many in the explorer's backpack.
 */
export function vaultEvent(seed: number, relics: (n: number) => void): EvNode {
  const st = game.st, r = new RNG(seed + 777);
  const fresh = ALIEN_TECH.filter((t) => t.kind === 'weapon' ? !st.weapons.includes(t.id) && st.weapons.length < MAX_WEAPONS : t.kind === 'gadget' ? !st.gadgets.includes(t.id) : !st.augments.includes(t.id));
  const tech = fresh.length && r.chance(0.6) ? fresh[r.int(0, fresh.length - 1)] : null;
  sfx('good');
  if (!tech) {
    const n = r.int(2, 4);
    return {
      title: 'ALIEN VAULT',
      text: `The seal gives way. Whatever machine stood in here went to dust long ago, but the niches along the walls still hold ${n} golden relics.`,
      choices: [{ label: 'TAKE THE RELICS', go: () => { relics(n); save(); return null; } }],
    };
  }
  const item = tech.kind === 'weapon' ? WEAPONS[tech.id] : tech.kind === 'gadget' ? GADGETS[tech.id] : AUGMENTS[tech.id];
  const what = tech.kind === 'weapon' ? 'A weapon for the ship: arm it on the Ship Control Panel.' : tech.kind === 'gadget' ? 'A maneuver device for the ship: fit it on the Ship Control Panel.' : 'A shield augment. It is fitted as soon as it is aboard.';
  return {
    title: 'ALIEN VAULT',
    text: `The seal gives way. Inside, still humming after all this time, is a machine nobody makes any more: the ${item.name}. ${what}`,
    choices: [{ label: 'SEND IT UP TO THE SHIP', go: () => {
      if (tech.kind === 'weapon') st.weapons.push(tech.id);
      else if (tech.kind === 'gadget') { st.gadgets.push(tech.id); st.gadget ??= tech.id; }
      else st.augments.push(tech.id);
      save();
      return end('OLD TECHNOLOGY: ' + item.name, item.desc.replace(/^ALIEN\. /, '') + '. No station sells these.');
    } }],
  };
}

/** No permadeath: a tow drone drags you home, for a price. */
export function shipLost(why: string) {
  const st = game.st;
  st.ship.hull = Math.ceil(maxHull(st) / 2);
  st.credits = Math.floor(st.credits * 0.8);
  for (const k of RES_IDS) st.cargo[k] = Math.floor((st.cargo[k] ?? 0) / 2);
  st.landed = null;
  orbitBody(game.sys.station ? 'station' : 'planet', 0); // towed into orbit round the station
  for (const c of shipCrew(st)) c.hp = Math.max(c.hp, 50);
  sfx('bad');
  setRoot(spaceMode);
  push(dialog(end('TOWED HOME', `${why} A rescue drone tows you to safety and helps itself to half your cargo and 20% of your credits as a fee.`)));
  save();
}

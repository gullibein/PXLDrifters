// The alien bestiary: twelve body plans, two looks each, two animation frames per look.
// Pure data (no DOM) so generation, behaviour, art and tests all read the same thing.
//
// Pixel key: 1 = the species' main colour, 2 = its second colour, e = eye (white, or yellow
// on hostile species), k = pupil, o = glow (mouths, embers). Drawn facing right.

export type AlienKind = 'hopper' | 'grazer' | 'herd' | 'flyer' | 'spitter' | 'climber' | 'dropper' | 'burrower' | 'oreeater' | 'drake' | 'swimmer' | 'lavaling';
/** where a species lives: open ground, caves, seas and lakes, or pools of lava */
export type AlienZone = 'surface' | 'cave' | 'sea' | 'lava';
export interface AlienLook { f0: string[]; f1: string[] }
export interface AlienSpec {
  /** what it does, in a few words (documents the design) */
  does: string;
  /** what a group of them is called on the landing banner */
  plural: string;
  names: string[];
  looks: AlienLook[];
}

/** Build the second frame by swapping the last rows (the legs / wings) of the first. */
const legs = (body: string[], a: string[], b: string[]): AlienLook => ({ f0: [...body, ...a], f1: [...body, ...b] });

export const ALIENS: Record<AlienKind, AlienSpec> = {
  hopper: {
    does: 'bounces across open ground in arcs',
    plural: 'HOPPERS',
    names: ['HOPPER', 'BOUNCER', 'SPRINGTAIL', 'POGO'],
    looks: [
      {
        f0: ['2.....2..', '.2...2...', '.2...2...', '..11111..', '.1ek1ek1.', '.1111111.', '.1111111.', '..22.22..', '.22...22.'],
        f1: ['2.....2..', '.2...2...', '..11111..', '.1ek1ek1.', '.1111111.', '.1111111.', '..2...2..', '..2...2..', '..2...2..'],
      },
      {
        f0: ['.11111.', '1111111', '11eee11', '11ekk11', '11eee11', '.11111.', '..222..', '.22222.', '2222222'],
        f1: ['.11111.', '1111111', '11eee11', '11ekk11', '11eee11', '.11111.', '...2...', '...2...', '..222..'],
      },
    ],
  },
  grazer: {
    does: 'plods about nibbling plants; harmless',
    plural: 'GRAZERS',
    names: ['GRAZER', 'SHELLBACK', 'LONGNECK', 'MUNCHER'],
    looks: [
      legs(['...22222.....', '.222222222...', '22212221222..', '2222222222211', '22222222221ek', '.111111111111'], ['.11..11..11..', '.11..11..11..'], ['..11..11..11.', '..1...1...1..']),
      legs(['.........11.', '........11ek', '........111.', '........11..', '........11..', '..22222.11..', '.222222211..', '1222222211..', '.22222222...'], ['.2.2..2.2...', '.2.2..2.2...'], ['.2..2.2..2..', '2...2.2...2.']),
    ],
  },
  herd: {
    does: 'roams in a herd; zap one and they all stampede',
    plural: 'HERD BEASTS',
    names: ['WOOLBACK', 'HORNBEAST', 'TRUNDLER', 'STAMPER'],
    looks: [
      legs(['..........2..2', '...1111111.22.', '..111111111111', '.1111111111ek1', '.1111111111111', '.111111111111.', '.11111111111..'], ['..11.11.11.11.', '..11.11.11.11.', '..2..2..2..2..'], ['...11..11.11..', '..11..11...11.', '..2..2.....2..']),
      legs(['....22222....', '..222222222..', '.2222222221e.', '2222222221ek1', '2222222222..1', '2222222222..1'], ['.22.22.22....', '.22.22.22....', '.11.11.11....'], ['..22.22.22...', '.22..22..22..', '.11..11..11..']),
    ],
  },
  flyer: {
    does: 'flies in the open sky; never goes underground',
    plural: 'FLYERS',
    names: ['GLIDER', 'FLAPPER', 'SKYRAY', 'KITEWING'],
    looks: [
      {
        f0: ['.22.......22.', '..222...222..', '...2211122...', '....1111ek...', '....11111....', '.....111.....', '.............'],
        f1: ['.............', '....1111.....', '...11111ek...', '..222111222..', '.222.111.222.', '22.........22', '.............'],
      },
      {
        f0: ['......11......', '...11111111...', '1111111ek11111', '..111111111...', '.....22.......', '....2.........'],
        f1: ['......11......', '...11111111...', '.111111ek1111.', '11.1111111.11.', '1....22.....1.', '....2.........'],
      },
    ],
  },
  spitter: {
    does: 'a rooted plant-animal that lobs acid in an arc',
    plural: 'SPITTERS',
    names: ['SPITTER', 'LOBBER', 'SOURBULB', 'GOBWEED'],
    looks: [
      {
        f0: ['..11111..', '.1111111.', '11ek11111', '111111111', '.1111111.', '..11111..', '....2....', '.2..2..2.', '..2.2.2..', '...222...', '....2....'],
        f1: ['..11111..', '.1111111.', '11ek11ooo', '1111111oo', '.1111111.', '..11111..', '....2....', '.2..2..2.', '..2.2.2..', '...222...', '....2....'],
      },
      {
        f0: ['.1....1.', '11....11', '11111111', '1ek11ek1', '11111111', '.111111.', '..2222..', '...22...', '..2222..', '.222222.'],
        f1: ['.1.oo.1.', '11.oo.11', '11111111', '1ek11ek1', '11111111', '.111111.', '..2222..', '...22...', '..2222..', '.222222.'],
      },
    ],
  },
  climber: {
    does: 'clings to cave walls and ceilings and walks round corners',
    plural: 'CLIMBERS',
    names: ['SKITTER', 'WALLCREEP', 'CLINGER', 'SCUTTLE'],
    looks: [
      legs(['..2222...', '.22222111', '2222211ek', '.22221111'], ['1.1.1.1..', '1.1.1.1..'], ['.1.1.1.1.', '.1.1.1.1.']),
      legs(['.22.22.22.11', '2222222221ek', '222222222111'], ['1.1.1.1.1.1.', '1.1.1.1.1.1.'], ['.1.1.1.1.1.1', '.1.1.1.1.1.1']),
    ],
  },
  dropper: {
    does: 'hangs from a cave ceiling and drops on whatever walks beneath',
    plural: 'DROPPERS',
    names: ['DROPPER', 'PLUMMET', 'THREADFANG', 'HANGJAW'],
    looks: [
      {
        f0: ['2.2...2.2', '.2.2.2.2.', '..11111..', '.1111111.', '.1ek1ek1.', '.1111111.', '..11111..', '...222...'],
        f1: ['2.......2', '.2.....2.', '2.11111.2', '.1111111.', '.1ek1ek1.', '.1111111.', '..11111..', '...2.2...'],
      },
      {
        f0: ['..222..', '..222..', '.11111.', '1111111', '1ek1ek1', '1111111', '.11111.', '..111..', '...1...'],
        f1: ['..222..', '.11111.', '1111111', '1ek1ek1', '1111111', '1.111.1', '1..1..1', '2.....2', '.......'],
      },
    ],
  },
  burrower: {
    does: 'digs its own tunnels through soil and soft rock',
    plural: 'BURROWERS',
    names: ['BURROWER', 'DIGGER', 'TUNNELER', 'GRUBBER'],
    looks: [
      legs(['...11111...', '..1111111..', '.111111ek1.', '11111111122', '11111111122', '.111111111.'], ['.2.2..2.2..'], ['2.2..2.2...']),
      legs(['..222222..', '.22122122.', '2212212211', '22122122ek', '.11111111.'], ['1.1.1.1.1.'], ['.1.1.1.1..']),
    ],
  },
  oreeater: {
    does: 'chews through mineral veins; get to the ore first, or get it back',
    plural: 'ORE EATERS',
    names: ['ORE EATER', 'ROCKJAW', 'VEINGRUB', 'GRINDER'],
    looks: [
      {
        f0: ['...222222...', '..22222222..', '.2212212221.', '2222222221ek', '222222222111', '22222222211.', '.2..2..2.11.', '.2..2..2....'],
        f1: ['...222222...', '..22222222..', '.2212212221.', '2222222221ek', '2222222221..', '22222222211.', '..2..2..211.', '..2..2..2...'],
      },
      {
        f0: ['...2.2.....', '..22222....', '.2221222...', '22212122.11', '222222221ek', '22222222111', '11111111111', '...........'],
        f1: ['..2...2....', '..22222....', '.2221222...', '22212122.1.', '222222221ek', '22222222111', '.1111111111', '...........'],
      },
    ],
  },
  drake: {
    does: 'breathes a jet of fire at anything that comes close',
    plural: 'FIRE DRAKES',
    names: ['FIREBELLY', 'EMBER DRAKE', 'SCORCHER', 'CINDERMAW'],
    looks: [
      legs(['..........22..', '.........1111.', '2.......11ek11', '12......111111', '.12...1111111o', '..111111111...', '..11111111....'], ['..2..2..2..2..', '..2..2..2..2..'], ['...2..2..2..2.', '..2..2..2..2..']),
      legs(['...2..2....', '..1111111..', '.11111ek11.', '1111111111o', '11111111111', '111111111..'], ['.22....22..', '222...222..'], ['.22....22..', '.22....22..']),
    ],
  },
  swimmer: {
    does: 'lives in seas and lakes; only bothers you when you swim',
    plural: 'SWIMMERS',
    names: ['FINBACK', 'PUFFER', 'DARTFISH', 'SNAPPER'],
    looks: [
      {
        f0: ['2....111...', '22.1111111.', '2211111ek11', '22111111111', '22.1111111.', '2....111...'],
        f1: ['.....111...', '2..1111111.', '2211111ek11', '22111111111', '2..1111111.', '.....111...'],
      },
      {
        f0: ['..2.2.2..', '.1111111.', '211111ek1', '.11111111', '211111111', '.1111111.', '..2.2.2..', '.........'],
        f1: ['.2.2.2.2.', '.1111111.', '211111ek1', '111111111', '211111111', '.1111111.', '.2.2.2.2.', '.........'],
      },
    ],
  },
  lavaling: {
    does: 'lurks in lava and leaps out at anything nearby',
    plural: 'LAVALINGS',
    names: ['LAVALING', 'MAGMITE', 'EMBERJAW', 'CINDERLING'],
    looks: [
      {
        f0: ['...o.....', '..oo.o...', '.o1111o..', '.111111..', '11ek1ek1.', '11111111.', '.111111..', '..1111...'],
        f1: ['.....o...', '..o.oo...', '..o1111o.', '.111111..', '11ek1ek1.', '11111111.', '.111111..', '.11..11..'],
      },
      {
        f0: ['..o..o..', '.oo11oo.', '.111111.', '1ek11ek1', '11111111', '11oooo11', '.111111.', '..1..1..'],
        f1: ['.o....o.', '.oo11oo.', '.111111.', '1ek11ek1', '11111111', '11o22o11', '.111111.', '.1....1.'],
      },
    ],
  },
};
export const ALIEN_KINDS = Object.keys(ALIENS) as AlienKind[];

/** Sprite size in pixels of one look. */
export function alienSize(kind: AlienKind, look: number): { w: number; h: number } {
  const l = ALIENS[kind].looks[look % ALIENS[kind].looks.length];
  return { w: l.f0[0].length, h: l.f0.length };
}

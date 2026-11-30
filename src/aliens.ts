// The alien bestiary: six body plans, two looks each, two animation frames per look.
// Pure data (no DOM) so generation, behaviour, art and tests all read the same thing.
//
// Pixel key: 1 = the species' main colour, 2 = its second colour, e = eye (white, or yellow
// on hostile species), k = pupil, o = glowing mouth. Every creature is drawn facing right.

export type AlienKind = 'hopper' | 'grazer' | 'climber' | 'burrower' | 'drake' | 'flyer';
export interface AlienLook { f0: string[]; f1: string[] }
export interface AlienSpec {
  /** what it does, in a few words (shown nowhere yet; documents the design) */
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
  climber: {
    does: 'clings to cave walls and ceilings and walks round corners',
    plural: 'CLIMBERS',
    names: ['SKITTER', 'WALLCREEP', 'CLINGER', 'SCUTTLE'],
    looks: [
      legs(['..2222...', '.22222111', '2222211ek', '.22221111'], ['1.1.1.1..', '1.1.1.1..'], ['.1.1.1.1.', '.1.1.1.1.']),
      legs(['.22.22.22.11', '2222222221ek', '222222222111'], ['1.1.1.1.1.1.', '1.1.1.1.1.1.'], ['.1.1.1.1.1.1', '.1.1.1.1.1.1']),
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
  drake: {
    does: 'breathes a jet of fire at anything that comes close',
    plural: 'FIRE DRAKES',
    names: ['FIREBELLY', 'EMBER DRAKE', 'SCORCHER', 'CINDERMAW'],
    looks: [
      legs(['..........22..', '.........1111.', '2.......11ek11', '12......111111', '.12...1111111o', '..111111111...', '..11111111....'], ['..2..2..2..2..', '..2..2..2..2..'], ['...2..2..2..2.', '..2..2..2..2..']),
      legs(['...2..2....', '..1111111..', '.11111ek11.', '1111111111o', '11111111111', '111111111..'], ['.22....22..', '222...222..'], ['.22....22..', '.22....22..']),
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
};
export const ALIEN_KINDS = Object.keys(ALIENS) as AlienKind[];

/** Sprite size in pixels of one look. */
export function alienSize(kind: AlienKind, look: number): { w: number; h: number } {
  const l = ALIENS[kind].looks[look % ALIENS[kind].looks.length];
  return { w: l.f0[0].length, h: l.f0.length };
}

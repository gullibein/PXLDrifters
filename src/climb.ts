// How a wall-climbing alien finds its way: pure logic, so it can be tested on small grids.
//
// A climber lives in an open tile (tx, ty). It heads in direction d and holds on to the
// solid tile at (tx, ty) + n. It only ever moves into a tile that has been checked to be
// open, and only while it still has something to hold - so it cannot walk through ground
// and does not let go at a corner.

export interface Climber { tx: number; ty: number; dx: number; dy: number; nx: number; ny: number }
export type Probe = (tx: number, ty: number) => boolean;

/** minus, without ever producing a negative zero */
const neg = (v: number) => (v === 0 ? 0 : -v);

/**
 * Called when the climber is standing in a tile and needs its next step.
 * `solid` = something it can hold; `pass` = an open tile it may enter (not solid, not lava or water).
 *  'go'   - (dx, dy) now points at an open tile it can walk into
 *  'fall' - nothing left to hold on to
 *  'wait' - boxed in for now
 */
export function climbStep(c: Climber, solid: Probe, pass: Probe): 'go' | 'fall' | 'wait' {
  for (let k = 0; k < 6; k++) {
    if (!solid(c.tx + c.nx, c.ty + c.ny)) {
      // The surface it was following has ended under it.
      if (solid(c.tx - c.dx + c.nx, c.ty - c.dy + c.ny)) {
        // It walked off the edge of a block: the block is now diagonally behind. Turn round
        // the corner onto the block's next face (wall -> top, top -> wall, and so on).
        const dx = c.dx, dy = c.dy;
        c.dx = c.nx; c.dy = c.ny; c.nx = neg(dx); c.ny = neg(dy);
        if (pass(c.tx + c.dx, c.ty + c.dy)) return 'go';
        // That face is closed off (lava, water, map edge): go back the way it came.
        c.nx = c.dx; c.ny = c.dy; c.dx = neg(dx); c.dy = neg(dy);
        return pass(c.tx + c.dx, c.ty + c.dy) ? 'go' : 'wait';
      }
      // The block itself is gone (dug away): grab a neighbouring block, or let go.
      const grab = [[0, 1], [1, 0], [-1, 0], [0, -1]].find(([mx, my]) => solid(c.tx + mx, c.ty + my));
      if (!grab) return 'fall';
      c.nx = grab[0]; c.ny = grab[1];
      const open = [[neg(c.ny), c.nx], [c.ny, neg(c.nx)]].find(([ax, ay]) => pass(c.tx + ax, c.ty + ay));
      if (!open) return 'wait';
      c.dx = open[0]; c.dy = open[1];
      continue; // check the new heading like any other
    }
    if (pass(c.tx + c.dx, c.ty + c.dy)) return 'go';
    if (solid(c.tx + c.dx, c.ty + c.dy)) {
      // A wall straight ahead: start climbing it. What was ahead becomes what it holds.
      const nx = c.nx, ny = c.ny;
      c.nx = c.dx; c.ny = c.dy; c.dx = neg(nx); c.dy = neg(ny);
      continue;
    }
    // Open but not somewhere it can go (lava, water, map edge): turn back.
    c.dx = neg(c.dx); c.dy = neg(c.dy);
    return pass(c.tx + c.dx, c.ty + c.dy) ? 'go' : 'wait';
  }
  return 'wait';
}

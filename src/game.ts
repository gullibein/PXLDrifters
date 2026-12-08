// Shared runtime: current save, the generated galaxy, the mode stack and toasts.
import { SystemDef, SystemFull, genGalaxy, genSystem, defaultCell, siteKey } from './gen';
import { GameState, saveGame, checkObjective, maxFuel, fixLoadout } from './state';
import { sfx } from './core/audio';
import { PART_IDS, OBJECTIVES } from './data';
import { PAL } from './core/gfx';

export interface Mode {
  overlay?: boolean; // draw the mode underneath first
  enter?(): void;
  resume?(): void;
  update(dt: number): void;
  draw(): void;
  /** Can the game be paused here? (Not while the screen has something of its own for ESC to close.) */
  canPause?(): boolean;
  /** which page of the help belongs to this screen */
  help?: string;
  /** the music for this screen: 'space', 'battle', 'planet', 'dark' or 'danger' (see music.ts), or '' for none. A screen that does not say plays what the one under it plays. */
  music?: string;
}

export const game = {
  st: null as unknown as GameState,
  galaxy: [] as SystemDef[],
  sys: null as unknown as SystemFull,
  stack: [] as Mode[],
  toasts: [] as { msg: string; t: number; color: string }[],
  storageOk: true,
  dbg: {} as Record<string, unknown>, // hooks for automated play-tests only
  /** a screen with something of its own along the bottom sets this each frame: the line the toasts stack up from */
  toastBase: 0,
};

export function push(m: Mode) {
  game.stack.push(m);
  m.enter?.();
}
export function pop() {
  game.stack.pop();
  game.stack[game.stack.length - 1]?.resume?.();
}
/** Remove a specific mode wherever it sits (dialogs close themselves this way). */
export function removeMode(m: Mode) {
  const i = game.stack.indexOf(m);
  if (i < 0) return;
  const wasTop = i === game.stack.length - 1;
  game.stack.splice(i, 1);
  if (wasTop) game.stack[game.stack.length - 1]?.resume?.();
}
export function setRoot(m: Mode) {
  game.stack = [m];
  m.enter?.();
}
const lastShown = new Map<string, number>();
/** every = minimum seconds before the same message may be shown again (for things the player keeps bumping into). */
export function toast(msg: string, color: string = PAL.w, every = 0) {
  if (game.toasts.some((t) => t.msg === msg)) return;
  const now = performance.now() / 1000;
  if (every && now - (lastShown.get(msg) ?? -1e9) < every) return;
  lastShown.set(msg, now);
  game.toasts.push({ msg, t: 3.2, color });
  if (game.toasts.length > 4) game.toasts.shift();
}

export function startGame(st: GameState) {
  game.st = st;
  game.galaxy = genGalaxy(st.seed);
  for (const p of PART_IDS) st.ship.parts[p] ??= 1; // parts added since this save was made
  st.ship.fuel = Math.min(st.ship.fuel, maxFuel(st)); // (the tank may be smaller than it was)
  migrate(st);
  st.augments ??= [];
  fixLoadout(st);
  game.sys = genSystem(game.galaxy[st.sys]);
}
/** v1 saves predate planet maps and the bigger star systems: move old bases onto the map. */
function migrate(st: GameState) {
  if (st.v >= 2) return;
  for (const key of Object.keys(st.planets)) {
    if (key.includes('@')) continue;
    const [sysId, idx] = key.split(':').map(Number);
    const ps = st.planets[key];
    delete st.planets[key];
    const planet = game.galaxy[sysId] && genSystem(game.galaxy[sysId]).planets[idx];
    if (!planet || !planet.landable) continue;
    const [cx, cy] = defaultCell(planet), nk = siteKey(key, cx, cy);
    ps.legacy = true;
    st.planets[nk] = ps;
    for (const c of st.crew) if (c.loc === key) c.loc = nk;
    if (st.landed === key) st.landed = nk;
  }
  for (const k in st.sysSave) st.sysSave[k].ast = [];
  st.ship.x = st.ship.y = st.ship.vx = st.ship.vy = 0;
  st.objDone ??= [];
  st.lifeLog ??= [];
  st.orbit ??= null;
  st.augments ??= [];
  st.v = 2;
}
export function enterSystem(id: number) {
  game.st.sys = id;
  if (!game.st.visited.includes(id)) game.st.visited.push(id);
  game.sys = genSystem(game.galaxy[id]);
}
export function save() {
  if (game.st && !game.st.arena) game.storageOk = saveGame(game.st); // (a practice fight never touches the save)
}
export function progress() {
  if (checkObjective(game.st)) {
    if (game.st.arena) return;
    toast('OBJECTIVE DONE! +50 CREDITS', PAL.y);
    if (game.st.obj >= 0 && OBJECTIVES[game.st.obj]) toast('NEXT: ' + OBJECTIVES[game.st.obj], PAL.w);
    sfx('good');
  }
}

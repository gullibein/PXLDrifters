// Keyboard, mouse/touch pointer and on-screen touch buttons.
import { initAudio } from './audio';

export const keys: Record<string, boolean> = {};
const pressedSet = new Set<string>();
export const mouse = { x: 0, y: 0, down: false, clicked: false, moved: false, id: -1, inside: false };
/** kb = the last thing the player touched was the keyboard (so panels show a keyboard focus box). */
export const input = { kb: false };
export const touch = { on: false };

// ---- finger gestures on a touch screen
// A finger that lands on a button or panel is "ui" and plays no part in steering. The rest
// are gesture fingers: gest.n is how many are down, gest.pts where they are, and gest.dx/dy
// how far they have slid since the last frame (a swipe).
// (sx, sy) is where the finger came down; a screen may move it to follow a long swipe.
const fingers = new Map<number, { x: number; y: number; sx: number; sy: number; ui: boolean }>();
export const gest = { n: 0, dx: 0, dy: 0, pts: [] as { x: number; y: number; sx: number; sy: number }[] };
function syncGest() {
  gest.pts = [...fingers.values()].filter((f) => !f.ui);
  gest.n = gest.pts.length;
}
/** The finger that just pressed a button belongs to the interface, not to steering. */
export function consumeTouch() {
  const f = fingers.get(mouse.id);
  if (f && !f.ui) { f.ui = true; syncGest(); }
}

export function down(...codes: string[]): boolean {
  for (const c of codes) if (keys[c]) return true;
  return false;
}
export function pressed(...codes: string[]): boolean {
  for (const c of codes) if (pressedSet.has(c)) return true;
  return false;
}
export function endFrame() {
  pressedSet.clear();
  mouse.clicked = false;
  mouse.moved = false;
  gest.dx = gest.dy = 0;
}

export interface TouchBtn { x: number; y: number; w: number; h: number; code: string; label: string }
export let touchBtns: TouchBtn[] = [];
export function setTouchBtns(b: TouchBtn[]) {
  touchBtns = b;
}
const pointerCode = new Map<number, string>();

export function initInput(canvas: HTMLCanvasElement, view: { w: number; h: number }) {
  const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab']);
  window.addEventListener('keydown', (e) => {
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (!keys[e.code]) pressedSet.add(e.code);
    keys[e.code] = true;
    input.kb = true;
    initAudio();
  });
  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });
  window.addEventListener('blur', () => {
    for (const k in keys) keys[k] = false;
  });
  const pos = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width) * view.w, ny = ((e.clientY - r.top) / r.height) * view.h;
    if (Math.abs(nx - mouse.x) + Math.abs(ny - mouse.y) >= 1) { mouse.moved = true; input.kb = false; }
    if (e.pointerType === 'mouse') mouse.inside = true;
    mouse.x = nx;
    mouse.y = ny;
  };
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    canvas.focus();
    initAudio();
    pos(e);
    if (e.pointerType === 'touch') touch.on = true;
    if (touch.on) {
      for (const b of touchBtns)
        if (mouse.x >= b.x && mouse.x < b.x + b.w && mouse.y >= b.y && mouse.y < b.y + b.h) {
          pointerCode.set(e.pointerId, b.code);
          if (!keys[b.code]) pressedSet.add(b.code);
          keys[b.code] = true;
          return;
        }
    }
    if (e.pointerType === 'touch') {
      fingers.set(e.pointerId, { x: mouse.x, y: mouse.y, sx: mouse.x, sy: mouse.y, ui: false });
      mouse.id = e.pointerId;
    }
    mouse.down = true;
    mouse.clicked = true;
    input.kb = false;
    syncGest();
  });
  canvas.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (f) {
      // each finger keeps its own position: several can be down at once
      const r = canvas.getBoundingClientRect();
      const nx = ((e.clientX - r.left) / r.width) * view.w, ny = ((e.clientY - r.top) / r.height) * view.h;
      if (!f.ui) { gest.dx += nx - f.x; gest.dy += ny - f.y; }
      f.x = nx; f.y = ny;
      syncGest();
    }
    pos(e);
  });
  const up = (e: PointerEvent) => {
    const code = pointerCode.get(e.pointerId);
    if (code) {
      keys[code] = false;
      pointerCode.delete(e.pointerId);
    } else mouse.down = false;
    fingers.delete(e.pointerId);
    syncGest();
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') mouse.inside = true; });
  canvas.addEventListener('pointerleave', () => { mouse.inside = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  // iPhone Safari starts selecting the page, zooming or showing a menu on a long or double
  // press unless these are cancelled. (Pointer events, which the game uses, still arrive.)
  for (const ev of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange', 'dblclick'])
    canvas.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  document.addEventListener('selectstart', (e) => e.preventDefault());
}

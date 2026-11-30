// Keyboard, mouse/touch pointer and on-screen touch buttons.
import { initAudio } from './audio';

export const keys: Record<string, boolean> = {};
const pressedSet = new Set<string>();
export const mouse = { x: 0, y: 0, down: false, clicked: false, moved: false };
/** kb = the last thing the player touched was the keyboard (so panels show a keyboard focus box). */
export const input = { kb: false };
export const touch = { on: false };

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
    mouse.down = true;
    mouse.clicked = true;
    input.kb = false;
  });
  canvas.addEventListener('pointermove', pos);
  const up = (e: PointerEvent) => {
    const code = pointerCode.get(e.pointerId);
    if (code) {
      keys[code] = false;
      pointerCode.delete(e.pointerId);
    } else mouse.down = false;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
}

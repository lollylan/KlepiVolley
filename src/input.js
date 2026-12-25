// Tastatur, Gamepads und Finger. bits(spieler) liefert LEFT | RIGHT | JUMP.
import { JUMP, LEFT, RIGHT } from './simulation.js';

// Nach Tastenposition, damit es auf jeder Tastaturbelegung passt
const KEYS = [
  { KeyA: LEFT, KeyD: RIGHT, KeyW: JUMP },
  { ArrowLeft: LEFT, ArrowRight: RIGHT, ArrowUp: JUMP },
];

export function createInput() {
  const down = new Set();
  const touch = [new Map(), new Map()];
  let solo = true;
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, textarea, select, button, summary') && !document.body.classList.contains('playing')) return;
    if (e.code.startsWith('Arrow') || e.code === 'Space') { if (document.body.classList.contains('playing')) e.preventDefault(); }
    down.add(e.code);
  });
  addEventListener('keyup', (e) => down.delete(e.code));
  addEventListener('blur', () => { down.clear(); touch.forEach((m) => m.clear()); });

  const keyBits = (map) => Object.entries(map).reduce((bits, [code, bit]) => (down.has(code) ? bits | bit : bits), 0);
  const pads = () => [...(navigator.getGamepads?.() ?? [])].filter((p) => p?.connected);
  function padBits(pad) {
    if (!pad) return 0;
    const x = pad.axes[0] ?? 0;
    const on = (i) => pad.buttons[i]?.pressed;
    return (x < -0.35 || on(14) ? LEFT : 0) | (x > 0.35 || on(15) ? RIGHT : 0) | (on(0) || on(1) || on(2) || on(3) || on(12) ? JUMP : 0);
  }
  const touchBits = (i) => [...touch[i].values()].reduce((a, b) => a | b, 0);

  /** Finger dürfen zwischen links und rechts rutschen, deshalb zählt die Stelle und nicht das erste Ziel */
  function bindTouch(root) {
    const update = (e) => {
      const button = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-bit]');
      for (const m of touch) m.delete(e.pointerId);
      if (button && root.contains(button)) touch[+button.dataset.player].set(e.pointerId, +button.dataset.bit);
      for (const b of root.querySelectorAll('[data-bit]')) b.classList.toggle('on', !!(touchBits(+b.dataset.player) & +b.dataset.bit));
    };
    const end = (e) => { for (const m of touch) m.delete(e.pointerId); for (const b of root.querySelectorAll('[data-bit]')) b.classList.toggle('on', !!(touchBits(+b.dataset.player) & +b.dataset.bit)); };
    root.addEventListener('pointerdown', (e) => { e.preventDefault(); if (e.target.hasPointerCapture?.(e.pointerId)) e.target.releasePointerCapture(e.pointerId); update(e); });
    root.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') update(e); });
    for (const type of ['pointerup', 'pointercancel']) addEventListener(type, end);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  return {
    bindTouch,
    setSolo(value) { solo = value; },
    bits(player) {
      const list = pads();
      if (solo) return keyBits(KEYS[0]) | keyBits(KEYS[1]) | (down.has('Space') ? JUMP : 0) | list.reduce((b, p) => b | padBits(p), 0) | touchBits(0);
      // Zu zweit: Ein einzelnes Gamepad gehört dem rechten Spieler, bei zweien bekommt jeder eins
      const pad = list.length > 1 ? list[player] : player === 1 ? list[0] : null;
      return keyBits(KEYS[player]) | padBits(pad) | touchBits(player);
    },
    padPressed(button) { return pads().some((p) => p.buttons[button]?.pressed); },
  };
}

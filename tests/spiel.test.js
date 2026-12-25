import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, step, JUMP, RIGHT, LEFT, FIELD, BALL_R, NET_X, NET_TOP, copyState } from '../src/simulation.js';
import { createAI } from '../src/ai.js';

function match(a, b, options) {
  const s = createState(options);
  const ais = [createAI(0, a), createAI(1, b)];
  const rallies = [];
  const reasons = {};
  while (s.phase !== 'over' && s.tick < 75 * 60 * 40) {
    for (const e of step(s, ais.map((ai) => ai(s)))) if (e.type === 'point') { rallies.push(e.rally); reasons[e.reason] = (reasons[e.reason] ?? 0) + 1; }
    assert.ok(s.ball.x >= BALL_R - 1e-6 && s.ball.x <= FIELD - BALL_R + 1e-6, 'Ball bleibt im Feld');
    assert.ok(Number.isFinite(s.ball.y));
    assert.ok(s.players[0].x < NET_X && s.players[1].x > NET_X, 'niemand läuft durchs Netz');
  }
  return { s, reasons, mean: rallies.reduce((x, y) => x + y, 0) / rallies.length, minutes: s.tick / 75 / 60 };
}

test('Aufschlag: Der Ball schwebt, bis er berührt wird', () => {
  const s = createState();
  for (let i = 0; i < 100; i++) step(s, [0, 0]);
  assert.equal(s.phase, 'serve');
  assert.equal(s.ball.y, 300);
  for (let i = 0; i < 60 && s.phase === 'serve'; i++) step(s, [JUMP, 0]);
  assert.equal(s.phase, 'rally');
  assert.equal(s.touches[0], 1);
});

test('Boden gibt dem Gegner Punkt und Aufschlag', () => {
  const s = createState();
  Object.assign(s, { phase: 'rally' });
  Object.assign(s.ball, { x: 100, y: 60, vy: -5 });
  s.players[0].x = 350;
  step(s, [0, 0]); for (let i = 0; i < 10; i++) step(s, [0, 0]);
  assert.deepEqual(s.score, [0, 1]);
  assert.equal(s.server, 1);
});

test('Klassische Zählweise: nur wer aufschlägt, punktet', () => {
  const s = createState({ scoring: 'serve', server: 0 });
  s.phase = 'rally';
  Object.assign(s.ball, { x: 100, y: 40, vy: -5 });
  s.players[0].x = 350;
  for (let i = 0; i < 5; i++) step(s, [0, 0]);
  assert.deepEqual(s.score, [0, 0]);
  assert.equal(s.server, 1);
});

test('Vierte Berührung ist ein Fehler', () => {
  const s = createState();
  s.phase = 'rally'; s.touches[0] = 3; s.tick = 500;
  Object.assign(s.ball, { x: 200, y: 140, vy: -8 });
  const events = [];
  for (let i = 0; i < 5; i++) events.push(...step(s, [0, 0]));
  assert.equal(events.find((e) => e.type === 'point')?.reason, 'touches');
});

test('Sieg braucht zwei Punkte Vorsprung', () => {
  const lose = (s) => { s.phase = 'rally'; Object.assign(s.ball, { x: 100, y: 33, vx: 0, vy: -5 }); s.players[0].x = 350; step(s, [0, 0]); };
  const s = createState({ target: 15 });
  s.score = [14, 14]; lose(s);
  assert.deepEqual(s.score, [14, 15]); assert.equal(s.phase, 'point');
  lose(s);
  assert.equal(s.phase, 'over'); assert.equal(s.winner, 1);
});

test('Der Ball bleibt nicht auf der Netzspitze liegen', () => {
  const s = createState();
  s.phase = 'rally';
  Object.assign(s.ball, { x: NET_X, y: NET_TOP + 120, vx: 0, vy: 0 });
  for (let i = 0; i < 600 && s.phase === 'rally'; i++) step(s, [0, 0]);
  assert.notEqual(s.phase, 'rally');
});

test('Ein zwischen Klepi und Wand eingeklemmter Ball beendet den Ballwechsel', () => {
  const s = createState();
  Object.assign(s, { phase: 'rally', tick: 500 });
  s.touches[1] = 1; s.lastTouch[1] = 499;
  s.ball = { x: 768.5, y: 47.499672468626535, vx: -12.774953693823246, vy: -3.2980103156036837 };
  s.players[1].x = 695.5;
  for (let i = 0; i < 300 && s.phase === 'rally'; i++) step(s, [0, 0]);
  assert.notEqual(s.phase, 'rally');
});

test('Gleiche Eingaben ergeben gleichen Verlauf (wichtig fürs Spiel über zwei Geräte)', () => {
  const a = createState(); const b = copyState(a);
  for (let i = 0; i < 3000; i++) { const input = [(i * 7) % 5 ? JUMP | LEFT : RIGHT, (i * 3) % 4 ? RIGHT : JUMP]; step(a, input); step(b, input); }
  assert.deepEqual(a, b);
});

for (const [a, b] of [['schwer', 'mittel'], ['mittel', 'leicht'], ['schwer', 'schwer'], ['leicht', 'leicht']]) {
  test(`Computer ${a} gegen ${b}`, () => {
    let wins = 0; const games = 12; const info = [];
    for (let i = 0; i < games; i++) { const m = match(a, b, { server: i % 2 }); assert.equal(m.s.phase, 'over'); wins += m.s.winner === 0; info.push(`${m.s.score.join(':')} (${m.mean.toFixed(1)} Kontakte, ${m.minutes.toFixed(1)} min, 4.Ber. ${m.reasons.touches ?? 0})`); }
    console.log(a, b, wins, '/', games, info.join(' | '));
    if (a !== b) assert.ok(wins >= 7, `${a} gewinnt nur ${wins} von ${games}`);
  });
}

// Spielregeln und Physik, ohne Grafik und ohne Zufall. Läuft im Spiel, beim Computergegner und in den Tests.
// Einheiten: Das Feld ist 800 breit, y zeigt nach oben, der Boden liegt bei 0. Ein Schritt dauert 1/75 Sekunde.
export const TICK = 1 / 75;
export const FIELD = 800;
export const NET_X = 400;
export const NET_HALF = 7;
export const NET_TOP = 216;          // Mitte der runden Spitze
export const BALL_R = 31.5;
export const BODY_R = 32;            // Klepi besteht für den Ball aus zwei Kreisen: Körper und Kopf
export const BODY_Y = 32;
export const HEAD_Y = 68;
export const SPEED = 4.5;
export const LEFT = 1;
export const RIGHT = 2;
export const JUMP = 4;
export const MAX_TOUCHES = 3;

const JUMP_SPEED = 14.6;
const GRAVITY = 0.88;
const FLOAT = 0.44;                  // Sprungtaste halten: halbe Schwerkraft, also höher
const BALL_GRAVITY = 0.287;
const HIT_SPEED = 13.125;            // Der Ball springt von Klepi immer gleich schnell ab, nur die Richtung zählt
const SERVE_Y = 300;
const TOUCH_GAP = 12;                // so viele Schritte zählt derselbe Kontakt nur einmal
const PAUSE_AFTER_POINT = 110;

export const homeX = (side) => (side ? 600 : 200);

/** scoring: 'rally' (jeder Ballwechsel zählt) oder 'serve' (nur wer aufschlägt, punktet) */
export function createState({ target = 15, scoring = 'rally', server = 0 } = {}) {
  return {
    target, scoring, server, tick: 0,
    phase: 'serve',                  // serve, rally, point, over
    timer: 0, winner: -1, lastFault: -1,
    score: [0, 0], touches: [0, 0], lastTouch: [-99, -99], lastSide: -1,
    rally: 0, longest: 0,
    ball: { x: homeX(server), y: SERVE_Y, vx: 0, vy: 0 },
    players: [0, 1].map((side) => ({ x: homeX(side), y: 0, vx: 0, vy: 0 })),
  };
}

export const copyState = (s) => ({
  ...s, score: [...s.score], touches: [...s.touches], lastTouch: [...s.lastTouch],
  ball: { ...s.ball }, players: s.players.map((p) => ({ ...p })),
});

export function stepPlayer(p, side, input) {
  const dir = (input & RIGHT ? 1 : 0) - (input & LEFT ? 1 : 0);
  p.vx = dir * SPEED;
  let jumped = false;
  if (input & JUMP) {
    if (p.y === 0) { p.vy = JUMP_SPEED; jumped = true; }
    if (p.y > 0 || jumped) p.vy += FLOAT;
  }
  if (p.y > 0 || p.vy > 0) p.vy -= GRAVITY;
  p.x += p.vx;
  p.y += p.vy;
  let landed = 0;
  if (p.y <= 0) { if (p.vy < 0) landed = -p.vy; p.y = 0; p.vy = 0; }
  const min = side ? NET_X + NET_HALF + BODY_R : BODY_R;
  const max = side ? FIELD - BODY_R : NET_X - NET_HALF - BODY_R;
  if (p.x < min) { p.x = min; p.vx = 0; } else if (p.x > max) { p.x = max; p.vx = 0; }
  return jumped ? 'jump' : landed > 1 ? landed : null;
}

/** Trifft der Ball Klepi? Dann springt er in Richtung Kontaktpunkt ab. */
export function hitPlayer(ball, p) {
  for (const cy of [HEAD_Y, BODY_Y]) {
    const dx = ball.x - p.x;
    const dy = ball.y - (p.y + cy);
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d >= BALL_R + BODY_R) continue;
    const nx = d > 0 ? dx / d : 0;
    const ny = d > 0 ? dy / d : 1;
    ball.vx = nx * HIT_SPEED;
    ball.vy = ny * HIT_SPEED;
    ball.x = Math.max(BALL_R, Math.min(FIELD - BALL_R, ball.x + ball.vx));
    ball.y = Math.max(BALL_R, ball.y + ball.vy);
    return true;
  }
  return false;
}

/** Flug, Wände und Netz. Rückgabe: 'wall', 'net', 'ground' oder null */
export function stepBall(ball, lastSide = -1) {
  ball.vy -= BALL_GRAVITY;
  ball.x += ball.vx;
  ball.y += ball.vy;
  let event = null;
  if (ball.x < BALL_R) { ball.x = BALL_R; ball.vx = Math.abs(ball.vx); event = 'wall'; }
  if (ball.x > FIELD - BALL_R) { ball.x = FIELD - BALL_R; ball.vx = -Math.abs(ball.vx); event = 'wall'; }
  const dx = ball.x - NET_X;
  if (ball.y < NET_TOP) {
    if (Math.abs(dx) < BALL_R + NET_HALF) {
      const side = dx < 0 ? -1 : 1;
      ball.x = NET_X + side * (BALL_R + NET_HALF);
      ball.vx = side * Math.abs(ball.vx);
      event = 'net';
    }
  } else {
    const dy = ball.y - NET_TOP;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < BALL_R + NET_HALF) {
      const nx = d > 0 ? dx / d : 0;
      const ny = d > 0 ? dy / d : 1;
      const vn = ball.vx * nx + ball.vy * ny;
      if (vn < 0) { ball.vx -= 1.75 * vn * nx; ball.vy -= 1.75 * vn * ny; event = 'net'; }
      ball.x = NET_X + nx * (BALL_R + NET_HALF);
      ball.y = NET_TOP + ny * (BALL_R + NET_HALF);
      // Liegt der Ball genau auf der Spitze, kippt er weiter in Schlagrichtung
      if (Math.abs(ball.vx) < 0.3) ball.vx = lastSide === 1 ? -0.6 : 0.6;
    }
  }
  if (ball.y < BALL_R) {
    ball.y = BALL_R;
    ball.vy = Math.abs(ball.vy) * 0.55;
    ball.vx *= 0.6;
    event = 'ground';
  }
  return event;
}

/** Ein Schritt. inputs: [links, rechts] als Bits. Rückgabe: Liste der Ereignisse für Ton und Effekte */
export function step(s, inputs) {
  const events = [];
  s.tick++;
  s.players.forEach((p, side) => {
    const result = stepPlayer(p, side, inputs[side]);
    if (result === 'jump') events.push({ type: 'jump', side });
    else if (result) events.push({ type: 'land', side, speed: result });
  });
  const live = s.phase === 'serve' || s.phase === 'rally';

  if (s.phase !== 'serve') {
    const speed = Math.abs(s.ball.vy) + Math.abs(s.ball.vx);
    const event = stepBall(s.ball, s.lastSide);
    if (event === 'ground') {
      if (speed > 2) events.push({ type: 'ground', x: s.ball.x, speed });
      if (s.phase === 'rally') fault(s, s.ball.x < NET_X ? 0 : 1, 'ground', events);
    } else if (event) events.push({ type: event, x: s.ball.x, y: s.ball.y, speed });
  }

  if (live && s.phase !== 'point' && s.phase !== 'over') {
    for (const side of [0, 1]) {
      if (!hitPlayer(s.ball, s.players[side])) continue;
      s.phase = 'rally';
      const fresh = s.tick - s.lastTouch[side] > TOUCH_GAP;
      if (!fresh) continue;
      s.lastTouch[side] = s.tick; // erst hier: Ein zwischen Klepi und Wand eingeklemmter Ball zählt so immer weiter
      s.touches[side]++;
      s.touches[1 - side] = 0;
      s.lastSide = side;
      s.rally++;
      s.longest = Math.max(s.longest, s.rally);
      events.push({ type: 'hit', side, x: s.ball.x, y: s.ball.y });
      if (s.touches[side] > MAX_TOUCHES) { fault(s, side, 'touches', events); break; }
    }
  }

  if (s.phase === 'point' && --s.timer <= 0) {
    s.phase = 'serve';
    s.touches = [0, 0];
    s.lastSide = -1;
    s.rally = 0;
    Object.assign(s.ball, { x: homeX(s.server), y: SERVE_Y, vx: 0, vy: 0 });
    events.push({ type: 'serve', side: s.server });
  }
  return events;
}

function fault(s, side, reason, events) {
  const winner = 1 - side;
  const counts = s.scoring === 'rally' || s.server === winner;
  if (counts) s.score[winner]++;
  s.server = winner;
  s.lastFault = side;
  s.phase = 'point';
  s.timer = PAUSE_AFTER_POINT;
  events.push({ type: 'point', side: winner, reason, counts, rally: s.rally });
  if (s.score[winner] >= s.target && s.score[winner] - s.score[side] >= 2) {
    s.phase = 'over';
    s.winner = winner;
    events.push({ type: 'over', side: winner });
  }
}

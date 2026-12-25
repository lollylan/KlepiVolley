// Computergegner: rechnet mögliche Schläge mit der echten Physik durch und nimmt den besten.
// Die Stufen unterscheiden sich in Genauigkeit, Reaktionszeit und darin, ob sie angreifen.
import { BALL_R, FIELD, JUMP, LEFT, MAX_TOUCHES, NET_X, RIGHT, SPEED, hitPlayer, homeX, stepBall, stepPlayer } from './simulation.js';

export const LEVELS = {
  leicht: { name: 'Praktikant', whom: 'den Praktikanten', error: 36, blunder: 0.2, reaction: 32, attack: 0.1, jumps: 0.35, offsets: [0, 10, 20, 32] },
  mittel: { name: 'Assistenzarzt', whom: 'den Assistenzarzt', error: 12, blunder: 0.06, reaction: 14, attack: 0.55, jumps: 0.8, offsets: [-8, 0, 8, 16, 26, 38] },
  schwer: { name: 'Chefarzt', whom: 'den Chefarzt', error: 5, blunder: 0.03, reaction: 6, attack: 1, jumps: 1, offsets: [-16, -6, 0, 6, 12, 20, 28, 38, 48] },
};
const JUMP_LEAD = [8, 14, 20, 27, 34]; // so viele Schritte vor dem Treffen springt er ab
const HORIZON = 170;

const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 0.75;

export function createAI(side, levelId) {
  const level = LEVELS[levelId];
  const toNet = side ? -1 : 1;
  let plan = null;
  let think = 0;
  let seen = '';
  let serveWait = 0;

  /** Ball bewegt sich ohne Berührung weiter: wann ist er in Kopfhöhe auf meiner Seite? */
  function track(state) {
    const ball = { ...state.ball };
    const path = [{ ...ball }];
    if (state.phase === 'serve') return path;
    for (let t = 1; t < HORIZON; t++) {
      if (stepBall(ball, state.lastSide) === 'ground') break;
      path.push({ x: ball.x, y: ball.y, vx: ball.vx, vy: ball.vy });
    }
    return path;
  }
  const mine = (x) => (side ? x > NET_X : x < NET_X);

  function steer(p, target, jump) {
    const d = target - p.x;
    return (d > SPEED * 0.6 ? RIGHT : d < -SPEED * 0.6 ? LEFT : 0) | (jump ? JUMP : 0);
  }

  /** Probelauf: Klepi läuft nach x und springt nach `jumpAt` Schritten. Wohin fliegt der Ball? */
  function rate(state, target, jumpAt) {
    const p = { ...state.players[side] };
    const ball = { ...state.ball };
    const waiting = state.phase === 'serve';
    for (let t = 0; t < HORIZON; t++) {
      stepPlayer(p, side, steer(p, target, jumpAt >= 0 && t >= jumpAt && t < jumpAt + 60));
      if (!waiting && stepBall(ball, state.lastSide) === 'ground') return -500;
      if (hitPlayer(ball, p)) return rateFlight(state, ball, t, p);
    }
    return -500;
  }

  function rateFlight(state, ball, delay, me) {
    const touches = state.touches[side] + 1;
    const opponent = state.players[1 - side];
    let peak = 0;
    for (let t = 1; t < 260; t++) {
      if (stepBall(ball, side) === 'ground') {
        if (mine(ball.x)) return -400;
        const reach = Math.max(0, Math.abs(ball.x - opponent.x) - 45) / SPEED; // Schritte, die der Gegner braucht
        const pressure = Math.max(-70, Math.min(80, reach - t));
        return 100 + level.attack * (pressure * 1.6 + 25) - (1 - level.attack) * Math.abs(t - 105) * 0.2 - delay * 0.05;
      }
      peak = Math.max(peak, ball.y);
      // Noch einmal selbst dran: guter Pass, wenn der Ball hoch und in Reichweite herunterkommt
      if (ball.vy < 0 && ball.y < 150 && mine(ball.x)) {
        if (touches >= MAX_TOUCHES) return -300;
        const far = Math.max(0, Math.abs(ball.x - me.x) / SPEED - t);
        const spot = Math.abs(ball.x - (NET_X - toNet * 95));
        return 45 + level.attack * 50 + Math.min(40, (peak - 250) * 0.15) - far * 6 - spot * 0.22 - touches * 12;
      }
    }
    return -200;
  }

  function choose(state) {
    const path = track(state);
    const serve = state.phase === 'serve';
    let meet = 0;
    if (!serve) {
      meet = path.findIndex((b, t) => t > 0 && b.vy < 0 && b.y < 135 && mine(b.x));
      if (meet < 0) meet = path.findIndex((b) => b.y < 135 && mine(b.x));
      if (meet < 0) return null;
    }
    let best = null;
    const consider = (target, jumpAt) => {
      const value = rate(state, target, jumpAt) + Math.random() * 4;
      if (!best || value > best.value) best = { value, target, jumpAt };
    };
    for (const offset of level.offsets) {
      if (!serve) consider(path[meet].x - toNet * offset, -1);
      if (!serve && Math.random() > level.jumps) continue;
      for (const lead of JUMP_LEAD) {
        if (serve) { consider(path[0].x - toNet * offset, lead * 2); continue; }
        // Im Sprung trifft er den Ball höher, also früher auf der Bahn
        const high = path.findIndex((b, t) => t >= lead && b.vy < 0 && b.y < 135 + lead * 7.5 && mine(b.x));
        if (high >= 0) consider(path[high].x - toNet * offset, Math.max(0, high - lead));
      }
    }
    if (best && best.value <= -400) best.target = path[meet].x - toNet * 8;
    return best;
  }

  return (state) => {
    const p = state.players[side];
    if (state.phase === 'point' || state.phase === 'over') { plan = null; seen = ''; return steer(p, homeX(side), false); }
    if (state.phase === 'serve') {
      if (state.server !== side) { serveWait = 0; return steer(p, homeX(side), false); }
      if (serveWait === 0) serveWait = 55 + Math.random() * 45;
      if (--serveWait > 1) return steer(p, homeX(side) - toNet * 60, false);
      serveWait = 1.5;
    }
    // Aufschlag verfehlt? Dann noch einmal
    if (state.phase === 'serve' && plan && state.tick - plan.start > 130) { plan = null; seen = ''; }
    // Nach jedem Kontakt neu schauen, aber erst nach der Reaktionszeit
    const key = `${state.phase}${state.rally}${Math.sign(state.ball.vx)}`;
    if (key !== seen) { seen = key; think = plan && state.phase === 'rally' && state.lastSide === side ? 3 : level.reaction; if (state.phase === 'serve') think = 1; }
    if (think > 0 && --think === 0) {
      plan = choose(state);
      if (plan) {
        plan.start = state.tick;
        // Ungenauer, je weiter er rennen muss, und ab und zu ein echter Patzer
        const rush = Math.abs(plan.target - p.x) / 130;
        let slip = gauss() * level.error * (state.phase === 'serve' ? 0.6 : 0.8 + rush);
        if (state.phase === 'rally' && Math.random() < level.blunder) slip += (Math.random() < 0.5 ? -1 : 1) * (35 + Math.random() * 30);
        plan.target = Math.max(BALL_R, Math.min(FIELD - BALL_R, plan.target + slip));
      }
    }
    // Drei Berührungen verbraucht: dem Ball aus dem Weg gehen, eine vierte wäre ein Fehler
    if (state.touches[side] >= MAX_TOUCHES) {
      plan = null;
      return steer(p, homeX(side) + (Math.abs(state.ball.x - homeX(side)) < 110 ? (state.ball.x > homeX(side) ? -130 : 130) : 0), false);
    }
    if (!plan) return steer(p, homeX(side) - toNet * 20, false);
    const t = state.tick - plan.start;
    return steer(p, plan.target, plan.jumpAt >= 0 && t >= plan.jumpAt && t < plan.jumpAt + 60);
  };
}

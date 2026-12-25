// Ablauf: Menü, Spielschleife, Anzeige und Spiel über zwei Geräte.
import { BALLS, COLORS, ROOMS } from './looks.js';
import { createAI, LEVELS } from './ai.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { invite, join } from './online.js';
import { copyState, createState, homeX, JUMP, LEFT, MAX_TOUCHES, RIGHT, step, TICK } from './simulation.js';
import { createView } from './view.js';

const $ = (id) => document.getElementById(id);
const body = document.body;
const STORE = 'klepi-volley';
const DEFAULTS = { mode: 'computer', level: 'leicht', left: 'petrol', right: 'koralle', room: 'wartezimmer', ball: 'volleyball', target: '15', scoring: 'rally', tempo: '1', music: 0.5, effects: 0.8 };
const CHOICES = {
  mode: { computer: 'Computer', zuzweit: 'Zu zweit', online: 'Zwei Geräte' },
  level: Object.fromEntries(Object.entries(LEVELS).map(([id, l]) => [id, l.name])),
  ball: Object.fromEntries(Object.entries(BALLS).map(([id, b]) => [id, b.name])),
  target: { 7: '7', 15: '15', 25: '25' },
  scoring: { rally: 'bei jedem Ballwechsel', serve: 'nur mit Aufschlag' },
  tempo: { 0.8: 'gemütlich', 1: 'normal', 1.2: 'flott' },
};
const ICON = {
  left: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
  right: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  ball: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M4 8c6-1 12 2 15 9M10 3c-1 6 1 12 6 17"/></svg>',
};

// ---------- Einstellungen ----------
const settings = { ...DEFAULTS };
try {
  const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}');
  const lists = { ...CHOICES, left: COLORS, right: COLORS, room: ROOMS };
  for (const [key, list] of Object.entries(lists)) if (Object.hasOwn(list, saved[key])) settings[key] = String(saved[key]);
  for (const key of ['music', 'effects']) if (saved[key] >= 0 && saved[key] <= 1) settings[key] = saved[key];
} catch { /* gesperrter Speicher: dann gelten die Vorgaben */ }
if (settings.left === settings.right) Object.assign(settings, { left: DEFAULTS.left, right: DEFAULTS.right });
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* siehe oben */ } };

const input = createInput();
const audio = createAudio(settings);
let view;
try {
  view = await createView($('scene'));
} catch (error) {
  console.error(error);
  body.insertAdjacentHTML('beforeend', '<p class="fatal">Die 3D-Grafik startet nicht. Bitte einen aktuellen Browser benutzen und die Hardwarebeschleunigung einschalten. <a href="./impressum.html">Impressum und Datenschutz</a></p>');
  throw error;
}

// ---------- Spielzustand ----------
let state = createState();
let before = copyState(state);
let game = null;       // { mode, players, colors, names, first, tempo }; null im Menü
let brains = [];
let paused = false;
let spare = 0;
let endTimer = 0;
let link = null;       // Verbindung zum zweiten Gerät
let net = null;        // { host, seq, ack, bits, history, events, eventId, seen, heard }

function demo() {
  game = null;
  link?.close();
  link = net = null;
  state = createState({ target: 99 });
  before = copyState(state);
  brains = [createAI(0, 'mittel'), createAI(1, 'mittel')];
  paused = false;
  clearTimeout(endTimer);
  $('sheet').close();
  $('call').classList.remove('on');
  body.className = `menu${body.classList.contains('touch') ? ' touch' : ''}`;
  showChoices();
  audio.music('menue');
}

function start({ mode, colors, names, room, ball, target, scoring, tempo, server = 0 }) {
  game = { mode, colors, names, room, ball, target, scoring, tempo, server, round: net?.round ?? 0 };
  state = createState({ target, scoring, server });
  before = copyState(state);
  spare = 0;
  paused = false;
  clearTimeout(endTimer);
  if (net) Object.assign(net, { seq: 0, ack: 0, bits: 0, history: [], events: [], eventId: 0, seen: 0, heard: performance.now(), rival: 0, fresh: null, round: net.round ?? 0 });
  brains = mode === 'computer' ? [null, createAI(1, settings.level)] : [];
  input.setSolo(mode !== 'zuzweit');
  view.setRoom(room);
  view.setBall(ball);
  colors.forEach((c, side) => {
    view.setColor(side, c);
    const box = $(`score-${side}`);
    box.style.setProperty('--plate', COLORS[c].plate);
    box.style.setProperty('--ink-on', COLORS[c].ink);
    box.querySelector('.who').textContent = names[side];
  });
  $('sheet').close();
  $('online').close();
  $('call').classList.remove('on');
  body.classList.remove('menu');
  body.classList.add('playing');
  document.activeElement?.blur();
  $('goal').textContent = `Spiel bis ${target}`;
  buildPads();
  buildHints();
  shown = '';
  audio.music(room);
  audio.kickoff();
}

function startLocal() {
  const computer = settings.mode === 'computer';
  start({
    mode: settings.mode, colors: [settings.left, settings.right],
    names: [computer ? 'Du' : COLORS[settings.left].name, computer ? LEVELS[settings.level].name : COLORS[settings.right].name],
    room: settings.room, ball: settings.ball, target: +settings.target, scoring: settings.scoring, tempo: +settings.tempo,
    server: game ? 1 - game.server : 0,
  });
}

// ---------- Schleife ----------
function tick() {
  before = copyState(state);
  let events;
  if (!game) events = step(state, brains.map((think) => think(state)));
  else if (net && !net.host) return guestTick();
  else {
    const bits = game.mode === 'online' ? [input.bits(0), net.bits] : [input.bits(0), brains[1] ? brains[1](state) : input.bits(1)];
    events = step(state, bits);
    if (net) {
      for (const e of events) net.events.push([++net.eventId, e]);
      net.events = net.events.slice(-14);
      link.sendFast({ r: game.round, s: state, a: net.ack, i: bits[0], e: net.events });
    }
  }
  events.forEach(happen);
}

/** Gast: rechnet sofort mit eigenen Eingaben weiter und gleicht sich mit jedem Spielstand des Gastgebers ab */
function guestTick() {
  const bits = input.bits(1);
  net.history.push([++net.seq, bits]);
  if (net.history.length > 90) net.history.shift();
  link.sendFast({ r: game.round, q: net.seq, i: bits });
  if (net.fresh) {
    const { s, a, i, e } = net.fresh;
    net.fresh = null;
    net.rival = i;
    state = s;
    net.history = net.history.filter(([seq]) => seq > a);
    for (const [, old] of net.history) step(state, [net.rival, old]);
    for (const [id, event] of e) if (id > net.seen) { net.seen = id; happen(event); }
  } else step(state, [net.rival, bits]);
}

function happen(e) {
  const colors = game?.colors ?? [settings.left, settings.right];
  view.event(e, colors);
  if (!game) return;
  audio.event(e);
  if (e.type === 'point') {
    const who = game.mode !== 'computer' ? game.names[e.side] : e.side ? LEVELS[settings.level].whom : 'dich';
    const why = e.reason === 'touches' ? 'Vierte Berührung' : e.rally >= 15 ? `Ballwechsel mit ${e.rally} Berührungen` : '';
    say(e.counts ? `Punkt für ${who}` : `Aufschlag für ${who}`, why);
    if (e.counts) { const box = $(`score-${e.side}`); box.classList.remove('bump'); void box.offsetWidth; box.classList.add('bump'); }
  } else if (e.type === 'serve') $('call').classList.remove('on');
  else if (e.type === 'hit') $('hints').hidden = true;
  else if (e.type === 'over') {
    say(`${winnerText()}!`, '');
    endTimer = setTimeout(finish, 3200);
  }
}

function say(text, why) {
  const call = $('call');
  call.textContent = text;
  if (why) { const small = document.createElement('small'); small.textContent = why; call.append(small); }
  call.classList.add('on');
}

let lastTime = performance.now();
let padWas = false;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  const length = TICK / (game?.tempo ?? 1);
  if (!paused) {
    spare += dt;
    while (spare >= length) { spare -= length; tick(); }
  }
  const settled = state.phase === 'point' || state.phase === 'over';
  view.render(paused ? 0 : dt, before, state, paused ? 1 : spare / length, {
    happy: settled ? 1 - state.lastFault : -1, sad: state.phase === 'over' ? 1 - state.winner : -1,
  });
  if (game) showHud();
  if (net && !paused && state.phase !== 'over' && now - net.heard > 2500) say('Warte auf das andere Gerät', 'Ist das Spiel dort noch im Vordergrund?');
  const pad = input.padPressed(9) || (input.padPressed(0) && (!game || $('sheet').open));
  if (pad && !padWas) { if ($('sheet').open) $('sheet-main').click(); else if (!game && !$('online').open) $('go').click(); else if (game) pause(true); }
  padWas = pad;
}

// ---------- Anzeige ----------
let shown = '';
function showHud() {
  const { score, touches, server, phase, rally, ball } = state;
  const key = [score, touches, server, phase, rally].join();
  if (key !== shown) {
    shown = key;
    [0, 1].forEach((side) => {
      const box = $(`score-${side}`);
      box.querySelector('.points').textContent = score[side];
      const row = box.querySelector('.touches');
      row.innerHTML = Array.from({ length: MAX_TOUCHES }, (_, i) => `<i class="${i < touches[side] ? 'on' : ''}"></i>`).join('') + (server === side ? ICON.ball : '');
      row.setAttribute('aria-label', `${touches[side]} von ${MAX_TOUCHES} Berührungen${server === side ? ', Aufschlag' : ''}`);
    });
    $('fever').textContent = `${fever(rally)} °C`;
    $('fever').classList.toggle('hot', rally >= 10);
  }
  const arrow = $('arrow');
  const over = view.above(ball.y);
  arrow.hidden = over <= 0;
  if (over > 0) {
    arrow.style.left = `${view.screenX(ball.x) * 100}%`;
    arrow.style.transform = `scale(${Math.max(0.5, 1 - over * 0.2)})`;
  }
}
const fever = (rally) => Math.min(42, 36.6 + rally * 0.2).toFixed(1).replace('.', ',');

function buildHints() {
  const keys = (a, b, c) => `<kbd>${a}</kbd> <kbd>${b}</kbd> laufen<br><kbd>${c}</kbd> springen`;
  const arrows = keys(ICON.left, ICON.right, ICON.up);
  const mine = game.mode === 'online' && !net.host ? 1 : 0;
  const texts = game.mode === 'zuzweit' ? [keys('A', 'D', 'W'), arrows] : mine ? ['', arrows] : [arrows, ''];
  $('hints').hidden = body.classList.contains('touch');
  $('hints').innerHTML = texts.map((t, side) => (t ? `<div class="hint" style="left:${view.screenX(homeX(side)) * 100}%">${t}</div>` : '')).join('');
}

function buildPads() {
  const button = (player, bit, icon, label) => `<button type="button" tabindex="-1" data-player="${player}" data-bit="${bit}" aria-label="${label}">${icon}</button>`;
  const move = (p) => button(p, LEFT, ICON.left, 'Nach links') + button(p, RIGHT, ICON.right, 'Nach rechts');
  const jump = (p) => button(p, JUMP, ICON.up, 'Springen');
  const duo = game.mode === 'zuzweit';
  $('pads').className = duo ? 'duo' : '';
  $('pads').innerHTML = duo ? `<div>${move(0)}${jump(0)}</div><div>${jump(1)}${move(1)}</div>` : `<div>${move(0)}</div><div>${jump(0)}</div>`;
}

// ---------- Pause und Ende ----------
function sheet(title, text, main, action, restart) {
  $('sheet-title').textContent = title;
  $('sheet-text').textContent = text;
  $('sheet-main').textContent = main;
  $('sheet-main').onclick = action;
  $('sheet-restart').hidden = !restart;
  if (!$('sheet').open) $('sheet').showModal();
}
function pause(on, tell = true) {
  if (!game || state.phase === 'over' || on === paused) return;
  paused = on;
  if (tell) link?.send({ t: 'pause', on });
  if (on) sheet('Pause', `Es steht ${state.score.join(' : ')}.`, 'Weiterspielen', () => pause(false), !net || net.host);
  else { $('sheet').close(); spare = 0; if (net) net.heard = performance.now(); }
}
function again() {
  if (net && !net.host) { link.send({ t: 'again' }); $('sheet-text').textContent = 'Anfrage ist raus. Gleich geht es los.'; return; }
  if (net) startOnline(); else startLocal();
}
const winnerText = () => (game.mode !== 'computer' ? `${game.names[state.winner]} gewinnt` : state.winner ? `Der ${game.names[1]} gewinnt` : 'Du gewinnst');
function finish() {
  if (!game || state.phase !== 'over') return;
  const text = `Endstand ${state.score[0]} : ${state.score[1]}. Der längste Ballwechsel hatte ${state.longest} Berührungen und trieb das Fieber auf ${fever(state.longest)} °C.`;
  sheet(winnerText(), text, 'Revanche', again, false);
}
$('sheet-restart').onclick = again;
$('sheet-menu').onclick = () => { link?.send({ t: 'bye' }); const old = link; link = null; setTimeout(() => old?.close(), 200); demo(); };
$('sheet').addEventListener('cancel', (e) => { e.preventDefault(); if (state.phase !== 'over') pause(false); });
$('pause-button').onclick = () => pause(true);
addEventListener('keydown', (e) => {
  if (game && !$('sheet').open && ['Escape', 'KeyP'].includes(e.code)) { e.preventDefault(); pause(true); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });

// ---------- Menü ----------
function radios(id, name, list, content = (label) => label) {
  const row = document.createElement('div');
  row.className = 'row';
  for (const [value, item] of Object.entries(list).sort((a, b) => a[0] - b[0] || 0)) { // Zahlen aufsteigend, alles andere wie notiert
    const label = document.createElement('label');
    label.innerHTML = `<input type="radio" name="${name}" value="${value}">${content(item, value)}`;
    label.firstChild.checked = settings[name] === value;
    if (item.paint) { label.style.setProperty('--c', item.paint); label.title = item.name; label.firstChild.setAttribute('aria-label', item.name); }
    row.append(label);
  }
  $(id).append(row);
}
for (const [name, list] of Object.entries(CHOICES)) radios(`f-${name}`, name, list);
for (const side of ['left', 'right']) { radios(`f-${side}`, side, COLORS, () => ''); $(`f-${side}`).querySelector('legend').append(document.createElement('b')); }
radios('f-room', 'room', ROOMS, (room, id) => `<img src="./assets/bild/${id}-klein.webp" alt="" width="240" height="165">${room.name}`);

function showChoices() {
  for (const [side, other] of [['left', 'right'], ['right', 'left']]) {
    $(`f-${side}`).querySelector('b').textContent = COLORS[settings[side]].name;
    for (const radio of $(`f-${side}`).querySelectorAll('input')) { radio.disabled = radio.value === settings[other]; radio.checked = radio.value === settings[side]; }
  }
  $('f-level').hidden = settings.mode !== 'computer';
  $('go').textContent = settings.mode === 'online' ? 'Mitspieler einladen' : 'Anpfiff';
  view.setColor(0, settings.left);
  view.setColor(1, settings.right);
  view.setBall(settings.ball);
  view.setRoom(settings.room);
}
$('settings').addEventListener('change', (e) => {
  if (e.target.type !== 'radio') return;
  settings[e.target.name] = e.target.value;
  audio.play('waehlen', 0.5);
  showChoices();
  save();
});
$('settings').addEventListener('submit', (e) => {
  e.preventDefault();
  if (settings.mode === 'online') openInvite(); else startLocal();
});
for (const slider of document.querySelectorAll('[data-volume]')) {
  slider.value = settings[slider.dataset.volume];
  slider.addEventListener('input', () => {
    audio.setVolume(slider.dataset.volume, +slider.value);
    for (const twin of document.querySelectorAll(`[data-volume=${slider.dataset.volume}]`)) twin.value = slider.value;
    save();
  });
}

// ---------- Zwei Geräte ----------
function startOnline() {
  const config = {
    mode: 'online', colors: [settings.left, settings.right], names: [COLORS[settings.left].name, COLORS[settings.right].name],
    room: settings.room, ball: settings.ball, target: +settings.target, scoring: settings.scoring, tempo: +settings.tempo, server: game ? 1 - game.server : 0,
  };
  net.round = (net.round ?? 0) + 1;
  link.send({ t: 'start', round: net.round, config });
  start(config);
}
function wire(connection, host) {
  link = connection;
  const own = connection;
  net = { host, round: 0 };
  own.onOpen = () => { if (host) startOnline(); };
  own.onTalk = (m) => {
    if (m.t === 'start' && !host) {
      const c = m.config; // nur bekannte Werte übernehmen
      const known = (list, id, standard) => (Object.hasOwn(list, id) ? id : standard);
      const colors = [known(COLORS, c.colors[0], 'petrol'), known(COLORS, c.colors[1], 'koralle')];
      net.round = +m.round || 0;
      start({
        mode: 'online', colors, names: colors.map((id) => COLORS[id].name), room: known(ROOMS, c.room, 'wartezimmer'), ball: known(BALLS, c.ball, 'volleyball'),
        target: +known(CHOICES.target, c.target, 15), scoring: known(CHOICES.scoring, c.scoring, 'rally'), tempo: +known(CHOICES.tempo, c.tempo, 1), server: c.server ? 1 : 0,
      });
    } else if (m.t === 'again' && host && state.phase === 'over') startOnline();
    else if (m.t === 'pause') pause(!!m.on, false);
    else if (m.t === 'bye') own.onClose();
  };
  own.onFast = (m) => {
    if (!game || m.r !== game.round) return;
    if (performance.now() - net.heard > 2500 && state.phase !== 'point') $('call').classList.remove('on');
    net.heard = performance.now();
    if (host) { if (m.q > net.ack) { net.ack = m.q; net.bits = m.i & 7; } }
    else if (!net.fresh || m.s.tick > net.fresh.s.tick) net.fresh = m;
  };
  own.onClose = () => {
    if (link !== own) return;
    own.close();
    const playing = !!game;
    demo();
    if (playing) notice('Verbindung beendet', 'Das andere Gerät ist nicht mehr dabei. Für ein neues Spiel bitte neu einladen.');
  };
}

function notice(title, text) {
  $('online-body').innerHTML = `<h2>${title}</h2><p>${text}</p><div class="buttons"><button type="button" class="go" data-close>Zum Menü</button></div>`;
  if (!$('online').open) $('online').showModal();
}
$('online').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) $('online').close(); });
$('online').addEventListener('close', () => { if (!game && link) { link.close(); link = net = null; } });

async function copy(button, field) {
  try { await navigator.clipboard.writeText(field.value); } catch { field.select(); document.execCommand('copy'); }
  const old = button.textContent;
  button.textContent = 'Kopiert';
  setTimeout(() => { button.textContent = old; }, 1600);
}

function openInvite() {
  $('online-body').innerHTML = `
    <h2>Mitspieler einladen</h2>
    <p>Beide Geräte verbinden sich direkt miteinander. Du spielst links.</p>
    <label class="check"><input type="checkbox" id="internet"><span>Auch über das Internet
      <small>Fragt den STUN-Server von Nextcloud nach deiner Internetadresse, sie steht dann in der Einladung. Ohne Haken bleibt alles im eigenen WLAN oder Praxisnetz.</small></span></label>
    <div class="buttons"><button type="button" class="go" id="make">Einladung erstellen</button><button type="button" class="plain" data-close>Abbrechen</button></div>`;
  $('online').showModal();
  $('make').onclick = async () => {
    $('make').disabled = true;
    $('make').textContent = 'Einen Moment …';
    try {
      const offer = await invite($('internet').checked);
      if (!$('online').open) { offer.link.close(); return; }
      wire(offer.link, true);
      const url = `${location.href.split('#')[0]}#einladung=${offer.code}`;
      $('online-body').innerHTML = `
        <h2>Mitspieler einladen</h2>
        <ol>
          <li>Diesen Link verschicken. Diese Seite dabei offen lassen.
            <textarea id="offer" readonly aria-label="Einladungslink"></textarea>
            <button type="button" class="plain" id="copy-offer">Link kopieren</button></li>
          <li>Du bekommst einen Antwortcode zurück. Hier einfügen, dann beginnt das Spiel.
            <textarea id="answer" placeholder="Antwortcode" aria-label="Antwortcode"></textarea>
            <span id="answer-note" class="note" role="status"></span></li>
        </ol>
        <div class="buttons"><button type="button" class="plain" data-close>Abbrechen</button></div>`;
      $('offer').value = url;
      $('offer').onfocus = () => $('offer').select();
      $('copy-offer').onclick = () => copy($('copy-offer'), $('offer'));
      $('answer').oninput = async () => {
        const text = $('answer').value.trim();
        const note = $('answer-note');
        if (!text) return;
        try {
          await offer.accept(text);
          note.className = 'note';
          note.textContent = 'Verbinde …';
          $('answer').readOnly = true;
          setTimeout(() => { if (!game && note.isConnected) { note.className = 'note problem'; note.textContent = 'Keine Verbindung. Sind beide im selben Netz? Sonst neu einladen, mit Haken bei „Auch über das Internet“.'; } }, 15000);
        } catch { note.className = 'note problem'; note.textContent = 'Der Code ist unvollständig oder gehört zu einer anderen Einladung.'; }
      };
    } catch (error) {
      console.error(error);
      notice('Das hat nicht geklappt', 'Der Browser konnte keine Verbindung vorbereiten. Bitte mit einem aktuellen Chrome, Edge, Firefox oder Safari versuchen.');
    }
  };
}

function openAnswer(code) {
  $('online-body').innerHTML = `
    <h2>Du bist eingeladen</h2>
    <p>Beide Geräte verbinden sich direkt miteinander. Du spielst rechts.</p>
    <div class="buttons"><button type="button" class="go" id="take">Einladung annehmen</button><button type="button" class="plain" data-close>Lieber nicht</button></div>`;
  $('online').showModal();
  $('take').onclick = async () => {
    $('take').disabled = true;
    try {
      const reply = await join(code);
      if (!$('online').open) { reply.link.close(); return; }
      wire(reply.link, false);
      $('online-body').innerHTML = `
        <h2>Antwort zurückschicken</h2>
        <p>Schick diesen Code an die Person, die dich eingeladen hat. Sobald er dort eingefügt ist, beginnt das Spiel hier von selbst.</p>
        <textarea id="reply" readonly aria-label="Antwortcode"></textarea>
        <div class="buttons"><button type="button" class="go" id="copy-reply">Code kopieren</button><button type="button" class="plain" data-close>Abbrechen</button></div>`;
      $('reply').value = reply.answer;
      $('copy-reply').onclick = () => copy($('copy-reply'), $('reply'));
    } catch (error) {
      console.error(error);
      notice('Einladung nicht lesbar', 'Der Link ist unvollständig. Bitte noch einmal vollständig kopieren lassen.');
    }
  };
}
function checkInvitation() {
  const match = location.hash.match(/^#einladung=([\w-]+)$/);
  if (!match) return;
  history.replaceState(null, '', location.pathname + location.search);
  if (!game && !$('online').open) openAnswer(match[1]);
}
addEventListener('hashchange', checkInvitation);

// ---------- Los ----------
const touchOn = () => { if (!body.classList.contains('touch')) { body.classList.add('touch'); $('hints').hidden = true; } };
if (matchMedia('(pointer: coarse)').matches) touchOn();
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') touchOn(); });
input.bindTouch($('pads'));
demo();
checkInvitation();
requestAnimationFrame(frame);
// Für automatische Prüfungen
window.klepiVolley = { get state() { return state; }, get game() { return game; }, get net() { return net; }, audio, view };

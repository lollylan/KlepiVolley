// Ton: Musik je Raum, Klepis Ausrufe und Geräusche. Ballkontakte und Pfiffe entstehen direkt im Browser.
// Browser erlauben Ton erst nach dem ersten Klick oder Tastendruck.
const BASE = new URL('../assets/', import.meta.url);
const SOUNDS = ['sprung', 'landung', 'waehlen', 'zurueck', 'ziel', 'ruf_aua1', 'ruf_aua2', 'ruf_aua4', 'ruf_geschafft1', 'ruf_geschafft3', 'ruf_start1', 'ruf_alles1'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const loud = (v) => v * v;

export function createAudio(volume) {
  let context = null;
  let buses = null;
  let noise = null;
  let loops = null;
  let wanted = null;
  let current = null;
  const buffers = new Map();
  const load = async (path) => {
    const response = await fetch(new URL(path, BASE));
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return context.decodeAudioData(await response.arrayBuffer());
  };

  function unlock() {
    if (!context) {
      if (!window.AudioContext) return;
      context = new AudioContext();
      const bus = (value) => { const g = context.createGain(); g.gain.value = loud(value); g.connect(context.destination); return g; };
      buses = { music: bus(volume.music), effects: bus(volume.effects) };
      noise = context.createBuffer(1, context.sampleRate * 0.3, context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      for (const name of SOUNDS) load(`ton/${name}.mp3`).then((b) => buffers.set(name, b)).catch(() => {}); // ein fehlendes Geräusch stört das Spiel nicht
      music(wanted, true);
    }
    if (context.state === 'suspended' && !document.hidden) context.resume().catch(() => {});
  }
  for (const type of ['pointerdown', 'keydown', 'touchend']) addEventListener(type, unlock, { capture: true });
  document.addEventListener('visibilitychange', () => { if (context) (document.hidden ? context.suspend() : context.resume()).catch(() => {}); });

  async function music(id, force = false) {
    if (id === wanted && !force) return;
    wanted = id;
    if (!context) return;
    if (current) {
      const { source, gain } = current;
      gain.gain.setTargetAtTime(0, context.currentTime, 0.3);
      source.stop(context.currentTime + 1.5);
      current = null;
    }
    if (!id) return;
    try {
      loops ??= await (await fetch(new URL('musik/schleifen.json', BASE))).json();
      const buffer = await load(`musik/${id}.mp3`);
      if (wanted !== id || current) return;
      const source = context.createBufferSource();
      const gain = context.createGain();
      Object.assign(source, { buffer, loop: true, loopStart: loops[id].start, loopEnd: loops[id].ende });
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(1, context.currentTime, 0.4);
      source.connect(gain).connect(buses.music);
      source.start(0, loops[id].start);
      current = { id, source, gain };
    } catch { /* ohne Musik weiterspielen */ }
  }

  const ready = () => context?.state === 'running';
  function play(name, gain = 1, rate = 1, delay = 0) {
    if (!ready() || !buffers.has(name)) return;
    const source = context.createBufferSource();
    const g = context.createGain();
    source.buffer = buffers.get(name);
    source.playbackRate.value = rate;
    g.gain.value = gain;
    source.connect(g).connect(buses.effects);
    source.start(context.currentTime + delay);
  }
  /** Dumpfer Ballkontakt: fallender Ton plus kurzer Klatscher */
  function thump(pitch, gain, slap = 0.5) {
    if (!ready()) return;
    const now = context.currentTime;
    const tone = context.createOscillator();
    const g = context.createGain();
    tone.frequency.setValueAtTime(pitch * 1.9, now);
    tone.frequency.exponentialRampToValueAtTime(pitch, now + 0.06);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    tone.connect(g).connect(buses.effects);
    tone.start(now); tone.stop(now + 0.22);
    const hiss = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const h = context.createGain();
    hiss.buffer = noise;
    filter.type = 'bandpass'; filter.frequency.value = pitch * 7; filter.Q.value = 0.8;
    h.gain.setValueAtTime(gain * slap, now);
    h.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    hiss.connect(filter).connect(h).connect(buses.effects);
    hiss.start(now, Math.random() * 0.2, 0.08);
  }
  /** Trillerpfeife: zwei schwebende Töne mit Triller */
  function whistle(length, delay = 0) {
    if (!ready()) return;
    const now = context.currentTime + delay;
    const g = context.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.02);
    g.gain.setValueAtTime(0.09, now + length - 0.04);
    g.gain.linearRampToValueAtTime(0, now + length);
    const trill = context.createOscillator();
    const depth = context.createGain();
    trill.frequency.value = 34; depth.gain.value = 90;
    trill.connect(depth); trill.start(now); trill.stop(now + length);
    for (const f of [2350, 2480]) {
      const o = context.createOscillator();
      o.type = 'triangle'; o.frequency.value = f;
      depth.connect(o.frequency);
      o.connect(g); o.start(now); o.stop(now + length);
    }
    g.connect(buses.effects);
  }

  return {
    unlock, music, play,
    setVolume(key, value) { volume[key] = value; if (buses) buses[key].gain.setTargetAtTime(loud(value), context.currentTime, 0.03); },
    kickoff() { whistle(0.35); play('ruf_start1', 0.9, 1, 0.35); },
    event(e) {
      if (e.type === 'hit') thump(e.side ? 150 : 165, 0.55);
      else if (e.type === 'ground') thump(82, Math.min(0.7, e.speed / 14), 0.35);
      else if (e.type === 'wall') thump(120, 0.22, 0.3);
      else if (e.type === 'net') thump(320, 0.22, 0.9);
      else if (e.type === 'jump') play('sprung', 0.45, 0.94 + Math.random() * 0.12);
      else if (e.type === 'land') play('landung', Math.min(0.5, e.speed / 26), 0.92 + Math.random() * 0.16);
      else if (e.type === 'point') { whistle(e.reason === 'touches' ? 0.18 : 0.28, 0.08); if (e.reason === 'touches') whistle(0.18, 0.32); if (Math.random() < 0.3) play(pick(['ruf_aua1', 'ruf_aua2', 'ruf_aua4']), 0.8, 1, 0.45); }
      else if (e.type === 'over') { whistle(0.22, 0.45); whistle(0.22, 0.75); whistle(0.6, 1.05); play('ziel', 0.8, 1, 0.9); play(pick(['ruf_geschafft1', 'ruf_geschafft3', 'ruf_alles1']), 1, 1, 1.9); }
    },
    get state() { return { context: context?.state ?? 'zu', sounds: buffers.size, music: current?.id ?? null }; },
  };
}

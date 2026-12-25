// Zwei Geräte direkt verbinden (WebRTC), ohne eigenen Server: Die Einladung steckt im Link, die Antwort in einem Code.
// Ohne "internet" wird kein fremder Dienst gefragt, dann müssen beide im selben Netz sein.
const STUN = 'stun:stun.nextcloud.com:443';

const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const fromBase64 = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

export async function encode(value) {
  return toBase64(await pipe(new TextEncoder().encode(JSON.stringify(value)), new CompressionStream('deflate-raw')));
}
export async function decode(text) {
  return JSON.parse(new TextDecoder().decode(await pipe(fromBase64(text.trim()), new DecompressionStream('deflate-raw'))));
}

function gathered(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, 4000);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(timer); resolve(); } });
  });
}

function createLink(internet) {
  const pc = new RTCPeerConnection({ iceServers: internet ? [{ urls: STUN }] : [] });
  // "talk": zuverlässig für Start und Pause, "fast": Spielstand, verlorene Pakete werden nicht nachgeschickt
  const talk = pc.createDataChannel('talk', { negotiated: true, id: 0 });
  const fast = pc.createDataChannel('fast', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
  const link = {
    pc, onOpen: null, onTalk: null, onFast: null, onClose: null, closed: false,
    send: (message) => { if (talk.readyState === 'open') talk.send(JSON.stringify(message)); },
    sendFast: (message) => { if (fast.readyState === 'open' && fast.bufferedAmount < 60000) fast.send(JSON.stringify(message)); },
    close() { link.closed = true; pc.close(); },
  };
  let open = 0;
  const read = (key) => (e) => { try { link[key]?.(JSON.parse(e.data)); } catch (error) { console.warn('Nachricht verworfen', error); } };
  talk.onmessage = read('onTalk');
  fast.onmessage = read('onFast');
  for (const channel of [talk, fast]) channel.onopen = () => { if (++open === 2) link.onOpen?.(); };
  const lost = () => { if (!link.closed) { link.closed = true; link.onClose?.(); } };
  talk.onclose = lost;
  pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed') lost(); });
  return link;
}

export async function invite(internet) {
  const link = createLink(internet);
  await link.pc.setLocalDescription(await link.pc.createOffer());
  await gathered(link.pc);
  const code = await encode({ v: 1, n: internet ? 1 : 0, s: link.pc.localDescription.sdp });
  return {
    link, code,
    async accept(text) {
      const answer = await decode(text);
      if (!answer.s || answer.n !== undefined) throw new Error('Das ist kein Antwortcode');
      await link.pc.setRemoteDescription({ type: 'answer', sdp: answer.s });
    },
  };
}

export async function join(code) {
  const offer = await decode(code);
  if (!offer.s || offer.n === undefined) throw new Error('Das ist keine Einladung');
  const link = createLink(offer.n === 1);
  await link.pc.setRemoteDescription({ type: 'offer', sdp: offer.s });
  await link.pc.setLocalDescription(await link.pc.createAnswer());
  await gathered(link.pc);
  return { link, answer: await encode({ v: 1, s: link.pc.localDescription.sdp }) };
}

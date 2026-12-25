// Alles Sichtbare in 3D: Raumbild, Klepis, Ball, Thermometer als Netz, Schatten und Konfetti.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BALLS, COLORS, ROOMS } from './looks.js';
import { BALL_R, FIELD, NET_HALF, NET_TOP } from './simulation.js';

const U = 0.01;                     // 100 Spieleinheiten = 1 Meter in der Szene
const KLEPI = 0.38;                 // Modellgröße passend zu den Trefferkreisen
const FLOOR_MARGIN = 0.5;           // so viel Boden ist vor den Füßen zu sehen
const VIEW_W = 8.5;
const VIEW_H = 4.85;
const DIST = 9.5;
const px = (x) => (x - FIELD / 2) * U;
const clamp = THREE.MathUtils.clamp;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

export async function createView(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 16 / 9, 1, 40);
  const textures = new THREE.TextureLoader();
  const pmrem = new THREE.PMREMGenerator(renderer);

  // --- Raum: gerechnetes Bild als Rückwand, davor ein unsichtbarer Boden, der nur Schatten zeigt
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ toneMapped: false, color: '#17383a' }));
  wall.position.z = -1.8;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 3.6), new THREE.ShadowMaterial({ opacity: 0.42 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(wall, floor);
  const sun = new THREE.DirectionalLight('#fff', 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -5.5, right: 5.5, top: 7, bottom: -3, near: 1, far: 22 });
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  const fill = new THREE.DirectionalLight('#dff3ff', 1.1);
  fill.position.set(0, 2, 9);
  scene.add(sun, sun.target, fill);

  // --- Spielfeld aus Klebeband
  const tape = new THREE.MeshStandardMaterial({ color: '#ffc531', roughness: 0.75 });
  const strip = (x, z, w, d) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), tape);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.004, z);
    m.receiveShadow = true;
    scene.add(m);
  };
  for (const z of [-0.62, 0.62]) strip(0, z, FIELD * U, 0.07);
  for (const x of [-FIELD * U / 2 + 0.035, 0, FIELD * U / 2 - 0.035]) strip(x, 0, 0.07, 1.24);

  // --- Netzpfosten: ein Fieberthermometer. Je länger der Ballwechsel, desto höher das Fieber.
  const thermo = new THREE.Group();
  const top = NET_TOP * U;
  const r = NET_HALF * U;
  const glass = new THREE.MeshPhysicalMaterial({ color: '#f7fbff', roughness: 0.12, clearcoat: 1, transparent: true, opacity: 0.42, depthWrite: false });
  const red = new THREE.MeshStandardMaterial({ color: '#d8392b', roughness: 0.35, emissive: '#d8392b', emissiveIntensity: 0.35 });
  const steel = new THREE.MeshStandardMaterial({ color: '#dfe6ea', roughness: 0.25, metalness: 0.85 });
  const add = (geometry, material, y, order = 0) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.y = y;
    m.renderOrder = order;
    m.castShadow = material !== red;
    thermo.add(m);
    return m;
  };
  const scale = document.createElement('canvas');
  scale.width = 64; scale.height = 1024;
  const c2d = scale.getContext('2d');
  c2d.fillStyle = '#fffdf6';
  c2d.fillRect(0, 0, 64, 1024);
  c2d.fillStyle = '#17383a';
  for (let i = 0; i <= 60; i++) c2d.fillRect(0, 1000 - i * 16, i % 10 ? 20 : 44, i % 10 ? 3 : 7);
  const scaleMap = new THREE.CanvasTexture(scale);
  scaleMap.colorSpace = THREE.SRGBColorSpace;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(r * 1.7, top - 0.42), new THREE.MeshBasicMaterial({ map: scaleMap }));
  back.position.set(0, 0.3 + (top - 0.42) / 2, -0.02);
  thermo.add(back);
  add(new THREE.CylinderGeometry(0.3, 0.36, 0.09, 40), steel, 0.045);
  add(new THREE.SphereGeometry(0.125, 32, 20), red, 0.2);
  add(new THREE.CylinderGeometry(r, r, top - 0.2, 24, 1, true), glass, 0.2 + (top - 0.2) / 2, 3);
  add(new THREE.SphereGeometry(r * 1.08, 24, 16), steel, top);
  const columnGeometry = new THREE.CylinderGeometry(r * 0.36, r * 0.36, 1, 16);
  columnGeometry.translate(0, 0.5, 0);
  const column = add(columnGeometry, red, 0.24, 1);
  scene.add(thermo);

  // --- Klepis
  const gltf = await new GLTFLoader().loadAsync(new URL('../assets/klepi.glb', import.meta.url).href);
  const klepis = [0, 1].map((side) => createKlepi(gltf.scene, side));
  klepis.forEach((k) => scene.add(k.root));

  // --- Ball
  const ball = new THREE.Group();
  const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R * U, 48, 32), new THREE.MeshPhysicalMaterial({ roughness: 0.45, clearcoat: 0.3 }));
  ballMesh.castShadow = true;
  const spikes = createSpikes();
  ball.add(ballMesh, spikes);
  scene.add(ball);
  const ballMaps = {};
  const spin = new THREE.Quaternion();
  const axis = new THREE.Vector3(0, 0, 1);
  const squash = { v: 0, a: 0, angle: 0 };

  const bits = createBits(scene);
  let shake = 0;
  let heat = 0;
  let visible = { w: VIEW_W, h: VIEW_H };
  let margin = FLOOR_MARGIN;
  let imageRatio = 16 / 9;
  let roomId = null;

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    visible.h = Math.max(VIEW_H, VIEW_W / camera.aspect);
    visible.w = visible.h * camera.aspect;
    margin = FLOOR_MARGIN + (visible.h - VIEW_H) * 0.42; // Hochformat: Feld in die Mitte, unten Platz für die Finger
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(visible.h / 2 / DIST));
    camera.updateProjectionMatrix();
    fitWall();
  }
  function fitWall() {
    // Rückwand deckt den Ausschnitt immer ganz ab, der gemalte Boden bleibt unten
    const k = (DIST - wall.position.z) / DIST;
    const h = Math.max(visible.h * k, (visible.w * k) / imageRatio) * 1.02;
    wall.scale.set(h * imageRatio, h, 1);
    const middle = visible.h / 2 - margin;
    wall.position.y = middle - (visible.h * k) / 2 + h / 2 - 0.02;
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  async function setRoom(id) {
    if (id === roomId) return;
    roomId = id;
    const room = ROOMS[id];
    sun.color.set(room.light);
    sun.position.set(room.side, 9, 1.6); // fast senkrecht, der Schatten verrät, wo der Ball herunterkommt
    fill.intensity = id === 'nacht' ? 0.7 : 1.1;
    sun.intensity = id === 'nacht' ? 1.9 : 2.6;
    const map = await textures.loadAsync(new URL(`../assets/bild/${id}.webp`, import.meta.url).href).catch(() => null);
    if (!map || roomId !== id) return; // ohne Bild bleibt die ruhige Wandfarbe
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    wall.material.map?.dispose();
    wall.material.map = map;
    wall.material.color.set('#fff');
    wall.material.needsUpdate = true;
    imageRatio = map.image.width / map.image.height;
    fitWall();
    // Das Raumbild beleuchtet und spiegelt sich auch in den Figuren
    const env = map.clone();
    env.mapping = THREE.EquirectangularReflectionMapping;
    env.needsUpdate = true;
    scene.environment?.dispose();
    scene.environment = pmrem.fromEquirectangular(env).texture;
    scene.environmentIntensity = id === 'nacht' ? 0.9 : 0.75;
    env.dispose();
  }

  function setBall(id) {
    if (!BALLS[id]) id = 'volleyball';
    ballMaps[id] ??= paintBall(id);
    ballMesh.material.map = ballMaps[id];
    ballMesh.material.needsUpdate = true;
    spikes.visible = id === 'virus';
  }

  function render(dt, a, b, t, mood = {}) {
    const bx = a.ball.x + (b.ball.x - a.ball.x) * t;
    const by = a.ball.y + (b.ball.y - a.ball.y) * t;
    const jumpCut = Math.abs(b.ball.x - a.ball.x) + Math.abs(b.ball.y - a.ball.y) > 60;
    ball.position.set(px(jumpCut ? b.ball.x : bx), (jumpCut ? b.ball.y : by) * U, 0);
    const hover = b.phase === 'serve';
    spin.setFromAxisAngle(axis, hover ? dt * 0.5 : -b.ball.vx * dt * 1.5);
    ballMesh.quaternion.premultiply(spin);
    spikes.quaternion.copy(ballMesh.quaternion);
    squash.v += (-420 * squash.a - 22 * squash.v) * Math.min(dt, 1 / 40);
    squash.a = clamp(squash.a + squash.v * Math.min(dt, 1 / 40), -0.3, 0.3);
    ball.scale.set(1 + squash.a, 1 - squash.a, 1);

    klepis.forEach((k, side) => {
      const p = a.players[side];
      const q = b.players[side];
      k.update(dt, p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t, q, ball.position, mood.happy === side, mood.sad === side);
    });

    const target = Math.min(1, b.rally / 27);
    heat += (target - heat) * (1 - Math.exp(-dt * (target > heat ? 7 : 2.5)));
    column.scale.y = (top - 0.5) * (0.1 + heat * 0.9);
    red.emissiveIntensity = 0.3 + heat * 0.9;

    bits.update(dt);
    shake = Math.max(0, shake - dt * 3);
    const wobble = reduced.matches ? 0 : shake * shake * 0.06;
    camera.position.set(Math.sin(performance.now() * 0.071) * wobble, visible.h / 2 - margin + Math.cos(performance.now() * 0.083) * wobble, DIST);
    renderer.render(scene, camera);
  }

  /** Ereignis der Simulation sichtbar machen */
  function event(e, colors) {
    if (e.type === 'hit') {
      squash.v = 7;
      klepis[e.side].bump();
      bits.puff(px(e.x), e.y * U, 5, COLORS[colors[e.side]].paint, 1.1);
    } else if (e.type === 'jump') klepis[e.side].jumped();
    else if (e.type === 'land') { klepis[e.side].landed(e.speed); bits.dust(klepis[e.side].root.position.x, 5); }
    else if (e.type === 'ground') { squash.v = Math.min(9, e.speed); bits.dust(px(e.x), 12); shake = Math.min(1, e.speed / 13); }
    else if (e.type === 'net' || e.type === 'wall') squash.v = -4;
    else if (e.type === 'over' && !reduced.matches) bits.confetti(Object.values(COLORS).map((c) => c.paint), COLORS[colors[e.side]].paint);
  }

  return {
    setRoom, setBall, render, event, resize,
    setColor: (side, id) => klepis[side].paint(COLORS[id].paint),
    /** Wo steht x auf dem Bildschirm (0 bis 1)? Und ist der Ball oben aus dem Bild? */
    screenX: (x) => 0.5 + px(x) / visible.w,
    screenY: (y) => 1 - (y * U + margin) / visible.h,
    above: (y) => (y - BALL_R) * U - (visible.h - margin),
    klepis, renderer,
  };
}

function createKlepi(source, side) {
  const model = source.clone(true);
  const materials = new Map();
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    if (!materials.has(o.material.name)) materials.set(o.material.name, o.material.clone());
    o.material = materials.get(o.material.name);
  });
  const shell = materials.get('weiss');
  model.scale.setScalar(KLEPI);
  const lean = new THREE.Group();
  lean.add(model);
  const root = new THREE.Group();
  root.add(lean);
  const head = model.getObjectByName('kopf');
  const antennas = ['fuehler_L', 'fuehler_R'].map((n) => model.getObjectByName(n));
  const toNet = side ? -1 : 1;
  const swing = { x: 0, z: 0, vx: 0, vz: 0 };
  let stretch = 0;
  let stretchSpeed = 0;
  let clock = side * 1.7;
  let walk = 0;
  let droop = 0;
  let cheer = 0;
  let roll = 0;
  let last = { vx: 0, vy: 0 };
  model.rotation.y = toNet * 0.5;

  return {
    root,
    paint(color) { shell.color.set(color); },
    jumped() { stretchSpeed = 4; },
    landed(speed) { stretchSpeed = -Math.min(4.5, speed * 0.28); },
    bump() { stretchSpeed -= 2.6; swing.vx += 5; },
    update(dt, x, y, p, ball, happy, sad) {
      clock += dt;
      const ease = 1 - Math.exp(-dt * 9);
      root.position.set(px(x), y * U, 0);
      cheer += ((happy ? 1 : 0) - cheer) * ease;
      droop += ((sad ? 1 : 0) - droop) * (1 - Math.exp(-dt * 4));
      for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        stretchSpeed += (-190 * stretch - 17 * stretchSpeed) * h;
        stretch += stretchSpeed * h;
        swing.vx += (-150 * swing.x - 7 * swing.vx) * h;
        swing.vz += (-150 * swing.z - 7 * swing.vz) * h;
        swing.x = clamp(swing.x + swing.vx * h, -0.7, 0.7);
        swing.z = clamp(swing.z + swing.vz * h, -0.7, 0.7);
      }
      const s = clamp(stretch, -0.24, 0.24);
      lean.scale.set(1 - s * 0.45, 1 + s, 1 - s * 0.45);
      swing.vz += clamp((p.vx - last.vx) * 0.45, -4, 4);
      swing.vx += clamp((p.vy - last.vy) * 0.12, -3, 3);
      last = { vx: p.vx, vy: p.vy };
      roll += (-p.vx * 0.022 - roll) * ease;
      walk += Math.abs(p.vx) * dt * 3.4;
      const moving = y > 0 ? 0 : Math.min(1, Math.abs(p.vx) / 4);
      lean.rotation.z = roll + Math.sin(walk) * 0.06 * moving + Math.sin(clock * 9) * 0.09 * cheer;
      lean.position.y = Math.abs(Math.sin(walk)) * 0.035 * moving + Math.abs(Math.sin(clock * 7)) * 0.16 * cheer;
      // Er schaut dem Ball nach
      const dx = ball.x - root.position.x;
      const dy = ball.y - (root.position.y + 0.8);
      const look = clamp(Math.atan2(dx, 2.2), -0.85, 0.85);
      const up = clamp(Math.atan2(dy, 2.4), -0.25, 0.6);
      model.rotation.y += (look * 0.55 + toNet * 0.18 - model.rotation.y) * ease * 0.7;
      head.rotation.set(
        head.rotation.x + ((droop > 0.3 ? 0.42 : -up * 0.75) - head.rotation.x) * ease,
        head.rotation.y + (look * 0.5 * (1 - droop) - head.rotation.y) * ease,
        Math.sin(clock * 0.9) * 0.04 + Math.sin(clock * 6) * 0.1 * cheer,
      );
      antennas.forEach((a, i) => a.rotation.set(swing.x + droop * 1, 0, swing.z + (i ? 1 : -1) * (0.1 + droop * 0.5 + Math.sin(clock * 1.7 + i) * 0.05)));
    },
  };
}

/** Balltextur Punkt für Punkt: Volleyballstreifen über Würfelflächen, Tablette mit Bruchrille, Virus gefleckt */
function paintBall(id) {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const context = canvas.getContext('2d');
  const image = context.createImageData(w, h);
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const cream = rgb('#fff8e6'); const yellow = rgb('#ffbf1f'); const petrol = rgb('#0f7478'); const seam = rgb('#6d6552');
  const pink = rgb('#f0607c'); const white = rgb('#fbfaf6'); const green = rgb('#86bf3a'); const deep = rgb('#5d9422');
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const u = (i / w) * Math.PI * 2; const v = (j / h) * Math.PI;
      const d = [Math.cos(u) * Math.sin(v), Math.cos(v), Math.sin(u) * Math.sin(v)];
      let color;
      if (id === 'pille') color = Math.abs(d[1]) < 0.035 ? seam : d[1] > 0 ? pink : white;
      else if (id === 'virus') {
        const n = Math.sin(d[0] * 9 + 1) * Math.sin(d[1] * 8 + 2) * Math.sin(d[2] * 9);
        color = n > 0.32 ? deep : green;
      } else {
        const m = d.map(Math.abs);
        const k = m.indexOf(Math.max(...m));
        const across = d[(k + 1) % 3] / m[k]; // drei Streifen je Würfelfläche, reihum gedreht
        const along = d[(k + 2) % 3] / m[k];
        const band = Math.abs(across) < 0.36 ? 1 : 0;
        const edge = Math.min(Math.abs(Math.abs(across) - 0.36), 1 - Math.abs(across), 1 - Math.abs(along));
        color = edge < 0.022 ? seam : band ? [cream, yellow, petrol][k] : [yellow, petrol, cream][k];
      }
      const o = (j * w + i) * 4;
      image.data[o] = color[0]; image.data[o + 1] = color[1]; image.data[o + 2] = color[2]; image.data[o + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function createSpikes() {
  const group = new THREE.Group();
  const stem = new THREE.CylinderGeometry(0.014, 0.02, 0.07, 8);
  const knob = new THREE.SphereGeometry(0.034, 12, 8);
  const material = new THREE.MeshStandardMaterial({ color: '#d8392b', roughness: 0.5 });
  const count = 22;
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const a = i * 2.39996;
    const n = new THREE.Vector3(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
    const spike = new THREE.Group();
    const s = new THREE.Mesh(stem, material); s.position.y = BALL_R * U + 0.02;
    const k = new THREE.Mesh(knob, material); k.position.y = BALL_R * U + 0.06;
    spike.add(s, k);
    spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    group.add(spike);
  }
  return group;
}

/** Staub, Funken und Konfetti aus einem gemeinsamen Vorrat */
function createBits(scene) {
  const MAX = 220;
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.92, toneMapped: false }), MAX);
  const round = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 10, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, toneMapped: false }), MAX);
  const list = [mesh, round].map((m) => {
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(m);
    for (let i = 0; i < MAX; i++) { m.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); m.setColorAt(i, new THREE.Color('#fff')); }
    return { m, next: 0, items: Array(MAX).fill(null) };
  });
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  function spawn(pool, item) {
    const i = pool.next;
    pool.next = (i + 1) % MAX;
    pool.items[i] = { age: 0, rx: 0, rz: 0, ...item };
    pool.m.setColorAt(i, color.set(item.color));
    pool.m.instanceColor.needsUpdate = true;
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  return {
    dust(x, n) { for (let i = 0; i < n; i++) spawn(list[1], { x: x + rnd(-0.2, 0.2), y: 0.04, z: rnd(-0.1, 0.4), vx: rnd(-1.3, 1.3), vy: rnd(0.2, 0.9), g: -1.2, size: rnd(0.05, 0.12), life: rnd(0.3, 0.6), color: '#fff8e6' }); },
    puff(x, y, n, tint, power) { for (let i = 0; i < n; i++) { const a = rnd(0, 6.28); spawn(list[1], { x, y, z: 0.2, vx: Math.cos(a) * power * rnd(0.6, 1.5), vy: Math.sin(a) * power * rnd(0.6, 1.5), g: -2, size: rnd(0.04, 0.08), life: rnd(0.25, 0.45), color: tint }); } },
    confetti(colors, main) {
      for (let i = 0; i < 170; i++) spawn(list[0], { x: rnd(-4.2, 4.2), y: rnd(4.4, 7), z: rnd(-1, 1.2), vx: rnd(-0.4, 0.4), vy: rnd(-1.7, -0.8), g: 0, size: rnd(0.07, 0.13), life: 6, color: i % 2 ? main : colors[i % colors.length], flutter: rnd(3, 8), keep: true });
    },
    update(dt) {
      for (const pool of list) {
        pool.items.forEach((p, i) => {
          if (!p) return;
          p.age += dt;
          p.vy += p.g * dt;
          p.x += p.vx * dt; p.y += p.vy * dt;
          if (p.y < 0.02) { p.y = 0.02; p.vy = 0; p.vx = 0; }
          else if (p.flutter) { p.rx += p.flutter * dt; p.rz += p.flutter * 0.6 * dt; p.x += Math.sin(p.age * p.flutter) * 0.4 * dt; }
          const k = Math.max(0, 1 - p.age / p.life);
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(p.y <= 0.02 && p.flutter ? -1.57 : p.rx, 0, p.rz);
          dummy.scale.setScalar(p.size * (p.keep ? Math.min(1, k * 5) : k));
          dummy.updateMatrix();
          pool.m.setMatrixAt(i, dummy.matrix);
          if (k === 0) pool.items[i] = null;
        });
        pool.m.instanceMatrix.needsUpdate = true;
      }
    },
  };
}

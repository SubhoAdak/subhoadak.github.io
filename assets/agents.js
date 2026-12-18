/* ==========================================================
   Governed guide agents — NAVI (humanoid guide), SENTRY (guardrail drone),
   VECTOR (route solver) and the UFO (transport)
   Every action runs through: intent → route → policy → approval → act → log.
   Scripted lines only: no model calls, no tracking, no storage.
   ========================================================== */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const $ = (s, el = document) => el.querySelector(s);

/* ---------------- Policy: what the agents may and may not do ---------------- */
const POLICY = {
  'nav.in_site':        { decision: 'allow',    text: 'Move around this site' },
  'ui.explain':         { decision: 'allow',    text: 'Explain what is on screen' },
  'nav.call':           { decision: 'allow',    text: 'Come to a spot you choose (VECTOR plans, the UFO carries)' },
  'link.open_external': { decision: 'approval', text: 'Open another website (needs your approval)' },
  'act.on_behalf':      { decision: 'deny',     text: 'Send email or messages for you' },
  'data.collect':       { decision: 'deny',     text: 'Track, record or store anything about you' },
  'model.call':         { decision: 'deny',     text: 'Call an AI model (every line is pre-approved)' },
  'agent.emote':        { decision: 'allow',    text: 'Show emotion (cosmetic only, changes nothing)' },
  'agent.retaliate':    { decision: 'deny',     text: 'Retaliate against you, however annoyed (never)' },
  'agent.wellbeing':    { decision: 'allow',    text: 'Cool an over-stimulated agent down' },
};
const COLORS = { allow: 0x7cf5d2, approval: 0xffb86b, deny: 0xff5d6c };

/* ---------------- DOM: canvas, bubble, hit-box, governance pill + drawer ---------------- */
const ui = document.createElement('div');
ui.className = 'agents';
ui.innerHTML = `
  <canvas class="agents__calc" aria-hidden="true"></canvas>
  <canvas class="agents__gl" aria-hidden="true"></canvas>
  <button class="agents__hit" type="button" aria-label="Open the NAVI agent menu"></button>
  <div class="agents__bubble" role="status" aria-live="polite">
    <div class="ab__head mono"><span class="ab__who"><i></i>NAVI · guide agent</span><span class="ab__step"></span></div>
    <p class="ab__text"></p>
    <div class="ab__actions"></div>
    <div class="ab__pipe mono" aria-label="Governance pipeline">
      <span data-k="intent">Intent</span><span data-k="route">Route</span><span data-k="policy">Policy</span>
      <span data-k="approval">Approval</span><span data-k="act">Act</span><span data-k="log">Log</span>
    </div>
    <div class="ab__detail mono"></div>
  </div>
  <button class="agents__pill mono" type="button" aria-expanded="false">
    <span class="dot"></span><span class="agents__pill-label">Governed agents</span><b class="agents__count">0</b>
  </button>
  <aside class="agents__drawer" aria-label="Agent audit log" hidden>
    <header><div><span class="mono">Enterprise AI Subsystem</span><h4>Agent governance</h4></div>
      <button class="ad__close" type="button" aria-label="Close">✕</button></header>
    <p class="ad__note">NAVI, SENTRY, VECTOR and the UFO run entirely in your browser. NAVI stays put and only moves when you call it. They make no AI model calls: every line comes from an approved script. Nothing is tracked or stored.</p>
    <div class="ad__tabs mono"><button class="on" data-tab="log">Audit log</button><button data-tab="policy">Policy</button></div>
    <ol class="ad__log"></ol>
    <ul class="ad__policy" hidden></ul>
    <div class="ad__foot">
      <button class="ad__kill" type="button"><span></span>Stop all agents</button>
      <span class="mono">Human override always wins</span>
    </div>
  </aside>`;
document.body.appendChild(ui);

const calcCv = $('.agents__calc', ui), cx2 = calcCv.getContext('2d');
const canvas = $('.agents__gl', ui), hit = $('.agents__hit', ui), bubble = $('.agents__bubble', ui);
const bText = $('.ab__text', bubble), bActions = $('.ab__actions', bubble), bStep = $('.ab__step', bubble);
const bPipe = $('.ab__pipe', bubble), bDetail = $('.ab__detail', bubble);
const pill = $('.agents__pill', ui), pillLabel = $('.agents__pill-label', ui), pillCount = $('.agents__count', ui);
const drawer = $('.agents__drawer', ui), logList = $('.ad__log', drawer), policyList = $('.ad__policy', drawer);

policyList.innerHTML = Object.entries(POLICY).map(([k, p]) =>
  `<li><code>${k}</code><span>${p.text}</span><b class="d-${p.decision}">${p.decision === 'approval' ? 'ASK' : p.decision.toUpperCase()}</b></li>`).join('');

/* ---------------- Three.js: renderer, pixel-mapped perspective camera ---------------- */
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
const camera = new THREE.PerspectiveCamera(28, 1, 1, 5000);
scene.add(new THREE.HemisphereLight(0xe8fffa, 0x1a1530, 0.9));
const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(-300, 500, 600); scene.add(key);
const rim = new THREE.DirectionalLight(0x7cf5d2, 2.2); rim.position.set(400, 200, -500); scene.add(rim);
const rim2 = new THREE.DirectionalLight(0x8b7cff, 1.2); rim2.position.set(-400, -100, -400); scene.add(rim2);

let W = innerWidth, H = innerHeight;
function resize() {
  W = innerWidth; H = innerHeight;
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  camera.position.set(0, 0, (H / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  camera.updateProjectionMatrix();
  const dpr = Math.min(devicePixelRatio, 2);
  calcCv.width = W * dpr; calcCv.height = H * dpr; cx2.setTransform(dpr, 0, 0, dpr, 0, 0);
}
resize(); addEventListener('resize', resize);
const toWorld = (x, y) => new THREE.Vector3(x - W / 2, H / 2 - y, 0);

/* ---------------- Materials ---------------- */
const M = {
  shell: new THREE.MeshPhysicalMaterial({ color: 0xf1f4f7, metalness: 0.2, roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.12 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x1b1f29, metalness: 0.85, roughness: 0.32 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x04060a, metalness: 0.6, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.02 }),
  glow: new THREE.MeshBasicMaterial({ color: 0x7cf5d2 }),
  amber: new THREE.MeshBasicMaterial({ color: 0xffb86b }),
  eye: new THREE.MeshBasicMaterial({ color: 0x7cf5d2 }),
  core: new THREE.MeshBasicMaterial({ color: 0x7cf5d2 }),
  thrust: new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPow: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `varying vec2 vUv; uniform float uTime, uPow;
      void main(){ float along = vUv.y;                       // 1 at the nozzle, 0 at the tip
        float edge = sin(vUv.x * 3.14159 * 2.0) * .5 + .5;
        float flick = .85 + .15 * sin(uTime * 40. + vUv.y * 20.);
        float a = pow(along, 2.2) * (.35 + .65 * edge) * flick * uPow;
        vec3 c = mix(vec3(.55,.49,1.), vec3(.75,1.,.95), pow(along, 3.));
        gl_FragColor = vec4(c, a * .55); }`,
  }),
};
const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };

/* ---------------- NAVI: procedural humanoid android ---------------- */
function buildNavi() {
  const root = new THREE.Group();          // screen-space anchor (torso centre)
  const body = new THREE.Group(); root.add(body);
  body.position.y = -40;                    // body origin = hover base

  // hover base + thruster
  const pelvis = mesh(new THREE.SphereGeometry(15, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.shell, 0, 10, 0);
  body.add(pelvis);
  const ring = mesh(new THREE.TorusGeometry(9.5, 1.6, 12, 48), M.glow, 0, -3, 0); ring.rotation.x = Math.PI / 2; body.add(ring);
  const cone = mesh(new THREE.ConeGeometry(9, 30, 32, 1, true), M.thrust, 0, -18, 0); cone.rotation.x = Math.PI; body.add(cone);
  body.add(mesh(new THREE.SphereGeometry(5.5, 20, 14), new THREE.MeshBasicMaterial({ color: 0xd9fff4 }), 0, -3, 0));

  // torso
  const torso = mesh(new THREE.CapsuleGeometry(15, 16, 10, 32), M.shell, 0, 26, 0); torso.scale.set(1.12, 1, 0.86); body.add(torso);
  const plate = mesh(new THREE.CylinderGeometry(7.5, 7.5, 2, 40), M.glass, 0, 30, 12.2); plate.rotation.x = Math.PI / 2; body.add(plate);
  const core = mesh(new THREE.SphereGeometry(4, 24, 16), M.core, 0, 30, 13.4); body.add(core);
  const coreRing = mesh(new THREE.TorusGeometry(6, 0.7, 10, 40), M.core, 0, 30, 13.4); body.add(coreRing);
  const belt = mesh(new THREE.TorusGeometry(15.5, 1.4, 12, 48), M.dark, 0, 15, 0); belt.rotation.x = Math.PI / 2; belt.scale.set(1.1, 0.86, 1); body.add(belt);

  // neck + head
  body.add(mesh(new THREE.CylinderGeometry(4, 5, 7, 20), M.dark, 0, 47, 0));
  const head = new THREE.Group(); head.position.set(0, 50, 0); body.add(head);
  const skull = mesh(new THREE.SphereGeometry(20, 48, 32), M.shell, 0, 15, 0); skull.scale.set(1.08, 0.92, 1); head.add(skull);
  const visor = mesh(new THREE.SphereGeometry(20.5, 64, 32, Math.PI / 2 - 1.05, 2.1, Math.PI / 2 - 0.38, 0.76), M.glass, 0, 15, 0);
  visor.scale.set(1.08, 0.92, 1); head.add(visor);
  const visorLine = mesh(new THREE.TorusGeometry(20.6, 0.45, 6, 64, 2.1), M.glow, 0, 15 - 20.6 * 0.92 * Math.sin(0.38) * 0.98, 0);
  visorLine.rotation.set(Math.PI / 2, 0, -Math.PI / 2 - 1.05); visorLine.scale.set(1.08, 1, 1); head.add(visorLine);
  const eyes = new THREE.Group(); eyes.position.set(0, 15.5, 20.9); head.add(eyes);
  const eyeGeo = new THREE.CapsuleGeometry(2.3, 3.2, 4, 12);
  const eyeL = mesh(eyeGeo, M.eye, -6.8, 0, 0), eyeR = mesh(eyeGeo, M.eye, 6.8, 0, 0);
  eyeL.rotation.z = eyeR.rotation.z = Math.PI / 2; eyes.add(eyeL, eyeR);
  for (const s of [-1, 1]) {
    const ear = mesh(new THREE.CylinderGeometry(5.2, 5.2, 4, 28), M.dark, s * 21.6, 15, 0); ear.rotation.z = Math.PI / 2; head.add(ear);
    const er = mesh(new THREE.TorusGeometry(3.6, 0.7, 8, 28), M.glow, s * 23.8, 15, 0); er.rotation.y = Math.PI / 2; head.add(er);
  }
  head.add(mesh(new THREE.CylinderGeometry(0.8, 0.8, 11, 8), M.dark, 0, 38, 0));
  const tip = mesh(new THREE.SphereGeometry(2.6, 16, 12), M.amber, 0, 44.5, 0); head.add(tip);

  // arms: shoulder → upper → elbow → forearm → hand
  const arms = {};
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Group(); shoulder.position.set(s * 20.5, 36, 0); body.add(shoulder);
    shoulder.add(mesh(new THREE.SphereGeometry(5.6, 24, 16), M.dark));
    const pad = mesh(new THREE.SphereGeometry(7.4, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.shell, 0, 1.5, 0); pad.scale.set(1, 0.8, 1); shoulder.add(pad);
    const padGlow = mesh(new THREE.TorusGeometry(7.3, 0.45, 6, 40), M.glow, 0, 1.6, 0); padGlow.rotation.x = Math.PI / 2; shoulder.add(padGlow);
    shoulder.add(mesh(new THREE.CapsuleGeometry(4, 9, 6, 16), M.shell, 0, -9, 0));
    const elbow = new THREE.Group(); elbow.position.y = -17.5; shoulder.add(elbow);
    elbow.add(mesh(new THREE.SphereGeometry(3.9, 20, 12), M.dark));
    elbow.add(mesh(new THREE.CapsuleGeometry(3.6, 8, 6, 16), M.shell, 0, -7.5, 0));
    const hand = mesh(new THREE.SphereGeometry(4.3, 20, 14), M.dark, 0, -16, 0); elbow.add(hand);
    hand.add(mesh(new THREE.TorusGeometry(4.4, 0.55, 8, 24), M.glow));
    arms[s] = { shoulder, elbow, rz: s * 0.2, ez: 0, rx: 0 };
  }
  return { root, body, head, eyes, eyeL, eyeR, core, coreRing, cone, ring, tip, arms };
}

/* ---------------- SENTRY: guardrail drone ---------------- */
function buildSentry() {
  const root = new THREE.Group();
  const ball = mesh(new THREE.SphereGeometry(8, 32, 24), M.shell); root.add(ball);
  const band = mesh(new THREE.TorusGeometry(10.5, 1.3, 12, 48), M.dark); band.rotation.x = Math.PI / 2; root.add(band);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x7cf5d2 });
  const eye = mesh(new THREE.SphereGeometry(2.8, 16, 12), eyeMat, 0, 0, 7.4); root.add(eye);
  for (const s of [-1, 1]) { const fin = mesh(new THREE.BoxGeometry(7, 1.2, 4), M.dark, s * 13, 0, 0); root.add(fin); }
  const shieldMat = new THREE.MeshBasicMaterial({ color: 0x7cf5d2, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const shield = mesh(new THREE.TorusGeometry(1, 0.05, 8, 72), shieldMat); scene.add(shield);
  const beamMat = new THREE.LineBasicMaterial({ color: 0x7cf5d2, transparent: true, opacity: 0, blending: THREE.AdditiveBlending });
  const beamGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const beam = new THREE.Line(beamGeo, beamMat); scene.add(beam);
  return { root, band, eye, eyeMat, shield, shieldMat, beam, beamMat, beamGeo };
}

/* ---------------- VECTOR: route-solver drone (amber) ---------------- */
function buildVector() {
  const root = new THREE.Group();
  const amber = new THREE.MeshBasicMaterial({ color: 0xffb86b });
  const cage = new THREE.Mesh(new THREE.IcosahedronGeometry(9, 0), new THREE.MeshBasicMaterial({ color: 0xffb86b, wireframe: true }));
  root.add(cage);
  root.add(mesh(new THREE.SphereGeometry(3.6, 16, 12), amber));
  const ring = mesh(new THREE.TorusGeometry(12.5, 0.7, 8, 48), M.dark); ring.rotation.x = Math.PI / 2; root.add(ring);
  root.visible = false;
  return { root, cage, ring };
}

/* ---------------- UFO: transport saucer NAVI rides on ---------------- */
function buildUfo() {
  const root = new THREE.Group();
  const disc = mesh(new THREE.SphereGeometry(48, 64, 24), M.shell); disc.scale.set(1, 0.2, 1); root.add(disc);
  const skirt = mesh(new THREE.SphereGeometry(30, 48, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.dark, 0, -3, 0); skirt.scale.set(1, 0.42, 1); root.add(skirt);
  const rimBand = mesh(new THREE.TorusGeometry(47, 1.6, 10, 80), M.dark); rimBand.rotation.x = Math.PI / 2; root.add(rimBand);
  const dome = mesh(new THREE.SphereGeometry(17, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshPhysicalMaterial({ color: 0x7cf5d2, metalness: 0.1, roughness: 0.05, transmission: 0.6, transparent: true, opacity: 0.55, clearcoat: 1 }), 0, 7, 0);
  dome.scale.set(1, 0.5, 1); root.add(dome);
  const lights = [];
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2;
    const m = new THREE.MeshBasicMaterial({ color: 0x7cf5d2 });
    const l = mesh(new THREE.SphereGeometry(2.1, 10, 8), m, Math.cos(a) * 41, 1.5, Math.sin(a) * 41); root.add(l); lights.push(m);
  }
  const under = mesh(new THREE.TorusGeometry(14, 1.8, 10, 40), new THREE.MeshBasicMaterial({ color: 0xb6fff0 }), 0, -12, 0); under.rotation.x = Math.PI / 2; root.add(under);
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPow: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `varying vec2 vUv; uniform float uTime, uPow;
      void main(){ float bands = .6 + .4 * sin(vUv.y * 40. + uTime * 12.);
        float a = pow(vUv.y, 1.3) * bands * uPow;
        gl_FragColor = vec4(vec3(.55,1.,.9), a * .5); }`,
  });
  const beam = mesh(new THREE.CylinderGeometry(14, 40, 120, 40, 1, true), beamMat, 0, -72, 0); root.add(beam);
  root.visible = false;
  return { root, lights, beamMat, dome };
}

const navi = buildNavi(), sentry = buildSentry(), vector = buildVector(), ufo = buildUfo();
scene.add(navi.root, sentry.root, vector.root, ufo.root);
const steamTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,.95)'); r.addColorStop(.5, 'rgba(255,220,220,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const steam = Array.from({ length: 18 }, () => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, opacity: 0, depthWrite: false }));
  scene.add(sp); return { sp, life: 0, vx: 0, vy: 0 }; });
let steamNext = 0;
const naviScale = coarse || W < 700 ? 0.9 : 1.4;
navi.root.scale.setScalar(naviScale);
sentry.root.scale.setScalar(naviScale);
vector.root.scale.setScalar(naviScale);
ufo.root.scale.setScalar(naviScale * 1.35);

/* ---------------- State ---------------- */
const S = {
  on: true,
  pos: { x: W + 160, y: H - 150 }, vel: { x: 0, y: 0 }, target: { x: W - 110, y: H - 150 },
  mouse: { x: W / 2, y: H / 2, t: performance.now(), vx: 0 },
  mode: 'home',                        // home (stay put, watch the cursor) | tour | talk
  home: null, aim: false, calc: null, ride: null, vec: null,
  wave: 0, point: null, blink: 0, thinking: false,
  sentry: { x: W, y: H, check: null },
  busy: false, log: [], hinted: new Set(), lastHint: 0, toured: false, greeted: false,
  anger: 0, level: 0, reacting: false, tantrum: 0, sulk: 0, flinch: 0,
  press: null, dragging: false, dragDist: 0, pokes: [], saidWhoa: false,
};
const homeSpot = () => S.home ? { x: clamp(S.home.x, 60, W - 60), y: clamp(S.home.y, 120, H - 80) } : dock();
const dock = () => (W < 700 ? { x: W - 58, y: H - (bubble.classList.contains('show') ? (bubble.offsetHeight || 170) + 150 : 120) } : { x: W - 110, y: H - 150 });

addEventListener('pointermove', e => {
  const now = performance.now();
  S.mouse.vx = (e.clientX - S.mouse.x) / Math.max(1, now - S.mouse.t);
  S.mouse.x = e.clientX; S.mouse.y = e.clientY; S.mouse.t = now;
  const d = Math.hypot(e.clientX - S.pos.x, e.clientY - S.pos.y);
  if (d < 110 * naviScale && S.on && S.mode !== 'tour' && now - (S.lastWave || 0) > 6000) { S.lastWave = now; S.wave = now + 1600; }
}, { passive: true });

/* ---------------- Bubble ---------------- */
let typing = 0;
async function say(text, { actions = [], step = '' } = {}) {
  const my = ++typing;
  bubble.classList.add('show');
  bStep.textContent = step;
  bActions.innerHTML = '';
  if (reduceMotion) bText.textContent = text;
  else {
    bText.textContent = '';
    for (let i = 0; i < text.length && my === typing; i += 2) { bText.textContent = text.slice(0, i + 2); await sleep(14); }
  }
  if (my !== typing) return null;
  return new Promise(res => {
    if (!actions.length) return res(null);
    actions.forEach(([label, value, cls = '']) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = `ab__btn ${cls}`; b.textContent = label;
      b.addEventListener('click', () => res(value));
      bActions.appendChild(b);
    });
  });
}
function hush() { typing++; bubble.classList.remove('show'); }

/* ---------------- Governance pipeline ---------------- */
function logEntry(agent, intent, policy, decision, note = '') {
  const t = new Date();
  S.log.unshift({ t, agent, intent, policy, decision, note });
  pillCount.textContent = S.log.length;
  pill.classList.remove('bump'); void pill.offsetWidth; pill.classList.add('bump');
  const li = document.createElement('li');
  li.innerHTML = `<time class="mono">${t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time>
    <span class="ad__agent mono">${agent}</span><code>${intent}</code>
    <b class="d-${decision === 'approved' ? 'allow' : decision === 'declined' ? 'deny' : decision}">${decision.toUpperCase()}</b>
    <small>${policy}${note ? ' · ' + note : ''}</small>`;
  logList.prepend(li);
}

/** Run one action through intent → route → policy → approval → act → log. Returns true if it may proceed. */
async function govern({ intent, policy, agent = 'NAVI', approvalText = null, preApproved = false }) {
  const rule = POLICY[policy];
  const fast = reduceMotion ? 0 : 1;
  bubble.classList.add('show');
  bPipe.querySelectorAll('span').forEach(s => s.className = '');
  const mark = async (k, cls = 'ok', ms = 170) => { const el = bPipe.querySelector(`[data-k="${k}"]`); el.className = 'run'; await sleep(ms * fast); el.className = cls; };
  bDetail.innerHTML = `<span>${intent}</span>`;
  S.thinking = true;
  await mark('intent');
  bDetail.innerHTML = `<span>${intent}</span> → <span>${agent}</span>`;
  await mark('route');
  // SENTRY flies in and checks the policy
  S.sentry.check = { color: COLORS[rule.decision], until: performance.now() + 1300 };
  await sleep(380 * fast);
  bDetail.innerHTML = `<span>${intent}</span> → ${agent} · <span class="d-${rule.decision}">${policy}: ${rule.decision === 'approval' ? 'needs approval' : rule.decision}</span>`;
  if (rule.decision === 'deny') {
    await mark('policy', 'no');
    ['approval', 'act'].forEach(k => bPipe.querySelector(`[data-k="${k}"]`).className = 'skip');
    await mark('log', 'ok', 120);
    S.thinking = false;
    logEntry('SENTRY', intent, policy, 'deny');
    return false;
  }
  await mark('policy');
  let approved = true;
  if (rule.decision === 'approval' && !preApproved) {
    bPipe.querySelector('[data-k="approval"]').className = 'wait';
    S.thinking = false;
    const v = await say(approvalText || 'This needs your approval.', { actions: [['Approve', true, 'ab__btn--ok'], ['Decline', false]] });
    approved = v === true;
    bPipe.querySelector('[data-k="approval"]').className = approved ? 'ok' : 'no';
  } else {
    await mark('approval', 'ok', 120);
  }
  if (approved) await mark('act', 'ok', 140);
  else bPipe.querySelector('[data-k="act"]').className = 'skip';
  await mark('log', 'ok', 120);
  S.thinking = false;
  logEntry(agent, intent, policy, rule.decision === 'approval' ? (approved ? 'approved' : 'declined') : 'allow', preApproved ? 'tour consent' : '');
  return approved;
}

/* ---------------- Scrolling helpers ---------------- */
async function scrollToEl(el) {
  const top = el.getBoundingClientRect().top + scrollY - 70;
  scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' });
  let last = -1, still = 0;
  for (let i = 0; i < 60; i++) { await sleep(50); if (Math.abs(scrollY - last) < 1) { if (++still > 4) break; } else still = 0; last = scrollY; }
}

/* ---------------- Tour ---------------- */
const TOUR = [
  ['#hero', 'This is Subhagato Adak, Principal GenAI Lead at NIQ. I will take you through his work, one section at a time.'],
  ['#about', 'The profile. Almost ten years taking AI from idea to production. Each number says where it came from.'],
  ['#journey', 'The journey. Keep scrolling here and the timeline moves sideways, from Nielsen in 2018 to NIQ today.'],
  ['#subsystem', 'The Enterprise AI Subsystem. I run on a version of it: everything I do is classified, routed, checked and logged.'],
  ['#products', 'Products he has shipped at work, including Cadence AI and the AI Subsystem itself.'],
  ['#lab', 'The Lab: his own products, guides and research. Hover a card to see the site running. Opening a site needs your approval.'],
  ['#contact', 'That is the tour. If you want to talk, the links are here. I will not send anything for you: that is against my policy.'],
];
async function tour() {
  if (S.busy) return; S.busy = true;
  const ok = await govern({ intent: 'tour.start', policy: 'nav.in_site' });
  if (!ok) { S.busy = false; return; }
  S.mode = 'tour'; S.toured = true;
  for (let i = 0; i < TOUR.length; i++) {
    if (!S.on || S.mode !== 'tour') break;
    const [sel, line] = TOUR[i];
    const el = $(sel); if (!el) continue;
    await govern({ intent: `nav.goto(${sel})`, policy: 'nav.in_site', preApproved: true });
    // fly to the right edge, beside the section heading
    S.target = W < 700 ? dock() : { x: W - 170, y: H * 0.66 };
    await scrollToEl(el);
    S.point = { x: W * 0.28, y: H * 0.22, until: performance.now() + 3500 };
    const last = i === TOUR.length - 1;
    const v = await say(line, { step: `Step ${i + 1} of ${TOUR.length}`, actions: last ? [['Finish', 'end', 'ab__btn--ok']] : [['Next →', 'next', 'ab__btn--ok'], ['End tour', 'end']] });
    if (v !== 'next') break;
  }
  S.mode = 'home'; S.point = null; S.busy = false;
  await say('Tour finished. I will go back to my spot. Double-click anywhere to call me.', {});
  setTimeout(() => { if (!S.busy) hush(); }, 3800);
}

/* ---------------- Menu (click NAVI) ---------------- */
async function menu() {
  if (S.busy) return;
  S.busy = true;
  const v = await say('How can I help? Every option runs through my governance pipeline.', {
    actions: [['Take the tour', 'tour', 'ab__btn--ok'], ['Call me somewhere', 'aim'], ['Audit log', 'log'], ['Close', 'close']],
  });
  S.busy = false;
  if (v === 'tour') return tour();
  if (v === 'aim') return startAim();
  if (v === 'log') openDrawer(true);
  hush();
}
/* ---------------- Drag & poke: NAVI has feelings (cosmetic, still governed) ---------------- */
hit.style.touchAction = 'none';
hit.addEventListener('pointerdown', e => {
  if (!S.on || S.ride) return;
  S.press = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: 0 };
  hit.setPointerCapture(e.pointerId);
});
hit.addEventListener('pointermove', e => {
  const pr = S.press; if (!pr) return;
  if (e.pointerType === 'mouse' && e.buttons === 0) return release();   // button already up: never stay stuck
  const d = Math.hypot(e.clientX - pr.lx, e.clientY - pr.ly);
  pr.moved += d; pr.lx = e.clientX; pr.ly = e.clientY;
  if (pr.moved < 8) return;
  if (!S.dragging) {
    S.dragging = true; hit.classList.add('grabbing');
    if (S.mode === 'tour') endTourQuietly();
    if (!S.reacting && S.anger < 0.3 && !S.saidWhoa) { S.saidWhoa = true; say('Whoa! Where are we going?'); }
  }
  S.vel.x = e.clientX - S.pos.x; S.vel.y = (e.clientY + 34 * naviScale) - S.pos.y;
  S.pos.x = e.clientX; S.pos.y = e.clientY + 34 * naviScale;
  S.dragDist += d;
  if (S.tantrum < performance.now()) S.anger = Math.min(1.25, S.anger + d * 0.0002);
});
function release() {
  const pr = S.press; S.press = null; hit.classList.remove('grabbing');
  if (!pr) return;
  if (!S.dragging) { poke(); return; }
  S.dragging = false; S.saidWhoa = false;
  // wherever you drop NAVI becomes its new spot
  S.vel.x = S.vel.y = 0;
  S.home = { x: clamp(S.pos.x, 60, W - 60), y: clamp(S.pos.y, 120, H - 80) };
  if (!S.reacting && S.anger < 0.3) { say('Thanks for the ride. I will wait right here.'); setTimeout(() => { if (!S.busy && !S.reacting) hush(); }, 2000); }
}
hit.addEventListener('pointerup', release);
hit.addEventListener('pointercancel', release);
hit.addEventListener('lostpointercapture', release);
addEventListener('pointerup', release);
addEventListener('blur', release);
document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
hit.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); menu(); } });

/* ---------------- Calling NAVI: click it, then click a spot — or double-click anywhere ---------------- */
let aimTimer = 0;
function startAim() {
  if (!S.on || S.ride || S.busy) return;
  S.aim = true; document.documentElement.classList.add('agents-aim');
  clearTimeout(aimTimer); aimTimer = setTimeout(() => { if (S.aim) { cancelAim(); hush(); } }, 15000);
  say('Click anywhere and I will come to you. VECTOR plans the route, the UFO gives me a ride.', {
    actions: [['Take the tour', 'tour', 'ab__btn--ok'], ['Audit log', 'log'], ['Cancel', 'cancel']],
  }).then(v => {
    if (v == null) return;
    cancelAim();
    if (v === 'tour') return tour();
    if (v === 'log') openDrawer(true);
    hush();
  });
}
function cancelAim() { S.aim = false; clearTimeout(aimTimer); document.documentElement.classList.remove('agents-aim'); }
const onAgentUi = e => e.target.closest && e.target.closest('.agents__hit, .agents__bubble, .agents__pill, .agents__drawer');
addEventListener('click', e => {
  if (!S.aim || onAgentUi(e)) return;
  e.preventDefault(); e.stopPropagation();
  callTo(e.clientX, e.clientY);
}, true);
addEventListener('dblclick', e => {
  if (!S.on || onAgentUi(e) || e.target.closest('input, textarea, [contenteditable]')) return;
  getSelection()?.removeAllRanges();
  callTo(e.clientX, e.clientY);
});
addEventListener('keydown', e => { if (e.key === 'Escape' && S.aim) { cancelAim(); hush(); } });

const easeIO = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const bez = (A, C, B, q) => ({ x: (1 - q) * (1 - q) * A.x + 2 * (1 - q) * q * C.x + q * q * B.x, y: (1 - q) * (1 - q) * A.y + 2 * (1 - q) * q * C.y + q * q * B.y });

async function callTo(x, y) {
  cancelAim();
  if (!S.on || S.ride || S.calc) return;
  if (S.mode === 'tour') endTourQuietly();
  const B = { x: clamp(x, 70, W - 70), y: clamp(y + 22 * naviScale, 130, H - 70) };
  const A = { x: S.pos.x, y: S.pos.y };
  const d = Math.hypot(B.x - A.x, B.y - A.y);
  if (d < 40) { say('I am already here.'); setTimeout(() => { if (!S.busy) hush(); }, 1400); return; }
  S.busy = true; S.mode = 'talk';
  const ok = await govern({ intent: `nav.call(${Math.round(x)}, ${Math.round(y)})`, policy: 'nav.call' });
  if (!ok) { S.busy = false; S.mode = 'home'; return; }
  // 1. VECTOR solves the route
  const lift = clamp(d * 0.38, 60, 260);
  const C = { x: (A.x + B.x) / 2, y: Math.max(40, Math.min(A.y, B.y) - lift) };
  const speed = 900, flyMs = clamp(d / speed * 1000 * 1.25, 900, 1900);
  say('VECTOR, plot me a route.'); setTimeout(() => { if (S.calc && !S.reacting) hush(); }, 1300);
  S.calc = { A, B, C, d, t0: performance.now(), dur: 2600, fade: 0, flyMs };
  logEntry('VECTOR', `route.solve(d=${Math.round(d)}px)`, 'nav.call', 'allow');
  await sleep(2750);
  // 2. the UFO comes to pick NAVI up and carries it along the solved arc
  logEntry('UFO', 'transport.dispatch(NAVI)', 'nav.call', 'allow');
  await new Promise(res => { S.ride = { A, B, C, t0: performance.now(), flyMs, res, from: { x: A.x + (A.x > W / 2 ? 260 : -260), y: -140 } }; });
  S.calc = null;
  S.home = { x: B.x, y: B.y }; S.mode = 'home'; S.busy = false;
  say('Here I am. I will wait right here.');
  setTimeout(() => { if (!S.busy && !S.reacting) hush(); }, 2200);
}

/* ---------------- Geometry overlay (VECTOR's working) ---------------- */
const MONO = '11px "JetBrains Mono", ui-monospace, Menlo, monospace';
function seg(p, a, b) { return clamp((p - a) / (b - a), 0, 1); }
function label(text, x, y, color, align = 'left') {
  cx2.font = MONO; cx2.textAlign = align; cx2.textBaseline = 'middle';
  const w = cx2.measureText(text).width;
  let px = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  px = clamp(px, 10, W - w - 12); y = clamp(y, 16, H - 16); x = px; cx2.textAlign = 'left';
  cx2.fillStyle = 'rgba(10,12,16,.78)'; cx2.fillRect(px - 6, y - 10, w + 12, 20);
  cx2.strokeStyle = color; cx2.globalAlpha *= 0.5; cx2.strokeRect(px - 6 + .5, y - 10 + .5, w + 11, 19); cx2.globalAlpha /= 0.5;
  cx2.fillStyle = color; cx2.fillText(text, x, y + 0.5);
}
function drawOverlay(now) {
  cx2.clearRect(0, 0, W, H);
  const AMB = '#ffb86b', MINT = '#7cf5d2';
  if (S.aim) {      // live preview while choosing a spot
    const m = S.mouse, d = Math.hypot(m.x - S.pos.x, m.y - S.pos.y);
    cx2.save(); cx2.setLineDash([4, 6]); cx2.strokeStyle = 'rgba(124,245,210,.55)'; cx2.lineWidth = 1;
    cx2.beginPath(); cx2.moveTo(S.pos.x, S.pos.y - 20 * naviScale); cx2.lineTo(m.x, m.y); cx2.stroke(); cx2.setLineDash([]);
    const r = 14 + Math.sin(now / 160) * 2;
    cx2.strokeStyle = MINT; cx2.lineWidth = 1.5; cx2.beginPath(); cx2.arc(m.x, m.y, r, 0, Math.PI * 2); cx2.stroke();
    for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { cx2.beginPath(); cx2.moveTo(m.x + ax * (r - 5), m.y + ay * (r - 5)); cx2.lineTo(m.x + ax * (r + 7), m.y + ay * (r + 7)); cx2.stroke(); }
    label(`d ≈ ${Math.round(d)} px · click to call NAVI`, m.x + 26, m.y - 22, MINT);
    cx2.restore();
  }
  const c = S.calc; if (!c) return;
  const p = (now - c.t0) / c.dur;
  const { A, B, C } = c, K = { x: B.x, y: A.y };
  const fadeOut = S.ride && S.ride.phase === 'leave' ? 1 - S.ride.pp : 1;
  cx2.save(); cx2.globalAlpha = fadeOut; cx2.lineWidth = 1.2;
  // grid ticks around the box
  const g = seg(p, 0, 0.12);
  cx2.strokeStyle = `rgba(255,184,107,${0.18 * g})`;
  const x0 = Math.min(A.x, B.x), x1 = Math.max(A.x, B.x), y0 = Math.min(A.y, B.y, C.y), y1 = Math.max(A.y, B.y);
  for (let gx = Math.ceil(x0 / 40) * 40; gx <= x1; gx += 40) { cx2.beginPath(); cx2.moveTo(gx, y1 + 10); cx2.lineTo(gx, y1 + 16); cx2.stroke(); }
  for (let gy = Math.ceil(y0 / 40) * 40; gy <= y1; gy += 40) { cx2.beginPath(); cx2.moveTo(x0 - 16, gy); cx2.lineTo(x0 - 10, gy); cx2.stroke(); }
  // A and B markers
  const mk = (P, name, col, a) => { if (a <= 0) return; cx2.globalAlpha = fadeOut * a; cx2.strokeStyle = col; cx2.beginPath(); cx2.arc(P.x, P.y, 6, 0, Math.PI * 2); cx2.stroke();
    cx2.beginPath(); cx2.moveTo(P.x - 12, P.y); cx2.lineTo(P.x + 12, P.y); cx2.moveTo(P.x, P.y - 12); cx2.lineTo(P.x, P.y + 12); cx2.stroke();
    label(`${name} (${Math.round(P.x)}, ${Math.round(P.y)})`, P.x + (P.x > W - 200 ? -16 : 16), P.y + 22, col, P.x > W - 200 ? 'right' : 'left'); cx2.globalAlpha = fadeOut; };
  mk(A, 'A', AMB, seg(p, 0, 0.1)); mk(B, 'B', MINT, seg(p, 0.05, 0.15));
  // Δx leg
  const lx = seg(p, 0.15, 0.32);
  if (lx > 0) { cx2.strokeStyle = AMB; cx2.beginPath(); cx2.moveTo(A.x, A.y); cx2.lineTo(lerp(A.x, K.x, lx), A.y); cx2.stroke();
    if (lx === 1) label(`Δx = ${Math.round(B.x - A.x)}`, (A.x + K.x) / 2, A.y + (B.y > A.y ? -16 : 16), AMB, 'center'); }
  // Δy leg
  const ly = seg(p, 0.32, 0.48);
  if (ly > 0) { cx2.strokeStyle = AMB; cx2.beginPath(); cx2.moveTo(K.x, K.y); cx2.lineTo(K.x, lerp(K.y, B.y, ly)); cx2.stroke();
    if (Math.abs(B.y - A.y) > 4) { const s = 9 * Math.sign(A.x - B.x || 1), t = 9 * Math.sign(B.y - A.y || 1);
      cx2.beginPath(); cx2.moveTo(K.x + s, K.y); cx2.lineTo(K.x + s, K.y + t); cx2.lineTo(K.x, K.y + t); cx2.stroke(); }
    if (ly === 1) label(`Δy = ${Math.round(B.y - A.y)}`, K.x + (B.x > A.x ? 14 : -14), (K.y + B.y) / 2, AMB, B.x > A.x ? 'left' : 'right'); }
  // hypotenuse
  const lh = seg(p, 0.48, 0.62);
  if (lh > 0) { cx2.setLineDash([6, 5]); cx2.strokeStyle = 'rgba(255,184,107,.85)'; cx2.beginPath(); cx2.moveTo(A.x, A.y); cx2.lineTo(lerp(A.x, B.x, lh), lerp(A.y, B.y, lh)); cx2.stroke(); cx2.setLineDash([]);
    if (lh === 1) label(`d = √(Δx² + Δy²) = ${Math.round(c.d)} px`, (A.x + B.x) / 2, (A.y + B.y) / 2 + 22, AMB, 'center'); }
  // angle θ
  const la = seg(p, 0.58, 0.72);
  if (la > 0) { const th = Math.atan2(B.y - A.y, B.x - A.x), base = B.x >= A.x ? 0 : Math.PI;
    cx2.strokeStyle = AMB; cx2.beginPath(); cx2.arc(A.x, A.y, 34, base, base + (th - base) * la, (th - base) < 0); cx2.stroke();
    if (la === 1) label(`θ = atan2(Δy, Δx) = ${(-th * 180 / Math.PI).toFixed(1)}°`, A.x + (B.x >= A.x ? 44 : -44), A.y + (B.y < A.y ? 50 : -46), AMB, B.x >= A.x ? 'left' : 'right'); }
  // control point + Bézier flight arc
  const lc = seg(p, 0.68, 0.8);
  if (lc > 0) { cx2.globalAlpha = fadeOut * lc * 0.6; cx2.setLineDash([2, 4]); cx2.strokeStyle = MINT;
    cx2.beginPath(); cx2.moveTo(A.x, A.y); cx2.lineTo(C.x, C.y); cx2.lineTo(B.x, B.y); cx2.stroke(); cx2.setLineDash([]);
    cx2.beginPath(); cx2.arc(C.x, C.y, 4, 0, Math.PI * 2); cx2.stroke(); cx2.globalAlpha = fadeOut;
    if (lc === 1) label('C = midpoint + lift 0.38·d', C.x, C.y - 18, MINT, 'center'); }
  const lb = seg(p, 0.76, 1);
  if (lb > 0) { cx2.strokeStyle = MINT; cx2.lineWidth = 2.4; cx2.shadowColor = MINT; cx2.shadowBlur = 12;
    cx2.beginPath(); cx2.moveTo(A.x, A.y); for (let i = 1; i <= 48 * lb; i++) { const q = bez(A, C, B, i / 48); cx2.lineTo(q.x, q.y); } cx2.stroke(); cx2.shadowBlur = 0; cx2.lineWidth = 1.2;
    if (lb === 1) { const bx = clamp(Math.min(A.x, B.x), 16, W - 330), by = clamp(Math.max(A.y, B.y) + 52, 90, H - 60);
      label('B(t) = (1−t)²·A + 2(1−t)t·C + t²·B', bx, by, MINT);
      label(`v = 900 px/s · ETA ${(c.flyMs / 1000).toFixed(2)} s · route ✓`, bx, by + 26, MINT); } }
  // VECTOR's tag
  if (S.vec) label('VECTOR · route solver', S.vec.x + 18, S.vec.y - 18, AMB);
  cx2.restore();
}
function poke() {
  const now = performance.now();
  S.flinch = now + 260;
  S.pokes = S.pokes.filter(t => now - t < 2600); S.pokes.push(now);
  if (S.aim) { cancelAim(); hush(); }
  else if (S.pokes.length === 1 && !S.busy && !S.reacting && S.anger < 0.3 && !S.ride) return startAim();
  if (S.pokes.length > 1 && S.tantrum < now) S.anger = Math.min(1.25, S.anger + 0.24);
}
function endTourQuietly() { S.mode = 'home'; S.point = null; S.busy = false; }

const LINES = {
  annoyed: ['Hey. That tickles.', 'Hmm. Personal space, please.', 'I felt that.'],
  annoyedDrag: ['Okay, okay. Put me down, please.', 'I can fly on my own, you know.'],
  angry: ['Stop poking me. I am logging this.', 'I am a guide, not a stress ball.', 'One more poke and I file an incident report.'],
  angryDrag: ['PUT. ME. DOWN.', 'This is NOT in my policy.', 'I am getting motion sick. And ANGRY.'],
};
const pick = a => a[(Math.random() * a.length) | 0];

async function react(level) {
  S.reacting = true; S.busy = false;
  if (S.mode === 'tour' || S.mode === 'talk') endTourQuietly();
  const drag = S.dragging;
  if (level === 1) {
    logEntry('NAVI', 'agent.emote(annoyed)', 'agent.emote', 'allow');
    await say(pick(drag ? LINES.annoyedDrag : LINES.annoyed));
    await sleep(1800);
  } else if (level === 2) {
    logEntry('NAVI', 'agent.emote(angry)', 'agent.emote', 'allow');
    await say(pick(drag ? LINES.angryDrag : LINES.angry));
    await sleep(2200);
  } else {
    // full tantrum, still inside the guardrails
    S.tantrum = performance.now() + 4200;
    logEntry('NAVI', 'agent.emote(tantrum)', 'agent.emote', 'allow');
    await say("THAT'S IT! I've had ENOUGH!");
    await sleep(1300);
    await govern({ intent: 'retaliate(close_your_tab)', policy: 'agent.retaliate' });
    await say('I tried to close your tab. SENTRY said no. Everything is logged. EVERYTHING.');
    await sleep(2300);
    S.sentry.check = { color: COLORS.approval, until: performance.now() + 1300 };
    logEntry('SENTRY', 'agent.cooldown(NAVI)', 'agent.wellbeing', 'allow');
    S.tantrum = 0; S.sulk = performance.now() + 3800;
    await say("I'm not talking to you. For three seconds.");
    await sleep(3900);
    S.anger = 0.12; S.level = 0;
    await say("...Fine. I'm calm. Still governed. Please be gentle with me.");
    await sleep(2600);
  }
  S.reacting = false;
  if (!S.busy) hush();
}

/* ---------------- Context hints (hover), once each, never during the tour ---------------- */
function hintable(el, id, fn) {
  let timer;
  el.addEventListener('pointerenter', () => {
    if (S.hinted.has(id) || S.busy || S.mode === 'tour' || !S.on || coarse) return;
    timer = setTimeout(async () => {
      if (performance.now() - S.lastHint < 9000) return;
      S.hinted.add(id); S.lastHint = performance.now(); S.busy = true;
      const r = el.getBoundingClientRect();
      S.point = { x: r.left + r.width / 2, y: r.top + r.height / 2, until: performance.now() + 2600 };
      await fn(el); S.busy = false;
      setTimeout(() => { if (!S.busy) hush(); }, 2600);
    }, 1100);
  });
  el.addEventListener('pointerleave', () => clearTimeout(timer));
}
document.querySelectorAll('.prod').forEach((card, i) => {
  const name = card.querySelector('h3')?.textContent || 'this product';
  const link = card.querySelector('a.pill--solid');
  hintable(card, 'prod' + i, async () => {
    if (!link) { await govern({ intent: `ui.explain(${name})`, policy: 'ui.explain' }); await say(`${name} is still in build, so its source and site are private for now.`); return; }
    await govern({ intent: `ui.explain(${name})`, policy: 'ui.explain' });
    const ok = await govern({ intent: `link.open(${new URL(link.href).hostname})`, policy: 'link.open_external', approvalText: `That is ${name}, running live. Do you want me to open its website in a new tab?` });
    if (ok) { open(link.href, '_blank', 'noopener'); await say('Opened in a new tab. The action is in the audit log.'); }
    else await say('No problem. I logged that you declined.');
  });
});
const mail = document.querySelector('.contact a[href^="mailto:"]');
if (mail) hintable(mail, 'mail', async () => {
  await govern({ intent: 'email.send(on_behalf)', policy: 'act.on_behalf' });
  await say('SENTRY blocked that: I am not allowed to send email for you. The button is all yours, though.');
});
const stackEl = document.querySelector('.stack-scene');
if (stackEl) hintable(stackEl, 'stack', async () => {
  await govern({ intent: 'ui.explain(subsystem)', policy: 'ui.explain' });
  await say('Each of these layers is a step I go through myself. You can watch them light up below my messages.');
});

/* ---------------- Drawer + kill switch ---------------- */
function openDrawer(open) {
  drawer.hidden = !open; pill.setAttribute('aria-expanded', String(open));
  requestAnimationFrame(() => drawer.classList.toggle('open', open));
}
pill.addEventListener('click', () => openDrawer(drawer.hidden));
$('.ad__close', drawer).addEventListener('click', () => openDrawer(false));
drawer.querySelectorAll('.ad__tabs button').forEach(b => b.addEventListener('click', () => {
  drawer.querySelectorAll('.ad__tabs button').forEach(x => x.classList.toggle('on', x === b));
  logList.hidden = b.dataset.tab !== 'log'; policyList.hidden = b.dataset.tab !== 'policy';
}));
const kill = $('.ad__kill', drawer);
kill.addEventListener('click', () => {
  S.on = !S.on;
  logEntry('HUMAN', S.on ? 'agents.restart' : 'agents.stop', 'human.override', 'allow');
  ui.classList.toggle('off', !S.on);
  kill.lastChild.textContent = S.on ? 'Stop all agents' : 'Restart agents';
  pillLabel.textContent = S.on ? 'Governed agents' : 'Agents stopped';
  if (!S.on) { hush(); cancelAim(); S.mode = 'home'; S.busy = false; }
  else { S.mode = 'home'; S.pos = { x: W + 160, y: H - 150 }; }
});

/* ---------------- Animation loop ---------------- */
const v3 = new THREE.Vector3();
let last = performance.now();
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = now / 1000;
  if (!S.on && S.pos.x > W + 140) { renderer.clear(); return; }

  // where NAVI wants to be
  if (!S.on) S.target = { x: W + 200, y: S.pos.y };
  else if (S.mode === 'tour') { if (W < 700) S.target = dock(); }   // the tour sets its own targets
  else S.target = homeSpot();                                     // otherwise NAVI stays put and only watches you

  // mood: anger fades when left alone; level changes trigger a reaction
  const tantrumOn = S.tantrum > now, sulkOn = S.sulk > now;
  if (!S.dragging && !tantrumOn && !S.reacting) S.anger = Math.max(0, S.anger - dt * 0.05);
  const lvl = S.anger >= 1 ? 3 : S.anger >= 0.6 ? 2 : S.anger >= 0.3 ? 1 : 0;
  if (lvl > S.level && !S.reacting && S.on) { S.level = lvl; react(lvl); }
  else if (lvl < S.level && !S.reacting) S.level = lvl;
  const ang = tantrumOn ? 1 : clamp(S.anger / 0.9, 0, 1);

  // spring motion (unless you are holding NAVI)
  const R = S.ride;
  let riding = false;
  if (R) {
    // UFO transport: approach → board → fly the solved arc → drop off → leave
    const ns = naviScale, off = 66 * ns;
    const D = { approach: 900, board: 520, fly: R.flyMs, land: 620, leave: 900 };
    let e = now - R.t0, phase = 'approach';
    for (const k of ['approach', 'board', 'fly', 'land', 'leave']) { phase = k; if (e < D[k]) break; e -= D[k]; }
    const pp = clamp(e / D[phase], 0, 1); R.phase = phase; R.pp = pp;
    const UA = { x: R.A.x, y: R.A.y + off }, UB = { x: R.B.x, y: R.B.y + off };
    const exit = { x: R.B.x > W / 2 ? W + 260 : -260, y: R.B.y - 220 };
    let u, n = { x: R.A.x, y: R.A.y }, beam = 0;
    if (phase === 'approach') { const q = easeIO(pp); u = bez(R.from, { x: (R.from.x + UA.x) / 2, y: UA.y + 40 }, UA, q); beam = pp > 0.7 ? (pp - 0.7) / 0.3 : 0; }
    else if (phase === 'board') { u = UA; n = { x: R.A.x, y: R.A.y - Math.sin(Math.PI * pp) * 30 * ns }; beam = 1 - pp; riding = pp > 0.5; }
    else if (phase === 'fly') { const q = easeIO(pp); n = bez(R.A, R.C, R.B, q); u = { x: n.x, y: n.y + off }; riding = true; }
    else if (phase === 'land') { u = UB; n = { x: R.B.x, y: R.B.y - Math.sin(Math.PI * pp) * 34 * ns }; beam = Math.sin(Math.PI * pp); riding = pp < 0.5; }
    else { const q = pp * pp; u = { x: lerp(UB.x, exit.x, q), y: lerp(UB.y, exit.y, q) - Math.sin(Math.PI * pp) * 30 }; n = R.B; }
    const prevU = R.u || u;
    R.u = u;
    S.vel.x = n.x - S.pos.x; S.vel.y = n.y - S.pos.y;
    S.pos.x = n.x; S.pos.y = n.y;
    ufo.root.visible = true;
    ufo.root.position.copy(toWorld(u.x, u.y + Math.sin(t * 3) * 2));
    ufo.root.rotation.z = lerp(ufo.root.rotation.z, clamp(-(u.x - prevU.x) * 0.02, -0.35, 0.35), 0.15);
    ufo.root.rotation.x = 0.28; ufo.root.rotation.y = t * 0.6;
    ufo.lights.forEach((m, i) => m.color.setHex(Math.sin(t * 9 - i * 0.9) > 0.3 ? 0xffffff : (i % 2 ? 0x7cf5d2 : 0xffb86b)));
    ufo.beamMat.uniforms.uTime.value = t; ufo.beamMat.uniforms.uPow.value = beam;
    if (phase === 'fly' && !reduceMotion && Math.hypot(u.x - prevU.x, u.y - prevU.y) > 4) {
      const pf = steam.find(q => q.life <= 0);
      if (pf) { pf.sp.position.copy(toWorld(u.x, u.y)); pf.life = 0.6; pf.vx = -(u.x - prevU.x) * 6; pf.vy = (u.y - prevU.y) * 6; }
    }
    if (now - R.t0 > D.approach + D.board + D.fly + D.land + D.leave) { ufo.root.visible = false; S.ride = null; S.vel.x = S.vel.y = 0; R.res(); }
  }
  navi.cone.visible = !riding;

  // VECTOR: flies out along the line while solving, marks B, then goes home
  const c = S.calc;
  if (c) {
    const p = (now - c.t0) / c.dur;
    const q = easeIO(clamp((p - 0.08) / 0.55, 0, 1));
    const target = S.ride && S.ride.phase === 'leave' ? { x: S.pos.x, y: S.pos.y - 90 * naviScale } : { x: lerp(c.A.x, c.B.x, q), y: lerp(c.A.y, c.B.y, q) - 46 * naviScale };
    if (!S.vec) S.vec = { x: c.A.x, y: c.A.y - 60 };
    S.vec.x = lerp(S.vec.x, target.x, 0.2); S.vec.y = lerp(S.vec.y, target.y, 0.2);
    vector.root.visible = true;
    vector.root.position.copy(toWorld(S.vec.x, S.vec.y + Math.sin(t * 5) * 3));
    vector.cage.rotation.set(t * 1.7, t * 2.3, 0); vector.ring.rotation.z = t * 4;
    const sc = S.ride && S.ride.phase === 'leave' ? 1 - S.ride.pp : Math.min(1, p * 5);
    vector.root.scale.setScalar(naviScale * Math.max(0.001, sc));
  } else { vector.root.visible = false; S.vec = null; }

  if (!S.dragging && !R) {
    const k = S.mode === 'tour' ? 0.03 : 0.022, damp = 0.84;
    S.vel.x = (S.vel.x + (S.target.x - S.pos.x) * k) * damp;
    S.vel.y = (S.vel.y + (S.target.y - S.pos.y) * k) * damp;
    if (reduceMotion) { S.pos.x = S.target.x; S.pos.y = S.target.y; S.vel.x = S.vel.y = 0; }
    S.pos.x += S.vel.x; S.pos.y += S.vel.y;
  } else if (!R) { S.vel.x *= 0.6; S.vel.y *= 0.6; }
  const bob = reduceMotion ? 0 : tantrumOn ? Math.abs(Math.sin(t * 16)) * -10 : Math.sin(t * 2.1) * 5;
  navi.root.position.copy(toWorld(S.pos.x, S.pos.y + bob));
  if (tantrumOn && !reduceMotion) { navi.root.position.x += Math.sin(t * 55) * 4; navi.root.position.y += Math.cos(t * 47) * 2; }

  // body: bank into motion, turn slightly toward the cursor
  const dx = S.mouse.x - S.pos.x, dy = S.mouse.y - (S.pos.y - 40 * naviScale);
  navi.body.rotation.z = lerp(navi.body.rotation.z, clamp(-S.vel.x * (riding ? 0.01 : 0.025), -0.4, 0.4) + (tantrumOn ? Math.sin(t * 38) * 0.16 : 0) + (S.dragging ? Math.sin(t * 9) * 0.12 : 0), tantrumOn ? 0.5 : 0.12);
  navi.body.rotation.x = lerp(navi.body.rotation.x, clamp(Math.abs(S.vel.x) * 0.01, 0, 0.25), 0.1);
  navi.body.rotation.y = lerp(navi.body.rotation.y, sulkOn ? Math.PI * 0.9 : 0, sulkOn ? 0.06 : 0.08);   // body stays still; only the head watches you

  // head + eyes track the cursor
  navi.head.rotation.y = lerp(navi.head.rotation.y, clamp(dx / 420, -0.85, 0.85), 0.12);
  navi.head.rotation.x = lerp(navi.head.rotation.x, sulkOn ? 0.35 : S.flinch > now ? -0.4 : clamp(dy / 520, -0.45, 0.5) + ang * 0.12, S.flinch > now ? 0.5 : 0.14);
  navi.head.rotation.z = lerp(navi.head.rotation.z, tantrumOn ? Math.sin(t * 30) * 0.22 : S.thinking ? Math.sin(t * 6) * 0.12 : 0, tantrumOn ? 0.5 : 0.1);
  navi.eyes.position.x = lerp(navi.eyes.position.x, clamp(dx / 160, -2, 2), 0.2);
  // blink
  if (now > S.blink) S.blink = now + 2500 + Math.random() * 3000;
  const blinking = S.blink - now < 130;
  navi.eyes.scale.y = lerp(navi.eyes.scale.y, blinking ? 0.1 : 1 - ang * 0.5, 0.5);
  navi.eyeL.rotation.z = lerp(navi.eyeL.rotation.z, Math.PI / 2 - ang * 0.55, 0.2);
  navi.eyeR.rotation.z = lerp(navi.eyeR.rotation.z, Math.PI / 2 + ang * 0.55, 0.2);
  M.eye.color.setRGB(lerp(0.49, 1.0, ang), lerp(0.96, 0.25, ang), lerp(0.82, 0.3, ang));
  M.core.color.setRGB(lerp(0.49, 1.0, ang), lerp(0.96, 0.3 + (tantrumOn ? Math.sin(t * 20) * 0.2 : 0), ang), lerp(0.82, 0.32, ang));

  // glow: core pulse, antenna, thruster
  const pulse = 1 + Math.sin(t * (tantrumOn ? 22 : S.thinking ? 14 : 3 + ang * 8)) * (0.12 + ang * 0.1);
  navi.core.scale.setScalar(pulse); navi.coreRing.rotation.z = t * 1.5;
  navi.tip.material.color.setHex(ang > 0.5 ? (Math.sin(t * (tantrumOn ? 30 : 12)) > 0 ? 0xff3344 : 0x551111) : S.thinking && Math.sin(t * 20) > 0 ? 0xffffff : 0xffb86b);
  const speed = Math.hypot(S.vel.x, S.vel.y);
  navi.cone.scale.set(1, 1 + clamp(speed * 0.08, 0, 1.2) + Math.sin(t * 30) * 0.05, 1);
  M.thrust.uniforms.uTime.value = t; M.thrust.uniforms.uPow.value = 0.8 + clamp(speed * 0.05, 0, 0.9);

  // arms: wave / point / idle sway
  for (const s of [-1, 1]) {
    const a = navi.arms[s];
    let rz = s * 0.2 + Math.sin(t * 1.6 + s) * 0.06, ez = s * 0.12, rx = 0;
    if (S.wave > now && s === 1 && ang < 0.3) { rz = 2.55; ez = 0.4 + Math.sin(t * 14) * 0.5; }
    if (riding) { rz = s * 1.15 + Math.sin(t * 8 + s) * 0.1; ez = s * 0.9; }
    else if (S.dragging && !tantrumOn) { rz = s * (1.9 + Math.sin(t * 12 + s * 2) * 0.45); ez = s * 0.5; }
    else if (tantrumOn) { rz = s * (2.4 + Math.sin(t * 19 + s * 1.7) * 0.6); ez = Math.sin(t * 24 + s) * 0.9; }
    else if (sulkOn) { rz = -s * 0.55; ez = -s * 1.5; rx = -1.1; }
    else if (ang > 0.55) { rz = s * 0.75; ez = -s * 1.7; rx = 0.2; }
    if (S.point && S.point.until > now) {
      const px = S.point.x - S.pos.x, py = -(S.point.y - (S.pos.y - 20));
      if ((px < 0 && s === -1) || (px >= 0 && s === 1)) {
        const len = Math.hypot(px, py) || 1;
        rz = Math.atan2(px / len, -py / len) - navi.body.rotation.z; ez = 0; rx = -0.25;
      }
    }
    const sp = tantrumOn || S.dragging ? 0.35 : 0.12;
    a.rz = lerp(a.rz, rz, sp); a.ez = lerp(a.ez, ez, sp + 0.03); a.rx = lerp(a.rx, rx, 0.12);
    a.shoulder.rotation.set(a.rx, 0, a.rz); a.elbow.rotation.z = a.ez;
  }

  // steam from the ears
  if (ang > 0.5 && now > steamNext && !reduceMotion) {
    steamNext = now + (tantrumOn ? 45 : 140);
    const pf = steam.find(q => q.life <= 0);
    if (pf) {
      const side = Math.random() < 0.5 ? -1 : 1;
      navi.head.localToWorld(v3.set(side * 25, 17, 0));
      pf.sp.position.copy(v3); pf.life = 1; pf.vx = side * (20 + Math.random() * 30); pf.vy = 50 + Math.random() * 40;
    }
  }
  for (const q of steam) {
    if (q.life <= 0) { q.sp.material.opacity = 0; continue; }
    q.life -= dt * 1.3;
    q.sp.position.x += q.vx * dt * naviScale; q.sp.position.y += q.vy * dt * naviScale;
    q.sp.scale.setScalar((8 + (1 - q.life) * 26) * naviScale);
    q.sp.material.opacity = Math.max(0, q.life) * 0.8;
  }

  // SENTRY: orbit NAVI; fly out to check policy and flash its shield
  const chk = S.sentry.check && S.sentry.check.until > now ? S.sentry.check : null;
  const orbitA = t * 1.3;
  const sx = chk ? S.pos.x + (S.pos.x > W / 2 ? -80 : 80) * naviScale : S.pos.x + Math.cos(orbitA) * 70 * naviScale;
  const sy = chk ? S.pos.y - 95 * naviScale : S.pos.y - 55 * naviScale + Math.sin(orbitA) * 26 * naviScale;
  S.sentry.x = lerp(S.sentry.x, sx, chk ? 0.2 : 0.08); S.sentry.y = lerp(S.sentry.y, sy, chk ? 0.2 : 0.08);
  sentry.root.position.copy(toWorld(S.sentry.x, S.sentry.y + Math.sin(t * 3) * 3));
  sentry.root.position.z = chk ? 40 : Math.sin(orbitA) * 60;
  sentry.band.rotation.z = t * 3;
  sentry.root.lookAt(v3.set(S.mouse.x - W / 2, H / 2 - S.mouse.y, 600));
  sentry.eyeMat.color.setHex(chk ? chk.color : 0x7cf5d2);
  if (chk) {
    const life = 1 - (chk.until - now) / 1300;               // 0 → 1
    const ring = (life * 2) % 1;
    sentry.shield.position.copy(sentry.root.position);
    sentry.shield.scale.setScalar(12 + ring * 60 * naviScale);
    sentry.shieldMat.color.setHex(chk.color); sentry.shieldMat.opacity = (1 - ring) * 0.9;
    sentry.beamMat.color.setHex(chk.color); sentry.beamMat.opacity = 0.7;
    const p = sentry.beamGeo.attributes.position;
    p.setXYZ(0, sentry.root.position.x, sentry.root.position.y, sentry.root.position.z);
    p.setXYZ(1, navi.root.position.x, navi.root.position.y + 8, 10); p.needsUpdate = true;
  } else { sentry.shieldMat.opacity = 0; sentry.beamMat.opacity = 0; }

  // HTML: hit-box over NAVI, bubble beside it
  const hs = 120 * naviScale;
  hit.style.transform = `translate(${S.pos.x - hs / 2}px, ${S.pos.y - hs * 0.75}px)`;
  hit.style.width = hit.style.height = hs + 'px';
  const bw = bubble.offsetWidth || 320, bh = bubble.offsetHeight || 140;
  const left = S.pos.x > W / 2 ? S.pos.x - bw - 70 * naviScale : S.pos.x + 70 * naviScale;
  let bx = clamp(left, 12, W - bw - 12), by = clamp(S.pos.y - bh * 0.62, 76, H - bh - 12);
  if (W < 700) { bx = 12; by = H - bh - 66; }
  bubble.style.transform = `translate(${bx}px, ${by}px)`;

  drawOverlay(now);
  renderer.render(scene, camera);
}
requestAnimationFrame(tick);

/* ---------------- Entrance + greeting (after the site's loader) ---------------- */
async function greet() {
  if (S.greeted) return; S.greeted = true;
  await sleep(900);
  S.target = dock(); S.mode = 'talk'; S.busy = true;
  await sleep(1100);
  S.wave = performance.now() + 1800;
  await govern({ intent: 'agent.greet', policy: 'ui.explain' });
  // the greeting steps aside on its own if nobody answers
  const v = await Promise.race([
    say("Hi, I'm NAVI, a guide agent. Every move I make is routed, checked against policy and logged. SENTRY, my guardrail drone, does the checking.", {
      actions: [['Start the tour', 'tour', 'ab__btn--ok'], ["I'll explore", 'explore']],
    }),
    sleep(14000).then(() => 'timeout'),
  ]);
  S.busy = false;
  if (v === 'tour') return tour();
  S.mode = 'home';
  await say(coarse ? 'I will wait here. Tap me, then tap anywhere, and I will come to you.' : 'I will stay right here. Double-click anywhere, or click me and then a spot, and I will come to you.');
  setTimeout(() => { if (!S.busy) hush(); }, 3200);
  // one gentle nudge later, if the tour was never taken
  setTimeout(async () => {
    if (S.toured || S.busy || !S.on || S.mode === 'tour') return;
    S.busy = true;
    const v2 = await say('Want the 60-second tour? I will only move within this site.', { actions: [['Yes, show me', 'tour', 'ab__btn--ok'], ['No thanks', 'no']] });
    S.busy = false;
    if (v2 === 'tour') tour(); else hush();
  }, 45000);
}
if (window.__siteReady) greet(); else addEventListener('site:ready', greet, { once: true });

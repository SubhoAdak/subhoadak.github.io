/* ==========================================================
   Governed guide agents — NAVI (humanoid guide) + SENTRY (guardrail drone)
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
  'agent.follow':       { decision: 'allow',    text: 'Follow your cursor at a distance' },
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
    <p class="ad__note">NAVI and SENTRY run entirely in your browser. They make no AI model calls: every line comes from an approved script. Nothing is tracked or stored.</p>
    <div class="ad__tabs mono"><button class="on" data-tab="log">Audit log</button><button data-tab="policy">Policy</button></div>
    <ol class="ad__log"></ol>
    <ul class="ad__policy" hidden></ul>
    <div class="ad__foot">
      <button class="ad__kill" type="button"><span></span>Stop all agents</button>
      <span class="mono">Human override always wins</span>
    </div>
  </aside>`;
document.body.appendChild(ui);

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

const navi = buildNavi(), sentry = buildSentry();
scene.add(navi.root, sentry.root);
const steamTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,.95)'); r.addColorStop(.5, 'rgba(255,220,220,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const steam = Array.from({ length: 18 }, () => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, opacity: 0, depthWrite: false }));
  scene.add(sp); return { sp, life: 0, vx: 0, vy: 0 }; });
let steamNext = 0;
const naviScale = coarse || W < 700 ? 0.9 : 1.4;
navi.root.scale.setScalar(naviScale);
sentry.root.scale.setScalar(naviScale);

/* ---------------- State ---------------- */
const S = {
  on: true,
  pos: { x: W + 160, y: H - 150 }, vel: { x: 0, y: 0 }, target: { x: W - 110, y: H - 150 },
  mouse: { x: W / 2, y: H / 2, t: performance.now(), vx: 0 },
  mode: coarse ? 'dock' : 'follow',   // follow | dock | tour | talk
  wave: 0, point: null, blink: 0, thinking: false,
  sentry: { x: W, y: H, check: null },
  busy: false, log: [], hinted: new Set(), lastHint: 0, toured: false, greeted: false,
  anger: 0, level: 0, reacting: false, tantrum: 0, sulk: 0, flinch: 0,
  press: null, dragging: false, dragDist: 0, pokes: [], saidWhoa: false,
};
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
  S.mode = coarse ? 'dock' : 'follow'; S.point = null; S.busy = false;
  await say('Tour finished. I will stay nearby. Click me any time.', {});
  setTimeout(() => { if (!S.busy) hush(); }, 3800);
}

/* ---------------- Menu (click NAVI) ---------------- */
async function menu() {
  if (S.busy) return;
  S.busy = true; const prev = S.mode; S.mode = 'talk';
  const v = await say('How can I help? Every option runs through my governance pipeline.', {
    actions: [['Take the tour', 'tour', 'ab__btn--ok'], [prev === 'follow' ? 'Stay docked' : 'Follow me', 'follow'], ['Audit log', 'log'], ['Close', 'close']],
  });
  S.busy = false;
  if (v === 'tour') return tour();
  if (v === 'follow') {
    const want = prev === 'follow' ? 'dock' : 'follow';
    await govern({ intent: `agent.mode(${want})`, policy: 'agent.follow' });
    S.mode = want; setTimeout(hush, 1400); return;
  }
  S.mode = prev;
  if (v === 'log') openDrawer(true);
  hush();
}
/* ---------------- Drag & poke: NAVI has feelings (cosmetic, still governed) ---------------- */
hit.style.touchAction = 'none';
hit.addEventListener('pointerdown', e => {
  if (!S.on) return;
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
  // stay where dropped for a while instead of chasing the cursor again
  S.vel.x = S.vel.y = 0;
  S.parkHold = false;
  S.park = { x: clamp(S.pos.x, 60, W - 60), y: clamp(S.pos.y, 110, H - 80), until: performance.now() + 12000 };
  if (!S.reacting && S.anger < 0.3) { say('Thanks for the ride. I will wait right here.'); setTimeout(() => { if (!S.busy && !S.reacting) hush(); }, 2000); }
}
hit.addEventListener('pointerup', release);
hit.addEventListener('pointercancel', release);
hit.addEventListener('lostpointercapture', release);
addEventListener('pointerup', release);
addEventListener('blur', release);
document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
hit.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); menu(); } });

/* ---------------- Right-click: "stay" here, right-click again: come running ---------------- */
hit.addEventListener('contextmenu', e => {
  e.preventDefault(); e.stopPropagation();
  if (!S.on) return;
  if (S.parkHold) return summon(e.clientX, e.clientY);
  if (S.mode === 'tour') endTourQuietly();
  S.parkHold = true; S.vel.x = S.vel.y = 0;
  S.park = { x: clamp(S.pos.x, 60, W - 60), y: clamp(S.pos.y, 110, H - 80), until: Infinity };
  logEntry('NAVI', 'agent.stay(here)', 'agent.follow', 'allow');
  if (!S.reacting) { say('Staying right here. Right-click anywhere and I will come running.'); setTimeout(() => { if (!S.busy && !S.reacting) hush(); }, 2600); }
});
addEventListener('contextmenu', e => {
  if (!S.on || !S.parkHold || S.dragging) return;   // normal browser menu unless NAVI is waiting for you
  e.preventDefault(); summon(e.clientX, e.clientY);
});
function summon(x, y) {
  const now = performance.now();
  S.parkHold = false; S.park = null;
  S.dashTo = { x: clamp(x + (x > W * 0.55 ? -90 : 90), 60, W - 60), y: clamp(y + 30, 110, H - 80) };
  S.dash = now + 1100;
  logEntry('NAVI', 'agent.summon(cursor)', 'agent.follow', 'allow');
  if (!S.reacting) { say('On my way!'); setTimeout(() => { if (!S.busy && !S.reacting) hush(); }, 1600); }
}

function poke() {
  const now = performance.now();
  S.flinch = now + 260;
  S.pokes = S.pokes.filter(t => now - t < 2600); S.pokes.push(now);
  if (S.pokes.length === 1 && !S.busy && !S.reacting && S.anger < 0.3) return menu();
  if (S.tantrum < now) S.anger = Math.min(1.25, S.anger + 0.24);
}
function endTourQuietly() { S.mode = coarse ? 'dock' : 'follow'; S.point = null; S.busy = false; }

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
  if (!S.on) { hush(); S.mode = 'dock'; S.busy = false; }
  else { S.mode = coarse ? 'dock' : 'follow'; S.pos = { x: W + 160, y: H - 150 }; }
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
  else if (S.dash > now) S.target = S.dashTo;
  else if (S.park && S.park.until > now && S.mode !== 'tour') S.target = { x: S.park.x, y: S.park.y };
  else if (S.mode === 'follow') {
    const idle = now - S.mouse.t > 2200;
    const side = S.mouse.x > W * 0.55 ? -1 : 1;
    S.target = idle
      ? { x: S.mouse.x > W / 2 ? W - 90 : 90, y: clamp(S.mouse.y, 160, H - 120) }   // rest at the nearest edge, out of the way
      : { x: clamp(S.mouse.x + side * 120, 70, W - 70), y: clamp(S.mouse.y + 40, 130, H - 90) };
  } else if (S.mode === 'dock' || ((S.mode === 'tour' || S.mode === 'talk') && W < 700)) S.target = dock();

  // mood: anger fades when left alone; level changes trigger a reaction
  const tantrumOn = S.tantrum > now, sulkOn = S.sulk > now;
  if (!S.dragging && !tantrumOn && !S.reacting) S.anger = Math.max(0, S.anger - dt * 0.05);
  const lvl = S.anger >= 1 ? 3 : S.anger >= 0.6 ? 2 : S.anger >= 0.3 ? 1 : 0;
  if (lvl > S.level && !S.reacting && S.on) { S.level = lvl; react(lvl); }
  else if (lvl < S.level && !S.reacting) S.level = lvl;
  const ang = tantrumOn ? 1 : clamp(S.anger / 0.9, 0, 1);

  // spring motion (unless you are holding NAVI)
  if (!S.dragging) {
    const dashing = S.dash > now;
    const k = dashing ? 0.075 : S.mode === 'tour' ? 0.03 : 0.018, damp = dashing ? 0.74 : 0.84;
    S.vel.x = (S.vel.x + (S.target.x - S.pos.x) * k) * damp;
    S.vel.y = (S.vel.y + (S.target.y - S.pos.y) * k) * damp;
    if (reduceMotion) { S.pos.x = S.target.x; S.pos.y = S.target.y; S.vel.x = S.vel.y = 0; }
    S.pos.x += S.vel.x; S.pos.y += S.vel.y;
  } else { S.vel.x *= 0.6; S.vel.y *= 0.6; }
  const bob = reduceMotion ? 0 : tantrumOn ? Math.abs(Math.sin(t * 16)) * -10 : Math.sin(t * 2.1) * 5;
  navi.root.position.copy(toWorld(S.pos.x, S.pos.y + bob));
  if (tantrumOn && !reduceMotion) { navi.root.position.x += Math.sin(t * 55) * 4; navi.root.position.y += Math.cos(t * 47) * 2; }

  // body: bank into motion, turn slightly toward the cursor
  const dx = S.mouse.x - S.pos.x, dy = S.mouse.y - (S.pos.y - 40 * naviScale);
  navi.body.rotation.z = lerp(navi.body.rotation.z, clamp(-S.vel.x * (S.dash > now ? 0.012 : 0.025), S.dash > now ? -0.9 : -0.4, S.dash > now ? 0.9 : 0.4) + (tantrumOn ? Math.sin(t * 38) * 0.16 : 0) + (S.dragging ? Math.sin(t * 9) * 0.12 : 0), tantrumOn ? 0.5 : 0.12);
  navi.body.rotation.x = lerp(navi.body.rotation.x, clamp(Math.abs(S.vel.x) * 0.01, 0, 0.25), 0.1);
  navi.body.rotation.y = lerp(navi.body.rotation.y, sulkOn ? Math.PI * 0.9 : clamp(dx / 900, -0.45, 0.45), sulkOn ? 0.06 : 0.08);

  // head + eyes track the cursor
  navi.head.rotation.y = lerp(navi.head.rotation.y, clamp(dx / 520, -0.55, 0.55), 0.12);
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
    if (S.dragging && !tantrumOn) { rz = s * (1.9 + Math.sin(t * 12 + s * 2) * 0.45); ez = s * 0.5; }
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

  // super-speed trail while dashing to you
  if (S.dash > now && Math.hypot(S.vel.x, S.vel.y) > 6 && !reduceMotion) {
    for (let i = 0; i < 2; i++) {
      const pf = steam.find(q => q.life <= 0);
      if (!pf) break;
      pf.sp.position.copy(navi.root.position); pf.sp.position.y += (8 + Math.random() * 30) * naviScale;
      pf.sp.position.x += (Math.random() - 0.5) * 14 * naviScale;
      pf.life = 0.7; pf.vx = -S.vel.x * 2; pf.vy = S.vel.y * 2;
    }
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
  S.mode = coarse ? 'dock' : 'follow';
  await say(v === 'timeout' ? (coarse ? 'I will wait here. Tap me any time.' : 'I will stay out of your way. Click me any time.') : (coarse ? 'OK. Tap me any time.' : 'OK. I will follow along and stay out of your way. Click me any time.'));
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

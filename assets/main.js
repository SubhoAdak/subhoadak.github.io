/* ==========================================================
   Subhagato Adak — portfolio interactions
   Vanilla JS + Three.js (WebGL). No build step.
   ========================================================== */
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isNarrow = () => window.matchMedia('(max-width: 760px)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const state = { mx: 0, my: 0, sx: window.scrollY, sy: window.scrollY, vel: 0, morph: 0 };

/* ---------- Public open-source repos (github.com/Subhagatoadak) ---------- */
const REPOS = [
  ['engineering-toolkit', 'Python', '#7cf5d2', 'Local-first engineering assurance for Claude Code, Codex and CI. The agent writes the code, and independent checks decide whether its claims hold up.'],
  ['Agent-Patterns', 'Python', '#7cf5d2', 'Benchmarks agentic architectures (swarm, mesh, MCP, A2A, orchestrator-worker) across LLM providers against shared KPIs.'],
  ['ThreatDocket', 'Python', '#7cf5d2', 'Reviews the AI security controls in a project, with evidence-backed findings and a MITRE ATLAS reference catalog.'],
  ['CapsuleDB', 'Rust', '#dea584', 'An epistemic knowledge database that stores, resolves and evaluates governed "Knowledge Capsules".'],
  ['RecGuard', 'Python', '#7cf5d2', 'Policy-bound recommendation guard with signed receipts, an audit chain and safe bandit experiments.'],
  ['model-zoo', 'Python', '#7cf5d2', 'Registries, contracts, bindings and runner interfaces for a pluggable model zoo.'],
  ['Multigen', 'Notebook', '#ffb86b', 'Enterprise multi-agent orchestration with dynamic capability discovery, hierarchical governance and an RL feedback loop.'],
  ['CapacityLens', 'Python', '#7cf5d2', 'A decision tool for GenAI investment: whether to fund an application, which architecture wins, and the governance burden it brings.'],
  ['hunter-pack', 'Python', '#7cf5d2', 'GenAI instrumentation: OpenTelemetry traces and metrics for Datadog, Prometheus and Grafana.'],
  ['DeepSage', 'Rust', '#dea584', 'Configure, run and monitor open-source LLMs, with hardware-aware model recommendations.'],
  ['CACache', 'C++', '#f34b7d', 'A three-tier RAG cache where a cellular-automata engine decides promotion, demotion, prefetch and eviction.'],
  ['Model-Autopilot', 'Python', '#7cf5d2', 'LLM agents that use Tree-of-Thought reasoning and reinforcement learning to tune ML models automatically.'],
];
const repoWrap = $('#repos');
REPOS.forEach(([name, lang, color, desc]) => {
  const a = document.createElement('a');
  a.className = 'repo';
  a.href = `https://github.com/Subhagatoadak/${name}`;
  a.target = '_blank'; a.rel = 'noopener';
  a.setAttribute('data-tilt', '');
  a.setAttribute('data-reveal', '');
  a.innerHTML = `<div class="repo__top mono"><span class="repo__lang"><i style="--c:${color}"></i>${lang}</span><span>repo</span></div>
    <h4>${name}</h4><p>${desc}</p><span class="repo__arrow">↗</span>`;
  repoWrap.appendChild(a);
});

/* ---------- Lab tabs ---------- */
const labTabs = $$('.lab__tabs a'), labInk = $('.lab__ink');
const labGroups = labTabs.map(a => $(a.getAttribute('href')));
function setLabInk(a) {
  labTabs.forEach(t => t.classList.toggle('on', t === a));
  labInk.style.width = `${a.offsetWidth}px`;
  labInk.style.transform = `translateX(${a.offsetLeft}px)`;
}
let labActive = labTabs[0];
window.addEventListener('load', () => setLabInk(labActive));
window.addEventListener('resize', () => setLabInk(labActive));

/* ---------- Snapshot pan: scroll each site screenshot inside its frame ---------- */
$$('.prod').forEach(card => {
  const shot = $('.shot', card), img = shot && $('img', shot);
  if (!img) return;
  card.addEventListener('pointerenter', () => {
    const dist = Math.max(0, img.offsetHeight - shot.clientHeight);
    img.style.setProperty('--pan', `${dist}px`);
    img.style.transitionDuration = `${clamp(dist / 140, 2, 8)}s`;
  });
});

/* ---------- Toolkit sphere tags ---------- */
const TAGS = [
  ['Python','m'],['PyTorch',''],['TensorFlow',''],['LLMOps','s'],['RAG','a'],['Knowledge Graphs',''],['Vector Search',''],
  ['OpenAI',''],['Claude','m'],['Gemini',''],['Hugging Face','a'],['Databricks',''],['Snowflake',''],['PySpark','m'],
  ['Azure',''],['AKS',''],['AWS','a'],['GCP',''],['Docker',''],['GitHub Actions',''],['SQL','m'],['R',''],
  ['Power BI',''],['Streamlit',''],['Guardrails','s'],['Evaluation','s'],['Observability',''],['MMM','a'],
  ['Causal ML','s'],['Multi-Agent','m'],['NLP',''],['Forecasting',''],['Experimentation','s'],['Responsible AI','a'],
];
const sphereEl = $('#sphere');
const tagEls = TAGS.map(([t, c], i) => {
  const s = document.createElement('span');
  s.textContent = t; if (c) s.className = c;
  sphereEl.appendChild(s);
  const n = TAGS.length, phi = Math.acos(1 - 2 * (i + 0.5) / n), theta = Math.PI * (1 + Math.sqrt(5)) * i;
  return { el: s, x: Math.cos(theta) * Math.sin(phi), y: Math.sin(theta) * Math.sin(phi), z: Math.cos(phi) };
});
const sphereRot = { ax: 0.25, ay: 0, vx: 0.0025, vy: 0.004, drag: false, lx: 0, ly: 0 };
sphereEl.addEventListener('pointerdown', e => { sphereRot.drag = true; sphereRot.lx = e.clientX; sphereRot.ly = e.clientY; sphereEl.setPointerCapture(e.pointerId); });
sphereEl.addEventListener('pointermove', e => {
  if (sphereRot.drag) {
    sphereRot.vy = (e.clientX - sphereRot.lx) * 0.0006; sphereRot.vx = (e.clientY - sphereRot.ly) * 0.0006;
    sphereRot.lx = e.clientX; sphereRot.ly = e.clientY;
  } else {
    const r = sphereEl.getBoundingClientRect();
    sphereRot.vy = lerp(sphereRot.vy, ((e.clientX - r.left) / r.width - 0.5) * 0.02, 0.1);
    sphereRot.vx = lerp(sphereRot.vx, ((e.clientY - r.top) / r.height - 0.5) * -0.02, 0.1);
  }
});
sphereEl.addEventListener('pointerup', () => sphereRot.drag = false);
function renderSphere() {
  sphereRot.ay += sphereRot.vy; sphereRot.ax += sphereRot.vx;
  if (!sphereRot.drag) { sphereRot.vy = lerp(sphereRot.vy, 0.004, 0.01); sphereRot.vx = lerp(sphereRot.vx, 0.001, 0.01); }
  const R = Math.min(sphereEl.clientWidth, sphereEl.clientHeight) * 0.42;
  const cy = Math.cos(sphereRot.ay), sy = Math.sin(sphereRot.ay), cx = Math.cos(sphereRot.ax), sx = Math.sin(sphereRot.ax);
  for (const t of tagEls) {
    const x1 = t.x * cy + t.z * sy, z1 = -t.x * sy + t.z * cy;
    const y2 = t.y * cx - z1 * sx, z2 = t.y * sx + z1 * cx;
    const scale = (z2 + 2) / 3;
    t.el.style.transform = `translate(-50%,-50%) translate3d(${x1 * R}px,${y2 * R}px,0) scale(${scale})`;
    t.el.style.opacity = (0.15 + 0.85 * (z2 + 1) / 2).toFixed(2);
    t.el.style.zIndex = Math.round(z2 * 100) + 100;
    t.el.style.fontSize = `${clamp(R / 11, 14, 26)}px`;
  }
}

/* ---------- Split text into chars ---------- */
$$('[data-split]').forEach(el => {
  const text = el.textContent; el.textContent = '';
  el.setAttribute('aria-label', text);
  [...text].forEach((ch, i) => {
    const s = document.createElement('span');
    s.className = 'char'; s.style.setProperty('--i', i);
    s.setAttribute('aria-hidden', 'true');
    s.textContent = ch === ' ' ? '\u00a0' : ch;
    el.appendChild(s);
  });
});

/* ---------- Scrub-reveal words ---------- */
const scrubEl = $('[data-scrub]');
const scrubWords = (() => {
  const hl = (scrubEl.dataset.hl || '').split(',').map(w => w.trim().toLowerCase()).filter(Boolean);
  const words = scrubEl.textContent.trim().split(/\s+/);
  scrubEl.innerHTML = words.map(w => `<span class="w${hl.includes(w.toLowerCase()) ? ' hl' : ''}">${w}</span>`).join(' ');
  return $$('.w', scrubEl);
})();

/* ---------- Marquee duplication ---------- */
const marquees = $$('.marquee__row').map(row => {
  const inner = $('.marquee__inner', row);
  for (let i = 0; i < 2; i++) row.appendChild(inner.cloneNode(true));
  return { row, inner, x: 0, dir: +row.dataset.dir };
});

/* ---------- Reveal on view ---------- */
const io = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in', 'is-in');
    if (e.target.dataset.countDone === undefined) {
      $$('[data-count]', e.target).forEach(countUp);
      e.target.dataset.countDone = '1';
    }
    io.unobserve(e.target);
  });
}, { threshold: 0.15 });
$$('[data-reveal], .contact__title').forEach(el => io.observe(el));

function countUp(el) {
  const target = +el.dataset.count, dur = reduceMotion ? 0 : 1600, t0 = performance.now();
  const tick = now => {
    const p = dur ? clamp((now - t0) / dur) : 1;
    el.textContent = Math.round(target * (1 - Math.pow(1 - p, 4)));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* ---------- 3D tilt ---------- */
function bindTilt(el) {
  const max = el.classList.contains('idcard') ? 14 : el.classList.contains('tile') ? 7 : 8;
  el.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    el.style.transition = 'transform .1s linear, border-color .4s';
    el.style.transform = `rotateX(${(0.5 - py) * max}deg) rotateY(${(px - 0.5) * max}deg) translateZ(0)`;
    el.style.setProperty('--gx', `${px * 100}%`); el.style.setProperty('--gy', `${py * 100}%`);
  });
  el.addEventListener('pointerleave', () => {
    el.style.transition = 'transform .8s cubic-bezier(.16,1,.3,1), border-color .4s';
    el.style.transform = '';
  });
}
if (!reduceMotion) $$('[data-tilt]').forEach(bindTilt);

/* ---------- Magnetic buttons ---------- */
if (!reduceMotion) $$('[data-magnetic]').forEach(el => {
  el.addEventListener('pointermove', e => {
    const r = el.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    el.style.transform = `translate(${dx * 0.25}px,${dy * 0.35}px)`;
    const s = el.querySelector('span'); if (s) s.style.transform = `translate(${dx * 0.1}px,${dy * 0.1}px)`;
  });
  el.addEventListener('pointerleave', () => {
    el.style.transition = 'transform .6s cubic-bezier(.16,1,.3,1)';
    el.style.transform = '';
    const s = el.querySelector('span'); if (s) s.style.transform = '';
    setTimeout(() => el.style.transition = '', 600);
  });
});

/* ---------- Cursor ---------- */
const cursor = $('.cursor'), cDot = $('.cursor__dot'), cRing = $('.cursor__ring');
const cur = { x: innerWidth / 2, y: innerHeight / 2, rx: innerWidth / 2, ry: innerHeight / 2 };
window.addEventListener('pointermove', e => {
  cur.x = e.clientX; cur.y = e.clientY;
  state.mx = e.clientX / innerWidth * 2 - 1; state.my = -(e.clientY / innerHeight * 2 - 1);
});
document.addEventListener('pointerover', e => {
  cursor.classList.toggle('hover', !!e.target.closest('a, button, [data-tilt], .sphere'));
});

/* ---------- Clock ---------- */
const clockEl = $('#clock');
const updClock = () => {
  clockEl.textContent = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date()) + ' IST';
};
updClock(); setInterval(updClock, 30000);
$('#year').textContent = new Date().getFullYear();

/* ---------- Layout: horizontal + sticky section heights ---------- */
const journey = $('#journey'), track = $('#track'), railBar = $('#railBar');
const subsystem = $('#subsystem'), planes = $$('.plane'), layerItems = $$('#layersList li');
function layout() {
  if (isNarrow()) {
    journey.style.height = ''; track.style.transform = '';
  } else {
    const dist = track.scrollWidth - innerWidth;
    journey.style.height = `${dist + innerHeight * 1.4}px`;
  }
  subsystem.style.height = window.matchMedia('(max-width: 900px)').matches ? '' : `${innerHeight * 3.2}px`;
}
window.addEventListener('resize', layout);
window.addEventListener('load', layout);
layout();

/* ---------- Nav hide/show ---------- */
const nav = $('.nav'); let lastY = 0;

/* ---------- Main loop ---------- */
const parallaxEls = $$('.parallax');
const progressBar = $('#progressBar');
const morphSections = $$('[data-morph]');
const jobYears = $$('.job__year');

function sectionProgress(el) {
  const r = el.getBoundingClientRect();
  return clamp(-r.top / (r.height - innerHeight));
}

function frame(now) {
  const y = window.scrollY;
  state.vel = lerp(state.vel, y - state.sy, 0.12);
  state.sy = y;
  const docH = document.documentElement.scrollHeight - innerHeight;
  progressBar.style.transform = `scaleX(${docH > 0 ? y / docH : 0})`;

  // nav
  nav.classList.toggle('scrolled', y > 40);
  nav.classList.toggle('hide', y > 300 && y > lastY + 2);
  if (y < lastY - 2 || y < 300) nav.classList.remove('hide');
  lastY = y;

  // cursor
  cur.rx = lerp(cur.rx, cur.x, 0.16); cur.ry = lerp(cur.ry, cur.y, 0.16);
  cDot.style.transform = `translate3d(${cur.x}px,${cur.y}px,0)`;
  cRing.style.transform = `translate3d(${cur.rx}px,${cur.ry}px,0)`;

  if (!reduceMotion) {
    // parallax layers
    for (const el of parallaxEls) {
      const s = +el.dataset.speed;
      el.style.transform = `translate3d(${state.mx * s * -30}px,${y * s}px,0)`;
    }
    // marquees (lateral, velocity-reactive)
    for (const m of marquees) {
      const w = m.inner.offsetWidth;
      m.x -= (0.6 + Math.abs(state.vel) * 0.25) * m.dir;
      if (m.x <= -w) m.x += w; if (m.x > 0) m.x -= w;
      m.row.style.transform = `translate3d(${m.x}px,0,0) skewX(${clamp(-state.vel * 0.15, -10, 10)}deg)`;
    }
  }

  // scrub words
  const r = scrubEl.getBoundingClientRect();
  const sp = clamp((innerHeight * 0.85 - r.top) / (r.height + innerHeight * 0.35));
  const on = Math.floor(sp * scrubWords.length);
  scrubWords.forEach((w, i) => w.classList.toggle('on', reduceMotion || i < on));

  // journey: horizontal travel
  if (!isNarrow()) {
    const p = sectionProgress(journey);
    const dist = track.scrollWidth - innerWidth;
    track.style.transform = `translate3d(${-p * dist}px,0,0)`;
    railBar.style.transform = `scaleX(${p})`;
    jobYears.forEach((el, i) => { el.style.transform = `translate3d(${(p * 6 - i) * -60}px,0,0)`; });
  }

  // subsystem: exploding stack
  {
    const wide = !window.matchMedia('(max-width: 900px)').matches;
    let p;
    if (wide) p = sectionProgress(subsystem);
    else { const rr = subsystem.getBoundingClientRect(); p = clamp((innerHeight - rr.top) / (rr.height + innerHeight * 0.2)); }
    const spread = Math.sin(clamp(p * 1.25) * Math.PI * 0.5);
    const active = Math.min(planes.length - 1, Math.floor(p * planes.length * 1.05));
    planes.forEach((pl, i) => {
      const z = (i - (planes.length - 1) / 2) * (6 + spread * 46);
      const rot = (1 - spread) * 0 + spread * (i - 4) * 2;
      pl.style.transform = `translateZ(${z}px) rotateZ(${rot}deg)`;
      pl.classList.toggle('on', i === active && p > 0.02);
    });
    layerItems.forEach((li, i) => li.classList.toggle('on', i <= active && p > 0.02));
    const stack = $('#stack');
    stack.style.transform = `rotateX(${58 - state.my * 6}deg) rotateZ(${-38 + p * 30 + state.mx * 6}deg)`;
  }

  // background morph target: section nearest the viewport centre
  let target = 0, best = Infinity;
  for (const s of morphSections) {
    const rr = s.getBoundingClientRect();
    const c = innerHeight / 2;
    const d = rr.top <= c && rr.bottom >= c ? 0 : Math.min(Math.abs(rr.top - c), Math.abs(rr.bottom - c));
    if (d < best) { best = d; target = +s.dataset.morph; }
  }
  state.morph = lerp(state.morph, target, 0.035);

  {
    let cur = labTabs[0];
    labGroups.forEach((g, i) => { if (g.getBoundingClientRect().top < innerHeight * 0.45) cur = labTabs[i]; });
    if (cur !== labActive) { labActive = cur; setLabInk(cur); }
  }

  renderSphere();
  if (gl.render) gl.render(now, y);
  requestAnimationFrame(frame);
}

/* ---------- WebGL scene (Three.js) ---------- */
const gl = {};
async function initGL() {
  let THREE;
  try { THREE = await import('three'); } catch (e) { console.warn('Three.js unavailable; static background in use.', e); return; }
  const canvas = $('#gl');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
  catch (e) { console.warn('WebGL unavailable', e); return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x06070a, 0.045);
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 100);
  camera.position.set(0, 0, 9);

  /* --- Morphing particle field: sphere → double helix → wave grid --- */
  const N = isNarrow() ? 4000 : 9000;
  const pA = new Float32Array(N * 3), pB = new Float32Array(N * 3), pC = new Float32Array(N * 3), rnd = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    // A: noisy fibonacci sphere shell
    const phi = Math.acos(1 - 2 * (i + 0.5) / N), th = Math.PI * (1 + Math.sqrt(5)) * i;
    const rad = 2.6 + (Math.random() - 0.5) * 0.35 + (i % 7 === 0 ? Math.random() * 1.5 : 0);
    pA.set([Math.cos(th) * Math.sin(phi) * rad, Math.sin(th) * Math.sin(phi) * rad, Math.cos(phi) * rad], i * 3);
    // B: double helix laid horizontally (the career strand)
    const t = (i / N) * 2 - 1, strand = i % 2 ? Math.PI : 0, ang = t * Math.PI * 7 + strand;
    const hr = 1.25 + (Math.random() - 0.5) * 0.25;
    const rung = i % 11 === 0 ? Math.random() : 1;
    pB.set([t * 9, Math.cos(ang) * hr * rung, Math.sin(ang) * hr * rung - 1], i * 3);
    // C: undulating grid plane
    const side = Math.ceil(Math.sqrt(N)), gx = (i % side) / side - 0.5, gz = Math.floor(i / side) / side - 0.5;
    pC.set([gx * 18, Math.sin(gx * 9) * 0.5 + Math.cos(gz * 7) * 0.5 - 2.2, gz * 14 - 2], i * 3);
    rnd[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pA, 3));
  geo.setAttribute('aB', new THREE.BufferAttribute(pB, 3));
  geo.setAttribute('aC', new THREE.BufferAttribute(pC, 3));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rnd, 1));
  const pMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 }, uMorph: { value: 0 }, uPixel: { value: renderer.getPixelRatio() },
      uMint: { value: new THREE.Color('#7cf5d2') }, uAmber: { value: new THREE.Color('#ffb86b') }, uViolet: { value: new THREE.Color('#8b7cff') },
    },
    vertexShader: /* glsl */`
      attribute vec3 aB; attribute vec3 aC; attribute float aRand;
      uniform float uTime, uMorph, uPixel;
      varying float vR; varying float vFade;
      void main(){
        float m1 = smoothstep(0.0, 1.0, clamp(uMorph, 0.0, 1.0));
        float m2 = smoothstep(0.0, 1.0, clamp(uMorph - 1.0, 0.0, 1.0));
        // stagger each particle's transition so the morph ripples
        float st = clamp((m1 - aRand * 0.25) / 0.75, 0.0, 1.0);
        float st2 = clamp((m2 - aRand * 0.25) / 0.75, 0.0, 1.0);
        vec3 p = mix(position, aB, st);
        p = mix(p, aC, st2);
        // helix flows sideways, grid waves
        p.x += st * (1.0 - st2) * sin(uTime * 0.3 + p.y) * 0.15;
        p.y += st2 * sin(p.x * 0.8 + uTime * 0.9) * 0.35;
        p += 0.06 * vec3(sin(uTime * 0.7 + aRand * 40.0), cos(uTime * 0.6 + aRand * 25.0), sin(uTime * 0.5 + aRand * 13.0));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (2.0 + aRand * 3.5) * uPixel * (6.0 / -mv.z);
        vR = aRand; vFade = smoothstep(18.0, 4.0, -mv.z);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uMint, uAmber, uViolet; uniform float uTime;
      varying float vR; varying float vFade;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        vec3 c = vR < 0.78 ? uMint : (vR < 0.92 ? uViolet : uAmber);
        float tw = 0.6 + 0.4 * sin(uTime * 2.0 + vR * 60.0);
        gl_FragColor = vec4(c, a * a * 0.85 * tw * vFade);
      }`,
  });
  const points = new THREE.Points(geo, pMat);
  scene.add(points);

  /* --- Agent core: wireframe icosahedron + fresnel inner orb + orbiting agents --- */
  const core = new THREE.Group(); scene.add(core);
  const ico = new THREE.LineSegments(
    new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(1.15, 1)),
    new THREE.LineBasicMaterial({ color: 0x7cf5d2, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending })
  );
  core.add(ico);
  const orbMat = new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; uniform float uTime;
      void main(){ vec3 p = position * (1.0 + 0.04 * sin(uTime * 2.0 + position.y * 4.0));
        vec4 mv = modelViewMatrix * vec4(p,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vN; varying vec3 vV; uniform float uOpacity;
      void main(){ float f = pow(1.0 - max(dot(vN, vV), 0.0), 2.4);
        vec3 c = mix(vec3(0.49,0.96,0.82), vec3(1.0,0.72,0.42), f);
        gl_FragColor = vec4(c, (f * 0.9 + 0.05) * uOpacity); }`,
  });
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.72, 64, 64), orbMat);
  core.add(orb);

  const AG = 14, agents = [];
  const agentGeo = new THREE.SphereGeometry(0.06, 16, 16);
  for (let i = 0; i < AG; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: i % 4 === 0 ? 0xffb86b : 0x7cf5d2, transparent: true });
    const m = new THREE.Mesh(agentGeo, mat);
    core.add(m);
    agents.push({ m, r: 1.7 + Math.random() * 0.9, sp: 0.25 + Math.random() * 0.5, ph: Math.random() * Math.PI * 2,
      tilt: new THREE.Euler(Math.random() * Math.PI, Math.random() * Math.PI, 0) });
  }
  const linkPos = new Float32Array(AG * 2 * 3);
  const linkGeo = new THREE.BufferGeometry();
  linkGeo.setAttribute('position', new THREE.BufferAttribute(linkPos, 3));
  const linkMat = new THREE.LineBasicMaterial({ color: 0x7cf5d2, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending });
  core.add(new THREE.LineSegments(linkGeo, linkMat));

  // orbit rings
  const ringMat = new THREE.LineBasicMaterial({ color: 0x8b7cff, transparent: true, opacity: 0.25 });
  const rings = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.BufferGeometry().setFromPoints(new THREE.EllipseCurve(0, 0, 2 + i * 0.45, 2 + i * 0.45).getPoints(128));
    const l = new THREE.LineLoop(g, ringMat); l.rotation.set(Math.PI / 2 + i * 0.4, i * 0.6, 0);
    core.add(l); rings.push(l);
  }

  const v = new THREE.Vector3();
  const cam = { x: 0, y: 0 };
  gl.render = (now, y) => {
    const t = now * 0.001;
    const m = reduceMotion ? 0 : state.morph;
    pMat.uniforms.uTime.value = t; pMat.uniforms.uMorph.value = m;
    orbMat.uniforms.uTime.value = t;

    // core fades/shrinks as the field morphs away from the sphere
    const coreVis = clamp(1 - m * 2.2);
    core.visible = coreVis > 0.01;
    core.scale.setScalar(0.35 + 0.65 * coreVis);
    ico.material.opacity = 0.35 * coreVis; linkMat.opacity = 0.18 * coreVis;
    orbMat.uniforms.uOpacity.value = coreVis; ringMat.opacity = 0.25 * coreVis;
    ico.rotation.x = t * 0.15; ico.rotation.y = t * 0.2;
    rings.forEach((r, i) => r.rotation.z = t * (0.1 + i * 0.05));
    agents.forEach((a, i) => {
      const ang = t * a.sp + a.ph;
      v.set(Math.cos(ang) * a.r, Math.sin(ang * 1.3) * 0.4, Math.sin(ang) * a.r).applyEuler(a.tilt);
      a.m.position.copy(v); a.m.material.opacity = coreVis;
      linkPos.set([0, 0, 0, v.x, v.y, v.z], i * 6);
    });
    linkGeo.attributes.position.needsUpdate = true;

    // hero: field sits right; scroll pushes camera; mouse adds parallax
    // park the orb at ~70% of the viewport width, whatever the aspect ratio
    const halfW = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 9 * camera.aspect;
    const heroShift = innerWidth <= 1100 ? 0 : halfW * 0.42 * clamp(1 - y / innerHeight);
    points.position.x = lerp(points.position.x, heroShift * (1 - clamp(m)), 0.08);
    core.position.x = points.position.x;
    points.rotation.y = t * 0.05 + (1 - clamp(m)) * y * 0.0006;
    points.rotation.x = (1 - clamp(m)) * 0.15;
    cam.x = lerp(cam.x, state.mx * 0.7, 0.05); cam.y = lerp(cam.y, state.my * 0.5, 0.05);
    camera.position.set(cam.x, cam.y, 9 - clamp(m - 1) * 1.5);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  };
  window.addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
  });
}

/* ---------- Preloader → start ---------- */
// The loader plays on every visit: start at the top, and replay it when the
// browser restores the page from its back/forward cache.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.scrollTo(0, 0);
window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
document.body.classList.add('is-loading');
const loaderCount = $('#loaderCount'), loaderBar = $('#loaderBar');
let loadP = 0, loadTarget = 0.6;
const glReady = initGL().finally(() => { loadTarget = 0.9; });
document.fonts?.ready.then(() => { loadTarget = Math.max(loadTarget, 0.75); });
Promise.all([glReady, document.fonts?.ready ?? Promise.resolve()]).then(() => { loadTarget = 1; });
// hard cap so a slow CDN never blocks the page
setTimeout(() => { loadTarget = 1; }, 4500);

const LOADER_MIN_MS = 2600, loadStart = performance.now();
(function loadTick() {
  const elapsed = performance.now() - loadStart;
  // never faster than the minimum duration, never ahead of real readiness
  const timeCap = 1 - Math.pow(1 - clamp(elapsed / LOADER_MIN_MS), 2.2);
  loadP = Math.min(loadTarget, timeCap);
  if (loadTarget === 1 && elapsed >= LOADER_MIN_MS) loadP = 1;
  loaderCount.textContent = Math.round(loadP * 100);
  loaderBar.style.width = `${loadP * 100}%`;
  if (loadP >= 1) {
    $('#loader').classList.add('done');
    window.__siteReady = true; window.dispatchEvent(new Event('site:ready'));
    document.body.classList.remove('is-loading');
    layout();
    if (location.hash && document.querySelector(location.hash)) setTimeout(() => document.querySelector(location.hash).scrollIntoView({ behavior: 'smooth' }), 400);
    setTimeout(() => $$('.hero [data-split]').forEach(el => el.closest('.hero__title').classList.add('is-in')), 250);
    return;
  }
  requestAnimationFrame(loadTick);
})();

requestAnimationFrame(frame);

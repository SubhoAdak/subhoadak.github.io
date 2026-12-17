/* ==========================================================
   Genie live view: globe → place → person → brain → a unit of knowledge.
   One particle system morphs between shapes; synapses carry travelling pulses.
   Renders only while the card is on screen.
   ========================================================== */
import * as THREE from 'three';

const host = document.querySelector('[data-genie]');
if (host) init(host);

async function init(host) {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = host.querySelector('canvas');
  const wordEl = host.querySelector('.genie__word b');
  const wordBox = host.querySelector('.genie__word');
  const capEl = host.querySelector('.genie__cap');
  const stages = [...host.querySelectorAll('.genie__stages li')];

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 50);
  const fit = () => {
    const w = host.clientWidth, h = host.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  fit(); new ResizeObserver(fit).observe(host);

  /* ---------- shapes ---------- */
  const land = await fetch('assets/genie-land.json').then(r => r.json()).catch(() => []);
  const N = 6000;
  const ll2v = (lat, lon, r = 1) => {
    const phi = (90 - lat) * Math.PI / 180, th = (lon + 180) * Math.PI / 180;
    return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th));
  };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const onEllipsoid = (rx, ry, rz) => { const u = rnd(-1, 1), t = rnd(0, Math.PI * 2), s = Math.sqrt(1 - u * u); return new THREE.Vector3(s * Math.cos(t) * rx, u * ry, s * Math.sin(t) * rz); };

  const G = new Float32Array(N * 3), Hm = new Float32Array(N * 3), B = new Float32Array(N * 3);
  const kind = new Float32Array(N), seed = new Float32Array(N);
  const landN = land.length / 2;
  for (let i = 0; i < N; i++) {
    // globe: land dots, then faint ocean dots
    let v;
    if (i < landN) { v = ll2v(land[i * 2], land[i * 2 + 1], 1); kind[i] = 1; }
    else { v = onEllipsoid(1, 1, 1).multiplyScalar(0.995); kind[i] = 0; }
    G.set([v.x, v.y, v.z], i * 3);
    // person: a bust — head, neck, and a tapered torso with rounded shoulders and upper arms
    const r = Math.random();
    let h;
    if (r < 0.33) { h = onEllipsoid(0.26, 0.33, 0.29); h.y += 0.62; }
    else if (r < 0.38) { const a = rnd(0, Math.PI * 2); h = new THREE.Vector3(Math.cos(a) * 0.1, rnd(0.2, 0.33), Math.sin(a) * 0.1); }
    else if (r < 0.86) {
      // torso surface: width grows toward the shoulders, top edge rounds over into the shoulder line
      const y = rnd(-0.95, 0.16), a = rnd(0, Math.PI * 2);
      const k = (y + 0.95) / 1.11;                          // 0 bottom → 1 top
      let w = 0.4 + 0.2 * Math.pow(k, 0.7), d = 0.22 + 0.04 * k;
      let yy = y;
      if (y > 0.04) { const u = (y - 0.04) / 0.12; w *= Math.sqrt(Math.max(0, 1 - u * u)) * 0.55 + 0.45; yy = 0.04 + u * 0.08; }
      h = new THREE.Vector3(Math.cos(a) * w, yy, Math.sin(a) * d);
    } else {
      const side = Math.random() < 0.5 ? -1 : 1, k = Math.random(), a = rnd(0, Math.PI * 2);
      h = new THREE.Vector3(side * (0.63 + k * 0.05) + Math.cos(a) * 0.09, 0.0 - k * 0.75, Math.sin(a) * 0.09);
    }
    Hm.set([h.x, h.y - 0.1, h.z], i * 3);
    // brain: two folded hemispheres + cerebellum, some interior neurons
    let b;
    const q = Math.random();
    if (q < 0.86) {
      const side = Math.random() < 0.5 ? -1 : 1;
      b = onEllipsoid(0.5, 0.46, 0.72);
      const fold = 1 + 0.07 * Math.sin(b.y * 22 + b.z * 9) * Math.sin(b.z * 17 - b.x * 6);
      b.multiplyScalar(fold * (Math.random() < 0.82 ? 1 : rnd(0.4, 0.95)));
      if (b.x * side < 0) b.x *= -0.25;           // flatten the medial wall
      b.x += side * 0.27;
    } else { b = onEllipsoid(0.36, 0.2, 0.24); b.y -= 0.42; b.z -= 0.45; }
    B.set([b.x, b.y + 0.05, b.z], i * 3);
    seed[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(G, 3));
  geo.setAttribute('aHuman', new THREE.BufferAttribute(Hm, 3));
  geo.setAttribute('aBrain', new THREE.BufferAttribute(B, 3));
  geo.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const U = { uTime: { value: 0 }, uA: { value: 0 }, uB: { value: 0 }, uPx: { value: renderer.getPixelRatio() }, uFade: { value: 1 } };
  const pts = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 aHuman; attribute vec3 aBrain; attribute float aKind; attribute float aSeed;
      uniform float uTime, uA, uB, uPx; varying vec3 vC; varying float vAl;
      void main(){
        float a = clamp((uA - aSeed * .3) / .7, 0., 1.); a = a * a * (3. - 2. * a);
        float b = clamp((uB - aSeed * .3) / .7, 0., 1.); b = b * b * (3. - 2. * b);
        vec3 p = mix(mix(position, aHuman, a), aBrain, b);
        // a little swirl mid-flight
        float mid = sin(a * 3.1416) + sin(b * 3.1416);
        p += mid * .18 * vec3(sin(aSeed * 40. + uTime), cos(aSeed * 31. + uTime), sin(aSeed * 17.));
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        float fire = pow(max(0., sin(uTime * (1.5 + aSeed * 2.) + aSeed * 60.)), 24.) * b;
        float land = mix(aKind, 1., max(a, b));
        gl_PointSize = (mix(1.3, 2.6, land) + fire * 5.) * uPx * (2.2 / -mv.z);
        vec3 mint = vec3(.49,.96,.82), vio = vec3(.55,.49,1.), amb = vec3(1.,.72,.42);
        vC = mix(mix(vio, mint, land), amb, fire);
        vAl = mix(.3, .95, land) + fire;
      }`,
    fragmentShader: `
      varying vec3 vC; varying float vAl; uniform float uFade;
      void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, 0., d);
        gl_FragColor = vec4(vC, a * a * vAl * uFade); }`,
  }));
  const world = new THREE.Group(); world.add(pts); scene.add(world);

  /* ---------- pulse lines (globe arcs + brain synapses) ---------- */
  const pulseMat = (color, speed) => new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uOp: { value: 0 }, uC: { value: new THREE.Color(color) }, uS: { value: speed } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aT; attribute float aPh; varying float vT; varying float vPh;
      void main(){ vT = aT; vPh = aPh; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `uniform float uTime, uOp, uS; uniform vec3 uC; varying float vT; varying float vPh;
      void main(){ float h = fract(uTime * uS + vPh); float g = exp(-pow((vT - h) * 9., 2.));
        gl_FragColor = vec4(uC + g * .6, (0.12 + g) * uOp); }`,
  });
  function lineGeo(segs) {
    const pos = [], t = [], ph = [];
    for (const { pts: P, phase } of segs) for (let i = 0; i < P.length - 1; i++) {
      pos.push(P[i].x, P[i].y, P[i].z, P[i + 1].x, P[i + 1].y, P[i + 1].z);
      t.push(i / (P.length - 1), (i + 1) / (P.length - 1)); ph.push(phase, phase);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1));
    g.setAttribute('aPh', new THREE.Float32BufferAttribute(ph, 1));
    return g;
  }
  // arcs from Pune to places in the story
  const PUNE = [18.52, 73.86];
  const cities = [[48.11, -1.68], [1.35, 103.82], [-33.87, 151.21], [41.88, -87.63], [51.51, -0.13], [35.68, 139.69]];
  const arcSegs = cities.map(([la, lo], k) => {
    const a = ll2v(...PUNE, 1.005), b = ll2v(la, lo, 1.005);
    const mid = a.clone().add(b).multiplyScalar(0.5); const lift = 1 + a.distanceTo(b) * 0.45; mid.normalize().multiplyScalar(lift);
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    return { pts: curve.getPoints(40), phase: k / cities.length };
  });
  const arcMat = pulseMat(0xffb86b, 0.45);
  const arcs = new THREE.LineSegments(lineGeo(arcSegs), arcMat); world.add(arcs);
  // pin at Pune
  const pinPos = ll2v(...PUNE, 1.01);
  const pin = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffb86b, transparent: true, depthTest: false }));
  pin.position.copy(pinPos); world.add(pin);
  const pinRing = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.036, 48), new THREE.MeshBasicMaterial({ color: 0xffb86b, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  pinRing.position.copy(pinPos); pinRing.lookAt(pinPos.clone().multiplyScalar(2)); world.add(pinRing);
  // atmosphere
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(1.08, 48, 32), new THREE.ShaderMaterial({
    uniforms: { uOp: { value: 1 } }, transparent: true, side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vN; varying vec3 vV; uniform float uOp;
      void main(){ float rim = 1. - abs(dot(vN, vV)); float f = pow(rim, 2.5) * smoothstep(1., .55, rim * 1.02);
        gl_FragColor = vec4(.49,.96,.82, f * .55 * uOp); }`,
  }));
  world.add(atmo);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.985, 48, 32), new THREE.MeshBasicMaterial({ color: 0x05060a, transparent: true, opacity: 0.92 }));
  world.add(core);
  // synapses: connect nearby brain neurons
  const synSegs = [];
  for (let k = 0; k < 1400 && synSegs.length < 700; k++) {
    const i = (Math.random() * N) | 0, a = new THREE.Vector3().fromArray(B, i * 3);
    for (let tries = 0; tries < 40; tries++) {
      const j = (Math.random() * N) | 0, b = new THREE.Vector3().fromArray(B, j * 3);
      const d = a.distanceTo(b);
      if (d > 0.06 && d < 0.2) {
        const mid = a.clone().lerp(b, 0.5).add(new THREE.Vector3(rnd(-.03, .03), rnd(-.03, .03), rnd(-.03, .03)));
        synSegs.push({ pts: new THREE.QuadraticBezierCurve3(a, mid, b).getPoints(8), phase: Math.random() }); break;
      }
    }
  }
  const synMat = pulseMat(0x8b7cff, 0.7);
  const syn = new THREE.LineSegments(lineGeo(synSegs), synMat); world.add(syn);
  // focus neuron for the final zoom (front, upper)
  let focusIdx = 0, best = -Infinity;
  for (let i = 0; i < N; i++) { const z = B[i * 3 + 2] + B[i * 3 + 1] * 0.4 - Math.abs(B[i * 3]) * 0.5; if (z > best) { best = z; focusIdx = i; } }
  const focus = new THREE.Vector3().fromArray(B, focusIdx * 3);
  const gc = document.createElement('canvas'); gc.width = gc.height = 128;
  const g2 = gc.getContext('2d'), grd = g2.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.25, 'rgba(124,245,210,.65)'); grd.addColorStop(0.6, 'rgba(139,124,255,.18)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g2.fillStyle = grd; g2.fillRect(0, 0, 128, 128);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(gc), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.position.copy(focus); glow.scale.setScalar(0.08); world.add(glow);

  /* ---------- timeline ---------- */
  const WORDS = ['intent', 'context', 'evidence', 'memory', 'Pune', 'trust', 'signal'];
  let loop = 0, lastLoopIdx = -1;
  const T = 17; // seconds per loop
  const ease = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  const seg = (t, a, b) => ease(Math.min(1, Math.max(0, (t - a) / (b - a))));
  const punePhaseY = -Math.atan2(pinPos.x, pinPos.z);
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();

  let visible = false, t0 = performance.now();
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.15 }).observe(host);

  function setStage(i, cap) {
    stages.forEach((s, k) => { s.classList.toggle('on', k === i); s.classList.toggle('done', k < i); });
    if (capEl.textContent !== cap) capEl.textContent = cap;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!visible || document.hidden) { t0 += 16; return; }
    const time = (now - t0) / 1000 * (reduceMotion ? 0.5 : 1);
    const t = time % T, idx = Math.floor(time / T);
    if (idx !== lastLoopIdx) { lastLoopIdx = idx; wordEl.textContent = WORDS[loop++ % WORDS.length]; }
    U.uTime.value = time;

    // morph weights
    U.uA.value = seg(t, 6.0, 7.6);
    U.uB.value = seg(t, 8.6, 10.2);
    const globeVis = 1 - seg(t, 5.8, 6.8);
    arcMat.uniforms.uOp.value = globeVis; atmo.material.uniforms.uOp.value = globeVis;
    core.material.opacity = 0.92 * globeVis; core.visible = globeVis > 0.01;
    pin.material.opacity = globeVis; pinRing.material.opacity = globeVis * (1 - ((time * 0.8) % 1));
    pinRing.scale.setScalar(1 + ((time * 0.8) % 1) * 2.5);
    synMat.uniforms.uOp.value = seg(t, 9.6, 10.6) * (1 - seg(t, 15.6, 16.4));

    // world rotation: spin → face Pune → slow turn for person/brain
    const toPune = seg(t, 3.6, 5.4);
    let ry = lerpN(punePhaseY + 1.7 - t * 0.3, punePhaseY, toPune);
    let rx = lerpN(0.25, 18.5 * Math.PI / 180 * 0.9, toPune);
    const baseY = punePhaseY;
    if (t > 5.8) { const k = seg(t, 5.8, 7.4); ry = lerpN(baseY, Math.sin(time * 0.4) * 0.5, k); rx = lerpN(rx, 0, k); }
    if (t > 10.2) ry = Math.sin(time * 0.4) * 0.5 * (1 - seg(t, 11.8, 12.6)) ;
    world.rotation.set(rx, ry, 0);

    // camera path
    camLook.set(0, 0, 0);
    let z = 3.1;
    z = lerpN(z, 1.75, seg(t, 4.2, 5.6));                 // zoom to Pune
    z = lerpN(z, 3.0, seg(t, 5.9, 7.4));                  // pull back for the person
    camLook.y = lerpN(0, 0.1, seg(t, 6, 7.4));
    z = lerpN(z, 2.35, seg(t, 8.4, 10));                  // into the head
    camLook.y = lerpN(camLook.y, 0, seg(t, 8.4, 10));
    const fz = seg(t, 12.2, 14.2);                         // into one synapse
    const fw = focus.clone().applyEuler(world.rotation);
    camPos.set(0, 0, z).lerp(fw.clone().add(new THREE.Vector3(0, 0, 0.6)), fz);
    camLook.lerp(fw, fz);
    camera.position.copy(camPos); camera.lookAt(camLook);
    glow.material.opacity = fz * (0.6 + Math.sin(time * 8) * 0.3);
    glow.scale.setScalar(0.08 + fz * 0.32);

    // the word: a unit of knowledge
    const wv = seg(t, 13.4, 14.2) * (1 - seg(t, 16.0, 16.6));
    wordBox.style.opacity = wv; wordBox.style.transform = `translate(-50%,-50%) scale(${0.85 + wv * 0.15})`;
    U.uFade.value = 1 - seg(t, 16.2, 16.9) + seg(t, 0, 0.5) * (t < 1 ? 1 : 0) * 0;
    if (t < 0.6) U.uFade.value = seg(t, 0, 0.6);

    // captions + stage rail
    if (t < 4.2) setStage(0, 'Globe · signals from everywhere');
    else if (t < 6.0) setStage(1, 'Place · Pune, India · 18.5°N 73.9°E');
    else if (t < 8.8) setStage(2, 'Person · one point of view');
    else if (t < 12.6) setStage(3, 'Brain · neurons firing across synapses');
    else setStage(4, 'Knowledge · one unit, like a word');

    renderer.render(scene, camera);
  }
  function lerpN(a, b, k) { return a + (b - a) * k; }
  requestAnimationFrame(frame);
}

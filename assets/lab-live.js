/* ==========================================================
   Lab: living previews.
   - Site tours: muted looping videos that play only while on screen,
     with a progress bar. Hovering a card speeds it up a little.
   - Cellular-Automata card: a real simulation running in a canvas.
   ========================================================== */
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Video tours ---------- */
const tours = [...document.querySelectorAll('[data-tour]')];
const io = new IntersectionObserver(entries => {
  for (const e of entries) {
    const v = e.target.querySelector('video');
    if (e.isIntersecting && !reduceMotion) {
      if (v.preload === 'none') { v.preload = 'auto'; v.load(); }
      v.play().catch(() => {});
    } else v.pause();
  }
}, { threshold: 0.35 });
tours.forEach(t => {
  io.observe(t);
  const v = t.querySelector('video'), bar = t.querySelector('.shot__bar i');
  const card = t.closest('.prod');
  v.addEventListener('timeupdate', () => { if (v.duration) bar.style.transform = `scaleX(${v.currentTime / v.duration})`; });
  v.addEventListener('playing', () => t.classList.add('is-playing'));
  card?.addEventListener('pointerenter', () => { v.playbackRate = 1.25; });
  card?.addEventListener('pointerleave', () => { v.playbackRate = 1; });
});

/* ---------- Cellular automata ---------- */
const caHost = document.querySelector('[data-ca]');
if (caHost) {
  const cv = caHost.querySelector('canvas'), ctx = cv.getContext('2d');
  const nameEl = caHost.querySelector('.ca__name'), genEl = caHost.querySelector('.ca__gen');
  const CELL = 7;
  let cols = 0, rows = 0, grid, next, gen = 0, mode = 'life', ant = null, visible = false, acc = 0, last = 0;
  const NAMES = { life: 'Game of Life', brain: "Brian's Brain", ant: "Langton's Ant" };

  function size() {
    const r = caHost.getBoundingClientRect(), dpr = Math.min(devicePixelRatio, 2);
    cv.width = r.width * dpr; cv.height = r.height * dpr; cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const c = Math.floor(r.width / CELL), rr = Math.floor(r.height / CELL);
    if (c !== cols || rr !== rows) { cols = c; rows = rr; seed(); }
  }
  function seed() {
    grid = new Uint8Array(cols * rows); next = new Uint8Array(cols * rows); gen = 0;
    if (mode === 'ant') { ant = { x: cols >> 1, y: rows >> 1, d: 0 }; return; }
    for (let i = 0; i < grid.length; i++) grid[i] = Math.random() < (mode === 'brain' ? 0.12 : 0.22) ? 1 : 0;
    // a few gliders for character
    if (mode === 'life') for (let k = 0; k < 6; k++) glider((Math.random() * (cols - 4)) | 0, (Math.random() * (rows - 4)) | 0);
  }
  function glider(x, y) { [[1, 0], [2, 1], [0, 2], [1, 2], [2, 2]].forEach(([dx, dy]) => grid[(y + dy) * cols + x + dx] = 1); }
  const at = (x, y) => grid[((y + rows) % rows) * cols + ((x + cols) % cols)];

  function step() {
    gen++;
    if (mode === 'ant') {
      for (let s = 0; s < 18; s++) {
        const i = ant.y * cols + ant.x;
        ant.d = (ant.d + (grid[i] ? 3 : 1)) % 4; grid[i] = grid[i] ? 0 : 1;
        ant.x = (ant.x + [0, 1, 0, -1][ant.d] + cols) % cols; ant.y = (ant.y + [-1, 0, 1, 0][ant.d] + rows) % rows;
      }
      return;
    }
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) n += at(x + dx, y + dy) === 1 ? 1 : 0;
      const i = y * cols + x, c = grid[i];
      if (mode === 'life') next[i] = n === 3 || (c === 1 && n === 2) ? 1 : (c === 1 ? 2 : (c >= 2 && c < 6 ? c + 1 : 0)); // 2..5 = fading trail
      else next[i] = c === 0 ? (n === 2 ? 1 : 0) : c === 1 ? 2 : 0;           // brian's brain: off → on → dying
    }
    [grid, next] = [next, grid];
    if (mode === 'life') {
      let alive = 0; for (let i = 0; i < grid.length; i++) if (grid[i] === 1) alive++;
      if (alive < grid.length * 0.02) for (let k = 0; k < 8; k++) glider((Math.random() * (cols - 4)) | 0, (Math.random() * (rows - 4)) | 0);
    }
  }
  function draw() {
    const w = cols * CELL, h = rows * CELL;
    ctx.fillStyle = '#07080d'; ctx.fillRect(0, 0, w + CELL, h + CELL);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const c = grid[y * cols + x]; if (!c) continue;
      if (mode === 'life') ctx.fillStyle = c === 1 ? '#7cf5d2' : `rgba(139,124,255,${0.5 - (c - 2) * 0.11})`;
      else if (mode === 'brain') ctx.fillStyle = c === 1 ? '#7cf5d2' : 'rgba(255,184,107,.55)';
      else ctx.fillStyle = 'rgba(124,245,210,.85)';
      ctx.fillRect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2);
    }
    if (mode === 'ant' && ant) { ctx.fillStyle = '#ffb86b'; ctx.fillRect(ant.x * CELL - 1, ant.y * CELL - 1, CELL + 2, CELL + 2); }
    genEl.textContent = `gen ${gen}`;
  }
  function loop(now) {
    requestAnimationFrame(loop);
    if (!visible || document.hidden) { last = now; return; }
    acc += now - last; last = now;
    const every = reduceMotion ? 400 : (mode === 'ant' ? 30 : 90);
    if (acc > every) { acc = 0; step(); draw(); }
  }
  caHost.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', e => {
    e.stopPropagation();
    mode = b.dataset.mode; nameEl.textContent = NAMES[mode];
    caHost.querySelectorAll('[data-mode]').forEach(x => x.classList.toggle('on', x === b));
    seed(); draw();
  }));
  cv.addEventListener('pointerdown', e => {   // click to seed new life where you point
    const r = cv.getBoundingClientRect(), x = ((e.clientX - r.left) / CELL) | 0, y = ((e.clientY - r.top) / CELL) | 0;
    if (mode === 'ant') { ant = { x, y, d: 0 }; return; }
    for (let k = 0; k < 40; k++) { const xx = x + ((Math.random() * 9) | 0) - 4, yy = y + ((Math.random() * 9) | 0) - 4; if (xx >= 0 && yy >= 0 && xx < cols && yy < rows) grid[yy * cols + xx] = 1; }
    draw();
  });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.1 }).observe(caHost);
  new ResizeObserver(size).observe(caHost);
  size(); draw(); requestAnimationFrame(loop);
}

/* ---------- GenieEye: World Window (simulated feed, clearly labelled) ---------- */
const eye = document.querySelector('[data-eye]');
if (eye) (async () => {
  const cv = eye.querySelector('.eye__map'), ctx = cv.getContext('2d');
  const list = eye.querySelector('.eye__list');
  const cnt = k => eye.querySelector(`[data-c="${k}"]`);
  const gate = k => eye.querySelector(`[data-g="${k}"]`);
  const land = await fetch('assets/genie-land.json').then(r => r.json()).catch(() => []);
  const KINDS = {
    quake: { c: '#ffb86b', label: 'Earthquake' }, fire: { c: '#ff6b5a', label: 'Wildfire' },
    storm: { c: '#8b7cff', label: 'Storm' }, volcano: { c: '#ff9a3c', label: 'Volcano' },
    flood: { c: '#5ec8ff', label: 'Flood' }, alert: { c: '#7cf5d2', label: 'Official alert' },
  };
  // Illustrative places only; the card is labelled "Simulated feed".
  const PLACES = [
    ['quake', 'M5.4 · off coast of Chile', -33, -72], ['fire', 'Wildfire · New South Wales', -33, 150],
    ['storm', 'Cyclone · Bay of Bengal', 15, 88], ['volcano', 'Volcanic activity · Iceland', 64, -19],
    ['flood', 'River flood · Assam', 26, 92], ['alert', 'Heat warning · Rajasthan', 26, 73],
    ['quake', 'M4.8 · Hokkaido', 43, 143], ['fire', 'Wildfire · California', 37, -120],
    ['storm', 'Tropical storm · Gulf of Mexico', 25, -90], ['alert', 'Wind warning · Netherlands', 52, 5],
    ['flood', 'Flash flood · Valencia', 39, -0.4], ['quake', 'M5.1 · Sumatra', -1, 100],
  ];
  const TAGS = ['new here', 'repeat', 'worse than recent'];
  let W = 0, H = 0, mapW = 0, base = null, visible = false;
  const pings = [];
  let obs = 0, pri = 0, exp = 0, quota = 0, k = 0, lastEv = 0, explaining = false;

  const proj = (lat, lon) => [(lon + 180) / 360 * mapW, (78 - lat) / 136 * H];
  function size() {
    const r = eye.getBoundingClientRect(), dpr = Math.min(devicePixelRatio, 2);
    W = r.width; H = r.height; mapW = W * (W < 520 ? 1 : 0.62);
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    base = document.createElement('canvas'); base.width = W * dpr; base.height = H * dpr;
    const b = base.getContext('2d'); b.setTransform(dpr, 0, 0, dpr, 0, 0);
    b.fillStyle = '#06080c'; b.fillRect(0, 0, W, H);
    b.strokeStyle = 'rgba(124,245,210,.05)';
    for (let lo = -180; lo <= 180; lo += 30) { const [x] = proj(0, lo); b.beginPath(); b.moveTo(x, 0); b.lineTo(x, H); b.stroke(); }
    for (let la = -60; la <= 75; la += 15) { const [, y] = proj(la, 0); b.beginPath(); b.moveTo(0, y); b.lineTo(mapW, y); b.stroke(); }
    b.fillStyle = 'rgba(124,245,210,.55)';
    for (let i = 0; i < land.length; i += 2) {
      const [x, y] = proj(land[i], land[i + 1]);
      if (y > 0 && y < H) b.fillRect(x, y, 1.4, 1.4);
    }
  }
  function addEvent(now) {
    const [kind, title, lat, lon] = PLACES[k++ % PLACES.length];
    const p = Math.round((0.35 + Math.random() * 0.63) * 100) / 100;
    const tag = TAGS[(Math.random() * (p > 0.8 ? 3 : 2)) | 0];
    pings.push({ lat, lon, c: KINDS[kind].c, t0: now, big: p > 0.8 });
    pri++;
    const li = document.createElement('li');
    li.style.setProperty('--c', KINDS[kind].c);
    li.dataset.p = p;
    li.innerHTML = `<i></i><div><b>${title}</b><span class="mono">${KINDS[kind].label} · ${tag}</span></div><em class="mono">${p.toFixed(2)}</em>`;
    // insert by priority, keep five
    const items = [...list.children]; const at = items.find(x => +x.dataset.p < p);
    list.insertBefore(li, at || null);
    while (list.children.length > 5) list.lastElementChild.remove();
    requestAnimationFrame(() => li.classList.add('in'));
    if (p > 0.8 && !explaining) explain(li);
  }
  async function explain(li) {
    explaining = true;
    const wait = ms => new Promise(r => setTimeout(r, ms));
    Object.values({ a: gate('policy'), b: gate('quota'), c: gate('breaker') }).forEach(g => g.className = '');
    li.classList.add('sel');
    gate('policy').className = 'run'; await wait(500); gate('policy').className = 'ok';
    if (quota >= 5) {
      gate('quota').textContent = 'quota 5/5 · refused'; gate('quota').className = 'no';
      li.querySelector('span').textContent += ' · explain refused';
      await wait(1600); quota = 0; gate('quota').textContent = 'quota 0/5 · new day';
    } else {
      quota++; gate('quota').textContent = `quota ${quota}/5`; gate('quota').className = 'run'; await wait(450); gate('quota').className = 'ok';
      gate('breaker').className = 'run'; await wait(400); gate('breaker').className = 'ok';
      exp++; li.querySelector('span').textContent += ' · explained';
    }
    await wait(900); li.classList.remove('sel'); explaining = false;
  }
  function draw(now) {
    requestAnimationFrame(draw);
    if (!visible || document.hidden || !base) return;
    if (now - lastEv > 1500) { lastEv = now; addEvent(now); }
    obs += 37 + ((Math.random() * 60) | 0);
    cnt('obs').textContent = obs.toLocaleString(); cnt('pri').textContent = pri; cnt('exp').textContent = exp;
    ctx.drawImage(base, 0, 0, W, H);
    // sweep
    const sx = ((now / 30) % (mapW + 80)) - 40;
    const g = ctx.createLinearGradient(sx - 60, 0, sx, 0);
    g.addColorStop(0, 'rgba(124,245,210,0)'); g.addColorStop(1, 'rgba(124,245,210,.12)');
    ctx.fillStyle = g; ctx.fillRect(sx - 60, 0, 60, H);
    // pings
    for (let i = pings.length - 1; i >= 0; i--) {
      const pg = pings[i], age = (now - pg.t0) / 1000;
      if (age > 9) { pings.splice(i, 1); continue; }
      const [x, y] = proj(pg.lat, pg.lon);
      ctx.fillStyle = pg.c; ctx.globalAlpha = Math.max(0.35, 1 - age / 9);
      ctx.beginPath(); ctx.arc(x, y, pg.big ? 3.6 : 2.6, 0, Math.PI * 2); ctx.fill();
      for (let r = 0; r < 2; r++) {
        const ph = (age * 0.8 + r * 0.5) % 1;
        ctx.globalAlpha = (1 - ph) * 0.8; ctx.strokeStyle = pg.c; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(x, y, 4 + ph * (pg.big ? 26 : 16), 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.1 }).observe(eye);
  new ResizeObserver(size).observe(eye);
  size(); requestAnimationFrame(draw);
})();

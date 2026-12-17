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

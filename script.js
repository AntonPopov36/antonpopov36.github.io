// Everything on the board is drawn on one low-resolution canvas: 1 canvas pixel = 1 "board pixel" (C screen pixels).
// Positions below are in board pixels unless they say otherwise.
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const GREY = '#3c4145', GREEN = '#6aa84f', LEAF = '#b6d7a8';
const canvas = $('#board'), g = canvas.getContext('2d'), hero = $('.hero'), foot = $('footer'), root = document.documentElement;
const wide = matchMedia('(min-width:760px)');
const pauseKey = 'cv.animationsPaused';
let still = false;
try { still = localStorage.getItem(pauseKey) === 'true'; } catch { /* Storage may be disabled. */ }
let C = 4, W = 0, H = 0, top0 = 0, docH = 0, heroH = 0, footY = 0, railX = 0, time = 0;
const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------- pixel lettering (same letters as the CV) ---------- */
const O7 = ['.#####.', '#######', ...Array(4).fill('##...##'), '#######', '.#####.'];
const GLYPH = {
  A: [0, ['.######.', '########', ...Array(4).fill('##....##'), '########', '########', ...Array(4).fill('##....##')]],
  P: [0, ['#######.', '########', ...Array(4).fill('##....##'), '########', '#######.', ...Array(4).fill('##......')]],
  n: [4, ['######.', '#######', ...Array(6).fill('##...##')]], o: [4, O7],
  t: [1, [...Array(3).fill('.##..'), '#####', '#####', ...Array(4).fill('.##..'), '.####', '..###']],
  p: [4, ['######.', '#######', ...Array(4).fill('##...##'), '#######', '######.', ...Array(4).fill('##.....')]],
  v: [4, [...Array(5).fill('##...##'), '.##.##.', '.#####.', '..###..']],
};

/* ---------- name: loose blocks that fly together and scatter from the pointer ---------- */
let blocks = [], B = 3, nameRight = 0, railStart = 0;
const mouse = { x: -999, y: -999 };
function buildName() {
  const old = blocks, lines = innerWidth < 700 ? ['Anton', 'Popov'] : ['Anton Popov'];
  const left = parseFloat(getComputedStyle(hero).paddingLeft), cols = lines[1] ? 44 : 92;
  B = Math.max(1, Math.floor((root.clientWidth - left - 24) / cols / C));
  blocks = [];
  lines.forEach((line, row) => {
    let x = Math.round(left / C), y = Math.round((wide.matches ? 64 : 32) / C) + row * 15 * B;
    for (const ch of line) {
      if (ch === ' ') { x += 4 * B; continue; }
      const [drop, rows] = GLYPH[ch];
      rows.forEach((r, j) => [...r].forEach((c, i) => {
        if (c !== '#') return;
        const n = blocks.length, tx = x + i * B, ty = y + (drop + j) * B, o = old[n];
        blocks.push({ tx, ty, x: o ? o.x : hash(n, 1) * W, y: o ? o.y : heroH * (.6 + hash(n, 2) * .6), vx: 0, vy: 0, wait: o ? 0 : hash(n, 3) * .5 + tx / W * .5 });
      }));
      x += (rows[0].length + 2) * B;
    }
  });
  nameRight = Math.max(...blocks.map(b => b.tx + B));
  const bottom = Math.max(...blocks.map(b => b.ty + B));
  railStart = bottom + 8;
  hero.style.setProperty('--name-h', `${bottom * C + 28}px`);
}
function drawName(dt) {
  const f = dt * 60, R = 7 * B;
  for (const b of blocks) {
    if (still) { b.x = b.tx; b.y = b.ty; b.vx = b.vy = 0; }
    else if (time > b.wait) {
      const dx = b.x - mouse.x, dy = b.y - mouse.y, d = Math.hypot(dx, dy) || 1;
      if (d < R) { const k = (1 - d / R) * 1.5 * f; b.vx += dx / d * k; b.vy += dy / d * k; }
      b.vx += (b.tx - b.x) * .02 * f; b.vy += (b.ty - b.y) * .02 * f;
      const drag = Math.pow(.82, f); b.vx *= drag; b.vy *= drag;
      b.x += b.vx * f; b.y += b.vy * f;
    }
    const away = Math.abs(b.x - b.tx) + Math.abs(b.y - b.ty);
    box(Math.round(b.x), Math.round(b.y), B, B, away > 5 * B ? GREEN : away > 2 * B ? LEAF : '#fff');
  }
}

/* ---------- drawing helpers ---------- */
function box(x, y, w, h, colour) { g.fillStyle = colour; g.fillRect(x, y - top0, w, h); }
// Pixel track through a list of points; diagonals climb in 2-pixel steps, as on the CV. Returns every pixel in order.
function track(pts) {
  const out = []; let [x, y] = pts[0].map(Math.round), vert = false;
  out.push([x, y, 0]);
  for (const p of pts.slice(1)) {
    const a = Math.round(p[0]), b = Math.round(p[1]);
    const sx = Math.sign(a - x), sy = Math.sign(b - y);
    let k = vert ? 0 : 2;
    while (x !== a || y !== b) {
      if (x === a) y += sy; else if (y === b) x += sx; else if (k++ % 4 < 2) x += sx; else y += sy;
      out.push([x, y, sx && sy ? 2 : sx ? 0 : 1]);
    }
    vert = sy && !sx;
  }
  return out;
}
// Draws a track with a slow ripple running along it and nodes travelling on it. grow = how much of it exists yet (0 to 1).
function wire(cells, seed, { grow = 1, nodes = 1, end = '', ripple = 1.6, speed = 16, bg = '#eef5ea' } = {}) {
  const n = cells.length, shown = Math.floor(n * grow), pts = [];
  let px, py;
  ripple *= clamp((n - 30) / 40, 0, 1);              // short wires only slide their bend
  for (let i = 0; i < shown; i++) {
    const [x, y, dir] = cells[i];
    const off = Math.round(ripple * Math.min(1, i / 14, (n - 1 - i) / 14) * Math.sin(i * .11 - time * 1.9 + seed * 9));
    const cx = x + (dir === 1 ? off : 0), cy = y + (dir === 1 ? 0 : off);
    if (px === undefined) { px = cx; py = cy; }
    while (px !== cx) { box(px, py, 1, 1, GREEN); px += Math.sign(cx - px); }
    while (py !== cy) { box(px, py, 1, 1, GREEN); py += Math.sign(cy - py); }
    box(cx, cy, 1, 1, GREEN); pts.push([cx, cy]);
  }
  const node = (p, hollow) => { if (!p) return; box(p[0] - 1, p[1] - 1, 3, 3, GREEN); if (hollow) box(p[0], p[1], 1, 1, bg); };
  if (grow < 1) node(pts[shown - 1]);
  else for (let k = 0; k < nodes; k++) node(pts[Math.floor((time * speed + (seed + k / nodes) * n) % n)], k % 2);
  if (end && grow === 1) node(pts[n - 1], end === 'o');
}
const railAt = y => railX + Math.round((wide.matches ? 2.4 : 1) * Math.sin(y * .045 - time * 1.1));
function rail() {
  // On phones the stacked intro fills several screens. Start the rail under the name.
  const start = wide.matches ? heroH : railStart;
  const a = Math.max(start, top0), b = Math.min(footY, top0 + H);
  if (!wide.matches && start >= top0 && start < b) {
    wire(track([[railAt(start), start], [railX + 4, start - 4], [railX + 28, start - 4]]), .3, { end: 'o', bg: GREY });
  }
  let px = railAt(a);
  for (let y = a; y < b; y++) { const x = railAt(y); box(Math.min(px, x), y, Math.abs(px - x) + 1, 1, GREEN); px = x; }
  for (let k = 0, len = footY - start, n = Math.ceil(len / 90); k < n; k++) {
    const y = Math.floor(start + (time * 22 + k * len / n) % len);
    if (y < a || y >= b) continue;
    box(railAt(y) - 1, y - 1, 3, 3, GREEN); if (k % 2) box(railAt(y), y, 1, 1, y < heroH ? GREY : '#eef5ea');
  }
}
// Edge where the grey breaks up into squares. dir 1 = crumbles downward from the header, -1 = upward from the footer.
function dither(edge, dir) {
  const S = B >= 3 ? 3 : 2, rows = 7;
  box(0, dir > 0 ? edge - 1 : edge, W, 1, GREY);          // hides the seam where the section starts
  if (edge + 60 < top0 || edge - 60 > top0 + H) return;
  for (let r = 0; r < rows; r++) for (let c = 0; c * S < W; c++) {
    const keep = Math.pow(1 - (r + .35) / rows, 1.25), h = hash(c, r + dir * 40);
    if (h + .16 * Math.sin(time * (.8 + hash(c, 9) * 1.4) + h * 40) > keep) continue;
    const k = hash(c + 7, r);
    box(c * S, dir > 0 ? edge + r * S : edge - (r + 1) * S, S, S, k > .1 + .35 * r / rows ? GREY : k > .05 ? GREEN : LEAF);
  }
}

/* ---------- loose falling pixels ---------- */
let bits = [], nextBit = 0;
const spill = (x, y, vx, vy, life = 1.4, colour = GREEN, size = 2) => { if (!still && bits.length < 400) bits.push({ x, y, vx, vy, life, colour, size }); };
function drawBits(dt) {
  if (time > nextBit) {
    nextBit = time + .07;
    if (top0 < heroH) spill(Math.floor(Math.random() * W / 3) * 3, heroH + 9 + Math.random() * 9, 0, 6 + Math.random() * 16, 2.6, Math.random() < .55 ? GREY : GREEN, B >= 3 ? 3 : 2);
    if (top0 + H > footY) spill(Math.floor(Math.random() * W / 3) * 3, footY - 12 - Math.random() * 9, 0, -6 - Math.random() * 12, 2.2, Math.random() < .55 ? GREY : GREEN, 3);
  }
  bits = bits.filter(b => (b.life -= dt) > 0);
  for (const b of bits) {
    b.x += b.vx * dt; b.y += b.vy * dt;
    box(Math.round(b.x), Math.round(b.y), b.size, b.size, b.life < .5 ? LEAF : b.colour);
  }
}

/* ---------- windows ---------- */
const wins = $$('.win').map((el, i) => {
  const title = el.querySelector('h3'), name = title.textContent;
  const button = (label, path) => `<button type="button" aria-label="${label} ${name}"><svg viewBox="0 0 7 7" shape-rendering="crispEdges" aria-hidden="true"><path d="${path}"/></svg></button>`;
  title.insertAdjacentHTML('beforeend', '<span class="grip" aria-hidden="true"></span>' + button('Minimise', 'M0 5h7v2H0z')
    + button('Close', [0, 1, 2, 3, 4, 5, 6].map(k => `M${Math.min(k, 5)} ${k}h2v1h-2zM${Math.max(5 - k, 0)} ${k}h2v1h-2z`).join('')));
  const reopen = document.createElement('button');
  reopen.type = 'button'; reopen.className = 'reopen'; reopen.textContent = 'Reopen ' + name; el.append(reopen);
  const w = { el, title, seed: hash(i, 5), dx: 0, dy: 0, from: null, start: Infinity, sec: el.closest('.hero,.desk') };
  const [mini, close] = title.querySelectorAll('button');
  mini.setAttribute('aria-expanded', 'true');
  mini.onclick = () => { mini.setAttribute('aria-expanded', String(!el.classList.toggle('mini'))); measure(); };
  close.onclick = () => { burst(w, 40); el.classList.remove('mini', 'opening'); mini.setAttribute('aria-expanded', 'true'); el.classList.add('closed'); move(w, 0, 0); measure(); reopen.focus({ preventScroll: true }); };
  reopen.onclick = () => { el.classList.remove('closed'); pop(w); measure(); close.focus({ preventScroll: true }); };
  $$('.tags li', el).forEach((li, k) => li.style.setProperty('--i', k));
  drag(w); el.addEventListener('pointerdown', () => raise(w));
  return w;
});
let z = 10;
const raise = w => { w.el.style.zIndex = ++z; };   // the taskbar sits at 1000
function move(w, dx, dy) { w.dx = dx; w.dy = dy; w.el.style.translate = `${dx}px ${dy}px`; }
function pop(w) { w.el.classList.remove('waiting', 'opening'); void w.el.offsetWidth; w.el.classList.add('opening'); }
function burst(w, n) { for (let i = 0; i < n; i++) spill(w.l + Math.random() * (w.r - w.l), w.t + Math.random() * (w.b - w.t), (Math.random() - .5) * 60, (Math.random() - .5) * 60, .5 + Math.random()); }
function drag(w) {
  w.title.addEventListener('pointerdown', e => {
    if (e.button || e.target.closest('button') || (!wide.matches && !e.target.closest('.grip'))) return;
    const x0 = e.clientX, y0 = e.clientY + scrollY, bx = w.dx, by = w.dy;
    const home = { l: w.l * C - bx, r: w.r * C - bx, t: w.t * C - by };
    let lx = bx, ly = by;
    w.title.setPointerCapture(e.pointerId); w.el.classList.add('drag');
    const go = ev => {
      // snap to the pixel grid and keep the title bar on the page
      const dx = Math.round(clamp(bx + ev.clientX - x0, (railX + 6) * C - home.l, Math.max(0, W * C - 12 - home.r)) / C) * C;
      const dy = Math.round(clamp(by + ev.clientY + scrollY - y0, 8 - home.t, docH * C - 120 - home.t) / C) * C;
      move(w, dx, dy); place(w);
      const far = Math.min(6, (Math.abs(dx - lx) + Math.abs(dy - ly)) / 14);
      for (let i = 0; i < far; i++) spill(dx > lx ? w.l : w.r, w.t + Math.random() * (w.b - w.t), (lx - dx) * .3, (ly - dy) * .3 + 6, .5 + Math.random() * .7);
      lx = dx; ly = dy;
    };
    const stop = () => {
      w.title.removeEventListener('pointermove', go); w.el.classList.remove('drag');
      if (!wide.matches) move(w, 0, 0); // keep stacked cards from covering each other
      measure();
    };
    w.title.addEventListener('pointermove', go);
    w.title.addEventListener('lostpointercapture', stop, { once: true });
  });
}

/* ---------- measuring ---------- */
function place(w) {
  const l = w.hx + w.dx, t = w.hy + w.dy;
  w.l = Math.round(l / C); w.t = Math.round(t / C); w.r = Math.round((l + w.w) / C); w.b = Math.round((t + w.h) / C); w.ty = Math.round((t + 23) / C);
}
function measure() {
  for (const w of wins) {
    const r = w.el.getBoundingClientRect();
    w.hx = r.left - w.dx; w.hy = r.top + scrollY - w.dy; w.w = r.width; w.h = r.height; place(w);
  }
  heroH = Math.round(hero.offsetHeight / C); footY = Math.round((foot.getBoundingClientRect().top + scrollY) / C);
  docH = Math.floor(document.body.offsetHeight / C);
}
function layout() {
  const vw = root.clientWidth;
  C = clamp(Math.round(vw / 360), 3, 6); root.style.setProperty('--px', C + 'px');
  W = Math.ceil(vw / C);
  railX = Math.round((parseFloat(getComputedStyle(hero).paddingLeft) - (wide.matches ? 46 : 20)) / C);
  for (const w of wins) if (!wide.matches && (w.dx || w.dy)) move(w, 0, 0);
  heroH = Math.round(hero.offsetHeight / C); buildName(); measure();
  H = Math.min(docH, Math.ceil(innerHeight / C) + 200);
  canvas.width = W; canvas.height = H; canvas.style.width = W * C + 'px'; canvas.style.height = H * C + 'px';
  // each window is wired to the closest window on its left in the same section, otherwise to the rail
  for (const w of wins) {
    const l = w.hx, t = w.hy;
    w.from = w.sec === hero ? null : wins.filter(o => o !== w && o.sec === w.sec && o.hx + o.w <= l + 4 && o.hy < t + w.h && o.hy + o.h > t).sort((a, b) => b.hx + b.w - a.hx - a.w || Math.abs(a.hy - t) - Math.abs(b.hy - t))[0] || null;
  }
}

/* ---------- wires ---------- */
// Across, a chamfered climb, across again. The bend slides back and forth, so the line itself keeps moving.
function route(x0, y0, x1, y1, seed) {
  const dx = x1 - x0, dy = y1 - y0, s = Math.sign(dx) || 1, q = Math.sign(dy), len = Math.abs(dx);
  const d = Math.floor(clamp(Math.abs(dy) / 2, 0, Math.min(10, len / 2 - 1)));
  const room = len - 2 * d, xa = x0 + s * room * (.5 + .35 * Math.sin(time * .7 + seed * 20));
  return track([[x0, y0], [xa, y0], [xa + s * d, y0 + q * d], [xa + s * d, y1 - q * d], [xa + 2 * s * d, y1], [x1, y1]]);
}
const flip = cells => cells.map(([x, y, d]) => [y, x, d === 2 ? 2 : 1 - d]);
function wireWindow(w) {
  const grow = still ? 1 : clamp((performance.now() - w.start) / 420, 0, 1);
  if (!grow) return;
  const p = w.from, o = { grow, ripple: 1.1 };
  let cells;
  if (!p) {
    if (w.ty < heroH && wide.matches) return;
    const x = railAt(w.ty); cells = route(x, w.ty, w.l, w.ty, w.seed);
    box(x - 1, w.ty - 1, 3, 3, GREEN);
  } else {
    if (Math.max(p.ty, w.ty, w.b, p.b) < top0 || Math.min(p.t, w.t) > top0 + H) return;
    if (w.l >= p.r + 3) cells = route(p.r, p.ty, w.l, w.ty, w.seed);
    else if (w.r <= p.l - 3) cells = route(p.l, p.ty, w.r, w.ty, w.seed);
    else { const down = w.t > p.t; cells = flip(route(down ? p.b : p.t, p.l + p.r >> 1, down ? w.t : w.b, w.l + w.r >> 1, w.seed)); }
  }
  wire(cells, w.seed, o);
}
function loose() {   // traces that are not tied to a wire between windows
  const sway = (k, a) => a * Math.sin(time * .5 + k * 2.1);
  const right = (y, a, d, b, k, end, bg) => { if (y + 40 > top0 && y - 40 < top0 + H) wire(track([[W, y], [W - a - sway(k, 5), y], [W - a - d - sway(k, 5), y + d], [W - a - d - b - sway(k + 1, 4), y + d]]), hash(k, 2), { end, bg, nodes: 2, ripple: .9 }); };
  if (!wide.matches && top0 < railStart) {
    // Keep both traces clear of the lettering, even when the font steps up a size.
    const span = Math.min(34, W - nameRight - 5);
    if (span >= 16) {
      for (let k = 0; k < 2; k++) {
        const y = 9 + k * 10, tip = W - span + k * 6, bend = tip + 8 + sway(k, 2);
        wire(track([[W, y], [bend, y], [tip, y + 6], [tip, y + 19]]), k * .4, { end: k ? '*' : 'o', bg: GREY });
      }
    } else {
      wire(track([[W, 3], [W - 18, 3], [W - 22, 6], [W - 40, 6]]), .2, { end: 'o', bg: GREY });
    }
  } else if (W > 250) { right(6, 26, 7, 16, 1, 'o', GREY); right(12, 20, 9, 8, 2, '*', GREY); right(18, 13, 9, 1, 3, 'o', GREY); }
  if (W > 250) { right(heroH - 26, 14, 9, 6, 4, 'o', GREY); right(heroH - 20, 8, 7, 4, 5, '*', GREY); }
  $$('#skills h2,#own-time h2,#education h2').forEach((h, i) => {
    if (W < 250) return;
    const y = Math.round((h.getBoundingClientRect().top + scrollY + 12) / C);
    right(y, 40, 8, 40, 6 + i * 3, 'o'); right(y + 7, 30, 8, 26, 7 + i * 3, '*');
  });
  const l = wins[wins.length - 1];                     // three tracks run out of the cover letter into the footer
  if (still || l.start < performance.now()) [0, 1, 2].forEach(k => {
    const x = l.l + 24 + k * 9, y = l.b, d = 12 + sway(0, 4);
    if (footY - y > 26) wire(track([[x, y], [x, y + 6 + k * 2], [x + d, y + 6 + k * 2 + d], [x + d, k ? footY - 16 + k * 3 : footY + 2]]), k / 3, { end: k ? (k % 2 ? 'o' : '*') : '' });
  });
  if (W > 250) { right(footY + 14, 50, 9, 36, 20, 'o', GREY); right(footY + 21, 38, 9, 24, 21, '*', GREY); right(footY + 28, 24, 9, 16, 22, 'o', GREY); }
}

/* ---------- main loop ---------- */
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (!still) time += dt;
  // the canvas is a bit taller than the screen and moves with the page, so scrolling never tears it from the windows
  top0 = clamp(Math.floor(scrollY / C) - 100, 0, Math.max(0, docH - H));
  canvas.style.transform = `translateY(${top0 * C}px)`;
  g.clearRect(0, 0, W, H);
  dither(heroH, 1); dither(footY, -1);
  rail(); loose(); wins.forEach(wireWindow); drawBits(dt);
  if (top0 < heroH) drawName(dt);
}

/* ---------- start ---------- */
$$('.meter').forEach(m => { m.innerHTML = Array.from({ length: 25 }, (_, i) => `<i style="--i:${i}"${i < 17 ? ' class="on"' : ''}></i>`).join(''); });
layout(); requestAnimationFrame(frame);
addEventListener('resize', layout); addEventListener('load', layout); document.fonts?.ready.then(layout);
new ResizeObserver(measure).observe(document.body);
function point(e) { mouse.x = e.clientX / C; mouse.y = (e.clientY + scrollY) / C; }
addEventListener('pointermove', point);
addEventListener('pointerdown', e => {
  point(e);
  // A tap can begin and end between animation frames.
  if (still || e.pointerType !== 'touch' || mouse.y > railStart) return;
  for (const b of blocks) {
    const dx = b.x + B / 2 - mouse.x, dy = b.y + B / 2 - mouse.y;
    const d = Math.max(.1, Math.hypot(dx, dy)), kick = 5 * Math.max(0, 1 - d / (10 * B));
    b.vx += dx / d * kick; b.vy += dy / d * kick;
  }
});
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => { if (e.pointerType !== 'mouse') mouse.x = -999; });

const motion = $('#motion');
function setMotion(paused) {
  still = paused;
  root.classList.toggle('still', still);
  motion.classList.toggle('play', still);
  motion.title = still ? 'Play animations' : 'Pause animations';
  motion.setAttribute('aria-label', motion.title);
  if (still) {
    bits = [];
    wins.forEach(w => { w.start = 0; w.el.classList.remove('waiting', 'opening'); });
  }
}
setMotion(still);
motion.hidden = false;
motion.onclick = () => {
  setMotion(!still);
  try { localStorage.setItem(pauseKey, String(still)); } catch { /* Keep the choice for this page. */ }
};

// the wire reaches a window first, then the window opens
if (!still) {
  const seen = new IntersectionObserver(list => list.filter(e => e.isIntersecting).forEach((e, i) => {
    seen.unobserve(e.target);
    if (still) return;
    const w = wins.find(o => o.el === e.target), wait = (w.sec === hero && scrollY < 200 ? 900 : 0) + i * 170;
    w.start = performance.now() + wait; setTimeout(() => { if (!still) pop(w); }, wait + 380);
  }), { rootMargin: '0px 0px -12% 0px' });
  wins.forEach(w => { w.el.classList.add('waiting'); seen.observe(w.el); });
}
// taskbar: mark the section on screen
const links = $$('.links a'), parts = $$('.hero,.desk,footer').reverse();
function spy() {
  const end = scrollY + innerHeight > document.body.offsetHeight - 8;
  const now = end ? foot : parts.find(p => p.getBoundingClientRect().top < innerHeight * .45) || hero;
  for (const a of links) { const on = a.hash === '#' + now.id; a.classList.toggle('here', on); on ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); }
  const a = $('.links .here'), box = a.parentNode; box.scrollLeft = a.offsetLeft - (box.clientWidth - a.offsetWidth) / 2;
}
addEventListener('scroll', spy, { passive: true }); spy();

/* Graph: an Obsidian-style "second brain" view of a vault (a folder of .md files).
   - Notes are nodes, [[wikilinks]] / markdown links / #tags are edges. Colour by folder or community, size by number of links, glow.
   - Own force simulation (Barnes-Hut) on one canvas, so a few thousand notes stay smooth. No dependency.
   - Zoom, pan, drag nodes, hover lights the neighbours, click opens a side panel, search focuses a note, filters for tags / folders / orphans.
   - Without a vault the built-in demo vault is shown. The vault path is stored by the server (lib/graph.js, /api/graph/*). */
'use strict';
(function () {
Object.assign(ICONS, {
  graph: '<circle cx="6" cy="7" r="2.2"/><circle cx="18" cy="6" r="2.2"/><circle cx="12" cy="18" r="2.2"/><circle cx="19" cy="15" r="1.6"/><path d="M7.9 8l3 7.8M16.1 7.1l-3 8.7M8.2 6.8l7.6-.6M17.6 8l1 5.4"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
});
const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const PALETTE = ['#3de8c4', '#6f9bff', '#c07bff', '#ff72b4', '#ffb14a', '#8ae66a', '#43d3ff', '#ff6a6a', '#f2e04a', '#a08cff', '#58f0a0', '#ff9860'];
const GREY = '#8d93a8', TAGC = '#d8dbe8';
const SET = Object.assign({ color: 'folder', style: 'galaxy', size: 1, repel: 1, dist: 1, orphans: true, tagNodes: false, labels: true, panel: true }, LS.get('bfGraphSet', {}));
const G = {
  demo: true, vault: '', nodes: [], links: [], all: null, byId: new Map(), vis: [], visLinks: [], out: [], inn: [], tagList: [], folders: [], comms: 0,
  view: { x: 0, y: 0, k: 1 }, alpha: 0, sel: -1, hover: -1, drag: null, pan: null, dirty: true, raf: 0, cam: null, fTags: new Set(), fFolders: new Set(), ready: false, entered: false, token: 0, w: 1, h: 1, dpr: 1,
};
const persist = () => LS.set('bfGraphSet', SET);

/* ── the view ── */
$('#nav [data-view="code"], #nav [data-view="chat"]').after(h('button', { 'data-view': 'graph', onclick: () => go('graph') }, h('i', { 'data-icon': 'graph' }), h('span', {}, 'Graph')));
const bn = $('#bottomnav [data-view="code"], #bottomnav [data-view="chat"]'); if (bn) bn.after(h('button', { 'data-view': 'graph', onclick: () => go('graph') }, h('i', { 'data-icon': 'graph' }), h('span', {}, 'Graph')));
const view = h('section', { class: 'view', id: 'view-graph' });
view.innerHTML = `
  <header class="topbar">
    <div class="title"><h2>Graph</h2><button type="button" class="gv-vault" id="gvVault" title="Choose your Obsidian vault"><i>${svg('folder')}</i><span>Demo vault</span></button></div>
    <div class="actions">
      <div class="gv-search"><i>${svg('search')}</i><input id="gvSearch" type="search" placeholder="Find a note…" autocomplete="off" spellcheck="false"><div class="gv-hits" id="gvHits" hidden></div></div>
      <div class="seg" id="gvStyle" role="group" aria-label="Look"><button data-v="galaxy" title="Glowing galaxy">Galaxy</button><button data-v="clean" title="Flat dots">Clean</button></div>
      <button class="btn ghost sm" id="gvFit" type="button" title="Fit all notes in view"><i>${svg('fit')}</i></button>
      <button class="btn ghost sm" id="gvReload" type="button" title="Read the vault again"><i>${svg('restart')}</i></button>
      <button class="btn ghost sm" id="gvFilt" type="button" title="Filters and settings"><i>${svg('sliders')}</i><span>Filters</span></button>
    </div>
  </header>
  <div class="gv-body">
    <div class="gv-stage" id="gvStage"><canvas id="gvCanvas"></canvas>
      <div class="gv-tip" id="gvTip" hidden></div>
      <div class="gv-stat" id="gvStat"></div>
      <div class="gv-load" id="gvLoad" hidden>Reading the vault…</div>
    </div>
    <aside class="gv-filters" id="gvFilters" hidden></aside>
    <aside class="gv-panel" id="gvPanel" hidden></aside>
  </div>`;
$('#view-terminals').parentNode.append(view);
paintIcons(document);
const V = id => $('#' + id, view);
const cv = V('gvCanvas'), ctx = cv.getContext('2d');

/* ── data ── */
function prng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function demoData() {
  const rnd = prng(7);
  const topics = {
    Projects: ['Kite', 'Voice changer', 'Point track', 'Dreame drive', 'Music player', 'Website', 'Installer', 'Sub-agents', 'Helper', 'Phone remote', 'Calls', 'Lyrics', 'Desktop shell', 'Code view', 'Graph view', 'Boot splash', 'Studio look', 'Wallpaper'],
    Ideas: ['Second brain', 'Agent swarm', 'Daily digest', 'Voice notes', 'Smart inbox', 'Auto changelog', 'Local first', 'Plugin store', 'Offline mode', 'Memory palace', 'Quick capture', 'Idea garden', 'Weekly review', 'Focus mode'],
    Learning: ['Rust basics', 'Ownership', 'Lifetimes', 'Async Rust', 'WebGL', 'Shaders', 'Canvas 2D', 'Force layouts', 'Barnes-Hut', 'Graph theory', 'Linear algebra', 'Networking', 'TCP vs UDP', 'DNS', 'Linux admin', 'Docker', 'Git internals', 'SQL', 'Regex'],
    People: ['Anna', 'Ben', 'Carla', 'Dario', 'Elif', 'Fabian', 'Gina', 'Hugo', 'Ines', 'Jonas', 'Kim', 'Luca'],
    Health: ['Gym log', 'Running', 'Sleep', 'Nutrition', 'Stretching', 'Meal prep', 'Cold showers', 'Steps', 'Hydration'],
    Reading: ['Deep Work', 'Atomic Habits', 'Zettelkasten', 'Show Your Work', 'The Pragmatic Programmer', 'Gödel Escher Bach', 'Dune', 'Neuromancer', 'Clean Code', 'Thinking Fast and Slow', 'Antifragile'],
    Daily: Array.from({ length: 26 }, (_, i) => '2026-11-' + String(i + 1).padStart(2, '0')),
    Areas: ['Work', 'School', 'Private', 'Finance', 'Travel', 'Home', 'Hobbies'],
  };
  const nodes = [], tags = ['project', 'idea', 'todo', 'learning', 'review', 'person', 'daily', 'health', 'book'];
  const tagOf = { Projects: 0, Ideas: 1, Learning: 3, People: 5, Daily: 6, Health: 7, Reading: 8, Areas: 4 };
  const byTopic = {};
  for (const [f, names] of Object.entries(topics)) { byTopic[f] = []; for (const n of names) { byTopic[f].push(nodes.length); nodes.push({ t: n, p: f + '/' + n + '.md', f, d: f, s: 400 + Math.floor(rnd() * 2400), m: Date.now() - Math.floor(rnd() * 9e9), g: rnd() < .8 ? [tagOf[f]] : [tagOf[f], Math.floor(rnd() * 3)] }); } }
  const L = new Set(), add = (a, b) => { if (a !== b) L.add(a + ',' + b); };
  const hubs = { Projects: 0, Ideas: byTopic.Ideas[0], Learning: byTopic.Learning[0], Areas: byTopic.Areas[0], Reading: byTopic.Reading[2] };
  for (const [f, ids] of Object.entries(byTopic)) {
    ids.forEach((id, i) => {
      if (f === 'Daily') { if (i) add(id, ids[i - 1]); if (rnd() < .35) add(id, pick(byTopic.Projects)); if (rnd() < .2) add(id, pick(byTopic.Health)); if (rnd() < .2) add(id, pick(byTopic.People)); return; }
      if (hubs[f] != null && id !== hubs[f]) add(id, hubs[f]);
      const n = 1 + Math.floor(rnd() * 3); for (let j = 0; j < n; j++) add(id, ids[Math.floor(rnd() * ids.length)]);
      if (rnd() < .4) add(id, pick(Object.values(byTopic)[Math.floor(rnd() * 8)]));
    });
  }
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }
  add(byTopic.Areas[0], byTopic.Projects[0]); add(byTopic.Learning[0], byTopic.Projects[1]); add(byTopic.Ideas[0], byTopic.Reading[2]); add(byTopic.Areas[1], byTopic.Learning[3]);
  byTopic.People.forEach(id => { if (rnd() < .7) add(pick(byTopic.Projects), id); });
  nodes.push({ t: 'Lonely thought', p: 'Inbox/Lonely thought.md', f: 'Inbox', d: 'Inbox', s: 90, m: Date.now(), g: [1] }, { t: 'Untitled', p: 'Inbox/Untitled.md', f: 'Inbox', d: 'Inbox', s: 0, m: Date.now(), g: [] });
  const links = [...L].map(s => s.split(',').map(Number));
  return { vault: '', nodes, links, tags, capped: false, demo: true };
}
function demoText(n, o, i) {
  return '---\ntags: [' + n.g.map(x => G.tagNames[x]).join(', ') + ']\n---\n# ' + n.t + '\n\nThis is a demo note. Point the graph at your Obsidian vault (Choose vault, top left) to see your own notes.\n\n' +
    (o.length ? 'Related: ' + o.slice(0, 6).map(k => '[[' + G.all.nodes[k].t + ']]').join(', ') + '\n\n' : '') + '- a short list item\n- another one\n\nMore text about ' + n.t + ' lives here.';
}

/* ── build the working graph from the raw data (filters, tag nodes, communities) ── */
function load(raw) {
  G.all = raw; G.demo = !!raw.demo; G.tagNames = raw.tags || [];
  const N = raw.nodes.length;
  const out = Array.from({ length: N }, () => []), inn = Array.from({ length: N }, () => []);
  for (const [a, b] of raw.links) { out[a].push(b); inn[b].push(a); }
  G.out = out; G.inn = inn;
  // communities: label propagation on the undirected graph (fast, good enough for colouring clusters)
  const adj = Array.from({ length: N }, () => []); for (const [a, b] of raw.links) { adj[a].push(b); adj[b].push(a); }
  const lab = Int32Array.from({ length: N }, (_, i) => i), r = prng(11), order = Array.from({ length: N }, (_, i) => i);
  for (let it = 0; it < 12; it++) {
    for (let i = N - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    let ch = 0;
    for (const i of order) {
      if (!adj[i].length) continue;
      const cnt = new Map(); let best = lab[i], bc = 0;
      for (const k of adj[i]) { const c = (cnt.get(lab[k]) || 0) + 1; cnt.set(lab[k], c); if (c > bc || (c === bc && r() < .5)) { bc = c; best = lab[k]; } }
      if (best !== lab[i]) { lab[i] = best; ch++; }
    }
    if (!ch) break;
  }
  const csize = new Map(); for (let i = 0; i < N; i++) if (adj[i].length) csize.set(lab[i], (csize.get(lab[i]) || 0) + 1);
  const crank = new Map([...csize].sort((a, b) => b[1] - a[1]).map(([c], i) => [c, i]));
  G.comms = csize.size;
  const fcount = new Map(); raw.nodes.forEach(n => fcount.set(n.f, (fcount.get(n.f) || 0) + 1));
  G.folders = [...fcount].sort((a, b) => b[1] - a[1]).map(([name, count], i) => ({ name, count, color: PALETTE[i % PALETTE.length] }));
  const fcol = new Map(G.folders.map(f => [f.name, f.color]));
  const tcount = new Map(); raw.nodes.forEach(n => n.g.forEach(t => tcount.set(t, (tcount.get(t) || 0) + 1)));
  G.tagList = [...tcount].sort((a, b) => b[1] - a[1]).map(([id, count]) => ({ id, name: raw.tags[id], count }));
  const prev = G.nodes.length && !G.demo ? null : null; void prev;
  G.base = raw.nodes.map((n, i) => ({ id: i, kind: 'note', t: n.t, p: n.p, f: n.f, d: n.d, g: n.g, s: n.s, m: n.m, comm: adj[i].length ? crank.get(lab[i]) : -1, fcol: fcol.get(n.f) || GREY, x: 0, y: 0, vx: 0, vy: 0, deg: 0 }));
  G.fTags = new Set(); G.fFolders = new Set(); G.sel = -1; G.hover = -1;
  layoutInit(); rebuild(true); renderFilters(); closePanel();
}
function layoutInit() { // communities start in a ring, members around their centre, so a first layout is already close to the end result
  const rr = prng(3), n = G.base.length, spread = 60 + Math.sqrt(n) * 14;
  G.base.forEach(b => {
    const c = b.comm < 0 ? G.comms + 1 : b.comm, a = c * 2.399963, rad = spread * Math.sqrt((c + .5) / (G.comms + 2));
    b.x = Math.cos(a) * rad + (rr() - .5) * 90; b.y = Math.sin(a) * rad + (rr() - .5) * 90; b.vx = b.vy = 0;
  });
}
function rebuild(fit) {
  const raw = G.all, keep = new Array(raw.nodes.length).fill(true);
  const ft = G.fTags, ff = G.fFolders;
  if (ft.size) raw.nodes.forEach((n, i) => { if (!n.g.some(t => ft.has(t))) keep[i] = false; });
  if (ff.size) raw.nodes.forEach((n, i) => { if (ff.has(n.f)) keep[i] = false; });
  const deg = new Int32Array(raw.nodes.length);
  for (const [a, b] of raw.links) if (keep[a] && keep[b]) { deg[a]++; deg[b]++; }
  if (!SET.orphans) raw.nodes.forEach((n, i) => { if (!deg[i]) keep[i] = false; });
  const vis = [], map = new Map();
  G.base.forEach((b, i) => { if (keep[i]) { b.deg = deg[i]; b.out = []; b.inn = []; map.set(i, vis.length); vis.push(b); } });
  const links = [], seen = new Set();
  for (const [a, b] of raw.links) {
    if (!keep[a] || !keep[b]) continue;
    const u = Math.min(a, b), v = Math.max(a, b), kk = u * 1e7 + v;
    if (seen.has(kk)) continue; seen.add(kk); links.push({ s: map.get(a), t: map.get(b), a, b });
  }
  G.tagNodesList = [];
  if (SET.tagNodes) {
    const tn = new Map();
    for (const b of vis.slice()) for (const t of b.g) {
      if (ft.size && !ft.has(t)) continue;
      let k = tn.get(t);
      if (k == null) { k = vis.length; tn.set(t, k); const o = { id: -1 - t, kind: 'tag', t: '#' + raw.tags[t], p: '', f: '', d: '', g: [], comm: -2, fcol: TAGC, x: b.x + 8, y: b.y + 8, vx: 0, vy: 0, deg: 0 }; vis.push(o); }
      vis[k].deg++; b.deg++;
      links.push({ s: map.get(b.id), t: k, a: b.id, b: -1 - t, tag: true });
    }
  }
  vis.forEach(v => { v.r = 0; });
  G.vis = vis; G.visLinks = links; G.map = map;
  links.forEach(l => { const s = vis[l.s], t = vis[l.t]; l.str = 1 / Math.min(s.deg || 1, t.deg || 1); });
  G.nbr = vis.map(() => []); links.forEach(l => { G.nbr[l.s].push(l.t); G.nbr[l.t].push(l.s); });
  sizes(); recolor(); stats();
  const sel = G.sel >= 0 && G.base[G.sel] ? G.base[G.sel] : null; G.selIdx = sel ? vis.indexOf(sel) : -1; if (G.selIdx < 0) { G.sel = -1; }
  G.hover = -1;
  warm(fit ? 1 : .35, fit);
}
function sizes() { const k = SET.size; G.vis.forEach(n => { n.r = (n.kind === 'tag' ? 2.6 : 2.4 + Math.sqrt(n.deg) * 1.55) * k; }); }
function recolor() {
  const byComm = SET.color === 'community';
  G.vis.forEach(n => {
    if (n.kind === 'tag') n.col = TAGC;
    else if (byComm) n.col = n.comm < 0 ? GREY : n.comm < PALETTE.length ? PALETTE[n.comm] : hueShift(PALETTE[n.comm % PALETTE.length], n.comm);
    else n.col = n.fcol;
  });
  G.dirty = true;
}
function hueShift(hex, i) { const c = hexRgb(hex); const f = 0.75 - ((i / PALETTE.length) | 0) * 0.08; return rgbHex(c[0] * f, c[1] * f, c[2] * f); }
const hexRgb = hx => [parseInt(hx.slice(1, 3), 16), parseInt(hx.slice(3, 5), 16), parseInt(hx.slice(5, 7), 16)];
const rgbHex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
function stats() {
  const notes = G.vis.filter(n => n.kind === 'note').length;
  V('gvStat').textContent = notes + ' notes · ' + G.visLinks.length + ' links' + (G.comms ? ' · ' + G.comms + ' clusters' : '') + (G.all && G.all.capped ? ' · first 20000 notes' : '');
}

/* ── force simulation: Barnes-Hut repulsion, springs on links, a pull to the centre ── */
const QT = { cap: 0, x: null, y: null, m: null, cx: null, cy: null, half: null, kid: null, body: null, n: 0 };
function qalloc(c) { if (QT.cap >= c) return; QT.cap = c; QT.m = new Float32Array(c); QT.cx = new Float32Array(c); QT.cy = new Float32Array(c); QT.x = new Float32Array(c); QT.y = new Float32Array(c); QT.half = new Float32Array(c); QT.kid = new Int32Array(c * 4); QT.body = new Int32Array(c); }
function qbuild(nodes) {
  const n = nodes.length; qalloc(n * 4 + 16);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of nodes) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
  const half = Math.max(x1 - x0, y1 - y0, 1) / 2 + 1;
  let cnt = 0;
  const mk = (x, y, hf) => { const i = cnt++; QT.m[i] = 0; QT.cx[i] = 0; QT.cy[i] = 0; QT.x[i] = x; QT.y[i] = y; QT.half[i] = hf; QT.body[i] = -1; const o = i * 4; QT.kid[o] = QT.kid[o + 1] = QT.kid[o + 2] = QT.kid[o + 3] = -1; return i; };
  mk((x0 + x1) / 2, (y0 + y1) / 2, half);
  for (let i = 0; i < n; i++) {
    const p = nodes[i]; let c = 0, depth = 0;
    for (;;) {
      QT.cx[c] += p.x; QT.cy[c] += p.y; QT.m[c]++;
      const o = c * 4, leaf = QT.kid[o] < 0 && QT.kid[o + 1] < 0 && QT.kid[o + 2] < 0 && QT.kid[o + 3] < 0;
      if (leaf && QT.body[c] < 0 && QT.m[c] === 1) { QT.body[c] = i; break; }
      if (leaf && QT.body[c] >= 0) { // push the resident body down one level first
        const b = QT.body[c]; QT.body[c] = -1;
        if (depth > 30 || (nodes[b].x === p.x && nodes[b].y === p.y)) { QT.body[c] = b; QT.m[c]--; QT.cx[c] -= p.x; QT.cy[c] -= p.y; QT.m[c] = QT.m[c]; p.x += (Math.random() - .5) * .01; p.y += (Math.random() - .5) * .01; QT.m[c]++; QT.cx[c] += p.x; QT.cy[c] += p.y; break; }
        const q = (nodes[b].x > QT.x[c] ? 1 : 0) + (nodes[b].y > QT.y[c] ? 2 : 0), hf = QT.half[c] / 2;
        const k = mk(QT.x[c] + (q & 1 ? hf : -hf), QT.y[c] + (q & 2 ? hf : -hf), hf);
        QT.kid[o + q] = k; QT.body[k] = b; QT.m[k] = 1; QT.cx[k] = nodes[b].x; QT.cy[k] = nodes[b].y;
      }
      const q = (p.x > QT.x[c] ? 1 : 0) + (p.y > QT.y[c] ? 2 : 0), hf = QT.half[c] / 2;
      let k = QT.kid[o + q];
      if (k < 0) { k = mk(QT.x[c] + (q & 1 ? hf : -hf), QT.y[c] + (q & 2 ? hf : -hf), hf); QT.kid[o + q] = k; }
      c = k; depth++;
    }
  }
  QT.n = cnt;
}
const STACK = new Int32Array(512);
function tick() {
  const nodes = G.vis, n = nodes.length; if (!n) return;
  const a = G.alpha, charge = 34 * SET.repel, dist = 34 * SET.dist, th2 = 0.81;
  qbuild(nodes);
  for (let i = 0; i < n; i++) {
    const p = nodes[i]; let sp = 0; STACK[sp++] = 0; let fx = 0, fy = 0;
    while (sp) {
      const c = STACK[--sp], m = QT.m[c]; if (!m) continue;
      const dx = QT.cx[c] / m - p.x, dy = QT.cy[c] / m - p.y; let d2 = dx * dx + dy * dy;
      const o = c * 4, leaf = QT.kid[o] < 0 && QT.kid[o + 1] < 0 && QT.kid[o + 2] < 0 && QT.kid[o + 3] < 0;
      if (leaf) { if (QT.body[c] === i) continue; if (d2 < 1) d2 = 1; const f = charge * m / d2; fx -= dx * f; fy -= dy * f; continue; }
      const w = QT.half[c] * 2;
      if (w * w < th2 * d2) { if (d2 < 1) d2 = 1; const f = charge * m / d2; fx -= dx * f; fy -= dy * f; continue; }
      for (let q = 0; q < 4; q++) { const k = QT.kid[o + q]; if (k >= 0 && sp < 508) STACK[sp++] = k; }
    }
    p.vx += fx * a; p.vy += fy * a;
  }
  for (const l of G.visLinks) {
    const s = nodes[l.s], t = nodes[l.t]; let dx = t.x + t.vx - s.x - s.vx, dy = t.y + t.vy - s.y - s.vy; const d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
    const f = (d - dist * (l.tag ? .6 : 1)) / d * a * (.12 + .88 * l.str) * 1.2; dx *= f; dy *= f;
    const bs = t.deg / ((s.deg + t.deg) || 1); t.vx -= dx * (1 - bs); t.vy -= dy * (1 - bs); s.vx += dx * bs; s.vy += dy * bs;
  }
  const g = .05 * a;
  for (const p of nodes) {
    p.vx -= p.x * g; p.vy -= p.y * g;
    if (G.drag && G.drag.node === p) { p.x = G.drag.wx; p.y = G.drag.wy; p.vx = p.vy = 0; continue; }
    p.vx *= .6; p.vy *= .6; p.x += p.vx; p.y += p.vy;
  }
  G.alpha += (0 - G.alpha) * 0.0228;
}
function warm(a, fit) {
  G.alpha = Math.max(G.alpha, a);
  if (fit) { // settle most of the layout at once, within a time budget, then keep animating the rest
    const t0 = performance.now(); let i = 0;
    while (i < 220 && performance.now() - t0 < 450) { tick(); i++; }
    fitView(false);
  }
  kick();
}

/* ── drawing ── */
const sprites = new Map();
function sprite(col) {
  let s = sprites.get(col); if (s) return s;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), [r, gg, b] = hexRgb(col);
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(.12, `rgba(${Math.min(255, r + 70)},${Math.min(255, gg + 70)},${Math.min(255, b + 70)},.9)`);
  gr.addColorStop(.3, `rgba(${r},${gg},${b},.55)`); gr.addColorStop(.6, `rgba(${r},${gg},${b},.14)`); gr.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); sprites.set(col, c); return c;
}
let stars = null;
function makeStars() { const r = prng(5); stars = Array.from({ length: 170 }, () => ({ x: r(), y: r(), z: .3 + r() * .7, a: .1 + r() * .5 })); }
function hl() { // what to light: the hovered note (else the selected one) and its neighbours
  const i = G.hover >= 0 ? G.hover : G.selIdx; if (i == null || i < 0) return null;
  const set = new Set([i]); for (const k of G.nbr[i]) set.add(k); return { i, set };
}
function draw() {
  const { w, h: hh, dpr } = G, v = G.view, nodes = G.vis;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const galaxy = SET.style === 'galaxy';
  if (galaxy) { const bg = ctx.createRadialGradient(w * .5, hh * .5, 0, w * .5, hh * .5, Math.max(w, hh) * .75); bg.addColorStop(0, '#0b0d1c'); bg.addColorStop(1, '#04050a'); ctx.fillStyle = bg; }
  else ctx.fillStyle = '#0e0f13';
  ctx.fillRect(0, 0, w, hh);
  if (galaxy) { if (!stars) makeStars(); ctx.fillStyle = '#fff'; for (const s of stars) { ctx.globalAlpha = s.a * .7; const x = ((s.x * w + v.x * .05 * s.z) % w + w) % w, y = ((s.y * hh + v.y * .05 * s.z) % hh + hh) % hh; ctx.fillRect(x, y, s.z * 1.3, s.z * 1.3); } ctx.globalAlpha = 1; }
  if (!nodes.length) return;
  const H = hl(), k = v.k, dim = H ? .1 : 1;
  const px = n => n.x * k + v.x, py = n => n.y * k + v.y;
  // edges, one path per colour
  const E = G.visLinks.length, base = Math.max(.1, Math.min(.5, .55 - E / 14000)) * (galaxy ? 1 : .8);
  ctx.lineWidth = Math.max(.5, Math.min(1.4, .55 * Math.sqrt(k) + .3));
  ctx.lineCap = 'round';
  const buckets = new Map(), hi = [];
  for (const l of G.visLinks) {
    const s = nodes[l.s], t = nodes[l.t];
    const x0 = px(s), y0 = py(s), x1 = px(t), y1 = py(t);
    if ((x0 < -50 && x1 < -50) || (x0 > w + 50 && x1 > w + 50) || (y0 < -50 && y1 < -50) || (y0 > hh + 50 && y1 > hh + 50)) continue;
    if (H && (l.s === H.i || l.t === H.i)) { hi.push(x0, y0, x1, y1); continue; }
    let b = buckets.get(s.col); if (!b) { b = []; buckets.set(s.col, b); } b.push(x0, y0, x1, y1);
  }
  if (galaxy) ctx.globalCompositeOperation = 'lighter';
  for (const [col, b] of buckets) {
    const [r, g, bl] = hexRgb(col); ctx.strokeStyle = `rgba(${r},${g},${bl},${(base * dim * (galaxy ? .8 : 1)).toFixed(3)})`;
    ctx.beginPath(); for (let i = 0; i < b.length; i += 4) { ctx.moveTo(b[i], b[i + 1]); ctx.lineTo(b[i + 2], b[i + 3]); } ctx.stroke();
  }
  if (hi.length) { ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth += .6; ctx.beginPath(); for (let i = 0; i < hi.length; i += 4) { ctx.moveTo(hi[i], hi[i + 1]); ctx.lineTo(hi[i + 2], hi[i + 3]); } ctx.stroke(); }
  // nodes
  const gs = galaxy ? 3.4 : 1;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i], x = px(n), y = py(n), r = n.r * k;
    if (x < -r * gs - 4 || x > w + r * gs + 4 || y < -r * gs - 4 || y > hh + r * gs + 4) continue;
    const lit = !H || H.set.has(i), a = lit ? 1 : .13;
    ctx.globalAlpha = a;
    if (galaxy) { const s = Math.max(r * gs, 3); ctx.drawImage(sprite(n.col), x - s, y - s, s * 2, s * 2); }
    else { ctx.fillStyle = n.col; ctx.beginPath(); ctx.arc(x, y, Math.max(r, 1.2), 0, 6.2832); ctx.fill(); }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  if (H) { const n = nodes[H.i]; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(px(n), py(n), Math.max(n.r * k, 2) + 3, 0, 6.2832); ctx.stroke(); }
  // labels: big notes when zoomed in, plus the lit ones
  if (SET.labels) {
    ctx.font = '500 11.5px Inter,"Segoe UI",system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(4,5,10,.85)'; ctx.lineJoin = 'round';
    const thr = Math.max(0, 11 - k * 4);
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i], lit = H && H.set.has(i), r = n.r * k;
      if (H ? !lit : r < thr) continue;
      const x = px(n), y = py(n); if (x < -60 || x > w + 60 || y < -20 || y > hh + 20) continue;
      ctx.globalAlpha = H ? (i === H.i ? 1 : .8) : Math.min(1, (r - thr) / 4 + .25);
      ctx.fillStyle = '#e8eaf5'; const t = n.t.length > 34 ? n.t.slice(0, 33) + '…' : n.t, yy = y + Math.max(r, 2) + 4;
      ctx.strokeText(t, x, yy); ctx.fillText(t, x, yy);
    }
    ctx.globalAlpha = 1;
  }
}
function frame() {
  G.raf = 0;
  const live = G.alpha > 0.0035 || G.drag;
  if (live) { const t0 = performance.now(); let c = 0; do { tick(); c++; } while (c < 3 && G.vis.length < 400 && performance.now() - t0 < 6); G.dirty = true; }
  if (G.cam) camStep();
  if (G.dirty) { G.dirty = false; draw(); }
  if (live || G.cam || G.dirty) G.raf = requestAnimationFrame(frame);
}
function kick() { G.dirty = true; if (!G.raf && view.classList.contains('active')) G.raf = requestAnimationFrame(frame); }

/* ── camera ── */
function fitView(animate) {
  const nodes = G.vis; if (!nodes.length) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of nodes) { x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x); y0 = Math.min(y0, n.y); y1 = Math.max(y1, n.y); }
  const pad = 70, k = Math.max(.02, Math.min(3, Math.min((G.w - pad * 2) / Math.max(x1 - x0, 60), (G.h - pad * 2) / Math.max(y1 - y0, 60))));
  const t = { k, x: G.w / 2 - (x0 + x1) / 2 * k, y: G.h / 2 - (y0 + y1) / 2 * k };
  if (animate) { G.cam = { from: { ...G.view }, to: t, t: 0 }; kick(); } else { G.view = t; kick(); }
}
function focusNode(i, zoom) {
  const n = G.vis[i]; if (!n) return; const k = Math.max(G.view.k, zoom || 1.6);
  G.cam = { from: { ...G.view }, to: { k, x: G.w / 2 - n.x * k - (G.panelOpen ? 170 : 0), y: G.h / 2 - n.y * k }, t: 0 }; kick();
}
function camStep() {
  const c = G.cam; c.t = Math.min(1, c.t + .06); const e = 1 - Math.pow(1 - c.t, 3);
  G.view = { k: c.from.k + (c.to.k - c.from.k) * e, x: c.from.x + (c.to.x - c.from.x) * e, y: c.from.y + (c.to.y - c.from.y) * e };
  G.dirty = true; if (c.t >= 1) G.cam = null;
}
function resize() {
  const st = V('gvStage'), r = st.getBoundingClientRect(); if (r.width < 10) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (G.w && G.vis.length) { G.view.x += (r.width - G.w) / 2; G.view.y += (r.height - G.h) / 2; }
  G.w = r.width; G.h = r.height; G.dpr = dpr; cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px';
  kick();
}
const toWorld = (sx, sy) => ({ x: (sx - G.view.x) / G.view.k, y: (sy - G.view.y) / G.view.k });
function pick(sx, sy) {
  const w = toWorld(sx, sy), nodes = G.vis; let best = -1, bd = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i], dx = n.x - w.x, dy = n.y - w.y, d = dx * dx + dy * dy, rr = Math.max(n.r + 3 / G.view.k, 5 / G.view.k);
    if (d < rr * rr && d < bd) { bd = d; best = i; }
  }
  return best;
}

/* ── pointer input ── */
const mpos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
cv.addEventListener('pointerdown', e => {
  if (e.button > 1) return; cv.setPointerCapture(e.pointerId); G.cam = null;
  const [x, y] = mpos(e), i = pick(x, y), w = toWorld(x, y);
  if (i >= 0) G.drag = { node: G.vis[i], i, wx: w.x, wy: w.y, sx: x, sy: y, moved: false };
  else G.pan = { x, y, vx: G.view.x, vy: G.view.y, moved: false };
});
cv.addEventListener('pointermove', e => {
  const [x, y] = mpos(e);
  if (G.drag) {
    const d = G.drag; if (Math.abs(x - d.sx) + Math.abs(y - d.sy) > 3) d.moved = true;
    if (d.moved) { const w = toWorld(x, y); d.wx = w.x; d.wy = w.y; G.alpha = Math.max(G.alpha, .3); kick(); }
  } else if (G.pan) {
    const p = G.pan; if (Math.abs(x - p.x) + Math.abs(y - p.y) > 3) p.moved = true;
    G.view.x = p.vx + x - p.x; G.view.y = p.vy + y - p.y; kick();
  } else if (e.pointerType === 'mouse') {
    const i = pick(x, y); if (i !== G.hover) { G.hover = i; cv.style.cursor = i >= 0 ? 'pointer' : ''; kick(); }
    tip(i, x, y);
  }
});
const up = e => {
  const [x, y] = mpos(e);
  if (G.drag) { const d = G.drag; G.drag = null; if (!d.moved) select(d.i); kick(); }
  else if (G.pan) { const p = G.pan; G.pan = null; if (!p.moved && G.selIdx >= 0) { G.sel = -1; G.selIdx = -1; closePanel(); kick(); } }
  void x; void y;
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('pointerleave', () => { if (G.hover >= 0) { G.hover = -1; tip(-1); kick(); } });
cv.addEventListener('wheel', e => {
  e.preventDefault(); G.cam = null; const [x, y] = mpos(e), v = G.view, f = Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0016)), k = Math.max(.03, Math.min(12, v.k * f));
  v.x = x - (x - v.x) * (k / v.k); v.y = y - (y - v.y) * (k / v.k); v.k = k; kick();
}, { passive: false });
cv.addEventListener('dblclick', e => { const [x, y] = mpos(e); if (pick(x, y) < 0) fitView(true); });
function tip(i, x, y) {
  const t = V('gvTip'); if (i < 0 || G.drag) { t.hidden = true; return; }
  const n = G.vis[i]; t.hidden = false; t.innerHTML = '<b>' + esc(n.t) + '</b>' + (n.kind === 'note' ? '<span>' + esc(n.d || '/') + ' · ' + n.deg + ' links</span>' : '<span>' + n.deg + ' notes</span>');
  t.style.left = Math.min(x + 14, G.w - 200) + 'px'; t.style.top = (y + 16) + 'px';
}

/* ── side panel ── */
function select(i, { focus } = {}) {
  const n = G.vis[i]; if (!n) return;
  G.selIdx = i; G.sel = n.kind === 'note' ? n.id : -1; G.hover = -1; V('gvTip').hidden = true;
  openPanel(n); if (focus) focusNode(i); kick();
}
const sel = V('gvPanel');
function closePanel() { G.panelOpen = false; sel.hidden = true; sel.innerHTML = ''; }
async function openPanel(n) {
  G.panelOpen = true; sel.hidden = false;
  const links = (n.kind === 'note' ? G.out[n.id] : []).filter(k => G.map.has(k)), back = (n.kind === 'note' ? G.inn[n.id] : []).filter(k => G.map.has(k));
  const tagNodeNotes = n.kind === 'tag' ? G.visLinks.filter(l => l.b === n.id).map(l => l.a) : [];
  const chip = k => { const t = G.base[k]; return `<button type="button" class="gv-item" data-n="${k}"><i style="background:${t.col || t.fcol}"></i><span>${esc(t.t)}</span><small>${esc(t.d)}</small></button>`; };
  sel.innerHTML = `<div class="gv-ph"><div><h3>${esc(n.t)}</h3><div class="gv-path">${esc(n.p || (n.kind === 'tag' ? 'Tag' : ''))}</div></div><button class="icon-btn" type="button" data-a="close" aria-label="Close">✕</button></div>
    <div class="gv-pb">
      ${n.kind === 'note' && n.g.length ? '<div class="gv-tags">' + n.g.map(t => `<button type="button" data-t="${t}">#${esc(G.tagNames[t])}</button>`).join('') + '</div>' : ''}
      ${n.kind === 'note' ? '<div class="gv-sec"><h4>Preview</h4><div class="gv-prev" id="gvPrev">Loading…</div></div>' : ''}
      <div class="gv-sec"><h4>Links <b>${links.length || tagNodeNotes.length}</b></h4><div class="gv-list">${(n.kind === 'tag' ? tagNodeNotes : links).map(chip).join('') || '<em>none</em>'}</div></div>
      ${n.kind === 'note' ? `<div class="gv-sec"><h4>Backlinks <b>${back.length}</b></h4><div class="gv-list">${back.map(chip).join('') || '<em>none</em>'}</div></div>` : ''}
    </div>
    ${n.kind === 'note' && !G.demo && window.BFCode ? '<div class="gv-pf"><button class="btn ghost sm" type="button" data-a="code">Open in Code</button></div>' : ''}`;
  const tok = ++G.token;
  if (n.kind !== 'note') return;
  let text;
  if (G.demo) text = demoText(G.all.nodes[n.id], G.out[n.id], n.id);
  else { try { const r = await api('/api/graph/note?path=' + encodeURIComponent(n.p)); text = r.text; } catch (e) { text = '(could not read this note: ' + e.message + ')'; } }
  if (tok !== G.token) return;
  const el = $('#gvPrev', sel); if (!el) return;
  text = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
  if (text.length > 1600) text = text.slice(0, 1600) + '…';
  el.innerHTML = esc(text).replace(/\[\[([^\]\n|#]+)(?:#[^\]\n|]*)?(?:\|([^\]\n]*))?\]\]/g, (m, t, al) => '<a data-w="' + t.trim() + '">' + (al || t) + '</a>') || '<em>empty note</em>';
}
sel.addEventListener('click', e => {
  const b = e.target.closest('[data-n],[data-t],[data-a],[data-w]'); if (!b) return;
  if (b.dataset.n != null) { const i = G.map.get(+b.dataset.n); if (i != null) select(i, { focus: true }); }
  else if (b.dataset.w != null) { const k = G.base.find(x => x.t.toLowerCase() === b.dataset.w.toLowerCase()), i = k && G.map.get(k.id); if (i != null) select(i, { focus: true }); else toast('No note called ' + b.dataset.w, ''); }
  else if (b.dataset.t != null) { G.fTags = new Set([+b.dataset.t]); rebuild(false); renderFilters(); V('gvFilters').hidden = false; }
  else if (b.dataset.a === 'close') { G.sel = -1; G.selIdx = -1; closePanel(); kick(); }
  else if (b.dataset.a === 'code') { const n = G.vis[G.selIdx]; if (n && window.BFCode) { const sep = G.vault.includes('\\') ? '\\' : '/'; BFCode.openRoot(G.vault).then(() => BFCode.openFile(G.vault.replace(/[\\/]+$/, '') + sep + n.p.replace(/\//g, sep))); go('code'); } }
});

/* ── filters and settings ── */
function renderFilters() {
  const el = V('gvFilters'), row = (label, input) => `<label class="gv-row"><span>${label}</span>${input}</label>`;
  const tags = G.tagList.slice(0, 40), folders = G.folders.slice(0, 40);
  el.innerHTML = `<div class="gv-fh"><b>Filters</b><button class="icon-btn" type="button" data-a="x" aria-label="Close">✕</button></div>
    <div class="gv-fb">
      <div class="gv-sec"><h4>Colour by</h4><div class="seg" id="gvColor"><button data-v="folder">Folder</button><button data-v="community">Cluster</button></div></div>
      <div class="gv-sec"><h4>Show</h4>
        ${row('Orphans (no links)', `<input type="checkbox" data-k="orphans" ${SET.orphans ? 'checked' : ''}>`)}
        ${row('Tags as nodes', `<input type="checkbox" data-k="tagNodes" ${SET.tagNodes ? 'checked' : ''}>`)}
        ${row('Labels', `<input type="checkbox" data-k="labels" ${SET.labels ? 'checked' : ''}>`)}</div>
      <div class="gv-sec"><h4>Forces</h4>
        ${row('Node size', `<input type="range" min=".4" max="2.4" step=".1" data-r="size" value="${SET.size}">`)}
        ${row('Repel', `<input type="range" min=".3" max="3" step=".1" data-r="repel" value="${SET.repel}">`)}
        ${row('Link distance', `<input type="range" min=".4" max="3" step=".1" data-r="dist" value="${SET.dist}">`)}</div>
      ${tags.length ? `<div class="gv-sec"><h4>Tags ${G.fTags.size ? '<button type="button" class="gv-clear" data-a="ctags">clear</button>' : ''}</h4><div class="gv-tags">${tags.map(t => `<button type="button" data-tf="${t.id}" class="${G.fTags.has(t.id) ? 'on' : ''}">#${esc(t.name)} <small>${t.count}</small></button>`).join('')}</div></div>` : ''}
      <div class="gv-sec"><h4>Folders ${G.fFolders.size ? '<button type="button" class="gv-clear" data-a="cfold">show all</button>' : ''}</h4><div class="gv-flist">${folders.map(f => `<label class="gv-fo"><input type="checkbox" data-f="${esc(f.name)}" ${G.fFolders.has(f.name) ? '' : 'checked'}><i style="background:${f.color}"></i><span>${esc(f.name || '(root)')}</span><small>${f.count}</small></label>`).join('')}</div></div>
    </div>`;
  $$('#gvColor button', el).forEach(b => b.classList.toggle('active', b.dataset.v === SET.color));
}
V('gvFilters').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.a === 'x') V('gvFilters').hidden = true;
  else if (b.dataset.v) { SET.color = b.dataset.v; persist(); recolor(); renderFilters(); kick(); }
  else if (b.dataset.tf != null) { const t = +b.dataset.tf; G.fTags.has(t) ? G.fTags.delete(t) : G.fTags.add(t); rebuild(false); renderFilters(); }
  else if (b.dataset.a === 'ctags') { G.fTags.clear(); rebuild(false); renderFilters(); }
  else if (b.dataset.a === 'cfold') { G.fFolders.clear(); rebuild(false); renderFilters(); }
});
V('gvFilters').addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.k) { SET[t.dataset.k] = t.checked; persist(); rebuild(false); }
  else if (t.dataset.r) { SET[t.dataset.r] = +t.value; persist(); if (t.dataset.r === 'size') { sizes(); kick(); } else warm(.5); }
  else if (t.dataset.f != null) { t.checked ? G.fFolders.delete(t.dataset.f) : G.fFolders.add(t.dataset.f); rebuild(false); const c = $('.gv-clear[data-a="cfold"]', V('gvFilters')); if (!c) renderFilters(); }
});
V('gvFilt').onclick = () => { const f = V('gvFilters'); f.hidden = !f.hidden; setTimeout(resize, 0); };
V('gvFit').onclick = () => fitView(true);
V('gvReload').onclick = () => loadVault(true);
function setStyle() { $$('#gvStyle button', view).forEach(b => b.classList.toggle('active', b.dataset.v === SET.style)); view.classList.toggle('gv-clean', SET.style === 'clean'); }
V('gvStyle').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; SET.style = b.dataset.v; persist(); setStyle(); kick(); });

/* ── search ── */
const si = V('gvSearch'), hits = V('gvHits');
let hitList = [], hitIdx = 0;
function search() {
  const q = si.value.trim().toLowerCase(); if (!q) { hits.hidden = true; return; }
  const sc = [];
  G.vis.forEach((n, i) => { if (n.kind !== 'note') return; const t = n.t.toLowerCase(), p = n.p.toLowerCase(); let s = t === q ? 0 : t.startsWith(q) ? 1 : t.includes(q) ? 2 : p.includes(q) ? 3 : -1; if (s >= 0) sc.push([s * 1e4 - n.deg, i]); });
  sc.sort((a, b) => a[0] - b[0]); hitList = sc.slice(0, 8).map(x => x[1]); hitIdx = 0;
  hits.hidden = false;
  hits.innerHTML = hitList.map((i, j) => { const n = G.vis[i]; return `<button type="button" data-i="${i}" class="${j === 0 ? 'on' : ''}"><i style="background:${n.col}"></i><span>${esc(n.t)}</span><small>${esc(n.d)}</small></button>`; }).join('') || '<em>No note found</em>';
}
function goHit(i) { hits.hidden = true; si.blur(); select(i, { focus: true }); }
si.addEventListener('input', search);
si.addEventListener('keydown', e => {
  if (e.key === 'Escape') { si.value = ''; hits.hidden = true; si.blur(); }
  else if (e.key === 'Enter' && hitList.length) goHit(hitList[hitIdx]);
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); hitIdx = (hitIdx + (e.key === 'ArrowDown' ? 1 : hitList.length - 1)) % Math.max(1, hitList.length); $$('button', hits).forEach((b, j) => b.classList.toggle('on', j === hitIdx)); }
});
hits.addEventListener('mousedown', e => { const b = e.target.closest('button'); if (b) { e.preventDefault(); goHit(+b.dataset.i); } });
si.addEventListener('blur', () => setTimeout(() => { hits.hidden = true; }, 120));

/* ── vault ── */
async function loadVault(force) {
  const my = ++G.token; V('gvLoad').hidden = false;
  try {
    const cfg = await api('/api/graph/config');
    G.vault = cfg.exists ? cfg.vault : '';
    setVaultLabel();
    if (G.vault) {
      const raw = await api('/api/graph');
      if (my !== G.token && !force) return;
      if (!raw.nodes.length) { toast('No .md notes found in that folder - showing the demo', 'bad'); G.vault = ''; load(demoData()); setVaultLabel(); }
      else load(raw);
    } else load(demoData());
  } catch (e) { toast('Graph: ' + e.message, 'bad'); load(demoData()); }
  V('gvLoad').hidden = true; G.ready = true;
}
function setVaultLabel() { const s = $('span', V('gvVault')); s.textContent = G.vault ? G.vault.replace(/[\\/]+$/, '').split(/[\\/]/).pop() : 'Demo vault'; V('gvVault').title = G.vault || 'Demo vault: click to choose your Obsidian vault'; }
V('gvVault').onclick = async () => {
  let d;
  if (window.BFCode && BFCode.pickFolder) d = await BFCode.pickFolder(G.vault || undefined, 'Choose your Obsidian vault');
  else d = prompt('Path of your Obsidian vault', G.vault || '');
  if (d == null || d === '') return;
  try { await api('/api/graph/config', { method: 'PUT', body: { vault: d } }); } catch (e) { toast(e.message, 'bad'); return; }
  loadVault(true);
};

/* ── lifecycle ── */
const ro = new ResizeObserver(() => resize()); ro.observe(V('gvStage'));
function enter() {
  setStyle();
  if (!G.entered) { G.entered = true; requestAnimationFrame(() => { resize(); loadVault(); }); }
  else requestAnimationFrame(() => { resize(); kick(); });
}
const _go = go;
go = function (v) { const r = _go.apply(this, arguments); if (v === 'graph') enter(); return r; };
document.addEventListener('keydown', e => { if (S.view === 'graph' && (e.key === '/' || (e.ctrlKey && e.key.toLowerCase() === 'f')) && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); si.focus(); } });
const prevExtra = window.BFPaletteExtra;
window.BFPaletteExtra = () => {
  const it = prevExtra ? prevExtra() : [];
  it.push({ g: 'Graph', label: 'Graph: Open the graph view', run: () => go('graph') }, { g: 'Graph', label: 'Graph: Choose Obsidian vault…', run: () => { go('graph'); V('gvVault').click(); } });
  return it;
};
window.BFGraph = { G, load, demoData, loadVault };
})();

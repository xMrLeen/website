/* Brain: your Obsidian vault (a folder of .md files) as a glowing brain, a sub-page of Graph in the sidebar (public/brain.css).
   - Every note is a lit neuron in the brain; each top folder is an "area of your life" with its own region and colour, labelled
     around the brain. [[links]] are the fibres between them. The spine below is your timeline: top = newest, bottom = oldest.
   - The brain itself is drawn from many thousands of dust particles (the "Fullness" slider), plus a few dim satellites around
     every real note, so even a small vault looks full. Only the lit dots are notes; the counts in the panels are the real ones.
   - Left: areas, brain scan, most connected, recently active, insights. Right: Filter (tags and folders with include/exclude,
     created, edited, links, size, any number of custom rules, match all/any, saved filters) and View (look, fullness, glow...).
   - Time travel: a slider on the spine that shows the brain as it was on a day, and plays its growth.
   - Same vault and server as the Graph view (lib/graph.js, /api/graph); without a vault it shows Graph's demo vault.
   Kept on this device: localStorage bfBrainSet (view), bfBrainFilter (filter), bfBrainViews (saved filters). */
'use strict';
(function () {
if (typeof ICONS === 'undefined' || !document.getElementById('view-terminals')) return;
Object.assign(ICONS, {
  brain: '<path d="M9.5 4.5a2.8 2.8 0 0 0-4.6 2.2 2.9 2.9 0 0 0-1.4 4.7 3 3 0 0 0 1.2 4.6 2.9 2.9 0 0 0 4.8 2.6V4.5z"/><path d="M14.5 4.5a2.8 2.8 0 0 1 4.6 2.2 2.9 2.9 0 0 1 1.4 4.7 3 3 0 0 1-1.2 4.6 2.9 2.9 0 0 1-4.8 2.6V4.5z"/><path d="M9.5 9H7.5M9.5 13.5H7M14.5 9h2M14.5 13.5H17"/>',
  filter: '<path d="M4 5h16l-6 7.5V19l-4-2v-4.5z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  camera: '<path d="M4 8.5h3l1.6-2.5h6.8L17 8.5h3v10.5H4z"/><circle cx="12" cy="13.5" r="3.4"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
});
const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const PAL = ['#5ad8ff', '#7d8bff', '#c47bff', '#ff73c0', '#ffb257', '#86ec74', '#3ee6c6', '#ff7070', '#f4e35a', '#a891ff', '#5cf0a6', '#ff9a62'];
const LOOKS = [['spectrum', 'Spectrum'], ['ice', 'Ice'], ['accent', 'Accent'], ['ember', 'Ember']];
const VDEF = { look: 'spectrum', full: 1, glow: true, links: true, labels: true, spin: true, spine: true, node: 1, display: 'dim' };
const VS = Object.assign({}, VDEF, LS.get('bfBrainSet', {}));
const FDEF = () => ({ q: '', tags: {}, tagMode: 'any', folders: {}, created: 'any', cFrom: '', cTo: '', edited: 'any', eFrom: '', eTo: '', links: 'any', size: 'any', rules: [], match: 'all' });
const F = Object.assign(FDEF(), LS.get('bfBrainFilter', {}), { q: '' });
const saveV = () => LS.set('bfBrainSet', VS), saveF = () => { const { q, ...rest } = F; LS.set('bfBrainFilter', rest); };
const DAY = 864e5;

/* ── the page ── */
const navBtn = h('button', { 'data-view': 'brain', class: 'br-navsub', title: 'Brain: your notes as a brain', onclick: () => go('brain') }, h('i', { 'data-icon': 'brain' }), h('span', {}, 'Brain'));
const graphBtn = $('#nav [data-view="graph"]');
(graphBtn || $('#nav [data-view="chat"]')).after(navBtn);
const view = h('section', { class: 'view', id: 'view-brain' });
view.innerHTML = `
  <div class="br-stage" id="brStage">
    <canvas id="brCanvas"></canvas>
    <div class="br-labels" id="brLabels"></div>
    <div class="br-tip" id="brTip" hidden></div>
    <div class="br-load" id="brLoad" hidden><span></span>Reading your brain…</div>
  </div>
  <aside class="br-left" id="brLeft"></aside>
  <div class="br-top">
    <button class="br-ibtn br-lefttg" id="brLeftTg" type="button" title="Show or hide the side panel"><i>${svg('brain')}</i></button>
    <div class="br-search"><i>${svg('search')}</i><input id="brQ" type="search" placeholder="Search your brain…  ( / )" autocomplete="off" spellcheck="false"><div class="br-hits" id="brHits" hidden></div></div>
    <div class="br-acts">
      <button class="br-pill" id="brFiltBtn" type="button"><i>${svg('filter')}</i><span>Filter</span><b id="brFiltN" hidden>0</b></button>
      <button class="br-pill" id="brTimeBtn" type="button"><i>${svg('clock')}</i><span>Time travel</span></button>
      <button class="br-ibtn" id="brShot" type="button" title="Save a picture"><i>${svg('camera')}</i></button>
      <button class="br-ibtn" id="brReset" type="button" title="Reset the view (double-click the brain)"><i>${svg('restart')}</i></button>
      <button class="br-pill" id="brViewBtn" type="button"><i>${svg('eye')}</i><span>View</span></button>
    </div>
  </div>
  <aside class="br-side" id="brSide" hidden>
    <div class="br-sidetabs"><button type="button" data-tab="filter">Filter</button><button type="button" data-tab="view">View</button><button class="br-x" type="button" data-a="close" aria-label="Close">✕</button></div>
    <div class="br-sidebody" id="brSideBody"></div>
  </aside>
  <div class="br-card" id="brCard" hidden></div>
  <div class="br-time" id="brTime" hidden>
    <button class="br-ibtn" id="brPlay" type="button" title="Play how your brain grew">▶</button>
    <input type="range" id="brTimeR" min="0" max="1000" value="1000">
    <span id="brTimeL"></span>
    <button class="br-x" type="button" id="brTimeX" aria-label="Close">✕</button>
  </div>`;
$('#view-terminals').parentNode.append(view);
paintIcons(document);
const V = id => document.getElementById(id);
const cv = V('brCanvas'), ctx = cv.getContext('2d');
const pc = document.createElement('canvas'), pctx = pc.getContext('2d');

/* ── state ── */
const B = {
  demo: true, vault: '', notes: [], links: [], tags: [], out: [], inn: [], deg: [], areas: [], areaOf: [], on: null, nOn: 0,
  pos: null, spinePos: null, scr: null, newest: 0, oldest: 0, cut: Infinity, sel: -1, hover: -1, hoverArea: -1,
  yaw: -0.5, pitch: 0.12, zoom: 1, ox: 0, oy: 0, tYaw: null, tZoom: 1, tOx: 0, tOy: 0, lastUser: 0,
  w: 1, h: 1, dpr: 1, raf: 0, t0: performance.now(), entered: false, token: 0, img: null, part: null, sprites: new Map(), tab: 'filter',
};

/* ── brain shape (unit space: x front, y up, z right) ── */
function prng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = s => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; };
const CEN = [0.12, 0.42, 0];
function dirRand(r) { const u = r() * 2 - 1, th = r() * Math.PI * 2, s = Math.sqrt(1 - u * u); return [s * Math.cos(th), u, s * Math.sin(th)]; }
function norm3(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
// a point of the cerebrum in direction d, k = 1 on the folded surface, less is inside
function cerebrum(d, k) {
  const [dx, dy, dz] = d;
  const fold = 1 + 0.065 * Math.sin(9 * dx + 3 * dy + 1.3) * Math.cos(8 * dz - 4 * dy) + 0.035 * Math.sin(17 * dy + 6 * dx) * Math.sin(13 * dz);
  let x = dx * 1.32 * fold * k, y = dy * 0.9 * fold * k, z = dz * 0.98 * fold * k;
  if (y < -0.32) y = -0.32 + (y + 0.32) * 0.4; // a flatter base
  if (dx > 0.2 && dy < 0.1) y -= 0.1 * dx; // the frontal and temporal lobes hang a little lower in front
  z += Math.sign(dz || 1) * 0.075 * Math.max(0, dy + 0.2); // the gap between the hemispheres, deeper at the top
  return [CEN[0] + x, CEN[1] + y, CEN[2] + z];
}
function cerebellum(r) {
  const d = dirRand(r), k = 1 - Math.pow(r(), 2.4) * 0.5, folia = 1 + 0.06 * Math.sin(34 * d[1] + 4 * d[0]);
  return [-0.88 + d[0] * 0.48 * k * folia, -0.36 + d[1] * 0.3 * k * folia, d[2] * 0.62 * k * folia];
}
// the stem and spine as one curve, t 0 (top, in the brain) → 1 (the tail)
function spineAt(t) { return [-0.32 + 0.12 * Math.sin(t * Math.PI * 1.4) - 0.06 * t, -0.2 - t * 2.45, 0.05 * Math.sin(t * 7)]; }
function spineR(t) { return t < 0.18 ? 0.2 - t * 0.5 : Math.max(0.035, 0.11 - (t - 0.18) * 0.085); }
const TL0 = 0.12, TL1 = 0.97; // the part of the spine that is the timeline

function buildParticles() {
  const r = prng(424242), full = Math.max(0.25, Math.min(3, VS.full));
  const nBrain = Math.round(9000 * full), nCb = Math.round(1700 * full), nSp = Math.round(2300 * full), nSat = B.notes.length * Math.round(4 + 6 * full);
  const N = nBrain + nCb + nSp + nSat;
  const P = { n: N, x: new Float32Array(N), y: new Float32Array(N), z: new Float32Array(N), r: new Uint8Array(N), g: new Uint8Array(N), b: new Uint8Array(N), ph: new Float32Array(N), br: new Float32Array(N), note: new Int32Array(N).fill(-1), t: new Float32Array(N).fill(-1) };
  let i = 0;
  const put = (p, c, br, note = -1, t = -1) => { P.x[i] = p[0]; P.y[i] = p[1]; P.z[i] = p[2]; P.r[i] = c[0]; P.g[i] = c[1]; P.b[i] = c[2]; P.ph[i] = r() * 6.283; P.br[i] = br; P.note[i] = note; P.t[i] = t; i++; };
  for (let j = 0; j < nBrain; j++) { const k = 1 - Math.pow(r(), 3.2) * 0.6, p = cerebrum(dirRand(r), k); put(p, colorAt(p, -1), (0.35 + r() * 0.65) * (k > 0.93 ? 1 : 0.55)); }
  for (let j = 0; j < nCb; j++) { const p = cerebellum(r); put(p, colorAt(p, -1), 0.3 + r() * 0.6); }
  for (let j = 0; j < nSp; j++) {
    const t = r(), a = r() * 6.283, rr = spineR(t) * (0.55 + r() * 0.45), c = spineAt(t), seg = 0.7 + 0.3 * Math.sin(t * 150);
    const p = [c[0] + Math.cos(a) * rr * 0.9, c[1] + Math.sin(a) * rr * 0.35, c[2] + Math.sin(a) * rr];
    put(p, colorAt(p, t), (0.35 + r() * 0.65) * seg, -1, t);
  }
  B.notes.forEach((n, ni) => {
    const base = B.pos[ni], k = Math.round(4 + 6 * full);
    for (let j = 0; j < k; j++) { const d = dirRand(r), s = 0.03 + r() * 0.09; put([base[0] + d[0] * s, base[1] + d[1] * s, base[2] + d[2] * s], hexRgb(areaColor(B.areaOf[ni])), 0.35 + r() * 0.4, ni); }
  });
  P.n = i; B.part = P;
}
const hexRgb = hx => { const v = parseInt(hx.slice(1), 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; };
function hsl(hh, s, l) { hh = ((hh % 360) + 360) % 360 / 360; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; return [f(hh + 1 / 3) * 255 | 0, f(hh) * 255 | 0, f(hh - 1 / 3) * 255 | 0]; }
let accentRgb = [255, 140, 66];
function colorAt(p, t) {
  const look = VS.look;
  if (look === 'ice') { const w = Math.random() * 0.5; return [120 + 120 * w | 0, 170 + 70 * w | 0, 255]; }
  if (look === 'accent') { const w = Math.random() * 0.55; return accentRgb.map(c => c + (255 - c) * w | 0); }
  if (look === 'ember') { const u = t >= 0 ? t : (p[0] + 1.3) / 2.6; return hsl(8 + u * 40 + Math.random() * 10, 0.95, 0.55 + Math.random() * 0.15); }
  if (t >= 0) return hsl(190 + t * 240, 0.9, 0.62); // the spine runs through the colours like the picture of a nerve
  return hsl(150 + (p[0] + 1.3) / 2.6 * 170 - (p[1] - 0.4) * 60 + Math.random() * 18, 0.85, 0.6);
}
const areaColor = a => B.areas[a] ? B.areas[a].col : PAL[0];

/* ── data ── */
function load(raw) {
  B.demo = !!raw.demo;
  const notes = raw.nodes.map((n, i) => ({ id: i, t: n.t, p: n.p || '', f: n.f || '', s: n.s || 0, m: n.m || 0, c: n.c || n.m || 0, g: n.g || [] }));
  const N = notes.length;
  const out = Array.from({ length: N }, () => []), inn = Array.from({ length: N }, () => []), seen = new Set(), links = [];
  for (const [a, b] of raw.links) { if (a >= N || b >= N || a === b) continue; const k = a < b ? a + ',' + b : b + ',' + a; out[a].push(b); inn[b].push(a); if (!seen.has(k)) { seen.add(k); links.push([a, b]); } }
  B.notes = notes; B.links = links; B.tags = raw.tags || []; B.out = out; B.inn = inn;
  B.deg = notes.map((n, i) => new Set([...out[i], ...inn[i]]).size);
  // areas: the top folders, biggest first; notes at the top of the vault are "Core"
  const cnt = new Map(); notes.forEach(n => cnt.set(n.f, (cnt.get(n.f) || 0) + 1));
  const names = [...cnt.keys()].sort((a, b) => cnt.get(b) - cnt.get(a) || a.localeCompare(b));
  B.areas = names.map((f, i) => ({ f, name: f || 'Core', n: cnt.get(f), col: PAL[i % PAL.length], links: 0 }));
  const ai = new Map(names.map((f, i) => [f, i]));
  B.areaOf = notes.map(n => ai.get(n.f));
  links.forEach(([a, b]) => { B.areas[B.areaOf[a]].links++; if (B.areaOf[b] !== B.areaOf[a]) B.areas[B.areaOf[b]].links++; });
  // places: each area a region of the brain (golden spiral over the upper part), its notes spread around it
  const outer = B.areas.filter(a => a.f), golden = 2.39996;
  outer.forEach((a, i) => {
    const yy = 0.85 - 1.25 * (i + 0.5) / Math.max(1, outer.length), rr = Math.sqrt(1 - yy * yy), th = i * golden + 0.6;
    a.dir = norm3([Math.cos(th) * rr * 1.1, yy, Math.sin(th) * rr]);
    a.anchor = cerebrum(a.dir, 1.02);
  });
  const core = B.areas.find(a => !a.f); if (core) { core.dir = [0.25, 1, 0]; core.anchor = [CEN[0] + 0.05, CEN[1] + 0.2, 0]; }
  B.pos = notes.map((n, i) => {
    const a = B.areas[B.areaOf[i]], r = prng(hash(n.p || n.t));
    if (!a.f) { const d = dirRand(r), s = 0.12 + r() * 0.42; return [CEN[0] + d[0] * s * 1.2, CEN[1] + 0.05 + d[1] * s * 0.7, d[2] * s]; }
    const spread = 0.32 + Math.min(0.35, a.n / 120);
    const d = norm3([a.dir[0] + (r() - .5) * 2 * spread, a.dir[1] + (r() - .5) * 2 * spread, a.dir[2] + (r() - .5) * 2 * spread]);
    return cerebrum(d, 0.62 + r() * 0.34 + Math.min(0.06, B.deg[i] * 0.004));
  });
  // the timeline
  const ts = notes.map(n => n.c).filter(Boolean);
  B.newest = ts.length ? Math.max(...ts) : Date.now(); B.oldest = ts.length ? Math.min(...ts) : B.newest - DAY;
  if (B.newest - B.oldest < DAY) B.oldest = B.newest - DAY;
  B.spinePos = notes.map(n => {
    const t = TL0 + (TL1 - TL0) * (B.newest - (n.c || B.newest)) / (B.newest - B.oldest), c = spineAt(t), a = (hash(n.p) % 628) / 100, rr = spineR(t) * 1.35;
    return [c[0] + Math.cos(a) * rr * 0.9, c[1] + Math.sin(a) * rr * 0.35, c[2] + Math.sin(a) * rr];
  });
  B.cut = Infinity; V('brTimeR').value = 1000; timeLabel();
  B.sel = -1; B.hover = -1; V('brCard').hidden = true;
  // tags and folders that no longer exist drop out of the filter
  for (const k of Object.keys(F.tags)) if (!B.tags.some(t => t.toLowerCase() === k)) delete F.tags[k];
  for (const k of Object.keys(F.folders)) if (!B.areas.some(a => a.f === k)) delete F.folders[k];
  readAccent(); buildParticles(); applyFilter(); renderLeft(); renderSide(); kick();
}
function readAccent() { const c = getComputedStyle(document.documentElement).getPropertyValue('--honey').trim(); const m = /^#([0-9a-f]{6})$/i.exec(c); if (m) accentRgb = hexRgb(c); }

/* ── filters ── */
const now = () => Date.now();
function dateOk(t, mode, from, to) {
  if (mode === 'any') return true;
  const n = now(), d0 = new Date(); d0.setHours(0, 0, 0, 0);
  if (mode === '7d') return t >= n - 7 * DAY; if (mode === '30d') return t >= n - 30 * DAY; if (mode === '90d') return t >= n - 91 * DAY; if (mode === '1y') return t >= n - 365 * DAY;
  if (mode === 'today') return t >= +d0;
  if (mode === 'week') { const w = new Date(d0); w.setDate(w.getDate() - ((w.getDay() + 6) % 7)); return t >= +w; }
  if (mode === 'month') { const m = new Date(d0); m.setDate(1); return t >= +m; }
  if (mode === 'custom') { const a = from ? +new Date(from) : -Infinity, b = to ? +new Date(to) + DAY - 1 : Infinity; return t >= a && t <= b; }
  return true;
}
const FIELDS = {
  title: ['Title', 'text'], path: ['Path', 'text'], folder: ['Area / folder', 'text'], tag: ['Tag', 'text'], linksTo: ['Links to (title)', 'text'], linkedFrom: ['Linked from (title)', 'text'],
  links: ['Number of links', 'num'], back: ['Backlinks', 'num'], size: ['Size (KB)', 'num'], created: ['Created', 'date'], edited: ['Last edited', 'date'],
};
const OPS = {
  text: [['has', 'contains'], ['not', 'does not contain'], ['is', 'is'], ['isnt', 'is not'], ['starts', 'starts with'], ['ends', 'ends with'], ['re', 'matches regex']],
  num: [['gt', '>'], ['ge', '≥'], ['lt', '<'], ['le', '≤'], ['eq', '='], ['ne', '≠']],
  date: [['after', 'after'], ['before', 'before'], ['on', 'on'], ['last', 'in the last … days'], ['nlast', 'not in the last … days']],
};
function textOk(vals, op, v) {
  const q = String(v || '').toLowerCase();
  if (op === 're') { let re; try { re = new RegExp(v, 'i'); } catch { return true; } return vals.some(x => re.test(x)); }
  if (op === 'not') return !vals.some(x => x.toLowerCase().includes(q));
  if (op === 'isnt') return !vals.some(x => x.toLowerCase() === q);
  return vals.some(x => { x = x.toLowerCase(); return op === 'has' ? x.includes(q) : op === 'is' ? x === q : op === 'starts' ? x.startsWith(q) : op === 'ends' ? x.endsWith(q) : true; });
}
function ruleOk(n, i, r) {
  if (r.off || r.v === '' || r.v == null) return true;
  const type = (FIELDS[r.f] || [])[1]; if (!type) return true;
  if (type === 'text') {
    const vals = r.f === 'title' ? [n.t] : r.f === 'path' ? [n.p] : r.f === 'folder' ? [B.areas[B.areaOf[i]].name] : r.f === 'tag' ? n.g.map(g => B.tags[g] || '') :
      r.f === 'linksTo' ? B.out[i].map(k => B.notes[k].t) : B.inn[i].map(k => B.notes[k].t);
    if (!vals.length) return r.o === 'not' || r.o === 'isnt';
    return textOk(vals, r.o, r.v);
  }
  if (type === 'num') {
    const x = r.f === 'links' ? B.deg[i] : r.f === 'back' ? new Set(B.inn[i]).size : n.s / 1024, v = +r.v;
    return r.o === 'gt' ? x > v : r.o === 'ge' ? x >= v : r.o === 'lt' ? x < v : r.o === 'le' ? x <= v : r.o === 'eq' ? Math.abs(x - v) < 1e-9 || Math.round(x) === v : Math.round(x) !== v;
  }
  const t = r.f === 'created' ? n.c : n.m;
  if (r.o === 'last' || r.o === 'nlast') { const ok = t >= now() - (+r.v || 0) * DAY; return r.o === 'last' ? ok : !ok; }
  const d = new Date(r.v); if (isNaN(d)) return true; d.setHours(0, 0, 0, 0);
  return r.o === 'after' ? t >= +d + DAY : r.o === 'before' ? t < +d : t >= +d && t < +d + DAY;
}
function matches(n, i) {
  if (n.c > B.cut) return false;
  if (F.q) { const q = F.q.toLowerCase(); if (!(n.t.toLowerCase().includes(q) || n.p.toLowerCase().includes(q) || n.g.some(g => (B.tags[g] || '').toLowerCase().includes(q)))) return false; }
  const tagNames = n.g.map(g => (B.tags[g] || '').toLowerCase());
  const tIn = Object.keys(F.tags).filter(k => F.tags[k] === 1), tEx = Object.keys(F.tags).filter(k => F.tags[k] === -1);
  if (tEx.some(k => tagNames.includes(k))) return false;
  if (tIn.length && !(F.tagMode === 'all' ? tIn.every(k => tagNames.includes(k)) : tIn.some(k => tagNames.includes(k)))) return false;
  const fIn = Object.keys(F.folders).filter(k => F.folders[k] === 1), fEx = Object.keys(F.folders).filter(k => F.folders[k] === -1);
  if (fEx.includes(n.f)) return false;
  if (fIn.length && !fIn.includes(n.f)) return false;
  if (!dateOk(n.c, F.created, F.cFrom, F.cTo)) return false;
  if (!dateOk(n.m, F.edited, F.eFrom, F.eTo)) return false;
  const dg = B.deg[i];
  if (F.links === 'linked' && !dg) return false; if (F.links === 'orphans' && dg) return false; if (F.links === 'hubs' && dg < 5) return false;
  const kb = n.s / 1024;
  if (F.size === 'short' && kb >= 1) return false; if (F.size === 'medium' && (kb < 1 || kb >= 5)) return false; if (F.size === 'long' && kb < 5) return false;
  const rs = F.rules.filter(r => !r.off && r.v !== '' && r.v != null);
  if (rs.length) { const res = rs.map(r => ruleOk(n, i, r)); if (F.match === 'any' ? !res.some(Boolean) : !res.every(Boolean)) return false; }
  return true;
}
function activeCount() {
  return Object.keys(F.tags).length + Object.keys(F.folders).length + (F.created !== 'any') + (F.edited !== 'any') + (F.links !== 'any') + (F.size !== 'any') +
    F.rules.filter(r => !r.off && r.v !== '' && r.v != null).length + (F.q ? 1 : 0);
}
function applyFilter() {
  const N = B.notes.length; B.on = new Uint8Array(N); let k = 0;
  B.notes.forEach((n, i) => { if (matches(n, i)) { B.on[i] = 1; k++; } });
  B.nOn = k;
  const c = activeCount(), b = V('brFiltN'); b.hidden = !c; b.textContent = c;
  V('brFiltBtn').classList.toggle('on', !!c);
  const sh = $('#brShowing', view); if (sh) sh.innerHTML = `Showing <b>${k}</b> of ${N} notes`;
  if (B.sel >= 0 && !B.on[B.sel] && VS.display === 'hide') closeCard();
  kick();
}
const refilter = () => { saveF(); applyFilter(); renderLeftCounts(); };

/* ── left panel ── */
function ago(t) {
  const s = (now() - t) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago'; if (s < 86400) return Math.round(s / 3600) + ' h ago';
  if (s < 172800) return 'yesterday'; if (s < 30 * 86400) return Math.round(s / 86400) + ' days ago'; return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
const monthName = t => new Date(t).toLocaleDateString('en', B.newest - B.oldest < 90 * DAY ? { day: 'numeric', month: 'short', year: 'numeric' } : { month: 'short', year: 'numeric' });
function renderLeft() {
  const N = B.notes.length, L = B.links.length, avg = N ? (2 * L / N) : 0;
  const top = B.notes.map((n, i) => [i, B.deg[i]]).sort((a, b) => b[1] - a[1]).slice(0, 5).filter(x => x[1] > 0);
  const recent = B.notes.map((n, i) => [i, n.m]).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const orphans = B.deg.filter(d => !d).length;
  const byMonth = new Map(); B.notes.forEach(n => { if (!n.c) return; const d = new Date(n.c), k = d.getFullYear() * 12 + d.getMonth(); byMonth.set(k, (byMonth.get(k) || 0) + 1); });
  let busy = null; for (const [k, v] of byMonth) if (!busy || v > busy[1]) busy = [k, v];
  const d = new Date(), thisK = d.getFullYear() * 12 + d.getMonth(), thisM = byMonth.get(thisK) || 0, lastM = byMonth.get(thisK - 1) || 0;
  const kName = k => new Date(Math.floor(k / 12), k % 12, 1).toLocaleDateString('en', { month: 'short', year: 'numeric' });
  const vaultName = B.vault ? B.vault.replace(/[\\/]+$/, '').split(/[\\/]/).pop() : 'Demo vault';
  V('brLeft').innerHTML = `
    <div class="br-head"><span class="br-orb"></span><div><b>Second brain</b><small>${N} notes · ${L} links</small></div>
      <button class="br-ibtn sm" type="button" data-a="vault" title="${esc(B.vault || 'Demo vault: choose your Obsidian vault')}"><i>${svg('folder')}</i></button></div>
    <button class="br-vault" type="button" data-a="vault">${esc(vaultName)}${B.demo ? ' <em>demo</em>' : ''}</button>
    <h4>Areas of your life</h4>
    <div class="br-areas" id="brAreas">${B.areas.map((a, i) => `<button type="button" data-area="${i}"><i style="background:${a.col};color:${a.col}"></i><span>${esc(a.name)}</span><b data-cnt="${i}">${a.n}</b></button>`).join('')}</div>
    <h4>Brain scan</h4>
    <div class="br-scan"><div><b>${N}</b><small>notes</small></div><div><b>${L}</b><small>links</small></div><div><b>${avg.toFixed(1)}</b><small>avg links</small></div></div>
    <h4>Most connected</h4>
    <div class="br-rank">${top.map(([i, dg], k) => `<button type="button" data-n="${i}"><em>${k + 1}</em><span>${esc(B.notes[i].t)}</span><b>${dg}</b></button>`).join('') || '<p class="br-dim">No links yet</p>'}</div>
    <h4>Recently active <button type="button" class="br-mini" data-a="week">This week</button></h4>
    <div class="br-rank br-recent">${recent.map(([i, t]) => `<button type="button" data-n="${i}"><i style="background:${areaColor(B.areaOf[i])}"></i><span>${esc(B.notes[i].t)}</span><small>${ago(t)}</small></button>`).join('')}</div>
    <h4>Insights</h4>
    <ul class="br-ins">
      <li><button type="button" data-a="orphans">${orphans} note${orphans === 1 ? '' : 's'} with no links yet</button></li>
      ${busy ? `<li>Busiest month: <b>${kName(busy[0])}</b> · ${busy[1]} notes</li>` : ''}
      <li>This month: <b>${thisM}</b> new notes <span class="${thisM >= lastM ? 'up' : 'down'}">${thisM >= lastM ? '▲' : '▼'} vs ${lastM} last month</span></li>
      ${top[0] ? `<li>Your hub: <button type="button" data-n="${top[0][0]}">${esc(B.notes[top[0][0]].t)}</button></li>` : ''}
    </ul>
    <p class="br-help"><b>Click</b> a dot to read it · <b>Drag</b> to turn · <b>Scroll</b> to zoom · <b>Right-drag</b> to move · Spine = your timeline (top = newest)</p>`;
  paintIcons(V('brLeft'));
  renderLeftCounts();
}
function renderLeftCounts() {
  if (!B.on) return;
  const c = B.areas.map(() => 0); B.notes.forEach((n, i) => { if (B.on[i]) c[B.areaOf[i]]++; });
  $$('#brAreas button', view).forEach(b => {
    const i = +b.dataset.area, a = B.areas[i], st = F.folders[a.f] || 0;
    b.classList.toggle('in', st === 1); b.classList.toggle('ex', st === -1); b.classList.toggle('none', !c[i]);
    const el = $('[data-cnt]', b); el.textContent = c[i] === a.n ? a.n : c[i] + ' / ' + a.n;
  });
}
V('brLeft').addEventListener('click', e => {
  const b = e.target.closest('[data-a],[data-n],[data-area]'); if (!b) return;
  if (b.dataset.area != null) { cycle(F.folders, B.areas[+b.dataset.area].f, e.shiftKey || e.altKey); refilter(); renderSide(); return; }
  if (b.dataset.n != null) { select(+b.dataset.n, true); return; }
  const a = b.dataset.a;
  if (a === 'vault') pickVault();
  else if (a === 'week') { F.edited = F.edited === 'week' ? 'any' : 'week'; refilter(); renderSide(); }
  else if (a === 'orphans') { F.links = F.links === 'orphans' ? 'any' : 'orphans'; refilter(); renderSide(); }
});
V('brLeft').addEventListener('mouseover', e => { const b = e.target.closest('[data-area]'); B.hoverArea = b ? +b.dataset.area : -1; kick(); });
V('brLeft').addEventListener('mouseleave', () => { B.hoverArea = -1; kick(); });
// a chip goes: off → include → exclude → off (shift/alt-click goes straight to exclude)
function cycle(obj, k, ex) { const s = obj[k] || 0; const nx = ex ? (s === -1 ? 0 : -1) : (s === 0 ? 1 : s === 1 ? -1 : 0); if (nx) obj[k] = nx; else delete obj[k]; }

/* ── right panel: filter + view ── */
function seg(name, cur, opts) { return `<div class="br-seg" data-k="${name}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${cur === v ? 'on' : ''}">${l}</button>`).join('')}</div>`; }
function renderSide() {
  const body = V('brSideBody'); if (!body) return;
  $$('.br-sidetabs [data-tab]', view).forEach(b => b.classList.toggle('on', b.dataset.tab === B.tab));
  const st = body.scrollTop;
  if (B.tab === 'view') body.innerHTML = viewHtml(); else body.innerHTML = filterHtml();
  body.scrollTop = st;
}
function filterHtml() {
  const tagCount = new Map(); B.notes.forEach(n => n.g.forEach(g => { const k = (B.tags[g] || '').toLowerCase(); if (k) tagCount.set(k, (tagCount.get(k) || 0) + 1); }));
  const tagsSorted = [...tagCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const chip = (kind, k, label, n, st, col) => `<button type="button" class="br-chip ${st === 1 ? 'in' : st === -1 ? 'ex' : ''}" data-chip="${kind}" data-k="${esc(k)}">${col ? `<i style="background:${col}"></i>` : ''}${esc(label)} <small>${n}</small></button>`;
  const views = LS.get('bfBrainViews', []);
  const fieldOpts = sel => Object.entries(FIELDS).map(([k, [l]]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${l}</option>`).join('');
  const opOpts = (f, sel) => (OPS[(FIELDS[f] || ['', 'text'])[1]] || []).map(([k, l]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const valInput = (r, i) => { const t = (FIELDS[r.f] || ['', 'text'])[1]; const typ = t === 'num' || (t === 'date' && (r.o === 'last' || r.o === 'nlast')) ? 'number' : t === 'date' ? 'date' : 'text'; return `<input type="${typ}" data-rule="${i}" data-rk="v" value="${esc(r.v == null ? '' : r.v)}" placeholder="${typ === 'number' ? '0' : 'value'}">`; };
  return `
    <div class="br-showing"><span id="brShowing">Showing <b>${B.nOn}</b> of ${B.notes.length} notes</span><button type="button" class="br-mini" data-a="clear">Clear all</button></div>
    <p class="br-dim sm">Click a chip to include it, again to exclude it (shift-click excludes straight away).</p>
    <h4>Saved filters <button type="button" class="br-mini" data-a="savefilter">+ Save current</button></h4>
    <div class="br-chips">${views.map((v, i) => `<span class="br-chip br-saved"><button type="button" data-sv="${i}">${esc(v.name)}</button><button type="button" data-delview="${i}" aria-label="Delete">✕</button></span>`).join('') || '<span class="br-dim sm">None yet</span>'}</div>
    <h4>Tags ${tagsSorted.length > 1 ? seg('tagMode', F.tagMode, [['any', 'any'], ['all', 'all']]) : ''}</h4>
    <div class="br-chips">${tagsSorted.map(([k, n]) => chip('tag', k, '#' + k, n, F.tags[k] || 0)).join('') || '<span class="br-dim sm">No #tags in these notes yet</span>'}</div>
    <h4>Areas / folders</h4>
    <div class="br-chips">${B.areas.map(a => chip('folder', a.f, a.name, a.n, F.folders[a.f] || 0, a.col)).join('')}</div>
    <h4>Created</h4>
    ${seg('created', F.created, [['any', 'Any time'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['90d', 'Last 3 months'], ['1y', 'Last year'], ['custom', 'Between…']])}
    ${F.created === 'custom' ? `<div class="br-range"><input type="date" data-fk="cFrom" value="${F.cFrom}"><span>to</span><input type="date" data-fk="cTo" value="${F.cTo}"></div>` : ''}
    <h4>Last edited</h4>
    ${seg('edited', F.edited, [['any', 'Any time'], ['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['custom', 'Between…']])}
    ${F.edited === 'custom' ? `<div class="br-range"><input type="date" data-fk="eFrom" value="${F.eFrom}"><span>to</span><input type="date" data-fk="eTo" value="${F.eTo}"></div>` : ''}
    <h4>Links</h4>
    ${seg('links', F.links, [['any', 'Any'], ['linked', 'Has links'], ['orphans', 'No links'], ['hubs', 'Hubs (5+)']])}
    <h4>Size</h4>
    ${seg('size', F.size, [['any', 'Any'], ['short', 'Short < 1 KB'], ['medium', '1–5 KB'], ['long', 'Long 5 KB+']])}
    <h4>Rules ${F.rules.length > 1 ? seg('match', F.match, [['all', 'match all'], ['any', 'match any']]) : ''}</h4>
    <div class="br-rules">${F.rules.map((r, i) => `<div class="br-rule ${r.off ? 'off' : ''}">
        <input type="checkbox" data-rule="${i}" data-rk="on" ${r.off ? '' : 'checked'} title="Use this rule">
        <select data-rule="${i}" data-rk="f">${fieldOpts(r.f)}</select>
        <select data-rule="${i}" data-rk="o">${opOpts(r.f, r.o)}</select>
        ${valInput(r, i)}
        <button type="button" class="br-x" data-delrule="${i}" aria-label="Remove rule">✕</button></div>`).join('')}</div>
    <button type="button" class="br-add" data-a="addrule">+ Add rule</button>
    <p class="br-dim sm">Add as many rules as you like: title, path, area, tag, what a note links to or is linked from, number of links, backlinks, size, created and edited dates.</p>`;
}
function viewHtml() {
  const rng = (k, min, max, step, label) => `<label class="br-slider"><span>${label}</span><input type="range" data-vk="${k}" min="${min}" max="${max}" step="${step}" value="${VS[k]}"><b>${(+VS[k]).toFixed(step < 1 ? 2 : 0)}</b></label>`;
  const tg = (k, label, sub) => `<label class="br-tg"><input type="checkbox" data-vk="${k}" ${VS[k] ? 'checked' : ''}><span class="br-track"></span><span>${label}${sub ? `<small>${sub}</small>` : ''}</span></label>`;
  return `
    <h4>Look</h4>${seg('v.look', VS.look, LOOKS)}
    <h4>Brain</h4>
    ${rng('full', 0.25, 3, 0.05, 'Fullness')}
    ${rng('node', 0.5, 2.5, 0.05, 'Note size')}
    <h4>Show</h4>
    ${tg('glow', 'Glow')}${tg('links', 'Links between notes')}${tg('labels', 'Area labels')}${tg('spine', 'Notes on the spine', 'each note once more at its date')}${tg('spin', 'Turn slowly')}
    <h4>Notes outside the filter</h4>${seg('v.display', VS.display, [['dim', 'Dim them'], ['hide', 'Hide them']])}
    <p class="br-dim sm">Fullness only adds dust to the picture. The lit dots are your notes, and every number in the panels is real.</p>
    <button type="button" class="br-add" data-a="resetview">Reset the view settings</button>`;
}
const side = V('brSide');
side.addEventListener('click', e => {
  const t = e.target;
  const tab = t.closest('[data-tab]'); if (tab) { B.tab = tab.dataset.tab; renderSide(); return; }
  if (t.closest('[data-a="close"]')) { side.hidden = true; layout(); return; }
  const sb = t.closest('.br-seg button'); if (sb) {
    const k = sb.parentNode.dataset.k, v = sb.dataset.v;
    if (k.startsWith('v.')) { const vk = k.slice(2); VS[vk] = v; saveV(); if (vk === 'look') { readAccent(); buildParticles(); } renderSide(); kick(); applyFilter(); }
    else { F[k] = v; refilter(); renderSide(); }
    return;
  }
  const ch = t.closest('[data-chip]'); if (ch) { cycle(ch.dataset.chip === 'tag' ? F.tags : F.folders, ch.dataset.k, e.shiftKey || e.altKey); refilter(); renderSide(); return; }
  const dv = t.closest('[data-sv]'); if (dv) { const v = LS.get('bfBrainViews', [])[+dv.dataset.sv]; if (v) { Object.assign(F, FDEF(), JSON.parse(JSON.stringify(v.f))); V('brQ').value = F.q || ''; refilter(); renderSide(); toast('Filter “' + v.name + '”', 'ok'); } return; }
  const dl = t.closest('[data-delview]'); if (dl) { const vs = LS.get('bfBrainViews', []); vs.splice(+dl.dataset.delview, 1); LS.set('bfBrainViews', vs); renderSide(); return; }
  const dr = t.closest('[data-delrule]'); if (dr) { F.rules.splice(+dr.dataset.delrule, 1); refilter(); renderSide(); return; }
  const a = t.closest('[data-a]'); if (!a) return;
  if (a.dataset.a === 'clear') { Object.assign(F, FDEF()); V('brQ').value = ''; B.cut = Infinity; V('brTimeR').value = 1000; timeLabel(); refilter(); renderSide(); }
  else if (a.dataset.a === 'addrule') { F.rules.push({ f: 'title', o: 'has', v: '' }); saveF(); renderSide(); const ins = $$('.br-rule input[data-rk="v"]', side); if (ins.length) ins[ins.length - 1].focus(); }
  else if (a.dataset.a === 'savefilter') {
    if (!activeCount()) { toast('Set a filter first', ''); return; }
    const name = prompt('Name for this filter', ''); if (!name) return;
    const vs = LS.get('bfBrainViews', []); vs.push({ name: name.slice(0, 40), f: JSON.parse(JSON.stringify(F)) }); LS.set('bfBrainViews', vs); renderSide();
  }
  else if (a.dataset.a === 'resetview') { Object.assign(VS, VDEF); saveV(); readAccent(); buildParticles(); renderSide(); applyFilter(); }
});
side.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.vk) {
    const k = t.dataset.vk;
    if (t.type === 'checkbox') VS[k] = t.checked; else { VS[k] = +t.value; const b = t.parentNode.querySelector('b'); if (b) b.textContent = (+t.value).toFixed(2); }
    saveV(); if (k === 'full') rebuildSoon(); kick(); return;
  }
  if (t.dataset.fk) { F[t.dataset.fk] = t.value; refilter(); return; }
  if (t.dataset.rule != null) {
    const r = F.rules[+t.dataset.rule]; if (!r) return; const k = t.dataset.rk;
    if (k === 'on') { r.off = !t.checked; t.closest('.br-rule').classList.toggle('off', r.off); refilter(); return; }
    if (k === 'v') { r.v = t.value; refilter(); return; }
    if (k === 'f') { const was = (FIELDS[r.f] || [])[1]; r.f = t.value; const now2 = FIELDS[r.f][1]; if (was !== now2) { r.o = OPS[now2][0][0]; r.v = ''; } refilter(); renderSide(); return; }
    if (k === 'o') { r.o = t.value; refilter(); renderSide(); return; }
  }
});
let rebuildT = 0; function rebuildSoon() { clearTimeout(rebuildT); rebuildT = setTimeout(() => { buildParticles(); kick(); }, 120); }
function openSide(tab) { if (!side.hidden && B.tab === tab) { side.hidden = true; layout(); return; } B.tab = tab; side.hidden = false; renderSide(); layout(); }
V('brFiltBtn').onclick = () => openSide('filter');
V('brViewBtn').onclick = () => openSide('view');
V('brLeftTg').onclick = () => { view.classList.toggle(matchMedia('(max-width:900px)').matches ? 'br-leftopen' : 'br-noleft'); layout(); };
function layout() { view.classList.toggle('br-sideopen', !side.hidden); B.leftOn = getComputedStyle(V('brLeft')).display !== 'none' && B.w > 900; B.sideOn = !side.hidden && B.w > 900; kick(); }

/* ── search ── */
const q = V('brQ'), hits = V('brHits'); let hitList = [], hitI = 0;
q.addEventListener('input', () => {
  F.q = q.value.trim(); applyFilter(); renderLeftCounts();
  const s = F.q.toLowerCase();
  hitList = s ? B.notes.map((n, i) => [i, n.t.toLowerCase().indexOf(s)]).filter(x => x[1] >= 0).sort((a, b) => a[1] - b[1] || B.deg[b[0]] - B.deg[a[0]]).slice(0, 8).map(x => x[0]) : [];
  hitI = 0;
  hits.innerHTML = hitList.map((i, k) => `<button type="button" data-i="${i}" class="${k ? '' : 'on'}"><i style="background:${areaColor(B.areaOf[i])}"></i><span>${esc(B.notes[i].t)}</span><small>${esc(B.areas[B.areaOf[i]].name)}</small></button>`).join('') || (s ? '<em>No note matches</em>' : '');
  hits.hidden = !s;
});
q.addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); if (hitList[hitI] != null) { select(hitList[hitI], true); hits.hidden = true; } }
  else if (e.key === 'Escape') { q.value = ''; q.dispatchEvent(new Event('input')); q.blur(); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); hitI = (hitI + (e.key === 'ArrowDown' ? 1 : hitList.length - 1)) % Math.max(1, hitList.length); $$('button', hits).forEach((b, j) => b.classList.toggle('on', j === hitI)); }
});
hits.addEventListener('mousedown', e => { const b = e.target.closest('button'); if (b) { e.preventDefault(); select(+b.dataset.i, true); hits.hidden = true; } });
q.addEventListener('blur', () => setTimeout(() => { hits.hidden = true; }, 120));

/* ── note card ── */
async function select(i, focus) {
  B.sel = i; const n = B.notes[i]; if (!n) return;
  if (focus) { if (!B.camBack) B.camBack = { z: B.tZoom, x: B.tOx, y: B.tOy }; B.tZoom = Math.max(B.zoom, 1.6); B.lastUser = performance.now(); B.focusNote = i; }
  const card = V('brCard'), a = B.areas[B.areaOf[i]];
  const nb = [...new Set(B.out[i])], back = [...new Set(B.inn[i])].filter(k => !nb.includes(k));
  const chip = k => `<button type="button" data-n="${k}"><i style="background:${areaColor(B.areaOf[k])}"></i>${esc(B.notes[k].t)}</button>`;
  const fmt = t => t ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '?';
  card.innerHTML = `<div class="br-ch"><i style="background:${a.col};color:${a.col}"></i><div><h3>${esc(n.t)}</h3><small>${esc(a.name)} · ${esc(n.p)}</small></div><button type="button" class="br-x" data-a="close" aria-label="Close">✕</button></div>
    <div class="br-meta"><span>Created <b>${fmt(n.c)}</b></span><span>Edited <b>${ago(n.m)}</b></span><span><b>${B.deg[i]}</b> links</span><span><b>${(n.s / 1024).toFixed(1)}</b> KB</span></div>
    ${n.g.length ? `<div class="br-ctags">${n.g.map(g => `<button type="button" data-tag="${esc((B.tags[g] || '').toLowerCase())}">#${esc(B.tags[g] || '')}</button>`).join('')}</div>` : ''}
    <div class="br-prev" id="brPrev">Reading…</div>
    ${nb.length ? `<h4>Links to</h4><div class="br-cl">${nb.slice(0, 24).map(chip).join('')}</div>` : ''}
    ${back.length ? `<h4>Linked from</h4><div class="br-cl">${back.slice(0, 24).map(chip).join('')}</div>` : ''}
    <div class="br-cf"><button type="button" class="br-mini" data-a="hood">Only this and its links</button>${!B.demo && window.BFCode ? '<button type="button" class="br-mini" data-a="code">Open in Code</button>' : ''}</div>`;
  card.hidden = false; kick();
  const tok = ++B.token; let text;
  if (B.demo) text = 'A demo note. Choose your Obsidian vault (the folder button at the top left) to see your own brain.';
  else { try { text = (await api('/api/graph/note?path=' + encodeURIComponent(n.p))).text; } catch (e) { text = '(could not read this note: ' + e.message + ')'; } }
  if (tok !== B.token) return;
  text = String(text || '').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
  if (text.length > 1400) text = text.slice(0, 1400) + '…';
  const el = V('brPrev'); if (el) el.innerHTML = esc(text).replace(/\[\[([^\]\n|#]+)(?:#[^\]\n|]*)?(?:\|([^\]\n]*))?\]\]/g, (m, t, al) => `<a data-w="${t.trim()}">${al || t}</a>`).replace(/^(#{1,6}) (.+)$/gm, '<b>$2</b>') || '<em>empty note</em>';
}
function closeCard() { B.sel = -1; B.focusNote = -1; V('brCard').hidden = true; if (B.camBack) { B.tZoom = B.camBack.z; B.tOx = B.camBack.x; B.tOy = B.camBack.y; B.camBack = null; } kick(); }
V('brCard').addEventListener('click', e => {
  const b = e.target.closest('[data-n],[data-a],[data-w],[data-tag]'); if (!b) return;
  if (b.dataset.n != null) select(+b.dataset.n, true);
  else if (b.dataset.w != null) { const k = B.notes.findIndex(n => n.t.toLowerCase() === b.dataset.w.toLowerCase()); if (k >= 0) select(k, true); else toast('No note called ' + b.dataset.w, ''); }
  else if (b.dataset.tag != null) { F.tags = { [b.dataset.tag]: 1 }; refilter(); openSide('filter'); }
  else if (b.dataset.a === 'close') closeCard();
  else if (b.dataset.a === 'hood') { const t = B.notes[B.sel].t; F.rules = [{ f: 'title', o: 'is', v: t }, { f: 'linksTo', o: 'is', v: t }, { f: 'linkedFrom', o: 'is', v: t }]; F.match = 'any'; refilter(); B.tab = 'filter'; side.hidden = false; renderSide(); layout(); }
  else if (b.dataset.a === 'code') { const n = B.notes[B.sel]; if (n && window.BFCode) { const sep = B.vault.includes('\\') ? '\\' : '/'; BFCode.openRoot(B.vault).then(() => BFCode.openFile(B.vault.replace(/[\\/]+$/, '') + sep + n.p.replace(/\//g, sep))); go('code'); } }
});

/* ── time travel ── */
function timeLabel() {
  const v = +V('brTimeR').value, t = B.oldest + (B.newest - B.oldest) * v / 1000;
  V('brTimeL').textContent = v >= 1000 ? 'Today · all notes' : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
V('brTimeR').addEventListener('input', () => { const v = +V('brTimeR').value; B.cut = v >= 1000 ? Infinity : B.oldest + (B.newest - B.oldest) * v / 1000; timeLabel(); applyFilter(); renderLeftCounts(); });
V('brTimeBtn').onclick = () => { const t = V('brTime'); t.hidden = !t.hidden; V('brTimeBtn').classList.toggle('on', !t.hidden); if (t.hidden) stopPlay(); };
V('brTimeX').onclick = () => { V('brTime').hidden = true; V('brTimeBtn').classList.remove('on'); stopPlay(); V('brTimeR').value = 1000; V('brTimeR').dispatchEvent(new Event('input')); };
let playT = 0;
function stopPlay() { clearInterval(playT); playT = 0; V('brPlay').textContent = '▶'; }
V('brPlay').onclick = () => {
  if (playT) return stopPlay();
  const r = V('brTimeR'); if (+r.value >= 1000) r.value = 0;
  V('brPlay').textContent = '❚❚';
  playT = setInterval(() => { r.value = Math.min(1000, +r.value + 8); r.dispatchEvent(new Event('input')); if (+r.value >= 1000) stopPlay(); }, 40);
};

/* ── drawing ── */
function sprite(col) {
  let s = B.sprites.get(col); if (s) return s;
  s = document.createElement('canvas'); s.width = s.height = 64; const g = s.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  const [r, gg, b] = hexRgb(col);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, `rgba(${r},${gg},${b},0.95)`); gr.addColorStop(0.35, `rgba(${r},${gg},${b},0.35)`); gr.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); B.sprites.set(col, s); return s;
}
function resize() {
  const r = V('brStage').getBoundingClientRect(); if (!r.width || !r.height) return;
  B.dpr = Math.min(window.devicePixelRatio || 1, 1.5); B.w = r.width; B.h = r.height;
  cv.width = pc.width = Math.round(r.width * B.dpr); cv.height = pc.height = Math.round(r.height * B.dpr);
  cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px';
  B.img = pctx.createImageData(pc.width, pc.height); layout();
}
function kick() { if (!B.raf && view.classList.contains('active') && !document.hidden) B.raf = requestAnimationFrame(frame); }
function frame(ts) {
  B.raf = 0;
  if (!view.classList.contains('active') || !B.part || !B.img) return;
  const T = (ts - B.t0) / 1000, idle = ts - B.lastUser > 3500;
  if (VS.spin && idle && !B.drag && B.sel < 0) B.yaw += 0.0022;
  B.zoom += (B.tZoom - B.zoom) * 0.12; B.ox += (B.tOx - B.ox) * 0.12; B.oy += (B.tOy - B.oy) * 0.12;
  draw(T);
  B.raf = requestAnimationFrame(frame);
}
function draw(T) {
  const W = cv.width, H = cv.height, dpr = B.dpr;
  const cy = Math.cos(B.yaw), sy = Math.sin(B.yaw), cp = Math.cos(B.pitch), sp = Math.sin(B.pitch);
  const scale = Math.min(W / 3.5, H / 4.45) * B.zoom, cx0 = W * 0.5 + B.ox * dpr + (B.leftOn ? 133 * dpr : 0) - (B.sideOn ? 177 * dpr : 0), cy0 = H * 0.47 + B.oy * dpr, fov = 4.2;
  const proj = (x, y, z, o) => { // around a point between the brain and the spine, so it turns on the spot
    x -= 0.05; y += 0.3;
    const x1 = x * cy - z * sy, z1 = x * sy + z * cy, y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp, s = fov / (fov - z2);
    o[0] = cx0 + x1 * s * scale; o[1] = cy0 - y1 * s * scale; o[2] = z2; o[3] = s; return o;
  };
  // the dust, written straight into pixels and added up, so dense parts glow
  const P = B.part, d = B.img.data; d.fill(0);
  const tmp = [0, 0, 0, 0], on = B.on, hideOff = VS.display === 'hide', ha = B.hoverArea, cutT = B.cut === Infinity ? 2 : TL0 + (TL1 - TL0) * (B.newest - B.cut) / (B.newest - B.oldest);
  const anyFilter = B.nOn < B.notes.length;
  for (let i = 0; i < P.n; i++) {
    proj(P.x[i], P.y[i], P.z[i], tmp);
    const X = tmp[0] | 0, Y = tmp[1] | 0; if (X < 0 || Y < 0 || X >= W - 1 || Y >= H - 1) continue;
    const ni = P.note[i];
    let I = P.br[i] * (0.32 + 0.68 * Math.min(1, Math.max(0, (tmp[2] + 1.5) / 2.6))) * (0.72 + 0.28 * Math.sin(T * 1.6 + P.ph[i]));
    if (ni >= 0) { if (!on[ni]) { if (hideOff) continue; I *= 0.18; } else if (ha >= 0 && B.areaOf[ni] === ha) I *= 2; }
    else if (anyFilter) I *= 0.82;
    if (P.t[i] >= 0 && P.t[i] < cutT && cutT < 2) I *= 0.25;
    const big = tmp[3] > 1.06;
    const r = P.r[i] * I, g = P.g[i] * I, b = P.b[i] * I;
    let j = (Y * W + X) * 4; d[j] += r; d[j + 1] += g; d[j + 2] += b; d[j + 3] = 255;
    if (big || dpr > 1.2) { j += 4; d[j] += r * .6; d[j + 1] += g * .6; d[j + 2] += b * .6; d[j + 3] = 255; j += W * 4 - 4; d[j] += r * .6; d[j + 1] += g * .6; d[j + 2] += b * .6; d[j + 3] = 255; }
  }
  pctx.putImageData(B.img, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.filter = 'none';
  const bg = ctx.createRadialGradient(W * 0.5, H * 0.38, 0, W * 0.5, H * 0.45, Math.max(W, H) * 0.8);
  bg.addColorStop(0, VS.look === 'ember' ? '#1a0d0a' : '#0b1430'); bg.addColorStop(0.55, '#050813'); bg.addColorStop(1, '#020308');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'lighter';
  if (VS.glow) { ctx.filter = `blur(${Math.round(7 * dpr)}px)`; ctx.globalAlpha = 0.9; ctx.drawImage(pc, 0, 0); ctx.filter = 'none'; ctx.globalAlpha = 1; }
  ctx.drawImage(pc, 0, 0);

  // notes: where they are on screen
  const N = B.notes.length; if (!B.scr || B.scr.length !== N * 3) B.scr = new Float32Array(N * 3);
  const S = B.scr, pt = [0, 0, 0, 0];
  for (let i = 0; i < N; i++) { proj(B.pos[i][0], B.pos[i][1], B.pos[i][2], pt); S[i * 3] = pt[0]; S[i * 3 + 1] = pt[1]; S[i * 3 + 2] = pt[3]; }
  // focus: bring the chosen note to the middle
  if (B.focusNote >= 0 && B.sel === B.focusNote) { const fx = S[B.sel * 3], fy = S[B.sel * 3 + 1]; B.tOx += (W * 0.5 - fx) / dpr * 0.08; B.tOy += (H * 0.45 - fy) / dpr * 0.08; if (Math.hypot(W * 0.5 - fx, H * 0.45 - fy) < 4) B.focusNote = -1; }
  const hot = B.hover >= 0 ? B.hover : B.sel, near = new Set(); if (hot >= 0) { near.add(hot); B.out[hot].forEach(k => near.add(k)); B.inn[hot].forEach(k => near.add(k)); }
  // links: fibres that bow toward the middle of the brain
  if (VS.links && B.links.length) {
    const mid = [0, 0, 0, 0]; proj(CEN[0], CEN[1] - 0.05, 0, mid);
    ctx.lineWidth = Math.max(0.6, 0.7 * dpr);
    ctx.beginPath();
    let quiet = 0;
    for (const [a, b] of B.links) {
      if (hideOff && (!on[a] || !on[b])) continue;
      if (hot >= 0 && (a === hot || b === hot)) continue;
      if (!(on[a] && on[b])) continue;
      const ax = S[a * 3], ay = S[a * 3 + 1], bx = S[b * 3], by = S[b * 3 + 1];
      const qx = (ax + bx) / 2 * 0.7 + mid[0] * 0.3, qy = (ay + by) / 2 * 0.7 + mid[1] * 0.3;
      ctx.moveTo(ax, ay); ctx.quadraticCurveTo(qx, qy, bx, by); quiet++;
    }
    ctx.strokeStyle = hot >= 0 ? 'rgba(150,180,255,0.05)' : 'rgba(150,185,255,0.13)'; ctx.stroke();
    if (hot >= 0) {
      ctx.lineWidth = Math.max(1, 1.2 * dpr);
      for (const k of near) {
        if (k === hot) continue;
        const ax = S[hot * 3], ay = S[hot * 3 + 1], bx = S[k * 3], by = S[k * 3 + 1];
        const g = ctx.createLinearGradient(ax, ay, bx, by); g.addColorStop(0, areaColor(B.areaOf[hot])); g.addColorStop(1, areaColor(B.areaOf[k]));
        ctx.strokeStyle = g; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo((ax + bx) / 2 * 0.7 + mid[0] * 0.3, (ay + by) / 2 * 0.7 + mid[1] * 0.3, bx, by); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }
  // the spine as a timeline: each note once more at its date
  if (VS.spine) {
    for (let i = 0; i < N; i++) {
      if (!on[i] && (hideOff || B.notes[i].c > B.cut)) continue;
      proj(B.spinePos[i][0], B.spinePos[i][1], B.spinePos[i][2], pt);
      const r = (near.has(i) ? 7 : 3.2) * dpr * pt[3];
      ctx.globalAlpha = on[i] ? (near.has(i) ? 1 : 0.55) : 0.12; ctx.drawImage(sprite(areaColor(B.areaOf[i])), pt[0] - r, pt[1] - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    if (B.cut !== Infinity) { const c = spineAt(cutT); proj(c[0], c[1], c[2], pt); ctx.globalAlpha = 0.9; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2 * dpr; ctx.beginPath(); ctx.ellipse(pt[0], pt[1], 26 * dpr * pt[3], 7 * dpr * pt[3], 0, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1; }
  }
  // the notes themselves
  const ns = VS.node;
  for (let i = 0; i < N; i++) {
    if (!on[i] && hideOff) continue;
    const x = S[i * 3], y = S[i * 3 + 1], s = S[i * 3 + 2];
    let r = (3.2 + Math.sqrt(B.deg[i]) * 1.6) * ns * dpr * s * (0.85 + 0.15 * Math.sin(T * 2.2 + i));
    let a = on[i] ? 1 : 0.16;
    if (hot >= 0 && !near.has(i)) a *= 0.35;
    if (B.hoverArea >= 0) a *= B.areaOf[i] === B.hoverArea ? 1.2 : 0.4;
    if (i === hot) r *= 1.8;
    ctx.globalAlpha = Math.min(1, a); ctx.drawImage(sprite(areaColor(B.areaOf[i])), x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4);
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  if (B.sel >= 0) { const x = S[B.sel * 3], y = S[B.sel * 3 + 1]; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.3 * dpr; ctx.beginPath(); ctx.arc(x, y, (10 + 2 * Math.sin(T * 3)) * dpr, 0, Math.PI * 2); ctx.stroke(); }
  // labels of the areas, pushed out from the brain, with a leader line
  const bc = proj(CEN[0], CEN[1], 0, [0, 0, 0, 0]); drawLabels(proj, bc[0], bc[1]);
}
function drawLabels(proj, cx0, cy0) {
  const box = V('brLabels'), dpr = B.dpr;
  if (!VS.labels) { box.innerHTML = ''; box._k = ''; return; }
  const key = B.areas.map(a => a.name + a.n).join('|') + B.nOn;
  if (box._k !== key) {
    box._k = key;
    const c = B.areas.map(() => 0); B.notes.forEach((n, i) => { if (B.on[i]) c[B.areaOf[i]]++; });
    box.innerHTML = B.areas.map((a, i) => `<button type="button" class="br-lab" data-area="${i}"><i style="background:${a.col};color:${a.col}"></i>${esc(a.name)} <b>${c[i]}</b></button>`).join('') +
      `<span class="br-tl" id="brTlTop"></span><span class="br-tl" id="brTlBot"></span>`;
  }
  const pt = [0, 0, 0, 0];
  ctx.lineWidth = dpr; ctx.strokeStyle = 'rgba(190,210,255,.35)';
  $$('.br-lab', box).forEach(el => {
    const a = B.areas[+el.dataset.area]; if (!a || !a.anchor) return;
    proj(a.anchor[0], a.anchor[1], a.anchor[2], pt);
    const dx = pt[0] - cx0, dy = pt[1] - cy0, L = Math.hypot(dx, dy) || 1, push = 70 * dpr;
    let lx = pt[0] + dx / L * push, ly = pt[1] + dy / L * push * 0.7;
    const front = pt[2] > -0.35;
    ctx.globalAlpha = front ? 0.9 : 0.25; ctx.beginPath(); ctx.moveTo(pt[0], pt[1]); ctx.lineTo(lx, ly); ctx.stroke();
    ctx.fillStyle = a.col; ctx.beginPath(); ctx.arc(pt[0], pt[1], 2.4 * dpr, 0, 6.283); ctx.fill();
    const right = dx >= 0;
    el.style.transform = `translate(${(lx / dpr) - (right ? 0 : el.offsetWidth)}px, ${(ly / dpr) - el.offsetHeight / 2}px)`;
    el.style.opacity = front ? 1 : 0.45; el.classList.toggle('hl', B.hoverArea === +el.dataset.area);
  });
  ctx.globalAlpha = 1;
  if (VS.spine) {
    const top = spineAt(TL0), bot = spineAt(TL1), t1 = V('brTlTop'), t2 = V('brTlBot');
    proj(top[0], top[1], top[2], pt); t1.textContent = monthName(B.newest) + ' · newest'; t1.style.transform = `translate(${pt[0] / dpr + 24}px, ${pt[1] / dpr - 8}px)`; t1.hidden = false;
    proj(bot[0], bot[1], bot[2], pt); t2.textContent = monthName(B.oldest) + ' · oldest'; t2.style.transform = `translate(${pt[0] / dpr + 20}px, ${pt[1] / dpr - 8}px)`; t2.hidden = false;
  } else { const t1 = V('brTlTop'), t2 = V('brTlBot'); if (t1) t1.hidden = true; if (t2) t2.hidden = true; }
}
V('brLabels').addEventListener('click', e => { const b = e.target.closest('[data-area]'); if (!b) return; cycle(F.folders, B.areas[+b.dataset.area].f, e.shiftKey || e.altKey); refilter(); renderSide(); });
V('brLabels').addEventListener('mouseover', e => { const b = e.target.closest('[data-area]'); B.hoverArea = b ? +b.dataset.area : -1; });
V('brLabels').addEventListener('mouseleave', () => { B.hoverArea = -1; });

/* ── mouse ── */
function pick(mx, my) {
  if (!B.scr) return -1; const X = mx * B.dpr, Y = my * B.dpr, hide = VS.display === 'hide'; let best = -1, bd = 14 * B.dpr;
  for (let i = 0; i < B.notes.length; i++) { if (hide && !B.on[i]) continue; const d = Math.hypot(B.scr[i * 3] - X, B.scr[i * 3 + 1] - Y); if (d < bd) { bd = d; best = i; } }
  return best;
}
const tip = V('brTip');
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); B.drag = { x: e.clientX, y: e.clientY, moved: 0, pan: e.button === 2 || e.shiftKey }; B.lastUser = performance.now(); });
cv.addEventListener('pointermove', e => {
  const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
  if (B.drag) {
    const dx = e.clientX - B.drag.x, dy = e.clientY - B.drag.y; B.drag.x = e.clientX; B.drag.y = e.clientY; B.drag.moved += Math.abs(dx) + Math.abs(dy);
    if (B.drag.pan) { B.tOx += dx; B.tOy += dy; B.ox = B.tOx; B.oy = B.tOy; } else { B.yaw += dx * 0.007; B.pitch = Math.max(-1.1, Math.min(1.1, B.pitch + dy * 0.005)); }
    B.lastUser = performance.now(); B.focusNote = -1; tip.hidden = true; return;
  }
  const i = pick(mx, my);
  if (i !== B.hover) { B.hover = i; cv.style.cursor = i >= 0 ? 'pointer' : ''; }
  if (i >= 0) { const n = B.notes[i]; tip.innerHTML = `<b>${esc(n.t)}</b><span>${esc(B.areas[B.areaOf[i]].name)} · ${B.deg[i]} links · ${ago(n.m)}</span>`; tip.hidden = false; tip.style.transform = `translate(${Math.min(mx + 14, B.w - 240)}px, ${my + 14}px)`; }
  else tip.hidden = true;
});
cv.addEventListener('pointerup', e => {
  const d = B.drag; B.drag = null; if (!d || d.moved > 5) return;
  const r = cv.getBoundingClientRect(), i = pick(e.clientX - r.left, e.clientY - r.top);
  if (i >= 0) select(i, false); else if (B.sel >= 0) closeCard();
});
cv.addEventListener('pointerleave', () => { B.hover = -1; tip.hidden = true; });
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => { e.preventDefault(); B.tZoom = Math.max(0.45, Math.min(5, B.tZoom * Math.exp(-e.deltaY * 0.0012))); B.lastUser = performance.now(); }, { passive: false });
cv.addEventListener('dblclick', () => resetCam());
function resetCam() { B.yaw = -0.5; B.pitch = 0.12; B.tZoom = 1; B.tOx = 0; B.tOy = 0; B.focusNote = -1; B.camBack = null; }
V('brReset').onclick = resetCam;
V('brShot').onclick = () => cv.toBlob(b => { if (!b) return; const a = h('a', { href: URL.createObjectURL(b), download: 'brain-' + new Date().toISOString().slice(0, 10) + '.png' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); });

/* ── vault ── */
async function loadVault() {
  const my = ++B.token; V('brLoad').hidden = false;
  let raw = null;
  try {
    const cfg = await api('/api/graph/config');
    B.vault = cfg.exists ? cfg.vault : '';
    if (B.vault) { raw = await api('/api/graph'); if (!raw.nodes.length) { toast('No .md notes in that folder: showing the demo', 'bad'); B.vault = ''; raw = null; } }
  } catch (e) { toast('Brain: ' + e.message, 'bad'); }
  if (my !== B.token) return;
  if (!raw) raw = window.BFGraph && BFGraph.demoData ? BFGraph.demoData() : { nodes: [], links: [], tags: [], demo: true };
  V('brLoad').hidden = true; load(raw);
}
async function pickVault() {
  let d;
  if (window.BFCode && BFCode.pickFolder) d = await BFCode.pickFolder(B.vault || undefined, 'Choose your Obsidian vault');
  else d = prompt('Path of your Obsidian vault', B.vault || '');
  if (d == null || d === '') return;
  try { await api('/api/graph/config', { method: 'PUT', body: { vault: d } }); } catch (e) { toast(e.message, 'bad'); return; }
  loadVault();
}

/* ── lifecycle ── */
new ResizeObserver(() => resize()).observe(V('brStage'));
document.addEventListener('visibilitychange', () => kick());
function enter() {
  if (!B.entered) { B.entered = true; requestAnimationFrame(() => { resize(); loadVault(); }); }
  else requestAnimationFrame(() => { resize(); readAccent(); kick(); });
}
const _go = go;
go = function (v) { const r = _go.apply(this, arguments); navBtn.classList.toggle('active', v === 'brain'); if (v === 'brain') enter(); return r; };
document.addEventListener('keydown', e => {
  if (S.view !== 'brain' || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  if (e.key === '/' || (e.ctrlKey && e.key.toLowerCase() === 'f')) { e.preventDefault(); q.focus(); }
  else if (e.key === 'Escape' && B.sel >= 0) closeCard();
});
const prevExtra = window.BFPaletteExtra;
window.BFPaletteExtra = () => {
  const it = prevExtra ? prevExtra() : [];
  it.push({ g: 'Brain', label: 'Brain: Open your second brain', run: () => go('brain') }, { g: 'Brain', label: 'Brain: Filter notes…', run: () => { go('brain'); if (side.hidden) openSide('filter'); } });
  return it;
};
if (location.hash === '#brain') setTimeout(() => go('brain'), 0);
window.BFBrain = { B, F, VS, load, loadVault, applyFilter };
})();

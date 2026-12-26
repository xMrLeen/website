// Die Lagerfeuer-Szene: reine Pixelgrafik aus Code, keine Bilddateien.
// Das Feuer ist die Statusanzeige. Aus = kalte Asche, Start = es fängt an zu brennen,
// online = es lodert, und wer gerade spielt, sitzt daneben.
const PX = 4; // ein Szenen-Pixel = 4 Bildschirm-Pixel

const rgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const pack = ([r, g, b]) => (255 << 24) | (b << 16) | (g << 8) | r;
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash(text) {
  let h = 2166136261;
  for (const c of String(text)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return h >>> 0;
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

const SKY = ['#0e1024', '#141733', '#1c1f45', '#282853', '#3a3160', '#4e3a68'].map(rgb);
const FAR = rgb('#241f42');
const MID = rgb('#19172f');
const TREE = rgb('#100f20');
const TREE_LIT = rgb('#4a2f2c');
const GROUND = rgb('#17152a');
const GROUND_LIT = rgb('#7a4630');
const FLAME = ['#3b1d23', '#7c2a22', '#b8401f', '#e8743b', '#f6a144', '#fbd06b', '#fff3c4'].map((c) => pack(rgb(c)));

const FW = 25;
const FH = 34;

class Fire {
  constructor() { this.heat = new Float32Array(FW * FH); }
  step(power) {
    const h = this.heat;
    const mid = (FW - 1) / 2;
    const width = 2 + power * 7;
    for (let x = 0; x < FW; x++) {
      const d = Math.abs(x - mid) / width;
      h[(FH - 1) * FW + x] = d < 1 && power > 0 ? (1 - d * d) * (0.72 + Math.random() * 0.4) * (0.45 + power * 0.6) : 0;
    }
    const cool = 0.019 + (1 - power) * 0.085;
    for (let y = 0; y < FH - 1; y++) {
      for (let x = 0; x < FW; x++) {
        const from = x + Math.floor(Math.random() * 3) - 1;
        const v = from >= 0 && from < FW ? h[(y + 1) * FW + from] : 0;
        const edge = Math.abs(x - mid) / mid;
        h[y * FW + x] = Math.max(0, v - Math.random() * cool * 2 - edge * 0.012);
      }
    }
  }
}

function disc(set, cx, cy, r, color) {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + 1) set(cx + x, cy + y, color);
}

function pine(set, x, base, h, color) {
  for (let i = 0; i < h; i++) {
    const tier = i % 5;
    const w = Math.round((i / h) * (h * 0.24)) + (tier > 2 ? 1 : 0);
    for (let k = -w; k <= w; k++) set(x + k, base - h + i, color);
  }
  for (let i = 0; i < 3; i++) set(x, base + i, color);
}

// 9 x 11 Pixel, sitzend, Blick zum Feuer (nach rechts). H Haar, S Haut, A Auge, K Kleidung, D dunkle Kleidung, B Beine
const FIGURE = [
  '..HHHHH..',
  '..HHHHHH.',
  '..HHSSAS.',
  '..HSSSSS.',
  '...SSSS..',
  '..KKKKK..',
  '.KKKKKKK.',
  '.KDKKKSS.',
  '.KDKKKBBB',
  '.DDDDBBBB',
  '..DDDDBB.',
];
const HAIR = ['#2b1d16', '#5a3520', '#a8763e', '#d9b36a', '#7a2f22', '#34344a', '#c9c4bd'];
const SKIN = ['#f0c9a4', '#d9a37a', '#b27a52', '#8a5638', '#5f3a27'];
const CLOTH = ['#4c7dd9', '#5b9c56', '#b04a4a', '#8c62b8', '#d2933a', '#3f9c96', '#c2658f', '#7d8597'];

export function look(name) {
  const h = hash(name);
  return { hair: HAIR[h % HAIR.length], skin: SKIN[(h >>> 4) % SKIN.length], cloth: CLOTH[(h >>> 9) % CLOTH.length] };
}

export class Scene {
  constructor(canvas, { seed = 7, camp = false, at = 0.5 } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.seed = seed;
    this.at = at; // wo das Feuer steht, 0 = links, 1 = rechts
    this.camp = camp; // Übersicht mit einem Feuer je Server
    this.power = 0;
    this.target = 0;
    this.players = [];
    this.fires = [];
    this.sparks = [];
    this.main = new Fire();
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.observer = new ResizeObserver(() => { this.resize(); });
    this.observer.observe(canvas.parentElement);
    this.resize();
    this.timer = setInterval(() => { if (!document.hidden) this.tick(); }, 90);
  }

  destroy() { clearInterval(this.timer); this.observer.disconnect(); }

  set({ power = 0, players = [], fires = [] }) {
    this.target = power;
    this.players = players;
    const old = new Map(this.fires.map((f) => [f.id, f]));
    this.fires = fires.map((f) => ({ ...f, fire: (old.get(f.id) || {}).fire || new Fire() }));
    if (this.still) { this.power = power; for (let i = 0; i < 40; i++) this.main.step(this.power); this.draw(); }
  }

  resize() {
    const box = this.canvas.parentElement.getBoundingClientRect();
    const w = Math.max(60, Math.ceil(box.width / PX));
    const h = Math.max(40, Math.ceil(box.height / PX));
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.canvas.width = w; this.canvas.height = h;
    this.canvas.style.width = `${w * PX}px`;
    this.canvas.style.height = `${h * PX}px`;
    this.frame = this.ctx.createImageData(w, h);
    this.px = new Uint32Array(this.frame.data.buffer);
    this.paintLand();
    this.draw();
  }

  /** Landschaft einmal dunkel und einmal vom Feuer beleuchtet vorzeichnen. */
  paintLand() {
    const { w, h } = this;
    const rand = rng(this.seed);
    this.dark = new Uint32Array(w * h);
    this.lit = new Uint32Array(w * h);
    this.ground = Math.round(h * (this.camp ? 0.62 : 0.68));
    const both = (x, y, c, l = c) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      this.dark[y * w + x] = pack(c);
      this.lit[y * w + x] = pack(l);
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const t = Math.min(0.999, y / this.ground) * (SKY.length - 1);
        const i = Math.floor(t);
        const c = t - i > BAYER[(y & 3) * 4 + (x & 3)] ? SKY[i + 1] : SKY[i];
        both(x, y, c, mix(c, rgb('#5b3a55'), 0.35));
      }
    }
    for (let i = 0; i < (w * this.ground) / 130; i++) {
      const y = Math.floor(rand() ** 1.6 * this.ground * 0.8);
      both(Math.floor(rand() * w), y, mix(SKY[1], [235, 230, 255], 0.25 + rand() * 0.7));
    }
    const mx = Math.round(w * 0.72);
    const my = Math.round(h * (w < 120 ? 0.34 : 0.2));
    disc((x, y, c) => both(x, y, c), mx, my, 6, rgb('#e9e2f5'));
    for (const [x, y, r] of [[-2, -1, 1], [2, 2, 1], [3, -3, 0]]) disc((a, b, c) => both(a, b, c), mx + x, my + y, r, rgb('#c5bcdc'));

    const ridge = (base, amp, color, lit, s) => {
      const r = rng(this.seed * 31 + s);
      const p = [r() * 9, r() * 9, r() * 9];
      for (let x = 0; x < w; x++) {
        const u = x / 26;
        const top = Math.round(base - amp * (0.5 + 0.3 * Math.sin(u * 0.7 + p[0]) + 0.16 * Math.sin(u * 1.9 + p[1]) + 0.08 * Math.sin(u * 4.3 + p[2])));
        for (let y = top; y < this.ground + 2; y++) both(x, y, color, lit);
      }
    };
    ridge(this.ground, h * 0.34, FAR, mix(FAR, TREE_LIT, 0.25), 1);
    ridge(this.ground, h * 0.17, MID, mix(MID, TREE_LIT, 0.45), 2);

    const gap = this.camp ? 0 : 34;
    for (let x = -4; x < w + 6; x += 3 + Math.floor(rand() * 6)) {
      const dist = Math.abs(x - w * this.at);
      const grow = Math.min(1, Math.max(0, (dist - gap) / 60));
      const size = Math.round((this.camp ? 6 : 8) + grow * (h * (this.camp ? 0.16 : 0.42)) * (0.6 + rand() * 0.55));
      if (dist < gap - 10) continue;
      const c = mix(TREE, MID, rand() * 0.5);
      pine((a, b, k) => both(a, b, k, mix(TREE_LIT, k, 0.35)), x, this.ground + 1, size, c);
    }
    for (let y = this.ground; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const n = rand();
        const c = mix(GROUND, n > 0.93 ? rgb('#2b2745') : TREE, n > 0.93 ? 0.8 : ((y - this.ground) / (h - this.ground)) * 0.5);
        both(x, y, c, mix(n > 0.9 ? rgb('#a8623a') : GROUND_LIT, TREE, ((y - this.ground) / (h - this.ground)) * 0.35));
      }
    }
  }

  tick() {
    this.power += (this.target - this.power) * (this.target < this.power ? 0.06 : 0.12);
    if (this.power < 0.004) this.power = 0;
    if (this.still) return;
    if (this.camp) for (const f of this.fires) f.fire.step(0.5 + Math.min(1, f.players / 8) * 0.4);
    else this.main.step(this.power);
    if (!this.camp && this.power > 0.25 && Math.random() < this.power * 0.5) {
      this.sparks.push({ x: this.w * this.at + (Math.random() - 0.5) * 10, y: this.ground - 12, vx: (Math.random() - 0.5) * 0.5, life: 1 });
    }
    this.sparks = this.sparks.filter((s) => {
      s.y -= 0.9 + Math.random() * 0.5; s.x += s.vx + Math.sin(s.y * 0.4) * 0.3; s.life -= 0.035;
      return s.life > 0 && s.y > 0;
    });
    this.draw();
  }

  light(sources) {
    const { w, h, px, dark, lit } = this;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let l = 0;
        for (const s of sources) {
          const dx = x - s.x;
          const dy = (y - s.y) * (y > s.y ? 2.4 : 1.25);
          const v = 1 - Math.sqrt(dx * dx + dy * dy) / s.r;
          if (v > l) l = v;
        }
        const i = y * w + x;
        const steps = l * 1.5;
        px[i] = steps > BAYER[(y & 3) * 4 + (x & 3)] ? lit[i] : dark[i];
      }
    }
  }

  put(x, y, c) {
    x = Math.round(x); y = Math.round(y);
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = c;
  }

  flames(fire, cx, base, scale = 1) {
    for (let y = 0; y < FH; y++) {
      for (let x = 0; x < FW; x++) {
        const v = fire.heat[y * FW + x];
        if (v < 0.09) continue;
        const c = FLAME[Math.min(FLAME.length - 1, Math.floor(v * FLAME.length))];
        this.put(cx + (x - (FW - 1) / 2) * scale, base - (FH - 1 - y) * scale, c);
      }
    }
  }

  draw() {
    if (this.camp) this.drawCamp(); else this.drawFire();
    this.ctx.putImageData(this.frame, 0, 0);
  }

  drawFire() {
    const cx = Math.round(this.w * this.at);
    const base = this.ground + 6;
    const flick = this.still ? 0 : Math.random() * 3;
    this.light(this.power > 0.02 ? [{ x: cx, y: base - 6, r: 14 + this.power * 74 + flick }] : []);

    const stone = pack(rgb('#3a3650'));
    const stoneLit = pack(rgb('#8d6a5c'));
    for (let i = -11; i <= 11; i++) {
      const y = base + 3 + Math.round(Math.sqrt(Math.max(0, 1 - (i / 11.5) ** 2)) * 2);
      if (((i + 11) % 4) !== 3) { this.put(cx + i, y, this.power > 0.1 ? stoneLit : stone); this.put(cx + i, y + 1, stone); }
    }
    const wood = pack(rgb(this.power > 0.1 ? '#6e3d24' : '#3b2b33'));
    const woodHi = pack(rgb(this.power > 0.1 ? '#a55d30' : '#4d3a42'));
    for (let i = -9; i <= 9; i++) {
      const s = Math.round(i / 4.5);
      this.put(cx + i, base + s, woodHi); this.put(cx + i, base + s + 1, wood); this.put(cx + i, base + s + 2, wood);
      this.put(cx + i, base - s, woodHi); this.put(cx + i, base - s + 1, wood); this.put(cx + i, base - s + 2, wood);
    }
    if (this.power < 0.05) for (const [x, y] of [[-3, 0], [1, 1], [4, 0], [-1, 2]]) this.put(cx + x, base + y, pack(rgb('#6f6a80')));
    this.flames(this.main, cx, base + 1);
    for (const s of this.sparks) this.put(s.x, s.y, s.life > 0.5 ? FLAME[5] : FLAME[3]);
    this.seats().forEach((s) => this.figure(s));
  }

  /** Sitzplätze abwechselnd links und rechts vom Feuer. */
  seats() {
    const cx = Math.round(this.w * this.at);
    const room = Math.max(1, Math.floor((this.w / 2 - 24) / 17));
    return this.players.slice(0, Math.min(8, room * 2)).map((name, i) => {
      const side = i % 2 ? 1 : -1;
      const n = Math.floor(i / 2);
      return { name, side, x: cx + side * (23 + n * 17), y: this.ground + 9 + (n % 2 ? -2 : 1) };
    });
  }

  figure({ name, side, x, y }) {
    const l = look(name);
    const warm = (hex, t) => pack(mix(rgb(hex), [255, 170, 90], t));
    const cold = (hex) => pack(mix(rgb(hex), rgb('#17152a'), 0.35));
    FIGURE.forEach((row, ry) => {
      [...row].forEach((ch, rx) => {
        if (ch === '.') return;
        const near = rx >= 5;
        const hex = { H: l.hair, S: l.skin, A: '#1b1420', K: l.cloth, D: l.cloth, B: '#33304a' }[ch];
        const c = ch === 'A' ? pack(rgb(hex)) : ch === 'D' ? pack(mix(rgb(hex), rgb('#17152a'), 0.55)) : near ? warm(hex, 0.16) : cold(hex);
        this.put(x + (side < 0 ? rx - 4 : 4 - rx), y - 10 + ry, c);
      });
    });
  }

  /** Beschriftung für die Oberfläche, in Prozent der Szene. */
  labels() {
    return this.seats().map((s) => ({ name: s.name, left: (s.x / this.w) * 100, top: ((s.y - 14) / this.h) * 100 }));
  }

  campSpots() {
    const r = rng(41);
    const n = Math.min(this.fires.length, 40);
    return this.fires.slice(0, n).map((f, i) => ({
      ...f,
      x: Math.round(this.w * ((i + 0.5 + (r() - 0.5) * 0.5) / n)),
      y: this.ground + 4 + Math.round(r() * Math.max(2, this.h - this.ground - 14)),
    }));
  }

  drawCamp() {
    const spots = this.campSpots();
    this.light(spots.map((s) => ({ x: s.x, y: s.y - 2, r: 13 + Math.min(8, s.players) * 2 + (this.still ? 0 : Math.random() * 1.6) })));
    const wood = pack(rgb('#6e3d24'));
    for (const s of spots.sort((a, b) => a.y - b.y)) {
      for (let i = -3; i <= 3; i++) { this.put(s.x + i, s.y + 1, wood); this.put(s.x + i, s.y + 2, wood); }
      this.flames(s.fire, s.x, s.y + 1, 0.55);
    }
  }
}

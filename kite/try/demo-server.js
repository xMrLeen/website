/* The pretend Kite server of the live demo. The page around it is the real Kite (see make-kite.js); this file stands in for the
   program that normally runs on your PC: it answers /api/…, the terminals, the Helper, calls and PC control, all inside the
   browser. No AI, no network, nothing kept: localStorage is a copy in memory. Commands and scripts: demo-core.js (try-core.js).
   Speech: the browser's own recognition and voice, only after you agreed. The page itself never gets any sound. */
'use strict';
(() => {
  /* ── nothing stays behind: storage in memory ── */
  const memory = () => {
    const m = new Map();
    const api = { getItem: k => (m.has(String(k)) ? m.get(String(k)) : null), setItem: (k, v) => { m.set(String(k), String(v)); }, removeItem: k => { m.delete(String(k)); }, clear: () => m.clear(), key: i => [...m.keys()][i] ?? null };
    return new Proxy(api, {
      get: (t, k) => k === 'length' ? m.size : k in t ? t[k] : typeof k === 'string' && m.has(k) ? m.get(k) : undefined,
      set: (t, k, v) => { m.set(String(k), String(v)); return true; }, deleteProperty: (t, k) => { m.delete(String(k)); return true; },
      has: (t, k) => k in t || m.has(k), ownKeys: () => [...m.keys()], getOwnPropertyDescriptor: (t, k) => m.has(k) ? { value: m.get(k), writable: true, enumerable: true, configurable: true } : undefined,
    });
  };
  for (const name of ['localStorage', 'sessionStorage']) try { Object.defineProperty(window, name, { value: memory(), configurable: true }); } catch {}
  localStorage.setItem('kiteCall', JSON.stringify({ ear: false, sounds: true }));
  localStorage.setItem('bfMicFound', JSON.stringify({ id: 'demo', label: 'Your browser' }));
  if (!location.hash) history.replaceState(null, '', '#terminals'); // the terminals first: something is going on there
  localStorage.setItem('bfIns', '0');
  localStorage.setItem('bfCode', JSON.stringify({ root: 'C:\\rocket-app', tabs: ['C:\\rocket-app\\README.md', 'C:\\rocket-app\\src\\launch.js'], cur: 'C:\\rocket-app\\src\\launch.js', open: ['C:\\rocket-app\\src'], side: false }));
  if (navigator.serviceWorker) try { navigator.serviceWorker.register = () => Promise.reject(new Error('not in the demo')); } catch {}

  const { project, AGENTS } = window.TryCore;
  const disk = project();
  const ROOT = 'C:\\rocket-app', now = Date.now, T0 = now(), H = 36e5, DAY = 24 * H;
  const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const german = s => /\b(ich|du|mach\w*|öffne|starte?|bitte|der|die|das|und|ist|hallo|wie|was|kannst|zeig\w*|geh|ein|eine|mir|zu|auf)\b/i.test(s);
  const DEMO = 'This is the live demo, so that does nothing here. The real Kite can do it.';
  const no = (code, error) => { const e = new Error(error); e.code = code; throw e; };

  /* ── sockets that end inside this page ── */
  const pages = new Set(); // open /ws connections
  class Socket extends EventTarget {
    constructor(url) {
      super();
      this.url = String(url); this.readyState = 0; this.bufferedAmount = 0; this.binaryType = 'blob';
      const path = new URL(this.url).pathname;
      setTimeout(() => { if (this.readyState) return; this.readyState = 1; this.emit('open', {}); (path === '/ws' ? mainLine : path === '/ws/call' ? callLine : () => {})(this); }, 60);
    }
    emit(type, props) { const e = Object.assign(new Event(type), props); if (this['on' + type]) this['on' + type](e); this.dispatchEvent(e); }
    push(m) { setTimeout(() => { if (this.readyState === 1) this.emit('message', { data: JSON.stringify(m) }); }, 0); }
    send(d) { if (this.readyState === 1 && this.take) { const m = typeof d === 'string' ? JSON.parse(d) : null; setTimeout(() => this.take(m), 0); } }
    close(code = 1000) { if (this.readyState > 1) return; this.readyState = 3; pages.delete(this); if (this.gone) this.gone(); setTimeout(() => this.emit('close', { code, reason: '', wasClean: true }), 0); }
  }
  Object.assign(Socket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  window.WebSocket = Socket;
  const tell = m => { for (const p of pages) p.push(m); };

  /* ── terminals ── */
  const terms = new Map();
  let tabs = [{ id: 'main', name: 'Workspace 1', layout: 'auto' }];
  const COLOR = { bad: 31, ok: 32, dim: 90, key: 96 };
  const paint = (s, look) => (COLOR[look] ? `\x1b[${COLOR[look]}m${s}\x1b[0m` : s).replace(/\n/g, '\r\n');
  const PRESETS = [
    { id: 'shell', name: 'Shell', cmd: '', desc: 'A pretend PowerShell', color: '#3A3A3E', glyph: '›_', logo: 'logos/shell.svg' },
    { id: 'claude', name: 'Claude Code', cmd: 'claude --permission-mode auto', desc: 'Demo version, no AI', color: '#D97757', glyph: 'C', logo: 'logos/claude.svg' },
    { id: 'codex', name: 'Codex CLI', cmd: 'codex', desc: 'Demo version, no AI', color: '#10A37F', glyph: 'O', logo: 'logos/codex.svg' },
    { id: 'gemini', name: 'Gemini CLI', cmd: 'gemini', desc: 'Demo version, no AI', color: '#7F9DC0', glyph: 'G', logo: 'logos/gemini.svg' },
    { id: 'aider', name: 'Aider', cmd: 'aider', desc: 'Demo version, no AI', color: '#72BC8F', glyph: 'A', logo: 'logos/aider.svg' },
    { id: 'opencode', name: 'OpenCode', cmd: 'opencode', desc: 'Demo version, no AI', color: '#EAC26B', glyph: 'oc', logo: 'logos/opencode.svg' },
    { id: 'custom', name: 'Custom command', cmd: null, desc: 'Run a command of the pretend shell', color: '#3A3A3E', glyph: '$' },
  ];
  const STOP = Symbol('stopped');
  class Term {
    constructor(o) {
      const p = PRESETS.find(x => x.id === o.preset) || PRESETS[0];
      Object.assign(this, { id: hex(4), preset: p.id, name: String(o.name || (p.id === 'custom' ? o.cmd || 'Custom' : p.name)).slice(0, 60), cmd: p.id === 'custom' ? String(o.cmd || '') : p.cmd, model: ['claude', 'codex'].includes(p.id) ? String(o.model || '') : '',
        tab: tabs.some(t => t.id === o.tab) ? o.tab : tabs[0].id, lead: o.lead || '', cols: o.cols || 100, rows: o.rows || 30, created: now(), status: 'running', exitCode: null,
        buf: '', off: 0, dir: '', line: '', at: 0, past: [], pos: 0, agent: '', job: null, menu: null, queue: [], easy: !!o.easy, last: 0 });
      if (o.hello) this.out(paint(o.hello, 'dim') + '\r\n\r\n');
      this.out(this.prompt());
      setTimeout(async () => {
        if (this.cmd) for (const c of this.cmd + '\r') { if (this.status !== 'running') return; this.input(c); await wait(12); }
        if (o.task) { await wait(500); this.submit(o.task); }
      }, 300);
    }
    out(d) { this.buf = (this.buf + d).slice(-200000); this.off += d.length; this.last = now(); tell({ t: 'out', id: this.id, d, o: this.off }); }
    prompt() { return this.agent ? '\x1b[90m>\x1b[0m ' : `PS ${ROOT}${this.dir ? '\\' + this.dir.replace(/\//g, '\\') : ''}> `; }
    say(s = '', look) { this.out((this.busy ? '\r\x1b[2K' : '') + paint(s, look) + '\r\n' + (this.busy ? this.busy() : '')); }
    meta() { return { id: this.id, name: this.name, preset: this.preset, tab: this.tab, accounts: {}, cwd: ROOT + (this.dir ? '\\' + this.dir.replace(/\//g, '\\') : ''), status: this.status, exitCode: this.exitCode, created: this.created, mode: 'native', cols: this.cols, rows: this.rows, model: this.model || undefined, lead: this.lead || undefined, off: this.off }; }

    /* keys, as a real terminal sends them */
    input(d) {
      if (this.status !== 'running') return;
      for (const [k] of String(d).matchAll(/\x1b\[200~|\x1b\[201~|\x1b\[[0-9;]*[A-Za-z~]|\x1bO.|[\s\S]/gu)) this.key(k);
    }
    key(k) {
      if (k === '\x1b[200~') { this.paste = true; return; }
      if (k === '\x1b[201~') { this.paste = false; return; }
      if (this.menu) return this.pick(k);
      if (k === '\x03' || (k === '\x1b' && this.agent)) { if (this.job) this.cancel(); else if (k === '\x03') { this.out('^C\r\n'); this.fresh(); } return; }
      if (k === '\r' || (k === '\n' && !this.paste)) { const text = this.line; this.line = ''; this.at = 0; if (this.job) { if (text.trim()) this.queue.push(text); return; } this.out('\r\n'); return this.submit(text, true); }
      if (k === '\n') k = ' ';
      if (k === '\x7f' || k === '\b') { if (this.at) { this.line = this.line.slice(0, this.at - 1) + this.line.slice(this.at); this.at--; } }
      else if (k === '\x1b[A' || k === '\x1b[B') { if (!this.past.length) return; this.pos = Math.max(0, Math.min(this.past.length, this.pos + (k.endsWith('A') ? -1 : 1))); this.line = this.past[this.pos] || ''; this.at = this.line.length; }
      else if (k === '\x1b[D') this.at = Math.max(0, this.at - 1); else if (k === '\x1b[C') this.at = Math.min(this.line.length, this.at + 1);
      else if (k === '\x1b[H') this.at = 0; else if (k === '\x1b[F') this.at = this.line.length;
      else if (k === '\x0c') { this.out('\x1b[2J\x1b[3J\x1b[H'); }
      else if (k === '\t') { if (!this.agent) { this.line = disk.complete(this.dir, this.line); this.at = this.line.length; } }
      else if (k < ' ' || k[0] === '\x1b') return;
      else { this.line = this.line.slice(0, this.at) + k + this.line.slice(this.at); this.at += k.length; if (!this.job && this.at === this.line.length) return this.out(this.agent ? k : `\x1b[93m${k}\x1b[0m`); }
      if (!this.job) this.redraw();
    }
    redraw() { const back = this.line.length - this.at; this.out('\r\x1b[2K' + this.prompt() + (this.agent ? this.line : `\x1b[93m${this.line}\x1b[0m`) + (back ? `\x1b[${back}D` : '')); }
    fresh() { this.line = ''; this.at = 0; this.out(this.prompt()); }
    submit(text, typed) {
      const line = text.trim();
      if (this.job) { if (line) this.queue.push(line); return; }
      if (!typed) this.out(line + '\r\n');
      if (!line) return this.fresh();
      if (this.past[this.past.length - 1] !== line) this.past.push(line);
      this.pos = this.past.length;
      if (this.agent) return /^\/?(exit|quit)$/i.test(line) ? (this.agent = '', this.say('Back in the shell.', 'dim'), this.fresh()) : this.work(line);
      const r = disk.run(this.dir, line === 'aider' ? 'opencode' : line.replace(/\s--(permission-mode|model)\s+\S+/g, ''));
      if (r.exit) return this.exit(0);
      if (r.clear) this.out('\x1b[2J\x1b[3J\x1b[H');
      for (const [s, look] of r.out) this.say(s, look);
      if (r.cwd != null) this.dir = r.cwd;
      if (r.agent) {
        this.agent = r.agent;
        this.say(); this.say(`* ${line === 'aider' ? 'Aider' : AGENTS[r.agent]}, demo version`, 'key');
        this.say('  No AI here: every task plays a script.', 'dim'); this.say('  Try: fix the countdown', 'dim'); this.say();
        return r.task ? this.submit(r.task) : this.fresh();
      }
      if (r.steps) return this.run(async s => { await s.play(r.steps); if (r.forever) await s.hold(); if (r.end === 'error') this.say('fatal: the build failed', 'bad'); });
      this.fresh();
    }

    /* something that takes time; Ctrl+C or Esc stops it */
    async run(work, agent) {
      const mine = this.job = { stop: null }, t0 = now();
      const sleep = ms => new Promise((ok, bad) => { mine.stop = () => bad(STOP); setTimeout(() => this.job === mine && ok(), ms); });
      let spin = 0;
      if (agent) {
        const marks = '·✢✳✶✻✽';
        this.busy = () => paint(`${marks[spin % marks.length]} Working… (${Math.round((now() - t0) / 1000)}s · esc to interrupt)`.slice(0, this.cols - 1), 'dim');
        this.out(this.busy());
        mine.tick = setInterval(() => { spin++; if (this.busy) this.out('\r\x1b[2K' + this.busy()); }, 240);
      }
      const quiet = () => { if (this.busy) this.out('\r\x1b[2K'); this.busy = null; };
      try {
        await work({ sleep, play: async steps => { for (const [ms, s, look] of steps) { await sleep(ms); this.say(s, look); } }, hold: () => new Promise((_, bad) => { mine.stop = () => bad(STOP); }),
          ask: q => { const b = this.busy; quiet(); return new Promise((ok, bad) => { mine.stop = () => bad(STOP); this.menu = { q, sel: 0, done: a => { this.menu = null; if (a !== 2 && b) { this.busy = b; this.out(b()); } ok(a); } }; this.drawMenu(); }); } });
      } catch (e) { if (e !== STOP) console.error(e); clearInterval(mine.tick); return; }
      clearInterval(mine.tick);
      if (this.job !== mine) return;
      quiet(); this.job = null; this.out('\r\n'); this.fresh();
      if (this.queue.length) this.submit(this.queue.shift());
    }
    cancel() {
      const j = this.job; if (!j) return;
      clearInterval(j.tick); if (this.busy) this.out('\r\x1b[2K'); this.busy = null; this.job = null; this.menu = null; this.queue = [];
      if (j.stop) j.stop();
      this.out(paint(this.agent ? 'Interrupted. What should it do instead?' : '^C', 'dim') + '\r\n'); this.fresh();
    }

    /* the question of an agent, laid out like the real ones, so Kite recognises it */
    drawMenu(again) {
      const { q, sel } = this.menu, opts = ['Yes', 'Yes, and don’t ask again', 'No, tell it what to do (esc)'];
      const rows = [' Shell command', '', '   ' + q.command, '', ' Do you want to proceed?', ...opts.map((o, i) => ` ${i === sel ? '❯' : ' '} ${i + 1}. ${o}`)];
      this.out((again ? `\x1b[${rows.length - 1}A\r\x1b[0J` : '') + rows.map((r, i) => i >= 5 && i - 5 === sel ? `\x1b[96m${r}\x1b[0m` : r).join('\r\n'));
    }
    pick(k) {
      const m = this.menu;
      if (k === '\x1b[A' || k === '\x1b[B') { m.sel = Math.max(0, Math.min(2, m.sel + (k.endsWith('A') ? -1 : 1))); return this.drawMenu(true); }
      const a = k === '\r' ? m.sel : k === '\x1b' ? 2 : k === '\x03' ? 2 : /^[123]$/.test(k) ? k - 1 : -1;
      if (a < 0) return;
      this.out('\x1b[7A\r\x1b[0J'); m.done(a);
    }
    work(task) {
      const plan = disk.plan(task);
      this.task = task; this.result = '';
      return this.run(async s => {
        for (const [ms, text] of plan.steps) { await s.sleep(ms * 1.4); this.say('● ' + text); }
        if (plan.apply) plan.apply();
        await s.sleep(500);
        const a = this.easy || this.always ? 0 : await s.ask(plan.ask);
        if (a === 1) this.always = true;
        if (a < 2) { this.say(`● Shell(${plan.ask.command})`); await s.play(plan.ask.steps.map(([ms, t, look]) => [ms, '  ' + t, look])); if (plan.after) plan.after(); await s.sleep(600); }
        this.result = a < 2 ? plan.done : plan.apply ? 'I left the command out. ' + plan.done : 'Then I change nothing.';
        this.say('● ' + this.result);
        if (this.finished) this.finished(this.result);
      }, true);
    }
    exit(code) { this.cancelQuiet(); this.status = 'exited'; this.exitCode = code; tell({ t: 'exit', id: this.id, code }); }
    cancelQuiet() { const j = this.job; this.job = null; this.busy = null; this.menu = null; if (j) { clearInterval(j.tick); if (j.stop) j.stop(); } }
  }
  const open = o => { if (terms.size >= 24) throw new Error('Terminal limit reached (24)'); const t = new Term(o); terms.set(t.id, t); tell({ t: 'created', meta: t.meta(), req: o.req || null }); return t; };
  const closeTerm = t => { t.cancelQuiet(); t.status = 'exited'; terms.delete(t.id); tell({ t: 'closed', id: t.id }); };
  const showTabs = more => tell({ t: 'tabs', tabs: tabs.map(t => ({ ...t })), ...more });
  const addTab = name => { const n = { id: hex(4), name: String(name || 'Workspace ' + (tabs.length + 1)).slice(0, 40), layout: 'auto' }; tabs.push(n); showTabs({ created: n.id, req: null }); return n.id; };

  function mainLine(ws) {
    pages.add(ws);
    ws.push({ t: 'hello', terms: [...terms.values()].map(t => t.meta()), tabs, accounts: ACCOUNTS, ptyMode: 'native', delta: [] });
    for (const t of terms.values()) if (t.buf) ws.push({ t: 'replay', id: t.id, d: t.buf, o: t.off });
    ws.push({ t: 'presence', online: ['demo00000001'] });
    ws.take = m => {
      if (!m) return;
      const t = m.id && terms.get(m.id), tab = tabs.find(x => x.id === m.tab);
      switch (m.t) {
        case 'create': try { open(m); } catch (e) { ws.push({ t: 'error', error: e.message }); } break;
        case 'input':
          if (t && typeof m.d === 'string') { t.input(m.d); if (m.submit) setTimeout(() => t.input('\r'), 120); }
          if (m.mid) ws.push({ t: 'ack', mid: m.mid, ok: !!t, ...(t ? {} : { error: 'This terminal is closed' }) }); break;
        case 'resize': if (t) { t.cols = m.cols; t.rows = m.rows; } break;
        case 'rename': if (t) { t.name = String(m.name || t.name).slice(0, 60); tell({ t: 'renamed', id: t.id, name: t.name }); } break;
        case 'kill': if (t) t.exit(0); break;
        case 'close': if (t) closeTerm(t); break;
        case 'restart': if (t) { const n = new Term({ ...t, task: undefined, hello: undefined }); t.cancelQuiet(); const all = [...terms.values()].map(x => (x === t ? n : x)); terms.clear(); all.forEach(x => terms.set(x.id, x)); tell({ t: 'replaced', old: t.id, meta: n.meta(), req: m.req || null }); } break;
        case 'ping': ws.push({ t: 'pong', at: m.at }); break;
        case 'tab-new': if (tabs.length >= 20) { ws.push({ t: 'error', error: 'Tab limit reached (20)' }); break; } { const n = { id: hex(4), name: String(m.name || 'Workspace ' + (tabs.length + 1)).slice(0, 40), layout: 'auto' }; tabs.push(n); showTabs({ created: n.id, req: m.req || null }); } break;
        case 'tab-rename': if (tab) { tab.name = String(m.name || tab.name).slice(0, 40); showTabs(); } break;
        case 'tab-layout': if (tab) { tab.layout = m.layout; showTabs(); } break;
        case 'tab-close': if (!tab || tabs.length < 2) { ws.push({ t: 'error', error: 'Keep at least one tab' }); break; } [...terms.values()].filter(x => x.tab === tab.id).forEach(closeTerm); tabs = tabs.filter(x => x !== tab); showTabs(); break;
        case 'tab-move': if (tab) { tabs.splice(tabs.indexOf(tab), 1); tabs.splice(Math.max(0, m.index | 0), 0, tab); showTabs(); } break;
        case 'move': if (t && tab) { t.tab = tab.id; tell({ t: 'moved', id: t.id, tab: t.tab }); } break;
      }
    };
  }

  /* ── what the pages show ── */
  const ACCOUNTS = {
    claude: { tool: 'claude', name: 'Claude Code', color: '#D97757', env: 'CLAUDE_CONFIG_DIR', login: 'claude', loginHint: 'Type /login inside Claude Code', active: 'default', list: [{ id: 'default', label: 'Demo', dir: '~/.claude', signedIn: true, user: 'you@example.com' }] },
    codex: { tool: 'codex', name: 'Codex CLI', color: '#10A37F', env: 'CODEX_HOME', login: 'codex login', loginHint: 'Choose “Sign in with ChatGPT”', active: 'default', list: [{ id: 'default', label: 'Demo', dir: '~/.codex', signedIn: true, user: 'you@example.com' }] },
  };
  const maker = (id, name, tagline, color, model, on) => ({ id, name, tagline, color, keyUrl: '', noKey: on, env: null, keyHint: '', baseUrl: '', defaultBase: 'https://api.example.com/v1', model, models: [model], lastTest: null, accounts: [], configured: on, signedIn: on ? true : undefined, sub: on || undefined, login: 'claude', loginHint: '', effort: on ? 'low' : undefined });
  const PROVIDERS = [maker('claude-sub', 'Claude (demo)', 'No AI here: the answers are written in advance', '#D97757', 'demo', true), maker('chatgpt-sub', 'ChatGPT (demo)', 'No AI here: the answers are written in advance', '#10A37F', 'demo', true),
    maker('openai', 'OpenAI', 'GPT models', '#10A37F', 'gpt', false), maker('anthropic', 'Anthropic', 'Claude models', '#D97757', 'claude', false), maker('gemini', 'Google Gemini', 'Gemini models', '#7F9DC0', 'gemini', false), maker('ollama', 'Ollama', 'Models on your own computer', '#8A8A93', 'llama', false)];
  let settings = { injectKeys: true, defaultCwd: ROOT, shell: '', restoreSessions: true, confirmClose: false, notifyDone: true };
  const MODELS = [['claude-opus-5-5', 'Opus 5.5'], ['claude-sonnet-5-5', 'Sonnet 5.5'], ['claude-haiku-5-5', 'Haiku 5.5']];
  const task = (title, status, priority = 'normal') => ({ id: hex(6), title, status, priority, notes: '', created: now(), updated: now(), moved: now(), order: 0 });
  const board = { tasks: [task('Fix the countdown', 'progress', 'high'), task('Add a dark theme', 'todo'), task('Say in the README how to start it', 'todo'), task('First launch', 'done')], snippets: [{ id: hex(6), name: 'Run the tests', text: 'npm test' }] };
  const showBoard = () => tell({ t: 'tasks', tasks: board.tasks, snippets: board.snippets });
  const chats = [];
  const usage = days => {
    const daily = Array.from({ length: days }, (_, i) => { const d = new Date(T0 - (days - 1 - i) * DAY), k = (Math.sin(i * 1.7) + 1.3) * ((d.getDay() + 6) % 7 > 4 ? .3 : 1); return { date: d.toISOString().slice(0, 10), requests: Math.round(k * 9), tokens: Math.round(k * 21000), cost: +(k * .19).toFixed(2), terms: Math.round(k * 3) }; });
    const sum = k => daily.reduce((n, d) => n + d[k], 0);
    return { days, since: T0 - days * DAY, totals: { requests: sum('requests'), input: Math.round(sum('tokens') * .8), output: Math.round(sum('tokens') * .2), cost: +sum('cost').toFixed(2), errors: 1, avgMs: 2100, estimated: 0, terminals: sum('terms'), termHours: 41 }, daily,
      byProvider: [{ id: 'claude-sub', name: 'Made-up numbers', requests: sum('requests'), input: Math.round(sum('tokens') * .8), output: Math.round(sum('tokens') * .2), cost: +sum('cost').toFixed(2) }], byModel: [], terminals: [{ name: 'Claude Code', launched: 38, ms: 31 * H }, { name: 'Shell', launched: 22, ms: 10 * H }], recent: [] };
  };
  const insights = () => {
    const start = T0 - 2 * H, end = start + 5 * H, tokens = 7400, limit = 19000;
    return { now: now(), plan: 'pro', plans: { pro: { name: 'Pro', tokens: 19000 }, max5: { name: 'Max 5×', tokens: 88000 }, max20: { name: 'Max 20×', tokens: 220000 } },
      claude: [{ tool: 'claude', account: 'default', label: 'Demo, made-up numbers', active: true, found: true, user: null, planKnown: false, plan: 'pro', planName: 'Pro', limit, peak: 0,
        block: { start, end, msLeft: end - now(), tokens, total: tokens * 9, cost: 1.12, messages: 46, burnPerMin: 41, projected: 14800, percent: 39, projectedPercent: 78, models: [{ name: 'Sonnet 5.5', tokens: 5200 }, { name: 'Haiku 5.5', tokens: 2200 }] },
        today: { tokens: 9800, total: 91000, cost: 1.5, messages: 61 }, hourly: Array.from({ length: 24 }, (_, i) => Math.round(Math.max(0, Math.sin(i / 3)) * 1400)), last: T0, week: { blocks: 9, tokens: 88000 }, live: null }],
      codex: [{ tool: 'codex', account: 'default', label: 'Demo', active: true, found: false, user: null, updated: null, tokens: null, primary: null, secondary: null }], api: usage(1).totals, terminals: { live: terms.size, total: terms.size } };
  };
  const SESSIONS = [['Fix the countdown for negative numbers', 'claude', 3], ['Add a server that says the countdown', 'claude', 27], ['Which licence fits?', 'codex', 52]].map(([title, tool, h]) => ({ id: crypto.randomUUID ? crypto.randomUUID() : hex(16), title, tool, cwd: ROOT, project: 'rocket-app', updated: T0 - h * H, created: T0 - h * H, msgs: 12, preview: '' }));

  /* ── files for the Code view: the same pretend project the terminals use ── */
  const times = new Map(), folders = new Set(), seen = new Map(disk.files);
  const mtime = p => { if (seen.get(p) !== disk.files.get(p)) { seen.set(p, disk.files.get(p)); times.set(p, now()); } return times.get(p) || T0 - DAY; };
  const rel = full => { const s = String(full || '').replace(/\//g, '\\').replace(/\\+$/, ''); if (s.toLowerCase() === ROOT.toLowerCase()) return ''; if (!s.toLowerCase().startsWith(ROOT.toLowerCase() + '\\')) no(404, 'The demo only has the folder ' + ROOT); return s.slice(ROOT.length + 1).replace(/\\/g, '/'); };
  const abs = p => ROOT + (p ? '\\' + p.replace(/\//g, '\\') : '');
  const isDir = p => p === '' || folders.has(p) || [...disk.files.keys()].some(f => f.startsWith(p + '/'));
  const under = (p, k) => k === p || k.startsWith(p + '/');
  const fsApi = (what, q, b, m) => {
    switch (what) {
      case 'home': return { home: ROOT, sep: '\\', defaultCwd: ROOT, places: [{ name: 'rocket-app', dir: ROOT }], drives: [], recent: [ROOT] };
      case 'recent': return { recent: [ROOT] };
      case 'list': { const p = rel(q.get('path')); if (!isDir(p)) no(404, 'Not found: ' + abs(p));
        const names = new Map(); for (const e of disk.list(p)) names.set(e.replace(/\/$/, ''), e.endsWith('/')); for (const f of folders) { const up = f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : ''; if (up === p) names.set(f.slice(up ? up.length + 1 : 0), true); }
        const entries = [...names].map(([name, dir]) => ({ name, dir })).sort((a, c) => c.dir - a.dir || a.name.localeCompare(c.name)); return { path: abs(p), parent: p ? abs(p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '') : null, entries: q.get('files') === '0' ? entries.filter(e => e.dir) : entries }; }
      case 'stat': return { stats: Object.fromEntries((b.paths || []).map(p => { let r = null; try { const k = rel(p); if (disk.files.has(k)) r = { mtime: mtime(k), size: disk.files.get(k).length }; } catch {} return [p, r]; })) };
      case 'read': { const p = rel(q.get('path')); if (!disk.files.has(p)) no(404, 'Not found: ' + abs(p)); const text = disk.files.get(p); return { path: abs(p), size: text.length, mtime: mtime(p), text, bom: false, eol: 'LF' }; }
      case 'write': { const p = rel(b.path); if (b.mtime && !b.force && Math.abs(mtime(p) - b.mtime) > 1) no(409, 'The file changed on disk since you opened it'); disk.files.set(p, String(b.text).slice(0, 200000)); return { ok: true, mtime: mtime(p), size: b.text.length }; }
      case 'new': { const p = rel(b.path); if (disk.files.has(p) || isDir(p)) no(409, 'Something with that name is already there'); if (b.dir) folders.add(p); else disk.files.set(p, ''); return { ok: true, path: abs(p) }; }
      case 'rename': { const a = rel(b.from), c = rel(b.to); if (disk.files.has(c) || isDir(c)) no(409, 'Something with that name is already there'); for (const [k, v] of [...disk.files]) if (under(a, k)) { disk.files.delete(k); disk.files.set(c + k.slice(a.length), v); } for (const f of [...folders]) if (under(a, f)) { folders.delete(f); folders.add(c + f.slice(a.length)); } return { ok: true, path: abs(c) }; }
      case 'delete': { const p = rel(b.path); for (const k of [...disk.files.keys()]) if (under(p, k)) disk.files.delete(k); for (const f of [...folders]) if (under(p, f)) folders.delete(f); return { ok: true }; }
      case 'files': return { files: [...disk.files.keys()].sort(), capped: false };
      case 'grep': { const s = q.get('q') || '', hits = []; if (s.length < 2) return { hits }; let re; try { re = new RegExp(q.get('re') === '1' ? s : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), q.get('cs') === '1' ? '' : 'i'); } catch { no(400, 'That is not a valid pattern'); }
        for (const [file, text] of disk.files) text.split('\n').forEach((l, i) => { const m = l.match(re); if (m && hits.length < 200) hits.push({ file, line: i + 1, col: m.index + 1, text: l }); }); return { hits, engine: 'demo' }; }
      case 'git': return { repo: true, top: ROOT, branch: 'main', files: Object.fromEntries(disk.changes().map(c => [abs(c.path), c.code === '??' ? 'U' : c.code])) };
      case 'git-head': { const t = disk.head(rel(q.get('path'))); return { text: t == null ? '' : t, isNew: t == null }; }
      case 'raw': no(415, 'Not a picture');
    }
    no(400, DEMO);
  };

  /* ── words the demo knows ── */
  function reply(text) {
    const de = german(text), t = text.toLowerCase();
    if (/^(hi|hello|hey|hallo|hoi|grüezi|servus)\b/.test(t)) return de || /hallo|hoi|grüezi/.test(t) ? 'Hallo! Schön, dass du Kite ausprobierst. Sag mir, was gemacht werden soll, zum Beispiel: reparier den Countdown.' : 'Hello! Nice that you are trying Kite. Tell me what should get done, for example: fix the countdown.';
    if (/(what can you|was kannst|help|hilfe|who are you|wer bist)/.test(t)) return de ? 'Der echte Kite startet Agenten wie Claude Code auf deinem PC, schaut ihnen zu und sagt dir, wer dich braucht. Hier in der Demo spiele ich das nur vor.' : 'The real Kite starts agents like Claude Code on your PC, watches them and tells you who needs you. In this demo I only act it out.';
    if (/(what time|wie spät|uhrzeit)/.test(t)) return (de ? 'Es ist ' : 'It is ') + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '.';
    if (/(thank|danke|merci)/.test(t)) return de ? 'Gern!' : 'You’re welcome!';
    if (/\b(joke|witz)\b/.test(t)) return de ? 'Warum war der Countdown nervös? Er wusste, dass er auf null hinausläuft.' : 'Why was the countdown nervous? It knew it was all coming down to zero.';
    return '';
  }
  const wantsWork = s => /\b(fix|add|build|make|write|create|clean|delete|remove|test|improve|change|start|launch|describe|document|repair|bau\w*|mach\w*|schreib\w*|erstell\w*|reparier\w*|füg\w*|lösch\w*|teste?|starte?|änder\w*|verbesser\w*|räum\w*)\b/i.test(s);

  /* ── the Helper ── */
  const talks = new Map(), RUN_OVER = ['done', 'closed', 'exited'];
  const alive = a => a.id && terms.get(a.id);
  const runView = r => ({ run: r.id, id: r.id, lead: r.lead, leadName: 'Kite Helper', tab: r.tab, tabName: (tabs.find(t => t.id === r.tab) || {}).name || '', tool: 'claude', model: r.model, effort: r.effort || '', pending: !!r.pending, created: r.created, context: r.context,
    agents: r.agents.map(a => ({ id: a.id, name: a.name, task: a.task, result: a.result || null, state: r.pending ? 'pending' : a.result ? 'done' : !alive(a) ? 'closed' : 'working' })) });
  const runsOf = c => Object.fromEntries(Object.entries(c.runs).map(([k, r]) => [k, runView(r)]));
  const talkView = c => ({ id: c.id, title: c.title, created: c.created, updated: c.updated, mode: c.mode, cwd: ROOT, model: c.model, tab: c.tab, messages: c.messages, runs: runsOf(c), busy: c.busy, workspace: null });
  const talkList = () => [...talks.values()].sort((a, b) => b.updated - a.updated).map(c => ({ id: c.id, title: c.title, updated: c.updated, created: c.created, mode: c.mode, busy: c.busy, working: Object.values(runsOf(c)).filter(r => !r.pending).reduce((n, r) => n + r.agents.filter(a => !RUN_OVER.includes(a.state)).length, 0) }));
  const emit = (c, ev) => tell({ t: 'helper', chat: c.id, ...ev });
  const listed = () => tell({ t: 'helper', list: talkList() });
  const newTalk = (mode = 'work') => { const c = { id: hex(3), title: '', created: now(), updated: now(), mode, model: 'claude-sonnet-5-5', tab: null, messages: [], runs: {}, busy: false }; talks.set(c.id, c); listed(); return c; };
  const post = (c, msg) => { c.updated = now(); c.messages.push(msg); emit(c, { type: 'msg', msg: { ...msg } }); listed(); return msg; };
  async function speak(c, text, { mode = c.mode, steps = [], run } = {}) { // an answer, letter by letter
    const turn = c.turn = {}, msg = { id: hex(3), role: 'assistant', mode, text: '', at: now(), steps: [], runs: [], model: mode === 'chat' ? 'demo' : c.model, ...(mode === 'chat' ? { provider: 'claude-sub' } : {}) };
    c.busy = true; c.messages.push(msg); emit(c, { type: 'msg', msg: { ...msg, steps: [], runs: [] } }); emit(c, { type: 'busy', busy: true }); listed();
    const t0 = now();
    for (const [ms, label] of steps) { await wait(ms); if (c.turn !== turn) return; const step = { name: 'demo', label }; msg.steps.push(step); emit(c, { type: 'step', id: msg.id, step }); }
    await wait(350);
    for (const d of text.match(/\S+\s*/g) || []) { if (c.turn !== turn) return; msg.text += d; emit(c, { type: 'delta', id: msg.id, d }); await wait(26); }
    if (run) { msg.runs.push(run); emit(c, { type: 'runs', id: msg.id, msgRuns: msg.runs, runs: runsOf(c) }); }
    msg.ms = now() - t0; c.busy = false;
    emit(c, { type: 'end', msg: { ...msg } }); emit(c, { type: 'busy', busy: false }); listed();
  }
  function planRun(c, text) {
    const de = german(text), id = hex(3);
    c.runs[id] = { id, lead: 'helper-' + c.id, tab: c.tab, model: 'claude-sonnet-5-5', pending: true, created: now(), context: `Project: ${ROOT}, a small Node.js program that counts down.\nWhat the user wants: ${text}`,
      agents: [{ name: de ? 'Macher' : 'Builder', task: text }, { name: de ? 'Beschreiber' : 'Writer', task: de ? 'Dokumentiere im README, wie man es startet' : 'Describe in the README how to start it' }] };
    return id;
  }
  function startRun(c, id, b = {}) {
    const r = c.runs[id]; if (!r) no(404, 'No such run');
    if (!c.tab || !tabs.some(t => t.id === c.tab)) c.tab = addTab('Helper · ' + (c.title || 'agents').slice(0, 26));
    r.pending = false; r.tab = c.tab; r.model = b.model || r.model; r.effort = b.effort || '';
    const over = () => { emit(c, { type: 'runs', runs: runsOf(c) }); listed(); if (!r.told && r.agents.every(a => a.result || !alive(a)) && r.agents.some(a => a.result)) { r.told = true; const de = german(r.agents[0].task); speak(c, (de ? 'Beide Agenten sind fertig:\n\n' : 'The agents have finished:\n\n') + r.agents.filter(a => a.result).map(a => `- **${a.name}:** ${a.result}`).join('\n') + (de ? '\n\nUnter **Code** siehst du die Änderungen. Wie weiter?\n\n```choices\nTeste das Projekt\nFüge ein dunkles Design hinzu\n```' : '\n\nYou can see the changes under **Code**. What next?\n\n```choices\nTest the project\nAdd a dark theme\n```'), { mode: 'work', steps: [[500, de ? 'Ergebnisse gelesen' : 'Read the results']] }); } };
    for (const a of r.agents) { const t = open({ preset: 'claude', name: a.name, tab: c.tab, task: a.task, easy: true, model: r.model }); a.id = t.id; t.finished = res => { a.result = res; over(); }; }
    r.over = over; over();
    return runView(r);
  }
  function hear(c, text, mode) { // what somebody says to the Helper, typed or spoken; returns the message
    if (!c.title) c.title = text.split('\n')[0].slice(0, 60);
    if (mode && c.mode !== mode) { c.mode = mode; emit(c, { type: 'meta', cwd: ROOT, model: c.model, title: c.title, mode }); }
    return post(c, { id: hex(3), role: 'user', mode: c.mode, text, at: now() });
  }
  function think(c, text) {
    const de = german(text), small = reply(text);
    if (c.mode === 'chat') return speak(c, chatText(text));
    if (small && !/countdown/i.test(text)) return speak(c, small);
    if (!wantsWork(text)) return speak(c, de ? 'In der Demo steckt keine KI, darum kann ich darauf nicht wirklich antworten. Gib mir eine Aufgabe, dann zeige ich dir, wie ich Agenten starte.\n\n```choices\nRepariere den Countdown\nFüge ein dunkles Design hinzu\n```' : 'There is no AI in this demo, so I can’t really answer that. Give me a task and I show you how I start agents.\n\n```choices\nFix the countdown\nAdd a dark theme\n```');
    const id = planRun(c, text);
    return speak(c, de ? 'Das mache ich mit zwei Agenten: einer erledigt es, der andere beschreibt es. Drück auf **Start**, dann kannst du ihnen zusehen.' : 'I do that with two agents: one does the work, the other writes it down. Press **Start**, then you can watch them.', { steps: [[500, 'Read README.md'], [600, 'Read package.json']], run: id });
  }
  function chatText(text) {
    const small = reply(text); if (small) return small;
    if (/\b(code|function|javascript|countdown|funktion|programm\w*)\b/i.test(text)) return 'There is no AI here, but this is how code looks in the chat. The buttons copy it or send it to a terminal:\n\n```js\nfunction countdown(n) {\n  return n > 0 ? [n, ...countdown(n - 1)] : [\'lift off\'];\n}\n```\n\nIn the real Kite the answer comes from the model you connected.';
    return german(text) ? 'In der Demo steckt keine KI, darum ist diese Antwort vorgeschrieben. Im echten Kite chattest du hier mit **Claude, ChatGPT, Gemini** oder einem Modell auf deinem eigenen PC, und kannst mitten im Gespräch wechseln.' : 'There is no AI in this demo, so this answer was written in advance. In the real Kite you chat here with **Claude, ChatGPT, Gemini** or a model on your own PC, and you can switch in the middle of a conversation.';
  }

  /* ── listening and talking: the browser's own speech, after you agreed ── */
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  let agreed = '', lang = navigator.language || 'en-US', loud = null; // agreed: 'mic', 'silent' (a call without a microphone) or nothing yet
  const local = async l => { try { return await Speech.available({ langs: [l], processLocally: true }) === 'available'; } catch { return false; } };
  const Ear = { rec: null, want: false, cb: null, tries: 0,
    start(cb) { this.cb = cb; this.want = true; this.tries = 0; this.open(); },
    async open() {
      if (!Speech || agreed !== 'mic' || this.rec || !this.want) return;
      const r = this.rec = new Speech(); r.lang = lang; r.continuous = true; r.interimResults = true;
      if (await local(lang)) r.processLocally = true;
      if (!this.want) { this.rec = null; return; }
      r.onresult = e => { this.tries = 0; let part = '', full = ''; for (let i = e.resultIndex; i < e.results.length; i++) e.results[i].isFinal ? full += e.results[i][0].transcript : part += e.results[i][0].transcript; if (loud) loud(); if (this.cb) this.cb(full.trim(), part.trim()); };
      r.onerror = e => { if (['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported', 'network'].includes(e.error)) { this.want = false; const why = { 'audio-capture': 'No microphone was found.', network: 'The browser could not reach its speech service.', 'language-not-supported': 'The browser does not know this language.' }[e.error] || 'The microphone is blocked for this page.'; if (typeof toast === 'function') toast(why, 'bad'); agreed = ''; } };
      r.onend = () => { if (this.rec === r) this.rec = null; if (this.ended) { this.ended(); this.ended = null; } if (this.want && ++this.tries < 40) setTimeout(() => this.open(), 250); };
      try { r.start(); } catch { this.rec = null; }
    },
    stop() { this.want = false; this.cb = null; const r = this.rec; if (r) try { r.abort(); } catch {} this.rec = null; },
    finish() { this.want = false; const r = this.rec; if (!r) return Promise.resolve(); return Promise.race([new Promise(ok => { this.ended = ok; try { r.stop(); } catch { ok(); } }), wait(1500)]); }, // the last words still arrive
  };
  function voiceOut(text, done) {
    const s = window.speechSynthesis; let over = false; const end = () => { if (!over) { over = true; done(); } };
    if (!s) return setTimeout(end, 400);
    const u = new SpeechSynthesisUtterance(text.replace(/[*`#]/g, '')); u.lang = german(text) ? 'de-DE' : 'en-US'; u.onend = u.onerror = end;
    s.cancel(); s.speak(u); setTimeout(end, 2500 + text.length * 110);
  }
  const callOpen = () => !!(window.BFCall && BFCall.state.call);
  function consent() {
    if (agreed === 'mic' || (agreed === 'silent' && callOpen())) return Promise.resolve();
    return new Promise(async (ok, bad) => {
      const mine = Speech && await local(lang), d = document.createElement('dialog'); d.className = 'demo-ask';
      const langs = [...new Set([lang, 'en-US', 'de-CH', 'de-DE', 'fr-FR', 'it-IT'])], names = l => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(l); } catch { return l; } };
      d.innerHTML = `<h2>Speak with the demo</h2><p></p><p>This page only gets the words and keeps nothing. The real Kite does all of it on your own PC.</p><label>Language <select></select></label><div><button type="button" data-a=""></button><button type="button" data-a="mic" autofocus>Start listening</button></div>`;
      d.querySelector('p').textContent = !Speech ? 'This browser has no speech recognition. Chrome, Edge and Safari have it.' : mine ? 'Your browser turns speech into text on this device.' : 'Your browser does the listening, and it may send the sound to its maker for that, for example Google or Microsoft.';
      const sel = d.querySelector('select'); for (const l of langs) sel.add(new Option(names(l), l)); if (!Speech) sel.parentElement.remove();
      const other = d.querySelector('[data-a=""]'); other.textContent = callOpen() ? 'Without microphone' : 'Not now'; if (!Speech) d.querySelector('[data-a=mic]').remove();
      let how = 'closed'; d.onclick = e => { const b = e.target.closest('[data-a]'); if (b) { how = b.dataset.a || (callOpen() ? 'silent' : 'closed'); d.close(); } };
      d.onclose = () => { d.remove(); if (how === 'closed') return bad(new DOMException('Not allowed', 'NotAllowedError')); agreed = how; if (sel.value) lang = sel.value; ok(); };
      document.body.append(d); d.showModal();
    });
  }
  // The page asks for a microphone and gets a quiet hum instead, so its level meters live; the words come from Ear.
  let dictation = null;
  async function hum() {
    await consent();
    const ctx = new (window.AudioContext || window.webkitAudioContext)(), o = ctx.createOscillator(), g = ctx.createGain(), out = ctx.createMediaStreamDestination();
    o.type = 'sawtooth'; o.frequency.value = 150; g.gain.value = .03; o.connect(g); g.connect(out); o.start(); ctx.resume().catch(() => {});
    loud = () => { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setValueAtTime(.05 + Math.random() * .12, ctx.currentTime); g.gain.linearRampToValueAtTime(.03, ctx.currentTime + .5); };
    const [track] = out.stream.getAudioTracks(), end = track.stop.bind(track);
    const mine = !callOpen() && !(window.BFCall && BFCall.state.earOn) ? dictation = { text: '', part: '' } : null;
    if (mine) Ear.start((full, part) => { if (full) mine.text = (mine.text + ' ' + full).trim(); mine.part = part; });
    track.stop = () => { end(); ctx.close().catch(() => {}); if (mine && dictation === mine && !mine.over) mine.over = Ear.finish(); };
    return out.stream;
  }
  if (navigator.mediaDevices) for (const [k, value] of Object.entries({ getUserMedia: hum, enumerateDevices: async () => [{ kind: 'audioinput', deviceId: 'demo', groupId: 'demo', label: 'Your browser' }] })) try { Object.defineProperty(navigator.mediaDevices, k, { value, configurable: true }); } catch {}
  async function transcribe(partial) {
    const d = dictation; if (!d) return { text: '', ms: 0 };
    if (!partial) { if (d.over) await d.over; const text = (d.text + ' ' + d.part).trim(); d.text = d.part = ''; return { text, ms: 40 }; }
    return { text: (d.text + ' ' + d.part).trim(), ms: 40 };
  }

  /* ── calls, "Hey Kite", PC control ── */
  const pilot = { on: false, state: 'off', heard: '', said: '', step: '', granted: false, error: '', since: 0, settings: { mode: 'fast', voice: true, hotkeys: false, fastModel: 'claude-haiku-5-5', workModel: 'claude-sonnet-5-5' }, models: MODELS, keys: null };
  const showPilot = () => tell({ t: 'pilot', ...pilot });
  const callInfo = () => ({ models: [{ id: 'wake', name: 'Wake word spotter', purpose: 'Listens for “Hey Kite”', mb: 17, installed: true }, { id: 'vad', name: 'Silero VAD', purpose: 'Hears where you start and stop speaking', mb: 1, installed: true }, { id: 'tts', name: 'Supertonic 3', purpose: 'Speaks the answers, 31 languages', mb: 123, installed: true }],
    stt: { engine: 'local', model: 'Your browser', state: 'ready', progress: 1, error: '', loaded: true, mb: 0 }, settings: { ear: true, voice: 0, speed: 1.05, lang: 'auto', brain: 'work', model: 'claude-haiku-5-5', provider: '', chatModel: '', sensitivity: 'normal', learned: 0, discord: { guild: '', channel: '', user: '', onFinish: false, agents: true }, phone: 'auto', matrix: { user: '' } },
    active: null, langs: ['auto', 'de', 'en', 'fr', 'es', 'it'], voices: 10, wakeWord: 'Hey Kite', helperModels: MODELS, providers: [], discord: { available: true, hasToken: false, connected: false, bot: '', error: '', invite: '', owner: null, user: '', state: 'idle', where: null, guilds: [] },
    matrix: { available: true, hasLogin: false, connected: false, bot: '', server: '', user: '', room: '', inChat: '', encrypted: false, error: '', state: 'idle', ready: false }, rings: [] });
  let line = null; // the open call: { say(text), heard(text), end(reason) }
  function callLine(ws) {
    let ear = false, muted = false;
    const listen = () => { Ear.stop(); if (line && line.ws === ws) { if (!muted) Ear.start(line.words); } else if (ear) Ear.start((full, part) => { if (/\b(hey|hei|hay|hi|he)[\s,]*(kite|kai?t|keit|guy'?d|height)\b/i.test(full + ' ' + part)) { Ear.stop(); ws.push({ t: 'wake' }); begin({ wake: true }); } }); };
    const earState = () => ws.push({ t: 'ear', on: ear && !line, wanted: ear, enabled: true, ready: true, busy: !!line });
    async function begin(m) {
      if (line) return;
      const c = m.pilot ? null : talks.get(m.chat) || newTalk(), me = line = { ws };
      let state = '';
      const set = s => { if (line !== me || state === s) return; state = s; ws.push({ t: 'state', state: s, wake: !!m.wake }); if (m.pilot) { pilot.state = s; showPilot(); } };
      me.say = async text => {
        if (line !== me) return;
        Ear.stop(); set('speaking'); ws.push({ t: 'say', text: text.replace(/```[^]*?```/g, '').replace(/[*`]/g, '').trim(), seq: 1 }); if (m.pilot) { pilot.said = text; showPilot(); }
        await new Promise(ok => (m.pilot && !pilot.settings.voice ? setTimeout(ok, 500) : voiceOut(text.replace(/```[^]*?```/g, ''), ok)));
        if (line === me) { set('listening'); listen(); }
      };
      me.heard = async text => {
        if (line !== me || me.busy) return;
        ws.push({ t: 'heard', text });
        if (/^\W*(bye|goodbye|hang up|stop|tschüss|tschau|ciao|auflegen|leg auf|auf wiederhören)\b/i.test(text)) return me.end('you');
        me.busy = true; Ear.stop(); set('thinking');
        if (m.pilot) { pilot.heard = text; showPilot(); await me.say(await drive(text)); me.busy = false; return; }
        hear(c, text, 'work'); await wait(500);
        const de = german(text), small = reply(text); let say = small;
        if (!small || /countdown/i.test(text)) {
          if (wantsWork(text)) { const id = planRun(c, text); say = de ? 'Alles klar, ich starte zwei Agenten dafür. Du siehst sie in einem eigenen Workspace.' : 'All right, I’m starting two agents for that. You can see them in a workspace of their own.'; speak(c, say, { run: id }).then(() => startRun(c, id)); }
          else say = de ? 'In der Demo steckt keine KI, darum kann ich nur Vorbereitetes sagen. Gib mir eine Aufgabe, zum Beispiel: reparier den Countdown.' : 'There is no AI in this demo, so I only know a few prepared lines. Give me a task, for example: fix the countdown.';
        }
        if (!wantsWork(text) || (small && !/countdown/i.test(text))) speak(c, say);
        await me.say(say); me.busy = false;
      };
      me.words = (full, part) => { if (line !== me || me.busy) return; ws.push({ t: 'hearing', on: !!part }); if (full) me.heard(full); else if (part) ws.push({ t: 'heard', text: part, part: true }); };
      me.end = reason => { if (line !== me) return; line = null; Ear.stop(); if (window.speechSynthesis) speechSynthesis.cancel(); ws.push({ t: 'ended', reason, text: '' }); if (m.pilot) { Object.assign(pilot, { on: false, state: 'off', granted: false, step: '' }); showPilot(); hand(false); } earState(); listen(); };
      ws.push({ t: 'state', state: 'connecting', wake: !!m.wake }); ws.push({ t: 'chat', chat: c ? c.id : '', title: 'Kite', pilot: !!m.pilot || undefined });
      if (m.pilot) { Object.assign(pilot, { on: true, granted: true, since: now(), heard: '', said: '', error: '' }); showPilot(); }
      while (line === me && !agreed) await wait(150); // the question about the microphone is open
      if (line !== me) return;
      const de = /^de/.test(lang);
      if (m.pilot) hand(true);
      await me.say(m.pilot ? (de ? 'Ich habe den Mauszeiger. Sag oder schreib zum Beispiel: Öffne den Code, oder starte ein Terminal und tippe git status.' : 'I have the pointer. Say or type, for example: open the code, or start a terminal and type git status.')
        : agreed === 'silent' ? (de ? 'Hallo! Ich höre dich nicht, weil das Mikrofon aus ist. Mit PC control kannst du mir auch schreiben.' : 'Hi! I can’t hear you, because the microphone is off. With PC control you can also type to me.')
          : de ? 'Hallo, hier ist Kite. Was soll gemacht werden?' : 'Hi, this is Kite. What should get done?');
    }
    ws.push({ t: 'hello', ...callInfo() }); earState();
    ws.take = m => {
      if (!m) return;
      if (m.t === 'ear') { ear = !!m.on; earState(); if (ear) (async () => { while (ear && agreed !== 'mic') await wait(300); if (ear) listen(); })(); else if (!line) Ear.stop(); }
      else if (m.t === 'call') begin(m); else if (m.t === 'hangup' && line) line.end('you'); else if (m.t === 'mute') { muted = !!m.on; listen(); } else if (m.t === 'ping') ws.push({ t: 'pong' });
    };
    ws.gone = () => { if (line && line.ws === ws) { line = null; Ear.stop(); } };
  }

  /* PC control: the real one moves the mouse of your PC. Here a pointer of its own moves over this page and clicks what you name. */
  let pointer = null, driving = 0;
  function hand(on) { if (on && !pointer) { pointer = document.createElement('div'); pointer.className = 'demo-hand'; pointer.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30"><path d="M5 2.500v17l4.600-4.200 2.900 6.500 3-1.300-2.900-6.400H19z" fill="#FFC61A" stroke="#1F1600" stroke-width="1.400" stroke-linejoin="round"/></svg>'; document.body.append(pointer); pointer.style.transform = `translate(${innerWidth / 2}px,${innerHeight / 2}px)`; } else if (!on && pointer) { pointer.remove(); pointer = null; driving++; } }
  const visible = s => [...document.querySelectorAll(s)].find(e => { const r = e.getBoundingClientRect(); return r.width && r.height && getComputedStyle(e).visibility !== 'hidden'; });
  async function press(sel, label) {
    const me = driving, el = visible(sel); if (!el || !pointer) return false;
    pilot.step = label; showPilot(); if (line) line.ws.push({ t: 'step', label });
    const r = el.getBoundingClientRect(); pointer.style.transform = `translate(${r.left + Math.min(r.width / 2, 60)}px,${r.top + r.height / 2}px)`;
    await wait(780); if (me !== driving || !pointer) return false;
    pointer.classList.add('down'); el.click(); await wait(160); if (pointer) pointer.classList.remove('down'); await wait(420);
    return true;
  }
  const PLACES = [['code', /\b(code|editor|dateien|files?)\b/i, 'Code'], ['graph', /\bgraph\b/i, 'Graph'], ['brain', /\b(brain|gehirn|hirn)\b/i, 'Brain'], ['helper', /\b(helper|helfer)\b/i, 'Helper'], ['chat', /\bchat\b/i, 'Chat'], ['settings', /\b(settings|einstellungen)\b/i, 'Settings'], ['sxagents', /\b(agents|agenten)\b/i, 'Agents'], ['terminals', /\b(workspace|terminals)\b/i, 'Workspace']];
  async function drive(text) {
    const de = german(text), did = []; driving++;
    const typed = text.match(/\b(?:type|write|run|tippe?|schreibe?|führe?)\s+(.+?)(?:\s+(?:ein|aus))?[.!]*$/i), rest = typed ? text.slice(0, typed.index) : text;
    const opens = /\b(start|open|new|launch|öffne|neues?|starte?|mach)\b[^,]*\b(terminal|shell|claude|codex|gemini|agent)\b/i.exec(rest);
    if (opens) {
      const who = /claude|agent/i.test(opens[2]) ? 'claude' : /codex/i.test(opens[2]) ? 'codex' : /gemini/i.test(opens[2]) ? 'gemini' : 'shell';
      await press('[data-view="terminals"]', 'Opens the workspace');
      const before = terms.size;
      if (!await press('#newTermBtn', 'Presses New terminal') || !visible('#launcher[open]')) open({ preset: who, tab: undefined });
      else { await press(`#presetList [data-id="${who}"], #presetList [data-preset="${who}"], #presetList button:nth-of-type(${PRESETS.findIndex(p => p.id === who) + 1})`, 'Chooses ' + who); if (visible('#launcher[open]')) await press('#launchBtn', 'Presses Launch'); }
      await wait(terms.size > before ? 900 : 300); did.push(de ? 'ein neues Terminal geöffnet' : 'opened a new terminal');
    } else for (const [view, re, name] of PLACES) if (re.test(rest)) { if (await press(`#nav [data-view="${view}"], .side-foot [data-view="${view}"], .sidebar [data-view="${view}"], #bottomnav [data-view="${view}"]`, 'Opens ' + name)) did.push(de ? name + ' geöffnet' : 'opened ' + name); }
    if (typed) {
      await press('[data-view="terminals"]', 'Opens the workspace');
      const t = (typeof S !== 'undefined' && terms.get(S.active)) || [...terms.values()].pop();
      if (t) { pilot.step = 'Types'; showPilot(); for (const ch of typed[1]) { t.input(ch); await wait(35); } t.input('\r'); did.push(de ? 'es eingetippt' : 'typed it'); }
    }
    pilot.step = ''; showPilot();
    if (did.length) return de ? `Erledigt: Ich habe ${did.join(' und ')}. Im echten Kite geht das mit jedem Programm auf deinem PC.` : `Done: I ${did.join(' and ')}. The real Kite does this with any program on your PC.`;
    return de ? 'In der Demo kann ich nur Kite selbst bedienen. Sag zum Beispiel: Öffne den Graph.' : 'In this demo I can only use Kite itself. Say, for example: open the graph.';
  }

  /* music: a made-up song, without sound */
  const SONGS = [['Three, two, one', 'The Demo Band', 201e3], ['Lift off', 'The Demo Band', 174e3], ['Kites over the lake', 'The Demo Band', 226e3]];
  const tune = { i: 0, playing: false, pos: 0, at: now(), vol: 60, muted: false, held: false };
  function music(b) {
    const t = now(), dur = SONGS[tune.i][2]; if (tune.playing) tune.pos = (tune.pos + t - tune.at) % dur; tune.at = t;
    const c = b && b.cmd, skip = n => { tune.i = (tune.i + n + SONGS.length) % SONGS.length; tune.pos = 0; };
    if (c === 'toggle') tune.playing = !tune.playing; else if (c === 'play') tune.playing = true; else if (c === 'pause') tune.playing = false; else if (c === 'next') skip(1); else if (c === 'prev') skip(-1);
    else if (c === 'seek') tune.pos = +b.ms || 0; else if (c === 'volume') tune.vol = +b.v; else if (c === 'vmute') tune.muted = !!b.on;
    else if (c === 'hold') { if (tune.playing) { tune.held = true; tune.playing = false; } } else if (c === 'release') { if (tune.held) { tune.held = false; tune.playing = true; } } else if (c) no(400, DEMO);
    const [title, artist, len] = SONGS[tune.i];
    return { ok: true, ready: true, error: '', held: tune.held, now: t, on: true, running: true, app: 'Demo player, no sound', appId: 'demo', title, artist, album: '', playing: tune.playing, pos: tune.pos, at: t, dur: len, canSeek: true, canNext: true, canPrev: true, vol: null, muted: false, sources: [{ id: 'demo', app: 'Demo player' }], art: '' };
  }

  /* ── /api/… ── */
  async function api(p, m, q, b) {
    let x;
    if (p.startsWith('/api/fs/')) return fsApi(p.slice(8), q, b, m);
    if ((x = p.match(/^\/api\/helper\/chats\/([0-9a-f]{6})(?:\/([a-z-]+))?$/))) {
      const c = talks.get(x[1]); if (!c) no(404, 'This conversation no longer exists');
      if (!x[2]) { if (m === 'DELETE') { c.turn = null; talks.delete(c.id); listed(); return { ok: true }; } if (m === 'PUT') { if (b.mode) c.mode = b.mode; if (b.model) c.model = b.model; if (b.title) c.title = b.title; listed(); } return talkView(c); }
      if (x[2] === 'send') { const text = String(b.text || '').trim(); if (!text) no(400, 'Files cannot be added in the demo. Write something.'); if (b.model && b.mode !== 'chat') c.model = b.model; const msg = hear(c, text, b.mode); setTimeout(() => think(c, text), 200); return msg; }
      if (x[2] === 'stop') { c.turn = null; c.busy = false; const l = c.messages[c.messages.length - 1]; if (l && l.role === 'assistant' && l.ms == null) { l.ms = 0; emit(c, { type: 'end', msg: { ...l } }); } emit(c, { type: 'stopped' }); emit(c, { type: 'busy', busy: false }); listed(); return { ok: true }; }
      if (x[2] === 'start-agents') return { ok: true, run: startRun(c, b.run, b) };
      if (x[2] === 'close-agents') { const r = c.runs[b.run]; let closed = 0; if (r) { if (r.pending) delete c.runs[b.run]; else for (const a of r.agents) { const t = alive(a); if (t) { closeTerm(t); closed++; } } } emit(c, { type: 'runs', runs: runsOf(c) }); listed(); return { closed }; }
    }
    if ((x = p.match(/^\/api\/chats\/([a-z0-9]{4,24})$/))) {
      const c = chats.find(y => y.id === x[1]);
      if (m === 'GET') return c ? { chat: c } : no(404, 'Chat not found');
      if (m === 'DELETE') { if (c) chats.splice(chats.indexOf(c), 1); return { ok: true }; }
      const d = c || { id: x[1], created: now(), messages: [] }; if (!c) chats.unshift(d);
      if (Array.isArray(b.messages)) d.messages = b.messages; d.updated = now(); d.provider = b.provider || d.provider; d.model = b.model || d.model; d.system = b.system || ''; const one = d.messages.find(y => y.role === 'user'); d.title = b.title || d.title || (one ? one.content.slice(0, 60) : 'New chat');
      return { ok: true, updated: d.updated, title: d.title, chat: d };
    }
    if ((x = p.match(/^\/api\/tasks\/([0-9a-f]{12})$/))) { const t = board.tasks.find(y => y.id === x[1]); if (!t) no(404, 'Task not found'); if (m === 'DELETE') board.tasks.splice(board.tasks.indexOf(t), 1); else Object.assign(t, b, { id: t.id, updated: now() }); showBoard(); return { ok: true, task: t }; }
    if ((x = p.match(/^\/api\/snippets\/([0-9a-f]{12})$/))) { board.snippets = board.snippets.filter(s => s.id !== x[1]); showBoard(); return { ok: true }; }
    if (/^\/api\/providers\/[^/]+\/models$/.test(p)) return { models: ['demo'] };
    if (/^\/api\/(providers|accounts|devices)\/./.test(p) && m !== 'GET') no(400, p.includes('providers') ? 'Please never type a real key into a demo. Nothing was saved.' : DEMO);
    if (p.startsWith('/api/call/') || p.startsWith('/api/discord/') || p.startsWith('/api/codegen')) { if (p === '/api/call/settings') return callInfo(); if (p === '/api/call/hangup') { if (line) line.end('you'); return callInfo(); } no(400, DEMO); }
    switch (p) {
      case '/api/state': return { authed: true, auth: { providers: [], allowList: false, localSignin: true }, version: '3.0.0 demo', build: 'demo', ptyMode: 'native', platform: 'win32', hostname: 'Your browser', device: 'This browser', account: 'the demo' };
      case '/api/presets': return { presets: PRESETS, ptyMode: 'native', shell: 'powershell.exe' };
      case '/api/providers': return { providers: PROVIDERS };
      case '/api/settings': if (m === 'PUT') { settings = { ...settings, ...b }; } return { settings, ptyMode: 'native', shell: 'powershell.exe', dataDir: 'Nowhere: the demo keeps nothing' };
      case '/api/accounts': return { accounts: ACCOUNTS };
      case '/api/devices': return { devices: [{ id: 'demo00000001', kind: 'local', device: 'This browser', ip: '', created: T0, lastSeen: now(), account: 'the demo', current: true, online: true }] };
      case '/api/remote': return { token: 'demo', expires: now() + 3e5, port: 7777, listening: '0.0.0.0', remoteEnabled: true, urls: [{ iface: 'this demo', url: location.origin + location.pathname, pair: location.origin + location.pathname }] };
      case '/api/remote/info': return { host: 'Your browser', version: '3.0.0 demo', uptime: now() - T0, pid: 1, terms: terms.size, model: null, restartable: false };
      case '/api/remote/catchup': return { text: '', by: 'none' };
      case '/api/dictate/refine': return { text: String(b.text || '').trim().replace(/^\w/, s => s.toUpperCase()), model: 'demo' };
      case '/api/usage': return usage(Math.min(90, Math.max(1, +q.get('days') || 30)));
      case '/api/insights': return insights();
      case '/api/chats': return { chats: chats.map(c => ({ id: c.id, title: c.title, updated: c.updated, count: c.messages.length, provider: c.provider })) };
      case '/api/tasks': if (m === 'POST') { const t = { ...task(String(b.title || 'Task').slice(0, 200), b.status || 'todo', b.priority), notes: b.notes || '' }; board.tasks.push(t); showBoard(); return { task: t }; } return { ...board, statuses: ['todo', 'progress', 'review', 'done'] };
      case '/api/tasks/order': if (Array.isArray(b.ids)) board.tasks.sort((s, t) => b.ids.indexOf(s.id) - b.ids.indexOf(t.id)); { const t = board.tasks.find(y => y.id === b.id); if (t && b.status) t.status = b.status; } showBoard(); return { ok: true };
      case '/api/tasks/clear-done': { const n = board.tasks.length; board.tasks = board.tasks.filter(t => t.status !== 'done'); showBoard(); return { removed: n - board.tasks.length }; }
      case '/api/snippets': { const s = { id: hex(6), name: b.name, text: b.text }; board.snippets.unshift(s); showBoard(); return { snippet: s }; }
      case '/api/voice': case '/api/voice/warm': return { engine: 'local', model: 'Your browser', state: 'ready', progress: 1, error: '', loaded: true, mb: 0 };
      case '/api/transcribe': return transcribe(!!b.partial);
      case '/api/helper': return { settings: { model: 'claude-sonnet-5-5' }, models: MODELS, efforts: ['low', 'medium', 'high', 'xhigh', 'max'], agentModels: MODELS, agentModel: 'claude-sonnet-5-5', chats: talkList(), defaultCwd: ROOT };
      case '/api/helper/chats': return talkView(newTalk(b.mode === 'chat' ? 'chat' : 'work'));
      case '/api/pilot': if (m === 'PUT') { Object.assign(pilot.settings, b); showPilot(); } return { ...pilot };
      case '/api/pilot/stop': if (line) line.end('you'); Object.assign(pilot, { on: false, state: 'off' }); return { ...pilot };
      case '/api/pilot/say': if (!line || !pilot.on) no(400, 'PC control is not on.'); line.heard(String(b.text || '').trim()); return { ok: true };
      case '/api/call': return callInfo();
      case '/api/graph/config': if (m === 'PUT') no(400, 'The demo shows made-up notes. The real one reads a folder on your PC.'); return { vault: '', exists: false };
      case '/api/graph': return { vault: '', nodes: [], links: [], tags: [] };
      case '/api/sessions': { const s = (q.get('q') || '').toLowerCase(); return { sessions: SESSIONS.filter(y => y.title.toLowerCase().includes(s)) }; }
      case '/api/sessions/resume': { const t = open({ preset: b.tool === 'codex' ? 'codex' : 'claude', tab: b.tab }); return { id: t.id, cwd: ROOT }; }
      case '/api/sessions/context': return { context: { id: 'demo', guess: false, model: 'demo', used: 41200, window: 200000, msgs: 12, compacts: 0, cost: .31, sum: { input: 9000, cacheWrite: 22000, cacheRead: 88000, output: 5200 } }, preset: 'claude' };
      case '/api/team': return { mates: [], skills: [], routines: [], memoryDir: '' };
      case '/api/team/start': { const t = open({ preset: b.preset || 'claude', tab: b.tab, task: b.prompt }); return { id: t.id, term: t.meta() }; }
      case '/api/subagents': return { agents: [{ tool: 'claude', label: 'Demo', connected: true }, { tool: 'codex', label: 'Demo', connected: true }], runs: [] };
      case '/api/subagents/settings': return { max: 5, model: { claude: '', codex: '' }, lead: { claude: '', codex: '' }, ...(m === 'PUT' ? b : {}) };
      case '/api/subagents/runs': return { runs: [...talks.values()].flatMap(c => Object.values(runsOf(c))) };
      case '/api/subagents/computer': return { on: false, ready: false };
      case '/api/media': return music(m === 'POST' ? b : null);
      case '/api/discord': return { enabled: false, hasId: false, connected: false, user: null, error: '', activity: null, card: { style: 'stats', line1: 'agents', line2: 'tokens', hover: 'cost', timer: 'app', party: false }, voice: { setup: false, secret: false, connected: false, mute: false, deaf: false, held: false, authorizing: false, running: false, error: '' } };
      case '/api/agent-browser': return { mode: 'chrome', app: false, browser: 'Chrome', running: false, shown: false, port: 0, files: '', agents: [] };
      case '/api/neuralagent/catalog': return { agents: Object.entries(AGENTS).map(([id, name]) => ({ id, name, vendor: '', command: id, installed: true, path: id, version: 'demo', install: '', installNote: null, docs: '', canResume: false })) };
      case '/api/logout': case '/api/signout-others': return { ok: true };
    }
    no(m === 'GET' ? 404 : 400, DEMO);
  }
  function stream(text, signal) { // the Chat page: an answer that arrives word by word
    const enc = new TextEncoder(), t0 = now(); let stop = false; if (signal) signal.addEventListener('abort', () => { stop = true; });
    return new Response(new ReadableStream({ async start(c) {
      const put = o => c.enqueue(enc.encode('data:' + JSON.stringify(o) + '\n\n'));
      await wait(450);
      for (const d of text.match(/\S+\s*|\s+/g) || []) { if (stop) return c.error(new DOMException('Aborted', 'AbortError')); put({ delta: d }); await wait(24); }
      put({ done: true, ms: now() - t0, model: 'demo', usage: { output: Math.round(text.length / 4) } }); c.close();
    } }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }
  const realFetch = window.fetch.bind(window), loaded = new Promise(ok => document.addEventListener('DOMContentLoaded', ok, { once: true })); // nothing starts before every part of the page is there
  const LYRICS = '[00:02.00]Three, two, one\n[00:08.00]the kite goes up\n[00:14.00]This song is made up\n[00:20.00]like everything in here\n[00:30.00]Four little terminals\n[00:36.00]waiting for a yes\n[00:44.00]Three, two, one\n[00:50.00]and lift off';
  window.fetch = async (input, o = {}) => {
    const u = new URL(typeof input === 'string' ? input : input.url || String(input), location.href);
    if (u.origin !== location.origin) { const song = { trackName: SONGS[tune.i][0], artistName: SONGS[tune.i][1], albumName: '', duration: SONGS[tune.i][2] / 1000, instrumental: false, plainLyrics: '', syncedLyrics: LYRICS }; return new Response(JSON.stringify(/lrclib/.test(u.host) ? (/search/.test(u.pathname) ? [song] : song) : {}), { status: /lrclib/.test(u.host) ? 200 : 404, headers: { 'content-type': 'application/json' } }); } // the demo asks nobody
    if (!u.pathname.startsWith('/api/')) return realFetch(input, o);
    await loaded;
    let b = {}; try { b = JSON.parse(o.body || '{}'); } catch {}
    if (u.pathname === '/api/chat') return stream(chatText(String(((b.messages || []).filter(m => m.role === 'user').pop() || {}).content || '')), o.signal);
    await wait(15);
    try { return new Response(JSON.stringify(await api(u.pathname, (o.method || 'GET').toUpperCase(), u.searchParams, b)), { status: 200, headers: { 'content-type': 'application/json' } }); }
    catch (e) { if (!e.code) console.error(u.pathname, e); return new Response(JSON.stringify({ error: e.message }), { status: typeof e.code === 'number' && e.code >= 400 ? e.code : 500, headers: { 'content-type': 'application/json' } }); }
  };

  /* ── what is open when you arrive ── */
  open({ preset: 'shell', hello: 'This terminal is yours. Type help and press Enter.' });
  open({ preset: 'claude', task: 'fix the countdown' });
  tabs.push({ id: hex(4), name: 'Website', layout: 'auto' });
  open({ preset: 'shell', tab: tabs[1].id });
  window.KiteDemo = { terms, disk, get line() { return line; } };
})();

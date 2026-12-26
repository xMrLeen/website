/* "Try it live": a small Kite, Kite Lite or Multi Terminal in the browser (which one: data-app on <body>). The commands and the
   demo agents are in try-core.js. No AI and no server: everything happens on this page and is gone when it closes.
   Speech to text is the browser's own and only starts after a click. */
'use strict';
(() => {
  const KIND = document.body.dataset.app;
  const KITE = KIND === 'kite', LITE = KIND === 'lite', MULTI = KIND === 'multi';
  const { project, AGENTS } = window.TryCore;
  const disk = project();
  const fine = matchMedia('(pointer: fine)').matches;
  const MOST = KITE ? 6 : 9;
  const LABEL = { idle: 'Ready', working: 'Working', needs: 'Needs you', done: 'Done', error: 'Error' };
  const NAME = document.title.split(':')[0];

  /* ── small helpers ── */
  const $ = s => document.querySelector(s);
  const h = (tag, props, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || (v === false && !k.startsWith('aria-'))) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true && !k.startsWith('aria-') ? '' : v);
    }
    el.append(...kids.flat().filter(x => x != null && x !== false));
    return el;
  };
  const ICONS = {
    terms: '<path d="M3 5h18v14H3z"/><path d="m7 9 3 3-3 3M13 15h4"/>', agents: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    tasks: '<path d="M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z"/>', changes: '<path d="M12 4v8M8 8h8M8 18h8"/>', plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>', max: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>', stop: '<path d="M7 7h10v10H7z"/>',
    helper: '<circle cx="12" cy="6" r="2.5"/><circle cx="6" cy="17" r="2.5"/><circle cx="18" cy="17" r="2.5"/><path d="m11 8.500-4 6.500M13 8.500l4 6.500M8.500 17h7"/>',
    mic: '<path d="M12 4a2.500 2.500 0 0 1 2.500 2.500v5a2.500 2.500 0 0 1-5 0v-5A2.500 2.500 0 0 1 12 4zM6.500 11.500a5.500 5.500 0 0 0 11 0M12 17v3"/>',
    look: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16a8 8 0 0 0 0-16z" fill="currentColor"/>', send: '<path d="M5 12h14M13 6l6 6-6 6"/>', folder: '<path d="M3 6h6l2 2h10v11H3z"/>',
  };
  const icon = name => {
    const t = document.createElement('template');
    t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`; // only the drawings above
    return t.content.firstChild;
  };
  const button = (cls, name, text, onclick, more) => h('button', { ...more, type: 'button', class: cls, onclick, ...(text ? {} : { title: name }), 'aria-label': text === name ? null : name }, text);
  const iconButton = (pic, name, onclick) => h('button', { type: 'button', class: 'ib', title: name, 'aria-label': name, onclick }, icon(pic));
  const toastBox = h('div', { class: 'toast', role: 'status' });
  let toastTimer = 0;
  const toast = text => {
    toastBox.textContent = text; toastBox.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastBox.classList.remove('on'), 4200);
  };

  /* ── terminals ── */
  const STOP = Symbol('stopped');
  let terms = [], count = 0, now = null, big = null, view = 'terms', slots = 0; // slots: 0 = as many as there are
  const listeners = new Set(); // told when a terminal changes its state
  const grid = h('div', { class: 'grid' });

  const print = (t, text = '', look = '') => {
    const stick = t.body.scrollHeight - t.body.scrollTop - t.body.clientHeight < 40;
    t.out.append(h('div', { class: look }, text || '\u200b'));
    while (t.out.childElementCount > 300) t.out.firstChild.remove();
    if (stick) t.body.scrollTop = t.body.scrollHeight;
  };
  const promptOf = t => t.ask ? 'Answer 1 or 2: ' : t.agent ? '> ' : MULTI ? `PS C:\\rocket-app${t.cwd ? '\\' + t.cwd.replace(/\//g, '\\') : ''}> ` : `rocket-app${t.cwd ? '/' + t.cwd : ''}> `;
  const setState = (t, state) => {
    t.state = state;
    t.el.dataset.state = state;
    t.badge.textContent = LABEL[state];
    t.name.textContent = t.agent ? AGENTS[t.agent] : t.title;
    t.stop.hidden = !t.job;
    t.prompt.textContent = promptOf(t);
    t.line.classList.toggle('busy', !!t.job && !t.ask);
    drawAsk(t);
    if (t.ask) t.body.scrollTop = t.body.scrollHeight; // the bar with the buttons takes room
    listeners.forEach(f => f(t));
    refresh();
  };

  /** runs steps in a terminal; stop() ends them at the next wait */
  const start = async (t, work) => {
    const mine = t.job = { fail: null };
    setState(t, 'working');
    const wait = ms => new Promise((ok, no) => { mine.fail = no; setTimeout(ok, ms); });
    const alive = () => { if (t.job !== mine) throw STOP; };
    let end = 'done';
    try {
      end = await work({
        wait: async ms => { await wait(ms); alive(); },
        play: async steps => { for (const [ms, text, look] of steps) { await wait(ms); alive(); print(t, text, look); } },
        ask: question => new Promise((ok, no) => { mine.fail = no; t.ask = { ...question, answer: ok }; setState(t, 'needs'); }),
      }) || 'done';
    } catch (e) {
      if (e !== STOP) throw e;
      return;
    }
    if (t.job !== mine) return;
    t.job = null;
    setState(t, end);
  };
  const stop = (t, quiet) => {
    const job = t.job;
    if (!job) return;
    t.job = null; t.ask = null; t.task = '';
    job.fail?.(STOP);
    if (!quiet) { print(t, '^C', 'dim'); setState(t, 'idle'); }
  };
  const answer = (t, yes) => {
    const q = t.ask;
    if (!q) return;
    t.ask = null;
    print(t, yes ? '❯ Yes' : '❯ No', 'dim');
    setState(t, 'working');
    q.answer(yes);
  };

  const agentTask = (t, task) => start(t, async run => {
    const plan = disk.plan(task);
    t.task = task;
    refresh();
    await run.play(plan.steps.map(([ms, text]) => [ms, '● ' + text]));
    plan.apply?.();
    refresh();
    const { ask } = plan;
    print(t); print(t, ask.title, 'key'); print(t, '  ' + ask.command);
    if (ask.risk) print(t, '  ' + ask.risk, 'bad');
    print(t, '  1. Yes'); print(t, '  2. No');
    if (await run.ask(ask)) {
      await run.play(ask.steps);
      plan.after?.();
      print(t, '● ' + plan.done, 'ok');
      t.last = plan.done;
    } else {
      await run.wait(400);
      t.last = plan.apply ? 'It left the command out. ' + plan.done : 'It changed nothing.';
      print(t, '● ' + t.last);
    }
    print(t, '');
  });
  const startAgent = (t, agent, task) => {
    t.agent = agent; t.task = '';
    print(t, `${AGENTS[agent]}, demo version`, 'key');
    print(t, 'No AI here: it plays a script for every task. Type one, for example: fix the countdown', 'dim');
    setState(t, 'idle');
    if (task) { print(t, '> ' + task); agentTask(t, task); }
  };

  const enter = (t, text) => {
    const line = text.trim();
    if (t.ask) {
      if (/^(1|y|yes|ja|j)$/i.test(line)) answer(t, true);
      else if (/^(2|n|no|nein)$/i.test(line)) answer(t, false);
      else if (line) print(t, 'Type 1 for yes or 2 for no.', 'dim');
      return;
    }
    if (t.job) { if (line) print(t, 'Still busy. Ctrl+C or Stop ends it.', 'dim'); return; }
    print(t, promptOf(t) + text, 'typed');
    if (!line) return;
    if (t.past[t.past.length - 1] !== line) t.past.push(line);
    t.pos = t.past.length;
    if (t.agent) {
      if (/^\/?(exit|quit)$/i.test(line)) { t.agent = null; t.task = ''; print(t, 'Back in the shell.', 'dim'); return setState(t, 'idle'); }
      return void agentTask(t, line);
    }
    const r = disk.run(t.cwd, line);
    if (r.exit) return close(t);
    if (r.clear) t.out.replaceChildren();
    r.out.forEach(([s, look]) => print(t, s, look));
    if (r.cwd != null) t.cwd = r.cwd;
    if (r.agent) return startAgent(t, r.agent, r.task);
    if (r.steps) return void start(t, async run => { await run.play(r.steps); if (r.forever) await new Promise((_, no) => { t.job.fail = no; }); return r.end; });
    setState(t, 'idle');
  };

  const drawAsk = t => {
    if (MULTI) return; // the real one has no buttons either: you answer in the terminal
    t.bar.hidden = !t.ask;
    if (!t.ask) return t.bar.replaceChildren();
    t.bar.replaceChildren(...askParts(t));
  };
  const askParts = t => [
    h('b', {}, t.ask.title), h('code', {}, t.ask.command), t.ask.risk && h('span', { class: 'risk' }, t.ask.risk),
    h('div', { class: 'row' }, button('btn solid', 'Allow once', 'Allow once', () => answer(t, true)), button('btn danger', 'Deny', 'Deny', () => answer(t, false))),
  ].filter(Boolean);

  const open = ({ agent, task, quiet } = {}) => {
    if (terms.length >= MOST) { toast(`${MOST} terminals is the limit here. Close one first.`); return null; }
    const t = { id: ++count, title: MULTI ? `PowerShell ${count}` : count > 1 ? `Shell ${count - 1}` : 'Shell', cwd: '', state: 'idle', agent: null, task: '', job: null, ask: null, past: [], pos: 0 };
    t.name = h('b'); t.badge = h('span', { class: 'badge' }); t.out = h('div', { class: 'out', role: 'log' });
    t.prompt = h('span', { class: 'prompt' });
    t.input = h('input', { type: 'text', 'aria-label': `Type into ${t.title}`, autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'send' });
    t.line = h('form', { class: 'line', onsubmit: e => { e.preventDefault(); const text = t.input.value; t.input.value = ''; enter(t, text); t.body.scrollTop = t.body.scrollHeight; } }, t.prompt, t.input);
    t.body = h('div', { class: 'body' }, t.out, t.line);
    t.bar = h('div', { class: 'askbar', hidden: true });
    t.stop = iconButton('stop', 'Stop', () => stop(t)); t.stop.hidden = true;
    t.el = h('section', { class: 'pane', 'aria-label': t.title },
      h('header', {}, !MULTI && h('i', { class: 'lamp' }), t.name, KITE && h('span', { class: 'where' }, 'rocket-app'), t.badge, h('span', { class: 'grow' }), t.stop,
        !MULTI && iconButton('max', 'Full size', () => { big = big === t ? null : t; focus(t); arrange(); }), iconButton('x', `Close ${t.title}`, () => close(t))),
      t.body, t.bar);
    t.el.addEventListener('pointerdown', () => focus(t, false));
    t.body.addEventListener('click', () => { if (!String(getSelection())) t.input.focus({ preventScroll: true }); });
    t.input.addEventListener('focus', () => { focus(t, false); lastField = { el: t.input, send: () => t.line.requestSubmit() }; });
    t.input.addEventListener('keydown', e => keys(t, e));
    terms.push(t);
    grid.append(t.el);
    setState(t, 'idle');
    if (big) big = null;
    if (!quiet) focus(t); else if (!now) focus(t, false);
    arrange();
    if (agent) startAgent(t, agent, task);
    return t;
  };
  const close = t => {
    const at = terms.indexOf(t);
    stop(t, true);
    terms = terms.filter(x => x !== t);
    t.state = 'closed';
    listeners.forEach(f => f(t));
    t.el.remove();
    if (big === t) big = null;
    if (now === t) { now = null; const next = terms[Math.max(0, at - 1)]; if (next) focus(next); }
    arrange();
    refresh();
  };
  const focus = (t, keyboard = fine) => {
    now = t;
    terms.forEach(x => x.el.classList.toggle('now', x === t));
    if (slots) arrange();
    if (keyboard && view === 'terms') t.input.focus({ preventScroll: true });
  };
  const jump = t => { show('terms'); if (big) big = t; focus(t); arrange(); t.el.scrollIntoView({ block: 'nearest' }); };

  /* as square as it gets; a shorter last row stretches */
  const arrange = () => {
    let seen = terms;
    if (big) seen = [big];
    else if (slots && terms.length > slots) { const first = Math.min(Math.max(0, terms.indexOf(now) - slots + 1), terms.length - slots); seen = terms.slice(first, first + slots); }
    const cols = Math.ceil(Math.sqrt(seen.length)) || 1, last = seen.length % cols;
    terms.forEach(t => { t.el.hidden = !seen.includes(t); });
    seen.forEach((t, i) => { t.el.style.gridColumn = `span ${6 / (last && i >= seen.length - last ? last : cols)}`; });
    empty.hidden = terms.length > 0;
  };

  const keys = (t, e) => {
    const input = t.input;
    if (e.ctrlKey && e.key === 'c' && input.selectionStart === input.selectionEnd && !String(getSelection())) { e.preventDefault(); if (t.job) stop(t); else { print(t, promptOf(t) + input.value + '^C', 'typed'); input.value = ''; } }
    else if (e.ctrlKey && e.key === 'l') { e.preventDefault(); t.out.replaceChildren(); }
    else if (e.key === 'Tab' && !e.shiftKey && !t.agent && input.value) { const full = disk.complete(t.cwd, input.value); if (full !== input.value) { e.preventDefault(); input.value = full; } }
    else if (!e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && t.past.length) {
      e.preventDefault();
      t.pos = Math.min(t.past.length, Math.max(0, t.pos + (e.key === 'ArrowUp' ? -1 : 1)));
      input.value = t.past[t.pos] || '';
    }
  };
  addEventListener('keydown', e => {
    if (!e.altKey || e.ctrlKey || !/^Arrow/.test(e.key) || view !== 'terms' || !now) return;
    e.preventDefault(); // Alt+Left would leave the page
    const a = now.el.getBoundingClientRect(), side = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const near = terms.filter(t => t !== now && !t.el.hidden).map(t => {
      const b = t.el.getBoundingClientRect(), dx = b.x + b.width / 2 - a.x - a.width / 2, dy = b.y + b.height / 2 - a.y - a.height / 2;
      return { t, ahead: dx * side[0] + dy * side[1], off: Math.abs(dx * side[1]) + Math.abs(dy * side[0]) };
    }).filter(x => x.ahead > 20).sort((x, y) => x.ahead + x.off * 2 - y.ahead - y.off * 2)[0];
    if (near) focus(near.t);
  });
  if (MULTI) {
    let size = 15;
    grid.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); size = Math.min(28, Math.max(10, size - Math.sign(e.deltaY))); grid.style.fontSize = size + 'px'; }, { passive: false });
  }

  /* ── the other views ── */
  const views = {}; // name: { el, draw }
  const nav = h('nav', { 'aria-label': 'Views' });
  const show = name => {
    view = name;
    for (const [k, v] of Object.entries(views)) v.el.hidden = k !== name;
    nav.querySelectorAll('button').forEach(b => b.setAttribute('aria-current', b.dataset.view === name));
    if (name === 'helper') chatInput.focus({ preventScroll: true });
    refresh();
  };
  let drawing = 0;
  const refresh = () => { if (!drawing) drawing = requestAnimationFrame(() => { drawing = 0; draw(); }); };
  const waitingFor = () => terms.filter(t => t.state === 'needs');
  const draw = () => {
    const n = waitingFor().length;
    document.title = (n ? `(${n}) ` : '') + `${NAME}: try it live`;
    nav.querySelectorAll('[data-view=agents] .count').forEach(c => { c.textContent = n; c.hidden = !n; });
    views[view]?.draw?.();
    lamps?.replaceChildren(...terms.map(t => h('button', { type: 'button', title: `${t.name.textContent}: ${LABEL[t.state]}`, 'aria-label': `${t.name.textContent}: ${LABEL[t.state]}`, 'data-state': t.state, onclick: () => jump(t) }, h('i', { class: 'lamp' }))));
  };
  const empty = h('div', { class: 'empty', hidden: true }, h('b', {}, 'No terminals open'), button('btn solid', 'New terminal', 'New terminal', () => open()));
  views.terms = { el: h('div', { class: 'view' }, grid, empty) };

  const agentList = h('div', { class: 'list' });
  views.agents = { el: h('div', { class: 'view scroll' }, agentList), draw: () => {
    const order = ['needs', 'error', 'working', 'done', 'idle'];
    agentList.replaceChildren(...[...terms].sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state)).map(t => h('article', { class: 'card', 'data-state': t.state },
      h('button', { type: 'button', class: 'card-main', onclick: () => jump(t) }, h('i', { class: 'lamp' }), h('span', {}, h('b', {}, t.name.textContent), h('small', {}, t.task || 'rocket-app')), h('span', { class: 'badge' }, LABEL[t.state])),
      t.ask && h('div', { class: 'askbar' }, askParts(t)))));
    if (!terms.length) agentList.append(h('p', { class: 'dim' }, 'Nothing is running.'));
  } };

  /* tasks and changes: Kite Lite */
  const tasks = [{ text: 'Fix the countdown', at: 'todo' }, { text: 'Add a dark theme', at: 'todo' }, { text: 'Describe the start in the README', at: 'todo' }];
  if (LITE) {
    const COLS = [['todo', 'To do'], ['doing', 'Doing'], ['done', 'Done']];
    const bodies = {}, board = h('div', { class: 'board' });
    for (const [key, label] of COLS) {
      bodies[key] = h('div', { class: 'col-body' });
      const field = key === 'todo' && h('input', { class: 'field', type: 'text', placeholder: 'Add a task and press Enter', 'aria-label': 'Add a task', maxlength: 200 });
      board.append(h('section', { class: 'col' }, h('h2', {}, label), field && h('form', { onsubmit: e => { e.preventDefault(); if (field.value.trim() && tasks.length < 40) { tasks.push({ text: field.value.trim(), at: 'todo' }); field.value = ''; draw(); } } }, field), bodies[key]));
    }
    views.tasks = { el: h('div', { class: 'view scroll' }, board), draw: () => {
      for (const [key] of COLS) bodies[key].replaceChildren(...tasks.filter(k => k.at === key).map(k => h('article', { class: 'task' }, h('p', {}, k.text), h('div', { class: 'row' },
        key === 'todo' && button('btn', 'Start', 'Start', () => { const t = open({ agent: 'claude', task: k.text, quiet: true }); if (t) { k.term = t; k.at = 'doing'; draw(); } }),
        k.term && terms.includes(k.term) && button('btn', 'Show', 'Show', () => jump(k.term)),
        h('span', { class: 'grow' }), k.term && key === 'doing' && h('small', { 'data-state': k.term.state }, LABEL[k.term.state] || 'Closed'),
        iconButton('x', `Remove: ${k.text}`, () => { tasks.splice(tasks.indexOf(k), 1); draw(); })))));
    } };
    listeners.add(t => tasks.forEach(k => { if (k.term === t && k.at === 'doing') { if (t.state === 'done') k.at = 'done'; if (t.state === 'closed') { k.at = 'todo'; k.term = null; } } }));

    let chosen = '';
    const fileList = h('div', { class: 'files' }), diffBox = h('div', { class: 'diff', tabindex: 0, 'aria-label': 'What changed' });
    views.changes = { el: h('div', { class: 'view' }, h('div', { class: 'changes' }, fileList, diffBox)), draw: () => {
      const all = disk.changes(), one = all.find(c => c.path === chosen) || all[0];
      fileList.replaceChildren(...(all.length ? all.map(c => h('button', { type: 'button', 'aria-current': c === one, onclick: () => { chosen = c.path; draw(); } }, h('code', {}, c.code), c.path)) : [h('p', { class: 'dim' }, 'No changes yet. Give an agent a task, or type echo hello > file.txt')]));
      diffBox.replaceChildren(...(one ? one.lines.map(([s, text]) => h('div', { class: s === '+' ? 'a' : s === '-' ? 'd' : '' }, `${s} ${text}`)) : []));
    } };
  }

  /* the Helper: Kite. It passes a task to a demo agent and tells what happens to it. */
  const chat = h('div', { class: 'chat', role: 'log' });
  const chatInput = h('textarea', { rows: 1, placeholder: 'What should be done?', 'aria-label': 'What should be done?', maxlength: 400, enterkeyhint: 'send' });
  if (KITE) {
    const bubble = (who, ...parts) => { const b = h('div', { class: 'bubble ' + who }, parts); chat.append(b); chat.parentElement.scrollTop = chat.parentElement.scrollHeight; return b; };
    const ask = text => {
      bubble('you', text);
      const t = open({ agent: 'claude', quiet: true });
      if (!t) return bubble('it', `All ${MOST} terminals are taken. Close one, then ask again.`);
      bubble('it', 'I started an agent for this. ', button('link', 'Show it', 'Show it', () => { if (terms.includes(t)) jump(t); }));
      let box = null;
      const follow = x => {
        if (x !== t) return;
        if (t.state === 'needs' && !box) box = bubble('it', h('span', {}, 'It needs you.'), h('div', { class: 'askbar' }, askParts(t)));
        else if (t.state !== 'needs' && box) { box.replaceChildren('It asked for a permission, and you answered.'); box = null; }
        if (t.state === 'done') { bubble('it', t.last || 'It is finished.'); listeners.delete(follow); }
        if (t.state === 'closed' || (t.state === 'idle' && !t.job && t.task === '' && t.told)) { bubble('it', 'The agent was stopped.'); listeners.delete(follow); }
        if (t.state === 'working') t.told = true;
      };
      listeners.add(follow);
      print(t, '> ' + text); agentTask(t, text);
    };
    const form = h('form', { class: 'composer', onsubmit: e => { e.preventDefault(); const text = chatInput.value.trim(); if (!text) return; chatInput.value = ''; ask(text); } },
      chatInput, iconButton('mic', 'Speak (Ctrl+Space)', () => voice()), h('button', { type: 'submit', class: 'ib go', title: 'Send', 'aria-label': 'Send' }, icon('send')));
    chatInput.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
    chatInput.addEventListener('focus', () => { lastField = { el: chatInput, send: () => form.requestSubmit() }; });
    chat.append(h('div', { class: 'bubble it' }, 'Tell me what you want done and I start an agent for it. In this demo there is no AI, so the agents play a script.',
      h('div', { class: 'row' }, ['Fix the countdown', 'Add a dark theme', 'Clean up the project'].map(s => button('btn', s, s, () => ask(s))))));
    views.helper = { el: h('div', { class: 'view helper' }, h('div', { class: 'chat-scroll' }, chat), form) };
  }

  /* ── speech to text: Kite. The browser listens; this page only gets the words. ── */
  let lastField = null, listening = null, agreed = false, wanted = false;
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  const heard = h('p', {}, ''), pill = h('div', { class: 'pill', hidden: true, role: 'status' }, h('i'), heard, button('btn', 'Stop listening', 'Stop', () => quietNow()));
  const langs = [...new Set([navigator.language || 'en-US', 'en-US', 'de-CH', 'de-DE', 'fr-FR', 'it-IT'])];
  const langName = l => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(l); } catch { return l; } };
  const langPick = h('select', { 'aria-label': 'Language' }, langs.map(l => h('option', { value: l }, langName(l))));
  const permit = h('dialog', { class: 'dialog', 'aria-labelledby': 'permit-title' });
  const onDevice = async lang => { try { return await Speech.available({ langs: [lang], processLocally: true }) === 'available'; } catch { return false; } };
  const quietNow = () => { wanted = false; listening?.stop(); };
  const listen = async () => {
    const lang = langPick.value, local = await onDevice(lang);
    if (listening) return;
    if (!lastField?.el.isConnected || lastField.el.closest('[hidden]')) { if (view === 'terms' && now) now.input.focus(); else { show('helper'); chatInput.focus(); } }
    const field = lastField, rec = new Speech();
    rec.lang = lang; rec.continuous = true; rec.interimResults = true;
    if (local) rec.processLocally = true;
    rec.onresult = e => {
      let live = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const text = e.results[i][0].transcript;
        if (!e.results[i].isFinal) { live += text; continue; }
        const m = text.trim().match(/^(.*?)[\s,.]*\b(send it|schick(?:e)? es ab|abschicken|absenden)[\s.!]*$/i);
        const words = m ? m[1] : text.trim();
        if (words) field.el.value = (field.el.value.trimEnd() + ' ' + words).trimStart();
        if (m) { quietNow(); field.send(); }
      }
      heard.textContent = live || 'Listening. End with “send it”.';
    };
    rec.onerror = e => {
      const why = { 'not-allowed': 'The microphone is blocked for this page. The browser’s address bar has the switch.', 'service-not-allowed': 'This browser does not allow speech recognition.', 'audio-capture': 'No microphone was found.', network: 'The browser could not reach its speech service.', 'language-not-supported': 'The browser does not know this language.', 'no-speech': 'I heard nothing.' }[e.error];
      if (why) toast(why);
    };
    rec.onend = () => { listening = null; pill.hidden = true; document.body.classList.remove('hears'); field.el.focus({ preventScroll: true }); };
    try { rec.start(); } catch { return toast('The browser could not start listening.'); }
    listening = rec; heard.textContent = 'Listening. End with “send it”.'; pill.hidden = false; document.body.classList.add('hears');
    if (!wanted) rec.stop(); // the key was let go before it began
  };
  const voice = async () => {
    if (listening) return quietNow();
    if (!Speech) return toast('This browser has no speech recognition. Chrome, Edge and Safari have it.');
    wanted = true;
    if (agreed) return listen();
    const local = await onDevice(langPick.value);
    if (permit.open) return;
    permit.replaceChildren(h('h2', { id: 'permit-title' }, 'Speak instead of typing'),
      h('p', {}, local ? 'Your browser turns speech into text on this device.' : 'Your browser does the listening, and it may send the sound to its maker for that, for example Google or Microsoft.'),
      h('p', {}, 'This page only gets the words and keeps nothing. The real Kite does all of it on your own PC.'),
      h('label', {}, 'Language ', langPick),
      h('div', { class: 'row' }, button('btn', 'Not now', 'Not now', () => permit.close()), button('btn solid', 'Start listening', 'Start listening', () => { agreed = true; wanted = true; permit.close(); listen(); }, { autofocus: true })));
    permit.showModal();
  };
  if (KITE) {
    let held = 0;
    addEventListener('keydown', e => { if (e.code !== 'Space' || !e.ctrlKey) return; e.preventDefault(); if (e.repeat) return; held = Date.now(); voice(); });
    addEventListener('keyup', e => { if ((e.code !== 'Space' && e.key !== 'Control') || !held) return; const long = Date.now() - held > 600; held = 0; if (long && agreed) quietNow(); }); // held: until you let go; tapped: until the next tap
    addEventListener('pagehide', quietNow);
  }

  /* ── the window ── */
  const root = document.documentElement;
  root.dataset.theme = KITE && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'; // like the apps: Kite follows the system, the others start dark
  const look = () => { root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light'; };
  const item = (name, pic, label) => h('button', { type: 'button', 'data-view': name, onclick: () => show(name) }, icon(pic), h('span', {}, label), name === 'agents' && h('b', { class: 'count', hidden: true }));
  const logo = $('link[rel=icon]').href;
  const brand = h('div', { class: 'brand' }, h('img', { src: logo, alt: '', width: 28, height: 28 }), h('span', {}, NAME));
  let lamps = null;
  const add = h('button', { type: 'button', class: 'btn solid', onclick: () => { show('terms'); open(); } }, icon('plus'), 'New terminal');
  const main = h('div', { class: 'main' });
  if (MULTI) {
    main.append(h('div', { class: 'top' }, brand, h('span', { class: 'grow' }), add), views.terms.el);
    $('#app').append(main);
  } else {
    const agent = h('select', { 'aria-label': 'New agent', class: 'btn pick' }, h('option', { value: '' }, 'New agent'), Object.entries(AGENTS).map(([k, v]) => h('option', { value: k }, v)));
    agent.addEventListener('change', () => { const a = agent.value; agent.value = ''; show('terms'); open({ agent: a }); });
    nav.append(...(KITE ? [item('agents', 'agents', 'Agents'), item('helper', 'helper', 'Helper'), item('terms', 'terms', 'Workspace')]
      : [item('terms', 'terms', 'Terminals'), item('agents', 'agents', 'Agents'), item('tasks', 'tasks', 'Tasks'), item('changes', 'changes', 'Changes')]));
    const side = h('aside', { class: 'side' }, brand, nav, h('div', { class: 'proj' }, icon('folder'), h('span', {}, 'rocket-app')), h('span', { class: 'grow' }),
      KITE && h('button', { type: 'button', class: 'voice', onclick: () => voice() }, h('i', {}, icon('mic')), h('span', {}, h('b', {}, 'Kite Voice'), h('small', {}, 'Ctrl+Space'))),
      h('button', { type: 'button', class: 'side-item', onclick: look }, icon('look'), h('span', {}, 'Light or dark')));
    const top = h('div', { class: 'top' });
    if (KITE) {
      const sizes = [0, 1, 2, 3, 4, 6].map(n => h('button', { type: 'button', 'aria-pressed': n === 0, 'aria-label': n ? `Show ${n}` : 'Automatic layout', onclick: e => {
        slots = n; big = null; show('terms');
        sizes.forEach(b => b.setAttribute('aria-pressed', b === e.currentTarget));
        while (n > terms.length) if (!open({ quiet: true })) break;
        arrange();
      } }, n ? String(n) : 'Auto'));
      const clock = h('span', { class: 'clock' }), tick = () => { clock.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
      tick(); setInterval(tick, 5000);
      top.append(h('span', { class: 'tab' }, 'Workspace 1'), h('span', { class: 'grow' }), h('div', { class: 'sizes', role: 'group', 'aria-label': 'Layout' }, sizes), agent, add, clock);
    } else {
      lamps = h('div', { class: 'lamps', 'aria-label': 'Running agents' });
      const all = h('dialog', { class: 'dialog' }), text = h('input', { class: 'field', type: 'text', 'aria-label': 'One message to every agent', placeholder: 'For example: run the tests', maxlength: 200 });
      all.append(h('h2', {}, 'Ask all'), h('form', { onsubmit: e => {
        e.preventDefault();
        const to = terms.filter(t => t.agent && !t.job), line = text.value.trim();
        if (!line) return;
        text.value = ''; all.close();
        if (!to.length) return toast('No agent is free. Start one with New agent.');
        show('terms'); to.forEach(t => enter(t, line));
      } }, text, h('div', { class: 'row' }, button('btn', 'Cancel', 'Cancel', () => all.close()), h('button', { type: 'submit', class: 'btn solid' }, 'Send to all agents'))));
      document.body.append(all);
      top.append(h('b', { class: 'title' }, 'rocket-app'), lamps, h('span', { class: 'grow' }), button('btn', 'Ask all', 'Ask all', () => all.showModal()), agent, add);
    }
    main.append(top, ...Object.values(views).map(v => v.el));
    $('#app').append(side, main);
  }
  document.body.append(toastBox, ...(KITE ? [pill, permit] : []));

  /* how it looks when you arrive: one free shell, and next to it something is already going on */
  const first = open({ quiet: true });
  show('terms');
  if (MULTI) { print(first, 'Type help and press Enter.', 'dim'); open({ quiet: true }); }
  else { print(first, 'This terminal is yours. Type help and press Enter.', 'dim'); open({ agent: 'claude', task: 'fix the countdown', quiet: true }); }
  focus(first);
})();

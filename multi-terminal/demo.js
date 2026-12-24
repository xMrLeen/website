/* A copy of the Multi Terminal window to play with. Nothing runs in it; it uses the app's own way of arranging the grid. */
'use strict';
(() => {
  const app = document.getElementById('demo');
  const MOST = 9, GAP = 8;
  const LINES = [
    ['git status --short', ' M src/launch.js\n?? src/abort.js'],
    ['Get-Content notes.txt', 'buy coins\nfix the countdown'],
    ['node src/server.js', 'listening on port 3000'],
    ['Get-ChildItem -Name', 'README.md\npackage.json\nsrc'],
    ['git log --oneline', 'c77a882 start'],
    ['npm test', '14 passed'],
  ];
  const make = (tag, props = {}, ...children) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children);
    return el;
  };

  const plus = make('button', { type: 'button', className: 'add', textContent: '+ New terminal' });
  const grid = make('div', { className: 'grid' });
  const empty = make('div', { className: 'empty', hidden: true }, make('b', { textContent: 'No terminals open' }), make('span', { textContent: 'Press New terminal' }));
  grid.append(empty);
  app.replaceChildren(make('header', {}, make('span', {}, make('img', { src: '/website/shared/multi.svg', alt: '', width: 30, height: 30 }), 'Multi Terminal'), plus), grid);
  document.getElementById('note').textContent = 'Try it: open more, close some, click one. This is a demo, and nothing runs in it. The real app is for Windows.';

  let terms = [], count = 0, now = null, touched = false;

  /* as square as it gets; a shorter last row stretches to fill the window */
  const arrange = (moving = true) => {
    const cols = Math.ceil(Math.sqrt(terms.length)) || 1, rows = Math.ceil(terms.length / cols) || 1;
    const high = (grid.clientHeight - GAP * (rows - 1)) / rows;
    terms.forEach((t, i) => {
      const row = Math.floor(i / cols), inRow = Math.min(cols, terms.length - row * cols);
      const wide = (grid.clientWidth - GAP * (inRow - 1)) / inRow;
      const to = { left: (i % cols) * (wide + GAP), top: row * (high + GAP), width: wide, height: high };
      if (still || !moving || t.fresh) gsap.set(t.el, to);
      else gsap.to(t.el, { ...to, duration: .55, ease: 'power3.out', overwrite: 'auto' });
      if (t.fresh && !still && moving) gsap.fromTo(t.el, { scale: .7, opacity: 0 }, { scale: 1, opacity: 1, duration: .5, ease: 'back.out(1.7)' });
      t.fresh = false;
    });
    empty.hidden = terms.length > 0;
    plus.disabled = terms.length >= MOST;
  };

  const focus = t => {
    now = t;
    terms.forEach(x => x.el.classList.toggle('now', x === t));
  };

  const type = (pre, [command, answer]) => {
    const typed = make('b');
    pre.append('PS C:\\rocket-app> ', typed);
    const finish = () => { typed.textContent = command; pre.append(`\n${answer}\nPS C:\\rocket-app> `); };
    if (still) return finish();
    const at = { n: 0 };
    return gsap.to(at, { n: command.length, duration: command.length * .045, delay: .5, ease: 'none', onUpdate: () => { typed.textContent = command.slice(0, Math.round(at.n)); }, onComplete: finish });
  };

  const open = () => {
    if (terms.length >= MOST) return;
    const name = `PowerShell ${++count}`;
    const x = make('button', { type: 'button', textContent: '×' });
    x.setAttribute('aria-label', `Close ${name}`);
    const pre = make('pre');
    const t = { fresh: true, el: make('div', { className: 'term' }, make('div', { className: 'head' }, name, x), pre) };
    t.typing = type(pre, LINES[(count - 1) % LINES.length]);
    t.el.addEventListener('click', () => { touched = true; focus(t); });
    x.addEventListener('click', e => { e.stopPropagation(); touched = true; close(t); });
    terms.push(t);
    grid.append(t.el);
    arrange();
    focus(t);
  };

  const close = t => {
    const at = terms.indexOf(t);
    terms = terms.filter(x => x !== t);
    t.typing?.kill();
    gsap.killTweensOf(t.el);
    t.el.remove();
    if (!terms.length) count = 0;
    arrange();
    if (now === t) focus(terms[Math.max(0, at - 1)] || null);
    plus.focus({ preventScroll: true });
  };

  plus.addEventListener('click', () => { touched = true; open(); });
  new ResizeObserver(() => arrange(false)).observe(grid);

  /* it opens four by itself, unless you were faster */
  open();
  if (still) { open(); open(); open(); }
  else [1, 2, 3].forEach(i => gsap.delayedCall(1.4 + i * 1.1, () => { if (!touched) open(); }));
})();

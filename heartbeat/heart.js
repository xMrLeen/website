/* The monitor at the bottom edge, the clips, the maps and the heat view. Without this file the page shows the pictures. */
'use strict';
(() => {
  const $ = (sel, from = document) => from.querySelector(sel), $$ = (sel, from = document) => [...from.querySelectorAll(sel)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── clips: loaded when they come near, playing only while they are seen ── */
  const clips = $$('video.clip'), seen = new Set();
  let paused = calm;
  const run = v => { if (!paused && seen.has(v)) v.play().catch(() => {}); else v.pause(); };
  const near = new IntersectionObserver(list => list.forEach(({ target: v, isIntersecting }) => {
    if (isIntersecting && !v.src) { v.src = v.dataset.src; near.unobserve(v); run(v); }
  }), { rootMargin: '60% 0px' });
  const view = new IntersectionObserver(list => list.forEach(({ target: v, isIntersecting }) => { isIntersecting ? seen.add(v) : seen.delete(v); run(v); }), { threshold: .15 });
  clips.forEach(v => { near.observe(v); view.observe(v); });
  const monitor = $('.monitor'), stop = $('button', monitor);
  const label = () => { stop.textContent = paused ? 'Play videos' : 'Pause videos'; stop.setAttribute('aria-pressed', String(paused)); };
  stop.addEventListener('click', () => { paused = !paused; label(); clips.forEach(run); });
  monitor.hidden = false; label();

  /* ── maps ── */
  const maps = $('.maps'), screen = $('video', maps), TRACE = { harbour: '#7fdcf2', souk: '#ffcf6b', village: '#e6eef0', yard: '#ff9a62' };
  maps.dataset.trace = TRACE.harbour;
  const buttons = $$('.pick li').map(li => {
    const b = document.createElement('button'), text = document.createElement('i'), span = $('span', li);
    b.type = 'button'; text.textContent = span.textContent; span.replaceChildren(text); b.append($('b', li), span); li.append(b);
    b.addEventListener('click', () => choose(li.dataset.map)); b.dataset.map = li.dataset.map; return b;
  });
  let turn = 0;
  function choose(map, first) {
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.map === map)));
    if (first || maps.dataset.map === map) return;
    maps.dataset.map = map; maps.dataset.trace = TRACE[map]; look(); const mine = ++turn; screen.classList.add('swap');
    setTimeout(() => {
      if (mine !== turn) return;
      screen.poster = screen.poster.replace(/[a-z]+\.webp$/, `${map}.webp`); screen.src = screen.dataset.src.replace(/[a-z]+\.mp4$/, `${map}.mp4`);
      const show = () => screen.classList.remove('swap'); screen.addEventListener('loadeddata', show, { once: true }); setTimeout(show, 900); run(screen);
    }, 300);
  }

  /* ── heat view ── */
  const compare = $('.compare'), slider = $('input', compare), set = x => compare.style.setProperty('--x', `${x}%`);
  slider.addEventListener('input', () => set(slider.value)); let touched = false; slider.addEventListener('pointerdown', () => { touched = true; });
  if (!calm) new IntersectionObserver((list, me) => { // shows once that the line can be moved
    if (!list[0].isIntersecting) return; me.disconnect(); const from = performance.now();
    (function sway(now) { const t = (now - from) / 2600; if (touched || t > 1) return; slider.value = 50 + Math.sin(t * Math.PI * 2) * 26 * (1 - t * .4); set(slider.value); requestAnimationFrame(sway); })(from);
  }, { threshold: .5 }).observe(compare);

  /* ── the monitor: one line, driven by the section in the middle of the window ── */
  const parts = $$('[data-bpm]'), canvas = $('canvas', monitor), g = canvas.getContext('2d'), count = $('b', monitor), title = $('h1'), play = $('#play');
  let target = 68, rate = 68, color = '#ff5674', phase = 0, revive = false, points = [], width = 0;
  function look() {
    const mid = innerHeight * .55, now = parts.findLast(p => p.getBoundingClientRect().top <= mid) ?? parts[0];
    target = +now.dataset.bpm; if (now.classList.contains('end') && revive) target = 82; color = now.dataset.trace;
  }
  addEventListener('scroll', look, { passive: true }); addEventListener('resize', look); look();
  for (const [on, off] of [['pointerenter', 'pointerleave'], ['focus', 'blur']]) { play.addEventListener(on, () => { revive = true; look(); }); play.addEventListener(off, () => { revive = false; look(); }); }
  choose('harbour', true);
  // one beat: small wave, sharp spike, slow wave
  const bump = (x, at, w) => Math.exp(-(((x - at) / w) ** 2)), wave = x => bump(x, .16, .035) * .14 - bump(x, .265, .012) * .16 + bump(x, .30, .014) - bump(x, .338, .014) * .30 + bump(x, .56, .06) * .24;
  const size = () => { const r = Math.min(devicePixelRatio, 2); width = canvas.clientWidth; canvas.width = width * r; canvas.height = 64 * r; g.setTransform(r, 0, 0, r, 0, 0); points = []; if (calm) still(); };
  const line = draw => { g.clearRect(0, 0, width, 64); g.lineWidth = 2.5; g.lineJoin = 'round'; g.strokeStyle = color; g.beginPath(); draw(); g.stroke(); };
  const y = v => 42 - v * 32;
  function still() { line(() => { for (let x = 0; x < width; x += 1.5) g.lineTo(x, y(wave(x / 150 % 1))); }); } // reduced motion: a drawing that does not move
  new ResizeObserver(size).observe(canvas); size();
  if (calm) { addEventListener('scroll', () => { count.textContent = target; still(); }, { passive: true }); return; }
  let last = performance.now(), shown = -1, carry = 0;
  const SPEED = 170; // pixels per second
  (function tick(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now; rate += (target - rate) * (1 - Math.exp(-dt * (target ? 2.2 : 1.6)));
    const n = rate < 4 ? 0 : Math.round(rate); if (n !== shown) { shown = n; count.textContent = n; }
    for (carry += dt * SPEED; carry >= 2; carry -= 2) {
      const before = phase; phase += 2 / SPEED * rate / 60; const alive = Math.min(1, rate / 40); points.push(wave(phase % 1) * alive);
      if (Math.floor(before + .7) !== Math.floor(phase + .7) && rate > 30) beat();
    }
    while (points.length * 2 > width) points.shift();
    if (!document.hidden) { line(() => points.forEach((v, i) => g.lineTo(width - (points.length - i) * 2, y(v)))); if (points.length) { g.fillStyle = color; g.beginPath(); g.arc(width - 4, y(points.at(-1)), 4, 0, 7); g.fill(); } }
    requestAnimationFrame(tick);
  })(last);
  /** The name and the last button feel every beat. */
  function beat() {
    const hit = scrollY < innerHeight ? title : revive ? play : null;
    hit?.animate([{ scale: 1 }, { scale: hit === title ? 1.022 : 1.07, offset: .18 }, { scale: 1 }], { duration: 420, easing: 'ease-out' });
  }

  /* ── the name leaves with the footage ── */
  gsap.to('.open video', { scale: 1.14, ease: 'none', scrollTrigger: { trigger: '.open', start: 'top top', end: 'bottom top', scrub: true } });
  gsap.to('.title', { yPercent: 34, opacity: 0, ease: 'none', scrollTrigger: { trigger: '.open', start: '30% top', end: 'bottom top', scrub: true } });
})();

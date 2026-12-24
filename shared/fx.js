/* The extra movement for the start page and the Chorus page. Nothing runs with reduced motion. */
'use strict';
(() => {
  if (still) return;
  document.documentElement.classList.add('fx');
  const fine = matchMedia('(pointer: fine)').matches;
  const all = sel => gsap.utils.toArray(sel);
  const add = (parent, tag, className = '', props = {}) => parent.appendChild(Object.assign(document.createElement(tag), { className, ...props }));
  const replay = { toggleActions: 'play none none reverse' };

  /* clouds, progress bar */
  const aurora = add(document.body, 'div', 'aurora');
  aurora.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 3; i++) add(aurora, 'i');
  gsap.to(add(document.body, 'div', 'progress'), { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: .2 } });

  if (fine) {
    /* ring behind the mouse, sparks on click */
    const ring = add(document.body, 'div', 'ring');
    const x = gsap.quickTo(ring, 'x', { duration: .35, ease: 'power3' });
    const y = gsap.quickTo(ring, 'y', { duration: .35, ease: 'power3' });
    addEventListener('pointermove', e => {
      x(e.clientX); y(e.clientY);
      ring.classList.add('on');
      ring.classList.toggle('over', !!e.target.closest('a, button'));
    }, { passive: true });
    addEventListener('pointerdown', e => {
      for (let i = 0; i < 9; i++) {
        const spark = add(document.body, 'i', 'spark');
        const a = i / 9 * Math.PI * 2;
        gsap.fromTo(spark, { x: e.clientX, y: e.clientY, rotation: a * 180 / Math.PI },
          { x: e.clientX + Math.cos(a) * 56, y: e.clientY + Math.sin(a) * 56, scaleX: 0, duration: .55, ease: 'power3.out', onComplete: () => spark.remove() });
      }
    });

    /* buttons lean towards the mouse and spring back */
    all('.button, .tabs .arrow, .bar nav a, .meta a, .about-it a').forEach(el => {
      el.addEventListener('pointermove', e => {
        const r = el.getBoundingClientRect();
        gsap.to(el, { x: (e.clientX - r.left - r.width / 2) * .35, y: (e.clientY - r.top - r.height / 2) * .5, duration: .3 });
      });
      el.addEventListener('pointerleave', () => gsap.to(el, { x: 0, y: 0, duration: .9, ease: 'elastic.out(1, .35)' }));
    });

    /* light on every picture; the ones that stand alone also tip towards the mouse */
    all('.card, .shot, .about figure img, .device, .rest dl div, .dots').forEach(el => {
      const host = el.tagName === 'IMG' ? el.parentElement : el;
      if (el.tagName !== 'IMG') add(host, 'i', 'glare');
      host.addEventListener('pointermove', e => {
        const r = host.getBoundingClientRect();
        host.style.setProperty('--mx', `${e.clientX - r.left}px`);
        host.style.setProperty('--my', `${e.clientY - r.top}px`);
      });
    });
    all('.about figure img, .device, .rest dl div, .crew li').forEach(el => {
      gsap.set(el, { transformPerspective: 800 });
      el.addEventListener('pointermove', e => {
        const r = el.getBoundingClientRect();
        gsap.to(el, { rotationY: ((e.clientX - r.left) / r.width - .5) * 22, rotationX: (.5 - (e.clientY - r.top) / r.height) * 18, scale: 1.04, duration: .4 });
      });
      el.addEventListener('pointerleave', () => gsap.to(el, { rotationY: 0, rotationX: 0, scale: 1, duration: 1, ease: 'elastic.out(1, .4)' }));
    });
  }

  /* things that never quite stand still */
  all('.card, .device img, .pane, .about figure').forEach((el, i) => {
    gsap.to(el, { y: -10, duration: 2.2 + (i % 3) * .4, delay: (i % 5) * .3, ease: 'sine.inOut', repeat: -1, yoyo: true });
  });
  all('.card').forEach(card => add(card, 'i', 'shine'));

  /* headings arrive letter by letter, text blocks rise */
  document.fonts.ready.then(() => {
    all('main h2').forEach(h => {
      const split = SplitText.create(h, { type: 'words,chars' });
      gsap.from(split.chars, { yPercent: 110, rotation: 24, opacity: 0, duration: .8, stagger: .025, ease: 'back.out(2.4)', scrollTrigger: { trigger: h, start: 'top 92%', ...replay } });
    });
    ScrollTrigger.refresh();
  });
  all('.about p:not(.lead), figcaption, .words > p, .helper > p, .pair p, .private p, .states dd').forEach(el => {
    gsap.from(el, { y: 36, opacity: 0, duration: .9, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 96%', ...replay } });
  });

  /* the bands of names lean with the speed of the scroll */
  const bands = all('.marquee');
  const lean = bands.map(b => gsap.quickTo(b, 'skewX', { duration: .5, ease: 'power3' }));
  ScrollTrigger.create({ start: 0, end: 'max', onUpdate: s => lean.forEach((to, i) => to(gsap.utils.clamp(-14, 14, s.getVelocity() / (i % 2 ? 220 : -220)))) });
  ScrollTrigger.addEventListener('scrollEnd', () => lean.forEach(to => to(0)));

  /* each new slide brings its words in one by one */
  const stage = document.querySelector('.stage');
  if (stage) {
    const parts = new Map();
    const enter = project => {
      if (!parts.has(project)) {
        parts.set(project, {
          name: SplitText.create(project.querySelector('h3'), { type: 'words,chars' }).chars,
          lead: SplitText.create(project.querySelector('.first'), { type: 'words' }).words,
        });
      }
      const { name, lead } = parts.get(project);
      const q = sel => project.querySelectorAll(sel);
      gsap.fromTo(name, { yPercent: 90, rotationX: -100, opacity: 0 }, { yPercent: 0, rotationX: 0, opacity: 1, duration: .7, stagger: .035, ease: 'back.out(2.2)', overwrite: true });
      gsap.fromTo(lead, { x: 40, opacity: 0 }, { x: 0, opacity: 1, duration: .6, stagger: .04, delay: .1, ease: 'power3.out', overwrite: true });
      gsap.fromTo(q('.kind'), { letterSpacing: '.7em', opacity: 0 }, { letterSpacing: '.14em', opacity: 1, duration: .8, ease: 'power3.out', overwrite: true });
      gsap.fromTo(q('.about-it p + p'), { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: .7, delay: .25, overwrite: true });
      gsap.fromTo(q('.meta li, .meta a'), { scale: 0, rotation: -12 }, { scale: 1, rotation: 0, duration: .6, stagger: .07, delay: .25, ease: 'back.out(3)', overwrite: true });
    };
    stage.addEventListener('slide', e => enter(e.detail));
    document.fonts.ready.then(() => { const now = stage.querySelector('.project.active'); if (now) enter(now); });
  }

  /* ── top of the start page ── */
  const hero = document.querySelector('.hero .intro');
  if (hero) {
    // the name breathes in a wave, and swells under the mouse
    const letters = [...hero.querySelectorAll('h1 span')].flatMap(word => {
      const chars = [...word.textContent].map(c => Object.assign(document.createElement('b'), { textContent: c }));
      word.replaceChildren(...chars);
      return chars;
    });
    gsap.to(letters, { y: -14, duration: .55, ease: 'sine.inOut', delay: 2.4, stagger: { each: .09, repeat: -1, yoyo: true, repeatDelay: 1.6 } });
    if (fine) document.querySelector('.hero').addEventListener('pointermove', e => {
      letters.forEach(b => {
        const r = b.getBoundingClientRect();
        const near = Math.max(0, 1 - Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) / 260);
        gsap.to(b, { fontStretch: `${100 + near * 25}%`, fontWeight: 800 + near * 100, scale: 1 + near * .16, color: near > .55 ? '#b7a2ff' : '#f4f4f8', duration: .3 });
      });
    });

    // a line that keeps naming the next project
    const names = [...document.querySelectorAll('.project h3')].map(h => h.textContent);
    const ticker = add(hero, 'p', 'ticker');
    ticker.setAttribute('aria-hidden', 'true');
    add(ticker, 'span', '', { textContent: 'I made ' });
    const reel = add(add(ticker, 'span', 'reel'), 'span');
    [...names, names[0]].forEach(n => add(reel, 'b', '', { textContent: n }));
    const roll = gsap.timeline({ repeat: -1, delay: 2 });
    names.forEach((_, i) => roll.to(reel, { yPercent: -100 * (i + 1) / (names.length + 1), duration: .7, ease: 'back.inOut(1.6)' }, '+=1.1'));

    // the projects float around the dots; a click goes there
    const orbit = add(document.querySelector('.hero .dots'), 'div', 'orbit');
    names.forEach((n, i) => {
      const chip = add(orbit, 'button', `chip c${i + 1}`, { type: 'button', textContent: n });
      chip.addEventListener('click', () => [...document.querySelectorAll('.names button')].find(b => b.textContent === n)?.click());
      gsap.from(chip, { scale: 0, opacity: 0, duration: .8, delay: 1.7 + i * .12, ease: 'back.out(2.5)' });
      gsap.to(chip, { x: (i % 2 ? 1 : -1) * 14, y: (i % 3 - 1) * 16 || 12, duration: 2 + i * .25, ease: 'sine.inOut', repeat: -1, yoyo: true });
    });
  }

  /* the big name at the very bottom rises letter by letter */
  const giant = document.querySelector('.giant');
  if (giant) document.fonts.ready.then(() => {
    const split = SplitText.create(giant, { type: 'chars' });
    gsap.from(split.chars, { yPercent: 100, fontWeight: 100, stagger: .06, ease: 'back.out(2)', scrollTrigger: { trigger: giant, start: 'top bottom', end: 'bottom bottom', scrub: .6 } });
  });

  /* ── Chorus page ── */
  const pre = document.querySelector('.pane pre');
  if (pre) {
    // the example terminal types what belongs to each state
    const SCRIPT = {
      needs: '> fix the login test\n  reading test/login.test.js\n  editing src/session.js\n  run npm test? (y/n)',
      working: '> add a dark mode\n  reading src/theme.css\n  editing 4 files\n  running the tests...',
      done: '> rename the config\n  12 files changed\n  all tests pass\n  done',
      error: '> build the app\n  compiling\n  error in main.js, line 12\n  hand it to an agent?',
    };
    let tween = null;
    const type = () => {
      const text = SCRIPT[pre.closest('.pane').dataset.state] || SCRIPT.needs;
      const at = { n: 0 };
      tween?.kill();
      tween = gsap.to(at, { n: text.length, duration: text.length * .028, ease: 'none', onUpdate: () => { pre.textContent = text.slice(0, Math.round(at.n)) + '▌'; } });
    };
    new MutationObserver(type).observe(pre.closest('.pane'), { attributeFilter: ['data-state'] });
    type();
  }
  const wave = document.querySelector('.wave');
  if (wave) gsap.to(wave.children, { opacity: .45, duration: .5, ease: 'sine.inOut', stagger: { each: .03, repeat: -1, yoyo: true } });
  const title = document.querySelector('.top h1');
  if (title) {
    const orbit = Object.assign(document.createElement('div'), { className: 'floaters' });
    document.querySelector('.top .shot').before(orbit);
    orbit.setAttribute('aria-hidden', 'true');
    ['Claude Code', 'Codex', 'Gemini CLI', 'PowerShell', 'Voice'].forEach((n, i) => {
      const chip = add(orbit, 'span', `f${i + 1}`, { textContent: n });
      gsap.from(chip, { scale: 0, rotation: -40, duration: .9, delay: 1.5 + i * .14, ease: 'back.out(2.5)' });
      gsap.to(chip, { y: i % 2 ? 22 : -22, rotation: i % 2 ? 6 : -6, duration: 2.1 + i * .3, ease: 'sine.inOut', repeat: -1, yoyo: true });
    });
  }
})();

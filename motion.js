/* The work slideshow and the About text. The page is complete without this file. */
'use strict';
if (!still) {
  const mm = gsap.matchMedia();
  const work = document.querySelector('.work');
  const stage = work.querySelector('.stage');
  const word = stage.querySelector('.word');
  const projects = gsap.utils.toArray('.project');
  const cards = projects.map(p => p.querySelector('.card'));
  const names = projects.map(p => p.querySelector('h3').textContent);
  const last = projects.length - 1;
  const clampSlide = gsap.utils.clamp(0, last);

  // too low a screen (a phone on its side) keeps the plain list
  mm.add('(min-height: 561px)', () => {
    work.classList.add('slides');
    const off = new AbortController();
    const on = (target, type, fn, options = {}) => target.addEventListener(type, fn, { ...options, signal: off.signal });
    const make = (tag, props) => Object.assign(document.createElement(tag), props);

    word.replaceChildren(...names.map(n => make('span', { textContent: n })));

    /* arrows and names on top */
    const tabs = make('nav', { className: 'tabs' });
    tabs.setAttribute('aria-label', 'Projects');
    const arrow = (sign, label, text) => {
      const b = make('button', { type: 'button', className: 'arrow', textContent: text });
      b.setAttribute('aria-label', label);
      on(b, 'click', () => go(index + sign));
      return b;
    };
    const back = arrow(-1, 'Previous project', '←');
    const next = arrow(1, 'Next project', '→');
    const list = make('div', { className: 'names' });
    const buttons = names.map((n, i) => {
      const b = make('button', { type: 'button', textContent: n });
      on(b, 'click', () => go(i));
      list.append(b);
      return b;
    });
    tabs.append(back, list, next);
    stage.prepend(tabs);

    /* at: which slide is in front, 0 to the last, with the in-betweens while it moves. Slides travel right to left. */
    const place = at => {
      const width = cards[0].offsetWidth;
      const radius = width * 1.12;
      cards.forEach((card, i) => {
        const d = i - at, away = Math.min(Math.abs(d), 1);
        const angle = d * 52, rad = angle * Math.PI / 180;
        gsap.set(card, {
          transformPerspective: 1500, // every slide starts in the middle, so they share one viewpoint
          x: Math.sin(rad) * radius,
          z: (Math.cos(rad) - 1) * radius,
          rotationY: angle,
          autoAlpha: gsap.utils.clamp(0, 1, 1.9 - Math.abs(d)),
          zIndex: 100 - Math.round(Math.abs(d) * 10),
          '--shade': away * .4,
        });
      });
      const spans = word.children, a = Math.floor(at), b = Math.min(a + 1, last);
      const middle = i => spans[i].offsetLeft + spans[i].offsetWidth / 2;
      gsap.set(word, { x: stage.clientWidth / 2 - gsap.utils.interpolate(middle(a), middle(b), at - a) });
    };

    let index = -1;
    const state = { at: 0 };
    const show = i => {
      if (i === index) return;
      index = i;
      gsap.to(state, { at: i, duration: .85, ease: 'power3.inOut', overwrite: true, onUpdate: () => place(state.at) });
      stage.style.setProperty('--hue', projects[i].dataset.hue);
      projects.forEach((p, n) => {
        p.classList.toggle('active', n === i);
        p.querySelector('.info').inert = n !== i;
      });
      buttons.forEach((btn, n) => btn.setAttribute('aria-current', n === i));
      stage.dispatchEvent(new CustomEvent('slide', { detail: projects[i] }));
      back.disabled = i === 0;
      next.disabled = i === last;
      // keep the current name in view on narrow screens, without moving the page
      list.scrollTo({ left: buttons[i].offsetLeft - (list.clientWidth - buttons[i].offsetWidth) / 2, behavior: 'smooth' });
    };

    /* One scroll, one slide. The pinned stretch has one step per slide; half a step before the first and after the
       last, so arriving does not skip a slide and leaving stays free. */
    const STEP = .55; // screen heights of scrolling per slide
    const where = s => s.progress * (last + 1) - .5; // slide position as a number, may run half a step past the ends
    const aim = s => {
      const v = clampSlide(where(s));
      return clampSlide(s.direction > 0 ? Math.ceil(v - .08) : Math.floor(v + .08)) + 0;
    };
    const spot = i => wheel.start + (wheel.end - wheel.start) * (i + .5) / (last + 1);
    let timer = 0, touching = false, heading = null;
    const settle = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const v = where(wheel);
        const leaving = (wheel.direction < 0 && v < -.02) || (wheel.direction > 0 && v > last + .02);
        if (!touching && wheel.isActive && !leaving) lenis.scrollTo(spot(index), { duration: .6 });
      }, 160);
    };
    const go = i => {
      const to = clampSlide(i);
      heading = to; // on the way there, do not show every slide passed
      show(to);
      lenis.scrollTo(spot(to), { duration: .8, onComplete: () => { heading = null; } });
    };

    const wheel = ScrollTrigger.create({
      trigger: stage, start: 'top top', end: () => '+=' + innerHeight * STEP * (last + 1), pin: true, invalidateOnRefresh: true,
      onUpdate: s => { if (heading === null) show(aim(s)); settle(); },
      onRefresh: () => place(state.at),
    });
    show(clampSlide(Math.round(where(wheel))));
    place(state.at);
    // the first slides arrive from the right as the section scrolls into view
    gsap.from(cards, { xPercent: 70, duration: 1.1, stagger: .08, ease: 'power3.out', scrollTrigger: { trigger: stage, start: 'top 70%' } });

    // any scroll by hand takes over again from an arrow or a name
    on(window, 'wheel', () => { heading = null; }, { passive: true });
    on(window, 'touchstart', () => { heading = null; touching = true; }, { passive: true });
    on(window, 'touchend', () => { touching = false; if (wheel.isActive) settle(); }, { passive: true });
    on(window, 'keydown', e => {
      if (!wheel.isActive || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      go(index + (e.key === 'ArrowRight' ? 1 : -1));
    });
    let from = null; // a sideways swipe turns the slide too
    on(stage, 'touchstart', e => { from = e.target.closest('.tabs') ? null : e.touches[0]; }, { passive: true });
    on(stage, 'touchend', e => {
      if (!from) return;
      const dx = e.changedTouches[0].clientX - from.clientX, dy = e.changedTouches[0].clientY - from.clientY;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(index + (dx < 0 ? 1 : -1));
    }, { passive: true });

    return () => {
      off.abort();
      clearTimeout(timer);
      work.classList.remove('slides');
      tabs.remove();
      word.replaceChildren();
      projects.forEach(p => { p.classList.remove('active'); p.querySelector('.info').inert = false; });
      gsap.set(cards, { clearProps: 'all' });
    };
  });

  /* About: the sentence lights up word by word, the desk settles into its frame */
  document.fonts.ready.then(() => {
    const lead = SplitText.create('.lead', { type: 'words' });
    gsap.from(lead.words, {
      opacity: .14, stagger: .1,
      scrollTrigger: { trigger: '.lead', start: 'top 85%', end: 'bottom 45%', scrub: .4 },
    });
  });
  gsap.from('.about figure', {
    clipPath: 'inset(18% 14% 18% 14% round 18px)', ease: 'none',
    scrollTrigger: { trigger: '.about figure', start: 'top bottom', end: 'center 55%', scrub: true },
  });
}

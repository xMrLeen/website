/* Chorus page: the movements act out the features. The page is complete without this file. */
'use strict';
if (!still) {
  const mm = gsap.matchMedia();

  /* headline: line by line out of a mask */
  document.fonts.ready.then(() => {
    const title = SplitText.create('h1', { type: 'lines', mask: 'lines' });
    gsap.from(title.lines, { yPercent: 110, duration: 1, stagger: .12, ease: 'power4.out' });
  });
  gsap.from('.hero p', { y: 30, opacity: 0, duration: .8, stagger: .1, delay: .45, ease: 'power3.out' });

  /* the app tips up flat as you scroll to it */
  gsap.fromTo('.hero .shot', { rotationX: 30, scale: .9, transformPerspective: 1500, transformOrigin: '50% 0' }, {
    rotationX: 0, scale: 1, ease: 'none',
    scrollTrigger: { start: 0, end: () => innerHeight * .6, scrub: .4, invalidateOnRefresh: true },
  });

  /* one example pane changes state as each state is read */
  const pane = document.querySelector('.pane');
  const states = gsap.utils.toArray('.states div');
  const show = state => {
    pane.dataset.state = state.className;
    pane.querySelector('.tag').textContent = state.querySelector('dt').textContent;
    states.forEach(s => s.classList.toggle('now', s === state));
    gsap.fromTo(pane, { scale: .96 }, { scale: 1, duration: .5, ease: 'back.out(3)', overwrite: true });
  };
  document.querySelector('.states').classList.add('live');
  show(states[0]);
  states.forEach(state => ScrollTrigger.create({
    trigger: state, start: 'top 62%', end: 'bottom 62%',
    onToggle: self => self.isActive && show(state),
  }));

  /* the request is read out, then the agents it asks for appear */
  document.fonts.ready.then(() => {
    const quote = SplitText.create('blockquote', { type: 'words,chars' });
    gsap.timeline({ scrollTrigger: { trigger: '.helper', start: 'top 70%', end: 'center 40%', scrub: .5 } })
      .from(quote.chars, { opacity: .12, stagger: .05, duration: .2 })
      .from('.crew li', { y: 70, scale: .7, opacity: 0, stagger: .6, duration: 1, ease: 'back.out(2)' }, '>-.3');
  });

  /* phone: it swings in, then a finger taps "Allow once" */
  gsap.from('.device', {
    y: 140, rotation: 9, ease: 'power2.out',
    scrollTrigger: { trigger: '.phone', start: 'top 85%', end: 'center 55%', scrub: .5 },
  });
  gsap.timeline({ repeat: 2, repeatDelay: .7, scrollTrigger: { trigger: '.device', start: 'center 60%' } })
    .fromTo('.tap', { scale: 2, opacity: 0 }, { scale: 1, opacity: 1, duration: .5, ease: 'power3.out' })
    .to('.tap', { scale: .6, duration: .15, yoyo: true, repeat: 1 })
    .to('.tap', { scale: 2.4, opacity: 0, duration: .5 });

  /* voice: the bars and the words follow your scrolling */
  const wave = document.querySelector('.wave');
  for (let i = 0; i < 56; i++) wave.append(document.createElement('i'));
  const bars = [...wave.children];
  const draw = p => bars.forEach((bar, i) => {
    const h = Math.abs(Math.sin(i * .55 + p * 14) * Math.sin(i * .17 - p * 9));
    bar.style.transform = `scaleY(${(.08 + h * .92).toFixed(3)})`;
  });
  draw(0);
  ScrollTrigger.create({ trigger: '.voice', start: 'top bottom', end: 'bottom top', onUpdate: s => draw(s.progress) });
  document.fonts.ready.then(() => {
    const said = SplitText.create('.said', { type: 'words' });
    gsap.from(said.words, {
      opacity: 0, y: 16, stagger: .2,
      scrollTrigger: { trigger: '.voice', start: 'top 70%', end: 'center 45%', scrub: .4 },
    });
  });

  /* the rest lands once, in reading order */
  mm.add('(min-width: 1px)', () => {
    gsap.from('.rest dl div', {
      y: 46, rotation: 3, opacity: 0, duration: .7, stagger: .08, ease: 'power3.out',
      scrollTrigger: { trigger: '.rest dl', start: 'top 85%' },
    });
  });
}

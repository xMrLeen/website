/* Shared movement: smooth scrolling and the cloud of dots.
   Pages add their own in motion.js next to their style.css. Nothing here runs with reduced motion. */
'use strict';
window.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
window.lenis = null;

if (!still) {
  gsap.registerPlugin(ScrollTrigger, SplitText);
  document.documentElement.style.scrollBehavior = 'auto'; // Lenis does the smoothing
  lenis = new Lenis({ anchors: true });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(time => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
  document.fonts.ready.then(() => ScrollTrigger.refresh());
  addEventListener('load', () => ScrollTrigger.refresh());
}

/* Turns the picture inside [data-dots] into dots that move away from the pointer. They gather as you scroll,
   or straight away with data-dots="load". */
(function cloudOfDots() {
  if (still) return;
  document.querySelectorAll('[data-dots]').forEach(box => {
    const img = box.querySelector('img');
    const build = () => {
      const big = box.dataset.dots === 'load';
      const size = 420;
      const probe = Object.assign(document.createElement('canvas'), { width: size, height: size });
      const p = probe.getContext('2d', { willReadFrequently: true });
      p.drawImage(img, 0, 0, size, size);
      const px = p.getImageData(0, 0, size, size).data;

      const dots = [];
      for (let y = 0; y < size; y += 2) {
        for (let x = 0; x < size; x += 2) {
          const i = (y * size + x) * 4;
          const light = Math.max(px[i], px[i + 1], px[i + 2]);
          if (light < 62) continue;
          // leave out what is grey and not bright
          const colourful = light - Math.min(px[i], px[i + 1], px[i + 2]) > 30;
          if (!colourful && light < 205) continue;
          dots.push({
            x: x / size, y: y / size,
            fx: Math.random() * 1.8 - .4, fy: Math.random() * 1.8 - .4,
            wait: Math.random() * .35, seed: Math.random() * 6.3,
            r: light > 190 ? 2.6 : 1.7,
            color: `rgb(${px[i]},${px[i + 1]},${px[i + 2]})`,
            ox: 0, oy: 0,
          });
        }
      }

      // the big one at the top is scaled up to fill its place
      const xs = dots.map(d => d.x), ys = dots.map(d => d.y);
      const left = Math.min(...xs), top = Math.min(...ys);
      const wide = Math.max(...xs) - left, tall = Math.max(...ys) - top;

      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      box.append(canvas);
      box.classList.add('dotted');
      const g = canvas.getContext('2d');
      let w = 0, h = 0, progress = 0;
      const pointer = { x: -999, y: -999 };

      const fit = () => {
        const ratio = Math.min(devicePixelRatio, 2);
        w = box.clientWidth; h = box.clientHeight;
        canvas.width = w * ratio; canvas.height = h * ratio;
        g.setTransform(ratio, 0, 0, ratio, 0, 0);
      };
      new ResizeObserver(fit).observe(box);
      fit();
      box.addEventListener('pointermove', e => {
        const r = canvas.getBoundingClientRect();
        pointer.x = e.clientX - r.left; pointer.y = e.clientY - r.top;
      });
      box.addEventListener('pointerleave', () => { pointer.x = pointer.y = -999; });

      const draw = time => {
        g.clearRect(0, 0, w, h);
        g.globalCompositeOperation = 'lighter';
        const zoom = big ? Math.min(w * .96 / wide, h * .9 / tall) : 0;
        for (const d of dots) {
          const t = Math.min(1, Math.max(0, (progress - d.wait) / .65));
          const e = 1 - Math.pow(1 - t, 3);
          const tx = big ? (w - wide * zoom) / 2 + (d.x - left) * zoom : d.x * w;
          const ty = big ? (h - tall * zoom) / 2 + (d.y - top) * zoom : d.y * h;
          let x = d.fx * w + (tx - d.fx * w) * e + Math.sin(time * .9 + d.seed) * 3;
          let y = d.fy * h + (ty - d.fy * h) * e + Math.cos(time * .8 + d.seed) * 3;
          const dx = x - pointer.x, dy = y - pointer.y, dist = Math.hypot(dx, dy);
          const push = dist < 80 ? (80 - dist) / 80 * 34 : 0;
          d.ox += ((dist ? dx / dist : 0) * push - d.ox) * .12;
          d.oy += ((dist ? dy / dist : 0) * push - d.oy) * .12;
          g.fillStyle = d.color;
          g.fillRect(x + d.ox, y + d.oy, d.r, d.r);
        }
      };

      if (big) {
        const gather = { p: 0 };
        gsap.to(gather, { p: 1, duration: 2.6, ease: 'power1.inOut', onUpdate: () => { progress = gather.p; } });
      } else {
        const follow = s => { progress = s.progress; };
        ScrollTrigger.create({ trigger: box, start: 'top 90%', end: 'center 55%', onUpdate: follow, onRefresh: follow });
      }
      // draws only while the cloud is on screen
      new IntersectionObserver(([entry]) => {
        gsap.ticker.remove(draw);
        if (entry.isIntersecting) gsap.ticker.add(draw);
      }).observe(box);
    };
    img.loading = 'eager';
    img.decode().then(build).catch(() => {});
  });
})();

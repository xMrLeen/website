/* until 3.0 the app was called Chorus: what this device kept under chorus… moves to kite… once, before anything reads it */
try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf('chorus') !== 0) return; var n = 'kite' + k.slice(6); if (localStorage.getItem(n) === null) localStorage.setItem(n, localStorage.getItem(k)); localStorage.removeItem(k); }); } catch (e) {}
/* the Studio look (public/studio.css + studio.js) is the one appearance; the sidebar pin is known before the first frame */
document.documentElement.classList.add('sx'); /* glass.css stays off (no html.glass): sky.css draws the look */ try { if (localStorage.sxPin !== '0') document.documentElement.classList.add('sx-pin'); } catch (e) { document.documentElement.classList.add('sx-pin'); }
/* the theme (public/theme.js): dark, light or like the system (the standard), before the first frame */
try { var tp = JSON.parse(localStorage.kiteTheme || '{}'), td = document.documentElement, tm = tp.v === 2 ? tp.mode : 'system';
  if (tm === 'light' || (tm !== 'dark' && matchMedia('(prefers-color-scheme: light)').matches)) { td.classList.add('light'); td.style.background = '#DDEEFD'; } } catch (e) {}

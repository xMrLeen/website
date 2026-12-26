// Shows which servers are on. They report themselves to a public ntfy topic, signed (see weblist.js).
// weblist.js and scene.js are copies from the Lagerfeuer app; the topic is the one in its src/config/app.json.
import { Scene } from './scene.js';

const FEED = 'https://ntfy.sh/lagerfeuer-server-f034dd50da2b3971';
const WebList = globalThis.WebList;
const $ = (id) => document.getElementById(id);
const base = location.pathname.replace(/\/minecraftserver.*$/, '/minecraftserver');
const single = document.body.dataset.page === 'server';
const slot = single ? Number(/server(\d+)(?:\.html)?\/?$/.exec(location.pathname)?.[1]) : 0;

const list = new WebList();
const scene = new Scene(document.querySelector('.scene canvas'), { camp: !single, seed: single ? 7 + slot : 23, at: innerWidth > 760 && single ? 0.68 : 0.5 });
let loaded = false;
let failed = false;

const people = (e) => `${e.players} of ${e.max} ${e.max === 1 ? 'player' : 'players'}`;
function lasting(ms) {
  const min = Math.max(0, Math.floor((Date.now() - ms) / 60000));
  if (min < 1) return 'just started';
  if (min < 60) return `on for ${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `on for ${h} h ${min % 60} min` : `on for ${Math.floor(h / 24)} d ${h % 24} h`;
}
function state(text, kind = '') {
  const el = $('state');
  if (el.textContent !== text) el.textContent = text; // read aloud only when it really changed
  el.className = `now ${kind}`;
}

function showServer() {
  const e = list.get(slot);
  $('number').textContent = `server${slot}`;
  if ($('on').hidden === Boolean(e)) {
    $('on').hidden = !e;
    globalThis.ScrollTrigger?.refresh(); // the page just got longer or shorter
  }
  $('off').hidden = Boolean(e) || !loaded;
  $('name').textContent = e ? e.name : 'Minecraft server';
  document.title = e ? `${e.name}: Minecraft server is on` : loaded ? `server${slot} is off` : `Minecraft server${slot}`;
  scene.set({ power: e ? 1 : 0, players: e ? Array.from({ length: Math.min(8, e.players) }, (_, i) => `${e.key}${i}`) : [] });
  if (!e) {
    if (loaded) state('The fire is out, this server is off');
    return;
  }
  state(`${people(e)}${e.since ? `, ${lasting(e.since)}` : ''}`, 'on');
  $('address').textContent = e.address || 'The address is on its way';
  $('copy').hidden = !e.address;
  $('version').textContent = e.version;
  $('who').textContent = e.open ? 'Anyone with the address can join.' : 'Only players on the owner’s list can join. Ask them to add your Minecraft name.';
}

function showList() {
  const all = list.list();
  const players = all.reduce((n, e) => n + e.players, 0);
  scene.set({ fires: all.map((e) => ({ id: e.key, players: e.players })) });
  if (loaded) {
    if (all.length) state(`${all.length} ${all.length === 1 ? 'server' : 'servers'} on, ${players} playing`, 'on');
    else state('No server is on right now');
  }
  $('none').hidden = !loaded || all.length > 0;
  const old = new Map([...$('servers').children].map((li) => [li.dataset.key, li]));
  const rows = all.map((e) => {
    let li = old.get(e.key);
    if (!li) {
      li = Object.assign(document.createElement('li'), { className: 'c9' });
      li.dataset.key = e.key;
      li.append(document.createElement('a'));
      li.firstChild.append(document.createElement('b'), document.createElement('span'));
    }
    const a = li.firstChild;
    a.href = `${base}/server${e.slot}`;
    a.children[0].textContent = e.name; // names come from strangers: text only, never HTML
    a.children[1].textContent = `server${e.slot}, ${people(e)}, Minecraft ${e.version}`;
    return li;
  });
  if (rows.length !== $('servers').children.length || rows.some((li, i) => li !== $('servers').children[i])) $('servers').replaceChildren(...rows);
}

function show() {
  list.prune();
  if (single) showServer(); else showList();
  if (failed && !(single ? list.get(slot) : list.list().length)) state('The server list can’t be reached right now. Trying again.', 'bad');
}

async function poll() {
  try {
    const res = await fetch(`${FEED}/json?poll=1&since=25m`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await list.addLines(await res.text());
    loaded = true;
    failed = false;
  } catch { failed = true; }
  show();
}

function listen() {
  const live = new EventSource(`${FEED}/sse?since=25m`);
  live.onmessage = async (m) => { try { await list.add(JSON.parse(m.data)); } catch { return; } if (loaded) show(); };
  // The browser reconnects by itself unless the server refused; then this does it.
  live.onerror = () => { if (live.readyState === EventSource.CLOSED) setTimeout(listen, 60000); };
}

if (single) $('copy').addEventListener('click', async () => {
  const text = $('address').textContent;
  try { await navigator.clipboard.writeText(text); $('copy').textContent = 'Copied'; } catch {
    getSelection().selectAllChildren($('address'));
    $('copy').textContent = 'Press Ctrl+C';
  }
  setTimeout(() => { $('copy').textContent = 'Copy address'; }, 1800);
});

show();
poll().then(listen);
setInterval(() => { if (failed) poll(); else show(); }, 30000);

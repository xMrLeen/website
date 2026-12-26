// Die öffentliche Serverliste. Dieselbe Datei läuft in der App und auf der Webseite
// (chorus-site/sites/me/minecraftserver/weblist.js). Wer sie ändert, kopiert sie dorthin.
//
// Jede App meldet ihren laufenden Server in ein öffentliches ntfy-Thema und unterschreibt die
// Meldung mit ihrem eigenen Schlüssel (Ed25519). So kann niemand fremde Einträge ändern.
// Eine Nummer (server1, server2 …) gehört, wer sie zuerst gemeldet hat, bis er aufhört
// oder sich 25 Minuten nicht mehr meldet.
'use strict';
((root, make) => {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.WebList = make();
})(globalThis, () => {
  const SLOTS = 20;
  const OFFLINE_AFTER = 25 * 60000;
  const ADDRESS = /^[A-Za-z0-9.-]{1,253}(:\d{1,5})?$/;

  const text = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, n) : '');
  const count = (v) => (Number.isInteger(v) && v >= 0 ? Math.min(v, 1000) : 0);
  const bytes = (b64) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

  /** Fremde Daten: Unterschrift prüfen, dann nur bekannte Felder in erwarteter Form übernehmen. */
  async function read(raw) {
    let d;
    let m;
    try {
      m = JSON.parse(raw);
      if (m.v !== 1 || !/^[\w-]{43}$/.test(m.k) || !/^[\w-]{86}$/.test(m.s) || typeof m.d !== 'string') return null;
      d = JSON.parse(m.d);
      const key = await crypto.subtle.importKey('raw', bytes(m.k), 'Ed25519', false, ['verify']);
      if (!(await crypto.subtle.verify('Ed25519', key, bytes(m.s), new TextEncoder().encode(m.d)))) return null;
    } catch { return null; }
    if (!d || !Number.isFinite(d.t)) return null;
    if (d.state === 'stopped') return { key: m.k, t: d.t, state: 'stopped' };
    if (d.state !== 'live' || !Number.isInteger(d.slot) || d.slot < 1 || d.slot > SLOTS) return null;
    return {
      key: m.k, t: d.t, state: 'live', slot: d.slot,
      name: text(d.name, 40).trim() || 'Minecraft',
      version: text(d.version, 20),
      players: count(d.players), max: count(d.max),
      open: d.open === true,
      address: typeof d.address === 'string' && ADDRESS.test(d.address) ? d.address : null,
      since: Number.isFinite(d.since) ? d.since : null,
    };
  }

  class WebList {
    constructor() {
      this.slots = new Map(); // Nummer -> Eintrag
      this.latest = new Map(); // Schlüssel -> Zeit der neuesten Meldung, damit alte nicht noch einmal zählen
      this.queue = Promise.resolve();
    }

    /** Nimmt eine Nachricht von ntfy an. Der Reihe nach, weil die erste Meldung die Nummer bekommt. */
    add(msg) {
      this.queue = this.queue.then(async () => {
        if (!msg || msg.event !== 'message' || !Number.isFinite(msg.time)) return;
        const e = await read(msg.message);
        if (!e || e.t <= (this.latest.get(e.key) || 0)) return;
        const seen = msg.time * 1000;
        this.prune(seen);
        this.latest.set(e.key, e.t);
        const holder = this.slots.get(e.slot);
        for (const [slot, old] of this.slots) if (old.key === e.key) this.slots.delete(slot);
        if (e.state === 'live' && (!holder || holder.key === e.key)) this.slots.set(e.slot, { ...e, seen });
      });
      return this.queue;
    }

    /** Mehrere Zeilen JSON, so wie ntfy sie bei ?poll=1 liefert. */
    addLines(lines) {
      for (const l of String(lines).split('\n')) { try { this.add(JSON.parse(l)); } catch { /* leere Zeile */ } }
      return this.queue;
    }

    prune(now = Date.now()) {
      for (const [slot, e] of this.slots) if (e.seen < now - OFFLINE_AFTER) this.slots.delete(slot);
    }

    get(slot) { return this.slots.get(slot) || null; }
    slotOf(key) { for (const [slot, e] of this.slots) if (e.key === key) return slot; return null; }
    list() { return [...this.slots.values()].sort((a, b) => a.slot - b.slot); }

    /** Die gewünschte Nummer, wenn sie frei ist, sonst die kleinste freie. */
    freeSlot(key, wish) {
      const free = (n) => !this.slots.has(n) || this.slots.get(n).key === key;
      if (Number.isInteger(wish) && wish >= 1 && wish <= SLOTS && free(wish)) return wish;
      for (let n = 1; n <= SLOTS; n++) if (free(n)) return n;
      return null;
    }
  }

  return Object.assign(WebList, { SLOTS, OFFLINE_AFTER, read });
});

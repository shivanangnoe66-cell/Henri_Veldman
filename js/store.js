/* Opslag + synchronisatie.
   - Altijd lokaal opgeslagen (localStorage) → werkt volledig offline.
   - Tabbladen in dezelfde browser synchroniseren via het 'storage'-event.
   - Draait de app via server.js, dan synchroniseren meerdere apparaten (kassa, keuken, afroepscherm)
     via de lokale server. Zonder verbinding wordt alles bewaard en later alsnog verstuurd. */
(function () {
  'use strict';
  const KEY = 'gratispos.state.v1', CART = 'gratispos.cart.v1';
  const ALL = ['settings', 'stores', 'categories', 'items', 'stock', 'stockMoves', 'customers', 'employees', 'timeclock', 'orders', 'parked', 'counters', 'shifts', 'suppliers', 'purchaseOrders', 'lastCall'];
  const listeners = new Set(), cartListeners = new Set();
  const clientId = Core.uid('c_');
  let saveT = null, pushT = null, retryT = null, cartT = null;

  const Store = {
    state: null, serverMode: false, connected: false, lastSync: 0, rev: 0, dirty: new Set(), clientId,

    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    onCart(fn) { cartListeners.add(fn); return () => cartListeners.delete(fn); },
    emit(src) { listeners.forEach((f) => { try { f(src); } catch (e) { console.error(e); } }); },

    async init({ readonly = false } = {}) {
      this.readonly = readonly;
      let s = null;
      try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* kapotte data negeren */ }
      if (!s) { s = Core.createState(); if (!readonly) Core.seedDemo(s); this.firstRun = true; }
      this.state = this.migrate(s);
      window.addEventListener('storage', (e) => {
        if (e.key === KEY && e.newValue) { try { this.state = this.migrate(JSON.parse(e.newValue)); this.emit('remote'); } catch (x) { /* */ } }
        if (e.key === CART) cartListeners.forEach((f) => f(this.getCart()));
      });
      if (Platform.wantsServer()) { await this.connect(); this.watchServer(); }
      if (this.firstRun && !readonly) this.save();
      return this.state;
    },

    migrate(s) {
      const d = Core.createState();
      for (const k of ALL) if (s[k] === undefined) s[k] = d[k];
      s.settings = Object.assign(d.settings, s.settings);
      s.settings.loyalty = Object.assign(d.settings.loyalty, s.settings.loyalty || {});
      s.settings.features = Object.assign(d.settings.features, s.settings.features || {});
      return s;
    },

    async connect() {
      try {
        const r = await fetch(Platform.api('/api/state'), { cache: 'no-store' });
        if (!r.ok) throw new Error('geen server');
        const j = await r.json();
        this.serverMode = true; this.connected = true; this.lastSync = Date.now(); this.rev = j.rev;
        if (j.state) {
          const inc = this.migrate(j.state);
          // Nog niets echts gedaan op dit apparaat (alleen de voorbeeldgegevens)? Dan wint de server helemaal.
          if (this.firstRun && !(this.state.orders || []).length) { this.state = inc; this.dirty.clear(); }
          // Anders: onderdelen die hier offline zijn gewijzigd blijven staan en worden samengevoegd; de rest komt van de server.
          else for (const k of ALL) if (!this.dirty.has(k)) this.state[k] = inc[k];
          this.persistLocal();
          if (this.dirty.size) this.schedulePush();
        } else { ALL.forEach((k) => this.dirty.add(k)); this.schedulePush(); }
        this.openEvents();
      } catch (e) { this.serverMode = false; }
    },

    openEvents() {
      if (this.es) { try { this.es.close(); } catch (e) { /* */ } }
      const es = this.es = new EventSource(Platform.api('/api/events'));
      es.onopen = () => { this.connected = true; this.emit('conn'); if (this.dirty.size) this.schedulePush(); };
      es.onerror = () => { this.connected = false; this.emit('conn'); };
      es.addEventListener('rev', (ev) => {
        const m = JSON.parse(ev.data);
        if (m.clientId === clientId || m.rev <= this.rev) return;
        this.pull();
      });
      es.addEventListener('cart', (ev) => { cartListeners.forEach((f) => f(JSON.parse(ev.data))); });
    },

    async pull() {
      try {
        const r = await fetch(Platform.api('/api/state'), { cache: 'no-store' }); const j = await r.json();
        this.rev = j.rev; this.lastSync = Date.now();
        if (!j.state) return;
        const incoming = this.migrate(j.state);
        for (const k of ALL) if (!this.dirty.has(k)) this.state[k] = incoming[k];
        this.persistLocal(); this.emit('remote');
      } catch (e) { /* offline */ }
    },

    /** Roep aan na elke wijziging, met de namen van de gewijzigde onderdelen. */
    commit(keys) {
      (keys && keys.length ? keys : ALL).forEach((k) => this.dirty.add(k));
      if (this.readonly) { this.dirty.clear(); return; }
      clearTimeout(saveT); saveT = setTimeout(() => this.persistLocal(), 30);
      if (this.serverMode) this.schedulePush();
    },
    /** Voer een wijziging uit en sla op. */
    tx(keys, fn) { const res = fn(this.state); this.commit(keys); return res; },
    save() { this.commit(ALL); },

    persistLocal() {
      try { localStorage.setItem(KEY, JSON.stringify(this.state)); this.storageWarn = false; }
      catch (e) { this.storageWarn = true; this.emit('storage-full'); }
    },
    usageBytes() { return (localStorage.getItem(KEY) || '').length * 2; },

    schedulePush() { clearTimeout(pushT); pushT = setTimeout(() => this.push(), 150); },
    async push() {
      if (!this.serverMode || !this.dirty.size) return;
      const keys = [...this.dirty], patch = {};
      keys.forEach((k) => { patch[k] = this.state[k]; });
      try {
        const r = await fetch(Platform.api('/api/patch'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId, patch }) });
        if (!r.ok) throw new Error('mislukt');
        const j = await r.json();
        this.rev = j.rev; this.connected = true; this.lastSync = Date.now();
        keys.forEach((k) => { if (JSON.stringify(this.state[k]) === JSON.stringify(patch[k])) this.dirty.delete(k); });
        if (j.merged) for (const k of Object.keys(j.merged)) if (!this.dirty.has(k)) this.state[k] = j.merged[k];
        this.persistLocal();
        this.emit('conn');
        if (j.merged) this.emit('remote');
      } catch (e) {
        this.connected = false; this.emit('conn');
        clearTimeout(retryT); retryT = setTimeout(() => this.push(), 5000);
      }
    },

    /** Ingesteld server-adres (app of bestand) ophalen/wijzigen. Leeg = alleen lokaal. Geeft true terug als er verbinding is. */
    async setServer(url) {
      const n = Platform.setServerUrl(url);
      if (this.es) { try { this.es.close(); } catch (e) { /* */ } this.es = null; }
      this.serverMode = false; this.connected = false;
      if (n) { await this.connect(); this.watchServer(); }
      this.emit('conn');
      return this.serverMode;
    },
    /** Staat er een server-adres ingesteld maar is die er (nog) niet? Blijf elke 15 seconden proberen. */
    watchServer() {
      clearInterval(this.watchT);
      if (!Platform.getServerUrl() || this.serverMode) return;
      this.watchT = setInterval(async () => {
        if (this.serverMode || !Platform.getServerUrl()) { clearInterval(this.watchT); return; }
        await this.connect();
        if (this.serverMode) { clearInterval(this.watchT); this.emit('conn'); this.emit('remote'); }
      }, 15000);
    },

    /** Handmatig synchroniseren: eerst alles versturen wat nog wacht, daarna ophalen wat anderen deden. */
    async syncNow() {
      if (!this.serverMode) { await this.connect(); if (!this.serverMode) return false; this.emit('conn'); }
      clearTimeout(retryT); await this.push(); if (this.connected) await this.pull();
      this.emit('conn'); return this.connected;
    },
    async serverInfo() { try { const r = await fetch(Platform.api('/api/info'), { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch (e) { return null; } },

    /** Winkelwagen delen met het klantscherm. */
    publishCart(cart) {
      try { localStorage.setItem(CART, JSON.stringify(cart)); } catch (e) { /* */ }
      if (!this.serverMode) return;
      clearTimeout(cartT);
      cartT = setTimeout(() => fetch(Platform.api('/api/cart'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cart) }).catch(() => {}), 80);
    },
    getCart() { try { return JSON.parse(localStorage.getItem(CART) || 'null'); } catch (e) { return null; } },

    exportJson() { return JSON.stringify(this.state, null, 2); },
    importJson(text) {
      const s = JSON.parse(text);
      if (!s || !Array.isArray(s.items) || !s.settings) throw new Error('Dit is geen geldig back-upbestand.');
      this.state = this.migrate(s); this.save(); this.persistLocal();
    },
    reset(demo) {
      const s = Core.createState(); if (demo) Core.seedDemo(s);
      this.state = s; this.save(); this.persistLocal();
    }
  };
  window.Store = Store;
})();

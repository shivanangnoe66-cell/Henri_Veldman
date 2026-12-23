/* Hoofdapp: inloggen, navigatie, kassa, bestellingen, keuken. */
window.App = (function () {
  'use strict';
  const { esc, $, $$, money, fmtDT, fmtTime, toast, icon: I } = UI;
  const logoImg = (cls) => (cfg().logo ? `<img class="${cls}" src="${esc(cfg().logo)}" alt="">` : '');
  const S = () => Store.state;
  const cfg = () => Store.state.settings;
  const view = () => $('#view');

  /* ---------- sessie & rechten ---------- */
  const ROUTES = { owner: ['pos', 'orders', 'kitchen', 'bo'], manager: ['pos', 'orders', 'kitchen', 'bo'], cashier: ['pos', 'orders', 'kitchen'], kitchen: ['kitchen'] };
  const OWNER_ONLY_BO = ['employees', 'settings'];
  let empId = sessionStorage.getItem('gratispos.emp') || null;
  const emp = () => S().employees.find((e) => e.id === empId) || null;
  const role = () => (emp() ? emp().role : 'owner');
  const can = (r) => (ROUTES[role()] || []).includes(r);
  const storeId = () => { const id = localStorage.getItem('gratispos.store'); return S().stores.some((s) => s.id === id) ? id : S().stores[0].id; };
  const curStore = () => S().stores.find((s) => s.id === storeId());

  /* ---------- winkelwagen ---------- */
  let cart = { lines: [], discount: null, customerId: null, redeem: false, note: '', parkedId: null, diningId: null };
  let posState = { cat: 'all', q: '' };
  const cartCustomer = () => (cart.customerId ? S().customers.find((c) => c.id === cart.customerId) : null);
  const redeemPts = () => { const c = cartCustomer(); return cart.redeem && c && cfg().loyalty.enabled ? c.points || 0 : 0; };
  const cartTotals = () => Core.computeTotals(cart.lines, cfg(), cart.discount, redeemPts() * cfg().loyalty.pointValue);
  function saveCart(phase = 'cart', extra = {}) {
    const t = cartTotals(), c = cartCustomer();
    Store.publishCart(Object.assign({ phase, lines: cart.lines.map((l) => ({ name: l.name, variantName: l.variantName, qty: l.qty, unitPrice: l.unitPrice, mods: l.mods })), total: t.total, discount: t.totalDiscount, customer: c ? c.name : '', store: cfg().storeName, at: Date.now(), raw: cart }, extra));
  }
  function restoreCart() {
    const c = Store.getCart();
    if (c && c.raw && c.phase === 'cart' && c.raw.lines) cart = c.raw;
  }
  const clearCart = () => { cart = { lines: [], discount: null, customerId: null, redeem: false, note: '', parkedId: null, diningId: null }; };
  const feat = (k) => cfg().features[k] !== false;
  /* eetgelegenheid: standaardkeuze uit de instellingen, tenzij de kassier iets anders koos */
  const diningOpts = () => (feat('dining') ? cfg().dining.options.filter((o) => o.enabled) : []);
  const curDining = () => { const o = diningOpts(); if (!o.length) return ''; if (cart.diningId && o.some((x) => x.id === cart.diningId)) return cart.diningId; return (o.find((x) => x.id === cfg().dining.default) || o[0]).id; };

  /* waarschuwing bij verkopen boven de voorraad */
  async function stockOk(l, extraQty = 0) {
    if (!feat('negativeStockWarn') || !l.itemId) return true;
    const it = S().items.find((x) => x.id === l.itemId); if (!it || !it.trackStock) return true;
    const have = Core.getStock(S(), storeId(), it.id, l.variantId || '');
    const inCart = cart.lines.filter((x) => x.itemId === l.itemId && (x.variantId || '') === (l.variantId || '') && x !== l).reduce((a, x) => a + x.qty, 0);
    if (inCart + (l.qty || 0) + extraQty <= have) return true;
    return UI.confirm(`Er ${have === 1 ? 'is' : 'zijn'} nog ${have} van "${it.name}" op voorraad. Toch verkopen? De voorraad komt dan onder nul.`, { ok: 'Toch verkopen' });
  }
  async function addChecked(l) { if (await stockOk(l)) addLine(l); }
  const lineSig = (l) => [l.itemId, l.variantId, (l.mods || []).map((m) => m.name).join('+'), l.note, l.unitPrice].join('|');

  function addLine(l) {
    const ex = cart.lines.find((x) => lineSig(x) === lineSig(l));
    if (ex) ex.qty += l.qty; else cart.lines.push(Object.assign({ id: Core.uid('cl_') }, l));
    afterCart();
  }
  function afterCart() { saveCart(); renderCart(); }

  function itemPrice(it) {
    if (it.variants && it.variants.length) { const ps = it.variants.map((v) => v.price); const lo = Math.min(...ps); return (Math.max(...ps) > lo ? 'vanaf ' : '') + money(lo); }
    return money(it.price);
  }
  function addSimple(it) {
    return addChecked({ itemId: it.id, variantId: '', categoryId: it.categoryId, name: it.name, variantName: '', mods: [], note: '', qty: 1, unitPrice: it.price, cost: it.cost, taxId: it.taxId });
  }

  /* ---------- opties kiezen (eigen modal i.v.p. generiek formulier) ---------- */
  function optionsModal(it) {
    return new Promise((resolve) => {
      let variant = it.variants[0] ? it.variants[0].id : '', qty = 1; const chosen = new Set();
      const body = document.createElement('div');
      const paint = () => {
        const v = it.variants.find((x) => x.id === variant); const base = v ? v.price : it.price;
        const extra = it.modifiers.filter((_, i) => chosen.has(i)).reduce((a, m) => a + m.price, 0);
        body.innerHTML = `${it.variants.length ? `<small>Keuze</small><div class="toggle mb">${it.variants.map((x) => `<button class="chip ${x.id === variant ? 'on' : ''}" data-v="${x.id}">${esc(x.name)} · ${money(x.price)}</button>`).join('')}</div>` : ''}
          ${it.modifiers.length ? `<small>Extra's</small><div class="toggle mb">${it.modifiers.map((m, i) => `<button class="chip ${chosen.has(i) ? 'on' : ''}" data-m="${i}">${esc(m.name)}${m.price ? ' ' + (m.price > 0 ? '+' : '') + money(m.price) : ''}</button>`).join('')}</div>` : ''}
          <label class="fld"><span>Opmerking voor de keuken</span><input id="optNote" placeholder="bijv. zonder ui"></label>
          <div class="row mt"><div class="qty"><button data-q="-1">${I('remove')}</button><span>${qty}</span><button data-q="1">${I('add')}</button></div><span class="grow"></span><b style="font-size:20px">${money((base + extra) * qty)}</b></div>`;
      };
      body.addEventListener('click', (e) => {
        const b = e.target.closest('[data-v],[data-m],[data-q]'); if (!b) return;
        const note = $('#optNote', body) ? $('#optNote', body).value : '';
        if (b.dataset.v !== undefined) variant = b.dataset.v;
        if (b.dataset.m !== undefined) { const i = +b.dataset.m; chosen.has(i) ? chosen.delete(i) : chosen.add(i); }
        if (b.dataset.q) qty = Math.max(1, qty + +b.dataset.q);
        paint(); $('#optNote', body).value = note;
      });
      paint();
      let done = false;
      const m = UI.modal({ title: it.name, body, buttons: [{ label: 'Annuleren' }, { label: 'Toevoegen', cls: 'primary', onClick: () => {
        const v = it.variants.find((x) => x.id === variant); const mods = it.modifiers.filter((_, i) => chosen.has(i)).map((x) => ({ name: x.name, price: x.price }));
        done = true;
        resolve({ itemId: it.id, variantId: variant, categoryId: it.categoryId, name: it.name, variantName: v ? v.name : '', mods, note: ($('#optNote', body).value || '').trim(), qty,
          unitPrice: (v ? v.price : it.price) + mods.reduce((a, x) => a + x.price, 0), cost: it.cost, taxId: it.taxId });
      } }] });
      m.onClose = () => { if (!done) resolve(null); };
    });
  }
  async function pickItem(it) {
    if (!it.variants.length && !it.modifiers.length) return addSimple(it);
    const l = await optionsModal(it);
    if (l) await addChecked(l);
  }

  /* ---------- kassa-view ---------- */
  function tileColor(it) { const c = S().categories.find((x) => x.id === it.categoryId); return it.color || (c && c.color) || '#5b6b82'; }
  function visibleItems() {
    const q = posState.q.trim().toLowerCase();
    return S().items.filter((i) => i.active !== false && (posState.cat === 'all' || i.categoryId === posState.cat)
      && (!q || i.name.toLowerCase().includes(q) || (i.sku || '').toLowerCase().includes(q) || (i.barcode || '').includes(q)));
  }
  function renderTiles() {
    const el = $('#tiles'); if (!el) return;
    const sid = storeId();
    el.innerHTML = visibleItems().map((it) => {
      const q = it.trackStock && !it.variants.length ? Core.getStock(S(), sid, it.id, '') : null;
      return `<button class="tile ${q !== null && q <= 0 ? 'out' : ''}" style="background:${tileColor(it)}" data-act="add-item" data-id="${it.id}"><b>${esc(it.name)}</b><span>${itemPrice(it)}</span>${q !== null ? `<i class="stock">${q}</i>` : ''}</button>`;
    }).join('') + `<button class="tile" style="background:#7a869a" data-act="custom-item"><b>${I('add')} Open bedrag</b><span>vrij artikel</span></button>`;
  }
  function renderCats() {
    const el = $('#cats'); if (!el) return;
    el.innerHTML = `<button class="chip ${posState.cat === 'all' ? 'on' : ''}" data-act="cat" data-id="all">Alles</button>` +
      S().categories.map((c) => `<button class="chip ${posState.cat === c.id ? 'on' : ''}" data-act="cat" data-id="${c.id}">${esc(c.name)}</button>`).join('');
  }
  function renderCart() {
    const el = $('#cartPanel'); if (!el) return;
    const t = cartTotals(), cu = cartCustomer(), n = cart.lines.reduce((a, l) => a + l.qty, 0);
    const bar = $('#cartBar'); if (bar) bar.innerHTML = `<span>${I('receipt_long')} ${n} artikel${n === 1 ? '' : 'en'}</span><span>${money(t.total)}${I('chevron_right', 'after')}</span>`;
    const lp = cu && cfg().loyalty.enabled ? cu.points || 0 : 0;
    el.innerHTML = `<div class="cart-head"><b class="grow">Huidige bon</b>
        <button class="btn small" data-act="cust">${I('person')}${cu ? esc(cu.name) : 'Klant'}</button>
        ${feat('openOrders') ? `<button class="btn small" data-act="parked">Open bonnen${S().parked.length ? ` <span class="badge amber">${S().parked.filter((p) => p.storeId === storeId()).length}</span>` : ''}</button>` : ''}
        <button class="icon-btn mobile-only" data-act="cart-toggle" aria-label="Sluiten">${I('expand_more')}</button></div>
      ${diningOpts().length > 1 ? `<div class="dining">${diningOpts().map((o) => `<button class="chip ${curDining() === o.id ? 'on' : ''}" data-act="dining" data-id="${o.id}">${I(o.icon || 'restaurant')}${esc(o.name)}</button>`).join('')}</div>` : ''}
      <div class="cart-lines">${cart.lines.map((l) => `<div class="cl"><div class="nm" data-act="edit-line" data-id="${l.id}" style="cursor:pointer">${esc(l.name)}${l.variantName ? ' – ' + esc(l.variantName) : ''}</div><b>${money(l.unitPrice * l.qty)}</b>
          ${(l.mods || []).length || l.note ? `<div class="sub">${(l.mods || []).map((m) => '+ ' + esc(m.name)).join(', ')}${l.note ? ' » ' + esc(l.note) : ''}</div>` : ''}
          <div class="qty"><button data-act="qty" data-id="${l.id}" data-d="-1">${I('remove')}</button><span>${l.qty}</span><button data-act="qty" data-id="${l.id}" data-d="1">${I('add')}</button></div><span class="mute right">${money(l.unitPrice)} p/st</span></div>`).join('') || '<div class="empty">Tik op een artikel om te beginnen.</div>'}</div>
      <div class="cart-foot">
        ${lp >= cfg().loyalty.minRedeem ? `<label class="row" style="margin-bottom:6px"><input type="checkbox" data-change="redeem" ${cart.redeem ? 'checked' : ''}> <span>${lp} spaarpunten inwisselen <small>(max. ${money(lp * cfg().loyalty.pointValue)})</small></span></label>` : ''}
        ${t.discount || t.redeem ? `<div class="totline"><span>Subtotaal</span><span>${money(t.gross)}</span></div>` : ''}
        ${t.discount ? `<div class="totline"><span>Korting${cart.discount && cart.discount.type === 'percent' ? ' ' + cart.discount.value + '%' : ''}</span><span>−${money(t.discount)}</span></div>` : ''}
        ${t.redeem ? `<div class="totline"><span>Spaarpunten</span><span>−${money(t.redeem)}</span></div>` : ''}
        <div class="totline big"><span>Totaal</span><span>${money(t.total)}</span></div>
        <div class="cart-actions">
          <button class="btn" data-act="discount" ${cart.lines.length ? '' : 'disabled'}>${I('percent')} Korting</button>
          ${feat('openOrders') ? `<button class="btn" data-act="park" ${cart.lines.length ? '' : 'disabled'}>${I('pause_circle')} Parkeren</button>` : ''}
          <button class="btn" data-act="clear" ${cart.lines.length ? '' : 'disabled'}>${I('delete')} Wissen</button>
          <button class="btn" data-act="cart-note" ${cart.lines.length ? '' : 'disabled'}>${I('edit_note')} Notitie</button>
          <button class="btn primary big pay" data-act="pay" ${cart.lines.length ? '' : 'disabled'}>Betalen ${cart.lines.length ? money(t.total) : ''}</button></div></div>`;
  }
  function renderPos() {
    view().innerHTML = `<div class="pos"><div class="pos-left">
        <div class="pos-tools"><input id="posSearch" data-input="pos-search" placeholder="Zoek artikel of scan streepjescode…" autocomplete="off" value="${esc(posState.q)}">${feat('lowStockAlert') && Core.lowStock(S(), storeId()).length ? `<a class="chip warn-chip" href="#/bo/inventory" title="${esc(Core.lowStock(S(), storeId()).map((l) => l.item.name + ' (' + l.qty + ')').join(', '))}">${I('warning')}Voorraad laag: ${Core.lowStock(S(), storeId()).length}</a>` : ''}</div>
        <div class="cats" id="cats"></div><div class="tiles" id="tiles"></div></div>
      <aside class="cart" id="cartPanel"></aside></div><button class="cart-bar" id="cartBar" data-act="cart-toggle"></button>`;
    renderCats(); renderTiles(); renderCart();
    const s = $('#posSearch'); if (s && !matchMedia('(pointer:coarse)').matches) s.focus();
    $('#posSearch').addEventListener('keydown', (e) => { if (e.key === 'Enter') { scan($('#posSearch').value.trim(), true); } });
  }
  function scan(code, fromBox) {
    if (!code) return false;
    const lc = code.toLowerCase();
    for (const it of S().items) {
      if (it.active === false) continue;
      if ((it.barcode && it.barcode === code) || (it.sku && it.sku.toLowerCase() === lc)) { pickItem(it); resetSearch(); return true; }
      const v = it.variants.find((x) => (x.barcode && x.barcode === code) || (x.sku && x.sku.toLowerCase() === lc));
      if (v) { addLine({ itemId: it.id, variantId: v.id, categoryId: it.categoryId, name: it.name, variantName: v.name, mods: [], note: '', qty: 1, unitPrice: v.price, cost: it.cost, taxId: it.taxId }); resetSearch(); return true; }
    }
    if (fromBox) { const vis = visibleItems(); if (vis.length === 1) { pickItem(vis[0]); resetSearch(); return true; } toast('Geen artikel gevonden voor "' + code + '"', 'err'); }
    return false;
  }
  function resetSearch() { posState.q = ''; const s = $('#posSearch'); if (s) s.value = ''; renderTiles(); }

  /* handscanner zonder zoekveld-focus: snelle toetsaanslagen + Enter */
  (function scannerListener() {
    let buf = '', last = 0;
    document.addEventListener('keydown', (e) => {
      if (location.hash.indexOf('#/pos') !== 0 || UI.modalOpen()) return;
      const t = e.target; if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
      const now = Date.now(); if (now - last > 80) buf = ''; last = now;
      if (e.key === 'Enter') { if (buf.length >= 3) scan(buf, false); buf = ''; } else if (e.key.length === 1) buf += e.key;
    });
  })();

  /* ---------- kassa-acties ---------- */
  UI.act('add-item', (el) => pickItem(S().items.find((i) => i.id === el.dataset.id)));
  UI.act('cat', (el) => { posState.cat = el.dataset.id; renderCats(); renderTiles(); });
  UI.onInput('pos-search', (el) => { posState.q = el.value; renderTiles(); });
  UI.act('qty', async (el) => {
    const l = cart.lines.find((x) => x.id === el.dataset.id); if (!l) return;
    if (+el.dataset.d > 0 && !(await stockOk(l, 1))) return;
    l.qty += +el.dataset.d; if (l.qty <= 0) cart.lines = cart.lines.filter((x) => x !== l); afterCart();
  });
  UI.act('dining', (el) => { cart.diningId = el.dataset.id; afterCart(); });
  UI.act('cart-toggle', () => { $('#cartPanel').classList.toggle('open'); });
  UI.act('clear', async () => { if (await UI.confirm('Alle artikelen van deze bon wissen?', { danger: true, ok: 'Wissen' })) { clearCart(); afterCart(); } });
  UI.onChange('redeem', (el) => { cart.redeem = el.checked; afterCart(); });
  UI.act('cart-note', async () => {
    const f = await UI.formModal({ title: 'Notitie bij bestelling', fields: [{ name: 'note', label: 'Notitie (verschijnt op de keukenbon)', type: 'textarea' }], values: { note: cart.note } });
    if (f) { cart.note = f.note; afterCart(); }
  });
  UI.act('edit-line', async (el) => {
    const l = cart.lines.find((x) => x.id === el.dataset.id); if (!l) return;
    const f = await UI.formModal({
      title: l.name, fields: [{ name: 'qty', label: 'Aantal', type: 'number' }, { name: 'price', label: 'Prijs per stuk', type: 'money' }, { name: 'note', label: 'Opmerking', type: 'text', full: true }],
      values: { qty: l.qty, price: l.unitPrice, note: l.note }, extraButtons: [{ label: 'Verwijderen', cls: 'danger', close: true, onClick: () => { cart.lines = cart.lines.filter((x) => x !== l); afterCart(); } }]
    });
    if (f) { l.qty = Math.max(0, Math.round(f.qty)); l.unitPrice = f.price; l.note = f.note; if (!l.qty) cart.lines = cart.lines.filter((x) => x !== l); afterCart(); }
  });
  UI.act('custom-item', async () => {
    const f = await UI.formModal({
      title: 'Open bedrag', fields: [{ name: 'name', label: 'Omschrijving', type: 'text', required: true }, { name: 'price', label: 'Prijs', type: 'money', required: true },
        { name: 'taxId', label: 'BTW', type: 'select', options: cfg().taxes.map((x) => ({ v: x.id, l: x.name + ' ' + x.rate + '%' })) }], values: { name: 'Diversen', taxId: cfg().defaultTaxId }, submit: 'Toevoegen'
    });
    if (f && f.price > 0) addLine({ itemId: null, variantId: '', categoryId: '', name: f.name, variantName: '', mods: [], note: '', qty: 1, unitPrice: f.price, cost: 0, taxId: f.taxId });
  });
  UI.act('discount', async () => {
    const f = await UI.formModal({
      title: 'Korting', fields: [{ name: 'type', label: 'Soort', type: 'select', options: [{ v: 'percent', l: 'Percentage (%)' }, { v: 'amount', l: 'Bedrag' }] }, { name: 'value', label: 'Waarde', type: 'text', hint: 'Bijv. 10 (%) of 2,50 (€). Leeg = geen korting.' }],
      values: { type: (cart.discount && cart.discount.type) || 'percent', value: cart.discount ? (cart.discount.type === 'percent' ? cart.discount.value : Core.moneyInput(cart.discount.value)) : '' }
    });
    if (!f) return;
    const raw = String(f.value).trim();
    cart.discount = raw ? { type: f.type, value: f.type === 'percent' ? Math.min(100, parseFloat(raw.replace(',', '.')) || 0) : Core.parseMoney(raw) } : null;
    if (cart.discount && !cart.discount.value) cart.discount = null;
    afterCart();
  });
  UI.act('cust', async () => {
    const m = UI.modal({
      title: 'Klant koppelen', body: `<input id="custQ" placeholder="Zoek op naam, telefoon of e-mail…" autocomplete="off"><div id="custList" class="mt"></div>`,
      buttons: [{ label: 'Nieuwe klant', onClick: async () => { const c = await BO.editCustomer(); if (c) { cart.customerId = c.id; afterCart(); m.close(); } return false; } }, ...(cart.customerId ? [{ label: 'Klant loskoppelen', cls: 'danger', onClick: () => { cart.customerId = null; cart.redeem = false; afterCart(); } }] : [])]
    });
    const paint = () => {
      const q = $('#custQ', m.el).value.toLowerCase();
      const list = S().customers.filter((c) => !q || [c.name, c.phone, c.email].join(' ').toLowerCase().includes(q)).slice(0, 30);
      $('#custList', m.el).innerHTML = list.map((c) => `<button class="btn" style="display:flex;justify-content:space-between;width:100%;margin-bottom:6px" data-pick="${c.id}"><span>${esc(c.name)} <small>${esc(c.phone || c.email || '')}</small></span><span class="badge green">${c.points || 0} pt</span></button>`).join('') || '<div class="empty">Geen klanten gevonden</div>';
    };
    $('#custQ', m.el).addEventListener('input', paint); paint();
    m.el.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) { cart.customerId = b.dataset.pick; cart.redeem = false; afterCart(); m.close(); } });
  });
  UI.act('park', async () => {
    const f = await UI.formModal({ title: 'Bon parkeren', fields: [{ name: 'name', label: 'Naam / tafel (optioneel)', type: 'text' }], values: { name: '' }, submit: 'Parkeren' });
    if (!f) return;
    Store.tx(['parked'], (s) => { s.parked = s.parked.filter((p) => p.id !== cart.parkedId); s.parked.push({ id: Core.uid('pk_'), name: f.name || 'Bon ' + fmtTime(Date.now()), cart: Core.clone(cart), at: Date.now(), storeId: storeId(), employeeId: empId }); });
    clearCart(); afterCart(); toast('Bon geparkeerd');
  });
  UI.act('parked', () => {
    const list = S().parked.filter((p) => p.storeId === storeId());
    const m = UI.modal({ title: 'Open bonnen', body: list.map((p) => `<div class="row mb"><div class="grow"><b>${esc(p.name)}</b><br><small>${p.cart.lines.length} regels · ${fmtTime(p.at)}</small></div><button class="btn" data-open="${p.id}">Openen</button><button class="btn danger" data-del="${p.id}">${I('close')}</button></div>`).join('') || '<div class="empty">Geen geparkeerde bonnen.</div>' });
    m.el.addEventListener('click', async (e) => {
      const o = e.target.closest('[data-open]'), d = e.target.closest('[data-del]');
      if (o) {
        if (cart.lines.length && !(await UI.confirm('De huidige bon wordt vervangen. Doorgaan?'))) return;
        const p = S().parked.find((x) => x.id === o.dataset.open); cart = Core.clone(p.cart); cart.parkedId = p.id; afterCart(); m.close();
      }
      if (d) { Store.tx(['parked'], (s) => { s.parked = s.parked.filter((x) => x.id !== d.dataset.del); }); m.close(); UI.$$('[data-act=parked]')[0] && UI.$$('[data-act=parked]')[0].click(); }
    });
  });

  /* ---------- afrekenen ---------- */
  function quickCash(rem) {
    const set = new Set([rem]);
    [500, 1000, 2000, 5000, 10000].forEach((v) => { if (v >= rem && set.size < 5) set.add(v); });
    const up = Math.ceil(rem / 100) * 100; if (up > rem) set.add(up);
    return [...set].sort((a, b) => a - b).slice(0, 5);
  }
  UI.act('pay', () => {
    if (!cart.lines.length) return;
    if (curDining() === 'delivery') {
      const cu = cartCustomer();
      if (!cu) return toast('Bezorgen: koppel eerst een klant (naam, adres, telefoon).', 'err');
      if (!Core.addressLines(cu).length) return toast('Bezorgen: deze klant heeft nog geen adres. Vul het adres van de klant in.', 'err');
    }
    const t = cartTotals(); let pays = [];
    const m = UI.modal({ title: 'Afrekenen', body: '', closable: true, cls: 'paymodal' });
    const paint = () => {
      const paid = pays.reduce((a, p) => a + p.amount, 0), rem = t.total - paid, change = Math.max(0, paid - t.total);
      m.body.innerHTML = `<div class="center"><small>Te betalen</small><div style="font-size:42px;font-weight:900">${money(t.total)}</div></div>
        <div class="pay-list">${pays.map((p, i) => `<div><span>${esc(p.name)}</span><span>${money(p.amount)} <button class="icon-btn" data-pdel="${i}">${I('close')}</button></span></div>`).join('')}</div>
        ${rem > 0 ? `<label class="fld mt"><span>Bedrag${pays.length ? ' (restant ' + money(rem) + ')' : ''}</span><input id="payAmt" inputmode="decimal" value="${Core.moneyInput(rem)}"></label>
          <div class="paybtns">${cfg().payments.map((p) => `<button class="btn big" data-pm="${p.id}">${I(p.type === 'cash' ? 'euro' : p.type === 'card' ? 'credit_card' : 'receipt')}${esc(p.name)}</button>`).join('')}</div>
          ${cfg().payments.some((p) => p.type === 'cash') ? `<small>Snel contant:</small><div class="quick">${quickCash(rem).map((v) => `<button class="btn" data-quick="${v}">${v === rem ? 'Gepast ' : ''}${money(v)}</button>`).join('')}</div>` : ''}`
          : `<div class="center mt" style="font-size:22px">${change ? `Wisselgeld: <b style="font-size:34px">${money(change)}</b>` : `Volledig betaald ${I('check_circle', 'after')}`}</div>`}
        <button class="btn primary big" style="width:100%;margin-top:12px" data-pok ${rem > 0 ? 'disabled' : ''}>Bon afronden</button>`;
    };
    const add = (methodId, amount) => {
      const mm = cfg().payments.find((x) => x.id === methodId); const rem = t.total - pays.reduce((a, p) => a + p.amount, 0);
      if (amount <= 0) return;
      if (mm.type !== 'cash' && amount > rem) amount = rem;
      pays.push({ method: mm.id, name: mm.name, amount }); paint();
    };
    m.body.addEventListener('click', async (e) => {
      const pm = e.target.closest('[data-pm]'), q = e.target.closest('[data-quick]'), pd = e.target.closest('[data-pdel]'), ok = e.target.closest('[data-pok]');
      if (pm) add(pm.dataset.pm, Core.parseMoney($('#payAmt', m.body).value));
      if (q) add((cfg().payments.find((p) => p.type === 'cash') || cfg().payments[0]).id, +q.dataset.quick);
      if (pd) { pays.splice(+pd.dataset.pdel, 1); paint(); }
      if (ok) { await finalize(pays, m); }
    });
    paint();
  });

  async function finalize(pays, m) {
    try {
      const input = { lines: cart.lines.map((l) => Object.assign({}, l)), discount: cart.discount, customerId: cart.customerId, employeeId: empId, storeId: storeId(), payments: pays.map((p) => ({ method: p.method, amount: p.amount })), redeemPoints: redeemPts(), note: cart.note, diningId: curDining() };
      const order = Store.tx(['orders', 'stock', 'stockMoves', 'counters', 'customers', 'parked'], (s) => {
        const o = Core.createOrder(s, input);
        if (cart.parkedId) s.parked = s.parked.filter((p) => p.id !== cart.parkedId);
        return o;
      });
      m.close(); clearCart(); renderCart(); renderTiles();
      saveCart('paid', { number: order.number, paidTotal: order.total, change: order.change });
      setTimeout(() => { if (!cart.lines.length) saveCart(); }, 20000);
      if (cfg().autoPrint) { Print.order(order, cfg().printCustomer && cfg().printKitchen ? 'both' : cfg().printCustomer ? 'customer' : 'seller'); }
      successModal(order);
    } catch (e) { toast(e.message, 'err'); }
  }
  function successModal(o) {
    const cu = o.customerId && S().customers.find((c) => c.id === o.customerId);
    const m = UI.modal({
      title: 'Bestelling betaald', closable: true, body: `<div class="center"><small>Roep-nummer klant en verkoper</small><div class="pickbig">${o.number}</div>
        <div class="pickrow"><span>Bon <b>${esc(o.receiptNo)}</b></span><span>Totaal <b>${money(o.total)}</b></span>${o.dining ? `<span>${I(o.diningId === 'delivery' ? 'delivery_dining' : o.diningId === 'dinein' ? 'restaurant' : 'takeout_dining')}<b>${esc(o.dining)}</b></span>` : ''}${o.change ? `<span>Wisselgeld <b>${money(o.change)}</b></span>` : ''}</div>
        ${cu ? `<p><small>${esc(cu.name)}: +${o.pointsEarned} punten (saldo ${cu.points})</small></p>` : ''}</div>
        <div class="row wrap mt" style="justify-content:center"><button class="btn primary" data-a="both">${I('print')} Print beide bonnen</button><button class="btn" data-a="customer">Klantbon</button>${cfg().printKitchen !== false ? '<button class="btn" data-a="seller">Verkopersbon</button>' : ''}<button class="btn" data-a="mail">${I('mail')} E-mail/delen</button></div>`,
      buttons: [{ label: 'Nieuwe bestelling', cls: 'primary' }]
    });
    m.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'mail') return emailDialog(o);
      Print.order(o, b.dataset.a);
    });
  }
  async function emailDialog(o) {
    const cu = o.customerId && S().customers.find((c) => c.id === o.customerId);
    const f = await UI.formModal({ title: 'Digitale bon', fields: [{ name: 'to', label: 'E-mailadres klant', type: 'text', full: true }], values: { to: (cu && cu.email) || '' }, submit: 'E-mail openen', extraButtons: [{ label: 'Delen / downloaden', close: true, onClick: () => { Print.share(o); } }] });
    if (f) Platform.openExternal(Print.mailto(o, f.to));
  }

  /* ---------- bestellingen ---------- */
  let hist = { q: '', day: UI.inputDate(Date.now()), all: false };
  function renderOrders() {
    const sid = storeId();
    view().innerHTML = `<div class="page-head"><h2>Bestellingen</h2><span class="grow"></span>
        <div class="callbox"><input id="callNum" inputmode="numeric" placeholder="Nr." aria-label="Nummer afroepen"><button class="btn primary" data-act="call-number">${I('notifications_active')} Roep nummer af</button></div></div>
      <div id="boardBox">${Board.boardHtml(sid, { full: true })}</div>
      <div class="page-head mt"><h2>Bonnenhistorie</h2><span class="grow"></span>
        <input data-input="hist-q" id="histQ" placeholder="Zoek bon-/afhaalnummer of klant" style="width:240px" value="${esc(hist.q)}">
        <input type="date" data-change="hist-day" value="${hist.day}" style="width:auto"><label class="row"><input type="checkbox" data-change="hist-all" ${hist.all ? 'checked' : ''}> Alles</label></div>
      <div class="table-wrap" id="histBox"></div>`;
    renderHist();
    $('#callNum').addEventListener('keydown', (e) => { if (e.key === 'Enter') callByNumber(); });
  }
  function renderHist() {
    const box = $('#histBox'); if (!box) return;
    const q = hist.q.trim().toLowerCase();
    const from = hist.all ? 0 : UI.fromInputDate(hist.day), to = hist.all ? Date.now() + 1 : UI.fromInputDate(hist.day, true);
    const list = S().orders.filter((o) => o.storeId === storeId() && o.createdAt >= from && o.createdAt <= to
      && (!q || (o.receiptNo + ' ' + o.number + ' ' + (o.customerName || '')).toLowerCase().includes(q))).sort((a, b) => b.createdAt - a.createdAt).slice(0, 300);
    const st = { new: 'Nieuw', preparing: 'In bereiding', ready: 'Klaar', done: 'Afgehaald', cancelled: 'Geannuleerd' };
    box.innerHTML = list.length ? `<table><thead><tr><th>Nr</th><th>Bon</th><th>Tijd</th><th>Klant</th><th>Status</th><th class="num">Totaal</th></tr></thead><tbody>${list.map((o) => `<tr class="click" data-act="order-detail" data-id="${o.id}"><td><b>${o.type === 'refund' ? I('undo') : o.number}</b></td><td>${esc(o.receiptNo)}</td><td>${fmtDT(o.createdAt)}</td><td>${esc(o.customerName || '')}${o.dining ? ` <small class="mute">${esc(o.dining)}</small>` : ''}</td><td>${o.type === 'refund' ? '<span class="badge red">Retour</span>' : `<span class="badge ${o.status === 'ready' ? 'green' : o.status === 'cancelled' ? 'red' : ''}">${st[o.status]}</span>`}</td><td class="num">${money(o.total)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Geen bonnen gevonden.</div>';
  }
  UI.onInput('hist-q', (el) => { hist.q = el.value; renderHist(); });
  UI.onChange('hist-day', (el) => { hist.day = el.value; renderHist(); });
  UI.onChange('hist-all', (el) => { hist.all = el.checked; renderHist(); });
  function callByNumber() {
    const n = parseInt($('#callNum').value, 10); if (!n) return;
    try { const o = Store.tx(['orders', 'lastCall'], (s) => Core.callNumber(s, storeId(), n)); toast('Nummer ' + o.number + ' afgeroepen'); if (cfg().speakOnPos) Speech.announce(o.number, { voice: cfg().speak }); $('#callNum').value = ''; renderOrders(); }
    catch (e) { toast(e.message, 'err'); }
  }
  UI.act('call-number', () => { Speech.unlock(); callByNumber(); });
  UI.act('order-detail', (el) => orderDetail(Core.findOrder(S(), el.dataset.id)));

  function orderDetail(o) {
    const refunds = S().orders.filter((r) => r.refundOf === o.id);
    const m = UI.modal({
      title: (o.type === 'refund' ? 'Retour ' : 'Bon ') + o.receiptNo, wide: true,
      body: `<div class="row wrap gap mb"><div><small>Afhaalnummer</small><div style="font-size:34px;font-weight:900">${o.number}</div></div><div><small>Datum</small><br><b>${fmtDT(o.createdAt)}</b></div><div><small>Kassier</small><br><b>${esc((S().employees.find((e) => e.id === o.employeeId) || {}).name || '–')}</b></div>${o.dining ? `<div><small>Bestelwijze</small><br><b>${esc(o.dining)}</b></div>` : ''}${o.customerName ? `<div><small>Klant</small><br><b>${esc(o.customerName)}</b></div>` : ''}</div>
        <div class="table-wrap"><table><thead><tr><th>Artikel</th><th class="num">Aantal</th><th class="num">Bedrag</th></tr></thead><tbody>${o.lines.map((l) => `<tr><td>${esc(l.name)}${l.variantName ? ' – ' + esc(l.variantName) : ''}<br><small>${(l.mods || []).map((x) => '+ ' + esc(x.name)).join(', ')}${l.note ? ' » ' + esc(l.note) : ''}</small></td><td class="num">${l.qty}</td><td class="num">${money(l.gross)}</td></tr>`).join('')}</tbody></table></div>
        <div class="row gap mt wrap"><div class="grow">${o.payments.map((p) => `<div>${esc(p.name)}: <b>${money(p.amount)}</b></div>`).join('')}${o.change ? `<div>Wisselgeld: <b>${money(o.change)}</b></div>` : ''}${(o.breakdown || []).map((b) => `<small>${b.rate}% BTW: ${money(b.tax)}</small><br>`).join('')}</div><div class="right"><small>Totaal</small><div style="font-size:28px;font-weight:900">${money(o.total)}</div></div></div>
        ${refunds.length ? `<p class="mute">Retouren: ${refunds.map((r) => esc(r.receiptNo) + ' (' + money(r.total) + ')').join(', ')}</p>` : ''}`,
      buttons: [{ label: I('print') + ' Beide bonnen', html: true, onClick: () => { Print.order(o, 'both'); return false; } }, { label: I('mail') + ' Delen', html: true, onClick: () => { emailDialog(o); return false; } },
        ...(o.type === 'sale' && o.status !== 'cancelled' && o.lines.some((l) => l.qty - l.refundedQty > 0) ? [{ label: I('undo') + ' Retour', html: true, cls: 'warn', onClick: () => { m.close(); refundDialog(o); return false; } }] : []),
        { label: 'Sluiten', cls: 'primary' }]
    });
  }
  async function refundDialog(o) {
    const fields = o.lines.map((l) => ({ name: 'q_' + l.id, label: `${l.name}${l.variantName ? ' – ' + l.variantName : ''} (max ${l.qty - l.refundedQty})`, type: 'number' }));
    fields.push({ name: 'method', label: 'Terugbetalen via', type: 'select', options: cfg().payments.map((p) => ({ v: p.id, l: p.name })) });
    fields.push({ name: 'restock', label: 'Artikelen terug in voorraad', type: 'checkbox' });
    const f = await UI.formModal({ title: 'Retour bij ' + o.receiptNo, fields, values: Object.assign({ method: (o.payments[0] || {}).method, restock: true }, ...o.lines.map((l) => ({ ['q_' + l.id]: l.qty - l.refundedQty }))), submit: 'Retour verwerken' });
    if (!f) return;
    const picks = o.lines.map((l) => ({ lineId: l.id, qty: Math.max(0, Math.min(l.qty - l.refundedQty, Math.round(f['q_' + l.id] || 0))) })).filter((p) => p.qty > 0);
    try {
      const r = Store.tx(['orders', 'stock', 'stockMoves', 'customers'], (s) => Core.refundOrder(s, o.id, picks, empId, Date.now(), { method: f.method, restock: f.restock }));
      toast('Retour verwerkt: ' + money(-r.total)); renderOrders();
    } catch (e) { toast(e.message, 'err'); }
  }

  /* ---------- keuken ---------- */
  function renderKitchen() {
    view().innerHTML = `<div class="page-head"><h2>Keuken</h2><span class="mute">Alle bestellingen met één oogopslag. Tik op "Klaar &amp; roep af" om het nummer door te geven aan de klant.</span></div>${Board.boardHtml(storeId(), { full: false })}`;
  }

  /* ---------- kasdienst, klokken ---------- */
  UI.act('shift', () => {
    const sh = Core.currentShift(S(), storeId());
    if (!sh) {
      UI.formModal({ title: 'Kasdienst openen', fields: [{ name: 'cash', label: 'Startbedrag in de kassalade', type: 'money' }], values: { cash: 0 }, submit: 'Openen' }).then((f) => {
        if (f) { Store.tx(['shifts'], (s) => Core.openShift(s, storeId(), empId, f.cash)); toast('Kasdienst geopend'); renderShell(); }
      });
      return;
    }
    const sum = Core.shiftSummary(S(), sh);
    const m = UI.modal({
      title: 'Kasdienst', body: `<p>Geopend ${fmtDT(sh.openedAt)}</p><table><tbody><tr><td>Startbedrag</td><td class="num">${money(sh.startCash)}</td></tr><tr><td>Contante verkopen</td><td class="num">${money(sum.cashSales)}</td></tr><tr><td>Geld erin</td><td class="num">${money(sum.paidIn)}</td></tr><tr><td>Geld eruit</td><td class="num">−${money(sum.paidOut)}</td></tr><tr><td><b>Verwacht in lade</b></td><td class="num"><b>${money(sum.expected)}</b></td></tr></tbody></table>`,
      buttons: [{ label: 'Geld in/uit kas', onClick: async () => {
        const f = await UI.formModal({ title: 'Geld in/uit kas', fields: [{ name: 'type', label: 'Soort', type: 'select', options: [{ v: 'in', l: 'Geld erin' }, { v: 'out', l: 'Geld eruit' }] }, { name: 'amount', label: 'Bedrag', type: 'money', required: true }, { name: 'note', label: 'Reden', type: 'text', full: true }], values: { type: 'in' } });
        if (f && f.amount > 0) Store.tx(['shifts'], () => { sh.moves.push({ type: f.type, amount: f.amount, note: f.note, at: Date.now() }); });
      } }, { label: 'Dienst afsluiten', cls: 'danger', onClick: async () => {
        const f = await UI.formModal({ title: 'Kasdienst afsluiten', fields: [{ name: 'counted', label: 'Geteld bedrag in lade (verwacht ' + money(sum.expected) + ')', type: 'money' }], values: { counted: sum.expected }, submit: 'Afsluiten' });
        if (!f) return;
        const c = Store.tx(['shifts'], (s) => Core.closeShift(s, sh.id, f.counted));
        Print.reportSlip('Kasdienst afgesloten', [['Geopend', fmtDT(c.openedAt)], ['Gesloten', fmtDT(c.closedAt)], ['Startbedrag', money(c.startCash)], ['Contante verkopen', money(sum.cashSales)], ['Verwacht', money(c.expected)], ['Geteld', money(c.counted)], ['Verschil', money(c.difference)]]);
        renderShell();
      } }, { label: 'Sluiten', cls: 'primary' }]
    });
  });
  UI.act('clock', () => {
    if (!empId) return toast('Log eerst in met je naam.', 'err');
    try {
      const open = S().timeclock.some((t) => t.employeeId === empId && !t.out);
      Store.tx(['timeclock'], (s) => open ? Core.clockOut(s, empId) : Core.clockIn(s, empId));
      toast(open ? 'Uitgeklokt' : 'Ingeklokt'); renderShell();
    } catch (e) { toast(e.message, 'err'); }
  });

  /* ---------- schermen openen ---------- */
  UI.act('sync', () => BO.syncDialog());
  /* In de app (Tauri) opent een scherm in een eigen venster in plaats van een browsertabblad. */
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[data-screen]');
    if (!a || !Platform.isTauri) return;
    e.preventDefault(); Platform.openScreen(a.dataset.screen, localStorage.getItem('gratispos.store') || '');
  });
  UI.act('screens', () => {
    const base = Platform.publicBase();
    const links = [['pickup', I('campaign') + 'Afroepscherm (klanten)', 'Toont "in bereiding" en "klaar" – hier verschijnt het afgeroepen nummer met geluid.'], ['kitchen', I('restaurant') + 'Keukenscherm', 'Bestellingen + totaal te maken.'], ...(feat('customerScreen') ? [['customer', I('receipt_long') + 'Klantscherm', 'Toont de lopende bon en het totaal.']] : [])];
    UI.modal({
      title: 'Extra schermen openen', body: `<p class="mute">Open een scherm op een tweede monitor, tablet of tv. ${Platform.isDesktopApp ? 'Elk scherm opent in een eigen venster, bijvoorbeeld op een tweede monitor. ' : ''}${Store.serverMode ? '<b>Server actief:</b> werkt op meerdere apparaten in hetzelfde wifi.' : (Platform.isTauri ? 'Zonder server werkt dit alleen in deze app. Stel een server in via Synchronisatie voor meerdere apparaten.' : 'Zonder server werkt dit in dezelfde browser op deze computer. Start <code>start.bat</code> voor meerdere apparaten.')}</p>` +
        links.map((l) => `<div class="row mb"><div class="grow"><b>${l[1]}</b><br><small>${l[2]}</small></div><a class="btn primary" target="_blank" rel="noopener" data-screen="${l[0]}" href="display.html?view=${l[0]}">Openen</a></div>`).join('') + (base ? `<small>Adres voor andere apparaten: <code>${esc(base)}display.html?view=pickup</code></small>` : '')
    });
  });

  /* ---------- inloggen ---------- */
  function renderLock() {
    document.body.dataset.theme = cfg().theme;
    $('#app').innerHTML = `<div class="lock card">${logoImg('lock-logo')}<h1>${esc(cfg().storeName)}</h1><p class="mute">Kies je naam en voer je pincode in.</p><div class="emp-pick" id="empPick">${S().employees.map((e) => `<button class="btn big" data-emp="${e.id}">${esc(e.name)}</button>`).join('')}</div><div id="pinBox"></div></div>`;
    $('#empPick').addEventListener('click', (e) => {
      const b = e.target.closest('[data-emp]'); if (!b) return;
      const em = S().employees.find((x) => x.id === b.dataset.emp); let pin = '';
      const paint = (err) => {
        $('#pinBox').innerHTML = `<h3>${esc(em.name)}</h3><div class="pindots">${'●'.repeat(pin.length) || '&nbsp;'}</div>${err ? '<div style="color:var(--danger)">Onjuiste pincode</div>' : ''}<div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '⌫', 0, '✓'].map((k) => `<button data-k="${k}">${k === '⌫' ? I('backspace') : k === '✓' ? I('check') : k}</button>`).join('')}</div>`;
      };
      paint();
      $('#pinBox').onclick = (ev) => {
        const k = ev.target.closest('[data-k]'); if (!k) return; const v = k.dataset.k;
        if (v === '⌫') pin = pin.slice(0, -1); else if (v === '✓') { if (pin === em.pin) return login(em.id); pin = ''; return paint(true); } else pin += v;
        if (pin.length === (em.pin || '').length && pin === em.pin) return login(em.id);
        paint();
      };
    });
  }
  function login(id) { empId = id; sessionStorage.setItem('gratispos.emp', id); boot(); }
  UI.act('lock', () => { sessionStorage.removeItem('gratispos.emp'); empId = null; if (cfg().requirePin) renderLock(); else { empId = null; toast('Vergrendelen staat uit (Instellingen → Beveiliging).'); } });
  UI.act('switch-user', () => {
    UI.modal({ title: 'Wissel van gebruiker', body: `<div class="emp-pick" id="swPick">${S().employees.map((e) => `<button class="btn big" data-emp="${e.id}">${esc(e.name)}<br><small>${e.role}</small></button>`).join('')}</div>` });
    $('#swPick').addEventListener('click', (e) => { const b = e.target.closest('[data-emp]'); if (!b) return; const em = S().employees.find((x) => x.id === b.dataset.emp); if (cfg().requirePin) { sessionStorage.removeItem('gratispos.emp'); empId = null; renderLock(); } else login(em.id); });
  });
  UI.act('switch-store', (el) => { localStorage.setItem('gratispos.store', el.value); renderShell(); renderRoute(); });
  UI.onChange('store-select', (el) => { localStorage.setItem('gratispos.store', el.value); renderShell(); renderRoute(); });

  /* ---------- shell & routes ---------- */
  function route() { const h = location.hash.replace(/^#\/?/, '') || 'pos'; const [r, ...rest] = h.split('/'); return { r, sub: rest.join('/') }; }
  function renderShell() {
    const { r } = route(); const active = Core.activeOrders(S(), storeId()).length;
    const sh = Core.currentShift(S(), storeId()); const clocked = S().timeclock.some((t) => t.employeeId === empId && !t.out);
    const nav = [['pos', 'Kassa', 'shopping_cart'], ['orders', 'Bestellingen', 'receipt_long'], ['kitchen', 'Keuken', 'restaurant'], ['bo', 'Back-office', 'settings']].filter((n) => can(n[0]));
    $('#topbar').innerHTML = `<span class="brand">${logoImg('brand-logo')}<span class="brand-name">${esc(cfg().storeName)}</span></span>
      <nav class="nav">${nav.map((n) => `<a href="#/${n[0]}" class="${r === n[0] ? 'on' : ''}">${I(n[2])}${n[1]}${n[0] === 'orders' && active ? `<span class="badge ${r === 'orders' ? '' : 'red'}">${active}</span>` : ''}</a>`).join('')}</nav><span class="spacer"></span>
      ${S().stores.length > 1 ? `<select data-change="store-select" style="width:auto">${S().stores.map((s) => `<option value="${s.id}" ${s.id === storeId() ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>` : ''}
      <button class="btn small ghost" data-act="sync" title="${Store.serverMode ? (Store.connected ? 'Verbonden met server' : 'Server niet bereikbaar – wijzigingen worden bewaard en later verstuurd') : 'Lokaal (alleen deze browser)'} – klik voor synchronisatie"><span class="status-dot ${Store.serverMode ? (Store.connected ? 'on' : '') : 'on'}"></span><span class="lbl">${Store.serverMode ? (Store.connected ? 'Online' : 'Offline') : 'Lokaal'}</span>${Store.dirty.size ? ` <span class="badge amber">${Store.dirty.size}</span>` : ''}</button>
      <button class="btn small" data-act="screens" aria-label="Schermen" title="Schermen">${I('tv')}<span class="lbl">Schermen</span></button>
      ${can('pos') && feat('shifts') ? `<button class="btn small" data-act="shift" aria-label="Kasdienst" title="Kasdienst">${I('point_of_sale')}<span class="lbl">${sh ? 'Kasdienst open' : 'Kasdienst'}</span></button>` : ''}
      ${empId ? `<button class="btn small" data-act="clock" aria-label="${clocked ? 'Uitklokken' : 'Inklokken'}" title="${clocked ? 'Uitklokken' : 'Inklokken'}">${I(clocked ? 'logout' : 'login')}<span class="lbl">${clocked ? 'Uitklokken' : 'Inklokken'}</span></button>` : ''}
      <button class="btn small" data-act="switch-user" aria-label="Gebruiker wisselen" title="Gebruiker wisselen">${I('person')}<span class="lbl">${esc(emp() ? emp().name : 'Gebruiker')}</span></button>${cfg().requirePin ? `<button class="btn small" data-act="lock" aria-label="Vergrendelen">${I('lock')}</button>` : ''}`;
  }
  function renderRoute() {
    const { r, sub } = route();
    if (!can(r)) { location.hash = '#/' + (ROUTES[role()] || ['pos'])[0]; return; }
    renderShell();
    if (r === 'pos') renderPos();
    else if (r === 'orders') renderOrders();
    else if (r === 'kitchen') renderKitchen();
    else if (r === 'bo') BO.render(view(), sub || 'items', { can: (s) => !OWNER_ONLY_BO.includes(s) || role() === 'owner', storeId, empId: () => empId, rerender: renderRoute });
    else location.hash = '#/pos';
    view().scrollTop = 0;
  }

  function softRefresh() {
    if (UI.modalOpen()) return;
    const { r } = route(); const a = document.activeElement;
    renderShell();
    if (r === 'orders') { if (!(a && a.tagName === 'INPUT')) renderOrders(); else { $('#boardBox').innerHTML = Board.boardHtml(storeId(), { full: true }); } }
    else if (r === 'kitchen') renderKitchen();
    else if (r === 'pos' && !(a && a.tagName === 'INPUT' && a.id !== 'posSearch')) { renderTiles(); renderCart(); }
  }

  async function boot() {
    document.body.dataset.theme = cfg().theme;
    if (!$('#topbar')) $('#app').innerHTML = '<header class="topbar" id="topbar"></header><main id="view"></main>';
    else if (!$('#view')) $('#app').innerHTML = '<header class="topbar" id="topbar"></header><main id="view"></main>';
    if (!empId) { const o = S().employees.find((e) => e.role === 'owner') || S().employees[0]; if (!cfg().requirePin) { empId = o.id; sessionStorage.setItem('gratispos.emp', empId); } }
    if (!empId && cfg().requirePin) return renderLock();
    restoreCart();
    if (!location.hash) location.hash = '#/' + (ROUTES[role()] || ['pos'])[0];
    renderRoute();
  }

  async function start() {
    await Store.init();
    Board.init(() => { renderShell(); const { r } = route(); if (r === 'orders') renderOrders(); else if (r === 'kitchen') renderKitchen(); }, { full: true, speakLocal: true, employeeId: () => empId });
    Store.on((src) => { if (src === 'conn') return renderShell(); softRefresh(); });
    window.addEventListener('hashchange', () => { if ($('#view')) renderRoute(); });
    setInterval(() => { const { r } = route(); if ((r === 'orders' || r === 'kitchen') && !UI.modalOpen() && !(document.activeElement && document.activeElement.tagName === 'INPUT')) softRefresh(); }, 15000);
    document.addEventListener('pointerdown', () => Speech.unlock(), { once: true });
    await boot();
    if (Store.firstRun) welcome();
  }
  function welcome() {
    const m = UI.modal({
      title: 'Welkom bij ' + cfg().storeName, body: `<div class="center">${logoImg('welcome-logo')}</div><p>Het voorbeeldmenu (broodjes, dranken, snacks) is geladen zodat je meteen kunt oefenen. Alles is gratis: kassa, voorraad, klanten, personeel, rapporten en onbeperkte geschiedenis.</p>
        <p>Elke bestelling krijgt een uniek nummer op de klantbon en de verkopersbon. Roep het nummer af op de Bestellingen-pagina; de klant met dat nummer haalt de bestelling op.</p><p><b>Bonnen printen:</b> zet bij Instellingen → Bon &amp; printen "Direct printen na betaling" aan. Er komen dan een klantbon en een verkopersbon met hetzelfde nummer.</p>`,
      buttons: [{ label: 'Leeg beginnen', onClick: async () => { if (await UI.confirm('Voorbeeldmenu verwijderen en leeg beginnen?')) { Store.reset(false); boot(); } else return false; } }, { label: 'Voorbeeldmenu houden', cls: 'primary' }]
    });
  }

  return { start, emp, empId: () => empId, storeId, curStore, cfg, renderRoute, renderShell, orderDetail, printOrder: (o, w) => Print.order(o, w), successModal, can, role, clearCart, afterCart, boot, restoreCart };
})();

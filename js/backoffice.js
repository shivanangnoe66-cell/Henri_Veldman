/* Back-office: artikelen, categorieën, voorraad, inkoop, klanten, medewerkers, rapporten, instellingen.
   Alles gratis: onbeperkte geschiedenis, medewerkersbeheer en uitgebreide voorraad zitten er standaard in. */
window.BO = (function () {
  'use strict';
  const { esc, $, $$, money, fmtDT, fmtDate, toast, icon: I } = UI;
  const S = () => Store.state;
  const cfg = () => Store.state.settings;
  let ctx = null, box = null;

  const TABS = [['items', 'Artikelen'], ['categories', 'Categorieën'], ['inventory', 'Voorraad'], ['purchase', 'Inkoop'], ['suppliers', 'Leveranciers'], ['customers', 'Klanten'], ['employees', 'Medewerkers'], ['reports', 'Rapporten'], ['settings', 'Instellingen']];
  const catName = (id) => (S().categories.find((c) => c.id === id) || {}).name || '–';
  const empName = (id) => (S().employees.find((e) => e.id === id) || {}).name || '–';
  const itemName = (id) => (S().items.find((i) => i.id === id) || {}).name || '(verwijderd)';

  function render(container, sub, c) {
    ctx = c; box = container;
    const [tab, arg] = sub.split('/');
    if (!ctx.can(tab)) { container.innerHTML = '<div class="empty">Alleen de eigenaar heeft toegang tot dit onderdeel.</div>'; return; }
    container.innerHTML = `<div class="subnav">${TABS.filter((t) => ctx.can(t[0])).map((t) => `<a href="#/bo/${t[0]}" class="${t[0] === tab ? 'on' : ''}">${t[1]}${t[0] === 'inventory' && cfg().features.lowStockAlert && Core.lowStock(S(), ctx.storeId()).length ? ' <span class="badge red">' + Core.lowStock(S(), ctx.storeId()).length + '</span>' : ''}</a>`).join('')}</div><div id="boBody"></div>`;
    const body = $('#boBody');
    ({ items, categories, inventory, purchase, suppliers, customers, employees, reports, settings }[tab] || items)(body, arg);
  }
  const refresh = () => { ctx.rerender(); };

  /* ================= Artikelen ================= */
  let itemQ = '';
  function items(el) {
    const q = itemQ.toLowerCase();
    const list = S().items.filter((i) => !q || [i.name, i.sku, i.barcode].join(' ').toLowerCase().includes(q));
    el.innerHTML = `<div class="page-head"><h2>Artikelen <span class="badge">${S().items.length}</span></h2><span class="grow"></span>
      <input id="itemQ" placeholder="Zoeken…" value="${esc(itemQ)}" style="width:220px">
      <button class="btn" data-act="item-import">Importeren (CSV)</button><button class="btn" data-act="item-export">Exporteren</button><button class="btn primary" data-act="item-new">+ Artikel</button></div>
      <div class="table-wrap"><table><thead><tr><th>Artikel</th><th>Categorie</th><th class="num">Prijs</th><th class="num">Kostprijs</th><th>SKU / barcode</th><th class="num">Voorraad</th></tr></thead><tbody>${list.map((i) => `<tr class="click" data-act="item-edit" data-id="${i.id}"><td><b>${esc(i.name)}</b>${i.variants.length ? ` <span class="badge">${i.variants.length} varianten</span>` : ''}${i.components.length ? ' <span class="badge">samengesteld</span>' : ''}${i.active === false ? ' <span class="badge red">inactief</span>' : ''}</td><td>${esc(catName(i.categoryId))}</td><td class="num">${money(i.price)}</td><td class="num">${money(i.cost)}</td><td>${esc(i.sku)} ${esc(i.barcode)}</td><td class="num">${i.trackStock ? Core.getStock(S(), ctx.storeId(), i.id, i.variants[0] ? i.variants[0].id : '') : '–'}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Nog geen artikelen. Voeg je eerste artikel toe!</td></tr>'}</tbody></table></div>`;
    $('#itemQ').addEventListener('input', (e) => { itemQ = e.target.value; const pos = e.target.selectionStart; items(el); const n = $('#itemQ'); n.focus(); n.setSelectionRange(pos, pos); });
  }
  async function editItem(it) {
    const isNew = !it;
    const base = it || { name: '', categoryId: S().categories[0] ? S().categories[0].id : '', price: 0, cost: 0, taxId: cfg().defaultTaxId, sku: '', barcode: '', color: '', trackStock: false, lowStock: 0, variants: [], modifiers: [], components: [], active: true };
    const fields = [
      { name: 'name', label: 'Naam', type: 'text', required: true, full: true },
      { name: 'categoryId', label: 'Categorie', type: 'select', options: [{ v: '', l: '– geen –' }, ...S().categories.map((c) => ({ v: c.id, l: c.name }))] },
      { name: 'taxId', label: 'BTW', type: 'select', options: cfg().taxes.map((t) => ({ v: t.id, l: t.name + ' ' + t.rate + '%' })) },
      { name: 'price', label: 'Prijs', type: 'money' }, { name: 'cost', label: 'Kostprijs', type: 'money' },
      { name: 'sku', label: 'SKU', type: 'text' }, { name: 'barcode', label: 'Streepjescode', type: 'text' },
      { name: 'color', label: 'Tegelkleur (leeg = categoriekleur)', type: 'color' }, { name: 'active', label: 'Actief (zichtbaar in kassa)', type: 'checkbox' },
      { name: 'trackStock', label: 'Voorraad bijhouden', type: 'checkbox' }, { name: 'lowStock', label: 'Melding bij voorraad ≤', type: 'number' },
      { name: 'variants', label: 'Varianten (bijv. maat of brood)', type: 'rows', addLabel: 'Variant', columns: [{ name: 'name', label: 'Naam', flex: 3 }, { name: 'price', label: 'Prijs', type: 'money', flex: 2 }, { name: 'sku', label: 'SKU', flex: 2 }, { name: 'barcode', label: 'Barcode', flex: 2 }, { name: 'id', hidden: true }] },
      { name: 'modifiers', label: "Extra's (bijv. extra saus)", type: 'rows', addLabel: "Extra", columns: [{ name: 'name', label: 'Naam', flex: 3 }, { name: 'price', label: 'Meerprijs', type: 'money', flex: 2 }] },
      { name: 'components', label: 'Samenstelling (verbruikt voorraad van andere artikelen)', type: 'rows', addLabel: 'Onderdeel', columns: [{ name: 'itemId', label: 'Artikel', type: 'select', flex: 3, options: S().items.filter((x) => !it || x.id !== it.id).map((x) => ({ v: x.id, l: x.name })) }, { name: 'qty', label: 'Aantal', type: 'number', flex: 1 }] }
    ];
    const f = await UI.formModal({
      title: isNew ? 'Nieuw artikel' : base.name, fields, values: Object.assign({}, base, { color: base.color || '#cccccc' }), wide: true,
      extraButtons: isNew ? [] : [{ label: 'Verwijderen', cls: 'danger', close: true, onClick: async () => { if (!(await UI.confirm('Artikel "' + base.name + '" verwijderen?', { danger: true, ok: 'Verwijderen' }))) return false; Store.tx(['items'], (s) => { s.items = s.items.filter((x) => x.id !== base.id); }); refresh(); } }]
    });
    if (!f) return;
    const data = {
      name: f.name, categoryId: f.categoryId, taxId: f.taxId, price: f.price, cost: f.cost, sku: f.sku, barcode: f.barcode, trackStock: f.trackStock, lowStock: f.lowStock || 0, active: f.active,
      color: f.color && f.color !== '#cccccc' ? f.color : (base.color || ''),
      variants: f.variants.map((v) => ({ id: v.id || Core.uid('v_'), name: v.name, price: v.price || f.price, sku: v.sku, barcode: v.barcode })),
      modifiers: f.modifiers, components: f.components.filter((c) => c.itemId && c.qty > 0)
    };
    Store.tx(['items'], (s) => { if (isNew) s.items.push(Object.assign({ id: Core.uid('it_') }, data)); else Object.assign(S().items.find((x) => x.id === base.id), data); });
    toast('Artikel opgeslagen'); refresh();
  }
  UI.act('item-new', () => editItem(null));
  UI.act('item-edit', (el) => editItem(S().items.find((i) => i.id === el.dataset.id)));
  UI.act('item-export', () => UI.download('artikelen.csv', UI.csv([['naam', 'categorie', 'prijs', 'kostprijs', 'sku', 'barcode'], ...S().items.map((i) => [i.name, catName(i.categoryId), UI.csvMoney(i.price), UI.csvMoney(i.cost), i.sku, i.barcode])]), 'text/csv'));
  UI.act('item-import', () => {
    const m = UI.modal({
      title: 'Artikelen importeren', body: `<p>CSV-bestand met kolommen: <code>naam;categorie;prijs;kostprijs;sku;barcode</code> (eerste regel = kopregel). Ontbrekende categorieën worden aangemaakt.</p><input type="file" id="csvFile" accept=".csv,.txt">`,
      buttons: [{ label: 'Annuleren' }, { label: 'Importeren', cls: 'primary', onClick: async () => {
        const file = $('#csvFile').files[0]; if (!file) { toast('Kies eerst een bestand', 'err'); return false; }
        const text = (await file.text()).replace(/^\ufeff/, ''); const sep = text.split('\n')[0].includes(';') ? ';' : ',';
        const rows = text.split(/\r?\n/).filter(Boolean).slice(1).map((l) => l.split(sep).map((c) => c.replace(/^"|"$/g, '').trim()));
        let n = 0;
        Store.tx(['items', 'categories'], (s) => {
          for (const r of rows) {
            if (!r[0]) continue;
            let cat = s.categories.find((c) => c.name.toLowerCase() === (r[1] || '').toLowerCase());
            if (!cat && r[1]) { cat = { id: Core.uid('cat_'), name: r[1], color: '#' + Math.floor(Math.random() * 0x777777 + 0x555555).toString(16) }; s.categories.push(cat); }
            s.items.push({ id: Core.uid('it_'), name: r[0], categoryId: cat ? cat.id : '', price: Core.parseMoney(r[2]), cost: Core.parseMoney(r[3]), taxId: cfg().defaultTaxId, sku: r[4] || '', barcode: r[5] || '', color: '', trackStock: false, lowStock: 0, variants: [], modifiers: [], components: [], active: true }); n++;
          }
        });
        toast(n + ' artikelen geïmporteerd'); refresh();
      } }]
    });
  });

  /* ================= Categorieën ================= */
  function categories(el) {
    el.innerHTML = `<div class="page-head"><h2>Categorieën</h2><span class="grow"></span><button class="btn primary" data-act="cat-new">+ Categorie</button></div>
      <div class="table-wrap"><table><tbody>${S().categories.map((c) => `<tr class="click" data-act="cat-edit" data-id="${c.id}"><td style="width:40px"><span style="display:inline-block;width:22px;height:22px;border-radius:6px;background:${esc(c.color)}"></span></td><td><b>${esc(c.name)}</b></td><td class="num">${S().items.filter((i) => i.categoryId === c.id).length} artikelen</td></tr>`).join('') || '<tr><td class="empty">Nog geen categorieën.</td></tr>'}</tbody></table></div>`;
  }
  async function editCat(c) {
    const f = await UI.formModal({ title: c ? c.name : 'Nieuwe categorie', fields: [{ name: 'name', label: 'Naam', type: 'text', required: true, full: true }, { name: 'color', label: 'Kleur', type: 'color' }], values: c || { color: '#5b8def' },
      extraButtons: c ? [{ label: 'Verwijderen', cls: 'danger', close: true, onClick: async () => { if (!(await UI.confirm('Categorie verwijderen? Artikelen blijven bestaan zonder categorie.', { danger: true }))) return false; Store.tx(['categories', 'items'], (s) => { s.categories = s.categories.filter((x) => x.id !== c.id); s.items.forEach((i) => { if (i.categoryId === c.id) i.categoryId = ''; }); }); refresh(); } }] : [] });
    if (!f) return;
    Store.tx(['categories'], (s) => { if (c) Object.assign(s.categories.find((x) => x.id === c.id), f); else s.categories.push({ id: Core.uid('cat_'), name: f.name, color: f.color }); });
    refresh();
  }
  UI.act('cat-new', () => editCat(null));
  UI.act('cat-edit', (el) => editCat(S().categories.find((c) => c.id === el.dataset.id)));

  /* ================= Voorraad ================= */
  function stockRows(sid) {
    const rows = [];
    for (const it of S().items) {
      if (!it.trackStock) continue;
      const vs = it.variants.length ? it.variants : [{ id: '', name: '' }];
      for (const v of vs) rows.push({ it, v, qty: Core.getStock(S(), sid, it.id, v.id) });
    }
    return rows;
  }
  function inventory(el) {
    const sid = ctx.storeId(), rows = stockRows(sid), low = Core.lowStock(S(), sid);
    const value = rows.reduce((a, r) => a + Math.max(0, r.qty) * r.it.cost, 0);
    const moves = S().stockMoves.filter((m) => m.storeId === sid).slice(-25).reverse();
    el.innerHTML = `<div class="page-head"><h2>Voorraad – ${esc((S().stores.find((s) => s.id === sid) || {}).name)}</h2><span class="grow"></span>
        <button class="btn" data-act="stock-transfer" ${S().stores.length < 2 ? 'disabled title="Voeg eerst een tweede winkel toe bij Instellingen"' : ''}>Overboeken</button><button class="btn" data-act="stock-labels">${I('sell')} Etiketten</button><button class="btn" data-act="stock-export">Exporteren</button></div>
      <div class="kpis"><div class="kpi"><span>Artikelen met voorraad</span><b>${rows.length}</b></div><div class="kpi"><span>Voorraadwaarde (kostprijs)</span><b>${money(value)}</b></div><div class="kpi"><span>Bijna op / op</span><b style="color:${low.length ? 'var(--danger)' : 'inherit'}">${low.length}</b></div></div>
      ${low.length && cfg().features.lowStockAlert ? `<div class="notice"><b>${I('warning')} Voorraadmelding:</b> ${low.map((l) => esc(l.item.name + (l.variant ? ' ' + l.variant.name : '')) + ' (' + l.qty + ')').join(', ')}</div>` : ''}
      <div class="table-wrap mb"><table><thead><tr><th>Artikel</th><th class="num">Voorraad</th><th class="num">Melding ≤</th><th class="num">Waarde</th><th></th></tr></thead><tbody>${rows.map((r) => `<tr><td><b>${esc(r.it.name)}</b> ${esc(r.v.name)}</td><td class="num"><span class="badge ${r.qty <= (r.it.lowStock || 0) ? 'red' : 'green'}">${r.qty}</span></td><td class="num">${r.it.lowStock || 0}</td><td class="num">${money(Math.max(0, r.qty) * r.it.cost)}</td><td class="right"><button class="btn small" data-act="stock-adj" data-id="${r.it.id}" data-v="${r.v.id}">Aanpassen</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">Zet bij een artikel "Voorraad bijhouden" aan om het hier te zien.</td></tr>'}</tbody></table></div>
      <h3>Laatste mutaties</h3><div class="table-wrap"><table><thead><tr><th>Tijd</th><th>Artikel</th><th class="num">Wijziging</th><th>Reden</th></tr></thead><tbody>${moves.map((m) => `<tr><td>${fmtDT(m.ts)}</td><td>${esc(itemName(m.itemId))}</td><td class="num">${m.delta > 0 ? '+' : ''}${m.delta}</td><td>${esc(m.reason)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Nog geen mutaties.</td></tr>'}</tbody></table></div>`;
  }
  UI.act('stock-adj', async (el) => {
    const it = S().items.find((i) => i.id === el.dataset.id), vid = el.dataset.v, sid = ctx.storeId(), cur = Core.getStock(S(), sid, it.id, vid);
    const f = await UI.formModal({ title: 'Voorraad aanpassen: ' + it.name, fields: [{ name: 'mode', label: 'Soort', type: 'select', options: [{ v: 'add', l: 'Bijboeken (+)' }, { v: 'remove', l: 'Afboeken (−)' }, { v: 'set', l: 'Nieuwe telling (instellen)' }] }, { name: 'qty', label: 'Aantal (nu ' + cur + ')', type: 'number', required: true }, { name: 'reason', label: 'Reden', type: 'text', full: true }], values: { mode: 'add', qty: 1, reason: '' } });
    if (!f) return;
    const delta = f.mode === 'add' ? f.qty : f.mode === 'remove' ? -f.qty : f.qty - cur;
    Store.tx(['stock', 'stockMoves'], (s) => Core.adjustStock(s, sid, it.id, vid, delta, f.reason || (f.mode === 'set' ? 'Telling' : 'Handmatig'), null, Date.now(), ctx.empId()));
    refresh();
  });
  UI.act('stock-transfer', async () => {
    const opts = []; for (const r of stockRows(ctx.storeId())) opts.push({ v: r.it.id + '|' + r.v.id, l: r.it.name + ' ' + r.v.name + ' (' + r.qty + ')' });
    const f = await UI.formModal({ title: 'Voorraad overboeken', fields: [{ name: 'to', label: 'Naar winkel', type: 'select', options: S().stores.filter((s) => s.id !== ctx.storeId()).map((s) => ({ v: s.id, l: s.name })) }, { name: 'item', label: 'Artikel', type: 'select', options: opts }, { name: 'qty', label: 'Aantal', type: 'number', required: true }], values: { qty: 1 } });
    if (!f || !f.item) return;
    const [iid, vid] = f.item.split('|');
    Store.tx(['stock', 'stockMoves'], (s) => Core.transferStock(s, ctx.storeId(), f.to, iid, vid, f.qty)); toast('Overgeboekt'); refresh();
  });
  UI.act('stock-labels', async () => {
    const f = await UI.formModal({ title: 'Etiketten printen', wide: true, fields: [{ name: 'rows', label: 'Welke artikelen en hoeveel etiketten?', type: 'rows', addLabel: 'Artikel', columns: [{ name: 'itemId', label: 'Artikel', type: 'select', flex: 4, options: S().items.map((i) => ({ v: i.id, l: i.name + (i.barcode || i.sku ? ' (' + (i.barcode || i.sku) + ')' : '') })) }, { name: 'qty', label: 'Aantal', type: 'number', flex: 1 }] }], values: { rows: [{ itemId: (S().items[0] || {}).id, qty: 4 }] }, submit: 'Printen' });
    if (!f) return;
    Print.labels(f.rows.map((r) => { const i = S().items.find((x) => x.id === r.itemId); return { name: i.name, price: i.price, code: i.barcode || i.sku, qty: r.qty }; }));
  });
  UI.act('stock-export', () => UI.download('voorraad.csv', UI.csv([['artikel', 'variant', 'voorraad', 'kostprijs', 'waarde'], ...stockRows(ctx.storeId()).map((r) => [r.it.name, r.v.name, r.qty, UI.csvMoney(r.it.cost), UI.csvMoney(r.qty * r.it.cost)])]), 'text/csv'));

  /* ================= Inkoop & leveranciers ================= */
  function purchase(el) {
    const list = S().purchaseOrders.filter((p) => p.storeId === ctx.storeId()).slice().reverse();
    el.innerHTML = `<div class="page-head"><h2>Inkooporders</h2><span class="grow"></span><button class="btn primary" data-act="po-new">+ Inkooporder</button></div>
      <div class="table-wrap"><table><thead><tr><th>Nr</th><th>Datum</th><th>Leverancier</th><th>Regels</th><th>Status</th></tr></thead><tbody>${list.map((p) => `<tr class="click" data-act="po-open" data-id="${p.id}"><td><b>${esc(p.no)}</b></td><td>${fmtDate(p.createdAt)}</td><td>${esc((S().suppliers.find((s) => s.id === p.supplierId) || {}).name || '–')}</td><td>${p.lines.length}</td><td><span class="badge ${p.status === 'received' ? 'green' : 'amber'}">${p.status === 'received' ? 'Ontvangen' : 'Open'}</span></td></tr>`).join('') || '<tr><td colspan="5" class="empty">Nog geen inkooporders.</td></tr>'}</tbody></table></div>`;
  }
  UI.act('po-new', async () => {
    const tracked = S().items.filter((i) => i.trackStock);
    if (!tracked.length) return toast('Zet eerst bij een artikel "Voorraad bijhouden" aan.', 'err');
    const f = await UI.formModal({ title: 'Nieuwe inkooporder', wide: true, fields: [
      { name: 'supplierId', label: 'Leverancier', type: 'select', options: [{ v: '', l: '– geen –' }, ...S().suppliers.map((s) => ({ v: s.id, l: s.name }))] }, { name: 'note', label: 'Notitie', type: 'text' },
      { name: 'lines', label: 'Regels', type: 'rows', addLabel: 'Regel', defaults: { itemId: tracked[0].id, qty: 12, cost: tracked[0].cost }, columns: [{ name: 'itemId', label: 'Artikel', type: 'select', flex: 4, options: tracked.map((i) => ({ v: i.id, l: i.name })) }, { name: 'qty', label: 'Aantal', type: 'number', flex: 1 }, { name: 'cost', label: 'Inkoopprijs', type: 'money', flex: 2 }] }],
      values: { lines: [{ itemId: tracked[0].id, qty: 12, cost: tracked[0].cost }] }, validate: (v) => (v.lines.length ? '' : 'Voeg minstens één regel toe.') });
    if (!f) return;
    Store.tx(['purchaseOrders'], (s) => Core.createPO(s, { supplierId: f.supplierId, storeId: ctx.storeId(), note: f.note, lines: f.lines.map((l) => ({ itemId: l.itemId, variantId: '', qty: l.qty, cost: l.cost })) }));
    refresh();
  });
  UI.act('po-open', (el) => {
    const p = S().purchaseOrders.find((x) => x.id === el.dataset.id);
    UI.modal({ title: p.no, body: `<p>${fmtDT(p.createdAt)} · ${esc((S().suppliers.find((s) => s.id === p.supplierId) || {}).name || 'geen leverancier')}</p><table><tbody>${p.lines.map((l) => `<tr><td>${esc(itemName(l.itemId))}</td><td class="num">${l.qty}×</td><td class="num">${money(l.cost)}</td></tr>`).join('')}</tbody></table><p><b>Totaal ${money(p.lines.reduce((a, l) => a + l.qty * l.cost, 0))}</b></p>${p.note ? `<p class="mute">${esc(p.note)}</p>` : ''}`,
      buttons: [{ label: 'Sluiten' }, ...(p.status === 'open' ? [{ label: 'Ontvangen → voorraad bijwerken', cls: 'primary', onClick: () => { Store.tx(['purchaseOrders', 'stock', 'stockMoves', 'items'], (s) => Core.receivePO(s, p.id)); toast('Voorraad bijgewerkt'); refresh(); } }] : [])] });
  });
  function suppliers(el) {
    el.innerHTML = `<div class="page-head"><h2>Leveranciers</h2><span class="grow"></span><button class="btn primary" data-act="sup-new">+ Leverancier</button></div>
      <div class="table-wrap"><table><tbody>${S().suppliers.map((s) => `<tr class="click" data-act="sup-edit" data-id="${s.id}"><td><b>${esc(s.name)}</b></td><td>${esc(s.phone || '')}</td><td>${esc(s.email || '')}</td></tr>`).join('') || '<tr><td class="empty">Nog geen leveranciers.</td></tr>'}</tbody></table></div>`;
  }
  async function editSup(s0) {
    const f = await UI.formModal({ title: s0 ? s0.name : 'Nieuwe leverancier', fields: [{ name: 'name', label: 'Naam', type: 'text', required: true, full: true }, { name: 'phone', label: 'Telefoon', type: 'text' }, { name: 'email', label: 'E-mail', type: 'text' }], values: s0 || {},
      extraButtons: s0 ? [{ label: 'Verwijderen', cls: 'danger', close: true, onClick: () => { Store.tx(['suppliers'], (s) => { s.suppliers = s.suppliers.filter((x) => x.id !== s0.id); }); refresh(); } }] : [] });
    if (!f) return;
    Store.tx(['suppliers'], (s) => { if (s0) Object.assign(s.suppliers.find((x) => x.id === s0.id), f); else s.suppliers.push(Object.assign({ id: Core.uid('sup_') }, f)); }); refresh();
  }
  UI.act('sup-new', () => editSup(null));
  UI.act('sup-edit', (el) => editSup(S().suppliers.find((x) => x.id === el.dataset.id)));

  /* ================= Klanten ================= */
  let custQ = '';
  function customers(el) {
    const q = custQ.toLowerCase();
    const list = S().customers.filter((c) => !q || [c.name, c.phone, c.email, c.city, c.postcode, c.customerCode].join(' ').toLowerCase().includes(q));
    el.innerHTML = `<div class="page-head"><h2>Klanten <span class="badge">${S().customers.length}</span></h2><span class="grow"></span><input id="custQ2" placeholder="Zoeken…" value="${esc(custQ)}" style="width:220px"><button class="btn" data-act="cust-export">Exporteren</button><button class="btn primary" data-act="cust-new">+ Klant</button></div>
      <div class="table-wrap"><table><thead><tr><th>Naam</th><th>Contact</th><th>Plaats</th><th class="num">Punten</th><th class="num">Bezoeken</th><th class="num">Besteed</th><th>Laatste bezoek</th></tr></thead><tbody>${list.map((c) => `<tr class="click" data-act="cust-open" data-id="${c.id}"><td><b>${esc(c.name)}</b></td><td>${esc(c.phone || '')} ${esc(c.email || '')}</td><td>${esc([c.postcode, c.city].filter(Boolean).join(' '))}</td><td class="num"><span class="badge green">${c.points || 0}</span></td><td class="num">${c.visits || 0}</td><td class="num">${money(c.spent || 0)}</td><td>${c.lastVisit ? fmtDate(c.lastVisit) : '–'}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Nog geen klanten.</td></tr>'}</tbody></table></div>`;
    $('#custQ2').addEventListener('input', (e) => { custQ = e.target.value; const p = e.target.selectionStart; customers(el); const n = $('#custQ2'); n.focus(); n.setSelectionRange(p, p); });
  }
  async function editCustomer(c0) {
    const base = Object.assign({ country: 'Nederland', points: 0 }, c0 || {});
    const f = await UI.formModal({ title: c0 ? c0.name : 'Nieuwe klant', wide: true,
      fields: [{ name: 'name', label: 'Naam', type: 'text', required: true, full: true },
        { name: 'email', label: 'E-mail', type: 'email' }, { name: 'phone', label: 'Telefoon', type: 'tel' },
        { name: 'address', label: 'Adres (straat en huisnummer)', type: 'text', full: true },
        { name: 'postcode', label: 'Postcode', type: 'text', placeholder: '1234 AB' }, { name: 'city', label: 'Stad', type: 'text' },
        { name: 'province', label: 'Provincie', type: 'text' }, { name: 'country', label: 'Land', type: 'select', options: Core.COUNTRIES.map((x) => ({ v: x, l: x })) },
        { name: 'customerCode', label: 'Klantencode', type: 'text' }, { name: 'points', label: 'Spaarpunten', type: 'number' },
        { name: 'note', label: 'Notitie (voorkeuren)', type: 'textarea' }], values: base,
      validate: (v) => {
        if (v.postcode && !Core.normPostcode(v.postcode, v.country)) return 'Ongeldige postcode. Gebruik 4 cijfers en 2 letters, bijvoorbeeld 1234 AB.';
        if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return 'Ongeldig e-mailadres.';
        if (v.customerCode && S().customers.some((x) => x.customerCode === v.customerCode && (!c0 || x.id !== c0.id))) return 'Deze klantencode bestaat al.';
        return '';
      },
      extraButtons: c0 ? [{ label: 'Verwijderen', cls: 'danger', close: true, onClick: async () => { if (!(await UI.confirm('Klant verwijderen?', { danger: true }))) return false; Store.tx(['customers'], (s) => { s.customers = s.customers.filter((x) => x.id !== c0.id); }); refresh(); } }] : [] });
    if (!f) return null;
    f.points = Math.round(f.points || 0); f.postcode = Core.normPostcode(f.postcode, f.country);
    return Store.tx(['customers'], (s) => { if (c0) return Object.assign(s.customers.find((x) => x.id === c0.id), f); const n = Object.assign({ id: Core.uid('cu_'), createdAt: Date.now(), visits: 0, spent: 0 }, f); s.customers.push(n); return n; });
  }
  UI.act('cust-new', async () => { await editCustomer(null); refresh(); });
  UI.act('cust-open', (el) => {
    const c = S().customers.find((x) => x.id === el.dataset.id);
    const os = S().orders.filter((o) => o.customerId === c.id && o.type === 'sale').sort((a, b) => b.createdAt - a.createdAt).slice(0, 15);
    UI.modal({ title: c.name, wide: true, body: `<div class="row wrap gap mb"><div><small>Punten</small><div style="font-size:28px;font-weight:900">${c.points || 0}</div></div><div><small>Waarde</small><br><b>${money((c.points || 0) * cfg().loyalty.pointValue)}</b></div><div><small>Contact</small><br>${esc(c.phone || '')} ${esc(c.email || '')}</div>${Core.addressLines(c).length ? `<div><small>Adres</small><br>${Core.addressLines(c).map(esc).join('<br>')}</div>` : ''}${c.customerCode ? `<div><small>Klantencode</small><br>${esc(c.customerCode)}</div>` : ''}</div>${c.note ? `<p class="notice">${esc(c.note)}</p>` : ''}
      <h3>Aankopen</h3><table><tbody>${os.map((o) => `<tr><td>${fmtDT(o.createdAt)}</td><td>${esc(o.receiptNo)}</td><td>${o.lines.map((l) => l.qty + '× ' + esc(l.name)).join(', ')}</td><td class="num">${money(o.total)}</td></tr>`).join('') || '<tr><td class="empty">Nog geen aankopen.</td></tr>'}</tbody></table>`,
      buttons: [{ label: 'Bewerken', onClick: async () => { await editCustomer(c); refresh(); } }, { label: 'Sluiten', cls: 'primary' }] });
  });
  UI.act('cust-export', () => UI.download('klanten.csv', UI.csv([['naam', 'telefoon', 'email', 'adres', 'postcode', 'stad', 'provincie', 'land', 'klantencode', 'punten', 'bezoeken', 'besteed'], ...S().customers.map((c) => [c.name, c.phone, c.email, c.address, c.postcode, c.city, c.province, c.country, c.customerCode, c.points || 0, c.visits || 0, UI.csvMoney(c.spent)])]), 'text/csv'));

  /* ================= Medewerkers ================= */
  const ROLES = [{ v: 'owner', l: 'Eigenaar (alles)' }, { v: 'manager', l: 'Manager (alles behalve instellingen/medewerkers)' }, { v: 'cashier', l: 'Kassier (kassa, bestellingen, keuken)' }, { v: 'kitchen', l: 'Keuken (alleen keukenscherm)' }];
  function employees(el) {
    const now = new Date(); const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)).getTime();
    const month = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    el.innerHTML = `<div class="page-head"><h2>Medewerkers</h2><span class="grow"></span><button class="btn primary" data-act="emp-new">+ Medewerker</button></div>
      <div class="table-wrap mb"><table><thead><tr><th>Naam</th><th>Rol</th><th>Status</th><th class="num">Uren deze week</th><th class="num">Uren deze maand</th><th class="num">Omzet deze maand</th></tr></thead><tbody>${S().employees.map((e) => { const on = S().timeclock.some((t) => t.employeeId === e.id && !t.out); const rep = Core.report(S(), { from: month, employeeId: e.id }); return `<tr class="click" data-act="emp-edit" data-id="${e.id}"><td><b>${esc(e.name)}</b></td><td>${esc((ROLES.find((r) => r.v === e.role) || {}).l || e.role)}</td><td>${on ? '<span class="badge green">Ingeklokt</span>' : '<span class="badge">Uit</span>'}</td><td class="num">${Core.hoursWorked(S(), e.id, monday, Date.now()).toFixed(1)}</td><td class="num">${Core.hoursWorked(S(), e.id, month, Date.now()).toFixed(1)}</td><td class="num">${money(rep.net)}</td></tr>`; }).join('')}</tbody></table></div>
      <h3>Tijdkaarten (laatste 30)</h3><div class="table-wrap"><table><thead><tr><th>Medewerker</th><th>In</th><th>Uit</th><th class="num">Uren</th><th></th></tr></thead><tbody>${S().timeclock.slice(-30).reverse().map((t) => `<tr><td>${esc(empName(t.employeeId))}</td><td>${fmtDT(t.in)}</td><td>${t.out ? fmtDT(t.out) : '<span class="badge green">loopt</span>'}</td><td class="num">${(((t.out || Date.now()) - t.in) / 3600000).toFixed(2)}</td><td class="right"><button class="icon-btn" data-act="tc-del" data-id="${t.id}" title="Verwijderen">${I('close')}</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">Nog geen geklokte uren. Medewerkers klokken in via de knop bovenin.</td></tr>'}</tbody></table></div>`;
  }
  async function editEmp(e0) {
    const f = await UI.formModal({ title: e0 ? e0.name : 'Nieuwe medewerker', fields: [{ name: 'name', label: 'Naam', type: 'text', required: true }, { name: 'role', label: 'Rol', type: 'select', options: ROLES }, { name: 'pin', label: 'Pincode (cijfers)', type: 'text', required: true, hint: 'Gebruikt bij inloggen als dit aanstaat in Instellingen.' }], values: e0 || { role: 'cashier', pin: String(Math.floor(1000 + Math.random() * 9000)) },
      validate: (v) => (/^\d{3,8}$/.test(v.pin) ? '' : 'Pincode: 3 tot 8 cijfers.'),
      extraButtons: e0 ? [{ label: 'Verwijderen', cls: 'danger', close: true, onClick: async () => {
        if (S().employees.filter((x) => x.role === 'owner').length === 1 && e0.role === 'owner') { toast('Er moet minstens één eigenaar blijven.', 'err'); return false; }
        if (!(await UI.confirm('Medewerker verwijderen?', { danger: true }))) return false; Store.tx(['employees'], (s) => { s.employees = s.employees.filter((x) => x.id !== e0.id); }); refresh(); } }] : [] });
    if (!f) return;
    if (e0 && e0.role === 'owner' && f.role !== 'owner' && S().employees.filter((x) => x.role === 'owner').length === 1) { toast('Er moet minstens één eigenaar blijven.', 'err'); return; }
    Store.tx(['employees'], (s) => { if (e0) Object.assign(s.employees.find((x) => x.id === e0.id), f); else s.employees.push(Object.assign({ id: Core.uid('emp_') }, f)); }); refresh();
  }
  UI.act('emp-new', () => editEmp(null));
  UI.act('emp-edit', (el) => editEmp(S().employees.find((x) => x.id === el.dataset.id)));
  UI.act('tc-del', async (el) => { if (await UI.confirm('Deze tijdregistratie verwijderen?')) { Store.tx(['timeclock'], (s) => { s.timeclock = s.timeclock.filter((t) => t.id !== el.dataset.id); }); refresh(); } });

  /* ================= Rapporten ================= */
  let rf = { preset: 'today', from: UI.inputDate(Date.now()), to: UI.inputDate(Date.now()), store: 'cur', emp: '' };
  function range() {
    const n = new Date(), d0 = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime(), DAY = 86400000;
    switch (rf.preset) {
      case 'today': return [d0, Date.now()]; case 'yesterday': return [d0 - DAY, d0 - 1];
      case 'week': return [d0 - ((n.getDay() + 6) % 7) * DAY, Date.now()]; case 'month': return [new Date(n.getFullYear(), n.getMonth(), 1).getTime(), Date.now()];
      case 'l31': return [d0 - 30 * DAY, Date.now()]; case 'year': return [new Date(n.getFullYear(), 0, 1).getTime(), Date.now()]; case 'all': return [0, Date.now()];
      default: return [UI.fromInputDate(rf.from), UI.fromInputDate(rf.to, true)];
    }
  }
  function barChart(data, fmt) {
    if (!data.length) return '<div class="empty">Geen gegevens in deze periode.</div>';
    const max = Math.max(1, ...data.map((d) => d.v)), W = Math.max(data.length * 38 + 20, 320), H = 170, bw = 26;
    const every = Math.ceil(data.length / 24);
    return `<svg class="chart" viewBox="0 0 ${W} ${H + 24}" role="img">${data.map((d, i) => { const h = Math.round((d.v / max) * (H - 24)); const x = 14 + i * 38; return `<g><title>${esc(d.l)}: ${fmt(d.v)}</title><rect x="${x}" y="${H - h}" width="${bw}" height="${Math.max(h, d.v ? 2 : 0)}" rx="4" fill="var(--brand)"/>${i % every === 0 ? `<text class="bar-lbl" x="${x + bw / 2}" y="${H + 14}" text-anchor="middle">${esc(d.l)}</text>` : ''}</g>`; }).join('')}</svg>`;
  }
  const hbars = (rows, fmt) => { const mx = Math.max(1, ...rows.map((r) => Math.abs(r.v))); return rows.map((r) => `<div class="hbar"><span class="t" title="${esc(r.l)}">${esc(r.l)}</span><span class="b"><i style="width:${Math.max(2, Math.abs(r.v) / mx * 100)}%"></i></span><span class="v">${fmt(r.v)}</span></div>`).join('') || '<div class="empty">–</div>'; };
  function reports(el) {
    const [from, to] = range(), sid = rf.store === 'cur' ? ctx.storeId() : rf.store === 'all' ? '' : rf.store;
    const r = Core.report(S(), { from, to, storeId: sid, employeeId: rf.emp });
    const days = Object.keys(r.days).sort().map((k) => ({ l: k.slice(8) + '-' + k.slice(5, 7), v: r.days[k].total }));
    const hours = r.hours.map((h, i) => ({ l: i + 'u', v: h.total })).filter((_, i) => i >= 6 && i <= 23);
    const items = Object.values(r.items).sort((a, b) => b.total - a.total);
    const P = (v, l) => `<option value="${v}" ${rf.preset === v ? 'selected' : ''}>${l}</option>`;
    el.innerHTML = `<div class="page-head"><h2>Rapporten</h2><span class="grow"></span>
        <select data-change="rf-preset" style="width:auto">${P('today', 'Vandaag')}${P('yesterday', 'Gisteren')}${P('week', 'Deze week')}${P('month', 'Deze maand')}${P('l31', 'Laatste 31 dagen')}${P('year', 'Dit jaar')}${P('all', 'Alles')}${P('custom', 'Aangepast…')}</select>
        ${rf.preset === 'custom' ? `<input type="date" data-change="rf-from" value="${rf.from}" style="width:auto"><input type="date" data-change="rf-to" value="${rf.to}" style="width:auto">` : ''}
        <select data-change="rf-store" style="width:auto"><option value="cur" ${rf.store === 'cur' ? 'selected' : ''}>Huidige winkel</option><option value="all" ${rf.store === 'all' ? 'selected' : ''}>Alle winkels</option></select>
        <select data-change="rf-emp" style="width:auto"><option value="">Alle medewerkers</option>${S().employees.map((e) => `<option value="${e.id}" ${rf.emp === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></div>
      <div class="kpis"><div class="kpi"><span>Netto omzet</span><b>${money(r.net)}</b></div><div class="kpi"><span>Brutoverkoop</span><b>${money(r.gross)}</b></div><div class="kpi"><span>Kortingen</span><b>${money(r.discounts)}</b></div><div class="kpi"><span>Retouren</span><b>${money(r.refunds)}</b></div><div class="kpi"><span>Brutowinst</span><b>${money(r.profit)}</b></div><div class="kpi"><span>Aantal bonnen</span><b>${r.count}</b></div><div class="kpi"><span>Gemiddelde bon</span><b>${money(r.avg)}</b></div><div class="kpi"><span>BTW</span><b>${money(r.tax)}</b></div></div>
      <div class="row wrap mb"><button class="btn" data-act="rep-csv-orders">Bonnen exporteren (CSV)</button><button class="btn" data-act="rep-csv-items">Artikelen exporteren (CSV)</button><button class="btn" data-act="rep-print">${I('print')} Dagrapport printen</button></div>
      <div class="grid2"><div class="card"><h3>Omzet per dag</h3>${barChart(days, money)}</div><div class="card"><h3>Omzet per uur</h3>${barChart(hours, money)}</div>
        <div class="card"><h3>Top artikelen (omzet)</h3>${hbars(items.slice(0, 10).map((i) => ({ l: i.qty + '× ' + i.name, v: i.total })), money)}</div>
        <div class="card"><h3>Per categorie</h3>${hbars(Object.values(r.categories).map((c) => ({ l: catName(c.id), v: c.total })).sort((a, b) => b.v - a.v), money)}</div>
        <div class="card"><h3>Betaalmethoden</h3>${hbars(Object.values(r.payments).map((p) => ({ l: p.name + ' (' + p.count + ')', v: p.total })), money)}</div>
        <div class="card"><h3>Per medewerker</h3>${hbars(Object.values(r.employees).map((e) => ({ l: empName(e.id) + ' (' + e.count + ')', v: e.total })), money)}</div>
        <div class="card"><h3>BTW-overzicht</h3><table><tbody>${Object.values(r.taxes).map((t) => `<tr><td>${t.rate}%</td><td class="num">${money(t.base)}</td><td class="num">${money(t.tax)}</td></tr>`).join('') || '<tr><td class="empty">–</td></tr>'}</tbody></table></div>
        <div class="card"><h3>Artikelen met winst</h3><table><thead><tr><th>Artikel</th><th class="num">Aantal</th><th class="num">Winst</th></tr></thead><tbody>${items.slice(0, 12).map((i) => `<tr><td>${esc(i.name)}</td><td class="num">${i.qty}</td><td class="num">${money(i.total - i.cost)}</td></tr>`).join('')}</tbody></table></div></div>`;
  }
  const rerender = () => reports($('#boBody'));
  UI.onChange('rf-preset', (e) => { rf.preset = e.value; rerender(); });
  UI.onChange('rf-from', (e) => { rf.from = e.value; rerender(); }); UI.onChange('rf-to', (e) => { rf.to = e.value; rerender(); });
  UI.onChange('rf-store', (e) => { rf.store = e.value; rerender(); }); UI.onChange('rf-emp', (e) => { rf.emp = e.value; rerender(); });
  function repOrders() { const [from, to] = range(); return S().orders.filter((o) => o.createdAt >= from && o.createdAt <= to && !o.viaCancel && o.status !== 'cancelled' && (rf.store === 'all' || o.storeId === ctx.storeId()) && (!rf.emp || o.employeeId === rf.emp)); }
  UI.act('rep-csv-orders', () => UI.download('bonnen.csv', UI.csv([['bon', 'nummer', 'datum', 'type', 'medewerker', 'klant', 'totaal', 'btw', 'betaling'], ...repOrders().map((o) => [o.receiptNo, o.number, fmtDT(o.createdAt), o.type, empName(o.employeeId), o.customerName, UI.csvMoney(o.total), UI.csvMoney(o.tax), o.payments.map((p) => p.name).join('+')])]), 'text/csv'));
  UI.act('rep-csv-items', () => { const r = Core.report(S(), { from: range()[0], to: range()[1], storeId: rf.store === 'all' ? '' : ctx.storeId(), employeeId: rf.emp }); UI.download('artikelverkoop.csv', UI.csv([['artikel', 'aantal', 'omzet', 'kostprijs', 'winst'], ...Object.values(r.items).map((i) => [i.name, i.qty, UI.csvMoney(i.total), UI.csvMoney(i.cost), UI.csvMoney(i.total - i.cost)])]), 'text/csv'); });
  UI.act('rep-print', () => { const [from, to] = range(); const r = Core.report(S(), { from, to, storeId: rf.store === 'all' ? '' : ctx.storeId(), employeeId: rf.emp }); Print.reportSlip('Omzetrapport ' + fmtDate(from) + ' – ' + fmtDate(to), [['Netto omzet', money(r.net)], ['Bruto', money(r.gross)], ['Kortingen', money(r.discounts)], ['Retouren', money(r.refunds)], ['Bonnen', String(r.count)], ['Gem. bon', money(r.avg)], ['BTW', money(r.tax)], ['Betalingen'], ...Object.values(r.payments).map((p) => [p.name, money(p.total)])]); });

  /* ================= Instellingen ================= */
  function settings(el) {
    const card = (ic, t, d, a) => `<div class="card"><h3>${I(ic)}${t}</h3><p class="mute">${d}</p><button class="btn" data-act="${a}">Bewerken</button></div>`;
    el.innerHTML = `<div class="page-head"><h2>Instellingen</h2></div>
      <div class="grid2">${card('storefront', 'Winkelgegevens', 'Naam, slogan, eigenaar, telefoon, e-mail, adres en BTW-nummer – staat op de bon.', 'set-store')}
      ${card('tune', 'Functies', 'Zet functies aan of uit: diensten, open bonnen, keukenbon, klantenscherm, eetgelegenheden, voorraadmeldingen.', 'set-features')}
      ${card('sync', 'Synchronisatie', 'Status van de verbinding tussen kassa, keuken en schermen op meerdere apparaten.', 'set-sync')}
      ${card('image', 'Logo &amp; watermerk', 'Logo voor in de app en op de bon, en het watermerk dat achter alle bonnen staat.', 'set-brand')}
      ${card('schedule', 'Openingstijden', 'Per dag open/gesloten en tijden – staan op de bon en het afroepscherm.', 'set-hours')}
      ${card('receipt_long', 'Bon &amp; printen', 'Wat er op de bon staat, koptekst, voettekst, papierbreedte en automatisch printen.', 'set-receipt')}
      ${card('takeout_dining', 'Eetgelegenheden', 'Ter plekke nuttigen, Afhalen/Meenemen, Bezorgen – kiesbaar bij elke bestelling en zichtbaar op de bon.', 'set-dining')}
      ${card('percent', 'BTW-tarieven', 'Tarieven en of prijzen inclusief BTW zijn.', 'set-tax')}${card('payments', 'Betaalmethoden', 'Contant, pin, overig of eigen methoden.', 'set-pay')}
      ${card('campaign', 'Afroepnummers &amp; geluid', 'Nummerbereik, gesproken afroep en geluid.', 'set-call')}${card('loyalty', 'Spaarprogramma', 'Punten per euro en inwisselwaarde.', 'set-loyalty')}
      ${card('lock', 'Beveiliging &amp; uiterlijk', 'Pincode bij inloggen en donker thema.', 'set-security')}${card('store', 'Winkels (multi-store)', 'Meerdere vestigingen met eigen voorraad en rapportage.', 'set-stores')}
      <div class="card"><h3>${I('backup')}Gegevens &amp; back-up</h3><p class="mute">Opslag: ${(Store.usageBytes() / 1024).toFixed(0)} KB${Store.serverMode ? ' · server actief (data/state.json)' : ' · alleen in deze browser – maak regelmatig een back-up!'}</p><div class="row wrap"><button class="btn" data-act="set-backup">${I('download')}Back-up downloaden</button><button class="btn" data-act="set-restore">${I('upload')}Terugzetten</button><button class="btn danger" data-act="set-reset">${I('delete_forever')}Alles wissen</button></div></div></div>`;
  }
  const saveSettings = (fn) => { Store.tx(['settings'], (s) => fn(s.settings)); toast('Opgeslagen'); ctx.rerender(); };
  UI.act('set-store', async () => {
    const f = await UI.formModal({ title: 'Winkelgegevens', wide: true,
      fields: [{ name: 'storeName', label: 'Winkelnaam', type: 'text', required: true, full: true }, { name: 'tagline', label: 'Slogan (onder de naam op de bon)', type: 'text', full: true },
        { name: 'ownerName', label: 'Naam eigenaar', type: 'text' }, { name: 'phone', label: 'Telefoon / contactnummer', type: 'tel' },
        { name: 'email', label: 'E-mail', type: 'email' }, { name: 'vatNumber', label: 'BTW-nummer', type: 'text' },
        { name: 'address', label: 'Adres (straat en huisnummer)', type: 'text', full: true },
        { name: 'postcode', label: 'Postcode', type: 'text', placeholder: '1234 AB' }, { name: 'city', label: 'Stad', type: 'text' },
        { name: 'province', label: 'Provincie', type: 'text' }, { name: 'country', label: 'Land', type: 'select', options: Core.COUNTRIES.map((x) => ({ v: x, l: x })) }],
      values: cfg(),
      validate: (v) => {
        if (v.postcode && !Core.normPostcode(v.postcode, v.country)) return 'Ongeldige postcode. Gebruik 4 cijfers en 2 letters, bijvoorbeeld 1234 AB.';
        if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return 'Ongeldig e-mailadres.';
        return '';
      } });
    if (f) { f.postcode = Core.normPostcode(f.postcode, f.country); saveSettings((c) => Object.assign(c, f)); }
  });
  UI.act('set-receipt', async () => {
    const f = await UI.formModal({ title: 'Bon & printen', wide: true, fields: [
      { type: 'static', html: '<b>Wat staat er op de bon?</b>' },
      { name: 'showBillLogo', label: 'Logo bovenaan de bon', type: 'checkbox' }, { name: 'showWatermark', label: 'Watermerk achter de bon', type: 'checkbox' },
      { name: 'showOwner', label: 'Naam eigenaar', type: 'checkbox' }, { name: 'showContact', label: 'Telefoonnummer en e-mail', type: 'checkbox' },
      { name: 'showHours', label: 'Openingstijden', type: 'checkbox' },
      { name: 'receiptHeader', label: 'Extra koptekst', type: 'textarea' }, { name: 'receiptFooter', label: 'Voettekst', type: 'textarea' },
      { name: 'receiptWidth', label: 'Papierbreedte', type: 'select', options: [{ v: 80, l: '80 mm' }, { v: 58, l: '58 mm' }] },
      { name: 'autoPrint', label: 'Direct printen na betaling', type: 'checkbox' }, { name: 'printCustomer', label: 'Klantbon printen', type: 'checkbox' }, { name: 'printKitchen', label: 'Verkoper-/keukenbon printen', type: 'checkbox' },
      { type: 'static', html: '<small>Tip: start Chrome/Edge met <code>--kiosk-printing</code> om zonder printerdialoog direct naar de bonprinter te printen (zie README).</small>' }],
      values: cfg(), submit: 'Opslaan', extraButtons: [{ label: 'Voorbeeld bon', onClick: (v) => { Print.preview(v); return false; } }] });
    if (f) saveSettings((c) => Object.assign(c, f, { receiptWidth: +f.receiptWidth }));
  });
  /* --- logo & watermerk --- */
  UI.act('set-brand', () => {
    const d = Core.defaultSettings();
    const st = { logo: cfg().logo, billLogo: cfg().billLogo, watermark: cfg().watermark, wmo: cfg().watermarkOpacity, wms: cfg().watermarkSize, bls: cfg().billLogoSize, mono: true };
    const body = document.createElement('div');
    const picker = (key, label, hint, defVal) => `<div class="fld full"><span>${label}</span><div class="row" style="align-items:flex-start;gap:14px"><img class="preview-logo" src="${esc(st[key] || '')}" alt="" style="${st[key] ? '' : 'opacity:.25'}">
        <div class="grow"><input type="file" accept="image/*" data-up="${key}"><small>${hint}</small>
        <div class="row mt wrap"><button type="button" class="btn small" data-rst="${key}">Standaard herstellen</button><button type="button" class="btn small" data-clr="${key}">Verwijderen</button></div></div></div></div>`;
    const paint = () => {
      body.innerHTML = `<div class="form-grid">
        ${picker('logo', 'Logo (app, schermen en bon)', 'PNG, JPG of SVG. Wordt automatisch verkleind.')}
        ${picker('billLogo', 'Ander logo alleen voor op de bon (optioneel)', 'Leeg = hetzelfde logo als hierboven. Tip: een zwart-wit logo print het mooist op een bonprinter.')}
        <label class="fld"><span>Grootte logo op de bon: <b id="blsv">${st.bls}</b> mm</span><input type="range" min="15" max="50" value="${st.bls}" data-rng="bls"></label><span></span>
        ${picker('watermark', 'Watermerk (achter alle bonnen)', 'Kies een afbeelding; wit wordt transparant en de rest zwart-wit (aanbevolen).')}
        <label class="fld chk full"><input type="checkbox" id="monoBox" ${st.mono ? 'checked' : ''}><span>Bij uploaden watermerk: wit transparant maken en zwart-wit</span></label>
        <label class="fld"><span>Zichtbaarheid watermerk: <b id="wmov">${st.wmo}</b>%</span><input type="range" min="3" max="40" value="${st.wmo}" data-rng="wmo"></label>
        <label class="fld"><span>Grootte watermerk: <b id="wmsv">${st.wms}</b>% van de breedte</span><input type="range" min="30" max="100" value="${st.wms}" data-rng="wms"></label></div>`;
    };
    paint();
    body.addEventListener('input', (e) => { const r = e.target.closest('[data-rng]'); if (r) { st[r.dataset.rng] = +r.value; const lab = { bls: 'blsv', wmo: 'wmov', wms: 'wmsv' }[r.dataset.rng]; body.querySelector('#' + lab).textContent = r.value; } });
    body.addEventListener('change', async (e) => {
      if (e.target.id === 'monoBox') { st.mono = e.target.checked; return; }
      const up = e.target.closest('[data-up]'); if (!up || !up.files[0]) return;
      try { st[up.dataset.up] = await UI.imageFromFile(up.files[0], { max: up.dataset.up === 'watermark' ? 700 : 600, mono: up.dataset.up === 'watermark' && st.mono }); paint(); }
      catch (x) { toast(x.message, 'err'); }
    });
    body.addEventListener('click', (e) => {
      const r = e.target.closest('[data-rst]'), c = e.target.closest('[data-clr]');
      if (r) { st[r.dataset.rst] = r.dataset.rst === 'billLogo' ? '' : d[r.dataset.rst]; paint(); }
      if (c) { st[c.dataset.clr] = ''; paint(); }
    });
    UI.modal({ title: 'Logo & watermerk', wide: true, body, buttons: [{ label: 'Annuleren' }, { label: 'Voorbeeld bon', onClick: () => { Print.preview({ logo: st.logo, billLogo: st.billLogo, watermark: st.watermark, watermarkOpacity: st.wmo, watermarkSize: st.wms, billLogoSize: st.bls }); return false; } },
      { label: 'Opslaan', cls: 'primary', onClick: () => { saveSettings((c) => Object.assign(c, { logo: st.logo, billLogo: st.billLogo, watermark: st.watermark, watermarkOpacity: st.wmo, watermarkSize: st.wms, billLogoSize: st.bls })); App.renderShell(); } }] });
  });
  /* --- openingstijden --- */
  UI.act('set-hours', () => {
    const hrs = Core.clone(cfg().openingHours || Core.defaultSettings().openingHours);
    const body = document.createElement('div');
    const paint = () => {
      body.innerHTML = `<table class="hours-table"><thead><tr><th>Dag</th><th>Open</th><th>Van</th><th>Tot</th></tr></thead><tbody>${hrs.map((h, i) => `<tr><td><b>${esc(h.day)}</b></td>
        <td><label class="row"><input type="checkbox" data-o="${i}" ${h.open ? 'checked' : ''}> <span class="hl">${h.open ? 'Open' : 'Gesloten'}</span></label></td>
        <td><input type="time" data-f="${i}" value="${esc(h.from || '')}" ${h.open ? '' : 'disabled'}></td><td><input type="time" data-t="${i}" value="${esc(h.to || '')}" ${h.open ? '' : 'disabled'}></td></tr>`).join('')}</tbody></table>
        <div class="row mt"><button type="button" class="btn small" data-copy>Maandag naar alle dagen kopiëren</button></div>`;
    };
    paint();
    body.addEventListener('change', (e) => {
      const o = e.target.dataset.o, f = e.target.dataset.f, t = e.target.dataset.t;
      if (o !== undefined) { hrs[o].open = e.target.checked; if (e.target.checked && !hrs[o].from) { hrs[o].from = '09:00'; hrs[o].to = '17:00'; } paint(); }
      if (f !== undefined) hrs[f].from = e.target.value;
      if (t !== undefined) hrs[t].to = e.target.value;
    });
    body.addEventListener('click', (e) => { if (e.target.closest('[data-copy]')) { hrs.forEach((h, i) => { if (i) Object.assign(h, { open: hrs[0].open, from: hrs[0].from, to: hrs[0].to }); }); paint(); } });
    UI.modal({ title: 'Openingstijden', body, buttons: [{ label: 'Annuleren' }, { label: 'Opslaan', cls: 'primary', onClick: () => {
      const bad = hrs.find((h) => h.open && (!h.from || !h.to || h.from >= h.to));
      if (bad) { toast('Controleer de tijden van ' + bad.day + '.', 'err'); return false; }
      saveSettings((c) => { c.openingHours = hrs.map((h) => ({ day: h.day, open: !!h.open, from: h.open ? h.from : '', to: h.open ? h.to : '' })); });
    } }] });
  });
  /* --- functies --- */
  UI.act('set-features', async () => {
    const ft = cfg().features;
    const f = await UI.formModal({ title: 'Functies', wide: true, fields: [
      { type: 'static', html: 'Kies de functies die je wilt gebruiken. Je kunt dit altijd weer wijzigen.' },
      { name: 'shifts', label: 'Diensten', hint: 'Houd bij hoeveel geld er in en uit de kassa gaat (kasdienst openen/sluiten).', type: 'checkbox', full: true },
      { name: 'openOrders', label: 'Open bonnen', hint: 'Bonnen opslaan en later bewerken of afrekenen.', type: 'checkbox', full: true },
      { name: 'printKitchen', label: 'Keukenprinter (verkopersbon)', hint: 'Een aparte bon met groot nummer voor de keuken/verkoper.', type: 'checkbox', full: true },
      { name: 'customerScreen', label: 'Klantenscherm', hint: 'Toon bestelinformatie aan klanten op het moment van aankoop.', type: 'checkbox', full: true },
      { name: 'dining', label: 'Eetgelegenheden', hint: 'Markeer bestellingen als ter plekke, meenemen of bezorgen.', type: 'checkbox', full: true },
      { name: 'lowStockAlert', label: 'Lage voorraad melding', hint: 'Toont een melding in de app als artikelen bijna of helemaal op zijn.', type: 'checkbox', full: true },
      { name: 'negativeStockWarn', label: 'Negatieve voorraad waarschuwing', hint: 'Waarschuw de kassier als er meer wordt verkocht dan er op voorraad is.', type: 'checkbox', full: true }],
      values: Object.assign({}, ft, { printKitchen: cfg().printKitchen }) });
    if (f) saveSettings((c) => { const { printKitchen, ...rest } = f; c.printKitchen = printKitchen; c.features = Object.assign({}, c.features, rest); });
    if (f) App.renderRoute();
  });
  /* --- eetgelegenheden --- */
  UI.act('set-dining', async () => {
    const d = cfg().dining, v = { default: d.default };
    const fields = [{ type: 'static', html: 'Zet per optie aan/uit en pas de naam aan. Bij <b>Bezorgen</b> moet een klant met adres aan de bestelling gekoppeld zijn.' }];
    d.options.forEach((o) => { v['on_' + o.id] = o.enabled; v['nm_' + o.id] = o.name; fields.push({ name: 'on_' + o.id, label: 'Gebruiken: ' + o.name, type: 'checkbox', full: true }, { name: 'nm_' + o.id, label: 'Naam op bon en in de kassa', type: 'text', required: true, full: true }); });
    fields.push({ name: 'default', label: 'Standaardkeuze', type: 'select', options: d.options.map((o) => ({ v: o.id, l: o.name })) });
    const f = await UI.formModal({ title: 'Eetgelegenheden', fields, values: v });
    if (!f) return;
    saveSettings((c) => { c.dining.options.forEach((o) => { o.enabled = !!f['on_' + o.id]; o.name = f['nm_' + o.id]; }); c.dining.default = f.default; if (!c.dining.options.find((o) => o.id === c.dining.default && o.enabled)) { const first = c.dining.options.find((o) => o.enabled); c.dining.default = first ? first.id : ''; } });
  });
  /* --- synchronisatie --- */
  async function syncDialog() {
    const body = document.createElement('div');
    const stat = document.createElement('div');
    const ago = (t) => (t ? UI.ago(t) : 'nog niet');
    /* Server-adres: in de app (en bij openen vanuit een bestand) is er geen "eigen" server, dus stel je die hier in. */
    if (Platform.needsServerUrl) {
      const form = document.createElement('div');
      form.className = 'card mb';
      form.innerHTML = `<h3>${I('lan')} Adres van de kassa-server</h3>
        <p class="mute">Vul het adres in dat de server toont (bijvoorbeeld <code>http://192.168.1.10:8080</code>). Leeg laten = alleen op dit apparaat werken.</p>
        <div class="row" style="flex-wrap:wrap;gap:8px"><input id="srvUrl" class="grow" style="flex:1 1 100%;min-width:0" type="text" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="http://192.168.1.10:8080" value="${esc(Platform.getServerUrl())}">
        <button class="btn primary" id="srvSave">${I('link')}Verbinden</button><button class="btn" id="srvClear">${I('link_off')}Loskoppelen</button></div>`;
      body.appendChild(form);
      form.querySelector('#srvSave').addEventListener('click', async () => {
        const v = form.querySelector('#srvUrl').value;
        try { Platform.normalizeUrl(v); } catch (e) { toast(e.message === 'Invalid URL' ? 'Dit is geen geldig adres' : e.message, 'err'); return; }
        if (!v.trim()) { toast('Vul een adres in, of kies Loskoppelen', 'err'); return; }
        const ok = await Store.setServer(v);
        form.querySelector('#srvUrl').value = Platform.getServerUrl();
        toast(ok ? 'Verbonden met de server' : 'Server niet gevonden – de app blijft het elke 15 seconden proberen', ok ? 'ok' : 'err');
        await paint(); if (ok && window.App && App.renderShell) { App.renderShell(); }
      });
      form.querySelector('#srvClear').addEventListener('click', async () => { await Store.setServer(''); form.querySelector('#srvUrl').value = ''; toast('Losgekoppeld – alleen lokaal'); await paint(); });
    }
    body.appendChild(stat);
    const paint = async () => {
      const info = Store.serverMode ? await Store.serverInfo() : null, pending = Store.dirty.size;
      const origin = location.origin;
      stat.innerHTML = !Store.serverMode
        ? `<div class="notice"><b>${I('cloud_off')} Alleen dit apparaat.</b> De gegevens staan nu alleen op dit apparaat. Er is geen server gevonden, dus kassa, keuken en schermen op andere apparaten zien elkaar nog niet.</div>
          <h3>Zo koppel je meerdere apparaten (gratis, zelfde wifi)</h3>
          <ol><li>Installeer <b>Node.js</b> (gratis, nodejs.org) op de kassa-computer. Eenmalig.</li><li>Dubbelklik op <b>start.bat</b> in de app-map (of typ <code>node server.js</code>). Laat dit venster open staan.</li>
          ${Platform.isTauri ? `<li>Zoek in dat venster het <b>adres voor andere apparaten</b> (bijvoorbeeld <code>http://192.168.1.10:8080</code>) en vul het hierboven in. Bovenin staat dan <b>Online</b>.</li><li>Doe hetzelfde in de app op de andere computers, tablets en telefoons. Alles synchroniseert vanzelf.</li>` : `<li>Open op die computer <code>http://localhost:8080</code>. Bovenin staat dan <b>Online</b>.</li><li>Open op de tablet, telefoon of het keukenscherm het <b>adres dat in het zwarte venster staat</b> (bijvoorbeeld <code>http://192.168.1.10:8080</code>). Alles synchroniseert vanzelf.</li>`}</ol>
          <p class="mute">Zonder server werkt alles gewoon op één apparaat (ook zonder internet). ${Platform.isTauri ? 'De extra schermen (afroep, keuken, klant) in aparte vensters op deze computer blijven ook zonder server gelijk.' : 'Tabbladen in dezelfde browser blijven ook zonder server gelijk.'}</p>`
        : `<div class="${Store.connected ? 'notice ok' : 'notice'}"><b>${I(Store.connected ? 'cloud_done' : 'sync_problem')} ${Store.connected ? 'Verbonden met de server' : 'Server niet bereikbaar'}.</b> ${Store.connected ? 'Wijzigingen op dit apparaat worden direct naar alle andere apparaten gestuurd.' : 'Wijzigingen worden bewaard en automatisch verstuurd zodra de server weer bereikbaar is.'}</div>
          <div class="kpis"><div class="kpi"><span>Laatste synchronisatie</span><b>${ago(Store.lastSync)}</b></div><div class="kpi"><span>Wacht op versturen</span><b>${pending ? pending + ' onderdeel' + (pending === 1 ? '' : 'en') : 'niets'}</b></div><div class="kpi"><span>Verbonden apparaten</span><b>${info ? info.devices : '–'}</b></div></div>
          <h3>Adressen voor andere apparaten</h3>
          ${info && info.addresses.length ? info.addresses.map((a) => `<div class="row mb"><code class="grow">${esc(a)}</code><button class="btn small" data-copy="${esc(a)}">${I('content_copy')}Kopiëren</button></div>`).join('') : `<p class="mute">Geen netwerkadres gevonden. Dit apparaat: <code>${esc(origin)}</code></p>`}
          ${info && info.addresses.length ? `<p class="mute">Schermen: <code>/display.html?view=pickup</code> (afroep), <code>?view=kitchen</code> (keuken), <code>?view=customer</code> (klant).</p>` : ''}
          <p class="mute">Wat wordt gesynchroniseerd: bestellingen en afroepen, artikelen, voorraad, klanten, medewerkers, instellingen en de lopende bon voor het klantscherm.</p>`;
    };
    const m = UI.modal({ title: 'Synchronisatie', wide: true, body, buttons: [{ label: Store.serverMode ? 'Nu synchroniseren' : 'Opnieuw verbinden', cls: 'primary', onClick: async () => {
      const ok = await Store.syncNow(); toast(ok ? 'Gesynchroniseerd' : Store.serverMode ? 'Server niet bereikbaar' : 'Geen server gevonden', ok ? 'ok' : 'err'); await paint(); return false;
    } }, { label: 'Sluiten' }] });
    body.addEventListener('click', (e) => { const b = e.target.closest('[data-copy]'); if (b && navigator.clipboard) navigator.clipboard.writeText(b.dataset.copy).then(() => toast('Adres gekopieerd')); });
    const t = setInterval(() => { if (!document.body.contains(body)) clearInterval(t); else paint(); }, 5000);
    await paint(); return m;
  }
  UI.act('set-sync', () => syncDialog());
  UI.act('set-tax', async () => {
    const f = await UI.formModal({ title: 'BTW-tarieven', fields: [{ name: 'taxes', label: 'Tarieven', type: 'rows', addLabel: 'Tarief', columns: [{ name: 'name', label: 'Naam', flex: 3 }, { name: 'rate', label: '%', type: 'number', flex: 1 }, { name: 'id', hidden: true }] }, { name: 'pricesIncludeTax', label: 'Prijzen zijn inclusief BTW', type: 'checkbox' }, { name: 'defaultTaxId', label: 'Standaardtarief nieuwe artikelen', type: 'select', options: cfg().taxes.map((t) => ({ v: t.id, l: t.name })) }], values: cfg(), validate: (v) => (v.taxes.length ? '' : 'Minstens één tarief.') });
    if (f) saveSettings((c) => { c.taxes = f.taxes.map((t) => ({ id: t.id || Core.uid('tax_'), name: t.name, rate: t.rate })); c.pricesIncludeTax = f.pricesIncludeTax; c.defaultTaxId = c.taxes.some((t) => t.id === f.defaultTaxId) ? f.defaultTaxId : c.taxes[0].id; });
  });
  UI.act('set-pay', async () => {
    const f = await UI.formModal({ title: 'Betaalmethoden', fields: [{ name: 'payments', label: 'Methoden', type: 'rows', addLabel: 'Methode', defaults: { type: 'other' }, columns: [{ name: 'name', label: 'Naam', flex: 3 }, { name: 'type', label: 'Soort', type: 'select', flex: 2, options: [{ v: 'cash', l: 'Contant' }, { v: 'card', l: 'Pin/kaart' }, { v: 'other', l: 'Overig' }] }, { name: 'id', hidden: true }] }], values: cfg(), validate: (v) => (v.payments.length ? '' : 'Minstens één methode.') });
    if (f) saveSettings((c) => { c.payments = f.payments.map((p) => ({ id: p.id || Core.uid('pay_'), name: p.name, type: p.type })); });
  });
  UI.act('set-call', async () => { const f = await UI.formModal({ title: 'Afroepnummers & geluid', fields: [{ name: 'pickupStart', label: 'Eerste nummer', type: 'number' }, { name: 'pickupMax', label: 'Hoogste nummer (daarna weer vanaf begin)', type: 'number', hint: 'Een nummer wordt nooit dubbel uitgegeven zolang de bestelling nog loopt.' }, { name: 'speak', label: 'Nummer uitspreken (stem) op afroepscherm', type: 'checkbox' }, { name: 'speakOnPos', label: 'Ook geluid/stem op deze kassa bij afroepen', type: 'checkbox' }], values: cfg() }); if (f) saveSettings((c) => { c.pickupStart = Math.max(1, Math.round(f.pickupStart)); c.pickupMax = Math.max(c.pickupStart, Math.round(f.pickupMax)); c.speak = f.speak; c.speakOnPos = f.speakOnPos; }); });
  UI.act('set-loyalty', async () => { const L = cfg().loyalty; const f = await UI.formModal({ title: 'Spaarprogramma', fields: [{ name: 'enabled', label: 'Spaarprogramma actief', type: 'checkbox' }, { name: 'pointsPerEuro', label: 'Punten per bestede euro', type: 'number' }, { name: 'pointValue', label: 'Waarde van 1 punt (in €)', type: 'money' }, { name: 'minRedeem', label: 'Minimaal in te wisselen punten', type: 'number' }], values: L }); if (f) saveSettings((c) => { c.loyalty = { enabled: f.enabled, pointsPerEuro: f.pointsPerEuro, pointValue: Math.max(1, f.pointValue), minRedeem: Math.round(f.minRedeem) }; }); });
  UI.act('set-security', async () => { const f = await UI.formModal({ title: 'Beveiliging & uiterlijk', fields: [{ name: 'requirePin', label: 'Pincode vereist bij openen', type: 'checkbox', full: true }, { name: 'theme', label: 'Thema', type: 'select', options: [{ v: 'light', l: 'Licht' }, { v: 'dark', l: 'Donker' }] }, { type: 'static', html: '<small>Pincodes beheer je bij Medewerkers. Standaard-eigenaar: pincode 1234 – pas die aan!</small>' }], values: cfg() }); if (f) { saveSettings((c) => { c.requirePin = f.requirePin; c.theme = f.theme; }); document.body.dataset.theme = f.theme; } });
  UI.act('set-stores', async () => {
    const f = await UI.formModal({ title: 'Winkels', fields: [{ name: 'stores', label: 'Vestigingen (code = korte letter(s) voor de bonnummers)', type: 'rows', addLabel: 'Winkel', defaults: { code: 'B' }, columns: [{ name: 'name', label: 'Naam', flex: 3 }, { name: 'code', label: 'Code', flex: 1 }, { name: 'id', hidden: true }] }], values: { stores: S().stores }, validate: (v) => (v.stores.length ? (new Set(v.stores.map((s) => s.code)).size === v.stores.length ? '' : 'Elke winkel heeft een unieke code nodig.') : 'Minstens één winkel.') });
    if (f) { Store.tx(['stores'], (s) => { s.stores = f.stores.map((x) => ({ id: x.id || Core.uid('store_'), name: x.name, code: (x.code || 'A').toUpperCase() })); }); toast('Opgeslagen'); App.renderShell(); ctx.rerender(); }
  });
  UI.act('set-backup', () => UI.download('gratis-pos-backup-' + UI.inputDate(Date.now()) + '.json', Store.exportJson(), 'application/json'));
  UI.act('set-restore', () => {
    UI.modal({ title: 'Back-up terugzetten', body: '<p class="notice">Let op: alle huidige gegevens worden vervangen.</p><input type="file" id="bkFile" accept=".json">', buttons: [{ label: 'Annuleren' }, { label: 'Terugzetten', cls: 'danger', onClick: async () => { const f = $('#bkFile').files[0]; if (!f) { toast('Kies een bestand', 'err'); return false; } try { Store.importJson(await f.text()); toast('Back-up teruggezet'); location.reload(); } catch (e) { toast(e.message, 'err'); return false; } } }] });
  });
  UI.act('set-reset', async () => { if (await UI.confirm('ALLE gegevens (bonnen, artikelen, klanten) wissen? Dit kan niet ongedaan worden gemaakt. Maak eerst een back-up.', { danger: true, ok: 'Alles wissen' })) { Store.reset(false); toast('Alles gewist'); location.hash = '#/pos'; location.reload(); } });

  return { render, editCustomer, syncDialog };
})();

/* Gratis POS – kernlogica (geen DOM; werkt in browser én Node voor tests).
   Alle bedragen zijn gehele centen. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- hulpfuncties ---------- */
  let uidCounter = 0;
  const uid = (p = '') => p + Date.now().toString(36) + (uidCounter++).toString(36) + Math.random().toString(36).slice(2, 6);
  const pad = (n, l = 2) => String(n).padStart(l, '0');
  const dateKey = (ts) => { const d = new Date(ts); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const shortDate = (ts) => { const d = new Date(ts); return String(d.getFullYear()).slice(2) + pad(d.getMonth() + 1) + pad(d.getDate()); };
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const ACTIVE = ['new', 'preparing', 'ready'];

  function parseMoney(v) {
    if (typeof v === 'number') return Math.round(v * 100);
    let s = String(v == null ? '' : v).trim().replace(/[€\s]/g, '');
    if (!s) return 0;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    const n = parseFloat(s);
    return isNaN(n) ? 0 : Math.round(n * 100);
  }
  function fmtMoney(cents, currency = 'EUR') {
    const v = (cents || 0) / 100;
    try { return new Intl.NumberFormat('nl-NL', { style: 'currency', currency }).format(v); }
    catch (e) { return '€ ' + v.toFixed(2).replace('.', ','); }
  }
  const moneyInput = (cents) => ((cents || 0) / 100).toFixed(2).replace('.', ',');

  /* ---------- standaardstatus ---------- */
  function defaultSettings() {
    return {
      storeName: 'Poeliersbedrijf Veldman', tagline: 'Gewoon lekker!', ownerName: 'Henri Veldman',
      address: '', postcode: '', city: '', province: '', country: 'Nederland', phone: '+31 6 20074433', email: '', vatNumber: '', currency: 'EUR',
      logo: 'img/logo.png', billLogo: '', billLogoSize: 28,
      watermark: 'img/watermark.png', watermarkOpacity: 12, watermarkSize: 70,
      showBillLogo: true, showWatermark: true, showOwner: true, showContact: true, showHours: true,
      openingHours: [
        { day: 'Maandag', open: true, from: '09:00', to: '17:00' },
        { day: 'Dinsdag', open: true, from: '09:00', to: '17:00' },
        { day: 'Woensdag', open: true, from: '07:00', to: '20:00' },
        { day: 'Donderdag', open: true, from: '07:00', to: '20:00' },
        { day: 'Vrijdag', open: true, from: '07:00', to: '20:00' },
        { day: 'Zaterdag', open: true, from: '07:00', to: '20:00' },
        { day: 'Zondag', open: false, from: '', to: '' }
      ],
      taxes: [
        { id: 'tax_low', name: 'BTW laag', rate: 9 },
        { id: 'tax_high', name: 'BTW hoog', rate: 21 },
        { id: 'tax_zero', name: 'Geen BTW', rate: 0 }
      ],
      pricesIncludeTax: true, defaultTaxId: 'tax_low',
      payments: [
        { id: 'cash', name: 'Contant', type: 'cash' },
        { id: 'card', name: 'Pinpas', type: 'card' },
        { id: 'other', name: 'Overig', type: 'other' }
      ],
      receiptHeader: '', receiptFooter: 'Bedankt voor uw bezoek!',
      receiptWidth: 80, autoPrint: false, printCustomer: true, printKitchen: true,
      pickupStart: 1, pickupMax: 99, speak: true, speakOnPos: true,
      loyalty: { enabled: true, pointsPerEuro: 1, pointValue: 5, minRedeem: 20 },
      features: { shifts: true, openOrders: true, customerScreen: true, dining: true, lowStockAlert: true, negativeStockWarn: true },
      dining: { default: 'takeaway', options: [
        { id: 'dinein', name: 'Ter plekke nuttigen', icon: 'restaurant', enabled: true },
        { id: 'takeaway', name: 'Afhalen/Meenemen', icon: 'takeout_dining', enabled: true },
        { id: 'delivery', name: 'Bezorgen', icon: 'delivery_dining', enabled: true }
      ] },
      requirePin: false, theme: 'light'
    };
  }

  /* ---------- adressen ---------- */
  const COUNTRIES = ['Nederland', 'België', 'Duitsland', 'Frankrijk', 'Luxemburg', 'Verenigd Koninkrijk', 'Spanje', 'Italië', 'Suriname', 'Curaçao', 'Aruba', 'Anders'];
  const PROVINCES = ['Drenthe', 'Flevoland', 'Friesland', 'Gelderland', 'Groningen', 'Limburg', 'Noord-Brabant', 'Noord-Holland', 'Overijssel', 'Utrecht', 'Zeeland', 'Zuid-Holland'];
  /** Nederlandse postcode: 4 cijfers + 2 letters, bv. "1234 AB". Geeft '' terug als hij niet klopt. Andere landen: vrije tekst. */
  function normPostcode(pc, country) {
    const v = String(pc || '').trim();
    if (!v) return '';
    if (!country || country === 'Nederland') { const m = /^([1-9]\d{3})\s?([A-Za-z]{2})$/.exec(v); return m ? m[1] + ' ' + m[2].toUpperCase() : ''; }
    return v.toUpperCase();
  }
  /** Adresregels voor op de bon / in lijsten: straat, "postcode plaats", provincie, land (alleen als niet Nederland). */
  function addressLines(a) {
    a = a || {}; const out = [];
    if (a.address) out.push(...String(a.address).split('\n').map((x) => x.trim()).filter(Boolean));
    const pl = [a.postcode, a.city].filter(Boolean).join(' '); if (pl) out.push(pl);
    if (a.province) out.push(a.province);
    if (a.country && a.country !== 'Nederland') out.push(a.country);
    return out;
  }

  function createState() {
    return {
      v: 1, settings: defaultSettings(),
      stores: [{ id: 'store_main', name: 'Hoofdwinkel', code: 'A' }],
      categories: [], items: [], stock: {}, stockMoves: [],
      customers: [], employees: [{ id: 'emp_owner', name: 'Eigenaar', pin: '1234', role: 'owner' }],
      timeclock: [], orders: [], parked: [], counters: {}, shifts: [],
      suppliers: [], purchaseOrders: [], lastCall: null
    };
  }

  function demoCatalog() {
    const cats = [
      { id: 'cat_broodjes', name: 'Broodjes', color: '#e8a23a' },
      { id: 'cat_dranken', name: 'Dranken', color: '#3b8ed0' },
      { id: 'cat_snacks', name: 'Snacks & zoet', color: '#c75b7a' }
    ];
    const mods = [{ name: 'Extra saus', price: 50 }, { name: 'Extra kip', price: 100 }, { name: 'Zonder ui', price: 0 }];
    const mk = (id, name, categoryId, price, extra = {}) => Object.assign({
      id, name, categoryId, price, cost: Math.round(price * 0.35), taxId: 'tax_low', sku: '', barcode: '',
      color: '', trackStock: false, lowStock: 0, variants: [], modifiers: [], components: [], active: true
    }, extra);
    const items = [
      mk('it_kip', 'Broodje kip', 'cat_broodjes', 450, { sku: 'BR-001', variants: [{ id: 'v_wit', name: 'Wit', price: 450 }, { id: 'v_bruin', name: 'Bruin', price: 450 }], modifiers: mods }),
      mk('it_kaas', 'Broodje kaas', 'cat_broodjes', 350, { sku: 'BR-002', modifiers: mods }),
      mk('it_ham', 'Broodje ham', 'cat_broodjes', 380, { sku: 'BR-003', modifiers: mods }),
      mk('it_gezond', 'Broodje gezond', 'cat_broodjes', 420, { sku: 'BR-004', modifiers: mods }),
      mk('it_tonijn', 'Broodje tonijn', 'cat_broodjes', 460, { sku: 'BR-005', modifiers: mods }),
      mk('it_cola', 'Cola', 'cat_dranken', 220, { sku: 'DR-001', barcode: '5449000000996', trackStock: true, lowStock: 6 }),
      mk('it_water', 'Water', 'cat_dranken', 180, { sku: 'DR-002', barcode: '8710000000011', trackStock: true, lowStock: 6 }),
      mk('it_jus', 'Verse jus', 'cat_dranken', 350, { sku: 'DR-003' }),
      mk('it_koffie', 'Koffie', 'cat_dranken', 250, { sku: 'DR-004', variants: [{ id: 'v_kl', name: 'Klein', price: 220 }, { id: 'v_gr', name: 'Groot', price: 280 }] }),
      mk('it_thee', 'Thee', 'cat_dranken', 220, { sku: 'DR-005' }),
      mk('it_koek', 'Koek', 'cat_snacks', 200, { sku: 'SN-001', trackStock: true, lowStock: 4 }),
      mk('it_soep', 'Soep van de dag', 'cat_snacks', 400, { sku: 'SN-002' })
    ];
    return { cats, items };
  }

  function seedDemo(state) {
    const d = demoCatalog();
    state.categories = d.cats;
    state.items = d.items;
    state.stock = {};
    const sid = state.stores[0].id;
    for (const it of d.items) if (it.trackStock) state.stock[stockKey(sid, it.id, '')] = 40;
    state.customers = [{ id: 'cu_demo', name: 'Jan Jansen', phone: '0612345678', email: 'jan@example.com', note: 'Kaas zonder ui', points: 0, createdAt: Date.now() }];
    return state;
  }

  /* ---------- totalen ---------- */
  function distribute(total, weights) {
    const sum = weights.reduce((a, b) => a + b, 0);
    if (!sum || !total) return weights.map(() => 0);
    const raw = weights.map((w) => (total * w) / sum);
    const fl = raw.map(Math.floor);
    const rem = total - fl.reduce((a, b) => a + b, 0);
    const order = raw.map((r, i) => [r - fl[i], i]).sort((a, b) => b[0] - a[0]);
    for (let k = 0; k < rem; k++) fl[order[k][1]]++;
    return fl;
  }
  const taxRate = (settings, taxId) => { const t = (settings.taxes || []).find((x) => x.id === taxId); return t ? t.rate : 0; };

  /** Rekent een winkelwagen door. lines: {qty, unitPrice, taxId}. */
  function computeTotals(lines, settings, discount, redeemCents = 0) {
    const gross = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
    let disc = 0;
    if (discount && discount.value > 0) {
      disc = discount.type === 'percent' ? Math.round((gross * Math.min(discount.value, 100)) / 100) : Math.min(discount.value, gross);
    }
    const redeem = Math.max(0, Math.min(redeemCents, gross - disc));
    const totalDisc = disc + redeem;
    const lineGross = lines.map((l) => l.unitPrice * l.qty);
    const alloc = distribute(totalDisc, lineGross);
    const incl = settings.pricesIncludeTax !== false;
    let tax = 0, total = 0;
    const out = lines.map((l, i) => {
      const net = lineGross[i] - alloc[i];
      const r = taxRate(settings, l.taxId);
      const t = incl ? Math.round((net * r) / (100 + r)) : Math.round((net * r) / 100);
      tax += t; total += incl ? net : net + t;
      return { gross: lineGross[i], discount: alloc[i], net: incl ? net : net, tax: t, rate: r };
    });
    const br = {};
    out.forEach((o) => {
      const b = br[o.rate] || (br[o.rate] = { rate: o.rate, base: 0, tax: 0, gross: 0 });
      b.tax += o.tax; b.gross += incl ? o.net : o.net + o.tax; b.base += incl ? o.net - o.tax : o.net;
    });
    return { gross, discount: disc, redeem, totalDiscount: totalDisc, tax, total, lines: out, breakdown: Object.values(br).sort((a, b) => a.rate - b.rate) };
  }

  /* ---------- voorraad ---------- */
  const stockKey = (storeId, itemId, variantId) => storeId + '|' + itemId + '|' + (variantId || '');
  const getStock = (state, storeId, itemId, variantId) => state.stock[stockKey(storeId, itemId, variantId)] || 0;

  function adjustStock(state, storeId, itemId, variantId, delta, reason, ref, now = Date.now(), employeeId = null) {
    const k = stockKey(storeId, itemId, variantId);
    state.stock[k] = (state.stock[k] || 0) + delta;
    state.stockMoves.push({ id: uid('sm_'), ts: now, storeId, itemId, variantId: variantId || '', delta, reason, ref: ref || null, employeeId });
    if (state.stockMoves.length > 5000) state.stockMoves.splice(0, state.stockMoves.length - 5000);
  }

  function stockForLine(state, storeId, line, sign, reason, ref, now, employeeId) {
    const item = state.items.find((i) => i.id === line.itemId);
    if (!item) return;
    if (item.components && item.components.length) {
      for (const c of item.components) {
        const ci = state.items.find((i) => i.id === c.itemId);
        if (ci && ci.trackStock) adjustStock(state, storeId, ci.id, '', -sign * c.qty * line.qty, reason, ref, now, employeeId);
      }
    }
    if (item.trackStock) adjustStock(state, storeId, item.id, line.variantId || '', -sign * line.qty, reason, ref, now, employeeId);
  }

  function lowStock(state, storeId) {
    const res = [];
    for (const it of state.items) {
      if (!it.trackStock || it.active === false) continue;
      const vs = it.variants && it.variants.length ? it.variants : [{ id: '', name: '' }];
      for (const v of vs) {
        const q = getStock(state, storeId, it.id, v.id);
        if (q <= (it.lowStock || 0)) res.push({ item: it, variant: v.id ? v : null, qty: q });
      }
    }
    return res;
  }

  function transferStock(state, fromStore, toStore, itemId, variantId, qty, now = Date.now()) {
    if (fromStore === toStore) throw new Error('Kies twee verschillende winkels.');
    adjustStock(state, fromStore, itemId, variantId, -qty, 'Overboeking uit', toStore, now);
    adjustStock(state, toStore, itemId, variantId, qty, 'Overboeking in', fromStore, now);
  }

  function createPO(state, { supplierId, storeId, lines, note }, now = Date.now()) {
    const n = state.purchaseOrders.length + 1;
    const po = { id: uid('po_'), no: 'IK-' + pad(n, 4), supplierId, storeId, lines, note: note || '', status: 'open', createdAt: now };
    state.purchaseOrders.push(po);
    return po;
  }
  function receivePO(state, poId, now = Date.now()) {
    const po = state.purchaseOrders.find((p) => p.id === poId);
    if (!po || po.status !== 'open') throw new Error('Inkooporder niet gevonden of al ontvangen.');
    for (const l of po.lines) {
      adjustStock(state, po.storeId, l.itemId, l.variantId || '', l.qty, 'Inkoop ' + po.no, po.id, now);
      const it = state.items.find((i) => i.id === l.itemId);
      if (it && l.cost > 0) it.cost = l.cost;
    }
    po.status = 'received'; po.receivedAt = now;
    return po;
  }

  /* ---------- afhaalnummers & bonnen ---------- */
  function counterFor(state, storeId, now) {
    const today = dateKey(now);
    let c = state.counters[storeId];
    if (!c) c = state.counters[storeId] = { date: today, pickupLast: 0, receiptSeq: 0 };
    if (c.date !== today) { c.date = today; c.pickupLast = 0; c.receiptSeq = 0; }
    return c;
  }
  const activeOrders = (state, storeId, now = Date.now()) => state.orders.filter((o) => o.type === 'sale' && ACTIVE.includes(o.status) && (!storeId || o.storeId === storeId) && dateKey(o.createdAt) === dateKey(now));

  /** Geeft het volgende vrije afhaalnummer: nooit een nummer dat nog actief is. */
  function nextPickupNumber(state, storeId, now = Date.now()) {
    const s = state.settings, c = counterFor(state, storeId, now);
    const used = new Set(activeOrders(state, storeId, now).map((o) => o.number));
    const start = s.pickupStart || 1, max = Math.max(s.pickupMax || 99, start);
    let n = c.pickupLast;
    for (let i = 0; i <= max - start + 1; i++) {
      n = n >= max || n < start - 1 ? start : n + 1;
      if (!used.has(n)) { c.pickupLast = n; return n; }
    }
    n = Math.max(max, ...used) + 1; // alles bezet: doorlopen voorbij het maximum
    c.pickupLast = n; return n;
  }

  function nextReceiptNo(state, storeId, now = Date.now()) {
    const c = counterFor(state, storeId, now);
    c.receiptSeq += 1;
    const store = state.stores.find((s) => s.id === storeId);
    return (store ? store.code : 'A') + '-' + shortDate(now) + '-' + pad(c.receiptSeq, 4);
  }

  /* ---------- bestellingen ---------- */
  function paymentNet(order) {
    // contant minus wisselgeld
    let ch = order.change || 0;
    return (order.payments || []).map((p) => {
      let net = p.amount;
      if (p.type === 'cash' && ch > 0 && p.amount > 0) { const take = Math.min(ch, p.amount); net -= take; ch -= take; }
      return Object.assign({}, p, { net });
    });
  }

  function createOrder(state, input, now = Date.now()) {
    const s = state.settings;
    if (!input.lines || !input.lines.length) throw new Error('De bestelling is leeg.');
    const storeId = input.storeId || state.stores[0].id;
    const customer = input.customerId ? state.customers.find((c) => c.id === input.customerId) : null;

    let redeemPoints = 0, redeemCents = 0;
    if (customer && s.loyalty.enabled && input.redeemPoints > 0) {
      redeemPoints = Math.min(Math.floor(input.redeemPoints), customer.points || 0);
      if (redeemPoints < s.loyalty.minRedeem && redeemPoints > 0) throw new Error('Minimaal ' + s.loyalty.minRedeem + ' punten om in te wisselen.');
      redeemCents = redeemPoints * s.loyalty.pointValue;
    }
    const t = computeTotals(input.lines, s, input.discount, redeemCents);
    if (redeemPoints && t.redeem < redeemCents) redeemPoints = Math.ceil(t.redeem / s.loyalty.pointValue);

    const payments = (input.payments || []).filter((p) => p.amount > 0).map((p) => {
      const m = s.payments.find((x) => x.id === p.method) || { id: p.method, name: p.method, type: 'other' };
      return { method: m.id, name: m.name, type: m.type, amount: p.amount };
    });
    const paid = payments.reduce((a, p) => a + p.amount, 0);
    if (paid < t.total) throw new Error('Onvoldoende betaald (nog ' + fmtMoney(t.total - paid, s.currency) + ').');
    const change = paid - t.total;
    const cashPaid = payments.filter((p) => p.type === 'cash').reduce((a, p) => a + p.amount, 0);
    if (change > cashPaid) throw new Error('Wisselgeld kan alleen bij contante betaling.');

    const number = nextPickupNumber(state, storeId, now);
    const receiptNo = nextReceiptNo(state, storeId, now);
    const id = uid('o_');
    const lines = input.lines.map((l, i) => ({
      id: uid('l_'), itemId: l.itemId || null, variantId: l.variantId || '', categoryId: l.categoryId || '',
      name: l.name, variantName: l.variantName || '', mods: l.mods || [], note: l.note || '',
      qty: l.qty, unitPrice: l.unitPrice, cost: l.cost || 0, taxId: l.taxId, taxRate: t.lines[i].rate,
      gross: t.lines[i].gross, discount: t.lines[i].discount, net: t.lines[i].net, tax: t.lines[i].tax, refundedQty: 0
    }));
    const dOpt = input.diningId && s.features.dining !== false ? (s.dining.options || []).find((x) => x.id === input.diningId) : null;
    if (dOpt && dOpt.id === 'delivery' && !customer) throw new Error('Koppel een klant (naam, adres, telefoon) voor bezorgen.');
    const earned = customer && s.loyalty.enabled ? Math.floor(((t.total / 100) * s.loyalty.pointsPerEuro)) : 0;
    const order = {
      id, type: 'sale', receiptNo, number, storeId, createdAt: now, u: now,
      employeeId: input.employeeId || null, customerId: customer ? customer.id : null, customerName: customer ? customer.name : '',
      lines, gross: t.gross, discount: input.discount || null, discountAmount: t.discount, redeemPoints, redeemCents: t.redeem,
      tax: t.tax, total: t.total, breakdown: t.breakdown, payments, paid, change,
      pointsEarned: earned, note: input.note || '', status: 'new', refundedTotal: 0, calls: 0,
      diningId: dOpt ? dOpt.id : '', dining: dOpt ? dOpt.name : '',
      delivery: dOpt && dOpt.id === 'delivery' ? { name: customer.name, phone: customer.phone || '', lines: addressLines(customer) } : null
    };
    state.orders.push(order);
    for (const l of lines) stockForLine(state, storeId, l, 1, 'Verkoop ' + receiptNo, id, now, order.employeeId);
    if (customer) { customer.points = (customer.points || 0) - redeemPoints + earned; customer.lastVisit = now; customer.spent = (customer.spent || 0) + t.total; customer.visits = (customer.visits || 0) + 1; }
    return order;
  }

  function findOrder(state, id) { return state.orders.find((o) => o.id === id); }

  function setStatus(state, orderId, status, now = Date.now()) {
    const o = findOrder(state, orderId);
    if (!o || o.type !== 'sale') throw new Error('Bestelling niet gevonden.');
    if (!['new', 'preparing', 'ready', 'done'].includes(status)) throw new Error('Ongeldige status.');
    o.status = status; o.u = now;
    if (status === 'preparing') o.preparingAt = o.preparingAt || now;
    if (status === 'ready') o.readyAt = o.readyAt || now;
    if (status === 'done') o.doneAt = now;
    return o;
  }

  /** Verkoper roept een nummer af: bestelling wordt 'klaar' en het afroepscherm krijgt een melding. */
  function callOrder(state, orderId, now = Date.now()) {
    const o = findOrder(state, orderId);
    if (!o || o.type !== 'sale' || !ACTIVE.includes(o.status)) throw new Error('Deze bestelling kan niet worden afgeroepen.');
    if (o.status !== 'ready') setStatus(state, orderId, 'ready', now);
    o.calls = (o.calls || 0) + 1; o.lastCallAt = now; o.u = now;
    state.lastCall = { seq: ((state.lastCall && state.lastCall.seq) || 0) + 1, orderId: o.id, number: o.number, storeId: o.storeId, at: now };
    return o;
  }
  function callNumber(state, storeId, number, now = Date.now()) {
    const o = activeOrders(state, storeId, now).find((x) => x.number === number);
    if (!o) throw new Error('Geen actieve bestelling met nummer ' + number + '.');
    return callOrder(state, o.id, now);
  }

  function refundOrder(state, orderId, picks, employeeId, now = Date.now(), opts = {}) {
    const o = findOrder(state, orderId);
    if (!o || o.type !== 'sale') throw new Error('Bestelling niet gevonden.');
    const chosen = (picks && picks.length ? picks : o.lines.map((l) => ({ lineId: l.id, qty: l.qty - l.refundedQty })))
      .filter((p) => p.qty > 0);
    if (!chosen.length) throw new Error('Niets om te retourneren.');
    const lines = []; let total = 0, tax = 0, gross = 0;
    for (const p of chosen) {
      const l = o.lines.find((x) => x.id === p.lineId);
      if (!l) throw new Error('Regel niet gevonden.');
      if (p.qty > l.qty - l.refundedQty) throw new Error('Te veel retour voor ' + l.name + '.');
      const R = l.refundedQty, Q = l.qty;
      const part = (v) => Math.round((v * (R + p.qty)) / Q) - Math.round((v * R) / Q);
      const net = part(l.net), tx = part(l.tax), gr = part(l.gross);
      const incl = state.settings.pricesIncludeTax !== false;
      lines.push(Object.assign({}, l, { id: uid('l_'), qty: -p.qty, gross: -gr, discount: -(gr - net), net: -net, tax: -tx, refundedQty: 0, origLineId: l.id }));
      total += incl ? net : net + tx; tax += tx; gross += gr;
    }
    chosen.forEach((p) => { const l = o.lines.find((x) => x.id === p.lineId); l.refundedQty += p.qty; });
    const method = opts.method || ((o.payments.slice().sort((a, b) => b.amount - a.amount)[0]) || {}).method || 'cash';
    const pm = state.settings.payments.find((x) => x.id === method) || { id: method, name: method, type: 'other' };
    const n = state.orders.filter((x) => x.refundOf === o.id).length + 1;
    const refund = {
      id: uid('o_'), type: 'refund', refundOf: o.id, receiptNo: o.receiptNo + '-R' + n, number: o.number, storeId: o.storeId,
      createdAt: now, u: now, employeeId: employeeId || null, customerId: o.customerId, customerName: o.customerName,
      lines, gross: -gross, discountAmount: 0, tax: -tax, total: -total, breakdown: [],
      payments: [{ method: pm.id, name: pm.name, type: pm.type, amount: -total }], paid: -total, change: 0,
      status: 'done', viaCancel: !!opts.viaCancel, reason: opts.reason || ''
    };
    state.orders.push(refund);
    o.refundedTotal += total; o.u = now;
    if (opts.restock !== false) for (const l of lines) stockForLine(state, o.storeId, { itemId: l.itemId, variantId: l.variantId, qty: l.qty }, 1, 'Retour ' + refund.receiptNo, refund.id, now, employeeId);
    const cu = o.customerId && state.customers.find((c) => c.id === o.customerId);
    if (cu && o.total > 0) {
      const ratio = total / o.total;
      cu.points = Math.max(0, (cu.points || 0) - Math.round((o.pointsEarned || 0) * ratio) + Math.round((o.redeemPoints || 0) * ratio));
      cu.spent = Math.max(0, (cu.spent || 0) - total);
    }
    return refund;
  }

  function cancelOrder(state, orderId, employeeId, now = Date.now()) {
    const o = findOrder(state, orderId);
    if (!o || o.type !== 'sale' || !ACTIVE.includes(o.status)) throw new Error('Alleen lopende bestellingen kunnen worden geannuleerd.');
    const remaining = o.lines.filter((l) => l.qty - l.refundedQty > 0).map((l) => ({ lineId: l.id, qty: l.qty - l.refundedQty }));
    const r = remaining.length ? refundOrder(state, orderId, remaining, employeeId, now, { viaCancel: true, reason: 'Geannuleerd' }) : null;
    o.status = 'cancelled'; o.u = now; o.cancelledAt = now;
    return r;
  }

  /* ---------- keuken: totaal te maken ---------- */
  function lineKey(l) { return [l.name, l.variantName, (l.mods || []).map((m) => m.name).join('+'), l.note].join('¦'); }
  function aggregateOpen(state, storeId, statuses = ['new', 'preparing'], now = Date.now()) {
    const map = new Map();
    for (const o of activeOrders(state, storeId, now).filter((x) => statuses.includes(x.status))) {
      for (const l of o.lines) {
        const left = l.qty - (l.refundedQty || 0);
        if (left <= 0) continue;
        const k = lineKey(l);
        const e = map.get(k) || { key: k, name: l.name, variantName: l.variantName, mods: l.mods || [], note: l.note, qty: 0, numbers: [] };
        e.qty += left;
        if (!e.numbers.includes(o.number)) e.numbers.push(o.number);
        map.set(k, e);
      }
    }
    return [...map.values()].sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
  }

  /* ---------- rapporten ---------- */
  function report(state, { from, to, storeId, employeeId } = {}) {
    from = from || 0; to = to || Date.now() + 1;
    const os = state.orders.filter((o) => o.createdAt >= from && o.createdAt <= to && !o.viaCancel && o.status !== 'cancelled'
      && (!storeId || o.storeId === storeId) && (!employeeId || o.employeeId === employeeId));
    const r = { count: 0, gross: 0, discounts: 0, refunds: 0, salesTotal: 0, net: 0, tax: 0, revenueExTax: 0, cost: 0, profit: 0, avg: 0,
      days: {}, hours: Array.from({ length: 24 }, () => ({ total: 0, count: 0 })), items: {}, categories: {}, payments: {}, employees: {}, taxes: {} };
    for (const o of os) {
      const sale = o.type === 'sale';
      const day = r.days[dateKey(o.createdAt)] || (r.days[dateKey(o.createdAt)] = { total: 0, count: 0 });
      day.total += o.total; if (sale) day.count++;
      if (sale) { r.count++; r.gross += o.gross; r.discounts += o.discountAmount; r.salesTotal += o.total; const h = r.hours[new Date(o.createdAt).getHours()]; h.total += o.total; h.count++; }
      else r.refunds += -o.total;
      r.tax += o.tax;
      for (const l of o.lines) {
        r.revenueExTax += l.net - l.tax; r.cost += l.cost * l.qty;
        const ik = l.name + (l.variantName ? ' – ' + l.variantName : '');
        const it = r.items[ik] || (r.items[ik] = { name: ik, qty: 0, total: 0, cost: 0 });
        it.qty += l.qty; it.total += l.net; it.cost += l.cost * l.qty;
        const ck = l.categoryId || '—';
        const ct = r.categories[ck] || (r.categories[ck] = { id: ck, qty: 0, total: 0 });
        ct.qty += l.qty; ct.total += l.net;
      }
      for (const p of paymentNet(o)) { const x = r.payments[p.name] || (r.payments[p.name] = { name: p.name, total: 0, count: 0 }); x.total += p.net; x.count++; }
      const ek = o.employeeId || '—';
      const e = r.employees[ek] || (r.employees[ek] = { id: ek, total: 0, count: 0 });
      e.total += o.total; if (sale) e.count++;
      for (const b of o.breakdown || []) { const x = r.taxes[b.rate] || (r.taxes[b.rate] = { rate: b.rate, base: 0, tax: 0 }); x.base += b.base; x.tax += b.tax; }
    }
    r.net = r.salesTotal - r.refunds;
    r.profit = r.revenueExTax - r.cost;
    r.avg = r.count ? Math.round(r.salesTotal / r.count) : 0;
    return r;
  }

  /* ---------- personeel & kas ---------- */
  function clockIn(state, employeeId, now = Date.now()) {
    if (state.timeclock.some((t) => t.employeeId === employeeId && !t.out)) throw new Error('Al ingeklokt.');
    state.timeclock.push({ id: uid('tc_'), employeeId, in: now, out: null });
  }
  function clockOut(state, employeeId, now = Date.now()) {
    const t = state.timeclock.find((x) => x.employeeId === employeeId && !x.out);
    if (!t) throw new Error('Niet ingeklokt.');
    t.out = now;
  }
  const hoursWorked = (state, employeeId, from, to, now = Date.now()) =>
    state.timeclock.filter((t) => t.employeeId === employeeId && t.in >= from && t.in <= to)
      .reduce((s, t) => s + ((t.out || now) - t.in) / 3600000, 0);

  const currentShift = (state, storeId) => state.shifts.find((s) => s.storeId === storeId && !s.closedAt);
  function openShift(state, storeId, employeeId, startCash, now = Date.now()) {
    if (currentShift(state, storeId)) throw new Error('Er is al een kasdienst open.');
    const s = { id: uid('sh_'), storeId, openedAt: now, openedBy: employeeId, startCash, moves: [], closedAt: null };
    state.shifts.push(s); return s;
  }
  function shiftSummary(state, shift, now = Date.now()) {
    const end = shift.closedAt || now;
    let cash = 0;
    for (const o of state.orders) {
      if (o.storeId !== shift.storeId || o.createdAt < shift.openedAt || o.createdAt > end || o.viaCancel || o.status === 'cancelled') continue;
      for (const p of paymentNet(o)) if (p.type === 'cash') cash += p.net;
    }
    const inn = shift.moves.filter((m) => m.type === 'in').reduce((a, m) => a + m.amount, 0);
    const out = shift.moves.filter((m) => m.type === 'out').reduce((a, m) => a + m.amount, 0);
    return { cashSales: cash, paidIn: inn, paidOut: out, expected: shift.startCash + cash + inn - out };
  }
  function closeShift(state, shiftId, counted, now = Date.now()) {
    const s = state.shifts.find((x) => x.id === shiftId);
    if (!s || s.closedAt) throw new Error('Kasdienst niet gevonden.');
    const sum = shiftSummary(state, s, now);
    s.closedAt = now; s.counted = counted; s.expected = sum.expected; s.difference = counted - sum.expected;
    return s;
  }

  /* ---------- Code 128 (set B) streepjescode ---------- */
  const C128 = ['212222','222122','222221','121223','121322','131222','122213','122312','132212','221213','221312','231212','112232','122132','122231','113222','123122','123221','223211','221132','221231','213212','223112','312131','311222','321122','321221','312212','322112','322211','212123','212321','232121','111323','131123','131321','112313','132113','132311','211313','231113','231311','112133','112331','132131','113123','113321','133121','313121','211331','231131','213113','213311','213131','311123','311321','331121','312113','312311','332111','314111','221411','431111','111224','111422','121124','121421','141122','141221','112214','112412','122114','122411','142112','142211','241211','221114','413111','241112','134111','111242','121142','121241','114212','124112','124211','411212','421112','421211','212141','214121','412121','111143','111341','131141','114113','114311','411113','411311','113141','114131','311141','411131','211412','211214','211232','2331112'];
  function code128(text) {
    const codes = [104];
    for (const ch of String(text)) { const c = ch.charCodeAt(0) - 32; if (c < 0 || c > 94) continue; codes.push(c); }
    let sum = codes[0];
    for (let i = 1; i < codes.length; i++) sum += codes[i] * i;
    codes.push(sum % 103, 106);
    return codes.map((c) => C128[c]).join('').split('').map(Number);
  }
  function code128Svg(text, { module = 2, height = 50 } = {}) {
    const w = code128(text); let x = 10, bars = '';
    w.forEach((n, i) => { if (i % 2 === 0) bars += `<rect x="${x}" y="0" width="${n * module}" height="${height}"/>`; x += n * module; });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x + 10} ${height}" width="${x + 10}" height="${height}" fill="#000">${bars}</svg>`;
  }

  return {
    COUNTRIES, PROVINCES, normPostcode, addressLines, uid, pad, dateKey, clone, ACTIVE, parseMoney, fmtMoney, moneyInput, defaultSettings, createState, demoCatalog, seedDemo,
    computeTotals, distribute, taxRate, stockKey, getStock, adjustStock, stockForLine, lowStock, transferStock, createPO, receivePO,
    counterFor, activeOrders, nextPickupNumber, nextReceiptNo, paymentNet, createOrder, findOrder, setStatus, callOrder, callNumber,
    refundOrder, cancelOrder, aggregateOpen, lineKey, report, clockIn, clockOut, hoursWorked, currentShift, openShift, shiftSummary,
    closeShift, code128, code128Svg, C128
  };
});

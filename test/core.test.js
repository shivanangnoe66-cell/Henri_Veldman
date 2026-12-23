const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

function fresh() { const s = C.createState(); C.seedDemo(s); return s; }
function cartLine(state, itemId, qty = 1, extra = {}) {
  const it = state.items.find((i) => i.id === itemId);
  return Object.assign({ itemId, name: it.name, categoryId: it.categoryId, qty, unitPrice: it.price, cost: it.cost, taxId: it.taxId, mods: [], note: '' }, extra);
}
const pay = (amount, method = 'cash') => [{ method, amount }];
const T0 = new Date(2026, 11, 22, 12, 0, 0).getTime();

test('bedragen: parseMoney en btw (prijzen inclusief)', () => {
  assert.equal(C.parseMoney('4,50'), 450);
  assert.equal(C.parseMoney('1.234,56'), 123456);
  assert.equal(C.parseMoney('4.5'), 450);
  const s = fresh();
  const t = C.computeTotals([cartLine(s, 'it_kip', 2)], s.settings, null);
  assert.equal(t.total, 900);
  assert.equal(t.tax, Math.round(900 * 9 / 109)); // 74
  assert.equal(t.breakdown[0].base + t.breakdown[0].tax, 900);
});

test('korting (procent en bedrag) wordt eerlijk verdeeld', () => {
  const s = fresh();
  const lines = [cartLine(s, 'it_kip', 1), cartLine(s, 'it_cola', 1)];
  const p = C.computeTotals(lines, s.settings, { type: 'percent', value: 10 });
  assert.equal(p.discount, 67); // 670 * 10%
  assert.equal(p.total, 603);
  assert.equal(p.lines.reduce((a, l) => a + l.discount, 0), 67);
  const a = C.computeTotals(lines, s.settings, { type: 'amount', value: 100 });
  assert.equal(a.total, 570);
});

test('SCENARIO: 6 klanten bestellen elk een broodje kip – elk een uniek nummer', () => {
  const s = fresh();
  const orders = [];
  for (let i = 0; i < 6; i++) orders.push(C.createOrder(s, { lines: [cartLine(s, 'it_kip')], payments: pay(500), storeId: 'store_main' }, T0 + i * 1000));
  assert.deepEqual(orders.map((o) => o.number), [1, 2, 3, 4, 5, 6]);
  assert.equal(new Set(orders.map((o) => o.receiptNo)).size, 6);       // unieke bonnummers
  assert.ok(orders.every((o) => /^A-261222-000\d$/.test(o.receiptNo)));
  assert.equal(orders[0].change, 50);

  // keuken ziet in één oogopslag: 6x broodje kip
  const agg = C.aggregateOpen(s, 'store_main', ['new', 'preparing'], T0 + 10000);
  assert.equal(agg.length, 1);
  assert.equal(agg[0].name, 'Broodje kip');
  assert.equal(agg[0].qty, 6);
  assert.deepEqual(agg[0].numbers, [1, 2, 3, 4, 5, 6]);

  // verkoper roept nummer 6 af
  const called = C.callNumber(s, 'store_main', 6, T0 + 20000);
  assert.equal(called.status, 'ready');
  assert.equal(s.lastCall.number, 6);
  assert.equal(s.lastCall.seq, 1);
  C.callNumber(s, 'store_main', 6, T0 + 21000); // opnieuw afroepen
  assert.equal(s.lastCall.seq, 2);
  assert.equal(C.findOrder(s, called.id).calls, 2);

  // klant haalt op → nummer 6 niet meer actief
  C.setStatus(s, called.id, 'done', T0 + 30000);
  assert.equal(C.activeOrders(s, 'store_main', T0 + 31000).length, 5);
  assert.throws(() => C.callNumber(s, 'store_main', 6, T0 + 32000));
});

test('afhaalnummer is nooit dubbel zolang het nog actief is (ook na doorlopen)', () => {
  const s = fresh(); s.settings.pickupMax = 3;
  const mk = (t) => C.createOrder(s, { lines: [cartLine(s, 'it_kip')], payments: pay(500) }, T0 + t);
  const a = mk(0), b = mk(1), c = mk(2);
  assert.deepEqual([a.number, b.number, c.number], [1, 2, 3]);
  C.setStatus(s, b.id, 'done', T0 + 3);       // 2 komt vrij
  const d = mk(4);
  assert.equal(d.number, 2);                 // 1 en 3 zijn nog bezet
  const e = mk(5);                           // alles bezet → loopt door voorbij max
  assert.equal(e.number, 4);
  assert.equal(new Set([a, c, d, e].map((o) => o.number)).size, 4);
});

test('nummering start elke dag opnieuw', () => {
  const s = fresh();
  const o1 = C.createOrder(s, { lines: [cartLine(s, 'it_kip')], payments: pay(500) }, T0);
  C.setStatus(s, o1.id, 'done', T0 + 1);
  const o2 = C.createOrder(s, { lines: [cartLine(s, 'it_kip')], payments: pay(500) }, T0 + 86400000);
  assert.equal(o2.number, 1);
  assert.notEqual(o1.receiptNo, o2.receiptNo);
});

test('betaling: te weinig, wisselgeld en gesplitst betalen', () => {
  const s = fresh();
  assert.throws(() => C.createOrder(s, { lines: [cartLine(s, 'it_kip')], payments: pay(100) }, T0), /Onvoldoende/);
  assert.throws(() => C.createOrder(s, { lines: [cartLine(s, 'it_kip')], payments: pay(600, 'card') }, T0), /Wisselgeld/);
  const o = C.createOrder(s, { lines: [cartLine(s, 'it_kip')], payments: [{ method: 'card', amount: 200 }, { method: 'cash', amount: 300 }] }, T0);
  assert.equal(o.change, 50);
  const net = C.paymentNet(o);
  assert.equal(net.find((p) => p.type === 'cash').net, 250);
  assert.throws(() => C.createOrder(s, { lines: [], payments: [] }, T0), /leeg/);
});

test('voorraad: verkoop verlaagt, retour en annulering herstellen; samengesteld artikel', () => {
  const s = fresh();
  const k = () => C.getStock(s, 'store_main', 'it_cola', '');
  assert.equal(k(), 40);
  const o = C.createOrder(s, { lines: [cartLine(s, 'it_cola', 3)], payments: pay(1000) }, T0);
  assert.equal(k(), 37);
  C.refundOrder(s, o.id, [{ lineId: o.lines[0].id, qty: 1 }], null, T0 + 1);
  assert.equal(k(), 38);
  C.cancelOrder(s, o.id, null, T0 + 2);
  assert.equal(k(), 40);
  assert.equal(C.findOrder(s, o.id).status, 'cancelled');
  // samengesteld: "Menu" verbruikt een cola en een koek
  s.items.push({ id: 'it_menu', name: 'Cola + koek', categoryId: 'cat_snacks', price: 350, cost: 100, taxId: 'tax_low', trackStock: false, variants: [], modifiers: [], components: [{ itemId: 'it_cola', qty: 1 }, { itemId: 'it_koek', qty: 1 }], active: true });
  C.createOrder(s, { lines: [cartLine(s, 'it_menu', 2)], payments: pay(1000) }, T0 + 3);
  assert.equal(k(), 38);
  assert.equal(C.getStock(s, 'store_main', 'it_koek', ''), 38);
});

test('lage voorraad, inkoop en overboeking', () => {
  const s = fresh();
  s.stores.push({ id: 's2', name: 'Filiaal', code: 'B' });
  C.adjustStock(s, 'store_main', 'it_cola', '', -36, 'Telling');
  assert.ok(C.lowStock(s, 'store_main').some((x) => x.item.id === 'it_cola'));
  const po = C.createPO(s, { supplierId: null, storeId: 'store_main', lines: [{ itemId: 'it_cola', qty: 24, cost: 70 }] });
  C.receivePO(s, po.id);
  assert.equal(C.getStock(s, 'store_main', 'it_cola', ''), 28);
  assert.throws(() => C.receivePO(s, po.id));
  C.transferStock(s, 'store_main', 's2', 'it_cola', '', 8);
  assert.equal(C.getStock(s, 's2', 'it_cola', ''), 8);
  assert.equal(C.getStock(s, 'store_main', 'it_cola', ''), 20);
});

test('klantenkaart: punten sparen en inwisselen', () => {
  const s = fresh();
  const cu = s.customers[0];
  C.createOrder(s, { lines: [cartLine(s, 'it_kip', 5)], payments: pay(3000), customerId: cu.id }, T0); // €22,50 → 22 punten
  assert.equal(cu.points, 22);
  const o = C.createOrder(s, { lines: [cartLine(s, 'it_kip', 1)], payments: pay(500), customerId: cu.id, redeemPoints: 22 }, T0 + 1);
  assert.equal(o.redeemCents, 110);
  assert.equal(o.total, 340);
  assert.equal(cu.points, 3 + 0); // 22 - 22 + floor(3,40)=3
});

test('retour: bedragen kloppen en rapport telt netto', () => {
  const s = fresh();
  const o = C.createOrder(s, { lines: [cartLine(s, 'it_kip', 2), cartLine(s, 'it_cola', 1)], payments: pay(2000) }, T0);
  const r = C.refundOrder(s, o.id, [{ lineId: o.lines[0].id, qty: 1 }], null, T0 + 1);
  assert.equal(r.total, -450);
  assert.equal(C.findOrder(s, o.id).refundedTotal, 450);
  assert.throws(() => C.refundOrder(s, o.id, [{ lineId: o.lines[0].id, qty: 2 }], null, T0 + 2), /Te veel/);
  const rep = C.report(s, { from: T0 - 1000, to: T0 + 5000 });
  assert.equal(rep.count, 1);
  assert.equal(rep.salesTotal, 1120);
  assert.equal(rep.refunds, 450);
  assert.equal(rep.net, 670);
  assert.equal(rep.items['Broodje kip'].qty, 1);
});

test('rapport per dag/uur/medewerker en annuleren telt niet mee', () => {
  const s = fresh();
  const a = C.createOrder(s, { lines: [cartLine(s, 'it_kip')], payments: pay(500), employeeId: 'emp_owner' }, T0);
  const b = C.createOrder(s, { lines: [cartLine(s, 'it_kaas')], payments: pay(500), employeeId: 'emp_owner' }, T0 + 1);
  C.cancelOrder(s, b.id, null, T0 + 2);
  const rep = C.report(s, { from: T0 - 1, to: T0 + 100 });
  assert.equal(rep.count, 1);
  assert.equal(rep.net, 450);
  assert.equal(rep.hours[12].count, 1);
  assert.equal(rep.employees.emp_owner.total, 450);
  assert.equal(rep.payments['Contant'].total, 450); // wisselgeld verrekend
  assert.ok(a);
});

test('klokken en kasdienst', () => {
  const s = fresh();
  C.clockIn(s, 'emp_owner', T0);
  assert.throws(() => C.clockIn(s, 'emp_owner', T0 + 1));
  C.clockOut(s, 'emp_owner', T0 + 2 * 3600000);
  assert.equal(C.hoursWorked(s, 'emp_owner', T0 - 1, T0 + 10), 2);
  const sh = C.openShift(s, 'store_main', 'emp_owner', 10000, T0);
  C.createOrder(s, { lines: [cartLine(s, 'it_kip')], payments: pay(1000) }, T0 + 1000);   // 4,50 netto contant
  sh.moves.push({ type: 'out', amount: 500, note: 'Boodschappen' });
  const sum = C.shiftSummary(s, sh, T0 + 5000);
  assert.equal(sum.cashSales, 450);
  assert.equal(sum.expected, 10000 + 450 - 500);
  const closed = C.closeShift(s, sh.id, 9950, T0 + 6000);
  assert.equal(closed.difference, 0);
});

test('keuken-totaal trekt geretourneerde stuks af', () => {
  const s = fresh();
  const o = C.createOrder(s, { lines: [cartLine(s, 'it_kip', 3)], payments: pay(2000) }, T0);
  C.refundOrder(s, o.id, [{ lineId: o.lines[0].id, qty: 1 }], null, T0 + 1);
  assert.equal(C.aggregateOpen(s, 'store_main', ['new'], T0 + 2)[0].qty, 2);
});

test('Code 128 geeft geldige streepjescode', () => {
  const w = C.code128('BR-001');
  assert.equal(w.length, 6 * 8 + 7);                 // start + 6 tekens + controle + stop
  assert.equal(w.reduce((a, b) => a + b, 0), 11 * 8 + 13);
  assert.match(C.code128Svg('123'), /<svg/);
});

test('standaardinstellingen: Veldman-gegevens, bon-onderdelen en openingstijden', () => {
  const s = C.defaultSettings();
  assert.equal(s.storeName, 'Poeliersbedrijf Veldman');
  assert.equal(s.ownerName, 'Henri Veldman');
  assert.equal(s.phone, '+31 6 20074433');
  assert.equal(s.openingHours.length, 7);
  const h = Object.fromEntries(s.openingHours.map((x) => [x.day, x.open ? x.from + '-' + x.to : 'gesloten']));
  assert.deepEqual(h, { Maandag: '09:00-17:00', Dinsdag: '09:00-17:00', Woensdag: '07:00-20:00', Donderdag: '07:00-20:00', Vrijdag: '07:00-20:00', Zaterdag: '07:00-20:00', Zondag: 'gesloten' });
  assert.ok(s.showBillLogo && s.showWatermark && s.showOwner && s.showContact && s.showHours);
  assert.ok(s.watermarkOpacity > 0 && s.watermarkOpacity <= 100);
  // elke aanroep geeft een eigen kopie, zodat wijzigen de standaard niet aantast
  s.openingHours[0].open = false;
  assert.equal(C.defaultSettings().openingHours[0].open, true);
});

test('postcode en adresregels (Nederland)', () => {
  assert.equal(C.normPostcode('1234ab'), '1234 AB');
  assert.equal(C.normPostcode(' 1234  AB '.trim().replace(/\s+/, ' ')), '1234 AB');
  assert.equal(C.normPostcode('0123 AB'), '');
  assert.equal(C.normPostcode('12345'), '');
  assert.equal(C.normPostcode('b-1000', 'België'), 'B-1000');
  assert.equal(C.normPostcode('', 'Nederland'), '');
  assert.deepEqual(C.addressLines({ address: 'Dorpsstraat 1', postcode: '1234 AB', city: 'Ede', province: 'Gelderland', country: 'Nederland' }), ['Dorpsstraat 1', '1234 AB Ede', 'Gelderland']);
  assert.deepEqual(C.addressLines({ address: 'Rue 2', postcode: '1000', city: 'Brussel', country: 'België' }), ['Rue 2', '1000 Brussel', 'België']);
});

test('eetgelegenheid: staat op de bestelling; bezorgen vereist klant en bewaart adres', () => {
  const s = C.createState(); C.seedDemo(s);
  const it = s.items[0];
  const line = { itemId: it.id, variantId: '', name: it.name, mods: [], note: '', qty: 1, unitPrice: 450, taxId: it.taxId };
  const base = { storeId: s.stores[0].id, lines: [line], payments: pay(450) };
  const o1 = C.createOrder(s, Object.assign({}, base, { diningId: 'dinein' }));
  assert.equal(o1.dining, 'Ter plekke nuttigen'); assert.equal(o1.delivery, null);
  assert.equal(C.createOrder(s, base).dining, '');
  assert.throws(() => C.createOrder(s, Object.assign({}, base, { diningId: 'delivery' })), /klant/);
  s.customers.push({ id: 'cu1', name: 'Piet', phone: '0612345678', address: 'Dorpsstraat 1', postcode: '1234 AB', city: 'Ede', country: 'Nederland', points: 0 });
  const o3 = C.createOrder(s, Object.assign({}, base, { diningId: 'delivery', customerId: 'cu1' }));
  assert.equal(o3.dining, 'Bezorgen'); assert.deepEqual(o3.delivery.lines, ['Dorpsstraat 1', '1234 AB Ede']);
  s.settings.features.dining = false;
  assert.equal(C.createOrder(s, Object.assign({}, base, { diningId: 'dinein' })).dining, '');
});

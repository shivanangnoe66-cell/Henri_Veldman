/* Bonnen, keukenbonnen, etiketten en delen. Gebruikt de browser-printdialoog (werkt met elke bonprinter).
   Logo, watermerk, naam, contactgegevens en openingstijden komen uit de instellingen (door de eigenaar aan te passen). */
window.Print = (function () {
  'use strict';
  const { esc, money, fmtDT, $ } = UI;
  const S = () => Store.state;
  const cfg = () => Store.state.settings;

  const empName = (id) => { const e = S().employees.find((x) => x.id === id); return e ? e.name : ''; };
  const hr = '<div class="hr"></div>';
  const bars = (text) => Core.code128Svg(text, { module: 2, height: 50 }).replace('<svg ', '<svg preserveAspectRatio="none" ');
  const nl2br = (t) => esc(t).replace(/\n/g, '<br>');

  /** Watermerk achter de hele bon (aan/uit, dekking en grootte instelbaar). */
  const wm = () => (cfg().showWatermark && cfg().watermark ? `<div class="wm"><img src="${esc(cfg().watermark)}" alt=""></div>` : '');
  const slipStyle = () => `style="--wmo:${(cfg().watermarkOpacity == null ? 12 : cfg().watermarkOpacity) / 100};--wms:${cfg().watermarkSize || 70}%"`;

  function logoHtml() {
    const s = cfg(), src = s.billLogo || s.logo;
    return s.showBillLogo && src ? `<img class="blogo" src="${esc(src)}" alt="" style="width:${s.billLogoSize || 28}mm">` : '';
  }
  /** Kop van de klantbon: logo, naam, slogan, adres, eigenaar en telefoon. */
  function headerHtml(storeId) {
    const s = cfg(), store = S().stores.find((x) => x.id === storeId);
    return `<div class="c">${logoHtml()}<b class="store">${esc(s.storeName)}</b>
      ${s.tagline ? `<div class="small"><i>${esc(s.tagline)}</i></div>` : ''}
      ${store && S().stores.length > 1 ? `<div>${esc(store.name)}</div>` : ''}
      ${Core.addressLines(s).map((l) => `<div>${esc(l)}</div>`).join('')}
      ${s.showOwner && s.ownerName ? `<div class="owner">${esc(s.ownerName)}</div>` : ''}
      ${s.showContact && s.phone ? `<div>Tel. ${esc(s.phone)}</div>` : ''}${s.showContact && s.email ? `<div>${esc(s.email)}</div>` : ''}
      ${s.vatNumber ? `<div>BTW-nr ${esc(s.vatNumber)}</div>` : ''}
      ${s.receiptHeader ? `<div>${nl2br(s.receiptHeader)}</div>` : ''}</div>`;
  }
  function hoursHtml() {
    const s = cfg(); if (!s.showHours || !(s.openingHours || []).length) return '';
    return `${hr}<div class="c small"><b>Openingstijden</b></div>${s.openingHours.map((h) =>
      `<div class="line sm"><span>${esc(h.day)}</span><span>${h.open && h.from ? esc(h.from) + ' - ' + esc(h.to) : 'Gesloten'}</span></div>`).join('')}`;
  }

  /** Eetgelegenheid (ter plekke / meenemen / bezorgen) en bezorgadres. */
  function diningHtml(o) {
    if (!o.dining) return '';
    const d = o.delivery;
    return `<div class="c dine">${esc(o.dining.toUpperCase())}</div>${d ? `<div class="c small"><b>${esc(d.name)}</b>${d.phone ? ' · ' + esc(d.phone) : ''}${(d.lines || []).map((l) => '<br>' + esc(l)).join('')}</div>` : ''}`;
  }

  function lineHtml(l, { big = false } = {}) {
    const mods = (l.mods || []).map((m) => `<div class="sub">+ ${esc(m.name)}${m.price ? ' (' + (m.price > 0 ? '+' : '') + money(m.price) + ')' : ''}</div>`).join('');
    const note = l.note ? `<div class="sub">» ${esc(l.note)}</div>` : '';
    const name = esc(l.name) + (l.variantName ? ' – ' + esc(l.variantName) : '');
    if (big) return `<div class="kline"><b class="q">${l.qty}×</b> <span>${name}</span>${mods}${note}</div>`;
    return `<div class="line"><span class="n">${l.qty} × ${name}</span><span class="p">${money(l.gross)}</span></div>${mods}${note}`;
  }

  /** Klantbon: logo en gegevens bovenaan, groot afhaalnummer, bondetails, openingstijden, watermerk. */
  function customerSlip(o) {
    const s = cfg();
    const refund = o.type === 'refund';
    const pay = Core.paymentNet(o).map((p) => `<div class="line"><span>${esc(p.name)}</span><span>${money(p.amount)}</span></div>`).join('');
    const tax = (o.breakdown || []).map((b) => `<div class="line sm"><span>${b.rate}% BTW over ${money(b.base)}</span><span>${money(b.tax)}</span></div>`).join('');
    const cu = o.customerId && S().customers.find((c) => c.id === o.customerId);
    return `<section class="slip" ${slipStyle()}>${wm()}
      ${headerHtml(o.storeId)}
      ${hr}
      ${refund ? `<div class="c"><b class="tag">RETOUR</b></div>` : `<div class="c small">UW NUMMER</div><div class="c bignum">${o.number}</div>`}
      <div class="c small">Bonnummer <b>${esc(o.receiptNo)}</b></div>
      <div class="c small">${fmtDT(o.createdAt)}${empName(o.employeeId) ? ' · ' + esc(empName(o.employeeId)) : ''}</div>
      ${diningHtml(o)}
      ${hr}
      ${o.lines.map((l) => lineHtml(l)).join('')}
      ${hr}
      ${o.discountAmount || o.redeemCents ? `<div class="line"><span>Subtotaal</span><span>${money(o.gross)}</span></div>
        ${o.discountAmount ? `<div class="line"><span>Korting${o.discount && o.discount.type === 'percent' ? ' ' + o.discount.value + '%' : ''}</span><span>-${money(o.discountAmount)}</span></div>` : ''}
        ${o.redeemCents ? `<div class="line"><span>Spaarpunten (${o.redeemPoints})</span><span>-${money(o.redeemCents)}</span></div>` : ''}` : ''}
      <div class="line tot"><span>TOTAAL</span><span>${money(o.total)}</span></div>
      ${tax}${hr}
      ${pay}${o.change ? `<div class="line"><span>Wisselgeld</span><span>${money(o.change)}</span></div>` : ''}
      ${cu ? `${hr}<div class="c small">Klant: ${esc(cu.name)}${o.pointsEarned ? ' · +' + o.pointsEarned + ' punten' : ''} · saldo ${cu.points || 0} punten</div>` : ''}
      ${hr}
      ${refund ? '' : `<div class="c small">Roep-nummer <b>${o.number}</b> – we roepen uw nummer af zodra uw bestelling klaar is.</div>`}
      ${hoursHtml()}
      <div class="bc">${bars(o.receiptNo)}</div>
      ${s.receiptFooter ? `<div class="c">${nl2br(s.receiptFooter)}</div>` : ''}
    </section>`;
  }

  /** Verkoper-/keukenbon: zelfde nummer, grote regels, ook met watermerk. */
  function sellerSlip(o) {
    return `<section class="slip seller" ${slipStyle()}>${wm()}
      <div class="c small">${esc(cfg().storeName)} · VERKOPER / KEUKEN</div>
      <div class="c bignum">${o.number}</div>
      <div class="c small">Bonnummer <b>${esc(o.receiptNo)}</b></div>
      <div class="c small">${fmtDT(o.createdAt)}${empName(o.employeeId) ? ' · ' + esc(empName(o.employeeId)) : ''}${o.customerName ? ' · ' + esc(o.customerName) : ''}</div>
      ${diningHtml(o)}
      ${hr}
      ${o.lines.map((l) => lineHtml(l, { big: true })).join('')}
      ${o.note ? `${hr}<div class="kline">» ${esc(o.note)}</div>` : ''}
      ${hr}
      <div class="line"><span>Totaal</span><span>${money(o.total)}</span></div>
      <div class="c small">Roep nummer <b>${o.number}</b> af als de bestelling klaar is.</div>
      <div class="cut">${UI.icon('content_cut')} - - - - - - - - - - - - - - - - - -</div>
    </section>`;
  }

  /** Bestandsnaam van de bon als PDF: "Bon <bedrijfsnaam> <datum> <tijd> <bonnummer>", bijv. "Bon Poeliersbedrijf Veldman 24-12-2026 18.45 A-261224-0001". */
  function docName(label, ts, extra) {
    const d = new Date(ts || Date.now()), p = (n) => String(n).padStart(2, '0');
    const name = [label, cfg().storeName, p(d.getDate()) + '-' + p(d.getMonth() + 1) + '-' + d.getFullYear(), p(d.getHours()) + '.' + p(d.getMinutes()), extra].filter(Boolean).join(' ');
    return name.replace(/[\\/:*?"<>|]+/g, '-');
  }

  let baseTitle = null;
  function run(html, cls = '', title = '') {
    let root = $('#printRoot');
    if (!root) { root = document.createElement('div'); root.id = 'printRoot'; document.body.appendChild(root); }
    root.className = 'w' + (cfg().receiptWidth || 80) + ' ' + cls;
    root.innerHTML = html;
    title = title || docName('Bon');
    // Op Android blijft de bon staan: het printvenster tekent de pagina's pas als je op "PDF opslaan" tikt.
    // Wordt de bon eerder gewist (bij 'afterprint'), dan is de PDF blanco. De volgende afdruk overschrijft hem toch.
    const androidBridge = Platform.isAndroid && window.AndroidPrint;
    if (!androidBridge) {
      // Browser en bureaublad: de documenttitel is de standaard bestandsnaam bij "Opslaan als PDF".
      if (baseTitle === null) baseTitle = document.title;
      document.title = title;
      const clean = () => { root.innerHTML = ''; if (baseTitle !== null) { document.title = baseTitle; baseTitle = null; } window.removeEventListener('afterprint', clean); };
      window.addEventListener('afterprint', clean);
    }
    setTimeout(() => Platform.print(title), 80);
  }

  /** which: 'both' | 'customer' | 'seller' */
  function order(o, which = 'both') {
    const parts = [];
    if (which === 'both' || which === 'customer') parts.push(customerSlip(o));
    if (which === 'seller' || (which === 'both' && cfg().printKitchen !== false)) parts.push(sellerSlip(o));
    run(parts.join(''), '', docName('Bon', o.createdAt, o.receiptNo));
  }

  function labels(entries) {
    const html = entries.flatMap((e) => Array.from({ length: Math.max(1, e.qty || 1) }, () =>
      `<div class="label"><b>${esc(e.name)}</b><div>${money(e.price)}</div>${e.code ? `<div class="bc">${bars(e.code)}</div><small>${esc(e.code)}</small>` : ''}</div>`)).join('');
    run(`<div class="labels">${html}</div>`, 'labelsheet', docName('Etiketten'));
  }

  function reportSlip(title, rows) {
    const s = cfg();
    run(`<section class="slip" ${slipStyle()}>${wm()}<div class="c">${logoHtml()}<b class="store">${esc(s.storeName)}</b></div><div class="c"><b>${esc(title)}</b></div><div class="c small">${fmtDT(Date.now())}</div>${hr}
      ${rows.map(([a, b]) => b === undefined ? `<div class="c"><b>${esc(a)}</b></div>` : `<div class="line"><span>${esc(a)}</span><span>${esc(b)}</span></div>`).join('')}</section>`, '', docName(title));
  }

  /* ---- digitale bon ---- */
  function text(o) {
    const s = cfg(), w = 34;
    const row = (a, b) => (a.length + b.length >= w ? a + ' ' + b : a + ' '.repeat(w - a.length - b.length) + b);
    const L = [s.storeName, s.tagline || '', ...Core.addressLines(s), s.showOwner && s.ownerName ? s.ownerName : '', s.showContact && s.phone ? 'Tel. ' + s.phone : '', '',
      o.type === 'refund' ? 'RETOUR ' + o.receiptNo : 'Bestelnummer: ' + o.number, 'Bonnummer: ' + o.receiptNo, fmtDT(o.createdAt), ...(o.dining ? [o.dining] : []), ...(o.delivery ? [o.delivery.name + (o.delivery.phone ? ' ' + o.delivery.phone : ''), ...o.delivery.lines] : []), '-'.repeat(w)];
    o.lines.forEach((l) => { L.push(row(l.qty + ' x ' + l.name + (l.variantName ? ' ' + l.variantName : ''), money(l.gross))); (l.mods || []).forEach((m) => L.push('   + ' + m.name)); if (l.note) L.push('   » ' + l.note); });
    L.push('-'.repeat(w));
    if (o.discountAmount) L.push(row('Korting', '-' + money(o.discountAmount)));
    if (o.redeemCents) L.push(row('Spaarpunten', '-' + money(o.redeemCents)));
    L.push(row('TOTAAL', money(o.total)));
    (o.breakdown || []).forEach((b) => L.push(row(b.rate + '% BTW', money(b.tax))));
    o.payments.forEach((p) => L.push(row(p.name, money(p.amount))));
    if (o.change) L.push(row('Wisselgeld', money(o.change)));
    if (s.showHours && (s.openingHours || []).length) { L.push('', 'Openingstijden'); s.openingHours.forEach((h) => L.push(row(h.day, h.open && h.from ? h.from + ' - ' + h.to : 'Gesloten'))); }
    if (s.receiptFooter) L.push('', s.receiptFooter);
    return L.filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n').replace(/^\n+/, '');
  }
  function mailto(o, to = '') {
    const s = cfg();
    return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent('Uw bon van ' + s.storeName + ' (' + o.receiptNo + ') ' + UI.fmtDate(o.createdAt))}&body=${encodeURIComponent(text(o))}`;
  }
  async function share(o) {
    if (navigator.share) { try { await navigator.share({ title: docName('Bon', o.createdAt, o.receiptNo), text: text(o) }); return true; } catch (e) { return false; } }
    UI.download(docName('Bon', o.createdAt, o.receiptNo) + '.txt', text(o)); return true;
  }

  /** Voorbeeld met nepgegevens, zodat de eigenaar direct ziet hoe de bon eruitziet. */
  function sampleOrder() {
    const now = Date.now(), total = 1220, tax = Math.round((total * 9) / 109);
    return { id: 'sample', type: 'sale', number: 12, receiptNo: 'A-' + new Date(now).toISOString().slice(2, 10).replace(/-/g, '') + '-0012', storeId: S().stores[0].id, createdAt: now, employeeId: null,
      lines: [{ id: 'a', qty: 2, name: 'Broodje kip', variantName: 'Wit', mods: [{ name: 'Extra saus', price: 50 }], note: 'zonder ui', gross: 1000 }, { id: 'b', qty: 1, name: 'Cola', variantName: '', mods: [], note: '', gross: 220 }],
      gross: total, discountAmount: 0, redeemCents: 0, total, tax, breakdown: [{ rate: 9, base: total - tax, tax }], payments: [{ name: 'Contant', type: 'cash', amount: 1500 }], change: 280, customerId: null };
  }
  /** overrides = nog niet opgeslagen instellingen; worden alleen tijdelijk gebruikt om het voorbeeld te maken. */
  function preview(overrides = {}) {
    const s = cfg(), backup = {};
    Object.keys(overrides).forEach((k) => { backup[k] = s[k]; s[k] = overrides[k]; });
    let html;
    try { const o = sampleOrder(); html = `<div class="slip-preview">${customerSlip(o)}${sellerSlip(o)}</div>`; }
    finally { Object.keys(backup).forEach((k) => { s[k] = backup[k]; }); }
    UI.modal({ title: 'Voorbeeld van de bon', wide: true, body: html + '<p class="mute">Links de klantbon, rechts de verkopersbon. Het watermerk staat op beide bonnen.</p>', buttons: [{ label: 'Sluiten', cls: 'primary' }] });
  }

  return { preview, order, customerSlip, sellerSlip, labels, reportSlip, text, mailto, share, run, bars };
})();

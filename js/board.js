/* Bestelbord: bestellingen per status, "te maken"-samenvatting en afroepen.
   Wordt gebruikt door de kassa-app (tab Bestellingen) én het keukenscherm. */
window.Board = (function () {
  'use strict';
  const { esc, ago, fmtTime, money, icon: I } = UI;
  let refresh = () => {};
  let opts = { full: true, speakLocal: false, employeeId: () => null };

  const store = () => Store.state.stores.find((s) => s.id === (localStorage.getItem('gratispos.store') || '')) || Store.state.stores[0];
  const sid = () => store().id;

  function itemsHtml(o) {
    return o.lines.filter((l) => l.qty - (l.refundedQty || 0) > 0).map((l) => `<div><b>${l.qty - (l.refundedQty || 0)}×</b> ${esc(l.name)}${l.variantName ? ' – ' + esc(l.variantName) : ''}</div>`
      + (l.mods || []).map((m) => `<div class="sub">+ ${esc(m.name)}</div>`).join('') + (l.note ? `<div class="sub">» ${esc(l.note)}</div>` : '')).join('');
  }

  const diningIcon = (o) => ({ dinein: 'restaurant', takeaway: 'takeout_dining', delivery: 'delivery_dining' }[o.diningId] || 'restaurant');

  function card(o, { full = true } = {}) {
    const late = Date.now() - o.createdAt > 10 * 60000 && o.status !== 'ready';
    const btn = (act, label, cls = '') => `<button class="btn small ${cls}" data-act="${act}" data-id="${o.id}">${label}</button>`;
    let main = '';
    if (o.status === 'new') main = btn('o-start', I('play_arrow') + 'Start') + btn('o-call', I('check') + 'Klaar &amp; roep af', 'primary');
    else if (o.status === 'preparing') main = btn('o-call', I('check') + 'Klaar &amp; roep af', 'primary');
    else main = btn('o-call', I('notifications_active') + 'Roep opnieuw af') + btn('o-done', 'Afgehaald' + I('check', 'after'), 'primary');
    const extra = full ? btn('o-print', I('print')) + btn('o-cancel', I('close'), 'danger') : '';
    return `<div class="ocard ${o.status} ${late ? 'late' : ''}">
      <div class="row"><span class="num">${o.number}</span><div class="grow"><small>${esc(o.receiptNo)}${o.customerName ? ' · ' + esc(o.customerName) : ''}</small><br><small>${fmtTime(o.createdAt)} · ${ago(o.createdAt)}${o.calls ? ' · ' + o.calls + '× afgeroepen' : ''}</small>${o.dining ? `<br><span class="badge dine-b">${I(diningIcon(o))}${esc(o.dining)}</span>` : ''}</div>
      ${full ? `<b>${money(o.total)}</b>` : ''}</div>
      <div class="items">${o.delivery ? `<div class="sub">${esc(o.delivery.name)}${o.delivery.phone ? ' · ' + esc(o.delivery.phone) : ''}${(o.delivery.lines || []).map((l) => ' · ' + esc(l)).join('')}</div>` : ''}${itemsHtml(o)}${o.note ? `<div class="sub">» ${esc(o.note)}</div>` : ''}</div>
      <div class="row wrap">${main}<span class="grow"></span>${extra}</div></div>`;
  }

  function summaryHtml(storeId) {
    const agg = Core.aggregateOpen(Store.state, storeId, ['new', 'preparing']);
    if (!agg.length) return '';
    return `<div class="summary"><h3>Nog te maken (totaal)</h3><div class="it">${agg.map((a) =>
      `<div><b>${a.qty}×</b>${esc(a.name)}${a.variantName ? ' – ' + esc(a.variantName) : ''}${(a.mods || []).length ? ' + ' + a.mods.map((m) => esc(m.name)).join(', ') : ''}<small>bon ${a.numbers.join(', ')}</small></div>`).join('')}</div></div>`;
  }

  function boardHtml(storeId, { full = true, columns = ['new', 'preparing', 'ready'] } = {}) {
    const act = Core.activeOrders(Store.state, storeId).sort((a, b) => a.createdAt - b.createdAt);
    const names = { new: 'Nieuw', preparing: 'In bereiding', ready: 'Klaar – wacht op klant' };
    return summaryHtml(storeId) + `<div class="board" style="${columns.length === 2 ? 'grid-template-columns:repeat(2,1fr)' : ''}">${columns.map((st) => {
      const list = act.filter((o) => o.status === st);
      return `<div class="col"><h3>${names[st]} <span class="badge">${list.length}</span></h3>${list.map((o) => card(o, { full })).join('') || '<div class="empty">–</div>'}</div>`;
    }).join('')}</div>`;
  }

  async function doCall(id) {
    const o = Store.tx(['orders', 'lastCall'], (s) => Core.callOrder(s, id));
    UI.toast('Nummer ' + o.number + ' afgeroepen');
    if (opts.speakLocal && Store.state.settings.speakOnPos) Speech.announce(o.number, { voice: Store.state.settings.speak });
    refresh();
  }

  function init(refreshFn, options = {}) {
    refresh = refreshFn; opts = Object.assign(opts, options);
    UI.act('o-start', (el) => { Store.tx(['orders'], (s) => Core.setStatus(s, el.dataset.id, 'preparing')); refresh(); });
    UI.act('o-call', (el) => doCall(el.dataset.id));
    UI.act('o-done', (el) => { Store.tx(['orders'], (s) => Core.setStatus(s, el.dataset.id, 'done')); refresh(); });
    UI.act('o-print', (el) => Print.order(Core.findOrder(Store.state, el.dataset.id), 'both'));
    UI.act('o-cancel', async (el) => {
      const o = Core.findOrder(Store.state, el.dataset.id);
      if (!(await UI.confirm('Bestelling ' + o.number + ' annuleren? De betaling wordt teruggeboekt en de voorraad hersteld.', { ok: 'Ja, annuleren', danger: true }))) return;
      Store.tx(['orders', 'stock', 'stockMoves', 'customers'], (s) => Core.cancelOrder(s, o.id, opts.employeeId()));
      UI.toast('Bestelling geannuleerd'); refresh();
    });
  }

  return { init, card, boardHtml, summaryHtml, doCall, sid, store };
})();

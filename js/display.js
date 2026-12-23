/* Extra schermen: afroepscherm voor klanten, keukenscherm en klantscherm. */
(async function () {
  'use strict';
  const { esc, $, money } = UI;
  const view = new URLSearchParams(location.search).get('view') || 'pickup';
  const root = $('#screen');
  /* Mobiele app (Android/iOS): dit scherm opent in hetzelfde venster, dus een knop om terug naar de kassa te gaan. */
  if (Platform.isMobileApp) {
    const back = document.createElement('button');
    back.className = 'backbtn'; back.type = 'button'; back.setAttribute('aria-label', 'Terug naar de kassa'); back.innerHTML = UI.icon('arrow_back');
    back.addEventListener('click', () => { location.href = 'index.html#/pos'; });
    document.body.appendChild(back);
  }
  const readonly = view !== 'kitchen';
  await Store.init({ readonly });
  const S = () => Store.state, cfg = () => Store.state.settings;
  document.body.dataset.theme = view === 'kitchen' ? cfg().theme : 'dark';
  const logo = (cls) => (cfg().logo ? `<img class="${cls}" src="${esc(cfg().logo)}" alt="">` : '');
  const short = (d) => d.slice(0, 2);
  const hoursLine = () => (cfg().openingHours || []).map((h) => `<span><b>${esc(short(h.day))}</b> ${h.open && h.from ? esc(h.from) + '–' + esc(h.to) : 'gesloten'}</span>`).join(' · ');
  const storeParam = new URLSearchParams(location.search).get('store');
  const sid = () => (S().stores.some((s) => s.id === storeParam) ? storeParam : (S().stores.some((s) => s.id === localStorage.getItem('gratispos.store')) ? localStorage.getItem('gratispos.store') : S().stores[0].id));

  /* ---------- Afroepscherm ---------- */
  if (view === 'pickup') {
    document.title = 'Afroepscherm';
    let seen = (S().lastCall && S().lastCall.seq) || 0, queue = [], busy = false, flashNum = null, flashUntil = 0;
    const paint = () => {
      const act = Core.activeOrders(S(), sid());
      const wait = act.filter((o) => o.status === 'new' || o.status === 'preparing').sort((a, b) => a.createdAt - b.createdAt);
      const ready = act.filter((o) => o.status === 'ready').sort((a, b) => (a.readyAt || 0) - (b.readyAt || 0));
      root.innerHTML = `<div class="pk"><header><div class="who">${logo('')}<h1>${esc(cfg().storeName)}</h1></div><span class="clock" id="clk"></span></header>
        <div class="cols"><section class="wait"><h2>In bereiding</h2><div class="nums">${wait.map((o) => `<span>${o.number}</span>`).join('') || '<em>–</em>'}</div></section>
        <section class="ready"><h2>Klaar – kom ophalen!</h2><div class="nums">${ready.map((o) => `<span class="${o.number === flashNum && Date.now() < flashUntil ? 'flash' : ''}">${o.number}</span>`).join('') || '<em>–</em>'}</div></section></div>
        ${Speech.isUnlocked() ? '' : '<button id="unlock" class="unlock">' + UI.icon('volume_up') + 'Tik hier om geluid en stem te activeren</button>'}
        <footer>${cfg().showHours ? `<span>${hoursLine()}</span>` : '<span></span>'}${cfg().phone ? `<span>${UI.icon('phone')}${esc(cfg().phone)}</span>` : ''}</footer>
        <div id="announce" class="announce hidden"></div></div>`;
      const u = $('#unlock'); if (u) u.onclick = () => { Speech.unlock(); Speech.chime(); u.remove(); };
      tick();
    };
    const tick = () => { const c = $('#clk'); if (c) c.textContent = new Date().toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }); };
    async function run() {
      if (busy) return; busy = true;
      while (queue.length) {
        const c = queue.shift(); flashNum = c.number; flashUntil = Date.now() + 20000; paint();
        const a = $('#announce'); a.innerHTML = `<small>Nummer</small><b>${c.number}</b><span>Uw bestelling is klaar</span>`; a.classList.remove('hidden');
        const started = Date.now();
        if (Speech.isUnlocked()) await Speech.announce(c.number, { voice: cfg().speak });
        await new Promise((r) => setTimeout(r, Math.max(0, 5000 - (Date.now() - started))));
        a.classList.add('hidden');
      }
      busy = false; paint();
    }
    Store.on(() => {
      const lc = S().lastCall;
      if (lc && lc.seq > seen && lc.storeId === sid()) { seen = lc.seq; queue.push(lc); run(); } else if (lc && lc.seq > seen) seen = lc.seq;
      if (!busy) paint();
    });
    setInterval(tick, 10000);
    paint();
  }

  /* ---------- Keukenscherm ---------- */
  if (view === 'kitchen') {
    document.title = 'Keukenscherm';
    let known = Core.activeOrders(S(), sid()).length;
    const paint = () => { root.innerHTML = `<div class="kd"><div class="page-head"><h2>${logo('')} ${esc(cfg().storeName)} – Keuken</h2></div>${Board.boardHtml(sid(), { full: false })}</div>`; };
    Board.init(paint, { full: false, speakLocal: false, employeeId: () => null });
    Store.on(() => { const n = Core.activeOrders(S(), sid()).filter((o) => o.status === 'new').length; if (n > known && Speech.isUnlocked()) Speech.chime(); known = n; if (!UI.modalOpen()) paint(); });
    document.addEventListener('pointerdown', () => Speech.unlock(), { once: true });
    setInterval(() => { if (!UI.modalOpen()) paint(); }, 15000);
    paint();
  }

  /* ---------- Klantscherm ---------- */
  if (view === 'customer') {
    document.title = 'Klantscherm';
    let cart = Store.getCart(), paidTimer = null;
    const paint = () => {
      const c = cart;
      if (c && c.phase === 'paid') {
        root.innerHTML = `<div class="cd center">${logo('cdlogo')}<h1>Bedankt!</h1><p>Uw nummer</p><div class="bigno">${c.number}</div><p>Totaal ${money(c.paidTotal)}${c.change ? ' · wisselgeld ' + money(c.change) : ''}</p><p class="mute">Kijk op het afroepscherm – wij roepen uw nummer af.</p></div>`;
        return;
      }
      if (!c || !c.lines || !c.lines.length) { root.innerHTML = `<div class="cd center">${logo('cdlogo')}<h1>Welkom bij ${esc(cfg().storeName)}</h1><p class="mute">${esc(cfg().tagline || 'Fijn dat u er bent!')}</p></div>`; return; }
      root.innerHTML = `<div class="cd"><h2>Uw bestelling</h2><table>${c.lines.map((l) => `<tr><td>${l.qty}× ${esc(l.name)}${l.variantName ? ' – ' + esc(l.variantName) : ''}<br><small>${(l.mods || []).map((m) => '+ ' + esc(m.name)).join(', ')}</small></td><td class="num">${money(l.unitPrice * l.qty)}</td></tr>`).join('')}</table>
        ${c.discount ? `<div class="line"><span>Korting</span><span>−${money(c.discount)}</span></div>` : ''}<div class="total"><span>Totaal</span><span>${money(c.total)}</span></div></div>`;
    };
    Store.onCart((c) => { cart = c; paint(); });
    Store.on(() => paint());
    paint();
  }
})();

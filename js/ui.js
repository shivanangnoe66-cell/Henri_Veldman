/* UI-hulpjes: HTML-escape, modals, toasts, formulieren, actie-delegatie. */
window.UI = (function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const money = (c) => Core.fmtMoney(c, (window.Store && Store.state ? Store.state.settings.currency : 'EUR'));
  const pad = (n) => String(n).padStart(2, '0');
  const fmtDate = (ts) => { const d = new Date(ts); return pad(d.getDate()) + '-' + pad(d.getMonth() + 1) + '-' + d.getFullYear(); };
  const fmtTime = (ts) => { const d = new Date(ts); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const fmtDT = (ts) => fmtDate(ts) + ' ' + fmtTime(ts);
  const inputDate = (ts) => { const d = new Date(ts); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const fromInputDate = (s, end) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, end ? 23 : 0, end ? 59 : 0, end ? 59 : 0, end ? 999 : 0).getTime(); };
  /** Material Icons (zelfde iconenset als Angular Material's <mat-icon>). */
  const icon = (name, cls = '') => `<span class="ic ${cls}" aria-hidden="true">${name}</span>`;
  const ago = (ts) => { const m = Math.floor((Date.now() - ts) / 60000); return m < 1 ? 'zojuist' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' u ' + (m % 60) + ' min'; };

  /* ---- acties (event-delegatie) ---- */
  const acts = {}, inputs = {}, changes = {};
  const act = (name, fn) => { acts[name] = fn; };
  const onInput = (name, fn) => { inputs[name] = fn; };
  const onChange = (name, fn) => { changes[name] = fn; };
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const fn = acts[el.dataset.act];
    if (fn) { e.preventDefault(); try { const r = fn(el, e); if (r && r.catch) r.catch(showErr); } catch (x) { showErr(x); } }
  });
  document.addEventListener('input', (e) => { const el = e.target.closest('[data-input]'); if (el && inputs[el.dataset.input]) inputs[el.dataset.input](el, e); });
  document.addEventListener('change', (e) => { const el = e.target.closest('[data-change]'); if (el && changes[el.dataset.change]) changes[el.dataset.change](el, e); });
  function showErr(x) { console.error(x); toast(x && x.message ? x.message : String(x), 'err'); }

  /* ---- toast ---- */
  function toast(msg, type = 'ok', ms = 3200) {
    let box = $('#toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
    const t = document.createElement('div'); t.className = 'toast ' + type; t.textContent = msg; box.appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
  }

  /* ---- modal ---- */
  const stack = [];
  function modal({ title = '', body = '', buttons = [], wide = false, closable = true, onOpen, cls = '' } = {}) {
    let root = $('#modals');
    if (!root) { root = document.createElement('div'); root.id = 'modals'; document.body.appendChild(root); }
    const wrap = document.createElement('div'); wrap.className = 'modal-back';
    wrap.innerHTML = `<div class="modal ${wide ? 'wide' : ''} ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head"><h3>${esc(title)}</h3>${closable ? `<button class="icon-btn" data-modal-close aria-label="Sluiten">${icon('close')}</button>` : ''}</div>
      <div class="modal-body"></div>
      <div class="modal-foot"></div></div>`;
    const bodyEl = $('.modal-body', wrap);
    if (typeof body === 'string') bodyEl.innerHTML = body; else bodyEl.appendChild(body);
    const foot = $('.modal-foot', wrap);
    const api = { el: wrap, body: bodyEl, close() { wrap.remove(); const i = stack.indexOf(api); if (i >= 0) stack.splice(i, 1); if (api.onClose) api.onClose(); } };
    buttons.forEach((b) => {
      const btn = document.createElement('button'); btn.className = 'btn ' + (b.cls || ''); if (b.html) btn.innerHTML = b.label; else btn.textContent = b.label;
      btn.addEventListener('click', async () => { if (b.onClick) { const r = await b.onClick(api); if (r === false) return; } if (b.close !== false) api.close(); });
      foot.appendChild(btn);
    });
    if (!buttons.length) foot.remove();
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap && closable && !wrap.dataset.sticky) api.close(); });
    $('[data-modal-close]', wrap) && $('[data-modal-close]', wrap).addEventListener('click', () => api.close());
    root.appendChild(wrap); stack.push(api);
    const f = $('input:not([type=hidden]),select,textarea', bodyEl); if (f && !window.matchMedia('(pointer:coarse)').matches) f.focus();
    if (onOpen) onOpen(api);
    return api;
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && stack.length) { const m = stack[stack.length - 1]; if (m.el.querySelector('[data-modal-close]')) m.close(); } });
  const modalOpen = () => stack.length > 0;

  function confirmBox(msg, { ok = 'Ja', cancel = 'Annuleren', danger = false, title = 'Bevestigen' } = {}) {
    return new Promise((res) => {
      let done = false; const fin = (v) => { if (!done) { done = true; res(v); } };
      const m = modal({ title, body: `<p>${esc(msg)}</p>`, buttons: [{ label: cancel, onClick: () => fin(false) }, { label: ok, cls: danger ? 'danger' : 'primary', onClick: () => fin(true) }] });
      m.onClose = () => fin(false);
    });
  }

  /* ---- formulier ---- */
  function rowHtml(cols, vals = {}) {
    return `<div class="row-line">${cols.map((c) => {
      const v = vals[c.name];
      if (c.hidden) return `<input type="hidden" data-col="${c.name}" value="${esc(v == null ? '' : v)}">`;
      if (c.type === 'select') return `<select data-col="${c.name}" style="flex:${c.flex || 2}">${(c.options || []).map((o) => `<option value="${esc(o.v)}" ${String(o.v) === String(v) ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}</select>`;
      const val = c.type === 'money' ? (v == null ? '' : Core.moneyInput(v)) : (v == null ? '' : v);
      return `<input data-col="${c.name}" type="${c.type === 'number' ? 'number' : 'text'}" ${c.type === 'number' ? 'step="any"' : ''} placeholder="${esc(c.label)}" value="${esc(val)}" style="flex:${c.flex || 2}" ${c.type === 'money' ? 'inputmode="decimal"' : ''}>`;
    }).join('')}<button type="button" class="icon-btn" data-row-del title="Verwijderen">${icon('close')}</button></div>`;
  }
  function fieldHtml(f, v) {
    const id = 'f_' + f.name;
    const hint = f.hint ? `<small>${esc(f.hint)}</small>` : '';
    switch (f.type) {
      case 'static': return `<div class="fld full">${f.html}</div>`;
      case 'checkbox': return `<label class="fld chk ${f.full ? 'full' : ''}"><input type="checkbox" name="${f.name}" id="${id}" ${v ? 'checked' : ''}><span>${esc(f.label)}</span>${hint}</label>`;
      case 'select': return `<label class="fld"><span>${esc(f.label)}</span><select name="${f.name}" id="${id}">${(f.options || []).map((o) => `<option value="${esc(o.v)}" ${String(o.v) === String(v) ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}</select>${hint}</label>`;
      case 'textarea': return `<label class="fld full"><span>${esc(f.label)}</span><textarea name="${f.name}" id="${id}" rows="${f.rows || 3}">${esc(v || '')}</textarea>${hint}</label>`;
      case 'rows': return `<div class="fld full"><span>${esc(f.label)}</span><div class="rows" data-rows="${f.name}">${(v || []).map((r) => rowHtml(f.columns, r)).join('')}</div><button type="button" class="btn small" data-row-add="${f.name}">+ ${esc(f.addLabel || 'Toevoegen')}</button>${hint}</div>`;
      case 'color': return `<label class="fld"><span>${esc(f.label)}</span><input type="color" name="${f.name}" id="${id}" value="${esc(v || '#cccccc')}"></label>`;
      default: {
        const t = f.type === 'money' ? 'text' : f.type === 'pin' ? 'password' : (f.type || 'text');
        const val = f.type === 'money' ? (v == null ? '' : Core.moneyInput(v)) : (v == null ? '' : v);
        return `<label class="fld ${f.full ? 'full' : ''}"><span>${esc(f.label)}${f.required ? ' *' : ''}</span><input type="${t}" name="${f.name}" id="${id}" value="${esc(val)}" ${f.type === 'money' ? 'inputmode="decimal"' : ''} ${f.type === 'number' ? 'step="any"' : ''} ${f.required ? 'required' : ''} ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''} ${f.type === 'pin' ? 'inputmode="numeric" autocomplete="off"' : ''}>${hint}</label>`;
      }
    }
  }
  function collect(form, fields) {
    const out = {};
    for (const f of fields) {
      if (f.type === 'static') continue;
      if (f.type === 'rows') {
        out[f.name] = $$(`[data-rows="${f.name}"] .row-line`, form).map((r) => {
          const o = {};
          f.columns.forEach((c) => { const el = $(`[data-col="${c.name}"]`, r); o[c.name] = c.type === 'money' ? Core.parseMoney(el.value) : c.type === 'number' ? (parseFloat(el.value) || 0) : el.value.trim(); });
          return o;
        }).filter((o) => String(o[f.columns[0].name] || '').length);
        continue;
      }
      const el = form.elements[f.name]; if (!el) continue;
      out[f.name] = f.type === 'checkbox' ? el.checked : f.type === 'money' ? Core.parseMoney(el.value) : f.type === 'number' ? (el.value === '' ? 0 : parseFloat(el.value)) : (typeof el.value === 'string' ? el.value.trim() : el.value);
    }
    return out;
  }
  /** Toont een formulier; resolve met waarden of null bij annuleren. */
  function formModal({ title, fields, values = {}, submit = 'Opslaan', wide = false, extraButtons = [], onOpen, validate }) {
    return new Promise((resolve) => {
      let done = false; const fin = (v) => { if (!done) { done = true; resolve(v); } };
      const form = document.createElement('form'); form.className = 'form-grid'; form.noValidate = false;
      form.innerHTML = fields.map((f) => fieldHtml(f, values[f.name])).join('');
      form.addEventListener('click', (e) => {
        const add = e.target.closest('[data-row-add]'); const del = e.target.closest('[data-row-del]');
        if (add) { const f = fields.find((x) => x.name === add.dataset.rowAdd); const box = $(`[data-rows="${f.name}"]`, form); box.insertAdjacentHTML('beforeend', rowHtml(f.columns, f.defaults || {})); const last = box.lastElementChild.querySelector('input'); if (last) last.focus(); }
        if (del) del.closest('.row-line').remove();
      });
      const trySubmit = async (api) => {
        if (!form.reportValidity()) return false;
        const v = collect(form, fields);
        if (validate) { const msg = validate(v); if (msg) { toast(msg, 'err'); return false; } }
        fin(v); return true;
      };
      form.addEventListener('submit', (e) => { e.preventDefault(); });
      const m = modal({
        title, body: form, wide,
        buttons: [...extraButtons.map((b) => ({ label: b.label, cls: b.cls, close: !!b.close, onClick: async (api) => { const r = await b.onClick(collect(form, fields), api); if (r !== false && b.close) fin(null); return r; } })),
          { label: 'Annuleren', onClick: () => { fin(null); } }, { label: submit, cls: 'primary', onClick: async (api) => (await trySubmit(api)) ? true : false }]
      });
      m.onClose = () => fin(null);
      if (onOpen) onOpen(m, form);
    });
  }

  /** Leest een afbeelding, schaalt hem terug (max px) en geeft een data-URL. mono = wit wordt transparant, rest zwart (voor watermerk). */
  function imageFromFile(file, { max = 600, mono = false } = {}) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height);
        if (mono) {
          const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
          for (let i = 0; i < p.length; i += 4) {
            const dark = 255 - (0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]);
            const a = Math.max(0, Math.min(255, ((dark - 25) * 255) / 200));
            p[i] = p[i + 1] = p[i + 2] = 0; p[i + 3] = Math.round((a * p[i + 3]) / 255);
          }
          x.putImageData(d, 0, 0);
        }
        URL.revokeObjectURL(url); resolve(c.toDataURL('image/png'));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Deze afbeelding kon niet worden gelezen.')); };
      img.src = url;
    });
  }

  function download(name, text, type = 'text/plain') {
    Platform.saveFile(name, text, type).then((r) => { if (typeof r === 'string') toast('Opgeslagen: ' + r); }).catch((e) => toast('Opslaan mislukt: ' + (e && e.message || e), 'err'));
  }
  const csv = (rows) => '\ufeff' + rows.map((r) => r.map((c) => { const s = String(c == null ? '' : c); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\r\n');
  const csvMoney = (c) => ((c || 0) / 100).toFixed(2).replace('.', ',');

  return { icon, imageFromFile, esc, $, $$, money, fmtDate, fmtTime, fmtDT, inputDate, fromInputDate, ago, act, onInput, onChange, toast, modal, modalOpen, confirm: confirmBox, formModal, download, csv, csvMoney, showErr };
})();

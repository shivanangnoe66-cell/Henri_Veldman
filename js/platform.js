/* Platform: verschillen tussen "gewone browser" en de Tauri-app (Windows, macOS, Android).
   Alles wat anders gaat in de app (server-adres, bestand opslaan, printen, extra schermen, mail) zit hier,
   zodat de rest van de kassa in de browser en in de app exact dezelfde code gebruikt. */
const Platform = (function () {
  'use strict';
  const T = window.__TAURI__ || null;
  const isTauri = !!(window.__TAURI_INTERNALS__ || T);
  const ua = navigator.userAgent || '';
  const isAndroid = /Android/i.test(ua);
  // iPadOS meldt zich als "Macintosh"; een Mac met aanraakscherm bestaat niet, dus meerdere aanraakpunten = iPad.
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1);
  const isMac = /Macintosh|Mac OS X/i.test(ua) && !isAndroid && !isIOS;
  const isWindows = /Windows/i.test(ua);
  const isMobileApp = isTauri && (isAndroid || isIOS);   // één venster, geen eigen vensters of Rust-printopdracht
  const isDesktopApp = isTauri && !isMobileApp;
  const KEY = 'gratispos.serverUrl';

  /** Leest wat de gebruiker intikte en maakt er een nette server-oorsprong van (http://192.168.1.10:8080). */
  function normalizeUrl(v) {
    let s = String(v || '').trim();
    if (!s) return '';
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'http://' + s;
    const u = new URL(s); // gooit bij onzin
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Gebruik een adres dat begint met http:// of https://');
    return u.origin;
  }
  function getServerUrl() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function setServerUrl(v) {
    const n = normalizeUrl(v);
    try { if (n) localStorage.setItem(KEY, n); else localStorage.removeItem(KEY); } catch (e) { /* */ }
    return n;
  }
  /** Volledige URL naar de kassa-server (in de browser vanaf de server zelf: relatief). */
  const api = (p) => getServerUrl() + p;
  /** In de app of vanuit een bestand (file://) moet het server-adres met de hand worden ingesteld. */
  const needsServerUrl = isTauri || location.protocol === 'file:';
  /** Probeer bij het starten een server te vinden? */
  const wantsServer = () => !!getServerUrl() || (!isTauri && location.protocol.indexOf('http') === 0);
  /** Adres waar andere apparaten de schermen kunnen openen. */
  const publicBase = () => (getServerUrl() ? getServerUrl() + '/' : (isTauri || location.protocol === 'file:' ? '' : location.origin + location.pathname.replace(/[^/]*$/, '')));

  function invoke(cmd, args) {
    const f = (T && T.core && T.core.invoke) || (window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke);
    if (!f) return Promise.reject(new Error('Geen Tauri'));
    return f(cmd, args || {});
  }

  /** Bestand opslaan. In de app: opslaan-dialoog van het systeem; in de browser: gewone download.
      Geeft het pad terug (app), true (browser) of null (geannuleerd). */
  async function saveFile(name, text, type) {
    if (isTauri && T && T.dialog && T.fs) {
      try {
        const ext = (name.split('.').pop() || 'txt').toLowerCase();
        const path = await T.dialog.save({ defaultPath: name, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
        if (!path) return null;
        await T.fs.writeTextFile(path, text);
        return path;
      } catch (e) { console.warn('Opslaan via de app mislukt, val terug op download:', e); }
    }
    const blob = new Blob([text], { type: (type || 'text/plain') + ';charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    return true;
  }

  /** Printdialoog van het systeem. Op het bureaublad van de app via Rust (werkt ook op macOS), anders window.print(). */
  async function print(title) {
    if (isDesktopApp) { try { await invoke('print_page'); return; } catch (e) { console.warn('print_page mislukt, val terug op window.print:', e); } }
    if (isAndroid && window.AndroidPrint) { window.AndroidPrint.print(title || 'Bon'); return; }   // title = naam van de printopdracht = bestandsnaam van de PDF
    window.print();
  }

  /** Extra scherm (afroep/keuken/klant). App op bureaublad: eigen venster; Android: zelfde venster; browser: nieuw tabblad. */
  async function openScreen(view, store) {
    if (isDesktopApp) { try { await invoke('open_screen', { view, store: store || null }); return; } catch (e) { console.warn('Venster openen mislukt:', e); } }
    const url = 'display.html?view=' + encodeURIComponent(view) + (store ? '&store=' + encodeURIComponent(store) : '');
    if (isMobileApp) location.href = url; else window.open(url, '_blank', 'noopener');
  }

  /** Link of mailto: buiten de app openen (standaard mailprogramma / browser). */
  async function openExternal(url) {
    if (isTauri && T && T.opener && T.opener.openUrl) { try { await T.opener.openUrl(url); return; } catch (e) { console.warn(e); } }
    if (/^mailto:/i.test(url)) location.href = url; else window.open(url, '_blank', 'noopener');
  }

  return { isTauri, isAndroid, isIOS, isMobileApp, isMac, isWindows, isDesktopApp, needsServerUrl, normalizeUrl, getServerUrl, setServerUrl, api, wantsServer, publicBase, invoke, saveFile, print, openScreen, openExternal };
})();

/* Geluid en spraak voor het afroepen (gratis, ingebouwd in de browser). */
window.Speech = (function () {
  'use strict';
  let ctx = null, unlocked = false;
  function audio() {
    if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); }
    return ctx;
  }
  /** Moet eenmalig vanuit een klik/tik gebeuren, anders blokkeert de browser geluid. */
  function unlock() {
    const a = audio(); if (a && a.state === 'suspended') a.resume();
    try { if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } } catch (e) { /* */ }
    unlocked = true; return unlocked;
  }
  const isUnlocked = () => unlocked || (ctx && ctx.state === 'running');

  function chime() {
    const a = audio(); if (!a) return Promise.resolve();
    const now = a.currentTime;
    [[880, 0], [1175, 0.22], [1568, 0.44]].forEach(([f, t]) => {
      const o = a.createOscillator(), g = a.createGain();
      o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(a.destination);
      g.gain.setValueAtTime(0.0001, now + t); g.gain.exponentialRampToValueAtTime(0.35, now + t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.5);
      o.start(now + t); o.stop(now + t + 0.55);
    });
    return new Promise((r) => setTimeout(r, 750));
  }
  /** Android-app: de WebView kan niet spreken, dus via de spraakengine van Android (brug in MainActivity.kt). */
  function speakNative(text) {
    return new Promise((res) => {
      try {
        window.AndroidSpeech.speak(text);
        const t0 = Date.now();
        // Even wachten tot de stem begint, daarna wachten tot hij klaar is (maximaal 8 s).
        const iv = setInterval(() => {
          const busy = window.AndroidSpeech.isSpeaking();
          if ((!busy && Date.now() - t0 > 600) || Date.now() - t0 > 8000) { clearInterval(iv); res(); }
        }, 150);
      } catch (e) { res(); }
    });
  }
  function speak(text) {
    if (window.AndroidSpeech && window.AndroidSpeech.available()) return speakNative(text);
    return new Promise((res) => {
      if (!('speechSynthesis' in window)) return res();
      try {
        const u = new SpeechSynthesisUtterance(text); u.lang = 'nl-NL'; u.rate = 0.92;
        const v = speechSynthesis.getVoices().find((x) => x.lang && x.lang.toLowerCase().startsWith('nl'));
        if (v) u.voice = v;
        u.onend = u.onerror = () => res();
        speechSynthesis.speak(u);
        setTimeout(res, 8000);
      } catch (e) { res(); }
    });
  }
  /** Spreekt "Nummer 6, uw bestelling is klaar" uit. */
  async function announce(number, { voice = true } = {}) {
    await chime();
    if (voice) { await speak('Nummer ' + number + '. Uw bestelling is klaar.'); }
  }
  return { unlock, isUnlocked, chime, speak, announce };
})();

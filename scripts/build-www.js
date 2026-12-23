#!/usr/bin/env node
/* Kopieert alleen de bestanden van de kassa zelf naar www/ (de map die Tauri inpakt).
   Niet mee: server.js, data/, test/, node_modules/, src-tauri/, sw.js (service worker is niet nodig in de app). */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'www');
const FILES = ['index.html', 'display.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
const DIRS = ['css', 'js', 'img', 'fonts'];

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const f of FILES) fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
for (const d of DIRS) fs.cpSync(path.join(ROOT, d), path.join(OUT, d), { recursive: true });
let n = 0; (function count(p) { for (const e of fs.readdirSync(p, { withFileTypes: true })) e.isDirectory() ? count(path.join(p, e.name)) : n++; })(OUT);
console.log('www/ gevuld met ' + n + ' bestanden');

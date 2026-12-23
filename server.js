#!/usr/bin/env node
/* Gratis POS – lokale server (geen npm-pakketten nodig).
   Doel: kassa, keukenscherm, afroepscherm en klantscherm op verschillende apparaten
   in hetzelfde wifi-netwerk laten samenwerken. Data staat in data/state.json.
   Starten:  node server.js [poort]        (standaard poort 8080) */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const STARTED = Date.now();
const PORT = Number(process.argv[2] || process.env.PORT || 8080);
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'state.json');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };

let db = { rev: 0, state: null };
try { db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch (e) { /* eerste start */ }
let writeTimer = null;
function persist() {
  clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, DATA_FILE);
  }, 200);
}
process.on('SIGINT', () => { try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(DATA_FILE, JSON.stringify(db)); } catch (e) { /* */ } process.exit(0); });

/* ---- samenvoegen ---- */
const byId = (arr) => new Map((arr || []).map((x) => [x.id, x]));
function mergeById(a, b, newer) { // a = server, b = client
  const m = byId(a);
  for (const x of b || []) { const y = m.get(x.id); if (!y || newer(x, y)) m.set(x.id, x); }
  return [...m.values()];
}
const MERGERS = {
  orders: (srv, cli) => mergeById(srv, cli, (x, y) => (x.u || 0) >= (y.u || 0)),
  stockMoves: (srv, cli) => mergeById(srv, cli, () => false).sort((a, b) => a.ts - b.ts),
  timeclock: (srv, cli) => mergeById(srv, cli, (x, y) => (x.out || 0) >= (y.out || 0)),
  counters: (srv, cli) => {
    const out = Object.assign({}, srv || {});
    for (const [k, c] of Object.entries(cli || {})) {
      const s = out[k];
      if (!s || c.date > s.date) out[k] = c;
      else if (c.date === s.date) out[k] = { date: c.date, pickupLast: Math.max(c.pickupLast, s.pickupLast), receiptSeq: Math.max(c.receiptSeq, s.receiptSeq) };
    }
    return out;
  },
  lastCall: (srv, cli) => (!srv || (cli && cli.seq >= srv.seq) ? cli : srv)
};

/* ---- realtime ---- */
const clients = new Set();
let lastCart = null;
function broadcast(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const c of clients) c.write(msg);
}

function readBody(req, limit = 30 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('te groot')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };

async function api(req, res, url) {
  if (url.pathname === '/api/ping') return json(res, 200, { ok: true });
  if (url.pathname === '/api/info') {
    const addresses = [];
    for (const list of Object.values(os.networkInterfaces())) for (const i of list || []) if (i.family === 'IPv4' && !i.internal) addresses.push('http://' + i.address + ':' + PORT);
    return json(res, 200, { ok: true, port: PORT, rev: db.rev, devices: clients.size, addresses, startedAt: STARTED });
  }
  if (url.pathname === '/api/state' && req.method === 'GET') return json(res, 200, { rev: db.rev, state: db.state });
  if (url.pathname === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write(`retry: 2000\n\n`);
    if (lastCart) res.write(`event: cart\ndata: ${JSON.stringify(lastCart)}\n\n`);
    clients.add(res);
    const ka = setInterval(() => res.write(': ka\n\n'), 20000);
    req.on('close', () => { clearInterval(ka); clients.delete(res); });
    return;
  }
  if (url.pathname === '/api/cart' && req.method === 'POST') {
    lastCart = JSON.parse(await readBody(req)); broadcast('cart', lastCart); return json(res, 200, { ok: true });
  }
  if (url.pathname === '/api/patch' && req.method === 'POST') {
    const { clientId, patch } = JSON.parse(await readBody(req));
    if (!db.state) db.state = {};
    const merged = {};
    for (const [k, v] of Object.entries(patch || {})) {
      if (MERGERS[k]) { db.state[k] = MERGERS[k](db.state[k], v); merged[k] = db.state[k]; }
      else db.state[k] = v;
    }
    db.rev += 1; persist();
    broadcast('rev', { rev: db.rev, clientId });
    return json(res, 200, { rev: db.rev, merged });
  }
  json(res, 404, { error: 'onbekend' });
}

function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(ROOT, p));
  const rel = path.relative(ROOT, file);
  if (rel.startsWith('..') || path.isAbsolute(rel) || rel.split(path.sep)[0] === 'data' || rel === 'server.js') { res.writeHead(403); return res.end('Verboden'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Niet gevonden'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    /* CORS: de Tauri-app (Windows/Android: http://tauri.localhost, macOS: tauri://localhost) en een bestand
       dat direct geopend is hebben een andere "oorsprong" dan de server, dus moeten ze de API mogen aanroepen. */
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    res.setHeader('Access-Control-Max-Age', '600');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    if (url.pathname.startsWith('/api/')) await api(req, res, url); else serveStatic(req, res, url);
  } catch (e) { if (!res.headersSent) json(res, 500, { error: String(e.message || e) }); else res.end(); }
}).listen(PORT, '0.0.0.0', () => {
  console.log('\n  Gratis POS draait!\n');
  console.log(`  Op deze computer:   http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces()))
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) console.log(`  Op andere apparaten: http://${i.address}:${PORT}   (zelfde wifi)`);
  console.log(`\n  Kassa:        /          Afroepscherm: /display.html?view=pickup`);
  console.log(`  Keukenscherm: /display.html?view=kitchen   Klantscherm: /display.html?view=customer\n`);
  console.log('  Stoppen: Ctrl+C. Gegevens staan in data/state.json.\n');
});

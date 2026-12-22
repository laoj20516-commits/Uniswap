import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import vm from 'node:vm';
import {parsePairingQr} from '../web/pwa/pairing.js';
import {pairingSlotActive} from '../scripts/pairing-qr.mjs';

const require = createRequire(import.meta.url);
const {PNG} = require('pngjs');
let jsQR;

export function decodePairingImageText(png) {
  jsQR ??= loadJsQr();
  const image = PNG.sync.read(png);
  const text = jsQR(new Uint8ClampedArray(image.data), image.width, image.height, {inversionAttempts: 'dontInvert'})?.data;
  if (!text) throw Error('无法识别的配对二维码');
  return text;
}

function loadJsQr() {
  const module = {exports: {}};
  vm.runInNewContext(fs.readFileSync(new URL('../web/pwa/jsQR.js', import.meta.url), 'utf8'), {
    module, exports: module.exports, console, Uint8Array, Uint8ClampedArray, Int32Array, Array, Object, Math, String, Error, parseInt, isNaN,
  }, {filename: 'jsQR.js'});
  return module.exports;
}

export function createPairingImageStore({db, now, hash, fail, origin, issuePairing = null}) {
  let published = null;
  const sessions = new Map();
  const release = () => {
    if (published && !pairingSlotActive(db.pairings[published.codeHash], now())) published = null;
  };
  return {
    release,
    publishedHash() {
      release();
      return published?.codeHash ?? null;
    },
    publish(png) {
      if (!Buffer.isBuffer(png) || png.length < 8) throw fail(400, 'pairing image required');
      let text;
      try { text = decodePairingImageText(png); }
      catch { throw fail(400, '无法识别的配对二维码'); }
      let pairing;
      try { pairing = parsePairingQr(text, origin || JSON.parse(text).origin); }
      catch (error) { throw fail(400, error.message || '无法识别的配对二维码'); }
      const codeHash = hash(pairing.code);
      if (!pairingSlotActive(db.pairings[codeHash], now())) throw fail(401, 'expired or consumed pairing');
      published = {png: Buffer.from(png), codeHash};
      return {published: true};
    },
    openSession(pageOrigin) {
      if (origin && pageOrigin !== origin) throw fail(403, 'pairing image origin rejected');
      const expired = [...sessions].filter(([, row]) => row.expiresAt <= now());
      for (const [id] of expired) sessions.delete(id);
      if (sessions.size >= 100) throw fail(429, 'Too many pairing image sessions');
      const token = randomBytes(32).toString('base64url');
      sessions.set(hash(token), {expiresAt: now() + 120000});
      return {token};
    },
    async read(token) {
      release();
      const id = hash(String(token || ''));
      const row = sessions.get(id);
      if (!row || row.expiresAt <= now()) throw fail(401, 'pairing image session required');
      if (!published && issuePairing) await issuePairing();
      release();
      if (!published) throw fail(401, 'expired or consumed pairing');
      return published.png;
    },
  };
}

export function installPairingImageRoutes({app, express, db, now, hash, fail, admin, origin, issuePairing = null}) {
  const store = createPairingImageStore({db, now, hash, fail, origin, issuePairing});
  const noQuery = req => { if (req.url.includes('?')) throw fail(400, 'pairing image query rejected'); };
  app.post('/admin/pairing-image', admin, express.raw({type: 'image/png', limit: '64kb'}), (req, res, next) => {
    try { noQuery(req); res.set('Cache-Control', 'no-store'); res.json(store.publish(req.body)); }
    catch (error) { next(error); }
  });
  app.post('/pwa/pairing-image/session', (req, res, next) => {
    try { noQuery(req); res.set('Cache-Control', 'no-store'); res.json(store.openSession(req.headers.origin)); }
    catch (error) { next(error); }
  });
  app.get('/pwa/pairing-image', async (req, res, next) => {
    try {
      noQuery(req);
      const png = await store.read(String(req.headers.authorization || '').replace(/^Bearer /, ''));
      res.set('Cache-Control', 'no-store');
      res.set('Content-Type', 'image/png');
      res.send(png);
    } catch (error) { next(error); }
  });
  return store;
}

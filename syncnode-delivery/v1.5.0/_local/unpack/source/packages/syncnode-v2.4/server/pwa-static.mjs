/**
 * Prefer Vite PWA build (web/pwa-dist) when present; fall back to classic web/pwa.
 * Mode A: BUSINESS_REWRITE=false — both trees keep onboarding ESM + /pwa/ entry.
 */
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const classicPwa = path.join(here, '../web/pwa');
const viteDist = path.join(here, '../web/pwa-dist');

export function resolvePwaStaticRoots() {
  const useVite = fs.existsSync(path.join(viteDist, 'index.html'));
  return {
    useVite,
    viteDist,
    classicPwa,
  };
}

export function mountPwaStatic(app) {
  const { useVite, viteDist: dist, classicPwa: classic } = resolvePwaStaticRoots();
  const opts = { index: 'index.html', dotfiles: 'deny' };
  app.get('/pwa/release.json', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ revision: 'r548-v1.5.0' });
  });
  // Serve the executor and its module graph from one tree even with a stale Vite build.
  const source = express.static(classic, { ...opts, cacheControl: false,
    setHeaders: res => res.set('Cache-Control', 'no-store') });
  app.use('/pwa', (req, res, next) => {
    if (/^\/(?:$|index\.html$|tronlink-migration-ready\.html$|[^/]+\.js$)/.test(req.path)) {
      return source(req, res, next);
    }
    next();
  });
  if (useVite) {
    app.use('/pwa', express.static(dist, opts));
  }
  app.use('/pwa', express.static(classic, opts));
  return useVite;
}

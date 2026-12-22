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
  if (useVite) {
    app.use('/pwa', express.static(dist, opts));
  }
  app.use('/pwa', express.static(classic, opts));
  return useVite;
}

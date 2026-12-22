// Bundles the MetaMask (Tron Snap) wallet adapter for the Nile MetaMask account page into
// cache/vendor/metamask-tron-adapter.mjs. esbuild resolves from the monorepo root node_modules.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outfile = path.join(root, 'cache', 'vendor', 'metamask-tron-adapter.mjs');
await build({
  entryPoints: [path.join(root, 'scripts', 'metamask-tron-entry.mjs')],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2020',
  minify: true,
  legalComments: 'none',
  define: { 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
  outfile,
  logLevel: 'info',
});

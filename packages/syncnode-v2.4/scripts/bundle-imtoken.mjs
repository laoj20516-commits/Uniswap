import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

await build({
  stdin: {
    contents: "export { ImTokenAdapter } from '@tronweb3/tronwallet-adapter-imtoken';",
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true,
  minify: true,
  legalComments: 'eof',
  format: 'esm',
  platform: 'browser',
  define: { global: 'globalThis', 'process.env.NODE_ENV': '"production"' },
  outfile: 'web/v25/vendor/imtoken-adapter.bundle.mjs',
});

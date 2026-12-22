import {appKitZodCompatibility} from './appkit-zod-compat.mjs';
import {build} from 'esbuild';
import {copyFile} from 'node:fs/promises';

await build({
  entryPoints: ['src/main.jsx'],
  entryNames: 'app',
  outdir: 'dist',
  bundle: true,
  plugins: [appKitZodCompatibility],
  splitting: true,
  format: 'esm',
  target: ['es2022', 'safari16'],
  define: {'process.env.NODE_ENV': '"production"'},
  minify: true,
  legalComments: 'linked',
  chunkNames: 'chunk-[hash]',
  loader: {'.svg': 'dataurl', '.png': 'dataurl', '.woff': 'dataurl', '.woff2': 'dataurl'},
});
await Promise.all(['index.html', 'manifest.webmanifest', 'apple-touch-icon.png'].map(file => copyFile(file, 'dist/' + file)));


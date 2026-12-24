import {appKitZodCompatibility} from './appkit-zod-compat.mjs';
import {engineDependencies} from './engine-deps.mjs';
import {build} from 'esbuild';
import {copyFile} from 'node:fs/promises';

await build({
  entryPoints: ['src/main.jsx'],
  entryNames: 'app',
  outdir: 'dist',
  bundle: true,
  plugins: [appKitZodCompatibility, engineDependencies],
  inject: ['src/engine-globals.mjs'],
  splitting: true,
  format: 'esm',
  target: ['es2021', 'safari15', 'chrome91', 'firefox90', 'edge91'],
  define: {'process.env.NODE_ENV': '"production"'},
  minify: true,
  legalComments: 'linked',
  chunkNames: 'chunk-[hash]',
  loader: {'.svg': 'dataurl', '.png': 'dataurl', '.woff': 'dataurl', '.woff2': 'dataurl'},
});
await Promise.all(['index.html', 'manifest.webmanifest', 'apple-touch-icon.png'].map(file => copyFile(file, 'dist/' + file)));

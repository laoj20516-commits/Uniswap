import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build, version as esbuildVersion } from 'esbuild';

// Bundles the real @tronweb3/tronwallet-adapter-tronlink for the capability console (browser ESM, no TronWeb inside).
// The served file is pinned by SHA-256 in the manifest; the trial server refuses to serve a mismatching bundle.
const root = new URL('../', import.meta.url);
const pkg = async name => JSON.parse(await readFile(new URL(`node_modules/${name}/package.json`, root), 'utf8'));
const adapter = await pkg('@tronweb3/tronwallet-adapter-tronlink');
const abstract = await pkg('@tronweb3/tronwallet-abstract-adapter');
const outfile = new URL('tools/vendor/tronlink-adapter.mjs', root);
await mkdir(new URL('tools/vendor/', root), { recursive:true });
await build({
  stdin:{ contents:"export { TronLinkAdapter } from '@tronweb3/tronwallet-adapter-tronlink';", resolveDir:fileURLToPath(root), loader:'js' },
  bundle:true, format:'esm', platform:'browser', target:'es2022', minify:true, legalComments:'eof', outfile:fileURLToPath(outfile), logLevel:'warning',
});
const bytes = await readFile(outfile);
const manifest = {
  file:'tools/vendor/tronlink-adapter.mjs',
  '@tronweb3/tronwallet-adapter-tronlink':adapter.version,
  '@tronweb3/tronwallet-abstract-adapter':abstract.version,
  esbuild:esbuildVersion,
  bytes:bytes.length,
  sha256:createHash('sha256').update(bytes).digest('hex'),
};
await writeFile(new URL('tools/vendor/tronlink-adapter.manifest.json', root), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify(manifest));

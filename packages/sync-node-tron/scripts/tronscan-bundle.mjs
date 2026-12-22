// TRONScan source verification bundle for the Nile SyncAccountFactory deployment. TRONScan takes one flat .sol
// file (no sub-directories) plus compiler version / optimizer / runs / VM version. This script flattens
// contracts/account/SyncAccountFactory.sol from build-tvm/standard-input.json (the exact deployed sources),
// recompiles the flat file with the pinned tron-solc 0.8.26 and the build settings, and compares the result
// with the runtime on Nile (immutables masked; CBOR metadata compared separately, since flattening changes
// the source names it hashes). A second compile without viaIR shows what a verifier that ignores viaIR would get.
// Read-only; writes cache/tronscan/nile/.
//
//   node scripts/tronscan-bundle.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { NILE } from './gov-core.mjs';
import { NILE_HOST, buildDir, createChain, deploymentBuildId, maskImmutables, readEnvValue, root } from './chain.mjs';

const require = createRequire(import.meta.url);
const loadCompiler = require('./load-compiler.cjs');

const ENTRY = 'contracts/account/SyncAccountFactory.sol';
const FLAT_NAME = 'SyncAccountFactory.flat.sol';
const OUT_DIR = path.join(root, 'cache', 'tronscan', 'nile');
const TARGETS = [
  { name: 'SyncAccountFactory', key: 'factory' },
  { name: 'SyncAccount', key: 'implementation' },
];

const IMPORT = /^\s*import\s+(?:\{[^}]*\}\s+from\s+)?["']([^"']+)["']\s*;/gm;

/** Dependency-first concatenation of `entry` and everything it imports, with imports and extra SPDX lines removed. */
export function flatten(sources, entry) {
  const order = [];
  const seen = new Set();
  const resolve = (from, spec) => (spec.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(from), spec)) : spec);
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const content = sources[file]?.content;
    if (typeof content !== 'string') throw Error(`source ${file} is missing from standard-input.json`);
    if (/^\s*import\s+\{[^}]*\bas\b/m.test(content) || /^\s*import\s+["'][^"']+["']\s+as\b/m.test(content) || /^\s*import\s+\*/m.test(content)) {
      throw Error(`${file} uses an aliased import; flattening would change names`);
    }
    for (const m of content.matchAll(IMPORT)) visit(resolve(file, m[1]));
    order.push(file);
  };
  visit(entry);
  const body = order.map((file) => {
    const content = sources[file].content.replace(IMPORT, '').replace(/^\s*\/\/\s*SPDX-License-Identifier:.*$/gm, '').trim();
    return `// File: ${file}\n\n${content}\n`;
  });
  return { files: order, source: `// SPDX-License-Identifier: MIT\n// Flattened from ${entry} (${order.length} files) for TRONScan verification.\n\n${body.join('\n')}` };
}

/** CBOR metadata as tron-solc writes it ({"tron": swarm/ipfs hash, "experimental": true, "solc": version}) or solc's {"ipfs", "solc"}. */
const METADATA = /a36474726f6e58221220[0-9a-f]{64}6c6578706572696d656e74616cf564736f6c6343[0-9a-f]{6}0041|a2646970667358221220[0-9a-f]{64}64736f6c6343[0-9a-f]{6}0033/g;

/** Every metadata blob replaced by a marker, including those inside embedded creation code (`type(C).creationCode`). */
export const maskAllMetadata = (hex) => String(hex).toLowerCase().replace(METADATA, '<metadata>');

/** Runtime without the trailing CBOR metadata (its length is the last two bytes). */
export function stripMetadata(runtimeHex) {
  const h = String(runtimeHex).replace(/^0x/i, '').toLowerCase();
  const len = parseInt(h.slice(-4), 16);
  if (!Number.isInteger(len) || (len + 2) * 2 > h.length) throw Error('runtime has no CBOR metadata');
  return { code: '0x' + h.slice(0, h.length - (len + 2) * 2), metadata: '0x' + h.slice(h.length - (len + 2) * 2) };
}

async function main() {
  const manifestFile = path.join(root, 'nile-account-manifest.local.json');
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  const deployedBuild = buildDir(deploymentBuildId({ manifestFile }));
  const input = JSON.parse(fs.readFileSync(path.join(deployedBuild, 'standard-input.json'), 'utf8'));
  const compilerInfo = JSON.parse(fs.readFileSync(path.join(deployedBuild, 'compiler.json'), 'utf8'));
  const { files, source } = flatten(input.sources, ENTRY);
  const { compiler } = await loadCompiler('tvm26', process.env.TRON_SOLJSON);

  const compile = (settings) => {
    const out = JSON.parse(compiler.compile(JSON.stringify({
      language: 'Solidity',
      sources: { [FLAT_NAME]: { content: source } },
      settings: { ...settings, outputSelection: { '*': { '*': ['evm.deployedBytecode.object', 'evm.deployedBytecode.immutableReferences'] } } },
    })));
    const errors = (out.errors ?? []).filter((e) => e.severity === 'error');
    if (errors.length) return { error: errors.map((e) => e.formattedMessage.split('\n')[0]).join('; ') };
    return { contracts: out.contracts[FLAT_NAME] };
  };
  const { outputSelection, ...settings } = input.settings;
  const viaIr = compile(settings);
  if (viaIr.error) throw Error('flat source does not compile with the build settings: ' + viaIr.error);
  const legacy = compile({ ...settings, viaIR: false });

  const apiKey = readEnvValue(path.resolve(root, '..', 'tron-policy', '.env'), 'TRONGRID_API_KEY');
  const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers: apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {} });
  await chain.assertChain();

  const results = [];
  for (const t of TARGETS) {
    const onChain = await chain.runtimeCode(manifest.hex41[t.key]);
    const art = JSON.parse(fs.readFileSync(path.join(deployedBuild, t.name + '.json'), 'utf8')).evm.deployedBytecode;
    const compare = (compiled) => {
      if (!compiled) return 'compile failed';
      const refs = compiled.evm.deployedBytecode.immutableReferences;
      const a = stripMetadata(maskImmutables(onChain, refs));
      const b = stripMetadata(maskImmutables(compiled.evm.deployedBytecode.object, refs));
      if (a.code === b.code) return a.metadata === b.metadata ? 'exact match' : 'code matches, trailing metadata differs';
      return maskAllMetadata(a.code) === maskAllMetadata(b.code) ? 'code matches, trailing and embedded metadata differ' : 'code differs';
    };
    const r = {
      contract: t.name,
      address: manifest.base58[t.key],
      buildArtifact: maskImmutables(onChain, art.immutableReferences) === maskImmutables(art.object, art.immutableReferences) ? 'exact match' : 'differs',
      flatViaIR: compare(viaIr.contracts[t.name]),
      flatWithoutViaIR: legacy.error ? `compile failed: ${legacy.error}` : compare(legacy.contracts[t.name]),
    };
    results.push(r);
    console.log(`${t.name} ${r.address}\n  build-tvm artifact        ${r.buildArtifact}\n  flat file, viaIR on        ${r.flatViaIR}\n  flat file, viaIR off       ${r.flatWithoutViaIR}`);
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, FLAT_NAME), source);
  const form = {
    network: 'Nile (https://nile.tronscan.org/#/contracts/verify)',
    contracts: results.map((r) => ({ address: r.address, mainContract: r.contract })),
    file: path.relative(root, path.join(OUT_DIR, FLAT_NAME)).split(path.sep).join('/'),
    solidityCompilerVersion: compilerInfo.version.split('+')[0],
    compilerBuild: compilerInfo.version,
    license: 'MIT',
    optimization: settings.optimizer?.enabled ? 'Yes' : 'No',
    runs: settings.optimizer?.runs,
    vmVersion: settings.evmVersion,
    viaIR: settings.viaIR,
    constructorArguments: 'none (SyncAccountFactory); SyncAccount is created by the factory constructor',
    flattenedFiles: files,
    localReproduction: results,
    generatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(OUT_DIR, 'verification.json'), JSON.stringify(form, null, 2) + '\n');
  console.log(`\nwrote ${path.relative(root, OUT_DIR)}/${FLAT_NAME} (${files.length} files) and verification.json`);
}

if (process.argv[1]?.endsWith('tronscan-bundle.mjs')) {
  main().catch((e) => {
    console.error('STOPPED: ' + (e?.message ?? String(e)));
    process.exitCode = 1;
  });
}

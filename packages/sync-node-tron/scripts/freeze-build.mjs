// Freezes build-tvm into build-tvm-frozen/tv_<id> only after proving it is the build a Nile deployment runs:
//   1. every artifact reproduces from build-tvm/standard-input.json with the pinned compiler;
//   2. contracts/ and the OpenZeppelin sources on disk equal that input byte for byte;
//   3. read-only on Nile: the factory and implementation recorded in the manifest run these artifacts
//      (immutables masked), their code hashes equal the manifest's, and every --proxy is a factory account
//      running this build's TRC1967Proxy.
// Writes the snapshot, snapshot.json (evidence, excluded artifacts) and SHA256SUMS.json, and prints the canonical
// input hash to pin in chain.mjs PINNED_BUILDS. An artifact that does not reproduce stops the freeze unless it is
// named with --exclude (with a reason) and is not one the manifest deployment runs; excluded artifacts are left out.
// Refuses to overwrite an existing snapshot. Sends nothing.
//
//   node scripts/freeze-build.mjs --id 0.8.26-cancun-ir --manifest nile-account-manifest.local.json \
//     --proxy <hex41> ... [--exclude <ContractName>=<reason> ...]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { NILE } from './gov-core.mjs';
import { BUILD_DIR, FROZEN_BUILDS_DIR, NILE_HOST, createChain, inputHashOf, maskImmutables, readEnvValue, root, toEvm } from './chain.mjs';
import { NON_ARTIFACTS, reproduceBuild } from './build-snapshot.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

const DEPLOYED = ['SyncAccountFactory', 'SyncAccount', 'TRC1967Proxy'];
const args = { proxies: [], exclude: {} };
try {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--id') args.id = argv[++i];
    else if (a === '--manifest') args.manifest = argv[++i];
    else if (a === '--proxy') args.proxies.push(normalizeTronAddress(argv[++i]).hex41);
    else if (a === '--exclude') {
      const [name, ...reason] = String(argv[++i] ?? '').split('=');
      if (!/^\w+$/.test(name) || !reason.join('=').trim()) throw Error('--exclude needs <ContractName>=<reason>');
      if (DEPLOYED.includes(name)) throw Error(`${name} runs on Nile under this manifest and cannot be excluded`);
      args.exclude[name] = reason.join('=').trim();
    } else throw Error('Unknown argument ' + a);
  }
  if (!args.id || !args.manifest) throw Error('--id and --manifest are required');
} catch (e) {
  console.error('REFUSED: ' + e.message);
  process.exit(2);
}

const failures = [];
const check = (name, pass, detail = null) => {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) failures.push(name);
};
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const artifact = (name) => readJson(path.join(BUILD_DIR, name + '.json'));

try {
  const dest = path.join(FROZEN_BUILDS_DIR, 'tv_' + args.id);
  if (fs.existsSync(dest)) throw Error(`${path.relative(root, dest)} already exists; snapshots are never overwritten`);
  const compiler = readJson(path.join(BUILD_DIR, 'compiler.json'));
  const input = readJson(path.join(BUILD_DIR, 'standard-input.json'));
  const base = `${String(compiler.version).split('+')[0]}-${compiler.evmVersion}${compiler.viaIR ? '-ir' : ''}`;
  if (base !== args.id) throw Error(`build-tvm compiler settings give ${base}, not ${args.id}`);
  const manifest = readJson(path.resolve(root, args.manifest));
  check('manifest names this build', manifest.buildId === args.id, manifest.buildId);

  const reproduced = await reproduceBuild(BUILD_DIR);
  for (const r of reproduced) {
    if (args.exclude[r.contractName]) {
      check(`build-tvm ${r.contractName} excluded (${args.exclude[r.contractName]})`, true, r.same ? 'reproduces anyway' : 'does not reproduce');
    } else {
      check(`build-tvm ${r.contractName} reproduces from standard-input.json`, r.same);
    }
  }
  for (const name of Object.keys(args.exclude)) check(`--exclude ${name} names an artifact of build-tvm`, reproduced.some((r) => r.contractName === name));

  const differing = Object.entries(input.sources).filter(([file, { content }]) => {
    const p = file.startsWith('@openzeppelin/') ? path.join(root, 'node_modules', file) : path.join(root, file);
    return !fs.existsSync(p) || fs.readFileSync(p, 'utf8') !== content;
  }).map(([file]) => file);
  check(`sources on disk equal standard-input.json (${Object.keys(input.sources).length} files)`, differing.length === 0, differing.join(', ') || null);

  const apiKey = readEnvValue(path.resolve(root, '..', 'tron-policy', '.env'), 'TRONGRID_API_KEY');
  const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers: apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {} });
  check('node is Nile', (await chain.assertChain()) === NILE.chainId);
  const compare = async (label, hex41, name, recordedHash) => {
    const art = artifact(name).evm.deployedBytecode;
    const code = await chain.runtimeCode(hex41);
    check(`${label} ${normalizeTronAddress(hex41).base58} runs build-tvm ${name} (immutables masked)`,
      code !== null && maskImmutables(code, art.immutableReferences) === maskImmutables(art.object, art.immutableReferences));
    if (recordedHash) check(`${label} code hash = manifest`, code !== null && ethers.keccak256(code) === recordedHash, recordedHash);
  };
  await compare('factory', manifest.hex41.factory, 'SyncAccountFactory', manifest.runtimeHashes?.factory);
  await compare('implementation', manifest.hex41.implementation, 'SyncAccount', manifest.runtimeHashes?.implementation);
  const AF = new ethers.Interface(artifact('SyncAccountFactory').abi);
  for (const proxy of args.proxies) {
    check(`factory.isAccount(${normalizeTronAddress(proxy).base58})`, (await chain.view(manifest.hex41.factory, AF, 'isAccount', [toEvm(proxy)])) === true);
    await compare('account proxy', proxy, 'TRC1967Proxy', null);
  }

  if (failures.length) throw Error(`${failures.length} check(s) failed; nothing was frozen`);
  fs.mkdirSync(dest, { recursive: true });
  const sums = {};
  const put = (file, bytes) => {
    fs.writeFileSync(path.join(dest, file), bytes);
    sums[file] = ethers.sha256(bytes).slice(2);
  };
  for (const file of fs.readdirSync(BUILD_DIR).filter((f) => f.endsWith('.json')).sort()) {
    if (NON_ARTIFACTS.has(file) && file !== 'compiler.json' && file !== 'standard-input.json') continue;
    if (args.exclude[file.replace(/\.json$/, '')]) continue;
    put(file, fs.readFileSync(path.join(BUILD_DIR, file)));
  }
  put('snapshot.json', Buffer.from(JSON.stringify({
    id: args.id,
    inputHash: inputHashOf(input),
    excluded: args.exclude,
    verifiedAgainst: {
      network: 'nile',
      factory: manifest.base58?.factory ?? manifest.hex41.factory,
      implementation: manifest.base58?.implementation ?? manifest.hex41.implementation,
      proxies: args.proxies.map((p) => normalizeTronAddress(p).base58),
    },
    frozenAt: new Date().toISOString(),
  }, null, 2) + '\n'));
  fs.writeFileSync(path.join(dest, 'SHA256SUMS.json'), JSON.stringify(sums, null, 2) + '\n');
  const artifacts = Object.keys(sums).filter((f) => !NON_ARTIFACTS.has(f)).length;
  console.log(`\nFROZEN ${path.relative(root, dest)} (${artifacts} artifacts)`);
  console.log(`  pin in chain.mjs PINNED_BUILDS['${args.id}'].inputHash = ${inputHashOf(input)}`);
} catch (e) {
  console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
  process.exitCode = 1;
}

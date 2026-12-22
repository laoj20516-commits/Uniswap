// Reproduces every snapshot under build-tvm-frozen/ from its own standard-input.json with its pinned compiler
// and compares each artifact byte for byte; each snapshot must resolve back to itself through its build id
// (pinned ids through PINNED_BUILDS, never build-tvm). With --nile it also checks, read-only, that the Nile
// deployments recorded in nile-sync-manifest.local.json / nile-msig-manifest.local.json /
// nile-account-manifest.local.json run the code of the build their manifest names (immutables masked), and that
// the Nile spender factory's CREATE2 prediction uses that build's proxy.
//
//   node scripts/verify-frozen-build.mjs [--nile]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { NILE } from './gov-core.mjs';
import {
  FROZEN_BUILDS_DIR, NILE_HOST, PINNED_BUILDS, buildDir, buildIdOfDir, createChain, currentBuildId, deploymentBuildId, loadArtifacts, readEnvValue, root, toEvm,
} from './chain.mjs';
import { reproduceBuild } from './build-snapshot.mjs';

const require = createRequire(import.meta.url);
const { normalizeTronAddress, predictSpenderAddress } = require('./tron-address.cjs');

const MANIFEST_CODE = { dataNode: 'DataNode', syncEngineV2: 'SyncEngineV2', syncEngineV3: 'SyncEngineV3', timelock: 'TimelockController', factory: 'SyncNodeFactory' };

const failures = [];
const check = (name, pass, detail = null) => {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) failures.push(name);
};

async function reproduce(snapshotDir) {
  const buildId = buildIdOfDir(snapshotDir);
  check(`${path.basename(snapshotDir)} resolves to itself as ${buildId}`, buildDir(buildId) === snapshotDir);
  for (const r of await reproduceBuild(snapshotDir)) check(`${buildId} ${r.contractName} reproduces from standard-input.json`, r.same);
}

/** Runtime hex with every immutable reference zeroed, so on-chain code compares to the artifact. */
function maskImmutables(runtimeHex, immutableReferences = {}) {
  const chars = runtimeHex.replace(/^0x/, '').toLowerCase().split('');
  for (const refs of Object.values(immutableReferences)) {
    for (const { start, length } of refs) chars.fill('0', start * 2, (start + length) * 2);
  }
  return chars.join('');
}

async function verifyNile() {
  const manifestFile = path.join(root, 'nile-sync-manifest.local.json');
  const msigManifestFile = path.join(root, 'nile-msig-manifest.local.json');
  if (!fs.existsSync(manifestFile)) throw Error('No nile-sync-manifest.local.json');
  const apiKey = readEnvValue(path.resolve(root, '..', 'tron-policy', '.env'), 'TRONGRID_API_KEY');
  const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers: apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {} });
  check('node is Nile', (await chain.assertChain()) === NILE.chainId);
  const code = async (hex41) => (await chain.http('jsonrpc', { jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [toEvm(hex41), 'latest'] }))?.result ?? '0x';

  const compare = async (label, hex41, buildId, name) => {
    const raw = JSON.parse(fs.readFileSync(path.join(buildDir(buildId), name + '.json'), 'utf8'));
    const refs = raw.evm.deployedBytecode.immutableReferences;
    const onChain = await code(hex41);
    check(`${label} runs ${buildId} ${name}`, onChain !== '0x' && maskImmutables(onChain, refs) === maskImmutables(raw.evm.deployedBytecode.object, refs), normalizeTronAddress(hex41).base58);
  };

  const main = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  const mainBuild = deploymentBuildId({ manifestFile });
  for (const [key, name] of Object.entries(MANIFEST_CODE)) await compare(key, main.hex41[key], mainBuild, name);
  if (fs.existsSync(msigManifestFile)) {
    const msig = JSON.parse(fs.readFileSync(msigManifestFile, 'utf8'));
    await compare('multisig', msig.hex41.multisig, deploymentBuildId({ manifestFile: msigManifestFile }), 'SyncNodeMultisig');
  }

  const F = loadArtifacts(mainBuild).SyncNodeFactory.iface;
  const factory = main.hex41.factory;
  const owner = main.hex41.nodeOwner;
  const template = await chain.view(factory, F, 'implementationTemplate');
  const nonce = await chain.view(factory, F, 'spenderNonces', [toEvm(owner)]);
  const onChain = normalizeTronAddress(await chain.view(factory, F, 'predictSpenderAddress', [toEvm(owner)])).hex41;
  const predict = (buildId) => predictSpenderAddress({ factory, implementation: template, owner, nonce, proxyBytecode: '0x' + loadArtifacts(buildId).TRC1967Proxy.bytecode }).hex41;
  check(`factory.predictSpenderAddress = local prediction with ${mainBuild} TRC1967Proxy`, predict(mainBuild) === onChain, `nonce ${nonce}`);
  const current = currentBuildId();
  if (current !== mainBuild) check(`${current} TRC1967Proxy would mispredict this factory (build binding is required)`, predict(current) !== onChain);

  const accountManifestFile = path.join(root, 'nile-account-manifest.local.json');
  if (fs.existsSync(accountManifestFile)) {
    const account = JSON.parse(fs.readFileSync(accountManifestFile, 'utf8'));
    const accountBuild = deploymentBuildId({ manifestFile: accountManifestFile });
    await compare('account factory', account.hex41.factory, accountBuild, 'SyncAccountFactory');
    await compare('account implementation', account.hex41.implementation, accountBuild, 'SyncAccount');
  }
}

try {
  const dirs = fs.readdirSync(FROZEN_BUILDS_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name.startsWith('tv_'))
    .map((e) => path.join(FROZEN_BUILDS_DIR, e.name));
  if (!dirs.length) throw Error('No snapshots under build-tvm-frozen/');
  for (const [id, pinned] of Object.entries(PINNED_BUILDS)) check(`pinned ${id} has its snapshot`, dirs.includes(path.join(FROZEN_BUILDS_DIR, pinned.dir)));
  for (const dir of dirs) await reproduce(dir);
  if (process.argv.includes('--nile')) await verifyNile();
  if (failures.length) throw Error(`${failures.length} check(s) failed`);
  console.log('\nFROZEN BUILD PASS');
} catch (e) {
  console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
  process.exitCode = 1;
}

// Nile deployer for SyncNodeMultisig (owners = signers A/B/C, threshold 2). Preflight by default;
// --execute broadcasts. Same Nile-only deployer key as nile-deploy.mjs (never printed); the deployer
// gets no role on the multisig. Writes nile-msig-manifest.local.json next to the deployment manifest;
// the Timelock roles move to the multisig only through the governance action migrate-multisig.
//
//   node scripts/nile-deploy-multisig.mjs [--config nile-sync-config.local.json]
//   node scripts/nile-deploy-multisig.mjs --execute [--config nile-sync-config.local.json]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { MSIG_FIRST_MODE, NILE } from './gov-core.mjs';
import { NILE_HOST, createChain, deploymentBuildId, errorInterface, loadArtifacts, readEnvValue, root } from './chain.mjs';
import { deployMultisig, parseGovConfig } from './gov-deploy.mjs';

const require = createRequire(import.meta.url);
const { TronWeb } = require('tronweb');
const { normalizeTronAddress } = require('./tron-address.cjs');

const FEE_LIMIT = 1_000_000_000;
/** Energy measured on TRE (java-tron 4.8.2) for the multisig deployment, plus 15 %. */
const ESTIMATED_ENERGY = Math.ceil(1_375_249 * 1.15);
const ENV_FILE = path.resolve(root, '..', 'tron-policy', '.env');

const argv = process.argv.slice(2);
let execute = false;
let configPath = path.join(root, 'nile-sync-config.local.json');
try {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--execute') execute = true;
    else if (argv[i] === '--config' && argv[i + 1]) configPath = path.resolve(root, argv[(i += 1)]);
    else throw Error('Unknown argument ' + argv[i]);
  }
} catch (e) {
  console.error('REFUSED: ' + e.message);
  process.exit(2);
}
const manifestFile = configPath.replace(/config(\.local)?\.json$/, 'manifest$1.json');
const msigManifestFile = configPath.replace(/sync-config(\.local)?\.json$/, 'msig-manifest$1.json');
const stateFile = path.join(root, 'cache', 'nile-msig-deploy-state.json');

function check(name, pass, detail = null) {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
}

try {
  if (!fs.existsSync(configPath)) throw Error(`Missing ${path.basename(configPath)}`);
  const config = parseGovConfig(JSON.parse(fs.readFileSync(configPath, 'utf8')));
  if (config.network !== 'nile') throw Error('config.network must be "nile"');
  if (config.mode === MSIG_FIRST_MODE) throw Error('A msig-first deployment already includes the multisig (nile-deploy.mjs deploys it)');
  if (!fs.existsSync(manifestFile)) throw Error(`Missing ${path.basename(manifestFile)}; deploy the governed stack first`);
  const key = readEnvValue(ENV_FILE, 'NILE_DEPLOYER_PRIVATE_KEY') ?? '';
  if (!/^[0-9a-fA-F]{64}$/.test(key)) throw Error('NILE_DEPLOYER_PRIVATE_KEY in ../tron-policy/.env must be 64 hex characters');
  const apiKey = readEnvValue(ENV_FILE, 'TRONGRID_API_KEY');
  const artifacts = loadArtifacts(deploymentBuildId({ manifestFile: msigManifestFile, stateFile }));
  console.log(`build ${artifacts.buildId}`);
  const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers: apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {}, errors: errorInterface(artifacts) });
  const deployer = normalizeTronAddress(TronWeb.address.fromPrivateKey(key));
  const main = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));

  check('node is Nile', (await chain.assertChain()) === NILE.chainId, String(NILE.chainId));
  check('deployment manifest is for this config', main.chainId === NILE.chainId && main.hex41.governance === config.governance.hex41 && JSON.stringify(main.signersHex41) === JSON.stringify(config.signers.map((s) => s.hex41)));
  check('deployer is not a governance role', ![config.governance, ...config.signers, config.nodeOwner].some((a) => a.hex41 === deployer.hex41), deployer.base58);
  check('Timelock code matches the manifest', (await chain.runtimeHash(main.hex41.timelock)) === main.runtimeHashes.timelock, main.base58.timelock);

  const energyFee = await chain.chainParameter('getEnergyFee');
  const res = await chain.http('wallet/getaccountresource', { address: deployer.hex41, visible: false });
  const energyAvailable = Math.max(0, Number(res?.EnergyLimit ?? 0) - Number(res?.EnergyUsed ?? 0));
  const balanceTrx = Number((await chain.getAccount(deployer.hex41))?.balance ?? 0) / 1e6;
  const needTrx = Math.ceil((Math.max(0, ESTIMATED_ENERGY - energyAvailable) * energyFee) / 1e6) + 10;
  check('deployer can pay for the deployment', balanceTrx >= needTrx, `balance ${balanceTrx} TRX, staked energy ${energyAvailable}, estimate ~${needTrx} TRX at ${energyFee} sun/energy`);
  if (fs.existsSync(stateFile)) console.log(`note  resuming from ${path.relative(root, stateFile)}`);

  if (!execute) {
    console.log('\nPreflight PASS. Nothing was sent. Re-run with --execute to deploy the multisig on Nile.');
  } else {
    const signer = new TronWeb({ fullHost: NILE_HOST, headers: apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {}, privateKey: key });
    const m = await deployMultisig({
      chain, config, artifacts, manifestFile, msigManifestFile, stateFile, feeLimit: FEE_LIMIT,
      deployer: { hex41: deployer.hex41, base58: deployer.base58, sign: (tx) => signer.trx.sign(tx) },
    });
    console.log(`\nNile multisig deployment PASS. Manifest: ${path.relative(root, msigManifestFile)}`);
    console.log(`  multisig      ${m.base58.multisig}`);
  }
} catch (e) {
  console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
  process.exitCode = 1;
}

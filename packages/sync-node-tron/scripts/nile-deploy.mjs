// Nile deployer for the governed SyncNode stack. Preflight by default; --execute broadcasts.
// The deployer is the Nile-only test key NILE_DEPLOYER_PRIVATE_KEY in ../tron-policy/.env (never
// printed). It ends with no role on the Factory or the Timelock. Governance-account mode: run only
// after the governance account has been converted to 2-of-3 on the signer page (nile-gov-server.mjs).
// msig-first mode ("mode": "msig-first", no "governance"): the multisig is deployed first and holds the
// Timelock roles from the start, so no account permission change is needed at any point.
//
//   node scripts/nile-deploy.mjs [--config nile-sync-config.local.json]
//   node scripts/nile-deploy.mjs --execute [--config nile-sync-config.local.json]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { MSIG_FIRST_MODE, NILE } from './gov-core.mjs';
import { NILE_HOST, createChain, deploymentBuildId, errorInterface, loadArtifacts, readEnvValue, root } from './chain.mjs';
import { deployGovernedStack, parseGovConfig } from './gov-deploy.mjs';
import { checkAccountPermissions } from './tre-core.mjs';

const require = createRequire(import.meta.url);
const { TronWeb } = require('tronweb');
const { normalizeTronAddress } = require('./tron-address.cjs');

const FEE_LIMIT = 1_000_000_000;
/** Energy measured on TRE (java-tron 4.8.2) for the five deployments and two role calls, plus 15 %. */
const ESTIMATED_ENERGY = Math.ceil((1_262_253 + 2_375_682 + 2_703_910 + 1_594_483 + 3_213_566 + 23_408 + 8_008) * 1.15);
/** msig-first also deploys SyncNodeMultisig (TRE-measured), plus 15 %. */
const ESTIMATED_MULTISIG_ENERGY = Math.ceil(1_375_249 * 1.15);
const ENV_FILE = path.resolve(root, '..', 'tron-policy', '.env');
const REPRODUCTION = path.resolve(root, '..', 'tron-policy', 'verification', 'reproduction-nile.json');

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

function check(name, pass, detail = null) {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
}

try {
  if (!fs.existsSync(configPath)) throw Error(`Missing ${path.basename(configPath)}; copy nile-sync-config.example.json and fill in addresses only`);
  const config = parseGovConfig(JSON.parse(fs.readFileSync(configPath, 'utf8')));
  if (config.network !== 'nile') throw Error('config.network must be "nile"');
  const msigFirst = config.mode === MSIG_FIRST_MODE;
  if (manifestFile === configPath) throw Error('Config file name must end in config.json or config.local.json');
  const stateFile = path.join(root, 'cache', msigFirst ? 'nile-msig-first-deploy-state.json' : 'nile-deploy-state.json');
  console.log(`mode  ${config.mode}`);
  const key = readEnvValue(ENV_FILE, 'NILE_DEPLOYER_PRIVATE_KEY') ?? '';
  if (!/^[0-9a-fA-F]{64}$/.test(key)) throw Error('NILE_DEPLOYER_PRIVATE_KEY in ../tron-policy/.env must be 64 hex characters');
  const apiKey = readEnvValue(ENV_FILE, 'TRONGRID_API_KEY');
  const artifacts = loadArtifacts(deploymentBuildId({ manifestFile, stateFile }));
  console.log(`build ${artifacts.buildId}`);
  const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers: apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {}, errors: errorInterface(artifacts) });
  const deployer = normalizeTronAddress(TronWeb.address.fromPrivateKey(key));

  check('node is Nile', (await chain.assertChain()) === NILE.chainId, String(NILE.chainId));
  check('deployer is not a governance role', ![config.governance, ...config.signers, config.nodeOwner].filter(Boolean).some((a) => a.hex41 === deployer.hex41), deployer.base58);
  const reproduction = JSON.parse(fs.readFileSync(REPRODUCTION, 'utf8'));
  const permit2Hash = await chain.runtimeHash(NILE.permit2Hex41);
  check('Nile Permit2 matches the reproduced build', reproduction.runtimeWithoutMetadataMatches === true && permit2Hash === reproduction.onChainRuntimeHash, NILE.permit2);

  const energyFee = await chain.chainParameter('getEnergyFee');
  const res = await chain.http('wallet/getaccountresource', { address: deployer.hex41, visible: false });
  const energyAvailable = Math.max(0, Number(res?.EnergyLimit ?? 0) - Number(res?.EnergyUsed ?? 0));
  const balanceTrx = Number((await chain.getAccount(deployer.hex41))?.balance ?? 0) / 1e6;
  const estimatedEnergy = ESTIMATED_ENERGY + (msigFirst ? ESTIMATED_MULTISIG_ENERGY : 0);
  const needTrx = Math.ceil((Math.max(0, estimatedEnergy - energyAvailable) * energyFee) / 1e6) + 20;
  check('deployer can pay for the deployment', balanceTrx >= needTrx, `balance ${balanceTrx} TRX, staked energy ${energyAvailable}, estimate ~${needTrx} TRX at ${energyFee} sun/energy`);

  if (msigFirst) {
    console.log('note  msig-first: the Timelock roles go to the multisig at deployment; no account permission change is needed');
  } else {
    const account = await chain.getAccount(config.governance.hex41);
    const permProblems = checkAccountPermissions(account, { signers: config.signers.map((s) => s.base58), threshold: config.threshold });
    check('governance account is already 2-of-3 over A/B/C (trigger-only active)', permProblems.length === 0, permProblems.length ? `${permProblems.join(', ')} — convert it on the signer page first` : config.governance.base58);
  }
  if (fs.existsSync(stateFile)) console.log(`note  resuming from ${path.relative(root, stateFile)} (${Object.keys(JSON.parse(fs.readFileSync(stateFile, 'utf8')).steps).length} recorded steps)`);

  if (!execute) {
    console.log('\nPreflight PASS. Nothing was sent. Re-run with --execute to deploy on Nile.');
  } else {
    const signer = new TronWeb({ fullHost: NILE_HOST, headers: apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {}, privateKey: key });
    const manifest = await deployGovernedStack({
      chain, config, artifacts, permit2Hex41: NILE.permit2Hex41, expectedPermit2Hash: reproduction.onChainRuntimeHash,
      deployer: { hex41: deployer.hex41, base58: deployer.base58, sign: (tx) => signer.trx.sign(tx) },
      stateFile, manifestFile, feeLimit: FEE_LIMIT,
    });
    console.log(`\nNile deployment PASS. Manifest: ${path.relative(root, manifestFile)}`);
    for (const [k, v] of Object.entries(manifest.base58)) console.log(`  ${k.padEnd(13)} ${v}`);
  }
} catch (e) {
  console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
  process.exitCode = 1;
}

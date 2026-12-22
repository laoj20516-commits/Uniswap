// Nile deployer for SyncAccountFactory (its constructor deploys the SyncAccount implementation). Preflight by
// default: Nile chain id, ALLOW_TVM_OSAKA and a live P256VERIFY probe (which energy column applies), current
// build, deployer resources. --execute broadcasts the single deployment once with the Nile-only deployer key
// from ../tron-policy/.env (never printed), records the txID before sending, resolves an unknown outcome from
// the chain without resending, then checks both runtimes against build-tvm byte for byte (immutables masked
// and checked by value). Writes the manifest (default nile-account-manifest.local.json, which records the v1
// factory; a later factory needs its own --manifest file) and never overwrites one.
//
//   node scripts/nile-deploy-account.mjs [--manifest <file>]            # preflight only, sends nothing
//   node scripts/nile-deploy-account.mjs [--manifest <file>] --execute  # deploy on Nile
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { NILE } from './gov-core.mjs';
import { NILE_HOST, BUILD_DIR, PINNED_BUILDS, createChain, currentBuildId, immutableValues, maskImmutables, readEnvValue, root, toEvm } from './chain.mjs';
import { SIGNER_KIND_K1 } from './account-core.mjs';
import { WYCHEPROOF_P256, p256ProbeInitCode } from './tre-enable-osaka.mjs';

const require = createRequire(import.meta.url);
const { TronWeb } = require('tronweb');
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

const FEE_LIMIT = 1_000_000_000;
/** Energy of the same deployment on TRE (java-tron 4.8.2, same build), plus 15 %. */
const ESTIMATED_ENERGY = Math.ceil(4_170_109 * 1.15);
const ENV_FILE = path.resolve(root, '..', 'tron-policy', '.env');
const argv = process.argv.slice(2);
let execute = false;
let MANIFEST_FILE = path.join(root, 'nile-account-manifest.local.json');
try {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--execute') execute = true;
    else if (argv[i] === '--manifest') MANIFEST_FILE = path.resolve(root, argv[++i] ?? '');
    else throw Error('Unknown argument ' + argv[i]);
  }
  if (!MANIFEST_FILE.endsWith('.local.json')) throw Error('--manifest must be a *.local.json file');
} catch (e) {
  console.error('REFUSED: ' + e.message);
  process.exit(2);
}
const STATE_FILE = path.join(root, 'cache', path.basename(MANIFEST_FILE, '.local.json') + '-deploy-state.json');

const checks = [];
function check(name, pass, detail = null) {
  checks.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
};
const word = (hex41) => '0x' + '0'.repeat(24) + hex41.slice(2);

async function waitFinal(chain, txID) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const s = await chain.chainStatus(txID);
      if (s.status === 'SUCCESS' || s.status === 'FAILED') return s;
    } catch {
      /* node busy; keep polling */
    }
    await sleep(3000);
  }
  return null;
}

try {
  if (fs.existsSync(MANIFEST_FILE)) throw Error(`${path.basename(MANIFEST_FILE)} already exists; that SyncAccountFactory is deployed on Nile`);
  const key = readEnvValue(ENV_FILE, 'NILE_DEPLOYER_PRIVATE_KEY') ?? '';
  if (!/^[0-9a-fA-F]{64}$/.test(key)) throw Error('NILE_DEPLOYER_PRIVATE_KEY in ../tron-policy/.env must be 64 hex characters');
  const apiKey = readEnvValue(ENV_FILE, 'TRONGRID_API_KEY');
  const headers = apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {};
  const buildId = currentBuildId();
  const factoryArt = readJson(path.join(BUILD_DIR, 'SyncAccountFactory.json'));
  const accountArt = readJson(path.join(BUILD_DIR, 'SyncAccount.json'));
  const AF = new ethers.Interface(factoryArt.abi);
  const ACC = new ethers.Interface(accountArt.abi);
  const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers, errors: new ethers.Interface([...AF.fragments, ...ACC.fragments].filter((f) => f.type === 'error')) });
  const deployer = normalizeTronAddress(TronWeb.address.fromPrivateKey(key));

  check('node is Nile', (await chain.assertChain()) === NILE.chainId, String(NILE.chainId));
  check('build is a new content-addressed build (not a pinned, already deployed one)', !PINNED_BUILDS[buildId], buildId);
  const osaka = (await chain.chainParameter('getAllowTvmOsaka')) ?? 0;
  const probe = await chain.http('wallet/triggerconstantcontract', { owner_address: deployer.hex41, data: p256ProbeInitCode(WYCHEPROOF_P256), visible: false });
  const probed = probe?.result?.result === true ? probe?.constant_result?.[0] ?? '' : null;
  const native = osaka === 1 && probed === '0'.repeat(63) + '1';
  check('P-256 verification path on Nile', osaka === 1 ? native : probed === '', native
    ? `getAllowTvmOsaka 1, P256VERIFY(0x100) accepts the Wycheproof vector (energy ${probe?.energy_used}) → estimate with the P256VERIFY column`
    : `getAllowTvmOsaka ${osaka}, 0x100 empty → estimate with the Solidity column`);

  const energyFee = await chain.chainParameter('getEnergyFee');
  const res = await chain.http('wallet/getaccountresource', { address: deployer.hex41, visible: false });
  const energyAvailable = Math.max(0, Number(res?.EnergyLimit ?? 0) - Number(res?.EnergyUsed ?? 0));
  const balanceTrx = Number((await chain.getAccount(deployer.hex41))?.balance ?? 0) / 1e6;
  const needTrx = Math.ceil((Math.max(0, ESTIMATED_ENERGY - energyAvailable) * energyFee) / 1e6) + 10;
  check('deployer can pay for the deployment', balanceTrx >= needTrx, `${deployer.base58}: balance ${balanceTrx} TRX, staked energy ${energyAvailable}, estimate ~${needTrx} TRX (${ESTIMATED_ENERGY} energy at ${energyFee} sun)`);

  let state = fs.existsSync(STATE_FILE) ? readJson(STATE_FILE) : null;
  if (state) {
    check('resumable state is for this build and deployer', state.buildId === buildId && state.deployerHex41 === deployer.hex41, `${state.buildId} / ${state.deployerHex41}`);
    const s = await chain.chainStatus(state.txID);
    console.log(`note  ${path.relative(root, STATE_FILE)}: deployment ${state.txID} is ${s.status} on chain`);
    if (s.status === 'FAILED') throw Error(`deployment ${state.txID} FAILED on chain (${s.revert ?? s.receiptResult}); inspect it before deploying again`);
    if (s.status === 'NOT_FOUND' && Date.now() > state.expiration + 60_000) {
      console.log('note  the recorded deployment expired without reaching the chain; a new one may be built');
      fs.rmSync(STATE_FILE);
      state = null;
    } else if (s.status !== 'SUCCESS') {
      throw Error(`deployment ${state.txID} is ${s.status} and not expired yet; check the chain again later, do not resend`);
    }
  }

  if (!execute && !state) {
    console.log('\nPreflight PASS. Nothing was sent. Re-run with --execute to deploy SyncAccountFactory on Nile.');
  } else {
    if (!state) {
      const tx = await chain.buildDeploy({ ownerHex41: deployer.hex41, name: 'SyncAccountFactory', abi: factoryArt.abi, bytecode: factoryArt.evm.bytecode.object.replace(/^0x/, ''), parameter: '', feeLimit: FEE_LIMIT });
      state = { buildId, deployerHex41: deployer.hex41, txID: tx.txID, expiration: tx.raw_data.expiration, recordedAt: new Date().toISOString() };
      writeJson(STATE_FILE, state);
      const signer = new TronWeb({ fullHost: NILE_HOST, headers, privateKey: key });
      const sent = await chain.broadcastOnce(await signer.trx.sign(tx));
      if (sent.result === false) {
        fs.rmSync(STATE_FILE);
        throw Error(`node refused the deployment (${sent.code}): ${sent.message}`);
      }
      console.log(sent.result === true ? `sent  ${tx.txID}` : `note  broadcast response unknown (${sent.error}); checking the chain for ${tx.txID}, not resending`);
    }
    const r = await waitFinal(chain, state.txID);
    if (!r) throw Error(`outcome of ${state.txID} unknown after 2 minutes; check the chain, do not resend`);
    check('SyncAccountFactory deployment SUCCESS', r.status === 'SUCCESS' && !!r.contractHex41, `${state.txID} block ${r.blockNumber} energy ${r.energy} fee ${r.feeSun / 1e6} TRX`);

    const factory = normalizeTronAddress(r.contractHex41);
    const implementation = normalizeTronAddress('41' + String(await chain.view(factory.hex41, AF, 'accountImplementation')).slice(2).toLowerCase());
    const factoryCode = await chain.runtimeCode(factory.hex41);
    const implCode = await chain.runtimeCode(implementation.hex41);
    const fRefs = factoryArt.evm.deployedBytecode.immutableReferences;
    const iRefs = accountArt.evm.deployedBytecode.immutableReferences;
    check('factory runtime = build-tvm SyncAccountFactory (immutables masked)', maskImmutables(factoryCode, fRefs) === maskImmutables(factoryArt.evm.deployedBytecode.object, fRefs), ethers.keccak256(factoryCode));
    check('implementation runtime = build-tvm SyncAccount (immutables masked)', maskImmutables(implCode, iRefs) === maskImmutables(accountArt.evm.deployedBytecode.object, iRefs), ethers.keccak256(implCode));
    const fImm = Object.values(immutableValues(factoryCode, fRefs));
    check('factory immutable accountImplementation = implementation', fImm.length === 1 && fImm[0].length === 1 && fImm[0][0] === word(implementation.hex41));
    const iImm = Object.values(immutableValues(implCode, iRefs)).map((v) => v.join(',')).sort();
    check('implementation immutables = { factory, self }', JSON.stringify(iImm) === JSON.stringify([word(factory.hex41), word(implementation.hex41)].sort()));
    check('implementation.factory() = factory', String(await chain.view(implementation.hex41, ACC, 'factory')).toLowerCase() === toEvm(factory.hex41));
    const init = await chain.simulate(deployer.hex41, implementation.hex41, ACC, 'initialize', [[[SIGNER_KIND_K1, toEvm(deployer.hex41), ethers.ZeroHash, ethers.ZeroHash, 1]], 1]);
    check('implementation cannot be initialized directly', !init.ok, init.ok ? 'initialize succeeded' : init.reason);

    writeJson(MANIFEST_FILE, {
      network: 'nile',
      chainId: NILE.chainId,
      buildId,
      p256: native ? 'P256VERIFY' : 'solidity',
      hex41: { factory: factory.hex41, implementation: implementation.hex41, deployer: deployer.hex41 },
      base58: { factory: factory.base58, implementation: implementation.base58, deployer: deployer.base58 },
      runtimeHashes: { factory: ethers.keccak256(factoryCode), implementation: ethers.keccak256(implCode) },
      deployment: { txID: state.txID, blockNumber: r.blockNumber, energy: r.energy, feeSun: r.feeSun },
      checks,
      writtenAt: new Date().toISOString(),
    });
    fs.rmSync(STATE_FILE);
    console.log(`\nNile SyncAccountFactory deployment PASS. Manifest: ${path.basename(MANIFEST_FILE)}`);
    console.log(`  factory         ${factory.base58}`);
    console.log(`  implementation  ${implementation.base58}`);
  }
} catch (e) {
  console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
  process.exitCode = 1;
}

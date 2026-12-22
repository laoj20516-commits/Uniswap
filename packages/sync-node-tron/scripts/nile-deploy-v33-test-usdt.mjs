// Nile deployer for SyncNodeNileTestUSDT — a TEST token (symbol TEST-USDT, 6 decimals) for rehearsing the V3.3
// vault flow. It is NOT USDT; a vault that works with it says nothing about real USDT compatibility. Preflight by
// default: pinned Nile genesis + config checkpoint on walletsolidity first, then creation simulation and resources.
// --execute: writeJsonAtomic persists {txID, expiration, unsignedTx, buildHeadBlock} before broadcast; on restart look
// up that txID first. Lock release, a missing manifest, a query timeout, or an expired NOT_FOUND alone must not
// rebuild — only proven absence (v33-deploy-resume rebuildVerdict). Same-host --execute lock is extra, not a
// cross-machine guarantee. After SUCCESS + solid receipt: runtime / labels / mint / transfer checks, then an
// exclusive manifest (nile-v33-test-usdt-manifest.local.json) for the vault config's tokenManifest.
//
//   node scripts/nile-deploy-v33-test-usdt.mjs [--config nile-v33-test-usdt-config.local.json]
//   node scripts/nile-deploy-v33-test-usdt.mjs --execute [--config nile-v33-test-usdt-config.local.json]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { NILE } from './gov-core.mjs';
import { NILE_HOST, BUILD_DIR, createChain, currentBuildId, immutableValues, maskImmutables, readEnvValue, root, toEvm } from './chain.mjs';
import {
  TEST_USDT_CONTRACT,
  TEST_USDT_DECIMALS,
  TEST_USDT_SYMBOL,
  classifyTokenReturn,
  encodeTestTokenConstructor,
  parseTestTokenConfig,
} from './v33-deploy.mjs';
import { clearPendingDeploy, persistPendingDeploy, resumePendingDeploy, writeJsonAtomic } from './v33-deploy-resume.mjs';
import { NILE_GENESIS_BLOCK_ID, verifyNileNetwork, waitSolidDeployment } from './v33-network.mjs';
import { acquireRunLock, writeJsonExclusive } from './v33-run-lock.mjs';

const require = createRequire(import.meta.url);
const { TronWeb } = require('tronweb');
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

const MAX_FEE_LIMIT_SUN = 1_000_000_000;
const ENV_FILE = path.resolve(root, '..', 'tron-policy', '.env');

const argv = process.argv.slice(2);
let execute = false;
let configPath = path.join(root, 'nile-v33-test-usdt-config.local.json');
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
const stateFile = path.join(root, 'cache', 'nile-v33-test-usdt-deploy-state.json');
const lockFile = path.join(root, 'cache', 'nile-v33-test-usdt-deploy.lock');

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

let releaseLock = null;
try {
  if (execute) releaseLock = acquireRunLock(lockFile);
  if (!fs.existsSync(configPath)) throw Error(`Missing ${path.basename(configPath)}; copy nile-v33-test-usdt-config.example.json`);
  if (manifestFile === configPath) throw Error('Config file name must end in config.json or config.local.json');
  if (fs.existsSync(manifestFile)) throw Error(`${path.basename(manifestFile)} already exists; that TEST token is recorded as deployed`);
  const config = parseTestTokenConfig(readJson(configPath));
  const key = readEnvValue(ENV_FILE, 'NILE_DEPLOYER_PRIVATE_KEY') ?? '';
  if (!/^[0-9a-fA-F]{64}$/.test(key)) throw Error('NILE_DEPLOYER_PRIVATE_KEY in ../tron-policy/.env must be 64 hex characters');
  const apiKey = readEnvValue(ENV_FILE, 'TRONGRID_API_KEY');
  const headers = apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {};
  const buildId = currentBuildId();
  const art = readJson(path.join(BUILD_DIR, TEST_USDT_CONTRACT + '.json'));
  const T = new ethers.Interface(art.abi);
  const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers, errors: T });
  const deployer = normalizeTronAddress(TronWeb.address.fromPrivateKey(key));

  console.log('TEST TOKEN ONLY — SyncNodeNileTestUSDT is not USDT and proves nothing about real USDT compatibility.');
  check('node is Nile', (await chain.assertChain()) === NILE.chainId, String(NILE.chainId));
  const network = await verifyNileNetwork(chain, { checkpoint: config.checkpoint });
  check('solid genesis is the pinned Nile genesis', network.genesisBlockId === NILE_GENESIS_BLOCK_ID, network.genesisBlockId);
  check(
    'config checkpoint is solidified and matches walletsolidity',
    network.checkpointHeight === config.checkpoint.height && network.checkpointBlockId === config.checkpoint.blockId,
    `#${network.checkpointHeight} ${network.checkpointBlockId}`,
  );
  console.log(`note  solid head (evidence only) #${network.solidHeadEvidence.height} ${network.solidHeadEvidence.blockId}`);
  console.log(`note  minter = deployer ${deployer.base58}; initial supply ${config.initialSupply} units (${Number(config.initialSupply) / 10 ** TEST_USDT_DECIMALS} ${TEST_USDT_SYMBOL}) to ${config.initialHolder.base58}`);

  const parameter = encodeTestTokenConstructor({ initialHolderHex41: config.initialHolder.hex41, initialSupply: config.initialSupply });
  const bytecode = art.evm.bytecode.object.replace(/^0x/, '');
  const sim = await chain.http('wallet/triggerconstantcontract', { owner_address: deployer.hex41, data: bytecode + parameter, visible: false });
  const simulatedEnergy = Number(sim?.energy_used ?? 0);
  check('creation simulates successfully', sim?.result?.result === true && simulatedEnergy > 0, `energy ${simulatedEnergy}`);
  const energyFee = await chain.chainParameter('getEnergyFee');
  const estimatedEnergy = Math.ceil(simulatedEnergy * 1.2);
  const feeLimit = Math.min(MAX_FEE_LIMIT_SUN, Math.ceil(simulatedEnergy * 1.5) * energyFee);
  const res = await chain.http('wallet/getaccountresource', { address: deployer.hex41, visible: false });
  const energyAvailable = Math.max(0, Number(res?.EnergyLimit ?? 0) - Number(res?.EnergyUsed ?? 0));
  const balanceTrx = Number((await chain.getAccount(deployer.hex41))?.balance ?? 0) / 1e6;
  const needTrx = Math.ceil((Math.max(0, estimatedEnergy - energyAvailable) * energyFee) / 1e6) + 10;
  check(
    'deployer can pay for the deployment (estimate only — not a success guarantee)',
    balanceTrx >= needTrx,
    `${deployer.base58}: balance ${balanceTrx} TRX, staked energy ${energyAvailable}, estimate ~${needTrx} TRX (${estimatedEnergy} energy at ${energyFee} sun), fee_limit ${feeLimit / 1e6} TRX`,
  );

  let state = fs.existsSync(stateFile) ? readJson(stateFile) : null;
  if (state) {
    check(
      'resumable state is for this build, deployer and config',
      state.buildId === buildId && state.deployerHex41 === deployer.hex41 && state.parameter === parameter,
      state.txID,
    );
    state = await resumePendingDeploy(chain, stateFile, state);
  }

  if (!execute && !state) {
    console.log(`\nPreflight PASS. Nothing was sent. Re-run with --execute to deploy ${TEST_USDT_CONTRACT} (TEST token) on Nile.`);
  } else {
    if (!state) {
      if (!execute) throw Error('no pending deploy state; nothing to resume (preflight only)');
      const buildHead = await chain.latestBlock();
      const tx = await chain.buildDeploy({ ownerHex41: deployer.hex41, name: TEST_USDT_CONTRACT, abi: art.abi, bytecode, parameter, feeLimit });
      state = persistPendingDeploy(stateFile, {
        buildId,
        deployerHex41: deployer.hex41,
        parameter,
        buildHeadBlock: buildHead.number,
        txID: tx.txID,
        expiration: tx.raw_data.expiration,
        feeLimit,
        unsignedTx: tx,
        recordedAt: new Date().toISOString(),
      });
      const signer = new TronWeb({ fullHost: NILE_HOST, headers, privateKey: key });
      const signed = await signer.trx.sign(structuredClone(tx));
      if (signed.txID !== tx.txID || signed.raw_data_hex !== tx.raw_data_hex) {
        throw Error('signed deployment differs from the persisted unsignedTx; not sent');
      }
      const sent = await chain.broadcastOnce(signed);
      writeJsonAtomic(stateFile, {
        ...state,
        broadcast: { result: sent.result, code: sent.code ?? null, message: sent.message ?? sent.error ?? null, at: new Date().toISOString() },
      });
      if (sent.result === false) {
        throw Error(
          `node refused the deployment (${sent.code}): ${sent.message}; txID ${tx.txID} kept in ${path.basename(stateFile)} — ` +
            'a new create is built only after confirmed NOT_FOUND past expiration',
        );
      }
      console.log(
        sent.result === true
          ? `sent  ${tx.txID}`
          : `note  broadcast response unknown (${sent.error}); checking the chain for ${tx.txID}, not resending`,
      );
    }
    const r = await waitFinal(chain, state.txID);
    if (!r) throw Error(`outcome of ${state.txID} unknown after 2 minutes; state kept, query the chain, do not resend`);
    check(`${TEST_USDT_CONTRACT} deployment SUCCESS (full node)`, r.status === 'SUCCESS' && !!r.contractHex41, `${state.txID} block ${r.blockNumber} energy ${r.energy} fee ${r.feeSun / 1e6} TRX`);
    const solid = await waitSolidDeployment(chain, state.txID);
    if (!solid) throw Error(`${state.txID} is not solidified yet; re-run later (the state file resumes it), do not resend`);
    check('deployment receipt is solidified (walletsolidity, SUCCESS, CreateSmartContract)', true, `block ${solid.blockNumber} ≤ solid head ${solid.solidHeight}`);
    check('solidified contract address = full-node contract address', solid.contractHex41 === r.contractHex41, solid.contractHex41);

    const token = normalizeTronAddress(solid.contractHex41);
    const code = await chain.runtimeCode(token.hex41);
    const refs = art.evm.deployedBytecode.immutableReferences;
    check(`runtime = build-tvm ${TEST_USDT_CONTRACT} (immutables masked)`, !!code && maskImmutables(code, refs) === maskImmutables(art.evm.deployedBytecode.object, refs), code ? ethers.keccak256(code) : 'no code');
    const imm = Object.values(immutableValues(code, refs));
    check('immutable minter = deployer', imm.length === 1 && imm[0].length === 1 && imm[0][0] === word(deployer.hex41));
    check('symbol is TEST-USDT', (await chain.view(token.hex41, T, 'symbol')) === TEST_USDT_SYMBOL);
    check('name says not real USDT', String(await chain.view(token.hex41, T, 'name')).includes('not real USDT'));
    check('decimals = 6', Number(await chain.view(token.hex41, T, 'decimals')) === TEST_USDT_DECIMALS);
    check('isTestToken() = true', (await chain.view(token.hex41, T, 'isTestToken')) === true);
    check('totalSupply = initial supply', BigInt(await chain.view(token.hex41, T, 'totalSupply')) === config.initialSupply);
    check('initial holder balance = initial supply', BigInt(await chain.view(token.hex41, T, 'balanceOf', [toEvm(config.initialHolder.hex41)])) === config.initialSupply);
    check('minter() = deployer', String(await chain.view(token.hex41, T, 'minter')).toLowerCase() === toEvm(deployer.hex41));
    const foreignMint = await chain.simulate(token.hex41, token.hex41, T, 'mint', [toEvm(token.hex41), 1n]);
    check('mint by a non-minter reverts', !foreignMint.ok && /NotMinter/.test(foreignMint.reason), foreignMint.ok ? 'mint succeeded' : foreignMint.reason);
    const ownMint = await chain.simulate(deployer.hex41, token.hex41, T, 'mint', [toEvm(deployer.hex41), 1n]);
    check('mint by the deployer simulates successfully', ownMint.ok, ownMint.ok ? null : ownMint.reason);
    const probe = await chain.simulate(config.initialHolder.hex41, token.hex41, T, 'transfer', [toEvm(config.initialHolder.hex41), 1n]);
    const raw = probe.ok ? T.encodeFunctionResult('transfer', probe.result).slice(2) : '';
    check('transfer returns true (vault token rule)', classifyTokenReturn(raw, probe.ok) === 'ok', probe.ok ? raw : probe.reason);

    const runtimeHash = ethers.keccak256(code);
    writeJsonExclusive(manifestFile, {
      network: 'nile',
      chainId: NILE.chainId,
      buildId,
      contract: TEST_USDT_CONTRACT,
      symbol: TEST_USDT_SYMBOL,
      decimals: TEST_USDT_DECIMALS,
      testToken: true,
      notRealUsdt: true,
      warning: 'TEST token for Nile flow rehearsal only. Not USDT; not evidence of real USDT compatibility.',
      initialHolder: config.initialHolder.base58,
      initialSupply: config.initialSupply.toString(10),
      hex41: { token: token.hex41, deployer: deployer.hex41, minter: deployer.hex41 },
      base58: { token: token.base58, deployer: deployer.base58, minter: deployer.base58 },
      runtimeHashes: { token: runtimeHash },
      fingerprint: { genesisBlockId: network.genesisBlockId, checkpointHeight: network.checkpointHeight, checkpointBlockId: network.checkpointBlockId },
      preflightSolidHeadEvidence: network.solidHeadEvidence,
      deployment: { txID: state.txID, blockNumber: r.blockNumber, energy: r.energy, feeSun: r.feeSun, feeLimit: state.feeLimit },
      solidReceipt: { txID: state.txID, blockNumber: solid.blockNumber, solidHeightAtCheck: solid.solidHeight, energy: solid.energy, feeSun: solid.feeSun },
      checks,
      writtenAt: new Date().toISOString(),
    });
    clearPendingDeploy(stateFile, 'deployed');
    console.log(`\nNile ${TEST_USDT_CONTRACT} deployment PASS. Manifest: ${path.basename(manifestFile)}`);
    console.log(`  token        ${token.base58}  (TEST-USDT, not real USDT)`);
  }
} catch (e) {
  console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
  process.exitCode = 1;
} finally {
  releaseLock?.();
}

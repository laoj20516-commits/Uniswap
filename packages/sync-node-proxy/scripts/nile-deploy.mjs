// Nile deployer for packages/sync-node-proxy SyncEngineV2 and NodeProxy. Preflight by default; --execute broadcasts
// once with crash recovery (unsignedTx + txID before send; absence proof before rebuild). Same-host lock only.
// Does not modify packages/sync-node-tron. Reuses its RPC / resume / lock helpers via relative imports.
//
//   node scripts/nile-deploy.mjs --target engine [--config nile-proxy-config.local.json]
//   node scripts/nile-deploy.mjs --target engine --execute
//   node scripts/nile-deploy.mjs --target proxy  --execute   # requires config.engineAddress
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUILD = path.join(root, 'build-tvm');
const SIBLING = path.resolve(root, '..', 'sync-node-tron');
const ENV_FILE = path.resolve(root, '..', 'tron-policy', '.env');
const MAX_FEE_LIMIT_SUN = 1_000_000_000;
const VAULT_MANIFEST = path.join(SIBLING, 'nile-v33-vault-manifest.local.json');

const { ethers } = require(path.join(SIBLING, 'node_modules', 'ethers'));
const { TronWeb } = require(path.join(SIBLING, 'node_modules', 'tronweb'));
const { normalizeTronAddress } = require(path.join(SIBLING, 'scripts', 'tron-address.cjs'));

const chainMod = await import(pathToFileURL(path.join(SIBLING, 'scripts', 'chain.mjs')).href);
const { NILE_HOST, createChain, maskImmutables, readEnvValue } = chainMod;
const { NILE } = await import(pathToFileURL(path.join(SIBLING, 'scripts', 'gov-core.mjs')).href);
const { NILE_GENESIS_BLOCK_ID, verifyNileNetwork, waitSolidDeployment } = await import(
  pathToFileURL(path.join(SIBLING, 'scripts', 'v33-network.mjs')).href
);
const { clearPendingDeploy, persistPendingDeploy, resumePendingDeploy, writeJsonAtomic } = await import(
  pathToFileURL(path.join(SIBLING, 'scripts', 'v33-deploy-resume.mjs')).href
);
const { acquireRunLock, writeJsonExclusive } = await import(pathToFileURL(path.join(SIBLING, 'scripts', 'v33-run-lock.mjs')).href);

const argv = process.argv.slice(2);
let execute = false;
let target = null;
let configPath = path.join(root, 'nile-proxy-config.local.json');
try {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--execute') execute = true;
    else if (argv[i] === '--target' && argv[i + 1]) target = argv[(i += 1)];
    else if (argv[i] === '--config' && argv[i + 1]) configPath = path.resolve(root, argv[(i += 1)]);
    else throw Error('Unknown argument ' + argv[i]);
  }
  if (target !== 'engine' && target !== 'proxy') throw Error('--target must be engine or proxy');
} catch (e) {
  console.error('REFUSED: ' + e.message);
  process.exit(2);
}

const stateFile = path.join(root, 'cache', `nile-proxy-${target}-deploy-state.json`);
const lockFile = path.join(root, 'cache', `nile-proxy-${target}-deploy.lock`);
const manifestFile = path.join(root, `nile-proxy-${target}-manifest.local.json`);
const coder = ethers.AbiCoder.defaultAbiCoder();
const toEvm = (hex41) => '0x' + hex41.slice(2);
const word = (hex41) => '0x' + '0'.repeat(24) + hex41.slice(2);
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

const checks = [];
function check(name, pass, detail = null) {
  checks.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFinal(chain, txID) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const s = await chain.chainStatus(txID);
      if (s.status === 'SUCCESS' || s.status === 'FAILED') return s;
    } catch {
      /* keep polling */
    }
    await sleep(3000);
  }
  return null;
}

function parseCheckpoint(raw) {
  if (!raw || typeof raw !== 'object') throw Error('config.checkpoint required');
  if (!Number.isSafeInteger(raw.height) || raw.height < 1) throw Error('checkpoint.height must be a positive integer');
  const blockId = String(raw.blockId ?? '').replace(/^0x/i, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(blockId)) throw Error('checkpoint.blockId must be 32-byte hex');
  return { height: raw.height, blockId };
}

function parseConfig(raw) {
  if (!raw || raw.network !== 'nile') throw Error('config.network must be "nile"');
  const token = normalizeTronAddress(raw.token);
  const ops = normalizeTronAddress(raw.ops);
  if (token.hex41 === ops.hex41) throw Error('token and ops must differ');
  let engineAddress = null;
  if (raw.engineAddress) engineAddress = normalizeTronAddress(raw.engineAddress);
  return { token, ops, engineAddress, checkpoint: parseCheckpoint(raw.checkpoint), note: raw.note ?? null };
}

function requireVaultOps(ops) {
  if (!fs.existsSync(VAULT_MANIFEST)) throw Error(`${path.basename(VAULT_MANIFEST)} missing; deploy vault C first`);
  const vault = readJson(VAULT_MANIFEST);
  if (vault.base58?.vault !== ops.base58 || vault.hex41?.vault !== ops.hex41) {
    throw Error(`config.ops ${ops.base58} is not the deployed vault C ${vault.base58?.vault} (placeholder ops refuse deploy)`);
  }
  if (vault.solidReceipt?.txID !== vault.deployment?.txID) throw Error('vault manifest has no solidified receipt');
  return vault;
}

function buildIdOfThisPackage() {
  const meta = readJson(path.join(BUILD, 'compiler.json'));
  if (meta.package !== 'sync-node-proxy' || typeof meta.buildId !== 'string') throw Error('build-tvm/compiler.json is not sync-node-proxy');
  return meta.buildId;
}

let releaseLock = null;
try {
  if (execute) releaseLock = acquireRunLock(lockFile);
  if (!fs.existsSync(configPath)) throw Error(`Missing ${path.basename(configPath)}`);
  if (fs.existsSync(manifestFile)) throw Error(`${path.basename(manifestFile)} already exists; ${target} is recorded as deployed`);

  const config = parseConfig(readJson(configPath));
  if (config.note) console.log('note  ' + config.note);
  const vault = requireVaultOps(config.ops);
  console.log(`note  ops pinned to vault C ${config.ops.base58} (tx ${vault.deployment.txID})`);

  const key = readEnvValue(ENV_FILE, 'NILE_DEPLOYER_PRIVATE_KEY') ?? '';
  if (!/^[0-9a-fA-F]{64}$/.test(key)) throw Error('NILE_DEPLOYER_PRIVATE_KEY in ../tron-policy/.env must be 64 hex');
  const apiKey = readEnvValue(ENV_FILE, 'TRONGRID_API_KEY');
  const headers = apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {};
  const buildId = buildIdOfThisPackage();
  const artName = target === 'engine' ? 'SyncEngineV2' : 'NodeProxy';
  const art = readJson(path.join(BUILD, artName + '.json'));
  const iface = new ethers.Interface(art.abi);
  const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers, errors: iface });
  const deployer = normalizeTronAddress(TronWeb.address.fromPrivateKey(key));

  check('node is Nile', (await chain.assertChain()) === NILE.chainId, String(NILE.chainId));
  const network = await verifyNileNetwork(chain, { checkpoint: config.checkpoint });
  check('solid genesis is the pinned Nile genesis', network.genesisBlockId === NILE_GENESIS_BLOCK_ID, network.genesisBlockId);
  check(
    'config checkpoint is solidified and matches walletsolidity',
    network.checkpointHeight === config.checkpoint.height && network.checkpointBlockId === config.checkpoint.blockId,
    `#${network.checkpointHeight} ${network.checkpointBlockId}`,
  );
  console.log(`note  solid head (evidence only) #${network.solidHeadEvidence.height} ${network.solidHeadEvidence.blockId}`);

  let parameter;
  let postDeploy;
  if (target === 'engine') {
    const tokenCode = await chain.runtimeCode(config.token.hex41);
    check('token has runtime code', !!tokenCode, config.token.base58);
    parameter = coder.encode(['address', 'address'], [toEvm(config.token.hex41), toEvm(config.ops.hex41)]).slice(2);
    postDeploy = async (contract) => {
      const code = await chain.runtimeCode(contract.hex41);
      const refs = art.evm.deployedBytecode.immutableReferences;
      check(`${artName} runtime = build-tvm (immutables masked)`, !!code && maskImmutables(code, refs) === maskImmutables(art.evm.deployedBytecode.object, refs), code ? ethers.keccak256(code) : 'no code');
      check('on-chain token() = config.token', String(await chain.view(contract.hex41, iface, 'token')).toLowerCase() === toEvm(config.token.hex41));
      check('on-chain ops() = vault C', String(await chain.view(contract.hex41, iface, 'ops')).toLowerCase() === toEvm(config.ops.hex41));
      const direct = await chain.simulate(deployer.hex41, contract.hex41, iface, 'sync', [toEvm(config.token.hex41), 1n]);
      check('direct Engine.sync is rejected (ProxyRequired)', !direct.ok, direct.ok ? 'sync succeeded' : direct.reason);
      return { runtimeHash: ethers.keccak256(code), token: config.token.base58, ops: config.ops.base58 };
    };
  } else {
    if (!config.engineAddress) throw Error('config.engineAddress required for --target proxy');
    const engineCode = await chain.runtimeCode(config.engineAddress.hex41);
    check('engineAddress has runtime code', !!engineCode, config.engineAddress.base58);
    const E = new ethers.Interface(readJson(path.join(BUILD, 'SyncEngineV2.json')).abi);
    check('engine token() = config.token', String(await chain.view(config.engineAddress.hex41, E, 'token')).toLowerCase() === toEvm(config.token.hex41));
    check('engine ops() = vault C', String(await chain.view(config.engineAddress.hex41, E, 'ops')).toLowerCase() === toEvm(config.ops.hex41));
    parameter = coder.encode(['address'], [toEvm(config.engineAddress.hex41)]).slice(2);
    postDeploy = async (contract) => {
      const code = await chain.runtimeCode(contract.hex41);
      const refs = art.evm.deployedBytecode.immutableReferences;
      check(`${artName} runtime = build-tvm (immutables masked)`, !!code && maskImmutables(code, refs) === maskImmutables(art.evm.deployedBytecode.object, refs), code ? ethers.keccak256(code) : 'no code');
      check('proxy.implementation() = engine', String(await chain.view(contract.hex41, iface, 'implementation')).toLowerCase() === toEvm(config.engineAddress.hex41));
      return { runtimeHash: ethers.keccak256(code), engine: config.engineAddress.base58, ops: config.ops.base58, token: config.token.base58 };
    };
  }

  const bytecode = art.evm.bytecode.object.replace(/^0x/, '');
  const sim = await chain.http('wallet/triggerconstantcontract', { owner_address: deployer.hex41, data: bytecode + parameter, visible: false });
  const simulatedEnergy = Number(sim?.energy_used ?? 0);
  check(`${artName} creation simulates successfully`, sim?.result?.result === true && simulatedEnergy > 0, `energy ${simulatedEnergy}`);
  const energyFee = await chain.chainParameter('getEnergyFee');
  const estimatedEnergy = Math.ceil(simulatedEnergy * 1.2);
  const feeLimit = Math.min(MAX_FEE_LIMIT_SUN, Math.ceil(simulatedEnergy * 1.5) * energyFee);
  const res = await chain.http('wallet/getaccountresource', { address: deployer.hex41, visible: false });
  const energyAvailable = Math.max(0, Number(res?.EnergyLimit ?? 0) - Number(res?.EnergyUsed ?? 0));
  const balanceTrx = Number((await chain.getAccount(deployer.hex41))?.balance ?? 0) / 1e6;
  const needTrx = Math.ceil((Math.max(0, estimatedEnergy - energyAvailable) * energyFee) / 1e6) + 10;
  check(
    'deployer can pay (estimate only — not a success guarantee)',
    balanceTrx >= needTrx,
    `${deployer.base58}: balance ${balanceTrx} TRX, staked energy ${energyAvailable}, estimate ~${needTrx} TRX, fee_limit ${feeLimit / 1e6} TRX`,
  );

  const configDigest = ethers.id(JSON.stringify({ target, buildId, token: config.token.hex41, ops: config.ops.hex41, engine: config.engineAddress?.hex41 ?? null, parameter }));
  let state = fs.existsSync(stateFile) ? readJson(stateFile) : null;
  if (state) {
    check('resumable state matches this target / build / config', state.buildId === buildId && state.configDigest === configDigest && state.target === target, state.txID);
    state = await resumePendingDeploy(chain, stateFile, state);
  }

  if (!execute && !state) {
    console.log(`\nPreflight PASS. Nothing was sent. Re-run with --execute to deploy ${artName} on Nile.`);
  } else {
    if (!state) {
      if (!execute) throw Error('no pending state; nothing to resume');
      const buildHead = await chain.latestBlock();
      const tx = await chain.buildDeploy({
        ownerHex41: deployer.hex41,
        name: artName,
        abi: art.abi,
        bytecode,
        parameter,
        feeLimit,
      });
      state = persistPendingDeploy(stateFile, {
        target,
        buildId,
        configDigest,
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
      if (signed.txID !== tx.txID || signed.raw_data_hex !== tx.raw_data_hex) throw Error('signed tx differs from persisted unsignedTx; not sent');
      const sent = await chain.broadcastOnce(signed);
      writeJsonAtomic(stateFile, {
        ...state,
        broadcast: { result: sent.result, code: sent.code ?? null, message: sent.message ?? sent.error ?? null, at: new Date().toISOString() },
      });
      if (sent.result === false) {
        throw Error(`node refused (${sent.code}): ${sent.message}; txID ${tx.txID} kept — do not rebuild without absence proof`);
      }
      console.log(sent.result === true ? `sent  ${tx.txID}` : `note  broadcast unknown (${sent.error}); querying ${tx.txID}, not resending`);
    }

    const r = await waitFinal(chain, state.txID);
    if (!r) throw Error(`outcome of ${state.txID} unknown; state kept, do not resend`);
    check(`${artName} deployment SUCCESS (full node)`, r.status === 'SUCCESS' && !!r.contractHex41, `${state.txID} block ${r.blockNumber} energy ${r.energy} fee ${r.feeSun / 1e6} TRX`);
    const solid = await waitSolidDeployment(chain, state.txID);
    if (!solid) throw Error(`${state.txID} not solidified yet; re-run later, do not resend`);
    check('deployment receipt solidified (walletsolidity)', true, `block ${solid.blockNumber} ≤ solid head ${solid.solidHeight}`);
    check('solidified address = full-node address', solid.contractHex41 === r.contractHex41, solid.contractHex41);

    const contract = normalizeTronAddress(solid.contractHex41);
    const extra = await postDeploy(contract);
    writeJsonExclusive(manifestFile, {
      network: 'nile',
      chainId: NILE.chainId,
      package: 'sync-node-proxy',
      target,
      contract: artName,
      buildId,
      hex41: { [target]: contract.hex41, deployer: deployer.hex41, token: config.token.hex41, ops: config.ops.hex41, ...(config.engineAddress ? { engine: config.engineAddress.hex41 } : {}) },
      base58: { [target]: contract.base58, deployer: deployer.base58, token: config.token.base58, ops: config.ops.base58, ...(config.engineAddress ? { engine: config.engineAddress.base58 } : {}) },
      runtimeHashes: { [target]: extra.runtimeHash },
      fingerprint: { genesisBlockId: network.genesisBlockId, checkpointHeight: network.checkpointHeight, checkpointBlockId: network.checkpointBlockId },
      vault: { base58: vault.base58.vault, deploymentTxID: vault.deployment.txID },
      deployment: { txID: state.txID, blockNumber: r.blockNumber, energy: r.energy, feeSun: r.feeSun, feeLimit: state.feeLimit },
      solidReceipt: { txID: state.txID, blockNumber: solid.blockNumber, solidHeightAtCheck: solid.solidHeight, energy: solid.energy, feeSun: solid.feeSun },
      checks,
      writtenAt: new Date().toISOString(),
    });
    clearPendingDeploy(stateFile, 'deployed');
    console.log(`\nNile ${artName} deployment PASS. Manifest: ${path.basename(manifestFile)}`);
    console.log(`  ${target}  ${contract.base58}`);
    if (target === 'engine') {
      console.log('  next   set config.engineAddress to this address, then: node scripts/nile-deploy.mjs --target proxy');
    } else {
      console.log('  next   V owners approve(Proxy) then V calls Proxy.sync(token, amount)');
    }
  }
} catch (e) {
  console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
  process.exitCode = 1;
} finally {
  releaseLock?.();
}

// Nile deployer for LocalAgentRegistry (no constructor arguments, no owner, no upgrade path). Preflight by default:
// Nile chain id, current content-addressed build, a creation simulation for the energy estimate, deployer
// resources. --execute broadcasts the single deployment once with the Nile-only deployer key from
// ../tron-policy/.env (never printed), records the txID before sending, resolves an unknown outcome from the chain
// without resending, then checks the runtime against build-tvm byte for byte (TIP-712 immutables masked) and the
// on-chain TIP-712 digest against an independent computation. Writes nile-agent-registry-manifest.local.json
// (never overwritten); its registry address and runtime hash are what the agent's --registry-config pins.
//
//   node scripts/nile-deploy-agent-registry.mjs            # preflight only, sends nothing
//   node scripts/nile-deploy-agent-registry.mjs --execute  # deploy on Nile
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { NILE } from './gov-core.mjs';
import { NILE_HOST, BUILD_DIR, PINNED_BUILDS, createChain, currentBuildId, maskImmutables, readEnvValue, root, toEvm } from './chain.mjs';

const require = createRequire(import.meta.url);
const { TronWeb } = require('tronweb');
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

const MAX_FEE_LIMIT_SUN = 1_000_000_000;
const ENV_FILE = path.resolve(root, '..', 'tron-policy', '.env');
const MANIFEST_FILE = path.join(root, 'nile-agent-registry-manifest.local.json');
const STATE_FILE = path.join(root, 'cache', 'nile-agent-registry-deploy-state.json');
const argv = process.argv.slice(2);
const execute = argv.includes('--execute');
if (argv.some((a) => a !== '--execute')) {
  console.error('REFUSED: unknown argument ' + argv.find((a) => a !== '--execute'));
  process.exit(2);
}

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
  if (fs.existsSync(MANIFEST_FILE)) throw Error(`${path.basename(MANIFEST_FILE)} already exists; that LocalAgentRegistry is deployed on Nile`);
  const key = readEnvValue(ENV_FILE, 'NILE_DEPLOYER_PRIVATE_KEY') ?? '';
  if (!/^[0-9a-fA-F]{64}$/.test(key)) throw Error('NILE_DEPLOYER_PRIVATE_KEY in ../tron-policy/.env must be 64 hex characters');
  const apiKey = readEnvValue(ENV_FILE, 'TRONGRID_API_KEY');
  const headers = apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {};
  const buildId = currentBuildId();
  const art = readJson(path.join(BUILD_DIR, 'LocalAgentRegistry.json'));
  const R = new ethers.Interface(art.abi);
  const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers, errors: R });
  const deployer = normalizeTronAddress(TronWeb.address.fromPrivateKey(key));

  check('node is Nile', (await chain.assertChain()) === NILE.chainId, String(NILE.chainId));
  check('build is a new content-addressed build (not a pinned, already deployed one)', !PINNED_BUILDS[buildId], buildId);

  const sim = await chain.http('wallet/triggerconstantcontract', { owner_address: deployer.hex41, data: art.evm.bytecode.object.replace(/^0x/, ''), visible: false });
  const simulatedEnergy = Number(sim?.energy_used ?? 0);
  check('creation simulates successfully', sim?.result?.result === true && simulatedEnergy > 0, `energy ${simulatedEnergy}`);
  const energyFee = await chain.chainParameter('getEnergyFee');
  const estimatedEnergy = Math.ceil(simulatedEnergy * 1.2);
  const feeLimit = Math.min(MAX_FEE_LIMIT_SUN, Math.ceil(simulatedEnergy * 1.5) * energyFee);
  const res = await chain.http('wallet/getaccountresource', { address: deployer.hex41, visible: false });
  const energyAvailable = Math.max(0, Number(res?.EnergyLimit ?? 0) - Number(res?.EnergyUsed ?? 0));
  const balanceTrx = Number((await chain.getAccount(deployer.hex41))?.balance ?? 0) / 1e6;
  const needTrx = Math.ceil((Math.max(0, estimatedEnergy - energyAvailable) * energyFee) / 1e6) + 10;
  check('deployer can pay for the deployment', balanceTrx >= needTrx, `${deployer.base58}: balance ${balanceTrx} TRX, staked energy ${energyAvailable}, estimate ~${needTrx} TRX (${estimatedEnergy} energy at ${energyFee} sun), fee_limit ${feeLimit / 1e6} TRX`);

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
    console.log('\nPreflight PASS. Nothing was sent. Re-run with --execute to deploy LocalAgentRegistry on Nile.');
  } else {
    if (!state) {
      const tx = await chain.buildDeploy({ ownerHex41: deployer.hex41, name: 'LocalAgentRegistry', abi: art.abi, bytecode: art.evm.bytecode.object.replace(/^0x/, ''), parameter: '', feeLimit });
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
    check('LocalAgentRegistry deployment SUCCESS', r.status === 'SUCCESS' && !!r.contractHex41, `${state.txID} block ${r.blockNumber} energy ${r.energy} fee ${r.feeSun / 1e6} TRX`);

    const registry = normalizeTronAddress(r.contractHex41);
    const code = await chain.runtimeCode(registry.hex41);
    const refs = art.evm.deployedBytecode.immutableReferences;
    check('registry runtime = build-tvm LocalAgentRegistry (immutables masked)', !!code && maskImmutables(code, refs) === maskImmutables(art.evm.deployedBytecode.object, refs), code ? ethers.keccak256(code) : 'no code');
    check('version()', (await chain.view(registry.hex41, R, 'version')) === 'LocalAgentRegistry v1-TRON');
    check('grantCount() = 0', BigInt(await chain.view(registry.hex41, R, 'grantCount')) === 0n);
    const sample = [toEvm(deployer.hex41), ethers.ZeroAddress, 0n, 1n];
    const onChain = String(await chain.view(registry.hex41, R, 'hashSetController', sample)).toLowerCase();
    const local = ethers.TypedDataEncoder.hash(
      { name: 'LocalAgentRegistry', version: '1', chainId: BigInt(NILE.chainId) & 0xffffffffn, verifyingContract: toEvm(registry.hex41) },
      { SetController: [{ name: 'owner', type: 'address' }, { name: 'controller', type: 'address' }, { name: 'nonce', type: 'uint256' }, { name: 'deadline', type: 'uint256' }] },
      { owner: sample[0], controller: sample[1], nonce: sample[2], deadline: sample[3] },
    );
    check('TIP-712 SetController digest matches an independent computation (domain immutables)', onChain === local, onChain);

    const runtimeHash = ethers.keccak256(code);
    writeJson(MANIFEST_FILE, {
      network: 'nile',
      chainId: NILE.chainId,
      buildId,
      hex41: { registry: registry.hex41, deployer: deployer.hex41 },
      base58: { registry: registry.base58, deployer: deployer.base58 },
      runtimeHashes: { registry: runtimeHash },
      deployment: { txID: state.txID, blockNumber: r.blockNumber, energy: r.energy, feeSun: r.feeSun },
      checks,
      writtenAt: new Date().toISOString(),
    });
    fs.rmSync(STATE_FILE);
    console.log(`\nNile LocalAgentRegistry deployment PASS. Manifest: ${path.basename(MANIFEST_FILE)}`);
    console.log(`  registry     ${registry.base58}`);
    console.log(`  runtimeHash  ${runtimeHash}`);
  }
} catch (e) {
  console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
  process.exitCode = 1;
}

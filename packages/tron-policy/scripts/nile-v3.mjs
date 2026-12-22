// V3 (CREATE2) Policy tooling on Nile. The Spender does not exist until the owner's single
// createAndActivate transaction, so the manifest pins its predicted address and expected runtime code.
//   node scripts/nile-v3.mjs <config.json> prepare   verify Permit2/token/V3 factory, predict the Spender,
//                                                    write <config>.verified.json (same shape as V2 + version 3)
//   node scripts/nile-v3.mjs <config.json> verify    after activation: Spender code, registration and state
import fs from 'node:fs';
import path from 'node:path';
import * as ethers from 'ethers';
import { TronWeb } from 'tronweb';
import { NILE } from './nile-deploy-core.mjs';
import { assertNile, reproduction, root, runtimeCodeHash, simulateCall } from './nile-deploy-chain.mjs';
import {
  TVM_CREATE2_PREFIX,
  create2Address,
  policyHashV3,
  policyValues,
  runtimeWithImmutables,
  spenderInitCode,
} from './nile-v3-core.mjs';

function fail(message) {
  console.error(message);
  process.exit(1);
}

const [configFile, mode] = process.argv.slice(2);
if (!configFile?.endsWith('.json') || !['prepare', 'verify'].includes(mode)) fail('Usage: node scripts/nile-v3.mjs <config.json> prepare|verify');
const verifiedFile = path.resolve(configFile).replace(/\.json$/, '.verified.json');

const artifact = (dir, name) => JSON.parse(fs.readFileSync(path.join(root, dir, `${name}.json`), 'utf8'));
const factoryArtifact = artifact('build-tvm-v3', 'Permit2PolicyFactoryV3');
const spenderArtifact = artifact('build-tvm-v3', 'Permit2PolicySpenderV3');
const tokenArtifact = artifact('build-tvm', 'NileMockUSDT');
const factoryIface = new ethers.Interface(factoryArtifact.abi);
const spenderIface = new ethers.Interface(spenderArtifact.abi);
const evm = (a) => '0x' + TronWeb.address.toHex(a).slice(2).toLowerCase();
const base58 = (evmAddress) => TronWeb.address.fromHex('41' + evmAddress.slice(2).toLowerCase());
const address = (a) => ({ type: 'address', value: evm(a) });
const bytes32 = (v) => ({ type: 'bytes32', value: v });

async function prepare() {
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  if (config.chainId !== NILE.chainId) fail('Nile only');
  if (fs.existsSync(verifiedFile)) fail(`${path.basename(verifiedFile)} already exists; not overwriting`);
  await assertNile();
  const permit2RuntimeHash = reproduction.onChainRuntimeHash;
  if (!reproduction.runtimeWithoutMetadataMatches || (await runtimeCodeHash(config.permit2)) !== permit2RuntimeHash) fail('Nile Permit2 not reproduced or changed');
  if (config.networkId !== ethers.keccak256(ethers.toUtf8Bytes(NILE.networkLabel))) fail('Nile network domain');
  const tokenRuntimeHash = ethers.keccak256(runtimeWithImmutables(ethers, tokenArtifact, { minter: address(config.deployer) }));
  if ((await runtimeCodeHash(config.policy.token)) !== tokenRuntimeHash) fail('Token code differs from NileMockUSDT minted by the deployer');
  const factoryRuntimeHash = ethers.keccak256(runtimeWithImmutables(ethers, factoryArtifact, {
    networkId: bytes32(config.networkId), token: address(config.policy.token), permit2: address(config.permit2), permit2CodeHash: bytes32(permit2RuntimeHash),
  }));
  if ((await runtimeCodeHash(config.factory)) !== factoryRuntimeHash) fail('Factory code differs from Permit2PolicyFactoryV3 with these constructor values');

  const values = policyValues(config.policy, evm);
  const policyHash = policyHashV3(ethers, { networkId: config.networkId, factory: evm(config.factory), permit2: evm(config.permit2), permit2RuntimeHash, values });
  const owner = config.policy.owner;
  const [onChainHash] = (await simulateCall(owner, config.factory, factoryIface, 'policyHashOf', [values])).result;
  if (onChainHash.toLowerCase() !== policyHash) fail('Factory policyHashOf differs from the local V3 encoding');

  const initCode = spenderInitCode(ethers, spenderArtifact, { values, permit2: evm(config.permit2), networkId: config.networkId, permit2RuntimeHash });
  const predicted = base58(create2Address(ethers, { prefix: TVM_CREATE2_PREFIX, deployer: evm(config.factory), salt: policyHash, initCode }));
  const [registered] = (await simulateCall(owner, config.factory, factoryIface, 'spenderForHash', [policyHash])).result;
  if (/^0x0{40}$/i.test(registered)) {
    // The node really executes CREATE2 in a constant call; its address must match the formula.
    const sim = await simulateCall(owner, config.factory, factoryIface, 'create', [values]);
    if (base58(sim.result[0]) !== predicted) fail(`Simulated create returned ${base58(sim.result[0])}, formula gives ${predicted}`);
    console.log(`Simulated create: ${predicted} (energy ${sim.energyUsed})`);
  } else if (base58(registered) !== predicted) {
    fail(`Factory already registered ${base58(registered)} for this policy, formula gives ${predicted}`);
  }
  const spenderRuntimeHash = ethers.keccak256(runtimeWithImmutables(ethers, spenderArtifact, {
    permit2: address(config.permit2), factory: address(config.factory), networkId: bytes32(config.networkId), policyHash: bytes32(policyHash), expectedPermit2CodeHash: bytes32(permit2RuntimeHash),
  }));
  const manifest = { ...config, version: 3, spender: predicted, spenderPredicted: true, permit2RuntimeHash, tokenRuntimeHash, factoryRuntimeHash, spenderRuntimeHash, policyHash };
  fs.writeFileSync(verifiedFile, JSON.stringify(manifest, null, 2) + '\n');
  console.log(JSON.stringify({ factory: config.factory, owner, predictedSpender: predicted, policyHash, registered: !/^0x0{40}$/i.test(registered) }, null, 2));
  console.log(`Wrote ${verifiedFile}`);
}

async function verify() {
  const m = JSON.parse(fs.readFileSync(verifiedFile, 'utf8'));
  if (m.version !== 3) fail('Not a V3 manifest');
  await assertNile();
  const owner = m.policy.owner;
  const [registered] = (await simulateCall(owner, m.factory, factoryIface, 'spenderForHash', [m.policyHash])).result;
  const code = await runtimeCodeHash(m.spender);
  const result = { spender: m.spender, registered: /^0x0{40}$/i.test(registered) ? null : base58(registered), runtimeMatches: code === m.spenderRuntimeHash };
  if (code) {
    const [state] = (await simulateCall(owner, m.spender, spenderIface, 'state')).result;
    const [h] = (await simulateCall(owner, m.spender, spenderIface, 'policyHash')).result;
    Object.assign(result, { state: ['WAITING', 'ACTIVE', 'REVOKED'][Number(state)], policyHashMatches: h.toLowerCase() === m.policyHash });
  }
  console.log(JSON.stringify(result, null, 2));
  if (!code || !result.runtimeMatches || result.registered !== m.spender || !result.policyHashMatches) process.exitCode = 2;
}

(mode === 'prepare' ? prepare() : verify()).catch((e) => fail(e?.message ?? String(e)));

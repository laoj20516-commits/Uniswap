// Nile-only Policy setup calls signed with the test key in .env.
//   node scripts/nile-action-cli.mjs <config.json> mint|create|approve|activate [--broadcast]
//   node scripts/nile-action-cli.mjs <config.json> status|verify-spender
// mint/create are signed by config.deployer, approve/activate by policy.owner; execute belongs to the
// operator's own wallet and is not offered here. Every call is simulated first, checked against the
// locally encoded calldata, recorded before broadcast, and broadcast once; unknown outcomes are
// resolved by querying the chain.
import fs from 'node:fs';
import path from 'node:path';
import * as ethers from 'ethers';
import { TronWeb } from 'tronweb';
import { NILE } from './nile-deploy-core.mjs';
import {
  assertNile,
  assertNoOpenAction,
  buildCall,
  chainStatus,
  loadTestKey,
  post,
  readActionLog,
  reproduction,
  root,
  sendWithTestKey,
  simulateCall,
} from './nile-deploy-chain.mjs';

function fail(message) {
  console.error(message);
  process.exit(1);
}

const args = process.argv.slice(2);
const broadcast = args.includes('--broadcast');
const [configFile, action] = args.filter((a) => a !== '--broadcast');
const ACTIONS = ['mint', 'create', 'approve', 'activate'];
if (!configFile || ![...ACTIONS, 'status', 'verify-spender'].includes(action)) fail('Usage: node scripts/nile-action-cli.mjs <config.json> mint|create|approve|activate|status|verify-spender [--broadcast]');
const configPath = path.resolve(configFile);
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
if (config.chainId !== NILE.chainId) fail('Nile config only');
const verifiedPath = configPath.replace(/\.json$/, '.verified.json');

const abiOf = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')).abi;
const tokenIface = new ethers.Interface(abiOf('build-tvm/NileMockUSDT.json'));
const factoryIface = new ethers.Interface(abiOf('build-tvm/Permit2PolicyFactory.json'));
const spenderIface = new ethers.Interface(abiOf('build-tvm/Permit2PolicySpender.json'));
const permit2Iface = new ethers.Interface(abiOf('verification/Permit2.evm.json'));
const hex41 = (a) => TronWeb.address.toHex(a).toLowerCase();
const evm = (a) => '0x' + hex41(a).slice(2);
const FIELDS = ['owner', 'token', 'treasury', 'operator', 'maxPerOperation', 'maxPerDay', 'lifetimeBudget', 'validAfter', 'expiration', 'activationDeadline', 'policyId'];
const policyTuple = () => FIELDS.map((k, i) => (i < 4 ? evm(config.policy[k]) : config.policy[k]));
const budget = BigInt(config.policy.lifetimeBudget);
const feeLimit = config.feeLimit ?? 1_000_000_000;

function policyHash() {
  return ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(
    ['bytes32', 'address', 'uint256', 'address', 'bytes32', 'tuple(address,address,address,address,uint160,uint160,uint160,uint48,uint48,uint48,bytes32)'],
    [config.networkId, evm(config.factory), 2, evm(config.permit2), reproduction.onChainRuntimeHash, policyTuple()],
  ));
}

const read = async (target, iface, method, params = []) => (await simulateCall(config.deployer, target, iface, method, params)).result;

async function runtimeCode(base58) {
  const r = await post('jsonrpc', { jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [evm(base58), 'latest'] });
  if (!r.result || r.result === '0x') throw Error(`No code at ${base58}`);
  return r.result.toLowerCase();
}

// Same comparison as verify-deployment.cjs (artifact runtime with immutables filled in), for the
// Spender branch, which that script cannot reach: its constant call has no owner_address.
async function verifySpenderDeployment() {
  if (!fs.existsSync(verifiedPath)) throw Error('Run verify-deployment.cjs for token and factory first');
  const v = JSON.parse(fs.readFileSync(verifiedPath, 'utf8'));
  if (v.factory !== config.factory || v.policy.token !== config.policy.token || v.permit2RuntimeHash !== reproduction.onChainRuntimeHash) throw Error('Verified manifest is for a different deployment');
  if (ethers.keccak256(await runtimeCode(config.factory)) !== v.factoryRuntimeHash || ethers.keccak256(await runtimeCode(config.policy.token)) !== v.tokenRuntimeHash) throw Error('Factory or token code changed since verification');
  const h = policyHash();
  const artifact = JSON.parse(fs.readFileSync(path.join(root, 'build-tvm', 'Permit2PolicySpender.json'), 'utf8'));
  const values = {
    factory: ['address', evm(config.factory)],
    permit2: ['address', evm(config.permit2)],
    networkId: ['bytes32', config.networkId],
    policyHash: ['bytes32', h],
    expectedPermit2CodeHash: ['bytes32', reproduction.onChainRuntimeHash],
  };
  let expected = artifact.evm.deployedBytecode.object.toLowerCase();
  for (const [astId, refs] of Object.entries(artifact.evm.deployedBytecode.immutableReferences)) {
    const entry = values[artifact.immutableNames[astId]];
    if (!entry) throw Error('Missing immutable ' + artifact.immutableNames[astId]);
    const word = ethers.AbiCoder.defaultAbiCoder().encode([entry[0]], [entry[1]]).slice(2);
    for (const r of refs) {
      if (r.length !== 32) throw Error('Immutable width');
      expected = expected.slice(0, r.start * 2) + word + expected.slice((r.start + r.length) * 2);
    }
  }
  const code = await runtimeCode(config.spender);
  if (code !== '0x' + expected) throw Error('Spender runtime mismatch');
  const [registered] = await read(config.factory, factoryIface, 'spenderForHash', [h]);
  if (registered.toLowerCase() !== evm(config.spender)) throw Error('Factory registration mismatch');
  const out = { ...config, permit2RuntimeHash: v.permit2RuntimeHash, tokenRuntimeHash: v.tokenRuntimeHash, factoryRuntimeHash: v.factoryRuntimeHash, spenderRuntimeHash: ethers.keccak256(code), policyHash: h };
  fs.writeFileSync(verifiedPath, JSON.stringify(out, null, 2) + '\n');
  console.log(`Spender runtime and factory registration verified; manifest updated: ${verifiedPath}`);
}

function loadVerified() {
  if (!fs.existsSync(verifiedPath)) throw Error('Run verify-deployment.cjs first');
  const v = JSON.parse(fs.readFileSync(verifiedPath, 'utf8'));
  if (!TronWeb.isAddress(v.spender) || v.policyHash !== policyHash() || v.policy.policyId !== config.policy.policyId) throw Error('Verified manifest has no matching spender; run create and verify-deployment.cjs');
  return v;
}

// Returns null when there is nothing to do, else { signer, target, iface, method, params, after }.
async function prepare(name) {
  const h = policyHash();
  if (name === 'mint') {
    const [balance] = await read(config.policy.token, tokenIface, 'balanceOf', [evm(config.policy.owner)]);
    if (balance >= budget) return console.log(`Owner already holds ${balance} base units; mint not needed.`), null;
    return { signer: config.deployer, target: config.policy.token, iface: tokenIface, method: 'mint', params: [evm(config.policy.owner), budget] };
  }
  if (name === 'create') {
    const [existing] = await read(config.factory, factoryIface, 'spenderForHash', [h]);
    if (existing !== ethers.ZeroAddress) return console.log(`Spender already created: ${TronWeb.address.fromHex('41' + existing.slice(2))}`), null;
    return {
      signer: config.deployer, target: config.factory, iface: factoryIface, method: 'create', params: [policyTuple()],
      after: async () => {
        const [spender] = await read(config.factory, factoryIface, 'spenderForHash', [h]);
        config.spender = TronWeb.address.fromHex('41' + spender.slice(2));
        fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n');
        console.log(`Spender ${config.spender} written to config`);
        await verifySpenderDeployment();
      },
    };
  }
  const v = loadVerified();
  if (name === 'approve') {
    const [allowance] = await read(config.policy.token, tokenIface, 'allowance', [evm(config.policy.owner), evm(config.permit2)]);
    if (allowance === budget) return console.log('Allowance already equals the budget.'), null;
    if (allowance !== 0n) throw Error('Existing nonzero allowance differs from the budget; reset to zero explicitly first');
    return { signer: config.policy.owner, target: config.policy.token, iface: tokenIface, method: 'approve', params: [evm(config.permit2), budget] };
  }
  // activate
  const [state] = await read(v.spender, spenderIface, 'state');
  if (state !== 0n) return console.log(`Spender state is ${state}; activation not needed.`), null;
  const [allowance] = await read(config.policy.token, tokenIface, 'allowance', [evm(config.policy.owner), evm(config.permit2)]);
  if (allowance < budget) throw Error('Confirm the token approve first');
  const [, , nonce] = await read(config.permit2, permit2Iface, 'allowance', [evm(config.policy.owner), evm(config.policy.token), evm(v.spender)]);
  const domain = { name: 'Permit2', chainId: NILE.chainId, verifyingContract: evm(config.permit2) };
  const [onChainDomain] = await read(config.permit2, permit2Iface, 'DOMAIN_SEPARATOR');
  if (onChainDomain.toLowerCase() !== ethers.TypedDataEncoder.hashDomain(domain)) throw Error('Permit2 domain mismatch');
  const block = await post('wallet/getnowblock', {});
  const now = Math.floor(block.block_header.raw_data.timestamp / 1000);
  const sigDeadline = Math.min(Number(config.policy.activationDeadline), now + 1200);
  const types = {
    PermitDetails: [{ name: 'token', type: 'address' }, { name: 'amount', type: 'uint160' }, { name: 'expiration', type: 'uint48' }, { name: 'nonce', type: 'uint48' }],
    PermitSingle: [{ name: 'details', type: 'PermitDetails' }, { name: 'spender', type: 'address' }, { name: 'sigDeadline', type: 'uint256' }],
  };
  const message = { details: { token: evm(config.policy.token), amount: budget, expiration: BigInt(config.policy.expiration), nonce }, spender: evm(v.spender), sigDeadline: BigInt(sigDeadline) };
  const signature = await new ethers.Wallet('0x' + process.env.NILE_DEPLOYER_PRIVATE_KEY).signTypedData(domain, types, message);
  if (ethers.verifyTypedData(domain, types, message, signature).toLowerCase() !== evm(config.policy.owner)) throw Error('Typed-data signature does not recover to the owner');
  const permitSingle = [[message.details.token, budget, message.details.expiration, nonce], message.spender, message.sigDeadline];
  return { signer: config.policy.owner, target: v.spender, iface: spenderIface, method: 'permitAndActivate', params: [h, permitSingle, signature], note: { sigDeadline, nonce: nonce.toString() } };
}

async function run(name) {
  const { key, address: keyAddress } = loadTestKey();
  await assertNile();
  await assertNoOpenAction(name, config.policy.policyId);
  const p = await prepare(name);
  if (!p) return;
  if (p.signer !== keyAddress) fail(`${name} must be signed by ${p.signer}; the .env key controls ${keyAddress}`);

  const sim = await simulateCall(p.signer, p.target, p.iface, p.method, p.params);
  const tx = await buildCall({ signer: p.signer, target: p.target, data: sim.data, feeLimit });
  console.log(JSON.stringify({ action: name, signer: p.signer, target: p.target, method: p.method, simulatedEnergy: sim.energyUsed, feeLimitTrx: feeLimit / 1e6, txID: tx.txID, ...p.note }, null, 2));
  if (!broadcast) return console.log('Simulation and checks passed. Dry run only; add --broadcast to sign and send.');

  const s = await sendWithTestKey(key, tx, { action: name, signer: p.signer, target: p.target }, config.policy.policyId);
  const { contractAddress, ...receipt } = s;
  console.log(JSON.stringify({ action: name, txID: tx.txID, ...receipt, feeTrx: s.feeSun !== undefined ? s.feeSun / 1e6 : undefined }, null, 2));
  if (s.status !== 'SUCCESS') return void (process.exitCode = 1);
  if (p.after) await p.after();
}

async function status() {
  const latest = new Map();
  for (const e of readActionLog().filter((e) => e.policyId === config.policy.policyId)) latest.set(e.action, e);
  if (!latest.size) return console.log('No recorded actions for this policyId.');
  for (const [name, e] of latest) console.log(JSON.stringify({ action: name, txID: e.txID, ...(await chainStatus(e.txID)) }));
}

const entry = action === 'status' ? status() : action === 'verify-spender' ? verifySpenderDeployment() : run(action);
entry.catch((e) => fail(e?.message ?? String(e)));

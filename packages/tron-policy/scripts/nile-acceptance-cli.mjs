// Nile acceptance scenarios for a deployed, verified Policy (reads <config>.verified.json).
//   node scripts/nile-acceptance-cli.mjs <config.json> state|probe|signatures|waiting-checks|networks
//   node scripts/nile-acceptance-cli.mjs <config.json> replay <activation txID>
//   node scripts/nile-acceptance-cli.mjs <config.json> pause|resume|revoke|withdraw-base|restore-base|withdraw-scoped|restore-scoped|failing-execute [--broadcast]
// Rejections are proven by simulating the exact call on the node; nothing is signed for them and no
// typed-data signature made here is ever broadcast. State changes are owner transactions signed with
// the .env test key, recorded before a single broadcast. Every outcome is compared with the one
// predicted from on-chain state and appended to cache/nile-acceptance-log.jsonl; the first mismatch
// is recorded and stops the run.
import fs from 'node:fs';
import path from 'node:path';
import * as ethers from 'ethers';
import { TronWeb } from 'tronweb';
import { NILE, chainIdFromGenesisBlockId } from './nile-deploy-core.mjs';
import {
  NILE_HOST,
  assertNile,
  assertNoOpenAction,
  buildCall,
  loadTestKey,
  post,
  root,
  runtimeCodeHash,
  sendWithTestKey,
} from './nile-deploy-chain.mjs';
import {
  PERMIT_TYPES,
  decodeRevert,
  expectedExecuteRejection,
  flipSignatureByte,
  permitDomain,
  permitMessage,
  permitTuple,
} from './nile-acceptance-core.mjs';

function fail(message) {
  console.error(message);
  process.exit(1);
}

const args = process.argv.slice(2);
const broadcast = args.includes('--broadcast');
const [configFile, command, extra] = args.filter((a) => a !== '--broadcast');
const OWNER_OPS = ['pause', 'resume', 'revoke', 'withdraw-base', 'restore-base', 'withdraw-scoped', 'restore-scoped', 'failing-execute'];
const READ_OPS = ['state', 'probe', 'signatures', 'waiting-checks', 'networks', 'replay'];
if (!configFile || ![...READ_OPS, ...OWNER_OPS].includes(command)) fail(`Usage: node scripts/nile-acceptance-cli.mjs <config.json> ${[...READ_OPS, ...OWNER_OPS].join('|')} [--broadcast]`);
const verifiedPath = path.resolve(configFile).replace(/\.json$/, '.verified.json');
if (!fs.existsSync(verifiedPath)) fail(`Missing ${path.basename(verifiedPath)}; run verify-deployment.cjs / verify-spender first`);
const v = JSON.parse(fs.readFileSync(verifiedPath, 'utf8'));
if (v.chainId !== NILE.chainId || !TronWeb.isAddress(v.spender) || !/^0x[0-9a-f]{64}$/.test(v.policyHash ?? '')) fail('Verified manifest is not a Nile Spender manifest');
const p = v.policy;

const abiOf = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')).abi;
const tokenIface = new ethers.Interface(abiOf('build-tvm/NileMockUSDT.json'));
const spenderIface = new ethers.Interface(abiOf('build-tvm/Permit2PolicySpender.json'));
const permit2Iface = new ethers.Interface(abiOf('verification/Permit2.evm.json'));
const PERMIT_SINGLE = 'permit(address,((address,uint160,uint48,uint48),address,uint256),bytes)';
const MAINNET = { chainId: 728126428, permit2: 'TTJxU3P8rHycAyFY4kVtGNfmnMH4ezcuM9' };
const hex41 = (a) => TronWeb.address.toHex(a).toLowerCase();
const evm = (a) => '0x' + hex41(a).slice(2);
const feeLimit = v.feeLimit ?? 1_000_000_000;
const json = (o) => JSON.stringify(o, (_, x) => (typeof x === 'bigint' ? x.toString() : x));
const logFile = path.join(root, 'cache', 'nile-acceptance-log.jsonl');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Keyless TronGrid rate-limits bursts; keep simulations spaced.
let lastCall = 0;
async function paced(endpoint, body) {
  const wait = lastCall + 300 - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();
  return post(endpoint, body);
}

async function simulate(from, target, iface, method, params = []) {
  const data = iface.encodeFunctionData(method, params);
  const r = await paced('wallet/triggerconstantcontract', { owner_address: hex41(from), contract_address: hex41(target), data: data.slice(2), visible: false });
  const failed = !r.result?.result || r.transaction?.ret?.[0]?.ret === 'FAILED';
  if (!failed) return { ok: true, data, energyUsed: r.energy_used ?? null, result: iface.decodeFunctionResult(method, '0x' + (r.constant_result?.[0] ?? '')) };
  const raw = r.constant_result?.[0];
  const message = r.result?.message ? Buffer.from(r.result.message, 'hex').toString('utf8') : null;
  return { ok: false, data, energyUsed: r.energy_used ?? null, reason: raw ? decodeRevert(permit2Iface, raw) : message ?? 'unknown' };
}

async function readState() {
  const block = await paced('wallet/getnowblock', {});
  const now = BigInt(Math.floor(block.block_header.raw_data.timestamp / 1000));
  const read = async (target, iface, method, a = []) => {
    const r = await simulate(p.operator, target, iface, method, a);
    if (!r.ok) throw Error(`${method} read failed: ${r.reason}`);
    return r.result;
  };
  const day = now / 86400n;
  const [state] = await read(v.spender, spenderIface, 'state');
  const [paused] = await read(v.spender, spenderIface, 'paused');
  const [totalSpent] = await read(v.spender, spenderIface, 'totalSpent');
  const [spentToday] = await read(v.spender, spenderIface, 'spentPerDay', [day]);
  const [scopedAmount, scopedExpiration, nonce] = await read(v.permit2, permit2Iface, 'allowance', [evm(p.owner), evm(p.token), evm(v.spender)]);
  const [baseAllowance] = await read(p.token, tokenIface, 'allowance', [evm(p.owner), evm(v.permit2)]);
  const [ownerBalance] = await read(p.token, tokenIface, 'balanceOf', [evm(p.owner)]);
  const [treasuryBalance] = await read(p.token, tokenIface, 'balanceOf', [evm(p.treasury)]);
  return {
    blockNumber: block.block_header.raw_data.number,
    now,
    chainTimeUtc: new Date(Number(now) * 1000).toISOString(),
    utcDay: day,
    operator: p.operator,
    state: Number(state),
    paused,
    validAfter: BigInt(p.validAfter),
    expiration: BigInt(p.expiration),
    permit2CodeMatches: (await runtimeCodeHash(v.permit2)) === v.permit2RuntimeHash,
    maxPerOperation: BigInt(p.maxPerOperation),
    maxPerDay: BigInt(p.maxPerDay),
    lifetimeBudget: BigInt(p.lifetimeBudget),
    totalSpent,
    spentToday,
    baseAllowance,
    scopedAmount: BigInt(scopedAmount),
    scopedExpiration: BigInt(scopedExpiration),
    nonce: BigInt(nonce),
    ownerBalance,
    treasuryBalance,
  };
}

function record(entry) {
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  fs.appendFileSync(logFile, json({ at: new Date().toISOString(), policyId: p.policyId, spender: v.spender, ...entry }) + '\n');
}

// expected null means the call must succeed.
function check(scenario, expected, sim, context = {}) {
  const actual = sim.ok ? null : sim.reason;
  const pass = actual === expected;
  record({ scenario, expected, actual, pass, energyUsed: sim.energyUsed, ...context });
  console.log(`${pass ? 'PASS' : 'MISMATCH'}  ${scenario}: expected ${expected ?? 'success'}, got ${actual ?? 'success'}`);
  if (!pass) {
    console.error('New or unexpected outcome recorded; stopping without changing parameters.');
    process.exit(2);
  }
}

async function probe() {
  const s = await readState();
  const ctx = { blockNumber: s.blockNumber, chainTimeUtc: s.chainTimeUtc };
  console.log(json({ state: ['WAITING', 'ACTIVE', 'REVOKED'][s.state], paused: s.paused, totalSpent: s.totalSpent, spentToday: s.spentToday, chainTimeUtc: s.chainTimeUtc }));
  const amounts = [...new Set([0n, 1n, s.maxPerOperation, s.maxPerOperation + 1n, s.maxPerDay - s.spentToday + 1n, s.lifetimeBudget - s.totalSpent + 1n].filter((a) => a >= 0n))];
  for (const amount of amounts) {
    const expected = expectedExecuteRejection(s, { caller: p.operator, amount });
    check(`execute(${amount}) by operator, simulated`, expected, await simulate(p.operator, v.spender, spenderIface, 'execute', [amount]), { ...ctx, amount });
  }
  check('execute(1) by owner (not operator), simulated', expectedExecuteRejection(s, { caller: p.owner, amount: 1n }), await simulate(p.owner, v.spender, spenderIface, 'execute', [1n]), ctx);
  check('setPaused(true) by operator, simulated', 'owner only', await simulate(p.operator, v.spender, spenderIface, 'setPaused', [true]), ctx);
  check('revoke() by operator, simulated', 'owner only', await simulate(p.operator, v.spender, spenderIface, 'revoke'), ctx);
  check('activateByOwner(wrong hash) by owner, simulated', 'policy hash', await simulate(p.owner, v.spender, spenderIface, 'activateByOwner', [ethers.id('not this policy')]), ctx);
  if (s.state !== 0) check('activateByOwner(policyHash) after activation, simulated', 'not waiting', await simulate(p.owner, v.spender, spenderIface, 'activateByOwner', [v.policyHash]), ctx);
  if (s.state === 2) {
    check('setPaused(false) after revoke, simulated', 'revoked', await simulate(p.owner, v.spender, spenderIface, 'setPaused', [false]), ctx);
    check('revoke() again, simulated', 'revoked', await simulate(p.owner, v.spender, spenderIface, 'revoke'), ctx);
  }
}

function ownerWallet() {
  const { key, address } = loadTestKey();
  return { key, address, wallet: new ethers.Wallet('0x' + key) };
}

// Permit2 signature handling, simulated against Nile Permit2 directly. The spender in the baseline
// message is a throwaway address, so even a leaked baseline signature grants nothing useful.
async function signatures() {
  const { address, wallet } = ownerWallet();
  if (address !== p.owner) fail(`signatures needs the Policy owner key; .env controls ${address}`);
  const s = await readState();
  const ctx = { blockNumber: s.blockNumber, chainTimeUtc: s.chainTimeUtc };
  const domain = permitDomain(NILE.chainId, evm(v.permit2));
  const [onChainDomain] = (await simulate(p.operator, v.permit2, permit2Iface, 'DOMAIN_SEPARATOR')).result;
  if (onChainDomain.toLowerCase() !== ethers.TypedDataEncoder.hashDomain(domain)) fail('Nile Permit2 domain differs from the expected one');
  const throwaway = ethers.Wallet.createRandom().address.toLowerCase();
  const [, , throwawayNonce] = (await simulate(p.operator, v.permit2, permit2Iface, 'allowance', [evm(p.owner), evm(p.token), throwaway])).result;
  const base = permitMessage({ token: evm(p.token), amount: 1n, expiration: s.now + 3600n, nonce: throwawayNonce, spender: throwaway, sigDeadline: s.now + 600n });
  const sign = (d, m, w = wallet) => w.signTypedData(d, PERMIT_TYPES, m);
  const permit = (m, sig) => simulate(p.operator, v.permit2, permit2Iface, PERMIT_SINGLE, [evm(p.owner), permitTuple(m), sig]);
  const sig = await sign(domain, base);
  check('valid owner signature (baseline, simulated only)', null, await permit(base, sig), ctx);
  check('one bit flipped in s', 'InvalidSigner', await permit(base, flipSignatureByte(sig, 63)), ctx);
  check('signature truncated to 63 bytes', 'InvalidSignatureLength', await permit(base, sig.slice(0, 2 + 63 * 2)), ctx);
  check('amount changed after signing', 'InvalidSigner', await permit({ ...base, details: { ...base.details, amount: 2n } }, sig), ctx);
  check('signed by a different key', 'InvalidSigner', await permit(base, await sign(domain, base, ethers.Wallet.createRandom())), ctx);
  check('signed for mainnet chainId 728126428 (wrong network)', 'InvalidSigner', await permit(base, await sign(permitDomain(MAINNET.chainId, evm(v.permit2)), base)), ctx);
  check('signed for mainnet Permit2 address (wrong verifying contract)', 'InvalidSigner', await permit(base, await sign(permitDomain(NILE.chainId, evm(MAINNET.permit2)), base)), ctx);
  const expired = { ...base, sigDeadline: s.now - 60n };
  check('sigDeadline already passed', 'SignatureExpired', await permit(expired, await sign(domain, expired)), ctx);
  if (s.nonce > 0n) {
    const stale = permitMessage({ token: evm(p.token), amount: BigInt(p.lifetimeBudget), expiration: BigInt(p.expiration), nonce: s.nonce - 1n, spender: evm(v.spender), sigDeadline: s.now + 600n });
    check(`valid signature reusing consumed nonce ${s.nonce - 1n} for this Spender`, 'InvalidNonce', await permit(stale, await sign(domain, stale)), ctx);
  }
}

// permitAndActivate argument checks on a WAITING Spender. Only the last cases reach Permit2.
async function waitingChecks() {
  const s = await readState();
  if (s.state !== 0) fail('waiting-checks needs a WAITING Spender');
  const ctx = { blockNumber: s.blockNumber, chainTimeUtc: s.chainTimeUtc };
  const deadline = BigInt(p.activationDeadline);
  const nominal = permitMessage({ token: evm(p.token), amount: BigInt(p.lifetimeBudget), expiration: BigInt(p.expiration), nonce: s.nonce, spender: evm(v.spender), sigDeadline: s.now + 600n < deadline ? s.now + 600n : deadline });
  const dummy = '0x' + '00'.repeat(65);
  const activate = (caller, hash, m, sig = dummy) => simulate(caller, v.spender, spenderIface, 'permitAndActivate', [hash, permitTuple(m), sig]);
  const other = ethers.Wallet.createRandom().address.toLowerCase();
  check('permitAndActivate by non-owner', 'owner only', await activate(p.operator, v.policyHash, nominal), ctx);
  check('tampered policyHash', 'policy hash', await activate(p.owner, ethers.id('tampered policy'), nominal), ctx);
  check('permit names another spender', 'permit target', await activate(p.owner, v.policyHash, { ...nominal, spender: other }), ctx);
  check('permit names another token', 'permit target', await activate(p.owner, v.policyHash, { ...nominal, details: { ...nominal.details, token: other } }), ctx);
  check('permit amount differs from lifetimeBudget', 'permit scope', await activate(p.owner, v.policyHash, { ...nominal, details: { ...nominal.details, amount: nominal.details.amount - 1n } }), ctx);
  check('permit expiration differs from Policy', 'permit scope', await activate(p.owner, v.policyHash, { ...nominal, details: { ...nominal.details, expiration: nominal.details.expiration - 1n } }), ctx);
  check('sigDeadline after activationDeadline', 'signature deadline', await activate(p.owner, v.policyHash, { ...nominal, sigDeadline: deadline + 1n }), ctx);
  check('sigDeadline already passed', 'signature deadline', await activate(p.owner, v.policyHash, { ...nominal, sigDeadline: s.now - 60n }), ctx);
  const { address, wallet } = ownerWallet();
  if (address !== p.owner) {
    const sig = await wallet.signTypedData(permitDomain(NILE.chainId, evm(v.permit2)), PERMIT_TYPES, nominal);
    check('correct fields, signed by a key that is not the owner', 'InvalidSigner', await activate(p.owner, v.policyHash, nominal, sig), ctx);
  }
  const expected = s.baseAllowance < BigInt(p.lifetimeBudget) ? 'base allowance' : s.scopedAmount !== BigInt(p.lifetimeBudget) || s.scopedExpiration !== BigInt(p.expiration) ? 'scoped allowance' : null;
  if (expected) check('activateByOwner without complete approvals', expected, await simulate(p.owner, v.spender, spenderIface, 'activateByOwner', [v.policyHash]), ctx);
}

// Re-submits a landed activation (simulated). Permit2 checks sigDeadline before the nonce, so the
// nonce rejection is only observable while the original sigDeadline has not passed.
async function replay(txID) {
  if (!/^[0-9a-f]{64}$/.test(txID ?? '')) fail('replay needs the activation txID');
  const tx = await paced('wallet/gettransactionbyid', { value: txID });
  const c = tx?.raw_data?.contract?.[0];
  const value = c?.parameter?.value;
  if (c?.type !== 'TriggerSmartContract' || value.contract_address !== hex41(v.spender) || value.owner_address !== hex41(p.owner)) fail('Not an owner call to this Spender');
  const info = await paced('wallet/gettransactioninfobyid', { value: txID });
  if (info?.receipt?.result !== 'SUCCESS') fail('Activation did not succeed on chain');
  const [h, ps, sig] = spenderIface.decodeFunctionData('permitAndActivate', '0x' + value.data);
  const tuple = [[ps[0][0], ps[0][1], ps[0][2], ps[0][3]], ps[1], ps[2]];
  const s = await readState();
  const ctx = { blockNumber: s.blockNumber, chainTimeUtc: s.chainTimeUtc, replayOf: txID, sigDeadline: ps[2] };
  check('replay landed permitAndActivate', s.state === 0 ? null : 'not waiting', await simulate(p.owner, v.spender, spenderIface, 'permitAndActivate', [h, tuple, sig]), ctx);
  const expected = s.now > ps[2] ? 'SignatureExpired' : 'InvalidNonce';
  check(`replay landed Permit2 signature (nonce ${ps[0][3]}) directly on Permit2`, expected, await simulate(p.operator, v.permit2, permit2Iface, PERMIT_SINGLE, [evm(p.owner), tuple, sig]), ctx);
}

// Genesis-derived chain ids of other TRON networks; every tool refuses anything but Nile.
async function networks() {
  const hosts = { mainnet: 'https://api.trongrid.io', shasta: 'https://api.shasta.trongrid.io', nile: NILE_HOST };
  for (const [label, host] of Object.entries(hosts)) {
    const r = await fetch(`${host}/wallet/getblockbynum`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ num: 0 }), signal: AbortSignal.timeout(30000) });
    if (!r.ok) fail(`${label} genesis HTTP ${r.status}`);
    const chainId = chainIdFromGenesisBlockId((await r.json()).blockID);
    const accepted = chainId === NILE.chainId;
    const pass = accepted === (label === 'nile');
    record({ scenario: `network guard: ${label}`, chainId, acceptedByTools: accepted, pass });
    console.log(`${pass ? 'PASS' : 'MISMATCH'}  ${label}: chainId ${chainId}, tools ${accepted ? 'accept' : 'refuse'}`);
    if (!pass) process.exit(2);
    await sleep(1000);
  }
  const [onChain] = (await simulate(p.operator, v.permit2, permit2Iface, 'DOMAIN_SEPARATOR')).result;
  const nile = ethers.TypedDataEncoder.hashDomain(permitDomain(NILE.chainId, evm(v.permit2)));
  const mainnet = ethers.TypedDataEncoder.hashDomain(permitDomain(MAINNET.chainId, evm(v.permit2)));
  const pass = onChain.toLowerCase() === nile && onChain.toLowerCase() !== mainnet;
  record({ scenario: 'Nile Permit2 domain differs from a mainnet-chainId domain', pass });
  console.log(`${pass ? 'PASS' : 'MISMATCH'}  Nile Permit2 DOMAIN_SEPARATOR matches chainId ${NILE.chainId} and not ${MAINNET.chainId}`);
  if (!pass) process.exit(2);
}

const INVARIANTS = ['totalSpent', 'spentToday', 'ownerBalance', 'treasuryBalance'];

// Owner transactions that change Policy or allowance state, plus one deliberately failing call.
async function ownerOp(op) {
  const { key, address } = ownerWallet();
  if (address !== p.owner) fail(`${op} must be signed by the owner ${p.owner}; .env controls ${address}`);
  await assertNile();
  const before = await readState();
  const remaining = before.lifetimeBudget - before.totalSpent;
  const plans = {
    pause: () => (before.state === 2 || before.paused ? 'already paused or revoked' : { target: v.spender, iface: spenderIface, method: 'setPaused', params: [true], after: (s) => s.paused === true }),
    resume: () => (!before.paused || before.state === 2 ? 'not paused or revoked' : { target: v.spender, iface: spenderIface, method: 'setPaused', params: [false], after: (s) => s.paused === false }),
    revoke: () => (before.state === 2 ? 'already revoked' : { target: v.spender, iface: spenderIface, method: 'revoke', params: [], after: (s) => s.state === 2 }),
    'withdraw-base': () => (before.baseAllowance === 0n ? 'base allowance already zero' : { target: p.token, iface: tokenIface, method: 'approve', params: [evm(v.permit2), 0n], after: (s) => s.baseAllowance === 0n }),
    'restore-base': () => (before.baseAllowance !== 0n ? 'base allowance is not zero' : { target: p.token, iface: tokenIface, method: 'approve', params: [evm(v.permit2), remaining], after: (s) => s.baseAllowance === remaining }),
    'withdraw-scoped': () => (before.scopedAmount === 0n ? 'scoped allowance already zero' : { target: v.permit2, iface: permit2Iface, method: 'approve', params: [evm(p.token), evm(v.spender), 0n, BigInt(p.expiration)], after: (s) => s.scopedAmount === 0n && s.nonce === before.nonce }),
    'restore-scoped': () => (before.scopedAmount !== 0n ? 'scoped allowance is not zero' : { target: v.permit2, iface: permit2Iface, method: 'approve', params: [evm(p.token), evm(v.spender), remaining, BigInt(p.expiration)], after: (s) => s.scopedAmount === remaining && s.scopedExpiration === BigInt(p.expiration) && s.nonce === before.nonce }),
    'failing-execute': () => ({ target: v.spender, iface: spenderIface, method: 'execute', params: [1n], expectFailure: expectedExecuteRejection(before, { caller: p.owner, amount: 1n }), after: () => true }),
  };
  const plan = plans[op]();
  if (typeof plan === 'string') fail(`${op}: ${plan}; nothing sent`);
  await assertNoOpenAction(op, p.policyId, { repeatable: op !== 'revoke' });
  const sim = await simulate(p.owner, plan.target, plan.iface, plan.method, plan.params);
  if (plan.expectFailure) {
    if (sim.ok || sim.reason !== plan.expectFailure) fail(`${op}: simulation gave ${sim.ok ? 'success' : sim.reason}, expected ${plan.expectFailure}; nothing sent`);
  } else if (!sim.ok) fail(`${op} would fail: ${sim.reason}; nothing sent`);
  const tx = await buildCall({ signer: p.owner, target: plan.target, data: sim.data, feeLimit });
  console.log(json({ op, signer: p.owner, target: plan.target, method: plan.method, params: plan.params, simulated: sim.ok ? 'success' : sim.reason, simulatedEnergy: sim.energyUsed, txID: tx.txID }));
  if (!broadcast) return console.log('Dry run only; add --broadcast to sign and send.');

  const receipt = await sendWithTestKey(key, tx, { action: op, signer: p.owner, target: plan.target }, p.policyId);
  const info = await paced('wallet/gettransactioninfobyid', { value: tx.txID });
  const revert = info?.contractResult?.[0] ? decodeRevert(permit2Iface, info.contractResult[0]) : null;
  const after = await readState();
  const changed = INVARIANTS.filter((k) => (k !== 'spentToday' || before.utcDay === after.utcDay) && before[k] !== after[k]);
  const expectedStatus = plan.expectFailure ? 'FAILED' : 'SUCCESS';
  const pass = receipt.status === expectedStatus && (!plan.expectFailure || revert === plan.expectFailure) && changed.length === 0 && plan.after(after);
  const { contractAddress, ...rest } = receipt;
  record({ scenario: `owner ${op} on chain`, txID: tx.txID, expected: plan.expectFailure ?? 'success', receipt: rest, receiptResult: info?.receipt?.result ?? null, revert, countersChanged: changed, pass });
  console.log(json({ op, txID: tx.txID, ...rest, receiptResult: info?.receipt?.result ?? null, revert, feeTrx: (receipt.feeSun ?? 0) / 1e6, countersChanged: changed }));
  console.log(json({ after: { state: ['WAITING', 'ACTIVE', 'REVOKED'][after.state], paused: after.paused, totalSpent: after.totalSpent, spentToday: after.spentToday, baseAllowance: after.baseAllowance, scopedAmount: after.scopedAmount, scopedExpiration: after.scopedExpiration, nonce: after.nonce } }));
  console.log(pass ? `PASS  owner ${op}` : `MISMATCH  owner ${op}; recorded, stopping`);
  if (!pass) process.exitCode = 2;
}

async function main() {
  if (command === 'state') return console.log(json(await readState()));
  if (command === 'probe') return probe();
  if (command === 'signatures') return signatures();
  if (command === 'waiting-checks') return waitingChecks();
  if (command === 'networks') return networks();
  if (command === 'replay') return replay(extra);
  return ownerOp(command);
}
main().catch((e) => fail(e?.message ?? String(e)));

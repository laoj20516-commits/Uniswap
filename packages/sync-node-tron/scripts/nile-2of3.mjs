// Nile 2-of-3 lab.
// A separate test account gets one extra Active permission (threshold 2, three keys, TransferContract only).
// SyncNode V2.5 Active #3 stays untouched: that permission is threshold 1, signer S, TriggerSmartContract only.
// Transactions are real TRON protobuf. Signature weight, broadcast, and balances come back from the chain client.
// Broadcast stays off unless allowBroadcast and approveBroadcast are both true. Private keys are not put in evidence.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { NILE_HOST, createChain, hexToBase58 } from './chain.mjs';
import { NILE_CHAIN_ID } from './unified-workflow/policy.mjs';
import {
  FIRST_ACTIVE_PERMISSION_ID,
  MAX_ACTIVE_PERMISSIONS,
  accountPermissionSnapshot,
  contractTypesOfBitmap,
  operationsBitmap,
  ownerSignaturesNeeded,
  permissionBodyEntry,
  permissionDiff,
  permissionUpdateFeeSun,
} from './native-permission-core.mjs';
import { isTronAccountPresent, parseAccountResource } from './resource-sponsor-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { utils } = require('tronweb');

export const NILE_2OF3_PERMISSION_NAME = 'nile-2of3';
/** protocol.Transaction.Contract.ContractType.TransferContract */
export const TRANSFER_CONTRACT_TYPE = 1;
export const TRANSFER_AMOUNT_SUN = 2_000_000;
export const SIGNING_WINDOW_MS = 60_000;

const fail = (code, message) => {
  throw Object.assign(Error(message), { code });
};

/** Three fresh secp256k1 accounts. The private key stays on the returned object and is never copied into evidence. */
export function createTestSigners() {
  return ['A', 'B', 'C'].map((role) => {
    const wallet = ethers.Wallet.createRandom();
    const privateKeyHex = wallet.privateKey.slice(2).toLowerCase();
    const hex41 = '41' + wallet.address.slice(2).toLowerCase();
    return { role, privateKeyHex, hex41, base58: hexToBase58(hex41) };
  });
}

/**
 * Copy owner and every current active, then append the 2-of-3 active.
 * java-tron replaces owner, witness, and actives as a whole, and numbers actives 2, 3, … in list order.
 */
export function plan2of3Permission(account, accountHex41, signers) {
  if (!Array.isArray(signers) || signers.length !== 3) fail('SIGNER_COUNT', '2-of-3 needs three signers');
  const keys = signers.map((s) => ({ hex41: String(s.hex41 ?? '').toLowerCase(), weight: 1 }));
  if (new Set(keys.map((k) => k.hex41)).size !== 3) fail('SIGNER_COUNT', 'signers must be three different addresses');
  keys.sort((a, b) => (a.hex41 < b.hex41 ? -1 : a.hex41 > b.hex41 ? 1 : 0));
  const snapshot = accountPermissionSnapshot(account, accountHex41);
  if (snapshot.witness) fail('WITNESS_ACCOUNT', 'this lab does not rewrite witness permissions');
  const target = {
    type: 'Active',
    name: NILE_2OF3_PERMISSION_NAME,
    threshold: 2,
    operations: operationsBitmap([TRANSFER_CONTRACT_TYPE]),
    keys,
  };
  const named = snapshot.actives.filter((p) => p.name === NILE_2OF3_PERMISSION_NAME);
  if (named.length > 1) fail('PERMISSION_CONFLICT', 'more than one nile-2of3 permission is already on the account');
  if (named.length === 1) {
    const diff = permissionDiff(named[0], target);
    if (diff.length) fail('PERMISSION_CONFLICT', 'nile-2of3 already exists with different content');
    return { action: 'REUSE', snapshot, permissionId: named[0].id, target, body: null };
  }
  if (snapshot.actives.length >= MAX_ACTIVE_PERMISSIONS) fail('ACTIVE_FULL', 'the account already has 8 active permissions');
  const idsInOrder = snapshot.actives.every((p, i) => p.id === FIRST_ACTIVE_PERMISSION_ID + i);
  if (!idsInOrder) fail('ACTIVE_IDS', 'active permission ids are not 2..n; an update would renumber them');
  const body = {
    owner_address: snapshot.accountHex41,
    owner: permissionBodyEntry(snapshot.owner),
    actives: [...snapshot.actives.map(permissionBodyEntry), permissionBodyEntry(target)],
    visible: false,
  };
  return {
    action: 'ADD',
    snapshot,
    permissionId: FIRST_ACTIVE_PERMISSION_ID + snapshot.actives.length,
    target,
    body,
  };
}

/** ref_block_bytes / ref_block_hash from a 32-byte block id (java-tron setRefBlockBytes / setRefBlockHash). */
export function tapos(blockID) {
  const id = String(blockID ?? '').replace(/^0x/i, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(id)) fail('TAPOS', 'blockID must be 32 bytes');
  return { ref_block_bytes: id.slice(12, 16), ref_block_hash: id.slice(16, 32) };
}

export async function currentHead(chain) {
  const block = await chain.http('wallet/getnowblock', {});
  const blockID = String(block?.blockID ?? '').toLowerCase();
  return {
    blockID,
    number: Number(block?.block_header?.raw_data?.number ?? -1),
    timestampMs: Number(block?.block_header?.raw_data?.timestamp ?? 0),
    ...tapos(blockID),
  };
}

function encode(raw) {
  for (const key of Object.keys(raw)) if (raw[key] === undefined) delete raw[key];
  const tx = { visible: false, raw_data: raw };
  const pb = utils.transaction.txJsonToPb(tx);
  tx.raw_data_hex = utils.transaction.txPbToRawDataHex(pb).toLowerCase();
  tx.txID = utils.transaction.txPbToTxID(pb).replace(/^0x/i, '').toLowerCase();
  if (!utils.transaction.txCheck(tx)) fail('TX_ENCODE', 'raw_data_hex does not encode raw_data');
  return tx;
}

export function buildTransaction({ contract, blockID, nowMs, expirationMs }) {
  if (!Number.isSafeInteger(nowMs)) fail('TX_TIME', 'nowMs must be an integer');
  const expiration = expirationMs ?? nowMs + SIGNING_WINDOW_MS;
  if (!Number.isSafeInteger(expiration)) fail('TX_TIME', 'expiration must be an integer');
  return encode({
    contract: [contract],
    ...tapos(blockID),
    timestamp: nowMs,
    expiration,
  });
}

export function permissionUpdateContract(body) {
  const value = { owner_address: body.owner_address, owner: body.owner, actives: body.actives };
  if (body.witness !== undefined) value.witness = body.witness;
  return {
    type: 'AccountPermissionUpdateContract',
    parameter: { value, type_url: 'type.googleapis.com/protocol.AccountPermissionUpdateContract' },
  };
}

export function transferContract({ fromHex41, toHex41, amountSun, permissionId }) {
  if (!Number.isSafeInteger(amountSun) || amountSun < 1) fail('TRANSFER_AMOUNT', 'amount must be a positive sun integer');
  if (!Number.isInteger(permissionId) || permissionId < 2) fail('PERMISSION_ID', 'the 2-of-3 transfer must name its active permission');
  const contract = {
    type: 'TransferContract',
    parameter: {
      value: { owner_address: fromHex41, to_address: toHex41, amount: amountSun },
      type_url: 'type.googleapis.com/protocol.TransferContract',
    },
    Permission_id: permissionId,
  };
  return contract;
}

/** One secp256k1 signature over SHA-256(raw_data), which tronweb stores as txID. Does not mutate `tx`. */
export function signTransaction(tx, privateKeyHex) {
  const key = String(privateKeyHex ?? '').replace(/^0x/i, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(key)) fail('SIGNER_KEY', 'signer key must be 32 bytes');
  if (!/^[0-9a-f]{64}$/.test(String(tx?.txID ?? ''))) fail('TX_ID', 'transaction has no txID');
  if (tx.signature?.length) fail('ALREADY_SIGNED', 'sign the unsigned transaction, then combine');
  const signature = new ethers.SigningKey('0x' + key).sign('0x' + tx.txID).serialized.slice(2);
  return { ...structuredClone(tx), signature: [signature] };
}

/** Every part must be a signature over the same unsigned transaction. */
export function combineSignatures(unsigned, parts) {
  if (!Array.isArray(parts) || parts.length < 1) fail('SIGNATURES_MISSING', 'no signatures');
  const signature = [];
  const raw = JSON.stringify(unsigned.raw_data);
  for (const part of parts) {
    if (part?.txID !== unsigned.txID || JSON.stringify(part.raw_data) !== raw) fail('SIGNERS_DIVERGED', 'signers must sign the same transaction');
    if (!Array.isArray(part.signature) || part.signature.length !== 1) fail('SIGNATURES_MISSING', 'each signer adds one signature');
    signature.push(part.signature[0]);
  }
  return { ...structuredClone(unsigned), signature };
}

/** ENOUGH_PERMISSION is protobuf enum 0, so a present result object with no code means the weight is enough. */
export function weightAccepted(resp) {
  if (!resp?.result || typeof resp.result !== 'object') return false;
  return (resp.result.code ?? 'ENOUGH_PERMISSION') === 'ENOUGH_PERMISSION';
}

/**
 * Ask the node, then broadcast only when both flags are true and the node already reports enough weight.
 * `allowBroadcast` is the process switch. `approveBroadcast` is the separate test approval.
 */
export async function broadcastIfApproved(chain, tx, { allowBroadcast = false, approveBroadcast = false } = {}) {
  if (allowBroadcast !== true || approveBroadcast !== true) fail('BROADCAST_DISABLED', 'Nile broadcast stays off until a separate approval');
  const weight = await chain.signWeight(tx);
  if (!weightAccepted(weight)) fail('MULTISIG_THRESHOLD_NOT_MET', 'the node did not accept the signature weight');
  return chain.broadcastOnce(tx);
}

export async function confirmedStatus(chain, txID) {
  return chain.chainStatus(txID);
}

const sunAmount = (value, label) => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) fail('FEE_UNAVAILABLE', `${label} is not a sun amount from the node`);
  return value;
};

/** Chain parameters as the node reports them. No fixed 100 TRX substitute. */
export async function quotePermissionFees(chain) {
  const [updateFeeSun, multiSignFeeSun, transactionFeeSun] = await Promise.all([
    chain.chainParameter('getUpdateAccountPermissionFee'),
    chain.chainParameter('getMultiSignFee'),
    chain.chainParameter('getTransactionFee'),
  ]);
  const update = sunAmount(updateFeeSun, 'getUpdateAccountPermissionFee');
  const multi = sunAmount(multiSignFeeSun, 'getMultiSignFee');
  const perByte = sunAmount(transactionFeeSun, 'getTransactionFee');
  return {
    updateAccountPermissionFeeSun: update,
    multiSignFeeSun: multi,
    transactionFeeSun: perByte,
    ownerUpdateFeeSun: Number(permissionUpdateFeeSun({ updateFeeSun: update, multiSignFeeSun: multi, signatureCount: 1 })),
    twoSignatureSurchargeSun: Number(permissionUpdateFeeSun({ updateFeeSun: 0, multiSignFeeSun: multi, signatureCount: 2 })),
  };
}

/**
 * Read activation, resources, and the unsigned permission update.
 * Stops at AWAITING_BROADCAST_APPROVAL. Does not sign and does not broadcast.
 */
export async function prepare2of3(chain, { accountHex41, signers }) {
  const fees = await quotePermissionFees(chain);
  const account = await chain.getAccount(accountHex41);
  const resourceReply = await chain.http('wallet/getaccountresource', { address: accountHex41, visible: false });
  const pools = parseAccountResource(resourceReply ?? {});
  const bandwidthAvailable = pools.freeBandwidthAvailable + pools.stakedBandwidthAvailable;
  const resources = {
    activated: isTronAccountPresent(account),
    balanceSun: Number(account?.balance ?? 0),
    bandwidthAvailable: bandwidthAvailable.toString(),
  };
  if (!resources.activated) {
    return auditEvidence({
      stage: 'ACCOUNT_INACTIVE',
      broadcast: false,
      nileMultisig: 'not-accepted',
      fees,
      resources,
    });
  }
  const plan = plan2of3Permission(account, accountHex41, signers);
  if (plan.action !== 'ADD') {
    return auditEvidence({
      stage: 'PERMISSION_PRESENT',
      broadcast: false,
      nileMultisig: 'not-accepted',
      permissionId: plan.permissionId,
      fees,
      resources,
    });
  }
  const head = await currentHead(chain);
  const unsigned = buildTransaction({
    contract: permissionUpdateContract(plan.body),
    blockID: head.blockID,
    nowMs: Date.now(),
  });
  const signedBytes = unsigned.raw_data_hex.length / 2 + 65;
  const bandwidthShort = BigInt(signedBytes) > bandwidthAvailable ? BigInt(signedBytes) - bandwidthAvailable : 0n;
  const bandwidthBurnSun = Number(bandwidthShort) * fees.transactionFeeSun;
  const quotedSun = fees.ownerUpdateFeeSun + bandwidthBurnSun;
  const signaturesNeeded = ownerSignaturesNeeded(plan.snapshot.owner);
  return auditEvidence({
    stage: resources.balanceSun >= quotedSun ? 'AWAITING_BROADCAST_APPROVAL' : 'BALANCE_BELOW_QUOTED_FEE',
    broadcast: false,
    nileMultisig: 'not-accepted',
    unsignedTxID: unsigned.txID,
    permissionId: plan.permissionId,
    ownerSignaturesNeeded: signaturesNeeded,
    quotedSun,
    bandwidthBurnSun,
    signedBytes,
    fees,
    resources,
    preserved: {
      owner: { threshold: plan.body.owner.threshold, keys: plan.body.owner.keys },
      active2: {
        name: plan.body.actives[0].permission_name,
        threshold: plan.body.actives[0].threshold,
        keys: plan.body.actives[0].keys,
      },
      active3: {
        name: plan.target.name,
        threshold: plan.target.threshold,
        keys: plan.target.keys,
        contractTypes: contractTypesOfBitmap(plan.target.operations),
      },
    },
  });
}

/** Public facts only. Private-key fields are dropped so a report cannot carry them. */
export function auditEvidence(input) {
  const drop = (value) => {
    if (Array.isArray(value)) return value.map(drop);
    if (value && typeof value === 'object') {
      const out = {};
      for (const [key, item] of Object.entries(value)) {
        if (/private|secret|password/i.test(key)) continue;
        out[key] = drop(item);
      }
      return out;
    }
    return value;
  };
  return drop(input);
}

async function probeNileSignWeight() {
  const chain = createChain({ host: NILE_HOST, expectedChainId: NILE_CHAIN_ID, retryDelaysMs: [] });
  const chainId = await chain.assertChain();
  const signers = createTestSigners();
  const head = await currentHead(chain);
  const unsigned = buildTransaction({
    contract: transferContract({
      fromHex41: signers[0].hex41,
      toHex41: signers[1].hex41,
      amountSun: 1,
      permissionId: 3,
    }),
    blockID: head.blockID,
    nowMs: Date.now(),
  });
  const signed = signTransaction(unsigned, signers[0].privateKeyHex);
  const weight = await chain.signWeight(signed);
  return auditEvidence({
    network: 'nile',
    broadcast: false,
    chainId,
    addresses: signers.map(({ role, hex41, base58 }) => ({ role, hex41, base58 })),
    permissionId: 3,
    signatures: signed.signature.length,
    signWeightCode: weight?.result?.code ?? (weight?.result ? 'ENOUGH_PERMISSION' : null),
    txID: signed.txID,
    note: 'read-only getsignweight on an unactivated account; this is not the 2-of-3 acceptance',
  });
}

async function quoteLiveFees() {
  const chain = createChain({ host: NILE_HOST, expectedChainId: NILE_CHAIN_ID, retryDelaysMs: [] });
  const chainId = await chain.assertChain();
  const fees = await quotePermissionFees(chain);
  return auditEvidence({
    network: 'nile',
    broadcast: false,
    chainId,
    nileMultisig: 'not-accepted',
    fees,
    note: 'Nile chain parameters only; no account and no broadcast',
  });
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  const probe = process.argv.includes('--probe');
  const fees = process.argv.includes('--fees');
  if (!probe && !fees) {
    console.log('Nile 2-of-3 lab does not broadcast. Run: node --test test-node/nile-2of3.test.mjs');
    console.log('Read-only Nile chain parameters: node scripts/nile-2of3.mjs --fees');
    console.log('Read-only Nile getsignweight: node scripts/nile-2of3.mjs --probe');
  } else {
    const run = fees ? quoteLiveFees() : probeNileSignWeight();
    run
      .then((report) => {
        console.log(JSON.stringify(report));
        if (report.signWeightCode === 'ENOUGH_PERMISSION') process.exitCode = 1;
      })
      .catch((error) => {
        console.error(error?.message ?? String(error));
        process.exitCode = 2;
      });
  }
}

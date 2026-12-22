/**
 * R5.49 step 3: build unsigned Nile USDT transfer under Active #3.
 * Reuses sync-node-tron prepareProxyTransfer / chain.buildTrigger.
 * Does not sign or broadcast.
 */
import { createRequire } from 'node:module';
import { NILE_USDT, NILE_CHAIN_ID, hexAddress, units } from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import { createChain } from '../../../sync-node-tron/scripts/chain.mjs';
import { prepareProxyTransfer } from '../../../sync-node-tron/scripts/native-proxy-transfer.mjs';
import { checkUsdtPolicy } from '../r548/core.mjs';
import { NILE_ORIGIN } from '../../../sync-node-nile-orchestrator/src/constants.mjs';

const require = createRequire(new URL('../../../sync-node-tron/package.json', import.meta.url));
const { TronWeb } = require('tronweb');
const { ethers } = require('ethers');

const CODES = new Set([
  'INVALID_CONFIG',
  'POLICY_DENIED',
  'AMOUNT_DENIED',
  'POLICY_EXPIRED',
  'BUILD_FAILED',
  'TX_CHECK_FAILED',
]);

const fail = (code, detail) => {
  const err = Object.assign(new Error(detail ? `${code}:${detail}` : code), { code });
  throw err;
};

const DEFAULT_FEE = 100_000_000;
const DEFAULT_WINDOW_MS = 120_000;

export function defaultPolicy({
  contractHex41 = NILE_USDT,
  recipientBase58,
  maxBaseUnits = '1000000',
  expiresAt = new Date(Date.now() + 23 * 3600 * 1000).toISOString(),
} = {}) {
  if (!recipientBase58) fail('INVALID_CONFIG');
  return {
    contract: TronWeb.address.fromHex(contractHex41),
    contractHex41,
    recipients: [recipientBase58],
    maxBaseUnits: String(maxBaseUnits),
    expiresAt,
  };
}

export function normalizeBuildInput({
  owner = process.env.DEVICE_APPROVAL_OWNER || process.env.R545_OWNER_BASE58,
  signer = process.env.SYNCNODE_SIGNER_BASE58,
  recipient = process.env.R549_USDT_RECIPIENT || process.env.R536_USDT_RECIPIENT || signer,
  amount = process.env.R549_USDT_AMOUNT || process.env.R536_USDT_AMOUNT || '1',
  feeLimitSun = Number(process.env.R549_FEE_LIMIT_SUN || DEFAULT_FEE),
  permissionId = 3,
  fullHost = process.env.NILE_FULL_HOST || process.env.NILE_URL || NILE_ORIGIN,
  policy = null,
} = {}) {
  if (!owner || !signer || !recipient) fail('INVALID_CONFIG');
  const ownerHex41 = hexAddress(owner);
  const signerHex41 = hexAddress(signer);
  const recipientHex41 = hexAddress(recipient);
  if (ownerHex41 === signerHex41) fail('INVALID_CONFIG', 'signer must differ from owner');
  const amountText = units(String(amount));
  const pol = policy || defaultPolicy({
    recipientBase58: TronWeb.address.fromHex(recipientHex41),
    maxBaseUnits: process.env.R549_USDT_MAX || '1000000',
  });
  try {
    checkUsdtPolicy({
      contract: pol.contract,
      recipient: TronWeb.address.fromHex(recipientHex41),
      amount: amountText,
      permissionId,
    }, pol);
  } catch (e) {
    const msg = String(e?.message || e);
    if (msg.includes('AMOUNT')) fail('AMOUNT_DENIED');
    if (msg.includes('EXPIRED')) fail('POLICY_EXPIRED');
    fail('POLICY_DENIED');
  }
  if (!Number.isSafeInteger(feeLimitSun) || feeLimitSun < 1 || feeLimitSun > 100_000_000) fail('INVALID_CONFIG', 'feeLimit');
  return {
    ownerBase58: TronWeb.address.fromHex(ownerHex41),
    signerBase58: TronWeb.address.fromHex(signerHex41),
    recipientBase58: TronWeb.address.fromHex(recipientHex41),
    ownerHex41,
    signerHex41,
    recipientHex41,
    tokenHex41: NILE_USDT,
    tokenBase58: TronWeb.address.fromHex(NILE_USDT),
    amount: amountText,
    feeLimitSun,
    permissionId,
    fullHost: String(fullHost).replace(/\/$/, ''),
    policy: pol,
  };
}

/**
 * @param {object} input
 * @param {{ prepare?: Function, createChainImpl?: Function }} [deps]
 */
export async function buildUnsignedUsdtTransfer(input = {}, deps = {}) {
  const evidence = {
    schemaVersion: 1,
    phase: 'R5.49_STEP_3',
    startedAt: new Date().toISOString(),
    network: 'nile',
    chainId: NILE_CHAIN_ID,
    binding: null,
    policy: null,
    unsignedTx: null,
    expected: null,
    checks: {},
    ok: false,
    errors: [],
    signed: false,
    broadcastEnabled: false,
    broadcastAttempted: false,
    PRODUCTION_E2E_SUCCESS: false,
    note: 'Unsigned TriggerSmartContract only; not signed; not broadcast; not PRODUCTION_E2E_SUCCESS',
  };
  try {
    const cfg = normalizeBuildInput(input);
    evidence.binding = {
      owner: cfg.ownerBase58,
      signerS: cfg.signerBase58,
      recipient: cfg.recipientBase58,
      contract: cfg.tokenBase58,
      contractHex41: cfg.tokenHex41,
      amount: cfg.amount,
      feeLimitSun: cfg.feeLimitSun,
      permissionId: cfg.permissionId,
      node: cfg.fullHost,
    };
    evidence.policy = {
      contract: cfg.policy.contract,
      recipients: cfg.policy.recipients,
      maxBaseUnits: cfg.policy.maxBaseUnits,
      expiresAt: cfg.policy.expiresAt,
    };
    evidence.checks.policyOk = true;
    evidence.checks.permissionIdIs3 = cfg.permissionId === 3;
    evidence.checks.tokenIsNileUsdt = cfg.tokenHex41 === NILE_USDT;

    const prepare = deps.prepare || prepareProxyTransfer;
    const createChainImpl = deps.createChainImpl || createChain;
    // Injected prepare may be fully mocked; only open a Nile client for the real builder.
    const chain = deps.chain
      ?? (deps.prepare
        ? null
        : createChainImpl({
          host: cfg.fullHost,
          expectedChainId: NILE_CHAIN_ID,
        }));

    let prepared;
    try {
      prepared = await prepare({
        chain,
        ethers,
        expectedChainId: NILE_CHAIN_ID,
        ownerHex41: cfg.ownerHex41,
        signerHex41: cfg.signerHex41,
        tokenHex41: cfg.tokenHex41,
        toHex41: cfg.recipientHex41,
        amount: BigInt(cfg.amount),
        feeLimit: cfg.feeLimitSun,
        windowMs: DEFAULT_WINDOW_MS,
      });
    } catch (e) {
      fail('BUILD_FAILED', String(e?.message || e).slice(0, 200));
    }

    const tx = prepared.tx;
    const expected = prepared.expected;
    evidence.checks.builtPermissionId = Number(tx?.raw_data?.contract?.[0]?.Permission_id) === 3;
    evidence.checks.builtTypeTrigger = tx?.raw_data?.contract?.[0]?.type === 'TriggerSmartContract';
    evidence.checks.expectedPermissionId = Number(expected?.permissionId) === 3;
    evidence.checks.txIdPresent = typeof tx?.txID === 'string' && /^[a-f0-9]{64}$/i.test(tx.txID);
    evidence.checks.noSignature = !tx?.signature || (Array.isArray(tx.signature) && tx.signature.length === 0);
    evidence.checks.broadcastFalse = prepared.broadcast === false;

    if (!evidence.checks.builtPermissionId || !evidence.checks.builtTypeTrigger || !evidence.checks.txIdPresent) {
      fail('TX_CHECK_FAILED');
    }

    // Strip any accidental signature field for evidence clarity.
    const { signature: _sig, ...unsignedSafe } = tx;
    evidence.unsignedTx = {
      txID: unsignedSafe.txID,
      Permission_id: unsignedSafe.raw_data.contract[0].Permission_id,
      type: unsignedSafe.raw_data.contract[0].type,
      fee_limit: unsignedSafe.raw_data.fee_limit,
      owner_address: unsignedSafe.raw_data.contract[0].parameter?.value?.owner_address,
      contract_address: unsignedSafe.raw_data.contract[0].parameter?.value?.contract_address,
      call_value: unsignedSafe.raw_data.contract[0].parameter?.value?.call_value ?? 0,
      dataPrefix: String(unsignedSafe.raw_data.contract[0].parameter?.value?.data || '').slice(0, 8),
    };
    evidence.expected = {
      ownerHex41: expected.ownerHex41,
      signerHex41: expected.signerHex41,
      toHex41: expected.toHex41,
      tokenHex41: expected.tokenHex41,
      amount: expected.amount,
      permissionId: expected.permissionId,
      feeLimit: expected.feeLimit,
      txID: expected.txID || tx.txID,
    };
    // Full unsigned body for step 4/5 handoff (expiration / window re-check).
    evidence.preparedTx = unsignedSafe;
    evidence.ok = Object.values(evidence.checks).every(Boolean);
  } catch (error) {
    evidence.errors.push({
      code: CODES.has(error?.code) ? error.code : 'BUILD_FAILED',
      detail: String(error?.message || error).slice(0, 240),
    });
    evidence.ok = false;
  }
  evidence.completedAt = new Date().toISOString();
  return evidence;
}

// Independent checks of what actually landed on chain for each sponsor operation, from the transaction body
// (`wallet/gettransactionbyid`) and its info (`wallet/gettransactioninfobyid`), not from our own records.
// java-tron JSON omits protobuf defaults: resource BANDWIDTH (0) and lock=false are absent from the body.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { normalizeTronAddress } = require('./tron-address.cjs');

const APPROVE_SELECTOR = '095ea7b3';
const asBig = (v) => BigInt(v ?? 0);
const hex41Of = (addr) => normalizeTronAddress(String(addr ?? ''))?.hex41 ?? null;
const sameAddress = (a, b) => {
  const x = hex41Of(a);
  return x !== null && x === hex41Of(b);
};

export function contractOf(tx) {
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1) return null;
  return { type: c[0]?.type ?? null, value: c[0]?.parameter?.value ?? {} };
}

export function contractRetOf(tx) {
  return tx?.ret?.[0]?.contractRet ?? null;
}

const resourceOf = (value) => (value?.resource == null || value.resource === 0 || value.resource === 'BANDWIDTH' ? 'BANDWIDTH'
  : value.resource === 1 || value.resource === 'ENERGY' ? 'ENERGY' : String(value.resource));

function commonResourceChecks(tx, expected, type) {
  if (!tx?.txID) return 'transaction not found';
  if (expected.txID && tx.txID !== expected.txID) return `txID ${tx.txID} is not the recorded ${expected.txID}`;
  const c = contractOf(tx);
  if (!c) return 'transaction does not carry exactly one contract';
  if (c.type !== type) return `contract type is ${c.type}, expected ${type}`;
  const v = c.value;
  if (!sameAddress(v.owner_address, expected.providerHex41)) return 'owner is not the resource provider R';
  if (!sameAddress(v.receiver_address, expected.receiverHex41)) return 'receiver is not owner A';
  if (resourceOf(v) !== expected.resource) return `resource is ${resourceOf(v)}, expected ${expected.resource}`;
  if (asBig(v.balance) !== asBig(expected.balanceSun)) return `balance ${asBig(v.balance)} sun is not the planned ${asBig(expected.balanceSun)}`;
  return null;
}

/** R creates A's account (AccountCreateContract). Null when it matches. */
export function verifyActivateAccountTransaction(tx, expected) {
  if (!tx?.txID) return 'transaction not found';
  if (expected.txID && tx.txID !== expected.txID) return `txID ${tx.txID} is not the recorded ${expected.txID}`;
  const c = contractOf(tx);
  if (!c) return 'transaction does not carry exactly one contract';
  if (c.type !== 'AccountCreateContract') return `contract type is ${c.type}, expected AccountCreateContract`;
  const v = c.value;
  if (!sameAddress(v.owner_address, expected.providerHex41)) return 'owner is not the resource provider R';
  if (!sameAddress(v.account_address, expected.accountHex41)) return 'account_address is not owner A';
  if (contractRetOf(tx) !== 'SUCCESS') return `contractRet is ${contractRetOf(tx)}`;
  return null;
}

/** R → A TransferContract for exactly the planned TRX (fixed-fee gap), SUCCESS. Null when it matches. */
export function verifyFundTransaction(tx, expected) {
  if (!tx?.txID) return 'transaction not found';
  if (expected.txID && tx.txID !== expected.txID) return `txID ${tx.txID} is not the recorded ${expected.txID}`;
  const c = contractOf(tx);
  if (!c) return 'transaction does not carry exactly one contract';
  if (c.type !== 'TransferContract') return `contract type is ${c.type}, expected TransferContract`;
  const v = c.value;
  if (!sameAddress(v.owner_address, expected.providerHex41)) return 'sender is not the resource provider R';
  if (!sameAddress(v.to_address, expected.receiverHex41)) return 'recipient is not owner A';
  if (asBig(v.amount) !== asBig(expected.amountSun)) return `amount ${asBig(v.amount)} sun is not the planned ${asBig(expected.amountSun)}`;
  if (contractRetOf(tx) !== 'SUCCESS') return `contractRet is ${contractRetOf(tx)}`;
  return null;
}

/** R → A DelegateResourceContract with the planned share, no lock, and a SUCCESS result. Null when it matches. */
export function verifyDelegateTransaction(tx, expected) {
  const base = commonResourceChecks(tx, expected, 'DelegateResourceContract');
  if (base) return base;
  const v = contractOf(tx).value;
  if (Boolean(v.lock) !== Boolean(expected.lock)) return `lock is ${Boolean(v.lock)}, expected ${Boolean(expected.lock)}`;
  if (!expected.lock && v.lock_period != null && asBig(v.lock_period) !== 0n) return 'lock_period set on an unlocked delegation';
  if (contractRetOf(tx) !== 'SUCCESS') return `contractRet is ${contractRetOf(tx)}`;
  return null;
}

/** R → A UnDelegateResourceContract for exactly the reclaimed share, SUCCESS. */
export function verifyUndelegateTransaction(tx, expected) {
  const base = commonResourceChecks(tx, expected, 'UnDelegateResourceContract');
  if (base) return base;
  if (contractRetOf(tx) !== 'SUCCESS') return `contractRet is ${contractRetOf(tx)}`;
  return null;
}

/**
 * A's own TriggerSmartContract: caller A, target the token, approve(S, amount), no TRX value, SUCCESS receipt, and
 * the allowance read after the tx equals the planned amount.
 */
export function verifyOwnerApproveTransaction(tx, info, expected) {
  if (!tx?.txID) return 'transaction not found';
  if (expected.txID && tx.txID !== expected.txID) return `txID ${tx.txID} is not the recorded ${expected.txID}`;
  const c = contractOf(tx);
  if (!c) return 'transaction does not carry exactly one contract';
  if (c.type !== 'TriggerSmartContract') return `contract type is ${c.type}, expected TriggerSmartContract`;
  const v = c.value;
  if (!sameAddress(v.owner_address, expected.ownerHex41)) return 'caller is not owner A';
  if (!sameAddress(v.contract_address, expected.tokenHex41)) return 'target is not the token';
  if (asBig(v.call_value) !== 0n) return 'call carries TRX value';
  const data = String(v.data ?? '').replace(/^0x/i, '').toLowerCase();
  if (data.length !== 8 + 64 * 2 || !data.startsWith(APPROVE_SELECTOR)) return 'call is not approve(address,uint256)';
  const spender = '41' + data.slice(8 + 24, 8 + 64);
  if (spender !== hex41Of(expected.spenderHex41)) return 'approve spender is not the SyncAccount S';
  if (BigInt('0x' + data.slice(8 + 64)) !== asBig(expected.amount)) return 'approve amount differs from the plan';
  if (contractRetOf(tx) !== 'SUCCESS') return `contractRet is ${contractRetOf(tx)}`;
  if (info?.receipt?.result && info.receipt.result !== 'SUCCESS') return `receipt result is ${info.receipt.result}`;
  if (expected.allowanceAfter != null && asBig(expected.allowanceAfter) !== asBig(expected.amount)) {
    return `allowance(A, S) is ${asBig(expected.allowanceAfter)} after the tx, expected ${asBig(expected.amount)}`;
  }
  return null;
}

/** Resource usage and burned TRX from `gettransactioninfobyid`; decimal strings. */
export function receiptFees(info) {
  const r = info?.receipt ?? {};
  const energyFee = asBig(r.energy_fee);
  const netFee = asBig(r.net_fee);
  const fee = asBig(info?.fee);
  return {
    energyUsageTotal: asBig(r.energy_usage_total).toString(),
    energyFromStake: asBig(r.energy_usage).toString(),
    originEnergyUsage: asBig(r.origin_energy_usage).toString(),
    energyFeeSun: energyFee.toString(),
    netUsage: asBig(r.net_usage).toString(),
    netFeeSun: netFee.toString(),
    feeSun: fee.toString(),
    otherFeeSun: (fee > energyFee + netFee ? fee - energyFee - netFee : 0n).toString(),
  };
}

/** Business outcome and resource coverage are reported separately: an approve can succeed while A still burned TRX. */
export function approveCoverage(fees) {
  if (!fees) return { fullCoverage: null, burnedSun: null };
  const burned = asBig(fees.feeSun);
  return { fullCoverage: burned === 0n, burnedSun: burned.toString(), energyFeeSun: fees.energyFeeSun, netFeeSun: fees.netFeeSun, otherFeeSun: fees.otherFeeSun };
}

/** A's raw pool counters from `wallet/getaccountresource`, kept as decimal strings for before/after comparison. */
export function resourceSnapshot(res, at) {
  const pick = (k) => asBig(res?.[k]).toString();
  return {
    at,
    freeNetLimit: pick('freeNetLimit'),
    freeNetUsed: pick('freeNetUsed'),
    NetLimit: pick('NetLimit'),
    NetUsed: pick('NetUsed'),
    EnergyLimit: pick('EnergyLimit'),
    EnergyUsed: pick('EnergyUsed'),
  };
}

/**
 * Which bandwidth pool an approve drew from, judged from A's snapshots right before broadcast and after it landed.
 * net_fee = 0 alone only proves no TRX was burned, not that free bandwidth was untouched.
 * Usage recovers over time and A may send other txs meanwhile, so the deltas are observations, not proof:
 * STAKED_POOL = staked/delegated usage rose while free usage did not; FREE_POOL_OBSERVED = free usage rose.
 */
export function bandwidthSourceFromSnapshots({ before, after, fees }) {
  if (!before || !after || before.error || after.error) {
    return { verdict: 'UNKNOWN', freeBandwidthUnused: null, reason: 'missing resource snapshot' };
  }
  const freeNetUsedDelta = asBig(after.freeNetUsed) - asBig(before.freeNetUsed);
  const netUsedDelta = asBig(after.NetUsed) - asBig(before.NetUsed);
  const netFee = asBig(fees?.netFeeSun);
  let verdict = 'INCONCLUSIVE';
  if (netFee > 0n) verdict = 'BURNED_TRX';
  else if (freeNetUsedDelta > 0n) verdict = 'FREE_POOL_OBSERVED';
  else if (netUsedDelta > 0n) verdict = 'STAKED_POOL';
  // true only when staked usage rose and free did not; false when free/burn observed; null = cannot tell
  // (recovery, concurrent txs, or flat counters) — never force true from net_fee=0 alone.
  const freeBandwidthUnused = verdict === 'STAKED_POOL' ? true
    : (verdict === 'FREE_POOL_OBSERVED' || verdict === 'BURNED_TRX') ? false
      : null;
  return {
    verdict,
    freeBandwidthUnused,
    netUsage: asBig(fees?.netUsage).toString(),
    netFeeSun: netFee.toString(),
    freeNetUsedDelta: freeNetUsedDelta.toString(),
    netUsedDelta: netUsedDelta.toString(),
    before,
    after,
  };
}

/** `wallet/getdelegatedresourcev2` (R → A): aggregate share for one resource, in SUN. */
export function delegatedBalanceOf(response, resource) {
  const rows = Array.isArray(response?.delegatedResource) ? response.delegatedResource : [];
  const key = resource === 'ENERGY' ? 'frozen_balance_for_energy' : 'frozen_balance_for_bandwidth';
  return rows.reduce((sum, row) => sum + asBig(row?.[key]), 0n);
}

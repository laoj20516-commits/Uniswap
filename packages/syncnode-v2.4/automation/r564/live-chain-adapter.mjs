import { NILE_CHAIN_ID, NILE_USDT, canonical, hexAddress } from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import { ethers, utils } from '../../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import { txSigners } from '../../../sync-node-tron/scripts/native-permission-core.mjs';
import { normalizeNileChainId } from '../r566/walletconnect-session.mjs';
import { TRC20, decodeAllowanceResult, transferFromCalldata } from '../r563/calldata.mjs';
import { createLiveChainApi } from '../r563/live-chain.mjs';
import { createSignerAdapter } from './signer-adapter.mjs';
import { waitForReceipt } from './receipt-verifier.mjs';

function fail(code, detail) {
  throw Object.assign(new Error(detail ? `${code}:${detail}` : code), { code });
}

function evm(address) {
  return '0x' + hexAddress(address).slice(2);
}

/**
 * Real Nile createLiveChainApi: Owner approve, Signer S transferFrom.
 */
export function createNileLiveChainApi({
  chain,
  services,
  ownerSigner = null,
  spenderSigner = null,
  signApproveViaWallet = null,
  tokenHex41 = NILE_USDT,
  feeLimitSun = 100_000_000,
  timeoutMs = 120_000,
  pollMs = 2_000,
  sleep,
} = {}) {
  if (!chain || typeof chain.broadcastOnce !== 'function') fail('CHAIN_UNAVAILABLE', 'chain');
  const signers = createSignerAdapter({ ownerSigner, spenderSigner, signApproveViaWallet });

  async function readAllowance({ owner, spender }) {
    if (typeof chain.view === 'function') {
      const value = await chain.view(hexAddress(tokenHex41), TRC20, 'allowance', [evm(owner), evm(spender)]);
      return BigInt(value);
    }
    if (typeof chain.simulate === 'function') {
      const s = await chain.simulate(hexAddress(owner), hexAddress(tokenHex41), TRC20, 'allowance', [evm(owner), evm(spender)]);
      if (!s.ok) fail('CHAIN_UNAVAILABLE', s.reason);
      return BigInt(s.result[0]);
    }
    fail('CHAIN_UNAVAILABLE', 'view');
  }

  function checkTrigger(tx, actor, data, { confirmed = false } = {}) {
    const raw = tx?.raw_data;
    const contract = raw?.contract?.[0];
    const value = contract?.parameter?.value;
    if (raw?.contract?.length !== 1 || contract.type !== 'TriggerSmartContract'
      || (contract.Permission_id ?? 0) !== 0 || raw.fee_limit !== feeLimitSun
      || (!confirmed && raw.expiration <= Date.now()) || !utils.transaction.txCheck(tx)
      || hexAddress(value.owner_address) !== hexAddress(actor)
      || hexAddress(value.contract_address) !== hexAddress(tokenHex41)
      || String(value.data).toLowerCase() !== data.slice(2).toLowerCase()
      || Number(value.call_value ?? 0) !== 0 || Number(value.call_token_value ?? 0) !== 0
      || Number(value.token_id ?? 0) !== 0 || (!confirmed && tx.signature?.length)) fail('PLAN_REJECTED');
    return tx;
  }

  async function signBound(tx, actor, sign) {
    const expected = structuredClone(tx);
    const signed = await sign(tx);
    if (!signed || signed.txID !== expected.txID || signed.raw_data_hex !== expected.raw_data_hex
      || canonical(signed.raw_data) !== canonical(expected.raw_data)
      || !utils.transaction.txCheck(signed) || signed.signature?.length !== 1
      || txSigners(ethers, signed)[0] !== hexAddress(actor)) fail('SIGNED_TRANSACTION_MISMATCH');
    return { ...expected, signature: signed.signature };
  }

  const approveData = (plan) => TRC20.encodeFunctionData('approve', [evm(plan.spender), plan.amount]);

  async function buildApproveTx(plan) {
    if (typeof services?.buildTrc20Approve !== 'function') fail('CHAIN_UNAVAILABLE', 'buildTrc20Approve');
    const tx = await services.buildTrc20Approve({
      owner: plan.owner,
      spender: plan.spender,
      amountBaseUnits: plan.amount.toString(),
      tokenHex41: hexAddress(plan.token || tokenHex41),
      feeLimitSun,
    });
    return checkTrigger(tx, plan.owner, approveData(plan));
  }

  async function buildTransferFromTx(plan) {
    const data = plan.data || transferFromCalldata({
      from: plan.owner,
      to: plan.recipient,
      amount: plan.amount,
    });
    const tx = await chain.buildTrigger({
      ownerHex41: hexAddress(plan.spender),
      targetHex41: hexAddress(plan.token || tokenHex41),
      data,
      feeLimit: feeLimitSun,
      permissionId: 0,
      windowMs: 300_000,
    });
    return checkTrigger(tx, plan.spender, data);
  }

  async function broadcastOnce(signed) {
    const br = await chain.broadcastOnce(signed);
    if (br?.result === null) fail('BROADCAST_UNKNOWN', br.error || 'indeterminate');
    return br;
  }

  async function confirmedStatus(txID, kind, plan) {
    if (!plan || !['APPROVE', 'TRANSFER_FROM'].includes(kind)) fail('RECEIPT_FAILED', 'missing plan binding');
    const info = await chain.http('walletsolidity/gettransactioninfobyid', { value: txID });
    if (!info?.id) return { status: 'PENDING' };
    if (info.id !== txID || !Number.isSafeInteger(info.blockNumber) || info.blockNumber < 0
      || info.result === 'FAILED' || info.receipt?.result !== 'SUCCESS') {
      fail('RECEIPT_FAILED', 'invalid Nile execution receipt');
    }
    const tx = await chain.http('walletsolidity/gettransactionbyid', { value: txID });
    const actor = kind === 'APPROVE' ? plan.owner : plan.spender;
    const data = kind === 'APPROVE' ? approveData(plan)
      : transferFromCalldata({ from: plan.owner, to: plan.recipient, amount: plan.amount });
    if (tx?.txID !== txID || tx.ret?.length !== 1 || tx.ret[0].contractRet !== 'SUCCESS') {
      fail('RECEIPT_FAILED', 'invalid confirmed transaction');
    }
    checkTrigger(tx, actor, data, { confirmed: true });
    const signers = txSigners(ethers, tx);
    if (signers.length !== 1 || signers[0] !== hexAddress(actor)) fail('RECEIPT_FAILED', 'signer mismatch');
    const result = info.contractResult?.[0];
    if (typeof result === 'string' && result.length > 0 && !/^0{63}1$/i.test(result)) {
      fail('RECEIPT_FAILED', 'TRC20 call did not return true');
    }
    const block = await chain.http('walletsolidity/getblockbynum', { num: info.blockNumber });
    if (!/^[a-f0-9]{64}$/i.test(block?.blockID) || BigInt('0x' + block.blockID.slice(0, 16)) !== BigInt(info.blockNumber)
      || !block.transactions?.some((entry) => entry.txID === txID && entry.raw_data_hex === tx.raw_data_hex)) {
      fail('RECEIPT_FAILED', 'transaction not in confirmed block');
    }
    return { status: 'SUCCESS', txID, blockNumber: info.blockNumber, blockID: block.blockID };
  }

  return createLiveChainApi({
    tokenHex41: hexAddress(tokenHex41),
    readAllowance,
    buildApproveTx,
    buildTransferFromTx,
    async validatePlan(plan) {
      if (typeof chain.http !== 'function' || await chain.assertChain?.() !== NILE_CHAIN_ID) fail('CHAIN_UNAVAILABLE', 'Nile chain');
      if (!spenderSigner?.address || hexAddress(spenderSigner.address) !== hexAddress(plan.spender)) {
        fail('SIGNER_ROLE_MISMATCH', 'spender');
      }
    },
    signApprove: (tx, plan) => signBound(tx, plan.owner, (unsigned) => signers.signApprove(unsigned, plan)),
    signTransferFrom: (tx, plan) => signBound(tx, plan.spender, (unsigned) => signers.signTransferFrom(unsigned, plan)),
    broadcastOnce,
    waitReceipt: ({ txID, kind, plan }) => waitForReceipt({
      txID,
      chainStatus: (id) => confirmedStatus(id, kind, plan),
      timeoutMs,
      pollMs,
      sleep,
    }),
  });
}

export function createV25NileLiveFactory({ liveNile, services, getWcPairs } = {}) {
  if (!liveNile?.chain || !liveNile.spenderSigner) return undefined;
  return () => createNileLiveChainApi({
    chain: liveNile.chain,
    services,
    spenderSigner: liveNile.spenderSigner,
    async signApproveViaWallet(tx, plan) {
      const pairs = getWcPairs?.();
      const pair = pairs?.getSessionPair();
      const session = pair && pairs.publicStatus(pair);
      if (session?.status !== 'connected' || !normalizeNileChainId(session.chainId)
        || !session.address || !session.pairId) fail('OWNER_SIGN_REQUIRED');
      if (hexAddress(session.address) !== hexAddress(plan.owner)) fail('SIGNER_ROLE_MISMATCH', 'owner');
      const response = await pairs.signTransaction(session.pairId, tx);
      const result = response?.result ?? response;
      return result?.transaction ?? result;
    },
  });
}

export { decodeAllowanceResult };

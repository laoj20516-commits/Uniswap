// Shared fake Nile node + sponsor + native-permission service for node --test.
import { createRequire } from 'node:module';
import { DEFAULT_ACTIVE_OPERATIONS } from '../../scripts/native-account-core.mjs';
import { BUSINESS_OPERATIONS, TRC20_TRANSFER_TOPIC, usdtTransferCalldata } from '../../scripts/native-permission-core.mjs';
import { createNativePermissionEvidence, createNativePermissionService } from '../../scripts/native-permission-service.mjs';
import { createResourceSponsor } from '../../scripts/resource-sponsor-service.mjs';
import { openSponsorStore } from '../../scripts/resource-sponsor-store.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { utils: tronUtils } = require('tronweb');

export const TRIGGER_TYPE_URL = 'type.googleapis.com/protocol.TriggerSmartContract';
export const protobufHex = (rawData) => tronUtils.transaction.txPbToRawDataHex(tronUtils.transaction.txJsonToPb({ raw_data: rawData })).toLowerCase();

export const KEYS = ['11', '22', '33', '44', '55'].map((b) => new ethers.SigningKey('0x' + b.repeat(32)));
export const hex41Of = (key) => '41' + ethers.computeAddress(key).slice(2).toLowerCase();
export const [A, K, B, OUTSIDER, R] = KEYS.map(hex41Of);
export const [KEY_A, KEY_K, , KEY_OUT] = KEYS;
export const USDT = { hex41: '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f', base58: 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf', decimals: 6, symbol: 'USDT' };
export const UPDATE_FEE = 100_000_000n;
export const MULTI_SIGN_FEE = 1_000_000n;
export const WINDOW = 10 * 60 * 1000;
export const FEE_LIMIT = 100_000_000;
export const NILE_CHAIN_ID = 3448148188;
export const USDT_ORIGIN = '4165fa68800fff5a10346d1a3aa1fb2ce92f2e2971';

export const toAddress = (text, label) => {
  const s = String(text ?? '').trim().toLowerCase();
  const hex41 = s.startsWith('t') ? '41' + s.slice(1) : s;
  if (!/^41[0-9a-f]{40}$/.test(hex41)) throw Error(`${label} is not a TRON address`);
  return { hex41, base58: 'T' + hex41.slice(2) };
};
export const signWith = (key, tx) => ({ ...structuredClone(tx), signature: [key.sign('0x' + tx.txID).serialized.slice(2)] });
export const word = (n, bytes = 8) => BigInt(n).toString(16).padStart(bytes * 2, '0');

export const ownerPermission = { permission_name: 'owner', threshold: 1, keys: [{ address: A, weight: 1 }] };
export const defaultActive = { type: 'Active', id: 2, permission_name: 'active', threshold: 1, operations: DEFAULT_ACTIVE_OPERATIONS, keys: [{ address: A, weight: 1 }] };
export const business = (id = 3, patch = {}) => ({ type: 'Active', id, permission_name: 'business', threshold: 1, operations: BUSINESS_OPERATIONS, keys: [{ address: K, weight: 1 }], ...patch });
export const accountOf = (address, { balance = 0, actives = [defaultActive], owner = ownerPermission } = {}) => ({
  address, balance, create_time: 1, owner_permission: owner, active_permission: actives,
});
export const EMPTY_RES = {
  EnergyLimit: 0, EnergyUsed: 0, freeNetLimit: 600, freeNetUsed: 0, NetLimit: 0, NetUsed: 0,
  TotalEnergyLimit: 180_000_000_000, TotalEnergyWeight: 2_449_303_476, TotalNetLimit: 43_200_000_000, TotalNetWeight: 68_430_134_240,
};
export const usdtContractReply = (patch = {}) => ({
  origin_address: USDT_ORIGIN, contract_address: USDT.hex41, name: 'TetherToken', origin_energy_limit: 1_000_000_000, ...patch,
});

/**
 * A fake Nile node: real txIDs (sha256 of raw_data_hex), signatures checked against A's permissions like java-tron,
 * the fixed permission-update fee taken from A's balance, delegations and USDT transfers applied on landing.
 */
export function harness({
  owner = A,
  ownerAccount = accountOf(A),
  usdt = 10_000_000n,
  canB = 10_000_000_000n,
  canE = 10_000_000_000n,
  provider = R,
  sponsorEnabled = true,
  broadcastEnabled = true,
  broadcastHook = null,
  buildHook = null,
  serviceDeps = {},
  sponsorDeps = {},
  contractReply = null,
  originRes = null,
  bandwidthMode = 'STAKED_POOL_ONLY',
} = {}) {
  const clock = { now: Date.now() };
  const accounts = { [owner]: structuredClone(ownerAccount) };
  if (provider !== owner) {
    accounts[provider] = accountOf(provider, {
      balance: 10_000_000_000,
      actives: [{ ...defaultActive, keys: [{ address: provider, weight: 1 }] }],
      owner: { ...ownerPermission, keys: [{ address: provider, weight: 1 }] },
    });
  }
  const tokens = { [owner]: usdt };
  const res = { ...EMPTY_RES };
  const delegated = { ENERGY: 0, BANDWIDTH: 0 };
  const txs = new Map();
  const broadcasts = [];
  let n = 0;

  const register = (tx) => { txs.set(tx.txID, { tx, landed: false }); return tx; };
  const envelope = (rawHex, rawData) => register({ txID: ethers.sha256('0x' + rawHex).slice(2), raw_data_hex: rawHex, raw_data: rawData, visible: false });
  const providerTx = (type, value) => {
    n += 1;
    return envelope('0b' + word(n, 4) + word(clock.now), { contract: [{ type, parameter: { value } }], expiration: clock.now + 60_000 });
  };

  function permissionFor(account, pid) {
    if (pid === 0) return account.owner_permission;
    return (account.active_permission ?? []).find((p) => p.id === pid) ?? null;
  }
  function signWeightOf(tx) {
    const c = tx.raw_data.contract[0];
    const pid = c.Permission_id ?? 0;
    const account = accounts[c.parameter.value.owner_address];
    const permission = account ? permissionFor(account, pid) : null;
    if (!permission) return { result: { code: 'PERMISSION_ERROR', message: `permission ${pid} isn't exist` } };
    const approved = [];
    let weight = 0;
    for (const s of tx.signature ?? []) {
      let who = null;
      try { who = '41' + ethers.recoverAddress('0x' + tx.txID, '0x' + s).slice(2).toLowerCase(); } catch { /* unrecoverable */ }
      const key = permission.keys.find((k) => k.address === who);
      if (!key) return { result: { code: 'PERMISSION_ERROR', message: `${who} is not contained of permission` }, permission: { id: pid, threshold: permission.threshold } };
      approved.push(who);
      weight += key.weight;
    }
    return {
      result: weight >= permission.threshold ? {} : { code: 'NOT_ENOUGH_PERMISSION' },
      permission: { ...(pid ? { id: pid } : {}), threshold: permission.threshold },
      approved_list: approved,
      current_weight: weight,
    };
  }

  function land(signed) {
    const c = signed.raw_data.contract[0];
    const v = c.parameter.value;
    let info = { id: signed.txID, blockNumber: 7, fee: 0, receipt: { result: 'SUCCESS', net_usage: 270 } };
    if (c.type === 'TransferContract') {
      accounts[v.to_address] = accounts[v.to_address] ?? accountOf(v.to_address);
      accounts[v.to_address].balance += Number(v.amount);
    } else if (c.type === 'DelegateResourceContract' || c.type === 'UnDelegateResourceContract') {
      const resource = v.resource === 'ENERGY' ? 'ENERGY' : 'BANDWIDTH';
      const sign = c.type === 'DelegateResourceContract' ? 1 : -1;
      delegated[resource] += sign * Number(v.balance);
      if (resource === 'ENERGY') res.EnergyLimit += sign * 1_000_000;
      else res.NetLimit += sign * 10_000;
    } else if (c.type === 'AccountPermissionUpdateContract') {
      const account = accounts[v.owner_address];
      const fee = Number(UPDATE_FEE + (signed.signature.length > 1 ? MULTI_SIGN_FEE : 0n));
      if (account.balance < fee) return { result: false, code: 'CONTRACT_VALIDATE_ERROR', message: 'balance is not sufficient' };
      account.balance -= fee;
      account.owner_permission = { permission_name: v.owner.permission_name, threshold: v.owner.threshold, keys: v.owner.keys };
      account.active_permission = v.actives.map((p, i) => ({ type: 'Active', id: 2 + i, permission_name: p.permission_name, threshold: p.threshold, operations: p.operations, keys: p.keys }));
      info = { ...info, fee, receipt: { result: 'SUCCESS', net_usage: 300 } };
    } else if (c.type === 'TriggerSmartContract') {
      const to = '41' + v.data.slice(8 + 24, 8 + 64);
      const amount = BigInt('0x' + v.data.slice(8 + 64));
      const ok = (tokens[v.owner_address] ?? 0n) >= amount;
      if (ok) {
        tokens[v.owner_address] -= amount;
        tokens[to] = (tokens[to] ?? 0n) + amount;
      }
      info = {
        ...info,
        receipt: { result: ok ? 'SUCCESS' : 'REVERT', energy_usage_total: 14_000, energy_usage: 14_000, origin_energy_usage: 0, energy_fee: 0, net_usage: 345, net_fee: 0 },
        log: ok ? [{ address: USDT.hex41.slice(2), topics: [TRC20_TRANSFER_TOPIC, '0'.repeat(24) + v.owner_address.slice(2), '0'.repeat(24) + to.slice(2)], data: word(amount, 32) }] : [],
      };
    }
    txs.set(signed.txID, { tx: { ...signed, ret: [{ contractRet: info.receipt.result }] }, info, landed: true });
    return { result: true };
  }

  const chain = {
    getAccount: async (hex41) => structuredClone(accounts[hex41] ?? {}),
    chainParameter: async (key) => ({ getUpdateAccountPermissionFee: Number(UPDATE_FEE), getMultiSignFee: Number(MULTI_SIGN_FEE) })[key] ?? null,
    signWeight: async (tx) => signWeightOf(tx),
    async buildPermissionUpdate(body, windowMs) {
      if (accounts[body.owner_address].balance < Number(UPDATE_FEE)) throw Error('Node did not build the permission update: balance is not sufficient');
      n += 1;
      const { visible: _v, ...value } = structuredClone(body);
      return envelope('0a' + word(n, 4) + body.owner_address + word(clock.now + windowMs), {
        contract: [{ type: 'AccountPermissionUpdateContract', parameter: { value } }], expiration: clock.now + windowMs,
      });
    },
    /** Real protobuf raw_data / raw_data_hex (tronweb codec), like java-tron's triggersmartcontract. */
    async buildTrigger({ ownerHex41, targetHex41, data, feeLimit, permissionId = 0, windowMs = 0 }) {
      n += 1;
      const terms = buildHook ? buildHook({ ownerHex41, targetHex41, data }) : { ownerHex41, targetHex41, data };
      const contract = {
        parameter: { value: { data: terms.data.slice(2), owner_address: terms.ownerHex41, contract_address: terms.targetHex41, call_value: 0 }, type_url: TRIGGER_TYPE_URL },
        type: 'TriggerSmartContract',
      };
      if (permissionId) contract.Permission_id = permissionId;
      const rawData = {
        contract: [contract],
        ref_block_bytes: word(n, 2),
        ref_block_hash: word(n, 8),
        expiration: clock.now + windowMs,
        fee_limit: feeLimit,
        timestamp: clock.now,
      };
      return envelope(protobufHex(rawData), rawData);
    },
    async broadcastOnce(signed) {
      const type = signed.raw_data.contract[0].type;
      broadcasts.push({ txID: signed.txID, type });
      const hooked = broadcastHook?.(signed, type);
      if (hooked) {
        if (hooked.land) land(signed);
        return hooked.response;
      }
      if (type === 'AccountPermissionUpdateContract' || type === 'TriggerSmartContract') {
        const w = signWeightOf(signed);
        if (w.result.code) return { result: false, code: 'SIGERROR', message: w.result.message ?? w.result.code };
      }
      return land(signed);
    },
    async chainStatus(txID) {
      const t = txs.get(txID);
      if (!t?.landed) return { status: 'NOT_FOUND' };
      return { status: t.info.receipt.result === 'SUCCESS' ? 'SUCCESS' : 'FAILED', blockNumber: t.info.blockNumber };
    },
    async http(endpoint, body) {
      if (endpoint === 'wallet/gettransactionbyid') return txs.get(body.value)?.landed ? txs.get(body.value).tx : {};
      if (endpoint === 'wallet/gettransactioninfobyid') return txs.get(body.value)?.landed ? txs.get(body.value).info : {};
      if (endpoint === 'wallet/estimateenergy') return { result: { result: true }, energy_required: 14_000 };
      if (endpoint === 'wallet/getcontract') {
        if (contractReply === 'throw') throw Error('wallet/getcontract: network error ECONNRESET');
        return contractReply ?? {};
      }
      if (endpoint === 'wallet/getaccountresource') {
        if (body.address === owner) return { ...res };
        if (originRes && body.address === USDT_ORIGIN) return { ...originRes };
        return { ...EMPTY_RES };
      }
      if (endpoint === 'wallet/getcandelegatedmaxsize') return { max_size: String(Number(body.type) === 0 ? canB : canE) };
      if (endpoint === 'wallet/getdelegatedresourcev2') {
        return { delegatedResource: [{ frozen_balance_for_energy: delegated.ENERGY, frozen_balance_for_bandwidth: delegated.BANDWIDTH }] };
      }
      return {};
    },
  };
  const hexOf = (base58) => toAddress(base58, 'address').hex41;
  const signer = {
    transactionBuilder: {
      sendTrx: async (to, sun) => providerTx('TransferContract', { owner_address: provider, to_address: hexOf(to), amount: sun }),
      delegateResource: async (sun, receiver, resource) => providerTx('DelegateResourceContract', {
        owner_address: provider, receiver_address: hexOf(receiver), balance: sun, ...(resource === 'ENERGY' ? { resource: 'ENERGY' } : {}),
      }),
      undelegateResource: async (sun, receiver, resource) => providerTx('UnDelegateResourceContract', {
        owner_address: provider, receiver_address: hexOf(receiver), balance: sun, ...(resource === 'ENERGY' ? { resource: 'ENERGY' } : {}),
      }),
      createAccount: async () => { throw Error('A must already exist in these tests'); },
    },
    trx: { sign: async (tx) => ({ ...tx, signature: ['ab'.repeat(65)] }) },
  };
  const store = openSponsorStore({ file: ':memory:' });
  const sponsor = createResourceSponsor({
    chain,
    signer: sponsorEnabled ? signer : null,
    provider: toAddress(provider, 'R'),
    store,
    readAllowance: async () => 0n,
    ownerEvidence: createNativePermissionEvidence({ chain, ethers }),
    config: { confirmTries: 2, confirmIntervalMs: 1, lockWaitMs: 2000, feeLimit: FEE_LIMIT, windowMs: WINDOW },
    nowMs: () => clock.now,
    sleep: async () => {},
    ...sponsorDeps,
  });
  const native = createNativePermissionService({
    chain, store, resourceSponsor: sponsor, provider: toAddress(provider, 'R'), usdt: USDT, ethers, toAddress,
    readTokenBalance: async (hex41) => tokens[hex41] ?? 0n,
    config: { chainId: NILE_CHAIN_ID, feeLimit: FEE_LIMIT, windowMs: WINDOW, bandwidthMode, broadcastEnabled },
    nowMs: () => clock.now,
    ...serviceDeps,
  });
  const ops = (sponsorId, kind) => store.listOperations(sponsorId).filter((o) => !kind || o.kind === kind);
  const sent = (type) => broadcasts.filter((x) => x.type === type);
  return { clock, accounts, tokens, res, originRes, chain, store, sponsor, native, ops, sent, broadcasts, ethers };
}

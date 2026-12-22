// Pure helpers for the TRE (local TRON private chain) end-to-end run. No network access here.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

/** Chains the TRE script must never touch, keyed by chain id (last 4 bytes of the genesis block id). */
export const PUBLIC_CHAIN_IDS = Object.freeze({ 728126428: 'mainnet', 3448148188: 'nile', 2494104990: 'shasta' });

/** java-tron chain parameters the port needs: CREATE2/EXTCODEHASH, CHAINID/SELFBALANCE, native multisig. */
export const REQUIRED_CHAIN_PARAMETERS = Object.freeze(['getAllowTvmConstantinople', 'getAllowTvmIstanbul', 'getAllowMultiSign']);

export const TRE_PREAPPROVE = 'allowMultiSign:1,allowTvmConstantinople:1,allowTvmSolidity059:1,allowTvmIstanbul:1,allowTvmLondon:1';

export const CONTRACT_TYPES = Object.freeze({ AccountPermissionUpdateContract: 46, TriggerSmartContract: 31 });

const HEX32 = /^[0-9a-fA-F]{64}$/;
const KEY = /^(0x)?[0-9a-fA-F]{64}$/;

/** Accepts only http(s) loopback origins; anything else throws so the script cannot reach Nile or mainnet. */
export function assertLoopbackHost(input) {
  let url;
  try {
    url = new URL(String(input));
  } catch {
    throw Error('TRE host must be a URL such as http://127.0.0.1:9090');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!['127.0.0.1', 'localhost', '::1'].includes(host) || !['http:', 'https:'].includes(url.protocol)) {
    throw Error('TRE host must be loopback (127.0.0.1 / localhost / ::1); refusing ' + url.hostname);
  }
  if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    throw Error('TRE host must be a bare origin without path, query or credentials');
  }
  return url.origin;
}

export function chainIdFromGenesisBlockId(blockId) {
  if (typeof blockId !== 'string' || !HEX32.test(blockId)) return null;
  return parseInt(blockId.slice(-8), 16);
}

/** Returns the names of required parameters that are missing or zero in a wallet/getchainparameters response. */
export function missingChainParameters(response) {
  const list = Array.isArray(response?.chainParameter) ? response.chainParameter : [];
  const values = new Map(list.map((p) => [p?.key, Number(p?.value ?? 0)]));
  return REQUIRED_CHAIN_PARAMETERS.filter((k) => !(values.get(k) > 0));
}

/**
 * Normalizes the TRE /admin/accounts-json payload to [{ address, privateKey }] (Base58, 64-hex).
 * Accepts { privateKeys: [...] }, { accounts: [{ privateKey | private_key }] } or a bare array; null otherwise.
 * `addressOf` derives the address from a key (TronWeb.address.fromPrivateKey) so a mismatched listing is rejected.
 */
export function parseTreAccounts(json, addressOf) {
  let keys = null;
  if (Array.isArray(json?.privateKeys)) keys = json.privateKeys;
  else if (Array.isArray(json?.accounts)) keys = json.accounts.map((a) => a?.privateKey ?? a?.private_key);
  else if (Array.isArray(json)) keys = json.map((a) => (typeof a === 'string' ? a : a?.privateKey ?? a?.private_key));
  if (!keys || keys.length === 0 || !keys.every((k) => typeof k === 'string' && KEY.test(k))) return null;
  const accounts = keys.map((k) => {
    const privateKey = k.replace(/^0x/, '').toLowerCase();
    return { address: addressOf(privateKey), privateKey };
  });
  if (!accounts.every((a) => normalizeTronAddress(a.address))) return null;
  if (new Set(accounts.map((a) => a.address)).size !== accounts.length) return null;
  return accounts;
}

/** 32-byte operations bitmap (hex, no 0x) allowing exactly the given contract types. */
export function operationsBitmap(types) {
  const bytes = new Uint8Array(32);
  for (const t of types) {
    if (!Number.isInteger(t) || t < 0 || t > 255) throw Error('Invalid contract type ' + t);
    bytes[t >> 3] |= 1 << (t & 7);
  }
  return Buffer.from(bytes).toString('hex');
}

/**
 * Body for wallet/accountpermissionupdate (visible:false): owner and active both threshold-of-N over `signers`,
 * active limited to TriggerSmartContract. The account's original key is not among the new keys.
 */
export function permissionUpdateBody({ account, signers, threshold }) {
  const owner = normalizeTronAddress(account);
  if (!owner) throw Error('Invalid governance account');
  const keys = signers.map((s) => normalizeTronAddress(s));
  if (keys.some((k) => !k)) throw Error('Invalid signer address');
  if (new Set(keys.map((k) => k.hex41)).size !== keys.length) throw Error('Duplicate signer');
  if (keys.some((k) => k.hex41 === owner.hex41)) throw Error('Governance account must not sign for itself');
  if (!Number.isInteger(threshold) || threshold < 2 || threshold > keys.length) throw Error('Threshold must be 2..N');
  const weighted = keys.map((k) => ({ address: k.hex41, weight: 1 }));
  return {
    owner_address: owner.hex41,
    owner: { type: 0, permission_name: 'owner', threshold, keys: weighted },
    actives: [
      {
        type: 2,
        permission_name: 'active',
        threshold,
        operations: operationsBitmap([CONTRACT_TYPES.TriggerSmartContract]),
        keys: weighted,
      },
    ],
    visible: false,
  };
}

/** Checks a getaccount response against the intended permission layout. Returns a list of problems. */
export function checkAccountPermissions(account, { signers, threshold }) {
  const want = signers.map((s) => normalizeTronAddress(s).hex41).sort();
  const problems = [];
  const keysOf = (p) => (p?.keys ?? []).map((k) => String(k.address).toLowerCase()).sort();
  const owner = account?.owner_permission;
  if (!owner || owner.threshold !== threshold || JSON.stringify(keysOf(owner)) !== JSON.stringify(want)) problems.push('owner permission');
  if ((owner?.keys ?? []).some((k) => k.weight !== 1)) problems.push('owner weights');
  const actives = account?.active_permission ?? [];
  if (actives.length !== 1) problems.push('expected exactly one active permission');
  const active = actives[0];
  if (!active || active.id !== 2 || active.threshold !== threshold || JSON.stringify(keysOf(active)) !== JSON.stringify(want)) problems.push('active permission');
  if (active && active.operations !== operationsBitmap([CONTRACT_TYPES.TriggerSmartContract])) problems.push('active operations');
  return problems;
}

/** Checks a node-built TriggerSmartContract before anyone signs it. Returns a list of problems. */
export function checkTriggerTx(tx, { ownerHex41, contractHex41, data, permissionId }) {
  const problems = [];
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1) return ['expected exactly one contract'];
  if (c[0].type !== 'TriggerSmartContract') problems.push('contract type ' + c[0].type);
  const v = c[0].parameter?.value ?? {};
  if (String(v.owner_address).toLowerCase() !== ownerHex41) problems.push('owner_address');
  if (String(v.contract_address).toLowerCase() !== contractHex41) problems.push('contract_address');
  if (String(v.data).toLowerCase() !== data.replace(/^0x/, '').toLowerCase()) problems.push('data');
  if ((v.call_value ?? 0) !== 0) problems.push('call_value');
  if ((c[0].Permission_id ?? 0) !== permissionId) problems.push('Permission_id ' + (c[0].Permission_id ?? 0));
  return problems;
}

const coder = ethers.AbiCoder.defaultAbiCoder();

/** TimelockController.hashOperationBatch, computed locally from 20-byte addresses. */
export function hashOperationBatch({ targets, values, payloads, predecessor, salt }) {
  return ethers.keccak256(
    coder.encode(['address[]', 'uint256[]', 'bytes[]', 'bytes32', 'bytes32'], [targets, values, payloads, predecessor, salt]),
  );
}

/** Decodes a TVM revert payload into a short reason for logs. */
export function revertReason(hex, iface) {
  const data = hex ? '0x' + String(hex).replace(/^0x/, '') : '0x';
  if (data.startsWith('0x08c379a0')) {
    try {
      return coder.decode(['string'], '0x' + data.slice(10))[0];
    } catch {
      return data;
    }
  }
  if (iface && data.length >= 10) {
    try {
      const e = iface.parseError(data);
      if (e) return e.name + '(' + e.args.map(String).join(',') + ')';
    } catch {
      /* unknown selector */
    }
  }
  return data === '0x' ? 'no data' : data;
}

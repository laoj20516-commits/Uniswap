// Node-shaped ledger for the 2-of-3 lab tests.
// It checks protobuf txID, secp256k1 recovery, permission weight, expiration, and replay, then moves balances.
// It is not Nile: it does not charge Nile fees and its receipts are not chain evidence.
import { createRequire } from 'node:module';
import { DEFAULT_ACTIVE_OPERATIONS } from '../../scripts/native-account-core.mjs';
import { contractTypesOfBitmap, txSigners } from '../../scripts/native-permission-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { utils } = require('tronweb');

/** protocol.Transaction.Contract.ContractType values this lab submits. */
const CONTRACT_TYPE_ID = Object.freeze({
  TransferContract: 1,
  AccountPermissionUpdateContract: 46,
});

function clone(value) {
  return structuredClone(value);
}

function done(code, message, extra = {}) {
  return {
    ok: false,
    code,
    message,
    response: {
      result: { code, message },
      approved_list: extra.approved ?? [],
      current_weight: extra.current ?? 0,
      ...(extra.permission ? { permission: extra.permission } : {}),
    },
  };
}

export function createNodeDouble({ now = () => Date.now() } = {}) {
  const accounts = new Map();
  const receipts = new Map();
  const applied = new Set();
  let parameters = {};
  let resource = {};
  let head = {
    number: 10,
    timestampMs: now(),
    blockID: '000000000000000a1122334455667788abcdef0123456789abcdef0123456789',
  };

  function seed(hex41, balanceSun) {
    const address = String(hex41).toLowerCase();
    accounts.set(address, {
      address,
      balance: balanceSun,
      owner_permission: {
        type: 0,
        id: 0,
        permission_name: 'owner',
        threshold: 1,
        keys: [{ address, weight: 1 }],
      },
      active_permission: [{
        type: 2,
        id: 2,
        permission_name: 'active',
        threshold: 1,
        operations: DEFAULT_ACTIVE_OPERATIONS,
        keys: [{ address, weight: 1 }],
      }],
    });
  }

  function nowBlock() {
    const num = head.number.toString(16).padStart(16, '0');
    return {
      blockID: num + head.blockID.slice(16),
      block_header: { raw_data: { number: head.number, timestamp: head.timestampMs } },
    };
  }

  function advanceHead() {
    head = { number: head.number + 1, timestampMs: now(), blockID: head.blockID };
  }

  function permissionById(account, id) {
    if (id === 0) return account.owner_permission ? { ...account.owner_permission, id: 0 } : null;
    if (id === 1) return account.witness_permission ? { ...account.witness_permission, id: 1 } : null;
    return (account.active_permission ?? []).find((item) => item.id === id) ?? null;
  }

  function weightOf(permission, signers) {
    return signers.reduce((sum, who) => sum + (permission.keys.find((key) => key.address === who)?.weight ?? 0), 0);
  }

  function judge(tx) {
    if (!utils.transaction.txCheck(tx)) return done('SIGERROR', 'txID is not sha256(raw_data)');
    if (!(Number(tx.raw_data?.expiration) > now())) return done('TRANSACTION_EXPIRATION_ERROR', 'transaction expired');
    const contracts = tx.raw_data?.contract;
    if (!Array.isArray(contracts) || contracts.length !== 1) return done('CONTRACT_VALIDATE_ERROR', 'transaction must contain one contract');
    const contract = contracts[0];
    const value = contract.parameter?.value ?? {};
    const owner = String(value.owner_address ?? '').toLowerCase();
    const account = accounts.get(owner);
    if (!account) return done('OTHER_ERROR', 'account does not exist');
    const permissionId = contract.Permission_id ?? 0;
    const permission = permissionById(account, permissionId);
    if (!permission) return done('PERMISSION_ERROR', 'permission does not exist');
    const typeId = CONTRACT_TYPE_ID[contract.type];
    if (typeId === undefined) return done('CONTRACT_VALIDATE_ERROR', 'unsupported contract');
    if (permissionId !== 0) {
      let allowed = [];
      try {
        allowed = contractTypesOfBitmap(permission.operations);
      } catch {
        return done('PERMISSION_ERROR', 'operations bitmap is invalid');
      }
      if (!allowed.includes(typeId)) return done('PERMISSION_ERROR', 'contract type is not allowed by this permission');
    }
    const view = { id: permissionId, threshold: permission.threshold };
    const recovered = txSigners(ethers, tx);
    if (recovered.length === 0 || recovered.some((who) => !who)) return done('SIGNATURE_FORMAT_ERROR', 'signature does not recover', { permission: view });
    const unique = [];
    for (const who of recovered) {
      if (unique.includes(who)) {
        return done('OTHER_ERROR', 'Duplicate signature', { permission: view, approved: unique, current: weightOf(permission, unique) });
      }
      unique.push(who);
    }
    const members = unique.filter((who) => permission.keys.some((key) => key.address === who));
    if (members.length !== unique.length) {
      return done('PERMISSION_ERROR', 'signature is not a key of this permission', { permission: view, approved: members, current: weightOf(permission, members) });
    }
    const current = weightOf(permission, members);
    if (current < permission.threshold) {
      return done('NOT_ENOUGH_PERMISSION', 'signature weight is below the threshold', { permission: view, approved: members, current });
    }
    if (contract.type === 'TransferContract') {
      const amount = Number(value.amount);
      if (!Number.isSafeInteger(amount) || amount < 1 || account.balance < amount) {
        return done('CONTRACT_VALIDATE_ERROR', 'balance is not sufficient', { permission: view, approved: members, current });
      }
    }
    return {
      ok: true,
      code: 'ENOUGH_PERMISSION',
      message: null,
      response: {
        result: {},
        permission: { ...view, keys: permission.keys.map((key) => ({ address: key.address, weight: key.weight })) },
        approved_list: members,
        current_weight: current,
      },
    };
  }

  function apply(tx) {
    const contract = tx.raw_data.contract[0];
    const value = contract.parameter.value;
    const account = accounts.get(String(value.owner_address).toLowerCase());
    if (contract.type === 'AccountPermissionUpdateContract') {
      account.owner_permission = { ...clone(value.owner), id: 0, type: value.owner.type ?? 0 };
      account.active_permission = value.actives.map((item, index) => ({ ...clone(item), id: 2 + index, type: item.type ?? 2 }));
      if (value.witness) account.witness_permission = { ...clone(value.witness), id: 1, type: 1 };
    } else if (contract.type === 'TransferContract') {
      const amount = Number(value.amount);
      account.balance -= amount;
      const to = String(value.to_address).toLowerCase();
      const dest = accounts.get(to) ?? { address: to, balance: 0 };
      dest.balance += amount;
      accounts.set(to, dest);
    }
    advanceHead();
    applied.add(tx.txID);
    receipts.set(tx.txID, {
      id: tx.txID,
      blockNumber: head.number,
      receipt: { result: 'SUCCESS' },
      result: 'SUCCESS',
      fee: 0,
    });
  }

  function signWeight(tx) {
    return clone(judge(tx).response);
  }

  function broadcastOnce(tx) {
    if (applied.has(tx.txID)) return { result: false, code: 'DUP_TRANSACTION_ERROR', message: 'Duplicate transaction' };
    const judged = judge(tx);
    if (!judged.ok) return { result: false, code: judged.code, message: judged.message };
    apply(tx);
    return { result: true, code: null, message: null };
  }

  function chainStatus(txID) {
    const info = receipts.get(txID);
    if (!info) return { status: 'NOT_FOUND', blockNumber: null, receiptResult: null, resMessage: null, revert: null, contractHex41: null, energy: 0, feeSun: 0 };
    return {
      status: 'SUCCESS',
      blockNumber: info.blockNumber,
      receiptResult: 'SUCCESS',
      resMessage: null,
      revert: null,
      contractHex41: null,
      energy: 0,
      feeSun: 0,
    };
  }

  function getAccount(hex41) {
    const found = accounts.get(String(hex41 ?? '').toLowerCase());
    return found ? clone(found) : {};
  }

  async function http(endpoint, body) {
    if (endpoint === 'wallet/getnowblock') return nowBlock();
    if (endpoint === 'wallet/getaccount') return getAccount(body?.address);
    if (endpoint === 'wallet/getsignweight') return signWeight(body);
    if (endpoint === 'wallet/broadcasttransaction') {
      const sent = broadcastOnce(body);
      if (sent.result === true) return { result: true };
      return { result: false, code: sent.code, message: sent.message };
    }
    if (endpoint === 'wallet/gettransactioninfobyid') return clone(receipts.get(body?.value) ?? {});
    if (endpoint === 'wallet/gettransactionbyid') return receipts.has(body?.value) ? { txID: body.value } : {};
    if (endpoint === 'wallet/getaccountresource') return clone(resource);
    throw Error(`node double has no ${endpoint}`);
  }

  function seedParameters(next) {
    parameters = { ...next };
  }

  function seedResource(next) {
    resource = { ...next };
  }

  function chainParameter(key) {
    return Object.prototype.hasOwnProperty.call(parameters, key) ? parameters[key] : null;
  }

  return {
    seed, seedParameters, seedResource, getAccount, http, signWeight, broadcastOnce, chainStatus, chainParameter,
    applied: () => applied.size,
  };
}

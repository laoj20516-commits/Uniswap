/**
 * R5.65 ↔ Windows V2.5 production bridge.
 * Does not invent WalletConnect/TronLink sessions or claim Nile E2E.
 * Wires Nile read + Owner threshold evidence onto existing validateOwnerTransaction.
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { GateError, assertAddress } from './gate.mjs';
import { createR565NileReader, verifyOwnerThreshold } from './live-boundaries.mjs';
import { fetchNileAccount } from '../r548/nile.mjs';
import { base58FromHex41 } from '../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import { recoverTxSigner } from '../../../sync-node-tron/scripts/native-account-core.mjs';

const NILE_DEFAULT = process.env.NILE_FULL_HOST || process.env.NILE_URL || 'https://nile.trongrid.io';

function loadEthersAndTronWeb() {
  const require = createRequire(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../sync-node-tron/package.json'),
  );
  return { ethers: require('ethers'), TronWeb: require('tronweb').TronWeb };
}

/** Production Nile reader: HTTPS getaccount via existing R548 helper (TronWeb.isAddress checksum). */
export function createProductionNileReader({ account, fullHost = NILE_DEFAULT, fetchImpl = globalThis.fetch } = {}) {
  if (typeof account !== 'string') throw new GateError('ACCOUNT_REQUIRED');
  const endpoint = String(fullHost).replace(/\/$/, '');
  if (!/^https:\/\//.test(endpoint)) throw new GateError('HTTPS_ENDPOINT_REQUIRED');
  return {
    network: 'nile',
    endpoint,
    ownerAddress: account,
    async read() {
      const acc = await fetchNileAccount(account, { fullHost: endpoint, fetchImpl });
      return {
        network: 'nile',
        endpoint,
        ownerAddress: account,
        account: {
          owner_permission: acc.owner_permission,
          active_permission: acc.active_permission,
          witness_permission: acc.witness_permission,
        },
        raw: acc.raw,
      };
    },
  };
}

/** Wrap a TronWeb instance into the R5.65 reader contract (explicit account). */
export function createTronWebNileReader({ tronWeb, account, endpoint = NILE_DEFAULT, isAddress } = {}) {
  const { TronWeb } = loadEthersAndTronWeb();
  return createR565NileReader({
    tronWeb,
    network: 'nile',
    endpoint: String(endpoint).replace(/\/$/, ''),
    account,
    isAddress: isAddress ?? ((a) => TronWeb.isAddress(a)),
  });
}

/**
 * Cryptographic verifySignature for verifyOwnerThreshold:
 * recovers hex41 from txID+sig, returns Base58 address matching Owner keys.
 */
export function createRecoverTxVerifySignature({ ethers, toBase58 = base58FromHex41 } = {}) {
  const lib = ethers ?? loadEthersAndTronWeb().ethers;
  return async function verifySignature({ transaction, signature }) {
    const hex41 = recoverTxSigner(lib, transaction.txID, signature);
    if (!hex41) throw new GateError('INVALID_SIGNATURE_FORMAT');
    return toBase58(hex41);
  };
}

/**
 * Normalize Owner permission keys to Base58 `address` for verifyOwnerThreshold.
 * Accepts V2.5 snapshot keys (`hex41`) or chain JSON (`address` hex/Base58).
 */
export function ownerPermissionForThreshold(ownerPermission, { toBase58 = base58FromHex41 } = {}) {
  if (!ownerPermission || !Array.isArray(ownerPermission.keys)) throw new GateError('INVALID_OWNER_PERMISSION');
  return {
    threshold: Number(ownerPermission.threshold),
    keys: ownerPermission.keys.map((k) => {
      const weight = Number(k.weight);
      let address = k.address;
      if (typeof address === 'string' && /^41[0-9a-fA-F]{40}$/.test(address)) address = toBase58(address);
      else if (typeof k.hex41 === 'string') address = toBase58(k.hex41);
      return { address, weight };
    }),
  };
}

/**
 * R548 / V2.5 verifySignedOwner adapter:
 * 1) production validateOwnerTransaction (unchanged gate)
 * 2) optional R5.65 weight evidence via recoverTxSigner
 *
 * Returns the verified signed tx (R548 commit contract).
 */
export function createR565VerifySignedOwner({ services, ethers, toBase58 = base58FromHex41 } = {}) {
  if (typeof services?.validateOwnerTransaction !== 'function') {
    throw new GateError('OWNER_VERIFIER_INCOMPLETE');
  }
  const verifySignature = createRecoverTxVerifySignature({ ethers, toBase58 });
  return async function verifySignedOwner({ context, signedTx }) {
    const verified = await services.validateOwnerTransaction(context, signedTx);
    const snapOwner = context?.prepared?.snapshot?.owner;
    if (snapOwner && Array.isArray(signedTx?.signature)) {
      await verifyOwnerThreshold({
        transaction: signedTx,
        ownerPermission: ownerPermissionForThreshold(snapOwner, { toBase58 }),
        signatures: signedTx.signature,
        verifySignature,
      });
    }
    return verified;
  };
}

/** Status surface for /api — never claims PRODUCTION_E2E_SUCCESS. */
export function r565BridgeStatus() {
  return {
    module: 'R5.65+R5.66',
    wired: true,
    boundaries: [
      'createR565NileReader',
      'preflightOwnerUpdate',
      'verifyOwnerThreshold',
      'inspectPermissionUpdate',
      'inspectTransfer',
      'assertSignerActivationProof',
      'readNilePermissionSnapshot',
    ],
    windowsV25Merged: true,
    reviewZipStale: true,
    reviewZipNote: 'SyncNode-R565 ZIP review P0 merge/Base58/amountBaseUnits already landed in monorepo',
    productionE2E: false,
    PRODUCTION_E2E_SUCCESS: false,
    note: 'Boundaries merged into V2.5; DeviceApproval / Active #3 broadcast / Signer S field E2E remain open',
  };
}

export { assertAddress, GateError };

/**
 * P0 SignPort: crypto via @tronlink/core TronWallet after SyncNode policy/template checks.
 * Outer gates (adapters / agent / vault / S) stay unchanged; only the signing primitive swaps.
 */
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const {loadTronlinkCore} = require('./load-core.cjs');
const {ethers} = require('ethers');

const HEX64 = /^[0-9a-fA-F]{64}$/;

export function normalizePrivateKeyHex(value) {
  const hex = String(value ?? '').trim().replace(/^0x/i, '');
  if (!HEX64.test(hex)) throw new Error('private key must be 64 hex characters');
  return hex.toLowerCase();
}

/** Default on. Set SYNCNODE_TRONLINK_CORE_SIGN=0 to force legacy ethers/tronweb at call sites that branch. */
export function isTronlinkCoreSignEnabled(env = process.env) {
  const v = env.SYNCNODE_TRONLINK_CORE_SIGN;
  if (v === '0' || v === 'false') return false;
  return true;
}

let cachedWallet = null;
function tronWallet() {
  if (!cachedWallet) {
    const {TronWallet} = loadTronlinkCore();
    cachedWallet = new TronWallet();
  }
  return cachedWallet;
}

/**
 * @returns {{
 *  engine: 'tronlink-core',
 *  getAddress(privateKeyHex: string): string,
 *  signTransaction(tx: object, privateKeyHex: string): Promise<object>,
 *  signMessageV2(message: string, privateKeyHex: string): Promise<string>,
 *  signDigest(txID: string, privateKeyHex: string): string,
 * }}
 */
export function createTronlinkCoreSignPort({wallet = null} = {}) {
  const w = wallet || tronWallet();
  return {
    engine: 'tronlink-core',
    getAddress(privateKeyHex) {
      return w.getAddressBy({privateKey: normalizePrivateKeyHex(privateKeyHex)});
    },
    async signTransaction(tx, privateKeyHex) {
      if (!tx || typeof tx !== 'object') throw new Error('transaction required');
      const privateKey = normalizePrivateKeyHex(privateKeyHex);
      const signed = await w.signTransaction({privateKey, data: structuredClone(tx)});
      // Return a plain clone with lower-cased hex signatures (tronweb may emit mixed case).
      return {
        ...signed,
        signature: Array.isArray(signed?.signature)
          ? signed.signature.map((s) => String(s).toLowerCase())
          : signed?.signature,
      };
    },
    async signMessageV2(message, privateKeyHex) {
      if (typeof message !== 'string' || !message) throw new Error('message required');
      const privateKey = normalizePrivateKeyHex(privateKeyHex);
      const sig = await w.signMessageV2({
        privateKey,
        data: message,
        options: {isSignMessageV2: true},
      });
      return typeof sig === 'string' ? sig.toLowerCase() : sig;
    },
    /**
     * Independent signer S / adapters historically sign only txID.
     * TronWallet has no digest API; secp256k1 over txID matches tronweb.trx.sign for unsigned txs.
     */
    signDigest(txID, privateKeyHex) {
      if (typeof txID !== 'string' || !/^[0-9a-f]{64}$/i.test(txID)) {
        throw new Error('Invalid transaction digest');
      }
      const privateKey = normalizePrivateKeyHex(privateKeyHex);
      return new ethers.SigningKey('0x' + privateKey).sign('0x' + txID).serialized.slice(2).toLowerCase();
    },
  };
}

/** Shared default port (lazy). */
let defaultPort = null;
export function getDefaultSignPort() {
  if (!defaultPort) defaultPort = createTronlinkCoreSignPort();
  return defaultPort;
}

export function resetSignPortForTests() {
  cachedWallet = null;
  defaultPort = null;
}

export const TRONLINK_CORE_PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../upstream/tronlink/tronlink-extension-core',
);

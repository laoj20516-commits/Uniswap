/**
 * Server-side WalletConnect SignClient for TRON Nile.
 * Browser WSS to relay.walletconnect.org is often blocked on TUN/proxy hosts;
 * Node can reach the relay, so pairing + sign requests stay on the server.
 *
 * IMPORTANT: SignClient/Core must be a process singleton. Re-initing loses
 * proposal keys ("No matching key. proposal") when the phone approves.
 */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import { SignClient } from '@walletconnect/sign-client';
import {
  assertNileWalletConnectSession,
  NILE_CAIP2,
  NILE_NETWORK,
  normalizeNileChainId,
  resolveWalletConnectPublicConfig,
} from './walletconnect-session.mjs';

const PAIR_TTL_MS = 5 * 60 * 1000;
const DEFAULT_CONNECT_TIMEOUT_MS = PAIR_TTL_MS;

function tronNamespaces(session) {
  return [session?.namespaces?.tron, session?.namespaces?.[NILE_CAIP2]];
}

export function extractTronAddressFromSession(session) {
  for (const namespace of tronNamespaces(session)) {
    if (!Array.isArray(namespace?.accounts)) continue;
    for (const account of namespace.accounts) {
      if (typeof account !== 'string') continue;
      const parts = account.split(':');
      if (parts.length !== 3 || parts[0] !== 'tron' || !normalizeNileChainId(`tron:${parts[1]}`)) continue;
      try {
        return assertNileWalletConnectSession({ address: parts[2], chainId: NILE_CAIP2 }).address;
      } catch {
        // The namespace can include multiple accounts.
      }
    }
  }
  return null;
}

export function normalizeTronWcSignature(result) {
  if (typeof result === 'string' && result.trim()) return result.trim();
  if (result && typeof result === 'object') {
    if (typeof result.signature === 'string' && result.signature.trim()) return result.signature.trim();
    if (typeof result.result === 'string' && result.result.trim()) return result.result.trim();
  }
  return null;
}

function tronOptionalNamespaces() {
  return {
    tron: {
      methods: ['tron_signMessage', 'tron_signTransaction'],
      chains: [NILE_CAIP2],
      events: ['accountsChanged', 'chainChanged'],
    },
  };
}

/**
 * @param {{
 *   origin?: string,
 *   env?: NodeJS.ProcessEnv,
 *   now?: () => number,
 *   connect?: () => Promise<{ uri: string, approval: () => Promise<any> }>,
 *   connectTimeoutMs?: number,
 * }} [opts]
 * `connect` / short `connectTimeoutMs` are for unit tests only — production uses SignClient.
 */
export function createWalletConnectPairService({
  origin = null,
  env = process.env,
  now = Date.now,
  connect = null,
  connectTimeoutMs = DEFAULT_CONNECT_TIMEOUT_MS,
} = {}) {
  /** @type {Map<string, any>} */
  const pairs = new Map();
  /** @type {Promise<import('@walletconnect/sign-client').SignClient>|null} */
  let clientPromise = null;
  /** @type {string|null} */
  let activePairingId = null;
  let pendingCreation = null;

  function sweep() {
    const t = now();
    for (const [id, pair] of pairs) {
      if (pair.expiresAt <= t || pair.status === 'closed') {
        pair.status = 'closed';
        void disposePair(pair);
        pairs.delete(id);
        if (activePairingId === id) activePairingId = null;
      }
    }
  }

  async function disposePair(pair) {
    try {
      if (pair?.session?.topic && pair?.client) {
        await pair.client.disconnect({
          topic: pair.session.topic,
          reason: { code: 6000, message: 'SyncNode pair closed' },
        });
      }
    } catch { /* ignore */ }
  }

  async function getSharedClient() {
    if (clientPromise) return clientPromise;
    const config = resolveWalletConnectPublicConfig({ origin, env });
    if (!config.enabled || !config.projectId) {
      throw Error('WalletConnect projectId 无效');
    }
    const storageDir = path.join(
      env.LOCALAPPDATA || env.HOME || os.tmpdir(),
      'SyncNode',
      'v25',
      'walletconnect-signclient',
    );
    clientPromise = SignClient.init({
      projectId: config.projectId,
      relayUrl: config.relayUrl,
      metadata: {
        name: config.metadata.name,
        description: config.metadata.description,
        url: config.metadata.url,
        icons: config.metadata.icons,
      },
      // One on-disk store for the process singleton (avoids multi-init key loss).
      storageOptions: { database: storageDir },
    }).catch((error) => {
      clientPromise = null;
      throw error;
    });
    return clientPromise;
  }

  function describePairing(pair) {
    return { pairId: pair.id, uri: pair.uri, expiresAt: pair.expiresAt,
      relayUrl: pair.relayUrl, mode: 'server-sign-client' };
  }

  async function createPair() {
    const active = getActivePair();
    if (active) return describePairing(active);
    pendingCreation ??= startPair().finally(() => { pendingCreation = null; });
    return pendingCreation;
  }

  async function startPair() {
    const config = resolveWalletConnectPublicConfig({ origin, env });
    if (!config.enabled || !config.projectId) {
      throw Error('WalletConnect projectId 无效');
    }

    const client = connect ? null : await getSharedClient();
    const connected = connect
      ? await connect()
      : await client.connect({
          // SignClient 2.23+: requiredNamespaces deprecated → optionalNamespaces.
          optionalNamespaces: tronOptionalNamespaces(),
        });
    const uri = connected?.uri;
    const approval = typeof connected?.approval === 'function'
      ? connected.approval()
      : connected?.approval;
    if (typeof uri !== 'string' || !uri.startsWith('wc:')) {
      throw Error('SignClient 未返回 WalletConnect URI');
    }
    if (!approval || typeof approval.then !== 'function') {
      throw Error('SignClient 未返回 approval Promise');
    }

    const id = randomUUID();
    const createdAt = now();
    const pair = {
      id,
      client: client ?? connected.client,
      uri,
      relayUrl: config.relayUrl,
      status: 'pairing',
      address: null,
      chainId: null,
      session: null,
      error: null,
      createdAt,
      expiresAt: createdAt + connectTimeoutMs,
    };
    activePairingId = id;

    let timeout;
    pair.approvalPromise = Promise.race([
      approval.then(async (session) => {
        if (pair.status !== 'pairing' || now() > pair.expiresAt) {
          await disposePair({ session, client: pair.client });
          throw Error(pair.error || '配对已过期或关闭');
        }
        if (session?.expiry && session.expiry * 1000 <= now()) throw Error('WalletConnect 会话已过期');
        const address = extractTronAddressFromSession(session);
        const verified = assertNileWalletConnectSession({
          address,
          chainId: NILE_CAIP2,
          network: NILE_NETWORK,
        });
        pair.session = session;
        pair.address = verified.address;
        pair.chainId = verified.chainId;
        pair.status = 'connected';
        pair.expiresAt = Math.min(now() + PAIR_TTL_MS, session.expiry ? session.expiry * 1000 : Infinity);
        return pair;
      }),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(Error('等待手机批准 WalletConnect 会话超时')), connectTimeoutMs);
        timeout.unref();
      }),
    ]).catch((error) => {
      if (pair.status === 'pairing') {
        pair.status = 'failed';
        pair.error = String(error?.message || error);
      }
      if (activePairingId === id) activePairingId = null;
      throw error;
    }).finally(() => clearTimeout(timeout));

    // Keep the promise supervised so unhandled rejection does not crash the process.
    pair.approvalPromise.catch(() => {});

    pairs.set(id, pair);
    return describePairing(pair);
  }

  function getPair(pairId) {
    sweep();
    const pair = pairs.get(pairId);
    if (!pair) return null;
    return pair;
  }

  /** Active in-flight pairing only (status === pairing). Used by phone PWA auto-fetch. */
  function getActivePair() {
    sweep();
    if (!activePairingId) return null;
    const pair = pairs.get(activePairingId);
    if (!pair || pair.status !== 'pairing') return null;
    return pair;
  }

  /** Desktop: prefer a live connected session, else current pairing QR. */
  function getSessionPair() {
    sweep();
    const connected = [...pairs.values()]
      .filter((pair) => currentSession(pair))
      .sort((a, b) => b.createdAt - a.createdAt);
    if (connected[0]) return connected[0];
    return getActivePair();
  }

  function currentSession(pair) {
    if (pair.status !== 'connected') return null;
    const saved = pair.session;
    if (!saved) return null;
    let session = saved;
    if (typeof pair.client?.session?.get === 'function') {
      try { session = pair.client.session.get(saved.topic); } catch { return null; }
    }
    if (session?.expiry && session.expiry * 1000 <= now()) return null;
    return extractTronAddressFromSession(session) === pair.address ? session : null;
  }

  function permissionsFor(session, address) {
    const approvedMethods = new Set();
    for (const namespace of tronNamespaces(session)) {
      if (!namespace) continue;
      const scopedAddress = extractTronAddressFromSession({ namespaces: { tron: namespace } });
      if (scopedAddress !== address || !Array.isArray(namespace.methods)) continue;
      for (const method of namespace.methods) approvedMethods.add(method);
    }
    return {
      readAddress: Boolean(session && address),
      requestMessageSignature: approvedMethods.has('tron_signMessage'),
      requestTransactionSignature: approvedMethods.has('tron_signTransaction'),
    };
  }

  function requireSigningSession(pair, permission) {
    const session = currentSession(pair);
    if (!session?.topic || !pair.client) throw Error('WalletConnect 会话已断开或过期');
    if (!permissionsFor(session, pair.address)[permission]) {
      throw Object.assign(Error('当前钱包会话未批准此签名请求'), { code: 'WALLETCONNECT_METHOD_NOT_APPROVED' });
    }
    return session;
  }

  function publicStatus(pair) {
    const session = currentSession(pair);
    return {
      pairId: pair.id,
      status: pair.status === 'connected' && !session ? 'disconnected' : pair.status,
      address: session ? pair.address : null,
      permissions: permissionsFor(session, pair.address),
      chainId: pair.chainId,
      error: pair.error,
      expiresAt: pair.expiresAt,
      uri: pair.status === 'pairing' ? pair.uri : undefined,
      mode: 'server-sign-client',
    };
  }

  async function waitUntilConnected(pairId, { timeoutMs = DEFAULT_CONNECT_TIMEOUT_MS } = {}) {
    const pair = getPair(pairId);
    if (!pair) throw Error('WalletConnect 配对不存在或已过期');
    if (pair.status === 'connected' && pair.address) return publicStatus(pair);
    if (pair.status === 'failed') throw Error(pair.error || 'WalletConnect 配对失败');

    const deadline = now() + timeoutMs;
    while (now() < deadline) {
      if (pair.status === 'connected' && pair.address) return publicStatus(pair);
      if (pair.status === 'failed') throw Error(pair.error || 'WalletConnect 配对失败');
      await new Promise((r) => setTimeout(r, 500));
    }
    throw Error('等待手机扫码超时');
  }

  async function signMessage(pairId, message) {
    const pair = getPair(pairId);
    if (!pair) throw Error('WalletConnect 配对不存在或已过期');
    const session = requireSigningSession(pair, 'requestMessageSignature');
    if (typeof message !== 'string' || !message.trim()) {
      throw Error('签名消息为空');
    }
    // Match @tronweb3/walletconnect-tron adapter request shape.
    const result = await pair.client.request({
      topic: session.topic,
      chainId: NILE_CAIP2,
      request: {
        method: 'tron_signMessage',
        params: {
          address: pair.address,
          message,
        },
      },
    });
    const signature = normalizeTronWcSignature(result);
    if (!signature) throw Error('WalletConnect 签名结果无效');
    return signature;
  }

  async function signTransaction(pairId, transaction) {
    const pair = getPair(pairId);
    if (!pair) throw Error('WalletConnect 配对不存在或已过期');
    const session = requireSigningSession(pair, 'requestTransactionSignature');
    if (!transaction || typeof transaction !== 'object') {
      throw Error('交易对象无效');
    }
    const result = await pair.client.request({
      topic: session.topic,
      chainId: NILE_CAIP2,
      request: {
        method: 'tron_signTransaction',
        params: {
          address: pair.address,
          transaction: session.sessionProperties?.tron_method_version === 'v1'
            ? transaction : { transaction },
        },
      },
    });
    return result;
  }

  async function closePair(pairId) {
    const pair = getPair(pairId);
    if (!pair) return { closed: true };
    pair.status = 'closed';
    if (activePairingId === pairId) activePairingId = null;
    await disposePair(pair);
    pairs.delete(pairId);
    return { closed: true };
  }

  return {
    createPair,
    getPair,
    getActivePair,
    getSessionPair,
    publicStatus,
    waitUntilConnected,
    signMessage,
    signTransaction,
    closePair,
    sweep,
  };
}

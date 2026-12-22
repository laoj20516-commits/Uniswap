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
import { inspectSession, normalizeTronSessionChain, readTronScopes } from './permission-inspector.mjs';
import { SignClient } from '@walletconnect/sign-client';
import {
  NILE_CAIP2,
  resolveWalletConnectPublicConfig,
} from './walletconnect-session.mjs';

const PAIR_TTL_MS = 5 * 60 * 1000;
const DEFAULT_CONNECT_TIMEOUT_MS = PAIR_TTL_MS;

export function extractTronAddressFromSession(session, caip2 = NILE_CAIP2) {
  const chain = normalizeTronSessionChain(caip2);
  return readTronScopes(session?.namespaces)?.find(scope => scope.chain === chain)?.address ?? null;
}


export function normalizeTronWcSignature(result) {
  if (typeof result === 'string' && result.trim()) return result.trim();
  if (result && typeof result === 'object') {
    if (typeof result.signature === 'string' && result.signature.trim()) return result.signature.trim();
    if (typeof result.result === 'string' && result.result.trim()) return result.result.trim();
  }
  return null;
}

function tronOptionalNamespaces(caip2, publicOnly) {
  return {
    tron: {
      methods: publicOnly ? [] : ['tron_signMessage', 'tron_signTransaction'],
      chains: [caip2],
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
  caip2 = NILE_CAIP2,
  privatePairs = false,
  publicOnly = false,
} = {}) {
  /** @type {Map<string, any>} */
  const pairs = new Map();
  /** @type {Promise<import('@walletconnect/sign-client').SignClient>|null} */
  let clientPromise = null;
  /** @type {string|null} */
  let activePairingId = null;
  let pendingCreation = null;
  const trackedClients = new WeakSet();

  function watchClient(client) {
    if (!client || typeof client.on !== 'function' || trackedClients.has(client)) return;
    trackedClients.add(client);
    for (const name of ['session_update', 'session_extend', 'session_delete', 'session_expire', 'session_event', 'session_ping']) {
      client.on(name, ({topic, params} = {}) => {
        if (typeof topic !== 'string') return;
        for (const pair of pairs.values()) {
          if (pair.client !== client || pair.session?.topic !== topic || pair.status !== 'connected') continue;
          pair.lastEvent = name;
          if (name === 'session_delete' || name === 'session_expire') {
            pair.status = 'disconnected';
            pair.session = null;
          } else if (name === 'session_event') {
            const event = params?.event;
            if (event?.name === 'accountsChanged' && (!Array.isArray(event.data)
              || !event.data.some(account => account === pair.address || account === caip2 + ':' + pair.address))) {
              pair.selectionChanged = true;
            }
            if (event?.name === 'chainChanged' && ['number', 'string'].includes(typeof event.data)) {
              const raw = String(event.data);
              if (normalizeTronSessionChain(raw.includes(':') ? raw : 'tron:' + raw) !== caip2) {
                pair.selectionChanged = true;
              }
            }
          }
        }
      });
    }
  }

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
      privatePairs ? 'walletconnect-rc2-' + caip2.split(':')[1] : 'walletconnect-signclient',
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
    if (privatePairs) return startPair();
    const active = getActivePair();
    if (active) return describePairing(active);
    pendingCreation ??= startPair().finally(() => { pendingCreation = null; });
    return pendingCreation;
  }

  let pendingCount = 0;
  async function startPair() {
    sweep();
    if (pairs.size + pendingCount >= 128) throw Error('WalletConnect 配对数量已达上限');
    pendingCount++;
    try { return await proposePair(); } finally { pendingCount--; }
  }

  async function proposePair() {
    const config = resolveWalletConnectPublicConfig({ origin, env });
    if (!config.enabled || !config.projectId) {
      throw Error('WalletConnect projectId 无效');
    }

    const client = connect ? null : await getSharedClient();
    const connected = connect
      ? await connect({optionalNamespaces: tronOptionalNamespaces(caip2, publicOnly)})
      : await client.connect({
          // SignClient 2.23+: requiredNamespaces deprecated → optionalNamespaces.
          optionalNamespaces: tronOptionalNamespaces(caip2, publicOnly),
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
    watchClient(pair.client);
    activePairingId = id;

    let timeout;
    pair.approvalPromise = Promise.race([
      approval.then(async (session) => {
        if (pair.status !== 'pairing' || now() > pair.expiresAt) {
          await disposePair({ session, client: pair.client });
          throw Error(pair.error || '配对已过期或关闭');
        }
        const approved = inspectSession(session, {chain:caip2, now:now()});
        if (!approved.valid) {
          await disposePair({session, client:pair.client});
          throw Error(approved.reason === 'SESSION_INVALID_OR_EXPIRED' ? 'WalletConnect 会话已过期或有效期无效' :
            '钱包未批准所选 TRON 网络上的有效账户');
        }
        pair.session = session;
        pair.address = approved.scope.address;
        pair.chainId = caip2.split(':')[1];
        pair.status = 'connected';
        pair.lastEvent = 'approved';
        pair.expiresAt = now() + (privatePairs ? 8 * 60 * 60 * 1000 : 30 * 60 * 1000);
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
        const code = Number(error?.code);
        pair.failureReason = [5100, 5101, 5102, 5103, 5104].includes(code) ? 'UNSUPPORTED_SCOPE'
          : [4001, 5000, 5001, 5002, 5003].includes(code) ? 'REJECTED'
          : /超时|timed out|expired/i.test(pair.error) ? 'TIMEOUT' : 'APPROVAL_FAILED';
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
    if (pair.status !== 'connected' || pair.selectionChanged || pair.expiresAt <= now()) return null;
    const saved = pair.session;
    if (!saved) return null;
    let session = saved;
    if (typeof pair.client?.session?.get === 'function') {
      try { session = pair.client.session.get(saved.topic); } catch { return null; }
      if (!session || session.topic !== saved.topic) return null;
    }
    return inspectSession(session, {chain:caip2, address:pair.address, now:now()}).valid ? session : null;
  }

  function permissionsFor(scope) {
    return {
      readAddress: Boolean(scope),
      requestMessageSignature: !publicOnly && scope?.methods.includes('tron_signMessage') === true,
      requestTransactionSignature: !publicOnly && scope?.methods.includes('tron_signTransaction') === true,
    };
  }

  function requireSigningSession(pair, permission) {
    const session = currentSession(pair);
    if (!session?.topic || !pair.client) throw Error('WalletConnect 会话已断开或过期');
    const inspected = inspectSession(session, {chain:caip2, address:pair.address, now:now()});
    if (!permissionsFor(inspected.scope)[permission]) {
      throw Object.assign(Error('当前钱包会话未批准此签名请求'), {code:'WALLETCONNECT_METHOD_NOT_APPROVED'});
    }
    return session;
  }

  function publicStatus(pair) {
    const session = currentSession(pair);
    const inspected = session && inspectSession(session, {chain:caip2, address:pair.address, now:now()});
    const scope = inspected?.scope;
    const expiresAt = scope ? Math.min(pair.expiresAt, inspected.expiry * 1000) : pair.expiresAt;
    return {
      pairId: pair.id,
      status: pair.status === 'connected' && !scope ? 'disconnected' : pair.status,
      address: scope?.address ?? null,
      permissions: permissionsFor(scope),
      sessionApproval: scope ? {
        chain:scope.chain, address:scope.address, methods:scope.methods, events:scope.events,
        expiresAt, lastEvent:pair.lastEvent, independentSigningVerified:false, sandboxAccess:false,
      } : null,
      chainId: pair.chainId,
      error: pair.error,
      failureReason: pair.failureReason,
      expiresAt,
      uri: pair.status === 'pairing' ? pair.uri : undefined,
      mode: 'server-sign-client',
    };
  }


  async function waitUntilConnected(pairId, { timeoutMs = DEFAULT_CONNECT_TIMEOUT_MS } = {}) {
    const pair = getPair(pairId);
    if (!pair) throw Error('WalletConnect 配对不存在或已过期');
    if (currentSession(pair)) return publicStatus(pair);
    if (pair.status === 'failed') throw Error(pair.error || 'WalletConnect 配对失败');

    const deadline = now() + timeoutMs;
    while (now() < deadline) {
      if (currentSession(pair)) return publicStatus(pair);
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
      chainId: caip2,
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
      chainId: caip2,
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

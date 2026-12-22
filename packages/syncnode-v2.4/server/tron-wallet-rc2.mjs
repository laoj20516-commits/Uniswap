import { appendFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import { createWalletConnectPairService } from '../automation/r566/walletconnect-server-pair.mjs';
import { isBase58CheckAddress } from '../automation/r565/gate.mjs';
import { resolveWalletConnectPublicConfig } from '../automation/r566/walletconnect-session.mjs';
import { hexAddress, onlyKeys } from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import { createWalletChain, networks, parseTransferAmount } from './tron-wallet-chain.mjs';
import { createRc2Telemetry, validPairingEnvelope } from './rc2-security-telemetry.mjs';

import { createWalletGuide } from './rc2-walletguide.mjs';
import { createIntegration } from '../automation/universal-wallet-launcher/integration.mjs';

const root = '/api/rc2/tron';
const pairHeader = 'x-syncnode-wallet-pair';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

class WalletRequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function mountTronWalletRc2(app, {
  origin, services, createChallenge, openSession, writeSessionLedger, deviceRegistry,
  auditFile, revokeWorkflowSessions, systemAuth = null, env = process.env, now = Date.now,
  emitWalletState = createRc2Telemetry(env),
  makePairs = options => createWalletConnectPairService(options),
  makeChain = (network, options) => createWalletChain(network, options),
}) {
  const pairs = new Map(Object.entries(networks).map(([network, { caip2 }]) =>
    [network, makePairs({ caip2, origin, env, now, privatePairs: true, publicOnly: network === 'Mainnet' })]));
  const chains = new Map([...pairs.keys()].map(network =>
    [network, makeChain(network, { nileServices: services, env, now })]));
  const drafts = new Map();
  const lastObserved = new WeakMap();
  const walletGuide = createWalletGuide(env.SYNCNODE_WALLETGUIDE_PROJECT_ID, {now});
  const launcherDirectory = env.SYNCNODE_R9_DIRECTORY === '1'
    ? createIntegration({projectId: env.SYNCNODE_WALLETGUIDE_PROJECT_ID, now}).directory : null;
  async function readDirectory() {
    if (!launcherDirectory) return walletGuide();
    const {status, data} = await launcherDirectory();
    if (!data) return walletGuide();
    const tronLink = {id: 'tronlink', name: 'TronLink', source: 'curated_entry'};
    const discovered = data.filter(item => item.name.normalize('NFKC').toLowerCase().replace(/[^a-z]/g, '') !== 'tronlink');
    return {status, wallets: [tronLink, ...discovered.map((item, index) => ({id: 'r9-' + index, ...item}))]};
  }
  function emit(network, stage, session) {
    try { emitWalletState(networks[network].caip2, stage, session); } catch { /* telemetry is optional */ }
  }
  const attempts = new Set();
  const enabled = network => networks[network].allowBroadcast;

  async function audit(event, row, extra = {}) {
    if (!auditFile) return;
    const item = { at: new Date(now()).toISOString(), event, network: row.network, wallet: row.owner, txid: row.unsigned?.txID, ...extra };
    await appendFile(auditFile, JSON.stringify(item) + '\n', { encoding: 'utf8', mode: 0o600, flush: true });
  }

  function pairContext(req, requireConnected = true) {
    const network = req.query.network;
    const adapter = pairs.get(network);
    const id = req.get(pairHeader);
    const pair = adapter && uuid.test(id || '') && adapter.getPair(id);
    if (!pair) throw new WalletRequestError(404, '钱包会话不存在或已过期');
    const state = adapter.publicStatus(pair);
    if (state.status === 'disconnected') revokeWorkflowSessions?.(id);
    const scope = state.sessionApproval;
    const fingerprint = scope ? JSON.stringify([scope.methods, scope.events, scope.expiresAt]) : '';
    const previous = lastObserved.get(pair);
    if ((!previous || previous.status !== state.status || previous.fingerprint !== fingerprint)
        && ['connected', 'disconnected', 'failed'].includes(state.status)) {
      writeSessionLedger?.observeNetwork?.(networks[network].caip2, id, scope, now());
      lastObserved.set(pair, {status:state.status, fingerprint});
      const session = state.status === 'connected' && state.chainId && Number.isFinite(state.expiresAt)
        ? (networks[network].caip2 === 'tron:' + state.chainId && state.expiresAt > now() ? 'valid' : 'invalid')
        : state.status === 'failed' || previous?.status === 'connected' ? 'invalid' : undefined;
      const stage = state.status === 'connected' && previous?.status === 'connected'
        ? 'permissions_updated' : state.status === 'failed' ? 'rejected' : state.status;
      emit(network, stage, session);
    }
    if (requireConnected && state.status !== 'connected') throw new WalletRequestError(409, '钱包会话未连接');
    return { network, adapter, id, state, chain: chains.get(network), owner: state.address };
  }

  function route(method, suffix, handle) {
    app[method](root + suffix, async (req, res, next) => {
      try {
        // Same-origin browser writes are enforced by the V2.5 controller.
        // Credential-bearing reads must also originate from the first-party UI.
        if (req.get('sec-fetch-site') && req.get('sec-fetch-site') !== 'same-origin') {
          throw new WalletRequestError(403, '请求来源无效');
        }
        await handle(req, res);
      } catch (error) {
        if (res.headersSent) return next(error);
        res.status(error instanceof WalletRequestError ? error.status : error.status === 429 ? 429 : 400)
          .json({ error: String(error?.message || '钱包操作失败').slice(0, 300) });
      }
    });
  }

  route('get', '/wallet-directory', async (_req, res) => res.json(await readDirectory()));

  route('get', '/config', (_req, res) => {
    const wc = resolveWalletConnectPublicConfig({ origin, env });
    res.json({
      enabled: wc.enabled,
      networks: [...pairs.keys()],
      networkPolicy: Object.fromEntries(Object.entries(networks).map(([name, network]) => [name, {
        chain: network.caip2, mode: network.mode, allowBroadcast: network.allowBroadcast,
      }])),
      broadcast: Object.fromEntries([...pairs.keys()].map(network => [network, enabled(network)])),
      relayDeviceRegistryConfigured: Boolean(deviceRegistry),
      relaySessionLedgerConfigured: Boolean(writeSessionLedger),
      systemAuthenticationRequired: Boolean(systemAuth),
    });
  });

  route('post', '/pair', async (req, res) => {
    onlyKeys(req.body, ['network']);
    const adapter = pairs.get(req.body.network);
    if (!adapter) throw new WalletRequestError(400, '请选择 Nile 或 Mainnet');
    const pair = await adapter.createPair();
    if (!validPairingEnvelope(pair.uri, now())) {
      emit(req.body.network, 'invalid_qr');
      await adapter.closePair(pair.pairId);
      throw Error('Relay 未返回 WalletConnect 2.0 URI');
    }
    res.status(201).json({
      pairId: pair.pairId, uri: pair.uri, expiresAt: pair.expiresAt,
      qr: await QRCode.toDataURL(pair.uri, { width: 300, margin: 4, errorCorrectionLevel: 'M' }),
    });
  });

  route('get', '/pair', (req, res) => {
    const { state } = pairContext(req, false);
    const { uri: _uri, ...publicState } = state;
    res.json(publicState);
  });

  route('get', '/pair/qr', async (req, res) => {
    const { state } = pairContext(req, false);
    if (state.status !== 'pairing' || !validPairingEnvelope(state.uri, now())) throw new WalletRequestError(409, '当前没有待扫码连接');
    res.json({ uri: state.uri, qr: await QRCode.toDataURL(state.uri, { width: 300, margin: 4, errorCorrectionLevel: 'M' }) });
  });

  route('delete', '/pair', async (req, res) => {
    const { adapter, id, network, state } = pairContext(req, false);
    await adapter.closePair(id);
    writeSessionLedger?.observeNetwork?.(networks[network].caip2, id, null, now());
    revokeWorkflowSessions?.(id);
    res.json({ closed: true });
  });

  route('get', '/health', async (req, res) => {
    const chain = chains.get(req.query.network);
    if (!chain) throw new WalletRequestError(400, '不支持的 TRON 网络');
    try { res.json({ ...await chain.health(), ...(chain.readMetrics ? { rpc: chain.readMetrics() } : {}) }); }
    catch (error) {
      if (error.status === 429) throw error;
      throw new WalletRequestError(503, 'RPC 不可用或网络身份核验失败');
    }
  });

  route('get', '/assets', async (req, res) => {
    const { chain, owner } = accountContext(req);
    res.json(await chain.assets(owner));
  });

  for (const [suffix, read] of [['/authority', 'authority'], ['/account-info', 'accountInfo']]) {
    route('get', suffix, async (req, res) => {
      const { chain, owner } = accountContext(req);
      try { res.json(await chain[read](owner)); }
      catch (error) {
        if (error.status === 429) throw error;
        if (error.status === 502) throw new WalletRequestError(502, error.message);
        throw new WalletRequestError(503, 'RPC 不可用或网络身份核验失败');
      }
    });
  }

  route('get', '/history', async (req, res) => {
    const { chain, owner } = accountContext(req);
    res.json(await chain.history(owner));
  });

  function accountContext(req) {
    const context = pairContext(req);
    if (systemAuth) {
      try { systemAuth.requireAccountRead(req, context.state, networks[context.network].caip2); }
      catch (error) {
        if (error.status === 401 || error.status === 403) throw new WalletRequestError(error.status, error.message);
        throw new WalletRequestError(503, '系统认证暂不可用');
      }
    }
    return context;
  }

  route('post', '/workflow-session', async (req, res) => {
    const { network, adapter, id, owner } = pairContext(req);
    if (network !== 'Nile') throw new WalletRequestError(409, 'V2.5 Owner 工作流仅支持 Nile');
    if (attempts.has(id)) throw new WalletRequestError(409, '已有签名请求正在进行');
    attempts.add(id);
    try {
      const challenge = createChallenge(owner);
      const signature = await adapter.signMessage(id, challenge.message);
      if (pairContext(req).owner !== owner) throw new WalletRequestError(409, '钱包账户已变化');
      await openSession(challenge.id, [signature], res, id, adapter);
    } finally {
      attempts.delete(id);
    }
  });

  route('post', '/transfer', async (req, res) => {
    const { network, id, owner, chain, state } = pairContext(req);
    if (networks[network].mode === 'READ_ONLY') throw new WalletRequestError(403, 'Mainnet 仅支持公开数据查询');
    onlyKeys(req.body, ['asset', 'amount', 'recipient']);
    const { asset, recipient } = req.body;
    if (!isBase58CheckAddress(recipient)) throw Error('收款地址无效');
    if (!state.permissions.requestTransactionSignature) throw new WalletRequestError(409, '钱包未授权交易签名方法');
    const amount = parseTransferAmount(req.body.amount, asset);
    for (const [key, row] of drafts) {
      if (!row.running && row.retainUntil <= now()) drafts.delete(key);
    }
    if (drafts.size >= 512 || attempts.has(id)) throw new WalletRequestError(429, '已有请求正在进行或待处理数量已达上限');
    if ([...drafts.values()].some(row => row.pairId === id && (row.running || row.phase === 'submitted' || row.phase === 'unknown'))) {
      throw new WalletRequestError(409, '已有未确认交易，请先核对回执');
    }
    attempts.add(id);
    try {
      const unsigned = await chain.prepare({ owner, recipient, asset, amount });
      for (const [key, row] of drafts) {
        if (row.pairId === id && row.phase === 'prepared') drafts.delete(key);
      }
      if (pairContext(req).owner !== owner) throw new WalletRequestError(409, '钱包账户已变化');
      const draft = { phase: 'prepared', network, owner, recipient, asset, amount, unsigned, pairId: id, retainUntil: unsigned.raw_data.expiration };
      await audit('prepared', draft, { asset, recipient, amount });
      const draftId = randomUUID();
      drafts.set(draftId, draft);
      emit(network, 'preview_ready');
      res.status(201).json({ draftId, txid: unsigned.txID, owner, recipient, asset, amount, expiresAt: unsigned.raw_data.expiration, feeLimitSun: unsigned.raw_data.fee_limit ?? null, broadcastEnabled: enabled(network) });
    } finally {
      attempts.delete(id);
    }
  });

  function transferContext(req) {
    const context = pairContext(req);
    const row = drafts.get(req.params.id);
    if (!row || row.pairId !== context.id || row.network !== context.network || hexAddress(row.owner) !== hexAddress(context.owner) || row.retainUntil <= now()) {
      throw new WalletRequestError(404, '交易已过期或不属于当前会话');
    }
    return { ...context, row };
  }

  route('get', '/transfer/:id', (req, res) => {
    const { row } = transferContext(req);
    res.json({ status: row.running ? 'running' : row.phase, txid: row.unsigned.txID });
  });

  route('post', '/transfer/:id/sign', async (req, res) => {
    const { adapter, id, row, chain, owner } = transferContext(req);
    onlyKeys(req.body, ['broadcast']);
    if (typeof req.body.broadcast !== 'boolean') throw Error('请选择签名校验或广播');
    if (req.body.broadcast) throw new WalletRequestError(403, '广播已关闭');
    if (row.phase !== 'prepared' || row.running || attempts.has(id)) throw new WalletRequestError(409, '该交易已处理或正在处理');
    attempts.add(id);
    row.running = true;
    try {
      await audit('signature_requested', row);
      const walletResult = await adapter.signTransaction(id, row.unsigned);
      await chain.validate(owner, row.unsigned, walletResult);
      if (pairContext(req).owner !== owner) throw new WalletRequestError(409, '钱包账户已变化');
      await audit('signature_verified', row);
      row.phase = 'verified';
      res.json({ status: row.phase, txid: row.unsigned.txID });
    } catch (error) {
      await audit('operation_error', row, { status: row.phase });
      throw error;
    } finally {
      row.running = false;
      attempts.delete(id);
    }
  });

  route('get', '/transfer/:id/receipt', async (req, res) => {
    const { row, chain } = transferContext(req);
    if (row.running || !['submitted', 'unknown', 'confirmed', 'failed'].includes(row.phase)) {
      throw new WalletRequestError(409, '尚无可查询的广播结果');
    }
    row.receiptCheck ??= (async () => {
      if (row.finalReceipt) return row.finalReceipt;
      const receipt = await chain.receipt(row);
      if (receipt.status !== 'pending') {
        await audit('receipt_verified', row, { status: receipt.status, blockNumber: receipt.blockNumber });
        row.phase = receipt.status;
        row.finalReceipt = receipt;
      }
      return { ...receipt, txid: row.unsigned.txID };
    })().finally(() => { row.receiptCheck = null; });
    res.json(await row.receiptCheck);
  });
}

/**
 * R5.48 in-TronLink task runner (browser).
 * TIP-6963 / window.tron / window.tronLink → connect wallet A → V2.5 Owner session →
 * DeviceApproval handoff (when R5.2) → optional Active #3 prepare/sign (no broadcast).
 * @see https://docs.tronlink.org/dapp/getting-started/
 * @see https://docs.tronlink.org/dapp/transfer/
 */

import { openV25OwnerSession, probeDeviceApprovalHandoff } from './v25-owner-session.js';

export const NILE_CHAIN_ID_HEX = '0xcd8690dc';

export function classifyProviderError(err) {
  const code = err?.code ?? err?.error?.code ?? err?.data?.code;
  const message = String(err?.message || err?.error?.message || err || 'unknown');
  if (['WALLET_NETWORK_READ_FAILED', 'NILE_NETWORK_READ_FAILED', 'WALLET_NODE_UNSUPPORTED',
    'NETWORK_NOT_NILE', 'WALLET_CONTEXT_CHANGED', 'BINDING_MISMATCH', 'REQUEST_TIMEOUT'].includes(err?.code)) {
    return { code: err.code, message, providerCode: code };
  }
  if (code === 'ERR_NETWORK' || /^(Network Error|Failed to fetch)$/i.test(message)) {
    return { code: 'NETWORK_REQUEST_FAILED', message: '网络请求失败，请查看失败步骤和节点信息后重试。', providerCode: code };
  }
  if (code === 4001 || /reject|denied|取消|拒绝/i.test(message)) {
    return { code: 'USER_REJECTED', message, providerCode: code };
  }
  if (code === -32000) {
    return { code: 'RATE_LIMITED', message, providerCode: code };
  }
  if (code === 4200) {
    return { code: 'METHOD_UNSUPPORTED', message, providerCode: code };
  }
  if (err?.code === 'WALLET_A_MISMATCH' || /WALLET_A_MISMATCH/.test(message)) {
    return { code: 'WALLET_A_MISMATCH', message, providerCode: code };
  }
  if (err?.code === 'TRONLINK_PROVIDER_NOT_FOUND' || /TRONLINK_PROVIDER_NOT_FOUND/.test(message)) {
    return { code: 'TRONLINK_PROVIDER_NOT_FOUND', message, providerCode: code };
  }
  if (err?.code === 'TRONLINK_NOT_READY' || /TRONLINK_NOT_READY|not ready/i.test(message)) {
    return { code: 'TRONLINK_NOT_READY', message, providerCode: code };
  }
  return { code: 'PROVIDER_ERROR', message, providerCode: code };
}

/**
 * Discover TronLink provider (official TIP-6963 first, then window.tron / tronLink).
 */
export function discoverTronLinkProvider({ timeoutMs = 1600, win = globalThis } = {}) {
  return new Promise((resolve) => {
    let announced = null;
    const onAnnounce = (event) => {
      const detail = event?.detail;
      const info = detail?.info;
      if (
        detail?.provider
        && (
          info?.rdns === 'org.tronlink.www'
          || info?.name === 'TronLink'
          || info?.name === 'TronLink Wallet'
        )
      ) {
        announced = detail.provider;
      }
    };
    try {
      win.addEventListener?.('TIP6963:announceProvider', onAnnounce);
      win.dispatchEvent?.(new Event('TIP6963:requestProvider'));
    } catch {
      /* ignore */
    }
    const finish = () => {
      try { win.removeEventListener?.('TIP6963:announceProvider', onAnnounce); } catch { /* ignore */ }
      if (announced) {
        resolve({ provider: announced, source: 'TIP6963', probes: probeFlags(win) });
        return;
      }
      if (win.tron?.isTronLink) {
        resolve({ provider: win.tron, source: 'window.tron', probes: probeFlags(win) });
        return;
      }
      if (win.tronLink && (typeof win.tronLink.request === 'function' || win.tronLink.tronWeb || win.tronLink.ready)) {
        resolve({ provider: win.tronLink, source: 'window.tronLink', probes: probeFlags(win) });
        return;
      }
      resolve({ provider: null, source: null, probes: probeFlags(win) });
    };
    if (timeoutMs <= 0) finish();
    else setTimeout(finish, timeoutMs);
  });
}

export function probeFlags(win = globalThis) {
  return {
    tip6963Listener: typeof win.addEventListener === 'function',
    windowTron: Boolean(win.tron),
    windowTronIsTronLink: Boolean(win.tron?.isTronLink),
    windowTronLink: Boolean(win.tronLink),
    windowTronWeb: Boolean(win.tronWeb),
  };
}

/** Single-flight lock: avoid parallel eth_requestAccounts (-32000 / duplicate prompts). */
let requestAccountsInflight = null;

export async function requestAccounts(provider) {
  if (!provider || typeof provider.request !== 'function') {
    const err = new Error('TRONLINK_PROVIDER_NOT_FOUND');
    err.code = 'TRONLINK_PROVIDER_NOT_FOUND';
    throw err;
  }
  if (requestAccountsInflight) return requestAccountsInflight;
  requestAccountsInflight = (async () => {
    try {
      return await provider.request({ method: 'eth_requestAccounts' });
    } catch (e) {
      // Mobile injectors sometimes still expose legacy method (4200).
      if (e?.code === 4200 || /4200|not support|unsupported/i.test(String(e?.message || e))) {
        return provider.request({ method: 'tron_requestAccounts' });
      }
      throw e;
    }
  })().finally(() => {
    requestAccountsInflight = null;
  });
  return requestAccountsInflight;
}

export function readConnectedAddress(provider, win = globalThis) {
  const tw = provider?.tronWeb && provider.tronWeb !== false
    ? provider.tronWeb
    : (win.tronWeb && win.tronWeb !== false ? win.tronWeb : null);
  const a = tw?.defaultAddress?.base58
    || provider?.defaultAddress?.base58
    || null;
  return a || null;
}

/**
 * Official note: tronWeb may be false until the user authorizes accounts.
 * Poll briefly after eth_requestAccounts before reading defaultAddress.
 */
export async function waitForAuthorizedAddress({
  provider,
  accounts,
  win = globalThis,
  timeoutMs = 8000,
  intervalMs = 200,
} = {}) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() <= deadline) {
    const fromAccounts = Array.isArray(accounts) && typeof accounts[0] === 'string' ? accounts[0] : null;
    last = readConnectedAddress(provider, win) || fromAccounts;
    if (last) return last;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  const err = new Error('TRONLINK_NOT_READY: address unavailable after authorize');
  err.code = 'TRONLINK_NOT_READY';
  err.last = last;
  throw err;
}

export function assertWalletA(address, walletA) {
  if (!walletA) {
    const err = new Error('WALLET_A_UNBOUND');
    err.code = 'WALLET_A_UNBOUND';
    throw err;
  }
  if (!address || address !== walletA) {
    const err = new Error(
      `WALLET_A_MISMATCH: got ${address || 'null'}, expected ${walletA}. STOP — 请在 TronLink 选择钱包 A，不要选「导入-1」。`,
    );
    err.code = 'WALLET_A_MISMATCH';
    err.address = address || null;
    err.expected = walletA;
    err.stop = true;
    throw err;
  }
  return true;
}

export function getTronWeb(provider, win = globalThis) {
  const tw = provider?.tronWeb && provider.tronWeb !== false
    ? provider.tronWeb
    : (win.tronWeb && win.tronWeb !== false ? win.tronWeb : null);
  if (!tw) {
    const err = new Error('TRONLINK_NOT_READY');
    err.code = 'TRONLINK_NOT_READY';
    throw err;
  }
  return tw;
}

/**
 * Sign unsigned AccountPermissionUpdate. Does not broadcast.
 * Official transfer flow: trx.sign then sendRawTransaction separately.
 */
export async function signUnsignedTransaction(tronWeb, unsignedTx) {
  if (!unsignedTx?.txID || !unsignedTx?.raw_data) {
    const err = new Error('TX_REQUIRED');
    err.code = 'TX_REQUIRED';
    throw err;
  }
  if (typeof tronWeb?.trx?.sign !== 'function') {
    const err = new Error('SIGN_METHOD_UNSUPPORTED');
    err.code = 'SIGN_METHOD_UNSUPPORTED';
    throw err;
  }
  const signed = await tronWeb.trx.sign(unsignedTx);
  if (!signed?.txID || signed.txID !== unsignedTx.txID) {
    const err = new Error('SIGNED_TXID_MISMATCH');
    err.code = 'SIGNED_TXID_MISMATCH';
    throw err;
  }
  if (!Array.isArray(signed.signature) || signed.signature.length < 1) {
    const err = new Error('SIGNATURE_MISSING');
    err.code = 'SIGNATURE_MISSING';
    throw err;
  }
  return signed;
}

async function apiJson(path, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? 15000;
  const { timeoutMs: _drop, ...fetchOpts } = opts;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const abortTimer = setTimeout(() => {
    try { controller?.abort(); } catch { /* ignore */ }
  }, timeoutMs);
  let raceTimer;
  try {
    const fetchPromise = fetch(path, {
      ...fetchOpts,
      signal: controller?.signal ?? fetchOpts.signal,
      headers: {
        accept: 'application/json',
        ...(fetchOpts?.body ? { 'content-type': 'application/json' } : {}),
        ...(fetchOpts?.headers || {}),
      },
    });
    const r = await Promise.race([
      fetchPromise,
      new Promise((_, reject) => {
        raceTimer = setTimeout(() => reject(Object.assign(new Error(`REQUEST_TIMEOUT:${path}`), { code: 'REQUEST_TIMEOUT', path })), timeoutMs + 250);
      }),
    ]);
    const body = await r.json().catch(() => ({}));
    if (!r.ok) {
      throw Object.assign(new Error(body.error || body.message || r.statusText), {
        code: body.code || 'HTTP_ERROR',
        body,
        status: r.status,
      });
    }
    return body;
  } catch (e) {
    if (e?.name === 'AbortError' || e?.code === 'REQUEST_TIMEOUT') {
      throw Object.assign(new Error(`REQUEST_TIMEOUT:${path}`), { code: 'REQUEST_TIMEOUT', path });
    }
    throw e;
  } finally {
    clearTimeout(abortTimer);
    clearTimeout(raceTimer);
  }
}

/** Listen for account/network/disconnect so UI can invalidate a stale session. */
export function attachWalletGuards(provider, onInvalid) {
  const events = ['accountsChanged', 'chainChanged', 'disconnect', 'lock'];
  const listener = (ev) => {
    try { onInvalid('WALLET_CONTEXT_CHANGED', ev); } catch { /* ignore */ }
  };
  for (const name of events) {
    try { provider?.on?.(name, listener); } catch { /* ignore */ }
  }
  return () => {
    for (const name of events) {
      try { provider?.removeListener?.(name, listener); } catch { /* ignore */ }
    }
  };
}

export function assertNileChainId(chainId, expected = NILE_CHAIN_ID_HEX) {
  if (String(chainId || '').toLowerCase() !== String(expected).toLowerCase()) {
    const err = new Error('NETWORK_NOT_NILE');
    err.code = 'NETWORK_NOT_NILE';
    err.chainId = chainId ?? null;
    throw err;
  }
}

/**
 * Full R5.48 in-dapp flow:
 * Provider → connect wallet A → bind (ownershipVerified:false) →
 * V2.5 Owner login challenge → DeviceApproval handoff probe →
 * (optional) Active #3 prepare+sign+upload.
 * Never broadcasts from the phone. Never treats address read as Owner identity.
 *
 * @param {object} opts
 * @param {boolean} [opts.requireOwnerSession=true] V2.5 /api/session after bind
 * @param {boolean} [opts.pauseAfterOwnerSession] stop before Active #3 (DeviceApproval-first).
 *   Default: true when R5.2 reports enabled after session; false otherwise / when forced continue.
 * @param {boolean} [opts.continueActive3AfterSession] force Active #3 after session (legacy field)
 * @param {string|null} [opts.deviceId] optional paired device for DeviceApproval request
 */
export async function runR548AuthorizeFlow({
  walletA,
  autoBindOwner = false,
  previousBindingId = null,
  onStep = () => {},
  discoverTimeoutMs = 1600,
  win = globalThis,
  fetchApi = apiJson,
  requireOwnerSession = true,
  pauseAfterOwnerSession = undefined,
  continueActive3AfterSession = false,
  deviceId = null,
} = {}) {
  const steps = {
    provider: false,
    connected: false,
    walletMatch: false,
    ownerSession: false,
    deviceApprovalHandoff: false,
    prepared: false,
    signed: false,
    uploaded: false,
    chainReadback: false,
    signerReady: false,
  };

  onStep({ phase: 'discover', steps, message: '检测 TronLink Provider…' });
  const discovered = await discoverTronLinkProvider({ timeoutMs: discoverTimeoutMs, win });
  if (!discovered.provider) {
    const err = new Error('TRONLINK_PROVIDER_NOT_FOUND');
    err.code = 'TRONLINK_PROVIDER_NOT_FOUND';
    err.probes = discovered.probes;
    throw err;
  }
  steps.provider = true;
  onStep({
    phase: 'discover',
    steps,
    message: `已检测到 Provider（${discovered.source}）`,
    // Never pass raw provider (cyclic) into UI / JSON.stringify.
    discovered: {
      source: discovered.source,
      hasProvider: true,
      probes: discovered.probes,
    },
  });

  onStep({ phase: 'connect', steps, message: '请求连接钱包 A（单次授权锁）…' });
  let accounts;
  try {
    accounts = await requestAccounts(discovered.provider);
  } catch (e) {
    const c = classifyProviderError(e);
    throw Object.assign(new Error(c.message), { ...c, steps, stop: true });
  }
  steps.connected = true;
  onStep({ phase: 'connect', steps, message: '账户授权已返回；等待 tronWeb 地址…' });

  // tronWeb may be false until authorize completes — do not read too early.
  let address;
  try {
    address = await waitForAuthorizedAddress({
      provider: discovered.provider,
      accounts,
      win,
      timeoutMs: 8000,
    });
  } catch (e) {
    throw Object.assign(e, { steps, stop: true });
  }
  let bindingId = null;
  let failedPhase = 'network';
  let contextChanged = false;
  const detach = attachWalletGuards(discovered.provider, () => { contextChanged = true; });
  const assertCurrent = () => {
    if (contextChanged || readConnectedAddress(discovered.provider, win) !== address) {
      throw Object.assign(new Error('WALLET_CONTEXT_CHANGED'), { code: 'WALLET_CONTEXT_CHANGED', stop: true });
    }
  };
  const request = fetchApi;
  fetchApi = async (...args) => {
    assertCurrent();
    const result = await request(...args);
    assertCurrent();
    return result;
  };
  try {
    if (autoBindOwner) {
      const tw = getTronWeb(discovered.provider, win);
      onStep({ phase: 'network', state: 'start', steps, address, message: '已取得手机账户，正在核验 Nile 网络…' });
      let genesis;
      let networkTimer;
      let networkSource = '手机节点';
      try {
        genesis = await Promise.race([
          tw.trx.getBlock(0),
          new Promise((_, reject) => {
            networkTimer = setTimeout(() => reject(Object.assign(new Error('WALLET_NETWORK_READ_FAILED'), { code: 'WALLET_NETWORK_READ_FAILED' })), 8000);
          }),
        ]);
      } catch (error) {
        assertCurrent();
        const code = error?.code;
        if (!['ERR_NETWORK', 'WALLET_NETWORK_READ_FAILED', 'ECONNABORTED', 'ETIMEDOUT'].includes(code)
          && !/Network Error|Failed to fetch/i.test(String(error?.message))) {
          throw Object.assign(new Error('WALLET_NETWORK_READ_FAILED'), { code: 'WALLET_NETWORK_READ_FAILED' });
        }
        onStep({ phase: 'network', state: 'start', steps, address, message: '手机节点请求失败，正在通过 Windows 只读核验同一 Nile 节点…' });
        networkSource = 'Windows 只读核验';
        genesis = await fetchApi('/api/r548/in-dapp/network', {
          method: 'POST', body: JSON.stringify({ fullHost: tw.fullNode?.host || '' }),
        });
      } finally { clearTimeout(networkTimer); }
      assertCurrent();
      if (genesis?.blockID !== '0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc') {
        throw Object.assign(new Error('NETWORK_NOT_NILE'), { code: 'NETWORK_NOT_NILE', stop: true });
      }
      onStep({ phase: 'network', state: 'ok', steps, address, message: `Nile 网络已核验：创世区块一致（来源：${networkSource}）` });
      failedPhase = 'bind';
      const binding = await fetchApi('/api/r548/in-dapp/bind', {
        method: 'POST',
        body: JSON.stringify({ address, chainId: NILE_CHAIN_ID_HEX, previousBindingId }),
      });
      if (binding.ownerBase58 !== address || !binding.bindingId) throw new Error('BINDING_MISMATCH');
      walletA = binding.ownerBase58;
      bindingId = binding.bindingId;
      onStep({ phase: 'bound', state: 'ok', steps, address, bindingId, message: `已记录本次手机账户（钱包账户绑定，不是 DeviceApproval 设备绑定）：${address}` });
    }
    try {
      assertWalletA(address, walletA);
    } catch (e) {
      // Hard STOP before prepare / Active #3 — wrong wallet (e.g. 导入-1 / TZGYYy…).
      throw Object.assign(e, { steps: { ...steps, walletMatch: false }, stop: true });
    }
    steps.walletMatch = true;
    onStep({
      phase: 'verify',
      state: 'ok',
      steps,
      message: autoBindOwner ? `已核对本次连接账户：${address}（未与预设钱包 A 比对）` : `已验证钱包 A：${address}`,
      address,
    });
    // R5.64: attributed wallet-connection.json (TRONLINK_PROVIDER_CALLBACK). Bind path also writes; this covers pinned-owner connect.
    try {
      await fetchApi('/api/r548/in-dapp/wallet-connection', {
        method: 'POST',
        body: JSON.stringify({ address, bindingId, chainId: NILE_CHAIN_ID_HEX }),
      });
    } catch {
      /* best-effort evidence; do not block authorize flow */
    }

    let ownerSession = null;
    let deviceApproval = null;
    if (requireOwnerSession) {
      failedPhase = 'owner-session';
      onStep({
        phase: 'owner-session',
        state: 'start',
        steps,
        message: '账户读取 ≠ Owner 身份。正在发起 V2.5 登录挑战…',
        address,
      });
      const tronWebForSession = getTronWeb(discovered.provider, win);
      if (typeof tronWebForSession?.trx?.signMessageV2 !== 'function') {
        throw Object.assign(new Error('SIGN_MESSAGE_UNSUPPORTED'), {
          code: 'SIGN_MESSAGE_UNSUPPORTED',
          stop: true,
        });
      }
      ownerSession = await openV25OwnerSession({
        owner: address,
        signMessage: (message) => tronWebForSession.trx.signMessageV2(message),
        fetchApi,
        assertCurrent,
      });
      steps.ownerSession = true;
      onStep({
        phase: 'owner-session',
        state: 'ok',
        steps,
        message: 'V2.5 Owner 会话已验证（非 DeviceApproval）',
        ownerSession: {
          expiresAt: ownerSession.expiresAt,
          ownershipVerified: true,
        },
      });

      if (bindingId) {
        try {
          assertCurrent();
          await fetchApi('/api/r548/in-dapp/owner-session', {
            method: 'POST',
            headers: { authorization: `Bearer ${ownerSession.token}` },
            body: JSON.stringify({ bindingId, address }),
          });
        } catch (e) {
          throw Object.assign(new Error(e?.message || 'OWNER_SESSION_BIND_FAILED'), {
            code: e?.code || 'OWNER_SESSION_BIND_FAILED',
            stop: true,
            steps,
          });
        }
      }

      failedPhase = 'device-approval';
      onStep({ phase: 'device-approval', state: 'start', steps, message: '探测 DeviceApproval / R5.2 就绪状态…' });
      deviceApproval = await probeDeviceApprovalHandoff({
        token: ownerSession.token,
        fetchApi,
        deviceId,
        assertCurrent,
      });
      steps.deviceApprovalHandoff = true;
      const bindingRequired = deviceApproval.next === 'DEVICE_BINDING_REQUIRED';
      const keyVaultInitBlocked = deviceApproval.status === 'KEYVAULT_INIT_BLOCKED'
        || deviceApproval.blockedLane === 'KEYVAULT_INITIALIZE_ONLY'
        || deviceApproval.blockedReason === 'ACCOUNT_V3_DEPOSIT_REQUIRED';
      onStep({
        phase: 'device-approval',
        state: deviceApproval.readyForDeviceApproval ? 'ok' : bindingRequired || keyVaultInitBlocked ? 'blocked' : 'pending',
        steps,
        message: deviceApproval.readyForDeviceApproval
          ? `DeviceApproval 已发起或待手机批准（${deviceApproval.next}）`
          : bindingRequired
            ? 'DeviceApproval 受阻：此账户尚未绑定批准设备（DEVICE_BINDING_REQUIRED）'
            : keyVaultInitBlocked
              ? 'KeyVault InitializeOnly 受阻（ACCOUNT_V3_DEPOSIT_REQUIRED）；设备绑定 lane 可独立成立 — 勿用真实 V3 喂未验收服务器'
              : `Owner 会话已就绪；DeviceApproval 下一步：${deviceApproval.next}`,
        deviceApproval,
      });

      const pause = pauseAfterOwnerSession === true
        || (pauseAfterOwnerSession !== false
          && continueActive3AfterSession !== true
          && deviceApproval.r52Enabled === true);
      if (pause) {
        return {
          ok: true,
          path: deviceApproval.deviceRequestId
            ? 'OWNER_SESSION_VERIFIED_DEVICE_APPROVAL_REQUESTED'
            : bindingRequired
              ? 'OWNER_SESSION_VERIFIED_DEVICE_BINDING_REQUIRED'
              : 'OWNER_SESSION_VERIFIED_AWAIT_DEVICE_APPROVAL',
          address,
          bindingId,
          providerSource: discovered.source,
          ownerSession: {
            expiresAt: ownerSession.expiresAt,
            ownershipVerified: true,
            // token kept for in-page continuation only; not logged as evidence of E2E
            token: ownerSession.token,
          },
          deviceApproval,
          PRODUCTION_E2E_SUCCESS: false,
          next: bindingRequired ? [
            'DEVICE_BINDING_REQUIRED',
            '已配对设备的持有人批准把本设备绑定到该账户（/api/device-binding）',
            '绑定完成后重新连接，再进行 DeviceApproval；之后才可能进入 Active #3',
          ] : [
            deviceApproval.next,
            'Windows Unified Workflow / DeviceApproval（设备须绑定该 Owner）',
            '完成后再继续 Active #3（continueActive3AfterSession 或 pauseAfterOwnerSession=false）',
          ],
          steps,
        };
      }
    }

    onStep({ phase: 'chain', state: 'start', steps, message: '查询 Nile Active #3 状态…' });
    failedPhase = 'chain';
    let chain = await fetchApi(`/api/r548/chain-status?address=${encodeURIComponent(address)}`);
    if (chain.active3 === true) {
      steps.prepared = true;
      steps.signed = true;
      steps.uploaded = true;
      steps.chainReadback = true;
      steps.signerReady = chain.autoTradeArmed === true;
      onStep({
        phase: 'done',
        steps,
        message: steps.signerReady
          ? 'Active #3 已在链上；Signer S 自动交易条件已满足（广播仍由 Windows 门禁控制）。'
          : 'Active #3 已在链上；Signer S 尚未 armed（检查权限冲突或配置）。',
        chain,
        ownerSession: ownerSession ? { expiresAt: ownerSession.expiresAt, ownershipVerified: true } : null,
        deviceApproval,
      });
      return {
        ok: true,
        path: 'ACTIVE3_ALREADY',
        address,
        bindingId,
        providerSource: discovered.source,
        chain,
        ownerSession: ownerSession
          ? { expiresAt: ownerSession.expiresAt, ownershipVerified: true, token: ownerSession.token }
          : null,
        deviceApproval,
        autoTradeArmed: chain.autoTradeArmed === true,
        broadcastEnabled: chain.broadcastEnabled === true,
        PRODUCTION_E2E_SUCCESS: false,
        steps,
      };
    }

    onStep({ phase: 'prepare', steps, message: '向 Windows 请求 Active #3 权限更新交易…' });
    failedPhase = 'prepare';
    let prepared;
    try {
      prepared = await fetchApi('/api/r548/in-dapp/prepare', {
        method: 'POST',
        body: JSON.stringify({ address, ...(bindingId ? { bindingId } : {}) }),
      });
    } catch (e) {
      if (e.code === 'ACTIVE3_ALREADY' || e.body?.code === 'ACTIVE3_ALREADY') {
        chain = await fetchApi(`/api/r548/chain-status?address=${encodeURIComponent(address)}`);
        steps.prepared = true;
        steps.signed = true;
        steps.uploaded = true;
        steps.chainReadback = chain.active3 === true;
        steps.signerReady = chain.autoTradeArmed === true;
        onStep({ phase: 'done', steps, message: 'Active #3 已存在（prepare 返回 ACTIVE3_ALREADY）。', chain });
        return {
          ok: true,
          path: 'ACTIVE3_ALREADY',
          address,
          providerSource: discovered.source,
          chain,
          autoTradeArmed: chain.autoTradeArmed === true,
          broadcastEnabled: chain.broadcastEnabled === true,
          PRODUCTION_E2E_SUCCESS: false,
          steps,
        };
      }
      throw e;
    }
    steps.prepared = true;
    onStep({
      phase: 'prepare',
      steps,
      message: `已收到未签名交易 txID=${prepared.txid}`,
      prepared,
    });

    onStep({ phase: 'sign', steps, message: '请求 TronLink 签署 AccountPermissionUpdate（不广播）…' });
    failedPhase = 'sign';
    const tronWeb = getTronWeb(discovered.provider, win);
    let signed;
    try {
      assertCurrent();
      signed = await signUnsignedTransaction(tronWeb, prepared.tx);
      assertCurrent();
    } catch (e) {
      throw Object.assign(new Error(classifyProviderError(e).message), {
        ...classifyProviderError(e),
        actionId: prepared.actionId,
        txid: prepared.txid,
        steps,
      });
    }
    steps.signed = true;
    onStep({ phase: 'sign', steps, message: '已收到签名结果（本地未广播）', signedTxId: signed.txID });

    onStep({ phase: 'upload', steps, message: '回传签名结果到 Windows…' });
    failedPhase = 'upload';
    const uploaded = await fetchApi('/api/r548/in-dapp/signed', {
      method: 'POST',
      body: JSON.stringify({
        actionId: prepared.actionId,
        address,
        ...(bindingId ? { bindingId } : {}),
        signedTx: signed,
        signMethod: 'tronWeb.trx.sign',
        broadcastAttempted: false,
      }),
    });
    steps.uploaded = true;

    onStep({ phase: 'chain', state: 'start', steps, message: '回读 Nile Active #3（签名后仍可能未广播）…' });
    failedPhase = 'chain';
    chain = await fetchApi(`/api/r548/chain-status?address=${encodeURIComponent(address)}`);
    steps.chainReadback = true;
    steps.signerReady = chain.autoTradeArmed === true;
    onStep({
      phase: 'done',
      steps,
      message: chain.active3
        ? '签名已回传且链上已见 Active #3。'
        : '签名已回传 Windows。默认不广播；需 Windows 广播臂开启后 Active #3 才会上链。',
      uploaded,
      chain,
    });

    return {
      ok: true,
      path: 'SIGNED_UPLOADED',
      address,
      bindingId,
      providerSource: discovered.source,
      actionId: prepared.actionId,
      txid: prepared.txid,
      planHash: prepared.planHash,
      evidence: uploaded.evidence,
      chain,
      ownerSession: ownerSession
        ? { expiresAt: ownerSession.expiresAt, ownershipVerified: true, token: ownerSession.token }
        : null,
      deviceApproval,
      autoTradeArmed: chain.autoTradeArmed === true,
      broadcastEnabled: uploaded.broadcastEnabled === true,
      PRODUCTION_E2E_SUCCESS: false,
      steps,
    };
  } catch (error) {
    throw Object.assign(error, { steps: { ...steps }, failedPhase, stop: true });
  } finally { detach(); }
}

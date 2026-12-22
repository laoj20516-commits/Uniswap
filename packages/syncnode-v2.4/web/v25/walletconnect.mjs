/**
 * TRON Nile WalletConnect for SyncNode V2.5.
 * Uses server SignClient pairing (POST /api/walletconnect/pair) so the browser
 * never needs outbound WSS to relay.walletconnect.org (often blocked on TUN/proxy).
 */
import {
  assertNileWalletConnectSession,
  NILE_CHAIN_ID_HEX,
  WALLETCONNECT_PROVIDER,
} from './walletconnect-nile.mjs';

const BUNDLE_REV = 'wc-server-pair-v8';
const PAIR_POLL_MS = 1200;
const PAIR_WAIT_MS = 5 * 60_000;

function isPhoneBrowser() {
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod|Android/i.test(ua)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function showUriQr(uri, onStep) {
  const box = document.getElementById('wc-qr');
  const img = document.getElementById('wc-qr-img');
  const link = document.getElementById('wc-uri');
  if (box) box.hidden = false;
  if (img) {
    img.alt = 'WalletConnect Nile QR';
    img.src = `/api/walletconnect/qr.png?uri=${encodeURIComponent(uri)}&rev=${BUNDLE_REV}`;
  }
  if (link) {
    link.textContent = uri.slice(0, 64) + (uri.length > 64 ? '…' : '');
    link.href = uri;
  }
  box?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  onStep('二维码已就绪：请用手机 TronLink（Nile）扫码并批准连接');
}

function hideUriQr() {
  const box = document.getElementById('wc-qr');
  if (box) box.hidden = true;
}

async function apiJson(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(path, {
    method,
    cache: 'no-store',
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(Error(data.detail || data.error || `HTTP ${res.status}`), { status: res.status, code: data.error });
  return data;
}

async function pollUntilConnected(pairId, onStep, expiresAt) {
  const deadline = Number.isSafeInteger(expiresAt) ? expiresAt : Date.now() + PAIR_WAIT_MS;
  for (;;) {
    const status = await apiJson(`/api/walletconnect/pair/${encodeURIComponent(pairId)}`);
    if (status.status === 'connected' && status.address) return status;
    if (status.status === 'failed') throw Error(status.error || 'WalletConnect 配对失败');
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw Error('服务端尚未收到这张二维码的手机批准，请重新出码');
    onStep('等待服务端收到手机 TronLink 的连接批准…');
    await new Promise((r) => setTimeout(r, Math.min(PAIR_POLL_MS, remaining)));
  }
}

/**
 * @param {Window} [_scope]
 * @param {{ onStep?: (text: string) => void, pairId?: string|null }} [opts]
 * When `pairId` is set (print-url / autorun pre-create), attach to that server pair
 * instead of POSTing a new one (avoids superseding the active URI the phone is polling).
 */
export async function connectWalletConnect(_scope = window, { onStep = () => {}, pairId: existingPairId = null, getSessionToken = () => null } = {}) {
  if (isPhoneBrowser()) {
    throw Error(
      '请在 Windows 电脑浏览器打开本页再点「WalletConnect 扫码」；手机端请点「连接 TronLink 并验证会话」。',
    );
  }

  const presetRequired = typeof existingPairId === 'string' && existingPairId.trim().length > 0;
  let pairId = presetRequired ? existingPairId.trim() : null;
  let uri = null;
  let expiresAt;
  let existing = null;
  if (pairId) {
    try {
      existing = await apiJson(`/api/walletconnect/pair/${encodeURIComponent(pairId)}`);
    } catch (error) {
      // Orchestration pre-create must not fall through to POST createPair (would supersede phone URI).
      if (presetRequired) {
        throw Object.assign(
          Error(
            error.status === 404
              ? '编排预创建的 WalletConnect 配对不存在或已过期（wcPairId）'
              : (error.message || '无法接入编排预创建配对'),
          ),
          { status: error.status || 502, code: 'WC_PAIR_PRESET_NOT_FOUND' },
        );
      }
      if (error.status !== 404) throw error;
      pairId = null;
    }
  }
  if (!pairId) {
    try {
      const live = await apiJson('/api/walletconnect/session');
      if (live.pairId && ((live.status === 'connected' && live.address) || (live.status === 'pairing' && live.uri))) {
        pairId = live.pairId;
        existing = live;
      }
    } catch { /* no live session */ }
  }
  if (pairId) {
    expiresAt = existing.expiresAt;
    onStep('正在接入现有 WalletConnect 配对…');
    if (existing.status === 'pairing' && typeof existing.uri === 'string') {
      uri = existing.uri;
    } else if (existing.status === 'connected' && existing.address) {
      // Already approved on phone before the page attached.
      uri = null;
    } else {
      throw Error(existing.error || '预创建的 WalletConnect 配对不可用');
    }
  } else {
    onStep('正在由服务器连接 WalletConnect Relay 并生成二维码…');
    const pair = await apiJson('/api/walletconnect/pair', { method: 'POST' });
    if (!pair?.pairId || typeof pair.uri !== 'string') {
      throw Error('服务器未返回 WalletConnect 配对 URI');
    }
    pairId = pair.pairId;
    uri = pair.uri;
    expiresAt = pair.expiresAt;
  }
  if (uri) showUriQr(uri, onStep);

  let status;
  try {
    status = await pollUntilConnected(pairId, onStep, expiresAt);
  } finally {
    hideUriQr();
  }

  const session = await assertNileWalletConnectSession({
    address: status.address,
    chainId: status.chainId || NILE_CHAIN_ID_HEX,
    network: 'Nile',
  });
  onStep(`WalletConnect 已连接 ${session.address}（Nile · 服务端配对）`);

  let permissions = status.permissions ?? null;
  let invalidated = false;
  const unchanged = () => {
    if (invalidated) throw Error('WalletConnect 会话已断开，请重新扫码');
  };

  return {
    owner: session.address,
    providerName: WALLETCONNECT_PROVIDER,
    chainId: session.chainId,
    pairId,
    get permissions() { return permissions; },
    sessionEvidenceSupported: status.sessionEvidenceSupported === true,
    inspectWith(inspect, metadata) {
      unchanged();
      return inspect({
        ...metadata,
        source: 'walletconnect',
        info: { name: 'WalletConnect', rdns: 'com.walletconnect' },
        provider: { pairId },
        tronWeb: null,
      });
    },
    observeChanges(handler) {
      // Server pair has no live accountsChanged bus in-page; poll lightly.
      // Transient RPC/proxy failures must not drop a verified Owner session
      // (that re-triggers WalletConnect login signatures on the phone).
      let misses = 0;
      const timer = setInterval(async () => {
        try {
          const st = await apiJson(`/api/walletconnect/pair/${encodeURIComponent(pairId)}`);
          if (st.status === 'failed' || st.status === 'disconnected') {
            invalidated = true;
            handler();
            return;
          }
          if (st.status === 'connected' && st.address && st.address !== session.address) {
            invalidated = true;
            handler();
            return;
          }
          permissions = st.permissions ?? null;
          misses = 0;
        } catch {
          misses += 1;
          if (misses >= 4) {
            invalidated = true;
            handler();
          }
        }
      }, 8000);
      return () => clearInterval(timer);
    },
    async signMessage(message) {
      unchanged();
      onStep('请在手机 TronLink 批准签名…');
      const out = await apiJson(`/api/walletconnect/pair/${encodeURIComponent(pairId)}/sign-message`, {
        method: 'POST',
        body: { message },
      });
      unchanged();
      if (typeof out.signature !== 'string' || !out.signature) {
        throw Error('WalletConnect 签名为空');
      }
      return out.signature;
    },
    async signTransaction(tx) {
      unchanged();
      onStep('请在手机 TronLink 批准交易签名…');
      const out = await apiJson(`/api/walletconnect/pair/${encodeURIComponent(pairId)}/sign-transaction`, {
        method: 'POST',
        body: { transaction: structuredClone(tx) },
        token: getSessionToken(),
      });
      unchanged();
      return out.signed;
    },
    async disconnect() {
      invalidated = true;
      try {
        await apiJson(`/api/walletconnect/pair/${encodeURIComponent(pairId)}`, { method: 'DELETE' });
      } catch { /* ignore */ }
      hideUriQr();
    },
  };
}

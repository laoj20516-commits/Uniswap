/**
 * WalletConnect + QR baseline (must not degrade to injected Provider).
 * ensure-active → qr.png → jsQR verify → TronLink 扫一扫.
 * Camera path scans the desktop WC QR (same acceptWcQrScan contract).
 */
import {
  isWalletConnectUri,
  acceptWcQrScan,
  sanitizeWcUri,
  isLikelyTelegramWebView,
  buildWcQrImageUrl,
} from './wc-uri-handoff.js?rev=wc-nile-v13';
import { decodeQrImage } from './qr-decoder.js';
import { scanQr } from './qr-scanner.js';
import { fetchWcPairingImage } from './wc-pairing-image.js';

const POLL_MS = 1200;
const WAIT_MS = 180_000;
const ENSURE_RETRY_MS = 2_500;

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const autorun = params.get('autorun') === '1';

function resolveWorkflowOrigin() {
  const fromQuery = params.get('workflowOrigin');
  if (typeof fromQuery === 'string' && fromQuery.trim()) {
    try {
      return new URL(fromQuery.trim()).origin;
    } catch {
      /* fall through */
    }
  }
  return location.origin;
}

const workflowOrigin = resolveWorkflowOrigin();
let activeUri = null;
let pollInFlight = false;
let pollTimer = null;
let ensureInFlight = false;
let scanningCamera = false;
let stopCamera = null;

function setStatus(text) {
  const el = $('status');
  if (el) el.textContent = text;
}

function telegramHint() {
  return isLikelyTelegramWebView()
    ? ' 检测到 Telegram：请改用 Safari，再用 TronLink 扫一扫。'
    : '';
}

function stopPoll() {
  if (pollTimer != null) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
}

async function fetchActivePair() {
  const res = await fetch(`${workflowOrigin}/api/walletconnect/active`, {
    method: 'GET',
    cache: 'no-store',
    headers: { accept: 'application/json' },
  });
  if (res.status === 404) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Error(data.detail || data.error || `HTTP ${res.status}`);
  if (data.status !== 'pairing' || !isWalletConnectUri(data.uri)) return null;
  return data;
}

async function ensureActivePair() {
  if (ensureInFlight) return null;
  ensureInFlight = true;
  try {
    const res = await fetch(`${workflowOrigin}/api/walletconnect/ensure-active`, {
      method: 'POST',
      cache: 'no-store',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: '{}',
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 429) {
      const wait = Number(data.retryAfterMs) || ENSURE_RETRY_MS;
      setStatus(`出码冷却中，${Math.ceil(wait / 1000)}s 后重试…`);
      await new Promise((r) => { pollTimer = setTimeout(r, wait); });
      return null;
    }
    if (!res.ok) throw Error(data.detail || data.error || `ENSURE_HTTP_${res.status}`);
    if (data.status === 'pairing' && isWalletConnectUri(data.uri)) {
      return data;
    }
    return null;
  } finally {
    ensureInFlight = false;
  }
}

async function copyUri(uri) {
  try {
    await navigator.clipboard.writeText(uri);
    return true;
  } catch {
    return false;
  }
}

/** Same pipeline as onboarding autoFetchPairingQr: PNG from computer → jsQR.js. */
async function autoParseComputerWcQr() {
  setStatus('正在获取电脑上的 WalletConnect 二维码并用 jsQR 解析…');
  const text = await decodeQrImage(await fetchWcPairingImage(workflowOrigin));
  const accepted = acceptWcQrScan(text);
  if (!accepted.stop || !accepted.uri) throw Error('无法识别的 WalletConnect 二维码');
  return accepted.uri;
}

function showWcQr(uri) {
  activeUri = uri;
  const wrap = $('qr-wrap');
  const img = $('qr-img');
  const line = $('uri-line');
  const copyBtn = $('btn-copy');
  const src = buildWcQrImageUrl(workflowOrigin, uri);
  if (line) {
    line.hidden = false;
    line.textContent = sanitizeWcUri(uri) || uri.slice(0, 64);
  }
  if (copyBtn) copyBtn.hidden = false;
  if (!wrap || !img || !src) return;
  img.onload = () => {};
  img.onerror = () => {
    setStatus('二维码图片加载失败 — 可复制 URI，或用摄像头扫电脑上的码。');
  };
  img.src = `${src}&t=${Date.now()}`;
  wrap.hidden = false;
}

async function presentWcQr(uri) {
  showWcQr(uri);
  await copyUri(uri);
}

async function reportUnifiedWalletConnect(pairId, address) {
  try {
    await fetch(`${workflowOrigin}/api/v25/unified-session/walletconnect`, {
      method: 'POST',
      cache: 'no-store',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({
        pairId,
        address,
        status: 'connected',
        source: 'pwa',
      }),
    });
  } catch {
    /* desktop pipeline still ingests from getSessionPair */
  }
}

async function fetchPairStatus(pairId) {
  const res = await fetch(`${workflowOrigin}/api/walletconnect/pair/${encodeURIComponent(pairId)}`, {
    cache: 'no-store',
    headers: { accept: 'application/json' },
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 404) return { status: 'missing' };
  if (!res.ok) throw Error(data.detail || data.error || `HTTP ${res.status}`);
  return data;
}

/** Same wait as desktop walletconnect.mjs pollUntilConnected. */
async function waitForTronLinkScan(pairId) {
  if (!pairId) {
    setStatus('二维码已展示，但缺少 pairId，无法等待批准。请用 TronLink 扫一扫本页或电脑码。');
    return null;
  }
  const deadline = Date.now() + WAIT_MS;
  while (Date.now() < deadline) {
    let status;
    try {
      status = await fetchPairStatus(pairId);
    } catch (e) {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setStatus(`查询配对状态失败（${e?.message || e}），${left}s 内继续等待…`);
      await new Promise((r) => { pollTimer = setTimeout(r, POLL_MS); });
      continue;
    }
    if (status.status === 'connected' && status.address) {
      await reportUnifiedWalletConnect(pairId, status.address);
      setStatus(
        `WalletConnect 已连接 ${status.address}。已同步到 V2.5 会话；请看电脑完成登录签名。`
        + ' 会话 ≠ PRODUCTION_E2E_SUCCESS。',
      );
      return status;
    }
    if (status.status === 'failed') {
      setStatus(`配对失败：${status.error || status.detail || 'unknown'}`);
      return status;
    }
    const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    setStatus(
      `已解析电脑二维码，正在等待 TronLink「扫一扫」批准（剩余 ${left}s）。可扫本页或电脑上的同一码。`
      + telegramHint(),
    );
    await new Promise((r) => { pollTimer = setTimeout(r, POLL_MS); });
  }
  setStatus('等待扫码超时。请用 TronLink 扫一扫本页或电脑码后点「获取」重试。');
  return null;
}

async function pullAndPresent() {
  if (pollInFlight) return;
  pollInFlight = true;
  const btn = $('btn-fetch');
  const fetchLabel = btn?.textContent;
  if (btn) {
    btn.disabled = true;
    btn.textContent = '正在出码并等待扫码批准…';
  }
  setStatus(`正在获取电脑 WalletConnect 二维码 ${workflowOrigin}…${telegramHint()}`);
  try {
    const deadline = Date.now() + WAIT_MS;
    while (Date.now() < deadline) {
      let pair = await fetchActivePair();
      if (!pair?.uri) {
        setStatus('尚无 active pair，ensure-active 自动出码…');
        pair = await ensureActivePair();
      }
      if (pair?.uri) {
        try {
          const decoded = await autoParseComputerWcQr();
          await presentWcQr(decoded);
        } catch (e) {
          setStatus(`jsQR 解析电脑码失败（${e?.message || e}），改用接口 URI 展示二维码。`);
          await presentWcQr(pair.uri);
        }
        if (btn) btn.textContent = '等待 TronLink「扫一扫」批准…';
        await waitForTronLinkScan(pair.pairId);
        return;
      }
      setStatus('等待出码…');
      await new Promise((r) => {
        pollTimer = setTimeout(r, POLL_MS);
      });
    }
    setStatus('等待超时：请在电脑点「WalletConnect 扫码」后重试，或用摄像头扫电脑码。');
  } catch (e) {
    setStatus((e?.message || '获取失败') + ' — 可重试或扫电脑上的码');
  } finally {
    stopPoll();
    pollInFlight = false;
    if (btn) {
      btn.disabled = false;
      if (fetchLabel) btn.textContent = fetchLabel;
    }
  }
}

async function startCameraScan() {
  if (scanningCamera) return;
  scanningCamera = true;
  const video = $('camera');
  const btn = $('btn-camera');
  try {
    setStatus('请将摄像头对准电脑上的 WalletConnect 二维码…');
    if (video) video.hidden = false;
    if (btn) btn.disabled = true;
    stopCamera = await scanQr(video, (text) => {
      const accepted = acceptWcQrScan(text);
      if (!accepted.stop) return false;
      scanningCamera = false;
      if (video) video.hidden = true;
      if (btn) btn.disabled = false;
      void presentWcQr(accepted.uri).then(async () => {
        const pair = await fetchActivePair();
        await waitForTronLinkScan(pair?.pairId);
      });
      return true;
    });
  } catch (e) {
    scanningCamera = false;
    if (video) video.hidden = true;
    if (btn) btn.disabled = false;
    setStatus(
      e?.name === 'NotAllowedError'
        ? '需要允许摄像头才能扫描电脑上的二维码'
        : (e?.message || '扫描失败'),
    );
  }
}

$('btn-fetch')?.addEventListener('click', () => { void pullAndPresent(); });
$('btn-copy')?.addEventListener('click', async () => {
  if (!activeUri) return;
  const ok = await copyUri(activeUri);
  setStatus(ok ? 'WalletConnect URI 已复制。请在 TronLink 扫一扫/粘贴连接。' : '复制失败，请长按 URI。');
});
$('btn-camera')?.addEventListener('click', () => { void startCameraScan(); });

if (autorun) {
  void pullAndPresent();
} else {
  setStatus(`点「获取电脑上的 WalletConnect 二维码」或用摄像头扫电脑码。${telegramHint()}`);
}

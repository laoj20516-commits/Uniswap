/**
 * WalletConnect + QR baseline helpers.
 * Pairing is SignClient URI → qr.png → TronLink 扫一扫 (or camera of desktop QR).
 * Injected Provider / R548 executor is a separate path — not a substitute.
 */

import {
  buildSyncNodeMigrationDappHref,
  isTronLinkInAppBrowser,
  openSyncNodeMigrationDapp,
  sanitizeTronLinkHref,
} from './tronlink-open.js';

const WC_URI_RE = /^wc:[0-9A-Za-z._\-]+@[0-9]+(\?[A-Za-z0-9._~\-+=&%:/]*)?$/;

export function isWalletConnectUri(uri) {
  return typeof uri === 'string'
    && uri.length >= 8
    && uri.length <= 2048
    && WC_URI_RE.test(uri);
}

/**
 * Same accept contract as pairing.js acceptPairingScan:
 * camera / jsQR callbacks return { stop } so scanQr can halt.
 */
export function acceptWcQrScan(text) {
  if (!isWalletConnectUri(text)) {
    return { stop: false };
  }
  return { stop: true, uri: text };
}

export function sanitizeWcUri(uri) {
  if (typeof uri !== 'string' || !uri) return null;
  if (uri.length <= 48) return uri;
  return `${uri.slice(0, 48)}…`;
}

export function isLikelyTelegramWebView(ua = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  return /Telegram/i.test(String(ua || ''));
}

export { isTronLinkInAppBrowser };

export function buildWcQrImageUrl(workflowOrigin, uri) {
  if (!isWalletConnectUri(uri)) return null;
  let origin;
  try {
    origin = new URL(workflowOrigin).origin;
  } catch {
    return null;
  }
  return `${origin}/api/walletconnect/qr.png?uri=${encodeURIComponent(uri)}`;
}

function assignHref(href, opts = {}) {
  const assign = typeof opts.assign === 'function'
    ? opts.assign
    : (h) => {
        if (typeof globalThis.location?.assign === 'function') {
          globalThis.location.assign(h);
        } else {
          throw Error('LOCATION_ASSIGN_UNAVAILABLE');
        }
      };
  try {
    assign(href);
    return { launched: true, method: 'location.assign' };
  } catch {
    const doc = opts.document || (typeof document !== 'undefined' ? document : null);
    if (!doc?.body) {
      return { launched: false, method: 'failed', error: 'HANDOFF_FAILED' };
    }
    try {
      const a = doc.createElement('a');
      a.href = href;
      a.rel = 'noopener';
      a.style.display = 'none';
      doc.body.appendChild(a);
      a.click();
      a.remove();
      return { launched: true, method: 'anchor.click' };
    } catch {
      return { launched: false, method: 'failed', error: 'HANDOFF_FAILED' };
    }
  }
}

/**
 * Inside TronLink DApp browser: assign the raw wc: URI so the host wallet handles pairing
 * (same idea as scanning the QR from within the wallet).
 */
export function consumeWcUriInsideTronLink(uri, opts = {}) {
  if (!isWalletConnectUri(uri)) {
    return { launched: false, method: 'rejected', hrefSafe: null, error: 'INVALID_WC_URI' };
  }
  const hrefSafe = sanitizeWcUri(uri);
  if (!isTronLinkInAppBrowser() && !opts.force) {
    return { launched: false, method: 'skipped', hrefSafe, error: 'NOT_IN_TRONLINK' };
  }
  const out = assignHref(uri, opts);
  if (opts.iframe !== false) {
    tryWcIframe(uri, opts);
  }
  return {
    ...out,
    hrefSafe,
    handoff: 'in_tronlink_wc_assign',
  };
}

function tryWcIframe(uri, opts = {}) {
  const doc = opts.document || (typeof document !== 'undefined' ? document : null);
  if (!doc?.body || typeof doc.createElement !== 'function') return;
  try {
    const iframe = doc.createElement('iframe');
    iframe.setAttribute('hidden', '');
    iframe.src = uri;
    doc.body.appendChild(iframe);
    if (typeof opts.onIframe === 'function') opts.onIframe(iframe);
  } catch {
    /* WebView may ignore wc: in iframe as well */
  }
}

/**
 * Safari / in-wallet: official Open DApp → R5.48 executor.
 * TronLink WKWebView ignores `wc:`; landing on wc-nile again only shows a QR.
 */
export function openR548ExecutorInsideTronLink(origin) {
  const out = openSyncNodeMigrationDapp(origin);
  return {
    launched: out.launched !== false,
    method: out.method || 'OFFICIAL_DEEPLINK_DAPP',
    href: out.href,
    hrefSafe: out.hrefSafe || sanitizeTronLinkHref(out.href),
    hint: out.hint,
    handoff: 'official_open_dapp_r548_executor',
    paramValid: out.paramValid !== false,
  };
}

/**
 * Open R5.48 executor (migration-ready) — does not need a wc: URI.
 * In-wallet: assign HTTPS. Safari: official Open DApp envelope.
 */
export function launchR548Executor(origin, opts = {}) {
  if (!origin) {
    return { launched: false, method: 'failed', hrefSafe: null, error: 'ORIGIN_REQUIRED' };
  }
  const deeplink = buildSyncNodeMigrationDappHref(origin);
  const envelope = JSON.parse(new URL(deeplink).searchParams.get('param'));
  if (isTronLinkInAppBrowser() || opts.inTronLink === true) {
    const out = assignHref(envelope.url, opts);
    return {
      ...out,
      href: envelope.url,
      hrefSafe: envelope.url.split('?')[0],
      handoff: 'in_tronlink_r548_executor',
    };
  }
  return openR548ExecutorInsideTronLink(origin);
}

/**
 * Baseline handoff: URI is ready for WalletConnect QR (page render + TronLink 扫一扫).
 * Does not Open DApp / injected connect — those are not this baseline.
 */
export function autoHandoffWcToTronLink(uri) {
  const hrefSafe = sanitizeWcUri(uri);
  if (!isWalletConnectUri(uri)) {
    return { launched: false, method: 'rejected', hrefSafe: null, error: 'INVALID_WC_URI' };
  }
  return {
    launched: true,
    method: 'wc_qr',
    hrefSafe,
    handoff: 'wc_qr_ready',
  };
}

/** Generic Safari `wc:` — last resort (MetaMask risk). */
export function launchWalletConnectUri(uri, opts = {}) {
  if (!isWalletConnectUri(uri)) {
    return { launched: false, method: 'rejected', hrefSafe: null, error: 'INVALID_WC_URI' };
  }
  const hrefSafe = sanitizeWcUri(uri);
  const out = assignHref(uri, opts);
  return {
    ...out,
    hrefSafe,
    warning: out.launched ? 'GENERIC_WC_SCHEME_MAY_OPEN_METAMASK' : undefined,
    error: out.launched ? undefined : out.error,
  };
}

/**
 * TronLink iOS/Android DeepLink helpers.
 *
 * R5.47 production (iOS 4.23.0 Build 2 evidence 2026-11-20):
 *   openSyncNodeMigrationDapp → OFFICIAL_DEEPLINK_DAPP (Open DApp with SyncNode HTTPS url).
 * Open Wallet (action/protocol/version only) failed on that build with「外部请求错误」;
 * kept for lab / diagnostics only.
 *
 * Menu navigation remains R5.45 iCTRL (`launch_app`), not Deep Link.
 *
 * @see https://docs.tronlink.org/mobile/deeplink/
 * @see https://docs-29.gitbook.io/tronlink-docs/tronlink-app/deeplink/open-wallet
 */

export const TRONLINK_DEEPLINK_SCHEME = 'tronlinkoutside';
export const TRONLINK_DEEPLINK_PATH = 'pull.activity';
export const TRONLINK_PROTOCOL = 'tronlink';
export const TRONLINK_VERSION = '1.0';

/** Golden open-wallet envelope — key order matches official docs examples. */
export function buildOfficialOpenWalletParam() {
  return {
    action: 'open',
    protocol: TRONLINK_PROTOCOL,
    version: TRONLINK_VERSION,
  };
}

/**
 * Compact JSON + single urlencode (docs:「JSON 字符串放入链接前需要进行 urlencode」).
 * Rejects extra keys so we never ship login/transfer/open-dapp by mistake.
 */
export function encodeOfficialOpenWalletParam(param = buildOfficialOpenWalletParam()) {
  const keys = Object.keys(param);
  if (keys.length !== 3 || keys[0] !== 'action' || keys[1] !== 'protocol' || keys[2] !== 'version') {
    throw new Error('TRONLINK_OPEN_PARAM_SHAPE');
  }
  if (param.action !== 'open' || param.protocol !== TRONLINK_PROTOCOL || param.version !== TRONLINK_VERSION) {
    throw new Error('TRONLINK_OPEN_PARAM_VALUES');
  }
  // Compact JSON — no spaces (docs samples are compact; spaces can break some parsers).
  const json = JSON.stringify(param);
  if (json !== '{"action":"open","protocol":"tronlink","version":"1.0"}') {
    throw new Error('TRONLINK_OPEN_PARAM_JSON');
  }
  return encodeURIComponent(json);
}

/**
 * Full official Open Wallet href for current iOS/Android TronLink docs.
 * @returns {string}
 */
export function buildTronLinkOpenHref() {
  const param = encodeOfficialOpenWalletParam();
  return `${TRONLINK_DEEPLINK_SCHEME}://${TRONLINK_DEEPLINK_PATH}?param=${param}`;
}

/** Known-good vector from official open-wallet example (after urlencode). */
export const TRONLINK_OFFICIAL_OPEN_HREF =
  'tronlinkoutside://pull.activity?param=%7B%22action%22%3A%22open%22%2C%22protocol%22%3A%22tronlink%22%2C%22version%22%3A%221.0%22%7D';

/** Decode + validate an open href round-trips to the official envelope. */
export function parseTronLinkOpenHref(href) {
  if (typeof href !== 'string' || !href.startsWith(`${TRONLINK_DEEPLINK_SCHEME}://`)) {
    return null;
  }
  const q = href.indexOf('?param=');
  if (q < 0) return null;
  const encoded = href.slice(q + '?param='.length);
  let json;
  try {
    json = decodeURIComponent(encoded);
  } catch {
    return null;
  }
  let obj;
  try {
    obj = JSON.parse(json);
  } catch {
    return null;
  }
  if (
    !obj ||
    typeof obj !== 'object' ||
    Object.keys(obj).length !== 3 ||
    obj.action !== 'open' ||
    obj.protocol !== TRONLINK_PROTOCOL ||
    obj.version !== TRONLINK_VERSION
  ) {
    return null;
  }
  return obj;
}

/** Redact query for logs / PWA status. */
export function sanitizeTronLinkHref(href) {
  if (typeof href !== 'string' || !href) return null;
  const q = href.indexOf('?param=');
  if (q >= 0) {
    return `${href.slice(0, q + '?param='.length)}[redacted]`;
  }
  return href.slice(0, 48) + (href.length > 48 ? '…' : '');
}

/**
 * Fire Deep Link the way official docs / tronwallet-adapter do on mobile:
 * prefer location.assign (Safari custom-scheme), fall back to <a> click.
 * @returns {{ method: string, launched: boolean, href: string, hrefSafe: string, hint: string, paramValid: boolean }}
 */
export function launchOfficialTronLinkOpen() {
  return launchTronLink(buildTronLinkOpenHref(), 'OFFICIAL_DEEPLINK_OPEN', TRONLINK_OPEN_HINT);
}

function launchTronLink(href, method, hint) {
  const hrefSafe = sanitizeTronLinkHref(href);
  const paramValid = method === 'OFFICIAL_DEEPLINK_DAPP' || href === TRONLINK_OFFICIAL_OPEN_HREF;

  try {
    if (typeof window !== 'undefined' && window.location && typeof window.location.assign === 'function') {
      window.location.assign(href);
      return {
        method,
        launched: true,
        href,
        hrefSafe,
        paramValid,
        hint,
      };
    }
  } catch { /* fall through */ }

  try {
    const a = document.createElement('a');
    a.href = href;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    return {
      method,
      launched: true,
      href,
      hrefSafe,
      paramValid,
      hint,
    };
  } catch {
    return {
      method,
      launched: false,
      href,
      hrefSafe,
      paramValid,
      hint: TRONLINK_HOME_OPEN_HINT,
    };
  }
}

/**
 * @param {'official_open'|'home'} [mode]
 *   official_open (R5.47 default) — official Open Wallet Deep Link
 *   home — no Deep Link; holder / iCTRL opens the App
 */
export function resolveTronLinkOpenMode(search) {
  return new URLSearchParams(search).get('tronlinkOpen') === 'home' ? 'home' : 'official_open';
}

export function openTronLinkApp(mode = 'official_open') {
  const resolved = mode === 'official_open' ? 'official_open' : 'home';

  if (resolved === 'home') {
    return {
      method: 'HOME_SCREEN',
      launched: false,
      href: null,
      hrefSafe: null,
      paramValid: true,
      hint: TRONLINK_HOME_OPEN_HINT,
    };
  }

  return launchOfficialTronLinkOpen();
}

/** @returns {{ href: string, launched: boolean, hrefSafe?: string, method?: string, hint?: string, paramValid?: boolean }} */
export function tryTronLinkDeepLink() {
  const out = openTronLinkApp('official_open');
  return {
    href: out.href || buildTronLinkOpenHref(),
    launched: out.launched,
    hrefSafe: out.hrefSafe,
    method: out.method,
    hint: out.hint,
    paramValid: out.paramValid,
  };
}

/** @deprecated use openTronLinkApp / tryTronLinkDeepLink */
export function openTronLinkWallet() {
  return tryTronLinkDeepLink().href;
}

export const TRONLINK_EXPORT_STEPS =
  'TronLink：我的 → 钱包管理 → 备份 Keystore → 输入钱包密码 → 复制 → 返回本页（自动读剪贴板并 ECDH）。';

export const TRONLINK_OPEN_HINT =
  '已发送打开钱包请求，等待 TronLink 响应。请求版本 r547-open-v39 · protocol=tronlink。若出现「外部请求错误」，请记录 TronLink iOS 版本供排查。';

export const TRONLINK_HOME_OPEN_HINT =
  '请从主屏幕打开 TronLink（不发送 Deep Link）。R5.45 iCTRL 将用 launch_app 接管界面导航。';

export const TRONLINK_BUNDLE_ID = 'com.tronlink.hdwallet';

export function buildSyncNodeMigrationDappHref(origin) {
  // Prefer public hostname without relying on a dead :443→8790 funnel; keep caller's origin if already good.
  let base = origin;
  try {
    const u = new URL(origin);
    if (u.hostname === 'syncnode.tail99c1b6.ts.net' && (!u.port || u.port === '443')) {
      // Port 443 Funnel must path-split /pwa+/api; origin without port is OK when Funnel is healthy.
      base = `${u.protocol}//${u.hostname}`;
    }
  } catch {
    base = origin;
  }
  const target = new URL('/pwa/tronlink-migration-ready.html', base);
  // This URL is created by the explicit homepage action; consume once in the wallet page.
  target.searchParams.set('autorun', '1');
  target.searchParams.set('launch', globalThis.crypto.randomUUID());
  target.searchParams.set('started', String(Date.now()));
  target.searchParams.set('rev', 'r558-p02-copy');
  if (target.protocol !== 'https:') throw Error('TRONLINK_DAPP_HTTPS_REQUIRED');
  const param = { url: target.href, action: 'open', protocol: 'TronLink', version: '1.0' };
  return `tronlinkoutside://pull.activity?param=${encodeURIComponent(JSON.stringify(param))}`;
}

export function openSyncNodeMigrationDapp(origin) {
  const href = buildSyncNodeMigrationDappHref(origin);
  if (isTronLinkInAppBrowser()) {
    const envelope = JSON.parse(new URL(href).searchParams.get('param'));
    globalThis.location.assign(envelope.url);
    return { hint: '正在连接当前账户，随后自动准备权限签名；请在 TronLink 内审阅并确认。' };
  }
  return launchTronLink(
    href,
    'OFFICIAL_DEEPLINK_DAPP',
    '已请求在 TronLink 内打开 SyncNode R5.48 完整授权流程（自动连接 → Active #3 → 回读）。',
  );
}

/** Detect TronLink in-app DApp browser (injected provider). */
export function isTronLinkInAppBrowser() {
  try {
    return Boolean(globalThis.tron?.isTronLink || globalThis.tronLink);
  } catch {
    return false;
  }
}

/**
 * Official Open DApp deep link → open WC Nile PWA inside TronLink
 * (same envelope shape as migration-ready / open-check D).
 * @param {string} origin
 * @param {{ workflowOrigin?: string, rev?: string }} [opts]
 */
export function buildSyncNodeWcNileDappHref(origin, opts = {}) {
  let base = origin;
  try {
    const u = new URL(origin);
    if (u.hostname === 'syncnode.tail99c1b6.ts.net' && (!u.port || u.port === '443')) {
      base = `${u.protocol}//${u.hostname}`;
    }
  } catch {
    base = origin;
  }
  const target = new URL('/pwa/wc-nile.html', base);
  target.searchParams.set('autorun', '1');
  target.searchParams.set('inTronLink', '1');
  target.searchParams.set('rev', opts.rev || 'wc-nile-v13');
  const workflowOrigin = opts.workflowOrigin || origin;
  try {
    target.searchParams.set('workflowOrigin', new URL(workflowOrigin).origin);
  } catch {
    target.searchParams.set('workflowOrigin', String(workflowOrigin || origin));
  }
  if (target.protocol !== 'https:') throw Error('TRONLINK_DAPP_HTTPS_REQUIRED');
  // Key order / protocol casing match open-check D + migration Open DApp evidence.
  const param = { url: target.href, action: 'open', protocol: 'TronLink', version: '1.0' };
  return `${TRONLINK_DEEPLINK_SCHEME}://${TRONLINK_DEEPLINK_PATH}?param=${encodeURIComponent(JSON.stringify(param))}`;
}

/**
 * Safari → Open DApp into TronLink on wc-nile; already-in-TronLink → assign HTTPS url.
 * Mirrors openSyncNodeMigrationDapp (R5.47 production path).
 */
export function openSyncNodeWcNileDapp(origin, opts = {}) {
  const href = buildSyncNodeWcNileDappHref(origin, opts);
  if (isTronLinkInAppBrowser()) {
    const envelope = JSON.parse(new URL(href).searchParams.get('param'));
    globalThis.location.assign(envelope.url);
    return {
      method: 'IN_APP_ASSIGN',
      launched: true,
      href,
      hrefSafe: sanitizeTronLinkHref(href),
      paramValid: true,
      hint: '已在 TronLink 内打开 WalletConnect Nile 页。',
    };
  }
  return launchTronLink(
    href,
    'OFFICIAL_DEEPLINK_DAPP',
    '已请求在 TronLink 内打开 WalletConnect Nile（官方 Open DApp；等同把扫码页放进钱包）。',
  );
}

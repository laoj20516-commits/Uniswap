/**
 * Shared WC session phone/desktop URL builders (orchestrate + server ensure-active).
 */

export const WC_NILE_REV = 'wc-nile-v13';
export const WC_WATCH_REV = 'wc-watch-v1';

function asOriginBase(siteOrigin) {
  return siteOrigin.endsWith('/') ? siteOrigin : `${siteOrigin}/`;
}

export function buildPhoneWcHref(siteOrigin, workflowOrigin) {
  const phone = new URL('/pwa/wc-nile.html', asOriginBase(siteOrigin));
  phone.searchParams.set('autorun', '1');
  phone.searchParams.set('workflowOrigin', new URL(workflowOrigin).origin);
  phone.searchParams.set('rev', WC_NILE_REV);
  return phone.href;
}

export function buildWatchHref(siteOrigin, workflowOrigin) {
  const watch = new URL('/pwa/wc-watch.html', asOriginBase(siteOrigin));
  watch.searchParams.set('autorun', '1');
  watch.searchParams.set('workflowOrigin', new URL(workflowOrigin).origin);
  watch.searchParams.set('rev', WC_WATCH_REV);
  return watch.href;
}

export function buildPhoneBridgeHref(siteOrigin, workflowOrigin, phoneHref) {
  const bridge = new URL('/pwa/wc-phone-bridge.html', asOriginBase(siteOrigin));
  bridge.searchParams.set('phoneHref', phoneHref);
  bridge.searchParams.set('workflowOrigin', new URL(workflowOrigin).origin);
  return bridge.href;
}

/** Optional secondary path — often fails with 外部请求错误 on current TronLink iOS. */
export function buildTronLinkOpenDappHref(phoneHref) {
  const param = { url: phoneHref, action: 'open', protocol: 'TronLink', version: '1.0' };
  return `tronlinkoutside://pull.activity?param=${encodeURIComponent(JSON.stringify(param))}`;
}

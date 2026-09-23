/**
 * Canonical local FOR widget URLs (no example.com).
 * Shared by backend FOR routes and frontend fiat-on-ramp local stubs.
 *
 * Aligns with production client redirect targets:
 * - Buy / transfer: `${UNISWAP_WEB_URL}/buy` → local `http://127.0.0.1:3000/buy`
 * - Off-ramp: `/sell` → local `http://127.0.0.1:3000/sell`
 * (see `ProviderOption` redirectUrl and backend `get*WidgetUrlLocalStub`).
 * Do not invent hash fragments — real MoonPay/Meld widgets are absolute provider URLs;
 * local stubs only need a same-origin app path `window.open` can land on.
 */

/** On-ramp / transfer stub — production closed loop uses `/buy`. */
export const DEFAULT_FOR_LOCAL_STUB_WIDGET_URL = 'http://127.0.0.1:3000/buy'

/** Off-ramp stub — production path is `/sell`. */
export const DEFAULT_FOR_LOCAL_STUB_OFFRAMP_WIDGET_URL = 'http://127.0.0.1:3000/sell'

/** @deprecated Use DEFAULT_FOR_LOCAL_STUB_WIDGET_URL */
export const FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB_WIDGET_URL =
  DEFAULT_FOR_LOCAL_STUB_WIDGET_URL

/** Resolve on-ramp/transfer widget URL from `FOR_LOCAL_STUB_WIDGET_URL` env or default. */
export function resolveForLocalStubWidgetUrl(): string {
  const fromEnv =
    typeof process !== 'undefined' && process.env?.FOR_LOCAL_STUB_WIDGET_URL
      ? String(process.env.FOR_LOCAL_STUB_WIDGET_URL).trim()
      : ''
  return fromEnv.length > 0 ? fromEnv : DEFAULT_FOR_LOCAL_STUB_WIDGET_URL
}

/**
 * Resolve off-ramp widget URL from `FOR_LOCAL_STUB_OFFRAMP_WIDGET_URL`, else derive `/sell`
 * from the on-ramp base when it ends with `/buy`, else default `/sell`.
 */
export function resolveForLocalStubOffRampWidgetUrl(): string {
  const fromEnv =
    typeof process !== 'undefined' && process.env?.FOR_LOCAL_STUB_OFFRAMP_WIDGET_URL
      ? String(process.env.FOR_LOCAL_STUB_OFFRAMP_WIDGET_URL).trim()
      : ''
  if (fromEnv.length > 0) {
    return fromEnv
  }
  const onRamp = resolveForLocalStubWidgetUrl()
  if (/\/buy\/?$/i.test(onRamp) || /\/buy[?#]/i.test(onRamp)) {
    return onRamp.replace(/\/buy(?=[/?#]|$)/i, '/sell')
  }
  return DEFAULT_FOR_LOCAL_STUB_OFFRAMP_WIDGET_URL
}

/** Backend alias for `resolveForLocalStubWidgetUrl`. */
export function getForTransferServiceProvidersLocalStubWidgetUrl(): string {
  return resolveForLocalStubWidgetUrl()
}

export function getForWidgetUrlLocalStubResponse(): { id: string; widgetUrl: string } {
  return {
    id: 'local-widget-stub',
    widgetUrl: resolveForLocalStubWidgetUrl(),
  }
}

export function getForTransferWidgetUrlLocalStubResponse(): { id: string; widgetUrl: string } {
  return {
    id: 'local-transfer-widget-stub',
    widgetUrl: resolveForLocalStubWidgetUrl(),
  }
}

export function getForOffRampWidgetUrlLocalStubResponse(): { id: string; widgetUrl: string } {
  return {
    id: 'local-offramp-widget-stub',
    widgetUrl: resolveForLocalStubOffRampWidgetUrl(),
  }
}

/**
 * E2E 查询参数：与 Landing.e2e.test.ts 一致，避免自动连钱包 / 落地页阻塞 Swap。
 */
export const E2E_EAGERLY_CONNECT_FALSE = 'eagerlyConnect=false'

/** 若 path 已含 eagerlyConnect= 则原样返回，否则追加 `eagerlyConnect=false`。 */
export function withEagerlyConnectDisabled(path: string): string {
  if (path.includes('eagerlyConnect=')) {
    return path
  }
  return path.includes('?') ? `${path}&${E2E_EAGERLY_CONNECT_FALSE}` : `${path}?${E2E_EAGERLY_CONNECT_FALSE}`
}

/** Stable en-US copy for role/text selectors (Buy, bridge, nav). */
export function withPlaywrightE2eLocale(path: string): string {
  const [pathname, search = ''] = path.split('?')
  const params = new URLSearchParams(search)
  if (!params.has('lng')) {
    params.set('lng', 'en-US')
  }
  const qs = params.toString()
  return qs ? `${pathname}?${qs}` : pathname
}

/** Default non-wallet E2E navigation: English locale + no auto-connect. */
export function withPlaywrightE2eQuery(path: string): string {
  return withPlaywrightE2eLocale(withEagerlyConnectDisabled(path))
}

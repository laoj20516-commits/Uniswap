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

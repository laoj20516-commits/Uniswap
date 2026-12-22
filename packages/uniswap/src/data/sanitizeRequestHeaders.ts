/**
 * MOB-3883：请求头中不保留人为设置的 `Origin` / `origin`，由浏览器或原生网络栈附带真实来源。
 * 用于 Apollo / axios 等合并后的 header 对象。
 */
export function stripOriginHeaders<T extends Record<string, string | undefined>>(headers: T): T {
  const out = { ...headers } as Record<string, string | undefined>
  delete out.Origin
  delete out.origin
  return out as T
}

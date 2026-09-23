/**
 * CRA webpack-dev-server `setupProxy` 与 craco 共用的纯函数（无 Express / 无浏览器 DOM）。
 */
import { trimTrailingSlash } from 'utilities/src/primitives/string'

/** JIT（如 jiti）编译时可能内联字面量 `process.env`；经 globalThis 读取以保持 Node 运行时可变 env。 */
function currentProcessEnv(): NodeJS.ProcessEnv {
  const p = globalThis.process
  return (p?.env ?? ({} as NodeJS.ProcessEnv)) as NodeJS.ProcessEnv
}

export function resolveConnectRpcV2Target(rawBackendBase: string | undefined): string {
  const raw = rawBackendBase ?? ''
  if (!/^https?:\/\//i.test(raw)) {
    return 'http://127.0.0.1:4000'
  }
  const trimmed = trimTrailingSlash(raw)
  // Prefer IPv4 loopback for the dev proxy: on Windows, `localhost` can resolve to ::1 while the
  // backend listens on IPv4 only, so connects hang until clients (e.g. Statsig) hit their timeout.
  return trimmed.replace(/^(https?:\/\/)localhost(?=:|\/|$)/i, '$1127.0.0.1')
}

/**
 * Origin 头与「浏览器应打开的 dev URL」一致：优先 REACT_APP_DOMAIN / DOMAIN；否则若后端解析为
 * 127.0.0.1（与 {@link resolveConnectRpcV2Target} 默认一致）则用 `http://127.0.0.1:{port}`。
 */
export function resolveDevBrowserOrigin(
  port: number,
  rawBackendBase: string | undefined,
  env?: NodeJS.ProcessEnv,
): string {
  const e = env ?? currentProcessEnv()
  // Match apps/web/src/setupProxy.utils.js: empty env must stay falsy (not trimTrailingSlash `'/'`).
  const fromDomain = String(e.REACT_APP_DOMAIN || e.DOMAIN || '')
    .trim()
    .replace(/\/$/, '')
  if (fromDomain) {
    return fromDomain
  }
  const backendTarget = resolveConnectRpcV2Target(rawBackendBase)
  try {
    const u = new URL(backendTarget)
    if (u.hostname === '127.0.0.1') {
      return `http://127.0.0.1:${port}`
    }
  } catch {
    // ignore invalid URL
  }
  return `http://localhost:${port}`
}

export function shouldSkipSsrMeta(value: string | undefined): boolean {
  return value === '1' || value === 'true'
}

/**
 * 与 apps/web/functions/explore/tokens|pools/[[index]].ts 一致：仅当存在 token/pool 地址（第二段 slug）时才走后端注入 meta。
 *
 * `app.use('/explore/pools', proxy)` 下 http-proxy-middleware 的 pathFilter 收到的是 **挂载点之后** 的 `req.url`。
 */
export function shouldProxyExploreSsrMetaSuffixPathname(pathname: string | undefined): boolean {
  const p = String(pathname ?? '').split('?')[0] ?? ''
  const segs = p.split('/').filter(Boolean)
  return segs.length >= 2
}

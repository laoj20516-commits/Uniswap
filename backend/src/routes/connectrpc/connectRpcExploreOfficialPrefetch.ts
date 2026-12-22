/**
 * ExploreStats / ProtocolStats / TokenRankings: optional **prefetch** of the official Uniswap
 * ConnectRPC gateway (`CONNECT_RPC_OFFICIAL_BASE_URL` + same path) before local handlers run.
 *
 * Root issue when default was always-on in dev: every request hit `interface.gateway.uniswap.org`;
 * without auth / from restricted networks that returns non-2xx → `[strict-official-shape] upstream not ok`
 * then local fixture/service — noisy and wasteful while `USE_LOCAL_ONLY=true` (LOCAL_DATA_TIER A/B).
 *
 * @see `tryProxyOfficialConnectRpcResponse` in `index.ts`
 * @see `config/env/connectrpc-official-overrides.example` — copy into gitignored `.env` + set auth.
 */
export function shouldConnectRpcExplorePrefetchOfficialGateway(): boolean {
  if (process.env.NODE_ENV === 'test') {
    return false
  }
  const raw = process.env.CONNECT_RPC_EXPLORE_FORCE_OFFICIAL
  if (raw === '0' || raw === 'false') {
    return false
  }
  if (raw === '1' || raw === 'true') {
    return true
  }
  // Implicit default: local closed loop — skip official gateway prefetch unless explicitly enabled.
  return false
}

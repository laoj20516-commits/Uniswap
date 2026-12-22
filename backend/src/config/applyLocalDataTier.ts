/**
 * 本地数据分档（LOCAL_DATA_TIER）——在读取各服务 config 前统一应用 process.env。
 *
 * 档 A：开发 / 半离线（默认开发）；本地优先且默认关闭外部回退；GetPosition 不打子图
 * 档 B：严格本地 / CI 无子图（Explore + 交易子图 + GetPosition/GetRewards 外部 API 等，见 applyTierBStrictDataSourceEnv）
 * 档 C：不在此模块写死变量；请用 .env 自行对齐生产（见 backend/docs/LOCAL_DATA_TIERS.md）
 *
 * 幂等：多次调用只生效一次。
 */

let tierApplied = false

/** 仅测试：重置幂等标志，便于多用例切换 LOCAL_DATA_TIER */
export function resetLocalDataTierEnvForTests(): void {
  tierApplied = false
}

function setEnv(key: string, value: string): void {
  process.env[key] = value
}

/** 本地优先时关闭外部网络回退，避免慢外部依赖拖慢主路径（quote / token / protection）。 */
function applyNoExternalFallbackEnv(): void {
  setEnv('TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED', 'false')
  setEnv('INTERFACE_DATA_API_FORWARD_ENABLED', 'false')
  setEnv('PROTECTION_EXTERNAL_API_ENABLED', 'false')
  setEnv('FEEDATA_EXTERNAL_API_ENABLED', 'false')
  // Classic quote gasEstimates: local pipeline uses quote fields + Infura/local gas (no Anvil getFeeData).
  setEnv('QUOTE_ATTACH_GAS_ESTIMATES', 'true')
  // tokenProjects: skip official GraphQL gateway (18s+ timeouts); use local JSON + logo pipeline.
  setEnv('TOKEN_PROJECTS_UPSTREAM_ENABLED', 'false')
  // Explore ConnectRPC: skip official-gateway prefetch; local fixture/service is authoritative (tier A/B).
  setEnv('CONNECT_RPC_EXPLORE_FORCE_OFFICIAL', '0')
}

function applyLocalStatsigRouterEnv(): void {
  if (!process.env.STATSIG_PROXY_URL_OVERRIDE?.trim()) {
    setEnv('STATSIG_PROXY_URL_OVERRIDE', '/v1/statsig-proxy')
  }
  if (!process.env.REACT_APP_STATSIG_PROXY_URL_OVERRIDE?.trim()) {
    setEnv(
      'REACT_APP_STATSIG_PROXY_URL_OVERRIDE',
      process.env.STATSIG_PROXY_URL_OVERRIDE ?? '/v1/statsig-proxy',
    )
  }
  if (!process.env.GATING_USE_LOCAL?.trim()) {
    setEnv('GATING_USE_LOCAL', '1')
  }
  if (!process.env.REACT_APP_GATING_USE_LOCAL?.trim()) {
    setEnv('REACT_APP_GATING_USE_LOCAL', process.env.GATING_USE_LOCAL ?? '1')
  }
}

/**
 * 在 dotenv 加载 `.env.defaults` 之后调用。也可由 `isLocalDataOnlyMode` / `loadExploreStatsConfig` 首次触发。
 */
export function ensureLocalDataTierEnvApplied(): void {
  if (tierApplied) {
    return
  }
  tierApplied = true

  const raw = process.env.LOCAL_DATA_TIER?.trim()
  if (!raw) {
    return
  }

  const tier = raw.toUpperCase()

  if (tier === 'C') {
    if (process.env.NODE_ENV !== 'test') {
      // eslint-disable-next-line no-console
      console.debug(
        '[localDataTier] LOCAL_DATA_TIER=C: no automatic env overrides (use production-aligned .env manually)',
      )
    }
    return
  }

  if (tier === 'A') {
    setEnv('USE_LOCAL_ONLY', 'true')
    applyNoExternalFallbackEnv()
    applyLocalStatsigRouterEnv()
    setEnv('EXPLORE_STATS_FETCH_PRICE_HISTORY_FROM_GRAPHQL', 'true')
    setEnv('EXPLORE_STATS_INCLUDE_BOOSTED_APR', 'true')
    setEnv('GET_POSITION_USE_SUBGRAPH', 'false')
    if (process.env.NODE_ENV !== 'test') {
      // eslint-disable-next-line no-console
      console.debug(
        '[localDataTier] LOCAL_DATA_TIER=A: USE_LOCAL_ONLY=true, 外部回退默认关闭(TOKEN_MARKET/INTERFACE_FORWARD/PROTECTION/FEEDATA), QUOTE_ATTACH_GAS_ESTIMATES=true(本地 gas 管道), EXPLORE_STATS_FETCH_PRICE_HISTORY_FROM_GRAPHQL=true, EXPLORE_STATS_INCLUDE_BOOSTED_APR=true, GET_POSITION_USE_SUBGRAPH=false',
      )
    }
    return
  }

  if (tier === 'B') {
    applyTierBStrictDataSourceEnv()
    applyLocalStatsigRouterEnv()
    if (process.env.NODE_ENV !== 'test') {
      // eslint-disable-next-line no-console
      console.debug(
        '[localDataTier] LOCAL_DATA_TIER=B: USE_LOCAL_ONLY=true, Explore 关 GraphQL 价格回退与 Boosted APR' +
          (parseTierBSkipPriceHistory() ? ', EXPLORE_STATS_INCLUDE_PRICE_HISTORY=false' : '') +
          '; TRANSACTIONS_USE_SUBGRAPH=false; GetPosition/GetRewards 关外部 API 与子图',
      )
    }
    return
  }

  if (process.env.NODE_ENV !== 'test') {
    // eslint-disable-next-line no-console
    console.warn(
      `[localDataTier] Unknown LOCAL_DATA_TIER=${raw} (expected A, B, or C); skipping tier overrides`,
    )
  }
}

function parseTierBSkipPriceHistory(): boolean {
  const v = process.env.LOCAL_DATA_TIER_B_SKIP_PRICE_HISTORY
  if (v === undefined || v === '') {
    return false
  }
  return (
    v === '1' || v.toLowerCase() === 'true' || v.toLowerCase() === 'yes' || v.toLowerCase() === 'on'
  )
}

/**
 * 档 B：除 Explore / USE_LOCAL_ONLY 外，统一关闭「未挂钩 isLocalDataOnlyMode()」的子图与外部 API 开关。
 * 与 transactionsConfig、getPositionConfig、getRewardsConfig 中的 env 名一致。
 */
function applyTierBStrictDataSourceEnv(): void {
  setEnv('USE_LOCAL_ONLY', 'true')
  applyNoExternalFallbackEnv()
  setEnv('EXPLORE_STATS_FETCH_PRICE_HISTORY_FROM_GRAPHQL', 'false')
  setEnv('EXPLORE_STATS_INCLUDE_BOOSTED_APR', 'false')
  if (parseTierBSkipPriceHistory()) {
    setEnv('EXPLORE_STATS_INCLUDE_PRICE_HISTORY', 'false')
  }

  setEnv('TRANSACTIONS_USE_SUBGRAPH', 'false')

  setEnv('GET_POSITION_USE_SUBGRAPH', 'false')
  setEnv('GET_POSITION_USE_EXTERNAL_API', 'false')
  setEnv('GET_POSITION_API_ENABLED', 'false')

  setEnv('GET_REWARDS_USE_EXTERNAL_API', 'false')
  setEnv('GET_REWARDS_API_ENABLED', 'false')
}

/**
 * 供 `index.ts` 在 dotenv 之后显式调用（与 ensure 幂等，重复调用安全）。
 */
export function applyLocalDataTierFromEnv(): void {
  ensureLocalDataTierEnvApplied()
}

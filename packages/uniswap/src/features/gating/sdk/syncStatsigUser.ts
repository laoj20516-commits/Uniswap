import { uniswapUrls } from 'uniswap/src/constants/urls'
import { getStatsigEnvName } from 'uniswap/src/features/gating/getStatsigEnvName'
import { fetchLocalStatsigInitialize } from 'uniswap/src/features/gating/sdk/fetchLocalStatsigInitialize'
import { serializeStatsigInitializeBootstrapJson } from 'uniswap/src/features/gating/sdk/serializeStatsigInitializeBootstrapJson'
import type { StatsigClient, StatsigUser } from 'uniswap/src/features/gating/sdk/statsig'
import { isLocalStatsigBackendMode } from 'utilities/src/environment/statsigGatingEnv'
import { getLogger } from 'utilities/src/logger/logger'

type SyncStatsigUserClient = Pick<StatsigClient, 'dataAdapter' | 'updateUserAsync' | 'updateUserSync'>

export type SyncStatsigUserInput = {
  client: SyncStatsigUserClient
  user: StatsigUser
  signal?: AbortSignal
  proxyUrl?: string
}

export function withLocalStatsigTier(user: StatsigUser): StatsigUser {
  return { ...user, statsigEnvironment: { tier: getStatsigEnvName() } } as StatsigUser
}

/**
 * Switches the evaluated Statsig user (e.g. on wallet connect).
 *
 * The local-backend client is bootstrapped with all network traffic disabled, so `updateUserAsync`
 * alone finds no values for a new user and every gate falls back to `false`. In that mode the new
 * user's values are fetched from the local initialize endpoint and bootstrapped before switching;
 * on failure the previous user's values stay active.
 */
export async function syncStatsigUser({
  client,
  user,
  signal,
  proxyUrl = uniswapUrls.statsigProxyUrl,
}: SyncStatsigUserInput): Promise<void> {
  if (!proxyUrl || !isLocalStatsigBackendMode(proxyUrl)) {
    await client.updateUserAsync(user)
    return
  }

  const userWithTier = withLocalStatsigTier(user)
  try {
    const initializeResponse = await fetchLocalStatsigInitialize({
      proxyUrl,
      user: userWithTier,
      ...(signal ? { signal } : {}),
    })
    if (signal?.aborted) {
      return
    }
    client.dataAdapter.setData(serializeStatsigInitializeBootstrapJson(userWithTier, initializeResponse))
    client.updateUserSync(userWithTier)
  } catch (error: unknown) {
    if (signal?.aborted) {
      return
    }
    getLogger().error(error, {
      tags: { file: 'syncStatsigUser', function: 'syncStatsigUser' },
      extra: { proxyUrl },
    })
  }
}

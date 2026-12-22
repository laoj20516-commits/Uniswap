import type { StatsigInitializePayload } from 'uniswap/src/features/gating/sdk/serializeStatsigInitializeBootstrapJson'
import type { StatsigUser } from 'uniswap/src/features/gating/sdk/statsigJestReactBindings'

export type FetchLocalStatsigInitializeInput = {
  proxyUrl: string
  user: StatsigUser
  hash?: string
  signal?: AbortSignal
}

/**
 * Single `POST …/initialize` against the local backend (`/v1/statsig-proxy` or `/api/gating`).
 * Used by {@link LocalBootstrappedStatsigInit} — same contract as the official Statsig JS client.
 */
export async function fetchLocalStatsigInitialize(
  input: FetchLocalStatsigInitializeInput,
): Promise<StatsigInitializePayload> {
  const base = input.proxyUrl.replace(/\/$/, '')
  const url = `${base}/initialize`
  const body = {
    user: input.user,
    hash: input.hash ?? 'djb2',
    deltasResponseRequested: false,
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: input.signal ?? null,
  })

  if (!response.ok) {
    throw new Error(`Local Statsig initialize failed: ${response.status} ${response.statusText}`)
  }

  return (await response.json()) as StatsigInitializePayload
}

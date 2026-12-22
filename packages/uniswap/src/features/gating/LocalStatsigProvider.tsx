import { type ReactNode } from 'react'
import type { StatsigUser } from 'uniswap/src/features/gating/sdk/statsig'
import { StatsigProviderWrapper } from 'uniswap/src/features/gating/StatsigProviderWrapper'

/**
 * Thin alias around {@link StatsigProviderWrapper} for local/dev trees (Storybook, isolated screens).
 *
 * Behavior matches the app root {@link StatsigProviderWrapper}: when `isLocalStatsigBackendMode` is true,
 * one `POST …/initialize` bootstraps a local client ({@link LocalBootstrappedStatsigInit}); otherwise the
 * official Statsig JS SDK talks to your proxy URL.
 *
 * Jest unit tests typically omit this wrapper and rely on noop/mocks; for RTL with **real** gate hooks
 * and no network, use {@link StatsigTestProvider} (`uniswap/src/features/gating/StatsigTestProvider`).
 * Use `LocalStatsigProvider` only when the bundler can reach a running backend (or a dev proxy).
 */
export function LocalStatsigProvider({
  children,
  user = { userID: 'local-dev' },
}: {
  children: ReactNode
  user?: StatsigUser
}): ReactNode {
  return <StatsigProviderWrapper user={user}>{children}</StatsigProviderWrapper>
}

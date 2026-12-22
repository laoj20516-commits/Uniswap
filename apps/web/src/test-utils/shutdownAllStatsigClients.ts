type StatsigClientLike = { shutdown?: () => Promise<void> }

/**
 * Best-effort shutdown of every Statsig client on the global store.
 *
 * **Not** wired in `setupTests` global `afterEach`: calling `shutdown()` can trigger SDK flushes that
 * hit jsdom XHR/CORS (`Cross origin http://localhost forbidden`) under `jest-fail-on-console`.
 * Prefer `StatsigTestProvider`’s unmount `shutdown()` + `installStatsigNock` teardown.
 *
 * Use this only in narrow `afterAll` blocks when you create Statsig clients outside RTL unmount paths.
 */
export async function shutdownAllStatsigClients(): Promise<void> {
  try {
    // Internal Statsig global — not part of the stable public API; only used in Jest teardown.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { _getStatsigGlobal } = require('@statsig/client-core') as {
      _getStatsigGlobal: () => { instances?: Record<string, StatsigClientLike | undefined> }
    }
    const instances = _getStatsigGlobal().instances
    if (!instances) {
      return
    }
    await Promise.all(
      Object.values(instances).map((client) => {
        const shutdown = client?.shutdown
        return shutdown ? shutdown.call(client) : Promise.resolve()
      }),
    )
  } catch {
    // Package not loaded or API shape mismatch — ignore in non-Statsig suites.
  }
}

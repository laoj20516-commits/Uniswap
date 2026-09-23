type BootstrappedStatsigClient = ReturnType<
  typeof import('uniswap/src/features/gating/sdk/createBootstrappedStatsigClient').createBootstrappedStatsigClient
>

const clientsByInstanceKey = new Map<string, BootstrappedStatsigClient>()

export function getCachedBootstrappedStatsigClient(
  instanceKey: string,
): BootstrappedStatsigClient | undefined {
  return clientsByInstanceKey.get(instanceKey)
}

export function setCachedBootstrappedStatsigClient(
  instanceKey: string,
  client: BootstrappedStatsigClient,
): void {
  clientsByInstanceKey.set(instanceKey, client)
}

export function deleteCachedBootstrappedStatsigClient(instanceKey: string): void {
  clientsByInstanceKey.delete(instanceKey)
}

export function getCachedBootstrappedStatsigClientKeys(): string[] {
  return [...clientsByInstanceKey.keys()]
}

/** @internal test-only introspection */
export function getCachedBootstrappedStatsigClientCount(): number {
  return clientsByInstanceKey.size
}

/** Caller (Jest global teardown) wraps in `act` while StatsigTestProvider is still mounted. */
export async function resetBootstrappedStatsigClients(): Promise<void> {
  const clients = [...clientsByInstanceKey.values()]
  clientsByInstanceKey.clear()

  await Promise.all(
    clients.map(async (client) => {
      try {
        await client.shutdown()
      } catch {
        // ignore shutdown errors during Jest teardown
      }
    }),
  )
}

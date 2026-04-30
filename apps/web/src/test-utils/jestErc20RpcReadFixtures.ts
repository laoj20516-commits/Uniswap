/**
 * Per-test registry for JSON-RPC `eth_call` reads that {@link jestLocalhostApiNocks} can satisfy
 * without mocking `wagmi` / `useReadContracts`.
 *
 * Cleared in {@link setupTests.core} `afterEach` to avoid cross-test leakage.
 */
const symbolFixtures = new Map<string, string>()

function fixtureKey(chainId: number, tokenAddress: string): string {
  return `${chainId}:${tokenAddress.toLowerCase()}`
}

export function registerJestErc20SymbolReadFixture(chainId: number, tokenAddress: string, symbol: string): void {
  symbolFixtures.set(fixtureKey(chainId, tokenAddress), symbol)
}

export function getJestErc20SymbolReadFixture(chainId: number, tokenAddress: string): string | undefined {
  return symbolFixtures.get(fixtureKey(chainId, tokenAddress))
}

export function clearJestErc20SymbolReadFixtures(): void {
  symbolFixtures.clear()
}

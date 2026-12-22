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

export function listJestErc20SymbolReadFixturesInCalldata(
  chainId: number,
  calldata: string,
): { address: string; symbol: string }[] {
  const lowerCalldata = calldata.toLowerCase()
  const matches: { address: string; symbol: string }[] = []

  for (const [key, symbol] of symbolFixtures.entries()) {
    const [fixtureChainId, address] = key.split(':')
    if (Number(fixtureChainId) !== chainId) {
      continue
    }
    const addressBody = address.startsWith('0x') ? address.slice(2) : address
    if (lowerCalldata.includes(addressBody) || lowerCalldata.includes(address)) {
      matches.push({ address, symbol })
    }
  }

  return matches
}

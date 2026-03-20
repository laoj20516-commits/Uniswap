/**
 * Test stub for tokenInfoFromRpcLoader (uses import.meta, not supported in ts-jest with current tsconfig).
 */
export type TokenInfoFromRpc = { decimals: number; symbol: string; name: string }

export function getTokenInfoFromRpcFile(_chainId: number, _address: string): TokenInfoFromRpc | null {
  return null
}

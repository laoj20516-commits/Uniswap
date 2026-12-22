declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
  toBeNull: () => void
}

import { getSolanaNativeBalanceLamports } from './solanaService.js'

describe('getSolanaNativeBalanceLamports', () => {
  it('should return null for EVM-style owner (multi-chain portfolio uses same 0x address)', async () => {
    const lamports = await getSolanaNativeBalanceLamports('0x5E2fc6469A748218E2526A5090b5eAD013C794A3')
    expect(lamports).toBeNull()
  })

  it('should return null for empty or invalid Base58', async () => {
    expect(await getSolanaNativeBalanceLamports('')).toBeNull()
    expect(await getSolanaNativeBalanceLamports('not-a-solana-key!!!')).toBeNull()
  })
})

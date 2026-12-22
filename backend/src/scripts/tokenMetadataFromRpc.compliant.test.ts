import { describe, expect, it } from '@jest/globals'
import { classifyTokenInfoFieldReject } from './tokenInfoConsolidateValidation.js'
import { resolveCompliantOfficialTokenMetadata } from './tokenMetadataFromRpc.js'

describe('resolveCompliantOfficialTokenMetadata', () => {
  it('should return tokenlist metadata only when it passes consolidate field rules', () => {
    const usdc = resolveCompliantOfficialTokenMetadata(
      1,
      '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    )
    expect(usdc).toBeDefined()
    expect(classifyTokenInfoFieldReject(usdc!.name, usdc!.symbol)).toBeNull()
  })

  it('should not return on-chain-only metadata that fails consolidate rules', () => {
    const scam = resolveCompliantOfficialTokenMetadata(
      137,
      '0x0b221dc76ac3fa610e15ea83b36da3e6a7154be8',
    )
    expect(scam).toBeUndefined()
  })
})

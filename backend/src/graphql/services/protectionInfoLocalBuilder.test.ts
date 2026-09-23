import { describe, expect, it } from '@jest/globals'
import type { ContractInput } from '../../types/graphql.inputs.js'
import { Chain, ProtectionResult } from '../../types/graphql.js'
import {
  buildProtectionInfoFromLocalSources,
  feeDataToBlockaidFees,
  officialBenignDefaultBlockaidFees,
  shouldResolveTokenProjectsNestedProtectionInfo,
  tokenMatchesTokenProjectsProtectionContract,
} from './protectionInfoLocalBuilder.js'

const MAINNET_USDC = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const POLYGON_USDC = '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359'

const QUICK_CONTRACTS: ContractInput[] = [
  { chain: Chain.Ethereum, address: undefined },
  { chain: Chain.Ethereum, address: MAINNET_USDC },
]

describe('tokenMatchesTokenProjectsProtectionContract', () => {
  it('should match explicit mainnet contract address on same chain', () => {
    expect(
      tokenMatchesTokenProjectsProtectionContract(QUICK_CONTRACTS, Chain.Ethereum, MAINNET_USDC),
    ).toBe(true)
  })

  it('should not match native-only contracts', () => {
    expect(tokenMatchesTokenProjectsProtectionContract(QUICK_CONTRACTS, Chain.Ethereum, null)).toBe(
      false,
    )
  })

  it('should not match bridged token on another chain', () => {
    expect(
      tokenMatchesTokenProjectsProtectionContract(QUICK_CONTRACTS, Chain.Polygon, POLYGON_USDC),
    ).toBe(false)
  })
})

describe('shouldResolveTokenProjectsNestedProtectionInfo', () => {
  it('should allow nested protection for popular fallback when contracts is empty', () => {
    expect(shouldResolveTokenProjectsNestedProtectionInfo([], Chain.Ethereum, MAINNET_USDC)).toBe(
      true,
    )
  })

  it('should not allow nested protection for empty address on empty contracts', () => {
    expect(shouldResolveTokenProjectsNestedProtectionInfo([], Chain.Ethereum, null)).toBe(false)
  })
})

describe('buildProtectionInfoFromLocalSources', () => {
  it('should return BENIGN + official default blockaidFees for verified project without local protectionInfo', () => {
    const info = buildProtectionInfoFromLocalSources({
      chain: Chain.Ethereum,
      address: '0x0000000000000000000000000000000000000001',
      safetyLevel: 'VERIFIED',
      feeData: null,
      localProtectionInfo: null,
    })
    expect(info?.result).toBe(ProtectionResult.Benign)
    expect(info?.attackTypes).toEqual([])
    expect(info?.blockaidFees).toEqual(officialBenignDefaultBlockaidFees(Chain.Ethereum))
  })

  it('should resolve mainnet WETH from stored local or official reference as BENIGN', () => {
    const info = buildProtectionInfoFromLocalSources({
      chain: Chain.Ethereum,
      address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
    })
    expect(info?.result).toBe(ProtectionResult.Benign)
    expect(info?.blockaidFees?.buy).toBeDefined()
  })

  it('should convert feeData bps to blockaidFees ratios', () => {
    const fees = feeDataToBlockaidFees({
      buyFeeBps: '100',
      sellFeeBps: '50',
      feeTakenOnTransfer: false,
    })
    expect(fees).toEqual({ buy: 0.01, sell: 0.005, transfer: 0 })
  })
})

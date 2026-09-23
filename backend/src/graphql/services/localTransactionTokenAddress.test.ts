import { describe, expect, it } from '@jest/globals'
import { Chain } from '../../types/graphql.js'
import {
  buildPersistedLocalTransactionTokenLeg,
  getKnownStablecoinAddressesForSymbol,
  localTransactionTokenMatchesQueryAddress,
  normalizeLocalTransactionDataSourceRow,
  normalizePersistedLocalTransactionTokenAddress,
  resolveLocalTransactionTokenAddressForChain,
  resolveSubgraphPoolTokenAddressForChain,
} from './localTransactionTokenAddress.js'

const ARBITRUM_USDC = '0xaf88d065e77c8cc2239327c5edb3a432268e5831'
const BASE_USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913'

describe('localTransactionTokenAddress', () => {
  it('should remap Base USDC address to Arbitrum USDC when symbol is USDC on ARBITRUM', () => {
    const token = {
      id: BASE_USDC,
      address: BASE_USDC,
      symbol: 'USDC',
    }

    expect(resolveLocalTransactionTokenAddressForChain(Chain.Arbitrum, token)).toBe(ARBITRUM_USDC)
    expect(localTransactionTokenMatchesQueryAddress(Chain.Arbitrum, token, ARBITRUM_USDC)).toBe(
      true,
    )
  })

  it('should keep non-stablecoin addresses unchanged', () => {
    const weth = '0x4200000000000000000000000000000000000006'
    const token = { address: weth, symbol: 'WETH' }

    expect(resolveLocalTransactionTokenAddressForChain(Chain.Arbitrum, token)).toBe(weth)
  })

  it('should include Base and Arbitrum USDC in known USDC deployments', () => {
    const known = getKnownStablecoinAddressesForSymbol('USDC')
    expect(known.has(BASE_USDC)).toBe(true)
    expect(known.has(ARBITRUM_USDC)).toBe(true)
  })

  it('should remap subgraph pool token id to canonical chain address', () => {
    expect(
      resolveSubgraphPoolTokenAddressForChain(Chain.Arbitrum, {
        id: BASE_USDC,
        symbol: 'USDC',
      }),
    ).toBe(ARBITRUM_USDC)
  })

  it('should build persisted token leg with chainId-prefixed id', () => {
    const token = { id: BASE_USDC, address: BASE_USDC, symbol: 'USDC', decimals: 6 }
    const normalized = normalizePersistedLocalTransactionTokenAddress(
      Chain.Arbitrum,
      BASE_USDC,
      'USDC',
    )
    const leg = buildPersistedLocalTransactionTokenLeg(Chain.Arbitrum, 42161, token, normalized)

    expect(normalized).toBe(ARBITRUM_USDC)
    expect(leg.id).toBe(`42161:${ARBITRUM_USDC}`)
    expect(leg.address).toBe(ARBITRUM_USDC)
    expect(leg.symbol).toBe('USDC')
  })

  it('should normalize stale Base USDC on an existing Arbitrum local row', () => {
    const row = normalizeLocalTransactionDataSourceRow({
      id: 'tx-1',
      hash: '0xabc',
      chain: Chain.Arbitrum,
      chainId: 42161,
      protocolVersion: 'V4',
      type: 'SWAP',
      timestamp: 1,
      token0: {
        id: BASE_USDC,
        address: BASE_USDC,
        symbol: 'USDC',
      },
      token1: {
        id: '0xweth',
        address: '0x4200000000000000000000000000000000000006',
        symbol: 'WETH',
      },
    })

    expect(row.token0?.address).toBe(ARBITRUM_USDC)
    expect(row.token0?.id).toBe(`42161:${ARBITRUM_USDC}`)
  })
})

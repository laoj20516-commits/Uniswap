import { BigNumber } from '@ethersproject/bignumber'
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import { Chain } from '../../types/chain.js'
import { TokenStandard } from '../../types/graphql.js'
import {
  buildErc20FallbackBalanceRow,
  getPortfolioErc20ProbeCandidates,
  probeErc20BalancesForChain,
} from './portfolioOnChainErc20BalanceFallback.js'

describe('portfolioOnChainErc20BalanceFallback', () => {
  it('should include Avalanche USDC and skip native AVAX placeholder', () => {
    const candidates = getPortfolioErc20ProbeCandidates(Chain.Avalanche)
    expect(candidates.length).toBeGreaterThan(0)
    const addresses = candidates.map((c) => c.address.toLowerCase())
    expect(addresses).toContain('0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e')
    expect(addresses.some((a) => a === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee')).toBe(false)
  })

  it('should return empty probe list for Solana', () => {
    expect(getPortfolioErc20ProbeCandidates(Chain.Solana)).toEqual([])
  })

  it('should build ERC-20 row with quantity and USD denominatedValue for Avalanche USDC', async () => {
    // USDC.e is 6 decimals; 1e6 raw = 1 USDC. Stablecoin peg → $1.
    const row = await buildErc20FallbackBalanceRow({
      chainId: 43114,
      chain: Chain.Avalanche,
      ownerAddress: '0x5E2fc6469A748218E2526A5090b5eAD013C794A3',
      tokenAddress: '0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e',
      symbolKey: 'USDC_AVALANCHE',
      rawBalance: BigNumber.from('1000000'),
      logContext: { test: true },
    })
    expect(row).not.toBeNull()
    expect(row?.token.standard).toBe(TokenStandard.Erc20)
    expect(row?.token.address).toBe('0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e')
    expect(parseFloat(String(row?.quantity))).toBe(1)
    expect(row?.denominatedValue?.value).toBe(1)
  })

  it('should return null row when raw balance is zero', async () => {
    const row = await buildErc20FallbackBalanceRow({
      chainId: 1,
      chain: Chain.Ethereum,
      ownerAddress: '0x5E2fc6469A748218E2526A5090b5eAD013C794A3',
      tokenAddress: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      symbolKey: 'USDC',
      rawBalance: BigNumber.from(0),
      logContext: {},
    })
    expect(row).toBeNull()
  })
})

describe('probeErc20BalancesForChain', () => {
  const prevFork = process.env.REACT_APP_LOCAL_ANVIL_FORK
  const prevExclusive = process.env.RPC_LOCAL_NODE_EXCLUSIVE

  beforeEach(() => {
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    process.env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    delete process.env.REACT_APP_LOCAL_ANVIL_RPC_43114
  })

  afterEach(() => {
    if (prevFork === undefined) {
      delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    } else {
      process.env.REACT_APP_LOCAL_ANVIL_FORK = prevFork
    }
    if (prevExclusive === undefined) {
      delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    } else {
      process.env.RPC_LOCAL_NODE_EXCLUSIVE = prevExclusive
    }
  })

  it('should skip remote ERC-20 multicall in exclusive Anvil mode without Avalanche pin', async () => {
    const rows = await probeErc20BalancesForChain({
      chainId: 43114,
      ownerAddress: '0x5E2fc6469A748218E2526A5090b5eAD013C794A3',
      logContext: {},
      timeoutMs: 500,
    })
    expect(rows).toEqual([])
  })
})

describe('getPortfolioErc20ProbeCandidates mainnet set', () => {
  it('should include useBestToken-style commons on Ethereum', () => {
    const candidates = getPortfolioErc20ProbeCandidates(Chain.Ethereum)
    const addresses = new Set(candidates.map((c) => c.address.toLowerCase()))
    expect(addresses.has('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')).toBe(true) // USDC
    expect(addresses.has('0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2')).toBe(true) // WETH
    expect(addresses.has('0x1f9840a85d5af5bf1d1762f925bdaddc4201f984')).toBe(true) // UNI
  })
})

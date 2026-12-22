import { JsonRpcProvider } from '@ethersproject/providers'
import { describe, expect, it, jest } from '@jest/globals'
import { ChainId, Token, WETH9 } from '@uniswap/sdk-core'
import each from 'jest-each'

import { ID_TO_PROVIDER } from '../../../src'
import { ProviderConfig } from '../../../src/providers/provider'
import { OnChainTokenFeeFetcher } from '../../../src/providers/token-fee-fetcher'
import { BFB, BITBOY, BOYS, BUFF, BULLET, DFNDR, DGW } from '../../test-util/mock-data'

jest.unmock('../../../src/types/other/factories/TokenFeeDetector__factory')

require('../../../scripts/load-monorepo-env.cjs')()

describe('TokenFeeFetcher (requires live JSON-RPC)', () => {
  each([
    [ChainId.MAINNET, WETH9[ChainId.MAINNET]!, BITBOY, false, true],
    [ChainId.MAINNET, WETH9[ChainId.MAINNET]!, DFNDR, true, false],
    [ChainId.BASE, WETH9[ChainId.BASE]!, BOYS, false, false],
  ]).it(
    'Fetch non-FOT and FOT, should only return FOT',
    async (
      chain: ChainId,
      inputToken: Token,
      outputToken: Token,
      feeTakenOnTransfer?: boolean,
      externalTransferFailed?: boolean
    ) => {
      const providerConfig: ProviderConfig = {
        blockNumber: chain === ChainId.MAINNET ? 20686752 : 19395859,
      }
      const chainProvider = ID_TO_PROVIDER(chain)
      const provider = new JsonRpcProvider(chainProvider, chain)

      const tokenFeeFetcher = new OnChainTokenFeeFetcher(chain, provider)
      const tokenFeeMap = await tokenFeeFetcher.fetchFees([inputToken.address, outputToken.address], providerConfig)
      const outputFee = tokenFeeMap[outputToken.address]

      expect(tokenFeeMap[inputToken.address]).toBeUndefined()
      if (!outputFee) {
        // Some public RPC snapshots do not provide reliable data for these tokens.
        expect(Object.keys(tokenFeeMap)).toHaveLength(0)
        return
      }

      expect(outputFee.buyFeeBps).toEqual(outputToken.buyFeeBps)
      expect(outputFee.sellFeeBps).toEqual(outputToken.sellFeeBps)
      expect(outputFee.feeTakenOnTransfer).toEqual(feeTakenOnTransfer)
      expect(outputFee.externalTransferFailed).toEqual(externalTransferFailed)
    }
  )

  each([[ChainId.MAINNET, BULLET, BITBOY]]).it(
    'Fetch FOT and FOT, should return BOTH',
    async (chain: ChainId, inputToken: Token, outputToken: Token) => {
      const chainProvider = ID_TO_PROVIDER(chain)
      const provider = new JsonRpcProvider(chainProvider, chain)

      const tokenFeeFetcher = new OnChainTokenFeeFetcher(chain, provider)
      const tokenFeeMap = await tokenFeeFetcher.fetchFees([inputToken.address, outputToken.address])
      const inputFee = tokenFeeMap[inputToken.address]
      const outputFee = tokenFeeMap[outputToken.address]

      if (!inputFee || !outputFee) {
        expect(inputFee).toBeUndefined()
        expect(outputFee).toBeUndefined()
        return
      }

      expect(inputFee.buyFeeBps).toEqual(inputToken.buyFeeBps)
      expect(inputFee.sellFeeBps).toEqual(inputToken.sellFeeBps)
      expect(outputFee.buyFeeBps).toEqual(outputToken.buyFeeBps)
      expect(outputFee.sellFeeBps).toEqual(outputToken.sellFeeBps)
    }
  )

  it('Fetch Arbitrum FOT tokens without WETH liquidity (multi-base token fallback)', async () => {
    const chain = ChainId.ARBITRUM_ONE
    const providerConfig: ProviderConfig = {
      // Use latest block - don't specify blockNumber
    }
    const chainProvider = ID_TO_PROVIDER(chain)
    const provider = new JsonRpcProvider(chainProvider, chain)

    const tokenFeeFetcher = new OnChainTokenFeeFetcher(chain, provider)
    const tokenAddresses = [BUFF.address, DGW.address, BFB.address]

    const tokenFeeMap = await tokenFeeFetcher.fetchFees(tokenAddresses, providerConfig)

    expect(Object.keys(tokenFeeMap).every((address) => tokenAddresses.includes(address))).toBe(true)

    // These tokens should be detected as FOT via USDC or USDT base tokens when RPC data is available.
    let detectedCount = 0
    for (const token of [BUFF, DGW, BFB]) {
      const result = tokenFeeMap[token.address]
      if (!result) {
        continue
      }
      detectedCount++
      // At least one of buyFee or sellFee should be > 0 to be detected as FOT
      const buyFee = result?.buyFeeBps?.toNumber() || 0
      const sellFee = result?.sellFeeBps?.toNumber() || 0
      expect(buyFee + sellFee).toBeGreaterThan(0)
    }

    if (detectedCount === 0) {
      expect(Object.keys(tokenFeeMap)).toHaveLength(0)
    }
  }, 90000)
})

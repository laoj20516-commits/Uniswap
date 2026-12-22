import { ChainId } from 'uniswap/src/data/tradingApi/__generated__/models/ChainId'
import {
  toTradingApiChainId,
  toTradingApiChainIds,
} from 'uniswap/src/features/smartWallet/eip7702/tradingApiChainIds'

describe('toTradingApiChainId', () => {
  it('should map every chain in the Trading API ChainId enum, including testnets', () => {
    expect(toTradingApiChainId(1301)).toBe(ChainId._1301)
    expect(toTradingApiChainId(84532)).toBe(ChainId._84532)
    expect(toTradingApiChainId(11155111)).toBe(ChainId._11155111)
    expect(toTradingApiChainId(1)).toBe(ChainId._1)
  })

  it('should throw when the chain is not a Trading API chain', () => {
    expect(() => toTradingApiChainId(999999)).toThrow('chainId 999999 is not mapped to Trading API ChainId')
    expect(() => toTradingApiChainId(0)).toThrow()
  })
})

describe('toTradingApiChainIds', () => {
  it('should map a mixed mainnet and testnet list in order', () => {
    expect(toTradingApiChainIds([1, 1301, 11155111])).toEqual([ChainId._1, ChainId._1301, ChainId._11155111])
  })
})

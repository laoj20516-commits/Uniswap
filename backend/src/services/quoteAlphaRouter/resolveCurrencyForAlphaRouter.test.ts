import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { isToken } from '@laotl5342/sdk-core'
import { Chain } from '../../types/chain.js'
import { resolveCurrencyForAlphaRouter } from './resolveCurrencyForAlphaRouter.js'

type TokenInfoResult = { decimals: number; symbol: string; name: string }

const getTokenInfoMock = jest.fn<(token: string, chainId: number) => Promise<TokenInfoResult>>()

jest.mock('../quoteService.blockchain.js', () => ({
  getTokenInfo: (token: string, chainId: number) => getTokenInfoMock(token, chainId),
}))

const WBTC_MAINNET = '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599'
const USDC_MAINNET = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
/** 非 ERC20_ADDRESSES 表内地址，触发 RPC 路径 */
const ONEINCH_MAINNET = '0x111111111117dc0aa78b770fa6a738034120c302'
const UNKNOWN_ERC20 = '0x1111111111111111111111111111111111111111'

describe('resolveCurrencyForAlphaRouter', () => {
  beforeEach(() => {
    getTokenInfoMock.mockReset()
    getTokenInfoMock.mockResolvedValue({ decimals: 6, symbol: 'UNK', name: 'Unknown Token' })
  })

  it('should return native currency without calling getTokenInfo', async () => {
    const currency = await resolveCurrencyForAlphaRouter(Chain.Ethereum, '0x0000000000000000000000000000000000000000')
    expect(currency).not.toBeNull()
    expect(getTokenInfoMock).not.toHaveBeenCalled()
  })

  it('should return WBTC with 8 decimals from resolver without calling getTokenInfo', async () => {
    const currency = await resolveCurrencyForAlphaRouter(Chain.Ethereum, WBTC_MAINNET)
    expect(currency).not.toBeNull()
    expect(currency && isToken(currency)).toBe(true)
    if (currency && isToken(currency)) {
      expect(currency.decimals).toBe(8)
      expect(currency.symbol).toBe('WBTC')
    }
    expect(getTokenInfoMock).not.toHaveBeenCalled()
  })

  it('should return USDC with 6 decimals from resolver without calling getTokenInfo', async () => {
    const currency = await resolveCurrencyForAlphaRouter(Chain.Ethereum, USDC_MAINNET)
    expect(currency).not.toBeNull()
    if (currency && isToken(currency)) {
      expect(currency.decimals).toBe(6)
    }
    expect(getTokenInfoMock).not.toHaveBeenCalled()
  })

  it('should resolve 1INCH from tokenInfoFromRpc.json without calling getTokenInfo', async () => {
    const currency = await resolveCurrencyForAlphaRouter(Chain.Ethereum, ONEINCH_MAINNET)
    expect(currency).not.toBeNull()
    if (currency && isToken(currency)) {
      expect(currency.decimals).toBe(18)
      expect(currency.symbol).toBe('1INCH')
    }
    expect(getTokenInfoMock).not.toHaveBeenCalled()
  })

  it('should call getTokenInfo for unknown ERC20 and apply on-chain decimals', async () => {
    getTokenInfoMock.mockResolvedValueOnce({ decimals: 9, symbol: 'CUSTOM', name: 'Custom' })
    const currency = await resolveCurrencyForAlphaRouter(Chain.Ethereum, UNKNOWN_ERC20)
    expect(currency).not.toBeNull()
    expect(getTokenInfoMock).toHaveBeenCalled()
    if (currency && isToken(currency)) {
      expect(currency.decimals).toBe(9)
      expect(currency.symbol).toBe('CUSTOM')
    }
  })

  it('should merge on-chain symbol for unknown ERC20 when resolver has no registry entry', async () => {
    getTokenInfoMock.mockResolvedValueOnce({ decimals: 18, symbol: 'CUSTOM', name: 'Custom' })
    const currency = await resolveCurrencyForAlphaRouter(Chain.Ethereum, UNKNOWN_ERC20)
    expect(currency).not.toBeNull()
    expect(getTokenInfoMock).toHaveBeenCalled()
    if (currency && isToken(currency)) {
      expect(currency.decimals).toBe(18)
      expect(currency.symbol).toBe('CUSTOM')
    }
  })
})

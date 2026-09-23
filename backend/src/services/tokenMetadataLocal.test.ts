import { describe, expect, it } from '@jest/globals'
import { Chain } from '../types/chain.js'
import { getLocalTokenMetadata } from './tokenMetadataLocal.js'

const WBTC_MAINNET = '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599'
const ONEINCH_MAINNET = '0x111111111117dc0aa78b770fa6a738034120c302'
const UNKNOWN_ERC20 = '0x1111111111111111111111111111111111111111'

describe('getLocalTokenMetadata', () => {
  it('should return registry metadata for WBTC', () => {
    const meta = getLocalTokenMetadata(Chain.Ethereum, WBTC_MAINNET)
    expect(meta).not.toBeNull()
    expect(meta?.decimals).toBe(8)
    expect(meta?.symbol).toBe('WBTC')
  })

  it('should return tokenInfoFromRpc.json entry for 1INCH when file is present', () => {
    const meta = getLocalTokenMetadata(Chain.Ethereum, ONEINCH_MAINNET)
    expect(meta).not.toBeNull()
    expect(meta?.decimals).toBe(18)
    expect(meta?.symbol).toBe('1INCH')
    expect(meta?.name).toBe('1inch')
  })

  it('should return null for address absent from registry and rpc file', () => {
    expect(getLocalTokenMetadata(Chain.Ethereum, UNKNOWN_ERC20)).toBeNull()
  })
})

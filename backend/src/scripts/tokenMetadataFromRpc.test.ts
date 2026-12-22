import { describe, expect, it } from '@jest/globals'
import fs from 'fs'
import os from 'os'
import path from 'path'
import {
  collectPlaceholderTokensFromLocalTokens,
  isPlaceholderName,
  isPlaceholderSymbol,
  isLowQualityTokenInfoRpcEntry,
  normalizeRpcTokenInfo,
} from './tokenMetadataFromRpc.js'

describe('tokenMetadataFromRpc placeholders', () => {
  it('should treat address-derived T+hex symbols as placeholders', () => {
    expect(isPlaceholderSymbol('TDBDB4D')).toBe(true)
    expect(isPlaceholderSymbol('ALCX')).toBe(false)
  })

  it('should detect low-quality rpc entries', () => {
    expect(isLowQualityTokenInfoRpcEntry({ decimals: 18, symbol: 'TDBDB4D', name: 'Unknown Token' })).toBe(true)
    expect(isLowQualityTokenInfoRpcEntry({ decimals: 18, symbol: 'ALCX', name: 'Unknown Token' })).toBe(true)
    expect(isLowQualityTokenInfoRpcEntry({ decimals: 18, symbol: 'TDBDB4D', name: 'Alchemix' })).toBe(true)
    expect(isLowQualityTokenInfoRpcEntry({ decimals: 18, symbol: 'ALCX', name: 'Alchemix' })).toBe(false)
    expect(isLowQualityTokenInfoRpcEntry({ decimals: 9, symbol: 'TOKEN', name: 'TokenFi' })).toBe(false)
    expect(isLowQualityTokenInfoRpcEntry({ decimals: 18, symbol: 'TOKEN', name: 'Token 0xd28651...' })).toBe(true)
    expect(isLowQualityTokenInfoRpcEntry({ decimals: 18, symbol: 'unknown', name: 'unknown' })).toBe(true)
  })

  it('should normalize rpc info using symbol when name is placeholder', () => {
    const out = normalizeRpcTokenInfo({ decimals: 18, symbol: 'ALCX', name: 'Unknown Token' })
    expect(out).toEqual({ decimals: 18, symbol: 'ALCX', name: 'ALCX' })
  })

  it('should reject fully placeholder metadata', () => {
    expect(
      normalizeRpcTokenInfo({ decimals: 18, symbol: 'TDBDB4D', name: 'Unknown Token' }),
    ).toBeNull()
    expect(isPlaceholderName('Unknown Token')).toBe(true)
  })

  it('should collect placeholder tokens from localTokens shape', () => {
    const tmp = path.join(os.tmpdir(), `localTokens-placeholder-${Date.now()}.json`)
    fs.writeFileSync(
      tmp,
      JSON.stringify([
        { chainId: 1, address: '0x0000000000000000000000000000000000000001', symbol: 'T000001', name: 'Unknown Token' },
        { chainId: 1, address: '0x0000000000000000000000000000000000000002', symbol: 'USDC', name: 'USD Coin' },
      ]),
    )
    const out = collectPlaceholderTokensFromLocalTokens(tmp)
    expect(out).toHaveLength(1)
    expect(out[0]?.address).toBe('0x0000000000000000000000000000000000000001')
    fs.unlinkSync(tmp)
  })
})

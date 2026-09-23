/**
 * getLogoUrlForToken — backup / upstream fallback (align with frontend getInitialLogoUrl)
 *
 * Run: yarn test --testPathPattern="getLogoUrlForToken"
 */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

const USDC = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const USDC_NATIVE = '0x4c9edd5852cd905f086c759e8383e09bff1e68b3'
const SPARSE_TOKEN = '0x527e8d368298dea5a53be257e5300f4dbafb7a97'
const SPARSE_WEB_BACKUP = `/web/token-logos/1_${SPARSE_TOKEN}.png`

jest.mock('./tokenLogoResolver.js', () => ({
  resolveLogoUrlFromJson: jest.fn(() => null),
}))

import { getLogoUrlForToken } from './getLogoUrlForToken.js'
import { resolveLogoUrlFromJson } from './tokenLogoResolver.js'

const mockResolveLogoUrlFromJson = resolveLogoUrlFromJson as jest.MockedFunction<typeof resolveLogoUrlFromJson>

describe('getLogoUrlForToken', () => {
  const envKey = 'REACT_APP_USE_LOCAL_TOKEN_LOGOS'
  let previousEnv: string | undefined

  beforeEach(() => {
    previousEnv = process.env[envKey]
    delete process.env[envKey]
    mockResolveLogoUrlFromJson.mockReset()
    mockResolveLogoUrlFromJson.mockReturnValue(null)
  })

  afterEach(() => {
    if (previousEnv === undefined) {
      delete process.env[envKey]
    } else {
      process.env[envKey] = previousEnv
    }
  })

  it('should skip sparse /web/ backup and return Uniswap assets HTTPS when local logos not preferred', () => {
    process.env[envKey] = 'false'
    const url = getLogoUrlForToken(1, SPARSE_TOKEN, SPARSE_WEB_BACKUP)
    expect(url).toMatch(
      /^https:\/\/raw\.githubusercontent\.com\/Uniswap\/assets\/master\/blockchains\/ethereum\/assets\/0x[a-fA-F0-9]{40}\/logo\.png$/,
    )
  })

  it('should not return sparse /web/ backup when local logos preferred and mirror file is missing', () => {
    process.env[envKey] = 'true'
    const url = getLogoUrlForToken(1, SPARSE_TOKEN, SPARSE_WEB_BACKUP)
    expect(url).not.toBeNull()
    expect(url).not.toBe(SPARSE_WEB_BACKUP)
    expect(url).not.toMatch(/^\/web\/token-logos\/\d+_0x[a-f0-9]{40}\.png$/i)
  })

  it('should prefer coingecko JSON HTTPS over sparse /web/ backup', () => {
    process.env[envKey] = 'false'
    const coingeckoUrl = 'https://assets.coingecko.com/coins/images/6319/large/USD_Coin_icon.png'
    mockResolveLogoUrlFromJson.mockReturnValue(coingeckoUrl)
    const url = getLogoUrlForToken(1, SPARSE_TOKEN, SPARSE_WEB_BACKUP)
    expect(url).toBe(coingeckoUrl)
    expect(mockResolveLogoUrlFromJson).toHaveBeenCalledWith(1, SPARSE_TOKEN)
    expect(url).not.toContain('trustwallet')
  })

  it('should keep absolute HTTPS backup as-is', () => {
    const httpsBackup = 'https://example.com/logo.png'
    const url = getLogoUrlForToken(1, USDC, httpsBackup)
    expect(url).toBe(httpsBackup)
  })

  it('should resolve upgraded native USDC logo via legacy USDC Uniswap assets path', () => {
    process.env[envKey] = 'false'
    const url = getLogoUrlForToken(1, USDC_NATIVE, null)
    expect(url).toContain('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48')
    expect(url).not.toContain('4c9edd')
  })

  it('should return Coingecko HTTPS for mainnet native when no local mirror', () => {
    const url = getLogoUrlForToken(1, '0x0000000000000000000000000000000000000000', null)
    expect(url).toMatch(/^https:\/\//)
    expect(url).toContain('coingecko.com')
  })

  it('should ignore bare symbol backup (ETH) and resolve native logo', () => {
    const url = getLogoUrlForToken(1, '0x0000000000000000000000000000000000000000', 'ETH')
    expect(url).toMatch(/^https:\/\//)
    expect(url).not.toBe('ETH')
  })

  it('should ignore bare symbol backup for ERC20 and fall back to Uniswap assets', () => {
    process.env[envKey] = 'false'
    const url = getLogoUrlForToken(1, USDC, 'ETH')
    expect(url).toMatch(
      /^https:\/\/raw\.githubusercontent\.com\/Uniswap\/assets\/master\/blockchains\/ethereum\/assets\/0x[a-fA-F0-9]{40}\/logo\.png$/,
    )
  })
})

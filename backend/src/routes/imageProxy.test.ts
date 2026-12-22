/**
 * imageProxy 单元测试：占位符、本地 logo 优先、缓存、上游失败回退、token-logo 路由。
 *
 * 运行：yarn test --runTestsByPath src/routes/imageProxy.test.ts
 */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import express from 'express'
import request from 'supertest'

const MOCK_WEB_DIR = 'D:/mock/web'
const WBTC = '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599'
const LOCAL_WBTC_PATH = `${MOCK_WEB_DIR}/token-logos/1_${WBTC}.png`
const COINGECKO_WBTC_URL =
  'https://coin-images.coingecko.com/coins/images/7598/large/WBTCLOGO.png?1764496367'
const TRUSTWALLET_WBTC_URL =
  'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599/logo.png'
const SOLANA_NATIVE_GITHUB_URL =
  'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/solana/assets/native/logo.png'
const SOL_WSOL = 'So11111111111111111111111111111111111111112'
const LOCAL_SOL_PATH = `${MOCK_WEB_DIR}/token-logos/101_${SOL_WSOL}.png`

/** Minimal valid PNG header + padding */
const PNG_BUFFER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])

const PLACEHOLDER_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

const mockResolveHostname = jest.fn<(hostname: string, retries?: number) => Promise<string>>()
const mockIsDnsResolutionError = jest.fn<(error: unknown) => boolean>()

jest.mock('../utils/logger.js', () => ({
  getLogger: () => ({
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    http: jest.fn(),
  }),
}))

jest.mock('axios', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
  },
}))

jest.mock('fs', () => {
  const existsSync = jest.fn()
  const readFileSync = jest.fn()
  const statSync = jest.fn()
  const impl = { existsSync, readFileSync, statSync, writeFileSync: jest.fn(), mkdirSync: jest.fn() }
  return { __esModule: true, default: impl, existsSync, readFileSync, statSync }
})

jest.mock('../utils/runtimePaths.js', () => ({
  getBackendWebDir: () => MOCK_WEB_DIR,
  getRepoRootDir: () => MOCK_WEB_DIR,
  getAppsWebPublicDir: () => `${MOCK_WEB_DIR}/public`,
}))

jest.mock('../utils/urlPathUtils.js', () => ({
  urlToLocalPath: jest.fn().mockReturnValue(null),
}))

jest.mock('../graphql/utils/graphQLcache.js', () => ({
  getCached: jest.fn(),
  setCached: jest.fn(),
}))

jest.mock('../utils/tokenLogoResolver.js', () => ({
  resolveLogoUrlFromJson: jest.fn(),
  resolveTokenFromLogoUrl: jest.fn(),
}))

jest.mock('../graphql/services/localDataService.js', () => ({
  getLocalLogoPath: jest.fn(),
  getLocalTokenForLookup: jest.fn(),
}))

jest.mock('../utils/dnsUtils.js', () => ({
  createDnsUtils: () => ({
    resolveHostname: (hostname: string, retries?: number) => mockResolveHostname(hostname, retries),
  }),
  isDnsResolutionError: (error: unknown) => mockIsDnsResolutionError(error),
}))

import axios from 'axios'
import fs from 'fs'
import imageProxyRouter, { parseGithubBlockchainAssetsUrl } from './imageProxy.js'
import { getCached, setCached } from '../graphql/utils/graphQLcache.js'
import { getLocalLogoPath, getLocalTokenForLookup } from '../graphql/services/localDataService.js'
import { resolveLogoUrlFromJson, resolveTokenFromLogoUrl } from '../utils/tokenLogoResolver.js'

const mockAxiosGet = jest.mocked(axios.get)
const mockExistsSync = jest.mocked(fs.existsSync)
const mockReadFileSync = jest.mocked(fs.readFileSync)
const mockStatSync = jest.mocked(fs.statSync)
const mockGetCached = jest.mocked(getCached)
const mockSetCached = jest.mocked(setCached)
const mockGetLocalLogoPath = jest.mocked(getLocalLogoPath)
const mockGetLocalTokenForLookup = jest.mocked(getLocalTokenForLookup)
const mockResolveLogoUrlFromJson = jest.mocked(resolveLogoUrlFromJson)
const mockResolveTokenFromLogoUrl = jest.mocked(resolveTokenFromLogoUrl)

function createTestApp() {
  const app = express()
  app.use('/api', imageProxyRouter)
  return app
}

function mockTokenListEmpty() {
  mockExistsSync.mockImplementation((filePath: fs.PathLike) => {
    const p = String(filePath)
    return p.includes('tokenlist.json')
  })
  mockReadFileSync.mockImplementation(((filePath: fs.PathOrFileDescriptor) => {
    const p = String(filePath)
    if (p.includes('tokenlist.json')) {
      return JSON.stringify({ tokens: [] })
    }
    if (p.includes('url-to-file.json')) {
      return '{}'
    }
    return PNG_BUFFER
  }) as typeof fs.readFileSync)
}

function mockLocalFileAt(localPath: string, buffer: Buffer = PNG_BUFFER) {
  mockGetLocalLogoPath.mockImplementation((_chain, address: string) => {
    if (address.toLowerCase() === WBTC) {
      return localPath
    }
    return null
  })
  mockExistsSync.mockImplementation((filePath: fs.PathLike) => {
    const p = String(filePath)
    if (p === localPath) {
      return true
    }
    return p.includes('tokenlist.json') || p.includes('url-to-file.json')
  })
  mockReadFileSync.mockImplementation(((filePath: fs.PathOrFileDescriptor) => {
    const p = String(filePath)
    if (p === localPath) {
      return buffer
    }
    if (p.includes('tokenlist.json')) {
      return JSON.stringify({ tokens: [] })
    }
    if (p.includes('url-to-file.json')) {
      return '{}'
    }
    return buffer
  }) as typeof fs.readFileSync)
  mockStatSync.mockImplementation(((filePath: fs.PathLike) => {
    const p = String(filePath)
    if (p === localPath) {
      return { size: buffer.length } as fs.Stats
    }
    return { size: 1 } as fs.Stats
  }) as typeof fs.statSync)
}

function mockLocalFileAtSolana(localPath: string, buffer: Buffer = PNG_BUFFER) {
  mockGetLocalLogoPath.mockImplementation((_chain, address: string) => {
    if (address === SOL_WSOL) {
      return localPath
    }
    return null
  })
  mockExistsSync.mockImplementation((filePath: fs.PathLike) => {
    const p = String(filePath)
    if (p === localPath || p === `${MOCK_WEB_DIR}/token-logos/101_${SOL_WSOL}.png`) {
      return true
    }
    return p.includes('tokenlist.json') || p.includes('url-to-file.json')
  })
  mockReadFileSync.mockImplementation(((filePath: fs.PathOrFileDescriptor) => {
    const p = String(filePath)
    if (p === localPath || p === `${MOCK_WEB_DIR}/token-logos/101_${SOL_WSOL}.png`) {
      return buffer
    }
    if (p.includes('tokenlist.json')) {
      return JSON.stringify({ tokens: [] })
    }
    if (p.includes('url-to-file.json')) {
      return '{}'
    }
    return buffer
  }) as typeof fs.readFileSync)
  mockStatSync.mockImplementation(((filePath: fs.PathLike) => {
    const p = String(filePath)
    if (p === localPath || p === `${MOCK_WEB_DIR}/token-logos/101_${SOL_WSOL}.png`) {
      return { size: buffer.length } as fs.Stats
    }
    return { size: 1 } as fs.Stats
  }) as typeof fs.statSync)
}

describe('parseGithubBlockchainAssetsUrl', () => {
  it('should map Solana assets/native to WSOL local logo key', () => {
    expect(parseGithubBlockchainAssetsUrl(SOLANA_NATIVE_GITHUB_URL)).toEqual({
      chainId: 101,
      tokenAddress: SOL_WSOL,
    })
  })

  it('should still parse EVM github asset URLs', () => {
    expect(parseGithubBlockchainAssetsUrl(TRUSTWALLET_WBTC_URL)).toEqual({
      chainId: 1,
      tokenAddress: WBTC,
    })
  })
})

describe('imageProxy routes', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockTokenListEmpty()
    mockGetCached.mockReturnValue(undefined)
    mockGetLocalTokenForLookup.mockReturnValue(null)
    mockResolveLogoUrlFromJson.mockReturnValue(null)
    mockResolveTokenFromLogoUrl.mockReturnValue(null)
    mockResolveHostname.mockResolvedValue('203.0.113.1')
    mockIsDnsResolutionError.mockReturnValue(false)
    mockAxiosGet.mockReset()
  })

  describe('GET /api/image-proxy/test', () => {
    it('should return route health JSON', async () => {
      const res = await request(createTestApp()).get('/api/image-proxy/test')
      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
      expect(res.body.message).toContain('Image proxy')
    })
  })

  describe('GET /api/image-proxy validation', () => {
    it('should return 400 when url query param is missing', async () => {
      const res = await request(createTestApp()).get('/api/image-proxy')
      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/Missing url/i)
    })

    it('should return placeholder SVG when placeholder=true', async () => {
      const res = await request(createTestApp())
        .get('/api/image-proxy')
        .query({
          placeholder: 'true',
          chainId: '1',
          address: WBTC,
          chain: 'ETHEREUM',
        })

      expect(res.status).toBe(200)
      expect(res.headers['content-type']).toMatch(/svg/)
      expect(res.headers['x-placeholder']).toBe('true')
      const bodyText = Buffer.isBuffer(res.body) ? res.body.toString('utf8') : String(res.text ?? res.body)
      expect(bodyText).toContain('<svg')
      expect(mockAxiosGet).not.toHaveBeenCalled()
    })
  })

  describe('GET /api/image-proxy local logo priority', () => {
    it('should serve local WBTC logo for CoinGecko URL via resolveTokenFromLogoUrl before upstream fetch', async () => {
      mockResolveTokenFromLogoUrl.mockReturnValue({ chainId: 1, address: WBTC })
      mockLocalFileAt(LOCAL_WBTC_PATH)

      const res = await request(createTestApp())
        .get('/api/image-proxy')
        .query({ url: COINGECKO_WBTC_URL })

      expect(res.status).toBe(200)
      expect(res.headers['x-cache']).toMatch(/LOCAL/)
      expect(res.headers['content-type']).toMatch(/png/)
      expect(res.body.length).toBe(PNG_BUFFER.length)
      expect(mockAxiosGet).not.toHaveBeenCalled()
      expect(mockResolveTokenFromLogoUrl).toHaveBeenCalledWith(COINGECKO_WBTC_URL)
    })

    it('should serve localhost /web/token-logos path directly without axios', async () => {
      const localUrl = `http://127.0.0.1:4000/web/token-logos/1_${WBTC}.png`
      mockLocalFileAt(LOCAL_WBTC_PATH)

      const res = await request(createTestApp())
        .get('/api/image-proxy')
        .query({ url: localUrl })

      expect(res.status).toBe(200)
      expect(res.headers['x-cache']).toMatch(/LOCAL/)
      expect(mockAxiosGet).not.toHaveBeenCalled()
    })

    it('should serve trustwallet GitHub URL from local token-logos without axios', async () => {
      mockLocalFileAt(LOCAL_WBTC_PATH)

      const res = await request(createTestApp())
        .get('/api/image-proxy')
        .query({ url: TRUSTWALLET_WBTC_URL })

      expect(res.status).toBe(200)
      expect(res.headers['x-cache']).toMatch(/LOCAL/)
      expect(mockAxiosGet).not.toHaveBeenCalled()
    })

    it('should return cached image when graphQL cache hits', async () => {
      mockGetCached.mockReturnValue(PNG_BUFFER)

      const res = await request(createTestApp())
        .get('/api/image-proxy')
        .query({ url: COINGECKO_WBTC_URL })

      expect(res.status).toBe(200)
      expect(res.headers['x-cache']).toBe('HIT')
      expect(mockAxiosGet).not.toHaveBeenCalled()
    })
  })

  describe('GET /api/image-proxy upstream fetch', () => {
    it('should proxy upstream image when local logo is unavailable', async () => {
      mockAxiosGet.mockResolvedValue({
        status: 200,
        data: PNG_BUFFER,
        headers: { 'content-type': 'image/png' },
      })

      const res = await request(createTestApp())
        .get('/api/image-proxy')
        .query({ url: 'https://example-cdn.test/logo.png' })

      expect(res.status).toBe(200)
      expect(res.headers['content-type']).toMatch(/png/)
      expect(mockAxiosGet).toHaveBeenCalledTimes(1)
      expect(mockSetCached).toHaveBeenCalled()
    })

    it('should fall back to local logo when upstream returns HTTP 502', async () => {
      mockAxiosGet.mockRejectedValue({
        response: { status: 502, data: '', headers: {} },
        message: 'Request failed with status code 502',
      })
      mockResolveTokenFromLogoUrl
        .mockReturnValueOnce(null)
        .mockReturnValueOnce(null)
        .mockReturnValue({ chainId: 1, address: WBTC })
      mockLocalFileAt(LOCAL_WBTC_PATH)

      const res = await request(createTestApp())
        .get('/api/image-proxy')
        .query({ url: COINGECKO_WBTC_URL })

      expect(res.status).toBe(200)
      expect(res.headers['x-cache']).toMatch(/LOCAL-FILE/)
      expect(res.headers['x-image-proxy-error']).toBe('HTTP-502')
      expect(res.body.length).toBe(PNG_BUFFER.length)
      expect(mockAxiosGet).toHaveBeenCalledTimes(1)
    })

    it('should fall back to local logo when upstream returns HTTP 403', async () => {
      mockAxiosGet.mockRejectedValue({
        response: { status: 403, data: '', headers: {} },
        message: 'Request failed with status code 403',
      })
      mockResolveTokenFromLogoUrl
        .mockReturnValueOnce(null)
        .mockReturnValueOnce(null)
        .mockReturnValue({ chainId: 1, address: WBTC })
      mockLocalFileAt(LOCAL_WBTC_PATH)

      const res = await request(createTestApp())
        .get('/api/image-proxy')
        .query({ url: COINGECKO_WBTC_URL })

      expect(res.status).toBe(200)
      expect(res.headers['x-cache']).toMatch(/LOCAL-FILE/)
      expect(res.headers['x-image-proxy-error']).toBe('403-Forbidden')
      expect(mockAxiosGet.mock.calls.length).toBeGreaterThanOrEqual(1)
    })

    it('should serve local Solana native logo when GitHub assets/native returns 404', async () => {
      mockAxiosGet.mockRejectedValue({
        response: { status: 404, data: '404: Not Found', headers: {} },
        message: 'Request failed with status code 404',
      })
      mockLocalFileAtSolana(LOCAL_SOL_PATH)

      const res = await request(createTestApp())
        .get('/api/image-proxy')
        .query({ url: SOLANA_NATIVE_GITHUB_URL })

      expect(res.status).toBe(200)
      expect(res.headers['x-cache']).toMatch(/LOCAL/)
      expect(res.body.length).toBe(PNG_BUFFER.length)
      expect(mockAxiosGet).not.toHaveBeenCalled()
    })

    it('should return transparent placeholder when upstream 502 and no local logo exists', async () => {
      mockAxiosGet.mockRejectedValue({
        response: { status: 502, data: '', headers: {} },
        message: 'Request failed with status code 502',
      })

      const res = await request(createTestApp())
        .get('/api/image-proxy')
        .query({ url: COINGECKO_WBTC_URL })

      expect(res.status).toBe(200)
      expect(res.headers['x-image-proxy-error']).toBe('HTTP-502')
      expect(Buffer.from(res.body).length).toBe(PLACEHOLDER_PNG.length)
    })

    it('should return DNS placeholder when hostname resolution fails', async () => {
      mockResolveHostname.mockRejectedValue(new Error('getaddrinfo ENOTFOUND'))
      mockIsDnsResolutionError.mockReturnValue(true)

      const res = await request(createTestApp())
        .get('/api/image-proxy')
        .query({ url: 'https://unreachable-cdn.test/logo.png' })

      expect(res.status).toBe(200)
      expect(res.headers['x-image-proxy-error']).toBe('DNS-Resolution-Failed')
      expect(mockAxiosGet).not.toHaveBeenCalled()
    })
  })

  describe('GET /api/token-logo', () => {
    it('should return 400 for invalid address', async () => {
      const res = await request(createTestApp())
        .get('/api/token-logo')
        .query({ chainId: '1', address: 'not-an-address' })

      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/invalid address/i)
    })

    it('should return 400 when chainId is missing', async () => {
      const res = await request(createTestApp())
        .get('/api/token-logo')
        .query({ address: WBTC })

      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/chainId/i)
    })

    it('should redirect to image-proxy when local token-logos file exists', async () => {
      mockGetLocalLogoPath.mockReturnValue(LOCAL_WBTC_PATH)
      mockExistsSync.mockImplementation((filePath: fs.PathLike) => String(filePath) === LOCAL_WBTC_PATH)

      const res = await request(createTestApp())
        .get('/api/token-logo')
        .query({ chainId: '1', address: WBTC })

      expect(res.status).toBe(302)
      expect(res.headers.location).toMatch(/\/api\/image-proxy\?url=/)
      expect(decodeURIComponent(res.headers.location)).toContain('token-logos')
    })

    it('should redirect to resolved logo URL when local file is missing', async () => {
      mockGetLocalLogoPath.mockReturnValue(null)
      mockResolveLogoUrlFromJson.mockReturnValue('https://assets.coingecko.com/coins/images/7598/thumb/wbtc.png')

      const res = await request(createTestApp())
        .get('/api/token-logo')
        .query({ chainId: '1', address: WBTC })

      expect(res.status).toBe(302)
      expect(res.headers.location).toMatch(/\/api\/image-proxy\?url=/)
      expect(decodeURIComponent(res.headers.location)).toContain('coingecko.com')
    })
  })
})

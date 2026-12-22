import defaultTokenList from '@uniswap/default-token-list'
import fetchTokenList, { clearFetchTokenListCacheForTests } from 'lib/hooks/useTokenList/fetchTokenList'
import {
  assignFetchImplementationEverywhere,
  reapplyJestNockCompatibleFetchBindings,
} from 'test-utils/jestNockCompatibleFetch'
import { getLogger } from 'utilities/src/logger/logger'

const mockFetch = jest.fn()

function jsonResponse(data: unknown, init?: { ok?: boolean; status?: number; statusText?: string }): Response {
  const ok = init?.ok ?? true
  const status = init?.status ?? (ok ? 200 : 404)
  const statusText = init?.statusText ?? (ok ? 'OK' : 'Not Found')
  return {
    ok,
    status,
    statusText,
    json: async () => data,
  } as Response
}

describe('fetchTokenList', () => {
  const resolver = jest.fn()

  beforeEach(() => {
    mockFetch.mockReset()
    clearFetchTokenListCacheForTests()
    assignFetchImplementationEverywhere(mockFetch as typeof fetch)
    jest.spyOn(getLogger(), 'debug').mockImplementation(() => undefined)
  })

  afterEach(() => {
    reapplyJestNockCompatibleFetchBindings()
  })

  it('throws on an invalid list url', async () => {
    const url = 'https://example.com/invalid-tokenlist.json'
    mockFetch.mockRejectedValueOnce(new Error('network'))
    await expect(fetchTokenList(url, resolver)).rejects.toThrow(
      `No valid token list found at any URLs derived from ${url}.`,
    )
    expect(getLogger().debug).toHaveBeenCalled()
    expect(resolver).not.toHaveBeenCalled()
  })

  it('tries to fetch an ENS address using the passed resolver', async () => {
    const url = 'example.eth'
    const contenthash = '0xD3ADB33F'
    resolver.mockResolvedValue(contenthash)
    await expect(fetchTokenList(url, resolver)).rejects.toThrow(
      `failed to translate contenthash to URI: ${contenthash}`,
    )
    expect(resolver).toHaveBeenCalledWith(url)
  })

  it('throws an error when the ENS resolver throws', async () => {
    const url = 'example.eth'
    const error = new Error('ENS resolver error')
    resolver.mockRejectedValue(error)
    await expect(fetchTokenList(url, resolver)).rejects.toThrow(`failed to resolve ENS name: ${url}`)
    expect(resolver).toHaveBeenCalledWith(url)
  })

  it('fetches and validates a list from an ENS address', async () => {
    const url = 'example.eth'
    const contenthash =
      '0xe3010170122013e051d1cfff20606de36845d4fe28deb9861a319a5bc8596fa4e610e8803918'
    resolver.mockResolvedValue(contenthash)
    mockFetch.mockImplementation(async (input: RequestInfo | URL) => {
      const u = typeof input === 'string' ? input : input.toString()
      if (u.includes('ipfs.io/ipfs/') || u.includes('hardbin.com/ipfs/')) {
        return jsonResponse(JSON.parse(JSON.stringify(defaultTokenList)))
      }
      return jsonResponse({}, { ok: false, status: 404, statusText: 'Not Found' })
    })
    await expect(fetchTokenList(url, resolver)).resolves.toStrictEqual(defaultTokenList)
  })

  it('throws for an unrecognized list URL protocol', async () => {
    const url = 'unknown://example.com/invalid-tokenlist.json'
    mockFetch.mockResolvedValueOnce(jsonResponse(''))
    await expect(fetchTokenList(url, resolver)).rejects.toThrow(`Unrecognized list URL protocol.`)
  })

  it('logs a debug statement if the response is not successful', async () => {
    const url = 'https://example.com/invalid-tokenlist.json'
    mockFetch.mockResolvedValueOnce(jsonResponse({}, { ok: false, status: 404, statusText: 'Not Found' }))
    await expect(fetchTokenList(url, resolver)).rejects.toThrow(
      `No valid token list found at any URLs derived from ${url}.`,
    )
    expect(getLogger().debug).toHaveBeenCalled()
    expect(resolver).not.toHaveBeenCalled()
  })

  it('throws for a list with invalid json response', async () => {
    const url = 'https://example.com/invalid-tokenlist.json'
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: () => Promise.reject(new SyntaxError('Unexpected token i in JSON at position 0')),
    } as Response)
    await expect(fetchTokenList(url, resolver)).rejects.toThrow(
      `No valid token list found at any URLs derived from ${url}.`,
    )
    expect(getLogger().debug).toHaveBeenCalled()
    expect(resolver).not.toHaveBeenCalled()
  })

  it('uses cached value the second time', async () => {
    const url = 'https://example.com/invalid-tokenlist.json'
    mockFetch.mockResolvedValueOnce(jsonResponse(JSON.parse(JSON.stringify(defaultTokenList))))
    await expect(fetchTokenList(url, resolver)).resolves.toStrictEqual(defaultTokenList)
    await expect(fetchTokenList(url, resolver)).resolves.toStrictEqual(defaultTokenList)
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })
})

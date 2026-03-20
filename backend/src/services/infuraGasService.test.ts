/**
 * infuraGasService 单元测试
 * 测试 getGasPriceFromInfuraGasApi：支持链、env、node-fetch 响应与解析。
 * 通过 jest.mock('node-fetch') 注入 mock，不修改 globalThis.fetch。
 *
 * 运行：yarn test --testPathPattern="infuraGasService"
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: any) => {
  toBe: (expected: any) => void
  toEqual: (expected: any) => void
  toBeNull: () => void
  toBeDefined: () => void
  toBeTruthy: () => void
  toHaveBeenCalledWith: (...args: any[]) => void
  toHaveBeenCalled: () => void
  not: { toHaveBeenCalled: () => void }
}
declare const beforeEach: (fn: () => void | Promise<void>) => void
declare const afterEach: (fn: () => void | Promise<void>) => void
declare const jest: {
  fn: (impl?: (...args: any[]) => any) => any
  mock: (module: string, factory: () => { __esModule?: boolean; default: unknown }) => void
}

jest.mock('node-fetch', () => ({ __esModule: true, default: jest.fn() }))

import { BigNumber } from '@ethersproject/bignumber'
import fetchMock from 'node-fetch'
import { getGasPriceFromInfuraGasApi, clearInfuraGasCacheForTesting } from './infuraGasService.js'

const BASE_URL = 'https://gas.api.infura.io/v3/test-key'
const mockFetch = fetchMock as unknown as ReturnType<typeof jest.fn>

describe('infuraGasService', () => {
  beforeEach(() => {
    mockFetch.mockClear()
    clearInfuraGasCacheForTesting()
  })

  afterEach(() => {
    delete process.env.INFURA_GAS_API_URL
  })

  describe('getGasPriceFromInfuraGasApi', () => {
    it('should return null when chainId is not in supported list', async () => {
      process.env.INFURA_GAS_API_URL = BASE_URL
      const result = await getGasPriceFromInfuraGasApi(999)
      expect(result).toBeNull()
      expect(mockFetch).not.toHaveBeenCalled()
    })

    it('should return null when INFURA_GAS_API_URL is not set', async () => {
      const result = await getGasPriceFromInfuraGasApi(1)
      expect(result).toBeNull()
      expect(mockFetch).not.toHaveBeenCalled()
    })

    it('should return null when INFURA_GAS_API_URL is empty string', async () => {
      process.env.INFURA_GAS_API_URL = '   '
      const result = await getGasPriceFromInfuraGasApi(1)
      expect(result).toBeNull()
    })

    it('should request correct URL and return wei when response has medium.suggestedMaxFeePerGas in gwei', async () => {
      process.env.INFURA_GAS_API_URL = BASE_URL
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ medium: { suggestedMaxFeePerGas: '25' } }),
      })
      const result = await getGasPriceFromInfuraGasApi(1)
      expect(result).toBeDefined()
      expect(result instanceof BigNumber).toBe(true)
      expect(result!.toString()).toBe('25000000000') // 25 gwei in wei
      expect(mockFetch).toHaveBeenCalled()
      expect((mockFetch as any).mock.calls[0][0]).toBe('https://gas.api.infura.io/v3/test-key/networks/1/suggestedGasFees')
    })

    it('should strip trailing slash from base URL when building request', async () => {
      process.env.INFURA_GAS_API_URL = BASE_URL + '/'
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ medium: { suggestedMaxFeePerGas: '10' } }),
      })
      await getGasPriceFromInfuraGasApi(1)
      expect(mockFetch).toHaveBeenCalled()
      expect((mockFetch as any).mock.calls[0][0]).toBe('https://gas.api.infura.io/v3/test-key/networks/1/suggestedGasFees')
    })

    it('should use standard tier when medium is missing', async () => {
      process.env.INFURA_GAS_API_URL = BASE_URL
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ standard: { suggestedMaxFeePerGas: '30' } }),
      })
      const result = await getGasPriceFromInfuraGasApi(1)
      expect(result!.toString()).toBe('30000000000')
    })

    it('should use suggestedGasFees nested object when present', async () => {
      process.env.INFURA_GAS_API_URL = BASE_URL
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          suggestedGasFees: { medium: { suggestedMaxFeePerGas: '15' } },
        }),
      })
      const result = await getGasPriceFromInfuraGasApi(1)
      expect(result!.toString()).toBe('15000000000')
    })

    it('should return null when response is not ok', async () => {
      process.env.INFURA_GAS_API_URL = BASE_URL
      mockFetch.mockResolvedValue({ ok: false, status: 404 })
      const result = await getGasPriceFromInfuraGasApi(1)
      expect(result).toBeNull()
    })

    it('should return null when response body has no usable tier', async () => {
      process.env.INFURA_GAS_API_URL = BASE_URL
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({}),
      })
      const result = await getGasPriceFromInfuraGasApi(1)
      expect(result).toBeNull()
    })

    it('should return null when fetch throws', async () => {
      process.env.INFURA_GAS_API_URL = BASE_URL
      mockFetch.mockRejectedValue(new Error('network error'))
      const result = await getGasPriceFromInfuraGasApi(1)
      expect(result).toBeNull()
    })

    it('should work for other supported chainIds (e.g. 137)', async () => {
      process.env.INFURA_GAS_API_URL = BASE_URL
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ medium: { suggestedMaxFeePerGas: '50' } }),
      })
      const result = await getGasPriceFromInfuraGasApi(137)
      expect(result!.toString()).toBe('50000000000')
      expect(String((mockFetch as any).mock.calls[0]?.[0]).indexOf('/networks/137/suggestedGasFees') >= 0).toBe(true)
    })
  })
})

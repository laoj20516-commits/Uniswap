/**
 * Package-level smoke: ensures trading OpenAPI side-effect init loads in Jest without throwing
 * and leaves a sane default BASE. App-level E2E smoke stays in apps/web (playwright:smoke).
 */
import { OpenAPI } from 'uniswap/src/data/tradingApi/__generated__/core/OpenAPI'
import { configuredAxiosClient } from 'uniswap/src/data/tradingApi/__generated__/initOpenAPI'

describe('tradingApi initOpenAPI (smoke)', () => {
  it('should set OpenAPI.BASE to an https URL ending in /v1', () => {
    expect(OpenAPI.BASE).toMatch(/^https:\/\/.+\/v1$/)
  })

  it('should assign async HEADERS factory', async () => {
    const resolveHeaders = OpenAPI.HEADERS
    expect(typeof resolveHeaders).toBe('function')
    const headers = await (resolveHeaders as () => Promise<Record<string, string>>)()
    expect(headers['Content-Type']).toBe('application/json')
    expect(headers['x-request-source']).toBe('uniswap-interface')
  })

  it('should expose configured axios client', () => {
    expect(configuredAxiosClient).toBeDefined()
    expect(typeof configuredAxiosClient.get).toBe('function')
  })
})

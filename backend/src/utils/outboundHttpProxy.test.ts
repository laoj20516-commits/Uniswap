import { afterEach, describe, expect, it } from '@jest/globals'
import axios from 'axios'
import {
  applyOutboundProxyToAxiosConfig,
  createOutboundProxyAgent,
  getOutboundProxyUrlForTarget,
} from './outboundHttpProxy.js'

const ORIGINAL_ENV = { ...process.env }

afterEach(() => {
  process.env = { ...ORIGINAL_ENV }
})

describe('outboundHttpProxy', () => {
  it('should return undefined when no proxy env is set', () => {
    delete process.env.HTTP_PROXY
    delete process.env.HTTPS_PROXY
    delete process.env.http_proxy
    delete process.env.https_proxy

    expect(getOutboundProxyUrlForTarget('https://api.coingecko.com/ping')).toBeUndefined()
    expect(createOutboundProxyAgent('https://api.coingecko.com/ping')).toBeUndefined()
  })

  it('should use HTTPS_PROXY for https targets and bypass NO_PROXY hosts', () => {
    process.env.HTTPS_PROXY = 'http://127.0.0.1:7897'
    process.env.NO_PROXY = 'localhost,127.0.0.1'

    expect(getOutboundProxyUrlForTarget('https://api.coingecko.com/ping')).toBe('http://127.0.0.1:7897')
    expect(getOutboundProxyUrlForTarget('http://127.0.0.1:4000/health')).toBeUndefined()

    const agent = createOutboundProxyAgent('https://api.coingecko.com/ping')
    expect(agent).toBeDefined()
  })

  it('should attach proxy agents to axios config', () => {
    process.env.HTTPS_PROXY = 'http://127.0.0.1:7897'

    const config = applyOutboundProxyToAxiosConfig('https://api.coingecko.com/ping', { timeout: 5000 })
    expect(config.timeout).toBe(5000)
    expect(config.httpAgent).toBeDefined()
    expect(config.httpsAgent).toBeDefined()
  })
})

describe('outboundHttpProxy CoinGecko integration', () => {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy

  it('should reach CoinGecko ping when HTTPS_PROXY is configured', async () => {
    if (!proxy) {
      return
    }

    const url = 'https://api.coingecko.com/api/v3/ping'
    const config = applyOutboundProxyToAxiosConfig(url, { timeout: 20_000 })
    const response = await axios.get<{ gecko_says?: string }>(url, config)

    expect(response.status).toBe(200)
    expect(response.data?.gecko_says).toBeDefined()
  }, 30_000)
})

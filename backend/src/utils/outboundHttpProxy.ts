/**
 * Shared HTTP/HTTPS outbound proxy helpers (HTTP_PROXY / HTTPS_PROXY / NO_PROXY).
 * Used by imageProxy, currencyService CoinGecko fallback, and other axios outbound calls.
 */

import type { AxiosRequestConfig } from 'axios'
import http from 'http'
import https from 'https'
import { HttpProxyAgent } from 'http-proxy-agent'
import { HttpsProxyAgent } from 'https-proxy-agent'
import { getLogger } from './logger.js'

function readHttpProxy(): string | undefined {
  return process.env.HTTP_PROXY || process.env.http_proxy || undefined
}

function readHttpsProxy(): string | undefined {
  return process.env.HTTPS_PROXY || process.env.https_proxy || undefined
}

function readNoProxy(): string {
  return process.env.NO_PROXY || process.env.no_proxy || 'localhost,127.0.0.1'
}

function isHostBypassedByNoProxy(hostname: string, noProxy: string): boolean {
  const noProxyList = noProxy.split(',').map((item) => item.trim()).filter(Boolean)
  return noProxyList.some((item) => hostname.includes(item) || item.includes(hostname))
}

/**
 * Resolve proxy URL for a target URL (HTTPS targets use HTTPS_PROXY, HTTP targets use HTTP_PROXY).
 */
export function getOutboundProxyUrlForTarget(url: string): string | undefined {
  const urlObj = new URL(url)
  const proxyUrl = urlObj.protocol === 'https:' ? readHttpsProxy() : readHttpProxy()
  if (!proxyUrl) {
    return undefined
  }
  if (isHostBypassedByNoProxy(urlObj.hostname, readNoProxy())) {
    return undefined
  }
  return proxyUrl
}

/**
 * Create an HTTP(S) proxy Agent for outbound requests when proxy env is configured.
 */
export function createOutboundProxyAgent(url: string): http.Agent | https.Agent | undefined {
  const urlObj = new URL(url)
  const proxyUrl = getOutboundProxyUrlForTarget(url)
  if (!proxyUrl) {
    return undefined
  }

  try {
    if (urlObj.protocol === 'https:') {
      return new HttpsProxyAgent(proxyUrl) as https.Agent
    }
    return new HttpProxyAgent(proxyUrl) as http.Agent
  } catch (error) {
    getLogger().warn('outboundHttpProxy', 'createOutboundProxyAgent', 'Failed to create proxy agent', {
      proxyUrl,
      error: error instanceof Error ? error.message : String(error),
    })
    return undefined
  }
}

/**
 * Merge proxy agents into an axios config when outbound proxy is configured for the URL.
 */
export function applyOutboundProxyToAxiosConfig(url: string, config: AxiosRequestConfig): AxiosRequestConfig {
  const proxyAgent = createOutboundProxyAgent(url)
  if (!proxyAgent) {
    return config
  }
  return {
    ...config,
    // Custom agents handle proxy CONNECT; disable axios built-in proxy to avoid double-proxy / 414 URI errors.
    proxy: false,
    httpAgent: proxyAgent,
    httpsAgent: proxyAgent,
  }
}

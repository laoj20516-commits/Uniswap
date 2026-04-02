/**
 * Blockaid REST：Token.Scan → POST v0/token/scan（与 blockaid-client-go/token.go 一致）。
 * 鉴权：X-API-Key（option.WithAPIKey）。
 */
import axios from 'axios'
import type { AxiosRequestConfig } from 'axios'

const DEFAULT_BASE = 'https://api.blockaid.io'
const TOKEN_SCAN_PATH = 'v0/token/scan'

export function joinBlockaidUrl(baseUrl: string, path: string): string {
  const b = baseUrl.replace(/\/+$/, '')
  const p = path.replace(/^\/+/, '')
  return `${b}/${p}`
}

export class BlockaidTokenScanHttpError extends Error {
  readonly status: number
  readonly body: unknown

  constructor(status: number, body: unknown, message?: string) {
    super(message ?? `Blockaid token scan HTTP ${status}`)
    this.name = 'BlockaidTokenScanHttpError'
    this.status = status
    this.body = body
  }
}

export async function postBlockaidTokenScan(
  apiKey: string,
  baseUrl: string,
  body: { address: string; chain: string },
  timeoutMs: number,
): Promise<unknown> {
  const url = joinBlockaidUrl(baseUrl.trim() || DEFAULT_BASE, TOKEN_SCAN_PATH)
  const res = await axios.post(url, body, {
    headers: {
      'X-API-Key': apiKey,
      'Content-Type': 'application/json',
    },
    timeout: timeoutMs > 0 ? timeoutMs : 5000,
    validateStatus: () => true,
  } as AxiosRequestConfig)

  if (res.status !== 200) {
    throw new BlockaidTokenScanHttpError(res.status, res.data)
  }

  return res.data
}

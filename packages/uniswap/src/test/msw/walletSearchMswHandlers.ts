/**
 * Narrow HTTP stubs for {@link useWalletSearchResults}: Unitags REST (axios) + mainnet JSON-RPC used by
 * ENS ethers/viem reads (`AbortableJsonRpcProvider`, `createMainnetEnsPublicClient`).
 *
 * Apollo stays on {@link SchemaLink} in `renderWithProviders`; this does not replace GraphQL MSW from
 * `apps/web/src/test-utils/msw` — only the wallet-search I/O boundary.
 */
import { http, HttpResponse, passthrough } from 'msw'

const UNITAGS_USERNAME_PATH = /\/v2\/unitags\/username\b/i
const UNITAGS_ADDRESS_PATH = /\/v2\/unitags\/address\b/i

function isLikelyEthereumJsonRpcHost(hostname: string): boolean {
  const h = hostname.toLowerCase()
  return (
    h === 'rpc.ankr.com' ||
    h === 'ethereum.publicnode.com' ||
    h === 'cloudflare-eth.com' ||
    h.endsWith('.infura.io') ||
    h.includes('llamarpc') ||
    h.includes('blastapi.io') ||
    h.includes('alchemy.com') ||
    h.includes('quicknode')
  )
}

function jsonRpcSingleResult(body: { method?: string; id?: unknown }): unknown {
  switch (body.method) {
    case 'eth_chainId':
      return '0x1'
    case 'net_version':
      return '1'
    case 'eth_blockNumber':
      return '0x1000000'
    case 'eth_gasPrice':
      return '0x3b9aca00'
    case 'eth_call':
    case 'eth_estimateGas':
    case 'eth_getCode':
      return '0x'
    default:
      return null
  }
}

async function stubEthereumJsonRpc({ request }: { request: Request }): Promise<Response> {
  const raw = await request.text()
  let payload: unknown
  try {
    payload = raw ? JSON.parse(raw) : null
  } catch {
    return HttpResponse.json({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'parse error' },
    })
  }

  const respondOne = (body: { method?: string; id?: unknown }): Record<string, unknown> => ({
    jsonrpc: '2.0',
    id: body.id ?? 1,
    result: jsonRpcSingleResult(body),
  })

  if (Array.isArray(payload)) {
    return HttpResponse.json(payload.map((b) => respondOne(b as { method?: string; id?: unknown })))
  }

  if (payload && typeof payload === 'object') {
    return HttpResponse.json(respondOne(payload as { method?: string; id?: unknown }))
  }

  return HttpResponse.json({
    jsonrpc: '2.0',
    id: null,
    error: { code: -32600, message: 'invalid request' },
  })
}

/** Empty username lookup: `{ available, requiresEnsMatch }` matches {@link UnitagUsernameResponse} usage in search. */
const emptyUnitagUsernamePayload = {
  available: true,
  requiresEnsMatch: false,
}

export function createWalletSearchMswHandlers(): Array<ReturnType<typeof http.get>> {
  return [
    http.get(UNITAGS_USERNAME_PATH, () => HttpResponse.json(emptyUnitagUsernamePayload)),
    http.get(UNITAGS_ADDRESS_PATH, () => HttpResponse.json({})),
    http.post('*', async ({ request }) => {
      let url: URL
      try {
        url = new URL(request.url)
      } catch {
        return passthrough()
      }
      const ct = request.headers.get('content-type') ?? ''
      if (!isLikelyEthereumJsonRpcHost(url.hostname) || !ct.includes('application/json')) {
        return passthrough()
      }
      return stubEthereumJsonRpc({ request })
    }),
  ]
}

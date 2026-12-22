/**
 * Forward tokenProjects to the official Uniswap interface GraphQL gateway (same as apps/web).
 * When enabled, local responses match official base64 ids, logos, multi-chain project grouping, etc.
 *
 * Independent of INTERFACE_DATA_API_FORWARD_ENABLED so LOCAL_DATA_TIER=A can keep other forwards off
 * while tokenProjects still mirrors production (see TOKEN_PROJECTS_UPSTREAM_ENABLED).
 */
import axios from 'axios'
import { isLocalDataOnlyMode } from '../../config/localDataPreference.js'
import type { Chain } from '../../types/chain.js'
import type { ContractInput } from '../../types/graphql.inputs.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getLogger } from '../../utils/logger.js'
import { readUniswapDataApiMirrorGraphql } from '../queries/interface/readUniswapDataApiMirrorGraphql.js'
import { extractGraphqlOperationDocument } from '../utils/extractGraphqlOperationDocument.js'
import { markOfficialTokenProjectsUpstream } from '../utils/officialTokenProjectsPassthrough.js'
import { retryWithBackoff } from '../utils/retry.js'
import { isNativeTokenAddress, validateChain } from '../utils/validation.js'
import { normalizeSwapOrderQuantitiesInInterfaceResponse } from './swapOrderQuantityPrecision.js'

const OFFICIAL_DEFAULT = 'https://graphql.interface.gateway.uniswap.org/v1/graphql'

export type OfficialTokenProject = ResolversParentTypes['TokenProject']

export function readTokenProjectsUpstreamEnv(): {
  enabled: boolean
  graphqlUrl: string
  origin: string
  timeoutMs: number
} {
  const flag = (process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED ?? '').trim().toLowerCase()
  if (flag === 'false' || flag === '0') {
    return { enabled: false, graphqlUrl: '', origin: 'https://app.uniswap.org', timeoutMs: 18_000 }
  }

  const raw = (process.env.TOKEN_MARKET_UPSTREAM_GRAPHQL_URL || '').trim()
  const graphqlUrl = raw.replace(/\/$/, '') || OFFICIAL_DEFAULT
  const origin =
    (process.env.TOKEN_MARKET_UPSTREAM_ORIGIN || '').trim() || 'https://app.uniswap.org'
  const t = parseInt(String(process.env.INTERFACE_DATA_API_FORWARD_TIMEOUT_MS || '18000'), 10)
  const timeoutMs = Number.isFinite(t) && t > 0 ? t : 18_000

  return { enabled: true, graphqlUrl, origin, timeoutMs }
}

export type TokenProjectsUpstreamEnv = ReturnType<typeof readTokenProjectsUpstreamEnv>

export function shouldForwardTokenProjectsToOfficialGateway(): boolean {
  if (isLocalDataOnlyMode()) {
    return false
  }
  const env = readTokenProjectsUpstreamEnv()
  return env.enabled && Boolean(env.graphqlUrl)
}

/**
 * Official TokenProjects expects `address: null` for native (same as apps/web TokenPrice).
 * Local validateContracts maps null → DEFAULT_NATIVE_ADDRESS; undo that before forwarding.
 */
export function toOfficialGatewayContractAddress(
  chain: Chain,
  address: string | null | undefined,
): string | null {
  if (address == null || address === '') {
    return null
  }
  if (isNativeTokenAddress(address, chain)) {
    return null
  }
  return address.trim().toLowerCase()
}

/** Wire shape for official gateway (native uses JSON `null`, not 0xeeee). */
type OfficialGatewayContractWire = {
  chain: ContractInput['chain']
  address: string | null
}

function toGatewayContracts(
  contracts: Array<{ chain: string; address?: string | null }>,
): OfficialGatewayContractWire[] {
  return contracts.map((c) => {
    const chain = validateChain(c.chain, 'chain')
    return {
      chain: c.chain as ContractInput['chain'],
      address: toOfficialGatewayContractAddress(chain, c.address),
    }
  })
}

/**
 * POST TokenProjects to interface gateway; returns projects in the same order as `contracts`.
 */
export async function fetchTokenProjectsFromOfficialGateway(
  contracts: Array<{ chain: string; address?: string | null }>,
  options?: { env?: TokenProjectsUpstreamEnv },
): Promise<OfficialTokenProject[] | null> {
  const env = options?.env ?? readTokenProjectsUpstreamEnv()
  if (!env.enabled || !env.graphqlUrl || contracts.length === 0) {
    return null
  }

  let queryToSend: string
  try {
    const mirror = readUniswapDataApiMirrorGraphql('queries.graphql')
    queryToSend = extractGraphqlOperationDocument(mirror, 'TokenProjects')
  } catch (e) {
    getLogger().debug(
      `upstreamTokenProjectsGateway: extract TokenProjects failed: ${
        e instanceof Error ? e.message : String(e)
      }`,
    )
    return null
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-request-source': 'uniswap-web',
    'x-app-version': '0.0.0',
  }
  if (env.origin) {
    headers.Origin = env.origin
  }
  const apiKey = (process.env.UNISWAP_API_KEY ?? '').trim()
  if (apiKey) {
    headers['X-API-KEY'] = apiKey
  }

  try {
    const res = await retryWithBackoff(
      () =>
        axios.post(
          env.graphqlUrl,
          {
            query: queryToSend,
            operationName: 'TokenProjects',
            variables: {
              contracts: toGatewayContracts(contracts) as unknown as ContractInput[],
            },
          },
          { timeout: env.timeoutMs, headers, validateStatus: () => true },
        ),
      { maxAttempts: 3, initialDelay: 200, maxDelay: 1500 },
    )

    const body = normalizeSwapOrderQuantitiesInInterfaceResponse(res.data) as {
      data?: { tokenProjects?: unknown }
      errors?: unknown[]
    }

    if (Array.isArray(body?.errors) && body.errors.length > 0) {
      const first = body.errors[0] as { message?: string }
      getLogger().debug(
        `upstreamTokenProjectsGateway: GraphQL errors ${
          first?.message ?? JSON.stringify(body.errors[0])
        }`,
      )
      return null
    }

    const projects = body?.data?.tokenProjects
    if (!Array.isArray(projects)) {
      getLogger().debug('upstreamTokenProjectsGateway: missing data.tokenProjects')
      return null
    }

    return markOfficialTokenProjectsUpstream(projects as OfficialTokenProject[])
  } catch (e) {
    getLogger().debug(
      `upstreamTokenProjectsGateway: request failed: ${e instanceof Error ? e.message : String(e)}`,
    )
    return null
  }
}

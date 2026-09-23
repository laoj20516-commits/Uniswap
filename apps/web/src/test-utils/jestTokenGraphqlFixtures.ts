/**
 * GraphQL operation bodies intercepted by {@link jestLocalhostApiNocks}.
 * Deterministic HTTP-layer stubs for Apollo `HttpLink` (production path) without `jest.mock` on hooks.
 *
 * Cleared in {@link setupTests.core} `afterEach` to avoid cross-test leakage.
 */
import type {
  TokenQuery,
  TokenQueryVariables,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

type TokenEntity = NonNullable<TokenQuery['token']>

const tokenFixtures = new Map<string, TokenEntity>()

/** Operations the full `InterfaceApplicationRoot` + Landing/Swap tree may POST over HttpLink in Jest. */
const JEST_STUBBED_GRAPHQL_OPERATIONS = new Set([
  'ActivityWeb',
  'CollectionPromo',
  'DailyProtocolVolume',
  'MultiplePortfolioBalances',
  'OnAssetActivity',
  'PortfolioBalances',
  'QuickTokenBalancesWeb',
  'Token',
  'TokenPromo',
  'TokenProjects',
])

const emptyPortfolioShell = {
  __typename: 'Portfolio' as const,
  id: 'jest-mock-portfolio',
  tokensTotalDenominatedValue: { __typename: 'Amount' as const, value: 0 },
  tokensTotalDenominatedValueChange: {
    __typename: 'AmountChange' as const,
    absolute: { __typename: 'Amount' as const, value: 0 },
    percentage: { __typename: 'Amount' as const, value: 0 },
  },
  tokenBalances: [] as const,
}

function fixtureKey(chain: TokenQueryVariables['chain'], address: string): string {
  return `${String(chain)}:${address.toLowerCase()}`
}

type TokenGraphqlFixtureVariables = {
  chain: TokenQueryVariables['chain']
  address: string
}

type ParsedGraphqlRequest = {
  operationName?: string
  variables?: Record<string, unknown>
}

type ContractInput = {
  chain?: string
  address?: string | null
}

/**
 * Register a `Token` response for the given variables. Unregistered keys fall back to `{ data: { token: null } }`.
 */
export function registerJestTokenGraphqlFixture(variables: TokenGraphqlFixtureVariables, token: TokenEntity): void {
  tokenFixtures.set(fixtureKey(variables.chain, variables.address), token)
}

export function clearJestTokenGraphqlFixtures(): void {
  tokenFixtures.clear()
}

export function isJestStubbedGraphqlOperationBody(body: unknown): boolean {
  try {
    const parsed: ParsedGraphqlRequest =
      typeof body === 'string' ? (JSON.parse(body) as ParsedGraphqlRequest) : (body as ParsedGraphqlRequest)
    return JEST_STUBBED_GRAPHQL_OPERATIONS.has(parsed?.operationName ?? '')
  } catch {
    return false
  }
}

function resolvePortfolioBalancesOperation(): Record<string, unknown> {
  return {
    data: {
      portfolios: [emptyPortfolioShell],
    },
  }
}

function resolveActivityWebOperation(): Record<string, unknown> {
  return {
    data: {
      portfolios: [
        {
          __typename: 'Portfolio',
          id: 'jest-mock-activity-portfolio',
          assetActivities: [],
        },
      ],
    },
  }
}

function resolveOnAssetActivityOperation(): Record<string, unknown> {
  return { data: { onAssetActivity: null } }
}

function resolveTokenOperation(parsed: ParsedGraphqlRequest): Record<string, unknown> {
  const vars = parsed.variables as { chain?: TokenQueryVariables['chain']; address?: string | null } | undefined
  const addr = vars?.address
  if (!addr || vars?.chain === undefined || vars?.chain === null) {
    return { data: { token: null } }
  }
  const hit = tokenFixtures.get(fixtureKey(vars.chain, addr))
  if (hit) {
    return { data: { token: hit } }
  }
  return { data: { token: null } }
}

function resolveTokenPromoOperation(parsed: ParsedGraphqlRequest): Record<string, unknown> {
  const vars = parsed.variables as { chain?: string; address?: string | null } | undefined
  const chain = vars?.chain ?? 'ETHEREUM'
  // GraphQL variables may use `null` for native; Token entity field is `string | undefined`.
  const address = vars?.address ?? undefined
  const id = address ? `${chain}_${address}` : `${chain}_NATIVE`
  return {
    data: {
      token: {
        __typename: 'Token',
        id,
        address,
        chain,
        market: {
          __typename: 'TokenMarket',
          id: `${id}_market`,
          price: { __typename: 'Amount', id: `${id}_price`, value: 100 },
          pricePercentChange: { __typename: 'Amount', id: `${id}_change`, value: 1.5 },
        },
      },
    },
  }
}

function resolveDailyProtocolVolumeOperation(_parsed: ParsedGraphqlRequest): Record<string, unknown> {
  return {
    data: {
      historicalProtocolVolume: [
        { __typename: 'TimestampedAmount', value: 1_000_000_000 },
        { __typename: 'TimestampedAmount', value: 2_000_000_000 },
        { __typename: 'TimestampedAmount', value: 500_000_000 },
      ],
    },
  }
}

function resolveCollectionPromoOperation(_parsed: ParsedGraphqlRequest): Record<string, unknown> {
  return {
    data: {
      nftCollections: {
        __typename: 'NftCollectionConnection',
        edges: [],
      },
    },
  }
}

function tokenFieldsForContract(contract: ContractInput, index: number): Record<string, unknown> {
  const chain = contract.chain ?? 'ETHEREUM'
  // GraphQL variables may use `null` for native; Token entity field is `string | undefined`.
  const address = contract.address ?? undefined
  const isNative = !address
  const id = `${chain}_${address ?? 'native'}_${index}`
  const normalizedAddress = address?.toLowerCase()

  let symbol = isNative ? 'ETH' : 'MOCK'
  let name = isNative ? 'Ether' : 'Mock Token'
  let decimals = isNative ? 18 : 6

  if (normalizedAddress === '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48') {
    symbol = 'USDC'
    name = 'USD Coin'
    decimals = 6
  } else if (normalizedAddress === '0xdac17f958d2ee523a2206206994597c13d831ec7') {
    symbol = 'USDT'
    name = 'Tether USD'
    decimals = 6
  } else if (normalizedAddress === '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599') {
    symbol = 'WBTC'
    name = 'Wrapped BTC'
    decimals = 8
  } else if (normalizedAddress === '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2') {
    symbol = 'WETH'
    name = 'Wrapped Ether'
    decimals = 18
  }

  return {
    __typename: 'Token',
    id,
    address,
    chain,
    decimals,
    name,
    symbol,
    feeData: { __typename: 'FeeData', buyFeeBps: '0', sellFeeBps: '0' },
    protectionInfo: {
      __typename: 'ProtectionInfo',
      result: 'BENIGN',
      attackTypes: [],
      blockaidFees: { __typename: 'BlockaidFees', buy: 0, sell: 0, transfer: 0 },
    },
  }
}

function resolveTokenProjectsOperation(parsed: ParsedGraphqlRequest): Record<string, unknown> {
  const contracts = (parsed.variables?.contracts as ContractInput[] | undefined) ?? []
  const tokenProjects = contracts.map((contract, index) => {
    const chain = contract.chain ?? 'ETHEREUM'
    const address = contract.address ?? null
    const projectId = `jest_project_${chain}_${address ?? 'native'}_${index}`
    return {
      __typename: 'TokenProject',
      id: projectId,
      logo: {
        __typename: 'Image',
        id: `${projectId}_logo`,
        url: 'https://example.com/logo.png',
      },
      safetyLevel: 'VERIFIED',
      tokens: [tokenFieldsForContract(contract, index)],
    }
  })
  return { data: { tokenProjects } }
}

/** JSON-serializable GraphQL `data` payload for Nock (Apollo accepts null fields). */
export function resolveJestGraphqlReplyBody(body: unknown): Record<string, unknown> {
  try {
    const parsed: ParsedGraphqlRequest =
      typeof body === 'string' ? (JSON.parse(body) as ParsedGraphqlRequest) : (body as ParsedGraphqlRequest)
    switch (parsed?.operationName) {
      case 'Token':
        return resolveTokenOperation(parsed)
      case 'TokenPromo':
        return resolveTokenPromoOperation(parsed)
      case 'TokenProjects':
        return resolveTokenProjectsOperation(parsed)
      case 'DailyProtocolVolume':
        return resolveDailyProtocolVolumeOperation(parsed)
      case 'CollectionPromo':
        return resolveCollectionPromoOperation(parsed)
      case 'PortfolioBalances':
      case 'QuickTokenBalancesWeb':
      case 'MultiplePortfolioBalances':
        return resolvePortfolioBalancesOperation()
      case 'ActivityWeb':
        return resolveActivityWebOperation()
      case 'OnAssetActivity':
        return resolveOnAssetActivityOperation()
      default:
        return { data: {} }
    }
  } catch {
    return { data: {} }
  }
}

/** @deprecated Prefer {@link resolveJestGraphqlReplyBody}. */
export function resolveJestTokenGraphqlReplyBody(body: unknown): Record<string, unknown> {
  return resolveJestGraphqlReplyBody(body)
}

/**
 * Per-test registry for `Token` GraphQL operation bodies intercepted by {@link jestLocalhostApiNocks}.
 * Lets `apolloClient.query(TokenDocument)` return deterministic shapes without `jest.mock`ing Apollo.
 *
 * Cleared in {@link setupTests.core} `afterEach` to avoid cross-test leakage.
 */
import type {
  TokenQuery,
  TokenQueryVariables,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

type TokenEntity = NonNullable<TokenQuery['token']>

const tokenFixtures = new Map<string, TokenEntity>()

function fixtureKey(chain: TokenQueryVariables['chain'], address: string): string {
  return `${String(chain)}:${address.toLowerCase()}`
}

type TokenGraphqlFixtureVariables = {
  chain: TokenQueryVariables['chain']
  address: string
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

type ParsedTokenRequest = {
  operationName?: string
  variables?: { chain?: TokenQueryVariables['chain']; address?: string | null }
}

/** JSON-serializable GraphQL `data` payload for Nock (Apollo accepts `token: null`). */
export function resolveJestTokenGraphqlReplyBody(body: unknown): Record<string, unknown> {
  try {
    const parsed: ParsedTokenRequest =
      typeof body === 'string' ? (JSON.parse(body) as ParsedTokenRequest) : (body as ParsedTokenRequest)
    if (!parsed || parsed.operationName !== 'Token') {
      return { data: { token: null } }
    }
    const vars = parsed.variables
    const addr = vars?.address
    if (!addr || vars?.chain === undefined || vars?.chain === null) {
      return { data: { token: null } }
    }
    const hit = tokenFixtures.get(fixtureKey(vars.chain, addr))
    if (hit) {
      return { data: { token: hit } }
    }
  } catch {
    /* malformed body → null token */
  }
  return { data: { token: null } }
}

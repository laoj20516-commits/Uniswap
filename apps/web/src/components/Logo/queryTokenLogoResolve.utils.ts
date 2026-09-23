import type { GqlSearchToken } from 'graphql/data/SearchTokens'
import type { TokenStat } from 'state/explore/types'

/** Mirrors `QueryTokenLogo` raw field selection (Gql `project.logo.url` vs Explore `TokenStat.logo`). */
export function extractQueryTokenRawLogoUrl(token?: GqlSearchToken | TokenStat): string | undefined {
  if (!token) {
    return undefined
  }
  if ('id' in token) {
    return token.project?.logo?.url ?? undefined
  }
  return token.logo
}


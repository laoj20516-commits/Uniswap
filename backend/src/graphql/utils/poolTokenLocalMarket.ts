/**
 * Pre-materialize Token.market + TokenProject.markets on pool tokens from local JSON.
 * PDP reads token0/token1 prices via project.markets / market — avoids slow multi-chain TokenProject.markets.
 */
import type { Chain } from '../../types/chain.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import type { LocalTokenDataSource } from '../../types/dataSource.types.js'
import type { Currency } from '../../types/graphql.js'
import { Currency as CurrencyEnum, GraphQLTypename } from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { createAmountSafe } from '../services/tokenMarketService.js'

export function enrichPoolTokenWithLocalMarket(
  token: ResolversParentTypes['Token'] | null | undefined,
  chain: Chain,
  localToken?: LocalTokenDataSource | null,
): ResolversParentTypes['Token'] | null | undefined {
  if (!token) {
    return token
  }

  const addressRaw =
    token.address ||
    (typeof token.id === 'string' && token.id.includes(':')
      ? token.id.split(':').slice(1).join(':')
      : undefined)
  if (!addressRaw) {
    return token
  }

  const address = chain === ChainEnum.Solana ? addressRaw : addressRaw.toLowerCase()
  const marketData = localToken?.market
  const priceVal = marketData?.price?.value
  if (priceVal == null) {
    return token
  }

  const tokenId = token.id || `${chain}:${address}`
  const currency = ((marketData?.price?.currency as Currency | undefined) ??
    CurrencyEnum.Usd) as Currency
  const priceAmount = createAmountSafe(priceVal, currency, `${tokenId}:price:${currency}`)
  if (!priceAmount) {
    return token
  }

  const tokenMarket = {
    id: `${tokenId}:market:${currency}`,
    token: token as ResolversParentTypes['Token'],
    price: priceAmount,
    totalValueLocked:
      marketData?.totalValueLocked?.value != null
        ? createAmountSafe(
            marketData.totalValueLocked.value,
            currency,
            `${tokenId}:tvl:${currency}`,
          )
        : undefined,
    __typename: GraphQLTypename.TokenMarket,
  } as ResolversParentTypes['TokenMarket']

  const projectId = `${chain}:${address}`
  const projectMarket = {
    id: `${tokenId}:market:${currency}`,
    tokenProject: { id: projectId } as ResolversParentTypes['TokenProject'],
    token: token as ResolversParentTypes['Token'],
    currency,
    price: priceAmount,
    __typename: GraphQLTypename.TokenProjectMarket,
  } as ResolversParentTypes['TokenProjectMarket']

  const existingProject = token.project as ResolversParentTypes['TokenProject'] | null | undefined

  return {
    ...token,
    id: tokenId,
    chain,
    address,
    market: tokenMarket,
    project: {
      id: existingProject?.id || projectId,
      name: existingProject?.name,
      logo: existingProject?.logo,
      tokens: existingProject?.tokens?.length
        ? existingProject.tokens
        : [{ ...token, id: tokenId, chain, address }],
      markets: [projectMarket],
    } as ResolversParentTypes['TokenProject'],
  } as ResolversParentTypes['Token']
}

export function enrichPoolTokensWithLocalMarkets(
  pool: {
    token0?: ResolversParentTypes['Token'] | null
    token1?: ResolversParentTypes['Token'] | null
  },
  chain: Chain,
  getLocalToken: (chain: Chain, address: string) => LocalTokenDataSource | null | undefined,
): void {
  if (pool.token0) {
    const addr = pool.token0.address?.toLowerCase()
    pool.token0 =
      enrichPoolTokenWithLocalMarket(
        pool.token0,
        chain,
        addr ? getLocalToken(chain, addr) : null,
      ) ?? pool.token0
  }
  if (pool.token1) {
    const addr = pool.token1.address?.toLowerCase()
    pool.token1 =
      enrichPoolTokenWithLocalMarket(
        pool.token1,
        chain,
        addr ? getLocalToken(chain, addr) : null,
      ) ?? pool.token1
  }
}

/**
 * Fetches off-ramp (and optionally on-ramp) activities by session IDs and converts them to GraphQL AssetActivity.
 * Used by Portfolio.assetActivities when includeOffChain and offRampTransactionIDs are provided.
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { GraphQLTypename } from '../../types/graphql.js'
import { ActivityType as ActivityTypeEnum, TransactionStatus as TransactionStatusEnum, TokenStandard as TokenStandardEnum } from '../../types/graphql.js'
import type { Chain } from '../../types/chain.js'
import { getChainFromChainId } from '../../constants/chainAddresses.js'
import { getLogger } from '../../utils/logger.js'
import { getOffRampTransferDetails } from '../../routes/for/services/offRampTransferDetailsService.js'
import { getCurrentUnixTimestamp } from '../../services/time-helpers/index.js'

function chainIdStringToChain(chainIdStr: string): Chain | null {
  const num = parseInt(chainIdStr, 10)
  if (Number.isNaN(num)) {return null}
  return getChainFromChainId(num)
}

/**
 * Build AssetActivity with OffRampTransactionDetails from OffRampTransferDetailsResponse (widget-style response).
 * sessionId is used as externalSessionId and transactionReferenceId.
 */
function buildOffRampAssetActivity(
  sessionId: string,
  raw: Awaited<ReturnType<typeof getOffRampTransferDetails>>,
  senderAddress: string,
  chain: Chain
): ResolversParentTypes['AssetActivity'] | null {
  if (!raw) {return null}

  const tokenId = `token_${chain}_${raw.tokenAddress}`.toLowerCase()
  const token = {
    id: tokenId,
    chain,
    address: raw.tokenAddress,
    symbol: raw.baseCurrencyCode ?? 'CRYPTO',
    name: raw.baseCurrencyCode ?? '',
    decimals: 18,
    standard: TokenStandardEnum.Erc20,
    __typename: GraphQLTypename.Token,
  } as ResolversParentTypes['Token']

  const serviceProviderId = (raw.provider ?? 'OFFRAMP').toUpperCase()
  const serviceProvider = {
    id: serviceProviderId,
    serviceProvider: raw.provider ?? 'OFFRAMP',
    name: raw.provider ?? 'Off-ramp',
    url: 'https://uniswap.org',
    logoLightUrl: raw.logos?.lightLogo ?? '',
    logoDarkUrl: raw.logos?.darkLogo ?? '',
    supportUrl: undefined,
    __typename: GraphQLTypename.OffRampServiceProvider,
  } as ResolversParentTypes['OffRampServiceProvider']

  const offRampTransfer = {
    id: `offRampTransfer_${sessionId}`,
    token,
    tokenStandard: TokenStandardEnum.Erc20,
    amount: raw.baseCurrencyAmount ?? 0,
    destinationCurrency: raw.baseCurrencyCode ?? undefined,
    destinationAmount: raw.baseCurrencyAmount ?? 0,
    serviceProvider,
    transactionReferenceId: sessionId,
    externalSessionId: sessionId,
    networkFee: undefined,
    transactionFee: undefined,
    totalFee: undefined,
    __typename: GraphQLTypename.OffRampTransfer,
  } as ResolversParentTypes['OffRampTransfer']

  const details: ResolversParentTypes['OffRampTransactionDetails'] = {
    id: `offRampTx_${senderAddress}_${sessionId}`,
    status: TransactionStatusEnum.Pending,
    senderAddress,
    offRampTransfer,
    __typename: GraphQLTypename.OffRampTransactionDetails,
  }

  const activity: ResolversParentTypes['AssetActivity'] = {
    id: `activity_offramp_${sessionId}`,
    timestamp: getCurrentUnixTimestamp(),
    type: ActivityTypeEnum.OffRamp,
    chain,
    details,
    addresses: [senderAddress],
    __typename: GraphQLTypename.AssetActivity,
  } as ResolversParentTypes['AssetActivity']

  return activity
}

/**
 * Fetch off-ramp activities by session IDs. Each ID is passed to getOffRampTransferDetails; valid responses are converted to AssetActivity.
 */
export async function fetchOffRampActivities(
  sessionIds: string[],
  ownerAddress: string
): Promise<ResolversParentTypes['AssetActivity'][]> {
  if (sessionIds.length === 0) {return []}

  const results = await Promise.all(
    sessionIds.map(async (sessionId) => {
      try {
        const raw = await getOffRampTransferDetails(sessionId)
        if (!raw?.chainId) {return null}
        const chain = chainIdStringToChain(raw.chainId)
        if (!chain) {
          getLogger().debug('assetActivityRampService: unsupported chainId for offramp', { sessionId: sessionId.slice(0, 8), chainId: raw.chainId })
          return null
        }
        return buildOffRampAssetActivity(sessionId, raw, ownerAddress, chain)
      } catch (err) {
        getLogger().debug('assetActivityRampService: failed to fetch offramp', {
          sessionId: sessionId.slice(0, 8),
          error: err instanceof Error ? err.message : String(err),
        })
        return null
      }
    })
  )

  return results.filter((a): a is ResolversParentTypes['AssetActivity'] => a !== null)
}
